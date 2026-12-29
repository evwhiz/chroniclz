// =============================================================================
// Custom Faction Builder — Multi-Provider AI Client (Gemini / OpenAI / Offline)
// =============================================================================
// Browser-safe (Node-safe guards on storage & canvas).
// BYOK tokens are stored ONLY in localStorage (if persistToken) or sessionStorage
// and are NEVER embedded into exported faction bundles or saved games.

import type { CustomArtAsset, CustomFactionBundle } from '../core';
import { synthesizeFactionFromPrompt } from './offlineSynthesizer';
import { sanitizeSvgMarkup } from './proceduralArt';
import {
  ADVISOR_SYSTEM_PROMPT,
  ART_SVG_SYSTEM_PROMPT,
  buildStageInstruction,
  summarizeBundleForAi,
} from './prompts';
import {
  DEFAULT_AI_TOKEN_CONFIG,
  type AdvisorTurnResult,
  type AiTokenConfig,
  type AiTokenUsage,
  type BuilderArtTarget,
  type BuilderChatMessage,
  type BuilderStage,
  type FactionPatch,
  type StageProgressEvent,
} from './types';
import { applyFactionPatch } from './validator';

const LS_TOKEN_KEY = 'chroniclz_faction_ai_token_v1';
const SS_TOKEN_KEY = 'chroniclz_faction_ai_token_session_v1';

// -----------------------------------------------------------------------------
// Safe Token Persistence (never written to bundles or game saves)
// -----------------------------------------------------------------------------

function getStorage(kind: 'local' | 'session'): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    const s = kind === 'local' ? window.localStorage : window.sessionStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

export function loadAiTokenConfig(): AiTokenConfig {
  const ss = getStorage('session');
  const ls = getStorage('local');
  const raw = ss?.getItem(SS_TOKEN_KEY) ?? ls?.getItem(LS_TOKEN_KEY);
  if (!raw) return { ...DEFAULT_AI_TOKEN_CONFIG };
  try {
    const parsed = JSON.parse(raw) as Partial<AiTokenConfig>;
    return {
      provider:
        parsed.provider === 'gemini' || parsed.provider === 'openai_compatible'
          ? parsed.provider
          : 'offline',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : DEFAULT_AI_TOKEN_CONFIG.model,
      imageModel:
        typeof parsed.imageModel === 'string' && parsed.imageModel.trim()
          ? parsed.imageModel.trim()
          : DEFAULT_AI_TOKEN_CONFIG.imageModel,
      customEndpointUrl: typeof parsed.customEndpointUrl === 'string' ? parsed.customEndpointUrl.trim() : '',
      persistToken: Boolean(parsed.persistToken),
    };
  } catch {
    return { ...DEFAULT_AI_TOKEN_CONFIG };
  }
}

export function saveAiTokenConfig(config: AiTokenConfig): void {
  const ss = getStorage('session');
  const ls = getStorage('local');
  const serialized = JSON.stringify(config);
  if (config.persistToken) {
    ls?.setItem(LS_TOKEN_KEY, serialized);
    ss?.removeItem(SS_TOKEN_KEY);
  } else {
    ss?.setItem(SS_TOKEN_KEY, serialized);
    ls?.removeItem(LS_TOKEN_KEY);
  }
}

export function clearAiTokenConfig(): void {
  getStorage('local')?.removeItem(LS_TOKEN_KEY);
  getStorage('session')?.removeItem(SS_TOKEN_KEY);
}

export function isAiTokenReady(config: AiTokenConfig): boolean {
  if (config.provider === 'offline') return false;
  return Boolean(config.apiKey.trim() || config.customEndpointUrl.trim());
}

// -----------------------------------------------------------------------------
// JSON Extraction & Provider Dispatch
// -----------------------------------------------------------------------------

interface InteractionStepContent {
  type?: string;
  text?: string;
  data?: string;
  mime_type?: string;
}

interface InteractionStep {
  type?: string;
  content?: InteractionStepContent[];
}

interface GeminiInteractionResponse {
  steps?: InteractionStep[];
  output_text?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  };
  error?: { message?: string };
}

