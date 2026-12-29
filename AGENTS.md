# Chroniclz Agent Guidelines

## Memory Protocol (read first, every task)

Persistent project memory lives in [`docs/memory.md`](docs/memory.md): architecture map, workflow decisions, CI/strict-mode pitfalls, user preferences, asset rules, and a token-efficiency playbook.

1. **Start:** read `docs/memory.md` before exploring code. Do not re-derive or re-ask anything it already answers (branching, deploy target, model tiers, art-approval gate, commit style).
2. **During:** follow its Token-Efficiency Playbook (`rg` + ranged `view_file`, never `cat` the >1.7k-line files, scope/trim command output, targeted Vitest first, parallel reads, delegate broad exploration/visual QA to subagents). Pass relevant memory sections (and the path `docs/memory.md`) in every subagent/swarm brief, since workers start with no context.
3. **End:** if the task produced a *durable* learning (new pitfall + fix, user correction or preference, changed workflow/command, new asset rule, new iteration number, architectural decision), add 1–3 terse lines to the matching section tagged `[fact]` or `[inferred]` with a commit/PR ref, and add one line to the Session Log. Commit it with the work.
4. **Keep it lean:** hard cap ~200 lines. Merge duplicates, drop stale or one-off items, never store secrets, logs, or long code. If the user corrects you, record it as a rule immediately.
5. If memory conflicts with the code or user instruction, the code/user wins — then fix the memory.

## Model Orchestration

When orchestrating agents for work on `chroniclz`, use the Helium model family:

- **Lead / Coordinator & Complex Tasks:** **Gemini Helium (High)** (`"Gemini Helium (High)"`)
- **Other Agents (Subagents & Swarm Workers):** **Gemini Helium (Medium)** (`"Gemini Helium (Medium)"`)

When delegating via `invoke_subagent` or spawning workers via `swarm`, explicitly set the worker model to `"Gemini Helium (Medium)"` (or `"Gemini Helium (High)"` if the delegated task requires lead-level reasoning).

## Essential Project Skills

Use the lean workspace skills in `.agents/skills/` and ignore unrelated global plugins:

- `chroniclz-engine-mechanics` — headless `core`/`data`/`map`/`engine`/`audio` & Vitest
- `chroniclz-pixi-ui` — PixiJS 8 renderer, React 19 UI, and zero-404 manifest rules
- `chroniclz-asset-pipeline` — additive Gemini v6 generation, `sips`/Python processing, and manifest sync
- `chroniclz-verify-release` — typecheck, test, build, browser smoke check, and release hygiene

For browser inspection/debugging, use `chrome-devtools` MCP (and `browser` subagent).

## Deployment Workflow

- Always base requested changes for `chroniclz` on `origin/dev` (fetch `origin/dev` and check out `dev` if the workspace starts on `main`).
- Whenever requested changes are ready and verified, commit them to `dev` and push to `origin/dev` so GitHub Actions (`Deploy Dev to GitHub Pages`) validates (`npm run typecheck && npm test && npm run build`) and deploys to `https://evwhiz.github.io/chroniclz/dev/`.
- Monitor the `Deploy Dev to GitHub Pages` workflow run (`gh run list` / `gh run watch`) to confirm CI and deployment succeed before reporting completion.
- Never push directly to `main` or create release tags unless explicitly requested by the user.

### Approval Gate (dev → user → prod)

1. Code and test the change, pass the gate, push to `dev`, and confirm the dev deploy is green.
2. **Stop and hand off to the user** with the dev URL, the CI run URL, and a short "what to test" list. The user tests on dev and approves.
3. **Only after explicit user approval:** open a `Release: …` PR `dev → main` (highlights, commit SHAs, CI run IDs), merge it, and watch the prod `Deploy to GitHub Pages` run (`push` to `main`) until green. Report the prod URL `https://evwhiz.github.io/chroniclz/`.
4. Silence, "looks good so far", or unrelated follow-ups are not approval. If the user requests further changes, repeat from step 1 on `dev`.

## Offline Toolchain & Strict-TS Pre-Check

- Follow `docs/memory.md` §6 for read scoping, parallel batching, and targeted tests.
- Check `test -d node_modules` once before running `npm ci`. When `node_modules` is absent and the npm registry is blocked, verify headless tests via `bun test $(ls src/__tests__/*.test.ts | grep -v -E "iteration10HudRedesign|mobileUxAndFixes")` and let GitHub Actions (`deploy-pages-dev.yml`) run `npm ci && npm run typecheck && npm test && npm run build`.
- Before pushing offline edits, audit for unused named imports, unguarded `FACTION_META[`, and `Record<FactionId, ...>` widening (`FactionId`/`CreatureId`/`SpellId`/`BuildingId` are widened for custom factions).
