// =============================================================================
// Heroes of Might & Magic — Tactical 15x11 Hex Combat PixiJS v8 Controller
// =============================================================================
// Full 15x11 hex tactical battlefield with painted HD terrain backdrops
// (Castle alpine meadow, Necropolis wasteland, Subterranean cavern, Ship deck,
// and Siege castle/necropolis destructible walls, moat, drawbridge, arrow
// towers & catapult), 1-hex & 2-hex animated creatures, stack count pills,
// buff/debuff aura rings, active spotlight, reachable hex overlays, spell AoE
// previews, authentic compass attack-angle sword cursor & ranged bow /
// broken-arrow cursor, and full combat/spell animations.

import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import type {
  CombatSide,
  CombatState,
  CombatUnit,
  HeroState,
  HexCoord,
  SpellId,
  SpellTargetType,
  StatusEffectType,
  TerrainType,
} from '../core/types';
import { COMBAT_GRID_COLS, COMBAT_GRID_ROWS, getFactionMeta, isCoreFaction, isCustomFaction } from '../core/constants';
import { CREATURES } from '../data/creatures';
import { loadCustomArtTexture } from './customArtRenderer';
import {
  SpriteFactory,
  loadIllustratedTexture,
  spriteFactory as defaultSpriteFactory,
} from './spriteFactory';
import { EffectsManager, type BadgeBurstKind, type ProjectileStyle } from './effects';
import {
  getGraphicsQualityProfile,
  loadGraphicsQuality,
  type GraphicsQuality,
} from './graphicsQuality';

// Logical canvas dimensions (clean 16:9-ish tactical staging)
const SCENE_W = 1280;
const SCENE_H = 700;

// Hex grid layout constants (pointy-top odd-r offset matching HoMM III 15x11)
const HEX_RADIUS = 34;
const HEX_W = Math.sqrt(3) * HEX_RADIUS; // ~58.89
const HEX_H = HEX_RADIUS * 2; // 68
const HEX_ROW_STEP = HEX_H * 0.72; // ~48.96
const GRID_ORIGIN_X = 188;
const GRID_ORIGIN_Y = 172;

// -----------------------------------------------------------------------------
// Pure 15x11 Hex Math Helpers (exported for UI / Engine convenience)
// -----------------------------------------------------------------------------

export function hexKey(hex: HexCoord): string {
  return `${hex.col},${hex.row}`;
}

export function isValidHex(hex: HexCoord): boolean {
  return (
    hex.col >= 0 &&
    hex.col < COMBAT_GRID_COLS &&
    hex.row >= 0 &&
    hex.row < COMBAT_GRID_ROWS
  );
}

export function hexToPixel(hex: HexCoord): { x: number; y: number } {
  const rowOffset = hex.row % 2 === 1 ? HEX_W / 2 : 0;
  return {
    x: GRID_ORIGIN_X + hex.col * HEX_W + rowOffset,
    y: GRID_ORIGIN_Y + hex.row * HEX_ROW_STEP,
  };
}

export function pixelToHex(px: number, py: number): HexCoord | null {
  let best: HexCoord | null = null;
  let bestDistSq = (HEX_RADIUS * 1.05) ** 2;

  const estRow = Math.round((py - GRID_ORIGIN_Y) / HEX_ROW_STEP);
  const minRow = Math.max(0, estRow - 2);
  const maxRow = Math.min(COMBAT_GRID_ROWS - 1, estRow + 2);

  for (let row = minRow; row <= maxRow; row++) {
    const rowOffset = row % 2 === 1 ? HEX_W / 2 : 0;
    const estCol = Math.round((px - GRID_ORIGIN_X - rowOffset) / HEX_W);
    const minCol = Math.max(0, estCol - 2);
    const maxCol = Math.min(COMBAT_GRID_COLS - 1, estCol + 2);
    for (let col = minCol; col <= maxCol; col++) {
      const center = hexToPixel({ col, row });
      const dSq = (px - center.x) ** 2 + (py - center.y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = { col, row };
      }
    }
  }
  return best;
}

export function getHexNeighbors(hex: HexCoord): HexCoord[] {
  const odd = hex.row % 2 === 1;
  const deltas: Array<[number, number]> = odd
    ? [
        [1, 0],
        [1, -1],
        [0, -1],
        [-1, 0],
        [0, 1],
        [1, 1],
      ]
    : [
        [1, 0],
        [0, -1],
        [-1, -1],
        [-1, 0],
        [-1, 1],
        [0, 1],
      ];

  const out: HexCoord[] = [];
  for (const [dc, dr] of deltas) {
    const n = { col: hex.col + dc, row: hex.row + dr };
    if (isValidHex(n)) out.push(n);
  }
  return out;
}

export function hexDistance(a: HexCoord, b: HexCoord): number {
  const ax = a.col - ((a.row - (a.row & 1)) >> 1);
  const az = a.row;
  const ay = -ax - az;
  const bx = b.col - ((b.row - (b.row & 1)) >> 1);
  const bz = b.row;
  const by = -bx - bz;
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

export interface TwoHexApproachOptions {
  facing: 'right' | 'left';
  currentHead: HexCoord;
  currentTail?: HexCoord;
}

export interface AttackApproachResolution {
  /** Destination head hex the attacking unit will stand on (passed to combatEngine). */
  headHex: HexCoord;
  /** Optional tail hex for 2-hex creatures (for landing ghost highlight). */
  tailHex?: HexCoord;
  /** The specific adjacent hex touching targetHex (used to orient the compass sword). */
  contactHex: HexCoord;
}

/**
 * Resolves the best reachable melee landing placement for 1-hex OR 2-hex units
 * across all 6 compass directions around `targetHex`.
 */
export function resolveAttackApproach(
  targetHex: HexCoord,
  mouseSceneX: number,
  mouseSceneY: number,
  validHeadSet: Set<string>,
  twoHex?: TwoHexApproachOptions,
): AttackApproachResolution | null {
  const center = hexToPixel(targetHex);
  const mouseAngle = Math.atan2(mouseSceneY - center.y, mouseSceneX - center.x);
  const dir = twoHex ? (twoHex.facing === 'right' ? 1 : -1) : 0;

  let best: AttackApproachResolution | null = null;
  let bestAngleDiff = Number.POSITIVE_INFINITY;

  const consider = (contact: HexCoord, head: HexCoord, tail?: HexCoord) => {
    const nc = hexToPixel(contact);
    const nAngle = Math.atan2(nc.y - center.y, nc.x - center.x);
    let diff = Math.abs(mouseAngle - nAngle);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff < bestAngleDiff) {
      bestAngleDiff = diff;
      best = { headHex: head, tailHex: tail, contactHex: contact };
    }
  };

  for (const neighbor of getHexNeighbors(targetHex)) {
    if (!twoHex) {
      if (validHeadSet.has(hexKey(neighbor))) {
        consider(neighbor, neighbor);
      }
      continue;
    }

    // 1. Already adjacent stay-in-place (via current head or current tail)
    if (
      (neighbor.col === twoHex.currentHead.col && neighbor.row === twoHex.currentHead.row) ||
      (twoHex.currentTail &&
        neighbor.col === twoHex.currentTail.col &&
        neighbor.row === twoHex.currentTail.row)
    ) {
      consider(neighbor, twoHex.currentHead, twoHex.currentTail);
      continue;
    }

    // 2. Land with HEAD on neighbor (tail behind at neighbor.col - dir)
    if (validHeadSet.has(hexKey(neighbor))) {
      const tail = { col: neighbor.col - dir, row: neighbor.row };
      if (isValidHex(tail)) {
        consider(neighbor, neighbor, tail);
      }
    }

    // 3. Land with TAIL on neighbor (head shifted forward at neighbor.col + dir)
    const shiftedHead = { col: neighbor.col + dir, row: neighbor.row };
    if (isValidHex(shiftedHead) && validHeadSet.has(hexKey(shiftedHead))) {
      consider(neighbor, shiftedHead, neighbor);
    }
  }

  return best;
}

/**
 * Given mouse position around an enemy hex, picks the reachable adjacent hex
 * closest to the mouse compass angle (authentic HoMM III sword-angle cursor).
 * Supports both 1-hex and 2-hex creatures across all 6 directions.
 */
export function computeAttackApproachHex(
  targetHex: HexCoord,
  mouseSceneX: number,
  mouseSceneY: number,
  validApproachSet: Set<string>,
  twoHex?: TwoHexApproachOptions,
): HexCoord | null {
  const res = resolveAttackApproach(
    targetHex,
    mouseSceneX,
    mouseSceneY,
    validApproachSet,
    twoHex,
  );
  return res ? res.headHex : null;
}

/**
 * Returns every valid unique melee approach placement around `targetHex`
 * (deduplicated by contactHex) so touch devices can display clickable
 * attack-angle hexes around a locked enemy target.
 */
export function getAllAttackApproaches(
  targetHex: HexCoord,
  validHeadSet: Set<string>,
  twoHex?: TwoHexApproachOptions,
): AttackApproachResolution[] {
  const dir = twoHex ? (twoHex.facing === 'right' ? 1 : -1) : 0;
  const seenContact = new Set<string>();
  const results: AttackApproachResolution[] = [];

  const pushUnique = (contact: HexCoord, head: HexCoord, tail?: HexCoord) => {
    const k = hexKey(contact);
    if (seenContact.has(k)) return;
    seenContact.add(k);
    results.push({ headHex: head, tailHex: tail, contactHex: contact });
  };

  for (const neighbor of getHexNeighbors(targetHex)) {
    if (!twoHex) {
      if (validHeadSet.has(hexKey(neighbor))) {
        pushUnique(neighbor, neighbor);
      }
      continue;
    }

    // 1. Already adjacent stay-in-place (via current head or current tail)
    if (
      (neighbor.col === twoHex.currentHead.col && neighbor.row === twoHex.currentHead.row) ||
      (twoHex.currentTail &&
        neighbor.col === twoHex.currentTail.col &&
        neighbor.row === twoHex.currentTail.row)
    ) {
      pushUnique(neighbor, twoHex.currentHead, twoHex.currentTail);
      continue;
    }

    // 2. Land with HEAD on neighbor (tail behind at neighbor.col - dir)
    if (validHeadSet.has(hexKey(neighbor))) {
      const tail = { col: neighbor.col - dir, row: neighbor.row };
      if (isValidHex(tail)) {
        pushUnique(neighbor, neighbor, tail);
        continue;
      }
    }

    // 3. Land with TAIL on neighbor (head shifted forward at neighbor.col + dir)
    const shiftedHead = { col: neighbor.col + dir, row: neighbor.row };
    if (isValidHex(shiftedHead) && validHeadSet.has(hexKey(shiftedHead))) {
      pushUnique(neighbor, shiftedHead, neighbor);
    }
  }

  return results;
}

// -----------------------------------------------------------------------------
// Painted HD Terrain Backdrop Generator (Cached)
// -----------------------------------------------------------------------------

type BackdropTheme = 'castle' | 'necropolis' | 'subterranean' | 'ship';

const backdropTextureCache = new Map<BackdropTheme, Texture>();

function getBackdropTheme(terrain: TerrainType, isNecroSiege: boolean): BackdropTheme {
  if (terrain === 'water') return 'ship';
  if (terrain === 'subterranean' || terrain === 'lava' || terrain === 'rock') {
    return 'subterranean';
  }
  if (isNecroSiege || terrain === 'dirt' || terrain === 'swamp') {
    return 'necropolis';
  }
  return 'castle';
}

