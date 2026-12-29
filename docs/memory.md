# Chroniclz Working Memory

> Read this file FIRST in any Chroniclz task (≈2 min, saves re-exploring ~80k LOC). Update it at the end of every task per the **Memory Protocol** in `AGENTS.md`. Keep it under **~200 lines**; prune stale items instead of appending forever.
> Source: distilled from git history (58 commits), PRs #1–#11, `AGENTS.md`, `docs/art-direction.md`, `.agents/skills/*`, and scripts. Original chat prompts are not stored in the repo, so user preferences below are **inferred from evidence** (commit/PR refs given). Mark new entries `[fact]` (verified) or `[inferred]`.

## 1. Project Snapshot [fact]
- HoMM III-style, hand-inked HD dark-fantasy turn-based strategy. React 19 + PixiJS 8 + TS (strict) + Vite 6 + Vitest 4. Deps are tiny (`lucide-react`, `pixi.js`, `react`); **zero-new-dependencies** is a pattern (P2P multiplayer in #2 hand-implements PeerJS-protocol WebSocket signaling + WebRTC in `src/net/peerClient.ts`; no `peerjs` package). Don't add npm deps without asking.
- ~82k LOC. Biggest files (read with ranges, never whole): `renderer/spriteFactory.ts` 5.8k, `engine/combatEngine.ts` 3.9k, `ui/TownModal.tsx` 2.8k, `map/mapHelpers.ts` 2.7k, `ui/StartScreen.tsx` 2.6k, `renderer/CombatCanvas.ts` 2.6k, `engine/adventureActions.ts` 2.6k, `renderer/AdventureCanvas.ts` 2.5k, `ui/GameModals.tsx` 2.3k, `map/rmg.ts` 2.0k, `ui/AdventureHud.tsx` 1.9k, `renderer/TownCanvas.ts` 1.9k, `core/types.ts` 1.7k.
- Layers: `core/ data/ map/ engine/ audio/ factionBuilder/` are headless & Node-safe (except guarded storage/canvas calls in `aiClient.ts`). `renderer/` = Pixi. `ui/` + `App.tsx` = React. `net/` = P2P multiplayer (host-authoritative). Rules never go in React/Pixi.
- Determinism: `SeededRng` (Mulberry32), never `Math.random()` in sim/map/AI/combat.
- Tests: 19 suites in `src/__tests__/`, named `iterationNFeatures` for cross-cutting work, else by domain (`mapAndRmg`, `combatEngine`, `mapObjectRules`, ...). Vitest env = node.
- Iteration history: Iter 1–6 (Dec 6–21: data, RMG, art, factions), 7 (multiplayer, hotseat+P2P), 8 (mobile touch UX, scenarios), 9 (map worldbuilding / scenery), 10 (HUD redesign), 11 (diagonal movement fix, 100% procedural Canvas2D adventure map art in `src/renderer/adventureArt/`, biome scenery cohesion), 12 (AI-guided Custom Faction Builder & Showcase Room in `src/factionBuilder/`, `src/data/customFactionRegistry.ts`, `src/ui/FactionBuilderModal.tsx`, portable `.chroniclz-faction.json` bundles). Tags `v0.x.0-alpha`.

## 2. Workflow Rules (verified from AGENTS.md + CI) [fact]
- **Branching:** base on `origin/dev`; push to `dev`; CI `Deploy Dev to GitHub Pages` runs `npm ci → typecheck → test → build → deploy` to https://evwhiz.github.io/chroniclz/dev/. Never push `main`/tag unless asked. Promotion `dev → main` happens ONLY after the user's explicit approval (see Release gate in §4) via PR ("Release: …" PRs #3,#4,#8,#9,#10,#11 — each lists Highlights/Commits/Verification with CI run IDs).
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
| Procedural/code-generated art quality bar | `f68483d`→`f4a9164`, Iter 11 | Iter 11 moved **adventure map art** to 100% procedural Canvas2D (`src/renderer/adventureArt/`), keeping `public/assets/` PNGs & `assetManifest.ts` intact for combat/portraits/icons/modals. Never regress to flat geometric shapes — always match hand-inked style anchors. |
| Widened `FactionId`/`CreatureId`/`SpellId`/`BuildingId` (`Core* \| Custom*`) | Iter 12 | Never index `FACTION_META[f]` directly outside `constants.ts`/`customFactionRegistry.ts` — use `getFactionMeta(f)` & `isCoreFaction(f)`. Use `Record<CoreFactionId, …>` for core-only maps (e.g. `adventureArt/objectsArt.ts`). |
| Offline VM without `node_modules` | Iter 11–12 | Check `test -d node_modules` once (never retry `npm ci` offline); run `bun test $(ls src/__tests__/*.test.ts \| grep -v -E "iteration10HudRedesign\|mobileUxAndFixes")` + Python unused-import/`FACTION_META[`/`Record<FactionId` audit, then let `origin/dev` CI run authoritative `tsc`/`vitest`/`vite build`. |
| Headless Chrome QA crashes / deadlocks | Iter 11 | Run static import & arity check before Chrome; spawn Chrome async (never `execFileSync` inside an HTTP server); filter `dbus/` stderr so JS `CONSOLE` errors surface immediately. |

## 4. User Preferences & Working Style [inferred, evidence-backed]
- **Wants large, cohesive "iteration" drops** (multi-feature commits, e.g. `7a26f40`, `8954827`, `cf43c08`) with tests added in the same change, then a PR summary with highlights + verification. Don't ship half-features.
- **Quality bar = visual cohesion & storybook feel** (organic roads/coasts, no lone obstacles, no clouds/rain haze over towns, tonal depth). Iterate on feel, verify in browser, not only in tests (`38960ec`, `8d00688`, `84979e1`).
- **Mobile-first reality:** plays on Pixel 11 Pro Fold in Chrome (landscape-first, touch, long-press inspect, pinch zoom, Android audio unlock, no pops/crackle). Any UI/audio change must consider touch + perf presets (High/Balanced/Performance).
- **Cost/quota-conscious on art:** batch generation (4-up/8-up sheets) with own `GEMINI_API_KEY`; opt-in `v7_*` slices; 1 sheet → before/after composite → **user approval** before overwriting live art. Additive by default (`v8`/`v9` props added without touching existing).
- **Release gate (user rule, 2026-12-28) [fact]:** code → test → push `dev` → CI green → hand off dev URL for the user's testing → **wait for explicit approval** → only then PR `dev → main` and prod deploy. Never promote on your own. Auto-push to `dev` is fine; watch CI to green and report.
- **Concise, evidence-based reports:** PR bodies cite commit SHAs, CI run IDs, test names, counts (e.g. "0 unreachable objects", "mapObjects: 136").
- **Zero-404 / zero-console-error** is an explicit acceptance criterion for UI/asset work.
- Documentation of decisions lives in repo (`docs/art-direction.md`, skills, PR bodies) — put new durable rules there/here, not just in chat.

## 5. Asset & Art Memory [fact]
- Immutable style anchors: `town_castle.png`, `fountain_of_youth.png`, `hero_castle.png`. 3/4 isometric, warm top-left light, cool slate-violet shadows, 256×256 RGBA anchored at y≈0.90, **no baked text/UI/grass skirts**. Chroma key `#FF00FF`.
- Pipeline: `node scripts/generate-assets-v6.mjs --only=<sheet> [--force]` → `python3 scripts/process-assets-v6.py --only=<sheet>` (Linux uses Pillow fallback) → `--manifest-only`. **Never hand-edit `assetManifest.ts`** (681 lines, regenerated). Resolve art only through `spriteFactory.ts` getters.
- Manifest counts: `mapObjects: 136`. v8 (16 props) + v9 (16 props) done. 136 files in `public/assets/objects`.
- First-pass QA that worked: split dark/snow alpha check, 0 magenta fringe pixels, 0 stray grid lines.
- Known flaky generation modes: duplicate sprites in a grid cell (regen the sheet once), stray raw grid line on margin (trim), fake lettering on shrines/obelisks, grass skirts on artifacts.

## 6. Token-Efficiency Playbook (do this by default)
1. **Read order:** `docs/memory.md` → `AGENTS.md` → only the relevant `.agents/skills/<x>/SKILL.md` → targeted code. Skip `README.md` unless touching deploy/Pages/Drive CI.
2. **Never `cat` big files.** Use `rg -n "symbol" src/` then `view_file` with line ranges. The 13 files listed in §1 are all >1.7k lines (plus `adventureArt/*.ts` now ~6.6k LOC total).
3. **Tool outputs get truncated** around ~50 lines when many commands are chained: pipe long output to a file under the artifact `scratch/` dir, or use `| head -n`, `--jq`, `--stat`, `wc -l`. Re-running is costlier than scoping once.
4. **Run targeted tests while iterating** (`npx vitest run src/__tests__/<suite>.test.ts`); run the full gate once before push.
5. **Parallelize independent reads/commands** in one tool block; delegate broad exploration or visual QA to subagents (`research`, `browser`) so main context stays small.
6. **Batch API/asset calls**; never 1-sprite-per-call.
7. **Prototype 1 slice before bulk procedural code:** validate shared painterly helpers on 1 small style-anchor slice first; keep art modules compact & data-driven instead of multi-pass full-file rewrites (avoids quadratic context growth & compaction/quota burn).
8. **Check `src/core/types.ts` once & batch edits:** avoid sequential single-hunk turns on the same file or guessing fixture field names (`players[0].heroIds[0]`, `RoadType: 'cobblestone'`, `NewGameConfig.rmgArchetype`, `AdventureObjectData.resourceType`/`portalChannel`, `visitedByHeroIds`).
9. **Don't re-ask answered questions:** branch = dev, deploy = push dev, model tiers, art approval gate are already decided. Ask only on genuinely new product decisions.
10. **End-of-task:** update this file (only durable learnings), commit with the work.

## 7. Open Items / Watchlist
- `origin/dev` and `main` diverge only by merge commits; no unreleased content as of `e7c5584`.
- CI also writes a bounded summary to Google Drive (`chroniclz_cicd_run_summary.json`, ≤20 runs, ≤32 KB) via `scripts/update-drive-ci-log.mjs`; Drive secrets must exist in repo settings. Don't expand it.
- `generate-assets.mjs` / `process-assets.py` are legacy (v1–v5); use the `-v6` scripts.
- No ESLint/Prettier configured; style = match surrounding code.

## 8. Session Log (newest first, ≤1 line each, prune past ~15)
- 2026-12-28: Iter 12 — added AI-guided Custom Faction Builder, Showcase Room, portable bundles, BYOK token/offline synth, widened IDs & `adventureArt` safety; recorded Bun offline & strict-TS audits.
- 2026-12-28: Iter 11 — fixed diagonal movement/portals, added 100% procedural Canvas2D adventure art & scenery cohesion; recorded token-efficiency & offline/Chrome QA rules.
- 2026-12-28: User set explicit release gate: dev for testing/approval, then main/prod (AGENTS.md Approval Gate).
- 2026-12-28: Created memory system (`docs/memory.md` + AGENTS.md Memory Protocol). Surveyed repo; no code changes.
