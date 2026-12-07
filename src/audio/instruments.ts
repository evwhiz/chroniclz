import {
  clamp,
  createStereoPanner,
  getKarplusStrongBuffer,
  getSharedBuffers,
  midiToFreq,
  randRange,
  type PluckedTimbre,
  type SharedAudioBuffers,
} from './synthUtils';

export type PercussionKind =
  | 'lofi_kick'
  | 'brush_snare'
  | 'military_snare'
  | 'timpani'
  | 'shaker'
  | 'tambourine'
  | 'frame_drum';

export interface InstrumentBusTargets {
  dryInput: AudioNode;
  reverbSend: AudioNode;
  delaySend?: AudioNode;
}

export class InstrumentRack {
  private readonly ctx: AudioContext;
  private readonly targets: InstrumentBusTargets;
  private readonly buffers: SharedAudioBuffers;

  constructor(ctx: AudioContext, targets: InstrumentBusTargets) {
    this.ctx = ctx;
    this.targets = targets;
    this.buffers = getSharedBuffers(ctx);
  }

  private route(
    node: AudioNode,
    pan = 0,
    reverbAmount = 0.35,
    delayAmount = 0
  ): void {
    const panner = createStereoPanner(this.ctx, pan);
    node.connect(panner);
    panner.connect(this.targets.dryInput);

    if (reverbAmount > 0.001) {
      const revGain = this.ctx.createGain();
      revGain.gain.value = reverbAmount;
      panner.connect(revGain);
      revGain.connect(this.targets.reverbSend);
    }

    if (delayAmount > 0.001 && this.targets.delaySend) {
      const delGain = this.ctx.createGain();
      delGain.gain.value = delayAmount;
      panner.connect(delGain);
      delGain.connect(this.targets.delaySend);
    }
  }

  // --- Karplus-Strong Physical-Modeling Plucked Strings ---

  private playKarplusPluck(
    timbre: PluckedTimbre,
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan: number,
    reverbSend: number,
    delaySend: number,
    bodyFreqHz: number,
    maxCutoffHz: number
  ): void {
    const buffer = getKarplusStrongBuffer(this.ctx, midi, timbre);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    // Gentle wooden body resonance
    const bodyEq = this.ctx.createBiquadFilter();
    bodyEq.type = 'peaking';
    bodyEq.frequency.setValueAtTime(bodyFreqHz, startTime);
    bodyEq.Q.setValueAtTime(1.1, startTime);
    bodyEq.gain.setValueAtTime(2.6, startTime);

    // Silk low-pass cap for warmth
    const silk = this.ctx.createBiquadFilter();
    silk.type = 'lowpass';
    silk.frequency.setValueAtTime(maxCutoffHz, startTime);
    silk.Q.setValueAtTime(0.6, startTime);

    const playDur = Math.min(buffer.duration, Math.max(0.12, duration));
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(Math.max(0.0001, velocity), startTime);
    env.gain.setValueAtTime(Math.max(0.0001, velocity * 0.85), startTime + playDur * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + playDur);

    src.connect(bodyEq);
    bodyEq.connect(silk);
    silk.connect(env);
    this.route(env, pan, reverbSend, delaySend);

    src.start(startTime);
    src.stop(startTime + playDur + 0.03);
  }

  public playPluckedHarp(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0
  ): void {
    // Stereo spread gently follows harp pitch register (low left -> high right)
    const registerPan = clamp(pan + ((midi - 66) / 28) * 0.25, -0.75, 0.75);
    this.playKarplusPluck(
      'harp',
      startTime,
      midi,
      Math.max(1.2, duration),
      velocity,
      registerPan,
      0.58,
      0.24,
      320,
      4400
    );
  }

  public playMedievalLute(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0
  ): void {
    this.playKarplusPluck(
      'lute',
      startTime,
      midi,
      Math.max(0.5, duration),
      velocity,
      pan,
      0.38,
      0.14,
      250,
      3200
    );
  }

