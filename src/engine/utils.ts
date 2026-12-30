// =============================================================================
// Engine Shared Utilities, Deterministic PRNG & Formula Helpers
// =============================================================================

import {
  ARTIFACT_SLOTS,
  ARTIFACT_SLOT_TO_TYPE,
  BASE_BOAT_MOVEMENT,
  BASE_SCOUTING_RADIUS,
  MAX_ARMY_SLOTS,
  MAX_LUCK,
  MAX_MORALE,
  MINE_DAILY_YIELD,
  MIN_LUCK,
  MIN_MORALE,
  RESOURCE_TYPES,
  SKILL_LEVEL_ORDER,
  TOWN_HALL_DAILY_GOLD,
  createEmptyResources,
  getBaseMovementForSpeed,
  getFactionMeta,
} from '../core';
import type {
  Army,
  ArmySlot,
  ArtifactDefinition,
  ArtifactId,
  ArtifactSlot,
  CreatureDefinition,
  CreatureId,
  GameLogEntry,
  GameState,
  HeroState,
  MapCoord,
  PartialResourceBundle,
  PlayerState,
  PrimaryStats,
  ResourceBundle,
  ResourceType,
  SecondarySkillId,
  SkillLevel,
  SkillMastery,
  TownState,
} from '../core';
import { ARTIFACTS, CREATURES, SECONDARY_SKILLS, SPELLS, getBuildingDef } from '../data';

// -----------------------------------------------------------------------------
// Deterministic PRNG (Mulberry32 step mutating state.rngState)
// -----------------------------------------------------------------------------

