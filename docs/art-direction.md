# Chroniclz Art Direction & Asset Status Registry

> For the step-by-step credit-first restoration and upgrade playbook, see [docs/hd-asset-workflow.md](hd-asset-workflow.md).

## Visual Identity
- **Style:** Modern **HD 3D-feel dark-fantasy painterly** illustration inspired by classic *Heroes of Might and Magic III* storybook realism — dramatic chiaroscuro lighting, rich weathered materials (stone, forged iron, oiled leather, parchment), warm top-left key light with cool slate-violet rim/shadows, and crisp grounded silhouettes matching our gold-standard painted portraits (`mephala.png`, `coronius.png`, `orrin.png`).
- **Return to HD Painted Assets (Completed — PR #13, `3325a89`):**
  - **Iteration 11 (`68249b7`)** temporarily replaced 10 static adventure map asset layers in `src/renderer/AdventureCanvas.ts` with procedural Canvas2D renderers (`src/renderer/adventureArt/`). All 586 on-disk HD PNGs remained intact (`0` missing in `src/renderer/assetManifest.ts`). **Restored (`59d9ba5`, `1cf020c`, live on `main` via PR #13):** adventure map static layers render the 586 HD PNGs, keeping procedural Canvas2D strictly for **dynamic effects** (water shimmer, shoreline foam, fog shroud/explored veil, lighting/vignette, particles, selection rings, waving player flags, contact shadows), runtime terrain-element cohesion layers, and fallback frames.
  - **Iteration 12 (`681b650`)** introduced flat cartoon SVG generators in `src/factionBuilder/proceduralArt.ts` (oval-head smiling portraits, flat geometric silhouettes) that `ensureCompleteFactionAssets` auto-filled into missing slots. **Fixed (`59d9ba5`):** un-upgraded custom faction slots inherit `visualTemplate` HD raster assets (including custom dwellings falling back to `visualTemplate` HD dwelling PNGs as of `d8af7f3`) — never flat cartoon SVGs.
- **Runtime Terrain-Element Cohesion (Iteration 13, `d8af7f3`):** Chroma-keyed HD PNG cutouts intentionally omit baked grass/terrain skirts so every sprite works across all biomes. At runtime, `AdventureCanvas.ts` + `spriteFactory.ts` + `src/renderer/adventureArt/terrainArt.ts` ground them using **real loaded HD terrain/road PNG patterns**:
  - `groundBlendLayer` (below `bridgeLayer`/`roadLayer`): connected `144×144` `mountain_bed` plateaus (`N/E/S/W` cardinal masks), connected `144×144` `forest_bed` woodland duff floors, and `ruins` scatter beds.
  - `objectGroundLayer` (below `roadLayer` so roads flow straight into plazas): `144×112` `site_pad` cleared earth verges, feathered southern approach lanes, and kind-matched isometric terraces (`town`, `dwelling_stone`, `dwelling_earth`, `mine`, `structure`).
  - Foreground `seam_wrap` (`128×64`, `zIndex + 0.5` on `obstacleLayer`/`objectLayer`): feathered real-terrain fringe wrapping over bottom cutout edges, using a **U-shaped flank-hugging mask** on towns/dwellings/mines/structures so doorways and mine adits stay crisp.
  - Soft directional southeast contact shadows (no centered dark oval coasters under mountains or buildings) + subtle biome ambient harmonization tints (`getBiomeHarmonizeTint`).
- **Asset Hygiene:** Do not delete live PNGs without approval, and never hand-edit `src/renderer/assetManifest.ts`. Clear `public/assets/_raw_v6/.ref_cache/` whenever an anchor PNG is replaced.

## Immutable Style Anchor Sprites
Never overwrite these files. Select **category-specific** anchors (via `scripts/asset-sheets.json`, lazy-encoded as max `512px` JPEG q80 into `public/assets/_raw_v6/.ref_cache/`) instead of defaulting every call to `orrin.png`:

- **Structures & Map Objects:**
  - `public/assets/objects/town_castle.png`
  - `public/assets/objects/fountain_of_youth.png`
  - `public/assets/objects/garrison.png` *(twin-turret stone fortress gatehouse)*
  - `public/assets/objects/tavern.png` *(half-timbered Tudor inn)*
- **Heroes (Map Tokens & Portraits):**
  - `public/assets/objects/hero_castle.png`
  - `public/assets/objects/hero_necropolis.png`
  - `public/assets/portraits/orrin.png`
  - `public/assets/portraits/mephala.png`
  - `public/assets/portraits/coronius.png`
- **Creatures (Combat & Map Stacks):**
  - `public/assets/objects/hero_necropolis.png`
  - Core dark-fantasy creature sprites under `public/assets/sprites/creatures/` *(incl. upgraded `512×512` RGBA `skeleton.png`)*
- **Terrains:**
  - `public/assets/terrain/grass.png` *(upgraded `512×512` RGB flat-lit seamless anchor)*
  - `public/assets/terrain/sand.png`
  - `public/assets/terrain/dirt.png` *(upgraded `512×512` RGB flat-lit seamless anchor)*
  - `public/assets/terrain/snow.png`
  - `public/assets/terrain/swamp.png`
  - `public/assets/terrain/lava.png`
  - `public/assets/terrain/subterranean.png`
  - `public/assets/terrain/water.png`
- **Arenas & Panoramas:**
  - `public/assets/arenas/arena_grass.png`
  - `public/assets/arenas/arena_cursed.png`
  - `public/assets/towns/castle_panorama.png`
  - `public/assets/towns/necropolis_panorama.png`

## Locked Camera, Lighting & Scale Rules
- **Perspective:** 3/4 top-down isometric view matching the anchor sprites above.
- **Lighting:** Warm top-left directional sunlight with cool slate-violet shadows and subtle rim highlights.
- **Baseline & Framing:** Transparent `256×256` RGBA PNGs (or opt-in `512×512` RGBA for HD v10 combat/retina sprites) anchored at `0.90` (`4–5%` bottom padding).
- **Color Mode Consistency:** Standardize portraits/creatures to consistent modes (currently 8 RGB in `public/assets/creatures/` undead set and 16 RGB in `public/assets/portraits/`).
- **Clean Cutouts:** Zero baked-in grass/terrain skirts on collectible artifacts, map objects, or dwellings (runtime terrain cohesion grounds structures per biome). Zero baked-in text, letters, numbers, UI frames, or labels. Zero cartoon cel outlines or smiling/toy proportions.
- **Tiling Terrain Flat-Lighting Rule:** Never use chiaroscuro/directional-lighting prompts on tiling terrain sheets (creates a dark `+` seam after toroidal shift). Use uniform flat ambient daylight + `process-assets-v6.py` 6% inset + `flatten_terrain_illumination` + cosine toroidal blend (`--blend-ratio=0.22`).
- **Measured Terrain Averages (for `BIOME_PALETTE` & road fallbacks):**
  - `grass`: `#6d6d1b` | `dirt`: `#805a34` | `cursed`: `#35382b` | `sand`: `#da9a46`
  - `snow`: `#e5e6df` | `swamp`: `#454420` | `rough`: `#ab8058` | `lava`: `#342e29`
  - `subterranean`: `#6d6557` | `water`: `#2b6d7f` | `rock`: `#352f27`
  - `road_cobble`: `#785f38` | `road_dirt`: `#835a2b`

## Quota & Regression Guardrails
1. **Batch Every API Call:** Generate `2×2` (for `2K` 512px HD sheets) or `4×2` (for `1K` 256px/icons) sheets via `scripts/generate-assets-v6.mjs` using your own `GEMINI_API_KEY` (`x-goog-api-key` header) instead of 1-sprite-per-call generation.
2. **Dry-Run, Cache & Budget Gate:** Always preview with `--dry-run` (0 credits), enforce `--budget=<N>`, and rely on the SHA-256 cache (`public/assets/_raw_v6/.cache.json`) and JPEG-downscaled anchor cache (`_raw_v6/.ref_cache/`).
3. **Vertical-Slice Staging Gate:** Opt-in `v7_*` and `hd_v10_*` sheets never run by default and never overwrite live PNGs without `--overwrite-existing`. Stage outputs with `--out-dir=<stagingDir>`, run `scripts/qa-assets.py` for split dark/snow contact sheets next to style anchors, and obtain explicit user approval before promoting to `public/assets/`.
4. **Separate Renderer & Asset Commits:** Keep `src/renderer/` changes in standalone commits separate from `public/assets/` changes so each layer can be evaluated or reverted independently.
5. **Manifest Safety:** Never hand-edit `src/renderer/assetManifest.ts`; always regenerate via `python3 scripts/process-assets-v6.py --manifest-only`.

## Current Asset Status Queue

### On-Disk Inventory Baseline (586 PNGs, 70 MB, 0 Missing in Manifest)
- `arenas/`: 8 × `1536×864` RGB (`16.33 MB`) | `towns/`: 5 × `1536×864` RGB (`11.55 MB`) | `bg/`: 1 × `1536×864` RGB (`1.92 MB`) — **29.8 MB (42% of total; future WebP candidate)**
- `creatures/`: 72 × `256×256` (64 RGBA, 8 RGB undead; `9.66 MB`)
- `portraits/`: 40 × `256×256` (24 RGBA, 16 RGB; `5.35 MB`)
- `sprites/`: 82 RGBA (`72` creatures + `10` heroes; `256×256` baseline + 4 promoted `512×512` `hd_v10` undead: `skeleton`, `zombie`, `wight`, `vampire`)
- `objects/`: 136 RGBA (`256×256` baseline + 4 promoted `512×512` `hd_v10`: `mine_gold`, `mine_ore`, `bank_crypt`, `marletto_tower`)
- `terrain/`: 13 RGB (`256×256` baseline + 4 promoted `512×512` `hd_v10` flat-lit seamless tiles: `grass`, `dirt`, `rock`, `cursed`)
- `icons/`: 229 PNGs (`228` × `128×128` RGBA + `chroniclz_crest.png` at `256×256`; `7.96 MB`)

### Fixed
- Swapped `public/assets/objects/resource_gold.png` ↔ `public/assets/objects/resource_wood.png` so filenames match artwork (gold bullion/coins/chalices vs. bound cut pine logs).
- Swapped `public/assets/objects/garrison.png` ↔ `public/assets/objects/tavern.png` so filenames match artwork (twin-turret stone gatehouse vs. half-timbered Tudor inn).
- Neutralized trapped `#FF00FF` chroma-key magenta bleed inside the upper clear glass neck/shoulders of `public/assets/objects/resource_mercury.png` while preserving cork, ink outlines, and bottom cyan mercury liquid.
- **Vertical Slice #1 (`v7_terrains_fix` — 1 API call, approved):** Replaced `cursed.png`, `rock.png`, `road_cobble.png`, and `road_dirt.png` with style-anchored painterly tiles. *(Note: `process-assets-v6.py` previously lacked toroidal crossfading despite earlier docs claiming it; real pure-Pillow `ImageChops.offset` + cosine crossfading is now implemented for future `kind: "terrain"` runs via `--blend-ratio=0.18`.)*
- **Vertical Slice #2 (`v7_objects_slice` — 1 API call, cherry-picked):** Replaced `observation_tower.png` (medieval stone watchtower with signal brazier), `artifact_weapon.png` (clean carved stone plinth, zero grass skirt), and `shrine_1.png` (clean rune obelisk, zero fake lettering or grass tufts). Retained existing `artifact_armor.png`, `artifact_pickup.png`, `shrine_2.png`, `shrine_3.png`, and `resource_crystal.png` where originals had superior silhouette and scale.
- **Additive World Scenery (`v8_world_scenery_1` & `v8_world_scenery_2` — 16 new sprites, strictly additive):** Added `prop_ruins_arch`, `prop_standing_stones`, `prop_boulder_mossy`, `prop_bridge_stone_h`, `prop_bridge_stone_v`, `prop_cavern_fungi`, `prop_cavern_stalagmite`, `prop_bone_cairn`, `prop_bridge_wood_h`, `prop_bridge_wood_v`, `prop_flora_meadow`, `prop_flora_swamp`, `prop_flora_snow`, `prop_flora_lava`, `prop_flora_sand`, and `prop_roadside_shrine` (`mapObjects: 120` in `src/renderer/assetManifest.ts`). Regenerated `v8_world_scenery_1` once to replace duplicate boulders in cell 4 with a clean arched stone bridge; trimmed a stray raw grid line on the right margin of `prop_roadside_shrine.png`.
- **Additive Storytelling Scenery (`v9_story_scenery_1` & `v9_story_scenery_2` — 16 new sprites, strictly additive):** Added 8 impassable non-functional landmarks (`prop_waterfall_cliff`, `prop_ice_arch`, `prop_snow_ruins`, `prop_scenic_pond`, `prop_fallen_log`, `prop_ancient_statue`, `prop_ruined_wall`, `prop_desert_mesa`) and 8 passable ground storytelling micro-props (`prop_flowers_bed`, `prop_hedge_shrub`, `prop_snow_drift`, `prop_crystal_outcrop`, `prop_ancient_stones`, `prop_dead_stump`, `prop_battle_relic`, `prop_pine_sapling`) (`mapObjects: 136` in `src/renderer/assetManifest.ts`). All 16 passed split dark/snow alpha QA with 0 magenta fringe pixels and 0 stray grid lines on the first generation pass.
- **HD v10 Vertical Slices #1–#3 (3 native-2K calls via `gemini-3.1-flash-image-preview`, user-approved & promoted at `512×512`):**
  - `sprites/creatures/{skeleton,zombie,wight,vampire}.png` (`512×512` RGBA, 0 QA flags)
  - `objects/{mine_gold,mine_ore,bank_crypt,marletto_tower}.png` (`512×512` RGBA, 0 QA flags)
  - `terrain/{grass,dirt,rock,cursed}.png` (`512×512` RGB, flat ambient daylight + 6% inset + illumination flattening + toroidal blend `0.22`, 0 QA flags)
  - `skeleton.png`, `grass.png`, and `dirt.png` are now upgraded `512×512` anchors (`public/assets/_raw_v6/.ref_cache/` cleared so subsequent Tier 3 calls pick them up).

### Opt-In `hd_v10` Vertical-Slice Queue (Promoted to Live `public/assets/`)
All 3 slices in `scripts/asset-sheets.json` (`defaultEnabled: false`, `stylePreset: "hd_dark_fantasy"`, `2K` `2×2`) were staged under `public/assets/_qa/staging_v10/`, passed zero-credit QA with 0 flags, and were user-approved & promoted into live `public/assets/` above.
