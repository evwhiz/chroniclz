#!/usr/bin/env node
// =============================================================================
// Chroniclz — Credit-Frugal HD Gemini Asset Generator (v6–v10)
// =============================================================================
// Reads sheet definitions, style presets, and category-specific style anchors
// from `scripts/asset-sheets.json` (single source of truth shared with
// `scripts/process-assets-v6.py`).
//
// Features:
//   - Lazy-loaded, JPEG-downscaled style anchors (max 512px q80 via Pillow,
//     cached under `public/assets/_raw_v6/.ref_cache/`) — cuts payload ~95%.
//   - `--dry-run`: prints sheets, model, imageSize, aspectRatio, cell counts,
//     cache hits/misses, anchor byte sizes (raw vs JPEG), and total API calls
//     while spending 0 credits.
//   - `--budget=<N>`: hard safety cap on max API calls per invocation.
//   - `--image-size=1K|2K|4K`: passes `imageConfig.imageSize` (default `1K`;
//     use `2K` for HD 512px 2x2 sheets).
//   - `--style-preset=v6|hd_dark_fantasy`: optional style preset override.
//   - SHA-256 content cache (`public/assets/_raw_v6/.cache.json`) hashing
//     model + imageSize + aspectRatio + stylePreset + prompt + ref hashes so
//     unchanged sheets skip and edited prompts/refs auto-invalidate.
//   - Usage/cost telemetry appended to `public/assets/_raw_v6/usage-log.jsonl`.
//
// Usage:
//   node scripts/generate-assets-v6.mjs --dry-run
//   node scripts/generate-assets-v6.mjs --dry-run --only=hd_v10_terrain_slice,hd_v10_combat_creatures_slice
//   node scripts/generate-assets-v6.mjs --only=hd_v10_terrain_slice --image-size=2K --budget=1
//   node scripts/generate-assets-v6.mjs --force --concurrency=2 --model=gemini-2.5-flash-image
// =============================================================================

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'public', 'assets');
const RAW_DIR = path.join(ASSETS_DIR, '_raw_v6');
const REF_CACHE_DIR = path.join(RAW_DIR, '.ref_cache');
const CACHE_PATH = path.join(RAW_DIR, '.cache.json');
const USAGE_LOG_PATH = path.join(RAW_DIR, 'usage-log.jsonl');
const SHEETS_MANIFEST_PATH = path.join(__dirname, 'asset-sheets.json');

const REF_MAX_PX = 512;
const REF_JPEG_QUALITY = 80;
const VALID_IMAGE_SIZES = new Set(['1K', '2K', '4K']);

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const text = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

function parseArgs(argv) {
  const opts = {
    onlyFilter: null,
    forceOverwrite: false,
    concurrency: 4,
    forcedModel: null,
    dryRun: false,
    budget: null,
    imageSize: '1K',
    stylePresetOverride: null,
    help: false,
  };

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg.startsWith('--only=')) {
      const list = arg
        .slice('--only='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      opts.onlyFilter = new Set([...(opts.onlyFilter || []), ...list]);
    } else if (arg === '--force') {
      opts.forceOverwrite = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg.startsWith('--concurrency=')) {
      opts.concurrency = Math.max(1, Math.min(8, Number(arg.slice('--concurrency='.length)) || 4));
    } else if (arg.startsWith('--model=')) {
      opts.forcedModel = arg.slice('--model='.length).trim();
    } else if (arg.startsWith('--budget=')) {
      const n = Number(arg.slice('--budget='.length));
      if (!Number.isInteger(n) || n < 0) {
        console.error(`ERROR: Invalid --budget value "${arg.slice('--budget='.length)}". Must be a non-negative integer.`);
        process.exit(1);
      }
      opts.budget = n;
    } else if (arg.startsWith('--image-size=')) {
      const size = arg.slice('--image-size='.length).trim().toUpperCase();
      if (!VALID_IMAGE_SIZES.has(size)) {
        console.error(`ERROR: Invalid --image-size="${size}". Allowed: 1K, 2K, 4K.`);
        process.exit(1);
      }
      opts.imageSize = size;
    } else if (arg.startsWith('--style-preset=')) {
      opts.stylePresetOverride = arg.slice('--style-preset='.length).trim();
    } else {
      console.warn(`[warn] Unknown argument ignored: ${arg}`);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`Chroniclz Asset Generator (single source of truth: scripts/asset-sheets.json)

Usage:
  node scripts/generate-assets-v6.mjs [options]

Options:
  --only=id1,id2               Only process specified sheet IDs (required for opt-in v7/v8/v9/v10 sheets)
  --dry-run                    Print plan, ref sizes, cache status, and total API calls (0 credits)
  --budget=<N>                 Hard cap on max API calls in this run (stops cleanly before exceeding N)
  --image-size=1K|2K|4K        Target imageConfig.imageSize (default: 1K; recommend 2K for HD 512px 2x2)
  --style-preset=<name>        Override sheet style preset (e.g. v6, hd_dark_fantasy)
  --model=<model-name>         Force a specific Gemini image model
  --concurrency=<1..8>         Parallel requests (default: 4)
  --force                      Ignore existing raw files & SHA-256 cache
  -h, --help                   Show this help text
`);
}

