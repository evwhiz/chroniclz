import type { MusicMood } from './types';
import {
  clamp,
  createStereoPanner,
  getSharedBuffers,
  midiToFreq,
  pickRandom,
  randRange,
  safeDisconnect,
  safeStop,
  type SharedAudioBuffers,
} from './synthUtils';

type SectionId = 'A' | 'A2' | 'B' | 'C';
type PercussionKind =
  | 'lofi_kick'
  | 'brush_snare'
  | 'shaker'
  | 'military_snare'
  | 'timpani'
  | 'tambourine';

interface ChordBar {
  bass: number;
  voicing: readonly number[];
  /** Scale-degree offsets (relative to mood root) favored by the melody on this bar */
  chordTones: readonly number[];
}

interface SectionConfig {
  id: SectionId;
  bars: readonly ChordBar[];
  leadEnabled: boolean;
  counterEnabled: boolean;
  drumsEnabled: boolean;
  padIntensity: number;
  leadOctaveShift: number;
  nextWeights: ReadonlyArray<{ id: SectionId; weight: number }>;
}

interface MotifStep {
  /** Step index within the bar (in 8th-note grid units: 0..7 for 4/4, 0..5 for 3/4) */
  step: number;
  /** Scale degree offset from bar anchor */
  degreeDelta: number;
  /** Duration in 8th-note units */
  durSteps: number;
  /** Accent multiplier */
  accent?: number;
  /** Optional medieval grace note ornament */
  ornament?: boolean;
}

interface MoodScore {
  mood: MusicMood;
  bpm: number;
  beatsPerBar: 3 | 4;
  swing: number;
  rootMidi: number;
  scaleIntervals: readonly number[];
  reverbStyle: 'warm' | 'cathedral';
  reverbMix: number;
  tapeCutoffHz: number;
  wobbleRateHz: number;
  wobbleDepthSec: number;
  vinylGain: number;
  fadeInSec: number;
  sections: Record<SectionId, SectionConfig>;
  motifs: ReadonlyArray<readonly MotifStep[]>;
  style:
    | 'menu'
    | 'adventure_castle'
    | 'adventure_necropolis'
    | 'town_castle'
    | 'town_necropolis'
    | 'combat_castle'
    | 'combat_necropolis'
    | 'victory'
    | 'defeat';
}

const DEFAULT_CROSSFADE_SEC = 1.6;
const SCHEDULER_TICK_MS = 60;
const SCHEDULE_AHEAD_SEC = 0.24;

// --- Scale helpers ---

function scaleDegreeToMidi(
  rootMidi: number,
  intervals: readonly number[],
  degree: number
): number {
  const len = intervals.length;
  const octave = Math.floor(degree / len);
  const idx = ((degree % len) + len) % len;
  return rootMidi + octave * 12 + (intervals[idx] ?? 0);
}

function chooseWeightedSection(
  weights: ReadonlyArray<{ id: SectionId; weight: number }>
): SectionId {
  let total = 0;
  for (const w of weights) total += w.weight;
  let r = Math.random() * total;
  for (const w of weights) {
    r -= w.weight;
    if (r <= 0) return w.id;
  }
  return weights[0]?.id ?? 'A';
}

// --- Mood Scores (Multi-Section, Long-Running Evolving Form) ---

const DORIAN = [0, 2, 3, 5, 7, 9, 10] as const;
const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11] as const;
const PHRYGIAN_DOM = [0, 1, 4, 5, 7, 8, 10] as const;
const NATURAL_MINOR = [0, 2, 3, 5, 7, 8, 10] as const;

