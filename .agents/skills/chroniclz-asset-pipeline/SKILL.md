---
name: chroniclz-asset-pipeline
description: >-
  Generate, process, chroma-key, QA, or register illustrated HD PNG assets and regenerate
  src/renderer/assetManifest.ts in Chroniclz using scripts/asset-sheets.json,
  scripts/generate-assets-v6.mjs, scripts/process-assets-v6.py, and scripts/qa-assets.py.
---

# Chroniclz HD Asset Pipeline

Consult [docs/hd-asset-workflow.md](../../../docs/hd-asset-workflow.md) (credit-first playbook) and [docs/art-direction.md](../../../docs/art-direction.md) (immutable style anchors, camera/lighting rules, status queue) before generating or modifying any art.

## Additive Safety Rule

- The pipeline (`scripts/asset-sheets.json`, `generate-assets-v6.mjs`, `process-assets-v6.py`) is **strictly additive**: raw sheets go into `public/assets/_raw_v6/`, and existing processed PNGs are skipped unless `--overwrite-existing` is explicitly passed.
- **Stage before promoting:** Use `--out-dir=<stagingDir>` and inspect contact sheets via `scripts/qa-assets.py` before overwriting live assets in `public/assets/`. Wait for explicit user approval after each vertical slice.
- Never hand-edit `src/renderer/assetManifest.ts` — always regenerate it from disk so every manifest entry is guaranteed to exist (zero 404s).
- Never replace painterly raster sprites with procedural 2D Canvas/SVG geometric drawings or flat cartoon SVGs.
- **No baked grass skirts on cutouts:** Map object, dwelling, mine, and artifact PNGs must remain clean transparent cutouts — Iteration 13 runtime terrain cohesion (`groundBlendLayer`, `objectGroundLayer`, foreground `seam_wrap`) grounds them per biome.

## Single Source of Truth (`scripts/asset-sheets.json`)

Both `generate-assets-v6.mjs` and `process-assets-v6.py` read sheet definitions, `stylePreset` (`"v6"` or `"hd_dark_fantasy"`), and **category-specific** `anchors` from `scripts/asset-sheets.json`. Never duplicate `SHEETS` definitions inline in JS or Python.

## Asset Generation (Gemini API)

Requires `GEMINI_API_KEY` in environment or `.env` (sent via `x-goog-api-key` header; never print, commit, or put keys in URLs). **`gemini-3.1-flash-image-preview` is prioritized first** for native `2048×2048` (`2K`) sheets (`1024×1024` per `2×2` cell, vs. `1024×1024` on `gemini-2.5-flash-image`). Style anchors are lazy-loaded and JPEG-downscaled (`512px` q80) into `public/assets/_raw_v6/.ref_cache/` (measured **-88%** on the 3 `hd_v10` slices: `879.3 KB raw → 106.0 KB sent`, `-85%` to `-90%` per slice; **~95%+** vs legacy eager-loaded `9.13 MB` raw / `12.17 MB` b64). Unchanged sheets skip automatically via SHA-256 prompt/ref/model cache (`public/assets/_raw_v6/.cache.json`).

**Tiling Terrain Flat-Lighting Rule:** Never use chiaroscuro/directional-lighting prompts on tiling terrain sheets (creates a dark `+` seam after toroidal shift). Use uniform flat ambient daylight + `process-assets-v6.py` 6% inset + `flatten_terrain_illumination` + `--blend-ratio=0.22`.

```bash
# Always dry-run first (0 API credits: shows sheets, model, imageSize, anchor bytes, cache status)
node scripts/generate-assets-v6.mjs --dry-run --only=hd_v10_terrain_slice,hd_v10_combat_creatures_slice

# Generate 1 opt-in HD v10 vertical slice with hard call budget cap
node scripts/generate-assets-v6.mjs --only=hd_v10_terrain_slice --image-size=2K --budget=1

# Legacy opt-in v7 slices or targeted regeneration
node scripts/generate-assets-v6.mjs --only=v7_terrains_fix --budget=1 --force
node scripts/generate-assets-v6.mjs --only=v6_town_rampart_panorama,v6_arena_tower_snow --budget=2
node scripts/generate-assets-v6.mjs --model=gemini-2.5-flash-image --concurrency=4
```

