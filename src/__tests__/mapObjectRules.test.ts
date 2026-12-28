import { describe, expect, it } from 'vitest';
import type {
  AdventureObject,
  Army,
  MapCoord,
  MapObjectType,
  NewGameConfig,
} from '../core';
import {
  calculateStepCost,
  completeCombatAndAwardXp,
  createNewGame,
  equipArtifact,
  interactWithObject,
  moveHeroAlongPath,
  resolveActiveCombatAutomatically,
  resolveChestChoice,
  stepHero,
} from '../engine';
import { findPath } from '../map';
import { buildCreatureBankData } from '../map/mapHelpers';
import { SeededRng } from '../map/rng';

function makeTestState() {
  const cfg: NewGameConfig = {
    mapTemplate: 'starter_balanced',
    mapSize: 'small',
    hasUnderground: true,
    difficulty: 'intermediate',
    resourceScarcity: 'abundant',
    grailVictoryEnabled: true,
    seed: 1337,
    players: [
      { name: 'Player 1', type: 'human', faction: 'castle', color: 'blue', team: 0 },
      { name: 'Player 2', type: 'ai', faction: 'necropolis', color: 'red', team: 1 },
    ],
  };
  const state = createNewGame(cfg);
  const player = state.players[0];
  const hero = state.heroes[player.heroIds[0]];
  // Give hero a strong army to reliably win creature bank & neutral fights
  const strongArmy: Army = [
    { creatureId: 'archangel', count: 30 },
    null,
    null,
    null,
    null,
    null,
    null,
  ];
  hero.army = strongArmy;
  hero.movement = 2000;
  hero.maxMovement = 2000;
  hero.hasSpellbook = true;
  hero.garrisonedTownId = null;
  return { state, player, hero };
}

function clearTile(
  state: ReturnType<typeof makeTestState>['state'],
  coord: MapCoord,
  terrain: 'grass' | 'water' | 'swamp' | 'rock' = 'grass',
) {
  const tile = state.map.layers[coord.layer][coord.y][coord.x];
  tile.terrain = terrain;
  tile.passable = terrain !== 'rock';
  tile.obstacleKind = undefined;
  tile.objectId = undefined;
  tile.road = 'none';
  return tile;
}

function placeTestObj(
  state: ReturnType<typeof makeTestState>['state'],
  id: string,
  type: MapObjectType,
  coord: MapCoord,
  name: string,
  data: AdventureObject['data'] = {},
  extra: Partial<AdventureObject> = {},
): AdventureObject {
  clearTile(state, coord, 'grass');
  const obj: AdventureObject = {
    id,
    type,
    coord: { ...coord },
    name,
    data,
    ...extra,
  };
  state.map.objects[id] = obj;
  state.map.layers[coord.layer][coord.y][coord.x].objectId = id;
  return obj;
}