loadDotEnv();
const OPTS = parseArgs(process.argv.slice(2));
if (OPTS.help) {
  printHelp();
  process.exit(0);
}

const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY && !OPTS.dryRun) {
  console.error('ERROR: GEMINI_API_KEY is not set in the environment or .env (use --dry-run to inspect without a key)');
  process.exit(1);
}

// =============================================================================
// LOAD SINGLE SOURCE OF TRUTH (scripts/asset-sheets.json)
// =============================================================================
if (!fs.existsSync(SHEETS_MANIFEST_PATH)) {
  console.error(`ERROR: Missing sheet manifest: ${SHEETS_MANIFEST_PATH}`);
  process.exit(1);
}
const MANIFEST = JSON.parse(fs.readFileSync(SHEETS_MANIFEST_PATH, 'utf8'));
const STYLE_PRESETS = MANIFEST.stylePresets || {};
const ANCHORS = MANIFEST.anchors || {};
const SHEETS = MANIFEST.sheets || [];

if (OPTS.stylePresetOverride && !STYLE_PRESETS[OPTS.stylePresetOverride]) {
  console.error(
    `ERROR: Unknown --style-preset="${OPTS.stylePresetOverride}". Available: ${Object.keys(STYLE_PRESETS).join(', ')}`
  );
  process.exit(1);
}

// =============================================================================
// SHA-256 CACHE HELPERS
// =============================================================================
function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function loadCache() {
  if (!fs.existsSync(CACHE_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8')) || {};
  } catch {
    return {};
  }
}

function saveCache(cache) {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2) + '\n', 'utf8');
}

function existingRawFile(sheetId) {
  for (const ext of ['.png', '.jpg', '.jpeg', '.webp']) {
    const p = path.join(RAW_DIR, `${sheetId}${ext}`);
    if (fs.existsSync(p) && fs.statSync(p).size > 4096) return p;
  }
  return null;
}

// =============================================================================
// LAZY JPEG-DOWNSCALED STYLE ANCHORS (max 512px JPEG q80 via Pillow)
// =============================================================================
let pillowAvailable = null;
const refCacheMemo = new Map();

function checkPillow() {
  if (pillowAvailable !== null) return pillowAvailable;
  try {
    execFileSync('python3', ['-c', 'from PIL import Image'], { stdio: 'ignore' });
    pillowAvailable = true;
  } catch {
    pillowAvailable = false;
  }
  return pillowAvailable;
}

