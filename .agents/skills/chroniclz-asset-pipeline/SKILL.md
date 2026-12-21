---
name: chroniclz-asset-pipeline
description: >-
  Generate, process, chroma-key, or register illustrated HD PNG assets and regenerate
  src/renderer/assetManifest.ts in Chroniclz using scripts/generate-assets-v6.mjs and
  scripts/process-assets-v6.py.
---

# Chroniclz HD Asset Pipeline

## Additive Safety Rule

- The v6 pipeline (`generate-assets-v6.mjs` / `process-assets-v6.py`) is **strictly additive**: it writes raw sheets into `public/assets/_raw_v6/` and skips existing processed PNGs unless `--overwrite-existing` is explicitly passed.
- Never overwrite or delete existing processed assets in `public/assets/` unless the user specifically asks to regenerate them.
- Never hand-edit `src/renderer/assetManifest.ts` — always regenerate it from disk so every manifest entry is guaranteed to exist (zero 404s).

## Asset Generation (Gemini API)

Requires `GEMINI_API_KEY` in environment or `.env` (never print or commit keys):

```bash
# Generate all missing v6 sheets
node scripts/generate-assets-v6.mjs

# Targeted regeneration
node scripts/generate-assets-v6.mjs --only=v6_town_rampart_panorama,v6_arena_tower_snow
node scripts/generate-assets-v6.mjs --force --concurrency=4
node scripts/generate-assets-v6.mjs --model=gemini-2.5-flash-image
```

## Asset Processing & Manifest Sync (macOS `sips` + Python 3)

Processes `#FF00FF` chroma-key sprites/objects (BFS flood-fill, hole clearing, component pruning, despill/feathering), resizes panoramas/arenas (1536x864), portraits (256x256), and icons (128x128), and regenerates `src/renderer/assetManifest.ts`:

```bash
# Process new raw v6 sheets + update assetManifest.ts
python3 scripts/process-assets-v6.py

# Process specific sheets only
python3 scripts/process-assets-v6.py --only=v6_town_rampart_panorama,v6_sprites_creatures_1

# Refresh src/renderer/assetManifest.ts only (fast, no image reprocessing)
python3 scripts/process-assets-v6.py --manifest-only

# Optional: remove public/assets/_raw_v6/ after verifying outputs
python3 scripts/process-assets-v6.py --cleanup
```

## Verification

1. Confirm `src/renderer/assetManifest.ts` reflects the new asset IDs without unexpected deletions.
2. Run `npm run typecheck && npm run build`.
3. Inspect newly added sprites/icons in the browser (check transparency, magenta fringes, and zero 404 network requests).
