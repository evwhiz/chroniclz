// =============================================================================
// Heroes of Might & Magic — PixiJS v8 WebGL Effects & Lighting Suite
// =============================================================================
// Provides:
// - Subtle GPU Bloom / Glow layer (additive BlurFilter emissive pass)
// - Dynamic Point Lighting overlay (Surface warm light, Underground lantern
//   pools, Necropolis eerie violet-cyan bloom)
// - Pooled Additive Particle Engine (Fireball, Chain Lightning, Death Cloud,
//   Archangel Resurrection beam, Implosion vortex, healing sparkles, treasure
//   coin bursts, catapult rock debris, ambient fireflies/ash motes)
// - Motion Trails (hero hoof/cloak trails, boat water wakes, spell & arrow
//   projectiles with ribbon trails)
// - Floating damage / reward popups & Morale/Luck starburst badges

import {
  BlurFilter,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
} from 'pixi.js';
import type { SpriteFactory } from './spriteFactory';
import {
  getGraphicsQualityProfile,
  type GraphicsQuality,
} from './graphicsQuality';

export type AmbientLightingMode =
  | 'surface'
  | 'underground'
  | 'necropolis'
  | 'combat_castle'
  | 'combat_necropolis'
  | 'combat_rampart'
  | 'combat_tower'
  | 'combat_inferno'
  | 'town_castle'
  | 'town_necropolis'
  | 'town_rampart'
  | 'town_tower'
  | 'town_inferno';

export interface DynamicLightSpec {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: number;
  intensity: number;
  flicker?: number;
  bloom?: boolean;
}

export type ProjectileStyle =
  | 'arrow'
  | 'fire'
  | 'ice'
  | 'lightning'
  | 'death'
  | 'holy'
  | 'boulder';

export type BadgeBurstKind =
  | 'morale_good'
  | 'morale_bad'
  | 'luck_good'
  | 'luck_bad';

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  startAlpha: number;
  rotationSpeed: number;
  inBloom: boolean;
}

interface AmbientMote {
  sprite: Sprite;
  baseX: number;
  baseY: number;
  vx: number;
  vy: number;
  phase: number;
  speed: number;
  alpha: number;
}

interface LightningBolt {
  graphics: Graphics;
  life: number;
  maxLife: number;
}

interface WakeRing {
  graphics: Graphics;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  startRadius: number;
  endRadius: number;
  color: number;
}

interface ActiveProjectile {
  container: Container;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  arcHeight: number;
  elapsed: number;
  duration: number;
  trailColor: number;
  trailTimer: number;
  resolve: () => void;
}

interface FloatingPopup {
  text: Text;
  vy: number;
  life: number;
  maxLife: number;
}

export class EffectsManager {
  /** Container for additive GPU-blurred emissive blooms (torches, portals, spells). */
  public readonly bloomLayer = new Container();
  /** Container for ambient tint + dynamic point light pools. */
  public readonly lightingLayer = new Container();
  /** Container for ribbon/afterimage trails and boat water wakes. */
  public readonly trailLayer = new Container();
  /** Container for crisp additive particles, lightning bolts, and projectiles. */
  public readonly particleLayer = new Container();
  /** Container for floating damage/gold/XP popups and Morale/Luck badges. */
  public readonly popupLayer = new Container();

  private readonly sprites: SpriteFactory;
  private readonly ambientWash = new Graphics();
  private readonly lightContainer = new Container();
  private readonly bloomLightContainer = new Container();
  private readonly ambientMotesContainer = new Container();

  private readonly lightSprites = new Map<
    string,
    { sprite: Sprite; bloomSprite?: Sprite; spec: DynamicLightSpec }
  >();
  private readonly particles: Particle[] = [];
  private readonly ambientMotes: AmbientMote[] = [];
  private readonly lightningBolts: LightningBolt[] = [];
  private readonly wakeRings: WakeRing[] = [];
  private readonly projectiles: ActiveProjectile[] = [];
  private readonly popups: FloatingPopup[] = [];

  private elapsedTime = 0;
  private ambientMode: AmbientLightingMode = 'surface';
  private boundsW = 1280;
  private boundsH = 720;
  private quality: GraphicsQuality = 'high';
  private bloomFilter: BlurFilter | null = null;

