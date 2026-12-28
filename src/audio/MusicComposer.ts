import type { MusicMood } from './types';
import { InstrumentRack } from './instruments';
import {
  MOOD_SCORES,
  type ComposedBar,
  type ComposedNote,
  type MoodScore,
  type SectionId,
  type SuiteSection,
} from './suites';
import {
  clamp,
  createStereoPanner,
  getSharedBuffers,
  isMobileDevice,
  randRange,
  safeDisconnect,
  safeStop,
  type SharedAudioBuffers,
} from './synthUtils';

const DEFAULT_CROSSFADE_SEC = 1.6;
const SCHEDULER_TICK_MS = 45;

interface SharedEffectsBus {
  warmReverbInput: AudioNode;
  cathedralReverbInput: AudioNode;
  delayInput: AudioNode;
}

class SharedEffectsRack implements SharedEffectsBus {
  public readonly warmReverbInput: GainNode;
  public readonly cathedralReverbInput: GainNode;
  public readonly delayInput: GainNode;

  private readonly warmReverb: ConvolverNode;
  private readonly cathedralReverb: ConvolverNode;
  private readonly delayL: DelayNode;
  private readonly delayR: DelayNode;
  private readonly delayFilterL: BiquadFilterNode;
  private readonly delayFilterR: BiquadFilterNode;
  private readonly delayFeedback: GainNode;
  private readonly delayPanL: AudioNode;
  private readonly delayPanR: AudioNode;
  private readonly delayOut: GainNode;

  constructor(ctx: AudioContext, destination: AudioNode, buffers: SharedAudioBuffers) {
    const now = ctx.currentTime;

    // One shared warm hall convolver across all MoodChannels
    this.warmReverbInput = ctx.createGain();
    this.warmReverbInput.gain.value = 1.0;
    this.warmReverb = ctx.createConvolver();
    this.warmReverb.buffer = buffers.warmReverbImpulse;
    this.warmReverbInput.connect(this.warmReverb);
    this.warmReverb.connect(destination);

    // One shared cathedral convolver across all MoodChannels
    this.cathedralReverbInput = ctx.createGain();
    this.cathedralReverbInput.gain.value = 1.0;
    this.cathedralReverb = ctx.createConvolver();
    this.cathedralReverb.buffer = buffers.cathedralReverbImpulse;
    this.cathedralReverbInput.connect(this.cathedralReverb);
    this.cathedralReverb.connect(destination);

    // One shared stereo ping-pong delay across all MoodChannels
    this.delayInput = ctx.createGain();
    this.delayInput.gain.value = 1.0;
    this.delayL = ctx.createDelay(1.5);
    this.delayL.delayTime.setValueAtTime(0.375, now);
    this.delayR = ctx.createDelay(1.5);
    this.delayR.delayTime.setValueAtTime(0.25, now);

    this.delayFilterL = ctx.createBiquadFilter();
    this.delayFilterL.type = 'lowpass';
    this.delayFilterL.frequency.setValueAtTime(2200, now);

    this.delayFilterR = ctx.createBiquadFilter();
    this.delayFilterR.type = 'lowpass';
    this.delayFilterR.frequency.setValueAtTime(1900, now);

    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.22;

    this.delayPanL = createStereoPanner(ctx, -0.52);
    this.delayPanR = createStereoPanner(ctx, 0.52);
    this.delayOut = ctx.createGain();
    this.delayOut.gain.value = 1.0;

    this.delayInput.connect(this.delayL);
    this.delayL.connect(this.delayFilterL);
    this.delayFilterL.connect(this.delayPanL);
    this.delayPanL.connect(this.delayOut);
    this.delayFilterL.connect(this.delayR);
    this.delayR.connect(this.delayFilterR);
    this.delayFilterR.connect(this.delayPanR);
    this.delayPanR.connect(this.delayOut);
    this.delayFilterR.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayL);
    this.delayOut.connect(destination);
  }

  public syncDelayTempo(ctx: AudioContext, bpm: number): void {
    const beatSec = 60 / Math.max(40, bpm);
    const dottedEighth = clamp(beatSec * 0.75, 0.18, 0.9);
    const eighth = clamp(beatSec * 0.5, 0.14, 0.75);
    const now = ctx.currentTime;
    this.delayL.delayTime.setValueAtTime(dottedEighth, now);
    this.delayR.delayTime.setValueAtTime(eighth, now);
  }

  public dispose(): void {
    safeDisconnect(this.warmReverbInput);
    safeDisconnect(this.warmReverb);
    safeDisconnect(this.cathedralReverbInput);
    safeDisconnect(this.cathedralReverb);
    safeDisconnect(this.delayInput);
    safeDisconnect(this.delayL);
    safeDisconnect(this.delayR);
    safeDisconnect(this.delayFilterL);
    safeDisconnect(this.delayFilterR);
    safeDisconnect(this.delayFeedback);
    safeDisconnect(this.delayPanL);
    safeDisconnect(this.delayPanR);
    safeDisconnect(this.delayOut);
  }
}

