// =============================================================================
// Cohesive Fantasy Map Vignettes & Micro-Flora Composer (Headless / Node-Safe)
// =============================================================================
// Composes clustered, story-rich adventure map set pieces around key landmarks:
// logging clearings, mountain-carved mines, riverfront water wheels, crossroads
// hamlets, sacred glades, ruined sanctuaries, frontier outposts, and harbors.
// Also scatters passable biome ground flora (`tile.decorKind`) without ever
// blocking movement, roads, portals, towns, or the buried Grail.

import type {
  AdventureMap,
  ArtifactId,
  CreatureBankType,
  CreatureId,
  DifficultyId,
  MapCoord,
  MapDecorKind,
  MapLayer,
  MapObstacleKind,
  MapTile,
  ResourceType,
  TerrainType,
} from '../core';
import {
  MapBuilder,
  ValueNoise2D,
  buildCreatureBankData,
  clamp,
  dist,
} from './mapHelpers';
import { SeededRng } from './rng';

const CARDINAL_DIRS: ReadonlyArray<[number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

const RING_8: ReadonlyArray<[number, number]> = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
];

const PROTECTED_NEIGHBOR_TYPES = new Set<string>([
  'town',
  'subterranean_gate',
  'monolith_two_way',
  'monolith_one_way_in',
  'monolith_one_way_out',
  'shipyard',
  'border_guard',
]);

function isSafeBackdropTile(
  b: MapBuilder,
  x: number,
  y: number,
  layer: MapLayer,
  avoidRoads = true,
): boolean {
  if (x < 2 || y < 2 || x >= b.width - 2 || y >= b.height - 2) return false;
  const t = b.tile(x, y, layer);
  if (!t || !t.passable || t.terrain === 'water' || t.terrain === 'rock') return false;
  if (t.objectId || t.bridge) return false;
  if (avoidRoads && t.road !== 'none') return false;
  if (
    b.map.grail.coord.layer === layer &&
    b.map.grail.coord.x === x &&
    b.map.grail.coord.y === y
  ) {
    return false;
  }

  let openLandNeighbors = 0;
  for (const [dx, dy] of RING_8) {
    const nt = b.tile(x + dx, y + dy, layer);
    if (!nt) continue;
    if (nt.objectId) {
      const obj = b.map.objects[nt.objectId];
      if (obj && PROTECTED_NEIGHBOR_TYPES.has(obj.type)) {
        return false;
      }
    }
    if (nt.passable && nt.terrain !== 'water' && nt.terrain !== 'rock') {
      openLandNeighbors++;
    }
  }
  return openLandNeighbors >= 5;
}

/**
 * Stamps 2–4 cohesive framing obstacles behind `center` (opposite `towardCoord`)
 * so landmarks feel anchored in the landscape rather than dropped on empty turf.
 * For `'forest'` and `'mountain'`, guarantees at least 2 adjacent tiles are stamped
 * when possible so the cohesion sweep never leaves lone 1-tile speckles.
 */
export function stampBackdropArc(
  b: MapBuilder,
  center: MapCoord,
  towardCoord: { x: number; y: number },
  kind: MapObstacleKind,
  count = 3,
  avoidRoads = true,
): MapCoord[] {
  const awayX = center.x - towardCoord.x;
  const awayY = center.y - towardCoord.y;
  const len = Math.hypot(awayX, awayY) || 1;
  const dirX = awayX / len;
  const dirY = awayY / len;

  const candidates: Array<{ x: number; y: number; score: number }> = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const d = Math.hypot(dx, dy);
      if (d < 0.9 || d > 2.35) continue;
      const nx = center.x + dx;
      const ny = center.y + dy;
      if (!isSafeBackdropTile(b, nx, ny, center.layer, avoidRoads)) continue;
      const dot = (dx / d) * dirX + (dy / d) * dirY;
      // Prefer rear arc behind the landmark relative to the approaching road/town
      if (dot < 0.15) continue;
      const score = dot - Math.abs(d - 1.25) * 0.45;
      candidates.push({ x: nx, y: ny, score });
    }
  }
  candidates.sort((a, z) => z.score - a.score);

  const placed: MapCoord[] = [];
  for (const cand of candidates) {
    if (placed.length >= count) break;
    const t = b.tile(cand.x, cand.y, center.layer);
    if (!t || !isSafeBackdropTile(b, cand.x, cand.y, center.layer, avoidRoads)) continue;
    // Keep adjacent cohesive grouping for forests & mountains
    if (
      placed.length >= 1 &&
      (kind === 'forest' || kind === 'mountain') &&
      !placed.some((p) => Math.max(Math.abs(p.x - cand.x), Math.abs(p.y - cand.y)) <= 1)
    ) {
      continue;
    }
    t.passable = false;
    t.obstacleKind = kind;
    t.decorKind = undefined;
    if (kind === 'mountain' && center.layer === 1 && t.terrain !== 'subterranean') {
      t.terrain = 'rock';
    }
    placed.push({ x: cand.x, y: cand.y, layer: center.layer });
  }

  // If only 1 forest/mountain tile could fit and has no neighboring obstacle, revert it
  // so we never create isolated 1-tile speckles.
  if (placed.length === 1 && (kind === 'forest' || kind === 'mountain')) {
    const only = placed[0];
    let hasAdjObs = false;
    for (const [dx, dy] of RING_8) {
      const nt = b.tile(only.x + dx, only.y + dy, only.layer);
      if (nt && nt.obstacleKind) {
        hasAdjObs = true;
        break;
      }
    }
    if (!hasAdjObs) {
      const t = b.tile(only.x, only.y, only.layer);
      if (t) {
        t.obstacleKind = undefined;
        t.passable = true;
      }
      return [];
    }
  }

  return placed;
}

export function pickSanctuaryPropKind(
  terrain: TerrainType,
  layer: MapLayer,
  rng: SeededRng,
): MapObstacleKind {
  if (layer === 1 || terrain === 'subterranean') {
    return rng.pick(['cavern_fungi', 'stalagmite', 'boulder', 'crag_arch'] as const);
  }
  switch (terrain) {
    case 'swamp':
    case 'dirt':
      return rng.pick([
        'ruined_wall',
        'ruins',
        'ancient_statue',
        'bone_cairn',
        'standing_stones',
        'sunken_shrine',
      ] as const);
    case 'lava':
      return rng.pick(['bone_cairn', 'ruined_wall', 'boulder', 'crater', 'crag_arch'] as const);
    case 'snow':
      return rng.pick(['snow_ruins', 'ice_arch', 'standing_stones', 'boulder', 'crag_arch'] as const);
    case 'rough':
      return rng.pick([
        'ruined_wall',
        'ancient_statue',
        'standing_stones',
        'boulder',
        'ruins',
        'crag_arch',
      ] as const);
    case 'sand':
      return rng.pick(['desert_mesa', 'ruins', 'boulder', 'standing_stones', 'crag_arch'] as const);
    default:
      return rng.pick([
        'ruins',
        'ancient_statue',
        'ruined_wall',
        'fallen_log',
        'standing_stones',
        'sunken_shrine',
        'ancient_oak',
      ] as const);
  }
}

