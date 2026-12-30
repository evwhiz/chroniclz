# Chroniclz Audio Asset Workflow Playbook

Concise, credit-first operating guide for adding orchestral HD audio to Chroniclz without burning API quota or bloating the mobile/GitHub Pages bundle. Mirrors [`docs/hd-asset-workflow.md`](hd-asset-workflow.md).

## 1. Current Audio Baseline

- **0 audio files** currently exist under `public/assets/`.
- **`src/audio/` (6,147 LOC)** already provides complete headless Web Audio synthesis:
  - **15 `MusicMood`s** (`ALL_MUSIC_MOODS`, count asserted in `src/__tests__/audioSuites.test.ts`): `menu`, `adventure_{castle,necropolis,rampart,tower,inferno}`, `town_{castle,necropolis,rampart,tower,inferno}`, `combat_{castle,necropolis}`, `victory`, `defeat`.
  - **30 `SfxName`s** (`ALL_SFX_NAMES`) in `src/audio/SfxSynth.ts`.
  - `src/audio/AudioEngine.ts` already handles Android/iOS unlock, gesture/visibility listeners, master EQ/compressor/limiter, `musicGain`/`sfxGain` buses, and `1.2–2.0s` crossfades.
- **Target aesthetic:** Pure instrumental, dark-fantasy orchestral (HoMM III-inspired, warm strings/horns/woodwinds/choir textures, **no vocals**, seamless loop feel).
- **Environment facts:** `$GEMINI_API_KEY` is exported; `node`, `bun`, and `python3` are available. `ffmpeg` and `numpy` are **not** preinstalled (skip installing them unless trimming/normalizing is actually needed).

## 2. Gemini API Reality

- **Music generation:**
  - `lyria-3-clip-preview` — **30-second** clips, ideal for seamless crossfaded loops and low mobile bandwidth (~0.5–0.7 MB MP3/track; ~7.5–10.5 MB for all 15 lazy-loaded tracks).
  - `lyria-3.5` — full-length GA model (only use if a specific flagship theme later warrants it).
  - **Endpoint:** `POST https://generativelanguage.googleapis.com/v1beta/interactions`
    - Headers: `Content-Type: application/json`, `Api-Revision: 2026-05-20`, `x-goog-api-key: $GEMINI_API_KEY`
    - Body: `{ "model": "lyria-3-clip-preview", "input": "<prompt>" }`
    - Output: base64-encoded MP3 at `interaction.output_audio.data`
- **SFX / Foley:** There is **no standalone Gemini SFX/foley endpoint** (only Lyria music, TTS speech, and Veo video audio). Keep `SfxSynth.ts` live for all 30 SFX cues — do **not** burn tokens or credits trying to generate 30 tiny SFX via API.

---

## 3. 4-Tier Hyper-Efficient Workflow (Credits First)

### Tier 0 — Hybrid Fallback Architecture (0 API calls)
Wire lazy `AudioBuffer` music playback into `src/audio/AudioEngine.ts` while keeping `MusicComposer.ts` and `SfxSynth.ts` intact as automatic zero-latency fallbacks:
1. Fetch an optional `${import.meta.env.BASE_URL}assets/audio/manifest.json` once (gracefully ignored if missing/404; **must** use `import.meta.env.BASE_URL` for GitHub Pages `/chroniclz/dev/` subpath compatibility).
2. On `setMood(mood)`, if `mood` is present in the manifest, lazy-fetch and `decodeAudioData` **only that active track** (never preload all 15 tracks at startup — protects mobile/Pixel 11 Pro Fold bandwidth & RAM).
3. Loop through `musicGain` with the existing `crossfadeSeconds` (1.2–2.0s). Keep Android unlock, EQ, and limiter untouched.
4. Keep `ALL_MUSIC_MOODS`, `ALL_SFX_NAMES`, `audioSuites.test.ts`, React UI, and game rules unchanged.

### Tier 1 — Scripted, Cached, Budget-Gated Pipeline (0 API calls)
Mirror `scripts/asset-sheets.json` + `scripts/generate-assets-v6.mjs`:
- **`scripts/audio-manifest.json`** — single source of truth for all 15 moods (`id`, `tier`, `model`, `prompt`, `filename`, `loop`).
- **`scripts/generate-audio.mjs`** — supports:
  - `--dry-run` (0 credits; prints planned tracks, model, cache hits, estimated budget)
  - `--only=<id1,id2>` (target specific moods)
  - `--budget=<N>` (hard stop before exceeding `N` API calls)
  - `--out-dir=<stagingDir>` (never overwrite live `public/assets/audio/` directly)
  - SHA-256 `.cache.json` hashing `model + prompt` in `public/assets/_raw_audio/.cache.json` (100% skip on unchanged tracks)
  - Append usage records to `public/assets/_raw_audio/usage-log.jsonl`
- **Do not** rewrite `MusicComposer.ts`, `SfxSynth.ts`, `suites.ts`, `factionSuites.ts`, or `instruments.ts`.

### Tier 2 — Vertical-Slice Gate (3 API calls ONLY)
Generate only the 3 highest-impact tracks first into staging:
1. `menu` (main theme anchor)
2. `town_castle` (warm medieval town atmosphere)
3. `combat_castle` (tense orchestral percussion)

Run zero-credit QA on each staged `.mp3`: file exists, size > 100 KB, valid MP3/ID3 frame header, no API errors. **Stop and wait for explicit user approval** before promoting files into `public/assets/audio/` or updating `public/assets/audio/manifest.json`.

### Tier 3 — Prioritized Rollout (Future Sessions, Optional)
- **Batch A (5 calls):** `adventure_castle`, `adventure_necropolis`, `town_necropolis`, `victory`, `defeat` (completes core Castle vs Necropolis loop).
- **Batch B (7 calls):** `adventure_{rampart,tower,inferno}`, `town_{rampart,tower,inferno}`, `combat_necropolis`.
- **Batch C (0 calls by default):** Keep `SfxSynth.ts` for all 30 SFX. Only optionally upgrade 4–6 signature stingers (`combat_start`, `level_up`, `new_day`, `dig_grail`, `dragon_breath`) via offline synth polish or CC0 foley later.

---

## 4. Verification & Promotion Checklist

```bash
# 1. Dry-run vertical slice (must spend 0 credits)
node scripts/generate-audio.mjs --dry-run --only=menu,town_castle,combat_castle

# 2. Generate 3-track vertical slice into staging with hard budget cap
node scripts/generate-audio.mjs --only=menu,town_castle,combat_castle --budget=3 --out-dir=public/assets/_qa/staging_audio

# 3. Verify staged MP3s (non-empty, >100 KB, valid header) before handing off for user approval
ls -lh public/assets/_qa/staging_audio/

# 4. After explicit user approval: promote approved MP3s to public/assets/audio/,
#    update public/assets/audio/manifest.json, verify tests & CI
```

> **Note:** Keep `src/audio/` code commits (`feat(audio): …`) separate from promoted audio asset commits (`chore(assets): …`). Follow the `dev → user → prod` approval gate in `AGENTS.md`.
