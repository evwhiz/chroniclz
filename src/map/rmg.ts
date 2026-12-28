// =============================================================================
// Cohesive Symmetric Zone-Graph Random Map Generator (RMG)
// =============================================================================
// Supports all 4 map sizes (Small 36×36, Medium 72×72, Large 108×108, XL 144×144),
// 2–8 players (Small 2–4P, Medium 2–6P, Large/XL 2–8P), 8 distinct macro-geography
// archetypes, sweeping forests & mountain chains, winding rivers with walkable
// stone/wood bridges, clustered fantasy vignettes covering all 46 map objects,
// area-scaled frontier wilderness provinces on L/XL, rich underground caverns,
// passable biome micro-flora, and built-in BFS connectivity & fairness checks.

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
  stampRiverBridges,
  verifyMapFairness,
} from './mapHelpers';
import { SeededRng } from './rng';
import { polishMapBiomeAndRoads } from './starterMap';
import {
  decorateBiomeMicroFlora,
  decorateSeaLanes,
  decorateUndergroundCaverns,
  frameTownWithScenicBackdrop,
  placeCrossroadsHamlet,
  placeFrontierOutpost,
  placeLoggingClearing,
  placeMiningRidge,
  placeRiverfrontMill,
  placeRuinedSanctuary,
  placeSacredGlade,
  sculptStorybookScenery,
  stampBackdropArc,
} from './vignettes';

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

const BANK_CYCLE: readonly CreatureBankType[] = [
  'griffin_conservatory',
  'crypt',
  'dwarven_treasury',
  'naga_bank',
];

const SIGNPOST_LORE = [
  'Beware the dragon-haunted heartland—riches await only the bold.',
  'Follow the cobbles to the crossroads inn for swift steeds and trade.',
  'Old kings buried their relics past the border gate and ruined arch.',
  'Keep watch at the river ford; ambushes linger among the reeds.',
  'Below these stones sleep ancient tunnels gleaming with crystal.',
  'Lantern light marks the safe span across the gorge ahead.',
] as const;

