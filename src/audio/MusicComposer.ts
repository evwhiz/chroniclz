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
  randRange,
  safeDisconnect,
  safeStop,
  type SharedAudioBuffers,
} from './synthUtils';

const DEFAULT_CROSSFADE_SEC = 1.6;
const SCHEDULER_TICK_MS = 60;
const SCHEDULE_AHEAD_SEC = 0.26;

class MoodChannel {
  public readonly mood: MusicMood;
  private readonly ctx: AudioContext;
  private readonly score: MoodScore;
  private readonly buffers: SharedAudioBuffers;
  private readonly instruments: InstrumentRack;

  private readonly channelGain: GainNode;
  private readonly dryInput: GainNode;
  private readonly lowShelf: BiquadFilterNode;
  private readonly tapeSaturator: WaveShaperNode;
  private readonly silkFilter: BiquadFilterNode;
  private readonly wobbleDelay: DelayNode;
  private readonly wobbleLfo: OscillatorNode;
  private readonly wobbleLfoGain: GainNode;

  // Lush Stereo Hall / Cathedral Reverb
  private readonly reverbSend: GainNode;
  private readonly reverb: ConvolverNode;
  private readonly reverbWetGain: GainNode;

  // Dotted-Eighth Stereo Ping-Pong Delay
  private readonly delaySend: GainNode;
  private readonly delayL: DelayNode;
  private readonly delayR: DelayNode;
  private readonly delayFilterL: BiquadFilterNode;
  private readonly delayFilterR: BiquadFilterNode;
  private readonly delayFeedback: GainNode;
  private readonly delayPanL: AudioNode;
  private readonly delayPanR: AudioNode;
  private readonly delayWetGain: GainNode;

  // Subtle Warm Room Air / Vinyl Dust
  private readonly vinylSource: AudioBufferSourceNode;
  private readonly vinylFilter: BiquadFilterNode;
  private readonly vinylGain: GainNode;

  private timerId: ReturnType<typeof setInterval> | null = null;
  private cleanupTimeoutId: ReturnType<typeof setTimeout> | null = null;

  private currentSectionId: SectionId = 'A';
  private barIndex = 0;
  private stepInBar = 0;
  private nextStepTime = 0;
  private cycleCount = 0;
  private lastLeadMidi: number | undefined = undefined;
  private disposed = false;

