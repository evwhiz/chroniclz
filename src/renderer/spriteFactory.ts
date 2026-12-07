// =============================================================================
// Heroes of Might & Magic — HD Painterly Vector Fantasy Sprite Factory
// =============================================================================
// High-DPI (2x canvas resolution) procedural painterly vector/Canvas2D sprite
// & texture generator returning cached PixiJS v8 Texture objects and Data-URL
// portrait/icon helpers for the React HUD.

import { Texture } from 'pixi.js';
import type {
  AdventureObject,
  ArtifactId,
  ArtifactRarity,
  ArtifactSlotType,
  BorderGuardColor,
  BuildingId,
  CreatureId,
  FactionId,
  MapObjectType,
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
} from '../core/constants';

// -----------------------------------------------------------------------------
// Deterministic Hash & Canvas Helpers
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
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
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
  alpha = 0.42,
): void {
  const grad = ctx.createRadialGradient(cx, cy, rx * 0.1, cx, cy, rx);
  grad.addColorStop(0, `rgba(7, 10, 18, ${alpha})`);
  grad.addColorStop(0.7, `rgba(7, 10, 18, ${alpha * 0.45})`);
  grad.addColorStop(1, 'rgba(7, 10, 18, 0)');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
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

  // Pole with gold finial
  ctx.strokeStyle = '#3b2718';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -24);
  ctx.stroke();

  ctx.fillStyle = '#f5d26b';
  ctx.beginPath();
  ctx.arc(0, -25, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2d1c0c';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Flowing swallow-tail pennant
  const wave = Math.sin(phase) * 2.2;
  const wave2 = Math.cos(phase * 1.1) * 1.8;
  const grad = ctx.createLinearGradient(0, -23, 18, -14);
  grad.addColorStop(0, c.light);
  grad.addColorStop(0.45, c.primary);
  grad.addColorStop(1, c.dark);

  ctx.beginPath();
  ctx.moveTo(1, -23);
  ctx.quadraticCurveTo(9, -24 + wave, 18, -21 + wave2);
  ctx.lineTo(13, -17 + wave * 0.6);
  ctx.lineTo(18, -13 + wave2);
  ctx.quadraticCurveTo(9, -15 + wave, 1, -14);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#181018';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Gold trim stripe
  ctx.strokeStyle = 'rgba(252, 224, 134, 0.75)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(2, -18.5);
  ctx.quadraticCurveTo(8, -19.5 + wave * 0.7, 13, -17 + wave * 0.5);
  ctx.stroke();

  ctx.restore();
}

// -----------------------------------------------------------------------------
// Terrain & Road Painterly Renderers (64x64 logical -> 128x128 HiDPI)
// -----------------------------------------------------------------------------

