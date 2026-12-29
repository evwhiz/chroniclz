// =============================================================================
// Map, RMG, Pathfinding & Fog of War — Public Barrel Exports
// =============================================================================

export { SeededRng } from './rng';
export type { WeightedOption } from './rng';

export { createStarterMap, STARTER_MAP_NAME, STARTER_MAP_SIZE } from './starterMap';
export { generateRandomMap } from './rmg';
export type { RmgGenerateOptions } from './rmg';
export {
  PRESET_SCENARIOS,
  getScenariosForSize,
  getScenarioById,
  createScenarioMap,
} from './scenarios';
export type { PresetScenarioMeta } from './scenarios';

export {
  verifyMapFairness,
  ensureAllObjectsReachable,
  stampRiverBridges,
  cleanRoadClumps,
} from './mapHelpers';
export { decorateBiomeMicroFlora } from './vignettes';
export type {
  MapFairnessReport,
  PlayerZoneMetrics,
  EnsureReachableResult,
} from './mapHelpers';

export {
  findPath,
  getTileMoveCost,
  getHeroSeaMaxMovement,
  canTakeMoveStepThisTurn,
  annotatePlannedPath,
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
