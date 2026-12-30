// =============================================================================
// 15x11 Hex Tactical Combat Engine (HoMM III Combat, Sieges, War Machines, Spells)
// =============================================================================

import {
  COMBAT_GRID_COLS,
  COMBAT_GRID_ROWS,
  MAX_ARMY_SLOTS,
  SPELL_SCHOOL_META,
  getFactionMeta,
  getXpForLevel,
  heroMeetsWisdomForSpell,
} from '../core';
import type {
  ActiveStatusEffect,
  Army,
  ArmySlot,
  ArtifactId,
  CombatAction,
  CombatLogEntry,
  CombatObstacle,
  CombatOutcome,
  CombatSide,
  CombatState,
  CombatUnit,
  CreatureDefinition,
  GameState,
  HeroState,
  HexCoord,
  PartialResourceBundle,
  SiegeState,
  SkillMastery,
  SpellDefinition,
  SpellId,
  StatusEffectType,
  TerrainType,
  TownState,
  WallSectionId,
} from '../core';
import { ARTIFACTS, CREATURES, SPELLS, getBuildingDef } from '../data';
import {
  addArmyToSlots,
  addLogEntry,
  addResources,
  clamp,
  createEmptyArmy,
  findOpenArtifactSlot,
  getAvailableSpellsForHero,
  getGrailHeroStatBonuses,
  getHeroEffectiveStats,
  getHeroLuck,
  getHeroMorale,
  getHeroNecromancyPercent,
  getHeroSkillLevel,
  getHeroSkillMastery,
  getHeroSkillValue,
  getPlayerById,
  hasCreatureAbility,
  hasEquippedArtifactEffect,
  heroHasArtifactGrantedSpell,
  nextInt,
  nextRandom,
  normalizeArmy,
  spendResources,
  sumArtifactEffect,
} from './utils';
import { getTownFortificationLevel } from './townEngine';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface StartCombatParams {
  terrain: TerrainType;
  attackerPlayerId: string;
  attackerHeroId: string | null;
  attackerArmy: Army;
  defenderPlayerId: string | null;
  defenderHeroId: string | null;
  defenderArmy: Army;
  townId?: string;
  neutralObjectId?: string;
  autoCombat?: boolean;
}

export interface DamagePreview {
  minDamage: number;
  maxDamage: number;
  minKills: number;
  maxKills: number;
  isRanged: boolean;
  hasRangePenalty: boolean;
  hasObstaclePenalty: boolean;
  hasMeleePenalty: boolean;
  willRetaliate: boolean;
}

export interface CombatAttackHoverPreview {
  mode: 'melee' | 'ranged';
  minDamage: number;
  maxDamage: number;
  minKills: number;
  maxKills: number;
  targetWillRetaliate: boolean;
  rangedPenalty: boolean;
  joustBonusPct: number;
}

export interface ValidCombatSpellTargets {
  isAutoCast: boolean;
  validUnitIds: string[];
  validHexes: HexCoord[];
  aoeRadius: number;
}

export interface ValidAttackOption {
  targetUnitId: string;
  targetHex: HexCoord;
  isRanged: boolean;
  attackFromHexes: HexCoord[];
}

export interface CombatStepResult {
  ok: boolean;
  message: string;
  sfx?: string;
  ended: boolean;
  outcome?: CombatOutcome | null;
}

export interface CombatFinishResult {
  outcome: CombatOutcome;
  xpHeroIds: Array<{ heroId: string; xp: number }>;
  capturedTownId?: string;
  clearedObjectId?: string;
}

// -----------------------------------------------------------------------------
// 15x11 Odd-R Hex Geometry Helpers
// -----------------------------------------------------------------------------

export function isValidHex(hex: HexCoord): boolean {
  return (
    hex.col >= 0 &&
    hex.col < COMBAT_GRID_COLS &&
    hex.row >= 0 &&
    hex.row < COMBAT_GRID_ROWS
  );
}

export function hexKey(hex: HexCoord): string {
  return `${hex.col},${hex.row}`;
}

export function hexesEqual(a: HexCoord, b: HexCoord): boolean {
  return a.col === b.col && a.row === b.row;
}

function offsetToCube(hex: HexCoord): { x: number; y: number; z: number } {
  const x = hex.col - ((hex.row - (hex.row & 1)) >> 1);
  const z = hex.row;
  const y = -x - z;
  return { x, y, z };
}

export function hexDistance(a: HexCoord, b: HexCoord): number {
  const ca = offsetToCube(a);
  const cb = offsetToCube(b);
  return Math.max(
    Math.abs(ca.x - cb.x),
    Math.abs(ca.y - cb.y),
    Math.abs(ca.z - cb.z),
  );
}

export function getHexNeighbors(hex: HexCoord): HexCoord[] {
  const odd = (hex.row & 1) === 1;
  const deltas: Array<[number, number]> = odd
    ? [
        [1, 0],
        [-1, 0],
        [0, -1],
        [1, -1],
        [0, 1],
        [1, 1],
      ]
    : [
        [1, 0],
        [-1, 0],
        [-1, -1],
        [0, -1],
        [-1, 1],
        [0, 1],
      ];

  const out: HexCoord[] = [];
  for (const [dc, dr] of deltas) {
    const next = { col: hex.col + dc, row: hex.row + dr };
    if (isValidHex(next)) out.push(next);
  }
  return out;
}

export function getTailHex(
  head: HexCoord,
  facing: 'right' | 'left',
  size: 1 | 2,
): HexCoord | undefined {
  if (size !== 2) return undefined;
  return {
    col: facing === 'right' ? head.col - 1 : head.col + 1,
    row: head.row,
  };
}

export function getUnitOccupiedHexes(unit: CombatUnit): HexCoord[] {
  if (unit.count <= 0) return [];
  return unit.tailHex ? [unit.hex, unit.tailHex] : [unit.hex];
}

export function getUnitDistance(a: CombatUnit, b: CombatUnit): number {
  const aHexes = getUnitOccupiedHexes(a);
  const bHexes = getUnitOccupiedHexes(b);
  let best = 99;
  for (const ha of aHexes) {
    for (const hb of bHexes) {
      const d = hexDistance(ha, hb);
      if (d < best) best = d;
    }
  }
  return best;
}

export function areUnitsAdjacent(a: CombatUnit, b: CombatUnit): boolean {
  return getUnitDistance(a, b) <= 1;
}

// -----------------------------------------------------------------------------
// Status Effect & Unit Effective Stat Helpers
// -----------------------------------------------------------------------------

function hasStatus(unit: CombatUnit, type: StatusEffectType): boolean {
  return unit.statusEffects.some((s) => s.type === type && s.remainingRounds > 0);
}

function getStatus(
  unit: CombatUnit,
  type: StatusEffectType,
): ActiveStatusEffect | undefined {
  return unit.statusEffects.find((s) => s.type === type && s.remainingRounds > 0);
}

function applyStatus(
  unit: CombatUnit,
  effect: ActiveStatusEffect,
): void {
  const idx = unit.statusEffects.findIndex((s) => s.type === effect.type);
  if (idx >= 0) {
    unit.statusEffects[idx] = effect;
  } else {
    unit.statusEffects.push(effect);
  }
}

function removeStatus(unit: CombatUnit, type: StatusEffectType): void {
  unit.statusEffects = unit.statusEffects.filter((s) => s.type !== type);
}

function isPositiveStatus(type: StatusEffectType): boolean {
  return (
    type === 'haste' ||
    type === 'bless' ||
    type === 'shield' ||
    type === 'air_shield' ||
    type === 'stone_skin' ||
    type === 'bloodlust' ||
    type === 'precision' ||
    type === 'prayer' ||
    type === 'mirth' ||
    type === 'fortune' ||
    type === 'counterstrike' ||
    type === 'anti_magic' ||
    type === 'fire_shield' ||
    type === 'slayer' ||
    type === 'frenzy'
  );
}

function getSideHero(
  state: GameState,
  combat: CombatState,
  side: CombatSide,
): HeroState | null {
  const id = side === 'attacker' ? combat.attackerHeroId : combat.defenderHeroId;
  return id ? state.heroes[id] ?? null : null;
}

export function getUnitEffectiveSpeed(
  state: GameState,
  combat: CombatState,
  unit: CombatUnit,
): number {
  const def = CREATURES[unit.creatureId];
  let speed = def.speed + unit.speedBonus;
  const hero = getSideHero(state, combat, unit.side);
  if (hero) {
    speed += sumArtifactEffect(hero, 'speed');
    if (
      hero.specialty.kind === 'creature' &&
      (hero.specialty.targetId === def.id || hero.specialty.targetId === def.baseCreatureId)
    ) {
      speed += hero.specialty.flatBonus ?? 1;
    }
    if (hero.specialty.kind === 'speed') {
      speed += hero.specialty.flatBonus ?? 2;
    }
    if (
      Object.values(state.towns).some(
        (t) =>
          t.ownerId === hero.ownerId &&
          t.hasGrail &&
          getFactionMeta(t.faction).grailBonusKind === 'speed',
      )
    ) {
      speed += 1;
    }
  }
  const haste = getStatus(unit, 'haste');
  if (haste) {
    speed +=
      (haste.mastery === 'advanced' || haste.mastery === 'expert' ? 5 : 3) +
      (haste.specialtyBonus ?? 0);
  }
  const prayer = getStatus(unit, 'prayer');
  if (prayer) {
    speed += (prayer.mastery === 'expert' ? 4 : 2) + (prayer.specialtyBonus ?? 0);
  }
  const slow = getStatus(unit, 'slow');
  if (slow) {
    const factor = slow.mastery === 'advanced' || slow.mastery === 'expert' ? 0.5 : 0.75;
    speed = Math.max(1, Math.floor(speed * factor));
  }
  return Math.max(1, speed);
}

function isImmuneToFireSplash(def: CreatureDefinition): boolean {
  return (
    hasCreatureAbility(def, 'magic_immunity') ||
    hasCreatureAbility(def, 'spell_immunity_1_4') ||
    def.id === 'efreeti' ||
    def.id === 'efreet_sultan' ||
    def.id === 'magog'
  );
}

function getUnitEffectiveAttack(
  state: GameState,
  combat: CombatState,
  unit: CombatUnit,
  isRanged: boolean,
): number {
  const def = CREATURES[unit.creatureId];
  const hero = getSideHero(state, combat, unit.side);
  let atk = def.attack + unit.attackBonus;
  if (hero) {
    const hStats = getHeroEffectiveStats(hero);
    const grail = getGrailHeroStatBonuses(state, hero.ownerId);
    atk += hStats.attack + grail.attack;
    if (
      hero.specialty.kind === 'creature' &&
      (hero.specialty.targetId === def.id || hero.specialty.targetId === def.baseCreatureId)
    ) {
      atk += Math.max(1, Math.floor(def.attack * (hero.specialty.perLevelBonus ?? 0.05) * hero.level));
    }
  }
  const bloodlust = getStatus(unit, 'bloodlust');
  if (bloodlust && !isRanged) {
    atk +=
      (bloodlust.mastery === 'advanced' || bloodlust.mastery === 'expert' ? 6 : 3) +
      (bloodlust.specialtyBonus ?? 0);
  }
  const precision = getStatus(unit, 'precision');
  if (precision && isRanged) {
    atk +=
      (precision.mastery === 'advanced' || precision.mastery === 'expert' ? 6 : 3) +
      (precision.specialtyBonus ?? 0);
  }
  const prayer = getStatus(unit, 'prayer');
  if (prayer) {
    atk += (prayer.mastery === 'expert' ? 4 : 2) + (prayer.specialtyBonus ?? 0);
  }
  const weakness = getStatus(unit, 'weakness');
  if (weakness) {
    atk -=
      (weakness.mastery === 'advanced' || weakness.mastery === 'expert' ? 6 : 3) +
      (weakness.specialtyBonus ?? 0);
  }
  const disease = getStatus(unit, 'disease');
  if (disease) atk -= 2;
  const frenzy = getStatus(unit, 'frenzy');
  if (frenzy) {
    const defBase = def.defense + (hero ? getHeroEffectiveStats(hero).defense : 0);
    const mult = frenzy.mastery === 'expert' ? 2.0 : frenzy.mastery === 'advanced' ? 1.5 : 1.0;
    atk += Math.round(defBase * mult);
  }
  return Math.max(0, atk);
}

function getUnitEffectiveDefense(
  state: GameState,
  combat: CombatState,
  unit: CombatUnit,
): number {
  if (hasStatus(unit, 'frenzy')) return 0;
  const def = CREATURES[unit.creatureId];
  const hero = getSideHero(state, combat, unit.side);
  let defense = def.defense + unit.defenseBonus;
  if (hero) {
    const hStats = getHeroEffectiveStats(hero);
    const grail = getGrailHeroStatBonuses(state, hero.ownerId);
    defense += hStats.defense + grail.defense;
    if (
      hero.specialty.kind === 'creature' &&
      (hero.specialty.targetId === def.id || hero.specialty.targetId === def.baseCreatureId)
    ) {
      defense += Math.max(1, Math.floor(def.defense * (hero.specialty.perLevelBonus ?? 0.05) * hero.level));
    }
  }
  const stoneSkin = getStatus(unit, 'stone_skin');
  if (stoneSkin) {
    defense +=
      (stoneSkin.mastery === 'advanced' || stoneSkin.mastery === 'expert' ? 6 : 3) +
      (stoneSkin.specialtyBonus ?? 0);
  }
  const prayer = getStatus(unit, 'prayer');
  if (prayer) {
    defense += (prayer.mastery === 'expert' ? 4 : 2) + (prayer.specialtyBonus ?? 0);
  }
  const disease = getStatus(unit, 'disease');
  if (disease) defense -= 2;
  const ray = getStatus(unit, 'disrupting_ray');
  if (ray) defense -= ray.power;
  if (unit.isDefending) {
    defense = Math.ceil(defense * 1.2);
  }
  return Math.max(0, defense);
}

function getUnitEffectiveMorale(
  state: GameState,
  combat: CombatState,
  unit: CombatUnit,
): number {
  const def = CREATURES[unit.creatureId];
  if (hasCreatureAbility(def, 'undead')) return 0;
  let morale = unit.moraleBonus;
  const mirth = getStatus(unit, 'mirth');
  if (mirth) morale += Math.max(1, mirth.power);
  const sorrow = getStatus(unit, 'sorrow');
  if (sorrow) morale -= Math.max(1, sorrow.power);
  if (combat.townId && unit.side === 'defender') {
    const town = state.towns[combat.townId];
    if (town?.buildings.includes('brotherhood_of_the_sword')) {
      morale += 2;
    }
    if (town) {
      for (const bId of town.buildings) {
        const fx = getBuildingDef(bId, town.faction)?.specialEffect;
        if (fx?.kind === 'allied_morale_aura') {
          morale += fx.amount;
        }
      }
    }
  }
  return clamp(morale, -3, 3);
}

function getUnitEffectiveLuck(
  state: GameState,
  combat: CombatState,
  unit: CombatUnit,
): number {
  let luck = unit.luckBonus;
  const fortune = getStatus(unit, 'fortune');
  if (fortune) luck += Math.max(1, fortune.power);
  const misfortune = getStatus(unit, 'misfortune');
  if (misfortune) luck -= Math.max(1, misfortune.power);
  if (
    combat.townId &&
    unit.side === 'defender' &&
    state.towns[combat.townId]?.buildings.includes('fountain_of_fortune')
  ) {
    luck += 2;
  }
  return clamp(luck, -3, 3);
}

// -----------------------------------------------------------------------------
// Logging Helper
// -----------------------------------------------------------------------------

let combatLogSeq = 1;

function addCombatLog(
  combat: CombatState,
  text: string,
  kind: CombatLogEntry['kind'] = 'system',
): void {
  combat.log.push({
    id: `clog_${combat.round}_${combatLogSeq++}`,
    round: combat.round,
    text,
    kind,
  });
  if (combat.log.length > 150) {
    combat.log.splice(0, combat.log.length - 150);
  }
}

// -----------------------------------------------------------------------------
// Siege Initialization & Wall/Moat Helpers
// -----------------------------------------------------------------------------

const SIEGE_WALL_COL = 10;
const SIEGE_MOAT_COL = 9;

function createSiegeState(
  town: TownState,
  attackerHero: HeroState | null,
): SiegeState | null {
  const fortLevel = getTownFortificationLevel(town);
  if (fortLevel === 'none') return null;

  const wallHp = fortLevel === 'castle' ? 3 : fortLevel === 'citadel' ? 2 : 2;
  const makeWall = (id: WallSectionId, row: number) => ({
    id,
    hex: { col: SIEGE_WALL_COL, row },
    hp: wallHp,
    maxHp: wallHp,
    state: 'intact' as const,
  });

  const hasMoat = fortLevel === 'citadel' || fortLevel === 'castle';
  const moatHexes: HexCoord[] = hasMoat
    ? Array.from({ length: COMBAT_GRID_ROWS }, (_, row) => ({
        col: SIEGE_MOAT_COL,
        row,
      }))
    : [];

  const arrowTowers: SiegeState['arrowTowers'] = [];
  if (fortLevel === 'citadel' || fortLevel === 'castle') {
    arrowTowers.push({
      id: 'keep',
      hex: { col: 14, row: 5 },
      hp: 2,
      maxHp: 2,
      alive: true,
      minDamage: 15 + town.buildings.length * 2,
      maxDamage: 25 + town.buildings.length * 3,
    });
  }
  if (fortLevel === 'castle') {
    arrowTowers.push(
      {
        id: 'upper_tower',
        hex: { col: 13, row: 0 },
        hp: 2,
        maxHp: 2,
        alive: true,
        minDamage: 8 + town.buildings.length,
        maxDamage: 14 + town.buildings.length * 2,
      },
      {
        id: 'lower_tower',
        hex: { col: 13, row: 10 },
        hp: 2,
        maxHp: 2,
        alive: true,
        minDamage: 8 + town.buildings.length,
        maxDamage: 14 + town.buildings.length * 2,
      },
    );
  }

  const ballistics = getHeroSkillLevel(attackerHero, 'ballistics');
  const catapultShots =
    ballistics === 'advanced' || ballistics === 'expert' ? 2 : 1;

  return {
    fortificationLevel: fortLevel,
    townFaction: town.faction,
    walls: {
      upper_wall: makeWall('upper_wall', 1),
      upper_mid_wall: makeWall('upper_mid_wall', 3),
      gate: makeWall('gate', 5),
      lower_mid_wall: makeWall('lower_mid_wall', 7),
      lower_wall: makeWall('lower_wall', 9),
    },
    hasMoat,
    moatHexes,
    moatDamage: town.faction === 'necropolis' ? 90 : 70,
    drawbridgeOpen: false,
    arrowTowers,
    catapultAlive: attackerHero ? attackerHero.warMachines.catapult : true,
    catapultHp: 1000,
    catapultShotsPerRound: catapultShots,
  };
}

