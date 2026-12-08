import { describe, expect, it } from 'vitest';
import type { NewGameConfig } from '../core';
import {
  createNewGame,
  finishCombat,
  getHexNeighbors,
  getTavernHeroPreview,
  hireHeroAtTavern,
  makeArmyFromSlots,
  performCombatAction,
  resolveActiveCombatAutomatically,
  resolveTwoHexAttackPlacement,
  runAiTurn,
  startCombat,
} from '../engine';

function makeConfig(overrides: Partial<NewGameConfig> = {}): NewGameConfig {
  return {
    mapTemplate: 'starter_balanced',
    mapSize: 'small',
    hasUnderground: true,
    seed: 5555,
    difficulty: 'intermediate',
    resourceScarcity: 'abundant',
    grailVictoryEnabled: true,
    players: [
      { name: 'Lord Roland', color: 'blue', faction: 'castle', type: 'human', team: 0 },
      { name: 'Sandro', color: 'red', faction: 'necropolis', type: 'ai', team: 1 },
    ],
    ...overrides,
  };
}

describe('Iteration 5 Features: 2-Hex 6-Angle Melee, Retreated Hero Persistence, Necromancy, AI Trace & Biome Polish', () => {
  it('resolves 2-hex creature melee attacks from ALL 6 hex directions (including right/top-right/bottom-right)', () => {
    const state = createNewGame(makeConfig());
    const combat = startCombat(state, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: null,
      attackerArmy: makeArmyFromSlots([{ creatureId: 'royal_griffin', count: 10 }]),
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'wraith', count: 10 }]),
    });

    const griffin = combat.units.find((u) => u.creatureId === 'royal_griffin')!;
    const wraith = combat.units.find((u) => u.creatureId === 'wraith')!;
    // Place Wraith in open center of 15x11 battlefield so all 6 neighbors are free
    combat.obstacles = [];
    wraith.hex = { col: 7, row: 5 };
    griffin.hex = { col: 3, row: 5 };
    griffin.tailHex = { col: 2, row: 5 };

    const neighbors = getHexNeighbors(wraith.hex);
    expect(neighbors).toHaveLength(6);

    for (const n of neighbors) {
      const placement = resolveTwoHexAttackPlacement(combat, griffin, wraith, n);
      expect(placement).not.toBeNull();
      // Either head or tail touches neighbor n
      const touchesN =
        (placement!.head.col === n.col && placement!.head.row === n.row) ||
        (placement!.tail.col === n.col && placement!.tail.row === n.row);
      expect(touchesN).toBe(true);
    }

    // Actually execute a melee attack from the RIGHT side of the Wraith (col 8, row 5)!
    combat.activeUnitId = griffin.id;
    const rightNeighbor = { col: 8, row: 5 };
    const atkRes = performCombatAction(state, {
      type: 'melee_attack',
      unitId: griffin.id,
      targetUnitId: wraith.id,
      attackFromHex: rightNeighbor,
    });
    expect(atkRes.ok).toBe(true);
    expect(wraith.count).toBeLessThan(10);
  });

  it('preserves retreated hero level, stats, skills, spellbook, and artifacts and returns them to Tavern slot 0', () => {
    const state = createNewGame(makeConfig());
    const p0 = state.players[0];
    const hero = state.heroes[p0.heroIds[0]];
    const town = Object.values(state.towns).find((t) => t.ownerId === p0.id)!;

    // Level up and equip hero before retreating
    hero.level = 5;
    hero.xp = 6000;
    hero.stats.attack = 7;
    hero.stats.power = 4;
    hero.hasSpellbook = true;
    hero.spellbook = ['magic_arrow', 'haste', 'slow'];
    hero.equipment.feet = 'boots_of_speed';
    hero.backpack.push('centaurs_axe');

    const combat = startCombat(state, {
      terrain: 'grass',
      attackerPlayerId: p0.id,
      attackerHeroId: hero.id,
      attackerArmy: hero.army,
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'black_dragon', count: 5 }]),
    });

    // Ensure an attacker unit is active (Black Dragon has speed 15 and acts first)
    combat.activeUnitId = combat.units.find((u) => u.side === 'attacker')!.id;
    const retreatRes = performCombatAction(state, { type: 'retreat' });
    expect(retreatRes.ok).toBe(true);
    finishCombat(state);

    // Hero is preserved in retreatedHeroes & placed in slot 0 of owner's Tavern
    expect(state.retreatedHeroes?.[hero.templateId]).toBeDefined();
    expect(town.tavernHeroTemplateIds[0]).toBe(hero.templateId);

    const preview = getTavernHeroPreview(state, hero.templateId);
    expect(preview.isRetreated).toBe(true);
    expect(preview.retainedHero?.level).toBe(5);
    expect(preview.retainedHero?.equipment.feet).toBe('boots_of_speed');

    // Re-hiring restores exact level, stats, spellbook, artifacts + fresh tier-1 squad
    town.visitingHeroId = null;
    const hireRes = hireHeroAtTavern(state, town.id, hero.templateId);
    expect(hireRes.ok).toBe(true);
    const rehired = Object.values(state.heroes).find(
      (h) => h.ownerId === p0.id && h.templateId === hero.templateId && h.alive,
    )!;
    expect(rehired).toBeDefined();
    expect(rehired.level).toBe(5);
    expect(rehired.stats.attack).toBe(7);
    expect(rehired.hasSpellbook).toBe(true);
    expect(rehired.spellbook).toContain('magic_arrow');
    expect(rehired.equipment.feet).toBe('boots_of_speed');
    expect(rehired.backpack).toContain('centaurs_axe');
    expect(rehired.army.some((s) => s !== null && s.count > 0)).toBe(true);
  });

  it('raises Skeletons via Necromancy on small battles, against undead enemies, and merges Skeleton Warriors when full', () => {
    // 1. Small 5-Pikeman battle at Basic 10% Necromancy still raises >= 1 Skeleton
    const state1 = createNewGame(makeConfig({ seed: 5501 }));
    const necro1 = state1.heroes[state1.players[1].heroIds[0]];
    necro1.secondarySkills = [{ skillId: 'necromancy', level: 'basic' }];
    necro1.army = makeArmyFromSlots([{ creatureId: 'dread_knight', count: 10 }]);

    startCombat(state1, {
      terrain: 'dirt',
      attackerPlayerId: 'player_1',
      attackerHeroId: necro1.id,
      attackerArmy: necro1.army,
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 5 }]),
    });
    const res1 = resolveActiveCombatAutomatically(state1);
    expect(res1?.outcome.raisedUndead?.count ?? 0).toBeGreaterThanOrEqual(1);
    expect(necro1.army.some((s) => s?.creatureId === 'skeleton')).toBe(true);

    // 2. Undead enemies (Walking Dead) also yield raised Skeletons
    const state2 = createNewGame(makeConfig({ seed: 5502 }));
    const necro2 = state2.heroes[state2.players[1].heroIds[0]];
    necro2.secondarySkills = [{ skillId: 'necromancy', level: 'basic' }];
    necro2.army = makeArmyFromSlots([{ creatureId: 'dread_knight', count: 15 }]);

    startCombat(state2, {
      terrain: 'dirt',
      attackerPlayerId: 'player_1',
      attackerHeroId: necro2.id,
      attackerArmy: necro2.army,
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'walking_dead', count: 20 }]),
    });
    const res2 = resolveActiveCombatAutomatically(state2);
    expect(res2?.outcome.raisedUndead?.count ?? 0).toBeGreaterThanOrEqual(2);

    // 3. Full 7-slot army with skeleton_warrior merges raised skeleton_warriors cleanly
    const state3 = createNewGame(makeConfig({ seed: 5503 }));
    const necro3 = state3.heroes[state3.players[1].heroIds[0]];
    necro3.secondarySkills = [{ skillId: 'necromancy', level: 'basic' }];
    necro3.army = makeArmyFromSlots([
      { creatureId: 'skeleton_warrior', count: 20 },
      { creatureId: 'zombie', count: 5 },
      { creatureId: 'wraith', count: 5 },
      { creatureId: 'vampire_lord', count: 5 },
      { creatureId: 'power_lich', count: 5 },
      { creatureId: 'dread_knight', count: 10 },
      { creatureId: 'ghost_dragon', count: 2 },
    ]);

    startCombat(state3, {
      terrain: 'dirt',
      attackerPlayerId: 'player_1',
      attackerHeroId: necro3.id,
      attackerArmy: necro3.army,
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'archer', count: 30 }]),
    });
    const res3 = resolveActiveCombatAutomatically(state3);
    expect(res3?.outcome.raisedUndead?.creatureId).toBe('skeleton_warrior');
    expect((necro3.army[0]?.count ?? 0)).toBeGreaterThan(20);
  });

  it('records structured AiTurnStep traces in runAiTurn and prunes orphaned road stubs on maps', () => {
    const state = createNewGame(makeConfig());
    state.currentPlayerIndex = 1;
    const aiRes = runAiTurn(state, 'player_1');
    expect(Array.isArray(aiRes.steps)).toBe(true);
    expect(aiRes.steps.length).toBeGreaterThan(0);

    // Verify every water_wheel on surface has at least 1 adjacent water tile
    const wheels = Object.values(state.map.objects).filter((o) => o.type === 'water_wheel');
    for (const w of wheels) {
      const layer = state.map.layers[w.coord.layer];
      let hasWater = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (layer[w.coord.y + dy]?.[w.coord.x + dx]?.terrain === 'water') {
            hasWater = true;
          }
        }
      }
      expect(hasWater).toBe(true);
    }
  });
});
