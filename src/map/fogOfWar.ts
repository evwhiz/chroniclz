// =============================================================================
// Fog of War System (Surface & Underground)
// =============================================================================
// Manages per-player 3-state visibility:
//   0 = unexplored shroud
//   1 = explored fog (last seen terrain/static objects)
//   2 = currently visible
// Supports hero sight + Scouting skill + scouting artifacts, town sight,
// flagged mines/dwellings, Redwood Observatory, Cover of Darkness, and
// View Air / View Earth adventure spell reveals.

import { BASE_SCOUTING_RADIUS, getFactionMeta } from '../core';
import type {
  AdventureMap,
  ArtifactId,
  FogState,
  GameState,
  HeroState,
  MapCoord,
  PlayerState,
  SkillMastery,
  TownState,
} from '../core';
import { getBuildingDef } from '../data';

export const TOWN_BASE_SIGHT_RADIUS = 6;
export const TOWN_FORTIFIED_SIGHT_RADIUS = 7;
export const MINE_SIGHT_RADIUS = 2;
export const OBSERVATION_TOWER_RADIUS = 12;
export const COVER_OF_DARKNESS_RADIUS = 14;

/** Artifacts that expand a hero's scouting radius. */
const SCOUTING_ARTIFACT_BONUS: Record<string, number> = {
  spyglass: 1,
  speculum: 1,
};

/** Allocate a fresh unexplored [surface, underground] visibility pair. */
export function createEmptyVisibility(
  width: number,
  height: number,
): [FogState[], FogState[]] {
  const len = width * height;
  const surface = new Array<FogState>(len).fill(0);
  const underground = new Array<FogState>(len).fill(0);
  return [surface, underground];
}

/** Read the fog state at a coordinate (out-of-bounds returns 0). */
export function getFogAt(
  visibility: [FogState[], FogState[]],
  width: number,
  coord: MapCoord,
): FogState {
  const layer = visibility[coord.layer];
  if (!layer) return 0;
  const idx = coord.y * width + coord.x;
  if (idx < 0 || idx >= layer.length) return 0;
  return layer[idx] ?? 0;
}

/**
 * Reveal a circular radius on a player's visibility array.
 * Uses Euclidean circle with slight +0.25 rounding bias for classic HoMM III
 * rounded-diamond sight silhouettes.
 */
export function revealRadius(
  visibility: [FogState[], FogState[]],
  width: number,
  height: number,
  center: MapCoord,
  radius: number,
  targetState: FogState = 2,
): void {
  const layerArr = visibility[center.layer];
  if (!layerArr || radius < 0) return;

  const rCeil = Math.ceil(radius);
  const rSq = (radius + 0.35) * (radius + 0.35);
  const minY = Math.max(0, center.y - rCeil);
  const maxY = Math.min(height - 1, center.y + rCeil);
  const minX = Math.max(0, center.x - rCeil);
  const maxX = Math.min(width - 1, center.x + rCeil);

  for (let y = minY; y <= maxY; y++) {
    const dy = y - center.y;
    const dySq = dy * dy;
    const rowOffset = y * width;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - center.x;
      if (dx * dx + dySq <= rSq) {
        const idx = rowOffset + x;
        if (layerArr[idx] < targetState) {
          layerArr[idx] = targetState;
        }
      }
    }
  }
}

/**
 * Re-shroud a circular radius on a player's visibility array (e.g. Necropolis
 * Cover of Darkness shrouding enemy vision around a Necropolis town).
 * Only lowers tiles whose state is above `targetState` (default `0` = unexplored).
 */
export function shroudRadius(
  visibility: [FogState[], FogState[]],
  width: number,
  height: number,
  center: MapCoord,
  radius: number,
  targetState: FogState = 0,
): void {
  const layerArr = visibility[center.layer];
  if (!layerArr || radius < 0) return;

  const rCeil = Math.ceil(radius);
  const rSq = (radius + 0.35) * (radius + 0.35);
  const minY = Math.max(0, center.y - rCeil);
  const maxY = Math.min(height - 1, center.y + rCeil);
  const minX = Math.max(0, center.x - rCeil);
  const maxX = Math.min(width - 1, center.x + rCeil);

  for (let y = minY; y <= maxY; y++) {
    const dy = y - center.y;
    const dySq = dy * dy;
    const rowOffset = y * width;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - center.x;
      if (dx * dx + dySq <= rSq) {
        const idx = rowOffset + x;
        if (layerArr[idx] > targetState) {
          layerArr[idx] = targetState;
        }
      }
    }
  }
}

/** Compute effective adventure map sight radius for a hero. */
export function getHeroSightRadius(hero: HeroState): number {
  let radius = BASE_SCOUTING_RADIUS;

  const scouting = hero.secondarySkills.find((s) => s.skillId === 'scouting');
  if (scouting) {
    if (scouting.level === 'basic') radius += 1;
    else if (scouting.level === 'advanced') radius += 2;
    else if (scouting.level === 'expert') radius += 3;
  }

  for (const artId of Object.values(hero.equipment) as (ArtifactId | null)[]) {
    if (!artId) continue;
    const bonus = SCOUTING_ARTIFACT_BONUS[artId];
    if (bonus) radius += bonus;
  }

  return radius;
}

