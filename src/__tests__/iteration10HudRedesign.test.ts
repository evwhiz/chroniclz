import { describe, expect, it } from 'vitest';
import type {
  ArtifactDefinition,
  CombatUnit,
  CreatureAbilityId,
  CreatureDefinition,
  GameState,
  HeroEquipment,
  HeroState,
  PlayerState,
  TownState,
} from '../core';
import {
  buildTurnChecklist,
  computeArmyPower,
  computeEnemyStackDamageRange,
  computeHeroArmyDamageRange,
  computeThreatAssessment,
  computeUnitEffectiveStats,
  formatAbilityShortLabel,
  pickNextTurnAction,
  resolveHumanSeatPlayer,
  summarizePathMoveCost,
} from '../ui/hudLogic';

const ALL_ABILITIES: CreatureAbilityId[] = [
  'undead',
  'flying',
  'shooter',
  'no_melee_penalty',
  'no_obstacle_penalty',
  'no_retaliation',
  'extra_retaliation',
  'unlimited_retaliation',
  'double_strike',
  'double_shot',
  'jousting',
  'immune_to_jousting',
  'archangel_resurrect',
  'morale_aura',
  'negative_morale_aura',
  'hates_devils',
  'disease',
  'regenerate_top',
  'mana_drain',
  'life_drain',
  'death_cloud',
  'curse',
  'death_blow',
  'aging',
  'fear',
  'dragon_breath',
  'magic_immunity',
  'spell_immunity_1_3',
  'spell_immunity_1_4',
  'mind_immunity',
];

function makeCreature(overrides?: Partial<CreatureDefinition>): CreatureDefinition {
  return {
    id: 'pikeman',
    name: 'Pikeman',
    pluralName: 'Pikemen',
    faction: 'castle',
    tier: 1,
    upgraded: false,
    attack: 4,
    defense: 5,
    minDamage: 1,
    maxDamage: 3,
    hp: 10,
    speed: 4,
    shots: 0,
    cost: { gold: 60 },
    weeklyGrowth: 14,
    aiValue: 80,
    abilities: [],
    ...overrides,
  } as CreatureDefinition;
}

const EMPTY_EQUIPMENT: HeroEquipment = {
  helm: null,
  cape: null,
  neck: null,
  weapon: null,
  shield: null,
  torso: null,
  ring1: null,
  ring2: null,
  feet: null,
  misc1: null,
  misc2: null,
  misc3: null,
  misc4: null,
};

function makeHero(overrides?: Partial<HeroState>): HeroState {
  return {
    id: 'h1',
    templateId: 'orrin',
    name: 'Orrin',
    ownerId: 'p1',
    faction: 'castle',
    heroClass: 'knight',
    level: 4,
    experience: 0,
    coord: { x: 2, y: 2, layer: 0 },
    alive: true,
    movement: 1500,
    maxMovement: 1800,
    mana: 20,
    maxMana: 20,
    hasSpellbook: true,
    spellbook: [],
    stats: { attack: 3, defense: 2, power: 1, knowledge: 2 },
    secondarySkills: [],
    army: [{ creatureId: 'pikeman', count: 10 }, null, null, null, null, null, null],
    equipment: { ...EMPTY_EQUIPMENT },
    backpack: [],
    warMachines: {},
    specialty: {
      kind: 'creature',
      targetId: 'archer',
      label: 'Archery',
      description: 'Boosts Archers.',
    },
    garrisonedTownId: null,
    visitingTownId: null,
    plannedPath: [],
    ...overrides,
  } as HeroState;
}

function makePlayer(overrides?: Partial<PlayerState>): PlayerState {
  return {
    id: 'p1',
    name: 'Player 1',
    faction: 'castle',
    color: 'red',
    type: 'human',
    team: 0,
    eliminated: false,
    heroIds: [],
    townIds: [],
    resources: { gold: 10000, wood: 10, ore: 10, mercury: 2, sulfur: 2, crystal: 2, gems: 2 },
    daysWithoutTown: 0,
    visibility: [[], []],
    visitedObjects: [],
    ...overrides,
  } as PlayerState;
}

