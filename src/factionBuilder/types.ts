// =============================================================================
// Custom Faction Builder — Studio, AI Token & Balance Analysis Types
// =============================================================================
// 100% Node-safe (no DOM, React, or PixiJS imports).

import type {
  ArtifactDefinition,
  BuildingDefinition,
  CoreFactionId,
  CreatureDefinition,
  CustomArtAsset,
  CustomFactionAssets,
  FactionMeta,
  HeroTemplate,
  SpellDefinition,
} from '../core';

export type AiProviderKind = 'gemini' | 'openai_compatible' | 'offline';

export interface AiTokenConfig {
  provider: AiProviderKind;
  apiKey: string;
  model: string;
  imageModel: string;
  customEndpointUrl: string;
  /** When false, token is held in sessionStorage only and cleared when tab closes. */
  persistToken: boolean;
}

export const GEMINI_TEXT_MODEL_PRESETS = [
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Lowest Cost, Fast)' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Balanced Design & JSON)' },
] as const;

export const GEMINI_IMAGE_MODEL_PRESETS = [
  { id: 'gemini-3.1-flash-image-preview', label: 'Gemini 3.1 Flash Image Preview (Recommended 2K HD)' },
  { id: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash Image (Fast 1K HD)' },
  { id: 'gemini-2.5-flash-image-preview', label: 'Gemini 2.5 Flash Image Preview' },
] as const;

export const OPENAI_TEXT_MODEL_PRESETS = [
  { id: 'gpt-4o-mini', label: 'gpt-4o-mini' },
  { id: 'gpt-4.1-mini', label: 'gpt-4.1-mini' },
] as const;

export const DEFAULT_AI_TOKEN_CONFIG: AiTokenConfig = {
  provider: 'offline',
  apiKey: '',
  model: 'gemini-2.5-flash-lite',
  imageModel: 'gemini-3.1-flash-image-preview',
  customEndpointUrl: '',
  persistToken: false,
};

export type BuilderStage =
  | 'concept'
  | 'creatures'
  | 'heroes'
  | 'spells'
  | 'town'
  | 'visuals'
  | 'review';

export interface AiTokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  model?: string;
}

export interface BuilderChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  stage?: BuilderStage;
  appliedSummary?: string[];
  suggestedPrompts?: string[];
  usage?: AiTokenUsage;
  error?: boolean;
}

export interface FactionPatch {
  conceptPrompt?: string;
  authorNote?: string;
  designNotes?: string;
  visualTemplate?: CoreFactionId;
  audioTheme?: CoreFactionId;
  meta?: Partial<FactionMeta>;
  townNames?: string[];
  creatures?: CreatureDefinition[];
  heroes?: HeroTemplate[];
  spells?: SpellDefinition[];
  artifacts?: ArtifactDefinition[];
  buildings?: BuildingDefinition[];
  assets?: Partial<CustomFactionAssets>;
}

export interface TierBalanceComparison {
  tier: number;
  customHp: number;
  coreAvgHp: number;
  customAvgDmg: number;
  coreAvgDmg: number;
  customSpeed: number;
  coreAvgSpeed: number;
  customGoldCost: number;
  coreAvgGoldCost: number;
  customFightValue: number;
  coreAvgFightValue: number;
  powerRatio: number;
}

export type FactionBalanceRating =
  | 'Balanced'
  | 'Overpowered'
  | 'Underpowered'
  | 'Glass Cannon'
  | 'Tanky';

export interface FactionBalanceReport {
  overallRating: FactionBalanceRating;
  averagePowerRatio: number;
  tierComparisons: TierBalanceComparison[];
  hints: string[];
}

export type BuilderArtTarget =
  | { kind: 'crest' }
  | { kind: 'townPanorama' }
  | { kind: 'townMapIcon' }
  | { kind: 'combatArena' }
  | { kind: 'creatureSprite'; id: string; label: string }
  | { kind: 'creaturePortrait'; id: string; label: string }
  | { kind: 'heroPortrait'; id: string; label: string }
  | { kind: 'spellIcon'; id: string; label: string }
  | { kind: 'buildingIcon'; id: string; label: string }
  | { kind: 'artifactIcon'; id: string; label: string };

export interface ArtAssetPatchEntry {
  target: BuilderArtTarget;
  asset: CustomArtAsset;
}

export interface ValidationResult<T> {
  value: T;
  warnings: string[];
  repaired: boolean;
}

export interface StageProgressEvent {
  stage: BuilderStage;
  message: string;
  progressPct: number;
}

export interface AdvisorTurnResult {
  reply: string;
  suggestedPrompts: string[];
  patch?: FactionPatch;
  appliedSummary?: string[];
  replaceBundle?: boolean;
  usage?: AiTokenUsage;
  offlineFallback?: boolean;
}
