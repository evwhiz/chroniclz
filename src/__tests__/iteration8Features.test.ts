import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MapSizeId, NewGameConfig } from '../core';
import {
  ALL_MUSIC_MOODS,
  ALL_SFX_NAMES,
  AudioEngine,
} from '../audio';
import { getSharedBuffers } from '../audio/synthUtils';
import {
  createNewGame,
  hireHeroAtTavern,
  interactWithObject,
  moveHeroAlongPath,
  stepHero,
  swapTownHeroes,
} from '../engine';
import {
  PRESET_SCENARIOS,
  createScenarioMap,
  findPath,
  generateRandomMap,
  getScenariosForSize,
  verifyMapFairness,
} from '../map';

function makeConfig(overrides: Partial<NewGameConfig> = {}): NewGameConfig {
  return {
    mapTemplate: 'random_generated',
    mapSize: 'small',
    hasUnderground: true,
    seed: 202608,
    difficulty: 'intermediate',
    resourceScarcity: 'ample',
    grailVictoryEnabled: true,
    players: [
      { name: 'Erathia', color: 'blue', faction: 'castle', type: 'human', team: 0 },
      { name: 'Deyja', color: 'red', faction: 'necropolis', type: 'ai', team: 1 },
    ],
    ...overrides,
  };
}

function makeRichMockAudioNode() {
  const param = (val = 0) => ({
    value: val,
    setValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    onended: null as null | (() => void),
    gain: param(1),
    frequency: param(440),
    detune: param(0),
    Q: param(1),
    threshold: param(-6),
    knee: param(12),
    ratio: param(4),
    attack: param(0.004),
    release: param(0.14),
    delayTime: param(0.01),
    pan: param(0),
    buffer: null as unknown,
    loop: false,
    curve: null as unknown,
    oversample: 'none',
    type: 'sine',
  };
}

class FullMockAudioContext {
  public state: AudioContextState = 'running';
  public currentTime = 0;
  public sampleRate = 44100;
  public destination = makeRichMockAudioNode();
  public receivedOptions: unknown;
  private listeners = new Map<string, Set<() => void>>();

  constructor(options?: AudioContextOptions) {
    this.receivedOptions = options;
  }

  addEventListener(type: string, fn: () => void) {
    let s = this.listeners.get(type);
    if (!s) {
      s = new Set();
      this.listeners.set(type, s);
    }
    s.add(fn);
  }
  removeEventListener(type: string, fn: () => void) {
    this.listeners.get(type)?.delete(fn);
  }
  createGain() {
    return makeRichMockAudioNode();
  }
  createBiquadFilter() {
    return makeRichMockAudioNode();
  }
  createDynamicsCompressor() {
    return makeRichMockAudioNode();
  }
  createDelay() {
    return makeRichMockAudioNode();
  }
  createOscillator() {
    return makeRichMockAudioNode();
  }
  createWaveShaper() {
    return makeRichMockAudioNode();
  }
  createConvolver() {
    return makeRichMockAudioNode();
  }
  createStereoPanner() {
    return makeRichMockAudioNode();
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const channelArrays = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: (ch: number) => channelArrays[ch] ?? channelArrays[0],
    };
  }
  createBufferSource() {
    return makeRichMockAudioNode();
  }
  async resume() {
    this.state = 'running';
  }
  async close() {
    this.state = 'closed';
  }
}

