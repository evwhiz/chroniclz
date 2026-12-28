import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RMG_ARCHETYPE_ORDER, type MapSizeId, type NewGameConfig } from '../core';
import {
  PRESET_SCENARIOS,
  createScenarioMap,
  generateRandomMap,
  getScenariosForSize,
  verifyMapFairness,
} from '../map';
import { ILLUSTRATED_MAP_OBJECTS } from '../renderer/assetManifest';

const PLAYER_COLORS = ['red', 'blue', 'tan', 'green', 'orange', 'purple', 'teal', 'pink'] as const;

function makePlayers(count: number) {
  const factions = ['castle', 'necropolis', 'rampart', 'tower', 'inferno'] as const;
  return Array.from({ length: count }, (_, idx) => ({
    name: `Commander ${idx + 1}`,
    color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
    faction: factions[idx % factions.length],
    type: (idx === 0 ? 'human' : 'ai') as 'human' | 'ai',
    team: idx,
  }));
}

function makeConfig(overrides: Partial<NewGameConfig> = {}): NewGameConfig {
  return {
    mapTemplate: 'random_generated',
    mapSize: 'medium',
    hasUnderground: true,
    seed: 202609,
    difficulty: 'intermediate',
    resourceScarcity: 'ample',
    grailVictoryEnabled: true,
    players: makePlayers(2),
    ...overrides,
  };
}

function measureSurfaceStats(map: ReturnType<typeof generateRandomMap>) {
  const grid = map.layers[0];
  let total = 0;
  let obstacleTiles = 0;
  let decorTiles = 0;
  let bridgeTiles = 0;
  let waterTiles = 0;
  let isolatedForestMountain = 0;
  let orphanedRoads = 0;
  let roadQuads = 0;
  const cardinals: Array<[number, number]> = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  const isRoadLike = (x: number, y: number) => {
    const t = grid[y]?.[x];
    return Boolean(t && (t.road !== 'none' || t.bridge));
  };

  for (let y = 1; y < map.height - 1; y++) {
    for (let x = 1; x < map.width - 1; x++) {
      const tile = grid[y][x];
      total++;
      if (tile.terrain === 'water') waterTiles++;
      if (tile.bridge) bridgeTiles++;
      if (tile.decorKind) {
        decorTiles++;
        expect(tile.passable).toBe(true);
        expect(tile.objectId).toBeUndefined();
      }
      if (tile.obstacleKind) obstacleTiles++;
      if (tile.obstacleKind === 'forest' || tile.obstacleKind === 'mountain') {
        let obsN = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (grid[y + dy]?.[x + dx]?.obstacleKind) obsN++;
          }
        }
        if (obsN === 0) isolatedForestMountain++;
      }
      if (tile.road !== 'none' && !tile.bridge) {
        let cRoads = 0;
        for (const [dx, dy] of cardinals) {
          const nt = grid[y + dy]?.[x + dx];
          if (nt && (nt.road !== 'none' || nt.bridge)) cRoads++;
        }
        if (cRoads === 0) orphanedRoads++;
      }
      if (
        x < map.width - 2 &&
        y < map.height - 2 &&
        isRoadLike(x, y) &&
        isRoadLike(x + 1, y) &&
        isRoadLike(x, y + 1) &&
        isRoadLike(x + 1, y + 1)
      ) {
        roadQuads++;
      }
    }
  }
  const objectTypes = new Set(
    Object.values(map.objects)
      .filter((o) => !o.consumed)
      .map((o) => o.type),
  );
  return {
    total,
    obstacleTiles,
    obstacleRatio: obstacleTiles / Math.max(1, total),
    decorTiles,
    bridgeTiles,
    waterTiles,
    isolatedForestMountain,
    orphanedRoads,
    roadQuads,
    objectCount: Object.values(map.objects).filter((o) => !o.consumed).length,
    distinctObjectTypes: objectTypes.size,
  };
}

function measureTownViewportRichness(
  map: ReturnType<typeof generateRandomMap>,
  ownerId = 'player_0',
  radius = 7,
) {
  const town = Object.values(map.objects).find(
    (o) => !o.consumed && o.type === 'town' && o.ownerId === ownerId,
  );
  expect(town).toBeDefined();
  const grid = map.layers[town!.coord.layer];
  let scenicObstacles = 0;
  let decorTiles = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const t = grid[town!.coord.y + dy]?.[town!.coord.x + dx];
      if (!t) continue;
      if (t.obstacleKind) scenicObstacles++;
      if (t.decorKind) decorTiles++;
    }
  }
  return { scenicObstacles, decorTiles };
}

