// =============================================================================
// Shared Map Builder Utilities, Value Noise & Fairness Validator
// =============================================================================

import {
  ALL_SECONDARY_SKILL_IDS,
  DIFFICULTY_CONFIGS,
  MINE_DAILY_YIELD,
  RESOURCE_META,
  getFactionMeta,
  isCoreFaction,
} from '../core';
import type {
  AdventureMap,
  AdventureObject,
  AdventureObjectData,
  Army,
  ArtifactDefinition,
  ArtifactId,
  ArtifactRarity,
  BorderGuardColor,
  CoreFactionId,
  CreatureBankType,
  CreatureId,
  CreatureTier,
  DifficultyId,
  FactionId,
  MapBridgeKind,
  MapCoord,
  MapLayer,
  MapObjectType,
  MapObstacleKind,
  MapTile,
  NeutralDisposition,
  ResourceType,
  RoadType,
  SecondarySkillId,
  SpellId,
  SpellTier,
  TerrainType,
} from '../core';
import { ARTIFACTS, CREATURES, SPELLS } from '../data';
import { SeededRng } from './rng';

// -----------------------------------------------------------------------------
// 1. Grid Creation & Basic Helpers
// -----------------------------------------------------------------------------

export function createLayerGrid(
  width: number,
  height: number,
  layer: MapLayer,
  terrain: TerrainType,
  passable = true,
  obstacleKind?: MapObstacleKind,
): MapTile[][] {
  const rows: MapTile[][] = new Array(height);
  for (let y = 0; y < height; y++) {
    const row: MapTile[] = new Array(width);
    for (let x = 0; x < width; x++) {
      row[x] = {
        x,
        y,
        layer,
        terrain,
        road: 'none',
        passable,
        obstacleKind,
      };
    }
    rows[y] = row;
  }
  return rows;
}

export function inBounds(
  width: number,
  height: number,
  x: number,
  y: number,
): boolean {
  return x >= 0 && x < width && y >= 0 && y < height;
}

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

// -----------------------------------------------------------------------------
// 2. Smooth 2D Seeded Value Noise (Organic Biomes, Coasts, Mountains, Caverns)
// -----------------------------------------------------------------------------

export class ValueNoise2D {
  private perm: Uint8Array;

  constructor(rng: SeededRng) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = rng.int(0, i);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  private hash(ix: number, iy: number): number {
    const x = ix & 255;
    const y = iy & 255;
    return this.perm[this.perm[x] + y] / 255;
  }

  sample(x: number, y: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);

    const a = this.hash(ix, iy);
    const b = this.hash(ix + 1, iy);
    const c = this.hash(ix, iy + 1);
    const d = this.hash(ix + 1, iy + 1);

    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  fbm(x: number, y: number, octaves = 2): number {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      val += this.sample(x * freq, y * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return norm > 0 ? val / norm : 0.5;
  }
}

// -----------------------------------------------------------------------------
// 3. Static Data Lookup Helpers (Creatures, Spells, Artifacts)
// -----------------------------------------------------------------------------

const CASTLE_TOWN_NAMES = [
  'Steadwick',
  'Highcastle',
  'Valenkeep',
  'Sunspire',
  'Brighthold',
  'Dawnwatch',
  'Silverbrook',
  'Cresthaven',
];

const NECROPOLIS_TOWN_NAMES = [
  'Deyja Spire',
  'Shadowkeep',
  'Grimhollow',
  'Bonewatch',
  'Mourngate',
  'Cryptvale',
  'Dreadmoor',
  'Ashenfell',
];

const RAMPART_TOWN_NAMES = [
  'Emerald Glade',
  'Sylvanbrook',
  'Oakhaven',
  'Silverleaf',
  'Starbreeze',
  'Dewhollow',
  'Thornwood',
  'Greenbough',
];

const TOWER_TOWN_NAMES = [
  'Cloudspire',
  'Bracada Keep',
  'Frostgate',
  'Aetherhall',
  'Sapphire Peak',
  'Arcania',
  'Glacier Citadel',
  'Skyvault',
];

const INFERNO_TOWN_NAMES = [
  'Kreelah',
  'Ashen Gate',
  'Cinderforge',
  'Brimstone Hold',
  'Eeofol Spire',
  'Scorchpit',
  'Dreadblaze',
  'Pyrehollow',
];

const FACTION_TOWN_NAMES: Record<CoreFactionId, readonly string[]> = {
  castle: CASTLE_TOWN_NAMES,
  necropolis: NECROPOLIS_TOWN_NAMES,
  rampart: RAMPART_TOWN_NAMES,
  tower: TOWER_TOWN_NAMES,
  inferno: INFERNO_TOWN_NAMES,
};

export function getTownName(faction: FactionId, index: number): string {
  const metaNames = getFactionMeta(faction).townNames;
  const list =
    metaNames && metaNames.length > 0
      ? metaNames
      : FACTION_TOWN_NAMES[faction as CoreFactionId] ?? CASTLE_TOWN_NAMES;
  return list[Math.abs(index) % list.length];
}

export const MINE_NAMES: Record<ResourceType, string> = {
  gold: 'Gold Mine',
  wood: 'Sawmill',
  ore: 'Ore Pit',
  mercury: "Alchemist's Lab",
  sulfur: 'Sulfur Dune',
  crystal: 'Crystal Cavern',
  gems: 'Gem Pond',
};

export function getNativeTerrain(faction: FactionId): TerrainType {
  return getFactionMeta(faction).nativeTerrain;
}

export function getArtifactsByRarity(
  rarity: ArtifactRarity,
  allowedCustomFactions?: ReadonlySet<FactionId>,
): ArtifactDefinition[] {
  const all = (Object.values(ARTIFACTS) as ArtifactDefinition[]).filter((a) => {
    if (!a.id.startsWith('custom_')) return true;
    if (!allowedCustomFactions) return false;
    return Array.from(allowedCustomFactions).some((fid) => a.id.startsWith(fid.slice(0, 18)));
  });
  const matching = all.filter((a) => a.rarity === rarity);
  return matching.length > 0 ? matching : all;
}

export function pickArtifactId(
  rng: SeededRng,
  rarity: ArtifactRarity,
  allowedCustomFactions?: ReadonlySet<FactionId>,
): ArtifactId {
  const pool = getArtifactsByRarity(rarity, allowedCustomFactions);
  return rng.pick(pool).id;
}

export function pickSpellId(
  rng: SeededRng,
  tier: SpellTier,
  allowedCustomFactions?: ReadonlySet<FactionId>,
): SpellId {
  const all = Object.values(SPELLS).filter((s) => {
    if (!s.id.startsWith('custom_spell_')) return true;
    if (!allowedCustomFactions) return false;
    return s.factionAffinity ? allowedCustomFactions.has(s.factionAffinity) : false;
  });
  const matching = all.filter((s) => s.tier === tier);
  return (matching.length > 0 ? rng.pick(matching) : rng.pick(all)).id;
}

export function pickWitchHutSkill(rng: SeededRng): SecondarySkillId {
  // Classic HoMM III: Witch Huts never teach Leadership or Necromancy.
  const eligible = ALL_SECONDARY_SKILL_IDS.filter(
    (s) => s !== 'leadership' && s !== 'necromancy',
  );
  return rng.pick(eligible);
}

export function getFactionCreatureByTier(
  faction: FactionId,
  tier: CreatureTier,
  upgraded = false,
): CreatureId {
  const all = Object.values(CREATURES);
  const found = all.find(
    (c) => c.faction === faction && c.tier === tier && c.upgraded === upgraded,
  );
  if (found) return found.id;
  const fallbackByFaction: Record<CoreFactionId, CreatureId> = {
    castle: 'pikeman',
    necropolis: 'skeleton',
    rampart: 'centaur',
    tower: 'gremlin',
    inferno: 'imp',
  };
  return fallbackByFaction[faction as CoreFactionId] ?? 'pikeman';
}

export function pickNeutralGuardCreature(
  rng: SeededRng,
  minTier: CreatureTier,
  maxTier: CreatureTier,
  upgradedChance = 0.25,
  allowedCustomFactions?: ReadonlySet<FactionId>,
): CreatureId {
  const all = Object.values(CREATURES).filter(
    (c) =>
      c.faction !== 'neutral' &&
      (isCoreFaction(c.faction) || (allowedCustomFactions?.has(c.faction) ?? false)) &&
      c.tier >= minTier &&
      c.tier <= maxTier,
  );
  const wantUpgraded = rng.chance(upgradedChance);
  const filtered = all.filter((c) => c.upgraded === wantUpgraded);
  const pool = filtered.length > 0 ? filtered : all;
  return rng.pick(pool).id;
}

/**
 * Compute a balanced neutral stack count for a target AI value budget,
 * scaled by difficulty neutral strength multiplier.
 */
export function computeGuardCount(
  creatureId: CreatureId,
  targetAiValue: number,
  difficulty: DifficultyId,
): number {
  const def = CREATURES[creatureId];
  const aiVal = Math.max(40, def?.aiValue ?? 100);
  const mult = DIFFICULTY_CONFIGS[difficulty].neutralStrengthMultiplier;
  return Math.max(1, Math.round((targetAiValue * mult) / aiVal));
}

export function buildCreatureBankData(
  bankType: CreatureBankType,
  rng: SeededRng,
  difficulty: DifficultyId,
): { name: string; data: AdventureObjectData } {
  const mult = DIFFICULTY_CONFIGS[difficulty].neutralStrengthMultiplier;
  const sc = (n: number) => Math.max(1, Math.round(n * mult));

  switch (bankType) {
    case 'dragon_utopia': {
      const guardArmy: Army = [
        { creatureId: 'green_dragon', count: sc(8) },
        { creatureId: 'red_dragon', count: sc(5) },
        { creatureId: 'gold_dragon', count: sc(3) },
        { creatureId: 'black_dragon', count: sc(2) },
        null,
        null,
        null,
      ];
      return {
        name: 'Dragon Utopia',
        data: {
          bankType: 'dragon_utopia',
          guardArmy,
          rewardGold: 25000,
          rewardArtifacts: [
            pickArtifactId(rng, 'major'),
            pickArtifactId(rng, 'relic'),
          ],
        },
      };
    }
    case 'griffin_conservatory': {
      const guardArmy: Army = [
        { creatureId: 'griffin', count: sc(18) },
        { creatureId: 'royal_griffin', count: sc(12) },
        { creatureId: 'griffin', count: sc(18) },
        null,
        null,
        null,
        null,
      ];
      return {
        name: 'Griffin Conservatory',
        data: {
          bankType: 'griffin_conservatory',
          guardArmy,
          rewardCreatures: { creatureId: 'angel', count: 2 },
        },
      };
    }
    case 'crypt': {
      const guardArmy: Army = [
        { creatureId: 'skeleton_warrior', count: sc(30) },
        { creatureId: 'zombie', count: sc(20) },
        { creatureId: 'wraith', count: sc(14) },
        { creatureId: 'vampire', count: sc(8) },
        null,
        null,
        null,
      ];
      return {
        name: 'Crypt',
        data: {
          bankType: 'crypt',
          guardArmy,
          rewardGold: 3500,
          rewardArtifacts: [pickArtifactId(rng, 'treasure')],
        },
      };
    }
    case 'dwarven_treasury': {
      const guardArmy: Army = [
        { creatureId: 'halberdier', count: sc(35) },
        { creatureId: 'marksman', count: sc(20) },
        { creatureId: 'crusader', count: sc(10) },
        null,
        null,
        null,
        null,
      ];
      return {
        name: 'Dwarven Treasury',
        data: {
          bankType: 'dwarven_treasury',
          guardArmy,
          rewardGold: 5000,
          rewardResources: { crystal: 6, gems: 6 },
        },
      };
    }
    case 'naga_bank': {
      const guardArmy: Army = [
        { creatureId: 'monk', count: sc(16) },
        { creatureId: 'vampire_lord', count: sc(10) },
        { creatureId: 'cavalier', count: sc(6) },
        null,
        null,
        null,
        null,
      ];
      return {
        name: 'Naga Bank',
        data: {
          bankType: 'naga_bank',
          guardArmy,
          rewardGold: 8000,
          rewardResources: { gems: 12 },
        },
      };
    }
  }
}

// -----------------------------------------------------------------------------
// 4. MapBuilder Helper (Safe Placement, Carving, Roads)
// -----------------------------------------------------------------------------

export class MapBuilder {
  public readonly map: AdventureMap;
  private nextObjId = 1;

