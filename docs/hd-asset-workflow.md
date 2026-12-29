# Chroniclz HD Asset Workflow Playbook

Concise, credit-first operating guide for restoring and upgrading Chroniclz's dark-fantasy HD visual library without burning Gemini API quota or shipping mismatched art.

## 1. The Visual Direction Reset

- **Why Iter 11 & Iter 12 broke cohesion:**
  - **Iter 11 (`68249b7`)** replaced 10 static adventure map asset layers in [`AdventureCanvas.ts`](../src/renderer/AdventureCanvas.ts) with procedural Canvas2D generators (`src/renderer/adventureArt/`, ~6.7k LOC), sidelining existing on-disk HD PNGs even though all 586 files remained intact and synced (`0` missing in `assetManifest.ts`).
  - **Iter 12 (`681b650`)** introduced flat cartoon SVG auto-fill in [`proceduralArt.ts`](../src/factionBuilder/proceduralArt.ts) (e.g., oval-head smiling hero portraits, primitive flat creature silhouettes). Because `ensureCompleteFactionAssets` (`validator.ts:724`) runs unconditionally, clearing a slot silently re-populates flat SVGs that `spriteFactory.ts:89-137` prioritizes over HD fallbacks.
- **Target aesthetic:** Mature, modern **HD 3D-feel dark-fantasy painterly** illustration — dramatic chiaroscuro, warm top-left key light with cool slate-violet rim/shadows, weathered stone/iron/leather textures, and grounded silhouettes matching our gold-standard painted portraits (`public/assets/portraits/mephala.png`, `coronius.png`, `orrin.png`) and immutable map anchors (`town_castle.png`, `fountain_of_youth.png`, `garrison.png`, `hero_castle.png`, `hero_necropolis.png`).
- **Explicit non-goals:** Zero flat vector/cartoon SVGs, zero smiling/toy proportions, zero baked-in text/UI/grass skirts on pickups, and zero speculative bulk API regeneration.

---

## 2. 4-Tier Hyper-Efficient Workflow (Credits First)

### Tier 0 — Restore Existing HD Assets (COMPLETE — `59d9ba5`, `1cf020c`, `d8af7f3`, PR #13)
Before spending a single API credit, restore everything we already paid for:
1. **Adventure Map ([`AdventureCanvas.ts`](../src/renderer/AdventureCanvas.ts)):** Re-enabled `preloadAdventureAssets()` + `onAssetsUpdated` and switched the 10 static `getAdventure*Texture` sites back to existing HD PNG getters in [`spriteFactory.ts`](../src/renderer/spriteFactory.ts) (terrains, biome edges, roads, bridges, decor, obstacles, towns, mines/objects, creature stacks, mounted heroes/boats). `src/renderer/adventureArt/` serves dynamic effects, Iteration 13 runtime terrain-element cohesion beds/pads/wraps, and unloaded/custom fallbacks.
2. **Keep dynamic & grounding layers on top:** Water shimmer (`getWaterShimmerTexture`), shorelines (`getShorelineTexture`), fog shroud/explored veil (`getAdventureFogTexture`), lighting/vignette, particles, selection rings, waving player flags, soft SE directional contact shadows, and Iter 13 real-terrain `groundBlendLayer`/`objectGroundLayer`/`seam_wrap` cohesion (`d8af7f3`).
3. **Kill flat SVG auto-fill in Custom Faction Builder:** Stopped `ensureCompleteFactionAssets` (`validator.ts`) from stuffing cartoon SVGs into empty `bundle.assets.*` slots so `spriteFactory.ts` falls back to `visualTemplate` HD portraits/sprites/panoramas/icons/dwellings. Iter 12 `isCustomFaction` / `custom_` PNG hooks preserved.