export function pickDecorKindForTerrain(
  terrain: TerrainType,
  rng: SeededRng,
  nearRoad = false,
  nearRuinOrTown = false,
): MapDecorKind | null {
  if (nearRoad && rng.chance(0.07)) {
    return 'roadside_marker';
  }
  if (nearRuinOrTown && terrain !== 'lava' && rng.chance(0.10)) {
    return 'ancient_stones';
  }
  switch (terrain) {
    case 'grass':
      return rng.weightedChoice([
        { item: 'flowers_bed' as const, weight: 28 },
        { item: 'meadow_flora' as const, weight: 28 },
        { item: 'fallen_leaves' as const, weight: 18 },
        { item: 'mushroom_ring' as const, weight: 10 },
        { item: 'hedge_shrub' as const, weight: 10 },
        { item: 'dead_stump' as const, weight: 6 },
      ]);
    case 'snow':
      return rng.weightedChoice([
        { item: 'snow_drift' as const, weight: 34 },
        { item: 'snow_scrub' as const, weight: 20 },
        { item: 'pine_sapling' as const, weight: 22 },
        { item: 'pebble_cairn' as const, weight: 14 },
        { item: 'crystal_outcrop' as const, weight: 10 },
      ]);
    case 'swamp':
      return rng.weightedChoice([
        { item: 'swamp_reeds' as const, weight: 36 },
        { item: 'dead_stump' as const, weight: 20 },
        { item: 'mushroom_ring' as const, weight: 18 },
        { item: 'fallen_leaves' as const, weight: 12 },
        { item: 'hedge_shrub' as const, weight: 10 },
        { item: 'battle_relic' as const, weight: 4 },
      ]);
    case 'dirt':
      return rng.weightedChoice([
        { item: 'dead_stump' as const, weight: 24 },
        { item: 'fallen_leaves' as const, weight: 24 },
        { item: 'cracked_earth' as const, weight: 22 },
        { item: 'pebble_cairn' as const, weight: 18 },
        { item: 'swamp_reeds' as const, weight: 6 },
        { item: 'battle_relic' as const, weight: 6 },
      ]);
    case 'sand':
      return rng.weightedChoice([
        { item: 'sand_scrub' as const, weight: 48 },
        { item: 'cracked_earth' as const, weight: 28 },
        { item: 'pebble_cairn' as const, weight: 18 },
        { item: 'battle_relic' as const, weight: 6 },
      ]);
    case 'rough':
      return rng.weightedChoice([
        { item: 'pebble_cairn' as const, weight: 26 },
        { item: 'hedge_shrub' as const, weight: 18 },
        { item: 'cracked_earth' as const, weight: 18 },
        { item: 'dead_stump' as const, weight: 16 },
        { item: 'flowers_bed' as const, weight: 10 },
        { item: 'meadow_flora' as const, weight: 8 },
        { item: 'battle_relic' as const, weight: 4 },
      ]);
    case 'lava':
      return rng.weightedChoice([
        { item: 'lava_vent' as const, weight: 46 },
        { item: 'cracked_earth' as const, weight: 34 },
        { item: 'pebble_cairn' as const, weight: 14 },
        { item: 'battle_relic' as const, weight: 6 },
      ]);
    case 'subterranean':
      return rng.weightedChoice([
        { item: 'crystal_outcrop' as const, weight: 42 },
        { item: 'pebble_cairn' as const, weight: 34 },
        { item: 'mushroom_ring' as const, weight: 24 },
      ]);
    default:
      return null;
  }
}

function findAdjacentGuardTile(
  b: MapBuilder,
  spot: MapCoord,
  approachCoord: { x: number; y: number },
  zoneId?: number,
  avoidTownCenter?: { x: number; y: number },
): MapCoord | null {
  const isOk = (gx: number, gy: number, requireZone: boolean): boolean => {
    const gt = b.tile(gx, gy, spot.layer);
    if (!gt || !gt.passable || gt.terrain === 'water' || gt.terrain === 'rock' || gt.objectId) {
      return false;
    }
    if (avoidTownCenter && Math.max(Math.abs(gx - avoidTownCenter.x), Math.abs(gy - avoidTownCenter.y)) <= 2) {
      return false;
    }
    if (requireZone && zoneId !== undefined && gt.zoneId !== undefined && gt.zoneId !== zoneId) {
      return false;
    }
    return true;
  };

  for (const r of [1, 2, 3]) {
    let best: MapCoord | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const gx = spot.x + dx;
        const gy = spot.y + dy;
        if (!isOk(gx, gy, true)) continue;
        const d = dist(gx, gy, approachCoord.x, approachCoord.y);
        if (d < bestD) {
          bestD = d;
          best = { x: gx, y: gy, layer: spot.layer };
        }
      }
    }
    if (best) return best;
  }

  for (const r of [1, 2, 3]) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (isOk(spot.x + dx, spot.y + dy, false)) {
          return { x: spot.x + dx, y: spot.y + dy, layer: spot.layer };
        }
      }
    }
  }
  return null;
}

function placeResourceCompanion(
  b: MapBuilder,
  anchor: MapCoord,
  resource: ResourceType,
  amount: number,
  fallbackTerrain: TerrainType,
  zoneId?: number,
): MapCoord | null {
  for (const [dx, dy] of CARDINAL_DIRS) {
    const nx = anchor.x + dx;
    const ny = anchor.y + dy;
    const nt = b.tile(nx, ny, anchor.layer);
    if (
      !nt ||
      !nt.passable ||
      nt.terrain === 'water' ||
      nt.terrain === 'rock' ||
      nt.objectId ||
      nt.road !== 'none'
    ) {
      continue;
    }
    if (zoneId !== undefined && nt.zoneId !== undefined && nt.zoneId !== zoneId) continue;
    b.placeResourcePile({ x: nx, y: ny, layer: anchor.layer }, resource, amount, fallbackTerrain);
    return { x: nx, y: ny, layer: anchor.layer };
  }
  return null;
}

/**
 * Sawmill nestled against a lush forest edge with stacked timber/campfire and a guard.
 */
export function placeLoggingClearing(
  b: MapBuilder,
  preferred: MapCoord,
  townCoord: MapCoord,
  zoneId: number,
  fallbackTerrain: TerrainType,
  opts: {
    guardCreature: CreatureId;
    guardCount: number;
    woodPileAmount: number;
    searchRadius: number;
  },
): MapCoord | null {
  const spot =
    b.findFreeLandTile(preferred, opts.searchRadius, { zoneId, avoidRoads: true }) ??
    b.findFreeLandTile(preferred, opts.searchRadius + 2, { avoidRoads: false });
  if (!spot) return null;

  b.placeMine(spot, 'wood', null, fallbackTerrain);
  const st = b.tile(spot.x, spot.y, spot.layer);
  if (st) st.zoneId = zoneId;

  // Place guard before backdrop arc so steep hills never displace a home guard
  const guardSpot = findAdjacentGuardTile(b, spot, townCoord, zoneId, townCoord);
  if (guardSpot) {
    b.placeNeutralStack(guardSpot, opts.guardCreature, opts.guardCount, 'aggressive');
    const gt = b.tile(guardSpot.x, guardSpot.y, guardSpot.layer);
    if (gt) gt.zoneId = zoneId;
  }
  stampBackdropArc(b, spot, townCoord, 'forest', 3, true);
  b.laySmartRoad(townCoord, spot, spot.layer, 'dirt', fallbackTerrain);

  if (opts.woodPileAmount > 0) {
    placeResourceCompanion(b, spot, 'wood', opts.woodPileAmount, fallbackTerrain, zoneId);
  }
  return spot;
}

/**
 * Ore, Gold, or Precious Mine carved into a boulder/mountain ridge backdrop.
 */
export function placeMiningRidge(
  b: MapBuilder,
  preferred: MapCoord,
  townCoord: MapCoord,
  zoneId: number | undefined,
  resource: ResourceType,
  fallbackTerrain: TerrainType,
  opts: {
    guardCreature?: CreatureId;
    guardCount?: number;
    pileAmount?: number;
    searchRadius: number;
    connectRoad?: boolean;
  },
): MapCoord | null {
  const spot =
    (zoneId !== undefined
      ? b.findFreeLandTile(preferred, opts.searchRadius, { zoneId, avoidRoads: true })
      : null) ?? b.findFreeLandTile(preferred, opts.searchRadius + 2, { avoidRoads: true }) ??
    b.findFreeLandTile(preferred, opts.searchRadius + 3, { avoidRoads: false });
  if (!spot) return null;

  b.placeMine(spot, resource, null, fallbackTerrain);
  const st = b.tile(spot.x, spot.y, spot.layer);
  if (st) st.zoneId = zoneId ?? 0;

  if (opts.guardCreature && opts.guardCount && opts.guardCount > 0) {
    const guardSpot = findAdjacentGuardTile(
      b,
      spot,
      townCoord,
      zoneId,
      zoneId !== undefined ? townCoord : undefined,
    );
    if (guardSpot) {
      b.placeNeutralStack(guardSpot, opts.guardCreature, opts.guardCount, 'aggressive');
      const gt = b.tile(guardSpot.x, guardSpot.y, guardSpot.layer);
      if (gt) gt.zoneId = zoneId ?? 0;
    }
  }

  const backdropKind: MapObstacleKind =
    spot.layer === 1
      ? 'stalagmite'
      : resource === 'ore' || resource === 'gold'
        ? 'mountain'
        : 'boulder';
  stampBackdropArc(b, spot, townCoord, backdropKind, 2, true);
  if (opts.connectRoad) {
    b.laySmartRoad(townCoord, spot, spot.layer, 'dirt', fallbackTerrain);
  }
  if (opts.pileAmount && opts.pileAmount > 0 && resource !== 'gold') {
    placeResourceCompanion(b, spot, resource, opts.pileAmount, fallbackTerrain, zoneId);
  }
  return spot;
}