  constructor(map: AdventureMap) {
    this.map = map;
  }

  get width(): number {
    return this.map.width;
  }

  get height(): number {
    return this.map.height;
  }

  tile(x: number, y: number, layer: MapLayer = 0): MapTile | undefined {
    return this.map.layers[layer]?.[y]?.[x];
  }

  setTerrain(
    x: number,
    y: number,
    layer: MapLayer,
    terrain: TerrainType,
    passable = terrain !== 'rock',
    obstacleKind?: MapObstacleKind,
  ): void {
    const t = this.tile(x, y, layer);
    if (!t) return;
    t.terrain = terrain;
    t.passable = passable;
    t.obstacleKind = obstacleKind;
    if (!passable || terrain === 'water' || terrain === 'rock') {
      t.decorKind = undefined;
    }
    if (!passable) {
      t.road = 'none';
      t.bridge = undefined;
    }
  }

  setZone(x: number, y: number, layer: MapLayer, zoneId: number): void {
    const t = this.tile(x, y, layer);
    if (t) t.zoneId = zoneId;
  }

  /** Carve a circular passable terrain disk. */
  carveCircle(
    cx: number,
    cy: number,
    radius: number,
    layer: MapLayer,
    terrain: TerrainType,
    zoneId?: number,
    preserveWater = false,
  ): void {
    const rCeil = Math.ceil(radius);
    const rSq = radius * radius;
    for (let y = Math.max(1, cy - rCeil); y <= Math.min(this.height - 2, cy + rCeil); y++) {
      for (let x = Math.max(1, cx - rCeil); x <= Math.min(this.width - 2, cx + rCeil); x++) {
        if (distSq(x, y, cx, cy) <= rSq) {
          const t = this.map.layers[layer][y][x];
          if (preserveWater && t.terrain === 'water') continue;
          t.terrain = terrain;
          t.passable = true;
          t.obstacleKind = undefined;
          t.decorKind = undefined;
          if (zoneId !== undefined) t.zoneId = zoneId;
        }
      }
    }
  }

  /**
   * Carve a passable, gently winding organic corridor between two points on the same layer.
   * Always emits 4-connected cardinal bridge steps so roads flow continuously with zero diagonal breaks.
   */
  carveCorridor(
    from: { x: number; y: number },
    to: { x: number; y: number },
    layer: MapLayer,
    terrain: TerrainType,
    halfWidth = 1,
    road: RoadType = 'none',
    overwriteWater = false,
  ): void {
    const dxTotal = to.x - from.x;
    const dyTotal = to.y - from.y;
    const dist = Math.hypot(dxTotal, dyTotal);
    const steps = Math.max(Math.abs(dxTotal), Math.abs(dyTotal), 1) * 2;

    // Gentle deterministic lateral bow on longer paths so highways meander naturally
    // while endpoints stay anchored at exact coordinates.
    const perpX = dist > 0.001 ? -dyTotal / dist : 0;
    const perpY = dist > 0.001 ? dxTotal / dist : 0;
    const seedSign = ((from.x * 13 + from.y * 7 + to.x * 5 + to.y * 11) & 1) === 0 ? 1 : -1;
    const bowAmp = dist >= 7 ? Math.min(2.1, dist * 0.11) * seedSign : 0;

    const stampTile = (tx: number, ty: number) => {
      for (let dy = -halfWidth; dy <= halfWidth; dy++) {
        for (let dx = -halfWidth; dx <= halfWidth; dx++) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (!inBounds(this.width, this.height, nx, ny)) continue;
          if (nx === 0 || ny === 0 || nx === this.width - 1 || ny === this.height - 1) {
            continue;
          }
          const t = this.map.layers[layer][ny][nx];
          if (t.terrain === 'water' && !overwriteWater) continue;
          if (t.terrain === 'rock' || !t.passable || (t.terrain === 'water' && overwriteWater)) {
            t.terrain = terrain;
            t.passable = true;
            t.obstacleKind = undefined;
            t.decorKind = undefined;
          }
        }
      }

      if (road !== 'none' && inBounds(this.width, this.height, tx, ty)) {
        if (tx === 0 || ty === 0 || tx === this.width - 1 || ty === this.height - 1) return;
        const centerTile = this.map.layers[layer][ty][tx];
        if (centerTile.terrain !== 'water' && centerTile.terrain !== 'rock') {
          centerTile.passable = true;
          centerTile.obstacleKind = undefined;
          centerTile.decorKind = undefined;
          if (centerTile.road === 'none' || road === 'cobblestone') {
            centerTile.road = road;
          }
        }
      }
    };

    let prevX = clamp(Math.round(from.x), 1, this.width - 2);
    let prevY = clamp(Math.round(from.y), 1, this.height - 2);
    stampTile(prevX, prevY);

    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const bow = Math.sin(f * Math.PI) * bowAmp;
      const px = clamp(Math.round(from.x + dxTotal * f + perpX * bow), 1, this.width - 2);
      const py = clamp(Math.round(from.y + dyTotal * f + perpY * bow), 1, this.height - 2);

      if (px === prevX && py === prevY) continue;