interface PolarPoint {
  r: number;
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
 * that are congruent across all N players.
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

export type RmgDensityLevel = 'low' | 'medium' | 'high';

export interface RmgGenerateOptions {
  archetype?: RmgArchetypeId;
  expansionBiome?: TerrainType;
  centerBiome?: TerrainType;
  homeBiomeOverride?: TerrainType;
  riverDensity?: 'none' | RmgDensityLevel;
  forestDensity?: RmgDensityLevel;
  mountainDensity?: RmgDensityLevel;
  mapElementDensity?: number;
  loreBlurb?: string;
  scenarioId?: string;
  scenarioName?: string;
  mapTemplate?: AdventureMap['mapTemplate'];
}

function densityOffset(level: RmgDensityLevel | undefined, low: number, mid: number, high: number): number {
  if (level === 'low') return low;
  if (level === 'high') return high;
  return mid;
}

/**
 * Generate a complete, cohesive, symmetric, fairness-verified AdventureMap
 * supporting 8 distinct macro-geography archetypes with full 360° orientations.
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
  const detailNoise = new ValueNoise2D(rng.fork(404));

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
  const isRiverlands = archetype === 'riverlands';
  const isCaldera = archetype === 'volcanic_caldera';
  const isMarsh = archetype === 'frontier_marsh';
  const isCompactMulti = width <= 36 && playerCount >= 3;

  // Scale factor relative to Medium (72×72).
  const scale = width / 72;
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const maxR = Math.min(cx, cy) - 1.6;

  // Radial band layout tuned for all sizes including compact Small 3–4P.
  const rCenter = isCompactMulti
    ? rng.float(3.4, 3.9)
    : archetype === 'crossroads' || isRiverlands
      ? Math.max(4.6, maxR * rng.float(0.22, 0.28))
      : isOpenPlains
        ? Math.max(4.4, maxR * rng.float(0.21, 0.26))
        : isCaldera
          ? Math.max(4.8, maxR * rng.float(0.23, 0.29))
          : Math.max(4.0, maxR * rng.float(0.20, 0.25));

  const rSeaIn = rCenter + (isArchipelago ? 1.1 : 0.9);
  const rSeaOut = isCompactMulti
    ? clamp(rSeaIn + (hasNavigableSea ? 2.8 : 2.1), rSeaIn + 2.0, maxR * 0.49)
    : Math.min(
        maxR * (isArchipelago ? 0.47 : 0.42),
        rSeaIn + Math.max(2.6, maxR * (isArchipelago ? 0.20 : 0.15)),
      );

  const rHome = isCompactMulti
    ? clamp(maxR * 0.77, rSeaOut + 3.0, maxR - 2.3)
    : clamp(
        maxR * rng.float(0.67, 0.77),
        rSeaOut + (isArchipelago ? 4.2 : 3.8),
        maxR - 3.0,
      );

  const rExpansion = isCompactMulti
    ? clamp(maxR * 0.67, rSeaOut + 2.3, maxR - 2.7)
    : clamp(
        maxR * rng.float(0.58, 0.68),
        rSeaOut + 3.2,
        maxR - 3.2,
      );

  const sectorSpan = (Math.PI * 2) / playerCount;
  const baseAngle = rng.float(0, Math.PI * 2);

  const playerFactions: FactionId[] = [];
  for (let i = 0; i < playerCount; i++) {
    playerFactions.push(
      config.players[i]?.faction ?? FACTIONS[i % FACTIONS.length],
    );
  }

  const getPlayerHomeBiome = (sectorIdx: number): TerrainType => {
    if (options.homeBiomeOverride) return options.homeBiomeOverride;
    if (isMarsh) return 'swamp';
    if (isCaldera) return 'lava';
    return getNativeTerrain(playerFactions[sectorIdx]);
  };

  const expansionBiome: TerrainType =
    options.expansionBiome ??
    (isMarsh
      ? 'swamp'
      : isCaldera
        ? 'rough'
        : isRiverlands
          ? 'grass'
          : rng.pick(SECONDARY_BIOMES));
  const centerBiome: TerrainType =
    options.centerBiome ??
    (isValleys
      ? 'rough'
      : isCaldera
        ? 'lava'
        : isMarsh
          ? 'swamp'
          : isOpenPlains || isRiverlands
            ? 'grass'
            : rng.pick(['rough', 'grass', 'dirt', 'sand'] as const));

  const elementDensity = clamp(
    options.mapElementDensity ?? config.mapElementDensity ?? 1.0,
    0.5,
    1.5,
  );
  const densityThreshShift = (1.0 - elementDensity) * 0.045;

  // Calibrated FBM obstacle thresholds (targeting ~26–48% total surface obstacles
  // once town framing backdrops and storybook dioramas are layered on top).
  const baseForestThresh = isOpenPlains
    ? 0.65
    : isCaldera
      ? 0.72
      : isRiverlands
        ? 0.625
        : isMarsh
          ? 0.635
          : isArchipelago
            ? 0.63
            : isValleys
              ? 0.625
              : 0.66;
  const smallMapShift = width <= 36 && !isArchipelago ? 0.055 : 0;
  const forestThresh = clamp(
    baseForestThresh + densityOffset(options.forestDensity, 0.035, 0.0, -0.025) + densityThreshShift + smallMapShift,
    0.55,
    0.78,
  );
  const baseMountainThresh = isValleys
    ? 0.70
    : isCaldera
      ? 0.69
      : isOpenPlains
        ? 0.79
        : isMarsh
          ? 0.78
          : isArchipelago
            ? 0.74
            : 0.75;
  const mountainThresh = clamp(
    baseMountainThresh + densityOffset(options.mountainDensity, 0.035, 0.0, -0.025) + densityThreshShift * 0.7 + smallMapShift,
    0.61,
    0.85,
  );

  // Resolve river density for land-first / hybrid archetypes.
  const riverDensity: 'none' | RmgDensityLevel =
    options.riverDensity ??
    (isArchipelago
      ? 'none'
      : isRiverlands || isMarsh
        ? 'high'
        : isCaldera || isOpenPlains
          ? 'medium'
          : 'low');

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
  // 1. Sculpt Cohesive Symmetric Surface Biomes & Archetype Macro-Geography
  // ---------------------------------------------------------------------------
  const causewayHalfWidth = width >= 108 ? 0.08 : 0.11;
  const freqScale = width <= 36 ? 3.8 : width <= 72 ? 5.2 : width <= 108 ? 6.6 : 7.8;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = surfaceLayer[y][x];

      // Impassable rocky rim border
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        tile.terrain = isCaldera ? 'lava' : 'rock';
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
      const nCoordX = (r / Math.max(8, maxR)) * freqScale;
      const nCoordY = foldedAngle * (width <= 36 ? 2.6 : 3.6);
      const nVal = noise.fbm(nCoordX + 3.1, nCoordY + 1.7, 3);
      const groveVal = forestNoise.fbm(nCoordX * 1.15 + 11.4, nCoordY * 1.2 + 5.1, 3);
      const detailVal = detailNoise.fbm(nCoordX * 1.9 + 2.3, nCoordY * 1.9 + 8.7, 2);
      const coastJitter = (nVal - 0.5) * Math.max(1.5, maxR * 0.11);

      const homeBiome = getPlayerHomeBiome(sectorIndex);
      const absRel = Math.abs(relAngle);
      const biomeWarp =
        (forestNoise.fbm(nCoordX * 1.05 + 7.3, nCoordY * 1.25 + 2.9, 3) - 0.5) *
        sectorSpan *
        0.18;
      const inExpansionBand = absRel + biomeWarp > sectorSpan * 0.30;

      // Sculpt outer organic mountain border using a soft rounded-square edge metric
      // so the 4 map corners become rich playable highlands/forests instead of dead triangles!
      const edgeR = Math.pow(Math.pow(Math.abs(dx), 4) + Math.pow(Math.abs(dy), 4), 0.25);
      const rimThickness = isCompactMulti ? 0.0 : isCaldera ? 1.5 : width >= 108 ? 1.8 : 1.2;
      if (!isArchipelago && edgeR > maxR - rimThickness + coastJitter * 0.45) {
        tile.terrain = isCaldera ? 'lava' : homeBiome;
        tile.passable = false;
        tile.obstacleKind = 'mountain';
        continue;
      }

      if (r <= rCenter + coastJitter * 0.68) {
        // Central Contested Treasure Zone (Zone 0)
        tile.terrain =
          hasNavigableSea && r > rCenter + coastJitter * 0.68 - 1.1
            ? 'sand'
            : isCaldera && detailVal > 0.58
              ? 'rough'
              : centerBiome;
        tile.passable = true;
        tile.zoneId = 0;

        if (r > 2.6 && r < rCenter - 1.2) {
          if (groveVal > forestThresh + 0.07) {
            tile.passable = false;
            tile.obstacleKind = isCaldera
              ? 'crater'
              : isValleys && nVal > 0.58
                ? 'mountain'
                : 'forest';
          } else if (isMarsh && detailVal > 0.78) {
            tile.passable = false;
            tile.obstacleKind = 'ruins';
          }
        }
      } else if (hasNavigableSea && r <= rSeaOut + coastJitter * 0.68) {
        // Navigable Sea Ring (Inner Sea has causeways; Archipelago is open ocean!)
        const rMidSea = (rSeaIn + rSeaOut) * 0.5;
        const onCauseway = !isArchipelago && absRel < causewayHalfWidth;
        const islandAngleDist = Math.abs(absRel - sectorSpan * 0.5);
        const islandRadius = Math.max(1.5, (rSeaOut - rSeaIn) * 0.42);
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
      } else if (!hasNavigableSea && r <= rSeaOut + coastJitter * 0.68) {
        // Land-first mid-ring: Crossroads / Twin Valleys / Open Plains / Riverlands / Caldera / Marsh
        const expIndex =
          relAngle >= 0 ? sectorIndex : (sectorIndex + playerCount - 1) % playerCount;
        tile.terrain = inExpansionBand
          ? expansionBiome
          : isMarsh && detailVal > 0.56
            ? 'swamp'
            : homeBiome;
        tile.passable = true;
        tile.zoneId = inExpansionBand ? playerCount + 1 + expIndex : 0;

        // Scenic woodland/alpine lakes in symmetric mid-ring pockets
        const lakeR = (rCenter + rSeaOut) * 0.54;
        const lakeAngleDist = Math.abs(absRel - sectorSpan * 0.22);
        const lakeDist = Math.hypot(r - lakeR, lakeAngleDist * lakeR);
        const lakeRad = width >= 54 ? clamp(1.7 * scale, 1.3, 2.8) : isRiverlands ? 1.15 : 0;
        if (lakeRad > 0 && lakeDist <= lakeRad + (groveVal - 0.5) * 0.9) {
          tile.terrain = isCaldera ? 'lava' : 'water';
          tile.passable = true;
          tile.obstacleKind = undefined;
          continue;
        }

        // Archetype-specific ridges, volcanic craters, ruins & foothills
        const spurDist = Math.abs(absRel - sectorSpan * 0.26) * r;
        const spurWarp = (nVal - 0.5) * 1.5;
        if (isValleys || isCaldera) {
          if (spurDist + spurWarp < 1.5 && absRel > 0.14) {
            if (isCaldera) tile.terrain = 'rough';
            tile.passable = false;
            tile.obstacleKind = isCaldera && detailVal > 0.66 ? 'crater' : 'mountain';
          } else if (spurDist + spurWarp < 2.5 && groveVal > forestThresh + 0.02 && absRel > 0.14) {
            tile.passable = false;
            tile.obstacleKind = isCaldera ? 'boulder' : 'forest';
          }
        } else if (archetype === 'crossroads') {
          if (spurDist + spurWarp < 1.1 && nVal > 0.48 && absRel > 0.15) {
            tile.passable = false;
            tile.obstacleKind = 'mountain';
          } else if (spurDist + spurWarp < 2.3 && groveVal > forestThresh + 0.01 && absRel > 0.15) {
            tile.passable = false;
            tile.obstacleKind = 'forest';
          }
        } else if (isMarsh && groveVal > forestThresh + 0.02) {
          tile.passable = false;
          tile.obstacleKind = detailVal > 0.78 ? 'ruins' : 'forest';
        } else if ((isOpenPlains || isRiverlands) && groveVal > forestThresh + 0.04) {
          tile.passable = false;
          tile.obstacleKind = 'forest';
        }
      } else {
        // Outer Provinces / Home Islands: Home Zones (1..N) & Expansion Zones (N+1..2N)
        const isCoast =
          hasNavigableSea && r < rSeaOut + coastJitter * 0.68 + 1.5;
        const expIndex =
          relAngle >= 0 ? sectorIndex : (sectorIndex + playerCount - 1) % playerCount;

        if (isArchipelago && r > maxR + coastJitter * 0.52 - 1.1) {
          tile.terrain = 'water';
          tile.passable = true;
          tile.zoneId = 0;
          continue;
        }

        const seamDist = Math.abs(absRel + biomeWarp * 0.45 - sectorSpan * 0.30) * r;
        const ridgeNoise = (nVal - 0.5) * 1.75;
        if (
          isArchipelago &&
          seamDist + ridgeNoise < 1.25 &&
          r > rSeaOut + 1.8 &&
          r < maxR - (isCompactMulti ? 2.2 : 1.5)
        ) {
          tile.terrain = 'water';
          tile.passable = true;
          tile.zoneId = 0;
          continue;
        }

        if (inExpansionBand) {
          tile.terrain = isCoast ? 'sand' : expansionBiome;
          tile.zoneId = playerCount + 1 + expIndex;
        } else {
          tile.terrain = isCoast ? 'sand' : isMarsh && detailVal > 0.65 ? 'dirt' : homeBiome;
          tile.zoneId = sectorIndex + 1;
        }
        tile.passable = true;

        // Cohesive border ranges dividing home provinces from expansion zones
        const borderThickness = isValleys || isCaldera ? 1.5 : isOpenPlains ? 0.7 : isMarsh ? 0.9 : 1.2;
        if (
          !isArchipelago &&
          seamDist + ridgeNoise < borderThickness &&
          r > rSeaOut + 1.8 &&
          edgeR < maxR - rimThickness - 0.8
        ) {
          if (isMarsh && detailVal > 0.52) {
            tile.passable = false;
            tile.obstacleKind = detailVal > 0.78 ? 'bone_cairn' : 'forest';
          } else {
            if (isCaldera) tile.terrain = 'rough';
            tile.passable = false;
            tile.obstacleKind = isCaldera && detailVal > 0.7 ? 'crater' : 'mountain';
          }
        } else if (!isCoast) {
          // Lush contiguous forest canopies & highland outcrops
          if (nVal > mountainThresh) {
            tile.passable = false;
            tile.obstacleKind = isCaldera && detailVal > 0.6 ? 'crater' : 'mountain';
          } else if (groveVal > forestThresh) {
            tile.passable = false;
            tile.obstacleKind = isCaldera
              ? detailVal > 0.52
                ? 'boulder'
                : 'forest'
              : isMarsh && detailVal > 0.80
                ? 'ruins'
                : 'forest';
          } else if (detailVal > 0.85 && width >= 54) {
            tile.passable = false;
            tile.obstacleKind = isMarsh
              ? rng.pick(['ruins', 'bone_cairn', 'standing_stones'] as const)
              : isCaldera
                ? rng.pick(['crater', 'boulder', 'bone_cairn'] as const)
                : rng.pick(['boulder', 'standing_stones', 'ruins'] as const);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Compute Anchor Coordinates & Clear Starting Pads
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

    // Keep starting plaza compact so natural ridges & groves hug the castle within the first viewport
    const homePadR = isCompactMulti ? 1.8 : clamp(2.0 + 0.55 * scale, 2.0, 3.0);
    b.carveCircle(hc.x, hc.y, homePadR, 0, getPlayerHomeBiome(i), i + 1, true);
    b.carveCircle(
      ec.x,
      ec.y,
      isCompactMulti ? 1.6 : clamp(1.8 + 0.45 * scale, 1.8, 2.6),
      0,
      expansionBiome,
      playerCount + 1 + i,
      true,
    );
  }

  const centerCoord: MapCoord = {
    x: Math.round(cx),
    y: Math.round(cy),
    layer: 0,
  };
  b.carveCircle(
    centerCoord.x,
    centerCoord.y,
    Math.max(2.6, rCenter * 0.62),
    0,
    centerBiome,
    0,
    false,
  );

  // ---------------------------------------------------------------------------
  // 3. Sculpt Rich Underground Cavern Layer (Layer 1)
  // ---------------------------------------------------------------------------
  const undCenter: MapCoord = {
    x: Math.round(cx),
    y: Math.round(cy),
    layer: 1,
  };

  if (hasUnderground) {
    const undVaultR = Math.max(3.5, rCenter * (isCaldera ? 1.05 : 0.92));
    const undChamberR = isCompactMulti
      ? 3.1
      : Math.max(3.8, Math.min(11.5, width * 0.11));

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
          (undNoise.fbm((r / Math.max(8, maxR)) * 6, foldedAngle * 4, 3) - 0.5) *
          (width <= 36 ? 2.0 : 3.4);

        if (r <= undVaultR + jitter) {
          const t = undergroundLayer[y][x];
          t.terrain =
            (isCaldera && r > undVaultR - 1.6) || (r > undVaultR - 1.0 && jitter > 0.4)
              ? 'lava'
              : 'subterranean';
          t.passable = true;
          t.obstacleKind = undefined;
          t.zoneId = 0;
        }
      }
    }

    for (let i = 0; i < playerCount; i++) {
      const theta = playerAngles[i];
      const gateR = clamp(
        rHome - (isCompactMulti ? 2.2 : Math.max(2.6, 4.5 * scale)),
        rSeaOut + 1.8,
        rHome - 1.4,
      );
      const gc = polarToCoord(cx, cy, gateR, theta + sectorSpan * 0.12, width, height, 0);
      gateCoords.push(gc);

      b.carveCircle(gc.x, gc.y, undChamberR, 1, 'subterranean', i + 1, false);
      b.carveCorridor(gc, undCenter, 1, 'subterranean', width >= 72 ? 2 : 1, 'dirt', true);
    }

    if (width >= 72) {
      for (let i = 0; i < playerCount; i++) {
        const next = (i + 1) % playerCount;
        b.carveCorridor(
          gateCoords[i],
          gateCoords[next],
          1,
          'subterranean',
          1,
          'dirt',
          true,
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Carve Choke Points & Primary 4-Connected Highway Network
  // ---------------------------------------------------------------------------
  const homeToExpChokes: MapCoord[] = [];
  for (let i = 0; i < playerCount; i++) {
    const hc = homeCenters[i];
    const ec = expansionCenters[i];
    const prevEc = expansionCenters[(i + playerCount - 1) % playerCount];
    const cw = causewayChokes[i];
    const homeBiome = getPlayerHomeBiome(i);

    if (!isArchipelago) {
      b.laySmartRoad(hc, cw, 0, 'cobblestone', homeBiome);
      b.laySmartRoad(cw, centerCoord, 0, 'cobblestone', 'dirt', { allowWaterCrossing: true });
    }

    const choke1: MapCoord = {
      x: Math.round((hc.x + ec.x) * 0.5),
      y: Math.round((hc.y + ec.y) * 0.5),
      layer: 0,
    };
    homeToExpChokes.push(choke1);
    if (!isArchipelago) {
      b.laySmartRoad(hc, choke1, 0, 'cobblestone', homeBiome);
      b.laySmartRoad(choke1, ec, 0, 'cobblestone', expansionBiome);
    }

    const choke2: MapCoord = {
      x: Math.round((hc.x + prevEc.x) * 0.5),
      y: Math.round((hc.y + prevEc.y) * 0.5),
      layer: 0,
    };
    if (!isArchipelago) {
      b.laySmartRoad(hc, choke2, 0, 'dirt', homeBiome);
      b.laySmartRoad(choke2, prevEc, 0, 'dirt', expansionBiome);
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Carve Winding Rivers / Magma Channels Across Provinces
  // ---------------------------------------------------------------------------
  if (!hasNavigableSea && riverDensity !== 'none') {
    const channelTerrain: 'water' | 'lava' = isCaldera ? 'lava' : 'water';
    const riverHalfW = width >= 108 && (isRiverlands || isMarsh) ? 1 : 0;
    const bankTerrain: TerrainType | undefined = isCaldera
      ? 'rough'
      : isMarsh
        ? 'swamp'
        : isRiverlands
          ? 'grass'
          : undefined;

    const riverPairs =
      riverDensity === 'high' ? playerCount : riverDensity === 'medium' ? Math.max(2, Math.ceil(playerCount / 2)) : 2;
    const step = Math.max(1, Math.floor(playerCount / riverPairs));

    for (let i = 0; i < playerCount; i += step) {
      const angA = playerAngles[i] + sectorSpan * 0.25;
      const startPt = polarToCoord(cx, cy, maxR * 0.86, angA, width, height, 0);
      const endPt = polarToCoord(cx, cy, rCenter + 1.4, angA + sectorSpan * 0.14, width, height, 0);
      b.carveRiver(startPt, endPt, 0, {
        halfWidth: riverHalfW,
        bankTerrain,
        bowAmp: (width >= 72 ? 3.8 : 2.1) * (i % 2 === 0 ? 1 : -1),
        waveFreq: width >= 72 ? 3 : 2,
        channelTerrain,
      });
    }

    // Ring tributary linking mid-ring valleys on Riverlands & Marsh (creates scenic stone/wood bridge crossings!)
    if ((isRiverlands || isMarsh || isCaldera) && width >= 36) {
      const ringR = clamp((rCenter + rHome) * 0.48, rCenter + 2.2, rHome - 3.2);
      for (let i = 0; i < playerCount; i++) {
        const a0 = playerAngles[i] + sectorSpan * 0.08;
        const a1 = playerAngles[i] + sectorSpan * 0.92;
        const p0 = polarToCoord(cx, cy, ringR, a0, width, height, 0);
        const p1 = polarToCoord(cx, cy, ringR, a1, width, height, 0);
        b.carveRiver(p0, p1, 0, {
          halfWidth: 0,
          bankTerrain,
          bowAmp: (i % 2 === 0 ? 1 : -1) * Math.min(2.6, maxR * 0.08),
          waveFreq: 2,
          channelTerrain,
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Populate Symmetric Home Zones via Cohesive Vignettes
  // ---------------------------------------------------------------------------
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

  const elemPileFactor = 0.8 + 0.2 * elementDensity;
  const basePileCount = width <= 36 ? 3 : width <= 72 ? 6 : width <= 108 ? 8 : 10;
  const homePileCount = Math.max(
    2,
    Math.round(basePileCount * scarcityCfg.mapResourceDensity * elemPileFactor),
  );
  const baseChestCount = width <= 36 ? 2 : width <= 72 ? 3 : width <= 108 ? 4 : 5;
  const homeChestCount = Math.max(
    1,
    Math.round(baseChestCount * scarcityCfg.treasureDensity * elemPileFactor),
  );

  const woodPileBonus = Math.max(3, Math.round(5 * scarcityCfg.mapResourceDensity));
  const orePileBonus = Math.max(3, Math.round(5 * scarcityCfg.mapResourceDensity));

  const homePileSpecs: Array<{ resource: ResourceType; amount: number; offset: PolarPoint }> = [];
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
        r: rng.float(Math.max(2.2, 3.0 * scale), Math.max(4.0, 9.2 * scale)),
        dAngle: rng.float(-sectorSpan * 0.24, sectorSpan * 0.24),
      },
    });
  }

  const homeChestOffsets: Array<{ tier: 1 | 2; offset: PolarPoint }> = [];
  for (let k = 0; k < homeChestCount; k++) {
    homeChestOffsets.push({
      tier: (k % 2 === 0 ? 1 : 2) as 1 | 2,
      offset: {
        r: rng.float(Math.max(2.4, 3.4 * scale), Math.max(4.5, 10.2 * scale)),
        dAngle: rng.float(-sectorSpan * 0.24, sectorSpan * 0.24),
      },
    });
  }

  const homeArtifactRarities: ArtifactRarity[] =
    width <= 36 ? ['treasure'] : width <= 72 ? ['treasure', 'minor'] : ['treasure', 'minor', 'minor'];

  for (let i = 0; i < playerCount; i++) {
    const theta = playerAngles[i];
    const hc = homeCenters[i];
    const faction = playerFactions[i];
    const homeBiome = getPlayerHomeBiome(i);
    const zoneId = i + 1;
    const ownerId = `player_${i}`;

    // 6a. Starting Town
    b.placeObject({
      id: `obj_town_${i}`,
      type: 'town',
      coord: hc,
      name: getTownName(faction, i),
      ownerId,
      data: { townId: `town_${i}` },
      fallbackTerrain: homeBiome,
    });

    // Subterranean Gate anchor
    if (hasUnderground && gateCoords[i]) {
      const gc = gateCoords[i];
      b.placeSubterraneanGatePair(gc.x, gc.y, homeBiome);
      b.laySmartRoad(hc, gc, 0, 'dirt', homeBiome);
    }

    const localCoord = (radialOffset: number, angularFrac: number): MapCoord =>
      polarToCoord(
        cx,
        cy,
        clamp(rHome + radialOffset, rSeaOut + 1.8, maxR - 2.0),
        theta + sectorSpan * angularFrac,
        width,
        height,
        0,
      );

    // 6b. Logging Clearing Vignette (Sawmill + dense forest arc + wood stack)
    placeLoggingClearing(
      b,
      localCoord(-Math.max(2.0, 3.4 * scale), -0.11),
      hc,
      zoneId,
      homeBiome,
      {
        guardCreature: sawmillGuardCreature,
        guardCount: sawmillGuardCount,
        woodPileAmount: woodPileBonus,
        searchRadius: Math.max(3, Math.round(5 * scale)),
      },
    );

    // 6c. Ore Mining Ridge Vignette (Ore Pit + boulder/mountain arc + ore stack)
    placeMiningRidge(
      b,
      localCoord(-Math.max(2.0, 3.4 * scale), 0.11),
      hc,
      zoneId,
      'ore',
      homeBiome,
      {
        guardCreature: oreGuardCreature,
        guardCount: oreGuardCount,
        pileAmount: orePileBonus,
        searchRadius: Math.max(3, Math.round(5 * scale)),
        connectRoad: true,
      },
    );

    // 6d. 4 Matched Precious Mines in Mining Ridges
    const preciousSlots: Array<[number, number]> = [
      [Math.max(1.8, 3.6 * scale), -0.18],
      [Math.max(1.8, 3.6 * scale), 0.18],
      [-Math.max(1.0, 2.5 * scale), -0.22],
      [-Math.max(1.0, 2.5 * scale), 0.22],
    ];
    for (let m = 0; m < PRECIOUS_RESOURCES.length; m++) {
      const [ro, af] = preciousSlots[m];
      placeMiningRidge(b, localCoord(ro, af), hc, zoneId, PRECIOUS_RESOURCES[m], homeBiome, {
        guardCreature: preciousGuardCreature,
        guardCount: preciousGuardCount,
        searchRadius: Math.max(3, Math.round(5 * scale)),
      });
    }

    // 6e. Home Gold Mine Vignette
    placeMiningRidge(
      b,
      localCoord(Math.max(2.0, 3.8 * scale), 0.0),
      hc,
      zoneId,
      'gold',
      homeBiome,
      {
        guardCreature: goldMineGuardCreature,
        guardCount: goldMineGuardCount,
        searchRadius: Math.max(4, Math.round(6 * scale)),
      },
    );

    // Bonus precious mine on Abundant scarcity (Medium+)
    if (config.resourceScarcity === 'abundant' && width >= 72) {
      placeMiningRidge(
        b,
        localCoord(Math.max(2.8, 6.2 * scale), -0.09),
        hc,
        zoneId,
        'gems',
        homeBiome,
        {
          guardCreature: preciousGuardCreature,
          guardCount: preciousGuardCount,
          searchRadius: 6,
        },
      );
    }

    // 6f. Faction Creature Dwellings
    const dwellingTiers: CreatureTier[] = width <= 36 ? [1, 2] : [1, 3, 4];
    const dwellingAngles = [-0.07, 0.08, -0.15];
    for (let d = 0; d < dwellingTiers.length; d++) {
      const tier = dwellingTiers[d];
      const cid = getFactionCreatureByTier(faction, tier, false);
      const dPref = localCoord(
        d === 0 ? -Math.max(1.5, 2.2 * scale) : Math.max(1.5, 3.0 * scale),
        dwellingAngles[d],
      );
      const spot = b.findFreeLandTile(dPref, Math.max(3, Math.round(5 * scale)), {
        zoneId,
      });
      if (spot) b.placeDwelling(spot, cid, homeBiome);
    }

    // 6g. Resource Piles & Treasure Chests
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
      const spot = b.findFreeLandTile(pCoord, Math.max(3, Math.round(6 * scale)), {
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
      const spot = b.findFreeLandTile(cCoord, Math.max(3, Math.round(6 * scale)), {
        zoneId,
      });
      if (spot) {
        b.placeTreasureChest(spot, chest.tier, scarcityCfg.treasureDensity, homeBiome);
      }
    }

    // 6h. Cohesive Home Vignettes (Sacred Glade, Roadside Hamlet, Riverfront Mill, Ruined Obelisk)
    placeSacredGlade(
      b,
      rng,
      localCoord(-1.5, -0.05),
      hc,
      'magic_well',
      'Magic Well',
      {},
      homeBiome,
      Math.max(3, Math.round(5 * scale)),
      zoneId,
    );
    placeSacredGlade(
      b,
      rng,
      localCoord(1.2, 0.14),
      hc,
      'shrine_1',
      'Shrine of Magic Incantation',
      { spellId: homeShrine1Spell },
      homeBiome,
      Math.max(3, Math.round(5 * scale)),
      zoneId,
    );
    placeRuinedSanctuary(b, rng, localCoord(-2.1, 0.16), hc, homeBiome, {
      kind: 'landmark',
      type: 'learning_stone',
      name: 'Learning Stone',
    }, { zoneId, searchRadius: Math.max(3, Math.round(5 * scale)) });

    placeRuinedSanctuary(b, rng, localCoord(2.4 * scale, -0.20), hc, homeBiome, {
      kind: 'landmark',
      type: 'obelisk',
      name: 'Obelisk',
    }, { zoneId, searchRadius: Math.max(3, Math.round(5 * scale)) });

    placeCrossroadsHamlet(b, rng, localCoord(-1.4, -0.17), homeBiome, {
      signpostMessage: options.loreBlurb ?? SIGNPOST_LORE[i % SIGNPOST_LORE.length],
      includeWindmill: true,
      includeCampfire: true,
      includeStables: width >= 72,
      includeTavern: width >= 72 && i % 2 === 0,
      goldAmount: Math.round(500 * scarcityCfg.mapResourceDensity),
      secondaryAmount: woodPileBonus,
      searchRadius: Math.max(3, Math.round(5 * scale)),
    });

    if (width >= 72) {
      placeRiverfrontMill(
        b,
        localCoord(-3.8 * scale, -0.14),
        hc,
        homeBiome,
        Math.max(6, Math.round(8 * scale)),
        zoneId,
      );
      placeSacredGlade(
        b,
        rng,
        localCoord(3.4 * scale, 0.21),
        hc,
        'shrine_2',
        'Shrine of Magic Gesture',
        { spellId: homeShrine2Spell },
        homeBiome,
        6,
        zoneId,
      );
      if (elementDensity > 0.7) {
        placeSacredGlade(
          b,
          rng,
          localCoord(3.8 * scale, -0.08),
          hc,
          'witch_hut',
          'Witch Hut',
          { skillId: homeWitchSkill },
          homeBiome,
          6,
          zoneId,
        );
        placeFrontierOutpost(
          b,
          localCoord(4.5 * scale, 0.10),
          hc,
          'mercenary_camp',
          'Mercenary Camp',
          homeBiome,
          { searchRadius: 6 },
        );
      }
    }

    if (elementDensity >= 1.15) {
      placeSacredGlade(
        b,
        rng,
        localCoord(-3.0 * scale, 0.08),
        hc,
        i % 2 === 0 ? 'temple' : 'garden_of_revelation',
        i % 2 === 0 ? 'Temple' : 'Garden of Revelation',
        {},
        homeBiome,
        Math.max(4, Math.round(6 * scale)),
        zoneId,
      );
    }

    if (elementDensity >= 1.35) {
      placeCrossroadsHamlet(b, rng, localCoord(2.6 * scale, -0.10), homeBiome, {
        signpostMessage: options.loreBlurb ?? SIGNPOST_LORE[(i + 1) % SIGNPOST_LORE.length],
        includeWindmill: true,
        includeCampfire: true,
        goldAmount: Math.round(600 * scarcityCfg.mapResourceDensity),
        secondaryAmount: orePileBonus,
        searchRadius: Math.max(4, Math.round(6 * scale)),
      });
      placeRuinedSanctuary(
        b,
        rng,
        localCoord(-2.6 * scale, -0.22),
        hc,
        homeBiome,
        { kind: 'artifact', artifactId: pickArtifactId(rng, 'treasure') },
        {
          zoneId,
          searchRadius: Math.max(4, Math.round(6 * scale)),
          guardCreature: homeArtGuardCreature,
          guardCount: Math.max(1, Math.round(homeArtGuardCount * 0.8)),
        },
      );
    }

    if (width >= 108) {
      placeFrontierOutpost(
        b,
        localCoord(5.5 * scale, -0.16),
        hc,
        'arena',
        'Arena',
        homeBiome,
        { searchRadius: 7 },
      );
      placeSacredGlade(
        b,
        rng,
        localCoord(-4.2 * scale, 0.18),
        hc,
        i % 2 === 0 ? 'fountain_of_youth' : 'temple',
        i % 2 === 0 ? 'Fountain of Youth' : 'Temple',
        {},
        homeBiome,
        7,
        zoneId,
      );
    }

    // 6i. Home Zone Guarded Artifacts in Ruined Sanctuaries
    for (let a = 0; a < homeArtifactRarities.length; a++) {
      const artId = pickArtifactId(rng, homeArtifactRarities[a]);
      const aPref = localCoord(
        (a % 2 === 0 ? 2.5 : -2.5) * scale,
        a === 0 ? 0.23 : -0.23,
      );
      placeRuinedSanctuary(b, rng, aPref, hc, homeBiome, { kind: 'artifact', artifactId: artId }, {
        zoneId,
        searchRadius: Math.max(3, Math.round(5 * scale)),
        guardCreature: homeArtGuardCreature,
        guardCount: homeArtGuardCount,
      });
    }

    // 6j. Coastal Harbor (Shipyard + Starter Boat + Lighthouse) OR Strategic Overlook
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
        b.laySmartRoad(hc, shoreLand, 0, 'dirt', homeBiome);
        shipyardLandCoords.push(shoreLand);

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
      const towerPref = polarToCoord(
        cx,
        cy,
        rSeaOut + 1.3,
        theta + sectorSpan * 0.14,
        width,
        height,
        0,
      );
      placeFrontierOutpost(b, towerPref, centerCoord, 'observation_tower', 'Redwood Observatory', homeBiome, {
        searchRadius: 5,
        signpostMessage: SIGNPOST_LORE[(i + 2) % SIGNPOST_LORE.length],
      });
    }

    // 6k. Guarded Choke Points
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
  // 7. Populate Symmetric Expansion Zones
  // ---------------------------------------------------------------------------
  const primaryKeyColor: BorderGuardColor = BORDER_GUARD_COLORS[0];
  const expShrine3Spell = pickSpellId(rng, 3);
  const expBankType = BANK_CYCLE[rng.int(0, BANK_CYCLE.length - 1)];

  for (let i = 0; i < playerCount; i++) {
    const ec = expansionCenters[i];
    const expTheta = playerAngles[i] + sectorSpan * 0.5;
    const expZoneId = playerCount + 1 + i;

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
        clamp(rExpansion + rOff, rSeaOut + 2.2, maxR - 2.2),
        expTheta + sectorSpan * aOff,
        width,
        height,
        0,
      );

    // Creature Bank in Ruined Sanctuary
    placeRuinedSanctuary(b, rng, expLocal(2.2 * scale, -0.07), ec, expansionBiome, {
      kind: 'bank',
      bankType: expBankType,
      difficulty,
    }, { searchRadius: Math.max(4, Math.round(6 * scale)) });

    // Expansion Gold Mine in Mining Ridge
    placeMiningRidge(b, expLocal(-2.2 * scale, 0.06), ec, undefined, 'gold', expansionBiome, {
      searchRadius: Math.max(3, Math.round(5 * scale)),
    });

    // Shrine L3 in Sacred Glade
    placeSacredGlade(
      b,
      rng,
      expLocal(2.6 * scale, 0.08),
      ec,
      'shrine_3',
      'Shrine of Magic Thought',
      { spellId: expShrine3Spell },
      expansionBiome,
      5,
    );

    if (width >= 72) {
      placeCrossroadsHamlet(b, rng, expLocal(-1.8 * scale, -0.08), expansionBiome, {
        signpostMessage: SIGNPOST_LORE[(i + 3) % SIGNPOST_LORE.length],
        includeTradingPost: true,
        includeTavern: true,
        includeStables: i % 2 === 1,
        searchRadius: 5,
      });
      placeRuinedSanctuary(
        b,
        rng,
        expLocal(1.4 * scale, -0.14),
        ec,
        expansionBiome,
        {
          kind: 'landmark',
          type: (['marletto_tower', 'star_axis', 'garden_of_revelation'] as const)[i % 3],
          name: (['Marletto Tower', 'Star Axis', 'Garden of Revelation'] as const)[i % 3],
        },
        { searchRadius: 5 },
      );
    }

    const kmSpot = b.findFreeLandTile(expLocal(3.2 * scale, 0.0), 5);
    if (kmSpot) b.placeKeymasterTent(kmSpot, primaryKeyColor, expansionBiome);

    const monoSpot = b.findFreeLandTile(expLocal(3.8 * scale, -0.05), 5);
    if (monoSpot) b.placeTwoWayMonolith(monoSpot, 0, expansionBiome);

    placeRuinedSanctuary(
      b,
      rng,
      expLocal(-3.0 * scale, 0.0),
      ec,
      expansionBiome,
      { kind: 'artifact', artifactId: pickArtifactId(rng, 'minor') },
      { searchRadius: 5 },
    );
    placeRuinedSanctuary(
      b,
      rng,
      expLocal(1.4 * scale, 0.11),
      ec,
      expansionBiome,
      { kind: 'landmark', type: 'obelisk', name: 'Obelisk' },
      { searchRadius: 5 },
    );

    const ect = b.tile(ec.x, ec.y, 0);
    if (ect) ect.zoneId = expZoneId;
  }

  // ---------------------------------------------------------------------------
  // 8. Area-Scaled Wilderness Frontier Vignettes (Richness for Medium / L / XL!)
  // ---------------------------------------------------------------------------
  if (width >= 72 || elementDensity >= 1.25) {
    const areaFactor = Math.max(0.55, (width * height) / (72 * 72)); // S=0.55, M=1, L=2.25, XL=4.0
    const vignettesPerSector = clamp(
      Math.round(((areaFactor * 2.4) / Math.max(1, playerCount * 0.45)) * elementDensity),
      elementDensity <= 0.6 ? 0 : 1,
      8,
    );
    const frontierGuardCreature = pickNeutralGuardCreature(rng, 4, 5, 0.35);
    const frontierGuardCount = computeGuardCount(frontierGuardCreature, 4600, difficulty);

    for (let i = 0; i < playerCount; i++) {
      const expTheta = playerAngles[i] + sectorSpan * 0.5;
      for (let v = 0; v < vignettesPerSector; v++) {
        const ringFrac = 0.52 + ((v % 3) * 0.16);
        const angJitter = ((v % 2 === 0 ? 1 : -1) * sectorSpan * (0.14 + (v * 0.05) % 0.18));
        const anchor = polarToCoord(
          cx,
          cy,
          clamp(maxR * ringFrac, rSeaOut + 3.0, maxR - 4.0),
          expTheta + angJitter,
          width,
          height,
          0,
        );
        const t = b.tile(anchor.x, anchor.y, 0);
        if (!t || t.terrain === 'water') continue;

        const mode = (i + v) % 5;
        if (mode === 0) {
          // Ruined Sanctuary with rotating Creature Bank (covers all 4 bank types!)
          placeRuinedSanctuary(b, rng, anchor, centerCoord, expansionBiome, {
            kind: 'bank',
            bankType: BANK_CYCLE[(i + v) % BANK_CYCLE.length],
            difficulty,
          }, {
            searchRadius: 7,
            guardCreature: frontierGuardCreature,
            guardCount: Math.max(1, Math.round(frontierGuardCount * 0.65)),
          });
        } else if (mode === 1) {
          // Frontier Mining Ridge
          placeMiningRidge(
            b,
            anchor,
            centerCoord,
            undefined,
            PRECIOUS_RESOURCES[(i + v) % PRECIOUS_RESOURCES.length],
            expansionBiome,
            {
              guardCreature: frontierGuardCreature,
              guardCount: frontierGuardCount,
              pileAmount: Math.max(3, Math.round(5 * scarcityCfg.mapResourceDensity)),
              searchRadius: 7,
            },
          );
        } else if (mode === 2) {
          // Sacred Stat Glade (Fountain of Youth / Temple / Garden of Revelation)
          const stChoice = (['fountain_of_youth', 'temple', 'garden_of_revelation'] as const)[(i + v) % 3];
          const stName =
            stChoice === 'fountain_of_youth'
              ? 'Fountain of Youth'
              : stChoice === 'temple'
                ? 'Temple'
                : 'Garden of Revelation';
          placeSacredGlade(b, rng, anchor, centerCoord, stChoice, stName, {}, expansionBiome, 7);
        } else if (mode === 3 && width >= 108) {
          // Large / XL Frontier Stronghold Garrison or Arena Outpost
          placeFrontierOutpost(
            b,
            anchor,
            centerCoord,
            v % 2 === 0 ? 'garrison' : 'arena',
            v % 2 === 0 ? 'Frontier Garrison' : 'Grand Arena',
            expansionBiome,
            {
              searchRadius: 7,
              data:
                v % 2 === 0
                  ? {
                      garrisonArmy: [
                        { creatureId: 'marksman', count: 18 },
                        { creatureId: 'swordsman', count: 12 },
                        null,
                        null,
                        null,
                        null,
                        null,
                      ],
                    }
                  : {},
              signpostMessage: SIGNPOST_LORE[(i + v) % SIGNPOST_LORE.length],
            },
          );
        } else {
          // Crossroads Hamlet (Tavern / Stables / Trading Post / Campfire / Signpost)
          placeCrossroadsHamlet(b, rng, anchor, expansionBiome, {
            signpostMessage: SIGNPOST_LORE[(i + v + 1) % SIGNPOST_LORE.length],
            includeTavern: true,
            includeStables: v % 2 === 0,
            includeCampfire: true,
            goldAmount: Math.round(700 * scarcityCfg.mapResourceDensity),
            secondaryAmount: orePileBonus,
            searchRadius: 7,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 9. Populate Mid-Ring (Inner Sea / Archipelago OR Contested Land Approaches)
  // ---------------------------------------------------------------------------
  const rMidSea = (rSeaIn + rSeaOut) * 0.5;
  if (hasNavigableSea) {
    decorateSeaLanes(b, rng, cx, cy, rSeaIn, rSeaOut, playerCount, baseAngle, true);

    for (let i = 0; i < playerCount; i++) {
      const theta = playerAngles[i];
      const wpSpot = b.findFreeWaterTile(
        polarToCoord(cx, cy, rMidSea, theta + sectorSpan * 0.24, width, height, 0),
        4,
      );
      if (wpSpot) {
        b.placeObject({
          type: 'whirlpool',
          coord: wpSpot,
          name: 'Whirlpool',
          data: {},
        });
      }

      const scSpot = b.findFreeWaterTile(
        polarToCoord(cx, cy, rMidSea, theta - sectorSpan * 0.24, width, height, 0),
        4,
      );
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

      const flSpot = b.findFreeWaterTile(
        polarToCoord(cx, cy, rMidSea, theta + sectorSpan * 0.35, width, height, 0),
        4,
      );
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
        placeRuinedSanctuary(b, rng, islCenter, centerCoord, 'sand', {
          kind: 'artifact',
          artifactId: pickArtifactId(rng, 'major'),
        }, { searchRadius: 2 });
      }
    }
  } else {
    for (let i = 0; i < playerCount; i++) {
      const theta = playerAngles[i];
      const chestSpot = b.findFreeLandTile(
        polarToCoord(cx, cy, rMidSea, theta - sectorSpan * 0.16, width, height, 0),
        4,
        { avoidRoads: true },
      );
      if (chestSpot) {
        b.placeTreasureChest(chestSpot, 2, scarcityCfg.treasureDensity, centerBiome);
      }
      if (width >= 72) {
        placeRuinedSanctuary(
          b,
          rng,
          polarToCoord(cx, cy, rMidSea, theta + sectorSpan * 0.18, width, height, 0),
          centerCoord,
          centerBiome,
          { kind: 'artifact', artifactId: pickArtifactId(rng, 'minor') },
          { searchRadius: 4 },
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 10. Populate Contested Central Treasure Zone (Zone 0)
  // ---------------------------------------------------------------------------
  const utopia = buildCreatureBankData('dragon_utopia', rng, difficulty);
  b.placeObject({
    type: 'dragon_utopia',
    coord: centerCoord,
    name: utopia.name,
    data: utopia.data,
    fallbackTerrain: centerBiome,
  });

  const centerRingR = Math.max(2.0, rCenter * 0.55);
  for (let i = 0; i < playerCount; i++) {
    const theta = playerAngles[i];
    const artSpot = b.findFreeLandTile(
      polarToCoord(cx, cy, centerRingR, theta + sectorSpan * 0.25, width, height, 0),
      3,
    );
    if (artSpot) {
      b.placeArtifact(artSpot, pickArtifactId(rng, 'major'), centerBiome);
      stampBackdropArc(b, artSpot, centerCoord, isCaldera ? 'bone_cairn' : 'standing_stones', 1, true);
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
  // 11. Populate Underground Chambers & Glowing Caverns (Layer 1)
  // ---------------------------------------------------------------------------
  if (hasUnderground) {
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

      placeMiningRidge(b, undGate, undGate, undefined, 'gold', 'subterranean', {
        searchRadius: 5,
      });
      placeMiningRidge(
        b,
        undGate,
        undGate,
        undefined,
        i % 2 === 0 ? 'crystal' : 'gems',
        'subterranean',
        { searchRadius: 6 },
      );

      placeRuinedSanctuary(b, rng, undGate, undGate, 'subterranean', {
        kind: 'bank',
        bankType: i % 2 === 0 ? 'dwarven_treasury' : 'crypt',
        difficulty,
      }, { searchRadius: 6 });

      placeRuinedSanctuary(b, rng, undGate, undGate, 'subterranean', {
        kind: 'artifact',
        artifactId: pickArtifactId(rng, 'major'),
      }, { searchRadius: 6 });

      const uPile = b.findFreeLandTile(undGate, 5, { minDistFromCenter: 1 });
      if (uPile) {
        b.placeResourcePile(
          uPile,
          'gems',
          Math.max(3, Math.round(5 * scarcityCfg.mapResourceDensity)),
          'subterranean',
        );
      }

      if (width >= 72) {
        placeSacredGlade(
          b,
          rng,
          undGate,
          undGate,
          'shrine_2',
          'Subterranean Shrine',
          { spellId: pickSpellId(rng, 2) },
          'subterranean',
          6,
        );
      }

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

    const undMono = b.findFreeLandTile(undCenter, 4, { minDistFromCenter: 2 });
    const surfMono = b.findFreeLandTile(centerCoord, 4, { minDistFromCenter: 2 });
    if (undMono && surfMono) {
      b.placeTwoWayMonolith(undMono, 2, 'subterranean');
      b.placeTwoWayMonolith(surfMono, 2, centerBiome);
    }

    decorateUndergroundCaverns(b, rng);
  }

  // ---------------------------------------------------------------------------
  // 12. Finalize Obelisks & Select Fair, Diggable Buried Grail Coordinate
  // ---------------------------------------------------------------------------
  b.finalizeObelisks();

  const grailCandidates: MapCoord[] = [];
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const t = surfaceLayer[y][x];
      if (!t.passable || t.terrain === 'water' || t.terrain === 'rock' || t.objectId || t.bridge) {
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
    map.grail.coord = b.findFreeLandTile(centerCoord, 8) ?? {
      x: Math.max(2, centerCoord.x - 1),
      y: centerCoord.y,
      layer: 0,
    };
  }

  // ---------------------------------------------------------------------------
  // 13. Town Framing, Storybook Dioramas, Bridges, Cleanup & Micro-Flora
  // ---------------------------------------------------------------------------
  for (let i = 0; i < playerCount; i++) {
    frameTownWithScenicBackdrop(
      b,
      rng,
      homeCenters[i],
      centerCoord,
      getPlayerHomeBiome(i),
      elementDensity,
    );
  }
  if (width >= 72 || playerCount <= 4) {
    for (let i = 0; i < playerCount; i++) {
      frameTownWithScenicBackdrop(
        b,
        rng,
        expansionCenters[i],
        centerCoord,
        expansionBiome,
        Math.max(0.55, elementDensity * 0.85),
      );
    }
  }
  sculptStorybookScenery(b, rng, elementDensity, {
    isCaldera,
    isMarsh,
    isArchipelago,
  });

  const bridgeStyle: 'stone' | 'wood' =
    isMarsh || isOpenPlains ? 'wood' : 'stone';
  stampRiverBridges(map, bridgeStyle);

  // Guarantee no neutral monster's 3x3 Zone of Control overlaps any starting town
  for (const obj of Object.values(map.objects)) {
    if (obj.consumed || obj.type !== 'neutral_stack' || obj.coord.layer !== 0) continue;
    const tooCloseToStartTown = homeCenters.some(
      (hc) =>
        Math.max(Math.abs(obj.coord.x - hc.x), Math.abs(obj.coord.y - hc.y)) <= 2,
    );
    if (tooCloseToStartTown) {
      const t = map.layers[0]?.[obj.coord.y]?.[obj.coord.x];
      if (t && t.objectId === obj.id) t.objectId = undefined;
      delete map.objects[obj.id];
    }
  }

  let report = verifyMapFairness(map, playerCount);
  if (!report.valid) {
    for (let i = 0; i < playerCount; i++) {
      const hc = homeCenters[i];
      const homeBiome = getPlayerHomeBiome(i);
      if (!isArchipelago) {
        b.laySmartRoad(hc, centerCoord, 0, 'dirt', homeBiome, { allowWaterCrossing: true });
      }
      if (shipyardLandCoords[i]) {
        b.laySmartRoad(hc, shipyardLandCoords[i], 0, 'dirt', homeBiome);
      }
      if (hasUnderground && gateCoords[i]) {
        b.laySmartRoad(hc, gateCoords[i], 0, 'dirt', homeBiome);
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

  polishMapBiomeAndRoads(map);
  ensureAllObjectsReachable(map);
  decorateBiomeMicroFlora(
    map,
    rng,
    clamp(
      (isOpenPlains ? 0.28 : isMarsh || isRiverlands ? 0.34 : 0.30) * elementDensity,
      0.14,
      0.48,
    ),
  );

  // Final safety net if any town cannot reach another town (e.g., compact archipelago)
  report = verifyMapFairness(map, playerCount);
  if (!report.valid && report.playerMetrics.some((m) => m.reachableOtherTowns < playerCount - 1)) {
    for (let i = 0; i < playerCount; i++) {
      b.laySmartRoad(homeCenters[i], centerCoord, 0, 'dirt', getPlayerHomeBiome(i), {
        allowWaterCrossing: true,
      });
    }
    polishMapBiomeAndRoads(map);
    ensureAllObjectsReachable(map);
    stampRiverBridges(map, bridgeStyle);
  }

  return map;
}
