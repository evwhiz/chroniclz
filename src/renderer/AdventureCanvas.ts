// =============================================================================
// Heroes of Might & Magic — Adventure Map PixiJS v8 WebGL Controller
// =============================================================================
// Classic 2.5D top-down 64x64 square grid with strict viewport tile culling
// (renders 144x144 effortlessly at 60fps), smooth pan & zoom (0.5x-2.0x),
// Surface <-> Underground switching, Fog of War shroud, green/red horseshoe
// movement paths with day-number badges, animated hero movement with trails,
// dynamic point lighting, and floating +Gold/+XP popups.

import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
} from 'pixi.js';
import type {
  FogState,
  GameState,
  HeroState,
  MapCoord,
  MapLayer,
  PlayerColor,
  PlayerState,
} from '../core/types';
import {
  DIAGONAL_MOVEMENT_MULTIPLIER,
  PLAYER_COLOR_HEX,
  ROAD_MOVEMENT_MULTIPLIER,
  TERRAIN_MOVEMENT_COST,
} from '../core/constants';
import { SpriteFactory, spriteFactory as defaultSpriteFactory } from './spriteFactory';
import { EffectsManager, type DynamicLightSpec } from './effects';
import {
  getGraphicsQualityProfile,
  loadGraphicsQuality,
  type GraphicsQuality,
} from './graphicsQuality';

export const ADVENTURE_TILE_SIZE = 64;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.0;

/**
 * Ensures a planned path begins with the hero's current coordinate so 1-step
 * moves (such as stepping onto an adjacent monster or dwelling) always render
 * their movement/combat indicator and day calculation accurately.
 */
export function normalizePlannedPathWithOrigin(
  heroCoord: MapCoord | null | undefined,
  plannedPath: MapCoord[],
): MapCoord[] {
  if (plannedPath.length === 0) return [];
  if (
    heroCoord &&
    (plannedPath[0].x !== heroCoord.x ||
      plannedPath[0].y !== heroCoord.y ||
      plannedPath[0].layer !== heroCoord.layer)
  ) {
    return [heroCoord, ...plannedPath];
  }
  return plannedPath;
}

export interface CameraViewport {
  /** Center X in tile coordinates. */
  x: number;
  /** Center Y in tile coordinates. */
  y: number;
  zoom: number;
  viewTilesW: number;
  viewTilesH: number;
  layer: MapLayer;
}

export interface AdventureCanvasCallbacks {
  onTileClick?: (coord: MapCoord, button: 'left' | 'right') => void;
  onTileHover?: (coord: MapCoord | null, screenX: number, screenY: number) => void;
  onTileInspect?: (coord: MapCoord, screenX: number, screenY: number) => void;
  onCameraChange?: (viewport: CameraViewport) => void;
}

export interface AdventureUpdateOptions {
  activeLayer?: MapLayer;
  viewerPlayerId?: string;
  plannedPath?: MapCoord[];
  /** Optional explicit index in plannedPath where turn 1 ends (defaults to movement calculation). */
  turn1EndIndex?: number;
  /** Optional explicit map of step index -> day number badge (2, 3, ...). */
  dayBadges?: Record<number, number>;
  /** Valid destination tiles to illuminate in pulsing cyan/gold when Dimension Door is armed. */
  dimensionDoorTiles?: MapCoord[];
  /** Toggle subtle gilded map tile grid overlay (default false, toggled with G hotkey). */
  showGrid?: boolean;
  /** 3x3 Monster Zone of Control tiles to highlight with a pulsing crimson/amber danger perimeter. */
  guardZoneTiles?: MapCoord[];
  /** When true, renders a crossed-swords combat crest on the final step of plannedPath. */
  pathTriggersCombat?: boolean;
  /** When hovering another friendly hero, renders a glowing gold/cyan Exchange ring + dual-arrow emblem. */
  exchangeTargetHeroId?: string | null;
}

interface HeroAnimationOverride {
  heroId: string;
  worldX: number;
  worldY: number;
  facing: 'left' | 'right';
  inBoat: boolean;
  layer: MapLayer;
}

export class AdventureCanvasController {
  private readonly sprites: SpriteFactory;
  private readonly callbacks: AdventureCanvasCallbacks;
  private readonly effects: EffectsManager;

  private app: Application | null = null;
  private hostEl: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;
  private mounted = false;
  private mounting = false;

  // Scene hierarchy
  private readonly worldContainer = new Container();
  private readonly terrainLayer = new Container();
  private readonly waterShimmerLayer = new Container();
  private readonly blendLayer = new Container();
  private readonly shoreLayer = new Container();
  private readonly bridgeLayer = new Container();
  private readonly roadLayer = new Container();
  private readonly decorLayer = new Container();
  private readonly gridGraphic = new Graphics();
  private readonly ridingFogLayer = new Container();
  private readonly guardZoneGraphic = new Graphics();
  private readonly dimensionDoorGraphic = new Graphics();
  private readonly shadowLayer = new Container();
  private readonly obstacleLayer = new Container();
  private readonly objectLayer = new Container();
  private readonly pathLayer = new Container();
  private readonly heroLayer = new Container();
  private readonly ambientLifeLayer = new Container();
  private readonly exchangeGraphic = new Graphics();
  private readonly fogLayer = new Container();
  private readonly overlayLayer = new Container();

  private readonly ridingFogWisps: Array<{
    sprite: Sprite;
    baseX: number;
    baseY: number;
    baseAlpha: number;
    phase: number;
  }> = [];

  private readonly ambientLifeSpecs: Array<{
    sprite: Sprite;
    baseX: number;
    baseY: number;
    driftX: number;
    driftY: number;
    phase: number;
    speed: number;
    baseAlpha: number;
    mode: 'firefly' | 'snow' | 'ember' | 'spore';
  }> = [];

  // Pooled sprites for zero-GC viewport culling
  private readonly terrainPool: Sprite[] = [];
  private readonly waterShimmerPool: Sprite[] = [];
  private readonly blendPool: Sprite[] = [];
  private readonly shorePool: Sprite[] = [];
  private readonly bridgePool: Sprite[] = [];
  private readonly roadPool: Sprite[] = [];
  private readonly decorPool: Sprite[] = [];
  private readonly obstacleShadowPool: Sprite[] = [];
  private readonly obstaclePool: Sprite[] = [];
  private readonly ambientLifePool: Sprite[] = [];
  private readonly fogPool: Sprite[] = [];
  private readonly objectSprites = new Map<
    string,
    { sprite: Sprite; shadow: Sprite; flag?: Sprite; fortGraphic?: Graphics }
  >();
  private readonly heroSprites = new Map<
    string,
    { sprite: Sprite; shadow: Sprite; aura: Graphics; flag: Sprite }
  >();

  // Cursor / hover outline
  private readonly hoverGraphic = new Graphics();

  // State snapshot
  private gameState: GameState | null = null;
  private activeLayer: MapLayer = 0;
  private viewerPlayerId: string | null = null;
  private plannedPath: MapCoord[] = [];
  private turn1EndIndexOverride?: number;
  private dayBadgesOverride?: Record<number, number>;
  private dimensionDoorTiles: MapCoord[] = [];
  private guardZoneTiles: MapCoord[] = [];
  private pathTriggersCombat = false;
  private exchangeTargetHeroId: string | null = null;
  private showGrid = false;
  private unsubscribeAssets: (() => void) | null = null;

  // Camera state (world center in pixels)
  private camX = 0;
  private camY = 0;
  private targetCamX = 0;
  private targetCamY = 0;
  private zoom = 1.0;
  private viewW = 1024;
  private viewH = 720;
  private cameraInitialized = false;

  // Pointer interaction state
  private isPointerDown = false;
  private pointerButton = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private didDrag = false;
  private hoveredTile: MapCoord | null = null;
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDistance: number | null = null;
  private lastPinchMid: { x: number; y: number } | null = null;
  private wasPinching = false;
  private longPressTimer: number | null = null;
  private longPressTriggered = false;
  private inspectMode = false;

  // Graphics quality & animation timers
  private graphicsQuality: GraphicsQuality;
  private animTime = 0;
  private lastWaterFrame = -1;
  private activeWaterShimmerCount = 0;
  private dirtyViewport = true;
  private dirtyEntities = true;
  private dirtyPath = true;
  private heroAnimOverrides = new Map<string, HeroAnimationOverride>();

  // Bound DOM listeners for clean teardown
  private readonly boundPointerDown: (e: PointerEvent) => void;
  private readonly boundPointerMove: (e: PointerEvent) => void;
  private readonly boundPointerUp: (e: PointerEvent) => void;
  private readonly boundPointerCancel: (e: PointerEvent) => void;
  private readonly boundPointerLeave: () => void;
  private readonly boundWheel: (e: WheelEvent) => void;
  private readonly boundContextMenu: (e: MouseEvent) => void;
  private readonly boundTicker: (ticker: { deltaMS: number }) => void;

  constructor(
    callbacks: AdventureCanvasCallbacks = {},
    sprites: SpriteFactory = defaultSpriteFactory,
    graphicsQuality: GraphicsQuality = loadGraphicsQuality(),
  ) {
    this.callbacks = callbacks;
    this.sprites = sprites;
    this.graphicsQuality = graphicsQuality;
    this.effects = new EffectsManager(this.sprites, graphicsQuality);

    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundPointerCancel = this.handlePointerCancel.bind(this);
    this.boundPointerLeave = this.handlePointerLeave.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();
    this.boundTicker = (ticker) => this.tick(ticker.deltaMS / 1000);
  }

  public setInspectMode(enabled: boolean): void {
    this.inspectMode = enabled;
    if (!enabled) {
      this.clearLongPress();
    }
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    this.effects.setGraphicsQuality(quality);
    if (this.app && !this.destroyed) {
      const profile = getGraphicsQualityProfile(quality);
      this.app.renderer.resolution = Math.min(window.devicePixelRatio || 1, profile.maxDpr);
      this.handleResize(true);
    }
  }

  public async mount(container: HTMLElement): Promise<void> {
    if (this.destroyed || this.mounted || this.mounting) return;
    this.mounting = true;
    this.hostEl = container;
    this.viewW = Math.max(1, container.clientWidth || 1024);
    this.viewH = Math.max(1, container.clientHeight || 720);

    const profile = getGraphicsQualityProfile(this.graphicsQuality);
    const app = new Application();
    await app.init({
      width: this.viewW,
      height: this.viewH,
      background: 0x070a12,
      antialias: profile.antialias,
      resolution: Math.min(window.devicePixelRatio || 1, profile.maxDpr),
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
    canvas.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(canvas);

    // Layer ordering
    this.obstacleLayer.sortableChildren = true;
    this.objectLayer.sortableChildren = true;
    this.heroLayer.sortableChildren = true;

    this.worldContainer.addChild(this.terrainLayer);
    this.worldContainer.addChild(this.waterShimmerLayer);
    this.worldContainer.addChild(this.blendLayer);
    this.worldContainer.addChild(this.shoreLayer);
    this.worldContainer.addChild(this.bridgeLayer);
    this.worldContainer.addChild(this.roadLayer);
    this.worldContainer.addChild(this.decorLayer);
    this.worldContainer.addChild(this.gridGraphic);
    this.worldContainer.addChild(this.ridingFogLayer);
    this.worldContainer.addChild(this.guardZoneGraphic);
    this.worldContainer.addChild(this.dimensionDoorGraphic);
    this.worldContainer.addChild(this.shadowLayer);
    this.worldContainer.addChild(this.obstacleLayer);
    this.worldContainer.addChild(this.objectLayer);
    this.worldContainer.addChild(this.pathLayer);
    this.worldContainer.addChild(this.heroLayer);
    this.worldContainer.addChild(this.ambientLifeLayer);
    this.worldContainer.addChild(this.exchangeGraphic);
    this.effects.attachTo(this.worldContainer, this.overlayLayer);
    this.worldContainer.addChild(this.fogLayer);
    this.worldContainer.addChild(this.hoverGraphic);

    app.stage.addChild(this.worldContainer);
    app.stage.addChild(this.overlayLayer);

    // Subscribe to async raster asset completion and kick off adventure preloading
    this.unsubscribeAssets = this.sprites.subscribeAssetLoad(() => {
      this.dirtyViewport = true;
      this.dirtyEntities = true;
    });
    this.sprites.preloadAdventureAssets();

    // Events
    canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerCancel);
    canvas.addEventListener('pointerleave', this.boundPointerLeave);
    canvas.addEventListener('pointerout', this.boundPointerLeave);
    canvas.addEventListener('wheel', this.boundWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.boundContextMenu);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    }

    app.ticker.add(this.boundTicker);
    this.effects.setAmbientEnvironment(
      this.activeLayer === 1 ? 'underground' : 'surface',
      this.viewW,
      this.viewH,
    );

    if (this.gameState) {
      this.ensureInitialCamera();
      this.dirtyViewport = true;
      this.dirtyEntities = true;
      this.dirtyPath = true;
      this.syncAll();
    }
  }