function getCombatBackdropTexture(theme: BackdropTheme): Texture {
  const cached = backdropTextureCache.get(theme);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = SCENE_W;
  canvas.height = SCENE_H;
  const ctx = canvas.getContext('2d')!;

  if (theme === 'castle') {
    // Sunlit alpine sky
    const sky = ctx.createLinearGradient(0, 0, 0, 210);
    sky.addColorStop(0, '#1e4278');
    sky.addColorStop(0.55, '#598ec7');
    sky.addColorStop(1, '#d7e7f5');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, SCENE_W, 220);

    // Warm sun glow
    const sun = ctx.createRadialGradient(260, 75, 10, 260, 75, 220);
    sun.addColorStop(0, 'rgba(255, 248, 214, 0.9)');
    sun.addColorStop(0.45, 'rgba(255, 224, 150, 0.35)');
    sun.addColorStop(1, 'rgba(255, 224, 150, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, SCENE_W, 240);

    // Distant snow-capped alpine mountains
    ctx.fillStyle = '#476487';
    ctx.beginPath();
    ctx.moveTo(0, 175);
    ctx.lineTo(140, 72);
    ctx.lineTo(290, 148);
    ctx.lineTo(480, 56);
    ctx.lineTo(660, 140);
    ctx.lineTo(860, 66);
    ctx.lineTo(1060, 134);
    ctx.lineTo(1280, 82);
    ctx.lineTo(1280, 195);
    ctx.lineTo(0, 195);
    ctx.closePath();
    ctx.fill();

    // Rolling emerald foothills
    ctx.fillStyle = '#336937';
    ctx.beginPath();
    ctx.moveTo(0, 165);
    ctx.quadraticCurveTo(320, 128, 640, 162);
    ctx.quadraticCurveTo(960, 195, 1280, 148);
    ctx.lineTo(1280, 220);
    ctx.lineTo(0, 220);
    ctx.closePath();
    ctx.fill();

    // Painterly grassy battlefield ground
    const ground = ctx.createLinearGradient(0, 165, 0, SCENE_H);
    ground.addColorStop(0, '#457d3b');
    ground.addColorStop(0.55, '#356630');
    ground.addColorStop(1, '#204221');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 170, SCENE_W, SCENE_H - 170);
  } else if (theme === 'necropolis') {
    // Haunted violet-crimson twilight sky
    const sky = ctx.createLinearGradient(0, 0, 0, 210);
    sky.addColorStop(0, '#0c0618');
    sky.addColorStop(0.55, '#2b1340');
    sky.addColorStop(1, '#4c2246');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, SCENE_W, 215);

    // Pale moon & spectral mist
    const moon = ctx.createRadialGradient(940, 74, 16, 940, 74, 160);
    moon.addColorStop(0, 'rgba(235, 245, 255, 0.92)');
    moon.addColorStop(0.25, 'rgba(192, 132, 252, 0.35)');
    moon.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = moon;
    ctx.fillRect(720, 0, 440, 220);

    // Silhouette dead hills & distant crypt spires
    ctx.fillStyle = '#180f24';
    ctx.beginPath();
    ctx.moveTo(0, 178);
    ctx.lineTo(190, 132);
    ctx.lineTo(420, 162);
    ctx.lineTo(710, 118);
    ctx.lineTo(960, 152);
    ctx.lineTo(1280, 124);
    ctx.lineTo(1280, 210);
    ctx.lineTo(0, 210);
    ctx.closePath();
    ctx.fill();

    // Cursed cracked earth battlefield
    const ground = ctx.createLinearGradient(0, 165, 0, SCENE_H);
    ground.addColorStop(0, '#33293a');
    ground.addColorStop(0.55, '#231c29');
    ground.addColorStop(1, '#140f1a');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 170, SCENE_W, SCENE_H - 170);

    // Eerie green ground mist band
    const mist = ctx.createLinearGradient(0, 155, 0, 245);
    mist.addColorStop(0, 'rgba(74, 222, 128, 0.14)');
    mist.addColorStop(1, 'rgba(74, 222, 128, 0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, 155, SCENE_W, 90);
  } else if (theme === 'subterranean') {
    // Vaulted deep cavern ceiling & glowing crystal stalactites
    const bg = ctx.createLinearGradient(0, 0, 0, SCENE_H);
    bg.addColorStop(0, '#0e0b1a');
    bg.addColorStop(0.26, '#231c36');
    bg.addColorStop(0.65, '#1d182b');
    bg.addColorStop(1, '#100c1a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, SCENE_W, SCENE_H);

    // Hanging stalactites
    ctx.fillStyle = '#151024';
    for (let x = 20; x < SCENE_W; x += 95) {
      const h = 48 + ((x * 37) % 85);
      ctx.beginPath();
      ctx.moveTo(x - 32, 0);
      ctx.lineTo(x + 32, 0);
      ctx.lineTo(x + 4, h);
      ctx.closePath();
      ctx.fill();
    }

    // Distant glowing amethyst crystal pools
    for (const cx of [280, 680, 1020]) {
      const cg = ctx.createRadialGradient(cx, 150, 8, cx, 150, 140);
      cg.addColorStop(0, 'rgba(168, 85, 247, 0.36)');
      cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = cg;
      ctx.fillRect(cx - 140, 20, 280, 220);
    }
  } else {
    // Ocean horizon & weathered wooden ship deck!
    const sky = ctx.createLinearGradient(0, 0, 0, 155);
    sky.addColorStop(0, '#16385c');
    sky.addColorStop(1, '#68a6cf');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, SCENE_W, 155);

    const sea = ctx.createLinearGradient(0, 130, 0, 200);
    sea.addColorStop(0, '#0f4c75');
    sea.addColorStop(1, '#092c47');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 130, SCENE_W, 75);

    // Ship deck planks
    const deck = ctx.createLinearGradient(0, 175, 0, SCENE_H);
    deck.addColorStop(0, '#784a28');
    deck.addColorStop(0.55, '#5c361c');
    deck.addColorStop(1, '#3b2110');
    ctx.fillStyle = deck;
    ctx.fillRect(0, 175, SCENE_W, SCENE_H - 175);

    // Gunwale timber rail
    ctx.fillStyle = '#4a2912';
    ctx.fillRect(0, 162, SCENE_W, 18);
    ctx.strokeStyle = '#1f1006';
    ctx.lineWidth = 2;
    for (let y = 205; y < SCENE_H; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(SCENE_W, y);
      ctx.stroke();
    }
  }

  // Subtle vignette framing for cinematic depth
  const vig = ctx.createRadialGradient(
    SCENE_W / 2,
    SCENE_H / 2,
    SCENE_H * 0.35,
    SCENE_W / 2,
    SCENE_H / 2,
    SCENE_W * 0.68,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(5, 7, 14, 0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, SCENE_W, SCENE_H);

  const tex = Texture.from(canvas);
  backdropTextureCache.set(theme, tex);
  return tex;
}

// -----------------------------------------------------------------------------
// Buff / Debuff Classification
// -----------------------------------------------------------------------------

const POSITIVE_STATUSES = new Set<StatusEffectType>([
  'haste',
  'bless',
  'shield',
  'air_shield',
  'stone_skin',
  'bloodlust',
  'precision',
  'prayer',
  'mirth',
  'fortune',
  'counterstrike',
  'anti_magic',
  'fire_shield',
  'slayer',
  'defending',
]);

// -----------------------------------------------------------------------------
// CombatCanvasController
// -----------------------------------------------------------------------------

export interface SpellPreviewSpec {
  spellId: SpellId;
  targetType: SpellTargetType;
  aoeRadius?: number;
}

export interface CombatCanvasCallbacks {
  onHexClick?: (
    hex: HexCoord,
    attackFromHex?: HexCoord,
    targetUnitId?: string,
  ) => void;
  onHexHover?: (
    hex: HexCoord | null,
    attackFromHex?: HexCoord,
    targetUnitId?: string,
    screenX?: number,
    screenY?: number,
  ) => void;
  onUnitRightClick?: (unit: CombatUnit) => void;
  onHeroClick?: (side: CombatSide, hero: HeroState) => void;
  onHeroHover?: (
    side: CombatSide,
    hero: HeroState | null,
    screenX?: number,
    screenY?: number,
  ) => void;
  onTouchLockChange?: (
    info: { targetUnitId: string; approachCount: number; isRanged: boolean } | null,
  ) => void;
}

export interface CombatUpdateOptions {
  reachableHexes?: HexCoord[];
  spellPreview?: SpellPreviewSpec | null;
  /** Valid hex coordinates to highlight in pulsing cyan/gold when a combat spell is armed. */
  validSpellHexes?: HexCoord[];
  /** Valid unit IDs to highlight with pulsing arcane target rings when a combat spell is armed. */
  validSpellUnitIds?: string[];
  /** Optional explicit flag whether active unit can currently shoot without melee block. */
  activeUnitCanShoot?: boolean;
  /** Optional explicit flag whether active unit has half-damage range penalty on hovered target. */
  rangedPenaltyAtHex?: (hex: HexCoord) => boolean;
  /** Optional attacker hero entity to display on the left flank. */
  attackerHero?: HeroState | null;
  /** Optional defender hero entity to display on the right flank. */
  defenderHero?: HeroState | null;
}

interface RenderedHero {
  side: CombatSide;
  container: Container;
  shadow: Sprite;
  aura: Graphics;
  sprite: Sprite;
  pillBg: Graphics;
  pillText: Text;
  baseX: number;
  baseY: number;
  baseScale: number;
  castTimer: number;
  hovered: boolean;
  hero: HeroState;
}

interface RenderedUnit {
  container: Container;
  shadow: Sprite;
  sprite: Sprite;
  aura: Graphics;
  hpBar: Graphics;
  pillBg: Graphics;
  pillText: Text;
  baseX: number;
  baseY: number;
  baseScale: number;
  isIllustrated: boolean;
  isFlyer: boolean;
  unit: CombatUnit;
}

interface UnitHitFx {
  timer: number;
  duration: number;
  tint: number;
  shakeAmp: number;
}

export class CombatCanvasController {
  private readonly sprites: SpriteFactory;
  private readonly callbacks: CombatCanvasCallbacks;
  private readonly effects: EffectsManager;

  private app: Application | null = null;
  private hostEl: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;
  private mounted = false;
  private mounting = false;
  private viewW = SCENE_W;
  private viewH = SCENE_H;
  private graphicsQuality: GraphicsQuality;

  // Root responsive stage container (scaled to fit SCENE_W x SCENE_H)
  private readonly sceneRoot = new Container();
  private readonly backdropSprite = new Sprite();
  private readonly hexGridGraphic = new Graphics();
  private readonly spellTargetGraphic = new Graphics();
  private readonly overlayGraphic = new Graphics();
  private readonly siegeLayer = new Container();
  private readonly obstacleLayer = new Container();
  private readonly heroLayer = new Container();
  private readonly unitLayer = new Container();
  private readonly cursorGraphic = new Graphics();
  private readonly topOverlay = new Container();

  private readonly unitViews = new Map<string, RenderedUnit>();
  private readonly heroViews = new Map<CombatSide, RenderedHero>();
  private attackerHero: HeroState | null = null;
  private defenderHero: HeroState | null = null;

  private combat: CombatState | null = null;
  private loadedArenaKey: string | null = null;
  private reachableSet = new Set<string>();
  private spellPreview: SpellPreviewSpec | null = null;
  private validSpellHexes: HexCoord[] = [];
  private validSpellUnitIdSet = new Set<string>();
  private activeUnitCanShootOverride?: boolean;
  private rangedPenaltyFn?: (hex: HexCoord) => boolean;

  private hoveredHex: HexCoord | null = null;
  private hoveredApproachHex: HexCoord | undefined = undefined;
  private hoveredContactHex: HexCoord | undefined = undefined;
  private hoveredLandingHexes: HexCoord[] = [];
  private hoveredTargetUnitId: string | undefined = undefined;

  // Touch target-lock & long-press inspect state
  private lockedTargetUnitId: string | null = null;
  private lockedTargetHex: HexCoord | null = null;
  private lockedApproaches: AttackApproachResolution[] = [];
  private lockedSelectedApproach: AttackApproachResolution | null = null;
  private lockedSpellHex: HexCoord | null = null;
  private inspectMode = false;
  private longPressTimer: number | null = null;
  private longPressTriggered = false;
  private touchDownPos: { x: number; y: number } | null = null;
  private touchMoved = false;

  private sceneScale = 1;
  private sceneOffsetX = 0;
  private sceneOffsetY = 0;
  private animTime = 0;
  private ambientAuraTimer = 0;
  private unitAnimOverrides = new Map<string, { x: number; y: number }>();
  private unitHitFx = new Map<string, UnitHitFx>();
  private unsubscribeAssets: (() => void) | null = null;

  // Bound DOM listeners
  private readonly boundPointerMove: (e: PointerEvent) => void;
  private readonly boundPointerDown: (e: PointerEvent) => void;
  private readonly boundPointerUp: (e: PointerEvent) => void;
  private readonly boundPointerCancel: (e: PointerEvent) => void;
  private readonly boundPointerLeave: () => void;
  private readonly boundContextMenu: (e: MouseEvent) => void;
  private readonly boundTicker: (ticker: { deltaMS: number }) => void;

