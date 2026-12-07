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

export interface SharedAudioBuffers {
  whiteNoise: AudioBuffer;
  pinkNoise: AudioBuffer;
  vinylDust: AudioBuffer;
  warmReverbImpulse: AudioBuffer;
  cathedralReverbImpulse: AudioBuffer;
  tapeCurve: Float32Array<ArrayBuffer>;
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

function generateVinylDust(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      // Soft tape floor hiss
      const hiss = (Math.random() * 2 - 1) * 0.032;
      lp = lp * 0.82 + hiss * 0.18;
      let sample = lp;

      // Occasional gentle vinyl crackle ticks
      const r = Math.random();
      if (r > 0.99965) {
        const pop = (Math.random() * 0.45 + 0.2) * (Math.random() < 0.5 ? 1 : -1);
        sample += pop;
        if (i + 1 < length) data[i + 1] = (data[i + 1] ?? 0) + pop * 0.45;
        if (i + 2 < length) data[i + 2] = (data[i + 2] ?? 0) - pop * 0.18;
      } else if (r > 0.9985) {
        sample += (Math.random() * 2 - 1) * 0.07;
      }
      data[i] = clamp(sample, -1, 1);
    }
  }
  return buffer;
}

function generateReverbImpulse(
  ctx: AudioContext,
  durationSec: number,
  decayRate: number,
  damping: number
): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let prev = 0;
    const preDelaySamples = Math.floor(ctx.sampleRate * (ch === 0 ? 0.014 : 0.019));

    for (let i = 0; i < length; i++) {
      if (i < preDelaySamples) {
        data[i] = 0;
        continue;
      }
      const t = (i - preDelaySamples) / (length - preDelaySamples);
      const env = Math.pow(1 - t, decayRate);
      // Add subtle early reflections in the first 70ms
      const earlyBoost = i < ctx.sampleRate * 0.07 ? 1.25 : 1.0;
      const white = (Math.random() * 2 - 1) * env * earlyBoost;
      // Progressive low-pass damping over tail
      const damp = clamp(damping + t * 0.35, 0.1, 0.96);
      prev = prev * damp + white * (1 - damp);
      data[i] = prev * 0.65;
    }
  }
  return buffer;
}

function createTapeSaturationCurve(amount = 1.6): Float32Array<ArrayBuffer> {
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

  const created: SharedAudioBuffers = {
    whiteNoise: generateWhiteNoise(ctx, 2.0),
    pinkNoise: generatePinkNoise(ctx, 2.5),
    vinylDust: generateVinylDust(ctx, 4.5),
    warmReverbImpulse: generateReverbImpulse(ctx, 2.2, 2.7, 0.48),
    cathedralReverbImpulse: generateReverbImpulse(ctx, 3.8, 2.2, 0.36),
    tapeCurve: createTapeSaturationCurve(1.45),
  };
  bufferCache.set(ctx, created);
  return created;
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
