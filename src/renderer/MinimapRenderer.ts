// =============================================================================
// Heroes of Might & Magic — Fast Interactive Canvas2D Minimap Renderer
// =============================================================================
// Renders Surface/Underground terrain, roads, Fog of War, owned/neutral towns,
// mines, hero markers, and the active camera viewport rectangle at 60fps even
// for 144x144 Extra Large maps, with click/drag pan coordinate helpers.

import type {
  GameState,
  MapLayer,
  PlayerState,
  TerrainType,
  TilePos,
} from '../core/types';
import { PLAYER_COLOR_HEX } from '../core/constants';
import type { CameraViewport } from './AdventureCanvas';

export interface MinimapRenderOptions {
  layer?: MapLayer;
  viewerPlayerId?: string;
  viewport?: CameraViewport | null;
  revealAll?: boolean;
}

const TERRAIN_RGB: Record<TerrainType, [number, number, number]> = {
  grass: [72, 134, 62],
  dirt: [122, 92, 62],
  sand: [208, 178, 114],
  snow: [222, 234, 246],
  swamp: [58, 86, 63],
  rough: [126, 112, 92],
  lava: [158, 62, 36],
  subterranean: [64, 56, 82],
  water: [26, 92, 146],
  rock: [36, 36, 46],
};

// Reusable offscreen buffer for pixel-exact terrain stamping
let offscreenCanvas: HTMLCanvasElement | null = null;
let offscreenCtx: CanvasRenderingContext2D | null = null;

function getOffscreenBuffer(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  if (!offscreenCanvas) {
    offscreenCanvas = document.createElement('canvas');
    offscreenCtx = offscreenCanvas.getContext('2d');
  }
  if (offscreenCanvas.width !== w || offscreenCanvas.height !== h) {
    offscreenCanvas.width = w;
    offscreenCanvas.height = h;
  }
  if (!offscreenCtx) {
    throw new Error('Unable to acquire minimap 2D context');
  }
  return { canvas: offscreenCanvas, ctx: offscreenCtx };
}

function resolveViewer(state: GameState, viewerPlayerId?: string): PlayerState | null {
  if (viewerPlayerId) {
    const found = state.players.find((p) => p.id === viewerPlayerId);
    if (found) return found;
  }
  return state.players[state.currentPlayerIndex] ?? null;
}