function extractJsonObject<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced) as T;
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1)) as T;
    }
    throw new Error('Model response did not contain valid JSON.');
  }
}

function extractGeminiText(resp: GeminiInteractionResponse): string {
  if (typeof resp.output_text === 'string' && resp.output_text.trim()) {
    return resp.output_text;
  }
  const chunks: string[] = [];
  for (const step of resp.steps ?? []) {
    if (step.type !== 'model_output') continue;
    for (const part of step.content ?? []) {
      if (part.type === 'text' && typeof part.text === 'string') {
        chunks.push(part.text);
      }
    }
  }
  return chunks.join('').trim();
}

function normalizeEndpoint(url: string, fallback: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  return trimmed || fallback;
}

export async function runFactionAiJson<T>(
  config: AiTokenConfig,
  systemInstruction: string,
  userPrompt: string,
  timeoutMs = 60000,
): Promise<{ data: T; usage: AiTokenUsage }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    if (config.provider === 'gemini') {
      const base = normalizeEndpoint(config.customEndpointUrl, 'https://generativelanguage.googleapis.com');
      const url = base.endsWith('/interactions') ? base : `${base}/v1/interactions`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (config.apiKey.trim()) headers['x-goog-api-key'] = config.apiKey.trim();

      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: ctrl.signal,
        body: JSON.stringify({
          model: config.model || 'gemini-3.5-flash-lite',
          system_instruction: systemInstruction,
          input: userPrompt,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
          },
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`Gemini API error (${res.status}): ${errBody.slice(0, 220) || res.statusText}`);
      }
      const json = (await res.json()) as GeminiInteractionResponse;
      const text = extractGeminiText(json);
      if (!text) throw new Error('Gemini returned an empty response.');
      return {
        data: extractJsonObject<T>(text),
        usage: {
          inputTokens: json.usage?.input_tokens,
          outputTokens: json.usage?.output_tokens,
          totalTokens: json.usage?.total_tokens,
          model: config.model || 'gemini-3.5-flash-lite',
        },
      };
    }

    if (config.provider === 'openai_compatible') {
      const base = normalizeEndpoint(config.customEndpointUrl, 'https://api.openai.com/v1');
      const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (config.apiKey.trim()) headers['Authorization'] = `Bearer ${config.apiKey.trim()}`;

      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: ctrl.signal,
        body: JSON.stringify({
          model: config.model || 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`Provider API error (${res.status}): ${errBody.slice(0, 220) || res.statusText}`);
      }
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };
      const text = json.choices?.[0]?.message?.content ?? '';
      if (!text) throw new Error('Model returned an empty response.');
      return {
        data: extractJsonObject<T>(text),
        usage: {
          inputTokens: json.usage?.prompt_tokens,
          outputTokens: json.usage?.completion_tokens,
          totalTokens: json.usage?.total_tokens,
          model: config.model || 'gpt-4o-mini',
        },
      };
    }

    throw new Error('Offline mode active — configure an AI token to call a live model.');
  } finally {
    clearTimeout(timer);
  }
}

export async function testAiConnection(
  config: AiTokenConfig,
): Promise<{ ok: boolean; message: string; usage?: AiTokenUsage }> {
  if (!isAiTokenReady(config)) {
    return { ok: false, message: 'Enter an API token (or proxy URL) and choose Gemini or OpenAI-Compatible.' };
  }
  try {
    const res = await runFactionAiJson<{ status?: string; pong?: boolean }>(
      config,
      'Respond with JSON: {"status":"ok","pong":true}.',
      'Connection check.',
      20000,
    );
    return {
      ok: true,
      message: `Connected to ${res.usage.model ?? config.provider} successfully!`,
      usage: res.usage,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Connection check failed.',
    };
  }
}

// -----------------------------------------------------------------------------
// Guided Co-Pilot Turn, Stage Generation & Full Forge
// -----------------------------------------------------------------------------

interface RawAdvisorJson {
  reply?: string;
  suggestedPrompts?: string[];
  patch?: FactionPatch;
}

