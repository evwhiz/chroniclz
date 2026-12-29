// =============================================================================
// Authentic HoMM III Adventure Map A* Pathfinding
// =============================================================================
// Supports:
// - 8-directional movement (100 orthogonal / 141 diagonal base cost)
// - Native terrain bonus & Pathfinding secondary skill penalty mitigation
// - Dirt / Gravel / Cobblestone road speed bonuses
// - Embarking onto empty boats & disembarking onto passable coast tiles
// - Water movement with Navigation skill & Castle Lighthouse bonuses
// - Subterranean Gates, Two-Way / One-Way Monoliths, and Whirlpools
// - Blocking objects, Border Guards (Keymaster colors), neutral guards, enemy heroes
// - Exact turnIndex (0 = green this turn, >0 = red future turns) & remaining movement

import {
  BASE_BOAT_MOVEMENT,
  CASTLE_CREATURE_IDS,
  DIAGONAL_MOVEMENT_MULTIPLIER,
  FACTION_META,
  INFERNO_CREATURE_IDS,
  NECROPOLIS_CREATURE_IDS,
  RAMPART_CREATURE_IDS,
  ROAD_MOVEMENT_MULTIPLIER,
  TERRAIN_MOVEMENT_COST,
  TOWER_CREATURE_IDS,
} from '../core';
import type {
  AdventureMap,
  AdventureObject,
  BorderGuardColor,
  FactionId,
  GameState,
  HeroState,
  MapCoord,
  MapLayer,
  MapTile,
  PlayerState,
  SkillLevel,
  TownState,
} from '../core';
import { ARTIFACTS } from '../data';

export type PathStepAction = 'walk' | 'sail' | 'embark' | 'disembark' | 'teleport';

export interface PathStep {
  coord: MapCoord;
  cost: number;
  totalCost: number;
  /** 0 = reachable on the current turn (green); >0 = future turns (red). */
  turnIndex: number;
  /** Movement points remaining after stepping onto this tile. */
  remainingMovement: number;
  action: PathStepAction;
  portalObjectId?: string;
  boatObjectId?: string;
}

export interface PathResult {
  reachable: boolean;
  steps: PathStep[];
  /** Convenience coordinate array aligned with `HeroState.plannedPath`. */
  coords: MapCoord[];
  totalCost: number;
  /** 0 if already at goal or unreachable; 1 if reachable this turn, etc. */
  turnsRequired: number;
  /** Neutral monster object ID guarding the path's terminal ZoC tile, if any. */
  guardedByObjectId?: string;
  /** True if stepping to the end of this path initiates combat (monster, ZoC, enemy hero/town/bank). */
  triggersCombat?: boolean;
  /** Friendly hero ID when clicking an allied hero to initiate Hero-to-Hero Exchange. */
  exchangeWithHeroId?: string;
}

export interface PathfindingContext {
  start?: MapCoord;
  heroes?: Record<string, HeroState>;
  players?: PlayerState[];
  towns?: Record<string, TownState>;
  currentMovement?: number;
  maxMovement?: number;
  visitedKeymasterColors?: BorderGuardColor[];
  allowWaterWalk?: boolean;
  allowFly?: boolean;
}

export interface MoveCostOptions {
  allowWaterWalk?: boolean;
  allowFly?: boolean;
}

const ORTHO_BASE_COST = 100;
const DIAG_BASE_COST = Math.round(100 * DIAGONAL_MOVEMENT_MULTIPLIER); // 141

const DIRS: readonly { dx: number; dy: number; diag: boolean }[] = [
  { dx: 0, dy: -1, diag: false },
  { dx: 1, dy: 0, diag: false },
  { dx: 0, dy: 1, diag: false },
  { dx: -1, dy: 0, diag: false },
  { dx: 1, dy: -1, diag: true },
  { dx: 1, dy: 1, diag: true },
  { dx: -1, dy: 1, diag: true },
  { dx: -1, dy: -1, diag: true },
];

const CASTLE_CREATURE_SET = new Set<string>(CASTLE_CREATURE_IDS);
const NECRO_CREATURE_SET = new Set<string>(NECROPOLIS_CREATURE_IDS);
const RAMPART_CREATURE_SET = new Set<string>(RAMPART_CREATURE_IDS);
const TOWER_CREATURE_SET = new Set<string>(TOWER_CREATURE_IDS);
const INFERNO_CREATURE_SET = new Set<string>(INFERNO_CREATURE_IDS);

function getSkillLevel(
  hero: HeroState,
  skillId: 'pathfinding' | 'navigation',
): SkillLevel | null {
  const found = hero.secondarySkills.find((s) => s.skillId === skillId);
  return found ? found.level : null;
}

/**
 * Determine if the hero's entire living army shares a single faction native
 * terrain (e.g. Castle/Rampart on grass, Necropolis on dirt, Tower on snow, Inferno on lava).
 */
function getHeroNativeFaction(hero: HeroState): FactionId | null {
  let faction: FactionId | null = null;
  for (const slot of hero.army) {
    if (!slot || slot.count <= 0) continue;
    let slotFaction: FactionId | null = null;
    if (CASTLE_CREATURE_SET.has(slot.creatureId)) slotFaction = 'castle';
    else if (NECRO_CREATURE_SET.has(slot.creatureId)) slotFaction = 'necropolis';
    else if (RAMPART_CREATURE_SET.has(slot.creatureId)) slotFaction = 'rampart';
    else if (TOWER_CREATURE_SET.has(slot.creatureId)) slotFaction = 'tower';
    else if (INFERNO_CREATURE_SET.has(slot.creatureId)) slotFaction = 'inferno';
    else return null; // Neutral units negate native terrain bonus

    if (faction === null) faction = slotFaction;
    else if (faction !== slotFaction) return null;
  }
  return faction;
}

/**
 * Compute daily movement points for a hero sailing in a boat, accounting for
 * Navigation secondary skill, owned Lighthouses (object or Castle town building),
 * and sea-movement artifacts.
 */