function isWallHexBlocking(
  combat: CombatState,
  hex: HexCoord,
  side: CombatSide,
): boolean {
  if (!combat.siege) return false;
  if (hex.col !== SIEGE_WALL_COL) return false;

  // Check if hex corresponds to one of the 5 destructible wall sections
  const walls = Object.values(combat.siege.walls);
  const section = walls.find((w) => w.hex.row === hex.row);
  if (section) {
    if (section.state === 'destroyed') return false;
    // Defenders can pass through the gate (drawbridge opens automatically)
    if (section.id === 'gate' && side === 'defender') return false;
    return true;
  }

  // Non-section wall pillars on col 10 are always impassable to ground units
  return true;
}

function isMoatHex(combat: CombatState, hex: HexCoord): boolean {
  if (!combat.siege || !combat.siege.hasMoat) return false;
  return combat.siege.moatHexes.some((m) => m.col === hex.col && m.row === hex.row);
}

// -----------------------------------------------------------------------------
// Combat Initialization
// -----------------------------------------------------------------------------

const DEPLOY_ROWS_BY_COUNT: Record<number, number[]> = {
  1: [5],
  2: [3, 7],
  3: [2, 5, 8],
  4: [1, 4, 6, 9],
  5: [1, 3, 5, 7, 9],
  6: [0, 2, 4, 6, 8, 10],
  7: [0, 2, 4, 5, 6, 8, 10],
};

function spawnSideUnits(
  state: GameState,
  army: Army,
  side: CombatSide,
  hero: HeroState | null,
  enemyArmy: Army,
  isSiege: boolean,
  tacticsAdvantageCols = 0,
): CombatUnit[] {
  const occupiedSlots: Array<{ slotIndex: number; slot: ArmySlot }> = [];
  for (let i = 0; i < MAX_ARMY_SLOTS; i++) {
    const s = army[i];
    if (s && s.count > 0) occupiedSlots.push({ slotIndex: i, slot: s });
  }

  const rows =
    DEPLOY_ROWS_BY_COUNT[occupiedSlots.length] ?? DEPLOY_ROWS_BY_COUNT[7];
  const morale = getHeroMorale(state, hero, army, enemyArmy);
  const luck = getHeroLuck(hero, state);
  const hasAmmoCart = Boolean(hero?.warMachines.ammoCart);

  const units: CombatUnit[] = [];
  occupiedSlots.forEach(({ slotIndex, slot }, idx) => {
    const def = CREATURES[slot.creatureId];
    if (!def) return;
    const row = rows[idx] ?? Math.min(10, idx * 2);
    const facing: 'right' | 'left' = side === 'attacker' ? 'right' : 'left';
    const baseHeadCol =
      side === 'attacker'
        ? def.size === 2
          ? 1
          : 0
        : isSiege
          ? def.size === 2
            ? 12
            : 13
          : def.size === 2
            ? 13
            : 14;
    const advanceCols =
      !isSiege && tacticsAdvantageCols > 0 && !hasCreatureAbility(def, 'shooter')
        ? tacticsAdvantageCols
        : 0;
    const headCol =
      side === 'attacker'
        ? Math.min(4, baseHeadCol + advanceCols)
        : Math.max(10, baseHeadCol - advanceCols);
    const head: HexCoord = { col: headCol, row };
    const tail = getTailHex(head, facing, def.size);

    const maxRetals = hasCreatureAbility(def, 'unlimited_retaliation')
      ? 999
      : hasCreatureAbility(def, 'extra_retaliation')
        ? 2
        : 1;

    const shots = hasCreatureAbility(def, 'shooter')
      ? hasAmmoCart
        ? 99
        : Math.max(1, def.shots)
      : 0;

    units.push({
      id: `${side}_${slotIndex}_${def.id}`,
      side,
      slotIndex,
      creatureId: def.id,
      initialCount: slot.count,
      count: slot.count,
      currentHp: def.hp,
      maxHp: def.hp,
      hex: head,
      tailHex: tail,
      facing,
      shotsRemaining: shots,
      retaliationsRemaining: maxRetals,
      maxRetaliations: maxRetals,
      hasActedThisRound: false,
      hasWaitedThisRound: false,
      isDefending: false,
      resurrectionUsed: false,
      statusEffects: [],
      attackBonus: 0,
      defenseBonus: 0,
      speedBonus: 0,
      moraleBonus: morale,
      luckBonus: luck,
    });
  });

  return units;
}

function generateBattlefieldObstacles(
  state: GameState,
  terrain: TerrainType,
  isSiege: boolean,
): CombatObstacle[] {
  if (isSiege) return [];
  const count = nextInt(state, 2, 4);
  const obstacles: CombatObstacle[] = [];
  const used = new Set<string>();
  const kind: CombatObstacle['kind'] =
    terrain === 'grass' || terrain === 'swamp' ? 'tree' : 'rock';

  for (let i = 0; i < count; i++) {
    const col = nextInt(state, 4, 10);
    const row = nextInt(state, 1, 9);
    const k = `${col},${row}`;
    if (used.has(k)) continue;
    used.add(k);
    obstacles.push({
      id: `obs_${i}`,
      kind,
      hexes: [{ col, row }],
      blocksMovement: true,
      blocksLineOfSight: false,
    });
  }
  return obstacles;
}

function computeSurrenderCost(attackerArmy: Army, attackerHero: HeroState | null): number {
  let goldValue = 0;
  for (const slot of attackerArmy) {
    if (!slot || slot.count <= 0) continue;
    const def = CREATURES[slot.creatureId];
    if (def) {
      goldValue += (def.cost.gold ?? 100) * slot.count;
    }
  }
  // Diplomacy & Statesman's Medal reduce surrender cost (50% base -> down to 20% at Expert Diplomacy)
  const dip = getHeroSkillLevel(attackerHero, 'diplomacy');
  const dipMult =
    dip === 'expert' ? 0.2 : dip === 'advanced' ? 0.3 : dip === 'basic' ? 0.4 : 0.5;
  const medalMult = attackerHero?.equipment.neck === 'statesmans_medal' ? 0.85 : 1;
  return Math.max(500, Math.round(goldValue * dipMult * medalMult));
}

export function startCombat(
  state: GameState,
  params: StartCombatParams,
): CombatState {
  const attackerHero = params.attackerHeroId
    ? state.heroes[params.attackerHeroId] ?? null
    : null;
  const defenderHero = params.defenderHeroId
    ? state.heroes[params.defenderHeroId] ?? null
    : null;
  const town = params.townId ? state.towns[params.townId] ?? null : null;
  const siege = town ? createSiegeState(town, attackerHero) : null;

  const attTactics = getHeroSkillValue(attackerHero, 'tactics');
  const defTactics = getHeroSkillValue(defenderHero, 'tactics');
  const tacticsToCols = (adv: number): number => (adv >= 7 ? 3 : adv >= 5 ? 2 : adv >= 3 ? 1 : 0);
  const attAdvCols = attTactics > defTactics ? tacticsToCols(attTactics - defTactics) : 0;
  const defAdvCols = defTactics > attTactics ? tacticsToCols(defTactics - attTactics) : 0;

  const attackerUnits = spawnSideUnits(
    state,
    params.attackerArmy,
    'attacker',
    attackerHero,
    params.defenderArmy,
    Boolean(siege),
    attAdvCols,
  );
  const defenderUnits = spawnSideUnits(
    state,
    params.defenderArmy,
    'defender',
    defenderHero,
    params.attackerArmy,
    Boolean(siege),
    defAdvCols,
  );

  const units = [...attackerUnits, ...defenderUnits];
  const obstacles = generateBattlefieldObstacles(
    state,
    params.terrain,
    Boolean(siege),
  );

  const combat: CombatState = {
    id: `combat_${state.date.totalDays}_${nextInt(state, 1000, 9999)}`,
    terrain: params.terrain,
    round: 1,
    phase: 'active',
    attackerPlayerId: params.attackerPlayerId,
    defenderPlayerId: params.defenderPlayerId,
    attackerHeroId: params.attackerHeroId,
    defenderHeroId: params.defenderHeroId,
    townId: params.townId,
    neutralObjectId: params.neutralObjectId,
    units,
    turnOrder: [],
    activeUnitId: null,
    attackerCastThisRound: false,
    defenderCastThisRound: false,
    obstacles,
    siege,
    autoCombat: Boolean(params.autoCombat),
    attackerAutoCombat: Boolean(params.autoCombat),
    defenderAutoCombat: false,
    log: [],
    outcome: null,
    surrenderCost:
      params.defenderPlayerId !== null
        ? computeSurrenderCost(params.attackerArmy, attackerHero)
        : undefined,
  };

  rebuildTurnOrder(state, combat);
  combat.activeUnitId = combat.turnOrder[0] ?? null;

  addCombatLog(
    combat,
    siege
      ? `Siege of ${town?.name ?? 'Town'} begins (${siege.fortificationLevel.toUpperCase()})!`
      : 'Battle commences on the field!',
    'system',
  );

  // Execute start-of-round 1 passive effects (Wraith mana drain, siege towers/catapults)
  executeRoundStartPassives(state, combat);

  state.combat = combat;
  return combat;
}

// -----------------------------------------------------------------------------
// Turn Order & Round Management
// -----------------------------------------------------------------------------

function rebuildTurnOrder(state: GameState, combat: CombatState): void {
  const ready = combat.units.filter(
    (u) => u.count > 0 && !u.hasActedThisRound && !u.hasWaitedThisRound,
  );
  const waited = combat.units.filter(
    (u) => u.count > 0 && !u.hasActedThisRound && u.hasWaitedThisRound,
  );

  ready.sort((a, b) => {
    const sa = getUnitEffectiveSpeed(state, combat, a);
    const sb = getUnitEffectiveSpeed(state, combat, b);
    if (sb !== sa) return sb - sa;
    // Attacker wins speed ties on round 1, alternates on even rounds
    if (a.side !== b.side) {
      return combat.round % 2 === 1
        ? a.side === 'attacker'
          ? -1
          : 1
        : a.side === 'defender'
          ? -1
          : 1;
    }
    return a.slotIndex - b.slotIndex;
  });

  // Waited units act in REVERSE speed order (slowest waited unit acts first!)
  waited.sort((a, b) => {
    const sa = getUnitEffectiveSpeed(state, combat, a);
    const sb = getUnitEffectiveSpeed(state, combat, b);
    if (sa !== sb) return sa - sb;
    return a.slotIndex - b.slotIndex;
  });

  combat.turnOrder = [...ready.map((u) => u.id), ...waited.map((u) => u.id)];
}

function advanceCombatTurn(state: GameState, combat: CombatState): void {
  if (checkCombatEnded(state, combat)) return;

  rebuildTurnOrder(state, combat);
  if (combat.turnOrder.length > 0) {
    combat.activeUnitId = combat.turnOrder[0];
    // Skip blinded units automatically
    const nextUnit = combat.units.find((u) => u.id === combat.activeUnitId);
    if (nextUnit && hasStatus(nextUnit, 'blind')) {
      nextUnit.hasActedThisRound = true;
      addCombatLog(
        combat,
        `${CREATURES[nextUnit.creatureId].pluralName} are Blinded and cannot act.`,
        'spell',
      );
      advanceCombatTurn(state, combat);
    } else if (nextUnit && hasStatus(nextUnit, 'berserk')) {
      removeStatus(nextUnit, 'berserk');
      const attacks = getValidAttackHexes(state, combat, nextUnit.id, true);
      if (attacks.length > 0) {
        const nearest = [...attacks].sort((a, b) => {
          const ua = combat.units.find((u) => u.id === a.targetUnitId);
          const ub = combat.units.find((u) => u.id === b.targetUnitId);
          return (
            (ua ? hexDistance(nextUnit.hex, ua.hex) : 99) -
            (ub ? hexDistance(nextUnit.hex, ub.hex) : 99)
          );
        })[0];
        const bTarget = combat.units.find((u) => u.id === nearest.targetUnitId);
        if (bTarget && nearest.attackFromHexes.length > 0) {
          const fromHex = nearest.attackFromHexes[0];
          const traveled = hexesEqual(fromHex, nextUnit.hex)
            ? 0
            : moveUnitToHex(combat, nextUnit, fromHex);
          if (nextUnit.count > 0) {
            addCombatLog(
              combat,
              `${CREATURES[nextUnit.creatureId].pluralName} attack ${CREATURES[bTarget.creatureId].pluralName} in a Berserk rage!`,
              'spell',
            );
            executeSingleStrike(state, combat, nextUnit, bTarget, false, traveled, false);
          }
        }
      }
      nextUnit.hasActedThisRound = true;
      advanceCombatTurn(state, combat);
    }
    return;
  }

  // Start a new combat round!
  combat.round += 1;
  combat.attackerCastThisRound = false;
  combat.defenderCastThisRound = false;

  for (const u of combat.units) {
    if (u.count <= 0) continue;
    u.hasActedThisRound = false;
    u.hasWaitedThisRound = false;
    u.isDefending = false;
    u.retaliationsRemaining = u.maxRetaliations;
    const cs = getStatus(u, 'counterstrike');
    if (cs) {
      u.retaliationsRemaining += cs.mastery === 'advanced' || cs.mastery === 'expert' ? 2 : 1;
    }

    // Tick down status effects
    for (const eff of u.statusEffects) {
      eff.remainingRounds -= 1;
    }
    u.statusEffects = u.statusEffects.filter((e) => e.remainingRounds > 0);

    // Restore maxHp if Aging expired
    const baseHp = CREATURES[u.creatureId].hp;
    if (!hasStatus(u, 'aging') && u.maxHp !== baseHp) {
      u.maxHp = baseHp;
      u.currentHp = Math.min(u.currentHp, u.maxHp);
    }

    // Wight / Wraith regenerate top unit at round start
    if (hasCreatureAbility(CREATURES[u.creatureId], 'regenerate_top')) {
      u.currentHp = u.maxHp;
    }
  }

  // Tick down temporary obstacles (Fire Wall, Force Field)
  for (const obs of combat.obstacles) {
    if (obs.remainingRounds !== undefined) {
      obs.remainingRounds -= 1;
    }
  }
  combat.obstacles = combat.obstacles.filter(
    (o) => o.remainingRounds === undefined || o.remainingRounds > 0,
  );

  addCombatLog(combat, `--- Round ${combat.round} ---`, 'system');
  executeRoundStartPassives(state, combat);

  if (checkCombatEnded(state, combat)) return;

  rebuildTurnOrder(state, combat);
  combat.activeUnitId = combat.turnOrder[0] ?? null;
}

function executeRoundStartPassives(state: GameState, combat: CombatState): void {
  // 1. Wraith Mana Drain (-2 mana from opposing hero each round)
  for (const side of ['attacker', 'defender'] as const) {
    const hasWraith = combat.units.some(
      (u) =>
        u.side === side &&
        u.count > 0 &&
        hasCreatureAbility(CREATURES[u.creatureId], 'mana_drain'),
    );
    if (hasWraith) {
      const oppHero = getSideHero(
        state,
        combat,
        side === 'attacker' ? 'defender' : 'attacker',
      );
      if (oppHero && oppHero.mana > 0) {
        const drained = Math.min(2, oppHero.mana);
        oppHero.mana -= drained;
        addCombatLog(
          combat,
          `Wraiths drain ${drained} mana from ${oppHero.name}.`,
          'ability',
        );
      }
    }
  }

  // 2. War Machines (Ballista & First Aid Tent) for both heroes
  for (const side of ['attacker', 'defender'] as const) {
    const hero = getSideHero(state, combat, side);
    if (!hero) continue;

    // Ballista
    if (hero.warMachines.ballista) {
      const enemies = combat.units.filter((u) => u.side !== side && u.count > 0);
      if (enemies.length > 0) {
        const target = enemies[nextInt(state, 0, enemies.length - 1)];
        const stats = getHeroEffectiveStats(hero);
        const grailAtk = getGrailHeroStatBonuses(state, hero.ownerId).attack;
        const artLvl = getHeroSkillLevel(hero, 'artillery');
        const shots = artLvl === 'advanced' || artLvl === 'expert' ? 2 : 1;
        const doubleChance =
          artLvl === 'expert' ? 1.0 : artLvl === 'advanced' ? 0.75 : artLvl === 'basic' ? 0.5 : 0;
        const artSpecMult =
          hero.specialty.kind === 'skill' && hero.specialty.targetId === 'artillery'
            ? 1 + (hero.specialty.perLevelBonus ?? 0.05) * hero.level
            : 1;
        const torosarBonus =
          hero.specialty.kind === 'stats' &&
          (!hero.specialty.targetId || hero.specialty.targetId === 'ballista')
            ? hero.specialty.flatBonus ?? 1
            : 0;
        for (let s = 0; s < shots && target.count > 0; s++) {
          const baseDmg = nextInt(state, 2, 3) * (stats.attack + grailAtk + torosarBonus + 1);
          const doubleRoll = doubleChance > 0 && nextRandom(state) < doubleChance ? 2.0 : 1.0;
          const dmg = Math.max(5, Math.round(baseDmg * doubleRoll * artSpecMult));
          const kills = applyDamageToUnit(combat, target, dmg);
          addCombatLog(
            combat,
            `${hero.name}'s Ballista hits ${CREATURES[target.creatureId].pluralName} for ${dmg} damage (${kills} slain).`,
            'siege',
          );
        }
      }
    }

    // First Aid Tent
    if (hero.warMachines.firstAidTent) {
      const injured = combat.units.find(
        (u) => u.side === side && u.count > 0 && u.currentHp < u.maxHp,
      );
      if (injured) {
        const faLvl = getHeroSkillLevel(hero, 'first_aid');
        const healBase =
          faLvl === 'expert' ? 100 : faLvl === 'advanced' ? 75 : faLvl === 'basic' ? 50 : 25;
        const faSpecMult =
          hero.specialty.kind === 'skill' && hero.specialty.targetId === 'first_aid'
            ? 1 + (hero.specialty.perLevelBonus ?? 0.05) * hero.level
            : 1;
        const healMax = Math.round(healBase * faSpecMult);
        const heal = nextInt(state, Math.floor(healMax * 0.5), healMax);
        const before = injured.currentHp;
        injured.currentHp = Math.min(injured.maxHp, injured.currentHp + heal);
        const healed = injured.currentHp - before;
        if (healed > 0) {
          addCombatLog(
            combat,
            `${hero.name}'s First Aid Tent heals ${CREATURES[injured.creatureId].name} for ${healed} HP.`,
            'ability',
          );
        }
      }
    }
  }

  // 3. Siege Catapult & Arrow Towers
  if (combat.siege) {
    // Attacker Catapult fires at intact walls/gate
    if (combat.siege.catapultAlive) {
      const attackerHero = getSideHero(state, combat, 'attacker');
      const ballistics = getHeroSkillLevel(attackerHero, 'ballistics');
      const hitChance =
        ballistics === 'expert' ? 0.95 : ballistics === 'advanced' ? 0.85 : ballistics === 'basic' ? 0.75 : 0.6;
      const dmgPerHit = ballistics === 'expert' ? 2 : 1;

      for (let shot = 0; shot < combat.siege.catapultShotsPerRound; shot++) {
        const intactWalls = Object.values(combat.siege.walls).filter(
          (w) => w.state !== 'destroyed',
        );
        if (intactWalls.length === 0) break;
        // Prioritize gate first
        const targetWall =
          intactWalls.find((w) => w.id === 'gate') ??
          intactWalls[nextInt(state, 0, intactWalls.length - 1)];

        if (nextRandom(state) <= hitChance) {
          targetWall.hp = Math.max(0, targetWall.hp - dmgPerHit);
          targetWall.state =
            targetWall.hp === 0 ? 'destroyed' : 'damaged';
          addCombatLog(
            combat,
            `Catapult strikes ${targetWall.id.replace(/_/g, ' ')} (${targetWall.state})!`,
            'siege',
          );
        } else {
          addCombatLog(combat, 'Catapult boulder misses the fortifications.', 'siege');
        }
      }
    }

    // Defender Arrow Towers fire at attacker units
    const attackers = combat.units.filter(
      (u) => u.side === 'attacker' && u.count > 0,
    );
    for (const tower of combat.siege.arrowTowers) {
      if (!tower.alive || attackers.length === 0) continue;
      const aliveAttackers = attackers.filter((u) => u.count > 0);
      if (aliveAttackers.length === 0) break;
      const target = aliveAttackers[nextInt(state, 0, aliveAttackers.length - 1)];
      const dmg = nextInt(state, tower.minDamage, tower.maxDamage);
      const kills = applyDamageToUnit(combat, target, dmg);
      addCombatLog(
        combat,
        `${tower.id.replace(/_/g, ' ')} fires at ${CREATURES[target.creatureId].pluralName} for ${dmg} damage (${kills} slain).`,
        'siege',
      );
    }
  }
}

