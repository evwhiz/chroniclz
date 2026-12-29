// =============================================================================
// Chroniclz Adventure Art — Hand-Inked Mounted Heroes & All 72 Creatures
// =============================================================================
// Pure Canvas2D painterly dark-fantasy miniature renderer inspired by classic
// HoMM III sprites (sculpted 3/4 anatomy, variable-weight dark-umber inkwork,
// warm top-left key light, cool slate-violet shadows, metallic plate gradients,
// layered wing feathers, heraldic barding, and glowing runeblades/auras).

import { PLAYER_COLOR_HEX, getFactionMeta, isCoreFaction } from '../../core/constants';
import type {
  CoreFactionId,
  FactionId,
  HeroClassId,
  PlayerColor,
} from '../../core/types';
import {
  applySubtleGrain,
  createArtCanvas,
  drawContactShadow,
  drawFoliageCluster,
  fillAndInk,
  hashStr,
  lerp,
  metallicGrad,
  mixHex,
  polyPath,
  rgba,
  shadeHex,
} from './painterlyCore';

// -----------------------------------------------------------------------------
// Mounted Adventure Map Heroes (All 10 Hero Classes + Faction Galleon)
// -----------------------------------------------------------------------------

interface HeroStyleSpec {
  steedCoat: string;
  steedDark: string;
  mane: string;
  barding: string;
  armor: string;
  armorShadow: string;
  cloak: string;
  trim: string;
  weapon: 'runeblade' | 'sword' | 'staff' | 'bow' | 'halberd' | 'scepter' | 'flameblade';
  glow?: string;
  hornedHelm?: boolean;
  hooded?: boolean;
  antlers?: boolean;
  shield?: boolean;
}

function getHeroStyle(
  faction: FactionId,
  heroClass: HeroClassId | undefined,
  playerColor: PlayerColor,
): HeroStyleSpec {
  const pc = PLAYER_COLOR_HEX[playerColor] ?? PLAYER_COLOR_HEX.blue;
  const vf: CoreFactionId = isCoreFaction(faction) ? faction : (getFactionMeta(faction).visualTemplate ?? 'castle');
  const cls =
    heroClass ??
    (vf === 'necropolis'
      ? 'death_knight'
      : vf === 'rampart'
        ? 'ranger'
        : vf === 'tower'
          ? 'wizard'
          : vf === 'inferno'
            ? 'demoniac'
            : 'knight');

  switch (cls) {
    case 'death_knight':
      return {
        steedCoat: '#3b3235',
        steedDark: '#1a1417',
        mane: '#211c1e',
        barding: '#38343d',
        armor: '#52525c',
        armorShadow: '#1f1e26',
        cloak: '#2a2233',
        trim: '#c99b38',
        weapon: 'runeblade',
        glow: '#42f5aa',
        hornedHelm: true,
        shield: true,
      };
    case 'necromancer':
      return {
        steedCoat: '#4d4a54',
        steedDark: '#1c1b24',
        mane: '#2c2936',
        barding: '#3d2252',
        armor: '#362345',
        armorShadow: '#180f21',
        cloak: '#241433',
        trim: '#52e0aa',
        weapon: 'staff',
        glow: '#52f0b5',
        hooded: true,
      };
    case 'cleric':
      return {
        steedCoat: '#e8e2d8',
        steedDark: '#8a8275',
        mane: '#f5efe6',
        barding: pc.primary,
        armor: '#e8e0cc',
        armorShadow: '#8c8066',
        cloak: '#e8e2d3',
        trim: '#eab842',
        weapon: 'staff',
        glow: '#ffe685',
        hooded: true,
      };
    case 'ranger':
      return {
        steedCoat: '#8c5e3a',
        steedDark: '#422814',
        mane: '#362010',
        barding: '#2f6134',
        armor: '#4e6e3e',
        armorShadow: '#23331c',
        cloak: '#28522d',
        trim: '#d9b54c',
        weapon: 'bow',
        hooded: true,
      };
    case 'druid':
      return {
        steedCoat: '#f0ece4',
        steedDark: '#8f887d',
        mane: '#dce3d1',
        barding: '#3b6b3a',
        armor: '#587846',
        armorShadow: '#27381f',
        cloak: '#2f5932',
        trim: '#d9c46c',
        weapon: 'staff',
        glow: '#9bf075',
        antlers: true,
      };
    case 'wizard':
      return {
        steedCoat: '#e6eef7',
        steedDark: '#7a8da6',
        mane: '#d4e2f0',
        barding: '#1f5e94',
        armor: '#3b73a8',
        armorShadow: '#1a3654',
        cloak: '#1a3f6e',
        trim: '#e0c05a',
        weapon: 'staff',
        glow: '#7cd8ff',
        hooded: true,
      };
    case 'alchemist':
      return {
        steedCoat: '#b0b8c2',
        steedDark: '#525b66',
        mane: '#e6ecf2',
        barding: '#385d80',
        armor: '#cbd4de',
        armorShadow: '#5e6b78',
        cloak: '#2f4e6e',
        trim: '#d9a441',
        weapon: 'halberd',
        glow: '#8ce2ff',
        shield: true,
      };
    case 'demoniac':
      return {
        steedCoat: '#4a2320',
        steedDark: '#1c0b0a',
        mane: '#ff6e24',
        barding: '#731e19',
        armor: '#572824',
        armorShadow: '#210e0d',
        cloak: '#591512',
        trim: '#e69838',
        weapon: 'flameblade',
        glow: '#ff7d24',
        hornedHelm: true,
        shield: true,
      };
    case 'heretic':
      return {
        steedCoat: '#3d2420',
        steedDark: '#170d0c',
        mane: '#d94d1e',
        barding: '#5c1818',
        armor: '#472222',
        armorShadow: '#1c0c0c',
        cloak: '#3d1212',
        trim: '#f08c2b',
        weapon: 'scepter',
        glow: '#ff8a2e',
        hornedHelm: true,
      };
    case 'knight':
    default:
      return {
        steedCoat: '#ebeef2',
        steedDark: '#8590a0',
        mane: '#d9cfb8',
        barding: '#264d8f',
        armor: '#3b6db0',
        armorShadow: '#1d365e',
        cloak: '#1f4482',
        trim: '#e3b848',
        weapon: 'sword',
        shield: true,
      };
  }
}

interface SteedOptions {
  coat: string;
  dark: string;
  mane: string;
  barding?: string;
  trim?: string;
  armor?: string;
  armorShadow?: string;
  armoredHead?: boolean;
  eyeColor?: string;
  emberHooves?: boolean;
  tailLockCount?: number;
  stride?: number;
  showHead?: boolean;
  showSaddle?: boolean;
  reins?: boolean;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
}

function drawCraftedSword(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  opts: {
    bladeLight?: string;
    bladeDark?: string;
    guard?: string;
    hilt?: string;
    glow?: string;
    width?: number;
    hiltLen?: number;
    curved?: boolean;
    ink?: string;
  } = {},
): void {
  const ink = opts.ink ?? '#171014';
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(8, Math.hypot(dx, dy));
  const angle = Math.atan2(dy, dx);
  const w = opts.width ?? 4.6;
  const hiltLen = opts.hiltLen ?? 12;

  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(angle);

  // Restrained magical edge aura (never a thick neon lightsaber!)
  if (opts.glow) {
    ctx.strokeStyle = rgba(opts.glow, 0.22);
    ctx.lineWidth = w * 2.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(4, 0);
    if (opts.curved) ctx.quadraticCurveTo(len * 0.55, -w * 1.4, len, -w * 0.4);
    else ctx.lineTo(len, 0);
    ctx.stroke();
    ctx.strokeStyle = rgba(opts.glow, 0.28);
    ctx.lineWidth = w * 1.3;
    ctx.stroke();
  }

  // Wrapped grip & pommel behind guard
  ctx.fillStyle = opts.hilt ?? '#452b1a';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.rect(-hiltLen, -1.7, hiltLen, 3.4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = opts.guard ?? '#d4a644';
  ctx.beginPath();
  ctx.arc(-hiltLen - 1.2, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tapered beveled blade (upper sunlit bevel + lower shadow bevel)
  const bLight = opts.bladeLight ?? '#edf2f7';
  const bDark = opts.bladeDark ?? '#657385';
  const midY = opts.curved ? -w * 0.9 : 0;
  const tipY = opts.curved ? -w * 0.25 : 0;

  // Upper bevel
  ctx.beginPath();
  ctx.moveTo(0, -w * 0.55);
  if (opts.curved) ctx.quadraticCurveTo(len * 0.55, midY - w * 0.65, len, tipY);
  else ctx.lineTo(len * 0.84, -w * 0.34);
  ctx.lineTo(len, tipY);
  if (opts.curved) ctx.quadraticCurveTo(len * 0.55, midY, 0, 0);
  else ctx.lineTo(0, 0);
  ctx.closePath();
  const ug = ctx.createLinearGradient(0, -w, len, 0);
  ug.addColorStop(0, mixHex(bLight, '#ffffff', 0.35));
  ug.addColorStop(0.65, opts.glow ? mixHex(bLight, opts.glow, 0.28) : bLight);
  ug.addColorStop(1, '#ffffff');
  ctx.fillStyle = ug;
  ctx.fill();

  // Lower shadow bevel
  ctx.beginPath();
  ctx.moveTo(0, 0);
  if (opts.curved) ctx.quadraticCurveTo(len * 0.55, midY, len, tipY);
  else ctx.lineTo(len, tipY);
  if (opts.curved) ctx.quadraticCurveTo(len * 0.58, midY + w * 0.72, 0, w * 0.62);
  else {
    ctx.lineTo(len * 0.84, w * 0.36);
    ctx.lineTo(0, w * 0.55);
  }
  ctx.closePath();
  ctx.fillStyle = opts.glow ? mixHex(bDark, opts.glow, 0.16) : bDark;
  ctx.fill();

  // Crisp outer ink outline around complete blade
  ctx.beginPath();
  ctx.moveTo(0, -w * 0.55);
  if (opts.curved) {
    ctx.quadraticCurveTo(len * 0.55, midY - w * 0.65, len, tipY);
    ctx.quadraticCurveTo(len * 0.58, midY + w * 0.72, 0, w * 0.62);
  } else {
    ctx.lineTo(len * 0.84, -w * 0.34);
    ctx.lineTo(len, tipY);
    ctx.lineTo(len * 0.84, w * 0.36);
    ctx.lineTo(0, w * 0.55);
  }
  ctx.closePath();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.05;
  ctx.stroke();

  // Slender central fuller & crisp metallic crossguard
  ctx.strokeStyle = opts.glow ? rgba(opts.glow, 0.78) : rgba(ink, 0.42);
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(2, 0);
  ctx.lineTo(len * 0.66, opts.curved ? midY * 0.72 : 0);
  ctx.stroke();

  polyPath(ctx, [
    [-1.4, -w * 1.48],
    [2.0, -w * 1.2],
    [2.4, 0],
    [2.0, w * 1.2],
    [-1.4, w * 1.48],
    [-2.4, 0],
  ]);
  fillAndInk(ctx, metallicGrad(ctx, -2, -w * 1.5, 3, w * 1.5, opts.guard ?? '#d4a644'), ink, 0.9);
  ctx.restore();
}

function drawTaperedLimb(
  ctx: CanvasRenderingContext2D,
  x0: number, y0: number, xm: number, ym: number, x1: number, y1: number,
  w0: number, w1: number, fill: string | CanvasGradient, ink: string,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const wm = (w0 + w1) * 0.54;
  ctx.beginPath();
  ctx.moveTo(x0 + nx * w0, y0 + ny * w0);
  ctx.quadraticCurveTo(xm + nx * wm * 1.06, ym + ny * wm * 1.06, x1 + nx * w1, y1 + ny * w1);
  ctx.lineTo(x1 - nx * w1, y1 - ny * w1);
  ctx.quadraticCurveTo(xm - nx * wm * 1.02, ym - ny * wm * 1.02, x0 - nx * w0, y0 - ny * w0);
  ctx.closePath();
  fillAndInk(ctx, fill, ink, 1.1);
}

function drawSculptedFace(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  skin: string,
  ink: string,
  eyeColor = '#1e1416',
  beardColor?: string,
): void {
  const rx = r;
  const ry = r * 1.18;
  const fg = ctx.createRadialGradient(cx - rx * 0.3, cy - ry * 0.3, 0.5, cx, cy, ry * 1.2);
  fg.addColorStop(0, mixHex(skin, '#fff6e8', 0.28));
  fg.addColorStop(0.65, skin);
  fg.addColorStop(1, shadeHex(skin, 0.56));
  ctx.beginPath();
  ctx.moveTo(cx - rx, cy - ry * 0.25);
  ctx.quadraticCurveTo(cx - rx * 0.9, cy - ry, cx, cy - ry);
  ctx.quadraticCurveTo(cx + rx * 0.9, cy - ry, cx + rx, cy - ry * 0.25);
  ctx.lineTo(cx + rx * 0.72, cy + ry * 0.52);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx - rx * 0.72, cy + ry * 0.52);
  ctx.closePath();
  fillAndInk(ctx, fg, ink, 1.0);

  if (beardColor) {
    polyPath(ctx, [
      [cx - rx * 0.72, cy + ry * 0.22],
      [cx - rx * 0.45, cy + ry * 0.96],
      [cx, cy + ry * 1.18],
      [cx + rx * 0.45, cy + ry * 0.96],
      [cx + rx * 0.72, cy + ry * 0.22],
    ]);
    fillAndInk(ctx, beardColor, ink, 0.85);
  }
  // Brow shadow & eyes
  ctx.strokeStyle = rgba(ink, 0.58);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.55, cy - ry * 0.22);
  ctx.lineTo(cx - rx * 0.14, cy - ry * 0.1);
  ctx.moveTo(cx + rx * 0.55, cy - ry * 0.22);
  ctx.lineTo(cx + rx * 0.14, cy - ry * 0.1);
  ctx.stroke();
  ctx.fillStyle = eyeColor;
  ctx.beginPath();
  ctx.arc(cx - rx * 0.34, cy - ry * 0.04, 1.15, 0, Math.PI * 2);
  ctx.arc(cx + rx * 0.34, cy - ry * 0.04, 1.15, 0, Math.PI * 2);
  ctx.fill();
  // Subtle nose bridge highlight
  ctx.strokeStyle = rgba('#fff5e0', 0.42);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry * 0.12);
  ctx.lineTo(cx - 0.3, cy + ry * 0.25);
  ctx.stroke();
}