      // Guarantee 4-connected cardinal continuity: never jump diagonally between road tiles!
      if (px !== prevX && py !== prevY) {
        if ((i & 1) === 0) {
          stampTile(px, prevY);
        } else {
          stampTile(prevX, py);
        }
      }
      stampTile(px, py);
      prevX = px;
      prevY = py;
    }
  }

  /**
   * Carve a sinuous 4-connected winding river across a layer without overwriting
   * towns, portals, shipyards, or already-placed key objects.
   */
  carveRiver(
    from: { x: number; y: number },
    to: { x: number; y: number },
    layer: MapLayer,
    options?: {
      halfWidth?: number;
      bankTerrain?: TerrainType;
      bowAmp?: number;
      waveFreq?: number;
      channelTerrain?: 'water' | 'lava';
    },
  ): MapCoord[] {
    const dxTotal = to.x - from.x;
    const dyTotal = to.y - from.y;
    const d = Math.hypot(dxTotal, dyTotal);
    if (d < 2) return [];
    const steps = Math.max(Math.abs(dxTotal), Math.abs(dyTotal), 1) * 2;
    const perpX = -dyTotal / d;
    const perpY = dxTotal / d;
    const halfWidth = options?.halfWidth ?? 0;
    const bankTerrain = options?.bankTerrain;
    const channelTerrain = options?.channelTerrain ?? 'water';
    const seedSign = ((from.x * 17 + from.y * 11 + to.x * 7 + to.y * 13) & 1) === 0 ? 1 : -1;
    const bowAmp = options?.bowAmp ?? Math.min(3.5, d * 0.16) * seedSign;
    const waveFreq = options?.waveFreq ?? 2;
    const carved: MapCoord[] = [];

    const stampWater = (tx: number, ty: number) => {
      for (let dy = -halfWidth; dy <= halfWidth; dy++) {
        for (let dx = -halfWidth; dx <= halfWidth; dx++) {
          if (halfWidth > 0 && Math.abs(dx) + Math.abs(dy) > halfWidth + 1) continue;
          const nx = tx + dx;
          const ny = ty + dy;
          if (nx < 2 || ny < 2 || nx >= this.width - 2 || ny >= this.height - 2) continue;
          const t = this.map.layers[layer][ny][nx];
          if (t.objectId) continue;
          if (t.road !== 'none') {
            // Preserve road crossings so stampRiverBridges can turn them into scenic bridges
            continue;
          }
          t.terrain = channelTerrain;
          t.passable = true;
          t.obstacleKind = undefined;
          t.decorKind = undefined;
          carved.push({ x: nx, y: ny, layer });
        }
      }
      if (bankTerrain) {
        const bankR = halfWidth + 1;
        for (let dy = -bankR; dy <= bankR; dy++) {
          for (let dx = -bankR; dx <= bankR; dx++) {
            const nx = tx + dx;
            const ny = ty + dy;
            if (nx < 2 || ny < 2 || nx >= this.width - 2 || ny >= this.height - 2) continue;
            const nt = this.map.layers[layer][ny][nx];
            if (
              nt.terrain !== channelTerrain &&
              nt.terrain !== 'water' &&
              nt.terrain !== 'rock' &&
              nt.passable &&
              !nt.obstacleKind &&
              !nt.objectId &&
              nt.road === 'none'
            ) {
              nt.terrain = bankTerrain;
            }
          }
        }
      }
    };

    let prevX = clamp(Math.round(from.x), 2, this.width - 3);
    let prevY = clamp(Math.round(from.y), 2, this.height - 3);
    stampWater(prevX, prevY);

    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const sway =
        Math.sin(f * Math.PI) * bowAmp +
        Math.sin(f * Math.PI * waveFreq) * Math.min(1.6, Math.abs(bowAmp) * 0.45);
      const px = clamp(Math.round(from.x + dxTotal * f + perpX * sway), 2, this.width - 3);
      const py = clamp(Math.round(from.y + dyTotal * f + perpY * sway), 2, this.height - 3);
      if (px === prevX && py === prevY) continue;
      if (px !== prevX && py !== prevY) {
        if ((i & 1) === 0) stampWater(px, prevY);
        else stampWater(prevX, py);
      }
      stampWater(px, py);
      prevX = px;
      prevY = py;
    }
    return carved;
  }

  /**
   * Lay a clean road connecting `from` to `to` while avoiding objects & water
   * when possible (builds bridges over water only if `allowBridge` is true).
   */
  layRoad(
    from: { x: number; y: number },
    to: { x: number; y: number },
    layer: MapLayer,
    road: RoadType,
    fallbackTerrain: TerrainType,
    allowBridge = false,
  ): void {
    let x = clamp(from.x, 1, this.width - 2);
    let y = clamp(from.y, 1, this.height - 2);
    const tx = clamp(to.x, 1, this.width - 2);
    const ty = clamp(to.y, 1, this.height - 2);

    const maxSteps = (this.width + this.height) * 3;
    for (let step = 0; step < maxSteps; step++) {
      const t = this.map.layers[layer][y][x];
      if (t.terrain === 'water') {
        if (allowBridge) {
          t.terrain = fallbackTerrain;
          t.passable = true;
          t.obstacleKind = undefined;
          t.decorKind = undefined;
          t.road = road;
        }
      } else {
        if (t.terrain === 'rock' || !t.passable) {
          t.terrain = fallbackTerrain;
          t.passable = true;
          t.obstacleKind = undefined;
          t.decorKind = undefined;
        }
        if (t.road === 'none' || road === 'cobblestone') {
          t.road = road;
          t.decorKind = undefined;
        }
      }

      if (x === tx && y === ty) break;

      // Pick neighbor making best progress toward (tx, ty) while preferring
      // passable land and existing roads.
      let bestX = x;
      let bestY = y;
      let bestScore = Number.POSITIVE_INFINITY;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 1 || nx >= this.width - 1 || ny < 1 || ny >= this.height - 1) continue;
          const nt = this.map.layers[layer][ny][nx];
          const dGoal = Math.hypot(nx - tx, ny - ty);
          let penalty = 0;
          if (nt.terrain === 'water') penalty += allowBridge ? 0.6 : 100;
          else if (!nt.passable || nt.terrain === 'rock') penalty += 1.8;
          if (nt.objectId && !(nx === tx && ny === ty)) penalty += 2.5;
          if (nt.road !== 'none') penalty -= 0.25;
          const score = dGoal + penalty;
          if (score < bestScore) {
            bestScore = score;
            bestX = nx;
            bestY = ny;
          }
        }
      }
      if (bestX === x && bestY === y) break;
      x = bestX;
      y = bestY;
    }
  }

  /**
   * Lay a crisp single-tile 4-connected organic road using bounded A* that strongly
   * reuses existing roads, curves around forests/mountains, avoids parallel 1-tile
   * road lanes & 2×2 road quads, and skirts occupied objects.
   */
  laySmartRoad(
    from: { x: number; y: number },
    to: { x: number; y: number },
    layer: MapLayer,
    road: RoadType,
    fallbackTerrain: TerrainType,
    options?: {
      allowWaterCrossing?: boolean;
      allowCarveObstacles?: boolean;
    },
  ): MapCoord[] {
    const sx = clamp(Math.round(from.x), 1, this.width - 2);
    const sy = clamp(Math.round(from.y), 1, this.height - 2);
    const tx = clamp(Math.round(to.x), 1, this.width - 2);
    const ty = clamp(Math.round(to.y), 1, this.height - 2);

    const allowWater = Boolean(options?.allowWaterCrossing);
    const allowCarve = options?.allowCarveObstacles !== false;
    const grid = this.map.layers[layer];

    const stampOne = (px: number, py: number) => {
      const t = grid[py]?.[px];
      if (!t) return;
      if (t.terrain === 'water') {
        if (!allowWater) return;
        t.terrain = fallbackTerrain;
        t.passable = true;
        t.obstacleKind = undefined;
        t.decorKind = undefined;
      } else if (t.terrain === 'rock' || !t.passable) {
        if (!allowCarve) return;
        t.terrain = fallbackTerrain;
        t.passable = true;
        t.obstacleKind = undefined;
        t.decorKind = undefined;
      }
      t.decorKind = undefined;
      if (road !== 'none' && (t.road === 'none' || road === 'cobblestone')) {
        t.road = road;
      }
    };

    if (sx === tx && sy === ty) {
      stampOne(sx, sy);
      return [{ x: sx, y: sy, layer }];
    }

    const pad = 10;
    const minX = Math.max(1, Math.min(sx, tx) - pad);
    const maxX = Math.min(this.width - 2, Math.max(sx, tx) + pad);
    const minY = Math.max(1, Math.min(sy, ty) - pad);
    const maxY = Math.min(this.height - 2, Math.max(sy, ty) + pad);
    const boxW = maxX - minX + 1;
    const boxH = maxY - minY + 1;
    const total = boxW * boxH;

    const idxOf = (x: number, y: number) => (y - minY) * boxW + (x - minX);
    const startIdx = idxOf(sx, sy);
    const goalIdx = idxOf(tx, ty);

    const gScore = new Float32Array(total);
    gScore.fill(1e9);
    const parent = new Int32Array(total);
    parent.fill(-1);
    const closed = new Uint8Array(total);

    // Compact binary min-heap on (f, nodeIdx)
    const heapF: number[] = [];
    const heapN: number[] = [];
    const heapPush = (f: number, n: number) => {
      let i = heapF.length;
      heapF.push(f);
      heapN.push(n);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= f) break;
        heapF[i] = heapF[p];
        heapN[i] = heapN[p];
        i = p;
      }
      heapF[i] = f;
      heapN[i] = n;
    };
    const heapPop = (): number => {
      const top = heapN[0];
      const lastF = heapF.pop()!;
      const lastN = heapN.pop()!;
      const len = heapF.length;
      if (len > 0) {
        let i = 0;
        while (true) {
          const l = (i << 1) + 1;
          if (l >= len) break;
          const r = l + 1;
          const c = r < len && heapF[r] < heapF[l] ? r : l;
          if (heapF[c] >= lastF) break;
          heapF[i] = heapF[c];
          heapN[i] = heapN[c];
          i = c;
        }
        heapF[i] = lastF;
        heapN[i] = lastN;
      }
      return top;
    };

    const isRoadLike = (x: number, y: number): boolean => {
      const t = grid[y]?.[x];
      return Boolean(t && (t.road !== 'none' || t.bridge));
    };

    const wouldMakeQuad = (x: number, y: number, cx: number, cy: number): boolean => {
      const r = (qx: number, qy: number) =>
        (qx === x && qy === y) || (qx === cx && qy === cy) || isRoadLike(qx, qy);
      return (
        (r(x - 1, y) && r(x, y - 1) && r(x - 1, y - 1)) ||
        (r(x + 1, y) && r(x, y - 1) && r(x + 1, y - 1)) ||
        (r(x - 1, y) && r(x, y + 1) && r(x - 1, y + 1)) ||
        (r(x + 1, y) && r(x, y + 1) && r(x + 1, y + 1))
      );
    };

    const dirs: ReadonlyArray<[number, number]> = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];

    gScore[startIdx] = 0;
    heapPush((Math.abs(tx - sx) + Math.abs(ty - sy)) * 0.35, startIdx);

    let found = false;
    while (heapN.length > 0) {
      const cur = heapPop();
      if (closed[cur]) continue;
      if (cur === goalIdx) {
        found = true;
        break;
      }
      closed[cur] = 1;

      const curLocalY = Math.floor(cur / boxW);
      const cx = minX + (cur - curLocalY * boxW);
      const cy = minY + curLocalY;
      const curG = gScore[cur];

      for (let d = 0; d < 4; d++) {
        const nx = cx + dirs[d][0];
        const ny = cy + dirs[d][1];
        if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
        const ni = idxOf(nx, ny);
        if (closed[ni]) continue;

        const nt = grid[ny][nx];
        const isGoal = nx === tx && ny === ty;
        let stepCost = 1.0;

        if (nt.terrain === 'water') {
          if (!allowWater) continue;
          stepCost = 4.8;
        } else if (nt.terrain === 'lava' && fallbackTerrain !== 'lava') {
          if (!allowWater) continue;
          stepCost = 4.8;
        } else if (nt.road !== 'none' || nt.bridge) {
          stepCost = 0.35;
        } else if (!nt.passable || nt.terrain === 'rock') {
          if (!allowCarve && !isGoal) continue;
          stepCost = isGoal ? 1.0 : 3.8;
        } else {
          // Subtle deterministic meander so open-plain roads bend gracefully
          const hash = ((nx * 374761393 + ny * 668265263) >>> 16) % 7;
          stepCost = 1.0 + hash * 0.06;
        }

        if (nt.objectId && !isGoal) {
          stepCost += 5.5;
        }

        // Strongly penalize running parallel to an existing road or forming a 2×2 road quad
        if (!isGoal && nt.road === 'none' && !nt.bridge) {
          let adjOtherRoads = 0;
          for (let k = 0; k < 4; k++) {
            const ax = nx + dirs[k][0];
            const ay = ny + dirs[k][1];
            if (ax === cx && ay === cy) continue;
            if (isRoadLike(ax, ay)) adjOtherRoads++;
          }
          if (adjOtherRoads >= 1) {
            stepCost += 2.4;
          }
          if (wouldMakeQuad(nx, ny, cx, cy)) {
            stepCost += 4.0;
          }
        }

        const candG = curG + stepCost;
        if (candG < gScore[ni]) {
          gScore[ni] = candG;
          parent[ni] = cur;
          const h = (Math.abs(tx - nx) + Math.abs(ty - ny)) * 0.35;
          heapPush(candG + h, ni);
        }
      }
    }

    if (!found) {
      this.carveCorridor(from, to, layer, fallbackTerrain, 0, road, allowWater);
      return [
        { x: sx, y: sy, layer },
        { x: tx, y: ty, layer },
      ];
    }

    const path: MapCoord[] = [];
    let p = goalIdx;
    while (p !== -1) {
      const pyLocal = Math.floor(p / boxW);
      const px = minX + (p - pyLocal * boxW);
      const py = minY + pyLocal;
      path.push({ x: px, y: py, layer });
      p = parent[p];
    }
    path.reverse();

    for (const c of path) {
      stampOne(c.x, c.y);
    }
    return path;
  }

  /** Find nearest free passable land tile without an object. */
  findFreeLandTile(
    center: MapCoord,
    maxRadius = 10,
    options?: {
      zoneId?: number;
      avoidRoads?: boolean;
      minDistFromCenter?: number;
    },
  ): MapCoord | null {
    const layerTiles = this.map.layers[center.layer];
    const minD = options?.minDistFromCenter ?? 0;

    for (let r = minD; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = center.x + dx;
          const y = center.y + dy;
          if (x <= 1 || x >= this.width - 2 || y <= 1 || y >= this.height - 2) {
            continue;
          }
          const t = layerTiles[y][x];
          if (!t.passable || t.terrain === 'water' || t.terrain === 'rock') continue;
          if (t.objectId) continue;
          if (options?.avoidRoads && t.road !== 'none') continue;
          if (options?.zoneId !== undefined && t.zoneId !== options.zoneId) continue;
          return { x, y, layer: center.layer };
        }
      }
    }
    return null;
  }

  /** Find nearest free passable water tile without an object. */
  findFreeWaterTile(
    center: MapCoord,
    maxRadius = 12,
    requireAdjacentLand = false,
  ): MapCoord | null {
    const layerTiles = this.map.layers[center.layer];
    for (let r = 0; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = center.x + dx;
          const y = center.y + dy;
          if (x <= 1 || x >= this.width - 2 || y <= 1 || y >= this.height - 2) {
            continue;
          }
          const t = layerTiles[y][x];
          if (!t.passable || t.terrain !== 'water' || t.objectId) continue;
          if (requireAdjacentLand) {
            let hasLand = false;
            for (let ay = -1; ay <= 1 && !hasLand; ay++) {
              for (let ax = -1; ax <= 1 && !hasLand; ax++) {
                if (ax === 0 && ay === 0) continue;
                const nt = layerTiles[y + ay]?.[x + ax];
                if (nt && nt.passable && nt.terrain !== 'water' && nt.terrain !== 'rock') {
                  hasLand = true;
                }
              }
            }
            if (!hasLand) continue;
          }
          return { x, y, layer: center.layer };
        }
      }
    }
    return null;
  }

  /** Place an AdventureObject on the map, clearing obstacle/passability on its tile. */
  placeObject(params: {
    id?: string;
    type: MapObjectType;
    coord: MapCoord;
    name: string;
    ownerId?: string | null;
    data?: AdventureObjectData;
    fallbackTerrain?: TerrainType;
  }): AdventureObject {
    const id = params.id ?? `obj_${this.nextObjId++}`;
    const { coord } = params;
    const t = this.map.layers[coord.layer][coord.y][coord.x];
    const isSeaObject =
      params.type === 'boat' ||
      params.type === 'whirlpool' ||
      params.type === 'flotsam' ||
      params.type === 'sea_chest' ||
      params.type === 'buoy';

    if (isSeaObject) {
      t.terrain = 'water';
      t.passable = true;
      t.obstacleKind = undefined;
      t.decorKind = undefined;
    } else if (!t.passable || t.terrain === 'rock' || t.terrain === 'water') {
      t.terrain = params.fallbackTerrain ?? (coord.layer === 1 ? 'subterranean' : 'grass');
      t.passable = true;
      t.obstacleKind = undefined;
      t.decorKind = undefined;
    } else {
      t.decorKind = undefined;
    }

    // If an object was already on this tile, remove stale reference.
    if (t.objectId && this.map.objects[t.objectId]) {
      delete this.map.objects[t.objectId];
    }

    const obj: AdventureObject = {
      id,
      type: params.type,
      coord: { ...coord },
      name: params.name,
      ownerId: params.ownerId ?? null,
      data: params.data ?? {},
    };
    this.map.objects[id] = obj;
    t.objectId = id;
    return obj;
  }

  placeNeutralStack(
    coord: MapCoord,
    creatureId: CreatureId,
    count: number,
    disposition: NeutralDisposition = 'aggressive',
    neverFlee = false,
  ): AdventureObject {
    const def = CREATURES[creatureId];
    const name = count === 1 ? def.name : def.pluralName;
    return this.placeObject({
      type: 'neutral_stack',
      coord,
      name: `${name}`,
      data: {
        creatureId,
        stackCount: Math.max(1, Math.round(count)),
        disposition,
        neverFlee,
      },
    });
  }

  placeMine(
    coord: MapCoord,
    resourceType: ResourceType,
    ownerId: string | null = null,
    fallbackTerrain?: TerrainType,
  ): AdventureObject {
    return this.placeObject({
      type: 'mine',
      coord,
      name: MINE_NAMES[resourceType],
      ownerId,
      data: { resourceType },
      fallbackTerrain,
    });
  }

  placeDwelling(
    coord: MapCoord,
    creatureId: CreatureId,
    fallbackTerrain?: TerrainType,
  ): AdventureObject {
    const def = CREATURES[creatureId];
    return this.placeObject({
      type: 'dwelling',
      coord,
      name: `${def.name} Dwelling`,
      ownerId: null,
      data: {
        creatureId,
        availableCount: def.weeklyGrowth,
      },
      fallbackTerrain,
    });
  }

  placeResourcePile(
    coord: MapCoord,
    resourceType: ResourceType,
    amount: number,
    fallbackTerrain?: TerrainType,
  ): AdventureObject {
    return this.placeObject({
      type: 'resource_pile',
      coord,
      name: `${RESOURCE_META[resourceType].label} Pile`,
      data: {
        resourceType,
        resourceAmount: Math.max(1, Math.round(amount)),
      },
      fallbackTerrain,
    });
  }

  placeTreasureChest(
    coord: MapCoord,
    tier: 1 | 2 | 3,
    densityMult = 1.0,
    fallbackTerrain?: TerrainType,
  ): AdventureObject {
    const baseGold = tier === 1 ? 1000 : tier === 2 ? 1500 : 2000;
    const baseXp = tier === 1 ? 500 : tier === 2 ? 1000 : 1500;
    return this.placeObject({
      type: 'treasure_chest',
      coord,
      name: 'Treasure Chest',
      data: {
        goldAmount: Math.round((baseGold * densityMult) / 100) * 100,
        xpAmount: Math.round((baseXp * densityMult) / 100) * 100,
      },
      fallbackTerrain,
    });
  }

  placeArtifact(
    coord: MapCoord,
    artifactId: ArtifactId,
    fallbackTerrain?: TerrainType,
  ): AdventureObject {
    const def = ARTIFACTS[artifactId];
    return this.placeObject({
      type: 'artifact',
      coord,
      name: def?.name ?? 'Ancient Artifact',
      data: { artifactId },
      fallbackTerrain,
    });
  }

  placeSubterraneanGatePair(
    x: number,
    y: number,
    surfaceTerrain: TerrainType = 'grass',
  ): [AdventureObject, AdventureObject] {
    const surfCoord: MapCoord = { x, y, layer: 0 };
    const undCoord: MapCoord = { x, y, layer: 1 };
    const top = this.placeObject({
      type: 'subterranean_gate',
      coord: surfCoord,
      name: 'Subterranean Gate',
      data: { targetCoord: undCoord },
      fallbackTerrain: surfaceTerrain,
    });
    const bot = this.placeObject({
      type: 'subterranean_gate',
      coord: undCoord,
      name: 'Subterranean Gate',
      data: { targetCoord: surfCoord },
      fallbackTerrain: 'subterranean',
    });
    return [top, bot];
  }

  placeTwoWayMonolith(
    coord: MapCoord,
    channel: number,
    fallbackTerrain?: TerrainType,
  ): AdventureObject {
    return this.placeObject({
      type: 'monolith_two_way',
      coord,
      name: `Two-Way Monolith #${channel + 1}`,
      data: { portalChannel: channel },
      fallbackTerrain,
    });
  }

  placeOneWayMonolithPair(
    inCoord: MapCoord,
    outCoord: MapCoord,
    channel: number,
    fallbackTerrain?: TerrainType,
  ): [AdventureObject, AdventureObject] {
    const entrance = this.placeObject({
      type: 'monolith_one_way_in',
      coord: inCoord,
      name: `One-Way Monolith Entrance #${channel + 1}`,
      data: { portalChannel: channel, targetCoord: { ...outCoord } },
      fallbackTerrain,
    });
    const exit = this.placeObject({
      type: 'monolith_one_way_out',
      coord: outCoord,
      name: `One-Way Monolith Exit #${channel + 1}`,
      data: { portalChannel: channel },
      fallbackTerrain,
    });
    return [entrance, exit];
  }

  placeKeymasterTent(
    coord: MapCoord,
    keyColor: BorderGuardColor,
    fallbackTerrain?: TerrainType,
  ): AdventureObject {
    const label = keyColor.replace('_', ' ');
    return this.placeObject({
      type: 'keymaster_tent',
      coord,
      name: `${label.charAt(0).toUpperCase() + label.slice(1)} Keymaster's Tent`,
      data: { keyColor },
      fallbackTerrain,
    });
  }

  placeBorderGuard(
    coord: MapCoord,
    keyColor: BorderGuardColor,
    fallbackTerrain?: TerrainType,
  ): AdventureObject {
    const label = keyColor.replace('_', ' ');
    return this.placeObject({
      type: 'border_guard',
      coord,
      name: `${label.charAt(0).toUpperCase() + label.slice(1)} Border Guard`,
      data: { keyColor },
      fallbackTerrain,
    });
  }

  /** Count all obelisks and re-index their `obeliskIndex` sequentially. */
  finalizeObelisks(): number {
    let idx = 0;
    for (const obj of Object.values(this.map.objects)) {
      if (obj.type === 'obelisk') {
        obj.data.obeliskIndex = idx++;
        obj.data.visitedByPlayerIds = [];
      }
    }
    this.map.totalObelisks = idx;
    return idx;
  }
}