// -----------------------------------------------------------------------------
// Hex Occupancy, Reachability & Valid Attacks
// -----------------------------------------------------------------------------

function buildBlockedHexMap(
  combat: CombatState,
  movingUnit: CombatUnit,
): Set<string> {
  const blocked = new Set<string>();
  const def = CREATURES[movingUnit.creatureId];
  const isFlying = hasCreatureAbility(def, 'flying');

  for (const u of combat.units) {
    if (u.count <= 0 || u.id === movingUnit.id) continue;
    for (const h of getUnitOccupiedHexes(u)) {
      blocked.add(hexKey(h));
    }
  }

  for (const obs of combat.obstacles) {
    if (!obs.blocksMovement) continue;
    if (isFlying && obs.kind !== 'force_field') continue;
    for (const h of obs.hexes) {
      blocked.add(hexKey(h));
    }
  }

  return blocked;
}

function canUnitStandAt(
  combat: CombatState,
  unit: CombatUnit,
  head: HexCoord,
  blocked: Set<string>,
  facingOverride?: 'right' | 'left',
): boolean {
  if (!isValidHex(head)) return false;
  const def = CREATURES[unit.creatureId];
  const isFlying = hasCreatureAbility(def, 'flying');
  const facing = facingOverride ?? unit.facing;
  const tail = getTailHex(head, facing, def.size);

  const footprint = tail ? [head, tail] : [head];
  for (const h of footprint) {
    if (!isValidHex(h)) return false;
    if (blocked.has(hexKey(h))) return false;
    if (!isFlying && isWallHexBlocking(combat, h, unit.side)) return false;
  }
  return true;
}

export function getReachableHexes(
  state: GameState,
  combat: CombatState,
  unitId: string,
): HexCoord[] {
  const unit = combat.units.find((u) => u.id === unitId);
  if (!unit || unit.count <= 0) return [];
  const def = CREATURES[unit.creatureId];
  const speed = getUnitEffectiveSpeed(state, combat, unit);
  const isFlying = hasCreatureAbility(def, 'flying');
  const blocked = buildBlockedHexMap(combat, unit);

  if (isFlying) {
    const reachable: HexCoord[] = [];
    for (let row = 0; row < COMBAT_GRID_ROWS; row++) {
      for (let col = 0; col < COMBAT_GRID_COLS; col++) {
        const h = { col, row };
        if (hexesEqual(h, unit.hex)) continue;
        if (hexDistance(unit.hex, h) <= speed && canUnitStandAt(combat, unit, h, blocked)) {
          reachable.push(h);
        }
      }
    }
    return reachable;
  }

  // BFS for ground units
  const visited = new Map<string, number>();
  const queue: Array<{ hex: HexCoord; dist: number }> = [
    { hex: unit.hex, dist: 0 },
  ];
  visited.set(hexKey(unit.hex), 0);
  const reachable: HexCoord[] = [];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.dist >= speed) continue;

    // Entering moat stops further movement for non-flying attackers
    if (
      curr.dist > 0 &&
      unit.side === 'attacker' &&
      isMoatHex(combat, curr.hex)
    ) {
      continue;
    }

    for (const next of getHexNeighbors(curr.hex)) {
      const k = hexKey(next);
      const nextDist = curr.dist + 1;
      if (visited.has(k) && visited.get(k)! <= nextDist) continue;
      if (!canUnitStandAt(combat, unit, next, blocked)) continue;
      visited.set(k, nextDist);
      reachable.push(next);
      queue.push({ hex: next, dist: nextDist });
    }
  }

  return reachable;
}

export function canUnitShoot(combat: CombatState, unit: CombatUnit): boolean {
  const def = CREATURES[unit.creatureId];
  if (!hasCreatureAbility(def, 'shooter')) return false;
  if (unit.shotsRemaining <= 0) return false;
  const fgt = getStatus(unit, 'forgetfulness');
  if (fgt && (fgt.mastery === 'advanced' || fgt.mastery === 'expert')) return false;

  // Blocked in melee if any live enemy is adjacent
  const adjacentEnemy = combat.units.some(
    (other) =>
      other.count > 0 && other.side !== unit.side && areUnitsAdjacent(unit, other),
  );
  return !adjacentEnemy;
}

/**
 * Resolves a valid (head, tail) landing placement for a 2-hex creature attacking
 * `targetUnit` from `desiredApproachHex` (supporting ALL 6 hex directions around
 * both 1-hex and 2-hex targets, including both head-at-approach and tail-at-approach,
 * plus staying in place when already adjacent).
 */
export function resolveTwoHexAttackPlacement(
  combat: CombatState,
  unit: CombatUnit,
  targetUnit: CombatUnit,
  desiredApproachHex?: HexCoord,
): { head: HexCoord; tail: HexCoord } | null {
  const def = CREATURES[unit.creatureId];
  if (!def || def.size !== 2) return null;

  const dir = unit.facing === 'right' ? 1 : -1;
  const enemyHexes = getUnitOccupiedHexes(targetUnit);
  if (enemyHexes.length === 0) return null;
  const blocked = buildBlockedHexMap(combat, unit);

  const validateHead = (head: HexCoord): { head: HexCoord; tail: HexCoord } | null => {
    const tail = getTailHex(head, unit.facing, 2);
    if (!tail) return null;
    if (!canUnitStandAt(combat, unit, head, blocked, unit.facing)) return null;
    const touches = enemyHexes.some(
      (eh) => hexDistance(head, eh) <= 1 || hexDistance(tail, eh) <= 1,
    );
    return touches ? { head: { ...head }, tail: { ...tail } } : null;
  };

  if (desiredApproachHex) {
    // 1. Already adjacent stay-in-place if desiredApproachHex matches current head or tail
    if (
      areUnitsAdjacent(unit, targetUnit) &&
      (hexesEqual(desiredApproachHex, unit.hex) ||
        (unit.tailHex && hexesEqual(desiredApproachHex, unit.tailHex)))
    ) {
      const curTail = unit.tailHex ?? getTailHex(unit.hex, unit.facing, 2)!;
      return { head: { ...unit.hex }, tail: { ...curTail } };
    }

    // 2. Landing with head === desiredApproachHex
    const asHead = validateHead(desiredApproachHex);
    if (asHead) return asHead;

    // 3. Landing with tail === desiredApproachHex (e.g. attacker approaching right/top-right/bottom-right)
    const headFromTail: HexCoord = {
      col: desiredApproachHex.col + dir,
      row: desiredApproachHex.row,
    };
    const asTail = validateHead(headFromTail);
    if (asTail) return asTail;
  }

  // 4. Fallback: if already adjacent, stay in place; otherwise pick closest valid 2-hex placement around target
  if (areUnitsAdjacent(unit, targetUnit)) {
    const curTail = unit.tailHex ?? getTailHex(unit.hex, unit.facing, 2)!;
    return { head: { ...unit.hex }, tail: { ...curTail } };
  }

  let best: { head: HexCoord; tail: HexCoord } | null = null;
  let bestDist = Infinity;
  const seen = new Set<string>();

  for (const eh of enemyHexes) {
    for (const neighbor of getHexNeighbors(eh)) {
      const candidates: HexCoord[] = [
        neighbor,
        { col: neighbor.col + dir, row: neighbor.row },
      ];
      for (const candHead of candidates) {
        const k = hexKey(candHead);
        if (seen.has(k)) continue;
        seen.add(k);
        const placed = validateHead(candHead);
        if (!placed) continue;
        const d = hexDistance(unit.hex, placed.head);
        if (d < bestDist) {
          bestDist = d;
          best = placed;
        }
      }
    }
  }

  return best;
}

export function getValidAttackHexes(
  state: GameState,
  combat: CombatState,
  unitId: string,
  forceBerserk = false,
): ValidAttackOption[] {
  const unit = combat.units.find((u) => u.id === unitId);
  if (!unit || unit.count <= 0) return [];

  const isBerserk = forceBerserk || hasStatus(unit, 'berserk');
  const enemies = combat.units.filter(
    (u) => (isBerserk ? u.id !== unit.id : u.side !== unit.side) && u.count > 0,
  );
  const shooterReady = isBerserk ? false : canUnitShoot(combat, unit);
  const reachable = getReachableHexes(state, combat, unitId);
  const allStandHexes = [unit.hex, ...reachable];
  const def = CREATURES[unit.creatureId];

  const options: ValidAttackOption[] = [];

  for (const enemy of enemies) {
    if (shooterReady) {
      options.push({
        targetUnitId: enemy.id,
        targetHex: enemy.hex,
        isRanged: true,
        attackFromHexes: [unit.hex],
      });
      continue;
    }

    const enemyHexes = getUnitOccupiedHexes(enemy);
    const attackFromHexes: HexCoord[] = [];
    for (const stand of allStandHexes) {
      const tail = getTailHex(stand, unit.facing, def.size);
      const standFootprint = tail ? [stand, tail] : [stand];
      const touches = standFootprint.some((sh) =>
        enemyHexes.some((eh) => hexDistance(sh, eh) <= 1),
      );
      if (touches) {
        attackFromHexes.push(stand);
      }
    }

    if (attackFromHexes.length > 0) {
      options.push({
        targetUnitId: enemy.id,
        targetHex: enemy.hex,
        isRanged: false,
        attackFromHexes,
      });
    }
  }

  return options;
}

// -----------------------------------------------------------------------------
// Exact HoMM III Damage Formula & Preview
// -----------------------------------------------------------------------------

function hasSiegeObstaclePenalty(
  combat: CombatState,
  attacker: CombatUnit,
  defender: CombatUnit,
): boolean {
  if (!combat.siege) return false;
  const attDef = CREATURES[attacker.creatureId];
  if (hasCreatureAbility(attDef, 'no_obstacle_penalty')) return false;
  // Wall blocks if attacker is outside (< col 10) and defender is inside (> col 10)
  // and at least one wall section is still standing
  const acrossWall =
    (attacker.hex.col < SIEGE_WALL_COL && defender.hex.col > SIEGE_WALL_COL) ||
    (attacker.hex.col > SIEGE_WALL_COL && defender.hex.col < SIEGE_WALL_COL);
  if (!acrossWall) return false;
  return Object.values(combat.siege.walls).some((w) => w.state !== 'destroyed');
}

export function computeDamagePreview(
  state: GameState,
  combat: CombatState,
  attackerUnitId: string,
  defenderUnitId: string,
  options?: { isRanged?: boolean; hexesTraveled?: number },
): DamagePreview {
  const attacker = combat.units.find((u) => u.id === attackerUnitId);
  const defender = combat.units.find((u) => u.id === defenderUnitId);
  if (!attacker || !defender || attacker.count <= 0 || defender.count <= 0) {
    return {
      minDamage: 0,
      maxDamage: 0,
      minKills: 0,
      maxKills: 0,
      isRanged: false,
      hasRangePenalty: false,
      hasObstaclePenalty: false,
      hasMeleePenalty: false,
      willRetaliate: false,
    };
  }

  const attDef = CREATURES[attacker.creatureId];
  const defDef = CREATURES[defender.creatureId];
  const attHero = getSideHero(state, combat, attacker.side);
  const defHero = getSideHero(state, combat, defender.side);

  const isRanged = options?.isRanged ?? canUnitShoot(combat, attacker);
  const dist = getUnitDistance(attacker, defender);

  // Base min/max damage (affected by Bless / Curse)
  let baseMin = attDef.minDamage;
  let baseMax = attDef.maxDamage;
  const bless = getStatus(attacker, 'bless');
  if (bless) {
    const bonus = bless.mastery === 'advanced' || bless.mastery === 'expert' ? 1 : 0;
    const specExtra = bless.specialtyBonus ?? 0;
    baseMin = attDef.maxDamage + bonus;
    baseMax = attDef.maxDamage + bonus;
    if (specExtra > 0) {
      // Adela Bless specialty boosts blessed unit output per hero level
      baseMin += Math.round(specExtra * 0.5);
      baseMax += Math.round(specExtra * 0.5);
    }
  }
  const curse = getStatus(attacker, 'curse');
  if (curse) {
    const penalty = curse.mastery === 'advanced' || curse.mastery === 'expert' ? 1 : 0;
    baseMin = Math.max(1, attDef.minDamage - penalty);
    baseMax = Math.max(1, attDef.minDamage - penalty);
  }

  // Attack vs Defense modifier (HoMM III exact: +5%/pt up to +300%, -2.5%/pt down to -70%)
  let effAtk = getUnitEffectiveAttack(state, combat, attacker, isRanged);
  const effDef = getUnitEffectiveDefense(state, combat, defender);

  // Slayer spell bonus (+8 Attack vs Dragons/tier-7, or tier 6-7 at Advanced/Expert)
  const slayer = getStatus(attacker, 'slayer');
  if (
    slayer &&
    (defDef.tier === 7 ||
      ((slayer.mastery === 'advanced' || slayer.mastery === 'expert') && defDef.tier >= 6))
  ) {
    effAtk += 8 + (slayer.specialtyBonus ?? 0);
  }

  const diff = effAtk - effDef;
  const statMod =
    diff >= 0
      ? 1 + Math.min(3.0, diff * 0.05)
      : 1 - Math.min(0.7, Math.abs(diff) * 0.025);

  // Offensive bonuses (Offense / Archery / Specialty / Jousting)
  let bonusMod = 1.0;
  if (bless?.specialtyBonus) {
    bonusMod += bless.specialtyBonus * 0.03;
  }
  if (isRanged) {
    const archVal = getHeroSkillValue(attHero, 'archery');
    const archFrac = archVal > 2 ? archVal / 100 : archVal;
    const archSpecMult =
      attHero?.specialty.kind === 'skill' && attHero.specialty.targetId === 'archery'
        ? 1 + (attHero.specialty.perLevelBonus ?? 0.05) * attHero.level
        : 1;
    const artArch = sumArtifactEffect(attHero, 'archer_damage_pct');
    bonusMod += archFrac * archSpecMult + (artArch > 2 ? artArch / 100 : artArch);
  } else {
    const offVal = getHeroSkillValue(attHero, 'offense');
    const offFrac = offVal > 2 ? offVal / 100 : offVal;
    const offSpecMult =
      attHero?.specialty.kind === 'skill' && attHero.specialty.targetId === 'offense'
        ? 1 + (attHero.specialty.perLevelBonus ?? 0.05) * attHero.level
        : 1;
    bonusMod += offFrac * offSpecMult;

    // Cavalier / Champion Jousting (+5% per hex traveled)
    const traveled = options?.hexesTraveled ?? 0;
    if (
      traveled > 0 &&
      hasCreatureAbility(attDef, 'jousting') &&
      !hasCreatureAbility(defDef, 'immune_to_jousting')
    ) {
      bonusMod += traveled * 0.05;
    }
  }

  // Angel / Archangel vs Devil / Arch Devil hate (+50% damage)
  if (
    (hasCreatureAbility(attDef, 'hates_devils') &&
      (defender.creatureId === 'devil' || defender.creatureId === 'arch_devil')) ||
    ((attacker.creatureId === 'devil' || attacker.creatureId === 'arch_devil') &&
      hasCreatureAbility(defDef, 'hates_devils'))
  ) {
    bonusMod += 0.5;
  }

  // Defensive reductions (Armorer + Specialty, Shield, Air Shield)
  let defReduction = 1.0;
  const armorVal = getHeroSkillValue(defHero, 'armorer');
  const armorFrac = armorVal > 2 ? armorVal / 100 : armorVal;
  const armorSpecMult =
    defHero?.specialty.kind === 'skill' && defHero.specialty.targetId === 'armorer'
      ? 1 + (defHero.specialty.perLevelBonus ?? 0.05) * defHero.level
      : 1;
  defReduction *= Math.max(0.25, 1 - armorFrac * armorSpecMult);

  if (!isRanged) {
    const shield = getStatus(defender, 'shield');
    if (shield) {
      defReduction *=
        shield.mastery === 'advanced' || shield.mastery === 'expert' ? 0.7 : 0.85;
    }
  } else {
    const airShield = getStatus(defender, 'air_shield');
    if (airShield) {
      defReduction *=
        airShield.mastery === 'advanced' || airShield.mastery === 'expert' ? 0.5 : 0.75;
    }
  }

  // Range / Obstacle / Melee / Basic Forgetfulness penalties
  const noRangePen = hasEquippedArtifactEffect(attHero, 'no_range_penalty');
  const hasRangePenalty = isRanged && dist > 10 && !noRangePen;
  const hasObstaclePenalty =
    isRanged && !noRangePen && hasSiegeObstaclePenalty(combat, attacker, defender);
  const hasMeleePenalty =
    !isRanged &&
    hasCreatureAbility(attDef, 'shooter') &&
    !hasCreatureAbility(attDef, 'no_melee_penalty') &&
    !noRangePen;
  const fgtStatus = isRanged ? getStatus(attacker, 'forgetfulness') : undefined;
  const hasForgetfulnessPenalty =
    Boolean(fgtStatus && (fgtStatus.mastery === 'none' || fgtStatus.mastery === 'basic'));

  let penaltyMult = 1.0;
  if (hasRangePenalty) penaltyMult *= 0.5;
  if (hasObstaclePenalty) penaltyMult *= 0.5;
  if (hasMeleePenalty) penaltyMult *= 0.5;
  if (hasForgetfulnessPenalty) penaltyMult *= 0.5;

  const mult = statMod * bonusMod * defReduction * penaltyMult;
  const minDamage = Math.max(1, Math.floor(baseMin * attacker.count * mult));
  const maxDamage = Math.max(minDamage, Math.floor(baseMax * attacker.count * mult));

  const calcKills = (dmg: number) => {
    if (dmg < defender.currentHp) return 0;
    const rem = dmg - defender.currentHp;
    return Math.min(defender.count, 1 + Math.floor(rem / Math.max(1, defender.maxHp)));
  };

  const willRetaliate =
    !isRanged &&
    !hasCreatureAbility(attDef, 'no_retaliation') &&
    defender.retaliationsRemaining > 0 &&
    !hasStatus(defender, 'blind');

  return {
    minDamage,
    maxDamage,
    minKills: calcKills(minDamage),
    maxKills: calcKills(maxDamage),
    isRanged,
    hasRangePenalty,
    hasObstaclePenalty,
    hasMeleePenalty,
    willRetaliate,
  };
}