function renderTerrainTile(
  terrain: TerrainType,
  variant: number,
  isNecroCorrupted = false,
  waterFrame = 0,
): HTMLCanvasElement {
  const S = 64;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const rng = makeRng(hashString(`${terrain}_${variant}_${isNecroCorrupted ? 'n' : 'c'}`));

  const baseColors: Record<TerrainType, [string, string, string]> = {
    grass: ['#3f7a38', '#4f8f42', '#31612c'],
    dirt: isNecroCorrupted
      ? ['#362d38', '#473c48', '#261f29']
      : ['#7c5b3e', '#8f6b49', '#61452d'],
    sand: ['#d2b274', '#e0c286', '#b89457'],
    snow: ['#dce8f5', '#edf5fc', '#b8cbe0'],
    swamp: ['#364d3b', '#445e47', '#26382b'],
    rough: ['#7b6d5a', '#8e7f69', '#5e5243'],
    lava: ['#3d2324', '#4d2b2a', '#241416'],
    subterranean: ['#2d2838', '#3c3649', '#1e1a27'],
    water: ['#164e7a', '#1e6599', '#0f395c'],
    rock: ['#292930', '#383842', '#191920'],
  };

  const [c1, c2, c3] = baseColors[terrain] ?? baseColors.grass;

  // Painterly multi-stop base wash
  const bg = ctx.createLinearGradient(0, 0, S, S);
  bg.addColorStop(0, c2);
  bg.addColorStop(0.55, c1);
  bg.addColorStop(1, c3);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Soft painterly mottled patches
  for (let i = 0; i < 6; i++) {
    const px = rng() * S;
    const py = rng() * S;
    const pr = 10 + rng() * 18;
    const rg = ctx.createRadialGradient(px, py, 1, px, py, pr);
    const bright = rng() > 0.5;
    rg.addColorStop(
      0,
      bright ? 'rgba(255, 255, 235, 0.09)' : 'rgba(12, 16, 24, 0.12)',
    );
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Terrain-specific painterly brushwork
  if (terrain === 'grass') {
    // Grass blade tufts
    for (let i = 0; i < 16; i++) {
      const gx = 5 + rng() * (S - 10);
      const gy = 6 + rng() * (S - 10);
      ctx.strokeStyle = rng() > 0.4 ? 'rgba(126, 189, 88, 0.55)' : 'rgba(34, 72, 28, 0.5)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx - 2, gy - 4, gx - 3.5, gy - 6);
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + 1.5, gy - 4, gx + 3, gy - 5.5);
      ctx.stroke();
    }
    // Subtle wildflowers
    const flowerCount = variant % 2 === 0 ? 4 : 2;
    const flowerColors = ['#fef08a', '#f8fafc', '#fca5a5', '#93c5fd'];
    for (let i = 0; i < flowerCount; i++) {
      const fx = 8 + rng() * (S - 16);
      const fy = 8 + rng() * (S - 16);
      ctx.fillStyle = flowerColors[Math.floor(rng() * flowerColors.length)];
      ctx.beginPath();
      ctx.arc(fx, fy, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (terrain === 'dirt') {
    // Cracked earth + pebbles (+ spectral Necropolis veins when corrupted)
    for (let i = 0; i < 12; i++) {
      const px = 4 + rng() * (S - 8);
      const py = 4 + rng() * (S - 8);
      ctx.fillStyle = isNecroCorrupted
        ? 'rgba(20, 15, 25, 0.45)'
        : 'rgba(68, 46, 28, 0.38)';
      ctx.beginPath();
      ctx.ellipse(px, py, 1.8 + rng() * 2.5, 1.1 + rng() * 1.4, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    if (isNecroCorrupted) {
      // Faint spectral cursed cracks
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.24)';
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 3; i++) {
        let cx = 8 + rng() * 48;
        let cy = 8 + rng() * 48;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 4; s++) {
          cx += (rng() - 0.5) * 18;
          cy += (rng() - 0.5) * 18;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    }
  } else if (terrain === 'sand') {
    // Wind-swept dune ripples
    ctx.strokeStyle = 'rgba(255, 244, 210, 0.34)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      const ry = 8 + i * 12 + rng() * 4;
      ctx.beginPath();
      ctx.moveTo(2, ry);
      ctx.bezierCurveTo(20, ry - 4, 42, ry + 4, S - 2, ry - 1);
      ctx.stroke();
    }
  } else if (terrain === 'snow') {
    // Crystalline frost sparkles & soft snowdrifts
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const sy = 10 + i * 14 + rng() * 5;
      ctx.beginPath();
      ctx.moveTo(4, sy);
      ctx.quadraticCurveTo(32, sy - 5, S - 4, sy + 2);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(4 + rng() * 56, 4 + rng() * 56, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (terrain === 'swamp') {
    // Murky pools & mossy tufts
    for (let i = 0; i < 3; i++) {
      const px = 14 + rng() * 36;
      const py = 14 + rng() * 36;
      const rx = 7 + rng() * 7;
      const ry = 4 + rng() * 4;
      ctx.fillStyle = 'rgba(21, 52, 42, 0.65)';
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rng() * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(132, 204, 22, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  } else if (terrain === 'rough') {
    // Cracked scrubland stones
    for (let i = 0; i < 10; i++) {
      const rx = 6 + rng() * 52;
      const ry = 6 + rng() * 52;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(175, 160, 138, 0.45)' : 'rgba(62, 52, 41, 0.45)';
      ctx.beginPath();
      ctx.moveTo(rx, ry - 3);
      ctx.lineTo(rx + 4, ry);
      ctx.lineTo(rx + 1, ry + 3);
      ctx.lineTo(rx - 3, ry + 1);
      ctx.closePath();
      ctx.fill();
    }
  } else if (terrain === 'lava') {
    // Cracked obsidian with glowing magma veins
    ctx.strokeStyle = '#ff6b1a';
    ctx.lineWidth = 2.4;
    ctx.shadowColor = '#ff4500';
    ctx.shadowBlur = 5;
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
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  } else if (terrain === 'subterranean') {
    // Cavern flagstone veins & subtle luminescent moss specks
    ctx.strokeStyle = 'rgba(15, 12, 24, 0.48)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) {
      const sx = rng() * S;
      const sy = rng() * S;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rng() - 0.5) * 24, sy + (rng() - 0.5) * 24);
      ctx.stroke();
    }
    if (variant % 2 === 0) {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = 'rgba(129, 140, 248, 0.28)';
        ctx.beginPath();
        ctx.arc(8 + rng() * 48, 8 + rng() * 48, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (terrain === 'water') {
    // Shimmering animated water caustics & gentle wave crests
    const phase = (waterFrame / 6) * Math.PI * 2;
    for (let row = 0; row < 4; row++) {
      const y = 9 + row * 15 + Math.sin(phase + row * 1.4) * 2.2;
      const shift = Math.cos(phase + row) * 4;
      ctx.strokeStyle = 'rgba(147, 218, 255, 0.34)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(4 + shift, y);
      ctx.quadraticCurveTo(18 + shift, y - 3.5, 32 + shift, y);
      ctx.quadraticCurveTo(46 + shift, y + 3.5, 60 + shift, y);
      ctx.stroke();
    }
    // Specular sparkles
    for (let i = 0; i < 5; i++) {
      const sx = (10 + i * 12 + waterFrame * 5) % 58 + 3;
      const sy = (12 + i * 13) % 54 + 4;
      const alpha = 0.25 + 0.4 * Math.abs(Math.sin(phase + i));
      ctx.fillStyle = `rgba(224, 246, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (terrain === 'rock') {
    // Impassable abyssal rock face
    ctx.strokeStyle = 'rgba(10, 10, 16, 0.65)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const rx = 6 + rng() * 52;
      const ry = 6 + rng() * 52;
      ctx.fillStyle = 'rgba(68, 68, 82, 0.45)';
      ctx.beginPath();
      ctx.moveTo(rx - 8, ry + 5);
      ctx.lineTo(rx - 2, ry - 6);
      ctx.lineTo(rx + 9, ry + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Ultra-subtle tile bevel so grid reads crisply without harsh lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, S - 1, S - 1);

  return canvas;
}

/**
 * Seamless 4-bit N(1)/E(2)/S(4)/W(8) road tile overlay.
 */
function renderRoadTile(road: RoadType, mask: number): HTMLCanvasElement {
  const S = 64;
  const C = S / 2;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  if (road === 'none') return canvas;

  const palette: Record<Exclude<RoadType, 'none'>, { base: string; edge: string; hi: string; width: number }> = {
    dirt: { base: '#a57c52', edge: '#5a3d24', hi: '#c9a378', width: 15 },
    gravel: { base: '#9e978e', edge: '#56514b', hi: '#cac4bc', width: 16 },
    cobblestone: { base: '#9da5b0', edge: '#464d59', hi: '#d6dde8', width: 18 },
  };
  const p = palette[road];
  const hasN = (mask & 1) !== 0;
  const hasE = (mask & 2) !== 0;
  const hasS = (mask & 4) !== 0;
  const hasW = (mask & 8) !== 0;

  const drawPaths = (strokeWidth: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = strokeWidth;
    ctx.beginPath();
    if (!hasN && !hasE && !hasS && !hasW) {
      ctx.arc(C, C, strokeWidth * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      return;
    }
    if (hasN) {
      ctx.moveTo(C, C);
      ctx.lineTo(C, 0);
    }
    if (hasE) {
      ctx.moveTo(C, C);
      ctx.lineTo(S, C);
    }
    if (hasS) {
      ctx.moveTo(C, C);
      ctx.lineTo(C, S);
    }
    if (hasW) {
      ctx.moveTo(C, C);
      ctx.lineTo(0, C);
    }
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(C, C, strokeWidth * 0.48, 0, Math.PI * 2);
    ctx.fill();
  };

  // Outer inked border
  drawPaths(p.width + 4, p.edge);
  // Road body
  drawPaths(p.width, p.base);
  // Center worn highlight
  drawPaths(p.width * 0.48, p.hi);

  // Cobblestone masonry blocks or dirt wheel ruts
  if (road === 'cobblestone') {
    const rng = makeRng(hashString(`cobble_${mask}`));
    ctx.strokeStyle = 'rgba(42, 48, 60, 0.42)';
    ctx.lineWidth = 0.85;
    for (let i = 0; i < 18; i++) {
      const bx = C + (rng() - 0.5) * (hasE || hasW ? 52 : 12);
      const by = C + (rng() - 0.5) * (hasN || hasS ? 52 : 12);
      const onVert = Math.abs(bx - C) < 8 && ((by < C && hasN) || (by > C && hasS));
      const onHoriz = Math.abs(by - C) < 8 && ((bx < C && hasW) || (bx > C && hasE));
      if (onVert || onHoriz || (Math.abs(bx - C) < 7 && Math.abs(by - C) < 7)) {
        ctx.strokeRect(bx - 2.5, by - 2, 5, 4);
      }
    }
  }

  return canvas;
}

function renderObstacle(
  kind: 'mountain' | 'forest' | 'crater' | 'cavern_wall' | 'reef',
  variant: number,
  terrain: TerrainType = 'grass',
): HTMLCanvasElement {
  const S = 76;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const rng = makeRng(hashString(`obs_${kind}_${variant}_${terrain}`));

  if (kind === 'mountain') {
    drawGroundShadow(ctx, 38, 62, 31, 10, 0.48);
    const isLava = terrain === 'lava';
    const isSnow = terrain === 'snow';
    const isSub = terrain === 'subterranean';
    const peaks = [
      { cx: 24, top: 24, w: 22 },
      { cx: 52, top: 28, w: 20 },
      { cx: 38, top: 10, w: 28 },
    ];
    for (const pk of peaks) {
      const grad = ctx.createLinearGradient(pk.cx - pk.w, pk.top, pk.cx + pk.w, 64);
      if (isLava) {
        grad.addColorStop(0, '#573634');
        grad.addColorStop(0.6, '#362022');
        grad.addColorStop(1, '#1c1012');
      } else if (isSub) {
        grad.addColorStop(0, '#5f5675');
        grad.addColorStop(0.55, '#3b344d');
        grad.addColorStop(1, '#1d1829');
      } else {
        grad.addColorStop(0, '#9ba4b2');
        grad.addColorStop(0.55, '#646c7a');
        grad.addColorStop(1, '#343942');
      }
      ctx.beginPath();
      ctx.moveTo(pk.cx - pk.w, 63);
      ctx.lineTo(pk.cx - pk.w * 0.28, pk.top + 12);
      ctx.lineTo(pk.cx, pk.top);
      ctx.lineTo(pk.cx + pk.w * 0.35, pk.top + 14);
      ctx.lineTo(pk.cx + pk.w, 63);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = '#141720';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Sunlit ridge highlight on left facet
      ctx.fillStyle = isLava ? 'rgba(255, 118, 56, 0.25)' : 'rgba(235, 245, 255, 0.22)';
      ctx.beginPath();
      ctx.moveTo(pk.cx, pk.top);
      ctx.lineTo(pk.cx - pk.w * 0.28, pk.top + 12);
      ctx.lineTo(pk.cx - pk.w * 0.1, 58);
      ctx.lineTo(pk.cx + 2, 26);
      ctx.closePath();
      ctx.fill();

      // Snow cap or glowing caldera tip
      if (!isLava && !isSub) {
        ctx.fillStyle = isSnow ? '#ffffff' : 'rgba(240, 248, 255, 0.88)';
        ctx.beginPath();
        ctx.moveTo(pk.cx, pk.top);
        ctx.lineTo(pk.cx - pk.w * 0.32, pk.top + 13);
        ctx.lineTo(pk.cx - 3, pk.top + 10);
        ctx.lineTo(pk.cx + 3, pk.top + 15);
        ctx.lineTo(pk.cx + pk.w * 0.28, pk.top + 12);
        ctx.closePath();
        ctx.fill();
      } else if (isLava && pk.top === 10) {
        ctx.fillStyle = '#ff6b1a';
        ctx.beginPath();
        ctx.ellipse(pk.cx, pk.top + 2, 5, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'forest') {
    const isDead = terrain === 'dirt' || terrain === 'lava' || terrain === 'swamp';
    const isSnow = terrain === 'snow';
    drawGroundShadow(ctx, 38, 61, 28, 9, 0.4);
    const trees = [
      { x: 22, y: 54, s: 0.85 },
      { x: 52, y: 56, s: 0.82 },
      { x: 37, y: 60, s: 1.05 },
    ];
    for (const tr of trees) {
      ctx.save();
      ctx.translate(tr.x, tr.y);
      ctx.scale(tr.s, tr.s);
      // Trunk
      ctx.fillStyle = '#4a2f1d';
      ctx.fillRect(-3.5, -14, 7, 15);
      ctx.strokeStyle = '#1b110a';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-3.5, -14, 7, 15);

      if (isDead) {
        // Gnarled gothic dead tree branches
        ctx.strokeStyle = '#30232b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -12);
        ctx.lineTo(-10, -28);
        ctx.moveTo(-5, -20);
        ctx.lineTo(-14, -22);
        ctx.moveTo(0, -14);
        ctx.lineTo(9, -31);
        ctx.moveTo(4, -22);
        ctx.lineTo(13, -24);
        ctx.stroke();
        // Faint spectral mist leaf clusters
        ctx.fillStyle = terrain === 'swamp' ? 'rgba(74, 112, 68, 0.7)' : 'rgba(92, 68, 108, 0.45)';
        ctx.beginPath();
        ctx.arc(-10, -28, 6, 0, Math.PI * 2);
        ctx.arc(9, -30, 6.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Layered lush painterly evergreen canopy
        const tiers = [
          { y: -12, w: 18, h: 17 },
          { y: -23, w: 14, h: 15 },
          { y: -33, w: 10, h: 13 },
        ];
        for (const t of tiers) {
          const grad = ctx.createLinearGradient(-t.w, t.y - t.h, t.w, t.y);
          grad.addColorStop(0, isSnow ? '#66998a' : '#57a846');
          grad.addColorStop(0.55, isSnow ? '#2f5e53' : '#2d6e32');
          grad.addColorStop(1, '#17381f');
          ctx.beginPath();
          ctx.moveTo(0, t.y - t.h);
          ctx.lineTo(t.w, t.y);
          ctx.quadraticCurveTo(0, t.y + 4, -t.w, t.y);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.strokeStyle = '#0f2414';
          ctx.lineWidth = 1.25;
          ctx.stroke();

          if (isSnow) {
            ctx.fillStyle = 'rgba(240, 249, 255, 0.85)';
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
    // Subterranean basalt pillar with glowing crystal veins
    drawGroundShadow(ctx, 38, 62, 29, 10, 0.55);
    const grad = ctx.createLinearGradient(14, 12, 62, 64);
    grad.addColorStop(0, '#5a5075');
    grad.addColorStop(0.5, '#332c47');
    grad.addColorStop(1, '#171324');
    ctx.beginPath();
    ctx.moveTo(12, 62);
    ctx.lineTo(18, 22);
    ctx.lineTo(31, 10);
    ctx.lineTo(48, 14);
    ctx.lineTo(62, 28);
    ctx.lineTo(65, 62);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = '#0d0a16';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Glowing amethyst crystal cluster
    const crystals = [
      { x: 34, y: 36, h: 16, a: -0.2 },
      { x: 42, y: 40, h: 12, a: 0.25 },
    ];
    for (const c of crystals) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.a);
      ctx.fillStyle = '#a855f7';
      ctx.beginPath();
      ctx.moveTo(-3.5, 0);
      ctx.lineTo(0, -c.h);
      ctx.lineTo(3.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(233, 213, 255, 0.7)';
      ctx.beginPath();
      ctx.moveTo(-2, -1);
      ctx.lineTo(0, -c.h);
      ctx.lineTo(0.5, -1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  } else if (kind === 'reef') {
    // Jagged ocean sea stacks with white foam collar
    ctx.strokeStyle = 'rgba(224, 246, 255, 0.65)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(38, 52, 24, 10, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(18, 52);
    ctx.lineTo(28, 24);
    ctx.lineTo(39, 36);
    ctx.lineTo(48, 20);
    ctx.lineTo(58, 52);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    // Crater
    ctx.fillStyle = 'rgba(22, 16, 18, 0.72)';
    ctx.beginPath();
    ctx.ellipse(38, 44, 24, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6b5344';
    ctx.lineWidth = 3;
    ctx.stroke();
    const glow = ctx.createRadialGradient(38, 44, 2, 38, 44, 18);
    glow.addColorStop(0, rng() > 0.5 ? 'rgba(255, 90, 20, 0.45)' : 'rgba(15, 10, 14, 0.8)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fill();
  }

  return canvas;
}

// -----------------------------------------------------------------------------
// All 28 Castle & Necropolis Creatures + Neutral Dragons (HD Painterly Vector)
// -----------------------------------------------------------------------------

interface CreatureVisualSpec {
  size: 1 | 2;
  faction: 'castle' | 'necropolis' | 'neutral';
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
  archer: { size: 1, faction: 'castle', upgraded: false, archetype: 'archer', primary: '#3b82f6', secondary: '#92400e', accent: '#e5e7eb' },
  marksman: { size: 1, faction: 'castle', upgraded: true, archetype: 'archer', primary: '#1e40af', secondary: '#78350f', accent: '#fbbf24', glow: '#93c5fd' },
  griffin: { size: 2, faction: 'castle', upgraded: false, archetype: 'griffin', primary: '#b4783e', secondary: '#e8d5b5', accent: '#f59e0b' },
  royal_griffin: { size: 2, faction: 'castle', upgraded: true, archetype: 'griffin', primary: '#e2e8f0', secondary: '#f8fafc', accent: '#eab308', glow: '#fde68a' },
  swordsman: { size: 1, faction: 'castle', upgraded: false, archetype: 'swordsman', primary: '#94a3b8', secondary: '#1d4ed8', accent: '#e2e8f0' },
  crusader: { size: 1, faction: 'castle', upgraded: true, archetype: 'swordsman', primary: '#f8fafc', secondary: '#2563eb', accent: '#f59e0b', glow: '#fef08a' },
  monk: { size: 1, faction: 'castle', upgraded: false, archetype: 'monk', primary: '#92400e', secondary: '#f5deb3', accent: '#fbbf24' },
  zealot: { size: 1, faction: 'castle', upgraded: true, archetype: 'monk', primary: '#f8fafc', secondary: '#1d4ed8', accent: '#facc15', glow: '#60a5fa' },
  cavalier: { size: 2, faction: 'castle', upgraded: false, archetype: 'cavalier', primary: '#2563eb', secondary: '#d6d3d1', accent: '#d97706' },
  champion: { size: 2, faction: 'castle', upgraded: true, archetype: 'cavalier', primary: '#facc15', secondary: '#f8fafc', accent: '#dc2626', glow: '#fef08a' },
  angel: { size: 1, faction: 'castle', upgraded: false, archetype: 'angel', primary: '#f8fafc', secondary: '#fbbf24', accent: '#38bdf8', glow: '#bae6fd' },
  archangel: { size: 1, faction: 'castle', upgraded: true, archetype: 'angel', primary: '#fffbeb', secondary: '#f59e0b', accent: '#ef4444', glow: '#fde047' },

  // Necropolis (14)
  skeleton: { size: 1, faction: 'necropolis', upgraded: false, archetype: 'skeleton', primary: '#e7e5e4', secondary: '#57534e', accent: '#a8a29e' },
  skeleton_warrior: { size: 1, faction: 'necropolis', upgraded: true, archetype: 'skeleton', primary: '#f5f5f4', secondary: '#3f3f46', accent: '#4ade80', glow: '#4ade80' },
  walking_dead: { size: 1, faction: 'necropolis', upgraded: false, archetype: 'zombie', primary: '#65805b', secondary: '#4b3b2f', accent: '#a3b899' },
  zombie: { size: 1, faction: 'necropolis', upgraded: true, archetype: 'zombie', primary: '#4d7c4f', secondary: '#3b2434', accent: '#84cc16', glow: '#84cc16' },
  wight: { size: 1, faction: 'necropolis', upgraded: false, archetype: 'wight', primary: '#64748b', secondary: '#1e293b', accent: '#67e8f9', glow: '#38bdf8' },
  wraith: { size: 1, faction: 'necropolis', upgraded: true, archetype: 'wight', primary: '#4c1d95', secondary: '#0f172a', accent: '#34d399', glow: '#a855f7' },
  vampire: { size: 1, faction: 'necropolis', upgraded: false, archetype: 'vampire', primary: '#18181b', secondary: '#991b1b', accent: '#e2e8f0' },
  vampire_lord: { size: 1, faction: 'necropolis', upgraded: true, archetype: 'vampire', primary: '#09090b', secondary: '#dc2626', accent: '#c084fc', glow: '#ef4444' },
  lich: { size: 1, faction: 'necropolis', upgraded: false, archetype: 'lich', primary: '#4c1d95', secondary: '#d6d3d1', accent: '#4ade80', glow: '#4ade80' },
  power_lich: { size: 1, faction: 'necropolis', upgraded: true, archetype: 'lich', primary: '#581c87', secondary: '#f5f5f4', accent: '#22d3ee', glow: '#22d3ee' },
  black_knight: { size: 2, faction: 'necropolis', upgraded: false, archetype: 'death_knight', primary: '#27272a', secondary: '#52525b', accent: '#ef4444' },
  dread_knight: { size: 2, faction: 'necropolis', upgraded: true, archetype: 'death_knight', primary: '#18181b', secondary: '#991b1b', accent: '#f97316', glow: '#ef4444' },
  bone_dragon: { size: 2, faction: 'necropolis', upgraded: false, archetype: 'bone_dragon', primary: '#e7e5e4', secondary: '#a8a29e', accent: '#4ade80', glow: '#4ade80' },
  ghost_dragon: { size: 2, faction: 'necropolis', upgraded: true, archetype: 'bone_dragon', primary: '#a5f3fc', secondary: '#38bdf8', accent: '#c084fc', glow: '#22d3ee' },

  // Neutral Dragons (canonical 4 + classic HoMM3 dragon aliases)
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
  return (
    CREATURE_VISUALS[creatureId] ?? {
      size: 1,
      faction: 'neutral',
      upgraded: false,
      archetype: 'swordsman',
      primary: '#64748b',
      secondary: '#cbd5e1',
      accent: '#f59e0b',
    }
  );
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

  // Ground shadow
  drawGroundShadow(ctx, 0, 0, spec.size === 2 ? 44 : 26, spec.size === 2 ? 12 : 8, 0.45);

  // Subtle emissive rim aura for upgraded / magical units
  if (spec.glow) {
    const aura = ctx.createRadialGradient(0, -40, 4, 0, -40, spec.size === 2 ? 56 : 42);
    aura.addColorStop(0, `${spec.glow}44`);
    aura.addColorStop(0.65, `${spec.glow}14`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -40, spec.size === 2 ? 56 : 42, 0, Math.PI * 2);
    ctx.fill();
  }

  const ink = '#13111c';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;

  switch (spec.archetype) {
    case 'pikeman': {
      // Boots & legs
      ctx.fillStyle = '#3b2c23';
      ctx.fillRect(-10, -22, 7, 21);
      ctx.fillRect(3, -22, 7, 21);
      // Tabard & armored cuirass
      const bodyGrad = ctx.createLinearGradient(-15, -56, 15, -18);
      bodyGrad.addColorStop(0, shadeHex(spec.primary, 18));
      bodyGrad.addColorStop(1, shadeHex(spec.primary, -22));
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-14, -54);
      ctx.lineTo(14, -54);
      ctx.lineTo(17, -18);
      ctx.lineTo(-17, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Steel breastplate highlight
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-12, -52);
      ctx.lineTo(12, -52);
      ctx.lineTo(9, -32);
      ctx.lineTo(-9, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Helmet with crest
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.arc(0, -64, 11, Math.PI, 0);
      ctx.lineTo(11, -55);
      ctx.lineTo(-11, -55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (spec.upgraded) {
        // Golden halberdier plume
        ctx.fillStyle = spec.accent;
        ctx.beginPath();
        ctx.moveTo(-2, -75);
        ctx.quadraticCurveTo(-16, -86, -12, -67);
        ctx.quadraticCurveTo(-4, -71, 2, -73);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Pike / Halberd polearm
      ctx.strokeStyle = '#5c3a21';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(12, -4);
      ctx.lineTo(24, -84);
      ctx.stroke();
      // Steel blade
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(24, -95);
      ctx.lineTo(29, -78);
      ctx.lineTo(20, -78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (spec.upgraded) {
        // Halberd axe crescent
        ctx.fillStyle = spec.accent;
        ctx.beginPath();
        ctx.moveTo(25, -83);
        ctx.quadraticCurveTo(38, -76, 33, -64);
        ctx.quadraticCurveTo(27, -71, 22, -72);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Heater shield
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.moveTo(-22, -48);
      ctx.lineTo(-4, -48);
      ctx.lineTo(-4, -30);
      ctx.lineTo(-13, -20);
      ctx.lineTo(-22, -30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.accent;
      ctx.fillRect(-14.5, -45, 3, 18);
      ctx.fillRect(-20, -39, 14, 3);
      break;
    }

    case 'archer': {
      // Flowing cloak
      ctx.fillStyle = shadeHex(spec.primary, -20);
      ctx.beginPath();
      ctx.moveTo(-12, -55);
      ctx.lineTo(-26, -12);
      ctx.lineTo(-4, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Tunic & boots
      ctx.fillStyle = '#473322';
      ctx.fillRect(-9, -22, 6, 21);
      ctx.fillRect(3, -22, 6, 21);
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.moveTo(-12, -54);
      ctx.lineTo(12, -54);
      ctx.lineTo(14, -20);
      ctx.lineTo(-14, -20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Hood / feathered cap
      ctx.fillStyle = '#f3d2b3';
      ctx.beginPath();
      ctx.arc(0, -63, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.upgraded ? '#1e3a8a' : '#2563eb';
      ctx.beginPath();
      ctx.moveTo(-12, -65);
      ctx.quadraticCurveTo(0, -82, 12, -65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Feather plume
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.ellipse(-10, -76, 4, 10, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Crossbow (Marksman) or Longbow (Archer)
      if (spec.upgraded) {
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(4, -42);
        ctx.lineTo(30, -48);
        ctx.stroke();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(22, -64);
        ctx.quadraticCurveTo(34, -48, 22, -30);
        ctx.stroke();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(22, -64);
        ctx.lineTo(12, -45);
        ctx.lineTo(22, -30);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(14, -44, 24, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
        ctx.strokeStyle = '#e5e7eb';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(18, -67);
        ctx.lineTo(6, -44);
        ctx.lineTo(18, -21);
        ctx.stroke();
        // Nocked arrow
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(6, -44);
        ctx.lineTo(34, -44);
        ctx.stroke();
      }
      break;
    }

    case 'griffin': {
      // Sweeping feathered wings (back)
      const wingGrad = ctx.createLinearGradient(-44, -88, 12, -35);
      wingGrad.addColorStop(0, spec.secondary);
      wingGrad.addColorStop(1, spec.primary);
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(-4, -46);
      ctx.quadraticCurveTo(-48, -96, -54, -56);
      ctx.quadraticCurveTo(-40, -48, -46, -38);
      ctx.quadraticCurveTo(-24, -36, -6, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Lion body & hindquarters
      const bodyGrad = ctx.createLinearGradient(-34, -42, 26, -12);
      bodyGrad.addColorStop(0, shadeHex(spec.primary, 15));
      bodyGrad.addColorStop(1, shadeHex(spec.primary, -20));
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(-8, -28, 30, 16, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tail
      ctx.strokeStyle = spec.primary;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-36, -28);
      ctx.quadraticCurveTo(-50, -34, -48, -18);
      ctx.stroke();
      // Claws & paws
      ctx.fillStyle = spec.accent;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(10, -20);
      ctx.lineTo(24, -4);
      ctx.lineTo(16, -2);
      ctx.lineTo(6, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-26, -20);
      ctx.lineTo(-32, -2);
      ctx.lineTo(-22, -2);
      ctx.lineTo(-18, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Eagle neck & head
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(6, -34);
      ctx.quadraticCurveTo(18, -62, 32, -62);
      ctx.quadraticCurveTo(36, -46, 22, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Hooked golden beak
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(31, -60);
      ctx.quadraticCurveTo(47, -58, 42, -48);
      ctx.lineTo(31, -52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Royal barding & crest
      if (spec.upgraded) {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(16, -64);
        ctx.lineTo(22, -76);
        ctx.lineTo(28, -64);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Front wing
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-6, -40);
      ctx.quadraticCurveTo(-34, -84, -18, -88);
      ctx.quadraticCurveTo(2, -74, 8, -42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Eye
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(27, -57, 2.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'swordsman': {
      // Heavy knight plate armor
      ctx.fillStyle = shadeHex(spec.primary, -18);
      ctx.fillRect(-12, -22, 9, 21);
      ctx.fillRect(3, -22, 9, 21);
      // Surcoat & breastplate
      const plate = ctx.createLinearGradient(-16, -58, 16, -16);
      plate.addColorStop(0, '#f8fafc');
      plate.addColorStop(0.5, spec.primary);
      plate.addColorStop(1, '#475569');
      ctx.fillStyle = plate;
      ctx.beginPath();
      ctx.moveTo(-16, -56);
      ctx.lineTo(16, -56);
      ctx.lineTo(14, -18);
      ctx.lineTo(-14, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Cross tabard
      ctx.fillStyle = spec.secondary;
      ctx.fillRect(-3, -52, 6, 30);
      ctx.fillRect(-10, -42, 20, 5);
      // Greathelm
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(-10, -75, 20, 20, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-7, -67, 14, 3);
      if (spec.upgraded) {
        // Crusader gold crown & cape
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(-10, -75);
        ctx.lineTo(-7, -84);
        ctx.lineTo(0, -78);
        ctx.lineTo(7, -84);
        ctx.lineTo(10, -75);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Broadsword raised
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(18, -42);
      ctx.lineTo(36, -84);
      ctx.lineTo(40, -82);
      ctx.lineTo(24, -38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.accent;
      ctx.fillRect(13, -44, 15, 4);
      // Kite shield
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-25, -52);
      ctx.lineTo(-4, -52);
      ctx.lineTo(-4, -26);
      ctx.lineTo(-14.5, -12);
      ctx.lineTo(-25, -26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      break;
    }

    case 'monk': {
      // Flowing monastic robe
      const robe = ctx.createLinearGradient(-18, -58, 18, 0);
      robe.addColorStop(0, shadeHex(spec.primary, 15));
      robe.addColorStop(1, shadeHex(spec.primary, -24));
      ctx.fillStyle = robe;
      ctx.beginPath();
      ctx.moveTo(-13, -58);
      ctx.lineTo(13, -58);
      ctx.lineTo(21, -2);
      ctx.lineTo(-21, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Gold stole / sash
      ctx.fillStyle = spec.accent;
      ctx.fillRect(-4, -56, 8, 52);
      ctx.strokeRect(-4, -56, 8, 52);
      // Cowl hood
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.arc(0, -64, 13, Math.PI * 0.9, Math.PI * 0.1);
      ctx.lineTo(14, -54);
      ctx.lineTo(-14, -54);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Face in shadow
      ctx.fillStyle = '#e7c4a5';
      ctx.beginPath();
      ctx.arc(0, -62, 7.5, 0, Math.PI * 2);
      ctx.fill();
      // Radiant holy staff / orb
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(18, -2);
      ctx.lineTo(22, -74);
      ctx.stroke();
      const orb = ctx.createRadialGradient(22, -78, 2, 22, -78, 12);
      orb.addColorStop(0, '#ffffff');
      orb.addColorStop(0.5, spec.upgraded ? '#60a5fa' : '#fde047');
      orb.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(22, -78, 12, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'cavalier': {
      // Warhorse body + barding
      const horseGrad = ctx.createLinearGradient(-34, -46, 30, -10);
      horseGrad.addColorStop(0, spec.upgraded ? '#ffffff' : '#92623a');
      horseGrad.addColorStop(1, spec.upgraded ? '#cbd5e1' : '#57361d');
      ctx.fillStyle = horseGrad;
      ctx.beginPath();
      ctx.ellipse(-6, -28, 30, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Caparison barding cloth
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.moveTo(-34, -30);
      ctx.lineTo(22, -30);
      ctx.lineTo(24, -10);
      ctx.lineTo(-36, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Horse legs
      ctx.strokeStyle = spec.upgraded ? '#94a3b8' : '#3b2412';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-24, -14);
      ctx.lineTo(-28, -1);
      ctx.moveTo(-14, -14);
      ctx.lineTo(-10, -1);
      ctx.moveTo(14, -14);
      ctx.lineTo(22, -1);
      ctx.moveTo(8, -14);
      ctx.lineTo(4, -1);
      ctx.stroke();
      // Horse neck & head
      ctx.fillStyle = horseGrad;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(14, -34);
      ctx.lineTo(28, -60);
      ctx.lineTo(42, -52);
      ctx.lineTo(38, -42);
      ctx.lineTo(24, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Armored rider
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-12, -68);
      ctx.lineTo(10, -68);
      ctx.lineTo(12, -36);
      ctx.lineTo(-14, -36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Plumed helm
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, -76, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.moveTo(-3, -84);
      ctx.quadraticCurveTo(-22, -92, -16, -72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Couched jousting lance
      ctx.fillStyle = spec.upgraded ? '#facc15' : '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(-16, -50);
      ctx.lineTo(54, -62);
      ctx.lineTo(-16, -42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'angel': {
      // Sweeping radiant wings
      const wingGrad = ctx.createLinearGradient(-44, -96, 44, -30);
      wingGrad.addColorStop(0, '#ffffff');
      wingGrad.addColorStop(0.65, spec.upgraded ? '#fef08a' : '#e0f2fe');
      wingGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = wingGrad;
      // Left wing
      ctx.beginPath();
      ctx.moveTo(-4, -56);
      ctx.quadraticCurveTo(-48, -104, -46, -54);
      ctx.quadraticCurveTo(-36, -34, -8, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Right wing
      ctx.beginPath();
      ctx.moveTo(4, -56);
      ctx.quadraticCurveTo(48, -104, 46, -54);
      ctx.quadraticCurveTo(36, -34, 8, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Flowing celestial armor & tunic
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.moveTo(-12, -58);
      ctx.lineTo(12, -58);
      ctx.lineTo(18, -6);
      ctx.lineTo(-18, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Golden breastplate & crimson/azure sash
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-13, -56);
      ctx.lineTo(13, -56);
      ctx.lineTo(8, -34);
      ctx.lineTo(-8, -34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.accent;
      ctx.fillRect(-4, -34, 8, 26);
      // Head & radiant halo
      ctx.fillStyle = '#fde2c4';
      ctx.beginPath();
      ctx.arc(0, -68, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, -82, 12, 3.8, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Flaming celestial greatsword
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(16, -42);
      ctx.lineTo(36, -86);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      break;
    }

    case 'skeleton': {
      // Skeletal legs & pelvis
      ctx.strokeStyle = spec.primary;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-7, -26);
      ctx.lineTo(-9, -3);
      ctx.moveTo(7, -26);
      ctx.lineTo(9, -3);
      ctx.moveTo(0, -28);
      ctx.lineTo(0, -56);
      ctx.stroke();
      // Ribcage
      ctx.strokeStyle = spec.primary;
      ctx.lineWidth = 2.6;
      for (let r = 0; r < 4; r++) {
        ctx.beginPath();
        ctx.moveTo(-10, -50 + r * 5.5);
        ctx.quadraticCurveTo(0, -47 + r * 5.5, 10, -50 + r * 5.5);
        ctx.stroke();
      }
      // Skull
      ctx.fillStyle = spec.primary;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, -65, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Glowing eye sockets
      ctx.fillStyle = spec.upgraded ? '#4ade80' : '#18181b';
      ctx.beginPath();
      ctx.arc(-3.5, -66, 2.4, 0, Math.PI * 2);
      ctx.arc(3.5, -66, 2.4, 0, Math.PI * 2);
      ctx.fill();
      // Rusty scimitar / spear
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(14, -44);
      ctx.quadraticCurveTo(32, -56, 30, -80);
      ctx.lineTo(24, -76);
      ctx.quadraticCurveTo(25, -56, 12, -46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (spec.upgraded) {
        // Spiked round iron shield
        ctx.fillStyle = '#3f3f46';
        ctx.beginPath();
        ctx.arc(-15, -38, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.arc(-15, -38, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'zombie': {
      // Hunched shambling frame
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-16, -50);
      ctx.lineTo(14, -54);
      ctx.lineTo(18, -4);
      ctx.lineTo(-16, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Rotted green arms outstretched
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.roundRect(6, -48, 24, 9, 4);
      ctx.fill();
      ctx.stroke();
      // Head
      ctx.beginPath();
      ctx.arc(4, -60, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Glowing plague eyes
      ctx.fillStyle = spec.upgraded ? '#a3e635' : '#fef08a';
      ctx.beginPath();
      ctx.arc(8, -62, 2.3, 0, Math.PI * 2);
      ctx.arc(1, -61, 2.1, 0, Math.PI * 2);
      ctx.fill();
      // Rusty cleaver for Zombie
      if (spec.upgraded) {
        ctx.fillStyle = '#71717a';
        ctx.fillRect(24, -66, 8, 22);
        ctx.strokeRect(24, -66, 8, 22);
      }
      break;
    }

    case 'wight': {
      // Hovering spectral tatters
      const cloak = ctx.createLinearGradient(0, -78, 0, -4);
      cloak.addColorStop(0, spec.primary);
      cloak.addColorStop(0.7, spec.secondary);
      cloak.addColorStop(1, 'rgba(15, 23, 42, 0.08)');
      ctx.fillStyle = cloak;
      ctx.beginPath();
      ctx.moveTo(0, -80);
      ctx.quadraticCurveTo(22, -62, 22, -16);
      ctx.lineTo(12, -24);
      ctx.lineTo(4, -10);
      ctx.lineTo(-5, -22);
      ctx.lineTo(-14, -8);
      ctx.lineTo(-22, -18);
      ctx.quadraticCurveTo(-22, -62, 0, -80);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Hood abyss & twin glowing spectral eyes
      ctx.fillStyle = '#070910';
      ctx.beginPath();
      ctx.ellipse(0, -64, 9, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.arc(-3.5, -64, 2.4, 0, Math.PI * 2);
      ctx.arc(3.5, -64, 2.4, 0, Math.PI * 2);
      ctx.fill();
      // Spectral claws
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(14, -46);
      ctx.lineTo(28, -50);
      ctx.moveTo(14, -42);
      ctx.lineTo(27, -42);
      ctx.stroke();
      break;
    }

    case 'vampire': {
      // High-collared billowing crimson-lined cape
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-22, -68);
      ctx.lineTo(0, -54);
      ctx.lineTo(22, -68);
      ctx.lineTo(28, -8);
      ctx.lineTo(-28, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Dark aristocratic armor / doublet
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.moveTo(-13, -58);
      ctx.lineTo(13, -58);
      ctx.lineTo(14, -6);
      ctx.lineTo(-14, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Pale head & widow's peak
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(0, -68, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, -71, 9.5, Math.PI, 0);
      ctx.lineTo(0, -68);
      ctx.closePath();
      ctx.fill();
      // Crimson glowing eyes
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(-3.5, -67, 1.8, 0, Math.PI * 2);
      ctx.arc(3.5, -67, 1.8, 0, Math.PI * 2);
      ctx.fill();
      // Runed crimson sword for Vampire Lord
      if (spec.upgraded) {
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(16, -42);
        ctx.lineTo(36, -78);
        ctx.lineTo(32, -40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'lich': {
      // Necromantic royal robes
      const robe = ctx.createLinearGradient(0, -64, 0, -2);
      robe.addColorStop(0, spec.primary);
      robe.addColorStop(1, '#181026');
      ctx.fillStyle = robe;
      ctx.beginPath();
      ctx.moveTo(-16, -58);
      ctx.lineTo(16, -58);
      ctx.lineTo(24, -4);
      ctx.lineTo(-24, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Golden/bone chest trim
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -56);
      ctx.lineTo(0, -8);
      ctx.stroke();
      // Crowned skull
      ctx.fillStyle = spec.secondary;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.arc(0, -66, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.moveTo(-10, -73);
      ctx.lineTo(-7, -85);
      ctx.lineTo(0, -78);
      ctx.lineTo(7, -85);
      ctx.lineTo(10, -73);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing death-cloud staff
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(20, -4);
      ctx.lineTo(24, -74);
      ctx.stroke();
      const cloud = ctx.createRadialGradient(24, -78, 2, 24, -78, 15);
      cloud.addColorStop(0, '#ffffff');
      cloud.addColorStop(0.4, spec.accent);
      cloud.addColorStop(1, 'rgba(34, 197, 94, 0)');
      ctx.fillStyle = cloud;
      ctx.beginPath();
      ctx.arc(24, -78, 15, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'death_knight': {
      // Shadow warhorse
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.ellipse(-6, -28, 30, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.secondary;
      ctx.beginPath();
      ctx.moveTo(-34, -30);
      ctx.lineTo(22, -30);
      ctx.lineTo(24, -10);
      ctx.lineTo(-34, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Steed head with glowing eye
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.moveTo(14, -34);
      ctx.lineTo(28, -60);
      ctx.lineTo(42, -52);
      ctx.lineTo(36, -42);
      ctx.lineTo(24, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.arc(32, -52, 2.4, 0, Math.PI * 2);
      ctx.fill();
      // Steed legs
      ctx.strokeStyle = '#27272a';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-22, -14);
      ctx.lineTo(-26, -1);
      ctx.moveTo(14, -14);
      ctx.lineTo(22, -1);
      ctx.stroke();
      // Horned Dread Knight rider
      ctx.fillStyle = '#27272a';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, -68);
      ctx.lineTo(12, -68);
      ctx.lineTo(14, -34);
      ctx.lineTo(-16, -34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Horned helm
      ctx.beginPath();
      ctx.arc(0, -76, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-7, -80);
      ctx.quadraticCurveTo(-18, -94, -12, -98);
      ctx.moveTo(7, -80);
      ctx.quadraticCurveTo(18, -94, 12, -98);
      ctx.stroke();
      // Cursed runeblade
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(14, -52);
      ctx.lineTo(48, -82);
      ctx.stroke();
      break;
    }

    case 'bone_dragon':
    case 'dragon': {
      const isSkeletal = spec.archetype === 'bone_dragon';
      const isGhost = spec.upgraded && isSkeletal;
      if (isGhost) ctx.globalAlpha = 0.88;

      // Sweeping dragon wings
      const wGrad = ctx.createLinearGradient(-46, -98, 22, -32);
      wGrad.addColorStop(0, spec.secondary);
      wGrad.addColorStop(1, spec.primary);
      ctx.fillStyle = isSkeletal ? 'rgba(148, 163, 184, 0.32)' : wGrad;
      ctx.beginPath();
      ctx.moveTo(-6, -42);
      ctx.lineTo(-46, -96);
      ctx.lineTo(-56, -54);
      ctx.quadraticCurveTo(-36, -58, -32, -36);
      ctx.quadraticCurveTo(-18, -42, -6, -30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Wing bone struts
      ctx.strokeStyle = isSkeletal ? spec.primary : shadeHex(spec.primary, -30);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-6, -42);
      ctx.lineTo(-46, -96);
      ctx.moveTo(-22, -64);
      ctx.lineTo(-54, -54);
      ctx.moveTo(-22, -64);
      ctx.lineTo(-32, -36);
      ctx.stroke();

      // Serpentine tail
      ctx.strokeStyle = spec.primary;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(-24, -22);
      ctx.quadraticCurveTo(-56, -12, -52, -36);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;

      // Armored torso
      const bGrad = ctx.createLinearGradient(-28, -46, 26, -10);
      bGrad.addColorStop(0, spec.secondary);
      bGrad.addColorStop(0.5, spec.primary);
      bGrad.addColorStop(1, shadeHex(spec.primary, -28));
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.ellipse(-6, -26, 28, 15, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isSkeletal) {
        // Exposed ribs
        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = 2;
        for (let i = -18; i <= 8; i += 6) {
          ctx.beginPath();
          ctx.moveTo(i, -34);
          ctx.lineTo(i - 2, -16);
          ctx.stroke();
        }
      }

      // Claws
      ctx.fillStyle = spec.primary;
      ctx.beginPath();
      ctx.moveTo(-20, -14);
      ctx.lineTo(-26, -2);
      ctx.lineTo(-14, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(10, -14);
      ctx.lineTo(18, -2);
      ctx.lineTo(6, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Long serpentine neck & fierce horned dragon head
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.moveTo(10, -34);
      ctx.quadraticCurveTo(22, -66, 36, -68);
      ctx.lineTo(54, -58);
      ctx.lineTo(44, -50);
      ctx.lineTo(32, -52);
      ctx.quadraticCurveTo(22, -32, 16, -22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Horns
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(32, -68);
      ctx.lineTo(20, -86);
      ctx.moveTo(36, -66);
      ctx.lineTo(28, -82);
      ctx.stroke();

      // Glowing eye & breath spark
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.arc(39, -62, 2.8, 0, Math.PI * 2);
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
  const w = spec.size === 2 ? 156 : 112;
  const h = 118;
  const { canvas, ctx } = createHiDpiCanvas(w, h, 2);
  ctx.save();
  if (facing === 'left') {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  drawCreatureIllustration(ctx, spec, w / 2, h - 12, 1);
  ctx.restore();
  return canvas;
}

// -----------------------------------------------------------------------------
// Hero Adventure Map Sprites (Mounted Warhorse & Boat Variants)
// -----------------------------------------------------------------------------

function renderHeroMapCanvas(
  faction: FactionId,
  color: PlayerColor,
  inBoat: boolean,
  facing: 'right' | 'left',
  animFrame = 0,
): HTMLCanvasElement {
  const S = 78;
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
    // Water foam wake ring
    ctx.strokeStyle = 'rgba(224, 246, 255, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(39, 60, 29, 9, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Wooden or spectral ship hull
    const hullGrad = ctx.createLinearGradient(12, 44, 66, 64);
    hullGrad.addColorStop(0, isNecro ? '#4c3b5c' : '#9c6236');
    hullGrad.addColorStop(1, isNecro ? '#1e1629' : '#4a2b14');
    ctx.fillStyle = hullGrad;
    ctx.strokeStyle = '#140f17';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(12, 48);
    ctx.lineTo(66, 48);
    ctx.quadraticCurveTo(58, 63, 39, 63);
    ctx.quadraticCurveTo(20, 63, 12, 48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Mast & billowing player-colored sail
    ctx.strokeStyle = '#4a2e19';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(39, 48);
    ctx.lineTo(39, 12);
    ctx.stroke();

    const sailGrad = ctx.createLinearGradient(22, 16, 58, 44);
    sailGrad.addColorStop(0, '#f8fafc');
    sailGrad.addColorStop(0.55, pc.light);
    sailGrad.addColorStop(1, pc.primary);
    ctx.fillStyle = sailGrad;
    ctx.beginPath();
    ctx.moveTo(22, 18);
    ctx.quadraticCurveTo(44, 15, 58, 22);
    ctx.quadraticCurveTo(64, 34, 54, 44);
    ctx.quadraticCurveTo(38, 40, 22, 44);
    ctx.quadraticCurveTo(30, 31, 22, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Pennant at masthead
    drawWavingPennant(ctx, 39, 18, color, 0.72, phase);
  } else {
    // Mounted Hero on Armored / Skeletal Steed
    drawGroundShadow(ctx, 39, 66, 26, 8, 0.48);

    const bob = Math.sin(phase) * 1.4;
    ctx.translate(0, bob);

    // Steed body
    const steedGrad = ctx.createLinearGradient(18, 36, 58, 60);
    steedGrad.addColorStop(0, isNecro ? '#3f3f46' : '#e2e8f0');
    steedGrad.addColorStop(1, isNecro ? '#18181b' : '#94a3b8');
    ctx.fillStyle = steedGrad;
    ctx.strokeStyle = '#14111c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(37, 48, 19, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Caparison barding in player color
    ctx.fillStyle = pc.primary;
    ctx.beginPath();
    ctx.moveTo(19, 46);
    ctx.lineTo(54, 46);
    ctx.lineTo(52, 58);
    ctx.lineTo(20, 58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Gold/silver trim on barding
    ctx.strokeStyle = isNecro ? '#4ade80' : '#facc15';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(21, 55);
    ctx.lineTo(51, 55);
    ctx.stroke();

    // Steed legs
    ctx.strokeStyle = isNecro ? '#d6d3d1' : '#334155';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(25, 57);
    ctx.lineTo(22, 66);
    ctx.moveTo(33, 57);
    ctx.lineTo(35, 66);
    ctx.moveTo(46, 57);
    ctx.lineTo(52, 66);
    ctx.stroke();

    // Steed head & neck
    ctx.fillStyle = steedGrad;
    ctx.strokeStyle = '#14111c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(48, 44);
    ctx.lineTo(58, 28);
    ctx.lineTo(68, 34);
    ctx.lineTo(63, 41);
    ctx.lineTo(54, 48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hero cloak flowing behind
    ctx.fillStyle = pc.dark;
    ctx.beginPath();
    ctx.moveTo(33, 28);
    ctx.quadraticCurveTo(14, 34, 10, 48);
    ctx.lineTo(26, 48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hero torso armor
    ctx.fillStyle = isNecro ? '#3b0764' : '#e2e8f0';
    ctx.beginPath();
    ctx.roundRect(29, 27, 15, 20, 4);
    ctx.fill();
    ctx.stroke();

    // Hero helmet / cowl
    ctx.fillStyle = isNecro ? '#18181b' : '#f8fafc';
    ctx.beginPath();
    ctx.arc(37, 22, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isNecro ? '#4ade80' : '#facc15';
    ctx.beginPath();
    ctx.arc(40, 22, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Raised faction player banner
    drawWavingPennant(ctx, 24, 38, color, 0.95, phase);
  }

  ctx.restore();
  return canvas;
}

// -----------------------------------------------------------------------------
// Adventure Map Objects (Towns, Mines, Dwellings, Treasures, Portals, etc.)
// -----------------------------------------------------------------------------

function renderMapObjectCanvas(
  type: MapObjectType,
  data: AdventureObject['data'] = {},
  faction: FactionId = 'castle',
  ownerColor?: PlayerColor,
): HTMLCanvasElement {
  const isTown = type === 'town';
  const W = isTown ? 148 : 84;
  const H = isTown ? 116 : 84;
  const { canvas, ctx } = createHiDpiCanvas(W, H, 2);
  const ink = '#14111c';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.8;

  if (type === 'town') {
    const isNecro = faction === 'necropolis';
    drawGroundShadow(ctx, W / 2, H - 14, 62, 18, 0.5);

    // Outer defensive curtain wall
    const wallGrad = ctx.createLinearGradient(20, 46, 128, 96);
    wallGrad.addColorStop(0, isNecro ? '#524b63' : '#e5e0d5');
    wallGrad.addColorStop(1, isNecro ? '#241f30' : '#9c9282');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(22, 58, 104, 38);
    ctx.strokeRect(22, 58, 104, 38);

    // Battlements
    for (let bx = 22; bx <= 116; bx += 14) {
      ctx.fillRect(bx, 52, 8, 7);
      ctx.strokeRect(bx, 52, 8, 7);
    }

    // Flanking towers & spires
    const towerXs = [24, 52, 96, 124];
    for (let i = 0; i < towerXs.length; i++) {
      const tx = towerXs[i];
      const tall = i === 1 || i === 2;
      const th = tall ? 52 : 40;
      const ty = 94 - th;
      ctx.fillStyle = wallGrad;
      ctx.fillRect(tx - 10, ty, 20, th);
      ctx.strokeRect(tx - 10, ty, 20, th);

      // Spire roof
      ctx.fillStyle = isNecro ? '#3b0764' : '#2563eb';
      ctx.beginPath();
      ctx.moveTo(tx - 12, ty);
      ctx.lineTo(tx, ty - (tall ? 26 : 18));
      ctx.lineTo(tx + 12, ty);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing windows
      ctx.fillStyle = isNecro ? '#4ade80' : '#fef08a';
      ctx.fillRect(tx - 2.5, ty + 10, 5, 8);
    }

    // Central Grand Citadel / Cathedral Keep
    ctx.fillStyle = isNecro ? '#322b42' : '#f3efe6';
    ctx.fillRect(58, 30, 32, 66);
    ctx.strokeRect(58, 30, 32, 66);
    ctx.fillStyle = isNecro ? '#581c87' : '#d97706';
    ctx.beginPath();
    ctx.moveTo(54, 30);
    ctx.lineTo(74, 6);
    ctx.lineTo(94, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Central arched gatehouse
    ctx.fillStyle = '#181420';
    ctx.beginPath();
    ctx.arc(74, 80, 11, Math.PI, 0);
    ctx.lineTo(85, 96);
    ctx.lineTo(63, 96);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Necropolis spectral mist or Castle golden aura
    const glow = ctx.createRadialGradient(74, 48, 4, 74, 48, 52);
    glow.addColorStop(0, isNecro ? 'rgba(74, 222, 128, 0.22)' : 'rgba(253, 224, 71, 0.2)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(74, 48, 52, 0, Math.PI * 2);
    ctx.fill();

    if (ownerColor) {
      drawWavingPennant(ctx, 74, 28, ownerColor, 1.05, 0);
    }
    return canvas;
  }

  // Standard 84x84 adventure object
  drawGroundShadow(ctx, 42, 68, 28, 9, 0.42);

  switch (type) {
    case 'mine': {
      const res: ResourceType = data.resourceType ?? 'gold';
      const meta = RESOURCE_META[res];
      if (res === 'wood') {
        // Sawmill building + log stack
        ctx.fillStyle = '#854d0e';
        ctx.fillRect(16, 36, 48, 28);
        ctx.strokeRect(16, 36, 48, 28);
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.moveTo(12, 38);
        ctx.lineTo(40, 18);
        ctx.lineTo(68, 38);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Stacked logs
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = '#d97706';
          ctx.beginPath();
          ctx.arc(52 + i * 7, 62, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (res === 'mercury') {
        // Alchemist's Lab dome & bubbling vat
        ctx.fillStyle = '#64748b';
        ctx.fillRect(20, 36, 44, 28);
        ctx.strokeRect(20, 36, 44, 28);
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(42, 36, 22, Math.PI, 0);
        ctx.fill();
        ctx.stroke();
        // Silver quicksilver pool
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.ellipse(42, 56, 12, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Rocky mine shaft entrance with glowing veins of Gold/Ore/Sulfur/Crystal/Gems
        ctx.fillStyle = '#57534e';
        ctx.beginPath();
        ctx.moveTo(12, 66);
        ctx.lineTo(22, 24);
        ctx.lineTo(44, 16);
        ctx.lineTo(64, 26);
        ctx.lineTo(72, 66);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Timber mine arch
        ctx.fillStyle = '#18141a';
        ctx.beginPath();
        ctx.arc(42, 50, 13, Math.PI, 0);
        ctx.lineTo(55, 66);
        ctx.lineTo(29, 66);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        // Sparkling ore/gem chunks
        ctx.fillStyle = meta.color;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.2;
        const pts = [
          [24, 42],
          [58, 38],
          [32, 30],
          [54, 54],
        ];
        for (const [px, py] of pts) {
          ctx.beginPath();
          ctx.moveTo(px, py - 5);
          ctx.lineTo(px + 5, py);
          ctx.lineTo(px, py + 5);
          ctx.lineTo(px - 5, py);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      if (ownerColor) {
        drawWavingPennant(ctx, 62, 42, ownerColor, 0.85, 0);
      }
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
      ctx.fillStyle = isNecroDwelling ? '#3b334a' : '#d6cfc2';
      ctx.fillRect(18, 34, 48, 32);
      ctx.strokeRect(18, 34, 48, 32);
      ctx.fillStyle = isNecroDwelling ? '#581c87' : '#1d4ed8';
      ctx.beginPath();
      ctx.moveTo(14, 34);
      ctx.lineTo(42, 14);
      ctx.lineTo(70, 34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isNecroDwelling ? '#4ade80' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(42, 50, 8, Math.PI, 0);
      ctx.lineTo(50, 66);
      ctx.lineTo(34, 66);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (ownerColor) {
        drawWavingPennant(ctx, 64, 42, ownerColor, 0.85, 0);
      }
      break;
    }

    case 'treasure_chest':
    case 'sea_chest': {
      const chestGrad = ctx.createLinearGradient(22, 34, 62, 64);
      chestGrad.addColorStop(0, '#b45309');
      chestGrad.addColorStop(1, '#5c2808');
      ctx.fillStyle = chestGrad;
      drawRoundedRectPath(ctx, 20, 36, 44, 28, 6);
      ctx.fill();
      ctx.stroke();
      // Gold bands & lock clasp
      ctx.fillStyle = '#facc15';
      ctx.fillRect(28, 36, 5, 28);
      ctx.fillRect(51, 36, 5, 28);
      ctx.fillRect(20, 46, 44, 4);
      ctx.fillRect(38, 43, 8, 10);
      ctx.strokeRect(38, 43, 8, 10);
      // Warm treasure glint
      const glint = ctx.createRadialGradient(42, 36, 2, 42, 36, 18);
      glint.addColorStop(0, 'rgba(254, 240, 138, 0.8)');
      glint.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = glint;
      ctx.beginPath();
      ctx.arc(42, 36, 18, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'resource_pile': {
      const res: ResourceType = data.resourceType ?? 'gold';
      drawResourceIconShape(ctx, res, 42, 46, 1.35);
      break;
    }

    case 'artifact': {
      // Glowing floating magical relic on stone pedestal
      const glow = ctx.createRadialGradient(42, 38, 3, 42, 38, 28);
      glow.addColorStop(0, 'rgba(168, 85, 247, 0.72)');
      glow.addColorStop(0.6, 'rgba(56, 189, 248, 0.35)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(42, 38, 28, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(42, 18);
      ctx.lineTo(54, 38);
      ctx.lineTo(42, 58);
      ctx.lineTo(30, 38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(42, 38, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'obelisk': {
      // Tall ancient carved monolith with glowing runes
      const grad = ctx.createLinearGradient(32, 12, 52, 68);
      grad.addColorStop(0, '#94a3b8');
      grad.addColorStop(1, '#334155');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(31, 66);
      ctx.lineTo(35, 20);
      ctx.lineTo(42, 10);
      ctx.lineTo(49, 20);
      ctx.lineTo(53, 66);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing turquoise runes
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(42, 24);
      ctx.lineTo(42, 54);
      ctx.moveTo(37, 32);
      ctx.lineTo(47, 32);
      ctx.moveTo(37, 44);
      ctx.lineTo(47, 44);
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
      // Stone portal arch
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(42, 42, 22, 0, Math.PI * 2);
      ctx.stroke();
      // Swirling vortex energy
      const vGrad = ctx.createRadialGradient(42, 42, 2, 42, 42, 20);
      vGrad.addColorStop(0, '#ffffff');
      vGrad.addColorStop(0.5, portalColor);
      vGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = vGrad;
      ctx.beginPath();
      ctx.arc(42, 42, 18, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'subterranean_gate': {
      // Cavernous stone stairway portal descending underground
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(12, 66);
      ctx.lineTo(22, 22);
      ctx.lineTo(62, 22);
      ctx.lineTo(72, 66);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(42, 48, 17, Math.PI, 0);
      ctx.lineTo(59, 66);
      ctx.lineTo(25, 66);
      ctx.closePath();
      ctx.fill();
      // Descending illuminated steps
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = `rgba(148, 163, 184, ${0.65 - i * 0.14})`;
        ctx.fillRect(30 + i * 2, 52 + i * 4, 24 - i * 4, 3);
      }
      break;
    }

    case 'shipyard': {
      // Wooden dock pier + half-built ship crane
      ctx.fillStyle = '#78350f';
      ctx.fillRect(14, 48, 56, 12);
      ctx.strokeRect(14, 48, 56, 12);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(20, 26, 26, 22);
      ctx.strokeRect(20, 26, 26, 22);
      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath();
      ctx.moveTo(16, 26);
      ctx.lineTo(33, 14);
      ctx.lineTo(50, 26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (ownerColor) drawWavingPennant(ctx, 56, 48, ownerColor, 0.85, 0);
      break;
    }

    case 'whirlpool': {
      for (let r = 24; r >= 6; r -= 6) {
        ctx.strokeStyle = r % 12 === 0 ? '#bae6fd' : '#38bdf8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(42, 44, r, 0, Math.PI * 1.55);
        ctx.stroke();
      }
      break;
    }

    case 'windmill': {
      ctx.fillStyle = '#d6cfc2';
      ctx.beginPath();
      ctx.moveTo(30, 66);
      ctx.lineTo(35, 24);
      ctx.lineTo(49, 24);
      ctx.lineTo(54, 66);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Rotating sail blades
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(20, 16);
      ctx.lineTo(64, 46);
      ctx.moveTo(64, 16);
      ctx.lineTo(20, 46);
      ctx.stroke();
      ctx.fillStyle = 'rgba(254, 249, 195, 0.85)';
      ctx.fillRect(18, 16, 10, 12);
      ctx.fillRect(56, 36, 10, 12);
      break;
    }

    case 'water_wheel': {
      ctx.fillStyle = '#92400e';
      ctx.fillRect(16, 34, 34, 30);
      ctx.strokeRect(16, 34, 34, 30);
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(54, 50, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(40, 50);
      ctx.lineTo(68, 50);
      ctx.moveTo(54, 36);
      ctx.lineTo(54, 64);
      ctx.stroke();
      break;
    }

    case 'shrine_1':
    case 'shrine_2':
    case 'shrine_3': {
      const shrineColor =
        type === 'shrine_1' ? '#38bdf8' : type === 'shrine_2' ? '#a855f7' : '#facc15';
      // Marble temple pillars
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(20, 58, 44, 8);
      ctx.fillRect(24, 30, 6, 28);
      ctx.fillRect(54, 30, 6, 28);
      ctx.beginPath();
      ctx.moveTo(16, 30);
      ctx.lineTo(42, 16);
      ctx.lineTo(68, 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Floating spell crystal
      ctx.fillStyle = shrineColor;
      ctx.beginPath();
      ctx.moveTo(42, 30);
      ctx.lineTo(49, 43);
      ctx.lineTo(42, 54);
      ctx.lineTo(35, 43);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'dragon_utopia':
    case 'creature_bank': {
      // Grand golden domed vault with dragon wings motif
      const dome = ctx.createLinearGradient(16, 16, 68, 66);
      dome.addColorStop(0, '#fde047');
      dome.addColorStop(0.5, '#d97706');
      dome.addColorStop(1, '#78350f');
      ctx.fillStyle = dome;
      ctx.beginPath();
      ctx.arc(42, 46, 26, Math.PI, 0);
      ctx.lineTo(68, 66);
      ctx.lineTo(16, 66);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Vault door
      ctx.fillStyle = '#1e1b2e';
      ctx.beginPath();
      ctx.arc(42, 54, 10, Math.PI, 0);
      ctx.lineTo(52, 66);
      ctx.lineTo(32, 66);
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
        ctx.moveTo(16, 66);
        ctx.lineTo(42, 16);
        ctx.lineTo(68, 66);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.moveTo(34, 66);
        ctx.lineTo(42, 44);
        ctx.lineTo(50, 66);
        ctx.closePath();
        ctx.fill();
      } else {
        // Ornate colored barrier gate
        ctx.fillStyle = '#475569';
        ctx.fillRect(14, 24, 12, 42);
        ctx.fillRect(58, 24, 12, 42);
        ctx.strokeRect(14, 24, 12, 42);
        ctx.strokeRect(58, 24, 12, 42);
        ctx.fillStyle = hex;
        ctx.fillRect(26, 30, 32, 26);
        ctx.strokeRect(26, 30, 32, 26);
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(42, 43, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'boat': {
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.moveTo(16, 48);
      ctx.lineTo(68, 48);
      ctx.quadraticCurveTo(58, 62, 42, 62);
      ctx.quadraticCurveTo(24, 62, 16, 48);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(42, 18);
      ctx.lineTo(58, 42);
      ctx.lineTo(42, 44);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'neutral_stack': {
      const spec = getCreatureVisualSpec(data.creatureId ?? 'pikeman');
      drawCreatureIllustration(ctx, spec, 42, 70, spec.size === 2 ? 0.62 : 0.72);
      break;
    }

    default: {
      // Rich stylized fantasy landmark (Witch Hut, Learning Stone, Garrison, Tavern, Stables, Arena, etc.)
      const accentMap: Partial<Record<MapObjectType, string>> = {
        witch_hut: '#9333ea',
        learning_stone: '#38bdf8',
        garrison: '#64748b',
        tavern: '#d97706',
        trading_post: '#eab308',
        campfire: '#f97316',
        magic_well: '#60a5fa',
        stables: '#b45309',
        temple: '#f8fafc',
        fountain_of_youth: '#22d3ee',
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
        ctx.fillRect(26, 56, 32, 7);
        const flame = ctx.createRadialGradient(42, 48, 2, 42, 48, 18);
        flame.addColorStop(0, '#fef08a');
        flame.addColorStop(0.5, '#f97316');
        flame.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.arc(42, 46, 18, 0, Math.PI * 2);
        ctx.fill();
      } else if (type === 'grail_dig_site') {
        ctx.fillStyle = '#3b2416';
        ctx.beginPath();
        ctx.ellipse(42, 54, 22, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        // Ornate pavilion / monument
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(22, 36, 40, 28);
        ctx.strokeRect(22, 36, 40, 28);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(16, 36);
        ctx.lineTo(42, 16);
        ctx.lineTo(68, 36);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#18181b';
        ctx.fillRect(36, 48, 12, 16);
        if (ownerColor) drawWavingPennant(ctx, 60, 42, ownerColor, 0.8, 0);
      }
      break;
    }
  }

  return canvas;
}

// -----------------------------------------------------------------------------
// Resource, Spell, Artifact, Building, Hero & Skill Portrait / Icon Helpers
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
  ctx.strokeStyle = '#17121c';
  ctx.lineWidth = 1.6;

  switch (resource) {
    case 'gold': {
      // Stack of gleaming stamped gold coins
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
      // Crossed lumber logs with woodgrain ends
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
      // Faceted iron ore chunk with metallic sheen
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
      // Alchemical glass flask with shimmering liquid silver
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
      // Bright volcanic sulfur brimstone mound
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
      // Twin ruby crystal spires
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
      // Faceted sapphire / emerald / diamond trio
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
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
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
    'chain_lightning', 'counterstrike', 'dimension_door', 'fly',
  ];
  const earth: string[] = [
    'shield', 'slow', 'stone_skin', 'view_earth', 'death_ripple',
    'quicksand', 'animate_dead', 'anti_magic', 'earthquake', 'force_field',
    'meteor_shower', 'resurrection', 'sorrow', 'town_portal', 'implosion',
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

  // Atmospheric painterly portrait backdrop
  const bg = ctx.createRadialGradient(48, 34, 8, 48, 48, 66);
  bg.addColorStop(0, shadeHex(c0, 22));
  bg.addColorStop(0.65, c0);
  bg.addColorStop(1, '#090910');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Subtle rim halo
  const rim = ctx.createRadialGradient(48, 40, 12, 48, 40, 42);
  rim.addColorStop(0, `${c1}40`);
  rim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, S, S);

  // Armored shoulders / cloak
  const armorGrad = ctx.createLinearGradient(16, 56, 80, 96);
  armorGrad.addColorStop(0, inferredNecro ? '#3f3f46' : '#cbd5e1');
  armorGrad.addColorStop(0.5, c2);
  armorGrad.addColorStop(1, '#18181b');
  ctx.fillStyle = armorGrad;
  ctx.strokeStyle = '#120e18';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, 96);
  ctx.quadraticCurveTo(16, 62, 48, 60);
  ctx.quadraticCurveTo(80, 62, 88, 96);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Pauldron trim
  ctx.strokeStyle = c1;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(22, 72);
  ctx.quadraticCurveTo(48, 80, 74, 72);
  ctx.stroke();

  // Neck & head
  const isSkeletalHero = lower.includes('sandro') || lower.includes('clavius') || lower.includes('straker');
  const skinColor = isSkeletalHero
    ? '#e7e5e4'
    : inferredNecro
      ? '#cbd5e1'
      : rng() > 0.5
        ? '#f0c4a0'
        : '#d9a47e';

  ctx.fillStyle = skinColor;
  ctx.strokeStyle = '#120e18';
  ctx.lineWidth = 1.8;
  ctx.fillRect(41, 52, 14, 14);
  ctx.beginPath();
  ctx.ellipse(48, 41, 16, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair / Helm / Hood based on hero archetype
  const hairPalette = inferredNecro
    ? ['#18181b', '#e2e8f0', '#581c87']
    : ['#451a03', '#b45309', '#f59e0b', '#1c1917'];
  const hairColor = hairPalette[h % hairPalette.length];

  if (inferredNecro && (h % 2 === 0 || isSkeletalHero)) {
    // Gothic hood / horned crown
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
    // Regal hair / circlet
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

    // Circlet / helm band
    ctx.fillStyle = c1;
    ctx.fillRect(32, 26, 32, 4.5);
    ctx.strokeRect(32, 26, 32, 4.5);
  }

  // Expressive eyes
  ctx.fillStyle = isSkeletalHero ? '#4ade80' : inferredNecro ? '#ef4444' : '#1e293b';
  ctx.beginPath();
  ctx.arc(42, 41, 2.3, 0, Math.PI * 2);
  ctx.arc(54, 41, 2.3, 0, Math.PI * 2);
  ctx.fill();
  // Eye catchlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(42.8, 40.3, 0.8, 0, Math.PI * 2);
  ctx.arc(54.8, 40.3, 0.8, 0, Math.PI * 2);
  ctx.fill();

  // Brow & mouth / jaw
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(38, 36);
  ctx.lineTo(45, 37.5);
  ctx.moveTo(58, 36);
  ctx.lineTo(51, 37.5);
  ctx.moveTo(43, 51);
  ctx.quadraticCurveTo(48, 53, 53, 51);
  ctx.stroke();

  // Ornate golden/gothic portrait frame
  ctx.strokeStyle = c1;
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, S - 3, S - 3);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.lineWidth = 1;
  ctx.strokeRect(4, 4, S - 8, S - 8);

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
  } else {
    bg.addColorStop(0, '#5c3b1e');
    bg.addColorStop(1, '#140c08');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  drawCreatureIllustration(ctx, spec, 48, 86, spec.size === 2 ? 0.64 : 0.78);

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

  // Draw distinct silhouette per slotType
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
    // Tome / Orb / Relic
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

  // Arcane rune ring
  ctx.strokeStyle = `${meta.color}aa`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(32, 32, 21, 0, Math.PI * 2);
  ctx.stroke();

  // School & spell glyph
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = meta.color;
  ctx.lineWidth = 2.4;

  if (sc === 'fire') {
    // Stylized flame / starburst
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
    // Jagged lightning / gale glyph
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
    // Hex crystal / mountain rune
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
    // Water droplet / wave star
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
  bg.addColorStop(0, isNecro ? '#28163b' : '#25426b');
  bg.addColorStop(1, '#100d17');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = '#120f1a';
  ctx.lineWidth = 1.6;

  const wallColor = isNecro ? '#524b63' : '#e2ddd2';
  const roofColor = isNecro ? '#6b21a8' : '#2563eb';
  const accentColor = isNecro ? '#4ade80' : '#facc15';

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
    // Glowing arcane orb proportional to guild tier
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
    // Classic fantasy hall / dwelling silhouette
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

  // Emblem sigil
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
// Horseshoes, Soft Glow, Fog of War Mask Helpers
// -----------------------------------------------------------------------------

function renderHorseshoeCanvas(kind: 'green' | 'red' | 'target_green' | 'target_red'): HTMLCanvasElement {
  const S = 44;
  const { canvas, ctx } = createHiDpiCanvas(S, S, 2);
  const isGreen = kind === 'green' || kind === 'target_green';
  const isTarget = kind === 'target_green' || kind === 'target_red';
  const main = isGreen ? '#4ade80' : '#f87171';
  const bright = isGreen ? '#dcfce7' : '#fee2e2';

  // Glow halo
  const glow = ctx.createRadialGradient(22, 22, 2, 22, 22, 20);
  glow.addColorStop(0, `${main}aa`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(22, 22, 20, 0, Math.PI * 2);
  ctx.fill();

  if (isTarget) {
    // Classic HoMM III glowing X destination marker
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
    // Classic HoMM III U-shaped horseshoe marker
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
    ctx.fillStyle = 'rgba(8, 12, 22, 0.48)';
    ctx.fillRect(0, 0, S, S);
    return canvas;
  }

  // Deep painterly cloud/mist shroud
  ctx.fillStyle = '#070912';
  ctx.fillRect(0, 0, S, S);

  const rng = makeRng(hashString(`fog_${edgeMask}`));
  for (let i = 0; i < 4; i++) {
    const cx = 10 + rng() * 44;
    const cy = 10 + rng() * 44;
    const r = 16 + rng() * 14;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, 'rgba(26, 33, 56, 0.55)');
    g.addColorStop(1, 'rgba(7, 9, 18, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft cloudy fringe along borders adjacent to explored/visible tiles
  // edgeMask bits: 1=N, 2=E, 4=S, 8=W
  ctx.fillStyle = 'rgba(34, 44, 72, 0.45)';
  if (edgeMask & 1) {
    for (let x = 8; x < S; x += 16) {
      ctx.beginPath();
      ctx.arc(x, 4, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (edgeMask & 4) {
    for (let x = 8; x < S; x += 16) {
      ctx.beginPath();
      ctx.arc(x, S - 4, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (edgeMask & 8) {
    for (let y = 8; y < S; y += 16) {
      ctx.beginPath();
      ctx.arc(4, y, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (edgeMask & 2) {
    for (let y = 8; y < S; y += 16) {
      ctx.beginPath();
      ctx.arc(S - 4, y, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return canvas;
}

// -----------------------------------------------------------------------------
// SpriteFactory Class & Cached Data-URL Helpers
// -----------------------------------------------------------------------------

export class SpriteFactory {
  private readonly textureCache = new Map<string, Texture>();
  private readonly urlCache = new Map<string, string>();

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

  // --- PixiJS Texture Getters ---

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

  public getRoadTexture(road: RoadType, mask: number): Texture {
    const m = mask & 0x0f;
    const key = `road:${road}:${m}`;
    return this.getOrCreateTexture(key, () => renderRoadTile(road, m));
  }

  public getObstacleTexture(
    kind: 'mountain' | 'forest' | 'crater' | 'cavern_wall' | 'reef',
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

  public getSoftGlowTexture(colorHex = '#ffffff'): Texture {
    const key = `glow:${colorHex}`;
    return this.getOrCreateTexture(key, () => renderSoftGlowCanvas(colorHex));
  }

  public getFogTileTexture(state: 'shroud' | 'explored', edgeMask = 0): Texture {
    const m = state === 'shroud' ? edgeMask & 0x0f : 0;
    const key = `fog:${state}:${m}`;
    return this.getOrCreateTexture(key, () => renderFogTileCanvas(state, m));
  }

  // --- Data-URL Portrait / Icon Helpers for React HUD ---

  public getCreaturePortraitUrl(creatureId: CreatureId | string): string {
    return this.getOrCreateDataUrl(`url:creature:${creatureId}`, () =>
      renderCreaturePortraitCanvas(creatureId),
    );
  }

  public getHeroPortraitUrl(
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
    return this.getOrCreateDataUrl(
      `url:artifact:${artifactId}:${slotType}:${rarity}`,
      () => renderArtifactIconCanvas(artifactId, slotType, rarity),
    );
  }

  public getSpellIconUrl(spellId: SpellId, school?: SpellSchool): string {
    return this.getOrCreateDataUrl(`url:spell:${spellId}:${school ?? 'auto'}`, () =>
      renderSpellIconCanvas(spellId, school),
    );
  }

  public getResourceIconUrl(resource: ResourceType): string {
    return this.getOrCreateDataUrl(`url:resource:${resource}`, () => {
      const { canvas, ctx } = createHiDpiCanvas(44, 44, 2);
      drawResourceIconShape(ctx, resource, 22, 22, 1.15);
      return canvas;
    });
  }

  public getBuildingIconUrl(buildingId: BuildingId, faction: FactionId = 'castle'): string {
    return this.getOrCreateDataUrl(`url:building:${faction}:${buildingId}`, () =>
      renderBuildingIconCanvas(buildingId, faction),
    );
  }

  public getSecondarySkillIconUrl(
    skillId: SecondarySkillId,
    level: SkillLevel = 'basic',
  ): string {
    return this.getOrCreateDataUrl(`url:skill:${skillId}:${level}`, () =>
      renderSecondarySkillCanvas(skillId, level),
    );
  }

  public destroy(): void {
    for (const tex of this.textureCache.values()) {
      tex.destroy(true);
    }
    this.textureCache.clear();
    this.urlCache.clear();
  }
}

export const spriteFactory = new SpriteFactory();

// Standalone functional exports for convenient React HUD usage
export function getCreaturePortraitUrl(creatureId: CreatureId | string): string {
  return spriteFactory.getCreaturePortraitUrl(creatureId);
}

export function getHeroPortraitUrl(
  heroTemplateId: string,
  faction?: FactionId,
  palette?: [string, string, string],
): string {
  return spriteFactory.getHeroPortraitUrl(heroTemplateId, faction, palette);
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