  constructor(sprites: SpriteFactory, quality: GraphicsQuality = 'high') {
    this.sprites = sprites;
    this.quality = quality;

    this.bloomLayer.eventMode = 'none';
    this.bloomLayer.addChild(this.bloomLightContainer);
    this.applyBloomQuality();

    this.lightingLayer.eventMode = 'none';
    this.lightingLayer.addChild(this.ambientWash);
    this.lightingLayer.addChild(this.lightContainer);

    this.trailLayer.eventMode = 'none';
    this.particleLayer.eventMode = 'none';
    this.particleLayer.addChild(this.ambientMotesContainer);
    this.popupLayer.eventMode = 'none';
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.applyBloomQuality();
    this.rebuildAmbientMotes();
  }

  public getGraphicsQuality(): GraphicsQuality {
    return this.quality;
  }

  private applyBloomQuality(): void {
    const profile = getGraphicsQualityProfile(this.quality);
    if (profile.bloomBlur) {
      this.bloomLayer.visible = true;
      this.bloomLayer.alpha = 1;
      this.syncBloomFilterState();
    } else if (profile.bloomAdditiveGlow) {
      this.bloomLayer.filters = [];
      this.bloomLayer.visible = true;
      this.bloomLayer.alpha = 0.55;
    } else {
      this.bloomLayer.filters = [];
      this.bloomLayer.visible = false;
    }
  }

  private syncBloomFilterState(): void {
    const profile = getGraphicsQualityProfile(this.quality);
    if (!profile.bloomBlur) {
      if (this.bloomLayer.filters && this.bloomLayer.filters.length > 0) {
        this.bloomLayer.filters = [];
      }
      return;
    }
    const hasBloomContent =
      this.bloomLightContainer.children.length > 0 ||
      this.particles.some((p) => p.inBloom);
    if (hasBloomContent) {
      if (!this.bloomFilter) {
        this.bloomFilter = new BlurFilter({ strength: 6, quality: 2 });
      }
      if (!this.bloomLayer.filters || this.bloomLayer.filters.length === 0) {
        this.bloomLayer.filters = [this.bloomFilter];
      }
    } else if (this.bloomLayer.filters && this.bloomLayer.filters.length > 0) {
      this.bloomLayer.filters = [];
    }
  }

  /**
   * Attaches all 5 ordered effect containers into a parent world or stage container.
   */
  public attachTo(worldParent: Container, overlayParent?: Container): void {
    worldParent.addChild(this.trailLayer);
    worldParent.addChild(this.bloomLayer);
    worldParent.addChild(this.particleLayer);
    const top = overlayParent ?? worldParent;
    top.addChild(this.lightingLayer);
    top.addChild(this.popupLayer);
  }

  // ---------------------------------------------------------------------------
  // Ambient Lighting & Dynamic Point Light Pools
  // ---------------------------------------------------------------------------

  public setAmbientEnvironment(
    mode: AmbientLightingMode,
    width: number,
    height: number,
  ): void {
    this.ambientMode = mode;
    this.boundsW = Math.max(1, width);
    this.boundsH = Math.max(1, height);

    this.ambientWash.clear();
    if (mode === 'underground') {
      this.ambientWash
        .rect(0, 0, this.boundsW, this.boundsH)
        .fill({ color: 0x0b071c, alpha: 0.44 });
    } else if (mode === 'necropolis' || mode === 'combat_necropolis' || mode === 'town_necropolis') {
      this.ambientWash
        .rect(0, 0, this.boundsW, this.boundsH)
        .fill({ color: 0x160b28, alpha: 0.22 });
    } else if (mode === 'combat_inferno' || mode === 'town_inferno') {
      this.ambientWash
        .rect(0, 0, this.boundsW, this.boundsH)
        .fill({ color: 0x2b0a07, alpha: 0.14 });
    } else if (mode === 'combat_tower' || mode === 'town_tower') {
      this.ambientWash
        .rect(0, 0, this.boundsW, this.boundsH)
        .fill({ color: 0xdbeafe, alpha: 0.04 });
    } else if (mode === 'surface' || mode === 'town_castle' || mode === 'town_rampart' || mode === 'combat_rampart') {
      // Very subtle warm golden daylight glaze
      this.ambientWash
        .rect(0, 0, this.boundsW, this.boundsH)
        .fill({ color: 0xffefc2, alpha: 0.04 });
    }

    this.rebuildAmbientMotes();
  }