describe('Angel Wings Adventure Map Flight', () => {
  it('allows pathfinding and flying over rock, water, border guards, and monster ZoCs at flat cost', () => {
    const { state, hero } = makeTestState();
    const start: MapCoord = { x: 4, y: 10, layer: 0 };
    const goal: MapCoord = { x: 10, y: 10, layer: 0 };

    // Build an impassable strip spanning the whole y column so land pathing is completely blocked
    for (let y = 0; y < state.map.height; y++) {
      clearTile(state, { x: 6, y, layer: 0 }, 'rock');
      clearTile(state, { x: 7, y, layer: 0 }, 'water');
    }
    clearTile(state, start, 'grass');
    clearTile(state, { x: 5, y: 10, layer: 0 }, 'swamp');
    clearTile(state, { x: 8, y: 10, layer: 0 }, 'grass');
    clearTile(state, { x: 9, y: 10, layer: 0 }, 'grass');
    clearTile(state, goal, 'grass');

    // Place a locked border guard and neutral monster directly on the flight path
    placeTestObj(state, 'bg_fly', 'border_guard', { x: 8, y: 10, layer: 0 }, 'Red Guard', {
      keyColor: 'red',
    });
    placeTestObj(state, 'ns_fly', 'neutral_stack', { x: 9, y: 10, layer: 0 }, 'Imps', {
      creatureId: 'imp',
      stackCount: 5,
    });

    hero.coord = { ...start };

    // Without Angel Wings: unreachable
    const blockedPath = findPath(state, hero, goal);
    expect(blockedPath.reachable).toBe(false);

    // Equip Angel Wings
    hero.backpack.push('angel_wings');
    const eqRes = equipArtifact(state, hero.id, 'angel_wings');
    expect(eqRes.ok).toBe(true);
    expect(hero.equipment.cape).toBe('angel_wings');

    // Flat orthogonal cost even over swamp/rock/water
    expect(calculateStepCost(state, hero, start, { x: 5, y: 10, layer: 0 }, true)).toBe(100);

    // Pathfinding now succeeds straight across rock, water, border guard, and monster!
    const flyPath = findPath(state, hero, goal);
    expect(flyPath.reachable).toBe(true);
    expect(flyPath.coords[flyPath.coords.length - 1]).toEqual(goal);

    // Executing the path flies right over the locked border guard & monster without triggering combat
    hero.plannedPath = [...flyPath.coords];
    const moveRes = moveHeroAlongPath(state, hero.id);
    expect(moveRes.ok).toBe(true);
    expect(moveRes.combatStarted).toBeFalsy();
    expect(hero.coord).toEqual(goal);
  });

  it('allows flying onto water tiles directly when Angel Wings is equipped', () => {
    const { state, hero } = makeTestState();
    const start: MapCoord = { x: 4, y: 12, layer: 0 };
    const waterGoal: MapCoord = { x: 6, y: 12, layer: 0 };
    clearTile(state, start, 'grass');
    clearTile(state, { x: 5, y: 12, layer: 0 }, 'water');
    clearTile(state, waterGoal, 'water');
    hero.coord = { ...start };
    hero.equipment.cape = 'angel_wings';

    const path = findPath(state, hero, waterGoal);
    expect(path.reachable).toBe(true);
    const res = moveHeroAlongPath(state, hero.id, path.coords);
    expect(res.ok).toBe(true);
    expect(hero.coord).toEqual(waterGoal);
    expect(hero.inBoat).toBe(false);
  });
});

