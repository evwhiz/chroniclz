// =============================================================================
// Chroniclz Adventure Art — Unified Towns, Biome Mines & All 46 Map Objects
// =============================================================================

import { BORDER_GUARD_HEX, getFactionMeta, isCoreFaction } from '../../core/constants';
import { CREATURES } from '../../data/creatures';
import type {
  AdventureObject,
  CoreFactionId,
  FactionId,
  MapObjectType,
} from '../../core/types';
import {
  applySubtleGrain,
  createArtCanvas,
  drawContactShadow,
  drawCrossHatch,
  drawEmbeddedFoundation,
  drawFoliageCluster,
  drawForegroundGroundWrap,
  drawGroundApron,
  drawIsoBox,
  drawRockCrag,
  drawRoofBiomeWeathering,
  drawRoundedRect,
  drawStoneMasonry,
  drawTerrainBlendSkirt,
  fillAndInk,
  hashStr,
  litColor,
  metallicGrad,
  mixHex,
  polyPath,
  resolveBiomeTheme,
  rgba,
  shadeHex,
} from './painterlyCore';

// -----------------------------------------------------------------------------
// Unified Faction Towns (Tiers 0–3 + Grail Monument, Zero Rectangular Overlay!)
// -----------------------------------------------------------------------------

export function renderProceduralTown(
  faction: FactionId,
  tier: 0 | 1 | 2 | 3,
  hasGrail: boolean,
  biomeKey: string,
): HTMLCanvasElement {
  const W = 196;
  const H = 180;
  const { canvas, ctx } = createArtCanvas(W, H, 2);
  const theme = resolveBiomeTheme(biomeKey);
  const seed = hashStr(`town:${faction}:${tier}:${hasGrail ? 1 : 0}:${theme.key}`);
  const cx = W / 2;
  const baseY = H - 18;
  const ink = '#140f16';

  const meta = getFactionMeta(faction);
  const visualFaction: CoreFactionId = isCoreFaction(faction)
    ? faction
    : (meta.visualTemplate ?? 'castle');
  const palettes: Record<
    CoreFactionId,
    { wall: string; wallDark: string; roof: string; accent: string; glow: string; gate: string }
  > = {
    castle: {
      wall: '#d9d0bd',
      wallDark: '#877d6b',
      roof: '#274c8f',
      accent: '#e0b34c',
      glow: '#ffe694',
      gate: '#211812',
    },
    necropolis: {
      wall: '#434152',
      wallDark: '#1e1c29',
      roof: '#3b2454',
      accent: '#4ed1a5',
      glow: '#58f0bc',
      gate: '#0d0b14',
    },
    rampart: {
      wall: '#b8bfa8',
      wallDark: '#5b694e',
      roof: '#2f6e3d',
      accent: '#e3bf59',
      glow: '#bdf07a',
      gate: '#241c13',
    },
    tower: {
      wall: '#dde4eb',
      wallDark: '#7b8c9e',
      roof: '#1f6ba3',
      accent: '#7cd4f5',
      glow: '#a3ebff',
      gate: '#152030',
    },
    inferno: {
      wall: '#423030',
      wallDark: '#1c1212',
      roof: '#8f251b',
      accent: '#f5842c',
      glow: '#ff9d3b',
      gate: '#120808',
    },
  };
  const basePal = palettes[visualFaction];
  const pal = isCoreFaction(faction)
    ? basePal
    : {
        ...basePal,
        roof: meta.secondaryHex,
        accent: meta.accentHex,
        glow: meta.accentHex,
      };

  // Integrated biome-tinted cobbled plaza & directional southeast ambient shadow
  const apronW = 64 + tier * 11;
  drawGroundApron(ctx, cx, baseY + 2, apronW, 22 + tier * 3, theme, seed, {
    yardStyle: 'stone_plaza',
    tufts: visualFaction !== 'inferno',
    pebbles: true,
    intensity: 0.88,
    castShadow: true,
  });

  const drawTower = (
    tx: number,
    ty: number,
    tw: number,
    th: number,
    spireH: number,
    isCentral = false,
  ) => {
    // Cylindrical wrap lighting (warm top-left -> cool slate-violet right)
    const wg = ctx.createLinearGradient(tx - tw / 2, ty - th, tx + tw / 2, ty);
    wg.addColorStop(0, mixHex(pal.wall, '#fff0cc', 0.22));
    wg.addColorStop(0.28, litColor(pal.wall, 'left'));
    wg.addColorStop(0.68, pal.wall);
    wg.addColorStop(1, pal.wallDark);
    drawRoundedRect(ctx, tx - tw / 2, ty - th, tw, th, 2.5);
    fillAndInk(ctx, wg, ink, 1.35);
    drawStoneMasonry(ctx, tx - tw / 2 + 1, ty - th + 1, tw - 2, th - 2, pal.wall, ink, seed + Math.round(tx), 7, 11);
    drawCrossHatch(ctx, tx + tw * 0.1, ty - th + 2, tw * 0.4, th - 4, 5, 0.2, ink);

    // Subtle dark AO shadow beneath parapet overhang
    ctx.fillStyle = rgba(ink, 0.34);
    ctx.fillRect(tx - tw / 2 + 0.5, ty - th, tw - 1, 5);

    // Corbeled parapet collar
    const corbG = ctx.createLinearGradient(tx - tw / 2 - 3, ty - th - 6, tx + tw / 2 + 3, ty - th);
    corbG.addColorStop(0, mixHex(pal.wall, '#fff2d2', 0.28));
    corbG.addColorStop(0.6, pal.wall);
    corbG.addColorStop(1, pal.wallDark);
    ctx.fillStyle = corbG;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.1;
    ctx.fillRect(tx - tw / 2 - 2.5, ty - th - 5.5, tw + 5, 6);
    ctx.strokeRect(tx - tw / 2 - 2.5, ty - th - 5.5, tw + 5, 6);
    // Tiny crenellation notches along parapet
    for (let cxOff = -tw / 2 - 1; cxOff <= tw / 2 - 2; cxOff += 5.5) {
      ctx.fillStyle = corbG;
      ctx.fillRect(tx + cxOff, ty - th - 8.5, 3.2, 3.2);
      ctx.strokeRect(tx + cxOff, ty - th - 8.5, 3.2, 3.2);
    }

    // Two-plane faction roof (lit left slope + deep shaded right slope)
    const rLight = mixHex(pal.roof, '#fff0d0', 0.32);
    const rDark = shadeHex(pal.roof, 0.46);
    const spireTopY = ty - th - spireH * (visualFaction === 'necropolis' ? 1.15 : 1.0);

    if (visualFaction === 'tower') {
      ctx.beginPath();
      ctx.moveTo(tx - tw * 0.58, ty - th - 5);
      ctx.bezierCurveTo(tx - tw * 0.88, ty - th - spireH * 0.45, tx - 5, ty - th - spireH * 0.72, tx, spireTopY);
      ctx.bezierCurveTo(tx + 5, ty - th - spireH * 0.72, tx + tw * 0.88, ty - th - spireH * 0.45, tx + tw * 0.58, ty - th - 5);
      ctx.closePath();
      const rg = ctx.createLinearGradient(tx - tw * 0.7, spireTopY, tx + tw * 0.7, ty - th);
      rg.addColorStop(0, rLight); rg.addColorStop(0.45, pal.roof); rg.addColorStop(1, rDark);
      fillAndInk(ctx, rg, ink, 1.3);
      // Gold band around dome collar
      ctx.strokeStyle = pal.accent; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(tx - tw * 0.56, ty - th - 6); ctx.lineTo(tx + tw * 0.56, ty - th - 6); ctx.stroke();
    } else if (visualFaction === 'rampart') {
      polyPath(ctx, [[tx - tw * 0.68, ty - th - 5], [tx - tw * 0.25, ty - th - spireH * 0.58], [tx, spireTopY], [tx, ty - th - 5]]);
      fillAndInk(ctx, rLight, ink, 1.0);
      polyPath(ctx, [[tx, spireTopY], [tx + tw * 0.25, ty - th - spireH * 0.58], [tx + tw * 0.68, ty - th - 5], [tx, ty - th - 5]]);
      fillAndInk(ctx, rDark, ink, 1.0);
      polyPath(ctx, [[tx - tw * 0.68, ty - th - 5], [tx - tw * 0.25, ty - th - spireH * 0.58], [tx, spireTopY], [tx + tw * 0.25, ty - th - spireH * 0.58], [tx + tw * 0.68, ty - th - 5]]);
      ctx.strokeStyle = ink; ctx.lineWidth = 1.3; ctx.stroke();
    } else if (visualFaction === 'necropolis') {
      polyPath(ctx, [[tx - tw * 0.6, ty - th - 5], [tx - tw * 0.14, ty - th - spireH * 0.6], [tx, spireTopY], [tx, ty - th - 5]]);
      fillAndInk(ctx, mixHex(pal.roof, '#b8a0d8', 0.22), ink, 0.9);
      polyPath(ctx, [[tx, spireTopY], [tx + tw * 0.14, ty - th - spireH * 0.6], [tx + tw * 0.6, ty - th - 5], [tx, ty - th - 5]]);
      fillAndInk(ctx, rDark, ink, 0.9);
      polyPath(ctx, [[tx - tw * 0.6, ty - th - 5], [tx - tw * 0.14, ty - th - spireH * 0.6], [tx, spireTopY], [tx + tw * 0.14, ty - th - spireH * 0.6], [tx + tw * 0.6, ty - th - 5]]);
      ctx.strokeStyle = ink; ctx.lineWidth = 1.3; ctx.stroke();
    } else {
      polyPath(ctx, [[tx - tw * 0.62, ty - th - 5], [tx, spireTopY], [tx, ty - th - 5]]);
      fillAndInk(ctx, rLight, ink, 0.9);
      polyPath(ctx, [[tx, spireTopY], [tx + tw * 0.62, ty - th - 5], [tx, ty - th - 5]]);
      fillAndInk(ctx, rDark, ink, 0.9);
      polyPath(ctx, [[tx - tw * 0.62, ty - th - 5], [tx, spireTopY], [tx + tw * 0.62, ty - th - 5]]);
      ctx.strokeStyle = ink; ctx.lineWidth = 1.3; ctx.stroke();
    }

    // Glowing arched lancet/rose window with soft halo
    const wy = ty - th + 12;
    const wgGlow = ctx.createRadialGradient(tx, wy + 5, 1, tx, wy + 5, isCentral ? 11 : 7);
    wgGlow.addColorStop(0, rgba(pal.glow, 0.72)); wgGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = wgGlow;
    ctx.beginPath(); ctx.arc(tx, wy + 5, isCentral ? 11 : 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal.glow; ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
    if (isCentral) {
      ctx.beginPath(); ctx.arc(tx, wy + 5, 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.roundRect(tx - 2.4, wy, 4.8, 8.5, [2.4, 2.4, 0, 0]); ctx.fill(); ctx.stroke();
    }

    drawRoofBiomeWeathering(
      ctx,
      [[tx, spireTopY]],
      [[tx - tw * 0.58, ty - th - 5], [tx + tw * 0.58, ty - th - 5]],
      theme,
      seed + Math.round(tx * 3 + ty),
    );
    // Finial mast + waving miniature pennant
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(tx, spireTopY); ctx.lineTo(tx, spireTopY - 9); ctx.stroke();
    if (isCentral || tier >= 2) {
      polyPath(ctx, [[tx, spireTopY - 9], [tx + 10, spireTopY - 6.5], [tx, spireTopY - 4]]);
      fillAndInk(ctx, pal.roof, ink, 0.8);
    }
  };

  if (tier >= 2 || hasGrail) {
    const ag = ctx.createRadialGradient(cx, baseY - 56, 8, cx, baseY - 56, 78);
    ag.addColorStop(0, rgba(pal.glow, hasGrail ? 0.34 : 0.16));
    ag.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ag;
    ctx.beginPath(); ctx.arc(cx, baseY - 56, 78, 0, Math.PI * 2); ctx.fill();
  }

  // Rear flanking spires receding slightly for 3/4 depth
  if (tier >= 3) {
    drawTower(cx - 50, baseY - 14, 22, 62, 30);
    drawTower(cx + 50, baseY - 14, 22, 62, 30);
  }
  drawTower(cx - 29, baseY - 10, 22 + tier * 2, 46 + tier * 10, 22 + tier * 3);
  drawTower(cx + 29, baseY - 10, 22 + tier * 2, 46 + tier * 10, 22 + tier * 3);
  drawTower(cx, baseY - 12, 35 + tier * 3, 60 + tier * 12, 34 + tier * 4, true);

  // Outer curtain wall with subtle 3/4 angled side wings & buttresses
  const wallHW = 42 + tier * 11;
  const wallH = 22 + tier * 4;
  const wy = baseY;
  // Irregular embedded bedrock/bastion plinth course anchoring curtain walls into earth
  drawEmbeddedFoundation(ctx, cx, wy + 2, wallHW * 2.1, 24 + tier * 4, 7, theme, mixHex(pal.wallDark, theme.ruinBase, 0.45), seed + 44, {
    entrancePath: false,
  });
  const wg = ctx.createLinearGradient(cx - wallHW, wy - wallH, cx + wallHW, wy);
  wg.addColorStop(0, mixHex(pal.wall, '#fff0cc', 0.18));
  wg.addColorStop(0.52, pal.wall);
  wg.addColorStop(1, mixHex(pal.wallDark, theme.groundDark, 0.35));
  const wallPts: Array<[number, number]> = [[cx - wallHW - 4, wy - 4], [cx - wallHW, wy - wallH - 3], [cx + wallHW, wy - wallH - 3], [cx + wallHW + 4, wy - 4], [cx + wallHW, wy + 1], [cx - wallHW, wy + 1]];
  polyPath(ctx, wallPts);
  ctx.fillStyle = wg;
  ctx.fill();
  drawStoneMasonry(ctx, cx - wallHW, wy - wallH - 2, wallHW * 2, wallH + 1, pal.wall, ink, seed + 51, 6, 11);
  // Ink ONLY side & top walls — NO flat horizontal bottom cutout stroke!
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(wallPts[0][0], wallPts[0][1]);
  ctx.lineTo(wallPts[1][0], wallPts[1][1]);
  ctx.lineTo(wallPts[2][0], wallPts[2][1]);
  ctx.lineTo(wallPts[3][0], wallPts[3][1]);
  ctx.stroke();

  // Vertical stone buttresses along curtain wall
  for (const bx of [-wallHW * 0.55, -18, 18, wallHW * 0.55]) {
    ctx.fillStyle = bx < 0 ? litColor(pal.wall, 'left') : litColor(pal.wall, 'right');
    ctx.strokeStyle = rgba(ink, 0.55); ctx.lineWidth = 0.8;
    ctx.fillRect(cx + bx - 2.5, wy - wallH - 2, 5, wallH + 2);
    ctx.strokeRect(cx + bx - 2.5, wy - wallH - 2, 5, wallH + 2);
  }

  if (tier >= 1) {
    for (let bx = -wallHW + 6; bx <= wallHW - 12; bx += 11) {
      if (Math.abs(bx + 3) < 15) continue;
      ctx.fillStyle = litColor(pal.wall, 'top'); ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
      ctx.fillRect(cx + bx, wy - wallH - 7, 6.5, 4.5);
      ctx.strokeRect(cx + bx, wy - wallH - 7, 6.5, 4.5);
    }
    for (const dir of [-1, 1]) {
      drawTower(cx + dir * wallHW, wy + 2, 16 + tier * 2, wallH + 12 + tier * 4, 15 + tier * 2);
    }
  }

  // Vaulted gatehouse arch, portcullis & feathered cobble causeway ramp
  const cwGrad = ctx.createLinearGradient(cx, wy - 2, cx, wy + 12);
  cwGrad.addColorStop(0, rgba(mixHex(pal.wallDark, theme.roadCobble, 0.55), 0.9));
  cwGrad.addColorStop(0.6, rgba(mixHex(theme.roadDirt, theme.groundBase, 0.35), 0.58));
  cwGrad.addColorStop(1, rgba(theme.groundBase, 0));
  polyPath(ctx, [[cx - 13, wy - 1], [cx + 13, wy - 1], [cx + 22, wy + 12], [cx - 22, wy + 12]]);
  ctx.fillStyle = cwGrad;
  ctx.fill();
  ctx.beginPath(); ctx.roundRect(cx - 12, wy - wallH + 2, 24, wallH - 2, [12, 12, 0, 0]);
  fillAndInk(ctx, pal.gate, pal.accent, 1.45);
  ctx.strokeStyle = rgba('#b0b8c4', 0.55); ctx.lineWidth = 1.0;
  for (let gx = -6; gx <= 6; gx += 4) {
    ctx.beginPath(); ctx.moveTo(cx + gx, wy - wallH + 5); ctx.lineTo(cx + gx, wy); ctx.stroke();
  }
  for (const dir of [-1, 1]) {
    const bgG = ctx.createRadialGradient(cx + dir * 18, wy - wallH + 2, 1, cx + dir * 18, wy - wallH + 2, 7);
    bgG.addColorStop(0, pal.glow); bgG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bgG; ctx.beginPath(); ctx.arc(cx + dir * 18, wy - wallH + 2, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal.glow; ctx.beginPath(); ctx.arc(cx + dir * 18, wy - wallH + 2, 2.8, 0, Math.PI * 2); ctx.fill();
  }

  if (faction === 'rampart') {
    drawFoliageCluster(ctx, cx - wallHW - 12, wy - 6, 16, 11, { light: '#68a346', base: '#346b2c', dark: '#183316', ink }, seed + 88, 7);
    drawFoliageCluster(ctx, cx + wallHW + 12, wy - 6, 16, 11, { light: '#68a346', base: '#346b2c', dark: '#183316', ink }, seed + 89, 7);
  } else if (faction === 'inferno') {
    ctx.strokeStyle = '#ff7b24'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - wallHW + 10, wy + 4); ctx.lineTo(cx - wallHW - 8, wy + 10);
    ctx.moveTo(cx + wallHW - 10, wy + 4); ctx.lineTo(cx + wallHW + 10, wy + 9);
    ctx.stroke();
  }

  if (hasGrail) {
    const beamY = wy - 12 - (60 + tier * 12) - (34 + tier * 4) - 24;
    const bg = ctx.createRadialGradient(cx, beamY + 8, 2, cx, beamY + 8, 24);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.35, pal.glow); bg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, beamY + 8, 24, 0, Math.PI * 2); ctx.fill();
    polyPath(ctx, [[cx, beamY - 12], [cx + 7, beamY + 8], [cx, beamY + 22], [cx - 7, beamY + 8]]);
    fillAndInk(ctx, '#ffffff', pal.accent, 1.5);
  }

  // Foreground ground wrap overlapping the lower curtain wall & corner towers
  drawForegroundGroundWrap(ctx, cx, wy + 2, wallHW * 2.28, theme, seed + 99, { density: 1.1 });

  applySubtleGrain(ctx, W, H, seed + 17, 0.038);
  return canvas;
}

