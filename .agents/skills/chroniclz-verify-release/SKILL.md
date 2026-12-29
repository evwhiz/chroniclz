---
name: chroniclz-verify-release
description: >-
  Run final verification, browser smoke checks, console/404 audits, and release prep
  for Chroniclz iterations (typecheck, Vitest, Vite production build, git diff/tag checks).
---

# Chroniclz Verify & Release

## Standard Gate

Run before declaring an iteration or feature complete:

```bash
npm run typecheck && npm test && npm run build
```

All three must exit 0. `npm run build` already runs `tsc --noEmit && vite build`, but running `npm test` explicitly verifies all Vitest suites in `src/__tests__/`.

If `node_modules` is absent (`test -d node_modules`) and registry access is blocked offline, do not retry `npm ci`. Run headless verification via `bun test` (excluding JSX-only UI suites such as `iteration10HudRedesign.test.ts`), audit strict TS rules (`noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`), and confirm full `typecheck`, `test`, and `build` in GitHub Actions (`deploy-pages-dev.yml`).

## Browser Smoke Check (UI / Renderer / Asset Changes)

When edits touch `src/renderer/`, `src/ui/`, `src/App.tsx`, or `public/assets/`:

1. Start `npm run dev` (or `npm run preview` to test the production bundle).
2. Delegate interactive visual checks to the `browser` subagent (or use `chrome-devtools` MCP for console/network/perf inspection).
3. Verify:
   - Start screen renders cleanly with zero console errors and zero 404 asset requests.
   - Core flows changed in this iteration work (adventure map, town modal, hero modal/trade, combat overlay, tooltips/hotkeys).
   - No unintended layout overflow or broken sprite transparency.

## Release Hygiene

- Review `git status` and `git diff --stat` to ensure no stray temp files, `.env`, or unintended asset overwrites are included.
- Match existing tag/commit style: `feat: Iteration N — <concise feature summary>` (`v0.x.0-alpha`).
- Deploy verified requested changes to `dev` (`git push origin dev`, triggering `Deploy Dev to GitHub Pages` at `https://evwhiz.github.io/chroniclz/dev/`) and confirm the GitHub Actions run passes.
- Never push directly to `main` or create release tags unless explicitly requested by the user.
- Before the final commit, apply the Memory Protocol in `AGENTS.md`: record any durable learning in `docs/memory.md` (terse, tagged, ≤200 lines total).