describe('Creature Bank & Dragon Utopia Reward Rules', () => {
  const bankCases = [
    {
      bankType: 'dwarven_treasury' as const,
      expectedGold: 5000,
      expectedResources: { crystal: 6, gems: 6 },
      expectArtifact: false,
      expectCreature: false,
    },
    {
      bankType: 'crypt' as const,
      expectedGold: 3500,
      expectedResources: {},
      expectArtifact: true,
      expectCreature: false,
    },
    {
      bankType: 'naga_bank' as const,
      expectedGold: 8000,
      expectedResources: { gems: 12 },
      expectArtifact: false,
      expectCreature: false,
    },
    {
      bankType: 'griffin_conservatory' as const,
      expectedGold: 0,
      expectedResources: {},
      expectArtifact: false,
      expectCreature: true,
    },
    {
      bankType: 'dragon_utopia' as const,
      expectedGold: 25000,
      expectedResources: {},
      expectArtifact: true,
      expectCreature: false,
    },
  ];

  for (const tc of bankCases) {
    it(`grants full rewards, marks consumed, clears tile, and logs exact prizes for ${tc.bankType}`, () => {
      const { state, player, hero } = makeTestState();
      const rng = new SeededRng(42);
      const bk = buildCreatureBankData(tc.bankType, rng, 'intermediate');
      const coord: MapCoord = { x: 10, y: 10, layer: 0 };
      const objType: MapObjectType = tc.bankType === 'dragon_utopia' ? 'dragon_utopia' : 'creature_bank';
      const obj = placeTestObj(state, `bank_${tc.bankType}`, objType, coord, bk.name, bk.data);

      const goldBefore = player.resources.gold;
      const crystalBefore = player.resources.crystal;
      const gemsBefore = player.resources.gems;
      const artCountBefore =
        Object.values(hero.equipment).filter(Boolean).length + hero.backpack.length;
      const angelBefore = hero.army.reduce(
        (sum, s) => sum + (s?.creatureId === 'angel' ? s.count : 0),
        0,
      );

      const startRes = interactWithObject(state, hero, obj);
      expect(startRes.combatStarted).toBe(true);
      expect(state.combat?.neutralObjectId).toBe(obj.id);

      const finish = resolveActiveCombatAutomatically(state);
      expect(finish).not.toBeNull();
      expect(finish!.outcome.winner).toBe('attacker');
      expect(finish!.clearedObjectId).toBe(obj.id);

      // Bank is marked consumed and tile cleared
      expect(obj.consumed).toBe(true);
      expect(state.map.layers[coord.layer][coord.y][coord.x].objectId).toBeUndefined();

      // Gold & resources match
      expect(player.resources.gold - goldBefore).toBe(tc.expectedGold);
      if (tc.expectedResources.crystal) {
        expect(player.resources.crystal - crystalBefore).toBe(tc.expectedResources.crystal);
        expect(finish!.outcome.lootedResources?.crystal).toBe(tc.expectedResources.crystal);
      }
      if (tc.expectedResources.gems) {
        expect(player.resources.gems - gemsBefore).toBe(tc.expectedResources.gems);
        expect(finish!.outcome.lootedResources?.gems).toBe(tc.expectedResources.gems);
      }
      if (tc.expectedGold > 0) {
        expect(finish!.outcome.lootedResources?.gold).toBe(tc.expectedGold);
      }

      // Artifacts match
      if (tc.expectArtifact) {
        const artCountAfter =
          Object.values(hero.equipment).filter(Boolean).length + hero.backpack.length;
        expect(artCountAfter).toBeGreaterThan(artCountBefore);
        expect(finish!.outcome.artifactsCaptured.length).toBeGreaterThan(0);
      }

      // Creatures match (Griffin Conservatory -> 2 Angels)
      if (tc.expectCreature) {
        const angelAfter = hero.army.reduce(
          (sum, s) => sum + (s?.creatureId === 'angel' ? s.count : 0),
          0,
        );
        expect(angelAfter - angelBefore).toBe(2);
        expect(finish!.outcome.lootedCreatures).toEqual({ creatureId: 'angel', count: 2 });
      }

      // Adventure log explicitly mentions the reward
      const lastCombatLog = state.eventLog.filter((l) => l.kind === 'combat').at(-1);
      expect(lastCombatLog?.text).toContain(bk.name);
      if (tc.expectedGold > 0) {
        expect(lastCombatLog?.text).toContain(`${tc.expectedGold.toLocaleString()} gold`);
      }

      // Interacting again does NOT grant duplicate prizes
      const goldAfterFirst = player.resources.gold;
      const reRes = interactWithObject(state, hero, obj);
      expect(reRes.combatStarted).toBeFalsy();
      expect(player.resources.gold).toBe(goldAfterFirst);
    });
  }

  it('falls back to canonical Dwarven Treasury rewards if reward fields are omitted', () => {
    const { state, player, hero } = makeTestState();
    const obj = placeTestObj(
      state,
      'bank_dt_bare',
      'creature_bank',
      { x: 11, y: 10, layer: 0 },
      'Dwarven Treasury',
      {
        bankType: 'dwarven_treasury',
        guardArmy: [{ creatureId: 'halberdier', count: 5 }, null, null, null, null, null, null],
      },
    );
    const gold0 = player.resources.gold;
    const crys0 = player.resources.crystal;
    const gems0 = player.resources.gems;
    interactWithObject(state, hero, obj);
    const finish = resolveActiveCombatAutomatically(state);
    expect(finish?.outcome.winner).toBe('attacker');
    expect(player.resources.gold - gold0).toBe(5000);
    expect(player.resources.crystal - crys0).toBe(6);
    expect(player.resources.gems - gems0).toBe(6);
    expect(finish?.outcome.lootedResources).toEqual({ gold: 5000, crystal: 6, gems: 6 });
  });
});