const MOOD_SCORES: Record<MusicMood, MoodScore> = {
  menu: {
    mood: 'menu',
    bpm: 74,
    beatsPerBar: 4,
    swing: 0.04,
    rootMidi: 62, // D4
    scaleIntervals: DORIAN,
    reverbStyle: 'warm',
    reverbMix: 0.56,
    tapeCutoffHz: 3100,
    wobbleRateHz: 0.42,
    wobbleDepthSec: 0.0018,
    vinylGain: 0.042,
    fadeInSec: 1.8,
    style: 'menu',
    motifs: [
      [
        { step: 0, degreeDelta: 0, durSteps: 3, accent: 1.0, ornament: true },
        { step: 3, degreeDelta: 2, durSteps: 1, accent: 0.8 },
        { step: 4, degreeDelta: 4, durSteps: 3, accent: 0.95 },
        { step: 7, degreeDelta: 3, durSteps: 1, accent: 0.72 },
      ],
      [
        { step: 0, degreeDelta: 4, durSteps: 2, accent: 0.95 },
        { step: 2, degreeDelta: 5, durSteps: 2, accent: 0.88, ornament: true },
        { step: 4, degreeDelta: 4, durSteps: 2, accent: 0.85 },
        { step: 6, degreeDelta: 2, durSteps: 2, accent: 0.78 },
      ],
      [
        { step: 1, degreeDelta: 2, durSteps: 2, accent: 0.85 },
        { step: 3, degreeDelta: 3, durSteps: 1, accent: 0.75 },
        { step: 4, degreeDelta: 1, durSteps: 3, accent: 0.9 },
      ],
    ],
    sections: {
      A: {
        id: 'A',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.85,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 65, 69], chordTones: [0, 2, 4] }, // Dm9
          { bass: 43, voicing: [55, 59, 62, 67, 71], chordTones: [3, 5, 7] }, // G (Dorian IV)
          { bass: 45, voicing: [52, 57, 60, 64, 67], chordTones: [4, 6, 8] }, // Am7
          { bass: 38, voicing: [50, 57, 60, 65, 69], chordTones: [0, 2, 4] }, // Dm7
          { bass: 41, voicing: [53, 57, 60, 64, 69], chordTones: [2, 4, 6] }, // Fmaj7
          { bass: 48, voicing: [52, 55, 60, 62, 67], chordTones: [6, 8, 10] }, // Cadd9
          { bass: 43, voicing: [50, 55, 59, 62, 69], chordTones: [3, 5, 7] }, // G/D
          { bass: 45, voicing: [52, 57, 62, 64, 69], chordTones: [4, 7, 9] }, // Asus4
        ],
        nextWeights: [
          { id: 'A2', weight: 0.65 },
          { id: 'B', weight: 0.35 },
        ],
      },
      A2: {
        id: 'A2',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.95,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 65, 69], chordTones: [0, 2, 4] },
          { bass: 41, voicing: [53, 57, 60, 65, 69], chordTones: [2, 4, 6] },
          { bass: 48, voicing: [52, 55, 60, 64, 67], chordTones: [6, 8, 10] },
          { bass: 43, voicing: [50, 55, 59, 62, 67], chordTones: [3, 5, 7] },
          { bass: 46, voicing: [53, 58, 62, 65, 69], chordTones: [5, 7, 9] }, // Bbmaj7
          { bass: 45, voicing: [52, 57, 60, 64, 67], chordTones: [4, 6, 8] }, // Am7
          { bass: 43, voicing: [50, 55, 62, 67, 71], chordTones: [3, 5, 7] },
          { bass: 38, voicing: [50, 57, 62, 64, 69], chordTones: [0, 4, 7] }, // Dsus2
        ],
        nextWeights: [
          { id: 'B', weight: 0.7 },
          { id: 'C', weight: 0.3 },
        ],
      },
      B: {
        id: 'B',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 1.0,
        leadOctaveShift: 12,
        bars: [
          { bass: 41, voicing: [53, 57, 60, 64, 69], chordTones: [2, 4, 6] }, // Fmaj7
          { bass: 48, voicing: [52, 55, 60, 64, 69], chordTones: [6, 8, 10] }, // C6
          { bass: 43, voicing: [50, 55, 59, 64, 67], chordTones: [3, 5, 7] }, // G6
          { bass: 38, voicing: [50, 57, 62, 65, 69], chordTones: [0, 2, 4] }, // Dm9
          { bass: 46, voicing: [53, 58, 62, 65, 69], chordTones: [5, 7, 9] }, // Bbmaj7
          { bass: 48, voicing: [55, 60, 62, 67, 72], chordTones: [6, 8, 10] }, // Csus2
          { bass: 45, voicing: [52, 57, 60, 64, 69], chordTones: [4, 6, 8] }, // Am7
          { bass: 45, voicing: [52, 57, 61, 64, 69], chordTones: [4, 7, 9] }, // A7 resolve
        ],
        nextWeights: [
          { id: 'C', weight: 0.55 },
          { id: 'A', weight: 0.45 },
        ],
      },
      C: {
        id: 'C',
        leadEnabled: false,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.7,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 69], chordTones: [0, 4, 7] },
          { bass: 38, voicing: [50, 57, 64, 69], chordTones: [0, 4, 8] },
          { bass: 43, voicing: [50, 55, 62, 67], chordTones: [3, 5, 7] },
          { bass: 45, voicing: [52, 57, 62, 69], chordTones: [4, 7, 9] },
        ],
        nextWeights: [
          { id: 'A', weight: 0.6 },
          { id: 'A2', weight: 0.4 },
        ],
      },
    },
  },

  adventure_castle: {
    mood: 'adventure_castle',
    bpm: 92,
    beatsPerBar: 4,
    swing: 0.08,
    rootMidi: 67, // G4
    scaleIntervals: MAJOR,
    reverbStyle: 'warm',
    reverbMix: 0.42,
    tapeCutoffHz: 3500,
    wobbleRateHz: 0.48,
    wobbleDepthSec: 0.0014,
    vinylGain: 0.038,
    fadeInSec: 1.6,
    style: 'adventure_castle',
    motifs: [
      [
        { step: 0, degreeDelta: 0, durSteps: 2, accent: 1.0, ornament: true },
        { step: 2, degreeDelta: 2, durSteps: 1, accent: 0.85 },
        { step: 3, degreeDelta: 3, durSteps: 1, accent: 0.8 },
        { step: 4, degreeDelta: 4, durSteps: 2, accent: 0.95 },
        { step: 6, degreeDelta: 2, durSteps: 2, accent: 0.82 },
      ],
      [
        { step: 0, degreeDelta: 4, durSteps: 3, accent: 0.95, ornament: true },
        { step: 3, degreeDelta: 5, durSteps: 1, accent: 0.78 },
        { step: 4, degreeDelta: 4, durSteps: 1, accent: 0.88 },
        { step: 5, degreeDelta: 3, durSteps: 1, accent: 0.8 },
        { step: 6, degreeDelta: 2, durSteps: 2, accent: 0.9 },
      ],
      [
        { step: 0, degreeDelta: 2, durSteps: 1, accent: 0.85 },
        { step: 1, degreeDelta: 3, durSteps: 1, accent: 0.78 },
        { step: 2, degreeDelta: 4, durSteps: 2, accent: 0.95 },
        { step: 4, degreeDelta: 6, durSteps: 2, accent: 0.9, ornament: true },
        { step: 6, degreeDelta: 4, durSteps: 2, accent: 0.8 },
      ],
      [
        { step: 2, degreeDelta: 0, durSteps: 2, accent: 0.88 },
        { step: 4, degreeDelta: 1, durSteps: 2, accent: 0.84 },
        { step: 6, degreeDelta: 2, durSteps: 2, accent: 0.92 },
      ],
    ],
    sections: {
      A: {
        id: 'A',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.8,
        leadOctaveShift: 0,
        bars: [
          { bass: 43, voicing: [55, 59, 62, 66, 69], chordTones: [0, 2, 4] }, // Gmaj9
          { bass: 40, voicing: [52, 55, 59, 62, 66], chordTones: [5, 7, 9] }, // Em9
          { bass: 48, voicing: [55, 60, 64, 67, 71], chordTones: [3, 5, 7] }, // Cmaj7
          { bass: 50, voicing: [54, 57, 62, 64, 69], chordTones: [4, 6, 8] }, // Dadd9
          { bass: 43, voicing: [55, 59, 62, 67, 71], chordTones: [0, 2, 4] }, // Gmaj7
          { bass: 47, voicing: [54, 59, 62, 66, 69], chordTones: [2, 4, 6] }, // Bm7
          { bass: 45, voicing: [52, 57, 60, 64, 67], chordTones: [1, 3, 5] }, // Am7
          { bass: 50, voicing: [55, 57, 62, 66, 69], chordTones: [4, 6, 8] }, // Dsus4->D
        ],
        nextWeights: [
          { id: 'A2', weight: 0.6 },
          { id: 'B', weight: 0.4 },
        ],
      },
      A2: {
        id: 'A2',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.9,
        leadOctaveShift: 0,
        bars: [
          { bass: 43, voicing: [55, 59, 62, 66, 69], chordTones: [0, 2, 4] },
          { bass: 42, voicing: [54, 57, 62, 66, 69], chordTones: [4, 6, 8] }, // D/F#
          { bass: 40, voicing: [52, 55, 59, 62, 67], chordTones: [5, 7, 9] }, // Em7
          { bass: 47, voicing: [54, 59, 62, 66, 71], chordTones: [2, 4, 6] }, // Bm7
          { bass: 48, voicing: [55, 60, 64, 67, 69], chordTones: [3, 5, 7] }, // C6/9
          { bass: 45, voicing: [52, 57, 60, 64, 69], chordTones: [1, 3, 5] }, // Am9
          { bass: 48, voicing: [55, 60, 62, 67, 71], chordTones: [3, 5, 7] }, // Cmaj9
          { bass: 50, voicing: [54, 57, 60, 64, 69], chordTones: [4, 6, 8] }, // D9
        ],
        nextWeights: [
          { id: 'B', weight: 0.65 },
          { id: 'C', weight: 0.35 },
        ],
      },
      B: {
        id: 'B',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.95,
        leadOctaveShift: 0,
        bars: [
          { bass: 45, voicing: [52, 57, 60, 64, 67], chordTones: [1, 3, 5] }, // Am7 (Dorian feel)
          { bass: 50, voicing: [54, 57, 62, 66, 69], chordTones: [4, 6, 8] }, // D
          { bass: 47, voicing: [54, 59, 62, 66, 69], chordTones: [2, 4, 6] }, // Bm7
          { bass: 40, voicing: [52, 55, 59, 64, 66], chordTones: [5, 7, 9] }, // Em9
          { bass: 48, voicing: [55, 60, 64, 67, 71], chordTones: [3, 5, 7] }, // Cmaj7
          { bass: 45, voicing: [52, 57, 60, 64, 67], chordTones: [1, 3, 5] }, // Am7
          { bass: 41, voicing: [53, 57, 60, 64, 67], chordTones: [2, 4, 6] }, // Fmaj7 modal borrow!
          { bass: 50, voicing: [54, 57, 62, 64, 69], chordTones: [4, 6, 8] }, // Dadd9
        ],
        nextWeights: [
          { id: 'C', weight: 0.5 },
          { id: 'A', weight: 0.5 },
        ],
      },
      C: {
        id: 'C',
        leadEnabled: false,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.68,
        leadOctaveShift: 0,
        bars: [
          { bass: 43, voicing: [55, 62, 66, 69], chordTones: [0, 4, 7] },
          { bass: 48, voicing: [55, 60, 64, 69], chordTones: [3, 5, 7] },
          { bass: 45, voicing: [52, 57, 60, 67], chordTones: [1, 3, 5] },
          { bass: 50, voicing: [54, 57, 62, 69], chordTones: [4, 6, 8] },
        ],
        nextWeights: [
          { id: 'A', weight: 0.55 },
          { id: 'A2', weight: 0.45 },
        ],
      },
    },
  },

  town_castle: {
    mood: 'town_castle',
    bpm: 88,
    beatsPerBar: 3, // Whimsical medieval pastoral waltz!
    swing: 0.04,
    rootMidi: 60, // C4
    scaleIntervals: MAJOR,
    reverbStyle: 'warm',
    reverbMix: 0.48,
    tapeCutoffHz: 3650,
    wobbleRateHz: 0.36,
    wobbleDepthSec: 0.0013,
    vinylGain: 0.04,
    fadeInSec: 1.5,
    style: 'town_castle',
    motifs: [
      [
        { step: 0, degreeDelta: 0, durSteps: 2, accent: 1.0, ornament: true },
        { step: 2, degreeDelta: 2, durSteps: 1, accent: 0.8 },
        { step: 3, degreeDelta: 4, durSteps: 2, accent: 0.92 },
        { step: 5, degreeDelta: 3, durSteps: 1, accent: 0.76 },
      ],
      [
        { step: 0, degreeDelta: 4, durSteps: 3, accent: 0.95, ornament: true },
        { step: 3, degreeDelta: 2, durSteps: 1, accent: 0.82 },
        { step: 4, degreeDelta: 1, durSteps: 2, accent: 0.85 },
      ],
      [
        { step: 0, degreeDelta: 2, durSteps: 1, accent: 0.86 },
        { step: 1, degreeDelta: 3, durSteps: 1, accent: 0.78 },
        { step: 2, degreeDelta: 4, durSteps: 2, accent: 0.94 },
        { step: 4, degreeDelta: 5, durSteps: 2, accent: 0.88 },
      ],
    ],
    sections: {
      A: {
        id: 'A',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.75,
        leadOctaveShift: 12,
        bars: [
          { bass: 48, voicing: [55, 60, 64, 67, 71], chordTones: [0, 2, 4] }, // Cmaj7
          { bass: 43, voicing: [55, 59, 62, 67, 69], chordTones: [4, 6, 8] }, // Gadd9
          { bass: 45, voicing: [52, 57, 60, 64, 67], chordTones: [5, 7, 9] }, // Am7
          { bass: 40, voicing: [52, 55, 59, 62, 67], chordTones: [2, 4, 6] }, // Em7
          { bass: 41, voicing: [53, 57, 60, 64, 67], chordTones: [3, 5, 7] }, // Fmaj9
          { bass: 48, voicing: [52, 55, 60, 64, 67], chordTones: [0, 2, 4] }, // C/E
          { bass: 38, voicing: [50, 57, 60, 65, 69], chordTones: [1, 3, 5] }, // Dm7
          { bass: 43, voicing: [50, 55, 59, 62, 65], chordTones: [4, 6, 8] }, // G7
        ],
        nextWeights: [
          { id: 'A2', weight: 0.55 },
          { id: 'B', weight: 0.45 },
        ],
      },
      A2: {
        id: 'A2',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.85,
        leadOctaveShift: 12,
        bars: [
          { bass: 48, voicing: [55, 60, 64, 67, 71], chordTones: [0, 2, 4] },
          { bass: 47, voicing: [55, 59, 62, 67, 71], chordTones: [4, 6, 8] }, // G/B
          { bass: 45, voicing: [52, 57, 60, 64, 69], chordTones: [5, 7, 9] }, // Am9
          { bass: 41, voicing: [53, 57, 60, 64, 69], chordTones: [3, 5, 7] }, // Fmaj7
          { bass: 38, voicing: [50, 57, 60, 65, 69], chordTones: [1, 3, 5] }, // Dm9
          { bass: 43, voicing: [50, 55, 59, 64, 67], chordTones: [4, 6, 8] }, // G6
          { bass: 48, voicing: [55, 60, 62, 67, 71], chordTones: [0, 2, 4] }, // Cmaj9
          { bass: 43, voicing: [55, 59, 62, 65, 69], chordTones: [4, 6, 8] }, // G9
        ],
        nextWeights: [
          { id: 'B', weight: 0.65 },
          { id: 'C', weight: 0.35 },
        ],
      },
      B: {
        id: 'B',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.88,
        leadOctaveShift: 12,
        bars: [
          { bass: 38, voicing: [50, 57, 60, 65, 69], chordTones: [1, 3, 5] }, // Dm9
          { bass: 43, voicing: [50, 55, 59, 62, 67], chordTones: [4, 6, 8] }, // G
          { bass: 40, voicing: [52, 55, 59, 64, 67], chordTones: [2, 4, 6] }, // Em7
          { bass: 45, voicing: [52, 57, 60, 64, 67], chordTones: [5, 7, 9] }, // Am7
          { bass: 41, voicing: [53, 57, 60, 64, 69], chordTones: [3, 5, 7] }, // Fmaj7
          { bass: 46, voicing: [53, 58, 62, 65, 69], chordTones: [3, 6, 8] }, // Bbmaj7 whimsical touch
          { bass: 43, voicing: [50, 55, 60, 62, 67], chordTones: [4, 6, 8] }, // Gsus4
          { bass: 43, voicing: [50, 55, 59, 62, 67], chordTones: [4, 6, 8] }, // G
        ],
        nextWeights: [
          { id: 'C', weight: 0.5 },
          { id: 'A', weight: 0.5 },
        ],
      },
      C: {
        id: 'C',
        leadEnabled: false,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.6,
        leadOctaveShift: 12,
        bars: [
          { bass: 48, voicing: [55, 60, 64, 67], chordTones: [0, 2, 4] },
          { bass: 41, voicing: [53, 57, 60, 64], chordTones: [3, 5, 7] },
          { bass: 45, voicing: [52, 57, 60, 64], chordTones: [5, 7, 9] },
          { bass: 43, voicing: [50, 55, 59, 62], chordTones: [4, 6, 8] },
        ],
        nextWeights: [
          { id: 'A', weight: 0.6 },
          { id: 'A2', weight: 0.4 },
        ],
      },
    },
  },

  adventure_necropolis: {
    mood: 'adventure_necropolis',
    bpm: 78,
    beatsPerBar: 4,
    swing: 0.05,
    rootMidi: 62, // D4
    scaleIntervals: HARMONIC_MINOR,
    reverbStyle: 'cathedral',
    reverbMix: 0.64,
    tapeCutoffHz: 2650,
    wobbleRateHz: 0.62,
    wobbleDepthSec: 0.0024,
    vinylGain: 0.048,
    fadeInSec: 1.7,
    style: 'adventure_necropolis',
    motifs: [
      [
        { step: 0, degreeDelta: 0, durSteps: 2, accent: 0.95, ornament: true },
        { step: 2, degreeDelta: 2, durSteps: 1, accent: 0.8 },
        { step: 3, degreeDelta: 4, durSteps: 1, accent: 0.88 },
        { step: 4, degreeDelta: 5, durSteps: 2, accent: 0.95 }, // b6 haunting peak
        { step: 6, degreeDelta: 4, durSteps: 2, accent: 0.82 },
      ],
      [
        { step: 0, degreeDelta: 6, durSteps: 2, accent: 0.92 }, // leading tone C#
        { step: 2, degreeDelta: 7, durSteps: 2, accent: 0.96, ornament: true },
        { step: 4, degreeDelta: 5, durSteps: 2, accent: 0.88 },
        { step: 6, degreeDelta: 4, durSteps: 2, accent: 0.8 },
      ],
      [
        { step: 1, degreeDelta: 4, durSteps: 1, accent: 0.78 },
        { step: 2, degreeDelta: 2, durSteps: 2, accent: 0.9 },
        { step: 4, degreeDelta: 1, durSteps: 2, accent: 0.84 },
        { step: 6, degreeDelta: 0, durSteps: 2, accent: 0.9 },
      ],
    ],
    sections: {
      A: {
        id: 'A',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.88,
        leadOctaveShift: 12,
        bars: [
          { bass: 38, voicing: [50, 53, 57, 62, 65], chordTones: [0, 2, 4] }, // Dm
          { bass: 46, voicing: [50, 53, 58, 62, 69], chordTones: [5, 7, 9] }, // Bbmaj7
          { bass: 43, voicing: [50, 55, 58, 62, 65], chordTones: [3, 5, 7] }, // Gm7
          { bass: 45, voicing: [52, 55, 61, 64, 67], chordTones: [4, 6, 8] }, // A7
          { bass: 38, voicing: [50, 53, 57, 61, 65], chordTones: [0, 2, 4] }, // Dm(maj7) eerie!
          { bass: 43, voicing: [50, 55, 58, 62, 69], chordTones: [3, 5, 7] }, // Gm9
          { bass: 40, voicing: [52, 55, 58, 62, 65], chordTones: [1, 3, 5] }, // Em7b5
          { bass: 45, voicing: [52, 58, 61, 64, 67], chordTones: [4, 6, 8] }, // A7b9
        ],
        nextWeights: [
          { id: 'A2', weight: 0.6 },
          { id: 'B', weight: 0.4 },
        ],
      },
      A2: {
        id: 'A2',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.96,
        leadOctaveShift: 12,
        bars: [
          { bass: 38, voicing: [50, 53, 57, 62, 65], chordTones: [0, 2, 4] },
          { bass: 37, voicing: [49, 55, 58, 61, 64], chordTones: [6, 8, 10] }, // C#dim7
          { bass: 38, voicing: [50, 53, 57, 62, 69], chordTones: [0, 2, 4] },
          { bass: 46, voicing: [50, 53, 58, 62, 65], chordTones: [5, 7, 9] },
          { bass: 43, voicing: [50, 55, 58, 62, 65], chordTones: [3, 5, 7] },
          { bass: 41, voicing: [53, 57, 61, 64, 69], chordTones: [2, 4, 6] }, // Faug/maj7
          { bass: 40, voicing: [52, 55, 58, 62, 65], chordTones: [1, 3, 5] },
          { bass: 45, voicing: [52, 57, 61, 64, 67], chordTones: [4, 6, 8] },
        ],
        nextWeights: [
          { id: 'B', weight: 0.65 },
          { id: 'C', weight: 0.35 },
        ],
      },
      B: {
        id: 'B',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 1.0,
        leadOctaveShift: 12,
        bars: [
          { bass: 43, voicing: [50, 55, 58, 62, 65], chordTones: [3, 5, 7] }, // Gm7
          { bass: 45, voicing: [52, 57, 60, 64, 67], chordTones: [4, 6, 8] }, // Am7
          { bass: 46, voicing: [53, 58, 62, 65, 69], chordTones: [5, 7, 9] }, // Bbmaj7
          { bass: 45, voicing: [52, 58, 61, 64, 69], chordTones: [4, 6, 8] }, // A7b9
          { bass: 39, voicing: [51, 55, 58, 62, 67], chordTones: [1, 3, 5] }, // Ebmaj7 Phrygian color!
          { bass: 38, voicing: [50, 53, 57, 62, 65], chordTones: [0, 2, 4] }, // Dm
          { bass: 40, voicing: [52, 55, 58, 62, 65], chordTones: [1, 3, 5] }, // Em7b5
          { bass: 45, voicing: [52, 57, 61, 64, 67], chordTones: [4, 6, 8] }, // A7
        ],
        nextWeights: [
          { id: 'C', weight: 0.55 },
          { id: 'A', weight: 0.45 },
        ],
      },
      C: {
        id: 'C',
        leadEnabled: false,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.72,
        leadOctaveShift: 12,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 65], chordTones: [0, 2, 4] },
          { bass: 38, voicing: [50, 58, 62, 65], chordTones: [0, 4, 5] },
          { bass: 38, voicing: [50, 57, 61, 64], chordTones: [0, 4, 6] },
          { bass: 38, voicing: [50, 57, 62, 65], chordTones: [0, 2, 4] },
        ],
        nextWeights: [
          { id: 'A', weight: 0.55 },
          { id: 'A2', weight: 0.45 },
        ],
      },
    },
  },

  town_necropolis: {
    mood: 'town_necropolis',
    bpm: 72,
    beatsPerBar: 3, // Haunting gothic music-box waltz!
    swing: 0.03,
    rootMidi: 60, // C4
    scaleIntervals: HARMONIC_MINOR,
    reverbStyle: 'cathedral',
    reverbMix: 0.7,
    tapeCutoffHz: 2550,
    wobbleRateHz: 0.68,
    wobbleDepthSec: 0.0026,
    vinylGain: 0.052,
    fadeInSec: 1.7,
    style: 'town_necropolis',
    motifs: [
      [
        { step: 0, degreeDelta: 4, durSteps: 2, accent: 0.95, ornament: true },
        { step: 2, degreeDelta: 5, durSteps: 1, accent: 0.85 },
        { step: 3, degreeDelta: 4, durSteps: 1, accent: 0.8 },
        { step: 4, degreeDelta: 2, durSteps: 2, accent: 0.9 },
      ],
      [
        { step: 0, degreeDelta: 0, durSteps: 1, accent: 0.85 },
        { step: 1, degreeDelta: 2, durSteps: 1, accent: 0.8 },
        { step: 2, degreeDelta: 4, durSteps: 2, accent: 0.95 },
        { step: 4, degreeDelta: 6, durSteps: 2, accent: 0.9 },
      ],
      [
        { step: 0, degreeDelta: 7, durSteps: 2, accent: 0.95 },
        { step: 2, degreeDelta: 6, durSteps: 1, accent: 0.82 },
        { step: 3, degreeDelta: 5, durSteps: 2, accent: 0.9 },
        { step: 5, degreeDelta: 4, durSteps: 1, accent: 0.78 },
      ],
    ],
    sections: {
      A: {
        id: 'A',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.88,
        leadOctaveShift: 12,
        bars: [
          { bass: 36, voicing: [48, 51, 55, 60, 63], chordTones: [0, 2, 4] }, // Cm
          { bass: 44, voicing: [48, 51, 56, 60, 67], chordTones: [5, 7, 9] }, // Abmaj7
          { bass: 41, voicing: [48, 53, 56, 60, 63], chordTones: [3, 5, 7] }, // Fm7
          { bass: 43, voicing: [50, 53, 59, 62, 65], chordTones: [4, 6, 8] }, // G7
          { bass: 36, voicing: [48, 51, 55, 59, 63], chordTones: [0, 2, 4] }, // Cm(maj7)
          { bass: 41, voicing: [48, 53, 56, 60, 67], chordTones: [3, 5, 7] }, // Fm9
          { bass: 38, voicing: [50, 53, 56, 60, 63], chordTones: [1, 3, 5] }, // Dm7b5
          { bass: 43, voicing: [50, 56, 59, 62, 65], chordTones: [4, 6, 8] }, // G7b9
        ],
        nextWeights: [
          { id: 'A2', weight: 0.6 },
          { id: 'B', weight: 0.4 },
        ],
      },
      A2: {
        id: 'A2',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.95,
        leadOctaveShift: 12,
        bars: [
          { bass: 36, voicing: [48, 51, 55, 60, 63], chordTones: [0, 2, 4] },
          { bass: 35, voicing: [47, 53, 56, 59, 62], chordTones: [6, 8, 10] }, // Bdim7
          { bass: 36, voicing: [48, 51, 55, 60, 67], chordTones: [0, 2, 4] },
          { bass: 44, voicing: [48, 51, 56, 60, 63], chordTones: [5, 7, 9] },
          { bass: 41, voicing: [48, 53, 56, 60, 63], chordTones: [3, 5, 7] },
          { bass: 39, voicing: [51, 55, 59, 62, 67], chordTones: [2, 4, 6] }, // Ebaug/maj7
          { bass: 38, voicing: [50, 53, 56, 60, 63], chordTones: [1, 3, 5] },
          { bass: 43, voicing: [50, 55, 59, 62, 65], chordTones: [4, 6, 8] },
        ],
        nextWeights: [
          { id: 'B', weight: 0.65 },
          { id: 'C', weight: 0.35 },
        ],
      },
      B: {
        id: 'B',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 1.0,
        leadOctaveShift: 12,
        bars: [
          { bass: 41, voicing: [48, 53, 56, 60, 63], chordTones: [3, 5, 7] },
          { bass: 37, voicing: [49, 53, 56, 60, 65], chordTones: [1, 3, 5] }, // Dbmaj7 Neapolitan!
          { bass: 43, voicing: [50, 55, 59, 62, 65], chordTones: [4, 6, 8] }, // G7
          { bass: 36, voicing: [48, 51, 55, 60, 63], chordTones: [0, 2, 4] }, // Cm
          { bass: 44, voicing: [48, 51, 56, 60, 67], chordTones: [5, 7, 9] },
          { bass: 38, voicing: [50, 53, 56, 60, 63], chordTones: [1, 3, 5] },
          { bass: 43, voicing: [50, 56, 59, 62, 67], chordTones: [4, 6, 8] },
          { bass: 36, voicing: [48, 51, 55, 60, 63], chordTones: [0, 2, 4] },
        ],
        nextWeights: [
          { id: 'C', weight: 0.55 },
          { id: 'A', weight: 0.45 },
        ],
      },
      C: {
        id: 'C',
        leadEnabled: false,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.75,
        leadOctaveShift: 12,
        bars: [
          { bass: 36, voicing: [48, 55, 60, 63], chordTones: [0, 2, 4] },
          { bass: 36, voicing: [48, 56, 60, 63], chordTones: [0, 4, 5] },
          { bass: 36, voicing: [48, 55, 59, 62], chordTones: [0, 4, 6] },
          { bass: 36, voicing: [48, 55, 60, 63], chordTones: [0, 2, 4] },
        ],
        nextWeights: [
          { id: 'A', weight: 0.55 },
          { id: 'A2', weight: 0.45 },
        ],
      },
    },
  },

  combat_castle: {
    mood: 'combat_castle',
    bpm: 118,
    beatsPerBar: 4,
    swing: 0.03,
    rootMidi: 62, // D4
    scaleIntervals: DORIAN,
    reverbStyle: 'warm',
    reverbMix: 0.34,
    tapeCutoffHz: 4200,
    wobbleRateHz: 0.35,
    wobbleDepthSec: 0.0009,
    vinylGain: 0.022,
    fadeInSec: 1.25,
    style: 'combat_castle',
    motifs: [
      [
        { step: 0, degreeDelta: 0, durSteps: 2, accent: 1.0 },
        { step: 2, degreeDelta: 4, durSteps: 1, accent: 0.9 },
        { step: 3, degreeDelta: 4, durSteps: 1, accent: 0.85 },
        { step: 4, degreeDelta: 5, durSteps: 2, accent: 1.0 },
        { step: 6, degreeDelta: 4, durSteps: 2, accent: 0.9 },
      ],
      [
        { step: 0, degreeDelta: 4, durSteps: 1, accent: 0.95 },
        { step: 1, degreeDelta: 3, durSteps: 1, accent: 0.8 },
        { step: 2, degreeDelta: 2, durSteps: 2, accent: 0.95 },
        { step: 4, degreeDelta: 0, durSteps: 2, accent: 1.0 },
        { step: 6, degreeDelta: 2, durSteps: 2, accent: 0.88 },
      ],
      [
        { step: 0, degreeDelta: 7, durSteps: 3, accent: 1.0, ornament: true },
        { step: 3, degreeDelta: 6, durSteps: 1, accent: 0.85 },
        { step: 4, degreeDelta: 4, durSteps: 2, accent: 0.95 },
        { step: 6, degreeDelta: 5, durSteps: 2, accent: 0.92 },
      ],
    ],
    sections: {
      A: {
        id: 'A',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.85,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 65], chordTones: [0, 2, 4] }, // Dm
          { bass: 38, voicing: [50, 57, 62, 69], chordTones: [0, 4, 7] },
          { bass: 48, voicing: [55, 60, 64, 67], chordTones: [6, 8, 10] }, // C
          { bass: 43, voicing: [50, 55, 59, 67], chordTones: [3, 5, 7] }, // G
          { bass: 46, voicing: [53, 58, 62, 65], chordTones: [5, 7, 9] }, // Bb
          { bass: 48, voicing: [55, 60, 64, 67], chordTones: [6, 8, 10] }, // C
          { bass: 45, voicing: [52, 57, 62, 64], chordTones: [4, 7, 9] }, // Asus4
          { bass: 45, voicing: [52, 57, 60, 64], chordTones: [4, 6, 8] }, // Am
        ],
        nextWeights: [
          { id: 'A2', weight: 0.55 },
          { id: 'B', weight: 0.45 },
        ],
      },
      A2: {
        id: 'A2',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.95,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 65], chordTones: [0, 2, 4] },
          { bass: 41, voicing: [53, 57, 60, 65], chordTones: [2, 4, 6] }, // F
          { bass: 43, voicing: [50, 55, 59, 67], chordTones: [3, 5, 7] }, // G
          { bass: 38, voicing: [50, 57, 62, 65], chordTones: [0, 2, 4] }, // Dm
          { bass: 46, voicing: [53, 58, 62, 65], chordTones: [5, 7, 9] }, // Bb
          { bass: 43, voicing: [50, 55, 59, 62], chordTones: [3, 5, 7] }, // G
          { bass: 45, voicing: [52, 57, 60, 64], chordTones: [4, 6, 8] }, // Am
          { bass: 48, voicing: [55, 60, 62, 67], chordTones: [6, 8, 10] }, // Csus2
        ],
        nextWeights: [
          { id: 'B', weight: 0.7 },
          { id: 'C', weight: 0.3 },
        ],
      },
      B: {
        id: 'B',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 1.0,
        leadOctaveShift: 0,
        bars: [
          { bass: 41, voicing: [53, 57, 60, 65], chordTones: [2, 4, 6] }, // F
          { bass: 48, voicing: [55, 60, 64, 67], chordTones: [6, 8, 10] }, // C
          { bass: 43, voicing: [50, 55, 59, 67], chordTones: [3, 5, 7] }, // G
          { bass: 38, voicing: [50, 57, 62, 65], chordTones: [0, 2, 4] }, // Dm
          { bass: 46, voicing: [53, 58, 62, 65], chordTones: [5, 7, 9] }, // Bb
          { bass: 41, voicing: [53, 57, 60, 65], chordTones: [2, 4, 6] }, // F
          { bass: 43, voicing: [50, 55, 59, 67], chordTones: [3, 5, 7] }, // G
          { bass: 45, voicing: [52, 57, 61, 64], chordTones: [4, 7, 9] }, // A
        ],
        nextWeights: [
          { id: 'A', weight: 0.6 },
          { id: 'C', weight: 0.4 },
        ],
      },
      C: {
        id: 'C',
        leadEnabled: false,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.72,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 65], chordTones: [0, 2, 4] },
          { bass: 38, voicing: [50, 57, 62, 69], chordTones: [0, 4, 7] },
          { bass: 43, voicing: [50, 55, 59, 67], chordTones: [3, 5, 7] },
          { bass: 45, voicing: [52, 57, 62, 64], chordTones: [4, 7, 9] },
        ],
        nextWeights: [
          { id: 'A', weight: 0.5 },
          { id: 'A2', weight: 0.5 },
        ],
      },
    },
  },

  combat_necropolis: {
    mood: 'combat_necropolis',
    bpm: 114,
    beatsPerBar: 4,
    swing: 0.02,
    rootMidi: 64, // E4
    scaleIntervals: PHRYGIAN_DOM,
    reverbStyle: 'cathedral',
    reverbMix: 0.48,
    tapeCutoffHz: 3350,
    wobbleRateHz: 0.52,
    wobbleDepthSec: 0.0016,
    vinylGain: 0.028,
    fadeInSec: 1.25,
    style: 'combat_necropolis',
    motifs: [
      [
        { step: 0, degreeDelta: 0, durSteps: 2, accent: 1.0 },
        { step: 2, degreeDelta: 1, durSteps: 1, accent: 0.92 }, // menacing b2
        { step: 3, degreeDelta: 0, durSteps: 1, accent: 0.85 },
        { step: 4, degreeDelta: 4, durSteps: 2, accent: 0.96 },
        { step: 6, degreeDelta: 5, durSteps: 2, accent: 0.9 }, // b6
      ],
      [
        { step: 0, degreeDelta: 4, durSteps: 1, accent: 0.92 },
        { step: 1, degreeDelta: 5, durSteps: 1, accent: 0.85 },
        { step: 2, degreeDelta: 4, durSteps: 2, accent: 0.95 },
        { step: 4, degreeDelta: 2, durSteps: 2, accent: 0.9 },
        { step: 6, degreeDelta: 1, durSteps: 2, accent: 0.94 },
      ],
      [
        { step: 0, degreeDelta: 7, durSteps: 2, accent: 1.0 },
        { step: 2, degreeDelta: 5, durSteps: 2, accent: 0.9 },
        { step: 4, degreeDelta: 4, durSteps: 2, accent: 0.92 },
        { step: 6, degreeDelta: 1, durSteps: 2, accent: 0.88 },
      ],
    ],
    sections: {
      A: {
        id: 'A',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.92,
        leadOctaveShift: 12,
        bars: [
          { bass: 40, voicing: [52, 55, 59, 64], chordTones: [0, 2, 4] }, // Em
          { bass: 41, voicing: [53, 57, 60, 64], chordTones: [1, 3, 5] }, // Fmaj7 (Phrygian bII!)
          { bass: 40, voicing: [52, 56, 59, 64], chordTones: [0, 2, 4] }, // E (Phrygian Dom)
          { bass: 45, voicing: [52, 57, 60, 64], chordTones: [3, 5, 7] }, // Am
          { bass: 48, voicing: [55, 60, 64, 67], chordTones: [5, 7, 9] }, // C
          { bass: 41, voicing: [53, 57, 60, 65], chordTones: [1, 3, 5] }, // F
          { bass: 38, voicing: [50, 53, 57, 62], chordTones: [6, 8, 10] }, // Dm
          { bass: 47, voicing: [51, 57, 59, 63], chordTones: [4, 6, 8] }, // B7
        ],
        nextWeights: [
          { id: 'A2', weight: 0.6 },
          { id: 'B', weight: 0.4 },
        ],
      },
      A2: {
        id: 'A2',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 1.0,
        leadOctaveShift: 12,
        bars: [
          { bass: 40, voicing: [52, 55, 59, 64], chordTones: [0, 2, 4] },
          { bass: 40, voicing: [52, 56, 59, 62], chordTones: [0, 2, 4] },
          { bass: 41, voicing: [53, 57, 60, 65], chordTones: [1, 3, 5] },
          { bass: 43, voicing: [50, 55, 58, 62], chordTones: [2, 4, 6] }, // Gm dark twist
          { bass: 45, voicing: [52, 57, 60, 64], chordTones: [3, 5, 7] },
          { bass: 41, voicing: [53, 57, 60, 64], chordTones: [1, 3, 5] },
          { bass: 47, voicing: [51, 57, 59, 64], chordTones: [4, 6, 8] },
          { bass: 47, voicing: [51, 57, 59, 63], chordTones: [4, 6, 8] },
        ],
        nextWeights: [
          { id: 'B', weight: 0.65 },
          { id: 'C', weight: 0.35 },
        ],
      },
      B: {
        id: 'B',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 1.0,
        leadOctaveShift: 12,
        bars: [
          { bass: 45, voicing: [52, 57, 60, 64], chordTones: [3, 5, 7] }, // Am
          { bass: 41, voicing: [53, 57, 60, 65], chordTones: [1, 3, 5] }, // F
          { bass: 38, voicing: [50, 53, 57, 62], chordTones: [6, 8, 10] }, // Dm
          { bass: 40, voicing: [52, 56, 59, 64], chordTones: [0, 2, 4] }, // E
          { bass: 48, voicing: [55, 60, 64, 67], chordTones: [5, 7, 9] }, // C
          { bass: 46, voicing: [53, 58, 62, 65], chordTones: [4, 6, 8] }, // Bb tritone tension!
          { bass: 47, voicing: [51, 57, 59, 63], chordTones: [4, 6, 8] }, // B7
          { bass: 40, voicing: [52, 55, 59, 64], chordTones: [0, 2, 4] }, // Em
        ],
        nextWeights: [
          { id: 'A', weight: 0.6 },
          { id: 'C', weight: 0.4 },
        ],
      },
      C: {
        id: 'C',
        leadEnabled: false,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 0.8,
        leadOctaveShift: 12,
        bars: [
          { bass: 40, voicing: [52, 59, 64, 65], chordTones: [0, 1, 4] },
          { bass: 40, voicing: [52, 59, 64, 67], chordTones: [0, 2, 4] },
          { bass: 41, voicing: [53, 57, 60, 64], chordTones: [1, 3, 5] },
          { bass: 47, voicing: [51, 57, 59, 63], chordTones: [4, 6, 8] },
        ],
        nextWeights: [
          { id: 'A', weight: 0.55 },
          { id: 'A2', weight: 0.45 },
        ],
      },
    },
  },

  victory: {
    mood: 'victory',
    bpm: 100,
    beatsPerBar: 4,
    swing: 0.03,
    rootMidi: 62, // D4 Major
    scaleIntervals: MAJOR,
    reverbStyle: 'warm',
    reverbMix: 0.55,
    tapeCutoffHz: 4100,
    wobbleRateHz: 0.32,
    wobbleDepthSec: 0.0011,
    vinylGain: 0.03,
    fadeInSec: 0.45,
    style: 'victory',
    motifs: [
      [
        { step: 0, degreeDelta: 0, durSteps: 2, accent: 1.0 },
        { step: 2, degreeDelta: 2, durSteps: 1, accent: 0.9 },
        { step: 3, degreeDelta: 4, durSteps: 1, accent: 0.95 },
        { step: 4, degreeDelta: 7, durSteps: 4, accent: 1.05, ornament: true },
      ],
      [
        { step: 0, degreeDelta: 4, durSteps: 2, accent: 0.95 },
        { step: 2, degreeDelta: 5, durSteps: 2, accent: 0.92 },
        { step: 4, degreeDelta: 6, durSteps: 2, accent: 0.96 },
        { step: 6, degreeDelta: 7, durSteps: 2, accent: 1.0 },
      ],
    ],
    sections: {
      // Triumphant brass + harp fanfare
      A: {
        id: 'A',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: true,
        padIntensity: 1.0,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 66, 69], chordTones: [0, 2, 4] }, // D
          { bass: 43, voicing: [55, 59, 62, 66, 69], chordTones: [3, 5, 7] }, // Gmaj9
          { bass: 45, voicing: [52, 57, 61, 64, 69], chordTones: [4, 6, 8] }, // A
          { bass: 38, voicing: [50, 57, 62, 66, 69], chordTones: [0, 2, 4] }, // D
          { bass: 47, voicing: [54, 59, 62, 66, 69], chordTones: [5, 7, 9] }, // Bm7
          { bass: 43, voicing: [55, 59, 62, 67, 71], chordTones: [3, 5, 7] }, // G
          { bass: 45, voicing: [52, 57, 62, 64, 69], chordTones: [4, 6, 8] }, // Asus4->A
          { bass: 38, voicing: [50, 57, 62, 66, 74], chordTones: [0, 4, 7] }, // D radiant!
        ],
        nextWeights: [{ id: 'B', weight: 1.0 }],
      },
      // Settles into warm radiant pastoral epilogue
      A2: {
        id: 'A2',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.85,
        leadOctaveShift: 12,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 66, 69], chordTones: [0, 2, 4] },
          { bass: 43, voicing: [55, 59, 62, 66, 69], chordTones: [3, 5, 7] },
          { bass: 47, voicing: [54, 59, 62, 66, 69], chordTones: [5, 7, 9] },
          { bass: 45, voicing: [52, 57, 61, 64, 69], chordTones: [4, 6, 8] },
        ],
        nextWeights: [{ id: 'B', weight: 1.0 }],
      },
      B: {
        id: 'B',
        leadEnabled: false,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.72,
        leadOctaveShift: 12,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 66, 69], chordTones: [0, 2, 4] },
          { bass: 43, voicing: [55, 59, 62, 66, 69], chordTones: [3, 5, 7] },
          { bass: 40, voicing: [52, 55, 59, 62, 66], chordTones: [1, 3, 5] }, // Em9
          { bass: 45, voicing: [52, 57, 61, 64, 69], chordTones: [4, 6, 8] }, // A
        ],
        nextWeights: [
          { id: 'A2', weight: 0.45 },
          { id: 'C', weight: 0.55 },
        ],
      },
      C: {
        id: 'C',
        leadEnabled: false,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.65,
        leadOctaveShift: 12,
        bars: [
          { bass: 38, voicing: [50, 57, 62, 66, 69], chordTones: [0, 2, 4] },
          { bass: 47, voicing: [54, 59, 62, 66, 69], chordTones: [5, 7, 9] },
          { bass: 43, voicing: [55, 59, 62, 66, 69], chordTones: [3, 5, 7] },
          { bass: 38, voicing: [50, 57, 62, 66, 69], chordTones: [0, 4, 7] },
        ],
        nextWeights: [{ id: 'B', weight: 1.0 }],
      },
    },
  },

  defeat: {
    mood: 'defeat',
    bpm: 64,
    beatsPerBar: 4,
    swing: 0.02,
    rootMidi: 50, // D3 cello register
    scaleIntervals: NATURAL_MINOR,
    reverbStyle: 'cathedral',
    reverbMix: 0.72,
    tapeCutoffHz: 2250,
    wobbleRateHz: 0.45,
    wobbleDepthSec: 0.0022,
    vinylGain: 0.055,
    fadeInSec: 0.55,
    style: 'defeat',
    motifs: [
      [
        { step: 0, degreeDelta: 4, durSteps: 3, accent: 0.95 },
        { step: 3, degreeDelta: 3, durSteps: 1, accent: 0.8 },
        { step: 4, degreeDelta: 2, durSteps: 4, accent: 0.88 },
      ],
      [
        { step: 0, degreeDelta: 2, durSteps: 2, accent: 0.9 },
        { step: 2, degreeDelta: 1, durSteps: 2, accent: 0.84 },
        { step: 4, degreeDelta: 0, durSteps: 4, accent: 0.92 },
      ],
    ],
    sections: {
      A: {
        id: 'A',
        leadEnabled: true,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.92,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 53, 57, 62], chordTones: [0, 2, 4] }, // Dm
          { bass: 36, voicing: [48, 52, 55, 60], chordTones: [6, 8, 10] }, // C
          { bass: 34, voicing: [46, 50, 53, 58], chordTones: [5, 7, 9] }, // Bb
          { bass: 33, voicing: [45, 52, 57, 61], chordTones: [4, 6, 8] }, // A
          { bass: 43, voicing: [50, 55, 58, 62], chordTones: [3, 5, 7] }, // Gm
          { bass: 38, voicing: [50, 53, 57, 60], chordTones: [0, 2, 4] }, // Dm7
          { bass: 34, voicing: [46, 50, 53, 57], chordTones: [5, 7, 9] }, // Bbmaj7
          { bass: 33, voicing: [45, 52, 55, 61], chordTones: [4, 6, 8] }, // A7
        ],
        nextWeights: [{ id: 'B', weight: 1.0 }],
      },
      A2: {
        id: 'A2',
        leadEnabled: true,
        counterEnabled: false,
        drumsEnabled: false,
        padIntensity: 0.78,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 53, 57, 62], chordTones: [0, 2, 4] },
          { bass: 43, voicing: [50, 55, 58, 62], chordTones: [3, 5, 7] },
          { bass: 34, voicing: [46, 50, 53, 58], chordTones: [5, 7, 9] },
          { bass: 38, voicing: [50, 53, 57, 62], chordTones: [0, 2, 4] },
        ],
        nextWeights: [{ id: 'B', weight: 1.0 }],
      },
      B: {
        id: 'B',
        leadEnabled: false,
        counterEnabled: true,
        drumsEnabled: false,
        padIntensity: 0.65,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 53, 57, 62], chordTones: [0, 2, 4] },
          { bass: 34, voicing: [46, 50, 53, 58], chordTones: [5, 7, 9] },
          { bass: 43, voicing: [50, 55, 58, 62], chordTones: [3, 5, 7] },
          { bass: 33, voicing: [45, 52, 57, 60], chordTones: [4, 6, 8] },
        ],
        nextWeights: [
          { id: 'C', weight: 0.6 },
          { id: 'A2', weight: 0.4 },
        ],
      },
      C: {
        id: 'C',
        leadEnabled: false,
        counterEnabled: false,
        drumsEnabled: false,
        padIntensity: 0.55,
        leadOctaveShift: 0,
        bars: [
          { bass: 38, voicing: [50, 57, 62], chordTones: [0, 4, 7] },
          { bass: 38, voicing: [50, 53, 57], chordTones: [0, 2, 4] },
          { bass: 34, voicing: [46, 53, 57], chordTones: [5, 7, 9] },
          { bass: 38, voicing: [50, 57, 62], chordTones: [0, 4, 7] },
        ],
        nextWeights: [{ id: 'B', weight: 1.0 }],
      },
    },
  },
};

