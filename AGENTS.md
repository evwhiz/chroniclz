# Chroniclz Agent Guidelines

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