// -----------------------------------------------------------------------------
// 5. Built-in BFS Connectivity & Fairness Validator (`verifyMapFairness`)
// -----------------------------------------------------------------------------

export interface PlayerZoneMetrics {
  playerIndex: number;
  townId: string;
  townCoord: MapCoord;
  reachableOwnSawmill: boolean;
  reachableOwnOrePit: boolean;
  reachableOwnMines: number;
  reachableOtherTowns: number;
  reachableShipyard: boolean;
  reachableSubterraneanGate: boolean;
  reachableUnderground: boolean;
  reachableCenter: boolean;
  reachableGrail: boolean;
  zoneResourceValue: number;
  zoneGuardValue: number;
}

export interface MapFairnessReport {
  valid: boolean;
  playerCount: number;
  issues: string[];
  playerMetrics: PlayerZoneMetrics[];
  /** (max - min) / max across player home zones (0 = identical). */
  resourceVarianceRatio: number;
  /** (max - min) / max across player home zones (0 = identical). */
  guardVarianceRatio: number;
  grailValid: boolean;
  obeliskCount: number;
  /** IDs of non-consumed adventure objects unreachable from Player 0's town. */
  unreachableObjectIds: string[];
}

const WATER_OBJECT_TYPES = new Set<MapObjectType>([
  'boat',
  'flotsam',
  'sea_chest',
  'buoy',
  'whirlpool',
]);

export interface EnsureReachableResult {
  repaired: number;
  relocated: number;
  removed: number;
}

function estimateObjectResourceValue(obj: AdventureObject): number {
  if (obj.consumed) return 0;
  switch (obj.type) {
    case 'mine': {
      const rt = obj.data.resourceType ?? 'gold';
      // 14 days of yield converted to gold market equivalent
      return MINE_DAILY_YIELD[rt] * RESOURCE_META[rt].marketBaseValue * 14;
    }
    case 'resource_pile': {
      const rt = obj.data.resourceType ?? 'gold';
      return (obj.data.resourceAmount ?? 0) * RESOURCE_META[rt].marketBaseValue;
    }
    case 'treasure_chest':
      return obj.data.goldAmount ?? 1500;
    case 'campfire': {
      const rt = obj.data.secondaryResourceType ?? 'wood';
      return (
        (obj.data.goldAmount ?? 500) +
        (obj.data.secondaryResourceAmount ?? 5) * RESOURCE_META[rt].marketBaseValue
      );
    }
    case 'artifact': {
      const def = obj.data.artifactId ? ARTIFACTS[obj.data.artifactId] : undefined;
      return def ? Math.round(def.cost * 0.5) : 1000;
    }
    default:
      return 0;
  }
}

function estimateGuardValue(obj: AdventureObject): number {
  if (obj.consumed || obj.type !== 'neutral_stack') return 0;
  const cid = obj.data.creatureId;
  if (!cid) return 0;
  const def = CREATURES[cid];
  return (obj.data.stackCount ?? 1) * (def?.aiValue ?? 100);
}

/**
 * BFS reachability & symmetry fairness validator.
 * Verifies every player's starting town can reach:
 * - their Sawmill, Ore Pit, and mines
 * - expansion / center zones and every enemy player's starting town
 * - a coastal Shipyard (when ocean shipyards exist)
 * - a Subterranean Gate & underground cavern (when `hasUnderground` is true)
 * - the buried Grail tile (and verifies Grail tile is diggable land)
 * Also checks home-zone resource & neutral guard balance within tight tolerance.
 */
