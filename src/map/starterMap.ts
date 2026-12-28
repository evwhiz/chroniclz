// =============================================================================
// Handcrafted Balanced Starter Scenario Map: "Shattered Crown"
// =============================================================================
// Classic 56×56 Surface + 56×56 Underground symmetric scenario designed for
// Castle vs. Necropolis (2 players default; scales cleanly to 3–4 players on
// the 4-quadrant layout, or delegates 5–8 players to the symmetric RMG).
//
// Features:
// - Mirrored home biomes (Emerald Meadows for Castle NW, Ashen Wastes for Necropolis SE)
// - Inner Crown Sea with Shipyards, starter Boats, Lighthouses, Whirlpools,
//   Flotsam, Sea Chests, and Treasure Islands
// - Matched Sawmill, Ore Pit, all 4 precious mines, Gold Mine & faction dwellings
// - Guarded choke points to NE & SW expansion wings with Neutral Towns & Banks
// - Contested Central Isle with Dragon Utopia, Keymaster Tents & Border Guards
// - Two-Way Monoliths & Subterranean Gates into a rich Underground Cavern layer
// - 8 Obelisks & deterministic diggable Buried Grail tile
// - Full Difficulty & decoupled Resource Scarcity scaling

import { RESOURCE_SCARCITY_CONFIGS } from '../core';
import type {
  AdventureMap,
  FactionId,
  MapCoord,
  NewGameConfig,
  ResourceType,
  TerrainType,
} from '../core';
import {
  MapBuilder,
  ValueNoise2D,
  buildCreatureBankData,
  clamp,
  cleanRoadClumps,
  computeGuardCount,
  createLayerGrid,
  dist,
  getFactionCreatureByTier,
  getNativeTerrain,
  getTownName,
  pickArtifactId,
  pickSpellId,
  ensureAllObjectsReachable,
  pickWitchHutSkill,
  verifyMapFairness,
} from './mapHelpers';
import { generateRandomMap } from './rmg';
import { SeededRng } from './rng';
import {
  decorateBiomeMicroFlora,
  frameTownWithScenicBackdrop,
  sculptStorybookScenery,
} from './vignettes';

export const STARTER_MAP_NAME = 'Shattered Crown';
export const STARTER_MAP_SIZE = 56;

/**
 * Create the handcrafted, symmetric, balanced "Shattered Crown" scenario map.
 * Respects `config.players`, `config.difficulty`, `config.resourceScarcity`,
 * `config.hasUnderground`, and `config.seed`.
 */
