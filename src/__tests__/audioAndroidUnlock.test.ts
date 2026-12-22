import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../audio/AudioEngine';

type ListenerFn = (...args: unknown[]) => void;

class MockEventTarget {
  private listeners = new Map<string, Set<ListenerFn>>();

  addEventListener(type: string, fn: ListenerFn): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: ListenerFn): void {
    this.listeners.get(type)?.delete(fn);
  }

  dispatch(type: string): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const fn of Array.from(set)) {
      fn();
    }
  }

  listenerCount(type?: string): number {
    if (type) return this.listeners.get(type)?.size ?? 0;
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }
}

function makeMockAudioNode() {
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    gain: {
      value: 1,
      setValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    },
    frequency: { value: 440, setValueAtTime: vi.fn() },
    Q: { value: 1, setValueAtTime: vi.fn() },
    threshold: { value: -9 },
    knee: { value: 14 },
    ratio: { value: 3.5 },
    attack: { value: 0.006 },
    release: { value: 0.16 },
    delayTime: { setValueAtTime: vi.fn() },
    buffer: null as unknown,
    loop: false,
    curve: null as unknown,
    oversample: 'none',
  };
}

class MockAudioContext extends MockEventTarget {
  public state: AudioContextState = 'suspended';
  public currentTime = 0;
  public sampleRate = 44100;
  public destination = makeMockAudioNode();
  public resumeCalls: Array<() => Promise<void>> = [];
  public bufferSourcesStarted = 0;
  public closed = false;

  createGain() {
    return makeMockAudioNode();
  }
  createBiquadFilter() {
    return makeMockAudioNode();
  }
  createDynamicsCompressor() {
    return makeMockAudioNode();
  }
  createDelay() {
    return makeMockAudioNode();
  }
  createOscillator() {
    return makeMockAudioNode();
  }
  createWaveShaper() {
    return makeMockAudioNode();
  }
  createConvolver() {
    return makeMockAudioNode();
  }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    return {
      length,
      sampleRate,
      getChannelData: () => new Float32Array(length),
    };
  }
  createBufferSource() {
    const node = makeMockAudioNode();
    node.start = vi.fn(() => {
      this.bufferSourcesStarted += 1;
    });
    return node;
  }
  async resume(): Promise<void> {
    const next = this.resumeCalls.shift();
    if (next) {
      return next();
    }
    this.state = 'running';
    this.dispatch('statechange');
  }
  async close(): Promise<void> {
    this.closed = true;
    this.state = 'closed';
  }
}

describe('AudioEngine Android/mobile unlock & recovery', () => {
  const origWindow = (globalThis as { window?: unknown }).window;
  const origDocument = (globalThis as { document?: unknown }).document;
  const origAudioContext = (globalThis as { AudioContext?: unknown }).AudioContext;

  afterEach(() => {
    (globalThis as { window?: unknown }).window = origWindow;
    (globalThis as { document?: unknown }).document = origDocument;
    (globalThis as { AudioContext?: unknown }).AudioContext = origAudioContext;
  });

  it('does not let a hanging touchstart resume() block a subsequent click/touchend unlock', async () => {
    const mockWin = new MockEventTarget();
    const mockDoc = Object.assign(new MockEventTarget(), { hidden: false });
    let createdCtx: MockAudioContext | null = null;

    class CapturingCtx extends MockAudioContext {
      constructor() {
        super();
        createdCtx = this;
        // First resume() (from touchstart) hangs forever like Chrome Android
        this.resumeCalls.push(() => new Promise<void>(() => {}));
        // Second resume() (from touchend/click) succeeds
        this.resumeCalls.push(async () => {
          this.state = 'running';
          this.dispatch('statechange');
        });
      }
    }

    (globalThis as { window?: unknown }).window = mockWin;
    (globalThis as { document?: unknown }).document = mockDoc;
    (globalThis as { AudioContext?: unknown }).AudioContext = CapturingCtx;

    const engine = new AudioEngine({ autoAttachUnlockListeners: true });
    expect(engine.isUnlocked()).toBe(false);

    // 1. touchstart triggers a hanging resume()
    mockWin.dispatch('touchstart');
    expect(createdCtx).not.toBeNull();
    expect(createdCtx!.bufferSourcesStarted).toBe(1);
    expect(engine.isUnlocked()).toBe(false);

    // 2. touchend/click MUST still call resume() and succeed
    const ok = await engine.unlock();
    expect(ok).toBe(true);
    expect(engine.isUnlocked()).toBe(true);
    expect(createdCtx!.bufferSourcesStarted).toBeGreaterThanOrEqual(2);
    // Gesture listeners detach once running
    expect(mockWin.listenerCount('click')).toBe(0);
    expect(mockWin.listenerCount('touchend')).toBe(0);

    engine.dispose();
  });

  it('re-attaches gesture listeners on statechange running -> suspended and recovers', async () => {
    const mockWin = new MockEventTarget();
    const mockDoc = Object.assign(new MockEventTarget(), { hidden: false });
    let createdCtx: MockAudioContext | null = null;

    class CapturingCtx extends MockAudioContext {
      constructor() {
        super();
        createdCtx = this;
      }
    }

    (globalThis as { window?: unknown }).window = mockWin;
    (globalThis as { document?: unknown }).document = mockDoc;
    (globalThis as { AudioContext?: unknown }).AudioContext = CapturingCtx;

    const engine = new AudioEngine({ autoAttachUnlockListeners: true });
    await engine.unlock();
    expect(engine.isUnlocked()).toBe(true);
    expect(mockWin.listenerCount('click')).toBe(0);

    // Simulate Android locking / backgrounding suspending the context
    createdCtx!.state = 'suspended';
    createdCtx!.dispatch('statechange');
    expect(engine.isUnlocked()).toBe(false);
    expect(mockWin.listenerCount('click')).toBe(1);
    expect(mockWin.listenerCount('touchend')).toBe(1);

    // Next user tap recovers audio
    mockWin.dispatch('click');
    await Promise.resolve();
    expect(engine.isUnlocked()).toBe(true);
    expect(mockWin.listenerCount('click')).toBe(0);

    engine.dispose();
  });

  it('removes all window, document, and AudioContext listeners on dispose()', async () => {
    const mockWin = new MockEventTarget();
    const mockDoc = Object.assign(new MockEventTarget(), { hidden: false });
    let createdCtx: MockAudioContext | null = null;

    class CapturingCtx extends MockAudioContext {
      constructor() {
        super();
        createdCtx = this;
      }
    }

    (globalThis as { window?: unknown }).window = mockWin;
    (globalThis as { document?: unknown }).document = mockDoc;
    (globalThis as { AudioContext?: unknown }).AudioContext = CapturingCtx;

    const engine = new AudioEngine({ autoAttachUnlockListeners: true });
    await engine.unlock();
    expect(mockDoc.listenerCount('visibilitychange')).toBe(1);
    expect(mockWin.listenerCount('pageshow')).toBe(1);
    expect(mockWin.listenerCount('focus')).toBe(1);

    engine.dispose();
    expect(mockWin.listenerCount()).toBe(0);
    expect(mockDoc.listenerCount()).toBe(0);
    expect(createdCtx!.listenerCount('statechange')).toBe(0);
    expect(createdCtx!.closed).toBe(true);
  });
});