class MoodChannel {
  public readonly mood: MusicMood;
  private readonly ctx: AudioContext;
  private readonly score: MoodScore;
  private readonly mobile: boolean;
  private readonly scheduleAheadSec: number;
  private readonly instruments: InstrumentRack;

  private readonly channelGain: GainNode;
  private readonly dryInput: GainNode;
  private readonly lowShelf: BiquadFilterNode;
  private readonly tapeSaturator: WaveShaperNode | null;
  private readonly silkFilter: BiquadFilterNode;
  private readonly wobbleDelay: DelayNode | null;
  private readonly wobbleLfo: OscillatorNode | null;
  private readonly wobbleLfoGain: GainNode | null;

  // Lightweight per-channel send trims routed into shared MusicComposer FX buses
  private readonly reverbSendTrim: GainNode;
  private readonly delaySendTrim: GainNode;

  private timerId: ReturnType<typeof setInterval> | null = null;
  private cleanupTimeoutId: ReturnType<typeof setTimeout> | null = null;

  private currentSectionId: SectionId = 'A';
  private barIndex = 0;
  private stepInBar = 0;
  private nextStepTime = 0;
  private cycleCount = 0;
  private lastLeadMidi: number | undefined = undefined;
  private disposed = false;

  constructor(
    ctx: AudioContext,
    destination: AudioNode,
    score: MoodScore,
    buffers: SharedAudioBuffers,
    fxBus: SharedEffectsBus,
    mobile: boolean
  ) {
    this.ctx = ctx;
    this.score = score;
    this.mood = score.mood;
    this.mobile = mobile;
    this.scheduleAheadSec = mobile ? 0.45 : 0.34;

    const now = ctx.currentTime;

    // Master channel crossfade gain
    this.channelGain = ctx.createGain();
    this.channelGain.gain.setValueAtTime(0.0001, now);
    this.channelGain.connect(destination);

    // Dry bus: warm low-shelf -> optional tape saturation (desktop) -> silk low-pass -> gentle analog pitch drift (desktop)
    this.dryInput = ctx.createGain();
    this.dryInput.gain.value = 0.9;

    this.lowShelf = ctx.createBiquadFilter();
    this.lowShelf.type = 'lowshelf';
    this.lowShelf.frequency.setValueAtTime(160, now);
    this.lowShelf.gain.setValueAtTime(1.8, now);

    this.silkFilter = ctx.createBiquadFilter();
    this.silkFilter.type = 'lowpass';
    this.silkFilter.frequency.setValueAtTime(
      Math.max(score.silkCutoffHz, 6400),
      now
    );
    this.silkFilter.Q.setValueAtTime(0.62, now);

    this.dryInput.connect(this.lowShelf);

    const useAnalogChain = !mobile && (score.wobbleDepthSec > 0.00001 || score.vinylGain > 0);
    if (useAnalogChain) {
      this.tapeSaturator = ctx.createWaveShaper();
      this.tapeSaturator.curve = buffers.tapeCurve;
      this.tapeSaturator.oversample = 'none';
      this.lowShelf.connect(this.tapeSaturator);
      this.tapeSaturator.connect(this.silkFilter);

      if (score.wobbleDepthSec > 0.00001) {
        this.wobbleDelay = ctx.createDelay(0.1);
        this.wobbleDelay.delayTime.setValueAtTime(0.008, now);

        this.wobbleLfo = ctx.createOscillator();
        this.wobbleLfo.type = 'sine';
        this.wobbleLfo.frequency.setValueAtTime(score.wobbleRateHz, now);

        this.wobbleLfoGain = ctx.createGain();
        this.wobbleLfoGain.gain.setValueAtTime(
          Math.min(score.wobbleDepthSec, 0.00045),
          now
        );

        this.wobbleLfo.connect(this.wobbleLfoGain);
        this.wobbleLfoGain.connect(this.wobbleDelay.delayTime);
        this.wobbleLfo.start(now);

        this.silkFilter.connect(this.wobbleDelay);
        this.wobbleDelay.connect(this.channelGain);
      } else {
        this.wobbleDelay = null;
        this.wobbleLfo = null;
        this.wobbleLfoGain = null;
        this.silkFilter.connect(this.channelGain);
      }
    } else {
      // Pure orchestral signal path (no tape saturation / wobble pitch drift)
      this.tapeSaturator = null;
      this.wobbleDelay = null;
      this.wobbleLfo = null;
      this.wobbleLfoGain = null;
      this.lowShelf.connect(this.silkFilter);
      this.silkFilter.connect(this.channelGain);
    }

    // Route sends into the shared MusicComposer convolvers & delay bus
    this.reverbSendTrim = ctx.createGain();
    this.reverbSendTrim.gain.value = clamp(score.reverbMix * (mobile ? 0.85 : 1.0), 0.1, 0.85);
    this.reverbSendTrim.connect(
      score.reverbStyle === 'cathedral'
        ? fxBus.cathedralReverbInput
        : fxBus.warmReverbInput
    );

    this.delaySendTrim = ctx.createGain();
    this.delaySendTrim.gain.value = clamp(score.delayMix * (mobile ? 0.72 : 1.0), 0.04, 0.6);
    this.delaySendTrim.connect(fxBus.delayInput);

    // Voice-budgeted, click-free instrument rack
    this.instruments = new InstrumentRack(ctx, {
      dryInput: this.dryInput,
      reverbSend: this.reverbSendTrim,
      delaySend: this.delaySendTrim,
    });
  }

