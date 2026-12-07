// =============================================================================
// Heroes of Might & Magic — Panoramic HD Town Scene PixiJS v8 Controller
// =============================================================================
// Renders interactive panoramic HD scenes for Castle (sunlit alpine citadel,
// cascading waterfall, drifting clouds, golden cathedral spires, fluttering
// banners) and Necropolis (moonlit haunted citadel, swirling spectral mist,
// glowing ossuary towers, purple-cyan GPU bloom).
// Every constructed building in TownState.buildings renders into the layered
// townscape with hover highlight glow, floating tooltip label, and direct
// click-to-open hit-testing (onBuildingClick).

import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import type { BuildingId, FactionId, TownState } from '../core/types';
import { SpriteFactory, spriteFactory as defaultSpriteFactory } from './spriteFactory';
import { EffectsManager, type DynamicLightSpec } from './effects';

const TOWN_W = 1280;
const TOWN_H = 520;

export interface TownCanvasCallbacks {
  onBuildingClick?: (buildingId: BuildingId) => void;
  onBuildingHover?: (buildingId: BuildingId | null) => void;
}

interface BuildingSlotLayout {
  /** Ordered from highest upgrade to base; first present in town.buildings is rendered. */
  chain: BuildingId[];
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  labelMap: Partial<Record<BuildingId, string>>;
  emissiveColor?: number;
}

