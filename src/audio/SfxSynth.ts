import type { SfxName } from './types';
import {
  applyClickFreeEnvelope,
  attachNodeCleanup,
  createStereoPanner,
  getKarplusStrongBuffer,
  getSharedBuffers,
  isMobileDevice,
  midiToFreq,
  randRange,
  safeDisconnect,
  type PluckedTimbre,
  type SharedAudioBuffers,
} from './synthUtils';

const MIN_RETRIGGER_MS: Partial<Record<SfxName, number>> = {
  hover: 42,
  click: 25,
  path_plot: 32,
  horse_step: 60,
  pickup_resource: 40,
};

interface ToneOptions {
  type: OscillatorType;
  freqStart: number;
  freqEnd?: number;
  startTime: number;
  duration: number;
  attack?: number;
  peakGain: number;
  filterFreq?: number;
  filterQ?: number;
  filterType?: BiquadFilterType;
  detuneCents?: number;
  pan?: number;
  reverbSend?: number;
}

interface NoiseOptions {
  buffer: 'white' | 'pink';
  startTime: number;
  duration: number;
  attack?: number;
  peakGain: number;
  filterType: BiquadFilterType;
  freqStart: number;
  freqEnd?: number;
  q?: number;
  pan?: number;
  reverbSend?: number;
}

export class SfxSynth {
  private readonly ctx: AudioContext;
  private readonly dryBus: GainNode;
  private readonly wetSend: GainNode;
  private readonly reverb: ConvolverNode;
  private readonly buffers: SharedAudioBuffers;
  private readonly lastPlayedAt = new Map<SfxName, number>();
  private disposed = false;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.buffers = getSharedBuffers(ctx);

    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 1.0;
    this.dryBus.connect(destination);