### Tier 1 — Pipeline Setup & Zero-Credit QA (COMPLETE — `b3d4785`, `dd84fd3`)
Harden the toolchain so every future API call is minimal, deterministic, and inspectable before touching `public/assets/`:
- **Single source of truth:** `scripts/asset-sheets.json` drives both `scripts/generate-assets-v6.mjs` and `scripts/process-assets-v6.py`, eliminating ~700 lines of duplicate `SHEETS` config and adding category-specific style anchors (instead of sending `orrin.png` for buildings/creatures).
- **Native 2K model preference:** `gemini-3.1-flash-image-preview` is prioritized first in `scripts/generate-assets-v6.mjs` and `src/factionBuilder/types.ts` (returns native `2048×2048` / `1024×1024` per `2×2` cell, vs. `1024×1024` on `gemini-2.5-flash-image`).
- **JPEG-cached lazy style anchors:** Only load anchors required by the selected sheet, downscaled to max `512px` JPEG q80 in `public/assets/_raw_v6/.ref_cache/` (measured **-88%**: `879.3 KB raw → 106.0 KB sent` across the 3 `hd_v10` slices, `-85%` to `-90%` per slice; **~95%+** vs legacy eager-loaded `9.13 MB` raw / `12.17 MB` b64). Clear `_raw_v6/.ref_cache/` whenever an anchor PNG is promoted/replaced.
- **SHA-256 prompt cache:** `public/assets/_raw_v6/.cache.json` hashes model + `imageSize` + `aspectRatio` + prompt + ref hashes so unchanged sheets skip automatically and edited prompts auto-invalidate without `--force`.
- **Dry-run & hard budget gate:** `--dry-run` prints planned sheets, model, cell count, anchor byte sizes, and cache status with 0 credits spent; `--budget=<N>` aborts before exceeding N API calls. Usage metadata logs to `public/assets/_raw_v6/usage-log.jsonl`.
- **Flat-lit toroidal terrain crossfade:** Never use chiaroscuro prompts on tiling terrain sheets (creates a dark `+` seam after toroidal shift). Use uniform flat ambient daylight + `scripts/process-assets-v6.py` 6% inset + `flatten_terrain_illumination` + pure-Pillow `ImageChops.offset` cosine blend (`--blend-ratio=0.22`).
- **Staging & cherry-picking:** Use `--out-dir=<stagingDir>`, `--cells=0,2`, and `--size=512` to review and promote individual winners without mutating `public/assets/` or `assetManifest.ts`.
- **Automated zero-credit QA:** `scripts/qa-assets.py` checks resolution/color modes, `#FF00FF` magenta fringes, stray edge grid lines, alpha-bbox bottom anchoring (`y≈0.90`), perceptual-hash duplicate cells, manifest/disk sync, and >1.5 MB size flags, generating dark (`#141824`) / snow (`#e5e6df`) split-background contact sheets next to style anchors.

### Tier 2 — Vertical-Slice Gate (COMPLETE & PROMOTED — `5405860`, PR #13)
All 3 opt-in `stylePreset: "hd_dark_fantasy"` `2K` `2×2` slices passed zero-credit QA with 0 flags, received user approval, and were promoted into live `public/assets/` at `512×512` (`_raw_v6/.ref_cache/` cleared):
1. `hd_v10_terrain_slice` — `terrain/{grass,dirt,rock,cursed}.png` (`512×512` RGB, flat ambient daylight + 6% inset + illumination flattening + toroidal blend `0.22`; `grass.png` & `dirt.png` are now upgraded anchors)
2. `hd_v10_map_props_slice` — `objects/{mine_gold,mine_ore,bank_crypt,marletto_tower}.png` (`512×512` RGBA)
3. `hd_v10_combat_creatures_slice` — `sprites/creatures/{skeleton,zombie,wight,vampire}.png` (`512×512` RGBA; `skeleton.png` is now an upgraded anchor)

**Approval gate (applies to every future slice):** Run `scripts/qa-assets.py --contact-sheet=...` on the staged output, inspect the split dark/snow contact sheet side-by-side against style anchors, and **wait for explicit user approval** before promoting any PNG into `public/assets/` or regenerating `assetManifest.ts`.

