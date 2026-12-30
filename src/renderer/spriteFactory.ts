// =============================================================================
// Heroes of Might & Magic (Chroniclz) — HD Hand-Inked Graphic-Novel Sprite Factory
// =============================================================================
// Combines bespoke illustrated assets under `/assets/...` (loaded cleanly via
// PixiJS v8 `Assets.load` with graceful caching & fallback) AND High-DPI (2x)
// hand-inked dark-fantasy procedural Canvas2D illustrations for terrain,
// autotiled shorelines, roads, map objects, mounted heroes, and all 32
// anatomically proportioned combat creatures.

import { Assets, Rectangle, Texture } from 'pixi.js';
import { ASSET_MANIFEST } from './assetManifest';
import type {
  AdventureObject,
  ArtifactId,
  ArtifactRarity,
  ArtifactSlotType,
  BorderGuardColor,
  BuildingId,
  CoreFactionId,
  CreatureId,
  FactionId,
  FactionOrNeutral,
  HeroClassId,
  MapBridgeKind,
  MapDecorKind,
  MapObjectType,
  MapObstacleKind,
  PlayerColor,
  ResourceType,
  RoadType,
  SecondarySkillId,
  SkillLevel,
  SpellId,
  SpellSchool,
  TerrainType,
} from '../core/types';
import {
  BORDER_GUARD_HEX,
  PLAYER_COLOR_HEX,
  RESOURCE_META,
  SPELL_SCHOOL_META,
  getFactionMeta,
  isCoreFaction,
  isCustomFaction,
} from '../core/constants';
import { ARTIFACTS } from '../data/artifacts';
import { CREATURES } from '../data/creatures';
import {
  renderProceduralBiomeEdge,
  renderProceduralBridge,
  renderProceduralCreature,
  renderProceduralDecor,
  renderProceduralFogTile,
  renderProceduralForestBed,
  renderProceduralHero,
  renderProceduralMapObject,
  renderProceduralMountainBed,
  renderProceduralObstacle,
  renderProceduralRoadTile,
  renderProceduralShoreline,
  renderProceduralSitePad,
  renderProceduralTerrainAtlas,
  renderProceduralTown,
  renderProceduralWaterShimmer,
  renderTerrainSeamWrap,
  type SeamWrapKind,
  type SitePadKind,
} from './adventureArt';
import {
  getRegisteredCustomFactions,
  subscribeCustomFactions,
} from '../data/customFactionRegistry';
import type { CustomFactionBundle } from '../core/customFaction';
import {
  clearCustomArtTextures,
  customArtToDataUrl,
  getCachedCustomArtTexture,
  loadCustomArtTexture,
} from './customArtRenderer';

// -----------------------------------------------------------------------------
// Runtime Custom Faction Visual Maps (zero-404 data URLs)
// -----------------------------------------------------------------------------

const customCrestUrls = new Map<string, string>();
const customTownPanoramaUrls = new Map<string, string>();
const customCombatArenaUrls = new Map<string, string>();
const customMapObjectUrls = new Map<string, string>();
const customCreatureSpriteUrls = new Map<string, string>();
const customCreaturePortraitUrls = new Map<string, string>();
const customHeroPortraitUrls = new Map<string, string>();
const customSpellIconUrls = new Map<string, string>();
const customBuildingIconUrls = new Map<string, string>();
const customArtifactIconUrls = new Map<string, string>();
let customVisualsHooked = false;

export function syncCustomFactionVisuals(bundles: CustomFactionBundle[]): void {
  customCrestUrls.clear();
  customTownPanoramaUrls.clear();
  customCombatArenaUrls.clear();
  customMapObjectUrls.clear();
  customCreatureSpriteUrls.clear();
  customCreaturePortraitUrls.clear();
  customHeroPortraitUrls.clear();
  customSpellIconUrls.clear();
  customBuildingIconUrls.clear();
  customArtifactIconUrls.clear();
  clearCustomArtTextures('custom:');

  for (const b of bundles) {
    const crest = customArtToDataUrl(b.assets.crest);
    if (crest) customCrestUrls.set(b.id, crest);
    const pano = customArtToDataUrl(b.assets.townPanorama);
    if (pano) customTownPanoramaUrls.set(b.id, pano);
    const arena = customArtToDataUrl(b.assets.combatArena);
    if (arena) customCombatArenaUrls.set(`arena_siege_${b.id}`, arena);
    const townIcon = customArtToDataUrl(b.assets.townMapIcon);
    if (townIcon) customMapObjectUrls.set(`town_${b.id}`, townIcon);

    for (const [id, asset] of Object.entries(b.assets.creatureSprites ?? {})) {
      const u = customArtToDataUrl(asset);
      if (u) customCreatureSpriteUrls.set(id, u);
    }
    for (const [id, asset] of Object.entries(b.assets.creaturePortraits ?? {})) {
      const u = customArtToDataUrl(asset);
      if (u) customCreaturePortraitUrls.set(id, u);
    }
    for (const [id, asset] of Object.entries(b.assets.heroPortraits ?? {})) {
      const u = customArtToDataUrl(asset);
      if (u) customHeroPortraitUrls.set(id.toLowerCase(), u);
    }
    for (const [id, asset] of Object.entries(b.assets.spellIcons ?? {})) {
      const u = customArtToDataUrl(asset);
      if (u) customSpellIconUrls.set(id, u);
    }
    for (const [id, asset] of Object.entries(b.assets.buildingIcons ?? {})) {
      const u = customArtToDataUrl(asset);
      if (u) customBuildingIconUrls.set(`${b.id}:${id}`, u);
    }
    for (const [id, asset] of Object.entries(b.assets.artifactIcons ?? {})) {
      const u = customArtToDataUrl(asset);
      if (u) customArtifactIconUrls.set(id, u);
    }
  }
}

function ensureCustomVisualsSubscribed(): void {
  if (customVisualsHooked) return;
  customVisualsHooked = true;
  syncCustomFactionVisuals(getRegisteredCustomFactions());
  subscribeCustomFactions(() => {
    syncCustomFactionVisuals(getRegisteredCustomFactions());
  });
}

const TEMPLATE_HERO_PORTRAITS: Record<CoreFactionId, readonly string[]> = {
  castle: ['orrin', 'valeska', 'edric', 'sylvia', 'lord_haart', 'sorsha', 'christian', 'adela'],
  inferno: ['calh', 'fiona', 'marius', 'rashka', 'xarfax', 'zyidar', 'ayden', 'ash'],
  necropolis: ['straker', 'vokial', 'moandor', 'charna', 'tamika', 'isra', 'clavius', 'sandro'],
  rampart: ['mephala', 'ivor', 'kyrre', 'ufretin', 'ryland', 'gem', 'elleshar', 'coronius', 'uland'],
  tower: ['fafner', 'neela', 'josephine', 'torosar', 'solmyr', 'theodorus', 'astral', 'cyra'],
};

const TEMPLATE_SPELL_ICON_BY_SCHOOL: Record<SpellSchool, string> = {
  air: 'haste',
  earth: 'shield',
  fire: 'bloodlust',
  water: 'bless',
};

const TEMPLATE_ARTIFACT_ICON_BY_SLOT: Record<ArtifactSlotType, string> = {
  weapon: 'centaurs_axe',
  shield: 'shield_of_the_dwarven_lords',
  helm: 'helm_of_the_alabaster_unicorn',
  torso: 'breastplate_of_petrified_wood',
  neck: 'amulet_of_the_undertaker',
  cape: 'cape_of_conjuring',
  feet: 'boots_of_speed',
  ring: 'ring_of_vitality',
  misc: 'clover_of_fortune',
};

const TEMPLATE_SIEGE_ARENA_BY_FACTION: Record<CoreFactionId, string> = {
  castle: 'arena_siege_castle',
  necropolis: 'arena_siege_necropolis',
  rampart: 'arena_rampart_forest',
  tower: 'arena_tower_snow',
  inferno: 'arena_inferno_lava',
};

function resolveCoreTemplateFaction(faction?: FactionOrNeutral): CoreFactionId {
  if (!faction || faction === 'neutral') return 'castle';
  if (isCoreFaction(faction)) return faction;
  return getFactionMeta(faction).visualTemplate ?? 'castle';
}

function hashIdIndex(id: string, length: number): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0) % Math.max(1, length);
}

function resolveTemplateCreatureId(creatureId: string): string {
  const def = CREATURES[creatureId];
  const tplFaction = resolveCoreTemplateFaction(def?.faction);
  const tier = def?.tier ?? 1;
  const wantUpgraded = Boolean(def?.upgraded);
  let sameTierBase: string | null = null;
  for (const [id, c] of Object.entries(CREATURES)) {
    if (id.startsWith('custom_')) continue;
    if (c.faction === tplFaction && c.tier === tier) {
      if (Boolean(c.upgraded) === wantUpgraded) return id;
      if (!sameTierBase && !c.upgraded) sameTierBase = id;
    }
  }
  return sameTierBase ?? 'pikeman';
}

// -----------------------------------------------------------------------------
// Illustrated Asset Manifest Adapter & Async PixiJS v8 Loader
// -----------------------------------------------------------------------------

type ManifestCollection = ReadonlySet<string> | Readonly<Record<string, string>>;

interface ActiveAssetManifest {
  heroPortraits: ManifestCollection;
  creaturePortraits: ManifestCollection;
  creatureSprites: ManifestCollection;
  heroBattleSprites?: ManifestCollection;
  terrainTextures: ManifestCollection;
  mapObjects: ManifestCollection;
  townPanoramas?: ManifestCollection;
  combatArenas?: ManifestCollection;
  resourceIcons: ManifestCollection;
  buildingIcons: ManifestCollection;
  spellIcons: ManifestCollection;
  skillIcons: ManifestCollection;
  artifactIcons: ManifestCollection;
}

let activeManifest: ActiveAssetManifest = { ...ASSET_MANIFEST };

export function configureAssetManifest(manifest: Partial<ActiveAssetManifest>): void {
  activeManifest = { ...activeManifest, ...manifest };
}

const ASSET_BASE = (import.meta.env?.BASE_URL ?? '/').replace(/\/+$/, '');

export function resolveAssetUrl(path: string): string {
  if (!path.startsWith('/')) return path;
  return ASSET_BASE ? `${ASSET_BASE}${path}` : path;
}

function manifestResolveUrl(
  col: ManifestCollection,
  id: string,
  defaultDir: string,
): string | null {
  if (col instanceof Set) {
    return col.has(id) ? resolveAssetUrl(`${defaultDir}/${id}.png`) : null;
  }
  const rec = col as Readonly<Record<string, string>>;
  const val = rec[id];
  if (typeof val === 'string' && val.length > 0) {
    return resolveAssetUrl(val.startsWith('/') ? val : `${defaultDir}/${val}`);
  }
  return null;
}

function manifestKeys(col: ManifestCollection): string[] {
  if (col instanceof Set) return Array.from(col);
  return Object.keys(col as Readonly<Record<string, string>>);
}

const illustratedTextureCache = new Map<string, Texture>();
const illustratedTexturePending = new Map<string, Promise<Texture>>();
const illustratedImageCache = new Map<string, HTMLImageElement>();
const illustratedImagePending = new Map<string, Promise<HTMLImageElement | null>>();

/**
 * Loads an illustrated PNG texture via PixiJS v8 `Assets.load`, caching the
 * result and falling back gracefully to a procedural `Texture` if unavailable.
 */
export async function loadIllustratedTexture(
  url: string,
  fallback: () => Texture,
): Promise<Texture> {
  const cached = illustratedTextureCache.get(url);
  if (cached) return cached;

  const inflight = illustratedTexturePending.get(url);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const loaded = url.startsWith('data:')
        ? await loadCustomArtTexture(`custom:${url.slice(0, 48)}:${url.length}`, url, 1536, 864)
        : await Assets.load<Texture>(url);
      if (loaded && loaded.width > 1 && loaded.height > 1) {
        illustratedTextureCache.set(url, loaded);
        return loaded;
      }
    } catch {
      // Graceful fallback when illustrated asset is unavailable (e.g. headless test)
    }
    return fallback();
  })();

  illustratedTexturePending.set(url, promise);
  try {
    return await promise;
  } finally {
    illustratedTexturePending.delete(url);
  }
}

function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  const cached = illustratedImageCache.get(url);
  if (cached) return Promise.resolve(cached);
  const inflight = illustratedImagePending.get(url);
  if (inflight) return inflight;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      illustratedImageCache.set(url, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });

  illustratedImagePending.set(url, promise);
  return promise.finally(() => {
    illustratedImagePending.delete(url);
  });
}

export function getHomeScreenBackdropUrl(): string {
  return resolveAssetUrl('/assets/bg/home_screen.png');
}

export function getChroniclzCrestUrl(): string {
  return resolveAssetUrl('/assets/icons/ui/chroniclz_crest.png');
}

export function getFactionCrestUrl(faction: FactionId): string {
  ensureCustomVisualsSubscribed();
  if (isCustomFaction(faction)) {
    return (
      customCrestUrls.get(faction) ??
      resolveAssetUrl(`/assets/icons/factions/${getFactionMeta(faction).visualTemplate ?? 'castle'}.png`)
    );
  }
  return resolveAssetUrl(`/assets/icons/factions/${faction}.png`);
}

// -----------------------------------------------------------------------------
// Deterministic PRNG & Hand-Inked Canvas2D Helpers
// -----------------------------------------------------------------------------

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createHiDpiCanvas(
  logicalW: number,
  logicalH: number,
  dpr = 2,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(logicalW * dpr);
  canvas.height = Math.round(logicalH * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context');
  }
  ctx.scale(dpr, dpr);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return { canvas, ctx };
}

function shadeHex(hex: string, percent: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + Math.round(2.55 * percent)));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + Math.round(2.55 * percent)));
  const b = Math.min(255, Math.max(0, (num & 0xff) + Math.round(2.55 * percent)));
  return `rgb(${r}, ${g}, ${b})`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  alpha = 0.5,
): void {
  const grad = ctx.createRadialGradient(cx, cy, rx * 0.1, cx, cy, rx);
  grad.addColorStop(0, `rgba(6, 8, 14, ${alpha})`);
  grad.addColorStop(0.68, `rgba(6, 8, 14, ${alpha * 0.45})`);
  grad.addColorStop(1, 'rgba(6, 8, 14, 0)');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

function drawInkHatching(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  step = 4,
  alpha = 0.25,
): void {
  ctx.save();
  ctx.strokeStyle = `rgba(9, 8, 16, ${alpha})`;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let dx = -h; dx < w + h; dx += step) {
    ctx.moveTo(x + dx, y);
    ctx.lineTo(x + dx - h * 0.45, y + h);
  }
  ctx.stroke();
  ctx.restore();
}

function drawWavingPennant(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: PlayerColor,
  scale = 1,
  phase = 0,
): void {
  const c = PLAYER_COLOR_HEX[color] ?? PLAYER_COLOR_HEX.blue;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Ornate spear-tipped pole
  ctx.strokeStyle = '#2d1c10';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -25);
  ctx.stroke();

  ctx.fillStyle = '#f5d26b';
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(3, -24);
  ctx.lineTo(-3, -24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#140e08';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Flowing gilded swallow-tail pennant
  const wave = Math.sin(phase) * 2.2;
  const wave2 = Math.cos(phase * 1.15) * 1.8;
  const grad = ctx.createLinearGradient(0, -24, 20, -13);
  grad.addColorStop(0, c.light);
  grad.addColorStop(0.45, c.primary);
  grad.addColorStop(1, c.dark);

  ctx.beginPath();
  ctx.moveTo(1, -24);
  ctx.quadraticCurveTo(10, -25 + wave, 20, -21 + wave2);
  ctx.lineTo(14, -17 + wave * 0.6);
  ctx.lineTo(20, -13 + wave2);
  ctx.quadraticCurveTo(10, -15 + wave, 1, -14);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#0d0a12';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Gold heraldic border trim
  ctx.strokeStyle = 'rgba(252, 224, 134, 0.85)';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(2, -19);
  ctx.quadraticCurveTo(9, -20 + wave * 0.7, 14, -17 + wave * 0.5);
  ctx.stroke();

  ctx.restore();
}

// -----------------------------------------------------------------------------
// Painterly Textured Terrain, Autotiled Shorelines & Detailed Roads (2x HiDPI)
// -----------------------------------------------------------------------------