    this.wetSend = ctx.createGain();
    this.wetSend.gain.value = 0.34;

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.buffers.warmReverbImpulse;
    this.wetSend.connect(this.reverb);
    this.reverb.connect(destination);
  }

  public play(name: SfxName): void {
    if (this.disposed) return;

    const minGap = MIN_RETRIGGER_MS[name] ?? 20;
    const nowMs = this.ctx.currentTime * 1000;
    const prevMs = this.lastPlayedAt.get(name) ?? -Infinity;
    if (nowMs - prevMs < minGap) {
      return;
    }
    this.lastPlayedAt.set(name, nowMs);

    const t = this.ctx.currentTime + 0.005;

    switch (name) {
      case 'click':
        this.playClick(t);
        break;
      case 'hover':
        this.playHover(t);
        break;
      case 'path_plot':
        this.playPathPlot(t);
        break;
      case 'horse_step':
        this.playHorseStep(t);
        break;
      case 'boat_sail':
        this.playBoatSail(t);
        break;
      case 'pickup_resource':
        this.playPickupResource(t);
        break;
      case 'pickup_treasure':
        this.playPickupTreasure(t);
        break;
      case 'build_structure':
        this.playBuildStructure(t);
        break;
      case 'recruit_unit':
        this.playRecruitUnit(t);
        break;
      case 'new_day':
        this.playNewDay(t);
        break;
      case 'new_week':
        this.playNewWeek(t);
        break;
      case 'level_up':
        this.playLevelUp(t);
        break;
      case 'spell_cast':
        this.playSpellCast(t);
        break;
      case 'spell_buff':
        this.playSpellBuff(t);
        break;
      case 'spell_damage':
        this.playSpellDamage(t);
        break;
      case 'sword_hit':
        this.playSwordHit(t);
        break;
      case 'arrow_shoot':
        this.playArrowShoot(t);
        break;
      case 'undead_hit':
        this.playUndeadHit(t);
        break;
      case 'dragon_breath':
        this.playDragonBreath(t);
        break;
      case 'unit_die':
        this.playUnitDie(t);
        break;
      case 'morale_good':
        this.playMoraleGood(t);
        break;
      case 'morale_bad':
        this.playMoraleBad(t);
        break;
      case 'luck_good':
        this.playLuckGood(t);
        break;
      case 'siege_catapult':
        this.playSiegeCatapult(t);
        break;
      case 'combat_start':
        this.playCombatStart(t);
        break;
      case 'combat_win':
        this.playCombatWin(t);
        break;
      case 'combat_lose':
        this.playCombatLose(t);
        break;
      case 'portal':
        this.playPortal(t);
        break;
      case 'dig_grail':
        this.playDigGrail(t);
        break;
      case 'error':
        this.playError(t);
        break;
    }
  }

  public dispose(): void {
    this.disposed = true;
    safeDisconnect(this.dryBus);
    safeDisconnect(this.wetSend);
    safeDisconnect(this.reverb);
    this.lastPlayedAt.clear();
  }

  private routeNode(node: AudioNode, pan = 0, reverbSend = 0): AudioNode[] {
    const created: AudioNode[] = [];
    const panner = createStereoPanner(this.ctx, pan);
    created.push(panner);
    node.connect(panner);
    panner.connect(this.dryBus);

    const revTrim = isMobileDevice() ? 0.72 : 1.0;
    if (reverbSend * revTrim > 0.001) {
      const sendGain = this.ctx.createGain();
      sendGain.gain.value = reverbSend * revTrim;
      created.push(sendGain);
      panner.connect(sendGain);
      sendGain.connect(this.wetSend);
    }
    return created;
  }

  private playTone(opts: ToneOptions): void {
    const osc = this.ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(20, opts.freqStart), opts.startTime);
    if (opts.freqEnd !== undefined) {
      if (typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, opts.freqEnd),
          opts.startTime + opts.duration
        );
      } else {
        osc.frequency.linearRampToValueAtTime(
          Math.max(20, opts.freqEnd),
          opts.startTime + opts.duration
        );
      }
    }
    if (opts.detuneCents && osc.detune && typeof osc.detune.setValueAtTime === 'function') {
      osc.detune.setValueAtTime(opts.detuneCents, opts.startTime);
    }

    const env = this.ctx.createGain();
    const attack = Math.max(0.004, Math.min(opts.attack ?? 0.006, opts.duration * 0.4));
    const endTime = applyClickFreeEnvelope(
      env.gain,
      opts.startTime,
      attack,
      opts.peakGain,
      0,
      Math.max(0.012, opts.duration - attack)
    );

    const cleanup: AudioNode[] = [osc, env];
    if (opts.filterFreq !== undefined) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = opts.filterType ?? 'lowpass';
      filter.frequency.setValueAtTime(opts.filterFreq, opts.startTime);
      filter.Q.setValueAtTime(opts.filterQ ?? 1.0, opts.startTime);
      osc.connect(filter);
      filter.connect(env);
      cleanup.push(filter);
    } else {
      osc.connect(env);
    }

    cleanup.push(...this.routeNode(env, opts.pan ?? 0, opts.reverbSend ?? 0));
    attachNodeCleanup(osc, cleanup);
    osc.start(opts.startTime);
    osc.stop(endTime + 0.02);
  }

  private playNoise(opts: NoiseOptions): void {
    const src = this.ctx.createBufferSource();
    src.buffer =
      opts.buffer === 'pink' ? this.buffers.pinkNoise : this.buffers.whiteNoise;
    const maxOffset = Math.max(0, src.buffer.duration - opts.duration - 0.05);
    const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;

    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(Math.max(20, opts.freqStart), opts.startTime);
    if (opts.freqEnd !== undefined) {
      if (typeof filter.frequency.exponentialRampToValueAtTime === 'function') {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(20, opts.freqEnd),
          opts.startTime + opts.duration
        );
      } else {
        filter.frequency.linearRampToValueAtTime(
          Math.max(20, opts.freqEnd),
          opts.startTime + opts.duration
        );
      }
    }
    filter.Q.setValueAtTime(opts.q ?? 1.2, opts.startTime);

    const env = this.ctx.createGain();
    const attack = Math.max(0.004, Math.min(opts.attack ?? 0.005, opts.duration * 0.4));
    const endTime = applyClickFreeEnvelope(
      env.gain,
      opts.startTime,
      attack,
      opts.peakGain,
      0,
      Math.max(0.012, opts.duration - attack)
    );

    src.connect(filter);
    filter.connect(env);
    const routed = this.routeNode(env, opts.pan ?? 0, opts.reverbSend ?? 0);
    attachNodeCleanup(src, [src, filter, env, ...routed]);

    src.start(opts.startTime, offset, Math.max(0.02, endTime - opts.startTime + 0.02));
  }

  /** Acoustic Karplus-Strong string pluck for warm harp/lute SFX accents. */
  private playPluck(
    timbre: PluckedTimbre,
    startTime: number,
    midi: number,
    duration: number,
    gain: number,
    pan = 0,
    reverbSend = 0.45
  ): void {
    const buffer = getKarplusStrongBuffer(this.ctx, midi, timbre);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const dur = Math.min(buffer.duration, Math.max(0.15, duration));
    const atk = Math.min(0.005, dur * 0.1);
    const hold = Math.max(0, dur * 0.56);
    const rel = Math.max(0.03, dur - atk - hold);
    const env = this.ctx.createGain();
    const endTime = applyClickFreeEnvelope(env.gain, startTime, atk, gain, hold, rel);

    src.connect(env);
    const routed = this.routeNode(env, pan, reverbSend);
    attachNodeCleanup(src, [src, env, ...routed]);
    src.start(startTime);
    src.stop(endTime + 0.03);
  }

  /** Rich 2-op FM crystalline bell chime for spells, treasure, and buffs. */
  private playFmChime(
    startTime: number,
    freq: number,
    duration: number,
    gain: number,
    pan = 0,
    reverbSend = 0.58
  ): void {
    const carrier = this.ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, startTime);

    const mod = this.ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 3.0, startTime);

    const modGain = this.ctx.createGain();
    modGain.gain.setValueAtTime(0.0001, startTime);
    modGain.gain.linearRampToValueAtTime(Math.max(0.01, Math.min(freq * 0.65, 520)), startTime + 0.004);
    if (typeof modGain.gain.exponentialRampToValueAtTime === 'function') {
      modGain.gain.exponentialRampToValueAtTime(0.01, startTime + Math.min(0.16, duration * 0.35));
    } else {
      modGain.gain.linearRampToValueAtTime(0.01, startTime + Math.min(0.16, duration * 0.35));
    }

    mod.connect(modGain);
    modGain.connect(carrier.frequency);

    const env = this.ctx.createGain();
    const endTime = applyClickFreeEnvelope(
      env.gain,
      startTime,
      0.005,
      gain,
      0,
      Math.max(0.04, duration - 0.005)
    );

    const silk = this.ctx.createBiquadFilter();
    silk.type = 'lowpass';
    silk.frequency.setValueAtTime(5800, startTime);

    carrier.connect(env);
    env.connect(silk);
    const routed = this.routeNode(silk, pan, reverbSend);
    attachNodeCleanup(carrier, [carrier, mod, modGain, env, silk, ...routed]);

    carrier.start(startTime);
    mod.start(startTime);
    carrier.stop(endTime + 0.03);
    mod.stop(startTime + Math.min(0.2, duration * 0.4) + 0.02);

    // Gentle octave shimmer harmonic
    this.playTone({
      type: 'sine',
      freqStart: freq * 2.0,
      startTime,
      duration: duration * 0.55,
      attack: 0.004,
      peakGain: gain * 0.24,
      pan,
      reverbSend,
    });
  }

  private playBrassNote(
    startTime: number,
    freq: number,
    duration: number,
    gain: number,
    pan = 0,
    reverbSend = 0.5
  ): void {
    const voices: Array<{ type: OscillatorType; detune: number; weight: number }> = [
      { type: 'sawtooth', detune: -6, weight: 0.42 },
      { type: 'sawtooth', detune: 5, weight: 0.42 },
      { type: 'triangle', detune: 0, weight: 0.32 },
    ];
    const mix = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.4, startTime);
    filter.frequency.setValueAtTime(Math.max(240, freq * 1.15), startTime);
    if (typeof filter.frequency.exponentialRampToValueAtTime === 'function') {
      filter.frequency.exponentialRampToValueAtTime(
        Math.min(3400, freq * 4.4),
        startTime + Math.min(0.09, duration * 0.3)
      );
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(320, freq * 2.0),
        startTime + duration
      );
    }

    const env = this.ctx.createGain();
    const atk = Math.max(0.008, Math.min(0.032, duration * 0.35));
    const hold = Math.max(0, duration * 0.4);
    const rel = Math.max(0.03, duration - atk - hold);
    const endTime = applyClickFreeEnvelope(env.gain, startTime, atk, gain, hold, rel);

    const cleanup: AudioNode[] = [mix, filter, env];
    let leadOsc: OscillatorNode | null = null;
    for (const v of voices) {
      const osc = this.ctx.createOscillator();
      osc.type = v.type;
      osc.frequency.setValueAtTime(freq, startTime);
      if (osc.detune && typeof osc.detune.setValueAtTime === 'function') {
        osc.detune.setValueAtTime(v.detune, startTime);
      }
      const g = this.ctx.createGain();
      g.gain.value = v.weight;
      osc.connect(g);
      g.connect(mix);
      cleanup.push(osc, g);
      osc.start(startTime);
      osc.stop(endTime + 0.04);
      if (!leadOsc) leadOsc = osc;
    }

    mix.connect(filter);
    filter.connect(env);
    cleanup.push(...this.routeNode(env, pan, reverbSend));
    if (leadOsc) {
      attachNodeCleanup(leadOsc, cleanup);
    }
  }

  // --- Individual Enriched SFX Definitions (All 30) ---

  private playClick(t: number): void {
    // Tactile gilded obsidian/wooden button click
    const pitch = randRange(0.97, 1.04);
    this.playTone({
      type: 'triangle',
      freqStart: 540 * pitch,
      freqEnd: 210 * pitch,
      startTime: t,
      duration: 0.052,
      attack: 0.002,
      peakGain: 0.24,
      filterFreq: 1900,
    });
    // Subtle burnished brass micro-ping
    this.playTone({
      type: 'sine',
      freqStart: 1480 * pitch,
      startTime: t,
      duration: 0.038,
      attack: 0.001,
      peakGain: 0.06,
      reverbSend: 0.14,
    });
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.02,
      attack: 0.001,
      peakGain: 0.14,
      filterType: 'bandpass',
      freqStart: 2400 * pitch,
      q: 1.5,
    });
  }

  private playHover(t: number): void {
    // Feather-light warm gilded brush tick
    const pitch = randRange(0.96, 1.06);
    this.playTone({
      type: 'sine',
      freqStart: 780 * pitch,
      freqEnd: 940 * pitch,
      startTime: t,
      duration: 0.034,
      attack: 0.004,
      peakGain: 0.048,
      reverbSend: 0.14,
    });
  }

  private playPathPlot(t: number): void {
    // Crisp warm lute pluck + parchment quill tap
    const midi = Math.random() < 0.5 ? 69 : 74;
    this.playPluck('lute', t, midi, 0.18, 0.16, randRange(-0.1, 0.1), 0.22);
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.024,
      attack: 0.002,
      peakGain: 0.065,
      filterType: 'bandpass',
      freqStart: 1850,
      q: 1.4,
    });
  }

  private playHorseStep(t: number): void {
    const base = randRange(0.92, 1.08);
    const hits = [
      { offset: 0, freq: 320 * base, gain: 0.24, pan: -0.14 },
      { offset: 0.095, freq: 255 * base, gain: 0.19, pan: 0.14 },
    ];
    for (const hit of hits) {
      this.playTone({
        type: 'triangle',
        freqStart: hit.freq,
        freqEnd: hit.freq * 0.4,
        startTime: t + hit.offset,
        duration: 0.058,
        attack: 0.002,
        peakGain: hit.gain,
        filterFreq: 880,
        pan: hit.pan,
      });
      this.playNoise({
        buffer: 'pink',
        startTime: t + hit.offset,
        duration: 0.052,
        attack: 0.002,
        peakGain: hit.gain * 0.9,
        filterType: 'bandpass',
        freqStart: 980 * base,
        freqEnd: 440 * base,
        q: 2.0,
        pan: hit.pan,
        reverbSend: 0.12,
      });
    }
  }

  private playBoatSail(t: number): void {
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.52,
      attack: 0.12,
      peakGain: 0.22,
      filterType: 'bandpass',
      freqStart: 300,
      freqEnd: 760,
      q: 0.9,
      pan: -0.16,
      reverbSend: 0.34,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t + 0.06,
      duration: 0.38,
      attack: 0.08,
      peakGain: 0.085,
      filterType: 'bandpass',
      freqStart: 1150,
      freqEnd: 500,
      q: 1.5,
      pan: 0.18,
      reverbSend: 0.28,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 142,
      freqEnd: 114,
      startTime: t + 0.08,
      duration: 0.26,
      attack: 0.05,
      peakGain: 0.075,
      filterFreq: 360,
    });
  }

  private playPickupResource(t: number): void {
    // Warm acoustic harp fifth + subtle FM chime sparkle
    this.playPluck('harp', t, 62, 0.38, 0.22, -0.14, 0.38);
    this.playPluck('harp', t + 0.065, 69, 0.44, 0.24, 0.14, 0.42);
    this.playFmChime(t + 0.065, midiToFreq(81), 0.32, 0.09, 0.18, 0.45);
  }

  private playPickupTreasure(t: number): void {
    // Shimmering cascade of Karplus harp + FM gold coin sparkles
    const coinNotes = [74, 78, 81, 86, 90, 93];
    coinNotes.forEach((midi, idx) => {
      const start = t + idx * 0.05;
      const pan = -0.38 + (idx / (coinNotes.length - 1)) * 0.76;
      this.playFmChime(start, midiToFreq(midi), 0.46, 0.16, pan, 0.6);
      if (idx < 4) {
        this.playPluck('harp', start, midi - 12, 0.55, 0.14, pan, 0.5);
      }
    });
  }

  private playBuildStructure(t: number): void {
    const hammerTimes = [0, 0.12, 0.24];
    hammerTimes.forEach((offset, idx) => {
      const freq = 175 + idx * 32;
      this.playTone({
        type: 'triangle',
        freqStart: freq,
        freqEnd: 68,
        startTime: t + offset,
        duration: 0.09,
        attack: 0.002,
        peakGain: 0.3,
        filterFreq: 1150,
      });
      this.playNoise({
        buffer: 'white',
        startTime: t + offset,
        duration: 0.06,
        attack: 0.001,
        peakGain: 0.22,
        filterType: 'bandpass',
        freqStart: 1750 + idx * 240,
        freqEnd: 600,
        q: 1.8,
        reverbSend: 0.24,
      });
    });

    // Warm triumphant G Major harp + FM bell completion chord
    [67, 71, 74, 79].forEach((midi, idx) => {
      this.playPluck('harp', t + 0.31 + idx * 0.036, midi, 0.72, 0.18, (idx - 1.5) * 0.2, 0.5);
      this.playFmChime(t + 0.33 + idx * 0.036, midiToFreq(midi + 12), 0.55, 0.08, (idx - 1.5) * 0.2, 0.55);
    });
  }

  private playRecruitUnit(t: number): void {
    this.playNoise({
      buffer: 'white',
      startTime: t,
      duration: 0.06,
      attack: 0.002,
      peakGain: 0.19,
      filterType: 'bandpass',
      freqStart: 920,
      q: 1.4,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t + 0.08,
      duration: 0.095,
      attack: 0.002,
      peakGain: 0.24,
      filterType: 'bandpass',
      freqStart: 860,
      q: 1.3,
    });
    this.playBrassNote(t + 0.08, midiToFreq(62), 0.17, 0.22, -0.1, 0.42);
    this.playBrassNote(t + 0.2, midiToFreq(69), 0.17, 0.24, 0.06, 0.45);
    this.playBrassNote(t + 0.32, midiToFreq(74), 0.38, 0.26, 0.16, 0.52);
  }

  private playNewDay(t: number): void {
    // Radiant sunlit Karplus-Strong harp dawn arpeggio + soft chime bloom
    const notes = [62, 66, 69, 74, 76, 81];
    notes.forEach((midi, idx) => {
      const start = t + idx * 0.065;
      const pan = -0.35 + idx * 0.14;
      this.playPluck('harp', start, midi, 0.85, 0.19, pan, 0.58);
      if (idx >= 3) {
        this.playFmChime(start, midiToFreq(midi), 0.58, 0.085, pan, 0.62);
      }
    });
  }

  private playNewWeek(t: number): void {
    const fanfare: Array<{ midi: number; offset: number; dur: number }> = [
      { midi: 62, offset: 0.0, dur: 0.22 },
      { midi: 69, offset: 0.16, dur: 0.24 },
      { midi: 74, offset: 0.34, dur: 0.68 },
    ];
    for (const note of fanfare) {
      this.playBrassNote(t + note.offset, midiToFreq(note.midi), note.dur, 0.24, 0, 0.58);
      this.playFmChime(t + note.offset, midiToFreq(note.midi + 12), note.dur + 0.45, 0.11, 0.16, 0.64);
    }
    this.playBrassNote(t + 0.34, midiToFreq(66), 0.68, 0.15, -0.25, 0.52);
    [62, 66, 69, 74].forEach((m, i) => {
      this.playPluck('harp', t + 0.34 + i * 0.035, m, 0.9, 0.15, -0.3 + i * 0.2, 0.56);
    });
  }

  private playLevelUp(t: number): void {
    // Lush orchestral D Major 9th harp sweep + crystalline FM chimes + warm horn swell
    const arp = [62, 66, 69, 73, 74, 76, 78, 81, 86];
    arp.forEach((midi, idx) => {
      const start = t + idx * 0.058;
      const pan = -0.42 + (idx / (arp.length - 1)) * 0.84;
      this.playPluck('harp', start, midi, 0.95, 0.16, pan, 0.64);
      this.playFmChime(start, midiToFreq(midi), 0.72, 0.11, pan, 0.66);
    });
    this.playBrassNote(t + 0.22, midiToFreq(62), 0.85, 0.16, -0.18, 0.58);
    this.playBrassNote(t + 0.22, midiToFreq(69), 0.85, 0.16, 0.18, 0.58);
  }

  private playSpellCast(t: number): void {
    // Swirling arcane breeze + lush FM crystalline chord bloom
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.48,
      attack: 0.09,
      peakGain: 0.22,
      filterType: 'bandpass',
      freqStart: 380,
      freqEnd: 2800,
      q: 3.0,
      reverbSend: 0.6,
    });
    const chimes = [74, 78, 81, 86, 90];
    chimes.forEach((midi, idx) => {
      this.playFmChime(
        t + 0.05 + idx * 0.048,
        midiToFreq(midi),
        0.58,
        0.135,
        (idx % 2 === 0 ? -1 : 1) * 0.34,
        0.68
      );
    });
  }

  private playSpellBuff(t: number): void {
    // Radiant ascending angelic harp + FM chime shimmer
    const notes = [69, 73, 76, 81, 85, 88];
    notes.forEach((midi, idx) => {
      const start = t + idx * 0.048;
      const pan = -0.38 + idx * 0.15;
      this.playFmChime(start, midiToFreq(midi), 0.68, 0.14, pan, 0.68);
      if (idx < 4) {
        this.playPluck('harp', start, midi - 12, 0.75, 0.13, pan, 0.58);
      }
    });
    this.playTone({
      type: 'sine',
      freqStart: midiToFreq(57),
      freqEnd: midiToFreq(69),
      startTime: t,
      duration: 0.58,
      attack: 0.08,
      peakGain: 0.16,
      reverbSend: 0.54,
    });
  }

  private playSpellDamage(t: number): void {
    // Weighty arcane detonation: sub drop + crackling filtered blast + harmonic crack
    this.playTone({
      type: 'sine',
      freqStart: 185,
      freqEnd: 36,
      startTime: t,
      duration: 0.4,
      attack: 0.004,
      peakGain: 0.46,
    });
    this.playTone({
      type: 'sawtooth',
      freqStart: 920,
      freqEnd: 115,
      startTime: t,
      duration: 0.28,
      attack: 0.003,
      peakGain: 0.22,
      filterFreq: 2400,
      reverbSend: 0.44,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t,
      duration: 0.42,
      attack: 0.004,
      peakGain: 0.34,
      filterType: 'bandpass',
      freqStart: 3000,
      freqEnd: 310,
      q: 1.05,
      reverbSend: 0.5,
    });
    // Crystalline arcane shatter sparks
    [83, 86].forEach((m, i) => {
      this.playFmChime(t + 0.02 + i * 0.04, midiToFreq(m), 0.24, 0.1, (i === 0 ? -0.3 : 0.3), 0.52);
    });
  }

  private playSwordHit(t: number): void {
    const pitch = randRange(0.92, 1.09);
    // Airy steel slash whoosh
    this.playNoise({
      buffer: 'white',
      startTime: t,
      duration: 0.095,
      attack: 0.004,
      peakGain: 0.24,
      filterType: 'highpass',
      freqStart: 2000 * pitch,
      freqEnd: 4400 * pitch,
      q: 0.9,
      pan: -0.14,
    });
    // Rich ringing steel inharmonic partials
    const partials = [1120, 1780, 2640, 3680];
    partials.forEach((f, idx) => {
      this.playTone({
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        freqStart: f * pitch,
        freqEnd: f * pitch * 0.985,
        startTime: t + 0.018,
        duration: 0.32 - idx * 0.04,
        attack: 0.002,
        peakGain: 0.15 / (idx + 1),
        pan: 0.12,
        reverbSend: 0.36,
      });
    });
    // Heavy armor impact thump
    this.playTone({
      type: 'sine',
      freqStart: 165 * pitch,
      freqEnd: 44,
      startTime: t + 0.015,
      duration: 0.15,
      attack: 0.002,
      peakGain: 0.38,
    });
  }

  private playArrowShoot(t: number): void {
    const pitch = randRange(0.95, 1.07);
    // Taut woody bowstring twang
    this.playPluck('pizzicato', t, 54, 0.16, 0.24, -0.08, 0.18);
    this.playTone({
      type: 'triangle',
      freqStart: 270 * pitch,
      freqEnd: 118 * pitch,
      startTime: t,
      duration: 0.12,
      attack: 0.002,
      peakGain: 0.2,
      filterFreq: 1500,
    });
    // Whistling feathered shaft flight
    this.playNoise({
      buffer: 'white',
      startTime: t + 0.016,
      duration: 0.24,
      attack: 0.015,
      peakGain: 0.22,
      filterType: 'bandpass',
      freqStart: 3200 * pitch,
      freqEnd: 1080 * pitch,
      q: 3.2,
      reverbSend: 0.22,
    });
  }

  private playUndeadHit(t: number): void {
    const pitch = randRange(0.93, 1.08);
    [0, 0.042].forEach((offset, idx) => {
      this.playNoise({
        buffer: 'white',
        startTime: t + offset,
        duration: 0.05,
        attack: 0.001,
        peakGain: 0.26 - idx * 0.05,
        filterType: 'bandpass',
        freqStart: (1420 - idx * 310) * pitch,
        q: 4.2,
        reverbSend: 0.42,
      });
    });
    // Deep hollow impact + spectral groan
    this.playTone({
      type: 'sine',
      freqStart: 135 * pitch,
      freqEnd: 46,
      startTime: t,
      duration: 0.16,
      attack: 0.003,
      peakGain: 0.28,
    });
    this.playTone({
      type: 'sawtooth',
      freqStart: 240 * pitch,
      freqEnd: 128 * pitch,
      startTime: t + 0.012,
      duration: 0.36,
      attack: 0.032,
      peakGain: 0.16,
      filterType: 'bandpass',
      filterFreq: 640 * pitch,
      filterQ: 2.8,
      reverbSend: 0.6,
    });
  }

  private playDragonBreath(t: number): void {
    this.playTone({
      type: 'sawtooth',
      freqStart: 112,
      freqEnd: 46,
      startTime: t,
      duration: 0.78,
      attack: 0.05,
      peakGain: 0.28,
      filterFreq: 310,
      reverbSend: 0.45,
    });
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.82,
      attack: 0.06,
      peakGain: 0.4,
      filterType: 'bandpass',
      freqStart: 420,
      freqEnd: 1750,
      q: 0.85,
      pan: -0.18,
      reverbSend: 0.48,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t + 0.07,
      duration: 0.68,
      attack: 0.08,
      peakGain: 0.22,
      filterType: 'bandpass',
      freqStart: 2600,
      freqEnd: 680,
      q: 1.4,
      pan: 0.18,
      reverbSend: 0.54,
    });
  }

  private playUnitDie(t: number): void {
    this.playTone({
      type: 'triangle',
      freqStart: 205,
      freqEnd: 48,
      startTime: t,
      duration: 0.45,
      attack: 0.015,
      peakGain: 0.3,
      filterFreq: 680,
      reverbSend: 0.42,
    });
    this.playNoise({
      buffer: 'pink',
      startTime: t + 0.05,
      duration: 0.28,
      attack: 0.01,
      peakGain: 0.26,
      filterType: 'lowpass',
      freqStart: 580,
      freqEnd: 135,
      reverbSend: 0.34,
    });
  }

  private playMoraleGood(t: number): void {
    const notes = [74, 78, 81, 86];
    notes.forEach((midi, idx) => {
      const offset = idx * 0.065;
      this.playBrassNote(t + offset, midiToFreq(midi - 12), idx === 3 ? 0.42 : 0.14, 0.22, 0, 0.52);
      this.playFmChime(t + offset, midiToFreq(midi), 0.36, 0.1, 0.2, 0.55);
    });
  }

  private playMoraleBad(t: number): void {
    const notes = [63, 60, 57];
    notes.forEach((midi, idx) => {
      this.playTone({
        type: 'sawtooth',
        freqStart: midiToFreq(midi),
        freqEnd: midiToFreq(midi) * 0.96,
        startTime: t + idx * 0.13,
        duration: 0.28,
        attack: 0.028,
        peakGain: 0.18,
        filterFreq: 680,
        reverbSend: 0.48,
      });
    });
  }

  private playLuckGood(t: number): void {
    const notes = [74, 78, 80, 81, 86, 90, 93];
    notes.forEach((midi, idx) => {
      const start = t + idx * 0.044;
      const pan = -0.44 + idx * 0.14;
      this.playFmChime(start, midiToFreq(midi), 0.52, 0.145, pan, 0.68);
      if (idx < 5) {
        this.playPluck('harp', start, midi - 12, 0.6, 0.12, pan, 0.55);
      }
    });
  }

  private playSiegeCatapult(t: number): void {
    this.playTone({
      type: 'triangle',
      freqStart: 185,
      freqEnd: 82,
      startTime: t,
      duration: 0.12,
      attack: 0.004,
      peakGain: 0.24,
    });
    this.playNoise({
      buffer: 'pink',
      startTime: t + 0.04,
      duration: 0.22,
      attack: 0.03,
      peakGain: 0.24,
      filterType: 'bandpass',
      freqStart: 640,
      freqEnd: 240,
      q: 1.5,
    });
    const impact = t + 0.22;
    this.playTone({
      type: 'sine',
      freqStart: 124,
      freqEnd: 26,
      startTime: impact,
      duration: 0.62,
      attack: 0.004,
      peakGain: 0.54,
    });
    this.playNoise({
      buffer: 'pink',
      startTime: impact,
      duration: 0.66,
      attack: 0.005,
      peakGain: 0.44,
      filterType: 'lowpass',
      freqStart: 1500,
      freqEnd: 165,
      reverbSend: 0.48,
    });
    [0.14, 0.24, 0.34].forEach((delay, idx) => {
      this.playNoise({
        buffer: 'white',
        startTime: impact + delay,
        duration: 0.055,
        attack: 0.002,
        peakGain: 0.15 - idx * 0.03,
        filterType: 'bandpass',
        freqStart: 1150 + idx * 340,
        q: 2.2,
        pan: (idx - 1) * 0.35,
      });
    });
  }

  private playCombatStart(t: number): void {
    this.playTone({
      type: 'sine',
      freqStart: 128,
      freqEnd: 54,
      startTime: t,
      duration: 0.42,
      attack: 0.004,
      peakGain: 0.44,
      reverbSend: 0.4,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t,
      duration: 0.12,
      attack: 0.002,
      peakGain: 0.24,
      filterType: 'bandpass',
      freqStart: 760,
      q: 1.1,
    });
    this.playBrassNote(t + 0.04, midiToFreq(50), 0.3, 0.26, -0.15, 0.54);
    this.playBrassNote(t + 0.26, midiToFreq(57), 0.58, 0.3, 0.1, 0.6);
    this.playBrassNote(t + 0.26, midiToFreq(62), 0.58, 0.19, -0.1, 0.56);
  }

  private playCombatWin(t: number): void {
    const brassNotes = [
      { midi: 62, offset: 0, dur: 0.17 },
      { midi: 66, offset: 0.13, dur: 0.17 },
      { midi: 69, offset: 0.26, dur: 0.19 },
      { midi: 74, offset: 0.4, dur: 0.78 },
    ];
    for (const n of brassNotes) {
      this.playBrassNote(t + n.offset, midiToFreq(n.midi), n.dur, 0.25, 0, 0.56);
    }
    this.playBrassNote(t + 0.4, midiToFreq(66), 0.78, 0.17, -0.25, 0.54);
    this.playBrassNote(t + 0.4, midiToFreq(69), 0.78, 0.17, 0.25, 0.54);
    [74, 78, 81, 86].forEach((midi, idx) => {
      this.playPluck('harp', t + 0.4 + idx * 0.045, midi, 0.85, 0.16, -0.3 + idx * 0.2, 0.62);
      this.playFmChime(t + 0.42 + idx * 0.045, midiToFreq(midi), 0.72, 0.1, -0.3 + idx * 0.2, 0.64);
    });
  }

  private playCombatLose(t: number): void {
    const notes = [
      { midi: 62, offset: 0, dur: 0.3 },
      { midi: 60, offset: 0.24, dur: 0.3 },
      { midi: 58, offset: 0.48, dur: 0.32 },
      { midi: 57, offset: 0.74, dur: 0.78 },
    ];
    for (const n of notes) {
      this.playTone({
        type: 'sawtooth',
        freqStart: midiToFreq(n.midi),
        startTime: t + n.offset,
        duration: n.dur,
        attack: 0.048,
        peakGain: 0.17,
        filterFreq: 820,
        reverbSend: 0.62,
      });
      this.playTone({
        type: 'triangle',
        freqStart: midiToFreq(n.midi - 12),
        startTime: t + n.offset,
        duration: n.dur,
        attack: 0.055,
        peakGain: 0.15,
        filterFreq: 460,
        reverbSend: 0.52,
      });
    }
  }

  private playPortal(t: number): void {
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.68,
      attack: 0.14,
      peakGain: 0.2,
      filterType: 'bandpass',
      freqStart: 280,
      freqEnd: 2400,
      q: 4.2,
      pan: -0.25,
      reverbSend: 0.68,
    });
    this.playTone({
      type: 'sine',
      freqStart: 260,
      freqEnd: 780,
      startTime: t,
      duration: 0.58,
      attack: 0.08,
      peakGain: 0.16,
      pan: -0.32,
      reverbSend: 0.66,
    });
    this.playTone({
      type: 'sine',
      freqStart: 264,
      freqEnd: 792,
      startTime: t + 0.03,
      duration: 0.58,
      attack: 0.08,
      peakGain: 0.15,
      pan: 0.32,
      reverbSend: 0.66,
    });
    [76, 83, 88].forEach((midi, idx) => {
      this.playFmChime(t + 0.16 + idx * 0.07, midiToFreq(midi), 0.65, 0.12, (idx - 1) * 0.3, 0.72);
    });
  }

  private playDigGrail(t: number): void {
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.17,
      attack: 0.008,
      peakGain: 0.3,
      filterType: 'bandpass',
      freqStart: 900,
      freqEnd: 320,
      q: 1.5,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 138,
      freqEnd: 54,
      startTime: t,
      duration: 0.15,
      attack: 0.004,
      peakGain: 0.28,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t + 0.14,
      duration: 0.19,
      attack: 0.02,
      peakGain: 0.15,
      filterType: 'bandpass',
      freqStart: 1600,
      freqEnd: 600,
      q: 1.2,
      pan: 0.2,
    });
    [62, 69, 74].forEach((midi, idx) => {
      this.playPluck('harp', t + 0.2 + idx * 0.055, midi, 0.75, 0.14, (idx - 1) * 0.2, 0.6);
      this.playFmChime(t + 0.22 + idx * 0.055, midiToFreq(midi + 12), 0.58, 0.085, (idx - 1) * 0.2, 0.64);
    });
  }

  private playError(t: number): void {
    this.playTone({
      type: 'triangle',
      freqStart: 215,
      freqEnd: 162,
      startTime: t,
      duration: 0.09,
      attack: 0.004,
      peakGain: 0.22,
      filterFreq: 700,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 170,
      freqEnd: 118,
      startTime: t + 0.095,
      duration: 0.135,
      attack: 0.004,
      peakGain: 0.22,
      filterFreq: 640,
    });
  }
}