export function verifyMapFairness(
  map: AdventureMap,
  expectedPlayers?: number,
): MapFairnessReport {
  const { width, height, hasUnderground } = map;
  const layerSize = width * height;
  const issues: string[] = [];

  const allObjects = Object.values(map.objects);
  const startingTowns = allObjects
    .filter((o) => o.type === 'town' && o.ownerId !== null)
    .sort((a, b) => a.id.localeCompare(b.id));

  const playerCount = startingTowns.length;
  if (expectedPlayers !== undefined && playerCount !== expectedPlayers) {
    issues.push(
      `Expected ${expectedPlayers} player starting towns, found ${playerCount}.`,
    );
  }
  if (playerCount < 2) {
    issues.push(`Map must contain at least 2 starting towns (found ${playerCount}).`);
  }

  // Validate buried Grail coordinate.
  const gCoord = map.grail.coord;
  const grailTile = map.layers[gCoord.layer]?.[gCoord.y]?.[gCoord.x];
  const grailValid = Boolean(
    grailTile &&
      grailTile.passable &&
      grailTile.terrain !== 'water' &&
      grailTile.terrain !== 'rock' &&
      !grailTile.objectId,
  );
  if (!grailValid) {
    issues.push(
      `Grail at (${gCoord.x},${gCoord.y},L${gCoord.layer}) is not on an open diggable land tile.`,
    );
  }

  const obeliskCount = allObjects.filter((o) => o.type === 'obelisk').length;
  if (obeliskCount === 0) {
    issues.push('Map contains no Obelisks.');
  }

  const mapHasShipyards = allObjects.some(
    (o) => o.type === 'shipyard' || o.type === 'boat',
  );
  const mapHasSubGates = allObjects.some((o) => o.type === 'subterranean_gate');

  // Pre-build portal links for fast BFS.
  const portalLinks = new Map<number, number[]>();
  const keyOf = (x: number, y: number, layer: MapLayer) =>
    layer * layerSize + y * width + x;
  const link = (from: number, to: number) => {
    let arr = portalLinks.get(from);
    if (!arr) {
      arr = [];
      portalLinks.set(from, arr);
    }
    arr.push(to);
  };

  const twoWayGroups = new Map<number, AdventureObject[]>();
  const oneWayIn = new Map<number, AdventureObject[]>();
  const oneWayOut = new Map<number, AdventureObject[]>();
  const whirlpools: AdventureObject[] = [];

  for (const obj of allObjects) {
    const k = keyOf(obj.coord.x, obj.coord.y, obj.coord.layer);
    if (obj.type === 'subterranean_gate' && obj.data.targetCoord) {
      const tc = obj.data.targetCoord;
      link(k, keyOf(tc.x, tc.y, tc.layer));
    } else if (obj.type === 'monolith_two_way') {
      if (obj.data.targetCoord) {
        const tc = obj.data.targetCoord;
        link(k, keyOf(tc.x, tc.y, tc.layer));
      }
      if (obj.data.portalChannel !== undefined) {
        const arr = twoWayGroups.get(obj.data.portalChannel) ?? [];
        arr.push(obj);
        twoWayGroups.set(obj.data.portalChannel, arr);
      }
    } else if (obj.type === 'monolith_one_way_in') {
      if (obj.data.targetCoord) {
        const tc = obj.data.targetCoord;
        link(k, keyOf(tc.x, tc.y, tc.layer));
      }
      if (obj.data.portalChannel !== undefined) {
        const arr = oneWayIn.get(obj.data.portalChannel) ?? [];
        arr.push(obj);
        oneWayIn.set(obj.data.portalChannel, arr);
      }
    } else if (obj.type === 'monolith_one_way_out' && obj.data.portalChannel !== undefined) {
      const arr = oneWayOut.get(obj.data.portalChannel) ?? [];
      arr.push(obj);
      oneWayOut.set(obj.data.portalChannel, arr);
    } else if (obj.type === 'whirlpool') {
      whirlpools.push(obj);
    }
  }
  for (const g of twoWayGroups.values()) {
    for (let i = 0; i < g.length; i++) {
      for (let j = 0; j < g.length; j++) {
        if (i !== j) {
          link(
            keyOf(g[i].coord.x, g[i].coord.y, g[i].coord.layer),
            keyOf(g[j].coord.x, g[j].coord.y, g[j].coord.layer),
          );
        }
      }
    }
  }
  for (const [ch, ins] of oneWayIn.entries()) {
    const outs = oneWayOut.get(ch);
    if (!outs) continue;
    for (const inp of ins) {
      for (const out of outs) {
        link(
          keyOf(inp.coord.x, inp.coord.y, inp.coord.layer),
          keyOf(out.coord.x, out.coord.y, out.coord.layer),
        );
      }
    }
  }
  for (let i = 0; i < whirlpools.length; i++) {
    for (let j = 0; j < whirlpools.length; j++) {
      if (i !== j) {
        link(
          keyOf(whirlpools[i].coord.x, whirlpools[i].coord.y, whirlpools[i].coord.layer),
          keyOf(whirlpools[j].coord.x, whirlpools[j].coord.y, whirlpools[j].coord.layer),
        );
      }
    }
  }

  // Compute home-zone resource & guard totals per zoneId (1..playerCount).
  const zoneResources = new Map<number, number>();
  const zoneGuards = new Map<number, number>();
  for (const obj of allObjects) {
    const t = map.layers[obj.coord.layer][obj.coord.y][obj.coord.x];
    const zid = t.zoneId;
    if (zid === undefined || zid <= 0) continue;
    zoneResources.set(
      zid,
      (zoneResources.get(zid) ?? 0) + estimateObjectResourceValue(obj),
    );
    zoneGuards.set(zid, (zoneGuards.get(zid) ?? 0) + estimateGuardValue(obj));
  }

  const playerMetrics: PlayerZoneMetrics[] = [];
  const totalTiles = (hasUnderground ? 2 : 1) * layerSize;
  const visited = new Uint8Array(totalTiles);
  const queue = new Int32Array(totalTiles);
  const dirs8 = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

  const centerKey = keyOf(Math.floor(width / 2), Math.floor(height / 2), 0);
  const grailKey = keyOf(gCoord.x, gCoord.y, gCoord.layer);
  const unreachableObjectIds: string[] = [];

  for (let pIdx = 0; pIdx < startingTowns.length; pIdx++) {
    const town = startingTowns[pIdx];
    const startTile = map.layers[town.coord.layer][town.coord.y][town.coord.x];
    const homeZoneId = startTile.zoneId ?? pIdx + 1;

    visited.fill(0);
    let head = 0;
    let tail = 0;

    // Track keys discovered & deferred border guards waiting for those keys.
    const foundKeys = new Set<BorderGuardColor>();
    const waitingGuards = new Map<BorderGuardColor, number[]>();

    const startKey = keyOf(town.coord.x, town.coord.y, town.coord.layer);
    visited[startKey] = 1;
    queue[tail++] = startKey;

    let reachableShipyard = false;
    let reachableSubGate = false;
    let reachableUnderground = false;
    let reachableCenter = false;

    const enqueue = (k: number) => {
      if (k < 0 || k >= totalTiles || visited[k]) return;
      visited[k] = 1;
      queue[tail++] = k;
    };

    while (head < tail) {
      const cur = queue[head++];
      const layer = (cur >= layerSize ? 1 : 0) as MapLayer;
      const rem = cur - layer * layerSize;
      const cy = Math.floor(rem / width);
      const cx = rem - cy * width;
      const tile = map.layers[layer][cy][cx];

      if (layer === 1) reachableUnderground = true;
      if (tile.zoneId === 0 || cur === centerKey) reachableCenter = true;

      const obj = tile.objectId ? map.objects[tile.objectId] : undefined;
      if (obj) {
        if (obj.type === 'shipyard' || obj.type === 'boat') {
          reachableShipyard = true;
          // Unlock adjacent water tiles from shipyard/boat.
          for (const [dx, dy] of dirs8) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!inBounds(width, height, nx, ny)) continue;
            const nt = map.layers[layer][ny][nx];
            if (nt.passable && nt.terrain === 'water') {
              enqueue(keyOf(nx, ny, layer));
            }
          }
        }
        if (obj.type === 'subterranean_gate') {
          reachableSubGate = true;
        }
        if (obj.type === 'keymaster_tent' && obj.data.keyColor) {
          foundKeys.add(obj.data.keyColor);
          const deferred = waitingGuards.get(obj.data.keyColor);
          if (deferred) {
            for (const dk of deferred) enqueue(dk);
            waitingGuards.delete(obj.data.keyColor);
          }
        }
      }

      // Portal edges
      const pList = portalLinks.get(cur);
      if (pList) {
        for (let i = 0; i < pList.length; i++) {
          enqueue(pList[i]);
        }
      }

      // 8-way neighbors
      const onWater = tile.terrain === 'water';
      for (let d = 0; d < 8; d++) {
        const nx = cx + dirs8[d][0];
        const ny = cy + dirs8[d][1];
        if (!inBounds(width, height, nx, ny)) continue;
        const nt = map.layers[layer][ny][nx];
        if (!nt.passable || nt.terrain === 'rock') continue;

        if (d >= 4) {
          const adj1 = map.layers[layer][cy][nx];
          const adj2 = map.layers[layer][ny][cx];
          const w1 = adj1.terrain === 'water' && !adj1.bridge;
          const w2 = adj2.terrain === 'water' && !adj2.bridge;
          if (!onWater && nt.terrain !== 'water') {
            if (w1 && w2) continue;
          } else if (onWater && nt.terrain === 'water') {
            if (!w1 && !w2) continue;
          }
        }

        const nObj = nt.objectId ? map.objects[nt.objectId] : undefined;
        // Land can only step into water via an empty boat; water can step to water or disembark to land.
        if (!onWater && nt.terrain === 'water') {
          if (!(nObj && nObj.type === 'boat')) continue;
        }

        const nKey = keyOf(nx, ny, layer);
        if (visited[nKey]) continue;

        if (nObj && nObj.type === 'border_guard' && nObj.data.keyColor) {
          if (!foundKeys.has(nObj.data.keyColor)) {
            const list = waitingGuards.get(nObj.data.keyColor) ?? [];
            list.push(nKey);
            waitingGuards.set(nObj.data.keyColor, list);
            continue;
          }
        }

        enqueue(nKey);
      }
    }

    if (pIdx === 0) {
      for (const obj of allObjects) {
        if (obj.consumed) continue;
        const oLayer = obj.coord.layer;
        if (!hasUnderground && oLayer === 1) continue;
        const oKey = keyOf(obj.coord.x, obj.coord.y, oLayer);
        const oTile = map.layers[oLayer]?.[obj.coord.y]?.[obj.coord.x];
        if (!oTile || !visited[oKey]) {
          unreachableObjectIds.push(obj.id);
        }
      }
    }

    // Evaluate reachable landmarks for this player.
    let reachableOwnSawmill = false;
    let reachableOwnOrePit = false;
    let reachableOwnMines = 0;

    for (const obj of allObjects) {
      if (obj.type !== 'mine') continue;
      const k = keyOf(obj.coord.x, obj.coord.y, obj.coord.layer);
      if (!visited[k]) continue;
      const t = map.layers[obj.coord.layer][obj.coord.y][obj.coord.x];
      const inOwnZone =
        t.zoneId === homeZoneId ||
        dist(obj.coord.x, obj.coord.y, town.coord.x, town.coord.y) <=
          Math.max(16, Math.floor(width * 0.3));
      if (inOwnZone) {
        reachableOwnMines++;
        if (obj.data.resourceType === 'wood') reachableOwnSawmill = true;
        if (obj.data.resourceType === 'ore') reachableOwnOrePit = true;
      }
    }

    let reachableOtherTowns = 0;
    for (let j = 0; j < startingTowns.length; j++) {
      if (j === pIdx) continue;
      const other = startingTowns[j];
      const ok = keyOf(other.coord.x, other.coord.y, other.coord.layer);
      if (visited[ok]) reachableOtherTowns++;
    }

    const reachableGrail = Boolean(grailValid && visited[grailKey]);

    if (!reachableOwnSawmill) {
      issues.push(`Player ${pIdx} town cannot reach its home Sawmill.`);
    }
    if (!reachableOwnOrePit) {
      issues.push(`Player ${pIdx} town cannot reach its home Ore Pit.`);
    }
    if (reachableOtherTowns < startingTowns.length - 1) {
      issues.push(
        `Player ${pIdx} town can only reach ${reachableOtherTowns}/${startingTowns.length - 1} other player towns.`,
      );
    }
    if (mapHasShipyards && !reachableShipyard) {
      issues.push(`Player ${pIdx} town cannot reach any Shipyard or Boat.`);
    }
    if (hasUnderground && mapHasSubGates && (!reachableSubGate || !reachableUnderground)) {
      issues.push(`Player ${pIdx} town cannot reach the Underground via Subterranean Gate.`);
    }
    if (!reachableGrail) {
      issues.push(`Player ${pIdx} town cannot reach the buried Grail coordinate.`);
    }

    playerMetrics.push({
      playerIndex: pIdx,
      townId: town.data.townId ?? town.id,
      townCoord: { ...town.coord },
      reachableOwnSawmill,
      reachableOwnOrePit,
      reachableOwnMines,
      reachableOtherTowns,
      reachableShipyard,
      reachableSubterraneanGate: reachableSubGate,
      reachableUnderground,
      reachableCenter,
      reachableGrail,
      zoneResourceValue: zoneResources.get(homeZoneId) ?? 0,
      zoneGuardValue: zoneGuards.get(homeZoneId) ?? 0,
    });
  }

  if (unreachableObjectIds.length > 0) {
    issues.push(
      `Found ${unreachableObjectIds.length} unreachable adventure object(s) (first: ${unreachableObjectIds.slice(0, 5).join(', ')}).`,
    );
  }

  // Evaluate symmetry variance across players.
  const resVals = playerMetrics.map((m) => m.zoneResourceValue);
  const grdVals = playerMetrics.map((m) => m.zoneGuardValue);
  const maxRes = resVals.length > 0 ? Math.max(...resVals) : 0;
  const minRes = resVals.length > 0 ? Math.min(...resVals) : 0;
  const maxGrd = grdVals.length > 0 ? Math.max(...grdVals) : 0;
  const minGrd = grdVals.length > 0 ? Math.min(...grdVals) : 0;

  const resourceVarianceRatio = maxRes > 0 ? (maxRes - minRes) / maxRes : 0;
  const guardVarianceRatio = maxGrd > 0 ? (maxGrd - minGrd) / maxGrd : 0;

  if (resourceVarianceRatio > 0.15) {
    issues.push(
      `Home zone resource variance too high (${(resourceVarianceRatio * 100).toFixed(1)}% > 15%).`,
    );
  }
  if (guardVarianceRatio > 0.18) {
    issues.push(
      `Home zone guard difficulty variance too high (${(guardVarianceRatio * 100).toFixed(1)}% > 18%).`,
    );
  }

  return {
    valid: issues.length === 0,
    playerCount,
    issues,
    playerMetrics,
    resourceVarianceRatio,
    guardVarianceRatio,
    grailValid,
    obeliskCount,
    unreachableObjectIds,
  };
}

