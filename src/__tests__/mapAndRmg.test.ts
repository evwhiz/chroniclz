import { describe, expect, it } from 'vitest';
import type { MapSizeId, NewGameConfig } from '../core';
import {
  STARTER_MAP_NAME,
  SeededRng,
  applyCoverOfDarkness,
  applyViewAir,
  applyViewEarth,
  createStarterMap,
  findPath,
  generateRandomMap,
  getFogAt,
  isTileExplored,
  isTileVisible,
  revealRadius,
  shroudRadius,
  updateFogOfWar,
  verifyMapFairness,
} from '../map';
import { createNewGame } from '../engine';

function makeConfig(overrides: Partial<NewGameConfig> = {}): NewGameConfig {
  return {
    mapTemplate: 'random_generated',
    mapSize: 'small',
    hasUnderground: true,
    seed: 1337,
    difficulty: 'intermediate',
    resourceScarcity: 'ample',
    grailVictoryEnabled: true,
    players: [
      { name: 'Erathia', color: 'red', faction: 'castle', type: 'human', team: 0 },
      { name: 'Deyja', color: 'blue', faction: 'necropolis', type: 'ai', team: 1 },
    ],
    ...overrides,
  };
}

describe('Map, Starter Map, Symmetric RMG, Pathfinding & Fog of War', () => {
  it('SeededRng produces deterministic sequences for identical seeds', () => {
    const a = new SeededRng(424242);
    const b = new SeededRng(424242);
    for (let i = 0; i < 20; i++) {
      expect(a.int(0, 10000)).toBe(b.int(0, 10000));
    }
  });

  it('Starter Map "Shattered Crown" passes fairness & includes Surface, Underground, Sea, Portals, Utopia, and Grail', () => {
    const map = createStarterMap(makeConfig({ mapTemplate: 'starter_balanced', seed: 777 }));
    expect(STARTER_MAP_NAME).toContain('Shattered Crown');
    expect(map.mapTemplate).toBe('starter_balanced');
    expect(map.hasUnderground).toBe(true);

    const report = verifyMapFairness(map, 2);
    expect(report.issues).toEqual([]);
    expect(report.valid).toBe(true);

    const objs = Object.values(map.objects);
    expect(objs.some((o) => o.type === 'shipyard')).toBe(true);
    expect(objs.some((o) => o.type === 'boat')).toBe(true);
    expect(objs.some((o) => o.type === 'whirlpool')).toBe(true);
    expect(objs.some((o) => o.type === 'subterranean_gate')).toBe(true);
    expect(objs.some((o) => o.type === 'dragon_utopia')).toBe(true);
    expect(objs.some((o) => o.type === 'monolith_two_way')).toBe(true);
    expect(objs.some((o) => o.type === 'keymaster_tent')).toBe(true);
    expect(objs.some((o) => o.type === 'border_guard')).toBe(true);
    expect(objs.filter((o) => o.type === 'obelisk').length).toBeGreaterThanOrEqual(4);

    // 4-player starter scaling also passes fairness
    const map4p = createStarterMap(
      makeConfig({
        mapTemplate: 'starter_balanced',
        seed: 888,
        players: [
          { name: 'P1', color: 'red', faction: 'castle', type: 'human', team: 0 },
          { name: 'P2', color: 'blue', faction: 'necropolis', type: 'ai', team: 1 },
          { name: 'P3', color: 'green', faction: 'castle', type: 'ai', team: 2 },
          { name: 'P4', color: 'purple', faction: 'necropolis', type: 'ai', team: 3 },
        ],
      }),
    );
    const report4p = verifyMapFairness(map4p, 4);
    expect(report4p.issues).toEqual([]);
    expect(report4p.valid).toBe(true);
  });

  it('RMG generates valid, fair, fast maps across all 4 sizes (S 36, M 72, L 108, XL 144) with Underground & Ocean', () => {
    const cases: Array<{ size: MapSizeId; expectedDim: number; players: number }> = [
      { size: 'small', expectedDim: 36, players: 2 },
      { size: 'medium', expectedDim: 72, players: 4 },
      { size: 'large', expectedDim: 108, players: 6 },
      { size: 'xlarge', expectedDim: 144, players: 8 },
    ];
    const colors = ['red', 'blue', 'tan', 'green', 'orange', 'purple', 'teal', 'pink'] as const;

    for (const c of cases) {
      const players = Array.from({ length: c.players }, (_, idx) => ({
        name: `Player ${idx + 1}`,
        color: colors[idx],
        faction: (idx % 2 === 0 ? 'castle' : 'necropolis') as 'castle' | 'necropolis',
        type: (idx === 0 ? 'human' : 'ai') as 'human' | 'ai',
        team: idx,
      }));
      const t0 = performance.now();
      const map = generateRandomMap(
        makeConfig({
          mapSize: c.size,
          hasUnderground: true,
          seed: 2026 + c.players,
          rmgArchetype: 'inner_sea',
          players,
        }),
      );
      const elapsedMs = performance.now() - t0;

      expect(map.width).toBe(c.expectedDim);
      expect(map.height).toBe(c.expectedDim);
      expect(map.hasUnderground).toBe(true);
      // Generous upper bound to absorb shared GitHub Actions runner jitter.
      expect(elapsedMs).toBeLessThan(4000);

      const report = verifyMapFairness(map, c.players);
      expect(report.issues).toEqual([]);
      expect(report.valid).toBe(true);

      const objs = Object.values(map.objects);
      expect(objs.some((o) => o.type === 'subterranean_gate')).toBe(true);
      expect(objs.some((o) => o.type === 'shipyard' || o.type === 'boat')).toBe(true);
      expect(objs.filter((o) => o.type === 'obelisk').length).toBeGreaterThanOrEqual(4);
    }
  });

  it('RMG is deterministic for identical seeds and scales map resource pickups by decoupled Scarcity', () => {
    const cfgAbundant = makeConfig({ mapSize: 'small', seed: 9999, resourceScarcity: 'abundant' });
    const cfgAbysmal = makeConfig({ mapSize: 'small', seed: 9999, resourceScarcity: 'abysmal' });

    const mapA1 = generateRandomMap(cfgAbundant);
    const mapA2 = generateRandomMap(cfgAbundant);
    expect(Object.keys(mapA1.objects).sort()).toEqual(Object.keys(mapA2.objects).sort());
    expect(mapA1.grail.coord).toEqual(mapA2.grail.coord);

    const mapLow = generateRandomMap(cfgAbysmal);
    const totalResourcePiles = (m: typeof mapA1) =>
      Object.values(m.objects)
        .filter((o) => o.type === 'resource_pile' || o.type === 'treasure_chest')
        .reduce((acc, o) => acc + (o.data.resourceAmount ?? 1), 0);

    expect(totalResourcePiles(mapA1)).toBeGreaterThan(totalResourcePiles(mapLow));
    expect(verifyMapFairness(mapA1, 2).valid).toBe(true);
    expect(verifyMapFairness(mapLow, 2).valid).toBe(true);
  });

  it('A* pathfinding computes green/red turn steps, boat water travel, and Subterranean Gate layer transitions', () => {
    const state = createNewGame(
      makeConfig({ mapTemplate: 'starter_balanced', seed: 321, hasUnderground: true }),
    );
    const hero = Object.values(state.heroes).find((h) => h.ownerId === 'player_0')!;
    expect(hero).toBeDefined();

    // 1. Short land path should be reachable in turn 0 (green)
    const nearbyLand = Object.values(state.map.objects).find(
      (o) =>
        o.coord.layer === 0 &&
        (o.type === 'resource_pile' || o.type === 'mine') &&
        Math.hypot(o.coord.x - hero.coord.x, o.coord.y - hero.coord.y) <= 8,
    );
    expect(nearbyLand).toBeDefined();
    const shortPath = findPath(state, hero, nearbyLand!.coord);
    expect(shortPath.reachable).toBe(true);
    expect(shortPath.steps.length).toBeGreaterThan(0);
    expect(shortPath.steps[0].turnIndex).toBe(0);

    // 2. Long path across the map produces multi-turn steps (turnIndex > 0 = red)
    const enemyTown = Object.values(state.towns).find((t) => t.ownerId === 'player_1')!;
    const longPath = findPath(state, hero, enemyTown.coord);
    expect(longPath.reachable).toBe(true);
    expect(longPath.turnsRequired).toBeGreaterThan(1);
    expect(longPath.steps.some((s) => s.turnIndex === 0)).toBe(true);
    expect(longPath.steps.some((s) => s.turnIndex > 0)).toBe(true);

    // 3. Cross-layer path through Subterranean Gate to an underground tile
    const subGate = Object.values(state.map.objects).find(
      (o) => o.type === 'subterranean_gate' && o.coord.layer === 1,
    );
    expect(subGate).toBeDefined();
    const undergroundPath = findPath(state, hero, subGate!.coord);
    expect(undergroundPath.reachable).toBe(true);
    expect(undergroundPath.steps.some((s) => s.coord.layer === 1)).toBe(true);

    // 4. Boat embarkation onto an empty boat and sailing across water
    const boat = Object.values(state.map.objects).find((o) => o.type === 'boat' && !o.consumed);
    expect(boat).toBeDefined();
    const waterGoal = Object.values(state.map.objects).find(
      (o) => o.coord.layer === 0 && state.map.layers[0][o.coord.y][o.coord.x].terrain === 'water' && o.id !== boat!.id,
    );
    if (waterGoal) {
      const seaPath = findPath(state, hero, waterGoal.coord);
      expect(seaPath.reachable).toBe(true);
      expect(seaPath.steps.some((s) => s.action === 'embark' || Boolean(s.boatObjectId))).toBe(true);

      // 5. Water Walk daily buff lets hero walk straight onto water without embarking a boat
      hero.temporaryBonuses.waterWalkActiveToday = true;
      const walkWater = findPath(state, hero, waterGoal.coord);
      expect(walkWater.reachable).toBe(true);
      expect(walkWater.steps.every((s) => s.action !== 'embark')).toBe(true);
      hero.temporaryBonuses.waterWalkActiveToday = false;

      // 6. Fly daily buff lets hero fly directly over water & obstacles
      hero.temporaryBonuses.flyActiveToday = true;
      const flyPath = findPath(state, hero, waterGoal.coord);
      expect(flyPath.reachable).toBe(true);
      hero.temporaryBonuses.flyActiveToday = false;
    }
  });

  it('Fog of War reveals around heroes/towns, shrouds enemies via Cover of Darkness, and supports View Air/Earth', () => {
    const state = createNewGame(
      makeConfig({ mapTemplate: 'starter_balanced', seed: 555, hasUnderground: true }),
    );
    const p0 = state.players[0];
    const p1 = state.players[1];
    const p0Hero = Object.values(state.heroes).find((h) => h.ownerId === p0.id)!;
    const p1Town = Object.values(state.towns).find((t) => t.ownerId === p1.id)!;

    updateFogOfWar(state, p0.id);
    expect(isTileVisible(state.map, p0.visibility, p0Hero.coord)).toBe(true);
    expect(isTileExplored(state.map, p0.visibility, p0Hero.coord)).toBe(true);

    // Explicitly reveal around enemy Necropolis town for p0, then apply Cover of Darkness
    revealRadius(p0.visibility, state.map.width, state.map.height, p1Town.coord, 6);
    expect(getFogAt(p0.visibility, state.map.width, p1Town.coord)).toBe(2);

    p1Town.buildings.push('cover_of_darkness');
    applyCoverOfDarkness(state, p1Town);
    expect(getFogAt(p0.visibility, state.map.width, p1Town.coord)).toBe(0);

    // Manual shroudRadius works cleanly
    shroudRadius(p0.visibility, state.map.width, state.map.height, p0Hero.coord, 2);
    expect(getFogAt(p0.visibility, state.map.width, p0Hero.coord)).toBe(0);

    // View Air & View Earth return structured map intelligence
    const viewAir = applyViewAir(state, p0.id, 'expert');
    expect(viewAir.markers.length).toBeGreaterThan(0);
    const viewEarth = applyViewEarth(state, p0.id, 'expert');
    expect(viewEarth.markers.length).toBeGreaterThan(0);
  });

  it('Starter and RMG maps have zero orphaned cardinal road stubs and zero lone 1-tile forest/mountain speckles', () => {
    const mapsToCheck = [
      createStarterMap(makeConfig({ mapTemplate: 'starter_balanced', seed: 101 })),
      generateRandomMap(makeConfig({ mapSize: 'medium', seed: 303, rmgArchetype: 'crossroads' })),
      generateRandomMap(makeConfig({ mapSize: 'medium', seed: 404, rmgArchetype: 'twin_valleys' })),
      generateRandomMap(makeConfig({ mapSize: 'medium', seed: 505, rmgArchetype: 'inner_sea' })),
    ];

    const cardinals: Array<[number, number]> = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];

    for (const map of mapsToCheck) {
      expect(verifyMapFairness(map, 2).valid).toBe(true);
      const layerCount = map.hasUnderground ? 2 : 1;
      for (let l = 0; l < layerCount; l++) {
        const grid = map.layers[l];
        for (let y = 0; y < map.height; y++) {
          for (let x = 0; x < map.width; x++) {
            const tile = grid[y][x];
            if (tile.road !== 'none') {
              let cardinalRoads = 0;
              for (const [dx, dy] of cardinals) {
                const nt = grid[y + dy]?.[x + dx];
                if (nt && nt.road !== 'none') cardinalRoads++;
              }
              expect(cardinalRoads).toBeGreaterThan(0);
            }
            if (tile.obstacleKind === 'forest' || tile.obstacleKind === 'mountain') {
              let obsNeighbors = 0;
              for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                  if (dx === 0 && dy === 0) continue;
                  const nt = grid[y + dy]?.[x + dx];
                  if (nt && nt.obstacleKind) obsNeighbors++;
                }
              }
              expect(obsNeighbors).toBeGreaterThan(0);
            }
          }
        }
      }
    }
  });
});