export function nextRandom(state: GameState): number {
  let t = (state.rngState + 0x6d2b79f5) | 0;
  state.rngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function nextInt(state: GameState, minInclusive: number, maxInclusive: number): number {
  const lo = Math.ceil(minInclusive);
  const hi = Math.floor(maxInclusive);
  if (hi <= lo) return lo;
  return lo + Math.floor(nextRandom(state) * (hi - lo + 1));
}

export function pickRandom<T>(state: GameState, list: readonly T[]): T | undefined {
  if (list.length === 0) return undefined;
  return list[Math.floor(nextRandom(state) * list.length)];
}

export function shuffleDeterministic<T>(state: GameState, items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

// -----------------------------------------------------------------------------
// Event Log Helper
// -----------------------------------------------------------------------------

let logSeq = 1;

export function addLogEntry(
  state: GameState,
  text: string,
  kind: GameLogEntry['kind'] = 'info',
  playerId?: string,
): GameLogEntry {
  const entry: GameLogEntry = {
    id: `log_${state.date.totalDays}_${logSeq++}`,
    day: state.date.totalDays,
    playerId,
    text,
    kind,
  };
  state.eventLog.push(entry);
  if (state.eventLog.length > 250) {
    state.eventLog.splice(0, state.eventLog.length - 250);
  }
  return entry;
}

// -----------------------------------------------------------------------------
// Resource Helpers
// -----------------------------------------------------------------------------

export function cloneResources(bundle: ResourceBundle): ResourceBundle {
  return {
    gold: bundle.gold,
    wood: bundle.wood,
    ore: bundle.ore,
    mercury: bundle.mercury,
    sulfur: bundle.sulfur,
    crystal: bundle.crystal,
    gems: bundle.gems,
  };
}

export function hasResources(
  available: ResourceBundle,
  cost: PartialResourceBundle,
): boolean {
  for (const r of RESOURCE_TYPES) {
    const needed = cost[r] ?? 0;
    if (needed > 0 && available[r] < needed) return false;
  }
  return true;
}

export function spendResources(
  available: ResourceBundle,
  cost: PartialResourceBundle,
): boolean {
  if (!hasResources(available, cost)) return false;
  for (const r of RESOURCE_TYPES) {
    const needed = cost[r] ?? 0;
    if (needed > 0) {
      available[r] -= needed;
    }
  }
  return true;
}

export function addResources(
  target: ResourceBundle,
  delta: PartialResourceBundle,
): void {
  for (const r of RESOURCE_TYPES) {
    const gain = delta[r] ?? 0;
    if (gain !== 0) {
      target[r] = Math.max(0, target[r] + gain);
    }
  }
}

export function scaleResourceCost(
  cost: PartialResourceBundle,
  count: number,
): PartialResourceBundle {
  const out: PartialResourceBundle = {};
  for (const r of RESOURCE_TYPES) {
    const unit = cost[r] ?? 0;
    if (unit > 0) {
      out[r] = unit * count;
    }
  }
  return out;
}

// -----------------------------------------------------------------------------
// Army Helpers
// -----------------------------------------------------------------------------

export function createEmptyArmy(): Army {
  return Array.from({ length: MAX_ARMY_SLOTS }, () => null);
}

export function cloneArmy(army: Army): Army {
  const out = createEmptyArmy();
  for (let i = 0; i < MAX_ARMY_SLOTS; i++) {
    const slot = army[i];
    out[i] = slot ? { creatureId: slot.creatureId, count: slot.count } : null;
  }
  return out;
}

export function normalizeArmy(army: Army): void {
  for (let i = 0; i < MAX_ARMY_SLOTS; i++) {
    const slot = army[i];
    if (!slot || slot.count <= 0) {
      army[i] = null;
    }
  }
}

export function countTotalUnits(army: Army): number {
  let total = 0;
  for (const slot of army) {
    if (slot && slot.count > 0) total += slot.count;
  }
  return total;
}

export function countOccupiedSlots(army: Army): number {
  let count = 0;
  for (const slot of army) {
    if (slot && slot.count > 0) count++;
  }
  return count;
}

export function addArmyToSlots(
  army: Army,
  creatureId: CreatureId,
  count: number,
): boolean {
  if (count <= 0) return true;
  // First merge into an existing matching stack
  for (let i = 0; i < MAX_ARMY_SLOTS; i++) {
    const slot = army[i];
    if (slot && slot.creatureId === creatureId) {
      slot.count += count;
      return true;
    }
  }
  // Otherwise place in first empty slot
  for (let i = 0; i < MAX_ARMY_SLOTS; i++) {
    if (!army[i]) {
      army[i] = { creatureId, count };
      return true;
    }
  }
  return false;
}

export function getArmyStrength(army: Army, hero?: HeroState | null): number {
  let total = 0;
  for (const slot of army) {
    if (!slot || slot.count <= 0) continue;
    const def = CREATURES[slot.creatureId];
    if (def) {
      total += def.aiValue * slot.count;
    }
  }
  if (hero) {
    const stats = getHeroEffectiveStats(hero);
    const statMult = 1 + (stats.attack + stats.defense) * 0.03 + stats.power * 0.02;
    total = Math.round(total * statMult);
  }
  return total;
}

export function getSlowestArmySpeed(army: Army): number {
  let slowest = 11;
  let found = false;
  for (const slot of army) {
    if (!slot || slot.count <= 0) continue;
    const def = CREATURES[slot.creatureId];
    if (def) {
      found = true;
      if (def.speed < slowest) slowest = def.speed;
    }
  }
  return found ? slowest : 7;
}

export function getMonsterQuantityLabel(count: number): string {
  if (count <= 4) return 'Few (1–4)';
  if (count <= 9) return 'Several (5–9)';
  if (count <= 19) return 'Pack (10–19)';
  if (count <= 49) return 'Lots (20–49)';
  if (count <= 99) return 'Horde (50–99)';
  if (count <= 249) return 'Throng (100–249)';
  if (count <= 499) return 'Swarm (250–499)';
  if (count <= 999) return 'Zounds (500–999)';
  return 'Legion (1000+)';
}

export function hasCreatureAbility(
  def: CreatureDefinition,
  ability: CreatureDefinition['abilities'][number],
): boolean {
  return def.abilities.includes(ability);
}

// -----------------------------------------------------------------------------
// Hero Skills, Artifacts, Stats, Morale, Luck, Movement & Mana
// -----------------------------------------------------------------------------

export function getHeroSkillLevel(
  hero: HeroState | null | undefined,
  skillId: SecondarySkillId,
): SkillLevel | null {
  if (!hero) return null;
  const found = hero.secondarySkills.find((s) => s.skillId === skillId);
  return found ? found.level : null;
}

export function getHeroSkillMastery(
  hero: HeroState | null | undefined,
  skillId: SecondarySkillId,
): SkillMastery {
  return getHeroSkillLevel(hero, skillId) ?? 'none';
}

export function getHeroSkillValue(
  hero: HeroState | null | undefined,
  skillId: SecondarySkillId,
): number {
  const level = getHeroSkillLevel(hero, skillId);
  if (!level) return 0;
  const def = SECONDARY_SKILLS[skillId];
  return def ? def.values[level] : 0;
}

export function getNextSkillLevel(current: SkillLevel | null): SkillLevel | null {
  if (!current) return 'basic';
  const idx = SKILL_LEVEL_ORDER.indexOf(current);
  if (idx < 0 || idx >= SKILL_LEVEL_ORDER.length - 1) return null;
  return SKILL_LEVEL_ORDER[idx + 1];
}

export function getEquippedArtifacts(hero: HeroState | null | undefined): ArtifactDefinition[] {
  if (!hero) return [];
  const defs: ArtifactDefinition[] = [];
  for (const slot of ARTIFACT_SLOTS) {
    const id = hero.equipment[slot];
    if (id && ARTIFACTS[id]) {
      defs.push(ARTIFACTS[id]);
    }
  }
  return defs;
}

export function hasEquippedArtifactEffect(
  hero: HeroState | null | undefined,
  kind: ArtifactDefinition['effects'][number]['kind'],
): boolean {
  for (const art of getEquippedArtifacts(hero)) {
    if (art.effects.some((e) => e.kind === kind)) return true;
  }
  return false;
}

export function sumArtifactEffect(
  hero: HeroState | null | undefined,
  kind: ArtifactDefinition['effects'][number]['kind'],
): number {
  let sum = 0;
  for (const art of getEquippedArtifacts(hero)) {
    for (const e of art.effects) {
      if (e.kind === kind) sum += e.value;
    }
  }
  return sum;
}

export function getHeroEffectiveStats(hero: HeroState): PrimaryStats {
  const out: PrimaryStats = {
    attack: hero.stats.attack,
    defense: hero.stats.defense,
    power: hero.stats.power,
    knowledge: hero.stats.knowledge,
  };
  if (hero.specialty.kind === 'stats' && hero.specialty.targetId && hero.specialty.targetId !== 'ballista') {
    const bonus = Math.max(
      1,
      Math.round((hero.specialty.flatBonus ?? 1) + hero.level * (hero.specialty.perLevelBonus ?? 0)),
    );
    if (hero.specialty.targetId === 'all') {
      out.attack += bonus;
      out.defense += bonus;
      out.power += bonus;
      out.knowledge += bonus;
    } else if (
      hero.specialty.targetId === 'attack' ||
      hero.specialty.targetId === 'defense' ||
      hero.specialty.targetId === 'power' ||
      hero.specialty.targetId === 'knowledge'
    ) {
      out[hero.specialty.targetId] += bonus;
    }
  }
  for (const art of getEquippedArtifacts(hero)) {
    for (const e of art.effects) {
      if (e.kind === 'primary_stat' && e.stat) {
        out[e.stat] += e.value;
      }
    }
  }
  out.attack = Math.max(0, out.attack);
  out.defense = Math.max(0, out.defense);
  out.power = Math.max(1, out.power);
  out.knowledge = Math.max(1, out.knowledge);
  return out;
}

export function getHeroMaxMana(hero: HeroState): number {
  const stats = getHeroEffectiveStats(hero);
  const baseMana = stats.knowledge * 10;
  const intBonus = getHeroSkillValue(hero, 'intelligence');
  const intFrac = intBonus > 2 ? intBonus / 100 : intBonus;
  const specMult =
    hero.specialty.kind === 'skill' && hero.specialty.targetId === 'intelligence'
      ? 1 + (hero.specialty.perLevelBonus ?? 0.05) * hero.level
      : 1;
  return Math.max(10, Math.round(baseMana * (1 + intFrac * specMult)));
}

export function getHeroScoutingRadius(hero: HeroState): number {
  const scoutBonus = getHeroSkillValue(hero, 'scouting');
  const specBonus =
    hero.specialty.kind === 'skill' && hero.specialty.targetId === 'scouting'
      ? Math.max(1, Math.floor(hero.level * (hero.specialty.perLevelBonus ?? 0.05) * 4))
      : 0;
  return BASE_SCOUTING_RADIUS + scoutBonus + specBonus;
}

export function getHeroMaxMovement(state: GameState, hero: HeroState): number {
  if (hero.inBoat) {
    const navVal = getHeroSkillValue(hero, 'navigation');
    const navFrac = navVal > 2 ? navVal / 100 : navVal;
    const navSpecMult =
      hero.specialty.kind === 'skill' && hero.specialty.targetId === 'navigation'
        ? 1 + (hero.specialty.perLevelBonus ?? 0.05) * hero.level
        : 1;
    const navMult = 1 + navFrac * navSpecMult;
    const seaArtifactBonus = sumArtifactEffect(hero, 'sea_movement');
    // Owned lighthouses (both map objects and Castle town lighthouses) grant +500 sea movement
    let lighthouseBonus = 0;
    for (const obj of Object.values(state.map.objects)) {
      if (obj.type === 'lighthouse' && obj.ownerId === hero.ownerId) {
        lighthouseBonus += 500;
      }
    }
    for (const town of Object.values(state.towns)) {
      if (town.ownerId === hero.ownerId && town.buildings.includes('lighthouse')) {
        lighthouseBonus += 500;
      }
    }
    return Math.round(BASE_BOAT_MOVEMENT * navMult) + seaArtifactBonus + lighthouseBonus;
  }

  const slowest = getSlowestArmySpeed(hero.army);
  const base = getBaseMovementForSpeed(slowest);
  const logVal = getHeroSkillValue(hero, 'logistics');
  const logMult = logVal > 2 ? 1 + logVal / 100 : 1 + logVal;
  // Specialty Logistics bonus
  const specMult =
    hero.specialty.kind === 'skill' && hero.specialty.targetId === 'logistics'
      ? 1 + (hero.specialty.perLevelBonus ?? 0.05) * hero.level
      : 1;
  const artBonus = sumArtifactEffect(hero, 'movement');
  const tempBonus = hero.temporaryBonuses.movementBonusThisWeek;
  return Math.round(base * (1 + (logMult - 1) * specMult)) + artBonus + tempBonus;
}

export function getHeroMorale(
  state: GameState,
  hero: HeroState | null | undefined,
  army: Army,
  enemyArmy?: Army,
): number {
  let morale = 0;
  if (hero) {
    morale += getHeroSkillValue(hero, 'leadership');
    morale += sumArtifactEffect(hero, 'morale');
    morale += hero.temporaryBonuses.moraleUntilNextBattle;

    // Grail bonuses (+2 Morale for Castle or any custom morale Grail)
    const ownerTowns = Object.values(state.towns).filter(
      (t) => t.ownerId === hero.ownerId,
    );
    if (ownerTowns.some((t) => t.hasGrail && getFactionMeta(t.faction).grailBonusKind === 'morale')) {
      morale += 2;
    }
    // Brotherhood of the Sword & custom allied_morale_aura handled in combat
  }

  // Army faction composition
  const factionsPresent = new Set<string>();
  let hasUndead = false;
  let hasMoraleAura = false;
  for (const slot of army) {
    if (!slot || slot.count <= 0) continue;
    const def = CREATURES[slot.creatureId];
    if (!def) continue;
    factionsPresent.add(def.faction);
    if (hasCreatureAbility(def, 'undead')) hasUndead = true;
    if (hasCreatureAbility(def, 'morale_aura')) hasMoraleAura = true;
  }

  const preventPenalty = hasEquippedArtifactEffect(hero, 'prevent_morale_penalty');
  if (factionsPresent.size === 1 && !hasUndead) {
    morale += 1;
  } else if (factionsPresent.size >= 3 && !preventPenalty) {
    morale -= factionsPresent.size - 2;
  }
  if (hasUndead && !preventPenalty) {
    morale -= 1;
  }
  if (hasMoraleAura) {
    morale += 1;
  }

  // Enemy negative morale aura (Bone Dragon / Ghost Dragon)
  if (enemyArmy) {
    for (const slot of enemyArmy) {
      if (!slot || slot.count <= 0) continue;
      const def = CREATURES[slot.creatureId];
      if (def && hasCreatureAbility(def, 'negative_morale_aura')) {
        morale -= 1;
        break;
      }
    }
  }

  return Math.max(MIN_MORALE, Math.min(MAX_MORALE, morale));
}

export function getGrailHeroStatBonuses(
  state: GameState,
  ownerId: string | null | undefined,
): { attack: number; defense: number; power: number } {
  if (!ownerId) return { attack: 0, defense: 0, power: 0 };
  let attack = 0;
  let defense = 0;
  let power = 0;
  let hasPowerGrail = false;
  let hasAttackGrail = false;
  let hasDefenseGrail = false;
  for (const town of Object.values(state.towns)) {
    if (town.ownerId !== ownerId || !town.hasGrail) continue;
    const kind = getFactionMeta(town.faction).grailBonusKind;
    if (kind === 'spell_power' || town.faction === 'tower') hasPowerGrail = true;
    if (kind === 'attack' || town.faction === 'inferno') hasAttackGrail = true;
    if (kind === 'defense') hasDefenseGrail = true;
  }
  if (hasPowerGrail) power += 2; // Skyship / Spell Power Grail: +2 Spell Power to all owned heroes
  if (hasAttackGrail) attack += 2; // Deity of Fire / Attack Grail: +2 Attack to all owned heroes
  if (hasDefenseGrail) defense += 3; // Defense Grail: +3 Defense to all owned heroes
  return { attack, defense, power };
}

export function getHeroLuck(
  hero: HeroState | null | undefined,
  state?: GameState,
): number {
  if (!hero) return 0;
  let luck = 0;
  luck += getHeroSkillValue(hero, 'luck');
  luck += sumArtifactEffect(hero, 'luck');
  luck += hero.temporaryBonuses.luckUntilNextBattle;

  // Rampart Grail (Spirit Guardian) or custom luck Grail gives +2 luck to all owned heroes
  if (state) {
    const hasLuckGrail = Object.values(state.towns).some(
      (t) =>
        t.ownerId === hero.ownerId &&
        t.hasGrail &&
        (t.faction === 'rampart' || getFactionMeta(t.faction).grailBonusKind === 'luck'),
    );
    if (hasLuckGrail) luck += 2;
  }

  return Math.max(MIN_LUCK, Math.min(MAX_LUCK, luck));
}

export function getHeroNecromancyPercent(
  state: GameState,
  hero: HeroState | null | undefined,
): number {
  if (!hero) return 0;
  const skillVal = getHeroSkillValue(hero, 'necromancy');
  if (skillVal <= 0) return 0;
  // Normalize skill value (10/20/30 or 0.1/0.2/0.3) -> percent 0..100
  let pct = skillVal <= 1 ? skillVal * 100 : skillVal;

  // Specialty Necromancy (e.g. Isra, Vidomina: +5% per level)
  if (hero.specialty.kind === 'skill' && hero.specialty.targetId === 'necromancy') {
    pct *= 1 + (hero.specialty.perLevelBonus ?? 0.05) * hero.level;
  }

  // Artifacts (Amulet of the Undertaker +5%, Vampire's Cowl +10%, Dead Man's Boots +15%)
  const artBonus = sumArtifactEffect(hero, 'necromancy_pct');
  pct += artBonus <= 1 && artBonus > 0 ? artBonus * 100 : artBonus;

  // Owned Necropolis towns with Necromancy Amplifier (+10% each) & Soul Prison / custom necromancy Grail (+20%)
  for (const town of Object.values(state.towns)) {
    if (town.ownerId !== hero.ownerId) continue;
    if (town.buildings.includes('necromancy_amplifier')) {
      pct += 10;
    }
    if (
      town.hasGrail &&
      (town.faction === 'necropolis' || getFactionMeta(town.faction).grailBonusKind === 'necromancy')
    ) {
      pct += 20;
    }
  }

  return Math.min(100, Math.round(pct));
}

export function findOpenArtifactSlot(
  hero: HeroState,
  artifactId: ArtifactId,
): ArtifactSlot | null {
  const def = ARTIFACTS[artifactId];
  if (!def) return null;
  for (const slot of ARTIFACT_SLOTS) {
    if (ARTIFACT_SLOT_TO_TYPE[slot] === def.slotType && hero.equipment[slot] === null) {
      return slot;
    }
  }
  return null;
}

// -----------------------------------------------------------------------------
// Player Economy / Daily Income Calculation
// -----------------------------------------------------------------------------

export function getTownDailyGold(town: TownState): number {
  let gold = 0;
  if (town.buildings.includes('capitol')) gold += TOWN_HALL_DAILY_GOLD.capitol;
  else if (town.buildings.includes('city_hall')) gold += TOWN_HALL_DAILY_GOLD.city_hall;
  else if (town.buildings.includes('town_hall')) gold += TOWN_HALL_DAILY_GOLD.town_hall;
  else if (town.buildings.includes('village_hall')) gold += TOWN_HALL_DAILY_GOLD.village_hall;

  if (town.hasGrail || town.buildings.includes('grail_building')) {
    gold += TOWN_HALL_DAILY_GOLD.grail_building;
  }
  return gold;
}

export function getPlayerDailyIncome(
  state: GameState,
  playerId: string,
): ResourceBundle {
  const income = createEmptyResources();

  // Towns
  for (const town of Object.values(state.towns)) {
    if (town.ownerId !== playerId) continue;
    income.gold += getTownDailyGold(town);
    if (town.buildings.includes('resource_silo')) {
      const siloDef = getBuildingDef('resource_silo', town.faction);
      if (siloDef?.dailyResourceIncome) {
        addResources(income, siloDef.dailyResourceIncome);
      } else {
        const meta = getFactionMeta(town.faction);
        income[meta.resourceSiloResource] += meta.resourceSiloAmount;
      }
    }
  }

  // Mines
  for (const obj of Object.values(state.map.objects)) {
    if (obj.type === 'mine' && obj.ownerId === playerId && obj.data.resourceType) {
      const r = obj.data.resourceType;
      income[r] += MINE_DAILY_YIELD[r];
    }
  }

  // Heroes (Estates skill, resource specialty, daily resource artifacts)
  for (const hero of Object.values(state.heroes)) {
    if (!hero.alive || hero.ownerId !== playerId) continue;
    const estatesGold = getHeroSkillValue(hero, 'estates');
    if (estatesGold > 0) {
      const estatesSpecMult =
        hero.specialty.kind === 'skill' && hero.specialty.targetId === 'estates'
          ? 1 + (hero.specialty.perLevelBonus ?? 0.05) * hero.level
          : 1;
      income.gold += Math.round(estatesGold * estatesSpecMult);
    }
    if (hero.specialty.kind === 'resource' && hero.specialty.targetId) {
      const res = hero.specialty.targetId as ResourceType;
      if (res in income) {
        income[res] += hero.specialty.flatBonus ?? (res === 'gold' ? 350 : 1);
      }
    }
    for (const art of getEquippedArtifacts(hero)) {
      for (const e of art.effects) {
        if (e.kind === 'daily_resource' && e.resource) {
          income[e.resource] += e.value;
        }
      }
    }
  }

  return income;
}

// -----------------------------------------------------------------------------
// Lookup Helpers
// -----------------------------------------------------------------------------

export function getPlayerById(state: GameState, playerId: string): PlayerState | undefined {
  return state.players.find((p) => p.id === playerId);
}

export function getCurrentPlayer(state: GameState): PlayerState {
  return state.players[state.currentPlayerIndex] ?? state.players[0];
}

export function coordsEqual(a: MapCoord, b: MapCoord): boolean {
  return a.x === b.x && a.y === b.y && a.layer === b.layer;
}

export function getHeroAtCoord(
  state: GameState,
  coord: MapCoord,
  excludeHeroId?: string,
): HeroState | undefined {
  return Object.values(state.heroes).find(
    (h) =>
      h.alive &&
      h.id !== excludeHeroId &&
      !h.garrisonedTownId &&
      coordsEqual(h.coord, coord),
  );
}

export function getObjectAtCoord(
  state: GameState,
  coord: MapCoord,
): GameState['map']['objects'][string] | undefined {
  const layerTiles = state.map.layers[coord.layer];
  const tile = layerTiles?.[coord.y]?.[coord.x];
  if (tile?.objectId) {
    const obj = state.map.objects[tile.objectId];
    if (obj && !obj.consumed) return obj;
  }
  // Fallback scan by visitCoord or coord
  for (const obj of Object.values(state.map.objects)) {
    if (obj.consumed) continue;
    if (obj.visitCoord && coordsEqual(obj.visitCoord, coord)) return obj;
    if (coordsEqual(obj.coord, coord)) return obj;
  }
  return undefined;
}

export function getTownAtCoord(
  state: GameState,
  coord: MapCoord,
): TownState | undefined {
  for (const town of Object.values(state.towns)) {
    if (coordsEqual(town.coord, coord)) return town;
  }
  const obj = getObjectAtCoord(state, coord);
  if (obj?.type === 'town' && obj.data.townId) {
    return state.towns[obj.data.townId];
  }
  return undefined;
}

export function findAdjacentWaterCoord(
  state: GameState,
  coord: MapCoord,
): MapCoord | undefined {
  const layerTiles = state.map.layers[coord.layer];
  if (!layerTiles) return undefined;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = coord.x + dx;
      const ny = coord.y + dy;
      const tile = layerTiles[ny]?.[nx];
      if (tile && tile.terrain === 'water' && tile.passable) {
        return { x: nx, y: ny, layer: coord.layer };
      }
    }
  }
  return undefined;
}