function applyDamageToUnit(
  combat: CombatState,
  target: CombatUnit,
  damage: number,
): number {
  if (damage <= 0 || target.count <= 0) return 0;

  // Clones die from any hit
  if (target.isClone) {
    const died = target.count;
    target.count = 0;
    target.currentHp = 0;
    addCombatLog(combat, `The cloned ${CREATURES[target.creatureId].pluralName} shatter!`, 'spell');
    return died;
  }

  // Damage wakes up Blinded units
  if (hasStatus(target, 'blind')) {
    removeStatus(target, 'blind');
  }

  let kills = 0;
  let remaining = damage;
  if (remaining >= target.currentHp) {
    remaining -= target.currentHp;
    kills += 1;
    const extraKills = Math.floor(remaining / Math.max(1, target.maxHp));
    kills += extraKills;
    remaining -= extraKills * Math.max(1, target.maxHp);
    if (kills >= target.count) {
      kills = target.count;
      target.count = 0;
      target.currentHp = 0;
    } else {
      target.count -= kills;
      target.currentHp = target.maxHp - remaining;
      if (target.currentHp <= 0) {
        target.currentHp = target.maxHp;
      }
    }
  } else {
    target.currentHp -= remaining;
  }

  return kills;
}

// -----------------------------------------------------------------------------
// Executing Strikes, Retaliations, Creature Abilities & Morale/Luck
// -----------------------------------------------------------------------------

function rollLuckMultiplier(
  state: GameState,
  combat: CombatState,
  attacker: CombatUnit,
): number {
  const luck = getUnitEffectiveLuck(state, combat, attacker);
  if (luck > 0) {
    const chance = luck / 24;
    if (nextRandom(state) < chance) {
      addCombatLog(
        combat,
        `Good Luck shines on ${CREATURES[attacker.creatureId].pluralName}! (2× damage)`,
        'luck',
      );
      return 2.0;
    }
  } else if (luck < 0) {
    const chance = Math.abs(luck) / 24;
    if (nextRandom(state) < chance) {
      addCombatLog(
        combat,
        `Bad Luck curses ${CREATURES[attacker.creatureId].pluralName}! (½ damage)`,
        'luck',
      );
      return 0.5;
    }
  }
  return 1.0;
}

function executeSingleStrike(
  state: GameState,
  combat: CombatState,
  attacker: CombatUnit,
  defender: CombatUnit,
  isRanged: boolean,
  hexesTraveled: number,
  isRetaliation: boolean,
  damageMultOverride = 1,
): { damage: number; kills: number } {
  if (attacker.count <= 0 || defender.count <= 0) {
    return { damage: 0, kills: 0 };
  }

  const attDef = CREATURES[attacker.creatureId];
  const defDef = CREATURES[defender.creatureId];
  const preview = computeDamagePreview(state, combat, attacker.id, defender.id, {
    isRanged,
    hexesTraveled,
  });

  let dmg = nextInt(state, preview.minDamage, preview.maxDamage);
  if (damageMultOverride !== 1) {
    dmg = Math.max(1, Math.round(dmg * damageMultOverride));
  }

  // Luck roll (not on retaliation)
  if (!isRetaliation) {
    dmg = Math.max(1, Math.round(dmg * rollLuckMultiplier(state, combat, attacker)));
  }

  // Dread Knight Death Blow (20% chance for double damage)
  if (hasCreatureAbility(attDef, 'death_blow') && nextRandom(state) < 0.2) {
    dmg *= 2;
    addCombatLog(
      combat,
      `${attDef.pluralName} unleash a devastating Death Blow!`,
      'ability',
    );
  }

  const kills = applyDamageToUnit(combat, defender, dmg);
  addCombatLog(
    combat,
    `${attDef.pluralName} ${isRetaliation ? 'retaliate against' : isRanged ? 'shoot' : 'strike'} ${defDef.pluralName} for ${dmg} damage (${kills} perished).`,
    'attack',
  );

  // Vampire Lord Life Drain (restores HP & revives fallen Vampire Lords when hurting living)
  if (
    hasCreatureAbility(attDef, 'life_drain') &&
    !hasCreatureAbility(defDef, 'undead') &&
    dmg > 0 &&
    attacker.count > 0
  ) {
    const maxTotalHp = attacker.initialCount * attacker.maxHp;
    const currentTotalHp = (attacker.count - 1) * attacker.maxHp + attacker.currentHp;
    const newTotalHp = Math.min(maxTotalHp, currentTotalHp + dmg);
    const healed = newTotalHp - currentTotalHp;
    if (healed > 0) {
      const oldCount = attacker.count;
      attacker.count = Math.ceil(newTotalHp / attacker.maxHp);
      const rem = newTotalHp % attacker.maxHp;
      attacker.currentHp = rem === 0 ? attacker.maxHp : rem;
      const revived = attacker.count - oldCount;
      addCombatLog(
        combat,
        `${attDef.pluralName} drain ${healed} life${revived > 0 ? ` (${revived} revived)` : ''}!`,
        'ability',
      );
    }
  }

  // Lich / Power Lich Death Cloud OR Magog Fireball splash (6 adjacent hexes)
  if (isRanged && (hasCreatureAbility(attDef, 'death_cloud') || attacker.creatureId === 'magog')) {
    const isMagogFireball = attacker.creatureId === 'magog';
    const cloudHexes = getHexNeighbors(defender.hex);
    const hitUnits = new Set<string>([defender.id]);
    for (const h of cloudHexes) {
      for (const u of combat.units) {
        if (u.count <= 0 || hitUnits.has(u.id)) continue;
        const uDef = CREATURES[u.creatureId];
        if (!isMagogFireball && hasCreatureAbility(uDef, 'undead')) continue;
        if (isMagogFireball && isImmuneToFireSplash(uDef)) continue;
        if (getUnitOccupiedHexes(u).some((uh) => hexesEqual(uh, h))) {
          hitUnits.add(u.id);
          const splashDmg = Math.max(1, Math.round(dmg * (isMagogFireball ? 0.5 : 0.75)));
          const splashKills = applyDamageToUnit(combat, u, splashDmg);
          addCombatLog(
            combat,
            isMagogFireball
              ? `Fireball blast scorches ${uDef.pluralName} for ${splashDmg} damage (${splashKills} perished).`
              : `Death Cloud engulfs ${uDef.pluralName} for ${splashDmg} damage (${splashKills} perished).`,
            'ability',
          );
        }
      }
    }
  }

  // Dragon Breath (melee splashes onto unit directly behind defender)
  if (!isRanged && hasCreatureAbility(attDef, 'dragon_breath')) {
    const dc = Math.sign(defender.hex.col - attacker.hex.col);
    const dr = Math.sign(defender.hex.row - attacker.hex.row);
    const behindHex: HexCoord = { col: defender.hex.col + dc, row: defender.hex.row + dr };
    if (isValidHex(behindHex)) {
      const behindUnit = combat.units.find(
        (u) =>
          u.count > 0 &&
          u.id !== attacker.id &&
          u.id !== defender.id &&
          getUnitOccupiedHexes(u).some((uh) => hexesEqual(uh, behindHex)),
      );
      if (behindUnit) {
        const bKills = applyDamageToUnit(combat, behindUnit, dmg);
        addCombatLog(
          combat,
          `Dragon Breath scorches ${CREATURES[behindUnit.creatureId].pluralName} for ${dmg} damage (${bKills} perished)!`,
          'ability',
        );
      }
    }
  }

  // On-hit status abilities (Curse, Aging, Disease)
  if (defender.count > 0) {
    if (hasCreatureAbility(attDef, 'curse') && nextRandom(state) < 0.25) {
      applyStatus(defender, { type: 'curse', remainingRounds: 3, power: 1, mastery: 'basic' });
      addCombatLog(combat, `${defDef.pluralName} are Cursed!`, 'ability');
    }
    if (hasCreatureAbility(attDef, 'aging') && nextRandom(state) < 0.2) {
      applyStatus(defender, { type: 'aging', remainingRounds: 3, power: 1, mastery: 'basic' });
      defender.maxHp = Math.max(1, Math.floor(defDef.hp / 2));
      defender.currentHp = Math.min(defender.currentHp, defender.maxHp);
      addCombatLog(combat, `${defDef.pluralName} are stricken with Aging (Max HP halved)!`, 'ability');
    }
    if (
      hasCreatureAbility(attDef, 'disease') &&
      !hasCreatureAbility(defDef, 'undead') &&
      nextRandom(state) < 0.2
    ) {
      applyStatus(defender, { type: 'disease', remainingRounds: 3, power: 2, mastery: 'basic' });
      addCombatLog(combat, `${defDef.pluralName} contract Disease (-2 Atk / -2 Def)!`, 'ability');
    }
  }

  // Fire Shield reflection on melee attack (spell or Efreet Sultan innate 20%)
  const fs = getStatus(defender, 'fire_shield');
  const hasInnateFireShield = defender.creatureId === 'efreet_sultan';
  if (!isRanged && (fs || hasInnateFireShield) && dmg > 0 && attacker.count > 0 && !isImmuneToFireSplash(attDef)) {
    const pct = fs
      ? fs.mastery === 'expert'
        ? 0.3
        : fs.mastery === 'advanced'
          ? 0.25
          : 0.2
      : 0.2;
    const reflect = Math.max(1, Math.round(dmg * pct));
    const rKills = applyDamageToUnit(combat, attacker, reflect);
    addCombatLog(
      combat,
      `Fire Shield burns ${attDef.pluralName} for ${reflect} damage (${rKills} perished).`,
      fs ? 'spell' : 'ability',
    );
  }

  return { damage: dmg, kills };
}

function moveUnitToHex(
  combat: CombatState,
  unit: CombatUnit,
  destHex: HexCoord,
): number {
  const def = CREATURES[unit.creatureId];
  const dist = hexDistance(unit.hex, destHex);
  if (def.size === 1) {
    if (destHex.col > unit.hex.col) unit.facing = 'right';
    else if (destHex.col < unit.hex.col) unit.facing = 'left';
  }

  unit.hex = { ...destHex };
  unit.tailHex = getTailHex(unit.hex, unit.facing, def.size);

  // Drawbridge opens if defender steps on gate
  if (combat.siege && unit.side === 'defender' && destHex.col === SIEGE_WALL_COL && destHex.row === 5) {
    combat.siege.drawbridgeOpen = true;
  }

  // Moat damage for non-flying attackers stepping into moat
  if (
    combat.siege &&
    unit.side === 'attacker' &&
    !hasCreatureAbility(def, 'flying') &&
    isMoatHex(combat, destHex)
  ) {
    const kills = applyDamageToUnit(combat, unit, combat.siege.moatDamage);
    addCombatLog(
      combat,
      `${def.pluralName} suffer ${combat.siege.moatDamage} moat damage (${kills} perished)!`,
      'siege',
    );
  }

  // Trigger hazard obstacles (Fire Wall, Land Mine) for walking units
  if (!hasCreatureAbility(def, 'flying')) {
    for (const obs of combat.obstacles) {
      if (!obs.hexes.some((h) => hexesEqual(h, destHex))) continue;
      if (obs.kind === 'fire_wall' && obs.damage) {
        const kills = applyDamageToUnit(combat, unit, obs.damage);
        addCombatLog(combat, `${def.pluralName} walk through Fire Wall (${obs.damage} dmg, ${kills} slain).`, 'spell');
      } else if (obs.kind === 'land_mine' && obs.ownerSide !== unit.side && obs.damage) {
        const kills = applyDamageToUnit(combat, unit, obs.damage);
        obs.remainingRounds = 0;
        addCombatLog(combat, `${def.pluralName} trigger a Land Mine (${obs.damage} dmg, ${kills} slain)!`, 'spell');
      }
    }
  }

  return dist;
}

// -----------------------------------------------------------------------------
// Spell Execution in Combat (~45 Spells across Air/Earth/Fire/Water)
// -----------------------------------------------------------------------------

function isUnitImmuneToSpell(
  unit: CombatUnit,
  spell: SpellDefinition,
): boolean {
  const def = CREATURES[unit.creatureId];
  if (hasCreatureAbility(def, 'magic_immunity')) return true;
  const antiMagic = getStatus(unit, 'anti_magic');
  if (antiMagic && (spell.mimicSpellId ?? spell.id) !== 'dispel') {
    const maxImmuneTier =
      antiMagic.mastery === 'expert' ? 5 : antiMagic.mastery === 'advanced' ? 4 : 3;
    if (spell.tier <= maxImmuneTier) return true;
  }
  if (hasCreatureAbility(def, 'spell_immunity_1_3') && spell.tier <= 3) return true;
  if (hasCreatureAbility(def, 'spell_immunity_1_4') && spell.tier <= 4) return true;
  if (spell.isMindSpell && (hasCreatureAbility(def, 'mind_immunity') || hasCreatureAbility(def, 'undead'))) {
    return true;
  }
  if (spell.onlyUndead && !hasCreatureAbility(def, 'undead')) return true;
  if (spell.affectsUndead === false && hasCreatureAbility(def, 'undead')) return true;
  return false;
}

export function getHeroSpellMastery(hero: HeroState, spell: SpellDefinition): SkillMastery {
  const skillId = SPELL_SCHOOL_META[spell.school].skillId;
  return getHeroSkillMastery(hero, skillId);
}

export function getCombatAttackHoverPreview(
  state: GameState,
  combat: CombatState,
  attackerUnitId: string,
  targetUnitId: string,
  approachHex?: HexCoord,
): CombatAttackHoverPreview {
  const attacker = combat.units.find((u) => u.id === attackerUnitId);
  const defender = combat.units.find((u) => u.id === targetUnitId);
  if (!attacker || !defender || attacker.count <= 0 || defender.count <= 0) {
    return {
      mode: 'melee',
      minDamage: 0,
      maxDamage: 0,
      minKills: 0,
      maxKills: 0,
      targetWillRetaliate: false,
      rangedPenalty: false,
      joustBonusPct: 0,
    };
  }

  const isRanged = canUnitShoot(combat, attacker);
  let effectiveApproach = approachHex;
  if (!isRanged && approachHex && CREATURES[attacker.creatureId]?.size === 2) {
    const resolved = resolveTwoHexAttackPlacement(combat, attacker, defender, approachHex);
    if (resolved) effectiveApproach = resolved.head;
  }
  const hexesTraveled =
    !isRanged && effectiveApproach ? hexDistance(attacker.hex, effectiveApproach) : 0;

  const preview = computeDamagePreview(state, combat, attackerUnitId, targetUnitId, {
    isRanged,
    hexesTraveled,
  });

  const attDef = CREATURES[attacker.creatureId];
  const defDef = CREATURES[defender.creatureId];
  const joustBonusPct =
    !isRanged &&
    hexesTraveled > 0 &&
    hasCreatureAbility(attDef, 'jousting') &&
    !hasCreatureAbility(defDef, 'immune_to_jousting')
      ? hexesTraveled * 5
      : 0;

  return {
    mode: isRanged ? 'ranged' : 'melee',
    minDamage: preview.minDamage,
    maxDamage: preview.maxDamage,
    minKills: preview.minKills,
    maxKills: preview.maxKills,
    targetWillRetaliate: preview.willRetaliate,
    rangedPenalty: preview.hasRangePenalty || preview.hasObstaclePenalty,
    joustBonusPct,
  };
}

