import { describe, expect, it } from 'vitest';
import type { Army, NewGameConfig } from '../core';
import {
  castCombatSpell,
  createNewGame,
  finishCombat,
  getCombatAttackHoverPreview,
  getHexNeighbors,
  getReachableHexes,
  getTailHex,
  getUnitOccupiedHexes,
  getValidCombatSpellTargets,
  hexDistance,
  isValidHex,
  makeArmyFromSlots,
  performCombatAction,
  resolveActiveCombatAutomatically,
  startCombat,
} from '../engine';

function makeBaseState(seed = 2026) {
  const cfg: NewGameConfig = {
    mapTemplate: 'starter_balanced',
    mapSize: 'small',
    hasUnderground: true,
    seed,
    difficulty: 'intermediate',
    resourceScarcity: 'ample',
    grailVictoryEnabled: true,
    players: [
      { name: 'Castle Hero', color: 'red', faction: 'castle', type: 'human', team: 0 },
      { name: 'Necro Hero', color: 'blue', faction: 'necropolis', type: 'ai', team: 1 },
    ],
  };
  return createNewGame(cfg);
}

function emptyArmy(): Army {
  return [null, null, null, null, null, null, null];
}

describe('15×11 Hex Tactical Combat Engine, Abilities, Spells & Sieges', () => {
  it('validates 15×11 hex grid bounds, neighbor geometry, and 1-hex vs 2-hex unit occupancy', () => {
    expect(isValidHex({ col: 0, row: 0 })).toBe(true);
    expect(isValidHex({ col: 14, row: 10 })).toBe(true);
    expect(isValidHex({ col: 15, row: 5 })).toBe(false);
    expect(isValidHex({ col: 5, row: 11 })).toBe(false);

    expect(getHexNeighbors({ col: 7, row: 5 })).toHaveLength(6);
    expect(hexDistance({ col: 1, row: 5 }, { col: 13, row: 5 })).toBe(12);

    const state = makeBaseState();
    const attackerHero = state.heroes[state.players[0].heroIds[0]];
    const combat = startCombat(state, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: attackerHero.id,
      attackerArmy: makeArmyFromSlots([
        { creatureId: 'pikeman', count: 10 },
        { creatureId: 'champion', count: 5 },
      ]),
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([
        { creatureId: 'skeleton', count: 10 },
        { creatureId: 'ghost_dragon', count: 2 },
      ]),
    });

    const pikeman = combat.units.find((u) => u.creatureId === 'pikeman')!;
    const champion = combat.units.find((u) => u.creatureId === 'champion')!;
    const ghostDragon = combat.units.find((u) => u.creatureId === 'ghost_dragon')!;

    expect(getUnitOccupiedHexes(pikeman)).toHaveLength(1);
    expect(getUnitOccupiedHexes(champion)).toHaveLength(2);
    expect(champion.tailHex).toEqual(getTailHex(champion.hex, champion.facing, 2));
    expect(getUnitOccupiedHexes(ghostDragon)).toHaveLength(2);
  });

  it('supports Wait, Defend, and reachable hex calculation', () => {
    const state = makeBaseState();
    const combat = startCombat(state, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: state.players[0].heroIds[0],
      attackerArmy: makeArmyFromSlots([
        { creatureId: 'archangel', count: 2 },
        { creatureId: 'pikeman', count: 10 },
      ]),
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'walking_dead', count: 10 }]),
    });

    // Fastest unit acts first (Archangel speed 18)
    const archangel = combat.units.find((u) => u.creatureId === 'archangel')!;
    expect(combat.activeUnitId).toBe(archangel.id);
    expect(getReachableHexes(state, combat, archangel.id).length).toBeGreaterThan(10);

    // Wait defers Archangel's turn
    const waitRes = performCombatAction(state, { type: 'wait' });
    expect(waitRes.ok).toBe(true);
    expect(archangel.hasWaitedThisRound).toBe(true);
    expect(combat.activeUnitId).not.toBe(archangel.id);

    // Next unit defends
    const currentId = combat.activeUnitId!;
    const currentUnit = combat.units.find((u) => u.id === currentId)!;
    const defRes = performCombatAction(state, { type: 'defend' });
    expect(defRes.ok).toBe(true);
    expect(currentUnit.isDefending).toBe(true);
  });

  it('triggers Royal Griffin unlimited retaliation, Archangel Resurrect, Vampire Life Drain, and Power Lich Death Cloud', () => {
    // 1. Royal Griffin unlimited retaliation
    const state1 = makeBaseState(101);
    const combat1 = startCombat(state1, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: null,
      attackerArmy: makeArmyFromSlots([
        { creatureId: 'skeleton', count: 5 },
        { creatureId: 'walking_dead', count: 5 },
      ]),
      defenderPlayerId: 'player_1',
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'royal_griffin', count: 20 }]),
    });
    const griffin = combat1.units.find((u) => u.creatureId === 'royal_griffin')!;
    expect(griffin.maxRetaliations).toBeGreaterThan(50);

    // 2. Archangel once-per-battle Resurrect
    const state2 = makeBaseState(102);
    const combat2 = startCombat(state2, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: null,
      attackerArmy: makeArmyFromSlots([
        { creatureId: 'archangel', count: 2 },
        { creatureId: 'pikeman', count: 20 },
      ]),
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'skeleton', count: 10 }]),
    });
    const archangel = combat2.units.find((u) => u.creatureId === 'archangel')!;
    const allyPikemen = combat2.units.find((u) => u.creatureId === 'pikeman')!;
    allyPikemen.count = 10; // simulate 10 slain pikemen
    combat2.activeUnitId = archangel.id;

    const rezRes = performCombatAction(state2, {
      type: 'archangel_resurrect',
      targetUnitId: allyPikemen.id,
    });
    expect(rezRes.ok).toBe(true);
    expect(allyPikemen.count).toBeGreaterThan(10);
    expect(archangel.resurrectionUsed).toBe(true);

    // 3. Vampire Lord Life Drain heals/restores lost Vampires when attacking living enemies
    const state3 = makeBaseState(103);
    const combat3 = startCombat(state3, {
      terrain: 'dirt',
      attackerPlayerId: 'player_1',
      attackerHeroId: null,
      attackerArmy: makeArmyFromSlots([{ creatureId: 'vampire_lord', count: 20 }]),
      defenderPlayerId: 'player_0',
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 100 }]),
    });
    const vamps = combat3.units.find((u) => u.creatureId === 'vampire_lord')!;
    const pikes = combat3.units.find((u) => u.creatureId === 'pikeman')!;
    vamps.count = 12; // 8 dead vampires waiting to be drained back
    vamps.currentHp = 10;
    vamps.hex = { col: pikes.hex.col - 1, row: pikes.hex.row };
    combat3.activeUnitId = vamps.id;

    const drainRes = performCombatAction(state3, {
      type: 'melee_attack',
      targetUnitId: pikes.id,
      attackFromHex: vamps.hex,
    });
    expect(drainRes.ok).toBe(true);
    expect(vamps.count > 12 || vamps.currentHp > 10).toBe(true);

    // 4. Power Lich Death Cloud splashes adjacent living unit
    const state4 = makeBaseState(104);
    const combat4 = startCombat(state4, {
      terrain: 'dirt',
      attackerPlayerId: 'player_1',
      attackerHeroId: null,
      attackerArmy: makeArmyFromSlots([{ creatureId: 'power_lich', count: 15 }]),
      defenderPlayerId: 'player_0',
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([
        { creatureId: 'pikeman', count: 40 },
        { creatureId: 'archer', count: 40 },
      ]),
    });
    const lich = combat4.units.find((u) => u.creatureId === 'power_lich')!;
    const targetPike = combat4.units.find((u) => u.creatureId === 'pikeman')!;
    const neighborArcher = combat4.units.find((u) => u.creatureId === 'archer')!;
    const adjHex = getHexNeighbors(targetPike.hex)[0];
    neighborArcher.hex = { ...adjHex };
    combat4.activeUnitId = lich.id;

    const archerTotalHpBefore = (neighborArcher.count - 1) * neighborArcher.maxHp + neighborArcher.currentHp;
    const cloudRes = performCombatAction(state4, {
      type: 'ranged_attack',
      targetUnitId: targetPike.id,
    });
    expect(cloudRes.ok).toBe(true);
    const archerTotalHpAfter = (neighborArcher.count - 1) * neighborArcher.maxHp + neighborArcher.currentHp;
    expect(archerTotalHpAfter).toBeLessThan(archerTotalHpBefore);
  });

  it('casts combat damage/buff spells, validates targets BEFORE spending mana/cast, and provides hover & target previews', () => {
    const state = makeBaseState(202);
    const hero = state.heroes[state.players[0].heroIds[0]];
    hero.hasSpellbook = true;
    hero.spellbook = ['magic_arrow', 'haste', 'slow', 'fireball'];
    hero.stats.power = 5;
    hero.mana = 50;
    hero.maxMana = 50;

    const combat = startCombat(state, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: hero.id,
      attackerArmy: makeArmyFromSlots([
        { creatureId: 'archangel', count: 5 },
        { creatureId: 'archer', count: 10 },
      ]),
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'skeleton', count: 50 }]),
    });

    const ally = combat.units.find((u) => u.creatureId === 'archangel')!;
    const archer = combat.units.find((u) => u.creatureId === 'archer')!;
    const skel = combat.units.find((u) => u.creatureId === 'skeleton')!;

    // Target discovery helpers
    const arrowTargets = getValidCombatSpellTargets(state, combat, 'attacker', 'magic_arrow');
    expect(arrowTargets.validUnitIds).toContain(skel.id);
    expect(arrowTargets.validUnitIds).not.toContain(ally.id);
    const hasteTargets = getValidCombatSpellTargets(state, combat, 'attacker', 'haste');
    expect(hasteTargets.validUnitIds).toContain(ally.id);

    // Attack hover preview (ranged archer -> skeleton)
    const preview = getCombatAttackHoverPreview(state, combat, archer.id, skel.id);
    expect(preview).not.toBeNull();
    expect(preview?.mode).toBe('ranged');
    expect(preview?.minDamage).toBeGreaterThan(0);
    expect(preview?.maxDamage).toBeGreaterThanOrEqual(preview?.minDamage ?? 0);

    // CRITICAL FIX CHECK: Invalid target (Magic Arrow on ally) must NOT spend mana or consume round cast!
    const badCast = castCombatSpell(state, combat, 'attacker', 'magic_arrow', ally.id);
    expect(badCast.ok).toBe(false);
    expect(hero.mana).toBe(50);
    expect(combat.attackerCastThisRound).toBe(false);

    // Now valid cast succeeds and deducts mana
    const hpBefore = (skel.count - 1) * skel.maxHp + skel.currentHp;
    const cast1 = castCombatSpell(state, combat, 'attacker', 'magic_arrow', skel.id);
    expect(cast1.ok).toBe(true);
    expect(hero.mana).toBeLessThan(50);
    expect(combat.attackerCastThisRound).toBe(true);
    const hpAfter = (skel.count - 1) * skel.maxHp + skel.currentHp;
    expect(hpAfter).toBeLessThan(hpBefore);

    // Second spell in same round rejected
    const cast2 = castCombatSpell(state, combat, 'attacker', 'haste', ally.id);
    expect(cast2.ok).toBe(false);
  });

  it('raises Skeletons via Necromancy after Necropolis hero wins combat', () => {
    const state = makeBaseState(303);
    const necroHero = state.heroes[state.players[1].heroIds[0]];
    if (!necroHero.secondarySkills.some((s) => s.skillId === 'necromancy')) {
      necroHero.secondarySkills.push({ skillId: 'necromancy', level: 'expert' });
    } else {
      necroHero.secondarySkills.find((s) => s.skillId === 'necromancy')!.level = 'expert';
    }
    necroHero.army = makeArmyFromSlots([{ creatureId: 'dread_knight', count: 25 }]);

    startCombat(state, {
      terrain: 'dirt',
      attackerPlayerId: 'player_1',
      attackerHeroId: necroHero.id,
      attackerArmy: necroHero.army,
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 30 }]),
    });

    const result = resolveActiveCombatAutomatically(state);
    expect(result).not.toBeNull();
    expect(result?.outcome.winner).toBe('attacker');
    expect(result?.outcome.raisedUndead?.creatureId).toBe('skeleton');
    expect(result?.outcome.raisedUndead?.count ?? 0).toBeGreaterThan(0);
    expect(necroHero.army.some((s) => s?.creatureId === 'skeleton')).toBe(true);
  });

  it('runs Castle Siege with walls, moat, arrow towers, catapult, and captures town on attacker victory', () => {
    const state = makeBaseState(404);
    const attackerHero = state.heroes[state.players[0].heroIds[0]];
    const enemyTown = Object.values(state.towns).find((t) => t.ownerId === 'player_1')!;
    enemyTown.buildings.push('fort', 'citadel', 'castle');
    enemyTown.garrisonArmy = makeArmyFromSlots([{ creatureId: 'skeleton', count: 5 }]);
    attackerHero.army = makeArmyFromSlots([{ creatureId: 'archangel', count: 20 }]);

    const combat = startCombat(state, {
      terrain: 'dirt',
      attackerPlayerId: 'player_0',
      attackerHeroId: attackerHero.id,
      attackerArmy: attackerHero.army,
      defenderPlayerId: 'player_1',
      defenderHeroId: null,
      defenderArmy: enemyTown.garrisonArmy,
      townId: enemyTown.id,
    });

    expect(combat.siege).not.toBeNull();
    expect(combat.siege?.fortificationLevel).toBe('castle');
    expect(combat.siege?.hasMoat).toBe(true);
    expect(combat.siege?.moatHexes.length).toBeGreaterThan(0);
    expect(combat.siege?.arrowTowers.length).toBe(3); // keep + upper + lower towers
    expect(combat.siege?.catapultAlive).toBe(true);
    expect(Object.keys(combat.siege?.walls ?? {})).toHaveLength(5);

    const finished = resolveActiveCombatAutomatically(state);
    expect(finished?.outcome.winner).toBe('attacker');
    expect(finished?.capturedTownId).toBe(enemyTown.id);
    expect(enemyTown.ownerId).toBe('player_0');
  });

  it('enforces Shackles of War against Retreat and Surrender', () => {
    const state = makeBaseState(505);
    const attackerHero = state.heroes[state.players[0].heroIds[0]];
    const defenderHero = state.heroes[state.players[1].heroIds[0]];
    defenderHero.equipment.misc1 = 'shackles_of_war';

    startCombat(state, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: attackerHero.id,
      attackerArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 10 }]),
      defenderPlayerId: 'player_1',
      defenderHeroId: defenderHero.id,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'skeleton', count: 10 }]),
    });

    const retreatBlocked = performCombatAction(state, { type: 'retreat' });
    expect(retreatBlocked.ok).toBe(false);
    const surrenderBlocked = performCombatAction(state, { type: 'surrender' });
    expect(surrenderBlocked.ok).toBe(false);

    // Unequip Shackles -> retreat succeeds cleanly
    defenderHero.equipment.misc1 = null;
    const retreatOk = performCombatAction(state, { type: 'retreat' });
    expect(retreatOk.ok).toBe(true);
    expect(retreatOk.ended).toBe(true);
    const finished = finishCombat(state);
    expect(finished?.outcome.reason).toBe('retreat');
    expect(emptyArmy()).toHaveLength(7);
  });
});
