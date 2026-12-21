import { describe, expect, it } from 'vitest';
import type {
  GameState,
  NewGameConfig,
  SkillLevel,
  SpellId,
  SpellSchool,
} from '../core';
import { SPELL_SCHOOL_META } from '../core';
import { SPELLS, SPELL_LIST } from '../data';
import {
  buildStructure,
  castAdventureSpell,
  castCombatSpell,
  computeDamagePreview,
  createNewGame,
  getHexNeighbors,
  getReachableHexes,
  getValidCombatSpellTargets,
  makeArmyFromSlots,
  performCombatAction,
  startCombat,
} from '../engine';

function makeTestGame(seed = 4242): GameState {
  const cfg: NewGameConfig = {
    mapTemplate: 'starter_balanced',
    mapSize: 'small',
    hasUnderground: true,
    seed,
    difficulty: 'intermediate',
    resourceScarcity: 'abundant',
    grailVictoryEnabled: true,
    players: [
      { name: 'Spell Tester', color: 'red', faction: 'tower', type: 'human', team: 0 },
      { name: 'Rival Tester', color: 'blue', faction: 'inferno', type: 'ai', team: 1 },
    ],
  };
  const state = createNewGame(cfg);
  const hero = state.heroes[state.players[0].heroIds[0]];
  hero.hasSpellbook = true;
  hero.stats = { attack: 5, defense: 5, power: 4, knowledge: 10 };
  hero.maxMana = 200;
  hero.mana = 200;
  hero.maxMovement = 3000;
  hero.movement = 3000;
  hero.secondarySkills = [];
  hero.spellbook = SPELL_LIST.map((s) => s.id);
  return state;
}

function setHeroMastery(state: GameState, heroId: string, school: SpellSchool, mastery: 'none' | SkillLevel) {
  const hero = state.heroes[heroId];
  const skillId = SPELL_SCHOOL_META[school].skillId;
  hero.secondarySkills = hero.secondarySkills.filter((s) => s.skillId !== skillId);
  if (mastery !== 'none') {
    hero.secondarySkills.push({ skillId, level: mastery });
  }
}