describe('Iteration 8 Bug Fixes & Major Features', () => {
  const origAudioContext = (globalThis as { AudioContext?: unknown }).AudioContext;

  afterEach(() => {
    (globalThis as { AudioContext?: unknown }).AudioContext = origAudioContext;
    vi.restoreAllMocks();
  });

  it('Bug 1: swapping garrison and visiting heroes updates activeHeroId, clears plannedPath, and unlocks visiting hero movement', () => {
    const state = createNewGame(makeConfig({ mapTemplate: 'starter_balanced', seed: 101 }));
    const p0 = state.players[0];
    p0.resources.gold = 20000;
    const town = state.towns[p0.townIds[0]];
    const firstHeroId = town.visitingHeroId!;
    expect(firstHeroId).toBeTruthy();

    // Hire a second hero directly into the garrison slot
    const tplId = town.tavernHeroTemplateIds[0];
    expect(tplId).toBeTruthy();
    const hireRes = hireHeroAtTavern(state, town.id, tplId);
    expect(hireRes.ok).toBe(true);
    const secondHeroId = town.garrisonHeroId!;
    expect(secondHeroId).toBeTruthy();
    expect(secondHeroId).not.toBe(firstHeroId);

    // Give first hero a planned path and focus it before swapping
    state.activeHeroId = firstHeroId;
    state.heroes[firstHeroId].plannedPath = [
      { x: town.coord.x + 1, y: town.coord.y, layer: town.coord.layer },
    ];

    const swapRes = swapTownHeroes(state, town.id);
    expect(swapRes.ok).toBe(true);
    expect(town.garrisonHeroId).toBe(firstHeroId);
    expect(town.visitingHeroId).toBe(secondHeroId);

    // activeHeroId must automatically move to the newly visiting hero and clear stale paths
    expect(state.activeHeroId).toBe(secondHeroId);
    expect(state.heroes[firstHeroId].plannedPath).toEqual([]);
    expect(state.heroes[secondHeroId].plannedPath).toEqual([]);

    // Garrisoned hero must be rejected from moving
    const targetTile = {
      x: town.coord.x + 1,
      y: town.coord.y,
      layer: town.coord.layer,
    };
    const blockedStep = stepHero(state, firstHeroId, targetTile);
    expect(blockedStep.ok).toBe(false);
    expect(blockedStep.message.toLowerCase()).toContain('garrisoned');
    const blockedPath = moveHeroAlongPath(state, firstHeroId, [targetTile]);
    expect(blockedPath.ok).toBe(false);

    // Newly visiting hero can path and step away immediately
    const openAdj = [
      { x: town.coord.x + 1, y: town.coord.y, layer: town.coord.layer },
      { x: town.coord.x - 1, y: town.coord.y, layer: town.coord.layer },
      { x: town.coord.x, y: town.coord.y + 1, layer: town.coord.layer },
      { x: town.coord.x, y: town.coord.y - 1, layer: town.coord.layer },
    ].find((c) => {
      const t = state.map.layers[c.layer]?.[c.y]?.[c.x];
      return t && t.passable && t.terrain !== 'water' && t.terrain !== 'rock' && !t.objectId;
    });
    expect(openAdj).toBeDefined();
    const path = findPath(state, state.heroes[secondHeroId], openAdj!);
    expect(path.reachable).toBe(true);
    const moveRes = moveHeroAlongPath(state, secondHeroId, path.coords);
    expect(moveRes.ok).toBe(true);
    expect(moveRes.stepsMoved).toBeGreaterThan(0);
    expect(state.heroes[secondHeroId].visitingTownId).toBeNull();
  });

  it('Bug 1: swapping a lone visiting hero into garrison does not leave activeHeroId stuck on a garrisoned hero', () => {
    const state = createNewGame(makeConfig({ mapTemplate: 'starter_balanced', seed: 102 }));
    const p0 = state.players[0];
    const town = state.towns[p0.townIds[0]];
    const loneHeroId = town.visitingHeroId!;
    state.activeHeroId = loneHeroId;

    const swapRes = swapTownHeroes(state, town.id);
    expect(swapRes.ok).toBe(true);
    expect(town.garrisonHeroId).toBe(loneHeroId);
    expect(town.visitingHeroId).toBeNull();
    expect(state.activeHeroId).toBeNull();
  });

  it('Bug 2: discovering an obelisk emits obelisk_puzzle prompt for human players and undefined for AI', () => {
    const state = createNewGame(makeConfig({ mapTemplate: 'starter_balanced', seed: 202 }));
    const humanPlayer = state.players[0];
    const aiPlayer = state.players[1];
    const humanHero = Object.values(state.heroes).find((h) => h.ownerId === humanPlayer.id)!;
    const aiHero = Object.values(state.heroes).find((h) => h.ownerId === aiPlayer.id)!;
    const obelisks = Object.values(state.map.objects).filter((o) => o.type === 'obelisk');
    expect(obelisks.length).toBeGreaterThanOrEqual(2);

    const prevHuman = humanPlayer.obelisksVisited;
    const humanRes = interactWithObject(state, humanHero, obelisks[0]);
    expect(humanRes.ok).toBe(true);
    expect(humanRes.prompt).toBeDefined();
    expect(humanRes.prompt?.kind).toBe('obelisk_puzzle');
    if (humanRes.prompt?.kind === 'obelisk_puzzle') {
      expect(humanRes.prompt.previousObelisksVisited).toBe(prevHuman);
      expect(humanRes.prompt.obelisksVisited).toBe(prevHuman + 1);
      expect(humanRes.prompt.totalObelisks).toBe(Math.max(1, state.map.totalObelisks));
    }

    const aiRes = interactWithObject(state, aiHero, obelisks[1]);
    expect(aiRes.ok).toBe(true);
    expect(aiRes.prompt).toBeUndefined();
  });

  it('Bug 3 & Feature: all 20 curated preset scenarios (5 per S/M/L/XL) are valid with zero unreachable objects', () => {
    const sizes: MapSizeId[] = ['small', 'medium', 'large', 'xlarge'];
    expect(PRESET_SCENARIOS.length).toBe(20);
    for (const s of sizes) {
      expect(getScenariosForSize(s).length).toBe(5);
    }

    const colors = ['red', 'blue', 'tan', 'green', 'orange', 'purple', 'teal', 'pink'] as const;
    for (const scenario of PRESET_SCENARIOS) {
      const pCount = Math.min(2, scenario.recommendedPlayers);
      const players = Array.from({ length: pCount }, (_, idx) => ({
        name: `Hero ${idx + 1}`,
        color: colors[idx],
        faction: (idx % 2 === 0 ? 'castle' : 'necropolis') as 'castle' | 'necropolis',
        type: (idx === 0 ? 'human' : 'ai') as 'human' | 'ai',
        team: idx,
      }));
      const map = createScenarioMap(
        makeConfig({
          mapTemplate: 'preset_scenario',
          scenarioId: scenario.id,
          mapSize: scenario.mapSize,
          hasUnderground: scenario.hasUnderground,
          players,
        }),
      );
      expect(map.scenarioId).toBe(scenario.id);
      expect(map.scenarioName).toBe(scenario.name);
      expect(map.rmgArchetype).toBe(scenario.archetype);

      const report = verifyMapFairness(map, pCount);
      expect(report.unreachableObjectIds).toEqual([]);
      expect(report.valid).toBe(true);
    }
  }, 30_000);

  it('Feature: random maps vary starting castle positions, exercise multiple archetypes, and keep all objects reachable', () => {
    const seeds = [1111, 2222, 3333, 4444, 5555, 6666, 7777, 8888];
    const seenArchetypes = new Set<string>();
    const seenP0Coords = new Set<string>();

    for (const seed of seeds) {
      const map = generateRandomMap(
        makeConfig({ mapSize: 'small', seed, hasUnderground: true, rmgArchetype: 'random' }),
      );
      if (map.rmgArchetype) seenArchetypes.add(map.rmgArchetype);

      const p0Town = Object.values(map.objects).find(
        (o) => o.type === 'town' && o.ownerId === 'player_0',
      )!;
      expect(p0Town).toBeDefined();
      seenP0Coords.add(`${p0Town.coord.x},${p0Town.coord.y}`);

      const report = verifyMapFairness(map, 2);
      expect(report.unreachableObjectIds).toEqual([]);
    }

    expect(seenArchetypes.size).toBeGreaterThanOrEqual(3);
    expect(seenP0Coords.size).toBeGreaterThanOrEqual(5);
  }, 15_000);

  it('Audio: uses playback latencyHint, produces pop-free vinylDust, and plays all moods & SFX without throwing', async () => {
    let capturedCtx: FullMockAudioContext | null = null;
    class CapturingAudioCtx extends FullMockAudioContext {
      constructor(opts?: AudioContextOptions) {
        super(opts);
        capturedCtx = this;
      }
    }
    (globalThis as { AudioContext?: unknown }).AudioContext = CapturingAudioCtx;

    const engine = new AudioEngine({ autoAttachUnlockListeners: false });
    const unlocked = await engine.unlock();
    expect(unlocked).toBe(true);
    expect(capturedCtx).not.toBeNull();
    expect((capturedCtx!.receivedOptions as AudioContextOptions | undefined)?.latencyHint).toBe(
      'playback',
    );

    // Pop-free vinylDust check
    const buffers = getSharedBuffers(capturedCtx as unknown as AudioContext);
    let maxAbs = 0;
    for (let ch = 0; ch < buffers.vinylDust.numberOfChannels; ch++) {
      const data = buffers.vinylDust.getChannelData(ch);
      for (let i = 0; i < data.length; i++) {
        const a = Math.abs(data[i] ?? 0);
        if (a > maxAbs) maxAbs = a;
      }
    }
    expect(maxAbs).toBeLessThanOrEqual(0.05);

    // Smoke-test all 12 music moods and all 30 SFX names
    for (const mood of ALL_MUSIC_MOODS) {
      expect(() => engine.setMood(mood, 1.2)).not.toThrow();
    }
    for (const sfx of ALL_SFX_NAMES) {
      expect(() => engine.playSfx(sfx)).not.toThrow();
    }

    engine.dispose();
  });
});
