// =============================================================================
// Chroniclz Adventure Art — Seamless Terrain, Splats, Roads, Bridges & Fog
// =============================================================================

import type { MapBridgeKind, RoadType } from '../../core/types';
import {
  clamp,
  createArtCanvas,
  fillAndInk,
  hashStr,
  hexToRgb,
  lerp,
  litColor,
  makeFbm,
  makeVoronoi,
  mixHex,
  mulberry32,
  polyPath,
  resolveBiomeTheme,
  rgba,
  shadeHex,
  smoothstep,
} from './painterlyCore';

const ATLAS_SIZE = 512;

/**
 * Generates a seamless 512x512 toroidal painterly terrain atlas (8x8 sub-tiles
 * in world space) with multi-octave noise, brush dabs, stone fissures, snow
 * ripples, magma veins, and water depth currents.
 */
export function renderProceduralTerrainAtlas(biomeKey: string): HTMLCanvasElement {
  const theme = resolveBiomeTheme(biomeKey);
  const seed = hashStr(`atlas:${theme.key}`);
  const rng = mulberry32(seed);
  const fbm = makeFbm(seed + 11, 4, 4);
  const fine = makeFbm(seed + 37, 16, 2);
  const vor = makeVoronoi(seed + 73, biomeKey === 'lava' ? 28 : biomeKey === 'rock' ? 32 : 18);

  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d')!;

  const baseRgb = hexToRgb(theme.groundBase);
  const lightRgb = hexToRgb(theme.groundLight);
  const darkRgb = hexToRgb(theme.groundDark);
  const accentRgb = hexToRgb(theme.groundAccent);
  const deepWater = biomeKey === 'water' ? hexToRgb(theme.waterDeep) : darkRgb;

  // Render at 256x256 and smoothly upscale to 512x512 for fast load + painterly brush softness
  const res = 256;
  const bufCanvas = document.createElement('canvas');
  bufCanvas.width = res;
  bufCanvas.height = res;
  const bCtx = bufCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(res, res);
  const bd = bImg.data;

  for (let y = 0; y < res; y++) {
    const v = y / res;
    for (let x = 0; x < res; x++) {
      const u = x / res;
      const n = fbm(u, v);
      const nf = fine(u, v);
      let r = baseRgb[0];
      let g = baseRgb[1];
      let b = baseRgb[2];

      if (biomeKey === 'grass') {
        const t = clamp((n - 0.25) / 0.52, 0, 1);
        r = lerp(darkRgb[0], lightRgb[0], t);
        g = lerp(darkRgb[1], lightRgb[1], t);
        b = lerp(darkRgb[2], lightRgb[2], t);
        const warm = clamp((nf - 0.52) * 1.4, 0, 0.35);
        r = lerp(r, accentRgb[0], warm);
        g = lerp(g, accentRgb[1], warm);
        b = lerp(b, accentRgb[2], warm);
      } else if (biomeKey === 'lava') {
        const wu = (u + (n - 0.5) * 0.14 + (nf - 0.5) * 0.04 + 1) % 1;
        const wv = (v + (nf - 0.5) * 0.14 + (n - 0.5) * 0.04 + 1) % 1;
        const vc = vor(wu, wv);
        const t = clamp(n * 0.65 + nf * 0.35, 0, 1);
        r = lerp(darkRgb[0], lightRgb[0], t * 0.85);
        g = lerp(darkRgb[1], lightRgb[1], t * 0.8);
        b = lerp(darkRgb[2], lightRgb[2], t * 0.78);
        // Dark obsidian plates with dim crimson seams & localized molten amber hotspots
        const hotspot = clamp((n - 0.52) / 0.3, 0, 1);
        if (vc.edge < 0.016) {
          const seam = clamp((0.016 - vc.edge) / 0.016, 0, 1);
          const molten = seam * hotspot;
          r = lerp(r, 110, seam * 0.48);
          g = lerp(g, 28, seam * 0.36);
          b = lerp(b, 16, seam * 0.25);
          if (molten > 0.08) {
            r = lerp(r, 255, molten * 0.92);
            g = lerp(g, 138, molten * 0.72);
            b = lerp(b, 32, molten * 0.38);
          }
        }
      } else if (biomeKey === 'water') {
        const wave = Math.sin((u * 6 + v * 2 + n * 1.8) * Math.PI * 2) * 0.5 + 0.5;
        const t = clamp(n * 0.65 + wave * 0.2 + nf * 0.15, 0, 1);
        r = lerp(deepWater[0], lightRgb[0], t * 0.75);
        g = lerp(deepWater[1], lightRgb[1], t * 0.75);
        b = lerp(deepWater[2], lightRgb[2], t * 0.75);
      } else if (biomeKey === 'snow') {
        const drift = Math.sin((u * 4 - v * 2 + n * 1.6) * Math.PI * 2) * 0.5 + 0.5;
        const t = clamp(n * 0.55 + drift * 0.3 + nf * 0.15, 0, 1);
        r = lerp(darkRgb[0], lightRgb[0], t);
        g = lerp(darkRgb[1], lightRgb[1], t);
        b = lerp(darkRgb[2], lightRgb[2], t);
      } else if (biomeKey === 'sand') {
        const ripple = Math.sin((v * 14 + n * 2.5) * Math.PI * 2) * 0.5 + 0.5;
        const t = clamp(n * 0.55 + ripple * 0.28 + nf * 0.17, 0, 1);
        r = lerp(darkRgb[0], lightRgb[0], t);
        g = lerp(darkRgb[1], lightRgb[1], t);
        b = lerp(darkRgb[2], lightRgb[2], t);
      } else if (biomeKey === 'cursed') {
        const t = clamp(n * 0.65 + nf * 0.35, 0, 1);
        r = lerp(darkRgb[0], lightRgb[0], t);
        g = lerp(darkRgb[1], lightRgb[1], t);
        b = lerp(darkRgb[2], lightRgb[2], t);
        const mist = clamp((nf - 0.6) * 1.6, 0, 0.28);
        r = lerp(r, accentRgb[0], mist);
        g = lerp(g, accentRgb[1], mist);
        b = lerp(b, accentRgb[2], mist);
      } else {
        const vc = vor(u, v);
        const crack = biomeKey === 'rock' || biomeKey === 'subterranean' ? clamp((0.02 - vc.edge) / 0.02, 0, 0.35) : 0;
        const t = clamp(n * 0.65 + nf * 0.35, 0, 1);
        r = lerp(darkRgb[0], lightRgb[0], t) * (1 - crack);
        g = lerp(darkRgb[1], lightRgb[1], t) * (1 - crack);
        b = lerp(darkRgb[2], lightRgb[2], t) * (1 - crack);
      }

      const dither = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 - 0.5) * 5;
      const idx = (y * res + x) * 4;
      bd[idx] = clamp(r + dither, 0, 255);
      bd[idx + 1] = clamp(g + dither, 0, 255);
      bd[idx + 2] = clamp(b + dither, 0, 255);
      bd[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(bufCanvas, 0, 0, ATLAS_SIZE, ATLAS_SIZE);

  // Seamless wrapped painterly brush dabs & organic ground micro-detail
  const stampWrapped = (fn: (ox: number, oy: number) => void, x: number, y: number) => {
    for (const dx of [-ATLAS_SIZE, 0, ATLAS_SIZE]) {
      for (const dy of [-ATLAS_SIZE, 0, ATLAS_SIZE]) {
        const px = x + dx;
        const py = y + dy;
        if (px < -40 || py < -40 || px > ATLAS_SIZE + 40 || py > ATLAS_SIZE + 40) continue;
        fn(px, py);
      }
    }
  };

  if (biomeKey === 'grass') {
    for (let i = 0; i < 420; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      const r = 4 + rng() * 14;
      const col = rng() > 0.45 ? theme.groundLight : rng() > 0.3 ? theme.groundDark : theme.groundAccent;
      stampWrapped((px, py) => {
        ctx.fillStyle = rgba(col, 0.14);
        ctx.beginPath();
        ctx.ellipse(px, py, r * 1.4, r * 0.7, (rng() - 0.5) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }, x, y);
    }
    // Delicate painted grass blades & occasional tiny meadow flecks
    for (let i = 0; i < 240; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      const col = rng() > 0.5 ? '#8d9b3b' : '#354516';
      stampWrapped((px, py) => {
        ctx.strokeStyle = rgba(col, 0.35);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(px - 2, py - 5, px - 4, py - 8);
        ctx.moveTo(px + 2, py);
        ctx.quadraticCurveTo(px + 4, py - 4, px + 6, py - 7);
        ctx.stroke();
      }, x, y);
    }
    for (let i = 0; i < 45; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      const col = rng() > 0.5 ? '#f5df8c' : rng() > 0.5 ? '#e8edf2' : '#d998a4';
      stampWrapped((px, py) => {
        ctx.fillStyle = rgba(col, 0.45);
        ctx.beginPath();
        ctx.arc(px, py, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }, x, y);
    }
  } else if (biomeKey === 'cursed') {
    // Wispy misty ground streaks & tiny mossy cracks
    for (let i = 0; i < 300; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      const r = 6 + rng() * 18;
      const col = rng() > 0.5 ? '#3b5248' : '#181e19';
      stampWrapped((px, py) => {
        ctx.fillStyle = rgba(col, 0.16);
        ctx.beginPath();
        ctx.ellipse(px, py, r * 1.8, r * 0.55, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }, x, y);
    }
    for (let i = 0; i < 120; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      stampWrapped((px, py) => {
        ctx.strokeStyle = rgba('#557564', 0.22);
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + (rng() - 0.5) * 16, py + (rng() - 0.5) * 10);
        ctx.stroke();
      }, x, y);
    }
  } else if (biomeKey === 'swamp') {
    for (let i = 0; i < 280; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      const isPuddle = rng() > 0.8;
      stampWrapped((px, py) => {
        ctx.fillStyle = isPuddle ? rgba('#2d5244', 0.34) : rgba(rng() > 0.5 ? '#596136' : '#232917', 0.2);
        ctx.beginPath();
        ctx.ellipse(px, py, isPuddle ? 14 : 9, isPuddle ? 7 : 4.5, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }, x, y);
    }
  } else if (biomeKey === 'snow') {
    for (let i = 0; i < 220; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      stampWrapped((px, py) => {
        ctx.strokeStyle = rgba(rng() > 0.5 ? '#ffffff' : '#8fa6ba', 0.24);
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(px - 14, py + 3);
        ctx.quadraticCurveTo(px, py - 3, px + 14, py + 2);
        ctx.stroke();
      }, x, y);
    }
  } else if (biomeKey === 'water') {
    for (let i = 0; i < 200; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      stampWrapped((px, py) => {
        ctx.strokeStyle = rgba(rng() > 0.5 ? '#88d0db' : '#143845', 0.22);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px - 12, py);
        ctx.quadraticCurveTo(px, py - 3.5, px + 12, py);
        ctx.stroke();
      }, x, y);
    }
  } else {
    // Dirt / sand / rough / subterranean / lava / rock subtle organic mottling & pebbles
    for (let i = 0; i < 260; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      const r = 3 + rng() * 11;
      const col = rng() > 0.5 ? theme.groundLight : theme.groundDark;
      stampWrapped((px, py) => {
        ctx.fillStyle = rgba(col, 0.14);
        ctx.beginPath();
        ctx.ellipse(px, py, r * 1.3, r * 0.7, (rng() - 0.5) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }, x, y);
    }
    for (let i = 0; i < 95; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      const pr = 1.2 + rng() * 2.2;
      stampWrapped((px, py) => {
        ctx.fillStyle = rgba(rng() > 0.5 ? theme.rockLight : theme.rockDark, 0.32);
        ctx.beginPath();
        ctx.ellipse(px, py, pr * 1.3, pr * 0.8, rng(), 0, Math.PI * 2);
        ctx.fill();
      }, x, y);
    }
  }

  return canvas;
}

/**
 * Feathered scalloped biome edge splat sourced directly from the code-generated
 * neighbor terrain atlas so adjacent biomes blend organically with zero tile seams.
 */
export function renderProceduralBiomeEdge(
  neighborBiomeKey: string,
  side: 'n' | 'e' | 's' | 'w' | 'ne' | 'se' | 'sw' | 'nw',
  atlasCanvas: HTMLCanvasElement,
): HTMLCanvasElement {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const seed = hashStr(`edge:${neighborBiomeKey}:${side}`);
  const rng = mulberry32(seed);

  // Sample a slice from the code-generated seamless atlas
  const sx = Math.floor(rng() * (atlasCanvas.width - S));
  const sy = Math.floor(rng() * (atlasCanvas.height - S));
  ctx.drawImage(atlasCanvas, sx, sy, S, S, 0, 0, S, S);

  // Build organic wavy alpha mask fading into the current tile
  ctx.globalCompositeOperation = 'destination-in';
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = S;
  maskCanvas.height = S;
  const mCtx = maskCanvas.getContext('2d')!;
  const fbm = makeFbm(seed + 19, 4, 3);
  const mImg = mCtx.createImageData(S, S);
  const md = mImg.data;

  const isDiag = side.length === 2;
  for (let y = 0; y < S; y++) {
    const ny = y / S;
    for (let x = 0; x < S; x++) {
      const nx = x / S;
      let d = 1;
      if (side === 'n') d = ny;
      else if (side === 's') d = 1 - ny;
      else if (side === 'w') d = nx;
      else if (side === 'e') d = 1 - nx;
      else if (side === 'nw') d = Math.hypot(nx, ny);
      else if (side === 'ne') d = Math.hypot(1 - nx, ny);
      else if (side === 'sw') d = Math.hypot(nx, 1 - ny);
      else if (side === 'se') d = Math.hypot(1 - nx, 1 - ny);

      const nVal = fbm(nx, ny);
      const reach = isDiag ? 0.34 : 0.28;
      const alphaRaw = clamp((reach + (nVal - 0.5) * 0.24 - d) / (reach * 0.72), 0, 1);
      const idx = (y * S + x) * 4;
      md[idx] = 255;
      md[idx + 1] = 255;
      md[idx + 2] = 255;
      md[idx + 3] = Math.round(smoothstep(alphaRaw) * 235);
    }
  }
  mCtx.putImageData(mImg, 0, 0);
  ctx.drawImage(maskCanvas, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

/** Organic scalloped shoreline bank, wet shelf, shallow rim & wispy foam around water. */
export function renderProceduralShoreline(landMask: number): HTMLCanvasElement {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(1337 + landMask * 97);

  const n = (landMask & 1) !== 0;
  const e = (landMask & 2) !== 0;
  const s = (landMask & 4) !== 0;
  const w = (landMask & 8) !== 0;
  const ne = (landMask & 16) !== 0;
  const se = (landMask & 32) !== 0;
  const sw = (landMask & 64) !== 0;
  const nw = (landMask & 128) !== 0;

  const paintBlob = (x: number, y: number, r: number, col: string, alpha: number) => {
    const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    g.addColorStop(0, rgba(col, alpha));
    g.addColorStop(0.55, rgba(col, alpha * 0.58));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  const shallowCol = '#5bb8c2';
  const wetSandCol = '#756444';
  const bankCol = '#b89664';
  const mossRim = '#4e5c31';
  const foamCol = '#e7f9fc';

  const drawEdgeStrip = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
    const steps = 11;
    // Broad shallow translucent turquoise water shelf
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const wobble = Math.sin(t * Math.PI * 3 + landMask) * 6 + (rng() - 0.5) * 6;
      const px = lerp(x0, x1, t) + nx * (14 + wobble);
      const py = lerp(y0, y1, t) + ny * (14 + wobble);
      paintBlob(px, py, 28 + rng() * 10, shallowCol, 0.24);
    }
    // Wet pebble/earth shelf & scalloped sand bank
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const wobble = Math.sin(t * Math.PI * 2.5 + 0.7) * 5 + (rng() - 0.5) * 5;
      const px = lerp(x0, x1, t) + nx * (4 + wobble * 0.5);
      const py = lerp(y0, y1, t) + ny * (4 + wobble * 0.5);
      paintBlob(px, py, 19 + rng() * 6, wetSandCol, 0.48);
      paintBlob(px, py, 13 + rng() * 5, bankCol, 0.62);
      if (rng() > 0.35) {
        paintBlob(px - nx * 4, py - ny * 4, 8 + rng() * 4, mossRim, 0.42);
      }
    }
    // Broken wispy white surf ripples (never a hard straight stripe)
    ctx.strokeStyle = rgba(foamCol, 0.52);
    ctx.lineCap = 'round';
    for (let seg = 0; seg < 3; seg++) {
      const tA = seg * 0.34 + rng() * 0.06;
      const tB = Math.min(0.98, tA + 0.18 + rng() * 0.08);
      const tm = (tA + tB) * 0.5;
      const off = 11 + rng() * 5;
      ctx.lineWidth = 1.6 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(lerp(x0, x1, tA) + nx * off, lerp(y0, y1, tA) + ny * off);
      ctx.quadraticCurveTo(
        lerp(x0, x1, tm) + nx * (off + 5 + rng() * 3),
        lerp(y0, y1, tm) + ny * (off + 5 + rng() * 3),
        lerp(x0, x1, tB) + nx * (off + (rng() - 0.5) * 3),
        lerp(y0, y1, tB) + ny * (off + (rng() - 0.5) * 3),
      );
      ctx.stroke();
    }
    // Scattered shoreline pebbles
    for (let i = 0; i < 4; i++) {
      const t = 0.1 + rng() * 0.8;
      const px = lerp(x0, x1, t) + nx * (3 + rng() * 7);
      const py = lerp(y0, y1, t) + ny * (3 + rng() * 7);
      ctx.fillStyle = rgba(i % 2 === 0 ? '#9e8f76' : '#635b4c', 0.72);
      ctx.beginPath();
      ctx.ellipse(px, py, 2.2 + rng() * 2.2, 1.5 + rng() * 1.2, rng(), 0, Math.PI * 2);
      ctx.fill();
    }
  };

  if (n) drawEdgeStrip(0, 0, S, 0, 0, 1);
  if (s) drawEdgeStrip(0, S, S, S, 0, -1);
  if (w) drawEdgeStrip(0, 0, 0, S, 1, 0);
  if (e) drawEdgeStrip(S, 0, S, S, -1, 0);
  const drawCorner = (cx: number, cy: number) => {
    paintBlob(cx, cy, 38, shallowCol, 0.25);
    paintBlob(cx, cy, 24, wetSandCol, 0.45);
    paintBlob(cx, cy, 16, bankCol, 0.62);
    paintBlob(cx, cy, 9, mossRim, 0.45);
  };
  if (nw && !n && !w) drawCorner(0, 0);
  if (ne && !n && !e) drawCorner(S, 0);
  if (sw && !s && !w) drawCorner(0, S);
  if (se && !s && !e) drawCorner(S, S);

  return canvas;
}

/** 6-frame animated water caustic & wave-glint overlay. */
export function renderProceduralWaterShimmer(frame: number): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  const phase = (frame / 6) * Math.PI * 2;
  ctx.strokeStyle = 'rgba(204, 244, 252, 0.24)';
  ctx.lineWidth = 1.25;
  for (let i = 0; i < 4; i++) {
    const baseY = 10 + i * 14;
    const shift = Math.sin(phase + i * 1.4) * 5;
    ctx.beginPath();
    ctx.moveTo(8 + shift, baseY);
    ctx.quadraticCurveTo(22 + shift, baseY - 2.8, 34 + shift, baseY + 1);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  for (let i = 0; i < 3; i++) {
    const x = (14 + i * 21 + frame * 9) % S;
    const y = (18 + i * 17 + Math.sin(phase + i) * 4) % S;
    ctx.beginPath();
    ctx.ellipse(x, y, 2.2, 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

/** Seamless edge-to-edge organic dirt, gravel, and cobblestone roads (no pipe caps!). */
export function renderProceduralRoadTile(
  road: RoadType,
  mask: number,
  biomeKey = 'grass',
): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  if (road === 'none') return canvas;

  const theme = resolveBiomeTheme(biomeKey);
  const rng = mulberry32(hashStr(`road:${road}:${mask}:${biomeKey}`));
  const n = (mask & 1) !== 0;
  const e = (mask & 2) !== 0;
  const s = (mask & 4) !== 0;
  const w = (mask & 8) !== 0;
  const cx = S / 2;
  const cy = S / 2;
  const arms: Array<[number, number]> = [];
  if (n) arms.push([cx, -2]);
  if (e) arms.push([S + 2, cy]);
  if (s) arms.push([cx, S + 2]);
  if (w) arms.push([-2, cy]);

  const widthMain = road === 'cobblestone' ? 26 : road === 'gravel' ? 23 : 21;
  const edgeCol = road === 'cobblestone' ? theme.roadCobbleMortar : theme.roadDirtEdge;
  const fillCol =
    road === 'cobblestone'
      ? theme.roadCobble
      : road === 'gravel'
        ? mixHex(theme.roadDirt, theme.rockLight, 0.35)
        : theme.roadDirt;
  const crownCol = mixHex(fillCol, '#f5e4be', 0.24);
  const rutCol = shadeHex(edgeCol, 0.82);

  // Use smooth curves for 90-degree bends and straight continuous bands for all arms
  const strokePath = (draw: () => void) => {
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    draw();
    ctx.stroke();
  };

  const traceTopology = () => {
    if (arms.length === 0) {
      ctx.moveTo(cx - 8, cy);
      ctx.lineTo(cx + 8, cy);
    } else if (arms.length === 2 && !((n && s) || (e && w))) {
      // Smooth 90-degree quadratic bend (zero sharp corner or round cap!)
      ctx.moveTo(arms[0][0], arms[0][1]);
      ctx.quadraticCurveTo(cx, cy, arms[1][0], arms[1][1]);
    } else if (arms.length === 2) {
      // Continuous straight edge-to-edge road
      ctx.moveTo(arms[0][0], arms[0][1]);
      ctx.lineTo(arms[1][0], arms[1][1]);
    } else if (arms.length === 1) {
      // Slightly shortened terminus so the radial feather blends naturally (no sharp rectangular butt cap!)
      const ax = arms[0][0];
      const ay = arms[0][1];
      ctx.moveTo(ax, ay);
      ctx.lineTo(lerp(ax, cx, 0.72), lerp(ay, cy, 0.72));
    } else {
      // T or X intersection
      if (n && s) {
        ctx.moveTo(cx, -2);
        ctx.lineTo(cx, S + 2);
      } else {
        if (n) { ctx.moveTo(cx, -2); ctx.lineTo(cx, cy + 4); }
        if (s) { ctx.moveTo(cx, S + 2); ctx.lineTo(cx, cy - 4); }
      }
      if (e && w) {
        ctx.moveTo(-2, cy);
        ctx.lineTo(S + 2, cy);
      } else {
        if (e) { ctx.moveTo(S + 2, cy); ctx.lineTo(cx - 4, cy); }
        if (w) { ctx.moveTo(-2, cy); ctx.lineTo(cx + 4, cy); }
      }
    }
  };

  // Layer 1: Wide soft feathered biome verge blending road into turf
  ctx.strokeStyle = rgba(edgeCol, 0.24);
  ctx.lineWidth = widthMain + 12;
  strokePath(traceTopology);
  ctx.strokeStyle = rgba(edgeCol, 0.44);
  ctx.lineWidth = widthMain + 5;
  strokePath(traceTopology);

  // Layer 2: Base compacted roadbed (solid inner core)
  ctx.strokeStyle = rgba(fillCol, 0.94);
  ctx.lineWidth = widthMain - 1;
  strokePath(traceTopology);

  // Soft tapered radial fade for dead-end termini (arms.length <= 1)
  if (arms.length <= 1) {
    const capX = arms.length === 1 ? lerp(arms[0][0], cx, 0.74) : cx;
    const capY = arms.length === 1 ? lerp(arms[0][1], cy, 0.74) : cy;
    const capR = widthMain * 0.62;
    const cg = ctx.createRadialGradient(capX, capY, 1, capX, capY, capR + 5);
    cg.addColorStop(0, rgba(fillCol, 0.9));
    cg.addColorStop(0.55, rgba(edgeCol, 0.48));
    cg.addColorStop(1, rgba(edgeCol, 0));
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(capX, capY, capR + 5, 0, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 6; k++) {
      const ang = rng() * Math.PI * 2;
      const dist = 4 + rng() * (capR + 3);
      ctx.fillStyle = rgba(k % 2 === 0 ? fillCol : edgeCol, 0.55 - rng() * 0.25);
      ctx.beginPath();
      ctx.ellipse(capX + Math.cos(ang) * dist, capY + Math.sin(ang) * dist, 1.8 + rng() * 2.0, 1.2 + rng() * 1.4, rng(), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Layer 3: Soft edge stipple nibbles so sides feel organic, not laser-straight
  for (let i = 0; i < 20; i++) {
    const a = arms[i % Math.max(1, arms.length)] ?? [cx, cy];
    const t = 0.08 + rng() * 0.88;
    const isVert = a[0] === cx && a[1] !== cy;
    const px = isVert ? cx + (rng() > 0.5 ? 1 : -1) * (widthMain * 0.48 + rng() * 3.5) : lerp(cx, a[0], t);
    const py = isVert ? lerp(cy, a[1], t) : cy + (rng() > 0.5 ? 1 : -1) * (widthMain * 0.48 + rng() * 3.5);
    ctx.fillStyle = rgba(i % 3 === 0 ? theme.mossColor : fillCol, 0.34);
    ctx.beginPath();
    ctx.ellipse(px, py, 2.8 + rng() * 3.2, 2.0 + rng() * 2.4, rng(), 0, Math.PI * 2);
    ctx.fill();
  }

  // Layer 4: Sunlit center crown
  ctx.strokeStyle = rgba(crownCol, 0.28);
  ctx.lineWidth = widthMain * 0.42;
  strokePath(traceTopology);

  // Layer 5: Subtle road surface character
  if (road === 'cobblestone') {
    // Dense interlocking weathered flagstones with warm bevels & dark mortar seams
    const drawStonesAlong = (x0: number, y0: number, x1: number, y1: number, skipEnd: boolean) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const dx = (x1 - x0) / Math.max(1, len);
      const dy = (y1 - y0) / Math.max(1, len);
      const nx = -dy;
      const ny = dx;
      const step = 6.2;
      for (let d = 2; d < len - (skipEnd ? 2 : 0); d += step) {
        const bx = x0 + dx * d;
        const by = y0 + dy * d;
        const rowShift = (Math.floor(d / step) % 2) * 2.4 - 1.2;
        for (const off of [-7.5, -2.5, 2.5, 7.5]) {
          const sx = bx + nx * (off + rowShift) + (rng() - 0.5) * 1.1;
          const sy = by + ny * (off + rowShift) + (rng() - 0.5) * 1.1;
          if (sx < 1 || sx > S - 1 || sy < 1 || sy > S - 1) continue;
          const rx = 2.6 + rng() * 1.4;
          const ry = 2.1 + rng() * 1.1;
          ctx.fillStyle = rng() > 0.4 ? litColor(fillCol, 'top') : rng() > 0.5 ? fillCol : litColor(fillCol, 'right');
          ctx.beginPath();
          ctx.ellipse(sx, sy, rx, ry, Math.atan2(dy, dx) + (rng() - 0.5) * 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = rgba(edgeCol, 0.52);
          ctx.lineWidth = 0.65;
          ctx.stroke();
          // Tiny warm sunlit stone top-left glint
          ctx.fillStyle = rgba('#fff3d4', 0.24);
          ctx.beginPath();
          ctx.ellipse(sx - 0.6, sy - 0.6, rx * 0.45, ry * 0.35, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    if (arms.length === 2 && !((n && s) || (e && w))) {
      for (let i = 0; i < 11; i++) {
        const t = i / 10;
        const omt = 1 - t;
        const bx = omt * omt * arms[0][0] + 2 * omt * t * cx + t * t * arms[1][0];
        const by = omt * omt * arms[0][1] + 2 * omt * t * cy + t * t * arms[1][1];
        for (let k = -1; k <= 1; k++) {
          const sx = bx + k * 5.6 + (rng() - 0.5) * 2;
          const sy = by + (rng() - 0.5) * 5.4;
          ctx.fillStyle = k === 0 ? litColor(fillCol, 'top') : fillCol;
          ctx.beginPath();
          ctx.ellipse(sx, sy, 2.8 + rng() * 1.2, 2.2 + rng(), rng() * 0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = rgba(edgeCol, 0.5);
          ctx.lineWidth = 0.65;
          ctx.stroke();
        }
      }
    } else {
      for (const [ax, ay] of arms) {
        drawStonesAlong(cx, cy, ax, ay, false);
      }
    }
    // Delicate edge grass tufts creeping onto cobblestone border
    if (biomeKey !== 'lava' && biomeKey !== 'sand') {
      for (let i = 0; i < 5; i++) {
        const px = cx + (rng() - 0.5) * 34;
        const py = cy + (rng() - 0.5) * 34;
        if (Math.hypot(px - cx, py - cy) < 11) continue;
        ctx.strokeStyle = rgba(theme.foliageLight, 0.55);
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + (rng() - 0.5) * 4, py - 3.5);
        ctx.stroke();
      }
    }
  } else {
    // Twin subtle wagon wheel ruts along active segments
    ctx.strokeStyle = rgba(rutCol, 0.34);
    ctx.lineWidth = 1.8;
    for (const side of [-4.6, 4.6]) {
      ctx.beginPath();
      if (n) { ctx.moveTo(cx + side, -2); ctx.lineTo(cx + side, cy); }
      if (s) { ctx.moveTo(cx + side, S + 2); ctx.lineTo(cx + side, cy); }
      if (w) { ctx.moveTo(-2, cy + side); ctx.lineTo(cx, cy + side); }
      if (e) { ctx.moveTo(S + 2, cy + side); ctx.lineTo(cx, cy + side); }
      ctx.stroke();
    }
    // Fine gravel/pebble speckle along road
    const pCount = road === 'gravel' ? 28 : 16;
    for (let i = 0; i < pCount; i++) {
      const a = arms[i % Math.max(1, arms.length)] ?? [cx, cy];
      const t = rng();
      const isVert = a[0] === cx && a[1] !== cy;
      const px = isVert ? cx + (rng() - 0.5) * (widthMain - 4) : lerp(cx, a[0], t);
      const py = isVert ? lerp(cy, a[1], t) : cy + (rng() - 0.5) * (widthMain - 4);
      ctx.fillStyle = rgba(rng() > 0.45 ? theme.rockLight : edgeCol, road === 'gravel' ? 0.58 : 0.42);
      ctx.beginPath();
      ctx.ellipse(px, py, 1.0 + rng() * 1.6, 0.8 + rng() * 1.0, rng(), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return canvas;
}

/** Hand-inked stone arch and timber plank bridges spanning rivers or magma channels. */
export function renderProceduralBridge(
  kind: MapBridgeKind,
  overLava = false,
): HTMLCanvasElement {
  const S = 80;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  const isStone = kind.startsWith('stone');
  const isHoriz = kind.endsWith('_h');
  const ink = '#141016';

  ctx.save();
  ctx.translate(S / 2, S / 2);
  if (!isHoriz) ctx.rotate(Math.PI / 2);

  // Soft cast shadow onto water/lava below deck
  ctx.fillStyle = overLava ? 'rgba(20, 6, 4, 0.58)' : 'rgba(10, 26, 36, 0.46)';
  ctx.fillRect(-38, -14, 76, 36);

  if (isStone) {
    // Arched stone deck
    const deckG = ctx.createLinearGradient(0, -16, 0, 16);
    deckG.addColorStop(0, '#c2b9a5');
    deckG.addColorStop(0.55, '#99907d');
    deckG.addColorStop(1, '#6b6356');
    ctx.fillStyle = deckG;
    ctx.fillRect(-38, -15, 76, 30);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(-38, -15, 76, 30);

    // Individual arched flagstones
    for (let x = -32; x < 34; x += 11) {
      ctx.strokeStyle = rgba(ink, 0.4);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, -12);
      ctx.lineTo(x, 12);
      ctx.stroke();
    }
    // Parapet walls with end corner bollards
    for (const sideY of [-17, 12]) {
      ctx.fillStyle = sideY < 0 ? '#a8a08e' : '#7a7262';
      ctx.fillRect(-38, sideY, 76, 5.5);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-38, sideY, 76, 5.5);
      for (const px of [-36, -12, 12, 31]) {
        ctx.fillStyle = '#c9c1af';
        ctx.fillRect(px, sideY - 2, 6, 9);
        ctx.strokeRect(px, sideY - 2, 6, 9);
      }
    }
  } else {
    // Timber plank bridge with side beams & rope posts
    const wood = overLava ? '#4a3228' : '#8a5d36';
    for (let x = -36; x <= 32; x += 7.5) {
      const col = x % 15 === 0 ? litColor(wood, 'top') : wood;
      ctx.fillStyle = col;
      ctx.fillRect(x, -15, 6.8, 30);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.1;
      ctx.strokeRect(x, -15, 6.8, 30);
    }
    // Side stringer rails & corner posts
    for (const sideY of [-17, 13]) {
      ctx.fillStyle = shadeHex(wood, 0.72);
      ctx.fillRect(-38, sideY, 76, 4);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-38, sideY, 76, 4);
      for (const px of [-35, 0, 31]) {
        polyPath(ctx, [
          [px - 3, sideY - 2],
          [px + 3, sideY - 2],
          [px + 3, sideY + 6],
          [px - 3, sideY + 6],
        ]);
        fillAndInk(ctx, '#b07d4d', ink, 1.3);
      }
    }
  }
  ctx.restore();
  return canvas;
}

/** Atmospheric textured ink-cloud Fog of War shroud & explored veil. */
export function renderProceduralFogTile(
  state: 'shroud' | 'explored',
  edgeMask = 0,
): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  if (state === 'explored') {
    ctx.fillStyle = 'rgba(10, 14, 24, 0.44)';
    ctx.fillRect(0, 0, S, S);
    return canvas;
  }

  // Deep starry-indigo painterly mist shroud
  ctx.fillStyle = '#070a12';
  ctx.fillRect(0, 0, S, S);
  const rng = mulberry32(9901 + edgeMask * 131);
  for (let i = 0; i < 6; i++) {
    const cx = rng() * S;
    const cy = rng() * S;
    const r = 18 + rng() * 18;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, 'rgba(26, 36, 58, 0.28)');
    g.addColorStop(1, 'rgba(7, 10, 18, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Feathered cloud notches along sides bordering explored tiles
  ctx.globalCompositeOperation = 'destination-out';
  const carveEdge = (x0: number, y0: number, x1: number, y1: number) => {
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const cx = lerp(x0, x1, t) + (rng() - 0.5) * 6;
      const cy = lerp(y0, y1, t) + (rng() - 0.5) * 6;
      const r = 10 + rng() * 7;
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
      g.addColorStop(0, 'rgba(0,0,0,0.88)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  if (edgeMask & 1) carveEdge(0, 0, S, 0);
  if (edgeMask & 2) carveEdge(S, 0, S, S);
  if (edgeMask & 4) carveEdge(0, S, S, S);
  if (edgeMask & 8) carveEdge(0, 0, 0, S);
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

export type SitePadKind =
  | 'town'
  | 'dwelling'
  | 'dwelling_stone'
  | 'dwelling_earth'
  | 'mine'
  | 'structure'
  | 'ruins';

export type SeamWrapKind =
  | 'mountain'
  | 'dwelling'
  | 'town'
  | 'mine'
  | 'structure'
  | 'forest';

export interface GroundBlendTextures {
  biomeImg?: HTMLImageElement | null;
  rockImg?: HTMLImageElement | null;
  dirtImg?: HTMLImageElement | null;
  roadDirtImg?: HTMLImageElement | null;
  cobbleImg?: HTMLImageElement | null;
}

function fillWithPatternOrColor(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  img: HTMLImageElement | null | undefined,
  fallbackColor: string,
  ox = 0,
  oy = 0,
): boolean {
  if (img && typeof ctx.createPattern === 'function') {
    const pat = ctx.createPattern(img, 'repeat');
    if (pat) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.fillStyle = pat;
      ctx.fillRect(-ox, -oy, w, h);
      ctx.restore();
      return true;
    }
  }
  ctx.fillStyle = fallbackColor;
  ctx.fillRect(0, 0, w, h);
  return false;
}

function applyFeatheredMask(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  drawMask: (mctx: CanvasRenderingContext2D) => void,
): void {
  const { canvas: maskCanvas, ctx: maskCtx } = createArtCanvas(w, h, 2);
  drawMask(maskCtx);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(maskCanvas, 0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
}

function paintRadialLobe(
  ctx: CanvasRenderingContext2D,
  lx: number,
  ly: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
  innerRatio = 0.14,
): void {
  ctx.save();
  ctx.translate(lx, ly);
  ctx.scale(1, Math.max(0.2, ry / Math.max(1, rx)));
  const g = ctx.createRadialGradient(0, 0, rx * innerRatio, 0, 0, rx);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.55, rgba(color, alpha * 0.54));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintMaskLobe(
  mctx: CanvasRenderingContext2D,
  lx: number,
  ly: number,
  rx: number,
  ry: number,
  alpha: number,
  innerRatio = 0.18,
): void {
  mctx.save();
  mctx.translate(lx, ly);
  mctx.scale(1, Math.max(0.18, ry / Math.max(1, rx)));
  const g = mctx.createRadialGradient(0, 0, rx * innerRatio, 0, 0, rx);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`);
  g.addColorStop(0.58, `rgba(0,0,0,${(alpha * 0.55).toFixed(3)})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  mctx.fillStyle = g;
  mctx.beginPath();
  mctx.arc(0, 0, rx, 0, Math.PI * 2);
  mctx.fill();
  mctx.restore();
}

/**
 * Generates a 144x144 (dpr=2) feathered elevated foothill & bedrock layer
 * composited from real HD terrain/rock PNG textures when loaded so adjacent
 * mountain peaks fuse into one unbroken highland floor with zero grass trenches.
 */
export function renderProceduralMountainBed(
  biomeKey: string,
  neighborMask: number,
  variant = 0,
  textures?: GroundBlendTextures,
): HTMLCanvasElement {
  const S = 144;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  const theme = resolveBiomeTheme(biomeKey);
  const m = neighborMask & 0x0f;
  const v = variant & 1;
  const seed = hashStr(`mbed:${theme.key}:${m}:${v}`);
  const rng = mulberry32(seed);
  const cx = S / 2;
  const cy = S / 2;

  const isSnow = biomeKey === 'snow';
  const isSand = biomeKey === 'sand';
  const isLava = biomeKey === 'lava';
  const isSub = biomeKey === 'subterranean';
  const soilOuter = isSnow
    ? '#c3d2df'
    : isSand
      ? '#c89249'
      : isLava
        ? '#2c201e'
        : isSub
          ? '#3a3444'
          : mixHex(theme.groundBase, theme.rockBase, 0.46);
  const rockCore = isSnow
    ? '#7e93a8'
    : isSand
      ? '#a46c3a'
      : isLava
        ? '#362520'
        : isSub
          ? '#2f2b3a'
          : mixHex(theme.rockBase, theme.groundDark, 0.36);

  const drawConnectedBedMask = (
    mctx: CanvasRenderingContext2D,
    padScale: number,
    coreAlpha: number,
  ) => {
    paintMaskLobe(mctx, cx, cy, 56 * padScale, 50 * padScale, coreAlpha, 0.24);
    paintMaskLobe(
      mctx,
      cx + (v ? -9 : 9),
      cy + 4,
      44 * padScale,
      36 * padScale,
      coreAlpha * 0.85,
      0.16,
    );
    paintMaskLobe(
      mctx,
      cx + (v ? 10 : -10),
      cy - 5,
      40 * padScale,
      34 * padScale,
      coreAlpha * 0.8,
      0.16,
    );

    // Broad cardinal bedrock saddles reaching canvas edges for connected ranges
    if (m & 1) paintMaskLobe(mctx, cx, 10, 56 * padScale, 46 * padScale, coreAlpha, 0.22);
    if (m & 2) paintMaskLobe(mctx, S - 10, cy, 46 * padScale, 54 * padScale, coreAlpha, 0.22);
    if (m & 4) paintMaskLobe(mctx, cx, S - 10, 56 * padScale, 46 * padScale, coreAlpha, 0.22);
    if (m & 8) paintMaskLobe(mctx, 10, cy, 46 * padScale, 54 * padScale, coreAlpha, 0.22);

    // Irregular perimeter feather dabs so edges dissolve organically into map terrain
    const dabRng = mulberry32(seed ^ 0x4b1d);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (dabRng() - 0.5) * 0.32;
      const dist = (34 + dabRng() * 16) * padScale;
      paintMaskLobe(
        mctx,
        cx + Math.cos(a) * dist,
        cy + Math.sin(a) * dist * 0.88,
        16 + dabRng() * 11,
        13 + dabRng() * 9,
        0.52 * coreAlpha,
        0.1,
      );
    }
  };

  // Layer 1: Soft outer biome skirt feather easing terrain into rock bed
  const { canvas: skirtCanvas, ctx: skirtCtx } = createArtCanvas(S, S, 2);
  fillWithPatternOrColor(
    skirtCtx,
    S,
    S,
    textures?.biomeImg,
    soilOuter,
    seed & 63,
    (seed >>> 6) & 63,
  );
  skirtCtx.fillStyle = rgba(soilOuter, 0.42);
  skirtCtx.fillRect(0, 0, S, S);
  applyFeatheredMask(skirtCtx, S, S, (mctx) => drawConnectedBedMask(mctx, 1.12, 0.58));
  ctx.drawImage(skirtCanvas, 0, 0, S, S);

  // Layer 2: Primary highland bedrock sampled from real rock/biome HD texture
  const { canvas: rockCanvas, ctx: rockCtx } = createArtCanvas(S, S, 2);
  const primaryImg = isLava || isSnow || isSand ? (textures?.biomeImg ?? textures?.rockImg) : (textures?.rockImg ?? textures?.biomeImg);
  fillWithPatternOrColor(
    rockCtx,
    S,
    S,
    primaryImg,
    rockCore,
    (seed >>> 3) & 63,
    (seed >>> 9) & 63,
  );
  // Subtle blend toward rock tone so snow/sand/grass highlands feel stone-cored
  rockCtx.fillStyle = rgba(rockCore, isLava || isSub ? 0.28 : isSnow || isSand ? 0.34 : 0.42);
  rockCtx.fillRect(0, 0, S, S);
  applyFeatheredMask(rockCtx, S, S, (mctx) => drawConnectedBedMask(mctx, 0.96, 0.94));
  ctx.drawImage(rockCanvas, 0, 0, S, S);

  // Layer 3: Topographic relief — warm top-left sunlight & cool SE slope shade
  paintRadialLobe(ctx, cx - 16, cy - 14, 46, 36, '#fff4da', isSnow ? 0.14 : 0.1, 0.08);
  paintRadialLobe(ctx, cx + 16, cy + 14, 54, 44, '#100e1a', 0.26, 0.1);

  // Painterly elevation contour dabs & subtle rocky brush strokes
  for (let i = 0; i < 18; i++) {
    const a = rng() * Math.PI * 2;
    const dist = 12 + rng() * 40;
    const px = cx + Math.cos(a) * dist;
    const py = cy + Math.sin(a) * dist * 0.86;
    const len = 8 + rng() * 14;
    ctx.strokeStyle = rgba(
      i % 3 === 0 ? theme.rockLight : i % 3 === 1 ? theme.rockDark : soilOuter,
      0.2 + rng() * 0.14,
    );
    ctx.lineWidth = 1.8 + rng() * 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - len * 0.5, py + (rng() - 0.5) * 3);
    ctx.quadraticCurveTo(px, py - 2 + rng() * 4, px + len * 0.5, py + (rng() - 0.5) * 3);
    ctx.stroke();
  }

  // Scattered talus scree pebbles along exposed foothill margins
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2;
    const dist = 20 + rng() * 36;
    const sx = cx + Math.cos(a) * dist;
    const sy = cy + Math.sin(a) * dist * 0.84;
    const pr = 1.5 + rng() * 2.4;
    ctx.beginPath();
    ctx.ellipse(sx, sy, pr * 1.25, pr * 0.7, (rng() - 0.5) * 0.6, 0, Math.PI * 2);
    fillAndInk(
      ctx,
      i % 2 === 0 ? theme.rockLight : theme.rockBase,
      rgba(theme.inkColor, 0.34),
      0.48,
    );
  }

  // Subtle magma fissure glow on volcanic foothills
  if (isLava) {
    ctx.strokeStyle = rgba('#ff7224', 0.38);
    ctx.lineWidth = 1.15;
    for (let i = 0; i < 3; i++) {
      const lx = cx + (rng() - 0.5) * 48;
      const ly = cy + (rng() - 0.5) * 40;
      ctx.beginPath();
      ctx.moveTo(lx - 9, ly + 4);
      ctx.lineTo(lx, ly - 2);
      ctx.lineTo(lx + 10, ly + 3);
      ctx.stroke();
    }
  }

  return canvas;
}

/**
 * Generates a 144x144 (dpr=2) connected woodland floor duff/moss bed beneath
 * forest & ancient oak tiles so tree clusters share a continuous shaded floor.
 */
export function renderProceduralForestBed(
  biomeKey: string,
  neighborMask: number,
  variant = 0,
  textures?: GroundBlendTextures,
): HTMLCanvasElement {
  const S = 144;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  const theme = resolveBiomeTheme(biomeKey);
  const m = neighborMask & 0x0f;
  const v = variant & 1;
  const seed = hashStr(`fbed:${theme.key}:${m}:${v}`);
  const rng = mulberry32(seed);
  const cx = S / 2;
  const cy = S / 2;

  const isSnow = biomeKey === 'snow';
  const isLava = biomeKey === 'lava';
  const isSwamp = biomeKey === 'swamp';
  const duffColor = isSnow
    ? '#aebfc9'
    : isLava
      ? '#2b201e'
      : isSwamp
        ? '#39462f'
        : mixHex(theme.groundDark, theme.mossColor, 0.42);

  const { canvas: floorCanvas, ctx: floorCtx } = createArtCanvas(S, S, 2);
  const floorImg = isSnow || isLava ? (textures?.biomeImg ?? textures?.dirtImg) : (textures?.dirtImg ?? textures?.biomeImg);
  fillWithPatternOrColor(
    floorCtx,
    S,
    S,
    floorImg,
    duffColor,
    seed & 63,
    (seed >>> 6) & 63,
  );
  floorCtx.fillStyle = rgba(duffColor, isSnow ? 0.28 : 0.46);
  floorCtx.fillRect(0, 0, S, S);

  applyFeatheredMask(floorCtx, S, S, (mctx) => {
    paintMaskLobe(mctx, cx, cy, 48, 42, 0.86, 0.18);
    paintMaskLobe(mctx, cx + (v ? -8 : 8), cy + 5, 36, 30, 0.72, 0.16);
    if (m & 1) paintMaskLobe(mctx, cx, 14, 44, 40, 0.82, 0.18);
    if (m & 2) paintMaskLobe(mctx, S - 14, cy, 40, 44, 0.82, 0.18);
    if (m & 4) paintMaskLobe(mctx, cx, S - 14, 44, 40, 0.82, 0.18);
    if (m & 8) paintMaskLobe(mctx, 14, cy, 40, 44, 0.82, 0.18);
  });
  ctx.drawImage(floorCanvas, 0, 0, S, S);

  // Dappled woodland canopy shadow
  paintRadialLobe(ctx, cx + 6, cy + 8, 46, 36, isSnow ? '#4a5e70' : '#0c120c', 0.22, 0.12);

  // Sparse fallen leaves, moss flecks, or frost powder
  const speckColor = isSnow
    ? '#e6f0f7'
    : isLava
      ? '#4a322b'
      : biomeKey === 'cursed'
        ? '#5b5266'
        : mixHex(theme.foliageLight, theme.mossColor, 0.5);
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2;
    const dist = 10 + rng() * 36;
    const sx = cx + Math.cos(a) * dist;
    const sy = cy + Math.sin(a) * dist * 0.82;
    ctx.fillStyle = rgba(i % 3 === 0 ? speckColor : theme.groundDark, 0.26 + rng() * 0.18);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 2.2 + rng() * 2.8, 1.3 + rng() * 1.4, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}

/**
 * Generates a 144x112 (dpr=2) feathered site-preparation ground pad rendered on
 * objectGroundLayer (or groundBlendLayer for ruins) below roadLayer so towns,
 * dwellings, mines, and landmarks look physically excavated & built on the map.
 */
export function renderProceduralSitePad(
  biomeKey: string,
  kind: SitePadKind,
  variant = 0,
  textures?: GroundBlendTextures,
): HTMLCanvasElement {
  const W = 144;
  const H = 112;
  const { canvas, ctx } = createArtCanvas(W, H, 2);
  const theme = resolveBiomeTheme(biomeKey);
  const effKind = kind === 'dwelling' ? 'dwelling_stone' : kind;
  const v = variant & 1;
  const seed = hashStr(`pad:${effKind}:${theme.key}:${v}`);
  const rng = mulberry32(seed);
  const cx = W / 2;
  const cy = H * 0.52;

  const isSnow = biomeKey === 'snow';
  const isLava = biomeKey === 'lava';
  const isSand = biomeKey === 'sand';

  const earthTone =
    effKind === 'mine' || effKind === 'ruins'
      ? mixHex(theme.groundBase, theme.rockBase, 0.55)
      : effKind === 'town'
        ? mixHex(theme.groundBase, theme.roadCobble, 0.45)
        : mixHex(theme.groundBase, theme.roadDirt, 0.54);
  const centerTone =
    effKind === 'town' || effKind === 'dwelling_stone'
      ? mixHex(theme.roadCobble, theme.groundDark, 0.24)
      : effKind === 'mine' || effKind === 'ruins'
        ? mixHex(theme.rockBase, theme.groundDark, 0.34)
        : mixHex(theme.roadDirt, theme.groundBase, 0.26);

  // 1. Directional southeast ambient slope shade
  paintRadialLobe(
    ctx,
    cx + 10,
    cy + 7,
    effKind === 'town' ? 60 : 52,
    effKind === 'town' ? 34 : 29,
    theme.shadowTint,
    effKind === 'ruins' ? 0.18 : 0.22,
    0.1,
  );

  // 2. Outer feathered cleared-earth verge sampled from real dirt/road PNG
  const padRX =
    effKind === 'town'
      ? 64
      : effKind === 'mine'
        ? 60
        : effKind === 'ruins'
          ? 58
          : 58;
  const padRY =
    effKind === 'town'
      ? 40
      : effKind === 'mine'
        ? 36
        : effKind === 'ruins'
          ? 35
          : 34;

  const { canvas: vergeCanvas, ctx: vergeCtx } = createArtCanvas(W, H, 2);
  const vergeImg =
    effKind === 'mine' || effKind === 'ruins'
      ? (textures?.rockImg ?? textures?.dirtImg ?? textures?.biomeImg)
      : (textures?.dirtImg ?? textures?.roadDirtImg ?? textures?.biomeImg);
  fillWithPatternOrColor(
    vergeCtx,
    W,
    H,
    vergeImg,
    earthTone,
    seed & 63,
    (seed >>> 6) & 63,
  );
  vergeCtx.fillStyle = rgba(earthTone, isSnow || isSand || isLava ? 0.3 : 0.38);
  vergeCtx.fillRect(0, 0, W, H);
  applyFeatheredMask(vergeCtx, W, H, (mctx) => {
    paintMaskLobe(mctx, cx, cy, padRX, padRY, 0.88, 0.18);
    const dabRng = mulberry32(seed ^ 0x2f19);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + (dabRng() - 0.5) * 0.28;
      paintMaskLobe(
        mctx,
        cx + Math.cos(a) * padRX * 0.64,
        cy + Math.sin(a) * padRY * 0.64,
        18 + dabRng() * 9,
        11 + dabRng() * 6,
        0.54,
        0.1,
      );
    }
  });
  ctx.drawImage(vergeCanvas, 0, 0, W, H);

  // 3. Southern approach footpath/causeway taper blending into surrounding map
  if (effKind !== 'ruins') {
    const pathW = effKind === 'town' ? 24 : effKind === 'mine' ? 18 : 16;
    const { canvas: pathCanvas, ctx: pathCtx } = createArtCanvas(W, H, 2);
    const pathImg =
      effKind === 'town'
        ? (textures?.cobbleImg ?? textures?.roadDirtImg ?? textures?.dirtImg)
        : (textures?.roadDirtImg ?? textures?.dirtImg);
    fillWithPatternOrColor(pathCtx, W, H, pathImg, centerTone, 12, 8);
    pathCtx.fillStyle = rgba(centerTone, 0.25);
    pathCtx.fillRect(0, 0, W, H);
    applyFeatheredMask(pathCtx, W, H, (mctx) => {
      const pGrad = mctx.createLinearGradient(cx, cy + 4, cx, H - 3);
      pGrad.addColorStop(0, 'rgba(0,0,0,0.82)');
      pGrad.addColorStop(0.58, 'rgba(0,0,0,0.46)');
      pGrad.addColorStop(1, 'rgba(0,0,0,0)');
      polyPath(mctx, [
        [cx - pathW * 0.72, cy + 4],
        [cx + pathW * 0.72, cy + 4],
        [cx + pathW * 1.48, H - 3],
        [cx - pathW * 1.48, H - 3],
      ]);
      mctx.fillStyle = pGrad;
      mctx.fill();
    });
    ctx.drawImage(pathCanvas, 0, 0, W, H);
  }

  // 4. Inner foundation terrace matching structure architecture
  if (effKind === 'town' || effKind === 'dwelling_stone' || effKind === 'structure') {
    const dx = effKind === 'town' ? 48 : effKind === 'dwelling_stone' ? 37 : 32;
    const dy = effKind === 'town' ? 25 : effKind === 'dwelling_stone' ? 20 : 17;
    const diamond: Array<[number, number]> = [
      [cx, cy - dy],
      [cx + dx, cy + 1],
      [cx, cy + dy + 2],
      [cx - dx, cy + 1],
    ];
    const { canvas: plazaCanvas, ctx: plazaCtx } = createArtCanvas(W, H, 2);
    const plazaImg =
      effKind === 'town'
        ? (textures?.cobbleImg ?? textures?.rockImg ?? textures?.dirtImg)
        : effKind === 'dwelling_stone'
          ? (textures?.cobbleImg ?? textures?.rockImg ?? textures?.roadDirtImg)
          : (textures?.roadDirtImg ?? textures?.cobbleImg ?? textures?.dirtImg);
    fillWithPatternOrColor(
      plazaCtx,
      W,
      H,
      plazaImg,
      centerTone,
      (seed >>> 4) & 63,
      (seed >>> 10) & 63,
    );
    plazaCtx.fillStyle = rgba(centerTone, effKind === 'town' ? 0.24 : 0.28);
    plazaCtx.fillRect(0, 0, W, H);
    applyFeatheredMask(plazaCtx, W, H, (mctx) => {
      polyPath(mctx, diamond);
      mctx.fillStyle = 'rgba(0,0,0,0.86)';
      mctx.fill();
      paintMaskLobe(mctx, cx, cy + 1, dx * 1.05, dy * 1.08, 0.55, 0.35);
    });
    ctx.drawImage(plazaCanvas, 0, 0, W, H);

    // Subtle warm-TL / cool-SE terrace rim bevel + irregular curb stones
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba('#fff2d6', 0.2);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(diamond[3][0], diamond[3][1]);
    ctx.lineTo(diamond[0][0], diamond[0][1]);
    ctx.lineTo(diamond[1][0], diamond[1][1]);
    ctx.stroke();
    ctx.strokeStyle = rgba(theme.inkColor, 0.34);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(diamond[3][0], diamond[3][1]);
    ctx.lineTo(diamond[2][0], diamond[2][1]);
    ctx.lineTo(diamond[1][0], diamond[1][1]);
    ctx.stroke();
    ctx.restore();

    const curbCount = effKind === 'town' ? 14 : 9;
    for (let i = 0; i < curbCount; i++) {
      const t = i / curbCount;
      const seg = Math.floor(t * 4);
      const localT = t * 4 - seg;
      const p0 = diamond[seg];
      const p1 = diamond[(seg + 1) % 4];
      const sx = lerp(p0[0], p1[0], localT) + (rng() - 0.5) * 3.5;
      const sy = lerp(p0[1], p1[1], localT) + (rng() - 0.5) * 2.5;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 3.6 + rng() * 3.0, 1.8 + rng() * 1.3, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
      fillAndInk(
        ctx,
        i % 3 === 0 ? theme.ruinLight : i % 3 === 1 ? theme.roadCobble : theme.ruinBase,
        rgba(theme.roadCobbleMortar, 0.42),
        0.48,
      );
    }

    if (effKind === 'dwelling_stone') {
      for (let i = 0; i < 5; i++) {
        const sx = cx + (rng() - 0.5) * 14;
        const sy = cy + dy - 2 + i * 5.2;
        ctx.beginPath();
        ctx.ellipse(sx, sy, 4.2 + rng() * 2.4, 2.0 + rng() * 1.1, (rng() - 0.5) * 0.25, 0, Math.PI * 2);
        fillAndInk(ctx, i % 2 === 0 ? theme.ruinBase : theme.roadCobble, rgba(theme.inkColor, 0.34), 0.46);
      }
    }
  } else if (effKind === 'dwelling_earth') {
    // Organic compacted woodland/earth yard with rustic fieldstones & mossy border
    const { canvas: yardCanvas, ctx: yardCtx } = createArtCanvas(W, H, 2);
    fillWithPatternOrColor(
      yardCtx,
      W,
      H,
      textures?.roadDirtImg ?? textures?.dirtImg,
      centerTone,
      (seed >>> 2) & 63,
      (seed >>> 8) & 63,
    );
    yardCtx.fillStyle = rgba(centerTone, 0.28);
    yardCtx.fillRect(0, 0, W, H);
    applyFeatheredMask(yardCtx, W, H, (mctx) => {
      paintMaskLobe(mctx, cx, cy + 1, 42, 24, 0.86, 0.24);
    });
    ctx.drawImage(yardCanvas, 0, 0, W, H);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + rng() * 0.35;
      const sx = cx + Math.cos(a) * (31 + rng() * 8);
      const sy = cy + Math.sin(a) * (17 + rng() * 5);
      ctx.beginPath();
      ctx.ellipse(sx, sy, 3.2 + rng() * 2.8, 1.8 + rng() * 1.2, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
      fillAndInk(ctx, i % 2 === 0 ? theme.rockLight : theme.rockBase, rgba(theme.inkColor, 0.38), 0.48);
    }
    for (let i = 0; i < 5; i++) {
      const sx = cx + (rng() - 0.5) * 14;
      const sy = cy + 12 + i * 5.2;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 4.0 + rng() * 2.4, 1.9 + rng() * 1.0, (rng() - 0.5) * 0.3, 0, Math.PI * 2);
      fillAndInk(ctx, i % 2 === 0 ? theme.ruinBase : theme.roadDirt, rgba(theme.inkColor, 0.34), 0.45);
    }
  } else if (effKind === 'mine') {
    // Excavated quarry shelf, crushed gravel fan & twin weathered cart-wheel ruts
    const { canvas: shelfCanvas, ctx: shelfCtx } = createArtCanvas(W, H, 2);
    fillWithPatternOrColor(
      shelfCtx,
      W,
      H,
      textures?.rockImg ?? textures?.dirtImg,
      centerTone,
      (seed >>> 5) & 63,
      (seed >>> 11) & 63,
    );
    shelfCtx.fillStyle = rgba(centerTone, 0.32);
    shelfCtx.fillRect(0, 0, W, H);
    applyFeatheredMask(shelfCtx, W, H, (mctx) => {
      paintMaskLobe(mctx, cx, cy - 1, 46, 25, 0.88, 0.2);
      paintMaskLobe(mctx, cx, cy + 14, 34, 22, 0.62, 0.14);
    });
    ctx.drawImage(shelfCanvas, 0, 0, W, H);

    ctx.strokeStyle = rgba(theme.groundDark, 0.44);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy + 2);
    ctx.quadraticCurveTo(cx - 8, cy + 18, cx - 10, cy + 36);
    ctx.moveTo(cx + 7, cy + 2);
    ctx.quadraticCurveTo(cx + 8, cy + 18, cx + 10, cy + 36);
    ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      const dist = 0.2 + rng() * 0.66;
      const sx = cx + Math.cos(a) * padRX * dist;
      const sy = cy + Math.sin(a) * padRY * dist;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 2.0 + rng() * 2.8, 1.3 + rng() * 1.4, (rng() - 0.5) * 0.6, 0, Math.PI * 2);
      fillAndInk(ctx, i % 2 === 0 ? theme.rockLight : theme.rockBase, rgba(theme.inkColor, 0.36), 0.45);
    }
  } else {
    // Ruins / focal landmark rock-and-earth scatter bed
    for (let i = 0; i < 12; i++) {
      const a = rng() * Math.PI * 2;
      const dist = 0.22 + rng() * 0.58;
      const sx = cx + Math.cos(a) * padRX * dist;
      const sy = cy + Math.sin(a) * padRY * dist;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 2.4 + rng() * 3.2, 1.5 + rng() * 1.5, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
      fillAndInk(
        ctx,
        i % 3 === 0 ? theme.ruinLight : i % 2 === 0 ? theme.rockBase : theme.ruinBase,
        rgba(theme.inkColor, 0.34),
        0.46,
      );
    }
  }

  // 5. Soft perimeter moss/grass transition flecks tying pad rim into surrounding tile
  const fleckColor = isSnow
    ? '#d9e5ee'
    : isSand
      ? '#c89b5a'
      : isLava
        ? '#45302a'
        : theme.mossColor;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rng() * 0.4;
    const fx = cx + Math.cos(a) * padRX * (0.72 + rng() * 0.2);
    const fy = cy + Math.sin(a) * padRY * (0.72 + rng() * 0.2);
    ctx.strokeStyle = rgba(fleckColor, 0.34);
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx - 3, fy + 1);
    ctx.quadraticCurveTo(fx, fy - 4, fx + 3, fy - 2.5);
    ctx.stroke();
  }

  return canvas;
}

/**
 * Generates a 128x64 (dpr=2) foreground terrain seam-wrap fringe drawn directly
 * in front of the bottom edge of chroma-keyed HD PNG sprites (zIndex + 0.5) so
 * mountains, dwellings, towns, mines, and trees visually emerge from the map.
 * Buildings use a U-shaped flank-hugging mask leaving front doorways crystal clear.
 */
export function renderTerrainSeamWrap(
  biomeKey: string,
  kind: SeamWrapKind,
  variant = 0,
  textures?: GroundBlendTextures,
): HTMLCanvasElement {
  const W = 128;
  const H = 64;
  const { canvas, ctx } = createArtCanvas(W, H, 2);
  const theme = resolveBiomeTheme(biomeKey);
  const v = ((variant % 3) + 3) % 3;
  const seed = hashStr(`swrap:${kind}:${theme.key}:${v}`);
  const rng = mulberry32(seed);

  const isSnow = biomeKey === 'snow';
  const isSand = biomeKey === 'sand';
  const isLava = biomeKey === 'lava';
  const isLush = biomeKey === 'grass' || biomeKey === 'rough' || biomeKey === 'swamp';

  // Step A: Fill with real HD biome terrain texture (fallback biome ground gradient)
  const { canvas: turfCanvas, ctx: turfCtx } = createArtCanvas(W, H, 2);
  const drewPattern = fillWithPatternOrColor(
    turfCtx,
    W,
    H,
    textures?.biomeImg ?? (isLava ? textures?.rockImg : undefined),
    theme.groundBase,
    seed & 63,
    (seed >>> 6) & 63,
  );
  if (!drewPattern) {
    const bg = turfCtx.createLinearGradient(0, 12, 0, H);
    bg.addColorStop(0, theme.groundLight);
    bg.addColorStop(0.5, theme.groundBase);
    bg.addColorStop(1, theme.groundDark);
    turfCtx.fillStyle = bg;
    turfCtx.fillRect(0, 0, W, H);
  } else {
    // Lightly seat the fringe tone so it hugs the base shadow without looking flat-pasted
    turfCtx.fillStyle = rgba(isSnow ? '#dce7f0' : theme.groundDark, isSnow ? 0.08 : 0.14);
    turfCtx.fillRect(0, 0, W, H);
  }

  // Step B: Sculpted feather mask (full-width wavy ridge for mountains; U-shaped flank wrap for buildings/mines)
  applyFeatheredMask(turfCtx, W, H, (mctx) => {
    const dabRng = mulberry32(seed ^ 0x71e3);
    if (kind === 'mountain') {
      const count = 11;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const x = 14 + t * 100 + (dabRng() - 0.5) * 6;
        const arcDrop = Math.pow((t - 0.5) * 2, 2) * 8;
        const y = 39 - arcDrop + Math.sin(t * Math.PI * 3 + v) * 3.5;
        paintMaskLobe(mctx, x, y, 16 + dabRng() * 7, 11 + dabRng() * 5, 0.88, 0.16);
      }
      // Rising organic tongues climbing slightly over the mountain's bottom rim
      for (let i = 0; i < 6; i++) {
        const x = 22 + i * 16 + (dabRng() - 0.5) * 8;
        paintMaskLobe(mctx, x, 27 + dabRng() * 6, 9 + dabRng() * 5, 11 + dabRng() * 4, 0.62, 0.12);
      }
    } else if (kind === 'forest') {
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const x = 26 + t * 76 + (dabRng() - 0.5) * 5;
        const y = 40 + (dabRng() - 0.5) * 5;
        paintMaskLobe(mctx, x, y, 14 + dabRng() * 6, 9 + dabRng() * 4, 0.78, 0.14);
      }
    } else if (kind === 'mine') {
      // Shoulder-hugging rock/turf flanks keeping tunnel adit & cart track clear
      for (const side of [-1, 1]) {
        const baseX = side < 0 ? 25 : W - 25;
        for (let i = 0; i < 4; i++) {
          paintMaskLobe(
            mctx,
            baseX + side * (i * 4 - 4) + (dabRng() - 0.5) * 4,
            30 + i * 5.2,
            15 + dabRng() * 6,
            10 + dabRng() * 4,
            0.88,
            0.16,
          );
        }
      }
    } else {
      // U-shaped flank-hugging wrap for towns, dwellings & structures — doorway center stays crisp
      const span = kind === 'town' ? 30 : 28;
      for (const side of [-1, 1]) {
        const startX = side < 0 ? 18 : W - 18;
        for (let i = 0; i < 4; i++) {
          const frac = i / 3;
          const x = startX - side * frac * span + (dabRng() - 0.5) * 4;
          const y = 30 + frac * 11 + (dabRng() - 0.5) * 3;
          paintMaskLobe(mctx, x, y, 14 + dabRng() * 5, 9 + dabRng() * 4, 0.84 - frac * 0.16, 0.15);
        }
      }
    }
    // Guarantee top and bottom edges feather cleanly to zero alpha (zero seam line)
    mctx.globalCompositeOperation = 'destination-in';
    const vFade = mctx.createLinearGradient(0, 12, 0, H - 3);
    vFade.addColorStop(0, 'rgba(0,0,0,0)');
    vFade.addColorStop(0.24, 'rgba(0,0,0,1)');
    vFade.addColorStop(0.74, 'rgba(0,0,0,1)');
    vFade.addColorStop(1, 'rgba(0,0,0,0)');
    mctx.fillStyle = vFade;
    mctx.fillRect(0, 0, W, H);
    mctx.globalCompositeOperation = 'source-over';
  });

  ctx.drawImage(turfCanvas, 0, 0, W, H);

  // Step C: Subtle dark-fantasy micro-foreground details matching HD ink weight
  const pickSlotX = (): number => {
    if (kind === 'mountain') return 16 + rng() * 96;
    if (kind === 'forest') return 28 + rng() * 72;
    if (kind === 'mine') {
      return rng() < 0.5 ? 14 + rng() * 26 : W - 40 + rng() * 26;
    }
    return rng() < 0.5 ? 16 + rng() * 28 : W - 44 + rng() * 28;
  };

  const detailCount = kind === 'mountain' ? 12 : kind === 'forest' ? 7 : 8;
  for (let i = 0; i < detailCount; i++) {
    const x = pickSlotX();
    const y = 31 + rng() * 16;
    if (isSnow) {
      // Soft windswept snowdrift pillow or frosted pebble
      if (i % 3 === 0) {
        const pr = 1.8 + rng() * 2.0;
        ctx.beginPath();
        ctx.ellipse(x, y + 1, pr * 1.3, pr * 0.65, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
        fillAndInk(ctx, '#8aa0b4', rgba(theme.inkColor, 0.32), 0.45);
      } else {
        ctx.beginPath();
        ctx.ellipse(x, y, 5.5 + rng() * 4.5, 2.5 + rng() * 1.5, 0, 0, Math.PI * 2);
        ctx.fillStyle = rgba('#e4eff7', 0.66);
        ctx.fill();
      }
    } else if (isSand) {
      if (i % 3 === 0) {
        const pr = 1.7 + rng() * 2.2;
        ctx.beginPath();
        ctx.ellipse(x, y + 1, pr * 1.25, pr * 0.65, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
        fillAndInk(ctx, '#b98249', rgba(theme.inkColor, 0.3), 0.42);
      } else {
        ctx.strokeStyle = rgba('#e4bc78', 0.5);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x - 5, y + 1);
        ctx.quadraticCurveTo(x, y - 2, x + 6, y + 0.5);
        ctx.stroke();
      }
    } else if (isLava) {
      const pr = 2.0 + rng() * 2.6;
      ctx.beginPath();
      ctx.ellipse(x, y + 1, pr * 1.25, pr * 0.72, (rng() - 0.5) * 0.6, 0, Math.PI * 2);
      fillAndInk(ctx, i % 2 === 0 ? '#3b2b27' : '#241a18', rgba('#0f0a0a', 0.52), 0.55);
      if (i % 4 === 0) {
        ctx.strokeStyle = rgba('#ff7224', 0.38);
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(x - 3, y + 2);
        ctx.lineTo(x + 3, y - 1);
        ctx.stroke();
      }
    } else if (i % 3 === 0) {
      // Small low-contrast talus pebble
      const pr = 1.8 + rng() * 2.4;
      ctx.beginPath();
      ctx.ellipse(x, y + 1, pr * 1.25, pr * 0.65, (rng() - 0.5) * 0.45, 0, Math.PI * 2);
      fillAndInk(
        ctx,
        i % 2 === 0 ? theme.rockLight : theme.rockBase,
        rgba(theme.inkColor, 0.36),
        0.48,
      );
    } else {
      // Soft olive/mossy tuft + restrained grass/scrub wisps
      ctx.beginPath();
      ctx.ellipse(x, y + 1, 4.4 + rng() * 2.8, 2.0 + rng() * 1.1, 0, 0, Math.PI * 2);
      ctx.fillStyle = rgba(isLush ? theme.mossColor : theme.groundDark, 0.46);
      ctx.fill();
      for (let b = -1; b <= 1; b++) {
        const bh = 3.2 + rng() * 3.0 + (kind === 'mountain' && isLush && i % 4 === 1 ? 1.8 : 0);
        ctx.beginPath();
        ctx.moveTo(x + b * 1.5, y + 1);
        ctx.quadraticCurveTo(x + b * 2.8, y - bh * 0.55, x + b * 3.8, y - bh);
        ctx.strokeStyle = rgba(
          b === 0 ? mixHex(theme.foliageLight, theme.groundBase, 0.45) : theme.foliageDark,
          0.66,
        );
        ctx.lineWidth = 1.1;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
  }

  return canvas;
}

