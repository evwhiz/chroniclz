---
name: chroniclz-engine-mechanics
description: >-
  Implement or fix headless simulation logic, combat, AI, town building, map/RMG,
  pathfinding, fog of war, spells, artifacts, skills, persistence, or procedural audio
  in Chroniclz (src/core, src/data, src/map, src/engine, src/audio, src/__tests__).
---

# Chroniclz Headless Engine & Mechanics

## Architecture Boundaries

- **Headless core (Node-safe):** `src/core/`, `src/data/`, `src/map/`, and `src/engine/` must stay free of DOM, React, and PixiJS imports so Vitest runs them directly in `environment: 'node'`.
- **Canonical contracts:** Shared types and constants live in `src/core/types.ts` and `src/core/constants.ts`.
- **Static data tables:** Creatures, heroes, secondary skills, spells, artifacts, buildings, and map objects live in `src/data/` (exported via `src/data/index.ts`).
- **Determinism:** Use `SeededRng` (`src/map/rng.ts`, Mulberry32) synced with `GameState.rngState` instead of `Math.random()` for map generation, AI, and combat rolls.
- **Persistence:** `src/engine/storage.ts` supports IndexedDB/localStorage in browsers and automatically falls back to `memorySaves` / `memoryHof` in Node/Vitest.
- **Audio:** `src/audio/` (`AudioEngine`, `MusicComposer`, `SfxSynth`, `InstrumentRack`) synthesizes Web Audio music/SFX with gesture-unlock listeners.

## Key Modules

| Directory | Purpose |
| :--- | :--- |
| `src/core/` | `types.ts`, `constants.ts` |
| `src/data/` | `creatures.ts`, `heroes.ts`, `skills.ts`, `spells.ts`, `artifacts.ts`, `buildings.ts`, `objects.ts` |
| `src/map/` | `rng.ts`, `starterMap.ts`, `rmg.ts`, `mapHelpers.ts`, `pathfinding.ts`, `fogOfWar.ts` |
| `src/engine/` | `gameEngine.ts`, `combatEngine.ts`, `townEngine.ts`, `adventureActions.ts`, `aiEngine.ts`, `storage.ts`, `utils.ts` |
| `src/audio/` | `AudioEngine.ts`, `MusicComposer.ts`, `SfxSynth.ts`, `instruments.ts`, `suites.ts`, `synthUtils.ts`, `types.ts` |

## Verification Workflow

1. Run targeted tests first while iterating:
   `npx vitest run src/__tests__/<suite>.test.ts`
   - Existing suites: `dataAndCore`, `mapAndRmg`, `combatEngine`, `engineSimulation`, `mechanicsSpells`, `mechanicsArtifacts`, `mechanicsSkillsAndAbilities`, `iteration4Features`, `iteration5Features`.
2. Add focused unit tests in `src/__tests__/` matching the nearest domain suite (or `iterationNFeatures.test.ts` for cross-cutting iteration features).
3. Before finishing, verify full suite and strict TS checks (`noUnusedLocals`, `noUnusedParameters`, `strict: true`):
   `npm run typecheck && npm test`
