// =============================================================================
// Classic Symmetric Zone-Graph Random Map Generator (RMG)
// =============================================================================
// Supports all 4 map sizes (Small 36×36, Medium 72×72, Large 108×108, XL 144×144),
// 2–8 players, Surface + Underground layers, coastal Inner Sea + Shipyards +
// Boats + Whirlpools + Treasure Islands, Jebus Cross / Mirror contested Central
// Treasure Zone, decoupled Resource Scarcity, Obelisks + Buried Grail,
// One-Way & Two-Way Monoliths, Keymaster Tents & Border Guards, and built-in
// BFS connectivity & fairness verification.

import {
  BORDER_GUARD_COLORS,
  FACTIONS,
  MAP_SIZE_CONFIGS,
  RESOURCE_SCARCITY_CONFIGS,
  RMG_ARCHETYPE_ORDER,
} from '../core';
import type {
  AdventureMap,
  ArtifactRarity,
  BorderGuardColor,
  CreatureBankType,
  CreatureTier,
  FactionId,
  MapCoord,
  NewGameConfig,
  ResourceType,
  RmgArchetypeId,
  TerrainType,
} from '../core';
import {
  MapBuilder,
  ValueNoise2D,
  buildCreatureBankData,
  clamp,
  computeGuardCount,
  createLayerGrid,
  dist,
  ensureAllObjectsReachable,
  getFactionCreatureByTier,
  getNativeTerrain,
  getTownName,
  pickArtifactId,
  pickNeutralGuardCreature,
  pickSpellId,
  pickWitchHutSkill,
  verifyMapFairness,
} from './mapHelpers';
import { SeededRng } from './rng';
import { polishMapBiomeAndRoads } from './starterMap';

const SECONDARY_BIOMES: readonly TerrainType[] = [
  'rough',
  'snow',
  'swamp',
  'sand',
  'dirt',
  'grass',
];

const PRECIOUS_RESOURCES: readonly ResourceType[] = [
  'mercury',
  'sulfur',
  'crystal',
  'gems',
];

interface PolarPoint {
  r: number;
  /** Angle offset in radians relative to sector center angle. */
  dAngle: number;
}

function polarToCoord(
  cx: number,
  cy: number,
  r: number,
  angle: number,
  width: number,
  height: number,
  layer: 0 | 1 = 0,
): MapCoord {
  return {
    x: clamp(Math.round(cx + Math.cos(angle) * r), 2, width - 3),
    y: clamp(Math.round(cy + Math.sin(angle) * r), 2, height - 3),
    layer,
  };
}

/**
 * Fold any map angle into a mirrored canonical `[0, sectorSpan / 2]` angle so
 * procedural noise produces organic, seamless coastlines & mountain ridges
 * that are 100% congruent across all N players!
 */
function foldSymmetricAngle(
  angle: number,
  baseAngle: number,
  playerCount: number,
): { sectorIndex: number; foldedAngle: number; relAngle: number } {
  const twoPi = Math.PI * 2;
  const span = twoPi / playerCount;
  let norm = (angle - baseAngle) % twoPi;
  if (norm < 0) norm += twoPi;
  const sectorIndex = Math.floor(norm / span) % playerCount;
  const local = norm - sectorIndex * span;
  const half = span * 0.5;
  const foldedAngle = local <= half ? local : span - local;
  const relAngle = local - half;
  return { sectorIndex, foldedAngle, relAngle };
}

export interface RmgGenerateOptions {
  archetype?: RmgArchetypeId;
  expansionBiome?: TerrainType;
  centerBiome?: TerrainType;
  scenarioId?: string;
  scenarioName?: string;
  mapTemplate?: AdventureMap['mapTemplate'];
}

/**
 * Generate a complete, symmetric, fairness-verified AdventureMap supporting
 * 5 distinct macro-geography archetypes with full 360° randomized castle orientations.
 */