export function getValidCombatSpellTargets(
  state: GameState,
  combat: CombatState,
  side: CombatSide,
  spellId: SpellId,
): ValidCombatSpellTargets {
  const spell = SPELLS[spellId];
  if (!spell || spell.context !== 'combat') {
    return { isAutoCast: false, validUnitIds: [], validHexes: [], aoeRadius: 0 };
  }

  const hero = getSideHero(state, combat, side);
  const mastery: SkillMastery = hero ? getHeroSpellMastery(hero, spell) : 'none';
  const scale = spell.scaling[mastery];
  const aoeRadius =
    scale.aoeRadius ??
    (spell.targetType === 'hex_area_2' ? 2 : spell.targetType === 'hex_area_1' ? 1 : 0);

  const behaviorId: SpellId = spell.mimicSpellId ?? spellId;
  const isGlobalSpell =
    Boolean(scale.massTarget) ||
    spell.targetType === 'all_enemies' ||
    spell.targetType === 'all_allies' ||
    spell.targetType === 'all_units' ||
    spell.targetType === 'self' ||
    behaviorId === 'earthquake' ||
    behaviorId === 'armageddon' ||
    behaviorId === 'destroy_undead' ||
    behaviorId === 'death_ripple' ||
    behaviorId === 'land_mine' ||
    behaviorId === 'quicksand';

  const validUnitIds: string[] = [];
  const validHexes: HexCoord[] = [];
  const seenHex = new Set<string>();
  const pushHex = (h: HexCoord) => {
    const k = hexKey(h);
    if (!seenHex.has(k)) {
      seenHex.add(k);
      validHexes.push(h);
    }
  };

  if (
    behaviorId === 'resurrection' ||
    behaviorId === 'animate_dead' ||
    spell.resurrectLiving ||
    spell.resurrectUndead ||
    spell.targetType === 'dead_ally'
  ) {
    const isUndeadSpell = behaviorId === 'animate_dead' || Boolean(spell.resurrectUndead);
    for (const u of combat.units) {
      if (u.side !== side || u.isClone || u.isSummoned) continue;
      if (u.count >= u.initialCount && u.currentHp >= u.maxHp) continue;
      const def = CREATURES[u.creatureId];
      if (hasCreatureAbility(def, 'undead') !== isUndeadSpell) continue;
      if (isUnitImmuneToSpell(u, spell)) continue;
      validUnitIds.push(u.id);
      pushHex(u.hex);
      if (u.tailHex) pushHex(u.tailHex);
    }
    return { isAutoCast: false, validUnitIds, validHexes, aoeRadius };
  }

  if (behaviorId === 'earthquake') {
    if (combat.siege) {
      for (const w of Object.values(combat.siege.walls)) {
        if (w.state !== 'destroyed') pushHex(w.hex);
      }
    }
    return { isAutoCast: true, validUnitIds: [], validHexes, aoeRadius: 0 };
  }

  if (behaviorId === 'land_mine' || behaviorId === 'quicksand') {
    return { isAutoCast: true, validUnitIds: [], validHexes: [], aoeRadius: 0 };
  }

  if (spell.targetType === 'obstacle' || behaviorId === 'remove_obstacle') {
    for (const obs of combat.obstacles) {
      for (const h of obs.hexes) pushHex(h);
    }
    return { isAutoCast: false, validUnitIds: [], validHexes, aoeRadius: 0 };
  }

  if (spell.targetType === 'hex_area_1' || spell.targetType === 'hex_area_2') {
    for (let row = 0; row < COMBAT_GRID_ROWS; row++) {
      for (let col = 0; col < COMBAT_GRID_COLS; col++) {
        pushHex({ col, row });
      }
    }
    for (const u of combat.units) {
      if (u.count > 0 && u.side !== side && !isUnitImmuneToSpell(u, spell)) {
        validUnitIds.push(u.id);
      }
    }
    return { isAutoCast: false, validUnitIds, validHexes, aoeRadius: Math.max(1, aoeRadius) };
  }

  if (spell.targetType === 'empty_hex' || behaviorId === 'fire_wall' || behaviorId === 'force_field') {
    const occupied = new Set<string>();
    for (const u of combat.units) {
      if (u.count <= 0) continue;
      for (const h of getUnitOccupiedHexes(u)) occupied.add(hexKey(h));
    }
    for (let row = 0; row < COMBAT_GRID_ROWS; row++) {
      for (let col = 0; col < COMBAT_GRID_COLS; col++) {
        const h = { col, row };
        if (!occupied.has(hexKey(h))) pushHex(h);
      }
    }
    return { isAutoCast: false, validUnitIds: [], validHexes, aoeRadius };
  }

  // Unit-targeted or global/mass unit spells
  for (const u of combat.units) {
    if (u.count <= 0) continue;
    if (isUnitImmuneToSpell(u, spell)) continue;
    if (behaviorId === 'destroy_undead' && !hasCreatureAbility(CREATURES[u.creatureId], 'undead')) {
      continue;
    }
    if (behaviorId === 'death_ripple' && hasCreatureAbility(CREATURES[u.creatureId], 'undead')) {
      continue;
    }
    if (behaviorId === 'cure' && hasCreatureAbility(CREATURES[u.creatureId], 'undead')) {
      continue;
    }

    const wantsEnemy =
      spell.targetType === 'single_enemy' ||
      spell.targetType === 'all_enemies' ||
      (spell.statusEffect !== undefined && !isPositiveStatus(spell.statusEffect) && spell.targetType !== 'all_units');
    const wantsAlly =
      spell.targetType === 'single_ally' ||
      spell.targetType === 'all_allies' ||
      behaviorId === 'cure' ||
      behaviorId === 'clone' ||
      (spell.statusEffect !== undefined && isPositiveStatus(spell.statusEffect) && spell.targetType !== 'all_units');

    if (spell.targetType === 'all_units' || behaviorId === 'armageddon' || behaviorId === 'destroy_undead' || behaviorId === 'death_ripple' || (behaviorId === 'dispel' && (scale.massTarget || mastery === 'advanced'))) {
      validUnitIds.push(u.id);
    } else if (wantsAlly && !wantsEnemy) {
      if (u.side === side) validUnitIds.push(u.id);
    } else if (wantsEnemy && !wantsAlly) {
      if (u.side !== side) validUnitIds.push(u.id);
    } else {
      validUnitIds.push(u.id);
    }
  }

  for (const uid of validUnitIds) {
    const u = combat.units.find((x) => x.id === uid);
    if (!u) continue;
    for (const h of getUnitOccupiedHexes(u)) pushHex(h);
  }

  return { isAutoCast: isGlobalSpell, validUnitIds, validHexes, aoeRadius };
}

export function castCombatSpell(
  state: GameState,
  combat: CombatState,
  side: CombatSide,
  spellId: SpellId,
  targetUnitId?: string,
  targetHex?: HexCoord,
): CombatStepResult {
  const hero = getSideHero(state, combat, side);
  if (!hero) return { ok: false, message: 'No hero available to cast spells.', ended: false, sfx: 'error' };

  const alreadyCast =
    side === 'attacker' ? combat.attackerCastThisRound : combat.defenderCastThisRound;
  if (alreadyCast) {
    return { ok: false, message: 'Hero has already cast a spell this round.', ended: false, sfx: 'error' };
  }

  const spell = SPELLS[spellId];
  if (!spell || spell.context !== 'combat') {
    return { ok: false, message: 'Not a valid combat spell.', ended: false, sfx: 'error' };
  }

  // Validate spellbook & spell knowledge BEFORE spending mana or round cast!
  if (!hero.hasSpellbook && !heroHasArtifactGrantedSpell(hero, spellId)) {
    return {
      ok: false,
      message: `${hero.name} does not have a Spellbook! Purchase one at a Mage Guild.`,
      ended: false,
      sfx: 'error',
    };
  }
  if (!getAvailableSpellsForHero(hero).has(spellId)) {
    return {
      ok: false,
      message: `${hero.name} does not know ${spell.name}.`,
      ended: false,
      sfx: 'error',
    };
  }

  const mastery = getHeroSpellMastery(hero, spell);
  const scale = spell.scaling[mastery];
  if (hero.mana < scale.manaCost) {
    return { ok: false, message: `Not enough mana (need ${scale.manaCost}).`, ended: false, sfx: 'error' };
  }

  const targetInfo = getValidCombatSpellTargets(state, combat, side, spellId);
  const behaviorId: SpellId = spell.mimicSpellId ?? spellId;
  const isResurrectLike =
    behaviorId === 'resurrection' ||
    behaviorId === 'animate_dead' ||
    Boolean(spell.resurrectLiving) ||
    Boolean(spell.resurrectUndead);

  const targetUnit = targetUnitId
    ? combat.units.find((u) => u.id === targetUnitId)
    : targetHex
      ? combat.units.find(
          (u) =>
            (u.count > 0 || isResurrectLike) &&
            (u.count > 0
              ? getUnitOccupiedHexes(u).some((h) => hexesEqual(h, targetHex))
              : hexesEqual(u.hex, targetHex)),
        )
      : undefined;

  // Validate target BEFORE spending mana or consuming the round's cast!
  if (targetInfo.isAutoCast) {
    if (behaviorId === 'earthquake') {
      if (!combat.siege || targetInfo.validHexes.length === 0) {
        return {
          ok: false,
          message: 'Earthquake can only be cast against intact siege walls.',
          ended: false,
          sfx: 'error',
        };
      }
    } else if (behaviorId !== 'land_mine' && behaviorId !== 'quicksand' && targetInfo.validUnitIds.length === 0) {
      return {
        ok: false,
        message: `No valid targets on the battlefield for ${spell.name}.`,
        ended: false,
        sfx: 'error',
      };
    }
  } else if (isResurrectLike) {
    if (targetUnit) {
      if (!targetInfo.validUnitIds.includes(targetUnit.id)) {
        return {
          ok: false,
          message: `${spell.name} requires a fallen ${behaviorId === 'animate_dead' || spell.resurrectUndead ? 'undead' : 'living'} allied stack.`,
          ended: false,
          sfx: 'error',
        };
      }
    } else if (targetInfo.validUnitIds.length === 0) {
      return {
        ok: false,
        message: `No fallen ${behaviorId === 'animate_dead' || spell.resurrectUndead ? 'undead' : 'living'} allies to restore with ${spell.name}.`,
        ended: false,
        sfx: 'error',
      };
    }
  } else if (spell.targetType === 'obstacle' || behaviorId === 'remove_obstacle') {
    if (combat.obstacles.length === 0) {
      return {
        ok: false,
        message: 'There are no battlefield obstacles to remove.',
        ended: false,
        sfx: 'error',
      };
    }
  } else if (behaviorId === 'teleport') {
    if (!targetUnit || targetUnit.side !== side || targetUnit.count <= 0) {
      return { ok: false, message: 'Select an allied unit to teleport.', ended: false, sfx: 'error' };
    }
    if (!targetHex || !isValidHex(targetHex)) {
      return { ok: false, message: 'Select a valid destination hex.', ended: false, sfx: 'error' };
    }
    const blocked = buildBlockedHexMap(combat, targetUnit);
    if (!canUnitStandAt(combat, targetUnit, targetHex, blocked)) {
      return { ok: false, message: 'Destination hex is blocked for Teleport.', ended: false, sfx: 'error' };
    }
  } else if (spell.targetType === 'empty_hex' || behaviorId === 'fire_wall' || behaviorId === 'force_field') {
    if (!targetHex || !isValidHex(targetHex)) {
      return { ok: false, message: `Select a valid empty hex for ${spell.name}.`, ended: false, sfx: 'error' };
    }
  } else if (spell.targetType === 'hex_area_1' || spell.targetType === 'hex_area_2') {
    const chosenHex = targetHex ?? targetUnit?.hex;
    if (!chosenHex || !isValidHex(chosenHex)) {
      return { ok: false, message: `Select a target hex for ${spell.name}.`, ended: false, sfx: 'error' };
    }
  } else if (spell.targetType === 'single_enemy') {
    if (!targetUnit || targetUnit.count <= 0 || targetUnit.side === side) {
      return { ok: false, message: `Select an enemy unit for ${spell.name}.`, ended: false, sfx: 'error' };
    }
    if (isUnitImmuneToSpell(targetUnit, spell)) {
      return {
        ok: false,
        message: `${CREATURES[targetUnit.creatureId].pluralName} are immune to ${spell.name}!`,
        ended: false,
        sfx: 'error',
      };
    }
  } else if (spell.targetType === 'single_ally') {
    const canTargetAnySide = behaviorId === 'dispel' && mastery === 'advanced';
    if (!targetUnit || targetUnit.count <= 0 || (!canTargetAnySide && targetUnit.side !== side)) {
      return {
        ok: false,
        message: canTargetAnySide
          ? `Select a unit for ${spell.name}.`
          : `Select an allied unit for ${spell.name}.`,
        ended: false,
        sfx: 'error',
      };
    }
    if (isUnitImmuneToSpell(targetUnit, spell) || (behaviorId === 'cure' && hasCreatureAbility(CREATURES[targetUnit.creatureId], 'undead'))) {
      return {
        ok: false,
        message: `${CREATURES[targetUnit.creatureId].pluralName} cannot be affected by ${spell.name}!`,
        ended: false,
        sfx: 'error',
      };
    }
    if (behaviorId === 'clone') {
      const targetDef = CREATURES[targetUnit.creatureId];
      if (targetDef && targetDef.tier > scale.baseValue) {
        return {
          ok: false,
          message: `${spell.name} (${mastery}) can only clone tier 1–${scale.baseValue} creatures.`,
          ended: false,
          sfx: 'error',
        };
      }
      const blocked = buildBlockedHexMap(combat, targetUnit);
      const hasOpenAdj = getHexNeighbors(targetUnit.hex).some((h) =>
        canUnitStandAt(combat, targetUnit, h, blocked),
      );
      if (!hasOpenAdj) {
        return { ok: false, message: 'No open adjacent hex to place the Clone.', ended: false, sfx: 'error' };
      }
    }
  }

  // All validations passed — now deduct mana and mark cast for this round!
  hero.mana -= scale.manaCost;
  if (side === 'attacker') combat.attackerCastThisRound = true;
  else combat.defenderCastThisRound = true;
  combat.castSpellsBySide = combat.castSpellsBySide ?? { attacker: [], defender: [] };
  if (!combat.castSpellsBySide[side].includes(spellId)) {
    combat.castSpellsBySide[side].push(spellId);
  }

  const stats = getHeroEffectiveStats(hero);
  const grailStats = getGrailHeroStatBonuses(state, hero.ownerId);
  const brimstoneBonus =
    side === 'defender' &&
    combat.townId &&
    state.towns[combat.townId]?.buildings.includes('brimstone_stormclouds')
      ? 2
      : 0;
  const spellPower = stats.power + grailStats.power + brimstoneBonus;
  const duration =
    (scale.durationRounds ?? spellPower) + sumArtifactEffect(hero, 'spell_duration');

  // Sorcery & Specialty & Artifact spell power multipliers
  const sorcVal = getHeroSkillValue(hero, 'sorcery');
  const sorcBase = sorcVal > 2 ? sorcVal / 100 : sorcVal;
  const sorcSpecMult =
    hero.specialty.kind === 'skill' && hero.specialty.targetId === 'sorcery'
      ? 1 + (hero.specialty.perLevelBonus ?? 0.05) * hero.level
      : 1;
  const sorcFrac = sorcBase * sorcSpecMult;
  const artSp = sumArtifactEffect(hero, 'spell_power_pct');
  const artSpFrac = artSp > 2 ? artSp / 100 : artSp;
  const isSpellSpecialty =
    hero.specialty.kind === 'spell' &&
    (hero.specialty.targetId === spellId ||
      (Boolean(spell.mimicSpellId) && hero.specialty.targetId === spell.mimicSpellId));
  const specPerLvl = hero.specialty.perLevelBonus ?? 0.05;
  const specBonus = isSpellSpecialty ? specPerLvl * hero.level : 0;
  const statusSpecBonus = isSpellSpecialty
    ? Math.max(1, Math.ceil(hero.level * specPerLvl * 4))
    : 0;
  const specDurationBonus = isSpellSpecialty ? Math.max(1, Math.floor(hero.level / 3)) : 0;
  const damageMultiplier = 1 + sorcFrac + artSpFrac + specBonus;

  const centerHex = targetHex ?? targetUnit?.hex ?? { col: 7, row: 5 };

  const rawValue = scale.baseValue + spellPower * scale.powerMultiplier;

  // Helper to apply magic damage with Magic Resistance check
  const dealMagicDamage = (u: CombatUnit, baseDmg: number): number => {
    if (u.count <= 0 || isUnitImmuneToSpell(u, spell)) return 0;
    const uHero = getSideHero(state, combat, u.side);
    const resBase = getHeroSkillValue(uHero, 'resistance');
    const resSpecMult =
      uHero?.specialty.kind === 'skill' && uHero.specialty.targetId === 'resistance'
        ? 1 + (uHero.specialty.perLevelBonus ?? 0.05) * uHero.level
        : 1;
    const resSkill = resBase * resSpecMult;
    const resArt = sumArtifactEffect(uHero, 'magic_resistance_pct');
    const totalRes = (resSkill > 1 ? resSkill / 100 : resSkill) + (resArt > 1 ? resArt / 100 : resArt);
    if (totalRes > 0 && nextRandom(state) < totalRes) {
      addCombatLog(combat, `${CREATURES[u.creatureId].pluralName} resist ${spell.name}!`, 'spell');
      return 0;
    }
    const finalDmg = Math.max(1, Math.round(baseDmg * damageMultiplier));
    const kills = applyDamageToUnit(combat, u, finalDmg);
    addCombatLog(
      combat,
      `${spell.name} strikes ${CREATURES[u.creatureId].pluralName} for ${finalDmg} damage (${kills} slain).`,
      'spell',
    );
    return finalDmg;
  };

  // --- Special Utility & Summoning Spells ---
  if (isResurrectLike) {
    const isUndeadSpell = behaviorId === 'animate_dead' || Boolean(spell.resurrectUndead);
    const candidate =
      targetUnit && targetUnit.side === side
        ? targetUnit
        : combat.units.find(
            (u) =>
              u.side === side &&
              u.count < u.initialCount &&
              hasCreatureAbility(CREATURES[u.creatureId], 'undead') === isUndeadSpell,
          );
    if (candidate) {
      const cDef = CREATURES[candidate.creatureId];
      if (hasCreatureAbility(cDef, 'undead') === isUndeadSpell) {
        const healHp = Math.round(rawValue * (1 + specBonus));
        const maxTotal = candidate.initialCount * candidate.maxHp;
        const currTotal =
          candidate.count > 0
            ? (candidate.count - 1) * candidate.maxHp + candidate.currentHp
            : 0;
        const nextTotal = Math.min(maxTotal, currTotal + healHp);
        const beforeCount = candidate.count;
        candidate.count = Math.ceil(nextTotal / candidate.maxHp);
        const rem = nextTotal % candidate.maxHp;
        candidate.currentHp = candidate.count > 0 ? (rem === 0 ? candidate.maxHp : rem) : 0;
        const raisedCount = Math.max(0, candidate.count - beforeCount);
        if (behaviorId === 'resurrection' && mastery === 'none' && raisedCount > 0) {
          candidate.tempResurrectedCount = (candidate.tempResurrectedCount ?? 0) + raisedCount;
        }
        addCombatLog(
          combat,
          `${hero.name} casts ${spell.name} on ${cDef.pluralName}, raising ${raisedCount} unit(s)!`,
          'spell',
        );
      }
    }
  } else if (behaviorId === 'cure' || spell.healAmount) {
    const targets =
      scale.massTarget || spell.targetType === 'all_allies'
        ? combat.units.filter((u) => u.side === side && u.count > 0)
        : targetUnit
          ? [targetUnit]
          : [];
    const healHp = Math.round(rawValue * (1 + specBonus));
    for (const u of targets) {
      if (hasCreatureAbility(CREATURES[u.creatureId], 'undead')) continue;
      if (behaviorId === 'cure' || mastery === 'advanced' || mastery === 'expert') {
        u.statusEffects = u.statusEffects.filter((s) => isPositiveStatus(s.type));
      }
      u.currentHp = Math.min(u.maxHp, u.currentHp + healHp);
    }
    addCombatLog(combat, `${hero.name} casts ${spell.name}.`, 'spell');
  } else if (behaviorId === 'dispel') {
    const targets = scale.massTarget
      ? combat.units.filter((u) => u.count > 0)
      : targetUnit
        ? [targetUnit]
        : [];
    for (const u of targets) {
      u.statusEffects = [];
    }
    addCombatLog(combat, `${hero.name} casts ${spell.name}!`, 'spell');
  } else if (behaviorId === 'teleport' && targetUnit && targetHex && isValidHex(targetHex)) {
    const blocked = buildBlockedHexMap(combat, targetUnit);
    if (targetUnit.side === side && canUnitStandAt(combat, targetUnit, targetHex, blocked)) {
      moveUnitToHex(combat, targetUnit, targetHex);
      addCombatLog(combat, `${hero.name} teleports ${CREATURES[targetUnit.creatureId].pluralName}!`, 'spell');
    }
  } else if (behaviorId === 'clone' && targetUnit && targetUnit.side === side && targetUnit.count > 0) {
    const blocked = buildBlockedHexMap(combat, targetUnit);
    const spawnHex = getHexNeighbors(targetUnit.hex).find((h) =>
      canUnitStandAt(combat, targetUnit, h, blocked),
    );
    if (spawnHex) {
      const clone: CombatUnit = {
        ...targetUnit,
        id: `clone_${targetUnit.id}_${combat.round}`,
        hex: spawnHex,
        tailHex: getTailHex(spawnHex, targetUnit.facing, CREATURES[targetUnit.creatureId].size),
        isClone: true,
        isSummoned: true,
        hasActedThisRound: false,
        statusEffects: [],
      };
      combat.units.push(clone);
      addCombatLog(combat, `${hero.name} creates a Clone of ${CREATURES[targetUnit.creatureId].pluralName}!`, 'spell');
    }
  } else if (behaviorId === 'earthquake' && combat.siege) {
    const hits = mastery === 'expert' ? 4 : mastery === 'advanced' ? 3 : 2;
    const wallDmg = mastery === 'expert' ? 2 : 1;
    const intact = Object.values(combat.siege.walls).filter((w) => w.state !== 'destroyed');
    for (let i = 0; i < Math.min(hits, intact.length); i++) {
      intact[i].hp = Math.max(0, intact[i].hp - wallDmg);
      intact[i].state = intact[i].hp === 0 ? 'destroyed' : 'damaged';
    }
    addCombatLog(combat, `${hero.name} shakes the fortress with ${spell.name}!`, 'spell');
  } else if (behaviorId === 'fire_wall') {
    const extraHexes = mastery === 'advanced' || mastery === 'expert' ? 2 : 1;
    const hexes = [centerHex, ...getHexNeighbors(centerHex).slice(0, extraHexes)];
    combat.obstacles.push({
      id: `fwall_${combat.round}_${combatLogSeq++}`,
      kind: 'fire_wall',
      hexes,
      blocksMovement: false,
      ownerSide: side,
      remainingRounds: 2,
      damage: Math.round(rawValue * damageMultiplier),
    });
    addCombatLog(combat, `${hero.name} conjures ${spell.name}!`, 'spell');
  } else if (behaviorId === 'force_field') {
    const extraHexes = mastery === 'advanced' || mastery === 'expert' ? 2 : 1;
    const hexes = [centerHex, ...getHexNeighbors(centerHex).slice(0, extraHexes)];
    combat.obstacles.push({
      id: `ffield_${combat.round}_${combatLogSeq++}`,
      kind: 'force_field',
      hexes,
      blocksMovement: true,
      ownerSide: side,
      remainingRounds: 2,
    });
    addCombatLog(combat, `${hero.name} erects ${spell.name}!`, 'spell');
  } else if (behaviorId === 'land_mine' || behaviorId === 'quicksand') {
    const count = mastery === 'expert' ? 8 : mastery === 'advanced' ? 6 : 4;
    const hexes: HexCoord[] = [];
    for (let i = 0; i < count; i++) {
      hexes.push({ col: nextInt(state, 3, 11), row: nextInt(state, 0, 10) });
    }
    combat.obstacles.push({
      id: `${behaviorId}_${combat.round}_${combatLogSeq++}`,
      kind: behaviorId,
      hexes,
      blocksMovement: behaviorId === 'quicksand',
      ownerSide: side,
      damage: behaviorId === 'land_mine' ? Math.round(rawValue * damageMultiplier) : undefined,
    });
    addCombatLog(combat, `${hero.name} casts ${spell.name}!`, 'spell');
  } else if (behaviorId === 'remove_obstacle') {
    const idx = combat.obstacles.findIndex((o) =>
      o.hexes.some((h) => hexesEqual(h, centerHex)),
    );
    if (idx >= 0) combat.obstacles.splice(idx, 1);
    else if (combat.obstacles.length > 0) combat.obstacles.pop();
    addCombatLog(combat, `${hero.name} removes a battlefield obstacle.`, 'spell');
  }
  // --- Damage Spells (with optional hybrid statusEffect) ---
  else if (spell.isDamageSpell) {
    const hitUnits: CombatUnit[] = [];
    const hitAndTrack = (u: CombatUnit, dmg: number) => {
      if (dealMagicDamage(u, dmg) > 0) hitUnits.push(u);
    };

    if (behaviorId === 'chain_lightning' || (spell.chainBounces && spell.chainBounces > 1)) {
      const maxTargets =
        behaviorId === 'chain_lightning'
          ? mastery === 'advanced' || mastery === 'expert'
            ? 5
            : 4
          : Math.min(6, spell.chainBounces ?? 4);
      const visited = new Set<string>();
      let curr = targetUnit ?? combat.units.find((u) => u.side !== side && u.count > 0);
      let curDmg = rawValue;
      for (let bounce = 0; bounce < maxTargets && curr; bounce++) {
        visited.add(curr.id);
        hitAndTrack(curr, curDmg);
        curDmg = Math.max(1, curDmg * 0.5);
        // Find nearest unvisited living stack (core chain_lightning can jump to allies; custom chains prefer enemies first)
        const unvisited = combat.units.filter((u) => u.count > 0 && !visited.has(u.id));
        const pool =
          behaviorId === 'chain_lightning'
            ? unvisited
            : unvisited.some((u) => u.side !== side)
              ? unvisited.filter((u) => u.side !== side)
              : [];
        const nextCandidates = pool.sort(
          (a, b) => hexDistance(curr!.hex, a.hex) - hexDistance(curr!.hex, b.hex),
        );
        curr = nextCandidates[0];
      }
    } else if (behaviorId === 'frost_ring' || spell.ringAoe) {
      // Ring of 6 adjacent hexes around centerHex (excludes centerHex itself)
      const ring = getHexNeighbors(centerHex);
      for (const u of combat.units) {
        if (u.count <= 0) continue;
        if (getUnitOccupiedHexes(u).some((uh) => ring.some((rh) => hexesEqual(uh, rh)))) {
          hitAndTrack(u, rawValue);
        }
      }
    } else if (behaviorId === 'armageddon' || spell.targetType === 'all_units') {
      for (const u of combat.units) {
        if (u.count > 0) hitAndTrack(u, rawValue);
      }
    } else if (spell.targetType === 'all_enemies') {
      for (const u of combat.units) {
        if (u.count > 0 && u.side !== side) hitAndTrack(u, rawValue);
      }
    } else if (behaviorId === 'destroy_undead') {
      for (const u of combat.units) {
        if (u.count > 0 && hasCreatureAbility(CREATURES[u.creatureId], 'undead')) {
          hitAndTrack(u, rawValue);
        }
      }
    } else if (behaviorId === 'death_ripple') {
      for (const u of combat.units) {
        if (u.count > 0 && !hasCreatureAbility(CREATURES[u.creatureId], 'undead')) {
          hitAndTrack(u, rawValue);
        }
      }
    } else if (spell.targetType === 'hex_area_1' || spell.targetType === 'hex_area_2') {
      const radius = scale.aoeRadius ?? (spell.targetType === 'hex_area_2' ? 2 : 1);
      for (const u of combat.units) {
        if (u.count <= 0) continue;
        if (getUnitOccupiedHexes(u).some((uh) => hexDistance(uh, centerHex) <= radius)) {
          hitAndTrack(u, rawValue);
        }
      }
    } else if (targetUnit) {
      hitAndTrack(targetUnit, rawValue);
    }

    // Hybrid custom spell: also apply statusEffect to surviving hit targets
    if (spell.statusEffect) {
      for (const u of hitUnits) {
        if (u.count <= 0 || isUnitImmuneToSpell(u, spell)) continue;
        applyStatus(u, {
          type: spell.statusEffect,
          remainingRounds: Math.max(1, duration + specDurationBonus),
          power: Math.max(1, Math.round(scale.durationRounds ?? 2)),
          mastery,
          sourceSpellId: spellId,
          specialtyBonus: statusSpecBonus || undefined,
        });
      }
    }
  }
  // --- Buff / Debuff Status Spells ---
  else if (spell.statusEffect) {
    const isBuff = isPositiveStatus(spell.statusEffect);
    const affectedSide: CombatSide = isBuff
      ? side
      : side === 'attacker'
        ? 'defender'
        : 'attacker';

    const targets =
      behaviorId === 'berserk' && (scale.aoeRadius ?? 0) > 0
        ? combat.units.filter(
            (u) =>
              u.count > 0 &&
              getUnitOccupiedHexes(u).some(
                (uh) => hexDistance(uh, centerHex) <= (scale.aoeRadius ?? 0),
              ),
          )
        : scale.massTarget ||
            spell.targetType === 'all_allies' ||
            spell.targetType === 'all_enemies'
          ? combat.units.filter((u) => u.side === affectedSide && u.count > 0)
          : targetUnit
            ? [targetUnit]
            : [];

    for (const u of targets) {
      if (isUnitImmuneToSpell(u, spell)) continue;
      if (spell.statusEffect === 'disrupting_ray') {
        const existing = getStatus(u, 'disrupting_ray');
        const rayPen =
          (mastery === 'expert' ? 5 : mastery === 'advanced' ? 4 : 3) +
          (isSpellSpecialty ? Math.max(1, Math.floor(statusSpecBonus / 2)) : 0);
        applyStatus(u, {
          type: 'disrupting_ray',
          remainingRounds: 99,
          power: (existing?.power ?? 0) + rayPen,
          mastery,
          sourceSpellId: spellId,
        });
      } else {
        // Mutual exclusions: Haste cancels Slow, Bless cancels Curse, Mirth cancels Sorrow
        if (spell.statusEffect === 'haste') removeStatus(u, 'slow');
        if (spell.statusEffect === 'slow') removeStatus(u, 'haste');
        if (spell.statusEffect === 'bless') removeStatus(u, 'curse');
        if (spell.statusEffect === 'curse') removeStatus(u, 'bless');
        if (spell.statusEffect === 'mirth') removeStatus(u, 'sorrow');
        if (spell.statusEffect === 'sorrow') removeStatus(u, 'mirth');

        if (spell.statusEffect === 'counterstrike' && !hasStatus(u, 'counterstrike')) {
          u.retaliationsRemaining +=
            mastery === 'advanced' || mastery === 'expert' ? 2 : 1;
        }

        applyStatus(u, {
          type: spell.statusEffect,
          remainingRounds: Math.max(1, duration + specDurationBonus),
          power: Math.round(rawValue),
          mastery,
          sourceSpellId: spellId,
          specialtyBonus: statusSpecBonus || undefined,
        });
      }
    }
    addCombatLog(
      combat,
      `${hero.name} casts ${scale.massTarget ? 'Mass ' : ''}${spell.name}!`,
      'spell',
    );
  }

  const ended = checkCombatEnded(state, combat);
  if (!ended) {
    rebuildTurnOrder(state, combat);
  }

  return {
    ok: true,
    message: `Cast ${spell.name}.`,
    sfx: spell.isDamageSpell ? 'spell_damage' : 'spell_buff',
    ended,
    outcome: combat.outcome,
  };
}