  private rebuildAmbientMotes(): void {
    for (const m of this.ambientMotes) {
      m.sprite.destroy();
    }
    this.ambientMotes.length = 0;

    const profile = getGraphicsQualityProfile(this.quality);
    if (profile.ambientMotesScale <= 0) return;

    const glowTex = this.sprites.getSoftGlowTexture('#ffffff');
    const isNecro = this.ambientMode.includes('necropolis');
    const isInferno = this.ambientMode.includes('inferno');
    const isTower = this.ambientMode.includes('tower');
    const isRampart = this.ambientMode.includes('rampart');
    const isUnder = this.ambientMode === 'underground';
    const baseCount = isUnder || isInferno ? 36 : isNecro ? 38 : isTower ? 34 : 30;
    const count = Math.max(0, Math.round(baseCount * profile.ambientMotesScale));

    for (let i = 0; i < count; i++) {
      const sprite = new Sprite(glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'add';
      sprite.tint = isUnder
        ? i % 2 === 0
          ? 0x818cf8
          : 0xf97316
        : isNecro
          ? i % 2 === 0
            ? 0x4ade80
            : 0xc084fc
          : isInferno
            ? i % 2 === 0
              ? 0xf97316
              : 0xfef08a
            : isTower
              ? i % 2 === 0
                ? 0xe0f2fe
                : 0x38bdf8
              : isRampart
                ? i % 2 === 0
                  ? 0xa3e635
                  : 0xfef08a
                : i % 3 === 0
                  ? 0xfff7cc
                  : 0xf5d061;

      const sz = 0.036 + (i % 5) * 0.017;
      sprite.scale.set(sz);
      const bx = ((i * 197) % Math.max(100, Math.round(this.boundsW)));
      const by = ((i * 131) % Math.max(100, Math.round(this.boundsH)));
      sprite.position.set(bx, by);
      this.ambientMotesContainer.addChild(sprite);

      this.ambientMotes.push({
        sprite,
        baseX: bx,
        baseY: by,
        vx: (i % 2 === 0 ? 1 : -1) * (5 + (i % 5) * 2.6),
        vy: isNecro || isInferno ? -(9 + (i % 4) * 3.8) : isTower ? 5 + (i % 3) * 2.6 : -4.5 + (i % 3) * 3,
        phase: i * 1.13,
        speed: 1.05 + (i % 5) * 0.3,
        alpha: isUnder ? 0.5 : isNecro || isInferno ? 0.46 : 0.38,
      });
    }
  }

  public setDynamicLights(lights: DynamicLightSpec[]): void {
    const incomingIds = new Set(lights.map((l) => l.id));

    for (const [id, entry] of this.lightSprites.entries()) {
      if (!incomingIds.has(id)) {
        entry.sprite.destroy();
        entry.bloomSprite?.destroy();
        this.lightSprites.delete(id);
      }
    }

    const glowTex = this.sprites.getSoftGlowTexture('#ffffff');
    for (const spec of lights) {
      let entry = this.lightSprites.get(spec.id);
      if (!entry) {
        const sprite = new Sprite(glowTex);
        sprite.anchor.set(0.5);
        sprite.blendMode = 'add';
        this.lightContainer.addChild(sprite);

        let bloomSprite: Sprite | undefined;
        if (spec.bloom) {
          bloomSprite = new Sprite(glowTex);
          bloomSprite.anchor.set(0.5);
          bloomSprite.blendMode = 'add';
          this.bloomLightContainer.addChild(bloomSprite);
        }
        entry = { sprite, bloomSprite, spec };
        this.lightSprites.set(spec.id, entry);
      }

      entry.spec = spec;
      const scale = (spec.radius * 2) / 128;
      entry.sprite.position.set(spec.x, spec.y);
      entry.sprite.scale.set(scale);
      entry.sprite.tint = spec.color;
      entry.sprite.alpha = spec.intensity;

      if (entry.bloomSprite) {
        entry.bloomSprite.position.set(spec.x, spec.y);
        entry.bloomSprite.scale.set(scale * 0.65);
        entry.bloomSprite.tint = spec.color;
        entry.bloomSprite.alpha = spec.intensity * 0.85;
      }
    }
    this.syncBloomFilterState();
  }

  // ---------------------------------------------------------------------------
  // Core Particle Spawner & Signature Fantasy Spell / Combat Effects
  // ---------------------------------------------------------------------------

  private emitParticle(opts: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    ax?: number;
    ay?: number;
    color: number;
    life: number;
    startScale: number;
    endScale: number;
    alpha?: number;
    inBloom?: boolean;
    rotationSpeed?: number;
  }): void {
    const profile = getGraphicsQualityProfile(this.quality);
    if (this.particles.length >= profile.maxParticles) return;

    const glowTex = this.sprites.getSoftGlowTexture('#ffffff');
    const sprite = new Sprite(glowTex);
    sprite.anchor.set(0.5);
    sprite.position.set(opts.x, opts.y);
    sprite.tint = opts.color;
    sprite.blendMode = 'add';
    sprite.alpha = opts.alpha ?? 0.9;
    sprite.scale.set(opts.startScale);

    const parent = opts.inBloom ? this.bloomLayer : this.particleLayer;
    parent.addChild(sprite);

    this.particles.push({
      sprite,
      vx: opts.vx,
      vy: opts.vy,
      ax: opts.ax ?? 0,
      ay: opts.ay ?? 0,
      life: opts.life,
      maxLife: opts.life,
      startScale: opts.startScale,
      endScale: opts.endScale,
      startAlpha: opts.alpha ?? 0.9,
      rotationSpeed: opts.rotationSpeed ?? 0,
      inBloom: Boolean(opts.inBloom),
    });

    if (opts.inBloom) {
      this.syncBloomFilterState();
    }
  }

