---
name: chroniclz-asset-pipeline
description: >-
  Generate, process, chroma-key, or register illustrated HD PNG assets and regenerate
  src/renderer/assetManifest.ts in Chroniclz using scripts/generate-assets-v6.mjs and
  scripts/process-assets-v6.py.
---

# Chroniclz HD Asset Pipeline

Consult [docs/art-direction.md](../../../docs/art-direction.md) before generating or modifying any art: it defines immutable style anchor sprites, locked isometric lighting/scale rules, and the current asset status queue.

## Additive Safety Rule

- The v6/v7 pipeline (`generate-assets-v6.mjs` / `process-assets-v6.py`) is **strictly additive**: it writes raw sheets into `public/assets/_raw_v6/` and skips existing processed PNGs unless `--overwrite-existing` is explicitly passed.
- Never overwrite or delete existing processed assets in `public/assets/` unless the user specifically approves a vertical-slice comparison first.
- Never hand-edit `src/renderer/assetManifest.ts` — always regenerate it from disk so every manifest entry is guaranteed to exist (zero 404s).
- Never replace painterly raster sprites with procedural 2D Canvas/SVG geometric drawings.

## Asset Generation (Gemini API)

Requires `GEMINI_API_KEY` in environment or `.env` (sent via `x-goog-api-key` header; never print, commit, or put keys in URLs):

```bash
# Generate all missing default v6 sheets (skips opt-in v7_* vertical slices)
node scripts/generate-assets-v6.mjs

# Opt-in vertical slices (1 batched API call each; review before overwriting!)
node scripts/generate-assets-v6.mjs --only=v7_terrains_fix --force
node scripts/generate-assets-v6.mjs --only=v7_objects_slice --force

# Targeted regeneration
node scripts/generate-assets-v6.mjs --only=v6_town_rampart_panorama,v6_arena_tower_snow
node scripts/generate-assets-v6.mjs --force --concurrency=4
node scripts/generate-assets-v6.mjs --model=gemini-2.5-flash-image
```

## Asset Processing & Manifest Sync (macOS `sips` or Linux Pillow)

Processes `#FF00FF` chroma-key sprites/objects (BFS flood-fill, hole clearing, component pruning, despill/feathering), slices 2×2 seamless terrain sheets (`kind: "terrain"`), resizes panoramas/arenas (1536×864), portraits (256×256), and icons (128×128), and regenerates `src/renderer/assetManifest.ts`. Uses macOS `/usr/bin/sips` when available and automatically falls back to Pillow (`PIL.Image`) on Linux:

```bash
# Process new raw v6 sheets + update assetManifest.ts
python3 scripts/process-assets-v6.py

# Process specific opt-in vertical-slice sheets (omit --overwrite-existing until approved)
python3 scripts/process-assets-v6.py --only=v7_terrains_fix
python3 scripts/process-assets-v6.py --only=v7_objects_slice

# Refresh src/renderer/assetManifest.ts only (fast, no image reprocessing)
python3 scripts/process-assets-v6.py --manifest-only

# Optional: remove public/assets/_raw_v6/ after verifying outputs
python3 scripts/process-assets-v6.py --cleanup
```

## Verification

1. Confirm `src/renderer/assetManifest.ts` reflects the new asset IDs without unexpected deletions.
2. Run `npm run typecheck && npm run build` (or verify via CI).
3. Inspect newly added or modified sprites/terrains side-by-side against anchor sprites (`town_castle.png`, `fountain_of_youth.png`, `hero_castle.png`) — check transparency, magenta fringes, seamless tiling, and zero 404 network requests.