describe('Adventure Map Object Rules Coverage', () => {
  it('enforces pickup, mine, dwelling, lighthouse, and garrison rules', () => {
    const { state, player, hero } = makeTestState();

    // mine
    const mine = placeTestObj(state, 't_mine', 'mine', { x: 2, y: 2, layer: 0 }, 'Sawmill', {
      resourceType: 'wood',
    });
    interactWithObject(state, hero, mine);
    expect(mine.ownerId).toBe(player.id);
    expect(player.mineIds).toContain(mine.id);

    // resource_pile
    const woodBefore = player.resources.wood;
    const pile = placeTestObj(state, 't_pile', 'resource_pile', { x: 3, y: 2, layer: 0 }, 'Wood Pile', {
      resourceType: 'wood',
      resourceAmount: 7,
    });
    interactWithObject(state, hero, pile);
    expect(player.resources.wood).toBe(woodBefore + 7);
    expect(pile.consumed).toBe(true);

    // treasure_chest (choice prompt + gold vs xp)
    const chest = placeTestObj(state, 't_chest', 'treasure_chest', { x: 4, y: 2, layer: 0 }, 'Chest', {
      goldAmount: 1500,
      xpAmount: 1000,
    });
    const chestRes = interactWithObject(state, hero, chest);
    expect(chestRes.prompt?.kind).toBe('treasure_chest');
    const goldBeforeChest = player.resources.gold;
    resolveChestChoice(state, hero.id, chest.id, 'gold');
    expect(player.resources.gold).toBe(goldBeforeChest + 1500);
    expect(chest.consumed).toBe(true);

    // campfire / flotsam / sea_chest
    for (const [id, type] of [
      ['t_camp', 'campfire'],
      ['t_flot', 'flotsam'],
      ['t_sea', 'sea_chest'],
    ] as const) {
      const g0 = player.resources.gold;
      const o = placeTestObj(state, id, type, { x: 5, y: 2, layer: 0 }, id, { goldAmount: 500 });
      interactWithObject(state, hero, o);
      expect(player.resources.gold).toBe(g0 + 500);
      expect(o.consumed).toBe(true);
    }

    // artifact
    const artObj = placeTestObj(state, 't_art', 'artifact', { x: 6, y: 2, layer: 0 }, 'Centaur Axe', {
      artifactId: 'centaurs_axe',
    });
    interactWithObject(state, hero, artObj);
    expect(
      Object.values(hero.equipment).includes('centaurs_axe') ||
        hero.backpack.includes('centaurs_axe'),
    ).toBe(true);
    expect(artObj.consumed).toBe(true);

    // dwelling (flag + recruit)
    const dwell = placeTestObj(state, 't_dwell', 'dwelling', { x: 7, y: 2, layer: 0 }, 'Guardhouse', {
      creatureId: 'pikeman',
      availableCount: 10,
    });
    interactWithObject(state, hero, dwell);
    expect(dwell.ownerId).toBe(player.id);
    expect(dwell.data.availableCount).toBe(0);

    // lighthouse
    const lh = placeTestObj(state, 't_lh', 'lighthouse', { x: 8, y: 2, layer: 0 }, 'Lighthouse');
    interactWithObject(state, hero, lh);
    expect(lh.ownerId).toBe(player.id);

    // garrison (enemy -> combat -> capture)
    const gar = placeTestObj(
      state,
      't_gar',
      'garrison',
      { x: 9, y: 2, layer: 0 },
      'Garrison',
      {
        garrisonArmy: [{ creatureId: 'skeleton', count: 5 }, null, null, null, null, null, null],
      },
      { ownerId: state.players[1].id },
    );
    const garRes = interactWithObject(state, hero, gar);
    expect(garRes.combatStarted).toBe(true);
    resolveActiveCombatAutomatically(state);
    expect(gar.ownerId).toBe(player.id);
  });

  it('enforces stat boosters, shrines, witch hut, obelisk, weekly objects, and buffs', () => {
    const { state, player, hero } = makeTestState();

    // learning_stone (once per hero)
    const xp0 = hero.xp;
    const ls = placeTestObj(state, 't_ls', 'learning_stone', { x: 2, y: 4, layer: 0 }, 'Learning Stone');
    interactWithObject(state, hero, ls);
    expect(hero.xp).toBeGreaterThan(xp0);
    const xp1 = hero.xp;
    interactWithObject(state, hero, ls);
    expect(hero.xp).toBe(xp1);

    // arena, mercenary_camp, marletto_tower, star_axis, garden_of_revelation
    const atk0 = hero.stats.attack;
    const def0 = hero.stats.defense;
    const pow0 = hero.stats.power;
    const knw0 = hero.stats.knowledge;

    const boosters: Array<[MapObjectType, number, number, number, number]> = [
      ['arena', 1, 1, 0, 0],
      ['mercenary_camp', 1, 0, 0, 0],
      ['marletto_tower', 0, 1, 0, 0],
      ['star_axis', 0, 0, 1, 0],
      ['garden_of_revelation', 0, 0, 0, 1],
    ];
    let ea = 0, ed = 0, ep = 0, ek = 0;
    for (const [bType, da, dd, dp, dk] of boosters) {
      const b = placeTestObj(state, `t_${bType}`, bType, { x: 3, y: 4, layer: 0 }, bType);
      interactWithObject(state, hero, b);
      interactWithObject(state, hero, b); // second visit must NOT stack
      ea += da;
      ed += dd;
      ep += dp;
      ek += dk;
    }
    expect(hero.stats.attack).toBe(atk0 + ea);
    expect(hero.stats.defense).toBe(def0 + ed);
    expect(hero.stats.power).toBe(pow0 + ep);
    expect(hero.stats.knowledge).toBe(knw0 + ek);

    // shrine_1 / shrine_2 / shrine_3
    const s1 = placeTestObj(state, 't_s1', 'shrine_1', { x: 4, y: 4, layer: 0 }, 'Shrine 1', {
      spellId: 'haste',
    });
    const s2 = placeTestObj(state, 't_s2', 'shrine_2', { x: 5, y: 4, layer: 0 }, 'Shrine 2', {
      spellId: 'bless',
    });
    const s3 = placeTestObj(state, 't_s3', 'shrine_3', { x: 6, y: 4, layer: 0 }, 'Shrine 3', {
      spellId: 'slow',
    });
    interactWithObject(state, hero, s1);
    interactWithObject(state, hero, s2);
    interactWithObject(state, hero, s3);
    expect(hero.spellbook).toContain('haste');
    expect(hero.spellbook).toContain('bless');
    expect(hero.spellbook).toContain('slow');

    // witch_hut
    hero.secondarySkills = [];
    const wh = placeTestObj(state, 't_wh', 'witch_hut', { x: 7, y: 4, layer: 0 }, 'Witch Hut', {
      skillId: 'logistics',
    });
    interactWithObject(state, hero, wh);
    expect(hero.secondarySkills.some((s) => s.skillId === 'logistics')).toBe(true);

    // obelisk
    const ob0 = player.obelisksVisited;
    const ob = placeTestObj(state, 't_ob', 'obelisk', { x: 8, y: 4, layer: 0 }, 'Obelisk');
    interactWithObject(state, hero, ob);
    expect(player.obelisksVisited).toBe(ob0 + 1);
    interactWithObject(state, hero, ob); // second visit ignored for same kingdom
    expect(player.obelisksVisited).toBe(ob0 + 1);

    // windmill & water_wheel (once per week)
    const wwGold0 = player.resources.gold;
    const ww = placeTestObj(state, 't_ww', 'water_wheel', { x: 9, y: 4, layer: 0 }, 'Water Wheel');
    interactWithObject(state, hero, ww);
    expect(player.resources.gold).toBeGreaterThan(wwGold0);
    const wwGold1 = player.resources.gold;
    interactWithObject(state, hero, ww);
    expect(player.resources.gold).toBe(wwGold1);

    const wm = placeTestObj(state, 't_wm', 'windmill', { x: 10, y: 4, layer: 0 }, 'Windmill');
    interactWithObject(state, hero, wm);
    expect(wm.lootedThisWeek).toBe(true);

    // magic_well, stables, fountain_of_youth, temple, buoy
    hero.mana = 1;
    const mw = placeTestObj(state, 't_mw', 'magic_well', { x: 2, y: 5, layer: 0 }, 'Magic Well');
    interactWithObject(state, hero, mw);
    expect(hero.mana).toBe(hero.maxMana);

    const mov0 = hero.movement;
    const st = placeTestObj(state, 't_st', 'stables', { x: 3, y: 5, layer: 0 }, 'Stables');
    interactWithObject(state, hero, st);
    expect(hero.movement).toBe(mov0 + 400);

    const foy = placeTestObj(state, 't_foy', 'fountain_of_youth', { x: 4, y: 5, layer: 0 }, 'Fountain');
    interactWithObject(state, hero, foy);
    expect(hero.temporaryBonuses.moraleUntilNextBattle).toBeGreaterThanOrEqual(1);

    const tmpl = placeTestObj(state, 't_tmpl', 'temple', { x: 5, y: 5, layer: 0 }, 'Temple');
    interactWithObject(state, hero, tmpl);
    expect(hero.temporaryBonuses.moraleUntilNextBattle).toBeGreaterThanOrEqual(1);

    const buoy = placeTestObj(state, 't_buoy', 'buoy', { x: 6, y: 5, layer: 0 }, 'Buoy');
    interactWithObject(state, hero, buoy);
    expect(hero.temporaryBonuses.moraleUntilNextBattle).toBeGreaterThanOrEqual(1);

    // observation_tower
    const ot = placeTestObj(state, 't_ot', 'observation_tower', { x: 7, y: 5, layer: 0 }, 'Tower');
    const otRes = interactWithObject(state, hero, ot);
    expect(otRes.ok).toBe(true);
    expect(ot.visitedByHeroIds).toContain(hero.id);

    // trading_post, tavern, signpost
    const tp = placeTestObj(state, 't_tp', 'trading_post', { x: 8, y: 5, layer: 0 }, 'Trading Post');
    expect(interactWithObject(state, hero, tp).prompt?.kind).toBe('trading_post');

    const tav = placeTestObj(state, 't_tav', 'tavern', { x: 9, y: 5, layer: 0 }, 'Tavern');
    expect(interactWithObject(state, hero, tav).ok).toBe(true);

    const sign = placeTestObj(state, 't_sign', 'signpost', { x: 10, y: 5, layer: 0 }, 'Signpost', {
      message: 'Watch for dragons!',
    });
    expect(interactWithObject(state, hero, sign).message).toContain('dragons');
  });

  it('enforces keymaster/border guard, portals, shipyard, and neutral_stack combat', () => {
    const { state, player, hero } = makeTestState();

    // keymaster_tent & border_guard
    const km = placeTestObj(state, 't_km', 'keymaster_tent', { x: 2, y: 7, layer: 0 }, 'Purple Tent', {
      keyColor: 'purple',
    });
    const bgCoord: MapCoord = { x: 3, y: 7, layer: 0 };
    const bg = placeTestObj(state, 't_bg', 'border_guard', bgCoord, 'Purple Guard', {
      keyColor: 'purple',
    });
    hero.coord = { x: 2, y: 7, layer: 0 };

    // Blocked before visiting keymaster
    const blocked = stepHero(state, hero.id, bgCoord);
    expect(blocked.ok).toBe(false);

    // Visit keymaster -> border guard unlocks & consumed
    interactWithObject(state, hero, km);
    expect(player.visitedKeymasterColors).toContain('purple');
    const unlocked = stepHero(state, hero.id, bgCoord);
    expect(unlocked.ok).toBe(true);
    expect(bg.consumed).toBe(true);

    // subterranean_gate, monolith_two_way, monolith_one_way_in/out, whirlpool
    const destCoord: MapCoord = { x: 12, y: 12, layer: 0 };
    clearTile(state, destCoord, 'grass');
    const sg = placeTestObj(state, 't_sg', 'subterranean_gate', { x: 4, y: 7, layer: 0 }, 'Gate', {
      targetCoord: destCoord,
    });
    interactWithObject(state, hero, sg);
    expect(hero.coord).toEqual(destCoord);

    const mOut = placeTestObj(state, 't_mout', 'monolith_one_way_out', { x: 13, y: 12, layer: 0 }, 'Out', {
      portalChannel: 9,
    });
    const mIn = placeTestObj(state, 't_min', 'monolith_one_way_in', { x: 5, y: 7, layer: 0 }, 'In', {
      portalChannel: 9,
    });
    interactWithObject(state, hero, mIn);
    expect(hero.coord).toEqual(mOut.coord);

    const m2a = placeTestObj(state, 't_m2a', 'monolith_two_way', { x: 6, y: 7, layer: 0 }, 'M2A', {
      portalChannel: 8,
    });
    const m2b = placeTestObj(state, 't_m2b', 'monolith_two_way', { x: 14, y: 12, layer: 0 }, 'M2B', {
      portalChannel: 8,
    });
    interactWithObject(state, hero, m2a);
    expect(hero.coord).toEqual(m2b.coord);

    const wpA = placeTestObj(state, 't_wpa', 'whirlpool', { x: 7, y: 7, layer: 0 }, 'WP A', {
      targetCoord: { x: 15, y: 12, layer: 0 },
    });
    clearTile(state, { x: 15, y: 12, layer: 0 }, 'water');
    interactWithObject(state, hero, wpA);
    expect(hero.coord).toEqual({ x: 15, y: 12, layer: 0 });

    // shipyard builds a boat on adjacent water
    player.resources.gold = 5000;
    player.resources.wood = 20;
    const sy = placeTestObj(state, 't_sy', 'shipyard', { x: 8, y: 8, layer: 0 }, 'Shipyard');
    clearTile(state, { x: 8, y: 9, layer: 0 }, 'water');
    const syRes = interactWithObject(state, hero, sy);
    expect(syRes.ok).toBe(true);
    const builtBoat = Object.values(state.map.objects).find(
      (o) => o.type === 'boat' && o.coord.x === 8 && o.coord.y === 9,
    );
    expect(builtBoat).toBeDefined();

    // neutral_stack combat clears object & awards XP
    const ns = placeTestObj(state, 't_ns', 'neutral_stack', { x: 10, y: 8, layer: 0 }, 'Imps', {
      creatureId: 'imp',
      stackCount: 5,
      disposition: 'savage',
      neverFlee: true,
    });
    const xpBefore = hero.xp;
    const nsRes = interactWithObject(state, hero, ns);
    expect(nsRes.combatStarted).toBe(true);
    const fin = resolveActiveCombatAutomatically(state);
    expect(fin?.outcome.winner).toBe('attacker');
    expect(ns.consumed).toBe(true);
    expect(hero.xp).toBeGreaterThan(xpBefore);
    // Double-check completeCombatAndAwardXp is idempotent when no combat active
    expect(completeCombatAndAwardXp(state).finish).toBeNull();
  });
});
