import { MusicComposer } from './MusicComposer';
import { SfxSynth } from './SfxSynth';
import {
  clamp,
  getAudioContextConstructor,
  safeDisconnect,
} from './synthUtils';
import {
  DEFAULT_AUDIO_SETTINGS,
  type AudioController,
  type AudioSettings,
  type MusicMood,
  type SfxName,
} from './types';

export interface AudioEngineOptions {
  initialSettings?: Partial<AudioSettings>;
  /** Automatically attach one-time browser gesture listeners to unlock AudioContext (default: true). */
  autoAttachUnlockListeners?: boolean;
  /** Default mood crossfade duration in seconds (clamped to 1.2s–2.0s). */
  crossfadeSeconds?: number;
}

const GESTURE_EVENTS = ['pointerdown', 'keydown', 'touchstart'] as const;

export class AudioEngine implements AudioController {
  private settings: AudioSettings;
  private readonly crossfadeSeconds: number;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;

  private composer: MusicComposer | null = null;
  private sfx: SfxSynth | null = null;

  private desiredMood: MusicMood | null = null;
  private unlocked = false;
  private disposed = false;
  private gestureListenersAttached = false;
  private unlockInFlight: Promise<boolean> | null = null;

  private readonly handleUserGesture = (): void => {
    void this.unlock();
  };

  constructor(options: AudioEngineOptions = {}) {
    this.settings = {
      masterVolume: clamp(
        options.initialSettings?.masterVolume ?? DEFAULT_AUDIO_SETTINGS.masterVolume,
        0,
        1
      ),
      musicVolume: clamp(
        options.initialSettings?.musicVolume ?? DEFAULT_AUDIO_SETTINGS.musicVolume,
        0,
        1
      ),
      sfxVolume: clamp(
        options.initialSettings?.sfxVolume ?? DEFAULT_AUDIO_SETTINGS.sfxVolume,
        0,
        1
      ),
      muted: options.initialSettings?.muted ?? DEFAULT_AUDIO_SETTINGS.muted,
    };
    this.crossfadeSeconds = clamp(options.crossfadeSeconds ?? 1.6, 1.2, 2.0);

    if (options.autoAttachUnlockListeners !== false) {
      this.attachGestureListeners();
    }
  }

  public isUnlocked(): boolean {
    return this.unlocked && this.ctx !== null && this.ctx.state === 'running';
  }

  public getCurrentMood(): MusicMood | null {
    return this.desiredMood;
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.isUnlocked()) {
      this.detachGestureListeners();
      return true;
    }

    if (this.unlockInFlight) {
      return this.unlockInFlight;
    }

