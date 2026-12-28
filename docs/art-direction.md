# Chroniclz Art Direction & Asset Status Registry

## Visual Identity
- **Style:** Hand-inked dark-fantasy painterly illustration inspired by classic *Heroes of Might and Magic III* storybook realism — crisp dark-umber/charcoal ink linework, layered cel-painted washes, subtle paper grain, and atmospheric depth.
- **No Flat Vector Replacements:** Never replace painterly raster map sprites or terrain tiles with procedural 2D Canvas/SVG geometric shapes. Code is strictly for compositing, texture-splatting, lighting/shadows, fog, shorelines, and surgical cleanup.

## Immutable Style Anchor Sprites
Never overwrite these files. Always attach them as `inlineData` style reference images when generating new raster sheets:

- **Structures:**
  - `public/assets/objects/town_castle.png`
  - `public/assets/objects/fountain_of_youth.png`
  - `public/assets/objects/garrison.png` *(twin-turret stone fortress gatehouse)*
  - `public/assets/objects/tavern.png` *(half-timbered Tudor inn)*
- **Heroes:**
  - `public/assets/objects/hero_castle.png`
  - `public/assets/objects/hero_necropolis.png`
- **Terrains:**
  - `public/assets/terrain/grass.png`
  - `public/assets/terrain/sand.png`
  - `public/assets/terrain/dirt.png`
  - `public/assets/terrain/snow.png`
  - `public/assets/terrain/swamp.png`
  - `public/assets/terrain/lava.png`
  - `public/assets/terrain/subterranean.png`
  - `public/assets/terrain/water.png`

## Locked Camera, Lighting & Scale Rules
- **Perspective:** 3/4 top-down isometric view matching the anchor sprites above.
- **Lighting:** Warm top-left directional sunlight with cool slate-violet shadows and subtle rim highlights.
- **Baseline & Framing:** Transparent `256×256` RGBA PNGs anchored at `0.90` (`4–5%` bottom padding).
- **Clean Cutouts:** Zero baked-in grass/terrain skirts on collectible artifacts or resource piles. Zero baked-in text, letters, numbers, UI frames, or labels.
- **Measured Terrain Averages (for `BIOME_PALETTE` & road fallbacks):**
  - `grass`: `#737235` | `dirt`: `#846546` | `cursed`: `#53564a` | `sand`: `#daa35d`
  - `snow`: `#e5e6df` | `swamp`: `#4b4a2e` | `rough`: `#ab8058` | `lava`: `#342e29`
  - `subterranean`: `#6d6557` | `water`: `#2b6d7f` | `rock`: `#352f27`
  - `road_cobble`: `#88714d` | `road_dirt`: `#8c6941`

## Quota & Regression Guardrails
1. **Batch Every API Call:** Generate 4×2 (8-up) or 2×2 (4-up) sheets via `scripts/generate-assets-v6.mjs` using your own `GEMINI_API_KEY` (`x-goog-api-key` header) instead of 1-sprite-per-call on built-in `generate_image`.
2. **Vertical-Slice Approval Gate:** Opt-in `v7_*` sheets never run by default and never overwrite live PNGs without `--overwrite-existing`. Always generate **1 sheet**, inspect a before/after composite alongside anchor sprites, and obtain explicit user approval before committing processed outputs.
3. **Separate Renderer & Asset Commits:** Keep `src/renderer/` changes in standalone commits separate from `public/assets/` changes so each layer can be evaluated or reverted independently.
4. **Manifest Safety:** Never hand-edit `src/renderer/assetManifest.ts`; always regenerate via `python3 scripts/process-assets-v6.py --manifest-only`.

## Current Asset Status Queue

### Fixed
- Swapped `public/assets/objects/resource_gold.png` ↔ `public/assets/objects/resource_wood.png` so filenames match artwork (gold bullion/coins/chalices vs. bound cut pine logs).
- Swapped `public/assets/objects/garrison.png` ↔ `public/assets/objects/tavern.png` so filenames match artwork (twin-turret stone gatehouse vs. half-timbered Tudor inn).
- Neutralized trapped `#FF00FF` chroma-key magenta bleed inside the upper clear glass neck/shoulders of `public/assets/objects/resource_mercury.png` while preserving cork, ink outlines, and bottom cyan mercury liquid.
- **Vertical Slice #1 (`v7_terrains_fix` — 1 API call, approved):** Replaced `cursed.png`, `rock.png`, `road_cobble.png`, and `road_dirt.png` with style-anchored painterly tiles processed through toroidal seamless crossfading.

### Pending Vertical Slice #2 — `v7_objects_slice` (1 API call, opt-in)
- `observation_tower.png` — currently a duplicate red-and-white striped coastal lighthouse; replace with a medieval stone watchtower with timber balcony and signal brazier.
- `artifact_weapon.png` — has a baked-in green grass skirt under its stone pedestal.
- `artifact_armor.png`, `artifact_pickup.png`, `shrine_1.png`, `shrine_2.png`, `shrine_3.png`, `resource_crystal.png` — optional harmonization batch on the same 8-up sheet (review side-by-side before applying).
