// =============================================================================
// Custom Faction Builder — Multi-Provider AI Client (Gemini / OpenAI / Offline)
// =============================================================================
// Browser-safe (Node-safe guards on storage, fetch & canvas).
// BYOK tokens are stored ONLY in localStorage (if persistToken) or sessionStorage
// and are NEVER embedded into exported faction bundles or saved games.

import type {
  ArtifactDefinition,
  BuildingDefinition,
  CoreFactionId,
  CreatureDefinition,
  CreatureTier,
  CustomArtAsset,
  CustomFactionBundle,
  HeroTemplate,
  SpellDefinition,
  TerrainType,
} from '../core';
import { applyOfflineEditTurn, parseFactionPrompt, synthesizeFactionFromPrompt } from './offlineSynthesizer';
import { sanitizeSvgMarkup } from './proceduralArt';
import {
  ADVISOR_SYSTEM_PROMPT,
  ART_SVG_SYSTEM_PROMPT,
  buildFullForgePhase1Prompt,
  buildFullForgePhase2Prompt,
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
import { applyFactionPatch, summarizeBundleChanges, validateAndNormalizeFactionBundle } from './validator';

const LS_TOKEN_KEY = 'chroniclz_faction_ai_token_v1';
const SS_TOKEN_KEY = 'chroniclz_faction_ai_token_session_v1';

export const GEMINI_IMAGE_MODEL_CANDIDATES = [
  'gemini-3.1-flash-image-preview',
  'gemini-2.5-flash-image',
  'gemini-2.5-flash-image-preview',
] as const;

export type ArtSheetKind =
  | 'heroes'
  | 'creatures_t1_t4'
  | 'creatures_t5_t7'
  | 'creature_portraits_t1_t4'
  | 'creature_portraits_t5_t7'
  | 'spells_relics'
  | 'icons'
  | 'buildings_t1_t4'
  | 'buildings_t5_special';

export interface SheetRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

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
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : DEFAULT_AI_TOKEN_CONFIG.model,
      imageModel:
        typeof parsed.imageModel === 'string' && parsed.imageModel.trim()
          ? parsed.imageModel.trim()
          : DEFAULT_AI_TOKEN_CONFIG.imageModel,
      customEndpointUrl:
        typeof parsed.customEndpointUrl === 'string' ? parsed.customEndpointUrl.trim() : '',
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
// Gemini generateContent Types & Pure Helpers (Node-safe & Unit-Testable)
// -----------------------------------------------------------------------------

interface GeminiContentPart {
  text?: string;
  inlineData?: { mimeType?: string; data?: string };
  inline_data?: { mime_type?: string; data?: string };
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiContentPart[];
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  error?: { message?: string };
}

function normalizeEndpoint(url: string, fallback: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  return trimmed || fallback;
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

export function buildGeminiJsonPayload(systemInstruction: string, userPrompt: string): Record<string, unknown> {
  return {
    systemInstruction: {
      parts: [{ text: systemInstruction }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: userPrompt }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
    },
  };
}

function extractGeminiCandidateText(resp: GeminiGenerateContentResponse): string {
  const chunks: string[] = [];
  for (const part of resp.candidates?.[0]?.content?.parts ?? []) {
    if (typeof part.text === 'string') chunks.push(part.text);
  }
  return chunks.join('').trim();
}

function extractGeminiCandidateImage(
  resp: GeminiGenerateContentResponse,
): { data: string; mime: string } | null {
  for (const cand of resp.candidates ?? []) {
    for (const part of cand.content?.parts ?? []) {
      const inline = part.inlineData ?? part.inline_data;
      if (inline?.data) {
        const mime =
          ('mimeType' in inline ? inline.mimeType : undefined) ??
          ('mime_type' in inline ? inline.mime_type : undefined) ??
          'image/png';
        return { data: inline.data, mime };
      }
    }
  }
  return null;
}

/**
 * Classifies whether an RGB pixel matches the `#FF00FF` chroma-key backdrop.
 * Pure Node-safe helper reused by client-side BFS cutout & unit tests.
 */
export function classifyChromaPixel(r: number, g: number, b: number): boolean {
  const maxRB = Math.max(r, b);
  const minRB = Math.min(r, b);
  if (r >= 170 && b >= 160 && g <= 105 && minRB - g >= 65) return true;
  const distSq = (r - 255) ** 2 + g ** 2 + (b - 255) ** 2;
  if (distSq <= 125 * 125 && maxRB - g >= 80) return true;
  return false;
}

/**
 * Computes evenly spaced grid cell crop rectangles inside a generated sprite sheet.
 * `trimRatio` insets each cell slightly to avoid stray grid border lines.
 */
export function computeSheetGridRects(
  imgW: number,
  imgH: number,
  cols: number,
  rows: number,
  trimRatio = 0.03,
): SheetRect[] {
  const rects: SheetRect[] = [];
  const cellW = imgW / Math.max(1, cols);
  const cellH = imgH / Math.max(1, rows);
  const padX = cellW * Math.max(0, Math.min(0.2, trimRatio));
  const padY = cellH * Math.max(0, Math.min(0.2, trimRatio));
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      rects.push({
        x: Math.round(col * cellW + padX),
        y: Math.round(row * cellH + padY),
        w: Math.max(1, Math.round(cellW - padX * 2)),
        h: Math.max(1, Math.round(cellH - padY * 2)),
      });
    }
  }
  return rects;
}