export function getHeroSeaMaxMovement(
  hero: HeroState,
  map?: AdventureMap,
  towns?: Record<string, TownState>,
): number {
  let base = BASE_BOAT_MOVEMENT;
  const nav = getSkillLevel(hero, 'navigation');
  if (nav === 'basic') base = Math.round(base * 1.5);
  else if (nav === 'advanced') base = Math.round(base * 2.0);
  else if (nav === 'expert') base = Math.round(base * 2.5);

  let hasLighthouse = false;
  if (towns) {
    for (const town of Object.values(towns)) {
      if (town.ownerId === hero.ownerId && town.buildings.includes('lighthouse')) {
        hasLighthouse = true;
        break;
      }
    }
  }
  if (!hasLighthouse && map) {
    for (const obj of Object.values(map.objects)) {
      if (!obj.consumed && obj.type === 'lighthouse' && obj.ownerId === hero.ownerId) {
        hasLighthouse = true;
        break;
      }
    }
  }
  if (hasLighthouse) base += 500;

  for (const artId of Object.values(hero.equipment)) {
    if (!artId) continue;
    const def = ARTIFACTS[artId];
    if (def) {
      for (const eff of def.effects) {
        if (eff.kind === 'sea_movement') base += eff.value;
      }
    } else if (artId === 'sea_captains_hat') {
      base += 500;
    } else if (artId === 'necklace_of_ocean_guidance') {
      base += 1000;
    }
  }

  return base;
}

/**
 * Compute authentic HoMM III movement cost to step from `from` to adjacent `to`.
 * Returns `Infinity` if the step is impossible.
 */
function heroCanFly(hero: HeroState, allowFlyOverride?: boolean): boolean {
  if (allowFlyOverride !== undefined) return allowFlyOverride;
  if (hero.temporaryBonuses?.flyActiveToday) return true;
  if (hero.equipment.cape === 'angel_wings') return true;
  return Object.values(hero.equipment).includes('angel_wings');
}

export function getTileMoveCost(
  map: AdventureMap,
  from: MapCoord | MapTile,
  to: MapCoord | MapTile,
  hero: HeroState,
  options?: MoveCostOptions,
): number {
  if (from.layer !== to.layer) return 0;
  const fromTile = map.layers[from.layer]?.[from.y]?.[from.x];
  const toTile = map.layers[to.layer]?.[to.y]?.[to.x];
  if (!fromTile || !toTile) return Number.POSITIVE_INFINITY;

  const isDiag = from.x !== to.x && from.y !== to.y;
  const base = isDiag ? DIAG_BASE_COST : ORTHO_BASE_COST;

  const effectiveAllowFly = heroCanFly(hero, options?.allowFly);

  if (effectiveAllowFly) {
    return base;
  }

  if (toTile.terrain === 'water') {
    if (!toTile.passable) return Number.POSITIVE_INFINITY;
    return base;
  }

  if (!toTile.passable || toTile.terrain === 'rock') {
    return Number.POSITIVE_INFINITY;
  }

  // Road bonus applies when stepping from a road onto a road (classic HoMM III).
  if (fromTile.road !== 'none' && toTile.road !== 'none') {
    const mult = ROAD_MOVEMENT_MULTIPLIER[toTile.road];
    return Math.max(25, Math.round(base * mult));
  }

  let terrainCost = TERRAIN_MOVEMENT_COST[toTile.terrain];
  if (!Number.isFinite(terrainCost)) return Number.POSITIVE_INFINITY;

  // Native terrain eliminates terrain penalty.
  const nativeFaction = getHeroNativeFaction(hero);
  if (nativeFaction && FACTION_META[nativeFaction].nativeTerrain === toTile.terrain) {
    terrainCost = 100;
  } else if (terrainCost > 100) {
    const pf = getSkillLevel(hero, 'pathfinding');
    if (pf === 'basic') {
      terrainCost = Math.max(100, terrainCost - 25);
    } else if (pf === 'advanced') {
      terrainCost = Math.max(100, terrainCost - 50);
    } else if (pf === 'expert') {
      terrainCost = 100;
    }
  }

  return Math.round((base * terrainCost) / 100);
}

/** Objects that can be walked *through* without stopping to interact. */
function isPassThroughObject(
  obj: AdventureObject,
  hero: HeroState,
  allyOwnerIds: Set<string>,
  visitedKeyColors: Set<BorderGuardColor>,
): boolean {
  if (obj.consumed) return true;
  switch (obj.type) {
    case 'grail_dig_site':
    case 'signpost':
    case 'subterranean_gate':
    case 'monolith_two_way':
    case 'monolith_one_way_in':
    case 'monolith_one_way_out':
    case 'whirlpool':
      return true;
    case 'town':
      return Boolean(obj.ownerId && allyOwnerIds.has(obj.ownerId));
    case 'garrison':
      return Boolean(obj.ownerId && allyOwnerIds.has(obj.ownerId));
    case 'border_guard':
      return Boolean(obj.data.keyColor && visitedKeyColors.has(obj.data.keyColor));
    case 'boat':
      return obj.data.boatHeroId === hero.id;
    default:
      return false;
  }
}

/** Objects that can be targeted as the *final* tile of a hero's path. */
function isTargetableObject(
  obj: AdventureObject,
  inBoat: boolean,
  hero: HeroState,
): boolean {
  if (obj.consumed) return true;
  if (inBoat) {
    return (
      obj.type === 'flotsam' ||
      obj.type === 'sea_chest' ||
      obj.type === 'buoy' ||
      obj.type === 'whirlpool' ||
      obj.type === 'lighthouse' ||
      (obj.type === 'boat' && (!obj.data.boatHeroId || obj.data.boatHeroId === hero.id))
    );
  }
  // On land: cannot walk onto pure sea objects unless embarking on an empty boat.
  if (obj.type === 'flotsam' || obj.type === 'sea_chest' || obj.type === 'buoy') {
    return false;
  }
  return true;
}

interface PortalEdge {
  to: MapCoord;
  objectId: string;
  requiresBoat: boolean;
}

