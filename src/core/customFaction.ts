// =============================================================================
// Custom Faction Builder — Canonical Bundle Schema & Art Recipe Contracts
// =============================================================================
// 100% Node-safe (no DOM, React, or PixiJS imports).

import type {
  ArtifactDefinition,
  BuildingDefinition,
  CoreFactionId,
  CreatureDefinition,
  CustomFactionId,
  FactionMeta,
  HeroTemplate,
  PrimaryStats,
  SpellDefinition,
} from './types';

export const CUSTOM_FACTION_BUNDLE_KIND = 'chroniclz_faction_bundle' as const;
export const CUSTOM_FACTION_BUNDLE_VERSION = 1;

export type CustomGrailBonusKind =
  | 'morale'
  | 'luck'
  | 'spell_power'
  | 'attack'
  | 'necromancy'
  | 'defense'
  | 'speed';

export type CustomBuildingSpecialEffect =
  | { kind: 'visit_stat_bonus'; stat: keyof PrimaryStats; amount: number }
  | { kind: 'visit_movement_bonus'; amount: number }
  | { kind: 'visit_morale_bonus'; amount: number }
  | { kind: 'visit_luck_bonus'; amount: number }
  | { kind: 'daily_gold_interest_pct'; pct: number }
  | { kind: 'weekly_random_resource'; minAmount: number; maxAmount: number }
  | { kind: 'mage_guild_extra_spell' }
  | { kind: 'allied_morale_aura'; amount: number }
  | { kind: 'scouting_radius_bonus'; amount: number }
  | { kind: 'growth_bonus' };

// -----------------------------------------------------------------------------
// Declarative Procedural Art Recipes & Asset Envelopes
// -----------------------------------------------------------------------------

export type ProceduralArtLayer =
  | {
      kind: 'gradient_rect';
      x: number;
      y: number;
      w: number;
      h: number;
      colorStart: string;
      colorEnd: string;
      vertical?: boolean;
      opacity?: number;
      rx?: number;
    }
  | {
      kind: 'radial_glow';
      cx: number;
      cy: number;
      r: number;
      color: string;
      opacity?: number;
    }
  | {
      kind: 'polygon';
      points: Array<[number, number]>;
      fill: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    }
  | {
      kind: 'ellipse';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      fill: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
      rotation?: number;
    }
  | {
      kind: 'path';
      d: string;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    }
  | {
      kind: 'circle';
      cx: number;
      cy: number;
      r: number;
      fill: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    }
  | {
      kind: 'ring';
      cx: number;
      cy: number;
      r: number;
      stroke: string;
      strokeWidth: number;
      opacity?: number;
    }
  | {
      kind: 'sparkles';
      cx: number;
      cy: number;
      spread: number;
      count: number;
      color: string;
      size?: number;
      opacity?: number;
    };

export interface ProceduralArtRecipe {
  background?: string;
  layers: ProceduralArtLayer[];
}

export type CustomArtFormat = 'svg' | 'canvas_recipe' | 'image_data_url';

export interface CustomArtAsset {
  format: CustomArtFormat;
  /** Sanitized inline SVG markup (preferred output of low-cost AI code models). */
  svg?: string;
  /** Declarative layered vector recipe (rendered safely to SVG or Canvas2D). */
  recipe?: ProceduralArtRecipe;
  /** Optional compressed raster data URL (e.g. from Gemini image-gen upgrade). */
  dataUrl?: string;
  width: number;
  height: number;
  artPrompt?: string;
  generatorNote?: string;
}

export interface CustomFactionAssets {
  crest?: CustomArtAsset;
  townPanorama?: CustomArtAsset;
  townMapIcon?: CustomArtAsset;
  combatArena?: CustomArtAsset;
  creatureSprites: Record<string, CustomArtAsset>;
  creaturePortraits: Record<string, CustomArtAsset>;
  heroPortraits: Record<string, CustomArtAsset>;
  spellIcons: Record<string, CustomArtAsset>;
  buildingIcons: Record<string, CustomArtAsset>;
  artifactIcons: Record<string, CustomArtAsset>;
}

// -----------------------------------------------------------------------------
// Complete Portable Custom Faction Bundle
// -----------------------------------------------------------------------------

export interface CustomFactionBundle {
  kind: typeof CUSTOM_FACTION_BUNDLE_KIND;
  schemaVersion: number;
  id: CustomFactionId;
  createdAt: string;
  updatedAt: string;
  conceptPrompt: string;
  authorNote?: string;
  designNotes?: string;
  visualTemplate: CoreFactionId;
  audioTheme: CoreFactionId;
  meta: FactionMeta;
  townNames: string[];
  /** Exactly 14 creatures covering Tiers 1..7 (base + upgraded each). */
  creatures: CreatureDefinition[];
  /** 1..8 faction hero templates. */
  heroes: HeroTemplate[];
  /** Custom signature spells for this faction. */
  spells: SpellDefinition[];
  /** Custom faction artifacts/relics. */
  artifacts: ArtifactDefinition[];
  /** Faction dwellings (1..7 + upgrades) and custom special buildings. */
  buildings: BuildingDefinition[];
  assets: CustomFactionAssets;
}
