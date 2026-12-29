import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CoreFactionId, CreatureId } from '../core';
import {
  renderProceduralForestBed,
  renderProceduralMapObject,
  renderProceduralMountainBed,
  renderProceduralObstacle,
  renderProceduralSitePad,
  renderProceduralTown,
  renderTerrainSeamWrap,
  type SeamWrapKind,
  type SitePadKind,
} from '../renderer/adventureArt';
import {
  drawRockCrag,
  resolveBiomeTheme,
  type BiomeKey,
} from '../renderer/adventureArt/painterlyCore';
import { synthesizeFactionFromPrompt } from '../factionBuilder';
import { registerCustomFaction, unregisterCustomFaction } from '../data/customFactionRegistry';

interface RecordedOp {
  op: string;
  args: unknown[];
}

function createStubContext(ops: RecordedOp[]): CanvasRenderingContext2D {
  const makeGrad = () => ({
    addColorStop: (...args: unknown[]) => {
      ops.push({ op: 'addColorStop', args });
    },
  });
  const base: Record<string, unknown> = {
    canvas: { width: 256, height: 256 },
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    createLinearGradient: () => makeGrad(),
    createRadialGradient: () => makeGrad(),
    createPattern: (...args: unknown[]) => {
      ops.push({ op: 'createPattern', args });
      return { __pattern: args };
    },
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    putImageData: () => {},
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
  };

  for (const name of [
    'save',
    'restore',
    'translate',
    'scale',
    'rotate',
    'beginPath',
    'closePath',
    'moveTo',
    'lineTo',
    'quadraticCurveTo',
    'bezierCurveTo',
    'arc',
    'ellipse',
    'rect',
    'roundRect',
    'clip',
    'fill',
    'stroke',
    'fillRect',
    'strokeRect',
    'clearRect',
    'drawImage',
  ]) {
    base[name] = (...args: unknown[]) => {
      ops.push({ op: name, args });
    };
  }
  return base as unknown as CanvasRenderingContext2D;
}