  public start(fadeInSec: number): void {
    if (this.disposed) return;

    const now = this.ctx.currentTime;
    const rampSec = clamp(fadeInSec, 0.15, 3.0);

    this.channelGain.gain.cancelScheduledValues(now);
    this.channelGain.gain.setValueAtTime(0.0001, now);
    this.channelGain.gain.linearRampToValueAtTime(1.0, now + rampSec);

    this.reverbSendTrim.gain.cancelScheduledValues(now);
    this.reverbSendTrim.gain.setValueAtTime(0.0001, now);
    this.reverbSendTrim.gain.linearRampToValueAtTime(
      clamp(this.score.reverbMix * (this.mobile ? 0.85 : 1.0), 0.1, 0.85),
      now + rampSec
    );

    this.delaySendTrim.gain.cancelScheduledValues(now);
    this.delaySendTrim.gain.setValueAtTime(0.0001, now);
    this.delaySendTrim.gain.linearRampToValueAtTime(
      clamp(this.score.delayMix * (this.mobile ? 0.72 : 1.0), 0.04, 0.6),
      now + rampSec
    );

    this.nextStepTime = now + 0.06;
    this.scheduleLoop();
    this.timerId = setInterval(() => this.scheduleLoop(), SCHEDULER_TICK_MS);
  }

  public fadeOutAndDispose(fadeOutSec: number, onDisposed?: () => void): void {
    if (this.disposed) return;

    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }

    const now = this.ctx.currentTime;
    const rampSec = clamp(fadeOutSec, 0.15, 3.5);
    const currentGain = Math.max(0.0001, this.channelGain.gain.value);

    this.channelGain.gain.cancelScheduledValues(now);
    this.channelGain.gain.setValueAtTime(currentGain, now);
    this.channelGain.gain.linearRampToValueAtTime(0.0001, now + rampSec);

    this.reverbSendTrim.gain.cancelScheduledValues(now);
    this.reverbSendTrim.gain.setValueAtTime(
      Math.max(0.0001, this.reverbSendTrim.gain.value),
      now
    );
    this.reverbSendTrim.gain.linearRampToValueAtTime(0.0001, now + rampSec);

    this.delaySendTrim.gain.cancelScheduledValues(now);
    this.delaySendTrim.gain.setValueAtTime(
      Math.max(0.0001, this.delaySendTrim.gain.value),
      now
    );
    this.delaySendTrim.gain.linearRampToValueAtTime(0.0001, now + rampSec);

