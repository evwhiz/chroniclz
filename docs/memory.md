# Chroniclz Working Memory

> Read this file FIRST in any Chroniclz task (≈2 min, saves re-exploring ~80k LOC). Update it at the end of every task per the **Memory Protocol** in `AGENTS.md`. Keep it under **~200 lines**; prune stale items instead of appending forever.
> Source: distilled from git history (58+ commits), PRs #1–#13, `AGENTS.md`, `docs/art-direction.md`, `docs/hd-asset-workflow.md`, `.agents/skills/*`, and scripts. Mark new entries `[fact]` (verified) or `[inferred]`.

## 1. Project Snapshot [fact]
- HoMM III-style, HD dark-fantasy painterly turn-based strategy. React 19 + PixiJS 8 + TS (strict) + Vite 6 + Vitest 4. Deps are tiny (`lucide-react`, `pixi.js`, `react`); **zero-new-dependencies** is a pattern (P2P multiplayer in #2 hand-implements PeerJS-protocol WebSocket signaling + WebRTC in `src/net/peerClient.ts`). Don't add npm deps without asking.
- ~82k LOC. Biggest files (read with ranges, never whole): `renderer/spriteFactory.ts` 5.8k, `engine/combatEngine.ts` 3.9k, `ui/TownModal.tsx` 2.8k, `map/mapHelpers.ts` 2.7k, `ui/StartScreen.tsx` 2.6k, `renderer/CombatCanvas.ts` 2.6k, `engine/adventureActions.ts` 2.6k, `renderer/AdventureCanvas.ts` 2.5k, `ui/GameModals.tsx` 2.3k, `map/rmg.ts` 2.0k, `ui/AdventureHud.tsx` 1.9k, `renderer/TownCanvas.ts` 1.9k, `core/types.ts` 1.7k.
- Layers: `core/ data/ map/ engine/ audio/ factionBuilder/` are headless & Node-safe (except guarded storage/canvas calls in `aiClient.ts`). `renderer/` = Pixi. `ui/` + `App.tsx` = React. `net/` = P2P multiplayer (host-authoritative). Rules never go in React/Pixi.
- Determinism: `SeededRng` (Mulberry32), never `Math.random()` in sim/map/AI/combat.
- Tests: 20 suites in `src/__tests__/`, named `iterationNFeatures` for cross-cutting work, else by domain (`mapAndRmg`, `combatEngine`, `mapObjectRules`, ...). Vitest env = node.
- Iteration history: Iter 1–6 (Dec 6–21: data, RMG, art, factions), 7 (multiplayer, hotseat+P2P), 8 (mobile touch UX, scenarios), 9 (map worldbuilding / scenery), 10 (HUD redesign), 11 (diagonal movement fix, procedural Canvas2D adventure map art in `src/renderer/adventureArt/` — kept as fallbacks while static layers restored HD PNGs), 12 (AI-guided Custom Faction Builder & Showcase Room in `src/factionBuilder/`, `src/data/customFactionRegistry.ts`, `src/ui/FactionBuilderModal.tsx`, portable `.chroniclz-faction.json` bundles), 13 (runtime terrain-element cohesion on top of HD PNGs: real-texture `mountain_bed`/`forest_bed`/`site_pad`/`seam_wrap` grounding layers, biome tints, soft SE shadows). Tags `v0.x.0-alpha`.

## 2. Workflow Rules (verified from AGENTS.md + CI) [fact]
- **Branching:** base on `origin/dev`; push to `dev`; CI `Deploy Dev to GitHub Pages` runs `npm ci → typecheck → test → build → deploy` to https://evwhiz.github.io/chroniclz/dev/. Never push `main`/tag unless asked. Promotion `dev → main` happens ONLY after the user's explicit approval (see Release gate in §4) via PR ("Release: …" PRs #3,#4,#8,#9,#10,#11,#12 — each lists Highlights/Commits/Verification with CI run IDs).
- **Gotcha:** a fresh clone has only `origin/main` locally. `git fetch origin +refs/heads/dev:refs/remotes/origin/dev && git checkout -b dev origin/dev`. After a release merge, `main` is ahead of `dev` by a merge commit → `git merge --ff-only origin/main` before work.
- **Gate:** `npm run typecheck && npm test && npm run build`. Prod build = `tsc --noEmit && vite build`.
- **Monitor CI** with `gh run list --branch dev -L 3` / `gh run watch <id> --exit-status`; report the run ID & URL when done.
- **Commit style:** `feat(scope): …`, `fix(scope): …`, `test(scope): …`, `art: …`, `ci: …`, `chore(assets): …`; scopes seen: `map`, `renderer`, `ui`, `multiplayer`, `types`, `art`, `assets`. Keep `src/renderer/` commits separate from `public/assets/` commits.
- **Model routing:** lead = Gemini Helium (High); subagents/swarm workers = Helium (Medium) (set explicitly).

## 3. Strict-Mode & CI Pitfalls (each cost a fix commit) [fact]
| Pitfall | Evidence | Do this |
|---|---|---|
| Test fixture type drift fails `tsc` in CI (`noUnusedLocals/Parameters`, `strict`) | `d81a09e`, `848b641`, `4dfef06`, `2d87a42` | Run `npm run typecheck` (not just vitest) before every push; tests are type-checked. |
| Union literal / enum misses (`MusicMood`, `GrailLocation.found`, landmark types) | `848b641`, `2d87a42`, `4fe3380` | When extending a union, grep all `switch`/`Record<Union,…>` users and tests. `ALL_MUSIC_MOODS` count is asserted (now 15). |
| Vitest 5s default timeout flakes on multi-map tests in CI | `4c32f06`, `634fc3a` | Any test that generates many maps/scenarios gets an explicit timeout (15–30s+). 65-map scenario matrix & 8-seed RMG already do. |
| Hidden state in manual `stepHero` tests | `b097ae4` | Clear `garrisonedTownId` etc. before manual stepping in fixtures. |
| Building prerequisite in tests (tavern prebuilt, need `town_hall`) | `fb4264d` | Check prebuilt buildings before assuming. |
| Asset filename ≠ artwork after generation | `a318480`, #2 (dwelling/hero sprite shifts) | View the PNG after processing; verify names vs content; fix by swapping files, then `--manifest-only`. |
| Iter 11 procedural art & Iter 12 cartoon SVG regressions | `68249b7`, `681b650` | **Tier 0 restored:** `AdventureCanvas.ts` restored to 586 on-disk HD PNGs (dynamic water shimmer/shoreline/fog/flags/shadows/fort overlay kept). Custom Faction Builder stopped cartoon SVG auto-fill (`CustomFactionAssets` optional; inherits `visualTemplate` HD PNGs via `spriteFactory.ts`). |
| Outdated Gemini client in `src/factionBuilder/aiClient.ts` | Iter 12 audit | **Migrated:** switched from `/v1beta/interactions` to `v1beta/models/{model}:generateContent` + JPEG anchors + batched `#FF00FF` sheets (`gemini-3.1-flash-image-preview` preferred first in `generate-assets-v6.mjs` & `factionBuilder/types.ts`). |
| Terrain seam `+` artifact / missing toroidal crossfade | Tier 2 v10 QA | **Rule:** never use chiaroscuro prompts on tiling terrain sheets (creates dark `+` seam after toroidal shift). Use uniform flat ambient daylight + `process-assets-v6.py` 6% inset + `flatten_terrain_illumination` + `toroidal_seamless_tile(0.22)`. |
| Widened `FactionId`/`CreatureId`/`SpellId`/`BuildingId` (`Core* \| Custom*`) | Iter 12 | Never index `FACTION_META[f]` directly outside `constants.ts`/`customFactionRegistry.ts` — use `getFactionMeta(f)` & `isCoreFaction(f)`. Use `Record<CoreFactionId, …>` for core-only maps. |
| Offline VM without `node_modules` | Iter 11–13 | Check `test -d node_modules` once (never retry `npm ci` offline); run `bun test $(ls src/__tests__/*.test.ts \| grep -v -E "iteration10HudRedesign\|mobileUxAndFixes")` + Python unused-import/`FACTION_META[`/`Record<FactionId` audit (type creature test fixtures as `CreatureId`), then let `origin/dev` CI run authoritative `tsc`/`vitest`/`vite build`. If `gh run view --log-failed` fails in sandbox, fetch annotations via `gh api "repos/evwhiz/chroniclz/check-runs/<job_id>/annotations?per_page=100"`. |
| Headless Chrome QA crashes / deadlocks | Iter 11 | Run static import & arity check before Chrome; spawn Chrome async (never `execFileSync` inside an HTTP server); filter `dbus/` stderr so JS `CONSOLE` errors surface immediately. |

## 4. User Preferences & Working Style [inferred, evidence-backed]
- **Wants large, cohesive "iteration" drops** (multi-feature commits, e.g. `7a26f40`, `8954827`, `cf43c08`) with tests added in the same change, then a PR summary with highlights + verification. Don't ship half-features.
- **Quality bar = HD dark-fantasy painterly cohesion** (modern 3D-feel chiaroscuro matching `mephala.png`/`coronius.png`/`orrin.png`, organic roads/coasts, no lone obstacles, no clouds/rain haze over towns, zero cartoon SVGs). Iterate on feel, verify in browser (`38960ec`, `8d00688`, `84979e1`).
- **Mobile-first reality:** plays on Pixel 11 Pro Fold in Chrome (landscape-first, touch, long-press inspect, pinch zoom, Android audio unlock, no pops/crackle). Any UI/audio change must consider touch + perf presets (High/Balanced/Performance).
- **Cost/quota-conscious on art:** follow `docs/hd-asset-workflow.md` (Tier 0 restore 586 PNGs → Tier 1 zero-credit QA/cache → Tier 2 single `2K` `2×2` staged slice → **user approval** before promoting to `public/assets/`).
- **Release gate (user rule, 2026-12-28) [fact]:** code → test → push `dev` → CI green → hand off dev URL for the user's testing → **wait for explicit approval** → only then PR `dev → main` and prod deploy. Never promote on your own. Auto-push to `dev` is fine; watch CI to green and report.
- **Concise, evidence-based reports:** PR bodies cite commit SHAs, CI run IDs, test names, counts (e.g. "0 unreachable objects", "586 PNGs, 0 missing").
- **Zero-404 / zero-console-error** is an explicit acceptance criterion for UI/asset work.
- Documentation of decisions lives in repo (`docs/hd-asset-workflow.md`, `docs/art-direction.md`, skills, PR bodies) — put new durable rules there/here, not just in chat.

## 5. Asset & Art Memory [fact]
- **Master playbook:** `docs/hd-asset-workflow.md`. Status & anchors: `docs/art-direction.md`.
- **Immutable anchors:** `town_castle.png`, `fountain_of_youth.png`, `garrison.png`, `tavern.png`, `hero_castle.png`, `hero_necropolis.png`, `orrin.png`, `mephala.png`, `coronius.png`. Use **category-specific** anchors in `scripts/asset-sheets.json` (not `orrin.png` for everything). 3/4 isometric, warm top-left light, cool slate-violet shadows, anchored `y≈0.90`, chroma key `#FF00FF`, **no baked text/UI/grass skirts**.
- **On-disk inventory (70 MB):** **586 PNGs**, `0` missing in `assetManifest.ts` (`132` path strings checked). `14` × `1536×864` RGB town/arena/bg PNGs = `29.8 MB` (42% of total; future WebP candidate). Mixed modes: `8` RGB undead in `creatures/`, `16` RGB in `portraits/`.
- **Upgraded pipeline (credit-first):** single source of truth `scripts/asset-sheets.json`; lazy JPEG q80 `512px` anchor cache (`public/assets/_raw_v6/.ref_cache/`, `-85%` to `-90%` ref bytes per slice vs raw, `~95%+` vs legacy `9.13 MB` eager load); SHA-256 prompt/ref/model cache (`.cache.json`); `--dry-run`, `--budget=<N>`, `--image-size=1K|2K|4K`, `--out-dir=<staging>`, `--cells=0,2`, `--size=512`, `--blend-ratio=0.22`; zero-credit QA + dark/snow contact sheets via `scripts/qa-assets.py`.
- **Native 2K model [fact]:** `gemini-3.1-flash-image-preview` returns native `2048×2048` (`1024×1024`/cell in `2×2`, ~3.5k–3.7k tokens/sheet), whereas `gemini-2.5-flash-image` returns `1024×1024`. Now preferred first in `generate-assets-v6.mjs` and `factionBuilder/types.ts`.
- **Terrain flat-lighting rule [fact]:** Never use chiaroscuro prompts on tiling terrain sheets (creates dark `+` seam after toroidal shift); use uniform flat ambient daylight + `process-assets-v6.py` 6% inset + `flatten_terrain_illumination` + `toroidal_seamless_tile(0.22)`.
- **Never hand-edit `assetManifest.ts`** (681 lines, regenerated via `--manifest-only`). Resolve art only through `spriteFactory.ts` getters. Preserve Iter 12 `isCustomFaction` / `custom_` PNG hooks when restoring HD adventure map art.
- **Runtime terrain-element cohesion [fact]:** Chroma-keyed HD PNG cutouts intentionally omit baked grass skirts; ground them at runtime via `groundBlendLayer` (`mountain_bed`, `forest_bed`, `ruins`), `objectGroundLayer` (`site_pad` below `roadLayer`), and foreground `seam_wrap` fringes (`zIndex + 0.5`, U-shaped flank wrap on buildings so doorways stay crisp), all composited from loaded HD terrain/road PNGs + soft SE directional shadows + subtle biome ambient tints. Never rely on centered dark oval drop shadows under mountains or buildings, and never destroy fallback bed/pad/wrap textures mid-frame.
- **Opt-in `hd_v10` slices (PROMOTED):** all 12 native-2K `512×512` assets from `hd_v10_terrain_slice`, `hd_v10_map_props_slice`, and `hd_v10_combat_creatures_slice` (`defaultEnabled: false`, `stylePreset: "hd_dark_fantasy"`) are user-approved & promoted to live `public/assets/` (`skeleton.png`, `grass.png`, `dirt.png` are now upgraded 512px anchors; `_raw_v6/.ref_cache/` cleared).
- **Known flaky generation modes:** duplicate sprites in a grid cell (regen/cherry-pick), stray raw grid line on margin (trim), fake lettering on shrines/obelisks, grass skirts on artifacts.

## 6. Token-Efficiency Playbook (do this by default)
1. **Read order:** `docs/memory.md` → `AGENTS.md` → only the relevant `.agents/skills/<x>/SKILL.md` → targeted code. Skip `README.md` unless touching deploy/Pages/Drive CI.
2. **Never `cat` big files.** Use `rg -n "symbol" src/` then `view_file` with line ranges. The 13 files listed in §1 are all >1.7k lines (plus `adventureArt/*.ts` ~6.7k LOC total).
3. **Tool outputs get truncated** around ~50 lines when many commands are chained: pipe long output to a file under the artifact `scratch/` dir, or use `| head -n`, `--jq`, `--stat`, `wc -l`. Re-running is costlier than scoping once.
4. **Run targeted tests while iterating** (`npx vitest run src/__tests__/<suite>.test.ts`); run the full gate once before push.
5. **Parallelize independent reads/commands** in one tool block; delegate broad exploration or visual QA to subagents (`research`, `browser`) so main context stays small.
6. **Batch API/asset calls**; always `--dry-run` first; never 1-sprite-per-call.
7. **Prototype 1 slice before bulk work:** stage 1 `2K` `2×2` sheet, run `scripts/qa-assets.py`, get user approval before promoting.
8. **Check `src/core/types.ts` once & batch edits:** avoid sequential single-hunk turns on the same file or guessing fixture field names.
9. **Don't re-ask answered questions:** branch = dev, deploy = push dev, model tiers, art approval gate are already decided. Ask only on genuinely new product decisions.
10. **End-of-task:** update this file (only durable learnings), commit with the work.

## 7. Open Items / Watchlist
- `origin/main` is at `3325a89` (PR #13: HD restoration + promoted `hd_v10` assets + Iter 13 terrain cohesion); `dev` fast-forwarded to `3325a89`.
- **Audio asset pipeline (`docs/audio-asset-workflow.md`) [fact]:** 0 audio files in `public/assets/`; `src/audio/` has 6,147 LOC synth (15 `MusicMood`s, 30 `SfxName`s). Next step: Tier 0 lazy hybrid fallback in `AudioEngine.ts` + Tier 1 `scripts/audio-manifest.json`/`generate-audio.mjs` + Tier 2 3-track `lyria-3-clip-preview` vertical slice (`menu`, `town_castle`, `combat_castle`, `--budget=3`). No Gemini SFX endpoint exists — keep `SfxSynth.ts`; `ffmpeg`/`numpy` not preinstalled.
- CI also writes a bounded summary to Google Drive (`chroniclz_cicd_run_summary.json`, ≤20 runs, ≤32 KB) via `scripts/update-drive-ci-log.mjs`. Don't expand it.
- `generate-assets.mjs` / `process-assets.py` are legacy (v1–v5); use the `-v6` scripts + `scripts/asset-sheets.json`.
- No ESLint/Prettier configured; style = match surrounding code.

## 8. Session Log (newest first, ≤1 line each, prune past ~15)
- 2026-12-30: Added `docs/audio-asset-workflow.md`, linked in `AGENTS.md` & `docs/memory.md` — 4-tier credit-first Lyria 3.5/3-clip audio strategy (lazy fallback + 3-track slice, keep `SfxSynth.ts`).
- 2026-12-29: Added Rampart Ranger hero **Ryland** (HoMM3 spec: Leadership/Diplomacy, Dendroids specialty, 16 Centaur / 6 Dwarf / 3 Wood Elf), HD `256×256` portrait `ryland.png` (41 hero portraits / 587 PNGs), manifest sync & unit test updates.
- 2026-12-29: Docs & skills sync — updated `README.md`, `AGENTS.md`, `docs/art-direction.md`, `docs/hd-asset-workflow.md`, and all 4 `.agents/skills/chroniclz-*/SKILL.md` files post-PR #13 (`3325a89`); replaced stale "100% procedural" skill guidance.
- 2026-12-29: PR #13 merged to `main` (`3325a89`, prod run `52617838184` GREEN) — shipped HD restoration, 12 `hd_v10` 512px assets & Iter 13 terrain cohesion.
- 2026-12-29: Iter 13 — layered real-terrain `mountain_bed`/`forest_bed`/`site_pad`/`seam_wrap` cohesion, biome tints & soft SE shadows onto restored HD PNG adventure map (`terrainArt.ts`, `spriteFactory.ts`, `AdventureCanvas.ts`) + custom-faction dwelling key fallback + tests.
- 2026-12-29: HD v10 promotion — user-approved & promoted all 12 native-2K `512×512` assets (`sprites/creatures`, `objects`, `terrain`) into live `public/assets/`; cleared `_raw_v6/.ref_cache/`.
- 2026-12-29: Tier 0–2 HD graphics reset — restored 586 HD PNGs in `AdventureCanvas.ts`, killed cartoon SVG auto-fill + migrated `aiClient.ts` to `:generateContent`/batched sheets, deployed GREEN on `dev` (run `52567060589`, commits `dd84fd3`, `59d9ba5`, `1cf020c`).
- 2026-12-29: HD asset reset & workflow docs — added `docs/hd-asset-workflow.md`, updated `docs/art-direction.md` (fixed toroidal claim, `hd_v10` opt-in queue), synced `SKILL.md` with new CLI flags/`qa-assets.py`/`asset-sheets.json`; recorded 586-PNG baseline, Iter 11/12 regressions & `aiClient.ts` findings.
- 2026-12-28: Iter 12 — added AI-guided Custom Faction Builder, Showcase Room, portable bundles, BYOK token/offline synth, widened IDs & `adventureArt` safety; recorded Bun offline & strict-TS audits.
- 2026-12-28: Iter 11 — fixed diagonal movement/portals, added procedural Canvas2D adventure art & scenery cohesion; recorded token-efficiency & offline/Chrome QA rules.
- 2026-12-28: User set explicit release gate: dev for testing/approval, then main/prod (AGENTS.md Approval Gate).
- 2026-12-28: Created memory system (`docs/memory.md` + AGENTS.md Memory Protocol). Surveyed repo; no code changes.