  private handleResize(force = false): void {
    if (!this.app || !this.hostEl || this.destroyed) return;
    const w = Math.max(1, this.hostEl.clientWidth);
    const h = Math.max(1, this.hostEl.clientHeight);
    if (!force && w === this.viewW && h === this.viewH) return;
    this.viewW = w;
    this.viewH = h;
    this.app.renderer.resize(w, h);
    this.effects.setAmbientEnvironment(
      this.activeLayer === 1 ? 'underground' : 'surface',
      this.viewW,
      this.viewH,
    );
    this.clampCamera();
    this.dirtyViewport = true;
    this.emitCameraChange();
  }

  // ---------------------------------------------------------------------------
  // Public State Update & Camera API
  // ---------------------------------------------------------------------------

  public updateState(state: GameState, options: AdventureUpdateOptions = {}): void {
    this.gameState = state;
    if (options.activeLayer !== undefined && options.activeLayer !== this.activeLayer) {
      this.setLayer(options.activeLayer);
    }
    if (options.viewerPlayerId !== undefined) {
      this.viewerPlayerId = options.viewerPlayerId;
    } else {
      const currentPlayer = state.players[state.currentPlayerIndex];
      this.viewerPlayerId = currentPlayer?.id ?? null;
    }

    if (options.plannedPath !== undefined) {
      this.plannedPath = options.plannedPath;
    } else {
      const activeHero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
      this.plannedPath = activeHero?.plannedPath ?? [];
    }
    this.turn1EndIndexOverride = options.turn1EndIndex;
    this.dayBadgesOverride = options.dayBadges;
    this.dimensionDoorTiles = options.dimensionDoorTiles ?? [];
    this.guardZoneTiles = options.guardZoneTiles ?? [];
    this.pathTriggersCombat = Boolean(options.pathTriggersCombat);
    this.exchangeTargetHeroId = options.exchangeTargetHeroId ?? null;
    if (options.showGrid !== undefined) {
      this.showGrid = options.showGrid;
    }

    this.ensureInitialCamera();
    this.dirtyViewport = true;
    this.dirtyEntities = true;
    this.dirtyPath = true;

    if (this.mounted) {
      this.syncAll();
    }
  }

  public setLayer(layer: MapLayer): void {
    const clamped: MapLayer = layer === 1 && this.gameState?.map.hasUnderground ? 1 : 0;
    if (this.activeLayer === clamped) return;
    this.activeLayer = clamped;
    this.dirtyViewport = true;
    this.dirtyEntities = true;
    this.dirtyPath = true;
    if (this.mounted) {
      this.effects.setAmbientEnvironment(
        this.activeLayer === 1 ? 'underground' : 'surface',
        this.viewW,
        this.viewH,
      );
      this.syncAll();
      this.emitCameraChange();
    }
  }

  public getLayer(): MapLayer {
    return this.activeLayer;
  }

  public centerOnTile(tileX: number, tileY: number, instant = false): void {
    const px = (tileX + 0.5) * ADVENTURE_TILE_SIZE;
    const py = (tileY + 0.5) * ADVENTURE_TILE_SIZE;
    this.targetCamX = px;
    this.targetCamY = py;
    if (instant) {
      this.camX = px;
      this.camY = py;
    }
    this.clampCamera();
    this.dirtyViewport = true;
    this.emitCameraChange();
  }

  public panBy(dxPixels: number, dyPixels: number): void {
    this.targetCamX += dxPixels / this.zoom;
    this.targetCamY += dyPixels / this.zoom;
    this.camX = this.targetCamX;
    this.camY = this.targetCamY;
    this.clampCamera();
    this.dirtyViewport = true;
    this.emitCameraChange();
  }