// --- Isolated Mood Channel with Tape Warmth, Wobble, Reverb & Vinyl Dust ---

class MoodChannel {
  public readonly mood: MusicMood;
  private readonly ctx: AudioContext;
  private readonly score: MoodScore;
  private readonly buffers: SharedAudioBuffers;

  private readonly channelGain: GainNode;
  private readonly dryInput: GainNode;
  private readonly tapeSaturator: WaveShaperNode;
  private readonly warmFilter: BiquadFilterNode;
  private readonly wobbleDelay: DelayNode;
  private readonly wobbleLfo: OscillatorNode;
  private readonly wobbleLfoGain: GainNode;
  private readonly reverbSend: GainNode;
  private readonly reverb: ConvolverNode;
  private readonly reverbWetGain: GainNode;

  private readonly vinylSource: AudioBufferSourceNode;
  private readonly vinylFilter: BiquadFilterNode;
  private readonly vinylGain: GainNode;

  private timerId: ReturnType<typeof setInterval> | null = null;
  private cleanupTimeoutId: ReturnType<typeof setTimeout> | null = null;

  private currentSectionId: SectionId = 'A';
  private barIndex = 0;
  private stepInBar = 0;
  private nextStepTime = 0;
  private totalBarsPlayed = 0;
  private activeMotif: readonly MotifStep[] = [];
  private motifStepCursor = 0;
  private motifTranspose = 0;
  private phraseRestBars = 0;
  private disposed = false;