  public playBaroqueHarpsichord(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0
  ): void {
    this.playKarplusPluck(
      'harpsichord',
      startTime,
      midi,
      Math.max(0.35, duration),
      velocity,
      pan,
      0.36,
      0.1,
      540,
      4200
    );
    // Subtle 4' octave coupler sparkle
    if (midi < 78) {
      this.playKarplusPluck(
        'harpsichord',
        startTime + 0.004,
        midi + 12,
        Math.max(0.25, duration * 0.65),
        velocity * 0.26,
        clamp(pan + 0.12, -0.8, 0.8),
        0.4,
        0.08,
        820,
        4500
      );
    }
  }

  public playPizzicatoBass(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0
  ): void {
    // Woody Karplus-Strong upright bass pluck + deep warm fundamental reinforcement
    this.playKarplusPluck(
      'pizzicato',
      startTime,
      midi,
      Math.max(0.45, duration),
      velocity * 0.85,
      pan,
      0.18,
      0,
      140,
      1400
    );

    const freq = midiToFreq(midi);
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, startTime);

    const subEnv = this.ctx.createGain();
    const atk = Math.min(0.014, duration * 0.2);
    subEnv.gain.setValueAtTime(0.0001, startTime);
    subEnv.gain.linearRampToValueAtTime(velocity * 0.72, startTime + atk);
    subEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.2, duration));

    sub.connect(subEnv);
    this.route(subEnv, pan, 0.12, 0);
    sub.start(startTime);
    sub.stop(startTime + Math.max(0.2, duration) + 0.03);
  }

  // --- Expressive Lyrical Flute / Medieval Recorder ---

  public playLyricalFlute(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0,
    prevMidi?: number
  ): void {
    const freq = midiToFreq(midi);
    const dur = Math.max(0.14, duration);

    // Warm fundamental + gentle 2nd & 3rd breath harmonics
    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sine';

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';

    const osc3 = this.ctx.createOscillator();
    osc3.type = 'sine';

    // Smooth legato glide from previous note if phrased closely
    const useLegato =
      prevMidi !== undefined && Math.abs(prevMidi - midi) > 0 && Math.abs(prevMidi - midi) <= 7;
    if (useLegato) {
      const startFreq = midiToFreq(prevMidi);
      const glideSec = Math.min(0.055, dur * 0.22);
      osc1.frequency.setValueAtTime(startFreq, startTime);
      osc1.frequency.exponentialRampToValueAtTime(freq, startTime + glideSec);
      osc2.frequency.setValueAtTime(startFreq * 2, startTime);
      osc2.frequency.exponentialRampToValueAtTime(freq * 2, startTime + glideSec);
      osc3.frequency.setValueAtTime(startFreq * 3, startTime);
      osc3.frequency.exponentialRampToValueAtTime(freq * 3, startTime + glideSec);
    } else {
      // Subtle expressive pitch bloom
      osc1.frequency.setValueAtTime(freq * 0.992, startTime);
      osc1.frequency.exponentialRampToValueAtTime(freq, startTime + 0.045);
      osc2.frequency.setValueAtTime(freq * 2 * 0.992, startTime);
      osc2.frequency.exponentialRampToValueAtTime(freq * 2, startTime + 0.045);
      osc3.frequency.setValueAtTime(freq * 3, startTime);
    }

    // Delayed blooming vibrato (4.8 Hz) on sustained lyrical notes
    if (dur > 0.3) {
      const vib = this.ctx.createOscillator();
      vib.type = 'sine';
      vib.frequency.setValueAtTime(4.8, startTime);

      const vibDepth1 = this.ctx.createGain();
      vibDepth1.gain.setValueAtTime(0.0001, startTime);
      vibDepth1.gain.linearRampToValueAtTime(freq * 0.0085, startTime + Math.min(0.28, dur * 0.55));
      vib.connect(vibDepth1);
      vibDepth1.connect(osc1.frequency);

      const vibDepth2 = this.ctx.createGain();
      vibDepth2.gain.setValueAtTime(0.0001, startTime);
      vibDepth2.gain.linearRampToValueAtTime(freq * 2 * 0.0085, startTime + Math.min(0.28, dur * 0.55));
      vib.connect(vibDepth2);
      vibDepth2.connect(osc2.frequency);

      vib.start(startTime);
      vib.stop(startTime + dur + 0.06);
    }

    const g1 = this.ctx.createGain();
    g1.gain.value = 0.78;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.19;
    const g3 = this.ctx.createGain();
    g3.gain.value = 0.055;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * 3.4), startTime);
    filter.Q.setValueAtTime(0.7, startTime);

    const env = this.ctx.createGain();
    const atk = Math.min(useLegato ? 0.045 : 0.075, dur * 0.3);
    const peakPoint = startTime + Math.max(atk + 0.01, dur * 0.45);
    const relStart = startTime + Math.max(atk + 0.02, dur * 0.78);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.88, startTime + atk);
    env.gain.linearRampToValueAtTime(velocity, peakPoint);
    env.gain.linearRampToValueAtTime(velocity * 0.76, relStart);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc1.connect(g1);
    osc2.connect(g2);
    osc3.connect(g3);
    g1.connect(filter);
    g2.connect(filter);
    g3.connect(filter);
    filter.connect(env);
    this.route(env, pan, 0.54, 0.22);

    // Delicate airy breath transient (soft chiff on non-legato articulations)
    const breath = this.ctx.createBufferSource();
    breath.buffer = this.buffers.pinkNoise;
    const breathFilter = this.ctx.createBiquadFilter();
    breathFilter.type = 'bandpass';
    breathFilter.frequency.setValueAtTime(clamp(freq * 2.1, 600, 3800), startTime);
    breathFilter.Q.setValueAtTime(2.6, startTime);
    const breathEnv = this.ctx.createGain();
    const breathGain = velocity * (useLegato ? 0.08 : 0.17);
    const breathDur = Math.min(0.12, dur * 0.4);
    breathEnv.gain.setValueAtTime(0.0001, startTime);
    breathEnv.gain.linearRampToValueAtTime(breathGain, startTime + 0.018);
    breathEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + breathDur);

    breath.connect(breathFilter);
    breathFilter.connect(breathEnv);
    this.route(breathEnv, pan, 0.45, 0.12);

    osc1.start(startTime);
    osc2.start(startTime);
    osc3.start(startTime);
    osc1.stop(startTime + dur + 0.05);
    osc2.stop(startTime + dur + 0.05);
    osc3.stop(startTime + dur + 0.05);
    breath.start(startTime, Math.random() * 1.2, breathDur + 0.02);
  }

  // --- Expressive Solo Bowed Cello ---

  public playBowedCello(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0,
    prevMidi?: number
  ): void {
    const freq = midiToFreq(midi);
    const dur = Math.max(0.18, duration);
    const useLegato =
      prevMidi !== undefined && Math.abs(prevMidi - midi) > 0 && Math.abs(prevMidi - midi) <= 7;

    const bowSaw = this.ctx.createOscillator();
    bowSaw.type = 'sawtooth';
    const warmTri = this.ctx.createOscillator();
    warmTri.type = 'triangle';
    warmTri.detune.setValueAtTime(-5, startTime);

    if (useLegato) {
      const startFreq = midiToFreq(prevMidi);
      const glide = Math.min(0.085, dur * 0.25);
      bowSaw.frequency.setValueAtTime(startFreq, startTime);
      bowSaw.frequency.exponentialRampToValueAtTime(freq, startTime + glide);
      warmTri.frequency.setValueAtTime(startFreq, startTime);
      warmTri.frequency.exponentialRampToValueAtTime(freq, startTime + glide);
    } else {
      bowSaw.frequency.setValueAtTime(freq * 0.994, startTime);
      bowSaw.frequency.exponentialRampToValueAtTime(freq, startTime + 0.075);
      warmTri.frequency.setValueAtTime(freq * 0.994, startTime);
      warmTri.frequency.exponentialRampToValueAtTime(freq, startTime + 0.075);
    }

    // Expressive blooming vibrato (4.6 Hz)
    if (dur > 0.35) {
      const vib = this.ctx.createOscillator();
      vib.type = 'sine';
      vib.frequency.setValueAtTime(4.6, startTime);
      const vibGain = this.ctx.createGain();
      vibGain.gain.setValueAtTime(0.0001, startTime);
      vibGain.gain.linearRampToValueAtTime(freq * 0.0095, startTime + Math.min(0.35, dur * 0.5));
      vib.connect(vibGain);
      vibGain.connect(bowSaw.frequency);
      vibGain.connect(warmTri.frequency);
      vib.start(startTime);
      vib.stop(startTime + dur + 0.06);
    }

    const sawMix = this.ctx.createGain();
    sawMix.gain.value = 0.56;
    const triMix = this.ctx.createGain();
    triMix.gain.value = 0.52;

    // Cello wooden body resonance EQ
    const bodyEq = this.ctx.createBiquadFilter();
    bodyEq.type = 'peaking';
    bodyEq.frequency.setValueAtTime(235, startTime);
    bodyEq.Q.setValueAtTime(1.2, startTime);
    bodyEq.gain.setValueAtTime(3.2, startTime);

    // Bow-pressure low-pass filter envelope (velvety bloom, never scratchy)
    const bowFilter = this.ctx.createBiquadFilter();
    bowFilter.type = 'lowpass';
    bowFilter.Q.setValueAtTime(1.1, startTime);
    const startCut = clamp(freq * 2.0, 260, 1200);
    const peakCut = clamp(freq * 4.2, 520, 2400);
    bowFilter.frequency.setValueAtTime(startCut, startTime);
    bowFilter.frequency.linearRampToValueAtTime(peakCut, startTime + Math.min(0.32, dur * 0.45));
    bowFilter.frequency.linearRampToValueAtTime(startCut * 0.95, startTime + dur);

    const env = this.ctx.createGain();
    const atk = Math.min(useLegato ? 0.075 : 0.14, dur * 0.28);
    const relStart = startTime + Math.max(atk + 0.02, dur * 0.74);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + atk);
    env.gain.setValueAtTime(velocity * 0.88, relStart);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    bowSaw.connect(sawMix);
    warmTri.connect(triMix);
    sawMix.connect(bodyEq);
    triMix.connect(bodyEq);
    bodyEq.connect(bowFilter);
    bowFilter.connect(env);
    this.route(env, pan, 0.62, 0.16);

    bowSaw.start(startTime);
    warmTri.start(startTime);
    bowSaw.stop(startTime + dur + 0.06);
    warmTri.stop(startTime + dur + 0.06);
  }

  // --- Lush 3-Voice Chamber Strings Pad / Counter-Melody ---

  public playChamberStrings(
    startTime: number,
    midis: readonly number[],
    duration: number,
    velocity: number,
    dark = false
  ): void {
    const dur = Math.max(0.35, duration);
    const perNoteGain = velocity / Math.max(1, Math.sqrt(midis.length));
    const chorusDetunes = [-8, 0, 7] as const;
    const chorusPans = [-0.42, 0, 0.42] as const;

    midis.forEach((midi, noteIdx) => {
      const freq = midiToFreq(midi);
      const basePan = -0.2 + (noteIdx / Math.max(1, midis.length - 1)) * 0.4;

      chorusDetunes.forEach((detune, voiceIdx) => {
        const osc = this.ctx.createOscillator();
        osc.type = voiceIdx === 1 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(freq, startTime);
        osc.detune.setValueAtTime(detune, startTime);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.setValueAtTime(0.85, startTime);
        const startCut = dark ? 440 : 680;
        const peakCut = dark ? 1280 : 1950;
        filter.frequency.setValueAtTime(startCut, startTime);
        filter.frequency.linearRampToValueAtTime(peakCut, startTime + dur * 0.48);
        filter.frequency.linearRampToValueAtTime(startCut * 0.92, startTime + dur);

        const env = this.ctx.createGain();
        const atk = Math.min(0.42, dur * 0.3);
        const relStart = startTime + Math.max(atk + 0.02, dur * 0.68);
        const voiceGain = perNoteGain * (voiceIdx === 1 ? 0.38 : 0.28);
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(voiceGain, startTime + atk);
        env.gain.setValueAtTime(voiceGain * 0.9, relStart);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

        osc.connect(filter);
        filter.connect(env);
        const pan = clamp(basePan * 0.5 + (chorusPans[voiceIdx] ?? 0) * 0.65, -0.8, 0.8);
        this.route(env, pan, dark ? 0.68 : 0.56, 0.1);

        osc.start(startTime);
        osc.stop(startTime + dur + 0.06);
      });
    });
  }

  // --- Authentic 2-Op FM Warm Rhodes Electric Piano ---

  public playWarmRhodes(
    startTime: number,
    midis: readonly number[],
    duration: number,
    velocity: number
  ): void {
    const dur = Math.max(0.3, duration);
    const perNoteGain = velocity / Math.max(1, Math.sqrt(midis.length));

    midis.forEach((midi, idx) => {
      const noteStart = startTime + idx * 0.02;
      const freq = midiToFreq(midi);
      const pan = -0.32 + (idx / Math.max(1, midis.length - 1)) * 0.64;

      // Carrier: silky sustaining sine body
      const carrier = this.ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(freq, noteStart);

      // FM Modulator: creates genuine warm Rhodes bell-tine transient that melts into pure warmth
      const mod = this.ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * 7.0, noteStart);

      const modGain = this.ctx.createGain();
      const modIndex = Math.min(freq * 0.65, 240);
      modGain.gain.setValueAtTime(modIndex, noteStart);
      modGain.gain.exponentialRampToValueAtTime(0.01, noteStart + Math.min(0.18, dur * 0.35));

      mod.connect(modGain);
      modGain.connect(carrier.frequency);

      // Subtle warm chorus double
      const chorus = this.ctx.createOscillator();
      chorus.type = 'triangle';
      chorus.frequency.setValueAtTime(freq, noteStart);
      chorus.detune.setValueAtTime(4.5, noteStart);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2450, noteStart);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, noteStart);
      env.gain.linearRampToValueAtTime(perNoteGain, noteStart + 0.012);
      env.gain.exponentialRampToValueAtTime(
        perNoteGain * 0.45,
        noteStart + Math.min(0.55, dur * 0.5)
      );
      env.gain.exponentialRampToValueAtTime(0.0001, noteStart + dur);

      const chorusMix = this.ctx.createGain();
      chorusMix.gain.value = 0.24;

      carrier.connect(filter);
      chorus.connect(chorusMix);
      chorusMix.connect(filter);
      filter.connect(env);
      this.route(env, pan, 0.44, 0.16);

      carrier.start(noteStart);
      mod.start(noteStart);
      chorus.start(noteStart);
      carrier.stop(noteStart + dur + 0.04);
      mod.stop(noteStart + Math.min(0.22, dur * 0.4) + 0.02);
      chorus.stop(noteStart + dur + 0.04);
    });
  }

  // --- Crystalline FM Celesta / Music-Box ---

  public playCelestaMusicBox(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0
  ): void {
    const freq = midiToFreq(midi);
    const dur = Math.max(0.35, duration);
    const drift = randRange(-4, 4);

    // Pure crystalline FM carrier
    const carrier = this.ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, startTime);
    carrier.detune.setValueAtTime(drift, startTime);

    // Harmonic FM chime modulator (ratio 3.0) for authentic celesta hammer strike
    const mod = this.ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 3.0, startTime);

    const modGain = this.ctx.createGain();
    modGain.gain.setValueAtTime(Math.min(freq * 0.55, 420), startTime);
    modGain.gain.exponentialRampToValueAtTime(0.01, startTime + Math.min(0.14, dur * 0.25));

    mod.connect(modGain);
    modGain.connect(carrier.frequency);

    // Delicate music-box bell overtone
    const shimmer = this.ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(freq * 2.756, startTime);
    shimmer.detune.setValueAtTime(-drift, startTime);

    const bodyEnv = this.ctx.createGain();
    bodyEnv.gain.setValueAtTime(0.0001, startTime);
    bodyEnv.gain.linearRampToValueAtTime(velocity, startTime + 0.004);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    const shimEnv = this.ctx.createGain();
    shimEnv.gain.setValueAtTime(0.0001, startTime);
    shimEnv.gain.linearRampToValueAtTime(velocity * 0.18, startTime + 0.003);
    shimEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + dur * 0.36);

    // Cap high harmonics softly so high bells sparkle without piercing
    const silk = this.ctx.createBiquadFilter();
    silk.type = 'lowpass';
    silk.frequency.setValueAtTime(5200, startTime);

    carrier.connect(bodyEnv);
    shimmer.connect(shimEnv);
    bodyEnv.connect(silk);
    shimEnv.connect(silk);

    const stereoPan = clamp(pan + ((midi - 72) / 24) * 0.22, -0.75, 0.75);
    this.route(silk, stereoPan, 0.68, 0.32);

    carrier.start(startTime);
    mod.start(startTime);
    shimmer.start(startTime);
    carrier.stop(startTime + dur + 0.04);
    mod.stop(startTime + Math.min(0.18, dur * 0.3) + 0.02);
    shimmer.stop(startTime + dur * 0.4 + 0.04);
  }

  // --- Velvety Multi-Rank Cathedral Pipe Organ ---

  public playCathedralOrgan(
    startTime: number,
    midis: readonly number[],
    duration: number,
    velocity: number
  ): void {
    const dur = Math.max(0.4, duration);
    const perNoteGain = velocity / Math.max(1, Math.sqrt(midis.length));

    midis.forEach((midi, idx) => {
      const freq = midiToFreq(midi);
      const pan = -0.35 + (idx / Math.max(1, midis.length - 1)) * 0.7;

      // 8' Principal + 4' Octave + gentle 16' Sub-bass (for lowest note)
      const ranks: Array<{ mult: number; type: OscillatorType; gain: number; detune: number }> = [
        { mult: 1.0, type: 'triangle', gain: 0.52, detune: -4 },
        { mult: 1.0, type: 'sawtooth', gain: 0.26, detune: 5 },
        { mult: 2.0, type: 'sine', gain: 0.18, detune: 2 },
      ];
      if (idx === 0) {
        ranks.push({ mult: 0.5, type: 'sine', gain: 0.34, detune: 0 });
      }

      const mix = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(0.75, startTime);
      filter.frequency.setValueAtTime(920, startTime);
      filter.frequency.linearRampToValueAtTime(1650, startTime + dur * 0.45);
      filter.frequency.linearRampToValueAtTime(1050, startTime + dur);

      const env = this.ctx.createGain();
      const atk = Math.min(0.24, dur * 0.25);
      const relStart = startTime + Math.max(atk + 0.02, dur * 0.75);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(perNoteGain, startTime + atk);
      env.gain.setValueAtTime(perNoteGain * 0.92, relStart);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

      for (const r of ranks) {
        const osc = this.ctx.createOscillator();
        osc.type = r.type;
        osc.frequency.setValueAtTime(freq * r.mult, startTime);
        osc.detune.setValueAtTime(r.detune, startTime);

        const g = this.ctx.createGain();
        g.gain.value = r.gain;
        osc.connect(g);
        g.connect(mix);

        osc.start(startTime);
        osc.stop(startTime + dur + 0.06);
      }

      mix.connect(filter);
      filter.connect(env);
      this.route(env, pan, 0.72, 0.12);
    });
  }

  // --- Noble Warm French Horn ---

  public playFrenchHorn(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0,
    prevMidi?: number
  ): void {
    const freq = midiToFreq(midi);
    const dur = Math.max(0.16, duration);
    const useLegato =
      prevMidi !== undefined && Math.abs(prevMidi - midi) > 0 && Math.abs(prevMidi - midi) <= 7;

    const voices: Array<{ type: OscillatorType; detune: number; weight: number }> = [
      { type: 'sawtooth', detune: -6, weight: 0.42 },
      { type: 'sawtooth', detune: 5, weight: 0.42 },
      { type: 'triangle', detune: 0, weight: 0.36 },
    ];

    const mix = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.35, startTime);
    const startCut = clamp(freq * 1.15, 220, 900);
    const bloomCut = clamp(freq * 3.6, 620, 2350);
    const sustainCut = clamp(freq * 2.0, 380, 1450);
    filter.frequency.setValueAtTime(startCut, startTime);
    filter.frequency.exponentialRampToValueAtTime(bloomCut, startTime + Math.min(0.12, dur * 0.35));
    filter.frequency.exponentialRampToValueAtTime(sustainCut, startTime + dur);

    const env = this.ctx.createGain();
    const atk = Math.min(useLegato ? 0.045 : 0.065, dur * 0.32);
    const relStart = startTime + Math.max(atk + 0.01, dur * 0.74);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + atk);
    env.gain.setValueAtTime(velocity * 0.88, relStart);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    for (const v of voices) {
      const osc = this.ctx.createOscillator();
      osc.type = v.type;
      osc.detune.setValueAtTime(v.detune, startTime);
      if (useLegato) {
        osc.frequency.setValueAtTime(midiToFreq(prevMidi), startTime);
        osc.frequency.exponentialRampToValueAtTime(freq, startTime + Math.min(0.05, dur * 0.2));
      } else {
        osc.frequency.setValueAtTime(freq, startTime);
      }

      const g = this.ctx.createGain();
      g.gain.value = v.weight;
      osc.connect(g);
      g.connect(mix);

      osc.start(startTime);
      osc.stop(startTime + dur + 0.05);
    }

    mix.connect(filter);
    filter.connect(env);
    this.route(env, pan, 0.56, 0.14);
  }

  // --- Warm Musical Percussion ---

  public playPercussion(
    startTime: number,
    kind: PercussionKind,
    velocity: number
  ): void {
    switch (kind) {
      case 'lofi_kick': {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(112, startTime);
        osc.frequency.exponentialRampToValueAtTime(44, startTime + 0.14);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.24);

        osc.connect(env);
        this.route(env, 0, 0.1, 0);
        osc.start(startTime);
        osc.stop(startTime + 0.26);
        break;
      }

      case 'frame_drum': {
        // Warm medieval bodhran / hand drum thump
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(132, startTime);
        osc.frequency.exponentialRampToValueAtTime(72, startTime + 0.16);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(420, startTime);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.24);

        osc.connect(filter);
        filter.connect(env);
        this.route(env, randRange(-0.1, 0.1), 0.26, 0);
        osc.start(startTime);
        osc.stop(startTime + 0.26);
        break;
      }

      case 'brush_snare': {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers.pinkNoise;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1550, startTime);
        filter.Q.setValueAtTime(0.95, startTime);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.014);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.17);

        src.connect(filter);
        filter.connect(env);
        this.route(env, randRange(-0.14, 0.14), 0.26, 0);
        src.start(startTime, Math.random() * 1.4, 0.2);
        break;
      }

      case 'military_snare': {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers.whiteNoise;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1800, startTime);
        filter.Q.setValueAtTime(1.2, startTime);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.12);

        src.connect(filter);
        filter.connect(env);
        this.route(env, randRange(-0.16, 0.16), 0.28, 0);
        src.start(startTime, Math.random() * 1.2, 0.14);

        const body = this.ctx.createOscillator();
        body.type = 'triangle';
        body.frequency.setValueAtTime(192, startTime);
        body.frequency.exponentialRampToValueAtTime(122, startTime + 0.065);
        const bodyEnv = this.ctx.createGain();
        bodyEnv.gain.setValueAtTime(velocity * 0.55, startTime);
        bodyEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.075);
        body.connect(bodyEnv);
        this.route(bodyEnv, 0, 0.18, 0);
        body.start(startTime);
        body.stop(startTime + 0.09);
        break;
      }

      case 'timpani': {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(98, startTime);
        osc.frequency.exponentialRampToValueAtTime(55, startTime + 0.38);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.009);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.52);

        osc.connect(env);
        this.route(env, randRange(-0.18, 0.18), 0.48, 0);
        osc.start(startTime);
        osc.stop(startTime + 0.55);

        const mallet = this.ctx.createBufferSource();
        mallet.buffer = this.buffers.pinkNoise;
        const mf = this.ctx.createBiquadFilter();
        mf.type = 'lowpass';
        mf.frequency.setValueAtTime(420, startTime);
        const me = this.ctx.createGain();
        me.gain.setValueAtTime(velocity * 0.42, startTime);
        me.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.08);
        mallet.connect(mf);
        mf.connect(me);
        this.route(me, 0, 0.25, 0);
        mallet.start(startTime, Math.random() * 1.2, 0.095);
        break;
      }

      case 'shaker':
      case 'tambourine': {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers.pinkNoise;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(kind === 'tambourine' ? 4600 : 3800, startTime);
        filter.Q.setValueAtTime(1.4, startTime);

        const dur = kind === 'tambourine' ? 0.095 : 0.045;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

        src.connect(filter);
        filter.connect(env);
        this.route(env, randRange(-0.24, 0.24), kind === 'tambourine' ? 0.36 : 0.16, 0);
        src.start(startTime, Math.random() * 1.2, dur + 0.02);
        break;
      }
    }
  }
}