/**
 * Places a Water Wheel directly beside a river/lake shoreline (or carves a
 * natural 3–4 tile scenic pond + reeds if no open water is nearby).
 */
export function placeRiverfrontMill(
  b: MapBuilder,
  preferred: MapCoord,
  townCoord: MapCoord,
  fallbackTerrain: TerrainType,
  searchRadius: number,
  zoneId?: number,
): MapCoord | null {
  const layerTiles = b.map.layers[preferred.layer];
  let bestSpot: MapCoord | null = null;
  let bestD = Number.POSITIVE_INFINITY;

  for (let dy = -searchRadius; dy <= searchRadius; dy++) {
    for (let dx = -searchRadius; dx <= searchRadius; dx++) {
      const x = preferred.x + dx;
      const y = preferred.y + dy;
      if (x < 2 || y < 2 || x >= b.width - 2 || y >= b.height - 2) continue;
      const t = layerTiles[y][x];
      if (!t || !t.passable || t.terrain === 'water' || t.terrain === 'rock' || t.objectId) continue;
      if (zoneId !== undefined && t.zoneId !== zoneId) continue;
      let adjWater = false;
      for (const [wx, wy] of CARDINAL_DIRS) {
        if (layerTiles[y + wy]?.[x + wx]?.terrain === 'water') {
          adjWater = true;
          break;
        }
      }
      if (!adjWater) continue;
      const d = Math.hypot(dx, dy);
      if (d < bestD) {
        bestD = d;
        bestSpot = { x, y, layer: preferred.layer };
      }
    }
  }

  if (!bestSpot) {
    bestSpot =
      (zoneId !== undefined ? b.findFreeLandTile(preferred, searchRadius, { zoneId }) : null) ??
      b.findFreeLandTile(preferred, searchRadius + 2);
    if (!bestSpot) return null;

    // Carve a natural 2–3 tile brook/pond beside the mill
    let pondCount = 0;
    for (const [dx, dy] of RING_8) {
      if (pondCount >= 3) break;
      const nx = bestSpot.x + dx;
      const ny = bestSpot.y + dy;
      if (!isSafeBackdropTile(b, nx, ny, bestSpot.layer, true)) continue;
      const nt = b.tile(nx, ny, bestSpot.layer);
      if (nt) {
        nt.terrain = 'water';
        nt.passable = true;
        nt.obstacleKind = undefined;
        nt.decorKind = undefined;
        pondCount++;
      }
    }
  }

  b.placeObject({
    type: 'water_wheel',
    coord: bestSpot,
    name: 'Water Wheel',
    data: {},
    fallbackTerrain,
  });

  // Scatter reeds on adjacent land shore tiles
  for (const [dx, dy] of CARDINAL_DIRS) {
    const nt = b.tile(bestSpot.x + dx, bestSpot.y + dy, bestSpot.layer);
    if (
      nt &&
      nt.passable &&
      nt.terrain !== 'water' &&
      nt.terrain !== 'rock' &&
      !nt.objectId &&
      nt.road === 'none' &&
      !nt.decorKind
    ) {
      nt.decorKind = 'swamp_reeds';
    }
  }
  b.laySmartRoad(townCoord, bestSpot, bestSpot.layer, 'dirt', fallbackTerrain);
  return bestSpot;
}

/**
 * Crossroads wayside hamlet: clusters a Tavern or Trading Post, Stables or Windmill,
 * optional Campfire, and a directional lore Signpost flanking a road junction.
 */
export function placeCrossroadsHamlet(
  b: MapBuilder,
  rng: SeededRng,
  anchor: MapCoord,
  fallbackTerrain: TerrainType,
  opts: {
    signpostMessage: string;
    includeTradingPost?: boolean;
    includeTavern?: boolean;
    includeStables?: boolean;
    includeWindmill?: boolean;
    includeCampfire?: boolean;
    goldAmount?: number;
    secondaryAmount?: number;
    searchRadius?: number;
  },
): MapCoord | null {
  const rad = opts.searchRadius ?? 5;
  const centerSpot = b.findFreeLandTile(anchor, rad, { avoidRoads: false });
  if (!centerSpot) return null;

  const pickNear = (maxR = 3, avoidRoads = true): MapCoord | null =>
    b.findFreeLandTile(centerSpot, maxR, { avoidRoads }) ??
    b.findFreeLandTile(centerSpot, maxR + 1, { avoidRoads: false });

  if (opts.includeTavern) {
    const spot = pickNear(3, true);
    if (spot) {
      b.placeObject({
        type: 'tavern',
        coord: spot,
        name: 'Wayside Tavern',
        data: {},
        fallbackTerrain,
      });
    }
  }
  if (opts.includeTradingPost) {
    const spot = pickNear(3, true);
    if (spot) {
      b.placeObject({
        type: 'trading_post',
        coord: spot,
        name: 'Trading Post',
        data: {},
        fallbackTerrain,
      });
    }
  }
  if (opts.includeStables) {
    const spot = pickNear(4, true);
    if (spot) {
      b.placeObject({
        type: 'stables',
        coord: spot,
        name: 'Stables',
        data: {},
        fallbackTerrain,
      });
    }
  }
  if (opts.includeWindmill) {
    const spot = pickNear(4, true);
    if (spot) {
      b.placeObject({
        type: 'windmill',
        coord: spot,
        name: 'Windmill',
        data: {},
        fallbackTerrain,
      });
    }
  }
  if (opts.includeCampfire) {
    const spot = pickNear(3, true);
    if (spot) {
      b.placeObject({
        type: 'campfire',
        coord: spot,
        name: 'Campfire',
        data: {
          goldAmount: opts.goldAmount ?? 500,
          secondaryResourceType: 'wood',
          secondaryResourceAmount: opts.secondaryAmount ?? 5,
        },
        fallbackTerrain,
      });
    }
  }

  const signSpot = pickNear(3, false);
  if (signSpot) {
    b.placeObject({
      type: 'signpost',
      coord: signSpot,
      name: 'Signpost',
      data: { message: opts.signpostMessage },
      fallbackTerrain,
    });
  }

  // Roadside lantern milestone on one nearby shoulder tile adjacent to a road or bridge
  for (const [dx, dy] of RING_8) {
    const mx = centerSpot.x + dx;
    const my = centerSpot.y + dy;
    const nt = b.tile(mx, my, centerSpot.layer);
    if (
      !nt ||
      !nt.passable ||
      nt.terrain === 'water' ||
      nt.terrain === 'rock' ||
      nt.objectId ||
      nt.road !== 'none' ||
      nt.decorKind
    ) {
      continue;
    }
    let adjRoad = false;
    for (const [rx, ry] of RING_8) {
      const rt = b.tile(mx + rx, my + ry, centerSpot.layer);
      if (rt && (rt.road !== 'none' || rt.bridge)) {
        adjRoad = true;
        break;
      }
    }
    if (!adjRoad) continue;
    nt.decorKind = rng.chance(0.75) ? 'roadside_marker' : 'meadow_flora';
    break;
  }

  return centerSpot;
}

/**
 * Sacred grove / arcane sanctuary framing Shrines, Fountains, Magic Wells,
 * Temples, or Gardens of Revelation with standing stones or woodland canopy.
 */
