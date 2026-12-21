---
name: chroniclz-pixi-ui
description: >-
  Build or modify PixiJS 8 canvases, sprites, particle effects, minimap, React 19
  modals/HUD, tooltips, hotkeys, or CSS in Chroniclz (src/renderer, src/ui, src/App.tsx).
---

# Chroniclz Renderer & React UI

## Stack & Separation

- **Renderer (`src/renderer/`):** PixiJS 8 (`pixi.js ^8.8.0`) — `AdventureCanvas.ts`, `CombatCanvas.ts`, `TownCanvas.ts`, `MinimapRenderer.ts`, `spriteFactory.ts`, `effects.ts`, `assetManifest.ts`.
- **UI (`src/ui/`):** React 19 + `lucide-react` — `StartScreen.tsx`, `AdventureHud.tsx`, `TownModal.tsx`, `HeroModal.tsx`, `HeroTradeModal.tsx`, `CombatOverlay.tsx`, `SpellbookModal.tsx`, `GameModals.tsx`, `RichTooltip.tsx`, `uiHelpers.tsx`, `useHotkeys.ts`, `ui.css`.
- **Integration root:** `src/App.tsx` connects engine state, renderer controllers, audio engine, and modals. Keep simulation rules out of React/PixiJS — delegate to `src/engine/` and `src/map/`.

## Zero-404 Illustrated Asset Rules

- Always resolve artwork through `src/renderer/spriteFactory.ts` helpers (`getHeroPortraitUrl`, `getCreaturePortraitUrl`, `getCreatureSpriteUrl`, `getArtifactIconUrl`, `getSpellIconUrl`, `getResourceIconUrl`, `getBuildingIconUrl`, `getSecondarySkillIconUrl`, `getHomeScreenBackdropUrl`) and `src/renderer/assetManifest.ts` (`ILLUSTRATED_*` sets and `ILLUSTRATED_BUILDING_ICONS`).
- Never hard-code unverified `/assets/.../*.png` URLs and never edit `src/renderer/assetManifest.ts` by hand (regenerate via `chroniclz-asset-pipeline`).

## Verification Workflow

1. Check strict TypeScript compilation and Vite bundling (`pixi` and `react` manual chunks):
   `npm run build`
2. When changing visuals, layout, canvas rendering, or interactions, visually inspect the running app in the browser (`npm run dev` + `browser` subagent or `chrome-devtools` MCP) and check console/network for errors or 404s.