const CASTLE_LAYOUT: BuildingSlotLayout[] = [
  {
    chain: ['castle', 'citadel', 'fort'],
    x: 640,
    y: 238,
    w: 290,
    h: 130,
    zIndex: 10,
    labelMap: { fort: 'Fort', citadel: 'Citadel', castle: 'Castle' },
  },
  {
    chain: ['grail_building'],
    x: 640,
    y: 126,
    w: 96,
    h: 118,
    zIndex: 14,
    labelMap: { grail_building: 'Colossus (Grail)' },
    emissiveColor: 0xfde047,
  },
  {
    chain: ['dwelling_7_upg', 'dwelling_7'],
    x: 910,
    y: 158,
    w: 138,
    h: 120,
    zIndex: 15,
    labelMap: { dwelling_7: 'Portal of Glory', dwelling_7_upg: 'Upg. Portal of Glory' },
    emissiveColor: 0xbae6fd,
  },
  {
    chain: ['mage_guild_5', 'mage_guild_4', 'mage_guild_3', 'mage_guild_2', 'mage_guild_1'],
    x: 1090,
    y: 224,
    w: 98,
    h: 156,
    zIndex: 18,
    labelMap: {
      mage_guild_1: 'Mage Guild L1',
      mage_guild_2: 'Mage Guild L2',
      mage_guild_3: 'Mage Guild L3',
      mage_guild_4: 'Mage Guild L4',
      mage_guild_5: 'Mage Guild L5',
    },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['capitol', 'city_hall', 'town_hall', 'village_hall'],
    x: 342,
    y: 256,
    w: 170,
    h: 120,
    zIndex: 20,
    labelMap: {
      village_hall: 'Village Hall',
      town_hall: 'Town Hall',
      city_hall: 'City Hall',
      capitol: 'Capitol',
    },
    emissiveColor: 0xfacc15,
  },
  {
    chain: ['dwelling_3_upg', 'dwelling_3'],
    x: 158,
    y: 206,
    w: 106,
    h: 126,
    zIndex: 16,
    labelMap: { dwelling_3: 'Griffin Tower', dwelling_3_upg: 'Upg. Griffin Tower' },
  },
  {
    chain: ['griffin_bastion'],
    x: 74,
    y: 254,
    w: 84,
    h: 76,
    zIndex: 17,
    labelMap: { griffin_bastion: 'Griffin Bastion' },
  },
  {
    chain: ['dwelling_5_upg', 'dwelling_5'],
    x: 822,
    y: 294,
    w: 132,
    h: 102,
    zIndex: 24,
    labelMap: { dwelling_5: 'Monastery', dwelling_5_upg: 'Upg. Monastery' },
  },
  {
    chain: ['dwelling_6_upg', 'dwelling_6'],
    x: 506,
    y: 344,
    w: 152,
    h: 88,
    zIndex: 28,
    labelMap: { dwelling_6: 'Training Grounds', dwelling_6_upg: 'Upg. Training Grounds' },
  },
  {
    chain: ['stables'],
    x: 690,
    y: 356,
    w: 118,
    h: 74,
    zIndex: 29,
    labelMap: { stables: 'Stables' },
  },
  {
    chain: ['dwelling_4_upg', 'dwelling_4'],
    x: 204,
    y: 332,
    w: 126,
    h: 88,
    zIndex: 26,
    labelMap: { dwelling_4: 'Barracks', dwelling_4_upg: 'Upg. Barracks' },
  },
  {
    chain: ['brotherhood_of_the_sword'],
    x: 96,
    y: 358,
    w: 92,
    h: 72,
    zIndex: 27,
    labelMap: { brotherhood_of_the_sword: 'Brotherhood of the Sword' },
  },
  {
    chain: ['dwelling_1_upg', 'dwelling_1'],
    x: 150,
    y: 432,
    w: 114,
    h: 78,
    zIndex: 35,
    labelMap: { dwelling_1: 'Guardhouse', dwelling_1_upg: 'Upg. Guardhouse' },
  },
  {
    chain: ['dwelling_2_upg', 'dwelling_2'],
    x: 314,
    y: 422,
    w: 100,
    h: 92,
    zIndex: 34,
    labelMap: { dwelling_2: "Archers' Tower", dwelling_2_upg: "Upg. Archers' Tower" },
  },
  {
    chain: ['tavern'],
    x: 472,
    y: 438,
    w: 122,
    h: 78,
    zIndex: 36,
    labelMap: { tavern: 'Tavern' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['marketplace'],
    x: 642,
    y: 444,
    w: 132,
    h: 74,
    zIndex: 37,
    labelMap: { marketplace: 'Marketplace' },
  },
  {
    chain: ['resource_silo'],
    x: 780,
    y: 446,
    w: 94,
    h: 70,
    zIndex: 38,
    labelMap: { resource_silo: 'Resource Silo' },
  },
  {
    chain: ['blacksmith'],
    x: 930,
    y: 422,
    w: 116,
    h: 78,
    zIndex: 36,
    labelMap: { blacksmith: 'Blacksmith' },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['shipyard'],
    x: 1124,
    y: 442,
    w: 146,
    h: 82,
    zIndex: 40,
    labelMap: { shipyard: 'Shipyard' },
  },
  {
    chain: ['lighthouse'],
    x: 1196,
    y: 334,
    w: 66,
    h: 122,
    zIndex: 30,
    labelMap: { lighthouse: 'Lighthouse' },
    emissiveColor: 0xfef08a,
  },
];

const NECROPOLIS_LAYOUT: BuildingSlotLayout[] = [
  {
    chain: ['castle', 'citadel', 'fort'],
    x: 640,
    y: 234,
    w: 300,
    h: 138,
    zIndex: 10,
    labelMap: { fort: 'Fort', citadel: 'Citadel', castle: 'Castle' },
  },
  {
    chain: ['grail_building'],
    x: 640,
    y: 124,
    w: 102,
    h: 122,
    zIndex: 14,
    labelMap: { grail_building: 'Soul Prison (Grail)' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['dwelling_7_upg', 'dwelling_7'],
    x: 924,
    y: 164,
    w: 146,
    h: 120,
    zIndex: 15,
    labelMap: { dwelling_7: 'Dragon Vault', dwelling_7_upg: 'Upg. Dragon Vault' },
    emissiveColor: 0x22d3ee,
  },
  {
    chain: ['mage_guild_5', 'mage_guild_4', 'mage_guild_3', 'mage_guild_2', 'mage_guild_1'],
    x: 1094,
    y: 222,
    w: 100,
    h: 160,
    zIndex: 18,
    labelMap: {
      mage_guild_1: 'Mage Guild L1',
      mage_guild_2: 'Mage Guild L2',
      mage_guild_3: 'Mage Guild L3',
      mage_guild_4: 'Mage Guild L4',
      mage_guild_5: 'Mage Guild L5',
    },
    emissiveColor: 0xa855f7,
  },
  {
    chain: ['capitol', 'city_hall', 'town_hall', 'village_hall'],
    x: 344,
    y: 256,
    w: 170,
    h: 120,
    zIndex: 20,
    labelMap: {
      village_hall: 'Village Hall',
      town_hall: 'Town Hall',
      city_hall: 'City Hall',
      capitol: 'Capitol',
    },
    emissiveColor: 0xc084fc,
  },
  {
    chain: ['dwelling_5_upg', 'dwelling_5'],
    x: 162,
    y: 212,
    w: 118,
    h: 126,
    zIndex: 16,
    labelMap: { dwelling_5: 'Mausoleum', dwelling_5_upg: 'Upg. Mausoleum' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['necromancy_amplifier'],
    x: 78,
    y: 274,
    w: 88,
    h: 96,
    zIndex: 18,
    labelMap: { necromancy_amplifier: 'Necromancy Amplifier' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['dwelling_4_upg', 'dwelling_4'],
    x: 822,
    y: 294,
    w: 132,
    h: 108,
    zIndex: 24,
    labelMap: { dwelling_4: 'Estate', dwelling_4_upg: 'Upg. Estate' },
    emissiveColor: 0xef4444,
  },
  {
    chain: ['dwelling_6_upg', 'dwelling_6'],
    x: 508,
    y: 342,
    w: 152,
    h: 92,
    zIndex: 28,
    labelMap: { dwelling_6: 'Hall of Darkness', dwelling_6_upg: 'Upg. Hall of Darkness' },
    emissiveColor: 0xef4444,
  },
  {
    chain: ['skeleton_transformer'],
    x: 694,
    y: 356,
    w: 118,
    h: 82,
    zIndex: 29,
    labelMap: { skeleton_transformer: 'Skeleton Transformer' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['dwelling_3_upg', 'dwelling_3'],
    x: 204,
    y: 334,
    w: 126,
    h: 88,
    zIndex: 26,
    labelMap: { dwelling_3: 'Tomb of Souls', dwelling_3_upg: 'Upg. Tomb of Souls' },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['cover_of_darkness'],
    x: 96,
    y: 368,
    w: 94,
    h: 78,
    zIndex: 27,
    labelMap: { cover_of_darkness: 'Cover of Darkness' },
    emissiveColor: 0x9333ea,
  },
  {
    chain: ['dwelling_1_upg', 'dwelling_1'],
    x: 152,
    y: 432,
    w: 116,
    h: 80,
    zIndex: 35,
    labelMap: { dwelling_1: 'Cursed Temple', dwelling_1_upg: 'Upg. Cursed Temple' },
  },
  {
    chain: ['unearthed_graves'],
    x: 54,
    y: 446,
    w: 84,
    h: 64,
    zIndex: 36,
    labelMap: { unearthed_graves: 'Unearthed Graves' },
  },
  {
    chain: ['dwelling_2_upg', 'dwelling_2'],
    x: 314,
    y: 428,
    w: 116,
    h: 84,
    zIndex: 34,
    labelMap: { dwelling_2: 'Graveyard', dwelling_2_upg: 'Upg. Graveyard' },
  },
  {
    chain: ['tavern'],
    x: 472,
    y: 438,
    w: 122,
    h: 78,
    zIndex: 36,
    labelMap: { tavern: 'Tavern' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['marketplace'],
    x: 642,
    y: 444,
    w: 132,
    h: 74,
    zIndex: 37,
    labelMap: { marketplace: 'Marketplace' },
  },
  {
    chain: ['resource_silo'],
    x: 780,
    y: 446,
    w: 94,
    h: 70,
    zIndex: 38,
    labelMap: { resource_silo: 'Resource Silo' },
  },
  {
    chain: ['blacksmith'],
    x: 930,
    y: 424,
    w: 116,
    h: 78,
    zIndex: 36,
    labelMap: { blacksmith: 'Blacksmith' },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['shipyard'],
    x: 1126,
    y: 442,
    w: 146,
    h: 82,
    zIndex: 40,
    labelMap: { shipyard: 'Shipyard' },
  },
];

// -----------------------------------------------------------------------------
// Painted HD Panorama Backdrops & Architectural Structure Renderers
// -----------------------------------------------------------------------------

const townPanoramaCache = new Map<FactionId, Texture>();

function getTownPanoramaTexture(faction: FactionId): Texture {
  const existing = townPanoramaCache.get(faction);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = TOWN_W;
  canvas.height = TOWN_H;
  const ctx = canvas.getContext('2d')!;

  if (faction === 'castle') {
    // Golden alpine sunrise sky
    const sky = ctx.createLinearGradient(0, 0, 0, 260);
    sky.addColorStop(0, '#173b73');
    sky.addColorStop(0.5, '#4c88c4');
    sky.addColorStop(1, '#dcebf7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, TOWN_W, 270);

    // Radiant sunbeams
    const sun = ctx.createRadialGradient(230, 86, 12, 230, 86, 260);
    sun.addColorStop(0, 'rgba(255, 250, 224, 0.95)');
    sun.addColorStop(0.4, 'rgba(253, 224, 130, 0.35)');
    sun.addColorStop(1, 'rgba(253, 224, 130, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, 560, 320);

    // Snow-capped majestic mountain range
    const mGrad = ctx.createLinearGradient(0, 40, 0, 250);
    mGrad.addColorStop(0, '#eef6ff');
    mGrad.addColorStop(0.4, '#6e89ad');
    mGrad.addColorStop(1, '#374c6b');
    ctx.fillStyle = mGrad;
    ctx.beginPath();
    ctx.moveTo(0, 220);
    ctx.lineTo(150, 74);
    ctx.lineTo(310, 175);
    ctx.lineTo(520, 42);
    ctx.lineTo(740, 162);
    ctx.lineTo(950, 56);
    ctx.lineTo(1140, 152);
    ctx.lineTo(1280, 92);
    ctx.lineTo(1280, 260);
    ctx.lineTo(0, 260);
    ctx.closePath();
    ctx.fill();

    // Lush emerald tiered valley hills
    const hill1 = ctx.createLinearGradient(0, 180, 0, 420);
    hill1.addColorStop(0, '#4d8c45');
    hill1.addColorStop(1, '#264d29');
    ctx.fillStyle = hill1;
    ctx.beginPath();
    ctx.moveTo(0, 235);
    ctx.quadraticCurveTo(340, 170, 680, 225);
    ctx.quadraticCurveTo(1000, 275, 1280, 195);
    ctx.lineTo(1280, TOWN_H);
    ctx.lineTo(0, TOWN_H);
    ctx.closePath();
    ctx.fill();

    // Cascading alpine waterfall (right-center cliff)
    const wfGrad = ctx.createLinearGradient(980, 188, 980, 420);
    wfGrad.addColorStop(0, '#e0f2fe');
    wfGrad.addColorStop(0.6, '#7dd3fc');
    wfGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = wfGrad;
    ctx.beginPath();
    ctx.moveTo(968, 194);
    ctx.lineTo(1004, 194);
    ctx.lineTo(1018, 412);
    ctx.lineTo(954, 412);
    ctx.closePath();
    ctx.fill();

    // Sunlit harbor lake (bottom right for Shipyard)
    const lake = ctx.createLinearGradient(920, 390, 1280, TOWN_H);
    lake.addColorStop(0, '#1d6b9c');
    lake.addColorStop(1, '#0d3659');
    ctx.fillStyle = lake;
    ctx.beginPath();
    ctx.moveTo(860, 442);
    ctx.quadraticCurveTo(1050, 380, 1280, 392);
    ctx.lineTo(1280, TOWN_H);
    ctx.lineTo(830, TOWN_H);
    ctx.closePath();
    ctx.fill();

    // Cobblestone royal plaza road winding through town
    ctx.strokeStyle = '#c4baa8';
    ctx.lineWidth = 34;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(640, 300);
    ctx.quadraticCurveTo(540, 390, 380, 468);
    ctx.moveTo(640, 300);
    ctx.quadraticCurveTo(780, 392, 920, 472);
    ctx.stroke();
  } else {
    // Necropolis moonlit haunted valley
    const sky = ctx.createLinearGradient(0, 0, 0, 270);
    sky.addColorStop(0, '#070412');
    sky.addColorStop(0.55, '#1f1038');
    sky.addColorStop(1, '#3c1b4a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, TOWN_W, 270);

    // Pale giant full moon & mystic violet-cyan aura
    const moonGlow = ctx.createRadialGradient(970, 86, 26, 970, 86, 195);
    moonGlow.addColorStop(0, 'rgba(241, 245, 255, 0.96)');
    moonGlow.addColorStop(0.24, 'rgba(192, 132, 252, 0.42)');
    moonGlow.addColorStop(0.6, 'rgba(56, 189, 248, 0.14)');
    moonGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = moonGlow;
    ctx.fillRect(740, 0, 460, 290);

    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.arc(970, 86, 40, 0, Math.PI * 2);
    ctx.fill();

    // Jagged obsidian crags
    ctx.fillStyle = '#140c21';
    ctx.beginPath();
    ctx.moveTo(0, 230);
    ctx.lineTo(130, 88);
    ctx.lineTo(270, 178);
    ctx.lineTo(480, 58);
    ctx.lineTo(660, 154);
    ctx.lineTo(840, 74);
    ctx.lineTo(1060, 168);
    ctx.lineTo(1280, 96);
    ctx.lineTo(1280, 270);
    ctx.lineTo(0, 270);
    ctx.closePath();
    ctx.fill();

    // Cursed ash plateau & dark river
    const ground = ctx.createLinearGradient(0, 200, 0, TOWN_H);
    ground.addColorStop(0, '#2c2238');
    ground.addColorStop(0.55, '#1d1626');
    ground.addColorStop(1, '#100c17');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 210, TOWN_W, TOWN_H - 210);

    // Haunted black water bay (bottom right for Shipyard)
    const bay = ctx.createLinearGradient(920, 390, 1280, TOWN_H);
    bay.addColorStop(0, '#13313b');
    bay.addColorStop(1, '#081821');
    ctx.fillStyle = bay;
    ctx.beginPath();
    ctx.moveTo(870, 442);
    ctx.quadraticCurveTo(1060, 382, 1280, 392);
    ctx.lineTo(1280, TOWN_H);
    ctx.lineTo(830, TOWN_H);
    ctx.closePath();
    ctx.fill();

    // Eerie green ground mist
    const mist = ctx.createLinearGradient(0, 250, 0, 380);
    mist.addColorStop(0, 'rgba(74, 222, 128, 0.14)');
    mist.addColorStop(1, 'rgba(74, 222, 128, 0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, 250, TOWN_W, 130);
  }

  const tex = Texture.from(canvas);
  townPanoramaCache.set(faction, tex);
  return tex;
}

function drawTownBuildingGraphic(
  g: Graphics,
  buildingId: BuildingId,
  faction: FactionId,
  w: number,
  h: number,
  hovered: boolean,
): void {
  g.clear();
  const isNecro = faction === 'necropolis';
  const stone = isNecro ? 0x3b344a : 0xe5e0d4;
  const stoneDark = isNecro ? 0x221d2e : 0xa89f8f;
  const roof = isNecro ? 0x581c87 : 0x1d4ed8;
  const accent = isNecro ? 0x4ade80 : 0xfacc15;
  const outline = hovered ? (isNecro ? 0x4ade80 : 0xfef08a) : 0x120f1a;
  const strokeW = hovered ? 3.2 : 1.8;

  const hw = w / 2;
  const hh = h / 2;

  // Soft ground base shadow
  g.ellipse(0, hh - 4, hw * 0.88, 12).fill({ color: 0x070912, alpha: 0.48 });

  if (hovered) {
    g.ellipse(0, 0, hw * 0.95, hh * 0.88).fill({ color: accent, alpha: 0.16 });
  }

  if (buildingId === 'fort' || buildingId === 'citadel' || buildingId === 'castle') {
    // Panoramic fortress wall & spires
    g.rect(-hw, -hh * 0.2, w, hh * 1.15).fill({ color: stone }).stroke({ width: strokeW, color: outline });
    const towerCount = buildingId === 'castle' ? 4 : buildingId === 'citadel' ? 3 : 2;
    for (let i = 0; i < towerCount; i++) {
      const tx = -hw + 24 + (i * (w - 48)) / Math.max(1, towerCount - 1);
      g.rect(tx - 16, -hh * 0.72, 32, hh * 1.65).fill({ color: stoneDark }).stroke({ width: strokeW, color: outline });
      g.poly([tx - 20, -hh * 0.72, tx, -hh * 1.08, tx + 20, -hh * 0.72])
        .fill({ color: roof })
        .stroke({ width: strokeW, color: outline });
    }
    // Central gate arch
    g.roundRect(-24, hh * 0.1, 48, hh * 0.82, 12).fill({ color: 0x120e1c }).stroke({ width: 2, color: accent });
  } else if (buildingId === 'grail_building') {
    // Majestic Colossus statue (Castle) or swirling Soul Prison obelisk (Necropolis)
    g.rect(-24, hh * 0.45, 48, hh * 0.5).fill({ color: stoneDark }).stroke({ width: strokeW, color: outline });
    g.poly([-16, hh * 0.45, 0, -hh, 16, hh * 0.45]).fill({ color: accent }).stroke({ width: strokeW, color: outline });
    g.circle(0, -hh * 0.55, 18).fill({ color: accent, alpha: 0.42 });
  } else if (buildingId.startsWith('mage_guild')) {
    const level = Number(buildingId.slice(-1)) || 1;
    const tiers = Math.min(5, Math.max(1, level));
    for (let t = 0; t < tiers; t++) {
      const tw = w * (0.78 - t * 0.09);
      const ty = hh - 10 - (t + 1) * (h / (tiers + 1.5));
      const th = h / (tiers + 1.5) + 4;
      g.rect(-tw / 2, ty, tw, th).fill({ color: t % 2 === 0 ? stone : stoneDark }).stroke({ width: strokeW, color: outline });
    }
    g.poly([-24, -hh * 0.55, 0, -hh, 24, -hh * 0.55]).fill({ color: roof }).stroke({ width: strokeW, color: outline });
    g.circle(0, -hh * 0.92, 7 + level).fill({ color: isNecro ? 0xc084fc : 0x38bdf8 });
  } else if (buildingId === 'shipyard') {
    // Pier & moored vessel
    g.rect(-hw * 0.9, 6, w * 0.9, 14).fill({ color: 0x78350f }).stroke({ width: strokeW, color: outline });
    g.poly([-hw * 0.55, 4, hw * 0.55, 4, hw * 0.35, 28, -hw * 0.35, 28])
      .fill({ color: isNecro ? 0x3b2a4a : 0x92400e })
      .stroke({ width: strokeW, color: outline });
    g.poly([0, -hh * 0.85, 34, -4, 0, -2]).fill({ color: isNecro ? 0x6b21a8 : 0xf8fafc }).stroke({ width: 1.5, color: outline });
  } else if (buildingId === 'capitol' || buildingId === 'city_hall' || buildingId === 'town_hall' || buildingId === 'village_hall') {
    // Civic Hall with grand columns & golden/purple dome for City Hall / Capitol
    g.rect(-hw * 0.85, -hh * 0.2, w * 0.85, hh * 1.1).fill({ color: stone }).stroke({ width: strokeW, color: outline });
    g.poly([-hw * 0.94, -hh * 0.2, 0, -hh * 0.72, hw * 0.94, -hh * 0.2])
      .fill({ color: roof })
      .stroke({ width: strokeW, color: outline });
    if (buildingId === 'capitol' || buildingId === 'city_hall') {
      g.circle(0, -hh * 0.58, buildingId === 'capitol' ? 28 : 20)
        .fill({ color: buildingId === 'capitol' ? accent : roof })
        .stroke({ width: strokeW, color: outline });
    }
    // Columns
    for (let cx = -hw * 0.6; cx <= hw * 0.6; cx += hw * 0.4) {
      g.rect(cx - 4, -hh * 0.14, 8, hh * 0.98).fill({ color: stoneDark });
    }
  } else {
    // Rich architectural fantasy hall / creature dwelling / special building
    const isUpgraded = buildingId.endsWith('_upg');
    g.rect(-hw * 0.78, -hh * 0.18, w * 0.78, hh * 1.08)
      .fill({ color: stone })
      .stroke({ width: strokeW, color: outline });
    g.poly([-hw * 0.88, -hh * 0.18, 0, -hh * 0.85, hw * 0.88, -hh * 0.18])
      .fill({ color: isUpgraded ? accent : roof })
      .stroke({ width: strokeW, color: outline });
    // Glowing arched portal window
    g.roundRect(-12, 4, 24, hh * 0.78, 8).fill({ color: 0x161221 }).stroke({ width: 1.5, color: accent });
    g.circle(0, -hh * 0.44, 5).fill({ color: accent });
  }
}

// -----------------------------------------------------------------------------
// TownCanvasController
// -----------------------------------------------------------------------------

interface RenderedBuildingSlot {
  buildingId: BuildingId;
  label: string;
  slot: BuildingSlotLayout;
  graphics: Graphics;
}

export class TownCanvasController {
  private readonly sprites: SpriteFactory;
  private readonly callbacks: TownCanvasCallbacks;
  private readonly effects: EffectsManager;

  private app: Application | null = null;
  private hostEl: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;
  private mounted = false;
  private mounting = false;

  private readonly sceneRoot = new Container();
  private readonly backdropSprite = new Sprite();
  private readonly atmosphereLayer = new Container();
  private readonly buildingLayer = new Container();
  private readonly overlayLayer = new Container();
  private readonly tooltipContainer = new Container();
  private readonly tooltipBg = new Graphics();
  private readonly tooltipText: Text;

  private readonly clouds: Array<{ sprite: Graphics; speed: number }> = [];
  private readonly renderedBuildings: RenderedBuildingSlot[] = [];

  private town: TownState | null = null;
  private hoveredBuildingId: BuildingId | null = null;
  private viewW = TOWN_W;
  private viewH = TOWN_H;
  private sceneScale = 1;
  private sceneOffsetX = 0;
  private sceneOffsetY = 0;
  private animTime = 0;

  private readonly boundTicker: (ticker: { deltaMS: number }) => void;

  constructor(
    callbacks: TownCanvasCallbacks = {},
    sprites: SpriteFactory = defaultSpriteFactory,
  ) {
    this.callbacks = callbacks;
    this.sprites = sprites;
    this.effects = new EffectsManager(this.sprites);

    this.tooltipText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: 15,
        fontWeight: '700',
        fill: '#fef9c3',
      }),
    });
    this.tooltipText.anchor.set(0.5);
    this.tooltipContainer.addChild(this.tooltipBg);
    this.tooltipContainer.addChild(this.tooltipText);
    this.tooltipContainer.visible = false;
    this.tooltipContainer.eventMode = 'none';

    this.boundTicker = (ticker) => this.tick(ticker.deltaMS / 1000);
  }

  public async mount(container: HTMLElement): Promise<void> {
    if (this.destroyed || this.mounted || this.mounting) return;
    this.mounting = true;
    this.hostEl = container;
    const w = Math.max(1, container.clientWidth || TOWN_W);
    const h = Math.max(1, container.clientHeight || TOWN_H);

    const app = new Application();
    await app.init({
      width: w,
      height: h,
      background: 0x080a12,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    this.mounting = false;

    if (this.destroyed) {
      this.effects.destroy();
      app.destroy({ removeView: true }, { children: true });
      return;
    }

    this.app = app;
    this.mounted = true;

    const canvas = app.canvas;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);

    this.backdropSprite.anchor.set(0.5);
    this.buildingLayer.sortableChildren = true;
    this.sceneRoot.addChild(this.atmosphereLayer);
    this.sceneRoot.addChild(this.buildingLayer);
    this.effects.attachTo(this.sceneRoot, this.overlayLayer);
    this.sceneRoot.addChild(this.overlayLayer);
    this.sceneRoot.addChild(this.tooltipContainer);

    app.stage.addChild(this.backdropSprite);
    app.stage.addChild(this.sceneRoot);
    this.updateSceneFit(w, h);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    }

    app.ticker.add(this.boundTicker);
    if (this.town) {
      this.syncTownScene();
    }
  }

  private handleResize(): void {
    if (!this.app || !this.hostEl || this.destroyed) return;
    const w = Math.max(1, this.hostEl.clientWidth);
    const h = Math.max(1, this.hostEl.clientHeight);
    this.app.renderer.resize(w, h);
    this.updateSceneFit(w, h);
  }

  private updateSceneFit(viewW: number, viewH: number): void {
    this.viewW = Math.max(1, viewW);
    this.viewH = Math.max(1, viewH);

    // Full-bleed edge-to-edge panorama backdrop (zero black letterbox strips)
    const coverScale = Math.max(this.viewW / TOWN_W, this.viewH / TOWN_H);
    this.backdropSprite.width = TOWN_W * coverScale;
    this.backdropSprite.height = TOWN_H * coverScale;
    this.backdropSprite.position.set(this.viewW / 2, this.viewH / 2);

    // Interactive town buildings & tooltips cleanly contained inside viewport
    const scale = Math.min(this.viewW / TOWN_W, this.viewH / TOWN_H);
    this.sceneScale = Math.max(0.25, scale);
    this.sceneOffsetX = (this.viewW - TOWN_W * this.sceneScale) / 2;
    this.sceneOffsetY = (this.viewH - TOWN_H * this.sceneScale) / 2;
    this.sceneRoot.scale.set(this.sceneScale);
    this.sceneRoot.position.set(this.sceneOffsetX, this.sceneOffsetY);
  }

  public updateTown(town: TownState): void {
    this.town = town;
    if (this.mounted) {
      this.syncTownScene();
    }
  }

  public playBuildCelebration(buildingId: BuildingId): void {
    const entry = this.renderedBuildings.find((b) => b.buildingId === buildingId);
    const x = entry ? entry.slot.x : TOWN_W / 2;
    const y = entry ? entry.slot.y : TOWN_H / 2;
    if (this.town?.faction === 'necropolis') {
      this.effects.spawnDeathCloud(x, y);
      this.effects.spawnBuffAura(x, y, 0xa855f7);
    } else {
      this.effects.spawnResurrectionBeam(x, y);
      this.effects.spawnTreasureBurst(x, y);
    }
  }

  private rebuildAtmosphere(faction: FactionId): void {
    this.atmosphereLayer.removeChildren().forEach((c) => c.destroy());
    this.clouds.length = 0;

    const isNecro = faction === 'necropolis';
    for (let i = 0; i < 6; i++) {
      const g = new Graphics();
      const col = isNecro ? 0x6b21a8 : 0xffffff;
      const alpha = isNecro ? 0.14 : 0.34;
      g.ellipse(0, 0, 75 + i * 16, 20 + (i % 3) * 6).fill({ color: col, alpha });
      g.ellipse(42, -6, 52, 16).fill({ color: col, alpha: alpha * 0.85 });
      g.position.set((i * 230) % TOWN_W, isNecro ? 250 + (i % 3) * 55 : 44 + (i % 3) * 32);
      this.atmosphereLayer.addChild(g);
      this.clouds.push({ sprite: g, speed: (isNecro ? 14 : 10) + i * 2.5 });
    }
  }

  private syncTownScene(): void {
    if (!this.town) return;
    const town = this.town;
    const isNecro = town.faction === 'necropolis';

    this.backdropSprite.texture = getTownPanoramaTexture(town.faction);
    this.updateSceneFit(this.viewW, this.viewH);

    this.rebuildAtmosphere(town.faction);
    this.effects.setAmbientEnvironment(
      isNecro ? 'town_necropolis' : 'town_castle',
      TOWN_W,
      TOWN_H,
    );

    // Clear previous building nodes
    this.buildingLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.renderedBuildings.length = 0;
    this.hoveredBuildingId = null;
    this.tooltipContainer.visible = false;

    const builtSet = new Set<BuildingId>(town.buildings);
    const layout = isNecro ? NECROPOLIS_LAYOUT : CASTLE_LAYOUT;
    const lights: DynamicLightSpec[] = [];

    for (const slot of layout) {
      const activeId = slot.chain.find((id) => builtSet.has(id));
      if (!activeId) continue;

      const label = slot.labelMap[activeId] ?? activeId.replace(/_/g, ' ');
      const g = new Graphics();
      g.position.set(slot.x, slot.y);
      g.zIndex = slot.zIndex;
      g.eventMode = 'static';
      g.cursor = 'pointer';

      drawTownBuildingGraphic(g, activeId, town.faction, slot.w, slot.h, false);

      g.on('pointerover', () => {
        this.hoveredBuildingId = activeId;
        drawTownBuildingGraphic(g, activeId, town.faction, slot.w, slot.h, true);
        this.showTooltip(slot.x, slot.y - slot.h / 2 - 18, label, isNecro);
        this.callbacks.onBuildingHover?.(activeId);
      });

      g.on('pointerout', () => {
        if (this.hoveredBuildingId === activeId) {
          this.hoveredBuildingId = null;
          this.tooltipContainer.visible = false;
          this.callbacks.onBuildingHover?.(null);
        }
        drawTownBuildingGraphic(g, activeId, town.faction, slot.w, slot.h, false);
      });

      g.on('pointertap', () => {
        this.callbacks.onBuildingClick?.(activeId);
      });

      this.buildingLayer.addChild(g);
      this.renderedBuildings.push({ buildingId: activeId, label, slot, graphics: g });

      if (slot.emissiveColor !== undefined) {
        lights.push({
          id: `town_bldg_${activeId}`,
          x: slot.x,
          y: slot.y - slot.h * 0.25,
          radius: activeId === 'grail_building' ? 160 : 95,
          color: slot.emissiveColor,
          intensity: activeId === 'grail_building' ? 0.52 : 0.3,
          flicker: 0.14,
          bloom: true,
        });
      }
    }

    this.effects.setDynamicLights(lights);
  }

  private showTooltip(x: number, y: number, label: string, isNecro: boolean): void {
    this.tooltipText.text = label;
    const padX = 16;
    const padY = 8;
    const tw = Math.max(96, this.tooltipText.width + padX * 2);
    const th = 30 + padY * 0.4;
    const clampedX = Math.max(tw / 2 + 12, Math.min(TOWN_W - tw / 2 - 12, x));
    const clampedY = Math.max(th / 2 + 10, y);

    this.tooltipBg.clear();
    this.tooltipBg
      .roundRect(-tw / 2, -th / 2, tw, th, 8)
      .fill({ color: 0x0b0e18, alpha: 0.88 })
      .stroke({ width: 1.8, color: isNecro ? 0x4ade80 : 0xd4af37, alpha: 0.95 });

    this.tooltipContainer.position.set(clampedX, clampedY);
    this.tooltipContainer.visible = true;
  }

  private tick(dt: number): void {
    if (this.destroyed) return;
    this.animTime += dt;

    const sideMargin = Math.max(0, this.sceneOffsetX / this.sceneScale);
    const minX = -sideMargin - 160;
    const maxX = TOWN_W + sideMargin + 160;
    for (const c of this.clouds) {
      c.sprite.x += c.speed * dt;
      if (c.sprite.x > maxX) c.sprite.x = minX;
    }

    this.effects.update(dt);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.app) {
      this.app.ticker.remove(this.boundTicker);
      this.effects.destroy();
      this.app.destroy({ removeView: true }, { children: true });
      this.app = null;
    }

    this.clouds.length = 0;
    this.renderedBuildings.length = 0;
    this.mounted = false;
  }
}