  constructor(ctx: AudioContext, destination: AudioNode, score: MoodScore) {
    this.ctx = ctx;
    this.score = score;
    this.mood = score.mood;
    this.buffers = getSharedBuffers(ctx);

    const now = ctx.currentTime;

    // Master gain for smooth crossfading
    this.channelGain = ctx.createGain();
    this.channelGain.gain.setValueAtTime(0.0001, now);
    this.channelGain.connect(destination);

    // Dry lo-fi tape bus: dryInput -> tapeSaturator -> warmFilter -> wobbleDelay -> channelGain
    this.dryInput = ctx.createGain();
    this.dryInput.gain.value = 0.88;

    this.tapeSaturator = ctx.createWaveShaper();
    this.tapeSaturator.curve = this.buffers.tapeCurve;
    this.tapeSaturator.oversample = '2x';

    this.warmFilter = ctx.createBiquadFilter();
    this.warmFilter.type = 'lowpass';
    this.warmFilter.frequency.setValueAtTime(score.tapeCutoffHz, now);
    this.warmFilter.Q.setValueAtTime(0.65, now);

    this.wobbleDelay = ctx.createDelay(0.1);
    this.wobbleDelay.delayTime.setValueAtTime(0.012, now);

    this.wobbleLfo = ctx.createOscillator();
    this.wobbleLfo.type = 'sine';
    this.wobbleLfo.frequency.setValueAtTime(score.wobbleRateHz, now);

    this.wobbleLfoGain = ctx.createGain();
    this.wobbleLfoGain.gain.setValueAtTime(score.wobbleDepthSec, now);

    this.wobbleLfo.connect(this.wobbleLfoGain);
    this.wobbleLfoGain.connect(this.wobbleDelay.delayTime);
    this.wobbleLfo.start(now);

    this.dryInput.connect(this.tapeSaturator);
    this.tapeSaturator.connect(this.warmFilter);
    this.warmFilter.connect(this.wobbleDelay);
    this.wobbleDelay.connect(this.channelGain);

    // Lush convolution reverb bus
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

    // Subtle warm vinyl dust / room ambience layer
    this.vinylSource = ctx.createBufferSource();
    this.vinylSource.buffer = this.buffers.vinylDust;
    this.vinylSource.loop = true;

    this.vinylFilter = ctx.createBiquadFilter();
    this.vinylFilter.type = 'bandpass';
    this.vinylFilter.frequency.value = 1850;
    this.vinylFilter.Q.value = 0.55;

    this.vinylGain = ctx.createGain();
    this.vinylGain.gain.value = score.vinylGain;

    this.vinylSource.connect(this.vinylFilter);
    this.vinylFilter.connect(this.vinylGain);
    this.vinylGain.connect(this.channelGain);
    this.vinylSource.start(now, Math.random() * 2.0);
  }