    const cleanupDelayMs = Math.ceil((rampSec + 0.35) * 1000);
    this.cleanupTimeoutId = setTimeout(() => {
      this.disposeNow();
      onDisposed?.();
    }, cleanupDelayMs);
  }

  public disposeNow(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.cleanupTimeoutId !== null) {
      clearTimeout(this.cleanupTimeoutId);
      this.cleanupTimeoutId = null;
    }

    safeStop(this.wobbleLfo);
    safeDisconnect(this.wobbleLfo);
    safeDisconnect(this.wobbleLfoGain);
    safeDisconnect(this.wobbleDelay);
    safeDisconnect(this.silkFilter);
    safeDisconnect(this.tapeSaturator);
    safeDisconnect(this.lowShelf);
    safeDisconnect(this.dryInput);
    safeDisconnect(this.reverbSendTrim);
    safeDisconnect(this.delaySendTrim);
    safeDisconnect(this.channelGain);
  }

  // --- High-Precision Lookahead Suite Scheduler ---

  private get eighthNoteSec(): number {
    return 60 / this.score.bpm / 2;
  }

  private get stepsPerBar(): number {
    return this.score.beatsPerBar * 2;
  }

  /** Expressive dynamic arch (crescendo toward bar 5–6, gentle resolution at bar 8) */
  private get phraseDynamic(): number {
    const section = this.score.sections[this.currentSectionId];
    const len = Math.max(1, section.bars.length);
    const pos = this.barIndex / Math.max(1, len - 1);
    const arch = 0.88 + 0.2 * Math.sin(pos * Math.PI);
    return arch;
  }

  private scheduleLoop(): void {
    if (this.disposed || this.ctx.state !== 'running') return;

    // Prevent burst of stacked notes when returning from a backgrounded mobile tab
    if (this.nextStepTime < this.ctx.currentTime - 0.35) {
      this.nextStepTime = this.ctx.currentTime + 0.04;
    }

    const horizon = this.ctx.currentTime + this.scheduleAheadSec;
    while (this.nextStepTime < horizon) {
      const isOffbeat = this.stepInBar % 2 === 1;
      const swingOffset = isOffbeat ? this.eighthNoteSec * this.score.swing : 0;
      const humanize = randRange(-0.003, 0.003);
      // Always clamp strictly ahead of currentTime to avoid late-note pops on mobile frame drops
      const stepTime = Math.max(
        this.ctx.currentTime + 0.025,
        this.nextStepTime + swingOffset + humanize
      );

      this.scheduleStep(stepTime, this.stepInBar);

      this.nextStepTime += this.eighthNoteSec;
      this.stepInBar += 1;

      if (this.stepInBar >= this.stepsPerBar) {
        this.stepInBar = 0;
        this.advanceBar();
      }
    }
  }

  private advanceBar(): void {
    const section = this.score.sections[this.currentSectionId];
    this.barIndex += 1;
    if (this.barIndex >= section.bars.length) {
      this.barIndex = 0;
      const prevId = this.currentSectionId;
      this.currentSectionId = section.nextSection;
      this.lastLeadMidi = undefined;
      if (prevId === 'D') {
        this.cycleCount += 1;
      }
    }
  }

  private scheduleStep(t: number, step: number): void {
    const section = this.score.sections[this.currentSectionId];
    const bar = section.bars[this.barIndex] ?? section.bars[0];
    if (!bar) return;

    const eighth = this.eighthNoteSec;
    const barDur = eighth * this.stepsPerBar;
    const dyn = this.phraseDynamic;

    // 1. Harmonic Pads & Optional Glissando Sweep on beat 1
    if (step === 0) {
      this.scheduleBarPad(t, bar, section, barDur, dyn);
      if (bar.glissando) {
        this.scheduleGlissando(t, bar);
      }
    }

    // 2. Woody Bass & Accompaniment Arpeggios / Ostinatos
    this.scheduleAccompaniment(t, step, bar, section, eighth, dyn);

    // 3. Composed Singing Lead Melody
    if (section.leadVoice !== 'none' && bar.melody) {
      for (const note of bar.melody) {
        if (note[0] === step) {
          this.scheduleLeadNote(t, note, section, eighth, dyn);
        }
      }
    }

    // 4. Composed Counter-Melody / Answer Phrases
    if (section.counterVoice !== 'none' && bar.counter) {
      for (const note of bar.counter) {
        if (note[0] === step) {
          this.scheduleCounterNote(t, note, section, eighth, dyn);
        }
      }
    }

    // 5. Ornamental shimmer note on odd repeat cycles at bar cadence (keeps loops fresh!)
    if (
      this.cycleCount % 2 === 1 &&
      step === this.stepsPerBar - 1 &&
      (this.barIndex % 4 === 3) &&
      bar.voicing.length >= 3 &&
      section.id !== 'D'
    ) {
      const ornamentMidi = (bar.voicing[bar.voicing.length - 1] ?? 69) + 12;
      this.instruments.playCelestaMusicBox(
        t,
        ornamentMidi,
        eighth * 2.8,
        0.042 * dyn,
        0.32,
        'accomp'
      );
    }

    // 6. Warm Musical Percussion
    if (section.drums !== 'none') {
      this.scheduleDrums(t, step, section.drums, dyn);
    }
  }

  private scheduleBarPad(
    t: number,
    bar: ComposedBar,
    section: SuiteSection,
    barDur: number,
    dyn: number
  ): void {
    const intensity = section.padIntensity * dyn;
    const isDark = this.score.reverbStyle === 'cathedral';

    switch (section.padVoice) {
      case 'rhodes':
        this.instruments.playWarmRhodes(t, bar.voicing, barDur * 1.04, 0.125 * intensity);
        break;
      case 'strings':
        this.instruments.playChamberStrings(
          t,
          bar.voicing.slice(0, 4),
          barDur * 1.12,
          0.095 * intensity,
          isDark
        );
        break;
      case 'organ':
        this.instruments.playCathedralOrgan(
          t,
          bar.voicing.slice(0, 4),
          barDur * 1.14,
          0.105 * intensity
        );
        break;
      case 'rhodes_strings':
        this.instruments.playWarmRhodes(t, bar.voicing, barDur * 1.02, 0.105 * intensity);
        this.instruments.playChamberStrings(
          t,
          [bar.bass + 12, bar.voicing[0] ?? 50, bar.voicing[2] ?? 62],
          barDur * 1.14,
          0.075 * intensity,
          false
        );
        break;
      case 'organ_strings':
        this.instruments.playCathedralOrgan(
          t,
          bar.voicing.slice(0, 3),
          barDur * 1.12,
          0.08 * intensity
        );
        this.instruments.playChamberStrings(
          t,
          bar.voicing.slice(1, 4),
          barDur * 1.14,
          0.072 * intensity,
          true
        );
        break;
      case 'choir':
        this.instruments.playOrchestralChoir(
          t,
          bar.voicing.slice(0, 4),
          barDur * 1.16,
          0.11 * intensity
        );
        break;
      case 'choir_strings':
        this.instruments.playOrchestralChoir(
          t,
          bar.voicing.slice(0, 3),
          barDur * 1.16,
          0.082 * intensity
        );
        this.instruments.playChamberStrings(
          t,
          bar.voicing.slice(1, 4),
          barDur * 1.14,
          0.074 * intensity,
          false
        );
        break;
      case 'organ_choir':
        this.instruments.playCathedralOrgan(
          t,
          bar.voicing.slice(0, 3),
          barDur * 1.14,
          0.078 * intensity
        );
        this.instruments.playOrchestralChoir(
          t,
          bar.voicing.slice(1, 4),
          barDur * 1.16,
          0.075 * intensity
        );
        break;
      case 'none':
        break;
    }
  }

  private scheduleGlissando(t: number, bar: ComposedBar): void {
    const sweep = this.mobile
      ? bar.voicing.slice(0, 4)
      : [
          ...bar.voicing,
          (bar.voicing[0] ?? 50) + 12,
          (bar.voicing[2] ?? 62) + 12,
        ];
    sweep.forEach((midi, idx) => {
      this.instruments.playPluckedHarp(
        t + idx * 0.044,
        midi,
        1.7,
        0.07,
        -0.4 + idx * 0.15,
        'accomp'
      );
    });
  }

  private scheduleAccompaniment(
    t: number,
    step: number,
    bar: ComposedBar,
    section: SuiteSection,
    eighth: number,
    dyn: number
  ): void {
    const v = bar.voicing;
    if (v.length === 0) return;

    // Gentle acoustic bass foundation
    if (step === 0) {
      this.instruments.playPizzicatoBass(
        t,
        bar.bass,
        eighth * (this.score.beatsPerBar === 3 ? 3.5 : 4.0),
        (section.id === 'D' ? 0.135 : 0.2) * dyn
      );
    } else if (
      this.score.beatsPerBar === 4 &&
      step === 4 &&
      section.id !== 'D' &&
      section.accompaniment !== 'harpsi_ostinato' &&
      section.accompaniment !== 'dark_ostinato'
    ) {
      this.instruments.playPizzicatoBass(
        t,
        bar.bassAlt ?? bar.bass + 7,
        eighth * 2.8,
        0.145 * dyn
      );
    }

    const arpIdx = (step + (this.barIndex % 2)) % v.length;
    const arpMidi = v[arpIdx] ?? v[0] ?? 60;
    const stereo = ((step % 4) - 1.5) * 0.24;

    switch (section.accompaniment) {
      case 'harp_arp': {
        const dense = section.id !== 'D' && !this.mobile;
        if (step % 2 === 0 || (dense && (step === 3 || step === 7))) {
          const octaveLift = step >= 4 ? 12 : 0;
          this.instruments.playPluckedHarp(
            t,
            arpMidi + octaveLift,
            eighth * 4.4,
            (section.id === 'D' ? 0.064 : 0.074) * dyn,
            stereo,
            'accomp'
          );
        }
        break;
      }

      case 'lute_arp': {
        const pattern = [0, 2, 1, 3, 2, 4, 3, 1];
        const idx = (pattern[step % pattern.length] ?? 0) % v.length;
        const noteMidi = v[idx] ?? arpMidi;
        if (section.id === 'D') {
          if (step === 0 || step === 3 || step === 6) {
            this.instruments.playMedievalLute(t, noteMidi, eighth * 3.2, 0.07 * dyn, stereo);
          }
        } else {
          const useHarpsi = section.id === 'C' && this.cycleCount % 2 === 1 && step % 2 === 1;
          if (useHarpsi) {
            this.instruments.playBaroqueHarpsichord(t, noteMidi + 12, eighth * 2.0, 0.045 * dyn, stereo);
          } else {
            this.instruments.playMedievalLute(
              t,
              noteMidi,
              eighth * 2.6,
              (step % 2 === 0 ? 0.084 : 0.058) * dyn,
              stereo
            );
          }
        }
        break;
      }

      case 'celesta_arp': {
        if (step % 2 === 0 || (!this.mobile && (step === 3 || step === 7))) {
          this.instruments.playCelestaMusicBox(
            t,
            arpMidi + 12,
            eighth * 4.4,
            (step === 0 ? 0.064 : 0.048) * dyn,
            stereo,
            'accomp'
          );
        }
        break;
      }

      case 'waltz_castle': {
        if (step === 2 || step === 4) {
          const n1 = v[1] ?? 60;
          const n2 = v[2] ?? 64;
          this.instruments.playMedievalLute(t, n1, eighth * 2.2, 0.074 * dyn, -0.22);
          this.instruments.playPluckedHarp(t + 0.012, n2, eighth * 2.6, 0.064 * dyn, 0.22);
        } else if (!this.mobile && (step === 1 || step === 3 || step === 5)) {
          const shimmer = v[(step + 1) % v.length] ?? 64;
          this.instruments.playBaroqueHarpsichord(t, shimmer + 12, eighth * 1.4, 0.034 * dyn, stereo);
        }
        break;
      }

      case 'waltz_necro': {
        if (step === 2 || step === 4) {
          const n1 = v[1] ?? 55;
          const n2 = v[2] ?? 60;
          this.instruments.playPluckedHarp(t, n1, eighth * 2.8, 0.064 * dyn, -0.26);
          this.instruments.playCelestaMusicBox(
            t + 0.014,
            n2 + 12,
            eighth * 3.4,
            0.042 * dyn,
            0.26,
            'accomp'
          );
        } else if (step === 5) {
          const leadIn = v[v.length - 1] ?? 63;
          this.instruments.playPluckedHarp(t, leadIn, eighth * 2.0, 0.042 * dyn, 0.15);
        }
        break;
      }

      case 'harpsi_ostinato': {
        if (step === 0 || step === 4) {
          this.instruments.playPizzicatoBass(t, bar.bass, eighth * 1.6, 0.21 * dyn);
        } else if (step === 3 || step === 6) {
          this.instruments.playPizzicatoBass(t, bar.bass + 7, eighth * 1.1, 0.145 * dyn);
        }
        this.instruments.playBaroqueHarpsichord(
          t,
          arpMidi,
          eighth * 0.95,
          (step % 2 === 0 ? 0.072 : 0.048) * dyn,
          step % 2 === 0 ? -0.3 : 0.3
        );
        break;
      }

      case 'dark_ostinato': {
        if (step % 2 === 0) {
          const bassPitch = step === 6 ? bar.bass + 1 : bar.bass;
          this.instruments.playPizzicatoBass(
            t,
            bassPitch,
            eighth * 1.45,
            (step === 0 ? 0.23 : 0.17) * dyn
          );
        }
        if (step % 2 === 1) {
          this.instruments.playCelestaMusicBox(
            t,
            arpMidi + 12,
            eighth * 2.2,
            0.05 * dyn,
            stereo,
            'accomp'
          );
        }
        break;
      }

      case 'sparse_bells': {
        if (step === 0 || step === 5) {
          this.instruments.playCelestaMusicBox(
            t,
            arpMidi + 12,
            eighth * 5.0,
            0.04 * dyn,
            stereo,
            'accomp'
          );
        }
        break;
      }

      case 'none':
        break;
    }
  }

  private scheduleLeadNote(
    t: number,
    note: ComposedNote,
    section: SuiteSection,
    eighth: number,
    dyn: number
  ): void {
    const [, rawMidi, durEighths, velRaw, legato] = note;
    const dur = Math.max(0.14, durEighths * eighth * 0.96);
    const vel = (velRaw ?? 0.92) * dyn * randRange(0.96, 1.03);
    const prevMidi = legato ? this.lastLeadMidi : undefined;
    this.lastLeadMidi = rawMidi;

    const cycleOctaveLift =
      this.cycleCount > 0 && this.cycleCount % 2 === 1 && section.id === 'C' && rawMidi < 72
        ? 12
        : 0;
    const midi = rawMidi + cycleOctaveLift;

    switch (section.leadVoice) {
      case 'flute':
        this.instruments.playLyricalFlute(t, midi, dur, vel * 0.165, 0.08, prevMidi);
        break;

      case 'cello':
        this.instruments.playBowedCello(t, midi, dur * 1.08, vel * 0.185, -0.08, prevMidi);
        break;

      case 'celesta':
        this.instruments.playCelestaMusicBox(t, midi, dur * 1.85, vel * 0.135, 0.06, 'lead');
        break;

      case 'horn':
        this.instruments.playFrenchHorn(t, midi, dur * 1.04, vel * 0.17, -0.06, prevMidi);
        break;

      case 'horn_flute':
        this.instruments.playFrenchHorn(
          t,
          midi > 72 ? midi - 12 : midi,
          dur * 1.02,
          vel * 0.125,
          -0.16,
          prevMidi !== undefined ? (prevMidi > 72 ? prevMidi - 12 : prevMidi) : undefined
        );
        this.instruments.playLyricalFlute(
          t,
          midi < 67 ? midi + 12 : midi,
          dur * 1.04,
          vel * 0.13,
          0.18,
          prevMidi !== undefined ? (prevMidi < 67 ? prevMidi + 12 : prevMidi) : undefined
        );
        break;

      case 'cello_horn':
        this.instruments.playBowedCello(t, midi, dur * 1.06, vel * 0.145, -0.18, prevMidi);
        this.instruments.playFrenchHorn(
          t,
          midi < 55 ? midi + 12 : midi,
          dur * 1.02,
          vel * 0.115,
          0.16,
          prevMidi
        );
        break;

      case 'oboe':
        this.instruments.playOrchestralOboe(t, midi, dur * 1.04, vel * 0.16, 0.08, prevMidi);
        break;

      case 'none':
        break;
    }
  }

  private scheduleCounterNote(
    t: number,
    note: ComposedNote,
    section: SuiteSection,
    eighth: number,
    dyn: number
  ): void {
    const [, rawMidi, durEighths, velRaw] = note;
    // Shift counter-melody delicately by an octave on repeat passes for extra variety
    const midi =
      this.cycleCount % 2 === 1 && section.id === 'B' && rawMidi < 74
        ? rawMidi + 12
        : rawMidi;
    const dur = Math.max(0.18, durEighths * eighth * 0.96);
    const vel = (velRaw ?? 0.72) * dyn * randRange(0.96, 1.03);

    switch (section.counterVoice) {
      case 'harp':
        this.instruments.playPluckedHarp(t, midi, dur * 1.6, vel * 0.12, -0.24, 'harmony');
        break;
      case 'lute':
        this.instruments.playMedievalLute(t, midi, dur * 1.3, vel * 0.115, 0.24, 'harmony');
        break;
      case 'celesta':
        this.instruments.playCelestaMusicBox(t, midi, dur * 1.85, vel * 0.105, 0.28, 'harmony');
        break;
      case 'cello':
        this.instruments.playBowedCello(t, midi, dur * 1.08, vel * 0.135, -0.26);
        break;
      case 'strings':
        this.instruments.playChamberStrings(t, [midi], dur * 1.1, vel * 0.115, false);
        break;
      case 'harpsichord':
        this.instruments.playBaroqueHarpsichord(t, midi, dur * 1.2, vel * 0.095, 0.22, 'harmony');
        break;
      case 'none':
        break;
    }
  }

  private scheduleDrums(
    t: number,
    step: number,
    groove: SuiteSection['drums'],
    dyn: number
  ): void {
    switch (groove) {
      case 'lofi_pastoral':
        if (step === 0 || step === 5) {
          this.instruments.playPercussion(t, 'frame_drum', (step === 0 ? 0.18 : 0.105) * dyn);
        }
        if (step === 4) {
          this.instruments.playPercussion(t, 'brush_snare', 0.105 * dyn);
        }
        if (step % 2 === 0) {
          this.instruments.playPercussion(t, 'shaker', 0.044 * dyn);
        }
        break;

      case 'waltz_castle':
        if (step === 0) {
          this.instruments.playPercussion(t, 'frame_drum', 0.135 * dyn);
        } else if (step === 2 || step === 4) {
          this.instruments.playPercussion(t, 'tambourine', (step === 2 ? 0.07 : 0.048) * dyn);
        }
        break;

      case 'waltz_necro':
        if (step === 0) {
          this.instruments.playPercussion(t, 'timpani', 0.115 * dyn);
        } else if (step === 4) {
          this.instruments.playPercussion(t, 'brush_snare', 0.06 * dyn);
        }
        break;

      case 'gothic_pulse':
        if (step === 0) {
          this.instruments.playPercussion(t, 'timpani', 0.15 * dyn);
        } else if (step === 4) {
          this.instruments.playPercussion(t, 'brush_snare', 0.072 * dyn);
        }
        break;

      case 'combat_castle':
        if (step === 0 || step === 3 || step === 4) {
          this.instruments.playPercussion(t, 'lofi_kick', (step === 0 ? 0.27 : 0.19) * dyn);
        }
        if (step === 2 || step === 6 || step === 7) {
          this.instruments.playPercussion(
            t,
            'military_snare',
            (step === 7 ? 0.115 : 0.19) * dyn
          );
        }
        if (step === 0 && this.barIndex % 2 === 0) {
          this.instruments.playPercussion(t, 'timpani', 0.21 * dyn);
        }
        if (step % 2 === 1) {
          this.instruments.playPercussion(t, 'shaker', 0.055 * dyn);
        }
        break;

      case 'combat_necro':
        if (step === 0 || step === 3 || step === 6) {
          this.instruments.playPercussion(t, 'timpani', (step === 0 ? 0.28 : 0.2) * dyn);
        }
        if (step === 4 || step === 7) {
          this.instruments.playPercussion(t, 'military_snare', (step === 7 ? 0.105 : 0.16) * dyn);
        }
        if (step % 2 === 0) {
          this.instruments.playPercussion(t, 'shaker', 0.048 * dyn);
        }
        break;

      case 'victory_march':
        if (step === 0 || step === 4) {
          this.instruments.playPercussion(t, 'timpani', 0.21 * dyn);
        }
        if (step === 2 || step === 6) {
          this.instruments.playPercussion(t, 'tambourine', 0.085 * dyn);
        }
        break;

      case 'none':
        break;
    }
  }
}

