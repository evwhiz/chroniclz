# Chroniclz

Hand-inked HD dark-fantasy turn-based strategy game built with **React 19**, **PixiJS 8**, **TypeScript**, and **Vite**.

## Live Demo (GitHub Pages)

Both production and development builds share GitHub Pages cleanly via a persistent `gh-pages` staging branch:

- **Production URL:** https://evwhiz.github.io/chroniclz/ (deployed from `main` via [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml))
- **Development URL:** https://evwhiz.github.io/chroniclz/dev/ (deployed from `dev`, `develop`, `dev/**`, or manual `workflow_dispatch` via [`.github/workflows/deploy-pages-dev.yml`](.github/workflows/deploy-pages-dev.yml))
- **Subpath-safe assets:** `vite.config.ts` sets `base` to `process.env.VITE_BASE` (defaulting to `/chroniclz/` when `GITHUB_ACTIONS=true` and `/` locally). Runtime asset URLs resolve through `resolveAssetUrl()` using `import.meta.env.BASE_URL`, and the start screen backdrop is injected via the `--home-screen-bg` CSS variable from `getHomeScreenBackdropUrl()` so there are zero hardcoded root-relative `/assets/...` paths.

## Highlights & Features

- **5 classic factions + AI-Guided Custom Faction Builder:** Play Castle, Necropolis, Rampart, Tower, and Inferno, or design custom factions in the **Showcase Room** (`FactionBuilderModal.tsx`) using a BYOK Gemini API key (with Google AI Studio link) or zero-key offline synthesis. Export/import portable `.chroniclz-faction.json` bundles; missing art slots inherit `visualTemplate` HD PNGs (zero cartoon SVGs).
- **Restored HD painted adventure map + runtime terrain cohesion:** Renders 586 on-disk HD PNGs (including 12 promoted native-2K `512×512` `hd_v10` assets) grounded at runtime with real-texture-sampled mountain foothill beds, forest duff beds, isometric town/dwelling/mine site pads sitting under roads, U-shaped foreground seam wraps (keeping doorways & mine adits clear), soft southeast contact shadows, and biome ambient tinting.
- **Tactical gameplay & multiplayer:** 6-direction hex combat (including 2-hex melee & sieges), town building, deterministic RMG (`SeededRng`) + scenarios, fog of war, hotseat & host-authoritative WebRTC P2P multiplayer (`src/net/`), and procedural Web Audio music & SFX (`src/audio/`).

## Codebase Architecture

| Path | Responsibility |
| :--- | :--- |
| `src/core/` | Shared contracts, constants, custom faction widening (`types.ts`, `constants.ts`, `customFaction.ts`) |
| `src/data/` | Static tables (creatures, heroes, skills, spells, artifacts, buildings, objects) & `customFactionRegistry.ts` |
| `src/map/` | Deterministic `SeededRng`, starter map, RMG archetypes, pathfinding, fog of war |
| `src/engine/` | Headless simulation (`gameEngine.ts`, `combatEngine.ts`, `townEngine.ts`, `adventureActions.ts`, `aiEngine.ts`, `storage.ts`) |
| `src/audio/` | Web Audio `AudioEngine`, `MusicComposer`, `SfxSynth`, Android/mobile gesture unlock |
| `src/factionBuilder/` | Prompt templates, `:generateContent` Gemini client (batched `#FF00FF` sheets), offline synthesizer, validator |
| `src/net/` | Host-authoritative WebRTC P2P multiplayer (`peerClient.ts`, `onlineSession.ts`, `protocol.ts`) |
| `src/renderer/` | PixiJS 8 canvases (`AdventureCanvas`, `CombatCanvas`, `TownCanvas`, `MinimapRenderer`), `spriteFactory.ts`, `assetManifest.ts`, `adventureArt/` (dynamic effects, terrain cohesion beds/pads/wraps & fallbacks) |
| `src/ui/` & `src/App.tsx` | React 19 HUD, modals, `FactionBuilderModal`, `OnlineLobbyModal`, touch inspection & hotkeys |
| `scripts/` & `public/assets/` | Credit-first asset pipeline (`asset-sheets.json`, `generate-assets-v6.mjs`, `process-assets-v6.py`, `qa-assets.py`), 586 HD PNGs |
| `src/__tests__/` | 20 Vitest suites (`environment: 'node'`; 18 non-JSX suites also runnable offline via `bun test`) |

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

## Developer & AI Agent Workflows

### Documentation & Skills Index

- **Agent rules & onboarding:** [`AGENTS.md`](AGENTS.md)
- **Persistent project memory (read first):** [`docs/memory.md`](docs/memory.md)
- **Visual design & asset status registry:** [`docs/art-direction.md`](docs/art-direction.md)
- **Credit-first HD asset playbook:** [`docs/hd-asset-workflow.md`](docs/hd-asset-workflow.md)
- **Workspace skills:**
  - [`chroniclz-engine-mechanics`](.agents/skills/chroniclz-engine-mechanics/SKILL.md)
  - [`chroniclz-pixi-ui`](.agents/skills/chroniclz-pixi-ui/SKILL.md)
  - [`chroniclz-asset-pipeline`](.agents/skills/chroniclz-asset-pipeline/SKILL.md)
  - [`chroniclz-verify-release`](.agents/skills/chroniclz-verify-release/SKILL.md)

### Branching & Approval Gate