function makeTown(overrides?: Partial<TownState>): TownState {
  return {
    id: 't1',
    name: 'Highgate',
    faction: 'castle',
    ownerId: 'p1',
    coord: { x: 1, y: 1, layer: 0 },
    buildings: [],
    builtToday: false,
    mageGuildSpells: [],
    availableCreatures: {},
    garrisonArmy: [null, null, null, null, null, null, null],
    garrisonHeroId: null,
    visitingHeroId: null,
    hasWaterAccess: false,
    hasGrail: false,
    tavernHeroTemplateIds: [],
    ...overrides,
  } as TownState;
}

const TEST_CREATURES = {
  pikeman: makeCreature(),
  archer: makeCreature({
    id: 'archer',
    name: 'Archer',
    pluralName: 'Archers',
    tier: 2,
    attack: 6,
    defense: 3,
    minDamage: 2,
    maxDamage: 3,
    hp: 10,
    speed: 4,
    shots: 12,
    aiValue: 126,
    abilities: ['shooter'],
  }),
} as Record<string, CreatureDefinition>;

const TEST_ARTIFACTS: Record<string, ArtifactDefinition> = {
  ring_speed: {
    id: 'ring_speed',
    name: 'Ring of Speed',
    slotType: 'ring',
    rarity: 'minor',
    description: '+1 Speed',
    cost: 2000,
    effects: [{ kind: 'speed', value: 1 }],
  },
  sword_atk: {
    id: 'sword_atk',
    name: 'Centaur Axe',
    slotType: 'weapon',
    rarity: 'treasure',
    description: '+2 Attack',
    cost: 2000,
    effects: [{ kind: 'primary_stat', stat: 'attack', value: 2 }],
  },
};

