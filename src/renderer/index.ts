// =============================================================================
// Heroes of Might & Magic (Chroniclz) — Renderer Barrel Exports
// =============================================================================

export {
  ASSET_MANIFEST,
  ILLUSTRATED_HERO_PORTRAITS,
  ILLUSTRATED_CREATURE_PORTRAITS,
  ILLUSTRATED_CREATURE_SPRITES,
  ILLUSTRATED_TERRAIN_TEXTURES,
  ILLUSTRATED_MAP_OBJECTS,
  ILLUSTRATED_TOWN_PANORAMAS,
  ILLUSTRATED_COMBAT_ARENAS,
  ILLUSTRATED_RESOURCE_ICONS,
  ILLUSTRATED_BUILDING_ICONS,
  ILLUSTRATED_SPELL_ICONS,
  ILLUSTRATED_SKILL_ICONS,
  ILLUSTRATED_ARTIFACT_ICONS,
} from './assetManifest';

export {
  SpriteFactory,
  spriteFactory,
  configureAssetManifest,
  loadIllustratedTexture,
  getHomeScreenBackdropUrl,
  getChroniclzCrestUrl,
  getFactionCrestUrl,
  getCreaturePortraitUrl,
  getCreatureSpriteUrl,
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
  customArtToDataUrl,
  getCachedCustomArtTexture,
  loadCustomArtTexture,
  clearCustomArtTextures,
} from './customArtRenderer';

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
  normalizePlannedPathWithOrigin,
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
  resolveAttackApproach,
  computeAttackApproachHex,
  getAllAttackApproaches,
  type TwoHexApproachOptions,
  type AttackApproachResolution,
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
  renderMapPreview,
  minimapClientToTile,
  attachMinimapNavigation,
  type MinimapRenderOptions,
} from './MinimapRenderer';

export {
  detectTouchDevice,
  getDefaultGraphicsQuality,
  isValidGraphicsQuality,
  loadGraphicsQuality,
  saveGraphicsQuality,
  getGraphicsQualityProfile,
  GRAPHICS_QUALITY_STORAGE_KEY,
  GRAPHICS_QUALITY_LABELS,
  GRAPHICS_QUALITY_DESCRIPTIONS,
  type GraphicsQuality,
  type GraphicsQualityProfile,
} from './graphicsQuality';