/**
 * Guarantees every non-consumed adventure object and the buried Grail are
 * reachable from the starting towns via land, portals, and naval access
 * (shipyards / boats / whirlpools). Should run AFTER `polishMapBiomeAndRoads`.
 */
export function ensureAllObjectsReachable(map: AdventureMap): EnsureReachableResult {
  const { width, height, hasUnderground } = map;
  const layerSize = width * height;
  const totalTiles = (hasUnderground ? 2 : 1) * layerSize;
  const keyOf = (x: number, y: number, layer: MapLayer) =>
    layer * layerSize + y * width + x;

  const dirs8: readonly [number, number][] = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

  const computeReachable = (): Uint8Array => {
    const visited = new Uint8Array(totalTiles);
    const queue = new Int32Array(totalTiles);
    let head = 0;
    let tail = 0;

    const portalLinks = new Map<number, number[]>();
    const link = (from: number, to: number) => {
      let arr = portalLinks.get(from);
      if (!arr) {
        arr = [];
        portalLinks.set(from, arr);
      }
      arr.push(to);
    };

    const twoWayGroups = new Map<number, AdventureObject[]>();
    const oneWayIn = new Map<number, AdventureObject[]>();
    const oneWayOut = new Map<number, AdventureObject[]>();
    const whirlpools: AdventureObject[] = [];

    for (const obj of Object.values(map.objects)) {
      if (obj.consumed) continue;
      if (!hasUnderground && obj.coord.layer === 1) continue;
      const k = keyOf(obj.coord.x, obj.coord.y, obj.coord.layer);
      if (obj.type === 'subterranean_gate' && obj.data.targetCoord) {
        const tc = obj.data.targetCoord;
        if (hasUnderground || tc.layer === 0) link(k, keyOf(tc.x, tc.y, tc.layer));
      } else if (obj.type === 'monolith_two_way') {
        if (obj.data.targetCoord) {
          const tc = obj.data.targetCoord;
          if (hasUnderground || tc.layer === 0) link(k, keyOf(tc.x, tc.y, tc.layer));
        }
        if (obj.data.portalChannel !== undefined) {
          const arr = twoWayGroups.get(obj.data.portalChannel) ?? [];
          arr.push(obj);
          twoWayGroups.set(obj.data.portalChannel, arr);
        }
      } else if (obj.type === 'monolith_one_way_in') {
        if (obj.data.targetCoord) {
          const tc = obj.data.targetCoord;
          if (hasUnderground || tc.layer === 0) link(k, keyOf(tc.x, tc.y, tc.layer));
        }
        if (obj.data.portalChannel !== undefined) {
          const arr = oneWayIn.get(obj.data.portalChannel) ?? [];
          arr.push(obj);
          oneWayIn.set(obj.data.portalChannel, arr);
        }
      } else if (obj.type === 'monolith_one_way_out' && obj.data.portalChannel !== undefined) {
        const arr = oneWayOut.get(obj.data.portalChannel) ?? [];
        arr.push(obj);
        oneWayOut.set(obj.data.portalChannel, arr);
      } else if (obj.type === 'whirlpool') {
        whirlpools.push(obj);
      }
    }

    for (const g of twoWayGroups.values()) {
      for (let i = 0; i < g.length; i++) {
        for (let j = 0; j < g.length; j++) {
          if (i !== j) {
            link(
              keyOf(g[i].coord.x, g[i].coord.y, g[i].coord.layer),
              keyOf(g[j].coord.x, g[j].coord.y, g[j].coord.layer),
            );
          }
        }
      }
    }
    for (const [ch, ins] of oneWayIn.entries()) {
      const outs = oneWayOut.get(ch);
      if (!outs) continue;
      for (const inp of ins) {
        for (const out of outs) {
          link(
            keyOf(inp.coord.x, inp.coord.y, inp.coord.layer),
            keyOf(out.coord.x, out.coord.y, out.coord.layer),
          );
        }
      }
    }
    for (let i = 0; i < whirlpools.length; i++) {
      for (let j = 0; j < whirlpools.length; j++) {
        if (i !== j) {
          link(
            keyOf(whirlpools[i].coord.x, whirlpools[i].coord.y, whirlpools[i].coord.layer),
            keyOf(whirlpools[j].coord.x, whirlpools[j].coord.y, whirlpools[j].coord.layer),
          );
        }
      }
    }

    const foundKeys = new Set<BorderGuardColor>();
    const waitingGuards = new Map<BorderGuardColor, number[]>();
    const enqueue = (k: number) => {
      if (k < 0 || k >= totalTiles || visited[k]) return;
      visited[k] = 1;
      queue[tail++] = k;
    };

    const startingTowns = Object.values(map.objects).filter(
      (o) => !o.consumed && o.type === 'town' && o.ownerId !== null,
    );
    for (const town of startingTowns) {
      enqueue(keyOf(town.coord.x, town.coord.y, town.coord.layer));
    }

    while (head < tail) {
      const cur = queue[head++];
      const layer = (cur >= layerSize ? 1 : 0) as MapLayer;
      const rem = cur - layer * layerSize;
      const cy = Math.floor(rem / width);
      const cx = rem - cy * width;
      const tile = map.layers[layer][cy][cx];

      const obj = tile.objectId ? map.objects[tile.objectId] : undefined;
      if (obj) {
        if (obj.type === 'shipyard' || obj.type === 'boat') {
          for (const [dx, dy] of dirs8) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!inBounds(width, height, nx, ny)) continue;
            const nt = map.layers[layer][ny][nx];
            if (nt.passable && nt.terrain === 'water') {
              enqueue(keyOf(nx, ny, layer));
            }
          }
        }
        if (obj.type === 'keymaster_tent' && obj.data.keyColor) {
          foundKeys.add(obj.data.keyColor);
          const deferred = waitingGuards.get(obj.data.keyColor);
          if (deferred) {
            for (const dk of deferred) enqueue(dk);
            waitingGuards.delete(obj.data.keyColor);
          }
        }
      }

      const pList = portalLinks.get(cur);
      if (pList) {
        for (let i = 0; i < pList.length; i++) enqueue(pList[i]);
      }

      const onWater = tile.terrain === 'water';
      for (let d = 0; d < 8; d++) {
        const nx = cx + dirs8[d][0];
        const ny = cy + dirs8[d][1];
        if (!inBounds(width, height, nx, ny)) continue;
        const nt = map.layers[layer][ny][nx];
        if (!nt.passable || nt.terrain === 'rock') continue;

        if (d >= 4) {
          const adj1 = map.layers[layer][cy][nx];
          const adj2 = map.layers[layer][ny][cx];
          const w1 = adj1.terrain === 'water' && !adj1.bridge;
          const w2 = adj2.terrain === 'water' && !adj2.bridge;
          if (!onWater && nt.terrain !== 'water') {
            if (w1 && w2) continue;
          } else if (onWater && nt.terrain === 'water') {
            if (!w1 && !w2) continue;
          }
        }

        const nObj = nt.objectId ? map.objects[nt.objectId] : undefined;
        if (!onWater && nt.terrain === 'water') {
          if (!(nObj && nObj.type === 'boat')) continue;
        }

        const nKey = keyOf(nx, ny, layer);
        if (visited[nKey]) continue;
        if (nObj && nObj.type === 'border_guard' && nObj.data.keyColor) {
          if (!foundKeys.has(nObj.data.keyColor)) {
            const list = waitingGuards.get(nObj.data.keyColor) ?? [];
            list.push(nKey);
            waitingGuards.set(nObj.data.keyColor, list);
            continue;
          }
        }
        enqueue(nKey);
      }
    }

    return visited;
  };

  const inferLandTerrain = (layer: MapLayer, x: number, y: number): TerrainType => {
    for (const [dx, dy] of dirs8) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(width, height, nx, ny)) continue;
      const nt = map.layers[layer][ny][nx];
      if (nt.passable && nt.terrain !== 'water' && nt.terrain !== 'rock') {
        return nt.terrain;
      }
    }
    return layer === 1 ? 'subterranean' : 'grass';
  };

  const findNearestReachableLand = (
    visited: Uint8Array,
    layer: MapLayer,
    tx: number,
    ty: number,
    requireEmpty: boolean,
  ): MapCoord | null => {
    let best: MapCoord | null = null;
    let bestD2 = Number.POSITIVE_INFINITY;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        if (!visited[keyOf(x, y, layer)]) continue;
        const t = map.layers[layer][y][x];
        if (!t.passable || t.terrain === 'water' || t.terrain === 'rock') continue;
        if (requireEmpty && t.objectId) continue;
        if (
          requireEmpty &&
          map.grail.coord.layer === layer &&
          map.grail.coord.x === x &&
          map.grail.coord.y === y
        ) {
          continue;
        }
        const d2 = distSq(x, y, tx, ty);
        if (d2 < bestD2) {
          bestD2 = d2;
          best = { x, y, layer };
        }
      }
    }
    return best;
  };

  const findNearestReachableWater = (
    visited: Uint8Array,
    layer: MapLayer,
    tx: number,
    ty: number,
  ): MapCoord | null => {
    let best: MapCoord | null = null;
    let bestD2 = Number.POSITIVE_INFINITY;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        if (!visited[keyOf(x, y, layer)]) continue;
        const t = map.layers[layer][y][x];
        if (!t.passable || t.terrain !== 'water' || t.objectId) continue;
        const d2 = distSq(x, y, tx, ty);
        if (d2 < bestD2) {
          bestD2 = d2;
          best = { x, y, layer };
        }
      }
    }
    return best;
  };

  const canCarveLandCorridor = (
    from: MapCoord,
    to: MapCoord,
  ): boolean => {
    const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1) * 2;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const px = Math.round(from.x + (to.x - from.x) * f);
      const py = Math.round(from.y + (to.y - from.y) * f);
      if (px <= 0 || py <= 0 || px >= width - 1 || py >= height - 1) return false;
      const t = map.layers[from.layer][py][px];
      if (t.terrain === 'water') return false;
    }
    return true;
  };

  const carveLandCorridor = (
    visited: Uint8Array,
    from: MapCoord,
    to: MapCoord,
    fallbackTerrain: TerrainType,
  ): void => {
    const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1) * 2;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const px = Math.round(from.x + (to.x - from.x) * f);
      const py = Math.round(from.y + (to.y - from.y) * f);
      if (px <= 0 || py <= 0 || px >= width - 1 || py >= height - 1) continue;
      const t = map.layers[from.layer][py][px];
      if (!t.passable || t.terrain === 'rock') {
        t.terrain = fallbackTerrain;
        t.passable = true;
        t.obstacleKind = undefined;
      }
      visited[keyOf(px, py, from.layer)] = 1;
    }
  };

  const removeObjectCleanly = (obj: AdventureObject): void => {
    const t = map.layers[obj.coord.layer]?.[obj.coord.y]?.[obj.coord.x];
    if (t && t.objectId === obj.id) {
      t.objectId = undefined;
    }
    delete map.objects[obj.id];
  };

  let repaired = 0;
  let relocated = 0;
  let removed = 0;
  let visited = computeReachable();

  // Pass 1: Repair or relocate unreachable land objects (portals/shipyards/keymasters first)
  const objectsList = Object.values(map.objects);
  const priorityOrder = (o: AdventureObject): number => {
    if (
      o.type === 'subterranean_gate' ||
      o.type === 'shipyard' ||
      o.type === 'keymaster_tent' ||
      o.type === 'monolith_two_way' ||
      o.type === 'monolith_one_way_in' ||
      o.type === 'monolith_one_way_out'
    ) {
      return 0;
    }
    return 1;
  };
  objectsList.sort((a, b) => priorityOrder(a) - priorityOrder(b));

  for (const obj of objectsList) {
    if (!map.objects[obj.id] || obj.consumed) continue;
    const layer = obj.coord.layer;
    if (!hasUnderground && layer === 1) continue;
    if (WATER_OBJECT_TYPES.has(obj.type)) continue;

    const tile = map.layers[layer]?.[obj.coord.y]?.[obj.coord.x];
    if (!tile) {
      removeObjectCleanly(obj);
      removed++;
      continue;
    }

    const oKey = keyOf(obj.coord.x, obj.coord.y, layer);
    const tileUnwalkable = !tile.passable || tile.terrain === 'rock';
    if (visited[oKey] && !tileUnwalkable) continue;

    // 1. Ensure object's own tile is passable land
    const terrain = inferLandTerrain(layer, obj.coord.x, obj.coord.y);
    if (tileUnwalkable || tile.terrain === 'water') {
      if (obj.type !== 'shipyard') {
        tile.terrain = terrain;
        tile.passable = true;
        tile.obstacleKind = undefined;
      } else {
        tile.passable = true;
        tile.obstacleKind = undefined;
      }
    }

    // 2. Find nearest reachable land tile on same layer and try carving non-water corridor
    const targetLand = findNearestReachableLand(visited, layer, obj.coord.x, obj.coord.y, false);
    if (targetLand && canCarveLandCorridor(obj.coord, targetLand)) {
      carveLandCorridor(visited, obj.coord, targetLand, terrain);
      repaired++;
      if (priorityOrder(obj) === 0) {
        // Re-run BFS immediately so gates/shipyards/keymasters unlock their connected zones
        visited = computeReachable();
      }
      continue;
    }

    // 3. Relocate to nearest free reachable land tile on same layer (or layer 0 fallback)
    const freeSpot =
      findNearestReachableLand(visited, layer, obj.coord.x, obj.coord.y, true) ??
      (layer === 1 ? findNearestReachableLand(visited, 0, obj.coord.x, obj.coord.y, true) : null);

    if (freeSpot && obj.type !== 'town') {
      if (tile.objectId === obj.id) tile.objectId = undefined;
      obj.coord = { ...freeSpot };
      const destTile = map.layers[freeSpot.layer][freeSpot.y][freeSpot.x];
      destTile.objectId = obj.id;
      visited[keyOf(freeSpot.x, freeSpot.y, freeSpot.layer)] = 1;
      relocated++;
    } else if (obj.type !== 'town') {
      removeObjectCleanly(obj);
      removed++;
    }
  }

  // Re-sync reachability after land repairs (shipyards/portals may have opened water & islands)
  visited = computeReachable();

  // Pass 2: Handle any unreachable water objects
  for (const obj of Object.values(map.objects)) {
    if (obj.consumed || !WATER_OBJECT_TYPES.has(obj.type)) continue;
    const layer = obj.coord.layer;
    if (!hasUnderground && layer === 1) continue;
    const oKey = keyOf(obj.coord.x, obj.coord.y, layer);
    if (visited[oKey]) continue;

    const freeWater = findNearestReachableWater(visited, layer, obj.coord.x, obj.coord.y);
    if (freeWater) {
      const oldTile = map.layers[layer]?.[obj.coord.y]?.[obj.coord.x];
      if (oldTile && oldTile.objectId === obj.id) oldTile.objectId = undefined;
      obj.coord = { ...freeWater };
      const destTile = map.layers[freeWater.layer][freeWater.y][freeWater.x];
      destTile.objectId = obj.id;
      visited[keyOf(freeWater.x, freeWater.y, freeWater.layer)] = 1;
      relocated++;
    } else {
      removeObjectCleanly(obj);
      removed++;
    }
  }

  // Pass 3: Verify buried Grail sits on a reachable, open, non-water land tile
  const gc = map.grail.coord;
  const gTile = map.layers[gc.layer]?.[gc.y]?.[gc.x];
  const gOk = Boolean(
    gTile &&
      visited[keyOf(gc.x, gc.y, gc.layer)] &&
      gTile.passable &&
      gTile.terrain !== 'water' &&
      gTile.terrain !== 'rock' &&
      !gTile.objectId,
  );
  if (!gOk) {
    const fallback =
      findNearestReachableLand(visited, gc.layer, gc.x, gc.y, true) ??
      findNearestReachableLand(visited, 0, Math.floor(width / 2), Math.floor(height / 2), true);
    if (fallback) {
      map.grail.coord = fallback;
      repaired++;
    }
  }

  // Pass 4: Final visual cohesion sweep after reachability carving —
  // prune any newly orphaned 0-cardinal-neighbor road stubs or isolated 1-tile forest/mountain speckles.
  // Intentional focal props (ruins, standing_stones, boulder, cavern_fungi, stalagmite, bone_cairn)
  // and walkable bridge tiles are preserved.
  const cardinalDirs: Array<[number, number]> = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  const activeLayers = map.hasUnderground ? 2 : 1;
  for (let l = 0; l < activeLayers; l++) {
    const grid = map.layers[l];
    const clearObs: Array<[number, number]> = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const tile = grid[y][x];
        if (tile.road !== 'none' && !tile.bridge) {
          let cRoads = 0;
          for (const [dx, dy] of cardinalDirs) {
            const nt = grid[y + dy]?.[x + dx];
            if (nt && (nt.road !== 'none' || nt.bridge)) cRoads++;
          }
          if (cRoads === 0) tile.road = 'none';
        }
        if (tile.obstacleKind === 'forest' || tile.obstacleKind === 'mountain') {
          let obsNeighbors = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nt = grid[y + dy]?.[x + dx];
              if (nt && nt.obstacleKind) obsNeighbors++;
            }
          }
          if (obsNeighbors === 0) clearObs.push([x, y]);
        }
        if (tile.obstacleKind === 'waterfall_cliff') {
          let hasMtn = false;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nt = grid[y + dy]?.[x + dx];
              if (nt && (nt.obstacleKind === 'mountain' || nt.obstacleKind === 'waterfall_cliff')) {
                hasMtn = true;
              }
            }
          }
          if (!hasMtn) {
            tile.obstacleKind = 'boulder';
          }
        }
        if (tile.decorKind && (!tile.passable || tile.objectId || tile.road !== 'none' || tile.terrain === 'water' || tile.terrain === 'rock')) {
          tile.decorKind = undefined;
        }
      }
    }
    for (const [x, y] of clearObs) {
      grid[y][x].obstacleKind = undefined;
      grid[y][x].passable = true;
    }
  }

  // Keep totalObelisks synced in case any obelisk had to be removed
  map.totalObelisks = Object.values(map.objects).filter(
    (o) => !o.consumed && o.type === 'obelisk',
  ).length;

  return { repaired, relocated, removed };
}