export function placeSacredGlade(
  b: MapBuilder,
  rng: SeededRng,
  preferred: MapCoord,
  towardCoord: { x: number; y: number },
  objectType:
    | 'shrine_1'
    | 'shrine_2'
    | 'shrine_3'
    | 'fountain_of_youth'
    | 'magic_well'
    | 'temple'
    | 'garden_of_revelation'
    | 'witch_hut',
  name: string,
  data: Record<string, unknown>,
  fallbackTerrain: TerrainType,
  searchRadius = 5,
  zoneId?: number,
): MapCoord | null {
  const spot =
    (zoneId !== undefined
      ? b.findFreeLandTile(preferred, searchRadius, { zoneId, avoidRoads: true })
      : null) ?? b.findFreeLandTile(preferred, searchRadius + 1, { avoidRoads: true }) ??
    b.findFreeLandTile(preferred, searchRadius + 2, { avoidRoads: false });
  if (!spot) return null;

  b.placeObject({
    type: objectType,
    coord: spot,
    name,
    data,
    fallbackTerrain,
  });

  const t = b.tile(spot.x, spot.y, spot.layer);
  const propKind: MapObstacleKind =
    spot.layer === 1
      ? 'cavern_fungi'
      : objectType === 'fountain_of_youth' || objectType === 'garden_of_revelation'
        ? 'forest'
        : objectType === 'witch_hut'
          ? 'bone_cairn'
          : pickSanctuaryPropKind(t?.terrain ?? fallbackTerrain, spot.layer, rng);

  stampBackdropArc(b, spot, towardCoord, propKind, propKind === 'forest' ? 2 : 1, true);

  for (const [dx, dy] of RING_8) {
    const nt = b.tile(spot.x + dx, spot.y + dy, spot.layer);
    if (
      nt &&
      nt.passable &&
      nt.terrain !== 'water' &&
      nt.terrain !== 'rock' &&
      !nt.objectId &&
      nt.road === 'none' &&
      !nt.decorKind &&
      rng.chance(0.55)
    ) {
      nt.decorKind =
        objectType === 'witch_hut' &&
        nt.terrain !== 'snow' &&
        nt.terrain !== 'lava' &&
        nt.terrain !== 'sand'
          ? 'swamp_reeds'
          : pickDecorKindForTerrain(nt.terrain, rng, false, true) ?? 'meadow_flora';
    }
  }
  return spot;
}

/**
 * Ruined sanctuary framing Creature Banks, Artifacts, Obelisks, Learning Stones,
 * Star Axes, and Marletto Towers with ancient ruins, standing stones, or bone cairns.
 */
export function placeRuinedSanctuary(
  b: MapBuilder,
  rng: SeededRng,
  preferred: MapCoord,
  towardCoord: { x: number; y: number },
  fallbackTerrain: TerrainType,
  spec:
    | { kind: 'bank'; bankType: CreatureBankType; difficulty: DifficultyId }
    | { kind: 'artifact'; artifactId: ArtifactId }
    | {
        kind: 'landmark';
        type:
          | 'obelisk'
          | 'learning_stone'
          | 'star_axis'
          | 'marletto_tower'
          | 'garden_of_revelation'
          | 'arena'
          | 'mercenary_camp';
        name: string;
      },
  opts?: {
    zoneId?: number;
    searchRadius?: number;
    guardCreature?: CreatureId;
    guardCount?: number;
  },
): MapCoord | null {
  const rad = opts?.searchRadius ?? 5;
  const spot =
    (opts?.zoneId !== undefined
      ? b.findFreeLandTile(preferred, rad, { zoneId: opts.zoneId, avoidRoads: true })
      : null) ?? b.findFreeLandTile(preferred, rad + 2, { avoidRoads: true }) ??
    b.findFreeLandTile(preferred, rad + 3, { avoidRoads: false });
  if (!spot) return null;

  if (spec.kind === 'bank') {
    const bank = buildCreatureBankData(spec.bankType, rng, spec.difficulty);
    b.placeObject({
      type: 'creature_bank',
      coord: spot,
      name: bank.name,
      data: bank.data,
      fallbackTerrain,
    });
  } else if (spec.kind === 'artifact') {
    b.placeArtifact(spot, spec.artifactId, fallbackTerrain);
  } else {
    b.placeObject({
      type: spec.type,
      coord: spot,
      name: spec.name,
      data: {},
      fallbackTerrain,
    });
  }

  const st = b.tile(spot.x, spot.y, spot.layer);
  if (st) st.zoneId = opts?.zoneId ?? 0;

  if (opts?.guardCreature && opts.guardCount && opts.guardCount > 0) {
    const guardSpot = findAdjacentGuardTile(
      b,
      spot,
      towardCoord,
      opts?.zoneId,
      opts?.zoneId !== undefined ? towardCoord : undefined,
    );
    if (guardSpot) {
      b.placeNeutralStack(guardSpot, opts.guardCreature, opts.guardCount, 'aggressive');
      const gt = b.tile(guardSpot.x, guardSpot.y, guardSpot.layer);
      if (gt) gt.zoneId = opts?.zoneId ?? 0;
    }
  }

  const propKind: MapObstacleKind =
    spot.layer === 1
      ? spec.kind === 'bank'
        ? 'stalagmite'
        : 'cavern_fungi'
      : spec.kind === 'bank' && spec.bankType === 'crypt'
        ? 'bone_cairn'
        : pickSanctuaryPropKind(st?.terrain ?? fallbackTerrain, spot.layer, rng);

  stampBackdropArc(b, spot, towardCoord, propKind, 1, true);
  return spot;
}

/**
 * Strategic overlook / frontier outpost: Observation Tower, Garrison, Arena, or
 * Mercenary Camp accompanied by rugged rock outcrops and an optional lore signpost.
 */
export function placeFrontierOutpost(
  b: MapBuilder,
  preferred: MapCoord,
  towardCoord: { x: number; y: number },
  objectType: 'observation_tower' | 'garrison' | 'arena' | 'mercenary_camp',
  name: string,
  fallbackTerrain: TerrainType,
  opts?: {
    data?: Record<string, unknown>;
    searchRadius?: number;
    signpostMessage?: string;
  },
): MapCoord | null {
  const spot = b.findFreeLandTile(preferred, opts?.searchRadius ?? 5, { avoidRoads: false });
  if (!spot) return null;

  b.placeObject({
    type: objectType,
    coord: spot,
    name,
    ownerId: null,
    data: opts?.data ?? {},
    fallbackTerrain,
  });

  if (objectType !== 'garrison') {
    stampBackdropArc(b, spot, towardCoord, 'boulder', 1, true);
  }
  if (opts?.signpostMessage) {
    const signSpot = b.findFreeLandTile(spot, 2, { avoidRoads: false });
    if (signSpot && !b.tile(signSpot.x, signSpot.y, signSpot.layer)?.objectId) {
      b.placeObject({
        type: 'signpost',
        coord: signSpot,
        name: 'Signpost',
        data: { message: opts.signpostMessage },
        fallbackTerrain,
      });
    }
  }
  return spot;
}

/**
 * Scatters offshore reef clusters and navigational buoys inside navigable seas.
 */
export function decorateSeaLanes(
  b: MapBuilder,
  rng: SeededRng,
  cx: number,
  cy: number,
  rSeaIn: number,
  rSeaOut: number,
  playerCount: number,
  baseAngle: number,
  includeBuoys = true,
): void {
  const grid = b.map.layers[0];
  const { width, height } = b;
  const span = (Math.PI * 2) / playerCount;

  // Sprinkle small scenic coral/rock reef clusters well clear of shipyards/boats/whirlpools
  const reefTarget = Math.max(4, Math.min(28, Math.round((width / 36) * playerCount * 2)));
  let placedReefs = 0;
  for (let attempt = 0; attempt < reefTarget * 6 && placedReefs < reefTarget; attempt++) {
    const theta = rng.float(0, Math.PI * 2);
    const rr = rng.float(rSeaIn + 1.0, Math.max(rSeaIn + 1.2, rSeaOut - 0.8));
    const rx = Math.round(cx + Math.cos(theta) * rr);
    const ry = Math.round(cy + Math.sin(theta) * rr);
    if (rx < 3 || ry < 3 || rx >= width - 3 || ry >= height - 3) continue;
    const t = grid[ry][rx];
    if (!t || t.terrain !== 'water' || t.objectId || t.obstacleKind) continue;

    // Require open water ring so reefs never pinch narrow channels or block boats
    let waterNeighbors = 0;
    let objNearby = false;
    for (const [dx, dy] of RING_8) {
      const nt = grid[ry + dy]?.[rx + dx];
      if (!nt) continue;
      if (nt.objectId) {
        objNearby = true;
        break;
      }
      if (nt.terrain === 'water' && !nt.obstacleKind) waterNeighbors++;
    }
    if (objNearby || waterNeighbors < 7) continue;

    t.passable = false;
    t.obstacleKind = 'reef';
    placedReefs++;
  }

  // Place one navigational Buoy per sector inside open sea lanes
  if (includeBuoys) {
    for (let i = 0; i < playerCount; i++) {
      const ang = baseAngle + i * span + span * 0.14;
      const rMid = (rSeaIn + rSeaOut) * 0.5;
      const pref: MapCoord = {
        x: Math.max(2, Math.min(width - 3, Math.round(cx + Math.cos(ang) * rMid))),
        y: Math.max(2, Math.min(height - 3, Math.round(cy + Math.sin(ang) * rMid))),
        layer: 0,
      };
      const buoySpot = b.findFreeWaterTile(pref, 4);
      if (buoySpot) {
        b.placeObject({
          type: 'buoy',
          coord: buoySpot,
          name: 'Buoy',
          data: {},
        });
      }
    }
  }
}