  public spawnFireball(x: number, y: number, radius = 64): void {
    // Core bloom flash
    this.emitParticle({
      x,
      y,
      vx: 0,
      vy: 0,
      color: 0xffedd5,
      life: 0.42,
      startScale: (radius * 1.4) / 64,
      endScale: (radius * 2.4) / 64,
      alpha: 0.95,
      inBloom: true,
    });
    const colors = [0xfef08a, 0xfb923c, 0xef4444, 0xdc2626];
    for (let i = 0; i < 36; i++) {
      const ang = (Math.PI * 2 * i) / 36 + (Math.random() - 0.5) * 0.2;
      const spd = 45 + Math.random() * (radius * 2.1);
      this.emitParticle({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 18,
        ay: -40,
        color: colors[i % colors.length],
        life: 0.45 + Math.random() * 0.4,
        startScale: 0.24 + Math.random() * 0.22,
        endScale: 0.02,
        alpha: 0.9,
        inBloom: i % 3 === 0,
      });
    }
  }

  public spawnChainLightning(points: Array<{ x: number; y: number }>): void {
    if (points.length < 2) return;
    const g = new Graphics();
    g.blendMode = 'add';

    for (let seg = 0; seg < points.length - 1; seg++) {
      const a = points[seg];
      const b = points[seg + 1];
      const steps = 8;
      const pts: Array<{ x: number; y: number }> = [{ x: a.x, y: a.y }];
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const jx = (Math.random() - 0.5) * 26;
        const jy = (Math.random() - 0.5) * 26;
        pts.push({
          x: a.x + (b.x - a.x) * t + jx,
          y: a.y + (b.y - a.y) * t + jy,
        });
      }
      pts.push({ x: b.x, y: b.y });

      // Outer electric cyan glow
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      g.stroke({ width: 7, color: 0x38bdf8, alpha: 0.55 });

      // Inner white-hot core
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      g.stroke({ width: 2.5, color: 0xf0f9ff, alpha: 0.98 });

      // Impact sparks at each target
      for (let k = 0; k < 10; k++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 110;
        this.emitParticle({
          x: b.x,
          y: b.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color: k % 2 === 0 ? 0xe0f2fe : 0x38bdf8,
          life: 0.25 + Math.random() * 0.22,
          startScale: 0.14,
          endScale: 0.01,
          inBloom: k % 2 === 0,
        });
      }
    }