// -----------------------------------------------------------------------------
// Main Combat Action Dispatcher
// -----------------------------------------------------------------------------

function isCombatEnded(combat: CombatState): boolean {
  return combat.phase === 'ended';
}

export function isCombatSideAuto(combat: CombatState, side: CombatSide): boolean {
  if (combat.autoCombat) return true;
  return side === 'attacker'
    ? Boolean(combat.attackerAutoCombat)
    : Boolean(combat.defenderAutoCombat);
}

export function performCombatAction(
  state: GameState,
  action: CombatAction,
): CombatStepResult {
  const combat = state.combat;
  if (!combat || combat.phase === 'ended') {
    return { ok: false, message: 'No active combat.', ended: true, outcome: combat?.outcome };
  }

  if (action.type === 'toggle_auto_combat') {
    const attackerP = state.players.find((p) => p.id === combat.attackerPlayerId);
    const defenderP = combat.defenderPlayerId
      ? state.players.find((p) => p.id === combat.defenderPlayerId)
      : undefined;
    const isPvP = attackerP?.type === 'human' && defenderP?.type === 'human';

    if (isPvP && action.actorSide) {
      combat.autoCombat = false;
      if (action.actorSide === 'attacker') {
        combat.attackerAutoCombat = !combat.attackerAutoCombat;
        addCombatLog(
          combat,
          `${attackerP.name} ${combat.attackerAutoCombat ? 'enabled' : 'disabled'} Auto-Combat.`,
          'system',
        );
      } else {
        combat.defenderAutoCombat = !combat.defenderAutoCombat;
        addCombatLog(
          combat,
          `${defenderP.name} ${combat.defenderAutoCombat ? 'enabled' : 'disabled'} Auto-Combat.`,
          'system',
        );
      }
      return { ok: true, message: 'Toggled Auto-Combat.', ended: false, sfx: 'click' };
    }

    combat.autoCombat = !combat.autoCombat;
    combat.attackerAutoCombat = combat.autoCombat;
    combat.defenderAutoCombat = combat.autoCombat;
    addCombatLog(
      combat,
      `Auto-Combat ${combat.autoCombat ? 'enabled' : 'disabled'}.`,
      'system',
    );
    return { ok: true, message: 'Toggled Auto-Combat.', ended: false, sfx: 'click' };
  }

  const activeUnit = combat.units.find((u) => u.id === combat.activeUnitId);
  const actingSide: CombatSide = activeUnit?.side ?? 'attacker';

  // --- Retreat ---
  if (action.type === 'retreat') {
    const hero = getSideHero(state, combat, actingSide);
    const enemyHero = getSideHero(
      state,
      combat,
      actingSide === 'attacker' ? 'defender' : 'attacker',
    );
    if (!hero) {
      return { ok: false, message: 'Only a hero can retreat.', ended: false, sfx: 'error' };
    }
    if (
      hasEquippedArtifactEffect(hero, 'shackles_of_war') ||
      hasEquippedArtifactEffect(enemyHero, 'shackles_of_war')
    ) {
      return { ok: false, message: 'Shackles of War prevent retreat!', ended: false, sfx: 'error' };
    }

    const winner: CombatSide = actingSide === 'attacker' ? 'defender' : 'attacker';
    finalizeOutcome(state, combat, winner, 'retreat');
    return {
      ok: true,
      message: `${hero.name} retreated from battle!`,
      ended: true,
      outcome: combat.outcome,
      sfx: 'combat_lose',
    };
  }

  // --- Surrender ---
  if (action.type === 'surrender') {
    const hero = getSideHero(state, combat, actingSide);
    if (!hero || combat.defenderPlayerId === null) {
      return { ok: false, message: 'Cannot surrender to neutral monsters.', ended: false, sfx: 'error' };
    }
    const enemyHero = getSideHero(
      state,
      combat,
      actingSide === 'attacker' ? 'defender' : 'attacker',
    );
    if (
      hasEquippedArtifactEffect(hero, 'shackles_of_war') ||
      hasEquippedArtifactEffect(enemyHero, 'shackles_of_war')
    ) {
      return { ok: false, message: 'Shackles of War prevent surrender!', ended: false, sfx: 'error' };
    }

    const player = getPlayerById(state, hero.ownerId);
    const cost = combat.surrenderCost ?? 1000;
    if (!player || !spendResources(player.resources, { gold: cost })) {
      return { ok: false, message: `Need ${cost} gold to surrender.`, ended: false, sfx: 'error' };
    }
    const enemyPlayer =
      actingSide === 'attacker' && combat.defenderPlayerId
        ? getPlayerById(state, combat.defenderPlayerId)
        : getPlayerById(state, combat.attackerPlayerId);
    if (enemyPlayer) {
      enemyPlayer.resources.gold += cost;
    }

    const winner: CombatSide = actingSide === 'attacker' ? 'defender' : 'attacker';
    finalizeOutcome(state, combat, winner, 'surrender', cost);
    return {
      ok: true,
      message: `${hero.name} surrendered for ${cost} gold.`,
      ended: true,
      outcome: combat.outcome,
      sfx: 'combat_lose',
    };
  }

  // --- Cast Spell (does not end active unit's turn) ---
  if (action.type === 'cast_spell' && action.spellId) {
    return castCombatSpell(
      state,
      combat,
      actingSide,
      action.spellId,
      action.targetUnitId,
      action.targetHex,
    );
  }

  if (!activeUnit || activeUnit.count <= 0) {
    advanceCombatTurn(state, combat);
    return { ok: true, message: 'Advanced turn.', ended: isCombatEnded(combat), outcome: combat.outcome };
  }

  // --- Wait ---
  if (action.type === 'wait') {
    if (activeUnit.hasWaitedThisRound) {
      return { ok: false, message: 'Unit has already waited this round.', ended: false, sfx: 'error' };
    }
    activeUnit.hasWaitedThisRound = true;
    addCombatLog(combat, `${CREATURES[activeUnit.creatureId].pluralName} wait.`, 'system');
    advanceCombatTurn(state, combat);
    return { ok: true, message: 'Unit waits.', ended: isCombatEnded(combat), sfx: 'click' };
  }

  // --- Defend (+20% defense) ---
  if (action.type === 'defend') {
    activeUnit.isDefending = true;
    activeUnit.hasActedThisRound = true;
    addCombatLog(
      combat,
      `${CREATURES[activeUnit.creatureId].pluralName} take a defensive stance (+20% Defense).`,
      'system',
    );
    advanceCombatTurn(state, combat);
    return { ok: true, message: 'Unit defends.', ended: isCombatEnded(combat), sfx: 'click' };
  }

  // --- Archangel Resurrection ---
  if (action.type === 'archangel_resurrect') {
    const def = CREATURES[activeUnit.creatureId];
    if (!hasCreatureAbility(def, 'archangel_resurrect') || activeUnit.resurrectionUsed) {
      return { ok: false, message: 'Resurrection ability unavailable.', ended: false, sfx: 'error' };
    }
    const ally =
      (action.targetUnitId
        ? combat.units.find((u) => u.id === action.targetUnitId)
        : undefined) ??
      combat.units.find(
        (u) =>
          u.side === activeUnit.side &&
          u.id !== activeUnit.id &&
          u.count < u.initialCount &&
          !hasCreatureAbility(CREATURES[u.creatureId], 'undead'),
      );
    if (!ally) {
      return { ok: false, message: 'No fallen living allies to resurrect.', ended: false, sfx: 'error' };
    }
    const healHp = 100 * activeUnit.count;
    const maxTotal = ally.initialCount * ally.maxHp;
    const currTotal = ally.count > 0 ? (ally.count - 1) * ally.maxHp + ally.currentHp : 0;
    const nextTotal = Math.min(maxTotal, currTotal + healHp);
    const oldCount = ally.count;
    ally.count = Math.ceil(nextTotal / ally.maxHp);
    const rem = nextTotal % ally.maxHp;
    ally.currentHp = ally.count > 0 ? (rem === 0 ? ally.maxHp : rem) : 0;
    activeUnit.resurrectionUsed = true;
    activeUnit.hasActedThisRound = true;
    addCombatLog(
      combat,
      `Archangels resurrect ${ally.count - oldCount} ${CREATURES[ally.creatureId].pluralName}!`,
      'ability',
    );
    advanceCombatTurn(state, combat);
    return { ok: true, message: 'Archangel Resurrection performed!', ended: isCombatEnded(combat), sfx: 'spell_buff' };
  }

  // --- Check Negative Morale Freeze before Move / Attack ---
  const morale = getUnitEffectiveMorale(state, combat, activeUnit);
  if (morale < 0 && nextRandom(state) < Math.abs(morale) / 12) {
    activeUnit.hasActedThisRound = true;
    addCombatLog(
      combat,
      `${CREATURES[activeUnit.creatureId].pluralName} freeze in fear (Low Morale)!`,
      'morale',
    );
    advanceCombatTurn(state, combat);
    return { ok: true, message: 'Unit froze from bad morale.', ended: isCombatEnded(combat), sfx: 'morale_bad' };
  }

  let sfx = 'horse_step';

  // --- Move ---
  if (action.type === 'move' && action.targetHex) {
    const reachable = getReachableHexes(state, combat, activeUnit.id);
    if (!reachable.some((h) => hexesEqual(h, action.targetHex!))) {
      return { ok: false, message: 'Destination hex is not reachable.', ended: false, sfx: 'error' };
    }
    moveUnitToHex(combat, activeUnit, action.targetHex);
    addCombatLog(
      combat,
      `${CREATURES[activeUnit.creatureId].pluralName} move to (${action.targetHex.col}, ${action.targetHex.row}).`,
      'system',
    );
  }
  // --- Ranged Attack ---
  else if (action.type === 'ranged_attack' && action.targetUnitId) {
    const target = combat.units.find((u) => u.id === action.targetUnitId);
    if (!target || target.count <= 0 || !canUnitShoot(combat, activeUnit)) {
      return { ok: false, message: 'Cannot perform ranged attack.', ended: false, sfx: 'error' };
    }
    const def = CREATURES[activeUnit.creatureId];
    activeUnit.facing = target.hex.col >= activeUnit.hex.col ? 'right' : 'left';
    activeUnit.shotsRemaining = Math.max(0, activeUnit.shotsRemaining - 1);
    executeSingleStrike(state, combat, activeUnit, target, true, 0, false);

    // Marksman Double Shot
    if (hasCreatureAbility(def, 'double_shot') && target.count > 0 && activeUnit.shotsRemaining > 0) {
      activeUnit.shotsRemaining = Math.max(0, activeUnit.shotsRemaining - 1);
      executeSingleStrike(state, combat, activeUnit, target, true, 0, false);
    }
    sfx = 'arrow_shoot';
  }
  // --- Melee Attack ---
  else if (action.type === 'melee_attack' && action.targetUnitId) {
    const target = combat.units.find((u) => u.id === action.targetUnitId);
    if (!target || target.count <= 0) {
      return { ok: false, message: 'Invalid melee target.', ended: false, sfx: 'error' };
    }
    const validAttacks = getValidAttackHexes(state, combat, activeUnit.id);
    const opt = validAttacks.find((v) => v.targetUnitId === target.id && !v.isRanged);
    if (!opt || opt.attackFromHexes.length === 0) {
      return { ok: false, message: 'Target is out of melee range.', ended: false, sfx: 'error' };
    }

    const attDefCheck = CREATURES[activeUnit.creatureId];
    let fromHex: HexCoord = opt.attackFromHexes[0];

    if (action.attackFromHex) {
      if (attDefCheck.size === 2) {
        const resolved = resolveTwoHexAttackPlacement(
          combat,
          activeUnit,
          target,
          action.attackFromHex,
        );
        if (
          resolved &&
          opt.attackFromHexes.some((h) => hexesEqual(h, resolved.head))
        ) {
          fromHex = resolved.head;
        } else if (opt.attackFromHexes.some((h) => hexesEqual(h, action.attackFromHex!))) {
          fromHex = action.attackFromHex;
        }
      } else if (opt.attackFromHexes.some((h) => hexesEqual(h, action.attackFromHex!))) {
        fromHex = action.attackFromHex;
      }
    }

    const traveled = hexesEqual(fromHex, activeUnit.hex)
      ? 0
      : moveUnitToHex(combat, activeUnit, fromHex);

    if (activeUnit.count > 0) {
      const attDef = CREATURES[activeUnit.creatureId];
      if (attDef.size === 1) {
        activeUnit.facing = target.hex.col >= activeUnit.hex.col ? 'right' : 'left';
      }
      const blindBefore = getStatus(target, 'blind');
      executeSingleStrike(state, combat, activeUnit, target, false, traveled, false);

      // Retaliation (woken Blind units retaliate at 50% Basic/None, 25% Advanced, 0% Expert)
      if (
        target.count > 0 &&
        !hasCreatureAbility(attDef, 'no_retaliation') &&
        target.retaliationsRemaining > 0 &&
        (!blindBefore || blindBefore.mastery !== 'expert')
      ) {
        target.retaliationsRemaining -= 1;
        const retalMult = blindBefore
          ? blindBefore.mastery === 'advanced'
            ? 0.25
            : 0.5
          : 1;
        executeSingleStrike(state, combat, target, activeUnit, false, 0, true, retalMult);
      }

      // Crusader Double Strike
      if (hasCreatureAbility(attDef, 'double_strike') && activeUnit.count > 0 && target.count > 0) {
        executeSingleStrike(state, combat, activeUnit, target, false, 0, false);
      }
      sfx = hasCreatureAbility(attDef, 'dragon_breath')
        ? 'dragon_breath'
        : hasCreatureAbility(attDef, 'undead')
          ? 'undead_hit'
          : 'sword_hit';
    }
  } else {
    return { ok: false, message: 'Unsupported combat action.', ended: false, sfx: 'error' };
  }

  // Positive Morale check (extra turn!)
  const ended = checkCombatEnded(state, combat);
  if (ended) {
    return {
      ok: true,
      message: 'Battle concluded!',
      ended: true,
      outcome: combat.outcome,
      sfx: combat.outcome?.winner === 'attacker' ? 'combat_win' : 'combat_lose',
    };
  }

  if (
    activeUnit.count > 0 &&
    morale > 0 &&
    !activeUnit.hasWaitedThisRound &&
    nextRandom(state) < morale / 24
  ) {
    addCombatLog(
      combat,
      `High Morale inspires ${CREATURES[activeUnit.creatureId].pluralName} to act again!`,
      'morale',
    );
    return { ok: true, message: 'High Morale extra turn!', ended: false, sfx: 'morale_good' };
  }

  activeUnit.hasActedThisRound = true;
  advanceCombatTurn(state, combat);

  return {
    ok: true,
    message: 'Combat action resolved.',
    ended: isCombatEnded(combat),
    outcome: combat.outcome,
    sfx,
  };
}

