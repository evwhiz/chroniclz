// =============================================================================
// Custom Faction Builder — SVG Sanitizer & Procedural Dark-Fantasy Art Engine
// =============================================================================
// 100% Node-safe (no DOM, React, or PixiJS imports).
// Generates crisp layered dark-fantasy SVG markup for crests, town panoramas,
// isometric town map icons, combat arenas, creature sprites/portraits, hero
// portraits, and spell/building/artifact icons. Also sanitizes AI-authored SVG.

import type {
  ArtifactDefinition,
  BuildingDefinition,
  CreatureDefinition,
  CustomArtAsset,
  CustomFactionAssets,
  CustomFactionBundle,
  FactionMeta,
  HeroTemplate,
  ProceduralArtLayer,
  ProceduralArtRecipe,
  SpellDefinition,
  TerrainType,
} from '../core';

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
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

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHex(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  return fallback;
}

function shadeHex(hex: string, pct: number): string {
  const clean = safeHex(hex, '#d4af37').slice(1);
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const n = parseInt(full, 16);
  const r = Math.min(255, Math.max(0, ((n >> 16) & 0xff) + Math.round(2.55 * pct)));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xff) + Math.round(2.55 * pct)));
  const b = Math.min(255, Math.max(0, (n & 0xff) + Math.round(2.55 * pct)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function mixHex(a: string, b: string, t: number): string {
  const ca = shadeHex(a, 0).slice(1);
  const cb = shadeHex(b, 0).slice(1);
  const na = parseInt(ca, 16);
  const nb = parseInt(cb, 16);
  const ar = (na >> 16) & 0xff;
  const ag = (na >> 8) & 0xff;
  const ab = na & 0xff;
  const br = (nb >> 16) & 0xff;
  const bg = (nb >> 8) & 0xff;
  const bb = nb & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

const TERRAIN_PALETTE: Record<TerrainType, { skyTop: string; skyBot: string; groundTop: string; groundBot: string; ridge: string }> = {
  grass: { skyTop: '#0e2845', skyBot: '#467a99', groundTop: '#3e6e36', groundBot: '#1d361a', ridge: '#2a4a38' },
  dirt: { skyTop: '#161124', skyBot: '#42364a', groundTop: '#5b4432', groundBot: '#291c14', ridge: '#312333' },
  sand: { skyTop: '#243a5e', skyBot: '#c99352', groundTop: '#c29044', groundBot: '#6b471e', ridge: '#7a5228' },
  snow: { skyTop: '#12243e', skyBot: '#6893b8', groundTop: '#c8dcef', groundBot: '#6b8aa6', ridge: '#405a78' },
  swamp: { skyTop: '#102424', skyBot: '#3f6356', groundTop: '#3a5233', groundBot: '#1b2919', ridge: '#23382e' },
  rough: { skyTop: '#232032', skyBot: '#7a6352', groundTop: '#7a6449', groundBot: '#3d3020', ridge: '#4c3b2e' },
  lava: { skyTop: '#1a0a0c', skyBot: '#692216', groundTop: '#4a2018', groundBot: '#1e0b09', ridge: '#381512' },
  subterranean: { skyTop: '#0c081a', skyBot: '#2f2052', groundTop: '#3d3154', groundBot: '#171124', ridge: '#241a38' },
  water: { skyTop: '#0a1f36', skyBot: '#236b8c', groundTop: '#1a5f7a', groundBot: '#0a2536', ridge: '#123e57' },
  rock: { skyTop: '#111622', skyBot: '#3a4659', groundTop: '#475569', groundBot: '#1e293b', ridge: '#2b3545' },
};

const SCHOOL_COLORS: Record<string, { primary: string; glow: string }> = {
  air: { primary: '#7dd3fc', glow: '#38bdf8' },
  earth: { primary: '#a3e635', glow: '#4ade80' },
  fire: { primary: '#fb923c', glow: '#ef4444' },
  water: { primary: '#38bdf8', glow: '#0284c7' },
};

const RARITY_COLORS: Record<string, string> = {
  treasure: '#d6d3d1',
  minor: '#4ade80',
  major: '#38bdf8',
  relic: '#facc15',
};

// -----------------------------------------------------------------------------
// SVG Sanitizer (strict XSS defense for AI-authored & user-edited SVGs)
// -----------------------------------------------------------------------------

const DANGEROUS_TAG_RE =
  /<\s*(script|foreignobject|iframe|object|embed|applet|link|meta|style|audio|video|canvas)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>|<\s*(script|foreignobject|iframe|object|embed|applet|link|meta|style|audio|video|canvas)[^>]*\/?\s*>/gi;

const SHAPE_TAG_RE = /<\s*(path|circle|ellipse|rect|polygon|polyline|line|text)\b/i;

export function sanitizeSvgMarkup(
  raw: string,
  width: number,
  height: number,
): string | null {
  if (typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  // Strip code fences if accidentally pasted
  cleaned = cleaned.replace(/^```(?:svg|xml|html)?\s*/i, '').replace(/\s*```$/i, '').trim();

  const startIdx = cleaned.search(/<\s*svg\b/i);
  const endIdx = cleaned.search(/<\/\s*svg\s*>/i);
  if (startIdx < 0 || endIdx < 0) return null;

  const endClose = cleaned.indexOf('>', endIdx);
  if (endClose < 0) return null;
  cleaned = cleaned.slice(startIdx, endClose + 1);

  // Remove dangerous elements & XML comments / DOCTYPE / entity declarations
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, '');
  cleaned = cleaned.replace(/<!DOCTYPE[^>]*>/gi, '');
  cleaned = cleaned.replace(/<!ENTITY[^>]*>/gi, '');
  cleaned = cleaned.replace(DANGEROUS_TAG_RE, '');

  // Strip event handlers (on*="...", on*='...', on*=unquoted)
  cleaned = cleaned.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Strip javascript:/vbscript:/data:text/html and external http(s) href/xlink:href/src
  cleaned = cleaned.replace(
    /\s+(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (_m, dq: string | undefined, sq: string | undefined) => {
      const val = (dq ?? sq ?? '').trim();
      if (val.startsWith('#')) return ` href="${escapeXml(val)}"`;
      return '';
    },
  );
  cleaned = cleaned.replace(/\s+src\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
  cleaned = cleaned.replace(/url\s*\(\s*['"]?\s*(?:https?:|javascript:|data:)[^)]*\)/gi, 'none');
  cleaned = cleaned.replace(/(?:javascript|vbscript)\s*:/gi, '');

  // Verify at least one safe vector primitive remains
  if (!SHAPE_TAG_RE.test(cleaned)) return null;

  // Normalize root <svg> attributes (xmlns, width, height, viewBox)
  const openTagEnd = cleaned.indexOf('>');
  if (openTagEnd < 0) return null;
  let openTag = cleaned.slice(0, openTagEnd + 1);
  const rest = cleaned.slice(openTagEnd + 1);

  if (!/\bxmlns\s*=/i.test(openTag)) {
    openTag = openTag.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/\bviewBox\s*=/i.test(openTag)) {
    openTag = openTag.replace('<svg', `<svg viewBox="0 0 ${width} ${height}"`);
  }
  if (/\bwidth\s*=/i.test(openTag)) {
    openTag = openTag.replace(/\bwidth\s*=\s*(?:"[^"]*"|'[^']*')/i, `width="${width}"`);
  } else {
    openTag = openTag.replace('<svg', `<svg width="${width}"`);
  }
  if (/\bheight\s*=/i.test(openTag)) {
    openTag = openTag.replace(/\bheight\s*=\s*(?:"[^"]*"|'[^']*')/i, `height="${height}"`);
  } else {
    openTag = openTag.replace('<svg', `<svg height="${height}"`);
  }

  return `${openTag}${rest}`;
}

export function isValidImageDataUrl(dataUrl: string | undefined): dataUrl is string {
  if (!dataUrl || typeof dataUrl !== 'string') return false;
  return /^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);/i.test(dataUrl.trim());
}

// -----------------------------------------------------------------------------
// Declarative ProceduralArtRecipe -> SVG Renderer
// -----------------------------------------------------------------------------

function renderLayer(layer: ProceduralArtLayer, idx: number, defs: string[]): string {
  const op = layer.opacity !== undefined ? ` opacity="${Math.max(0, Math.min(1, layer.opacity)).toFixed(2)}"` : '';
  switch (layer.kind) {
    case 'gradient_rect': {
      const id = `gr_${idx}`;
      const coords = layer.vertical === false ? 'x1="0" y1="0" x2="1" y2="0"' : 'x1="0" y1="0" x2="0" y2="1"';
      defs.push(
        `<linearGradient id="${id}" ${coords}><stop offset="0%" stop-color="${safeHex(layer.colorStart, '#1e293b')}"/><stop offset="100%" stop-color="${safeHex(layer.colorEnd, '#0f172a')}"/></linearGradient>`,
      );
      const rx = layer.rx ? ` rx="${layer.rx}"` : '';
      return `<rect x="${layer.x}" y="${layer.y}" width="${layer.w}" height="${layer.h}"${rx} fill="url(#${id})"${op}/>`;
    }
    case 'radial_glow': {
      const id = `rg_${idx}`;
      const col = safeHex(layer.color, '#d4af37');
      defs.push(
        `<radialGradient id="${id}" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="${col}" stop-opacity="${Math.max(0, Math.min(1, layer.opacity ?? 0.65)).toFixed(2)}"/><stop offset="100%" stop-color="${col}" stop-opacity="0"/></radialGradient>`,
      );
      return `<circle cx="${layer.cx}" cy="${layer.cy}" r="${layer.r}" fill="url(#${id})"/>`;
    }
    case 'polygon': {
      const pts = layer.points.map(([x, y]) => `${x},${y}`).join(' ');
      const stroke = layer.stroke ? ` stroke="${safeHex(layer.stroke, '#0b0f1a')}" stroke-width="${layer.strokeWidth ?? 2}"` : '';
      return `<polygon points="${pts}" fill="${safeHex(layer.fill, '#475569')}"${stroke}${op}/>`;
    }
    case 'ellipse': {
      const stroke = layer.stroke ? ` stroke="${safeHex(layer.stroke, '#0b0f1a')}" stroke-width="${layer.strokeWidth ?? 2}"` : '';
      const tf = layer.rotation ? ` transform="rotate(${layer.rotation} ${layer.cx} ${layer.cy})"` : '';
      return `<ellipse cx="${layer.cx}" cy="${layer.cy}" rx="${layer.rx}" ry="${layer.ry}" fill="${safeHex(layer.fill, '#475569')}"${stroke}${tf}${op}/>`;
    }
    case 'path': {
      const fill = layer.fill ? safeHex(layer.fill, '#475569') : 'none';
      const stroke = layer.stroke ? ` stroke="${safeHex(layer.stroke, '#0b0f1a')}" stroke-width="${layer.strokeWidth ?? 2}" stroke-linecap="round" stroke-linejoin="round"` : '';
      return `<path d="${escapeXml(layer.d)}" fill="${fill}"${stroke}${op}/>`;
    }
    case 'circle': {
      const stroke = layer.stroke ? ` stroke="${safeHex(layer.stroke, '#0b0f1a')}" stroke-width="${layer.strokeWidth ?? 2}"` : '';
      return `<circle cx="${layer.cx}" cy="${layer.cy}" r="${layer.r}" fill="${safeHex(layer.fill, '#d4af37')}"${stroke}${op}/>`;
    }
    case 'ring': {
      return `<circle cx="${layer.cx}" cy="${layer.cy}" r="${layer.r}" fill="none" stroke="${safeHex(layer.stroke, '#d4af37')}" stroke-width="${layer.strokeWidth}"${op}/>`;
    }
    case 'sparkles': {
      const rng = makeRng(idx * 7919 + layer.count * 31 + Math.round(layer.cx + layer.cy));
      const col = safeHex(layer.color, '#fef08a');
      const sz = layer.size ?? 4;
      const nodes: string[] = [];
      for (let i = 0; i < Math.min(32, Math.max(1, layer.count)); i++) {
        const ang = rng() * Math.PI * 2;
        const dist = rng() * layer.spread;
        const x = (layer.cx + Math.cos(ang) * dist).toFixed(1);
        const y = (layer.cy + Math.sin(ang) * dist).toFixed(1);
        const r = (sz * (0.45 + rng() * 0.85)).toFixed(1);
        nodes.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${col}"${op}/>`);
      }
      return nodes.join('');
    }
  }
}

export function renderRecipeToSvg(
  recipe: ProceduralArtRecipe,
  width: number,
  height: number,
): string {
  const defs: string[] = [];
  const body = recipe.layers.map((l, i) => renderLayer(l, i, defs)).join('');
  const bg = recipe.background
    ? `<rect width="${width}" height="${height}" fill="${safeHex(recipe.background, '#0b1020')}"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${defs.join('')}</defs>${bg}${body}</svg>`;
}

// -----------------------------------------------------------------------------
// Bespoke Dark-Fantasy SVG Generators
// -----------------------------------------------------------------------------

export function generateFactionCrestSvg(meta: FactionMeta): string {
  const accent = safeHex(meta.accentHex, '#d4af37');
  const sec = safeHex(meta.secondaryHex, '#2563eb');
  const accentHi = shadeHex(accent, 28);
  const accentDk = shadeHex(accent, -35);
  const secDk = shadeHex(sec, -40);
  const isEvil = meta.alignment === 'Evil';
  const seed = hashStr(meta.id + meta.name);
  const emblemIdx = seed % 4;

  const emblem =
    emblemIdx === 0
      ? `<path d="M128 56 L148 106 L196 112 L156 142 L168 192 L128 164 L88 192 L100 142 L60 112 L108 106 Z" fill="url(#crestGold)" stroke="#120d08" stroke-width="4"/>`
      : emblemIdx === 1
        ? `<path d="M128 52 C164 82 178 122 162 172 L128 200 L94 172 C78 122 92 82 128 52 Z" fill="url(#crestGold)" stroke="#120d08" stroke-width="4"/><circle cx="128" cy="122" r="22" fill="${secDk}" stroke="${accentHi}" stroke-width="4"/><circle cx="128" cy="122" r="10" fill="${accentHi}"/>`
        : emblemIdx === 2
          ? `<path d="M128 50 L152 96 L128 198 L104 96 Z" fill="url(#crestGold)" stroke="#120d08" stroke-width="4"/><path d="M74 114 L128 96 L182 114 L128 134 Z" fill="${accentHi}" stroke="#120d08" stroke-width="3.5"/><circle cx="128" cy="112" r="12" fill="${sec}"/>`
          : `<path d="M74 156 Q88 76 128 60 Q168 76 182 156 L156 142 Q144 96 128 90 Q112 96 100 142 Z" fill="url(#crestGold)" stroke="#120d08" stroke-width="4"/><path d="M128 96 L146 148 L128 186 L110 148 Z" fill="${accentHi}" stroke="#120d08" stroke-width="3"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="crestGold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${accentHi}"/>
      <stop offset="52%" stop-color="${accent}"/>
      <stop offset="100%" stop-color="${accentDk}"/>
    </linearGradient>
    <radialGradient id="crestBg" cx="50%" cy="40%" r="65%">
      <stop offset="0%" stop-color="${shadeHex(sec, 18)}"/>
      <stop offset="100%" stop-color="${secDk}"/>
    </radialGradient>
    <radialGradient id="crestGlow" cx="50%" cy="48%" r="48%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <circle cx="128" cy="128" r="118" fill="url(#crestGlow)"/>
  <path d="M128 18 L212 44 V128 C212 186 174 222 128 240 C82 222 44 186 44 128 V44 Z" fill="url(#crestBg)" stroke="url(#crestGold)" stroke-width="10"/>
  <path d="M128 32 L198 54 V126 C198 175 166 207 128 223 C90 207 58 175 58 126 V54 Z" fill="none" stroke="${accentHi}" stroke-opacity="0.55" stroke-width="2.5"/>
  ${isEvil ? `<path d="M52 44 L28 26 L44 68 Z M204 44 L228 26 L212 68 Z" fill="url(#crestGold)" stroke="#120d08" stroke-width="3"/>` : `<path d="M84 36 L104 16 L128 28 L152 16 L172 36" fill="none" stroke="${accentHi}" stroke-width="5" stroke-linecap="round"/>`}
  ${emblem}
  <circle cx="128" cy="24" r="6" fill="${accentHi}"/>
  <circle cx="52" cy="52" r="4" fill="${accentHi}"/>
  <circle cx="204" cy="52" r="4" fill="${accentHi}"/>
</svg>`;
}

export function generateTownPanoramaSvg(
  meta: FactionMeta,
  _buildings?: BuildingDefinition[],
): string {
  const accent = safeHex(meta.accentHex, '#d4af37');
  const sec = safeHex(meta.secondaryHex, '#2563eb');
  const pal = TERRAIN_PALETTE[meta.nativeTerrain] ?? TERRAIN_PALETTE.grass;
  const rng = makeRng(hashStr(`${meta.id}:panorama`));
  const stoneLight = mixHex('#94a3b8', accent, 0.16);
  const stoneMid = mixHex('#475569', sec, 0.22);
  const stoneDark = mixHex('#1e293b', sec, 0.35);

  const stars: string[] = [];
  for (let i = 0; i < 42; i++) {
    const sx = (rng() * 1536).toFixed(0);
    const sy = (rng() * 290).toFixed(0);
    const sr = (0.8 + rng() * 1.8).toFixed(1);
    const so = (0.25 + rng() * 0.65).toFixed(2);
    stars.push(`<circle cx="${sx}" cy="${sy}" r="${sr}" fill="#fff7dc" opacity="${so}"/>`);
  }

  // Build dramatic central citadel + side districts matching TownCanvas building layout
  const windowGlows: string[] = [];
  const winCoords = [
    [768, 250], [740, 290], [796, 290], [768, 345],
    [590, 390], [562, 412], [618, 412],
    [945, 385], [975, 410], [918, 410],
    [400, 480], [1135, 485], [470, 520], [1065, 520],
    [680, 515], [855, 515], [768, 495], [275, 560], [1255, 555],
  ];
  for (const [wx, wy] of winCoords) {
    windowGlows.push(
      `<circle cx="${wx}" cy="${wy}" r="18" fill="${accent}" opacity="0.22"/><rect x="${wx - 5}" y="${wy - 9}" width="10" height="18" rx="4" fill="${shadeHex(accent, 35)}"/>`,
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="864" viewBox="0 0 1536 864">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${pal.skyTop}"/>
      <stop offset="60%" stop-color="${mixHex(pal.skyBot, sec, 0.25)}"/>
      <stop offset="100%" stop-color="${mixHex(pal.skyBot, accent, 0.35)}"/>
    </linearGradient>
    <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${pal.groundTop}"/>
      <stop offset="100%" stop-color="${pal.groundBot}"/>
    </linearGradient>
    <radialGradient id="sunAura" cx="50%" cy="38%" r="42%">
      <stop offset="0%" stop-color="${shadeHex(accent, 40)}" stop-opacity="0.72"/>
      <stop offset="45%" stop-color="${accent}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="stoneWall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${stoneLight}"/>
      <stop offset="55%" stop-color="${stoneMid}"/>
      <stop offset="100%" stop-color="${stoneDark}"/>
    </linearGradient>
    <linearGradient id="roofGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${shadeHex(sec, 25)}"/>
      <stop offset="100%" stop-color="${shadeHex(sec, -35)}"/>
    </linearGradient>
  </defs>
  <!-- Sky & Celestial Glow -->
  <rect width="1536" height="864" fill="url(#sky)"/>
  ${stars.join('')}
  <circle cx="768" cy="300" r="460" fill="url(#sunAura)"/>
  <circle cx="768" cy="240" r="72" fill="${shadeHex(accent, 48)}" opacity="0.88"/>
  <circle cx="768" cy="240" r="96" fill="none" stroke="${accent}" stroke-opacity="0.32" stroke-width="3"/>
  <!-- Far Mountain Silhouette -->
  <path d="M0 540 L180 340 L330 430 L520 280 L690 420 L840 310 L1020 390 L1210 270 L1390 400 L1536 330 L1536 620 L0 620 Z" fill="${pal.ridge}" opacity="0.72"/>
  <path d="M0 580 L230 420 L420 500 L640 390 L880 465 L1140 375 L1360 470 L1536 410 L1536 660 L0 660 Z" fill="${shadeHex(pal.ridge, -20)}" opacity="0.85"/>
  <!-- Rolling Terrain -->
  <path d="M0 535 Q380 490 768 530 Q1156 570 1536 520 L1536 864 L0 864 Z" fill="url(#ground)"/>
  <path d="M0 645 Q420 595 768 625 Q1160 660 1536 610 L1536 864 L0 864 Z" fill="${shadeHex(pal.groundBot, -18)}" opacity="0.75"/>
  <!-- Reflective Waterway / Courtyard Road -->
  <path d="M685 864 Q720 695 768 590 Q816 695 855 864 Z" fill="${mixHex(sec, accent, 0.35)}" opacity="0.38"/>
  <path d="M720 864 Q748 705 768 605 Q788 705 818 864 Z" fill="#cbd5e1" opacity="0.16"/>
  <!-- Grand Central Keep / Capitol -->
  <g stroke="#0e121e" stroke-width="3.5" stroke-linejoin="round">
    <rect x="650" y="290" width="236" height="290" fill="url(#stoneWall)"/>
    <rect x="708" y="195" width="120" height="210" fill="url(#stoneWall)"/>
    <polygon points="700,195 768,78 836,195" fill="url(#roofGrad)"/>
    <line x1="768" y1="42" x2="768" y2="82" stroke="${accent}" stroke-width="5"/>
    <polygon points="768,46 814,60 768,74" fill="${accent}" stroke="#0e121e" stroke-width="2"/>
    <!-- Left & Right Spire Towers -->
    <rect x="540" y="340" width="110" height="250" fill="url(#stoneWall)"/>
    <polygon points="528,340 595,212 662,340" fill="url(#roofGrad)"/>
    <rect x="886" y="340" width="110" height="250" fill="url(#stoneWall)"/>
    <polygon points="874,340 941,212 1008,340" fill="url(#roofGrad)"/>
    <!-- Outer Ramparts & Gatehouse -->
    <path d="M310 585 L310 475 L460 475 L460 450 L540 450 L540 590 L996 590 L996 450 L1076 450 L1076 475 L1226 475 L1226 585 Z" fill="url(#stoneWall)"/>
    <polygon points="295,475 360,360 425,475" fill="url(#roofGrad)"/>
    <polygon points="1110,475 1175,360 1240,475" fill="url(#roofGrad)"/>
    <!-- Arched Citadel Gate -->
    <path d="M726 592 V516 Q768 474 810 516 V592 Z" fill="#090c14" stroke="${accent}" stroke-width="4"/>
    <!-- Side Sanctuaries & Dwellings -->
    <rect x="170" y="510" width="150" height="125" fill="url(#stoneWall)"/>
    <polygon points="156,510 245,428 334,510" fill="url(#roofGrad)"/>
    <rect x="1216" y="505" width="150" height="130" fill="url(#stoneWall)"/>
    <polygon points="1202,505 1291,422 1380,505" fill="url(#roofGrad)"/>
    <!-- Battlements Accent Band -->
    <rect x="310" y="562" width="916" height="10" fill="${accent}" opacity="0.72" stroke="none"/>
  </g>
  <!-- Glowing Windows & Beacons -->
  ${windowGlows.join('')}
  <!-- Foreground Frame Silhouettes & Banners -->
  <path d="M0 725 L140 650 L260 760 L0 864 Z" fill="${shadeHex(pal.groundBot, -28)}"/>
  <path d="M1536 710 L1390 645 L1250 770 L1536 864 Z" fill="${shadeHex(pal.groundBot, -28)}"/>
  <line x1="696" y1="530" x2="696" y2="625" stroke="${accent}" stroke-width="4"/>
  <polygon points="696,530 718,540 718,592 696,582" fill="${sec}" stroke="${accent}" stroke-width="2"/>
  <line x1="840" y1="530" x2="840" y2="625" stroke="${accent}" stroke-width="4"/>
  <polygon points="840,530 818,540 818,592 840,582" fill="${sec}" stroke="${accent}" stroke-width="2"/>
  <!-- Bottom Vignette -->
  <rect x="0" y="740" width="1536" height="124" fill="#05070e" opacity="0.45"/>
</svg>`;
}

export function generateTownMapIconSvg(meta: FactionMeta): string {
  const accent = safeHex(meta.accentHex, '#d4af37');
  const sec = safeHex(meta.secondaryHex, '#2563eb');
  const pal = TERRAIN_PALETTE[meta.nativeTerrain] ?? TERRAIN_PALETTE.grass;
  const stoneHi = mixHex('#cbd5e1', accent, 0.14);
  const stoneMid = mixHex('#64748b', sec, 0.2);
  const stoneDk = mixHex('#1e293b', sec, 0.32);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <radialGradient id="baseGlow" cx="50%" cy="75%" r="48%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <ellipse cx="128" cy="204" rx="102" ry="34" fill="#050811" opacity="0.58"/>
  <ellipse cx="128" cy="196" rx="94" ry="30" fill="${pal.groundTop}" stroke="${accent}" stroke-opacity="0.5" stroke-width="3"/>
  <ellipse cx="128" cy="192" rx="84" ry="24" fill="url(#baseGlow)"/>
  <g stroke="#0d111d" stroke-width="4" stroke-linejoin="round">
    <!-- Outer Ramparts -->
    <polygon points="48,162 128,198 208,162 208,182 128,218 48,182" fill="${stoneDk}"/>
    <polygon points="54,142 128,176 202,142 202,168 128,200 54,168" fill="${stoneMid}"/>
    <!-- Side Turrets -->
    <rect x="46" y="102" width="38" height="72" fill="${stoneMid}"/>
    <polygon points="38,104 65,58 92,104" fill="${sec}"/>
    <rect x="172" y="102" width="38" height="72" fill="${stoneDk}"/>
    <polygon points="164,104 191,58 218,104" fill="${shadeHex(sec, -18)}"/>
    <!-- Central Keep -->
    <rect x="88" y="84" width="80" height="98" fill="${stoneHi}"/>
    <rect x="128" y="84" width="40" height="98" fill="${stoneMid}"/>
    <polygon points="78,86 128,24 178,86" fill="${sec}"/>
    <polygon points="128,24 178,86 128,86" fill="${shadeHex(sec, -20)}"/>
    <!-- Pennant -->
    <line x1="128" y1="8" x2="128" y2="28" stroke="${accent}" stroke-width="4"/>
    <polygon points="128,10 156,18 128,25" fill="${accent}" stroke="#0d111d" stroke-width="2"/>
    <!-- Gate -->
    <path d="M110 184 V146 Q128 130 146 146 V184 Z" fill="#090c14" stroke="${accent}" stroke-width="3.5"/>
    <rect x="118" y="96" width="20" height="24" rx="8" fill="${shadeHex(accent, 32)}"/>
    <circle cx="65" cy="128" r="7" fill="${shadeHex(accent, 32)}"/>
    <circle cx="191" cy="128" r="7" fill="${shadeHex(accent, 32)}"/>
  </g>
</svg>`;
}

export function generateCombatArenaSvg(meta: FactionMeta): string {
  const accent = safeHex(meta.accentHex, '#d4af37');
  const sec = safeHex(meta.secondaryHex, '#2563eb');
  const pal = TERRAIN_PALETTE[meta.nativeTerrain] ?? TERRAIN_PALETTE.grass;
  const rng = makeRng(hashStr(`${meta.id}:arena`));

  const details: string[] = [];
  for (let i = 0; i < 28; i++) {
    const x = Math.round(rng() * 1536);
    const y = Math.round(330 + rng() * 510);
    const rx = Math.round(14 + rng() * 44);
    const ry = Math.round(5 + rng() * 14);
    const col = i % 3 === 0 ? accent : i % 2 === 0 ? shadeHex(pal.groundTop, 14) : shadeHex(pal.groundBot, 10);
    details.push(`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${col}" opacity="${i % 3 === 0 ? '0.09' : '0.24'}"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="864" viewBox="0 0 1536 864">
  <defs>
    <linearGradient id="arenaSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${pal.skyTop}"/>
      <stop offset="100%" stop-color="${mixHex(pal.skyBot, accent, 0.25)}"/>
    </linearGradient>
    <linearGradient id="arenaFloor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${pal.groundTop}"/>
      <stop offset="100%" stop-color="${shadeHex(pal.groundBot, -14)}"/>
    </linearGradient>
    <radialGradient id="horizonGlow" cx="50%" cy="32%" r="55%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1536" height="330" fill="url(#arenaSky)"/>
  <ellipse cx="768" cy="295" rx="680" ry="180" fill="url(#horizonGlow)"/>
  <path d="M0 320 L190 215 L370 285 L590 190 L790 265 L980 185 L1220 275 L1400 205 L1536 255 L1536 340 L0 340 Z" fill="${pal.ridge}" opacity="0.88"/>
  <!-- Far fortress spires on horizon -->
  <path d="M700 260 L725 145 L750 260 Z M775 260 L812 122 L848 260 Z M640 270 L662 190 L684 270 Z M862 270 L884 195 L906 270 Z" fill="${shadeHex(sec, -36)}" opacity="0.72"/>
  <rect x="0" y="302" width="1536" height="562" fill="url(#arenaFloor)"/>
  <rect x="0" y="298" width="1536" height="10" fill="${accent}" opacity="0.22"/>
  ${details.join('')}
  <!-- Ambient edge framing -->
  <path d="M0 0 H1536 V864 H0 Z" fill="none" stroke="#050811" stroke-width="60" opacity="0.32"/>
</svg>`;
}

export function generateCreatureSpriteSvg(
  creature: CreatureDefinition,
  meta: FactionMeta,
): string {
  const accent = safeHex(meta.accentHex, '#d4af37');
  const sec = safeHex(meta.secondaryHex, '#2563eb');
  const isUpgraded = creature.upgraded;
  const abilities = new Set(creature.abilities);
  const isDragon =
    creature.tier === 7 ||
    abilities.has('dragon_breath') ||
    /dragon|wyrm|leviathan|hydra|drake|phoenix|behemoth/i.test(creature.name);
  const isFlying = abilities.has('flying') || isDragon;
  const isShooter = abilities.has('shooter') || creature.shots > 0;
  const isUndead = abilities.has('undead');
  const isWide = creature.size === 2;
  const scale = 0.72 + (creature.tier - 1) * 0.055;

  const bodyMain = isUpgraded ? mixHex(accent, '#f8fafc', 0.25) : mixHex(sec, '#cbd5e1', 0.22);
  const bodyDark = isUpgraded ? shadeHex(sec, -24) : shadeHex(sec, -38);
  const trim = isUpgraded ? shadeHex(accent, 38) : accent;
  const eyeColor = isUndead ? '#4ade80' : isUpgraded ? '#fef08a' : shadeHex(accent, 44);
  const auraColor = isUpgraded ? accent : sec;

  const wings = isFlying
    ? `<path d="M116 118 Q62 56 32 76 Q58 112 72 132 Q42 126 30 144 Q74 152 108 142 Z" fill="${bodyDark}" stroke="#0b0e18" stroke-width="5" stroke-linejoin="round"/>
       <path d="M118 118 Q76 74 52 84 Q74 114 96 130" fill="none" stroke="${trim}" stroke-width="3" opacity="0.85"/>`
    : '';

  const silhouette = isDragon
    ? `<!-- Winged Apex Beast / Dragon facing RIGHT -->
       ${wings}
       <path d="M36 184 Q76 178 106 154 L152 146 Q180 120 198 86 L228 76 L240 94 L214 106 L206 118 Q198 158 168 178 L184 218 L160 218 L142 186 L108 188 L96 220 L74 220 L84 186 Q56 196 28 192 Z" fill="${bodyMain}" stroke="#0b0e18" stroke-width="5.5" stroke-linejoin="round"/>
       <path d="M196 86 L204 64 L218 82" fill="${trim}" stroke="#0b0e18" stroke-width="3.5"/>
       <path d="M150 148 Q170 154 188 134" fill="none" stroke="${trim}" stroke-width="4" opacity="0.85"/>
       <circle cx="212" cy="88" r="4.5" fill="${eyeColor}"/>`
    : isWide
      ? `<!-- Wide Cavalry / Quadruped facing RIGHT -->
         ${wings}
         <path d="M52 146 Q86 116 144 122 L176 92 L206 94 L224 114 L204 124 L190 116 L186 164 L204 220 L182 220 L166 176 L112 178 L100 220 L76 220 L86 172 L46 166 Z" fill="${bodyMain}" stroke="#0b0e18" stroke-width="5.5" stroke-linejoin="round"/>
         <path d="M114 120 L124 72 L152 74 L156 126 Z" fill="${bodyDark}" stroke="#0b0e18" stroke-width="4.5"/>
         <circle cx="138" cy="60" r="14" fill="${trim}" stroke="#0b0e18" stroke-width="4"/>
         <path d="M148 94 L232 68" stroke="${trim}" stroke-width="6" stroke-linecap="round"/>
         <polygon points="222,64 246,64 228,78" fill="#f8fafc" stroke="#0b0e18" stroke-width="2.5"/>
         <circle cx="204" cy="106" r="3.5" fill="${eyeColor}"/>`
      : isShooter
        ? `<!-- Ranged Archer / Arcane Caster facing RIGHT -->
           ${wings}
           <path d="M98 220 L108 168 L90 166 L96 106 L154 106 L160 166 L142 168 L152 220 Z" fill="${bodyDark}" stroke="#0b0e18" stroke-width="5" stroke-linejoin="round"/>
           <path d="M94 110 L158 110 L168 186 L82 186 Z" fill="${bodyMain}" stroke="#0b0e18" stroke-width="4.5" opacity="0.88"/>
           <circle cx="128" cy="78" r="22" fill="${bodyMain}" stroke="#0b0e18" stroke-width="5"/>
           <path d="M104 74 Q128 40 152 74 L146 80 Q128 62 110 80 Z" fill="${trim}" stroke="#0b0e18" stroke-width="3.5"/>
           <circle cx="138" cy="78" r="3.8" fill="${eyeColor}"/>
           <path d="M180 62 Q226 126 180 190" fill="none" stroke="${trim}" stroke-width="7" stroke-linecap="round"/>
           <line x1="180" y1="62" x2="180" y2="190" stroke="#e2e8f0" stroke-width="2"/>
           <line x1="140" y1="126" x2="226" y2="126" stroke="${trim}" stroke-width="4.5"/>
           <polygon points="218,118 238,126 218,134" fill="#f8fafc" stroke="#0b0e18" stroke-width="2"/>`
        : `<!-- Armored Warrior / Vanguard facing RIGHT -->
           ${wings}
           <path d="M92 222 L104 166 L86 158 L92 104 L162 104 L168 158 L150 166 L160 222 Z" fill="${bodyMain}" stroke="#0b0e18" stroke-width="5.5" stroke-linejoin="round"/>
           <path d="M84 112 Q128 94 170 112 L162 162 L94 162 Z" fill="${bodyDark}" stroke="#0b0e18" stroke-width="4.5"/>
           <circle cx="128" cy="74" r="24" fill="${bodyMain}" stroke="#0b0e18" stroke-width="5"/>
           <path d="M102 68 Q128 32 154 68 L148 78 L108 78 Z" fill="${trim}" stroke="#0b0e18" stroke-width="4"/>
           <circle cx="138" cy="75" r="4" fill="${eyeColor}"/>
           <!-- Shield -->
           <path d="M148 118 L184 118 L184 156 Q166 178 148 156 Z" fill="${sec}" stroke="${trim}" stroke-width="4"/>
           <!-- Weapon -->
           <line x1="176" y1="170" x2="224" y2="54" stroke="${trim}" stroke-width="7" stroke-linecap="round"/>
           <polygon points="214,62 232,36 236,68" fill="#f1f5f9" stroke="#0b0e18" stroke-width="3"/>`;

  const tf = `translate(128 134) scale(${scale.toFixed(3)}) translate(-128 -134)`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <radialGradient id="uAura" cx="50%" cy="55%" r="45%">
      <stop offset="0%" stop-color="${auraColor}" stop-opacity="${isUpgraded ? '0.46' : '0.2'}"/>
      <stop offset="100%" stop-color="${auraColor}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <ellipse cx="128" cy="224" rx="${isWide ? 94 : 72}" ry="16" fill="#050811" opacity="0.5"/>
  <circle cx="128" cy="134" r="${isUpgraded ? 104 : 84}" fill="url(#uAura)"/>
  ${isUpgraded ? `<circle cx="128" cy="134" r="98" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2.5" stroke-dasharray="10 8"/>` : ''}
  <g transform="${tf}">${silhouette}</g>
</svg>`;
}

export function generateCreaturePortraitSvg(
  creature: CreatureDefinition,
  meta: FactionMeta,
): string {
  const accent = safeHex(meta.accentHex, '#d4af37');
  const sec = safeHex(meta.secondaryHex, '#2563eb');
  const spriteInner = generateCreatureSpriteSvg(creature, meta)
    .replace(/^[\s\S]*?<defs>/, '')
    .replace(/<\/svg>\s*$/, '');
  const [defsPart, bodyPart] = spriteInner.split('</defs>');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <radialGradient id="pBg" cx="50%" cy="38%" r="72%">
      <stop offset="0%" stop-color="${shadeHex(sec, 12)}"/>
      <stop offset="68%" stop-color="${shadeHex(sec, -42)}"/>
      <stop offset="100%" stop-color="#070a12"/>
    </radialGradient>
    ${defsPart ?? ''}
  </defs>
  <rect width="256" height="256" rx="22" fill="url(#pBg)"/>
  <g transform="translate(128 138) scale(1.06) translate(-128 -132)">${bodyPart ?? ''}</g>
  <rect x="6" y="6" width="244" height="244" rx="18" fill="none" stroke="${creature.upgraded ? shadeHex(accent, 32) : accent}" stroke-width="${creature.upgraded ? 8 : 5}"/>
  <rect x="14" y="14" width="228" height="228" rx="13" fill="none" stroke="${shadeHex(accent, 42)}" stroke-opacity="0.35" stroke-width="2"/>
  <rect x="14" y="14" width="52" height="24" rx="6" fill="#090c14" fill-opacity="0.82" stroke="${accent}" stroke-width="2"/>
  <text x="40" y="31" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="14" fill="${shadeHex(accent, 36)}">T${creature.tier}${creature.upgraded ? '+' : ''}</text>
</svg>`;
}

export function generateHeroPortraitSvg(
  hero: HeroTemplate,
  meta: FactionMeta,
): string {
  const [c1, c2, c3] = hero.portraitPalette ?? [meta.accentHex, meta.secondaryHex, '#18181b'];
  const p1 = safeHex(c1, meta.accentHex);
  const p2 = safeHex(c2, meta.secondaryHex);
  const p3 = safeHex(c3, '#18181b');
  const isCaster = ['cleric', 'necromancer', 'druid', 'wizard', 'heretic'].includes(hero.heroClass);
  const seed = hashStr(hero.id + hero.name);
  const skinHex = seed % 5 === 0 ? '#94a3b8' : seed % 3 === 0 ? '#d8b498' : '#e5c1a1';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <radialGradient id="hBg" cx="50%" cy="32%" r="72%">
      <stop offset="0%" stop-color="${shadeHex(p2, 22)}"/>
      <stop offset="62%" stop-color="${p3}"/>
      <stop offset="100%" stop-color="#06080f"/>
    </radialGradient>
    <linearGradient id="hCloak" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p2}"/>
      <stop offset="100%" stop-color="${shadeHex(p3, -25)}"/>
    </linearGradient>
    <linearGradient id="hTrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${shadeHex(p1, 32)}"/>
      <stop offset="100%" stop-color="${shadeHex(p1, -28)}"/>
    </linearGradient>
  </defs>
  <rect width="256" height="256" rx="22" fill="url(#hBg)"/>
  <circle cx="128" cy="108" r="88" fill="${p1}" opacity="0.16"/>
  <!-- Shoulders & Mantle -->
  <path d="M24 256 Q34 176 92 162 L128 178 L164 162 Q222 176 232 256 Z" fill="url(#hCloak)" stroke="#090c14" stroke-width="5"/>
  <path d="M74 170 Q128 206 182 170 L170 256 H86 Z" fill="${shadeHex(p1, -18)}" stroke="#090c14" stroke-width="4" opacity="0.9"/>
  <path d="M52 184 Q88 156 128 178 Q168 156 204 184" fill="none" stroke="url(#hTrim)" stroke-width="10" stroke-linecap="round"/>
  <!-- Neck & Face -->
  <rect x="108" y="138" width="40" height="34" rx="10" fill="${shadeHex(skinHex, -22)}"/>
  <ellipse cx="128" cy="108" rx="44" ry="52" fill="${skinHex}" stroke="#090c14" stroke-width="4.5"/>
  <!-- Headgear / Hood / Crown -->
  ${
    isCaster
      ? `<path d="M72 128 Q78 36 128 28 Q178 36 184 128 Q166 72 128 74 Q90 72 72 128 Z" fill="url(#hCloak)" stroke="url(#hTrim)" stroke-width="4"/>
         <circle cx="128" cy="58" r="8" fill="${shadeHex(p1, 44)}"/>`
      : `<path d="M80 100 Q82 40 128 36 Q174 40 176 100 L166 86 Q128 72 90 86 Z" fill="url(#hTrim)" stroke="#090c14" stroke-width="4"/>
         <path d="M128 36 L138 66 L128 78 L118 66 Z" fill="${shadeHex(p1, 42)}"/>`
  }
  <!-- Eyes & Brow -->
  <path d="M100 98 Q112 94 120 100 M156 98 Q144 94 136 100" stroke="#0b0f1a" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <circle cx="111" cy="106" r="4.5" fill="#0b0f1a"/>
  <circle cx="145" cy="106" r="4.5" fill="#0b0f1a"/>
  <circle cx="112" cy="105" r="1.8" fill="${shadeHex(p1, 45)}"/>
  <circle cx="146" cy="105" r="1.8" fill="${shadeHex(p1, 45)}"/>
  <path d="M116 132 Q128 139 140 132" stroke="#5b342e" stroke-width="3" fill="none" stroke-linecap="round"/>
  <!-- Medallion Clasp -->
  <circle cx="128" cy="186" r="12" fill="url(#hTrim)" stroke="#090c14" stroke-width="3"/>
  <circle cx="128" cy="186" r="5" fill="${shadeHex(p2, 42)}"/>
  <!-- Royal Border -->
  <rect x="6" y="6" width="244" height="244" rx="18" fill="none" stroke="url(#hTrim)" stroke-width="7"/>
</svg>`;
}

export function generateSpellIconSvg(
  spell: SpellDefinition,
  meta: FactionMeta,
): string {
  const sc = SCHOOL_COLORS[spell.school] ?? SCHOOL_COLORS.air;
  const col = safeHex(spell.vfxColorHex ?? sc.primary, sc.primary);
  const glow = safeHex(meta.accentHex, sc.glow);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <radialGradient id="spBg" cx="50%" cy="46%" r="60%">
      <stop offset="0%" stop-color="${col}" stop-opacity="0.72"/>
      <stop offset="68%" stop-color="${shadeHex(col, -52)}"/>
      <stop offset="100%" stop-color="#070a14"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" rx="16" fill="url(#spBg)"/>
  <circle cx="64" cy="64" r="42" fill="none" stroke="${col}" stroke-opacity="0.5" stroke-width="3"/>
  <circle cx="64" cy="64" r="32" fill="none" stroke="${glow}" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="6 4"/>
  <path d="M64 20 L76 50 L108 64 L76 78 L64 108 L52 78 L20 64 L52 50 Z" fill="${shadeHex(col, 35)}" stroke="#090d18" stroke-width="3"/>
  <circle cx="64" cy="64" r="12" fill="#ffffff" opacity="0.9"/>
  <rect x="4" y="4" width="120" height="120" rx="13" fill="none" stroke="${col}" stroke-width="4"/>
</svg>`;
}

export function generateBuildingIconSvg(
  building: BuildingDefinition,
  meta: FactionMeta,
): string {
  const accent = safeHex(meta.accentHex, '#d4af37');
  const sec = safeHex(meta.secondaryHex, '#2563eb');
  const catColor =
    building.category === 'grail'
      ? '#facc15'
      : building.category === 'special'
        ? '#c084fc'
        : building.category === 'mage_guild'
          ? '#38bdf8'
          : accent;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="bBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${shadeHex(sec, 10)}"/>
      <stop offset="100%" stop-color="#0b1020"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="16" fill="url(#bBg)"/>
  <path d="M24 104 L24 58 L64 28 L104 58 L104 104 Z" fill="${mixHex('#64748b', sec, 0.25)}" stroke="#0a0d17" stroke-width="4"/>
  <polygon points="18,60 64,20 110,60" fill="${sec}" stroke="${catColor}" stroke-width="3.5"/>
  <path d="M50 104 V76 Q64 62 78 76 V104 Z" fill="#090d18" stroke="${catColor}" stroke-width="3"/>
  <circle cx="64" cy="48" r="7" fill="${shadeHex(catColor, 34)}"/>
  <rect x="4" y="4" width="120" height="120" rx="13" fill="none" stroke="${catColor}" stroke-width="4"/>
</svg>`;
}

export function generateArtifactIconSvg(
  artifact: ArtifactDefinition,
  meta: FactionMeta,
): string {
  const rarityCol = RARITY_COLORS[artifact.rarity] ?? '#d4af37';
  const accent = safeHex(meta.accentHex, '#d4af37');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <radialGradient id="aBg" cx="50%" cy="48%" r="58%">
      <stop offset="0%" stop-color="${rarityCol}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#0b101d"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" rx="16" fill="url(#aBg)"/>
  <polygon points="64,22 92,50 82,94 46,94 36,50" fill="${accent}" stroke="#090d18" stroke-width="4"/>
  <polygon points="64,34 80,54 72,82 56,82 48,54" fill="${shadeHex(rarityCol, 36)}" stroke="#090d18" stroke-width="2.5"/>
  <circle cx="64" cy="58" r="8" fill="#ffffff" opacity="0.88"/>
  <rect x="4" y="4" width="120" height="120" rx="13" fill="none" stroke="${rarityCol}" stroke-width="5"/>
</svg>`;
}

export function svgAsset(svg: string, width: number, height: number, note?: string): CustomArtAsset {
  return {
    format: 'svg',
    svg: sanitizeSvgMarkup(svg, width, height) ?? svg,
    width,
    height,
    generatorNote: note,
  };
}

function normalizeSingleAsset(
  asset: CustomArtAsset | undefined,
  fallbackFn: () => CustomArtAsset,
  width: number,
  height: number,
): CustomArtAsset {
  if (!asset) return fallbackFn();
  if (asset.format === 'image_data_url' && isValidImageDataUrl(asset.dataUrl)) {
    return { ...asset, width: asset.width || width, height: asset.height || height };
  }
  if (asset.format === 'canvas_recipe' && asset.recipe?.layers?.length) {
    const rendered = sanitizeSvgMarkup(renderRecipeToSvg(asset.recipe, width, height), width, height);
    if (rendered) {
      return { ...asset, svg: rendered, width, height };
    }
  }
  if (asset.svg) {
    const clean = sanitizeSvgMarkup(asset.svg, width, height);
    if (clean) {
      return { ...asset, format: 'svg', svg: clean, width, height };
    }
  }
  return fallbackFn();
}

export function ensureCompleteFactionAssets(
  bundle: Pick<CustomFactionBundle, 'meta' | 'creatures' | 'heroes' | 'spells' | 'artifacts' | 'buildings'> & {
    assets?: Partial<CustomFactionAssets>;
  },
): CustomFactionAssets {
  const existing = bundle.assets ?? {};
  const meta = bundle.meta;

  const creatureSprites: Record<string, CustomArtAsset> = {};
  const creaturePortraits: Record<string, CustomArtAsset> = {};
  for (const c of bundle.creatures) {
    creatureSprites[c.id] = normalizeSingleAsset(
      existing.creatureSprites?.[c.id],
      () => svgAsset(generateCreatureSpriteSvg(c, meta), 256, 256, 'Procedural creature sprite'),
      256,
      256,
    );
    creaturePortraits[c.id] = normalizeSingleAsset(
      existing.creaturePortraits?.[c.id],
      () => svgAsset(generateCreaturePortraitSvg(c, meta), 256, 256, 'Procedural creature portrait'),
      256,
      256,
    );
  }

  const heroPortraits: Record<string, CustomArtAsset> = {};
  for (const h of bundle.heroes) {
    heroPortraits[h.id] = normalizeSingleAsset(
      existing.heroPortraits?.[h.id],
      () => svgAsset(generateHeroPortraitSvg(h, meta), 256, 256, 'Procedural hero portrait'),
      256,
      256,
    );
  }

  const spellIcons: Record<string, CustomArtAsset> = {};
  for (const s of bundle.spells) {
    spellIcons[s.id] = normalizeSingleAsset(
      existing.spellIcons?.[s.id],
      () => svgAsset(generateSpellIconSvg(s, meta), 128, 128, 'Procedural spell icon'),
      128,
      128,
    );
  }

  const buildingIcons: Record<string, CustomArtAsset> = {};
  for (const b of bundle.buildings) {
    buildingIcons[b.id] = normalizeSingleAsset(
      existing.buildingIcons?.[b.id],
      () => svgAsset(generateBuildingIconSvg(b, meta), 128, 128, 'Procedural building icon'),
      128,
      128,
    );
  }

  const artifactIcons: Record<string, CustomArtAsset> = {};
  for (const a of bundle.artifacts) {
    artifactIcons[a.id] = normalizeSingleAsset(
      existing.artifactIcons?.[a.id],
      () => svgAsset(generateArtifactIconSvg(a, meta), 128, 128, 'Procedural artifact icon'),
      128,
      128,
    );
  }

  return {
    crest: normalizeSingleAsset(
      existing.crest,
      () => svgAsset(generateFactionCrestSvg(meta), 256, 256, 'Procedural faction crest'),
      256,
      256,
    ),
    townPanorama: normalizeSingleAsset(
      existing.townPanorama,
      () => svgAsset(generateTownPanoramaSvg(meta, bundle.buildings), 1536, 864, 'Procedural town panorama'),
      1536,
      864,
    ),
    townMapIcon: normalizeSingleAsset(
      existing.townMapIcon,
      () => svgAsset(generateTownMapIconSvg(meta), 256, 256, 'Procedural town map icon'),
      256,
      256,
    ),
    combatArena: normalizeSingleAsset(
      existing.combatArena,
      () => svgAsset(generateCombatArenaSvg(meta), 1536, 864, 'Procedural combat arena'),
      1536,
      864,
    ),
    creatureSprites,
    creaturePortraits,
    heroPortraits,
    spellIcons,
    buildingIcons,
    artifactIcons,
  };
}

export function createSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