describe('Iteration 9 — Cohesive Fantasy RMG, 20 Multi-Player Maps & v8/v9 Props', () => {
  it('ships all 32 additive v8 & v9 prop_* PNGs registered in ILLUSTRATED_MAP_OBJECTS', () => {
    const expectedProps = [
      // v8 world scenery & bridges (16)
      'prop_ruins_arch',
      'prop_standing_stones',
      'prop_boulder_mossy',
      'prop_bridge_stone_h',
      'prop_bridge_stone_v',
      'prop_cavern_fungi',
      'prop_cavern_stalagmite',
      'prop_bone_cairn',
      'prop_bridge_wood_h',
      'prop_bridge_wood_v',
      'prop_flora_meadow',
      'prop_flora_swamp',
      'prop_flora_snow',
      'prop_flora_lava',
      'prop_flora_sand',
      'prop_roadside_shrine',
      // v9 storytelling landmarks & ground props (16)
      'prop_waterfall_cliff',
      'prop_ice_arch',
      'prop_snow_ruins',
      'prop_scenic_pond',
      'prop_fallen_log',
      'prop_ancient_statue',
      'prop_ruined_wall',
      'prop_desert_mesa',
      'prop_flowers_bed',
      'prop_hedge_shrub',
      'prop_snow_drift',
      'prop_crystal_outcrop',
      'prop_ancient_stones',
      'prop_dead_stump',
      'prop_battle_relic',
      'prop_pine_sapling',
    ];
    for (const key of expectedProps) {
      expect(ILLUSTRATED_MAP_OBJECTS.has(key)).toBe(true);
      const diskPath = path.resolve(process.cwd(), 'public/assets/objects', `${key}.png`);
      expect(fs.existsSync(diskPath)).toBe(true);
    }
  });

  it('provides 20 curated scenarios (5 per S/M/L/XL) valid across varying player counts', () => {
    expect(PRESET_SCENARIOS.length).toBe(20);
    const sizePlayerMatrix: Record<MapSizeId, readonly number[]> = {
      small: [2, 3, 4],
      medium: [2, 4, 6],
      large: [2, 4, 6, 8],
      xlarge: [2, 4, 8],
    };

    for (const size of ['small', 'medium', 'large', 'xlarge'] as const) {
      const list = getScenariosForSize(size);
      expect(list.length).toBe(5);
      for (const sc of list) {
        expect(sc.minPlayers).toBe(2);
        expect(sc.maxPlayers).toBe(size === 'small' ? 4 : size === 'medium' ? 6 : 8);

        for (const pCount of sizePlayerMatrix[size]) {
          const t0 = performance.now();
          const map = createScenarioMap(
            makeConfig({
              mapTemplate: 'preset_scenario',
              scenarioId: sc.id,
              mapSize: sc.mapSize,
              hasUnderground: sc.hasUnderground,
              players: makePlayers(pCount),
            }),
          );
          const elapsedMs = performance.now() - t0;
          expect(elapsedMs).toBeLessThan(1500);

          const report = verifyMapFairness(map, pCount);
          expect(report.unreachableObjectIds).toEqual([]);
          expect(report.valid).toBe(true);

          const stats = measureSurfaceStats(map);
          expect(stats.obstacleRatio).toBeGreaterThanOrEqual(0.12);
          expect(stats.obstacleRatio).toBeLessThanOrEqual(0.55);
          expect(stats.isolatedForestMountain).toBe(0);
          expect(stats.orphanedRoads).toBe(0);
          if (size !== 'small') {
            expect(stats.roadQuads).toBe(0);
          }
          expect(stats.decorTiles).toBeGreaterThan(0);
        }
      }
    }
  }, 30_000);

  it('exercises all 8 RMG archetypes with cohesive framing, rivers/bridges, vignettes, and area-scaled density', () => {
    expect(RMG_ARCHETYPE_ORDER.length).toBe(8);
    let smallObjCount = 0;
    let largeObjCount = 0;

    for (let i = 0; i < RMG_ARCHETYPE_ORDER.length; i++) {
      const arch = RMG_ARCHETYPE_ORDER[i];
      const map = generateRandomMap(
        makeConfig({
          mapSize: 'medium',
          seed: 9001 + i * 37,
          rmgArchetype: arch,
          hasUnderground: true,
          players: makePlayers(4),
        }),
      );
      const report = verifyMapFairness(map, 4);
      expect(report.valid).toBe(true);
      expect(report.unreachableObjectIds).toEqual([]);

      const stats = measureSurfaceStats(map);
      expect(stats.obstacleRatio).toBeGreaterThanOrEqual(0.12);
      expect(stats.obstacleRatio).toBeLessThanOrEqual(0.52);
      expect(stats.isolatedForestMountain).toBe(0);
      expect(stats.orphanedRoads).toBe(0);
      expect(stats.roadQuads).toBe(0);
      expect(stats.distinctObjectTypes).toBeGreaterThanOrEqual(20);
      expect(stats.decorTiles).toBeGreaterThan(80);

      if (arch === 'riverlands') {
        expect(stats.bridgeTiles).toBeGreaterThan(0);
        expect(stats.waterTiles).toBeGreaterThan(40);
      }

      if (arch === 'crossroads') {
        const small = generateRandomMap(
          makeConfig({
            mapSize: 'small',
            seed: 9001,
            rmgArchetype: arch,
            players: makePlayers(2),
          }),
        );
        const large = generateRandomMap(
          makeConfig({
            mapSize: 'large',
            seed: 9001,
            rmgArchetype: arch,
            players: makePlayers(2),
          }),
        );
        smallObjCount = Object.keys(small.objects).length;
        largeObjCount = Object.keys(large.objects).length;
      }
    }
    expect(largeObjCount).toBeGreaterThan(smallObjCount);
  }, 15_000);

  it('frames starting town viewports across all 5 factions (including Tower/Snow Cloudspire) with rich scenery and zero bare tundras', () => {
    const cases: Array<{ faction: 'tower' | 'castle' | 'rampart' | 'necropolis' | 'inferno'; arch: typeof RMG_ARCHETYPE_ORDER[number] }> = [
      { faction: 'tower', arch: 'crossroads' },
      { faction: 'tower', arch: 'twin_valleys' },
      { faction: 'castle', arch: 'riverlands' },
      { faction: 'rampart', arch: 'open_plains' },
      { faction: 'necropolis', arch: 'inner_sea' },
      { faction: 'inferno', arch: 'volcanic_caldera' },
    ];
    for (let i = 0; i < cases.length; i++) {
      const c = cases[i];
      const map = generateRandomMap(
        makeConfig({
          mapSize: 'medium',
          seed: 42000 + i * 111,
          rmgArchetype: c.arch,
          players: [
            { name: 'Hero 1', color: 'blue', faction: c.faction, type: 'human', team: 0 },
            { name: 'Hero 2', color: 'red', faction: 'castle', type: 'ai', team: 1 },
          ],
        }),
      );
      expect(verifyMapFairness(map, 2).valid).toBe(true);
      const vp = measureTownViewportRichness(map, 'player_0', 7);
      expect(vp.scenicObstacles).toBeGreaterThanOrEqual(10);
      expect(vp.decorTiles).toBeGreaterThanOrEqual(14);
      expect(measureSurfaceStats(map).roadQuads).toBe(0);
    }
  }, 15_000);

  it('scales scenery and map elements monotonically with mapElementDensity while preserving fairness', () => {
    const notches = [0.5, 0.75, 1.0, 1.25, 1.5];
    const results: Array<{ d: number; scenic: number; objs: number }> = [];
    for (const d of notches) {
      const map = generateRandomMap(
        makeConfig({
          mapSize: 'medium',
          seed: 777123,
          rmgArchetype: 'crossroads',
          mapElementDensity: d,
          players: [
            { name: 'Wizard', color: 'blue', faction: 'tower', type: 'human', team: 0 },
            { name: 'Knight', color: 'red', faction: 'castle', type: 'ai', team: 1 },
          ],
        }),
      );
      const rep = verifyMapFairness(map, 2);
      expect(rep.valid).toBe(true);
      expect(rep.unreachableObjectIds).toEqual([]);
      const st = measureSurfaceStats(map);
      expect(st.roadQuads).toBe(0);
      expect(st.orphanedRoads).toBe(0);
      results.push({ d, scenic: st.obstacleTiles + st.decorTiles, objs: st.objectCount });
    }
    expect(results[0].scenic).toBeLessThan(results[2].scenic);
    expect(results[2].scenic).toBeLessThan(results[4].scenic);
    expect(results[4].objs).toBeGreaterThan(results[0].objs);
  }, 15_000);
});