function renderTerrainTile(
  terrain: TerrainType,
  variant: number,
  isNecroCorrupted = false,
  waterFrame = 0,
): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const rng = makeRng(hashString(`v2_${terrain}_${variant}_${isNecroCorrupted ? 'n' : 'c'}`));

  const baseColors: Record<TerrainType, [string, string, string]> = {
    grass: ['#376934', '#49803f', '#274d26'],
    dirt: isNecroCorrupted
      ? ['#22292a', '#2e3838', '#151b1d']
      : ['#6c4f37', '#826043', '#513926'],
    sand: ['#c6a468', '#d9b97e', '#a4834b'],
    snow: ['#cfe0f0', '#e6f1fa', '#a6bed6'],
    swamp: ['#283b2e', '#364f3c', '#1b2920'],
    rough: ['#685b4b', '#7d6e5a', '#4d4337'],
    lava: ['#311c1f', '#422325', '#1d1013'],
    subterranean: ['#232030', '#312c42', '#171421'],
    water: ['#123f66', '#1a5687', '#0b2b47'],
    rock: ['#212129', '#2f2f3b', '#131319'],
  };

  const [c1, c2, c3] = baseColors[terrain] ?? baseColors.grass;

  // Layered painterly base wash
  const bg = ctx.createLinearGradient(0, 0, S, S);
  bg.addColorStop(0, c2);
  bg.addColorStop(0.52, c1);
  bg.addColorStop(1, c3);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Organic FBM-like mottled painterly brushstrokes (14 overlapping soft blotches)
  for (let i = 0; i < 14; i++) {
    const px = rng() * S;
    const py = rng() * S;
    const pr = 7 + rng() * 16;
    const rg = ctx.createRadialGradient(px, py, 1, px, py, pr);
    const bright = rng() > 0.48;
    rg.addColorStop(
      0,
      bright ? 'rgba(255, 250, 224, 0.085)' : 'rgba(8, 11, 18, 0.14)',
    );
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stippled painterly micro-grain
  for (let i = 0; i < 28; i++) {
    const gx = rng() * S;
    const gy = rng() * S;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,240,0.06)' : 'rgba(6,8,14,0.12)';
    ctx.fillRect(gx, gy, 1.5 + rng() * 2, 1.2 + rng() * 1.4);
  }

  if (terrain === 'grass') {
    // Layered inked grass blade clusters
    for (let i = 0; i < 18; i++) {
      const gx = 4 + rng() * (S - 8);
      const gy = 6 + rng() * (S - 9);
      ctx.strokeStyle = 'rgba(17, 38, 18, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(gx, gy + 0.8);
      ctx.quadraticCurveTo(gx - 2, gy - 4, gx - 3.5, gy - 6.5);
      ctx.moveTo(gx, gy + 0.8);
      ctx.quadraticCurveTo(gx + 1.5, gy - 4.5, gx + 3.2, gy - 6);
      ctx.stroke();

      ctx.strokeStyle = rng() > 0.35 ? 'rgba(132, 194, 88, 0.58)' : 'rgba(92, 152, 66, 0.52)';
      ctx.lineWidth = 0.95;
      ctx.stroke();
    }
    // Tiny stone pebbles & wildflowers
    const pebbles = 3 + (variant % 3);
    for (let i = 0; i < pebbles; i++) {
      ctx.fillStyle = 'rgba(148, 156, 166, 0.45)';
      ctx.beginPath();
      ctx.ellipse(6 + rng() * 52, 6 + rng() * 52, 2.2, 1.3, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    const flowers = variant % 2 === 0 ? 4 : 2;
    const fCols = ['#fef08a', '#f8fafc', '#fca5a5', '#93c5fd'];
    for (let i = 0; i < flowers; i++) {
      const fx = 7 + rng() * 50;
      const fy = 7 + rng() * 50;
      ctx.fillStyle = fCols[Math.floor(rng() * fCols.length)];
      ctx.beginPath();
      ctx.arc(fx, fy, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (terrain === 'dirt') {
    // Cracked earth + stones + Necropolis dark-fantasy spectral fissures
    for (let i = 0; i < 14; i++) {
      const px = 4 + rng() * 56;
      const py = 4 + rng() * 56;
      ctx.fillStyle = isNecroCorrupted
        ? 'rgba(12, 16, 20, 0.55)'
        : 'rgba(56, 38, 22, 0.44)';
      ctx.beginPath();
      ctx.ellipse(px, py, 2 + rng() * 3, 1.2 + rng() * 1.6, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hand-inked ground cracks
    ctx.strokeStyle = isNecroCorrupted ? 'rgba(8, 12, 15, 0.72)' : 'rgba(42, 28, 16, 0.45)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 4; i++) {
      let cx = 6 + rng() * 52;
      let cy = 6 + rng() * 52;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 3; s++) {
        cx += (rng() - 0.5) * 18;
        cy += (rng() - 0.5) * 18;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
    if (isNecroCorrupted) {
      // Subtle spectral teal-emerald fissures matching the concept art
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.28)';
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 2; i++) {
        let cx = 10 + rng() * 44;
        let cy = 10 + rng() * 44;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 3; s++) {
          cx += (rng() - 0.5) * 16;
          cy += (rng() - 0.5) * 16;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    }
  } else if (terrain === 'sand') {
    ctx.strokeStyle = 'rgba(255, 245, 214, 0.36)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      const ry = 8 + i * 12 + rng() * 4;
      ctx.beginPath();
      ctx.moveTo(2, ry);
      ctx.bezierCurveTo(20, ry - 4.5, 42, ry + 4.5, S - 2, ry - 1);
      ctx.stroke();
    }
  } else if (terrain === 'snow') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.7;
    for (let i = 0; i < 4; i++) {
      const sy = 10 + i * 14 + rng() * 5;
      ctx.beginPath();
      ctx.moveTo(3, sy);
      ctx.quadraticCurveTo(32, sy - 5, S - 3, sy + 2);
      ctx.stroke();
    }
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(4 + rng() * 56, 4 + rng() * 56, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (terrain === 'swamp') {
    for (let i = 0; i < 3; i++) {
      const px = 14 + rng() * 36;
      const py = 14 + rng() * 36;
      const rx = 8 + rng() * 7;
      const ry = 4.5 + rng() * 4;
      ctx.fillStyle = 'rgba(14, 42, 34, 0.72)';
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rng() * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.32)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  } else if (terrain === 'rough') {
    for (let i = 0; i < 12; i++) {
      const rx = 5 + rng() * 54;
      const ry = 5 + rng() * 54;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(175, 160, 138, 0.48)' : 'rgba(54, 44, 34, 0.52)';
      ctx.beginPath();
      ctx.moveTo(rx, ry - 3.5);
      ctx.lineTo(rx + 4.5, ry);
      ctx.lineTo(rx + 1.5, ry + 3.5);
      ctx.lineTo(rx - 3.5, ry + 1.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 16, 12, 0.35)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  } else if (terrain === 'lava') {
    ctx.strokeStyle = '#ff5e14';
    ctx.lineWidth = 2.8;
    ctx.shadowColor = '#ff3c00';
    ctx.shadowBlur = 6;
    for (let i = 0; i < 3; i++) {
      let lx = 6 + rng() * 52;
      let ly = 6 + rng() * 52;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      for (let s = 0; s < 3; s++) {
        lx += (rng() - 0.5) * 24;
        ly += (rng() - 0.5) * 24;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (terrain === 'subterranean') {
    // Carved basalt flagstones & cyan crystal flecks
    ctx.strokeStyle = 'rgba(9, 8, 16, 0.58)';
    ctx.lineWidth = 1.25;
    for (let i = 0; i < 6; i++) {
      const sx = rng() * S;
      const sy = rng() * S;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rng() - 0.5) * 26, sy + (rng() - 0.5) * 26);
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.34)' : 'rgba(168, 85, 247, 0.3)';
      ctx.beginPath();
      ctx.arc(8 + rng() * 48, 8 + rng() * 48, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (terrain === 'water') {
    const phase = (waterFrame / 6) * Math.PI * 2;
    // Deep shimmering ocean swells
    for (let row = 0; row < 4; row++) {
      const y = 9 + row * 15 + Math.sin(phase + row * 1.35) * 2.2;
      const shift = Math.cos(phase + row) * 4.5;
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(3 + shift, y);
      ctx.quadraticCurveTo(18 + shift, y - 3.6, 32 + shift, y);
      ctx.quadraticCurveTo(46 + shift, y + 3.6, 61 + shift, y);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const sx = ((10 + i * 11 + waterFrame * 6) % 58) + 3;
      const sy = ((11 + i * 13) % 54) + 4;
      const alpha = 0.25 + 0.45 * Math.abs(Math.sin(phase + i));
      ctx.fillStyle = `rgba(224, 246, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (terrain === 'rock') {
    ctx.strokeStyle = 'rgba(8, 8, 14, 0.72)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 6; i++) {
      const rx = 6 + rng() * 52;
      const ry = 6 + rng() * 52;
      ctx.fillStyle = 'rgba(58, 58, 74, 0.48)';
      ctx.beginPath();
      ctx.moveTo(rx - 9, ry + 5);
      ctx.lineTo(rx - 2, ry - 7);
      ctx.lineTo(rx + 10, ry + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Subtle dark-fantasy grid line (matches left panel of concept art!)
  ctx.strokeStyle = isNecroCorrupted
    ? 'rgba(120, 175, 165, 0.08)'
    : 'rgba(255, 255, 255, 0.055)';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(0.45, 0.45, S - 0.9, S - 0.9);

  return canvas;
}

/**
 * Autotiled rounded shoreline foam & beach/cliff edge overlay rendered onto
 * water tiles bordering land (4-bit mask: 1=N, 2=E, 4=S, 8=W).
 */
function renderShorelineTile(landMask: number): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const m = landMask & 0xff;
  if (m === 0) return canvas;

  const drawSoftShelfEdge = (side: 'n' | 'e' | 's' | 'w') => {
    ctx.save();
    if (side === 'e') {
      ctx.translate(S, 0);
      ctx.rotate(Math.PI / 2);
    } else if (side === 's') {
      ctx.translate(S, S);
      ctx.rotate(Math.PI);
    } else if (side === 'w') {
      ctx.translate(0, S);
      ctx.rotate(-Math.PI / 2);
    }

    // Smooth wet-sand -> warm shallows -> aqua -> deep water (zero harsh black boxes!)
    const shelf = ctx.createLinearGradient(0, -1, 0, 26);
    shelf.addColorStop(0, 'rgba(164, 140, 100, 0.58)');
    shelf.addColorStop(0.24, 'rgba(148, 134, 100, 0.42)');
    shelf.addColorStop(0.46, 'rgba(92, 166, 178, 0.30)');
    shelf.addColorStop(0.72, 'rgba(176, 224, 238, 0.14)');
    shelf.addColorStop(1, 'rgba(43, 109, 127, 0)');
    ctx.fillStyle = shelf;
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.lineTo(S, -1);
    ctx.lineTo(S, 22);
    ctx.bezierCurveTo(S * 0.72, 27, S * 0.52, 18, S * 0.28, 25);
    ctx.bezierCurveTo(S * 0.14, 28, S * 0.05, 22, 0, 22);
    ctx.closePath();
    ctx.fill();

    // Soft diffused lacy surf crest (endpoints match cleanly across adjacent tiles)
    ctx.strokeStyle = 'rgba(232, 248, 255, 0.26)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 10.5);
    ctx.bezierCurveTo(S * 0.28, 7.5, S * 0.62, 13.5, S, 10.5);
    ctx.stroke();

    ctx.restore();
  };

  const drawConcaveCorner = (cx: number, cy: number, startAngle: number, endAngle: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, S, S);
    ctx.clip();

    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 34);
    g.addColorStop(0, 'rgba(164, 140, 100, 0.58)');
    g.addColorStop(0.32, 'rgba(142, 136, 102, 0.40)');
    g.addColorStop(0.60, 'rgba(92, 166, 178, 0.24)');
    g.addColorStop(0.84, 'rgba(176, 224, 238, 0.10)');
    g.addColorStop(1, 'rgba(43, 109, 127, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 34, startAngle, endAngle);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(232, 248, 255, 0.26)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, 15.5, startAngle, endAngle);
    ctx.stroke();
    ctx.restore();
  };

  const drawSoftCorner = (cx: number, cy: number) => {
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 28);
    g.addColorStop(0, 'rgba(164, 140, 100, 0.55)');
    g.addColorStop(0.32, 'rgba(122, 142, 126, 0.34)');
    g.addColorStop(0.62, 'rgba(128, 198, 212, 0.16)');
    g.addColorStop(1, 'rgba(43, 109, 127, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 28, 0, Math.PI * 2);
    ctx.fill();
  };

  if (m & 1) drawSoftShelfEdge('n');
  if (m & 2) drawSoftShelfEdge('e');
  if (m & 4) drawSoftShelfEdge('s');
  if (m & 8) drawSoftShelfEdge('w');

  // Smooth concave inner bay rounding where two adjacent cardinal land edges meet
  if ((m & 1) && (m & 2)) drawConcaveCorner(S, 0, Math.PI * 0.5, Math.PI);
  if ((m & 2) && (m & 4)) drawConcaveCorner(S, S, Math.PI, Math.PI * 1.5);
  if ((m & 4) && (m & 8)) drawConcaveCorner(0, S, -Math.PI * 0.5, 0);
  if ((m & 8) && (m & 1)) drawConcaveCorner(0, 0, 0, Math.PI * 0.5);

  // Soft outer diagonal corner rounding (NE=16, SE=32, SW=64, NW=128)
  if ((m & 16) && !(m & 1) && !(m & 2)) drawSoftCorner(S, 0);
  if ((m & 32) && !(m & 4) && !(m & 2)) drawSoftCorner(S, S);
  if ((m & 64) && !(m & 4) && !(m & 8)) drawSoftCorner(0, S);
  if ((m & 128) && !(m & 1) && !(m & 8)) drawSoftCorner(0, 0);

  return canvas;
}

// -----------------------------------------------------------------------------
// Hand-Inked Obstacles (Alpine Conifers, Gnarled Dead Trees, Craggy Mountains)
// -----------------------------------------------------------------------------

function renderObstacle(
  kind: MapObstacleKind,
  variant: number,
  terrain: TerrainType = 'grass',
): HTMLCanvasElement {
  const S = 84;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const rng = makeRng(hashString(`obs_v2_${kind}_${variant}_${terrain}`));

  if (kind === 'mountain') {
    drawGroundShadow(ctx, 42, 69, 35, 11, 0.52);
    const isLava = terrain === 'lava';
    const isSnow = terrain === 'snow';
    const isSub = terrain === 'subterranean';
    const peaks = [
      { cx: 24, top: 26, w: 23 },
      { cx: 60, top: 30, w: 21 },
      { cx: 42, top: 10, w: 30 },
    ];
    for (const pk of peaks) {
      const grad = ctx.createLinearGradient(pk.cx - pk.w, pk.top, pk.cx + pk.w, 70);
      if (isLava) {
        grad.addColorStop(0, '#613834');
        grad.addColorStop(0.55, '#331c20');
        grad.addColorStop(1, '#160b0e');
      } else if (isSub) {
        grad.addColorStop(0, '#5d5378');
        grad.addColorStop(0.55, '#332b47');
        grad.addColorStop(1, '#151121');
      } else {
        grad.addColorStop(0, '#96a1b2');
        grad.addColorStop(0.52, '#5a6372');
        grad.addColorStop(1, '#262b35');
      }
      ctx.beginPath();
      ctx.moveTo(pk.cx - pk.w, 70);
      ctx.lineTo(pk.cx - pk.w * 0.42, pk.top + 18);
      ctx.lineTo(pk.cx - pk.w * 0.16, pk.top + 9);
      ctx.lineTo(pk.cx, pk.top);
      ctx.lineTo(pk.cx + pk.w * 0.25, pk.top + 14);
      ctx.lineTo(pk.cx + pk.w * 0.55, pk.top + 26);
      ctx.lineTo(pk.cx + pk.w, 70);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = '#0c0e14';
      ctx.lineWidth = 1.9;
      ctx.stroke();

      // Sunlit left facet + inked ridge line + right cross-hatching
      ctx.fillStyle = isLava ? 'rgba(255, 118, 56, 0.26)' : 'rgba(240, 248, 255, 0.24)';
      ctx.beginPath();
      ctx.moveTo(pk.cx, pk.top);
      ctx.lineTo(pk.cx - pk.w * 0.42, pk.top + 18);
      ctx.lineTo(pk.cx - pk.w * 0.16, 66);
      ctx.lineTo(pk.cx + 3, 28);
      ctx.closePath();
      ctx.fill();

      // Inked crag ridge fracture
      ctx.strokeStyle = '#11131c';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(pk.cx, pk.top + 4);
      ctx.lineTo(pk.cx - 3, pk.top + 24);
      ctx.lineTo(pk.cx + 5, pk.top + 42);
      ctx.lineTo(pk.cx + 1, 68);
      ctx.stroke();

      if (!isLava && !isSub) {
        ctx.fillStyle = isSnow ? '#ffffff' : 'rgba(242, 249, 255, 0.9)';
        ctx.beginPath();
        ctx.moveTo(pk.cx, pk.top);
        ctx.lineTo(pk.cx - pk.w * 0.34, pk.top + 15);
        ctx.lineTo(pk.cx - 4, pk.top + 11);
        ctx.lineTo(pk.cx + 3, pk.top + 17);
        ctx.lineTo(pk.cx + pk.w * 0.28, pk.top + 13);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (isLava && pk.top === 10) {
        ctx.fillStyle = '#ff6b1a';
        ctx.beginPath();
        ctx.ellipse(pk.cx, pk.top + 2, 6, 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'forest') {
    const isDead = terrain === 'dirt' || terrain === 'lava' || terrain === 'swamp';
    const isSnow = terrain === 'snow';
    drawGroundShadow(ctx, 42, 68, 31, 10, 0.46);
    const trees = [
      { x: 23, y: 60, s: 0.88 },
      { x: 59, y: 62, s: 0.85 },
      { x: 41, y: 67, s: 1.08 },
    ];
    for (const tr of trees) {
      ctx.save();
      ctx.translate(tr.x, tr.y);
      ctx.scale(tr.s, tr.s);

      if (isDead) {
        // Gnarled hand-inked gothic dead tree (directly matching concept art!)
        ctx.fillStyle = '#1c1721';
        ctx.strokeStyle = '#09070c';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-5, 0);
        ctx.quadraticCurveTo(-3, -12, -2, -24);
        ctx.lineTo(2.5, -24);
        ctx.quadraticCurveTo(3.5, -12, 5.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Twisting forked dark branches
        ctx.strokeStyle = '#110e16';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.quadraticCurveTo(-8, -26, -15, -34);
        ctx.moveTo(-7, -25);
        ctx.lineTo(-17, -23);
        ctx.moveTo(0, -20);
        ctx.quadraticCurveTo(8, -28, 14, -38);
        ctx.moveTo(6, -28);
        ctx.lineTo(16, -27);
        ctx.moveTo(0, -22);
        ctx.lineTo(-2, -41);
        ctx.stroke();

        // Fine twig tips
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-15, -34);
        ctx.lineTo(-20, -39);
        ctx.moveTo(14, -38);
        ctx.lineTo(19, -42);
        ctx.moveTo(-2, -41);
        ctx.lineTo(4, -46);
        ctx.stroke();
      } else {
        // Tapered bark trunk
        ctx.fillStyle = '#472c1a';
        ctx.strokeStyle = '#120a05';
        ctx.lineWidth = 1.4;
        ctx.fillRect(-3.8, -15, 7.6, 16);
        ctx.strokeRect(-3.8, -15, 7.6, 16);

        // Multi-tiered hand-inked alpine conifer
        const tiers = [
          { y: -11, w: 19, h: 17 },
          { y: -22, w: 15.5, h: 16 },
          { y: -32, w: 11.5, h: 14 },
          { y: -41, w: 7.5, h: 11 },
        ];
        for (const t of tiers) {
          const grad = ctx.createLinearGradient(-t.w, t.y - t.h, t.w, t.y);
          grad.addColorStop(0, isSnow ? '#6c9c90' : '#5aa648');
          grad.addColorStop(0.55, isSnow ? '#2d574d' : '#28632d');
          grad.addColorStop(1, '#112b17');
          ctx.beginPath();
          ctx.moveTo(0, t.y - t.h);
          ctx.lineTo(t.w * 0.55, t.y - t.h * 0.35);
          ctx.lineTo(t.w, t.y);
          ctx.quadraticCurveTo(t.w * 0.35, t.y + 3, 0, t.y + 1);
          ctx.quadraticCurveTo(-t.w * 0.35, t.y + 3, -t.w, t.y);
          ctx.lineTo(-t.w * 0.55, t.y - t.h * 0.35);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.strokeStyle = '#0c1c10';
          ctx.lineWidth = 1.45;
          ctx.stroke();

          if (isSnow) {
            ctx.fillStyle = 'rgba(240, 249, 255, 0.88)';
            ctx.beginPath();
            ctx.moveTo(0, t.y - t.h);
            ctx.lineTo(t.w * 0.55, t.y - t.h * 0.42);
            ctx.lineTo(-t.w * 0.55, t.y - t.h * 0.45);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }
  } else if (kind === 'cavern_wall') {
    drawGroundShadow(ctx, 42, 69, 32, 10, 0.58);
    const grad = ctx.createLinearGradient(14, 12, 70, 70);
    grad.addColorStop(0, '#5a5078');
    grad.addColorStop(0.5, '#2f2745');
    grad.addColorStop(1, '#130f20');
    ctx.beginPath();
    ctx.moveTo(12, 69);
    ctx.lineTo(18, 22);
    ctx.lineTo(34, 10);
    ctx.lineTo(54, 14);
    ctx.lineTo(68, 30);
    ctx.lineTo(72, 69);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = '#0a0812';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Glowing cyan/amethyst cavern crystals
    const crystals = [
      { x: 35, y: 42, h: 18, a: -0.22, col: '#38bdf8' },
      { x: 46, y: 45, h: 14, a: 0.25, col: '#a855f7' },
    ];
    for (const c of crystals) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.a);
      ctx.fillStyle = c.col;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(0, -c.h);
      ctx.lineTo(4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0b0914';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.moveTo(-2, -1);
      ctx.lineTo(0, -c.h);
      ctx.lineTo(0.6, -1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  } else if (kind === 'reef') {
    ctx.strokeStyle = 'rgba(224, 246, 255, 0.72)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(42, 56, 26, 11, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(20, 56);
    ctx.lineTo(31, 24);
    ctx.lineTo(43, 38);
    ctx.lineTo(54, 18);
    ctx.lineTo(64, 56);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0b101c';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else if (kind === 'ruins') {
    drawGroundShadow(ctx, 42, 68, 28, 9, 0.48);
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(24, 66);
    ctx.lineTo(24, 34);
    ctx.arc(42, 34, 18, Math.PI, 0);
    ctx.lineTo(60, 66);
    ctx.stroke();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  } else if (kind === 'standing_stones') {
    drawGroundShadow(ctx, 42, 68, 26, 8, 0.46);
    for (const st of [
      { x: 26, h: 32 },
      { x: 42, h: 42 },
      { x: 58, h: 28 },
    ]) {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(st.x - 6, 66 - st.h, 12, st.h);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(st.x - 6, 66 - st.h, 12, st.h);
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(st.x - 1, 66 - st.h * 0.65, 2, st.h * 0.3);
    }
  } else if (kind === 'boulder' || kind === 'bone_cairn') {
    drawGroundShadow(ctx, 42, 67, 27, 9, 0.5);
    ctx.fillStyle = kind === 'bone_cairn' ? '#57534e' : '#4b5563';
    ctx.beginPath();
    ctx.moveTo(16, 66);
    ctx.lineTo(26, 36);
    ctx.lineTo(46, 26);
    ctx.lineTo(66, 44);
    ctx.lineTo(68, 66);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else if (kind === 'cavern_fungi') {
    drawGroundShadow(ctx, 42, 68, 24, 8, 0.45);
    for (const m of [
      { x: 30, y: 46, r: 10 },
      { x: 52, y: 48, r: 9 },
      { x: 42, y: 34, r: 14 },
    ]) {
      ctx.fillStyle = '#5eead4';
      ctx.fillRect(m.x - 3, m.y, 6, 66 - m.y);
      ctx.fillStyle = '#14b8a6';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  } else if (kind === 'stalagmite') {
    drawGroundShadow(ctx, 42, 68, 26, 8, 0.5);
    for (const sp of [
      { x: 26, h: 34, w: 9 },
      { x: 42, h: 48, w: 12 },
      { x: 58, h: 30, w: 8 },
    ]) {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(sp.x - sp.w, 66);
      ctx.lineTo(sp.x, 66 - sp.h);
      ctx.lineTo(sp.x + sp.w, 66);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  } else if (kind === 'waterfall_cliff') {
    drawGroundShadow(ctx, 42, 70, 32, 10, 0.5);
    ctx.fillStyle = '#4b5563';
    ctx.beginPath();
    ctx.moveTo(14, 68);
    ctx.lineTo(24, 16);
    ctx.lineTo(60, 16);
    ctx.lineTo(70, 68);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(34, 18, 16, 48);
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.ellipse(42, 66, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'ice_arch' || kind === 'snow_ruins') {
    drawGroundShadow(ctx, 42, 68, 28, 9, 0.4);
    ctx.strokeStyle = kind === 'ice_arch' ? '#7dd3fc' : '#e2e8f0';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(22, 66);
    ctx.lineTo(22, 34);
    ctx.arc(42, 34, 20, Math.PI, 0);
    ctx.lineTo(62, 66);
    ctx.stroke();
  } else if (kind === 'scenic_pond') {
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.ellipse(42, 50, 30, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#57534e';
    ctx.lineWidth = 4;
    ctx.stroke();
  } else if (kind === 'fallen_log') {
    drawGroundShadow(ctx, 42, 64, 30, 8, 0.42);
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.ellipse(42, 52, 28, 10, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4d7c0f';
    ctx.fillRect(22, 42, 32, 6);
  } else if (kind === 'ancient_statue' || kind === 'ruined_wall') {
    drawGroundShadow(ctx, 42, 68, 26, 8, 0.45);
    ctx.fillStyle = '#9ca3af';
    ctx.fillRect(kind === 'ruined_wall' ? 18 : 30, kind === 'ruined_wall' ? 30 : 20, kind === 'ruined_wall' ? 48 : 24, kind === 'ruined_wall' ? 38 : 48);
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(kind === 'ruined_wall' ? 18 : 30, kind === 'ruined_wall' ? 30 : 20, kind === 'ruined_wall' ? 48 : 24, kind === 'ruined_wall' ? 38 : 48);
  } else if (kind === 'desert_mesa') {
    drawGroundShadow(ctx, 42, 68, 30, 9, 0.45);
    ctx.strokeStyle = '#c2410c';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(20, 66);
    ctx.lineTo(28, 30);
    ctx.lineTo(56, 30);
    ctx.lineTo(64, 66);
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(18, 13, 16, 0.78)';
    ctx.beginPath();
    ctx.ellipse(42, 48, 26, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6b5344';
    ctx.lineWidth = 3;
    ctx.stroke();
    const glow = ctx.createRadialGradient(42, 48, 2, 42, 48, 20);
    glow.addColorStop(0, rng() > 0.5 ? 'rgba(255, 90, 20, 0.52)' : 'rgba(12, 9, 14, 0.85)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fill();
  }

  return canvas;
}

// -----------------------------------------------------------------------------
// Anatomically Proportioned Hand-Inked Graphic-Novel Combat Creatures (All 32)
// -----------------------------------------------------------------------------

interface CreatureVisualSpec {
  size: 1 | 2;
  faction: FactionOrNeutral;
  upgraded: boolean;
  archetype:
    | 'pikeman'
    | 'archer'
    | 'griffin'
    | 'swordsman'
    | 'monk'
    | 'cavalier'
    | 'angel'
    | 'skeleton'
    | 'zombie'
    | 'wight'
    | 'vampire'
    | 'lich'
    | 'death_knight'
    | 'bone_dragon'
    | 'dragon';
  primary: string;
  secondary: string;
  accent: string;
  glow?: string;
}

const CREATURE_VISUALS: Record<string, CreatureVisualSpec> = {
  // Castle (14)
  pikeman: { size: 1, faction: 'castle', upgraded: false, archetype: 'pikeman', primary: '#2563eb', secondary: '#cbd5e1', accent: '#d4af37' },
  halberdier: { size: 1, faction: 'castle', upgraded: true, archetype: 'pikeman', primary: '#1d4ed8', secondary: '#e2e8f0', accent: '#facc15', glow: '#fde047' },
  archer: { size: 1, faction: 'castle', upgraded: false, archetype: 'archer', primary: '#2d5a9e', secondary: '#854d0e', accent: '#e5e7eb' },
  marksman: { size: 1, faction: 'castle', upgraded: true, archetype: 'archer', primary: '#1e3a8a', secondary: '#713f12', accent: '#fbbf24', glow: '#93c5fd' },
  griffin: { size: 2, faction: 'castle', upgraded: false, archetype: 'griffin', primary: '#a86b34', secondary: '#ebd9bd', accent: '#f59e0b' },
  royal_griffin: { size: 2, faction: 'castle', upgraded: true, archetype: 'griffin', primary: '#dbe4ef', secondary: '#f8fafc', accent: '#eab308', glow: '#fde68a' },
  swordsman: { size: 1, faction: 'castle', upgraded: false, archetype: 'swordsman', primary: '#94a3b8', secondary: '#1d4ed8', accent: '#e2e8f0' },
  crusader: { size: 1, faction: 'castle', upgraded: true, archetype: 'swordsman', primary: '#f1f5f9', secondary: '#1e40af', accent: '#f59e0b', glow: '#fef08a' },
  monk: { size: 1, faction: 'castle', upgraded: false, archetype: 'monk', primary: '#78350f', secondary: '#f3d9b1', accent: '#f59e0b' },
  zealot: { size: 1, faction: 'castle', upgraded: true, archetype: 'monk', primary: '#f1f5f9', secondary: '#1d4ed8', accent: '#facc15', glow: '#60a5fa' },
  cavalier: { size: 2, faction: 'castle', upgraded: false, archetype: 'cavalier', primary: '#1d4ed8', secondary: '#cbd5e1', accent: '#d97706' },
  champion: { size: 2, faction: 'castle', upgraded: true, archetype: 'cavalier', primary: '#facc15', secondary: '#f8fafc', accent: '#dc2626', glow: '#fef08a' },
  angel: { size: 1, faction: 'castle', upgraded: false, archetype: 'angel', primary: '#f8fafc', secondary: '#f59e0b', accent: '#38bdf8', glow: '#bae6fd' },
  archangel: { size: 1, faction: 'castle', upgraded: true, archetype: 'angel', primary: '#fffbeb', secondary: '#f59e0b', accent: '#dc2626', glow: '#fde047' },

  // Necropolis (14)
  skeleton: { size: 1, faction: 'necropolis', upgraded: false, archetype: 'skeleton', primary: '#e2dfd8', secondary: '#52525b', accent: '#a1a1aa' },
  skeleton_warrior: { size: 1, faction: 'necropolis', upgraded: true, archetype: 'skeleton', primary: '#f4f2ec', secondary: '#3f3f46', accent: '#4ade80', glow: '#4ade80' },
  walking_dead: { size: 1, faction: 'necropolis', upgraded: false, archetype: 'zombie', primary: '#5a7852', secondary: '#3d2f27', accent: '#9bb592' },
  zombie: { size: 1, faction: 'necropolis', upgraded: true, archetype: 'zombie', primary: '#48734a', secondary: '#352030', accent: '#84cc16', glow: '#84cc16' },
  wight: { size: 1, faction: 'necropolis', upgraded: false, archetype: 'wight', primary: '#475569', secondary: '#1e293b', accent: '#67e8f9', glow: '#38bdf8' },
  wraith: { size: 1, faction: 'necropolis', upgraded: true, archetype: 'wight', primary: '#3b0764', secondary: '#0f172a', accent: '#34d399', glow: '#a855f7' },
  vampire: { size: 1, faction: 'necropolis', upgraded: false, archetype: 'vampire', primary: '#18181b', secondary: '#881337', accent: '#e2e8f0' },
  vampire_lord: { size: 1, faction: 'necropolis', upgraded: true, archetype: 'vampire', primary: '#09090b', secondary: '#b91c1c', accent: '#c084fc', glow: '#ef4444' },
  lich: { size: 1, faction: 'necropolis', upgraded: false, archetype: 'lich', primary: '#3b1c5c', secondary: '#d6d3d1', accent: '#4ade80', glow: '#4ade80' },
  power_lich: { size: 1, faction: 'necropolis', upgraded: true, archetype: 'lich', primary: '#4c1d95', secondary: '#f5f5f4', accent: '#22d3ee', glow: '#22d3ee' },
  black_knight: { size: 2, faction: 'necropolis', upgraded: false, archetype: 'death_knight', primary: '#27272a', secondary: '#3f3f46', accent: '#ef4444' },
  dread_knight: { size: 2, faction: 'necropolis', upgraded: true, archetype: 'death_knight', primary: '#141418', secondary: '#7f1d1d', accent: '#f97316', glow: '#ef4444' },
  bone_dragon: { size: 2, faction: 'necropolis', upgraded: false, archetype: 'bone_dragon', primary: '#dcd8ce', secondary: '#9a948a', accent: '#4ade80', glow: '#4ade80' },
  ghost_dragon: { size: 2, faction: 'necropolis', upgraded: true, archetype: 'bone_dragon', primary: '#a5f3fc', secondary: '#38bdf8', accent: '#67e8f9', glow: '#22d3ee' },

  // Neutral Dragons
  green_dragon: { size: 2, faction: 'neutral', upgraded: false, archetype: 'dragon', primary: '#15803d', secondary: '#4ade80', accent: '#fde047', glow: '#4ade80' },
  red_dragon: { size: 2, faction: 'neutral', upgraded: false, archetype: 'dragon', primary: '#b91c1c', secondary: '#f97316', accent: '#fde047', glow: '#ef4444' },
  gold_dragon: { size: 2, faction: 'neutral', upgraded: true, archetype: 'dragon', primary: '#d97706', secondary: '#fde047', accent: '#fffbeb', glow: '#facc15' },
  black_dragon: { size: 2, faction: 'neutral', upgraded: true, archetype: 'dragon', primary: '#18181b', secondary: '#581c87', accent: '#ef4444', glow: '#a855f7' },
  azure_dragon: { size: 2, faction: 'neutral', upgraded: true, archetype: 'dragon', primary: '#1d4ed8', secondary: '#38bdf8', accent: '#e0f2fe', glow: '#38bdf8' },
  crystal_dragon: { size: 2, faction: 'neutral', upgraded: true, archetype: 'dragon', primary: '#dc2626', secondary: '#fda4af', accent: '#ffffff', glow: '#fb7185' },
  faerie_dragon: { size: 2, faction: 'neutral', upgraded: true, archetype: 'dragon', primary: '#9333ea', secondary: '#f472b6', accent: '#fde047', glow: '#e879f9' },
  rust_dragon: { size: 2, faction: 'neutral', upgraded: true, archetype: 'dragon', primary: '#9a3412', secondary: '#d97706', accent: '#84cc16', glow: '#f97316' },
};

function getCreatureVisualSpec(creatureId: string): CreatureVisualSpec {
  const existing = CREATURE_VISUALS[creatureId];
  if (existing) return existing;

  const def = CREATURES[creatureId as CreatureId];
  if (def) {
    const isFlying = def.abilities.includes('flying');
    const isShooter = def.abilities.includes('shooter');
    const palette =
      def.faction === 'rampart'
        ? { primary: '#15803d', secondary: '#e2e8f0', accent: '#facc15', glow: '#4ade80' }
        : def.faction === 'tower'
          ? { primary: '#1d4ed8', secondary: '#f1f5f9', accent: '#38bdf8', glow: '#7dd3fc' }
          : def.faction === 'inferno'
            ? { primary: '#991b1b', secondary: '#27272a', accent: '#fb923c', glow: '#f97316' }
            : { primary: '#64748b', secondary: '#cbd5e1', accent: '#f59e0b' };

    return {
      size: def.size,
      faction: def.faction,
      upgraded: def.upgraded,
      archetype: isFlying ? (def.size === 2 ? 'dragon' : 'griffin') : isShooter ? 'archer' : def.size === 2 ? 'cavalier' : 'swordsman',
      primary: palette.primary,
      secondary: palette.secondary,
      accent: palette.accent,
      glow: def.upgraded ? palette.glow : undefined,
    };
  }

  return {
    size: 1,
    faction: 'neutral',
    upgraded: false,
    archetype: 'swordsman',
    primary: '#64748b',
    secondary: '#cbd5e1',
    accent: '#f59e0b',
  };
}

/**
 * Helper to draw a sculpted armored humanoid lower + upper body in dynamic 3/4
 * combat stance (replaces all primitive rectangles with anatomical form!).
 */
function drawArmoredWarriorFrame(
  ctx: CanvasRenderingContext2D,
  opts: {
    armorLight: string;
    armorDark: string;
    tabard: string;
    trim: string;
    cloak?: string;
    heavy?: boolean;
  },
): void {
  const ink = '#0b0912';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.1;

  // Flowing back cloak
  if (opts.cloak) {
    const cg = ctx.createLinearGradient(-22, -74, -30, -8);
    cg.addColorStop(0, opts.cloak);
    cg.addColorStop(1, '#0d0b14');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(-10, -74);
    ctx.quadraticCurveTo(-30, -52, -34, -10);
    ctx.lineTo(-14, -14);
    ctx.lineTo(-6, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Sculpted greaves & boots in wide heroic combat stance
  const legGrad = ctx.createLinearGradient(-18, -36, 18, 0);
  legGrad.addColorStop(0, opts.armorLight);
  legGrad.addColorStop(1, opts.armorDark);
  ctx.fillStyle = legGrad;

  // Back leg
  ctx.beginPath();
  ctx.moveTo(-12, -36);
  ctx.lineTo(-18, -14);
  ctx.lineTo(-22, -2);
  ctx.lineTo(-10, -1);
  ctx.lineTo(-6, -15);
  ctx.lineTo(-3, -34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front leg with knee-cop
  ctx.beginPath();
  ctx.moveTo(2, -34);
  ctx.lineTo(9, -15);
  ctx.lineTo(14, -2);
  ctx.lineTo(25, -1);
  ctx.lineTo(19, -14);
  ctx.lineTo(12, -36);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Armored tassets & heraldic tabard skirt
  const tabGrad = ctx.createLinearGradient(-14, -46, 14, -12);
  tabGrad.addColorStop(0, opts.tabard);
  tabGrad.addColorStop(1, shadeHex(opts.tabard, -28));
  ctx.fillStyle = tabGrad;
  ctx.beginPath();
  ctx.moveTo(-14, -42);
  ctx.lineTo(14, -42);
  ctx.lineTo(17, -18);
  ctx.lineTo(0, -13);
  ctx.lineTo(-17, -18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Broad muscular armored cuirass (tapered V-torso)
  const wTop = opts.heavy ? 21 : 17;
  const chestGrad = ctx.createLinearGradient(-wTop, -76, wTop, -38);
  chestGrad.addColorStop(0, '#f8fafc');
  chestGrad.addColorStop(0.35, opts.armorLight);
  chestGrad.addColorStop(1, opts.armorDark);
  ctx.fillStyle = chestGrad;
  ctx.beginPath();
  ctx.moveTo(-wTop, -74);
  ctx.quadraticCurveTo(0, -80, wTop, -74);
  ctx.lineTo(14, -42);
  ctx.lineTo(-14, -42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Heraldic sash / belt with gold buckle
  ctx.fillStyle = opts.trim;
  ctx.fillRect(-14, -44, 28, 4.5);
  ctx.strokeRect(-14, -44, 28, 4.5);

  // Layered shoulder pauldrons
  for (const dir of [-1, 1]) {
    ctx.fillStyle = chestGrad;
    ctx.beginPath();
    ctx.ellipse(dir * (wTop - 1), -71, opts.heavy ? 11 : 8.5, opts.heavy ? 9 : 7, dir * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = opts.trim;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(dir * (wTop - 1), -71, opts.heavy ? 7 : 5.5, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.1;
  }
}

function drawCreatureIllustration(
  ctx: CanvasRenderingContext2D,
  spec: CreatureVisualSpec,
  cx: number,
  baseY: number,
  scale = 1,
): void {
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(scale, scale);

  // Crisp grounded contact shadow
  drawGroundShadow(ctx, 0, 1, spec.size === 2 ? 54 : 32, spec.size === 2 ? 14 : 9, 0.56);

  // Dramatic backlit rim glow (emerald/cyan for undead, gold/azure for Castle)
  if (spec.glow) {
    const aura = ctx.createRadialGradient(0, -54, 6, 0, -54, spec.size === 2 ? 72 : 52);
    aura.addColorStop(0, `${spec.glow}4d`);
    aura.addColorStop(0.55, `${spec.glow}18`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -54, spec.size === 2 ? 72 : 52, 0, Math.PI * 2);
    ctx.fill();
  }

  const ink = '#0b0912';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.1;

  switch (spec.archetype) {
    case 'pikeman': {
      drawArmoredWarriorFrame(ctx, {
        armorLight: spec.secondary,
        armorDark: '#475569',
        tabard: spec.primary,
        trim: spec.accent,
        cloak: spec.upgraded ? '#1e3a8a' : undefined,
      });

      // Visored kettle/sallet steel helmet
      const helmGrad = ctx.createLinearGradient(-12, -100, 12, -76);
      helmGrad.addColorStop(0, '#f8fafc');
      helmGrad.addColorStop(0.5, spec.secondary);
      helmGrad.addColorStop(1, '#475569');
      ctx.fillStyle = helmGrad;
      ctx.beginPath();
      ctx.arc(0, -88, 12.5, Math.PI, 0);
      ctx.lineTo(15, -78);
      ctx.lineTo(-15, -78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Face shadow & glowing determination
      ctx.fillStyle = '#e5bc9a';
      ctx.fillRect(-7, -84, 14, 7);
      ctx.strokeRect(-7, -84, 14, 7);

      if (spec.upgraded) {
        // Sweeping golden Halberdier crest plume
        ctx.fillStyle = spec.accent;
        ctx.beginPath();
        ctx.moveTo(-2, -101);
        ctx.quadraticCurveTo(-24, -114, -20, -88);
        ctx.quadraticCurveTo(-8, -94, 4, -99);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Long angled Pike / Halberd polearm
      ctx.strokeStyle = '#4a2c16';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(8, -10);
      ctx.lineTo(36, -112);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;

      // Gleaming steel spearhead
      const bladeGrad = ctx.createLinearGradient(28, -128, 44, -96);
      bladeGrad.addColorStop(0, '#ffffff');
      bladeGrad.addColorStop(0.5, '#cbd5e1');
      bladeGrad.addColorStop(1, '#64748b');
      ctx.fillStyle = bladeGrad;
      ctx.beginPath();
      ctx.moveTo(41, -128);
      ctx.lineTo(44, -103);
      ctx.lineTo(31, -107);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (spec.upgraded) {
        // Ornate crescent halberd axe blade + rear spike
        ctx.fillStyle = bladeGrad;
        ctx.beginPath();
        ctx.moveTo(35, -109);
        ctx.quadraticCurveTo(56, -100, 48, -82);
        ctx.quadraticCurveTo(37, -92, 31, -95);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.accent;
        ctx.beginPath();
        ctx.moveTo(31, -106);
        ctx.lineTo(20, -102);
        ctx.lineTo(30, -98);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Detailed heraldic kite shield
      const shGrad = ctx.createLinearGradient(-32, -70, -4, -26);
      shGrad.addColorStop(0, shadeHex(spec.primary, 18));
      shGrad.addColorStop(1, shadeHex(spec.primary, -26));
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.moveTo(-31, -68);
      ctx.lineTo(-5, -68);
      ctx.lineTo(-5, -42);
      ctx.lineTo(-18, -24);
      ctx.lineTo(-31, -42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = spec.accent;
      ctx.fillRect(-19.5, -62, 3, 28);
      ctx.fillRect(-27, -53, 18, 3);
      break;
    }

    case 'archer': {
      drawArmoredWarriorFrame(ctx, {
        armorLight: '#6b4c33',
        armorDark: '#332216',
        tabard: spec.primary,
        trim: spec.accent,
        cloak: shadeHex(spec.primary, -18),
      });

      // Back quiver packed with fletched arrows
      ctx.fillStyle = '#5c3418';
      ctx.save();
      ctx.translate(-16, -68);
      ctx.rotate(-0.35);
      ctx.fillRect(-5, -16, 10, 28);
      ctx.strokeRect(-5, -16, 10, 28);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-3, -16);
      ctx.lineTo(-4, -24);
      ctx.moveTo(1, -16);
      ctx.lineTo(1, -25);
      ctx.moveTo(4, -16);
      ctx.lineTo(5, -23);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.1;

      // Hooded head & feathered ranger cap
      ctx.fillStyle = '#ebbfa0';
      ctx.beginPath();
      ctx.arc(2, -85, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.moveTo(-13, -86);
      ctx.quadraticCurveTo(2, -108, 16, -86);
      ctx.lineTo(12, -82);
      ctx.quadraticCurveTo(2, -90, -10, -82);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Plume
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.ellipse(-11, -98, 4.5, 12, -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Drawn Crossbow (Marksman) or Recurve Longbow (Archer)
      if (spec.upgraded) {
        ctx.strokeStyle = '#5c2d0e';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(6, -62);
        ctx.lineTo(42, -68);
        ctx.stroke();
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(28, -88);
        ctx.quadraticCurveTo(44, -67, 28, -44);
        ctx.stroke();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(28, -88);
        ctx.lineTo(14, -64);
        ctx.lineTo(28, -44);
        ctx.stroke();
        // Glowing bolt tip
        ctx.fillStyle = '#93c5fd';
        ctx.beginPath();
        ctx.moveTo(40, -68);
        ctx.lineTo(51, -70);
        ctx.lineTo(40, -64);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.strokeStyle = '#854d0e';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(22, -98);
        ctx.bezierCurveTo(42, -86, 42, -46, 22, -32);
        ctx.stroke();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(22, -98);
        ctx.lineTo(6, -65);
        ctx.lineTo(22, -32);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(6, -65);
        ctx.lineTo(48, -65);
        ctx.stroke();
      }
      break;
    }

    case 'griffin': {
      // Sweeping layered feathered back wing
      const wingGrad = ctx.createLinearGradient(-64, -124, 16, -42);
      wingGrad.addColorStop(0, '#ffffff');
      wingGrad.addColorStop(0.45, spec.secondary);
      wingGrad.addColorStop(1, spec.primary);
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(-6, -62);
      ctx.quadraticCurveTo(-68, -128, -74, -74);
      ctx.lineTo(-58, -66);
      ctx.lineTo(-68, -54);
      ctx.lineTo(-46, -48);
      ctx.lineTo(-54, -38);
      ctx.quadraticCurveTo(-28, -40, -8, -42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Muscular lion body & hindquarters
      const bGrad = ctx.createLinearGradient(-46, -58, 32, -16);
      bGrad.addColorStop(0, shadeHex(spec.primary, 16));
      bGrad.addColorStop(1, shadeHex(spec.primary, -26));
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.ellipse(-12, -38, 38, 20, -0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tufted lion tail
      ctx.strokeStyle = spec.primary;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-48, -38);
      ctx.bezierCurveTo(-68, -48, -66, -16, -54, -14);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;

      // Rearing eagle talons & hind paws
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.moveTo(14, -28);
      ctx.lineTo(36, -6);
      ctx.lineTo(25, -2);
      ctx.lineTo(10, -22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.moveTo(-36, -24);
      ctx.lineTo(-44, -2);
      ctx.lineTo(-30, -2);
      ctx.lineTo(-24, -22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Feathered eagle chest & fierce head
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(8, -46);
      ctx.quadraticCurveTo(22, -84, 42, -84);
      ctx.quadraticCurveTo(48, -62, 28, -40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hooked golden raptor beak
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(41, -81);
      ctx.quadraticCurveTo(62, -79, 55, -65);
      ctx.lineTo(41, -71);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Front raised feathered wing
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(-8, -54);
      ctx.quadraticCurveTo(-46, -112, -20, -118);
      ctx.quadraticCurveTo(6, -98, 12, -56);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (spec.upgraded) {
        // Royal golden helm crest & barding
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(20, -84);
        ctx.lineTo(29, -100);
        ctx.lineTo(38, -84);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(36, -77, 2.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'swordsman': {
      drawArmoredWarriorFrame(ctx, {
        armorLight: spec.primary,
        armorDark: '#334155',
        tabard: spec.secondary,
        trim: spec.accent,
        cloak: spec.upgraded ? '#1d4ed8' : '#334155',
        heavy: true,
      });

      // Visored paladin greathelm
      const hg = ctx.createLinearGradient(-12, -104, 14, -76);
      hg.addColorStop(0, '#ffffff');
      hg.addColorStop(0.5, spec.primary);
      hg.addColorStop(1, '#475569');
      ctx.fillStyle = hg;
      drawRoundedRectPath(ctx, -12, -102, 24, 26, 7);
      ctx.fill();
      ctx.stroke();
      // T-visor slit
      ctx.fillStyle = '#090910';
      ctx.fillRect(-9, -91, 18, 3.5);
      ctx.fillRect(-1.8, -91, 3.6, 11);

      if (spec.upgraded) {
        // Golden Crusader crown
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(-12, -102);
        ctx.lineTo(-9, -114);
        ctx.lineTo(0, -106);
        ctx.lineTo(9, -114);
        ctx.lineTo(12, -102);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Gleaming raised broadsword with fuller line
      const sw = ctx.createLinearGradient(20, -56, 54, -116);
      sw.addColorStop(0, '#cbd5e1');
      sw.addColorStop(0.5, '#ffffff');
      sw.addColorStop(1, '#94a3b8');
      ctx.fillStyle = sw;
      ctx.beginPath();
      ctx.moveTo(22, -56);
      ctx.lineTo(48, -118);
      ctx.lineTo(54, -115);
      ctx.lineTo(30, -52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.accent;
      ctx.fillRect(14, -59, 20, 5);
      ctx.strokeRect(14, -59, 20, 5);

      // Ornate heraldic heater shield
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-34, -70);
      ctx.lineTo(-5, -70);
      ctx.lineTo(-5, -36);
      ctx.lineTo(-19.5, -16);
      ctx.lineTo(-34, -36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-21.5, -62, 4, 34);
      ctx.fillRect(-30, -50, 21, 4);
      break;
    }

    case 'monk': {
      // Layered flowing monastic robes with deep inked drapery folds
      const robe = ctx.createLinearGradient(-26, -80, 26, 0);
      robe.addColorStop(0, shadeHex(spec.primary, 16));
      robe.addColorStop(0.55, spec.primary);
      robe.addColorStop(1, shadeHex(spec.primary, -30));
      ctx.fillStyle = robe;
      ctx.beginPath();
      ctx.moveTo(-16, -78);
      ctx.lineTo(16, -78);
      ctx.lineTo(28, -2);
      ctx.lineTo(-28, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gold embroidered stole
      ctx.fillStyle = spec.accent;
      ctx.fillRect(-5, -76, 10, 72);
      ctx.strokeRect(-5, -76, 10, 72);

      // Wide monastic cowl & shadowed face
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.arc(0, -86, 16, Math.PI * 0.9, Math.PI * 0.1);
      ctx.lineTo(18, -72);
      ctx.lineTo(-18, -72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#18121c';
      ctx.beginPath();
      ctx.ellipse(0, -83, 10, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.upgraded ? '#93c5fd' : '#fde047';
      ctx.beginPath();
      ctx.arc(-3.5, -84, 2.2, 0, Math.PI * 2);
      ctx.arc(3.5, -84, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Radiant celestial battle staff
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(22, -2);
      ctx.lineTo(30, -100);
      ctx.stroke();
      const orb = ctx.createRadialGradient(30, -104, 2, 30, -104, 18);
      orb.addColorStop(0, '#ffffff');
      orb.addColorStop(0.45, spec.upgraded ? '#38bdf8' : '#facc15');
      orb.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(30, -104, 18, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'cavalier': {
      // Muscular armored warhorse in dynamic gallop
      const horseGrad = ctx.createLinearGradient(-44, -64, 42, -16);
      horseGrad.addColorStop(0, spec.upgraded ? '#ffffff' : '#9c663a');
      horseGrad.addColorStop(1, spec.upgraded ? '#94a3b8' : '#4a2b13');
      ctx.fillStyle = horseGrad;
      ctx.beginPath();
      ctx.ellipse(-8, -38, 40, 20, -0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Ornate caparison barding cloth
      const bard = ctx.createLinearGradient(-46, -42, 32, -12);
      bard.addColorStop(0, shadeHex(spec.primary, 15));
      bard.addColorStop(1, shadeHex(spec.primary, -26));
      ctx.fillStyle = bard;
      ctx.beginPath();
      ctx.moveTo(-46, -42);
      ctx.lineTo(30, -42);
      ctx.lineTo(34, -14);
      ctx.lineTo(-48, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-46, -19);
      ctx.lineTo(32, -17);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.1;

      // Powerful legs
      ctx.strokeStyle = spec.upgraded ? '#64748b' : '#331d0d';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-32, -18);
      ctx.lineTo(-40, -1);
      ctx.moveTo(-18, -18);
      ctx.lineTo(-14, -1);
      ctx.moveTo(18, -18);
      ctx.lineTo(30, -2);
      ctx.moveTo(10, -18);
      ctx.lineTo(6, -1);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.1;

      // Armored steed neck & chanfron head
      ctx.fillStyle = horseGrad;
      ctx.beginPath();
      ctx.moveTo(18, -46);
      ctx.lineTo(38, -82);
      ctx.lineTo(56, -70);
      ctx.lineTo(50, -56);
      ctx.lineTo(32, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Full-plate jousting knight rider
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-18, -92);
      ctx.lineTo(14, -92);
      ctx.lineTo(18, -46);
      ctx.lineTo(-20, -46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -104, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Flowing crest plume
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.moveTo(-4, -114);
      ctx.quadraticCurveTo(-34, -124, -26, -96);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Long fluted couched jousting lance
      const lance = ctx.createLinearGradient(-24, -68, 76, -84);
      lance.addColorStop(0, spec.accent);
      lance.addColorStop(0.5, '#f8fafc');
      lance.addColorStop(1, '#facc15');
      ctx.fillStyle = lance;
      ctx.beginPath();
      ctx.moveTo(-24, -70);
      ctx.lineTo(78, -84);
      ctx.lineTo(-24, -58);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'angel': {
      // Monumental layered feathered celestial wings
      const wingGrad = ctx.createLinearGradient(-64, -134, 64, -40);
      wingGrad.addColorStop(0, '#ffffff');
      wingGrad.addColorStop(0.55, spec.upgraded ? '#fef08a' : '#e0f2fe');
      wingGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = wingGrad;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * 6, -74);
        ctx.quadraticCurveTo(dir * 66, -140, dir * 64, -72);
        ctx.lineTo(dir * 48, -62);
        ctx.lineTo(dir * 54, -48);
        ctx.quadraticCurveTo(dir * 34, -42, dir * 10, -44);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      drawArmoredWarriorFrame(ctx, {
        armorLight: spec.secondary,
        armorDark: '#92400e',
        tabard: spec.primary,
        trim: spec.accent,
      });

      // Radiant head & floating golden halo
      ctx.fillStyle = '#fde2c4';
      ctx.beginPath();
      ctx.arc(0, -90, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, -108, 16, 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Blazing celestial greatsword
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(20, -56);
      ctx.lineTo(52, -120);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      break;
    }

    case 'skeleton': {
      // Sculpted skeletal warrior with tattered battle rags, ribcage & pauldrons
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;

      // Skeletal legs + boots
      ctx.fillStyle = spec.primary;
      ctx.fillRect(-13, -34, 6, 32);
      ctx.strokeRect(-13, -34, 6, 32);
      ctx.fillRect(7, -34, 6, 32);
      ctx.strokeRect(7, -34, 6, 32);

      // Tattered waist kilt
      ctx.fillStyle = '#27272a';
      ctx.beginPath();
      ctx.moveTo(-14, -42);
      ctx.lineTo(14, -42);
      ctx.lineTo(17, -20);
      ctx.lineTo(4, -26);
      ctx.lineTo(-4, -18);
      ctx.lineTo(-16, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Detailed inked ribcage & spine
      ctx.fillStyle = spec.primary;
      ctx.fillRect(-3, -76, 6, 36);
      ctx.strokeRect(-3, -76, 6, 36);
      for (let r = 0; r < 4; r++) {
        const ry = -70 + r * 7;
        ctx.beginPath();
        ctx.moveTo(-14, ry);
        ctx.quadraticCurveTo(0, ry + 4, 14, ry);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = spec.primary;
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;

      // Skull with dark jaw & glowing necromantic eyes
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.arc(0, -88, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#090910';
      ctx.beginPath();
      ctx.ellipse(-4.5, -89, 3.2, 3.8, 0, 0, Math.PI * 2);
      ctx.ellipse(4.5, -89, 3.2, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.upgraded ? '#4ade80' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(-4.5, -89, 1.8, 0, Math.PI * 2);
      ctx.arc(4.5, -89, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Notched curved scimitar
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(18, -56);
      ctx.quadraticCurveTo(46, -74, 42, -108);
      ctx.lineTo(34, -102);
      ctx.quadraticCurveTo(35, -74, 15, -60);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (spec.upgraded) {
        // Spiked iron Necropolis buckler
        ctx.fillStyle = '#27272a';
        ctx.beginPath();
        ctx.arc(-20, -52, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.arc(-20, -52, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'zombie': {
      // Broad hunched undead brute
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-22, -72);
      ctx.lineTo(20, -76);
      ctx.lineTo(24, -4);
      ctx.lineTo(-22, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawInkHatching(ctx, -20, -68, 40, 58, 6, 0.25);

      // Outstretched decayed clawed arms
      ctx.fillStyle = spec.primary;
      drawRoundedRectPath(ctx, 8, -68, 34, 12, 5);
      ctx.fill();
      ctx.stroke();

      // Hunched head
      ctx.beginPath();
      ctx.arc(5, -84, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.upgraded ? '#a3e635' : '#fef08a';
      ctx.beginPath();
      ctx.arc(10, -86, 2.8, 0, Math.PI * 2);
      ctx.arc(1, -85, 2.5, 0, Math.PI * 2);
      ctx.fill();

      if (spec.upgraded) {
        // Heavy iron cleaver
        ctx.fillStyle = '#71717a';
        ctx.fillRect(32, -92, 12, 32);
        ctx.strokeRect(32, -92, 12, 32);
      }
      break;
    }

    case 'wight': {
      // Floating tattered spectral shroud over glowing soul wisps
      const cloak = ctx.createLinearGradient(0, -110, 0, -4);
      cloak.addColorStop(0, spec.primary);
      cloak.addColorStop(0.68, spec.secondary);
      cloak.addColorStop(1, 'rgba(15, 23, 42, 0.05)');
      ctx.fillStyle = cloak;
      ctx.beginPath();
      ctx.moveTo(0, -112);
      ctx.quadraticCurveTo(30, -86, 30, -22);
      ctx.lineTo(16, -34);
      ctx.lineTo(6, -12);
      ctx.lineTo(-6, -30);
      ctx.lineTo(-18, -10);
      ctx.lineTo(-30, -24);
      ctx.quadraticCurveTo(-30, -86, 0, -112);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Deep hood void & piercing spectral eyes
      ctx.fillStyle = '#06070d';
      ctx.beginPath();
      ctx.ellipse(0, -88, 12, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.arc(-4.5, -88, 3, 0, Math.PI * 2);
      ctx.arc(4.5, -88, 3, 0, Math.PI * 2);
      ctx.fill();

      // Spectral glowing claws / reaper scythe
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(20, -64);
      ctx.lineTo(42, -72);
      ctx.moveTo(20, -58);
      ctx.lineTo(40, -58);
      ctx.stroke();
      break;
    }

    case 'vampire': {
      // Concept-art inspired aristocratic Vampire Lord with billowing crimson cape & bats!
      const capeGrad = ctx.createLinearGradient(-38, -96, 38, -8);
      capeGrad.addColorStop(0, spec.secondary);
      capeGrad.addColorStop(0.65, '#450a0a');
      capeGrad.addColorStop(1, '#0d060a');
      ctx.fillStyle = capeGrad;
      ctx.beginPath();
      ctx.moveTo(-30, -96);
      ctx.lineTo(0, -76);
      ctx.lineTo(30, -96);
      ctx.lineTo(40, -6);
      ctx.lineTo(-40, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Aristocratic dark Gothic coat & gauntlets
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.moveTo(-16, -78);
      ctx.lineTo(16, -78);
      ctx.lineTo(19, -4);
      ctx.lineTo(-19, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -76);
      ctx.lineTo(0, -14);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.1;

      // Pale aristocratic face & swept widow's peak
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(0, -92, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#090910';
      ctx.beginPath();
      ctx.arc(0, -96, 12.5, Math.PI, 0);
      ctx.lineTo(0, -90);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(-4.5, -91, 2.2, 0, Math.PI * 2);
      ctx.arc(4.5, -91, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Swarming silhouette bats for Vampire Lord (straight out of concept art!)
      if (spec.upgraded) {
        ctx.fillStyle = '#090910';
        const bats = [
          [34, -84],
          [46, -68],
          [30, -56],
        ];
        for (const [bx, by] of bats) {
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(bx - 8, by - 7, bx - 13, by + 1);
          ctx.quadraticCurveTo(bx - 5, by + 2, bx, by + 4);
          ctx.quadraticCurveTo(bx + 5, by + 2, bx + 13, by + 1);
          ctx.quadraticCurveTo(bx + 8, by - 7, bx, by);
          ctx.fill();
        }
      }
      break;
    }

    case 'lich': {
      // Concept-art inspired hooded Power Lich channeling toxic emerald flame!
      const robe = ctx.createLinearGradient(0, -90, 0, -2);
      robe.addColorStop(0, spec.primary);
      robe.addColorStop(1, '#120b1f');
      ctx.fillStyle = robe;
      ctx.beginPath();
      ctx.moveTo(-20, -80);
      ctx.lineTo(20, -80);
      ctx.lineTo(32, -2);
      ctx.lineTo(-32, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gold & bone necromantic mantle
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -78);
      ctx.lineTo(0, -8);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.1;

      // Crowned skeletal skull under jagged hood
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.arc(0, -90, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.arc(-4, -91, 2.4, 0, Math.PI * 2);
      ctx.arc(4, -91, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.moveTo(-13, -99);
      ctx.lineTo(-9, -116);
      ctx.lineTo(0, -106);
      ctx.lineTo(9, -116);
      ctx.lineTo(13, -99);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gnarled staff + blazing green/cyan Death Cloud orb
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(26, -4);
      ctx.lineTo(34, -100);
      ctx.stroke();
      const cloud = ctx.createRadialGradient(34, -104, 3, 34, -104, 22);
      cloud.addColorStop(0, '#ffffff');
      cloud.addColorStop(0.38, spec.accent);
      cloud.addColorStop(1, 'rgba(34, 197, 94, 0)');
      ctx.fillStyle = cloud;
      ctx.beginPath();
      ctx.arc(34, -104, 22, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'death_knight': {
      // Armored shadow nightmare warhorse
      ctx.fillStyle = '#18181f';
      ctx.beginPath();
      ctx.ellipse(-8, -38, 40, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-46, -42);
      ctx.lineTo(30, -42);
      ctx.lineTo(32, -14);
      ctx.lineTo(-46, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Nightmare steed head & blazing red eye
      ctx.fillStyle = '#14141a';
      ctx.beginPath();
      ctx.moveTo(18, -46);
      ctx.lineTo(38, -82);
      ctx.lineTo(56, -70);
      ctx.lineTo(48, -56);
      ctx.lineTo(32, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.arc(43, -70, 3, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      ctx.strokeStyle = '#27272a';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-30, -18);
      ctx.lineTo(-36, -1);
      ctx.moveTo(18, -18);
      ctx.lineTo(30, -1);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.1;

      // Horned Dread Knight rider
      ctx.fillStyle = '#27272a';
      ctx.beginPath();
      ctx.moveTo(-18, -92);
      ctx.lineTo(16, -92);
      ctx.lineTo(18, -46);
      ctx.lineTo(-20, -46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -104, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-9, -109);
      ctx.quadraticCurveTo(-24, -128, -16, -134);
      ctx.moveTo(9, -109);
      ctx.quadraticCurveTo(24, -128, 16, -134);
      ctx.stroke();

      // Blazing cursed runeblade
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(18, -70);
      ctx.lineTo(66, -112);
      ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      break;
    }

    case 'bone_dragon':
    case 'dragon': {
      // Monumental concept-art inspired Winged Dragon / Ghost Dragon!
      const isSkeletal = spec.archetype === 'bone_dragon';
      const isGhost = spec.upgraded && isSkeletal;
      if (isGhost) ctx.globalAlpha = 0.9;

      // Towering tattered/armored dragon wings
      const wGrad = ctx.createLinearGradient(-68, -138, 28, -40);
      wGrad.addColorStop(0, spec.secondary);
      wGrad.addColorStop(1, spec.primary);
      ctx.fillStyle = isSkeletal
        ? isGhost
          ? 'rgba(56, 189, 248, 0.36)'
          : 'rgba(148, 163, 184, 0.28)'
        : wGrad;
      ctx.beginPath();
      ctx.moveTo(-8, -58);
      ctx.lineTo(-66, -134);
      ctx.lineTo(-82, -74);
      ctx.quadraticCurveTo(-54, -80, -46, -48);
      ctx.quadraticCurveTo(-26, -56, -8, -40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Articulated wing bone fingers
      ctx.strokeStyle = isSkeletal ? spec.primary : shadeHex(spec.primary, -34);
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(-8, -58);
      ctx.lineTo(-66, -134);
      ctx.moveTo(-32, -88);
      ctx.lineTo(-80, -74);
      ctx.moveTo(-32, -88);
      ctx.lineTo(-46, -48);
      ctx.stroke();

      // Sinuous whipping tail
      ctx.strokeStyle = spec.primary;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(-34, -30);
      ctx.quadraticCurveTo(-78, -16, -72, -50);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;

      // Muscular / skeletal dragon torso
      const bGrad = ctx.createLinearGradient(-38, -62, 36, -14);
      bGrad.addColorStop(0, spec.secondary);
      bGrad.addColorStop(0.5, spec.primary);
      bGrad.addColorStop(1, shadeHex(spec.primary, -32));
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.ellipse(-8, -36, 38, 20, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isSkeletal) {
        ctx.strokeStyle = '#0d0c14';
        ctx.lineWidth = 2.6;
        for (let i = -24; i <= 12; i += 8) {
          ctx.beginPath();
          ctx.moveTo(i, -46);
          ctx.lineTo(i - 3, -22);
          ctx.stroke();
        }
      }

      // Hooked dragon talons
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.moveTo(-28, -20);
      ctx.lineTo(-36, -2);
      ctx.lineTo(-18, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(14, -20);
      ctx.lineTo(26, -2);
      ctx.lineTo(8, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Arched serpentine neck & fierce horned dragon jaws
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.moveTo(14, -46);
      ctx.quadraticCurveTo(30, -92, 50, -94);
      ctx.lineTo(76, -80);
      ctx.lineTo(62, -68);
      ctx.lineTo(44, -72);
      ctx.quadraticCurveTo(30, -44, 22, -30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Swept dragon horns
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(44, -94);
      ctx.lineTo(26, -120);
      ctx.moveTo(50, -90);
      ctx.lineTo(38, -114);
      ctx.stroke();

      // Blazing glowing eye & breath glow inside maw!
      const mawGlow = ctx.createRadialGradient(64, -76, 2, 64, -76, 16);
      mawGlow.addColorStop(0, '#ffffff');
      mawGlow.addColorStop(0.5, spec.accent);
      mawGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mawGlow;
      ctx.beginPath();
      ctx.arc(64, -76, 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.arc(54, -85, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
  }

  ctx.restore();
}

function renderCreatureSpriteCanvas(
  creatureId: string,
  facing: 'right' | 'left',
): HTMLCanvasElement {
  const spec = getCreatureVisualSpec(creatureId);
  const w = spec.size === 2 ? 210 : 148;
  const h = 148;
  const { canvas, ctx } = createHiDpiCanvas(w, h, 2);
  ctx.save();
  if (facing === 'left') {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  drawCreatureIllustration(ctx, spec, w / 2, h - 12, 0.96);
  ctx.restore();
  return canvas;
}

// -----------------------------------------------------------------------------
// Mounted Adventure Map Hero Sprites (Warhorse & Galleon Variants)
// -----------------------------------------------------------------------------

function renderHeroMapCanvas(
  faction: FactionId,
  color: PlayerColor,
  inBoat: boolean,
  facing: 'right' | 'left',
  animFrame = 0,
): HTMLCanvasElement {
  const S = 84;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const pc = PLAYER_COLOR_HEX[color] ?? PLAYER_COLOR_HEX.blue;
  const isNecro = faction === 'necropolis';
  const phase = animFrame * 0.9;

  ctx.save();
  if (facing === 'left') {
    ctx.translate(S, 0);
    ctx.scale(-1, 1);
  }

  if (inBoat) {
    // Shimmering water wake ring
    ctx.strokeStyle = 'rgba(224, 246, 255, 0.78)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(42, 65, 32, 10, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Hand-inked fantasy galleon hull
    const hullGrad = ctx.createLinearGradient(12, 46, 72, 68);
    hullGrad.addColorStop(0, isNecro ? '#49385a' : '#a86738');
    hullGrad.addColorStop(1, isNecro ? '#181124' : '#4a2912');
    ctx.fillStyle = hullGrad;
    ctx.strokeStyle = '#0c0912';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(12, 50);
    ctx.lineTo(72, 50);
    ctx.quadraticCurveTo(64, 68, 42, 68);
    ctx.quadraticCurveTo(20, 68, 12, 50);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Mast & billowing heraldic sail
    ctx.strokeStyle = '#3d2412';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(42, 50);
    ctx.lineTo(42, 12);
    ctx.stroke();

    const sailGrad = ctx.createLinearGradient(22, 18, 62, 48);
    sailGrad.addColorStop(0, '#f8fafc');
    sailGrad.addColorStop(0.55, pc.light);
    sailGrad.addColorStop(1, pc.primary);
    ctx.fillStyle = sailGrad;
    ctx.beginPath();
    ctx.moveTo(22, 19);
    ctx.quadraticCurveTo(46, 15, 62, 23);
    ctx.quadraticCurveTo(68, 36, 58, 47);
    ctx.quadraticCurveTo(40, 42, 22, 47);
    ctx.quadraticCurveTo(31, 33, 22, 19);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    drawWavingPennant(ctx, 42, 19, color, 0.78, phase);
  } else {
    drawGroundShadow(ctx, 42, 71, 29, 9, 0.54);
    const bob = Math.sin(phase) * 1.5;
    ctx.translate(0, bob);

    // Armored Warhorse / Shadow Nightmare Steed
    const steedGrad = ctx.createLinearGradient(18, 36, 62, 64);
    steedGrad.addColorStop(0, isNecro ? '#3f3f4a' : '#eef2f6');
    steedGrad.addColorStop(1, isNecro ? '#121218' : '#7c8ca1');
    ctx.fillStyle = steedGrad;
    ctx.strokeStyle = '#0c0912';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.ellipse(40, 51, 21, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Player-colored heraldic barding cloth
    ctx.fillStyle = pc.primary;
    ctx.beginPath();
    ctx.moveTo(20, 48);
    ctx.lineTo(59, 48);
    ctx.lineTo(56, 62);
    ctx.lineTo(21, 62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = isNecro ? '#4ade80' : '#facc15';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(22, 58.5);
    ctx.lineTo(55, 58.5);
    ctx.stroke();

    // Steed legs
    ctx.strokeStyle = isNecro ? '#cbd5e1' : '#293548';
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(27, 61);
    ctx.lineTo(23, 71);
    ctx.moveTo(35, 61);
    ctx.lineTo(38, 71);
    ctx.moveTo(50, 61);
    ctx.lineTo(57, 71);
    ctx.stroke();

    // Steed neck & armored head
    ctx.fillStyle = steedGrad;
    ctx.strokeStyle = '#0c0912';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(51, 47);
    ctx.lineTo(62, 29);
    ctx.lineTo(73, 36);
    ctx.lineTo(68, 44);
    ctx.lineTo(58, 51);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Billowing hero cloak
    ctx.fillStyle = pc.dark;
    ctx.beginPath();
    ctx.moveTo(35, 29);
    ctx.quadraticCurveTo(13, 35, 9, 52);
    ctx.lineTo(28, 52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sculpted armored hero torso & helm
    ctx.fillStyle = isNecro ? '#2e1065' : '#e2e8f0';
    drawRoundedRectPath(ctx, 31, 28, 17, 22, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isNecro ? '#14141c' : '#f8fafc';
    ctx.beginPath();
    ctx.arc(40, 22, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isNecro ? '#4ade80' : '#facc15';
    ctx.beginPath();
    ctx.arc(43, 22, 2, 0, Math.PI * 2);
    ctx.fill();

    // Raised waving faction banner
    drawWavingPennant(ctx, 25, 40, color, 1.0, phase);
  }

  ctx.restore();
  return canvas;
}

// -----------------------------------------------------------------------------
// Hand-Inked Dark-Fantasy Adventure Map Objects
// -----------------------------------------------------------------------------

function renderMapObjectCanvas(
  type: MapObjectType,
  data: AdventureObject['data'] = {},
  faction: FactionId = 'castle',
  ownerColor?: PlayerColor,
): HTMLCanvasElement {
  const isTown = type === 'town';
  const W = isTown ? 156 : 88;
  const H = isTown ? 124 : 88;
  const { canvas, ctx } = createHiDpiCanvas(W, H, 2);
  const ink = '#0c0912';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.9;

  if (type === 'town') {
    const isNecro = faction === 'necropolis';
    drawGroundShadow(ctx, W / 2, H - 14, 68, 20, 0.56);

    // Outer stone wall with inked battlements & buttresses
    const wallGrad = ctx.createLinearGradient(20, 48, 136, 102);
    wallGrad.addColorStop(0, isNecro ? '#4e4861' : '#ebe5d8');
    wallGrad.addColorStop(1, isNecro ? '#1c1829' : '#968b7a');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(22, 62, 112, 40);
    ctx.strokeRect(22, 62, 112, 40);
    drawInkHatching(ctx, 24, 66, 108, 34, 8, 0.16);

    for (let bx = 22; bx <= 124; bx += 14) {
      ctx.fillRect(bx, 55, 8, 8);
      ctx.strokeRect(bx, 55, 8, 8);
    }

    // Four flanking spires
    const towerXs = [24, 54, 102, 132];
    for (let i = 0; i < towerXs.length; i++) {
      const tx = towerXs[i];
      const tall = i === 1 || i === 2;
      const th = tall ? 56 : 42;
      const ty = 100 - th;
      ctx.fillStyle = wallGrad;
      ctx.fillRect(tx - 11, ty, 22, th);
      ctx.strokeRect(tx - 11, ty, 22, th);

      ctx.fillStyle = isNecro ? '#3b0764' : '#1d4ed8';
      ctx.beginPath();
      ctx.moveTo(tx - 13, ty);
      ctx.lineTo(tx, ty - (tall ? 28 : 20));
      ctx.lineTo(tx + 13, ty);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isNecro ? '#4ade80' : '#fef08a';
      ctx.fillRect(tx - 2.5, ty + 10, 5, 9);
    }

    // Central Grand Citadel / Gothic Ossuary Cathedral
    ctx.fillStyle = isNecro ? '#2b243b' : '#f5f0e6';
    ctx.fillRect(60, 30, 36, 72);
    ctx.strokeRect(60, 30, 36, 72);
    ctx.fillStyle = isNecro ? '#581c87' : '#d97706';
    ctx.beginPath();
    ctx.moveTo(55, 30);
    ctx.lineTo(78, 4);
    ctx.lineTo(101, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing gothic rose window & arched gate
    ctx.fillStyle = isNecro ? '#22d3ee' : '#fef08a';
    ctx.beginPath();
    ctx.arc(78, 48, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#110d1a';
    ctx.beginPath();
    ctx.arc(78, 86, 12, Math.PI, 0);
    ctx.lineTo(90, 102);
    ctx.lineTo(66, 102);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Atmospheric radiance aura
    const glow = ctx.createRadialGradient(78, 52, 4, 78, 52, 58);
    glow.addColorStop(0, isNecro ? 'rgba(52, 211, 153, 0.28)' : 'rgba(253, 224, 71, 0.24)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(78, 52, 58, 0, Math.PI * 2);
    ctx.fill();

    if (ownerColor) {
      drawWavingPennant(ctx, 78, 28, ownerColor, 1.1, 0);
    }
    return canvas;
  }

  // Standard 88x88 hand-inked adventure map object
  drawGroundShadow(ctx, 44, 72, 30, 10, 0.48);

  switch (type) {
    case 'mine': {
      const res: ResourceType = data.resourceType ?? 'gold';
      const meta = RESOURCE_META[res];
      if (res === 'wood') {
        ctx.fillStyle = '#78350f';
        ctx.fillRect(16, 38, 50, 30);
        ctx.strokeRect(16, 38, 50, 30);
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.moveTo(12, 40);
        ctx.lineTo(41, 18);
        ctx.lineTo(70, 40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = '#d97706';
          ctx.beginPath();
          ctx.arc(54 + i * 7, 66, 4.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (res === 'mercury') {
        ctx.fillStyle = '#475569';
        ctx.fillRect(20, 38, 48, 30);
        ctx.strokeRect(20, 38, 48, 30);
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(44, 38, 24, Math.PI, 0);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.ellipse(44, 59, 13, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Craggy rock hillside + timber-shored mine entrance + ore cart
        const rock = ctx.createLinearGradient(14, 16, 74, 70);
        rock.addColorStop(0, '#6b6560');
        rock.addColorStop(1, '#292524');
        ctx.fillStyle = rock;
        ctx.beginPath();
        ctx.moveTo(12, 70);
        ctx.lineTo(22, 24);
        ctx.lineTo(46, 16);
        ctx.lineTo(68, 26);
        ctx.lineTo(76, 70);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0c0a12';
        ctx.beginPath();
        ctx.arc(44, 54, 14, Math.PI, 0);
        ctx.lineTo(58, 70);
        ctx.lineTo(30, 70);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 4;
        ctx.stroke();

        // Glowing ore / gem crystals
        ctx.fillStyle = meta.color;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.3;
        const pts = [
          [24, 44],
          [62, 40],
          [34, 31],
          [58, 57],
        ];
        for (const [px, py] of pts) {
          ctx.beginPath();
          ctx.moveTo(px, py - 6);
          ctx.lineTo(px + 5.5, py);
          ctx.lineTo(px, py + 6);
          ctx.lineTo(px - 5.5, py);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      if (ownerColor) drawWavingPennant(ctx, 66, 44, ownerColor, 0.9, 0);
      break;
    }

    case 'dwelling': {
      const isNecroDwelling =
        data.creatureId !== undefined &&
        (data.creatureId.includes('skeleton') ||
          data.creatureId.includes('zombie') ||
          data.creatureId.includes('walking_dead') ||
          data.creatureId.includes('wight') ||
          data.creatureId.includes('wraith') ||
          data.creatureId.includes('vampire') ||
          data.creatureId.includes('lich') ||
          data.creatureId.includes('knight') ||
          data.creatureId.includes('bone_dragon') ||
          data.creatureId.includes('ghost_dragon'));

      // Concept-art Gothic Mausoleum (Necropolis) vs Alpine Guardhouse (Castle)
      ctx.fillStyle = isNecroDwelling ? '#333742' : '#ded6c8';
      ctx.fillRect(18, 36, 52, 34);
      ctx.strokeRect(18, 36, 52, 34);
      ctx.fillStyle = isNecroDwelling ? '#1e293b' : '#1d4ed8';
      ctx.beginPath();
      ctx.moveTo(13, 36);
      ctx.lineTo(44, 14);
      ctx.lineTo(75, 36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isNecroDwelling ? '#34d399' : '#facc15';
      ctx.beginPath();
      ctx.arc(44, 52, 9, Math.PI, 0);
      ctx.lineTo(53, 70);
      ctx.lineTo(35, 70);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (ownerColor) drawWavingPennant(ctx, 68, 44, ownerColor, 0.88, 0);
      break;
    }

    case 'treasure_chest':
    case 'sea_chest': {
      // Concept-art iron-bound treasure chest overflowing with gold coins!
      const chestGrad = ctx.createLinearGradient(20, 34, 66, 68);
      chestGrad.addColorStop(0, '#b45309');
      chestGrad.addColorStop(1, '#451a03');
      ctx.fillStyle = chestGrad;
      drawRoundedRectPath(ctx, 18, 36, 46, 30, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      ctx.fillRect(26, 36, 5.5, 30);
      ctx.fillRect(52, 36, 5.5, 30);
      ctx.fillRect(18, 47, 46, 4.5);
      ctx.fillRect(37, 44, 9, 11);
      ctx.strokeRect(37, 44, 9, 11);

      // Spilled gleaming gold coin heap beside chest
      for (const [cx, cy] of [
        [62, 65],
        [68, 67],
        [57, 68],
        [64, 61],
      ]) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.ellipse(cx, cy, 5.5, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      const glint = ctx.createRadialGradient(42, 36, 2, 42, 36, 22);
      glint.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
      glint.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = glint;
      ctx.beginPath();
      ctx.arc(42, 36, 22, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'resource_pile': {
      const res: ResourceType = data.resourceType ?? 'gold';
      drawResourceIconShape(ctx, res, 44, 48, 1.45);
      break;
    }

    case 'artifact': {
      const glow = ctx.createRadialGradient(44, 40, 3, 44, 40, 32);
      glow.addColorStop(0, 'rgba(168, 85, 247, 0.8)');
      glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.38)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(44, 40, 32, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(44, 18);
      ctx.lineTo(58, 40);
      ctx.lineTo(44, 62);
      ctx.lineTo(30, 40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(44, 40, 5.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'obelisk': {
      const grad = ctx.createLinearGradient(32, 12, 56, 72);
      grad.addColorStop(0, '#94a3b8');
      grad.addColorStop(1, '#263042');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(31, 70);
      ctx.lineTo(36, 20);
      ctx.lineTo(44, 9);
      ctx.lineTo(52, 20);
      ctx.lineTo(57, 70);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(44, 24);
      ctx.lineTo(44, 58);
      ctx.moveTo(38, 33);
      ctx.lineTo(50, 33);
      ctx.moveTo(38, 46);
      ctx.lineTo(50, 46);
      ctx.stroke();
      break;
    }

    case 'monolith_one_way_in':
    case 'monolith_one_way_out':
    case 'monolith_two_way': {
      const portalColor =
        type === 'monolith_two_way'
          ? '#a855f7'
          : type === 'monolith_one_way_in'
            ? '#38bdf8'
            : '#f59e0b';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(44, 44, 23, 0, Math.PI * 2);
      ctx.stroke();
      const vGrad = ctx.createRadialGradient(44, 44, 2, 44, 44, 21);
      vGrad.addColorStop(0, '#ffffff');
      vGrad.addColorStop(0.45, portalColor);
      vGrad.addColorStop(1, '#0b1020');
      ctx.fillStyle = vGrad;
      ctx.beginPath();
      ctx.arc(44, 44, 19, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'subterranean_gate': {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(12, 70);
      ctx.lineTo(22, 22);
      ctx.lineTo(66, 22);
      ctx.lineTo(76, 70);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#080810';
      ctx.beginPath();
      ctx.arc(44, 50, 18, Math.PI, 0);
      ctx.lineTo(62, 70);
      ctx.lineTo(26, 70);
      ctx.closePath();
      ctx.fill();
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = `rgba(148, 163, 184, ${0.68 - i * 0.14})`;
        ctx.fillRect(31 + i * 2, 54 + i * 4, 26 - i * 4, 3);
      }
      break;
    }

    case 'shrine_1':
    case 'shrine_2':
    case 'shrine_3':
    case 'fountain_of_youth':
    case 'magic_well': {
      // Concept-art glowing emerald/cyan magical fountain / shrine!
      const glowCol =
        type === 'shrine_3'
          ? '#facc15'
          : type === 'shrine_2'
            ? '#a855f7'
            : type === 'magic_well'
              ? '#38bdf8'
              : '#34d399';
      const aura = ctx.createRadialGradient(44, 46, 4, 44, 46, 34);
      aura.addColorStop(0, `${glowCol}bb`);
      aura.addColorStop(0.55, `${glowCol}33`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(44, 46, 34, 0, Math.PI * 2);
      ctx.fill();

      // Carved stone circular basin
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.ellipse(44, 58, 24, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = glowCol;
      ctx.beginPath();
      ctx.ellipse(44, 55, 17, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rising magical spire flame
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(44, 20);
      ctx.quadraticCurveTo(54, 42, 44, 56);
      ctx.quadraticCurveTo(34, 42, 44, 20);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'dragon_utopia':
    case 'creature_bank': {
      const dome = ctx.createLinearGradient(16, 16, 72, 70);
      dome.addColorStop(0, '#fde047');
      dome.addColorStop(0.5, '#d97706');
      dome.addColorStop(1, '#78350f');
      ctx.fillStyle = dome;
      ctx.beginPath();
      ctx.arc(44, 48, 28, Math.PI, 0);
      ctx.lineTo(72, 70);
      ctx.lineTo(16, 70);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#181426';
      ctx.beginPath();
      ctx.arc(44, 56, 11, Math.PI, 0);
      ctx.lineTo(55, 70);
      ctx.lineTo(33, 70);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'keymaster_tent':
    case 'border_guard': {
      const kc: BorderGuardColor = data.keyColor ?? 'red';
      const hex = BORDER_GUARD_HEX[kc] ?? '#ef4444';
      if (type === 'keymaster_tent') {
        ctx.fillStyle = hex;
        ctx.beginPath();
        ctx.moveTo(16, 70);
        ctx.lineTo(44, 16);
        ctx.lineTo(72, 70);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#14141c';
        ctx.beginPath();
        ctx.moveTo(35, 70);
        ctx.lineTo(44, 46);
        ctx.lineTo(53, 70);
        ctx.closePath();
        ctx.fill();
      } else {
        // Gothic arched border gate with twin glowing braziers!
        ctx.fillStyle = '#3f4756';
        ctx.fillRect(14, 24, 12, 46);
        ctx.fillRect(62, 24, 12, 46);
        ctx.strokeRect(14, 24, 12, 46);
        ctx.strokeRect(62, 24, 12, 46);
        ctx.fillStyle = hex;
        ctx.fillRect(26, 30, 36, 28);
        ctx.strokeRect(26, 30, 36, 28);
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(44, 44, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'shipyard': {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(14, 50, 60, 13);
      ctx.strokeRect(14, 50, 60, 13);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(20, 26, 28, 24);
      ctx.strokeRect(20, 26, 28, 24);
      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath();
      ctx.moveTo(16, 26);
      ctx.lineTo(34, 13);
      ctx.lineTo(52, 26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (ownerColor) drawWavingPennant(ctx, 60, 50, ownerColor, 0.88, 0);
      break;
    }

    case 'whirlpool': {
      for (let r = 26; r >= 6; r -= 6) {
        ctx.strokeStyle = r % 12 === 0 ? '#bae6fd' : '#38bdf8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(44, 46, r, 0, Math.PI * 1.55);
        ctx.stroke();
      }
      break;
    }

    case 'windmill': {
      ctx.fillStyle = '#d6cfc2';
      ctx.beginPath();
      ctx.moveTo(31, 70);
      ctx.lineTo(36, 24);
      ctx.lineTo(52, 24);
      ctx.lineTo(57, 70);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(20, 16);
      ctx.lineTo(68, 48);
      ctx.moveTo(68, 16);
      ctx.lineTo(20, 48);
      ctx.stroke();
      ctx.fillStyle = 'rgba(254, 249, 195, 0.9)';
      ctx.fillRect(18, 16, 11, 13);
      ctx.fillRect(59, 37, 11, 13);
      break;
    }

    case 'water_wheel': {
      ctx.fillStyle = '#92400e';
      ctx.fillRect(16, 36, 36, 32);
      ctx.strokeRect(16, 36, 36, 32);
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(57, 52, 15, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'boat': {
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.moveTo(16, 50);
      ctx.lineTo(72, 50);
      ctx.quadraticCurveTo(60, 66, 44, 66);
      ctx.quadraticCurveTo(26, 66, 16, 50);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(44, 18);
      ctx.lineTo(61, 44);
      ctx.lineTo(44, 46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'neutral_stack': {
      const spec = getCreatureVisualSpec(data.creatureId ?? 'pikeman');
      drawCreatureIllustration(ctx, spec, 44, 74, spec.size === 2 ? 0.48 : 0.56);
      break;
    }

    default: {
      const accentMap: Partial<Record<MapObjectType, string>> = {
        witch_hut: '#9333ea',
        learning_stone: '#38bdf8',
        garrison: '#64748b',
        tavern: '#d97706',
        trading_post: '#eab308',
        campfire: '#f97316',
        stables: '#b45309',
        temple: '#f8fafc',
        arena: '#dc2626',
        mercenary_camp: '#b91c1c',
        marletto_tower: '#475569',
        star_axis: '#facc15',
        garden_of_revelation: '#4ade80',
        observation_tower: '#cbd5e1',
        lighthouse: '#fef08a',
        signpost: '#a16207',
        grail_dig_site: '#78350f',
      };
      const col = accentMap[type] ?? '#94a3b8';

      if (type === 'campfire') {
        ctx.fillStyle = '#78350f';
        ctx.fillRect(26, 58, 36, 8);
        const flame = ctx.createRadialGradient(44, 50, 2, 44, 50, 20);
        flame.addColorStop(0, '#fef08a');
        flame.addColorStop(0.5, '#f97316');
        flame.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.arc(44, 48, 20, 0, Math.PI * 2);
        ctx.fill();
      } else if (type === 'grail_dig_site') {
        ctx.fillStyle = '#3b2416';
        ctx.beginPath();
        ctx.ellipse(44, 58, 24, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.fillStyle = '#d4cec2';
        ctx.fillRect(22, 38, 44, 30);
        ctx.strokeRect(22, 38, 44, 30);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(16, 38);
        ctx.lineTo(44, 16);
        ctx.lineTo(72, 38);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#14141c';
        ctx.fillRect(37, 50, 14, 18);
        if (ownerColor) drawWavingPennant(ctx, 64, 44, ownerColor, 0.85, 0);
      }
      break;
    }
  }

  return canvas;
}

// -----------------------------------------------------------------------------
// Resource, Spell, Artifact, Building, Hero & Skill Fallback Portrait/Icon Renderers
// -----------------------------------------------------------------------------

function drawResourceIconShape(
  ctx: CanvasRenderingContext2D,
  resource: ResourceType,
  cx: number,
  cy: number,
  scale = 1,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = '#120e18';
  ctx.lineWidth = 1.65;

  switch (resource) {
    case 'gold': {
      const coins = [
        [-8, 6],
        [8, 6],
        [0, 10],
        [-5, 0],
        [6, -1],
        [0, -6],
      ];
      for (const [x, y] of coins) {
        const g = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, 8);
        g.addColorStop(0, '#fef9c3');
        g.addColorStop(0.55, '#f5c542');
        g.addColorStop(1, '#b45309');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, 8, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case 'wood': {
      const logs = [
        [-9, 6],
        [0, 6],
        [9, 6],
        [-5, -2],
        [5, -2],
        [0, -9],
      ];
      for (const [x, y] of logs) {
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e7c496';
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'ore': {
      const g = ctx.createLinearGradient(-14, -14, 14, 14);
      g.addColorStop(0, '#cbd5e1');
      g.addColorStop(0.5, '#64748b');
      g.addColorStop(1, '#1e293b');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-14, 8);
      ctx.lineTo(-10, -8);
      ctx.lineTo(2, -14);
      ctx.lineTo(14, -4);
      ctx.lineTo(12, 10);
      ctx.lineTo(-2, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'mercury': {
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(0, 4, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-4, -13, 8, 9);
      ctx.strokeRect(-4, -13, 8, 9);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-4, 1, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'sulfur': {
      const g = ctx.createRadialGradient(-3, -4, 2, 0, 2, 16);
      g.addColorStop(0, '#fef08a');
      g.addColorStop(0.6, '#eab308');
      g.addColorStop(1, '#854d0e');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-15, 10);
      ctx.lineTo(-8, -6);
      ctx.lineTo(0, -13);
      ctx.lineTo(10, -4);
      ctx.lineTo(15, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'crystal': {
      const spires = [
        { x: -5, y: 12, w: 6, h: 24, a: -0.22 },
        { x: 5, y: 12, w: 5.5, h: 20, a: 0.25 },
      ];
      for (const sp of spires) {
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(sp.a);
        const g = ctx.createLinearGradient(-sp.w, -sp.h, sp.w, 0);
        g.addColorStop(0, '#fecdd3');
        g.addColorStop(0.45, '#ef4444');
        g.addColorStop(1, '#881337');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-sp.w, 0);
        ctx.lineTo(-sp.w * 0.7, -sp.h * 0.7);
        ctx.lineTo(0, -sp.h);
        ctx.lineTo(sp.w * 0.7, -sp.h * 0.7);
        ctx.lineTo(sp.w, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case 'gems': {
      const gemColors = ['#38bdf8', '#a855f7', '#34d399'];
      const pos = [
        [-7, 4],
        [7, 4],
        [0, -6],
      ];
      for (let i = 0; i < 3; i++) {
        const [gx, gy] = pos[i];
        ctx.fillStyle = gemColors[i];
        ctx.beginPath();
        ctx.moveTo(gx, gy - 8);
        ctx.lineTo(gx + 7, gy);
        ctx.lineTo(gx, gy + 8);
        ctx.lineTo(gx - 7, gy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.beginPath();
        ctx.moveTo(gx, gy - 6);
        ctx.lineTo(gx + 3, gy - 1);
        ctx.lineTo(gx - 2, gy - 1);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}

function inferSpellSchool(spellId: SpellId): SpellSchool {
  const air: string[] = [
    'haste', 'magic_arrow', 'view_air', 'disrupting_ray', 'fortune',
    'lightning_bolt', 'precision', 'air_shield', 'destroy_undead',
    'chain_lightning', 'counterstrike', 'dimension_door', 'fly', 'disguise',
  ];
  const earth: string[] = [
    'shield', 'slow', 'stone_skin', 'view_earth', 'death_ripple',
    'quicksand', 'animate_dead', 'anti_magic', 'earthquake', 'force_field',
    'meteor_shower', 'resurrection', 'sorrow', 'town_portal', 'implosion', 'visions',
  ];
  const fire: string[] = [
    'bloodlust', 'curse', 'blind', 'fire_wall', 'fireball', 'land_mine',
    'misfortune', 'armageddon', 'berserk', 'fire_shield', 'frenzy',
    'inferno', 'slayer',
  ];
  if (air.includes(spellId)) return 'air';
  if (earth.includes(spellId)) return 'earth';
  if (fire.includes(spellId)) return 'fire';
  return 'water';
}

function renderHeroPortraitCanvas(
  heroTemplateId: string,
  faction?: FactionId,
  palette?: [string, string, string],
): HTMLCanvasElement {
  const S = 96;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const h = hashString(heroTemplateId);
  const rng = makeRng(h);

  const lower = heroTemplateId.toLowerCase();
  const inferredNecro =
    faction === 'necropolis' ||
    ['straker', 'vokial', 'moandor', 'charna', 'tamika', 'isra', 'clavius', 'sandro', 'thant', 'vidomina', 'necro', 'death'].some(
      (k) => lower.includes(k),
    );

  const c0 = palette?.[0] ?? (inferredNecro ? '#2e1065' : '#1e3a8a');
  const c1 = palette?.[1] ?? (inferredNecro ? '#4ade80' : '#d4af37');
  const c2 = palette?.[2] ?? (inferredNecro ? '#0f172a' : '#78350f');

  const bg = ctx.createRadialGradient(48, 34, 8, 48, 48, 66);
  bg.addColorStop(0, shadeHex(c0, 22));
  bg.addColorStop(0.65, c0);
  bg.addColorStop(1, '#090910');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  const rim = ctx.createRadialGradient(48, 40, 12, 48, 40, 42);
  rim.addColorStop(0, `${c1}44`);
  rim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, S, S);

  const armorGrad = ctx.createLinearGradient(16, 56, 80, 96);
  armorGrad.addColorStop(0, inferredNecro ? '#3f3f46' : '#cbd5e1');
  armorGrad.addColorStop(0.5, c2);
  armorGrad.addColorStop(1, '#14141c');
  ctx.fillStyle = armorGrad;
  ctx.strokeStyle = '#0d0a12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, 96);
  ctx.quadraticCurveTo(16, 62, 48, 60);
  ctx.quadraticCurveTo(80, 62, 88, 96);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = c1;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(22, 72);
  ctx.quadraticCurveTo(48, 80, 74, 72);
  ctx.stroke();

  const isSkeletalHero = lower.includes('sandro') || lower.includes('clavius') || lower.includes('straker');
  const skinColor = isSkeletalHero
    ? '#e7e5e4'
    : inferredNecro
      ? '#cbd5e1'
      : rng() > 0.5
        ? '#f0c4a0'
        : '#d9a47e';

  ctx.fillStyle = skinColor;
  ctx.strokeStyle = '#0d0a12';
  ctx.lineWidth = 1.8;
  ctx.fillRect(41, 52, 14, 14);
  ctx.beginPath();
  ctx.ellipse(48, 41, 16, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const hairPalette = inferredNecro
    ? ['#18181b', '#e2e8f0', '#581c87']
    : ['#451a03', '#b45309', '#f59e0b', '#1c1917'];
  const hairColor = hairPalette[h % hairPalette.length];

  if (inferredNecro && (h % 2 === 0 || isSkeletalHero)) {
    ctx.fillStyle = c0;
    ctx.beginPath();
    ctx.arc(48, 40, 21, Math.PI * 0.92, Math.PI * 0.08);
    ctx.lineTo(66, 64);
    ctx.lineTo(59, 64);
    ctx.lineTo(58, 36);
    ctx.quadraticCurveTo(48, 22, 38, 36);
    ctx.lineTo(37, 64);
    ctx.lineTo(30, 64);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.arc(48, 36, 17, Math.PI, 0);
    ctx.lineTo(66, 50);
    ctx.lineTo(60, 46);
    ctx.lineTo(60, 34);
    ctx.quadraticCurveTo(48, 26, 36, 34);
    ctx.lineTo(36, 46);
    ctx.lineTo(30, 50);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = c1;
    ctx.fillRect(32, 26, 32, 4.5);
    ctx.strokeRect(32, 26, 32, 4.5);
  }

  ctx.fillStyle = isSkeletalHero ? '#4ade80' : inferredNecro ? '#ef4444' : '#1e293b';
  ctx.beginPath();
  ctx.arc(42, 41, 2.3, 0, Math.PI * 2);
  ctx.arc(54, 41, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(42.8, 40.3, 0.8, 0, Math.PI * 2);
  ctx.arc(54.8, 40.3, 0.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = c1;
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, S - 3, S - 3);
  return canvas;
}

function renderCreaturePortraitCanvas(creatureId: string): HTMLCanvasElement {
  const S = 96;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const spec = getCreatureVisualSpec(creatureId);

  const bg = ctx.createRadialGradient(48, 38, 6, 48, 48, 66);
  if (spec.faction === 'castle') {
    bg.addColorStop(0, '#2a4a7f');
    bg.addColorStop(1, '#0c1527');
  } else if (spec.faction === 'necropolis') {
    bg.addColorStop(0, '#3f1d59');
    bg.addColorStop(1, '#0d0914');
  } else if (spec.faction === 'rampart') {
    bg.addColorStop(0, '#166534');
    bg.addColorStop(1, '#071c12');
  } else if (spec.faction === 'tower') {
    bg.addColorStop(0, '#1e40af');
    bg.addColorStop(1, '#0a142e');
  } else if (spec.faction === 'inferno') {
    bg.addColorStop(0, '#7f1d1d');
    bg.addColorStop(1, '#170707');
  } else {
    bg.addColorStop(0, '#5c3b1e');
    bg.addColorStop(1, '#140c08');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  drawCreatureIllustration(ctx, spec, 48, 86, spec.size === 2 ? 0.5 : 0.62);

  ctx.strokeStyle = spec.upgraded ? '#facc15' : '#64748b';
  ctx.lineWidth = 2.8;
  ctx.strokeRect(1.5, 1.5, S - 3, S - 3);
  return canvas;
}

function renderArtifactIconCanvas(
  artifactId: ArtifactId,
  slotType: ArtifactSlotType = 'misc',
  rarity: ArtifactRarity = 'minor',
): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const h = hashString(artifactId);
  const rarityGlow: Record<ArtifactRarity, string> = {
    treasure: '#94a3b8',
    minor: '#38bdf8',
    major: '#a855f7',
    relic: '#facc15',
  };
  const glowColor = rarityGlow[rarity] ?? '#38bdf8';

  const bg = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  bg.addColorStop(0, `${glowColor}55`);
  bg.addColorStop(0.7, '#181424');
  bg.addColorStop(1, '#090910');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = '#14111c';
  ctx.lineWidth = 1.8;

  const metal = h % 2 === 0 ? '#facc15' : '#e2e8f0';
  const gem = glowColor;

  if (slotType === 'weapon') {
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(18, 48);
    ctx.lineTo(48, 12);
    ctx.lineTo(52, 16);
    ctx.lineTo(22, 52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = metal;
    ctx.fillRect(14, 40, 16, 5);
    ctx.strokeRect(14, 40, 16, 5);
  } else if (slotType === 'shield') {
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.moveTo(16, 14);
    ctx.lineTo(48, 14);
    ctx.lineTo(46, 38);
    ctx.lineTo(32, 54);
    ctx.lineTo(18, 38);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = gem;
    ctx.beginPath();
    ctx.arc(32, 30, 7, 0, Math.PI * 2);
    ctx.fill();
  } else if (slotType === 'helm') {
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.arc(32, 34, 17, Math.PI, 0);
    ctx.lineTo(49, 48);
    ctx.lineTo(15, 48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = gem;
    ctx.beginPath();
    ctx.arc(32, 24, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (slotType === 'ring') {
    ctx.strokeStyle = metal;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(32, 36, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = gem;
    ctx.beginPath();
    ctx.moveTo(32, 14);
    ctx.lineTo(39, 22);
    ctx.lineTo(32, 28);
    ctx.lineTo(25, 22);
    ctx.closePath();
    ctx.fill();
  } else if (slotType === 'feet') {
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.moveTo(22, 16);
    ctx.lineTo(36, 16);
    ctx.lineTo(36, 38);
    ctx.lineTo(50, 42);
    ctx.lineTo(50, 50);
    ctx.lineTo(20, 50);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = glowColor;
    ctx.fillRect(22, 18, 14, 5);
  } else if (slotType === 'cape') {
    ctx.fillStyle = gem;
    ctx.beginPath();
    ctx.moveTo(22, 14);
    ctx.lineTo(42, 14);
    ctx.lineTo(52, 52);
    ctx.lineTo(12, 52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (slotType === 'torso') {
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.moveTo(16, 16);
    ctx.lineTo(48, 16);
    ctx.lineTo(44, 50);
    ctx.lineTo(20, 50);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = gem;
    ctx.beginPath();
    ctx.arc(32, 30, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (slotType === 'neck') {
    ctx.strokeStyle = metal;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(32, 26, 14, 0, Math.PI);
    ctx.stroke();
    ctx.fillStyle = gem;
    ctx.beginPath();
    ctx.arc(32, 42, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = gem;
    ctx.beginPath();
    ctx.arc(32, 32, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(27, 26, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, S - 2, S - 2);
  return canvas;
}

function renderSpellIconCanvas(spellId: SpellId, school?: SpellSchool): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const sc = school ?? inferSpellSchool(spellId);
  const meta = SPELL_SCHOOL_META[sc];

  const bg = ctx.createRadialGradient(32, 32, 4, 32, 32, 34);
  bg.addColorStop(0, `${meta.color}66`);
  bg.addColorStop(0.65, '#161326');
  bg.addColorStop(1, '#080710');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = `${meta.color}aa`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(32, 32, 21, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = meta.color;
  ctx.lineWidth = 2.4;

  if (sc === 'fire') {
    ctx.beginPath();
    ctx.moveTo(32, 12);
    ctx.quadraticCurveTo(48, 28, 42, 46);
    ctx.quadraticCurveTo(32, 54, 22, 46);
    ctx.quadraticCurveTo(16, 28, 32, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(32, 38, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (sc === 'air') {
    ctx.beginPath();
    ctx.moveTo(36, 12);
    ctx.lineTo(22, 34);
    ctx.lineTo(34, 34);
    ctx.lineTo(26, 52);
    ctx.lineTo(44, 28);
    ctx.lineTo(33, 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (sc === 'earth') {
    ctx.beginPath();
    ctx.moveTo(32, 13);
    ctx.lineTo(48, 46);
    ctx.lineTo(16, 46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(32, 36, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(32, 12);
    ctx.bezierCurveTo(46, 28, 48, 48, 32, 50);
    ctx.bezierCurveTo(16, 48, 18, 28, 32, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.strokeStyle = meta.color;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, S - 2, S - 2);
  return canvas;
}

function renderBuildingIconCanvas(buildingId: BuildingId, faction: FactionId = 'castle'): HTMLCanvasElement {
  const S = 72;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const isNecro = faction === 'necropolis';

  const bg = ctx.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(
    0,
    isNecro
      ? '#28163b'
      : faction === 'rampart'
        ? '#14492b'
        : faction === 'tower'
          ? '#1e3a6e'
          : faction === 'inferno'
            ? '#4a1414'
            : '#25426b',
  );
  bg.addColorStop(1, '#100d17');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = '#120f1a';
  ctx.lineWidth = 1.6;

  const wallColor = isNecro
    ? '#524b63'
    : faction === 'inferno'
      ? '#3f2e30'
      : faction === 'rampart'
        ? '#d8d5c2'
        : '#e2ddd2';
  const roofColor = isNecro
    ? '#6b21a8'
    : faction === 'rampart'
      ? '#15803d'
      : faction === 'tower'
        ? '#0284c7'
        : faction === 'inferno'
          ? '#b91c1c'
          : '#2563eb';
  const accentColor = isNecro
    ? '#4ade80'
    : faction === 'tower'
      ? '#38bdf8'
      : faction === 'inferno'
        ? '#fb923c'
        : '#facc15';

  if (buildingId.startsWith('mage_guild')) {
    const level = Number(buildingId.slice(-1)) || 1;
    ctx.fillStyle = wallColor;
    ctx.fillRect(26, 20, 20, 42);
    ctx.strokeRect(26, 20, 20, 42);
    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.moveTo(22, 20);
    ctx.lineTo(36, 6);
    ctx.lineTo(50, 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(36, 12, 3 + level * 0.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (buildingId === 'grail_building') {
    const g = ctx.createRadialGradient(36, 32, 3, 36, 32, 26);
    g.addColorStop(0, accentColor);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(24, 22);
    ctx.lineTo(48, 22);
    ctx.lineTo(42, 42);
    ctx.lineTo(30, 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(33, 42, 6, 14);
    ctx.fillRect(24, 54, 24, 5);
  } else if (buildingId === 'fort' || buildingId === 'citadel' || buildingId === 'castle') {
    ctx.fillStyle = wallColor;
    ctx.fillRect(12, 34, 48, 28);
    ctx.strokeRect(12, 34, 48, 28);
    ctx.fillRect(10, 20, 14, 42);
    ctx.fillRect(48, 20, 14, 42);
    ctx.strokeRect(10, 20, 14, 42);
    ctx.strokeRect(48, 20, 14, 42);
    if (buildingId === 'castle') {
      ctx.fillStyle = roofColor;
      ctx.beginPath();
      ctx.moveTo(28, 28);
      ctx.lineTo(36, 10);
      ctx.lineTo(44, 28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = wallColor;
    ctx.fillRect(16, 32, 40, 30);
    ctx.strokeRect(16, 32, 40, 30);
    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.moveTo(12, 32);
    ctx.lineTo(36, 14);
    ctx.lineTo(60, 32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accentColor;
    ctx.fillRect(31, 44, 10, 18);
  }

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, S - 2, S - 2);
  return canvas;
}

function renderSecondarySkillCanvas(skillId: SecondarySkillId, level: SkillLevel = 'basic'): HTMLCanvasElement {
  const S = 56;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const border = level === 'expert' ? '#facc15' : level === 'advanced' ? '#cbd5e1' : '#b45309';
  const h = hashString(skillId);
  const hue = (h * 47) % 360;

  const bg = ctx.createRadialGradient(28, 24, 4, 28, 28, 30);
  bg.addColorStop(0, `hsl(${hue}, 48%, 34%)`);
  bg.addColorStop(1, '#110f1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  ctx.fillStyle = border;
  ctx.beginPath();
  ctx.arc(28, 28, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#14111c';
  ctx.font = 'bold 16px Cinzel, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(skillId.slice(0, 2).toUpperCase(), 28, 29);

  ctx.strokeStyle = border;
  ctx.lineWidth = 2.6;
  ctx.strokeRect(1.3, 1.3, S - 2.6, S - 2.6);
  return canvas;
}

// -----------------------------------------------------------------------------
// Horseshoes, Soft Glow & Painterly Fog of War Masks
// -----------------------------------------------------------------------------

function renderHorseshoeCanvas(kind: 'green' | 'red' | 'target_green' | 'target_red'): HTMLCanvasElement {
  const S = 44;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const isGreen = kind === 'green' || kind === 'target_green';
  const isTarget = kind === 'target_green' || kind === 'target_red';
  const main = isGreen ? '#4ade80' : '#f87171';
  const bright = isGreen ? '#dcfce7' : '#fee2e2';

  const glow = ctx.createRadialGradient(22, 22, 2, 22, 22, 20);
  glow.addColorStop(0, `${main}aa`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(22, 22, 20, 0, Math.PI * 2);
  ctx.fill();

  if (isTarget) {
    ctx.strokeStyle = '#14111c';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(11, 11);
    ctx.lineTo(33, 33);
    ctx.moveTo(33, 11);
    ctx.lineTo(11, 33);
    ctx.stroke();

    ctx.strokeStyle = main;
    ctx.lineWidth = 4.2;
    ctx.stroke();

    ctx.strokeStyle = bright;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#14111c';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(22, 22, 9.5, Math.PI * 0.25, Math.PI * 1.75);
    ctx.stroke();

    ctx.strokeStyle = main;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.strokeStyle = bright;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  return canvas;
}

function renderSoftGlowCanvas(colorHex = '#ffffff'): HTMLCanvasElement {
  const S = 128;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 1);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, colorHex);
  g.addColorStop(0.32, `${colorHex}99`);
  g.addColorStop(0.68, `${colorHex}26`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return canvas;
}

function renderFogTileCanvas(state: 'shroud' | 'explored', edgeMask: number): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  if (state === 'explored') {
    ctx.fillStyle = 'rgba(9, 13, 24, 0.44)';
    ctx.fillRect(0, 0, S, S);
    return canvas;
  }

  ctx.fillStyle = '#060810';
  ctx.fillRect(0, 0, S, S);

  const rng = makeRng(hashString(`fog_v3_${edgeMask}`));
  for (let i = 0; i < 5; i++) {
    const cx = 10 + rng() * 44;
    const cy = 10 + rng() * 44;
    const r = 18 + rng() * 14;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, 'rgba(22, 29, 48, 0.42)');
    g.addColorStop(1, 'rgba(6, 8, 16, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const drawMistBorder = (side: 'n' | 'e' | 's' | 'w') => {
    ctx.save();
    if (side === 'e') {
      ctx.translate(S, 0);
      ctx.rotate(Math.PI / 2);
    } else if (side === 's') {
      ctx.translate(S, S);
      ctx.rotate(Math.PI);
    } else if (side === 'w') {
      ctx.translate(0, S);
      ctx.rotate(-Math.PI / 2);
    }

    const wash = ctx.createLinearGradient(0, 0, 0, 22);
    wash.addColorStop(0, 'rgba(38, 50, 78, 0.52)');
    wash.addColorStop(0.45, 'rgba(24, 33, 56, 0.24)');
    wash.addColorStop(1, 'rgba(12, 16, 30, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, S, 22);

    for (let i = 0; i < 5; i++) {
      const mx = 6 + i * 13;
      const my = 2 + rng() * 5;
      const mr = 12 + rng() * 6;
      const puff = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
      puff.addColorStop(0, 'rgba(48, 62, 94, 0.32)');
      puff.addColorStop(1, 'rgba(20, 28, 48, 0)');
      ctx.fillStyle = puff;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  };

  const drawCornerMistBloom = (cx: number, cy: number) => {
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 22);
    g.addColorStop(0, 'rgba(44, 58, 88, 0.30)');
    g.addColorStop(1, 'rgba(12, 16, 30, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fill();
  };

  if (edgeMask & 1) drawMistBorder('n');
  if (edgeMask & 2) drawMistBorder('e');
  if (edgeMask & 4) drawMistBorder('s');
  if (edgeMask & 8) drawMistBorder('w');

  if ((edgeMask & 1) && (edgeMask & 2)) drawCornerMistBloom(S, 0);
  if ((edgeMask & 2) && (edgeMask & 4)) drawCornerMistBloom(S, S);
  if ((edgeMask & 4) && (edgeMask & 8)) drawCornerMistBloom(0, S);
  if ((edgeMask & 8) && (edgeMask & 1)) drawCornerMistBloom(0, 0);

  return canvas;
}

// -----------------------------------------------------------------------------
// SpriteFactory Class & Illustrated / Fallback Portrait Helpers
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// Seamless 512x512 World-Space Terrain Atlases, Biome Edge Blends & Organic Roads
// -----------------------------------------------------------------------------

const BIOME_PALETTE: Record<string, [string, string, string]> = {
  grass: ['#6d6d1b', '#838328', '#4f4f12'],
  dirt: ['#805a34', '#986e44', '#5f4022'],
  cursed: ['#35382b', '#474b3a', '#23251c'],
  sand: ['#da9a46', '#e8af60', '#b57b2e'],
  snow: ['#e5e6df', '#f1f2ec', '#c3c8c2'],
  swamp: ['#454420', '#58572c', '#2e2d14'],
  rough: ['#ab8058', '#be9369', '#836140'],
  lava: ['#342e29', '#4a3d33', '#1e1915'],
  subterranean: ['#6d6557', '#807767', '#4e483d'],
  water: ['#2b6d7f', '#38859a', '#1b4a58'],
  rock: ['#352f27', '#484035', '#211d18'],
};

/**
 * Generates a truly seamless (toroidally wrapped) 512x512 painterly terrain atlas
 * with ZERO tile border lines so adjacent tiles flow continuously.
 */
function renderSeamlessTerrainAtlas(terrainKey: string): HTMLCanvasElement {
  const S = 512;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 1);
  const rng = makeRng(hashString(`seamless_atlas_${terrainKey}`));
  const [c1, c2, c3] = BIOME_PALETTE[terrainKey] ?? BIOME_PALETTE.grass;

  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, S, S);

  const drawWrapped = (fn: (ox: number, oy: number) => void) => {
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        fn(ox, oy);
      }
    }
  };

  // Broad organic watercolor washes (wrapped toroidally so edges match 100%)
  for (let i = 0; i < 42; i++) {
    const px = rng() * S;
    const py = rng() * S;
    const pr = 36 + rng() * 72;
    const col = i % 2 === 0 ? c2 : c3;
    drawWrapped((ox, oy) => {
      if (px + ox + pr < 0 || px + ox - pr > S || py + oy + pr < 0 || py + oy - pr > S) return;
      const rg = ctx.createRadialGradient(px + ox, py + oy, 4, px + ox, py + oy, pr);
      rg.addColorStop(0, `${col}70`);
      rg.addColorStop(1, `${col}00`);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(px + ox, py + oy, pr, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Painterly detail accents per biome (grass tufts, spectral cracks, stones, dunes)
  if (terrainKey === 'grass') {
    for (let i = 0; i < 190; i++) {
      const gx = rng() * S;
      const gy = rng() * S;
      const bright = rng() > 0.4;
      ctx.strokeStyle = bright ? 'rgba(134, 198, 92, 0.45)' : 'rgba(22, 52, 22, 0.44)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx - 2.5, gy - 5, gx - 4, gy - 7.5);
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + 2, gy - 5, gx + 3.8, gy - 7);
      ctx.stroke();
    }
    const fCols = ['#fef08a', '#f8fafc', '#fca5a5', '#93c5fd'];
    for (let i = 0; i < 38; i++) {
      ctx.fillStyle = fCols[i % fCols.length];
      ctx.beginPath();
      ctx.arc(rng() * S, rng() * S, 1.5 + rng() * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (terrainKey === 'cursed' || terrainKey === 'dirt' || terrainKey === 'subterranean') {
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = 'rgba(10, 12, 18, 0.35)';
      ctx.beginPath();
      ctx.ellipse(rng() * S, rng() * S, 2.5 + rng() * 4, 1.4 + rng() * 2, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    if (terrainKey === 'cursed') {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.25)';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 24; i++) {
        let cx = rng() * S;
        let cy = rng() * S;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 4; s++) {
          cx += (rng() - 0.5) * 26;
          cy += (rng() - 0.5) * 26;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    }
  } else if (terrainKey === 'lava') {
    ctx.strokeStyle = '#ff5e14';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 26; i++) {
      let lx = rng() * S;
      let ly = rng() * S;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      for (let s = 0; s < 4; s++) {
        lx += (rng() - 0.5) * 32;
        ly += (rng() - 0.5) * 32;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
    }
  } else if (terrainKey === 'water') {
    for (let i = 0; i < 72; i++) {
      const wx = rng() * S;
      const wy = rng() * S;
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(wx - 16, wy);
      ctx.quadraticCurveTo(wx, wy - 4, wx + 16, wy);
      ctx.stroke();
    }
  }

  return canvas;
}

/**
 * Subtle animated water caustic shimmer overlay rendered over seamless painted
 * water tiles so ocean & lakes stay alive without losing raster brushwork.
 */
function renderWaterShimmerOverlay(frame: number): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const phase = (frame / 6) * Math.PI * 2;

  // Soft translucent caustic sheen (no repeating horizontal line grid!)
  const cx = 32 + Math.cos(phase) * 9;
  const cy = 32 + Math.sin(phase) * 6;
  const sheen = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26);
  sheen.addColorStop(0, 'rgba(186, 232, 245, 0.11)');
  sheen.addColorStop(0.55, 'rgba(120, 200, 218, 0.05)');
  sheen.addColorStop(1, 'rgba(43, 109, 127, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, S, S);

  // Delicate staggered sunlit glints
  for (let i = 0; i < 3; i++) {
    const sx = ((11 + i * 21 + frame * 5) % 52) + 6;
    const sy = ((13 + i * 19 + Math.round(Math.sin(phase + i) * 4)) % 48) + 8;
    const alpha = 0.08 + 0.20 * Math.abs(Math.sin(phase + i * 1.9));
    ctx.fillStyle = `rgba(232, 248, 255, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 2.2, 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

/**
 * Wide soft organic biome-edge and diagonal corner transition so neighboring
 * terrains (e.g. Sand <-> Cursed/Grass/Dirt) melt together with zero square seams.
 */
function renderBiomeEdgeBlend(
  neighborTerrainKey: string,
  side: 'n' | 'e' | 's' | 'w' | 'ne' | 'se' | 'sw' | 'nw',
  neighborImg?: HTMLImageElement | null,
): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const [c1, c2] = BIOME_PALETTE[neighborTerrainKey] ?? BIOME_PALETTE.grass;

  // Step A: fill with real neighbor terrain texture pattern (or fallback gradient before load)
  let filledPattern = false;
  if (neighborImg) {
    const pat = ctx.createPattern(neighborImg, 'repeat');
    if (pat) {
      const offsetHash = hashString(`splat_${neighborTerrainKey}_${side}`);
      const ox = offsetHash % 64;
      const oy = (offsetHash >>> 8) % 64;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.fillStyle = pat;
      ctx.fillRect(-ox, -oy, S, S);
      ctx.restore();
      filledPattern = true;
    }
  }
  if (!filledPattern) {
    const fallbackGrad = ctx.createLinearGradient(0, 0, S, S);
    fallbackGrad.addColorStop(0, c1);
    fallbackGrad.addColorStop(1, c2);
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(0, 0, S, S);
  }

  // Step B: apply soft organic alpha mask (seamless across tile borders via wrapped periodic feather dabs)
  const { canvas: maskCanvas, ctx: maskCtx } = createHiDpiCanvas(S, S, 2);

  if (side === 'ne' || side === 'se' || side === 'sw' || side === 'nw') {
    const cx = side === 'ne' || side === 'se' ? S : 0;
    const cy = side === 'sw' || side === 'se' ? S : 0;
    const rg = maskCtx.createRadialGradient(cx, cy, 1, cx, cy, 32);
    rg.addColorStop(0, 'rgba(0,0,0,0.88)');
    rg.addColorStop(0.42, 'rgba(0,0,0,0.48)');
    rg.addColorStop(0.76, 'rgba(0,0,0,0.14)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    maskCtx.fillStyle = rg;
    maskCtx.fillRect(0, 0, S, S);
  } else {
    maskCtx.save();
    if (side === 'e') {
      maskCtx.translate(S, 0);
      maskCtx.rotate(Math.PI / 2);
    } else if (side === 's') {
      maskCtx.translate(S, S);
      maskCtx.rotate(Math.PI);
    } else if (side === 'w') {
      maskCtx.translate(0, S);
      maskCtx.rotate(-Math.PI / 2);
    }

    const baseGrad = maskCtx.createLinearGradient(0, -1, 0, 20);
    baseGrad.addColorStop(0, 'rgba(0,0,0,0.92)');
    baseGrad.addColorStop(0.38, 'rgba(0,0,0,0.52)');
    baseGrad.addColorStop(1, 'rgba(0,0,0,0)');
    maskCtx.fillStyle = baseGrad;
    maskCtx.fillRect(0, -1, S, 21);

    const waveHash = hashString(`edge_wave_${neighborTerrainKey}`);
    const p1 = ((waveHash & 0xffff) / 65536) * Math.PI * 2;
    const p2 = (((waveHash >>> 16) & 0xffff) / 65536) * Math.PI * 2;

    const drawFeatherDab = (dx: number, dy: number, dr: number) => {
      const dg = maskCtx.createRadialGradient(dx, dy, 0.5, dx, dy, dr);
      dg.addColorStop(0, 'rgba(0,0,0,0.46)');
      dg.addColorStop(0.55, 'rgba(0,0,0,0.18)');
      dg.addColorStop(1, 'rgba(0,0,0,0)');
      maskCtx.fillStyle = dg;
      maskCtx.beginPath();
      maskCtx.arc(dx, dy, dr, 0, Math.PI * 2);
      maskCtx.fill();
    };

    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const px = t * S;
      const py = 11 + 4.2 * Math.sin(t * Math.PI * 2 + p1) + 2.2 * Math.sin(t * Math.PI * 4 + p2);
      const pr = 10.5 + 2.5 * Math.cos(t * Math.PI * 2 + p2);
      drawFeatherDab(px, py, pr);
      if (px - pr < 0) drawFeatherDab(px + S, py, pr);
      if (px + pr > S) drawFeatherDab(px - S, py, pr);
    }

    maskCtx.restore();
  }

  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(maskCanvas, 0, 0, S, S);
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

/**
 * Organic feathered dirt paths & weathered cobblestone trails.
 * Uses smooth curved splines across turns/junctions, unified road width so
 * dirt/cobblestone junctions align cleanly, a soft layered alpha mask so edges
 * melt naturally into the terrain, and tapered feathered dead-ends.
 */
function renderOrganicRoadTile(
  road: RoadType,
  mask: number,
  patternImg?: HTMLImageElement | null,
): HTMLCanvasElement {
  const S = 64;
  const C = S / 2;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  if (road === 'none') return canvas;

  const hasN = (mask & 1) !== 0;
  const hasE = (mask & 2) !== 0;
  const hasS = (mask & 4) !== 0;
  const hasW = (mask & 8) !== 0;
  const neighborCount = (hasN ? 1 : 0) + (hasE ? 1 : 0) + (hasS ? 1 : 0) + (hasW ? 1 : 0);

  // Never render isolated 0-neighbor floating puddles on open terrain
  if (neighborCount === 0) return canvas;

  const rng = makeRng(hashString(`org_road_v4_${road}_${mask}`));
  const isCobble = road === 'cobblestone';
  // Unified road width across dirt, gravel, and cobblestone so mixed junctions flow seamlessly
  const baseWidth = 22;

  let strokeFill: string | CanvasPattern = isCobble
    ? '#785f38'
    : road === 'gravel'
      ? '#7d776a'
      : '#835a2b';
  if (patternImg) {
    const pat = ctx.createPattern(patternImg, 'repeat');
    if (pat) strokeFill = pat;
  }

  // Subtle deterministic organic sway for straight segments (kept small so tile edges match cleanly)
  const sway = (rng() - 0.5) * 3.2;

  // Trace smooth flowing road geometry on any target 2D context.
  // Connected edges extend 10px past tile boundaries so adjacent tiles fuse with zero pinching.
  const traceFlowingRoad = (targetCtx: CanvasRenderingContext2D) => {
    targetCtx.beginPath();
    if (neighborCount === 1) {
      // Single dead-end: gently approach center from the connected edge
      if (hasN) {
        targetCtx.moveTo(C, -10);
        targetCtx.quadraticCurveTo(C + sway * 0.4, C * 0.45, C, C + 2);
      } else if (hasE) {
        targetCtx.moveTo(S + 10, C);
        targetCtx.quadraticCurveTo(C + C * 0.55, C + sway * 0.4, C - 2, C);
      } else if (hasS) {
        targetCtx.moveTo(C, S + 10);
        targetCtx.quadraticCurveTo(C + sway * 0.4, C + C * 0.55, C, C - 2);
      } else if (hasW) {
        targetCtx.moveTo(-10, C);
        targetCtx.quadraticCurveTo(C * 0.45, C + sway * 0.4, C + 2, C);
      }
      return;
    }

    if (neighborCount === 2) {
      // Straight through-road with subtle organic undulation
      if (hasN && hasS) {
        targetCtx.moveTo(C, -10);
        targetCtx.quadraticCurveTo(C + sway, C, C, S + 10);
        return;
      }
      if (hasE && hasW) {
        targetCtx.moveTo(-10, C);
        targetCtx.quadraticCurveTo(C, C + sway, S + 10, C);
        return;
      }
      // Smooth curved 90-degree bend (no sharp L-corner!)
      if (hasN && hasE) {
        targetCtx.moveTo(C, -10);
        targetCtx.quadraticCurveTo(C, C, S + 10, C);
      } else if (hasE && hasS) {
        targetCtx.moveTo(S + 10, C);
        targetCtx.quadraticCurveTo(C, C, C, S + 10);
      } else if (hasS && hasW) {
        targetCtx.moveTo(C, S + 10);
        targetCtx.quadraticCurveTo(C, C, -10, C);
      } else if (hasW && hasN) {
        targetCtx.moveTo(-10, C);
        targetCtx.quadraticCurveTo(C, C, C, -10);
      }
      return;
    }

    // 3-way or 4-way junction: smooth curved fillets between adjacent edges + straight spans
    if (hasN && hasS) {
      targetCtx.moveTo(C, -10);
      targetCtx.lineTo(C, S + 10);
    }
    if (hasE && hasW) {
      targetCtx.moveTo(-10, C);
      targetCtx.lineTo(S + 10, C);
    }
    if (hasN && hasE) {
      targetCtx.moveTo(C, -10);
      targetCtx.quadraticCurveTo(C, C, S + 10, C);
    }
    if (hasE && hasS) {
      targetCtx.moveTo(S + 10, C);
      targetCtx.quadraticCurveTo(C, C, C, S + 10);
    }
    if (hasS && hasW) {
      targetCtx.moveTo(C, S + 10);
      targetCtx.quadraticCurveTo(C, C, -10, C);
    }
    if (hasW && hasN) {
      targetCtx.moveTo(-10, C);
      targetCtx.quadraticCurveTo(C, C, C, -10);
    }
  };

  // 1. Paint full tile with the real painterly road texture (no fake procedural brick stamps!)
  ctx.save();
  ctx.fillStyle = strokeFill;
  ctx.fillRect(0, 0, S, S);
  // Subtle unifying earth/stone glaze so road harmonizes across light grass and dark cursed ground
  ctx.fillStyle = isCobble ? 'rgba(54, 48, 40, 0.10)' : 'rgba(64, 48, 32, 0.08)';
  ctx.fillRect(0, 0, S, S);
  ctx.restore();

  // 2. Build soft feathered alpha mask on an offscreen canvas
  const { canvas: maskCanvas, ctx: mctx } = createHiDpiCanvas(S, S, 2);
  mctx.lineCap = 'round';
  mctx.lineJoin = 'round';

  const maskLayers: Array<{ width: number; alpha: number }> = [
    { width: baseWidth + 11, alpha: 0.16 },
    { width: baseWidth + 6, alpha: 0.36 },
    { width: baseWidth + 1, alpha: 0.68 },
    { width: baseWidth - 3, alpha: 0.94 },
  ];
  for (const layer of maskLayers) {
    traceFlowingRoad(mctx);
    mctx.strokeStyle = `rgba(0, 0, 0, ${layer.alpha})`;
    mctx.lineWidth = layer.width;
    mctx.stroke();
  }

  // 3. Apply feathered mask to painted road texture
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(maskCanvas, 0, 0, S, S);
  ctx.restore();

  // 4. Subtle grounded shoulder shadow underneath so road embeds organically into soil
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  traceFlowingRoad(ctx);
  ctx.strokeStyle = 'rgba(20, 16, 10, 0.16)';
  ctx.lineWidth = baseWidth + 10;
  ctx.stroke();
  ctx.restore();

  // 5. On dead-ends (neighborCount === 1), softly dissolve both road & shadow tip into the terrain
  if (neighborCount === 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    let fadeGrad: CanvasGradient;
    if (hasN) {
      fadeGrad = ctx.createLinearGradient(0, 0, 0, C + 14);
    } else if (hasS) {
      fadeGrad = ctx.createLinearGradient(0, S, 0, C - 14);
    } else if (hasE) {
      fadeGrad = ctx.createLinearGradient(S, 0, C - 14, 0);
    } else {
      fadeGrad = ctx.createLinearGradient(0, 0, C + 14, 0);
    }
    fadeGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
    fadeGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.95)');
    fadeGrad.addColorStop(0.82, 'rgba(0, 0, 0, 0.45)');
    fadeGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = fadeGrad;
    ctx.fillRect(0, 0, S, S);
    ctx.restore();
  }

  return canvas;
}

/**
 * Hand-inked crossed-swords combat target crest rendered on the final step of
 * a plotted Adventure Map path whenever that move triggers combat!
 */
function renderCombatTargetCanvas(isGreen: boolean): HTMLCanvasElement {
  const S = 52;
  const C = S / 2;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const auraCol = isGreen ? '#4ade80' : '#f87171';
  const rimCol = isGreen ? '#fde047' : '#fca5a5';

  // Glowing combat halo
  const glow = ctx.createRadialGradient(C, C, 3, C, C, 24);
  glow.addColorStop(0, `${auraCol}cc`);
  glow.addColorStop(0.55, `${auraCol}44`);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(C, C, 24, 0, Math.PI * 2);
  ctx.fill();

  const drawSword = (angle: number) => {
    ctx.save();
    ctx.translate(C, C);
    ctx.rotate(angle);

    // Steel blade with crisp dark ink outline
    const bladeGrad = ctx.createLinearGradient(-3, -20, 3, 8);
    bladeGrad.addColorStop(0, '#ffffff');
    bladeGrad.addColorStop(0.5, '#cbd5e1');
    bladeGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = bladeGrad;
    ctx.strokeStyle = '#0c0912';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.lineTo(3.6, -13);
    ctx.lineTo(2.8, 7);
    ctx.lineTo(-2.8, 7);
    ctx.lineTo(-3.6, -13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Burnished gold crossguard & pommel
    ctx.fillStyle = rimCol;
    drawRoundedRectPath(ctx, -8.5, 6, 17, 3.6, 1.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#78350f';
    ctx.fillRect(-1.8, 9.5, 3.6, 7);
    ctx.strokeRect(-1.8, 9.5, 3.6, 7);

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(0, 18, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  drawSword(-Math.PI / 4);
  drawSword(Math.PI / 4);
  return canvas;
}

function renderGroundShadowSpriteCanvas(): HTMLCanvasElement {
  const W = 128;
  const H = 64;
  const { canvas, ctx } = createHiDpiCanvas(W, H, 1);
  // Soft directional cast shadow offset down-right (matching top-left sunlight)
  drawGroundShadow(ctx, W * 0.55, H * 0.54, W * 0.44, H * 0.40, 0.34);
  // Tight grounded ambient-occlusion contact core directly underneath sprite base
  drawGroundShadow(ctx, W * 0.49, H * 0.49, W * 0.33, H * 0.28, 0.54);
  return canvas;
}

export class SpriteFactory {
  private readonly textureCache = new Map<string, Texture>();
  private readonly urlCache = new Map<string, string>();
  private readonly terrainAtlasCache = new Map<string, Texture>();
  private readonly terrainSubTexCache = new Map<string, Texture>();
  private readonly adventureTerrainCanvasCache = new Map<string, HTMLCanvasElement>();
  private readonly adventureTerrainTexCache = new Map<string, Texture>();
  private readonly roadImages = new Map<string, HTMLImageElement>();
  private readonly terrainImages = new Map<string, HTMLImageElement>();
  private readonly assetListeners = new Set<() => void>();
  private preloadedAdventure = false;

  public subscribeAssetLoad(listener: () => void): () => void {
    this.assetListeners.add(listener);
    return () => {
      this.assetListeners.delete(listener);
    };
  }

  private notifyAssetsUpdated(): void {
    for (const cb of this.assetListeners) {
      cb();
    }
  }

  private ensureBlendImageLoaded(terrainKey: string): HTMLImageElement | null {
    const img = this.terrainImages.get(terrainKey) ?? null;
    if (!img) {
      const url = manifestResolveUrl(activeManifest.terrainTextures, terrainKey, '/assets/terrain');
      if (url) {
        this.loadTerrainImageForBlending(terrainKey, url);
      }
    }
    return img;
  }

  private ensureRoadImageLoaded(roadKey: 'road_dirt' | 'road_cobble'): HTMLImageElement | null {
    const img = this.roadImages.get(roadKey) ?? null;
    if (!img) {
      const url = manifestResolveUrl(activeManifest.terrainTextures, roadKey, '/assets/terrain');
      if (url && !illustratedImagePending.has(url)) {
        void loadHtmlImage(url).then((loaded) => {
          if (!loaded) return;
          this.roadImages.set(roadKey, loaded);
          // Drop stale fallback site pads without destroying live GPU sources mid-frame
          for (const k of Array.from(this.textureCache.keys())) {
            if (k.startsWith('site_pad:')) {
              this.textureCache.delete(k);
            }
          }
          this.notifyAssetsUpdated();
        });
      }
    }
    return img;
  }

  private loadTerrainImageForBlending(terrainKey: string, url: string): void {
    if (this.terrainImages.has(terrainKey) || illustratedImagePending.has(url)) return;
    void loadHtmlImage(url).then((img) => {
      if (!img) return;
      this.terrainImages.set(terrainKey, img);
      // Drop fallback cache entries without destroying them mid-frame while live sprites reference them
      for (const k of Array.from(this.textureCache.keys())) {
        if (k.startsWith(`biome_edge:${terrainKey}:`) && k.endsWith(':0')) {
          this.textureCache.delete(k);
        } else if (
          k.startsWith('mountain_bed:') ||
          k.startsWith('forest_bed:') ||
          k.startsWith('site_pad:') ||
          k.startsWith('seam_wrap:')
        ) {
          this.textureCache.delete(k);
        }
      }
      this.notifyAssetsUpdated();
    });
  }

  private getOrCreateTexture(key: string, builder: () => HTMLCanvasElement): Texture {
    const existing = this.textureCache.get(key);
    if (existing) return existing;
    const canvas = builder();
    const tex = Texture.from(canvas);
    this.textureCache.set(key, tex);
    return tex;
  }

  private getOrCreateDataUrl(key: string, builder: () => HTMLCanvasElement): string {
    const existing = this.urlCache.get(key);
    if (existing) return existing;
    if (typeof document === 'undefined') return '';
    const url = builder().toDataURL('image/png');
    this.urlCache.set(key, url);
    return url;
  }

  // --- Async Illustrated Adventure & Combat Asset Preloading ---

  public preloadAdventureAssets(): void {
    if (this.preloadedAdventure || typeof document === 'undefined') return;
    this.preloadedAdventure = true;

    // Preload all illustrated seamless terrain atlases & road patterns
    for (const key of manifestKeys(activeManifest.terrainTextures)) {
      const url = manifestResolveUrl(activeManifest.terrainTextures, key, '/assets/terrain');
      if (!url) continue;
      if (key === 'road_dirt' || key === 'road_cobble') {
        void loadHtmlImage(url).then((img) => {
          if (!img) return;
          this.roadImages.set(key, img);
          // Invalidate cached procedural organic roads so they immediately re-render with painted texture
          for (const k of Array.from(this.textureCache.keys())) {
            if (k.startsWith('org_road:')) {
              this.textureCache.get(k)?.destroy(true);
              this.textureCache.delete(k);
            } else if (k.startsWith('site_pad:')) {
              this.textureCache.delete(k);
            }
          }
          this.notifyAssetsUpdated();
        });
      } else {
        this.loadTerrainImageForBlending(key, url);
        void loadIllustratedTexture(url, () => this.getTerrainAtlasTexture(key)).then((tex) => {
          this.terrainAtlasCache.set(key, tex);
          // Invalidate sliced sub-textures for this biome so world tiles pick up the painted PNG
          for (const k of Array.from(this.terrainSubTexCache.keys())) {
            if (k.startsWith(`ws_terrain:${key}:`)) {
              this.terrainSubTexCache.delete(k);
            }
          }
          this.notifyAssetsUpdated();
        });
      }
    }

    // Preload transparent map landmark objects
    for (const key of manifestKeys(activeManifest.mapObjects)) {
      const url = manifestResolveUrl(activeManifest.mapObjects, key, '/assets/objects');
      if (!url) continue;
      void loadIllustratedTexture(url, () => Texture.EMPTY).then(() => {
        this.notifyAssetsUpdated();
      });
    }
  }

  // --- World-Space Seamless Terrain, Biome Blends & Organic Roads ---

  private getTerrainAtlasTexture(terrainKey: string): Texture {
    const existing = this.terrainAtlasCache.get(terrainKey);
    if (existing) return existing;

    // Kick off async painted PNG load if present in manifest
    const url = manifestResolveUrl(activeManifest.terrainTextures, terrainKey, '/assets/terrain');
    if (url && !illustratedTexturePending.has(url) && !illustratedTextureCache.has(url)) {
      void loadIllustratedTexture(url, () => this.getTerrainAtlasTexture(terrainKey)).then((tex) => {
        if (this.terrainAtlasCache.get(terrainKey) !== tex) {
          this.terrainAtlasCache.set(terrainKey, tex);
          for (const k of Array.from(this.terrainSubTexCache.keys())) {
            if (k.startsWith(`ws_terrain:${terrainKey}:`)) {
              this.terrainSubTexCache.delete(k);
            }
          }
          this.notifyAssetsUpdated();
        }
      });
    }

    const fallbackTex = Texture.from(renderSeamlessTerrainAtlas(terrainKey));
    this.terrainAtlasCache.set(terrainKey, fallbackTex);
    return fallbackTex;
  }

  /**
   * Returns a continuous 8x8 world-space sub-tile slice from the seamless
   * 512x512 painted terrain atlas so adjacent tiles flow with ZERO seams.
   */
  public getWorldSpaceTerrainTexture(
    terrainKey: string,
    tileX: number,
    tileY: number,
  ): Texture {
    const atlas = this.getTerrainAtlasTexture(terrainKey);
    const srcW = Math.max(8, atlas.source.pixelWidth || atlas.width || 512);
    const srcH = Math.max(8, atlas.source.pixelHeight || atlas.height || 512);
    const div = srcW <= 256 ? 4 : 8;
    const subX = ((tileX % div) + div) % div;
    const subY = ((tileY % div) + div) % div;
    const cacheKey = `ws_terrain:${terrainKey}:${div}:${subX}:${subY}`;
    const cached = this.terrainSubTexCache.get(cacheKey);
    if (cached) return cached;

    const stepX = Math.floor(srcW / div);
    const stepY = Math.floor(srcH / div);
    const frame = new Rectangle(subX * stepX, subY * stepY, stepX, stepY);
    const sub = new Texture({ source: atlas.source, frame });
    this.terrainSubTexCache.set(cacheKey, sub);
    return sub;
  }

  public getWaterShimmerTexture(frame: number): Texture {
    const f = Math.abs(Math.floor(frame)) % 6;
    return this.getOrCreateTexture(`water_shimmer:${f}`, () => renderWaterShimmerOverlay(f));
  }

  public getBiomeEdgeTexture(
    neighborTerrainKey: string,
    side: 'n' | 'e' | 's' | 'w' | 'ne' | 'se' | 'sw' | 'nw',
  ): Texture {
    const img = this.terrainImages.get(neighborTerrainKey) ?? null;
    if (!img) {
      const url = manifestResolveUrl(activeManifest.terrainTextures, neighborTerrainKey, '/assets/terrain');
      if (url) {
        this.loadTerrainImageForBlending(neighborTerrainKey, url);
      }
    }
    const key = `biome_edge:${neighborTerrainKey}:${side}:${img ? 1 : 0}`;
    return this.getOrCreateTexture(key, () => renderBiomeEdgeBlend(neighborTerrainKey, side, img));
  }

  public getOrganicRoadTexture(road: RoadType, mask: number): Texture {
    const m = mask & 0x0f;
    const roadKey = road === 'cobblestone' ? 'road_cobble' : 'road_dirt';
    const img = this.roadImages.get(roadKey) ?? null;

    if (!img) {
      const url = manifestResolveUrl(activeManifest.terrainTextures, roadKey, '/assets/terrain');
      if (url && !illustratedImagePending.has(url)) {
        void loadHtmlImage(url).then((loaded) => {
          if (!loaded) return;
          this.roadImages.set(roadKey, loaded);
          for (const k of Array.from(this.textureCache.keys())) {
            if (k.startsWith('org_road:')) {
              this.textureCache.get(k)?.destroy(true);
              this.textureCache.delete(k);
            }
          }
          this.notifyAssetsUpdated();
        });
      }
    }

    const key = `org_road:${road}:${m}:${img ? 1 : 0}`;
    return this.getOrCreateTexture(key, () => renderOrganicRoadTile(road, m, img));
  }

  public getGroundShadowTexture(): Texture {
    return this.getOrCreateTexture('ground_shadow_ellipse', renderGroundShadowSpriteCanvas);
  }

  // --- Transparent Illustrated Object & Full-Body Creature Sprite Resolvers ---

  /**
   * Exhaustively maps ALL 46 canonical MapObjectTypes (plus all 7 resource types,
   * all 5 factions, low/high dwellings, 5 creature banks, distinct artifact slots,
   * and biome mines) to the 104 transparent illustrated PNGs in `ILLUSTRATED_MAP_OBJECTS`.
   */
  public getMapObjectAssetKey(
    type: MapObjectType,
    data: AdventureObject['data'] = {},
    faction: FactionId = 'castle',
    terrain?: TerrainType,
  ): string {
    switch (type) {
      case 'town':
        if (isCustomFaction(faction)) {
          ensureCustomVisualsSubscribed();
          if (customMapObjectUrls.has(`town_${faction}`)) {
            return `town_${faction}`;
          }
          faction = getFactionMeta(faction).visualTemplate ?? 'castle';
        }
        switch (faction) {
          case 'necropolis':
            return 'town_necropolis';
          case 'rampart':
            return 'town_rampart';
          case 'tower':
            return 'town_tower';
          case 'inferno':
            return 'town_inferno';
          default:
            return 'town_castle';
        }
      case 'mine': {
        const res = data.resourceType;
        if (terrain === 'lava' && (res === 'sulfur' || res === 'ore' || !res)) {
          return 'mine_lava';
        }
        if (terrain === 'snow' && (res === 'ore' || res === 'gems' || !res)) {
          return 'mine_snow';
        }
        if (terrain === 'grass' && (res === 'gems' || !res)) {
          return 'mine_forest';
        }
        return `mine_${res ?? 'gold'}`;
      }
      case 'dwelling': {
        const cid = data.creatureId;
        const def = cid ? CREATURES[cid] : undefined;
        if (def) {
          const isHigh = def.tier >= 5;
          let effFaction = def.faction;
          if (isCustomFaction(effFaction)) {
            ensureCustomVisualsSubscribed();
            if (customMapObjectUrls.has(`dwelling_${effFaction}`)) {
              return `dwelling_${effFaction}`;
            }
            effFaction = resolveCoreTemplateFaction(effFaction);
          }
          if (effFaction === 'rampart') {
            return isHigh ? 'dwelling_rampart_high' : 'dwelling_rampart';
          }
          if (effFaction === 'tower') {
            return isHigh ? 'dwelling_tower_high' : 'dwelling_tower';
          }
          if (effFaction === 'inferno') {
            return isHigh ? 'dwelling_inferno_high' : 'dwelling_inferno';
          }
          if (effFaction === 'necropolis') {
            return 'dwelling_necropolis';
          }
          if (effFaction === 'castle') {
            return 'dwelling_castle';
          }
          return 'dwelling_neutral';
        }
        const idStr = cid ?? '';
        const isNecro =
          idStr.includes('skeleton') ||
          idStr.includes('zombie') ||
          idStr.includes('walking_dead') ||
          idStr.includes('wight') ||
          idStr.includes('wraith') ||
          idStr.includes('vampire') ||
          idStr.includes('lich') ||
          idStr.includes('knight') ||
          idStr.includes('bone_dragon') ||
          idStr.includes('ghost_dragon');
        return isNecro ? 'dwelling_necropolis' : 'dwelling_castle';
      }
      case 'neutral_stack':
        return 'dwelling_neutral';
      case 'resource_pile':
        return data.resourceType ? `resource_${data.resourceType}` : 'resource_pile';
      case 'treasure_chest':
        return 'treasure_chest';
      case 'sea_chest':
        return 'sea_chest';
      case 'artifact': {
        const art = data.artifactId ? ARTIFACTS[data.artifactId] : undefined;
        if (art) {
          if (art.id.startsWith('tome_') || art.id === 'spellbinders_hat') {
            return 'artifact_tome';
          }
          if (art.rarity === 'relic') {
            return 'artifact_relic';
          }
          if (art.slotType === 'weapon' || art.slotType === 'shield') {
            return 'artifact_weapon';
          }
          if (art.slotType === 'torso' || art.slotType === 'helm' || art.slotType === 'feet') {
            return 'artifact_armor';
          }
        }
        return 'artifact_pickup';
      }
      case 'shrine_1':
        return 'shrine_1';
      case 'shrine_2':
        return 'shrine_2';
      case 'shrine_3':
        return 'shrine_3';
      case 'magic_well':
        return 'magic_well';
      case 'temple':
        return 'temple';
      case 'fountain_of_youth':
        return 'fountain_of_youth';
      case 'witch_hut':
        return 'witch_hut';
      case 'learning_stone':
        return 'learning_stone';
      case 'garden_of_revelation':
        return 'garden_of_revelation';
      case 'signpost':
        return 'signpost';
      case 'windmill':
        return 'windmill';
      case 'water_wheel':
        return 'water_wheel';
      case 'obelisk':
        return 'obelisk';
      case 'marletto_tower':
        return 'marletto_tower';
      case 'star_axis':
        return 'star_axis';
      case 'observation_tower':
        return 'observation_tower';
      case 'dragon_utopia':
        return 'dragon_utopia';
      case 'creature_bank':
        switch (data.bankType) {
          case 'dragon_utopia':
            return 'dragon_utopia';
          case 'griffin_conservatory':
            return 'bank_griffin_conservatory';
          case 'crypt':
            return 'bank_crypt';
          case 'naga_bank':
            return 'bank_naga_bank';
          case 'dwarven_treasury':
            return 'bank_dwarven_treasury';
          default:
            return 'creature_bank';
        }
      case 'subterranean_gate':
        return 'subterranean_gate';
      case 'shipyard':
        return 'shipyard';
      case 'lighthouse':
        return 'lighthouse';
      case 'whirlpool':
        return 'whirlpool';
      case 'monolith_one_way_in':
      case 'monolith_one_way_out':
        return 'monolith_one_way';
      case 'monolith_two_way':
        return 'monolith_two_way';
      case 'keymaster_tent':
        return 'keymaster_tent';
      case 'border_guard':
        return 'border_guard';
      case 'garrison':
        return 'garrison';
      case 'arena':
        return 'arena';
      case 'mercenary_camp':
        return 'mercenary_camp';
      case 'tavern':
        return 'tavern';
      case 'stables':
        return 'stables';
      case 'trading_post':
        return 'trading_post';
      case 'boat':
        return 'boat';
      case 'buoy':
        return 'buoy';
      case 'campfire':
        return 'campfire';
      case 'flotsam':
        return 'flotsam';
      case 'grail_dig_site':
        return 'grail_dig';
    }
  }

  public getObstacleAssetKey(
    kind: MapObstacleKind,
    terrain: TerrainType,
    variationSeed = 0,
  ): string {
    const seed = Math.abs(variationSeed);
    if (kind === 'ruins') return 'prop_ruins_arch';
    if (kind === 'standing_stones') return 'prop_standing_stones';
    if (kind === 'boulder') return 'prop_boulder_mossy';
    if (kind === 'cavern_fungi') return 'prop_cavern_fungi';
    if (kind === 'stalagmite') return 'prop_cavern_stalagmite';
    if (kind === 'bone_cairn') return 'prop_bone_cairn';
    if (kind === 'waterfall_cliff') return 'prop_waterfall_cliff';
    if (kind === 'ice_arch') return 'prop_ice_arch';
    if (kind === 'snow_ruins') return 'prop_snow_ruins';
    if (kind === 'scenic_pond') return 'prop_scenic_pond';
    if (kind === 'fallen_log') return 'prop_fallen_log';
    if (kind === 'ancient_statue') return 'prop_ancient_statue';
    if (kind === 'ruined_wall') return 'prop_ruined_wall';
    if (kind === 'desert_mesa') return 'prop_desert_mesa';
    if (kind === 'ancient_oak') return terrain === 'dirt' || terrain === 'lava' ? 'tree_dead' : 'tree_elven';
    if (kind === 'crag_arch') return terrain === 'snow' ? 'prop_ice_arch' : 'prop_desert_mesa';
    if (kind === 'sunken_shrine') return 'prop_ruins_arch';
    if (kind === 'forest') {
      if (terrain === 'snow') return 'tree_snow_pine';
      if (terrain === 'lava') return 'tree_charred';
      if (terrain === 'dirt' || terrain === 'swamp') return 'tree_dead';
      if (terrain === 'grass') return seed % 2 === 0 ? 'tree_elven' : 'tree_pine';
      return 'tree_pine';
    }
    if (kind === 'crater') {
      if (terrain === 'lava') return 'lava_crater';
      if (terrain === 'snow') return 'snow_crystal';
      return 'grail_dig';
    }
    if (kind === 'reef') {
      return 'reef';
    }
    if (terrain === 'snow') {
      return seed % 4 === 0 ? 'snow_crystal' : 'mountain_snow';
    }
    if (terrain === 'lava') {
      return 'mountain_volcanic';
    }
    return terrain === 'subterranean' || terrain === 'dirt' || terrain === 'rock'
      ? 'mountain_obsidian'
      : 'mountain_alpine';
  }

  public getDecorAssetKey(kind: MapDecorKind): string {
    switch (kind) {
      case 'meadow_flora':
        return 'prop_flora_meadow';
      case 'swamp_reeds':
        return 'prop_flora_swamp';
      case 'snow_scrub':
        return 'prop_flora_snow';
      case 'lava_vent':
        return 'prop_flora_lava';
      case 'sand_scrub':
        return 'prop_flora_sand';
      case 'roadside_marker':
        return 'prop_roadside_shrine';
      case 'flowers_bed':
        return 'prop_flowers_bed';
      case 'hedge_shrub':
        return 'prop_hedge_shrub';
      case 'snow_drift':
        return 'prop_snow_drift';
      case 'crystal_outcrop':
        return 'prop_crystal_outcrop';
      case 'ancient_stones':
        return 'prop_ancient_stones';
      case 'dead_stump':
        return 'prop_dead_stump';
      case 'battle_relic':
        return 'prop_battle_relic';
      case 'pine_sapling':
        return 'prop_pine_sapling';
      case 'mushroom_ring':
        return 'prop_flora_swamp';
      case 'pebble_cairn':
        return 'prop_boulder_mossy';
      case 'fallen_leaves':
        return 'prop_flora_meadow';
      case 'cracked_earth':
        return 'prop_ancient_stones';
    }
  }

  // --- 100% Code-Generated Painterly Adventure Map Art (Zero PNG Fetches) ---

  private getAdventureTerrainAtlas(biomeKey: string): {
    canvas: HTMLCanvasElement;
    tex: Texture;
  } {
    let canvas = this.adventureTerrainCanvasCache.get(biomeKey);
    let tex = this.adventureTerrainTexCache.get(biomeKey);
    if (!canvas || !tex) {
      canvas = renderProceduralTerrainAtlas(biomeKey);
      tex = Texture.from(canvas);
      this.adventureTerrainCanvasCache.set(biomeKey, canvas);
      this.adventureTerrainTexCache.set(biomeKey, tex);
    }
    return { canvas, tex };
  }

  public getAdventureTerrainTexture(
    biomeKey: string,
    tileX: number,
    tileY: number,
  ): Texture {
    const { tex } = this.getAdventureTerrainAtlas(biomeKey);
    const div = 8;
    const subX = ((tileX % div) + div) % div;
    const subY = ((tileY % div) + div) % div;
    const cacheKey = `adv_terrain:${biomeKey}:${subX}:${subY}`;
    const cached = this.terrainSubTexCache.get(cacheKey);
    if (cached) return cached;

    const srcW = Math.max(8, tex.source.pixelWidth || tex.width || 512);
    const srcH = Math.max(8, tex.source.pixelHeight || tex.height || 512);
    const stepX = Math.floor(srcW / div);
    const stepY = Math.floor(srcH / div);
    const sub = new Texture({
      source: tex.source,
      frame: new Rectangle(subX * stepX, subY * stepY, stepX, stepY),
    });
    this.terrainSubTexCache.set(cacheKey, sub);
    return sub;
  }

  public getAdventureBiomeEdgeTexture(
    neighborBiomeKey: string,
    side: 'n' | 'e' | 's' | 'w' | 'ne' | 'se' | 'sw' | 'nw',
  ): Texture {
    const key = `adv_edge:${neighborBiomeKey}:${side}`;
    return this.getOrCreateTexture(key, () => {
      const { canvas } = this.getAdventureTerrainAtlas(neighborBiomeKey);
      return renderProceduralBiomeEdge(neighborBiomeKey, side, canvas);
    });
  }

  public getAdventureRoadTexture(
    road: RoadType,
    mask: number,
    biomeKey = 'grass',
  ): Texture {
    const m = mask & 0x0f;
    const key = `adv_road:${road}:${m}:${biomeKey}`;
    return this.getOrCreateTexture(key, () =>
      renderProceduralRoadTile(road, m, biomeKey),
    );
  }

  public getAdventureBridgeTexture(
    kind: MapBridgeKind,
    overLava = false,
  ): Texture {
    const key = `adv_bridge:${kind}:${overLava ? 1 : 0}`;
    return this.getOrCreateTexture(key, () =>
      renderProceduralBridge(kind, overLava),
    );
  }

  public getAdventureWaterShimmerTexture(frame: number): Texture {
    const f = Math.abs(Math.floor(frame)) % 6;
    return this.getOrCreateTexture(`adv_shimmer:${f}`, () =>
      renderProceduralWaterShimmer(f),
    );
  }

  public getAdventureShorelineTexture(landMask: number): Texture {
    const m = landMask & 0xff;
    return this.getOrCreateTexture(`adv_shore:${m}`, () =>
      renderProceduralShoreline(m),
    );
  }

  public getAdventureFogTexture(
    state: 'shroud' | 'explored',
    edgeMask = 0,
  ): Texture {
    const m = state === 'shroud' ? edgeMask & 0x0f : 0;
    return this.getOrCreateTexture(`adv_fog:${state}:${m}`, () =>
      renderProceduralFogTile(state, m),
    );
  }

  public getAdventureObstacleTexture(
    kind: MapObstacleKind,
    biomeKey: string,
    variant = 0,
    neighborMask = 0,
  ): Texture {
    const v = ((variant % 4) + 4) % 4;
    const isConnected = kind === 'mountain' || kind === 'cavern_wall';
    const mask = isConnected ? neighborMask & 0x0f : 0;
    const key = isConnected
      ? `adv_obs:${kind}:${biomeKey}:${v}:${mask}`
      : `adv_obs:${kind}:${biomeKey}:${v}`;
    return this.getOrCreateTexture(key, () =>
      renderProceduralObstacle(kind, biomeKey, v, mask),
    );
  }

  public getMountainFoothillBedTexture(
    biomeKey: string,
    neighborMask: number,
    variant = 0,
  ): Texture {
    const m = neighborMask & 0x0f;
    const v = variant & 1;
    const rockKey =
      biomeKey === 'lava' ? 'lava' : biomeKey === 'subterranean' ? 'subterranean' : 'rock';
    const biomeImg = this.ensureBlendImageLoaded(biomeKey);
    const rockImg = this.ensureBlendImageLoaded(rockKey);
    const texMask = (biomeImg ? 1 : 0) | (rockImg ? 2 : 0);
    return this.getOrCreateTexture(`mountain_bed:${biomeKey}:${m}:${v}:${texMask}`, () =>
      renderProceduralMountainBed(biomeKey, m, v, { biomeImg, rockImg }),
    );
  }

  public getForestFloorBedTexture(
    biomeKey: string,
    neighborMask: number,
    variant = 0,
  ): Texture {
    const m = neighborMask & 0x0f;
    const v = variant & 1;
    const biomeImg = this.ensureBlendImageLoaded(biomeKey);
    const dirtImg = this.ensureBlendImageLoaded('dirt');
    const texMask = (biomeImg ? 1 : 0) | (dirtImg ? 2 : 0);
    return this.getOrCreateTexture(`forest_bed:${biomeKey}:${m}:${v}:${texMask}`, () =>
      renderProceduralForestBed(biomeKey, m, v, { biomeImg, dirtImg }),
    );
  }

  public getSiteFoundationPadTexture(
    biomeKey: string,
    kind: SitePadKind,
    variant = 0,
  ): Texture {
    const v = variant & 1;
    const biomeImg = this.ensureBlendImageLoaded(biomeKey);
    const rockImg = this.ensureBlendImageLoaded('rock');
    const dirtImg = this.ensureBlendImageLoaded('dirt');
    const roadDirtImg = this.ensureRoadImageLoaded('road_dirt');
    const cobbleImg = this.ensureRoadImageLoaded('road_cobble');
    const texMask =
      (biomeImg ? 1 : 0) |
      (rockImg ? 2 : 0) |
      (dirtImg ? 4 : 0) |
      (roadDirtImg ? 8 : 0) |
      (cobbleImg ? 16 : 0);
    return this.getOrCreateTexture(`site_pad:${biomeKey}:${kind}:${v}:${texMask}`, () =>
      renderProceduralSitePad(biomeKey, kind, v, {
        biomeImg,
        rockImg,
        dirtImg,
        roadDirtImg,
        cobbleImg,
      }),
    );
  }

  public getTerrainSeamWrapTexture(
    biomeKey: string,
    kind: SeamWrapKind,
    variant = 0,
  ): Texture {
    const v = ((variant % 3) + 3) % 3;
    const biomeImg = this.ensureBlendImageLoaded(biomeKey);
    const rockImg = biomeKey === 'lava' ? this.ensureBlendImageLoaded('rock') : null;
    const texMask = (biomeImg ? 1 : 0) | (rockImg ? 2 : 0);
    return this.getOrCreateTexture(`seam_wrap:${biomeKey}:${kind}:${v}:${texMask}`, () =>
      renderTerrainSeamWrap(biomeKey, kind, v, { biomeImg, rockImg }),
    );
  }

  public getAdventureDecorTexture(
    kind: MapDecorKind,
    biomeKey: string,
    variant = 0,
  ): Texture {
    const v = ((variant % 3) + 3) % 3;
    return this.getOrCreateTexture(`adv_dec:${kind}:${biomeKey}:${v}`, () =>
      renderProceduralDecor(kind, biomeKey, v),
    );
  }

  public getAdventureTownTexture(
    faction: FactionId,
    tier: 0 | 1 | 2 | 3,
    hasGrail: boolean,
    biomeKey: string,
  ): Texture {
    ensureCustomVisualsSubscribed();
    if (isCustomFaction(faction)) {
      const customUrl = customMapObjectUrls.get(`town_${faction}`);
      if (customUrl) {
        const cacheKey = `custom:adv_town:${faction}`;
        const cached = getCachedCustomArtTexture(cacheKey);
        if (cached && cached !== Texture.EMPTY) return cached;
        void loadCustomArtTexture(cacheKey, customUrl, 256, 256).then((tex) => {
          if (tex && tex !== Texture.EMPTY) this.notifyAssetsUpdated();
        });
      }
      const tplKey = this.getMapObjectAssetKey('town', {}, resolveCoreTemplateFaction(faction));
      const tplRes = this.getIllustratedObjectTexture(tplKey, () =>
        this.getOrCreateTexture(
          `adv_town:${faction}:${tier}:${hasGrail ? 1 : 0}:${biomeKey}`,
          () => renderProceduralTown(faction, tier, hasGrail, biomeKey),
        ),
      );
      return tplRes.texture;
    }
    return this.getOrCreateTexture(
      `adv_town:${faction}:${tier}:${hasGrail ? 1 : 0}:${biomeKey}`,
      () => renderProceduralTown(faction, tier, hasGrail, biomeKey),
    );
  }

  public getAdventureObjectTexture(
    type: MapObjectType,
    data: AdventureObject['data'] = {},
    faction: FactionId = 'castle',
    biomeKey = 'grass',
    variant = 0,
  ): Texture {
    const v = ((variant % 2) + 2) % 2;
    const key = `adv_obj:${type}:${data.resourceType ?? ''}:${data.bankType ?? ''}:${data.keyColor ?? ''}:${data.creatureId ?? ''}:${faction}:${biomeKey}:${v}`;
    return this.getOrCreateTexture(key, () =>
      renderProceduralMapObject(type, data, faction, biomeKey, v),
    );
  }

  public getAdventureHeroTexture(
    faction: FactionId,
    heroClass: HeroClassId | undefined,
    playerColor: PlayerColor,
    inBoat: boolean,
    frame = 0,
  ): Texture {
    const f = inBoat ? 0 : Math.abs(Math.floor(frame)) % 4;
    return this.getOrCreateTexture(
      `adv_hero:${faction}:${heroClass ?? ''}:${playerColor}:${inBoat ? 1 : 0}:${f}`,
      () => renderProceduralHero(faction, heroClass, playerColor, inBoat, f),
    );
  }

  public getAdventureCreatureTexture(creatureId: string): Texture {
    ensureCustomVisualsSubscribed();
    if (creatureId.startsWith('custom_')) {
      const customUrl = customCreatureSpriteUrls.get(creatureId);
      if (customUrl) {
        const cacheKey = `custom:adv_cr:${creatureId}`;
        const cached = getCachedCustomArtTexture(cacheKey);
        if (cached && cached !== Texture.EMPTY) return cached;
        void loadCustomArtTexture(cacheKey, customUrl, 256, 256).then((tex) => {
          if (tex && tex !== Texture.EMPTY) this.notifyAssetsUpdated();
        });
      }
      const res = this.getIllustratedCreatureSpriteTexture(creatureId, 'right');
      if (res.isIllustrated) return res.texture;
    }
    return this.getOrCreateTexture(`adv_cr:${creatureId}`, () =>
      renderProceduralCreature(creatureId),
    );
  }

  public getBridgeAssetKey(kind: MapBridgeKind): string {
    switch (kind) {
      case 'stone_h':
        return 'prop_bridge_stone_h';
      case 'stone_v':
        return 'prop_bridge_stone_v';
      case 'wood_h':
        return 'prop_bridge_wood_h';
      case 'wood_v':
        return 'prop_bridge_wood_v';
    }
  }

  public getHeroAssetKey(
    faction: FactionId,
    inBoat: boolean,
    heroClass?: HeroClassId,
  ): string {
    if (inBoat) return 'hero_boat';
    if (heroClass) {
      switch (heroClass) {
        case 'ranger':
          return 'hero_ranger';
        case 'druid':
          return 'hero_druid';
        case 'alchemist':
          return 'hero_alchemist';
        case 'wizard':
          return 'hero_wizard';
        case 'demoniac':
          return 'hero_demoniac';
        case 'heretic':
          return 'hero_heretic';
        case 'cleric':
          return 'hero_cleric';
        case 'necromancer':
          return 'hero_necromancer';
        case 'death_knight':
          return 'hero_necropolis';
        case 'knight':
          return 'hero_castle';
      }
    }
    const eff = isCustomFaction(faction)
      ? getFactionMeta(faction).visualTemplate ?? 'castle'
      : faction;
    switch (eff) {
      case 'necropolis':
        return 'hero_necropolis';
      case 'rampart':
        return 'hero_ranger';
      case 'tower':
        return 'hero_wizard';
      case 'inferno':
        return 'hero_demoniac';
      default:
        return 'hero_castle';
    }
  }

  public getIllustratedObjectTexture(
    objectKey: string,
    fallback: () => Texture,
  ): { texture: Texture; isIllustrated: boolean } {
    ensureCustomVisualsSubscribed();
    const customObjUrl = customMapObjectUrls.get(objectKey);
    if (customObjUrl) {
      const ck = `custom:obj:${objectKey}`;
      const cached = getCachedCustomArtTexture(ck);
      if (cached) return { texture: cached, isIllustrated: true };
      void loadCustomArtTexture(ck, customObjUrl, 256, 256).then(() => {
        this.notifyAssetsUpdated();
      });
      return { texture: fallback(), isIllustrated: false };
    }
    const url = manifestResolveUrl(activeManifest.mapObjects, objectKey, '/assets/objects');
    if (url) {
      const cached = illustratedTextureCache.get(url);
      if (cached) return { texture: cached, isIllustrated: true };
      if (!illustratedTexturePending.has(url)) {
        void loadIllustratedTexture(url, fallback).then(() => {
          this.notifyAssetsUpdated();
        });
      }
    }
    return { texture: fallback(), isIllustrated: false };
  }

  /**
   * Returns a full-body transparent illustrated monster sprite (facing RIGHT)
   * from `/assets/sprites/creatures/<id>.png` or registered custom faction art,
   * falling back cleanly to the hand-inked procedural creature sprite until loaded.
   */
  public getIllustratedCreatureSpriteTexture(
    creatureId: CreatureId | string,
    fallbackFacing: 'right' | 'left' = 'right',
  ): { texture: Texture; isIllustrated: boolean } {
    ensureCustomVisualsSubscribed();
    const customUrl = customCreatureSpriteUrls.get(creatureId);
    if (customUrl) {
      const ck = `custom:csprite:${creatureId}`;
      const cached = getCachedCustomArtTexture(ck);
      if (cached) return { texture: cached, isIllustrated: true };
      void loadCustomArtTexture(ck, customUrl, 256, 256).then(() => {
        this.notifyAssetsUpdated();
      });
      return {
        texture: this.getCreatureTexture(creatureId, fallbackFacing),
        isIllustrated: false,
      };
    }
    const lookupId = creatureId.startsWith('custom_')
      ? resolveTemplateCreatureId(creatureId)
      : creatureId;
    const url = manifestResolveUrl(
      activeManifest.creatureSprites,
      lookupId,
      '/assets/sprites/creatures',
    );
    if (url) {
      const cached = illustratedTextureCache.get(url);
      if (cached) return { texture: cached, isIllustrated: true };
      if (!illustratedTexturePending.has(url)) {
        void loadIllustratedTexture(url, () =>
          this.getCreatureTexture(creatureId, 'right'),
        ).then(() => {
          this.notifyAssetsUpdated();
        });
      }
    }
    return {
      texture: this.getCreatureTexture(creatureId, fallbackFacing),
      isIllustrated: false,
    };
  }

  /**
   * Returns a dedicated HoMM III-style flanking battle hero sprite (facing RIGHT)
   * from `/assets/sprites/heroes/<faction>_<pose>.png` if present in the manifest.
   */
  public getHeroBattleSpriteTexture(
    faction: FactionId | string,
    pose: 'idle' | 'cast' = 'idle',
  ): { texture: Texture; isIllustrated: boolean } {
    const eff = isCustomFaction(faction)
      ? getFactionMeta(faction).visualTemplate ?? 'castle'
      : faction;
    const key = `${eff}_${pose}`;
    const fallbackKey = `${eff}_idle`;
    const col = activeManifest.heroBattleSprites;
    const url =
      (col && manifestResolveUrl(col, key, '/assets/sprites/heroes')) ||
      (col && manifestResolveUrl(col, fallbackKey, '/assets/sprites/heroes'));
    if (url) {
      const cached = illustratedTextureCache.get(url);
      if (cached) return { texture: cached, isIllustrated: true };
      if (!illustratedTexturePending.has(url)) {
        void loadIllustratedTexture(url, () =>
          this.getCreatureTexture('pikeman', 'right'),
        ).then(() => {
          this.notifyAssetsUpdated();
        });
      }
    }
    return {
      texture: Texture.EMPTY,
      isIllustrated: false,
    };
  }

  // --- Legacy & Fallback PixiJS Texture Getters ---

  public getTerrainTexture(
    terrain: TerrainType,
    variant = 0,
    isNecroCorrupted = false,
  ): Texture {
    const v = Math.abs(variant) % 4;
    const key = `terrain:${terrain}:${v}:${isNecroCorrupted ? 1 : 0}`;
    return this.getOrCreateTexture(key, () =>
      renderTerrainTile(terrain, v, isNecroCorrupted, 0),
    );
  }

  public getWaterFrameTexture(frame: number): Texture {
    const f = Math.abs(Math.floor(frame)) % 6;
    const key = `water_frame:${f}`;
    return this.getOrCreateTexture(key, () => renderTerrainTile('water', 0, false, f));
  }

  public getShorelineTexture(landMask: number): Texture {
    const m = landMask & 0xff;
    const key = `shore:${m}`;
    return this.getOrCreateTexture(key, () => renderShorelineTile(m));
  }

  public getRoadTexture(road: RoadType, mask: number): Texture {
    return this.getOrganicRoadTexture(road, mask);
  }

  public getObstacleTexture(
    kind: MapObstacleKind,
    variant = 0,
    terrain: TerrainType = 'grass',
  ): Texture {
    const v = Math.abs(variant) % 3;
    const key = `obs:${kind}:${v}:${terrain}`;
    return this.getOrCreateTexture(key, () => renderObstacle(kind, v, terrain));
  }

  public getCreatureTexture(
    creatureId: CreatureId | string,
    facing: 'right' | 'left' = 'right',
  ): Texture {
    const key = `creature:${creatureId}:${facing}`;
    return this.getOrCreateTexture(key, () => renderCreatureSpriteCanvas(creatureId, facing));
  }

  public getHeroMapSpriteTexture(
    faction: FactionId,
    color: PlayerColor,
    inBoat: boolean,
    facing: 'right' | 'left' = 'right',
    animFrame = 0,
  ): Texture {
    const f = Math.abs(Math.floor(animFrame)) % 4;
    const key = `hero_map:${faction}:${color}:${inBoat ? 1 : 0}:${facing}:${f}`;
    return this.getOrCreateTexture(key, () =>
      renderHeroMapCanvas(faction, color, inBoat, facing, f),
    );
  }

  public getMapObjectTexture(
    type: MapObjectType,
    options?: {
      data?: AdventureObject['data'];
      faction?: FactionId;
      ownerColor?: PlayerColor;
    },
  ): Texture {
    const data = options?.data ?? {};
    const faction = options?.faction ?? 'castle';
    const ownerColor = options?.ownerColor;
    const subKey =
      data.resourceType ??
      data.creatureId ??
      data.keyColor ??
      (type === 'town' ? faction : '');
    const key = `obj:${type}:${subKey}:${ownerColor ?? 'none'}`;
    return this.getOrCreateTexture(key, () =>
      renderMapObjectCanvas(type, data, faction, ownerColor),
    );
  }

  public getFlagTexture(color: PlayerColor, wavePhase = 0): Texture {
    const step = Math.abs(Math.floor(wavePhase)) % 4;
    const key = `flag:${color}:${step}`;
    return this.getOrCreateTexture(key, () => {
      const { canvas, ctx } = createHiDpiCanvas(28, 32, 2);
      drawWavingPennant(ctx, 4, 29, color, 1, (step / 4) * Math.PI * 2);
      return canvas;
    });
  }

  public getHorseshoeTexture(
    kind: 'green' | 'red' | 'target_green' | 'target_red',
  ): Texture {
    const key = `horseshoe:${kind}`;
    return this.getOrCreateTexture(key, () => renderHorseshoeCanvas(kind));
  }

  public getCombatTargetTexture(isGreen: boolean): Texture {
    const key = `combat_target:${isGreen ? 'green' : 'red'}`;
    return this.getOrCreateTexture(key, () => renderCombatTargetCanvas(isGreen));
  }

  public getSoftGlowTexture(colorHex = '#ffffff'): Texture {
    const key = `glow:${colorHex}`;
    return this.getOrCreateTexture(key, () => renderSoftGlowCanvas(colorHex));
  }

  public getFogTileTexture(state: 'shroud' | 'explored', edgeMask = 0): Texture {
    const m = state === 'shroud' ? edgeMask & 0x0f : 0;
    const key = `fog:${state}:${m}`;
    return this.getOrCreateTexture(key, () => renderFogTileCanvas(state, m));
  }

  // --- Manifest-Backed Illustrated Icon & Portrait URLs (ZERO 404s!) ---

  public getCreaturePortraitUrl(creatureId: CreatureId | string): string {
    ensureCustomVisualsSubscribed();
    const customUrl = customCreaturePortraitUrls.get(creatureId);
    if (customUrl) return customUrl;
    const lookupId = creatureId.startsWith('custom_')
      ? resolveTemplateCreatureId(creatureId)
      : creatureId;
    const url = manifestResolveUrl(
      activeManifest.creaturePortraits,
      lookupId,
      '/assets/creatures',
    );
    return url ?? this.getFallbackCreaturePortraitUrl(creatureId);
  }

  public getCreatureSpriteUrl(creatureId: CreatureId | string): string | null {
    ensureCustomVisualsSubscribed();
    const customUrl = customCreatureSpriteUrls.get(creatureId);
    if (customUrl) return customUrl;
    const lookupId = creatureId.startsWith('custom_')
      ? resolveTemplateCreatureId(creatureId)
      : creatureId;
    return manifestResolveUrl(
      activeManifest.creatureSprites,
      lookupId,
      '/assets/sprites/creatures',
    );
  }

  public getFallbackCreaturePortraitUrl(creatureId: CreatureId | string): string {
    return this.getOrCreateDataUrl(`url:creature:${creatureId}`, () =>
      renderCreaturePortraitCanvas(creatureId),
    );
  }

  public getHeroPortraitUrl(
    heroTemplateId: string,
    faction?: FactionId,
    palette?: [string, string, string],
  ): string {
    ensureCustomVisualsSubscribed();
    const normalized = heroTemplateId.toLowerCase();
    const customUrl = customHeroPortraitUrls.get(normalized);
    if (customUrl) return customUrl;
    if (normalized.startsWith('custom_')) {
      const tplFaction = resolveCoreTemplateFaction(faction);
      const pool = TEMPLATE_HERO_PORTRAITS[tplFaction];
      const tplHeroId = pool[hashIdIndex(normalized, pool.length)];
      const tplUrl = manifestResolveUrl(
        activeManifest.heroPortraits,
        tplHeroId,
        '/assets/portraits',
      );
      if (tplUrl) return tplUrl;
      return this.getFallbackHeroPortraitUrl(heroTemplateId, faction, palette);
    }
    const url = manifestResolveUrl(
      activeManifest.heroPortraits,
      normalized,
      '/assets/portraits',
    );
    return url ?? this.getFallbackHeroPortraitUrl(heroTemplateId, faction, palette);
  }

  public getFallbackHeroPortraitUrl(
    heroTemplateId: string,
    faction?: FactionId,
    palette?: [string, string, string],
  ): string {
    const palKey = palette ? palette.join(',') : '';
    return this.getOrCreateDataUrl(
      `url:hero:${heroTemplateId}:${faction ?? 'auto'}:${palKey}`,
      () => renderHeroPortraitCanvas(heroTemplateId, faction, palette),
    );
  }

  public getArtifactIconUrl(
    artifactId: ArtifactId,
    slotType: ArtifactSlotType = 'misc',
    rarity: ArtifactRarity = 'minor',
  ): string {
    ensureCustomVisualsSubscribed();
    const customUrl = customArtifactIconUrls.get(artifactId);
    if (customUrl) return customUrl;
    const lookupId = artifactId.startsWith('custom_')
      ? TEMPLATE_ARTIFACT_ICON_BY_SLOT[slotType] ?? 'clover_of_fortune'
      : artifactId;
    const url = manifestResolveUrl(
      activeManifest.artifactIcons,
      lookupId,
      '/assets/icons/artifacts',
    );
    if (url) return url;
    return this.getOrCreateDataUrl(
      `url:artifact:${artifactId}:${slotType}:${rarity}`,
      () => renderArtifactIconCanvas(artifactId, slotType, rarity),
    );
  }

  public getSpellIconUrl(spellId: SpellId, school?: SpellSchool): string {
    ensureCustomVisualsSubscribed();
    const customUrl = customSpellIconUrls.get(spellId);
    if (customUrl) return customUrl;
    const lookupId = spellId.startsWith('custom_')
      ? TEMPLATE_SPELL_ICON_BY_SCHOOL[school ?? 'air'] ?? 'magic_arrow'
      : spellId;
    const url = manifestResolveUrl(
      activeManifest.spellIcons,
      lookupId,
      '/assets/icons/spells',
    );
    if (url) return url;
    return this.getOrCreateDataUrl(`url:spell:${spellId}:${school ?? 'auto'}`, () =>
      renderSpellIconCanvas(spellId, school),
    );
  }

  public getResourceIconUrl(resource: ResourceType): string {
    const url = manifestResolveUrl(
      activeManifest.resourceIcons,
      resource,
      '/assets/icons/resources',
    );
    if (url) return url;
    return this.getOrCreateDataUrl(`url:resource:${resource}`, () => {
      const { canvas, ctx } = createHiDpiCanvas(44, 44, 2);
      drawResourceIconShape(ctx, resource, 22, 22, 1.15);
      return canvas;
    });
  }

  public getBuildingIconUrl(buildingId: BuildingId, faction: FactionId = 'castle'): string {
    ensureCustomVisualsSubscribed();
    const customUrl = customBuildingIconUrls.get(`${faction}:${buildingId}`);
    if (customUrl) return customUrl;
    const lookupFaction = resolveCoreTemplateFaction(faction);
    if (buildingId.startsWith('custom_bldg_')) {
      const tierMatch = /dwelling_([1-7])/.exec(buildingId);
      const tplKey = tierMatch
        ? `${lookupFaction}_dwelling_${tierMatch[1]}`
        : buildingId.includes('grail')
          ? `${lookupFaction}_grail`
          : `${lookupFaction}_dwelling_1`;
      const tplUrl = manifestResolveUrl(
        activeManifest.buildingIcons,
        tplKey,
        '/assets/icons/buildings',
      );
      if (tplUrl) return tplUrl;
    } else {
      const factionUrl = manifestResolveUrl(
        activeManifest.buildingIcons,
        `${lookupFaction}_${buildingId}`,
        '/assets/icons/buildings',
      );
      if (factionUrl) return factionUrl;
      const commonUrl = manifestResolveUrl(
        activeManifest.buildingIcons,
        buildingId,
        '/assets/icons/buildings',
      );
      if (commonUrl) return commonUrl;
    }
    return this.getOrCreateDataUrl(`url:building:${lookupFaction}:${buildingId}`, () =>
      renderBuildingIconCanvas(buildingId, lookupFaction),
    );
  }

  public getTownPanoramaUrl(faction: FactionId): string | null {
    ensureCustomVisualsSubscribed();
    if (isCustomFaction(faction)) {
      const customUrl = customTownPanoramaUrls.get(faction);
      if (customUrl) return customUrl;
      const tpl = getFactionMeta(faction).visualTemplate ?? 'castle';
      return this.getTownPanoramaUrl(tpl);
    }
    const col = activeManifest.townPanoramas;
    if (col) {
      return (
        manifestResolveUrl(col, `town_${faction}_panorama`, '/assets/towns') ??
        manifestResolveUrl(col, `${faction}_panorama`, '/assets/towns')
      );
    }
    return resolveAssetUrl(
      faction === 'castle' || faction === 'necropolis'
        ? `/assets/towns/${faction}_panorama.png`
        : `/assets/towns/town_${faction}_panorama.png`,
    );
  }

  public getCombatArenaUrl(arenaKey: string): string | null {
    ensureCustomVisualsSubscribed();
    const customUrl = customCombatArenaUrls.get(arenaKey);
    if (customUrl) return customUrl;
    let lookupKey = arenaKey;
    if (arenaKey.startsWith('arena_siege_')) {
      const suffix = arenaKey.slice('arena_siege_'.length) as FactionId;
      if (isCustomFaction(suffix)) {
        lookupKey = TEMPLATE_SIEGE_ARENA_BY_FACTION[resolveCoreTemplateFaction(suffix)];
      }
    }
    const col = activeManifest.combatArenas;
    if (col) {
      return manifestResolveUrl(col, lookupKey, '/assets/arenas');
    }
    return resolveAssetUrl(`/assets/arenas/${lookupKey}.png`);
  }

  public getSecondarySkillIconUrl(
    skillId: SecondarySkillId,
    level: SkillLevel = 'basic',
  ): string {
    const url = manifestResolveUrl(
      activeManifest.skillIcons,
      skillId,
      '/assets/icons/skills',
    );
    if (url) return url;
    return this.getOrCreateDataUrl(`url:skill:${skillId}:${level}`, () =>
      renderSecondarySkillCanvas(skillId, level),
    );
  }

  public destroy(): void {
    for (const tex of this.textureCache.values()) {
      tex.destroy(true);
    }
    for (const tex of this.adventureTerrainTexCache.values()) {
      tex.destroy(true);
    }
    this.adventureTerrainTexCache.clear();
    this.adventureTerrainCanvasCache.clear();
    this.textureCache.clear();
    this.terrainSubTexCache.clear();
    this.urlCache.clear();
    this.assetListeners.clear();
  }
}

export const spriteFactory = new SpriteFactory();

// Standalone functional exports for convenient React HUD usage
export function getCreaturePortraitUrl(creatureId: CreatureId | string): string {
  return spriteFactory.getCreaturePortraitUrl(creatureId);
}

export function getCreatureSpriteUrl(creatureId: CreatureId | string): string | null {
  return spriteFactory.getCreatureSpriteUrl(creatureId);
}

export function getFallbackCreaturePortraitUrl(creatureId: CreatureId | string): string {
  return spriteFactory.getFallbackCreaturePortraitUrl(creatureId);
}

export function getHeroPortraitUrl(
  heroTemplateId: string,
  faction?: FactionId,
  palette?: [string, string, string],
): string {
  return spriteFactory.getHeroPortraitUrl(heroTemplateId, faction, palette);
}

export function getFallbackHeroPortraitUrl(
  heroTemplateId: string,
  faction?: FactionId,
  palette?: [string, string, string],
): string {
  return spriteFactory.getFallbackHeroPortraitUrl(heroTemplateId, faction, palette);
}

/**
 * Unified procedural Data-URL fallback helper for React `<img onError>` handlers.
 */
export function getFallbackPortraitUrl(
  kind: 'hero' | 'creature',
  id: string,
  faction?: FactionId,
  palette?: [string, string, string],
): string {
  return kind === 'hero'
    ? spriteFactory.getFallbackHeroPortraitUrl(id, faction, palette)
    : spriteFactory.getFallbackCreaturePortraitUrl(id);
}

export function getArtifactIconUrl(
  artifactId: ArtifactId,
  slotType?: ArtifactSlotType,
  rarity?: ArtifactRarity,
): string {
  return spriteFactory.getArtifactIconUrl(artifactId, slotType, rarity);
}

export function getSpellIconUrl(spellId: SpellId, school?: SpellSchool): string {
  return spriteFactory.getSpellIconUrl(spellId, school);
}

export function getResourceIconUrl(resource: ResourceType): string {
  return spriteFactory.getResourceIconUrl(resource);
}

export function getBuildingIconUrl(buildingId: BuildingId, faction?: FactionId): string {
  return spriteFactory.getBuildingIconUrl(buildingId, faction);
}

export function getSecondarySkillIconUrl(
  skillId: SecondarySkillId,
  level?: SkillLevel,
): string {
  return spriteFactory.getSecondarySkillIconUrl(skillId, level);
}