export async function runFactionAdvisorTurn(
  config: AiTokenConfig,
  bundle: CustomFactionBundle,
  history: BuilderChatMessage[],
  userMessage: string,
  activeStage: BuilderStage,
): Promise<AdvisorTurnResult> {
  if (!isAiTokenReady(config)) {
    const synthesized = synthesizeFactionFromPrompt(userMessage);
    return {
      reply: `Offline synthesizer drafted updates inspired by "${userMessage}". Connect a low-cost Gemini or OpenAI-compatible token anytime for custom AI co-design and authored SVG code.`,
      suggestedPrompts: [
        'Make Tier 7 a flying dragon with dragon breath',
        'Shift colors to emerald and antique gold',
        'Generate SVG art code for the crest and heroes',
      ],
      patch: {
        meta: synthesized.meta,
        townNames: synthesized.townNames,
        visualTemplate: synthesized.visualTemplate,
        audioTheme: synthesized.audioTheme,
        creatures: synthesized.creatures,
        heroes: synthesized.heroes,
        spells: synthesized.spells,
        artifacts: synthesized.artifacts,
        buildings: synthesized.buildings,
      },
      offlineFallback: true,
    };
  }

  const recentTranscript = history
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${m.text}`)
    .join('\n');

  const prompt = [
    `ACTIVE STAGE: ${activeStage}`,
    summarizeBundleForAi(bundle),
    recentTranscript ? `RECENT CONVERSATION:\n${recentTranscript}` : '',
    `USER REQUEST:\n${userMessage}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const res = await runFactionAiJson<RawAdvisorJson>(config, ADVISOR_SYSTEM_PROMPT, prompt, 75000);
  return {
    reply: res.data.reply || 'Updated your faction design.',
    suggestedPrompts: Array.isArray(res.data.suggestedPrompts)
      ? res.data.suggestedPrompts.slice(0, 3).map(String)
      : [],
    patch: res.data.patch && typeof res.data.patch === 'object' ? res.data.patch : undefined,
    usage: res.usage,
  };
}

interface RawArtBatchJson {
  assets?: Array<{ key: string; width: number; height: number; svg: string; note?: string }>;
}

function targetSpecForArt(
  bundle: CustomFactionBundle,
  target: BuilderArtTarget,
): { key: string; width: number; height: number; desc: string } {
  switch (target.kind) {
    case 'crest':
      return {
        key: 'crest',
        width: 256,
        height: 256,
        desc: `Heraldic shield crest emblem for "${bundle.meta.name}" (${bundle.meta.subtitle}), accent ${bundle.meta.accentHex}, secondary ${bundle.meta.secondaryHex}, alignment ${bundle.meta.alignment}.`,
      };
    case 'townPanorama':
      return {
        key: 'townPanorama',
        width: 1536,
        height: 864,
        desc: `Wide fantasy town skyline panorama for "${bundle.meta.name}" on ${bundle.meta.nativeTerrain} terrain, central citadel + spires + glowing windows, palette ${bundle.meta.accentHex} and ${bundle.meta.secondaryHex}.`,
      };
    case 'townMapIcon':
      return {
        key: 'townMapIcon',
        width: 256,
        height: 256,
        desc: `Isometric fortress map cutout (transparent background) for "${bundle.meta.name}" on ${bundle.meta.nativeTerrain}.`,
      };
    case 'combatArena':
      return {
        key: 'combatArena',
        width: 1536,
        height: 864,
        desc: `Atmospheric battlefield arena horizon & ground for "${bundle.meta.name}" (${bundle.meta.nativeTerrain} terrain, distant spires, moody sky).`,
      };
    case 'creatureSprite': {
      const c = bundle.creatures.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 256,
        height: 256,
        desc: `Full-body transparent dark-fantasy creature sprite facing RIGHT: "${c?.name ?? target.label}" (Tier ${c?.tier ?? 1}${c?.upgraded ? ' Upgraded' : ''}, abilities: ${c?.abilities.join(', ') || 'none'}). ${c?.description ?? ''}`,
      };
    }
    case 'creaturePortrait': {
      const c = bundle.creatures.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 256,
        height: 256,
        desc: `Ornate framed creature bust portrait of "${c?.name ?? target.label}" (Tier ${c?.tier ?? 1}${c?.upgraded ? ' Upgraded' : ''}) matching ${bundle.meta.accentHex} border.`,
      };
    }
    case 'heroPortrait': {
      const h = bundle.heroes.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 256,
        height: 256,
        desc: `Dark-fantasy hero portrait of "${h?.name ?? target.label}" — ${h?.title ?? ''} (${h?.heroClassLabel ?? h?.heroClass ?? 'champion'}). Palette: ${h?.portraitPalette.join(', ') ?? bundle.meta.accentHex}.`,
      };
    }
    case 'spellIcon': {
      const s = bundle.spells.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 128,
        height: 128,
        desc: `Square arcane spellbook emblem icon for "${s?.name ?? target.label}" (${s?.school ?? 'water'} magic). ${s?.description ?? ''}`,
      };
    }
    case 'buildingIcon': {
      const b = bundle.buildings.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 128,
        height: 128,
        desc: `Architectural building icon for "${b?.name ?? target.label}" in "${bundle.meta.name}".`,
      };
    }
    case 'artifactIcon': {
      const a = bundle.artifacts.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 128,
        height: 128,
        desc: `Glowing ${a?.rarity ?? 'major'} relic icon for "${a?.name ?? target.label}" (${a?.slotType ?? 'misc'}).`,
      };
    }
  }
}

