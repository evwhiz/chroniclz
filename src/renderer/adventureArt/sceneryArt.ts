// =============================================================================
// Chroniclz Adventure Art — Biome-Cohesive Hand-Inked Scenery & Ground Decor
// =============================================================================
// Every obstacle (mountains, forests, waterfalls, ponds, ruins, statues,
// ancient oaks, crag arches, sunken shrines, etc.) and ground decor prop
// adapts its palette, stonework, foliage, water, and integrated ground apron
// directly to `resolveBiomeTheme(biomeKey)`, with 2–4 deterministic variants.

import type { MapDecorKind, MapObstacleKind } from '../../core/types';
import {
  applySubtleGrain,
  createArtCanvas,
  drawContactShadow,
  drawCrossHatch,
  drawFoliageCluster,
  drawForegroundGroundWrap,
  drawGroundApron,
  drawIsoBox,
  drawRockCrag,
  drawRoundedRect,
  drawStoneMasonry,
  drawTerrainBlendSkirt,
  fillAndInk,
  hashStr,
  lerp,
  litColor,
  mixHex,
  mulberry32,
  polyPath,
  resolveBiomeTheme,
  rgba,
  shadeHex,
  type BiomeArtTheme,
} from './painterlyCore';

// -----------------------------------------------------------------------------
// Shared Trees & Natural Helpers
// -----------------------------------------------------------------------------

function drawPineTree(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  scale: number,
  theme: BiomeArtTheme,
  seed: number,
  snowed = false,
): void {
  const rng = mulberry32(seed);
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(scale, scale);

  // Tapered bark trunk
  const trunkH = 16;
  polyPath(ctx, [
    [-4.2, 2],
    [-2.4, -trunkH],
    [2.4, -trunkH],
    [4.4, 2],
  ]);
  fillAndInk(ctx, '#47301e', theme.inkColor, 1.3);

  const tiers = [
    { y: -10, w: 22, h: 20 },
    { y: -23, w: 18, h: 19 },
    { y: -35, w: 13.5, h: 17 },
    { y: -46, w: 9, h: 15 },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const wobble = (rng() - 0.5) * 2.4;
    const pts: Array<[number, number]> = [
      [wobble, t.y - t.h],
      [t.w * 0.45, t.y - t.h * 0.45],
      [t.w, t.y],
      [t.w * 0.52, t.y + 3],
      [t.w * 0.25, t.y - 1],
      [0, t.y + 3.5],
      [-t.w * 0.28, t.y - 1],
      [-t.w * 0.55, t.y + 3],
      [-t.w, t.y],
      [-t.w * 0.48, t.y - t.h * 0.45],
    ];
    polyPath(ctx, pts);
    const g = ctx.createLinearGradient(-t.w, t.y - t.h, t.w, t.y + 3);
    g.addColorStop(0, theme.foliageLight);
    g.addColorStop(0.55, theme.foliageBase);
    g.addColorStop(1, theme.foliageDark);
    fillAndInk(ctx, g, theme.inkColor, 1.35);

    if (snowed) {
      polyPath(ctx, [
        [wobble, t.y - t.h],
        [t.w * 0.46, t.y - t.h * 0.42],
        [t.w * 0.2, t.y - t.h * 0.26],
        [0, t.y - t.h * 0.42],
        [-t.w * 0.28, t.y - t.h * 0.22],
        [-t.w * 0.5, t.y - t.h * 0.44],
      ]);
      fillAndInk(ctx, '#ebf3f8', rgba(theme.inkColor, 0.35), 0.75);
    }
  }
  ctx.restore();
}

function drawDeadGnarledTree(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  scale: number,
  theme: BiomeArtTheme,
  seed: number,
  ember = false,
): void {
  const rng = mulberry32(seed);
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(scale, scale);

  const bark = ember ? '#221817' : mixHex(theme.foliageDark, '#332924', 0.45);
  const barkLit = ember ? '#473026' : mixHex(theme.foliageBase, '#5c4e44', 0.42);
  const lean = (rng() - 0.5) * 10;

  // Exposed twisting roots + trunk silhouette
  polyPath(ctx, [
    [-12, 3],
    [-6.5, -2],
    [-5.5, -18],
    [lean * 0.5 - 3.5, -36],
    [lean - 2, -52],
    [lean + 2, -52],
    [lean * 0.5 + 3.8, -34],
    [5.8, -16],
    [7.2, -2],
    [13, 3],
    [5, 2],
    [0, 0],
    [-5, 2.5],
  ]);
  const g = ctx.createLinearGradient(-8, -50, 8, 2);
  g.addColorStop(0, barkLit);
  g.addColorStop(1, bark);
  fillAndInk(ctx, g, theme.inkColor, 1.5);

  // Branch forks
  const drawBranch = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, w: number) => {
    ctx.strokeStyle = theme.inkColor;
    ctx.lineWidth = w + 1.8;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(x1, y1, x2, y2);
    ctx.stroke();
    ctx.strokeStyle = bark;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  drawBranch(lean * 0.4, -26, -12 + lean * 0.2, -32, -22, -46, 3.0);
  drawBranch(-11, -34, -18, -34, -26, -30, 1.6);
  drawBranch(lean * 0.4, -29, 12 + lean * 0.2, -36, 23, -50, 2.8);
  drawBranch(12, -38, 19, -37, 27, -33, 1.5);
  drawBranch(lean * 0.8, -42, lean - 8, -54, lean - 11, -64, 1.8);
  drawBranch(lean * 0.8, -45, lean + 9, -56, lean + 14, -67, 1.7);

  if (ember) {
    ctx.strokeStyle = '#ff7b24';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2, -12);
    ctx.lineTo(lean * 0.4, -30);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 130, 38, 0.85)';
    ctx.beginPath();
    ctx.arc(-22, -46, 2.2, 0, Math.PI * 2);
    ctx.arc(23, -50, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBroadleafTree(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  scale: number,
  theme: BiomeArtTheme,
  seed: number,
  accentOverride?: string,
): void {
  const rng = mulberry32(seed);
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(scale, scale);

  // Flared roots + warm bark trunk
  const lean = (rng() - 0.5) * 6;
  polyPath(ctx, [
    [-9, 3],
    [-4.8, -2],
    [-4.2, -24],
    [lean - 3, -32],
    [lean + 3, -32],
    [4.4, -22],
    [5.2, -2],
    [9.5, 3],
  ]);
  const tg = ctx.createLinearGradient(-6, -30, 6, 2);
  tg.addColorStop(0, '#6e4d30');
  tg.addColorStop(1, '#332114');
  fillAndInk(ctx, tg, theme.inkColor, 1.4);

  // Layered canopy clusters
  drawFoliageCluster(
    ctx,
    lean,
    -42,
    24,
    18,
    {
      light: theme.foliageLight,
      base: theme.foliageBase,
      dark: theme.foliageDark,
      ink: theme.inkColor,
      accent: accentOverride,
    },
    seed + 23,
    10,
  );
  ctx.restore();
}

function drawPalmTree(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  scale: number,
  theme: BiomeArtTheme,
  seed: number,
): void {
  const rng = mulberry32(seed);
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(scale, scale);
  const curve = (rng() > 0.5 ? 1 : -1) * (10 + rng() * 6);
  ctx.strokeStyle = theme.inkColor;
  ctx.lineWidth = 7.5;
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.quadraticCurveTo(curve, -22, curve * 0.65, -48);
  ctx.stroke();
  ctx.strokeStyle = '#9c7144';
  ctx.lineWidth = 5;
  ctx.stroke();
  // Trunk rings
  ctx.strokeStyle = rgba('#472e18', 0.65);
  ctx.lineWidth = 1.1;
  for (let i = 1; i < 7; i++) {
    const t = i / 7;
    const rx = lerp(0, curve * 0.65, t) + Math.sin(t * Math.PI) * curve * 0.35;
    const ry = lerp(2, -48, t);
    ctx.beginPath();
    ctx.moveTo(rx - 3, ry);
    ctx.lineTo(rx + 3, ry);
    ctx.stroke();
  }
  const tx = curve * 0.65;
  const ty = -48;
  const fronds = [-2.6, -2.0, -1.2, -0.4, 0.3, 1.0, 2.2];
  for (const a of fronds) {
    const ex = tx + Math.cos(a) * 24;
    const ey = ty + Math.sin(a) * 14 + 8;
    const mx = tx + Math.cos(a) * 14;
    const my = ty + Math.sin(a) * 12 - 5;
    polyPath(ctx, [
      [tx, ty],
      [mx, my - 3],
      [ex, ey],
      [mx, my + 4],
    ]);
    fillAndInk(ctx, a < -0.5 ? theme.foliageLight : theme.foliageBase, theme.inkColor, 1.1);
  }
  ctx.restore();
}

function drawHangingMoss(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  col: string,
): void {
  ctx.strokeStyle = rgba(col, 0.8);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + 2, y + len * 0.5, x - 1, y + len);
  ctx.stroke();
}

// -----------------------------------------------------------------------------
// Obstacles (128x128 logical @ dpr=2 -> crisp 256x256 sprites, baseline ~0.88)
// -----------------------------------------------------------------------------