function buildPortalGraph(map: AdventureMap): Map<number, PortalEdge[]> {
  const { width, height } = map;
  const layerSize = width * height;
  const tileKey = (c: MapCoord) => c.layer * layerSize + c.y * width + c.x;

  const edges = new Map<number, PortalEdge[]>();
  const addEdge = (from: MapCoord, edge: PortalEdge) => {
    const k = tileKey(from);
    let list = edges.get(k);
    if (!list) {
      list = [];
      edges.set(k, list);
    }
    list.push(edge);
  };

  const twoWayByChannel = new Map<number, AdventureObject[]>();
  const oneWayInByChannel = new Map<number, AdventureObject[]>();
  const oneWayOutByChannel = new Map<number, AdventureObject[]>();
  const whirlpools: AdventureObject[] = [];

  for (const obj of Object.values(map.objects)) {
    if (obj.consumed) continue;
    if (obj.type === 'subterranean_gate' && obj.data.targetCoord) {
      addEdge(obj.coord, {
        to: obj.data.targetCoord,
        objectId: obj.id,
        requiresBoat: false,
      });
    } else if (obj.type === 'monolith_two_way') {
      if (obj.data.targetCoord) {
        addEdge(obj.coord, {
          to: obj.data.targetCoord,
          objectId: obj.id,
          requiresBoat: false,
        });
      }
      if (obj.data.portalChannel !== undefined) {
        const ch = obj.data.portalChannel;
        const arr = twoWayByChannel.get(ch) ?? [];
        arr.push(obj);
        twoWayByChannel.set(ch, arr);
      }
    } else if (obj.type === 'monolith_one_way_in') {
      if (obj.data.targetCoord) {
        addEdge(obj.coord, {
          to: obj.data.targetCoord,
          objectId: obj.id,
          requiresBoat: false,
        });
      }
      if (obj.data.portalChannel !== undefined) {
        const ch = obj.data.portalChannel;
        const arr = oneWayInByChannel.get(ch) ?? [];
        arr.push(obj);
        oneWayInByChannel.set(ch, arr);
      }
    } else if (obj.type === 'monolith_one_way_out') {
      if (obj.data.portalChannel !== undefined) {
        const ch = obj.data.portalChannel;
        const arr = oneWayOutByChannel.get(ch) ?? [];
        arr.push(obj);
        oneWayOutByChannel.set(ch, arr);
      }
    } else if (obj.type === 'whirlpool') {
      whirlpools.push(obj);
    }
  }

  // Link Two-Way Monoliths sharing the same channel.
  for (const group of twoWayByChannel.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = 0; j < group.length; j++) {
        if (i === j) continue;
        addEdge(group[i].coord, {
          to: group[j].coord,
          objectId: group[i].id,
          requiresBoat: false,
        });
      }
    }
  }

  // Link One-Way Monolith entrances to matching exits.
  for (const [ch, inputs] of oneWayInByChannel.entries()) {
    const outputs = oneWayOutByChannel.get(ch);
    if (!outputs) continue;
    for (const inp of inputs) {
      for (const out of outputs) {
        addEdge(inp.coord, {
          to: out.coord,
          objectId: inp.id,
          requiresBoat: false,
        });
      }
    }
  }

  // Link Whirlpools pairwise.
  for (let i = 0; i < whirlpools.length; i++) {
    for (let j = 0; j < whirlpools.length; j++) {
      if (i === j) continue;
      addEdge(whirlpools[i].coord, {
        to: whirlpools[j].coord,
        objectId: whirlpools[i].id,
        requiresBoat: true,
      });
    }
  }

  return edges;
}

/** Fast flat binary min-heap storing node indices keyed by `fScores[node]`. */
class MinHeap {
  private heap: Int32Array;
  private len = 0;
  private fScores: Float64Array;

  constructor(capacity: number, fScores: Float64Array) {
    this.heap = new Int32Array(Math.max(64, capacity));
    this.fScores = fScores;
  }

  get size(): number {
    return this.len;
  }

  push(node: number): void {
    if (this.len >= this.heap.length) {
      const next = new Int32Array(this.heap.length * 2);
      next.set(this.heap);
      this.heap = next;
    }
    let idx = this.len++;
    this.heap[idx] = node;
    const f = this.fScores[node];
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      const pNode = this.heap[parent];
      if (this.fScores[pNode] <= f) break;
      this.heap[idx] = pNode;
      this.heap[parent] = node;
      idx = parent;
    }
  }

  pop(): number {
    const top = this.heap[0];
    const last = this.heap[--this.len];
    if (this.len > 0) {
      this.heap[0] = last;
      const f = this.fScores[last];
      let idx = 0;
      while (true) {
        const left = (idx << 1) + 1;
        const right = left + 1;
        let smallest = idx;
        let smallestF = f;

        if (left < this.len) {
          const lf = this.fScores[this.heap[left]];
          if (lf < smallestF) {
            smallest = left;
            smallestF = lf;
          }
        }
        if (right < this.len) {
          const rf = this.fScores[this.heap[right]];
          if (rf < smallestF) {
            smallest = right;
          }
        }
        if (smallest === idx) break;
        const tmp = this.heap[smallest];
        this.heap[smallest] = last;
        this.heap[idx] = tmp;
        idx = smallest;
      }
    }
    return top;
  }
}

const ACTION_WALK = 0;
const ACTION_SAIL = 1;
const ACTION_EMBARK = 2;
const ACTION_DISEMBARK = 3;
const ACTION_TELEPORT = 4;

const ACTION_CODE_TO_NAME: readonly PathStepAction[] = [
  'walk',
  'sail',
  'embark',
  'disembark',
  'teleport',
];

function isGameState(input: AdventureMap | GameState): input is GameState {
  return 'map' in input && 'players' in input;
}

/**
 * Returns the alive neutral monster guarding `coord` via its 3×3 Zone of Control
 * (the monster's own tile or any of the 8 adjacent tiles on the same layer).
 * Town entrances, impassable terrain, and water tiles are never guarded by land monsters.
 */