    this.particleLayer.addChild(g);
    this.lightningBolts.push({ graphics: g, life: 0.34, maxLife: 0.34 });
  }

  public spawnDeathCloud(x: number, y: number): void {
    const colors = [0x4ade80, 0x16a34a, 0x84cc16, 0x7e22ce];
    for (let i = 0; i < 30; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * 24;
      const spd = 16 + Math.random() * 44;
      this.emitParticle({
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        color: colors[i % colors.length],
        life: 0.8 + Math.random() * 0.55,
        startScale: 0.22 + Math.random() * 0.16,
        endScale: 0.55,
        alpha: 0.62,
        inBloom: i % 4 === 0,
      });
    }
  }

  public spawnResurrectionBeam(x: number, y: number): void {
    // Ascending celestial golden pillar
    for (let i = 0; i < 28; i++) {
      const ox = (Math.random() - 0.5) * 38;
      this.emitParticle({
        x: x + ox,
        y: y + 18 - Math.random() * 80,
        vx: ox * 0.15,
        vy: -(55 + Math.random() * 90),
        color: i % 3 === 0 ? 0xffffff : 0xfde047,
        life: 0.65 + Math.random() * 0.45,
        startScale: 0.16 + Math.random() * 0.14,
        endScale: 0.02,
        alpha: 0.92,
        inBloom: true,
      });
    }
    this.emitParticle({
      x,
      y: y - 24,
      vx: 0,
      vy: 0,
      color: 0xfef08a,
      life: 0.75,
      startScale: 0.85,
      endScale: 1.55,
      alpha: 0.75,
      inBloom: true,
    });
  }

  public spawnImplosion(x: number, y: number): void {
    const colors = [0xc084fc, 0x7e22ce, 0x38bdf8, 0xffffff];
    for (let i = 0; i < 34; i++) {
      const ang = (Math.PI * 2 * i) / 34;
      const dist = 68 + Math.random() * 24;
      this.emitParticle({
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist,
        vx: -Math.cos(ang) * dist * 2.1,
        vy: -Math.sin(ang) * dist * 2.1,
        color: colors[i % colors.length],
        life: 0.48,
        startScale: 0.2,
        endScale: 0.04,
        alpha: 0.95,
        inBloom: i % 2 === 0,
      });
    }
  }

  public spawnHealingSparkles(x: number, y: number): void {
    for (let i = 0; i < 22; i++) {
      this.emitParticle({
        x: x + (Math.random() - 0.5) * 36,
        y: y + (Math.random() - 0.5) * 28,
        vx: (Math.random() - 0.5) * 18,
        vy: -(32 + Math.random() * 48),
        color: i % 2 === 0 ? 0x67e8f9 : 0xfef9c3,
        life: 0.6 + Math.random() * 0.35,
        startScale: 0.14,
        endScale: 0.02,
        alpha: 0.9,
        inBloom: i % 3 === 0,
      });
    }
  }

  public spawnIceBurst(x: number, y: number): void {
    const colors = [0xe0f2fe, 0x7dd3fc, 0x38bdf8, 0x0284c7];
    for (let i = 0; i < 26; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 90;
      this.emitParticle({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color: colors[i % colors.length],
        life: 0.45 + Math.random() * 0.25,
        startScale: 0.18,
        endScale: 0.02,
        inBloom: i % 3 === 0,
      });
    }
  }

  public spawnBuffAura(x: number, y: number, color: number): void {
    for (let i = 0; i < 18; i++) {
      const ang = (Math.PI * 2 * i) / 18;
      this.emitParticle({
        x: x + Math.cos(ang) * 20,
        y: y + Math.sin(ang) * 10,
        vx: Math.cos(ang) * 14,
        vy: -36 - Math.random() * 20,
        color,
        life: 0.55 + Math.random() * 0.25,
        startScale: 0.14,
        endScale: 0.02,
        alpha: 0.85,
        inBloom: i % 2 === 0,
      });
    }
  }

  public spawnTreasureBurst(x: number, y: number): void {
    for (let i = 0; i < 24; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.8;
      const spd = 65 + Math.random() * 95;
      this.emitParticle({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        ay: 210,
        color: i % 3 === 0 ? 0xffffff : 0xfacc15,
        life: 0.65 + Math.random() * 0.3,
        startScale: 0.15,
        endScale: 0.03,
        alpha: 0.95,
        inBloom: i % 4 === 0,
      });
    }
  }

  public spawnCatapultDebris(x: number, y: number): void {
    const colors = [0x94a3b8, 0x78716c, 0xf97316, 0xfef08a];
    for (let i = 0; i < 28; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 140;
      this.emitParticle({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 50,
        ay: 240,
        color: colors[i % colors.length],
        life: 0.55 + Math.random() * 0.35,
        startScale: 0.22,
        endScale: 0.05,
        alpha: 0.9,
        inBloom: i % 4 === 2,
      });
    }
  }

  public spawnSlashHit(x: number, y: number, color = 0xfef08a): void {
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 85;
      this.emitParticle({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color: i % 2 === 0 ? 0xffffff : color,
        life: 0.26 + Math.random() * 0.18,
        startScale: 0.13,
        endScale: 0.01,
        inBloom: i % 3 === 0,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Motion Trails, Boat Water Wakes & Animated Projectiles
  // ---------------------------------------------------------------------------

  public spawnMotionTrail(
    x: number,
    y: number,
    color: number,
    scale = 0.16,
    life = 0.32,
  ): void {
    this.emitParticle({
      x,
      y,
      vx: (Math.random() - 0.5) * 8,
      vy: (Math.random() - 0.5) * 8,
      color,
      life,
      startScale: scale,
      endScale: 0.02,
      alpha: 0.62,
      inBloom: false,
    });
  }

  public spawnWaterWake(x: number, y: number): void {
    const g = new Graphics();
    this.trailLayer.addChild(g);
    this.wakeRings.push({
      graphics: g,
      x,
      y,
      life: 0.65,
      maxLife: 0.65,
      startRadius: 8,
      endRadius: 28,
      color: 0xbae6fd,
    });
  }

  public spawnProjectile(
    from: { x: number; y: number },
    to: { x: number; y: number },
    style: ProjectileStyle,
    durationMs = 340,
  ): Promise<void> {
    return new Promise((resolve) => {
      const container = new Container();
      container.position.set(from.x, from.y);

      const g = new Graphics();
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      container.rotation = angle;

      let trailColor = 0xfef08a;
      let arcHeight = 22;

      if (style === 'arrow') {
        trailColor = 0xe2e8f0;
        arcHeight = 24;
        g.moveTo(-14, 0).lineTo(12, 0).stroke({ width: 2.6, color: 0xfef3c7 });
        g.poly([12, -3.5, 19, 0, 12, 3.5]).fill({ color: 0xf8fafc });
      } else if (style === 'boulder') {
        trailColor = 0xf97316;
        arcHeight = 95;
        g.circle(0, 0, 9).fill({ color: 0x78716c }).stroke({ width: 2, color: 0x1c1917 });
      } else if (style === 'fire') {
        trailColor = 0xf97316;
        arcHeight = 14;
        g.circle(0, 0, 8).fill({ color: 0xfef08a });
        g.circle(-4, 0, 11).fill({ color: 0xef4444, alpha: 0.65 });
      } else if (style === 'ice') {
        trailColor = 0x38bdf8;
        arcHeight = 10;
        g.poly([-12, 0, 0, -5, 16, 0, 0, 5]).fill({ color: 0xbae6fd });
      } else if (style === 'death') {
        trailColor = 0x4ade80;
        arcHeight = 18;
        g.circle(0, 0, 9).fill({ color: 0x4ade80, alpha: 0.85 });
        g.circle(0, 0, 5).fill({ color: 0xecfccb });
      } else if (style === 'holy') {
        trailColor = 0xfde047;
        arcHeight = 12;
        g.circle(0, 0, 8).fill({ color: 0xffffff });
        g.circle(0, 0, 12).fill({ color: 0xfde047, alpha: 0.5 });
      } else {
        // lightning orb
        trailColor = 0x38bdf8;
        arcHeight = 6;
        g.circle(0, 0, 7).fill({ color: 0xffffff });
      }

      container.addChild(g);
      this.particleLayer.addChild(container);

      this.projectiles.push({
        container,
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        arcHeight,
        elapsed: 0,
        duration: Math.max(0.08, durationMs / 1000),
        trailColor,
        trailTimer: 0,
        resolve,
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Floating Text Popups & Morale / Luck Starburst Badges
  // ---------------------------------------------------------------------------

  public spawnFloatingText(
    x: number,
    y: number,
    message: string,
    color = '#fef08a',
    fontSize = 18,
  ): void {
    const text = new Text({
      text: message,
      style: new TextStyle({
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize,
        fontWeight: '700',
        fill: color,
        stroke: { color: '#090910', width: 4 },
        dropShadow: {
          color: '#000000',
          alpha: 0.75,
          blur: 4,
          distance: 2,
          angle: Math.PI / 4,
        },
      }),
    });
    text.anchor.set(0.5);
    text.position.set(x, y);
    this.popupLayer.addChild(text);

    this.popups.push({
      text,
      vy: -34,
      life: 1.25,
      maxLife: 1.25,
    });
  }

  public spawnBadgeBurst(x: number, y: number, kind: BadgeBurstKind): void {
    const map: Record<BadgeBurstKind, { label: string; color: string; tint: number }> = {
      morale_good: { label: 'HIGH MORALE!', color: '#fde047', tint: 0xfde047 },
      morale_bad: { label: 'LOW MORALE', color: '#f87171', tint: 0xef4444 },
      luck_good: { label: 'LUCKY STRIKE!', color: '#38bdf8', tint: 0x38bdf8 },
      luck_bad: { label: 'MISFORTUNE', color: '#c084fc', tint: 0xa855f7 },
    };
    const cfg = map[kind];
    this.spawnFloatingText(x, y - 24, cfg.label, cfg.color, 16);
    this.spawnBuffAura(x, y, cfg.tint);
  }

  // ---------------------------------------------------------------------------
  // Per-Frame Simulation Step
  // ---------------------------------------------------------------------------

  public update(dtSeconds: number): void {
    const dt = Math.min(0.05, Math.max(0, dtSeconds));
    this.elapsedTime += dt;

    // Flicker dynamic point lights
    for (const entry of this.lightSprites.values()) {
      const f = entry.spec.flicker ?? 0;
      if (f > 0) {
        const wave =
          Math.sin(this.elapsedTime * 5.2 + entry.spec.x * 0.03) * 0.6 +
          Math.sin(this.elapsedTime * 9.7 + entry.spec.y * 0.05) * 0.4;
        const mult = 1 + wave * f;
        entry.sprite.alpha = Math.max(0.05, entry.spec.intensity * mult);
        if (entry.bloomSprite) {
          entry.bloomSprite.alpha = Math.max(0.05, entry.spec.intensity * 0.85 * mult);
        }
      }
    }

    // Drift ambient fireflies / spectral ash motes
    for (const m of this.ambientMotes) {
      m.baseX += m.vx * dt;
      m.baseY += m.vy * dt;
      if (m.baseX < -20) m.baseX = this.boundsW + 20;
      if (m.baseX > this.boundsW + 20) m.baseX = -20;
      if (m.baseY < -20) m.baseY = this.boundsH + 20;
      if (m.baseY > this.boundsH + 20) m.baseY = -20;

      const wobbleX = Math.sin(this.elapsedTime * m.speed + m.phase) * 14;
      const wobbleY = Math.cos(this.elapsedTime * m.speed * 0.8 + m.phase) * 10;
      m.sprite.position.set(m.baseX + wobbleX, m.baseY + wobbleY);
      m.sprite.alpha =
        m.alpha * (0.45 + 0.55 * Math.sin(this.elapsedTime * 2.1 + m.phase));
    }

    // Update particles
    let removedInBloom = false;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        if (p.inBloom) removedInBloom = true;
        p.sprite.destroy();
        this.particles.splice(i, 1);
        continue;
      }
      p.vx += p.ax * dt;
      p.vy += p.ay * dt;
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      p.sprite.rotation += p.rotationSpeed * dt;

      const t = 1 - p.life / p.maxLife;
      const scale = p.startScale + (p.endScale - p.startScale) * t;
      p.sprite.scale.set(scale);
      p.sprite.alpha = p.startAlpha * (1 - t);
    }
    if (removedInBloom) {
      this.syncBloomFilterState();
    }

    // Update jagged lightning bolts
    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      const b = this.lightningBolts[i];
      b.life -= dt;
      if (b.life <= 0) {
        b.graphics.destroy();
        this.lightningBolts.splice(i, 1);
        continue;
      }
      b.graphics.alpha = b.life / b.maxLife;
    }

    // Update boat water wakes
    for (let i = this.wakeRings.length - 1; i >= 0; i--) {
      const w = this.wakeRings[i];
      w.life -= dt;
      if (w.life <= 0) {
        w.graphics.destroy();
        this.wakeRings.splice(i, 1);
        continue;
      }
      const t = 1 - w.life / w.maxLife;
      const r = w.startRadius + (w.endRadius - w.startRadius) * t;
      w.graphics.clear();
      w.graphics
        .ellipse(w.x, w.y, r, r * 0.45)
        .stroke({ width: 2 * (1 - t) + 0.5, color: w.color, alpha: (1 - t) * 0.65 });
    }

    // Update active projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.elapsed += dt;
      const t = Math.min(1, pr.elapsed / pr.duration);
      const x = pr.fromX + (pr.toX - pr.fromX) * t;
      const linearY = pr.fromY + (pr.toY - pr.fromY) * t;
      const arc = Math.sin(t * Math.PI) * pr.arcHeight;
      const y = linearY - arc;

      const prevX = pr.container.x;
      const prevY = pr.container.y;
      pr.container.position.set(x, y);
      if (Math.hypot(x - prevX, y - prevY) > 0.5) {
        pr.container.rotation = Math.atan2(y - prevY, x - prevX);
      }

      pr.trailTimer += dt;
      if (pr.trailTimer >= 0.018) {
        pr.trailTimer = 0;
        this.spawnMotionTrail(x, y, pr.trailColor, 0.12, 0.22);
      }

      if (t >= 1) {
        pr.container.destroy({ children: true });
        this.projectiles.splice(i, 1);
        pr.resolve();
      }
    }

    // Update floating text popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        pop.text.destroy();
        this.popups.splice(i, 1);
        continue;
      }
      pop.text.y += pop.vy * dt;
      pop.vy *= 0.96;
      const t = 1 - pop.life / pop.maxLife;
      pop.text.alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
    }
  }

  public clear(): void {
    for (const p of this.particles) p.sprite.destroy();
    this.particles.length = 0;
    for (const b of this.lightningBolts) b.graphics.destroy();
    this.lightningBolts.length = 0;
    for (const w of this.wakeRings) w.graphics.destroy();
    this.wakeRings.length = 0;
    for (const pr of this.projectiles) {
      pr.container.destroy({ children: true });
      pr.resolve();
    }
    this.projectiles.length = 0;
    for (const pop of this.popups) pop.text.destroy();
    this.popups.length = 0;
  }

  public destroy(): void {
    this.clear();
    for (const m of this.ambientMotes) m.sprite.destroy();
    this.ambientMotes.length = 0;
    for (const entry of this.lightSprites.values()) {
      entry.sprite.destroy();
      entry.bloomSprite?.destroy();
    }
    this.lightSprites.clear();
    this.bloomLayer.destroy({ children: true });
    this.lightingLayer.destroy({ children: true });
    this.trailLayer.destroy({ children: true });
    this.particleLayer.destroy({ children: true });
    this.popupLayer.destroy({ children: true });
  }
}
