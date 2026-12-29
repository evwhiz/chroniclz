# Chroniclz Art Direction & Asset Status Registry

## Visual Identity
- **Style:** Hand-inked dark-fantasy painterly illustration inspired by classic *Heroes of Might and Magic III* storybook realism — crisp dark-umber/charcoal ink linework, layered cel-painted washes, subtle paper grain, and atmospheric depth.
- **Adventure Map (100% Code-Generated Painterly Engine):** As of Iteration 11, all adventure map visuals (terrain atlases, biome edge splats, roads, bridges, water shimmer, shorelines, fog of war, scenery/obstacles, ground flora, mines, towns, interactive map objects, mounted heroes, boats, and creature stacks) are generated procedurally in `src/renderer/adventureArt/` with warm top-left sunlight, cool slate-violet shadows, dark-umber ink contours, and biome-integrated ground aprons matching the hand-inked hero/creature miniature look.
- **UI, Combat, Town & Legacy Assets:** Existing `public/assets/` PNGs and `src/renderer/assetManifest.ts` remain intact for UI portraits/icons, town panoramas, combat canvases, and regression compatibility. Do not delete PNGs or hand-edit `assetManifest.ts`.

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
  - `grass`: `#6d6d1b` | `dirt`: `#805a34` | `cursed`: `#35382b` | `sand`: `#da9a46`
  - `snow`: `#e5e6df` | `swamp`: `#454420` | `rough`: `#ab8058` | `lava`: `#342e29`
  - `subterranean`: `#6d6557` | `water`: `#2b6d7f` | `rock`: `#352f27`
  - `road_cobble`: `#785f38` | `road_dirt`: `#835a2b`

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
- **Vertical Slice #2 (`v7_objects_slice` — 1 API call, cherry-picked):** Replaced `observation_tower.png` (medieval stone watchtower with signal brazier), `artifact_weapon.png` (clean carved stone plinth, zero grass skirt), and `shrine_1.png` (clean rune obelisk, zero fake lettering or grass tufts). Retained existing `artifact_armor.png`, `artifact_pickup.png`, `shrine_2.png`, `shrine_3.png`, and `resource_crystal.png` where originals had superior silhouette and scale.
- **Additive World Scenery (`v8_world_scenery_1` & `v8_world_scenery_2` — 16 new sprites, strictly additive):** Added `prop_ruins_arch`, `prop_standing_stones`, `prop_boulder_mossy`, `prop_bridge_stone_h`, `prop_bridge_stone_v`, `prop_cavern_fungi`, `prop_cavern_stalagmite`, `prop_bone_cairn`, `prop_bridge_wood_h`, `prop_bridge_wood_v`, `prop_flora_meadow`, `prop_flora_swamp`, `prop_flora_snow`, `prop_flora_lava`, `prop_flora_sand`, and `prop_roadside_shrine` (`mapObjects: 120` in `src/renderer/assetManifest.ts`). Regenerated `v8_world_scenery_1` once to replace duplicate boulders in cell 4 with a clean arched stone bridge; trimmed a stray raw grid line on the right margin of `prop_roadside_shrine.png`.
- **Additive Storytelling Scenery (`v9_story_scenery_1` & `v9_story_scenery_2` — 16 new sprites, strictly additive):** Added 8 impassable non-functional landmarks (`prop_waterfall_cliff`, `prop_ice_arch`, `prop_snow_ruins`, `prop_scenic_pond`, `prop_fallen_log`, `prop_ancient_statue`, `prop_ruined_wall`, `prop_desert_mesa`) and 8 passable ground storytelling micro-props (`prop_flowers_bed`, `prop_hedge_shrub`, `prop_snow_drift`, `prop_crystal_outcrop`, `prop_ancient_stones`, `prop_dead_stump`, `prop_battle_relic`, `prop_pine_sapling`) (`mapObjects: 136` in `src/renderer/assetManifest.ts`). All 16 passed split dark/snow alpha QA with 0 magenta fringe pixels and 0 stray grid lines on the first generation pass.