  constructor(ctx: AudioContext, destination: AudioNode, score: MoodScore) {
    this.ctx = ctx;
    this.score = score;
    this.mood = score.mood;
    this.buffers = getSharedBuffers(ctx);

    const now = ctx.currentTime;

    // Master channel crossfade gain
    this.channelGain = ctx.createGain();
    this.channelGain.gain.setValueAtTime(0.0001, now);
    this.channelGain.connect(destination);

    // Dry bus: warm low-shelf -> subtle tape saturation -> silk high-freq roll-off -> gentle analog wobble
    this.dryInput = ctx.createGain();
    this.dryInput.gain.value = 0.88;

    this.lowShelf = ctx.createBiquadFilter();
    this.lowShelf.type = 'lowshelf';
    this.lowShelf.frequency.setValueAtTime(165, now);
    this.lowShelf.gain.setValueAtTime(2.2, now);

    this.tapeSaturator = ctx.createWaveShaper();
    this.tapeSaturator.curve = this.buffers.tapeCurve;
    this.tapeSaturator.oversample = '2x';

    this.silkFilter = ctx.createBiquadFilter();
    this.silkFilter.type = 'lowpass';
    this.silkFilter.frequency.setValueAtTime(score.silkCutoffHz, now);
    this.silkFilter.Q.setValueAtTime(0.65, now);

    this.wobbleDelay = ctx.createDelay(0.1);
    this.wobbleDelay.delayTime.setValueAtTime(0.01, now);

    this.wobbleLfo = ctx.createOscillator();
    this.wobbleLfo.type = 'sine';
    this.wobbleLfo.frequency.setValueAtTime(score.wobbleRateHz, now);

    this.wobbleLfoGain = ctx.createGain();
    this.wobbleLfoGain.gain.setValueAtTime(score.wobbleDepthSec, now);

    this.wobbleLfo.connect(this.wobbleLfoGain);
    this.wobbleLfoGain.connect(this.wobbleDelay.delayTime);
    this.wobbleLfo.start(now);

    this.dryInput.connect(this.lowShelf);
    this.lowShelf.connect(this.tapeSaturator);
    this.tapeSaturator.connect(this.silkFilter);
    this.silkFilter.connect(this.wobbleDelay);
    this.wobbleDelay.connect(this.channelGain);

    // Lush stereo convolution reverb
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 1.0;

    this.reverb = ctx.createConvolver();
    this.reverb.buffer =
      score.reverbStyle === 'cathedral'
        ? this.buffers.cathedralReverbImpulse
        : this.buffers.warmReverbImpulse;

    this.reverbWetGain = ctx.createGain();
    this.reverbWetGain.gain.value = score.reverbMix;

    this.reverbSend.connect(this.reverb);
    this.reverb.connect(this.reverbWetGain);
    this.reverbWetGain.connect(this.channelGain);

    // Dotted-eighth stereo ping-pong delay (tempo-synced!)
    const beatSec = 60 / score.bpm;
    const dottedEighthSec = clamp(beatSec * 0.75, 0.18, 0.95);
    const quarterOffsetSec = clamp(beatSec * 0.5, 0.14, 0.8);

    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 1.0;

    this.delayL = ctx.createDelay(1.5);
    this.delayL.delayTime.setValueAtTime(dottedEighthSec, now);

    this.delayR = ctx.createDelay(1.5);
    this.delayR.delayTime.setValueAtTime(quarterOffsetSec, now);

    this.delayFilterL = ctx.createBiquadFilter();
    this.delayFilterL.type = 'lowpass';
    this.delayFilterL.frequency.setValueAtTime(2100, now);

    this.delayFilterR = ctx.createBiquadFilter();
    this.delayFilterR.type = 'lowpass';
    this.delayFilterR.frequency.setValueAtTime(1850, now);

    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.24;

    this.delayPanL = createStereoPanner(ctx, -0.55);
    this.delayPanR = createStereoPanner(ctx, 0.55);

    this.delayWetGain = ctx.createGain();
    this.delayWetGain.gain.value = score.delayMix;

    this.delaySend.connect(this.delayL);
    this.delayL.connect(this.delayFilterL);
    this.delayFilterL.connect(this.delayPanL);
    this.delayPanL.connect(this.delayWetGain);
    this.delayFilterL.connect(this.delayR);
    this.delayR.connect(this.delayFilterR);
    this.delayFilterR.connect(this.delayPanR);
    this.delayPanR.connect(this.delayWetGain);
    this.delayFilterR.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayL);
    this.delayWetGain.connect(this.channelGain);

    // Subtle warm room air / vinyl texture
    this.vinylSource = ctx.createBufferSource();
    this.vinylSource.buffer = this.buffers.vinylDust;
    this.vinylSource.loop = true;

    this.vinylFilter = ctx.createBiquadFilter();
    this.vinylFilter.type = 'bandpass';
    this.vinylFilter.frequency.value = 1500;
    this.vinylFilter.Q.value = 0.5;

    this.vinylGain = ctx.createGain();
    this.vinylGain.gain.value = score.vinylGain;

    this.vinylSource.connect(this.vinylFilter);
    this.vinylFilter.connect(this.vinylGain);
    this.vinylGain.connect(this.channelGain);
    this.vinylSource.start(now, Math.random() * 2.0);

