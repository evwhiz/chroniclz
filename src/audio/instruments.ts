import {
  applyClickFreeEnvelope,
  attachNodeCleanup,
  clamp,
  createStereoPanner,
  getKarplusStrongBuffer,
  getSharedBuffers,
  isMobileDevice,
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

type VoicePriority = 'lead' | 'harmony' | 'accomp';

function expRamp(param: AudioParam, value: number, endTime: number): void {
  const safeVal = Math.max(0.0001, value);
  if (typeof param.exponentialRampToValueAtTime === 'function') {
    param.exponentialRampToValueAtTime(safeVal, endTime);
  } else {
    param.linearRampToValueAtTime(safeVal, endTime);
  }
}

function setDetune(osc: OscillatorNode, cents: number, startTime: number): void {
  if (osc.detune && typeof osc.detune.setValueAtTime === 'function') {
    osc.detune.setValueAtTime(cents, startTime);
  }
}

export class InstrumentRack {
  private readonly ctx: AudioContext;
  private readonly targets: InstrumentBusTargets;
  private readonly buffers: SharedAudioBuffers;
  private readonly mobile: boolean;
  private readonly maxVoices: number;
  private activeVoices = 0;

  constructor(ctx: AudioContext, targets: InstrumentBusTargets) {
    this.ctx = ctx;
    this.targets = targets;
    this.buffers = getSharedBuffers(ctx);
    this.mobile = isMobileDevice();
    this.maxVoices = this.mobile ? 16 : 28;
  }

  public getActiveVoiceCount(): number {
    return this.activeVoices;
  }

  private canPlay(priority: VoicePriority): boolean {
    if (priority === 'lead') {
      // Reserve slight headroom for singing melody lines
      return this.activeVoices < this.maxVoices + 3;
    }
    if (priority === 'harmony') {
      return this.activeVoices < this.maxVoices;
    }
    // Drop lowest-priority accompaniment early to prevent mobile underruns/pops
    return this.activeVoices < Math.max(6, this.maxVoices - 3);
  }

  private trackVoice(
    source: AudioScheduledSourceNode,
    nodesToCleanup: readonly (AudioNode | null | undefined)[],
    durationSec: number
  ): void {
    this.activeVoices += 1;
    let released = false;
    const onDone = () => {
      if (released) return;
      released = true;
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
    attachNodeCleanup(source, nodesToCleanup, onDone);
    // Safety fallback in case a browser/mock skips firing `onended`
    if (typeof setTimeout === 'function') {
      const ms = Math.min(8000, Math.max(120, Math.ceil((durationSec + 0.35) * 1000)));
      const t = setTimeout(onDone, ms);
      if (typeof (t as { unref?: () => void }).unref === 'function') {
        (t as { unref: () => void }).unref();
      }
    }
  }

  private route(
    node: AudioNode,
    pan = 0,
    reverbAmount = 0.35,
    delayAmount = 0
  ): AudioNode[] {
    const created: AudioNode[] = [];
    const panner = createStereoPanner(this.ctx, pan);
    created.push(panner);
    node.connect(panner);
    panner.connect(this.targets.dryInput);

    if (reverbAmount > 0.001) {
      const revGain = this.ctx.createGain();
      revGain.gain.value = reverbAmount;
      created.push(revGain);
      panner.connect(revGain);
      revGain.connect(this.targets.reverbSend);
    }

    if (delayAmount > 0.001 && this.targets.delaySend) {
      const delGain = this.ctx.createGain();
      delGain.gain.value = delayAmount;
      created.push(delGain);
      panner.connect(delGain);
      delGain.connect(this.targets.delaySend);
    }

    return created;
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
    maxCutoffHz: number,
    priority: VoicePriority = 'accomp'
  ): void {
    if (!this.canPlay(priority)) return;

    const buffer = getKarplusStrongBuffer(this.ctx, midi, timbre);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    // Gentle wooden soundboard resonance
    const bodyEq = this.ctx.createBiquadFilter();
    bodyEq.type = 'peaking';
    bodyEq.frequency.setValueAtTime(bodyFreqHz, startTime);
    bodyEq.Q.setValueAtTime(1.1, startTime);
    bodyEq.gain.setValueAtTime(2.6, startTime);

    // Silk low-pass cap for warmth and fatigue-free mobile speakers
    const silk = this.ctx.createBiquadFilter();
    silk.type = 'lowpass';
    silk.frequency.setValueAtTime(maxCutoffHz, startTime);
    silk.Q.setValueAtTime(0.6, startTime);

    const playDur = Math.min(buffer.duration, Math.max(0.14, duration));
    const atk = Math.min(0.006, playDur * 0.1);
    const hold = Math.max(0, playDur * 0.56);
    const rel = Math.max(0.04, playDur - atk - hold);
    const env = this.ctx.createGain();
    applyClickFreeEnvelope(env.gain, startTime, atk, velocity, hold, rel);

    src.connect(bodyEq);
    bodyEq.connect(silk);
    silk.connect(env);
    const routed = this.route(env, pan, reverbSend, delaySend);

    const stopAt = startTime + atk + hold + rel + 0.03;
    this.trackVoice(src, [src, bodyEq, silk, env, ...routed], stopAt - startTime);
    src.start(startTime);
    src.stop(stopAt);
  }

  public playPluckedHarp(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0,
    priority: VoicePriority = 'accomp'
  ): void {
    // Stereo spread follows harp pitch register (low left -> high right)
    const registerPan = clamp(pan + ((midi - 66) / 28) * 0.28, -0.75, 0.75);
    this.playKarplusPluck(
      'harp',
      startTime,
      midi,
      Math.max(1.1, duration),
      velocity,
      registerPan,
      0.56,
      0.22,
      310,
      4600,
      priority
    );
  }

  public playMedievalLute(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0,
    priority: VoicePriority = 'accomp'
  ): void {
    this.playKarplusPluck(
      'lute',
      startTime,
      midi,
      Math.max(0.45, duration),
      velocity,
      pan,
      0.38,
      0.14,
      255,
      3400,
      priority
    );
  }

  public playBaroqueHarpsichord(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0,
    priority: VoicePriority = 'accomp'
  ): void {
    this.playKarplusPluck(
      'harpsichord',
      startTime,
      midi,
      Math.max(0.35, duration),
      velocity,
      pan,
      0.34,
      0.1,
      540,
      4400,
      priority
    );
    // Subtle 4' octave coupler sparkle on desktop when headroom allows
    if (!this.mobile && midi < 78 && this.canPlay('accomp')) {
      this.playKarplusPluck(
        'harpsichord',
        startTime + 0.005,
        midi + 12,
        Math.max(0.24, duration * 0.62),
        velocity * 0.24,
        clamp(pan + 0.14, -0.8, 0.8),
        0.38,
        0.08,
        820,
        4600,
        'accomp'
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
    if (!this.canPlay('harmony')) return;

    this.playKarplusPluck(
      'pizzicato',
      startTime,
      midi,
      Math.max(0.42, duration),
      velocity * 0.82,
      pan,
      0.16,
      0,
      145,
      1450,
      'harmony'
    );

    const freq = midiToFreq(midi);
    const dur = Math.max(0.2, duration);
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, startTime);

    const subEnv = this.ctx.createGain();
    const atk = Math.min(0.012, dur * 0.2);
    const endTime = applyClickFreeEnvelope(
      subEnv.gain,
      startTime,
      atk,
      velocity * 0.68,
      0,
      Math.max(0.16, dur - atk)
    );

    sub.connect(subEnv);
    const routed = this.route(subEnv, pan, 0.1, 0);
    const stopAt = endTime + 0.03;
    this.trackVoice(sub, [sub, subEnv, ...routed], stopAt - startTime);
    sub.start(startTime);
    sub.stop(stopAt);
  }

  // --- Expressive Lyrical Concert Flute / Medieval Recorder ---

  public playLyricalFlute(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0,
    prevMidi?: number
  ): void {
    if (!this.canPlay('lead')) return;

    const freq = midiToFreq(midi);
    const dur = Math.max(0.14, duration);
    const useLegato =
      prevMidi !== undefined && Math.abs(prevMidi - midi) > 0 && Math.abs(prevMidi - midi) <= 7;

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sine';
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    const osc3 = this.ctx.createOscillator();
    osc3.type = 'sine';

    if (useLegato) {
      const startFreq = midiToFreq(prevMidi);
      const glideSec = Math.min(0.055, dur * 0.22);
      osc1.frequency.setValueAtTime(startFreq, startTime);
      expRamp(osc1.frequency, freq, startTime + glideSec);
      osc2.frequency.setValueAtTime(startFreq * 2, startTime);
      expRamp(osc2.frequency, freq * 2, startTime + glideSec);
      osc3.frequency.setValueAtTime(startFreq * 3, startTime);
      expRamp(osc3.frequency, freq * 3, startTime + glideSec);
    } else {
      osc1.frequency.setValueAtTime(freq * 0.993, startTime);
      expRamp(osc1.frequency, freq, startTime + 0.042);
      osc2.frequency.setValueAtTime(freq * 2 * 0.993, startTime);
      expRamp(osc2.frequency, freq * 2, startTime + 0.042);
      osc3.frequency.setValueAtTime(freq * 3, startTime);
    }

    const cleanupNodes: AudioNode[] = [osc1, osc2, osc3];
    let vib: OscillatorNode | null = null;
    if (dur > 0.28) {
      vib = this.ctx.createOscillator();
      vib.type = 'sine';
      vib.frequency.setValueAtTime(4.9, startTime);

      const vibDepth1 = this.ctx.createGain();
      vibDepth1.gain.setValueAtTime(0.0001, startTime);
      vibDepth1.gain.linearRampToValueAtTime(freq * 0.0082, startTime + Math.min(0.28, dur * 0.55));
      vib.connect(vibDepth1);
      vibDepth1.connect(osc1.frequency);

      const vibDepth2 = this.ctx.createGain();
      vibDepth2.gain.setValueAtTime(0.0001, startTime);
      vibDepth2.gain.linearRampToValueAtTime(freq * 2 * 0.0082, startTime + Math.min(0.28, dur * 0.55));
      vib.connect(vibDepth2);
      vibDepth2.connect(osc2.frequency);

      cleanupNodes.push(vib, vibDepth1, vibDepth2);
      vib.start(startTime);
      vib.stop(startTime + dur + 0.05);
    }

    const g1 = this.ctx.createGain();
    g1.gain.value = 0.78;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.2;
    const g3 = this.ctx.createGain();
    g3.gain.value = 0.05;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3600, freq * 3.6), startTime);
    filter.Q.setValueAtTime(0.7, startTime);

    const env = this.ctx.createGain();
    const atk = Math.max(0.008, Math.min(useLegato ? 0.045 : 0.068, dur * 0.28));
    const peakPoint = startTime + Math.max(atk + 0.01, dur * 0.42);
    const relStart = startTime + Math.max(atk + 0.02, dur * 0.76);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, velocity * 0.88), startTime + atk);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, velocity), peakPoint);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, velocity * 0.76), relStart);
    expRamp(env.gain, 0.0001, startTime + dur);

    osc1.connect(g1);
    osc2.connect(g2);
    osc3.connect(g3);
    g1.connect(filter);
    g2.connect(filter);
    g3.connect(filter);
    filter.connect(env);
    const routed = this.route(env, pan, 0.52, 0.22);
    cleanupNodes.push(g1, g2, g3, filter, env, ...routed);

    // Subtle 30–90ms airy breath chiff transient
    if (!this.mobile || !useLegato) {
      const breath = this.ctx.createBufferSource();
      breath.buffer = this.buffers.pinkNoise;
      const breathFilter = this.ctx.createBiquadFilter();
      breathFilter.type = 'bandpass';
      breathFilter.frequency.setValueAtTime(clamp(freq * 2.15, 650, 3900), startTime);
      breathFilter.Q.setValueAtTime(2.5, startTime);
      const breathEnv = this.ctx.createGain();
      const breathGain = velocity * (useLegato ? 0.06 : 0.14);
      const breathDur = Math.min(0.095, dur * 0.35);
      applyClickFreeEnvelope(breathEnv.gain, startTime, 0.012, breathGain, 0, Math.max(0.02, breathDur - 0.012));
      breath.connect(breathFilter);
      breathFilter.connect(breathEnv);
      const bRouted = this.route(breathEnv, pan, 0.42, 0.1);
      cleanupNodes.push(breath, breathFilter, breathEnv, ...bRouted);
      breath.start(startTime, Math.random() * 1.0, breathDur + 0.02);
    }

    const stopAt = startTime + dur + 0.04;
    this.trackVoice(osc1, cleanupNodes, stopAt - startTime);
    osc1.start(startTime);
    osc2.start(startTime);
    osc3.start(startTime);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    osc3.stop(stopAt);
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
    if (!this.canPlay('lead')) return;

    const freq = midiToFreq(midi);
    const dur = Math.max(0.18, duration);
    const useLegato =
      prevMidi !== undefined && Math.abs(prevMidi - midi) > 0 && Math.abs(prevMidi - midi) <= 7;

    const bowSaw = this.ctx.createOscillator();
    bowSaw.type = 'sawtooth';
    const warmTri = this.ctx.createOscillator();
    warmTri.type = 'triangle';
    setDetune(warmTri, -5, startTime);

    if (useLegato) {
      const startFreq = midiToFreq(prevMidi);
      const glide = Math.min(0.085, dur * 0.25);
      bowSaw.frequency.setValueAtTime(startFreq, startTime);
      expRamp(bowSaw.frequency, freq, startTime + glide);
      warmTri.frequency.setValueAtTime(startFreq, startTime);
      expRamp(warmTri.frequency, freq, startTime + glide);
    } else {
      bowSaw.frequency.setValueAtTime(freq * 0.994, startTime);
      expRamp(bowSaw.frequency, freq, startTime + 0.07);
      warmTri.frequency.setValueAtTime(freq * 0.994, startTime);
      expRamp(warmTri.frequency, freq, startTime + 0.07);
    }

    const cleanupNodes: AudioNode[] = [bowSaw, warmTri];
    if (dur > 0.34) {
      const vib = this.ctx.createOscillator();
      vib.type = 'sine';
      vib.frequency.setValueAtTime(4.7, startTime);
      const vibGain = this.ctx.createGain();
      vibGain.gain.setValueAtTime(0.0001, startTime);
      vibGain.gain.linearRampToValueAtTime(freq * 0.009, startTime + Math.min(0.32, dur * 0.5));
      vib.connect(vibGain);
      vibGain.connect(bowSaw.frequency);
      vibGain.connect(warmTri.frequency);
      cleanupNodes.push(vib, vibGain);
      vib.start(startTime);
      vib.stop(startTime + dur + 0.05);
    }

    const sawMix = this.ctx.createGain();
    sawMix.gain.value = 0.54;
    const triMix = this.ctx.createGain();
    triMix.gain.value = 0.52;

    const bodyEq = this.ctx.createBiquadFilter();
    bodyEq.type = 'peaking';
    bodyEq.frequency.setValueAtTime(240, startTime);
    bodyEq.Q.setValueAtTime(1.2, startTime);
    bodyEq.gain.setValueAtTime(3.0, startTime);

    const bowFilter = this.ctx.createBiquadFilter();
    bowFilter.type = 'lowpass';
    bowFilter.Q.setValueAtTime(1.05, startTime);
    const startCut = clamp(freq * 2.1, 280, 1250);
    const peakCut = clamp(freq * 4.4, 560, 2500);
    bowFilter.frequency.setValueAtTime(startCut, startTime);
    bowFilter.frequency.linearRampToValueAtTime(peakCut, startTime + Math.min(0.3, dur * 0.45));
    bowFilter.frequency.linearRampToValueAtTime(startCut * 0.95, startTime + dur);

    const env = this.ctx.createGain();
    const atk = Math.max(0.012, Math.min(useLegato ? 0.07 : 0.13, dur * 0.28));
    const hold = Math.max(0, dur * 0.46);
    const rel = Math.max(0.05, dur - atk - hold);
    const endTime = applyClickFreeEnvelope(env.gain, startTime, atk, velocity, hold, rel);

    bowSaw.connect(sawMix);
    warmTri.connect(triMix);
    sawMix.connect(bodyEq);
    triMix.connect(bodyEq);
    bodyEq.connect(bowFilter);
    bowFilter.connect(env);
    const routed = this.route(env, pan, 0.58, 0.16);
    cleanupNodes.push(sawMix, triMix, bodyEq, bowFilter, env, ...routed);

    const stopAt = endTime + 0.04;
    this.trackVoice(bowSaw, cleanupNodes, stopAt - startTime);
    bowSaw.start(startTime);
    warmTri.start(startTime);
    bowSaw.stop(stopAt);
    warmTri.stop(stopAt);
  }

  // --- Lush Chamber Strings Pad / Counter-Melody ---

  public playChamberStrings(
    startTime: number,
    midis: readonly number[],
    duration: number,
    velocity: number,
    dark = false
  ): void {
    const dur = Math.max(0.35, duration);
    const voices = this.mobile ? ([-6, 6] as const) : ([-8, 0, 7] as const);
    const pans = this.mobile ? ([-0.36, 0.36] as const) : ([-0.42, 0, 0.42] as const);
    const chordNotes = this.mobile ? midis.slice(0, 3) : midis;
    const perNoteGain = velocity / Math.max(1, Math.sqrt(chordNotes.length));

    chordNotes.forEach((midi, noteIdx) => {
      if (!this.canPlay('harmony')) return;
      const freq = midiToFreq(midi);
      const basePan = -0.2 + (noteIdx / Math.max(1, chordNotes.length - 1)) * 0.4;

      const mix = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(0.85, startTime);
      const startCut = dark ? 440 : 700;
      const peakCut = dark ? 1320 : 2050;
      filter.frequency.setValueAtTime(startCut, startTime);
      filter.frequency.linearRampToValueAtTime(peakCut, startTime + dur * 0.48);
      filter.frequency.linearRampToValueAtTime(startCut * 0.92, startTime + dur);

      const env = this.ctx.createGain();
      const atk = Math.max(0.04, Math.min(0.38, dur * 0.3));
      const hold = Math.max(0, dur * 0.38);
      const rel = Math.max(0.08, dur - atk - hold);
      const endTime = applyClickFreeEnvelope(
        env.gain,
        startTime,
        atk,
        perNoteGain * 0.85,
        hold,
        rel
      );

      const cleanupNodes: AudioNode[] = [mix, filter, env];
      const stopAt = endTime + 0.04;
      let leadOsc: OscillatorNode | null = null;

      voices.forEach((detune, voiceIdx) => {
        const osc = this.ctx.createOscillator();
        osc.type = voiceIdx === 1 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(freq, startTime);
        setDetune(osc, detune, startTime);
        const vg = this.ctx.createGain();
        vg.gain.value = (voiceIdx === 1 ? 0.38 : 0.28) * (this.mobile ? 1.15 : 1.0);
        osc.connect(vg);
        vg.connect(mix);
        cleanupNodes.push(osc, vg);
        osc.start(startTime);
        osc.stop(stopAt);
        if (!leadOsc) leadOsc = osc;
      });

      mix.connect(filter);
      filter.connect(env);
      const pan = clamp(basePan * 0.55 + (pans[0] ?? 0) * 0.25, -0.78, 0.78);
      const routed = this.route(env, pan, dark ? 0.64 : 0.52, 0.08);
      cleanupNodes.push(...routed);

      if (leadOsc) {
        this.trackVoice(leadOsc, cleanupNodes, stopAt - startTime);
      }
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
    const chordNotes = this.mobile ? midis.slice(0, 3) : midis;
    const perNoteGain = velocity / Math.max(1, Math.sqrt(chordNotes.length));

    chordNotes.forEach((midi, idx) => {
      if (!this.canPlay('harmony')) return;
      const noteStart = startTime + idx * 0.022;
      const freq = midiToFreq(midi);
      const pan = -0.32 + (idx / Math.max(1, chordNotes.length - 1)) * 0.64;

      const carrier = this.ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(freq, noteStart);

      const mod = this.ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * 7.0, noteStart);

      const modGain = this.ctx.createGain();
      const modIndex = Math.min(freq * 0.6, 220);
      modGain.gain.setValueAtTime(0.0001, noteStart);
      modGain.gain.linearRampToValueAtTime(Math.max(0.01, modIndex), noteStart + 0.006);
      expRamp(modGain.gain, 0.01, noteStart + Math.min(0.18, dur * 0.35));

      mod.connect(modGain);
      modGain.connect(carrier.frequency);

      const chorus = this.ctx.createOscillator();
      chorus.type = 'triangle';
      chorus.frequency.setValueAtTime(freq, noteStart);
      setDetune(chorus, 4.5, noteStart);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2450, noteStart);

      const env = this.ctx.createGain();
      const atk = 0.012;
      const decayMid = noteStart + Math.min(0.55, dur * 0.5);
      env.gain.setValueAtTime(0.0001, noteStart);
      env.gain.linearRampToValueAtTime(Math.max(0.0002, perNoteGain), noteStart + atk);
      expRamp(env.gain, perNoteGain * 0.44, decayMid);
      expRamp(env.gain, 0.0001, noteStart + dur);

      const chorusMix = this.ctx.createGain();
      chorusMix.gain.value = 0.24;

      carrier.connect(filter);
      chorus.connect(chorusMix);
      chorusMix.connect(filter);
      filter.connect(env);
      const routed = this.route(env, pan, 0.42, 0.14);

      const stopAt = noteStart + dur + 0.04;
      this.trackVoice(
        carrier,
        [carrier, mod, modGain, chorus, chorusMix, filter, env, ...routed],
        stopAt - noteStart
      );
      carrier.start(noteStart);
      mod.start(noteStart);
      chorus.start(noteStart);
      carrier.stop(stopAt);
      mod.stop(noteStart + Math.min(0.22, dur * 0.4) + 0.02);
      chorus.stop(stopAt);
    });
  }

  // --- Crystalline FM Celesta / Music-Box ---

  public playCelestaMusicBox(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0,
    priority: VoicePriority = 'lead'
  ): void {
    if (!this.canPlay(priority)) return;

    const freq = midiToFreq(midi);
    const dur = Math.max(0.32, duration);
    const drift = randRange(-3.5, 3.5);

    const carrier = this.ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, startTime);
    setDetune(carrier, drift, startTime);

    const mod = this.ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 3.0, startTime);

    const modGain = this.ctx.createGain();
    modGain.gain.setValueAtTime(0.0001, startTime);
    modGain.gain.linearRampToValueAtTime(Math.max(0.01, Math.min(freq * 0.52, 390)), startTime + 0.004);
    expRamp(modGain.gain, 0.01, startTime + Math.min(0.14, dur * 0.25));

    mod.connect(modGain);
    modGain.connect(carrier.frequency);

    const shimmer = this.ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(freq * 2.756, startTime);
    setDetune(shimmer, -drift, startTime);

    const bodyEnv = this.ctx.createGain();
    applyClickFreeEnvelope(bodyEnv.gain, startTime, 0.006, velocity, 0, Math.max(0.18, dur - 0.006));

    const shimEnv = this.ctx.createGain();
    applyClickFreeEnvelope(
      shimEnv.gain,
      startTime,
      0.005,
      velocity * 0.17,
      0,
      Math.max(0.08, dur * 0.36)
    );

    const silk = this.ctx.createBiquadFilter();
    silk.type = 'lowpass';
    silk.frequency.setValueAtTime(5200, startTime);

    carrier.connect(bodyEnv);
    shimmer.connect(shimEnv);
    bodyEnv.connect(silk);
    shimEnv.connect(silk);

    const stereoPan = clamp(pan + ((midi - 72) / 24) * 0.24, -0.75, 0.75);
    const routed = this.route(silk, stereoPan, 0.62, 0.3);

    const stopAt = startTime + dur + 0.04;
    this.trackVoice(
      carrier,
      [carrier, mod, modGain, shimmer, bodyEnv, shimEnv, silk, ...routed],
      stopAt - startTime
    );
    carrier.start(startTime);
    mod.start(startTime);
    shimmer.start(startTime);
    carrier.stop(stopAt);
    mod.stop(startTime + Math.min(0.18, dur * 0.3) + 0.02);
    shimmer.stop(startTime + Math.max(0.12, dur * 0.4) + 0.03);
  }

  // --- Velvety Multi-Rank Cathedral Pipe Organ ---

  public playCathedralOrgan(
    startTime: number,
    midis: readonly number[],
    duration: number,
    velocity: number
  ): void {
    const dur = Math.max(0.4, duration);
    const chordNotes = this.mobile ? midis.slice(0, 3) : midis;
    const perNoteGain = velocity / Math.max(1, Math.sqrt(chordNotes.length));

    chordNotes.forEach((midi, idx) => {
      if (!this.canPlay('harmony')) return;
      const freq = midiToFreq(midi);
      const pan = -0.35 + (idx / Math.max(1, chordNotes.length - 1)) * 0.7;

      const ranks: Array<{ mult: number; type: OscillatorType; gain: number; detune: number }> = this.mobile
        ? [
            { mult: 1.0, type: 'triangle', gain: 0.56, detune: -3 },
            { mult: 1.0, type: 'sawtooth', gain: 0.24, detune: 4 },
          ]
        : [
            { mult: 1.0, type: 'triangle', gain: 0.52, detune: -4 },
            { mult: 1.0, type: 'sawtooth', gain: 0.26, detune: 5 },
            { mult: 2.0, type: 'sine', gain: 0.18, detune: 2 },
          ];
      if (idx === 0) {
        ranks.push({ mult: 0.5, type: 'sine', gain: 0.32, detune: 0 });
      }

      const mix = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(0.75, startTime);
      filter.frequency.setValueAtTime(920, startTime);
      filter.frequency.linearRampToValueAtTime(1700, startTime + dur * 0.45);
      filter.frequency.linearRampToValueAtTime(1060, startTime + dur);

      const env = this.ctx.createGain();
      const atk = Math.max(0.025, Math.min(0.22, dur * 0.25));
      const hold = Math.max(0, dur * 0.48);
      const rel = Math.max(0.08, dur - atk - hold);
      const endTime = applyClickFreeEnvelope(env.gain, startTime, atk, perNoteGain, hold, rel);

      const cleanupNodes: AudioNode[] = [mix, filter, env];
      const stopAt = endTime + 0.04;
      let leadOsc: OscillatorNode | null = null;

      for (const r of ranks) {
        const osc = this.ctx.createOscillator();
        osc.type = r.type;
        osc.frequency.setValueAtTime(freq * r.mult, startTime);
        setDetune(osc, r.detune, startTime);

        const g = this.ctx.createGain();
        g.gain.value = r.gain;
        osc.connect(g);
        g.connect(mix);
        cleanupNodes.push(osc, g);

        osc.start(startTime);
        osc.stop(stopAt);
        if (!leadOsc) leadOsc = osc;
      }

      mix.connect(filter);
      filter.connect(env);
      const routed = this.route(env, pan, 0.66, 0.1);
      cleanupNodes.push(...routed);

      if (leadOsc) {
        this.trackVoice(leadOsc, cleanupNodes, stopAt - startTime);
      }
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
    if (!this.canPlay('lead')) return;

    const freq = midiToFreq(midi);
    const dur = Math.max(0.16, duration);
    const useLegato =
      prevMidi !== undefined && Math.abs(prevMidi - midi) > 0 && Math.abs(prevMidi - midi) <= 7;

    const voices: Array<{ mult: number; type: OscillatorType; detune: number; weight: number }> = [
      { mult: 1.0, type: 'sawtooth', detune: -6, weight: 0.4 },
      { mult: 1.0, type: 'sawtooth', detune: 5, weight: 0.4 },
      { mult: 1.0, type: 'triangle', detune: 0, weight: 0.34 },
      { mult: 2.0, type: 'sine', detune: 2, weight: 0.14 },
    ];

    const mix = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.25, startTime);
    const velScale = clamp(0.75 + velocity * 1.4, 0.8, 1.35);
    const startCut = clamp(freq * 1.15, 220, 900);
    const bloomCut = clamp(freq * 3.5 * velScale, 640, 2650);
    const sustainCut = clamp(freq * 2.1, 380, 1500);
    filter.frequency.setValueAtTime(startCut, startTime);
    expRamp(filter.frequency, bloomCut, startTime + Math.min(0.12, dur * 0.35));
    expRamp(filter.frequency, sustainCut, startTime + dur);

    const env = this.ctx.createGain();
    const atk = Math.max(0.012, Math.min(useLegato ? 0.045 : 0.062, dur * 0.3));
    const hold = Math.max(0, dur * 0.44);
    const rel = Math.max(0.04, dur - atk - hold);
    const endTime = applyClickFreeEnvelope(env.gain, startTime, atk, velocity, hold, rel);

    const cleanupNodes: AudioNode[] = [mix, filter, env];
    const stopAt = endTime + 0.04;
    let leadOsc: OscillatorNode | null = null;

    for (const v of voices) {
      const osc = this.ctx.createOscillator();
      osc.type = v.type;
      setDetune(osc, v.detune, startTime);
      if (useLegato) {
        osc.frequency.setValueAtTime(midiToFreq(prevMidi) * v.mult, startTime);
        expRamp(osc.frequency, freq * v.mult, startTime + Math.min(0.05, dur * 0.2));
      } else {
        osc.frequency.setValueAtTime(freq * v.mult, startTime);
      }

      const g = this.ctx.createGain();
      g.gain.value = v.weight;
      osc.connect(g);
      g.connect(mix);
      cleanupNodes.push(osc, g);

      osc.start(startTime);
      osc.stop(stopAt);
      if (!leadOsc) leadOsc = osc;
    }

    mix.connect(filter);
    filter.connect(env);
    const routed = this.route(env, pan, 0.54, 0.14);
    cleanupNodes.push(...routed);

    if (leadOsc) {
      this.trackVoice(leadOsc, cleanupNodes, stopAt - startTime);
    }
  }

  public playOrchestralOboe(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan = 0.08,
    prevMidi?: number
  ): void {
    if (!this.canPlay('lead')) return;

    const freq = midiToFreq(midi);
    const dur = Math.max(0.14, duration);
    const useLegato =
      prevMidi !== undefined && Math.abs(prevMidi - midi) > 0 && Math.abs(prevMidi - midi) <= 7;

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    setDetune(osc2, 3, startTime);

    if (useLegato) {
      const pFreq = midiToFreq(prevMidi);
      osc1.frequency.setValueAtTime(pFreq, startTime);
      osc2.frequency.setValueAtTime(pFreq, startTime);
      expRamp(osc1.frequency, freq, startTime + Math.min(0.04, dur * 0.2));
      expRamp(osc2.frequency, freq, startTime + Math.min(0.04, dur * 0.2));
    } else {
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.frequency.setValueAtTime(freq, startTime);
    }

    // Double-reed nasal formant peak (~1100-1400 Hz)
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(clamp(freq * 1.9, 900, 1750), startTime);
    bp.Q.setValueAtTime(2.0, startTime);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(clamp(freq * 4.2, 1600, 3800), startTime);
    lp.Q.setValueAtTime(0.8, startTime);

    const g1 = this.ctx.createGain();
    g1.gain.value = 0.55;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.35;
    const mix = this.ctx.createGain();

    const env = this.ctx.createGain();
    const atk = Math.min(useLegato ? 0.032 : 0.048, dur * 0.28);
    const hold = Math.max(0, dur * 0.52);
    const rel = Math.max(0.04, dur - atk - hold);
    const endTime = applyClickFreeEnvelope(env.gain, startTime, atk, velocity, hold, rel);
    const stopAt = endTime + 0.04;

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(bp);
    g2.connect(lp);
    bp.connect(mix);
    lp.connect(mix);
    mix.connect(env);

    const cleanup: AudioNode[] = [osc1, osc2, g1, g2, bp, lp, mix, env];
    cleanup.push(...this.route(env, pan, 0.52, 0.16));

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    this.trackVoice(osc1, cleanup, stopAt - startTime);
  }

  public playOrchestralChoir(
    startTime: number,
    voicing: readonly number[],
    duration: number,
    velocity: number
  ): void {
    if (!this.canPlay('harmony')) return;
    const notes = this.mobile ? voicing.slice(0, 2) : voicing.slice(0, 4);
    const dur = Math.max(0.4, duration);

    const mix = this.ctx.createGain();
    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(680, startTime); // "Ah/Oh" vowel formant 1
    f1.Q.setValueAtTime(1.4, startTime);

    const f2 = this.ctx.createBiquadFilter();
    f2.type = 'lowpass';
    f2.frequency.setValueAtTime(1450, startTime);
    f2.Q.setValueAtTime(0.7, startTime);

    const env = this.ctx.createGain();
    const atk = Math.min(0.42, dur * 0.34);
    const hold = Math.max(0.05, dur * 0.36);
    const rel = Math.max(0.18, dur - atk - hold);
    const perNote = velocity / Math.max(1, notes.length * 0.72);
    const endTime = applyClickFreeEnvelope(env.gain, startTime, atk, perNote, hold, rel);
    const stopAt = endTime + 0.08;

    const cleanup: AudioNode[] = [mix, f1, f2, env];
    let leadOsc: OscillatorNode | null = null;

    notes.forEach((midi, idx) => {
      const freq = midiToFreq(midi);
      const oA = this.ctx.createOscillator();
      oA.type = 'sawtooth';
      oA.frequency.setValueAtTime(freq, startTime);
      setDetune(oA, idx % 2 === 0 ? -7 : 7, startTime);
      oA.connect(mix);
      oA.start(startTime);
      oA.stop(stopAt);
      cleanup.push(oA);
      if (!leadOsc) leadOsc = oA;
    });

    mix.connect(f1);
    mix.connect(f2);
    const f1g = this.ctx.createGain();
    f1g.gain.value = 0.6;
    const f2g = this.ctx.createGain();
    f2g.gain.value = 0.4;
    f1.connect(f1g);
    f2.connect(f2g);
    f1g.connect(env);
    f2g.connect(env);
    cleanup.push(f1g, f2g);
    cleanup.push(...this.route(env, 0, 0.72, 0.14));

    if (leadOsc) {
      this.trackVoice(leadOsc, cleanup, stopAt - startTime);
    }
  }

  // --- Warm Musical Percussion (click-free envelopes + node cleanup) ---

  public playPercussion(
    startTime: number,
    kind: PercussionKind,
    velocity: number
  ): void {
    if (!this.canPlay('accomp')) return;

    switch (kind) {
      case 'lofi_kick': {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, startTime);
        expRamp(osc.frequency, 52, startTime + 0.14);

        const env = this.ctx.createGain();
        const endTime = applyClickFreeEnvelope(env.gain, startTime, 0.006, velocity, 0, 0.22);

        osc.connect(env);
        const routed = this.route(env, 0, 0.08, 0);
        const stopAt = endTime + 0.03;
        this.trackVoice(osc, [osc, env, ...routed], stopAt - startTime);
        osc.start(startTime);
        osc.stop(stopAt);
        break;
      }

      case 'frame_drum': {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(138, startTime);
        expRamp(osc.frequency, 74, startTime + 0.16);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(440, startTime);

        const env = this.ctx.createGain();
        const endTime = applyClickFreeEnvelope(env.gain, startTime, 0.008, velocity, 0, 0.23);

        osc.connect(filter);
        filter.connect(env);
        const routed = this.route(env, randRange(-0.1, 0.1), 0.24, 0);
        const stopAt = endTime + 0.03;
        this.trackVoice(osc, [osc, filter, env, ...routed], stopAt - startTime);
        osc.start(startTime);
        osc.stop(stopAt);
        break;
      }

      case 'brush_snare': {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers.pinkNoise;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1600, startTime);
        filter.Q.setValueAtTime(0.95, startTime);

        const env = this.ctx.createGain();
        const endTime = applyClickFreeEnvelope(env.gain, startTime, 0.012, velocity, 0, 0.155);

        src.connect(filter);
        filter.connect(env);
        const routed = this.route(env, randRange(-0.14, 0.14), 0.24, 0);
        const dur = endTime - startTime + 0.03;
        this.trackVoice(src, [src, filter, env, ...routed], dur);
        src.start(startTime, Math.random() * 1.1, dur);
        break;
      }

      case 'military_snare': {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers.whiteNoise;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1850, startTime);
        filter.Q.setValueAtTime(1.25, startTime);

        const env = this.ctx.createGain();
        const endTime = applyClickFreeEnvelope(env.gain, startTime, 0.005, velocity, 0, 0.115);

        src.connect(filter);
        filter.connect(env);
        const routed = this.route(env, randRange(-0.16, 0.16), 0.26, 0);
        const dur = endTime - startTime + 0.03;

        const body = this.ctx.createOscillator();
        body.type = 'triangle';
        body.frequency.setValueAtTime(196, startTime);
        expRamp(body.frequency, 122, startTime + 0.065);
        const bodyEnv = this.ctx.createGain();
        applyClickFreeEnvelope(bodyEnv.gain, startTime, 0.005, velocity * 0.52, 0, 0.07);
        body.connect(bodyEnv);
        const bodyRouted = this.route(bodyEnv, 0, 0.16, 0);

        this.trackVoice(
          src,
          [src, filter, env, ...routed, body, bodyEnv, ...bodyRouted],
          dur
        );
        src.start(startTime, Math.random() * 1.0, dur);
        body.start(startTime);
        body.stop(startTime + 0.095);
        break;
      }

      case 'timpani': {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(104, startTime);
        expRamp(osc.frequency, 58, startTime + 0.36);

        const env = this.ctx.createGain();
        const endTime = applyClickFreeEnvelope(env.gain, startTime, 0.009, velocity, 0, 0.5);

        osc.connect(env);
        const routed = this.route(env, randRange(-0.18, 0.18), 0.44, 0);

        const mallet = this.ctx.createBufferSource();
        mallet.buffer = this.buffers.pinkNoise;
        const mf = this.ctx.createBiquadFilter();
        mf.type = 'lowpass';
        mf.frequency.setValueAtTime(440, startTime);
        const me = this.ctx.createGain();
        applyClickFreeEnvelope(me.gain, startTime, 0.005, velocity * 0.38, 0, 0.075);
        mallet.connect(mf);
        mf.connect(me);
        const mRouted = this.route(me, 0, 0.22, 0);

        const stopAt = endTime + 0.04;
        this.trackVoice(
          osc,
          [osc, env, ...routed, mallet, mf, me, ...mRouted],
          stopAt - startTime
        );
        osc.start(startTime);
        osc.stop(stopAt);
        mallet.start(startTime, Math.random() * 1.0, 0.095);
        break;
      }

      case 'shaker':
      case 'tambourine': {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers.pinkNoise;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(kind === 'tambourine' ? 4700 : 3900, startTime);
        filter.Q.setValueAtTime(1.4, startTime);

        const tail = kind === 'tambourine' ? 0.09 : 0.042;
        const env = this.ctx.createGain();
        const endTime = applyClickFreeEnvelope(env.gain, startTime, 0.005, velocity, 0, tail);

        src.connect(filter);
        filter.connect(env);
        const routed = this.route(
          env,
          randRange(-0.24, 0.24),
          kind === 'tambourine' ? 0.32 : 0.14,
          0
        );
        const dur = endTime - startTime + 0.02;
        this.trackVoice(src, [src, filter, env, ...routed], dur);
        src.start(startTime, Math.random() * 1.0, dur);
        break;
      }
    }
  }
}