export function generateRandomMap(
  config: NewGameConfig,
  options: RmgGenerateOptions = {},
): AdventureMap {
  const sizeCfg = MAP_SIZE_CONFIGS[config.mapSize] ?? MAP_SIZE_CONFIGS.medium;
  const width = sizeCfg.width;
  const height = sizeCfg.height;
  const hasUnderground = config.hasUnderground;
  const playerCount = clamp(config.players.length || 2, 2, 8);
  const difficulty = config.difficulty;
  const scarcityCfg =
    RESOURCE_SCARCITY_CONFIGS[config.resourceScarcity] ??
    RESOURCE_SCARCITY_CONFIGS.ample;

  const rng = new SeededRng(config.seed);
  const noise = new ValueNoise2D(rng.fork(101));
  const undNoise = new ValueNoise2D(rng.fork(202));
  const forestNoise = new ValueNoise2D(rng.fork(303));

  // Resolve archetype deterministically from config, options, or seed.
  const archetype: RmgArchetypeId =
    options.archetype ??
    (config.rmgArchetype && config.rmgArchetype !== 'random'
      ? config.rmgArchetype
      : rng.pick(RMG_ARCHETYPE_ORDER));
  const hasNavigableSea = archetype === 'inner_sea' || archetype === 'archipelago';
  const isArchipelago = archetype === 'archipelago';
  const isValleys = archetype === 'twin_valleys';
  const isOpenPlains = archetype === 'open_plains';

  // Scale factor relative to Medium (72×72).
  const scale = width / 72;
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const maxR = Math.min(cx, cy) - 2;

  // Radial band layout varied per seed and archetype.
  const rCenter =
    archetype === 'crossroads'
      ? Math.max(4.8, maxR * rng.float(0.24, 0.31))
      : archetype === 'open_plains'
        ? Math.max(4.5, maxR * rng.float(0.22, 0.28))
        : Math.max(4.0, maxR * rng.float(0.21, 0.26));
  const rSeaIn = rCenter + (isArchipelago ? 1.4 : 1.0);
  const rSeaOut = Math.min(
    maxR * (isArchipelago ? 0.48 : 0.44),
    rSeaIn + Math.max(2.6, maxR * (isArchipelago ? 0.21 : 0.16)),
  );
  const rHome = clamp(
    maxR * rng.float(0.67, 0.78),
    rSeaOut + (isArchipelago ? 4.2 : 3.8),
    maxR - 3.0,
  );
  const rExpansion = clamp(
    maxR * rng.float(0.6, 0.7),
    rSeaOut + 3.2,
    maxR - 3.2,
  );

  const sectorSpan = (Math.PI * 2) / playerCount;
  // Randomize orientation across the full 360° circle for ALL player counts (including 2P)
  // so every new seed places starting castles in genuinely fresh positions.
  const baseAngle = rng.float(0, Math.PI * 2);

  const playerFactions: FactionId[] = [];
  for (let i = 0; i < playerCount; i++) {
    playerFactions.push(
      config.players[i]?.faction ?? FACTIONS[i % FACTIONS.length],
    );
  }

  const expansionBiome = options.expansionBiome ?? rng.pick(SECONDARY_BIOMES);
  const centerBiome: TerrainType =
    options.centerBiome ??
    (archetype === 'twin_valleys'
      ? 'rough'
      : archetype === 'open_plains'
        ? 'grass'
        : rng.pick(['rough', 'grass', 'dirt', 'sand'] as const));

  // Initialize surface & underground tile grids.
  const surfaceLayer = createLayerGrid(width, height, 0, 'grass', true);
  const undergroundLayer = createLayerGrid(
    width,
    height,
    1,
    'rock',
    false,
    'cavern_wall',
  );

  const map: AdventureMap = {
    width,
    height,
    hasUnderground,
    seed: config.seed,
    mapTemplate: options.mapTemplate ?? 'random_generated',
    scenarioId: options.scenarioId,
    scenarioName: options.scenarioName,
    rmgArchetype: archetype,
    layers: [surfaceLayer, undergroundLayer],
    objects: {},
    grail: {
      coord: { x: Math.floor(cx), y: Math.floor(cy), layer: 0 },
      found: false,
    },
    totalObelisks: 0,
  };

  const b = new MapBuilder(map);

  // ---------------------------------------------------------------------------
  // 1. Sculpt Symmetric Surface Biomes & Archetype Macro-Geography
  // ---------------------------------------------------------------------------
  const causewayHalfWidth = width >= 108 ? 0.08 : 0.11;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = surfaceLayer[y][x];

      // Impassable map rim border.
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        tile.terrain = 'rock';
        tile.passable = false;
        tile.obstacleKind = 'mountain';
        continue;
      }

      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);

      const { sectorIndex, foldedAngle, relAngle } = foldSymmetricAngle(
        angle,
        baseAngle - sectorSpan * 0.5,
        playerCount,
      );
      const nCoordX = (r / Math.max(10, maxR)) * 5.2;
      const nCoordY = foldedAngle * 3.4;
      const nVal = noise.fbm(nCoordX + 3.1, nCoordY + 1.7, 3);
      const groveVal = forestNoise.fbm(nCoordX * 1.35 + 11.4, nCoordY * 1.35 + 5.1, 3);
      const coastJitter = (nVal - 0.5) * Math.max(1.8, maxR * 0.115);

      const playerFaction = playerFactions[sectorIndex];
      const homeBiome = getNativeTerrain(playerFaction);
      const absRel = Math.abs(relAngle);
      // Domain-warped organic biome boundary (eliminates straight radial pie-slice seams!)
      const biomeWarp =
        (forestNoise.fbm(nCoordX * 1.15 + 7.3, nCoordY * 1.35 + 2.9, 3) - 0.5) *
        sectorSpan *
        0.16;
      const inExpansionBand = absRel + biomeWarp > sectorSpan * 0.31;

      if (r <= rCenter + coastJitter * 0.72) {
        // Central Contested Treasure Zone (Zone 0)
        tile.terrain =
          hasNavigableSea && r > rCenter + coastJitter * 0.72 - 1.2 ? 'sand' : centerBiome;
        tile.passable = true;
        tile.zoneId = 0;
        const centerObstacleThreshold = isOpenPlains ? 0.85 : isValleys ? 0.70 : 0.75;
        if (r > 3.0 && r < rCenter - 1.5 && groveVal > centerObstacleThreshold) {
          tile.passable = false;
          tile.obstacleKind = isValleys && nVal > 0.65 ? 'mountain' : 'forest';
        }
      } else if (hasNavigableSea && r <= rSeaOut + coastJitter * 0.72) {
        // Navigable Sea Ring (Inner Sea has causeways; Archipelago is open ocean!)
        const rMidSea = (rSeaIn + rSeaOut) * 0.5;
        const onCauseway = !isArchipelago && absRel < causewayHalfWidth;
        const islandAngleDist = Math.abs(absRel - sectorSpan * 0.5);
        const islandRadius = Math.max(1.6, (rSeaOut - rSeaIn) * 0.40);
        const islandEdgeWarp = (groveVal - 0.5) * 1.1;
        const onTreasureIsland =
          width >= 72 &&
          Math.hypot(r - rMidSea, islandAngleDist * rMidSea) <= islandRadius + islandEdgeWarp;

        if (onCauseway) {
          tile.terrain = 'dirt';
          tile.passable = true;
          tile.zoneId = 0;
        } else if (onTreasureIsland) {
          tile.terrain = 'sand';
          tile.passable = true;
          tile.zoneId = 0;
        } else {
          tile.terrain = 'water';
          tile.passable = true;
          tile.zoneId = 0;
        }
      } else if (!hasNavigableSea && r <= rSeaOut + coastJitter * 0.72) {
        // Land-first mid-ring: Crossroads / Twin Valleys / Open Plains
        const expIndex =
          relAngle >= 0 ? sectorIndex : (sectorIndex + playerCount - 1) % playerCount;
        tile.terrain = inExpansionBand ? expansionBiome : homeBiome;
        tile.passable = true;
        tile.zoneId = inExpansionBand ? playerCount + 1 + expIndex : 0;

        // Scenic enchanted woodland/alpine tarn lakes in symmetric mid-ring pockets
        const lakeR = (rCenter + rSeaOut) * 0.54;
        const lakeAngleDist = Math.abs(absRel - sectorSpan * 0.22);
        const lakeDist = Math.hypot(r - lakeR, lakeAngleDist * lakeR);
        const lakeRad = width >= 54 ? clamp(1.5 * scale, 1.3, 2.5) : 0;
        if (lakeRad > 0 && lakeDist <= lakeRad + (groveVal - 0.5) * 0.85) {
          tile.terrain = 'water';
          tile.passable = true;
          tile.obstacleKind = undefined;
          continue;
        }

        if (isValleys) {
          // Rugged canyon ridge separating sectors with narrow guarded valley passes
          const valleyWall = Math.abs(absRel - sectorSpan * 0.28) * r;
          if (valleyWall + (nVal - 0.5) * 1.45 < 1.45 && absRel > 0.14) {
            tile.terrain = 'rock';
            tile.passable = false;
            tile.obstacleKind = 'mountain';
          } else if (valleyWall + (nVal - 0.5) * 1.45 < 2.25 && groveVal > 0.58 && absRel > 0.14) {
            // Forested foothill skirt hugging the canyon walls
            tile.passable = false;
            tile.obstacleKind = 'forest';
          }
        } else if (archetype === 'crossroads') {
          // Scenic mountain spurs & flanking groves along the crossroads highways
          const spurDist = Math.abs(absRel - sectorSpan * 0.24) * r;
          if (spurDist < 1.0 && nVal > 0.44 && absRel > 0.16) {
            tile.terrain = 'rock';
            tile.passable = false;
            tile.obstacleKind = 'mountain';
          } else if (spurDist < 2.1 && groveVal > 0.64 && absRel > 0.16) {
            tile.passable = false;
            tile.obstacleKind = 'forest';
          }
        } else if (isOpenPlains && groveVal > 0.81) {
          tile.passable = false;
          tile.obstacleKind = 'forest';
        }
      } else {
        // Outer Continents / Home Islands: Home Zones (1..N) & Expansion Zones (N+1..2N)
        const isCoast =
          hasNavigableSea && r < rSeaOut + coastJitter * 0.72 + 1.6;
        const expIndex =
          relAngle >= 0 ? sectorIndex : (sectorIndex + playerCount - 1) % playerCount;

        if (isArchipelago && r > maxR + coastJitter * 0.55 - 1.0) {
          // Outer ocean rim frames the island archipelago
          tile.terrain = 'water';
          tile.passable = true;
          tile.zoneId = 0;
          continue;
        }

        // Archipelago separates home islands from expansion islands with narrow winding straits
        const seamDist = Math.abs(absRel + biomeWarp * 0.5 - sectorSpan * 0.31) * r;
        const ridgeNoise = (nVal - 0.5) * 1.7;
        if (isArchipelago && seamDist + ridgeNoise < 1.35 && r > rSeaOut + 1.6 && r < maxR - 1.5) {
          tile.terrain = 'water';
          tile.passable = true;
          tile.zoneId = 0;
          continue;
        }

        if (inExpansionBand) {
          tile.terrain = isCoast ? 'sand' : expansionBiome;
          tile.zoneId = playerCount + 1 + expIndex;
        } else {
          tile.terrain = isCoast ? 'sand' : homeBiome;
          tile.zoneId = sectorIndex + 1;
        }
        tile.passable = true;

        // Sculpt archetype-specific borders, sweeping mountain ranges, and enchanted groves
        if (isOpenPlains) {
          if (r > maxR + coastJitter * 0.65) {
            tile.terrain = 'rock';
            tile.passable = false;
            tile.obstacleKind = 'mountain';
          } else if (groveVal > 0.79) {
            tile.passable = false;
            tile.obstacleKind = 'forest';
          }
        } else if (
          !isArchipelago &&
          seamDist + ridgeNoise < (isValleys ? 1.65 : 1.25) &&
          r > rSeaOut + 2.0 &&
          r < maxR - 1.2
        ) {
          tile.terrain = 'rock';
          tile.passable = false;
          tile.obstacleKind = 'mountain';
        } else if (r > maxR + coastJitter * 0.65) {
          tile.terrain = 'rock';
          tile.passable = false;
          tile.obstacleKind = 'mountain';
        } else if (!isCoast && (groveVal > (isValleys ? 0.66 : 0.71) || nVal > 0.80)) {
          tile.passable = false;
          tile.obstacleKind = nVal > (isValleys ? 0.75 : 0.81) ? 'mountain' : 'forest';
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Compute Anchor Coordinates for Every Zone
  // ---------------------------------------------------------------------------
  const playerAngles: number[] = [];
  const homeCenters: MapCoord[] = [];
  const expansionCenters: MapCoord[] = [];
  const causewayChokes: MapCoord[] = [];
  const shipyardLandCoords: MapCoord[] = [];
  const gateCoords: MapCoord[] = [];

  for (let i = 0; i < playerCount; i++) {
    const theta = baseAngle + i * sectorSpan;
    playerAngles.push(theta);

    const hc = polarToCoord(cx, cy, rHome, theta, width, height, 0);
    homeCenters.push(hc);

    const expTheta = theta + sectorSpan * 0.5;
    const ec = polarToCoord(cx, cy, rExpansion, expTheta, width, height, 0);
    expansionCenters.push(ec);

    const cw = polarToCoord(cx, cy, (rSeaIn + rSeaOut) * 0.5, theta, width, height, 0);
    causewayChokes.push(cw);

    // Clear generous starting pads around every home town & expansion town.
    const homePadR = Math.max(3.2, 4.5 * scale);
    b.carveCircle(hc.x, hc.y, homePadR, 0, getNativeTerrain(playerFactions[i]), i + 1, true);
    b.carveCircle(
      ec.x,
      ec.y,
      Math.max(2.6, 3.6 * scale),
      0,
      expansionBiome,
      playerCount + 1 + i,
      true,
    );
  }

  // Clear central sanctuary pad.
  const centerCoord: MapCoord = {
    x: Math.round(cx),
    y: Math.round(cy),
    layer: 0,
  };
  b.carveCircle(
    centerCoord.x,
    centerCoord.y,
    Math.max(2.8, rCenter * 0.65),
    0,
    centerBiome,
    0,
    false,
  );

  // ---------------------------------------------------------------------------
  // 3. Sculpt Symmetric Underground Cavern Layer (Layer 1)
  // ---------------------------------------------------------------------------
  const undCenter: MapCoord = {
    x: Math.round(cx),
    y: Math.round(cy),
    layer: 1,
  };

  if (hasUnderground) {
    const undVaultR = Math.max(3.2, rCenter * 0.85);
    const undChamberR = Math.max(3.5, Math.min(9.5, width * 0.095));

    // Carve central underground vault with organic cavern edges.
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const { foldedAngle } = foldSymmetricAngle(
          angle,
          baseAngle - sectorSpan * 0.5,
          playerCount,
        );
        const jitter =
          (undNoise.fbm((r / Math.max(10, maxR)) * 6, foldedAngle * 4, 2) - 0.5) *
          2.2;

        if (r <= undVaultR + jitter) {
          const t = undergroundLayer[y][x];
          t.terrain = r > undVaultR - 0.9 && jitter > 0.35 ? 'lava' : 'subterranean';
          t.passable = true;
          t.obstacleKind = undefined;
          t.zoneId = 0;
        }
      }
    }

    // Carve each player's underground chamber & tunnel to the central vault.
    for (let i = 0; i < playerCount; i++) {
      const theta = playerAngles[i];
      const gateR = clamp(rHome - Math.max(2.5, 4.5 * scale), rSeaOut + 2.2, rHome - 1.5);
      const gc = polarToCoord(cx, cy, gateR, theta + sectorSpan * 0.12, width, height, 0);
      gateCoords.push(gc);

      b.carveCircle(gc.x, gc.y, undChamberR, 1, 'subterranean', i + 1, false);
      b.carveCorridor(gc, undCenter, 1, 'subterranean', width >= 72 ? 2 : 1, 'dirt', true);
    }

    // Carve ring tunnels connecting adjacent underground chambers on Medium+.
    if (width >= 72) {
      for (let i = 0; i < playerCount; i++) {
        const next = (i + 1) % playerCount;
        b.carveCorridor(
          gateCoords[i],
          gateCoords[next],
          1,
          'subterranean',
          1,
          'none',
          true,
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Carve Choke Points & Primary Road Network
  // ---------------------------------------------------------------------------
  const homeToExpChokes: MapCoord[] = [];
  for (let i = 0; i < playerCount; i++) {
    const hc = homeCenters[i];
    const ec = expansionCenters[i];
    const prevEc = expansionCenters[(i + playerCount - 1) % playerCount];
    const cw = causewayChokes[i];
    const homeBiome = getNativeTerrain(playerFactions[i]);

    // Road: Home Town -> Causeway -> Central Sanctuary
    // (Archipelago preserves open ocean channels so ships & monoliths link islands.)
    if (!isArchipelago) {
      b.carveCorridor(hc, cw, 0, homeBiome, 1, 'cobblestone', false);
      b.carveCorridor(cw, centerCoord, 0, 'dirt', 1, 'cobblestone', true);
    }

    // Road: Home Town -> Both neighboring Expansion Zones (carving mountain choke!)
    const choke1: MapCoord = {
      x: Math.round((hc.x + ec.x) * 0.5),
      y: Math.round((hc.y + ec.y) * 0.5),
      layer: 0,
    };
    homeToExpChokes.push(choke1);
    if (!isArchipelago) {
      b.carveCorridor(hc, choke1, 0, homeBiome, 1, 'cobblestone', false);
      b.carveCorridor(choke1, ec, 0, expansionBiome, 1, 'cobblestone', false);
    }

    const choke2: MapCoord = {
      x: Math.round((hc.x + prevEc.x) * 0.5),
      y: Math.round((hc.y + prevEc.y) * 0.5),
      layer: 0,
    };
    if (!isArchipelago) {
      b.carveCorridor(hc, choke2, 0, homeBiome, 1, 'dirt', false);
      b.carveCorridor(choke2, prevEc, 0, expansionBiome, 1, 'dirt', false);
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Place Symmetric Player Home Zone Templates (Identical Value & Guards!)
  // ---------------------------------------------------------------------------
  // Pre-roll shared symmetric guard creatures, spells, skills, and artifacts
  // so every player faces IDENTICAL difficulty and receives IDENTICAL value!
  const sawmillGuardCreature = pickNeutralGuardCreature(rng, 1, 2, 0.15);
  const sawmillGuardCount = computeGuardCount(sawmillGuardCreature, 420, difficulty);
  const oreGuardCreature = pickNeutralGuardCreature(rng, 1, 2, 0.15);
  const oreGuardCount = computeGuardCount(oreGuardCreature, 450, difficulty);
  const preciousGuardCreature = pickNeutralGuardCreature(rng, 2, 3, 0.25);
  const preciousGuardCount = computeGuardCount(preciousGuardCreature, 1150, difficulty);
  const goldMineGuardCreature = pickNeutralGuardCreature(rng, 3, 4, 0.35);
  const goldMineGuardCount = computeGuardCount(goldMineGuardCreature, 2400, difficulty);
  const homeArtGuardCreature = pickNeutralGuardCreature(rng, 2, 3, 0.25);
  const homeArtGuardCount = computeGuardCount(homeArtGuardCreature, 1400, difficulty);
  const chokeGuardCreature = pickNeutralGuardCreature(rng, 3, 4, 0.35);
  const chokeGuardCount = computeGuardCount(chokeGuardCreature, 2800, difficulty);
  const causewayGuardCreature = pickNeutralGuardCreature(rng, 5, 6, 0.4);
  const causewayGuardCount = computeGuardCount(causewayGuardCreature, 7500, difficulty);

  const homeShrine1Spell = pickSpellId(rng, 1);
  const homeShrine2Spell = pickSpellId(rng, 2);
  const homeWitchSkill = pickWitchHutSkill(rng);

  // Scarcity-adjusted resource piles & treasure chests per home zone.
  const basePileCount = width <= 36 ? 4 : width <= 72 ? 6 : width <= 108 ? 8 : 10;
  const homePileCount = Math.max(
    2,
    Math.round(basePileCount * scarcityCfg.mapResourceDensity),
  );
  const baseChestCount = width <= 36 ? 2 : width <= 72 ? 3 : width <= 108 ? 4 : 5;
  const homeChestCount = Math.max(
    1,
    Math.round(baseChestCount * scarcityCfg.treasureDensity),
  );

  // Shared pile template so all players get the same resource mix & amounts.
  const homePileSpecs: Array<{ resource: ResourceType; amount: number; offset: PolarPoint }> =
    [];
  const pileResources: ResourceType[] = [
    'gold',
    'wood',
    'ore',
    'gold',
    'mercury',
    'sulfur',
    'crystal',
    'gems',
    'gold',
    'wood',
    'ore',
    'gems',
  ];
  for (let k = 0; k < homePileCount; k++) {
    const res = pileResources[k % pileResources.length];
    const baseAmt =
      res === 'gold'
        ? rng.int(5, 9) * 100
        : res === 'wood' || res === 'ore'
          ? rng.int(5, 8)
          : rng.int(3, 5);
    const amount =
      res === 'gold'
        ? Math.max(300, Math.round((baseAmt * scarcityCfg.mapResourceDensity) / 100) * 100)
        : Math.max(2, Math.round(baseAmt * scarcityCfg.mapResourceDensity));
    homePileSpecs.push({
      resource: res,
      amount,
      offset: {
        r: rng.float(Math.max(2.4, 3.0 * scale), Math.max(4.5, 9.5 * scale)),
        dAngle: rng.float(-sectorSpan * 0.24, sectorSpan * 0.24),
      },
    });
  }

  const homeChestOffsets: Array<{ tier: 1 | 2 | 3; offset: PolarPoint }> = [];
  for (let k = 0; k < homeChestCount; k++) {
    homeChestOffsets.push({
      tier: (k % 2 === 0 ? 1 : 2) as 1 | 2,
      offset: {
        r: rng.float(Math.max(2.6, 3.5 * scale), Math.max(5.0, 10.5 * scale)),
        dAngle: rng.float(-sectorSpan * 0.24, sectorSpan * 0.24),
      },
    });
  }

  // Pick shared rarity tiers for home artifacts (each player gets distinct IDs of same rarity!).
  const homeArtifactRarities: ArtifactRarity[] =
    width <= 36 ? ['treasure'] : width <= 72 ? ['treasure', 'minor'] : ['treasure', 'minor', 'minor'];

  // Place guarded object helper: places object at `coord`, and a neutral guard
  // on the adjacent tile closest to `townCoord` so the guard protects it cleanly.
  const placeGuarded = (
    preferred: MapCoord,
    townCoord: MapCoord,
    zoneId: number,
    placeFn: (c: MapCoord) => void,
    guardCreature: ReturnType<typeof pickNeutralGuardCreature>,
    guardCount: number,
    fallbackTerrain: TerrainType,
  ): MapCoord | null => {
    const spot = b.findFreeLandTile(preferred, Math.max(4, Math.round(6 * scale)), {
      zoneId,
      avoidRoads: true,
    }) ?? b.findFreeLandTile(preferred, Math.max(5, Math.round(8 * scale)), { avoidRoads: false });
    if (!spot) return null;
    placeFn(spot);
    const st = b.tile(spot.x, spot.y, spot.layer);
    if (st) st.zoneId = zoneId;

    // Find adjacent tile closest to townCoord for the guard.
    let bestGuard: MapCoord | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const gx = spot.x + dx;
        const gy = spot.y + dy;
        const gt = b.tile(gx, gy, spot.layer);
        if (
          !gt ||
          !gt.passable ||
          gt.terrain === 'water' ||
          gt.terrain === 'rock' ||
          gt.objectId
        ) {
          continue;
        }
        const d = dist(gx, gy, townCoord.x, townCoord.y);
        if (d < bestD) {
          bestD = d;
          bestGuard = { x: gx, y: gy, layer: spot.layer };
        }
      }
    }
    if (bestGuard) {
      b.placeNeutralStack(bestGuard, guardCreature, guardCount, 'aggressive');
      const gt = b.tile(bestGuard.x, bestGuard.y, bestGuard.layer);
      if (gt) gt.zoneId = zoneId;
    } else {
      // Ensure spot is reachable anyway
      b.carveCorridor(townCoord, spot, spot.layer, fallbackTerrain, 0, 'none', false);
    }
    return spot;
  };

  for (let i = 0; i < playerCount; i++) {
    const theta = playerAngles[i];
    const hc = homeCenters[i];
    const faction = playerFactions[i];
    const homeBiome = getNativeTerrain(faction);
    const zoneId = i + 1;
    const ownerId = `player_${i}`;

    // 5a. Starting Town
    b.placeObject({
      id: `obj_town_${i}`,
      type: 'town',
      coord: hc,
      name: getTownName(faction, i),
      ownerId,
      data: { townId: `town_${i}` },
      fallbackTerrain: homeBiome,
    });

    // Place Subterranean Gate early as a fixed anchor so mines/piles never collide with it.
    if (hasUnderground && gateCoords[i]) {
      const gc = gateCoords[i];
      b.placeSubterraneanGatePair(gc.x, gc.y, homeBiome);
      b.carveCorridor(hc, gc, 0, homeBiome, 1, 'dirt', false);
    }

    // Helper for placing rotated local offsets inside this player's home zone.
    const localCoord = (radialOffset: number, angularFrac: number): MapCoord =>
      polarToCoord(
        cx,
        cy,
        clamp(rHome + radialOffset, rSeaOut + 2.2, maxR - 2.0),
        theta + sectorSpan * angularFrac,
        width,
        height,
        0,
      );

    // 5b. Sawmill & Ore Pit (always guaranteed close to town with road access!)
    const sawPref = localCoord(-Math.max(2.0, 3.5 * scale), -0.11);
    const sawSpot = placeGuarded(
      sawPref,
      hc,
      zoneId,
      (c) => b.placeMine(c, 'wood', null, homeBiome),
      sawmillGuardCreature,
      sawmillGuardCount,
      homeBiome,
    );
    if (sawSpot) b.carveCorridor(hc, sawSpot, 0, homeBiome, 1, 'dirt', false);

    const orePref = localCoord(-Math.max(2.0, 3.5 * scale), 0.11);
    const oreSpot = placeGuarded(
      orePref,
      hc,
      zoneId,
      (c) => b.placeMine(c, 'ore', null, homeBiome),
      oreGuardCreature,
      oreGuardCount,
      homeBiome,
    );
    if (oreSpot) b.carveCorridor(hc, oreSpot, 0, homeBiome, 1, 'dirt', false);

    // 5c. 4 Matched Precious Mines (Mercury, Sulfur, Crystal, Gems)
    const preciousSlots: Array<[number, number]> = [
      [Math.max(1.8, 3.6 * scale), -0.18],
      [Math.max(1.8, 3.6 * scale), 0.18],
      [-Math.max(1.0, 2.5 * scale), -0.22],
      [-Math.max(1.0, 2.5 * scale), 0.22],
    ];
    for (let m = 0; m < PRECIOUS_RESOURCES.length; m++) {
      const [ro, af] = preciousSlots[m];
      const pref = localCoord(ro, af);
      const mSpot = placeGuarded(
        pref,
        hc,
        zoneId,
        (c) => b.placeMine(c, PRECIOUS_RESOURCES[m], null, homeBiome),
        preciousGuardCreature,
        preciousGuardCount,
        homeBiome,
      );
      if (mSpot) b.carveCorridor(hc, mSpot, 0, homeBiome, 0, 'none', false);
    }

    // 5d. Home Gold Mine
    const goldPref = localCoord(Math.max(2.4, 5.2 * scale), 0.0);
    const goldSpot = placeGuarded(
      goldPref,
      hc,
      zoneId,
      (c) => b.placeMine(c, 'gold', null, homeBiome),
      goldMineGuardCreature,
      goldMineGuardCount,
      homeBiome,
    );
    if (goldSpot) b.carveCorridor(hc, goldSpot, 0, homeBiome, 0, 'none', false);

    // Extra symmetric precious mine on Abundant scarcity (Medium+)
    if (config.resourceScarcity === 'abundant' && width >= 72) {
      const bonusPref = localCoord(Math.max(2.8, 6.2 * scale), -0.09);
      placeGuarded(
        bonusPref,
        hc,
        zoneId,
        (c) => b.placeMine(c, 'gems', null, homeBiome),
        preciousGuardCreature,
        preciousGuardCount,
        homeBiome,
      );
    }

    // 5e. Faction Creature Dwellings
    const dwellingTiers: CreatureTier[] = width <= 36 ? [1, 2] : [1, 3, 4];
    const dwellingAngles = [-0.07, 0.08, -0.15];
    for (let d = 0; d < dwellingTiers.length; d++) {
      const tier = dwellingTiers[d];
      const cid = getFactionCreatureByTier(faction, tier, false);
      const dPref = localCoord(
        d === 0 ? -Math.max(1.5, 2.2 * scale) : Math.max(1.5, 3.0 * scale),
        dwellingAngles[d],
      );
      const spot = b.findFreeLandTile(dPref, Math.max(4, Math.round(5 * scale)), {
        zoneId,
      });
      if (spot) b.placeDwelling(spot, cid, homeBiome);
    }

    // 5f. Resource Piles & Treasure Chests (Scarcity-Scaled Symmetrically)
    for (const spec of homePileSpecs) {
      const pCoord = polarToCoord(
        hc.x,
        hc.y,
        spec.offset.r,
        theta + spec.offset.dAngle + Math.PI,
        width,
        height,
        0,
      );
      const spot = b.findFreeLandTile(pCoord, Math.max(4, Math.round(6 * scale)), {
        zoneId,
      });
      if (spot) b.placeResourcePile(spot, spec.resource, spec.amount, homeBiome);
    }

    for (const chest of homeChestOffsets) {
      const cCoord = polarToCoord(
        hc.x,
        hc.y,
        chest.offset.r,
        theta + chest.offset.dAngle,
        width,
        height,
        0,
      );
      const spot = b.findFreeLandTile(cCoord, Math.max(4, Math.round(6 * scale)), {
        zoneId,
      });
      if (spot) {
        b.placeTreasureChest(spot, chest.tier, scarcityCfg.treasureDensity, homeBiome);
      }
    }

    // 5g. Utility Adventure Buildings (Shrines, Learning Stone, Windmill, Well, Observatory, etc.)
    const homeStructures: Array<{
      type:
        | 'windmill'
        | 'water_wheel'
        | 'magic_well'
        | 'learning_stone'
        | 'shrine_1'
        | 'shrine_2'
        | 'witch_hut'
        | 'campfire'
        | 'observation_tower'
        | 'stables'
        | 'arena'
        | 'mercenary_camp'
        | 'obelisk';
      name: string;
      rOff: number;
      aOff: number;
    }> = [
      { type: 'magic_well', name: 'Magic Well', rOff: -1.5, aOff: -0.05 },
      { type: 'windmill', name: 'Windmill', rOff: 1.5, aOff: -0.14 },
      { type: 'learning_stone', name: 'Learning Stone', rOff: -2.2, aOff: 0.16 },
      { type: 'shrine_1', name: 'Shrine of Magic Incantation', rOff: 1.2, aOff: 0.14 },
      { type: 'campfire', name: 'Campfire', rOff: -1.2, aOff: -0.18 },
      { type: 'observation_tower', name: 'Redwood Observatory', rOff: -3.2 * scale, aOff: 0.05 },
      { type: 'obelisk', name: 'Obelisk', rOff: 2.5 * scale, aOff: -0.20 },
    ];
    if (width >= 72) {
      homeStructures.push(
        { type: 'water_wheel', name: 'Water Wheel', rOff: -3.8 * scale, aOff: -0.15 },
        { type: 'shrine_2', name: 'Shrine of Magic Gesture', rOff: 3.4 * scale, aOff: 0.21 },
        { type: 'witch_hut', name: 'Witch Hut', rOff: 3.8 * scale, aOff: -0.08 },
        { type: 'stables', name: 'Stables', rOff: -2.0 * scale, aOff: 0.04 },
        { type: 'mercenary_camp', name: 'Mercenary Camp', rOff: 4.5 * scale, aOff: 0.10 },
      );
    }
    if (width >= 108) {
      homeStructures.push({
        type: 'arena',
        name: 'Arena',
        rOff: 5.5 * scale,
        aOff: -0.16,
      });
    }

    for (const st of homeStructures) {
      const pref = localCoord(st.rOff, st.aOff);
      const spot = b.findFreeLandTile(pref, Math.max(4, Math.round(6 * scale)), {
        zoneId,
      });
      if (!spot) continue;
      const data =
        st.type === 'shrine_1'
          ? { spellId: homeShrine1Spell }
          : st.type === 'shrine_2'
            ? { spellId: homeShrine2Spell }
            : st.type === 'witch_hut'
              ? { skillId: homeWitchSkill }
              : st.type === 'campfire'
                ? {
                    goldAmount: Math.round(500 * scarcityCfg.mapResourceDensity),
                    secondaryResourceType: 'wood' as ResourceType,
                    secondaryResourceAmount: Math.max(
                      3,
                      Math.round(5 * scarcityCfg.mapResourceDensity),
                    ),
                  }
                : {};
      b.placeObject({
        type: st.type,
        coord: spot,
        name: st.name,
        data,
        fallbackTerrain: homeBiome,
      });
    }

    // 5h. Home Zone Guarded Artifacts
    for (let a = 0; a < homeArtifactRarities.length; a++) {
      const artId = pickArtifactId(rng, homeArtifactRarities[a]);
      const aPref = localCoord(
        (a % 2 === 0 ? 2.5 : -2.5) * scale,
        a === 0 ? 0.23 : -0.23,
      );
      placeGuarded(
        aPref,
        hc,
        zoneId,
        (c) => b.placeArtifact(c, artId, homeBiome),
        homeArtGuardCreature,
        homeArtGuardCount,
        homeBiome,
      );
    }

    // 5i. Coastal Shipyard + Free Starter Boat + Lighthouse on navigable sea archetypes
    if (hasNavigableSea) {
      const shorePref = polarToCoord(
        cx,
        cy,
        rSeaOut + 1.2,
        theta - sectorSpan * 0.14,
        width,
        height,
        0,
      );
      const shoreLand = b.findFreeLandTile(shorePref, 6);
      if (shoreLand) {
        b.placeObject({
          type: 'shipyard',
          coord: shoreLand,
          name: 'Shipyard',
          data: {},
          fallbackTerrain: 'sand',
        });
        b.carveCorridor(hc, shoreLand, 0, homeBiome, 0, 'dirt', false);
        shipyardLandCoords.push(shoreLand);

        // Spawn a ready starter boat on adjacent water tile!
        const boatWater = b.findFreeWaterTile(shoreLand, 5, true);
        if (boatWater) {
          b.placeObject({
            type: 'boat',
            coord: boatWater,
            name: 'Boat',
            data: { boatHeroId: null },
          });
        }
      }

      // Coastal Lighthouse
      const lhPref = polarToCoord(
        cx,
        cy,
        rSeaOut + 1.4,
        theta + sectorSpan * 0.14,
        width,
        height,
        0,
      );
      const lhSpot = b.findFreeLandTile(lhPref, 5);
      if (lhSpot) {
        b.placeObject({
          type: 'lighthouse',
          coord: lhSpot,
          name: 'Lighthouse',
          data: {},
          fallbackTerrain: 'sand',
        });
      }
    } else {
      // Land-first archetypes place a strategic Observation Tower overlooking the center
      const towerPref = polarToCoord(
        cx,
        cy,
        rSeaOut + 1.4,
        theta + sectorSpan * 0.14,
        width,
        height,
        0,
      );
      const towerSpot = b.findFreeLandTile(towerPref, 5);
      if (towerSpot) {
        b.placeObject({
          type: 'observation_tower',
          coord: towerSpot,
          name: 'Observation Tower',
          data: {},
          fallbackTerrain: homeBiome,
        });
      }
    }

    // 5k. Guarded Choke Points (Home -> Expansion & Causeway -> Center — neutral border zone 0)
    if (!isArchipelago) {
      const expChoke = homeToExpChokes[i];
      if (expChoke) {
        const spot = b.findFreeLandTile(expChoke, 2);
        if (spot) {
          b.setZone(spot.x, spot.y, 0, 0);
          b.placeNeutralStack(spot, chokeGuardCreature, chokeGuardCount, 'hostile', true);
        }
      }
      const cwChoke = causewayChokes[i];
      if (cwChoke) {
        const spot = b.findFreeLandTile(cwChoke, 2);
        if (spot) {
          b.setZone(spot.x, spot.y, 0, 0);
          b.placeNeutralStack(
            spot,
            causewayGuardCreature,
            causewayGuardCount,
            'savage',
            true,
          );
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Populate Symmetric Expansion Zones (Neutral Towns, Banks, Monoliths, Keys)
  // ---------------------------------------------------------------------------
  const bankCycle: CreatureBankType[] = [
    'griffin_conservatory',
    'crypt',
    'dwarven_treasury',
    'naga_bank',
  ];
  const primaryKeyColor: BorderGuardColor = BORDER_GUARD_COLORS[0]; // light_blue
  const expShrine3Spell = pickSpellId(rng, 3);
  const expBankType = bankCycle[rng.int(0, bankCycle.length - 1)];

  for (let i = 0; i < playerCount; i++) {
    const ec = expansionCenters[i];
    const expTheta = playerAngles[i] + sectorSpan * 0.5;
    const expZoneId = playerCount + 1 + i;

    // Neutral Expansion Town on Medium+, or Guarded Garrison on Small
    if (width >= 72 || playerCount <= 4) {
      const neutralFaction: FactionId = FACTIONS[(playerCount + i) % FACTIONS.length];
      b.placeObject({
        id: `obj_town_neutral_${i}`,
        type: 'town',
        coord: ec,
        name: getTownName(neutralFaction, playerCount + i),
        ownerId: null,
        data: { townId: `town_neutral_${i}` },
        fallbackTerrain: expansionBiome,
      });
    } else {
      b.placeObject({
        type: 'garrison',
        coord: ec,
        name: 'Border Garrison',
        ownerId: null,
        data: {
          garrisonArmy: [
            { creatureId: 'halberdier', count: 25 },
            { creatureId: 'marksman', count: 15 },
            null,
            null,
            null,
            null,
            null,
          ],
        },
        fallbackTerrain: expansionBiome,
      });
    }

    const expLocal = (rOff: number, aOff: number): MapCoord =>
      polarToCoord(
        cx,
        cy,
        clamp(rExpansion + rOff, rSeaOut + 2.5, maxR - 2.2),
        expTheta + sectorSpan * aOff,
        width,
        height,
        0,
      );

    // Creature Bank
    const bankSpot = b.findFreeLandTile(
      expLocal(2.2 * scale, -0.07),
      Math.max(4, Math.round(6 * scale)),
    );
    if (bankSpot) {
      const bank = buildCreatureBankData(expBankType, rng, difficulty);
      b.placeObject({
        type: 'creature_bank',
        coord: bankSpot,
        name: bank.name,
        data: bank.data,
        fallbackTerrain: expansionBiome,
      });
    }

    // Expansion Gold Mine
    const expGoldSpot = b.findFreeLandTile(
      expLocal(-2.2 * scale, 0.06),
      Math.max(4, Math.round(5 * scale)),
    );
    if (expGoldSpot) {
      b.placeMine(expGoldSpot, 'gold', null, expansionBiome);
    }

    // Shrine L3
    const s3Spot = b.findFreeLandTile(expLocal(2.6 * scale, 0.08), 5);
    if (s3Spot) {
      b.placeObject({
        type: 'shrine_3',
        coord: s3Spot,
        name: 'Shrine of Magic Thought',
        data: { spellId: expShrine3Spell },
        fallbackTerrain: expansionBiome,
      });
    }

    // Trading Post & Tavern on Medium+
    if (width >= 72) {
      const tpSpot = b.findFreeLandTile(expLocal(-1.8 * scale, -0.08), 5);
      if (tpSpot) {
        b.placeObject({
          type: 'trading_post',
          coord: tpSpot,
          name: 'Trading Post',
          data: {},
          fallbackTerrain: expansionBiome,
        });
      }
    }

    // Keymaster Tent (unlocks Central Border Guard vault!)
    const kmSpot = b.findFreeLandTile(expLocal(3.2 * scale, 0.0), 5);
    if (kmSpot) {
      b.placeKeymasterTent(kmSpot, primaryKeyColor, expansionBiome);
    }

    // Two-Way Monolith linking all expansion zones around the ring (channel 0)
    const monoSpot = b.findFreeLandTile(expLocal(3.8 * scale, -0.05), 5);
    if (monoSpot) {
      b.placeTwoWayMonolith(monoSpot, 0, expansionBiome);
    }

    // Expansion Artifact + Obelisk
    const expArtSpot = b.findFreeLandTile(expLocal(-3.0 * scale, 0.0), 5);
    if (expArtSpot) {
      b.placeArtifact(expArtSpot, pickArtifactId(rng, 'minor'), expansionBiome);
    }
    const obSpot = b.findFreeLandTile(expLocal(1.4 * scale, 0.11), 5);
    if (obSpot) {
      b.placeObject({
        type: 'obelisk',
        coord: obSpot,
        name: 'Obelisk',
        data: {},
        fallbackTerrain: expansionBiome,
      });
    }

    // Keep expansion zone tagged cleanly.
    const ect = b.tile(ec.x, ec.y, 0);
    if (ect) ect.zoneId = expZoneId;
  }

  // ---------------------------------------------------------------------------
  // 7. Populate Mid-Ring (Inner Sea / Archipelago OR Contested Land Approaches)
  // ---------------------------------------------------------------------------
  const rMidSea = (rSeaIn + rSeaOut) * 0.5;
  if (hasNavigableSea) {
    for (let i = 0; i < playerCount; i++) {
      const theta = playerAngles[i];
      const wpPref = polarToCoord(cx, cy, rMidSea, theta + sectorSpan * 0.24, width, height, 0);
      const wpSpot = b.findFreeWaterTile(wpPref, 4);
      if (wpSpot) {
        b.placeObject({
          type: 'whirlpool',
          coord: wpSpot,
          name: 'Whirlpool',
          data: {},
        });
      }

      const scPref = polarToCoord(cx, cy, rMidSea, theta - sectorSpan * 0.24, width, height, 0);
      const scSpot = b.findFreeWaterTile(scPref, 4);
      if (scSpot) {
        b.placeObject({
          type: 'sea_chest',
          coord: scSpot,
          name: 'Sea Chest',
          data: {
            goldAmount: Math.round(1500 * scarcityCfg.treasureDensity),
            artifactId: pickArtifactId(rng, 'treasure'),
          },
        });
      }

      const flPref = polarToCoord(cx, cy, rMidSea, theta + sectorSpan * 0.35, width, height, 0);
      const flSpot = b.findFreeWaterTile(flPref, 4);
      if (flSpot) {
        b.placeObject({
          type: 'flotsam',
          coord: flSpot,
          name: 'Flotsam',
          data: {
            goldAmount: Math.round(500 * scarcityCfg.mapResourceDensity),
            secondaryResourceType: 'wood',
            secondaryResourceAmount: Math.max(3, Math.round(5 * scarcityCfg.mapResourceDensity)),
          },
        });
      }

      // Treasure Island reward (Medium+)
      if (width >= 72) {
        const islCenter = polarToCoord(
          cx,
          cy,
          rMidSea,
          theta + sectorSpan * 0.5,
          width,
          height,
          0,
        );
        const islSpot = b.findFreeLandTile(islCenter, 2);
        if (islSpot) {
          b.placeArtifact(islSpot, pickArtifactId(rng, 'major'), 'sand');
        }
      }
    }
  } else {
    // Land-first archetypes feature symmetric crossroads/valley skirmish treasures
    for (let i = 0; i < playerCount; i++) {
      const theta = playerAngles[i];
      const chestPref = polarToCoord(cx, cy, rMidSea, theta - sectorSpan * 0.16, width, height, 0);
      const chestSpot = b.findFreeLandTile(chestPref, 4, { avoidRoads: true });
      if (chestSpot) {
        b.placeTreasureChest(chestSpot, 2, scarcityCfg.treasureDensity, centerBiome);
      }

      if (width >= 72) {
        const artPref = polarToCoord(cx, cy, rMidSea, theta + sectorSpan * 0.18, width, height, 0);
        const artSpot = b.findFreeLandTile(artPref, 4, { avoidRoads: true });
        if (artSpot) {
          b.placeArtifact(artSpot, pickArtifactId(rng, 'minor'), centerBiome);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Populate Contested Central Treasure Zone (Zone 0 — Jebus Cross Heart)
  // ---------------------------------------------------------------------------
  const utopia = buildCreatureBankData('dragon_utopia', rng, difficulty);
  b.placeObject({
    type: 'dragon_utopia',
    coord: centerCoord,
    name: utopia.name,
    data: utopia.data,
    fallbackTerrain: centerBiome,
  });

  // Ring of high-value treasure, relic artifacts, Border Guard alcove & One-Way exit
  const centerRingR = Math.max(2.0, rCenter * 0.55);
  for (let i = 0; i < playerCount; i++) {
    const theta = playerAngles[i];
    const artSpot = b.findFreeLandTile(
      polarToCoord(cx, cy, centerRingR, theta + sectorSpan * 0.25, width, height, 0),
      3,
    );
    if (artSpot) {
      b.placeArtifact(artSpot, pickArtifactId(rng, 'major'), centerBiome);
    }

    const goldSpot = b.findFreeLandTile(
      polarToCoord(cx, cy, centerRingR, theta - sectorSpan * 0.25, width, height, 0),
      3,
    );
    if (goldSpot) {
      b.placeResourcePile(
        goldSpot,
        'gold',
        Math.round(2500 * scarcityCfg.mapResourceDensity),
        centerBiome,
      );
    }
  }

  // Border Guard + Relic Vault in Center (unlocked by Expansion Keymaster Tent!)
  const bgSpot = b.findFreeLandTile(
    { x: Math.round(cx), y: Math.round(cy - Math.max(2, rCenter * 0.4)), layer: 0 },
    3,
  );
  if (bgSpot) {
    b.placeBorderGuard(bgSpot, primaryKeyColor, centerBiome);
    const relicSpot = b.findFreeLandTile(
      { x: bgSpot.x, y: Math.max(2, bgSpot.y - 1), layer: 0 },
      2,
    );
    if (relicSpot) {
      b.placeArtifact(relicSpot, pickArtifactId(rng, 'relic'), centerBiome);
    }
  }

  // One-Way Monolith Pair: launches from outer expansion flank into the Center edge (on Medium+)
  if (width >= 72) {
    const owIn = b.findFreeLandTile(
      polarToCoord(cx, cy, rExpansion + 3, playerAngles[0] + sectorSpan * 0.5, width, height, 0),
      5,
    );
    const owOut = b.findFreeLandTile(
      polarToCoord(cx, cy, rCenter - 1.5, playerAngles[0], width, height, 0),
      3,
    );
    if (owIn && owOut) {
      b.placeOneWayMonolithPair(owIn, owOut, 1, centerBiome);
    }
  }

  // ---------------------------------------------------------------------------
  // 9. Populate Underground Chambers & Deep Vault (Layer 1)
  // ---------------------------------------------------------------------------
  if (hasUnderground) {
    // Central Underground Vault: Dragon Utopia + Relic Artifacts + Two-Way Monolith
    const deepUtopia = buildCreatureBankData('dragon_utopia', rng, difficulty);
    b.placeObject({
      type: 'dragon_utopia',
      coord: undCenter,
      name: 'Subterranean Dragon Utopia',
      data: deepUtopia.data,
      fallbackTerrain: 'subterranean',
    });

    const undGuardCreature = pickNeutralGuardCreature(rng, 4, 5, 0.35);
    const undGuardCount = computeGuardCount(undGuardCreature, 4200, difficulty);

    for (let i = 0; i < playerCount; i++) {
      const gc = gateCoords[i];
      if (!gc) continue;
      const undGate: MapCoord = { x: gc.x, y: gc.y, layer: 1 };

      // Rich Underground Gold Mine
      const uGold = b.findFreeLandTile(undGate, 5, { minDistFromCenter: 2 });
      if (uGold) b.placeMine(uGold, 'gold', null, 'subterranean');

      // Precious Crystal/Gems Mine
      const uRare = b.findFreeLandTile(undGate, 6, { minDistFromCenter: 2 });
      if (uRare) {
        b.placeMine(uRare, i % 2 === 0 ? 'crystal' : 'gems', null, 'subterranean');
      }

      // Underground Creature Bank (Dwarven Treasury)
      const uBankSpot = b.findFreeLandTile(undGate, 6, { minDistFromCenter: 2 });
      if (uBankSpot) {
        const bank = buildCreatureBankData('dwarven_treasury', rng, difficulty);
        b.placeObject({
          type: 'creature_bank',
          coord: uBankSpot,
          name: bank.name,
          data: bank.data,
          fallbackTerrain: 'subterranean',
        });
      }

      // Underground Artifact & Resource Pile
      const uArt = b.findFreeLandTile(undGate, 6, { minDistFromCenter: 2 });
      if (uArt) b.placeArtifact(uArt, pickArtifactId(rng, 'major'), 'subterranean');

      const uPile = b.findFreeLandTile(undGate, 5, { minDistFromCenter: 1 });
      if (uPile) {
        b.placeResourcePile(
          uPile,
          'gems',
          Math.max(3, Math.round(5 * scarcityCfg.mapResourceDensity)),
          'subterranean',
        );
      }

      // Tunnel choke guard between player's underground chamber and central vault (neutral zone 0)
      const midTunnel: MapCoord = {
        x: Math.round((gc.x + undCenter.x) * 0.5),
        y: Math.round((gc.y + undCenter.y) * 0.5),
        layer: 1,
      };
      const tGuard = b.findFreeLandTile(midTunnel, 2);
      if (tGuard) {
        b.setZone(tGuard.x, tGuard.y, 1, 0);
        b.placeNeutralStack(tGuard, undGuardCreature, undGuardCount, 'hostile', true);
      }
    }

    // Two-Way Monolith inside Underground Central Vault (channel 2) linking to a Center surface tile
    const undMono = b.findFreeLandTile(undCenter, 4, { minDistFromCenter: 2 });
    const surfMono = b.findFreeLandTile(centerCoord, 4, { minDistFromCenter: 2 });
    if (undMono && surfMono) {
      b.placeTwoWayMonolith(undMono, 2, 'subterranean');
      b.placeTwoWayMonolith(surfMono, 2, centerBiome);
    }
  }

  // ---------------------------------------------------------------------------
  // 10. Finalize Obelisks & Select Fair, Diggable Buried Grail Coordinate
  // ---------------------------------------------------------------------------
  b.finalizeObelisks();

  // Candidate diggable tiles in the contested Center or Expansion rings
  // (equidistant neutral territory, passable land, no object, no water/rock).
  const grailCandidates: MapCoord[] = [];
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const t = surfaceLayer[y][x];
      if (!t.passable || t.terrain === 'water' || t.terrain === 'rock' || t.objectId) {
        continue;
      }
      if (t.zoneId === 0 || (t.zoneId !== undefined && t.zoneId > playerCount)) {
        const dFromCenter = dist(x, y, cx, cy);
        if (dFromCenter <= rCenter - 1 || dFromCenter >= rSeaOut + 2) {
          grailCandidates.push({ x, y, layer: 0 });
        }
      }
    }
  }

  if (grailCandidates.length > 0) {
    map.grail.coord = rng.pick(grailCandidates);
  } else {
    const fallbackGrail = b.findFreeLandTile(centerCoord, 8) ?? {
      x: Math.max(2, centerCoord.x - 1),
      y: centerCoord.y,
      layer: 0,
    };
    map.grail.coord = fallbackGrail;
  }

  // ---------------------------------------------------------------------------
  // 11. Connectivity Self-Heal + Polish + Zero-Unreachable Guarantee
  // ---------------------------------------------------------------------------
  let report = verifyMapFairness(map, playerCount);
  if (!report.valid) {
    for (let i = 0; i < playerCount; i++) {
      const hc = homeCenters[i];
      const homeBiome = getNativeTerrain(playerFactions[i]);
      if (!isArchipelago) {
        b.carveCorridor(hc, centerCoord, 0, homeBiome, 1, 'dirt', true);
      }
      if (shipyardLandCoords[i]) {
        b.carveCorridor(hc, shipyardLandCoords[i], 0, homeBiome, 0, 'dirt', false);
      }
      if (hasUnderground && gateCoords[i]) {
        b.carveCorridor(hc, gateCoords[i], 0, homeBiome, 1, 'dirt', false);
        b.carveCorridor(gateCoords[i], undCenter, 1, 'subterranean', 1, 'dirt', true);
      }
      for (const obj of Object.values(map.objects)) {
        if (obj.type !== 'mine' || obj.coord.layer !== 0) continue;
        const mt = map.layers[0][obj.coord.y][obj.coord.x];
        if (mt.zoneId === i + 1) {
          b.carveCorridor(hc, obj.coord, 0, homeBiome, 0, 'none', false);
        }
      }
    }
    b.carveCorridor(centerCoord, map.grail.coord, 0, centerBiome, 1, 'none', !isArchipelago);
  }

  // Guarantee no neutral monster's 3x3 Zone of Control overlaps any player's starting town entrance
  for (const obj of Object.values(map.objects)) {
    if (obj.consumed || obj.type !== 'neutral_stack' || obj.coord.layer !== 0) continue;
    const tooCloseToStartTown = homeCenters.some(
      (hc) =>
        Math.max(Math.abs(obj.coord.x - hc.x), Math.abs(obj.coord.y - hc.y)) <= 2,
    );
    if (tooCloseToStartTown) {
      const t = map.layers[0]?.[obj.coord.y]?.[obj.coord.x];
      if (t && t.objectId === obj.id) {
        t.objectId = undefined;
      }
      delete map.objects[obj.id];
    }
  }

  polishMapBiomeAndRoads(map);
  ensureAllObjectsReachable(map);

  // Final safety net for archipelago if any town or mine still cannot reach another town
  report = verifyMapFairness(map, playerCount);
  if (!report.valid && report.playerMetrics.some((m) => m.reachableOtherTowns < playerCount - 1)) {
    for (let i = 0; i < playerCount; i++) {
      b.carveCorridor(homeCenters[i], centerCoord, 0, getNativeTerrain(playerFactions[i]), 0, 'dirt', true);
    }
    ensureAllObjectsReachable(map);
  }

  return map;
}