/** Compute effective sight radius for a town. */
export function getTownSightRadius(town: TownState): number {
  if (town.buildings.includes('lookout_tower')) {
    return 20;
  }
  const hasCastleOrCitadel =
    town.buildings.includes('castle') || town.buildings.includes('citadel');
  let radius = hasCastleOrCitadel ? TOWN_FORTIFIED_SIGHT_RADIUS : TOWN_BASE_SIGHT_RADIUS;
  for (const bId of town.buildings) {
    const def = getBuildingDef(bId, town.faction);
    if (def?.specialEffect?.kind === 'scouting_radius_bonus') {
      radius += def.specialEffect.amount;
    }
  }
  return radius;
}

function ensureVisibilityShape(
  player: PlayerState,
  width: number,
  height: number,
): void {
  const expected = width * height;
  if (
    !player.visibility ||
    player.visibility[0].length !== expected ||
    player.visibility[1].length !== expected
  ) {
    player.visibility = createEmptyVisibility(width, height);
  }
}

function demoteVisibleToExplored(visibility: [FogState[], FogState[]]): void {
  for (let layer = 0; layer < 2; layer++) {
    const arr = visibility[layer];
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] === 2) {
        arr[i] = 1;
      }
    }
  }
}

function areAllies(a: PlayerState, b: PlayerState): boolean {
  return a.id === b.id || a.team === b.team;
}

/**
 * Recompute Fog of War for a specific player (or all non-eliminated players if
 * `playerId` is omitted). Preserves explored terrain (`1`), applies enemy
 * Necropolis Cover of Darkness shrouds, and reveals live sight around allied
 * heroes, towns, mines, dwellings, lighthouses, and visited Redwood Observatories.
 */
export function updateFogOfWar(state: GameState, playerId?: string): void {
  const { width, height } = state.map;
  const targets = playerId
    ? state.players.filter((p) => p.id === playerId)
    : state.players.filter((p) => !p.eliminated);

  const playerById = new Map<string, PlayerState>();
  for (const p of state.players) {
    playerById.set(p.id, p);
  }

  const allHeroes = Object.values(state.heroes);
  const allTowns = Object.values(state.towns);
  const allObjects = Object.values(state.map.objects);

  for (const player of targets) {
    ensureVisibilityShape(player, width, height);
    const vis = player.visibility;

    // 1. Demote previously live-visible tiles (2) to explored fog (1).
    demoteVisibleToExplored(vis);

    // 2. Apply enemy Necropolis Cover of Darkness shroud before re-applying
    //    the player's own live vision sources.
    for (const town of allTowns) {
      if (
        town.faction === 'necropolis' &&
        town.ownerId &&
        town.buildings.includes('cover_of_darkness')
      ) {
        const owner = playerById.get(town.ownerId);
        if (owner && !areAllies(player, owner)) {
          shroudRadius(vis, width, height, town.coord, COVER_OF_DARKNESS_RADIUS, 0);
        }
      }
    }

    // 3. Reveal around allied towns (and full map if Tower Skyship Grail is built).
    let hasTowerSkyship = false;
    for (const town of allTowns) {
      if (!town.ownerId) continue;
      const owner = playerById.get(town.ownerId);
      if (owner && areAllies(player, owner)) {
        if (
          town.hasGrail &&
          (town.faction === 'tower' || getFactionMeta(town.faction).grailBonusKind === 'spell_power')
        ) {
          hasTowerSkyship = true;
        }
        revealRadius(vis, width, height, town.coord, getTownSightRadius(town), 2);
      }
    }

    if (hasTowerSkyship) {
      for (let layer = 0; layer < 2; layer++) {
        vis[layer].fill(2);
      }
    }

    // 4. Reveal around allied alive heroes (not hidden inside a town garrison).
    const alliedHeroIds = new Set<string>();
    for (const hero of allHeroes) {
      if (!hero.alive) continue;
      const owner = playerById.get(hero.ownerId);
      if (owner && areAllies(player, owner)) {
        alliedHeroIds.add(hero.id);
        revealRadius(vis, width, height, hero.coord, getHeroSightRadius(hero), 2);
      }
    }

    // 5. Reveal around owned mines, dwellings, lighthouses, garrisons, and
    //    Redwood Observatories (`observation_tower`) visited by allied heroes.
    for (const obj of allObjects) {
      if (obj.consumed) continue;
      if (obj.ownerId) {
        const owner = playerById.get(obj.ownerId);
        if (owner && areAllies(player, owner)) {
          if (
            obj.type === 'mine' ||
            obj.type === 'dwelling' ||
            obj.type === 'garrison' ||
            obj.type === 'lighthouse' ||
            obj.type === 'shipyard'
          ) {
            revealRadius(vis, width, height, obj.coord, MINE_SIGHT_RADIUS, 2);
          }
        }
      }

      if (obj.type === 'observation_tower' && obj.visitedByHeroIds) {
        const visitedByAlly = obj.visitedByHeroIds.some((hid) =>
          alliedHeroIds.has(hid),
        );
        if (visitedByAlly) {
          // Redwood Observatory permanently reveals a wide explored area.
          revealRadius(vis, width, height, obj.coord, OBSERVATION_TOWER_RADIUS, 1);
        }
      }
    }
  }
}