describe('Iteration 10 — Adventure-Map HUD Logic', () => {
  it('formats concise non-empty labels for all 30 creature abilities', () => {
    expect(ALL_ABILITIES).toHaveLength(30);
    for (const ability of ALL_ABILITIES) {
      const label = formatAbilityShortLabel(ability);
      expect(typeof label).toBe('string');
      expect(label.trim().length).toBeGreaterThan(0);
    }
  });

  it('locks human seat faction during AI turns and supports online/hotseat modes', () => {
    const p1 = makePlayer({ id: 'p1', faction: 'tower', type: 'human' });
    const p2 = makePlayer({ id: 'p2', faction: 'inferno', type: 'ai' });
    const p3 = makePlayer({ id: 'p3', faction: 'rampart', type: 'human' });

    const aiTurnState = {
      players: [p1, p2],
      currentPlayerIndex: 1,
    } as GameState;

    expect(
      resolveHumanSeatPlayer(aiTurnState, {
        isOnlineMode: false,
        onlineLocalPlayerId: null,
        lastHumanPlayerId: 'p1',
      })?.faction,
    ).toBe('tower');

    const onlineState = {
      players: [p1, p2, p3],
      currentPlayerIndex: 2,
    } as GameState;

    expect(
      resolveHumanSeatPlayer(onlineState, {
        isOnlineMode: true,
        onlineLocalPlayerId: 'p1',
        lastHumanPlayerId: 'p3',
      })?.id,
    ).toBe('p1');

    // Hotseat switches to the active human seat
    expect(
      resolveHumanSeatPlayer(onlineState, {
        isOnlineMode: false,
        onlineLocalPlayerId: null,
        lastHumanPlayerId: 'p1',
      })?.faction,
    ).toBe('rampart');

    // Missing/eliminated lastHumanPlayerId falls back to first living human
    const elimState = {
      players: [makePlayer({ id: 'p1', faction: 'castle', type: 'human', eliminated: true }), p2, p3],
      currentPlayerIndex: 1,
    } as GameState;

    expect(
      resolveHumanSeatPlayer(elimState, {
        isOnlineMode: false,
        onlineLocalPlayerId: null,
        lastHumanPlayerId: 'p1',
      })?.id,
    ).toBe('p3');
  });

  it('computes Base(Modified) unit stats without double-counting liveUnit spell deltas', () => {
    const archer = TEST_CREATURES.archer;
    const hero = makeHero({
      level: 10,
      stats: { attack: 4, defense: 3, power: 2, knowledge: 2 },
      equipment: { ...EMPTY_EQUIPMENT, weapon: 'sword_atk', ring1: 'ring_speed' },
      specialty: {
        kind: 'creature',
        targetId: 'archer',
        label: 'Archers',
        description: 'Boosts Archers.',
      },
    });
    const liveUnit = {
      count: 15,
      attackBonus: 2,
      defenseBonus: -1,
      speedBonus: 2,
      maxHp: 10,
      currentHp: 7,
      shotsRemaining: 9,
    } as CombatUnit;

    const eff = computeUnitEffectiveStats(archer, {
      count: 15,
      ownerHero: hero,
      artifactsById: TEST_ARTIFACTS,
      liveUnit,
    });

    // Hero attack 4 + artifact 2 = 6; creature specialty floor(6 * 0.05 * 10) = 3; liveUnit spell +2
    expect(eff.attackBase).toBe(6);
    expect(eff.attackMod).toBe(6 + 6 + 3 + 2);
    // Hero defense 3; specialty floor(3 * 0.05 * 10) = 1; liveUnit spell -1
    expect(eff.defenseBase).toBe(3);
    expect(eff.defenseMod).toBe(3 + 3 + 1 - 1);
    // Base speed 4 + artifact ring 1 + creature specialty 1 + liveUnit spell +2
    expect(eff.speedBase).toBe(4);
    expect(eff.speedMod).toBe(8);
    expect(eff.stackMinDamage).toBe(30);
    expect(eff.stackMaxDamage).toBe(45);
    expect(eff.currentHp).toBe(7);
    expect(eff.shotsRemaining).toBe(9);

    const speedHero = makeHero({
      specialty: {
        kind: 'speed',
        flatBonus: 2,
        label: 'Speed',
        description: '+2 Speed to all army units.',
      },
      equipment: { ...EMPTY_EQUIPMENT },
    });
    const speedEff = computeUnitEffectiveStats(TEST_CREATURES.pikeman, {
      count: 10,
      ownerHero: speedHero,
    });
    expect(speedEff.speedMod).toBe(6);
  });

  it('computes army power, damage ranges, and all 5 threat tiers plus unknown', () => {
    const hero = makeHero({
      stats: { attack: 0, defense: 0, power: 0, knowledge: 1 },
      army: [{ creatureId: 'pikeman', count: 10 }, null, null, null, null, null, null],
    });
    const heroPower = computeArmyPower(hero.army, TEST_CREATURES, hero, TEST_ARTIFACTS);
    // Hero power clamps to min 1 => 1 + 1 * 0.02 = 1.02x multiplier
    expect(computeArmyPower(hero.army, TEST_CREATURES)).toBe(800);
    expect(heroPower).toBe(816);

    expect(computeEnemyStackDamageRange(TEST_CREATURES.archer, 10)).toEqual({
      unitMin: 2,
      unitMax: 3,
      stackMin: 20,
      stackMax: 30,
    });
    expect(computeHeroArmyDamageRange(hero.army, TEST_CREATURES)).toEqual({
      totalMin: 10,
      totalMax: 30,
    });

    expect(computeThreatAssessment(null, 500, TEST_CREATURES).level).toBe('unknown');
    expect(computeThreatAssessment(hero, 0, TEST_CREATURES).level).toBe('unknown');
    expect(computeThreatAssessment(hero, 300, TEST_CREATURES).level).toBe('trivial');
    expect(computeThreatAssessment(hero, 600, TEST_CREATURES).level).toBe('low');
    expect(computeThreatAssessment(hero, 950, TEST_CREATURES).level).toBe('moderate');
    expect(computeThreatAssessment(hero, 1400, TEST_CREATURES).level).toBe('high');
    expect(computeThreatAssessment(hero, 2000, TEST_CREATURES).level).toBe('deadly');
  });

  it('summarizes path movement costs accurately', () => {
    expect(summarizePathMoveCost(null, 1500)).toBeNull();

    expect(
      summarizePathMoveCost(
        { reachable: false, totalCost: 0, turnsRequired: 0, steps: [] },
        1500,
      ),
    ).toMatchObject({ reachable: false, canReachThisTurn: false, remainingAfter: 1500 });

    expect(
      summarizePathMoveCost(
        {
          reachable: true,
          totalCost: 420,
          turnsRequired: 1,
          steps: [{ remainingMovement: 1080 }],
          triggersCombat: true,
        },
        1500,
      ),
    ).toEqual({
      reachable: true,
      totalCost: 420,
      turnsRequired: 1,
      canReachThisTurn: true,
      remainingAfter: 1080,
      triggersCombat: true,
    });

    expect(
      summarizePathMoveCost(
        {
          reachable: true,
          totalCost: 2200,
          turnsRequired: 2,
          steps: [{ remainingMovement: 0 }],
        },
        1500,
      ),
    ).toMatchObject({
      reachable: true,
      totalCost: 2200,
      turnsRequired: 2,
      canReachThisTurn: false,
      triggersCombat: false,
    });
  });

  it('builds sorted turn checklist and cycles deterministically with wrap-around', () => {
    const hSlow = makeHero({ id: 'hSlow', name: 'Slow', movement: 400, plannedPath: [] });
    const hFast = makeHero({ id: 'hFast', name: 'Fast', movement: 1600, plannedPath: [] });
    const hPath = makeHero({
      id: 'hPath',
      name: 'Planned',
      movement: 300,
      plannedPath: [{ x: 3, y: 2, layer: 0 }],
    });
    const hSpent = makeHero({ id: 'hSpent', name: 'Spent', movement: 0 });
    const hDead = makeHero({ id: 'hDead', name: 'Dead', alive: false, movement: 1200 });
    const hGarr = makeHero({ id: 'hGarr', name: 'Garrisoned', garrisonedTownId: 't1', movement: 1200 });

    const tOpen = makeTown({ id: 't1', name: 'Highgate', builtToday: false });
    const tBuilt = makeTown({ id: 't2', name: 'Stonekeep', builtToday: true });

    const state = {
      players: [
        makePlayer({
          id: 'p1',
          heroIds: ['hSlow', 'hFast', 'hPath', 'hSpent', 'hDead', 'hGarr'],
          townIds: ['t1', 't2'],
        }),
      ],
      heroes: { hSlow, hFast, hPath, hSpent, hDead, hGarr },
      towns: { t1: tOpen, t2: tBuilt },
    } as unknown as GameState;

    const list = buildTurnChecklist(state, 'p1');
    expect(list.map((i) => i.id)).toEqual(['hero:hPath', 'hero:hFast', 'hero:hSlow', 'town:t1']);
    expect(list[0].hasPlannedPath).toBe(true);

    expect(pickNextTurnAction([], null)).toBeNull();
    expect(pickNextTurnAction(list, null)?.id).toBe('hero:hPath');
    expect(pickNextTurnAction(list, 'hero:hPath')?.id).toBe('hero:hFast');
    expect(pickNextTurnAction(list, 'town:t1')?.id).toBe('hero:hPath');
    expect(pickNextTurnAction(list, 'stale:id')?.id).toBe('hero:hPath');
  });
});