export function renderProceduralObstacle(
  kind: MapObstacleKind,
  biomeKey: string,
  variant = 0,
  neighborMask = 0,
): HTMLCanvasElement {
  const S = 128;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  const theme = resolveBiomeTheme(biomeKey);
  const v = ((variant % 4) + 4) % 4;
  const seed = hashStr(`obs:${kind}:${theme.key}:${v}`);
  const rng = mulberry32(seed);
  const ink = theme.inkColor;
  const baseY = 112;

  switch (kind) {
    case 'mountain': {
      const mMask = neighborMask & 0x0f;
      drawGroundApron(ctx, 64, baseY, 60, 18, theme, seed, {
        yardStyle: 'rock_apron',
        pebbles: true,
        tufts: true,
        intensity: 0.78,
        castShadow: false,
      });
      const isSnow = biomeKey === 'snow';
      const isAlpine = biomeKey === 'grass' || biomeKey === 'rough';
      const isLava = biomeKey === 'lava';
      const isSand = biomeKey === 'sand';
      const sharp = biomeKey === 'cursed' || biomeKey === 'dirt' || biomeKey === 'lava';

      if (isSand) {
        // Sculpted asymmetric wind-carved sandstone buttes with open-bottom bases & neighbor shoulders
        const buttes: Array<{ x: number; w: number; h: number; s: number }> = [];
        if (mMask & 8) buttes.push({ x: 16, w: 48, h: 42 + (v % 2) * 8, s: 11 });
        if (mMask & 2) buttes.push({ x: 112, w: 48, h: 40 + ((v + 1) % 2) * 8, s: 12 });
        if (mMask & 1) buttes.push({ x: 64, w: 68, h: 78 + (v % 2) * 6, s: 13 });
        buttes.push(
          { x: 36 + (v % 2) * 5, w: 52, h: 48 + v * 4, s: 1 },
          { x: 90 - (v % 2) * 4, w: 48, h: 40 + (v % 2) * 9, s: 2 },
          { x: 64 + (v - 1.5) * 3, w: (mMask & 4) ? 72 : 66, h: 70 + (v % 3) * 5, s: 3 },
        );
        for (const m of buttes) {
          const br = mulberry32(seed + m.s * 31);
          const lx = m.x - m.w * 0.6;
          const rx = m.x + m.w * 0.62;
          const tlx = m.x - m.w * (0.28 + br() * 0.08);
          const trx = m.x + m.w * (0.26 + br() * 0.1);
          const topY = baseY - m.h;
          const pts: Array<[number, number]> = [
            [lx, baseY + 2],
            [lx + 6 + br() * 4, baseY - m.h * 0.34],
            [tlx - 3, baseY - m.h * 0.7],
            [tlx, topY + 2],
            [m.x - 4, topY - 2 + br() * 3],
            [trx, topY + 1 + br() * 3],
            [trx + 4, baseY - m.h * 0.65],
            [rx - 5, baseY - m.h * 0.32],
            [rx, baseY + 2],
          ];
          polyPath(ctx, pts);
          const mg = ctx.createLinearGradient(lx, topY, rx, baseY);
          mg.addColorStop(0, '#efc082');
          mg.addColorStop(0.5, theme.rockBase);
          mg.addColorStop(1, mixHex(theme.rockDark, '#3a222b', 0.35));
          ctx.fillStyle = mg;
          ctx.fill();
          // Open skyward ridge contour only (no closed horizontal bottom line!)
          ctx.strokeStyle = rgba(ink, 0.85);
          ctx.lineWidth = 1.3;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let pi = 1; pi < pts.length; pi++) ctx.lineTo(pts[pi][0], pts[pi][1]);
          ctx.stroke();

          // Cool deep umber-violet right shadow cliff plane
          polyPath(ctx, [
            [m.x + 2, topY + 1],
            [trx, topY + 2],
            [trx + 4, baseY - m.h * 0.65],
            [rx - 3, baseY - m.h * 0.34],
            [rx, baseY],
            [m.x + 6, baseY],
            [m.x - 2, baseY - m.h * 0.45],
          ]);
          ctx.fillStyle = rgba(mixHex(theme.rockDark, '#321c2a', 0.45), 0.46);
          ctx.fill();

          // Flat sunlit sandstone plateau lip
          polyPath(ctx, [[tlx - 1, topY + 3], [m.x - 4, topY - 2], [trx, topY + 2], [m.x + 4, topY + 6]]);
          ctx.fillStyle = '#f5d29d';
          ctx.fill();

          // Organic wind-eroded horizontal strata cracks
          ctx.strokeStyle = rgba('#4f2a16', 0.45);
          ctx.lineWidth = 1.05;
          for (let y = topY + 11; y < baseY - 10; y += 9 + br() * 4) {
            const frac = (y - topY) / m.h;
            const span = m.w * (0.28 + frac * 0.2);
            ctx.beginPath();
            ctx.moveTo(m.x - span, y + (br() - 0.5) * 2);
            ctx.quadraticCurveTo(m.x, y + (br() - 0.5) * 3, m.x + span * 0.92, y + (br() - 0.5) * 2);
            ctx.stroke();
          }
          // Base sandstone talus stones
          for (let k = 0; k < 3; k++) {
            const tx = m.x + (br() - 0.5) * m.w * 0.85;
            ctx.fillStyle = k % 2 === 0 ? '#d9a468' : '#784826';
            ctx.strokeStyle = rgba(ink, 0.65);
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.ellipse(tx, baseY - 1 + br() * 2, 3.2 + br() * 3.0, 1.8 + br() * 1.4, (br() - 0.5) * 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      } else {
        // Interlocking rear & flank ridge shoulders connecting adjacent mountain tiles
        if (mMask & 1) {
          drawRockCrag(ctx, 64, baseY - 2, 78, 86 + (v % 2) * 8, theme, seed + 11, {
            snowCap: isSnow || isAlpine,
            lavaGlow: isLava,
            sharp,
          });
        }
        if (mMask & 8) {
          drawRockCrag(ctx, 16, baseY + 1, 56, 46 + (v % 2) * 9, theme, seed + 12, {
            snowCap: isSnow || (isAlpine && v % 2 === 0),
            lavaGlow: isLava,
            sharp,
          });
        }
        if (mMask & 2) {
          drawRockCrag(ctx, 112, baseY + 1, 56, 44 + ((v + 1) % 2) * 10, theme, seed + 13, {
            snowCap: isSnow || (isAlpine && v % 2 === 1),
            lavaGlow: isLava,
            sharp,
          });
        }
        drawRockCrag(ctx, 36 + (v % 2) * 6, baseY + 1, 56, 52 + (v % 3) * 7, theme, seed + 1, {
          snowCap: isSnow || isAlpine,
          lavaGlow: isLava,
          sharp,
        });
        drawRockCrag(ctx, 90 - (v % 2) * 4, baseY + 2, 54, 46 + ((v + 1) % 3) * 8, theme, seed + 2, {
          snowCap: isSnow || (isAlpine && v % 2 === 0),
          lavaGlow: isLava,
          sharp,
        });
        drawRockCrag(ctx, 64 + (v - 1.5) * 3, baseY + 3, (mMask & 4) ? 78 : 72, 78 + (v % 2) * 10, theme, seed + 3, {
          snowCap: isSnow || isAlpine,
          lavaGlow: isLava,
          sharp,
        });
        if (isLava) {
          // Smoking caldera rim glow
          const g = ctx.createRadialGradient(64, baseY - 76, 2, 64, baseY - 76, 20);
          g.addColorStop(0, 'rgba(255, 190, 60, 0.85)');
          g.addColorStop(0.5, 'rgba(255, 88, 22, 0.35)');
          g.addColorStop(1, 'rgba(255, 88, 22, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(64, baseY - 76, 20, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Scalloped terrain-bleed skirt & foreground ground wrap so mountains grow out of the map
      drawTerrainBlendSkirt(ctx, 64, baseY + 2, 120, 74, theme, seed + 41, {
        reachPct: isSand || isSnow ? 0.32 : 0.28,
        intensity: 0.94,
      });
      drawForegroundGroundWrap(ctx, 64, baseY + 2, 114, theme, seed + 42, {
        density: 1.15,
        includeScrub: biomeKey === 'grass' || biomeKey === 'rough' || biomeKey === 'swamp',
      });
      break;
    }

    case 'cavern_wall': {
      const cMask = neighborMask & 0x0f;
      drawGroundApron(ctx, 64, baseY, 58, 16, theme, seed, {
        yardStyle: 'rock_apron',
        pebbles: true,
        intensity: 0.82,
        castShadow: false,
      });
      if (cMask & 8) drawRockCrag(ctx, 16, baseY + 1, 54, 58 + (v % 2) * 8, theme, seed + 12, { sharp: true });
      if (cMask & 2) drawRockCrag(ctx, 112, baseY + 1, 54, 56 + ((v + 1) % 2) * 8, theme, seed + 13, { sharp: true });
      drawRockCrag(ctx, 40, baseY + 1, 56, 68 + v * 4, theme, seed + 1, { sharp: true });
      drawRockCrag(ctx, 88, baseY + 1, 54, 60 + (v % 2) * 10, theme, seed + 2, { sharp: true });
      drawRockCrag(ctx, 64, baseY + 3, 72, 86, theme, seed + 3, { sharp: true });
      // Embedded glowing cyan/amethyst cavern crystal veins
      const crystals = [
        { x: 48, y: 80, h: 16, col: '#58e3d6', a: -0.26 },
        { x: 75, y: 74, h: 20, col: '#a870f0', a: 0.22 },
        { x: 60, y: 92, h: 12, col: '#58e3d6', a: -0.1 },
      ];
      for (const c of crystals) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.a);
        polyPath(ctx, [
          [-4, 0],
          [-2.5, -c.h * 0.72],
          [0, -c.h],
          [2.8, -c.h * 0.68],
          [4, 0],
        ]);
        fillAndInk(ctx, c.col, ink, 1.1);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        polyPath(ctx, [
          [-2.2, -1],
          [-1, -c.h * 0.72],
          [0, -c.h],
          [0.5, -1],
        ]);
        ctx.fill();
        ctx.restore();
      }
      drawTerrainBlendSkirt(ctx, 64, baseY + 2, 118, 76, theme, seed + 45, {
        reachPct: 0.28,
        intensity: 0.92,
      });
      drawForegroundGroundWrap(ctx, 64, baseY + 2, 110, theme, seed + 46, { density: 1.05 });
      break;
    }

    case 'forest': {
      drawGroundApron(ctx, 64, baseY - 2, 52, 16, theme, seed, { tufts: true, pebbles: false, intensity: 0.72 });
      const spots = [
        { x: 30, y: baseY - 15, s: 0.78 + (v % 2) * 0.08 },
        { x: 52, y: baseY - 21, s: 0.88 + ((v + 1) % 2) * 0.06 },
        { x: 82, y: baseY - 19, s: 0.82 + (v % 3) * 0.05 },
        { x: 100, y: baseY - 11, s: 0.74 },
        { x: 42, y: baseY - 5, s: 0.96 },
        { x: 74, y: baseY - 3, s: 1.06 },
      ];
      for (let i = 0; i < spots.length; i++) {
        const sp = spots[i];
        const jx = sp.x + (rng() - 0.5) * 6;
        const jy = sp.y + (rng() - 0.5) * 4;
        if (biomeKey === 'cursed' || biomeKey === 'dirt') {
          drawDeadGnarledTree(ctx, jx, jy, sp.s, theme, seed + i * 17, false);
          if (i >= 3) {
            drawHangingMoss(ctx, jx - 8, jy - 34 * sp.s, 10 + rng() * 8, '#5a6359');
            drawHangingMoss(ctx, jx + 9, jy - 32 * sp.s, 8 + rng() * 8, '#4f574e');
          }
          if (biomeKey === 'cursed' && i === 5 && v % 2 === 0) {
            const wg = ctx.createRadialGradient(jx, jy - 20, 2, jx, jy - 20, 18);
            wg.addColorStop(0, 'rgba(92, 232, 182, 0.28)');
            wg.addColorStop(1, 'rgba(92, 232, 182, 0)');
            ctx.fillStyle = wg;
            ctx.beginPath();
            ctx.arc(jx, jy - 20, 18, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (biomeKey === 'lava') {
          drawDeadGnarledTree(ctx, jx, jy, sp.s, theme, seed + i * 19, true);
        } else if (biomeKey === 'snow') {
          drawPineTree(ctx, jx, jy, sp.s, theme, seed + i * 13, true);
        } else if (biomeKey === 'sand') {
          if (i === 0 || i === 3 || i === 5) {
            drawPalmTree(ctx, jx, jy, sp.s * 0.94, theme, seed + i * 11);
          }
        } else if (biomeKey === 'swamp') {
          if (i % 3 === 0) drawDeadGnarledTree(ctx, jx, jy, sp.s * 0.92, theme, seed + i * 29, false);
          else drawBroadleafTree(ctx, jx, jy, sp.s * 0.92, theme, seed + i * 29);
          for (let m = -1; m <= 1; m++) {
            drawHangingMoss(ctx, jx + m * 10, jy - 34 * sp.s, 14 + rng() * 10, '#6e8c54');
          }
        } else if (biomeKey === 'rough') {
          if (i % 2 === 0) drawPineTree(ctx, jx, jy, sp.s, theme, seed + i * 17, false);
          else drawBroadleafTree(ctx, jx, jy, sp.s * 0.9, theme, seed + i * 17, '#c29248');
        } else {
          if (i % 3 === 0) drawPineTree(ctx, jx, jy, sp.s, theme, seed + i * 17, false);
          else drawBroadleafTree(ctx, jx, jy, sp.s, theme, seed + i * 17, (v + i) % 4 === 0 ? '#e6c260' : undefined);
        }
      }
      drawForegroundGroundWrap(ctx, 64, baseY + 1, 102, theme, seed + 55, { density: 1.0, includeScrub: true });
      break;
    }

    case 'ancient_oak': {
      // Biome-accurate ancient landmark tree (blighted dead oak on cursed/dirt — NO green canopy!)
      drawGroundApron(ctx, 64, baseY - 2, 50, 15, theme, seed, { tufts: true, pebbles: true, intensity: 0.82 });
      const isDead = biomeKey === 'cursed' || biomeKey === 'dirt';
      const isLava = biomeKey === 'lava';
      const isSnow = biomeKey === 'snow';
      const barkBase = isDead ? '#2d292a' : isLava ? '#1c1413' : isSnow ? '#4a3d35' : '#573b24';
      const barkLit = isDead ? '#5d5754' : isLava ? '#4d2c20' : isSnow ? '#75665c' : '#8a623e';

      // Buttressed roots & massive gnarled twisting trunk
      polyPath(ctx, [
        [24, baseY + 3], [40, baseY - 8], [47, baseY - 22], [50, baseY - 46],
        [40, baseY - 62], [52, baseY - 54], [58, baseY - 68], [70, baseY - 68],
        [76, baseY - 54], [88, baseY - 62], [78, baseY - 44], [81, baseY - 18],
        [92, baseY - 6], [104, baseY + 3], [82, baseY - 1], [69, baseY - 9],
        [61, baseY - 3], [52, baseY - 9], [40, baseY],
      ]);
      const bg = ctx.createLinearGradient(36, baseY - 68, 92, baseY);
      bg.addColorStop(0, barkLit);
      bg.addColorStop(0.55, barkBase);
      bg.addColorStop(1, mixHex(barkBase, ink, 0.45));
      fillAndInk(ctx, bg, ink, 1.45);
      // Bark striations & deep hollow knot
      ctx.strokeStyle = rgba(ink, 0.5);
      ctx.lineWidth = 0.9;
      for (const bx of [54, 60, 68, 74]) {
        ctx.beginPath();
        ctx.moveTo(bx, baseY - 6);
        ctx.quadraticCurveTo(bx + (bx < 64 ? -3 : 3), baseY - 32, bx + (bx < 64 ? -1 : 1), baseY - 56);
        ctx.stroke();
      }
      ctx.fillStyle = '#0e0a0e';
      ctx.beginPath();
      ctx.ellipse(63, baseY - 28, 5.2, 8.2, -0.08, 0, Math.PI * 2);
      ctx.fill();

      if (isDead) {
        // Skeletal sweeping boughs, frayed moss & ghostly root wisps
        const limbs: Array<[number, number, number, number, number, number, number]> = [
          [50, baseY - 52, 26, baseY - 66, 16, baseY - 88, 5.2],
          [32, baseY - 68, 22, baseY - 72, 10, baseY - 72, 2.6],
          [22, baseY - 80, 26, baseY - 92, 34, baseY - 102, 2.2],
          [76, baseY - 52, 98, baseY - 68, 110, baseY - 86, 5.0],
          [94, baseY - 68, 104, baseY - 72, 114, baseY - 68, 2.5],
          [60, baseY - 64, 52, baseY - 88, 44, baseY - 106, 3.8],
          [68, baseY - 64, 78, baseY - 90, 88, baseY - 104, 3.4],
          [64, baseY - 66, 66, baseY - 92, 62, baseY - 108, 2.8],
        ];
        for (const [x0, y0, x1, y1, x2, y2, w] of limbs) {
          ctx.strokeStyle = ink;
          ctx.lineWidth = w + 1.8;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x1, y1, x2, y2); ctx.stroke();
          ctx.strokeStyle = barkBase;
          ctx.lineWidth = w;
          ctx.stroke();
          ctx.strokeStyle = rgba(barkLit, 0.55);
          ctx.lineWidth = Math.max(0.8, w * 0.35);
          ctx.stroke();
        }
        for (const [mx, my, ml] of [[28, baseY - 64, 24], [38, baseY - 58, 18], [90, baseY - 64, 22], [100, baseY - 66, 16]]) {
          drawHangingMoss(ctx, mx, my, ml, '#59635a');
        }
        if (biomeKey === 'cursed') {
          const hg = ctx.createRadialGradient(63, baseY - 28, 1, 63, baseY - 28, 14);
          hg.addColorStop(0, 'rgba(92, 232, 182, 0.65)');
          hg.addColorStop(1, 'rgba(92, 232, 182, 0)');
          ctx.fillStyle = hg;
          ctx.beginPath(); ctx.arc(63, baseY - 28, 14, 0, Math.PI * 2); ctx.fill();
        }
      } else if (isLava) {
        ctx.strokeStyle = '#ff6d1f';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(60, baseY - 12); ctx.lineTo(64, baseY - 36); ctx.lineTo(58, baseY - 56);
        ctx.moveTo(64, baseY - 36); ctx.lineTo(76, baseY - 52);
        ctx.stroke();
        drawFoliageCluster(ctx, 64, baseY - 72, 40, 24, { light: '#ff8528', base: '#3d241c', dark: '#1a100f', ink, accent: '#ffd666' }, seed + 5, 11);
      } else if (isSnow) {
        drawPineTree(ctx, 64, baseY, 1.48, theme, seed + 17, true);
      } else {
        drawFoliageCluster(ctx, 42, baseY - 66, 28, 20, { light: theme.foliageLight, base: theme.foliageBase, dark: theme.foliageDark, ink }, seed + 3, 9);
        drawFoliageCluster(ctx, 86, baseY - 66, 28, 20, { light: theme.foliageLight, base: theme.foliageBase, dark: theme.foliageDark, ink }, seed + 7, 9);
        drawFoliageCluster(ctx, 64, baseY - 78, 40, 26, { light: theme.foliageLight, base: theme.foliageBase, dark: theme.foliageDark, ink, accent: v === 0 ? '#f7d66b' : '#f2b8c6' }, seed + 5, 13);
        if (biomeKey === 'swamp') {
          for (let i = -3; i <= 3; i++) drawHangingMoss(ctx, 64 + i * 11, baseY - 54, 20 + rng() * 14, '#6d8c4d');
        }
      }
      break;
    }

    case 'waterfall_cliff': {
      drawGroundApron(ctx, 64, baseY - 1, 54, 16, theme, seed, { pebbles: true, tufts: true, intensity: 0.8 });
      const isLava = biomeKey === 'lava';
      const isSnow = biomeKey === 'snow';
      drawRockCrag(ctx, 38, baseY - 4, 58, 82, theme, seed + 1, { snowCap: isSnow, lavaGlow: isLava });
      drawRockCrag(ctx, 90, baseY - 4, 54, 76, theme, seed + 2, { snowCap: isSnow, lavaGlow: isLava });
      drawRockCrag(ctx, 64, baseY - 8, 60, 94, theme, seed + 3, { snowCap: isSnow, lavaGlow: isLava });

      const poolG = ctx.createRadialGradient(64, baseY - 4, 4, 64, baseY - 4, 34);
      poolG.addColorStop(0, theme.waterLight);
      poolG.addColorStop(0.65, theme.waterBase);
      poolG.addColorStop(1, theme.waterDeep);
      ctx.beginPath();
      ctx.ellipse(64, baseY - 3, 32, 12, 0, 0, Math.PI * 2);
      fillAndInk(ctx, poolG, rgba(ink, 0.72), 1.2);

      const fallG = ctx.createLinearGradient(52, 34, 76, baseY - 2);
      fallG.addColorStop(0, theme.waterFoam);
      fallG.addColorStop(0.35, theme.waterLight);
      fallG.addColorStop(1, theme.waterBase);
      polyPath(ctx, [[54, 42], [74, 42], [80, baseY - 4], [48, baseY - 4]]);
      fillAndInk(ctx, fallG, rgba(ink, 0.35), 0.9);
      ctx.strokeStyle = rgba(theme.waterFoam, 0.78);
      ctx.lineWidth = 1.8;
      for (const sx of [57, 63, 69, 73]) {
        ctx.beginPath();
        ctx.moveTo(sx, 43);
        ctx.quadraticCurveTo(sx + (rng() - 0.5) * 4, 76, sx + (sx - 64) * 0.25, baseY - 6);
        ctx.stroke();
      }
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = rgba(theme.waterFoam, 0.56);
        ctx.beginPath();
        ctx.ellipse(47 + i * 5.6, baseY - 5 + (rng() - 0.5) * 4, 7.5, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      drawTerrainBlendSkirt(ctx, 64, baseY + 2, 114, 78, theme, seed + 61, { reachPct: 0.24, intensity: 0.72 });
      drawForegroundGroundWrap(ctx, 64, baseY + 3, 106, theme, seed + 62, { density: 0.95 });
      break;
    }

    case 'scenic_pond': {
      // Rich organic kidney-shaped pond with recessed mossy/earth bank & depth shading
      drawGroundApron(ctx, 64, 76, 58, 34, theme, seed, { tufts: true, pebbles: true, intensity: 0.78 });
      // Recessed muddy bank shadow lip
      ctx.beginPath();
      ctx.moveTo(16, 74);
      ctx.bezierCurveTo(14, 42, 54, 38, 82, 46);
      ctx.bezierCurveTo(116, 54, 114, 92, 88, 102);
      ctx.bezierCurveTo(60, 112, 20, 104, 16, 74);
      ctx.closePath();
      fillAndInk(ctx, mixHex(theme.groundDark, theme.rockBase, 0.45), rgba(ink, 0.5), 1.0);

      // Deep reflective pond basin
      const wg = ctx.createRadialGradient(54, 66, 6, 64, 76, 48);
      wg.addColorStop(0, mixHex(theme.waterLight, '#e8fbff', 0.25));
      wg.addColorStop(0.5, theme.waterBase);
      wg.addColorStop(1, theme.waterDeep);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(20, 75);
      ctx.bezierCurveTo(18, 46, 56, 42, 80, 49);
      ctx.bezierCurveTo(110, 56, 108, 88, 84, 98);
      ctx.bezierCurveTo(58, 107, 24, 99, 20, 75);
      ctx.closePath();
      fillAndInk(ctx, wg, rgba(ink, 0.65), 1.2);
      ctx.clip();
      // Sky glint reflection + subtle rings
      ctx.fillStyle = rgba(theme.waterFoam, 0.2);
      ctx.beginPath();
      ctx.ellipse(46, 60, 16, 7, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(theme.waterFoam, 0.34);
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(52 + i * 9, 64 + (i % 2) * 16, 12, 3.8, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      for (const [bx, by, br] of [[24, 58, 7], [100, 64, 8], [34, 98, 6.5], [88, 97, 7]]) {
        ctx.beginPath();
        ctx.ellipse(bx, by, br * 1.35, br * 0.85, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
        fillAndInk(ctx, theme.rockLight, rgba(ink, 0.72), 1.0);
      }
      if (biomeKey === 'grass' || biomeKey === 'rough') {
        for (const [lx, ly] of [[44, 72], [68, 86], [80, 68], [56, 66]]) {
          ctx.fillStyle = '#4e7d3a';
          ctx.strokeStyle = rgba(ink, 0.7);
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.arc(lx, ly, 6.2, 0.3, Math.PI * 2 - 0.3);
          ctx.lineTo(lx, ly);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = '#f5b8c8';
        ctx.beginPath(); ctx.arc(68, 85, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffe57f';
        ctx.beginPath(); ctx.arc(68, 85, 1.3, 0, Math.PI * 2); ctx.fill();
      } else if (biomeKey === 'snow') {
        polyPath(ctx, [[26, 68], [56, 56], [48, 80], [24, 78]]);
        fillAndInk(ctx, 'rgba(226, 245, 255, 0.7)', rgba('#2a5570', 0.4), 0.9);
      } else if (biomeKey === 'sand') {
        drawPalmTree(ctx, 102, 74, 0.82, theme, seed + 12);
      } else if (biomeKey === 'cursed' || biomeKey === 'swamp') {
        for (let r = 0; r < 6; r++) {
          const rx = 28 + r * 4.8;
          ctx.strokeStyle = r % 2 === 0 ? theme.foliageLight : '#5a4e3a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(rx, 90);
          ctx.quadraticCurveTo(rx - 3, 76, rx + 2, 62 - (r % 2) * 5);
          ctx.stroke();
        }
      }
      break;
    }

    case 'ancient_statue': {
      drawGroundApron(ctx, 64, baseY - 2, 48, 15, theme, seed, { tufts: true, pebbles: true, intensity: 0.85 });
      const stone = theme.ruinBase;
      const stoneLit = theme.ruinLight;
      const stoneDark = theme.ruinDark;
      const isDark = biomeKey === 'cursed' || biomeKey === 'dirt' || biomeKey === 'lava' || biomeKey === 'swamp';

      // Angled 3/4 stepped weathered stone dais
      drawIsoBox(ctx, 64, baseY + 2, 34, 34, 8, stoneDark, ink, 1.1, litColor(stone, 'top'));
      drawIsoBox(ctx, 64, baseY - 6, 26, 26, 10, stone, ink, 1.1, litColor(stoneLit, 'top'));
      drawIsoBox(ctx, 64, baseY - 16, 16, 16, 28, stone, ink, 1.15, stoneLit);
      ctx.strokeStyle = rgba(ink, 0.36);
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(58, baseY - 38); ctx.lineTo(62, baseY - 28); ctx.lineTo(59, baseY - 20);
      ctx.stroke();

      if (isDark) {
        // Graceful folded stone wings hugging a gothic hooded sentinel
        const wgL = ctx.createLinearGradient(34, baseY - 82, 56, baseY - 40);
        wgL.addColorStop(0, stoneLit); wgL.addColorStop(1, stoneDark);
        ctx.beginPath();
        ctx.moveTo(54, baseY - 70);
        ctx.quadraticCurveTo(36, baseY - 86, 36, baseY - 62);
        ctx.quadraticCurveTo(38, baseY - 44, 52, baseY - 38);
        ctx.closePath();
        fillAndInk(ctx, wgL, ink, 1.15);
        ctx.beginPath();
        ctx.moveTo(74, baseY - 70);
        ctx.quadraticCurveTo(92, baseY - 86, 92, baseY - 62);
        ctx.quadraticCurveTo(90, baseY - 44, 76, baseY - 38);
        ctx.closePath();
        fillAndInk(ctx, stoneDark, ink, 1.15);
        // Subtle feather ribs on folded wings
        ctx.strokeStyle = rgba(ink, 0.3); ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(46, baseY - 72); ctx.quadraticCurveTo(42, baseY - 58, 48, baseY - 43);
        ctx.moveTo(82, baseY - 72); ctx.quadraticCurveTo(86, baseY - 58, 80, baseY - 43);
        ctx.stroke();
        // Hooded draped torso & weathering cracks
        polyPath(ctx, [[49, baseY - 42], [51, baseY - 76], [64, baseY - 96], [77, baseY - 76], [79, baseY - 42]]);
        const tg = ctx.createLinearGradient(49, baseY - 96, 79, baseY - 42);
        tg.addColorStop(0, stoneLit); tg.addColorStop(0.55, stone); tg.addColorStop(1, stoneDark);
        fillAndInk(ctx, tg, ink, 1.3);
        ctx.strokeStyle = rgba(ink, 0.3); ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(57, baseY - 62); ctx.lineTo(55, baseY - 45);
        ctx.moveTo(71, baseY - 64); ctx.lineTo(73, baseY - 45);
        ctx.stroke();
        // Hood recess & eerie eyes
        polyPath(ctx, [[59, baseY - 80], [64, baseY - 89], [69, baseY - 80], [67, baseY - 71], [61, baseY - 71]]);
        ctx.fillStyle = '#0e0a12'; ctx.fill();
        ctx.fillStyle = biomeKey === 'lava' ? '#ff7b24' : '#5ef0bd';
        ctx.beginPath(); ctx.arc(62, baseY - 79, 1.45, 0, Math.PI * 2); ctx.arc(66, baseY - 79, 1.45, 0, Math.PI * 2); ctx.fill();
        // Subtle votive candles with soft warm glow
        for (const vcx of [46, 82]) {
          ctx.fillStyle = '#e6dcc8'; ctx.fillRect(vcx - 2, baseY - 22, 4, 7);
          const cg = ctx.createRadialGradient(vcx, baseY - 24, 0.5, vcx, baseY - 24, 7);
          cg.addColorStop(0, theme.glowColor); cg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(vcx, baseY - 24, 7, 0, Math.PI * 2); ctx.fill();
        }
      } else if (biomeKey === 'sand') {
        polyPath(ctx, [[54, baseY - 44], [58, baseY - 96], [64, baseY - 108], [70, baseY - 96], [74, baseY - 44]]);
        fillAndInk(ctx, litColor(stoneLit, 'left'), ink, 1.3);
        ctx.fillStyle = '#f2bf52';
        ctx.beginPath(); ctx.arc(64, baseY - 74, 6.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = ink; ctx.lineWidth = 0.9; ctx.stroke();
      } else {
        // Swept-downward folded stone wings framing armored paladin monument
        ctx.beginPath();
        ctx.moveTo(54, baseY - 68);
        ctx.quadraticCurveTo(36, baseY - 82, 37, baseY - 58);
        ctx.quadraticCurveTo(40, baseY - 42, 52, baseY - 38);
        ctx.closePath();
        fillAndInk(ctx, stoneLit, ink, 1.15);
        ctx.beginPath();
        ctx.moveTo(74, baseY - 68);
        ctx.quadraticCurveTo(92, baseY - 82, 91, baseY - 58);
        ctx.quadraticCurveTo(88, baseY - 42, 76, baseY - 38);
        ctx.closePath();
        fillAndInk(ctx, stone, ink, 1.15);
        ctx.strokeStyle = rgba(ink, 0.28); ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(46, baseY - 70); ctx.quadraticCurveTo(43, baseY - 56, 48, baseY - 43);
        ctx.moveTo(82, baseY - 70); ctx.quadraticCurveTo(85, baseY - 56, 80, baseY - 43);
        ctx.stroke();

        // Draped paladin torso, crested helm & grounded stone broadsword
        polyPath(ctx, [[50, baseY - 42], [53, baseY - 72], [64, baseY - 93], [75, baseY - 72], [78, baseY - 42]]);
        const tg = ctx.createLinearGradient(50, baseY - 93, 78, baseY - 42);
        tg.addColorStop(0, stoneLit); tg.addColorStop(0.55, stone); tg.addColorStop(1, stoneDark);
        fillAndInk(ctx, tg, ink, 1.25);
        ctx.strokeStyle = stoneDark; ctx.lineWidth = 4.0;
        ctx.beginPath(); ctx.moveTo(64, baseY - 72); ctx.lineTo(64, baseY - 42); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(57, baseY - 66); ctx.lineTo(71, baseY - 66); ctx.stroke();
        ctx.strokeStyle = stoneLit; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(64, baseY - 72); ctx.lineTo(64, baseY - 42); ctx.stroke();
        drawFoliageCluster(ctx, 42, baseY - 12, 13, 8, { light: theme.foliageLight, base: theme.mossColor, dark: theme.foliageDark, ink, accent: biomeKey === 'grass' ? '#f5d96b' : undefined }, seed + 8, 6);
        drawFoliageCluster(ctx, 88, baseY - 11, 12, 8, { light: theme.foliageLight, base: theme.mossColor, dark: theme.foliageDark, ink }, seed + 9, 5);
      }
      drawForegroundGroundWrap(ctx, 64, baseY + 1, 86, theme, seed + 65, { density: 0.9 });
      break;
    }

    case 'ruins':
    case 'snow_ruins': {
      drawGroundApron(ctx, 64, baseY - 2, 54, 16, theme, seed, { tufts: true, pebbles: true, intensity: 0.78 });
      const bCol = kind === 'snow_ruins' ? '#b8c8d6' : theme.ruinBase;
      const lCol = kind === 'snow_ruins' ? '#e8f1f7' : theme.ruinLight;
      const dCol = kind === 'snow_ruins' ? '#637687' : theme.ruinDark;
      drawIsoBox(ctx, 40, baseY + 1, 14, 14, 58, bCol, ink, 1.15, lCol);
      drawIsoBox(ctx, 88, baseY + 1, 14, 14, 50, dCol, ink, 1.15, bCol);
      // Cracked overhead archway lintel
      polyPath(ctx, [[22, 58], [44, 28], [86, 30], [106, 58], [88, 60], [74, 44], [52, 44], [40, 60]]);
      const ag = ctx.createLinearGradient(24, 28, 102, 60);
      ag.addColorStop(0, lCol); ag.addColorStop(1, bCol);
      fillAndInk(ctx, ag, ink, 1.25);
      if (biomeKey !== 'lava' && biomeKey !== 'sand') {
        drawFoliageCluster(ctx, 42, 44, 15, 9, { light: theme.foliageLight, base: theme.mossColor, dark: theme.foliageDark, ink }, seed + 4, 6);
        drawFoliageCluster(ctx, 90, baseY - 6, 15, 8, { light: theme.foliageLight, base: theme.mossColor, dark: theme.foliageDark, ink }, seed + 5, 5);
      }
      for (const [rx, ry, rw, rh] of [[44, baseY - 2, 12, 7], [60, baseY + 1, 10, 6], [76, baseY - 4, 12, 8]]) {
        drawRoundedRect(ctx, rx, ry, rw, rh, 1.5);
        fillAndInk(ctx, dCol, rgba(ink, 0.78), 0.9);
      }
      drawTerrainBlendSkirt(ctx, 64, baseY + 1, 96, 54, theme, seed + 67, { reachPct: 0.26, intensity: 0.78 });
      drawForegroundGroundWrap(ctx, 64, baseY + 1, 96, theme, seed + 68, { density: 1.0 });
      break;
    }

    case 'ruined_wall': {
      drawGroundApron(ctx, 64, baseY - 1, 56, 15, theme, seed, { tufts: true, pebbles: true, intensity: 0.8 });
      drawIsoBox(ctx, 40, baseY + 1, 18, 18, 62, theme.ruinBase, ink, 1.15, theme.ruinLight, { grounded: true, biome: theme, seed });
      ctx.save();
      ctx.beginPath();
      ctx.rect(31, baseY - 61, 18, 62);
      ctx.clip();
      drawStoneMasonry(ctx, 31, baseY - 61, 18, 62, theme.ruinBase, ink, seed + 21, 7, 10);
      ctx.restore();

      const wallPts: Array<[number, number]> = [
        [48, baseY], [48, 48], [56, 48], [56, 42], [63, 44], [67, 56],
        [75, 58], [80, 50], [88, 52], [93, 62], [102, 65], [105, baseY],
      ];
      polyPath(ctx, wallPts);
      const wg = ctx.createLinearGradient(48, 42, 105, baseY);
      wg.addColorStop(0, theme.ruinLight); wg.addColorStop(0.55, theme.ruinBase); wg.addColorStop(1, theme.ruinDark);
      ctx.fillStyle = wg;
      ctx.fill();
      // Staggered ashlar masonry clipped to jagged wall silhouette
      ctx.save();
      polyPath(ctx, wallPts);
      ctx.clip();
      drawStoneMasonry(ctx, 46, 42, 60, baseY - 40, theme.ruinBase, ink, seed + 22, 8, 12);
      // Diagonal masonry cracks
      ctx.strokeStyle = rgba(ink, 0.56);
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(64, 52); ctx.lineTo(68, 66); ctx.lineTo(62, 79); ctx.lineTo(66, 94);
      ctx.moveTo(86, 56); ctx.lineTo(83, 72); ctx.lineTo(88, 86);
      ctx.stroke();
      ctx.restore();
      polyPath(ctx, wallPts);
      ctx.strokeStyle = ink; ctx.lineWidth = 1.25; ctx.stroke();

      // Tower arrow slit
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.roundRect(36, 58, 7, 16, [3.5, 3.5, 0, 0]); ctx.fill();
      // Fallen rubble blocks at base
      for (const [rx, ry, rw, rh] of [[58, baseY - 3, 9, 5.5], [70, baseY - 1, 11, 6], [85, baseY - 4, 8.5, 5], [97, baseY - 2, 10, 5.5]]) {
        drawRoundedRect(ctx, rx, ry, rw, rh, 1.3);
        fillAndInk(ctx, theme.ruinDark, rgba(ink, 0.8), 0.85);
      }
      if (biomeKey !== 'lava' && biomeKey !== 'sand') {
        drawFoliageCluster(ctx, 56, baseY - 4, 19, 9, { light: theme.foliageLight, base: theme.mossColor, dark: theme.foliageDark, ink }, seed + 14, 7);
        drawFoliageCluster(ctx, 32, 44, 12, 8, { light: theme.foliageLight, base: theme.mossColor, dark: theme.foliageDark, ink }, seed + 15, 5);
      }
      drawTerrainBlendSkirt(ctx, 64, baseY + 2, 102, 56, theme, seed + 71, { reachPct: 0.25, intensity: 0.76 });
      drawForegroundGroundWrap(ctx, 64, baseY + 2, 100, theme, seed + 72, { density: 1.0 });
      break;
    }

    case 'crag_arch': {
      drawGroundApron(ctx, 64, baseY - 1, 58, 16, theme, seed, { yardStyle: 'rock_apron', pebbles: true, intensity: 0.82, castShadow: false });
      polyPath(ctx, [
        [18, baseY], [24, 58], [38, 38], [54, 24], [78, 26], [96, 44], [106, 62], [110, baseY],
        [86, baseY], [80, 68], [70, 52], [56, 52], [44, 68], [40, baseY],
      ]);
      const ag = ctx.createLinearGradient(22, 24, 106, baseY);
      ag.addColorStop(0, theme.rockLight); ag.addColorStop(0.52, theme.rockBase); ag.addColorStop(1, theme.rockDark);
      fillAndInk(ctx, ag, ink, 1.4);
      drawCrossHatch(ctx, 78, 56, 28, 54, 5.5, 0.22, ink);
      if (biomeKey === 'snow') {
        polyPath(ctx, [[34, 48], [54, 24], [78, 26], [94, 48], [76, 40], [54, 40]]);
        fillAndInk(ctx, '#eef6fb', rgba(ink, 0.35), 0.8);
      }
      drawTerrainBlendSkirt(ctx, 64, baseY + 2, 110, 72, theme, seed + 75, { reachPct: 0.26, intensity: 0.88 });
      drawForegroundGroundWrap(ctx, 64, baseY + 2, 104, theme, seed + 76, { density: 1.0 });
      break;
    }

    case 'sunken_shrine': {
      drawGroundApron(ctx, 64, baseY - 1, 48, 15, theme, seed, { tufts: true, pebbles: true, intensity: 0.85 });
      drawIsoBox(ctx, 64, baseY + 1, 30, 26, 10, theme.ruinDark, ink, 1.15, theme.ruinBase, { grounded: true, biome: theme, seed });
      for (const px of [44, 80]) {
        drawIsoBox(ctx, px, baseY - 8, 7, 7, 38, theme.ruinBase, ink, 1.0, theme.ruinLight);
      }
      const gg = ctx.createRadialGradient(64, 76, 2, 64, 76, 20);
      gg.addColorStop(0, theme.glowColor); gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(64, 76, 20, 0, Math.PI * 2); ctx.fill();
      polyPath(ctx, [[64, 62], [72, 76], [64, 90], [56, 76]]);
      fillAndInk(ctx, theme.glowColor, ink, 1.1);
      // Curved eastern-gothic stone roof
      polyPath(ctx, [[28, 58], [46, 44], [64, 30], [82, 44], [100, 58], [86, 62], [64, 44], [42, 62]]);
      const rg = ctx.createLinearGradient(28, 30, 100, 62);
      rg.addColorStop(0, theme.ruinLight); rg.addColorStop(1, theme.ruinDark);
      fillAndInk(ctx, rg, ink, 1.3);
      if (biomeKey !== 'lava' && biomeKey !== 'sand') {
        drawFoliageCluster(ctx, 42, 54, 13, 7, { light: theme.foliageLight, base: theme.mossColor, dark: theme.foliageDark, ink }, seed + 31, 5);
      }
      drawForegroundGroundWrap(ctx, 64, baseY + 2, 86, theme, seed + 79, { density: 1.0 });
      break;
    }

    case 'standing_stones': {
      drawGroundApron(ctx, 64, baseY - 2, 48, 15, theme, seed, { tufts: true, pebbles: true, intensity: 0.8 });
      const stones = [
        { x: 38, w: 16, h: 48, tilt: -0.1 },
        { x: 64, w: 20, h: 68, tilt: 0.03 },
        { x: 90, w: 16, h: 44, tilt: 0.12 },
      ];
      for (let i = 0; i < stones.length; i++) {
        const st = stones[i];
        ctx.save();
        ctx.translate(st.x, baseY - 4);
        ctx.rotate(st.tilt);
        polyPath(ctx, [[-st.w * 0.5, 4], [-st.w * 0.44, -st.h + 10], [0, -st.h], [st.w * 0.42, -st.h + 12], [st.w * 0.5, 4]]);
        const sg = ctx.createLinearGradient(-st.w * 0.5, -st.h, st.w * 0.5, 4);
        sg.addColorStop(0, theme.ruinLight); sg.addColorStop(0.55, theme.ruinBase); sg.addColorStop(1, theme.ruinDark);
        fillAndInk(ctx, sg, ink, 1.3);
        ctx.strokeStyle = theme.glowColor; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(0, -st.h + 16); ctx.lineTo(0, -14); ctx.moveTo(-4, -st.h + 26); ctx.lineTo(4, -st.h + 32); ctx.stroke();
        ctx.restore();
      }
      drawTerrainBlendSkirt(ctx, 64, baseY + 1, 92, 54, theme, seed + 81, { reachPct: 0.24, intensity: 0.78 });
      drawForegroundGroundWrap(ctx, 64, baseY + 1, 92, theme, seed + 82, { density: 0.95 });
      break;
    }

    case 'boulder': {
      drawGroundApron(ctx, 64, baseY - 2, 48, 14, theme, seed, { tufts: true, pebbles: true, intensity: 0.78 });
      drawRockCrag(ctx, 40, baseY, 44, 34, theme, seed + 1);
      drawRockCrag(ctx, 84, baseY, 42, 28, theme, seed + 2);
      drawRockCrag(ctx, 62, baseY - 2, 54, 44, theme, seed + 3);
      if (biomeKey !== 'lava' && biomeKey !== 'sand') {
        drawFoliageCluster(ctx, 58, baseY - 28, 15, 6, { light: theme.foliageLight, base: theme.mossColor, dark: theme.foliageDark, ink }, seed + 7, 5);
      }
      drawTerrainBlendSkirt(ctx, 64, baseY + 2, 96, 44, theme, seed + 85, { reachPct: 0.28, intensity: 0.88 });
      drawForegroundGroundWrap(ctx, 64, baseY + 2, 92, theme, seed + 86, { density: 0.95 });
      break;
    }

    case 'fallen_log': {
      drawGroundApron(ctx, 64, baseY - 6, 52, 16, theme, seed, { tufts: true, intensity: 0.72 });
      ctx.save();
      ctx.translate(64, baseY - 12);
      ctx.rotate(-0.14);
      drawRoundedRect(ctx, -42, -11, 84, 22, 9);
      const lg = ctx.createLinearGradient(0, -11, 0, 11);
      lg.addColorStop(0, '#855c38'); lg.addColorStop(0.55, '#52341d'); lg.addColorStop(1, '#26170c');
      fillAndInk(ctx, lg, ink, 1.35);
      ctx.beginPath(); ctx.ellipse(-38, 0, 8, 10.5, 0, 0, Math.PI * 2); fillAndInk(ctx, '#9c7852', ink, 1.1);
      ctx.beginPath(); ctx.ellipse(-38, 0, 4.5, 6.5, 0, 0, Math.PI * 2); ctx.fillStyle = '#24160c'; ctx.fill();
      if (biomeKey !== 'lava' && biomeKey !== 'sand') {
        drawFoliageCluster(ctx, 4, -9, 20, 7, { light: theme.foliageLight, base: theme.mossColor, dark: theme.foliageDark, ink }, seed + 19, 6);
      }
      ctx.restore();
      break;
    }

    case 'ice_arch': {
      drawGroundApron(ctx, 64, baseY - 2, 54, 15, theme, seed, { pebbles: true, intensity: 0.65 });
      polyPath(ctx, [[18, baseY], [28, 52], [44, 28], [64, 18], [86, 30], [100, 52], [110, baseY], [86, baseY], [78, 58], [64, 46], [50, 58], [42, baseY]]);
      const ig = ctx.createLinearGradient(22, 18, 106, baseY);
      ig.addColorStop(0, '#f4fbff'); ig.addColorStop(0.38, '#95d5ed'); ig.addColorStop(0.75, '#4c94b8'); ig.addColorStop(1, '#2b5f7d');
      fillAndInk(ctx, ig, '#173447', 1.35);
      // Crystalline highlight facets
      polyPath(ctx, [[34, 56], [44, 28], [64, 18], [56, 48]]);
      ctx.fillStyle = 'rgba(255,255,255,0.34)'; ctx.fill();
      for (const ix of [48, 58, 70, 80]) {
        polyPath(ctx, [[ix - 3, 48], [ix + 3, 48], [ix, 62 + rng() * 10]]);
        fillAndInk(ctx, '#e2f6ff', '#275c78', 0.85);
      }
      drawTerrainBlendSkirt(ctx, 64, baseY + 2, 108, 68, theme, seed + 89, { reachPct: 0.26, intensity: 0.88 });
      drawForegroundGroundWrap(ctx, 64, baseY + 2, 104, theme, seed + 90, { density: 1.0 });
      break;
    }

    case 'desert_mesa': {
      drawGroundApron(ctx, 64, baseY - 2, 56, 15, theme, seed, { pebbles: true, intensity: 0.78 });
      // Irregular wind-carved sandstone arch piers & stepped plateau
      const mr = mulberry32(seed + 71);
      const mesaPts: Array<[number, number]> = [
        [15, baseY], [21, baseY - 28], [26, 58], [31, 41], [44, 38], [66, 36],
        [88, 39], [99, 43], [103, 62], [109, baseY - 24], [113, baseY],
        [86, baseY], [82, 82], [75, 67], [64, 65], [53, 68], [47, 84], [43, baseY],
      ];
      polyPath(ctx, mesaPts);
      const dg = ctx.createLinearGradient(16, 36, 112, baseY);
      dg.addColorStop(0, '#f0c282'); dg.addColorStop(0.5, '#b8763e'); dg.addColorStop(1, mixHex('#61381c', '#321c2a', 0.35));
      fillAndInk(ctx, dg, ink, 1.3);

      // Cool deep umber-violet underside arch & right pier shadow
      polyPath(ctx, [[47, 84], [53, 68], [64, 65], [75, 67], [82, 82], [86, baseY], [98, baseY], [91, 60], [64, 58], [44, 66]]);
      ctx.fillStyle = rgba('#361f28', 0.44);
      ctx.fill();
      // Right cliff shadow plane
      polyPath(ctx, [[82, 39], [99, 43], [103, 62], [109, baseY - 24], [113, baseY], [86, baseY], [82, 82], [75, 67]]);
      ctx.fillStyle = rgba('#3d2128', 0.34);
      ctx.fill();

      // Organic wind-eroded horizontal strata cracks
      ctx.strokeStyle = rgba('#4f2a16', 0.44); ctx.lineWidth = 1.1;
      for (const sy of [50, 59, 74, 88, 99]) {
        const yOff = (mr() - 0.5) * 2.5;
        ctx.beginPath();
        ctx.moveTo(22 + (sy > 65 ? 0 : 8), sy + yOff);
        ctx.quadraticCurveTo(64, sy - yOff * 0.8, 104 - (sy > 65 ? 0 : 6), sy - 2 + yOff);
        ctx.stroke();
      }
      // Stepped sunlit plateau cap
      polyPath(ctx, [[31, 41], [44, 38], [66, 36], [88, 39], [99, 43], [88, 45], [64, 41], [38, 44]]);
      fillAndInk(ctx, '#f5d29d', rgba(ink, 0.42), 0.85);
      // Base sandstone talus rubble
      for (let k = 0; k < 5; k++) {
        const tx = 18 + mr() * 92;
        if (tx > 48 && tx < 80) continue;
        ctx.fillStyle = k % 2 === 0 ? '#d9a468' : '#734424';
        ctx.strokeStyle = rgba(ink, 0.65); ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.ellipse(tx, baseY - 1 + mr() * 2, 3.0 + mr() * 3.0, 1.8 + mr() * 1.4, (mr() - 0.5) * 0.4, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
      drawTerrainBlendSkirt(ctx, 64, baseY + 2, 114, 72, theme, seed + 93, { reachPct: 0.3, intensity: 0.92 });
      drawForegroundGroundWrap(ctx, 64, baseY + 2, 108, theme, seed + 94, { density: 1.0 });
      break;
    }

    case 'cavern_fungi': {
      drawGroundApron(ctx, 64, baseY - 2, 46, 14, theme, seed, { pebbles: true, intensity: 0.74 });
      const caps = [
        { x: 40, y: baseY - 6, h: 36, r: 17, col: '#4fd1c5' },
        { x: 86, y: baseY - 4, h: 30, r: 15, col: '#a870f0' },
        { x: 64, y: baseY - 2, h: 52, r: 24, col: '#5eead4' },
      ];
      for (const c of caps) {
        const g = ctx.createRadialGradient(c.x, c.y - c.h, 2, c.x, c.y - c.h, c.r * 1.5);
        g.addColorStop(0, rgba(c.col, 0.35)); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(c.x, c.y - c.h, c.r * 1.5, 0, Math.PI * 2); ctx.fill();
        polyPath(ctx, [[c.x - 5, c.y], [c.x - 3, c.y - c.h], [c.x + 3, c.y - c.h], [c.x + 5, c.y]]);
        fillAndInk(ctx, '#b8b0a8', ink, 1.1);
        ctx.beginPath();
        ctx.moveTo(c.x - c.r, c.y - c.h + 4);
        ctx.quadraticCurveTo(c.x, c.y - c.h - c.r * 0.9, c.x + c.r, c.y - c.h + 4);
        ctx.quadraticCurveTo(c.x, c.y - c.h + 10, c.x - c.r, c.y - c.h + 4);
        ctx.closePath();
        fillAndInk(ctx, c.col, ink, 1.25);
      }
      break;
    }

    case 'stalagmite': {
      drawGroundApron(ctx, 64, baseY - 2, 44, 14, theme, seed, { pebbles: true, intensity: 0.72 });
      drawRockCrag(ctx, 44, baseY - 2, 26, 54, theme, seed + 1, { sharp: true });
      drawRockCrag(ctx, 84, baseY - 2, 24, 48, theme, seed + 2, { sharp: true });
      drawRockCrag(ctx, 64, baseY, 32, 78, theme, seed + 3, { sharp: true });
      drawTerrainBlendSkirt(ctx, 64, baseY + 2, 84, 58, theme, seed + 97, { reachPct: 0.26, intensity: 0.86 });
      drawForegroundGroundWrap(ctx, 64, baseY + 2, 82, theme, seed + 98, { density: 0.9 });
      break;
    }

    case 'bone_cairn': {
      // Dark earth mound strewn with sculpted skulls, curved ribcage & broken rusted blade
      drawGroundApron(ctx, 64, baseY - 2, 48, 14, theme, seed, { pebbles: true, intensity: 0.8 });
      ctx.beginPath();
      ctx.moveTo(26, baseY);
      ctx.quadraticCurveTo(46, baseY - 34, 64, baseY - 32);
      ctx.quadraticCurveTo(84, baseY - 30, 102, baseY);
      ctx.closePath();
      const mg = ctx.createLinearGradient(34, baseY - 34, 96, baseY);
      mg.addColorStop(0, theme.rockBase); mg.addColorStop(1, theme.rockDark);
      fillAndInk(ctx, mg, ink, 1.25);

      // Curved yellowing rib bones sticking out
      ctx.strokeStyle = '#c4baa6'; ctx.lineWidth = 2.8;
      for (const [rx, ry, dx, dy] of [[40, baseY - 12, -10, -18], [46, baseY - 16, -6, -24], [84, baseY - 12, 10, -18], [78, baseY - 16, 6, -22]]) {
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.quadraticCurveTo(rx + dx * 0.2, ry + dy * 0.8, rx + dx, ry + dy); ctx.stroke();
      }
      // Rusting sword planted into the cairn
      ctx.strokeStyle = ink; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(64, baseY - 26); ctx.lineTo(72, baseY - 78); ctx.stroke();
      ctx.strokeStyle = '#857c75'; ctx.lineWidth = 2.6; ctx.stroke();
      ctx.strokeStyle = '#5c4a38'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(62, baseY - 62); ctx.lineTo(80, baseY - 64); ctx.stroke();

      // Sculpted craniums with cheekbones & hollow eye sockets
      const drawSkull = (sx: number, sy: number, r: number, tilt: number) => {
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(tilt);
        polyPath(ctx, [[-r * 0.9, -r * 0.2], [-r * 0.7, -r], [0, -r * 1.15], [r * 0.7, -r], [r * 0.9, -r * 0.2], [r * 0.55, r * 0.55], [r * 0.35, r * 0.85], [-r * 0.35, r * 0.85], [-r * 0.55, r * 0.55]]);
        const skg = ctx.createRadialGradient(-r * 0.3, -r * 0.5, 1, 0, 0, r * 1.2);
        skg.addColorStop(0, '#ebe3d0'); skg.addColorStop(0.65, '#bdb39e'); skg.addColorStop(1, '#7a7263');
        fillAndInk(ctx, skg, ink, 1.0);
        ctx.fillStyle = '#1a1216';
        ctx.beginPath(); ctx.ellipse(-r * 0.32, -r * 0.1, r * 0.22, r * 0.25, 0.2, 0, Math.PI * 2);
        ctx.ellipse(r * 0.32, -r * 0.1, r * 0.22, r * 0.25, -0.2, 0, Math.PI * 2); ctx.fill();
        polyPath(ctx, [[-1.1, r * 0.3], [0, r * 0.08], [1.1, r * 0.3]]); ctx.fill();
        ctx.restore();
      };
      drawSkull(48, baseY - 12, 7.5, -0.22);
      drawSkull(80, baseY - 11, 7.2, 0.24);
      drawSkull(63, baseY - 22, 8.2, -0.06);
      break;
    }

    case 'reef': {
      drawContactShadow(ctx, 64, baseY - 8, 46, 15, 0.35, '#0c232e');
      ctx.strokeStyle = 'rgba(220, 248, 255, 0.72)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(64, baseY - 12, 40, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      drawRockCrag(ctx, 48, baseY - 12, 34, 42, theme, seed + 1, { sharp: true });
      drawRockCrag(ctx, 78, baseY - 10, 32, 54, theme, seed + 2, { sharp: true });
      break;
    }

    case 'crater':
    default: {
      drawGroundApron(ctx, 64, baseY - 10, 48, 20, theme, seed, { pebbles: true, intensity: 0.7 });
      ctx.beginPath();
      ctx.ellipse(64, baseY - 16, 38, 17, 0, 0, Math.PI * 2);
      fillAndInk(ctx, theme.rockBase, ink, 1.8);
      const cg = ctx.createRadialGradient(64, baseY - 16, 3, 64, baseY - 16, 26);
      if (biomeKey === 'lava') {
        cg.addColorStop(0, '#ffe073');
        cg.addColorStop(0.5, '#ff5c1c');
        cg.addColorStop(1, '#3b1008');
      } else if (biomeKey === 'snow') {
        cg.addColorStop(0, '#d8f4ff');
        cg.addColorStop(0.55, '#6cb8db');
        cg.addColorStop(1, '#26526e');
      } else {
        cg.addColorStop(0, '#120e12');
        cg.addColorStop(0.7, '#29201c');
        cg.addColorStop(1, theme.rockDark);
      }
      ctx.beginPath();
      ctx.ellipse(64, baseY - 15, 27, 11, 0, 0, Math.PI * 2);
      fillAndInk(ctx, cg, ink, 1.2);
      break;
    }
  }

  applySubtleGrain(ctx, S, S, seed + 99, 0.04);
  return canvas;
}

// -----------------------------------------------------------------------------
// Ground Decor Props (96x96 logical @ dpr=2, passable non-blocking micro-art)
// -----------------------------------------------------------------------------

export function renderProceduralDecor(
  kind: MapDecorKind,
  biomeKey: string,
  variant = 0,
): HTMLCanvasElement {
  const S = 96;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  const theme = resolveBiomeTheme(biomeKey);
  const v = ((variant % 3) + 3) % 3;
  const seed = hashStr(`dec:${kind}:${theme.key}:${v}`);
  const rng = mulberry32(seed);
  const ink = theme.inkColor;

  switch (kind) {
    case 'ancient_stones': {
      // FIXED: Organic sunken broken flagstones blended into surrounding ground (NO floating 3x3 square grid!)
      drawGroundApron(ctx, 48, 52, 34, 18, theme, seed, { pebbles: false, tufts: true, intensity: 0.55 });
      const count = 4 + v;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + rng() * 0.6;
        const d = i === 0 ? 0 : 12 + rng() * 14;
        const sx = 48 + Math.cos(a) * d;
        const sy = 52 + Math.sin(a) * d * 0.56;
        const rx = 7 + rng() * 6;
        const ry = 4.2 + rng() * 3;
        const rot = (rng() - 0.5) * 0.8;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(rot);
        polyPath(ctx, [
          [-rx, -ry * 0.3],
          [-rx * 0.5, -ry],
          [rx * 0.6, -ry * 0.85],
          [rx, ry * 0.1],
          [rx * 0.55, ry],
          [-rx * 0.65, ry * 0.85],
        ]);
        fillAndInk(
          ctx,
          i % 2 === 0 ? mixHex(theme.ruinBase, theme.groundBase, 0.25) : mixHex(theme.ruinLight, theme.groundBase, 0.28),
          rgba(ink, 0.58),
          1.1,
        );
        ctx.restore();
      }
      // Creeping moss / grass blades between sunken stone seams
      if (biomeKey !== 'lava' && biomeKey !== 'sand') {
        for (let i = 0; i < 6; i++) {
          const tx = 30 + rng() * 36;
          const ty = 42 + rng() * 20;
          ctx.strokeStyle = rgba(theme.foliageLight, 0.72);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.quadraticCurveTo(tx - 2, ty - 5, tx - 4, ty - 8);
          ctx.stroke();
        }
      }
      break;
    }

    case 'hedge_shrub': {
      // FIXED: Organic wild biome thicket / bramble / fern cluster (NO manicured rectangular hedges!)
      drawGroundApron(ctx, 48, 60, 28, 12, theme, seed, { pebbles: false, tufts: true, intensity: 0.62 });
      const berry =
        biomeKey === 'grass'
          ? v === 0 ? '#d96b6b' : '#f2df74'
          : biomeKey === 'cursed'
            ? '#5ef0bd'
            : biomeKey === 'rough'
              ? '#b876a8'
              : undefined;
      drawFoliageCluster(ctx, 36, 54, 15, 11, { light: theme.foliageLight, base: theme.foliageBase, dark: theme.foliageDark, ink, accent: berry }, seed + 1, 7);
      drawFoliageCluster(ctx, 59, 55, 14, 10, { light: theme.foliageLight, base: theme.foliageBase, dark: theme.foliageDark, ink }, seed + 2, 6);
      drawFoliageCluster(ctx, 48, 48, 17, 12, { light: theme.foliageLight, base: theme.foliageBase, dark: theme.foliageDark, ink, accent: berry }, seed + 3, 8);
      break;
    }

    case 'roadside_marker': {
      // Enhanced biome-matched wayside lantern / iron gothic brazier post / snow cairn
      drawGroundApron(ctx, 48, 68, 18, 8, theme, seed, { pebbles: true, intensity: 0.68 });
      // Stone footing
      drawRoundedRect(ctx, 39, 60, 18, 9, 2);
      fillAndInk(ctx, theme.ruinBase, ink, 1.4);
      // Curved iron/wooden post
      const isGothic = biomeKey === 'cursed' || biomeKey === 'dirt' || biomeKey === 'lava';
      ctx.strokeStyle = isGothic ? '#242029' : '#5e3d24';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(48, 62);
      ctx.lineTo(48, 28);
      ctx.quadraticCurveTo(48, 20, 58, 22);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Hanging lantern glow
      const gg = ctx.createRadialGradient(59, 32, 2, 59, 32, 16);
      gg.addColorStop(0, rgba(theme.glowColor, 0.85));
      gg.addColorStop(0.5, rgba(theme.glowColor, 0.28));
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(59, 32, 16, 0, Math.PI * 2);
      ctx.fill();
      polyPath(ctx, [[55, 27], [63, 27], [61, 36], [57, 36]]);
      fillAndInk(ctx, theme.glowColor, ink, 1.3);
      break;
    }

    case 'battle_relic': {
      // Subtle weathered battlefield remains (muted patina, grounded — no garish red spam)
      drawGroundApron(ctx, 48, 60, 24, 10, theme, seed, { tufts: true, pebbles: true, intensity: 0.65 });
      if (v === 0) {
        // Leaning rusted sword & mossy heater shield
        polyPath(ctx, [[34, 62], [38, 44], [52, 46], [48, 62], [41, 66]]);
        fillAndInk(ctx, '#6e6456', ink, 1.4);
        ctx.strokeStyle = '#9aa1a8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(60, 62);
        ctx.lineTo(52, 32);
        ctx.stroke();
        ctx.strokeStyle = '#5c4028';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(47, 38);
        ctx.lineTo(58, 35);
        ctx.stroke();
      } else if (v === 1) {
        // Half-buried cracked wagon wheel
        ctx.strokeStyle = ink;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(48, 60, 14, Math.PI, 0);
        ctx.stroke();
        ctx.strokeStyle = '#6e4f32';
        ctx.lineWidth = 3;
        ctx.stroke();
        for (let a = 0.3; a < Math.PI; a += 0.65) {
          ctx.beginPath();
          ctx.moveTo(48, 60);
          ctx.lineTo(48 - Math.cos(a) * 14, 60 - Math.sin(a) * 14);
          ctx.stroke();
        }
      } else {
        // Weathered helm & snapped spear
        ctx.beginPath();
        ctx.arc(46, 56, 8, Math.PI, 0);
        ctx.lineTo(54, 62);
        ctx.lineTo(38, 62);
        ctx.closePath();
        fillAndInk(ctx, '#737980', ink, 1.4);
        ctx.strokeStyle = '#523822';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(30, 66);
        ctx.lineTo(70, 50);
        ctx.stroke();
      }
      break;
    }

    case 'meadow_flora':
    case 'flowers_bed': {
      drawGroundApron(ctx, 48, 60, 26, 11, theme, seed, { pebbles: false, tufts: true, intensity: 0.45 });
      const petals =
        kind === 'flowers_bed'
          ? ['#f5df78', '#e8a2b5', '#b8d8f7', '#ffffff']
          : ['#e8d482', '#d4d9bf'];
      for (let i = 0; i < (kind === 'flowers_bed' ? 9 : 6); i++) {
        const fx = 28 + rng() * 40;
        const fy = 46 + rng() * 18;
        ctx.strokeStyle = theme.foliageBase;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(fx, fy + 6);
        ctx.quadraticCurveTo(fx - 2, fy + 2, fx, fy);
        ctx.stroke();
        ctx.fillStyle = petals[i % petals.length];
        ctx.beginPath();
        ctx.arc(fx, fy, 2.2 + rng() * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'swamp_reeds': {
      drawGroundApron(ctx, 48, 64, 24, 9, theme, seed, { pebbles: false, intensity: 0.55 });
      for (let i = 0; i < 6; i++) {
        const rx = 32 + i * 6.4 + (rng() - 0.5) * 3;
        const h = 18 + rng() * 14;
        ctx.strokeStyle = theme.foliageLight;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(rx, 66);
        ctx.quadraticCurveTo(rx + (rng() - 0.5) * 8, 66 - h * 0.5, rx + (rng() - 0.5) * 6, 66 - h);
        ctx.stroke();
        if (i % 2 === 0) {
          ctx.fillStyle = '#5c3c24';
          ctx.beginPath();
          ctx.ellipse(rx + (rng() - 0.5) * 3, 66 - h * 0.72, 2.1, 5.2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'snow_scrub':
    case 'pine_sapling': {
      drawGroundApron(ctx, 48, 66, 22, 9, theme, seed, { pebbles: false, intensity: 0.5 });
      drawPineTree(ctx, 38, 64, 0.44, theme, seed + 1, biomeKey === 'snow');
      drawPineTree(ctx, 56, 66, 0.52, theme, seed + 2, biomeKey === 'snow');
      break;
    }

    case 'snow_drift': {
      ctx.beginPath();
      ctx.ellipse(48, 56, 28, 11, -0.1, 0, Math.PI * 2);
      const sg = ctx.createLinearGradient(24, 46, 72, 66);
      sg.addColorStop(0, '#f5fafe');
      sg.addColorStop(0.65, '#d1e0eb');
      sg.addColorStop(1, '#9ab2c4');
      fillAndInk(ctx, sg, rgba(theme.inkColor, 0.35), 1.0);
      break;
    }

    case 'crystal_outcrop': {
      drawGroundApron(ctx, 48, 66, 22, 9, theme, seed, { pebbles: true, intensity: 0.65 });
      const col = biomeKey === 'snow' ? '#7cd4f5' : '#58e3d6';
      for (const [cx, h, a] of [[38, 18, -0.3], [58, 16, 0.32], [48, 28, 0.04]]) {
        ctx.save();
        ctx.translate(cx, 66);
        ctx.rotate(a);
        polyPath(ctx, [[-4.5, 0], [-2.5, -h * 0.72], [0, -h], [2.8, -h * 0.7], [4.5, 0]]);
        fillAndInk(ctx, col, ink, 1.3);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        polyPath(ctx, [[-2, -1], [0, -h], [0.5, -1]]);
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    case 'dead_stump': {
      drawGroundApron(ctx, 48, 64, 22, 9, theme, seed, { tufts: true, intensity: 0.62 });
      polyPath(ctx, [[34, 66], [39, 48], [57, 48], [62, 66], [53, 64], [48, 67], [42, 64]]);
      fillAndInk(ctx, '#5e432c', ink, 1.5);
      ctx.beginPath();
      ctx.ellipse(48, 48, 9, 4.5, 0, 0, Math.PI * 2);
      fillAndInk(ctx, '#9c7d5a', ink, 1.2);
      break;
    }

    case 'sand_scrub': {
      drawGroundApron(ctx, 48, 64, 22, 9, theme, seed, { pebbles: true, intensity: 0.55 });
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI * 0.1 - (i / 5) * Math.PI * 0.8;
        ctx.strokeStyle = i % 2 === 0 ? '#788a3e' : '#57692c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(48, 62);
        ctx.quadraticCurveTo(48 + Math.cos(a) * 14, 52, 48 + Math.cos(a) * 22, 60 + Math.sin(a) * 16);
        ctx.stroke();
      }
      break;
    }

    case 'lava_vent': {
      drawGroundApron(ctx, 48, 62, 24, 10, theme, seed, { pebbles: true, intensity: 0.72 });
      polyPath(ctx, [[32, 64], [41, 46], [55, 46], [64, 64]]);
      fillAndInk(ctx, theme.rockBase, ink, 1.5);
      ctx.fillStyle = '#ff7b24';
      ctx.beginPath();
      ctx.ellipse(48, 46, 6.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe173';
      ctx.beginPath();
      ctx.ellipse(48, 46, 3.2, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    // NEW DECOR #1: Fairy / marsh mushroom ring
    case 'mushroom_ring': {
      drawGroundApron(ctx, 48, 56, 26, 12, theme, seed, { pebbles: false, tufts: true, intensity: 0.45 });
      const capCol =
        biomeKey === 'cursed' || biomeKey === 'subterranean'
          ? '#58e3d6'
          : biomeKey === 'swamp'
            ? '#b8cc52'
            : '#c95c4b';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const mx = 48 + Math.cos(a) * 18;
        const my = 56 + Math.sin(a) * 9;
        ctx.fillStyle = '#dcd4c4';
        ctx.fillRect(mx - 1.4, my - 5, 2.8, 6);
        ctx.beginPath();
        ctx.arc(mx, my - 5, 4.2, Math.PI, 0);
        ctx.closePath();
        fillAndInk(ctx, capCol, ink, 1.0);
      }
      break;
    }

    // NEW DECOR #2: Weathered trail pebble cairn
    case 'pebble_cairn': {
      drawGroundApron(ctx, 48, 64, 20, 8, theme, seed, { pebbles: true, intensity: 0.58 });
      for (const [ry, rw, rh] of [[60, 12, 5.5], [53, 9, 4.5], [47, 6.5, 3.5], [42, 4.2, 2.8]]) {
        ctx.beginPath();
        ctx.ellipse(48 + (rng() - 0.5) * 1.6, ry, rw, rh, 0, 0, Math.PI * 2);
        fillAndInk(ctx, ry === 60 ? theme.rockDark : theme.rockLight, ink, 1.2);
      }
      break;
    }

    // NEW DECOR #3: Subtle carpet of fallen autumn leaves / ash / pine needles / petals
    case 'fallen_leaves': {
      const cols =
        biomeKey === 'cursed'
          ? ['#3f594c', '#262f2b', '#4d6150']
          : biomeKey === 'lava'
            ? ['#4a3934', '#261e1c', '#994b28']
            : biomeKey === 'snow'
              ? ['#b6c9d9', '#6e8c8b', '#e8f1f5']
              : ['#a87439', '#c49b45', '#78572e'];
      for (let i = 0; i < 16; i++) {
        const lx = 22 + rng() * 52;
        const ly = 42 + rng() * 28;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rng() * Math.PI);
        ctx.fillStyle = rgba(cols[i % cols.length], 0.72);
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.8 + rng() * 2.5, 1.9 + rng() * 1.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    // NEW DECOR #4: Subtle organic cracked earth / cursed veins / frost fissures / magma seams
    case 'cracked_earth': {
      const lineCol =
        biomeKey === 'lava'
          ? '#ff7b24'
          : biomeKey === 'cursed'
            ? '#4fd1a5'
            : biomeKey === 'snow'
              ? '#7aa4bf'
              : shadeHex(theme.groundDark, 0.7);
      ctx.strokeStyle = rgba(lineCol, biomeKey === 'lava' ? 0.72 : 0.45);
      ctx.lineWidth = biomeKey === 'lava' ? 1.8 : 1.3;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + rng() * 0.5;
        ctx.beginPath();
        ctx.moveTo(48, 54);
        ctx.lineTo(48 + Math.cos(a) * 14, 54 + Math.sin(a) * 8);
        ctx.lineTo(48 + Math.cos(a + 0.35) * 26, 54 + Math.sin(a + 0.35) * 13);
        ctx.stroke();
      }
      break;
    }
  }

  applySubtleGrain(ctx, S, S, seed + 41, 0.035);
  return canvas;
}
