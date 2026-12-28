// =============================================================================
// Chroniclz — Pure Node-Safe Adventure-Map HUD Logic
// =============================================================================
// Zero React, zero PixiJS, zero DOM dependencies. Safe for Node 22 headless tests.

import type {
  Army,
  ArtifactDefinition,
  CombatUnit,
  CreatureAbilityId,
  CreatureDefinition,
  CreatureId,
  GameState,
  HeroState,
  MapCoord,
  PlayerState,
} from '../core';

export type ThreatLevel = 'trivial' | 'low' | 'moderate' | 'high' | 'deadly' | 'unknown';

export interface ThreatAssessment {
  level: ThreatLevel;
  label: string;
  ratio: number | null;
  heroPower: number;
  enemyPower: number;
  color: string;
  bg: string;
  border: string;
}

export interface MoveCostPreview {
  reachable: boolean;
  totalCost: number;
  turnsRequired: number;
  canReachThisTurn: boolean;
  remainingAfter: number;
  triggersCombat: boolean;
}

export interface UnitEffectiveStats {
  attackBase: number;
  attackMod: number;
  defenseBase: number;
  defenseMod: number;
  speedBase: number;
  speedMod: number;
  minDamage: number;
  maxDamage: number;
  stackMinDamage: number;
  stackMaxDamage: number;
  hp: number;
  maxHp: number;
  currentHp?: number;
  shots: number;
  shotsRemaining?: number;
}

export interface TurnChecklistItem {
  id: string;
  kind: 'hero' | 'town';
  targetId: string;
  label: string;
  sublabel: string;
  detail: string;
  coord: MapCoord;
  hasPlannedPath?: boolean;
  movementPct?: number;
}

const ABILITY_SHORT_LABELS: Record<CreatureAbilityId, string> = {
  undead: 'Undead',
  flying: 'Flying',
  shooter: 'Shooter',
  no_melee_penalty: 'No Melee Pen',
  no_obstacle_penalty: 'No Wall Pen',
  no_retaliation: 'No Retal',
  extra_retaliation: '2× Retal',
  unlimited_retaliation: '∞ Retal',
  double_strike: '2× Strike',
  double_shot: '2× Shot',
  jousting: 'Jousting',
  immune_to_jousting: 'Anti-Joust',
  archangel_resurrect: 'Resurrect',
  morale_aura: '+1 Morale',
  negative_morale_aura: '-1 Morale',
  hates_devils: 'Hates Devils',
  disease: 'Disease',
  regenerate_top: 'Regen',
  mana_drain: 'Mana Drain',
  life_drain: 'Life Drain',
  death_cloud: 'Death Cloud',
  curse: 'Curse',
  death_blow: 'Death Blow',
  aging: 'Aging',
  fear: 'Fear',
  dragon_breath: 'Breath',
  magic_immunity: 'Magic Imm.',
  spell_immunity_1_3: 'Imm. L1–3',
  spell_immunity_1_4: 'Imm. L1–4',
  mind_immunity: 'Mind Imm.',
};

/** Returns a concise, scannable badge label for any creature ability ID. */
export function formatAbilityShortLabel(ability: CreatureAbilityId): string {
  return ABILITY_SHORT_LABELS[ability];
}

/**
 * Resolves the human player occupying the current seat so custom faction border
 * beveling stays locked to the local human player (never flickering to an AI seat
 * during AI turn playback).
 */
export function resolveHumanSeatPlayer(
  state: GameState,
  opts: {
    isOnlineMode: boolean;
    onlineLocalPlayerId: string | null;
    lastHumanPlayerId: string | null;
  },
): PlayerState | null {
  if (!state.players || state.players.length === 0) return null;
  const current = state.players[state.currentPlayerIndex] ?? state.players[0];

  if (opts.isOnlineMode) {
    if (opts.onlineLocalPlayerId) {
      return state.players.find((p) => p.id === opts.onlineLocalPlayerId) ?? current;
    }
    return current;
  }

  if (current.type === 'human') {
    return current;
  }

  if (opts.lastHumanPlayerId) {
    const matched = state.players.find(
      (p) => p.id === opts.lastHumanPlayerId && p.type === 'human' && !p.eliminated,
    );
    if (matched) return matched;
  }

  const firstLivingHuman = state.players.find((p) => p.type === 'human' && !p.eliminated);
  return firstLivingHuman ?? current;
}

