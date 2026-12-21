export {
  ALL_MUSIC_MOODS,
  ALL_SFX_NAMES,
  DEFAULT_AUDIO_SETTINGS,
  type AudioController,
  type AudioCue,
  type AudioSettings,
  type MusicMood,
  type MusicTheme,
  type MusicTrackId,
  type SfxId,
  type SfxName,
} from './types';

export {
  AudioEngine,
  audioEngine,
  createAudioEngine,
  type AudioEngineOptions,
} from './AudioEngine';

export {
  MusicComposer,
  MOOD_SCORES,
  type ComposedBar,
  type ComposedNote,
  type MoodScore,
  type SectionId,
  type SuiteSection,
} from './MusicComposer';

export {
  InstrumentRack,
  type InstrumentBusTargets,
  type PercussionKind,
} from './instruments';

export { SfxSynth } from './SfxSynth';