// -----------------------------------------------------------------------------
// Smart Auto-Combat Tactical AI
// -----------------------------------------------------------------------------

export function stepAutoCombat(state: GameState): CombatStepResult {
  const combat = state.combat;
  if (!combat || combat.phase === 'ended') {
    return { ok: false, message: 'No active combat.', ended: true, outcome: combat?.outcome };
  }

  const activeUnit = combat.units.find((u) => u.id === combat.activeUnitId);
  if (!activeUnit || activeUnit.count <= 0) {
    advanceCombatTurn(state, combat);
    return { ok: true, message: 'Turn advanced.', ended: isCombatEnded(combat), outcome: combat.outcome };
  }

  const side = activeUnit.side;
  const hero = getSideHero(state, combat, side);
  const alreadyCast =
    side === 'attacker' ? combat.attackerCastThisRound : combat.defenderCastThisRound;

  // 1. Consider casting a high-impact combat spell first
  if (hero && !alreadyCast && hero.mana >= 4) {
    const enemies = combat.units.filter((u) => u.side !== side && u.count > 0);
    const allies = combat.units.filter((u) => u.side === side && u.count > 0);
    const prioritySpells: SpellId[] = [
      'implosion',
      'chain_lightning',
      'meteor_shower',
      'lightning_bolt',
      'fireball',
      'ice_bolt',
      'magic_arrow',
      'prayer',
      'haste',
      'slow',
      'bless',
      'shield',
      'stone_skin',
      'bloodlust',
    ];
    const availSpells = getAvailableSpellsForHero(hero);
    for (const sid of prioritySpells) {
      if (!availSpells.has(sid)) continue;
      const sDef = SPELLS[sid];
      if (!sDef || sDef.context !== 'combat') continue;
      const mastery = getHeroSpellMastery(hero, sDef);
      if (hero.mana < sDef.scaling[mastery].manaCost) continue;

      if (sDef.isDamageSpell && enemies.length > 0) {
        const bestEnemy = [...enemies].sort(
          (a, b) =>
            CREATURES[b.creatureId].aiValue * b.count -
            CREATURES[a.creatureId].aiValue * a.count,
        )[0];
        if (!isUnitImmuneToSpell(bestEnemy, sDef)) {
          castCombatSpell(state, combat, side, sid, bestEnemy.id, bestEnemy.hex);
          if (isCombatEnded(combat)) {
            return { ok: true, message: `Cast ${sDef.name}.`, ended: true, outcome: combat.outcome };
          }
          break;
        }
      } else if (sDef.statusEffect && combat.round <= 2) {
        const isBuff = isPositiveStatus(sDef.statusEffect);
        const target = isBuff ? allies[0] : enemies[0];
        if (target && !hasStatus(target, sDef.statusEffect) && !isUnitImmuneToSpell(target, sDef)) {
          castCombatSpell(state, combat, side, sid, target.id, target.hex);
          break;
        }
      }
    }
  }

  // 2. Archangel Resurrection if an ally stack lost significant value
  if (
    hasCreatureAbility(CREATURES[activeUnit.creatureId], 'archangel_resurrect') &&
    !activeUnit.resurrectionUsed
  ) {
    const fallenAlly = combat.units.find(
      (u) =>
        u.side === side &&
        u.id !== activeUnit.id &&
        u.count < u.initialCount &&
        !hasCreatureAbility(CREATURES[u.creatureId], 'undead'),
    );
    if (fallenAlly) {
      return performCombatAction(state, {
        type: 'archangel_resurrect',
        unitId: activeUnit.id,
        targetUnitId: fallenAlly.id,
      });
    }
  }

  // 3. Evaluate all valid attacks (score by kill value & threat, penalize retaliation)
  const validAttacks = getValidAttackHexes(state, combat, activeUnit.id);
  if (validAttacks.length > 0) {
    let bestOpt = validAttacks[0];
    let bestScore = -Infinity;

    for (const opt of validAttacks) {
      const target = combat.units.find((u) => u.id === opt.targetUnitId);
      if (!target) continue;
      const tDef = CREATURES[target.creatureId];
      const preview = computeDamagePreview(state, combat, activeUnit.id, target.id, {
        isRanged: opt.isRanged,
      });
      const avgKills = (preview.minKills + preview.maxKills) / 2;
      let score = avgKills * tDef.aiValue + (preview.minDamage + preview.maxDamage) * 0.5;
      if (hasCreatureAbility(tDef, 'shooter')) score *= 1.35;
      if (preview.willRetaliate) score *= 0.85;
      if (opt.isRanged) score *= 1.2;
      if (score > bestScore) {
        bestScore = score;
        bestOpt = opt;
      }
    }

    if (bestOpt.isRanged) {
      return performCombatAction(state, {
        type: 'ranged_attack',
        unitId: activeUnit.id,
        targetUnitId: bestOpt.targetUnitId,
      });
    }

    // Pick closest attackFromHex to maximize jousting if Cavalier/Champion, or minimize exposure
    const isJouster = hasCreatureAbility(CREATURES[activeUnit.creatureId], 'jousting');
    const chosenHex = [...bestOpt.attackFromHexes].sort((a, b) =>
      isJouster
        ? hexDistance(activeUnit.hex, b) - hexDistance(activeUnit.hex, a)
        : hexDistance(activeUnit.hex, a) - hexDistance(activeUnit.hex, b),
    )[0];

    return performCombatAction(state, {
      type: 'melee_attack',
      unitId: activeUnit.id,
      targetUnitId: bestOpt.targetUnitId,
      attackFromHex: chosenHex,
    });
  }

  // 4. Otherwise advance toward nearest enemy (or defend if defending inside intact walls!)
  const enemies = combat.units.filter((u) => u.side !== side && u.count > 0);
  if (enemies.length === 0) {
    advanceCombatTurn(state, combat);
    return { ok: true, message: 'No enemies remaining.', ended: isCombatEnded(combat), outcome: combat.outcome };
  }

  const reachable = getReachableHexes(state, combat, activeUnit.id);
  if (reachable.length > 0) {
    // Prefer moving toward nearest shooter or nearest enemy
    const nearestEnemy = [...enemies].sort((a, b) => {
      const da = getUnitDistance(activeUnit, a) - (hasCreatureAbility(CREATURES[a.creatureId], 'shooter') ? 2 : 0);
      const db = getUnitDistance(activeUnit, b) - (hasCreatureAbility(CREATURES[b.creatureId], 'shooter') ? 2 : 0);
      return da - db;
    })[0];

    const bestHex = [...reachable].sort(
      (a, b) => hexDistance(a, nearestEnemy.hex) - hexDistance(b, nearestEnemy.hex),
    )[0];

    if (hexDistance(bestHex, nearestEnemy.hex) < hexDistance(activeUnit.hex, nearestEnemy.hex)) {
      return performCombatAction(state, {
        type: 'move',
        unitId: activeUnit.id,
        targetHex: bestHex,
      });
    }
  }

  return performCombatAction(state, { type: 'defend', unitId: activeUnit.id });
}

// -----------------------------------------------------------------------------
// Combat Ending, Outcome Calculation, Necromancy & Post-Battle Reconciliation
// -----------------------------------------------------------------------------

function computeLosses(units: CombatUnit[], side: CombatSide): ArmySlot[] {
  const losses: ArmySlot[] = [];
  for (const u of units) {
    if (u.side !== side || u.isClone || u.isSummoned) continue;
    const lost = Math.max(0, u.initialCount - u.count);
    if (lost > 0) {
      losses.push({ creatureId: u.creatureId, count: lost });
    }
  }
  return losses;
}

function computeXpFromLosses(losses: ArmySlot[], enemyHero: HeroState | null): number {
  let xp = 0;
  for (const slot of losses) {
    const def = CREATURES[slot.creatureId];
    if (def) xp += def.hp * slot.count;
  }
  if (enemyHero) {
    xp += 500 + enemyHero.level * 100;
  }
  return Math.max(0, Math.round(xp));
}

function getCreatureBankEffectiveRewards(obj: GameState['map']['objects'][string]): {
  rewardGold?: number;
  rewardResources?: PartialResourceBundle;
  rewardArtifacts?: ArtifactId[];
  rewardCreatures?: ArmySlot;
} {
  const { rewardGold, rewardResources, rewardArtifacts, rewardCreatures, bankType } = obj.data;
  const hasAny =
    Boolean(rewardGold) ||
    Boolean(rewardResources && Object.values(rewardResources).some((v) => v && v > 0)) ||
    Boolean(rewardArtifacts && rewardArtifacts.length > 0) ||
    Boolean(rewardCreatures && rewardCreatures.count > 0);
  if (hasAny) {
    return { rewardGold, rewardResources, rewardArtifacts, rewardCreatures };
  }
  const effectiveType = bankType ?? (obj.type === 'dragon_utopia' ? 'dragon_utopia' : undefined);
  switch (effectiveType) {
    case 'dwarven_treasury':
      return { rewardGold: 5000, rewardResources: { crystal: 6, gems: 6 } };
    case 'naga_bank':
      return { rewardGold: 8000, rewardResources: { gems: 12 } };
    case 'crypt':
      return { rewardGold: 3500 };
    case 'griffin_conservatory':
      return { rewardCreatures: { creatureId: 'angel', count: 2 } };
    case 'dragon_utopia':
      return { rewardGold: 25000 };
    default:
      return { rewardGold: 3500 };
  }
}

function finalizeOutcome(
  state: GameState,
  combat: CombatState,
  winner: CombatSide | 'draw',
  reason: CombatOutcome['reason'],
  ransomPaid?: number,
): void {
  const attackerLosses = computeLosses(combat.units, 'attacker');
  const defenderLosses = computeLosses(combat.units, 'defender');
  const attHero = getSideHero(state, combat, 'attacker');
  const defHero = getSideHero(state, combat, 'defender');

  const attackerXpGained =
    winner === 'attacker' ? computeXpFromLosses(defenderLosses, defHero) : 0;
  const defenderXpGained =
    winner === 'defender' ? computeXpFromLosses(attackerLosses, attHero) : 0;

  // Necromancy raising for winning hero!
  // Classic HoMM III: raises Skeletons (or Skeleton Warriors if army holds Skeleton Warriors
  // without base Skeletons) from ALL slain enemy creatures, always raising >= 1 if any enemy fell.
  let raisedUndead: ArmySlot | undefined;
  const winningHero =
    winner === 'attacker' ? attHero : winner === 'defender' ? defHero : null;
  const enemyLosses = winner === 'attacker' ? defenderLosses : attackerLosses;

  if (winningHero && reason === 'victory') {
    const necroPct = getHeroNecromancyPercent(state, winningHero);
    if (necroPct > 0) {
      let totalSlain = 0;
      let totalHpSlain = 0;
      for (const loss of enemyLosses) {
        const def = CREATURES[loss.creatureId];
        if (def) {
          totalSlain += loss.count;
          totalHpSlain += loss.count * def.hp;
        }
      }
      if (totalSlain > 0) {
        const skeletonHp = CREATURES['skeleton']?.hp ?? 6;
        const byCount = Math.max(1, Math.round((totalSlain * necroPct) / 100));
        const byHp = Math.max(1, Math.floor((totalHpSlain * (necroPct / 100)) / skeletonHp));
        let raisedCount = Math.min(totalSlain, Math.max(1, Math.min(byCount, byHp)));

        // Check winning side's surviving units to determine Skeleton vs Skeleton Warrior
        const winSide: CombatSide = winner === 'attacker' ? 'attacker' : 'defender';
        const survivingWinUnits = combat.units.filter(
          (u) => u.side === winSide && !u.isClone && !u.isSummoned && u.count > 0,
        );
        const hasBaseSkeleton = survivingWinUnits.some((u) => u.creatureId === 'skeleton');
        const hasSkeletonWarrior = survivingWinUnits.some((u) => u.creatureId === 'skeleton_warrior');
        const hasOpenSlot = survivingWinUnits.length < MAX_ARMY_SLOTS;

        let raisedId: 'skeleton' | 'skeleton_warrior' = 'skeleton';
        if (!hasBaseSkeleton && hasSkeletonWarrior) {
          raisedId = 'skeleton_warrior';
          raisedCount = Math.max(1, Math.ceil((raisedCount * 2) / 3));
        }

        // Only raise if hero can actually hold the stack (existing matching stack or open slot)
        if (hasOpenSlot || hasBaseSkeleton || hasSkeletonWarrior) {
          raisedUndead = { creatureId: raisedId, count: raisedCount };
          const label =
            raisedId === 'skeleton_warrior'
              ? raisedCount === 1
                ? 'Skeleton Warrior'
                : 'Skeleton Warriors'
              : raisedCount === 1
                ? 'Skeleton'
                : 'Skeletons';
          addCombatLog(
            combat,
            `Necromancy (${necroPct}%) raises ${raisedCount} ${label} from the fallen!`,
            'ability',
          );
        }
      }
    }
  }

  // Artifacts captured if enemy hero was defeated (not retreated/surrendered)
  const artifactsCaptured: ArtifactId[] = [];
  const losingHero =
    winner === 'attacker' ? defHero : winner === 'defender' ? attHero : null;
  if (winningHero && losingHero && reason === 'victory') {
    for (const artId of Object.values(losingHero.equipment)) {
      if (artId && ARTIFACTS[artId]) artifactsCaptured.push(artId);
    }
    for (const artId of losingHero.backpack) {
      if (artId && ARTIFACTS[artId]) artifactsCaptured.push(artId);
    }
  }

  // Creature Bank / Dragon Utopia looted resources, artifacts & creatures preview
  let lootedResources: PartialResourceBundle | undefined;
  let lootedCreatures: ArmySlot | undefined;
  if (winner === 'attacker' && reason === 'victory' && combat.neutralObjectId) {
    const obj = state.map.objects[combat.neutralObjectId];
    if (obj && (obj.type === 'dragon_utopia' || obj.type === 'creature_bank')) {
      const effective = getCreatureBankEffectiveRewards(obj);
      const res: PartialResourceBundle = {};
      if (effective.rewardGold) res.gold = effective.rewardGold;
      if (effective.rewardResources) {
        for (const [k, v] of Object.entries(effective.rewardResources)) {
          if (v) res[k as keyof PartialResourceBundle] = (res[k as keyof PartialResourceBundle] ?? 0) + v;
        }
      }
      if (Object.keys(res).length > 0) lootedResources = res;
      if (effective.rewardArtifacts) {
        for (const artId of effective.rewardArtifacts) {
          if (ARTIFACTS[artId] && !artifactsCaptured.includes(artId)) {
            artifactsCaptured.push(artId);
          }
        }
      }
      if (effective.rewardCreatures && effective.rewardCreatures.count > 0) {
        lootedCreatures = { ...effective.rewardCreatures };
      }
    }
  }

  // Surviving stacks snapshot for the Chronicle Battle Outcome modal
  const attackerSurviving: ArmySlot[] = combat.units
    .filter((u) => u.side === 'attacker' && !u.isClone && !u.isSummoned && u.count > 0)
    .map((u) => ({ creatureId: u.creatureId, count: u.count }));
  const defenderSurviving: ArmySlot[] = combat.units
    .filter((u) => u.side === 'defender' && !u.isClone && !u.isSummoned && u.count > 0)
    .map((u) => ({ creatureId: u.creatureId, count: u.count }));

  // Level-up prediction for both attacker and defender heroes (Learning skill included)
  const projectXpOutcome = (
    hero: HeroState | null,
    baseXp: number,
  ): {
    effectiveXp: number;
    levelBefore: number | undefined;
    levelAfter: number | undefined;
    leveledUp: boolean;
  } => {
    if (!hero) {
      return { effectiveXp: 0, levelBefore: undefined, levelAfter: undefined, leveledUp: false };
    }
    const levelBefore = hero.level;
    if (baseXp <= 0) {
      return { effectiveXp: 0, levelBefore, levelAfter: levelBefore, leveledUp: false };
    }
    const learningVal = getHeroSkillValue(hero, 'learning');
    const learningFrac = learningVal > 2 ? learningVal / 100 : learningVal;
    const effectiveXp = Math.round(baseXp * (1 + learningFrac));
    const projectedXp = hero.xp + effectiveXp;
    let lvl = hero.level;
    while (projectedXp >= getXpForLevel(lvl + 1)) {
      lvl += 1;
    }
    return { effectiveXp, levelBefore, levelAfter: lvl, leveledUp: lvl > levelBefore };
  };

  const attProj = projectXpOutcome(attHero, attackerXpGained);
  const defProj = projectXpOutcome(defHero, defenderXpGained);

  combat.phase = 'ended';
  combat.activeUnitId = null;
  combat.outcome = {
    winner,
    reason,
    attackerLosses,
    defenderLosses,
    attackerSurviving,
    defenderSurviving,
    attackerXpGained,
    defenderXpGained,
    attackerEffectiveXpGained: attProj.effectiveXp,
    defenderEffectiveXpGained: defProj.effectiveXp,
    attackerLeveledUp: attProj.leveledUp,
    attackerLevelBefore: attProj.levelBefore,
    attackerLevelAfter: attProj.levelAfter,
    defenderLeveledUp: defProj.leveledUp,
    defenderLevelBefore: defProj.levelBefore,
    defenderLevelAfter: defProj.levelAfter,
    raisedUndead,
    ransomPaid,
    artifactsCaptured,
    lootedResources,
    lootedCreatures,
  };
}