/**
 * Converts narrow road crossings over water (or lava ravines) into walkable,
 * visually cohesive stone or wooden bridges with clean bridgehead approaches.
 */
export function stampRiverBridges(
  map: AdventureMap,
  preferredStyle: 'stone' | 'wood' = 'stone',
): number {
  const { width, height } = map;
  const grid = map.layers[0];
  let bridgesPlaced = 0;

  const isWater = (t: MapTile | undefined): boolean =>
    Boolean(t && t.terrain === 'water' && !t.bridge);

  const isLava = (t: MapTile | undefined): boolean =>
    Boolean(t && t.terrain === 'lava' && !t.bridge);

  const isChannel = (t: MapTile | undefined): boolean => isWater(t) || isLava(t);

  const isLandRoad = (t: MapTile | undefined): boolean =>
    Boolean(t && t.passable && t.road !== 'none' && !t.bridge && t.terrain !== 'water');

  const isNonLavaLandRoad = (t: MapTile | undefined): boolean =>
    Boolean(isLandRoad(t) && t!.terrain !== 'lava');

  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const tile = grid[y][x];
      if (tile.objectId) continue;
      if (tile.road === 'none' && !isChannel(tile)) continue;

      const n = grid[y - 1]?.[x];
      const s = grid[y + 1]?.[x];
      const w = grid[y]?.[x - 1];
      const e = grid[y]?.[x + 1];

      const lavaCrossing =
        isLava(tile) &&
        ((isNonLavaLandRoad(w) && isNonLavaLandRoad(e) && isLava(n) && isLava(s)) ||
          (isNonLavaLandRoad(n) && isNonLavaLandRoad(s) && isLava(w) && isLava(e)));

      // Case A: Road crosses North-South water channel (East-West bridge)
      const roadRunsEW = (isLandRoad(w) || isLandRoad(e)) && !(isLandRoad(n) && isLandRoad(s));
      const waterRunsNS =
        (isWater(n) || isWater(grid[y - 2]?.[x])) &&
        (isWater(s) || isWater(grid[y + 2]?.[x]));
      // Case B: Road crosses East-West water channel (North-South bridge)
      const roadRunsNS = (isLandRoad(n) || isLandRoad(s)) && !(isLandRoad(w) && isLandRoad(e));
      const waterRunsEW =
        (isWater(w) || isWater(grid[y]?.[x - 2])) &&
        (isWater(e) || isWater(grid[y]?.[x + 2]));

      const bridgeFromWater =
        isWater(tile) && ((isLandRoad(w) && isLandRoad(e)) || (isLandRoad(n) && isLandRoad(s)));
      const bridgeOnRoad = tile.road !== 'none' && ((roadRunsEW && waterRunsNS) || (roadRunsNS && waterRunsEW));

      if (!bridgeFromWater && !bridgeOnRoad && !lavaCrossing) continue;

      let horizontal = false;
      if (lavaCrossing) {
        horizontal = isNonLavaLandRoad(w) && isNonLavaLandRoad(e);
      } else if (bridgeFromWater) {
        horizontal = isLandRoad(w) && isLandRoad(e);
      } else {
        horizontal = roadRunsEW && waterRunsNS;
      }

      // Avoid double-widening bridges into blobs next to an existing parallel bridge
      const parallelAdj = horizontal
        ? Boolean(n?.bridge || s?.bridge)
        : Boolean(w?.bridge || e?.bridge);
      if (parallelAdj) continue;

      // Ensure narrow crossing (not an open ocean tile)
      const spanOk = horizontal
        ? (isLandRoad(w) || Boolean(w?.bridge)) || (isLandRoad(e) || Boolean(e?.bridge))
        : (isLandRoad(n) || Boolean(n?.bridge)) || (isLandRoad(s) || Boolean(s?.bridge));
      if (!spanOk) continue;

      const style: 'stone' | 'wood' =
        tile.road === 'cobblestone' ? 'stone' : preferredStyle;
      const bridgeKind: MapBridgeKind = horizontal
        ? style === 'stone'
          ? 'stone_h'
          : 'wood_h'
        : style === 'stone'
          ? 'stone_v'
          : 'wood_v';

      tile.terrain = 'dirt';
      tile.passable = true;
      tile.obstacleKind = undefined;
      tile.decorKind = undefined;
      tile.road = tile.road === 'none' ? (style === 'stone' ? 'cobblestone' : 'dirt') : tile.road;
      tile.bridge = bridgeKind;
      bridgesPlaced++;

      // Clear any blocking prop right on the bridgehead approach tiles
      const heads = horizontal
        ? [w, e]
        : [n, s];
      for (const h of heads) {
        if (h && !h.objectId && h.terrain !== 'water' && h.terrain !== 'rock') {
          h.passable = true;
          h.obstacleKind = undefined;
          h.decorKind = undefined;
        }
      }
    }
  }

  return bridgesPlaced;
}

