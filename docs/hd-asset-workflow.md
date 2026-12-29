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

### Tier 0 — Restore Existing HD Assets (0 Credits)
Before spending a single API credit, restore everything we already paid for:
1. **Adventure Map ([`AdventureCanvas.ts`](../src/renderer/AdventureCanvas.ts)):** Re-enable `preloadAdventureAssets()` + `onAssetsUpdated` and switch the 10 static `getAdventure*Texture` sites back to existing HD PNG getters in [`spriteFactory.ts`](../src/renderer/spriteFactory.ts) (terrains, biome edges, roads, bridges, decor, obstacles, towns, mines/objects, creature stacks, mounted heroes/boats). Keep `src/renderer/adventureArt/` only as a fallback for custom factions or unloaded frames.
2. **Keep dynamic procedural effects layered on top:** Water shimmer (`getAdventureWaterShimmerTexture` / `getWaterShimmerTexture`), shorelines (`getAdventureShorelineTexture` / `getShorelineTexture`), fog shroud/explored veil (`getAdventureFogTexture` / `getFogTileTexture`), lighting/vignette, particles, selection rings, waving player flags, and contact shadows.
3. **Kill flat SVG auto-fill in Custom Faction Builder:** Stop `ensureCompleteFactionAssets` (`validator.ts:724`) from stuffing `generateCreatureSpriteSvg` / `generateHeroPortraitSvg` into empty `bundle.assets.*` slots so `spriteFactory.ts` naturally falls back to `visualTemplate` HD portraits/sprites/panoramas/icons. Preserve Iter 12 `isCustomFaction` / `custom_` PNG hooks.

### Tier 1 — Pipeline Setup & Zero-Credit QA (0 Credits)
Harden the toolchain so every future API call is minimal, deterministic, and inspectable before touching `public/assets/`:
- **Single source of truth:** `scripts/asset-sheets.json` drives both `scripts/generate-assets-v6.mjs` and `scripts/process-assets-v6.py`, eliminating ~700 lines of duplicate `SHEETS` config and adding category-specific style anchors (instead of sending `orrin.png` for buildings/creatures).
- **JPEG-cached lazy style anchors:** Only load anchors required by the selected sheet, downscaled to max `512px` JPEG q80 in `public/assets/_raw_v6/.ref_cache/` (measured **-88%**: `879.3 KB raw → 106.0 KB sent` across the 3 `hd_v10` slices, `-85%` to `-90%` per slice; **~95%+** vs legacy eager-loaded `9.13 MB` raw / `12.17 MB` b64).
- **SHA-256 prompt cache:** `public/assets/_raw_v6/.cache.json` hashes model + `imageSize` + `aspectRatio` + prompt + ref hashes so unchanged sheets skip automatically and edited prompts auto-invalidate without `--force`.
- **Dry-run & hard budget gate:** `--dry-run` prints planned sheets, model, cell count, anchor byte sizes, and cache status with 0 credits spent; `--budget=<N>` aborts before exceeding N API calls. Usage metadata logs to `public/assets/_raw_v6/usage-log.jsonl`.
- **Real toroidal terrain crossfade:** `scripts/process-assets-v6.py` now runs pure-Pillow `ImageChops.offset` + smooth cosine blend (`--blend-ratio=0.18`) for `kind: "terrain"` (fixing the previously missing crossfade documented in `docs/art-direction.md`).
- **Staging & cherry-picking:** Use `--out-dir=<stagingDir>`, `--cells=0,2`, and `--size=512` to review and promote individual winners without mutating `public/assets/` or `assetManifest.ts`.
- **Automated zero-credit QA:** `scripts/qa-assets.py` checks resolution/color modes, `#FF00FF` magenta fringes, stray edge grid lines, alpha-bbox bottom anchoring (`y≈0.90`), perceptual-hash duplicate cells, manifest/disk sync, and >1.5 MB size flags, generating dark (`#141824`) / snow (`#e5e6df`) split-background contact sheets next to style anchors.

### Tier 2 — Vertical-Slice Gate (1 Sheet / ≤3 API Calls Total)
Generate **one slice at a time** into a staging directory using `stylePreset: "hd_dark_fantasy"` at `2K` `2×2` (giving true ~512px+ raw cells instead of cramped 1K `4×2` cells):
1. `hd_v10_terrain_slice` — seamless 512px HD terrains (`grass`, `dirt`, `rock`, `cursed`)
2. `hd_v10_map_props_slice` — non-anchor HD map structures/props
3. `hd_v10_combat_creatures_slice` — 512px HD dark-fantasy undead combat sprites (`skeleton`, `zombie`, `wight`, `vampire`)

**Approval gate:** Run `scripts/qa-assets.py --contact-sheet=...` on the staged output, inspect the split dark/snow contact sheet side-by-side against style anchors, and **wait for explicit user approval** before promoting any PNG into `public/assets/` or regenerating `assetManifest.ts`.

### Tier 3 — Full Cohesive Upgrade & Custom Factions (After Slice Approval)
Roll out in highest-impact visual order:
1. **Adventure Map Terrains, Roads & Coasts** (`512×512` true toroidal seamless tiles).
2. **High-impact Undead & Monster Combat Sprites** (`512×512` RGBA for Retina/Fold clarity, standardizing the 8 RGB creature portraits and 16 RGB hero portraits along the way).
3. **Map Objects & Towns** (grouped by category-specific anchors; preserve immutable anchors).
4. **Custom Faction Builder BYOK Generator ([`aiClient.ts`](../src/factionBuilder/aiClient.ts)):**
   - Migrate from outdated `gemini-3.5-flash-lite` / `gemini-3.1-flash-lite-image` and `/v1beta/interactions` to `v1beta/models/${model}:generateContent` with dynamic model discovery matching `scripts/generate-assets-v6.mjs` (`gemini-2.5-flash-image`, `gemini-3.1-flash-image-preview`, etc.).
   - Attach JPEG-downscaled style-anchor `inlineData` references.
   - Replace 1-asset-per-call "HD Portrait" button and text-model inline SVG JSON generation with batched `4×2` / `2×2` `#FF00FF` sheet generation + client-side Canvas chroma-keying and resize, behind an explicit API-call count confirmation.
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
python3 scripts/process-assets-v6.py --only=hd_v10_terrain_slice --size=512 --blend-ratio=0.18 --out-dir=public/assets/_qa/staging_v10

# 5. QA staged output side-by-side against anchors (wait for user approval before promoting!)
python3 scripts/qa-assets.py --dir=public/assets/_qa/staging_v10 --contact-sheet=all

# 6. After user approves & promotes files: refresh manifest & verify
python3 scripts/process-assets-v6.py --manifest-only
npm run typecheck && npm test && npm run build
```

> **Note:** Keep `src/renderer/` commits separate from `public/assets/` commits so rendering and art changes can be reviewed or reverted independently.