// -----------------------------------------------------------------------------
// Provider Dispatch (Gemini :generateContent / OpenAI-Compatible)
// -----------------------------------------------------------------------------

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
      const model = config.model || DEFAULT_AI_TOKEN_CONFIG.model;
      const url = base.includes(':generateContent')
        ? base
        : `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (config.apiKey.trim()) headers['x-goog-api-key'] = config.apiKey.trim();

      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: ctrl.signal,
        body: JSON.stringify(buildGeminiJsonPayload(systemInstruction, userPrompt)),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`Gemini API error (${res.status}): ${errBody.slice(0, 220) || res.statusText}`);
      }
      const json = (await res.json()) as GeminiGenerateContentResponse;
      const text = extractGeminiCandidateText(json);
      if (!text) throw new Error('Gemini returned an empty response.');
      return {
        data: extractJsonObject<T>(text),
        usage: {
          inputTokens: json.usageMetadata?.promptTokenCount,
          outputTokens: json.usageMetadata?.candidatesTokenCount,
          totalTokens: json.usageMetadata?.totalTokenCount,
          model,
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
// Guided Co-Pilot Turn, Stage Generation & Full Forge (JSON data only)
// -----------------------------------------------------------------------------

interface RawAdvisorJson {
  reply?: string;
  suggestedPrompts?: string[];
  patch?: unknown;
  faction?: unknown;
  meta?: unknown;
  creatures?: unknown;
  monsters?: unknown;
  units?: unknown;
  heroes?: unknown;
  spells?: unknown;
  artifacts?: unknown;
  relics?: unknown;
  items?: unknown;
  buildings?: unknown;
  townNames?: unknown;
  designNotes?: unknown;
}

function parseTierNumber(rawTier: unknown): CreatureTier | undefined {
  if (typeof rawTier === 'number' && Number.isFinite(rawTier)) {
    const n = Math.round(rawTier);
    if (n >= 1 && n <= 7) return n as CreatureTier;
  }
  if (typeof rawTier === 'string') {
    const m = rawTier.match(/([1-7])/);
    if (m) return Number(m[1]) as CreatureTier;
  }
  return undefined;
}

/**
 * Normalizes loosely structured LLM JSON patch payloads into a clean `FactionPatch`.
 * Unwraps nested `{ patch: { faction: ... } }` or top-level keys, parses `"Tier 2"` strings,
 * flattens `{ base, upgraded }` creature pairs, and merges partial rosters safely.
 */
export function normalizeAiPatch(
  raw: unknown,
  fallbackBundle?: CustomFactionBundle,
): FactionPatch | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const root = raw as Record<string, unknown>;
  let candidate: Record<string, unknown> = root;
  if (root.patch && typeof root.patch === 'object') {
    candidate = root.patch as Record<string, unknown>;
  }
  if (candidate.faction && typeof candidate.faction === 'object') {
    candidate = { ...candidate, ...(candidate.faction as Record<string, unknown>) };
  }

  const patch: FactionPatch = {};

  // Meta
  const rawMeta = candidate.meta && typeof candidate.meta === 'object'
    ? (candidate.meta as Record<string, unknown>)
    : undefined;
  const metaOut: Record<string, unknown> = rawMeta ? { ...rawMeta } : {};
  if (typeof candidate.factionName === 'string' && !metaOut.name) metaOut.name = candidate.factionName;
  if (typeof candidate.name === 'string' && !metaOut.name) metaOut.name = candidate.name;
  if (typeof candidate.subtitle === 'string' && !metaOut.subtitle) metaOut.subtitle = candidate.subtitle;
  if (typeof candidate.alignment === 'string' && !metaOut.alignment) {
    metaOut.alignment = /evil/i.test(candidate.alignment) ? 'Evil' : 'Good';
  }
  if (typeof candidate.terrain === 'string' && !metaOut.nativeTerrain) {
    metaOut.nativeTerrain = candidate.terrain.toLowerCase() as TerrainType;
  }
  if (typeof candidate.nativeTerrain === 'string' && !metaOut.nativeTerrain) {
    metaOut.nativeTerrain = candidate.nativeTerrain.toLowerCase() as TerrainType;
  }
  if (typeof candidate.description === 'string' && !metaOut.description) {
    metaOut.description = candidate.description;
  }
  if (Object.keys(metaOut).length > 0) {
    patch.meta = metaOut as FactionPatch['meta'];
  }

  if (typeof candidate.designNotes === 'string') patch.designNotes = candidate.designNotes;
  if (typeof candidate.visualTemplate === 'string') patch.visualTemplate = candidate.visualTemplate as CoreFactionId;
  if (typeof candidate.audioTheme === 'string') patch.audioTheme = candidate.audioTheme as CoreFactionId;
  if (Array.isArray(candidate.townNames) && candidate.townNames.length > 0) {
    patch.townNames = candidate.townNames.map(String).filter(Boolean).slice(0, 12);
  }

  // Creatures / monsters / units
  const rawCreatures = candidate.creatures ?? candidate.monsters ?? candidate.units;
  if (Array.isArray(rawCreatures) && rawCreatures.length > 0) {
    const flattened: Partial<CreatureDefinition>[] = [];
    for (let i = 0; i < rawCreatures.length; i++) {
      const entry = rawCreatures[i];
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      // Flatten { tier, base: {...}, upgraded: {...} } shape
      if (rec.base && typeof rec.base === 'object') {
        const pairTier = parseTierNumber(rec.tier ?? rec.level) ?? (Math.min(7, i + 1) as CreatureTier);
        const baseObj = rec.base as Record<string, unknown>;
        flattened.push({
          ...baseObj,
          tier: parseTierNumber(baseObj.tier ?? baseObj.level) ?? pairTier,
          upgraded: false,
        } as Partial<CreatureDefinition>);
        if (rec.upgraded && typeof rec.upgraded === 'object') {
          const upgObj = rec.upgraded as Record<string, unknown>;
          flattened.push({
            ...upgObj,
            tier: parseTierNumber(upgObj.tier ?? upgObj.level) ?? pairTier,
            upgraded: true,
          } as Partial<CreatureDefinition>);
        }
        continue;
      }

      const explicitTier = parseTierNumber(rec.tier ?? rec.level);
      const inferredTier =
        explicitTier ??
        (rawCreatures.length <= 7
          ? (Math.min(7, i + 1) as CreatureTier)
          : (Math.min(7, Math.floor(i / 2) + 1) as CreatureTier));
      const inferredUpg =
        typeof rec.upgraded === 'boolean'
          ? rec.upgraded
          : rawCreatures.length > 7
            ? i % 2 === 1
            : false;
      const unitName = typeof rec.name === 'string' && rec.name.trim()
        ? rec.name.trim()
        : typeof rec.unitName === 'string' && rec.unitName.trim()
          ? rec.unitName.trim()
          : undefined;
      if (!unitName) continue;
      flattened.push({
        ...(rec as Partial<CreatureDefinition>),
        name: unitName,
        tier: inferredTier,
        upgraded: inferredUpg,
      });
    }

    if (flattened.length > 0) {
      if (fallbackBundle?.creatures?.length === 14 && flattened.length < 14) {
        const merged = fallbackBundle.creatures.map((base) => {
          const match = flattened.find(
            (f) => f.tier === base.tier && Boolean(f.upgraded) === Boolean(base.upgraded),
          );
          if (!match) return base;
          return {
            ...base,
            ...match,
            id: base.id,
            cost: match.cost ? { ...base.cost, ...match.cost } : base.cost,
            abilities: Array.isArray(match.abilities) ? match.abilities : base.abilities,
          };
        });
        patch.creatures = merged;
      } else {
        patch.creatures = flattened as CreatureDefinition[];
      }
    }
  }

  // Heroes
  if (Array.isArray(candidate.heroes) && candidate.heroes.length > 0) {
    const heroes = candidate.heroes
      .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
      .map((h) => ({
        ...h,
        name: typeof h.name === 'string' ? h.name.trim() : typeof h.heroName === 'string' ? h.heroName.trim() : undefined,
      }))
      .filter((h) => Boolean(h.name));
    if (heroes.length > 0) {
      patch.heroes = heroes as unknown as HeroTemplate[];
    }
  }

  // Spells (accept title / spellName aliases)
  if (Array.isArray(candidate.spells)) {
    const spells = candidate.spells
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s) => ({
        ...s,
        name:
          typeof s.name === 'string' && s.name.trim()
            ? s.name.trim()
            : typeof s.title === 'string' && s.title.trim()
              ? s.title.trim()
              : typeof s.spellName === 'string' && s.spellName.trim()
                ? s.spellName.trim()
                : undefined,
      }))
      .filter((s) => Boolean(s.name));
    if (spells.length > 0) {
      patch.spells = spells as unknown as SpellDefinition[];
    }
  }

  // Artifacts / relics / items
  const rawArtifacts = candidate.artifacts ?? candidate.relics ?? candidate.items;
  if (Array.isArray(rawArtifacts)) {
    const artifacts = rawArtifacts
      .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
      .map((a) => ({
        ...a,
        name:
          typeof a.name === 'string' && a.name.trim()
            ? a.name.trim()
            : typeof a.title === 'string' && a.title.trim()
              ? a.title.trim()
              : undefined,
      }))
      .filter((a) => Boolean(a.name));
    if (artifacts.length > 0) {
      patch.artifacts = artifacts as unknown as ArtifactDefinition[];
    }
  }

  // Buildings
  if (Array.isArray(candidate.buildings) && candidate.buildings.length > 0) {
    patch.buildings = candidate.buildings.filter(
      (b): b is BuildingDefinition => Boolean(b && typeof b === 'object'),
    );
  }

  return Object.keys(patch).length > 0 ? patch : undefined;
}

function looksLikeNewFactionPrompt(message: string, currentFactionName: string): boolean {
  const parsed = parseFactionPrompt(message);
  if (!parsed.hasCustomElements) return false;
  const differsInName =
    parsed.hasExplicitName &&
    parsed.name.trim().toLowerCase() !== currentFactionName.trim().toLowerCase();
  const multiElementCount =
    (parsed.extractedCreatures.length > 0 ? 1 : 0) +
    (Object.keys(parsed.pinnedTierCreatures).length > 0 ? 1 : 0) +
    (parsed.extractedHeroes.length > 0 ? 1 : 0) +
    (parsed.extractedSpells.length > 0 ? 1 : 0);
  return differsInName || multiElementCount >= 2;
}

export async function runFactionAdvisorTurn(
  config: AiTokenConfig,
  bundle: CustomFactionBundle,
  history: BuilderChatMessage[],
  userMessage: string,
  activeStage: BuilderStage,
): Promise<AdvisorTurnResult> {
  if (!isAiTokenReady(config)) {
    return applyOfflineEditTurn(bundle, userMessage, activeStage);
  }

  const creatingNewFaction = looksLikeNewFactionPrompt(userMessage, bundle.meta.name);
  const recentTranscript = creatingNewFaction
    ? ''
    : history
        .slice(-6)
        .map((m) => `${m.role.toUpperCase()}: ${m.text}`)
        .join('\n');

  const prompt = creatingNewFaction
    ? [
        `USER IS CREATING A BRAND-NEW FACTION — ignore any previous faction and return a COMPLETE patch (meta, 14 creatures, heroes, spells, artifacts, buildings) for this new faction.`,
        `USER REQUEST:\n${userMessage}`,
      ].join('\n\n')
    : [
        `ACTIVE STAGE: ${activeStage}`,
        summarizeBundleForAi(bundle),
        recentTranscript ? `RECENT CONVERSATION:\n${recentTranscript}` : '',
        `USER REQUEST:\n${userMessage}`,
      ]
        .filter(Boolean)
        .join('\n\n');

  const res = await runFactionAiJson<RawAdvisorJson>(config, ADVISOR_SYSTEM_PROMPT, prompt, 75000);
  const baseForMerge = creatingNewFaction
    ? synthesizeFactionFromPrompt(userMessage, userMessage.length)
    : bundle;

  const rawPatchCandidate =
    res.data.patch && typeof res.data.patch === 'object' ? res.data.patch : res.data;
  const aiPatch = normalizeAiPatch(rawPatchCandidate, baseForMerge);
  const suggestedPrompts = Array.isArray(res.data.suggestedPrompts)
    ? res.data.suggestedPrompts.slice(0, 3).map(String)
    : [];

  if (creatingNewFaction) {
    const merged = aiPatch ? applyFactionPatch(baseForMerge, aiPatch) : baseForMerge;
    const summary = summarizeBundleChanges(null, merged);
    const fallbackNote = aiPatch
      ? ''
      : ' (Note: AI returned notes without JSON changes, so Local Forge built your requested faction directly.)';
    return {
      reply: `${res.data.reply || `Forged "${merged.meta.name}".`}${fallbackNote}`,
      suggestedPrompts: suggestedPrompts.length
        ? suggestedPrompts
        : ['Make Tier 7 a flying dragon with dragon breath', 'Shift colors to emerald and antique gold', 'Give heroes stronger starting armies'],
      patch: merged,
      appliedSummary: summary,
      replaceBundle: true,
      usage: res.usage,
    };
  }

  if (aiPatch) {
    const next = applyFactionPatch(bundle, aiPatch);
    const summary = summarizeBundleChanges(bundle, next);
    if (summary.length > 0) {
      return {
        reply: res.data.reply || 'Updated your faction design.',
        suggestedPrompts,
        patch: aiPatch,
        appliedSummary: summary,
        usage: res.usage,
      };
    }
  }

  // Empty-patch guard: ensure Showcase never silently ignores user input!
  const offlineFallback = applyOfflineEditTurn(bundle, userMessage, activeStage);
  if (offlineFallback.patch) {
    return {
      ...offlineFallback,
      reply: `${res.data.reply ? `${res.data.reply} ` : ''}(Applied structured changes via Local Forge so the Showcase reflects your request.)`,
      suggestedPrompts: suggestedPrompts.length ? suggestedPrompts : offlineFallback.suggestedPrompts,
      usage: res.usage,
    };
  }

  return {
    reply: res.data.reply || 'No changes were applied. Try naming specific creatures, heroes, spells, or colors to update.',
    suggestedPrompts: suggestedPrompts.length ? suggestedPrompts : offlineFallback.suggestedPrompts,
    usage: res.usage,
  };
}

interface RawArtBatchJson {
  assets?: Array<{ key: string; width: number; height: number; svg: string; note?: string }>;
}

function extractVisualThemeSnippet(bundle: CustomFactionBundle): string {
  const name = bundle.meta.name.trim();
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rawSource = (bundle.conceptPrompt ?? '').trim();
  if (rawSource) {
    const sentences = rawSource
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const kept: string[] = [];
    for (const s of sentences) {
      if (escaped && new RegExp(`^(?:the\\s+)?${escaped}\\s+faction\\.?$`, 'i').test(s)) continue;
      if (/^faction\s*(?:name)?\s*[:=-]/i.test(s)) continue;
      if (/^(?:monsters?|creatures?|units?|troops?|roster|army)\s*(?:include|are|featuring|:|-)/i.test(s)) continue;
      if (/^(?:final\s+tier|tier\s*[1-7])\s*(?:monster|creature|unit)?/i.test(s)) continue;
      if (/^(?:(?:one|two|three|four|five|six|seven|eight|\d+)\s+)?heroes?\b/i.test(s)) continue;
      if (/^(?:spells?|another\s+spell|also\s+(?:a\s+)?spell)\b/i.test(s)) continue;
      if (/^(?:artifacts?|relics?|items?)\s*(?:include|are|featuring|:|-)/i.test(s)) continue;
      if (/^this\s+is\s+a\s+(?:good|evil)\s+faction\b/i.test(s)) continue;
      if (/^normally\s+dwelling\s+in\b/i.test(s)) continue;
      if (/^[A-Za-z][A-Za-z0-9'-]+(?:\s*(?:,|and)\s*[A-Za-z][A-Za-z0-9'-]+)*\.?$/i.test(s) && s.split(/\s+/).length <= 5) continue;
      const cleaned = s
        .replace(/^(?:the\s+)?[A-Za-z][A-Za-z0-9\s'-]{1,28}\s+faction\.\s*/i, '')
        .replace(/^(?:this\s+faction\s+(?:represents|is(?:\s+about)?)|a\s+faction\s+(?:of|about))\s+/i, '')
        .replace(/\s*\byou\s+name(?:\s+it)?\.?$/i, '')
        .replace(/[.!?]+$/, '')
        .trim();
      if (cleaned.length >= 6) kept.push(cleaned);
    }
    const joined = kept.join('; ').replace(/\s+/g, ' ').trim();
    if (joined) {
      return joined.length > 140 ? `${joined.slice(0, 140).replace(/\s+\S*$/, '')}` : joined;
    }
  }
  const fallbackDesc = (bundle.meta.description ?? '').trim();
  if (fallbackDesc) {
    return fallbackDesc.length > 140 ? fallbackDesc.slice(0, 140).replace(/\s+\S*$/, '') : fallbackDesc;
  }
  return bundle.meta.subtitle || `${bundle.meta.alignment} ${bundle.meta.nativeTerrain} faction`;
}

function isLegacySynthesizerNotes(notes: string | undefined): boolean {
  return Boolean(notes && /^Synthesized locally directly from your prompt/i.test(notes.trim()));
}

function targetSpecForArt(
  bundle: CustomFactionBundle,
  target: BuilderArtTarget,
): { key: string; width: number; height: number; desc: string; aspectRatio: string } {
  const theme = extractVisualThemeSnippet(bundle);
  const mood =
    bundle.meta.alignment === 'Evil'
      ? 'brooding dark-fantasy'
      : 'determined heroic painterly fantasy';
  const factionTag = `"${bundle.meta.name}" (${bundle.meta.subtitle}; theme: ${theme})`;
  switch (target.kind) {
    case 'crest':
      return {
        key: 'crest',
        width: 256,
        height: 256,
        aspectRatio: '1:1',
        desc: `Heraldic shield crest emblem for ${factionTag}. Incorporate distinctive visual motifs from "${theme}" (NOT a generic medieval shield). Palette: ${bundle.meta.accentHex} primary, ${bundle.meta.secondaryHex} secondary, ${bundle.meta.alignment} ${bundle.meta.nativeTerrain} tone.`,
      };
    case 'townPanorama':
      return {
        key: 'townPanorama',
        width: 1536,
        height: 864,
        aspectRatio: '16:9',
        desc: `Wide painterly town skyline panorama for ${factionTag} built on ${bundle.meta.nativeTerrain} terrain. Architecture, banners, and landmarks unmistakably reflect "${theme}". Dramatic lighting, palette ${bundle.meta.accentHex} and ${bundle.meta.secondaryHex}.`,
      };
    case 'townMapIcon':
      return {
        key: 'townMapIcon',
        width: 256,
        height: 256,
        aspectRatio: '1:1',
        desc: `3/4 isometric fortress/town map icon cutout for ${factionTag} on ${bundle.meta.nativeTerrain}. Architecture and emblems unmistakably reflect "${theme}". Palette ${bundle.meta.accentHex} / ${bundle.meta.secondaryHex}, warm top-left key light, slate shadows, no ground grass skirt.`,
      };
    case 'combatArena':
      return {
        key: 'combatArena',
        width: 1536,
        height: 864,
        aspectRatio: '16:9',
        desc: `Atmospheric battlefield arena horizon & ground for ${factionTag} on ${bundle.meta.nativeTerrain} terrain. Distant town landmarks and props reflect "${theme}", painted fantasy sky, palette ${bundle.meta.accentHex} / ${bundle.meta.secondaryHex}.`,
      };
    case 'creatureSprite': {
      const c = bundle.creatures.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 256,
        height: 256,
        aspectRatio: '1:1',
        desc: `Full-body painted fantasy creature battle sprite facing RIGHT for ${factionTag}: "${c?.name ?? target.label}" (Tier ${c?.tier ?? 1}${c?.upgraded ? ' Upgraded' : ''}, abilities: ${c?.abilities.join(', ') || 'none'}). ${c?.description ?? ''} Gear, colors (${bundle.meta.accentHex}/${bundle.meta.secondaryHex}), and attire match "${theme}".`,
      };
    }
    case 'creaturePortrait': {
      const c = bundle.creatures.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 256,
        height: 256,
        aspectRatio: '1:1',
        desc: `Ornate framed ${mood} creature bust portrait of "${c?.name ?? target.label}" from ${factionTag} (Tier ${c?.tier ?? 1}${c?.upgraded ? ' Upgraded' : ''}). ${c?.description ?? ''} Styled with "${theme}" motifs inside a matching ${bundle.meta.accentHex} metallic frame.`,
      };
    }
    case 'heroPortrait': {
      const h = bundle.heroes.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 256,
        height: 256,
        aspectRatio: '1:1',
        desc: `Painterly ${mood} hero bust portrait of "${h?.name ?? target.label}" — ${h?.title ?? ''} (${h?.heroClassLabel ?? h?.heroClass ?? 'champion'}) from ${factionTag}. ${h?.biography ?? ''} Specialty: ${h?.specialty.label ?? 'command'}. Outfit, emblems, and lighting evoke "${theme}" in palette ${h?.portraitPalette.join(', ') ?? bundle.meta.accentHex}.`,
      };
    }
    case 'spellIcon': {
      const s = bundle.spells.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 128,
        height: 128,
        aspectRatio: '1:1',
        desc: `Square painted arcane spellbook emblem icon for "${s?.name ?? target.label}" (${s?.school ?? 'water'} magic) of ${factionTag}. ${s?.description ?? ''} Iconography visually blends ${theme} motifs with ${bundle.meta.accentHex} energy.`,
      };
    }
    case 'buildingIcon': {
      const b = bundle.buildings.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 128,
        height: 128,
        aspectRatio: '1:1',
        desc: `Painted architectural building icon for "${b?.name ?? target.label}" in ${factionTag} (${b?.description ?? ''}). ${bundle.meta.nativeTerrain} architecture, banners, and colors (${bundle.meta.accentHex}/${bundle.meta.secondaryHex}) reflect "${theme}".`,
      };
    }
    case 'artifactIcon': {
      const a = bundle.artifacts.find((x) => x.id === target.id);
      return {
        key: target.id,
        width: 128,
        height: 128,
        aspectRatio: '1:1',
        desc: `Glowing painted ${a?.rarity ?? 'major'} relic icon for "${a?.name ?? target.label}" (${a?.slotType ?? 'misc'}) of ${factionTag}. ${a?.description ?? ''} Craftsmanship and emblem reflect "${theme}" in ${bundle.meta.accentHex}/${bundle.meta.secondaryHex}.`,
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

export function clearArtAssetFromBundle(
  bundle: CustomFactionBundle,
  target: BuilderArtTarget,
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
      delete assets.crest;
      break;
    case 'townPanorama':
      delete assets.townPanorama;
      break;
    case 'townMapIcon':
      delete assets.townMapIcon;
      break;
    case 'combatArena':
      delete assets.combatArena;
      break;
    case 'creatureSprite':
      delete assets.creatureSprites[target.id];
      break;
    case 'creaturePortrait':
      delete assets.creaturePortraits[target.id];
      break;
    case 'heroPortrait':
      delete assets.heroPortraits[target.id];
      break;
    case 'spellIcon':
      delete assets.spellIcons[target.id];
      break;
    case 'buildingIcon':
      delete assets.buildingIcons[target.id];
      break;
    case 'artifactIcon':
      delete assets.artifactIcons[target.id];
      break;
  }
  return { ...bundle, assets, updatedAt: new Date().toISOString() };
}

export function buildFactionCohesionBrief(
  bundle: CustomFactionBundle,
  customArtDirection?: string,
): string {
  const rawDir = (customArtDirection ?? bundle.designNotes ?? '').trim();
  const dir = isLegacySynthesizerNotes(rawDir) ? '' : rawDir;
  const theme = extractVisualThemeSnippet(bundle);
  const desc = (bundle.meta.description ?? '').trim();
  const base = `Faction visual identity: "${bundle.meta.name}" (${bundle.meta.subtitle}), ${bundle.meta.alignment} alignment, homeland ${bundle.meta.nativeTerrain}, primary color ${bundle.meta.accentHex}, secondary color ${bundle.meta.secondaryHex}. Core theme: ${theme}.${desc ? ` Lore: ${desc.slice(0, 180)}` : ''}`;
  return dir ? `${base} Art direction: ${dir}` : base;
}

export interface ArtPromptPreview {
  title: string;
  scopeLabel: string;
  defaultPrompt: string;
  aspectRatio: string;
  preserveAlpha: boolean;
  affectedItems: Array<{ target: BuilderArtTarget; label: string }>;
}

export function getDefaultArtPrompt(
  bundle: CustomFactionBundle,
  target: BuilderArtTarget,
): ArtPromptPreview {
  const spec = targetSpecForArt(bundle, target);
  const preserveAlpha =
    target.kind === 'creatureSprite' ||
    target.kind === 'townMapIcon' ||
    target.kind === 'crest';
  const titleMap: Record<BuilderArtTarget['kind'], string> = {
    crest: 'Faction Crest',
    townPanorama: 'Town Panorama',
    townMapIcon: 'Town Map Icon',
    combatArena: 'Combat Arena',
    creatureSprite: `${'label' in target ? target.label : 'Creature'} — Battle Sprite`,
    creaturePortrait: `${'label' in target ? target.label : 'Creature'} — Portrait`,
    heroPortrait: `${'label' in target ? target.label : 'Hero'} — Portrait`,
    spellIcon: `${'label' in target ? target.label : 'Spell'} — Icon`,
    buildingIcon: `${'label' in target ? target.label : 'Building'} — Icon`,
    artifactIcon: `${'label' in target ? target.label : 'Relic'} — Icon`,
  };
  return {
    title: titleMap[target.kind],
    scopeLabel: 'Updates 1 Asset · 1 API Call',
    defaultPrompt: spec.desc,
    aspectRatio: spec.aspectRatio,
    preserveAlpha,
    affectedItems: [{ target, label: titleMap[target.kind] }],
  };
}

export interface ArtSheetPreviewSpec {
  title: string;
  apiCalls: number;
  scopeLabel: string;
  affectedItems: Array<{ target: BuilderArtTarget; label: string; kind: ArtSheetKind }>;
  defaultPrompt: string;
}

function getEntriesForSheetKind(
  bundle: CustomFactionBundle,
  kind: ArtSheetKind,
): {
  cols: number;
  rows: number;
  aspectRatio: string;
  preserveAlpha: boolean;
  anchorCategory: 'portrait' | 'creature' | 'town' | 'arena' | 'icon';
  entries: Array<{ target: BuilderArtTarget; label: string }>;
} {
  const shortTheme = extractVisualThemeSnippet(bundle);
  const mood =
    bundle.meta.alignment === 'Evil'
      ? 'brooding dark-fantasy bust portrait, no smiling'
      : 'determined heroic painterly fantasy bust portrait';

  if (kind === 'heroes') {
    return {
      cols: 2,
      rows: 2,
      aspectRatio: '1:1',
      preserveAlpha: false,
      anchorCategory: 'portrait',
      entries: bundle.heroes.slice(0, 4).map((h) => ({
        target: { kind: 'heroPortrait', id: h.id, label: h.name },
        label: `${h.name} (${h.title}, ${h.heroClassLabel ?? h.heroClass}, specialty: ${h.specialty.label}, ${mood})`,
      })),
    };
  }
  if (kind === 'creatures_t1_t4') {
    return {
      cols: 4,
      rows: 2,
      aspectRatio: '16:9',
      preserveAlpha: true,
      anchorCategory: 'creature',
      entries: bundle.creatures
        .filter((c) => c.tier >= 1 && c.tier <= 4)
        .slice(0, 8)
        .map((c) => ({
          target: { kind: 'creatureSprite', id: c.id, label: c.name },
          label: `T${c.tier}${c.upgraded ? '+' : ''} ${c.name} (full-body creature facing RIGHT, ${c.abilities.join('/') || 'melee'})`,
        })),
    };
  }
  if (kind === 'creatures_t5_t7') {
    return {
      cols: 3,
      rows: 2,
      aspectRatio: '3:2',
      preserveAlpha: true,
      anchorCategory: 'creature',
      entries: bundle.creatures
        .filter((c) => c.tier >= 5 && c.tier <= 7)
        .slice(0, 6)
        .map((c) => ({
          target: { kind: 'creatureSprite', id: c.id, label: c.name },
          label: `T${c.tier}${c.upgraded ? '+' : ''} ${c.name} (full-body creature facing RIGHT, ${c.abilities.join('/') || 'elite'})`,
        })),
    };
  }
  if (kind === 'creature_portraits_t1_t4') {
    return {
      cols: 4,
      rows: 2,
      aspectRatio: '16:9',
      preserveAlpha: false,
      anchorCategory: 'portrait',
      entries: bundle.creatures
        .filter((c) => c.tier >= 1 && c.tier <= 4)
        .slice(0, 8)
        .map((c) => ({
          target: { kind: 'creaturePortrait', id: c.id, label: c.name },
          label: `T${c.tier}${c.upgraded ? '+' : ''} ${c.name} bust portrait (${mood}, ${bundle.meta.accentHex} frame)`,
        })),
    };
  }
  if (kind === 'creature_portraits_t5_t7') {
    return {
      cols: 3,
      rows: 2,
      aspectRatio: '3:2',
      preserveAlpha: false,
      anchorCategory: 'portrait',
      entries: bundle.creatures
        .filter((c) => c.tier >= 5 && c.tier <= 7)
        .slice(0, 6)
        .map((c) => ({
          target: { kind: 'creaturePortrait', id: c.id, label: c.name },
          label: `T${c.tier}${c.upgraded ? '+' : ''} ${c.name} bust portrait (${mood}, ${bundle.meta.accentHex} frame)`,
        })),
    };
  }
  if (kind === 'spells_relics') {
    const entries = [
      ...bundle.spells.map((s) => ({
        target: { kind: 'spellIcon' as const, id: s.id, label: s.name },
        label: `Spell icon: ${s.name} (${s.school} magic — ${s.description.slice(0, 72)})`,
      })),
      ...bundle.artifacts.map((a) => ({
        target: { kind: 'artifactIcon' as const, id: a.id, label: a.name },
        label: `Relic icon: ${a.name} (${a.slotType} — ${a.description.slice(0, 72)})`,
      })),
    ].slice(0, 10);
    const rows = entries.length <= 2 ? 1 : 2;
    const cols = Math.max(2, Math.ceil(entries.length / rows));
    const aspectRatio = cols / rows >= 1.5 ? '16:9' : cols / rows >= 1.3 ? '3:2' : '1:1';
    return {
      cols,
      rows,
      aspectRatio,
      preserveAlpha: false,
      anchorCategory: 'icon',
      entries,
    };
  }
  if (kind === 'buildings_t1_t4') {
    const entries = bundle.buildings
      .filter((b) => b.category === 'dwelling' && (b.dwellingTier ?? 1) >= 1 && (b.dwellingTier ?? 1) <= 4)
      .slice(0, 8)
      .map((b) => ({
        target: { kind: 'buildingIcon' as const, id: b.id, label: b.name },
        label: `Building icon: ${b.name} (${b.description.slice(0, 72)})`,
      }));
    return {
      cols: 4,
      rows: 2,
      aspectRatio: '16:9',
      preserveAlpha: false,
      anchorCategory: 'town',
      entries,
    };
  }
  if (kind === 'buildings_t5_special') {
    const entries = [
      ...bundle.buildings.filter((b) => b.category === 'dwelling' && (b.dwellingTier ?? 1) >= 5),
      ...bundle.buildings.filter((b) => b.category === 'special'),
    ]
      .slice(0, 10)
      .map((b) => ({
        target: { kind: 'buildingIcon' as const, id: b.id, label: b.name },
        label: `Building icon: ${b.name} (${b.description.slice(0, 72)})`,
      }));
    return {
      cols: entries.length > 8 ? 5 : 4,
      rows: 2,
      aspectRatio: '16:9',
      preserveAlpha: false,
      anchorCategory: 'town',
      entries,
    };
  }
  return {
    cols: 2,
    rows: 2,
    aspectRatio: '1:1',
    preserveAlpha: true,
    anchorCategory: 'icon',
    entries: [
      {
        target: { kind: 'crest' },
        label: `Heraldic shield crest for ${bundle.meta.name} (${bundle.meta.accentHex}/${bundle.meta.secondaryHex})`,
      },
      {
        target: { kind: 'townMapIcon' },
        label: `3/4 isometric town map icon for ${bundle.meta.name} on ${bundle.meta.nativeTerrain}`,
      },
      ...(bundle.spells[0]
        ? [{
            target: { kind: 'spellIcon' as const, id: bundle.spells[0].id, label: bundle.spells[0].name },
            label: `Spell emblem: ${bundle.spells[0].name} (${bundle.spells[0].description.slice(0, 72)})`,
          }]
        : []),
      ...(bundle.artifacts[0]
        ? [{
            target: { kind: 'artifactIcon' as const, id: bundle.artifacts[0].id, label: bundle.artifacts[0].name },
            label: `Relic icon: ${bundle.artifacts[0].name} (${bundle.artifacts[0].description.slice(0, 72)})`,
          }]
        : []),
    ],
  };
}

function sheetTitleForKind(kind: ArtSheetKind): string {
  switch (kind) {
    case 'heroes':
      return 'Hero Portraits Sheet';
    case 'icons':
      return 'Icons Sheet (Crest, Map Icon, Spell #1, Relic #1)';
    case 'creatures_t1_t4':
      return 'Creatures T1–T4 Sprite Sheet';
    case 'creatures_t5_t7':
      return 'Creatures T5–T7 Sprite Sheet';
    case 'creature_portraits_t1_t4':
      return 'Creature Portraits T1–T4 Sheet';
    case 'creature_portraits_t5_t7':
      return 'Creature Portraits T5–T7 Sheet';
    case 'spells_relics':
      return 'All Spells & Relics Icons Sheet';
    case 'buildings_t1_t4':
      return 'Town Dwellings T1–T4 Sheet';
    case 'buildings_t5_special':
      return 'Town Dwellings T5–T7 & Specials Sheet';
  }
}

export function splitMultiSheetPrompt(customPrompt: string, kinds: ArtSheetKind[]): string[] {
  if (kinds.length <= 1) return [customPrompt];
  const headerRe = /^===\s*Sheet\s+\d+[^\n]*===\s*$/gim;
  const matches = [...customPrompt.matchAll(headerRe)];
  if (matches.length !== kinds.length) {
    return kinds.map(() => customPrompt);
  }
  const leadingHeader = customPrompt.slice(0, matches[0].index ?? 0).trim();
  return matches.map((m, idx) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = idx + 1 < matches.length ? (matches[idx + 1].index ?? customPrompt.length) : customPrompt.length;
    const body = customPrompt.slice(start, end).trim();
    if (!body) return customPrompt;
    return leadingHeader ? `${leadingHeader}\n${body}` : body;
  });
}

export function getArtSheetPreviewSpec(
  bundle: CustomFactionBundle,
  kinds: ArtSheetKind[],
): ArtSheetPreviewSpec {
  const affectedItems: Array<{ target: BuilderArtTarget; label: string; kind: ArtSheetKind }> = [];
  const shortTheme = extractVisualThemeSnippet(bundle);
  const promptLines: string[] = [`Theme (${bundle.meta.name}): ${shortTheme}`];
  for (let sIdx = 0; sIdx < kinds.length; sIdx++) {
    const k = kinds[sIdx];
    const { cols, entries } = getEntriesForSheetKind(bundle, k);
    if (kinds.length > 1) {
      promptLines.push(`=== Sheet ${sIdx + 1}: ${sheetTitleForKind(k)} ===`);
    }
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const displayLabel = 'label' in e.target
        ? e.target.label
        : e.target.kind === 'crest'
          ? 'Faction Crest'
          : 'Town Map Icon';
      affectedItems.push({ target: e.target, label: displayLabel, kind: k });
      promptLines.push(`Cell ${i + 1} (row ${Math.floor(i / cols) + 1}, col ${(i % cols) + 1}): ${e.label}`);
    }
  }
  const apiCalls = kinds.length;
  const title =
    kinds.length === 1
      ? sheetTitleForKind(kinds[0])
      : kinds.includes('buildings_t1_t4') && kinds.includes('buildings_t5_special')
        ? 'All Town Buildings (2 Sheets)'
        : kinds.includes('creature_portraits_t1_t4') && kinds.includes('creature_portraits_t5_t7')
          ? 'All 14 Creature Portraits (2 Sheets)'
          : 'All 14 Creature Sprites (2 Sheets)';

  return {
    title,
    apiCalls,
    scopeLabel: `Updates ${affectedItems.length} Asset${affectedItems.length === 1 ? '' : 's'} · ${apiCalls} API Call${apiCalls === 1 ? '' : 's'}`,
    affectedItems,
    defaultPrompt: promptLines.join('\n'),
  };
}

export type BulkArtGroupId =
  | 'crest'
  | 'townPanorama'
  | 'townMapIcon'
  | 'combatArena'
  | 'creatureSprites'
  | 'creaturePortraits'
  | 'heroPortraits'
  | 'spellsRelics'
  | 'townBuildings';

export interface BulkArtGroupSummary {
  id: BulkArtGroupId;
  label: string;
  totalAssets: number;
  existingCustomCount: number;
  callCount: number;
}

export type BulkArtStep =
  | { groupId: BulkArtGroupId; label: string; mode: 'single'; target: BuilderArtTarget; assetCount: 1 }
  | { groupId: BulkArtGroupId; label: string; mode: 'sheet'; sheetKind: ArtSheetKind; assetCount: number };

export const ALL_BULK_ART_GROUP_IDS: BulkArtGroupId[] = [
  'crest',
  'townPanorama',
  'townMapIcon',
  'combatArena',
  'creatureSprites',
  'creaturePortraits',
  'heroPortraits',
  'spellsRelics',
  'townBuildings',
];

function hasCustomArtForTarget(bundle: CustomFactionBundle, target: BuilderArtTarget): boolean {
  switch (target.kind) {
    case 'crest':
      return Boolean(bundle.assets.crest);
    case 'townPanorama':
      return Boolean(bundle.assets.townPanorama);
    case 'townMapIcon':
      return Boolean(bundle.assets.townMapIcon);
    case 'combatArena':
      return Boolean(bundle.assets.combatArena);
    case 'creatureSprite':
      return Boolean(bundle.assets.creatureSprites[target.id]);
    case 'creaturePortrait':
      return Boolean(bundle.assets.creaturePortraits[target.id]);
    case 'heroPortrait':
      return Boolean(bundle.assets.heroPortraits[target.id]);
    case 'spellIcon':
      return Boolean(bundle.assets.spellIcons[target.id]);
    case 'buildingIcon':
      return Boolean(bundle.assets.buildingIcons[target.id]);
    case 'artifactIcon':
      return Boolean(bundle.assets.artifactIcons[target.id]);
  }
}

function getBulkStepsForGroup(bundle: CustomFactionBundle, groupId: BulkArtGroupId): BulkArtStep[] {
  const sheetStep = (label: string, sheetKind: ArtSheetKind): BulkArtStep[] => {
    const count = getEntriesForSheetKind(bundle, sheetKind).entries.length;
    return count > 0 ? [{ groupId, label, mode: 'sheet', sheetKind, assetCount: count }] : [];
  };
  switch (groupId) {
    case 'crest':
      return [{ groupId, label: 'Faction Crest', mode: 'single', target: { kind: 'crest' }, assetCount: 1 }];
    case 'townPanorama':
      return [{ groupId, label: 'Town Panorama', mode: 'single', target: { kind: 'townPanorama' }, assetCount: 1 }];
    case 'townMapIcon':
      return [{ groupId, label: 'Town Map Icon', mode: 'single', target: { kind: 'townMapIcon' }, assetCount: 1 }];
    case 'combatArena':
      return [{ groupId, label: 'Combat Arena', mode: 'single', target: { kind: 'combatArena' }, assetCount: 1 }];
    case 'creatureSprites':
      return [
        ...sheetStep('Creature Sprites T1–T4', 'creatures_t1_t4'),
        ...sheetStep('Creature Sprites T5–T7', 'creatures_t5_t7'),
      ];
    case 'creaturePortraits':
      return [
        ...sheetStep('Creature Portraits T1–T4', 'creature_portraits_t1_t4'),
        ...sheetStep('Creature Portraits T5–T7', 'creature_portraits_t5_t7'),
      ];
    case 'heroPortraits':
      return sheetStep('Hero Portraits', 'heroes');
    case 'spellsRelics':
      return sheetStep('Spells & Relics Icons', 'spells_relics');
    case 'townBuildings':
      return [
        ...sheetStep('Town Dwellings T1–T4', 'buildings_t1_t4'),
        ...sheetStep('Town Dwellings T5–T7 & Specials', 'buildings_t5_special'),
      ];
  }
}

export function getBulkArtGroupSummaries(bundle: CustomFactionBundle): BulkArtGroupSummary[] {
  const labelMap: Record<BulkArtGroupId, string> = {
    crest: 'Faction Crest (Anchor)',
    townPanorama: 'Town Panorama (Anchor)',
    townMapIcon: 'Town Map Icon',
    combatArena: 'Combat Arena',
    creatureSprites: 'All 14 Creature Sprites',
    creaturePortraits: 'All 14 Creature Portraits',
    heroPortraits: 'Hero Portraits',
    spellsRelics: 'Spells & Relics Icons',
    townBuildings: 'All Town Buildings',
  };
  return ALL_BULK_ART_GROUP_IDS.map((id) => {
    const steps = getBulkStepsForGroup(bundle, id);
    let totalAssets = 0;
    let existingCustomCount = 0;
    for (const s of steps) {
      if (s.mode === 'single') {
        totalAssets += 1;
        if (hasCustomArtForTarget(bundle, s.target)) existingCustomCount += 1;
      } else {
        const entries = getEntriesForSheetKind(bundle, s.sheetKind).entries;
        totalAssets += entries.length;
        existingCustomCount += entries.filter((e) => hasCustomArtForTarget(bundle, e.target)).length;
      }
    }
    return { id, label: labelMap[id], totalAssets, existingCustomCount, callCount: steps.length };
  });
}

export function buildBulkArtGenerationPlan(
  bundle: CustomFactionBundle,
  selectedGroupIds: BulkArtGroupId[],
  opts?: { skipExisting?: boolean },
): { steps: BulkArtStep[]; totalAssets: number; totalCalls: number } {
  const selected = new Set(selectedGroupIds);
  // Always run crest and townPanorama first so later calls inherit them as visual anchors
  const orderedGroups = ALL_BULK_ART_GROUP_IDS.filter((id) => selected.has(id));
  const steps: BulkArtStep[] = [];
  let totalAssets = 0;

  for (const gId of orderedGroups) {
    for (const step of getBulkStepsForGroup(bundle, gId)) {
      if (opts?.skipExisting) {
        if (step.mode === 'single') {
          if (hasCustomArtForTarget(bundle, step.target)) continue;
        } else {
          const entries = getEntriesForSheetKind(bundle, step.sheetKind).entries;
          if (entries.length > 0 && entries.every((e) => hasCustomArtForTarget(bundle, e.target))) {
            continue;
          }
        }
      }
      steps.push(step);
      totalAssets += step.assetCount;
    }
  }

  return { steps, totalAssets, totalCalls: steps.length };
}

export async function generateSvgArtBatch(
  config: AiTokenConfig,
  bundle: CustomFactionBundle,
  targets: BuilderArtTarget[],
  opts?: { customPrompt?: string; artDirection?: string },
): Promise<{ bundle: CustomFactionBundle; updatedCount: number; usage?: AiTokenUsage }> {
  if (!isAiTokenReady(config) || targets.length === 0) {
    return { bundle, updatedCount: 0 };
  }
  const specs = targets.map((t) => ({ target: t, spec: targetSpecForArt(bundle, t) }));
  const prompt = [
    buildFactionCohesionBrief(bundle, opts?.artDirection),
    opts?.customPrompt?.trim() ? `User direction: ${opts.customPrompt.trim()}` : '',
    `Generate rich, clean dark-fantasy SVG markup for each requested key:`,
    ...specs.map(
      (s) => `- key="${s.spec.key}" (${s.spec.width}x${s.spec.height}): ${s.spec.desc}`,
    ),
  ]
    .filter(Boolean)
    .join('\n');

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
      artPrompt: opts?.customPrompt?.trim() || match.spec.desc,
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
    return {
      bundle,
      reply:
        'Un-upgraded visual slots automatically inherit your template HD dark-fantasy PNGs. Use the batched Gemini HD Sheet buttons to generate custom painted hero portraits or creature sprites.',
    };
  }

  if (!isAiTokenReady(config)) {
    const synth = synthesizeFactionFromPrompt(conceptPrompt || bundle.conceptPrompt || bundle.meta.name);
    const stagePatch: FactionPatch =
      stage === 'concept'
        ? {
            meta: synth.meta,
            townNames: synth.townNames,
            visualTemplate: synth.visualTemplate,
            audioTheme: synth.audioTheme,
          }
        : stage === 'creatures'
          ? { creatures: synth.creatures }
          : stage === 'heroes'
            ? { heroes: synth.heroes }
            : stage === 'spells'
              ? { spells: synth.spells, artifacts: synth.artifacts }
              : stage === 'town'
                ? { buildings: synth.buildings }
                : {};
    const updated = applyFactionPatch(bundle, stagePatch);
    return {
      bundle: updated,
      reply: `Updated the ${stage} section locally using "${conceptPrompt || bundle.meta.name}".`,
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
): Promise<{ bundle: CustomFactionBundle; summary: string; appliedSummary: string[]; totalTokens: number }> {
  if (!isAiTokenReady(config)) {
    onProgress?.({ stage: 'concept', message: 'Synthesizing full faction locally...', progressPct: 50 });
    const bundle = synthesizeFactionFromPrompt(conceptPrompt, conceptPrompt.length);
    onProgress?.({ stage: 'review', message: 'Faction forged and validated!', progressPct: 100 });
    const appliedSummary = summarizeBundleChanges(null, bundle);
    return {
      bundle,
      appliedSummary,
      summary: `Forged "${bundle.meta.name}" locally with ${bundle.creatures.length} creatures, ${bundle.heroes.length} heroes, ${bundle.spells.length} spells, and ${bundle.artifacts.length} relics (${bundle.meta.alignment} · ${bundle.meta.nativeTerrain}).`,
      totalTokens: 0,
    };
  }

  let current = synthesizeFactionFromPrompt(conceptPrompt, conceptPrompt.length);
  current.conceptPrompt = conceptPrompt;
  const parsed = parseFactionPrompt(conceptPrompt);
  let totalTokens = 0;

  // Phase 1/2: Identity, 14 creatures & dwellings
  onProgress?.({ stage: 'creatures', message: 'Phase 1/2: Forging identity, 14 creatures & dwellings...', progressPct: 35 });
  const phase1 = await runFactionAiJson<RawAdvisorJson>(
    config,
    ADVISOR_SYSTEM_PROMPT,
    buildFullForgePhase1Prompt(conceptPrompt, current),
    75000,
  );
  totalTokens += phase1.usage.totalTokens ?? 0;
  const p1Patch = normalizeAiPatch(
    phase1.data.patch && typeof phase1.data.patch === 'object' ? phase1.data.patch : phase1.data,
    current,
  );
  if (p1Patch) {
    // Preserve explicit user-requested faction name, alignment, terrain & Tier 7 pin if AI drifted
    if (parsed.hasExplicitName && p1Patch.meta) {
      p1Patch.meta.name = parsed.name;
    }
    if (parsed.hasExplicitAlignment && p1Patch.meta) {
      p1Patch.meta.alignment = parsed.alignment;
    }
    current = applyFactionPatch(current, p1Patch);
    current = validateAndNormalizeFactionBundle({
      ...current,
      conceptPrompt,
    }).value;
  }

  // Phase 2/2: Heroes, spells, relics & special buildings
  onProgress?.({ stage: 'spells', message: 'Phase 2/2: Crafting heroes, spells, relics & specials...', progressPct: 78 });
  const phase2 = await runFactionAiJson<RawAdvisorJson>(
    config,
    ADVISOR_SYSTEM_PROMPT,
    buildFullForgePhase2Prompt(conceptPrompt, current),
    75000,
  );
  totalTokens += phase2.usage.totalTokens ?? 0;
  const p2Patch = normalizeAiPatch(
    phase2.data.patch && typeof phase2.data.patch === 'object' ? phase2.data.patch : phase2.data,
    current,
  );
  if (p2Patch) {
    // Preserve existing dwellings when AI returns only special buildings
    if (p2Patch.buildings?.length) {
      const existingDwellings = current.buildings.filter((b) => b.category === 'dwelling');
      const incomingSpecials = p2Patch.buildings.filter((b) => b.category === 'special');
      const incomingDwellings = p2Patch.buildings.filter((b) => b.category === 'dwelling');
      if (incomingDwellings.length === 0 && incomingSpecials.length > 0) {
        p2Patch.buildings = [...existingDwellings, ...incomingSpecials];
      }
    }
    // Preserve explicit user-named heroes if AI dropped them
    if (parsed.extractedHeroes.length > 0 && p2Patch.heroes?.length) {
      const missingHeroes = current.heroes.filter(
        (h) => !p2Patch.heroes!.some((ph) => ph.name.toLowerCase() === h.name.toLowerCase()),
      );
      if (missingHeroes.length > 0) {
        p2Patch.heroes = [...missingHeroes, ...p2Patch.heroes].slice(0, 8);
      }
    }
    // Preserve explicit user-named spells if AI dropped them
    if (parsed.extractedSpells.length > 0 && p2Patch.spells?.length) {
      const missingSpells = current.spells.filter(
        (s) => !p2Patch.spells!.some((ps) => ps.name.toLowerCase() === s.name.toLowerCase()),
      );
      if (missingSpells.length > 0) {
        p2Patch.spells = [...missingSpells, ...p2Patch.spells].slice(0, 8);
      }
    }
    current = applyFactionPatch(current, p2Patch);
  }

  onProgress?.({ stage: 'review', message: 'Faction forged and validated!', progressPct: 100 });
  const appliedSummary = summarizeBundleChanges(null, current);
  return {
    bundle: current,
    appliedSummary,
    summary: `AI forged "${current.meta.name}" in 2 cohesive calls using ${config.model}${totalTokens ? ` (${totalTokens} tokens)` : ''}. Click any pill below to inspect or open AI Art Studio to paint cohesive assets.`,
    totalTokens,
  };
}

// -----------------------------------------------------------------------------
// Gemini Image Generation (:generateContent + Style Anchors + #FF00FF Cutouts)
// -----------------------------------------------------------------------------

const STYLE_CORE_PROMPT =
  'Mature modern HD dark-fantasy painterly strategy game artwork inspired by Heroes of Might and Magic III HD. Rich oil-painted materials, dramatic chiaroscuro lighting, warm top-left key light, cool slate-violet shadows, crisp dark silhouettes, grim serious tone. NO cartoon style, NO flat vector clipart, NO smiling chibi faces, NO text, NO letters, NO UI labels.';

function resolveAppAssetUrl(relPath: string): string {
  const clean = relPath.replace(/^\/+/, '');
  const base =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  return `${base.replace(/\/+$/, '/')}${clean}`;
}

export async function discoverGeminiImageModel(config: AiTokenConfig): Promise<string> {
  const fallback = config.imageModel?.trim() || GEMINI_IMAGE_MODEL_CANDIDATES[0];
  if (config.provider !== 'gemini' || !config.apiKey.trim()) return fallback;
  const base = normalizeEndpoint(config.customEndpointUrl, 'https://generativelanguage.googleapis.com');
  try {
    const res = await fetch(`${base}/v1beta/models?pageSize=200`, {
      headers: { 'x-goog-api-key': config.apiKey.trim() },
    });
    if (!res.ok) return fallback;
    const json = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const names = new Set(
      (json.models ?? [])
        .filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
        .map((m) => (m.name ?? '').replace(/^models\//, '')),
    );
    if (names.has(fallback)) return fallback;
    for (const candidate of GEMINI_IMAGE_MODEL_CANDIDATES) {
      if (names.has(candidate)) return candidate;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

async function fetchDownscaledAnchorPart(
  relPath: string,
  maxDim = 512,
): Promise<GeminiContentPart | null> {
  if (typeof fetch === 'undefined' || typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  try {
    const res = await fetch(resolveAppAssetUrl(relPath));
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Anchor load failed'));
        el.src = objUrl;
      });
      const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#141720';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const comma = dataUrl.indexOf(',');
      if (comma < 0) return null;
      return {
        inlineData: {
          mimeType: 'image/jpeg',
          data: dataUrl.slice(comma + 1),
        },
      };
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}

export async function loadStyleAnchorInlineData(
  visualTemplate: CoreFactionId,
  category: 'portrait' | 'creature' | 'town' | 'arena' | 'icon',
): Promise<GeminiContentPart[]> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return [];
  const heroAnchor =
    visualTemplate === 'necropolis' ? 'assets/portraits/sandro.png' : 'assets/portraits/orrin.png';
  const paths: string[] =
    category === 'portrait'
      ? [heroAnchor]
      : category === 'creature'
        ? ['assets/objects/hero_necropolis.png', 'assets/objects/town_castle.png']
        : category === 'town'
          ? ['assets/objects/town_castle.png', 'assets/objects/fountain_of_youth.png']
          : category === 'arena'
            ? ['assets/arenas/arena_grass.png']
            : ['assets/portraits/orrin.png', 'assets/objects/fountain_of_youth.png'];

  const loaded = await Promise.all(paths.map((p) => fetchDownscaledAnchorPart(p, 512)));
  return loaded.filter((x): x is GeminiContentPart => x !== null);
}

/**
 * Removes small detached foreground fragments (e.g., clipped staffs or limbs bleeding
 * across from an adjacent grid cell in a sprite sheet) while keeping the main sprite intact.
 */
export function pruneDisconnectedSheetArtifacts(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
): void {
  const total = w * h;
  const labels = new Int32Array(total);
  const queue = new Int32Array(total);
  const comps: Array<{ id: number; count: number; minX: number; maxX: number }> = [];
  let nextId = 1;

  for (let start = 0; start < total; start++) {
    if (labels[start] !== 0 || rgba[start * 4 + 3] <= 24) continue;
    const id = nextId++;
    let head = 0;
    let tail = 0;
    let minX = w;
    let maxX = 0;
    labels[start] = id;
    queue[tail++] = start;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (x > 0 && labels[idx - 1] === 0 && rgba[(idx - 1) * 4 + 3] > 24) {
        labels[idx - 1] = id;
        queue[tail++] = idx - 1;
      }
      if (x + 1 < w && labels[idx + 1] === 0 && rgba[(idx + 1) * 4 + 3] > 24) {
        labels[idx + 1] = id;
        queue[tail++] = idx + 1;
      }
      if (y > 0 && labels[idx - w] === 0 && rgba[(idx - w) * 4 + 3] > 24) {
        labels[idx - w] = id;
        queue[tail++] = idx - w;
      }
      if (y + 1 < h && labels[idx + w] === 0 && rgba[(idx + w) * 4 + 3] > 24) {
        labels[idx + w] = id;
        queue[tail++] = idx + w;
      }
    }

    comps.push({ id, count: tail, minX, maxX });
  }

  if (comps.length <= 1) return;

  let main = comps[0];
  for (let i = 1; i < comps.length; i++) {
    if (comps[i].count > main.count) main = comps[i];
  }

  const minGap = Math.max(8, Math.round(w * 0.06));
  const edgeBand = Math.max(3, Math.round(w * 0.04));
  const dropIds = new Set<number>();

  for (const comp of comps) {
    if (comp.id === main.id) continue;
    if (comp.count >= main.count * 0.35) continue;
    const horizGap =
      comp.maxX < main.minX
        ? main.minX - comp.maxX
        : comp.minX > main.maxX
          ? comp.minX - main.maxX
          : 0;
    const touchesSideEdge = comp.minX <= edgeBand || comp.maxX >= w - 1 - edgeBand;
    if (horizGap >= minGap || (touchesSideEdge && horizGap >= 4)) {
      dropIds.add(comp.id);
    }
  }

  if (dropIds.size === 0) return;
  for (let i = 0; i < total; i++) {
    if (dropIds.has(labels[i])) {
      rgba[i * 4 + 3] = 0;
    }
  }
}

function chromaKeyAndFitCanvas(
  sourceCanvas: HTMLCanvasElement,
  outW: number,
  outH: number,
  preserveAlpha: boolean,
  isSheetCell = false,
): string {
  const sCtx = sourceCanvas.getContext('2d');
  if (!sCtx) return sourceCanvas.toDataURL('image/png');

  if (!preserveAlpha) {
    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const oCtx = out.getContext('2d');
    if (!oCtx) return sourceCanvas.toDataURL('image/webp', 0.84);
    oCtx.drawImage(sourceCanvas, 0, 0, outW, outH);
    return out.toDataURL('image/webp', 0.84);
  }

  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const imgData = sCtx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const total = w * h;
  const visited = new Uint8Array(total);
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryPush = (idx: number) => {
    if (visited[idx]) return;
    const o = idx * 4;
    if (classifyChromaPixel(d[o], d[o + 1], d[o + 2])) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    tryPush(x);
    tryPush((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    tryPush(y * w);
    tryPush(y * w + (w - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) tryPush(idx - 1);
    if (x + 1 < w) tryPush(idx + 1);
    if (y > 0) tryPush(idx - w);
    if (y + 1 < h) tryPush(idx + w);
  }

  // Clear background + magenta despill on adjacent edge pixels
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    if (isBg[i]) {
      d[o + 3] = 0;
    } else if (d[o] > d[o + 1] + 24 && d[o + 2] > d[o + 1] + 24) {
      const cap = d[o + 1] + 20;
      d[o] = Math.min(d[o], cap);
      d[o + 2] = Math.min(d[o + 2], cap);
    }
  }
  if (isSheetCell) {
    pruneDisconnectedSheetArtifacts(d, w, h);
  }
  sCtx.putImageData(imgData, 0, 0);

  // Crop to non-transparent bounding box and fit anchored slightly low
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const oCtx = out.getContext('2d');
  if (!oCtx) return sourceCanvas.toDataURL('image/png');

  if (maxX <= minX || maxY <= minY) {
    oCtx.drawImage(sourceCanvas, 0, 0, outW, outH);
    return out.toDataURL('image/png');
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const scale = Math.min((outW * 0.9) / bw, (outH * 0.9) / bh);
  const dw = Math.max(1, Math.round(bw * scale));
  const dh = Math.max(1, Math.round(bh * scale));
  const dx = Math.round((outW - dw) / 2);
  const dy = Math.round(outH * 0.94 - dh);
  oCtx.drawImage(sourceCanvas, minX, minY, bw, bh, dx, Math.max(0, dy), dw, dh);
  return out.toDataURL('image/png');
}

async function decodeBase64ToImage(base64: string, mime: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode generated image.'));
    img.src = `data:${mime};base64,${base64}`;
  });
}

async function callGeminiImageGenerate(
  config: AiTokenConfig,
  model: string,
  parts: GeminiContentPart[],
  aspectRatio: string,
): Promise<{ data: string; mime: string }> {
  const base = normalizeEndpoint(config.customEndpointUrl, 'https://generativelanguage.googleapis.com');
  const url = base.includes(':generateContent')
    ? base
    : `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey.trim()) headers['x-goog-api-key'] = config.apiKey.trim();

  let useImageConfig = true;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: useImageConfig
          ? { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio } }
          : { responseModalities: ['IMAGE', 'TEXT'] },
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      if (
        res.status === 400 &&
        useImageConfig &&
        /imageConfig|aspectRatio|Unknown name/i.test(errBody)
      ) {
        useImageConfig = false;
        continue;
      }
      throw new Error(`Gemini image API error (${res.status}): ${errBody.slice(0, 220) || res.statusText}`);
    }
    const json = (await res.json()) as GeminiGenerateContentResponse;
    const found = extractGeminiCandidateImage(json);
    if (!found) throw new Error('Gemini image API did not return an image payload.');
    return found;
  }
  throw new Error('Gemini image request failed after fallback retry.');
}