export function createStarterMap(config: NewGameConfig): AdventureMap {
  const playerCount = config.players.length || 2;
  // For 5–8 players, delegate seamlessly to our symmetric zone-graph RMG while
  // preserving the requested template flag.
  if (playerCount > 4) {
    const generated = generateRandomMap(config);
    generated.mapTemplate = 'starter_balanced';
    return generated;
  }

  const W = STARTER_MAP_SIZE;
  const H = STARTER_MAP_SIZE;
  const CX = 27.5;
  const CY = 27.5;
  const hasUnderground = config.hasUnderground;
  const difficulty = config.difficulty;
  const scarcityCfg =
    RESOURCE_SCARCITY_CONFIGS[config.resourceScarcity] ??
    RESOURCE_SCARCITY_CONFIGS.ample;

  // Deterministic RNG so artifacts/shrines/grail vary subtly with seed while
  // preserving exact symmetry across players!
  const rng = new SeededRng((config.seed ^ 0x5c2a7e11) >>> 0);
  const noise = new ValueNoise2D(rng.fork(77));

  const p0Faction: FactionId = config.players[0]?.faction ?? 'castle';
  const p1Faction: FactionId = config.players[1]?.faction ?? 'necropolis';
  const p2Faction: FactionId = config.players[2]?.faction ?? 'castle';
  const p3Faction: FactionId = config.players[3]?.faction ?? 'necropolis';

  const p0Biome = getNativeTerrain(p0Faction); // 'grass' for Castle
  const p1Biome = getNativeTerrain(p1Faction); // 'dirt' for Necropolis
  const neBiome: TerrainType = playerCount >= 3 ? getNativeTerrain(p2Faction) : 'rough';
  const swBiome: TerrainType = playerCount >= 4 ? getNativeTerrain(p3Faction) : 'swamp';

  const surfaceLayer = createLayerGrid(W, H, 0, 'grass', true);
  const undergroundLayer = createLayerGrid(W, H, 1, 'rock', false, 'cavern_wall');

  const map: AdventureMap = {
    width: W,
    height: H,
    hasUnderground,
    seed: config.seed,
    mapTemplate: 'starter_balanced',
    layers: [surfaceLayer, undergroundLayer],
    objects: {},
    grail: {
      coord: { x: 27, y: 24, layer: 0 },
      found: false,
    },
    totalObelisks: 0,
  };

  const b = new MapBuilder(map);

  /** Exact 180-degree point-symmetric mirror coordinate. */
  const mirror = (x: number, y: number, layer: 0 | 1 = 0): MapCoord => ({
    x: W - 1 - x,
    y: H - 1 - y,
    layer,
  });

  /** Exact 90° clockwise rotational coordinates for 4-quadrant symmetry. */
  const rot90 = (x: number, y: number, layer: 0 | 1 = 0): MapCoord => ({
    x: W - 1 - y,
    y: x,
    layer,
  });
  const rot270 = (x: number, y: number, layer: 0 | 1 = 0): MapCoord => ({
    x: y,
    y: H - 1 - x,
    layer,
  });

  const fourWayPlayers = playerCount >= 3;

  // ---------------------------------------------------------------------------
  // 1. Sculpt Handcrafted Symmetric Surface Terrain & Inner Crown Sea
  // ---------------------------------------------------------------------------
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const tile = surfaceLayer[y][x];
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile.terrain = 'rock';
        tile.passable = false;
        tile.obstacleKind = 'mountain';
        continue;
      }

      // Use mirrored coordinates in noise lookup so surface foliage/coasts are
      // 100% point-symmetric between NW and SE!
      const sx = Math.min(x, W - 1 - x);
      const sy = Math.min(y, H - 1 - y);
      const nVal = noise.fbm(sx * 0.14 + 1.3, sy * 0.14 + 2.1, 2);
      const jitter = (nVal - 0.5) * 1.6;

      const dx = x - CX;
      const dy = y - CY;
      const r = Math.hypot(dx, dy);

      // Central Contested Isle ("The Shattered Crown", radius ~6.8)
      if (r <= 6.8 + jitter * 0.6) {
        tile.terrain = r > 5.6 ? 'sand' : 'grass';
        tile.passable = true;
        tile.zoneId = 0;
        continue;
      }

      // Inner Crown Sea Ring (radius ~6.8 .. 13.8)
      if (r <= 13.8 + jitter * 0.65) {
        // Two mirrored land causeways along NW-SE diagonal (|dx - dy| < 1.9);
        // in 3P/4P mode add the NE-SW causeways too so every quadrant has equal Center access.
        const onDiagBridge =
          Math.abs(dx - dy) < 1.9 || (fourWayPlayers && Math.abs(dx + dy) < 1.9);
        // Two mirrored Treasure Islands along NE-SW diagonal (or N/S in 4P mode)
        const onNeIsland = fourWayPlayers
          ? dist(x, y, 27, 17) <= 2.2
          : dist(x, y, 35, 20) <= 2.3;
        const onSwIsland = fourWayPlayers
          ? dist(x, y, 28, 38) <= 2.2
          : dist(x, y, 20, 35) <= 2.3;

        if (onDiagBridge) {
          tile.terrain = 'dirt';
          tile.passable = true;
          tile.zoneId = 0;
        } else if (onNeIsland || onSwIsland) {
          tile.terrain = 'sand';
          tile.passable = true;
          tile.zoneId = 0;
        } else {
          tile.terrain = 'water';
          tile.passable = true;
          tile.zoneId = 0;
        }
        continue;
      }

      // Outer 4 Quadrants:
      // NW (zone 1: Player 0), SE (zone 2: Player 1), NE (zone 3), SW (zone 4)
      const isWest = x < W / 2;
      const isNorth = y < H / 2;
      const isCoast = r < 15.2 + jitter * 0.65;

      if (isNorth && isWest) {
        tile.terrain = isCoast ? 'sand' : p0Biome;
        tile.zoneId = 1;
      } else if (!isNorth && !isWest) {
        tile.terrain = isCoast ? 'sand' : p1Biome;
        tile.zoneId = 2;
      } else if (isNorth && !isWest) {
        tile.terrain = isCoast ? 'sand' : neBiome;
        tile.zoneId = 3;
      } else {
        tile.terrain = isCoast ? 'sand' : swBiome;
        tile.zoneId = 4;
      }
      tile.passable = true;

      // Mountain ranges dividing the 4 outer quadrants along x ≈ 27-28 and y ≈ 27-28
      const nearVertBorder = Math.abs(dx) < 1.65 && r > 15.0;
      const nearHorizBorder = Math.abs(dy) < 1.65 && r > 15.0;
      if (nearVertBorder || nearHorizBorder) {
        tile.passable = false;
        tile.obstacleKind = 'mountain';
      } else if (!isCoast && nVal > 0.72 && r > 16.5) {
        // Scenic mirrored forest & crag clusters
        tile.passable = false;
        tile.obstacleKind = nVal > 0.84 ? 'mountain' : 'forest';
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Carve Main Pads, Choke Points & Scenic Roads
  // ---------------------------------------------------------------------------
  const nwTown: MapCoord = { x: 8, y: 8, layer: 0 };
  const seTown: MapCoord = mirror(8, 8, 0); // (47, 47)
  const neTown: MapCoord = { x: 47, y: 8, layer: 0 };
  const swTown: MapCoord = mirror(47, 8, 0); // (8, 47)
  const centerCoord: MapCoord = { x: 28, y: 28, layer: 0 };

  // Clear compact town plazas so mountains & groves frame starting cities like HoMM3
  b.carveCircle(nwTown.x, nwTown.y, 2.5, 0, p0Biome, 1, true);
  b.carveCircle(seTown.x, seTown.y, 2.5, 0, p1Biome, 2, true);
  b.carveCircle(neTown.x, neTown.y, 2.3, 0, neBiome, 3, true);
  b.carveCircle(swTown.x, swTown.y, 2.3, 0, swBiome, 4, true);
  b.carveCircle(27, 27, 3.8, 0, 'grass', 0, false);

  // Route single-tile cobblestone highways from NW & SE towns across the Crown Bridges to Center
  b.laySmartRoad(nwTown, { x: 20, y: 20 }, 0, 'cobblestone', p0Biome);
  b.laySmartRoad({ x: 20, y: 20 }, centerCoord, 0, 'cobblestone', 'dirt', { allowWaterCrossing: true });
  b.laySmartRoad(seTown, { x: 35, y: 35 }, 0, 'cobblestone', p1Biome);
  b.laySmartRoad({ x: 35, y: 35 }, centerCoord, 0, 'cobblestone', 'dirt', { allowWaterCrossing: true });
  if (fourWayPlayers) {
    b.laySmartRoad(neTown, { x: 35, y: 20 }, 0, 'cobblestone', neBiome);
    b.laySmartRoad({ x: 35, y: 20 }, centerCoord, 0, 'cobblestone', 'dirt', { allowWaterCrossing: true });
    b.laySmartRoad(swTown, { x: 20, y: 35 }, 0, 'cobblestone', swBiome);
    b.laySmartRoad({ x: 20, y: 35 }, centerCoord, 0, 'cobblestone', 'dirt', { allowWaterCrossing: true });
  }

  // Route guarded mountain passes between the 4 outer quadrants!
  // North pass: (27, 10) linking NW <-> NE
  b.laySmartRoad(nwTown, { x: 27, y: 10 }, 0, 'cobblestone', p0Biome);
  b.laySmartRoad({ x: 27, y: 10 }, neTown, 0, 'cobblestone', neBiome);
  // South pass (mirror): (28, 45) linking SE <-> SW
  b.laySmartRoad(seTown, { x: 28, y: 45 }, 0, 'cobblestone', p1Biome);
  b.laySmartRoad({ x: 28, y: 45 }, swTown, 0, 'cobblestone', swBiome);
  // West pass: (10, 27) linking NW <-> SW
  b.laySmartRoad(nwTown, { x: 10, y: 27 }, 0, 'dirt', p0Biome);
  b.laySmartRoad({ x: 10, y: 27 }, swTown, 0, 'dirt', swBiome);
  // East pass (mirror): (45, 28) linking SE <-> NE
  b.laySmartRoad(seTown, { x: 45, y: 28 }, 0, 'dirt', p1Biome);
  b.laySmartRoad({ x: 45, y: 28 }, neTown, 0, 'dirt', neBiome);

  // ---------------------------------------------------------------------------
  // 3. Sculpt Symmetric Underground Cavern Layer ("The Hollow Crown")
  // ---------------------------------------------------------------------------
  const nwGate: MapCoord = { x: 16, y: 11, layer: 0 };
  const seGate: MapCoord = mirror(16, 11, 0); // (39, 44)
  const neGate: MapCoord = { x: 44, y: 16, layer: 0 };
  const swGate: MapCoord = mirror(44, 16, 0); // (11, 39)
  const undCenter: MapCoord = { x: 28, y: 28, layer: 1 };

  if (hasUnderground) {
    // Carve NW & SE underground chambers + volcanic central cavern
    b.carveCircle(nwGate.x, nwGate.y, 7.2, 1, 'subterranean', 1, false);
    b.carveCircle(seGate.x, seGate.y, 7.2, 1, 'subterranean', 2, false);
    b.carveCircle(neGate.x, neGate.y, fourWayPlayers ? 7.2 : 5.8, 1, 'subterranean', 3, false);
    b.carveCircle(swGate.x, swGate.y, fourWayPlayers ? 7.2 : 5.8, 1, 'subterranean', 4, false);
    b.carveCircle(27, 27, 7.0, 1, 'subterranean', 0, false);

    // Decorative lava accents on the outer rim of the deep central cavern
    for (let y = 20; y <= 35; y++) {
      for (let x = 20; x <= 35; x++) {
        const d = dist(x, y, 27.5, 27.5);
        if (d > 5.7 && d <= 6.9) {
          const t = undergroundLayer[y][x];
          if (t.passable) t.terrain = 'lava';
        }
      }
    }

    // Wide cavern highways linking every chamber to the Deep Central Vault
    b.carveCorridor(nwGate, undCenter, 1, 'subterranean', 2, 'dirt', true);
    b.carveCorridor(seGate, undCenter, 1, 'subterranean', 2, 'dirt', true);
    b.carveCorridor(neGate, undCenter, 1, 'subterranean', 1, 'dirt', true);
    b.carveCorridor(swGate, undCenter, 1, 'subterranean', 1, 'dirt', true);
  }

  // ---------------------------------------------------------------------------
  // 4. Place Towns (2 Starting Towns + 2 Expansion Towns, scaling to 3–4P)
  // ---------------------------------------------------------------------------
  b.placeObject({
    id: 'obj_town_0',
    type: 'town',
    coord: nwTown,
    name: getTownName(p0Faction, 0),
    ownerId: 'player_0',
    data: { townId: 'town_0' },
    fallbackTerrain: p0Biome,
  });

  b.placeObject({
    id: 'obj_town_1',
    type: 'town',
    coord: seTown,
    name: getTownName(p1Faction, 1),
    ownerId: 'player_1',
    data: { townId: 'town_1' },
    fallbackTerrain: p1Biome,
  });

  b.placeObject({
    id: playerCount >= 3 ? 'obj_town_2' : 'obj_town_neutral_0',
    type: 'town',
    coord: neTown,
    name: getTownName(p2Faction, 2),
    ownerId: playerCount >= 3 ? 'player_2' : null,
    data: { townId: playerCount >= 3 ? 'town_2' : 'town_neutral_0' },
    fallbackTerrain: neBiome,
  });

  b.placeObject({
    id: playerCount >= 4 ? 'obj_town_3' : 'obj_town_neutral_1',
    type: 'town',
    coord: swTown,
    name: getTownName(p3Faction, 3),
    ownerId: playerCount >= 4 ? 'player_3' : null,
    data: { townId: playerCount >= 4 ? 'town_3' : 'town_neutral_1' },
    fallbackTerrain: swBiome,
  });

  // ---------------------------------------------------------------------------
  // 5. Place Exact Mirrored Home Zone Kits (Player 0 NW <-> Player 1 SE)
  // ---------------------------------------------------------------------------
  const shrine1Spell = pickSpellId(rng, 1);
  const shrine2Spell = pickSpellId(rng, 2);
  const shrine3Spell = pickSpellId(rng, 3);
  const witchSkill = pickWitchHutSkill(rng);

  const scaleRes = (base: number, isGold = false) =>
    isGold
      ? Math.max(300, Math.round((base * scarcityCfg.mapResourceDensity) / 100) * 100)
      : Math.max(2, Math.round(base * scarcityCfg.mapResourceDensity));

  /**
   * Place an identical symmetric home-zone item across NW & SE (2P mode),
   * or across all 4 quadrants via exact 90° rotational symmetry (3P/4P mode).
   */
  const placeHomePair = (
    x: number,
    y: number,
    placeAt: (
      coord: MapCoord,
      side: 0 | 1 | 2 | 3,
      biome: TerrainType,
      faction: FactionId,
    ) => void,
  ) => {
    const c0: MapCoord = { x, y, layer: 0 };
    const c1: MapCoord = mirror(x, y, 0);
    b.carveCircle(c0.x, c0.y, 1.3, 0, p0Biome, 1, true);
    b.carveCircle(c1.x, c1.y, 1.3, 0, p1Biome, 2, true);
    placeAt(c0, 0, p0Biome, p0Faction);
    placeAt(c1, 1, p1Biome, p1Faction);

    if (fourWayPlayers) {
      const c2: MapCoord = rot90(x, y, 0);
      const c3: MapCoord = rot270(x, y, 0);
      b.carveCircle(c2.x, c2.y, 1.3, 0, neBiome, 3, true);
      b.carveCircle(c3.x, c3.y, 1.3, 0, swBiome, 4, true);
      placeAt(c2, 2, neBiome, p2Faction);
      placeAt(c3, 3, swBiome, p3Faction);
    }
  };

  // 5a. Sawmill & Ore Pit + Light T1 Guards (Right next to starting town!)
  placeHomePair(5, 11, (c, _s, biome) => b.placeMine(c, 'wood', null, biome));
  placeHomePair(6, 10, (c) =>
    b.placeNeutralStack(c, 'pikeman', computeGuardCount('pikeman', 400, difficulty)),
  );
  b.laySmartRoad(nwTown, { x: 5, y: 11 }, 0, 'dirt', p0Biome);
  b.laySmartRoad(seTown, mirror(5, 11, 0), 0, 'dirt', p1Biome);

  placeHomePair(12, 5, (c, _s, biome) => b.placeMine(c, 'ore', null, biome));
  placeHomePair(11, 6, (c) =>
    b.placeNeutralStack(c, 'skeleton', computeGuardCount('skeleton', 400, difficulty)),
  );
  b.laySmartRoad(nwTown, { x: 12, y: 5 }, 0, 'dirt', p0Biome);
  b.laySmartRoad(seTown, mirror(12, 5, 0), 0, 'dirt', p1Biome);

  // 5b. All 4 Precious Mines (Mercury, Sulfur, Crystal, Gems) + Balanced T2-3 Guards
  const preciousSpecs: Array<{
    mx: number;
    my: number;
    gx: number;
    gy: number;
    res: ResourceType;
    guard: 'archer' | 'walking_dead' | 'griffin' | 'wight';
  }> = [
    { mx: 4, my: 18, gx: 5, gy: 17, res: 'mercury', guard: 'archer' },
    { mx: 19, my: 4, gx: 18, gy: 5, res: 'sulfur', guard: 'walking_dead' },
    { mx: 6, my: 22, gx: 7, gy: 21, res: 'crystal', guard: 'griffin' },
    { mx: 22, my: 6, gx: 21, gy: 7, res: 'gems', guard: 'wight' },
  ];
  for (const ps of preciousSpecs) {
    placeHomePair(ps.mx, ps.my, (c, _s, biome) => b.placeMine(c, ps.res, null, biome));
    placeHomePair(ps.gx, ps.gy, (c) =>
      b.placeNeutralStack(c, ps.guard, computeGuardCount(ps.guard, 1100, difficulty)),
    );
  }

  // 5c. Home Gold Mine + Guard
  placeHomePair(14, 16, (c, _s, biome) => b.placeMine(c, 'gold', null, biome));
  placeHomePair(13, 15, (c) =>
    b.placeNeutralStack(
      c,
      'swordsman',
      computeGuardCount('swordsman', 2400, difficulty),
    ),
  );

  // 5d. Matched Faction Creature Dwellings (T1, T3, T4)
  placeHomePair(11, 10, (c, _s, biome, faction) =>
    b.placeDwelling(c, getFactionCreatureByTier(faction, 1), biome),
  );
  placeHomePair(4, 14, (c, _s, biome, faction) =>
    b.placeDwelling(c, getFactionCreatureByTier(faction, 3), biome),
  );
  placeHomePair(16, 4, (c, _s, biome, faction) =>
    b.placeDwelling(c, getFactionCreatureByTier(faction, 4), biome),
  );

  // 5e. Scarcity-Scaled Resource Piles & Treasure Chests
  const basePiles: Array<{ x: number; y: number; res: ResourceType; base: number }> = [
    { x: 6, y: 6, res: 'gold', base: 800 },
    { x: 10, y: 7, res: 'wood', base: 6 },
    { x: 7, y: 12, res: 'ore', base: 6 },
    { x: 13, y: 12, res: 'gold', base: 1000 },
    { x: 9, y: 16, res: 'mercury', base: 4 },
    { x: 16, y: 8, res: 'sulfur', base: 4 },
    { x: 11, y: 20, res: 'crystal', base: 4 },
    { x: 20, y: 11, res: 'gems', base: 4 },
  ];
  const activePileCount =
    config.resourceScarcity === 'abysmal'
      ? 5
      : config.resourceScarcity === 'abundant'
        ? basePiles.length
        : 6;
  for (let i = 0; i < activePileCount; i++) {
    const p = basePiles[i];
    placeHomePair(p.x, p.y, (c, _s, biome) =>
      b.placeResourcePile(c, p.res, scaleRes(p.base, p.res === 'gold'), biome),
    );
  }

  const chests: Array<{ x: number; y: number; tier: 1 | 2 | 3 }> = [
    { x: 5, y: 8, tier: 1 },
    { x: 14, y: 7, tier: 2 },
    { x: 8, y: 19, tier: 2 },
    { x: 18, y: 15, tier: 3 },
  ];
  const activeChestCount =
    config.resourceScarcity === 'abysmal'
      ? 2
      : config.resourceScarcity === 'abundant'
        ? 4
        : 3;
  for (let i = 0; i < activeChestCount; i++) {
    const ch = chests[i];
    placeHomePair(ch.x, ch.y, (c, _s, biome) =>
      b.placeTreasureChest(c, ch.tier, scarcityCfg.treasureDensity, biome),
    );
  }

  // 5f. Classic Adventure Structures (Mirrored 1:1)
  placeHomePair(9, 11, (c, _s, biome) =>
    b.placeObject({ type: 'magic_well', coord: c, name: 'Magic Well', fallbackTerrain: biome }),
  );
  placeHomePair(6, 15, (c, _s, biome) =>
    b.placeObject({ type: 'windmill', coord: c, name: 'Windmill', fallbackTerrain: biome }),
  );
  placeHomePair(15, 6, (c, _s, biome) =>
    b.placeObject({ type: 'water_wheel', coord: c, name: 'Water Wheel', fallbackTerrain: biome }),
  );
  placeHomePair(12, 14, (c, _s, biome) =>
    b.placeObject({
      type: 'learning_stone',
      coord: c,
      name: 'Learning Stone',
      fallbackTerrain: biome,
    }),
  );
  placeHomePair(10, 14, (c, _s, biome) =>
    b.placeObject({
      type: 'shrine_1',
      coord: c,
      name: 'Shrine of Magic Incantation',
      data: { spellId: shrine1Spell },
      fallbackTerrain: biome,
    }),
  );
  placeHomePair(21, 14, (c, _s, biome) =>
    b.placeObject({
      type: 'shrine_2',
      coord: c,
      name: 'Shrine of Magic Gesture',
      data: { spellId: shrine2Spell },
      fallbackTerrain: biome,
    }),
  );
  placeHomePair(4, 21, (c, _s, biome) =>
    b.placeObject({
      type: 'witch_hut',
      coord: c,
      name: 'Witch Hut',
      data: { skillId: witchSkill },
      fallbackTerrain: biome,
    }),
  );
  placeHomePair(14, 19, (c, _s, biome) =>
    b.placeObject({
      type: 'observation_tower',
      coord: c,
      name: 'Redwood Observatory',
      fallbackTerrain: biome,
    }),
  );
  placeHomePair(12, 8, (c, _s, biome) =>
    b.placeObject({
      type: 'stables',
      coord: c,
      name: 'Stables',
      fallbackTerrain: biome,
    }),
  );
  placeHomePair(22, 9, (c, _s, biome) =>
    b.placeObject({
      type: 'mercenary_camp',
      coord: c,
      name: 'Mercenary Camp',
      fallbackTerrain: biome,
    }),
  );
  placeHomePair(7, 17, (c, _s, biome) =>
    b.placeObject({
      type: 'campfire',
      coord: c,
      name: 'Campfire',
      data: {
        goldAmount: scaleRes(600, true),
        secondaryResourceType: 'ore',
        secondaryResourceAmount: scaleRes(5),
      },
      fallbackTerrain: biome,
    }),
  );
  placeHomePair(17, 18, (c, _s, biome) =>
    b.placeObject({
      type: 'signpost',
      coord: c,
      name: 'Signpost',
      data: {
        message:
          'Beyond the Crown Sea lies the Shattered Crown and its Dragon Utopia. Seek the Obelisks to uncover the buried Grail!',
      },
      fallbackTerrain: biome,
    }),
  );

  // Guarded Home Artifacts & Home Obelisk
  const homeTreasureArts = [
    pickArtifactId(rng, 'treasure'),
    pickArtifactId(rng, 'treasure'),
    pickArtifactId(rng, 'treasure'),
    pickArtifactId(rng, 'treasure'),
  ];
  const homeMinorArts = [
    pickArtifactId(rng, 'minor'),
    pickArtifactId(rng, 'minor'),
    pickArtifactId(rng, 'minor'),
    pickArtifactId(rng, 'minor'),
  ];

  placeHomePair(3, 6, (c, side, biome) =>
    b.placeArtifact(c, homeTreasureArts[side], biome),
  );
  placeHomePair(4, 6, (c) =>
    b.placeNeutralStack(c, 'archer', computeGuardCount('archer', 900, difficulty)),
  );
  placeHomePair(19, 17, (c, side, biome) =>
    b.placeArtifact(c, homeMinorArts[side], biome),
  );
  placeHomePair(18, 17, (c) =>
    b.placeNeutralStack(c, 'vampire', computeGuardCount('vampire', 1900, difficulty)),
  );
  placeHomePair(23, 13, (c, _s, biome) =>
    b.placeObject({ type: 'obelisk', coord: c, name: 'Obelisk', fallbackTerrain: biome }),
  );

  // 5g. Coastal Shipyards, Ready Starter Boats & Lighthouses on the Inner Crown Sea!
  const nwShipyard: MapCoord = { x: 14, y: 22, layer: 0 };
  const seShipyard: MapCoord = mirror(14, 22, 0);
  b.placeObject({
    type: 'shipyard',
    coord: nwShipyard,
    name: 'Shipyard',
    fallbackTerrain: 'sand',
  });
  b.placeObject({
    type: 'shipyard',
    coord: seShipyard,
    name: 'Shipyard',
    fallbackTerrain: 'sand',
  });
  b.layRoad(nwTown, nwShipyard, 0, 'dirt', p0Biome);
  b.layRoad(seTown, seShipyard, 0, 'dirt', p1Biome);

  const nwBoat = b.findFreeWaterTile(nwShipyard, 4, true);
  if (nwBoat) {
    b.placeObject({
      type: 'boat',
      coord: nwBoat,
      name: 'Boat',
      data: { boatHeroId: null },
    });
  }
  const seBoat = b.findFreeWaterTile(seShipyard, 4, true);
  if (seBoat) {
    b.placeObject({
      type: 'boat',
      coord: seBoat,
      name: 'Boat',
      data: { boatHeroId: null },
    });
  }

  placeHomePair(22, 15, (c) =>
    b.placeObject({ type: 'lighthouse', coord: c, name: 'Lighthouse', fallbackTerrain: 'sand' }),
  );

  // 5h. Guarded Choke Points (Quadrant Borders & Crown Sea Causeways — neutral zone 0)
  const borderChokes: Array<{ coord: MapCoord; creature: 'crusader' | 'vampire_lord' }> = [
    { coord: { x: 27, y: 10, layer: 0 }, creature: 'crusader' },
    { coord: mirror(27, 10, 0), creature: 'crusader' },
    { coord: { x: 10, y: 27, layer: 0 }, creature: 'vampire_lord' },
    { coord: mirror(10, 27, 0), creature: 'vampire_lord' },
  ];
  for (const ch of borderChokes) {
    b.setZone(ch.coord.x, ch.coord.y, 0, 0);
    b.placeNeutralStack(
      ch.coord,
      ch.creature,
      computeGuardCount(ch.creature, 2800, difficulty),
      'hostile',
      true,
    );
  }

  // Strong Causeway Guards defending the Shattered Crown Central Isle
  b.placeNeutralStack(
    { x: 21, y: 21, layer: 0 },
    'champion',
    computeGuardCount('champion', 7200, difficulty),
    'savage',
    true,
  );
  b.placeNeutralStack(
    mirror(21, 21, 0),
    'dread_knight',
    computeGuardCount('dread_knight', 7200, difficulty),
    'savage',
    true,
  );

  // ---------------------------------------------------------------------------
  // 6. Populate Mirrored NE & SW Expansion Wings (2P Mode) or Flank Specials (3-4P)
  // ---------------------------------------------------------------------------
  if (!fourWayPlayers) {
    const placeWingPair = (
      x: number,
      y: number,
      placeAt: (coord: MapCoord, wing: 0 | 1, biome: TerrainType) => void,
    ) => {
      const cNe: MapCoord = { x, y, layer: 0 };
      const cSw: MapCoord = mirror(x, y, 0);
      b.carveCircle(cNe.x, cNe.y, 1.3, 0, neBiome, 3, true);
      b.carveCircle(cSw.x, cSw.y, 1.3, 0, swBiome, 4, true);
      placeAt(cNe, 0, neBiome);
      placeAt(cSw, 1, swBiome);
    };

    placeWingPair(50, 11, (c, _w, biome) => b.placeMine(c, 'wood', null, biome));
    placeWingPair(43, 5, (c, _w, biome) => b.placeMine(c, 'ore', null, biome));
    placeWingPair(40, 14, (c, _w, biome) => b.placeMine(c, 'gold', null, biome));
    placeWingPair(51, 18, (c, _w, biome) => b.placeMine(c, 'crystal', null, biome));
    placeWingPair(35, 5, (c, _w, biome) => b.placeMine(c, 'gems', null, biome));

    const neBank = buildCreatureBankData('griffin_conservatory', rng, difficulty);
    const swBank = buildCreatureBankData('crypt', rng, difficulty);
    placeWingPair(42, 11, (c, wing, biome) => {
      const bk = wing === 0 ? neBank : swBank;
      b.placeObject({
        type: 'creature_bank',
        coord: c,
        name: bk.name,
        data: bk.data,
        fallbackTerrain: biome,
      });
    });

    placeWingPair(37, 10, (c, _w, biome) =>
      b.placeObject({
        type: 'shrine_3',
        coord: c,
        name: 'Shrine of Magic Thought',
        data: { spellId: shrine3Spell },
        fallbackTerrain: biome,
      }),
    );
    placeWingPair(45, 13, (c, _w, biome) =>
      b.placeObject({ type: 'trading_post', coord: c, name: 'Trading Post', fallbackTerrain: biome }),
    );
    placeWingPair(49, 6, (c, _w, biome) =>
      b.placeObject({ type: 'arena', coord: c, name: 'Arena', fallbackTerrain: biome }),
    );
    placeWingPair(34, 12, (c, _w, biome) =>
      b.placeObject({ type: 'obelisk', coord: c, name: 'Obelisk', fallbackTerrain: biome }),
    );
    placeWingPair(48, 21, (c, _w, biome) =>
      b.placeArtifact(c, pickArtifactId(rng, 'minor'), biome),
    );
    placeWingPair(45, 19, (c, _w, biome) =>
      b.placeTreasureChest(c, 3, scarcityCfg.treasureDensity, biome),
    );
  }

  // Keymaster Tents (Red in NE, Light Blue in SW — unlocking Central Crown Border Guards!)
  b.placeKeymasterTent({ x: 51, y: 23, layer: 0 }, 'red', neBiome);
  b.placeKeymasterTent(mirror(51, 23, 0), 'light_blue', swBiome);

  // Two-Way Monoliths (Channel 0) connecting NE & SW outer flanks!
  b.placeTwoWayMonolith({ x: 33, y: 6, layer: 0 }, 0, neBiome);
  b.placeTwoWayMonolith(mirror(33, 6, 0), 0, swBiome);

  // Wing Shipyards & Boats on Inner Crown Sea (for 3P/4P naval parity)
  const neShipyard: MapCoord = { x: 39, y: 17, layer: 0 };
  const swShipyard: MapCoord = mirror(39, 17, 0);
  b.placeObject({ type: 'shipyard', coord: neShipyard, name: 'Shipyard', fallbackTerrain: 'sand' });
  b.placeObject({ type: 'shipyard', coord: swShipyard, name: 'Shipyard', fallbackTerrain: 'sand' });
  const neBoat = b.findFreeWaterTile(neShipyard, 4, true);
  if (neBoat) b.placeObject({ type: 'boat', coord: neBoat, name: 'Boat', data: { boatHeroId: null } });
  const swBoat = b.findFreeWaterTile(swShipyard, 4, true);
  if (swBoat) b.placeObject({ type: 'boat', coord: swBoat, name: 'Boat', data: { boatHeroId: null } });

  // ---------------------------------------------------------------------------
  // 7. Inner Crown Sea Features (Whirlpools, Sea Chests, Flotsam, Treasure Isles)
  // ---------------------------------------------------------------------------
  const wp1 = b.findFreeWaterTile({ x: 27, y: 16, layer: 0 }, 3);
  const wp2 = b.findFreeWaterTile(mirror(27, 16, 0), 3);
  if (wp1) b.placeObject({ type: 'whirlpool', coord: wp1, name: 'Whirlpool' });
  if (wp2) b.placeObject({ type: 'whirlpool', coord: wp2, name: 'Whirlpool' });

  const seaSpots: Array<{ x: number; y: number; type: 'sea_chest' | 'flotsam' | 'buoy' }> = [
    { x: 17, y: 28, type: 'sea_chest' },
    { x: 38, y: 27, type: 'sea_chest' },
    { x: 24, y: 17, type: 'flotsam' },
    { x: 31, y: 38, type: 'flotsam' },
    { x: 19, y: 33, type: 'buoy' },
    { x: 36, y: 22, type: 'buoy' },
  ];
  for (const ss of seaSpots) {
    const wt = b.findFreeWaterTile({ x: ss.x, y: ss.y, layer: 0 }, 3);
    if (!wt) continue;
    if (ss.type === 'sea_chest') {
      b.placeObject({
        type: 'sea_chest',
        coord: wt,
        name: 'Sea Chest',
        data: {
          goldAmount: Math.round(1500 * scarcityCfg.treasureDensity),
          artifactId: pickArtifactId(rng, 'treasure'),
        },
      });
    } else if (ss.type === 'flotsam') {
      b.placeObject({
        type: 'flotsam',
        coord: wt,
        name: 'Flotsam',
        data: {
          goldAmount: scaleRes(500, true),
          secondaryResourceType: 'wood',
          secondaryResourceAmount: scaleRes(5),
        },
      });
    } else {
      b.placeObject({ type: 'buoy', coord: wt, name: 'Buoy' });
    }
  }

  // Treasure Islands
  const isl1 = fourWayPlayers ? { x: 27, y: 17, layer: 0 as const } : { x: 35, y: 20, layer: 0 as const };
  const isl2 = fourWayPlayers ? { x: 28, y: 38, layer: 0 as const } : { x: 20, y: 35, layer: 0 as const };
  b.placeArtifact(isl1, pickArtifactId(rng, 'major'), 'sand');
  b.placeObject({
    type: 'obelisk',
    coord: { x: isl1.x + 1, y: isl1.y, layer: 0 },
    name: 'Obelisk',
    fallbackTerrain: 'sand',
  });
  b.placeArtifact(isl2, pickArtifactId(rng, 'major'), 'sand');
  b.placeObject({
    type: 'obelisk',
    coord: { x: isl2.x - 1, y: isl2.y, layer: 0 },
    name: 'Obelisk',
    fallbackTerrain: 'sand',
  });

  // ---------------------------------------------------------------------------
  // 8. Contested Central Sanctuary ("The Shattered Crown")
  // ---------------------------------------------------------------------------
  const utopia = buildCreatureBankData('dragon_utopia', rng, difficulty);
  b.placeObject({
    type: 'dragon_utopia',
    coord: centerCoord,
    name: 'Shattered Crown Dragon Utopia',
    data: utopia.data,
    fallbackTerrain: 'grass',
  });

  // High-value central treasure ring
  b.placeArtifact({ x: 25, y: 27, layer: 0 }, pickArtifactId(rng, 'major'), 'grass');
  b.placeArtifact(mirror(25, 27, 0), pickArtifactId(rng, 'major'), 'grass');
  b.placeResourcePile({ x: 26, y: 29, layer: 0 }, 'gold', scaleRes(2500, true), 'grass');
  b.placeResourcePile(mirror(26, 29, 0), 'gold', scaleRes(2500, true), 'grass');
  b.placeResourcePile({ x: 29, y: 25, layer: 0 }, 'gems', scaleRes(6), 'grass');
  b.placeResourcePile(mirror(29, 25, 0), 'gems', scaleRes(6), 'grass');

  // Red & Light Blue Border Guards defending Relic artifacts!
  b.placeBorderGuard({ x: 27, y: 24, layer: 0 }, 'red', 'grass');
  b.placeArtifact({ x: 27, y: 23, layer: 0 }, pickArtifactId(rng, 'relic'), 'grass');
  b.placeBorderGuard(mirror(27, 24, 0), 'light_blue', 'grass');
  b.placeArtifact(mirror(27, 23, 0), pickArtifactId(rng, 'relic'), 'grass');

  // ---------------------------------------------------------------------------
  // 9. Subterranean Gates & Mirrored Underground Vaults (Layer 1)
  // ---------------------------------------------------------------------------
  if (hasUnderground) {
    b.placeSubterraneanGatePair(nwGate.x, nwGate.y, p0Biome);
    b.placeSubterraneanGatePair(seGate.x, seGate.y, p1Biome);
    b.laySmartRoad(nwTown, nwGate, 0, 'dirt', p0Biome);
    b.laySmartRoad(seTown, seGate, 0, 'dirt', p1Biome);

    if (playerCount >= 3) {
      b.placeSubterraneanGatePair(neGate.x, neGate.y, neBiome);
      b.laySmartRoad(neTown, neGate, 0, 'dirt', neBiome);
    }
    if (playerCount >= 4) {
      b.placeSubterraneanGatePair(swGate.x, swGate.y, swBiome);
      b.laySmartRoad(swTown, swGate, 0, 'dirt', swBiome);
    }

    // Mirrored Underground Chamber Loot (NW & SE in 2P; all 4 quadrants in 3P/4P)
    const placeUndPair = (
      x: number,
      y: number,
      placeAt: (c: MapCoord, side: 0 | 1 | 2 | 3) => void,
    ) => {
      placeAt({ x, y, layer: 1 }, 0);
      placeAt(mirror(x, y, 1), 1);
      if (fourWayPlayers) {
        placeAt(rot90(x, y, 1), 2);
        placeAt(rot270(x, y, 1), 3);
      }
    };

    placeUndPair(12, 10, (c) => b.placeMine(c, 'gold', null, 'subterranean'));
    placeUndPair(19, 8, (c, s) =>
      b.placeMine(c, s === 0 ? 'crystal' : 'gems', null, 'subterranean'),
    );
    placeUndPair(14, 15, (c) => {
      const bk = buildCreatureBankData('dwarven_treasury', rng, difficulty);
      b.placeObject({
        type: 'creature_bank',
        coord: c,
        name: bk.name,
        data: bk.data,
        fallbackTerrain: 'subterranean',
      });
    });
    placeUndPair(18, 13, (c) =>
      b.placeArtifact(c, pickArtifactId(rng, 'major'), 'subterranean'),
    );
    placeUndPair(13, 13, (c) =>
      b.placeObject({
        type: 'obelisk',
        coord: c,
        name: 'Subterranean Obelisk',
        fallbackTerrain: 'subterranean',
      }),
    );
    placeUndPair(17, 15, (c) =>
      b.placeResourcePile(c, 'gems', scaleRes(5), 'subterranean'),
    );

    // Underground Tunnel Guards leading to the Deep Central Vault (neutral tunnel zone 0)
    placeUndPair(21, 19, (c) => {
      b.setZone(c.x, c.y, 1, 0);
      b.placeNeutralStack(
        c,
        'black_knight',
        computeGuardCount('black_knight', 4500, difficulty),
        'hostile',
        true,
      );
    });

    // Deep Central Vault: Subterranean Dragon Utopia + Relics + Two-Way Monolith (Channel 1)
    const deepUtopia = buildCreatureBankData('dragon_utopia', rng, difficulty);
    b.placeObject({
      type: 'dragon_utopia',
      coord: undCenter,
      name: 'Abyssal Dragon Utopia',
      data: deepUtopia.data,
      fallbackTerrain: 'subterranean',
    });
    b.placeArtifact({ x: 26, y: 26, layer: 1 }, pickArtifactId(rng, 'relic'), 'subterranean');
    b.placeArtifact(mirror(26, 26, 1), pickArtifactId(rng, 'relic'), 'subterranean');
    b.placeTwoWayMonolith({ x: 25, y: 28, layer: 1 }, 1, 'subterranean');
    b.placeTwoWayMonolith({ x: 24, y: 28, layer: 0 }, 1, 'grass');
  }

  // ---------------------------------------------------------------------------
  // 10. Finalize Obelisks & Pick Deterministic Fair Buried Grail Coordinate
  // ---------------------------------------------------------------------------
  b.finalizeObelisks();

  const grailPool: MapCoord[] = [
    { x: 26, y: 25, layer: 0 },
    { x: 29, y: 30, layer: 0 },
    { x: 25, y: 29, layer: 0 },
    { x: 30, y: 26, layer: 0 },
    { x: 31, y: 28, layer: 0 },
    { x: 24, y: 26, layer: 0 },
  ];
  const validGrailSpots = grailPool.filter((c) => {
    const t = b.tile(c.x, c.y, c.layer);
    return t && t.passable && t.terrain !== 'water' && t.terrain !== 'rock' && !t.objectId;
  });
  map.grail.coord =
    validGrailSpots.length > 0
      ? rng.pick(validGrailSpots)
      : b.findFreeLandTile(centerCoord, 6) ?? { x: 26, y: 27, layer: 0 };

  // Final connectivity sanity check (auto-heals if anything ever blocked a pass).
  const report = verifyMapFairness(map, playerCount);
  if (!report.valid) {
    b.laySmartRoad(nwTown, centerCoord, 0, 'dirt', p0Biome, { allowWaterCrossing: true });
    b.laySmartRoad(seTown, centerCoord, 0, 'dirt', p1Biome, { allowWaterCrossing: true });
    if (playerCount >= 3) {
      b.laySmartRoad(neTown, centerCoord, 0, 'dirt', neBiome, { allowWaterCrossing: true });
    }
    if (playerCount >= 4) {
      b.laySmartRoad(swTown, centerCoord, 0, 'dirt', swBiome, { allowWaterCrossing: true });
    }
  }

  const starterDensity = clamp(config.mapElementDensity ?? 1.0, 0.5, 1.5);
  frameTownWithScenicBackdrop(b, rng, nwTown, centerCoord, p0Biome, starterDensity);
  frameTownWithScenicBackdrop(b, rng, seTown, centerCoord, p1Biome, starterDensity);
  frameTownWithScenicBackdrop(b, rng, neTown, centerCoord, neBiome, starterDensity * 0.9);
  frameTownWithScenicBackdrop(b, rng, swTown, centerCoord, swBiome, starterDensity * 0.9);
  sculptStorybookScenery(b, rng, clamp(0.85 * starterDensity, 0.5, 1.35));

  polishMapBiomeAndRoads(map);
  ensureAllObjectsReachable(map);
  decorateBiomeMicroFlora(map, rng, clamp(0.26 * starterDensity, 0.14, 0.44));
  return map;
}

