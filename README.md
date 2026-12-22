# Chroniclz

Hand-inked HD dark-fantasy turn-based strategy game built with **React 19**, **PixiJS 8**, **TypeScript**, and **Vite**.

## Live Demo (GitHub Pages)

Both production and development builds share GitHub Pages cleanly via a persistent `gh-pages` staging branch:

- **Production URL:** https://evwhiz.github.io/chroniclz/ (deployed from `main` via [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml))
- **Development URL:** https://evwhiz.github.io/chroniclz/dev/ (deployed from `dev`, `develop`, `dev/**`, or manual `workflow_dispatch` via [`.github/workflows/deploy-pages-dev.yml`](.github/workflows/deploy-pages-dev.yml))
- **Subpath-safe assets:** `vite.config.ts` sets `base` to `process.env.VITE_BASE` (defaulting to `/chroniclz/` when `GITHUB_ACTIONS=true` and `/` locally). Runtime asset URLs resolve through `resolveAssetUrl()` using `import.meta.env.BASE_URL`, and the start screen backdrop is injected via the `--home-screen-bg` CSS variable from `getHomeScreenBackdropUrl()` so there are zero hardcoded root-relative `/assets/...` paths.

## Local Development

```bash
npm install
npm run dev
```

### Verification & Build

```bash
npm run typecheck
npm test
npm run build
```

To test the exact GitHub Pages subpaths locally:

```bash
# Production subpath
VITE_BASE=/chroniclz/ npm run build
npx vite preview --base=/chroniclz/

# Development subpath
VITE_BASE=/chroniclz/dev/ npm run build
npx vite preview --base=/chroniclz/dev/
```

## Playing & Testing on Pixel 11 Pro Fold

Chroniclz is playable in Chrome on **Google Pixel 11 Pro Fold** directly from the GitHub Pages URL:

- **Unfolded (inner display):** Best experience for the Adventure Map, Combat hex grid, and Town view. Chrome's wide inner viewport gives full breathing room for the HUD and modals without horizontal clipping.
- **Folded (cover display):** Use landscape orientation for Town and Combat screens when possible; portrait orientation fits the Start Screen and compact modals via vertical scrolling.
- **Touch & panning:** Drag to pan the Adventure Map, tap to select/move heroes and hexes, and pinch/use zoom controls for fine tile inspection.
- **Performance & display:** PixiJS caps device pixel ratio at `Math.min(window.devicePixelRatio || 1, 2)` for crisp rendering and smooth frame pacing on high-DPI foldable panels.
- **Offline/install tip:** From Chrome's menu, use **Add to Home screen** for a distraction-free, full-height shortcut to `https://evwhiz.github.io/chroniclz/`.
- **Posture transitions:** Folding/unfolding triggers a viewport resize—verify that the Adventure Map, Combat Canvas, and Town panorama refit cleanly with zero console errors or 404 asset requests.