1. Base all work on `origin/dev` (after a release merge, run `git merge --ff-only origin/main` on `dev`).
2. Verify with `npm run typecheck && npm test && npm run build` (or headless `bun test` + strict-TS audit in offline sandboxes without `node_modules`).
3. Commit and push to `origin/dev`, then watch `Deploy Dev to GitHub Pages` until green at https://evwhiz.github.io/chroniclz/dev/.
4. **Approval gate:** Hand off the dev URL, CI run link, and test checklist for user review. Only after explicit user approval, open and merge a `Release: …` PR `dev → main` (keeping `dev`) and watch `Deploy to GitHub Pages` until green at https://evwhiz.github.io/chroniclz/.

### HD Asset Pipeline Quick Start

```bash
# Zero-credit baseline audit & contact sheets
python3 scripts/qa-assets.py --summary
node scripts/generate-assets-v6.mjs --dry-run --only=hd_v10_terrain_slice

# Generate 1 staged slice (hard budget cap), process to staging, and review contact sheets
node scripts/generate-assets-v6.mjs --only=hd_v10_terrain_slice --image-size=2K --budget=1
python3 scripts/process-assets-v6.py --only=hd_v10_terrain_slice --size=512 --blend-ratio=0.22 --out-dir=public/assets/_qa/staging_v10
python3 scripts/qa-assets.py --dir=public/assets/_qa/staging_v10 --contact-sheet=all

# After user approval & promoting files into public/assets/ (never hand-edit assetManifest.ts)
python3 scripts/process-assets-v6.py --manifest-only
```

## Playing & Testing on Pixel 11 Pro Fold

Chroniclz is playable in Chrome on **Google Pixel 11 Pro Fold** directly from the GitHub Pages URL:

- **Unfolded (inner display):** Best experience for the Adventure Map, Combat hex grid, and Town view. Chrome's wide inner viewport gives full breathing room for the HUD and modals without horizontal clipping.
- **Folded (cover display):** Use landscape orientation for Town and Combat screens when possible; portrait orientation fits the Start Screen and compact modals via vertical scrolling.
- **Touch & panning:** Drag to pan the Adventure Map, tap to select/move heroes and hexes, and pinch/use zoom controls for fine tile inspection.
- **Performance & display:** PixiJS caps device pixel ratio at `Math.min(window.devicePixelRatio || 1, 2)` for crisp rendering and smooth frame pacing on high-DPI foldable panels.
- **Offline/install tip:** From Chrome's menu, use **Add to Home screen** for a distraction-free, full-height shortcut to `https://evwhiz.github.io/chroniclz/`.
- **Posture transitions:** Folding/unfolding triggers a viewport resize—verify that the Adventure Map, Combat Canvas, and Town panorama refit cleanly with zero console errors or 404 asset requests.

## CI/CD Run Summary on Google Drive

Both [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) (`prod`) and [`deploy-pages-dev.yml`](.github/workflows/deploy-pages-dev.yml) (`dev`) use least-privilege job permissions (`permissions: {}` at root), SHA-pinned actions, shared `concurrency: { group: pages, cancel-in-progress: false }`, and a post-deploy `sync-gh-pages` job so `gh-pages` is only updated after `actions/deploy-pages` succeeds. Both end with a `report` job (`if: always()`) that runs [`scripts/update-drive-ci-log.mjs`](scripts/update-drive-ci-log.mjs) to update `chroniclz_cicd_run_summary.json` in Google Drive for downstream Gemini agents and text updates.

### Size-Bounding Strategy

- **Rolling ring buffer:** Keeps at most **20** recent runs (`CI_LOG_MAX_RUNS`), newest first, deduplicated by `(run_id, attempt)`.
- **Hard byte cap:** Enforces **≤ 32 KB** (`CI_LOG_MAX_BYTES`) UTF-8 output by pruning the oldest runs first (switching to minified JSON and trimming `failure_tail` if ever needed for a single oversized entry).
- **Compact entries only:** Stores run metadata, `jobs` status map (`build`, `deploy`, `sync_gh_pages`), commit SHA/first-line message (≤ 140 chars), run URL, duration, and `url` (populated only when `deploy` succeeds, otherwise `null`).
- **Failure tails only:** On failure, strips ANSI color codes and timestamps, scrubs secret-like patterns, and keeps only the last **25** non-empty lines (`CI_LOG_MAX_ERROR_LINES`), capped at **1,200** characters (`CI_LOG_MAX_ERROR_CHARS`).
- **Fast status lookup:** Maintains a compact `latest_by_env` (`prod` and `dev`) summary object preserving `last_deployed_url`, `last_deployed_commit`, and `last_deployed_at` when a later run fails.
- **Serialized writes:** Both workflows share the `pages` concurrency group (`cancel-in-progress: false`), preventing concurrent `gh-pages` and Drive writes.

### One-Time Setup

1. Create `chroniclz_cicd_run_summary.json` in Google Drive (empty or `{}`) and note its **File ID** from the Drive URL (`.../file/d/<FILE_ID>/view`).
2. Add GitHub Actions repository **Secrets** (Settings → Secrets and variables → Actions):
   - `GDRIVE_LOG_FILE_ID`: the Google Drive file ID (can also be stored as a Variable).
   - `GDRIVE_SERVICE_ACCOUNT_KEY`: full JSON key for a Google Cloud service account with the Drive API enabled, shared as **Editor** on `chroniclz_cicd_run_summary.json`.

If `GDRIVE_LOG_FILE_ID` or `GDRIVE_SERVICE_ACCOUNT_KEY` is not yet set, the `report` job logs a notice and exits `0` so deployments are never blocked.

### Local Verification

```bash
node --test scripts/update-drive-ci-log.test.mjs
LOCAL_LOG_PATH=/tmp/chroniclz_cicd_run_summary.json BUILD_RESULT=success DEPLOY_RESULT=success SYNC_RESULT=success node scripts/update-drive-ci-log.mjs
```