Key flags:
- `--dry-run` — print plan & anchor payload sizes; spend 0 credits
- `--budget=<N>` — hard safety cap on API calls per invocation
- `--image-size=1K|2K|4K` — pass `imageConfig.imageSize` (default `1K`; use `2K` for `2×2` HD 512px slices)
- `--style-preset=<v6|hd_dark_fantasy>` — select prompt preset from `scripts/asset-sheets.json`
- `--only=<sheet1,sheet2>` — run specific sheets (required for opt-in `v7_*` / `hd_v10_*`)
- `--force` — bypass SHA-256 cache
- `--model=<id>` — override auto-discovered Gemini image model
- `--concurrency=<N>` — parallel request cap

Usage metadata logs to `public/assets/_raw_v6/usage-log.jsonl`.

## Asset Processing & Manifest Sync (macOS `sips` or Linux Pillow)

Processes `#FF00FF` chroma-key sprites/objects (BFS flood-fill, hole clearing, component pruning, despill/feathering), applies 6% inset + `flatten_terrain_illumination` + real **toroidal seamless crossfade** (`ImageChops.offset` + cosine blend) for `kind: "terrain"`, resizes panoramas/arenas (`1536×864`), portraits (`256×256`), icons (`128×128`), and opt-in HD sprites/terrains (`--size=512`), and regenerates `src/renderer/assetManifest.ts` (skipped when `--out-dir` is used).

```bash
# Process new raw sheets + update assetManifest.ts
python3 scripts/process-assets-v6.py

# Stage opt-in HD v10 slice without touching live public/assets/ or assetManifest.ts
python3 scripts/process-assets-v6.py --only=hd_v10_terrain_slice --size=512 --blend-ratio=0.22 --out-dir=public/assets/_qa/staging_v10

# Cherry-pick specific cells from a sliced sheet (0-indexed)
python3 scripts/process-assets-v6.py --only=hd_v10_combat_creatures_slice --cells=0,2 --size=512 --out-dir=public/assets/_qa/staging_v10

# After promoting an upgraded anchor PNG into public/assets/, clear cached anchor JPEGs
rm -rf public/assets/_raw_v6/.ref_cache

# Refresh src/renderer/assetManifest.ts only (fast, no image reprocessing)
python3 scripts/process-assets-v6.py --manifest-only

# Optional: remove public/assets/_raw_v6/ after verifying outputs
python3 scripts/process-assets-v6.py --cleanup
```

## Zero-Credit Automated QA & Contact Sheets (`scripts/qa-assets.py`)

Checks dimensions, color modes (RGB vs RGBA), `#FF00FF` magenta fringe %, stray edge grid lines, alpha-bbox bottom-anchor ratio (target `~0.90`), perceptual-hash duplicate cells, manifest/disk sync, and `>1.5 MB` size budget flags:

```bash
# Summary audit + JSON report (default output: /tmp/chroniclz-asset-qa/qa-report.json)
python3 scripts/qa-assets.py --summary

# Split dark (#141824) / snow (#e5e6df) contact sheets next to style anchors
python3 scripts/qa-assets.py --contact-sheet=objects --out=/tmp/chroniclz-asset-qa
python3 scripts/qa-assets.py --dir=public/assets/_qa/staging_v10 --contact-sheet=all
```

## Verification

1. Confirm `src/renderer/assetManifest.ts` reflects the new asset IDs without unexpected deletions (0 missing PNGs).
2. Run `npm run typecheck && npm test && npm run build` (or verify via `dev` CI).
3. Inspect staged contact sheets side-by-side against style anchors (`town_castle.png`, `fountain_of_youth.png`, `hero_castle.png`, `orrin.png`, plus upgraded `512px` anchors `skeleton.png`, `grass.png`, `dirt.png`) — verify transparency, 0 magenta fringes, seamless terrain tiling, and zero 404 network requests before promoting.
4. Keep `public/assets/` commits separate from `src/renderer/` commits.