function isNearProtectedAnchor(
  b: MapBuilder,
  x: number,
  y: number,
  layer: MapLayer,
): boolean {
  for (const [dx, dy] of RING_8) {
    const nt = b.tile(x + dx, y + dy, layer);
    if (!nt?.objectId) continue;
    const obj = b.map.objects[nt.objectId];
    if (obj && PROTECTED_NEIGHBOR_TYPES.has(obj.type)) return true;
  }
  return false;
}

function isTownFrameTileOpen(
  b: MapBuilder,
  x: number,
  y: number,
  layer: MapLayer,
  allowAdjacentObstacle = true,
): boolean {
  if (x < 1 || y < 1 || x >= b.width - 1 || y >= b.height - 1) return false;
  const t = b.tile(x, y, layer);
  if (!t || !t.passable || t.terrain === 'water' || t.terrain === 'rock') return false;
  if (t.objectId || t.bridge || t.road !== 'none') return false;
  if (
    b.map.grail.coord.layer === layer &&
    b.map.grail.coord.x === x &&
    b.map.grail.coord.y === y
  ) {
    return false;
  }
  if (isNearProtectedAnchor(b, x, y, layer)) return false;

  // Never block a narrow 1-tile corridor between two existing objects or walls
  let passableNeighbors = 0;
  for (const [dx, dy] of CARDINAL_DIRS) {
    const nt = b.tile(x + dx, y + dy, layer);
    if (nt && nt.passable && nt.terrain !== 'water' && nt.terrain !== 'rock') {
      passableNeighbors++;
    }
  }
  if (!allowAdjacentObstacle && passableNeighbors < 3) return false;
  if (passableNeighbors < 2) return false;
  return true;
}

function stampConnectedCluster(
  b: MapBuilder,
  candidates: Array<{ x: number; y: number; score: number }>,
  layer: MapLayer,
  kind: 'forest' | 'mountain',
  targetCount: number,
  fallbackTerrain: TerrainType,
): MapCoord[] {
  const placed: MapCoord[] = [];
  if (targetCount <= 0) return placed;
  for (const cand of candidates) {
    if (placed.length >= targetCount) break;
    if (!isTownFrameTileOpen(b, cand.x, cand.y, layer, placed.length > 0)) continue;
    if (
      placed.length >= 1 &&
      !placed.some((p) => Math.max(Math.abs(p.x - cand.x), Math.abs(p.y - cand.y)) <= 1)
    ) {
      continue;
    }
    const t = b.tile(cand.x, cand.y, layer);
    if (!t) continue;
    t.passable = false;
    t.obstacleKind = kind;
    t.decorKind = undefined;
    if (kind === 'mountain' && layer === 1 && t.terrain !== 'subterranean') {
      t.terrain = 'rock';
    }
    placed.push({ x: cand.x, y: cand.y, layer });
  }

  // Avoid lone 1-tile forest/mountain speckles
  if (placed.length === 1) {
    const only = placed[0];
    let hasAdjObs = false;
    for (const [dx, dy] of RING_8) {
      const nt = b.tile(only.x + dx, only.y + dy, only.layer);
      if (nt?.obstacleKind) {
        hasAdjObs = true;
        break;
      }
    }
    if (!hasAdjObs) {
      const t = b.tile(only.x, only.y, only.layer);
      if (t) {
        t.obstacleKind = undefined;
        t.passable = true;
        if (t.terrain === 'rock') t.terrain = fallbackTerrain;
      }
      return [];
    }
  }
  return placed;
}

function dressFocalContext(
  b: MapBuilder,
  rng: SeededRng,
  coord: MapCoord,
  kind: MapObstacleKind,
  biome: TerrainType,
): number {
  let placed = 0;
  const maxDecor =
    kind === 'scenic_pond' ||
    kind === 'ancient_statue' ||
    kind === 'ruined_wall' ||
    kind === 'ruins' ||
    kind === 'sunken_shrine' ||
    kind === 'standing_stones' ||
    kind === 'ancient_oak'
      ? rng.int(1, 2)
      : 0;
  if (maxDecor === 0) return 0;

  const decorPool: readonly MapDecorKind[] =
    kind === 'scenic_pond'
      ? biome === 'snow'
        ? (['snow_scrub', 'snow_drift', 'pebble_cairn'] as const)
        : biome === 'sand'
          ? (['sand_scrub', 'pebble_cairn'] as const)
          : biome === 'lava'
            ? (['cracked_earth', 'pebble_cairn'] as const)
            : (['swamp_reeds', 'meadow_flora', 'flowers_bed'] as const)
      : kind === 'ancient_oak'
        ? biome === 'snow'
          ? (['snow_drift', 'pine_sapling', 'pebble_cairn'] as const)
          : biome === 'lava'
            ? (['cracked_earth', 'pebble_cairn'] as const)
            : (['fallen_leaves', 'mushroom_ring', 'meadow_flora'] as const)
        : biome === 'snow'
          ? (['snow_drift', 'ancient_stones', 'pebble_cairn'] as const)
          : biome === 'sand'
            ? (['ancient_stones', 'pebble_cairn', 'sand_scrub'] as const)
            : biome === 'lava'
              ? (['cracked_earth', 'pebble_cairn'] as const)
              : biome === 'dirt' || biome === 'swamp'
                ? (['ancient_stones', 'fallen_leaves', 'mushroom_ring', 'pebble_cairn'] as const)
                : (['ancient_stones', 'fallen_leaves', 'flowers_bed', 'mushroom_ring'] as const);

  const offsets = rng.shuffle([...RING_8]);
  for (const [dx, dy] of offsets) {
    if (placed >= maxDecor) break;
    const nt = b.tile(coord.x + dx, coord.y + dy, coord.layer);
    if (!nt || !nt.passable || nt.terrain === 'water' || nt.terrain === 'rock') continue;
    if (nt.objectId || nt.obstacleKind || nt.decorKind || nt.road !== 'none' || nt.bridge) continue;
    if (
      b.map.grail.coord.layer === coord.layer &&
      b.map.grail.coord.x === coord.x + dx &&
      b.map.grail.coord.y === coord.y + dy
    ) {
      continue;
    }
    nt.decorKind = rng.pick(decorPool);
    placed++;
  }
  return placed;
}

/**
 * Frames a starting or neutral town with a HoMM3-style natural amphitheater:
 * a dramatic rear mountain ridge (with waterfall/ice arch), hugging forest groves,
 * 1–3 non-functional storybook focal landmarks, and lush ground storytelling flora
 * — while keeping the town tile, its immediate 8-neighbor ring, and roads 100% open.
 */
