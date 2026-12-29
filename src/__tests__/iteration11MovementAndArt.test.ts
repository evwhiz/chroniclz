import { describe, expect, it } from 'vitest';
import { RMG_ARCHETYPE_ORDER, type MapCoord, type NewGameConfig, type TerrainType } from '../core';
import {
  calculateStepCost,
  createNewGame,
  moveHeroAlongPath,
  stepHero,
} from '../engine';
import {
  annotatePlannedPath,
  canTakeMoveStepThisTurn,
  findPath,
  generateRandomMap,
  getTileMoveCost,
  verifyMapFairness,
} from '../map';

function makeConfig(overrides: Partial<NewGameConfig> = {}): NewGameConfig {
  return {
    mapTemplate: 'random_generated',
    mapSize: 'small',
    hasUnderground: true,
    seed: 202611,
    difficulty: 'intermediate',
    resourceScarcity: 'ample',
    grailVictoryEnabled: true,
    players: [
      { name: 'Player 1', color: 'red', faction: 'castle', type: 'human', team: 0 },
      { name: 'AI 2', color: 'blue', faction: 'necropolis', type: 'ai', team: 1 },
    ],
    ...overrides,
  };
}

function clearPatch(
  state: ReturnType<typeof createNewGame>,
  x0: number,
  y0: number,
  size: number,
  terrain: TerrainType = 'grass',
) {
  const grid = state.map.layers[0];
  for (let y = y0; y < y0 + size; y++) {
    for (let x = x0; x < x0 + size; x++) {
      const tile = grid[y][x];
      if (tile.objectId) {
        delete state.map.objects[tile.objectId];
        tile.objectId = undefined;
      }
      tile.terrain = terrain;
      tile.passable = terrain !== 'water';
      tile.road = 'none';
      tile.bridge = undefined;
      tile.obstacleKind = undefined;
      tile.decorKind = undefined;
    }
  }
}

