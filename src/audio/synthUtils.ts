export type AudioContextConstructor = new (
  contextOptions?: AudioContextOptions
) => AudioContext;

interface GlobalWithWebkitAudio {
  AudioContext?: AudioContextConstructor;
  webkitAudioContext?: AudioContextConstructor;
}

export function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof globalThis === 'undefined') {
    return null;
  }
  const g = globalThis as unknown as GlobalWithWebkitAudio;
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function randInt(min: number, maxInclusive: number): number {
  return Math.floor(randRange(min, maxInclusive + 1));
}

export function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] as T;
}

export function createStereoPanner(
  ctx: AudioContext,
  pan: number
): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    return panner;
  }
  const fallback = ctx.createGain();
  fallback.gain.value = 1;
  return fallback;
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { maxTouchPoints?: number };
  const ua = typeof nav.userAgent === 'string' ? nav.userAgent : '';
  if (/Android|iPhone|iPad|iPod|Mobile|Pixel/i.test(ua)) return true;
  if (typeof nav.maxTouchPoints === 'number' && nav.maxTouchPoints > 1 && /Macintosh|Linux/i.test(ua)) {
    return true;
  }
  return false;
}

export function applyClickFreeEnvelope(
  gainParam: AudioParam,
  startTime: number,
  attackSec: number,
  peakGain: number,
  holdSec: number,
  releaseSec: number
): number {
  const safeAtk = Math.max(0.004, attackSec);
  const safeHold = Math.max(0, holdSec);
  const safeRel = Math.max(0.012, releaseSec);
  const safePeak = Math.max(0.0002, peakGain);
  const endTime = startTime + safeAtk + safeHold + safeRel;

  gainParam.setValueAtTime(0.0001, startTime);
  gainParam.linearRampToValueAtTime(safePeak, startTime + safeAtk);
  if (safeHold > 0.001) {
    gainParam.setValueAtTime(safePeak, startTime + safeAtk + safeHold);
  }
  if (typeof gainParam.exponentialRampToValueAtTime === 'function') {
    gainParam.exponentialRampToValueAtTime(0.0001, endTime);
  } else {
    gainParam.linearRampToValueAtTime(0.0001, endTime);
  }
  return endTime;
}

export function attachNodeCleanup(
  source: AudioScheduledSourceNode,
  nodes: readonly (AudioNode | null | undefined)[],
  onEnded?: () => void
): void {
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    for (let i = 0; i < nodes.length; i++) {
      safeDisconnect(nodes[i]);
    }
    onEnded?.();
  };
  if ('onended' in source) {
    try {
      source.onended = cleanup;
    } catch {
      // Ignore in strict mocked nodes
    }
  }
}

export type PluckedTimbre = 'harp' | 'lute' | 'harpsichord' | 'pizzicato';

export interface SharedAudioBuffers {
  whiteNoise: AudioBuffer;
  pinkNoise: AudioBuffer;
  vinylDust: AudioBuffer;
  warmReverbImpulse: AudioBuffer;
  cathedralReverbImpulse: AudioBuffer;
  tapeCurve: Float32Array<ArrayBuffer>;
  pluckedCache: Map<string, AudioBuffer>;
}

const bufferCache = new WeakMap<AudioContext, SharedAudioBuffers>();

function generateWhiteNoise(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }
  return buffer;
}

function generatePinkNoise(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = clamp(pink * 0.11, -1, 1);
    }
  }
  return buffer;
}

/**
 * Generates an ultra-soft, completely pop-free warm room air bed.
 * Legacy crackle/pop impulses were removed because they caused audible clicks on mobile speakers.
 */
function generateVinylDust(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const hiss = (Math.random() * 2 - 1) * 0.014;
      lp = lp * 0.9 + hiss * 0.1;
      data[i] = clamp(lp, -0.015, 0.015);
    }
  }
  return buffer;
}

/**
 * Generates a lush stereo algorithmic hall/cathedral reverb impulse with
 * realistic wooden/stone early reflections and progressively silk-damped tail.
 */
