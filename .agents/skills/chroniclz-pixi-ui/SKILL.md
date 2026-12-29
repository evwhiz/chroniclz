---
name: chroniclz-pixi-ui
description: >-
  Build or modify PixiJS 8 canvases, sprites, particle effects, minimap, React 19
  modals/HUD, tooltips, hotkeys, or CSS in Chroniclz (src/renderer, src/ui, src/App.tsx).
---

# Chroniclz Renderer & React UI

## Stack & Separation

- **Renderer (`src/renderer/`):** PixiJS 8 (`pixi.js ^8.8.0`) — `AdventureCanvas.ts`, `CombatCanvas.ts`, `TownCanvas.ts`, `MinimapRenderer.ts`, `spriteFactory.ts`, `effects.ts`, `graphicsQuality.ts`, `assetManifest.ts`, and `adventureArt/` (dynamic overlays, runtime terrain-cohesion beds/pads/wraps & procedural fallbacks).
- **UI (`src/ui/`):** React 19 + `lucide-react` — `StartScreen.tsx`, `AdventureHud.tsx`, `hudLogic.ts`, `TownModal.tsx`, `HeroModal.tsx`, `HeroTradeModal.tsx`, `CombatOverlay.tsx`, `SpellbookModal.tsx`, `FactionBuilderModal.tsx`, `OnlineLobbyModal.tsx`, `MultiplayerHud.tsx`, `GameModals.tsx`, `FantasyIcons.tsx`, `RichTooltip.tsx`, `TouchInspectContext.tsx`, `uiHelpers.tsx`, `useHotkeys.ts`, `ui.css`.
- **Integration root:** `src/App.tsx` connects engine state, renderer controllers, audio engine, multiplayer session, and modals. Keep simulation rules out of React/PixiJS — delegate to `src/engine/` and `src/map/`.

## Zero-404 Illustrated Asset Rules

- Always resolve artwork through `src/renderer/spriteFactory.ts` helpers (`getHeroPortraitUrl`, `getCreaturePortraitUrl`, `getCreatureSpriteUrl`, `getArtifactIconUrl`, `getSpellIconUrl`, `getResourceIconUrl`, `getBuildingIconUrl`, `getSecondarySkillIconUrl`, `getHomeScreenBackdropUrl`, `getWorldSpaceTerrainTexture`, `getBiomeEdgeTexture`, `getOrganicRoadTexture`, `getIllustratedObjectTexture`, `getIllustratedCreatureSpriteTexture`) and `src/renderer/assetManifest.ts` (`ASSET_MANIFEST`).
- Never hard-code unverified `/assets/.../*.png` URLs and never edit `src/renderer/assetManifest.ts` by hand (regenerate via `chroniclz-asset-pipeline`).
- Respect subpath-safe URL resolution (`resolveAssetUrl()` using `import.meta.env.BASE_URL` and `--home-screen-bg`).

## Restored HD PNG Adventure Map & Iteration 13 Runtime Terrain Cohesion

- **Static map layers use the 586 on-disk HD PNGs** (restored in `59d9ba5`, `1cf020c`, live on `main` via PR #13): `AdventureCanvas.ts` calls `preloadAdventureAssets()` and renders `getWorldSpaceTerrainTexture`, `getBiomeEdgeTexture`, `getOrganicRoadTexture`, and `getIllustratedObjectTexture` / `getIllustratedCreatureSpriteTexture`.
- **Why cutouts need runtime cohesion (`d8af7f3`):** Chroma-keyed HD PNG sprites intentionally omit baked grass/terrain skirts so they work across all biomes. Ground them at runtime via real-terrain-sampled textures from `src/renderer/adventureArt/terrainArt.ts` wrapped in `spriteFactory.ts`:
  - `groundBlendLayer` (mounted after `shoreLayer`, BEFORE `bridgeLayer`/`roadLayer`): connected `144×144` `mountain_bed` plateaus (`N=1, E=2, S=4, W=8` cardinal masks), connected `144×144` `forest_bed` woodland duff floors, and `ruins` scatter beds.
  - `objectGroundLayer` (mounted after `groundBlendLayer`, BEFORE `roadLayer` so roads flow straight into town plazas & dwelling yards): `144×112` `site_pad` cleared verges, approach lanes, and kind-matched isometric terraces (`town`, `dwelling_stone`, `dwelling_earth`, `mine`, `structure`). Keep `entry.groundPad` separate from `groundBlendPool` so `renderViewport()` culling never hides persistent object pads.
  - Foreground `seam_wrap` (`128×64`, `zIndex + 0.5` on `obstacleLayer`/`objectLayer`, or `zIndex + 1.5` for towns after `fortGraphic`): feathered real-terrain fringe wrapping bottom cutout edges. Buildings/mines use a **U-shaped flank-hugging mask** so doorways and mine adits stay crisp.
  - **Lighting & shadows:** Use soft directional southeast contact shadows (no centered dark oval coasters under mountains or buildings) and subtle biome ambient harmonization tints (`getBiomeHarmonizeTint`).
- **Safe async upgrades:** Encode loaded-image bitmasks (`texMask`) in bed/pad/wrap cache keys and delete stale entries from `textureCache` without calling `.destroy(true)` mid-frame while live PixiJS sprites reference them.
- **Role of `src/renderer/adventureArt/`:** Reserved for dynamic effects (water shimmer, shoreline, fog), Iteration 13 terrain-cohesion beds/pads/wraps, and instant first-frame / headless fallback rendering.

## Custom Faction HD Fallback Rules

- Never auto-fill or render flat cartoon SVGs for custom factions. When a `custom_*` faction lacks uploaded/generated raster art, `spriteFactory.ts` falls back to `visualTemplate` HD PNGs (including custom dwellings via `resolveCoreTemplateFaction`).
- Check `isCustomFaction(f)` and `getFactionMeta(f)` rather than indexing `FACTION_META[f]` directly.
- Cap PixiJS resolution at `Math.min(window.devicePixelRatio || 1, 2)` and verify touch/foldable posture resizes (Pixel 11 Pro Fold) + Graphics Quality presets (High / Balanced / Performance).

## Verification Workflow

1. Check strict TypeScript compilation and Vite bundling (`pixi` and `react` manual chunks):
   `npm run build` (and `npx vitest run src/__tests__/iteration13TerrainCohesion.test.ts` when touching terrain cohesion).
2. When changing visuals, layout, canvas rendering, or interactions, inspect the running app in the browser (`npm run dev` + `browser` subagent or `chrome-devtools` MCP) and confirm zero console errors, zero 404 asset requests, crisp doorways/roads, and seamless mountain/dwelling grounding across zoom levels (`0.5×–2.0×`).
