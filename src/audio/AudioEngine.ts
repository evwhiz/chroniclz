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

const GESTURE_EVENTS = [
  'click',
  'touchend',
  'pointerup',
  'keydown',
  'pointerdown',
  'touchstart',
] as const;

export class AudioEngine implements AudioController {
  private settings: AudioSettings;
  private readonly crossfadeSeconds: number;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private masterHighPass: BiquadFilterNode | null = null;
  private masterWarmShelf: BiquadFilterNode | null = null;
  private masterPresence: BiquadFilterNode | null = null;
  private masterSilkRollOff: BiquadFilterNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;

  private composer: MusicComposer | null = null;
  private sfx: SfxSynth | null = null;

  private desiredMood: MusicMood | null = null;
  private unlocked = false;
  private disposed = false;
  private gestureListenersAttached = false;
  private lifecycleListenersAttached = false;

  private readonly handleUserGesture = (): void => {
    void this.unlock();
  };

  private readonly handleContextStateChange = (): void => {
    if (this.disposed || !this.ctx) return;

    if (this.ctx.state === 'running') {
      this.unlocked = true;
      this.detachGestureListeners();
      this.applyGainSettings();
      if (
        this.desiredMood !== null &&
        this.composer &&
        this.composer.getCurrentMood() !== this.desiredMood
      ) {
        this.composer.setMood(this.desiredMood, this.crossfadeSeconds);
      }
    } else {
      // Android/iOS may suspend or interrupt AudioContext when backgrounded or locked
      this.unlocked = false;
      this.attachGestureListeners();
    }
  };

  private readonly handleVisibilityOrFocus = (): void => {
    if (this.disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this.ctx && this.ctx.state !== 'running') {
      this.unlocked = false;
      this.attachGestureListeners();
      void this.unlock();
    }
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
      this.attachLifecycleListeners();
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

    // Do NOT gate on an in-flight resume promise: on Chrome Android, a resume()
    // called during `touchstart` can remain pending forever while a subsequent
    // `touchend` or `click` gesture IS allowed to unlock the AudioContext.
    return this.performUnlock();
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

    // Tapping "Muted" -> "Audio On" on Android is a prime user gesture to unlock audio
    if (partial.muted === false && !this.isUnlocked()) {
      void this.unlock();
    }

    return this.getSettings();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unlocked = false;
    this.desiredMood = null;

    this.detachGestureListeners();
    this.detachLifecycleListeners();

    this.composer?.dispose();
    this.composer = null;

    this.sfx?.dispose();
    this.sfx = null;

    safeDisconnect(this.musicGain);
    safeDisconnect(this.sfxGain);
    safeDisconnect(this.masterGain);
    safeDisconnect(this.masterHighPass);
    safeDisconnect(this.masterWarmShelf);
    safeDisconnect(this.masterPresence);
    safeDisconnect(this.masterSilkRollOff);
    safeDisconnect(this.limiter);

    this.musicGain = null;
    this.sfxGain = null;
    this.masterGain = null;
    this.masterHighPass = null;
    this.masterWarmShelf = null;
    this.masterPresence = null;
    this.masterSilkRollOff = null;
    this.limiter = null;

    if (this.ctx) {
      const ctxToClose = this.ctx;
      this.ctx = null;
      if (typeof ctxToClose.removeEventListener === 'function') {
        try {
          ctxToClose.removeEventListener('statechange', this.handleContextStateChange);
        } catch {
          // Ignore listener removal errors in mocked/older contexts
        }
      }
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
      // Create AudioContext & graph synchronously inside the gesture handler
      if (!this.ctx) {
        try {
          this.ctx = new AudioCtxCtor({ latencyHint: 'playback' });
        } catch {
          this.ctx = new AudioCtxCtor();
        }
        if (typeof this.ctx.addEventListener === 'function') {
          this.ctx.addEventListener('statechange', this.handleContextStateChange);
        }
        this.buildAudioGraph(this.ctx);
      }

      // Play a 1-sample silent buffer synchronously to wake mobile audio hardware
      this.wakeMobileAudio(this.ctx);

      if (this.ctx.state !== 'running') {
        try {
          await this.ctx.resume();
        } catch {
          // Ignore transient resume rejections; listeners remain attached for the next gesture
        }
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
        if (
          this.desiredMood !== null &&
          this.composer &&
          this.composer.getCurrentMood() !== this.desiredMood
        ) {
          this.composer.setMood(this.desiredMood, this.crossfadeSeconds);
        }
      }

      return running;
    } catch {
      return false;
    }
  }

  private wakeMobileAudio(ctx: AudioContext): void {
    try {
      if (
        typeof ctx.createBuffer !== 'function' ||
        typeof ctx.createBufferSource !== 'function'
      ) {
        return;
      }
      const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch {
      // Best-effort hardware wake-up only
    }
  }

  private buildAudioGraph(ctx: AudioContext): void {
    // Master dynamics limiter prevents clipping & speaker pops during dense passages
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 12;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.14;
    limiter.connect(ctx.destination);

    // Fatigue-free top-end roll-off preserving shimmer on bells, harpsichord & SFX
    const silkRollOff = ctx.createBiquadFilter();
    silkRollOff.type = 'lowpass';
    silkRollOff.frequency.value = 8800;
    silkRollOff.Q.value = 0.55;
    silkRollOff.connect(limiter);

    // Gentle melodic/SFX clarity presence boost tailored for phone speakers
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2700;
    presence.Q.value = 0.85;
    presence.gain.value = 1.2;
    presence.connect(silkRollOff);

    // Warm low-mid shelf for orchestral fullness
    const warmShelf = ctx.createBiquadFilter();
    warmShelf.type = 'lowshelf';
    warmShelf.frequency.value = 150;
    warmShelf.gain.value = 1.4;
    warmShelf.connect(presence);

    // Sub-bass highpass prevents excursion rumble & popping on small mobile speakers
    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 48;
    highPass.Q.value = 0.7;
    highPass.connect(warmShelf);

    const masterGain = ctx.createGain();
    masterGain.connect(highPass);

    const musicGain = ctx.createGain();
    musicGain.connect(masterGain);

    const sfxGain = ctx.createGain();
    sfxGain.connect(masterGain);

    this.limiter = limiter;
    this.masterSilkRollOff = silkRollOff;
    this.masterPresence = presence;
    this.masterWarmShelf = warmShelf;
    this.masterHighPass = highPass;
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
      window.addEventListener(evt, this.handleUserGesture, {
        capture: true,
        passive: true,
      });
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
      window.removeEventListener(evt, this.handleUserGesture, { capture: true });
    }
  }

  private attachLifecycleListeners(): void {
    if (this.lifecycleListenersAttached) return;
    this.lifecycleListenersAttached = true;
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.handleVisibilityOrFocus);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pageshow', this.handleVisibilityOrFocus);
      window.addEventListener('focus', this.handleVisibilityOrFocus);
    }
  }

  private detachLifecycleListeners(): void {
    if (!this.lifecycleListenersAttached) return;
    this.lifecycleListenersAttached = false;
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this.handleVisibilityOrFocus);
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pageshow', this.handleVisibilityOrFocus);
      window.removeEventListener('focus', this.handleVisibilityOrFocus);
    }
  }
}

export function createAudioEngine(options?: AudioEngineOptions): AudioEngine {
  return new AudioEngine(options);
}

export const audioEngine: AudioEngine = new AudioEngine();