  public setZoom(newZoom: number, anchorScreenX?: number, anchorScreenY?: number): void {
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newZoom));
    if (Math.abs(clamped - this.zoom) < 0.001) return;

    const ax = anchorScreenX ?? this.viewW / 2;
    const ay = anchorScreenY ?? this.viewH / 2;
    const worldBeforeX = this.camX + (ax - this.viewW / 2) / this.zoom;
    const worldBeforeY = this.camY + (ay - this.viewH / 2) / this.zoom;

    this.zoom = clamped;
    this.camX = worldBeforeX - (ax - this.viewW / 2) / this.zoom;
    this.camY = worldBeforeY - (ay - this.viewH / 2) / this.zoom;
    this.targetCamX = this.camX;
    this.targetCamY = this.camY;
    this.clampCamera();
    this.dirtyViewport = true;
    this.emitCameraChange();
  }

  public getViewport(): CameraViewport {
    return {
      x: this.camX / ADVENTURE_TILE_SIZE,
      y: this.camY / ADVENTURE_TILE_SIZE,
      zoom: this.zoom,
      viewTilesW: this.viewW / (ADVENTURE_TILE_SIZE * this.zoom),
      viewTilesH: this.viewH / (ADVENTURE_TILE_SIZE * this.zoom),
      layer: this.activeLayer,
    };
  }

  public showFloatingText(coord: MapCoord, text: string, color = '#fef08a'): void {
    if (coord.layer !== this.activeLayer) return;
    const wx = (coord.x + 0.5) * ADVENTURE_TILE_SIZE;
    const wy = (coord.y + 0.2) * ADVENTURE_TILE_SIZE;
    const screen = this.worldToScreen(wx, wy);
    this.effects.spawnFloatingText(screen.x, screen.y, text, color, 17);
  }

  public playPickupEffect(
    coord: MapCoord,
    kind: 'treasure' | 'resource' | 'portal' | 'grail' | 'magic' = 'treasure',
  ): void {
    if (coord.layer !== this.activeLayer) return;
    const wx = (coord.x + 0.5) * ADVENTURE_TILE_SIZE;
    const wy = (coord.y + 0.5) * ADVENTURE_TILE_SIZE;
    if (kind === 'portal') {
      this.effects.spawnImplosion(wx, wy);
    } else if (kind === 'grail') {
      this.effects.spawnResurrectionBeam(wx, wy);
    } else if (kind === 'magic') {
      this.effects.spawnHealingSparkles(wx, wy);
    } else {
      this.effects.spawnTreasureBurst(wx, wy);
    }
  }

  public async animateHeroMove(
    heroId: string,
    path: MapCoord[],
    stepDurationMs = 115,
  ): Promise<void> {
    if (!this.gameState || path.length < 2) return;
    const hero = this.gameState.heroes[heroId];
    if (!hero) return;

    const owner = this.gameState.players.find((p) => p.id === hero.ownerId);
    const trailTint = owner ? PLAYER_COLOR_HEX[owner.color].num : 0xfacc15;

    for (let i = 0; i < path.length - 1; i++) {
      if (this.destroyed) break;
      const from = path[i];
      const to = path[i + 1];
      if (to.layer !== this.activeLayer) {
        this.setLayer(to.layer);
      }

      const startX = (from.x + 0.5) * ADVENTURE_TILE_SIZE;
      const startY = (from.y + 0.5) * ADVENTURE_TILE_SIZE;
      const endX = (to.x + 0.5) * ADVENTURE_TILE_SIZE;
      const endY = (to.y + 0.5) * ADVENTURE_TILE_SIZE;
      const facing: 'left' | 'right' =
        to.x < from.x ? 'left' : to.x > from.x ? 'right' : hero.facing;

      await new Promise<void>((resolve) => {
        const startTs = performance.now();
        let trailAccum = 0;
        const step = (now: number) => {
          if (this.destroyed) {
            resolve();
            return;
          }
          const t = Math.min(1, (now - startTs) / Math.max(30, stepDurationMs));
          const wx = startX + (endX - startX) * t;
          const wy = startY + (endY - startY) * t;

          this.heroAnimOverrides.set(heroId, {
            heroId,
            worldX: wx,
            worldY: wy,
            facing,
            inBoat: hero.inBoat,
            layer: to.layer,
          });

          trailAccum += 16;
          if (trailAccum >= 48) {
            trailAccum = 0;
            if (hero.inBoat) {
              this.effects.spawnWaterWake(wx, wy + 10);
            } else {
              this.effects.spawnMotionTrail(wx, wy + 12, trailTint, 0.14, 0.28);
            }
          }

          // Smooth camera follow while moving
          this.targetCamX = wx;
          this.targetCamY = wy;
          this.clampCamera();
          this.dirtyViewport = true;

          if (t >= 1) {
            resolve();
          } else {
            requestAnimationFrame(step);
          }
        };
        requestAnimationFrame(step);
      });
    }

    this.heroAnimOverrides.delete(heroId);
    this.dirtyEntities = true;
    this.syncEntities();
  }

  // ---------------------------------------------------------------------------
  // Internal Camera, Coordinate Transforms & Pointer Handling
  // ---------------------------------------------------------------------------

  private ensureInitialCamera(): void {
    if (this.cameraInitialized || !this.gameState) return;
    const state = this.gameState;
    const activeHero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
    if (activeHero && activeHero.alive) {
      this.activeLayer = activeHero.coord.layer;
      this.centerOnTile(activeHero.coord.x, activeHero.coord.y, true);
      this.cameraInitialized = true;
      return;
    }
    const viewer = this.getViewerPlayer();
    const firstTownId = viewer?.townIds[0];
    const town = firstTownId ? state.towns[firstTownId] : Object.values(state.towns)[0];
    if (town) {
      this.activeLayer = town.coord.layer;
      this.centerOnTile(town.coord.x, town.coord.y, true);
      this.cameraInitialized = true;
      return;
    }
    this.centerOnTile(state.map.width / 2, state.map.height / 2, true);
    this.cameraInitialized = true;
  }

  private clampCamera(): void {
    if (!this.gameState) return;
    const mapPxW = this.gameState.map.width * ADVENTURE_TILE_SIZE;
    const mapPxH = this.gameState.map.height * ADVENTURE_TILE_SIZE;
    const halfViewW = this.viewW / (2 * this.zoom);
    const halfViewH = this.viewH / (2 * this.zoom);

    const clampAxis = (val: number, mapPx: number, halfView: number): number => {
      if (mapPx <= halfView * 2) return mapPx / 2;
      const pad = ADVENTURE_TILE_SIZE * 1.5;
      return Math.max(halfView - pad, Math.min(mapPx - halfView + pad, val));
    };

    this.targetCamX = clampAxis(this.targetCamX, mapPxW, halfViewW);
    this.targetCamY = clampAxis(this.targetCamY, mapPxH, halfViewH);
    this.camX = clampAxis(this.camX, mapPxW, halfViewW);
    this.camY = clampAxis(this.camY, mapPxH, halfViewH);
  }

  private screenToTile(clientX: number, clientY: number): MapCoord | null {
    if (!this.app || !this.gameState) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = this.camX + (sx - this.viewW / 2) / this.zoom;
    const wy = this.camY + (sy - this.viewH / 2) / this.zoom;
    const tx = Math.floor(wx / ADVENTURE_TILE_SIZE);
    const ty = Math.floor(wy / ADVENTURE_TILE_SIZE);
    if (
      tx < 0 ||
      ty < 0 ||
      tx >= this.gameState.map.width ||
      ty >= this.gameState.map.height
    ) {
      return null;
    }
    return { x: tx, y: ty, layer: this.activeLayer };
  }

  private worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: (wx - this.camX) * this.zoom + this.viewW / 2,
      y: (wy - this.camY) * this.zoom + this.viewH / 2,
    };
  }

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private getPinchMetrics(): { distance: number; midX: number; midY: number } | null {
    if (this.activePointers.size < 2) return null;
    const pts = Array.from(this.activePointers.values());
    const a = pts[0];
    const b = pts[1];
    return {
      distance: Math.hypot(b.x - a.x, b.y - a.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size >= 2) {
        this.clearLongPress();
        this.wasPinching = true;
        this.didDrag = true;
        const metrics = this.getPinchMetrics();
        if (metrics) {
          this.lastPinchDistance = metrics.distance;
          this.lastPinchMid = { x: metrics.midX, y: metrics.midY };
        }
        return;
      }
    }

    this.isPointerDown = true;
    this.pointerButton = e.button;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.didDrag = false;
    this.longPressTriggered = false;
    this.wasPinching = false;

    if (e.pointerType !== 'mouse' && this.activePointers.size === 1) {
      const startX = e.clientX;
      const startY = e.clientY;
      this.clearLongPress();
      this.longPressTimer = window.setTimeout(() => {
        this.longPressTimer = null;
        if (!this.isPointerDown || this.didDrag || this.wasPinching) return;
        const tile = this.screenToTile(startX, startY);
        if (!tile) return;
        this.longPressTriggered = true;
        this.hoveredTile = tile;
        this.renderHoverOutline();
        this.callbacks.onTileInspect?.(tile, startX, startY);
        this.callbacks.onTileHover?.(tile, startX, startY);
      }, 350);
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (e.pointerType !== 'mouse' && this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size >= 2 && this.app) {
        const metrics = this.getPinchMetrics();
        if (metrics) {
          if (this.lastPinchDistance && this.lastPinchDistance > 8 && metrics.distance > 8) {
            const rect = this.app.canvas.getBoundingClientRect();
            const ratio = metrics.distance / this.lastPinchDistance;
            this.setZoom(this.zoom * ratio, metrics.midX - rect.left, metrics.midY - rect.top);
          }
          if (this.lastPinchMid) {
            this.panBy(-(metrics.midX - this.lastPinchMid.x), -(metrics.midY - this.lastPinchMid.y));
          }
          this.lastPinchDistance = metrics.distance;
          this.lastPinchMid = { x: metrics.midX, y: metrics.midY };
        }
        return;
      }
    }

    if (this.isPointerDown) {
      const totalDx = e.clientX - this.pointerDownX;
      const totalDy = e.clientY - this.pointerDownY;
      const dragThreshold = e.pointerType === 'mouse' ? 6 : 10;
      if (Math.hypot(totalDx, totalDy) > dragThreshold) {
        this.didDrag = true;
        this.clearLongPress();
      }
      if (this.didDrag) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.panBy(-dx, -dy);
      }
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      return;
    }

    // Ignore synthetic hover moves from touch events when not dragging
    if (e.pointerType !== 'mouse') return;

    // If pointer moved over a HUD panel on top of the canvas, clear map hover immediately
    if (this.app && e.target !== this.app.canvas) {
      this.handlePointerLeave();
      return;
    }

    const tile = this.screenToTile(e.clientX, e.clientY);
    const changed =
      tile?.x !== this.hoveredTile?.x ||
      tile?.y !== this.hoveredTile?.y ||
      tile?.layer !== this.hoveredTile?.layer;
    if (changed) {
      this.hoveredTile = tile;
      this.renderHoverOutline();
      this.callbacks.onTileHover?.(tile, e.clientX, e.clientY);
    } else if (tile) {
      this.callbacks.onTileHover?.(tile, e.clientX, e.clientY);
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.lastPinchDistance = null;
        this.lastPinchMid = null;
      }
      if (this.wasPinching) {
        if (this.activePointers.size === 0) {
          this.isPointerDown = false;
          this.didDrag = false;
          this.wasPinching = false;
        }
        return;
      }
    }

    this.clearLongPress();
    if (!this.isPointerDown) return;
    const wasDrag = this.didDrag;
    const wasLongPress = this.longPressTriggered;
    const button = this.pointerButton;
    this.isPointerDown = false;
    this.didDrag = false;
    this.longPressTriggered = false;

    if (wasLongPress || wasDrag) return;

    if (button === 0 || button === 2) {
      const tile = this.screenToTile(e.clientX, e.clientY);
      if (!tile) return;
      if (this.inspectMode && button === 0) {
        this.hoveredTile = tile;
        this.renderHoverOutline();
        this.callbacks.onTileInspect?.(tile, e.clientX, e.clientY);
        this.callbacks.onTileHover?.(tile, e.clientX, e.clientY);
        return;
      }
      this.callbacks.onTileClick?.(tile, button === 2 ? 'right' : 'left');
    }
  }

  private handlePointerCancel(e: PointerEvent): void {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDistance = null;
      this.lastPinchMid = null;
    }
    this.clearLongPress();
    if (this.activePointers.size === 0) {
      this.isPointerDown = false;
      this.didDrag = false;
      this.wasPinching = false;
      this.longPressTriggered = false;
    }
  }

  private handlePointerLeave(): void {
    if (this.hoveredTile !== null) {
      this.hoveredTile = null;
      this.renderHoverOutline();
      this.callbacks.onTileHover?.(null, 0, 0);
    }
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    if (!this.app) return;
    const rect = this.app.canvas.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    this.setZoom(this.zoom * factor, e.clientX - rect.left, e.clientY - rect.top);
  }

  private emitCameraChange(): void {
    this.callbacks.onCameraChange?.(this.getViewport());
  }

  // ---------------------------------------------------------------------------
  // Frame Tick & Viewport-Culled Rendering
  // ---------------------------------------------------------------------------

  private tick(dt: number): void {
    if (this.destroyed || !this.gameState) return;
    this.animTime += dt;

    // Smooth camera lerp
    const dx = this.targetCamX - this.camX;
    const dy = this.targetCamY - this.camY;
    if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) {
      const lerp = Math.min(1, dt * 11);
      this.camX += dx * lerp;
      this.camY += dy * lerp;
      this.dirtyViewport = true;
    }

    // Apply world transform
    this.worldContainer.scale.set(this.zoom);
    this.worldContainer.position.set(
      this.viewW / 2 - this.camX * this.zoom,
      this.viewH / 2 - this.camY * this.zoom,
    );

    // Animated water shimmer update IN PLACE (zero full-viewport tile rebuild!)
    const waterFps = getGraphicsQualityProfile(this.graphicsQuality).waterAnimFps;
    if (waterFps > 0 && this.activeWaterShimmerCount > 0) {
      const waterFrame = Math.floor(this.animTime * waterFps) % 6;
      if (waterFrame !== this.lastWaterFrame) {
        this.lastWaterFrame = waterFrame;
        const waterTex = this.sprites.getWaterShimmerTexture(waterFrame);
        for (let i = 0; i < this.activeWaterShimmerCount; i++) {
          this.waterShimmerPool[i].texture = waterTex;
        }
      }
    }

    if (this.dirtyViewport) {
      this.syncViewportTiles();
      this.dirtyViewport = false;
    }

    if (this.dirtyEntities || this.heroAnimOverrides.size > 0) {
      this.syncEntities();
      this.dirtyEntities = false;
    }

    if (this.dirtyPath) {
      this.syncPathOverlay();
      this.dirtyPath = false;
    }

    // Subtle idle bob on active hero, pulsing ZoC / Exchange / Dimension Door & Riding Fog wisps
    const activeHeroId = this.gameState.activeHeroId;
    for (const [id, entry] of this.heroSprites.entries()) {
      const wave = Math.sin(this.animTime * 4.0);
      const pulse = 0.76 + 0.24 * wave;
      if (id === activeHeroId) {
        entry.aura.alpha = pulse;
        const s = 1 + 0.045 * wave;
        entry.aura.scale.set(s, s);
      } else {
        entry.aura.alpha = 0.38;
        entry.aura.scale.set(1, 1);
      }
    }
    if (this.dimensionDoorTiles.length > 0) {
      this.dimensionDoorGraphic.alpha = 0.68 + 0.32 * Math.sin(this.animTime * 4.6);
    }
    if (this.guardZoneTiles.length > 0) {
      this.guardZoneGraphic.alpha = 0.72 + 0.28 * Math.sin(this.animTime * 5.0);
    }
    if (this.exchangeTargetHeroId) {
      this.exchangeGraphic.alpha = 0.78 + 0.22 * Math.sin(this.animTime * 4.8);
    }
    for (const w of this.ridingFogWisps) {
      w.sprite.x = w.baseX + Math.sin(this.animTime * 1.6 + w.phase) * 4.2;
      w.sprite.y = w.baseY + Math.cos(this.animTime * 1.3 + w.phase) * 2.8;
      w.sprite.alpha = w.baseAlpha * (0.78 + 0.22 * Math.sin(this.animTime * 2.1 + w.phase));
    }
    for (const m of this.ambientLifeSpecs) {
      const wave = Math.sin(this.animTime * m.speed + m.phase);
      const t = (this.animTime * m.speed * 0.22 + m.phase * 0.31) % 1;
      if (m.mode === 'snow') {
        m.sprite.x = m.baseX + wave * 9 + t * m.driftX;
        m.sprite.y = m.baseY + t * 28;
        m.sprite.alpha = m.baseAlpha * (0.65 + 0.35 * Math.sin(t * Math.PI));
      } else if (m.mode === 'ember') {
        m.sprite.x = m.baseX + wave * 6;
        m.sprite.y = m.baseY - t * 26;
        m.sprite.alpha = m.baseAlpha * (1 - t * 0.72);
      } else {
        m.sprite.x = m.baseX + wave * m.driftX;
        m.sprite.y = m.baseY + Math.cos(this.animTime * m.speed * 0.8 + m.phase) * m.driftY;
        m.sprite.alpha = m.baseAlpha * (0.35 + 0.65 * Math.max(0, wave));
      }
    }

    this.updateDynamicLights();
    this.effects.update(dt);
  }

  private syncAll(): void {
    if (!this.gameState) return;
    this.worldContainer.scale.set(this.zoom);
    this.worldContainer.position.set(
      this.viewW / 2 - this.camX * this.zoom,
      this.viewH / 2 - this.camY * this.zoom,
    );
    this.syncViewportTiles();
    this.syncRidingFogTrails();
    this.syncGuardZoneOverlay();
    this.syncDimensionDoorOverlay();
    this.syncEntities();
    this.syncExchangeIndicator();
    this.syncPathOverlay();
    this.renderHoverOutline();
    this.updateDynamicLights();
  }

  private getViewerPlayer(): PlayerState | null {
    if (!this.gameState) return null;
    if (this.viewerPlayerId) {
      const found = this.gameState.players.find((p) => p.id === this.viewerPlayerId);
      if (found) return found;
    }
    return this.gameState.players[this.gameState.currentPlayerIndex] ?? null;
  }

  private getPlayerColor(playerId: string | null | undefined): PlayerColor | undefined {
    if (!playerId || !this.gameState) return undefined;
    return this.gameState.players.find((p) => p.id === playerId)?.color;
  }

  private getFogAt(x: number, y: number): FogState {
    if (!this.gameState) return 2;
    const viewer = this.getViewerPlayer();
    if (!viewer) return 2;
    const vis = viewer.visibility[this.activeLayer];
    if (!vis || vis.length === 0) return 2;
    const idx = y * this.gameState.map.width + x;
    return vis[idx] ?? 0;
  }

  private borrowSprite(pool: Sprite[], layer: Container, index: number): Sprite {
    let sp = pool[index];
    if (!sp) {
      sp = new Sprite();
      pool.push(sp);
      layer.addChild(sp);
    }
    sp.visible = true;
    return sp;
  }

  private hideUnused(pool: Sprite[], usedCount: number): void {
    for (let i = usedCount; i < pool.length; i++) {
      pool[i].visible = false;
    }
  }

  private getTileBiomeKey(x: number, y: number): string {
    if (!this.gameState) return 'grass';
    const tile = this.gameState.map.layers[this.activeLayer]?.[y]?.[x];
    if (!tile) return 'grass';
    if (tile.terrain === 'dirt' && ((tile.zoneId ?? 0) % 2 === 1)) {
      return 'cursed';
    }
    return tile.terrain;
  }

  private syncViewportTiles(): void {
    if (!this.gameState) return;
    const map = this.gameState.map;
    const grid = map.layers[this.activeLayer];
    if (!grid || grid.length === 0) return;

    const halfW = this.viewW / (2 * this.zoom);
    const halfH = this.viewH / (2 * this.zoom);
    const minX = Math.max(0, Math.floor((this.camX - halfW) / ADVENTURE_TILE_SIZE) - 2);
    const maxX = Math.min(map.width - 1, Math.ceil((this.camX + halfW) / ADVENTURE_TILE_SIZE) + 2);
    const minY = Math.max(0, Math.floor((this.camY - halfH) / ADVENTURE_TILE_SIZE) - 2);
    const maxY = Math.min(map.height - 1, Math.ceil((this.camY + halfH) / ADVENTURE_TILE_SIZE) + 2);

    const waterFrame = Math.max(0, this.lastWaterFrame);
    const shadowTex = this.sprites.getGroundShadowTexture();
    const glowTex = this.sprites.getSoftGlowTexture('#ffffff');
    const maxAmbient = Math.round(28 * getGraphicsQualityProfile(this.graphicsQuality).ambientMotesScale);
    let terrainCount = 0;
    let shimmerCount = 0;
    let blendCount = 0;
    let shoreCount = 0;
    let bridgeCount = 0;
    let roadCount = 0;
    let decorCount = 0;
    let obsShadowCount = 0;
    let obstacleCount = 0;
    let ambientCount = 0;
    let fogCount = 0;
    this.ambientLifeSpecs.length = 0;

    const isWaterLike = (cx: number, cy: number): boolean => {
      if (cx < 0 || cy < 0 || cx >= map.width || cy >= map.height) return false;
      const nt = grid[cy]?.[cx];
      return Boolean(nt && (nt.terrain === 'water' || nt.bridge));
    };

    const isBridgeOverLava = (cx: number, cy: number): boolean => {
      let lavaN = 0;
      let waterN = 0;
      const dirs: Array<[number, number]> = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ];
      for (const [dx, dy] of dirs) {
        const nt = grid[cy + dy]?.[cx + dx];
        if (!nt) continue;
        if (nt.terrain === 'lava') lavaN++;
        if (nt.terrain === 'water') waterN++;
      }
      return lavaN > 0 && waterN === 0;
    };

    for (let y = minY; y <= maxY; y++) {
      const row = grid[y];
      if (!row) continue;
      for (let x = minX; x <= maxX; x++) {
        const tile = row[x];
        if (!tile) continue;

        const px = x * ADVENTURE_TILE_SIZE;
        const py = y * ADVENTURE_TILE_SIZE;
        const fog = this.getFogAt(x, y);

        // Fog of War shroud skips underlying terrain work when fully unexplored
        if (fog === 0) {
          let edgeMask = 0;
          if (y > 0 && this.getFogAt(x, y - 1) > 0) edgeMask |= 1;
          if (x < map.width - 1 && this.getFogAt(x + 1, y) > 0) edgeMask |= 2;
          if (y < map.height - 1 && this.getFogAt(x, y + 1) > 0) edgeMask |= 4;
          if (x > 0 && this.getFogAt(x - 1, y) > 0) edgeMask |= 8;

          const fsp = this.borrowSprite(this.fogPool, this.fogLayer, fogCount++);
          fsp.texture = this.sprites.getFogTileTexture('shroud', edgeMask);
          fsp.position.set(px, py);
          fsp.width = ADVENTURE_TILE_SIZE;
          fsp.height = ADVENTURE_TILE_SIZE;
          continue;
        }

        const bridgeLava = tile.bridge ? isBridgeOverLava(x, y) : false;
        const effectiveWater = tile.terrain === 'water' || Boolean(tile.bridge && !bridgeLava);

        // Seamless continuous 8x8 world-space painted terrain (ZERO checkerboard seams!)
        const biomeKey = tile.bridge
          ? bridgeLava
            ? 'lava'
            : 'water'
          : this.getTileBiomeKey(x, y);
        const tsp = this.borrowSprite(this.terrainPool, this.terrainLayer, terrainCount++);
        tsp.texture = this.sprites.getWorldSpaceTerrainTexture(biomeKey, x, y);
        tsp.position.set(px, py);
        tsp.width = ADVENTURE_TILE_SIZE;
        tsp.height = ADVENTURE_TILE_SIZE;

        // Animated living shimmer & organic rounded shoreline transitions for water & bridged rivers
        if (effectiveWater) {
          const wsp = this.borrowSprite(
            this.waterShimmerPool,
            this.waterShimmerLayer,
            shimmerCount++,
          );
          wsp.texture = this.sprites.getWaterShimmerTexture(waterFrame);
          wsp.position.set(px, py);
          wsp.width = ADVENTURE_TILE_SIZE;
          wsp.height = ADVENTURE_TILE_SIZE;

          let landMask = 0;
          const isLand = (cx: number, cy: number) =>
            cx >= 0 && cy >= 0 && cx < map.width && cy < map.height && !isWaterLike(cx, cy);
          if (isLand(x, y - 1)) landMask |= 1;
          if (isLand(x + 1, y)) landMask |= 2;
          if (isLand(x, y + 1)) landMask |= 4;
          if (isLand(x - 1, y)) landMask |= 8;
          if (isLand(x + 1, y - 1)) landMask |= 16;
          if (isLand(x + 1, y + 1)) landMask |= 32;
          if (isLand(x - 1, y + 1)) landMask |= 64;
          if (isLand(x - 1, y - 1)) landMask |= 128;
          if (landMask !== 0) {
            const ssp = this.borrowSprite(this.shorePool, this.shoreLayer, shoreCount++);
            ssp.texture = this.sprites.getShorelineTexture(landMask);
            ssp.position.set(px, py);
            ssp.width = ADVENTURE_TILE_SIZE;
            ssp.height = ADVENTURE_TILE_SIZE;
          }
        } else if (!tile.bridge) {
          // Feathered painterly biome edge & diagonal corner blending (eliminates square seams!)
          const neighbors: Array<{
            nx: number;
            ny: number;
            side: 'n' | 'e' | 's' | 'w' | 'ne' | 'se' | 'sw' | 'nw';
          }> = [
            { nx: x, ny: y - 1, side: 'n' },
            { nx: x + 1, ny: y, side: 'e' },
            { nx: x, ny: y + 1, side: 's' },
            { nx: x - 1, ny: y, side: 'w' },
            { nx: x + 1, ny: y - 1, side: 'ne' },
            { nx: x + 1, ny: y + 1, side: 'se' },
            { nx: x - 1, ny: y + 1, side: 'sw' },
            { nx: x - 1, ny: y - 1, side: 'nw' },
          ];
          for (const nb of neighbors) {
            if (nb.nx < 0 || nb.ny < 0 || nb.nx >= map.width || nb.ny >= map.height) continue;
            const nbTile = grid[nb.ny]?.[nb.nx];
            if (!nbTile || nbTile.terrain === 'water' || nbTile.bridge) continue;
            const nbKey = this.getTileBiomeKey(nb.nx, nb.ny);
            if (nbKey !== biomeKey && nbKey > biomeKey) {
              const bsp = this.borrowSprite(this.blendPool, this.blendLayer, blendCount++);
              bsp.texture = this.sprites.getBiomeEdgeTexture(nbKey, nb.side);
              bsp.position.set(px, py);
              bsp.width = ADVENTURE_TILE_SIZE;
              bsp.height = ADVENTURE_TILE_SIZE;
            }
          }
        }

        // Illustrated walkable river / magma bridge
        if (tile.bridge) {
          const brKey = this.sprites.getBridgeAssetKey(tile.bridge);
          const resolvedBr = this.sprites.getIllustratedObjectTexture(brKey, () =>
            this.sprites.getOrganicRoadTexture(tile.road === 'none' ? 'cobblestone' : tile.road, 15),
          );
          const brSp = this.borrowSprite(this.bridgePool, this.bridgeLayer, bridgeCount++);
          brSp.texture = resolvedBr.texture;
          brSp.anchor.set(0.5);
          brSp.position.set(px + ADVENTURE_TILE_SIZE / 2, py + ADVENTURE_TILE_SIZE / 2);
          brSp.width = 80;
          brSp.height = 80;
          brSp.alpha = fog === 1 ? 0.8 : 1;
        } else if (tile.road !== 'none') {
          // Organic feathered painted dirt & cobblestone roads
          let mask = 0;
          if (y > 0 && (grid[y - 1]?.[x]?.road !== 'none' || grid[y - 1]?.[x]?.bridge)) mask |= 1;
          if (x < map.width - 1 && (row[x + 1]?.road !== 'none' || row[x + 1]?.bridge)) mask |= 2;
          if (y < map.height - 1 && (grid[y + 1]?.[x]?.road !== 'none' || grid[y + 1]?.[x]?.bridge)) mask |= 4;
          if (x > 0 && (row[x - 1]?.road !== 'none' || row[x - 1]?.bridge)) mask |= 8;

          const rsp = this.borrowSprite(this.roadPool, this.roadLayer, roadCount++);
          rsp.texture = this.sprites.getOrganicRoadTexture(tile.road, mask);
          rsp.position.set(px, py);
          rsp.width = ADVENTURE_TILE_SIZE;
          rsp.height = ADVENTURE_TILE_SIZE;
        }

        // Passable non-blocking biome micro-flora, snowdrifts, crystals, flagstones & wayside markers
        if (
          tile.decorKind &&
          !tile.objectId &&
          !tile.obstacleKind &&
          tile.road === 'none' &&
          !tile.bridge
        ) {
          const decHash = ((x * 2654435761) ^ (y * 1597334677)) >>> 0;
          const decKey = this.sprites.getDecorAssetKey(tile.decorKind);
          const resolvedDec = this.sprites.getIllustratedObjectTexture(decKey, () =>
            this.sprites.getGroundShadowTexture(),
          );
          if (resolvedDec.isIllustrated) {
            const dSp = this.borrowSprite(this.decorPool, this.decorLayer, decorCount++);
            dSp.texture = resolvedDec.texture;
            const isFlatGround =
              tile.decorKind === 'ancient_stones' || tile.decorKind === 'snow_drift';
            dSp.anchor.set(0.5, isFlatGround ? 0.64 : 0.78);
            const dSz = (isFlatGround ? 48 : 42) + ((decHash & 0x0f) / 15) * 14;
            const dJx = (((decHash >>> 4) & 0x0f) / 15 - 0.5) * 14;
            const dJy = (((decHash >>> 8) & 0x0f) / 15 - 0.5) * 10;
            dSp.position.set(
              px + ADVENTURE_TILE_SIZE / 2 + dJx,
              py + ADVENTURE_TILE_SIZE * (isFlatGround ? 0.64 : 0.76) + dJy,
            );
            dSp.width = dSz;
            dSp.height = dSz;
            if (((decHash >>> 12) & 1) === 1) {
              dSp.scale.x = -Math.abs(dSp.scale.x);
            }
            dSp.alpha = fog === 1 ? 0.68 : 0.96;
          }
        }

        // Oversized 2.5D illustrated obstacles (trees, mountains, waterfalls, ponds, ice arches, ruins, fungi)
        if (tile.obstacleKind) {
          const obsKey = this.sprites.getObstacleAssetKey(
            tile.obstacleKind,
            tile.terrain,
            x * 17 + y * 29,
          );
          const fallbackTex = () =>
            this.sprites.getObstacleTexture(
              tile.obstacleKind!,
              (x * 17 + y * 29) % 3,
              tile.terrain,
            );
          const resolved = obsKey
            ? this.sprites.getIllustratedObjectTexture(obsKey, fallbackTex)
            : { texture: fallbackTex(), isIllustrated: false };

          const isMountain =
            tile.obstacleKind === 'mountain' || tile.obstacleKind === 'cavern_wall';
          const isForest = tile.obstacleKind === 'forest';
          const isGroundPond = tile.obstacleKind === 'scenic_pond';
          const isTallLandmark =
            tile.obstacleKind === 'waterfall_cliff' ||
            tile.obstacleKind === 'ice_arch' ||
            tile.obstacleKind === 'snow_ruins' ||
            tile.obstacleKind === 'desert_mesa';
          const isFocalProp =
            isGroundPond ||
            isTallLandmark ||
            tile.obstacleKind === 'ruins' ||
            tile.obstacleKind === 'standing_stones' ||
            tile.obstacleKind === 'boulder' ||
            tile.obstacleKind === 'cavern_fungi' ||
            tile.obstacleKind === 'stalagmite' ||
            tile.obstacleKind === 'bone_cairn' ||
            tile.obstacleKind === 'fallen_log' ||
            tile.obstacleKind === 'ancient_statue' ||
            tile.obstacleKind === 'ruined_wall';
          const obsHash = ((x * 73856093) ^ (y * 19349663) ^ 0x5f3759df) >>> 0;
          const rand01 = (shift: number) => ((obsHash >>> shift) & 0xff) / 255;

          // Interior mountain peaks rise taller & interior forest canopies overlap lushly
          let clusterBoost = 1;
          if (isMountain || isForest) {
            let nSame = 0;
            if (grid[y - 1]?.[x]?.obstacleKind === tile.obstacleKind) nSame++;
            if (grid[y + 1]?.[x]?.obstacleKind === tile.obstacleKind) nSame++;
            if (row[x - 1]?.obstacleKind === tile.obstacleKind) nSame++;
            if (row[x + 1]?.obstacleKind === tile.obstacleKind) nSame++;
            if (nSame >= 3) clusterBoost = isMountain ? 1.13 : 1.14;
            else if (nSame === 2) clusterBoost = isMountain ? 1.05 : 1.07;
          }

          const baseSz = isMountain
            ? 110
            : isForest
              ? 100
              : tile.obstacleKind === 'waterfall_cliff'
                ? 122
                : isTallLandmark
                  ? 108
                  : isGroundPond
                    ? 94
                    : isFocalProp
                      ? tile.obstacleKind === 'ruins' || tile.obstacleKind === 'ruined_wall'
                        ? 100
                        : tile.obstacleKind === 'boulder'
                          ? 80
                          : tile.obstacleKind === 'fallen_log'
                            ? 92
                            : 94
                      : 92;
          const scaleVar = isMountain
            ? 0.90 + rand01(0) * 0.24
            : isForest
              ? 0.88 + rand01(0) * 0.26
              : 0.92 + rand01(0) * 0.16;
          const sz = Math.round(baseSz * scaleVar * clusterBoost);
          const jitterX = (rand01(8) - 0.5) * (isFocalProp ? 6 : 10);
          const jitterY = (rand01(16) - 0.5) * (isFocalProp ? 5 : 8);
          const flipX = !isGroundPond && ((obsHash >>> 24) & 1) === 1;
          const tintPalette = [0xffffff, 0xf7f3ea, 0xeef3f7, 0xf2ede2];
          const obsTint = tintPalette[(obsHash >>> 25) & 3];

          if (!isGroundPond) {
            const sh = this.borrowSprite(
              this.obstacleShadowPool,
              this.shadowLayer,
              obsShadowCount++,
            );
            sh.texture = shadowTex;
            sh.anchor.set(0.5);
            sh.position.set(
              px + ADVENTURE_TILE_SIZE / 2 + jitterX,
              py + ADVENTURE_TILE_SIZE * 0.84 + jitterY,
            );
            sh.width = sz * 0.72;
            sh.height = sz * 0.28;
            sh.alpha = fog === 1 ? 0.35 : 0.58;
          }

          const osp = this.borrowSprite(this.obstaclePool, this.obstacleLayer, obstacleCount++);
          osp.texture = resolved.texture;
          osp.anchor.set(0.5, isGroundPond ? 0.68 : 0.88);
          osp.position.set(
            px + ADVENTURE_TILE_SIZE / 2 + jitterX,
            py + ADVENTURE_TILE_SIZE * (isGroundPond ? 0.68 : 0.94) + jitterY,
          );
          osp.width = sz;
          osp.height = sz;
          if (flipX) {
            osp.scale.x = -Math.abs(osp.scale.x);
          }
          osp.tint = obsTint;
          osp.zIndex =
            y * 100 +
            Math.round(jitterY) +
            (isGroundPond ? 8 : isMountain || isTallLandmark ? 25 : isForest ? 22 : 20);
          osp.alpha = fog === 1 ? 0.75 : 1;
        }

        // Crisp world-space biome ambient life specks (fireflies, snow flurries, waterfall mist, lava embers, cavern spores)
        if (maxAmbient > 0 && ambientCount < maxAmbient && fog === 2) {
          const aHash = ((x * 48611) ^ (y * 97813) ^ 0x9e3779b9) >>> 0;
          const isWaterOrIceFeat =
            tile.obstacleKind === 'waterfall_cliff' || tile.obstacleKind === 'ice_arch';
          if (isWaterOrIceFeat || (aHash & 0x1f) === 0) {
            let mode: 'firefly' | 'snow' | 'ember' | 'spore' | null = null;
            let tint = 0xfef08a;
            if (isWaterOrIceFeat) {
              mode = 'snow';
              tint = tile.obstacleKind === 'waterfall_cliff' ? 0xbae6fd : 0x7dd3fc;
            } else if (
              this.activeLayer === 1 &&
              (tile.obstacleKind === 'cavern_fungi' ||
                tile.decorKind === 'crystal_outcrop' ||
                tile.terrain === 'lava' ||
                (aHash & 0x20) !== 0)
            ) {
              mode = tile.terrain === 'lava' ? 'ember' : 'spore';
              tint = tile.terrain === 'lava' ? 0xfb923c : 0x5eead4;
            } else if (tile.terrain === 'snow' || tile.decorKind === 'crystal_outcrop') {
              mode = 'snow';
              tint = tile.decorKind === 'crystal_outcrop' ? 0x7dd3fc : 0xe0f2fe;
            } else if (tile.terrain === 'lava') {
              mode = 'ember';
              tint = 0xf97316;
            } else if (
              tile.obstacleKind === 'forest' ||
              tile.obstacleKind === 'scenic_pond' ||
              tile.terrain === 'swamp' ||
              tile.terrain === 'grass'
            ) {
              mode = 'firefly';
              tint = tile.terrain === 'swamp' ? 0xa3e635 : 0xfde68a;
            }

            if (mode) {
              const mSp = this.borrowSprite(
                this.ambientLifePool,
                this.ambientLifeLayer,
                ambientCount++,
              );
              mSp.texture = glowTex;
              mSp.anchor.set(0.5);
              mSp.blendMode = 'add';
              mSp.tint = tint;
              const mSz = mode === 'snow' ? 3.2 : 3.8 + (aHash & 3) * 0.6;
              mSp.width = mSz * 2.2;
              mSp.height = mSz * 2.2;
              const bx = px + ADVENTURE_TILE_SIZE * (0.2 + ((aHash >>> 6) & 0xf) / 25);
              const by = py + ADVENTURE_TILE_SIZE * (0.15 + ((aHash >>> 10) & 0xf) / 25);
              mSp.position.set(bx, by);
              const baseAlpha = mode === 'snow' ? 0.58 : 0.68;
              mSp.alpha = baseAlpha;
              this.ambientLifeSpecs.push({
                sprite: mSp,
                baseX: bx,
                baseY: by,
                driftX: mode === 'snow' ? 12 : 6 + (aHash & 5),
                driftY: mode === 'firefly' ? 5 : 4,
                phase: ((aHash >>> 14) & 0xff) * 0.025,
                speed: mode === 'snow' ? 1.0 : 1.3 + ((aHash >>> 22) & 7) * 0.14,
                baseAlpha,
                mode,
              });
            }
          }
        }

        // Explored (dimmed) fog overlay
        if (fog === 1) {
          const fsp = this.borrowSprite(this.fogPool, this.fogLayer, fogCount++);
          fsp.texture = this.sprites.getFogTileTexture('explored', 0);
          fsp.position.set(px, py);
          fsp.width = ADVENTURE_TILE_SIZE;
          fsp.height = ADVENTURE_TILE_SIZE;
        }
      }
    }

    this.hideUnused(this.terrainPool, terrainCount);
    this.hideUnused(this.waterShimmerPool, shimmerCount);
    this.activeWaterShimmerCount = shimmerCount;
    this.hideUnused(this.blendPool, blendCount);
    this.hideUnused(this.shorePool, shoreCount);
    this.hideUnused(this.bridgePool, bridgeCount);
    this.hideUnused(this.roadPool, roadCount);
    this.hideUnused(this.decorPool, decorCount);
    this.hideUnused(this.obstacleShadowPool, obsShadowCount);
    this.hideUnused(this.obstaclePool, obstacleCount);
    this.hideUnused(this.ambientLifePool, ambientCount);
    this.hideUnused(this.fogPool, fogCount);

    // Toggleable subtle gilded map grid (off by default; toggled via G hotkey)
    this.gridGraphic.clear();
    if (this.showGrid) {
      const g = this.gridGraphic;
      const x0 = minX * ADVENTURE_TILE_SIZE;
      const x1 = (maxX + 1) * ADVENTURE_TILE_SIZE;
      const y0 = minY * ADVENTURE_TILE_SIZE;
      const y1 = (maxY + 1) * ADVENTURE_TILE_SIZE;
      for (let x = minX; x <= maxX + 1; x++) {
        g.moveTo(x * ADVENTURE_TILE_SIZE, y0).lineTo(x * ADVENTURE_TILE_SIZE, y1);
      }
      for (let y = minY; y <= maxY + 1; y++) {
        g.moveTo(x0, y * ADVENTURE_TILE_SIZE).lineTo(x1, y * ADVENTURE_TILE_SIZE);
      }
      g.stroke({ width: 1.1, color: 0xd4af37, alpha: 0.28 });
    }
  }

  private getTownProgressionTier(town: GameState['towns'][string]): 0 | 1 | 2 | 3 {
    const b = new Set(town.buildings);
    if (b.has('capitol') || b.has('castle') || town.hasGrail) return 3;
    if (b.has('city_hall') || b.has('citadel')) return 2;
    if (b.has('town_hall') || b.has('fort')) return 1;
    return 0;
  }

  private drawTownFortificationOverlay(
    g: Graphics,
    town: GameState['towns'][string],
    tier: 0 | 1 | 2 | 3,
    wx: number,
    wy: number,
    w: number,
    h: number,
  ): void {
    g.clear();
    const isNecro = town.faction === 'necropolis';
    const wallFill = isNecro
      ? 0x262133
      : town.faction === 'inferno'
        ? 0x291c1e
        : town.faction === 'tower'
          ? 0xe2e8f0
          : town.faction === 'rampart'
            ? 0xcbd5c0
            : 0xd6cfc0;
    const wallDark = isNecro
      ? 0x161221
      : town.faction === 'inferno'
        ? 0x1a1012
        : town.faction === 'tower'
          ? 0x94a3b8
          : town.faction === 'rampart'
            ? 0x6b7f5e
            : 0x8f8574;
    const ink = 0x0c0912;
    const accent = isNecro
      ? 0x34d399
      : town.faction === 'inferno'
        ? 0xfb923c
        : town.faction === 'tower'
          ? 0x38bdf8
          : 0xfacc15;
    const spire = isNecro
      ? 0x581c87
      : town.faction === 'inferno'
        ? 0x991b1b
        : town.faction === 'tower'
          ? 0x0284c7
          : town.faction === 'rampart'
            ? 0x15803d
            : 0x1d4ed8;

    // Tier 0: Village Hall — subtle warm/spectral hearth glow only
    if (tier === 0) {
      g.ellipse(wx, wy - h * 0.12, w * 0.36, 12).fill({ color: accent, alpha: 0.14 });
      return;
    }

    const wallHalfW = tier === 3 ? 66 : tier === 2 ? 56 : 46;
    const wallY = wy - 10;
    const wallH = tier === 3 ? 20 : tier === 2 ? 16 : 13;

    // Tier 1+: Hand-inked outer curtain wall + 2 front corner watchtowers
    g.roundRect(wx - wallHalfW, wallY - wallH, wallHalfW * 2, wallH, 3)
      .fill({ color: wallFill })
      .stroke({ width: 1.8, color: ink });

    // Gatehouse arch in center of front wall
    g.roundRect(wx - 11, wallY - wallH + 2, 22, wallH - 2, 6)
      .fill({ color: 0x0e0b16 })
      .stroke({ width: 1.5, color: accent });

    // Front corner watchtowers
    for (const dir of [-1, 1]) {
      const tx = wx + dir * wallHalfW;
      const th = tier === 3 ? 34 : tier === 2 ? 28 : 22;
      g.rect(tx - 8, wallY - th, 16, th)
        .fill({ color: wallDark })
        .stroke({ width: 1.8, color: ink });
      g.poly([tx - 10, wallY - th, tx, wallY - th - 12, tx + 10, wallY - th])
        .fill({ color: spire })
        .stroke({ width: 1.6, color: ink });
      g.circle(tx, wallY - th + 8, 2.3).fill({ color: accent });
    }

    // Tier 2+: Inner battlements, taller flanking keep towers & glowing braziers
    if (tier >= 2) {
      for (let bx = -wallHalfW + 12; bx <= wallHalfW - 16; bx += 14) {
        if (Math.abs(bx) < 12) continue;
        g.rect(wx + bx, wallY - wallH - 5, 7, 5)
          .fill({ color: wallFill })
          .stroke({ width: 1.2, color: ink });
      }
      for (const dir of [-1, 1]) {
        const kx = wx + dir * (wallHalfW * 0.56);
        const kh = tier === 3 ? 48 : 38;
        g.rect(kx - 7, wallY - kh, 14, kh - wallH + 4)
          .fill({ color: wallFill })
          .stroke({ width: 1.6, color: ink });
        g.poly([kx - 9, wallY - kh, kx, wallY - kh - 14, kx + 9, wallY - kh])
          .fill({ color: spire })
          .stroke({ width: 1.5, color: ink });
        // Glowing flank brazier
        g.circle(wx + dir * 18, wallY - wallH - 2, 3.6).fill({ color: accent, alpha: 0.92 });
      }
    }

    // Tier 3: Monumental Capitol / Castle gilded spires + radiant aura (+ Grail beacon!)
    if (tier >= 3) {
      g.ellipse(wx, wy - h * 0.35, wallHalfW * 1.15, 28).fill({
        color: accent,
        alpha: town.hasGrail ? 0.24 : 0.14,
      });
      // Grand rear gilded/spectral cathedral spire tips
      for (const dir of [-1, 1]) {
        const sx = wx + dir * 24;
        g.poly([sx - 6, wy - h * 0.62, sx, wy - h * 0.86, sx + 6, wy - h * 0.62])
          .fill({ color: accent })
          .stroke({ width: 1.4, color: ink });
      }
      if (town.hasGrail) {
        // Shimmering Grail beacon rising above the citadel
        g.poly([wx - 6, wy - h * 0.72, wx, wy - h * 1.04, wx + 6, wy - h * 0.72])
          .fill({ color: 0xffffff, alpha: 0.88 })
          .stroke({ width: 1.8, color: accent });
        g.circle(wx, wy - h * 0.92, 10).fill({ color: accent, alpha: 0.5 });
      }
    }
  }

  private getObjectVisualSize(
    type: string,
    isIllustrated: boolean,
    town?: GameState['towns'][string],
  ): { w: number; h: number } {
    // 1. Towns dominate the landscape cleanly, scaling progressively by fortification tier
    if (type === 'town') {
      const tier = town ? this.getTownProgressionTier(town) : 1;
      const dim = tier >= 3 ? 196 : tier === 2 ? 172 : tier === 1 ? 148 : 126;
      return isIllustrated ? { w: dim, h: dim } : { w: dim, h: Math.round(dim * 0.8) };
    }
    // 2. Major landmarks & Creature Banks (Dwarven Treasury, Dragon Utopia, Shipyard)
    if (type === 'dragon_utopia' || type === 'creature_bank') {
      return { w: 122, h: 122 };
    }
    if (type === 'shipyard') {
      return { w: 118, h: 118 };
    }
    // 3. Mines, Dwellings, Utilities & Portals
    if (
      type === 'mine' ||
      type === 'dwelling' ||
      type === 'windmill' ||
      type === 'water_wheel' ||
      type === 'garrison' ||
      type === 'arena' ||
      type === 'tavern' ||
      type === 'trading_post' ||
      type === 'stables' ||
      type === 'temple' ||
      type === 'lighthouse' ||
      type === 'subterranean_gate' ||
      type === 'monolith_two_way' ||
      type === 'monolith_one_way_in' ||
      type === 'monolith_one_way_out' ||
      type === 'whirlpool'
    ) {
      return { w: 106, h: 106 };
    }
    // 4. Shrines, Stat Boosters & Small Visitables
    if (
      type === 'shrine_1' ||
      type === 'shrine_2' ||
      type === 'shrine_3' ||
      type === 'learning_stone' ||
      type === 'magic_well' ||
      type === 'fountain_of_youth' ||
      type === 'keymaster_tent' ||
      type === 'border_guard' ||
      type === 'witch_hut' ||
      type === 'obelisk' ||
      type === 'observation_tower' ||
      type === 'garden_of_revelation' ||
      type === 'star_axis' ||
      type === 'marletto_tower' ||
      type === 'mercenary_camp'
    ) {
      return { w: 90, h: 90 };
    }
    // 5. Neutral Creature Stacks
    if (type === 'neutral_stack') return { w: 84, h: 84 };
    // 6. Collectible Pickups (compact, grounded, clearly readable)
    if (
      type === 'artifact' ||
      type === 'resource_pile' ||
      type === 'treasure_chest' ||
      type === 'sea_chest' ||
      type === 'campfire'
    ) {
      return { w: 72, h: 72 };
    }
    if (type === 'flotsam' || type === 'buoy' || type === 'signpost') {
      return { w: 68, h: 68 };
    }
    return { w: 86, h: 86 };
  }

  private syncEntities(): void {
    if (!this.gameState) return;
    const state = this.gameState;
    const shadowTex = this.sprites.getGroundShadowTexture();
    const flagFrame = Math.floor(this.animTime * 4) % 4;

    // 1. Oversized 2.5D Transparent Adventure Map Objects & Neutral Monster Stacks
    const activeObjectIds = new Set<string>();
    for (const obj of Object.values(state.map.objects)) {
      if (obj.consumed || obj.coord.layer !== this.activeLayer) continue;
      const fog = this.getFogAt(obj.coord.x, obj.coord.y);
      if (fog === 0) continue;

      activeObjectIds.add(obj.id);
      const town = obj.type === 'town' && obj.data.townId ? state.towns[obj.data.townId] : undefined;
      const ownerColor = this.getPlayerColor(town?.ownerId ?? obj.ownerId);

      let tex: ReturnType<SpriteFactory['getMapObjectTexture']>;
      let isIllustrated = false;

      if (obj.type === 'neutral_stack' && obj.data.creatureId) {
        const res = this.sprites.getIllustratedCreatureSpriteTexture(obj.data.creatureId, 'right');
        tex = res.texture;
        isIllustrated = res.isIllustrated;
      } else {
        const tileTerrain = state.map.layers[this.activeLayer]?.[obj.coord.y]?.[obj.coord.x]?.terrain;
        const assetKey = this.sprites.getMapObjectAssetKey(
          obj.type,
          obj.data,
          town?.faction ?? 'castle',
          tileTerrain,
        );
        const res = this.sprites.getIllustratedObjectTexture(assetKey, () =>
          this.sprites.getMapObjectTexture(obj.type, {
            data: obj.data,
            faction: town?.faction ?? 'castle',
            ownerColor,
          }),
        );
        tex = res.texture;
        isIllustrated = res.isIllustrated;
      }

      let entry = this.objectSprites.get(obj.id);
      if (!entry) {
        const shadow = new Sprite(shadowTex);
        shadow.anchor.set(0.5);
        this.shadowLayer.addChild(shadow);

        const sprite = new Sprite(tex);
        sprite.anchor.set(0.5, 0.90);
        this.objectLayer.addChild(sprite);
        entry = { sprite, shadow };
        this.objectSprites.set(obj.id, entry);
      } else if (entry.sprite.texture !== tex) {
        entry.sprite.texture = tex;
      }

      const { w, h } = this.getObjectVisualSize(obj.type, isIllustrated, town);
      const wx = (obj.coord.x + 0.5) * ADVENTURE_TILE_SIZE;
      const wy = (obj.coord.y + 0.92) * ADVENTURE_TILE_SIZE;

      const isPickup =
        obj.type === 'artifact' ||
        obj.type === 'resource_pile' ||
        obj.type === 'treasure_chest' ||
        obj.type === 'sea_chest' ||
        obj.type === 'campfire' ||
        obj.type === 'flotsam';
      const isMajorLandmark =
        obj.type === 'town' || obj.type === 'dragon_utopia' || obj.type === 'creature_bank';

      entry.sprite.width = w;
      entry.sprite.height = h;
      entry.sprite.position.set(wx, wy);
      entry.sprite.zIndex =
        obj.coord.y * 100 + (obj.type === 'town' ? 60 : isMajorLandmark ? 50 : isPickup ? 28 : 40);
      entry.sprite.alpha = fog === 1 ? 0.72 : 1;

      // Grounded elliptical contact shadow scaled proportionally to object footprint
      const shadowWidthFactor = obj.type === 'town' ? 0.78 : isMajorLandmark ? 0.74 : isPickup ? 0.58 : 0.66;
      const shadowHeightFactor = obj.type === 'town' ? 0.25 : isMajorLandmark ? 0.24 : isPickup ? 0.2 : 0.22;
      entry.shadow.position.set(wx + (isMajorLandmark ? 4 : 2), wy - (isPickup ? 4 : 7));
      entry.shadow.width = w * shadowWidthFactor;
      entry.shadow.height = h * shadowHeightFactor;
      entry.shadow.alpha = fog === 1 ? 0.34 : isMajorLandmark ? 0.68 : isPickup ? 0.52 : 0.6;

      // Progressive Town Fortifications (Village -> Town/Fort -> City/Citadel -> Capitol/Castle + Grail)
      if (obj.type === 'town' && town) {
        const tier = this.getTownProgressionTier(town);
        if (!entry.fortGraphic) {
          entry.fortGraphic = new Graphics();
          this.objectLayer.addChild(entry.fortGraphic);
        }
        entry.fortGraphic.visible = true;
        entry.fortGraphic.zIndex = entry.sprite.zIndex + 1;
        entry.fortGraphic.alpha = entry.sprite.alpha;
        this.drawTownFortificationOverlay(entry.fortGraphic, town, tier, wx, wy, w, h);
      } else if (entry.fortGraphic) {
        entry.fortGraphic.visible = false;
      }

      // Waving player pennant flag on owned illustrated landmarks (towns, mines, dwellings, shipyards)
      const showFlag = Boolean(ownerColor && isIllustrated);
      if (showFlag && ownerColor) {
        const flagTex = this.sprites.getFlagTexture(ownerColor, flagFrame);
        if (!entry.flag) {
          entry.flag = new Sprite(flagTex);
          entry.flag.anchor.set(0.15, 0.95);
          this.objectLayer.addChild(entry.flag);
        } else {
          entry.flag.texture = flagTex;
        }
        const townTier = town ? this.getTownProgressionTier(town) : 1;
        entry.flag.visible = true;
        entry.flag.width = obj.type === 'town' ? 28 + townTier * 4 : 24;
        entry.flag.height = obj.type === 'town' ? 32 + townTier * 5 : 28;
        entry.flag.position.set(
          wx + w * 0.24,
          wy - (obj.type === 'town' ? h * 0.62 : h * 0.54),
        );
        entry.flag.zIndex = entry.sprite.zIndex + 2;
        entry.flag.alpha = entry.sprite.alpha;
      } else if (entry.flag) {
        entry.flag.visible = false;
      }
    }

    for (const [id, entry] of this.objectSprites.entries()) {
      if (!activeObjectIds.has(id)) {
        entry.sprite.destroy();
        entry.shadow.destroy();
        entry.flag?.destroy();
        entry.fortGraphic?.destroy();
        this.objectSprites.delete(id);
      }
    }

    // 2. Oversized 2.5D Mounted Heroes & Galleons
    const activeHeroIds = new Set<string>();
    for (const hero of Object.values(state.heroes)) {
      if (!hero.alive || hero.garrisonedTownId) continue;

      const override = this.heroAnimOverrides.get(hero.id);
      const layer = override ? override.layer : hero.coord.layer;
      if (layer !== this.activeLayer) continue;

      const tileX = override
        ? Math.floor(override.worldX / ADVENTURE_TILE_SIZE)
        : hero.coord.x;
      const tileY = override
        ? Math.floor(override.worldY / ADVENTURE_TILE_SIZE)
        : hero.coord.y;

      const isFriendly = hero.ownerId === this.viewerPlayerId;
      const fog = this.getFogAt(tileX, tileY);
      if (!isFriendly && fog < 2) continue;

      activeHeroIds.add(hero.id);
      const color = this.getPlayerColor(hero.ownerId) ?? 'blue';
      const facing = override ? override.facing : hero.facing;
      const inBoat = override ? override.inBoat : hero.inBoat;
      const frame = override ? Math.floor(this.animTime * 10) % 4 : 0;

      const heroAssetKey = this.sprites.getHeroAssetKey(hero.faction, inBoat, hero.heroClass);
      const resolvedHero = this.sprites.getIllustratedObjectTexture(heroAssetKey, () =>
        this.sprites.getHeroMapSpriteTexture(hero.faction, color, inBoat, facing, frame),
      );
      const flagTex = this.sprites.getFlagTexture(color, flagFrame);

      let entry = this.heroSprites.get(hero.id);
      if (!entry) {
        const shadow = new Sprite(shadowTex);
        shadow.anchor.set(0.5);
        this.shadowLayer.addChild(shadow);

        const aura = new Graphics();
        const sprite = new Sprite(resolvedHero.texture);
        sprite.anchor.set(0.5, 0.88);
        const flag = new Sprite(flagTex);
        flag.anchor.set(0.15, 0.95);

        this.heroLayer.addChild(aura);
        this.heroLayer.addChild(sprite);
        this.heroLayer.addChild(flag);
        entry = { sprite, shadow, aura, flag };
        this.heroSprites.set(hero.id, entry);
      } else {
        if (entry.sprite.texture !== resolvedHero.texture) {
          entry.sprite.texture = resolvedHero.texture;
        }
        entry.flag.texture = flagTex;
      }

      const wx = override ? override.worldX : (hero.coord.x + 0.5) * ADVENTURE_TILE_SIZE;
      const wy = override ? override.worldY : (hero.coord.y + 0.9) * ADVENTURE_TILE_SIZE;

      const heroSize = resolvedHero.isIllustrated ? 92 : 84;
      entry.sprite.width = heroSize;
      entry.sprite.height = heroSize;
      if (resolvedHero.isIllustrated) {
        entry.sprite.scale.x =
          Math.abs(entry.sprite.scale.x) * (facing === 'left' ? -1 : 1);
      }
      entry.sprite.position.set(wx, wy);
      entry.sprite.zIndex = Math.round(wy) + 200;

      entry.shadow.position.set(wx, wy - 6);
      entry.shadow.width = heroSize * 0.62;
      entry.shadow.height = heroSize * 0.24;
      entry.shadow.alpha = inBoat ? 0.35 : 0.64;

      entry.flag.visible = resolvedHero.isIllustrated;
      entry.flag.width = 26;
      entry.flag.height = 30;
      entry.flag.position.set(wx + (facing === 'left' ? 14 : -22), wy - heroSize * 0.56);
      entry.flag.zIndex = Math.round(wy) + 204;

      const isSelected = hero.id === state.activeHeroId;
      entry.aura.clear();
      entry.aura.position.set(wx, wy - 8);
      entry.aura.zIndex = Math.round(wy) + 190;
      if (isSelected) {
        entry.aura
          .ellipse(0, 0, 35, 16)
          .stroke({ width: 5, color: 0xf59e0b, alpha: 0.28 });
        entry.aura
          .ellipse(0, 0, 31, 13.5)
          .stroke({ width: 2.8, color: 0xfff0a8, alpha: 0.96 });
        entry.aura
          .ellipse(0, 0, 26, 10.5)
          .fill({ color: 0xfde047, alpha: 0.22 });
      } else {
        entry.aura
          .ellipse(0, 0, 25, 10.5)
          .stroke({ width: 2, color: PLAYER_COLOR_HEX[color].num, alpha: 0.8 });
      }
    }

    for (const [id, entry] of this.heroSprites.entries()) {
      if (!activeHeroIds.has(id)) {
        entry.sprite.destroy();
        entry.shadow.destroy();
        entry.aura.destroy();
        entry.flag.destroy();
        this.heroSprites.delete(id);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Plotted Path Preview (Green/Red Glowing Horseshoes + Day-Number Badges)
  // ---------------------------------------------------------------------------

  private computePathDayBreakdown(
    hero: HeroState | null,
    path: MapCoord[],
  ): { turn1EndIndex: number; dayBadges: Record<number, number> } {
    if (this.turn1EndIndexOverride !== undefined) {
      return {
        turn1EndIndex: this.turn1EndIndexOverride,
        dayBadges: this.dayBadgesOverride ?? {},
      };
    }

    if (!this.gameState || !hero || path.length < 2) {
      return { turn1EndIndex: path.length - 1, dayBadges: {} };
    }

    let remaining = hero.movement;
    const dailyMax = Math.max(400, hero.maxMovement || 1500);
    let currentDay = 1;
    let turn1EndIndex = 0;
    const dayBadges: Record<number, number> = {};

    for (let i = 1; i < path.length; i++) {
      const prev = path[i - 1];
      const next = path[i];
      const tile = this.gameState.map.layers[next.layer]?.[next.y]?.[next.x];
      const baseCost = tile ? TERRAIN_MOVEMENT_COST[tile.terrain] : 100;
      const roadMult = tile ? ROAD_MOVEMENT_MULTIPLIER[tile.road] : 1;
      const isDiag = prev.x !== next.x && prev.y !== next.y;
      const stepCost = Math.round(
        (Number.isFinite(baseCost) ? baseCost : 100) *
          roadMult *
          (isDiag ? DIAGONAL_MOVEMENT_MULTIPLIER : 1),
      );

      if (remaining < stepCost && i > 1) {
        currentDay += 1;
        remaining = dailyMax;
        dayBadges[i] = currentDay;
      }
      remaining = Math.max(0, remaining - stepCost);
      if (currentDay === 1) {
        turn1EndIndex = i;
      }
    }

    return { turn1EndIndex, dayBadges };
  }

  private syncPathOverlay(): void {
    this.pathLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (!this.gameState || this.plannedPath.length === 0) return;

    const hero = this.gameState.activeHeroId
      ? this.gameState.heroes[this.gameState.activeHeroId] ?? null
      : null;
    const fullPath = normalizePlannedPathWithOrigin(hero?.coord ?? null, this.plannedPath);
    if (fullPath.length < 2) return;

    const { turn1EndIndex, dayBadges } = this.computePathDayBreakdown(hero, fullPath);

    for (let i = 1; i < fullPath.length; i++) {
      const coord = fullPath[i];
      if (coord.layer !== this.activeLayer) continue;

      const isFinal = i === fullPath.length - 1;
      const isGreen = i <= turn1EndIndex;
      const useCombatCrest = isFinal && this.pathTriggersCombat;
      const tex = useCombatCrest
        ? this.sprites.getCombatTargetTexture(isGreen)
        : this.sprites.getHorseshoeTexture(
            isFinal
              ? isGreen
                ? 'target_green'
                : 'target_red'
              : isGreen
                ? 'green'
                : 'red',
          );

      const cx = (coord.x + 0.5) * ADVENTURE_TILE_SIZE;
      const cy = (coord.y + 0.52) * ADVENTURE_TILE_SIZE;

      if (isFinal) {
        const halo = new Graphics();
        const ringColor = useCombatCrest
          ? isGreen
            ? 0xfef08a
            : 0xf87171
          : isGreen
            ? 0x4ade80
            : 0xf87171;
        halo
          .circle(cx, cy, useCombatCrest ? 24 : 20)
          .fill({ color: 0x05070d, alpha: 0.48 })
          .stroke({ width: 2, color: ringColor, alpha: 0.85 });
        this.pathLayer.addChild(halo);
      }

      const marker = new Sprite(tex);
      marker.anchor.set(0.5);
      marker.width = useCombatCrest ? 44 : isFinal ? 36 : 30;
      marker.height = useCombatCrest ? 44 : isFinal ? 36 : 30;
      marker.position.set(cx, cy);

      // Rotate horseshoe in travel direction
      if (!isFinal) {
        const prev = fullPath[i - 1];
        marker.rotation = Math.atan2(coord.y - prev.y, coord.x - prev.x);
      }
      this.pathLayer.addChild(marker);

      const dayNum = dayBadges[i];
      if (dayNum && dayNum > 1) {
        const badgeBg = new Graphics();
        badgeBg
          .circle(marker.x + 13, marker.y - 13, 9.5)
          .fill({ color: 0x7f1d1d })
          .stroke({ width: 1.6, color: 0xfef08a });
        const label = new Text({
          text: String(dayNum),
          style: new TextStyle({
            fontFamily: 'Inter, sans-serif',
            fontSize: 11,
            fontWeight: '700',
            fill: '#fef9c3',
          }),
        });
        label.anchor.set(0.5);
        label.position.set(marker.x + 13, marker.y - 13);
        this.pathLayer.addChild(badgeBg);
        this.pathLayer.addChild(label);
      }
    }
  }

  private syncRidingFogTrails(): void {
    this.ridingFogLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.ridingFogWisps.length = 0;
    if (!this.gameState) return;

    const glowTex = this.sprites.getSoftGlowTexture('#ffffff');

    for (const hero of Object.values(this.gameState.heroes)) {
      if (!hero.alive || hero.garrisonedTownId) continue;
      const trail = hero.recentTrail;
      if (!trail || trail.length < 2) continue;

      // Filter to active layer and non-shroud tiles (keep contiguous visible segments)
      const visiblePts: Array<{ x: number; y: number; progress: number }> = [];
      const total = trail.length - 1;
      for (let i = 0; i < trail.length; i++) {
        const c = trail[i];
        if (c.layer !== this.activeLayer) continue;
        if (this.getFogAt(c.x, c.y) === 0) continue;
        visiblePts.push({
          x: (c.x + 0.5) * ADVENTURE_TILE_SIZE,
          y: (c.y + 0.62) * ADVENTURE_TILE_SIZE,
          progress: total > 0 ? i / total : 1,
        });
      }
      if (visiblePts.length < 2) continue;

      // Player-colored mystical riding fog mist (Red/Blue/Tan/Green/Orange/Purple/Teal/Pink)
      const ownerColor = this.getPlayerColor(hero.ownerId) ?? 'blue';
      const playerPalette = PLAYER_COLOR_HEX[ownerColor] ?? PLAYER_COLOR_HEX.blue;
      const primaryMist = playerPalette.num;
      const secondaryMist = parseInt(playerPalette.light.replace('#', ''), 16) || primaryMist;

      // Layered translucent mist ribbon fading smoothly from tail (0.06) to hero (0.40)
      const ribbon = new Graphics();
      for (let i = 0; i < visiblePts.length - 1; i++) {
        const a = visiblePts[i];
        const b = visiblePts[i + 1];
        // Skip disconnected teleports / gaps > 2 tiles
        if (Math.hypot(b.x - a.x, b.y - a.y) > ADVENTURE_TILE_SIZE * 2.4) continue;
        const p = (a.progress + b.progress) * 0.5;
        const alpha = 0.06 + p * 0.32;

        // Outer subtle mist veil
        ribbon
          .moveTo(a.x, a.y)
          .lineTo(b.x, b.y)
          .stroke({ width: 8 + p * 6, color: primaryMist, alpha: alpha * 0.22, cap: 'round' });
        // Inner delicate luminous trail thread
        ribbon
          .moveTo(a.x, a.y)
          .lineTo(b.x, b.y)
          .stroke({ width: 2.2 + p * 2, color: secondaryMist, alpha: alpha * 0.34, cap: 'round' });
      }
      this.ridingFogLayer.addChild(ribbon);

      // Subtle small drifting mist motes (no oversized blurry neon orbs!)
      for (let i = 0; i < visiblePts.length; i++) {
        const pt = visiblePts[i];
        const baseAlpha = 0.04 + pt.progress * 0.12;
        const wisp = new Sprite(glowTex);
        wisp.anchor.set(0.5);
        wisp.blendMode = 'add';
        wisp.tint = i % 2 === 0 ? primaryMist : secondaryMist;
        const sz = 12 + pt.progress * 10;
        wisp.width = sz;
        wisp.height = sz * 0.6;
        wisp.position.set(pt.x, pt.y);
        wisp.alpha = baseAlpha;
        this.ridingFogLayer.addChild(wisp);
        this.ridingFogWisps.push({
          sprite: wisp,
          baseX: pt.x,
          baseY: pt.y,
          baseAlpha,
          phase: i * 0.85 + pt.x * 0.02,
        });
      }
    }
  }

  private syncGuardZoneOverlay(): void {
    this.guardZoneGraphic.clear();
    if (!this.guardZoneTiles || this.guardZoneTiles.length === 0) return;

    const tileSet = new Set<string>();
    const activeTiles: MapCoord[] = [];
    for (const c of this.guardZoneTiles) {
      if (c.layer !== this.activeLayer) continue;
      if (this.getFogAt(c.x, c.y) === 0) continue;
      const k = `${c.x},${c.y}`;
      if (!tileSet.has(k)) {
        tileSet.add(k);
        activeTiles.push(c);
      }
    }
    if (activeTiles.length === 0) return;

    const g = this.guardZoneGraphic;
    const S = ADVENTURE_TILE_SIZE;

    // Subtle crimson danger wash across the 3x3 Zone of Control
    for (const c of activeTiles) {
      g.rect(c.x * S + 1, c.y * S + 1, S - 2, S - 2).fill({
        color: 0xdc2626,
        alpha: 0.14,
      });
    }

    // Crisp outer crimson-amber perimeter along exterior edges of the Zone of Control
    for (const c of activeTiles) {
      const px = c.x * S;
      const py = c.y * S;
      if (!tileSet.has(`${c.x},${c.y - 1}`)) {
        g.moveTo(px + 1, py + 1.5).lineTo(px + S - 1, py + 1.5);
      }
      if (!tileSet.has(`${c.x + 1},${c.y}`)) {
        g.moveTo(px + S - 1.5, py + 1).lineTo(px + S - 1.5, py + S - 1);
      }
      if (!tileSet.has(`${c.x},${c.y + 1}`)) {
        g.moveTo(px + 1, py + S - 1.5).lineTo(px + S - 1, py + S - 1.5);
      }
      if (!tileSet.has(`${c.x - 1},${c.y}`)) {
        g.moveTo(px + 1.5, py + 1).lineTo(px + 1.5, py + S - 1);
      }
    }
    g.stroke({ width: 2.6, color: 0xf87171, alpha: 0.92 });
  }

  private syncExchangeIndicator(): void {
    this.exchangeGraphic.clear();
    if (!this.gameState || !this.exchangeTargetHeroId) return;
    const targetHero = this.gameState.heroes[this.exchangeTargetHeroId];
    if (!targetHero || !targetHero.alive || targetHero.coord.layer !== this.activeLayer) return;

    const wx = (targetHero.coord.x + 0.5) * ADVENTURE_TILE_SIZE;
    const wy = (targetHero.coord.y + 0.9) * ADVENTURE_TILE_SIZE;
    const g = this.exchangeGraphic;

    // Glowing gold/cyan Exchange halo ring around the friendly hero
    g.ellipse(wx, wy - 8, 34, 15)
      .fill({ color: 0x38bdf8, alpha: 0.2 })
      .stroke({ width: 3, color: 0x67e8f9, alpha: 0.96 });
    g.ellipse(wx, wy - 8, 28, 12).stroke({ width: 1.8, color: 0xfde047, alpha: 0.92 });

    // Floating dual-arrow exchange medallion above hero
    const badgeY = wy - 82;
    g.circle(wx, badgeY, 15)
      .fill({ color: 0x0b0f1c, alpha: 0.92 })
      .stroke({ width: 2, color: 0xfde047, alpha: 0.95 });
    // Rightward gold arrow (top)
    g.moveTo(wx - 7, badgeY - 4)
      .lineTo(wx + 6, badgeY - 4)
      .lineTo(wx + 2, badgeY - 8)
      .moveTo(wx + 6, badgeY - 4)
      .lineTo(wx + 2, badgeY)
      .stroke({ width: 2, color: 0xfde047, alpha: 0.98 });
    // Leftward cyan arrow (bottom)
    g.moveTo(wx + 7, badgeY + 4)
      .lineTo(wx - 6, badgeY + 4)
      .lineTo(wx - 2, badgeY)
      .moveTo(wx - 6, badgeY + 4)
      .lineTo(wx - 2, badgeY + 8)
      .stroke({ width: 2, color: 0x67e8f9, alpha: 0.98 });
  }

  private syncDimensionDoorOverlay(): void {
    this.dimensionDoorGraphic.clear();
    if (!this.dimensionDoorTiles || this.dimensionDoorTiles.length === 0) return;

    const g = this.dimensionDoorGraphic;
    for (const coord of this.dimensionDoorTiles) {
      if (coord.layer !== this.activeLayer) continue;
      if (this.getFogAt(coord.x, coord.y) === 0) continue;
      const px = coord.x * ADVENTURE_TILE_SIZE;
      const py = coord.y * ADVENTURE_TILE_SIZE;
      g.roundRect(px + 3, py + 3, ADVENTURE_TILE_SIZE - 6, ADVENTURE_TILE_SIZE - 6, 7)
        .fill({ color: 0x38bdf8, alpha: 0.2 })
        .stroke({ width: 2, color: 0x67e8f9, alpha: 0.82 });
      // Inner arcane corner diamond glint
      g.circle(px + ADVENTURE_TILE_SIZE / 2, py + ADVENTURE_TILE_SIZE / 2, 4).fill({
        color: 0xfef08a,
        alpha: 0.72,
      });
    }
  }

  private renderHoverOutline(): void {
    this.hoverGraphic.clear();
    if (!this.hoveredTile || this.hoveredTile.layer !== this.activeLayer) return;
    if (this.getFogAt(this.hoveredTile.x, this.hoveredTile.y) === 0) return;

    const px = this.hoveredTile.x * ADVENTURE_TILE_SIZE;
    const py = this.hoveredTile.y * ADVENTURE_TILE_SIZE;
    const s = ADVENTURE_TILE_SIZE;
    const pad = 2.5;
    const arm = 13;

    // Subtle gilded wash
    this.hoverGraphic
      .roundRect(px + pad, py + pad, s - pad * 2, s - pad * 2, 5)
      .fill({ color: 0xd4af37, alpha: 0.08 });

    // Ornate Illuminated Royal Gold corner brackets
    const x1 = px + pad;
    const y1 = py + pad;
    const x2 = px + s - pad;
    const y2 = py + s - pad;
    this.hoverGraphic
      .moveTo(x1, y1 + arm)
      .lineTo(x1, y1)
      .lineTo(x1 + arm, y1)
      .moveTo(x2 - arm, y1)
      .lineTo(x2, y1)
      .lineTo(x2, y1 + arm)
      .moveTo(x2, y2 - arm)
      .lineTo(x2, y2)
      .lineTo(x2 - arm, y2)
      .moveTo(x1 + arm, y2)
      .lineTo(x1, y2)
      .lineTo(x1, y2 - arm)
      .stroke({ width: 2.6, color: 0xfde047, alpha: 0.92 });
  }

  private updateDynamicLights(): void {
    if (!this.gameState) return;
    const lights: DynamicLightSpec[] = [];
    // Keep the sunlit surface adventure map 100% crisp with zero additive haze pools!
    if (this.activeLayer !== 1) {
      this.effects.setDynamicLights(lights);
      return;
    }

    const state = this.gameState;

    // Underground cavern warm hero lantern
    const activeHero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
    if (activeHero && activeHero.alive && activeHero.coord.layer === this.activeLayer) {
      const override = this.heroAnimOverrides.get(activeHero.id);
      const wx = override ? override.worldX : (activeHero.coord.x + 0.5) * ADVENTURE_TILE_SIZE;
      const wy = override ? override.worldY : (activeHero.coord.y + 0.5) * ADVENTURE_TILE_SIZE;
      const scr = this.worldToScreen(wx, wy);
      lights.push({
        id: `hero_lantern_${activeHero.id}`,
        x: scr.x,
        y: scr.y,
        radius: 220 * this.zoom,
        color: 0xffdf9e,
        intensity: 0.38,
        flicker: 0.1,
        bloom: false,
      });
    }

    // Underground portals & campfires only
    for (const obj of Object.values(state.map.objects)) {
      if (obj.consumed || obj.coord.layer !== this.activeLayer) continue;
      if (this.getFogAt(obj.coord.x, obj.coord.y) === 0) continue;

      let color = 0;
      let radius = 0;
      let intensity = 0;
      if (
        obj.type === 'monolith_two_way' ||
        obj.type === 'monolith_one_way_in' ||
        obj.type === 'monolith_one_way_out'
      ) {
        color = 0x38bdf8;
        radius = 80;
        intensity = 0.26;
      } else if (obj.type === 'campfire') {
        color = 0xf97316;
        radius = 75;
        intensity = 0.30;
      } else {
        continue;
      }

      const wx = (obj.coord.x + 0.5) * ADVENTURE_TILE_SIZE;
      const wy = (obj.coord.y + 0.5) * ADVENTURE_TILE_SIZE;
      const scr = this.worldToScreen(wx, wy);
      if (scr.x < -180 || scr.x > this.viewW + 180 || scr.y < -180 || scr.y > this.viewH + 180) {
        continue;
      }
      lights.push({
        id: `obj_light_${obj.id}`,
        x: scr.x,
        y: scr.y,
        radius: radius * this.zoom,
        color,
        intensity,
        flicker: 0.12,
      });
    }

    this.effects.setDynamicLights(lights);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.clearLongPress();
    this.activePointers.clear();

    this.unsubscribeAssets?.();
    this.unsubscribeAssets = null;

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.app) {
      const canvas = this.app.canvas;
      canvas.removeEventListener('pointerdown', this.boundPointerDown);
      window.removeEventListener('pointermove', this.boundPointerMove);
      window.removeEventListener('pointerup', this.boundPointerUp);
      window.removeEventListener('pointercancel', this.boundPointerCancel);
      canvas.removeEventListener('pointerleave', this.boundPointerLeave);
      canvas.removeEventListener('pointerout', this.boundPointerLeave);
      canvas.removeEventListener('wheel', this.boundWheel);
      canvas.removeEventListener('contextmenu', this.boundContextMenu);
      this.app.ticker.remove(this.boundTicker);
      this.effects.destroy();
      this.app.destroy({ removeView: true }, { children: true });
      this.app = null;
    }

    this.terrainPool.length = 0;
    this.waterShimmerPool.length = 0;
    this.activeWaterShimmerCount = 0;
    this.blendPool.length = 0;
    this.shorePool.length = 0;
    this.bridgePool.length = 0;
    this.roadPool.length = 0;
    this.decorPool.length = 0;
    this.obstacleShadowPool.length = 0;
    this.obstaclePool.length = 0;
    this.ambientLifePool.length = 0;
    this.ambientLifeSpecs.length = 0;
    this.fogPool.length = 0;
    this.objectSprites.clear();
    this.heroSprites.clear();
    this.heroAnimOverrides.clear();
    this.ridingFogWisps.length = 0;
    this.mounted = false;
  }
}
