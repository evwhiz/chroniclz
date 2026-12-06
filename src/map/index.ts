// =============================================================================
// Map, RMG, Pathfinding & Fog of War — Public Barrel Exports
// =============================================================================

export { SeededRng } from './rng';
export type { WeightedOption } from './rng';

export { createStarterMap, STARTER_MAP_NAME, STARTER_MAP_SIZE } from './starterMap';
export { generateRandomMap } from './rmg';

export { verifyMapFairness } from './mapHelpers';
export type { MapFairnessReport, PlayerZoneMetrics } from './mapHelpers';

export {
  findPath,
  getTileMoveCost,
  getHeroSeaMaxMovement,
} from './pathfinding';
export type {
  PathStep,
  PathStepAction,
  PathResult,
  PathfindingContext,
  MoveCostOptions,
} from './pathfinding';

export {
  createEmptyVisibility,
  getFogAt,
  isTileVisible,
  isTileExplored,
  getHeroSightRadius,
  getTownSightRadius,
  revealRadius,
  shroudRadius,
  updateFogOfWar,
  applyCoverOfDarkness,
  applyViewAir,
  applyViewEarth,
  TOWN_BASE_SIGHT_RADIUS,
  TOWN_FORTIFIED_SIGHT_RADIUS,
  MINE_SIGHT_RADIUS,
  OBSERVATION_TOWER_RADIUS,
  COVER_OF_DARKNESS_RADIUS,
} from './fogOfWar';
export type { ViewRevealResult, ViewSpellMarker } from './fogOfWar';