export function frameTownWithScenicBackdrop(
  b: MapBuilder,
  rng: SeededRng,
  townCoord: MapCoord,
  towardCenter: { x: number; y: number },
  biome: TerrainType,
  density = 1.0,
): number {
  const layer = townCoord.layer;
  const dClamped = clamp(density, 0.5, 1.5);
  const awayX = townCoord.x - towardCenter.x;
  const awayY = townCoord.y - towardCenter.y;
  const len = Math.hypot(awayX, awayY) || 1;
  const dirX = awayX / len;
  const dirY = awayY / len;
  // Perpendicular tangent vector for left/right flanking groves
  const perpX = -dirY;
  const perpY = dirX;

  let added = 0;

  // 1. Rear mountain/alpine ridge crescent (2.1..5.4 tiles behind town)
  const ridgeTarget = Math.max(3, Math.round(6 * dClamped));
  const ridgeCands: Array<{ x: number; y: number; score: number }> = [];
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const d = Math.hypot(dx, dy);
      if (d < 2.0 || d > 5.4) continue;
      const nx = townCoord.x + dx;
      const ny = townCoord.y + dy;
      if (!isTownFrameTileOpen(b, nx, ny, layer, true)) continue;
      const dot = (dx / d) * dirX + (dy / d) * dirY;
      if (dot < 0.05) continue;
      // Favor a curved backdrop arc at ~3.0-4.2 tiles behind the castle
      const score = dot * 1.4 - Math.abs(d - 3.3) * 0.35 + rng.float(-0.25, 0.25);
      ridgeCands.push({ x: nx, y: ny, score });
    }
  }
  ridgeCands.sort((a, z) => z.score - a.score);
  const ridgeTiles = stampConnectedCluster(
    b,
    ridgeCands,
    layer,
    'mountain',
    ridgeTarget,
    biome,
  );
  added += ridgeTiles.length;

  // Turn 1-2 front-facing ridge tiles into a cascading waterfall cliff or glacial ice arch!
  if (ridgeTiles.length >= 3 && biome !== 'lava' && biome !== 'sand') {
    const frontFirst = [...ridgeTiles].sort(
      (a, z) =>
        Math.hypot(a.x - townCoord.x, a.y - townCoord.y) -
        Math.hypot(z.x - townCoord.x, z.y - townCoord.y),
    );
    const featureCount = dClamped >= 1.15 && ridgeTiles.length >= 5 ? 2 : 1;
    for (let i = 0; i < featureCount; i++) {
      const rt = b.tile(frontFirst[i].x, frontFirst[i].y, layer);
      if (!rt) continue;
      if (biome === 'snow') {
        rt.obstacleKind = i === 0 ? 'waterfall_cliff' : 'ice_arch';
        rt.terrain = 'snow';
      } else {
        rt.obstacleKind = 'waterfall_cliff';
        rt.terrain = biome;
      }
    }
  }

  // 2. Flanking & rear hugging forest groves (both left and right sides of the town!)
  const groveTargetPerSide = Math.max(3, Math.round(4.5 * dClamped));
  for (const side of [-1, 1] as const) {
    const groveCands: Array<{ x: number; y: number; score: number }> = [];
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const d = Math.hypot(dx, dy);
        if (d < 2.0 || d > 5.8) continue;
        const nx = townCoord.x + dx;
        const ny = townCoord.y + dy;
        if (!isTownFrameTileOpen(b, nx, ny, layer, true)) continue;
        const dotAway = (dx / d) * dirX + (dy / d) * dirY;
        const dotSide = (dx / d) * (perpX * side) + (dy / d) * (perpY * side);
        if (dotAway < -0.55 || dotSide < 0.05) continue;
        const score = dotSide * 1.2 + dotAway * 0.4 - Math.abs(d - 3.6) * 0.3 + rng.float(-0.2, 0.2);
        groveCands.push({ x: nx, y: ny, score });
      }
    }
    groveCands.sort((a, z) => z.score - a.score);
    const grove = stampConnectedCluster(
      b,
      groveCands,
      layer,
      'forest',
      groveTargetPerSide,
      biome,
    );
    added += grove.length;
  }

  // 3. Foreground/flank storybook focal props inside the starting screen viewport
  //    (waterfall_cliff is intentionally excluded here so it only attaches to mountain ridges)
  const focalPool: readonly MapObstacleKind[] =
    biome === 'snow'
      ? (['ice_arch', 'snow_ruins', 'crag_arch', 'standing_stones', 'ancient_oak'] as const)
      : biome === 'lava'
        ? (['crag_arch', 'ruined_wall', 'bone_cairn', 'crater', 'ancient_oak'] as const)
        : biome === 'sand'
          ? (['desert_mesa', 'scenic_pond', 'crag_arch', 'sunken_shrine', 'ruins'] as const)
          : biome === 'dirt' || biome === 'swamp'
            ? (['sunken_shrine', 'scenic_pond', 'ruined_wall', 'ancient_oak', 'ancient_statue', 'bone_cairn'] as const)
            : (['ancient_oak', 'scenic_pond', 'sunken_shrine', 'fallen_log', 'ancient_statue', 'ruined_wall'] as const);

  const focalTarget = dClamped <= 0.65 ? 2 : dClamped >= 1.25 ? 4 : 3;
  const focalPlaced: MapCoord[] = [];
  const focalCands: Array<{ x: number; y: number; score: number }> = [];
  for (let dy = -7; dy <= 7; dy++) {
    for (let dx = -7; dx <= 7; dx++) {
      const d = Math.hypot(dx, dy);
      if (d < 2.6 || d > 6.8) continue;
      const nx = townCoord.x + dx;
      const ny = townCoord.y + dy;
      if (!isTownFrameTileOpen(b, nx, ny, layer, false)) continue;
      // Prefer scenic tiles in open air with decent clearance around them
      let open8 = 0;
      for (const [ox, oy] of RING_8) {
        const nt = b.tile(nx + ox, ny + oy, layer);
        if (nt && nt.passable && nt.terrain !== 'water' && nt.terrain !== 'rock' && !nt.objectId) {
          open8++;
        }
      }
      if (open8 < 5) continue;
      focalCands.push({
        x: nx,
        y: ny,
        score: (open8 * 0.25) - Math.abs(d - 4.4) * 0.3 + rng.float(-0.5, 0.5),
      });
    }
  }
  focalCands.sort((a, z) => z.score - a.score);
  for (const cand of focalCands) {
    if (focalPlaced.length >= focalTarget) break;
    if (focalPlaced.some((p) => dist(p.x, p.y, cand.x, cand.y) < 3.0)) continue;
    const t = b.tile(cand.x, cand.y, layer);
    if (!t || !isTownFrameTileOpen(b, cand.x, cand.y, layer, false)) continue;
    const prop = focalPool[focalPlaced.length % focalPool.length];
    t.passable = false;
    t.obstacleKind = prop;
    t.decorKind = undefined;
    const coord: MapCoord = { x: cand.x, y: cand.y, layer };
    focalPlaced.push(coord);
    added++;
    added += dressFocalContext(b, rng, coord, prop, biome);
  }

  // 4. Clustered passable ground flora ring around castle walls, obstacles & roads (radius 1.2..6.6)
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const d = Math.hypot(dx, dy);
      if (d < 1.2 || d > 6.6) continue;
      const nx = townCoord.x + dx;
      const ny = townCoord.y + dy;
      const t = b.tile(nx, ny, layer);
      if (!t || !t.passable || t.terrain === 'water' || t.terrain === 'rock') continue;
      if (t.objectId || t.obstacleKind || t.decorKind || t.road !== 'none' || t.bridge) continue;
      if (
        b.map.grail.coord.layer === layer &&
        b.map.grail.coord.x === nx &&
        b.map.grail.coord.y === ny
      ) {
        continue;
      }
      let nearRoad = false;
      let nearFeature = false;
      let nearRuinOrTown = false;
      for (const [rx, ry] of RING_8) {
        const nt = b.tile(nx + rx, ny + ry, layer);
        if (!nt) continue;
        if (Math.abs(rx) + Math.abs(ry) === 1 && nt.road !== 'none') nearRoad = true;
        if (nt.obstacleKind) {
          nearFeature = true;
          if (
            nt.obstacleKind === 'ruins' ||
            nt.obstacleKind === 'ruined_wall' ||
            nt.obstacleKind === 'snow_ruins' ||
            nt.obstacleKind === 'ancient_statue' ||
            nt.obstacleKind === 'standing_stones' ||
            nt.obstacleKind === 'sunken_shrine' ||
            nt.obstacleKind === 'crag_arch'
          ) {
            nearRuinOrTown = true;
          }
        }
        if (nt.objectId && b.map.objects[nt.objectId]?.type === 'town') {
          nearFeature = true;
          nearRuinOrTown = true;
        }
      }
      const baseChance = nearFeature
        ? clamp(0.40 * dClamped, 0.20, 0.58)
        : clamp(0.18 * dClamped, 0.08, 0.30);
      if (!rng.chance(baseChance)) continue;
      const kind = pickDecorKindForTerrain(t.terrain, rng, nearRoad, nearRuinOrTown);
      if (kind) {
        t.decorKind = kind;
        added++;
      }
    }
  }

  return added;
}

/**
 * Populates open expanses across the entire surface map with cohesive,
 * non-functional HoMM3-style storybook dioramas (forested glades + fallen logs,
 * waterfall cliffs, glacial ice sanctuaries, woodland ponds, ruined walls & statues).
 */
