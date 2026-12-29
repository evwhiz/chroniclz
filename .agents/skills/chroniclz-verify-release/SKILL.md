---
name: chroniclz-verify-release
description: >-
  Run final verification, offline Bun/strict-TS audits, CI annotation checks,
  browser smoke checks, console/404 audits, and release prep for Chroniclz
  iterations (typecheck, Vitest, Vite production build, dev → user → prod gate).
---

# Chroniclz Verify & Release

## Standard Gate

Run before declaring an iteration or feature complete:

```bash
npm run typecheck && npm test && npm run build
```

All three must exit 0. `npm run build` already runs `tsc --noEmit && vite build`, but running `npm test` explicitly verifies all 20 Vitest suites in `src/__tests__/`.

### Offline Sandbox Fallback (no `node_modules`)

Check `test -d node_modules` once before running `npm ci`. If `node_modules` is absent and registry access is blocked:

1. Run the 18 non-JSX headless test suites via Bun (excluding both JSX-only UI suites):
   ```bash
   bun test $(ls src/__tests__/*.test.ts | grep -v -E "iteration10HudRedesign|mobileUxAndFixes")
   ```
2. Audit changed files for strict-TS pitfalls (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`):
   - Unused named imports or unused local variables/parameters
   - Unguarded `FACTION_META[` outside `constants.ts`/`customFactionRegistry.ts`
   - `Record<FactionId, ...>` widening (use `Record<CoreFactionId, ...>` for core-only maps)
   - Test creature fixtures typed as `string` instead of `CreatureId`
3. Push verified changes to `origin/dev` and let GitHub Actions (`deploy-pages-dev.yml`) run authoritative `npm ci && npm run typecheck && npm test && npm run build`.

### Inspecting CI Failures in Sandboxed VMs

Monitor runs via `gh run list -R evwhiz/chroniclz --branch dev --limit 3` and `gh run watch <run_id> -R evwhiz/chroniclz --exit-status`. If `gh run view <id> --log-failed` cannot reach `results-receiver.actions.githubusercontent.com`, fetch exact TypeScript/build annotations directly:

```bash
gh api "repos/evwhiz/chroniclz/check-runs/<job_id>/annotations?per_page=100" \
  --jq '.[] | "\(.path):\(.start_line) [\(.annotation_level)] \(.message)"'
```

## Browser Smoke Check (UI / Renderer / Asset Changes)

When edits touch `src/renderer/`, `src/ui/`, `src/App.tsx`, or `public/assets/`:

1. Start `npm run dev` (or `npm run preview` to test the production bundle).
2. Delegate interactive visual checks to the `browser` subagent (or use `chrome-devtools` MCP for console/network/perf inspection).
3. Verify:
   - Start screen renders cleanly with zero console errors and zero 404 asset requests.
   - Core flows changed in this iteration work (adventure map grounding/cohesion, town modal, hero modal/trade, combat overlay, faction builder showcase, tooltips/hotkeys).
   - No unintended layout overflow, broken sprite transparency, or floating shadows/cutout seams across zoom levels (`0.5×–2.0×`) and Pixel 11 Pro Fold posture transitions.

## Release Hygiene & Approval Gate (`dev → user → prod`)

- Review `git status` and `git diff --stat` to ensure no stray temp files, `.env`, or unintended asset overwrites are included. Keep `src/renderer/` commits separate from `public/assets/` commits.
- Match commit style (`feat(scope): …`, `fix(scope): …`, `test(scope): …`, `art(vN): …`, `docs: …`, `chore(assets): …`) and tags (`v0.x.0-alpha`).
- **Step 1 (dev):** Base work on `origin/dev`, push verified commits to `dev`, and watch `Deploy Dev to GitHub Pages` until green at `https://evwhiz.github.io/chroniclz/dev/`.
- **Step 2 (user review):** Stop and hand off the dev URL, CI run link, commit SHAs, and a concise "what to test" list. Do **not** push to `main` or open a release PR without explicit user approval.
- **Step 3 (prod, after explicit approval only):** Open a `Release: …` PR `dev → main` (highlights, commit SHAs, dev CI run IDs), merge with `--merge` (preserving `dev`), and watch `Deploy to GitHub Pages` (`main`) until green at `https://evwhiz.github.io/chroniclz/`.
- **Post-release sync:** Before starting the next task, fast-forward `dev` onto the merge commit:
  `git fetch origin +refs/heads/main:refs/remotes/origin/main +refs/heads/dev:refs/remotes/origin/dev && git merge --ff-only origin/main`
- Before the final commit, apply the Memory Protocol in `AGENTS.md`: record any durable learning in `docs/memory.md` (terse, tagged, ≤200 lines total).