  public start(fadeInSec: number): void {
    if (this.disposed) return;

    const now = this.ctx.currentTime;
    const rampSec = clamp(fadeInSec, 0.15, 3.0);

    this.channelGain.gain.cancelScheduledValues(now);
    this.channelGain.gain.setValueAtTime(0.0001, now);
    this.channelGain.gain.linearRampToValueAtTime(1.0, now + rampSec);

    this.nextStepTime = now + 0.06;
    this.prepareBarMotif();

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
    safeDisconnect(this.warmFilter);
    safeDisconnect(this.tapeSaturator);
    safeDisconnect(this.dryInput);
    safeDisconnect(this.reverbSend);
    safeDisconnect(this.reverb);
    safeDisconnect(this.reverbWetGain);
    safeDisconnect(this.channelGain);
  }

  // --- Lookahead Generative Scheduler ---

  private get eighthNoteSec(): number {
    return 60 / this.score.bpm / 2;
  }

  private get stepsPerBar(): number {
    return this.score.beatsPerBar * 2;
  }

  private scheduleLoop(): void {
    if (this.disposed) return;

    const horizon = this.ctx.currentTime + SCHEDULE_AHEAD_SEC;
    while (this.nextStepTime < horizon) {
      const isOffbeat = this.stepInBar % 2 === 1;
      const swingOffset = isOffbeat ? this.eighthNoteSec * this.score.swing : 0;
      const humanize = randRange(-0.006, 0.006);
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
    this.totalBarsPlayed += 1;
    const section = this.score.sections[this.currentSectionId];
    this.barIndex += 1;

    if (this.barIndex >= section.bars.length) {
      this.barIndex = 0;
      this.currentSectionId = chooseWeightedSection(section.nextWeights);
    }

    if (this.phraseRestBars > 0) {
      this.phraseRestBars -= 1;
    }

    this.prepareBarMotif();
  }

  private prepareBarMotif(): void {
    this.motifStepCursor = 0;
    const motifs = this.score.motifs;
    // Choose a motif and occasionally transpose or leave breathing space
    const baseMotif = pickRandom(motifs);

    // Subtle organic breathing: every ~5-7 bars, take a 1-bar melodic rest so counter-melody shines
    if (
      this.totalBarsPlayed > 2 &&
      this.phraseRestBars === 0 &&
      this.score.style !== 'victory' &&
      this.score.style !== 'combat_castle' &&
      this.score.style !== 'combat_necropolis' &&
      Math.random() < 0.2
    ) {
      this.activeMotif = [];
      this.phraseRestBars = 1;
      return;
    }

    // Occasional variation: invert or shift tail note
    if (Math.random() < 0.35) {
      this.activeMotif = baseMotif.map((step, idx) =>
        idx === baseMotif.length - 1
          ? {
              ...step,
              degreeDelta: step.degreeDelta + (Math.random() < 0.5 ? 1 : -1),
            }
          : step
      );
    } else {
      this.activeMotif = baseMotif;
    }

    const section = this.score.sections[this.currentSectionId];
    const bar = section.bars[this.barIndex] ?? section.bars[0];
    this.motifTranspose = bar ? pickRandom(bar.chordTones) : 0;
  }

  private scheduleStep(t: number, step: number): void {
    const section = this.score.sections[this.currentSectionId];
    const bar = section.bars[this.barIndex] ?? section.bars[0];
    if (!bar) return;

    const eighth = this.eighthNoteSec;
    const barDur = eighth * this.stepsPerBar;

    // 1. Harmonic foundation & pads on beat 1 (step 0)
    if (step === 0) {
      this.scheduleBarHarmony(t, bar, section, barDur);
    }

    // 2. Bassline & rhythmic accompaniment
    this.scheduleBassAndRhythm(t, step, bar, section, eighth);

    // 3. Counter-melody / arpeggio weaving (lute, harp, celesta, harpsichord)
    if (section.counterEnabled) {
      this.scheduleCounterVoice(t, step, bar, section, eighth);
    }

    // 4. Generative melodic lead (flute, celesta, heroic brass, bowed cello)
    if (section.leadEnabled) {
      this.scheduleLeadMotif(t, step, bar, section, eighth);
    }

    // 5. Brushed lo-fi or tactical percussion
    if (section.drumsEnabled) {
      this.schedulePercussion(t, step);
    }
  }

  private scheduleBarHarmony(
    t: number,
    bar: ChordBar,
    section: SectionConfig,
    barDur: number
  ): void {
    const style = this.score.style;
    const intensity = section.padIntensity;

    switch (style) {
      case 'menu':
        this.playRhodesChord(t, bar.voicing, barDur * 1.05, 0.12 * intensity);
        this.playOrganCelloPad(
          t,
          [bar.bass + 12, bar.voicing[0] ?? 50, bar.voicing[1] ?? 57],
          barDur * 1.12,
          0.075 * intensity,
          false
        );
        break;

      case 'adventure_castle':
        this.playRhodesChord(t, bar.voicing, barDur * 0.96, 0.13 * intensity);
        break;

      case 'town_castle':
        this.playRhodesChord(t, bar.voicing, barDur * 0.92, 0.11 * intensity);
        // Gentle harpsichord chord arpeggio on beat 1
        bar.voicing.slice(0, 4).forEach((midi, idx) => {
          this.playHarpsichordPluck(
            t + idx * 0.028,
            midi,
            barDur * 0.55,
            0.055 * intensity,
            -0.25 + idx * 0.16
          );
        });
        break;

      case 'adventure_necropolis':
      case 'town_necropolis':
        this.playOrganCelloPad(
          t,
          [bar.bass + 12, ...bar.voicing.slice(0, 3)],
          barDur * 1.15,
          0.1 * intensity,
          true
        );
        break;

      case 'combat_castle':
        this.playOrganCelloPad(
          t,
          bar.voicing.slice(0, 3),
          barDur * 0.92,
          0.08 * intensity,
          false
        );
        break;

      case 'combat_necropolis':
        this.playOrganCelloPad(
          t,
          [bar.bass + 12, ...bar.voicing.slice(0, 3)],
          barDur * 0.96,
          0.115 * intensity,
          true
        );
        break;

      case 'victory':
        this.playRhodesChord(t, bar.voicing, barDur * 1.05, 0.13 * intensity);
        this.playOrganCelloPad(
          t,
          [bar.bass + 12, bar.voicing[0] ?? 50, bar.voicing[2] ?? 62],
          barDur * 1.1,
          0.085 * intensity,
          false
        );
        // Sparkling harp sweep on section A bars 0 and 7
        if (section.id === 'A' && (this.barIndex === 0 || this.barIndex === 7)) {
          const sweep = [
            ...bar.voicing,
            (bar.voicing[0] ?? 50) + 24,
            (bar.voicing[2] ?? 62) + 12,
          ];
          sweep.forEach((midi, idx) => {
            this.playHarpPluck(
              t + idx * 0.045,
              midi,
              1.4,
              0.085,
              -0.45 + idx * 0.15
            );
          });
        }
        break;

      case 'defeat':
        this.playOrganCelloPad(
          t,
          [bar.bass + 12, ...bar.voicing],
          barDur * 1.18,
          0.115 * intensity,
          true
        );
        break;
    }
  }

  private scheduleBassAndRhythm(
    t: number,
    step: number,
    bar: ChordBar,
    section: SectionConfig,
    eighth: number
  ): void {
    const style = this.score.style;

    if (this.score.beatsPerBar === 3) {
      // 3/4 waltz pulse: deep bass on beat 1 (step 0), gentle pluck on beats 2 & 3 (steps 2, 4)
      if (step === 0) {
        this.playPizzicatoBass(t, bar.bass, eighth * 3.5, 0.22);
      } else if (step === 2 || step === 4) {
        const chordNote = bar.voicing[step === 2 ? 1 : 2] ?? bar.voicing[0] ?? 55;
        if (style === 'town_castle') {
          this.playLutePluck(t, chordNote, eighth * 1.8, 0.072, step === 2 ? -0.22 : 0.22);
        } else {
          this.playPizzicatoBass(t, chordNote - 12, eighth * 1.6, 0.11);
        }
      }
      return;
    }

    // 4/4 styles
    if (style === 'combat_castle') {
      // Energetic marching staccato pulse
      if (step === 0 || step === 4) {
        this.playPizzicatoBass(t, bar.bass, eighth * 1.7, 0.24);
      } else if (step === 3 || step === 6) {
        this.playPizzicatoBass(t, bar.bass + 7, eighth * 1.1, 0.16);
      }
      // Harpsichord/string tactical ostinato on every 8th
      const ostNote = bar.voicing[step % bar.voicing.length] ?? 62;
      this.playHarpsichordPluck(
        t,
        ostNote,
        eighth * 0.85,
        step % 2 === 0 ? 0.075 : 0.048,
        step % 2 === 0 ? -0.28 : 0.28
      );
      return;
    }

    if (style === 'combat_necropolis') {
      // Driving dark ostinato bass
      if (step === 0 || step === 2 || step === 4 || step === 6) {
        const pitch = step === 6 ? bar.bass + 1 : bar.bass;
        this.playPizzicatoBass(t, pitch, eighth * 1.4, step === 0 ? 0.26 : 0.19);
      } else if (step === 5 && Math.random() < 0.65) {
        this.playPizzicatoBass(t, bar.bass + 7, eighth * 0.9, 0.14);
      }
      return;
    }

    if (style === 'adventure_castle') {
      if (step === 0) {
        this.playPizzicatoBass(t, bar.bass, eighth * 3.0, 0.22);
      } else if (step === 4) {
        this.playPizzicatoBass(
          t,
          Math.random() < 0.65 ? bar.bass + 7 : bar.bass,
          eighth * 2.4,
          0.17
        );
      } else if (step === 7 && section.drumsEnabled && Math.random() < 0.45) {
        this.playPizzicatoBass(t, bar.bass + 5, eighth * 0.9, 0.12);
      }
      return;
    }

    if (style === 'adventure_necropolis') {
      if (step === 0) {
        this.playPizzicatoBass(t, bar.bass, eighth * 3.2, 0.22);
      } else if (step === 5 && Math.random() < 0.7) {
        this.playPizzicatoBass(t, bar.bass + 7, eighth * 1.8, 0.14);
      }
      return;
    }

    if (style === 'menu' || style === 'victory') {
      if (step === 0) {
        this.playPizzicatoBass(t, bar.bass, eighth * 4.5, 0.19);
      } else if (step === 4 && Math.random() < 0.55) {
        this.playPizzicatoBass(t, bar.bass + 7, eighth * 2.5, 0.13);
      }
      return;
    }

    if (style === 'defeat') {
      if (step === 0) {
        this.playPizzicatoBass(t, bar.bass, eighth * 5.0, 0.18);
      }
    }
  }

  private scheduleCounterVoice(
    t: number,
    step: number,
    bar: ChordBar,
    section: SectionConfig,
    eighth: number
  ): void {
    const style = this.score.style;
    const voicing = bar.voicing;
    if (voicing.length === 0) return;

    // Arpeggio index pattern that evolves across bars so it doesn't feel mechanical
    const patternOffset = (this.barIndex + this.totalBarsPlayed) % voicing.length;
    const noteIndex = (step + patternOffset) % voicing.length;
    const midi = voicing[noteIndex] ?? voicing[0] ?? 60;
    const pan = ((step % 4) - 1.5) * 0.26;

    switch (style) {
      case 'menu':
        // Gentle medieval harp arpeggio on alternating 8th steps
        if (step % 2 === 0 || (step === 5 && Math.random() < 0.5)) {
          this.playHarpPluck(t, midi + 12, eighth * 4.2, 0.068, pan);
        }
        break;

      case 'adventure_castle':
        // Soft plucked lute arpeggio weaving around the flute
        if (step === 1 || step === 3 || step === 5 || (step === 6 && Math.random() < 0.6)) {
          this.playLutePluck(t, midi + (step === 5 ? 12 : 0), eighth * 2.4, 0.072, pan);
        }
        break;

      case 'town_castle':
        // Dancing baroque lute / harpsichord counter-arpeggio
        if (step % 2 === 1 || step === 0) {
          const useHarpsi = section.id === 'A2' || section.id === 'B';
          if (useHarpsi && step !== 0) {
            this.playHarpsichordPluck(t, midi + 12, eighth * 1.8, 0.052, pan);
          } else {
            this.playLutePluck(t, midi, eighth * 2.2, 0.068, pan);
          }
        }
        break;

      case 'adventure_necropolis':
      case 'town_necropolis':
        // Haunting whimsical music-box / celesta bell arpeggios
        if (step % 2 === 0 || (step === 3 && Math.random() < 0.55)) {
          this.playCelestaBell(
            t,
            midi + 12,
            eighth * 4.4,
            0.055 * (step === 0 ? 1.15 : 0.85),
            pan
          );
        }
        break;

      case 'combat_castle':
        // Occasional warm lute/harp shimmer on beat 3
        if (step === 4 && Math.random() < 0.5) {
          this.playHarpPluck(t, midi + 12, eighth * 2.2, 0.06, -pan);
        }
        break;

      case 'combat_necropolis':
        // Frenetic haunting celesta / gothic bell 8th-note arpeggios
        if (step % 2 === 1 || step === 0 || (section.id === 'B' && step === 4)) {
          this.playCelestaBell(t, midi + 12, eighth * 2.2, 0.062, pan);
        }
        break;

      case 'victory':
        // Shimmering harp accompaniment
        if (step % 2 === 0 || step === 3 || step === 7) {
          this.playHarpPluck(t, midi + 12, eighth * 3.8, 0.075, pan);
        }
        break;

      case 'defeat':
        // Sparse lonely music-box chime echoing in the dark
        if ((step === 2 || step === 6) && Math.random() < 0.55) {
          this.playCelestaBell(t, midi + 12, eighth * 5.0, 0.045, pan);
        }
        break;
    }
  }

  private scheduleLeadMotif(
    t: number,
    step: number,
    bar: ChordBar,
    section: SectionConfig,
    eighth: number
  ): void {
    while (
      this.motifStepCursor < this.activeMotif.length &&
      (this.activeMotif[this.motifStepCursor]?.step ?? 99) < step
    ) {
      this.motifStepCursor += 1;
    }

    const motifNote = this.activeMotif[this.motifStepCursor];
    if (!motifNote || motifNote.step !== step) return;
    this.motifStepCursor += 1;

    const degree = this.motifTranspose + motifNote.degreeDelta;
    const rawMidi =
      scaleDegreeToMidi(this.score.rootMidi, this.score.scaleIntervals, degree) +
      section.leadOctaveShift;

    // Keep lead comfortably within a singing melodic register
    let midi = rawMidi;
    const minMidi = this.score.style === 'defeat' ? 45 : 60;
    const maxMidi =
      this.score.style === 'adventure_necropolis' ||
      this.score.style === 'town_necropolis' ||
      this.score.style === 'combat_necropolis'
        ? 88
        : 84;
    while (midi < minMidi) midi += 12;
    while (midi > maxMidi) midi -= 12;

    const dur = Math.max(0.14, motifNote.durSteps * eighth * 0.94);
    const vel = (motifNote.accent ?? 0.9) * randRange(0.92, 1.06);
    const pan = randRange(-0.18, 0.18);

    // Optional medieval grace note ornament (upper neighbor mordent)
    const graceMidi = scaleDegreeToMidi(
      this.score.rootMidi,
      this.score.scaleIntervals,
      degree + 1
    ) + section.leadOctaveShift;

    switch (this.score.style) {
      case 'menu':
      case 'adventure_castle':
      case 'town_castle':
        if (
          motifNote.ornament &&
          Math.random() < 0.55 &&
          t - 0.055 > this.ctx.currentTime + 0.002
        ) {
          this.playMedievalFlute(
            t - 0.055,
            clamp(graceMidi, minMidi, maxMidi),
            0.06,
            vel * 0.075,
            pan,
            false
          );
        }
        this.playMedievalFlute(t, midi, dur, vel * 0.135, pan, step === 0);
        break;

      case 'adventure_necropolis':
      case 'town_necropolis':
        // Trade between haunting celesta music-box and ghostly flute/bowed voice
        if (section.id === 'B' && Math.random() < 0.65) {
          this.playMedievalFlute(t, midi - 12, dur * 1.15, vel * 0.105, pan, true);
        } else {
          if (
            motifNote.ornament &&
            Math.random() < 0.45 &&
            t - 0.05 > this.ctx.currentTime + 0.002
          ) {
            this.playCelestaBell(
              t - 0.05,
              clamp(graceMidi, minMidi, maxMidi),
              0.25,
              vel * 0.055,
              pan
            );
          }
          this.playCelestaBell(t, midi, dur * 1.6, vel * 0.105, pan);
        }
        break;

      case 'combat_castle':
        // Heroic brass horn on strong beats, nimble medieval flute on ornamental runs
        if (section.id === 'B' || step === 0 || step === 4) {
          this.playHeroicBrass(t, midi - 12, dur * 0.95, vel * 0.145, pan);
        } else {
          this.playMedievalFlute(t, midi, dur, vel * 0.12, pan, false);
        }
        break;

      case 'combat_necropolis':
        // Dark gothic organ/brass lead doubled by eerie high celesta
        this.playHeroicBrass(t, midi - 24, dur * 0.95, vel * 0.125, -0.15);
        this.playCelestaBell(t, midi, dur * 1.35, vel * 0.088, 0.2);
        break;

      case 'victory':
        if (section.id === 'A') {
          // Triumphant brass horn fanfare + octave bell highlight
          this.playHeroicBrass(t, midi, dur * 1.05, vel * 0.16, pan);
          if (step === 0 || step === 4) {
            this.playHarpPluck(t, midi + 12, dur * 1.5, vel * 0.075, -pan);
          }
        } else {
          this.playMedievalFlute(t, midi, dur * 1.1, vel * 0.11, pan, true);
        }
        break;

      case 'defeat':
        // Expressive somber solo cello melody
        this.playBowedCelloNote(t, midi, dur * 1.15, vel * 0.155, pan);
        // Subtle harmonic echo from bar chord
        if (step === 0 && bar.voicing[0] !== undefined) {
          this.playBowedCelloNote(t, bar.voicing[0] - 12, dur * 1.3, vel * 0.07, -pan);
        }
        break;
    }
  }

  private schedulePercussion(t: number, step: number): void {
    const style = this.score.style;

    if (style === 'adventure_castle' || style === 'menu') {
      // Soft lo-fi brushed groove
      if (step === 0 || (step === 5 && Math.random() < 0.6)) {
        this.playPercussion(t, 'lofi_kick', step === 0 ? 0.22 : 0.14);
      }
      if (step === 4) {
        this.playPercussion(t, 'brush_snare', 0.13);
      }
      if (step % 2 === 0 || Math.random() < 0.45) {
        this.playPercussion(t, 'shaker', step % 2 === 0 ? 0.065 : 0.038);
      }
      return;
    }

    if (style === 'town_castle') {
      // Gentle medieval 3/4 tambourine & brush lilt
      if (step === 0) {
        this.playPercussion(t, 'lofi_kick', 0.15);
      } else if (step === 2 || step === 4) {
        this.playPercussion(t, 'tambourine', step === 2 ? 0.09 : 0.065);
      }
      return;
    }

    if (style === 'adventure_necropolis' || style === 'town_necropolis') {
      // Sparse deep heartbeat timpani & ghostly whisper brush
      if (step === 0) {
        this.playPercussion(t, 'timpani', 0.16);
      } else if (step === 4 && Math.random() < 0.5) {
        this.playPercussion(t, 'brush_snare', 0.085);
      }
      return;
    }

    if (style === 'combat_castle') {
      // Driving heroic lo-fi military snare + kick march
      if (step === 0 || step === 3 || step === 4) {
        this.playPercussion(t, 'lofi_kick', step === 0 ? 0.3 : 0.22);
      }
      if (step === 2 || step === 6 || (step === 7 && Math.random() < 0.65)) {
        this.playPercussion(t, 'military_snare', step === 7 ? 0.14 : 0.22);
      }
      if (step % 2 === 1) {
        this.playPercussion(t, 'shaker', 0.075);
      }
      return;
    }

    if (style === 'combat_necropolis') {
      // Booming dark timpani + sinister rolling pulse
      if (step === 0 || step === 3 || step === 6) {
        this.playPercussion(t, 'timpani', step === 0 ? 0.32 : 0.22);
      }
      if (step === 4 || (step === 7 && Math.random() < 0.6)) {
        this.playPercussion(t, 'brush_snare', 0.16);
      }
      if (step % 2 === 0) {
        this.playPercussion(t, 'shaker', 0.06);
      }
      return;
    }

    if (style === 'victory') {
      if (step === 0 || step === 4) {
        this.playPercussion(t, 'timpani', 0.2);
      }
      if (step === 2 || step === 6) {
        this.playPercussion(t, 'tambourine', 0.095);
      }
    }
  }

  // --- Synthesized Lo-Fi Medieval & Whimsical Instruments ---

  private routeInstrument(node: AudioNode, pan = 0, reverbAmount = 0.35): void {
    const panner = createStereoPanner(this.ctx, pan);
    node.connect(panner);
    panner.connect(this.dryInput);

    if (reverbAmount > 0.001) {
      const send = this.ctx.createGain();
      send.gain.value = reverbAmount;
      panner.connect(send);
      send.connect(this.reverbSend);
    }
  }

  private playRhodesChord(
    startTime: number,
    midis: readonly number[],
    duration: number,
    velocity: number
  ): void {
    const perNoteGain = velocity / Math.max(1, Math.sqrt(midis.length));
    midis.forEach((midi, idx) => {
      const noteStart = startTime + idx * 0.018;
      const freq = midiToFreq(midi);
      const pan = -0.28 + (idx / Math.max(1, midis.length - 1)) * 0.56;

      // Warm fundamental sine
      const body = this.ctx.createOscillator();
      body.type = 'sine';
      body.frequency.setValueAtTime(freq, noteStart);

      const bodyEnv = this.ctx.createGain();
      bodyEnv.gain.setValueAtTime(0.0001, noteStart);
      bodyEnv.gain.linearRampToValueAtTime(perNoteGain, noteStart + 0.018);
      bodyEnv.gain.exponentialRampToValueAtTime(
        perNoteGain * 0.42,
        noteStart + Math.min(0.45, duration * 0.5)
      );
      bodyEnv.gain.exponentialRampToValueAtTime(0.0001, noteStart + duration);

      body.connect(bodyEnv);
      this.routeInstrument(bodyEnv, pan, 0.38);
      body.start(noteStart);
      body.stop(noteStart + duration + 0.04);

      // Electric piano Rhodes bell tine transient (2x + 3x soft ping)
      const tine = this.ctx.createOscillator();
      tine.type = 'triangle';
      tine.frequency.setValueAtTime(freq * 2.0, noteStart);

      const tineEnv = this.ctx.createGain();
      tineEnv.gain.setValueAtTime(0.0001, noteStart);
      tineEnv.gain.linearRampToValueAtTime(perNoteGain * 0.28, noteStart + 0.006);
      tineEnv.gain.exponentialRampToValueAtTime(0.0001, noteStart + Math.min(0.32, duration * 0.45));

      tine.connect(tineEnv);
      this.routeInstrument(tineEnv, pan, 0.42);
      tine.start(noteStart);
      tine.stop(noteStart + Math.min(0.35, duration * 0.5) + 0.02);
    });
  }

  private playHarpsichordPluck(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan: number
  ): void {
    const freq = midiToFreq(midi);
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.5, startTime);
    filter.frequency.setValueAtTime(Math.min(5400, freq * 6.5), startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(420, freq * 1.6),
      startTime + Math.min(0.28, duration)
    );

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(env);
    this.routeInstrument(env, pan, 0.34);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.03);
  }

  private playLutePluck(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan: number
  ): void {
    const freq = midiToFreq(midi);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);

    const harmonic = this.ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(freq * 2, startTime);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * 4.2), startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(360, freq * 1.4),
      startTime + Math.min(0.25, duration)
    );

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const hGain = this.ctx.createGain();
    hGain.gain.value = 0.32;

    osc.connect(filter);
    harmonic.connect(hGain);
    hGain.connect(filter);
    filter.connect(env);

    this.routeInstrument(env, pan, 0.38);
    osc.start(startTime);
    harmonic.start(startTime);
    osc.stop(startTime + duration + 0.03);
    harmonic.stop(startTime + duration + 0.03);
  }

  private playHarpPluck(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan: number
  ): void {
    const freq = midiToFreq(midi);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);

    const shimmer = this.ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(freq * 2, startTime);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const shimGain = this.ctx.createGain();
    shimGain.gain.setValueAtTime(velocity * 0.25, startTime);
    shimGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.55);

    osc.connect(env);
    shimmer.connect(shimGain);
    this.routeInstrument(env, pan, 0.62);
    this.routeInstrument(shimGain, pan, 0.68);

    osc.start(startTime);
    shimmer.start(startTime);
    osc.stop(startTime + duration + 0.04);
    shimmer.stop(startTime + duration * 0.6 + 0.04);
  }

  private playMedievalFlute(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan: number,
    expressive: boolean
  ): void {
    const freq = midiToFreq(midi);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';

    // Gentle pitch scoop on phrase entrances
    if (expressive) {
      osc.frequency.setValueAtTime(freq * 0.982, startTime);
      osc.frequency.exponentialRampToValueAtTime(freq, startTime + 0.065);
    } else {
      osc.frequency.setValueAtTime(freq, startTime);
    }

    // Delayed natural vibrato for longer notes
    if (duration > 0.28) {
      const vibOsc = this.ctx.createOscillator();
      vibOsc.type = 'sine';
      vibOsc.frequency.setValueAtTime(5.1, startTime);
      const vibGain = this.ctx.createGain();
      vibGain.gain.setValueAtTime(0.0001, startTime);
      vibGain.gain.linearRampToValueAtTime(freq * 0.009, startTime + Math.min(0.24, duration * 0.55));
      vibOsc.connect(vibGain);
      vibGain.connect(osc.frequency);
      vibOsc.start(startTime);
      vibOsc.stop(startTime + duration + 0.05);
    }

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3200, freq * 3.1), startTime);

    const env = this.ctx.createGain();
    const attack = Math.min(0.055, duration * 0.28);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + attack);
    env.gain.setValueAtTime(velocity * 0.85, startTime + Math.max(attack, duration * 0.72));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(env);
    this.routeInstrument(env, pan, 0.52);

    // Subtle breath chiff at onset
    const breath = this.ctx.createBufferSource();
    breath.buffer = this.buffers.pinkNoise;
    const breathFilter = this.ctx.createBiquadFilter();
    breathFilter.type = 'bandpass';
    breathFilter.frequency.setValueAtTime(freq * 2.2, startTime);
    breathFilter.Q.setValueAtTime(2.8, startTime);
    const breathEnv = this.ctx.createGain();
    breathEnv.gain.setValueAtTime(0.0001, startTime);
    breathEnv.gain.linearRampToValueAtTime(velocity * 0.22, startTime + 0.015);
    breathEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.11, duration * 0.45));

    breath.connect(breathFilter);
    breathFilter.connect(breathEnv);
    this.routeInstrument(breathEnv, pan, 0.45);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.04);
    breath.start(startTime, Math.random() * 1.2, Math.min(0.14, duration * 0.5));
  }

  private playCelestaBell(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan: number
  ): void {
    const freq = midiToFreq(midi);
    const detuneDrift = randRange(-6, 6);

    const carrier = this.ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, startTime);
    carrier.detune.setValueAtTime(detuneDrift, startTime);

    // Inharmonic bell overtone (gives authentic eerie celesta / music-box sparkle)
    const bellPartial = this.ctx.createOscillator();
    bellPartial.type = 'sine';
    bellPartial.frequency.setValueAtTime(freq * 2.756, startTime);
    bellPartial.detune.setValueAtTime(-detuneDrift, startTime);

    const bodyEnv = this.ctx.createGain();
    bodyEnv.gain.setValueAtTime(0.0001, startTime);
    bodyEnv.gain.linearRampToValueAtTime(velocity, startTime + 0.004);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const bellEnv = this.ctx.createGain();
    bellEnv.gain.setValueAtTime(0.0001, startTime);
    bellEnv.gain.linearRampToValueAtTime(velocity * 0.26, startTime + 0.003);
    bellEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.42);

    carrier.connect(bodyEnv);
    bellPartial.connect(bellEnv);
    this.routeInstrument(bodyEnv, pan, 0.68);
    this.routeInstrument(bellEnv, pan, 0.72);

    carrier.start(startTime);
    bellPartial.start(startTime);
    carrier.stop(startTime + duration + 0.04);
    bellPartial.stop(startTime + duration * 0.46 + 0.04);
  }

  private playOrganCelloPad(
    startTime: number,
    midis: readonly number[],
    duration: number,
    velocity: number,
    dark: boolean
  ): void {
    const perNoteGain = velocity / Math.max(1, midis.length);

    midis.forEach((midi, idx) => {
      const freq = midiToFreq(midi);
      const pan = -0.3 + (idx / Math.max(1, midis.length - 1)) * 0.6;
      const detunes = dark ? [-9, 8] : [-5, 5];

      for (const detune of detunes) {
        const osc = this.ctx.createOscillator();
        osc.type = dark ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);
        osc.detune.setValueAtTime(detune, startTime);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.setValueAtTime(dark ? 1.4 : 0.8, startTime);
        const startCut = dark ? 420 : 620;
        const peakCut = dark ? 980 : 1450;
        filter.frequency.setValueAtTime(startCut, startTime);
        filter.frequency.linearRampToValueAtTime(peakCut, startTime + duration * 0.45);
        filter.frequency.linearRampToValueAtTime(startCut * 0.9, startTime + duration);

        const env = this.ctx.createGain();
        const atk = Math.min(0.45, duration * 0.28);
        const relStart = startTime + Math.max(atk, duration * 0.68);
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(perNoteGain * 0.5, startTime + atk);
        env.gain.setValueAtTime(perNoteGain * 0.46, relStart);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(filter);
        filter.connect(env);
        this.routeInstrument(env, pan, dark ? 0.72 : 0.55);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.06);
      }
    });
  }

  private playBowedCelloNote(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan: number
  ): void {
    const freq = midiToFreq(midi);
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq * 0.99, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq, startTime + 0.12);

    const vib = this.ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.setValueAtTime(4.8, startTime);
    const vibGain = this.ctx.createGain();
    vibGain.gain.setValueAtTime(0.0001, startTime);
    vibGain.gain.linearRampToValueAtTime(freq * 0.011, startTime + Math.min(0.45, duration * 0.5));
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.6, startTime);
    filter.frequency.setValueAtTime(freq * 2.4, startTime);
    filter.frequency.linearRampToValueAtTime(freq * 4.2, startTime + duration * 0.45);
    filter.frequency.linearRampToValueAtTime(freq * 1.9, startTime + duration);

    const env = this.ctx.createGain();
    const atk = Math.min(0.18, duration * 0.25);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + atk);
    env.gain.setValueAtTime(velocity * 0.85, startTime + duration * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(env);
    this.routeInstrument(env, pan, 0.72);

    osc.start(startTime);
    vib.start(startTime);
    osc.stop(startTime + duration + 0.06);
    vib.stop(startTime + duration + 0.06);
  }

  private playPizzicatoBass(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number
  ): void {
    const freq = midiToFreq(midi);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, startTime);

    const body = this.ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(freq, startTime);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(260, freq * 4.0), startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(120, freq * 1.4),
      startTime + Math.min(0.22, duration)
    );

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const bodyMix = this.ctx.createGain();
    bodyMix.gain.value = 0.55;

    sub.connect(filter);
    body.connect(bodyMix);
    bodyMix.connect(filter);
    filter.connect(env);

    this.routeInstrument(env, 0, 0.16);
    sub.start(startTime);
    body.start(startTime);
    sub.stop(startTime + duration + 0.03);
    body.stop(startTime + duration + 0.03);
  }

  private playHeroicBrass(
    startTime: number,
    midi: number,
    duration: number,
    velocity: number,
    pan: number
  ): void {
    const freq = midiToFreq(midi);
    for (const detune of [-6, 6]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.detune.setValueAtTime(detune, startTime);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(1.5, startTime);
      filter.frequency.setValueAtTime(Math.max(280, freq * 1.3), startTime);
      filter.frequency.exponentialRampToValueAtTime(
        Math.min(3400, freq * 4.5),
        startTime + Math.min(0.09, duration * 0.35)
      );
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(320, freq * 2.1),
        startTime + duration
      );

      const env = this.ctx.createGain();
      const atk = Math.min(0.032, duration * 0.35);
      const relStart = startTime + Math.max(atk + 0.005, duration * 0.72);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(velocity * 0.5, startTime + atk);
      env.gain.setValueAtTime(velocity * 0.44, relStart);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(filter);
      filter.connect(env);
      this.routeInstrument(env, pan, 0.46);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.04);
    }
  }

  private playPercussion(
    startTime: number,
    kind: PercussionKind,
    velocity: number
  ): void {
    switch (kind) {
      case 'lofi_kick': {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, startTime);
        osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.14);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.22);

        osc.connect(env);
        this.routeInstrument(env, 0, 0.08);
        osc.start(startTime);
        osc.stop(startTime + 0.25);
        break;
      }

      case 'brush_snare': {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers.pinkNoise;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1650, startTime);
        filter.Q.setValueAtTime(1.0, startTime);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.16);

        src.connect(filter);
        filter.connect(env);
        this.routeInstrument(env, randRange(-0.12, 0.12), 0.24);
        src.start(startTime, Math.random() * 1.4, 0.19);
        break;
      }

      case 'military_snare': {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers.whiteNoise;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1950, startTime);
        filter.Q.setValueAtTime(1.3, startTime);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.003);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.12);

        src.connect(filter);
        filter.connect(env);
        this.routeInstrument(env, randRange(-0.15, 0.15), 0.28);
        src.start(startTime, Math.random() * 1.2, 0.14);

        // Snare drum body tone
        const body = this.ctx.createOscillator();
        body.type = 'triangle';
        body.frequency.setValueAtTime(195, startTime);
        body.frequency.exponentialRampToValueAtTime(125, startTime + 0.06);
        const bodyEnv = this.ctx.createGain();
        bodyEnv.gain.setValueAtTime(velocity * 0.55, startTime);
        bodyEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.07);
        body.connect(bodyEnv);
        this.routeInstrument(bodyEnv, 0, 0.15);
        body.start(startTime);
        body.stop(startTime + 0.09);
        break;
      }

      case 'timpani': {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(102, startTime);
        osc.frequency.exponentialRampToValueAtTime(54, startTime + 0.36);

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.48);

        osc.connect(env);
        this.routeInstrument(env, randRange(-0.18, 0.18), 0.45);
        osc.start(startTime);
        osc.stop(startTime + 0.52);

        // Mallet strike
        const mallet = this.ctx.createBufferSource();
        mallet.buffer = this.buffers.pinkNoise;
        const mf = this.ctx.createBiquadFilter();
        mf.type = 'lowpass';
        mf.frequency.setValueAtTime(480, startTime);
        const me = this.ctx.createGain();
        me.gain.setValueAtTime(velocity * 0.45, startTime);
        me.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.075);
        mallet.connect(mf);
        mf.connect(me);
        this.routeInstrument(me, 0, 0.25);
        mallet.start(startTime, Math.random() * 1.2, 0.09);
        break;
      }

      case 'shaker':
      case 'tambourine': {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers.whiteNoise;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(kind === 'tambourine' ? 5200 : 4200, startTime);

        const dur = kind === 'tambourine' ? 0.09 : 0.042;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(velocity, startTime + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

        src.connect(filter);
        filter.connect(env);
        this.routeInstrument(env, randRange(-0.24, 0.24), kind === 'tambourine' ? 0.35 : 0.15);
        src.start(startTime, Math.random() * 1.2, dur + 0.02);
        break;
      }
    }
  }
}

// --- Public MusicComposer Controller ---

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

    // If same looping mood is already playing, keep its organic flow uninterrupted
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

    // Smooth crossfade in (victory/defeat enter slightly crisper while outgoing still fades cleanly)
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
export type { MoodScore };