function downscaleAnchorToJpeg(srcPath, dstPath, maxPx, quality) {
  const py = [
    'import sys',
    'from pathlib import Path',
    'from PIL import Image',
    'src, dst, max_px, qual = Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])',
    'dst.parent.mkdir(parents=True, exist_ok=True)',
    'with Image.open(src) as im:',
    '    if "A" in im.getbands() or im.mode == "P":',
    '        rgba = im.convert("RGBA")',
    '        bg = Image.new("RGB", rgba.size, (32, 30, 36))',
    '        bg.paste(rgba, mask=rgba.split()[3])',
    '        im = bg',
    '    else:',
    '        im = im.convert("RGB")',
    '    im.thumbnail((max_px, max_px), Image.Resampling.LANCZOS)',
    '    im.save(dst, format="JPEG", quality=qual, optimize=True)',
  ].join('\n');
  execFileSync('python3', ['-c', py, srcPath, dstPath, String(maxPx), String(quality)], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
}

function getLazyAnchor(refKey) {
  if (refCacheMemo.has(refKey)) return refCacheMemo.get(refKey);

  const relPath = ANCHORS[refKey];
  if (!relPath) {
    refCacheMemo.set(refKey, null);
    return null;
  }
  const srcPath = path.join(ASSETS_DIR, relPath);
  if (!fs.existsSync(srcPath)) {
    console.warn(`[warn] Anchor "${refKey}" missing on disk: ${srcPath}`);
    refCacheMemo.set(refKey, null);
    return null;
  }

  const rawBuf = fs.readFileSync(srcPath);
  const rawHash = sha256Hex(rawBuf);
  const rawBytes = rawBuf.length;

  let sendBuf = rawBuf;
  let mimeType = path.extname(srcPath).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
  let cachedPath = srcPath;
  let downscaled = false;

  if (checkPillow()) {
    const safeName = refKey.replace(/[^a-zA-Z0-9_-]/g, '_');
    const cacheFile = path.join(
      REF_CACHE_DIR,
      `${safeName}_${rawHash.slice(0, 10)}_${REF_MAX_PX}_q${REF_JPEG_QUALITY}.jpg`
    );
    try {
      if (!fs.existsSync(cacheFile) || fs.statSync(cacheFile).size === 0) {
        downscaleAnchorToJpeg(srcPath, cacheFile, REF_MAX_PX, REF_JPEG_QUALITY);
      }
      sendBuf = fs.readFileSync(cacheFile);
      mimeType = 'image/jpeg';
      cachedPath = cacheFile;
      downscaled = true;
    } catch (err) {
      console.warn(`[warn] Anchor downscale failed for "${refKey}" (${err.message}); falling back to raw file`);
    }
  }

  const entry = {
    key: refKey,
    relPath,
    rawBytes,
    rawHash,
    sentBytes: sendBuf.length,
    mimeType,
    cachedPath,
    downscaled,
    part: {
      inlineData: {
        mimeType,
        data: sendBuf.toString('base64'),
      },
    },
  };
  refCacheMemo.set(refKey, entry);
  return entry;
}

function getEffectivePrompt(sheet) {
  const presetName = OPTS.stylePresetOverride || sheet.stylePreset || 'v6';
  let prompt = sheet.prompt || '';
  if (OPTS.stylePresetOverride && OPTS.stylePresetOverride !== (sheet.stylePreset || 'v6')) {
    const currentCore = STYLE_PRESETS[sheet.stylePreset || 'v6'];
    const targetCore = STYLE_PRESETS[OPTS.stylePresetOverride];
    if (currentCore && prompt.startsWith(currentCore)) {
      prompt = targetCore + prompt.slice(currentCore.length);
    } else if (targetCore) {
      prompt = `${targetCore}\n\n${prompt}`;
    }
  }
  return { presetName, prompt };
}

function computeCacheKey({ model, imageSize, aspectRatio, stylePreset, prompt, anchors }) {
  const refHashes = anchors.map((a) => `${a.key}:${a.rawHash}:${a.downscaled ? `${REF_MAX_PX}q${REF_JPEG_QUALITY}` : 'raw'}`);
  return sha256Hex(
    JSON.stringify({ model, imageSize, aspectRatio, stylePreset, prompt, refHashes })
  );
}

// =============================================================================
// MODEL DISCOVERY & USAGE LOGGING
// =============================================================================
const CANDIDATE_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-image-preview',
  'gemini-2.5-flash-image-preview',
  'gemini-2.0-flash-exp-image-generation',
];