describe('Iteration 11 — diagonal movement, path parity, portals & scenery cohesion', () => {
  it('allows 1-step diagonal entry into a Gold Mine flanked by two mountains (Screenshot 1)', () => {
    const state = createNewGame(makeConfig({ seed: 11001 }));
    clearPatch(state, 10, 10, 6, 'dirt');
    const heroId = state.players[0].heroIds[0];
    const hero = state.heroes[heroId];

    // Place hero SE of mine, mountains on orthogonal flanks (x+1,y) and (x,y+1)
    const mineCoord: MapCoord = { x: 12, y: 12, layer: 0 };
    const heroCoord: MapCoord = { x: 13, y: 13, layer: 0 };
    hero.garrisonedTownId = null;
    hero.coord = { ...heroCoord };
    hero.inBoat = false;
    hero.movement = 1500;
    hero.maxMovement = 1500;

    const mineTile = state.map.layers[0][mineCoord.y][mineCoord.x];
    const mineId = 'test_diag_gold_mine';
    state.map.objects[mineId] = {
      id: mineId,
      type: 'mine',
      coord: mineCoord,
      name: 'Gold Mine',
      ownerId: null,
      visitedByHeroIds: [],
      consumed: false,
      data: { resourceType: 'gold', resourceAmount: 1000 },
    };
    mineTile.objectId = mineId;

    const m1 = state.map.layers[0][12][13];
    const m2 = state.map.layers[0][13][12];
    m1.passable = false;
    m1.obstacleKind = 'mountain';
    m2.passable = false;
    m2.obstacleKind = 'mountain';

    const path = findPath(state, hero, mineCoord);
    expect(path.reachable).toBe(true);
    expect(path.coords).toHaveLength(1);
    expect(path.coords[0]).toEqual(mineCoord);
    expect(path.turnsRequired).toBe(1);

    const breakdown = annotatePlannedPath(state, hero, path.coords);
    expect(breakdown.turn1EndIndex).toBe(1);
    expect(breakdown.dayBadges).toEqual({});

    const moveRes = moveHeroAlongPath(state, heroId, path.coords);
    expect(moveRes.ok).toBe(true);
    expect(moveRes.stepsMoved).toBe(1);
    expect(hero.coord).toEqual(mineCoord);
    expect(state.map.objects[mineId].ownerId).toBe(hero.ownerId);
  });

  it('blocks diagonal corner-cutting over water and land isthmuses while allowing bridges', () => {
    const state = createNewGame(makeConfig({ seed: 11002 }));
    clearPatch(state, 10, 10, 6, 'grass');
    const heroId = state.players[0].heroIds[0];
    const hero = state.heroes[heroId];
    hero.garrisonedTownId = null;
    hero.inBoat = false;
    hero.movement = 1500;
    hero.maxMovement = 1500;

    // 2x2 river diagonal seam: land at (12,12) and (13,13), water at (13,12) and (12,13)
    const w1 = state.map.layers[0][12][13];
    const w2 = state.map.layers[0][13][12];
    w1.terrain = 'water';
    w1.passable = false;
    w2.terrain = 'water';
    w2.passable = false;

    hero.coord = { x: 13, y: 13, layer: 0 };
    const diagStep = stepHero(state, heroId, { x: 12, y: 12, layer: 0 });
    expect(diagStep.ok).toBe(false);

    const seamPath = findPath(state, hero, { x: 12, y: 12, layer: 0 });
    expect(
      seamPath.coords.some(
        (c, i) =>
          (i === 0 && hero.coord.x === 13 && hero.coord.y === 13 && c.x === 12 && c.y === 12),
      ),
    ).toBe(false);

    // Bridge on one side permits crossing diagonally (and directly)
    w1.bridge = 'stone_h';
    w1.passable = true;
    const bridgedStep = stepHero(state, heroId, { x: 12, y: 12, layer: 0 });
    expect(bridgedStep.ok).toBe(true);
    expect(hero.coord).toEqual({ x: 12, y: 12, layer: 0 });

    // Boat cannot cut diagonally across two land tiles
    clearPatch(state, 10, 10, 6, 'water');
    state.map.layers[0][12][13].terrain = 'grass';
    state.map.layers[0][12][13].passable = true;
    state.map.layers[0][13][12].terrain = 'grass';
    state.map.layers[0][13][12].passable = true;
    hero.inBoat = true;
    hero.coord = { x: 13, y: 13, layer: 0 };
    const boatCut = stepHero(state, heroId, { x: 12, y: 12, layer: 0 });
    expect(boatCut.ok).toBe(false);
  });

  it('maintains step-cost, road, native-terrain, and last-step parity', () => {
    const state = createNewGame(makeConfig({ seed: 11003 }));
    clearPatch(state, 8, 8, 8, 'swamp');
    const heroId = state.players[0].heroIds[0];
    const hero = state.heroes[heroId];
    hero.garrisonedTownId = null;
    hero.inBoat = false;
    hero.movement = 1000;
    hero.maxMovement = 1000;

    // Road-to-road vs non-road
    const a: MapCoord = { x: 10, y: 10, layer: 0 };
    const b: MapCoord = { x: 11, y: 10, layer: 0 };
    const c: MapCoord = { x: 12, y: 11, layer: 0 };
    state.map.layers[0][10][10].road = 'cobblestone';
    state.map.layers[0][10][11].road = 'cobblestone';
    const roadCost = getTileMoveCost(state.map, a, b, hero);
    expect(calculateStepCost(state, hero, a, b)).toBe(roadCost);

    const offRoadCost = getTileMoveCost(state.map, b, c, hero);
    expect(calculateStepCost(state, hero, b, c)).toBe(offRoadCost);
    expect(offRoadCost).toBeGreaterThan(roadCost);

    // 0 MP pushes step 1 to Turn 2
    hero.coord = { ...a };
    hero.movement = 0;
    const zeroPath = findPath(state, hero, b);
    expect(zeroPath.reachable).toBe(true);
    expect(zeroPath.turnsRequired).toBe(2);
    const zeroAnn = annotatePlannedPath(state, hero, zeroPath.coords);
    expect(zeroAnn.turn1EndIndex).toBe(0);
    expect(zeroAnn.dayBadges[1]).toBe(2);

    // 60 MP allows 1 last step on Turn 1 (even if tile cost > 60)
    expect(canTakeMoveStepThisTurn(60, offRoadCost)).toBe(true);
    hero.coord = { ...b };
    hero.movement = 60;
    const lastStepPath = findPath(state, hero, c);
    expect(lastStepPath.reachable).toBe(true);
    expect(lastStepPath.turnsRequired).toBe(1);
    const lastStepAnn = annotatePlannedPath(state, hero, lastStepPath.coords);
    expect(lastStepAnn.turn1EndIndex).toBe(1);
    const execLast = stepHero(state, heroId, c);
    expect(execLast.ok).toBe(true);
    expect(hero.movement).toBe(0);
  });

  it('does not double-step or ping-pong when moving across linked two-way monoliths', () => {
    const state = createNewGame(makeConfig({ seed: 11004 }));
    clearPatch(state, 10, 10, 10, 'grass');
    const heroId = state.players[0].heroIds[0];
    const hero = state.heroes[heroId];
    hero.garrisonedTownId = null;
    hero.inBoat = false;
    hero.movement = 1500;
    hero.maxMovement = 1500;

    const p1: MapCoord = { x: 12, y: 12, layer: 0 };
    const p2: MapCoord = { x: 17, y: 12, layer: 0 };
    const afterP2: MapCoord = { x: 18, y: 12, layer: 0 };
    state.map.objects.test_monolith_a = {
      id: 'test_monolith_a',
      type: 'monolith_two_way',
      coord: p1,
      name: 'Portal A',
      ownerId: null,
      visitedByHeroIds: [],
      consumed: false,
      data: { portalChannel: 1, targetCoord: p2 },
    };
    state.map.objects.test_monolith_b = {
      id: 'test_monolith_b',
      type: 'monolith_two_way',
      coord: p2,
      name: 'Portal B',
      ownerId: null,
      visitedByHeroIds: [],
      consumed: false,
      data: { portalChannel: 1, targetCoord: p1 },
    };
    state.map.layers[0][p1.y][p1.x].objectId = 'test_monolith_a';
    state.map.layers[0][p2.y][p2.x].objectId = 'test_monolith_b';

    hero.coord = { x: 11, y: 12, layer: 0 };
    const mpBefore = hero.movement;
    const res = moveHeroAlongPath(state, heroId, [p1, p2, afterP2]);
    expect(res.ok).toBe(true);
    expect(hero.coord).toEqual(afterP2);
    // Should only charge two land steps (onto p1 and onto afterP2), never looping back to p1
    expect(mpBefore - hero.movement).toBeLessThanOrEqual(260);
  });

  it('enforces scenery cohesion invariants across RMG archetypes', () => {
    const newObsKinds = new Set(['ancient_oak', 'crag_arch', 'sunken_shrine']);
    const newDecorKinds = new Set(['mushroom_ring', 'pebble_cairn', 'fallen_leaves', 'cracked_earth']);
    let sawNewObs = false;
    let sawNewDecor = false;

    for (let i = 0; i < RMG_ARCHETYPE_ORDER.length; i++) {
      const archetype = RMG_ARCHETYPE_ORDER[i];
      const map = generateRandomMap(
        makeConfig({
          mapSize: 'medium',
          seed: 9100 + i * 37,
          mapTemplate: 'random_generated',
          rmgArchetype: archetype,
        }),
      );
      const grid = map.layers[0];
      let badRoadside = 0;
      let badWaterfall = 0;
      for (let y = 1; y < map.height - 1; y++) {
        for (let x = 1; x < map.width - 1; x++) {
          const tile = grid[y][x];
          if (tile.obstacleKind && newObsKinds.has(tile.obstacleKind)) sawNewObs = true;
          if (tile.decorKind && newDecorKinds.has(tile.decorKind)) sawNewDecor = true;
          if (tile.decorKind === 'roadside_marker') {
            let nearRoad = false;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nt = grid[y + dy]?.[x + dx];
                if (nt && (nt.road !== 'none' || nt.bridge)) nearRoad = true;
              }
            }
            if (!nearRoad) badRoadside++;
          }
          if (tile.obstacleKind === 'waterfall_cliff') {
            let nearMtn = false;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nt = grid[y + dy]?.[x + dx];
                if (nt && (nt.obstacleKind === 'mountain' || nt.obstacleKind === 'waterfall_cliff')) {
                  nearMtn = true;
                }
              }
            }
            if (!nearMtn) badWaterfall++;
          }
        }
      }
      expect(badRoadside, `${archetype}: roadside_marker without adjacent road`).toBe(0);
      expect(badWaterfall, `${archetype}: waterfall_cliff without adjacent mountain`).toBe(0);
      expect(verifyMapFairness(map, 2).valid, `${archetype}: fairness failed`).toBe(true);
    }

    expect(sawNewObs).toBe(true);
    expect(sawNewDecor).toBe(true);
  }, 30_000);
});