/**
 * Eliminates ugly 2×2 solid road blobs and tight 1-tile hollow road donuts while
 * preserving 4-connected continuity across junctions, towns, objects, and bridges.
 */
export function cleanRoadClumps(map: AdventureMap): number {
  const { width, height } = map;
  const activeLayers = map.hasUnderground ? 2 : 1;
  const dirs4: ReadonlyArray<[number, number]> = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  let removed = 0;

  for (let l = 0; l < activeLayers; l++) {
    const grid = map.layers[l];

    const isRoadTile = (x: number, y: number): boolean => {
      const t = grid[y]?.[x];
      return Boolean(t && (t.road !== 'none' || t.bridge));
    };

    const isBridgeAxisApproach = (x: number, y: number): boolean => {
      const wB = grid[y]?.[x - 1]?.bridge;
      const eB = grid[y]?.[x + 1]?.bridge;
      if ((wB && wB.endsWith('_h')) || (eB && eB.endsWith('_h'))) return true;
      const nB = grid[y - 1]?.[x]?.bridge;
      const sB = grid[y + 1]?.[x]?.bridge;
      if ((nB && nB.endsWith('_v')) || (sB && sB.endsWith('_v'))) return true;
      return false;
    };

    const canSafelyRemove = (
      x: number,
      y: number,
      allowNonTownObject = false,
      allowBridgeApproach = false,
    ): boolean => {
      const t = grid[y]?.[x];
      if (!t || t.road === 'none' || t.bridge) return false;
      if (!allowBridgeApproach && isBridgeAxisApproach(x, y)) return false;
      if (t.objectId) {
        if (!allowNonTownObject) return false;
        const obj = map.objects[t.objectId];
        if (
          obj &&
          (obj.type === 'town' ||
            obj.type === 'subterranean_gate' ||
            obj.type === 'monolith_two_way' ||
            obj.type === 'monolith_one_way_in' ||
            obj.type === 'monolith_one_way_out')
        ) {
          return false;
        }
      }
      return true;
    };

    const localConnected = (
      cx: number,
      cy: number,
      skipX: number,
      skipY: number,
      halfWin: number,
      targets?: Array<[number, number]>,
    ): boolean => {
      const x0 = Math.max(0, cx - halfWin);
      const x1 = Math.min(width - 1, cx + halfWin);
      const y0 = Math.max(0, cy - halfWin);
      const y1 = Math.min(height - 1, cy + halfWin);
      const seeds: Array<[number, number]> = [];
      if (targets && targets.length > 0) {
        for (const [tx, ty] of targets) {
          if (tx === skipX && ty === skipY) continue;
          if (isRoadTile(tx, ty)) seeds.push([tx, ty]);
        }
      } else {
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            if (x === skipX && y === skipY) continue;
            if (isRoadTile(x, y)) seeds.push([x, y]);
          }
        }
      }
      if (seeds.length <= 1) return true;

      const winW = x1 - x0 + 1;
      const winH = y1 - y0 + 1;
      const seen = new Uint8Array(winW * winH);
      const qx: number[] = [seeds[0][0]];
      const qy: number[] = [seeds[0][1]];
      seen[(seeds[0][1] - y0) * winW + (seeds[0][0] - x0)] = 1;
      let head = 0;

      while (head < qx.length) {
        const px = qx[head];
        const py = qy[head];
        head++;
        for (const [dx, dy] of dirs4) {
          const nx = px + dx;
          const ny = py + dy;
          if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
          if (nx === skipX && ny === skipY) continue;
          if (!isRoadTile(nx, ny)) continue;
          const si = (ny - y0) * winW + (nx - x0);
          if (seen[si]) continue;
          seen[si] = 1;
          qx.push(nx);
          qy.push(ny);
        }
      }

      for (const [tx, ty] of seeds) {
        if (tx < x0 || tx > x1 || ty < y0 || ty > y1) continue;
        if (!seen[(ty - y0) * winW + (tx - x0)]) return false;
      }
      return true;
    };

    const scoreCandidate = (x: number, y: number): number => {
      const t = grid[y][x];
      let s = t.road === 'cobblestone' ? 10 : 0;
      if (t.objectId) s += 3;
      let adj = 0;
      for (const [dx, dy] of dirs4) {
        if (isRoadTile(x + dx, y + dy)) adj++;
      }
      s += adj;
      return s;
    };

    for (let pass = 0; pass < 4; pass++) {
      let changed = 0;

      // 1. Break every 2×2 solid road quad while preserving local 4-connectivity
      for (let y = 1; y < height - 2; y++) {
        for (let x = 1; x < width - 2; x++) {
          if (
            !isRoadTile(x, y) ||
            !isRoadTile(x + 1, y) ||
            !isRoadTile(x, y + 1) ||
            !isRoadTile(x + 1, y + 1)
          ) {
            continue;
          }
          const quad: Array<[number, number]> = [
            [x, y],
            [x + 1, y],
            [x, y + 1],
            [x + 1, y + 1],
          ];
          const cands = quad
            .filter(([cx, cy]) => canSafelyRemove(cx, cy, true))
            .sort((a, b) => scoreCandidate(a[0], a[1]) - scoreCandidate(b[0], b[1]));

          let broke = false;
          for (const [cx, cy] of cands) {
            const targets: Array<[number, number]> = [...quad];
            for (const [dx, dy] of dirs4) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (isRoadTile(nx, ny)) targets.push([nx, ny]);
            }
            if (localConnected(cx, cy, cx, cy, 3, targets)) {
              grid[cy][cx].road = 'none';
              removed++;
              changed++;
              broke = true;
              break;
            }
          }
          // Fallback: if every cardinal neighbor couldn't be preserved simultaneously, still dissolve the blob
          // as long as the other 3 quad tiles stay connected (preserving corner integrity).
          if (!broke && cands.length > 0) {
            for (const [cx, cy] of cands) {
              if (localConnected(cx, cy, cx, cy, 3, quad)) {
                grid[cy][cx].road = 'none';
                removed++;
                changed++;
                break;
              }
            }
          }
        }
      }

      // 2. Collapse tight 1-tile hollow donut loops (non-road tile ringed on all 4 cardinal sides)
      for (let y = 2; y < height - 2; y++) {
        for (let x = 2; x < width - 2; x++) {
          if (isRoadTile(x, y)) continue;
          const ring: Array<[number, number]> = [
            [x, y - 1],
            [x + 1, y],
            [x, y + 1],
            [x - 1, y],
          ];
          if (!ring.every(([rx, ry]) => isRoadTile(rx, ry))) continue;

          const cands = ring
            .filter(([rx, ry]) => canSafelyRemove(rx, ry))
            .sort((a, b) => scoreCandidate(a[0], a[1]) - scoreCandidate(b[0], b[1]));

          for (const [rx, ry] of cands) {
            if (localConnected(x, y, rx, ry, 3, ring)) {
              grid[ry][rx].road = 'none';
              removed++;
              changed++;
              break;
            }
          }
        }
      }

      if (changed === 0) break;
    }
  }

  return removed;
}
