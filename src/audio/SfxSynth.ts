import type { SfxName } from './types';
import {
  createStereoPanner,
  getSharedBuffers,
  midiToFreq,
  randRange,
  safeDisconnect,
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
    this.wetSend.gain.value = 0.28;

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

  private routeNode(node: AudioNode, pan = 0, reverbSend = 0): void {
    const panner = createStereoPanner(this.ctx, pan);
    node.connect(panner);
    panner.connect(this.dryBus);

    if (reverbSend > 0.001) {
      const sendGain = this.ctx.createGain();
      sendGain.gain.value = reverbSend;
      panner.connect(sendGain);
      sendGain.connect(this.wetSend);
    }
  }

  private playTone(opts: ToneOptions): void {
    const osc = this.ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(20, opts.freqStart), opts.startTime);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.freqEnd),
        opts.startTime + opts.duration
      );
    }
    if (opts.detuneCents) {
      osc.detune.setValueAtTime(opts.detuneCents, opts.startTime);
    }

    const env = this.ctx.createGain();
    const attack = Math.min(opts.attack ?? 0.006, opts.duration * 0.4);
    env.gain.setValueAtTime(0.0001, opts.startTime);
    env.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

    if (opts.filterFreq !== undefined) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = opts.filterType ?? 'lowpass';
      filter.frequency.setValueAtTime(opts.filterFreq, opts.startTime);
      filter.Q.setValueAtTime(opts.filterQ ?? 1.0, opts.startTime);
      osc.connect(filter);
      filter.connect(env);
    } else {
      osc.connect(env);
    }

    this.routeNode(env, opts.pan ?? 0, opts.reverbSend ?? 0);
    osc.start(opts.startTime);
    osc.stop(opts.startTime + opts.duration + 0.02);
  }

  private playNoise(opts: NoiseOptions): void {
    const src = this.ctx.createBufferSource();
    src.buffer =
      opts.buffer === 'pink' ? this.buffers.pinkNoise : this.buffers.whiteNoise;
    // Start at random offset so consecutive noise hits sound organic
    const maxOffset = Math.max(0, src.buffer.duration - opts.duration - 0.05);
    const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;

    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(Math.max(20, opts.freqStart), opts.startTime);
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.freqEnd),
        opts.startTime + opts.duration
      );
    }
    filter.Q.setValueAtTime(opts.q ?? 1.2, opts.startTime);

    const env = this.ctx.createGain();
    const attack = Math.min(opts.attack ?? 0.005, opts.duration * 0.4);
    env.gain.setValueAtTime(0.0001, opts.startTime);
    env.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

    src.connect(filter);
    filter.connect(env);
    this.routeNode(env, opts.pan ?? 0, opts.reverbSend ?? 0);

    src.start(opts.startTime, offset, opts.duration + 0.02);
  }

  private playBell(
    startTime: number,
    freq: number,
    duration: number,
    gain: number,
    pan = 0,
    reverbSend = 0.5
  ): void {
    this.playTone({
      type: 'sine',
      freqStart: freq,
      startTime,
      duration,
      attack: 0.004,
      peakGain: gain,
      pan,
      reverbSend,
    });
    this.playTone({
      type: 'triangle',
      freqStart: freq * 2.0,
      startTime,
      duration: duration * 0.65,
      attack: 0.003,
      peakGain: gain * 0.35,
      pan,
      reverbSend,
    });
    this.playTone({
      type: 'sine',
      freqStart: freq * 3.01,
      startTime,
      duration: duration * 0.35,
      attack: 0.002,
      peakGain: gain * 0.16,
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
    reverbSend = 0.45
  ): void {
    const detunes = [-7, 6];
    for (const detune of detunes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.detune.setValueAtTime(detune, startTime);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(1.8, startTime);
      filter.frequency.setValueAtTime(Math.max(240, freq * 1.1), startTime);
      filter.frequency.exponentialRampToValueAtTime(
        Math.min(4200, freq * 5.2),
        startTime + Math.min(0.08, duration * 0.3)
      );
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(300, freq * 2.0),
        startTime + duration
      );

      const env = this.ctx.createGain();
      const atk = Math.min(0.03, duration * 0.35);
      const relStart = startTime + Math.max(atk + 0.005, duration * 0.72);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(gain * 0.5, startTime + atk);
      env.gain.setValueAtTime(gain * 0.44, relStart);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(filter);
      filter.connect(env);
      this.routeNode(env, pan, reverbSend);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.03);
    }
  }

  // --- Individual SFX Definitions ---

  private playClick(t: number): void {
    const pitch = randRange(0.96, 1.05);
    this.playTone({
      type: 'triangle',
      freqStart: 620 * pitch,
      freqEnd: 240 * pitch,
      startTime: t,
      duration: 0.045,
      attack: 0.002,
      peakGain: 0.24,
      filterFreq: 2200,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t,
      duration: 0.018,
      attack: 0.001,
      peakGain: 0.14,
      filterType: 'bandpass',
      freqStart: 2800 * pitch,
      q: 1.6,
    });
  }

  private playHover(t: number): void {
    const pitch = randRange(0.95, 1.07);
    this.playTone({
      type: 'sine',
      freqStart: 880 * pitch,
      freqEnd: 1040 * pitch,
      startTime: t,
      duration: 0.032,
      attack: 0.004,
      peakGain: 0.055,
      reverbSend: 0.12,
    });
  }

  private playPathPlot(t: number): void {
    const pitch = randRange(0.97, 1.04);
    this.playTone({
      type: 'triangle',
      freqStart: 460 * pitch,
      freqEnd: 690 * pitch,
      startTime: t,
      duration: 0.065,
      attack: 0.003,
      peakGain: 0.16,
      filterFreq: 2400,
      reverbSend: 0.15,
    });
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.025,
      attack: 0.002,
      peakGain: 0.07,
      filterType: 'bandpass',
      freqStart: 1900,
      q: 1.4,
    });
  }

  private playHorseStep(t: number): void {
    const base = randRange(0.92, 1.08);
    // Clip-clop double hoofbeat
    const hits = [
      { offset: 0, freq: 340 * base, gain: 0.22, pan: -0.14 },
      { offset: 0.095, freq: 270 * base, gain: 0.18, pan: 0.14 },
    ];
    for (const hit of hits) {
      this.playTone({
        type: 'triangle',
        freqStart: hit.freq,
        freqEnd: hit.freq * 0.42,
        startTime: t + hit.offset,
        duration: 0.055,
        attack: 0.002,
        peakGain: hit.gain,
        filterFreq: 950,
        pan: hit.pan,
      });
      this.playNoise({
        buffer: 'pink',
        startTime: t + hit.offset,
        duration: 0.048,
        attack: 0.002,
        peakGain: hit.gain * 0.85,
        filterType: 'bandpass',
        freqStart: 1050 * base,
        freqEnd: 480 * base,
        q: 2.2,
        pan: hit.pan,
        reverbSend: 0.08,
      });
    }
  }

  private playBoatSail(t: number): void {
    // Gentle rushing wave wash + wooden hull creak
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.48,
      attack: 0.11,
      peakGain: 0.2,
      filterType: 'bandpass',
      freqStart: 320,
      freqEnd: 780,
      q: 0.9,
      pan: -0.15,
      reverbSend: 0.3,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t + 0.06,
      duration: 0.36,
      attack: 0.08,
      peakGain: 0.09,
      filterType: 'bandpass',
      freqStart: 1200,
      freqEnd: 520,
      q: 1.5,
      pan: 0.18,
      reverbSend: 0.25,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 145,
      freqEnd: 118,
      startTime: t + 0.08,
      duration: 0.24,
      attack: 0.05,
      peakGain: 0.07,
      filterFreq: 380,
    });
  }

  private playPickupResource(t: number): void {
    const pitch = randRange(0.98, 1.03);
    const notes = [midiToFreq(62) * pitch, midiToFreq(69) * pitch]; // D4 -> A4
    notes.forEach((freq, idx) => {
      this.playBell(t + idx * 0.065, freq, 0.26, 0.2, idx === 0 ? -0.15 : 0.15, 0.32);
    });
    this.playTone({
      type: 'triangle',
      freqStart: 220,
      freqEnd: 110,
      startTime: t,
      duration: 0.06,
      attack: 0.002,
      peakGain: 0.14,
    });
  }

  private playPickupTreasure(t: number): void {
    // Sparkling cascade of gold coins + major 9th glisten
    const coinNotes = [74, 78, 81, 86, 90, 93]; // D5 F#5 A5 D6 F#6 A6
    coinNotes.forEach((midi, idx) => {
      const start = t + idx * 0.052;
      const pan = -0.35 + (idx / (coinNotes.length - 1)) * 0.7;
      this.playBell(start, midiToFreq(midi), 0.38, 0.17, pan, 0.55);
      // Metallic coin clink transient
      this.playTone({
        type: 'sine',
        freqStart: midiToFreq(midi) * 2.75,
        startTime: start,
        duration: 0.075,
        attack: 0.001,
        peakGain: 0.065,
        pan,
        reverbSend: 0.35,
      });
    });
  }

  private playBuildStructure(t: number): void {
    // Three rhythmic hammer-on-stone strikes + warm triumphant chord bloom
    const hammerTimes = [0, 0.12, 0.24];
    hammerTimes.forEach((offset, idx) => {
      const freq = 180 + idx * 35;
      this.playTone({
        type: 'triangle',
        freqStart: freq,
        freqEnd: 72,
        startTime: t + offset,
        duration: 0.08,
        attack: 0.002,
        peakGain: 0.28,
        filterFreq: 1200,
      });
      this.playNoise({
        buffer: 'white',
        startTime: t + offset,
        duration: 0.055,
        attack: 0.001,
        peakGain: 0.22,
        filterType: 'bandpass',
        freqStart: 1850 + idx * 240,
        freqEnd: 650,
        q: 1.8,
        reverbSend: 0.2,
      });
    });

    // Finishing warm chime chord (G4 B4 D5)
    [67, 71, 74].forEach((midi, idx) => {
      this.playBell(t + 0.32 + idx * 0.035, midiToFreq(midi), 0.55, 0.15, (idx - 1) * 0.25, 0.45);
    });
  }

  private playRecruitUnit(t: number): void {
    // Marching drum double-tap + crisp horn call (D4 -> A4 -> D5)
    this.playNoise({
      buffer: 'white',
      startTime: t,
      duration: 0.06,
      attack: 0.002,
      peakGain: 0.18,
      filterType: 'bandpass',
      freqStart: 950,
      q: 1.4,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t + 0.08,
      duration: 0.09,
      attack: 0.002,
      peakGain: 0.22,
      filterType: 'bandpass',
      freqStart: 880,
      q: 1.3,
    });
    this.playBrassNote(t + 0.08, midiToFreq(62), 0.16, 0.2, -0.1, 0.35);
    this.playBrassNote(t + 0.2, midiToFreq(69), 0.16, 0.22, 0.05, 0.38);
    this.playBrassNote(t + 0.32, midiToFreq(74), 0.34, 0.24, 0.15, 0.45);
  }

  private playNewDay(t: number): void {
    // Bright sunlit harp arpeggio (D4 F#4 A4 D5 E5)
    const notes = [62, 66, 69, 74, 76];
    notes.forEach((midi, idx) => {
      this.playBell(t + idx * 0.07, midiToFreq(midi), 0.65, 0.16, -0.3 + idx * 0.15, 0.55);
    });
  }

  private playNewWeek(t: number): void {
    // Heraldic medieval fanfare + bell shimmer
    const fanfare: Array<{ midi: number; offset: number; dur: number }> = [
      { midi: 62, offset: 0.0, dur: 0.2 },
      { midi: 69, offset: 0.16, dur: 0.22 },
      { midi: 74, offset: 0.34, dur: 0.58 },
    ];
    for (const note of fanfare) {
      this.playBrassNote(t + note.offset, midiToFreq(note.midi), note.dur, 0.22, 0, 0.55);
      this.playBell(t + note.offset, midiToFreq(note.midi + 12), note.dur + 0.35, 0.11, 0.15, 0.6);
    }
    this.playBrassNote(t + 0.34, midiToFreq(66), 0.58, 0.14, -0.25, 0.5);
  }

  private playLevelUp(t: number): void {
    // Lush shimmering D Major 9th ascending harp + celesta + warm pad chord
    const arp = [62, 66, 69, 73, 74, 76, 78, 81, 86];
    arp.forEach((midi, idx) => {
      const start = t + idx * 0.062;
      const pan = -0.4 + (idx / (arp.length - 1)) * 0.8;
      this.playBell(start, midiToFreq(midi), 0.72, 0.155, pan, 0.62);
    });
    // Radiant warm sustain foundation
    [50, 57, 62, 66].forEach((midi, idx) => {
      this.playTone({
        type: 'triangle',
        freqStart: midiToFreq(midi),
        startTime: t + 0.18,
        duration: 0.95,
        attack: 0.14,
        peakGain: 0.1,
        filterFreq: 1600,
        pan: (idx - 1.5) * 0.2,
        reverbSend: 0.55,
      });
    });
  }

  private playSpellCast(t: number): void {
    // Swirling arcane bandpass sweep + mystical chime triad
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.45,
      attack: 0.09,
      peakGain: 0.22,
      filterType: 'bandpass',
      freqStart: 420,
      freqEnd: 2900,
      q: 3.2,
      reverbSend: 0.55,
    });
    const chimes = [74, 79, 83, 88];
    chimes.forEach((midi, idx) => {
      this.playBell(
        t + 0.06 + idx * 0.055,
        midiToFreq(midi),
        0.5,
        0.13,
        (idx % 2 === 0 ? -1 : 1) * 0.32,
        0.65
      );
    });
  }

  private playSpellBuff(t: number): void {
    // Ascending celestial shimmer chord
    const notes = [69, 73, 76, 81, 85, 88];
    notes.forEach((midi, idx) => {
      this.playBell(t + idx * 0.05, midiToFreq(midi), 0.62, 0.14, -0.35 + idx * 0.14, 0.65);
    });
    this.playTone({
      type: 'sine',
      freqStart: midiToFreq(57),
      freqEnd: midiToFreq(69),
      startTime: t,
      duration: 0.55,
      attack: 0.08,
      peakGain: 0.16,
      reverbSend: 0.5,
    });
  }

  private playSpellDamage(t: number): void {
    // Punchy arcane impact: sub drop + crackling filtered blast + electric snap
    this.playTone({
      type: 'sine',
      freqStart: 175,
      freqEnd: 38,
      startTime: t,
      duration: 0.34,
      attack: 0.004,
      peakGain: 0.42,
    });
    this.playTone({
      type: 'sawtooth',
      freqStart: 880,
      freqEnd: 130,
      startTime: t,
      duration: 0.24,
      attack: 0.003,
      peakGain: 0.22,
      filterFreq: 2600,
      reverbSend: 0.38,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t,
      duration: 0.38,
      attack: 0.004,
      peakGain: 0.34,
      filterType: 'bandpass',
      freqStart: 3200,
      freqEnd: 340,
      q: 1.1,
      reverbSend: 0.45,
    });
  }

  private playSwordHit(t: number): void {
    const pitch = randRange(0.92, 1.09);
    // Blade slash swoosh
    this.playNoise({
      buffer: 'white',
      startTime: t,
      duration: 0.09,
      attack: 0.004,
      peakGain: 0.24,
      filterType: 'highpass',
      freqStart: 2200 * pitch,
      freqEnd: 4600 * pitch,
      q: 0.9,
      pan: -0.12,
    });
    // Ringing steel inharmonic partials
    const partials = [1180, 1890, 2740, 3920];
    partials.forEach((f, idx) => {
      this.playTone({
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        freqStart: f * pitch,
        freqEnd: f * pitch * 0.985,
        startTime: t + 0.018,
        duration: 0.28 - idx * 0.04,
        attack: 0.002,
        peakGain: 0.14 / (idx + 1),
        pan: 0.1,
        reverbSend: 0.32,
      });
    });
    // Meaty impact thud
    this.playTone({
      type: 'sine',
      freqStart: 155 * pitch,
      freqEnd: 48,
      startTime: t + 0.015,
      duration: 0.12,
      attack: 0.002,
      peakGain: 0.32,
    });
  }

  private playArrowShoot(t: number): void {
    const pitch = randRange(0.95, 1.07);
    // Taut bowstring twang
    this.playTone({
      type: 'triangle',
      freqStart: 280 * pitch,
      freqEnd: 125 * pitch,
      startTime: t,
      duration: 0.12,
      attack: 0.002,
      peakGain: 0.24,
      filterFreq: 1600,
    });
    // Whistling arrow flight whoosh
    this.playNoise({
      buffer: 'white',
      startTime: t + 0.015,
      duration: 0.22,
      attack: 0.015,
      peakGain: 0.22,
      filterType: 'bandpass',
      freqStart: 3400 * pitch,
      freqEnd: 1150 * pitch,
      q: 3.4,
      reverbSend: 0.18,
    });
  }

  private playUndeadHit(t: number): void {
    const pitch = randRange(0.93, 1.08);
    // Hollow bone clacks
    [0, 0.042].forEach((offset, idx) => {
      this.playNoise({
        buffer: 'white',
        startTime: t + offset,
        duration: 0.045,
        attack: 0.001,
        peakGain: 0.24 - idx * 0.05,
        filterType: 'bandpass',
        freqStart: (1480 - idx * 320) * pitch,
        q: 4.5,
        reverbSend: 0.38,
      });
    });
    // Eerie spectral moan
    this.playTone({
      type: 'sawtooth',
      freqStart: 245 * pitch,
      freqEnd: 135 * pitch,
      startTime: t + 0.01,
      duration: 0.32,
      attack: 0.03,
      peakGain: 0.15,
      filterType: 'bandpass',
      filterFreq: 680 * pitch,
      filterQ: 3.0,
      reverbSend: 0.55,
    });
  }

  private playDragonBreath(t: number): void {
    // Deep sub roar
    this.playTone({
      type: 'sawtooth',
      freqStart: 110,
      freqEnd: 52,
      startTime: t,
      duration: 0.72,
      attack: 0.05,
      peakGain: 0.24,
      filterFreq: 320,
      reverbSend: 0.4,
    });
    // Sweeping fiery torrent
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.78,
      attack: 0.06,
      peakGain: 0.38,
      filterType: 'bandpass',
      freqStart: 460,
      freqEnd: 1850,
      q: 0.85,
      pan: -0.18,
      reverbSend: 0.45,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t + 0.07,
      duration: 0.65,
      attack: 0.08,
      peakGain: 0.22,
      filterType: 'bandpass',
      freqStart: 2800,
      freqEnd: 740,
      q: 1.4,
      pan: 0.18,
      reverbSend: 0.5,
    });
  }

  private playUnitDie(t: number): void {
    // Heavy body collapse + descending somber sigh
    this.playTone({
      type: 'triangle',
      freqStart: 210,
      freqEnd: 52,
      startTime: t,
      duration: 0.42,
      attack: 0.015,
      peakGain: 0.28,
      filterFreq: 720,
      reverbSend: 0.38,
    });
    this.playNoise({
      buffer: 'pink',
      startTime: t + 0.06,
      duration: 0.26,
      attack: 0.01,
      peakGain: 0.24,
      filterType: 'lowpass',
      freqStart: 620,
      freqEnd: 140,
      reverbSend: 0.3,
    });
  }

  private playMoraleGood(t: number): void {
    // Heroic bright double flourish (D5 -> F#5 -> A5 -> D6)
    const notes = [74, 78, 81, 86];
    notes.forEach((midi, idx) => {
      const offset = idx * 0.068;
      this.playBrassNote(t + offset, midiToFreq(midi), idx === 3 ? 0.36 : 0.12, 0.2, 0, 0.48);
      this.playBell(t + offset, midiToFreq(midi + 12), 0.3, 0.09, 0.2, 0.5);
    });
  }

  private playMoraleBad(t: number): void {
    // Deflated descending diminished sigh (Eb4 -> C4 -> A3)
    const notes = [63, 60, 57];
    notes.forEach((midi, idx) => {
      this.playTone({
        type: 'sawtooth',
        freqStart: midiToFreq(midi),
        freqEnd: midiToFreq(midi) * 0.96,
        startTime: t + idx * 0.13,
        duration: 0.26,
        attack: 0.025,
        peakGain: 0.17,
        filterFreq: 720,
        reverbSend: 0.42,
      });
    });
  }

  private playLuckGood(t: number): void {
    // Whimsical shimmering Lydian sparkle cascade
    const notes = [74, 78, 80, 81, 86, 90, 93];
    notes.forEach((midi, idx) => {
      this.playBell(
        t + idx * 0.044,
        midiToFreq(midi),
        0.48,
        0.15,
        -0.42 + idx * 0.14,
        0.65
      );
    });
  }

  private playSiegeCatapult(t: number): void {
    // Rope release twang
    this.playTone({
      type: 'triangle',
      freqStart: 190,
      freqEnd: 88,
      startTime: t,
      duration: 0.12,
      attack: 0.004,
      peakGain: 0.22,
    });
    // Heavy stone whistling arc
    this.playNoise({
      buffer: 'pink',
      startTime: t + 0.04,
      duration: 0.22,
      attack: 0.03,
      peakGain: 0.22,
      filterType: 'bandpass',
      freqStart: 680,
      freqEnd: 260,
      q: 1.6,
    });
    // Massive earth-shaking impact boom + crumbling rubble
    const impact = t + 0.22;
    this.playTone({
      type: 'sine',
      freqStart: 120,
      freqEnd: 28,
      startTime: impact,
      duration: 0.56,
      attack: 0.004,
      peakGain: 0.5,
    });
    this.playNoise({
      buffer: 'pink',
      startTime: impact,
      duration: 0.62,
      attack: 0.005,
      peakGain: 0.42,
      filterType: 'lowpass',
      freqStart: 1600,
      freqEnd: 180,
      reverbSend: 0.45,
    });
    // Falling stone debris clacks
    [0.14, 0.24, 0.33].forEach((delay, idx) => {
      this.playNoise({
        buffer: 'white',
        startTime: impact + delay,
        duration: 0.05,
        attack: 0.002,
        peakGain: 0.14 - idx * 0.03,
        filterType: 'bandpass',
        freqStart: 1200 + idx * 350,
        q: 2.2,
        pan: (idx - 1) * 0.35,
      });
    });
  }

  private playCombatStart(t: number): void {
    // Timpani strike + dramatic war horn fifth (D3 -> A3)
    this.playTone({
      type: 'sine',
      freqStart: 130,
      freqEnd: 58,
      startTime: t,
      duration: 0.38,
      attack: 0.004,
      peakGain: 0.42,
      reverbSend: 0.35,
    });
    this.playNoise({
      buffer: 'white',
      startTime: t,
      duration: 0.12,
      attack: 0.002,
      peakGain: 0.24,
      filterType: 'bandpass',
      freqStart: 780,
      q: 1.1,
    });
    this.playBrassNote(t + 0.04, midiToFreq(50), 0.28, 0.24, -0.15, 0.5);
    this.playBrassNote(t + 0.26, midiToFreq(57), 0.54, 0.28, 0.1, 0.58);
    this.playBrassNote(t + 0.26, midiToFreq(62), 0.54, 0.18, -0.1, 0.55);
  }

  private playCombatWin(t: number): void {
    // Triumphant brass + harp stinger (D4 -> F#4 -> A4 -> D5)
    const brassNotes = [
      { midi: 62, offset: 0, dur: 0.16 },
      { midi: 66, offset: 0.13, dur: 0.16 },
      { midi: 69, offset: 0.26, dur: 0.18 },
      { midi: 74, offset: 0.4, dur: 0.72 },
    ];
    for (const n of brassNotes) {
      this.playBrassNote(t + n.offset, midiToFreq(n.midi), n.dur, 0.24, 0, 0.52);
    }
    this.playBrassNote(t + 0.4, midiToFreq(66), 0.72, 0.16, -0.25, 0.5);
    this.playBrassNote(t + 0.4, midiToFreq(69), 0.72, 0.16, 0.25, 0.5);
    [74, 78, 81, 86].forEach((midi, idx) => {
      this.playBell(t + 0.4 + idx * 0.05, midiToFreq(midi), 0.7, 0.13, -0.3 + idx * 0.2, 0.6);
    });
  }

  private playCombatLose(t: number): void {
    // Somber minor descent (D4 -> C4 -> Bb3 -> A3)
    const notes = [
      { midi: 62, offset: 0, dur: 0.28 },
      { midi: 60, offset: 0.24, dur: 0.28 },
      { midi: 58, offset: 0.48, dur: 0.3 },
      { midi: 57, offset: 0.74, dur: 0.72 },
    ];
    for (const n of notes) {
      this.playTone({
        type: 'sawtooth',
        freqStart: midiToFreq(n.midi),
        startTime: t + n.offset,
        duration: n.dur,
        attack: 0.045,
        peakGain: 0.16,
        filterFreq: 860,
        reverbSend: 0.58,
      });
      this.playTone({
        type: 'triangle',
        freqStart: midiToFreq(n.midi - 12),
        startTime: t + n.offset,
        duration: n.dur,
        attack: 0.05,
        peakGain: 0.14,
        filterFreq: 480,
        reverbSend: 0.48,
      });
    }
  }

  private playPortal(t: number): void {
    // Ethereal swirling monolith vortex
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.65,
      attack: 0.14,
      peakGain: 0.2,
      filterType: 'bandpass',
      freqStart: 280,
      freqEnd: 2400,
      q: 4.5,
      pan: -0.25,
      reverbSend: 0.65,
    });
    this.playTone({
      type: 'sine',
      freqStart: 260,
      freqEnd: 780,
      startTime: t,
      duration: 0.55,
      attack: 0.08,
      peakGain: 0.17,
      pan: -0.3,
      reverbSend: 0.65,
    });
    this.playTone({
      type: 'sine',
      freqStart: 264,
      freqEnd: 792,
      startTime: t + 0.03,
      duration: 0.55,
      attack: 0.08,
      peakGain: 0.16,
      pan: 0.3,
      reverbSend: 0.65,
    });
    [76, 83, 88].forEach((midi, idx) => {
      this.playBell(t + 0.16 + idx * 0.075, midiToFreq(midi), 0.6, 0.11, (idx - 1) * 0.3, 0.7);
    });
  }

  private playDigGrail(t: number): void {
    // Earthy shovel plunge + dirt scoop + resonant golden underground hum
    this.playNoise({
      buffer: 'pink',
      startTime: t,
      duration: 0.16,
      attack: 0.008,
      peakGain: 0.28,
      filterType: 'bandpass',
      freqStart: 920,
      freqEnd: 340,
      q: 1.5,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 140,
      freqEnd: 58,
      startTime: t,
      duration: 0.14,
      attack: 0.004,
      peakGain: 0.26,
    });
    // Soil toss
    this.playNoise({
      buffer: 'white',
      startTime: t + 0.14,
      duration: 0.18,
      attack: 0.02,
      peakGain: 0.15,
      filterType: 'bandpass',
      freqStart: 1650,
      freqEnd: 620,
      q: 1.2,
      pan: 0.2,
    });
    // Subtle mysterious golden resonance
    [62, 69, 74].forEach((midi, idx) => {
      this.playBell(t + 0.2 + idx * 0.06, midiToFreq(midi), 0.58, 0.11, (idx - 1) * 0.2, 0.6);
    });
  }

  private playError(t: number): void {
    // Gentle non-jarring wooden muted double-thud
    this.playTone({
      type: 'triangle',
      freqStart: 220,
      freqEnd: 165,
      startTime: t,
      duration: 0.09,
      attack: 0.004,
      peakGain: 0.22,
      filterFreq: 750,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 175,
      freqEnd: 120,
      startTime: t + 0.095,
      duration: 0.13,
      attack: 0.004,
      peakGain: 0.22,
      filterFreq: 680,
    });
  }
}