  constructor(
    callbacks: CombatCanvasCallbacks = {},
    sprites: SpriteFactory = defaultSpriteFactory,
    graphicsQuality: GraphicsQuality = loadGraphicsQuality(),
  ) {
    this.callbacks = callbacks;
    this.sprites = sprites;
    this.graphicsQuality = graphicsQuality;
    this.effects = new EffectsManager(this.sprites, graphicsQuality);

    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundPointerCancel = this.handlePointerCancel.bind(this);
    this.boundPointerLeave = this.handlePointerLeave.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();
    this.boundTicker = (ticker) => this.tick(ticker.deltaMS / 1000);
  }

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  public setInspectMode(enabled: boolean): void {
    this.inspectMode = enabled;
    if (enabled) {
      this.clearTouchTargetLock();
    } else {
      this.clearLongPress();
    }
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    this.effects.setGraphicsQuality(quality);
    if (this.app && !this.destroyed) {
      const profile = getGraphicsQualityProfile(quality);
      this.app.renderer.resolution = Math.min(window.devicePixelRatio || 1, profile.maxDpr);
      this.handleResize();
    }
  }

  public clearTouchTargetLock(): void {
    const hadLock = Boolean(this.lockedTargetUnitId || this.lockedSpellHex);
    this.lockedTargetUnitId = null;
    this.lockedTargetHex = null;
    this.lockedApproaches = [];
    this.lockedSelectedApproach = null;
    this.lockedSpellHex = null;
    if (hadLock) {
      this.callbacks.onTouchLockChange?.(null);
      this.callbacks.onHexHover?.(null, undefined, undefined, 0, 0);
      this.redrawTacticalOverlays();
      this.redrawCursor();
    }
  }