/**
 * Adds natural biome-contextual scenery (water ponds beside Water Wheels,
 * forest groves beside Sawmills/Wood piles, rocky outcrops beside Ore Pits/piles)
 * without breaking connectivity, cleans clumped road blobs, and prunes orphaned 1-tile road stubs.
 */
export function polishMapBiomeAndRoads(map: AdventureMap): void {
  const { width, height, hasUnderground } = map;

  const isSafeDecorTile = (layer: 0 | 1, x: number, y: number): boolean => {
    if (x < 2 || x >= width - 2 || y < 2 || y >= height - 2) return false;
    const tiles = map.layers[layer];
    const t = tiles?.[y]?.[x];
    if (!t || !t.passable || t.terrain === 'water' || t.terrain === 'rock') return false;
    if (t.objectId || t.road !== 'none' || t.bridge) return false;
    if (
      map.grail.coord.layer === layer &&
      map.grail.coord.x === x &&
      map.grail.coord.y === y
    ) {
      return false;
    }

    // Never place scenery right next to towns, portals, or tight corridors
    let passableNeighbors = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nt = tiles[y + dy]?.[x + dx];
        if (!nt) continue;
        if (nt.objectId) {
          const nObj = map.objects[nt.objectId];
          if (
            nObj &&
            (nObj.type === 'town' ||
              nObj.type === 'subterranean_gate' ||
              nObj.type === 'monolith_two_way' ||
              nObj.type === 'monolith_one_way_in' ||
              nObj.type === 'monolith_one_way_out')
          ) {
            return false;
          }
        }
        if (nt.passable && nt.terrain !== 'water' && nt.terrain !== 'rock') {
          passableNeighbors++;
        }
      }
    }
    return passableNeighbors >= 6;
  };

  const ringOffsets: ReadonlyArray<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];

  // 1. Biome-contextual scenery around Water Wheels, Sawmills/Wood, and Ore Pits/Ore
  for (const obj of Object.values(map.objects)) {
    if (obj.consumed) continue;
    const layer = obj.coord.layer;
    const tiles = map.layers[layer];
    if (!tiles) continue;

    if (obj.type === 'water_wheel') {
      let adjWater = false;
      for (const [dx, dy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ] as const) {
        if (tiles[obj.coord.y + dy]?.[obj.coord.x + dx]?.terrain === 'water') {
          adjWater = true;
          break;
        }
      }
      if (!adjWater) {
        let placed = 0;
        for (const [dx, dy] of ringOffsets) {
          if (placed >= 2) break;
          const nx = obj.coord.x + dx;
          const ny = obj.coord.y + dy;
          if (!isSafeDecorTile(layer, nx, ny)) continue;
          const nt = tiles[ny][nx];
          nt.terrain = 'water';
          nt.passable = true;
          nt.obstacleKind = undefined;
          nt.decorKind = undefined;
          placed++;
        }
      }
    } else if (
      layer === 0 &&
      (obj.type === 'fountain_of_youth' || obj.type === 'garden_of_revelation')
    ) {
      // Enchanted verdant oasis glade framing mystical fountains & gardens
      for (const [dx, dy] of ringOffsets) {
        const nx = obj.coord.x + dx;
        const ny = obj.coord.y + dy;
        if (nx <= 0 || ny <= 0 || nx >= width - 1 || ny >= height - 1) continue;
        const nt = tiles[ny][nx];
        if (nt.passable && nt.terrain !== 'water' && nt.terrain !== 'rock' && !nt.obstacleKind && !nt.bridge) {
          nt.terrain = 'grass';
        }
      }
    } else if (layer === 0 && obj.type === 'dragon_utopia') {
      // Scorched volcanic/rough sanctuary apron beneath ancient Dragon Utopias
      for (const [dx, dy] of ringOffsets) {
        const nx = obj.coord.x + dx;
        const ny = obj.coord.y + dy;
        if (nx <= 0 || ny <= 0 || nx >= width - 1 || ny >= height - 1) continue;
        const nt = tiles[ny][nx];
        if (nt.passable && nt.terrain !== 'water' && nt.terrain !== 'rock' && !nt.obstacleKind && !nt.bridge) {
          nt.terrain = 'rough';
        }
      }
    }
  }

  // 1b. Eliminate ugly 2×2 solid road quads & tight 1-tile hollow road donuts
  cleanRoadClumps(map);

  // 2. Prune orphaned 1-tile road stubs (0 cardinal road neighbors; keep bridge tiles intact)
  const cardinalOffsets: Array<[number, number]> = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  const layerCount = hasUnderground ? 2 : 1;
  for (let l = 0; l < layerCount; l++) {
    const tiles = map.layers[l];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const tile = tiles[y][x];
        if (tile.road === 'none' || tile.bridge) continue;
        let roadNeighbors = 0;
        for (const [dx, dy] of cardinalOffsets) {
          const nt = tiles[y + dy]?.[x + dx];
          if (nt && (nt.road !== 'none' || nt.bridge)) roadNeighbors++;
        }
        if (roadNeighbors === 0) {
          tile.road = 'none';
        }
      }
    }
  }

  // 3. Prune isolated 1-tile obstacle speckles (forest/mountain only; keep intentional focal props)
  for (let l = 0; l < layerCount; l++) {
    const tiles = map.layers[l];
    const toClear: Array<[number, number]> = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const tile = tiles[y][x];
        if (tile.obstacleKind !== 'forest' && tile.obstacleKind !== 'mountain') continue;
        let obsNeighbors = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nt = tiles[y + dy]?.[x + dx];
            if (nt && nt.obstacleKind) obsNeighbors++;
          }
        }
        if (obsNeighbors === 0) {
          toClear.push([x, y]);
        }
      }
    }
    for (const [x, y] of toClear) {
      const tile = tiles[y][x];
      tile.obstacleKind = undefined;
      tile.passable = true;
    }
  }
}
