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
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Lowest Cost, Fast)' },
  { id: 'gemini-helium', label: 'Gemini Helium (Balanced Code & Design)' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite (Ultra-Light)' },
] as const;

export const GEMINI_IMAGE_MODEL_PRESETS = [
  { id: 'gemini-3.1-flash-lite-image', label: 'Nano Banana 2 Lite (Fast & Low Cost)' },
  { id: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1 (Higher Detail)' },
] as const;

export const OPENAI_TEXT_MODEL_PRESETS = [
  { id: 'gpt-4o-mini', label: 'gpt-4o-mini' },
  { id: 'gpt-4.1-mini', label: 'gpt-4.1-mini' },
] as const;

export const DEFAULT_AI_TOKEN_CONFIG: AiTokenConfig = {
  provider: 'offline',
  apiKey: '',
  model: 'gemini-3.5-flash-lite',
  imageModel: 'gemini-3.1-flash-lite-image',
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
  usage?: AiTokenUsage;
  offlineFallback?: boolean;
}