export function getGuardingMonsterAt(
  mapOrState: AdventureMap | GameState,
  coord: MapCoord,
): AdventureObject | null {
  const map = isGameState(mapOrState) ? mapOrState.map : mapOrState;
  const layerTiles = map.layers[coord.layer];
  if (!layerTiles) return null;
  const centerTile = layerTiles[coord.y]?.[coord.x];
  if (!centerTile || !centerTile.passable || centerTile.terrain === 'water' || centerTile.terrain === 'rock') {
    return null;
  }

  // Town entrances are safe zones and never intercepted by adjacent neutral ZoC
  const centerObj = centerTile.objectId ? map.objects[centerTile.objectId] : undefined;
  if (centerObj && !centerObj.consumed) {
    if (centerObj.type === 'town') return null;
    if (centerObj.type === 'neutral_stack' && (centerObj.data.stackCount ?? 1) > 0) {
      return centerObj;
    }
  }

  // Check all 8 surrounding tiles on the same layer for an alive neutral monster
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = coord.x + dx;
      const ny = coord.y + dy;
      const adjTile = layerTiles[ny]?.[nx];
      if (!adjTile || !adjTile.objectId) continue;
      const adjObj = map.objects[adjTile.objectId];
      if (
        adjObj &&
        !adjObj.consumed &&
        adjObj.type === 'neutral_stack' &&
        (adjObj.data.stackCount ?? 1) > 0
      ) {
        return adjObj;
      }
    }
  }

  return null;
}

/**
 * Returns all passable land tiles in a neutral monster's 3×3 Zone of Control
 * (used for crimson/amber ZoC perimeter hover highlights).
 */
export function getMonsterGuardZone(
  mapOrState: AdventureMap | GameState,
  monster: AdventureObject,
): MapCoord[] {
  if (
    !monster ||
    monster.consumed ||
    monster.type !== 'neutral_stack' ||
    (monster.data.stackCount ?? 1) <= 0
  ) {
    return [];
  }
  const map = isGameState(mapOrState) ? mapOrState.map : mapOrState;
  const layerTiles = map.layers[monster.coord.layer];
  if (!layerTiles) return [];

  const zone: MapCoord[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = monster.coord.x + dx;
      const ny = monster.coord.y + dy;
      const tile = layerTiles[ny]?.[nx];
      if (!tile || !tile.passable || tile.terrain === 'water' || tile.terrain === 'rock') {
        continue;
      }
      const obj = tile.objectId ? map.objects[tile.objectId] : undefined;
      if (obj && !obj.consumed && obj.type === 'town') continue;
      zone.push({ x: nx, y: ny, layer: monster.coord.layer });
    }
  }
  return zone;
}

function buildZocMap(map: AdventureMap): Map<number, string> {
  const { width, height } = map;
  const layerSize = width * height;
  const zocMap = new Map<number, string>();

  for (const obj of Object.values(map.objects)) {
    if (obj.consumed || obj.type !== 'neutral_stack' || (obj.data.stackCount ?? 1) <= 0) {
      continue;
    }
    const zone = getMonsterGuardZone(map, obj);
    for (const c of zone) {
      const k = c.layer * layerSize + c.y * width + c.x;
      // Prefer the monster standing directly on the tile if multiple overlap
      if (!zocMap.has(k) || (c.x === obj.coord.x && c.y === obj.coord.y)) {
        zocMap.set(k, obj.id);
      }
    }
  }
  return zocMap;
}

/**
 * Find the optimal HoMM III adventure map path for `hero` to `goal`.
 * Accepts either `(map, hero, goal, context?)` or `(gameState, hero, goal, context?)`.
 */
export function findPath(
  mapOrState: AdventureMap | GameState,
  hero: HeroState,
  goal: MapCoord,
  context?: PathfindingContext,
): PathResult {
  const map = isGameState(mapOrState) ? mapOrState.map : mapOrState;
  const heroes =
    context?.heroes ?? (isGameState(mapOrState) ? mapOrState.heroes : undefined);

  const start: MapCoord = context?.start ?? hero.coord;
  const { width, height } = map;

  const emptyResult: PathResult = {
    reachable: false,
    steps: [],
    coords: [],
    totalCost: 0,
    turnsRequired: 0,
  };

  if (
    goal.x < 0 ||
    goal.x >= width ||
    goal.y < 0 ||
    goal.y >= height ||
    (goal.layer !== 0 && goal.layer !== 1)
  ) {
    return emptyResult;
  }
  if (goal.layer === 1 && !map.hasUnderground) {
    return emptyResult;
  }
  if (start.x === goal.x && start.y === goal.y && start.layer === goal.layer) {
    return {
      reachable: true,
      steps: [],
      coords: [],
      totalCost: 0,
      turnsRequired: 0,
    };
  }

  const goalTile = map.layers[goal.layer]?.[goal.y]?.[goal.x];
  const canFly = heroCanFly(hero, context?.allowFly);
  if (!goalTile || (!canFly && (!goalTile.passable || goalTile.terrain === 'rock'))) {
    return emptyResult;
  }

  // Friendly Hero-to-Hero Exchange: clicking another alive same-owner hero
  // paths to the closest adjacent passable tile (or 0-step path if already adjacent)
  if (heroes) {
    const targetFriendly = Object.values(heroes).find(
      (other) =>
        other.alive &&
        other.id !== hero.id &&
        other.ownerId === hero.ownerId &&
        !other.garrisonedTownId &&
        other.coord.x === goal.x &&
        other.coord.y === goal.y &&
        other.coord.layer === goal.layer,
    );
    if (targetFriendly) {
      const chebyshev = Math.max(
        Math.abs(start.x - goal.x),
        Math.abs(start.y - goal.y),
      );
      if (start.layer === goal.layer && chebyshev <= 1) {
        return {
          reachable: true,
          steps: [],
          coords: [],
          totalCost: 0,
          turnsRequired: 0,
          exchangeWithHeroId: targetFriendly.id,
        };
      }
      // Find lowest-cost reachable adjacent passable tile next to targetFriendly
      let bestAdj: PathResult | null = null;
      const layerTiles = map.layers[goal.layer];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const ax = goal.x + dx;
          const ay = goal.y + dy;
          const adjTile = layerTiles?.[ay]?.[ax];
          if (!adjTile || !adjTile.passable || adjTile.terrain === 'water' || adjTile.terrain === 'rock') {
            continue;
          }
          const adjCoord: MapCoord = { x: ax, y: ay, layer: goal.layer };
          const occupiedByOther = Object.values(heroes).some(
            (h) =>
              h.alive &&
              h.id !== hero.id &&
              !h.garrisonedTownId &&
              h.coord.x === ax &&
              h.coord.y === ay &&
              h.coord.layer === goal.layer,
          );
          if (occupiedByOther) continue;
          const res = findPathInternal(mapOrState, hero, adjCoord, context, true);
          if (res.reachable && !res.triggersCombat) {
            if (!bestAdj || res.totalCost < bestAdj.totalCost) {
              bestAdj = res;
            }
          }
        }
      }
      if (bestAdj) {
        return {
          ...bestAdj,
          exchangeWithHeroId: targetFriendly.id,
        };
      }
      return emptyResult;
    }
  }

  // Pass 1: Strict ZoC avoidance on intermediate steps (allows entering ZoC only on the goal tile)
  const strictRes = findPathInternal(mapOrState, hero, goal, context, true);
  if (strictRes.reachable) return strictRes;

  // Pass 2: If no unguarded detour exists (choke-point monster), allow entering ZoC with penalty
  // and truncate the path at the first ZoC tile so the hero engages the blocking guard!
  return findPathInternal(mapOrState, hero, goal, context, false);
}

