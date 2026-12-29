// =============================================================================
// Chroniclz Adventure Art — Painterly Hand-Inked Core Toolkit & Biome Palettes
// =============================================================================
// Pure Canvas2D deterministic toolkit producing dark-fantasy storybook
// illustration textures matching the hand-inked painterly aesthetic of classic
// HoMM III miniatures: dark-umber ink contours, warm top-left key lighting,
// cool slate-violet shadows, subtle cross-hatching, and biome-matched ground
// aprons so every object blends naturally with its surrounding terrain.

export type BiomeKey =
  | 'grass'
  | 'dirt'
  | 'cursed'
  | 'sand'
  | 'snow'
  | 'swamp'
  | 'rough'
  | 'lava'
  | 'subterranean'
  | 'water'
  | 'rock';

export interface BiomeArtTheme {
  key: BiomeKey;
  groundBase: string;
  groundLight: string;
  groundDark: string;
  groundAccent: string;
  rockBase: string;
  rockLight: string;
  rockDark: string;
  foliageBase: string;
  foliageLight: string;
  foliageDark: string;
  foliageAccent: string;
  waterBase: string;
  waterLight: string;
  waterDeep: string;
  waterFoam: string;
  ruinBase: string;
  ruinLight: string;
  ruinDark: string;
  mossColor: string;
  roadDirt: string;
  roadDirtEdge: string;
  roadCobble: string;
  roadCobbleMortar: string;
  inkColor: string;
  shadowTint: string;
  glowColor: string;
}

export const BIOME_ART_THEMES: Record<BiomeKey, BiomeArtTheme> = {
  grass: {
    key: 'grass',
    groundBase: '#5d6b26',
    groundLight: '#7b8733',
    groundDark: '#3f4a19',
    groundAccent: '#8e8d3e',
    rockBase: '#6b675b',
    rockLight: '#969081',
    rockDark: '#3c3932',
    foliageBase: '#335d28',
    foliageLight: '#5a8a3d',
    foliageDark: '#1b3518',
    foliageAccent: '#c4b14b',
    waterBase: '#387e91',
    waterLight: '#78b8c4',
    waterDeep: '#1d4c5e',
    waterFoam: '#e4f3f5',
    ruinBase: '#9a9382',
    ruinLight: '#c4bda9',
    ruinDark: '#595449',
    mossColor: '#4e6f2c',
    roadDirt: '#8c693e',
    roadDirtEdge: '#664a2a',
    roadCobble: '#8b8373',
    roadCobbleMortar: '#544a3a',
    inkColor: '#1b1410',
    shadowTint: '#1f2618',
    glowColor: '#f6d87b',
  },
  dirt: {
    key: 'dirt',
    groundBase: '#6b4f32',
    groundLight: '#876643',
    groundDark: '#473320',
    groundAccent: '#585c34',
    rockBase: '#58514b',
    rockLight: '#7f766e',
    rockDark: '#2f2b28',
    foliageBase: '#453e28',
    foliageLight: '#665b39',
    foliageDark: '#242016',
    foliageAccent: '#85653e',
    waterBase: '#37585c',
    waterLight: '#608687',
    waterDeep: '#1e3236',
    waterFoam: '#a9c0bf',
    ruinBase: '#726b62',
    ruinLight: '#978e83',
    ruinDark: '#3f3b36',
    mossColor: '#4e542a',
    roadDirt: '#7e5c37',
    roadDirtEdge: '#543c23',
    roadCobble: '#746c60',
    roadCobbleMortar: '#40382e',
    inkColor: '#171110',
    shadowTint: '#1f1918',
    glowColor: '#e5b869',
  },
  cursed: {
    key: 'cursed',
    groundBase: '#343b2f',
    groundLight: '#495240',
    groundDark: '#1f241d',
    groundAccent: '#2e453b',
    rockBase: '#31363d',
    rockLight: '#56606b',
    rockDark: '#181b20',
    foliageBase: '#272f29',
    foliageLight: '#414f44',
    foliageDark: '#131715',
    foliageAccent: '#4b7a69',
    waterBase: '#22454a',
    waterLight: '#4c8085',
    waterDeep: '#102428',
    waterFoam: '#92c4bf',
    ruinBase: '#484a52',
    ruinLight: '#727580',
    ruinDark: '#23242a',
    mossColor: '#364d36',
    roadDirt: '#4f4638',
    roadDirtEdge: '#322d26',
    roadCobble: '#505259',
    roadCobbleMortar: '#28292e',
    inkColor: '#0e0c12',
    shadowTint: '#12101a',
    glowColor: '#4fd1a5',
  },
  sand: {
    key: 'sand',
    groundBase: '#c69349',
    groundLight: '#e1b56e',
    groundDark: '#966b30',
    groundAccent: '#d6a458',
    rockBase: '#a36e42',
    rockLight: '#cb9361',
    rockDark: '#634024',
    foliageBase: '#5d7330',
    foliageLight: '#859c48',
    foliageDark: '#36451a',
    foliageAccent: '#d9a441',
    waterBase: '#2f828a',
    waterLight: '#6cc0bf',
    waterDeep: '#1b4f57',
    waterFoam: '#e4f5ed',
    ruinBase: '#c8a574',
    ruinLight: '#e6c89d',
    ruinDark: '#7a5e3b',
    mossColor: '#8d7d42',
    roadDirt: '#a87c42',
    roadDirtEdge: '#7d572a',
    roadCobble: '#b89b72',
    roadCobbleMortar: '#755d3d',
    inkColor: '#26180f',
    shadowTint: '#402916',
    glowColor: '#ffd470',
  },
  snow: {
    key: 'snow',
    groundBase: '#cfd8df',
    groundLight: '#e9eff3',
    groundDark: '#9fb0be',
    groundAccent: '#b8cad6',
    rockBase: '#5c6b7a',
    rockLight: '#8a9bad',
    rockDark: '#333d47',
    foliageBase: '#2d504d',
    foliageLight: '#4e7874',
    foliageDark: '#172c2a',
    foliageAccent: '#d6ecf7',
    waterBase: '#4d8ca8',
    waterLight: '#9fd8ec',
    waterDeep: '#264f69',
    waterFoam: '#f2faff',
    ruinBase: '#95a3b0',
    ruinLight: '#cdd8e3',
    ruinDark: '#4f5d6b',
    mossColor: '#7a9496',
    roadDirt: '#8c8379',
    roadDirtEdge: '#666059',
    roadCobble: '#97a1ab',
    roadCobbleMortar: '#5b6670',
    inkColor: '#18202c',
    shadowTint: '#364659',
    glowColor: '#8fe0ff',
  },
  swamp: {
    key: 'swamp',
    groundBase: '#424727',
    groundLight: '#5a6035',
    groundDark: '#292d18',
    groundAccent: '#3d573d',
    rockBase: '#4d5042',
    rockLight: '#737664',
    rockDark: '#2b2d25',
    foliageBase: '#2c4727',
    foliageLight: '#4c6e3e',
    foliageDark: '#182816',
    foliageAccent: '#869c46',
    waterBase: '#2f4e3d',
    waterLight: '#5c8266',
    waterDeep: '#182920',
    waterFoam: '#9bb59c',
    ruinBase: '#636854',
    ruinLight: '#878c74',
    ruinDark: '#383b2f',
    mossColor: '#48662c',
    roadDirt: '#5e5034',
    roadDirtEdge: '#3e3522',
    roadCobble: '#636656',
    roadCobbleMortar: '#35382e',
    inkColor: '#12150e',
    shadowTint: '#161c14',
    glowColor: '#a6d95e',
  },
  rough: {
    key: 'rough',
    groundBase: '#91704d',
    groundLight: '#b38f66',
    groundDark: '#634930',
    groundAccent: '#7d7344',
    rockBase: '#78624d',
    rockLight: '#a1876e',
    rockDark: '#47392b',
    foliageBase: '#4f5e2c',
    foliageLight: '#768740',
    foliageDark: '#2c3618',
    foliageAccent: '#b07b42',
    waterBase: '#3c7180',
    waterLight: '#74a8b5',
    waterDeep: '#20424d',
    waterFoam: '#dceef0',
    ruinBase: '#917f69',
    ruinLight: '#baa78e',
    ruinDark: '#574a3c',
    mossColor: '#697034',
    roadDirt: '#7f5e39',
    roadDirtEdge: '#594025',
    roadCobble: '#877866',
    roadCobbleMortar: '#4d4337',
    inkColor: '#1c130e',
    shadowTint: '#2b1f16',
    glowColor: '#f0b860',
  },
  lava: {
    key: 'lava',
    groundBase: '#312624',
    groundLight: '#4a3934',
    groundDark: '#1b1413',
    groundAccent: '#d9531e',
    rockBase: '#2d2424',
    rockLight: '#524240',
    rockDark: '#161010',
    foliageBase: '#241c1a',
    foliageLight: '#423029',
    foliageDark: '#120d0c',
    foliageAccent: '#ff7b24',
    waterBase: '#cc4116',
    waterLight: '#ffbe3d',
    waterDeep: '#6b160a',
    waterFoam: '#ffe57f',
    ruinBase: '#473c3c',
    ruinLight: '#6e5c5c',
    ruinDark: '#211b1b',
    mossColor: '#593322',
    roadDirt: '#473732',
    roadDirtEdge: '#29201d',
    roadCobble: '#4d4444',
    roadCobbleMortar: '#261f1f',
    inkColor: '#0f0a0a',
    shadowTint: '#140c0d',
    glowColor: '#ff7b24',
  },
  subterranean: {
    key: 'subterranean',
    groundBase: '#5c544a',
    groundLight: '#7a7063',
    groundDark: '#38332d',
    groundAccent: '#486066',
    rockBase: '#484152',
    rockLight: '#6e647d',
    rockDark: '#24202b',
    foliageBase: '#2b5959',
    foliageLight: '#58a8a3',
    foliageDark: '#173336',
    foliageAccent: '#b078e8',
    waterBase: '#2a586b',
    waterLight: '#5ba8bf',
    waterDeep: '#152e3a',
    waterFoam: '#b3e6f2',
    ruinBase: '#69625e',
    ruinLight: '#918882',
    ruinDark: '#383432',
    mossColor: '#3f5952',
    roadDirt: '#695b4b',
    roadDirtEdge: '#42392f',
    roadCobble: '#706b66',
    roadCobbleMortar: '#3d3a36',
    inkColor: '#120f17',
    shadowTint: '#181421',
    glowColor: '#58e3d6',
  },
  water: {
    key: 'water',
    groundBase: '#276475',
    groundLight: '#4993a6',
    groundDark: '#173d4a',
    groundAccent: '#86c8d4',
    rockBase: '#47555e',
    rockLight: '#71848f',
    rockDark: '#242d33',
    foliageBase: '#2f5745',
    foliageLight: '#52876d',
    foliageDark: '#1a3327',
    foliageAccent: '#7dc2b8',
    waterBase: '#276475',
    waterLight: '#66b5c7',
    waterDeep: '#143845',
    waterFoam: '#dff6fa',
    ruinBase: '#6c7a82',
    ruinLight: '#97a7b0',
    ruinDark: '#384147',
    mossColor: '#39614b',
    roadDirt: '#7a684f',
    roadDirtEdge: '#4d4131',
    roadCobble: '#75828a',
    roadCobbleMortar: '#3d464d',
    inkColor: '#0e1920',
    shadowTint: '#0f232e',
    glowColor: '#7ce0f5',
  },
  rock: {
    key: 'rock',
    groundBase: '#332d27',
    groundLight: '#4f463d',
    groundDark: '#1c1815',
    groundAccent: '#63564b',
    rockBase: '#3c3631',
    rockLight: '#61574f',
    rockDark: '#1f1b18',
    foliageBase: '#303329',
    foliageLight: '#4a4f3f',
    foliageDark: '#181a14',
    foliageAccent: '#7a755f',
    waterBase: '#26444f',
    waterLight: '#497380',
    waterDeep: '#13242b',
    waterFoam: '#8fb4bf',
    ruinBase: '#544e4a',
    ruinLight: '#7a726c',
    ruinDark: '#2b2826',
    mossColor: '#404731',
    roadDirt: '#4f453b',
    roadDirtEdge: '#302923',
    roadCobble: '#57514b',
    roadCobbleMortar: '#2e2a27',
    inkColor: '#100e0d',
    shadowTint: '#141112',
    glowColor: '#a3b8c9',
  },
};