/**
 * Trigger an explicit Cover of Darkness shroud wave around a Necropolis town
 * against all enemy players (useful on day start or when the building completes).
 */
export function applyCoverOfDarkness(state: GameState, town: TownState): void {
  if (!town.ownerId || !town.buildings.includes('cover_of_darkness')) return;
  const owner = state.players.find((p) => p.id === town.ownerId);
  if (!owner) return;

  const { width, height } = state.map;
  for (const player of state.players) {
    if (player.eliminated || areAllies(player, owner)) continue;
    ensureVisibilityShape(player, width, height);
    shroudRadius(
      player.visibility,
      width,
      height,
      town.coord,
      COVER_OF_DARKNESS_RADIUS,
      0,
    );
  }
}

export interface ViewSpellMarker {
  coord: MapCoord;
  kind: 'artifact' | 'hero' | 'town' | 'resource' | 'mine';
  label: string;
  ownerId?: string | null;
}

export interface ViewRevealResult {
  markers: ViewSpellMarker[];
  revealedFullTerrain: boolean;
}

/**
 * Classic HoMM III **View Air** spell reveal:
 * - none / basic: reveals all uncollected Artifacts
 * - advanced: + reveals all Heroes
 * - expert: + reveals all Towns
 * Also reveals 1-tile explored pings at each discovered marker.
 */
export function applyViewAir(
  state: GameState,
  playerId: string,
  mastery: SkillMastery,
): ViewRevealResult {
  const player = state.players.find((p) => p.id === playerId);
  const markers: ViewSpellMarker[] = [];
  const { width, height } = state.map;

  const showHeroes = mastery === 'advanced' || mastery === 'expert';
  const showTowns = mastery === 'expert';

  for (const obj of Object.values(state.map.objects)) {
    if (obj.consumed) continue;
    if (obj.type === 'artifact') {
      markers.push({ coord: obj.coord, kind: 'artifact', label: obj.name });
    }
  }

  if (showHeroes) {
    for (const hero of Object.values(state.heroes)) {
      if (!hero.alive) continue;
      markers.push({
        coord: hero.coord,
        kind: 'hero',
        label: hero.name,
        ownerId: hero.ownerId,
      });
    }
  }

  if (showTowns) {
    for (const town of Object.values(state.towns)) {
      markers.push({
        coord: town.coord,
        kind: 'town',
        label: town.name,
        ownerId: town.ownerId,
      });
    }
  }

  if (player) {
    ensureVisibilityShape(player, width, height);
    for (const m of markers) {
      revealRadius(player.visibility, width, height, m.coord, 1, 1);
    }
  }

  return { markers, revealedFullTerrain: false };
}

/**
 * Classic HoMM III **View Earth** spell reveal:
 * - none / basic: reveals all uncollected Resource Piles
 * - advanced: + reveals all Mines
 * - expert: + reveals full terrain silhouette across Surface & Underground as explored (`1`)
 */
export function applyViewEarth(
  state: GameState,
  playerId: string,
  mastery: SkillMastery,
): ViewRevealResult {
  const player = state.players.find((p) => p.id === playerId);
  const markers: ViewSpellMarker[] = [];
  const { width, height, hasUnderground } = state.map;

  const showMines = mastery === 'advanced' || mastery === 'expert';
  const revealAllTerrain = mastery === 'expert';

  for (const obj of Object.values(state.map.objects)) {
    if (obj.consumed) continue;
    if (obj.type === 'resource_pile') {
      markers.push({ coord: obj.coord, kind: 'resource', label: obj.name });
    } else if (showMines && obj.type === 'mine') {
      markers.push({
        coord: obj.coord,
        kind: 'mine',
        label: obj.name,
        ownerId: obj.ownerId,
      });
    }
  }

  if (player) {
    ensureVisibilityShape(player, width, height);
    if (revealAllTerrain) {
      const layerCount = hasUnderground ? 2 : 1;
      for (let layer = 0; layer < layerCount; layer++) {
        const arr = player.visibility[layer];
        for (let i = 0; i < arr.length; i++) {
          if (arr[i] === 0) arr[i] = 1;
        }
      }
    } else {
      for (const m of markers) {
        revealRadius(player.visibility, width, height, m.coord, 1, 1);
      }
    }
  }

  return { markers, revealedFullTerrain: revealAllTerrain };
}

/** Convenience helper to check if a coordinate is visible (`2`) or explored (`>=1`). */
export function isTileVisible(
  map: AdventureMap,
  visibility: [FogState[], FogState[]],
  coord: MapCoord,
): boolean {
  return getFogAt(visibility, map.width, coord) === 2;
}

export function isTileExplored(
  map: AdventureMap,
  visibility: [FogState[], FogState[]],
  coord: MapCoord,
): boolean {
  return getFogAt(visibility, map.width, coord) >= 1;
}