  public async mount(container: HTMLElement): Promise<void> {
    if (this.destroyed || this.mounted || this.mounting) return;
    this.mounting = true;
    this.hostEl = container;
    const w = Math.max(1, container.clientWidth || SCENE_W);
    const h = Math.max(1, container.clientHeight || SCENE_H);

    const profile = getGraphicsQualityProfile(this.graphicsQuality);
    const app = new Application();
    await app.init({
      width: w,
      height: h,
      background: 0x070910,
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

    this.backdropSprite.anchor.set(0.5);
    this.unitLayer.sortableChildren = true;
    this.sceneRoot.addChild(this.hexGridGraphic);
    this.sceneRoot.addChild(this.spellTargetGraphic);
    this.sceneRoot.addChild(this.overlayGraphic);
    this.sceneRoot.addChild(this.siegeLayer);
    this.sceneRoot.addChild(this.obstacleLayer);
    this.sceneRoot.addChild(this.heroLayer);
    this.sceneRoot.addChild(this.unitLayer);
    this.effects.attachTo(this.sceneRoot, this.topOverlay);
    this.sceneRoot.addChild(this.topOverlay);
    this.sceneRoot.addChild(this.cursorGraphic);

    app.stage.addChild(this.backdropSprite);
    app.stage.addChild(this.sceneRoot);
    this.updateSceneFit(w, h);
    this.drawBaseHexGrid();

    this.unsubscribeAssets = this.sprites.subscribeAssetLoad(() => {
      if (this.mounted && this.combat) {
        this.syncObstacles();
        this.syncHeroes();
        this.syncUnits();
      }
    });
    this.sprites.preloadAdventureAssets();

    canvas.addEventListener('pointermove', this.boundPointerMove);
    canvas.addEventListener('pointerdown', this.boundPointerDown);
    canvas.addEventListener('pointerup', this.boundPointerUp);
    canvas.addEventListener('pointercancel', this.boundPointerCancel);
    canvas.addEventListener('pointerleave', this.boundPointerLeave);
    canvas.addEventListener('contextmenu', this.boundContextMenu);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    }

    app.ticker.add(this.boundTicker);
    if (this.combat) {
      this.syncScene();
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

    // Full-bleed edge-to-edge painted battlefield backdrop (zero letterbox bars)
    const texW = Math.max(1, this.backdropSprite.texture?.width || SCENE_W);
    const texH = Math.max(1, this.backdropSprite.texture?.height || SCENE_H);
    const coverScale = Math.max(this.viewW / texW, this.viewH / texH);
    this.backdropSprite.width = texW * coverScale;
    this.backdropSprite.height = texH * coverScale;
    this.backdropSprite.position.set(this.viewW / 2, this.viewH / 2);

    // 15x11 hex grid, siege walls, and units cleanly contained inside viewport
    const scale = Math.min(this.viewW / SCENE_W, this.viewH / SCENE_H);
    this.sceneScale = Math.max(0.25, scale);
    this.sceneOffsetX = (this.viewW - SCENE_W * this.sceneScale) / 2;
    this.sceneOffsetY = (this.viewH - SCENE_H * this.sceneScale) / 2;
    this.sceneRoot.scale.set(this.sceneScale);
    this.sceneRoot.position.set(this.sceneOffsetX, this.sceneOffsetY);
  }

  // ---------------------------------------------------------------------------
  // Public State Sync & Combat Animations
  // ---------------------------------------------------------------------------

  public updateState(combat: CombatState, options: CombatUpdateOptions = {}): void {
    const prevActiveUnitId = this.combat?.activeUnitId;
    const prevPhase = this.combat?.phase;
    const prevSpellId = this.spellPreview?.spellId ?? null;
    const nextSpellId = options.spellPreview?.spellId ?? null;

    this.combat = combat;
    this.reachableSet = new Set((options.reachableHexes ?? []).map(hexKey));
    this.spellPreview = options.spellPreview ?? null;
    this.validSpellHexes = options.validSpellHexes ?? [];
    this.validSpellUnitIdSet = new Set(options.validSpellUnitIds ?? []);
    this.activeUnitCanShootOverride = options.activeUnitCanShoot;
    this.rangedPenaltyFn = options.rangedPenaltyAtHex;

    if (
      prevActiveUnitId !== combat.activeUnitId ||
      prevPhase !== combat.phase ||
      combat.phase !== 'active' ||
      prevSpellId !== nextSpellId
    ) {
      this.clearTouchTargetLock();
    }

    if (this.mounted) {
      this.syncScene();
    }
  }

  public showFloatingDamage(hex: HexCoord, text: string, color = '#f87171'): void {
    const p = hexToPixel(hex);
    this.effects.spawnFloatingText(p.x, p.y - 44, text, color, 20);
  }

  public showMoraleLuckBadge(hex: HexCoord, kind: BadgeBurstKind): void {
    const p = hexToPixel(hex);
    this.effects.spawnBadgeBurst(p.x, p.y - 34, kind);
  }

  public async animateMove(unitId: string, path: HexCoord[]): Promise<void> {
    if (path.length < 2) return;
    const view = this.unitViews.get(unitId);
    const tint = view?.unit.side === 'attacker' ? 0x60a5fa : 0xf87171;

    for (let i = 0; i < path.length - 1; i++) {
      if (this.destroyed) break;
      const from = hexToPixel(path[i]);
      const to = hexToPixel(path[i + 1]);
      await new Promise<void>((resolve) => {
        const startTs = performance.now();
        const duration = 125;
        const step = (now: number) => {
          if (this.destroyed) {
            resolve();
            return;
          }
          const t = Math.min(1, (now - startTs) / duration);
          const x = from.x + (to.x - from.x) * t;
          const y = from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * 10;
          this.unitAnimOverrides.set(unitId, { x, y });
          if (Math.random() < 0.4) {
            this.effects.spawnMotionTrail(x, y, tint, 0.13, 0.24);
          }
          if (t >= 1) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }
    this.unitAnimOverrides.delete(unitId);
  }

  private triggerUnitHitFxAtHex(hex: HexCoord, tint = 0xffb4b4, shakeAmp = 6): void {
    const victim = this.findUnitAtHex(hex);
    if (!victim) return;
    this.unitHitFx.set(victim.id, {
      timer: 0.26,
      duration: 0.26,
      tint,
      shakeAmp,
    });
  }

  public async animateMeleeAttack(
    attackerId: string,
    targetHex: HexCoord,
    damage?: number,
    killed?: number,
  ): Promise<void> {
    const view = this.unitViews.get(attackerId);
    const targetPt = hexToPixel(targetHex);

    if (view) {
      const startX = view.baseX;
      const startY = view.baseY;
      const lungeX = startX + (targetPt.x - startX) * 0.45;
      const lungeY = startY + (targetPt.y - startY) * 0.45;

      await new Promise<void>((resolve) => {
        const startTs = performance.now();
        const dur = 260;
        let hitSpawned = false;
        const step = (now: number) => {
          if (this.destroyed) {
            resolve();
            return;
          }
          const t = Math.min(1, (now - startTs) / dur);
          // Snappy ease-out lunge into ease-in recoil
          const k = t < 0.46 ? Math.sin((t / 0.46) * (Math.PI / 2)) : Math.cos(((t - 0.46) / 0.54) * (Math.PI / 2));
          this.unitAnimOverrides.set(attackerId, {
            x: startX + (lungeX - startX) * k,
            y: startY + (lungeY - startY) * k,
          });
          if (!hitSpawned && t >= 0.45) {
            hitSpawned = true;
            this.triggerUnitHitFxAtHex(targetHex, 0xff9999, 7.5);
            this.effects.spawnSlashHit(targetPt.x, targetPt.y - 16, 0xfef08a);
            if (damage !== undefined) {
              const suffix = killed && killed > 0 ? ` (-${killed})` : '';
              this.showFloatingDamage(targetHex, `-${damage}${suffix}`, '#fca5a5');
            }
          }
          if (t >= 1) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      this.unitAnimOverrides.delete(attackerId);
    } else {
      this.triggerUnitHitFxAtHex(targetHex, 0xff9999, 7);
      this.effects.spawnSlashHit(targetPt.x, targetPt.y - 16);
    }
  }

  public async animateRangedAttack(
    attackerId: string,
    targetHex: HexCoord,
    style: ProjectileStyle = 'arrow',
    damage?: number,
    killed?: number,
  ): Promise<void> {
    const view = this.unitViews.get(attackerId);
    const from = view ? { x: view.baseX, y: view.baseY - 32 } : { x: 200, y: 360 };
    const to = hexToPixel(targetHex);
    await this.effects.spawnProjectile(from, { x: to.x, y: to.y - 24 }, style, 320);

    const flashTint =
      style === 'death'
        ? 0x86efac
        : style === 'fire'
          ? 0xfdba74
          : style === 'holy'
            ? 0xfef08a
            : 0xffaaaa;
    this.triggerUnitHitFxAtHex(targetHex, flashTint, 6.5);

    if (style === 'death') {
      this.effects.spawnDeathCloud(to.x, to.y - 14);
    } else if (style === 'fire') {
      this.effects.spawnFireball(to.x, to.y - 14, 48);
    } else {
      this.effects.spawnSlashHit(to.x, to.y - 18, style === 'holy' ? 0xfde047 : 0xe2e8f0);
    }
    if (damage !== undefined) {
      const suffix = killed && killed > 0 ? ` (-${killed})` : '';
      this.showFloatingDamage(targetHex, `-${damage}${suffix}`, '#fca5a5');
    }
  }

  public async animateSpellCast(
    spellId: SpellId,
    targetHexes: HexCoord[],
    casterSide: CombatSide = 'attacker',
  ): Promise<void> {
    const pts = targetHexes.map((h) => {
      const p = hexToPixel(h);
      return { x: p.x, y: p.y - 14 };
    });
    if (pts.length === 0) return;

    const castingHeroView = this.heroViews.get(casterSide);
    if (castingHeroView) {
      castingHeroView.castTimer = 0.62;
    }

    const origin =
      casterSide === 'attacker' ? { x: 112, y: 268 } : { x: SCENE_W - 112, y: 268 };

    const flashAllTargets = (tint: number, shake: number) => {
      for (const h of targetHexes) this.triggerUnitHitFxAtHex(h, tint, shake);
    };

    if (spellId === 'chain_lightning' || spellId === 'lightning_bolt') {
      flashAllTargets(0x7dd3fc, 7);
      this.effects.spawnChainLightning([origin, ...pts]);
      await new Promise((r) => setTimeout(r, 340));
    } else if (
      spellId === 'fireball' ||
      spellId === 'inferno' ||
      spellId === 'armageddon' ||
      spellId === 'meteor_shower'
    ) {
      await this.effects.spawnProjectile(origin, pts[0], 'fire', 280);
      flashAllTargets(0xfb923c, 8);
      for (const pt of pts) this.effects.spawnFireball(pt.x, pt.y, 72);
    } else if (spellId === 'implosion') {
      flashAllTargets(0xc084fc, 9);
      this.effects.spawnImplosion(pts[0].x, pts[0].y);
      await new Promise((r) => setTimeout(r, 380));
    } else if (spellId === 'ice_bolt' || spellId === 'frost_ring') {
      await this.effects.spawnProjectile(origin, pts[0], 'ice', 260);
      flashAllTargets(0xbae6fd, 6);
      for (const pt of pts) this.effects.spawnIceBurst(pt.x, pt.y);
    } else if (spellId === 'resurrection' || spellId === 'animate_dead') {
      flashAllTargets(0xfef08a, 0);
      for (const pt of pts) this.effects.spawnResurrectionBeam(pt.x, pt.y);
      await new Promise((r) => setTimeout(r, 420));
    } else if (spellId === 'death_ripple' || spellId === 'destroy_undead') {
      flashAllTargets(0x4ade80, 6);
      for (const pt of pts) this.effects.spawnDeathCloud(pt.x, pt.y);
      await new Promise((r) => setTimeout(r, 360));
    } else if (spellId === 'cure' || spellId === 'bless' || spellId === 'prayer') {
      flashAllTargets(0xfef9c3, 0);
      for (const pt of pts) this.effects.spawnHealingSparkles(pt.x, pt.y);
      await new Promise((r) => setTimeout(r, 320));
    } else {
      flashAllTargets(0x67e8f9, 0);
      for (const pt of pts) this.effects.spawnBuffAura(pt.x, pt.y, 0x38bdf8);
      await new Promise((r) => setTimeout(r, 280));
    }
  }

  public async animateCatapultShot(wallHex: HexCoord, destroyed = false): Promise<void> {
    const from = { x: 112, y: 525 };
    const to = hexToPixel(wallHex);
    await this.effects.spawnProjectile(from, { x: to.x, y: to.y - 16 }, 'boulder', 480);
    this.effects.spawnCatapultDebris(to.x, to.y - 12);
    this.showFloatingDamage(wallHex, destroyed ? 'BREACHED!' : 'CRACKED!', '#fb923c');
  }

  public async animateTowerShot(
    towerHex: HexCoord,
    targetHex: HexCoord,
    damage?: number,
  ): Promise<void> {
    const from = hexToPixel(towerHex);
    const to = hexToPixel(targetHex);
    await this.effects.spawnProjectile(
      { x: from.x, y: from.y - 44 },
      { x: to.x, y: to.y - 20 },
      'arrow',
      300,
    );
    this.effects.spawnSlashHit(to.x, to.y - 18, 0xfef08a);
    if (damage !== undefined) {
      this.showFloatingDamage(targetHex, `-${damage}`, '#fca5a5');
    }
  }

  public async animateUnitDeath(unitId: string): Promise<void> {
    const view = this.unitViews.get(unitId);
    if (!view) return;
    const isUndead =
      Boolean(CREATURES[view.unit.creatureId]?.abilities.includes('undead')) ||
      view.unit.creatureId.includes('skeleton') ||
      view.unit.creatureId.includes('zombie') ||
      view.unit.creatureId.includes('walking_dead') ||
      view.unit.creatureId.includes('wight') ||
      view.unit.creatureId.includes('wraith') ||
      view.unit.creatureId.includes('vampire') ||
      view.unit.creatureId.includes('lich') ||
      view.unit.creatureId.includes('bone_dragon') ||
      view.unit.creatureId.includes('ghost_dragon') ||
      view.unit.creatureId.includes('knight');

    // Ember / spectral ash dissolve burst
    this.effects.spawnBuffAura(
      view.baseX,
      view.baseY - 22,
      isUndead ? 0x4ade80 : 0xfb923c,
    );

    await new Promise<void>((resolve) => {
      const startTs = performance.now();
      const dur = 420;
      const startScaleY = Math.abs(view.sprite.scale.y);
      const step = (now: number) => {
        if (this.destroyed) {
          resolve();
          return;
        }
        const t = Math.min(1, (now - startTs) / dur);
        view.container.alpha = 1 - t;
        view.sprite.tint = isUndead ? 0x67e8f9 : 0xfca5a5;
        view.sprite.scale.y = Math.max(0.08, startScaleY * (1 - t * 0.45));
        if (Math.random() < 0.35) {
          this.effects.spawnMotionTrail(
            view.baseX + (Math.random() - 0.5) * 34,
            view.baseY - 12 - Math.random() * 44,
            isUndead ? 0x34d399 : 0xf97316,
            0.12,
            0.35,
          );
        }
        if (t >= 1) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  // ---------------------------------------------------------------------------
  // Scene Synchronization & Drawing
  // ---------------------------------------------------------------------------

  private drawHexPolygon(g: Graphics, cx: number, cy: number, radius = HEX_RADIUS - 1.5): void {
    const pts: number[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 180) * (60 * i - 30);
      pts.push(cx + radius * Math.cos(ang), cy + radius * Math.sin(ang));
    }
    g.poly(pts);
  }

  private drawBaseHexGrid(): void {
    this.hexGridGraphic.clear();
    for (let row = 0; row < COMBAT_GRID_ROWS; row++) {
      for (let col = 0; col < COMBAT_GRID_COLS; col++) {
        const { x, y } = hexToPixel({ col, row });
        this.drawHexPolygon(this.hexGridGraphic, x, y, HEX_RADIUS - 1);
        this.hexGridGraphic
          .fill({ color: 0x070a12, alpha: 0.08 })
          .stroke({ width: 1.15, color: 0xd4af37, alpha: 0.22 });
      }
    }
  }

  private resolveArenaAssetUrl(combat: CombatState): string | null {
    if (combat.siege) {
      const f = combat.siege.townFaction;
      if (isCustomFaction(f)) {
        const customUrl = this.sprites.getCombatArenaUrl(`arena_siege_${f}`);
        if (customUrl) return customUrl;
      }
      const eff = isCoreFaction(f) ? f : getFactionMeta(f).visualTemplate ?? 'castle';
      switch (eff) {
        case 'necropolis':
          return this.sprites.getCombatArenaUrl('arena_siege_necropolis');
        case 'rampart':
          return this.sprites.getCombatArenaUrl('arena_rampart_forest');
        case 'tower':
          return this.sprites.getCombatArenaUrl('arena_tower_snow');
        case 'inferno':
          return this.sprites.getCombatArenaUrl('arena_inferno_lava');
        default:
          return this.sprites.getCombatArenaUrl('arena_siege_castle');
      }
    }
    if (combat.terrain === 'water') return null;
    if (combat.terrain === 'lava') {
      return this.sprites.getCombatArenaUrl('arena_inferno_lava');
    }
    if (combat.terrain === 'snow') {
      return this.sprites.getCombatArenaUrl('arena_tower_snow');
    }
    if (combat.terrain === 'grass') {
      return this.sprites.getCombatArenaUrl('arena_rampart_forest');
    }
    if (combat.terrain === 'subterranean' || combat.terrain === 'rock') {
      return this.sprites.getCombatArenaUrl('arena_underground');
    }
    if (combat.terrain === 'dirt' || combat.terrain === 'swamp') {
      return this.sprites.getCombatArenaUrl('arena_cursed');
    }
    return this.sprites.getCombatArenaUrl('arena_grass');
  }

  private syncScene(): void {
    if (!this.combat) return;
    const combat = this.combat;

    const isNecroSiege = combat.siege?.townFaction === 'necropolis';
    const theme = getBackdropTheme(combat.terrain, isNecroSiege);
    const arenaUrl = this.resolveArenaAssetUrl(combat);
    const arenaKey = arenaUrl ?? `proc:${theme}`;

    if (this.loadedArenaKey !== arenaKey) {
      this.loadedArenaKey = arenaKey;
      this.backdropSprite.texture = getCombatBackdropTexture(theme);
      this.updateSceneFit(this.viewW, this.viewH);
      if (arenaUrl) {
        const loader = arenaUrl.startsWith('data:')
          ? loadCustomArtTexture(`custom:arena:${arenaKey.slice(0, 64)}`, arenaUrl, 1536, 864)
          : loadIllustratedTexture(arenaUrl, () => getCombatBackdropTexture(theme));
        void loader.then((tex) => {
          if (this.destroyed || !this.mounted || this.loadedArenaKey !== arenaKey) return;
          if (tex !== Texture.EMPTY) {
            this.backdropSprite.texture = tex;
            this.updateSceneFit(this.viewW, this.viewH);
          }
        });
      }
    }

    const siegeFaction = combat.siege?.townFaction;
    const ambientMode =
      siegeFaction === 'necropolis'
        ? 'combat_necropolis'
        : siegeFaction === 'inferno' || combat.terrain === 'lava'
          ? 'combat_inferno'
          : siegeFaction === 'tower' || combat.terrain === 'snow'
            ? 'combat_tower'
            : siegeFaction === 'rampart' || combat.terrain === 'grass'
              ? 'combat_rampart'
              : theme === 'necropolis'
                ? 'combat_necropolis'
                : 'combat_castle';
    this.effects.setAmbientEnvironment(ambientMode, SCENE_W, SCENE_H);

    this.syncSiegeStructures();
    this.syncObstacles();
    this.syncHeroes();
    this.syncUnits();
    this.redrawSpellTargetHighlights();
    this.redrawTacticalOverlays();
    this.redrawCursor();
  }

  private syncHeroes(): void {
    const entries: Array<{ side: CombatSide; hero: HeroState | null }> = [
      { side: 'attacker', hero: this.attackerHero },
      { side: 'defender', hero: this.defenderHero },
    ];
    const shadowTex = this.sprites.getGroundShadowTexture();
    const activeSides = new Set<CombatSide>();

    for (const { side, hero } of entries) {
      if (!hero) continue;
      activeSides.add(side);
      const isAtk = side === 'attacker';
      const baseX = isAtk ? 78 : SCENE_W - 78;
      const baseY = 398;
      const accentColor = isAtk ? 0x3b82f6 : 0xef4444;
      const idleRes = this.sprites.getHeroBattleSpriteTexture(hero.faction, 'idle');

      let view = this.heroViews.get(side);
      if (!view) {
        const container = new Container();
        container.eventMode = 'static';
        container.cursor = 'pointer';

        const shadow = new Sprite(shadowTex);
        shadow.anchor.set(0.5);
        shadow.scale.set(0.86, 0.42);
        shadow.alpha = 0.58;
        shadow.position.set(0, 6);

        const aura = new Graphics();

        const sprite = new Sprite(idleRes.texture);
        sprite.anchor.set(0.5, 0.96);

        const pillBg = new Graphics();
        const pillText = new Text({
          text: '',
          style: new TextStyle({
            fontFamily: 'Cinzel, Georgia, serif',
            fontSize: 11,
            fontWeight: 'bold',
            fill: 0xfef3c7,
          }),
        });
        pillText.anchor.set(0.5, 0.5);
        pillText.position.set(0, 22);

        container.addChild(shadow, aura, sprite, pillBg, pillText);
        container.position.set(baseX, baseY);

        container.on('pointerover', (e) => {
          const v = this.heroViews.get(side);
          if (!v) return;
          v.hovered = true;
          this.callbacks.onHeroHover?.(
            side,
            v.hero,
            e.global?.x ?? 0,
            e.global?.y ?? 0,
          );
        });
        container.on('pointerout', () => {
          const v = this.heroViews.get(side);
          if (!v) return;
          v.hovered = false;
          this.callbacks.onHeroHover?.(side, null);
        });
        container.on('pointertap', () => {
          const v = this.heroViews.get(side);
          if (!v) return;
          this.callbacks.onHeroClick?.(side, v.hero);
        });

        this.heroLayer.addChild(container);
        view = {
          side,
          container,
          shadow,
          aura,
          sprite,
          pillBg,
          pillText,
          baseX,
          baseY,
          baseScale: 0.62,
          castTimer: 0,
          hovered: false,
          hero,
        };
        this.heroViews.set(side, view);
      }

      view.hero = hero;
      view.baseX = baseX;
      view.baseY = baseY;
      view.container.position.set(baseX, baseY);

      const pose = view.castTimer > 0 ? 'cast' : 'idle';
      const poseRes = this.sprites.getHeroBattleSpriteTexture(hero.faction, pose);
      if (view.sprite.texture !== poseRes.texture) {
        view.sprite.texture = poseRes.texture;
      }
      view.sprite.visible = poseRes.isIllustrated;

      const label = `Lv.${hero.level} ${hero.name}`;
      if (view.pillText.text !== label) {
        view.pillText.text = label;
      }
      const pw = Math.min(134, Math.max(76, view.pillText.width + 14));
      view.pillBg
        .clear()
        .roundRect(-pw / 2, 12, pw, 20, 6)
        .fill({ color: isAtk ? 0x0f172a : 0x2a0a0a, alpha: 0.88 })
        .stroke({ color: accentColor, width: 1.5, alpha: 0.9 });
    }

    for (const [side, view] of Array.from(this.heroViews.entries())) {
      if (!activeSides.has(side)) {
        view.container.destroy({ children: true });
        this.heroViews.delete(side);
      }
    }
  }

  private syncSiegeStructures(): void {
    this.siegeLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (!this.combat?.siege) return;
    const siege = this.combat.siege;
    const fac = siege.townFaction;
    const isNecro = fac === 'necropolis';
    const wallColor = isNecro
      ? 0x3b334a
      : fac === 'inferno'
        ? 0x382428
        : fac === 'tower'
          ? 0xe2e8f0
          : fac === 'rampart'
            ? 0xcbd5c0
            : 0xd6cfc2;
    const wallEdge = isNecro || fac === 'inferno' ? 0x161120 : 0x57534e;
    const trimColor = isNecro
      ? 0x4ade80
      : fac === 'inferno'
        ? 0xfb923c
        : fac === 'tower'
          ? 0x38bdf8
          : 0xd4af37;
    const towerRoofColor = isNecro
      ? 0x581c87
      : fac === 'inferno'
        ? 0x991b1b
        : fac === 'tower'
          ? 0x0284c7
          : fac === 'rampart'
            ? 0x15803d
            : 0x1d4ed8;

    // 1. Moat Hexes
    if (siege.hasMoat) {
      const moatG = new Graphics();
      for (const mh of siege.moatHexes) {
        const p = hexToPixel(mh);
        this.drawHexPolygon(moatG, p.x, p.y, HEX_RADIUS - 2);
        const moatFill = isNecro
          ? 0x14532d
          : fac === 'inferno'
            ? 0x9a3412
            : fac === 'rampart'
              ? 0x166534
              : 0x0369a1;
        const moatEdge = isNecro
          ? 0x4ade80
          : fac === 'inferno'
            ? 0xfb923c
            : fac === 'rampart'
              ? 0x86efac
              : 0x7dd3fc;
        moatG.fill({ color: moatFill, alpha: 0.65 });
        moatG.stroke({ width: 2, color: moatEdge, alpha: 0.75 });
      }
      this.siegeLayer.addChild(moatG);
    }

    // 2. Destructible Castle/Necropolis Wall Sections
    const wallG = new Graphics();
    for (const section of Object.values(siege.walls)) {
      const p = hexToPixel(section.hex);
      const isGate = section.id === 'gate';

      if (section.state === 'destroyed') {
        // Smoldering rubble breach
        wallG.ellipse(p.x, p.y + 8, 22, 11).fill({ color: 0x3f3f46, alpha: 0.85 });
        wallG.circle(p.x - 10, p.y + 4, 6).fill({ color: 0x52525b });
        wallG.circle(p.x + 8, p.y + 6, 7).fill({ color: 0x27272a });
        continue;
      }

      if (isGate) {
        // Gatehouse archway & drawbridge
        wallG
          .roundRect(p.x - 24, p.y - 36, 48, 56, 6)
          .fill({ color: wallColor })
          .stroke({ width: 2.2, color: wallEdge });

        if (siege.drawbridgeOpen) {
          // Lowered wooden drawbridge extending across moat
          wallG
            .rect(p.x - 58, p.y - 12, 46, 26)
            .fill({ color: 0x78350f })
            .stroke({ width: 2, color: 0x291306 });
        } else {
          // Closed iron portcullis
          wallG
            .roundRect(p.x - 14, p.y - 18, 28, 36, 4)
            .fill({ color: 0x18181b })
            .stroke({ width: 2, color: trimColor });
        }
      } else {
        // Fortified stone wall bastion
        wallG
          .roundRect(p.x - 22, p.y - 34, 44, 52, 4)
          .fill({ color: wallColor })
          .stroke({ width: 2.2, color: wallEdge });
        // Battlement merlons
        wallG.rect(p.x - 22, p.y - 42, 12, 10).fill({ color: wallColor }).stroke({ width: 1.5, color: wallEdge });
        wallG.rect(p.x - 6, p.y - 42, 12, 10).fill({ color: wallColor }).stroke({ width: 1.5, color: wallEdge });
        wallG.rect(p.x + 10, p.y - 42, 12, 10).fill({ color: wallColor }).stroke({ width: 1.5, color: wallEdge });
      }

      if (section.state === 'damaged') {
        // Dramatic jagged structural cracks
        wallG
          .moveTo(p.x - 10, p.y - 26)
          .lineTo(p.x + 2, p.y - 10)
          .lineTo(p.x - 6, p.y + 4)
          .lineTo(p.x + 9, p.y + 14)
          .stroke({ width: 2.6, color: 0x09090b });
      }
    }
    this.siegeLayer.addChild(wallG);

    // 3. Arrow Towers (Keep, Upper, Lower)
    for (const tower of siege.arrowTowers) {
      const p = hexToPixel(tower.hex);
      const tg = new Graphics();
      if (tower.alive) {
        tg.roundRect(p.x - 18, p.y - 54, 36, 68, 4)
          .fill({ color: wallColor })
          .stroke({ width: 2.2, color: wallEdge });
        // Conical roof
        tg.poly([p.x - 22, p.y - 54, p.x, p.y - 82, p.x + 22, p.y - 54])
          .fill({ color: towerRoofColor })
          .stroke({ width: 2, color: wallEdge });
        tg.circle(p.x, p.y - 36, 4.5).fill({ color: trimColor });
      } else {
        tg.ellipse(p.x, p.y + 4, 20, 10).fill({ color: 0x27272a, alpha: 0.85 });
      }
      this.siegeLayer.addChild(tg);
    }

    // 4. Attacker Siege Catapult
    if (siege.catapultAlive) {
      const cat = new Graphics();
      const cx = 104;
      const cy = 532;
      cat.roundRect(cx - 28, cy - 8, 56, 18, 4).fill({ color: 0x78350f }).stroke({ width: 2, color: 0x1c1917 });
      cat.circle(cx - 18, cy + 12, 10).fill({ color: 0x451a03 }).stroke({ width: 2, color: 0x1c1917 });
      cat.circle(cx + 18, cy + 12, 10).fill({ color: 0x451a03 }).stroke({ width: 2, color: 0x1c1917 });
      cat.moveTo(cx - 8, cy - 6).lineTo(cx + 22, cy - 38).stroke({ width: 5, color: 0x92400e });
      cat.circle(cx + 24, cy - 40, 7).fill({ color: 0x78716c }).stroke({ width: 1.5, color: 0x1c1917 });
      this.siegeLayer.addChild(cat);
    }
  }

  private syncObstacles(): void {
    this.obstacleLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (!this.combat) return;

    const terrain = this.combat.terrain;
    const shadowTex = this.sprites.getGroundShadowTexture();
    this.obstacleLayer.sortableChildren = true;

    for (const obs of this.combat.obstacles) {
      if (obs.kind === 'tree' || obs.kind === 'rock') {
        const obsTerrain =
          this.combat.siege?.townFaction === 'necropolis' && terrain === 'grass'
            ? 'dirt'
            : this.combat.siege?.townFaction === 'inferno'
              ? 'lava'
              : this.combat.siege?.townFaction === 'tower'
                ? 'snow'
                : terrain;
        const firstHex = obs.hexes[0] ?? { col: 0, row: 0 };
        const assetKey = this.sprites.getObstacleAssetKey(
          obs.kind === 'tree' ? 'forest' : 'mountain',
          obsTerrain,
          firstHex.col * 13 + firstHex.row * 7,
        );
        const fallback = () =>
          this.sprites.getObstacleTexture(
            obs.kind === 'tree' ? 'forest' : 'mountain',
            0,
            obsTerrain,
          );
        const resolved = this.sprites.getIllustratedObjectTexture(assetKey, fallback);

        for (const h of obs.hexes) {
          const p = hexToPixel(h);
          const sz = obs.kind === 'tree' ? 98 : 88;

          const shadow = new Sprite(shadowTex);
          shadow.anchor.set(0.5);
          shadow.position.set(p.x, p.y + 8);
          shadow.width = sz * 0.68;
          shadow.height = sz * 0.25;
          shadow.alpha = 0.62;
          shadow.zIndex = Math.round(p.y * 10) - 2;
          this.obstacleLayer.addChild(shadow);

          const sp = new Sprite(resolved.texture);
          sp.anchor.set(0.5, 0.86);
          sp.position.set(p.x, p.y + 14);
          sp.width = sz;
          sp.height = sz;
          sp.zIndex = Math.round(p.y * 10);
          this.obstacleLayer.addChild(sp);
        }
        continue;
      }

      // Magical tactical combat spell obstacles (Fire Wall, Force Field, Quicksand, Land Mines)
      const g = new Graphics();
      for (const h of obs.hexes) {
        const p = hexToPixel(h);
        if (obs.kind === 'fire_wall') {
          this.drawHexPolygon(g, p.x, p.y, HEX_RADIUS - 3);
          g.fill({ color: 0xf97316, alpha: 0.55 }).stroke({ width: 2, color: 0xfef08a });
        } else if (obs.kind === 'force_field') {
          this.drawHexPolygon(g, p.x, p.y, HEX_RADIUS - 3);
          g.fill({ color: 0x38bdf8, alpha: 0.45 }).stroke({ width: 2.5, color: 0xe0f2fe });
        } else if (obs.kind === 'quicksand') {
          g.ellipse(p.x, p.y + 4, 24, 14).fill({ color: 0x92400e, alpha: 0.55 });
        } else if (obs.kind === 'land_mine') {
          g.circle(p.x, p.y, 10).fill({ color: 0xef4444, alpha: 0.5 }).stroke({ width: 1.5, color: 0xfef08a });
        }
      }
      this.obstacleLayer.addChild(g);
    }
  }

  private computeUnitTargetHeight(unit: CombatUnit): number {
    const cid = unit.creatureId;
    if (cid.includes('dragon')) return 156;
    if (cid === 'titan' || cid === 'giant') return 150;
    if (cid === 'arch_devil' || cid === 'dendroid_soldier' || cid === 'dendroid_guard') return 142;
    if (cid === 'angel' || cid === 'archangel') return 138;
    if (unit.tailHex) return 138;
    if (
      cid === 'devil' ||
      cid === 'pit_lord' ||
      cid === 'pit_fiend' ||
      cid === 'efreet_sultan' ||
      cid === 'efreeti' ||
      cid === 'naga_queen' ||
      cid === 'naga' ||
      cid === 'master_genie' ||
      cid === 'genie' ||
      cid === 'arch_mage' ||
      cid === 'mage' ||
      cid === 'iron_golem' ||
      cid === 'stone_golem' ||
      cid === 'crusader' ||
      cid === 'swordsman' ||
      cid === 'vampire_lord' ||
      cid === 'power_lich' ||
      cid === 'lich'
    ) {
      return 124;
    }
    if (cid === 'imp' || cid === 'familiar' || cid === 'gremlin' || cid === 'master_gremlin') {
      return 98;
    }
    return 112;
  }

  private syncUnits(): void {
    if (!this.combat) return;
    const aliveIds = new Set<string>();
    const shadowTex = this.sprites.getGroundShadowTexture();

    for (const unit of this.combat.units) {
      if (unit.count <= 0) continue;
      aliveIds.add(unit.id);

      const headPx = hexToPixel(unit.hex);
      const tailPx = unit.tailHex ? hexToPixel(unit.tailHex) : null;
      const cx = tailPx ? (headPx.x + tailPx.x) / 2 : headPx.x;
      const cy = tailPx ? (headPx.y + tailPx.y) / 2 : headPx.y;

      const resolved = this.sprites.getIllustratedCreatureSpriteTexture(
        unit.creatureId,
        unit.facing,
      );
      const tex = resolved.texture;
      const targetH = this.computeUnitTargetHeight(unit);
      const texH = Math.max(32, tex.height || 256);
      const baseScale = resolved.isIllustrated ? targetH / texH : 0.42;

      let view = this.unitViews.get(unit.id);

      if (!view) {
        const container = new Container();
        const shadow = new Sprite(shadowTex);
        shadow.anchor.set(0.5);
        const aura = new Graphics();
        const sprite = new Sprite(tex);
        sprite.anchor.set(0.5, 0.88);

        const hpBar = new Graphics();
        const pillBg = new Graphics();
        const pillText = new Text({
          text: String(unit.count),
          style: new TextStyle({
            fontFamily: 'Inter, sans-serif',
            fontSize: 12,
            fontWeight: '800',
            fill: '#fef9c3',
          }),
        });
        pillText.anchor.set(0.5);

        container.addChild(shadow);
        container.addChild(aura);
        container.addChild(sprite);
        container.addChild(hpBar);
        container.addChild(pillBg);
        container.addChild(pillText);
        this.unitLayer.addChild(container);

        const cid = unit.creatureId;
        const isFlyer =
          Boolean(CREATURES[cid]?.abilities.includes('flying')) ||
          cid.includes('angel') ||
          cid.includes('griffin') ||
          cid.includes('dragon') ||
          cid.includes('wight') ||
          cid.includes('wraith') ||
          cid === 'vampire_lord';

        view = {
          container,
          shadow,
          sprite,
          aura,
          hpBar,
          pillBg,
          pillText,
          baseX: cx,
          baseY: cy,
          baseScale,
          isIllustrated: resolved.isIllustrated,
          isFlyer,
          unit,
        };
        this.unitViews.set(unit.id, view);
      } else {
        const cid = unit.creatureId;
        view.unit = unit;
        if (view.sprite.texture !== tex) view.sprite.texture = tex;
        view.baseX = cx;
        view.baseY = cy;
        view.baseScale = baseScale;
        view.isIllustrated = resolved.isIllustrated;
        view.isFlyer =
          Boolean(CREATURES[cid]?.abilities.includes('flying')) ||
          cid.includes('angel') ||
          cid.includes('griffin') ||
          cid.includes('dragon') ||
          cid.includes('wight') ||
          cid.includes('wraith') ||
          cid === 'vampire_lord';
      }

      const signX = view.isIllustrated && unit.facing === 'left' ? -1 : 1;
      view.sprite.scale.set(signX * view.baseScale, view.baseScale);

      // Soft grounded elliptical shadow beneath every combat monster
      const shadowW = tailPx ? 104 : 62;
      const shadowH = tailPx ? 30 : 22;
      view.shadow.position.set(0, 6);
      view.shadow.width = shadowW;
      view.shadow.height = shadowH;
      view.shadow.alpha = 0.68;

      view.container.alpha = unit.isClone ? 0.72 : 1;
      view.container.position.set(cx, cy);
      view.container.zIndex = Math.round(cy * 10) + (unit.id === this.combat.activeUnitId ? 5 : 0);

      // Draw buff/debuff + active spotlight + valid spell target aura ring
      view.aura.clear();
      const isActive = unit.id === this.combat.activeUnitId;
      const isSpellTarget = this.validSpellUnitIdSet.has(unit.id);
      const hasBuff = unit.statusEffects.some((s) => POSITIVE_STATUSES.has(s.type));
      const hasDebuff = unit.statusEffects.some((s) => !POSITIVE_STATUSES.has(s.type));
      const rx = tailPx ? 48 : 28;
      const ry = 13;

      if (isActive) {
        view.aura
          .ellipse(0, 6, rx + 5, ry + 3)
          .fill({ color: 0xfde047, alpha: 0.24 })
          .stroke({ width: 3, color: 0xfde047, alpha: 0.95 });
      }
      if (isSpellTarget) {
        view.aura
          .ellipse(0, 6, rx + 7, ry + 4)
          .fill({ color: 0x38bdf8, alpha: 0.2 })
          .stroke({ width: 2.6, color: 0x67e8f9, alpha: 0.96 });
      }
      if (hasBuff) {
        view.aura.ellipse(0, 6, rx, ry).stroke({ width: 2.4, color: 0x38bdf8, alpha: 0.9 });
      }
      if (hasDebuff) {
        view.aura.ellipse(0, 6, rx - 3, ry - 2).stroke({ width: 2.2, color: 0xc084fc, alpha: 0.9 });
      }

      // Sleek concept-art Unit HP Micro-Bar beneath each creature
      const hpRatio = Math.max(0, Math.min(1, unit.currentHp / Math.max(1, unit.maxHp)));
      const barW = tailPx ? 54 : 38;
      const barH = 5;
      const barX = -barW / 2;
      const barY = 18;
      const barColor =
        unit.side === 'attacker'
          ? hpRatio > 0.45
            ? 0x4ade80
            : 0xfacc15
          : hpRatio > 0.45
            ? 0xef4444
            : 0xf97316;
      view.hpBar.clear();
      view.hpBar
        .roundRect(barX - 1, barY - 1, barW + 2, barH + 2, 2.5)
        .fill({ color: 0x090b12, alpha: 0.92 })
        .stroke({ width: 1, color: 0x8f7438, alpha: 0.72 });
      if (hpRatio > 0) {
        view.hpBar
          .roundRect(barX, barY, Math.max(3, barW * hpRatio), barH, 2)
          .fill({ color: barColor, alpha: 0.95 });
      }

      // Gilded stack count pill badge
      const countStr = String(unit.count);
      view.pillText.text = countStr;
      const pillW = Math.max(28, countStr.length * 8.5 + 12);
      const pillH = 18;
      const pillX = unit.side === 'attacker' ? -rx * 0.62 - pillW / 2 : rx * 0.62 - pillW / 2;
      const pillY = 1;

      view.pillBg.clear();
      view.pillBg
        .roundRect(pillX, pillY, pillW, pillH, 6)
        .fill({ color: unit.side === 'attacker' ? 0x172554 : 0x450a0a, alpha: 0.95 })
        .stroke({ width: 1.6, color: isActive ? 0xfde047 : 0xd4af37, alpha: 0.95 });
      view.pillText.position.set(pillX + pillW / 2, pillY + pillH / 2);
    }

    for (const [id, view] of this.unitViews.entries()) {
      if (!aliveIds.has(id)) {
        view.container.destroy({ children: true });
        this.unitViews.delete(id);
      }
    }
  }

  private redrawSpellTargetHighlights(): void {
    this.spellTargetGraphic.clear();
    if (!this.combat || !this.spellPreview) return;

    // Highlight every valid spell target hex in luminous arcane cyan/gold
    for (const h of this.validSpellHexes) {
      const p = hexToPixel(h);
      this.drawHexPolygon(this.spellTargetGraphic, p.x, p.y, HEX_RADIUS - 2);
      this.spellTargetGraphic
        .fill({ color: 0x38bdf8, alpha: 0.18 })
        .stroke({ width: 1.9, color: 0x67e8f9, alpha: 0.82 });
    }
  }

  private redrawTacticalOverlays(): void {
    this.overlayGraphic.clear();
    if (!this.combat) return;

    // 1. Reachable movement hexes
    for (const key of this.reachableSet) {
      const [cStr, rStr] = key.split(',');
      const p = hexToPixel({ col: Number(cStr), row: Number(rStr) });
      this.drawHexPolygon(this.overlayGraphic, p.x, p.y, HEX_RADIUS - 2);
      this.overlayGraphic
        .fill({ color: 0x4ade80, alpha: 0.16 })
        .stroke({ width: 1.4, color: 0x86efac, alpha: 0.42 });
    }

    // 2. Spell AoE preview when casting
    if (this.spellPreview && this.hoveredHex) {
      const sp = this.spellPreview;
      let previewHexes: HexCoord[] = [];
      if (sp.targetType === 'hex_area_1' || sp.aoeRadius === 1) {
        previewHexes = [this.hoveredHex, ...getHexNeighbors(this.hoveredHex)];
      } else if (sp.targetType === 'hex_area_2' || sp.aoeRadius === 2) {
        for (let r = 0; r < COMBAT_GRID_ROWS; r++) {
          for (let c = 0; c < COMBAT_GRID_COLS; c++) {
            const h = { col: c, row: r };
            if (hexDistance(this.hoveredHex, h) <= 2) previewHexes.push(h);
          }
        }
      } else if (sp.targetType === 'all_enemies' || sp.targetType === 'all_allies' || sp.targetType === 'all_units') {
        const active = this.combat.units.find((u) => u.id === this.combat?.activeUnitId);
        const side = active?.side ?? 'attacker';
        previewHexes = this.combat.units
          .filter((u) => {
            if (u.count <= 0) return false;
            if (sp.targetType === 'all_units') return true;
            return sp.targetType === 'all_allies' ? u.side === side : u.side !== side;
          })
          .map((u) => u.hex);
      } else {
        previewHexes = [this.hoveredHex];
      }

      for (const h of previewHexes) {
        const p = hexToPixel(h);
        this.drawHexPolygon(this.overlayGraphic, p.x, p.y, HEX_RADIUS - 2);
        this.overlayGraphic
          .fill({ color: 0xa855f7, alpha: 0.3 })
          .stroke({ width: 2.2, color: 0xe9d5ff, alpha: 0.88 });
      }
    }

    // 3. Hovered hex & 1-hex / 2-hex landing ghost highlight
    if (this.hoveredHex) {
      const p = hexToPixel(this.hoveredHex);
      this.drawHexPolygon(this.overlayGraphic, p.x, p.y, HEX_RADIUS - 1.5);
      this.overlayGraphic.stroke({ width: 2.4, color: 0xfef08a, alpha: 0.86 });
    }
    if (this.hoveredLandingHexes.length > 0) {
      for (const lh of this.hoveredLandingHexes) {
        const lp = hexToPixel(lh);
        this.drawHexPolygon(this.overlayGraphic, lp.x, lp.y, HEX_RADIUS - 2);
        this.overlayGraphic
          .fill({ color: 0xfacc15, alpha: 0.24 })
          .stroke({ width: 2.2, color: 0xfef08a, alpha: 0.92 });
      }
    } else if (this.hoveredApproachHex) {
      const ap = hexToPixel(this.hoveredApproachHex);
      this.drawHexPolygon(this.overlayGraphic, ap.x, ap.y, HEX_RADIUS - 2);
      this.overlayGraphic
        .fill({ color: 0xfacc15, alpha: 0.28 })
        .stroke({ width: 2.2, color: 0xfef08a, alpha: 0.95 });
    }

    // 4. Touch target-lock ring & clickable melee attack-angle chevrons
    if (this.lockedTargetHex) {
      const tp = hexToPixel(this.lockedTargetHex);
      this.drawHexPolygon(this.overlayGraphic, tp.x, tp.y, HEX_RADIUS - 1);
      this.overlayGraphic
        .fill({ color: 0xef4444, alpha: 0.2 })
        .stroke({ width: 3.2, color: 0xfca5a5, alpha: 0.96 });

      for (const ap of this.lockedApproaches) {
        const isSelected =
          this.lockedSelectedApproach &&
          ap.contactHex.col === this.lockedSelectedApproach.contactHex.col &&
          ap.contactHex.row === this.lockedSelectedApproach.contactHex.row;
        const cp = hexToPixel(ap.contactHex);
        this.drawHexPolygon(this.overlayGraphic, cp.x, cp.y, HEX_RADIUS - 2.5);
        this.overlayGraphic
          .fill({ color: isSelected ? 0xf59e0b : 0xfacc15, alpha: isSelected ? 0.38 : 0.22 })
          .stroke({
            width: isSelected ? 2.8 : 2,
            color: isSelected ? 0xfef08a : 0xfde68a,
            alpha: isSelected ? 0.98 : 0.85,
          });

        // Directional chevron pointing from approach hex toward locked target hex
        const angle = Math.atan2(tp.y - cp.y, tp.x - cp.x);
        const cx = cp.x + Math.cos(angle) * 6;
        const cy = cp.y + Math.sin(angle) * 6;
        const tipX = cx + Math.cos(angle) * 10;
        const tipY = cy + Math.sin(angle) * 10;
        const wingL = {
          x: cx + Math.cos(angle + Math.PI * 0.72) * 8,
          y: cy + Math.sin(angle + Math.PI * 0.72) * 8,
        };
        const wingR = {
          x: cx + Math.cos(angle - Math.PI * 0.72) * 8,
          y: cy + Math.sin(angle - Math.PI * 0.72) * 8,
        };
        this.overlayGraphic
          .poly([tipX, tipY, wingL.x, wingL.y, wingR.x, wingR.y])
          .fill({ color: isSelected ? 0xfef9c3 : 0xfde047, alpha: 0.96 })
          .stroke({ width: 1.2, color: 0x451a03, alpha: 0.85 });
      }
    }

    // 5. Touch-locked spell target highlight
    if (this.spellPreview && this.lockedSpellHex) {
      const sp = hexToPixel(this.lockedSpellHex);
      this.drawHexPolygon(this.overlayGraphic, sp.x, sp.y, HEX_RADIUS - 1);
      this.overlayGraphic.stroke({ width: 3, color: 0xe9d5ff, alpha: 0.95 });
    }
  }

  // ---------------------------------------------------------------------------
  // Authentic Compass Attack-Angle Sword Cursor & Ranged Bow / Broken-Arrow Cursor
  // ---------------------------------------------------------------------------

  private findUnitAtHex(hex: HexCoord): CombatUnit | null {
    if (!this.combat) return null;
    for (const u of this.combat.units) {
      if (u.count <= 0) continue;
      if (u.hex.col === hex.col && u.hex.row === hex.row) return u;
      if (u.tailHex && u.tailHex.col === hex.col && u.tailHex.row === hex.row) return u;
    }
    return null;
  }

  private canActiveUnitShoot(): boolean {
    if (this.activeUnitCanShootOverride !== undefined) {
      return this.activeUnitCanShootOverride;
    }
    if (!this.combat?.activeUnitId) return false;
    const active = this.combat.units.find((u) => u.id === this.combat?.activeUnitId);
    if (!active || active.shotsRemaining <= 0) return false;

    // Classic HoMM III: shooter is melee-blocked if an adjacent enemy stands next to it
    const neighbors = getHexNeighbors(active.hex);
    for (const n of neighbors) {
      const occupant = this.findUnitAtHex(n);
      if (occupant && occupant.side !== active.side) return false;
    }
    return true;
  }

  private redrawCursor(): void {
    this.cursorGraphic.clear();
    if (!this.combat || !this.hoveredHex || this.spellPreview) return;

    const active = this.combat.units.find((u) => u.id === this.combat?.activeUnitId);
    if (!active) return;

    const hoveredUnit = this.findUnitAtHex(this.hoveredHex);
    if (!hoveredUnit || hoveredUnit.side === active.side) return;

    const targetCenter = hexToPixel(this.hoveredHex);

    // Ranged Bow / Broken-Arrow Cursor
    if (this.canActiveUnitShoot()) {
      const penalty = this.rangedPenaltyFn
        ? this.rangedPenaltyFn(this.hoveredHex)
        : hexDistance(active.hex, this.hoveredHex) > 10;

      const col = penalty ? 0xf59e0b : 0x4ade80;
      const g = this.cursorGraphic;
      const cx = targetCenter.x;
      const cy = targetCenter.y - 16;

      // Crosshair halo
      g.circle(cx, cy, 18).stroke({ width: 2.2, color: col, alpha: 0.9 });
      // Stylized drawn bow arc
      g.moveTo(cx - 10, cy - 12)
        .quadraticCurveTo(cx - 18, cy, cx - 10, cy + 12)
        .stroke({ width: 2.8, color: 0xfef3c7 });
      // Arrow shaft (broken if ranged penalty!)
      if (penalty) {
        g.moveTo(cx - 12, cy).lineTo(cx - 2, cy - 3).stroke({ width: 2.4, color: 0xfbbf24 });
        g.moveTo(cx + 2, cy + 3).lineTo(cx + 14, cy).stroke({ width: 2.4, color: 0xfbbf24 });
      } else {
        g.moveTo(cx - 14, cy).lineTo(cx + 15, cy).stroke({ width: 2.6, color: 0xffffff });
        g.poly([cx + 12, cy - 4, cx + 20, cy, cx + 12, cy + 4]).fill({ color: 0x4ade80 });
      }
      return;
    }

    // Authentic Compass Attack-Angle Sword Cursor (works for all 6 angles on 1-hex & 2-hex units!)
    const swordOriginHex = this.hoveredContactHex ?? this.hoveredApproachHex;
    if (swordOriginHex) {
      const fromPt = hexToPixel(swordOriginHex);
      const ang = Math.atan2(targetCenter.y - fromPt.y, targetCenter.x - fromPt.x);
      const midX = (fromPt.x + targetCenter.x) / 2;
      const midY = (fromPt.y + targetCenter.y) / 2 - 8;

      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const tx = (lx: number, ly: number) => midX + lx * cos - ly * sin;
      const ty = (lx: number, ly: number) => midY + lx * sin + ly * cos;

      const g = this.cursorGraphic;
      // Glowing blade pointing from approach hex into enemy
      g.poly([
        tx(-14, -3),
        tx(12, -3.5),
        tx(22, 0),
        tx(12, 3.5),
        tx(-14, 3),
      ])
        .fill({ color: 0xf8fafc })
        .stroke({ width: 1.8, color: 0x0f172a });
      // Golden crossguard & pommel
      g.moveTo(tx(-12, -10), ty(-12, -10))
        .lineTo(tx(-12, 10), ty(-12, 10))
        .stroke({ width: 4, color: 0xfacc15 });
      g.moveTo(tx(-22, 0), ty(-22, 0))
        .lineTo(tx(-12, 0), ty(-12, 0))
        .stroke({ width: 3.5, color: 0x92400e });
      g.circle(tx(-23, 0), ty(-23, 0), 3.5).fill({ color: 0xfacc15 });
    }
  }

  // ---------------------------------------------------------------------------
  // Pointer Interaction & Per-Frame Idle Animation
  // ---------------------------------------------------------------------------

  private clientToScene(clientX: number, clientY: number): { x: number; y: number } {
    if (!this.app) return { x: 0, y: 0 };
    const rect = this.app.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.sceneOffsetX) / this.sceneScale,
      y: (clientY - rect.top - this.sceneOffsetY) / this.sceneScale,
    };
  }

  private updateHoverAt(
    sceneX: number,
    sceneY: number,
    clientX?: number,
    clientY?: number,
  ): void {
    const hex = pixelToHex(sceneX, sceneY);
    this.hoveredHex = hex;
    this.hoveredApproachHex = undefined;
    this.hoveredContactHex = undefined;
    this.hoveredLandingHexes = [];
    this.hoveredTargetUnitId = undefined;

    if (hex && this.combat) {
      const target = this.findUnitAtHex(hex);
      const active = this.combat.units.find((u) => u.id === this.combat?.activeUnitId);
      const isTwoHex = Boolean(active?.tailHex);

      if (target) {
        this.hoveredTargetUnitId = target.id;
        if (active && target.side !== active.side && !this.spellPreview && !this.canActiveUnitShoot()) {
          // Valid melee landing HEAD hexes: reachableSet + active unit's own current head
          const validHeads = new Set(this.reachableSet);
          validHeads.add(hexKey(active.hex));
          const resolution = resolveAttackApproach(
            hex,
            sceneX,
            sceneY,
            validHeads,
            isTwoHex
              ? {
                  facing: active.facing,
                  currentHead: active.hex,
                  currentTail: active.tailHex,
                }
              : undefined,
          );
          if (resolution) {
            this.hoveredApproachHex = resolution.headHex;
            this.hoveredContactHex = resolution.contactHex;
            this.hoveredLandingHexes = resolution.tailHex
              ? [resolution.headHex, resolution.tailHex]
              : [resolution.headHex];
          }
        }
      } else if (
        active &&
        isTwoHex &&
        !this.spellPreview &&
        this.reachableSet.has(hexKey(hex))
      ) {
        // 2-hex movement landing ghost preview
        const dir = active.facing === 'right' ? 1 : -1;
        const tail = { col: hex.col - dir, row: hex.row };
        this.hoveredLandingHexes = isValidHex(tail) ? [hex, tail] : [hex];
      }
    }

    this.redrawTacticalOverlays();
    this.redrawCursor();
    this.callbacks.onHexHover?.(
      this.hoveredHex,
      this.hoveredApproachHex,
      this.hoveredTargetUnitId,
      clientX,
      clientY,
    );
  }

  private lockTargetForTouch(
    target: CombatUnit,
    hex: HexCoord,
    sceneX: number,
    sceneY: number,
    clientX: number,
    clientY: number,
  ): void {
    const active = this.combat?.units.find((u) => u.id === this.combat?.activeUnitId);
    if (!active) return;
    const isRanged = this.canActiveUnitShoot();
    let approaches: AttackApproachResolution[] = [];
    let selected: AttackApproachResolution | null = null;

    if (!isRanged) {
      const validHeads = new Set(this.reachableSet);
      validHeads.add(hexKey(active.hex));
      const twoHex = active.tailHex
        ? {
            facing: active.facing,
            currentHead: active.hex,
            currentTail: active.tailHex,
          }
        : undefined;
      approaches = getAllAttackApproaches(hex, validHeads, twoHex);
      if (approaches.length === 0) {
        // Enemy is unreachable in melee; just show its inspection preview
        this.hoveredHex = hex;
        this.hoveredTargetUnitId = target.id;
        this.redrawTacticalOverlays();
        this.callbacks.onHexHover?.(hex, undefined, target.id, clientX, clientY);
        return;
      }
      selected =
        resolveAttackApproach(hex, sceneX, sceneY, validHeads, twoHex) ?? approaches[0];
    }

    this.lockedTargetUnitId = target.id;
    this.lockedTargetHex = hex;
    this.lockedApproaches = approaches;
    this.lockedSelectedApproach = selected;
    this.hoveredHex = hex;
    this.hoveredTargetUnitId = target.id;
    this.hoveredApproachHex = selected?.headHex;
    this.hoveredContactHex = selected?.contactHex;
    this.hoveredLandingHexes = selected
      ? selected.tailHex
        ? [selected.headHex, selected.tailHex]
        : [selected.headHex]
      : [];

    this.redrawTacticalOverlays();
    this.redrawCursor();
    this.callbacks.onTouchLockChange?.({
      targetUnitId: target.id,
      approachCount: approaches.length,
      isRanged,
    });
    this.callbacks.onHexHover?.(hex, selected?.headHex, target.id, clientX, clientY);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') {
      if (this.touchDownPos && Math.hypot(e.clientX - this.touchDownPos.x, e.clientY - this.touchDownPos.y) > 10) {
        this.touchMoved = true;
        this.clearLongPress();
      }
      return;
    }
    const pt = this.clientToScene(e.clientX, e.clientY);
    this.updateHoverAt(pt.x, pt.y, e.clientX, e.clientY);
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse') {
      const pt = this.clientToScene(e.clientX, e.clientY);
      this.updateHoverAt(pt.x, pt.y, e.clientX, e.clientY);
      if (!this.hoveredHex) return;

      if (e.button === 2) {
        const unit = this.findUnitAtHex(this.hoveredHex);
        if (unit) this.callbacks.onUnitRightClick?.(unit);
        return;
      }

      if (e.button === 0) {
        if (this.inspectMode) {
          const unit = this.findUnitAtHex(this.hoveredHex);
          if (unit) this.callbacks.onUnitRightClick?.(unit);
          return;
        }
        this.callbacks.onHexClick?.(
          this.hoveredHex,
          this.hoveredApproachHex,
          this.hoveredTargetUnitId,
        );
      }
      return;
    }

    // Touch / Pen path: long-press 350ms to inspect unit, tap handled on pointerup
    this.touchDownPos = { x: e.clientX, y: e.clientY };
    this.touchMoved = false;
    this.longPressTriggered = false;
    this.clearLongPress();

    const startX = e.clientX;
    const startY = e.clientY;
    this.longPressTimer = window.setTimeout(() => {
      this.longPressTimer = null;
      if (this.touchMoved || !this.touchDownPos) return;
      const pt = this.clientToScene(startX, startY);
      const hex = pixelToHex(pt.x, pt.y);
      if (!hex) return;
      const unit = this.findUnitAtHex(hex);
      if (unit) {
        this.longPressTriggered = true;
        this.callbacks.onUnitRightClick?.(unit);
      }
    }, 350);
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.pointerType === 'mouse') return;
    this.clearLongPress();
    const wasMoved = this.touchMoved;
    const wasLongPress = this.longPressTriggered;
    this.touchDownPos = null;
    this.touchMoved = false;
    this.longPressTriggered = false;

    if (wasMoved || wasLongPress || !this.combat || this.combat.phase !== 'active') return;

    const pt = this.clientToScene(e.clientX, e.clientY);
    const hex = pixelToHex(pt.x, pt.y);
    if (!hex) {
      this.clearTouchTargetLock();
      return;
    }

    const tappedUnit = this.findUnitAtHex(hex);
    const active = this.combat.units.find((u) => u.id === this.combat?.activeUnitId);

    // Inspect (?) mode: single tap inspects unit card cleanly
    if (this.inspectMode) {
      if (tappedUnit) {
        this.callbacks.onUnitRightClick?.(tappedUnit);
      } else {
        this.updateHoverAt(pt.x, pt.y, e.clientX, e.clientY);
      }
      return;
    }

    // Spell casting on touch: first tap previews AoE, second tap on same hex casts
    if (this.spellPreview) {
      const isValid = this.validSpellHexes.some((h) => h.col === hex.col && h.row === hex.row);
      if (!isValid) {
        this.lockedSpellHex = null;
        this.updateHoverAt(pt.x, pt.y, e.clientX, e.clientY);
        return;
      }
      if (
        this.lockedSpellHex &&
        this.lockedSpellHex.col === hex.col &&
        this.lockedSpellHex.row === hex.row
      ) {
        const targetUnitId = tappedUnit?.id;
        this.lockedSpellHex = null;
        this.callbacks.onHexClick?.(hex, undefined, targetUnitId);
        return;
      }
      this.lockedSpellHex = hex;
      this.updateHoverAt(pt.x, pt.y, e.clientX, e.clientY);
      return;
    }

    // Active touch target lock: tap approach hex to strike from that angle, or tap enemy again for default angle
    if (this.lockedTargetUnitId && this.lockedTargetHex) {
      const matchedApproach = this.lockedApproaches.find(
        (ap) =>
          (ap.contactHex.col === hex.col && ap.contactHex.row === hex.row) ||
          (ap.headHex.col === hex.col && ap.headHex.row === hex.row),
      );
      if (matchedApproach) {
        const targetHex = this.lockedTargetHex;
        const targetUnitId = this.lockedTargetUnitId;
        this.clearTouchTargetLock();
        this.callbacks.onHexClick?.(targetHex, matchedApproach.headHex, targetUnitId);
        return;
      }

      if (tappedUnit && tappedUnit.id === this.lockedTargetUnitId) {
        const targetHex = this.lockedTargetHex;
        const targetUnitId = this.lockedTargetUnitId;
        const defaultApproach = this.lockedSelectedApproach?.headHex;
        this.clearTouchTargetLock();
        this.callbacks.onHexClick?.(targetHex, defaultApproach, targetUnitId);
        return;
      }

      if (tappedUnit && active && tappedUnit.side !== active.side) {
        this.lockTargetForTouch(tappedUnit, hex, pt.x, pt.y, e.clientX, e.clientY);
        return;
      }

      this.clearTouchTargetLock();
      if (!tappedUnit && this.reachableSet.has(hexKey(hex))) {
        this.callbacks.onHexClick?.(hex, undefined, undefined);
      } else if (tappedUnit) {
        this.callbacks.onUnitRightClick?.(tappedUnit);
      }
      return;
    }

    // No active lock
    if (tappedUnit && active && tappedUnit.side !== active.side) {
      this.lockTargetForTouch(tappedUnit, hex, pt.x, pt.y, e.clientX, e.clientY);
      return;
    }

    if (!tappedUnit && this.reachableSet.has(hexKey(hex))) {
      this.callbacks.onHexClick?.(hex, undefined, undefined);
      return;
    }

    if (tappedUnit) {
      this.hoveredHex = hex;
      this.hoveredTargetUnitId = tappedUnit.id;
      this.redrawTacticalOverlays();
      this.callbacks.onUnitRightClick?.(tappedUnit);
    }
  }

  private handlePointerCancel(): void {
    this.clearLongPress();
    this.touchDownPos = null;
    this.touchMoved = false;
    this.longPressTriggered = false;
  }

  private handlePointerLeave(): void {
    if (this.lockedTargetUnitId) return;
    this.hoveredHex = null;
    this.hoveredApproachHex = undefined;
    this.hoveredContactHex = undefined;
    this.hoveredLandingHexes = [];
    this.hoveredTargetUnitId = undefined;
    this.redrawTacticalOverlays();
    this.redrawCursor();
    this.callbacks.onHexHover?.(null, undefined, undefined, 0, 0);
  }

  private getUnitAmbientAuraColor(creatureId: string): number | null {
    if (creatureId === 'ghost_dragon' || creatureId === 'bone_dragon') return 0x38bdf8;
    if (creatureId === 'lich' || creatureId === 'power_lich') return 0x4ade80;
    if (creatureId === 'archangel' || creatureId === 'angel') return 0xfde047;
    if (creatureId === 'dread_knight' || creatureId === 'red_dragon') return 0xf97316;
    if (creatureId === 'black_dragon' || creatureId === 'wraith') return 0xa855f7;
    if (creatureId === 'gold_dragon' || creatureId === 'war_unicorn') return 0xfacc15;
    if (creatureId === 'green_dragon' || creatureId === 'dendroid_soldier') return 0x4ade80;
    if (creatureId === 'titan' || creatureId === 'master_genie' || creatureId === 'genie') return 0x38bdf8;
    if (creatureId === 'arch_devil' || creatureId === 'efreet_sultan' || creatureId === 'pit_lord') return 0xf97316;
    return null;
  }

  private tick(dt: number): void {
    if (this.destroyed) return;
    this.animTime += dt;
    this.ambientAuraTimer += dt;
    const profile = getGraphicsQualityProfile(this.graphicsQuality);
    const emitAmbientAura = profile.ambientUnitAuras && this.ambientAuraTimer >= 0.28;
    if (this.ambientAuraTimer >= 0.28) this.ambientAuraTimer = 0;

    if (this.spellPreview && this.validSpellHexes.length > 0) {
      this.spellTargetGraphic.alpha = 0.65 + 0.35 * Math.sin(this.animTime * 4.8);
    }

    // Idle squash-and-stretch breathing, flyer hover bob, hit-flash/shake & emissive auras
    let idx = 0;
    for (const [id, view] of this.unitViews.entries()) {
      idx++;
      const signX = view.isIllustrated && view.unit.facing === 'left' ? -1 : 1;
      const wave = Math.sin(this.animTime * 2.7 + idx * 0.95);
      const scaleY = view.baseScale * (1 + wave * 0.032);
      const scaleX = signX * view.baseScale * (1 - wave * 0.014);
      view.sprite.scale.set(scaleX, scaleY);

      // Hit-flash + horizontal micro-shake
      let shakeX = 0;
      const fx = this.unitHitFx.get(id);
      if (fx) {
        fx.timer -= dt;
        if (fx.timer <= 0) {
          this.unitHitFx.delete(id);
          if (view.sprite.tint !== 0xffffff) view.sprite.tint = 0xffffff;
        } else {
          const ratio = fx.timer / fx.duration;
          shakeX = Math.sin(this.animTime * 68) * fx.shakeAmp * ratio;
          const nextTint = ratio > 0.35 ? fx.tint : 0xffffff;
          if (view.sprite.tint !== nextTint) view.sprite.tint = nextTint;
        }
      } else if (view.sprite.tint !== 0xffffff) {
        view.sprite.tint = 0xffffff;
      }

      const override = this.unitAnimOverrides.get(id);
      if (override) {
        view.container.position.set(override.x + shakeX, override.y);
      } else {
        const hover = view.isFlyer ? Math.sin(this.animTime * 3.1 + idx) * 5.5 : 0;
        view.sprite.y = hover;
        // Shadow gently narrows as a flyer rises
        const shadowScale = 1 - Math.max(0, -hover) * 0.025;
        view.shadow.scale.x =
          (view.unit.tailHex ? 104 / 128 : 62 / 128) * shadowScale;
        view.container.position.set(view.baseX + shakeX, view.baseY);

        if (emitAmbientAura && Math.random() < 0.45) {
          const auraCol = this.getUnitAmbientAuraColor(view.unit.creatureId);
          if (auraCol !== null) {
            this.effects.spawnMotionTrail(
              view.baseX + (Math.random() - 0.5) * 32,
              view.baseY - 24 - Math.random() * 44,
              auraCol,
              0.1,
              0.55,
            );
          }
        }
      }
    }

    // Animate flanking battle heroes (idle breathing, hover glow, cast pose swap + lunge)
    for (const [side, view] of this.heroViews.entries()) {
      const isAtk = side === 'attacker';
      const dir = isAtk ? 1 : -1;
      const wasCasting = view.castTimer > 0;
      if (wasCasting) {
        view.castTimer = Math.max(0, view.castTimer - dt);
      }
      const isCasting = view.castTimer > 0;
      const desiredPose = isCasting ? 'cast' : 'idle';
      const texRes = this.sprites.getHeroBattleSpriteTexture(view.hero.faction, desiredPose);
      if (texRes.isIllustrated && view.sprite.texture !== texRes.texture) {
        view.sprite.texture = texRes.texture;
      }
      view.sprite.visible = texRes.isIllustrated;

      const wave = Math.sin(this.animTime * 2.1 + (isAtk ? 0 : 1.7));
      const castPop = isCasting ? 1 + Math.sin((view.castTimer / 0.62) * Math.PI) * 0.08 : 1;
      const hoverPop = view.hovered ? 1.04 : 1;
      const sx = dir * view.baseScale * (1 - wave * 0.01) * castPop * hoverPop;
      const sy = view.baseScale * (1 + wave * 0.022) * castPop * hoverPop;
      view.sprite.scale.set(sx, sy);

      const lungeX = isCasting ? Math.sin((view.castTimer / 0.62) * Math.PI) * 14 * dir : 0;
      view.container.position.set(view.baseX + lungeX, view.baseY);

      view.aura.clear();
      if (isCasting) {
        const pulse = 0.4 + 0.35 * Math.sin(this.animTime * 16);
        view.aura
          .ellipse(0, 2, 54, 18)
          .fill({ color: isAtk ? 0x60a5fa : 0xfbbf24, alpha: pulse * 0.45 })
          .stroke({ color: 0xfef08a, width: 2.2, alpha: pulse });
      } else if (view.hovered) {
        view.aura
          .ellipse(0, 2, 48, 16)
          .stroke({ color: 0xf7dc84, width: 2, alpha: 0.85 });
      }
    }

    this.effects.update(dt);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearLongPress();

    this.unsubscribeAssets?.();
    this.unsubscribeAssets = null;

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.app) {
      const canvas = this.app.canvas;
      canvas.removeEventListener('pointermove', this.boundPointerMove);
      canvas.removeEventListener('pointerdown', this.boundPointerDown);
      canvas.removeEventListener('pointerup', this.boundPointerUp);
      canvas.removeEventListener('pointercancel', this.boundPointerCancel);
      canvas.removeEventListener('pointerleave', this.boundPointerLeave);
      canvas.removeEventListener('contextmenu', this.boundContextMenu);
      this.app.ticker.remove(this.boundTicker);
      this.effects.destroy();
      this.app.destroy({ removeView: true }, { children: true });
      this.app = null;
    }

    this.unitViews.clear();
    this.unitAnimOverrides.clear();
    this.unitHitFx.clear();
    this.mounted = false;
  }
}