    // Multi-layered acoustic & FM instrument rack
    this.instruments = new InstrumentRack(ctx, {
      dryInput: this.dryInput,
      reverbSend: this.reverbSend,
      delaySend: this.delaySend,
    });
  }

  public start(fadeInSec: number): void {
    if (this.disposed) return;

    const now = this.ctx.currentTime;
    const rampSec = clamp(fadeInSec, 0.15, 3.0);

    this.channelGain.gain.cancelScheduledValues(now);
    this.channelGain.gain.setValueAtTime(0.0001, now);
    this.channelGain.gain.linearRampToValueAtTime(1.0, now + rampSec);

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

    safeStop(this.vinylSource);
    safeStop(this.wobbleLfo);

    safeDisconnect(this.vinylSource);
    safeDisconnect(this.vinylFilter);
    safeDisconnect(this.vinylGain);
    safeDisconnect(this.wobbleLfo);
    safeDisconnect(this.wobbleLfoGain);
    safeDisconnect(this.wobbleDelay);
    safeDisconnect(this.silkFilter);
    safeDisconnect(this.tapeSaturator);
    safeDisconnect(this.lowShelf);
    safeDisconnect(this.dryInput);
    safeDisconnect(this.reverbSend);
    safeDisconnect(this.reverb);
    safeDisconnect(this.reverbWetGain);
    safeDisconnect(this.delaySend);
    safeDisconnect(this.delayL);
    safeDisconnect(this.delayR);
    safeDisconnect(this.delayFilterL);
    safeDisconnect(this.delayFilterR);
    safeDisconnect(this.delayFeedback);
    safeDisconnect(this.delayPanL);
    safeDisconnect(this.delayPanR);
    safeDisconnect(this.delayWetGain);
    safeDisconnect(this.channelGain);
  }

  // --- High-Precision Lookahead Suite Scheduler ---

  private get eighthNoteSec(): number {
    return 60 / this.score.bpm / 2;
  }

  private get stepsPerBar(): number {
    return this.score.beatsPerBar * 2;
  }

  private scheduleLoop(): void {
    if (this.disposed || this.ctx.state !== 'running') return;

    // Prevent burst of stacked notes when returning from a backgrounded mobile tab
    if (this.nextStepTime < this.ctx.currentTime - 0.5) {
      this.nextStepTime = this.ctx.currentTime + 0.05;
    }

    const horizon = this.ctx.currentTime + SCHEDULE_AHEAD_SEC;
    while (this.nextStepTime < horizon) {
      const isOffbeat = this.stepInBar % 2 === 1;
      const swingOffset = isOffbeat ? this.eighthNoteSec * this.score.swing : 0;
      const humanize = randRange(-0.004, 0.004);
      const stepTime = Math.max(
        this.ctx.currentTime + 0.005,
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

    // 1. Harmonic Pads & Optional Glissando Sweep on beat 1
    if (step === 0) {
      this.scheduleBarPad(t, bar, section, barDur);
      if (bar.glissando) {
        this.scheduleGlissando(t, bar);
      }
    }

    // 2. Woody Bass & Accompaniment Arpeggios / Ostinatos
    this.scheduleAccompaniment(t, step, bar, section, eighth);

    // 3. Composed Singing Lead Melody
    if (section.leadVoice !== 'none' && bar.melody) {
      for (const note of bar.melody) {
        if (note[0] === step) {
          this.scheduleLeadNote(t, note, section, eighth);
        }
      }
    }

    // 4. Composed Counter-Melody / Answer Phrases
    if (section.counterVoice !== 'none' && bar.counter) {
      for (const note of bar.counter) {
        if (note[0] === step) {
          this.scheduleCounterNote(t, note, section, eighth);
        }
      }
    }

    // 5. Warm Musical Percussion
    if (section.drums !== 'none') {
      this.scheduleDrums(t, step, section.drums);
    }
  }

  private scheduleBarPad(
    t: number,
    bar: ComposedBar,
    section: SuiteSection,
    barDur: number
  ): void {
    const intensity = section.padIntensity;
    const isDark = this.score.reverbStyle === 'cathedral';

    switch (section.padVoice) {
      case 'rhodes':
        this.instruments.playWarmRhodes(t, bar.voicing, barDur * 1.04, 0.13 * intensity);
        break;
      case 'strings':
        this.instruments.playChamberStrings(
          t,
          bar.voicing.slice(0, 4),
          barDur * 1.12,
          0.1 * intensity,
          isDark
        );
        break;
      case 'organ':
        this.instruments.playCathedralOrgan(
          t,
          bar.voicing.slice(0, 4),
          barDur * 1.14,
          0.11 * intensity
        );
        break;
      case 'rhodes_strings':
        this.instruments.playWarmRhodes(t, bar.voicing, barDur * 1.02, 0.11 * intensity);
        this.instruments.playChamberStrings(
          t,
          [bar.bass + 12, bar.voicing[0] ?? 50, bar.voicing[2] ?? 62],
          barDur * 1.14,
          0.08 * intensity,
          false
        );
        break;
      case 'organ_strings':
        this.instruments.playCathedralOrgan(
          t,
          bar.voicing.slice(0, 3),
          barDur * 1.12,
          0.085 * intensity
        );
        this.instruments.playChamberStrings(
          t,
          bar.voicing.slice(1, 4),
          barDur * 1.14,
          0.075 * intensity,
          true
        );
        break;
      case 'none':
        break;
    }
  }

  private scheduleGlissando(t: number, bar: ComposedBar): void {
    const sweep = [
      ...bar.voicing,
      (bar.voicing[0] ?? 50) + 12,
      (bar.voicing[2] ?? 62) + 12,
    ];
    sweep.forEach((midi, idx) => {
      this.instruments.playPluckedHarp(
        t + idx * 0.042,
        midi,
        1.8,
        0.075,
        -0.42 + idx * 0.14
      );
    });
  }

  private scheduleAccompaniment(
    t: number,
    step: number,
    bar: ComposedBar,
    section: SuiteSection,
    eighth: number
  ): void {
    const v = bar.voicing;
    if (v.length === 0) return;

    // Gentle acoustic bass foundation
    if (step === 0) {
      this.instruments.playPizzicatoBass(
        t,
        bar.bass,
        eighth * (this.score.beatsPerBar === 3 ? 3.5 : 4.0),
        section.id === 'D' ? 0.14 : 0.21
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
        0.15
      );
    }

    // Evolving arpeggio index so accompaniment flows naturally across bars
    const arpIdx = (step + (this.barIndex % 2)) % v.length;
    const arpMidi = v[arpIdx] ?? v[0] ?? 60;
    const stereo = ((step % 4) - 1.5) * 0.24;

    switch (section.accompaniment) {
      case 'harp_arp': {
        const dense = section.id !== 'D';
        if (step % 2 === 0 || (dense && (step === 3 || step === 7))) {
          const octaveLift = step >= 4 ? 12 : 0;
          this.instruments.playPluckedHarp(
            t,
            arpMidi + octaveLift,
            eighth * 4.5,
            section.id === 'D' ? 0.068 : 0.078,
            stereo
          );
        }
        break;
      }

      case 'lute_arp': {
        // Warm medieval lute fingerpicking pattern
        const pattern = [0, 2, 1, 3, 2, 4, 3, 1];
        const idx = (pattern[step % pattern.length] ?? 0) % v.length;
        const noteMidi = v[idx] ?? arpMidi;
        if (section.id === 'D') {
          if (step === 0 || step === 3 || step === 6) {
            this.instruments.playMedievalLute(t, noteMidi, eighth * 3.2, 0.075, stereo);
          }
        } else {
          // On repeat cycles in section C, add light baroque harpsichord shimmer!
          const useHarpsi = section.id === 'C' && this.cycleCount % 2 === 1 && step % 2 === 1;
          if (useHarpsi) {
            this.instruments.playBaroqueHarpsichord(t, noteMidi + 12, eighth * 2.0, 0.048, stereo);
          } else {
            this.instruments.playMedievalLute(
              t,
              noteMidi,
              eighth * 2.6,
              step % 2 === 0 ? 0.088 : 0.062,
              stereo
            );
          }
        }
        break;
      }

      case 'celesta_arp': {
        if (step % 2 === 0 || step === 3 || step === 7) {
          this.instruments.playCelestaMusicBox(
            t,
            arpMidi + 12,
            eighth * 4.6,
            step === 0 ? 0.068 : 0.052,
            stereo
          );
        }
        break;
      }

      case 'waltz_castle': {
        // Classic regal 3/4 waltz accompaniment (beat 2 & 3 harp/harpsichord chords + flowing 8ths)
        if (step === 2 || step === 4) {
          const n1 = v[1] ?? 60;
          const n2 = v[2] ?? 64;
          this.instruments.playMedievalLute(t, n1, eighth * 2.2, 0.078, -0.22);
          this.instruments.playPluckedHarp(t + 0.012, n2, eighth * 2.6, 0.068, 0.22);
        } else if (step === 1 || step === 3 || step === 5) {
          const shimmer = v[(step + 1) % v.length] ?? 64;
          this.instruments.playBaroqueHarpsichord(t, shimmer + 12, eighth * 1.4, 0.036, stereo);
        }
        break;
      }

      case 'waltz_necro': {
        // Enchanting 3/4 gothic waltz (pizzicato bass on 1, delicate harp & celesta on 2 & 3)
        if (step === 2 || step === 4) {
          const n1 = v[1] ?? 55;
          const n2 = v[2] ?? 60;
          this.instruments.playPluckedHarp(t, n1, eighth * 2.8, 0.068, -0.26);
          this.instruments.playCelestaMusicBox(t + 0.014, n2 + 12, eighth * 3.4, 0.044, 0.26);
        } else if (step === 5) {
          const leadIn = v[v.length - 1] ?? 63;
          this.instruments.playPluckedHarp(t, leadIn, eighth * 2.0, 0.045, 0.15);
        }
        break;
      }

      case 'harpsi_ostinato': {
        // Energetic tactical baroque string/harpsichord pulse
        if (step === 0 || step === 4) {
          this.instruments.playPizzicatoBass(t, bar.bass, eighth * 1.6, 0.22);
        } else if (step === 3 || step === 6) {
          this.instruments.playPizzicatoBass(t, bar.bass + 7, eighth * 1.1, 0.15);
        }
        this.instruments.playBaroqueHarpsichord(
          t,
          arpMidi,
          eighth * 0.95,
          step % 2 === 0 ? 0.076 : 0.052,
          step % 2 === 0 ? -0.3 : 0.3
        );
        break;
      }

      case 'dark_ostinato': {
        // Driving dark Phrygian pizzicato + sinister harpsichord/bell accent
        if (step % 2 === 0) {
          const bassPitch = step === 6 ? bar.bass + 1 : bar.bass;
          this.instruments.playPizzicatoBass(
            t,
            bassPitch,
            eighth * 1.45,
            step === 0 ? 0.24 : 0.18
          );
        }
        if (step % 2 === 1) {
          this.instruments.playCelestaMusicBox(
            t,
            arpMidi + 12,
            eighth * 2.2,
            0.054,
            stereo
          );
        }
        break;
      }

      case 'sparse_bells': {
        if (step === 0 || step === 5) {
          this.instruments.playCelestaMusicBox(
            t,
            arpMidi + 12,
            eighth * 5.2,
            0.042,
            stereo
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
    eighth: number
  ): void {
    const [, rawMidi, durEighths, velRaw, legato] = note;
    const dur = Math.max(0.14, durEighths * eighth * 0.96);
    const vel = (velRaw ?? 0.92) * randRange(0.95, 1.04);
    const prevMidi = legato ? this.lastLeadMidi : undefined;
    this.lastLeadMidi = rawMidi;

    // Subtle register variation on repeat cycles (> 0) for long-session freshness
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
        this.instruments.playCelestaMusicBox(t, midi, dur * 1.85, vel * 0.13, 0.06);
        break;

      case 'horn':
        this.instruments.playFrenchHorn(t, midi, dur * 1.04, vel * 0.175, -0.06, prevMidi);
        break;

      case 'horn_flute':
        // Warm cinematic octave doubling: noble French horn + soaring lyrical flute
        this.instruments.playFrenchHorn(
          t,
          midi > 72 ? midi - 12 : midi,
          dur * 1.02,
          vel * 0.13,
          -0.16,
          prevMidi !== undefined ? (prevMidi > 72 ? prevMidi - 12 : prevMidi) : undefined
        );
        this.instruments.playLyricalFlute(
          t,
          midi < 67 ? midi + 12 : midi,
          dur * 1.04,
          vel * 0.135,
          0.18,
          prevMidi !== undefined ? (prevMidi < 67 ? prevMidi + 12 : prevMidi) : undefined
        );
        break;

      case 'cello_horn':
        // Rich gothic majesty: expressive bowed cello + dark warm French horn
        this.instruments.playBowedCello(t, midi, dur * 1.06, vel * 0.145, -0.18, prevMidi);
        this.instruments.playFrenchHorn(
          t,
          midi < 55 ? midi + 12 : midi,
          dur * 1.02,
          vel * 0.12,
          0.16,
          prevMidi
        );
        break;

      case 'none':
        break;
    }
  }

  private scheduleCounterNote(
    t: number,
    note: ComposedNote,
    section: SuiteSection,
    eighth: number
  ): void {
    const [, midi, durEighths, velRaw] = note;
    const dur = Math.max(0.18, durEighths * eighth * 0.96);
    const vel = (velRaw ?? 0.72) * randRange(0.95, 1.04);

    switch (section.counterVoice) {
      case 'harp':
        this.instruments.playPluckedHarp(t, midi, dur * 1.6, vel * 0.125, -0.24);
        break;
      case 'lute':
        this.instruments.playMedievalLute(t, midi, dur * 1.3, vel * 0.12, 0.24);
        break;
      case 'celesta':
        this.instruments.playCelestaMusicBox(t, midi, dur * 1.9, vel * 0.11, 0.28);
        break;
      case 'cello':
        this.instruments.playBowedCello(t, midi, dur * 1.08, vel * 0.14, -0.26);
        break;
      case 'strings':
        this.instruments.playChamberStrings(t, [midi], dur * 1.1, vel * 0.12, false);
        break;
      case 'harpsichord':
        this.instruments.playBaroqueHarpsichord(t, midi, dur * 1.2, vel * 0.1, 0.22);
        break;
      case 'none':
        break;
    }
  }

  private scheduleDrums(
    t: number,
    step: number,
    groove: SuiteSection['drums']
  ): void {
    switch (groove) {
      case 'lofi_pastoral':
        if (step === 0 || step === 5) {
          this.instruments.playPercussion(t, 'frame_drum', step === 0 ? 0.19 : 0.11);
        }
        if (step === 4) {
          this.instruments.playPercussion(t, 'brush_snare', 0.11);
        }
        if (step % 2 === 0) {
          this.instruments.playPercussion(t, 'shaker', 0.048);
        }
        break;

      case 'waltz_castle':
        if (step === 0) {
          this.instruments.playPercussion(t, 'frame_drum', 0.14);
        } else if (step === 2 || step === 4) {
          this.instruments.playPercussion(t, 'tambourine', step === 2 ? 0.075 : 0.052);
        }
        break;

      case 'waltz_necro':
        if (step === 0) {
          this.instruments.playPercussion(t, 'timpani', 0.12);
        } else if (step === 4) {
          this.instruments.playPercussion(t, 'brush_snare', 0.065);
        }
        break;

      case 'gothic_pulse':
        if (step === 0) {
          this.instruments.playPercussion(t, 'timpani', 0.16);
        } else if (step === 4) {
          this.instruments.playPercussion(t, 'brush_snare', 0.078);
        }
        break;

      case 'combat_castle':
        if (step === 0 || step === 3 || step === 4) {
          this.instruments.playPercussion(t, 'lofi_kick', step === 0 ? 0.28 : 0.2);
        }
        if (step === 2 || step === 6 || step === 7) {
          this.instruments.playPercussion(
            t,
            'military_snare',
            step === 7 ? 0.12 : 0.2
          );
        }
        if (step === 0 && this.barIndex % 2 === 0) {
          this.instruments.playPercussion(t, 'timpani', 0.22);
        }
        if (step % 2 === 1) {
          this.instruments.playPercussion(t, 'shaker', 0.06);
        }
        break;

      case 'combat_necro':
        if (step === 0 || step === 3 || step === 6) {
          this.instruments.playPercussion(t, 'timpani', step === 0 ? 0.3 : 0.21);
        }
        if (step === 4 || step === 7) {
          this.instruments.playPercussion(t, 'military_snare', step === 7 ? 0.11 : 0.17);
        }
        if (step % 2 === 0) {
          this.instruments.playPercussion(t, 'shaker', 0.052);
        }
        break;

      case 'victory_march':
        if (step === 0 || step === 4) {
          this.instruments.playPercussion(t, 'timpani', 0.22);
        }
        if (step === 2 || step === 6) {
          this.instruments.playPercussion(t, 'tambourine', 0.09);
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
  private activeChannel: MoodChannel | null = null;
  private fadingChannels = new Set<MoodChannel>();
  private disposed = false;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.destination = destination;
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
    const incoming = new MoodChannel(this.ctx, this.destination, score);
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
  }
}

export { MOOD_SCORES };
export type { MoodScore, SectionId, SuiteSection, ComposedBar, ComposedNote };