function dataUrlToInlinePart(dataUrl: string | undefined): GeminiContentPart | null {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  const meta = dataUrl.slice(5, commaIdx);
  const mimeType = meta.split(';')[0] || 'image/png';
  const data = dataUrl.slice(commaIdx + 1).trim();
  if (!data) return null;
  return { inlineData: { mimeType, data } };
}

function getCohesionAnchorParts(
  bundle: CustomFactionBundle,
  target?: BuilderArtTarget,
): GeminiContentPart[] {
  const refs: GeminiContentPart[] = [];
  const pushRef = (url: string | undefined) => {
    if (refs.length >= 2) return;
    const part = dataUrlToInlinePart(url);
    if (part) refs.push(part);
  };

  if (target?.kind === 'creaturePortrait') {
    pushRef(bundle.assets.creatureSprites[target.id]?.dataUrl);
  } else if (target?.kind === 'creatureSprite') {
    pushRef(bundle.assets.creaturePortraits[target.id]?.dataUrl);
  } else if (target?.kind === 'townMapIcon' || target?.kind === 'combatArena') {
    pushRef(bundle.assets.townPanorama?.dataUrl);
  }

  // Always add faction crest or panorama as shared cohesion anchor when available
  if (target?.kind !== 'crest') pushRef(bundle.assets.crest?.dataUrl);
  if (target?.kind !== 'townPanorama') pushRef(bundle.assets.townPanorama?.dataUrl);
  return refs;
}