export function sculptStorybookScenery(
  b: MapBuilder,
  rng: SeededRng,
  density = 1.0,
  opts?: { isCaldera?: boolean; isMarsh?: boolean; isArchipelago?: boolean },
): number {
  const { width, height } = b;
  const grid = b.map.layers[0];
  const dClamped = clamp(density, 0.5, 1.5);
  const stride = Math.round(clamp(9 - dClamped * 2, 5, 9));
  const maxObsRatio = clamp(0.34 + (dClamped - 1.0) * 0.08, 0.25, 0.42);

  let totalSurface = 0;
  let obstacleSurface = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      totalSurface++;
      if (grid[y][x].obstacleKind) obstacleSurface++;
    }
  }

  let added = 0;
  for (let cy = 3; cy < height - 3; cy += stride) {
    for (let cx = 3; cx < width - 3; cx += stride) {
      if (obstacleSurface / Math.max(1, totalSurface) >= maxObsRatio) {
        return added;
      }
      const jx = clamp(cx + rng.int(-Math.floor(stride / 3), Math.floor(stride / 3)), 3, width - 4);
      const jy = clamp(cy + rng.int(-Math.floor(stride / 3), Math.floor(stride / 3)), 3, height - 4);
      const center = grid[jy][jx];
      if (!center || !isTownFrameTileOpen(b, jx, jy, 0, false)) continue;

      // Require an open pocket inside a 5x5 neighborhood so we fill empty fields, not choke valleys
      let openCount = 0;
      let totalCount = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nt = grid[jy + dy]?.[jx + dx];
          if (!nt) continue;
          totalCount++;
          if (
            nt.passable &&
            nt.terrain !== 'water' &&
            nt.terrain !== 'rock' &&
            !nt.objectId &&
            nt.road === 'none'
          ) {
            openCount++;
          }
        }
      }
      if (totalCount === 0 || openCount / totalCount < 0.62) continue;

      // Skip sparse chance proportional to density
      if (!rng.chance(clamp(0.68 * dClamped, 0.35, 0.96))) continue;

      const biome = center.terrain;
      const roll = rng.int(0, 4);

      if (biome === 'snow') {
        if (roll === 0 || roll === 1) {
          // Glacial sanctuary: snow pines + ice_arch, snow_ruins, or ancient_oak
          const gCands = [
            { x: jx, y: jy, score: 2 },
            { x: jx + 1, y: jy, score: 1.8 },
            { x: jx, y: jy - 1, score: 1.7 },
            { x: jx - 1, y: jy, score: 1.5 },
            { x: jx + 1, y: jy - 1, score: 1.4 },
          ];
          const placed = stampConnectedCluster(b, gCands, 0, 'forest', dClamped >= 1.2 ? 4 : 3, biome);
          obstacleSurface += placed.length;
          added += placed.length;
          const spot = b.findFreeLandTile({ x: jx, y: jy + 1, layer: 0 }, 2, { avoidRoads: true });
          if (spot && isTownFrameTileOpen(b, spot.x, spot.y, 0, false)) {
            const st = grid[spot.y][spot.x];
            const prop: MapObstacleKind = rng.pick(['ice_arch', 'snow_ruins', 'ancient_oak'] as const);
            st.passable = false;
            st.obstacleKind = prop;
            st.decorKind = undefined;
            obstacleSurface++;
            added++;
            added += dressFocalContext(b, rng, spot, prop, biome);
          }
        } else if (roll === 2) {
          // Alpine ridge + waterfall cliff (strictly attached to mountain neighbor)
          const mCands = [
            { x: jx, y: jy, score: 2 },
            { x: jx - 1, y: jy, score: 1.8 },
            { x: jx + 1, y: jy, score: 1.6 },
            { x: jx, y: jy - 1, score: 1.5 },
          ];
          const placed = stampConnectedCluster(b, mCands, 0, 'mountain', 3, biome);
          if (placed.length >= 2) {
            const ft = grid[placed[0].y][placed[0].x];
            ft.obstacleKind = 'waterfall_cliff';
            ft.terrain = 'snow';
          }
          obstacleSurface += placed.length;
          added += placed.length;
        } else if (roll === 3) {
          // Frozen glacial relic + pine flank
          const prop: MapObstacleKind = rng.pick(['ice_arch', 'snow_ruins', 'crag_arch'] as const);
          center.passable = false;
          center.obstacleKind = prop;
          center.decorKind = undefined;
          obstacleSurface++;
          added++;
          added += dressFocalContext(b, rng, { x: jx, y: jy, layer: 0 }, prop, biome);
          const gCands = [
            { x: jx - 1, y: jy - 1, score: 2 },
            { x: jx, y: jy - 1, score: 1.9 },
            { x: jx + 1, y: jy - 1, score: 1.6 },
          ];
          const placed = stampConnectedCluster(b, gCands, 0, 'forest', 2, biome);
          obstacleSurface += placed.length;
          added += placed.length;
        } else {
          // Ancient frost crystals / ruins
          const prop: MapObstacleKind = rng.pick(['snow_ruins', 'crater', 'sunken_shrine'] as const);
          center.passable = false;
          center.obstacleKind = prop;
          center.decorKind = undefined;
          obstacleSurface++;
          added++;
          added += dressFocalContext(b, rng, { x: jx, y: jy, layer: 0 }, prop, biome);
        }
      } else if (biome === 'lava' || opts?.isCaldera) {
        if (roll <= 1) {
          const mCands = [
            { x: jx, y: jy, score: 2 },
            { x: jx + 1, y: jy, score: 1.8 },
            { x: jx, y: jy - 1, score: 1.6 },
          ];
          const placed = stampConnectedCluster(b, mCands, 0, 'mountain', 2, biome);
          obstacleSurface += placed.length;
          added += placed.length;
        } else {
          const prop: MapObstacleKind = rng.pick([
            'ruined_wall',
            'bone_cairn',
            'crater',
            'boulder',
            'crag_arch',
            'ancient_oak',
          ] as const);
          center.passable = false;
          center.obstacleKind = prop;
          center.decorKind = undefined;
          obstacleSurface++;
          added++;
          added += dressFocalContext(b, rng, { x: jx, y: jy, layer: 0 }, prop, biome);
        }
      } else if (biome === 'sand') {
        const prop: MapObstacleKind =
          roll <= 1
            ? 'desert_mesa'
            : roll === 2
              ? 'scenic_pond'
              : rng.pick(['ruins', 'crag_arch', 'sunken_shrine'] as const);
        center.passable = false;
        center.obstacleKind = prop;
        center.decorKind = undefined;
        obstacleSurface++;
        added++;
        added += dressFocalContext(b, rng, { x: jx, y: jy, layer: 0 }, prop, biome);
      } else {
        if (roll === 0) {
          // Forested glade + fallen log or ancient oak
          const gCands = [
            { x: jx, y: jy, score: 2 },
            { x: jx - 1, y: jy, score: 1.9 },
            { x: jx + 1, y: jy, score: 1.7 },
            { x: jx, y: jy - 1, score: 1.6 },
            { x: jx - 1, y: jy - 1, score: 1.4 },
          ];
          const placed = stampConnectedCluster(b, gCands, 0, 'forest', dClamped >= 1.2 ? 4 : 3, biome);
          obstacleSurface += placed.length;
          added += placed.length;
          const propSpot = b.findFreeLandTile({ x: jx, y: jy + 1, layer: 0 }, 2, { avoidRoads: true });
          if (propSpot && isTownFrameTileOpen(b, propSpot.x, propSpot.y, 0, false)) {
            const prop: MapObstacleKind = rng.chance(0.5) ? 'ancient_oak' : 'fallen_log';
            grid[propSpot.y][propSpot.x].passable = false;
            grid[propSpot.y][propSpot.x].obstacleKind = prop;
            grid[propSpot.y][propSpot.x].decorKind = undefined;
            obstacleSurface++;
            added++;
            added += dressFocalContext(b, rng, propSpot, prop, biome);
          }
        } else if (roll === 1 && !opts?.isMarsh && !opts?.isArchipelago) {
          // Waterfall cliff & mountain crag (strictly attached to mountain neighbor)
          const mCands = [
            { x: jx, y: jy, score: 2 },
            { x: jx + 1, y: jy, score: 1.8 },
            { x: jx, y: jy - 1, score: 1.7 },
            { x: jx - 1, y: jy, score: 1.5 },
          ];
          const placed = stampConnectedCluster(b, mCands, 0, 'mountain', 3, biome);
          if (placed.length >= 2) {
            const wt = grid[placed[0].y][placed[0].x];
            wt.obstacleKind = 'waterfall_cliff';
            wt.terrain = biome;
          }
          obstacleSurface += placed.length;
          added += placed.length;
        } else if (roll === 2) {
          // Scenic woodland pond + flanking trees + shore flora
          center.passable = false;
          center.obstacleKind = 'scenic_pond';
          center.decorKind = undefined;
          obstacleSurface++;
          added++;
          added += dressFocalContext(b, rng, { x: jx, y: jy, layer: 0 }, 'scenic_pond', biome);
          const gCands = [
            { x: jx - 1, y: jy - 1, score: 2 },
            { x: jx, y: jy - 1, score: 1.8 },
            { x: jx + 1, y: jy - 1, score: 1.5 },
          ];
          const placed = stampConnectedCluster(b, gCands, 0, 'forest', 2, biome);
          obstacleSurface += placed.length;
          added += placed.length;
        } else {
          // Forgotten kingdom ruins / shrine / statue / crag arch
          const prop: MapObstacleKind = rng.pick([
            'ruined_wall',
            'ancient_statue',
            'ruins',
            'fallen_log',
            'sunken_shrine',
            'crag_arch',
            'ancient_oak',
          ] as const);
          center.passable = false;
          center.obstacleKind = prop;
          center.decorKind = undefined;
          obstacleSurface++;
          added++;
          added += dressFocalContext(b, rng, { x: jx, y: jy, layer: 0 }, prop, biome);
        }
      }
    }
  }

  return added;
}