export function formatArmySummary(army: Army): string {
  const parts: string[] = [];
  for (const slot of army) {
    if (!slot || slot.count <= 0) continue;
    const def = CREATURES[slot.creatureId];
    parts.push(`${slot.count} ${def ? (slot.count === 1 ? def.name : def.pluralName) : slot.creatureId}`);
  }
  return parts.join(', ') || 'Empty';
}

export function isPlayerAllied(
  state: GameState,
  playerAId: string | null,
  playerBId: string | null,
): boolean {
  if (!playerAId || !playerBId) return false;
  if (playerAId === playerBId) return true;
  const a = getPlayerById(state, playerAId);
  const b = getPlayerById(state, playerBId);
  if (!a || !b) return false;
  return a.team === b.team;
}

export function getAvailableSpellsForHero(hero: HeroState): Set<string> {
  const spells = new Set<string>(hero.hasSpellbook ? hero.spellbook : []);
  for (const art of getEquippedArtifacts(hero)) {
    for (const e of art.effects) {
      if (e.kind === 'grant_spell' && e.spellId) {
        spells.add(e.spellId);
      } else if (e.kind === 'grant_all_spells_school' && hero.hasSpellbook) {
        for (const s of Object.values(SPELLS)) {
          if (!e.school || s.school === e.school) {
            if (!e.value || s.tier <= e.value || e.value === 1) {
              spells.add(s.id);
            }
          }
        }
      }
    }
  }
  return spells;
}

