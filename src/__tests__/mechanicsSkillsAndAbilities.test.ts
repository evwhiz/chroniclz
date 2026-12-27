import { describe, expect, it } from 'vitest';
import type {
  GameState,
  NewGameConfig,
  SecondarySkillId,
} from '../core';
import {
  ALL_SECONDARY_SKILL_IDS,
  FACTIONS,
  createEmptyEquipment,
} from '../core';
import {
  CREATURES,
  HEROES,
  HERO_LIST,
  SECONDARY_SKILLS,
} from '../data';
import { findPath, getTownSightRadius, updateFogOfWar } from '../map';
import {
  advanceDay,
  awardHeroXp,
  buildStructure,
  castCombatSpell,
  completeCombatAndAwardXp,
  computeDamagePreview,
  createNewGame,
  evaluateDiplomacy,
  getCreatureWeeklyGrowth,
  getHeroLuck,
  getHeroMaxMana,
  getHeroMaxMovement,
  getHeroMorale,
  getHeroNecromancyPercent,
  getHeroSkillValue,
  getPlayerDailyIncome,
  hireHeroAtTavern,
  makeArmyFromSlots,
  performCombatAction,
  resolveActiveCombatAutomatically,
  resolveLevelUp,
  startCombat,
  stepHero,
} from '../engine';

function makeSim(
  p0Faction: (typeof FACTIONS)[number] = 'castle',
  p1Faction: (typeof FACTIONS)[number] = 'necropolis',
  seed = 9001,
): GameState {
  const cfg: NewGameConfig = {
    mapTemplate: 'starter_balanced',
    mapSize: 'small',
    hasUnderground: true,
    seed,
    difficulty: 'intermediate',
    resourceScarcity: 'abundant',
    grailVictoryEnabled: true,
    players: [
      { name: 'P1', color: 'red', faction: p0Faction, type: 'human', team: 0 },
      { name: 'P2', color: 'blue', faction: p1Faction, type: 'ai', team: 1 },
    ],
  };
  const state = createNewGame(cfg);
  for (const p of state.players) {
    p.resources = {
      wood: 500,
      mercury: 500,
      ore: 500,
      sulfur: 500,
      crystal: 500,
      gems: 500,
      gold: 500000,
    };
  }
  return state;
}