export async function upgradeAssetWithGeminiImage(
  config: AiTokenConfig,
  bundle: CustomFactionBundle,
  target: BuilderArtTarget,
  opts?: { customPrompt?: string; artDirection?: string },
): Promise<CustomFactionBundle> {
  if (config.provider !== 'gemini' || !isAiTokenReady(config)) {
    throw new Error('HD Raster Upgrade requires a Gemini API token.');
  }
  const spec = targetSpecForArt(bundle, target);
  const effectiveDesc = opts?.customPrompt?.trim() || spec.desc;
  const preserveAlpha =
    target.kind === 'creatureSprite' ||
    target.kind === 'townMapIcon' ||
    target.kind === 'crest';
  const anchorCategory =
    target.kind === 'heroPortrait' || target.kind === 'creaturePortrait'
      ? 'portrait'
      : target.kind === 'creatureSprite'
        ? 'creature'
        : target.kind === 'townPanorama' || target.kind === 'townMapIcon'
          ? 'town'
          : target.kind === 'combatArena'
            ? 'arena'
            : 'icon';

  const model = await discoverGeminiImageModel(config);
  const anchors = await loadStyleAnchorInlineData(bundle.visualTemplate, anchorCategory);
  const cohesionRefs = getCohesionAnchorParts(bundle, target);
  const prompt = [
    STYLE_CORE_PROMPT,
    buildFactionCohesionBrief(bundle, opts?.artDirection),
    cohesionRefs.length > 0
      ? 'Match the faction style, color palette, costume/armor motifs, and painterly rendering of the attached faction reference image(s).'
      : 'Match the painterly lighting and rendering quality of the attached reference image(s).',
    effectiveDesc,
    preserveAlpha
      ? 'Isolated centered subject on a solid flat pure magenta #FF00FF chroma-key background with zero shadows or gradients on the background.'
      : 'Rich cinematic dark-fantasy lighting, full frame composition.',
  ].join(' ');

  const foundImg = await callGeminiImageGenerate(
    config,
    model,
    [...anchors, ...cohesionRefs, { text: prompt }],
    spec.aspectRatio,
  );

  const maxW = target.kind === 'townPanorama' || target.kind === 'combatArena' ? 1280 : 256;
  const maxH = target.kind === 'townPanorama' || target.kind === 'combatArena' ? 720 : 256;
  let dataUrl = `data:${foundImg.mime};base64,${foundImg.data}`;

  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    const img = await decodeBase64ToImage(foundImg.data, foundImg.mime);
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0);
      dataUrl = chromaKeyAndFitCanvas(canvas, maxW, maxH, preserveAlpha);
    }
  }

  return applyArtAssetToBundle(bundle, target, {
    format: 'image_data_url',
    dataUrl,
    width: spec.width,
    height: spec.height,
    artPrompt: effectiveDesc,
    generatorNote: `HD Raster via ${model}`,
  });
}