function getHeroStatTotalsWithArtifacts(
  hero: HeroState,
  artifactsById?: Record<string, ArtifactDefinition>,
): { attack: number; defense: number; power: number; knowledge: number; speedBonus: number } {
  let attack = hero.stats.attack;
  let defense = hero.stats.defense;
  let power = hero.stats.power;
  let knowledge = hero.stats.knowledge;
  let speedBonus = 0;

  if (artifactsById) {
    for (const artId of Object.values(hero.equipment)) {
      if (!artId) continue;
      const art = artifactsById[artId];
      if (!art) continue;
      for (const eff of art.effects) {
        if (eff.kind === 'primary_stat' && eff.stat) {
          if (eff.stat === 'attack') attack += eff.value;
          else if (eff.stat === 'defense') defense += eff.value;
          else if (eff.stat === 'power') power += eff.value;
          else if (eff.stat === 'knowledge') knowledge += eff.value;
        } else if (eff.kind === 'speed') {
          speedBonus += eff.value;
        }
      }
    }
  }

  return {
    attack: Math.max(0, attack),
    defense: Math.max(0, defense),
    power: Math.max(1, power),
    knowledge: Math.max(1, knowledge),
    speedBonus,
  };
}

/**
 * Computes Base and Modified unit stats aligned with `combatEngine.ts`.
 * `CombatUnit.attackBonus/defenseBonus/speedBonus` are spell/status deltas only,
 * so hero stats, equipped artifacts, and hero specialties stack cleanly on top.
 */
export function computeUnitEffectiveStats(
  creature: CreatureDefinition,
  opts?: {
    count?: number;
    ownerHero?: HeroState | null;
    artifactsById?: Record<string, ArtifactDefinition>;
    liveUnit?: CombatUnit | null;
  },
): UnitEffectiveStats {
  const count = Math.max(1, opts?.count ?? opts?.liveUnit?.count ?? 1);
  const ownerHero = opts?.ownerHero ?? null;
  const liveUnit = opts?.liveUnit ?? null;

  let attackMod = creature.attack + (liveUnit?.attackBonus ?? 0);
  let defenseMod = creature.defense + (liveUnit?.defenseBonus ?? 0);
  let speedMod = creature.speed + (liveUnit?.speedBonus ?? 0);

  if (ownerHero) {
    const heroTotals = getHeroStatTotalsWithArtifacts(ownerHero, opts?.artifactsById);
    attackMod += heroTotals.attack;
    defenseMod += heroTotals.defense;
    speedMod += heroTotals.speedBonus;

    const matchesCreatureSpecialty =
      ownerHero.specialty.kind === 'creature' &&
      (ownerHero.specialty.targetId === creature.id ||
        ownerHero.specialty.targetId === creature.baseCreatureId);

    if (matchesCreatureSpecialty) {
      attackMod += Math.max(1, Math.floor(creature.attack * 0.05 * ownerHero.level));
      defenseMod += Math.max(1, Math.floor(creature.defense * 0.05 * ownerHero.level));
      speedMod += 1;
    }
    if (ownerHero.specialty.kind === 'speed') {
      speedMod += ownerHero.specialty.flatBonus ?? 2;
    }
  }

  return {
    attackBase: creature.attack,
    attackMod: Math.max(0, attackMod),
    defenseBase: creature.defense,
    defenseMod: Math.max(0, defenseMod),
    speedBase: creature.speed,
    speedMod: Math.max(1, speedMod),
    minDamage: creature.minDamage,
    maxDamage: creature.maxDamage,
    stackMinDamage: creature.minDamage * count,
    stackMaxDamage: creature.maxDamage * count,
    hp: creature.hp,
    maxHp: liveUnit ? liveUnit.maxHp : creature.hp,
    currentHp: liveUnit ? liveUnit.currentHp : undefined,
    shots: creature.shots,
    shotsRemaining: liveUnit ? liveUnit.shotsRemaining : undefined,
  };
}

