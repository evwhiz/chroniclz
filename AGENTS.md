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
