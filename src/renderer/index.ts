// =============================================================================
// Heroes of Might & Magic (Chroniclz) — Renderer Barrel Exports
// =============================================================================

export {
  SpriteFactory,
  spriteFactory,
  loadIllustratedTexture,
  getHomeScreenBackdropUrl,
  getCreaturePortraitUrl,
  getFallbackCreaturePortraitUrl,
  getHeroPortraitUrl,
  getFallbackHeroPortraitUrl,
  getFallbackPortraitUrl,
  getArtifactIconUrl,
  getSpellIconUrl,
  getResourceIconUrl,
  getBuildingIconUrl,
  getSecondarySkillIconUrl,
} from './spriteFactory';

export {
  EffectsManager,
  type AmbientLightingMode,
  type DynamicLightSpec,
  type ProjectileStyle,
  type BadgeBurstKind,
} from './effects';

export {
  AdventureCanvasController,
  ADVENTURE_TILE_SIZE,
  type CameraViewport,
  type AdventureCanvasCallbacks,
  type AdventureUpdateOptions,
} from './AdventureCanvas';

export {
  CombatCanvasController,
  hexKey,
  isValidHex,
  hexToPixel,
  pixelToHex,
  getHexNeighbors,
  hexDistance,
  computeAttackApproachHex,
  type SpellPreviewSpec,
  type CombatCanvasCallbacks,
  type CombatUpdateOptions,
} from './CombatCanvas';

export {
  TownCanvasController,
  type TownCanvasCallbacks,
} from './TownCanvas';

export {
  renderMinimap,
  minimapClientToTile,
  attachMinimapNavigation,
  type MinimapRenderOptions,
} from './MinimapRenderer';