function findPathInternal(
  mapOrState: AdventureMap | GameState,
  hero: HeroState,
  goal: MapCoord,
  context: PathfindingContext | undefined,
  avoidIntermediateZoc: boolean,
): PathResult {
  const map = isGameState(mapOrState) ? mapOrState.map : mapOrState;
  const heroes =
    context?.heroes ?? (isGameState(mapOrState) ? mapOrState.heroes : undefined);
  const players =
    context?.players ?? (isGameState(mapOrState) ? mapOrState.players : undefined);
  const towns =
    context?.towns ?? (isGameState(mapOrState) ? mapOrState.towns : undefined);

  const start: MapCoord = context?.start ?? hero.coord;
  const { width, height } = map;

  const emptyResult: PathResult = {
    reachable: false,
    steps: [],
    coords: [],
    totalCost: 0,
    turnsRequired: 0,
  };

  // Determine allied owners and visited keymaster colors.
  const allyOwnerIds = new Set<string>([hero.ownerId]);
  const visitedKeyColors = new Set<BorderGuardColor>(
    context?.visitedKeymasterColors ?? [],
  );
  if (players) {
    const heroPlayer = players.find((p) => p.id === hero.ownerId);
    if (heroPlayer) {
      for (const c of heroPlayer.visitedKeymasterColors) {
        visitedKeyColors.add(c);
      }
      for (const p of players) {
        if (p.team === heroPlayer.team) allyOwnerIds.add(p.id);
      }
    }
  }

  // Index heroes by tile key for fast blocking / target checks.
  const layerSize = width * height;
  const tileKey = (x: number, y: number, layer: MapLayer) =>
    layer * layerSize + y * width + x;

  const heroAtTile = new Map<number, HeroState>();
  if (heroes) {
    for (const other of Object.values(heroes)) {
      if (!other.alive || other.id === hero.id || other.garrisonedTownId) continue;
      heroAtTile.set(tileKey(other.coord.x, other.coord.y, other.coord.layer), other);
    }
  }

  const zocMap = buildZocMap(map);
  const portalEdges = buildPortalGraph(map);
  const hasPortals = portalEdges.size > 0;

  // State index: ((inBoat ? 1 : 0) * 2 + layer) * layerSize + y * width + x
  const totalStates = 4 * layerSize;
  const encodeState = (x: number, y: number, layer: MapLayer, inBoat: boolean) =>
    ((inBoat ? 2 : 0) + layer) * layerSize + y * width + x;

  const gScores = new Float64Array(totalStates);
  gScores.fill(Number.POSITIVE_INFINITY);
  const fScores = new Float64Array(totalStates);
  fScores.fill(Number.POSITIVE_INFINITY);
  const parentState = new Int32Array(totalStates);
  parentState.fill(-1);
  const stepCostArr = new Float64Array(totalStates);
  const stepActionArr = new Uint8Array(totalStates);
  const closed = new Uint8Array(totalStates);
  const stepPortalId = new Map<number, string>();
  const stepBoatId = new Map<number, string>();

  const allowWaterWalk =
    context?.allowWaterWalk !== undefined
      ? context.allowWaterWalk
      : Boolean(hero.temporaryBonuses?.waterWalkActiveToday);
  const allowFly = heroCanFly(hero, context?.allowFly);
  const moveOpts: MoveCostOptions = { allowWaterWalk, allowFly };

  // Minimum per-tile cost is 50 (cobblestone orthogonal). When portals exist,
  // use a lightweight admissible heuristic (0 if portals could teleport closer
  // across distant regions, or scaled octile when direct).
  const octile = (x: number, y: number, tx: number, ty: number) => {
    const dx = Math.abs(x - tx);
    const dy = Math.abs(y - ty);
    const minD = dx < dy ? dx : dy;
    const maxD = dx > dy ? dx : dy;
    return minD * 70 + (maxD - minD) * 50;
  };

  // Pre-collect portal entries for admissible cross-layer / portal heuristic.
  const portalEntries: Array<{ coord: MapCoord; exitDistToGoal: number }> = [];
  if (hasPortals) {
    for (const [fromKey, list] of portalEdges.entries()) {
      const fLayer = (fromKey >= layerSize ? 1 : 0) as MapLayer;
      const rem = fromKey - fLayer * layerSize;
      const fy = Math.floor(rem / width);
      const fx = rem - fy * width;
      let bestExitDist = Number.POSITIVE_INFINITY;
      for (const e of list) {
        if (e.to.layer === goal.layer) {
          const d = octile(e.to.x, e.to.y, goal.x, goal.y);
          if (d < bestExitDist) bestExitDist = d;
        } else {
          bestExitDist = 0;
        }
      }
      if (Number.isFinite(bestExitDist)) {
        portalEntries.push({
          coord: { x: fx, y: fy, layer: fLayer },
          exitDistToGoal: bestExitDist,
        });
      }
    }
  }

  const heuristic = (x: number, y: number, layer: MapLayer): number => {
    let best =
      layer === goal.layer
        ? octile(x, y, goal.x, goal.y)
        : Number.POSITIVE_INFINITY;
    if (hasPortals) {
      for (let i = 0; i < portalEntries.length; i++) {
        const pe = portalEntries[i];
        if (pe.coord.layer !== layer) continue;
        const d = octile(x, y, pe.coord.x, pe.coord.y) + pe.exitDistToGoal;
        if (d < best) best = d;
      }
    }
    return Number.isFinite(best) ? best : 0;
  };

  const startState = encodeState(start.x, start.y, start.layer, hero.inBoat);
  gScores[startState] = 0;
  fScores[startState] = heuristic(start.x, start.y, start.layer);

  const open = new MinHeap(512, fScores);
  open.push(startState);

  let foundGoalState = -1;

  while (open.size > 0) {
    const cur = open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;

    const rem0 = cur % layerSize;
    const cx = rem0 % width;
    const cy = (rem0 - cx) / width;
    const meta = (cur - rem0) / layerSize;
    const cLayer = (meta & 1) as MapLayer;
    const cInBoat = (meta >> 1) === 1;

    if (cx === goal.x && cy === goal.y && cLayer === goal.layer) {
      foundGoalState = cur;
      break;
    }

    const curG = gScores[cur];
    const curCoord: MapCoord = { x: cx, y: cy, layer: cLayer };
    const curTileKey = tileKey(cx, cy, cLayer);

    // 1. Portal / Subterranean Gate / Monolith / Whirlpool transitions
    const pEdges = portalEdges.get(curTileKey);
    if (pEdges) {
      for (let i = 0; i < pEdges.length; i++) {
        const edge = pEdges[i];
        if (edge.requiresBoat && !cInBoat) continue;
        if (!edge.requiresBoat && cInBoat) continue;
        const destTile = map.layers[edge.to.layer]?.[edge.to.y]?.[edge.to.x];
        if (!destTile || !destTile.passable) continue;
        // Don't teleport onto an occupied enemy tile unless it is the goal.
        const destKey = tileKey(edge.to.x, edge.to.y, edge.to.layer);
        const isGoalDest =
          edge.to.x === goal.x &&
          edge.to.y === goal.y &&
          edge.to.layer === goal.layer;
        if (!isGoalDest && heroAtTile.has(destKey)) continue;

        const nextState = encodeState(edge.to.x, edge.to.y, edge.to.layer, cInBoat);
        if (closed[nextState]) continue;
        const nextG = curG + 1; // tiny tie-break cost so non-portal 0-cost loops never form
        if (nextG < gScores[nextState]) {
          gScores[nextState] = nextG;
          fScores[nextState] = nextG + heuristic(edge.to.x, edge.to.y, edge.to.layer);
          parentState[nextState] = cur;
          stepCostArr[nextState] = 0;
          stepActionArr[nextState] = ACTION_TELEPORT;
          stepPortalId.set(nextState, edge.objectId);
          open.push(nextState);
        }
      }
    }

    // 2. 8-directional neighbor expansion
    const layerTiles = map.layers[cLayer];
    for (let d = 0; d < 8; d++) {
      const dir = DIRS[d];
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

      const nextTile = layerTiles[ny][nx];
      if (!nextTile.passable && !allowFly) continue;
      if (nextTile.terrain === 'rock' && !allowFly) continue;

      // Classic HoMM III: 8-way land movement allows diagonal travel between
      // adjacent mountains, forests, or cliffs (e.g., stepping diagonally into a
      // Gold Mine). Only prevent hopping diagonally across a river without a
      // boat/bridge or sailing diagonally across a solid land isthmus.
      if (dir.diag && !allowFly) {
        const adj1 = layerTiles[cy][nx];
        const adj2 = layerTiles[ny][cx];
        const w1 = adj1.terrain === 'water' && !adj1.bridge;
        const w2 = adj2.terrain === 'water' && !adj2.bridge;
        if (!cInBoat && !allowWaterWalk && nextTile.terrain !== 'water') {
          if (w1 && w2) continue;
        } else if (cInBoat && nextTile.terrain === 'water') {
          if (!w1 && !w2) continue;
        }
      }

      const isGoalTile = nx === goal.x && ny === goal.y && cLayer === goal.layer;
      const nextKey = tileKey(nx, ny, cLayer);
      const nextObj = nextTile.objectId ? map.objects[nextTile.objectId] : undefined;
      const otherHero = heroAtTile.get(nextKey);

      // Cannot pass through another hero; can only end path on them (interact / battle).
      if (otherHero && !isGoalTile) continue;

      // 3x3 Monster Zone of Control: avoid intermediate ZoC tiles on pass 1 so unguarded
      // detours are always preferred; on pass 2 allow with heavy penalty (truncated at first ZoC).
      const nextZocGuardId = !allowFly ? zocMap.get(nextKey) : undefined;
      if (nextZocGuardId && !isGoalTile && !zocMap.has(curTileKey)) {
        if (avoidIntermediateZoc) continue;
      }

      let nextInBoat = cInBoat;
      let actionCode = cInBoat ? ACTION_SAIL : ACTION_WALK;
      let stepCost = 0;
      let embarkBoatId: string | undefined;

      if (!cInBoat) {
        // Currently on land.
        if (nextTile.terrain === 'water') {
          if (allowFly || (allowWaterWalk && nextTile.passable)) {
            actionCode = ACTION_WALK;
            stepCost = dir.diag ? DIAG_BASE_COST : ORTHO_BASE_COST;
          } else if (
            nextObj &&
            !nextObj.consumed &&
            nextObj.type === 'boat' &&
            !nextObj.data.boatHeroId
          ) {
            // Embark onto adjacent empty boat!
            nextInBoat = true;
            actionCode = ACTION_EMBARK;
            stepCost = 200; // A* planning weight; exact turn consumption applied in annotation
            embarkBoatId = nextObj.id;
          } else {
            continue;
          }
        } else {
          // Land -> Land
          if (nextObj && !nextObj.consumed) {
            if (!isGoalTile) {
              if (!allowFly && !isPassThroughObject(nextObj, hero, allyOwnerIds, visitedKeyColors)) {
                continue;
              }
            } else if (!allowFly && !isTargetableObject(nextObj, false, hero)) {
              continue;
            }
          }
          stepCost = getTileMoveCost(
            map,
            curCoord,
            { x: nx, y: ny, layer: cLayer },
            hero,
            moveOpts,
          );
        }
      } else {
        // Currently in a boat.
        if (nextTile.terrain === 'water') {
          if (nextObj && !nextObj.consumed) {
            if (!isGoalTile) {
              if (!isPassThroughObject(nextObj, hero, allyOwnerIds, visitedKeyColors)) {
                continue;
              }
            } else if (!isTargetableObject(nextObj, true, hero)) {
              continue;
            }
          }
          actionCode = ACTION_SAIL;
          stepCost = dir.diag ? DIAG_BASE_COST : ORTHO_BASE_COST;
        } else {
          // Disembark onto adjacent passable land tile.
          if (nextObj && !nextObj.consumed) {
            if (!isGoalTile) {
              if (!isPassThroughObject(nextObj, hero, allyOwnerIds, visitedKeyColors)) {
                continue;
              }
            } else if (!isTargetableObject(nextObj, false, hero)) {
              continue;
            }
          }
          nextInBoat = false;
          actionCode = ACTION_DISEMBARK;
          stepCost = 200;
        }
      }

      if (!Number.isFinite(stepCost)) continue;

      const zocPenalty = nextZocGuardId && !isGoalTile ? 5000 : 0;
      const nextState = encodeState(nx, ny, cLayer, nextInBoat);
      if (closed[nextState]) continue;

      const tentativeG = curG + stepCost + zocPenalty;
      if (tentativeG < gScores[nextState]) {
        gScores[nextState] = tentativeG;
        fScores[nextState] = tentativeG + heuristic(nx, ny, cLayer);
        parentState[nextState] = cur;
        stepCostArr[nextState] = stepCost;
        stepActionArr[nextState] = actionCode;
        if (embarkBoatId) stepBoatId.set(nextState, embarkBoatId);
        else stepBoatId.delete(nextState);
        stepPortalId.delete(nextState);
        open.push(nextState);
      }
    }
  }

  if (foundGoalState === -1) {
    return emptyResult;
  }

  // Reconstruct state chain from goal back to start.
  const stateChain: number[] = [];
  let cursor = foundGoalState;
  while (cursor !== startState && cursor !== -1) {
    stateChain.push(cursor);
    cursor = parentState[cursor];
  }
  stateChain.reverse();

  // Annotate every step with exact HoMM III turnIndex & remainingMovement.
  const landMaxMove = Math.max(100, context?.maxMovement ?? hero.maxMovement);
  const seaMaxMove = Math.max(100, getHeroSeaMaxMovement(hero, map, towns));
  let curRem = context?.currentMovement ?? hero.movement;
  let curTurn = 0;
  let curInBoat = hero.inBoat;
  let cumulativeCost = 0;

  const steps: PathStep[] = [];
  const coords: MapCoord[] = [];

  let guardedByObjectId: string | undefined;
  let triggersCombat = false;

  for (let i = 0; i < stateChain.length; i++) {
    const s = stateChain[i];
    const rem0 = s % layerSize;
    const x = rem0 % width;
    const y = (rem0 - x) / width;
    const meta = (s - rem0) / layerSize;
    const layer = (meta & 1) as MapLayer;
    const action = ACTION_CODE_TO_NAME[stepActionArr[s]];
    const turnMax = curInBoat ? seaMaxMove : landMaxMove;

    let actualCost = stepCostArr[s];

    if (action === 'teleport') {
      actualCost = 0;
    } else if (action === 'embark' || action === 'disembark') {
      if (curRem <= 0) {
        curTurn += 1;
        curRem = turnMax;
      }
      // Classic HoMM III: embarking or disembarking consumes all remaining
      // movement points for the current turn.
      actualCost = curRem;
      curRem = 0;
      curInBoat = action === 'embark';
    } else {
      if (canTakeMoveStepThisTurn(curRem, actualCost)) {
        curRem = Math.max(0, curRem - actualCost);
      } else {
        curTurn += 1;
        const nextTurnMax = curInBoat ? seaMaxMove : landMaxMove;
        curRem = Math.max(0, nextTurnMax - actualCost);
      }
    }

    cumulativeCost += actualCost;
    const coord: MapCoord = { x, y, layer };
    const step: PathStep = {
      coord,
      cost: actualCost,
      totalCost: cumulativeCost,
      turnIndex: curTurn,
      remainingMovement: curRem,
      action,
    };
    const pid = stepPortalId.get(s);
    if (pid) step.portalObjectId = pid;
    const bid = stepBoatId.get(s);
    if (bid) step.boatObjectId = bid;

    steps.push(step);
    coords.push(coord);

    // If stepping into a monster's 3x3 ZoC, stop the path here (combat triggers on entry!)
    if (!allowFly) {
      const guardId = zocMap.get(tileKey(x, y, layer));
      if (guardId) {
        guardedByObjectId = guardId;
        triggersCombat = true;
        break;
      }
    }
  }

  // Check whether the final tile itself triggers non-ZoC combat (enemy hero, enemy/neutral town, bank, garrison)
  if (!triggersCombat && coords.length > 0) {
    const endCoord = coords[coords.length - 1];
    const endKey = tileKey(endCoord.x, endCoord.y, endCoord.layer);
    const endHero = heroAtTile.get(endKey);
    if (endHero && !allyOwnerIds.has(endHero.ownerId)) {
      triggersCombat = true;
    } else {
      const endTile = map.layers[endCoord.layer]?.[endCoord.y]?.[endCoord.x];
      const endObj = endTile?.objectId ? map.objects[endTile.objectId] : undefined;
      if (endObj && !endObj.consumed) {
        if (
          endObj.type === 'neutral_stack' ||
          endObj.type === 'creature_bank' ||
          endObj.type === 'dragon_utopia' ||
          (endObj.type === 'garrison' && (!endObj.ownerId || !allyOwnerIds.has(endObj.ownerId))) ||
          (endObj.type === 'town' && (!endObj.ownerId || !allyOwnerIds.has(endObj.ownerId)))
        ) {
          triggersCombat = true;
          if (endObj.type === 'neutral_stack') guardedByObjectId = endObj.id;
        }
      }
    }
  }

  return {
    reachable: true,
    steps,
    coords,
    totalCost: cumulativeCost,
    turnsRequired: steps.length > 0 ? steps[steps.length - 1].turnIndex + 1 : 0,
    guardedByObjectId,
    triggersCombat,
  };
}