function drawSteedBase(
  ctx: CanvasRenderingContext2D,
  opts: SteedOptions,
  ink: string,
): void {
  const stride = opts.stride ?? 0;
  const showHead = opts.showHead !== false;
  const sc = opts.scale ?? 1;
  ctx.save();
  if (opts.offsetX || opts.offsetY || sc !== 1) {
    ctx.translate(opts.offsetX ?? 0, opts.offsetY ?? 0);
    ctx.scale(sc, sc);
  }

  // Flowing sculpted multi-strand tail
  const tailG = ctx.createLinearGradient(12, 58, 38, 102);
  tailG.addColorStop(0, mixHex(opts.mane, '#fff0d6', 0.22));
  tailG.addColorStop(0.5, opts.mane);
  tailG.addColorStop(1, shadeHex(opts.mane, 0.42));
  ctx.beginPath();
  ctx.moveTo(35, 61);
  ctx.bezierCurveTo(17, 60, 10, 82, 16, 100);
  ctx.quadraticCurveTo(21, 92, 23, 99);
  ctx.quadraticCurveTo(28, 88, 31, 95);
  ctx.quadraticCurveTo(37, 80, 38, 66);
  ctx.closePath();
  fillAndInk(ctx, tailG, ink, 1.15);
  ctx.strokeStyle = rgba(ink, 0.35);
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(32, 65);
  ctx.bezierCurveTo(21, 74, 19, 86, 20, 96);
  ctx.moveTo(34, 67);
  ctx.bezierCurveTo(26, 75, 25, 86, 27, 94);
  ctx.stroke();

  const drawHorseLeg = (
    hx: number, hy: number, kx: number, ky: number, fx: number, fy: number, wTop: number, shade: number,
  ) => {
    const col = shade < 1 ? mixHex(shadeHex(opts.coat, shade), '#1f1829', 0.26) : opts.coat;
    const hi = shade < 1 ? col : mixHex(opts.coat, '#fff2dc', 0.26);
    const dk = shadeHex(col, 0.54);
    const lg = ctx.createLinearGradient(hx - 6, hy, fx + 4, fy);
    lg.addColorStop(0, hi);
    lg.addColorStop(0.55, col);
    lg.addColorStop(1, dk);
    drawTaperedLimb(ctx, hx, hy, kx, ky, fx, fy - 2, wTop, 3.0, lg, ink);
    // Fetlock hair tuft
    polyPath(ctx, [[fx - 3.6, fy - 6], [fx - 5.2, fy - 1], [fx + 3.2, fy - 2]]);
    ctx.fillStyle = shade < 1 ? shadeHex(opts.mane, 0.65) : opts.mane;
    ctx.fill();
    // Angled hoof + horseshoe glint
    polyPath(ctx, [[fx - 3.4, fy - 2.6], [fx + 3.4, fy - 2.6], [fx + 5.2, fy + 3.5], [fx - 3.8, fy + 3.5]]);
    fillAndInk(ctx, opts.emberHooves ? '#3d1c14' : '#241b1a', ink, 0.95);
    ctx.strokeStyle = opts.emberHooves ? '#ff7d24' : rgba('#c8ced6', 0.45);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(fx - 2.8, fy + 2.8);
    ctx.lineTo(fx + 4.2, fy + 2.8);
    ctx.stroke();
  };

  // Far legs
  drawHorseLeg(41, 72, 33 - stride * 0.45, 90, 30 - stride, 106, 6.2, 0.68);
  drawHorseLeg(78, 72, 83 + stride * 0.45, 90, 87 + stride, 107, 5.4, 0.72);

  // Muscular sculpted torso (+ optional neck/head)
  const bodyG = ctx.createLinearGradient(32, 42, 98, 86);
  bodyG.addColorStop(0, mixHex(opts.coat, '#fff5e0', 0.34));
  bodyG.addColorStop(0.45, opts.coat);
  bodyG.addColorStop(0.82, opts.dark);
  bodyG.addColorStop(1, shadeHex(opts.dark, 0.72));

  ctx.beginPath();
  ctx.moveTo(31, 68);
  ctx.bezierCurveTo(32, 52, 50, 50, 68, 54);
  if (showHead) {
    ctx.bezierCurveTo(74, 42, 79, 33, 88, 35);
    ctx.lineTo(95, 31);
    ctx.lineTo(96.5, 38);
    ctx.bezierCurveTo(104, 43, 111, 55, 105, 62);
    ctx.quadraticCurveTo(96, 63, 91, 55);
  } else {
    ctx.lineTo(74, 56);
    ctx.lineTo(76, 68);
  }
  ctx.bezierCurveTo(91, 70, 88, 81, 72, 82);
  ctx.quadraticCurveTo(54, 85, 40, 81);
  ctx.quadraticCurveTo(30, 78, 31, 68);
  ctx.closePath();
  fillAndInk(ctx, bodyG, ink, 1.3);

  // Subtle haunch & shoulder muscular shadow lines
  ctx.strokeStyle = rgba(ink, 0.24);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(46, 58);
  ctx.quadraticCurveTo(52, 68, 49, 77);
  ctx.moveTo(76, 60);
  ctx.quadraticCurveTo(82, 67, 81, 76);
  ctx.stroke();

  // Foreground legs
  drawHorseLeg(47, 73, 44 + stride * 0.45, 92, 47 + stride, 109, 6.6, 1.0);
  drawHorseLeg(83, 72, 86 - stride * 0.45, 91, 79 - stride, 109, 5.6, 1.0);

  if (showHead) {
    // Flowing multi-lock mane
    ctx.beginPath();
    ctx.moveTo(75, 44);
    ctx.quadraticCurveTo(80, 32, 91, 34);
    ctx.quadraticCurveTo(81, 41, 83, 55);
    ctx.quadraticCurveTo(73, 53, 75, 44);
    ctx.closePath();
    fillAndInk(ctx, tailG, ink, 0.95);
  }

  // Draped heraldic barding / caparison with cloth fold shading
  if (opts.barding) {
    const bg = ctx.createLinearGradient(30, 56, 94, 94);
    bg.addColorStop(0, mixHex(opts.barding, '#fff2d6', 0.24));
    bg.addColorStop(0.5, opts.barding);
    bg.addColorStop(1, shadeHex(opts.barding, 0.42));
    polyPath(ctx, [[32, 60], [54, 62], [53, 88], [46, 84], [38, 90], [30, 84], [30, 70]]);
    fillAndInk(ctx, bg, ink, 1.15);
    polyPath(ctx, [[70, 58], [94, 60], [97, 89], [88, 86], [80, 92], [72, 86], [69, 68]]);
    fillAndInk(ctx, bg, ink, 1.15);
    if (opts.trim) {
      ctx.strokeStyle = opts.trim;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(31, 81); ctx.lineTo(39, 86); ctx.lineTo(46, 81); ctx.lineTo(52, 84);
      ctx.moveTo(73, 83); ctx.lineTo(80, 88); ctx.lineTo(88, 83); ctx.lineTo(96, 86);
      ctx.stroke();
    }
    // Fold shadows
    ctx.strokeStyle = rgba(ink, 0.34);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(39, 64); ctx.lineTo(38, 86);
    ctx.moveTo(46, 65); ctx.lineTo(46, 82);
    ctx.moveTo(79, 62); ctx.lineTo(79, 88);
    ctx.moveTo(88, 63); ctx.lineTo(88, 84);
    ctx.stroke();
  }

  if (showHead) {
    // Chamfron & crinet armor plates when equipped
    if (opts.armoredHead && opts.armor) {
      polyPath(ctx, [[85, 37], [96, 39], [107, 56], [102, 59], [92, 47]]);
      fillAndInk(ctx, metallicGrad(ctx, 85, 37, 107, 59, opts.armor, '#ffffff', opts.armorShadow ?? '#252633'), ink, 0.95);
      polyPath(ctx, [[75, 55], [82, 37], [90, 40], [83, 58]]);
      fillAndInk(ctx, metallicGrad(ctx, 75, 37, 90, 58, opts.armor, '#ffffff', opts.armorShadow ?? '#252633'), ink, 0.95);
    }
    // Steed eye + nostril
    ctx.fillStyle = opts.eyeColor ?? '#f2ede4';
    ctx.beginPath();
    ctx.arc(96.5, 45.5, 1.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(97, 45.5, 0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(104, 57, 0.9, 0, Math.PI * 2);
    ctx.fill();

    if (opts.reins !== false) {
      // Leather bridle, cheekpiece, bit ring & reins
      ctx.strokeStyle = '#3b2113';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(91, 41); ctx.lineTo(103, 57);
      ctx.moveTo(103, 59); ctx.quadraticCurveTo(86, 62, 68, 52);
      ctx.stroke();
      ctx.strokeStyle = '#d4a644';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(103, 58, 1.6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (opts.showSaddle) {
    polyPath(ctx, [[47, 56], [70, 56], [68, 63], [49, 63]]);
    fillAndInk(ctx, '#4f2f19', ink, 0.9);
  }
  ctx.restore();
}

export function renderProceduralHero(
  faction: FactionId,
  heroClass: HeroClassId | undefined,
  playerColor: PlayerColor,
  inBoat = false,
  frame = 0,
): HTMLCanvasElement {
  const S = 128;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  const ink = '#171014';
  const pc = PLAYER_COLOR_HEX[playerColor] ?? PLAYER_COLOR_HEX.blue;
  const vf: CoreFactionId = isCoreFaction(faction) ? faction : (getFactionMeta(faction).visualTemplate ?? 'castle');
  const style = getHeroStyle(faction, heroClass, playerColor);
  const phase = (frame % 4) * (Math.PI * 0.5);

  if (inBoat) {
    // Ripple rings
    ctx.strokeStyle = 'rgba(218, 245, 255, 0.58)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(64, 102, 46, 12, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(180, 232, 248, 0.32)';
    ctx.beginPath(); ctx.ellipse(64, 104, 54, 15, 0, 0, Math.PI * 2); ctx.stroke();

    // 3/4 planked caravel hull + elevated stern cabin
    const hullG = ctx.createLinearGradient(20, 68, 106, 106);
    hullG.addColorStop(0, vf === 'necropolis' ? '#635375' : '#bf7c44');
    hullG.addColorStop(0.55, vf === 'necropolis' ? '#362c42' : '#7a4822');
    hullG.addColorStop(1, vf === 'necropolis' ? '#18121f' : '#3a1f0e');
    polyPath(ctx, [[16, 74], [24, 64], [42, 66], [46, 74], [108, 72], [116, 66], [102, 96], [64, 105], [26, 97]]);
    fillAndInk(ctx, hullG, ink, 1.45);
    ctx.strokeStyle = rgba(ink, 0.36); ctx.lineWidth = 0.85;
    for (const py of [80, 87, 94]) {
      ctx.beginPath(); ctx.moveTo(24, py); ctx.quadraticCurveTo(64, py + 5, 102, py - 1); ctx.stroke();
    }
    ctx.strokeStyle = '#e0b84c'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(46, 75); ctx.quadraticCurveTo(78, 76, 108, 73); ctx.stroke();

    ctx.strokeStyle = rgba('#2e1c10', 0.55); ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(64, 18); ctx.lineTo(30, 68);
    ctx.moveTo(64, 18); ctx.lineTo(106, 72);
    ctx.stroke();

    ctx.strokeStyle = '#3d2412'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(64, 76); ctx.lineTo(64, 16); ctx.stroke();
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(34, 28); ctx.lineTo(92, 32); ctx.stroke();

    const sg = ctx.createLinearGradient(34, 24, 96, 68);
    sg.addColorStop(0, '#fffaf0');
    sg.addColorStop(0.45, mixHex(pc.light, '#fff7e0', 0.3));
    sg.addColorStop(1, shadeHex(pc.primary, 0.65));
    ctx.beginPath();
    ctx.moveTo(34, 28); ctx.quadraticCurveTo(66, 23, 92, 32);
    ctx.quadraticCurveTo(104, 50, 88, 68); ctx.quadraticCurveTo(64, 60, 34, 68);
    ctx.quadraticCurveTo(47, 48, 34, 28); ctx.closePath();
    fillAndInk(ctx, sg, ink, 1.35);
    ctx.fillStyle = rgba(pc.primary, 0.55);
    polyPath(ctx, [[56, 30], [72, 31], [76, 62], [58, 61]]); ctx.fill();
    polyPath(ctx, [[64, 14], [82, 18], [64, 22]]);
    fillAndInk(ctx, pc.primary, ink, 0.9);
    applySubtleGrain(ctx, S, S, 77, 0.035);
    return canvas;
  }

  const bob = Math.sin(phase) * 2.0;
  const stride = Math.sin(phase) * 6.5;
  drawContactShadow(ctx, 62, 111, 42, 12, 0.48);
  ctx.save();
  ctx.translate(0, bob);

  drawSteedBase(
    ctx,
    {
      coat: style.steedCoat,
      dark: style.steedDark,
      mane: style.mane,
      barding: style.barding,
      trim: style.trim,
      armor: style.armor,
      armorShadow: style.armorShadow,
      armoredHead: true,
      eyeColor: vf === 'inferno' ? '#ff9c33' : vf === 'necropolis' ? '#58f0bc' : '#f2ede4',
      emberHooves: vf === 'inferno',
      stride,
      showSaddle: true,
      reins: true,
    },
    ink,
  );

  // Flowing multi-fold rider cape sweeping dynamically
  const cloakG = ctx.createLinearGradient(18, 34, 58, 72);
  cloakG.addColorStop(0, mixHex(style.cloak, '#fff0d0', 0.22));
  cloakG.addColorStop(0.55, style.cloak);
  cloakG.addColorStop(1, shadeHex(style.cloak, 0.42));
  ctx.beginPath();
  ctx.moveTo(56, 33);
  ctx.bezierCurveTo(36, 38, 20, 50, 14, 68);
  ctx.quadraticCurveTo(28, 62, 35, 70);
  ctx.quadraticCurveTo(48, 60, 58, 54);
  ctx.closePath();
  fillAndInk(ctx, cloakG, ink, 1.2);
  ctx.strokeStyle = rgba(ink, 0.38);
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(50, 39); ctx.quadraticCurveTo(33, 48, 22, 64);
  ctx.moveTo(52, 44); ctx.quadraticCurveTo(40, 52, 34, 64);
  ctx.stroke();

  // Armored greave leg & boot
  polyPath(ctx, [[56, 56], [65, 58], [62, 74], [55, 76], [51, 72]]);
  fillAndInk(ctx, metallicGrad(ctx, 51, 56, 65, 76, style.armor, '#fff8e8', style.armorShadow), ink, 1.05);

  // Contoured heroic cuirass torso & tabard
  polyPath(ctx, [[48, 34], [72, 34], [67, 57], [53, 57]]);
  fillAndInk(ctx, metallicGrad(ctx, 48, 34, 72, 57, style.armor, '#fff8e8', style.armorShadow), ink, 1.2);
  ctx.fillStyle = style.barding;
  polyPath(ctx, [[57, 36], [63, 36], [62, 56], [58, 56]]);
  ctx.fill();
  ctx.strokeStyle = style.trim;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Layered curved shoulder pauldrons with rim highlights
  for (const dir of [-1, 1]) {
    const px = 60 + dir * 12;
    ctx.beginPath();
    ctx.ellipse(px, 37, 8.4, 6.2, dir * 0.24, Math.PI, Math.PI * 2);
    ctx.lineTo(px + 6, 44);
    ctx.lineTo(px - 6, 44);
    ctx.closePath();
    fillAndInk(ctx, metallicGrad(ctx, px - 8, 30, px + 8, 44, style.armor, '#fff8e8', style.armorShadow), ink, 1.1);
    ctx.strokeStyle = style.trim;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(px - 6, 43);
    ctx.lineTo(px + 6, 43);
    ctx.stroke();
    if (style.hornedHelm) {
      polyPath(ctx, [[px + dir * 5, 33], [px + dir * 11, 24], [px + dir * 1, 32]]);
      fillAndInk(ctx, style.trim, ink, 0.9);
    }
  }

  // Sculpted Helm / Hood / Faceplate / Plume / Horns / Antlers
  if (style.hooded) {
    polyPath(ctx, [[49, 34], [52, 18], [61, 11], [69, 18], [71, 34]]);
    fillAndInk(ctx, cloakG, ink, 1.2);
    if (vf === 'necropolis') {
      ctx.fillStyle = '#0d1014';
      ctx.beginPath(); ctx.ellipse(62, 26, 5.2, 6.2, 0, 0, Math.PI * 2); ctx.fill();
      if (style.glow) {
        ctx.fillStyle = style.glow;
        ctx.beginPath(); ctx.arc(60, 25, 1.35, 0, Math.PI * 2); ctx.arc(65, 25, 1.35, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      drawSculptedFace(ctx, 62, 26, 5.0, '#e3be9e', ink, '#241a18');
    }
  } else {
    polyPath(ctx, [[52, 31], [51, 20], [60, 14], [69, 19], [70, 29], [61, 34]]);
    fillAndInk(ctx, metallicGrad(ctx, 51, 14, 70, 34, style.armor, '#fffdf5', style.armorShadow), ink, 1.2);
    // Warm brow ridge + deep visor slit + noseguard
    ctx.strokeStyle = rgba('#fff7dc', 0.52);
    ctx.lineWidth = 1.0;
    ctx.beginPath(); ctx.moveTo(54, 21); ctx.lineTo(66, 20); ctx.stroke();
    ctx.fillStyle = '#140f14';
    polyPath(ctx, [[56, 22], [68, 22], [67, 25.5], [56, 25]]);
    ctx.fill();
    ctx.strokeStyle = style.armor;
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(62, 21); ctx.lineTo(62, 28); ctx.stroke();
    if (style.hornedHelm) {
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(60 + dir * 6, 19);
        ctx.quadraticCurveTo(60 + dir * 13, 12, 60 + dir * 15, 6);
        ctx.quadraticCurveTo(60 + dir * 9, 14, 60 + dir * 5, 15);
        ctx.closePath();
        fillAndInk(ctx, '#cfc0a5', ink, 0.95);
      }
    } else if (style.antlers) {
      ctx.strokeStyle = '#d4c3a3';
      ctx.lineWidth = 2.0;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(60 + dir * 6, 17); ctx.lineTo(60 + dir * 16, 7);
        ctx.moveTo(60 + dir * 11, 12); ctx.lineTo(60 + dir * 12, 4);
        ctx.stroke();
      }
    } else {
      const plG = ctx.createLinearGradient(34, 6, 62, 22);
      plG.addColorStop(0, mixHex(style.trim, '#fff8d4', 0.35));
      plG.addColorStop(1, shadeHex(style.trim, 0.65));
      ctx.beginPath();
      ctx.moveTo(60, 14);
      ctx.bezierCurveTo(44, 3, 33, 12, 33, 25);
      ctx.quadraticCurveTo(46, 16, 62, 16);
      ctx.closePath();
      fillAndInk(ctx, plG, ink, 1.05);
      ctx.strokeStyle = rgba(ink, 0.32);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(56, 13); ctx.quadraticCurveTo(44, 9, 36, 20);
      ctx.stroke();
    }
  }

  // Sculpted beveled heraldic kite shield
  if (style.shield) {
    polyPath(ctx, [[41, 43], [60, 43], [59, 64], [50.5, 76], [42, 64]]);
    fillAndInk(ctx, style.barding, style.trim, 1.5);
    // Subtle bevel shadow on right half
    polyPath(ctx, [[50.5, 44], [59, 44], [58, 63], [50.5, 74]]);
    ctx.fillStyle = rgba('#0d0b14', 0.22);
    ctx.fill();
    ctx.strokeStyle = style.trim;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(50.5, 46); ctx.lineTo(50.5, 70);
    ctx.moveTo(44, 54); ctx.lineTo(57, 54);
    ctx.stroke();
  }

  // Crafted realistic weapons matching reference anchor silhouettes
  if (style.weapon === 'runeblade' || style.weapon === 'flameblade') {
    drawCraftedSword(ctx, 51, 49, 96, 70, {
      bladeLight: style.weapon === 'flameblade' ? '#b89f8c' : '#96a8ad',
      bladeDark: style.weapon === 'flameblade' ? '#3d211d' : '#2a3338',
      guard: style.trim,
      hilt: '#3b2416',
      glow: style.glow ?? (style.weapon === 'flameblade' ? '#ff7d24' : '#42f5aa'),
      width: 5.0,
      hiltLen: 12,
      ink,
    });
  } else if (style.weapon === 'staff' || style.weapon === 'scepter') {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4.2;
    ctx.beginPath(); ctx.moveTo(42, 74); ctx.lineTo(30, 14); ctx.stroke();
    ctx.strokeStyle = '#5a3920';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    const gCol = style.glow ?? '#ffe478';
    const g = ctx.createRadialGradient(30, 14, 1, 30, 14, 11);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, rgba(gCol, 0.72)); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(30, 14, 11, 0, Math.PI * 2); ctx.fill();
    polyPath(ctx, [[30, 8], [34, 14], [30, 20], [26, 14]]);
    fillAndInk(ctx, gCol, ink, 0.85);
  } else if (style.weapon === 'bow') {
    ctx.strokeStyle = '#784c24';
    ctx.lineWidth = 2.9;
    ctx.beginPath(); ctx.arc(46, 48, 22, Math.PI * 0.6, Math.PI * 1.4); ctx.stroke();
    ctx.strokeStyle = '#d9cfb8';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(39, 27); ctx.lineTo(39, 69); ctx.stroke();
  } else if (style.weapon === 'halberd') {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4.0;
    ctx.beginPath(); ctx.moveTo(68, 56); ctx.lineTo(90, 12); ctx.stroke();
    ctx.strokeStyle = '#5e3d22';
    ctx.lineWidth = 2.3;
    ctx.stroke();
    polyPath(ctx, [[85, 18], [98, 17], [95, 31], [83, 28]]);
    fillAndInk(ctx, metallicGrad(ctx, 83, 17, 98, 31, '#d8e0e8', '#ffffff', '#4a5568'), ink, 0.95);
    polyPath(ctx, [[87, 17], [92, 6], [90, 19]]);
    fillAndInk(ctx, '#e2e8f0', ink, 0.9);
  } else {
    drawCraftedSword(ctx, 68, 50, 91, 14, {
      bladeLight: '#e4ecf2',
      bladeDark: '#5b6778',
      guard: style.trim,
      hilt: '#4a2e1a',
      width: 4.5,
      hiltLen: 10,
      ink,
    });
  }

  ctx.restore();
  applySubtleGrain(ctx, S, S, hashStr(`hero:${faction}:${heroClass ?? ''}`), 0.036);
  return canvas;
}

// -----------------------------------------------------------------------------
// All 72 Adventure Map Creatures (5 Factions x 14 + 2 Neutral Dragons)
// -----------------------------------------------------------------------------

type CreatureArch =
  | 'griffin'
  | 'dragon'
  | 'angel'
  | 'cavalier'
  | 'gargoyle'
  | 'centaur'
  | 'dendroid'
  | 'unicorn'
  | 'naga'
  | 'genie'
  | 'giant'
  | 'golem'
  | 'hound'
  | 'demon'
  | 'pit_fiend'
  | 'devil'
  | 'vampire'
  | 'lich'
  | 'skeleton'
  | 'zombie'
  | 'wight'
  | 'shooter'
  | 'pikeman'
  | 'swordsman'
  | 'imp'
  | 'dwarf'
  | 'pegasus';

interface CreatureSpec {
  arch: CreatureArch;
  primary: string;
  secondary: string;
  accent: string;
  glow?: string;
  upgraded?: boolean;
  scale?: number;
}

const CREATURE_SPECS: Record<string, CreatureSpec> = {
  // Castle (14)
  pikeman: { arch: 'pikeman', primary: '#9aa5b1', secondary: '#264d8f', accent: '#d9b54c' },
  halberdier: { arch: 'pikeman', primary: '#cfd8e3', secondary: '#1c3f80', accent: '#f5cc42', upgraded: true },
  archer: { arch: 'shooter', primary: '#2b5594', secondary: '#754c24', accent: '#e2e8f0' },
  marksman: { arch: 'shooter', primary: '#1e3a8a', secondary: '#593616', accent: '#f5c542', upgraded: true },
  griffin: { arch: 'griffin', primary: '#a87643', secondary: '#ebd9be', accent: '#e0a938', scale: 1.0 },
  royal_griffin: { arch: 'griffin', primary: '#e6e8ec', secondary: '#f7f8fa', accent: '#e3b23c', upgraded: true, scale: 1.05 },
  swordsman: { arch: 'swordsman', primary: '#b5bec9', secondary: '#234a8a', accent: '#e0c05a' },
  crusader: { arch: 'swordsman', primary: '#eef2f6', secondary: '#1c3d7a', accent: '#f2c138', upgraded: true },
  monk: { arch: 'shooter', primary: '#78421b', secondary: '#e8d4b0', accent: '#e6b84c' },
  zealot: { arch: 'shooter', primary: '#edf2f7', secondary: '#244d94', accent: '#f5c842', upgraded: true, glow: '#78c5ff' },
  cavalier: { arch: 'cavalier', primary: '#234d94', secondary: '#d8dee6', accent: '#e0b048' },
  champion: { arch: 'cavalier', primary: '#f0c43c', secondary: '#f8fafc', accent: '#c92e2e', upgraded: true },
  angel: { arch: 'angel', primary: '#f7f5f0', secondary: '#d9a438', accent: '#7cd4f5', glow: '#bae6fd' },
  archangel: { arch: 'angel', primary: '#fff9eb', secondary: '#e6ae2c', accent: '#d9362e', upgraded: true, glow: '#ffe57f' },

  // Necropolis (14)
  skeleton: { arch: 'skeleton', primary: '#ded9ce', secondary: '#4d4a52', accent: '#9a96a0' },
  skeleton_warrior: { arch: 'skeleton', primary: '#edeae1', secondary: '#3b3842', accent: '#4fd1a5', upgraded: true, glow: '#4fd1a5' },
  walking_dead: { arch: 'zombie', primary: '#5b7352', secondary: '#3b2e26', accent: '#8ca684' },
  zombie: { arch: 'zombie', primary: '#496e4b', secondary: '#36212c', accent: '#92cc4e', upgraded: true },
  wight: { arch: 'wight', primary: '#526070', secondary: '#202b38', accent: '#70e0ef', glow: '#52c4eb' },
  wraith: { arch: 'wight', primary: '#42205c', secondary: '#141724', accent: '#47e6ad', upgraded: true, glow: '#a86bf5' },
  vampire: { arch: 'vampire', primary: '#242029', secondary: '#7d1b32', accent: '#e2e8f0' },
  vampire_lord: { arch: 'vampire', primary: '#17141c', secondary: '#8c1a28', accent: '#d8cfe0', upgraded: true, glow: '#dc2626' },
  lich: { arch: 'lich', primary: '#3d1e5c', secondary: '#d9d4c7', accent: '#4fd1a5', glow: '#4fd1a5' },
  power_lich: { arch: 'lich', primary: '#512285', secondary: '#f2eee4', accent: '#42e0f5', upgraded: true, glow: '#42e0f5' },
  black_knight: { arch: 'cavalier', primary: '#2c2b33', secondary: '#3a343d', accent: '#b83232' },
  dread_knight: { arch: 'cavalier', primary: '#1d1b24', secondary: '#2d2429', accent: '#e66324', upgraded: true, glow: '#e64224' },
  bone_dragon: { arch: 'dragon', primary: '#ded9cc', secondary: '#8a8376', accent: '#4fd1a5', glow: '#4fd1a5' },
  ghost_dragon: { arch: 'dragon', primary: '#9be0eb', secondary: '#347d94', accent: '#99f7ff', upgraded: true, glow: '#58e3f5' },

  // Rampart (14)
  centaur: { arch: 'centaur', primary: '#7d5434', secondary: '#5e8246', accent: '#d9b54c' },
  centaur_captain: { arch: 'centaur', primary: '#4a301e', secondary: '#3f6e34', accent: '#f0c43c', upgraded: true },
  dwarf: { arch: 'dwarf', primary: '#9c4e28', secondary: '#6e7680', accent: '#d9a441' },
  battle_dwarf: { arch: 'dwarf', primary: '#c48f32', secondary: '#8e97a1', accent: '#f0c43c', upgraded: true },
  wood_elf: { arch: 'shooter', primary: '#366932', secondary: '#78522d', accent: '#e0c05a' },
  grand_elf: { arch: 'shooter', primary: '#245224', secondary: '#c7a450', accent: '#f7d86b', upgraded: true },
  pegasus: { arch: 'pegasus', primary: '#f2f5f7', secondary: '#cbd8e3', accent: '#4fa84d' },
  silver_pegasus: { arch: 'pegasus', primary: '#eef4fa', secondary: '#9bb3cc', accent: '#d9b84c', upgraded: true, glow: '#bfe6ff' },
  dendroid_guard: { arch: 'dendroid', primary: '#5e4429', secondary: '#366128', accent: '#8ca84d' },
  dendroid_soldier: { arch: 'dendroid', primary: '#4a331d', secondary: '#264d1c', accent: '#b8cc4b', upgraded: true },
  unicorn: { arch: 'unicorn', primary: '#f2f0e8', secondary: '#d4d0c5', accent: '#e8c454' },
  war_unicorn: { arch: 'unicorn', primary: '#edf2f7', secondary: '#a3b3c4', accent: '#f5d442', upgraded: true, glow: '#d6f5ff' },
  green_dragon: { arch: 'dragon', primary: '#247338', secondary: '#5da84e', accent: '#ebd052' },
  gold_dragon: { arch: 'dragon', primary: '#c79228', secondary: '#f7db6b', accent: '#fff6cc', upgraded: true, glow: '#ffe16b' },

  // Tower (14)
  gremlin: { arch: 'imp', primary: '#6c859e', secondary: '#455769', accent: '#d9c47e' },
  master_gremlin: { arch: 'imp', primary: '#7ca3c7', secondary: '#385270', accent: '#f2cc52', upgraded: true },
  stone_gargoyle: { arch: 'gargoyle', primary: '#7a7570', secondary: '#45413e', accent: '#a89f96' },
  obsidian_gargoyle: { arch: 'gargoyle', primary: '#3d3942', secondary: '#1c1921', accent: '#8f849c', upgraded: true },
  stone_golem: { arch: 'golem', primary: '#8c8378', secondary: '#524b44', accent: '#7cd4f5' },
  iron_golem: { arch: 'golem', primary: '#6c7a8a', secondary: '#313a45', accent: '#58c4f5', upgraded: true },
  mage: { arch: 'shooter', primary: '#3b6ea6', secondary: '#e8e4da', accent: '#d9b54c' },
  arch_mage: { arch: 'shooter', primary: '#e8eff7', secondary: '#245894', accent: '#f5c842', upgraded: true, glow: '#7cd4f5' },
  genie: { arch: 'genie', primary: '#3b9cd9', secondary: '#80d8ff', accent: '#f0c44c' },
  master_genie: { arch: 'genie', primary: '#2473c2', secondary: '#a6e4ff', accent: '#ffe16b', upgraded: true, glow: '#7cd4f5' },
  naga: { arch: 'naga', primary: '#387d73', secondary: '#e0d2ba', accent: '#d9a438' },
  naga_queen: { arch: 'naga', primary: '#245e78', secondary: '#f0e2c8', accent: '#f5cc42', upgraded: true, glow: '#7ae0f5' },
  giant: { arch: 'giant', primary: '#a8b8c8', secondary: '#3b5773', accent: '#e0c05a' },
  titan: { arch: 'giant', primary: '#edf2f7', secondary: '#264d8f', accent: '#f2ca44', upgraded: true, glow: '#7cd8ff' },

  // Inferno (14)
  imp: { arch: 'imp', primary: '#a83428', secondary: '#591c16', accent: '#f28b30' },
  familiar: { arch: 'imp', primary: '#7d222e', secondary: '#3d1016', accent: '#ff9d3b', upgraded: true },
  gog: { arch: 'shooter', primary: '#b54c24', secondary: '#521f10', accent: '#ffbe42' },
  magog: { arch: 'shooter', primary: '#8f2e18', secondary: '#361008', accent: '#ffdd4a', upgraded: true, glow: '#ff7d24' },
  hell_hound: { arch: 'hound', primary: '#8c281c', secondary: '#3b100b', accent: '#ff8a2e' },
  cerberus: { arch: 'hound', primary: '#5c1814', secondary: '#240808', accent: '#ff9d2e', upgraded: true, glow: '#ff6e24' },
  demon: { arch: 'demon', primary: '#9c2d24', secondary: '#451210', accent: '#e8c488' },
  horned_demon: { arch: 'demon', primary: '#6e1c1c', secondary: '#290a0a', accent: '#f2d08c', upgraded: true },
  pit_fiend: { arch: 'pit_fiend', primary: '#b03424', secondary: '#521510', accent: '#ff7b24' },
  pit_lord: { arch: 'pit_fiend', primary: '#8a221c', secondary: '#2e0a0a', accent: '#f5a142', upgraded: true, glow: '#ff6624' },
  efreeti: { arch: 'genie', primary: '#d9531e', secondary: '#ffab36', accent: '#ffe680', glow: '#ff7b24' },
  efreet_sultan: { arch: 'genie', primary: '#b82e18', secondary: '#ffc442', accent: '#fff4a3', upgraded: true, glow: '#ff9924' },
  devil: { arch: 'devil', primary: '#751c20', secondary: '#261318', accent: '#d9a441' },
  arch_devil: { arch: 'devil', primary: '#4a121a', secondary: '#1c0c12', accent: '#e6b83e', upgraded: true, glow: '#c92e2e' },

  // Neutral Dragons (2)
  red_dragon: { arch: 'dragon', primary: '#a82820', secondary: '#e87830', accent: '#ffe073' },
  black_dragon: { arch: 'dragon', primary: '#2d2838', secondary: '#5e3c78', accent: '#e84242', upgraded: true, glow: '#9d62e8' },
};

function drawFeatheredWing(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  dir: 1 | -1,
  span: number,
  primary: string,
  tipCol: string,
  ink: string,
): void {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(dir, 1);

  const featherCount = 7;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-span * 0.28, -span * 0.56, -span * 0.72, -span * 0.92, -span * 1.04, -span * 0.88);
  for (let i = 0; i < featherCount; i++) {
    const t = i / (featherCount - 1);
    const fx = lerp(-span * 1.04, -span * 0.28, t);
    const fy = lerp(-span * 0.74, span * 0.14, t);
    ctx.quadraticCurveTo(fx - 7, fy + 4, fx + 4, fy + 9);
  }
  ctx.quadraticCurveTo(-span * 0.16, span * 0.14, 0, 0);
  ctx.closePath();
  const wg = ctx.createLinearGradient(-span, -span * 0.85, 0, span * 0.1);
  wg.addColorStop(0, mixHex(tipCol, '#fff4dc', 0.24));
  wg.addColorStop(0.45, primary);
  wg.addColorStop(1, mixHex(shadeHex(primary, 0.56), '#34415e', 0.36));
  fillAndInk(ctx, wg, ink, 1.15);

  for (let tier = 0; tier < 2; tier++) {
    const sc = tier === 0 ? 0.68 : 0.42;
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.quadraticCurveTo(-span * sc * 0.6, -span * sc * 0.86, -span * sc * 1.05, -span * sc * 0.62);
    ctx.quadraticCurveTo(-span * sc * 0.65, -span * sc * 0.04, 0, 2);
    ctx.closePath();
    fillAndInk(
      ctx,
      tier === 0 ? mixHex(primary, '#fff2d8', 0.2) : mixHex(primary, '#b5c2d4', 0.24),
      rgba(ink, 0.48),
      0.7,
    );
  }
  ctx.strokeStyle = rgba(ink, 0.42);
  ctx.lineWidth = 0.75;
  for (let i = 1; i <= 7; i++) {
    const t = i / 8;
    ctx.beginPath();
    ctx.moveTo(-span * (0.14 + t * 0.24), -span * (0.06 + t * 0.36));
    ctx.quadraticCurveTo(-span * (0.45 + t * 0.25), -span * (0.1 + t * 0.46), -span * (0.6 + t * 0.36), -span * (0.1 + t * 0.56));
    ctx.stroke();
  }
  ctx.restore();
}

function drawDragonWing(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  dir: 1 | -1,
  span: number,
  membrane: string,
  bone: string,
  ink: string,
  rimHighlight?: string,
): void {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(dir, 1);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-span * 0.55, -span * 0.74);
  ctx.lineTo(-span * 1.05, -span * 0.62);
  ctx.quadraticCurveTo(-span * 0.78, -span * 0.3, -span * 0.88, -span * 0.05);
  ctx.quadraticCurveTo(-span * 0.56, -span * 0.1, -span * 0.45, span * 0.18);
  ctx.quadraticCurveTo(-span * 0.22, -span * 0.02, 0, 8);
  ctx.closePath();
  const mg = ctx.createLinearGradient(-span, -span * 0.72, 0, 8);
  mg.addColorStop(0, mixHex(membrane, rimHighlight ?? '#ffdfbc', 0.24));
  mg.addColorStop(0.55, membrane);
  mg.addColorStop(1, shadeHex(membrane, 0.42));
  fillAndInk(ctx, mg, ink, 1.2);

  // Subtle inner membrane folds
  ctx.strokeStyle = rgba(bone, 0.78);
  ctx.lineWidth = 1.9;
  for (const [rx, ry] of [[-span * 0.55, -span * 0.74], [-span * 1.02, -span * 0.6], [-span * 0.84, -span * 0.08], [-span * 0.45, span * 0.16]]) {
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(rx, ry); ctx.stroke();
  }
  if (rimHighlight) {
    ctx.strokeStyle = rgba(rimHighlight, 0.55);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -1); ctx.lineTo(-span * 0.55, -span * 0.74); ctx.lineTo(-span * 1.02, -span * 0.61);
    ctx.stroke();
  }
  polyPath(ctx, [[-span * 0.55, -span * 0.74], [-span * 0.5, -span * 0.88], [-span * 0.46, -span * 0.7]]);
  fillAndInk(ctx, '#e0d6be', ink, 0.75);
  ctx.restore();
}

export function renderProceduralCreature(creatureId: string): HTMLCanvasElement {
  const S = 128;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  const spec = CREATURE_SPECS[creatureId] ?? {
    arch: 'swordsman',
    primary: '#7a8490',
    secondary: '#3c434a',
    accent: '#e0b048',
  };
  const ink = '#171014';
  const cx = 64;
  const baseY = 110;

  drawContactShadow(ctx, cx, baseY, 36, 10, 0.48);

  if (spec.glow) {
    const gg = ctx.createRadialGradient(cx, 66, 8, cx, 66, 50);
    gg.addColorStop(0, rgba(spec.glow, 0.28));
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(cx, 66, 50, 0, Math.PI * 2); ctx.fill();
  }

  ctx.save();
  if (spec.scale && spec.scale !== 1) {
    ctx.translate(cx, baseY);
    ctx.scale(spec.scale, spec.scale);
    ctx.translate(-cx, -baseY);
  }

  switch (spec.arch) {
    case 'griffin': {
      // Layered regal Royal Griffin aligned closely with royal_griffin.png
      drawFeatheredWing(ctx, cx + 10, 56, -1, 54, mixHex(spec.primary, '#ccd6e3', 0.2), spec.secondary, ink);
      drawFeatheredWing(ctx, cx - 4, 54, 1, 58, mixHex(spec.primary, '#fff2d8', 0.14), spec.secondary, ink);

      // Sweeping tufted lion tail
      ctx.strokeStyle = ink; ctx.lineWidth = 4.2;
      ctx.beginPath(); ctx.moveTo(36, 76); ctx.bezierCurveTo(16, 88, 12, 60, 24, 48); ctx.stroke();
      ctx.strokeStyle = spec.upgraded ? '#c8ccd4' : spec.primary; ctx.lineWidth = 2.2; ctx.stroke();
      polyPath(ctx, [[21, 50], [27, 41], [30, 53], [24, 54]]);
      fillAndInk(ctx, shadeHex(spec.primary, 0.65), ink, 0.95);

      // Sculpted tawny-gold / silver lion haunches
      const lionCol = spec.upgraded ? '#d8dde3' : spec.primary;
      drawTaperedLimb(ctx, 42, 78, 36, 94, 41, 108, 7.5, 4.0, shadeHex(lionCol, 0.72), ink);
      drawTaperedLimb(ctx, 56, 80, 62, 95, 60, 108, 6.8, 3.8, lionCol, ink);
      const lionG = ctx.createLinearGradient(32, 54, 82, 90);
      lionG.addColorStop(0, mixHex(spec.secondary, '#fff2d0', 0.28));
      lionG.addColorStop(0.5, lionCol);
      lionG.addColorStop(1, mixHex(shadeHex(lionCol, 0.56), '#3c475c', 0.25));
      ctx.beginPath();
      ctx.moveTo(32, 76);
      ctx.bezierCurveTo(32, 58, 56, 52, 76, 54);
      ctx.bezierCurveTo(86, 62, 82, 82, 62, 86);
      ctx.bezierCurveTo(44, 90, 32, 86, 32, 76);
      ctx.closePath();
      fillAndInk(ctx, lionG, ink, 1.25);

      // Gripping golden eagle foreclaw
      drawTaperedLimb(ctx, 72, 68, 86, 66, 96, 74, 5.5, 3.2, '#e3a630', ink);
      ctx.strokeStyle = ink; ctx.lineWidth = 1.6;
      for (const [dx, dy] of [[4, -4], [6, 1], [3, 6]]) {
        ctx.beginPath(); ctx.moveTo(96, 74); ctx.lineTo(96 + dx, 74 + dy); ctx.stroke();
      }

      // Scalloped feathered chest ruff + ornate royal breastplate
      const ruffG = ctx.createLinearGradient(52, 50, 82, 78);
      ruffG.addColorStop(0, '#fffaf0');
      ruffG.addColorStop(0.6, '#d9e0ea');
      ruffG.addColorStop(1, '#7a8799');
      polyPath(ctx, [[54, 52], [78, 50], [84, 72], [75, 68], [68, 78], [60, 69], [52, 73]]);
      fillAndInk(ctx, ruffG, ink, 1.05);
      // Scallop feather arcs
      ctx.strokeStyle = rgba(ink, 0.35);
      ctx.lineWidth = 0.75;
      for (const [fx, fy] of [[60, 60], [68, 59], [76, 60], [64, 66], [72, 66]]) {
        ctx.beginPath(); ctx.arc(fx, fy, 4.2, 0.15, Math.PI - 0.15); ctx.stroke();
      }
      if (spec.upgraded) {
        polyPath(ctx, [[60, 56], [76, 55], [78, 69], [68, 74], [58, 68]]);
        fillAndInk(ctx, metallicGrad(ctx, 58, 55, 78, 74, '#cfd8e3', '#ffffff', '#4a566b'), ink, 1.1);
        ctx.strokeStyle = spec.accent; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = spec.accent;
        ctx.beginPath(); ctx.arc(68, 63, 3.0, 0, Math.PI * 2); ctx.fill();
      }

      // Fierce eagle head with layered cheek tufts, brow & hooked beak
      const hdG = ctx.createRadialGradient(70, 42, 2, 73, 47, 16);
      hdG.addColorStop(0, '#fffdf5'); hdG.addColorStop(0.65, spec.secondary); hdG.addColorStop(1, '#9ca6b5');
      ctx.beginPath();
      ctx.moveTo(58, 54);
      ctx.quadraticCurveTo(60, 38, 74, 37);
      ctx.quadraticCurveTo(86, 39, 86, 50);
      ctx.quadraticCurveTo(79, 59, 64, 58);
      ctx.closePath();
      fillAndInk(ctx, hdG, ink, 1.2);
      // Hooked fierce raptor beak
      polyPath(ctx, [[82, 42], [99, 46], [94, 54], [89, 50], [81, 52]]);
      fillAndInk(ctx, metallicGrad(ctx, 81, 42, 99, 54, '#f0b132', '#fff0a3', '#8c5412'), ink, 1.1);
      // Furrowed brow + glowing amber eye
      ctx.fillStyle = '#f5a623';
      ctx.beginPath(); ctx.arc(78, 45, 2.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#140e0e';
      ctx.beginPath(); ctx.arc(78.5, 45, 1.0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = 1.65;
      ctx.beginPath(); ctx.moveTo(72, 41); ctx.lineTo(82, 44); ctx.stroke();

      if (spec.upgraded) {
        polyPath(ctx, [[64, 40], [65, 28], [71, 35], [75, 25], [80, 35], [84, 29], [83, 41]]);
        fillAndInk(ctx, metallicGrad(ctx, 64, 25, 84, 41, '#f7cc42', '#fff8c4', '#8c5d10'), ink, 1.05);
        ctx.fillStyle = '#d92e2e'; ctx.beginPath(); ctx.arc(75, 36, 1.9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(69, 38, 1.2, 0, Math.PI * 2); ctx.arc(80, 38, 1.2, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }

    case 'dragon': {
      const isBone = creatureId === 'bone_dragon';
      const isBlack = creatureId === 'black_dragon';
      const rim = isBlack ? '#a870f0' : spec.upgraded ? spec.accent : mixHex(spec.secondary, '#fff2d8', 0.35);
      drawDragonWing(ctx, cx - 2, 58, 1, 56, shadeHex(spec.primary, 0.92), spec.secondary, ink, rim);
      drawDragonWing(ctx, cx + 10, 56, -1, 54, shadeHex(spec.primary, 0.7), spec.secondary, ink, rim);

      drawTaperedLimb(ctx, 48, 84, 26, 98, 18, 78, 7.5, 2.0, spec.primary, ink);
      drawTaperedLimb(ctx, 50, 78, 42, 96, 46, 108, 8.2, 4.2, shadeHex(spec.primary, 0.78), ink);
      drawTaperedLimb(ctx, 70, 78, 78, 94, 76, 108, 7.2, 4.0, spec.primary, ink);

      const dBody = ctx.createLinearGradient(36, 44, 96, 90);
      dBody.addColorStop(0, mixHex(spec.secondary, '#fff2d8', 0.22));
      dBody.addColorStop(0.45, spec.primary);
      dBody.addColorStop(1, shadeHex(spec.primary, 0.45));
      ctx.beginPath();
      ctx.moveTo(40, 78);
      ctx.bezierCurveTo(42, 54, 62, 52, 74, 48);
      ctx.bezierCurveTo(78, 36, 88, 28, 102, 32);
      ctx.lineTo(110, 39);
      ctx.lineTo(96, 41);
      ctx.lineTo(106, 46);
      ctx.lineTo(92, 48);
      ctx.bezierCurveTo(88, 56, 86, 70, 72, 84);
      ctx.bezierCurveTo(58, 94, 40, 90, 40, 78);
      ctx.closePath();
      fillAndInk(ctx, dBody, ink, 1.3);

      // Rim spine crests
      ctx.fillStyle = rim;
      for (const [sx, sy] of [[48, 56], [58, 52], [68, 48], [75, 40]]) {
        polyPath(ctx, [[sx - 3, sy], [sx - 1, sy - 6], [sx + 3, sy - 1]]);
        ctx.fill();
      }
      // Fangs inside open jaw
      ctx.fillStyle = '#f2ede0';
      polyPath(ctx, [[100, 39], [102, 43], [104, 39]]); ctx.fill();
      // Belly plates or skeletal ribs
      ctx.strokeStyle = isBone ? '#3d3730' : rgba(spec.accent, 0.55);
      ctx.lineWidth = isBone ? 2.4 : 1.5;
      for (const [bx, by] of [[68, 62], [65, 70], [60, 78], [52, 83]]) {
        ctx.beginPath(); ctx.moveTo(bx - 6, by); ctx.quadraticCurveTo(bx, by + 3, bx + 7, by + 1); ctx.stroke();
      }
      // Swept-back horns & fierce eye
      polyPath(ctx, [[86, 32], [72, 15], [82, 26], [68, 21], [82, 34]]);
      fillAndInk(ctx, mixHex(spec.secondary, '#e8dcc0', 0.35), ink, 0.95);
      ctx.fillStyle = spec.accent;
      ctx.beginPath(); ctx.arc(93, 35, 2.0, 0, Math.PI * 2); ctx.fill();
      break;
    }

    case 'gargoyle': {
      // Rough stone plinth ledge
      polyPath(ctx, [[34, 108], [44, 96], [84, 96], [96, 108]]);
      fillAndInk(ctx, '#474240', ink, 1.15);
      drawDragonWing(ctx, cx - 2, 54, 1, 42, spec.primary, spec.accent, ink, mixHex(spec.accent, '#ffffff', 0.25));
      drawDragonWing(ctx, cx + 8, 54, -1, 40, shadeHex(spec.primary, 0.72), spec.accent, ink);
      const gg = ctx.createLinearGradient(42, 36, 86, 98);
      gg.addColorStop(0, mixHex(spec.primary, '#e2e8f0', 0.26));
      gg.addColorStop(0.5, spec.primary); gg.addColorStop(1, shadeHex(spec.primary, 0.44));
      drawTaperedLimb(ctx, 50, 74, 42, 86, 46, 98, 7.2, 4.0, gg, ink);
      drawTaperedLimb(ctx, 78, 74, 86, 86, 82, 98, 7.2, 4.0, gg, ink);
      polyPath(ctx, [[47, 72], [44, 52], [64, 46], [84, 52], [79, 76], [64, 82]]);
      fillAndInk(ctx, gg, ink, 1.25);
      // Chiseled chest facets
      ctx.strokeStyle = rgba(ink, 0.35); ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(64, 48); ctx.lineTo(64, 78); ctx.moveTo(49, 58); ctx.lineTo(79, 58); ctx.stroke();
      polyPath(ctx, [[54, 46], [56, 33], [64, 29], [72, 33], [74, 46], [64, 51]]);
      fillAndInk(ctx, gg, ink, 1.15);
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(64 + dir * 7, 35);
        ctx.quadraticCurveTo(64 + dir * 18, 22, 64 + dir * 16, 15);
        ctx.quadraticCurveTo(64 + dir * 11, 24, 64 + dir * 9, 37);
        ctx.closePath();
        fillAndInk(ctx, spec.accent, ink, 0.95);
      }
      ctx.fillStyle = spec.upgraded ? '#e8b0ff' : '#ffe073';
      ctx.beginPath(); ctx.arc(60, 39, 1.7, 0, Math.PI * 2); ctx.arc(68, 39, 1.7, 0, Math.PI * 2); ctx.fill();
      break;
    }

    case 'angel': {
      drawFeatheredWing(ctx, cx - 2, 50, 1, 56, '#fafbfd', spec.accent, ink);
      drawFeatheredWing(ctx, cx + 6, 50, -1, 54, '#dce4ee', spec.secondary, ink);
      // Flowing ivory pleated robes + crimson sash
      const rg = ctx.createLinearGradient(44, 44, 84, 108);
      rg.addColorStop(0, '#fffdf5'); rg.addColorStop(0.55, spec.primary); rg.addColorStop(1, '#adbac9');
      polyPath(ctx, [[42, 108], [50, 52], [78, 52], [86, 108], [72, 103], [64, 108], [56, 103]]);
      fillAndInk(ctx, rg, ink, 1.15);
      ctx.strokeStyle = rgba(ink, 0.25); ctx.lineWidth = 0.85;
      for (const px of [56, 64, 72]) {
        ctx.beginPath(); ctx.moveTo(px, 64); ctx.lineTo(px + (px - 64) * 0.4, 103); ctx.stroke();
      }
      // Gold & white cuirass + crimson waist sash
      polyPath(ctx, [[50, 38], [78, 38], [74, 62], [54, 62]]);
      fillAndInk(ctx, metallicGrad(ctx, 50, 38, 78, 62, spec.secondary, '#fff8d4', '#6b4a10'), ink, 1.15);
      polyPath(ctx, [[53, 58], [75, 58], [76, 66], [52, 66]]);
      fillAndInk(ctx, spec.upgraded ? '#a62626' : '#2f5c99', ink, 0.9);
      // Sculpted hair, face & golden halo
      polyPath(ctx, [[54, 38], [53, 24], [64, 18], [75, 24], [74, 38]]);
      fillAndInk(ctx, '#c9963e', ink, 0.9);
      drawSculptedFace(ctx, 64, 30, 6.8, '#edd0b0', ink);
      ctx.strokeStyle = '#ffd95e'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(64, 16, 13, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
      drawCraftedSword(ctx, 76, 62, 98, 12, {
        bladeLight: '#fff8d6',
        bladeDark: '#b8862b',
        guard: '#f2ca44',
        glow: spec.upgraded ? '#ff9924' : '#ffe478',
        width: 5.0,
        ink,
      });
      break;
    }

    case 'cavalier': {
      const isDark = creatureId === 'dread_knight' || creatureId === 'black_knight';
      drawSteedBase(
        ctx,
        {
          coat: isDark ? '#322b33' : spec.secondary,
          dark: isDark ? '#141017' : '#7a8494',
          mane: isDark ? '#1c1419' : '#c9b896',
          barding: isDark ? '#2d1c24' : spec.primary,
          trim: isDark ? '#b83c2a' : spec.accent,
          armor: isDark ? '#3f3d47' : '#d8e0e8',
          armorShadow: isDark ? '#17161c' : '#586270',
          armoredHead: true,
          eyeColor: isDark ? '#ff6b24' : '#f2ede4',
          emberHooves: isDark,
          showSaddle: true,
          reins: true,
        },
        ink,
      );
      // Tattered / royal rider cape
      polyPath(ctx, isDark
        ? [[52, 34], [24, 46], [16, 68], [26, 62], [32, 71], [48, 58]]
        : [[52, 34], [28, 46], [22, 68], [48, 58]]);
      fillAndInk(ctx, isDark ? '#691b1c' : spec.primary, ink, 1.1);
      // Rider cuirass, pauldrons & helm
      polyPath(ctx, [[49, 34], [70, 34], [67, 57], [52, 57]]);
      fillAndInk(ctx, metallicGrad(ctx, 49, 34, 70, 57, spec.primary, isDark ? '#9ea0ad' : '#ffffff', '#171420'), ink, 1.15);
      polyPath(ctx, [[52, 32], [53, 19], [61, 14], [69, 19], [70, 32]]);
      fillAndInk(ctx, metallicGrad(ctx, 52, 14, 70, 32, spec.primary, isDark ? '#9ea0ad' : '#ffffff', '#171420'), ink, 1.1);
      if (isDark) {
        ctx.fillStyle = '#ff6b24';
        ctx.beginPath(); ctx.arc(59, 23, 1.2, 0, Math.PI * 2); ctx.arc(65, 23, 1.2, 0, Math.PI * 2); ctx.fill();
        for (const dir of [-1, 1]) {
          polyPath(ctx, [[61 + dir * 7, 19], [61 + dir * 15, 7], [61 + dir * 8, 14]]);
          fillAndInk(ctx, '#b8a894', ink, 0.85);
        }
        // Heraldic shield & cursed greatsword
        polyPath(ctx, [[41, 44], [58, 44], [57, 63], [49.5, 73], [42, 63]]);
        fillAndInk(ctx, '#261a20', '#b83c2a', 1.3);
        drawCraftedSword(ctx, 64, 52, 108, 22, {
          bladeLight: '#969ca6',
          bladeDark: '#26242e',
          guard: '#d99a38',
          glow: creatureId === 'dread_knight' ? '#ff6224' : '#c93838',
          width: 5.2,
          ink,
        });
      } else {
        // Plume & striped tournament lance with pennant
        polyPath(ctx, [[61, 14], [46, 5], [38, 18], [52, 16]]);
        fillAndInk(ctx, spec.accent, ink, 0.95);
        ctx.strokeStyle = ink; ctx.lineWidth = 4.2;
        ctx.beginPath(); ctx.moveTo(54, 54); ctx.lineTo(110, 26); ctx.stroke();
        ctx.strokeStyle = spec.accent; ctx.lineWidth = 2.4; ctx.stroke();
        polyPath(ctx, [[94, 34], [108, 44], [98, 30]]);
        fillAndInk(ctx, spec.primary, ink, 0.85);
      }
      break;
    }

    case 'centaur':
    case 'unicorn':
    case 'pegasus': {
      if (spec.arch === 'pegasus') {
        drawFeatheredWing(ctx, cx - 2, 56, 1, 50, spec.primary, spec.secondary, ink);
        drawFeatheredWing(ctx, cx + 8, 56, -1, 48, mixHex(spec.secondary, '#b8c8db', 0.25), spec.primary, ink);
      }
      drawSteedBase(
        ctx,
        {
          coat: spec.primary,
          dark: shadeHex(spec.primary, 0.48),
          mane: spec.arch === 'centaur' ? '#2e1b10' : mixHex(spec.secondary, '#ffffff', 0.35),
          showHead: spec.arch !== 'centaur',
          reins: false,
          offsetX: spec.arch === 'centaur' ? -4 : 0,
        },
        ink,
      );
      if (spec.arch === 'centaur') {
        // Broad shaded muscular warrior torso joining equine chest cleanly
        const sk = '#d4a37d';
        const trG = ctx.createLinearGradient(58, 34, 84, 64);
        trG.addColorStop(0, mixHex(sk, '#fff0dc', 0.25));
        trG.addColorStop(0.6, sk); trG.addColorStop(1, '#8c5d3f');
        polyPath(ctx, [[62, 62], [58, 40], [72, 34], [86, 40], [80, 62]]);
        fillAndInk(ctx, trG, ink, 1.15);
        // Leather baldric & shoulder strap
        ctx.strokeStyle = spec.secondary; ctx.lineWidth = 4.2;
        ctx.beginPath(); ctx.moveTo(60, 40); ctx.lineTo(79, 59); ctx.stroke();
        // Flowing wild hair & sculpted face
        polyPath(ctx, [[63, 35], [63, 21], [72, 16], [82, 22], [80, 35]]);
        fillAndInk(ctx, '#3b2416', ink, 0.9);
        drawSculptedFace(ctx, 73, 28, 5.5, sk, ink);
        // Leaf-bladed wooden spear + round bronze-rimmed buckler
        ctx.strokeStyle = ink; ctx.lineWidth = 3.8;
        ctx.beginPath(); ctx.moveTo(74, 56); ctx.lineTo(106, 16); ctx.stroke();
        ctx.strokeStyle = '#6e4724'; ctx.lineWidth = 2.0; ctx.stroke();
        polyPath(ctx, [[102, 21], [112, 11], [108, 23]]);
        fillAndInk(ctx, metallicGrad(ctx, 102, 11, 112, 23, '#dce4eb'), ink, 0.85);
        ctx.beginPath(); ctx.arc(60, 52, 8.5, 0, Math.PI * 2);
        fillAndInk(ctx, '#5c3c22', spec.accent, 1.8);
      } else if (spec.arch === 'unicorn') {
        polyPath(ctx, [[90, 37], [111, 14], [96, 41]]);
        fillAndInk(ctx, metallicGrad(ctx, 90, 14, 111, 41, spec.accent, '#ffffff', '#6b5c24'), ink, 0.9);
      }
      break;
    }

    case 'naga': {
      // Tapered sinuous coiled emerald-cerulean serpent tail with belly plates & dorsal scale sheen
      const tPts: Array<[number, number, number]> = [
        [28, 92, 5], [38, 104, 8], [58, 108, 10], [82, 100, 11],
        [92, 84, 10], [76, 74, 9], [64, 64, 9.5],
      ];
      // Outer tapered tail silhouette via curved polygon ribbon
      ctx.beginPath();
      for (let i = 0; i < tPts.length; i++) {
        const [px, py, r] = tPts[i];
        if (i === 0) ctx.moveTo(px - r * 0.4, py - r);
        else ctx.lineTo(px, py - r);
      }
      for (let i = tPts.length - 1; i >= 0; i--) {
        const [px, py, r] = tPts[i];
        ctx.lineTo(px, py + r);
      }
      ctx.closePath();
      const sG = ctx.createLinearGradient(28, 64, 96, 112);
      sG.addColorStop(0, mixHex(spec.primary, '#7cf2e8', 0.34));
      sG.addColorStop(0.5, spec.primary);
      sG.addColorStop(1, shadeHex(spec.primary, 0.42));
      fillAndInk(ctx, sG, ink, 1.3);
      // Cream segmented belly bands
      ctx.strokeStyle = rgba(spec.secondary, 0.65);
      ctx.lineWidth = 1.6;
      for (const [bx, by, br] of [[44, 104, 5], [56, 107, 6], [69, 104, 6], [82, 97, 5]]) {
        ctx.beginPath(); ctx.moveTo(bx - 2, by - br); ctx.lineTo(bx + 2, by + br); ctx.stroke();
      }

      // 6 gracefully tapered articulated arms holding curved steel scimitars
      const armDefs: Array<[number, number, number, number, number, number]> = [
        [52, 44, 38, 30, 18, 16],
        [52, 50, 34, 48, 16, 42],
        [54, 56, 38, 68, 22, 64],
        [76, 44, 90, 30, 110, 16],
        [76, 50, 94, 48, 112, 42],
        [74, 56, 90, 68, 106, 64],
      ];
      for (const [ax, ay, mx, my, ex, ey] of armDefs) {
        drawTaperedLimb(ctx, ax, ay, mx, my, mx + (mx < 64 ? -4 : 4), my + 4, 3.6, 2.2, spec.primary, ink);
        drawCraftedSword(ctx, mx, my + 2, ex, ey, {
          bladeLight: '#edf2f7',
          bladeDark: '#5b6b7c',
          guard: spec.accent,
          width: 3.1,
          hiltLen: 5,
          curved: true,
          ink,
        });
      }

      // Golden armored bodice & waist belt
      polyPath(ctx, [[52, 40], [76, 40], [72, 66], [56, 66]]);
      fillAndInk(ctx, metallicGrad(ctx, 52, 40, 76, 66, spec.secondary, '#fff6cc', '#5c4214'), ink, 1.15);
      polyPath(ctx, [[54, 60], [74, 60], [72, 68], [56, 68]]);
      fillAndInk(ctx, metallicGrad(ctx, 54, 60, 74, 68, spec.accent), ink, 0.9);

      // Ornate cobra-crest crown framing sculpted cerulean face
      polyPath(ctx, [[48, 36], [48, 16], [64, 8], [80, 16], [80, 36], [64, 44]]);
      fillAndInk(ctx, metallicGrad(ctx, 48, 8, 80, 44, spec.accent, '#fff8c4', '#4d3a10'), ink, 1.15);
      drawSculptedFace(ctx, 64, 28, 7.2, mixHex(spec.primary, '#7cf2e8', 0.25), ink, '#fff5aa');
      // Crown sapphire jewel
      polyPath(ctx, [[64, 12], [68, 17], [64, 21], [60, 17]]);
      fillAndInk(ctx, spec.glow ?? '#38bdf8', ink, 0.8);
      break;
    }

    case 'genie': {
      // Swirling mystical smoke/flame vortex lower body
      const vxG = ctx.createLinearGradient(34, 60, 94, 110);
      vxG.addColorStop(0, mixHex(spec.primary, '#ffffff', 0.35));
      vxG.addColorStop(0.5, spec.primary);
      vxG.addColorStop(1, shadeHex(spec.primary, 0.42));
      ctx.beginPath();
      ctx.moveTo(52, 60);
      ctx.bezierCurveTo(44, 78, 84, 84, 72, 108);
      ctx.quadraticCurveTo(56, 98, 42, 106);
      ctx.quadraticCurveTo(56, 86, 76, 60);
      ctx.closePath();
      fillAndInk(ctx, vxG, ink, 1.2);
      // Broad muscular elemental torso + golden bracers & sash
      polyPath(ctx, [[44, 38], [84, 38], [74, 64], [54, 64]]);
      fillAndInk(ctx, vxG, ink, 1.2);
      polyPath(ctx, [[52, 58], [76, 58], [74, 68], [54, 68]]);
      fillAndInk(ctx, spec.accent, ink, 0.95);
      drawTaperedLimb(ctx, 44, 42, 28, 56, 36, 70, 6.6, 4.0, vxG, ink);
      drawTaperedLimb(ctx, 84, 42, 100, 54, 92, 68, 6.6, 4.0, vxG, ink);
      drawSculptedFace(ctx, 64, 28, 7.2, spec.primary, ink, spec.accent);
      polyPath(ctx, [[52, 24], [56, 12], [64, 9], [72, 12], [76, 24]]);
      fillAndInk(ctx, spec.secondary, ink, 1.0);
      break;
    }

    case 'dendroid': {
      // Wide gnarled spreading roots gripping the earth
      const barkG = ctx.createLinearGradient(34, 28, 94, 108);
      barkG.addColorStop(0, mixHex(spec.primary, '#c4a678', 0.24));
      barkG.addColorStop(0.55, spec.primary);
      barkG.addColorStop(1, '#26180d');
      polyPath(ctx, [
        [24, 108], [38, 94], [46, 74], [38, 44], [54, 34], [74, 34], [90, 44], [82, 74],
        [92, 94], [104, 108], [84, 104], [74, 88], [64, 98], [54, 88], [44, 104],
      ]);
      fillAndInk(ctx, barkG, ink, 1.3);
      // Deep vertical bark furrows
      ctx.strokeStyle = rgba(ink, 0.48);
      ctx.lineWidth = 1.0;
      for (const [fx, fy0, fy1] of [[50, 46, 86], [58, 52, 92], [66, 48, 88], [75, 44, 84]]) {
        ctx.beginPath(); ctx.moveTo(fx, fy0); ctx.quadraticCurveTo(fx - 2, (fy0 + fy1) * 0.5, fx + 1, fy1); ctx.stroke();
      }
      // Twisting asymmetrical branch arms ending in twig claws
      drawTaperedLimb(ctx, 40, 46, 22, 60, 18, 82, 8.2, 3.6, barkG, ink);
      drawTaperedLimb(ctx, 88, 46, 104, 58, 108, 76, 8.2, 3.6, barkG, ink);
      // Shadowy hollow face & glowing amber-green eyes
      polyPath(ctx, [[54, 48], [64, 42], [74, 48], [71, 58], [57, 58]]);
      ctx.fillStyle = '#1c120a'; ctx.fill();
      ctx.fillStyle = spec.accent;
      ctx.beginPath(); ctx.arc(59, 51, 2.2, 0, Math.PI * 2); ctx.arc(69, 51, 2.2, 0, Math.PI * 2); ctx.fill();
      // Layered painterly leaf canopy + hanging moss vines
      drawFoliageCluster(ctx, 64, 24, 34, 18, { light: '#7db850', base: spec.secondary, dark: '#1a3614', ink, accent: spec.accent }, 41, 11);
      ctx.strokeStyle = rgba(spec.secondary, 0.8);
      ctx.lineWidth = 1.6;
      for (const mx of [44, 56, 74, 86]) {
        ctx.beginPath(); ctx.moveTo(mx, 34); ctx.quadraticCurveTo(mx - 2, 46, mx + 1, 54); ctx.stroke();
      }
      break;
    }

    case 'golem': {
      const mG = ctx.createLinearGradient(34, 22, 92, 108);
      mG.addColorStop(0, mixHex(spec.primary, '#ffffff', 0.25));
      mG.addColorStop(0.55, spec.primary); mG.addColorStop(1, shadeHex(spec.primary, 0.44));
      drawTaperedLimb(ctx, 50, 74, 46, 92, 44, 108, 10.5, 8.5, spec.secondary, ink);
      drawTaperedLimb(ctx, 78, 74, 82, 92, 84, 108, 10.5, 8.5, spec.secondary, ink);
      polyPath(ctx, [[42, 74], [36, 38], [52, 30], [76, 30], [92, 38], [86, 74], [64, 78]]);
      fillAndInk(ctx, mG, ink, 1.35);
      // Heavy riveted stone/iron bevel seams & glowing chest rune core
      ctx.strokeStyle = rgba(ink, 0.45); ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(42, 52); ctx.lineTo(86, 52); ctx.moveTo(64, 32); ctx.lineTo(64, 74); ctx.stroke();
      polyPath(ctx, [[64, 44], [70, 52], [64, 60], [58, 52]]);
      fillAndInk(ctx, spec.accent, ink, 0.9);
      // Massive block gauntlets
      drawTaperedLimb(ctx, 38, 42, 24, 62, 24, 86, 10.0, 9.2, mG, ink);
      drawTaperedLimb(ctx, 90, 42, 104, 60, 102, 84, 10.0, 9.2, mG, ink);
      polyPath(ctx, [[54, 32], [55, 19], [64, 15], [73, 19], [74, 32]]);
      fillAndInk(ctx, spec.secondary, ink, 1.2);
      ctx.fillStyle = spec.accent;
      ctx.beginPath(); ctx.arc(60, 25, 2.0, 0, Math.PI * 2); ctx.arc(68, 25, 2.0, 0, Math.PI * 2); ctx.fill();
      break;
    }

    case 'giant': {
      // Classical bronze-and-marble Storm Titan colossus
      const bodyG = ctx.createLinearGradient(36, 20, 92, 108);
      bodyG.addColorStop(0, '#fffdf5');
      bodyG.addColorStop(0.5, spec.primary);
      bodyG.addColorStop(1, '#586d85');
      // Sculpted greaved legs
      drawTaperedLimb(ctx, 54, 74, 48, 92, 46, 108, 9.5, 6.0, spec.secondary, ink);
      drawTaperedLimb(ctx, 74, 74, 80, 92, 82, 108, 9.5, 6.0, spec.secondary, ink);
      // Pteruges war-skirt
      for (let i = 0; i < 5; i++) {
        const px = 48 + i * 7;
        polyPath(ctx, [[px, 68], [px + 6, 68], [px + 5, 86], [px + 1, 86]]);
        fillAndInk(ctx, i % 2 === 0 ? spec.secondary : spec.accent, ink, 0.85);
      }
      // Muscular marble/bronze cuirass & embossed breast
      polyPath(ctx, [[44, 68], [38, 38], [52, 32], [76, 32], [90, 38], [84, 68], [64, 73]]);
      fillAndInk(ctx, bodyG, ink, 1.3);
      ctx.strokeStyle = spec.accent; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.strokeStyle = rgba('#586d85', 0.45); ctx.lineWidth = 1.0;
      ctx.beginPath(); ctx.moveTo(46, 48); ctx.quadraticCurveTo(56, 54, 64, 48); ctx.quadraticCurveTo(72, 54, 82, 48); ctx.stroke();
      // Arms & sculpted bronze pauldrons
      drawTaperedLimb(ctx, 40, 42, 26, 60, 28, 80, 8.6, 5.4, bodyG, ink);
      drawTaperedLimb(ctx, 88, 42, 100, 56, 98, 74, 8.6, 5.4, bodyG, ink);
      for (const dir of [-1, 1]) {
        ctx.beginPath(); ctx.ellipse(64 + dir * 23, 39, 10.5, 7.6, dir * 0.25, 0, Math.PI * 2);
        fillAndInk(ctx, metallicGrad(ctx, 64 + dir * 23 - 10, 32, 64 + dir * 23 + 10, 46, spec.secondary, '#dceeff', '#162440'), ink, 1.15);
      }
      // Crested Corinthian helm with glowing storm eyes
      polyPath(ctx, [[55, 34], [55, 19], [64, 14], [73, 19], [73, 34]]);
      fillAndInk(ctx, metallicGrad(ctx, 55, 14, 73, 34, spec.secondary, '#ffffff', '#182438'), ink, 1.15);
      polyPath(ctx, [[64, 14], [54, 4], [70, 5], [75, 14]]);
      fillAndInk(ctx, spec.accent, ink, 0.9);
      ctx.fillStyle = spec.glow ?? '#7cd8ff';
      ctx.beginPath(); ctx.arc(60, 25, 2.0, 0, Math.PI * 2); ctx.arc(68, 25, 2.0, 0, Math.PI * 2); ctx.fill();
      // Crafted greatsword + delicate forked lightning arcs
      drawCraftedSword(ctx, 98, 72, 108, 16, {
        bladeLight: '#e4f5ff',
        bladeDark: '#4778a8',
        guard: spec.accent,
        glow: spec.glow ?? '#7cd8ff',
        width: 4.8,
        ink,
      });
      if (spec.upgraded) {
        ctx.strokeStyle = '#d6f5ff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(106, 22); ctx.lineTo(116, 30); ctx.lineTo(108, 36); ctx.lineTo(118, 46);
        ctx.moveTo(103, 38); ctx.lineTo(94, 44);
        ctx.stroke();
      }
      break;
    }

    case 'hound': {
      // Predatory low-slung muscular canine with bristled ridge, claws, spiked collars & sculpted wolf heads
      const hg = ctx.createLinearGradient(28, 48, 92, 92);
      hg.addColorStop(0, mixHex(spec.primary, '#ff9c54', 0.24));
      hg.addColorStop(0.55, spec.primary);
      hg.addColorStop(1, '#1a0606');
      drawTaperedLimb(ctx, 38, 76, 30, 93, 34, 108, 6.8, 3.2, shadeHex(spec.primary, 0.7), ink);
      drawTaperedLimb(ctx, 72, 76, 80, 93, 84, 108, 5.8, 3.0, shadeHex(spec.primary, 0.74), ink);
      ctx.beginPath();
      ctx.moveTo(28, 74);
      ctx.bezierCurveTo(30, 52, 58, 48, 78, 56);
      ctx.quadraticCurveTo(84, 72, 68, 82);
      ctx.quadraticCurveTo(38, 86, 28, 74);
      ctx.closePath();
      fillAndInk(ctx, hg, ink, 1.25);
      // Whip-tail
      ctx.strokeStyle = ink; ctx.lineWidth = 3.8;
      ctx.beginPath(); ctx.moveTo(28, 70); ctx.quadraticCurveTo(14, 58, 18, 44); ctx.stroke();
      ctx.strokeStyle = spec.primary; ctx.lineWidth = 1.8; ctx.stroke();
      // Foreground muscular legs
      drawTaperedLimb(ctx, 46, 78, 42, 94, 50, 109, 7.0, 3.4, hg, ink);
      drawTaperedLimb(ctx, 76, 74, 84, 92, 78, 109, 6.0, 3.2, hg, ink);

      const drawWolfHead = (nx: number, ny: number, hx: number, hy: number, scale = 1) => {
        drawTaperedLimb(ctx, nx, ny, (nx + hx) * 0.5, (ny + hy) * 0.5, hx, hy, 5.8 * scale, 4.4 * scale, hg, ink);
        // Spiked iron collar
        ctx.strokeStyle = '#333640'; ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.moveTo(hx - 6, hy - 3); ctx.lineTo(hx - 2, hy + 6); ctx.stroke();
        // Snarling sculpted canine skull, pointed ears, open fanged jaws & tongue
        polyPath(ctx, [
          [hx - 4, hy + 4], [hx - 3, hy - 6 * scale], [hx + 1, hy - 14 * scale],
          [hx + 6, hy - 6 * scale], [hx + 16 * scale, hy - 3 * scale], [hx + 18 * scale, hy + 1],
          [hx + 9 * scale, hy + 2], [hx + 15 * scale, hy + 7 * scale], [hx + 2, hy + 8 * scale],
        ]);
        fillAndInk(ctx, hg, ink, 1.05);
        // Red tongue & sharp white fangs
        ctx.fillStyle = '#c92a2a';
        polyPath(ctx, [[hx + 9 * scale, hy + 2], [hx + 14 * scale, hy + 4], [hx + 10 * scale, hy + 6]]); ctx.fill();
        ctx.fillStyle = '#f5f0e6';
        polyPath(ctx, [[hx + 11 * scale, hy - 1], [hx + 12.5 * scale, hy + 2.5], [hx + 14 * scale, hy - 1]]); ctx.fill();
        ctx.fillStyle = spec.accent;
        ctx.beginPath(); ctx.arc(hx + 6 * scale, hy - 2 * scale, 1.7, 0, Math.PI * 2); ctx.fill();
      };

      if (spec.upgraded) {
        drawWolfHead(68, 56, 76, 36, 0.85);
        drawWolfHead(74, 66, 86, 66, 0.88);
        drawWolfHead(72, 60, 84, 50, 0.96);
      } else {
        drawWolfHead(72, 60, 84, 50, 1.05);
      }
      break;
    }

    case 'vampire': {
      // Dramatic 3/4 gothic dark-fantasy nobleman — billowing midnight cloak, crimson lining & rapier
      const outerG = ctx.createLinearGradient(22, 20, 106, 108);
      outerG.addColorStop(0, '#302838');
      outerG.addColorStop(0.55, '#17131c');
      outerG.addColorStop(1, '#09070c');
      // High scalloped bat-wing collar & flowing midnight cloak
      ctx.beginPath();
      ctx.moveTo(64, 34);
      ctx.quadraticCurveTo(48, 12, 34, 24);
      ctx.bezierCurveTo(22, 46, 18, 82, 28, 106);
      ctx.quadraticCurveTo(44, 96, 56, 108);
      ctx.quadraticCurveTo(64, 100, 72, 108);
      ctx.quadraticCurveTo(84, 96, 100, 106);
      ctx.bezierCurveTo(108, 80, 104, 46, 94, 24);
      ctx.quadraticCurveTo(80, 12, 64, 34);
      ctx.closePath();
      fillAndInk(ctx, outerG, ink, 1.3);

      // Deep shaded crimson velvet inner lining (softened folds, never a flat hexagon!)
      const linG = ctx.createLinearGradient(34, 26, 92, 104);
      linG.addColorStop(0, '#a32436');
      linG.addColorStop(0.55, spec.secondary);
      linG.addColorStop(1, '#24050c');
      ctx.beginPath();
      ctx.moveTo(64, 36);
      ctx.quadraticCurveTo(48, 22, 40, 32);
      ctx.quadraticCurveTo(34, 62, 40, 102);
      ctx.quadraticCurveTo(64, 94, 88, 102);
      ctx.quadraticCurveTo(94, 62, 88, 32);
      ctx.quadraticCurveTo(80, 22, 64, 36);
      ctx.closePath();
      fillAndInk(ctx, linG, ink, 1.0);
      ctx.strokeStyle = rgba(ink, 0.35);
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(46, 40); ctx.lineTo(44, 96);
      ctx.moveTo(82, 40); ctx.lineTo(84, 96);
      ctx.stroke();

      // Dark boots & ornate filigree doublet
      drawTaperedLimb(ctx, 56, 74, 52, 92, 50, 108, 6.4, 4.0, '#1a1520', ink);
      drawTaperedLimb(ctx, 72, 74, 76, 92, 78, 108, 6.4, 4.0, '#1a1520', ink);
      polyPath(ctx, [[50, 38], [78, 38], [72, 74], [56, 74]]);
      fillAndInk(ctx, metallicGrad(ctx, 50, 38, 78, 74, '#2a2433', '#52495e', '#110d17'), ink, 1.2);
      // Crimson chest filigree & silver collar brooch
      ctx.strokeStyle = '#c42e3b'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(64, 42); ctx.lineTo(64, 70); ctx.moveTo(56, 46); ctx.lineTo(72, 46); ctx.stroke();
      ctx.fillStyle = '#d8e0eb';
      ctx.beginPath(); ctx.arc(64, 39, 2.4, 0, Math.PI * 2); ctx.fill();

      // Slicked-back widow's-peak hair & pale chiseled face
      polyPath(ctx, [[55, 28], [56, 17], [64, 15], [72, 17], [73, 28], [64, 21]]);
      fillAndInk(ctx, '#141118', ink, 0.9);
      drawSculptedFace(ctx, 64, 29, 6.2, '#e3dce0', ink, '#ff2e2e');

      // Raised gauntleted hand conjuring subtle blood-mist orb + slender silver rapier
      drawTaperedLimb(ctx, 50, 42, 38, 50, 36, 40, 4.8, 3.0, '#1f1b26', ink);
      const orbG = ctx.createRadialGradient(36, 36, 1, 36, 36, 11);
      orbG.addColorStop(0, '#ff8080'); orbG.addColorStop(0.45, rgba('#b81d2c', 0.65)); orbG.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orbG;
      ctx.beginPath(); ctx.arc(36, 36, 11, 0, Math.PI * 2); ctx.fill();

      drawTaperedLimb(ctx, 78, 42, 88, 56, 86, 66, 4.8, 3.0, '#1f1b26', ink);
      drawCraftedSword(ctx, 86, 66, 108, 28, {
        bladeLight: '#e8eef5',
        bladeDark: '#5b6675',
        guard: '#d4dce6',
        hilt: '#2b121c',
        width: 2.8,
        hiltLen: 6,
        ink,
      });
      break;
    }

    case 'pit_fiend': {
      // Hulking hunched muscular crimson brute with curved ram horns, spiked pauldron & curling flame whip
      const fG = ctx.createLinearGradient(34, 24, 94, 108);
      fG.addColorStop(0, mixHex(spec.primary, '#ff9c54', 0.28));
      fG.addColorStop(0.55, spec.primary); fG.addColorStop(1, '#260808');
      drawTaperedLimb(ctx, 50, 74, 42, 92, 46, 108, 9.2, 5.2, shadeHex(spec.primary, 0.72), ink);
      drawTaperedLimb(ctx, 76, 74, 84, 92, 80, 108, 9.2, 5.2, shadeHex(spec.primary, 0.72), ink);
      // Tattered dark battle-kilt
      polyPath(ctx, [[46, 68], [82, 68], [86, 88], [72, 82], [64, 90], [56, 82], [42, 88]]);
      fillAndInk(ctx, '#2b1012', ink, 1.15);
      // Massive hunched torso + sculpted pectorals
      polyPath(ctx, [[42, 68], [32, 40], [52, 28], [78, 28], [94, 42], [82, 68], [64, 72]]);
      fillAndInk(ctx, fG, ink, 1.3);
      ctx.strokeStyle = rgba(ink, 0.4); ctx.lineWidth = 1.0;
      ctx.beginPath(); ctx.moveTo(46, 48); ctx.quadraticCurveTo(56, 56, 64, 48); ctx.quadraticCurveTo(72, 56, 82, 48); ctx.stroke();
      // Heavy spiked pauldron on left shoulder
      ctx.beginPath(); ctx.ellipse(40, 38, 10, 7, -0.35, 0, Math.PI * 2);
      fillAndInk(ctx, '#383034', ink, 1.1);
      polyPath(ctx, [[34, 34], [26, 20], [42, 32]]);
      fillAndInk(ctx, '#d4c4a8', ink, 0.9);
      // Swept muscular arms
      drawTaperedLimb(ctx, 36, 42, 22, 62, 26, 82, 8.6, 5.4, fG, ink);
      drawTaperedLimb(ctx, 90, 44, 102, 56, 94, 70, 8.6, 5.4, fG, ink);
      // Fierce horned brute head with curved ram horns
      polyPath(ctx, [[54, 36], [56, 20], [64, 16], [72, 20], [74, 36], [64, 40]]);
      fillAndInk(ctx, fG, ink, 1.15);
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(64 + dir * 7, 22);
        ctx.bezierCurveTo(64 + dir * 22, 10, 64 + dir * 24, 30, 64 + dir * 13, 32);
        ctx.strokeStyle = ink; ctx.lineWidth = 5.4; ctx.stroke();
        ctx.strokeStyle = '#d4c4a8'; ctx.lineWidth = 3.0; ctx.stroke();
      }
      ctx.fillStyle = '#ffdd59';
      ctx.beginPath(); ctx.arc(60, 26, 1.9, 0, Math.PI * 2); ctx.arc(68, 26, 1.9, 0, Math.PI * 2); ctx.fill();
      // Curling sinuous flame whip (not a straight stick!)
      ctx.strokeStyle = rgba('#ff6624', 0.45); ctx.lineWidth = 7.0;
      ctx.beginPath(); ctx.moveTo(94, 70); ctx.bezierCurveTo(118, 52, 114, 22, 92, 14); ctx.stroke();
      ctx.strokeStyle = '#ffaa38'; ctx.lineWidth = 2.6; ctx.stroke();
      break;
    }

    case 'devil': {
      // Tall gaunt infernal aristocrat — dark tattered leather wing-mantle, obsidian armor, curved horns & scythe
      drawDragonWing(ctx, cx - 2, 48, 1, 46, '#2e161d', '#5c4132', ink, '#7a2c2e');
      drawDragonWing(ctx, cx + 6, 48, -1, 44, '#1f0f15', '#4a3327', ink, '#5c1f22');
      // Tall slender legs & cloven greaves
      drawTaperedLimb(ctx, 56, 72, 52, 92, 50, 108, 6.2, 3.6, '#26141a', ink);
      drawTaperedLimb(ctx, 72, 72, 76, 92, 78, 108, 6.2, 3.6, '#26141a', ink);
      // Obsidian-crimson plated chest & long regal infernal loincloth
      polyPath(ctx, [[56, 68], [72, 68], [68, 100], [64, 94], [60, 100]]);
      fillAndInk(ctx, spec.primary, spec.accent, 1.0);
      polyPath(ctx, [[48, 68], [46, 38], [64, 34], [82, 38], [80, 68], [64, 73]]);
      fillAndInk(ctx, metallicGrad(ctx, 46, 34, 82, 73, spec.primary, '#a64d4d', '#12080d'), ink, 1.25);
      // Sculpted gaunt face, pointed goatee & tall curved black horns
      drawSculptedFace(ctx, 64, 27, 6.0, '#782224', ink, '#ffe066', '#140c10');
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(64 + dir * 5, 20);
        ctx.bezierCurveTo(64 + dir * 10, 8, 64 + dir * 18, 4, 64 + dir * 14, 1);
        ctx.quadraticCurveTo(64 + dir * 12, 10, 64 + dir * 7, 22);
        ctx.closePath();
        fillAndInk(ctx, '#1b141a', '#705860', 0.9);
      }
      // Curved obsidian scythe/halberd with subtle sulfurous glow
      ctx.strokeStyle = ink; ctx.lineWidth = 4.0;
      ctx.beginPath(); ctx.moveTo(46, 98); ctx.lineTo(94, 16); ctx.stroke();
      ctx.strokeStyle = '#5c4230'; ctx.lineWidth = 2.0; ctx.stroke();
      polyPath(ctx, [[90, 20], [114, 18], [108, 36], [96, 26]]);
      fillAndInk(ctx, metallicGrad(ctx, 90, 18, 114, 36, '#473642', spec.accent, '#140c12'), ink, 1.0);
      break;
    }

    case 'demon': {
      // Muscular horned brute with curved bull horns & iron bracers
      const dG = ctx.createLinearGradient(36, 24, 92, 108);
      dG.addColorStop(0, mixHex(spec.primary, '#ffb078', 0.25));
      dG.addColorStop(0.55, spec.primary); dG.addColorStop(1, '#240a0a');
      drawTaperedLimb(ctx, 52, 74, 46, 92, 48, 108, 8.6, 5.0, shadeHex(spec.primary, 0.72), ink);
      drawTaperedLimb(ctx, 76, 74, 82, 92, 80, 108, 8.6, 5.0, shadeHex(spec.primary, 0.72), ink);
      polyPath(ctx, [[44, 72], [38, 40], [64, 34], [90, 40], [84, 72], [64, 76]]);
      fillAndInk(ctx, dG, ink, 1.25);
      drawTaperedLimb(ctx, 40, 44, 26, 62, 30, 82, 8.0, 5.2, dG, ink);
      drawTaperedLimb(ctx, 88, 44, 102, 62, 98, 82, 8.0, 5.2, dG, ink);
      // Iron bracers
      ctx.fillStyle = '#47434a';
      ctx.fillRect(24, 68, 11, 8); ctx.fillRect(93, 68, 11, 8);
      drawSculptedFace(ctx, 64, 29, 7.0, spec.primary, ink, '#ffe066');
      for (const dir of [-1, 1]) {
        polyPath(ctx, [[64 + dir * 7, 25], [64 + dir * 22, 11], [64 + dir * 12, 28]]);
        fillAndInk(ctx, spec.accent, ink, 1.0);
      }
      break;
    }

    case 'pikeman': {
      // Distinct Castle polearm footman — kettle/morion helm, visible face, blue gambeson & long crescent halberd
      drawTaperedLimb(ctx, 56, 74, 52, 92, 50, 108, 6.4, 4.0, spec.secondary, ink);
      drawTaperedLimb(ctx, 72, 74, 76, 92, 78, 108, 6.4, 4.0, spec.secondary, ink);
      // Gambeson skirt
      polyPath(ctx, [[49, 64], [79, 64], [83, 86], [64, 80], [45, 86]]);
      fillAndInk(ctx, spec.secondary, spec.accent, 1.0);
      // Steel cuirass
      polyPath(ctx, [[50, 40], [78, 40], [74, 68], [54, 68]]);
      fillAndInk(ctx, metallicGrad(ctx, 50, 40, 78, 68, spec.primary, '#ffffff', '#2e3745'), ink, 1.15);
      // Visible shaded face + wide-brimmed steel kettle/morion helm
      drawSculptedFace(ctx, 64, 30, 6.2, '#e3be9e', ink);
      polyPath(ctx, [[46, 25], [53, 15], [64, 10], [75, 15], [82, 25], [64, 22]]);
      fillAndInk(ctx, metallicGrad(ctx, 46, 10, 82, 25, spec.primary, '#ffffff', '#36404f'), ink, 1.1);
      // Long diagonal pike/halberd with gold tassel
      ctx.strokeStyle = ink; ctx.lineWidth = 4.2;
      ctx.beginPath(); ctx.moveTo(46, 98); ctx.lineTo(96, 12); ctx.stroke();
      ctx.strokeStyle = '#6e4724'; ctx.lineWidth = 2.2; ctx.stroke();
      polyPath(ctx, [[90, 20], [105, 19], [101, 33], [88, 29]]);
      fillAndInk(ctx, metallicGrad(ctx, 88, 19, 105, 33, '#dce4eb', '#fff', '#475569'), ink, 0.95);
      polyPath(ctx, [[92, 19], [101, 5], [96, 21]]);
      fillAndInk(ctx, '#eef2f6', ink, 0.9);
      polyPath(ctx, [[91, 29], [86, 38], [95, 35]]);
      fillAndInk(ctx, spec.accent, ink, 0.7);
      break;
    }

    case 'swordsman': {
      // Distinct Castle Paladin/Crusader — crested silver greathelm, gold cross surcoat, beveled heater shield & broadsword
      polyPath(ctx, [[46, 40], [28, 92], [64, 88], [96, 92], [80, 40]]);
      fillAndInk(ctx, shadeHex(spec.secondary, 0.76), ink, 1.0);
      drawTaperedLimb(ctx, 56, 74, 52, 92, 50, 108, 6.8, 4.2, spec.primary, ink);
      drawTaperedLimb(ctx, 72, 74, 76, 92, 78, 108, 6.8, 4.2, spec.primary, ink);
      // Surcoat + golden cross emblem
      polyPath(ctx, [[48, 38], [80, 38], [76, 80], [52, 80]]);
      fillAndInk(ctx, spec.upgraded ? '#f0f3f7' : spec.primary, ink, 1.15);
      ctx.strokeStyle = spec.upgraded ? spec.accent : spec.secondary;
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(64, 42); ctx.lineTo(64, 76); ctx.moveTo(54, 52); ctx.lineTo(74, 52); ctx.stroke();
      // Layered pauldrons
      for (const dir of [-1, 1]) {
        ctx.beginPath(); ctx.ellipse(64 + dir * 16, 44, 8, 6.5, dir * 0.2, 0, Math.PI * 2);
        fillAndInk(ctx, metallicGrad(ctx, 64 + dir * 16 - 8, 38, 64 + dir * 16 + 8, 50, spec.primary, '#fff', '#36404f'), ink, 1.05);
      }
      // Crested silver greathelm with gold plume
      polyPath(ctx, [[54, 38], [55, 22], [64, 16], [73, 22], [74, 38], [64, 42]]);
      fillAndInk(ctx, metallicGrad(ctx, 54, 16, 74, 42, spec.primary, '#ffffff', '#2e3847'), ink, 1.15);
      ctx.fillStyle = '#140f16'; ctx.fillRect(58, 25, 12, 2.8);
      polyPath(ctx, [[64, 16], [52, 6], [42, 16], [56, 17]]);
      fillAndInk(ctx, spec.accent, ink, 0.9);
      // Beveled heater shield with cross
      polyPath(ctx, [[32, 48], [52, 48], [50, 74], [42, 84], [34, 74]]);
      fillAndInk(ctx, spec.secondary, spec.accent, 1.5);
      ctx.strokeStyle = spec.accent; ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.moveTo(42, 51); ctx.lineTo(42, 78); ctx.moveTo(35, 61); ctx.lineTo(49, 61); ctx.stroke();
      // Crafted raised broadsword
      drawCraftedSword(ctx, 84, 62, 102, 16, {
        bladeLight: '#f0f5fa',
        bladeDark: '#5b6778',
        guard: spec.accent,
        glow: spec.upgraded ? '#ffe478' : undefined,
        width: 4.8,
        ink,
      });
      break;
    }

    case 'lich':
    case 'wight': {
      // Multi-layered tattered spectral shroud dissolving into ghostly mist at hem
      const rg = ctx.createLinearGradient(36, 20, 92, 108);
      rg.addColorStop(0, mixHex(spec.primary, '#d8c4ff', 0.28));
      rg.addColorStop(0.6, spec.primary);
      rg.addColorStop(1, rgba(spec.primary, 0.08));
      ctx.beginPath();
      ctx.moveTo(48, 38); ctx.lineTo(80, 38);
      ctx.quadraticCurveTo(88, 72, 92, 106);
      ctx.lineTo(78, 96); ctx.lineTo(68, 108); ctx.lineTo(58, 95); ctx.lineTo(46, 108); ctx.lineTo(36, 98);
      ctx.quadraticCurveTo(40, 72, 48, 38);
      ctx.closePath();
      fillAndInk(ctx, rg, ink, 1.2);
      // Hooded cowl & dark void with glowing eyes
      polyPath(ctx, [[48, 42], [52, 20], [64, 12], [76, 20], [80, 42]]);
      fillAndInk(ctx, shadeHex(spec.primary, 0.85), ink, 1.15);
      ctx.fillStyle = '#0d0a12';
      ctx.beginPath(); ctx.ellipse(64, 30, 6.5, 8.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = spec.accent;
      ctx.beginPath(); ctx.arc(61, 29, 1.8, 0, Math.PI * 2); ctx.arc(67, 29, 1.8, 0, Math.PI * 2); ctx.fill();
      if (spec.arch === 'wight') {
        // Curved ghostly scythe
        ctx.strokeStyle = ink; ctx.lineWidth = 3.6;
        ctx.beginPath(); ctx.moveTo(44, 98); ctx.lineTo(92, 18); ctx.stroke();
        ctx.strokeStyle = '#6c7a89'; ctx.lineWidth = 1.8; ctx.stroke();
        drawCraftedSword(ctx, 90, 20, 114, 28, {
          bladeLight: '#b5f7e8',
          bladeDark: '#2e6e78',
          glow: spec.glow,
          width: 4.0,
          hiltLen: 2,
          curved: true,
          ink,
        });
      } else {
        // Skull-crowned necromantic staff
        ctx.strokeStyle = ink; ctx.lineWidth = 4.0;
        ctx.beginPath(); ctx.moveTo(86, 102); ctx.lineTo(92, 20); ctx.stroke();
        ctx.strokeStyle = '#4f3822'; ctx.lineWidth = 2.0; ctx.stroke();
        ctx.fillStyle = spec.accent;
        ctx.beginPath(); ctx.arc(92, 16, 6.5, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }

    case 'skeleton': {
      // Exposed ribcage over tattered dark tunic, skull + dented helm, notched shield & curved scimitar
      drawTaperedLimb(ctx, 56, 74, 52, 92, 50, 108, 3.8, 2.8, spec.primary, ink);
      drawTaperedLimb(ctx, 72, 74, 76, 92, 78, 108, 3.8, 2.8, spec.primary, ink);
      polyPath(ctx, [[52, 42], [76, 42], [73, 74], [55, 74]]);
      fillAndInk(ctx, '#262129', ink, 1.05);
      // Exposed curved ivory ribs
      ctx.strokeStyle = spec.primary; ctx.lineWidth = 2.2;
      for (const ry of [48, 54, 60]) {
        ctx.beginPath(); ctx.moveTo(55, ry); ctx.quadraticCurveTo(64, ry + 3, 73, ry); ctx.stroke();
      }
      // Sculpted skull + dented iron helm cap
      polyPath(ctx, [[56, 38], [56, 24], [64, 19], [72, 24], [72, 38], [67, 41], [61, 41]]);
      fillAndInk(ctx, '#e6dfd0', ink, 1.1);
      polyPath(ctx, [[55, 25], [58, 16], [64, 14], [70, 16], [73, 25]]);
      fillAndInk(ctx, '#5c5961', ink, 1.0);
      ctx.fillStyle = '#140f16';
      ctx.beginPath(); ctx.arc(61, 30, 2.0, 0, Math.PI * 2); ctx.arc(67, 30, 2.0, 0, Math.PI * 2); ctx.fill();
      polyPath(ctx, [[34, 48], [52, 48], [50, 74], [42, 82], [35, 72]]);
      fillAndInk(ctx, '#47424a', spec.accent, 1.35);
      drawCraftedSword(ctx, 82, 66, 100, 24, {
        bladeLight: '#cfd6dc',
        bladeDark: '#4f555c',
        guard: '#7a7268',
        glow: spec.glow,
        width: 3.8,
        curved: true,
        ink,
      });
      break;
    }

    default: {
      // Shooter / Zombie / Imp / Dwarf
      const short = spec.arch === 'imp' || spec.arch === 'dwarf';
      const topY = short ? 54 : 38;
      if (spec.arch === 'imp') {
        drawDragonWing(ctx, cx - 2, topY + 14, 1, 30, spec.secondary, spec.accent, ink);
        drawDragonWing(ctx, cx + 2, topY + 14, -1, 30, spec.secondary, spec.accent, ink);
      }
      drawTaperedLimb(ctx, 56, 74, 52, 92, 50, 108, 6.4, 4.0, spec.secondary, ink);
      drawTaperedLimb(ctx, 72, 74, 76, 92, 78, 108, 6.4, 4.0, spec.secondary, ink);
      polyPath(ctx, [[48, topY + 4], [80, topY + 4], [74, 76], [54, 76]]);
      fillAndInk(ctx, metallicGrad(ctx, 48, topY + 4, 80, 76, spec.primary, '#fff8e8', '#1c1824'), ink, 1.15);
      drawSculptedFace(
        ctx,
        64,
        topY - 4,
        6.8,
        spec.arch === 'zombie' ? spec.primary : spec.arch === 'imp' ? spec.primary : '#e3be9e',
        ink,
        spec.arch === 'imp' ? '#ffe066' : '#1e1416',
        spec.arch === 'dwarf' ? '#a64d1f' : undefined,
      );
      if (spec.arch === 'shooter') {
        ctx.strokeStyle = spec.accent; ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.arc(82, topY + 22, 22, -Math.PI * 0.45, Math.PI * 0.45); ctx.stroke();
        ctx.strokeStyle = '#e2dcc8'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(85, topY); ctx.lineTo(85, topY + 44); ctx.stroke();
      } else if (spec.arch === 'dwarf') {
        ctx.strokeStyle = ink; ctx.lineWidth = 3.8;
        ctx.beginPath(); ctx.moveTo(82, 82); ctx.lineTo(98, 40); ctx.stroke();
        ctx.strokeStyle = '#5c3c22'; ctx.lineWidth = 2.0; ctx.stroke();
        polyPath(ctx, [[92, 46], [108, 40], [104, 58], [90, 54]]);
        fillAndInk(ctx, metallicGrad(ctx, 90, 40, 108, 58, '#cfd8e3'), ink, 0.95);
      }
      break;
    }
  }

  ctx.restore();
  applySubtleGrain(ctx, S, S, hashStr(`cr:${creatureId}`), 0.036);
  return canvas;
}
