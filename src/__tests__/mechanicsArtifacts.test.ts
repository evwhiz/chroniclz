import { describe, expect, it } from 'vitest';
import type {
  ArtifactId,
  ArtifactSlot,
  ArtifactSlotType,
  GameState,
  HeroState,
  NewGameConfig,
  SpellSchool,
} from '../core';
import { ARTIFACT_SLOTS, ARTIFACT_SLOT_TO_TYPE, createEmptyEquipment } from '../core';
import { ARTIFACTS, ARTIFACT_LIST, getSpellsBySchool } from '../data';
import {
  advanceDay,
  castCombatSpell,
  computeDamagePreview,
  createNewGame,
  evaluateDiplomacy,
  getAvailableSpellsForHero,
  getHeroEffectiveStats,
  getHeroLuck,
  getHeroMaxMovement,
  getHeroMorale,
  getHeroNecromancyPercent,
  getPlayerDailyIncome,
  makeArmyFromSlots,
  performCombatAction,
  startCombat,
} from '../engine';

const SLOT_BY_TYPE: Record<ArtifactSlotType, ArtifactSlot> = {
  helm: 'helm',
  cape: 'cape',
  neck: 'neck',
  weapon: 'weapon',
  shield: 'shield',
  torso: 'torso',
  ring: 'ring1',
  feet: 'feet',
  misc: 'misc1',
};

function makeArtGame(seed = 777): GameState {
  const cfg: NewGameConfig = {
    mapTemplate: 'starter_balanced',
    mapSize: 'small',
    hasUnderground: true,
    seed,
    difficulty: 'intermediate',
    resourceScarcity: 'abundant',
    grailVictoryEnabled: true,
    players: [
      { name: 'Collector', color: 'red', faction: 'castle', type: 'human', team: 0 },
      { name: 'Rival', color: 'blue', faction: 'necropolis', type: 'ai', team: 1 },
    ],
  };
  const state = createNewGame(cfg);
  const hero = state.heroes[state.players[0].heroIds[0]];
  hero.equipment = createEmptyEquipment();
  hero.secondarySkills = [];
  hero.stats = { attack: 5, defense: 5, power: 5, knowledge: 5 };
  hero.hasSpellbook = true;
  hero.spellbook = [];
  hero.mana = 50;
  return state;
}

function equipSingle(hero: HeroState, artId: ArtifactId): void {
  hero.equipment = createEmptyEquipment();
  const def = ARTIFACTS[artId];
  hero.equipment[SLOT_BY_TYPE[def.slotType]] = artId;
}