function generateReverbImpulse(
  ctx: AudioContext,
  durationSec: number,
  decayRate: number,
  baseDamping: number
): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sr * durationSec));
  const buffer = ctx.createBuffer(2, length, sr);

  // Musical prime-ratio early reflection tap times (ms)
  const earlyTapsL = [11, 23, 37, 53, 71, 89];
  const earlyTapsR = [13, 29, 43, 59, 79, 97];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const taps = ch === 0 ? earlyTapsL : earlyTapsR;
    let lp1 = 0;
    let lp2 = 0;
    const preDelaySamples = Math.floor(sr * (ch === 0 ? 0.016 : 0.022));

    for (let i = 0; i < length; i++) {
      if (i < preDelaySamples) {
        data[i] = 0;
        continue;
      }
      const norm = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      // Smooth exponential envelope with gentle fade-in over first 28ms to avoid metallic slap
      const attackEnv = Math.min(1, (i - preDelaySamples) / (sr * 0.028));
      const decayEnv = Math.pow(1 - norm, decayRate);
      const raw = (Math.random() * 2 - 1) * attackEnv * decayEnv;

      // Two-pole progressive warm lowpass damping so high frequencies decay faster (natural room air!)
      const damp = clamp(baseDamping + norm * 0.42, 0.12, 0.965);
      lp1 = lp1 * damp + raw * (1 - damp);
      lp2 = lp2 * (damp * 0.85) + lp1 * (1 - damp * 0.85);
      data[i] = lp2 * 0.62;
    }

    // Imprint subtle early reflections for convincing acoustic depth
    taps.forEach((ms, idx) => {
      const tapIdx = Math.floor((ms / 1000) * sr);
      if (tapIdx > 0 && tapIdx < length - 2) {
        const amp = (0.2 / (idx + 1.3)) * (idx % 2 === 0 ? 1 : -1);
        data[tapIdx] = clamp((data[tapIdx] ?? 0) + amp, -1, 1);
        data[tapIdx + 1] = clamp((data[tapIdx + 1] ?? 0) + amp * 0.5, -1, 1);
      }
    });
  }

  return buffer;
}