/**
 * Populates passable, non-blocking biome ground flora, snowdrifts, crystal shards,
 * rune flagstones, battle relics & wayside markers using clustered value noise so
 * plains, alpine snowfields, groves, riverbanks, and caverns look hand-dressed.
 */
export function decorateBiomeMicroFlora(
  map: AdventureMap,
  rng: SeededRng,
  density = 0.28,
): number {
  const { width, height } = map;
  const grid = map.layers[0];
  const clusterNoise = new ValueNoise2D(rng.fork(909));
  let placed = 0;

  const hasSameDecorWithin = (x: number, y: number, kind: MapDecorKind, radius: number): boolean => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (grid[y + dy]?.[x + dx]?.decorKind === kind) return true;
      }
    }
    return false;
  };

  for (let y = 1; y < height - 1; y++) {
    const row = grid[y];
    for (let x = 1; x < width - 1; x++) {
      const tile: MapTile = row[x];
      if (!tile.passable || tile.terrain === 'water' || tile.terrain === 'rock') continue;
      if (tile.objectId || tile.obstacleKind || tile.decorKind || tile.road !== 'none' || tile.bridge) {
        continue;
      }
      if (
        map.grail.coord.layer === 0 &&
        map.grail.coord.x === x &&
        map.grail.coord.y === y
      ) {
        continue;
      }

      let nearForest = false;
      let nearMountain = false;
      let nearWater = false;
      let nearRoad = false;
      let nearTown = false;
      let nearRuinOrTown = false;
      for (const [dx, dy] of RING_8) {
        const nt = grid[y + dy]?.[x + dx];
        if (!nt) continue;
        if (
          nt.obstacleKind === 'forest' ||
          nt.obstacleKind === 'fallen_log' ||
          nt.obstacleKind === 'ancient_oak'
        ) {
          nearForest = true;
        }
        if (
          nt.obstacleKind === 'mountain' ||
          nt.obstacleKind === 'waterfall_cliff' ||
          nt.obstacleKind === 'ice_arch' ||
          nt.obstacleKind === 'snow_ruins' ||
          nt.obstacleKind === 'ruined_wall' ||
          nt.obstacleKind === 'crag_arch'
        ) {
          nearMountain = true;
        }
        if (
          nt.obstacleKind === 'ruins' ||
          nt.obstacleKind === 'ruined_wall' ||
          nt.obstacleKind === 'snow_ruins' ||
          nt.obstacleKind === 'ancient_statue' ||
          nt.obstacleKind === 'standing_stones' ||
          nt.obstacleKind === 'sunken_shrine' ||
          nt.obstacleKind === 'crag_arch'
        ) {
          nearRuinOrTown = true;
        }
        if (nt.terrain === 'water' || nt.obstacleKind === 'scenic_pond') nearWater = true;
        if (nt.road !== 'none') nearRoad = true;
        if (nt.objectId && map.objects[nt.objectId]?.type === 'town') {
          nearTown = true;
          nearRuinOrTown = true;
        }
      }

      const patch = clusterNoise.fbm(x * 0.22 + 4.7, y * 0.22 + 1.9, 2);
      const hasEdgeAnchor =
        nearForest || nearMountain || nearWater || nearRoad || nearTown || nearRuinOrTown;
      let chance = hasEdgeAnchor
        ? density * (0.55 + patch * 0.75)
        : density * Math.max(0.06, (patch - 0.36) * 1.45);
      if (nearForest) chance += 0.20;
      if (nearMountain) chance += 0.15;
      if (nearWater) chance += 0.18;
      if (nearRoad) chance += 0.10;
      if (nearTown) chance += 0.14;
      if (nearRuinOrTown) chance += 0.12;
      if (tile.terrain === 'swamp' || tile.terrain === 'snow') chance += 0.08;
      if (!rng.chance(Math.min(0.62, chance))) continue;

      let kind =
        nearWater && tile.terrain !== 'lava' && tile.terrain !== 'snow' && rng.chance(0.45)
          ? 'swamp_reeds'
          : pickDecorKindForTerrain(tile.terrain, rng, nearRoad, nearRuinOrTown);
      if (
        kind &&
        (kind === 'roadside_marker' || kind === 'battle_relic') &&
        hasSameDecorWithin(x, y, kind, 2)
      ) {
        kind = pickDecorKindForTerrain(tile.terrain, rng, false, nearRuinOrTown);
        if (kind === 'roadside_marker' || kind === 'battle_relic') kind = null;
      }
      if (kind) {
        tile.decorKind = kind;
        placed++;
      }
    }
  }

  // Subtle passable crystal outcrops, pebble cairns & mushroom rings inside underground caverns
  if (map.hasUnderground) {
    const undGrid = map.layers[1];
    for (let y = 2; y < height - 2; y++) {
      const row = undGrid[y];
      for (let x = 2; x < width - 2; x++) {
        const tile = row[x];
        if (!tile.passable || tile.terrain === 'rock' || tile.terrain === 'water') continue;
        if (tile.objectId || tile.obstacleKind || tile.decorKind || tile.road !== 'none') continue;
        if (!rng.chance(clamp(density * 0.55, 0.1, 0.24))) continue;
        tile.decorKind = pickDecorKindForTerrain('subterranean', rng, false, false) ?? 'crystal_outcrop';
        placed++;
      }
    }
  }

  return placed;
}

/**
 * Adds underground cavern ambiance (bioluminescent fungi clusters & glowing amber
 * stalagmites) along cavern edges without blocking tunnels or gates.
 */
export function decorateUndergroundCaverns(
  b: MapBuilder,
  rng: SeededRng,
): number {
  if (!b.map.hasUnderground) return 0;
  const grid = b.map.layers[1];
  const { width, height } = b;
  let placed = 0;

  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const tile = grid[y][x];
      if (!tile.passable || tile.terrain === 'rock' || tile.terrain === 'water') continue;
      if (tile.objectId || tile.obstacleKind || tile.road !== 'none') continue;

      let nearWall = false;
      let openNeighbors = 0;
      let adjObject = false;
      for (const [dx, dy] of RING_8) {
        const nt = grid[y + dy]?.[x + dx];
        if (!nt) continue;
        if (nt.obstacleKind === 'cavern_wall') nearWall = true;
        if (nt.objectId) adjObject = true;
        if (nt.passable && nt.terrain !== 'rock' && nt.terrain !== 'water') openNeighbors++;
      }
      if (!nearWall || adjObject || openNeighbors < 4) continue;
      if (!rng.chance(0.11)) continue;

      tile.passable = false;
      tile.obstacleKind = rng.chance(0.52) ? 'cavern_fungi' : 'stalagmite';
      placed++;
    }
  }
  return placed;
}