describe('Exhaustive Spells Audit — All 58 Spells vs Descriptions & Masteries', () => {
  it('covers all 58 spells with complete mastery scaling & mana reduction parity', () => {
    expect(SPELL_LIST).toHaveLength(58);
    const schools: Record<SpellSchool, number> = { air: 0, earth: 0, fire: 0, water: 0 };
    for (const s of SPELL_LIST) {
      schools[s.school] += 1;
      expect(s.description.length).toBeGreaterThan(8);
      for (const m of ['none', 'basic', 'advanced', 'expert'] as const) {
        expect(s.scaling[m].manaCost).toBeGreaterThan(0);
        expect(s.scaling[m].description.length).toBeGreaterThan(5);
      }
      expect(s.scaling.basic.manaCost).toBeLessThanOrEqual(s.scaling.none.manaCost);
      expect(s.scaling.expert.manaCost).toBeLessThanOrEqual(s.scaling.basic.manaCost);
    }
    expect(schools).toEqual({ air: 14, earth: 16, fire: 13, water: 15 });
  });

  it('validates all Air Magic combat spells across Basic/Advanced/Expert (haste, magic_arrow, disrupting_ray, fortune, lightning_bolt, precision, air_shield, destroy_undead, chain_lightning, counterstrike)', () => {
    const masteries = ['none', 'basic', 'advanced', 'expert'] as const;

    // 1. Haste (+3 / +3 / +5 / +5 mass)
    for (const m of masteries) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'air', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: 'pikeman', count: 10 },
          { creatureId: 'archer', count: 10 },
        ]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 10 }]),
      });
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const arch = c.units.find((u) => u.creatureId === 'archer')!;
      const manaBefore = h.mana;
      const res = castCombatSpell(s, c, 'attacker', 'haste', pike.id);
      expect(res.ok).toBe(true);
      expect(manaBefore - h.mana).toBe(SPELLS.haste.scaling[m].manaCost);
      const expectedGain = m === 'advanced' || m === 'expert' ? 5 : 3;
      expect(getReachableHexes(s, c, pike.id).length).toBeGreaterThan(0);
      expect(pike.statusEffects.find((e) => e.type === 'haste')?.power).toBe(
        SPELLS.haste.scaling[m].baseValue,
      );
      expect(expectedGain).toBe(SPELLS.haste.scaling[m].baseValue);
      expect(arch.statusEffects.some((e) => e.type === 'haste')).toBe(m === 'expert');
    }

    // 2. Magic Arrow (10/10/20/30 + 10*Power) & Lightning Bolt (10/10/20/50 + 25*Power)
    for (const spellId of ['magic_arrow', 'lightning_bolt'] as const) {
      for (const m of masteries) {
        const s = makeTestGame();
        const h = s.heroes[s.players[0].heroIds[0]];
        setHeroMastery(s, h.id, 'air', m);
        const c = startCombat(s, {
          terrain: 'grass',
          attackerPlayerId: 'player_0',
          attackerHeroId: h.id,
          attackerArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 5 }]),
          defenderPlayerId: null,
          defenderHeroId: null,
          defenderArmy: makeArmyFromSlots([{ creatureId: 'dendroid_soldier', count: 100 }]),
        });
        const defUnit = c.units.find((u) => u.side === 'defender')!;
        const hpBefore = (defUnit.count - 1) * defUnit.maxHp + defUnit.currentHp;
        const res = castCombatSpell(s, c, 'attacker', spellId, defUnit.id);
        expect(res.ok).toBe(true);
        const hpAfter = (defUnit.count - 1) * defUnit.maxHp + defUnit.currentHp;
        const scale = SPELLS[spellId].scaling[m];
        expect(hpBefore - hpAfter).toBe(scale.baseValue + h.stats.power * scale.powerMultiplier);
      }
    }

    // 3. Disrupting Ray (-3 / -3 / -4 / -5 cumulative Defense)
    for (const m of masteries) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'air', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'titan', count: 5 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'dendroid_soldier', count: 50 }]),
      });
      const defUnit = c.units.find((u) => u.side === 'defender')!;
      const titan = c.units.find((u) => u.side === 'attacker')!;
      const before = computeDamagePreview(s, c, titan.id, defUnit.id).minDamage;
      castCombatSpell(s, c, 'attacker', 'disrupting_ray', defUnit.id);
      const expectedPen = m === 'expert' ? 5 : m === 'advanced' ? 4 : 3;
      expect(defUnit.statusEffects.find((e) => e.type === 'disrupting_ray')?.power).toBe(expectedPen);
      expect(computeDamagePreview(s, c, titan.id, defUnit.id).minDamage).toBeGreaterThan(before);
    }

    // 4. Fortune (+1 / +1 / +2 / +2 mass)
    for (const m of masteries) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'air', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: 'pikeman', count: 5 },
          { creatureId: 'archer', count: 5 },
        ]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 5 }]),
      });
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const arch = c.units.find((u) => u.creatureId === 'archer')!;
      castCombatSpell(s, c, 'attacker', 'fortune', pike.id);
      expect(pike.statusEffects.find((e) => e.type === 'fortune')?.power).toBe(
        SPELLS.fortune.scaling[m].baseValue,
      );
      expect(arch.statusEffects.some((e) => e.type === 'fortune')).toBe(m === 'expert');
    }

    // 5. Precision (+3 / +3 / +6 / +6 mass ranged attack) & Air Shield (-25% / -25% / -50% / -50% mass ranged dmg)
    for (const m of masteries) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'air', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: 'archer', count: 20 },
          { creatureId: 'pikeman', count: 20 },
        ]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'wood_elf', count: 20 }]),
      });
      const arch = c.units.find((u) => u.creatureId === 'archer')!;
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const elf = c.units.find((u) => u.creatureId === 'wood_elf')!;
      const baseShot = computeDamagePreview(s, c, arch.id, elf.id, { isRanged: true }).maxDamage;
      castCombatSpell(s, c, 'attacker', 'precision', arch.id);
      const buffShot = computeDamagePreview(s, c, arch.id, elf.id, { isRanged: true }).maxDamage;
      expect(buffShot).toBeGreaterThan(baseShot);
      expect(pike.statusEffects.some((e) => e.type === 'precision')).toBe(m === 'expert');

      // Now test Air Shield reduction on elf -> archer shot
      c.attackerCastThisRound = false;
      const beforeShield = computeDamagePreview(s, c, elf.id, arch.id, { isRanged: true }).maxDamage;
      castCombatSpell(s, c, 'attacker', 'air_shield', arch.id);
      const afterShield = computeDamagePreview(s, c, elf.id, arch.id, { isRanged: true }).maxDamage;
      const mult = m === 'advanced' || m === 'expert' ? 0.5 : 0.75;
      expect(afterShield).toBeLessThanOrEqual(Math.ceil(beforeShield * mult));
      expect(pike.statusEffects.some((e) => e.type === 'air_shield')).toBe(m === 'expert');
    }

    // 6. Destroy Undead (damages Undead only: 10/10/20/50 + 10*Power)
    {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'air', 'expert');
      const c = startCombat(s, {
        terrain: 'dirt',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 10 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'walking_dead', count: 50 },
          { creatureId: 'imp', count: 50 },
        ]),
      });
      const zombie = c.units.find((u) => u.creatureId === 'walking_dead')!;
      const imp = c.units.find((u) => u.creatureId === 'imp')!;
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const zBefore = (zombie.count - 1) * zombie.maxHp + zombie.currentHp;
      castCombatSpell(s, c, 'attacker', 'destroy_undead');
      const zAfter = (zombie.count - 1) * zombie.maxHp + zombie.currentHp;
      expect(zBefore - zAfter).toBe(50 + h.stats.power * 10);
      expect(imp.count).toBe(50);
      expect(pike.count).toBe(10);
    }

    // 7. Chain Lightning (4/4/5/5 targets, 25/25/50/100 + 40*Power, halving)
    for (const m of ['basic', 'expert'] as const) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'air', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'stone_golem', count: 50 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'dendroid_soldier', count: 40 },
          { creatureId: 'dendroid_guard', count: 40 },
          { creatureId: 'iron_golem', count: 40 },
          { creatureId: 'naga_queen', count: 40 },
          { creatureId: 'giant', count: 40 },
        ]),
      });
      const targets = c.units.filter((u) => u.side === 'defender');
      const totalBefore = c.units.reduce(
        (sum, u) => sum + (u.count - 1) * u.maxHp + u.currentHp,
        0,
      );
      castCombatSpell(s, c, 'attacker', 'chain_lightning', targets[0].id);
      const totalAfter = c.units.reduce(
        (sum, u) => sum + (u.count - 1) * u.maxHp + u.currentHp,
        0,
      );
      const base = (m === 'expert' ? 100 : 25) + h.stats.power * 40;
      const jumps = m === 'expert' ? 5 : 4;
      let expectedTotal = 0;
      let cur = base;
      for (let i = 0; i < jumps; i++) {
        expectedTotal += Math.round(cur);
        cur = Math.max(1, cur * 0.5);
      }
      expect(totalBefore - totalAfter).toBe(expectedTotal);
    }

    // 8. Counterstrike (+1 / +1 / +2 / +2 mass retaliations immediately and at round start)
    for (const m of ['basic', 'advanced', 'expert'] as const) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'air', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: 'pikeman', count: 10 },
          { creatureId: 'halberdier', count: 10 },
        ]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 10 }]),
      });
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const halb = c.units.find((u) => u.creatureId === 'halberdier')!;
      castCombatSpell(s, c, 'attacker', 'counterstrike', pike.id);
      const expectedExtra = m === 'basic' ? 1 : 2;
      expect(pike.retaliationsRemaining).toBe(1 + expectedExtra);
      expect(halb.retaliationsRemaining).toBe(m === 'expert' ? 1 + expectedExtra : 1);
    }
  });

  it('validates all Earth Magic combat spells across Basic/Advanced/Expert (shield, slow, stone_skin, death_ripple, quicksand, animate_dead, anti_magic, earthquake, force_field, meteor_shower, resurrection, sorrow, implosion)', () => {
    const masteries = ['none', 'basic', 'advanced', 'expert'] as const;

    // 1. Shield (-15% / -30% / -30% mass melee), Stone Skin (+3/+6/+6 mass Def), Slow (-25%/-50%/-50% mass Speed), Sorrow (-1/-2/-2 mass living Morale)
    for (const m of masteries) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'earth', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: 'pikeman', count: 20 },
          { creatureId: 'archer', count: 20 },
        ]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'cavalier', count: 10 },
          { creatureId: 'champion', count: 10 },
        ]),
      });
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const arch = c.units.find((u) => u.creatureId === 'archer')!;
      const cav = c.units.find((u) => u.creatureId === 'cavalier')!;
      const champ = c.units.find((u) => u.creatureId === 'champion')!;

      const baseIncoming = computeDamagePreview(s, c, cav.id, pike.id, { isRanged: false }).maxDamage;
      castCombatSpell(s, c, 'attacker', 'shield', pike.id);
      const shieldedIncoming = computeDamagePreview(s, c, cav.id, pike.id, { isRanged: false }).maxDamage;
      expect(shieldedIncoming).toBeLessThan(baseIncoming);
      expect(arch.statusEffects.some((e) => e.type === 'shield')).toBe(m === 'expert');

      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'stone_skin', pike.id);
      expect(pike.statusEffects.find((e) => e.type === 'stone_skin')?.power).toBe(
        m === 'advanced' || m === 'expert' ? 6 : 3,
      );
      expect(arch.statusEffects.some((e) => e.type === 'stone_skin')).toBe(m === 'expert');

      c.attackerCastThisRound = false;
      const reachBefore = getReachableHexes(s, c, cav.id).length;
      castCombatSpell(s, c, 'attacker', 'slow', cav.id);
      expect(getReachableHexes(s, c, cav.id).length).toBeLessThan(reachBefore);
      expect(champ.statusEffects.some((e) => e.type === 'slow')).toBe(m === 'expert');

      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'sorrow', cav.id);
      expect(cav.statusEffects.find((e) => e.type === 'sorrow')?.power).toBe(
        m === 'advanced' || m === 'expert' ? 2 : 1,
      );
      expect(champ.statusEffects.some((e) => e.type === 'sorrow')).toBe(m === 'expert');
    }

    // 2. Death Ripple (10/20/30 + 5*Power, living only)
    {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'earth', 'expert');
      const c = startCombat(s, {
        terrain: 'dirt',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'skeleton', count: 20 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'dendroid_soldier', count: 20 },
          { creatureId: 'walking_dead', count: 20 },
        ]),
      });
      const skel = c.units.find((u) => u.creatureId === 'skeleton')!;
      const dend = c.units.find((u) => u.creatureId === 'dendroid_soldier')!;
      const zomb = c.units.find((u) => u.creatureId === 'walking_dead')!;
      const dBefore = (dend.count - 1) * dend.maxHp + dend.currentHp;
      castCombatSpell(s, c, 'attacker', 'death_ripple');
      const dAfter = (dend.count - 1) * dend.maxHp + dend.currentHp;
      expect(dBefore - dAfter).toBe(30 + h.stats.power * 5);
      expect(skel.count).toBe(20);
      expect(zomb.count).toBe(20);
    }

    // 3. Quicksand (4 / 4 / 6 / 8 traps) & Force Field (2 / 2 / 3 / 3 hexes)
    for (const m of masteries) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'earth', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 5 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 5 }]),
      });
      c.obstacles = [];
      castCombatSpell(s, c, 'attacker', 'quicksand');
      const expectedTraps = m === 'expert' ? 8 : m === 'advanced' ? 6 : 4;
      expect(c.obstacles.find((o) => o.kind === 'quicksand')?.hexes).toHaveLength(expectedTraps);

      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'force_field', undefined, { col: 7, row: 5 });
      const expectedFf = m === 'advanced' || m === 'expert' ? 3 : 2;
      expect(c.obstacles.find((o) => o.kind === 'force_field')?.hexes).toHaveLength(expectedFf);
    }

    // 4. Anti-Magic (tier <=3 / <=4 / <=5 immunity; Dispel always works)
    for (const m of ['basic', 'advanced', 'expert'] as const) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      const foe = s.heroes[s.players[1].heroIds[0]];
      foe.hasSpellbook = true;
      foe.mana = 100;
      foe.spellbook = ['fireball', 'armageddon', 'implosion', 'dispel'];
      setHeroMastery(s, h.id, 'earth', m);
      setHeroMastery(s, foe.id, 'water', 'expert');
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'titan', count: 10 }]),
        defenderPlayerId: 'player_1',
        defenderHeroId: foe.id,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 10 }]),
      });
      const titan = c.units.find((u) => u.creatureId === 'titan')!;
      castCombatSpell(s, c, 'attacker', 'anti_magic', titan.id);

      // Tier 4 meteor/armageddon or Tier 5 implosion:
      const hpBefore = (titan.count - 1) * titan.maxHp + titan.currentHp;
      const t4Fail = castCombatSpell(s, c, 'defender', 'armageddon'); // armageddon is tier 4
      expect(t4Fail.ok).toBe(true);
      const hpAfter = (titan.count - 1) * titan.maxHp + titan.currentHp;
      if (m === 'basic') {
        expect(hpAfter).toBeLessThan(hpBefore); // L4 hits Basic Anti-Magic
      } else {
        expect(hpAfter).toBe(hpBefore); // L4 blocked by Advanced & Expert Anti-Magic
      }
      c.defenderCastThisRound = false;
      const t5Res = castCombatSpell(s, c, 'defender', 'implosion', titan.id);
      expect(t5Res.ok).toBe(m !== 'expert'); // Expert Anti-Magic blocks L5 too

      // Dispel still targets and removes Anti-Magic
      c.defenderCastThisRound = false;
      const disp = castCombatSpell(s, c, 'defender', 'dispel', titan.id);
      expect(disp.ok).toBe(true);
      expect(titan.statusEffects.some((e) => e.type === 'anti_magic')).toBe(false);
    }

    // 5. Earthquake (2 / 3 / 4 walls, Expert deals 2 dmg per wall)
    for (const m of ['basic', 'advanced', 'expert'] as const) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'earth', m);
      const town = Object.values(s.towns).find((t) => t.ownerId === 'player_1')!;
      s.players[1].resources = { wood: 100, mercury: 100, ore: 100, sulfur: 100, crystal: 100, gems: 100, gold: 50000 };
      buildStructure(s, town.id, 'fort');
      town.builtToday = false;
      buildStructure(s, town.id, 'citadel');
      const c = startCombat(s, {
        terrain: 'lava',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'titan', count: 5 }]),
        defenderPlayerId: 'player_1',
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 5 }]),
        townId: town.id,
      });
      const hits = m === 'expert' ? 4 : m === 'advanced' ? 3 : 2;
      const wallDmg = m === 'expert' ? 2 : 1;
      const intactBefore = Object.values(c.siege!.walls).filter((w) => w.state !== 'destroyed');
      const expectedDmg = intactBefore
        .slice(0, hits)
        .reduce((acc, w) => acc + Math.min(wallDmg, w.hp), 0);
      const beforeHpSum = intactBefore.reduce((acc, w) => acc + w.hp, 0);
      const res = castCombatSpell(s, c, 'attacker', 'earthquake');
      expect(res.ok).toBe(true);
      const afterHpSum = Object.values(c.siege!.walls).reduce((acc, w) => acc + w.hp, 0);
      expect(beforeHpSum - afterHpSum).toBe(expectedDmg);
    }

    // 6. Meteor Shower (25/50/100 + 25*Power, 7-hex AoE) & Implosion (100/200/300 + 75*Power)
    {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'earth', 'advanced');
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'titan', count: 5 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'dendroid_soldier', count: 50 },
          { creatureId: 'stone_golem', count: 50 },
        ]),
      });
      const dend = c.units.find((u) => u.creatureId === 'dendroid_soldier')!;
      const golem = c.units.find((u) => u.creatureId === 'stone_golem')!;
      const dBefore = (dend.count - 1) * dend.maxHp + dend.currentHp;
      castCombatSpell(s, c, 'attacker', 'meteor_shower', dend.id, dend.hex);
      const dAfter = (dend.count - 1) * dend.maxHp + dend.currentHp;
      expect(dBefore - dAfter).toBe(50 + h.stats.power * 25);

      c.attackerCastThisRound = false;
      const gBefore = (golem.count - 1) * golem.maxHp + golem.currentHp;
      castCombatSpell(s, c, 'attacker', 'implosion', golem.id);
      const gAfter = (golem.count - 1) * golem.maxHp + golem.currentHp;
      expect(gBefore - gAfter).toBe(200 + h.stats.power * 75);
    }

    // 7. Animate Dead (undead permanent 30/60/160 + 50*P) & Resurrection (none temp vs basic+ permanent 40/80/160 + 50*P)
    for (const m of ['none', 'basic', 'expert'] as const) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'earth', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 100 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 1 }]),
      });
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      pike.count = 40;
      pike.currentHp = pike.maxHp;
      const res = castCombatSpell(s, c, 'attacker', 'resurrection', pike.id);
      expect(res.ok).toBe(true);
      const raised = pike.count - 40;
      expect(raised).toBeGreaterThan(0);
      // Kill last imp so battle ends and verify temp vs permanent surviving army
      const imp = c.units.find((u) => u.creatureId === 'imp')!;
      imp.count = 0;
      c.attackerCastThisRound = false;
      performCombatAction(s, { type: 'defend' });
      expect(c.phase).toBe('ended');
      const survivingPikes = c.outcome!.attackerSurviving![0].count;
      expect(survivingPikes).toBe(40 + raised);
      // Finish battle through completeCombatAndAwardXp equivalent check via tempResurrectedCount
      expect(pike.tempResurrectedCount ?? 0).toBe(m === 'none' ? raised : 0);
    }
    {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'earth', 'expert');
      const c = startCombat(s, {
        terrain: 'dirt',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'skeleton', count: 100 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 5 }]),
      });
      const skel = c.units.find((u) => u.creatureId === 'skeleton')!;
      skel.count = 20;
      const res = castCombatSpell(s, c, 'attacker', 'animate_dead', skel.id);
      expect(res.ok).toBe(true);
      expect(skel.count).toBeGreaterThan(20);
      expect(skel.tempResurrectedCount ?? 0).toBe(0);
    }
  });

  it('validates all Fire Magic combat spells across Basic/Advanced/Expert (bloodlust, curse, blind, fire_wall, fireball, land_mine, misfortune, armageddon, berserk, fire_shield, frenzy, inferno, slayer)', () => {
    const masteries = ['none', 'basic', 'advanced', 'expert'] as const;

    // 1. Bloodlust (+3/+6/+6 mass), Curse (min / min-1 / mass), Misfortune (-1/-2/-2 mass)
    for (const m of masteries) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'fire', m);
      const c = startCombat(s, {
        terrain: 'lava',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: 'pikeman', count: 10 },
          { creatureId: 'halberdier', count: 10 },
        ]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'cavalier', count: 10 },
          { creatureId: 'swordsman', count: 10 },
        ]),
      });
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const halb = c.units.find((u) => u.creatureId === 'halberdier')!;
      const cav = c.units.find((u) => u.creatureId === 'cavalier')!;
      const swo = c.units.find((u) => u.creatureId === 'swordsman')!;

      castCombatSpell(s, c, 'attacker', 'bloodlust', pike.id);
      expect(pike.statusEffects.find((e) => e.type === 'bloodlust')?.power).toBe(
        m === 'advanced' || m === 'expert' ? 6 : 3,
      );
      expect(halb.statusEffects.some((e) => e.type === 'bloodlust')).toBe(m === 'expert');

      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'curse', cav.id);
      const cursedPreview = computeDamagePreview(s, c, cav.id, pike.id, { isRanged: false });
      expect(cursedPreview.minDamage).toBe(cursedPreview.maxDamage);
      expect(swo.statusEffects.some((e) => e.type === 'curse')).toBe(m === 'expert');

      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'misfortune', cav.id);
      expect(cav.statusEffects.find((e) => e.type === 'misfortune')?.power).toBe(
        m === 'advanced' || m === 'expert' ? 2 : 1,
      );
      expect(swo.statusEffects.some((e) => e.type === 'misfortune')).toBe(m === 'expert');
    }

    // 2. Blind (50% basic / 25% advanced / 0% expert retaliation when woken)
    for (const m of ['basic', 'advanced', 'expert'] as const) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'fire', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'archangel', count: 2 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 500 }]),
      });
      const angel = c.units.find((u) => u.creatureId === 'archangel')!;
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      pike.hex = { col: 2, row: 5 };
      castCombatSpell(s, c, 'attacker', 'blind', pike.id);
      expect(pike.statusEffects.some((e) => e.type === 'blind')).toBe(true);
      const logBefore = c.log.length;
      performCombatAction(s, {
        type: 'melee_attack',
        unitId: angel.id,
        targetUnitId: pike.id,
        attackFromHex: { col: 1, row: 5 },
      });
      const logs = c.log.slice(logBefore).map((l) => l.text).join('\n');
      expect(pike.statusEffects.some((e) => e.type === 'blind')).toBe(false);
      if (m === 'expert') {
        expect(logs).not.toContain('retaliate');
      } else {
        expect(logs).toContain('retaliate');
      }
    }

    // 3. Fire Wall (2/3 hexes), Land Mine (4/6/8 mines), Fireball (15/30/60 + 10*P), Inferno (20/40/80 + 10*P), Armageddon (30/60/120 + 50*P sparing Black Dragon)
    for (const m of masteries) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'fire', m);
      const c = startCombat(s, {
        terrain: 'lava',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'titan', count: 10 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'stone_golem', count: 100 },
          { creatureId: 'black_dragon', count: 5 },
        ]),
      });
      c.obstacles = [];
      castCombatSpell(s, c, 'attacker', 'fire_wall', undefined, { col: 7, row: 5 });
      expect(c.obstacles.find((o) => o.kind === 'fire_wall')?.hexes).toHaveLength(
        m === 'advanced' || m === 'expert' ? 3 : 2,
      );

      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'land_mine');
      expect(c.obstacles.find((o) => o.kind === 'land_mine')?.hexes).toHaveLength(
        m === 'expert' ? 8 : m === 'advanced' ? 6 : 4,
      );

      const golem = c.units.find((u) => u.creatureId === 'stone_golem')!;
      const black = c.units.find((u) => u.creatureId === 'black_dragon')!;
      c.attackerCastThisRound = false;
      const gBefore = (golem.count - 1) * golem.maxHp + golem.currentHp;
      castCombatSpell(s, c, 'attacker', 'armageddon');
      const gAfter = (golem.count - 1) * golem.maxHp + golem.currentHp;
      expect(gBefore - gAfter).toBe(
        SPELLS.armageddon.scaling[m].baseValue + h.stats.power * SPELLS.armageddon.scaling[m].powerMultiplier,
      );
      expect(black.count).toBe(5);
    }
    {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'fire', 'expert');
      const c = startCombat(s, {
        terrain: 'lava',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'titan', count: 10 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'dendroid_soldier', count: 50 }]),
      });
      const dend = c.units.find((u) => u.creatureId === 'dendroid_soldier')!;
      const b1 = (dend.count - 1) * dend.maxHp + dend.currentHp;
      castCombatSpell(s, c, 'attacker', 'fireball', dend.id, dend.hex);
      const a1 = (dend.count - 1) * dend.maxHp + dend.currentHp;
      expect(b1 - a1).toBe(60 + h.stats.power * 10);

      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'inferno', dend.id, dend.hex);
      const a2 = (dend.count - 1) * dend.maxHp + dend.currentHp;
      expect(a1 - a2).toBe(80 + h.stats.power * 10);
    }

    // 4. Berserk (single / 7-hex / 19-hex AoE + attacks nearest stack), Fire Shield (20%/25%/30% reflect), Frenzy (0 Def + 100/150/200% Def->Atk), Slayer (+8 Atk vs T7 basic, T6-7 adv)
    for (const m of ['basic', 'advanced', 'expert'] as const) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'fire', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'cavalier', count: 20 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'pikeman', count: 10 },
          { creatureId: 'archer', count: 10 },
          { creatureId: 'dendroid_soldier', count: 10 },
          { creatureId: 'archangel', count: 10 },
        ]),
      });
      const cavAtt = c.units.find((u) => u.creatureId === 'cavalier')!;
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const arch = c.units.find((u) => u.creatureId === 'archer')!;
      const dend = c.units.find((u) => u.creatureId === 'dendroid_soldier')!;
      const angel = c.units.find((u) => u.creatureId === 'archangel')!;
      arch.hex = getHexNeighbors(pike.hex)[0];

      castCombatSpell(s, c, 'attacker', 'berserk', pike.id, pike.hex);
      expect(pike.statusEffects.some((e) => e.type === 'berserk')).toBe(true);
      expect(arch.statusEffects.some((e) => e.type === 'berserk')).toBe(m !== 'basic');

      // Fire Shield reflection
      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'fire_shield', cavAtt.id);
      expect(cavAtt.statusEffects.find((e) => e.type === 'fire_shield')?.power).toBe(
        m === 'expert' ? 30 : m === 'advanced' ? 25 : 20,
      );

      // Frenzy boosts melee damage via Atk = Def * (100/150/200%)
      const baseDmg = computeDamagePreview(s, c, cavAtt.id, dend.id, { isRanged: false }).maxDamage;
      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'frenzy', cavAtt.id);
      const frenzyDmg = computeDamagePreview(s, c, cavAtt.id, dend.id, { isRanged: false }).maxDamage;
      expect(frenzyDmg).toBeGreaterThan(baseDmg);

      // Slayer (+8 Atk vs T6 Cavaliers/Dendroids only at Advanced/Expert; T7 Archangels always)
      c.attackerCastThisRound = false;
      const beforeT5 = computeDamagePreview(s, c, cavAtt.id, dend.id, { isRanged: false }).maxDamage;
      const beforeT7 = computeDamagePreview(s, c, cavAtt.id, angel.id, { isRanged: false }).maxDamage;
      castCombatSpell(s, c, 'attacker', 'slayer', cavAtt.id);
      const afterT5 = computeDamagePreview(s, c, cavAtt.id, dend.id, { isRanged: false }).maxDamage;
      const afterT7 = computeDamagePreview(s, c, cavAtt.id, angel.id, { isRanged: false }).maxDamage;
      expect(afterT7).toBeGreaterThan(beforeT7);
      expect(afterT5).toBe(beforeT5);
    }
  });

  it('validates all Water Magic combat spells across Basic/Advanced/Expert (bless, cure, dispel, ice_bolt, remove_obstacle, weakness, forgetfulness, frost_ring, mirth, teleport, clone, prayer)', () => {
    const masteries = ['none', 'basic', 'advanced', 'expert'] as const;

    // 1. Bless, Cure, Weakness, Mirth, Prayer
    for (const m of masteries) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'water', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: 'pikeman', count: 10 },
          { creatureId: 'archer', count: 10 },
        ]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'cavalier', count: 10 },
          { creatureId: 'swordsman', count: 10 },
        ]),
      });
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const arch = c.units.find((u) => u.creatureId === 'archer')!;
      const cav = c.units.find((u) => u.creatureId === 'cavalier')!;
      const swo = c.units.find((u) => u.creatureId === 'swordsman')!;

      castCombatSpell(s, c, 'attacker', 'bless', pike.id);
      const blessPrev = computeDamagePreview(s, c, pike.id, cav.id, { isRanged: false });
      expect(blessPrev.minDamage).toBe(blessPrev.maxDamage);
      expect(arch.statusEffects.some((e) => e.type === 'bless')).toBe(m === 'expert');

      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'weakness', cav.id);
      expect(cav.statusEffects.find((e) => e.type === 'weakness')?.power).toBe(
        m === 'advanced' || m === 'expert' ? 6 : 3,
      );
      expect(swo.statusEffects.some((e) => e.type === 'weakness')).toBe(m === 'expert');

      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'mirth', pike.id);
      expect(pike.statusEffects.find((e) => e.type === 'mirth')?.power).toBe(
        m === 'advanced' || m === 'expert' ? 2 : 1,
      );

      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'prayer', pike.id);
      expect(pike.statusEffects.find((e) => e.type === 'prayer')?.power).toBe(
        m === 'advanced' || m === 'expert' ? 4 : 2,
      );
      expect(arch.statusEffects.some((e) => e.type === 'prayer')).toBe(m === 'expert');

      // Cure cleanses debuffs + heals top creature
      pike.statusEffects.push({ type: 'slow', remainingRounds: 3, power: 25, mastery: 'basic' });
      pike.currentHp = 2;
      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'cure', pike.id);
      expect(pike.statusEffects.some((e) => e.type === 'slow')).toBe(false);
      expect(pike.currentHp).toBe(pike.maxHp);
    }

    // 2. Dispel (ally basic / any unit advanced / mass expert)
    for (const m of ['basic', 'advanced', 'expert'] as const) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'water', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 10 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 10 }]),
      });
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const imp = c.units.find((u) => u.creatureId === 'imp')!;
      pike.statusEffects.push({ type: 'bless', remainingRounds: 2, power: 1, mastery: 'basic' });
      imp.statusEffects.push({ type: 'haste', remainingRounds: 2, power: 3, mastery: 'basic' });

      const enemyDispel = castCombatSpell(s, c, 'attacker', 'dispel', imp.id);
      if (m === 'basic') {
        expect(enemyDispel.ok).toBe(false);
      } else {
        expect(enemyDispel.ok).toBe(true);
        expect(imp.statusEffects).toHaveLength(0);
        expect(pike.statusEffects).toHaveLength(m === 'expert' ? 0 : 1);
      }
    }

    // 3. Forgetfulness (50% ranged dmg at basic, blocked at adv/exp mass)
    for (const m of ['basic', 'advanced', 'expert'] as const) {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'water', m);
      const c = startCombat(s, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 10 }]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'archer', count: 20 },
          { creatureId: 'wood_elf', count: 20 },
        ]),
      });
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const arch = c.units.find((u) => u.creatureId === 'archer')!;
      const elf = c.units.find((u) => u.creatureId === 'wood_elf')!;
      const beforeShot = computeDamagePreview(s, c, arch.id, pike.id, { isRanged: true }).maxDamage;
      castCombatSpell(s, c, 'attacker', 'forgetfulness', arch.id);
      if (m === 'basic') {
        expect(getValidCombatSpellTargets(s, c, 'attacker', 'forgetfulness').validUnitIds).toContain(arch.id);
        const halfShot = computeDamagePreview(s, c, arch.id, pike.id, { isRanged: true }).maxDamage;
        expect(halfShot).toBeLessThanOrEqual(Math.ceil(beforeShot * 0.5));
      } else {
        expect(arch.statusEffects.some((e) => e.type === 'forgetfulness')).toBe(true);
        c.activeUnitId = arch.id;
        const shootOpts = performCombatAction(s, {
          type: 'ranged_attack',
          unitId: arch.id,
          targetUnitId: pike.id,
        });
        expect(shootOpts.ok).toBe(false);
        expect(elf.statusEffects.some((e) => e.type === 'forgetfulness')).toBe(m === 'expert');
      }
    }

    // 4. Ice Bolt (10/20/50 + 20*Power), Frost Ring (surrounding 6 hexes only, 15/30/60 + 10*Power), Remove Obstacle, Teleport, Clone (tier <=5/6/7)
    {
      const s = makeTestGame();
      const h = s.heroes[s.players[0].heroIds[0]];
      setHeroMastery(s, h.id, 'water', 'expert');
      const c = startCombat(s, {
        terrain: 'snow',
        attackerPlayerId: 'player_0',
        attackerHeroId: h.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: 'pikeman', count: 10 },
          { creatureId: 'titan', count: 5 },
        ]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([
          { creatureId: 'dendroid_soldier', count: 50 },
          { creatureId: 'cavalier', count: 50 },
        ]),
      });
      const pike = c.units.find((u) => u.creatureId === 'pikeman')!;
      const titan = c.units.find((u) => u.creatureId === 'titan')!;
      const dend = c.units.find((u) => u.creatureId === 'dendroid_soldier')!;
      const ringTarget = c.units.find((u) => u.creatureId === 'cavalier')!;
      ringTarget.hex = getHexNeighbors(dend.hex)[0];

      const dBefore = (dend.count - 1) * dend.maxHp + dend.currentHp;
      castCombatSpell(s, c, 'attacker', 'ice_bolt', dend.id);
      expect(dBefore - ((dend.count - 1) * dend.maxHp + dend.currentHp)).toBe(
        50 + h.stats.power * 20,
      );

      c.attackerCastThisRound = false;
      const gBefore = (ringTarget.count - 1) * ringTarget.maxHp + ringTarget.currentHp;
      const dMid = (dend.count - 1) * dend.maxHp + dend.currentHp;
      castCombatSpell(s, c, 'attacker', 'frost_ring', undefined, dend.hex);
      expect((dend.count - 1) * dend.maxHp + dend.currentHp).toBe(dMid); // center hex unharmed
      expect(gBefore - ((ringTarget.count - 1) * ringTarget.maxHp + ringTarget.currentHp)).toBe(
        60 + h.stats.power * 10,
      );

      // Remove obstacle
      c.obstacles.push({ id: 'test_obs', kind: 'rock', hexes: [{ col: 7, row: 5 }], blocksMovement: true });
      const obsCount = c.obstacles.length;
      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'remove_obstacle', undefined, { col: 7, row: 5 });
      expect(c.obstacles.length).toBe(obsCount - 1);

      // Teleport
      c.attackerCastThisRound = false;
      castCombatSpell(s, c, 'attacker', 'teleport', pike.id, { col: 6, row: 5 });
      expect(pike.hex).toEqual({ col: 6, row: 5 });

      // Clone tier gating: Basic blocks Tier 7 Titan, Expert allows Tier 7 Titan & shatters on hit
      setHeroMastery(s, h.id, 'water', 'basic');
      c.attackerCastThisRound = false;
      expect(castCombatSpell(s, c, 'attacker', 'clone', titan.id).ok).toBe(false);
      setHeroMastery(s, h.id, 'water', 'expert');
      expect(castCombatSpell(s, c, 'attacker', 'clone', titan.id).ok).toBe(true);
      const cloneUnit = c.units.find((u) => u.isClone)!;
      expect(cloneUnit).toBeDefined();
      expect(cloneUnit.count).toBe(5);
    }
  });

  it('validates all 8 Adventure Spells across Basic/Advanced/Expert (view_air, disguise, dimension_door, fly, view_earth, visions, town_portal, summon_boat, scuttle_boat, water_walk)', () => {
    const s = makeTestGame();
    const h = s.heroes[s.players[0].heroIds[0]];

    // View Air (1=artifacts, 2=+heroes, 3=+towns)
    setHeroMastery(s, h.id, 'air', 'expert');
    expect(castAdventureSpell(s, h.id, 'view_air').ok).toBe(true);

    // View Earth (resources, mines, terrain)
    setHeroMastery(s, h.id, 'earth', 'expert');
    expect(castAdventureSpell(s, h.id, 'view_earth').ok).toBe(true);

    // Disguise
    expect(castAdventureSpell(s, h.id, 'disguise').ok).toBe(true);
    expect(h.temporaryBonuses.disguiseActiveToday).toBe(true);

    // Fly & Water Walk
    expect(castAdventureSpell(s, h.id, 'fly').ok).toBe(true);
    expect(h.temporaryBonuses.flyActiveToday).toBe(true);
    setHeroMastery(s, h.id, 'water', 'expert');
    expect(castAdventureSpell(s, h.id, 'water_walk').ok).toBe(true);
    expect(h.temporaryBonuses.waterWalkActiveToday).toBe(true);

    // Visions
    expect(castAdventureSpell(s, h.id, 'visions').ok).toBe(true);
    expect(h.temporaryBonuses.visionsActiveToday).toBe(true);

    // Dimension Door casts per day: basic=1, advanced=2, expert=4
    const passableNeighbor = (() => {
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (dx === 0 && dy === 0) continue;
          const x = h.coord.x + dx;
          const y = h.coord.y + dy;
          const t = s.map.layers[0]?.[y]?.[x];
          if (t && t.passable && t.terrain !== 'water' && !t.objectId) {
            return { x, y, layer: 0 as const };
          }
        }
      }
      return null;
    })();
    if (passableNeighbor) {
      setHeroMastery(s, h.id, 'air', 'basic');
      const d1 = castAdventureSpell(s, h.id, 'dimension_door', { targetCoord: passableNeighbor });
      expect(d1.ok).toBe(true);
      const d2Blocked = castAdventureSpell(s, h.id, 'dimension_door', { targetCoord: passableNeighbor });
      expect(d2Blocked.ok).toBe(false);
    }

    // Town Portal (expert costs 200 move and returns to owned town)
    setHeroMastery(s, h.id, 'earth', 'expert');
    const town = Object.values(s.towns).find((t) => t.ownerId === h.ownerId)!;
    const tp = castAdventureSpell(s, h.id, 'town_portal', { targetTownId: town.id });
    expect(tp.ok).toBe(true);
    expect(h.visitingTownId).toBe(town.id);

    // Summon Boat & Scuttle Boat at coastal tile
    const waterTile = (() => {
      for (let y = 1; y < s.map.height - 1; y++) {
        for (let x = 1; x < s.map.width - 1; x++) {
          const wt = s.map.layers[0][y][x];
          const adj = s.map.layers[0][y][x - 1];
          if (wt?.terrain === 'water' && adj?.passable && adj.terrain !== 'water' && !adj.objectId) {
            return { land: { x: x - 1, y, layer: 0 as const }, water: { x, y, layer: 0 as const } };
          }
        }
      }
      return null;
    })();
    if (waterTile) {
      h.coord = waterTile.land;
      const sb = castAdventureSpell(s, h.id, 'summon_boat');
      expect(sb.ok).toBe(true);
      const scut = castAdventureSpell(s, h.id, 'scuttle_boat');
      expect(scut.ok).toBe(true);
    }

    // Sanity check: all 48 combat spells + 10 adventure spells = 58 total spells accounted for
    const combatIds = SPELL_LIST.filter((sp) => sp.context === 'combat').map((sp) => sp.id as SpellId);
    const advIds = SPELL_LIST.filter((sp) => sp.context === 'adventure').map((sp) => sp.id as SpellId);
    expect(combatIds).toHaveLength(48);
    expect(advIds).toHaveLength(10);
  });
});