### Tier 3 — Full Cohesive Upgrade & Custom Factions (Ongoing)
Roll out in highest-impact visual order:
1. **Remaining Adventure Map Terrains, Roads & Coasts** (`512×512` flat-lit true toroidal seamless tiles).
2. **High-impact Monster Combat Sprites & Portraits** (`512×512` RGBA for Retina/Fold clarity, standardizing the remaining RGB creature/hero portraits along the way).
3. **Map Objects & Towns** (grouped by category-specific anchors; preserve immutable anchors).
4. **Custom Faction Builder BYOK Generator ([`aiClient.ts`](../src/factionBuilder/aiClient.ts)) — MIGRATED (`59d9ba5`):**
   - Migrated to `v1beta/models/${model}:generateContent` (`gemini-3.1-flash-image-preview` prioritized first) with JPEG-downscaled style-anchor `inlineData` references and batched `#FF00FF` sheet generation + client-side chroma-keying.
5. **Optional WebP delivery pass:** The 14 × `1536×864` RGB town/arena/bg PNGs account for **29.8 MB (42% of the 70 MB total)** — evaluate WebP export only after visual upgrades stabilize.

---

## 3. Token & Credit Guardrails

| Technique | Before | After | Estimated Savings |
|---|---|---|---|
| **Style-anchor `inlineData` payload** | Eagerly loads & base64-encodes all 11 raw PNGs (9.13 MB raw / 12.17 MB b64; ~4.7 MB raw per panorama call) | Lazy-loaded `512px` JPEG q80 cache in `_raw_v6/.ref_cache/` (879.3 KB raw → 106.0 KB sent across 3 `hd_v10` slices) | **-88% measured (-85% to -90%/slice; ~95%+ vs eager-load)** |
| **Idempotent SHA-256 cache** | `existsSync && size > 4096` only (manual `--force` re-bills unchanged or wrong sheets) | Hashes model + `imageSize` + `aspectRatio` + prompt + ref hashes in `.cache.json` | **100% skip on unchanged sheets** |
| **Dry-run & hard budget cap** | No estimator, no call cap | `--dry-run` (0 credits) + `--budget=<N>` hard stop + `usage-log.jsonl` | **Prevents accidental runaway spend** |
| **Batched grid generation** | Custom Faction Builder calls 1 API request per portrait/sprite | `2×2` (for 512px HD) or `4×2` (for 256px/icons) packed sheets | **4×–8× fewer API calls** |
| **Zero-credit QA & staging** | Visual check only after overwriting `public/assets/` | `--out-dir` + `--cells` cherry-picking + `scripts/qa-assets.py` contact sheets | **Prevents wasted full-sheet regens** |

---

## 4. Verification Checklist

```bash
# 1. Zero-credit baseline audit & contact sheet
python3 scripts/qa-assets.py --summary
python3 scripts/qa-assets.py --contact-sheet=objects --out=/tmp/chroniclz-asset-qa

# 2. Dry-run opt-in HD vertical slices (must spend 0 credits)
node scripts/generate-assets-v6.mjs --dry-run --only=hd_v10_terrain_slice,hd_v10_combat_creatures_slice

# 3. Generate 1 approved slice at a time with hard budget cap
node scripts/generate-assets-v6.mjs --only=hd_v10_terrain_slice --image-size=2K --budget=1

# 4. Slice & process into staging (never overwrites live public/assets/)
python3 scripts/process-assets-v6.py --only=hd_v10_terrain_slice --size=512 --blend-ratio=0.22 --out-dir=public/assets/_qa/staging_v10

# 5. QA staged output side-by-side against anchors (wait for user approval before promoting!)
python3 scripts/qa-assets.py --dir=public/assets/_qa/staging_v10 --contact-sheet=all

# 6. After user approves & promotes files: clear ref cache if anchors changed, refresh manifest & verify
rm -rf public/assets/_raw_v6/.ref_cache   # only when an anchor PNG was replaced
python3 scripts/process-assets-v6.py --manifest-only
npm run typecheck && npm test && npm run build
```

> **Note:** Keep `src/renderer/` commits separate from `public/assets/` commits so rendering and art changes can be reviewed or reverted independently.