function createTapeSaturationCurve(amount = 1.25): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const arrayBuffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(arrayBuffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

export function getSharedBuffers(ctx: AudioContext): SharedAudioBuffers {
  const cached = bufferCache.get(ctx);
  if (cached) return cached;

  const mobile = isMobileDevice();
  const created: SharedAudioBuffers = {
    whiteNoise: generateWhiteNoise(ctx, mobile ? 1.5 : 2.0),
    pinkNoise: generatePinkNoise(ctx, mobile ? 1.8 : 2.5),
    vinylDust: generateVinylDust(ctx, 3.0),
    warmReverbImpulse: generateReverbImpulse(ctx, mobile ? 1.35 : 2.3, 2.55, 0.52),
    cathedralReverbImpulse: generateReverbImpulse(ctx, mobile ? 1.9 : 3.2, 2.1, 0.44),
    tapeCurve: createTapeSaturationCurve(1.2),
    pluckedCache: new Map<string, AudioBuffer>(),
  };
  bufferCache.set(ctx, created);
  return created;
}

interface KarplusConfig {
  durationSec: number;
  decayFactor: number;
  brightness: number; // 0.1 (warm woody) .. 0.9 (bright metallic/quill)
  pluckPosition: number; // 0.1 .. 0.5 (comb-filter finger/plectrum position)
  bodyMix: number; // soft fundamental warmth blend
}

const KARPLUS_CONFIGS: Record<PluckedTimbre, KarplusConfig> = {
  harp: {
    durationSec: 2.8,
    decayFactor: 0.9965,
    brightness: 0.46,
    pluckPosition: 0.28,
    bodyMix: 0.26,
  },
  lute: {
    durationSec: 2.1,
    decayFactor: 0.9935,
    brightness: 0.36,
    pluckPosition: 0.22,
    bodyMix: 0.22,
  },
  harpsichord: {
    durationSec: 1.85,
    decayFactor: 0.9945,
    brightness: 0.68,
    pluckPosition: 0.14,
    bodyMix: 0.1,
  },
  pizzicato: {
    durationSec: 1.45,
    decayFactor: 0.989,
    brightness: 0.22,
    pluckPosition: 0.34,
    bodyMix: 0.38,
  },
};

/**
 * Generates and caches a physical-modeling Karplus-Strong plucked string buffer
 * with fractional delay tuning, pluck-position comb filtering, and wooden body warmth.
 */
export function getKarplusStrongBuffer(
  ctx: AudioContext,
  midi: number,
  timbre: PluckedTimbre
): AudioBuffer {
  const roundedMidi = Math.round(clamp(midi, 28, 102));
  const buffers = getSharedBuffers(ctx);
  const key = `${timbre}:${roundedMidi}`;
  const existing = buffers.pluckedCache.get(key);
  if (existing) return existing;

  const cfg = KARPLUS_CONFIGS[timbre];
  const sr = ctx.sampleRate;
  const freq = midiToFreq(roundedMidi);
  const length = Math.max(256, Math.floor(sr * cfg.durationSec));
  const buffer = ctx.createBuffer(1, length, sr);
  const out = buffer.getChannelData(0);

  // Exact fractional delay length for dead-accurate intonation across all registers
  const exactPeriod = sr / freq;
  const delayLen = Math.max(2, Math.floor(exactPeriod));
  const frac = exactPeriod - delayLen;

  const ring = new Float32Array(delayLen + 1);
  // Deterministic pseudo-random pluck excitation so cached strings have consistent warmth
  let seed = (roundedMidi * 2654435761 + timbre.charCodeAt(0) * 1597334677) >>> 0;
  const nextRand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  // Fill excitation delay line with warm low-passed noise + pluck-position comb filter
  const combOffset = Math.max(1, Math.floor(delayLen * cfg.pluckPosition));
  const rawExcite = new Float32Array(delayLen + 1);
  let lp = 0;
  const initSmooth = 1 - cfg.brightness;
  for (let i = 0; i <= delayLen; i++) {
    const n = nextRand();
    lp = lp * initSmooth + n * (1 - initSmooth);
    rawExcite[i] = lp;
  }
  for (let i = 0; i <= delayLen; i++) {
    const delayed = i >= combOffset ? rawExcite[i - combOffset] ?? 0 : 0;
    ring[i] = (rawExcite[i] ?? 0) - delayed * 0.55;
  }

  // Normalize excitation energy
  let peakExcite = 0.0001;
  for (let i = 0; i <= delayLen; i++) {
    const a = Math.abs(ring[i] ?? 0);
    if (a > peakExcite) peakExcite = a;
  }
  for (let i = 0; i <= delayLen; i++) {
    ring[i] = (ring[i] ?? 0) / peakExcite;
  }

  // Compensate decay slightly for higher notes so high harp/lute strings ring naturally
  const freqCompDecay = clamp(
    cfg.decayFactor - Math.max(0, (roundedMidi - 72) * 0.00012),
    0.975,
    0.998
  );
  const brightWeight = clamp(0.5 + cfg.brightness * 0.28, 0.5, 0.78);

  let writeIdx = 0;
  let prevOut = 0;
  let allpassState = 0;
  const allpassCoeff = (1 - frac) / (1 + frac);
  const twoPiFreqOverSr = (2 * Math.PI * freq) / sr;

  for (let i = 0; i < length; i++) {
    const cur = ring[writeIdx] ?? 0;
    const nextIdx = (writeIdx + 1) % delayLen;
    const nxt = ring[nextIdx] ?? 0;

    // One-zero lowpass string damping filter
    const filtered = (cur * brightWeight + nxt * (1 - brightWeight)) * freqCompDecay;
    // First-order allpass fractional delay for exact pitch tuning
    const tuned = allpassCoeff * (filtered - allpassState) + prevOut;
    allpassState = tuned;
    prevOut = filtered;

    ring[writeIdx] = tuned;
    writeIdx = nextIdx;

    // Blend subtle warm fundamental sine body (simulates wooden soundboard resonance)
    const bodyEnv = Math.exp(-i / (sr * (cfg.durationSec * 0.42)));
    const body = Math.sin(twoPiFreqOverSr * i) * bodyEnv * cfg.bodyMix;

    // Soft micro-attack (2ms) and smooth tail fade-out (last 60ms)
    const atk = Math.min(1, i / (sr * 0.002));
    const tail = Math.min(1, (length - 1 - i) / (sr * 0.06));
    out[i] = clamp((tuned * (1 - cfg.bodyMix * 0.45) + body) * atk * tail, -1, 1);
  }

  // Keep cache bounded comfortably (max 256 buffers across a long session)
  if (buffers.pluckedCache.size > 256) {
    const firstKey = buffers.pluckedCache.keys().next().value;
    if (firstKey !== undefined) {
      buffers.pluckedCache.delete(firstKey);
    }
  }
  buffers.pluckedCache.set(key, buffer);
  return buffer;
}

export function safeDisconnect(node: AudioNode | null | undefined): void {
  if (!node) return;
  try {
    node.disconnect();
  } catch {
    // Already disconnected
  }
}

export function safeStop(source: AudioScheduledSourceNode | null | undefined): void {
  if (!source) return;
  try {
    source.stop();
  } catch {
    // Already stopped or not started
  }
}