function checkCombatEnded(state: GameState, combat: CombatState): boolean {
  if (combat.phase === 'ended') return true;
  const attAlive = combat.units.some((u) => u.side === 'attacker' && u.count > 0 && !u.isClone);
  const defAlive = combat.units.some((u) => u.side === 'defender' && u.count > 0 && !u.isClone);

  if (!attAlive && !defAlive) {
    finalizeOutcome(state, combat, 'draw', 'victory');
    return true;
  }
  if (!defAlive) {
    finalizeOutcome(state, combat, 'attacker', 'victory');
    return true;
  }
  if (!attAlive) {
    finalizeOutcome(state, combat, 'defender', 'victory');
    return true;
  }
  return false;
}

function buildSurvivingArmy(combat: CombatState, side: CombatSide): Army {
  const army = createEmptyArmy();
  for (const u of combat.units) {
    if (u.side !== side || u.isClone || u.isSummoned) continue;
    const permanentCount = Math.max(0, u.count - (u.tempResurrectedCount ?? 0));
    if (permanentCount <= 0) continue;
    if (u.slotIndex >= 0 && u.slotIndex < MAX_ARMY_SLOTS) {
      army[u.slotIndex] = { creatureId: u.creatureId, count: permanentCount };
    } else {
      addArmyToSlots(army, u.creatureId, permanentCount);
    }
  }
  normalizeArmy(army);
  return army;
}

function applyEagleEyeLearning(
  state: GameState,
  combat: CombatState,
  hero: HeroState,
  enemySide: CombatSide,
): SpellId[] {
  const eeLvl = getHeroSkillLevel(hero, 'eagle_eye');
  if (!eeLvl || !hero.hasSpellbook) return [];
  const enemyCasts = combat.castSpellsBySide?.[enemySide] ?? [];
  if (enemyCasts.length === 0) return [];

  const chance = eeLvl === 'expert' ? 0.6 : eeLvl === 'advanced' ? 0.5 : 0.4;
  const maxTier = eeLvl === 'expert' ? 4 : eeLvl === 'advanced' ? 3 : 2;
  const learned: SpellId[] = [];
  for (const sid of enemyCasts) {
    const spell = SPELLS[sid];
    if (!spell || spell.tier > maxTier) continue;
    if (hero.spellbook.includes(sid) || !heroMeetsWisdomForSpell(hero, spell.tier)) continue;
    if (nextRandom(state) < chance) {
      hero.spellbook.push(sid);
      learned.push(sid);
      addLogEntry(
        state,
        `${hero.name} learned ${spell.name} via Eagle Eye!`,
        'hero',
        hero.ownerId,
      );
    }
  }
  return learned;
}

function defeatHero(state: GameState, hero: HeroState, returnToPool: boolean): void {
  hero.alive = false;
  hero.army = createEmptyArmy();
  hero.garrisonedTownId = null;
  hero.visitingTownId = null;
  hero.plannedPath = [];

  // Clear from any town references
  for (const t of Object.values(state.towns)) {
    if (t.visitingHeroId === hero.id) t.visitingHeroId = null;
    if (t.garrisonHeroId === hero.id) t.garrisonHeroId = null;
  }

  const owner = getPlayerById(state, hero.ownerId);
  if (owner) {
    owner.heroIds = owner.heroIds.filter((id) => id !== hero.id);
  }
  if (state.activeHeroId === hero.id) {
    state.activeHeroId = owner?.heroIds[0] ?? null;
  }

  if (returnToPool && !state.heroPoolTemplateIds.includes(hero.templateId)) {
    state.heroPoolTemplateIds.push(hero.templateId);
  }
}

function preserveRetreatedHero(state: GameState, hero: HeroState): void {
  const ownerId = hero.ownerId;
  const templateId = hero.templateId;

  // Snapshot full HeroState (level, XP, stats, skills, spellbook, spells, artifacts, war machines, specialty)
  const snapshot: HeroState = {
    ...hero,
    stats: { ...hero.stats },
    army: createEmptyArmy(),
    secondarySkills: hero.secondarySkills.map((s) => ({ ...s })),
    spellbook: [...hero.spellbook],
    equipment: { ...hero.equipment },
    backpack: [...hero.backpack],
    warMachines: { ...hero.warMachines },
    specialty: { ...hero.specialty },
    temporaryBonuses: { ...hero.temporaryBonuses },
    garrisonedTownId: null,
    visitingTownId: null,
    alive: false,
    inBoat: false,
    boatObjectId: undefined,
    plannedPath: [],
    pendingLevelUps: hero.pendingLevelUps ? [...hero.pendingLevelUps] : [],
    recentTrail: [],
  };

  state.retreatedHeroes = state.retreatedHeroes ?? {};
  state.retreatedHeroes[templateId] = snapshot;

  // Remove from map & return templateId to global pool
  defeatHero(state, hero, true);

  // Immediately guarantee hero is available in slot 0 of all owner's towns' Taverns!
  for (const town of Object.values(state.towns)) {
    if (town.ownerId !== ownerId) continue;
    const filtered = town.tavernHeroTemplateIds.filter((id) => id !== templateId);
    town.tavernHeroTemplateIds = [templateId, ...filtered].slice(0, 2);
  }

  addLogEntry(
    state,
    `${hero.name} (Lv.${hero.level}) retreated and is available to re-hire in your Tavern!`,
    'hero',
    ownerId,
  );
}

export function finishCombat(state: GameState): CombatFinishResult | null {
  const combat = state.combat;
  if (!combat || !combat.outcome) return null;

  const outcome = combat.outcome;
  const attHero = getSideHero(state, combat, 'attacker');
  const defHero = getSideHero(state, combat, 'defender');
  const attSurviving = buildSurvivingArmy(combat, 'attacker');
  const defSurviving = buildSurvivingArmy(combat, 'defender');

  const xpHeroIds: Array<{ heroId: string; xp: number }> = [];
  let capturedTownId: string | undefined;
  let clearedObjectId: string | undefined;

  // Apply surviving armies & hero defeat/retreat/surrender
  if (outcome.winner === 'attacker') {
    if (attHero) {
      attHero.army = attSurviving;
      attHero.temporaryBonuses.moraleUntilNextBattle = 0;
      attHero.temporaryBonuses.luckUntilNextBattle = 0;
      if (outcome.raisedUndead) {
        const added = addArmyToSlots(
          attHero.army,
          outcome.raisedUndead.creatureId,
          outcome.raisedUndead.count,
        );
        if (added) {
          const rDef = CREATURES[outcome.raisedUndead.creatureId];
          const rName = rDef
            ? outcome.raisedUndead.count === 1
              ? rDef.name
              : rDef.pluralName
            : outcome.raisedUndead.creatureId;
          addLogEntry(
            state,
            `${attHero.name} raised ${outcome.raisedUndead.count} ${rName} via Necromancy!`,
            'combat',
            attHero.ownerId,
          );
        }
      }
      if (outcome.attackerXpGained > 0) {
        xpHeroIds.push({ heroId: attHero.id, xp: outcome.attackerXpGained });
      }
      for (const artId of outcome.artifactsCaptured) {
        const slot = findOpenArtifactSlot(attHero, artId);
        if (slot) attHero.equipment[slot] = artId;
        else attHero.backpack.push(artId);
      }
      applyEagleEyeLearning(state, combat, attHero, 'defender');
    }
    if (defHero) {
      if (outcome.reason === 'surrender') {
        defHero.army = defSurviving;
        // Return surrendered hero to owner's first town if any
        const homeTown = Object.values(state.towns).find((t) => t.ownerId === defHero.ownerId);
        if (homeTown && !homeTown.visitingHeroId) {
          defHero.coord = { ...homeTown.coord };
          homeTown.visitingHeroId = defHero.id;
          defHero.visitingTownId = homeTown.id;
        } else {
          defeatHero(state, defHero, true);
        }
      } else if (outcome.reason === 'retreat') {
        preserveRetreatedHero(state, defHero);
      } else {
        defeatHero(state, defHero, true);
      }
    }

    // Town capture
    if (combat.townId && state.towns[combat.townId]) {
      const town = state.towns[combat.townId];
      const oldOwner = town.ownerId ? getPlayerById(state, town.ownerId) : null;
      const newOwner = getPlayerById(state, combat.attackerPlayerId);
      if (oldOwner) {
        oldOwner.townIds = oldOwner.townIds.filter((id) => id !== town.id);
      }
      town.ownerId = combat.attackerPlayerId;
      town.garrisonArmy = createEmptyArmy();
      town.garrisonHeroId = null;
      if (newOwner && !newOwner.townIds.includes(town.id)) {
        newOwner.townIds.push(town.id);
        newOwner.daysWithoutTown = 0;
      }
      if (attHero) {
        attHero.coord = { ...town.coord };
        attHero.visitingTownId = town.id;
        town.visitingHeroId = attHero.id;
      }
      // Sync map object owner
      for (const obj of Object.values(state.map.objects)) {
        if (obj.type === 'town' && obj.data.townId === town.id) {
          obj.ownerId = combat.attackerPlayerId;
        }
      }
      capturedTownId = town.id;
      addLogEntry(
        state,
        `${newOwner?.name ?? 'Attacker'} captured ${town.name}!`,
        'combat',
        combat.attackerPlayerId,
      );
    }

    // Neutral Stack / Creature Bank / Dragon Utopia / Garrison cleared
    if (combat.neutralObjectId && state.map.objects[combat.neutralObjectId]) {
      const obj = state.map.objects[combat.neutralObjectId];
      clearedObjectId = obj.id;
      const attPlayer = getPlayerById(state, combat.attackerPlayerId);

      if (obj.type === 'dragon_utopia' || obj.type === 'creature_bank') {
        obj.consumed = true;
        const effective = getCreatureBankEffectiveRewards(obj);
        const tile = state.map.layers[obj.coord.layer]?.[obj.coord.y]?.[obj.coord.x];
        if (tile && tile.objectId === obj.id) {
          tile.objectId = undefined;
        }
        const rewardParts: string[] = [];
        if (attPlayer) {
          if (effective.rewardGold) {
            attPlayer.resources.gold += effective.rewardGold;
            rewardParts.push(`${effective.rewardGold.toLocaleString()} gold`);
          }
          if (effective.rewardResources) {
            addResources(attPlayer.resources, effective.rewardResources);
            for (const [k, v] of Object.entries(effective.rewardResources)) {
              if (v && v > 0) rewardParts.push(`${v} ${k}`);
            }
          }
        }
        if (attHero && effective.rewardArtifacts) {
          for (const artId of effective.rewardArtifacts) {
            const artName = ARTIFACTS[artId]?.name ?? artId;
            // Avoid double-granting artifacts already in outcome.artifactsCaptured
            if (outcome.artifactsCaptured.includes(artId)) {
              rewardParts.push(artName);
              continue;
            }
            const slot = findOpenArtifactSlot(attHero, artId);
            if (slot) attHero.equipment[slot] = artId;
            else attHero.backpack.push(artId);
            rewardParts.push(artName);
          }
        }
        if (attHero && effective.rewardCreatures && effective.rewardCreatures.count > 0) {
          const added = addArmyToSlots(
            attHero.army,
            effective.rewardCreatures.creatureId,
            effective.rewardCreatures.count,
          );
          const cDef = CREATURES[effective.rewardCreatures.creatureId];
          const cLabel = cDef
            ? effective.rewardCreatures.count === 1
              ? cDef.name
              : cDef.pluralName
            : effective.rewardCreatures.creatureId;
          if (added) {
            rewardParts.push(`${effective.rewardCreatures.count} ${cLabel}`);
          } else {
            rewardParts.push(`${effective.rewardCreatures.count} ${cLabel} (army full — could not join)`);
          }
        }
        const lootSuffix = rewardParts.length > 0 ? `: ${rewardParts.join(', ')}` : '!';
        addLogEntry(
          state,
          `${attHero?.name ?? 'Hero'} conquered ${obj.name} and claimed its treasures${lootSuffix}`,
          'combat',
          combat.attackerPlayerId,
        );
      } else if (obj.type === 'garrison') {
        obj.ownerId = combat.attackerPlayerId;
        obj.data.garrisonArmy = createEmptyArmy();
      } else {
        obj.consumed = true;
        const tile = state.map.layers[obj.coord.layer]?.[obj.coord.y]?.[obj.coord.x];
        if (tile && tile.objectId === obj.id) {
          tile.objectId = undefined;
        }
        if (attHero) {
          attHero.coord = { ...obj.coord };
        }
      }
    }
  } else if (outcome.winner === 'defender') {
    if (defHero) {
      defHero.army = defSurviving;
      defHero.temporaryBonuses.moraleUntilNextBattle = 0;
      defHero.temporaryBonuses.luckUntilNextBattle = 0;
      if (outcome.raisedUndead) {
        const added = addArmyToSlots(
          defHero.army,
          outcome.raisedUndead.creatureId,
          outcome.raisedUndead.count,
        );
        if (added) {
          const rDef = CREATURES[outcome.raisedUndead.creatureId];
          const rName = rDef
            ? outcome.raisedUndead.count === 1
              ? rDef.name
              : rDef.pluralName
            : outcome.raisedUndead.creatureId;
          addLogEntry(
            state,
            `${defHero.name} raised ${outcome.raisedUndead.count} ${rName} via Necromancy!`,
            'combat',
            defHero.ownerId,
          );
        }
      }
      if (outcome.defenderXpGained > 0) {
        xpHeroIds.push({ heroId: defHero.id, xp: outcome.defenderXpGained });
      }
      for (const artId of outcome.artifactsCaptured) {
        const slot = findOpenArtifactSlot(defHero, artId);
        if (slot) defHero.equipment[slot] = artId;
        else defHero.backpack.push(artId);
      }
      applyEagleEyeLearning(state, combat, defHero, 'attacker');
    } else if (combat.townId && state.towns[combat.townId]) {
      state.towns[combat.townId].garrisonArmy = defSurviving;
    } else if (combat.neutralObjectId && state.map.objects[combat.neutralObjectId]) {
      const obj = state.map.objects[combat.neutralObjectId];
      if (obj.type === 'neutral_stack') {
        const rem = defSurviving.reduce((acc, s) => acc + (s?.count ?? 0), 0);
        obj.data.stackCount = Math.max(1, rem);
      } else if (obj.type === 'garrison') {
        obj.data.garrisonArmy = defSurviving;
      } else if (obj.data.guardArmy) {
        obj.data.guardArmy = defSurviving;
      }
    }

    if (attHero) {
      if (outcome.reason === 'surrender') {
        attHero.army = attSurviving;
        const homeTown = Object.values(state.towns).find((t) => t.ownerId === attHero.ownerId);
        if (homeTown && !homeTown.visitingHeroId) {
          attHero.coord = { ...homeTown.coord };
          attHero.visitingTownId = homeTown.id;
          homeTown.visitingHeroId = attHero.id;
        } else {
          defeatHero(state, attHero, true);
        }
      } else if (outcome.reason === 'retreat') {
        preserveRetreatedHero(state, attHero);
      } else {
        defeatHero(state, attHero, true);
      }
    }
  } else {
    // Draw: both heroes defeated
    if (attHero) defeatHero(state, attHero, true);
    if (defHero) defeatHero(state, defHero, true);
  }

  state.combat = null;
  return {
    outcome,
    xpHeroIds,
    capturedTownId,
    clearedObjectId,
  };
}