/**
 * Computes approximate army power mirroring `src/engine/utils.ts:getArmyStrength`.
 */
export function computeArmyPower(
  army: Army,
  creaturesById: Record<CreatureId, CreatureDefinition>,
  hero?: HeroState | null,
  artifactsById?: Record<string, ArtifactDefinition>,
): number {
  let total = 0;
  for (const slot of army) {
    if (!slot || slot.count <= 0) continue;
    const def = creaturesById[slot.creatureId];
    if (def) {
      total += def.aiValue * slot.count;
    }
  }
  if (hero) {
    const totals = getHeroStatTotalsWithArtifacts(hero, artifactsById);
    const statMult = 1 + (totals.attack + totals.defense) * 0.03 + totals.power * 0.02;
    total = Math.round(total * statMult);
  }
  return total;
}

/** Computes unit and full-stack raw damage range for a creature stack. */
export function computeEnemyStackDamageRange(
  creature: CreatureDefinition,
  count: number,
): { unitMin: number; unitMax: number; stackMin: number; stackMax: number } {
  const safeCount = Math.max(1, Math.round(count));
  return {
    unitMin: creature.minDamage,
    unitMax: creature.maxDamage,
    stackMin: creature.minDamage * safeCount,
    stackMax: creature.maxDamage * safeCount,
  };
}

/** Computes combined raw damage range across all populated slots in a hero's army. */
export function computeHeroArmyDamageRange(
  army: Army,
  creaturesById: Record<CreatureId, CreatureDefinition>,
): { totalMin: number; totalMax: number } {
  let totalMin = 0;
  let totalMax = 0;
  for (const slot of army) {
    if (!slot || slot.count <= 0) continue;
    const def = creaturesById[slot.creatureId];
    if (!def) continue;
    totalMin += def.minDamage * slot.count;
    totalMax += def.maxDamage * slot.count;
  }
  return { totalMin, totalMax };
}

/** Classifies an enemy power total relative to the player's active hero. */
export function computeThreatAssessment(
  activeHero: HeroState | null,
  enemyPower: number,
  creaturesById: Record<CreatureId, CreatureDefinition>,
  artifactsById?: Record<string, ArtifactDefinition>,
): ThreatAssessment {
  if (!activeHero || enemyPower <= 0) {
    return {
      level: 'unknown',
      label: 'Unknown',
      ratio: null,
      heroPower: activeHero
        ? computeArmyPower(activeHero.army, creaturesById, activeHero, artifactsById)
        : 0,
      enemyPower: Math.max(0, Math.round(enemyPower)),
      color: '#cbd5e1',
      bg: 'rgba(100, 116, 139, 0.2)',
      border: 'rgba(148, 163, 184, 0.45)',
    };
  }

  const heroPower = computeArmyPower(activeHero.army, creaturesById, activeHero, artifactsById);
  const ratio = enemyPower / Math.max(1, heroPower);

  if (ratio <= 0.45) {
    return {
      level: 'trivial',
      label: 'Trivial',
      ratio,
      heroPower,
      enemyPower: Math.round(enemyPower),
      color: '#4ade80',
      bg: 'rgba(22, 163, 74, 0.2)',
      border: 'rgba(74, 222, 128, 0.5)',
    };
  }
  if (ratio <= 0.85) {
    return {
      level: 'low',
      label: 'Low',
      ratio,
      heroPower,
      enemyPower: Math.round(enemyPower),
      color: '#86efac',
      bg: 'rgba(34, 197, 94, 0.16)',
      border: 'rgba(134, 239, 172, 0.45)',
    };
  }
  if (ratio <= 1.25) {
    return {
      level: 'moderate',
      label: 'Moderate',
      ratio,
      heroPower,
      enemyPower: Math.round(enemyPower),
      color: '#facc15',
      bg: 'rgba(202, 138, 4, 0.22)',
      border: 'rgba(250, 204, 21, 0.52)',
    };
  }
  if (ratio <= 2.0) {
    return {
      level: 'high',
      label: 'High',
      ratio,
      heroPower,
      enemyPower: Math.round(enemyPower),
      color: '#fb923c',
      bg: 'rgba(194, 65, 12, 0.24)',
      border: 'rgba(251, 146, 60, 0.55)',
    };
  }
  return {
    level: 'deadly',
    label: 'Deadly',
    ratio,
    heroPower,
    enemyPower: Math.round(enemyPower),
    color: '#f87171',
    bg: 'rgba(185, 28, 28, 0.28)',
    border: 'rgba(248, 113, 113, 0.6)',
  };
}