export class MusicComposer {
  private readonly ctx: AudioContext;
  private readonly destination: AudioNode;
  private readonly buffers: SharedAudioBuffers;
  private readonly mobile: boolean;
  private readonly fxBus: SharedEffectsRack;
  private activeChannel: MoodChannel | null = null;
  private fadingChannels = new Set<MoodChannel>();
  private disposed = false;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.destination = destination;
    this.buffers = getSharedBuffers(ctx);
    this.mobile = isMobileDevice();
    this.fxBus = new SharedEffectsRack(ctx, destination, this.buffers);
  }

  public getCurrentMood(): MusicMood | null {
    return this.activeChannel?.mood ?? null;
  }

  public setMood(
    mood: MusicMood | null,
    crossfadeSec = DEFAULT_CROSSFADE_SEC
  ): void {
    if (this.disposed) return;

    if (
      mood !== null &&
      this.activeChannel !== null &&
      this.activeChannel.mood === mood &&
      mood !== 'victory' &&
      mood !== 'defeat'
    ) {
      return;
    }

    const fadeOutSec = clamp(crossfadeSec, 1.2, 2.0);

    if (this.activeChannel) {
      const outgoing = this.activeChannel;
      this.activeChannel = null;
      this.fadingChannels.add(outgoing);
      outgoing.fadeOutAndDispose(fadeOutSec, () => {
        this.fadingChannels.delete(outgoing);
      });
    }

    if (mood === null) {
      return;
    }

    const score = MOOD_SCORES[mood];
    this.fxBus.syncDelayTempo(this.ctx, score.bpm);
    const incoming = new MoodChannel(
      this.ctx,
      this.destination,
      score,
      this.buffers,
      this.fxBus,
      this.mobile
    );
    this.activeChannel = incoming;

    const fadeInSec =
      mood === 'victory' || mood === 'defeat'
        ? score.fadeInSec
        : clamp(crossfadeSec, 1.2, 2.0);

    incoming.start(fadeInSec);
  }

  public stop(fadeOutSec = 1.2): void {
    this.setMood(null, fadeOutSec);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.activeChannel) {
      this.activeChannel.disposeNow();
      this.activeChannel = null;
    }
    for (const ch of this.fadingChannels) {
      ch.disposeNow();
    }
    this.fadingChannels.clear();
    this.fxBus.dispose();
  }
}

export { MOOD_SCORES };
export type { MoodScore, SectionId, SuiteSection, ComposedBar, ComposedNote };