export function applyArtAssetToBundle(
  bundle: CustomFactionBundle,
  target: BuilderArtTarget,
  asset: CustomArtAsset,
): CustomFactionBundle {
  const assets = {
    ...bundle.assets,
    creatureSprites: { ...bundle.assets.creatureSprites },
    creaturePortraits: { ...bundle.assets.creaturePortraits },
    heroPortraits: { ...bundle.assets.heroPortraits },
    spellIcons: { ...bundle.assets.spellIcons },
    buildingIcons: { ...bundle.assets.buildingIcons },
    artifactIcons: { ...bundle.assets.artifactIcons },
  };
  switch (target.kind) {
    case 'crest':
      assets.crest = asset;
      break;
    case 'townPanorama':
      assets.townPanorama = asset;
      break;
    case 'townMapIcon':
      assets.townMapIcon = asset;
      break;
    case 'combatArena':
      assets.combatArena = asset;
      break;
    case 'creatureSprite':
      assets.creatureSprites[target.id] = asset;
      break;
    case 'creaturePortrait':
      assets.creaturePortraits[target.id] = asset;
      break;
    case 'heroPortrait':
      assets.heroPortraits[target.id] = asset;
      break;
    case 'spellIcon':
      assets.spellIcons[target.id] = asset;
      break;
    case 'buildingIcon':
      assets.buildingIcons[target.id] = asset;
      break;
    case 'artifactIcon':
      assets.artifactIcons[target.id] = asset;
      break;
  }
  return { ...bundle, assets, updatedAt: new Date().toISOString() };
}

export async function generateSvgArtBatch(
  config: AiTokenConfig,
  bundle: CustomFactionBundle,
  targets: BuilderArtTarget[],
): Promise<{ bundle: CustomFactionBundle; updatedCount: number; usage?: AiTokenUsage }> {
  if (!isAiTokenReady(config) || targets.length === 0) {
    return { bundle, updatedCount: 0 };
  }
  const specs = targets.map((t) => ({ target: t, spec: targetSpecForArt(bundle, t) }));
  const prompt = [
    `Faction: ${bundle.meta.name} (${bundle.meta.subtitle}), Alignment: ${bundle.meta.alignment}, Terrain: ${bundle.meta.nativeTerrain}, Accent: ${bundle.meta.accentHex}, Secondary: ${bundle.meta.secondaryHex}.`,
    `Generate rich, clean dark-fantasy SVG markup for each requested key:`,
    ...specs.map(
      (s) => `- key="${s.spec.key}" (${s.spec.width}x${s.spec.height}): ${s.spec.desc}`,
    ),
  ].join('\n');

  const res = await runFactionAiJson<RawArtBatchJson>(config, ART_SVG_SYSTEM_PROMPT, prompt, 90000);
  const incoming = Array.isArray(res.data.assets) ? res.data.assets : [];
  let next = bundle;
  let updatedCount = 0;

  for (const entry of incoming) {
    const match = specs.find((s) => s.spec.key === entry.key);
    if (!match) continue;
    const cleanSvg = sanitizeSvgMarkup(entry.svg, match.spec.width, match.spec.height);
    if (!cleanSvg) continue;
    next = applyArtAssetToBundle(next, match.target, {
      format: 'svg',
      svg: cleanSvg,
      width: match.spec.width,
      height: match.spec.height,
      artPrompt: match.spec.desc,
      generatorNote: entry.note || `Authored by ${res.usage.model ?? config.provider}`,
    });
    updatedCount++;
  }

  return { bundle: next, updatedCount, usage: res.usage };
}