/** Converts a `PathResult`-shaped object into a compact HUD movement-cost preview. */
export function summarizePathMoveCost(
  path: {
    reachable: boolean;
    totalCost: number;
    turnsRequired: number;
    steps: Array<{ remainingMovement: number }>;
    triggersCombat?: boolean;
  } | null,
  heroMovement: number,
): MoveCostPreview | null {
  if (!path) return null;
  if (!path.reachable) {
    return {
      reachable: false,
      totalCost: 0,
      turnsRequired: 0,
      canReachThisTurn: false,
      remainingAfter: Math.round(heroMovement),
      triggersCombat: false,
    };
  }

  const lastStep = path.steps[path.steps.length - 1];
  const remainingAfter = lastStep
    ? Math.max(0, Math.round(lastStep.remainingMovement))
    : Math.max(0, Math.round(heroMovement - path.totalCost));
  const totalCost = Math.max(0, Math.round(path.totalCost));
  const canReachThisTurn = path.turnsRequired <= 1 && totalCost <= Math.max(0, heroMovement);

  return {
    reachable: true,
    totalCost,
    turnsRequired: path.turnsRequired,
    canReachThisTurn,
    remainingAfter,
    triggersCombat: Boolean(path.triggersCombat),
  };
}

/**
 * Builds the actionable Turn Checklist for `playerId`:
 * - Alive, non-garrisoned heroes with remaining movement points (planned paths first,
 *   then descending remaining MP).
 * - Owned towns that have not constructed today (`!town.builtToday`).
 */
export function buildTurnChecklist(
  state: GameState,
  playerId: string,
): TurnChecklistItem[] {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return [];

  const heroes = player.heroIds
    .map((id) => state.heroes[id])
    .filter(
      (h): h is HeroState =>
        Boolean(h && h.alive && !h.garrisonedTownId && Math.round(h.movement) > 0),
    )
    .sort((a, b) => {
      const aPath = Boolean(a.plannedPath && a.plannedPath.length > 0);
      const bPath = Boolean(b.plannedPath && b.plannedPath.length > 0);
      if (aPath !== bPath) return aPath ? -1 : 1;
      return b.movement - a.movement;
    });

  const heroItems: TurnChecklistItem[] = heroes.map((h) => {
    const hasPath = Boolean(h.plannedPath && h.plannedPath.length > 0);
    const mpPct = Math.max(0, Math.min(100, (h.movement / Math.max(1, h.maxMovement)) * 100));
    return {
      id: `hero:${h.id}`,
      kind: 'hero',
      targetId: h.id,
      label: h.name,
      sublabel: hasPath ? 'Path ready' : `Lv.${h.level} Hero`,
      detail: `${Math.round(h.movement)} MP`,
      coord: h.coord,
      hasPlannedPath: hasPath,
      movementPct: mpPct,
    };
  });

  const townItems: TurnChecklistItem[] = player.townIds
    .map((id) => state.towns[id])
    .filter((t): t is NonNullable<typeof t> => Boolean(t && !t.builtToday))
    .map((t) => ({
      id: `town:${t.id}`,
      kind: 'town',
      targetId: t.id,
      label: t.name,
      sublabel: 'Build ready',
      detail: '0/1 today',
      coord: t.coord,
    }));

  return [...heroItems, ...townItems];
}

/** Deterministically cycles through the pending Turn Checklist items. */
export function pickNextTurnAction(
  checklist: TurnChecklistItem[],
  lastItemId: string | null,
): TurnChecklistItem | null {
  if (checklist.length === 0) return null;
  if (!lastItemId) return checklist[0];
  const idx = checklist.findIndex((item) => item.id === lastItemId);
  if (idx === -1) return checklist[0];
  return checklist[(idx + 1) % checklist.length];
}