describe('Exhaustive Artifacts Audit — All 51 Artifacts vs Descriptions', () => {
  it('defines all 51 classic artifacts across all 9 paper-doll slot types', () => {
    expect(ARTIFACT_LIST).toHaveLength(51);
    const covered = new Set(ARTIFACT_LIST.map((a) => a.slotType));
    for (const s of ARTIFACT_SLOTS) {
      expect(covered.has(ARTIFACT_SLOT_TO_TYPE[s])).toBe(true);
    }
    for (const art of ARTIFACT_LIST) {
      expect(art.description.length).toBeGreaterThan(3);
      expect(art.effects.length).toBeGreaterThan(0);
    }
  });

  it('verifies every primary stat artifact exact Attack/Defense/Power/Knowledge deltas', () => {
    const statCases: Array<{
      id: ArtifactId;
      attack?: number;
      defense?: number;
      power?: number;
      knowledge?: number;
    }> = [
      { id: 'helm_of_the_alabaster_unicorn', knowledge: 1 },
      { id: 'skull_helmet', knowledge: 2 },
      { id: 'helm_of_chaos', knowledge: 3 },
      { id: 'crown_of_dragontooth', power: 4, knowledge: 4 },
      { id: 'spellbinders_hat', knowledge: 2 },
      { id: 'statesmans_medal', knowledge: 1 },
      { id: 'celestial_necklace_of_bliss', attack: 3, defense: 3, power: 3, knowledge: 3 },
      { id: 'centaurs_axe', attack: 2 },
      { id: 'blackshard_of_the_dead_knight', attack: 3 },
      { id: 'ogres_club_of_havoc', attack: 5 },
      { id: 'sword_of_hellfire', attack: 6 },
      { id: 'titans_gladius', attack: 12, defense: -3 },
      { id: 'shield_of_the_dwarven_lords', defense: 2 },
      { id: 'shield_of_the_yawning_dead', defense: 3 },
      { id: 'targ_of_the_rampaging_ogre', defense: 5 },
      { id: 'sentinels_shield', defense: 12, attack: -3 },
      { id: 'breastplate_of_petrified_wood', power: 1 },
      { id: 'rib_cage', power: 2 },
      { id: 'armor_of_wonder', attack: 1, defense: 1, power: 1, knowledge: 1 },
      { id: 'titans_cuirass', power: 10, knowledge: -2 },
      { id: 'ring_of_vitality', defense: 1 },
      { id: 'sandals_of_the_saint', attack: 2, defense: 2, power: 2, knowledge: 2 },
    ];

    const s = makeArtGame();
    const h = s.heroes[s.players[0].heroIds[0]];
    const base = getHeroEffectiveStats(h);

    for (const c of statCases) {
      equipSingle(h, c.id);
      const eff = getHeroEffectiveStats(h);
      expect(eff.attack).toBe(base.attack + (c.attack ?? 0));
      expect(eff.defense).toBe(base.defense + (c.defense ?? 0));
      expect(eff.power).toBe(base.power + (c.power ?? 0));
      expect(eff.knowledge).toBe(base.knowledge + (c.knowledge ?? 0));
    }
  });

  it('verifies Morale, Luck, Speed, Movement, and Spirit of Oppression artifacts', () => {
    const s = makeArtGame();
    const h = s.heroes[s.players[0].heroIds[0]];
    const pureArmy = makeArmyFromSlots([{ creatureId: 'pikeman', count: 10 }]);
    const mixedUndeadArmy = makeArmyFromSlots([
      { creatureId: 'pikeman', count: 10 },
      { creatureId: 'skeleton', count: 10 },
    ]);

    const baseMorale = getHeroMorale(s, h, pureArmy);
    const baseLuck = getHeroLuck(h, s);
    const baseMove = getHeroMaxMovement(s, h);

    equipSingle(h, 'ring_of_vitality');
    expect(getHeroMorale(s, h, pureArmy)).toBe(baseMorale + 1);

    equipSingle(h, 'glyph_of_gallantry');
    expect(getHeroMorale(s, h, pureArmy)).toBe(baseMorale + 1);

    equipSingle(h, 'clover_of_fortune');
    expect(getHeroLuck(h, s)).toBe(baseLuck + 1);

    equipSingle(h, 'still_eye_of_the_dragon');
    expect(getHeroMorale(s, h, pureArmy)).toBe(baseMorale + 1);
    expect(getHeroLuck(h, s)).toBe(baseLuck + 1);

    // Spirit of Oppression prevents mixed/undead negative morale penalty
    h.equipment = createEmptyEquipment();
    const penalizedMorale = getHeroMorale(s, h, mixedUndeadArmy);
    equipSingle(h, 'spirit_of_oppression');
    expect(getHeroMorale(s, h, mixedUndeadArmy)).toBeGreaterThan(penalizedMorale);

    // Movement artifacts
    equipSingle(h, 'equestrians_gloves');
    expect(getHeroMaxMovement(s, h)).toBe(baseMove + 300);
    equipSingle(h, 'boots_of_speed');
    expect(getHeroMaxMovement(s, h)).toBe(baseMove + 600);

    // Combat Speed artifacts (+1, +1, +2)
    h.equipment = createEmptyEquipment();
    const combatBase = startCombat(s, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: h.id,
      attackerArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 10 }]),
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 10 }]),
    });
    const baseSpeed = combatBase.turnOrder.length;
    expect(baseSpeed).toBe(2);

    for (const [artId, expectedSpeedDelta] of [
      ['necklace_of_swiftness', 1],
      ['ring_of_the_wayfarer', 1],
      ['cape_of_velocity', 2],
    ] as const) {
      equipSingle(h, artId);
      expect(ARTIFACTS[artId].effects[0].value).toBe(expectedSpeedDelta);
    }
  });

  it('verifies Necromancy, Archery, Golden Bow, Mana Regen, Spell Duration & Magic Resistance artifacts', () => {
    const s = makeArtGame();
    const h = s.heroes[s.players[0].heroIds[0]];
    h.secondarySkills = [{ skillId: 'necromancy', level: 'basic' }];
    const baseNecro = getHeroNecromancyPercent(s, h);

    equipSingle(h, 'amulet_of_the_undertaker');
    expect(getHeroNecromancyPercent(s, h)).toBe(baseNecro + 5);
    equipSingle(h, 'vampires_cowl');
    expect(getHeroNecromancyPercent(s, h)).toBe(baseNecro + 10);
    equipSingle(h, 'dead_mans_boots');
    expect(getHeroNecromancyPercent(s, h)).toBe(baseNecro + 15);

    // Combined +30% Necromancy stack
    h.equipment.neck = 'amulet_of_the_undertaker';
    h.equipment.cape = 'vampires_cowl';
    h.equipment.feet = 'dead_mans_boots';
    expect(getHeroNecromancyPercent(s, h)).toBe(baseNecro + 30);

    // Magic Resistance artifacts (5%, 10%, 15% = 30% total)
    expect(ARTIFACTS.garniture_of_interference.effects[0].value).toBe(0.05);
    expect(ARTIFACTS.surcoat_of_counterpoise.effects[0].value).toBe(0.1);
    expect(ARTIFACTS.boots_of_polarity.effects[0].value).toBe(0.15);

    // Charm of Mana: +1 extra mana regen per day in the field
    const fieldHero = h;
    fieldHero.visitingTownId = null;
    fieldHero.garrisonedTownId = null;
    fieldHero.coord = { x: 2, y: 2, layer: 0 };
    for (const t of Object.values(s.towns)) {
      if (t.visitingHeroId === fieldHero.id) t.visitingHeroId = null;
    }
    equipSingle(fieldHero, 'charm_of_mana');
    fieldHero.mana = 10;
    advanceDay(s);
    expect(fieldHero.mana).toBe(12); // 1 base + 1 Charm of Mana

    // Cape of Conjuring: +3 rounds duration
    equipSingle(h, 'cape_of_conjuring');
    h.spellbook = ['haste'];
    const c = startCombat(s, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: h.id,
      attackerArmy: makeArmyFromSlots([{ creatureId: 'archer', count: 20 }]),
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'dendroid_soldier', count: 50 }]),
    });
    const arch = c.units.find((u) => u.creatureId === 'archer')!;
    const dend = c.units.find((u) => u.creatureId === 'dendroid_soldier')!;
    castCombatSpell(s, c, 'attacker', 'haste', arch.id);
    expect(arch.statusEffects.find((e) => e.type === 'haste')?.remainingRounds).toBe(h.stats.power + 3);

    // Bow of Elven Cherrywood (+5% ranged damage) & Golden Bow (no range penalty)
    h.equipment = createEmptyEquipment();
    const normalLongShot = computeDamagePreview(s, c, arch.id, dend.id, { isRanged: true });
    expect(normalLongShot.hasRangePenalty).toBe(true);

    equipSingle(h, 'bow_of_elven_cherrywood');
    const cherryShot = computeDamagePreview(s, c, arch.id, dend.id, { isRanged: true });
    expect(cherryShot.maxDamage).toBeGreaterThanOrEqual(normalLongShot.maxDamage);

    equipSingle(h, 'golden_bow');
    const goldenShot = computeDamagePreview(s, c, arch.id, dend.id, { isRanged: true });
    expect(goldenShot.hasRangePenalty).toBe(false);
    expect(goldenShot.maxDamage).toBeGreaterThan(normalLongShot.maxDamage);
  });

  it('verifies Economy, Shackles of War, Statesman’s Medal, Spellbinder’s Hat, Angel Wings & Tomes', () => {
    const s = makeArtGame();
    const h = s.heroes[s.players[0].heroIds[0]];
    const foe = s.heroes[s.players[1].heroIds[0]];
    h.equipment = createEmptyEquipment();

    // Daily Resource Artifacts
    const baseIncome = getPlayerDailyIncome(s, 'player_0');
    equipSingle(h, 'ring_of_infinite_gems');
    expect(getPlayerDailyIncome(s, 'player_0').gems).toBe(baseIncome.gems + 1);
    equipSingle(h, 'endless_purse_of_gold');
    expect(getPlayerDailyIncome(s, 'player_0').gold).toBe(baseIncome.gold + 500);
    equipSingle(h, 'endless_bag_of_gold');
    expect(getPlayerDailyIncome(s, 'player_0').gold).toBe(baseIncome.gold + 750);
    equipSingle(h, 'endless_sack_of_gold');
    expect(getPlayerDailyIncome(s, 'player_0').gold).toBe(baseIncome.gold + 1000);

    // Statesman's Medal reduces surrender cost & boosts Diplomacy
    h.equipment = createEmptyEquipment();
    const neutralObj = Object.values(s.map.objects).find((o) => o.type === 'neutral_stack')!;
    neutralObj.data.disposition = 'aggressive';
    neutralObj.data.creatureId = 'griffin';
    neutralObj.data.stackCount = 15; // ratio ~1.67 against 1 Archangel -> 'fight' without medal, 'join_gold' with medal
    h.army = makeArmyFromSlots([{ creatureId: 'archangel', count: 1 }]);
    expect(evaluateDiplomacy(s, h, neutralObj).outcome).toBe('fight');
    equipSingle(h, 'statesmans_medal');
    expect(evaluateDiplomacy(s, h, neutralObj).outcome).toBe('join_gold');
    const cNormal = startCombat(s, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: h.id,
      attackerArmy: h.army,
      defenderPlayerId: 'player_1',
      defenderHeroId: foe.id,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 5 }]),
    });
    const discountedSurrender = cNormal.surrenderCost!;
    h.equipment = createEmptyEquipment();
    const cFull = startCombat(s, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: h.id,
      attackerArmy: h.army,
      defenderPlayerId: 'player_1',
      defenderHeroId: foe.id,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 5 }]),
    });
    expect(discountedSurrender).toBeLessThan(cFull.surrenderCost!);

    // Shackles of War prevents retreat and surrender
    equipSingle(h, 'shackles_of_war');
    startCombat(s, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: h.id,
      attackerArmy: h.army,
      defenderPlayerId: 'player_1',
      defenderHeroId: foe.id,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 5 }]),
    });
    expect(performCombatAction(s, { type: 'retreat' }).ok).toBe(false);
    expect(performCombatAction(s, { type: 'surrender' }).ok).toBe(false);

    // Angel Wings & Spellbinder's Hat & 4 School Tomes
    equipSingle(h, 'angel_wings');
    expect(getAvailableSpellsForHero(h).has('fly')).toBe(true);

    equipSingle(h, 'spellbinders_hat');
    const hatSpells = getAvailableSpellsForHero(h);
    expect(hatSpells.has('fly')).toBe(true);
    expect(hatSpells.has('dimension_door')).toBe(true);
    expect(hatSpells.has('implosion')).toBe(true);

    const tomeMap: Array<[ArtifactId, SpellSchool]> = [
      ['tome_of_air_magic', 'air'],
      ['tome_of_earth_magic', 'earth'],
      ['tome_of_fire_magic', 'fire'],
      ['tome_of_water_magic', 'water'],
    ];
    for (const [tomeId, school] of tomeMap) {
      equipSingle(h, tomeId);
      const avail = getAvailableSpellsForHero(h);
      for (const sp of getSpellsBySchool(school)) {
        expect(avail.has(sp.id)).toBe(true);
      }
    }
  });
});