export async function runStageGeneration(
  config: AiTokenConfig,
  bundle: CustomFactionBundle,
  stage: BuilderStage,
  conceptPrompt: string,
): Promise<{ bundle: CustomFactionBundle; reply: string; usage?: AiTokenUsage }> {
  if (stage === 'visuals') {
    const res = await generateSvgArtBatch(config, bundle, [
      { kind: 'crest' },
      { kind: 'townMapIcon' },
      { kind: 'creatureSprite', id: bundle.creatures[0].id, label: bundle.creatures[0].name },
      { kind: 'creatureSprite', id: bundle.creatures[12].id, label: bundle.creatures[12].name },
    ]);
    return {
      bundle: res.bundle,
      reply: `Generated ${res.updatedCount} custom dark-fantasy SVG artifact(s).`,
      usage: res.usage,
    };
  }

  const instruction = buildStageInstruction(stage, conceptPrompt);
  const turn = await runFactionAdvisorTurn(config, bundle, [], instruction, stage);
  const updated = turn.patch ? applyFactionPatch(bundle, turn.patch) : bundle;
  return {
    bundle: updated,
    reply: turn.reply,
    usage: turn.usage,
  };
}

export async function runFullFactionForge(
  config: AiTokenConfig,
  conceptPrompt: string,
  onProgress?: (ev: StageProgressEvent) => void,
): Promise<{ bundle: CustomFactionBundle; summary: string; totalTokens: number }> {
  if (!isAiTokenReady(config)) {
    onProgress?.({ stage: 'concept', message: 'Synthesizing full faction offline...', progressPct: 50 });
    const bundle = synthesizeFactionFromPrompt(conceptPrompt, conceptPrompt.length);
    onProgress?.({ stage: 'review', message: 'Faction forged and validated!', progressPct: 100 });
    return {
      bundle,
      summary: `Forged "${bundle.meta.name}" offline with 14 creatures, ${bundle.heroes.length} heroes, ${bundle.spells.length} spells, ${bundle.artifacts.length} artifacts, and complete SVG artwork.`,
      totalTokens: 0,
    };
  }

  let current = synthesizeFactionFromPrompt(conceptPrompt, conceptPrompt.length);
  current.conceptPrompt = conceptPrompt;
  let totalTokens = 0;

  const stages: Array<{ stage: BuilderStage; label: string; pct: number }> = [
    { stage: 'concept', label: 'Designing faction lore, colors & realm...', pct: 16 },
    { stage: 'creatures', label: 'Forging 14 creatures (Tiers 1–7)...', pct: 38 },
    { stage: 'heroes', label: 'Recruiting 4 signature heroes...', pct: 56 },
    { stage: 'spells', label: 'Inscribing custom spells & relics...', pct: 72 },
    { stage: 'town', label: 'Blueprinting dwellings & special buildings...', pct: 86 },
  ];

  for (const s of stages) {
    onProgress?.({ stage: s.stage, message: s.label, progressPct: s.pct });
    const res = await runStageGeneration(config, current, s.stage, conceptPrompt);
    current = res.bundle;
    totalTokens += res.usage?.totalTokens ?? 0;
  }

  onProgress?.({ stage: 'visuals', message: 'Authoring emblem, panorama & apex SVG code...', progressPct: 94 });
  try {
    const artRes = await generateSvgArtBatch(config, current, [
      { kind: 'crest' },
      { kind: 'townMapIcon' },
      { kind: 'creatureSprite', id: current.creatures[12].id, label: current.creatures[12].name },
      { kind: 'creatureSprite', id: current.creatures[13].id, label: current.creatures[13].name },
    ]);
    current = artRes.bundle;
    totalTokens += artRes.usage?.totalTokens ?? 0;
  } catch {
    // Keep procedural SVGs if art code batch times out
  }

  onProgress?.({ stage: 'review', message: 'Faction forged and validated!', progressPct: 100 });
  return {
    bundle: current,
    summary: `AI forged "${current.meta.name}" using ${config.model} (${totalTokens ? `${totalTokens} tokens` : 'complete'}). All 14 creatures, heroes, spells, buildings & SVG art are live in the Showcase Room.`,
    totalTokens,
  };
}