/**
 * Generates a batched 2×2 or 4×2 sprite/portrait sheet in ONE Gemini API call,
 * slices each cell via `computeSheetGridRects`, chroma-keys `#FF00FF` cutouts,
 * and saves every cell directly into `bundle.assets`.
 */
export async function generateFactionArtSheet(
  config: AiTokenConfig,
  bundle: CustomFactionBundle,
  kind: ArtSheetKind,
  opts?: { customPrompt?: string; artDirection?: string },
): Promise<{ bundle: CustomFactionBundle; updatedCount: number; model: string }> {
  if (config.provider !== 'gemini' || !isAiTokenReady(config)) {
    throw new Error('Batched HD Art Sheets require a Gemini API token.');
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Batched HD Art Sheets require a browser Canvas environment.');
  }

  const { cols, rows, aspectRatio, preserveAlpha, anchorCategory, entries } =
    getEntriesForSheetKind(bundle, kind);

  if (entries.length === 0) {
    return { bundle, updatedCount: 0, model: config.imageModel };
  }

  const model = await discoverGeminiImageModel(config);
  const anchors = await loadStyleAnchorInlineData(bundle.visualTemplate, anchorCategory);
  const cohesionRefs = kind === 'icons' ? [] : getCohesionAnchorParts(bundle);
  const shortTheme = extractVisualThemeSnippet(bundle);
  const defaultCellPrompt = [
    `Theme (${bundle.meta.name}): ${shortTheme}`,
    ...entries.map((e, idx) => `Cell ${idx + 1} (row ${Math.floor(idx / cols) + 1}, col ${(idx % cols) + 1}): ${e.label}`),
  ].join('\n');
  const cellPrompt = opts?.customPrompt?.trim() || defaultCellPrompt;

  const prompt = [
    STYLE_CORE_PROMPT,
    `Generate a clean, evenly spaced ${cols}x${rows} sprite sheet grid with NO borders, NO grid lines, and NO labels.`,
    buildFactionCohesionBrief(bundle, opts?.artDirection),
    'Keep lighting, proportions, materials, and faction heraldry cohesive across EVERY cell in this sheet.',
    preserveAlpha
      ? 'Background MUST be completely solid flat pure magenta #FF00FF everywhere outside the subjects. CRITICAL LAYOUT: Keep every character, weapon, staff, wing, and prop strictly centered inside the inner 76% of its assigned grid cell with generous solid magenta #FF00FF margin on all 4 sides. NEVER let limbs, staffs, or effects touch or cross cell boundaries.'
      : 'Each cell is a richly framed square bust portrait or icon filling its cell evenly with zero overlap between adjacent cells.',
    cellPrompt,
  ].join('\n');

  const foundImg = await callGeminiImageGenerate(
    config,
    model,
    [...anchors, ...cohesionRefs, { text: prompt }],
    aspectRatio,
  );
  const sheetImg = await decodeBase64ToImage(foundImg.data, foundImg.mime);
  const rects = computeSheetGridRects(
    sheetImg.width,
    sheetImg.height,
    cols,
    rows,
    preserveAlpha ? 0.035 : 0.025,
  );

  let next = bundle;
  let updatedCount = 0;

  for (let i = 0; i < entries.length && i < rects.length; i++) {
    const r = rects[i];
    const cellCanvas = document.createElement('canvas');
    cellCanvas.width = r.w;
    cellCanvas.height = r.h;
    const ctx = cellCanvas.getContext('2d');
    if (!ctx) continue;
    ctx.drawImage(sheetImg, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);

    const kindName = entries[i].target.kind;
    const outSize =
      kindName === 'spellIcon' || kindName === 'artifactIcon' || kindName === 'buildingIcon'
        ? 128
        : 256;
    const dataUrl = chromaKeyAndFitCanvas(cellCanvas, outSize, outSize, preserveAlpha, true);
    next = applyArtAssetToBundle(next, entries[i].target, {
      format: 'image_data_url',
      dataUrl,
      width: outSize,
      height: outSize,
      artPrompt: targetSpecForArt(bundle, entries[i].target).desc,
      generatorNote: `HD Sheet (${cols}x${rows}) via ${model}`,
    });
    updatedCount++;
  }

  return { bundle: next, updatedCount, model };
}