describe('Iteration 13 — Adventure Map Terrain-Element Cohesion', () => {
  const origDocument = (globalThis as { document?: unknown }).document;
  let recordedOps: RecordedOp[] = [];

  beforeEach(() => {
    recordedOps = [];
    (globalThis as { document: unknown }).document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => createStubContext(recordedOps),
      }),
    };
  });

  afterEach(() => {
    if (origDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document: unknown }).document = origDocument;
    }
  });

  const BIOMES: BiomeKey[] = [
    'grass',
    'dirt',
    'cursed',
    'sand',
    'snow',
    'swamp',
    'rough',
    'lava',
    'subterranean',
    'rock',
  ];

  it('renders seamless mountain beds for all biomes and cardinal masks 0..15 with extra bridge lobes and real-texture compositing', () => {
    const stubBiomeImg = { width: 512, height: 512 } as unknown as HTMLImageElement;
    const stubRockImg = { width: 512, height: 512 } as unknown as HTMLImageElement;
    for (const biome of BIOMES) {
      recordedOps.length = 0;
      const isolated = renderProceduralMountainBed(biome, 0, 0);
      expect(isolated).toBeDefined();
      const isolatedArcs = recordedOps.filter((o) => o.op === 'arc').length;

      recordedOps.length = 0;
      const fullRange = renderProceduralMountainBed(biome, 0x0f, 1, {
        biomeImg: stubBiomeImg,
        rockImg: stubRockImg,
      });
      expect(fullRange).toBeDefined();
      const connectedArcs = recordedOps.filter((o) => o.op === 'arc').length;
      expect(connectedArcs).toBeGreaterThan(isolatedArcs);
      expect(recordedOps.filter((o) => o.op === 'createPattern').length).toBeGreaterThanOrEqual(2);
      expect(recordedOps.filter((o) => o.op === 'drawImage').length).toBeGreaterThanOrEqual(4);
    }

    for (let mask = 0; mask <= 15; mask++) {
      expect(() => renderProceduralMountainBed('grass', mask, mask & 1)).not.toThrow();
    }
  });

  it('renders connected forest floor beds across biomes and cardinal masks 0..15 with and without textures', () => {
    const stubDirtImg = { width: 512, height: 512 } as unknown as HTMLImageElement;
    const stubBiomeImg = { width: 512, height: 512 } as unknown as HTMLImageElement;
    for (const biome of ['grass', 'snow', 'swamp', 'cursed', 'lava', 'dirt', 'rough']) {
      recordedOps.length = 0;
      const isolated = renderProceduralForestBed(biome, 0, 0);
      expect(isolated).toBeDefined();
      const isolatedArcs = recordedOps.filter((o) => o.op === 'arc').length;

      recordedOps.length = 0;
      const connected = renderProceduralForestBed(biome, 0x0f, 1, {
        biomeImg: stubBiomeImg,
        dirtImg: stubDirtImg,
      });
      expect(connected).toBeDefined();
      expect(recordedOps.filter((o) => o.op === 'arc').length).toBeGreaterThan(isolatedArcs);
      expect(recordedOps.some((o) => o.op === 'createPattern')).toBe(true);
    }
    for (let mask = 0; mask <= 15; mask++) {
      expect(() => renderProceduralForestBed('grass', mask, mask & 1)).not.toThrow();
    }
  });

  it('renders feathered site pads for all SitePadKinds across biomes with and without HD ground textures', () => {
    const kinds: SitePadKind[] = [
      'town',
      'dwelling',
      'dwelling_stone',
      'dwelling_earth',
      'mine',
      'structure',
      'ruins',
    ];
    const stubImg = { width: 512, height: 512 } as unknown as HTMLImageElement;
    const texSet = {
      biomeImg: stubImg,
      rockImg: stubImg,
      dirtImg: stubImg,
      roadDirtImg: stubImg,
      cobbleImg: stubImg,
    };
    for (const biome of ['grass', 'snow', 'sand', 'lava', 'swamp', 'cursed', 'subterranean']) {
      for (const kind of kinds) {
        recordedOps.length = 0;
        expect(() => renderProceduralSitePad(biome, kind, 0)).not.toThrow();
        expect(recordedOps.some((o) => o.op === 'createRadialGradient' || o.op === 'arc')).toBe(true);

        recordedOps.length = 0;
        const withTex = renderProceduralSitePad(biome, kind, 1, texSet);
        expect(withTex).toBeDefined();
        expect(recordedOps.some((o) => o.op === 'createPattern')).toBe(true);
        expect(recordedOps.some((o) => o.op === 'drawImage')).toBe(true);
      }
    }
  });

  it('renders foreground terrain seam wraps for all SeamWrapKinds across all 10 biomes with real-texture masking', () => {
    const wrapKinds: SeamWrapKind[] = [
      'mountain',
      'dwelling',
      'town',
      'mine',
      'structure',
      'forest',
    ];
    const stubImg = { width: 512, height: 512 } as unknown as HTMLImageElement;
    for (const biome of BIOMES) {
      for (const kind of wrapKinds) {
        recordedOps.length = 0;
        expect(() => renderTerrainSeamWrap(biome, kind, 0)).not.toThrow();

        recordedOps.length = 0;
        const wrapped = renderTerrainSeamWrap(biome, kind, 1, {
          biomeImg: stubImg,
          rockImg: stubImg,
        });
        expect(wrapped).toBeDefined();
        expect(recordedOps.some((o) => o.op === 'createPattern')).toBe(true);
        expect(recordedOps.some((o) => o.op === 'drawImage')).toBe(true);
      }
    }
  });

  it('renders connected mountains, cavern walls, towns, and faction dwellings cleanly across core & custom factions', () => {
    const factions: CoreFactionId[] = ['castle', 'necropolis', 'rampart', 'tower', 'inferno'];
    const sampleCreatureByFaction: Record<CoreFactionId, CreatureId> = {
      castle: 'pikeman',
      necropolis: 'skeleton',
      rampart: 'centaur',
      tower: 'gremlin',
      inferno: 'imp',
    };

    for (const biome of ['grass', 'snow', 'sand', 'lava', 'swamp', 'cursed', 'subterranean']) {
      expect(() => renderProceduralObstacle('mountain', biome, 0, 0x0f)).not.toThrow();
      expect(() => renderProceduralObstacle('mountain', biome, 2, 0x0a)).not.toThrow();
      expect(() => renderProceduralObstacle('cavern_wall', biome, 1, 0x05)).not.toThrow();
      expect(() => renderProceduralObstacle('desert_mesa', biome, 0)).not.toThrow();
      expect(() => renderProceduralObstacle('waterfall_cliff', biome, 0)).not.toThrow();
      expect(() => renderProceduralMapObject('mine', { resourceType: 'gold' }, 'castle', biome, 0)).not.toThrow();
      expect(() => renderProceduralMapObject('mine', { resourceType: 'wood' }, 'castle', biome, 0)).not.toThrow();
      expect(() => renderProceduralMapObject('tavern', {}, 'castle', biome, 0)).not.toThrow();
      expect(() => renderProceduralMapObject('garrison', {}, 'castle', biome, 0)).not.toThrow();
      expect(() => renderProceduralMapObject('creature_bank', { bankType: 'crypt' }, 'necropolis', biome, 0)).not.toThrow();
    }

    for (const f of factions) {
      expect(() => renderProceduralTown(f, 2, true, 'grass')).not.toThrow();
      expect(() =>
        renderProceduralMapObject('dwelling', { creatureId: sampleCreatureByFaction[f] }, f, 'grass', 0),
      ).not.toThrow();
    }

    // Custom faction dwellings & towns inherit visualTemplate safely with custom palette
    const custom = synthesizeFactionFromPrompt('Astral crystal guardians', 9);
    registerCustomFaction(custom);
    try {
      expect(() => renderProceduralTown(custom.id, 1, false, 'snow')).not.toThrow();
      expect(() =>
        renderProceduralMapObject('dwelling', { creatureId: custom.creatures[0].id }, custom.id, 'snow', 0),
      ).not.toThrow();
    } finally {
      unregisterCustomFaction(custom.id);
    }
  });

  it('keeps drawRockCrag bottom seam open by default (regression guard against floating cutout outlines)', () => {
    const ops: RecordedOp[] = [];
    const ctx = createStubContext(ops);
    const theme = resolveBiomeTheme('grass');

    drawRockCrag(ctx, 64, 112, 60, 72, theme, 42);

    // Find the final stroke (outer contour re-ink) and inspect the path drawn just before it
    const strokeIndices = ops
      .map((o, i) => (o.op === 'stroke' ? i : -1))
      .filter((i) => i >= 0);
    expect(strokeIndices.length).toBeGreaterThan(0);

    const lastStrokeIdx = strokeIndices[strokeIndices.length - 1];
    let lastBeginIdx = -1;
    for (let i = lastStrokeIdx - 1; i >= 0; i--) {
      if (ops[i].op === 'beginPath') {
        lastBeginIdx = i;
        break;
      }
    }
    expect(lastBeginIdx).toBeGreaterThanOrEqual(0);
    const contourOps = ops.slice(lastBeginIdx, lastStrokeIdx);
    // Must not call closePath() on the open rock contour
    expect(contourOps.some((o) => o.op === 'closePath')).toBe(false);
    // Must trace from left foot (x < 64) over peak to right foot (x > 64) without closing back to left foot
    const move = contourOps.find((o) => o.op === 'moveTo');
    const lines = contourOps.filter((o) => o.op === 'lineTo');
    expect(move).toBeDefined();
    expect(lines.length).toBe(9);
    const startX = Number(move!.args[0]);
    const endX = Number(lines[lines.length - 1].args[0]);
    expect(startX).toBeLessThan(64);
    expect(endX).toBeGreaterThan(64);
  });
});
