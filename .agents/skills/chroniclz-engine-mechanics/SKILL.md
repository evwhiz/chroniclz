---
name: chroniclz-engine-mechanics
description: >-
  Implement or fix headless simulation logic, combat, AI, town building, map/RMG,
  pathfinding, fog of war, spells, artifacts, skills, persistence, custom factions,
  multiplayer protocol, or procedural audio in Chroniclz (src/core, src/data, src/map,
  src/engine, src/audio, src/factionBuilder, src/net, src/__tests__).
---

# Chroniclz Headless Engine & Mechanics

## Architecture Boundaries

- **Headless core (Node-safe):** `src/core/`, `src/data/`, `src/map/`, `src/engine/`, `src/factionBuilder/`, and `src/net/` must stay free of React and PixiJS imports so Vitest runs them directly in `environment: 'node'` (guard optional browser storage/canvas calls in `src/factionBuilder/aiClient.ts` and `src/engine/storage.ts`).
- **Canonical contracts:** Shared types and constants live in `src/core/types.ts`, `src/core/constants.ts`, and `src/core/customFaction.ts`.
- **Static data tables:** Creatures, heroes, secondary skills, spells, artifacts, buildings, and map objects live in `src/data/` (exported via `src/data/index.ts`), with runtime custom factions registered in `src/data/customFactionRegistry.ts`.
- **Determinism:** Use `SeededRng` (`src/map/rng.ts`, Mulberry32) synced with `GameState.rngState` instead of `Math.random()` for map generation, AI, and combat rolls.
- **Persistence:** `src/engine/storage.ts` supports IndexedDB/localStorage in browsers and automatically falls back to `memorySaves` / `memoryHof` in Node/Vitest.
- **Audio:** `src/audio/` (`AudioEngine`, `MusicComposer`, `SfxSynth`, `InstrumentRack`) synthesizes Web Audio music/SFX with resilient Android/mobile gesture-unlock listeners.
- **Custom Faction Builder:** `src/factionBuilder/aiClient.ts` uses `v1beta/models/{model}:generateContent` (`gemini-3.1-flash-image-preview` prioritized first) with JPEG-downscaled style anchors and batched `#FF00FF` sheets; `offlineSynthesizer.ts` provides deterministic zero-key fallback synthesis.
- **Multiplayer:** `src/net/` implements host-authoritative WebRTC P2P multiplayer (`peerClient.ts`, `onlineSession.ts`, `protocol.ts`) with zero extra npm dependencies.

## Widened Custom-Faction Type Rules

- `FactionId`, `CreatureId`, `SpellId`, and `BuildingId` are widened unions (`Core* | Custom*`) to support custom factions.
- **Never index `FACTION_META[f]` directly** outside `src/core/constants.ts` or `src/data/customFactionRegistry.ts` — use `getFactionMeta(f)`, `isCoreFaction(f)`, and `isCustomFaction(f)`.
- Use `Record<CoreFactionId, ...>` (never `Record<FactionId, ...>`) for fixed core-only lookup maps.
- In test fixtures, type creature IDs as `CreatureId` (not bare `string`) so strict `tsc --noEmit` passes on `AdventureObjectData.creatureId`.
- When adding a new union literal (e.g., `MusicMood`, landmark types), grep all `switch`/`Record<Union, ...>` consumers and update asserted counts.

## Key Modules

| Directory | Purpose |
| :--- | :--- |
| `src/core/` | `types.ts`, `constants.ts`, `customFaction.ts` |
| `src/data/` | `creatures.ts`, `heroes.ts`, `skills.ts`, `spells.ts`, `artifacts.ts`, `buildings.ts`, `objects.ts`, `customFactionRegistry.ts` |
| `src/map/` | `rng.ts`, `starterMap.ts`, `rmg.ts`, `mapHelpers.ts`, `pathfinding.ts`, `fogOfWar.ts` |
| `src/engine/` | `gameEngine.ts`, `combatEngine.ts`, `townEngine.ts`, `adventureActions.ts`, `aiEngine.ts`, `storage.ts`, `utils.ts` |
| `src/audio/` | `AudioEngine.ts`, `MusicComposer.ts`, `SfxSynth.ts`, `instruments.ts`, `suites.ts`, `synthUtils.ts`, `types.ts` |
| `src/factionBuilder/` | `aiClient.ts`, `offlineSynthesizer.ts`, `proceduralArt.ts`, `prompts.ts`, `types.ts`, `validator.ts` |
| `src/net/` | `peerClient.ts`, `onlineSession.ts`, `protocol.ts` |

## Verification Workflow

1. Run targeted tests first while iterating:
   `npx vitest run src/__tests__/<suite>.test.ts`
   - **All 20 suites:** `dataAndCore`, `mapAndRmg`, `mapObjectRules`, `combatEngine`, `engineSimulation`, `mechanicsSpells`, `mechanicsArtifacts`, `mechanicsSkillsAndAbilities`, `audioSuites`, `audioAndroidUnlock`, `iteration4Features`, `iteration5Features`, `iteration7Multiplayer`, `iteration8Features`, `iteration9MapWorldbuilding`, `iteration10HudRedesign` (JSX), `iteration11MovementAndArt`, `iteration11FactionBuilder`, `iteration13TerrainCohesion`, `mobileUxAndFixes` (JSX).
2. Add focused unit tests in `src/__tests__/` matching the nearest domain suite (or `iterationNFeatures.test.ts` for cross-cutting features). Give multi-map/RMG suites explicit timeouts (15–30s+).
3. Before finishing, verify full suite and strict TS checks (`noUnusedLocals`, `noUnusedParameters`, `strict: true`):
   `npm run typecheck && npm test`
4. **Offline sandbox fallback** (when `test -d node_modules` fails and npm registry is blocked):
   `bun test $(ls src/__tests__/*.test.ts | grep -v -E "iteration10HudRedesign|mobileUxAndFixes")`
   and run a strict-TS static audit before letting GitHub Actions run authoritative `tsc`/`vitest`/`vite build`.