export function resolveBiomeTheme(biomeKey: string): BiomeArtTheme {
  return (BIOME_ART_THEMES as Record<string, BiomeArtTheme>)[biomeKey] ?? BIOME_ART_THEMES.grass;
}

// -----------------------------------------------------------------------------
// Deterministic PRNG & Hashing
// -----------------------------------------------------------------------------

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

// -----------------------------------------------------------------------------
// Color Manipulation (Warm Sunlight / Cool Slate-Violet Shadow)
// -----------------------------------------------------------------------------

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean;
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((c) => Math.round(clamp(c, 0, 255)).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function mixHex(h1: string, h2: string, t: number): string {
  const a = hexToRgb(h1);
  const b = hexToRgb(h2);
  return rgbToHex(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
}

export function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(r * factor, g * factor, b * factor);
}

/** Warm top-left key light tint or cool slate-violet shadow tint. */
export function litColor(base: string, side: 'top' | 'left' | 'right' | 'deep'): string {
  switch (side) {
    case 'top':
      return mixHex(base, '#fff0cc', 0.24);
    case 'left':
      return mixHex(base, '#f7e5be', 0.1);
    case 'right':
      return mixHex(shadeHex(base, 0.72), '#262033', 0.28);
    case 'deep':
      return mixHex(shadeHex(base, 0.48), '#1a1524', 0.36);
  }
}

// -----------------------------------------------------------------------------
// Seamless Toroidal Noise, FBM, Ridged Noise & Voronoi
// -----------------------------------------------------------------------------

export function makeToroidalNoise(seed: number, period: number): (x: number, y: number) => number {
  const rng = mulberry32(seed);
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  return (x: number, y: number) => {
    const xf = ((x % period) + period) % period;
    const yf = ((y % period) + period) % period;
    const x0 = Math.floor(xf);
    const y0 = Math.floor(yf);
    const x1 = (x0 + 1) % period;
    const y1 = (y0 + 1) % period;
    const u = smoothstep(xf - x0);
    const v = smoothstep(yf - y0);
    const a = grid[y0 * period + x0];
    const b = grid[y0 * period + x1];
    const c = grid[y1 * period + x0];
    const d = grid[y1 * period + x1];
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  };
}

export function makeFbm(
  seed: number,
  basePeriod: number,
  octaves = 4,
): (u: number, v: number) => number {
  const layers: Array<{ n: (x: number, y: number) => number; p: number; amp: number }> = [];
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const p = basePeriod << i;
    const amp = Math.pow(0.5, i);
    layers.push({ n: makeToroidalNoise(seed + i * 977, p), p, amp });
    norm += amp;
  }
  return (u: number, v: number) => {
    let sum = 0;
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      sum += l.n(u * l.p, v * l.p) * l.amp;
    }
    return sum / norm;
  };
}

export function makeVoronoi(
  seed: number,
  count: number,
): (u: number, v: number) => { d1: number; d2: number; edge: number; id: number } {
  const rng = mulberry32(seed);
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < count; i++) {
    pts.push([rng(), rng(), rng()]);
  }
  return (u: number, v: number) => {
    let d1 = 9;
    let d2 = 9;
    let id = 0;
    for (let i = 0; i < pts.length; i++) {
      let dx = Math.abs(u - pts[i][0]);
      if (dx > 0.5) dx = 1 - dx;
      let dy = Math.abs(v - pts[i][1]);
      if (dy > 0.5) dy = 1 - dy;
      const d = Math.hypot(dx, dy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = pts[i][2];
      } else if (d < d2) {
        d2 = d;
      }
    }
    return { d1, d2, edge: d2 - d1, id };
  };
}

// -----------------------------------------------------------------------------
// HiDPI Canvas Creation & Painterly Primitives
// -----------------------------------------------------------------------------

export function createArtCanvas(
  logicalW: number,
  logicalH: number,
  dpr = 2,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(logicalW * dpr));
  canvas.height = Math.max(1, Math.round(logicalH * dpr));
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return { canvas, ctx };
}