    this.unlockInFlight = this.performUnlock().finally(() => {
      this.unlockInFlight = null;
    });
    return this.unlockInFlight;
  }

  public setMood(mood: MusicMood | null, crossfadeSec?: number): void {
    if (this.disposed) return;

    this.desiredMood = mood;

    if (!this.composer || !this.isUnlocked()) {
      // Queued: will begin automatically once unlock() succeeds on first user gesture
      return;
    }

    this.composer.setMood(mood, crossfadeSec ?? this.crossfadeSeconds);
  }

  public playSfx(name: SfxName): void {
    if (this.disposed || this.settings.muted) return;

    // If called directly inside a user gesture before explicit unlock(), try to unlock seamlessly
    if (!this.isUnlocked()) {
      if (getAudioContextConstructor() !== null) {
        void this.unlock().then((ok) => {
          if (ok && !this.disposed && !this.settings.muted) {
            this.sfx?.play(name);
          }
        });
      }
      return;
    }

    this.sfx?.play(name);
  }

  public updateSettings(partial: Partial<AudioSettings>): AudioSettings {
    this.settings = {
      masterVolume:
        partial.masterVolume !== undefined
          ? clamp(partial.masterVolume, 0, 1)
          : this.settings.masterVolume,
      musicVolume:
        partial.musicVolume !== undefined
          ? clamp(partial.musicVolume, 0, 1)
          : this.settings.musicVolume,
      sfxVolume:
        partial.sfxVolume !== undefined
          ? clamp(partial.sfxVolume, 0, 1)
          : this.settings.sfxVolume,
      muted:
        partial.muted !== undefined ? Boolean(partial.muted) : this.settings.muted,
    };

    this.applyGainSettings();
    return this.getSettings();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unlocked = false;
    this.desiredMood = null;

    this.detachGestureListeners();

    this.composer?.dispose();
    this.composer = null;

    this.sfx?.dispose();
    this.sfx = null;

    safeDisconnect(this.musicGain);
    safeDisconnect(this.sfxGain);
    safeDisconnect(this.masterGain);
    safeDisconnect(this.limiter);

    this.musicGain = null;
    this.sfxGain = null;
    this.masterGain = null;
    this.limiter = null;

    if (this.ctx) {
      const ctxToClose = this.ctx;
      this.ctx = null;
      if (ctxToClose.state !== 'closed') {
        void ctxToClose.close().catch(() => {
          // Ignore close failures during teardown
        });
      }
    }
  }

  // --- Internal Graph Setup & Lifecycle ---

  private async performUnlock(): Promise<boolean> {
    const AudioCtxCtor = getAudioContextConstructor();
    if (!AudioCtxCtor) {
      // Safe no-op fallback in Node / Vitest / headless environments
      return false;
    }

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtxCtor();
        this.buildAudioGraph(this.ctx);
      }

      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      if (this.disposed) {
        return false;
      }

      const running = this.ctx.state === 'running';
      this.unlocked = running;

      if (running) {
        this.detachGestureListeners();
        this.applyGainSettings();

        // Start any mood that was requested before unlock
        if (this.desiredMood !== null && this.composer) {
          this.composer.setMood(this.desiredMood, this.crossfadeSeconds);
        }
      }

      return running;
    } catch {
      return false;
    }
  }

  private buildAudioGraph(ctx: AudioContext): void {
    // Gentle master dynamics limiter prevents clipping during intense combat + spells
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 12;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.14;
    limiter.connect(ctx.destination);

    const masterGain = ctx.createGain();
    masterGain.connect(limiter);

    const musicGain = ctx.createGain();
    musicGain.connect(masterGain);

    const sfxGain = ctx.createGain();
    sfxGain.connect(masterGain);

    this.limiter = limiter;
    this.masterGain = masterGain;
    this.musicGain = musicGain;
    this.sfxGain = sfxGain;

    this.composer = new MusicComposer(ctx, musicGain);
    this.sfx = new SfxSynth(ctx, sfxGain);

    this.applyGainSettings(true);
  }

  private applyGainSettings(immediate = false): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) {
      return;
    }

    const now = this.ctx.currentTime;
    const masterTarget = this.settings.muted ? 0 : this.settings.masterVolume;
    const musicTarget = this.settings.musicVolume;
    const sfxTarget = this.settings.sfxVolume;

    if (immediate) {
      this.masterGain.gain.setValueAtTime(masterTarget, now);
      this.musicGain.gain.setValueAtTime(musicTarget, now);
      this.sfxGain.gain.setValueAtTime(sfxTarget, now);
    } else {
      const rampEnd = now + 0.035;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(masterTarget, rampEnd);

      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, now);
      this.musicGain.gain.linearRampToValueAtTime(musicTarget, rampEnd);

      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setValueAtTime(this.sfxGain.gain.value, now);
      this.sfxGain.gain.linearRampToValueAtTime(sfxTarget, rampEnd);
    }
  }

  private attachGestureListeners(): void {
    if (
      this.gestureListenersAttached ||
      typeof window === 'undefined' ||
      typeof window.addEventListener !== 'function'
    ) {
      return;
    }

    this.gestureListenersAttached = true;
    for (const evt of GESTURE_EVENTS) {
      window.addEventListener(evt, this.handleUserGesture, { passive: true });
    }
  }

  private detachGestureListeners(): void {
    if (
      !this.gestureListenersAttached ||
      typeof window === 'undefined' ||
      typeof window.removeEventListener !== 'function'
    ) {
      return;
    }

    this.gestureListenersAttached = false;
    for (const evt of GESTURE_EVENTS) {
      window.removeEventListener(evt, this.handleUserGesture);
    }
  }
}

export function createAudioEngine(options?: AudioEngineOptions): AudioEngine {
  return new AudioEngine(options);
}

export const audioEngine: AudioEngine = new AudioEngine();