export function heroHasArtifactGrantedSpell(hero: HeroState, spellId: string): boolean {
  for (const art of getEquippedArtifacts(hero)) {
    for (const e of art.effects) {
      if (e.kind === 'grant_spell' && e.spellId === spellId) return true;
    }
  }
  return false;
}

export type DailyAdventureBuff = 'fly' | 'water_walk';

const dailyAdventureBuffMap = new Map<string, Set<DailyAdventureBuff>>();

export function grantDailyAdventureBuff(
  state: GameState,
  heroId: string,
  buff: DailyAdventureBuff,
): void {
  const hero = state.heroes[heroId];
  if (hero) {
    if (buff === 'fly') hero.temporaryBonuses.flyActiveToday = true;
    if (buff === 'water_walk') hero.temporaryBonuses.waterWalkActiveToday = true;
  }
  const key = `${state.id}:${heroId}`;
  let set = dailyAdventureBuffMap.get(key);
  if (!set) {
    set = new Set();
    dailyAdventureBuffMap.set(key, set);
  }
  set.add(buff);
}

export function hasDailyAdventureBuff(
  state: GameState,
  heroId: string,
  buff: DailyAdventureBuff,
): boolean {
  const hero = state.heroes[heroId];
  if (buff === 'fly' && hero) {
    if (hero.temporaryBonuses.flyActiveToday) return true;
    if (getEquippedArtifacts(hero).some((a) => a.id === 'angel_wings')) return true;
  }
  if (buff === 'water_walk' && hero) {
    if (hero.temporaryBonuses.waterWalkActiveToday) return true;
    if (getEquippedArtifacts(hero).some((a) => a.id === 'boots_of_levitation')) return true;
  }
  return dailyAdventureBuffMap.get(`${state.id}:${heroId}`)?.has(buff) ?? false;
}

export function clearDailyAdventureBuffs(state: GameState): void {
  const prefix = `${state.id}:`;
  for (const key of Array.from(dailyAdventureBuffMap.keys())) {
    if (key.startsWith(prefix)) {
      dailyAdventureBuffMap.delete(key);
    }
  }
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function makeArmyFromSlots(slots: ArmySlot[]): Army {
  const army = createEmptyArmy();
  for (let i = 0; i < Math.min(slots.length, MAX_ARMY_SLOTS); i++) {
    army[i] = { creatureId: slots[i].creatureId, count: slots[i].count };
  }
  return army;
}
