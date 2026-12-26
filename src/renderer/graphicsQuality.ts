// =============================================================================
// Chroniclz — Graphics Quality Presets & Touch Device Detection
// =============================================================================

export type GraphicsQuality = 'high' | 'balanced' | 'performance';

export interface GraphicsQualityProfile {
  /** Maximum renderer devicePixelRatio cap. */
  maxDpr: number;
  /** Enable WebGL canvas antialiasing (applied on canvas init). */
  antialias: boolean;
  /** Enable GPU BlurFilter bloom pass when bloom lights exist. */
  bloomBlur: boolean;
  /** Show additive glow sprites even when BlurFilter is disabled. */
  bloomAdditiveGlow: boolean;
  /** Multiplier for ambient dust/ember motes count (0 disables motes). */
  ambientMotesScale: number;
  /** Water shimmer animation rate in frames per second (0 freezes shimmer). */
  waterAnimFps: number;
  /** Hard cap on simultaneous transient burst particles. */
  maxParticles: number;
  /** Emit ambient unit aura particles during combat. */
  ambientUnitAuras: boolean;
}

export const GRAPHICS_QUALITY_STORAGE_KEY = 'chroniclz_graphics_quality_v1';

export const GRAPHICS_QUALITY_LABELS: Record<GraphicsQuality, string> = {
  high: 'High',
  balanced: 'Balanced',
  performance: 'Performance',
};

export const GRAPHICS_QUALITY_DESCRIPTIONS: Record<GraphicsQuality, string> = {
  high: 'Full DPR (2×), GPU bloom blur, antialiasing & rich ambient effects.',
  balanced: '1.5× DPR, lightweight glow without blur pass & reduced motes (recommended for mobile).',
  performance: '1× DPR, no bloom or ambient motes, static water for maximum battery & FPS.',
};

const PROFILES: Record<GraphicsQuality, GraphicsQualityProfile> = {
  high: {
    maxDpr: 2,
    antialias: true,
    bloomBlur: true,
    bloomAdditiveGlow: true,
    ambientMotesScale: 1,
    waterAnimFps: 3.5,
    maxParticles: 260,
    ambientUnitAuras: true,
  },
  balanced: {
    maxDpr: 1.5,
    antialias: false,
    bloomBlur: false,
    bloomAdditiveGlow: true,
    ambientMotesScale: 0.4,
    waterAnimFps: 2,
    maxParticles: 120,
    ambientUnitAuras: true,
  },
  performance: {
    maxDpr: 1,
    antialias: false,
    bloomBlur: false,
    bloomAdditiveGlow: false,
    ambientMotesScale: 0,
    waterAnimFps: 0,
    maxParticles: 50,
    ambientUnitAuras: false,
  },
};

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouch =
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  return Boolean(coarse || hasTouch);
}

export function getDefaultGraphicsQuality(): GraphicsQuality {
  return detectTouchDevice() ? 'balanced' : 'high';
}

export function isValidGraphicsQuality(value: unknown): value is GraphicsQuality {
  return value === 'high' || value === 'balanced' || value === 'performance';
}

export function loadGraphicsQuality(): GraphicsQuality {
  if (typeof localStorage === 'undefined') return getDefaultGraphicsQuality();
  try {
    const raw = localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY);
    if (isValidGraphicsQuality(raw)) return raw;
  } catch {
    // Ignore storage access errors (private browsing, sandboxed iframes, etc.)
  }
  return getDefaultGraphicsQuality();
}

export function saveGraphicsQuality(quality: GraphicsQuality): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, quality);
  } catch {
    // Ignore storage write errors
  }
}

export function getGraphicsQualityProfile(quality: GraphicsQuality): GraphicsQualityProfile {
  return PROFILES[quality] ?? PROFILES.balanced;
}