export function polyPath(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<[number, number]>): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

export function fillAndInk(
  ctx: CanvasRenderingContext2D,
  fill: string | CanvasGradient | CanvasPattern,
  inkColor = '#1a1216',
  lineWidth = 1.25,
): void {
  ctx.fillStyle = fill;
  ctx.fill();
  if (lineWidth > 0) {
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/**
 * Fill a polygon with a warm top-left sunlit to cool slate-violet shadow gradient,
 * optional warm top-left rim edge, and selective dark-umber contour ink.
 */
export function drawPainterlyGradientPoly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<[number, number]>,
  baseHex: string,
  inkColor = '#1a1216',
  lineWidth = 1.2,
  opts?: { highlightHex?: string; shadowHex?: string; rimAlpha?: number },
): void {
  if (pts.length < 3) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [px, py] of pts) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  const g = ctx.createLinearGradient(minX, minY, maxX, maxY);
  g.addColorStop(0, opts?.highlightHex ?? litColor(baseHex, 'top'));
  g.addColorStop(0.42, baseHex);
  g.addColorStop(1, opts?.shadowHex ?? litColor(baseHex, 'right'));
  polyPath(ctx, pts);
  fillAndInk(ctx, g, inkColor, lineWidth);

  const rimAlpha = opts?.rimAlpha ?? 0.35;
  if (rimAlpha > 0) {
    ctx.save();
    polyPath(ctx, pts);
    ctx.clip();
    ctx.strokeStyle = rgba(opts?.highlightHex ?? '#fff2d0', rimAlpha);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pts[0][0] + 0.6, pts[0][1] + 0.6);
    const half = Math.max(2, Math.floor(pts.length * 0.45));
    for (let i = 1; i < half; i++) {
      ctx.lineTo(pts[i][0] + 0.6, pts[i][1] + 0.6);
    }
    ctx.stroke();
    ctx.restore();
  }
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function drawContactShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  alpha = 0.42,
  tint = '#0c0910',
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, Math.max(0.15, ry / Math.max(1, rx)));
  const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
  g.addColorStop(0, rgba(tint, alpha));
  g.addColorStop(0.55, rgba(tint, alpha * 0.55));
  g.addColorStop(1, rgba(tint, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export type GroundYardStyle = 'natural' | 'dirt_yard' | 'stone_plaza' | 'rock_apron';

/**
 * Integrated biome-matched earth/moss/snow/ash blending patch beneath structures,
 * statues, ruins, and mountains so objects feel rooted into the terrain rather
 * than floating over a dark centered oval saucer.
 */
export function drawGroundApron(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  biome: BiomeArtTheme,
  seed: number,
  opts?: {
    tufts?: boolean;
    pebbles?: boolean;
    intensity?: number;
    yardStyle?: GroundYardStyle;
    castShadow?: boolean;
  },
): void {
  const rng = mulberry32(seed);
  const intensity = opts?.intensity ?? 0.65;
  const yardStyle: GroundYardStyle = opts?.yardStyle ?? 'natural';

  // Soft directional southeast ambient shadow (never a dark centered saucer)
  if (opts?.castShadow !== false) {
    ctx.save();
    ctx.translate(cx + rx * 0.16, cy + ry * 0.14);
    ctx.scale(1, Math.max(0.2, (ry * 0.92) / Math.max(1, rx * 0.92)));
    const sg = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx * 0.92);
    sg.addColorStop(0, rgba(biome.shadowTint, 0.28 * intensity));
    sg.addColorStop(0.55, rgba(biome.shadowTint, 0.14 * intensity));
    sg.addColorStop(1, rgba(biome.shadowTint, 0));
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(0, 0, rx * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Multi-lobe organic biome-blended base patch fading smoothly to 0 alpha
  const lobes = 5;
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + rng() * 0.7;
    const ox = i === 0 ? 0 : Math.cos(a) * rx * (0.24 + rng() * 0.14);
    const oy = i === 0 ? 0 : Math.sin(a) * ry * (0.22 + rng() * 0.14);
    const lrx = rx * (i === 0 ? 0.92 : 0.48 + rng() * 0.22);
    const lry = ry * (i === 0 ? 0.92 : 0.50 + rng() * 0.22);
    ctx.save();
    ctx.translate(cx + ox, cy + oy);
    ctx.scale(1, Math.max(0.2, lry / Math.max(1, lrx)));
    const coreTone =
      yardStyle === 'dirt_yard'
        ? mixHex(biome.groundBase, biome.roadDirt, 0.55)
        : yardStyle === 'stone_plaza'
          ? mixHex(biome.groundBase, biome.roadCobble, 0.42)
          : yardStyle === 'rock_apron'
            ? mixHex(biome.groundBase, biome.rockBase, 0.52)
            : i % 2 === 0
              ? biome.groundBase
              : mixHex(biome.groundBase, biome.groundLight, 0.45);
    const g = ctx.createRadialGradient(0, 0, lrx * 0.12, 0, 0, lrx);
    g.addColorStop(0, rgba(coreTone, (i === 0 ? 0.62 : 0.42) * intensity));
    g.addColorStop(0.55, rgba(mixHex(coreTone, biome.groundBase, 0.5), 0.30 * intensity));
    g.addColorStop(1, rgba(biome.groundBase, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, lrx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Painterly curved brush dabs matching terrainArt.ts texture language
  const dabCount = yardStyle === 'natural' ? 8 : 11;
  for (let i = 0; i < dabCount; i++) {
    const a = rng() * Math.PI * 2;
    const dist = 0.25 + rng() * 0.55;
    const dx = cx + Math.cos(a) * rx * dist;
    const dy = cy + Math.sin(a) * ry * dist;
    const len = 5 + rng() * 7;
    ctx.save();
    ctx.strokeStyle = rgba(
      i % 3 === 0 ? biome.groundLight : i % 3 === 1 ? biome.groundDark : biome.mossColor,
      0.24 * intensity,
    );
    ctx.lineWidth = 1.6 + rng() * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(dx - len * 0.5, dy);
    ctx.quadraticCurveTo(dx, dy + (rng() - 0.5) * 3.5, dx + len * 0.5, dy + (rng() - 0.5) * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Yard surface treatment (compacted earth forecourt or irregular flagstones)
  if (yardStyle === 'dirt_yard' || yardStyle === 'stone_plaza') {
    const pathTone =
      yardStyle === 'dirt_yard'
        ? mixHex(biome.groundBase, biome.roadDirt, 0.62)
        : mixHex(biome.groundBase, biome.roadCobble, 0.48);
    ctx.save();
    ctx.translate(cx, cy + ry * 0.34);
    ctx.scale(1, Math.max(0.28, (ry * 0.62) / Math.max(1, rx * 0.54)));
    const pg = ctx.createRadialGradient(0, 0, rx * 0.06, 0, 0, rx * 0.54);
    pg.addColorStop(0, rgba(pathTone, 0.58 * intensity));
    pg.addColorStop(0.65, rgba(pathTone, 0.28 * intensity));
    pg.addColorStop(1, rgba(pathTone, 0));
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(0, 0, rx * 0.54, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (yardStyle === 'stone_plaza') {
      const stoneCount = 7 + Math.floor(rng() * 5);
      for (let i = 0; i < stoneCount; i++) {
        const a = rng() * Math.PI * 2;
        const dist = 0.14 + rng() * 0.42;
        const sx = cx + Math.cos(a) * rx * dist;
        const sy = cy + ry * 0.18 + Math.sin(a) * ry * dist * 0.72;
        const sw = 4.2 + rng() * 4.2;
        const sh = 2.0 + rng() * 1.8;
        ctx.beginPath();
        ctx.ellipse(sx, sy, sw, sh, (rng() - 0.5) * 0.3, 0, Math.PI * 2);
        fillAndInk(
          ctx,
          i % 3 === 0 ? biome.ruinLight : i % 3 === 1 ? biome.ruinBase : biome.roadCobble,
          rgba(biome.roadCobbleMortar, 0.48),
          0.5,
        );
      }
    }
  } else if (yardStyle === 'rock_apron') {
    const spurCount = 5;
    for (let i = 0; i < spurCount; i++) {
      const a = (i / spurCount) * Math.PI * 2 + rng() * 0.5;
      const sx = cx + Math.cos(a) * rx * (0.42 + rng() * 0.25);
      const sy = cy + Math.sin(a) * ry * (0.35 + rng() * 0.28);
      ctx.beginPath();
      ctx.ellipse(sx, sy, 6 + rng() * 6, 2.5 + rng() * 2.2, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = rgba(mixHex(biome.rockBase, biome.groundBase, 0.48), 0.42 * intensity);
      ctx.fill();
    }
  }

  if (opts?.pebbles !== false) {
    const pCount = Math.floor(4 + rng() * 5);
    for (let i = 0; i < pCount; i++) {
      const a = rng() * Math.PI * 2;
      const dist = 0.45 + rng() * 0.42;
      const px = cx + Math.cos(a) * rx * dist;
      const py = cy + Math.sin(a) * ry * dist;
      const pr = 1.6 + rng() * 2.4;
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 1.25, pr * 0.68, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
      fillAndInk(
        ctx,
        i % 2 === 0 ? biome.rockLight : biome.rockBase,
        rgba(biome.inkColor, 0.44),
        0.5,
      );
    }
  }
  if (opts?.tufts && biome.key !== 'lava' && biome.key !== 'sand') {
    const tCount = Math.floor(4 + rng() * 5);
    for (let i = 0; i < tCount; i++) {
      const a = (i / tCount) * Math.PI * 2 + (rng() - 0.5) * 0.6;
      const dist = 0.52 + rng() * 0.36;
      const tx = cx + Math.cos(a) * rx * dist;
      const ty = cy + Math.sin(a) * ry * dist;
      for (let b = -1; b <= 1; b++) {
        ctx.beginPath();
        ctx.moveTo(tx + b * 1.8, ty);
        ctx.quadraticCurveTo(tx + b * 4.2, ty - 4.5, tx + b * 6, ty - 6 - rng() * 3);
        ctx.strokeStyle = b === 0 ? biome.foliageLight : biome.mossColor;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
  }
}

/**
 * Scalloped terrain-bleed skirt drawn AFTER mountain crags, cliffs, mesas, and
 * rocky outcrops so the lower 22–34% melts organically into the map surface.
 */
export function drawTerrainBlendSkirt(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  height: number,
  biome: BiomeArtTheme,
  seed: number,
  opts?: { reachPct?: number; intensity?: number },
): void {
  const rng = mulberry32(seed);
  const reachPct = clamp(opts?.reachPct ?? 0.28, 0.16, 0.42);
  const intensity = opts?.intensity ?? 0.9;
  const hw = width * 0.54;
  const skirtH = Math.max(10, height * reachPct);
  const topY = baseY - skirtH;

  // Determine biome-matched skirt hues (snowdrifts, sand tongues, ash, moss/grass)
  const skirtMain =
    biome.key === 'snow'
      ? '#dce6ee'
      : biome.key === 'sand'
        ? '#d9a85e'
        : biome.key === 'lava'
          ? '#3b2c2a'
          : mixHex(biome.groundBase, biome.mossColor, 0.35);
  const skirtLight =
    biome.key === 'snow'
      ? '#eef5fa'
      : biome.key === 'sand'
        ? '#efc782'
        : biome.key === 'lava'
          ? '#593d35'
          : biome.groundLight;
  const skirtDark =
    biome.key === 'snow'
      ? '#9fb4c7'
      : biome.key === 'sand'
        ? '#a87638'
        : biome.key === 'lava'
          ? '#1e1615'
          : mixHex(biome.groundDark, biome.shadowTint, 0.32);

  // Scalloped vertical fade polygon climbing lower rock crevices
  const segs = 10;
  const ridgePts: Array<[number, number]> = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = lerp(cx - hw, cx + hw, t);
    const arch = Math.sin(t * Math.PI);
    const climb = (0.35 + arch * 0.65) * (0.55 + rng() * 0.65);
    ridgePts.push([x, baseY - skirtH * climb]);
  }
  const poly: Array<[number, number]> = [
    ...ridgePts,
    [cx + hw * 1.06, baseY + 5],
    [cx - hw * 1.06, baseY + 5],
  ];

  ctx.save();
  polyPath(ctx, poly);
  const g = ctx.createLinearGradient(cx, topY, cx, baseY + 6);
  g.addColorStop(0, rgba(skirtMain, 0));
  g.addColorStop(0.32, rgba(skirtLight, 0.42 * intensity));
  g.addColorStop(0.68, rgba(skirtMain, 0.78 * intensity));
  g.addColorStop(0.9, rgba(skirtDark, 0.46 * intensity));
  g.addColorStop(1, rgba(skirtMain, 0));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  // Upward-creeping biome tendrils (mossy shoulders, snowdrifts, sand ripples, ash cracks)
  const tendrilCount = biome.key === 'snow' || biome.key === 'sand' ? 4 : 5;
  for (let i = 0; i < tendrilCount; i++) {
    const t = (i + 0.5) / tendrilCount + (rng() - 0.5) * 0.14;
    const tx = lerp(cx - hw * 0.76, cx + hw * 0.76, clamp(t, 0.08, 0.92));
    const th = skirtH * (0.45 + rng() * 0.55);
    const tw = 9 + rng() * 10;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tx - tw, baseY + 2);
    ctx.quadraticCurveTo(tx - tw * 0.35, baseY - th * 0.72, tx, baseY - th);
    ctx.quadraticCurveTo(tx + tw * 0.38, baseY - th * 0.6, tx + tw, baseY + 2);
    ctx.closePath();
    const tg = ctx.createLinearGradient(tx, baseY - th, tx, baseY + 3);
    tg.addColorStop(0, rgba(skirtLight, 0.08 * intensity));
    tg.addColorStop(0.45, rgba(skirtLight, 0.46 * intensity));
    tg.addColorStop(0.85, rgba(skirtMain, 0.62 * intensity));
    tg.addColorStop(1, rgba(skirtMain, 0));
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.restore();

    if (biome.key === 'lava' && i % 2 === 0) {
      ctx.strokeStyle = rgba('#ff6e24', 0.42 * intensity);
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(tx - 2, baseY - th * 0.65);
      ctx.lineTo(tx + 3, baseY - th * 0.2);
      ctx.lineTo(tx - 1, baseY + 1);
      ctx.stroke();
    } else if (biome.key === 'sand') {
      ctx.strokeStyle = rgba('#f7dc9c', 0.4 * intensity);
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(tx - tw * 0.65, baseY - th * 0.28);
      ctx.quadraticCurveTo(tx, baseY - th * 0.42, tx + tw * 0.65, baseY - th * 0.22);
      ctx.stroke();
    }
  }
}

/**
 * Overlapping foreground tufts, pebbles, moss puffs, snowbanks, or sand wisps
 * painted LAST over the bottom seam of mountains, dwellings, towns, and ruins.
 */
export function drawForegroundGroundWrap(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  biome: BiomeArtTheme,
  seed: number,
  opts?: { density?: number; includeScrub?: boolean },
): void {
  const rng = mulberry32(seed);
  const density = opts?.density ?? 1;
  const hw = width * 0.5;
  const count = Math.max(4, Math.round((width / 14) * density));

  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count + (rng() - 0.5) * (0.65 / count);
    const x = lerp(cx - hw, cx + hw, clamp(t, 0.02, 0.98));
    const y = baseY - 2 + (rng() - 0.35) * 6;

    if (biome.key === 'snow') {
      const rx = 5 + rng() * 7;
      const ry = 2.4 + rng() * 2.4;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, (rng() - 0.5) * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(240,247,252,0.88)' : 'rgba(202,218,232,0.82)';
      ctx.fill();
      ctx.strokeStyle = rgba(biome.inkColor, 0.2);
      ctx.lineWidth = 0.6;
      ctx.stroke();
    } else if (biome.key === 'sand') {
      ctx.beginPath();
      ctx.ellipse(x, y, 6 + rng() * 8, 2.0 + rng() * 2.0, (rng() - 0.5) * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = rgba(i % 2 === 0 ? '#e8bd76' : '#c9944c', 0.65);
      ctx.fill();
      if (i % 4 === 0) {
        ctx.beginPath();
        ctx.ellipse(x + 2, y + 1, 2.2 + rng() * 2.2, 1.3 + rng() * 1.1, 0, 0, Math.PI * 2);
        fillAndInk(ctx, biome.rockBase, rgba(biome.inkColor, 0.45), 0.5);
      }
    } else if (biome.key === 'lava') {
      const r = 2.4 + rng() * 3.4;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.3, r * 0.72, (rng() - 0.5) * 0.35, 0, Math.PI * 2);
      fillAndInk(
        ctx,
        i % 3 === 0 ? biome.rockLight : biome.rockDark,
        rgba(biome.inkColor, 0.55),
        0.55,
      );
      if (i % 5 === 0) {
        ctx.fillStyle = 'rgba(255, 118, 36, 0.52)';
        ctx.beginPath();
        ctx.arc(x, y - 0.5, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Overlapping biome stone/moss mound or grass blade cluster
      if (i % 3 === 0) {
        const pr = 2.2 + rng() * 3.0;
        ctx.beginPath();
        ctx.ellipse(x, y + 0.5, pr * 1.3, pr * 0.68, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
        fillAndInk(ctx, i % 2 === 0 ? biome.rockLight : biome.rockBase, rgba(biome.inkColor, 0.48), 0.55);
      } else {
        if (biome.key === 'grass' || biome.key === 'swamp' || biome.key === 'cursed' || biome.key === 'rough') {
          ctx.beginPath();
          ctx.ellipse(x, y + 1, 5.2 + rng() * 3.5, 2.5 + rng() * 1.4, 0, 0, Math.PI * 2);
          ctx.fillStyle = rgba(biome.mossColor, 0.58);
          ctx.fill();
        }
        for (let b = -1; b <= 1; b++) {
          const bh = 4.5 + rng() * 4.2 + (opts?.includeScrub && i % 4 === 1 ? 2.5 : 0);
          ctx.beginPath();
          ctx.moveTo(x + b * 1.6, y + 1);
          ctx.quadraticCurveTo(x + b * 3.4, y - bh * 0.55, x + b * 4.6 + (rng() - 0.5) * 1.5, y - bh);
          ctx.strokeStyle = b === 0 ? biome.foliageLight : biome.foliageBase;
          ctx.lineWidth = 1.25;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }
    }
  }
}

/**
 * Irregular stepped stone/fieldstone foundation terrace slightly wider than a
 * building so structures feel physically excavated and built upon the ground.
 * Intentionally omits a hard bottom cutout outline.
 */
export function drawEmbeddedFoundation(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  wx: number,
  wy: number,
  plinthH: number,
  biome: BiomeArtTheme,
  stoneColor: string,
  seed: number,
  opts?: { entrancePath?: boolean; stoopWidth?: number },
): void {
  const rng = mulberry32(seed);
  const fx = (wx + 8) * 0.5;
  const fy = (wy + 6) * 0.22;
  const h = Math.max(4, plinthH);

  // Subtle dirt/mortar bedding skirt around the foundation foot
  ctx.save();
  ctx.translate(cx, baseY + 1);
  ctx.scale(1, Math.max(0.24, (fy * 1.5) / Math.max(1, fx * 1.18)));
  const bg = ctx.createRadialGradient(0, 0, fx * 0.35, 0, 0, fx * 1.18);
  bg.addColorStop(0, rgba(mixHex(biome.groundDark, biome.shadowTint, 0.28), 0.52));
  bg.addColorStop(0.7, rgba(biome.groundBase, 0.24));
  bg.addColorStop(1, rgba(biome.groundBase, 0));
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(0, 0, fx * 1.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Optional worn approach path tapering forward (+y) into terrain
  if (opts?.entrancePath !== false) {
    const sw = opts?.stoopWidth ?? Math.max(10, wx * 0.26);
    const pGrad = ctx.createLinearGradient(cx, baseY - 2, cx, baseY + 13);
    pGrad.addColorStop(0, rgba(mixHex(stoneColor, biome.roadCobble, 0.5), 0.85));
    pGrad.addColorStop(0.55, rgba(mixHex(biome.roadDirt, biome.groundBase, 0.35), 0.52));
    pGrad.addColorStop(1, rgba(biome.groundBase, 0));
    polyPath(ctx, [
      [cx - sw * 0.72, baseY - 1],
      [cx + sw * 0.72, baseY - 1],
      [cx + sw * 1.18, baseY + 13],
      [cx - sw * 1.18, baseY + 13],
    ]);
    ctx.fillStyle = pGrad;
    ctx.fill();
    // 2 flat stepping flagstones at entrance stoop
    for (let s = 0; s < 2; s++) {
      ctx.beginPath();
      ctx.ellipse(cx + (s === 0 ? -2 : 2.5), baseY + 2 + s * 4.2, sw * (0.48 - s * 0.1), 2.1, (rng() - 0.5) * 0.2, 0, Math.PI * 2);
      fillAndInk(ctx, mixHex(stoneColor, biome.ruinLight, 0.28), rgba(biome.inkColor, 0.38), 0.55);
    }
  }

  // Stepped isometric masonry terrace (left sunlit, right cool shaded, open bottom)
  const pLeft: [number, number] = [cx - fx, baseY - fy];
  const pBot: [number, number] = [cx, baseY + 2];
  const pRight: [number, number] = [cx + fx, baseY - fy];
  const pBack: [number, number] = [cx, baseY - fy * 2];

  const tLeft: [number, number] = [pLeft[0], pLeft[1] - h];
  const tBot: [number, number] = [pBot[0], pBot[1] - h];
  const tRight: [number, number] = [pRight[0], pRight[1] - h];
  const tBack: [number, number] = [pBack[0], pBack[1] - h];

  // Top stone terrace face
  polyPath(ctx, [tLeft, tBot, tRight, tBack]);
  ctx.fillStyle = mixHex(stoneColor, biome.groundLight, 0.16);
  ctx.fill();

  // Left sunlit face with rising soil dampness
  const lg = ctx.createLinearGradient(pLeft[0], tLeft[1], pBot[0], pBot[1]);
  lg.addColorStop(0, litColor(stoneColor, 'left'));
  lg.addColorStop(0.62, stoneColor);
  lg.addColorStop(1, mixHex(stoneColor, biome.groundDark, 0.52));
  polyPath(ctx, [pLeft, pBot, tBot, tLeft]);
  ctx.fillStyle = lg;
  ctx.fill();

  // Right shaded face with rising soil dampness
  const rg = ctx.createLinearGradient(pBot[0], tBot[1], pRight[0], pRight[1]);
  rg.addColorStop(0, litColor(stoneColor, 'right'));
  rg.addColorStop(0.6, shadeHex(stoneColor, 0.68));
  rg.addColorStop(1, mixHex(biome.groundDark, biome.shadowTint, 0.45));
  polyPath(ctx, [pBot, pRight, tRight, tBot]);
  ctx.fillStyle = rg;
  ctx.fill();

  // Individual fieldstone joint strokes across front faces
  ctx.strokeStyle = rgba(biome.inkColor, 0.34);
  ctx.lineWidth = 0.7;
  for (let i = 1; i <= 4; i++) {
    const t = i / 5;
    const lx = lerp(pLeft[0], pBot[0], t);
    const ly = lerp(pLeft[1], pBot[1], t);
    ctx.beginPath();
    ctx.moveTo(lx, ly - h + 0.5);
    ctx.lineTo(lx, ly - 1.5);
    ctx.stroke();

    const rx2 = lerp(pBot[0], pRight[0], t);
    const ry2 = lerp(pBot[1], pRight[1], t);
    ctx.beginPath();
    ctx.moveTo(rx2, ry2 - h + 0.5);
    ctx.lineTo(rx2, ry2 - 1.5);
    ctx.stroke();
  }

  // Ink ONLY top perimeter and vertical corners — NO hard bottom cutout line!
  ctx.strokeStyle = rgba(biome.inkColor, 0.68);
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(pLeft[0], pLeft[1] - 1);
  ctx.lineTo(tLeft[0], tLeft[1]);
  ctx.lineTo(tBot[0], tBot[1]);
  ctx.lineTo(tRight[0], tRight[1]);
  ctx.lineTo(pRight[0], pRight[1] - 1);
  ctx.moveTo(tBot[0], tBot[1]);
  ctx.lineTo(pBot[0], pBot[1] - 1);
  ctx.stroke();

  // Mossy corner stones tucking terrace flanks into terrain
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1;
    const sx = cx + side * fx * (0.48 + rng() * 0.48);
    const sy = baseY - fy * (0.15 + rng() * 0.65) + 1.5;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 3.0 + rng() * 2.5, 1.8 + rng() * 1.1, (rng() - 0.5) * 0.3, 0, Math.PI * 2);
    fillAndInk(ctx, mixHex(stoneColor, biome.mossColor, 0.25), rgba(biome.inkColor, 0.38), 0.5);
  }
}

/**
 * Adds subtle biome-reactive weathering along pitched roofs and eaves:
 * drifted snow + icicles on snow, clinging moss on grass/swamp, sand dust on
 * sand, and warm ash/ember highlights on lava.
 */
export function drawRoofBiomeWeathering(
  ctx: CanvasRenderingContext2D,
  ridgePts: ReadonlyArray<[number, number]>,
  eavePts: ReadonlyArray<[number, number]>,
  biome: BiomeArtTheme,
  seed: number,
): void {
  if (ridgePts.length === 0 || eavePts.length < 2) return;
  const rng = mulberry32(seed);
  if (biome.key === 'snow') {
    ctx.save();
    ctx.strokeStyle = 'rgba(242, 248, 255, 0.9)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(eavePts[0][0], eavePts[0][1] - 1);
    for (const p of ridgePts) ctx.lineTo(p[0], p[1] + 0.5);
    ctx.lineTo(eavePts[eavePts.length - 1][0], eavePts[eavePts.length - 1][1] - 1);
    ctx.stroke();

    // Small glistening snow puffs along eave line
    for (let i = 0; i < eavePts.length - 1; i++) {
      const a = eavePts[i];
      const b = eavePts[i + 1];
      const steps = 3;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = lerp(a[0], b[0], t);
        const py = lerp(a[1], b[1], t);
        ctx.fillStyle = 'rgba(235, 245, 255, 0.85)';
        ctx.beginPath();
        ctx.ellipse(px, py, 3.2 + rng() * 2.2, 1.8 + rng() * 1.1, 0, 0, Math.PI * 2);
        ctx.fill();
        if (rng() > 0.55) {
          ctx.fillStyle = 'rgba(186, 224, 245, 0.78)';
          ctx.beginPath();
          ctx.moveTo(px - 1, py + 1);
          ctx.lineTo(px + 1, py + 1);
          ctx.lineTo(px, py + 4 + rng() * 3);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.restore();
  } else if (biome.key === 'grass' || biome.key === 'swamp' || biome.key === 'cursed') {
    const mossCol = biome.key === 'swamp' ? '#567834' : biome.key === 'cursed' ? '#3d5c4c' : '#5e8034';
    for (let i = 0; i < eavePts.length - 1; i++) {
      const a = eavePts[i];
      const b = eavePts[i + 1];
      for (let s = 0; s < 3; s++) {
        const t = 0.15 + rng() * 0.7;
        const px = lerp(a[0], b[0], t);
        const py = lerp(a[1], b[1], t) - rng() * 4;
        ctx.fillStyle = rgba(mossCol, biome.key === 'swamp' ? 0.65 : 0.42);
        ctx.beginPath();
        ctx.ellipse(px, py, 3.5 + rng() * 3.0, 1.8 + rng() * 1.4, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (biome.key === 'sand') {
    ctx.save();
    ctx.strokeStyle = 'rgba(235, 198, 132, 0.42)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eavePts[0][0], eavePts[0][1] - 1);
    for (const p of ridgePts) ctx.lineTo(p[0], p[1] + 1);
    ctx.stroke();
    ctx.restore();
  } else if (biome.key === 'lava') {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 122, 42, 0.34)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(eavePts[0][0], eavePts[0][1]);
    ctx.lineTo(eavePts[eavePts.length - 1][0], eavePts[eavePts.length - 1][1]);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawCrossHatch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  spacing = 5,
  alpha = 0.22,
  inkColor = '#120d14',
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = rgba(inkColor, alpha);
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  for (let d = -h; d < w + h; d += spacing) {
    ctx.moveTo(x + d, y);
    ctx.lineTo(x + d - h * 0.6, y + h);
  }
  ctx.stroke();
  ctx.restore();
}

/** Draw subtle hand-painted stone masonry courses inside the current clip region. */
export function drawStoneMasonry(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  base: string,
  ink: string,
  seed: number,
  courseH = 7,
  blockW = 11,
): void {
  const rng = mulberry32(seed);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  let row = 0;
  for (let ry = y; ry < y + h; ry += courseH) {
    const offset = (row % 2) * (blockW * 0.5);
    for (let rx = x - blockW; rx < x + w + blockW; rx += blockW) {
      const bx = rx + offset + (rng() - 0.5) * 1.4;
      const bw = blockW - 0.6;
      const tone = (rng() - 0.5) * 0.2;
      const col = tone >= 0 ? mixHex(base, '#fff3d6', tone) : shadeHex(base, 1 + tone);
      ctx.fillStyle = col;
      ctx.fillRect(bx, ry, bw, courseH - 0.4);
      ctx.strokeStyle = rgba(ink, 0.22);
      ctx.lineWidth = 0.55;
      ctx.strokeRect(bx, ry, bw, courseH - 0.4);
    }
    row++;
  }
  ctx.restore();
}

/** Subtle organic paper/canvas grain brushed over a finished sprite. */
export function applySubtleGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  alpha = 0.045,
): void {
  const rng = mulberry32(seed);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const count = Math.min(280, Math.floor((w * h) / 44));
  for (let i = 0; i < count; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 0.6 + rng() * 1.5;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,244,220,${alpha})` : `rgba(18,12,24,${alpha})`;
    ctx.fillRect(x, y, r, r);
  }
  ctx.restore();
}

/** Painterly layered leaf/needle canopy mass with dappled warm crown & selective ink. */
export function drawFoliageCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  theme: { light: string; base: string; dark: string; ink: string; accent?: string },
  seed: number,
  lobes = 11,
): void {
  const rng = mulberry32(seed);
  const under: Array<{ x: number; y: number; r: number }> = [];
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + (rng() - 0.5) * 0.5;
    const d = 0.34 + rng() * 0.42;
    under.push({
      x: cx + Math.cos(a) * rx * d,
      y: cy + Math.sin(a) * ry * d + ry * 0.05,
      r: Math.min(rx, ry) * (0.36 + rng() * 0.28),
    });
  }
  // Core mass so canopies never show holes
  under.push({ x: cx, y: cy, r: Math.min(rx, ry) * 0.54 });

  // Soft dark-umber outer halo ink (never chunky black circles)
  ctx.fillStyle = rgba(theme.ink, 0.78);
  for (const l of under) {
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r + 1.0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Deep under-canopy ambient occlusion
  const sg = ctx.createRadialGradient(cx - rx * 0.25, cy - ry * 0.3, rx * 0.1, cx, cy + ry * 0.2, Math.max(rx, ry) * 1.1);
  sg.addColorStop(0, theme.base);
  sg.addColorStop(0.65, theme.dark);
  sg.addColorStop(1, mixHex(theme.dark, theme.ink, 0.45));
  ctx.fillStyle = sg;
  for (const l of under) {
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Midtone dappled leaf clusters
  for (let i = 0; i < under.length; i++) {
    const l = under[i];
    if (l.y > cy + ry * 0.28 && rng() > 0.35) continue;
    ctx.fillStyle = i % 3 === 0 ? mixHex(theme.base, theme.dark, 0.3) : theme.base;
    ctx.beginPath();
    ctx.ellipse(
      l.x - l.r * 0.12,
      l.y - l.r * 0.16,
      l.r * (0.86 + rng() * 0.14),
      l.r * (0.72 + rng() * 0.16),
      (rng() - 0.5) * 0.7,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  // Warm top-left sunlit crown brushstrokes
  for (let i = 0; i < under.length; i++) {
    const l = under[i];
    if (l.x > cx + rx * 0.34 || l.y > cy + ry * 0.18) continue;
    ctx.fillStyle = mixHex(theme.light, '#fff3cf', 0.12);
    ctx.beginPath();
    ctx.ellipse(l.x - l.r * 0.24, l.y - l.r * 0.28, l.r * 0.58, l.r * 0.44, -0.35, 0, Math.PI * 2);
    ctx.fill();
    // Fine bright leaf highlight speck
    ctx.fillStyle = rgba(mixHex(theme.light, '#fff9e0', 0.5), 0.55);
    ctx.beginPath();
    ctx.ellipse(l.x - l.r * 0.34, l.y - l.r * 0.38, l.r * 0.26, l.r * 0.18, -0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  // Delicate leafy crescent ink arcs (selective, subtle)
  ctx.strokeStyle = rgba(theme.ink, 0.28);
  ctx.lineWidth = 0.7;
  for (let i = 0; i < Math.floor(lobes * 0.85); i++) {
    const l = under[i];
    ctx.beginPath();
    ctx.arc(l.x, l.y + 1, l.r * 0.72, 0.35 + rng() * 0.5, 1.9 + rng() * 0.6);
    ctx.stroke();
  }
  if (theme.accent) {
    const bCount = Math.floor(3 + rng() * 5);
    for (let i = 0; i < bCount; i++) {
      const a = rng() * Math.PI * 2;
      const d = rng() * 0.66;
      ctx.fillStyle = rgba(theme.accent, 0.85);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d - ry * 0.1, 1.1 + rng() * 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export const drawPainterlyFoliageMass = drawFoliageCluster;

/** Sculpted multi-faceted 9-13 vertex alpine/obsidian crag with strata, scree & organic snow. */
export function drawRockCrag(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  height: number,
  biome: BiomeArtTheme,
  seed: number,
  opts?: {
    snowCap?: boolean;
    lavaGlow?: boolean;
    sharp?: boolean;
    openBase?: boolean;
    foothillBlend?: boolean;
  },
): void {
  const rng = mulberry32(seed);
  const openBase = opts?.openBase !== false;
  const foothillBlend = opts?.foothillBlend !== false;
  const hw = width * 0.5;
  const peakX = cx + (rng() - 0.5) * width * 0.22;
  const peakY = baseY - height;
  const ridgeBias = (rng() - 0.4) * width * 0.1;

  // Build asymmetric craggy silhouette with gently flared foothill shoulders
  const l1x = cx - hw * (1.02 + rng() * 0.14);
  const l2x = cx - hw * (0.76 + rng() * 0.1);
  const l2y = baseY - height * (0.28 + rng() * 0.12);
  const l3x = cx - hw * (0.48 + rng() * 0.12);
  const l3y = baseY - height * (0.56 + rng() * 0.14);
  const l4x = lerp(l3x, peakX, 0.52) - rng() * 5;
  const l4y = lerp(l3y, peakY, 0.56) + (opts?.sharp ? -2 : 2);
  const pLeft: [number, number] = [peakX - (opts?.sharp ? 1.5 : hw * 0.11), peakY];
  const pRight: [number, number] = [peakX + (opts?.sharp ? 2.0 : hw * 0.14), peakY + (opts?.sharp ? 2 : 5)];
  const r4x = lerp(pRight[0], cx + hw * 0.5, 0.55) + rng() * 5;
  const r4y = lerp(pRight[1], baseY - height * 0.5, 0.5) - rng() * 4;
  const r3x = cx + hw * (0.52 + rng() * 0.14);
  const r3y = baseY - height * (0.46 + rng() * 0.16);
  const r2x = cx + hw * (0.82 + rng() * 0.12);
  const r2y = baseY - height * (0.2 + rng() * 0.12);
  const r1x = cx + hw * (1.04 + rng() * 0.12);

  const skyPts: Array<[number, number]> = [
    [l1x, baseY],
    [l2x, l2y],
    [l3x, l3y],
    [l4x, l4y],
    pLeft,
    pRight,
    [r4x, r4y],
    [r3x, r3y],
    [r2x, r2y],
    [r1x, baseY],
  ];
  const basePts: Array<[number, number]> = [
    ...skyPts,
    [cx + hw * 0.25, baseY + 3],
    [cx - hw * 0.3, baseY + 3],
  ];

  // Winding center ridge polyline
  const rm1: [number, number] = [lerp(peakX, cx, 0.3) + ridgeBias, lerp(peakY, baseY, 0.32)];
  const rm2: [number, number] = [lerp(peakX, cx, 0.65) - ridgeBias * 0.6, lerp(peakY, baseY, 0.66)];
  const rBot: [number, number] = [cx - hw * 0.08 + ridgeBias, baseY + 2];

  // Base fill (without stroking closed bottom edge)
  polyPath(ctx, basePts);
  ctx.fillStyle = biome.rockDark;
  ctx.fill();

  // Sunlit left face (gradient warm top-left -> rockBase)
  polyPath(ctx, [[l1x, baseY], [l2x, l2y], [l3x, l3y], [l4x, l4y], pLeft, rm1, rm2, rBot, [cx - hw * 0.3, baseY + 3]]);
  const lg = ctx.createLinearGradient(l3x, peakY, rm2[0], baseY);
  lg.addColorStop(0, mixHex(biome.rockLight, '#fff0d0', 0.18));
  lg.addColorStop(0.5, biome.rockLight);
  lg.addColorStop(1, biome.rockBase);
  ctx.fillStyle = lg;
  ctx.fill();

  // Secondary sunlit shoulder facet for true 3D planes
  polyPath(ctx, [[l2x, l2y], [l3x, l3y], rm1, [lerp(l2x, rm2[0], 0.52), lerp(l2y, rm2[1], 0.65)]]);
  ctx.fillStyle = rgba(mixHex(biome.rockBase, biome.rockDark, 0.45), 0.58);
  ctx.fill();

  // Highlight ledge ridges on left face
  ctx.strokeStyle = rgba(mixHex(biome.rockLight, '#fff5dc', 0.55), 0.48);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(l3x + 2, l3y + 2);
  ctx.lineTo(l4x + 2, l4y + 2);
  ctx.lineTo(pLeft[0] + 1, pLeft[1] + 2);
  ctx.stroke();

  // Cool violet-slate shaded right face
  polyPath(ctx, [pLeft, pRight, [r4x, r4y], [r3x, r3y], [r2x, r2y], [r1x, baseY], [cx + hw * 0.25, baseY + 3], rBot, rm2, rm1]);
  const rg = ctx.createLinearGradient(peakX, peakY, r1x, baseY);
  rg.addColorStop(0, litColor(biome.rockBase, 'right'));
  rg.addColorStop(0.58, biome.rockDark);
  rg.addColorStop(1, litColor(biome.rockDark, 'deep'));
  ctx.fillStyle = rg;
  ctx.fill();

  // Secondary lit buttress on right flank
  polyPath(ctx, [[r4x, r4y], [r3x, r3y], [lerp(rm2[0], r3x, 0.55), lerp(rm2[1], baseY, 0.5)], rm1]);
  ctx.fillStyle = rgba(biome.rockBase, 0.42);
  ctx.fill();

  // Fine ink cross-hatching inside deep right shadow
  ctx.save();
  polyPath(ctx, [pRight, [r4x, r4y], [r3x, r3y], [r2x, r2y], [r1x, baseY], rBot, rm2, rm1]);
  ctx.clip();
  drawCrossHatch(ctx, peakX - 6, peakY, hw * 1.15, height + 4, 5.5, 0.22, biome.inkColor);
  ctx.restore();

  // Stratified diagonal rock fissures & subtle fractures
  ctx.strokeStyle = rgba(biome.inkColor, 0.48);
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(l3x + 3, l3y + 7);
  ctx.lineTo(lerp(l3x, rm1[0], 0.72), lerp(l3y, rm1[1], 0.5) + 12);
  ctx.lineTo(lerp(l2x, rm2[0], 0.55), baseY - height * 0.14);
  ctx.moveTo(r3x - 4, r3y + 6);
  ctx.lineTo(lerp(rm2[0], r3x, 0.42), baseY - height * 0.18);
  ctx.moveTo(rm1[0], rm1[1]);
  ctx.lineTo(lerp(rm1[0], r2x, 0.48), lerp(rm1[1], r2y, 0.55));
  ctx.stroke();

  // Winding dark-umber center crest line (fades out gently near base)
  ctx.strokeStyle = rgba(biome.inkColor, 0.72);
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(pLeft[0], pLeft[1] + 1);
  ctx.lineTo(rm1[0], rm1[1]);
  ctx.lineTo(rm2[0], rm2[1]);
  ctx.lineTo(lerp(rm2[0], rBot[0], 0.65), lerp(rm2[1], rBot[1], 0.65));
  ctx.stroke();

  if (opts?.snowCap) {
    // Wind-drifted organic snowcap with sunlit cream-white left & cool blue-slate right
    polyPath(ctx, [
      pLeft,
      pRight,
      [lerp(pRight[0], r4x, 0.85), lerp(pRight[1], r4y, 0.88)],
      [rm1[0] + hw * 0.24, rm1[1] - height * 0.04],
      [rm1[0] + hw * 0.04, rm1[1] + height * 0.06],
      [rm1[0] - hw * 0.14, rm1[1] - height * 0.06],
      [l4x + 2, l4y + height * 0.06],
      [l3x + 5, l3y - 2],
    ]);
    const sg = ctx.createLinearGradient(l4x, peakY, rm1[0] + hw * 0.25, rm1[1] + 6);
    sg.addColorStop(0, '#f8fbff');
    sg.addColorStop(0.55, '#dce7f0');
    sg.addColorStop(1, '#98b2c7');
    fillAndInk(ctx, sg, rgba(biome.inkColor, 0.34), 0.75);
  }

  if (opts?.lavaGlow) {
    ctx.strokeStyle = rgba('#ff6a1a', 0.82);
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(pLeft[0] + 2, pLeft[1] + 4);
    ctx.lineTo(rm1[0] + 2, rm1[1]);
    ctx.lineTo(rm2[0] - 2, rm2[1] + 4);
    ctx.lineTo(rBot[0], baseY - 6);
    ctx.stroke();
    ctx.strokeStyle = '#ffd966';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Earth-to-rock foothill blend across bottom 26% so crags grow organically from terrain
  if (foothillBlend) {
    const earthTint =
      biome.key === 'snow'
        ? '#d8e4ee'
        : biome.key === 'sand'
          ? '#d6a458'
          : mixHex(biome.groundBase, biome.mossColor, 0.35);
    ctx.save();
    polyPath(ctx, basePts);
    ctx.clip();
    const bg = ctx.createLinearGradient(cx, baseY - height * 0.28, cx, baseY + 3);
    bg.addColorStop(0, rgba(earthTint, 0));
    bg.addColorStop(0.58, rgba(mixHex(biome.rockBase, earthTint, 0.55), 0.45));
    bg.addColorStop(1, rgba(earthTint, 0.82));
    ctx.fillStyle = bg;
    ctx.fillRect(l1x - 4, baseY - height * 0.3, r1x - l1x + 8, height * 0.36 + 6);
    ctx.restore();
  }

  // Scree & talus stones grounding the base into terrain
  for (let i = 0; i < 6; i++) {
    const sx = cx + (rng() - 0.5) * width * 0.92;
    const sy = baseY - 2 + (rng() - 0.5) * 6;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 3 + rng() * 5, 1.8 + rng() * 2.4, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
    fillAndInk(ctx, i % 2 === 0 ? biome.rockLight : biome.rockBase, rgba(biome.inkColor, 0.42), 0.55);
  }

  // Re-ink skyward & flank contour ONLY when openBase is true (no hard bottom cut!)
  ctx.strokeStyle = rgba(biome.inkColor, 0.84);
  ctx.lineWidth = 1.35;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (openBase) {
    ctx.moveTo(skyPts[0][0], skyPts[0][1]);
    for (let i = 1; i < skyPts.length; i++) {
      ctx.lineTo(skyPts[i][0], skyPts[i][1]);
    }
  } else {
    polyPath(ctx, basePts);
  }
  ctx.stroke();
}

/** Metallic shading gradient for armor, helmets, blades, and trim. */
export function metallicGrad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  base: string,
  highlight = '#ffffff',
  shadow = '#1c1824',
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, mixHex(base, highlight, 0.55));
  g.addColorStop(0.32, mixHex(base, highlight, 0.16));
  g.addColorStop(0.68, base);
  g.addColorStop(1, mixHex(shadeHex(base, 0.55), shadow, 0.45));
  return g;
}

/** Simple 3/4 isometric box helper for architecture, crates, altars, and plinths. */
export function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  bottomY: number,
  wx: number,
  wy: number,
  h: number,
  baseColor: string,
  inkColor = '#1a1216',
  lineWidth = 1.2,
  topOverride?: string,
  opts?: { grounded?: boolean; biome?: BiomeArtTheme; seed?: number },
): void {
  const fx = wx * 0.86;
  const fy = wx * 0.42;
  const bx = wy * 0.86;
  const by = wy * 0.42;

  const pBot: [number, number] = [cx, bottomY];
  const pLeft: [number, number] = [cx - bx, bottomY - by];
  const pRight: [number, number] = [cx + fx, bottomY - fy];
  const pBack: [number, number] = [cx + fx - bx, bottomY - fy - by];

  const tBot: [number, number] = [pBot[0], pBot[1] - h];
  const tLeft: [number, number] = [pLeft[0], pLeft[1] - h];
  const tRight: [number, number] = [pRight[0], pRight[1] - h];
  const tBack: [number, number] = [pBack[0], pBack[1] - h];

  const lg = ctx.createLinearGradient(pLeft[0], tLeft[1], pBot[0], pBot[1]);
  lg.addColorStop(0, litColor(baseColor, 'top'));
  lg.addColorStop(1, litColor(baseColor, 'left'));
  const rg = ctx.createLinearGradient(pBot[0], tBot[1], pRight[0], pRight[1]);
  rg.addColorStop(0, litColor(baseColor, 'right'));
  rg.addColorStop(1, litColor(baseColor, 'deep'));

  if (opts?.grounded) {
    // Left (sunlit) & right (cool shadow) faces filled cleanly with rising soil weathering
    polyPath(ctx, [pLeft, pBot, tBot, tLeft]);
    ctx.fillStyle = lg;
    ctx.fill();

    polyPath(ctx, [pBot, pRight, tRight, tBot]);
    ctx.fillStyle = rg;
    ctx.fill();

    if (opts.biome) {
      const soilTop = Math.min(tLeft[1], tRight[1]) + h * 0.72;
      const wg = ctx.createLinearGradient(cx, soilTop, cx, bottomY + 1);
      wg.addColorStop(0, rgba(opts.biome.groundDark, 0));
      wg.addColorStop(1, rgba(mixHex(opts.biome.groundDark, opts.biome.shadowTint, 0.3), 0.42));
      ctx.save();
      polyPath(ctx, [pLeft, pBot, pRight, tRight, tBot, tLeft]);
      ctx.clip();
      ctx.fillStyle = wg;
      ctx.fillRect(pLeft[0] - 2, soilTop, pRight[0] - pLeft[0] + 4, bottomY - soilTop + 4);
      ctx.restore();
    }

    // Top face
    polyPath(ctx, [tLeft, tBot, tRight, tBack]);
    fillAndInk(ctx, topOverride ?? litColor(baseColor, 'top'), inkColor, lineWidth);

    // Stroke vertical edges, top perimeter, and center crease — NO hard bottom V-cutout!
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pLeft[0], pLeft[1] - 1);
    ctx.lineTo(tLeft[0], tLeft[1]);
    ctx.lineTo(tBot[0], tBot[1]);
    ctx.lineTo(tRight[0], tRight[1]);
    ctx.lineTo(pRight[0], pRight[1] - 1);
    ctx.moveTo(tBot[0], tBot[1]);
    ctx.lineTo(pBot[0], pBot[1] - 1);
    ctx.stroke();
    return;
  }

  // Standard closed box (pickups, chests, floating crates, props)
  polyPath(ctx, [pLeft, pBot, tBot, tLeft]);
  fillAndInk(ctx, lg, inkColor, lineWidth);
  polyPath(ctx, [pBot, pRight, tRight, tBot]);
  fillAndInk(ctx, rg, inkColor, lineWidth);
  polyPath(ctx, [tLeft, tBot, tRight, tBack]);
  fillAndInk(ctx, topOverride ?? litColor(baseColor, 'top'), inkColor, lineWidth);
}