// -----------------------------------------------------------------------------
// All 46 Adventure Map Objects (128x128 logical @ dpr=2)
// -----------------------------------------------------------------------------

const RESOURCE_COLORS: Record<string, { main: string; light: string; dark: string }> = {
  gold: { main: '#e6b43c', light: '#fff099', dark: '#8c5e14' },
  wood: { main: '#8a5932', light: '#bd8552', dark: '#452813' },
  ore: { main: '#7a8490', light: '#b5bfc9', dark: '#3c434a' },
  mercury: { main: '#7ad4e6', light: '#dcf8ff', dark: '#2d6c7d' },
  sulfur: { main: '#d4c13a', light: '#fff585', dark: '#756614' },
  crystal: { main: '#d94c5c', light: '#ffa3ad', dark: '#6b1822' },
  gems: { main: '#38bdf8', light: '#ccf0ff', dark: '#175480' },
};

export function renderProceduralMapObject(
  type: MapObjectType,
  data: AdventureObject['data'] = {},
  faction: FactionId = 'castle',
  biomeKey = 'grass',
  variant = 0,
): HTMLCanvasElement {
  const S = 128;
  const { canvas, ctx } = createArtCanvas(S, S, 2);
  const theme = resolveBiomeTheme(biomeKey);
  const seed = hashStr(`obj:${type}:${data.resourceType ?? ''}:${data.bankType ?? ''}:${data.keyColor ?? ''}:${data.creatureId ?? ''}:${faction}:${theme.key}:${variant}`);
  const ink = theme.inkColor;
  const cx = 64;
  const baseY = 110;

  switch (type) {
    case 'town':
      return renderProceduralTown(faction, 1, false, biomeKey);

    case 'mine': {
      const res = data.resourceType ?? 'gold';
      const rc = RESOURCE_COLORS[res] ?? RESOURCE_COLORS.gold;

      if (res === 'wood') {
        drawGroundApron(ctx, cx, baseY, 56, 18, theme, seed, {
          yardStyle: 'dirt_yard',
          tufts: true,
          pebbles: true,
          intensity: 0.88,
        });
        drawEmbeddedFoundation(ctx, cx - 6, baseY + 1, 44, 34, 6, theme, theme.ruinBase, seed + 2, {
          entrancePath: true,
          stoopWidth: 12,
        });
        // Shingled timber sawmill cabin built on fieldstone foundation
        drawIsoBox(ctx, cx - 6, baseY - 5, 42, 32, 30, '#8f6239', ink, 1.35, undefined, {
          grounded: true,
          biome: theme,
          seed,
        });
        // Sunlit left roof & shaded right roof slope
        polyPath(ctx, [[cx - 40, baseY - 31], [cx - 6, baseY - 65], [cx - 2, baseY - 23]]);
        fillAndInk(ctx, '#82522d', ink, 1.25);
        polyPath(ctx, [[cx - 6, baseY - 65], [cx + 34, baseY - 37], [cx - 2, baseY - 23]]);
        fillAndInk(ctx, '#4f3019', ink, 1.25);
        drawRoofBiomeWeathering(
          ctx,
          [[cx - 6, baseY - 65]],
          [[cx - 40, baseY - 31], [cx - 2, baseY - 23], [cx + 34, baseY - 37]],
          theme,
          seed + 4,
        );
        // Dark doorway & warm glowing lantern window
        ctx.fillStyle = '#1c120d';
        ctx.fillRect(cx - 22, baseY - 22, 12, 18);
        ctx.fillStyle = '#ffd666';
        ctx.fillRect(cx + 6, baseY - 28, 7, 8);
        // Stacked bound cut pine logs outside right flank
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 2 - Math.floor(i / 2); j++) {
            drawRoundedRect(ctx, cx + 12 + j * 8, baseY - 6 - i * 8, 22, 8, 3);
            fillAndInk(ctx, '#6e4526', ink, 1.0);
            ctx.beginPath(); ctx.ellipse(cx + 32 + j * 8, baseY - 2 - i * 8, 3.6, 4, 0, 0, Math.PI * 2);
            fillAndInk(ctx, rc.light, ink, 0.9);
          }
        }
        // Gleaming toothed sawblade
        ctx.beginPath(); ctx.arc(cx - 28, baseY - 12, 11, 0, Math.PI * 2);
        fillAndInk(ctx, metallicGrad(ctx, cx - 39, baseY - 23, cx - 17, baseY - 1, '#b8c2cc'), ink, 1.2);
        ctx.fillStyle = '#4a3525'; ctx.beginPath(); ctx.arc(cx - 28, baseY - 12, 3, 0, Math.PI * 2); ctx.fill();
        drawForegroundGroundWrap(ctx, cx, baseY + 2, 92, theme, seed + 8, { density: 1.0 });
      } else {
        drawGroundApron(ctx, cx, baseY, 58, 18, theme, seed, {
          yardStyle: 'rock_apron',
          pebbles: true,
          tufts: true,
          intensity: 0.9,
          castShadow: false,
        });
        drawRockCrag(ctx, cx - 26, baseY - 1, 60, 66, theme, seed + 1, { snowCap: biomeKey === 'snow', lavaGlow: biomeKey === 'lava' });
        drawRockCrag(ctx, cx + 26, baseY - 1, 56, 60, theme, seed + 2, { snowCap: biomeKey === 'snow', lavaGlow: biomeKey === 'lava' });
        drawRockCrag(ctx, cx, baseY - 3, 86, 84, theme, seed + 3, { snowCap: biomeKey === 'snow', lavaGlow: biomeKey === 'lava' });
        drawTerrainBlendSkirt(ctx, cx, baseY + 1, 114, 72, theme, seed + 5, { reachPct: 0.25, intensity: 0.88 });
        // Tapered gravel/dirt cart track bed exiting mine mouth
        const trGrad = ctx.createLinearGradient(cx, baseY - 8, cx, baseY + 14);
        trGrad.addColorStop(0, rgba(mixHex(theme.roadDirt, theme.rockDark, 0.35), 0.78));
        trGrad.addColorStop(0.6, rgba(mixHex(theme.roadDirt, theme.groundBase, 0.4), 0.46));
        trGrad.addColorStop(1, rgba(theme.groundBase, 0));
        polyPath(ctx, [[cx - 14, baseY - 8], [cx + 14, baseY - 8], [cx + 22, baseY + 14], [cx - 22, baseY + 14]]);
        ctx.fillStyle = trGrad;
        ctx.fill();

        // Timber-shored mine entrance cave
        polyPath(ctx, [[cx - 22, baseY - 2], [cx - 18, baseY - 40], [cx + 18, baseY - 40], [cx + 22, baseY - 2]]);
        fillAndInk(ctx, '#0f0b10', ink, 1.4);
        // Inner timber crossbeams & stone arch surround
        ctx.strokeStyle = '#6b4728'; ctx.lineWidth = 5.2;
        ctx.beginPath(); ctx.moveTo(cx - 20, baseY - 2); ctx.lineTo(cx - 17, baseY - 40); ctx.lineTo(cx + 17, baseY - 40); ctx.lineTo(cx + 20, baseY - 2); ctx.stroke();
        ctx.strokeStyle = '#a37142'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(cx - 19, baseY - 2); ctx.lineTo(cx - 16, baseY - 39); ctx.lineTo(cx + 16, baseY - 39); ctx.stroke();

        // Warm interior tunnel light glow
        const lGlow = ctx.createRadialGradient(cx - 8, baseY - 26, 2, cx - 8, baseY - 24, 24);
        lGlow.addColorStop(0, rgba('#ffdc7a', 0.45)); lGlow.addColorStop(1, 'rgba(255,180,60,0)');
        ctx.fillStyle = lGlow; ctx.beginPath(); ctx.arc(cx - 8, baseY - 24, 24, 0, Math.PI * 2); ctx.fill();

        // Iron minecart rails + wooden ties exiting tunnel
        ctx.strokeStyle = '#47301e'; ctx.lineWidth = 2.6;
        for (const ty of [-8, -3, 2, 7]) {
          ctx.beginPath(); ctx.moveTo(cx - 11, baseY + ty); ctx.lineTo(cx + 11, baseY + ty); ctx.stroke();
        }
        ctx.strokeStyle = '#adb5bf'; ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - 7, baseY - 12); ctx.lineTo(cx - 10, baseY + 9);
        ctx.moveTo(cx + 7, baseY - 12); ctx.lineTo(cx + 10, baseY + 9);
        ctx.stroke();

        // Distinctive glowing mineral veins erupting around portal brow
        if (res === 'crystal' || res === 'gems') {
          for (const [vx, vy, h, a] of [[cx - 16, baseY - 46, 20, -0.35], [cx, baseY - 50, 26, 0], [cx + 16, baseY - 46, 18, 0.32]]) {
            ctx.save(); ctx.translate(vx, vy); ctx.rotate(a);
            polyPath(ctx, [[-5, 0], [-3.5, -h * 0.7], [0, -h], [3.5, -h * 0.7], [5, 0]]);
            fillAndInk(ctx, h > 22 ? rc.light : rc.main, ink, 1.0);
            ctx.restore();
          }
        } else {
          // Gold / Ore / Sulfur glittering seam nuggets + overhang plaque
          for (const [nx, ny, nr] of [[cx - 16, baseY - 47, 7], [cx - 4, baseY - 52, 8.5], [cx + 9, baseY - 49, 7.5], [cx + 17, baseY - 42, 6]]) {
            ctx.beginPath(); ctx.ellipse(nx, ny, nr, nr * 0.72, -0.2, 0, Math.PI * 2);
            fillAndInk(ctx, metallicGrad(ctx, nx - nr, ny - nr, nx + nr, ny + nr, rc.main, rc.light, rc.dark), ink, 1.0);
          }
        }

        // Brimming iron-bound ore cart on tracks
        drawIsoBox(ctx, cx, baseY + 1, 18, 12, 11, '#524b47', ink, 1.15, rc.main);
        ctx.fillStyle = rc.light;
        ctx.beginPath(); ctx.ellipse(cx - 2, baseY - 12, 7, 4.2, 0, 0, Math.PI * 2); ctx.fill();
        // Hanging warm mine lantern
        ctx.fillStyle = '#ffe073';
        ctx.beginPath(); ctx.arc(cx - 16, baseY - 29, 3.2, 0, Math.PI * 2); ctx.fill();
        drawForegroundGroundWrap(ctx, cx, baseY + 2, 108, theme, seed + 12, { density: 1.0 });
      }
      break;
    }

    case 'resource_pile': {
      // Compact, grounded pickups! (Mercury = wooden crate with 3 gleaming flasks — NO giant bottle!)
      const res = data.resourceType ?? 'gold';
      const rc = RESOURCE_COLORS[res] ?? RESOURCE_COLORS.gold;
      drawGroundApron(ctx, cx, baseY - 8, 38, 12, theme, seed, { pebbles: true, intensity: 0.72 });

      if (res === 'gold') {
        for (const [gx, gy, r] of [[46, 98, 13], [80, 99, 12], [62, 93, 16], [62, 82, 11]]) {
          ctx.beginPath();
          ctx.ellipse(gx, gy, r, r * 0.56, 0, 0, Math.PI * 2);
          fillAndInk(ctx, metallicGrad(ctx, gx - r, gy - r * 0.5, gx + r, gy + r * 0.5, rc.main, rc.light, rc.dark), ink, 1.5);
        }
        // Gleaming goblet atop the gold pile
        polyPath(ctx, [[58, 72], [66, 72], [63, 82], [61, 82]]);
        fillAndInk(ctx, rc.light, ink, 1.2);
      } else if (res === 'wood') {
        for (const [lx, ly] of [[44, 98], [60, 99], [76, 97], [52, 89], [68, 89], [60, 81]]) {
          drawRoundedRect(ctx, lx - 14, ly - 5, 28, 9, 4);
          fillAndInk(ctx, rc.main, ink, 1.4);
          ctx.beginPath();
          ctx.ellipse(lx + 11, ly - 0.5, 3.6, 4.5, 0, 0, Math.PI * 2);
          fillAndInk(ctx, rc.light, ink, 1.0);
        }
      } else if (res === 'mercury') {
        // Grounded alchemist timber crate holding 3 compact gleaming flasks
        drawIsoBox(ctx, cx, baseY - 6, 26, 18, 14, '#7a5230', ink, 1.6, '#5c3c20');
        for (const [fx, fy] of [[cx - 10, baseY - 22], [cx + 2, baseY - 24], [cx + 12, baseY - 20]]) {
          ctx.beginPath();
          ctx.arc(fx, fy + 4, 6.2, 0, Math.PI * 2);
          fillAndInk(ctx, '#c7eef7', ink, 1.3);
          ctx.beginPath();
          ctx.arc(fx, fy + 5.5, 4.8, 0, Math.PI);
          ctx.fillStyle = rc.main;
          ctx.fill();
          ctx.fillStyle = '#5c3a1f';
          ctx.fillRect(fx - 2.4, fy - 4, 4.8, 3.5);
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath();
          ctx.arc(fx - 2, fy + 2, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (res === 'crystal' || res === 'gems') {
        const shards = [
          { x: cx - 14, h: 26, a: -0.28 },
          { x: cx + 14, h: 24, a: 0.3 },
          { x: cx - 2, h: 38, a: -0.05 },
          { x: cx + 6, h: 20, a: 0.16 },
        ];
        for (const sh of shards) {
          ctx.save();
          ctx.translate(sh.x, baseY - 10);
          ctx.rotate(sh.a);
          polyPath(ctx, [[-6.5, 0], [-4.5, -sh.h * 0.72], [0, -sh.h], [4.8, -sh.h * 0.72], [6.5, 0]]);
          fillAndInk(ctx, sh.h > 30 ? rc.light : rc.main, ink, 1.4);
          ctx.restore();
        }
      } else {
        // Ore / Sulfur rock mound
        for (const [ox, oy, rx, ry] of [[cx - 12, 96, 16, 12], [cx + 12, 97, 15, 11], [cx, 88, 18, 15]]) {
          ctx.beginPath();
          ctx.ellipse(ox, oy, rx, ry, 0, 0, Math.PI * 2);
          fillAndInk(ctx, metallicGrad(ctx, ox - rx, oy - ry, ox + rx, oy + ry, rc.main, rc.light, rc.dark), ink, 1.5);
        }
      }
      break;
    }

    case 'treasure_chest':
    case 'sea_chest': {
      drawGroundApron(ctx, cx, baseY - 8, 36, 12, theme, seed, { pebbles: type === 'treasure_chest', intensity: 0.7 });
      drawIsoBox(ctx, cx, baseY - 8, 28, 20, 18, type === 'sea_chest' ? '#4a5568' : '#784824', ink, 1.7, '#d9a436');
      // Gleaming brass straps & spilled gold coins
      ctx.fillStyle = '#f2ca52';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.2;
      ctx.fillRect(cx - 4, baseY - 22, 8, 7);
      ctx.strokeRect(cx - 4, baseY - 22, 8, 7);
      for (const [jx, jy] of [[cx - 16, baseY - 4], [cx + 14, baseY - 2], [cx + 6, baseY - 24]]) {
        ctx.fillStyle = '#ffe173';
        ctx.beginPath();
        ctx.arc(jx, jy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'artifact': {
      drawGroundApron(ctx, cx, baseY - 8, 34, 11, theme, seed, { pebbles: true, intensity: 0.65 });
      const glow = ctx.createRadialGradient(cx, 74, 4, cx, 74, 34);
      glow.addColorStop(0, 'rgba(255, 226, 122, 0.72)');
      glow.addColorStop(0.6, 'rgba(130, 198, 255, 0.24)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, 74, 34, 0, Math.PI * 2);
      ctx.fill();
      // Carved stone plinth + glowing floating relic blade/crown/tome
      drawIsoBox(ctx, cx, baseY - 8, 18, 14, 10, theme.ruinBase, ink, 1.5);
      polyPath(ctx, [[cx, 44], [cx + 7, 68], [cx, 84], [cx - 7, 68]]);
      fillAndInk(ctx, metallicGrad(ctx, cx - 7, 44, cx + 7, 84, '#f0f4f8', '#ffffff', '#64748b'), ink, 1.5);
      ctx.strokeStyle = '#f2bf49';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx - 12, 74);
      ctx.lineTo(cx + 12, 74);
      ctx.stroke();
      break;
    }

    case 'dwelling': {
      const cDef = data.creatureId ? CREATURES[data.creatureId] : undefined;
      const dTier = cDef?.tier ?? 2;
      const ts = dTier >= 6 ? 1.12 : dTier >= 4 ? 1.04 : 0.96;
      const dMeta = getFactionMeta(faction);
      const dVf: CoreFactionId = isCoreFaction(faction) ? faction : (dMeta.visualTemplate ?? 'castle');
      const dBase =
        dVf === 'necropolis'
          ? { wall: '#554f63', roof: '#341e4d', accent: '#4fd1a5', foundation: '#3a3645', glow: '#58f0bc', trim: '#252130' }
          : dVf === 'inferno'
            ? { wall: '#4d3330', roof: '#8f251b', accent: '#ff7b24', foundation: '#322221', glow: '#ff9d3b', trim: '#1f1210' }
            : dVf === 'tower'
              ? { wall: '#dbe5ee', roof: '#216ca3', accent: '#7cd4f5', foundation: '#8ea0b3', glow: '#a3ebff', trim: '#d9b54c' }
              : dVf === 'rampart'
                ? { wall: '#b8bfa6', roof: '#2f6b3c', accent: '#e6c15a', foundation: '#6e765c', glow: '#f5d97a', trim: '#593e24' }
                : { wall: '#d5cbb5', roof: '#29508f', accent: '#e6bc55', foundation: '#8f8470', glow: '#ffe182', trim: '#634224' };
      const dPal = isCoreFaction(faction)
        ? dBase
        : { ...dBase, roof: dMeta.secondaryHex, accent: dMeta.accentHex, glow: dMeta.accentHex };

      // 1. Prepared yard & directional ambient ground shadow
      drawGroundApron(ctx, cx, baseY + 1, 56 * ts, 19 * ts, theme, seed, {
        yardStyle: dTier >= 5 ? 'stone_plaza' : 'dirt_yard',
        tufts: dVf !== 'inferno',
        pebbles: true,
        intensity: 0.88,
      });

      // 2. Stepped embedded masonry foundation slightly wider than structure
      const fw = Math.round(44 * ts);
      const fd = Math.round(30 * ts);
      const fBaseY = baseY + 2;
      drawEmbeddedFoundation(ctx, cx, fBaseY, fw, fd, 8, theme, dPal.foundation, seed + 1, {
        entrancePath: true,
        stoopWidth: Math.round(13 * ts),
      });

      const floorY = fBaseY - 6;
      const bw = Math.round(36 * ts);
      const bd = Math.round(24 * ts);
      const bh = Math.round((dVf === 'tower' ? 32 : 28) * ts);
      const roofPeakY = floorY - bh - Math.round((dVf === 'necropolis' ? 36 : 30) * ts);

      if (dVf === 'necropolis') {
        // Half-sunken gothic stone crypt / mausoleum with crooked gravestones
        drawIsoBox(ctx, cx, floorY, bw, bd, bh, dPal.wall, ink, 1.4, undefined, { grounded: true, biome: theme, seed });
        drawStoneMasonry(ctx, cx - bw * 0.45, floorY - bh, bw * 0.9, bh - 2, dPal.wall, ink, seed + 3, 6, 9);
        // Steep gothic slate pitched roof
        const rL: [number, number] = [cx - 29 * ts, floorY - bh + 2];
        const rR: [number, number] = [cx + 31 * ts, floorY - bh - 2];
        const rM: [number, number] = [cx, floorY - bh + 11];
        polyPath(ctx, [rL, [cx, roofPeakY], rM]);
        fillAndInk(ctx, mixHex(dPal.roof, '#b8a0d8', 0.2), ink, 1.3);
        polyPath(ctx, [[cx, roofPeakY], rR, rM]);
        fillAndInk(ctx, shadeHex(dPal.roof, 0.56), ink, 1.3);
        // Roof ridge finials & glowing crypt door
        ctx.strokeStyle = dPal.accent;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, roofPeakY);
        ctx.lineTo(cx, roofPeakY - 11);
        ctx.moveTo(cx - 4, roofPeakY - 7);
        ctx.lineTo(cx + 4, roofPeakY - 7);
        ctx.stroke();
        const gg = ctx.createRadialGradient(cx, floorY - 12, 1, cx, floorY - 12, 14);
        gg.addColorStop(0, rgba(dPal.glow, 0.58)); gg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, floorY - 12, 14, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.roundRect(cx - 8, floorY - 21, 16, 21, [8, 8, 0, 0]);
        fillAndInk(ctx, '#120e16', dPal.accent, 1.3);
        // Crooked gravestones nestled into yard
        for (const [gx, tilt] of [[-32 * ts, -0.18], [31 * ts, 0.2]] as Array<[number, number]>) {
          ctx.save(); ctx.translate(cx + gx, baseY + 1); ctx.rotate(tilt);
          polyPath(ctx, [[-4, 0], [-4, -10], [0, -14], [4, -10], [4, 0]]);
          fillAndInk(ctx, '#585663', ink, 0.9);
          ctx.restore();
        }
        drawRoofBiomeWeathering(ctx, [[cx, roofPeakY]], [rL, rM, rR], theme, seed + 5);
      } else if (dVf === 'inferno') {
        // Volcanic basalt keep/forge with cracked magma glow & horned gables
        drawIsoBox(ctx, cx, floorY, bw, bd, bh, dPal.wall, ink, 1.45, undefined, { grounded: true, biome: theme, seed });
        drawStoneMasonry(ctx, cx - bw * 0.45, floorY - bh, bw * 0.9, bh - 2, dPal.wall, ink, seed + 4, 7, 10);
        const rL: [number, number] = [cx - 31 * ts, floorY - bh + 2];
        const rR: [number, number] = [cx + 33 * ts, floorY - bh - 2];
        const rM: [number, number] = [cx, floorY - bh + 12];
        polyPath(ctx, [rL, [cx, roofPeakY], rM]);
        fillAndInk(ctx, mixHex(dPal.roof, '#ff9c5a', 0.2), ink, 1.35);
        polyPath(ctx, [[cx, roofPeakY], rR, rM]);
        fillAndInk(ctx, shadeHex(dPal.roof, 0.52), ink, 1.35);
        // Iron horns curving upward from eaves
        for (const dir of [-1, 1]) {
          polyPath(ctx, [[cx + dir * 22 * ts, floorY - bh - 2], [cx + dir * 32 * ts, roofPeakY + 4], [cx + dir * 26 * ts, floorY - bh - 12]]);
          fillAndInk(ctx, '#2b2022', dPal.accent, 1.0);
        }
        // Molten furnace hearth gate + flanking braziers
        const mg = ctx.createRadialGradient(cx, floorY - 11, 2, cx, floorY - 11, 16);
        mg.addColorStop(0, '#ffe88a'); mg.addColorStop(0.5, rgba(dPal.glow, 0.58)); mg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(cx, floorY - 11, 16, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.roundRect(cx - 9, floorY - 22, 18, 22, [9, 9, 0, 0]);
        fillAndInk(ctx, '#1b0908', dPal.accent, 1.4);
        for (const dir of [-1, 1]) {
          const bx = cx + dir * 27 * ts;
          drawIsoBox(ctx, bx, baseY, 7, 7, 9, '#3a2b2c', ink, 0.9, '#574244', { grounded: true, biome: theme });
          ctx.fillStyle = '#ffaa38';
          ctx.beginPath(); ctx.arc(bx, baseY - 12, 3.6, 0, Math.PI * 2); ctx.fill();
        }
        drawRoofBiomeWeathering(ctx, [[cx, roofPeakY]], [rL, rM, rR], theme, seed + 5);
      } else if (dVf === 'rampart') {
        // Mossy stone & living-wood woodland lodge framed by roots & foliage
        drawIsoBox(ctx, cx, floorY, bw, bd, bh, dPal.wall, ink, 1.35, undefined, { grounded: true, biome: theme, seed });
        // Timber corner framing
        ctx.strokeStyle = dPal.trim; ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx - 18 * ts, floorY - 1); ctx.lineTo(cx - 18 * ts, floorY - bh);
        ctx.moveTo(cx + 22 * ts, floorY - 3); ctx.lineTo(cx + 22 * ts, floorY - bh - 2);
        ctx.stroke();
        // Curved leafy gabled woodland roof
        const rL: [number, number] = [cx - 32 * ts, floorY - bh + 4];
        const rR: [number, number] = [cx + 34 * ts, floorY - bh];
        const rM: [number, number] = [cx, floorY - bh + 12];
        polyPath(ctx, [rL, [cx - 8 * ts, roofPeakY + 12], [cx, roofPeakY], rM]);
        fillAndInk(ctx, mixHex(dPal.roof, '#8bc762', 0.25), ink, 1.3);
        polyPath(ctx, [[cx, roofPeakY], [cx + 10 * ts, roofPeakY + 11], rR, rM]);
        fillAndInk(ctx, shadeHex(dPal.roof, 0.58), ink, 1.3);
        // Arch doorway + warm golden lantern
        ctx.beginPath(); ctx.roundRect(cx - 8, floorY - 21, 16, 21, [8, 8, 0, 0]);
        fillAndInk(ctx, '#241810', dPal.accent, 1.3);
        ctx.fillStyle = dPal.glow;
        ctx.beginPath(); ctx.arc(cx + 13 * ts, floorY - 17, 2.8, 0, Math.PI * 2); ctx.fill();
        // Living greenery hugging sides of lodge
        drawFoliageCluster(ctx, cx - 28 * ts, baseY - 4, 15, 10, { light: '#68a346', base: '#346b2c', dark: '#183316', ink }, seed + 19, 6);
        drawFoliageCluster(ctx, cx + 28 * ts, baseY - 5, 14, 9, { light: '#68a346', base: '#346b2c', dark: '#183316', ink }, seed + 20, 6);
        drawRoofBiomeWeathering(ctx, [[cx, roofPeakY]], [rL, rM, rR], theme, seed + 5);
      } else if (dVf === 'tower') {
        // Stepped marble atelier with gilded ribbed onion dome & glowing arcane arch
        drawIsoBox(ctx, cx, floorY, bw, bd, bh, dPal.wall, ink, 1.35, undefined, { grounded: true, biome: theme, seed });
        drawStoneMasonry(ctx, cx - bw * 0.44, floorY - bh, bw * 0.88, bh - 2, dPal.wall, ink, seed + 3, 6, 10);
        // Ribbed arcane dome
        const domeTopY = floorY - bh - 34 * ts;
        ctx.beginPath();
        ctx.moveTo(cx - 24 * ts, floorY - bh + 2);
        ctx.bezierCurveTo(cx - 32 * ts, floorY - bh - 18 * ts, cx - 6, domeTopY + 8, cx, domeTopY);
        ctx.bezierCurveTo(cx + 6, domeTopY + 8, cx + 32 * ts, floorY - bh - 18 * ts, cx + 24 * ts, floorY - bh + 2);
        ctx.closePath();
        const dg = ctx.createLinearGradient(cx - 24 * ts, domeTopY, cx + 24 * ts, floorY - bh + 2);
        dg.addColorStop(0, mixHex(dPal.roof, '#fff5dc', 0.35));
        dg.addColorStop(0.5, dPal.roof);
        dg.addColorStop(1, shadeHex(dPal.roof, 0.52));
        fillAndInk(ctx, dg, ink, 1.35);
        // Gilded collar ring & spire finial
        ctx.strokeStyle = dPal.trim; ctx.lineWidth = 2.0;
        ctx.beginPath(); ctx.moveTo(cx - 23 * ts, floorY - bh + 1); ctx.lineTo(cx + 23 * ts, floorY - bh + 1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx, domeTopY); ctx.lineTo(cx, domeTopY - 10); ctx.stroke();
        ctx.fillStyle = dPal.glow; ctx.beginPath(); ctx.arc(cx, domeTopY - 10, 3.0, 0, Math.PI * 2); ctx.fill();
        // Glowing cerulean arch portal
        const ag = ctx.createRadialGradient(cx, floorY - 13, 1, cx, floorY - 13, 15);
        ag.addColorStop(0, rgba(dPal.glow, 0.65)); ag.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(cx, floorY - 13, 15, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.roundRect(cx - 8, floorY - 22, 16, 22, [8, 8, 0, 0]);
        fillAndInk(ctx, '#102030', dPal.accent, 1.35);
        drawRoofBiomeWeathering(ctx, [[cx, domeTopY]], [[cx - 24 * ts, floorY - bh + 2], [cx + 24 * ts, floorY - bh + 2]], theme, seed + 5);
      } else {
        // Castle stone-and-timber guardhouse/barracks with pitched shingled roof & chimney
        drawIsoBox(ctx, cx, floorY, bw, bd, bh, dPal.wall, ink, 1.4, undefined, { grounded: true, biome: theme, seed });
        drawStoneMasonry(ctx, cx - bw * 0.44, floorY - bh * 0.55, bw * 0.88, bh * 0.55, dPal.wall, ink, seed + 3, 5, 9);
        // Half-timbered upper bracing
        ctx.strokeStyle = dPal.trim; ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(cx - bw * 0.5, floorY - bh * 0.56); ctx.lineTo(cx, floorY - bh * 0.34);
        ctx.lineTo(cx + bw * 0.62, floorY - bh * 0.52);
        ctx.stroke();
        // Stone chimney rising beside peak
        ctx.fillStyle = dPal.foundation; ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
        ctx.fillRect(cx + 12 * ts, roofPeakY + 2, 7, 18);
        ctx.strokeRect(cx + 12 * ts, roofPeakY + 2, 7, 18);
        // Pitched shingled gable roof (lit left slope + cool dark right slope)
        const rL: [number, number] = [cx - 32 * ts, floorY - bh + 3];
        const rR: [number, number] = [cx + 35 * ts, floorY - bh - 1];
        const rM: [number, number] = [cx, floorY - bh + 12];
        polyPath(ctx, [rL, [cx, roofPeakY], rM]);
        fillAndInk(ctx, mixHex(dPal.roof, '#fff0d0', 0.25), ink, 1.35);
        polyPath(ctx, [[cx, roofPeakY], rR, rM]);
        fillAndInk(ctx, shadeHex(dPal.roof, 0.56), ink, 1.35);
        // Subtle roof shingle courses
        ctx.strokeStyle = rgba(ink, 0.32); ctx.lineWidth = 0.8;
        for (let i = 1; i <= 3; i++) {
          const f = i / 4;
          ctx.beginPath();
          ctx.moveTo(rL[0] + (cx - rL[0]) * f, rL[1] + (roofPeakY - rL[1]) * f);
          ctx.lineTo(rM[0] + (cx - rM[0]) * f, rM[1] + (roofPeakY - rM[1]) * f);
          ctx.stroke();
        }
        // Vaulted oak door, brass trim & warm shuttered window
        ctx.beginPath(); ctx.roundRect(cx - 8, floorY - 21, 16, 21, [8, 8, 0, 0]);
        fillAndInk(ctx, '#2b1b12', dPal.accent, 1.35);
        ctx.fillStyle = dPal.glow; ctx.strokeStyle = ink; ctx.lineWidth = 1.0;
        ctx.fillRect(cx - 21 * ts, floorY - 21, 6.5, 7.5);
        ctx.strokeRect(cx - 21 * ts, floorY - 21, 6.5, 7.5);
        drawRoofBiomeWeathering(ctx, [[cx, roofPeakY]], [rL, rM, rR], theme, seed + 5);
      }

      // 5. Foreground ground wrap painted OVER lower foundation edge
      drawForegroundGroundWrap(ctx, cx, fBaseY + 1, Math.round(52 * ts), theme, seed + 7, { density: 1.1 });
      break;
    }

    case 'keymaster_tent':
    case 'border_guard': {
      const kHex = (data.keyColor && BORDER_GUARD_HEX[data.keyColor]) || '#38bdf8';
      drawGroundApron(ctx, cx, baseY - 2, 44, 14, theme, seed, { pebbles: true, intensity: 0.8 });
      if (type === 'keymaster_tent') {
        polyPath(ctx, [[cx - 30, baseY - 4], [cx - 18, 56], [cx, 30], [cx + 18, 56], [cx + 30, baseY - 4]]);
        fillAndInk(ctx, kHex, ink, 1.8);
        polyPath(ctx, [[cx - 10, baseY - 4], [cx, 66], [cx + 10, baseY - 4]]);
        fillAndInk(ctx, '#141016', '#f2ca52', 1.4);
      } else {
        // Ornate colored border gate barrier
        for (const dx of [-24, 24]) {
          drawIsoBox(ctx, cx + dx, baseY - 1, 12, 10, 44, theme.ruinBase, ink, 1.6, undefined, { grounded: true, biome: theme, seed });
        }
        drawRoundedRect(ctx, cx - 28, 50, 56, 12, 3);
        fillAndInk(ctx, kHex, ink, 1.7);
        ctx.strokeStyle = kHex;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(cx - 18, 62);
        ctx.lineTo(cx - 18, baseY - 4);
        ctx.moveTo(cx + 18, 62);
        ctx.lineTo(cx + 18, baseY - 4);
        ctx.stroke();
      }
      drawForegroundGroundWrap(ctx, cx, baseY + 1, 78, theme, seed + 14, { density: 0.95 });
      break;
    }

    case 'monolith_two_way':
    case 'monolith_one_way_in':
    case 'monolith_one_way_out':
    case 'subterranean_gate': {
      drawGroundApron(ctx, cx, baseY - 2, 48, 15, theme, seed, { pebbles: true, intensity: 0.88 });
      const glowCol =
        type === 'subterranean_gate'
          ? '#f2a64b'
          : type === 'monolith_two_way'
            ? '#47d4c8'
            : type === 'monolith_one_way_in'
              ? '#60a5fa'
              : '#c084fc';
      const ag = ctx.createRadialGradient(cx, 72, 6, cx, 72, 42);
      ag.addColorStop(0, rgba(glowCol, 0.72));
      ag.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(cx, 72, 42, 0, Math.PI * 2);
      ctx.fill();
      if (type === 'subterranean_gate') {
        // Descending cavern stairway carved into stone hill
        drawRockCrag(ctx, cx, baseY - 2, 84, 72, theme, seed + 1);
        polyPath(ctx, [[cx - 22, baseY - 2], [cx - 18, 62], [cx, 50], [cx + 18, 62], [cx + 22, baseY - 2]]);
        fillAndInk(ctx, '#0c0910', glowCol, 2.0);
        for (let st = 0; st < 4; st++) {
          ctx.fillStyle = rgba(theme.ruinBase, 0.65 - st * 0.12);
          ctx.fillRect(cx - 16 + st * 2, baseY - 8 - st * 7, 32 - st * 4, 4);
        }
      } else {
        // Swirling rune portal arch
        ctx.beginPath();
        ctx.arc(cx, 78, 28, Math.PI, 0);
        ctx.lineTo(cx + 28, baseY - 2);
        ctx.lineTo(cx - 28, baseY - 2);
        ctx.closePath();
        fillAndInk(ctx, theme.ruinBase, ink, 2.0);
        ctx.beginPath();
        ctx.ellipse(cx, 80, 17, 26, 0, 0, Math.PI * 2);
        fillAndInk(ctx, glowCol, ink, 1.6);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, 80, 9, 0.4, Math.PI * 1.6);
        ctx.stroke();
      }
      drawTerrainBlendSkirt(ctx, cx, baseY + 1, 88, 52, theme, seed + 16, { reachPct: 0.24, intensity: 0.82 });
      drawForegroundGroundWrap(ctx, cx, baseY + 2, 86, theme, seed + 17, { density: 0.95 });
      break;
    }

    case 'whirlpool': {
      for (let i = 4; i >= 1; i--) {
        ctx.beginPath();
        ctx.ellipse(cx, 66, i * 11, i * 6.5, 0, 0, Math.PI * 2);
        fillAndInk(ctx, i === 1 ? '#0c2430' : mixHex('#276475', '#a6eef7', (4 - i) * 0.25), '#dff9ff', 1.5);
      }
      break;
    }

    case 'dragon_utopia': {
      // Dark-fantasy Obsidian Dragon Sanctum — basalt terrace, horned dragon-wing arch, coin hoard & twin braziers
      drawGroundApron(ctx, cx, baseY - 2, 58, 18, theme, seed, { pebbles: true, intensity: 0.94 });
      drawRockCrag(ctx, cx, baseY - 4, 102, 74, theme, seed + 4);
      // Curved ribbed dark-obsidian dragon wings framing citadel
      const lwG = ctx.createLinearGradient(cx - 56, baseY - 96, cx - 16, baseY - 36);
      lwG.addColorStop(0, '#5a3a45'); lwG.addColorStop(1, '#1d141c');
      polyPath(ctx, [[cx - 14, baseY - 58], [cx - 48, baseY - 96], [cx - 54, baseY - 68], [cx - 38, baseY - 54], [cx - 44, baseY - 38], [cx - 22, baseY - 36]]);
      fillAndInk(ctx, lwG, ink, 1.25);
      polyPath(ctx, [[cx + 14, baseY - 58], [cx + 48, baseY - 96], [cx + 54, baseY - 68], [cx + 38, baseY - 54], [cx + 44, baseY - 38], [cx + 22, baseY - 36]]);
      fillAndInk(ctx, '#1c121a', ink, 1.25);
      // Wingbone crest highlights
      ctx.strokeStyle = rgba('#b08d6e', 0.45); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(cx - 16, baseY - 56); ctx.lineTo(cx - 46, baseY - 93); ctx.moveTo(cx + 16, baseY - 56); ctx.lineTo(cx + 46, baseY - 93); ctx.stroke();

      // Terraced basalt steps
      drawTerrainBlendSkirt(ctx, cx, baseY + 1, 114, 70, theme, seed + 21, { reachPct: 0.26, intensity: 0.88 });
      drawEmbeddedFoundation(ctx, cx, baseY + 3, 56, 38, 7, theme, '#2e242e', seed + 22, { entrancePath: false });
      drawIsoBox(ctx, cx, baseY - 4, 44, 30, 6, '#30252e', ink, 1.15, '#4f414f', { grounded: true, biome: theme, seed });
      // Obsidian vaulted citadel arch + horned dragon-brow lintel
      polyPath(ctx, [[cx - 28, baseY - 10], [cx - 24, baseY - 58], [cx, 18], [cx + 24, baseY - 58], [cx + 28, baseY - 10]]);
      const ctG = ctx.createLinearGradient(cx - 28, 18, cx + 28, baseY - 10);
      ctG.addColorStop(0, '#59424b'); ctG.addColorStop(0.55, '#2d222b'); ctG.addColorStop(1, '#140d14');
      fillAndInk(ctx, ctG, ink, 1.3);
      // Horned crest arch rim
      polyPath(ctx, [[cx - 20, baseY - 52], [cx - 14, baseY - 68], [cx, baseY - 58], [cx + 14, baseY - 68], [cx + 20, baseY - 52]]);
      fillAndInk(ctx, '#472a28', '#c79a44', 1.1);

      // Warm golden-amber furnace hoard glow spilling from vaulted gate
      const fg = ctx.createRadialGradient(cx, baseY - 22, 3, cx, baseY - 22, 26);
      fg.addColorStop(0, '#ffea85'); fg.addColorStop(0.45, rgba('#ff9a2e', 0.65)); fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(cx, baseY - 22, 26, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.roundRect(cx - 14, baseY - 40, 28, 30, [14, 14, 0, 0]);
      fillAndInk(ctx, '#180909', '#d4a13c', 1.5);

      // Spilling golden treasure hoard (coins, goblets & ruby glints)
      const mounds: Array<[number, number, number]> = [[cx - 10, baseY - 11, 10], [cx + 8, baseY - 10, 11], [cx, baseY - 14, 9], [cx - 20, baseY - 4, 7], [cx + 18, baseY - 3, 8]];
      for (const [gx, gy, r] of mounds) {
        ctx.beginPath(); ctx.ellipse(gx, gy, r, r * 0.48, 0, 0, Math.PI * 2);
        fillAndInk(ctx, metallicGrad(ctx, gx - r, gy - 4, gx + r, gy + 4, '#f2c138', '#fff8bd', '#8a5a12'), ink, 0.8);
      }
      ctx.fillStyle = '#ff3b47';
      ctx.beginPath(); ctx.arc(cx - 4, baseY - 14, 1.8, 0, Math.PI * 2); ctx.arc(cx + 6, baseY - 11, 1.5, 0, Math.PI * 2); ctx.fill();

      // Twin flickering stone braziers flanking entrance
      for (const bx of [cx - 28, cx + 28]) {
        drawIsoBox(ctx, bx, baseY - 6, 8, 8, 12, '#3d333c', ink, 0.9, '#5c4e5c');
        const bg = ctx.createRadialGradient(bx, baseY - 21, 1, bx, baseY - 21, 11);
        bg.addColorStop(0, '#fff29c'); bg.addColorStop(0.45, rgba('#ff7b24', 0.72)); bg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(bx, baseY - 21, 11, 0, Math.PI * 2); ctx.fill();
        polyPath(ctx, [[bx - 3, baseY - 18], [bx, baseY - 27], [bx + 3, baseY - 18]]);
        ctx.fillStyle = '#ffaa38'; ctx.fill();
      }
      drawForegroundGroundWrap(ctx, cx, baseY + 3, 108, theme, seed + 24, { density: 1.05 });
      break;
    }

    case 'creature_bank': {
      drawGroundApron(ctx, cx, baseY - 2, 54, 17, theme, seed, { pebbles: true, tufts: true, intensity: 0.9 });
      const bType = data.bankType ?? 'crypt';
      const col =
        bType === 'griffin_conservatory'
          ? '#d6c49e'
          : bType === 'naga_bank'
            ? '#478296'
            : bType === 'dwarven_treasury'
              ? '#a8844c'
              : '#4a4757';
      const glow =
        bType === 'crypt' ? '#4fe3b2' : bType === 'naga_bank' ? '#7ce8ff' : '#ffd666';
      // Vaulted stone dais & pillared mausoleum / conservatory
      drawEmbeddedFoundation(ctx, cx, baseY + 3, 48, 36, 9, theme, shadeHex(col, 0.72), seed + 2, { entrancePath: true, stoopWidth: 13 });
      drawIsoBox(ctx, cx, baseY - 6, 38, 28, 34, col, ink, 1.25, litColor(col, 'top'), { grounded: true, biome: theme, seed });
      // Side buttress columns
      for (const px of [-24, -10, 10, 24]) {
        ctx.fillStyle = px < 0 ? litColor(col, 'left') : litColor(col, 'right');
        ctx.strokeStyle = rgba(ink, 0.7); ctx.lineWidth = 0.85;
        ctx.fillRect(cx + px - 2.8, baseY - 40, 5.6, 33);
        ctx.strokeRect(cx + px - 2.8, baseY - 40, 5.6, 33);
      }
      // Roof pediment or dome
      if (bType === 'griffin_conservatory') {
        ctx.beginPath();
        ctx.arc(cx, baseY - 40, 26, Math.PI, 0);
        ctx.closePath();
        fillAndInk(ctx, metallicGrad(ctx, cx - 26, baseY - 66, cx + 26, baseY - 40, '#e3d6b8'), ink, 1.25);
      } else {
        polyPath(ctx, [[cx - 34, baseY - 40], [cx, baseY - 68], [cx + 34, baseY - 40]]);
        fillAndInk(ctx, litColor(col, 'top'), ink, 1.3);
      }
      // Glowing arched vault gate + mist
      const gg = ctx.createRadialGradient(cx, baseY - 22, 2, cx, baseY - 22, 18);
      gg.addColorStop(0, rgba(glow, 0.42)); gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, baseY - 22, 18, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.roundRect(cx - 10, baseY - 32, 20, 25, [10, 10, 0, 0]);
      fillAndInk(ctx, '#120e16', glow, 1.2);
      // Wrought iron bars
      ctx.strokeStyle = rgba('#a0a8b0', 0.55); ctx.lineWidth = 0.9;
      for (const gx of [-4, 0, 4]) {
        ctx.beginPath(); ctx.moveTo(cx + gx, baseY - 30); ctx.lineTo(cx + gx, baseY - 7); ctx.stroke();
      }
      drawForegroundGroundWrap(ctx, cx, baseY + 3, 98, theme, seed + 27, { density: 1.05 });
      break;
    }

    case 'shrine_1':
    case 'shrine_2':
    case 'shrine_3':
    case 'learning_stone':
    case 'obelisk':
    case 'star_axis': {
      drawGroundApron(ctx, cx, baseY - 2, 40, 13, theme, seed, { tufts: true, pebbles: true, intensity: 0.8 });
      const glowCol =
        type === 'shrine_1'
          ? '#60a5fa'
          : type === 'shrine_2'
            ? '#a855f7'
            : type === 'shrine_3'
              ? '#facc15'
              : type === 'star_axis'
                ? '#f472b6'
                : theme.glowColor;
      const ag = ctx.createRadialGradient(cx, 62, 4, cx, 62, 34);
      ag.addColorStop(0, rgba(glowCol, 0.55));
      ag.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(cx, 62, 34, 0, Math.PI * 2);
      ctx.fill();
      polyPath(ctx, [[cx - 16, baseY - 4], [cx - 12, 42], [cx, 20], [cx + 12, 42], [cx + 16, baseY - 4]]);
      fillAndInk(ctx, theme.ruinBase, ink, 1.8);
      ctx.strokeStyle = glowCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, 38);
      ctx.lineTo(cx, 88);
      ctx.moveTo(cx - 7, 56);
      ctx.lineTo(cx + 7, 66);
      ctx.stroke();
      drawForegroundGroundWrap(ctx, cx, baseY - 1, 64, theme, seed + 30, { density: 0.9 });
      break;
    }

    case 'magic_well':
    case 'fountain_of_youth': {
      drawGroundApron(ctx, cx, baseY - 2, 44, 14, theme, seed, { tufts: true, pebbles: true, intensity: 0.82 });
      ctx.beginPath();
      ctx.ellipse(cx, baseY - 12, 26, 12, 0, 0, Math.PI * 2);
      fillAndInk(ctx, theme.ruinBase, ink, 1.8);
      ctx.beginPath();
      ctx.ellipse(cx, baseY - 15, 20, 8.5, 0, 0, Math.PI * 2);
      fillAndInk(ctx, type === 'fountain_of_youth' ? '#7ce8ff' : '#38bdf8', ink, 1.3);
      if (type === 'magic_well') {
        ctx.strokeStyle = '#634124';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(cx - 20, baseY - 14);
        ctx.lineTo(cx - 20, 50);
        ctx.moveTo(cx + 20, baseY - 14);
        ctx.lineTo(cx + 20, 50);
        ctx.stroke();
        polyPath(ctx, [[cx - 28, 52], [cx, 30], [cx + 28, 52]]);
        fillAndInk(ctx, '#784826', ink, 1.7);
      } else {
        polyPath(ctx, [[cx - 8, baseY - 14], [cx, 48], [cx + 8, baseY - 14]]);
        fillAndInk(ctx, theme.ruinLight, ink, 1.5);
        ctx.fillStyle = '#e0f8ff';
        ctx.beginPath();
        ctx.arc(cx, 46, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      drawForegroundGroundWrap(ctx, cx, baseY - 1, 74, theme, seed + 32, { density: 0.95 });
      break;
    }

    case 'windmill': {
      drawGroundApron(ctx, cx, baseY, 48, 16, theme, seed, { yardStyle: 'dirt_yard', tufts: true, intensity: 0.84 });
      drawEmbeddedFoundation(ctx, cx, baseY + 1, 32, 24, 6, theme, theme.ruinBase, seed + 2, { entrancePath: true, stoopWidth: 10 });
      polyPath(ctx, [[cx - 18, baseY - 4], [cx - 12, 48], [cx + 12, 48], [cx + 18, baseY - 4]]);
      fillAndInk(ctx, '#d4c9b2', ink, 1.8);
      polyPath(ctx, [[cx - 16, 48], [cx, 26], [cx + 16, 48]]);
      fillAndInk(ctx, '#874826', ink, 1.7);
      // Four timber canvas sails
      ctx.save();
      ctx.translate(cx, 54);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = '#f2ead8';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.4;
        ctx.fillRect(-3, 0, 12, 34);
        ctx.strokeRect(-3, 0, 12, 34);
      }
      ctx.restore();
      drawRoofBiomeWeathering(ctx, [[cx, 26]], [[cx - 16, 48], [cx + 16, 48]], theme, seed + 5);
      drawForegroundGroundWrap(ctx, cx, baseY + 2, 76, theme, seed + 34, { density: 1.0 });
      break;
    }

    case 'water_wheel': {
      drawGroundApron(ctx, cx, baseY, 50, 16, theme, seed, { yardStyle: 'dirt_yard', tufts: true, pebbles: true, intensity: 0.84 });
      drawEmbeddedFoundation(ctx, cx - 8, baseY + 1, 38, 28, 6, theme, theme.ruinBase, seed + 2, { entrancePath: true, stoopWidth: 10 });
      drawIsoBox(ctx, cx - 8, baseY - 5, 34, 24, 28, '#946b42', ink, 1.7, undefined, { grounded: true, biome: theme, seed });
      polyPath(ctx, [[cx - 38, baseY - 28], [cx - 6, 44], [cx + 28, baseY - 30]]);
      fillAndInk(ctx, '#6e4526', ink, 1.7);
      // Wooden paddle wheel
      ctx.beginPath();
      ctx.arc(cx + 22, baseY - 18, 18, 0, Math.PI * 2);
      fillAndInk(ctx, '#69401f', ink, 1.8);
      ctx.beginPath();
      ctx.arc(cx + 22, baseY - 18, 12, 0, Math.PI * 2);
      fillAndInk(ctx, theme.waterBase, ink, 1.2);
      drawRoofBiomeWeathering(ctx, [[cx - 6, 44]], [[cx - 38, baseY - 28], [cx + 28, baseY - 30]], theme, seed + 5);
      drawForegroundGroundWrap(ctx, cx, baseY + 2, 86, theme, seed + 36, { density: 1.0 });
      break;
    }

    case 'campfire': {
      drawGroundApron(ctx, cx, baseY - 8, 34, 12, theme, seed, { pebbles: true, intensity: 0.82 });
      const glow = ctx.createRadialGradient(cx, 82, 4, cx, 82, 34);
      glow.addColorStop(0, 'rgba(255, 165, 45, 0.72)');
      glow.addColorStop(1, 'rgba(255, 80, 15, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, 82, 34, 0, Math.PI * 2);
      ctx.fill();
      // Logs
      ctx.strokeStyle = '#4a2d16';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(cx - 18, 96);
      ctx.lineTo(cx + 18, 90);
      ctx.moveTo(cx - 16, 88);
      ctx.lineTo(cx + 18, 98);
      ctx.stroke();
      // Flame tongue
      polyPath(ctx, [[cx - 11, 92], [cx - 5, 70], [cx + 2, 58], [cx + 9, 74], [cx + 12, 92]]);
      fillAndInk(ctx, '#ff6a1c', ink, 1.3);
      polyPath(ctx, [[cx - 5, 92], [cx, 68], [cx + 6, 92]]);
      ctx.fillStyle = '#ffe56b';
      ctx.fill();
      break;
    }

    case 'shipyard': {
      drawGroundApron(ctx, cx, baseY, 54, 17, theme, seed, { yardStyle: 'dirt_yard', pebbles: true, intensity: 0.84 });
      drawEmbeddedFoundation(ctx, cx - 10, baseY + 1, 38, 28, 6, theme, theme.ruinBase, seed + 2, { entrancePath: false });
      drawIsoBox(ctx, cx - 10, baseY - 5, 34, 24, 24, '#946b42', ink, 1.7, undefined, { grounded: true, biome: theme, seed });
      polyPath(ctx, [[cx - 38, baseY - 27], [cx - 8, 51], [cx + 24, baseY - 29]]);
      fillAndInk(ctx, '#5c3c20', ink, 1.7);
      drawRoofBiomeWeathering(ctx, [[cx - 8, 51]], [[cx - 38, baseY - 27], [cx + 24, baseY - 29]], theme, seed + 5);
      // Dock pier & timber hull frame
      drawIsoBox(ctx, cx + 22, baseY - 1, 24, 16, 8, '#7a5230', ink, 1.4, undefined, { grounded: true, biome: theme });
      drawForegroundGroundWrap(ctx, cx, baseY + 2, 92, theme, seed + 38, { density: 0.9 });
      break;
    }

    case 'lighthouse': {
      drawGroundApron(ctx, cx, baseY, 42, 15, theme, seed, { yardStyle: 'rock_apron', pebbles: true, intensity: 0.82 });
      drawEmbeddedFoundation(ctx, cx, baseY + 1, 32, 22, 6, theme, theme.ruinBase, seed + 2, { entrancePath: true, stoopWidth: 10 });
      polyPath(ctx, [[cx - 16, baseY - 4], [cx - 10, 42], [cx + 10, 42], [cx + 16, baseY - 4]]);
      fillAndInk(ctx, '#e8e4da', ink, 1.8);
      ctx.fillStyle = '#a82c2c';
      ctx.fillRect(cx - 12, 72, 24, 12);
      ctx.fillRect(cx - 11, 48, 22, 11);
      ctx.fillStyle = '#ffe478';
      ctx.beginPath();
      ctx.arc(cx, 35, 9, 0, Math.PI * 2);
      ctx.fill();
      polyPath(ctx, [[cx - 11, 30], [cx, 16], [cx + 11, 30]]);
      fillAndInk(ctx, '#3a424d', ink, 1.6);
      drawForegroundGroundWrap(ctx, cx, baseY + 2, 70, theme, seed + 40, { density: 0.95 });
      break;
    }

    case 'boat': {
      drawContactShadow(ctx, cx, 88, 36, 12, 0.35, '#0b2230');
      polyPath(ctx, [[cx - 34, 72], [cx + 34, 72], [cx + 22, 92], [cx - 22, 92]]);
      fillAndInk(ctx, '#8c5a32', ink, 1.8);
      ctx.strokeStyle = '#4a2e16';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx, 72);
      ctx.lineTo(cx, 24);
      ctx.stroke();
      polyPath(ctx, [[cx - 2, 26], [cx + 26, 46], [cx - 2, 66]]);
      fillAndInk(ctx, '#f2ead8', ink, 1.6);
      break;
    }

    case 'buoy': {
      ctx.beginPath();
      ctx.ellipse(cx, 82, 16, 7, 0, 0, Math.PI * 2);
      fillAndInk(ctx, '#b83c32', ink, 1.6);
      polyPath(ctx, [[cx - 7, 82], [cx, 44], [cx + 7, 82]]);
      fillAndInk(ctx, '#e8e4da', ink, 1.6);
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.arc(cx, 42, 4.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'flotsam': {
      for (const [fx, fy, a] of [[cx - 10, 82, -0.3], [cx + 8, 86, 0.25]]) {
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(a);
        drawRoundedRect(ctx, -18, -4, 36, 8, 2);
        fillAndInk(ctx, '#8a5d36', ink, 1.4);
        ctx.restore();
      }
      break;
    }

    case 'signpost': {
      drawGroundApron(ctx, cx, baseY - 4, 24, 9, theme, seed, { tufts: true, intensity: 0.65 });
      ctx.fillStyle = '#633f22';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.fillRect(cx - 3.5, 50, 7, baseY - 52);
      ctx.strokeRect(cx - 3.5, 50, 7, baseY - 52);
      polyPath(ctx, [[cx - 22, 54], [cx + 16, 54], [cx + 26, 62], [cx + 16, 70], [cx - 22, 70]]);
      fillAndInk(ctx, '#9c6c3e', ink, 1.6);
      break;
    }

    case 'grail_dig_site': {
      ctx.beginPath();
      ctx.ellipse(cx, 78, 34, 15, 0, 0, Math.PI * 2);
      fillAndInk(ctx, theme.groundDark, ink, 1.6);
      ctx.beginPath();
      ctx.ellipse(cx, 78, 24, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#17110d';
      ctx.fill();
      break;
    }

    // Remaining architectural landmarks (tavern, stables, temple, trading_post,
    // garrison, arena, mercenary_camp, marletto_tower, observation_tower,
    // witch_hut, garden_of_revelation)
    default: {
      const isStoneSite = type === 'garrison' || type === 'arena' || type === 'marletto_tower' || type === 'observation_tower' || type === 'temple' || type === 'garden_of_revelation';
      drawGroundApron(ctx, cx, baseY + 1, 52, 17, theme, seed, {
        yardStyle: isStoneSite ? 'stone_plaza' : 'dirt_yard',
        tufts: true,
        pebbles: true,
        intensity: 0.86,
      });
      if (type === 'garrison' || type === 'arena' || type === 'marletto_tower' || type === 'observation_tower') {
        const isTower = type === 'marletto_tower' || type === 'observation_tower';
        const h = isTower ? 64 : 36;
        const w = isTower ? 28 : 48;
        drawEmbeddedFoundation(ctx, cx, baseY + 2, w + 6, w * 0.72 + 4, 7, theme, theme.ruinDark, seed + 2, { entrancePath: true, stoopWidth: isTower ? 10 : 16 });
        drawIsoBox(ctx, cx, baseY - 5, w, w * 0.72, h, theme.ruinBase, ink, 1.6, undefined, { grounded: true, biome: theme, seed });
        drawStoneMasonry(ctx, cx - w * 0.45, baseY - h - 1, w * 0.9, h - 6, theme.ruinBase, ink, seed, 7, 10);
        if (isTower) {
          polyPath(ctx, [[cx - 20, baseY - h - 5], [cx, 17], [cx + 20, baseY - h - 5]]);
          fillAndInk(ctx, type === 'observation_tower' ? '#3b6d8c' : '#574e47', ink, 1.6);
          drawRoofBiomeWeathering(ctx, [[cx, 17]], [[cx - 20, baseY - h - 5], [cx + 20, baseY - h - 5]], theme, seed + 5);
        } else {
          ctx.beginPath();
          ctx.roundRect(cx - 12, baseY - 27, 24, 22, [10, 10, 0, 0]);
          fillAndInk(ctx, '#140f16', '#f2ca52', 1.5);
        }
      } else if (type === 'temple' || type === 'garden_of_revelation') {
        drawEmbeddedFoundation(ctx, cx, baseY + 2, 60, 28, 9, theme, theme.ruinBase, seed + 2, { entrancePath: true, stoopWidth: 16 });
        for (const px of [-24, -8, 8, 24]) {
          ctx.fillStyle = theme.ruinLight;
          ctx.strokeStyle = rgba(ink, 0.72);
          ctx.lineWidth = 1.0;
          ctx.fillRect(cx + px - 3, 56, 6, baseY - 66);
          ctx.strokeRect(cx + px - 3, 56, 6, baseY - 66);
        }
        polyPath(ctx, [[cx - 34, 56], [cx, 32], [cx + 34, 56]]);
        fillAndInk(ctx, type === 'garden_of_revelation' ? '#6cb878' : '#e0c068', ink, 1.6);
        drawRoofBiomeWeathering(ctx, [[cx, 32]], [[cx - 34, 56], [cx + 34, 56]], theme, seed + 5);
      } else if (type === 'witch_hut') {
        drawEmbeddedFoundation(ctx, cx, baseY + 2, 38, 24, 5, theme, theme.groundDark, seed + 2, { entrancePath: true, stoopWidth: 10 });
        polyPath(ctx, [[cx - 22, baseY - 3], [cx - 18, 66], [cx + 18, 66], [cx + 22, baseY - 3]]);
        fillAndInk(ctx, '#5c4330', ink, 1.6);
        polyPath(ctx, [[cx - 32, 68], [cx - 4, 22], [cx + 8, 28], [cx + 32, 68]]);
        fillAndInk(ctx, '#2f524c', ink, 1.6);
        drawRoofBiomeWeathering(ctx, [[cx - 4, 22], [cx + 8, 28]], [[cx - 32, 68], [cx + 32, 68]], theme, seed + 5);
        ctx.fillStyle = '#73f0be';
        ctx.beginPath();
        ctx.arc(cx, 82, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Tavern / Trading Post / Stables / Mercenary Camp
        const roofCol =
          type === 'tavern'
            ? '#8c3b2b'
            : type === 'trading_post'
              ? '#3b6d8c'
              : type === 'stables'
                ? '#785028'
                : '#5c524a';
        drawEmbeddedFoundation(ctx, cx, baseY + 2, 44, 30, 7, theme, theme.ruinBase, seed + 2, { entrancePath: true, stoopWidth: 13 });
        drawIsoBox(ctx, cx, baseY - 5, 38, 26, 28, '#c9baa0', ink, 1.6, undefined, { grounded: true, biome: theme, seed });
        polyPath(ctx, [[cx - 38, baseY - 31], [cx, 37], [cx + 40, baseY - 33]]);
        fillAndInk(ctx, roofCol, ink, 1.6);
        drawRoofBiomeWeathering(ctx, [[cx, 37]], [[cx - 38, baseY - 31], [cx + 40, baseY - 33]], theme, seed + 5);
        ctx.fillStyle = '#ffe073';
        ctx.fillRect(cx - 16, baseY - 23, 8, 9);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(cx - 16, baseY - 23, 8, 9);
      }
      drawForegroundGroundWrap(ctx, cx, baseY + 2, 92, theme, seed + 44, { density: 1.05 });
      break;
    }
  }

  applySubtleGrain(ctx, S, S, seed + 31, 0.04);
  return canvas;
}