/**
 * Shared last-step allowance matching classic HoMM III: a hero may take one
 * final adjacent step on the current turn if they can afford it OR have at
 * least 50 movement points remaining (draining remaining MP to 0).
 */
export function canTakeMoveStepThisTurn(
  remainingMp: number,
  stepCost: number,
): boolean {
  if (!Number.isFinite(stepCost)) return false;
  return remainingMp >= stepCost || remainingMp >= 50;
}

/**
 * Annotates an arbitrary `HeroState.plannedPath` with exact `turn1EndIndex`
 * and multi-day `dayBadges` (indices aligned with a normalized path starting at
 * `hero.coord`), using the same cost, skill, native-terrain, boat, portal, and
 * last-step rules as `findPath` and `stepHero`.
 */
export function annotatePlannedPath(
  mapOrState: AdventureMap | GameState,
  hero: HeroState,
  plannedPath: MapCoord[],
  context?: PathfindingContext,
): { turn1EndIndex: number; dayBadges: Record<number, number> } {
  if (plannedPath.length === 0) {
    return { turn1EndIndex: 0, dayBadges: {} };
  }
  const map = isGameState(mapOrState) ? mapOrState.map : mapOrState;
  const towns = context?.towns ?? (isGameState(mapOrState) ? mapOrState.towns : undefined);
  const start: MapCoord = context?.start ?? hero.coord;

  const fullPath: MapCoord[] =
    plannedPath[0].x !== start.x ||
    plannedPath[0].y !== start.y ||
    plannedPath[0].layer !== start.layer
      ? [start, ...plannedPath]
      : plannedPath;

  if (fullPath.length < 2) {
    return { turn1EndIndex: 0, dayBadges: {} };
  }

  const allowFly = heroCanFly(hero, context?.allowFly);
  const allowWaterWalk =
    context?.allowWaterWalk !== undefined
      ? context.allowWaterWalk
      : Boolean(hero.temporaryBonuses?.waterWalkActiveToday);
  const moveOpts: MoveCostOptions = { allowFly, allowWaterWalk };
  const landMaxMove = Math.max(100, context?.maxMovement ?? hero.maxMovement);
  const seaMaxMove = Math.max(100, getHeroSeaMaxMovement(hero, map, towns));

  let curRem = context?.currentMovement ?? hero.movement;
  let curInBoat = hero.inBoat;
  let curDay = 1;
  let turn1EndIndex = 0;
  const dayBadges: Record<number, number> = {};

  for (let i = 1; i < fullPath.length; i++) {
    const prev = fullPath[i - 1];
    const next = fullPath[i];
    const prevTile = map.layers[prev.layer]?.[prev.y]?.[prev.x];
    const nextTile = map.layers[next.layer]?.[next.y]?.[next.x];

    if (prev.layer !== next.layer || Math.abs(next.x - prev.x) > 1 || Math.abs(next.y - prev.y) > 1) {
      // Portal / subterranean gate teleport step
      if (curDay === 1) turn1EndIndex = i;
      continue;
    }

    const turnMax = curInBoat ? seaMaxMove : landMaxMove;
    const isEmbark =
      !curInBoat &&
      !allowFly &&
      !allowWaterWalk &&
      nextTile?.terrain === 'water';
    const isDisembark =
      curInBoat &&
      nextTile !== undefined &&
      nextTile.terrain !== 'water';

    if (isEmbark || isDisembark) {
      if (curRem <= 0) {
        curDay += 1;
        curRem = turnMax;
        dayBadges[i] = curDay;
      }
      curRem = 0;
      curInBoat = isEmbark;
      if (curDay === 1) turn1EndIndex = i;
      continue;
    }

    let stepCost = getTileMoveCost(map, prev, next, hero, moveOpts);
    if (!Number.isFinite(stepCost)) {
      const isDiag = prev.x !== next.x && prev.y !== next.y;
      stepCost = prevTile && nextTile ? (isDiag ? DIAG_BASE_COST : ORTHO_BASE_COST) : ORTHO_BASE_COST;
    }

    if (canTakeMoveStepThisTurn(curRem, stepCost)) {
      curRem = Math.max(0, curRem - stepCost);
    } else {
      curDay += 1;
      const nextTurnMax = curInBoat ? seaMaxMove : landMaxMove;
      curRem = Math.max(0, nextTurnMax - stepCost);
      dayBadges[i] = curDay;
    }

    if (curDay === 1) {
      turn1EndIndex = i;
    }
  }

  return { turn1EndIndex, dayBadges };
}