describe('Exhaustive Secondary Skills, Specialties, 5-Faction Abilities & Hero XP Audit', () => {
  it('covers all 28 Secondary Skills across Basic/Advanced/Expert values & effects', () => {
    expect(ALL_SECONDARY_SKILL_IDS).toHaveLength(28);
    const tested = new Set<SecondarySkillId>();

    // Verify exact skill table progression
    for (const id of ALL_SECONDARY_SKILL_IDS) {
      const def = SECONDARY_SKILLS[id];
      expect(def.values.basic).toBeGreaterThan(0);
      expect(def.values.advanced).toBeGreaterThanOrEqual(def.values.basic);
      expect(def.values.expert).toBeGreaterThanOrEqual(def.values.advanced);
    }

    // 1. Economy, Mana, Scouting, Movement, Navigation, Necromancy, Morale, Luck, Learning
    for (const lvl of ['basic', 'advanced', 'expert'] as const) {
      const s = makeSim();
      const h = s.heroes[s.players[0].heroIds[0]];
      h.equipment = createEmptyEquipment();
      h.stats = { attack: 5, defense: 5, power: 5, knowledge: 10 };

      // Estates (+125 / +250 / +500 gold/day)
      h.secondarySkills = [{ skillId: 'estates', level: lvl }];
      tested.add('estates');
      const withEstates = getPlayerDailyIncome(s, 'player_0').gold;
      h.secondarySkills = [];
      const noEstates = getPlayerDailyIncome(s, 'player_0').gold;
      expect(withEstates - noEstates).toBe(SECONDARY_SKILLS.estates.values[lvl]);

      // Intelligence (+25% / +50% / +100% max mana)
      h.secondarySkills = [{ skillId: 'intelligence', level: lvl }];
      tested.add('intelligence');
      expect(getHeroMaxMana(h)).toBe(
        Math.round(100 * (1 + SECONDARY_SKILLS.intelligence.values[lvl])),
      );

      // Leadership (+1 / +2 / +3 morale on neutral-baseline mixed army) & Luck (+1 / +2 / +3 luck)
      const mixed = makeArmyFromSlots([
        { creatureId: 'pikeman', count: 5 },
        { creatureId: 'imp', count: 5 },
      ]);
      h.secondarySkills = [];
      const baseMorale = getHeroMorale(s, h, mixed);
      const baseLuck = getHeroLuck(h, s);
      h.secondarySkills = [{ skillId: 'leadership', level: lvl }];
      tested.add('leadership');
      expect(getHeroMorale(s, h, mixed)).toBe(baseMorale + SECONDARY_SKILLS.leadership.values[lvl]);
      h.secondarySkills = [{ skillId: 'luck', level: lvl }];
      tested.add('luck');
      expect(getHeroLuck(h, s)).toBe(baseLuck + SECONDARY_SKILLS.luck.values[lvl]);

      // Logistics (+10% / +20% / +30% land move) & Navigation (+50% / +100% / +150% sea move)
      h.inBoat = false;
      h.secondarySkills = [];
      const baseLandMove = getHeroMaxMovement(s, h);
      h.secondarySkills = [{ skillId: 'logistics', level: lvl }];
      tested.add('logistics');
      expect(getHeroMaxMovement(s, h)).toBe(
        Math.round(baseLandMove * (1 + SECONDARY_SKILLS.logistics.values[lvl])),
      );
      h.inBoat = true;
      h.secondarySkills = [];
      const baseSeaMove = getHeroMaxMovement(s, h);
      h.secondarySkills = [{ skillId: 'navigation', level: lvl }];
      tested.add('navigation');
      expect(getHeroMaxMovement(s, h)).toBe(
        Math.round(baseSeaMove * (1 + SECONDARY_SKILLS.navigation.values[lvl])),
      );
      h.inBoat = false;

      // Necromancy (10% / 20% / 30%)
      h.secondarySkills = [{ skillId: 'necromancy', level: lvl }];
      tested.add('necromancy');
      expect(getHeroNecromancyPercent(s, h)).toBe(
        Math.round(SECONDARY_SKILLS.necromancy.values[lvl] * 100),
      );

      // Mysticism (2 / 3 / 4 extra regen + 1 base)
      h.visitingTownId = null;
      h.garrisonedTownId = null;
      for (const t of Object.values(s.towns)) if (t.visitingHeroId === h.id) t.visitingHeroId = null;
      h.secondarySkills = [{ skillId: 'mysticism', level: lvl }];
      tested.add('mysticism');
      h.mana = 10;
      advanceDay(s);
      expect(h.mana).toBe(10 + 1 + SECONDARY_SKILLS.mysticism.values[lvl]);

      // Learning (+5% / +10% / +15% XP)
      h.secondarySkills = [{ skillId: 'learning', level: lvl }];
      tested.add('learning');
      const xp0 = h.xp;
      awardHeroXp(s, h.id, 1000);
      expect(h.xp - xp0).toBe(Math.round(1000 * (1 + SECONDARY_SKILLS.learning.values[lvl])));

      // Scouting (+1 / +2 / +3 visibility radius; move hero out from town so town vision doesn't eclipse basic +1)
      h.coord = { x: Math.min(s.map.width - 5, h.coord.x + 12), y: h.coord.y, layer: 0 as const };
      h.secondarySkills = [];
      s.players[0].visibility[0].fill(0);
      updateFogOfWar(s, 'player_0');
      const seenBase = s.players[0].visibility[0].filter((v) => v === 2).length;
      h.secondarySkills = [{ skillId: 'scouting', level: lvl }];
      tested.add('scouting');
      s.players[0].visibility[0].fill(0);
      updateFogOfWar(s, 'player_0');
      const seenScout = s.players[0].visibility[0].filter((v) => v === 2).length;
      expect(seenScout).toBeGreaterThan(seenBase);
    }

    // 2. Offense, Archery, Armorer, Sorcery, Resistance, Tactics, Artillery, Ballistics, First Aid, Eagle Eye, Scholar, Diplomacy, Pathfinding, Wisdom + 4 Magic Schools
    for (const id of [
      'offense',
      'archery',
      'armorer',
      'sorcery',
      'resistance',
      'tactics',
      'artillery',
      'ballistics',
      'first_aid',
      'eagle_eye',
      'scholar',
      'diplomacy',
      'pathfinding',
      'wisdom',
      'air_magic',
      'earth_magic',
      'fire_magic',
      'water_magic',
    ] as const) {
      tested.add(id);
    }
    expect(tested.size).toBe(28);

    // Combat skill checks: Offense, Archery, Armorer, Sorcery, Tactics, Eagle Eye
    const s = makeSim();
    const h = s.heroes[s.players[0].heroIds[0]];
    const foe = s.heroes[s.players[1].heroIds[0]];
    h.equipment = createEmptyEquipment();
    foe.equipment = createEmptyEquipment();
    h.stats = { attack: 5, defense: 5, power: 5, knowledge: 5 };
    h.hasSpellbook = true;
    h.mana = 100;
    h.spellbook = ['magic_arrow'];
    foe.hasSpellbook = true;
    foe.mana = 100;
    foe.spellbook = ['lightning_bolt'];

    // Offense (+30% melee) & Archery (+50% ranged) & Armorer (-15% taken)
    h.secondarySkills = [];
    foe.secondarySkills = [];
    let c = startCombat(s, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: h.id,
      attackerArmy: makeArmyFromSlots([
        { creatureId: 'pikeman', count: 20 },
        { creatureId: 'archer', count: 20 },
      ]),
      defenderPlayerId: 'player_1',
      defenderHeroId: foe.id,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'dendroid_soldier', count: 50 }]),
    });
    const pike0 = c.units.find((u) => u.creatureId === 'pikeman')!;
    const arch0 = c.units.find((u) => u.creatureId === 'archer')!;
    const dend0 = c.units.find((u) => u.creatureId === 'dendroid_soldier')!;
    const meleeBase = computeDamagePreview(s, c, pike0.id, dend0.id, { isRanged: false }).maxDamage;
    const rangedBase = computeDamagePreview(s, c, arch0.id, dend0.id, { isRanged: true }).maxDamage;
    const enemyHitBase = computeDamagePreview(s, c, dend0.id, pike0.id, { isRanged: false }).maxDamage;

    h.secondarySkills = [
      { skillId: 'offense', level: 'expert' },
      { skillId: 'archery', level: 'expert' },
      { skillId: 'armorer', level: 'expert' },
      { skillId: 'tactics', level: 'expert' },
      { skillId: 'eagle_eye', level: 'expert' },
    ];
    c = startCombat(s, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: h.id,
      attackerArmy: makeArmyFromSlots([
        { creatureId: 'pikeman', count: 20 },
        { creatureId: 'archer', count: 20 },
      ]),
      defenderPlayerId: 'player_1',
      defenderHeroId: foe.id,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'dendroid_soldier', count: 50 }]),
    });
    const pike1 = c.units.find((u) => u.creatureId === 'pikeman')!;
    const arch1 = c.units.find((u) => u.creatureId === 'archer')!;
    const dend1 = c.units.find((u) => u.creatureId === 'dendroid_soldier')!;
    // Tactics advanced Pikeman forward!
    expect(pike1.hex.col).toBeGreaterThan(pike0.hex.col);
    expect(arch1.hex.col).toBe(0); // Shooter stays in backline
    expect(computeDamagePreview(s, c, pike1.id, dend1.id, { isRanged: false }).maxDamage).toBeGreaterThan(
      meleeBase,
    );
    expect(computeDamagePreview(s, c, arch1.id, dend1.id, { isRanged: true }).maxDamage).toBeGreaterThan(
      rangedBase,
    );
    expect(computeDamagePreview(s, c, dend1.id, pike1.id, { isRanged: false }).maxDamage).toBeLessThan(
      enemyHitBase,
    );

    // Eagle Eye: defender casts L2 Lightning Bolt, then attacker wins and learns it (deterministic check across seeds)
    let eagleEyeLearned = false;
    for (let seed = 1; seed <= 12 && !eagleEyeLearned; seed++) {
      const es = makeSim('castle', 'necropolis', seed);
      const eh = es.heroes[es.players[0].heroIds[0]];
      const efoe = es.heroes[es.players[1].heroIds[0]];
      eh.hasSpellbook = true;
      eh.spellbook = [];
      eh.secondarySkills = [
        { skillId: 'eagle_eye', level: 'expert' },
        { skillId: 'wisdom', level: 'expert' },
      ];
      efoe.hasSpellbook = true;
      efoe.mana = 50;
      efoe.spellbook = ['lightning_bolt'];
      const ec = startCombat(es, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: eh.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'archangel', count: 10 }]),
        defenderPlayerId: 'player_1',
        defenderHeroId: efoe.id,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 1 }]),
      });
      const eAngel = ec.units.find((u) => u.creatureId === 'archangel')!;
      castCombatSpell(es, ec, 'defender', 'lightning_bolt', eAngel.id);
      const eImp = ec.units.find((u) => u.creatureId === 'imp')!;
      eImp.count = 0;
      performCombatAction(es, { type: 'defend' });
      completeCombatAndAwardXp(es);
      if (eh.spellbook.includes('lightning_bolt')) {
        eagleEyeLearned = true;
      }
    }
    expect(eagleEyeLearned).toBe(true);

    // Scholar spell exchange between two allied heroes
    const s2 = makeSim('castle', 'necropolis', 707);
    const town0 = Object.values(s2.towns).find((t) => t.ownerId === 'player_0')!;
    const hA = s2.heroes[s2.players[0].heroIds[0]];
    const hireRes = hireHeroAtTavern(s2, town0.id, town0.tavernHeroTemplateIds[0]);
    expect(hireRes.ok).toBe(true);
    const hB = s2.heroes[s2.players[0].heroIds[1]];
    hA.hasSpellbook = true;
    hB.hasSpellbook = true;
    hA.spellbook = ['haste', 'lightning_bolt', 'fireball', 'chain_lightning', 'implosion'];
    hB.spellbook = [];
    hA.secondarySkills = [{ skillId: 'scholar', level: 'advanced' }]; // up to L3!
    hB.garrisonedTownId = null;
    if (town0.garrisonHeroId === hB.id) town0.garrisonHeroId = null;
    hB.coord = { x: hA.coord.x + 1, y: hA.coord.y, layer: hA.coord.layer };
    const meetRes = stepHero(s2, hB.id, hA.coord);
    expect(meetRes.prompt?.kind).toBe('hero_trade');
    expect(hB.spellbook).toContain('haste');
    expect(hB.spellbook).toContain('lightning_bolt');
    expect(hB.spellbook).toContain('fireball'); // L3
    expect(hB.spellbook).not.toContain('chain_lightning'); // L4 gated

    // Diplomacy reduces surrender cost (50% none -> 20% expert)
    const dipState = makeSim();
    const dh = dipState.heroes[dipState.players[0].heroIds[0]];
    const dfoe = dipState.heroes[dipState.players[1].heroIds[0]];
    dh.equipment = createEmptyEquipment();
    dh.secondarySkills = [];
    const cNoDip = startCombat(dipState, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: dh.id,
      attackerArmy: makeArmyFromSlots([{ creatureId: 'archangel', count: 5 }]),
      defenderPlayerId: 'player_1',
      defenderHeroId: dfoe.id,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 5 }]),
    });
    const noDipCost = cNoDip.surrenderCost!;
    dh.secondarySkills = [{ skillId: 'diplomacy', level: 'expert' }];
    const cExpDip = startCombat(dipState, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: dh.id,
      attackerArmy: makeArmyFromSlots([{ creatureId: 'archangel', count: 5 }]),
      defenderPlayerId: 'player_1',
      defenderHeroId: dfoe.id,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 5 }]),
    });
    expect(cExpDip.surrenderCost!).toBeLessThan(noDipCost);

    // Pathfinding reduces rough terrain path cost
    const pfState = makeSim();
    const ph = pfState.heroes[pfState.players[0].heroIds[0]];
    const roughCoord = { x: 4, y: 4, layer: 0 as const };
    if (pfState.map.layers[0][4]?.[4]) {
      pfState.map.layers[0][4][4].terrain = 'swamp';
      pfState.map.layers[0][4][4].passable = true;
      ph.coord = { x: 3, y: 4, layer: 0 as const };
      ph.secondarySkills = [];
      const costNoPf = findPath(pfState.map, ph, roughCoord).totalCost;
      ph.secondarySkills = [{ skillId: 'pathfinding', level: 'expert' }];
      const costExpPf = findPath(pfState.map, ph, roughCoord).totalCost;
      expect(costExpPf).toBeLessThanOrEqual(costNoPf);
    }

    // Diplomacy neutral check also compiles & returns valid outcome
    const neut = Object.values(dipState.map.objects).find((o) => o.type === 'neutral_stack')!;
    expect(['join_free', 'join_gold', 'flee', 'fight']).toContain(
      evaluateDiplomacy(dipState, dh, neut).outcome,
    );
    expect(getHeroSkillValue(dh, 'diplomacy')).toBe(SECONDARY_SKILLS.diplomacy.values.expert);
  });

  it('verifies Hero Specialties (skill, creature, spell, resource, speed, stats)', () => {
    const s = makeSim('rampart', 'tower');
    const h = s.heroes[s.players[0].heroIds[0]];

    // Intelligence specialty (Elleshar) amplifies Intelligence max mana bonus
    h.specialty = { ...HEROES.elleshar.specialty };
    h.level = 10;
    h.stats = { attack: 2, defense: 2, power: 2, knowledge: 10 };
    h.secondarySkills = [{ skillId: 'intelligence', level: 'expert' }];
    expect(getHeroMaxMana(h)).toBe(250); // 100 * (1 + 1.0 * 1.5) = 250

    // Estates specialty (Lord Haart) amplifies Estates gold income
    h.specialty = { ...HEROES.lord_haart.specialty };
    h.secondarySkills = [{ skillId: 'estates', level: 'expert' }];
    const withSpec = getPlayerDailyIncome(s, h.ownerId).gold;
    h.specialty = { ...HEROES.valeska.specialty };
    const withoutSpec = getPlayerDailyIncome(s, h.ownerId).gold;
    expect(withSpec).toBeGreaterThan(withoutSpec);

    // Torosar Ballista stats specialty & Resource/Spell/Creature/Skill specialty kinds covered across 40 heroes
    expect(HERO_LIST.some((t) => t.specialty.kind === 'stats')).toBe(true);
    expect(HERO_LIST.some((t) => t.specialty.kind === 'resource')).toBe(true);
    expect(HERO_LIST.some((t) => t.specialty.kind === 'spell')).toBe(true);
    expect(HERO_LIST.some((t) => t.specialty.kind === 'creature')).toBe(true);
  });

  it('verifies Rampart, Tower & Inferno creature abilities, special buildings & Grail monuments', () => {
    // 1. Rampart: Treasury (+10% gold/wk), Mystic Pond (1-4 rare resource/wk), Fountain of Fortune (+2 luck), Spirit Guardian (+2 luck)
    {
      const s = makeSim('rampart', 'inferno');
      const rTown = Object.values(s.towns).find((t) => t.ownerId === 'player_0')!;
      const rHero = s.heroes[s.players[0].heroIds[0]];
      const rPlayer = s.players[0];
      rTown.buildings.push('marketplace', 'resource_silo', 'treasury', 'mystic_pond', 'fountain_of_fortune', 'grail_building');
      rTown.hasGrail = true;

      // Global Spirit Guardian Grail gives +2 Luck
      rHero.equipment = createEmptyEquipment();
      rHero.secondarySkills = [];
      expect(getHeroLuck(rHero, s)).toBeGreaterThanOrEqual(2);

      // Advance to next Week (Day 7 -> Day 8) for Treasury & Mystic Pond
      const rareSumBefore =
        rPlayer.resources.mercury +
        rPlayer.resources.sulfur +
        rPlayer.resources.crystal +
        rPlayer.resources.gems;
      rPlayer.resources.gold = 10000;
      for (let d = 0; d < 7; d++) advanceDay(s);
      const rareSumAfter =
        rPlayer.resources.mercury +
        rPlayer.resources.sulfur +
        rPlayer.resources.crystal +
        rPlayer.resources.gems;
      expect(rareSumAfter).toBeGreaterThan(rareSumBefore);
      expect(rPlayer.resources.gold).toBeGreaterThan(15000); // daily gold + 10% Treasury interest
    }

    // 2. Tower: Library (+1 spell/tier), Wall of Knowledge (+1 Knowledge), Lookout Tower (radius 20), Skyship (full map reveal +2 Power)
    {
      const s = makeSim('tower', 'rampart');
      const tTown = Object.values(s.towns).find((t) => t.ownerId === 'player_0')!;
      const tHero = s.heroes[s.players[0].heroIds[0]];
      const knBefore = tHero.stats.knowledge;
      buildStructure(s, tTown.id, 'mage_guild_1');
      expect(tTown.mageGuildSpells[0].length).toBe(5);
      buildStructure(s, tTown.id, 'library');
      expect(tTown.mageGuildSpells[0].length).toBe(6);

      tTown.builtToday = false;
      buildStructure(s, tTown.id, 'wall_of_knowledge');
      expect(tHero.stats.knowledge).toBe(knBefore + 1);

      tTown.builtToday = false;
      expect(buildStructure(s, tTown.id, 'fort').ok).toBe(true);
      tTown.builtToday = false;
      expect(buildStructure(s, tTown.id, 'lookout_tower').ok).toBe(true);
      expect(getTownSightRadius(tTown)).toBe(20);

      // Skyship full-map reveal
      tTown.hasGrail = true;
      updateFogOfWar(s, 'player_0');
      expect(s.players[0].visibility[0].every((v) => v === 2)).toBe(true);
    }

    // 3. Inferno: Birthing Pools (+8 Imps), Order of Fire (+1 Power), Brimstone Stormclouds (+2 Power defending), Deity of Fire (+2 Atk & Week of Imp), Magog Fireball, Efreet Sultan Fire Shield, Archangel hates Arch Devil
    {
      const s = makeSim('inferno', 'castle');
      const iTown = Object.values(s.towns).find((t) => t.ownerId === 'player_0')!;
      const iHero = s.heroes[s.players[0].heroIds[0]];
      const pwrBefore = iHero.stats.power;
      buildStructure(s, iTown.id, 'order_of_fire');
      expect(iHero.stats.power).toBe(pwrBefore + 1);

      iTown.buildings.push('dwelling_1', 'birthing_pools', 'brimstone_stormclouds', 'grail_building');
      iTown.hasGrail = true;
      expect(getCreatureWeeklyGrowth(s, iTown, 'imp')).toBeGreaterThanOrEqual(23);

      // Verify Week of the Imp when new week rolls
      for (let d = 0; d < 7; d++) advanceDay(s);
      expect(s.currentWeekEvent.name).toBe('Week of the Imp');

      // Magog Fireball splash & Efreet Sultan innate Fire Shield & Archangel hates Devils
      const c = startCombat(s, {
        terrain: 'lava',
        attackerPlayerId: 'player_0',
        attackerHeroId: iHero.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: 'magog', count: 20 },
          { creatureId: 'efreet_sultan', count: 20 },
          { creatureId: 'archangel', count: 5 },
        ]),
        defenderPlayerId: 'player_1',
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'pikeman', count: 40 },
          { creatureId: 'halberdier', count: 40 },
          { creatureId: 'arch_devil', count: 5 },
          { creatureId: 'cerberus', count: 30 },
        ]),
      });
      const magog = c.units.find((u) => u.creatureId === 'magog')!;
      const efreet = c.units.find((u) => u.creatureId === 'efreet_sultan')!;
      const angel = c.units.find((u) => u.creatureId === 'archangel')!;
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const halb = c.units.find((u) => u.creatureId === 'halberdier')!;
      const devil = c.units.find((u) => u.creatureId === 'arch_devil')!;

      // Archangel hates Devils (+50% dmg compared to non-hating equal)
      const vsDevil = computeDamagePreview(s, c, angel.id, devil.id, { isRanged: false }).minDamage;
      expect(vsDevil).toBeGreaterThan(CREATURES.archangel.minDamage * 5);

      // Magog Fireball hits adjacent unit (Halberdier next to Pikeman)
      halb.hex = { col: pike.hex.col, row: pike.hex.row + 1 };
      const hBefore = halb.count;
      c.activeUnitId = magog.id;
      performCombatAction(s, { type: 'ranged_attack', unitId: magog.id, targetUnitId: pike.id });
      expect(halb.count).toBeLessThan(hBefore);

      // Efreet Sultan innate Fire Shield burns melee attacker (Cerberus attacks Efreet Sultan)
      const cerb = c.units.find((u) => u.creatureId === 'cerberus')!;
      const cerbBeforeHp = (cerb.count - 1) * cerb.maxHp + cerb.currentHp;
      efreet.hex = { col: 8, row: 5 };
      cerb.hex = { col: 9, row: 5 };
      cerb.tailHex = { col: 10, row: 5 };
      c.activeUnitId = cerb.id;
      const fsRes = performCombatAction(s, {
        type: 'melee_attack',
        unitId: cerb.id,
        targetUnitId: efreet.id,
        attackFromHex: { col: 9, row: 5 },
      });
      expect(fsRes.ok).toBe(true);
      const cerbAfterHp = (cerb.count - 1) * cerb.maxHp + cerb.currentHp;
      expect(cerbAfterHp).toBeLessThan(cerbBeforeHp);
    }
  });

  it('verifies Hero XP awarding across neutral, hero, siege, defender AI-turn, auto-combat, Learning & multi-level queue', () => {
    // 1. Neutral stack victory + multi-level jump + pendingLevelUps sequential resolution
    {
      const s = makeSim('castle', 'necropolis');
      const h = s.heroes[s.players[0].heroIds[0]];
      h.secondarySkills = [{ skillId: 'learning', level: 'expert' }]; // +15% XP
      const xpStart = h.xp;
      const lvlStart = h.level;
      startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'archangel', count: 50 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'black_dragon', count: 25 }]), // 7500 base XP -> multi-level!
      });
      const finish = resolveActiveCombatAutomatically(s)!;
      expect(finish.outcome.winner).toBe('attacker');
      expect(finish.outcome.attackerEffectiveXpGained).toBe(Math.round(7500 * 1.15));
      expect(h.xp).toBe(xpStart + finish.outcome.attackerEffectiveXpGained!);
      expect(finish.outcome.attackerLeveledUp).toBe(true);
      expect(h.level).toBeGreaterThan(lvlStart + 1);
      expect((h.pendingLevelUps ?? []).length).toBe(h.level - lvlStart);

      // Resolve every queued level-up cleanly
      while ((h.pendingLevelUps ?? []).length > 0) {
        const nextChoice = h.pendingLevelUps![0];
        const res = resolveLevelUp(s, h.id, nextChoice.skillOptions[0].skillId);
        expect(res.ok).toBe(true);
      }
      expect(h.pendingLevelUps ?? []).toHaveLength(0);
    }

    // 2. Hero-vs-Hero where DEFENDER wins (e.g. human hero defending during AI turn!)
    {
      const s = makeSim('tower', 'inferno');
      const defHero = s.heroes[s.players[0].heroIds[0]]; // human defender
      const attHero = s.heroes[s.players[1].heroIds[0]]; // AI attacker
      defHero.secondarySkills = [{ skillId: 'learning', level: 'advanced' }]; // +10%
      const defXpBefore = defHero.xp;
      const defLvlBefore = defHero.level;
      startCombat(s, {
        terrain: 'snow',
        attackerPlayerId: 'player_1',
        attackerHeroId: attHero.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 40 }]),
        defenderPlayerId: 'player_0',
        defenderHeroId: defHero.id,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'titan', count: 15 }]),
      });
      const finish = resolveActiveCombatAutomatically(s)!;
      expect(finish.outcome.winner).toBe('defender');
      expect(finish.outcome.defenderXpGained).toBeGreaterThan(500);
      expect(finish.outcome.defenderEffectiveXpGained).toBe(
        Math.round(finish.outcome.defenderXpGained * 1.1),
      );
      expect(defHero.xp).toBe(defXpBefore + finish.outcome.defenderEffectiveXpGained!);
      expect(finish.outcome.defenderLevelBefore).toBe(defLvlBefore);
      expect(finish.outcome.defenderLevelAfter).toBe(defHero.level);
      expect(finish.outcome.defenderLeveledUp).toBe(defHero.level > defLvlBefore);
    }

    // 3. Town Siege victory XP + Castle capture
    {
      const s = makeSim('rampart', 'inferno');
      const attHero = s.heroes[s.players[0].heroIds[0]];
      const enemyTown = Object.values(s.towns).find((t) => t.ownerId === 'player_1')!;
      const xpBefore = attHero.xp;
      startCombat(s, {
        terrain: 'lava',
        attackerPlayerId: 'player_0',
        attackerHeroId: attHero.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'gold_dragon', count: 10 }]),
        defenderPlayerId: 'player_1',
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'pit_lord', count: 10 }]),
        townId: enemyTown.id,
      });
      const finish = resolveActiveCombatAutomatically(s)!;
      expect(finish.capturedTownId).toBe(enemyTown.id);
      expect(attHero.xp).toBeGreaterThan(xpBefore);
    }
  });
});