let resolvedModel = OPTS.forcedModel || null;

async function discoverModel() {
  if (resolvedModel) return resolvedModel;
  if (OPTS.dryRun) {
    resolvedModel = CANDIDATE_MODELS[0];
    return resolvedModel;
  }
  try {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
      { headers: { 'x-goog-api-key': API_KEY } }
    );
    if (res.ok) {
      const data = await res.json();
      const names = new Set((data.models || []).map((m) => m.name.replace(/^models\//, '')));
      for (const candidate of CANDIDATE_MODELS) {
        if (names.has(candidate)) {
          resolvedModel = candidate;
          console.log(`[gemini] Selected available image model: ${resolvedModel}`);
          return resolvedModel;
        }
      }
      const anyImage = (data.models || []).find(
        (m) =>
          /gemini.*image/i.test(m.name) &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      );
      if (anyImage) {
        resolvedModel = anyImage.name.replace(/^models\//, '');
        console.log(`[gemini] Discovered image model: ${resolvedModel}`);
        return resolvedModel;
      }
    }
  } catch (err) {
    console.warn(`[gemini] Model listing failed (${err.message}), using default candidate.`);
  }
  resolvedModel = CANDIDATE_MODELS[0];
  console.log(`[gemini] Using default candidate model: ${resolvedModel}`);
  return resolvedModel;
}

function appendUsageLog(entry) {
  try {
    fs.mkdirSync(RAW_DIR, { recursive: true });
    fs.appendFileSync(USAGE_LOG_PATH, JSON.stringify(entry) + '\n', 'utf8');
  } catch (err) {
    console.warn(`[warn] Could not append usage log: ${err.message}`);
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function countCells(sheet) {
  if (sheet.kind === 'scene') return 1;
  if (Array.isArray(sheet.ids)) return sheet.ids.filter(Boolean).length;
  return (sheet.cols || 1) * (sheet.rows || 1);
}

// =============================================================================
// GENERATION LOOP
// =============================================================================
async function generateSheet(sheet, cache, model) {
  const { presetName, prompt } = getEffectivePrompt(sheet);
  const anchors = (sheet.refs || []).map((k) => getLazyAnchor(k)).filter(Boolean);
  const refBytesRaw = anchors.reduce((sum, a) => sum + a.rawBytes, 0);
  const refBytesSent = anchors.reduce((sum, a) => sum + a.sentBytes, 0);
  const aspectRatio = sheet.aspectRatio || '1:1';
  const cacheKey = computeCacheKey({
    model,
    imageSize: OPTS.imageSize,
    aspectRatio,
    stylePreset: presetName,
    prompt,
    anchors,
  });

  const existing = existingRawFile(sheet.id);
  const cachedEntry = cache[sheet.id];
  if (!OPTS.forceOverwrite && existing && cachedEntry && cachedEntry.hash === cacheKey) {
    console.log(`[cache-hit] ${sheet.id} unchanged (${path.basename(existing)})`);
    return { id: sheet.id, status: 'skipped', reason: 'cache-hit', file: existing };
  }
  if (!OPTS.forceOverwrite && existing && !cachedEntry) {
    console.log(`[skip] ${sheet.id} already exists (${path.basename(existing)}; no cache entry, use --force to regenerate)`);
    return { id: sheet.id, status: 'skipped', reason: 'existing-file', file: existing };
  }
  if (!OPTS.forceOverwrite && existing && cachedEntry && cachedEntry.hash !== cacheKey) {
    console.log(`[invalidate] ${sheet.id} hash changed (prompt/model/imageSize/refs updated) -> regenerating`);
  }

  const parts = [...anchors.map((a) => a.part), { text: prompt }];
  let useImageConfig = true;
  let useImageSize = true;
  let lastError = null;
  const startedAt = Date.now();

  for (let attempt = 1; attempt <= 5; attempt++) {
    const generationConfig = { responseModalities: ['IMAGE', 'TEXT'] };
    if (useImageConfig) {
      generationConfig.imageConfig = { aspectRatio };
      if (useImageSize && OPTS.imageSize) {
        generationConfig.imageConfig.imageSize = OPTS.imageSize;
      }
    }

    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig,
    };

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': API_KEY,
          },
          body: JSON.stringify(body),
        }
      );

      if (!res.ok) {
        const errText = await res.text();
        if (res.status === 400 && useImageSize && /imageSize|image_size/i.test(errText)) {
          useImageSize = false;
          console.warn(`[warn] ${sheet.id}: model rejected imageSize=${OPTS.imageSize}, retrying without imageSize`);
          continue;
        }
        if (res.status === 400 && useImageConfig && /imageConfig|aspectRatio|Unknown name/i.test(errText)) {
          useImageConfig = false;
          console.warn(`[warn] ${sheet.id}: model rejected imageConfig, retrying without it`);
          continue;
        }
        if (res.status === 429 || res.status >= 500) {
          const waitMs = Math.min(30000, 2000 * Math.pow(2, attempt - 1)) + Math.floor(Math.random() * 800);
          console.warn(`[retry ${attempt}/5] ${sheet.id}: HTTP ${res.status}, waiting ${waitMs}ms`);
          await new Promise((r) => setTimeout(r, waitMs));
          lastError = `HTTP ${res.status}: ${errText.slice(0, 220)}`;
          continue;
        }
        throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
      }

      const json = await res.json();
      const candidates = json.candidates || [];
      let imgPart = null;
      for (const c of candidates) {
        for (const p of c.content?.parts || []) {
          const idata = p.inlineData || p.inline_data;
          if (idata?.data) {
            imgPart = idata;
            break;
          }
        }
        if (imgPart) break;
      }

      if (!imgPart) {
        const reason = candidates[0]?.finishReason || 'no_image_part';
        const waitMs = 1500 * attempt;
        console.warn(`[retry ${attempt}/5] ${sheet.id}: no image returned (${reason}), waiting ${waitMs}ms`);
        await new Promise((r) => setTimeout(r, waitMs));
        lastError = `No image returned (${reason})`;
        continue;
      }

      const mime = imgPart.mimeType || imgPart.mime_type || 'image/png';
      const ext = mime.includes('jpeg') || mime.includes('jpg') ? '.jpg' : '.png';
      const outPath = path.join(RAW_DIR, `${sheet.id}${ext}`);
      const buf = Buffer.from(imgPart.data, 'base64');
      fs.mkdirSync(RAW_DIR, { recursive: true });
      fs.writeFileSync(outPath, buf);

      const elapsedMs = Date.now() - startedAt;
      cache[sheet.id] = {
        hash: cacheKey,
        model,
        imageSize: useImageSize ? OPTS.imageSize : 'default',
        aspectRatio,
        stylePreset: presetName,
        file: path.basename(outPath),
        updatedAt: new Date().toISOString(),
      };
      saveCache(cache);

      appendUsageLog({
        timestamp: new Date().toISOString(),
        sheetId: sheet.id,
        model,
        imageSize: useImageSize ? OPTS.imageSize : 'default',
        aspectRatio,
        stylePreset: presetName,
        elapsedMs,
        refBytesRaw,
        refBytesSent,
        outputBytes: buf.length,
        outputFile: path.basename(outPath),
        usageMetadata: json.usageMetadata || null,
      });

      console.log(
        `[ok] ${sheet.id} -> ${path.basename(outPath)} (${formatBytes(buf.length)}, ${elapsedMs}ms, refs ${formatBytes(refBytesSent)} vs ${formatBytes(refBytesRaw)} raw)`
      );
      return { id: sheet.id, status: 'generated', file: outPath };
    } catch (err) {
      lastError = err.message;
      const waitMs = 2000 * attempt;
      console.warn(`[retry ${attempt}/5] ${sheet.id}: ${err.message}`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }

  console.error(`[FAIL] ${sheet.id}: ${lastError}`);
  return { id: sheet.id, status: 'failed', error: lastError };
}

async function main() {
  const targets = OPTS.onlyFilter
    ? SHEETS.filter((s) => OPTS.onlyFilter.has(s.id))
    : SHEETS.filter((s) => (s.defaultEnabled !== undefined ? s.defaultEnabled : !s.optInOnly));

  if (targets.length === 0) {
    console.error('No matching sheets found for --only filter.');
    process.exit(1);
  }

  if (OPTS.onlyFilter) {
    const foundIds = new Set(targets.map((s) => s.id));
    const missing = [...OPTS.onlyFilter].filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
      console.warn(`[warn] Unknown sheet IDs in --only: ${missing.join(', ')}`);
    }
  }

  const model = await discoverModel();
  const cache = loadCache();

  if (OPTS.dryRun) {
    console.log('=== DRY RUN PLAN (0 API credits spent) ===');
    console.log(`Manifest:    ${SHEETS_MANIFEST_PATH}`);
    console.log(`Model:       ${model}`);
    console.log(`imageSize:   ${OPTS.imageSize}`);
    console.log(`Pillow refs: ${checkPillow() ? `enabled (max ${REF_MAX_PX}px JPEG q${REF_JPEG_QUALITY})` : 'unavailable (raw PNG fallback)'}`);
    console.log(`Budget cap:  ${OPTS.budget !== null ? OPTS.budget : 'unlimited'}`);
    console.log(`Force:       ${OPTS.forceOverwrite ? 'yes' : 'no'}`);
    console.log('');

    let totalCalls = 0;
    let totalRawBytes = 0;
    let totalSentBytes = 0;
    let totalCells = 0;

    for (const sheet of targets) {
      const { presetName, prompt } = getEffectivePrompt(sheet);
      const anchors = (sheet.refs || []).map((k) => getLazyAnchor(k)).filter(Boolean);
      const rawBytes = anchors.reduce((sum, a) => sum + a.rawBytes, 0);
      const sentBytes = anchors.reduce((sum, a) => sum + a.sentBytes, 0);
      const cells = countCells(sheet);
      const aspectRatio = sheet.aspectRatio || '1:1';
      const cacheKey = computeCacheKey({
        model,
        imageSize: OPTS.imageSize,
        aspectRatio,
        stylePreset: presetName,
        prompt,
        anchors,
      });

      const existing = existingRawFile(sheet.id);
      const cachedEntry = cache[sheet.id];
      let status = 'will-generate';
      if (!OPTS.forceOverwrite && existing && cachedEntry && cachedEntry.hash === cacheKey) {
        status = 'cached (skip)';
      } else if (!OPTS.forceOverwrite && existing && !cachedEntry) {
        status = 'existing (skip)';
      } else if (!OPTS.forceOverwrite && existing && cachedEntry && cachedEntry.hash !== cacheKey) {
        status = 'stale-hash (regen)';
      }

      if (status.includes('generate') || status.includes('regen')) {
        totalCalls += 1;
        totalRawBytes += rawBytes;
        totalSentBytes += sentBytes;
      }
      totalCells += cells;

      const savingsPct = rawBytes > 0 ? Math.round((1 - sentBytes / rawBytes) * 100) : 0;
      const recSize = sheet.recommendedImageSize ? ` (rec: ${sheet.recommendedImageSize})` : '';
      console.log(`- ${sheet.id} [${status}]`);
      console.log(`    kind=${sheet.kind} aspect=${aspectRatio} imageSize=${OPTS.imageSize}${recSize} cells=${cells} preset=${presetName}`);
      console.log(`    cacheHash=${cacheKey.slice(0, 12)} promptChars=${prompt.length}`);
      if (anchors.length > 0) {
        console.log(
          `    refs (${anchors.length}): ${anchors.map((a) => a.key).join(', ')} | raw=${formatBytes(rawBytes)} -> sent=${formatBytes(sentBytes)} (-${savingsPct}%)`
        );
      } else {
        console.log('    refs (0): none');
      }
      if (sheet.stageDir) {
        console.log(`    stageDir: ${sheet.stageDir}`);
      }
    }

    const overallSavings = totalRawBytes > 0 ? Math.round((1 - totalSentBytes / totalRawBytes) * 100) : 0;
    console.log('\n=== DRY RUN SUMMARY ===');
    console.log(`Sheets selected:  ${targets.length} (${totalCells} total cells)`);
    console.log(`Total API calls:  ${totalCalls}`);
    console.log(`Ref payload:      ${formatBytes(totalRawBytes)} raw -> ${formatBytes(totalSentBytes)} sent (-${overallSavings}%)`);
    if (OPTS.budget !== null && totalCalls > OPTS.budget) {
      console.log(`WARNING: Total API calls (${totalCalls}) exceeds --budget=${OPTS.budget}. Execution would stop at budget cap.`);
    }
    return;
  }

  fs.mkdirSync(RAW_DIR, { recursive: true });
  console.log(
    `[chroniclz] Processing ${targets.length} sheet(s) (model=${model}, imageSize=${OPTS.imageSize}, concurrency=${OPTS.concurrency}, budget=${OPTS.budget ?? 'unlimited'})`
  );

  // Filter out skippable sheets before enforcing budget
  const workQueue = [];
  const skipped = [];
  for (const sheet of targets) {
    const { presetName, prompt } = getEffectivePrompt(sheet);
    const anchors = (sheet.refs || []).map((k) => getLazyAnchor(k)).filter(Boolean);
    const aspectRatio = sheet.aspectRatio || '1:1';
    const cacheKey = computeCacheKey({
      model,
      imageSize: OPTS.imageSize,
      aspectRatio,
      stylePreset: presetName,
      prompt,
      anchors,
    });
    const existing = existingRawFile(sheet.id);
    const cachedEntry = cache[sheet.id];
    if (!OPTS.forceOverwrite && existing && (!cachedEntry || cachedEntry.hash === cacheKey)) {
      skipped.push({ id: sheet.id, status: 'skipped', file: existing });
      console.log(`[skip] ${sheet.id} (${cachedEntry ? 'cache-hit' : 'existing-file'})`);
    } else {
      workQueue.push(sheet);
    }
  }

  let budgetExceeded = false;
  let toRun = workQueue;
  if (OPTS.budget !== null && workQueue.length > OPTS.budget) {
    console.log(`[budget] Stopping safely before exceeding --budget=${OPTS.budget} (${workQueue.length} pending, running ${OPTS.budget}).`);
    toRun = workQueue.slice(0, OPTS.budget);
    budgetExceeded = true;
  }

  const results = [...skipped];
  let cursor = 0;

  async function worker() {
    while (cursor < toRun.length) {
      const idx = cursor++;
      const sheet = toRun[idx];
      const r = await generateSheet(sheet, cache, model);
      results.push(r);
    }
  }

  if (toRun.length > 0) {
    await Promise.all(Array.from({ length: Math.min(OPTS.concurrency, toRun.length) }, () => worker()));
  }

  const generated = results.filter((r) => r.status === 'generated').length;
  const skippedCount = results.filter((r) => r.status === 'skipped').length;
  const failed = results.filter((r) => r.status === 'failed');

  console.log('\n=== GENERATION SUMMARY ===');
  console.log(`Generated: ${generated} | Skipped: ${skippedCount} | Failed: ${failed.length}${budgetExceeded ? ` | Budget-deferred: ${workQueue.length - toRun.length}` : ''}`);
  if (failed.length > 0) {
    for (const f of failed) console.error(`  FAILED ${f.id}: ${f.error}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