// -----------------------------------------------------------------------------
// Optional Gemini Fast Image Generation Upgrade (HD Raster per Artifact)
// -----------------------------------------------------------------------------

async function compressBase64Image(
  base64: string,
  mimeType: string,
  maxWidth: number,
  maxHeight: number,
  preserveAlpha: boolean,
): Promise<string> {
  const fallbackUrl = `data:${mimeType};base64,${base64}`;
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return fallbackUrl;
  }
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width), maxHeight / Math.max(1, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(fallbackUrl);
        ctx.drawImage(img, 0, 0, w, h);
        const outMime = preserveAlpha ? 'image/png' : 'image/webp';
        resolve(canvas.toDataURL(outMime, preserveAlpha ? undefined : 0.84));
      } catch {
        resolve(fallbackUrl);
      }
    };
    img.onerror = () => resolve(fallbackUrl);
    img.src = fallbackUrl;
  });
}

export async function upgradeAssetWithGeminiImage(
  config: AiTokenConfig,
  bundle: CustomFactionBundle,
  target: BuilderArtTarget,
): Promise<CustomFactionBundle> {
  if (config.provider !== 'gemini' || !isAiTokenReady(config)) {
    throw new Error('HD Raster Upgrade requires a Gemini API token.');
  }
  const spec = targetSpecForArt(bundle, target);
  const preserveAlpha = target.kind === 'creatureSprite' || target.kind === 'townMapIcon' || target.kind === 'crest';
  const base = normalizeEndpoint(config.customEndpointUrl, 'https://generativelanguage.googleapis.com');
  const url = base.endsWith('/interactions') ? base : `${base}/v1beta/interactions`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey.trim()) headers['x-goog-api-key'] = config.apiKey.trim();

  const prompt = `Painterly hand-inked dark-fantasy strategy game artwork matching Heroes of Might & Magic III HD aesthetic. ${spec.desc}${preserveAlpha ? ' Isolated centered subject on a clean transparent or flat dark obsidian backdrop, crisp silhouette, no text.' : ' Rich lighting, cinematic atmosphere, no text or UI labels.'}`;

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.imageModel || 'gemini-3.1-flash-lite-image',
      input: prompt,
      store: false,
      response_format: [{ type: 'image' }],
    }),
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Gemini image API error (${res.status}): ${errBody.slice(0, 220) || res.statusText}`);
  }
  const json = (await res.json()) as GeminiInteractionResponse;
  let foundImg: { data: string; mime: string } | null = null;
  for (const step of json.steps ?? []) {
    if (step.type !== 'model_output') continue;
    for (const part of step.content ?? []) {
      if (part.type === 'image' && part.data) {
        foundImg = { data: part.data, mime: part.mime_type || 'image/png' };
      }
    }
  }
  if (!foundImg) {
    throw new Error('Gemini image API did not return an image payload.');
  }

  const maxW = target.kind === 'townPanorama' || target.kind === 'combatArena' ? 1280 : 256;
  const maxH = target.kind === 'townPanorama' || target.kind === 'combatArena' ? 720 : 256;
  const dataUrl = await compressBase64Image(foundImg.data, foundImg.mime, maxW, maxH, preserveAlpha);

  return applyArtAssetToBundle(bundle, target, {
    format: 'image_data_url',
    dataUrl,
    width: spec.width,
    height: spec.height,
    artPrompt: spec.desc,
    generatorNote: `HD Raster via ${config.imageModel || 'gemini-3.1-flash-lite-image'}`,
  });
}