export function renderMinimap(
  canvas: HTMLCanvasElement,
  state: GameState,
  options: MinimapRenderOptions = {},
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const map = state.map;
  const layer: MapLayer = options.layer ?? options.viewport?.layer ?? 0;
  const grid = map.layers[layer];
  if (!grid || grid.length === 0) return;

  const mapW = map.width;
  const mapH = map.height;
  const cw = canvas.width;
  const ch = canvas.height;
  if (cw <= 0 || ch <= 0 || mapW <= 0 || mapH <= 0) return;

  const viewer = resolveViewer(state, options.viewerPlayerId);
  const visibility = viewer?.visibility[layer];
  const revealAll = Boolean(options.revealAll);

  // 1. Stamp 1px-per-tile terrain + roads + fog into offscreen ImageData
  const off = getOffscreenBuffer(mapW, mapH);
  const img = off.ctx.createImageData(mapW, mapH);
  const data = img.data;

  for (let y = 0; y < mapH; y++) {
    const row = grid[y];
    if (!row) continue;
    for (let x = 0; x < mapW; x++) {
      const idx = y * mapW + x;
      const p = idx * 4;
      const fog = revealAll ? 2 : (visibility?.[idx] ?? 0);

      if (fog === 0) {
        data[p] = 8;
        data[p + 1] = 10;
        data[p + 2] = 18;
        data[p + 3] = 255;
        continue;
      }

      const tile = row[x];
      let [r, g, b] = TERRAIN_RGB[tile.terrain] ?? TERRAIN_RGB.grass;

      if (tile.obstacleKind === 'mountain' || tile.obstacleKind === 'cavern_wall') {
        r = Math.round(r * 0.55);
        g = Math.round(g * 0.55);
        b = Math.round(b * 0.62);
      } else if (tile.obstacleKind === 'forest') {
        r = Math.round(r * 0.68);
        g = Math.round(g * 0.78);
        b = Math.round(b * 0.68);
      } else if (tile.road !== 'none') {
        r = tile.road === 'cobblestone' ? 196 : 168;
        g = tile.road === 'cobblestone' ? 202 : 138;
        b = tile.road === 'cobblestone' ? 214 : 96;
      }

      if (fog === 1) {
        r = Math.round(r * 0.52);
        g = Math.round(g * 0.54);
        b = Math.round(b * 0.6);
      }

      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }
  }

  off.ctx.putImageData(img, 0, 0);

  // Blit terrain onto minimap canvas
  ctx.clearRect(0, 0, cw, ch);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off.canvas, 0, 0, cw, ch);

  const scaleX = cw / mapW;
  const scaleY = ch / mapH;

  const getPlayerHex = (ownerId: string | null | undefined): string => {
    if (!ownerId) return '#cbd5e1';
    const pl = state.players.find((p) => p.id === ownerId);
    return pl ? PLAYER_COLOR_HEX[pl.color].primary : '#cbd5e1';
  };

  // 2. Flagged Mines & Gateways (subtle crisp dots)
  for (const obj of Object.values(state.map.objects)) {
    if (obj.consumed || obj.coord.layer !== layer) continue;
    const idx = obj.coord.y * mapW + obj.coord.x;
    const fog = revealAll ? 2 : (visibility?.[idx] ?? 0);
    if (fog === 0) continue;

    if (obj.type === 'mine' || obj.type === 'subterranean_gate' || obj.type === 'monolith_two_way') {
      const mx = (obj.coord.x + 0.5) * scaleX;
      const my = (obj.coord.y + 0.5) * scaleY;
      ctx.fillStyle =
        obj.type === 'mine'
          ? getPlayerHex(obj.ownerId)
          : obj.type === 'subterranean_gate'
            ? '#f59e0b'
            : '#38bdf8';
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }
  }

  // 3. Towns (prominent player-colored squares with crisp white border)
  for (const town of Object.values(state.towns)) {
    if (town.coord.layer !== layer) continue;
    const idx = town.coord.y * mapW + town.coord.x;
    const fog = revealAll ? 2 : (visibility?.[idx] ?? 0);
    if (fog === 0) continue;

    const tx = (town.coord.x + 0.5) * scaleX;
    const ty = (town.coord.y + 0.5) * scaleY;
    const sz = Math.max(6, Math.min(10, Math.round(scaleX * 2.2)));

    ctx.fillStyle = getPlayerHex(town.ownerId);
    ctx.fillRect(tx - sz / 2, ty - sz / 2, sz, sz);
    ctx.strokeStyle = town.id === state.activeTownId ? '#fde047' : '#ffffff';
    ctx.lineWidth = town.id === state.activeTownId ? 2 : 1.2;
    ctx.strokeRect(tx - sz / 2, ty - sz / 2, sz, sz);
  }

  // 4. Heroes (diamond pips; active hero gets gleaming gold ring)
  for (const hero of Object.values(state.heroes)) {
    if (!hero.alive || hero.garrisonedTownId || hero.coord.layer !== layer) continue;
    const idx = hero.coord.y * mapW + hero.coord.x;
    const fog = revealAll ? 2 : (visibility?.[idx] ?? 0);
    const isFriendly = viewer !== null && hero.ownerId === viewer.id;
    if (!isFriendly && fog < 2) continue;

    const hx = (hero.coord.x + 0.5) * scaleX;
    const hy = (hero.coord.y + 0.5) * scaleY;
    const isSelected = hero.id === state.activeHeroId;

    ctx.fillStyle = getPlayerHex(hero.ownerId);
    ctx.beginPath();
    ctx.moveTo(hx, hy - 4.5);
    ctx.lineTo(hx + 4.5, hy);
    ctx.lineTo(hx, hy + 4.5);
    ctx.lineTo(hx - 4.5, hy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isSelected ? '#fde047' : '#090910';
    ctx.lineWidth = isSelected ? 2 : 1.2;
    ctx.stroke();
  }

  // 5. Current Camera Viewport Box
  const vp = options.viewport;
  if (vp && vp.layer === layer) {
    const vx = (vp.x - vp.viewTilesW / 2) * scaleX;
    const vy = (vp.y - vp.viewTilesH / 2) * scaleY;
    const vw = vp.viewTilesW * scaleX;
    const vh = vp.viewTilesH * scaleY;

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.lineWidth = 3;
    ctx.strokeRect(vx, vy, vw, vh);

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(vx, vy, vw, vh);
  }
}

export function minimapClientToTile(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  mapWidth: number,
  mapHeight: number,
): TilePos {
  const rect = canvas.getBoundingClientRect();
  const u = Math.max(0, Math.min(0.9999, (clientX - rect.left) / Math.max(1, rect.width)));
  const v = Math.max(0, Math.min(0.9999, (clientY - rect.top) / Math.max(1, rect.height)));
  return {
    x: Math.floor(u * mapWidth),
    y: Math.floor(v * mapHeight),
  };
}

/**
 * Attaches click-and-drag minimap panning to a canvas element and returns a cleanup fn.
 */
export function attachMinimapNavigation(
  canvas: HTMLCanvasElement,
  getMapDims: () => { width: number; height: number } | null,
  onNavigate: (tile: TilePos) => void,
): () => void {
  let dragging = false;

  const emitAt = (clientX: number, clientY: number) => {
    const dims = getMapDims();
    if (!dims) return;
    onNavigate(minimapClientToTile(canvas, clientX, clientY, dims.width, dims.height));
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    dragging = true;
    emitAt(e.clientX, e.clientY);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    emitAt(e.clientX, e.clientY);
  };
  const onUp = () => {
    dragging = false;
  };

  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
}
