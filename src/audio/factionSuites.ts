// =============================================================================
// Chroniclz — Classic Orchestral Fantasy Scores (HoMM III Inspired)
// =============================================================================
// Pure orchestral palette: French horn, strings, choir, pipe organ, oboe,
// flute, concert harp, baroque harpsichord, celesta, timpani.
// Zero vinyl crackle (vinylGain: 0) and zero tape wobble (wobbleDepthSec: 0).

import type { ComposedBar, ComposedNote, MoodScore } from './suites';

function b(
  bass: number,
  voicing: readonly number[],
  melody?: readonly ComposedNote[],
  counter?: readonly ComposedNote[],
  extra?: { bassAlt?: number; glissando?: boolean }
): ComposedBar {
  return {
    bass,
    voicing,
    melody,
    counter,
    bassAlt: extra?.bassAlt,
    glissando: extra?.glissando,
  };
}

// Helper to transpose a bar array cleanly (for dramatic key modulations)
function transposeBars(bars: readonly ComposedBar[], semitones: number): ComposedBar[] {
  return bars.map((br) => ({
    bass: br.bass + semitones,
    bassAlt: br.bassAlt !== undefined ? br.bassAlt + semitones : undefined,
    voicing: br.voicing.map((n) => n + semitones),
    melody: br.melody?.map(([s, m, d, v, l]) => [s, m + semitones, d, v, l] as const),
    counter: br.counter?.map(([s, m, d, v, l]) => [s, m + semitones, d, v, l] as const),
    glissando: br.glissando,
  }));
}

// =============================================================================
// 1. MAIN THEME — "Chronicles of the Sovereign Crown" (D Minor -> F Major, 4/4)
// =============================================================================

const MAIN_A: readonly ComposedBar[] = [
  b(38, [50, 57, 62, 65], [[0, 62, 3, 0.96], [3, 64, 1, 0.84, true], [4, 65, 2, 0.92, true], [6, 69, 2, 1.0, true]], undefined, { glissando: true }),
  b(46, [53, 58, 62, 65], [[0, 70, 3, 0.98, true], [3, 69, 1, 0.86, true], [4, 67, 2, 0.9, true], [6, 65, 2, 0.86, true]]),
  b(43, [50, 55, 58, 62], [[0, 67, 3, 0.94], [3, 69, 1, 0.84, true], [4, 70, 2, 0.95, true], [6, 74, 2, 1.02, true]]),
  b(45, [52, 57, 61, 64], [[0, 73, 2, 0.94, true], [2, 69, 4, 0.92, true], [6, 64, 2, 0.8, true]], [[4, 76, 4, 0.68]]),
  b(38, [50, 57, 62, 65], [[0, 69, 3, 0.96], [3, 72, 1, 0.86, true], [4, 74, 3, 1.04, true], [7, 72, 1, 0.86, true]], [[0, 62, 4, 0.62]]),
  b(41, [53, 57, 60, 65], [[0, 70, 2, 0.94, true], [2, 69, 2, 0.9, true], [4, 65, 4, 0.95, true]]),
  b(43, [50, 55, 58, 62], [[0, 62, 2, 0.88], [2, 65, 2, 0.9, true], [4, 67, 2, 0.92, true], [6, 69, 2, 0.9, true]]),
  b(45, [52, 57, 61, 64], [[0, 69, 6, 0.95, true]], [[4, 73, 2, 0.65], [6, 76, 2, 0.68]]),
];

const MAIN_B: readonly ComposedBar[] = [
  b(41, [53, 57, 60, 65], [[0, 72, 3, 0.98], [3, 74, 1, 0.88, true], [4, 77, 4, 1.04, true]], [[0, 65, 4, 0.66], [4, 69, 4, 0.66]], { glissando: true }),
  b(48, [52, 55, 60, 64], [[0, 76, 2, 0.96, true], [2, 74, 2, 0.9, true], [4, 72, 4, 0.94, true]], [[0, 64, 4, 0.64]]),
  b(46, [53, 58, 62, 65], [[0, 74, 3, 1.0], [3, 72, 1, 0.86, true], [4, 70, 2, 0.9, true], [6, 69, 2, 0.86, true]]),
  b(43, [50, 55, 58, 62], [[0, 67, 2, 0.9], [2, 70, 2, 0.94, true], [4, 74, 4, 0.98, true]]),
  b(38, [50, 57, 62, 65], [[0, 77, 3, 1.05], [3, 76, 1, 0.92, true], [4, 74, 2, 0.96, true], [6, 72, 2, 0.9, true]], [[0, 65, 4, 0.68]]),
  b(46, [53, 58, 62, 65], [[0, 70, 2, 0.92, true], [2, 72, 2, 0.95, true], [4, 74, 4, 0.98, true]]),
  b(43, [50, 55, 58, 62], [[0, 72, 2, 0.9], [2, 70, 2, 0.88, true], [4, 69, 2, 0.86, true], [6, 67, 2, 0.84, true]]),
  b(45, [52, 57, 61, 64], [[0, 69, 7, 0.96, true]], [[4, 76, 2, 0.64], [6, 81, 2, 0.62]]),
];

const MAIN_C: readonly ComposedBar[] = [
  b(38, [50, 57, 62, 65], [[0, 65, 4, 0.88], [4, 64, 4, 0.82, true]], [[0, 57, 2, 0.58], [2, 62, 2, 0.6], [4, 65, 2, 0.62], [6, 69, 2, 0.6]]),
  b(43, [50, 55, 58, 62], [[0, 67, 3, 0.88], [3, 65, 1, 0.78, true], [4, 62, 4, 0.86, true]]),
  b(46, [53, 58, 62, 65], [[0, 69, 2, 0.9], [2, 70, 2, 0.92, true], [4, 74, 4, 0.96, true]], [[0, 62, 4, 0.6], [4, 65, 4, 0.6]]),
  b(45, [52, 57, 61, 64], [[0, 73, 4, 0.9], [4, 69, 4, 0.85, true]]),
  b(41, [53, 57, 60, 65], [[0, 69, 3, 0.92], [3, 72, 1, 0.84, true], [4, 74, 2, 0.96, true], [6, 76, 2, 0.98, true]]),
  b(48, [52, 55, 60, 64], [[0, 77, 2, 1.0, true], [2, 76, 2, 0.94, true], [4, 72, 4, 0.92, true]]),
  b(43, [50, 55, 58, 62], [[0, 70, 3, 0.9], [3, 69, 1, 0.82, true], [4, 67, 4, 0.88, true]]),
  b(45, [52, 57, 61, 64], [[0, 64, 2, 0.82], [2, 67, 2, 0.84, true], [4, 69, 4, 0.92, true]]),
];

const MAIN_D: readonly ComposedBar[] = [
  b(38, [50, 57, 62, 66], [[0, 74, 3, 1.05], [3, 78, 1, 0.96, true], [4, 81, 4, 1.08, true]], [[0, 62, 4, 0.72], [4, 66, 4, 0.72]], { glissando: true }),
  b(43, [50, 55, 59, 62], [[0, 79, 2, 1.0, true], [2, 78, 2, 0.96, true], [4, 74, 4, 0.98, true]]),
  b(45, [52, 57, 61, 64], [[0, 76, 3, 0.98], [3, 74, 1, 0.9, true], [4, 73, 2, 0.94, true], [6, 69, 2, 0.9, true]]),
  b(38, [50, 57, 62, 65], [[0, 74, 6, 1.0, true]], [[4, 69, 2, 0.68], [6, 65, 2, 0.66]]),
];

// =============================================================================
// 2. CASTLE — Chivalric Baroque (G Major / E Minor)
// =============================================================================

const CASTLE_TOWN_A: readonly ComposedBar[] = [
  b(43, [55, 59, 62, 67], [[0, 71, 2, 0.92], [2, 74, 2, 0.96, true], [4, 79, 2, 1.02, true]], [[0, 59, 3, 0.6], [3, 62, 3, 0.62]], { glissando: true }),
  b(40, [52, 55, 59, 64], [[0, 76, 3, 0.95, true], [3, 74, 2, 0.9, true], [5, 71, 1, 0.82, true]]),
  b(48, [55, 60, 64, 67], [[0, 72, 2, 0.9], [2, 76, 2, 0.94, true], [4, 74, 2, 0.9, true]]),
  b(50, [54, 57, 62, 66], [[0, 74, 5, 0.95, true]], [[2, 69, 2, 0.62], [4, 66, 2, 0.6]]),
  b(43, [55, 59, 62, 67], [[0, 71, 2, 0.92], [2, 72, 1, 0.84, true], [3, 74, 3, 0.96, true]]),
  b(47, [54, 59, 62, 66], [[0, 74, 2, 0.94], [2, 71, 2, 0.88, true], [4, 69, 2, 0.86, true]]),
  b(48, [55, 60, 64, 67], [[0, 67, 2, 0.88], [2, 71, 2, 0.92, true], [4, 72, 2, 0.9, true]]),
  b(50, [54, 57, 62, 66], [[0, 69, 5, 0.92, true]], [[3, 74, 3, 0.64]]),
];

const CASTLE_TOWN_B: readonly ComposedBar[] = [
  b(40, [52, 55, 59, 64], [[0, 76, 2, 0.96], [2, 79, 2, 1.0, true], [4, 78, 2, 0.92, true]], [[0, 64, 3, 0.64], [3, 67, 3, 0.64]]),
  b(48, [55, 60, 64, 67], [[0, 76, 3, 0.94, true], [3, 74, 1, 0.86, true], [4, 72, 2, 0.88, true]]),
  b(43, [55, 59, 62, 67], [[0, 74, 2, 0.95], [2, 71, 2, 0.9, true], [4, 67, 2, 0.86, true]]),
  b(50, [54, 57, 62, 66], [[0, 69, 4, 0.9, true], [4, 71, 2, 0.84, true]]),
  b(40, [52, 55, 59, 64], [[0, 71, 2, 0.9], [2, 76, 2, 0.96, true], [4, 79, 2, 1.02, true]]),
  b(45, [52, 57, 60, 64], [[0, 81, 3, 1.0, true], [3, 79, 2, 0.92, true], [5, 76, 1, 0.84, true]]),
  b(50, [54, 57, 62, 66], [[0, 78, 2, 0.96, true], [2, 76, 2, 0.9, true], [4, 74, 2, 0.88, true]]),
  b(43, [55, 59, 62, 67], [[0, 79, 5, 1.02, true]], [[3, 71, 3, 0.66]], { glissando: true }),
];

const CASTLE_ADV_A: readonly ComposedBar[] = [
  b(43, [55, 59, 62, 67], [[0, 67, 2, 0.94], [2, 71, 2, 0.92, true], [4, 74, 4, 1.0, true]], undefined, { glissando: true }),
  b(45, [52, 57, 60, 64], [[0, 72, 3, 0.92, true], [3, 71, 1, 0.82, true], [4, 69, 4, 0.9, true]]),
  b(47, [54, 59, 62, 66], [[0, 71, 2, 0.9], [2, 74, 2, 0.94, true], [4, 76, 2, 0.96, true], [6, 74, 2, 0.9, true]]),
  b(48, [55, 60, 64, 67], [[0, 72, 4, 0.92, true], [4, 67, 4, 0.86, true]]),
  b(43, [55, 59, 62, 67], [[0, 74, 3, 0.96], [3, 76, 1, 0.86, true], [4, 79, 4, 1.02, true]]),
  b(40, [52, 55, 59, 64], [[0, 76, 2, 0.94, true], [2, 74, 2, 0.9, true], [4, 71, 4, 0.9, true]]),
  b(48, [55, 60, 64, 67], [[0, 72, 2, 0.9], [2, 71, 2, 0.86, true], [4, 69, 2, 0.86, true], [6, 67, 2, 0.82, true]]),
  b(50, [54, 57, 62, 66], [[0, 69, 6, 0.92, true]], [[4, 74, 2, 0.65], [6, 78, 2, 0.62]]),
];

const CASTLE_ADV_B = transposeBars(CASTLE_ADV_A, 2);

// =============================================================================
// 3. NECROPOLIS — Gothic Cathedral (D Harmonic Minor / A Minor)
// =============================================================================

const NECRO_TOWN_A: readonly ComposedBar[] = [
  b(38, [50, 53, 57, 62], [[0, 62, 3, 0.9], [3, 65, 2, 0.88, true], [5, 64, 1, 0.8, true]], [[0, 57, 6, 0.58]], { glissando: true }),
  b(46, [53, 58, 62, 65], [[0, 65, 2, 0.88, true], [2, 64, 2, 0.85, true], [4, 61, 2, 0.82, true]]),
  b(45, [52, 57, 61, 64], [[0, 64, 4, 0.92, true], [4, 69, 2, 0.96, true]]),
  b(38, [50, 53, 57, 62], [[0, 65, 3, 0.9, true], [3, 62, 3, 0.84, true]]),
  b(43, [50, 55, 58, 62], [[0, 67, 2, 0.92], [2, 65, 2, 0.88, true], [4, 62, 2, 0.84, true]]),
  b(39, [51, 55, 58, 63], [[0, 63, 3, 0.9, true], [3, 62, 2, 0.85, true], [5, 61, 1, 0.8, true]]),
  b(45, [52, 57, 61, 64], [[0, 64, 2, 0.88], [2, 61, 2, 0.84, true], [4, 57, 2, 0.82, true]]),
  b(38, [50, 53, 57, 62], [[0, 62, 5, 0.92, true]], [[2, 65, 2, 0.56], [4, 69, 2, 0.56]]),
];

const NECRO_TOWN_B: readonly ComposedBar[] = [
  b(45, [52, 57, 60, 64], [[0, 69, 3, 0.94], [3, 72, 2, 0.96, true], [5, 71, 1, 0.84, true]], [[0, 57, 3, 0.6], [3, 60, 3, 0.6]]),
  b(41, [53, 57, 60, 65], [[0, 69, 2, 0.9, true], [2, 65, 2, 0.86, true], [4, 64, 2, 0.84, true]]),
  b(43, [50, 55, 58, 62], [[0, 67, 3, 0.92], [3, 65, 1, 0.82, true], [4, 64, 2, 0.86, true]]),
  b(45, [52, 57, 61, 64], [[0, 61, 4, 0.9, true], [4, 64, 2, 0.86, true]]),
  b(46, [53, 58, 62, 65], [[0, 70, 2, 0.94], [2, 69, 2, 0.9, true], [4, 65, 2, 0.86, true]]),
  b(43, [50, 55, 58, 62], [[0, 67, 2, 0.9], [2, 62, 2, 0.86, true], [4, 61, 2, 0.84, true]]),
  b(45, [52, 57, 61, 64], [[0, 64, 3, 0.92], [3, 67, 2, 0.9, true], [5, 64, 1, 0.82, true]]),
  b(38, [50, 53, 57, 62], [[0, 62, 5, 0.94, true]], [[3, 69, 3, 0.62]]),
];

const NECRO_ADV_A: readonly ComposedBar[] = [
  b(38, [50, 53, 57, 62], [[0, 57, 4, 0.88], [4, 62, 2, 0.92, true], [6, 61, 2, 0.86, true]], [[0, 50, 4, 0.56]]),
  b(43, [50, 55, 58, 62], [[0, 62, 3, 0.9, true], [3, 65, 1, 0.84, true], [4, 67, 4, 0.94, true]]),
  b(46, [53, 58, 62, 65], [[0, 65, 2, 0.9, true], [2, 64, 2, 0.86, true], [4, 62, 4, 0.88, true]]),
  b(45, [52, 57, 61, 64], [[0, 61, 6, 0.9, true]], [[4, 64, 2, 0.62], [6, 69, 2, 0.62]]),
  b(38, [50, 53, 57, 62], [[0, 65, 3, 0.92], [3, 64, 1, 0.84, true], [4, 62, 2, 0.88, true], [6, 57, 2, 0.84, true]]),
  b(39, [51, 55, 58, 63], [[0, 63, 4, 0.92, true], [4, 62, 2, 0.88, true], [6, 61, 2, 0.84, true]]),
  b(45, [52, 57, 61, 64], [[0, 64, 2, 0.88], [2, 67, 2, 0.9, true], [4, 65, 2, 0.88, true], [6, 61, 2, 0.84, true]]),
  b(38, [50, 53, 57, 62], [[0, 62, 7, 0.92, true]]),
];

const NECRO_ADV_B = transposeBars(NECRO_ADV_A, -3);

// =============================================================================
// 4. RAMPART — Elven Woodland (F Major / D Dorian)
// =============================================================================

const RAMPART_TOWN_A: readonly ComposedBar[] = [
  b(41, [53, 57, 60, 65], [[0, 69, 3, 0.9], [3, 72, 1, 0.82, true], [4, 74, 2, 0.94, true], [6, 72, 2, 0.88, true]], [[0, 60, 4, 0.58], [4, 65, 4, 0.58]], { glissando: true }),
  b(38, [50, 57, 62, 65], [[0, 74, 2, 0.92, true], [2, 72, 2, 0.86, true], [4, 69, 4, 0.9, true]]),
  b(46, [53, 58, 62, 65], [[0, 70, 3, 0.9], [3, 69, 1, 0.8, true], [4, 67, 2, 0.84, true], [6, 65, 2, 0.82, true]]),
  b(48, [52, 55, 60, 64], [[0, 67, 6, 0.9, true]], [[4, 72, 2, 0.6], [6, 76, 2, 0.58]]),
  b(41, [53, 57, 60, 65], [[0, 72, 2, 0.92], [2, 74, 2, 0.94, true], [4, 77, 3, 0.98, true], [7, 76, 1, 0.86, true]]),
  b(43, [50, 55, 58, 62], [[0, 74, 2, 0.94, true], [2, 72, 2, 0.88, true], [4, 70, 2, 0.86, true], [6, 67, 2, 0.82, true]]),
  b(48, [52, 55, 60, 64], [[0, 69, 2, 0.88], [2, 70, 2, 0.88, true], [4, 72, 4, 0.92, true]]),
  b(41, [53, 57, 60, 65], [[0, 69, 7, 0.94, true]], [[4, 77, 2, 0.56], [6, 81, 2, 0.54]]),
];

const RAMPART_TOWN_B = transposeBars(RAMPART_TOWN_A, -3);

const RAMPART_ADV_A: readonly ComposedBar[] = [
  b(38, [50, 57, 62, 65], [[0, 69, 2, 0.88], [2, 72, 2, 0.9, true], [4, 74, 4, 0.94, true]], undefined, { glissando: true }),
  b(43, [50, 55, 59, 62], [[0, 71, 3, 0.9, true], [3, 69, 1, 0.82, true], [4, 67, 4, 0.88, true]]),
  b(41, [53, 57, 60, 65], [[0, 69, 2, 0.9], [2, 70, 2, 0.88, true], [4, 72, 2, 0.92, true], [6, 69, 2, 0.86, true]]),
  b(48, [52, 55, 60, 64], [[0, 67, 4, 0.88, true], [4, 64, 4, 0.84, true]]),
  b(46, [53, 58, 62, 65], [[0, 65, 2, 0.88], [2, 69, 2, 0.9, true], [4, 74, 4, 0.96, true]]),
  b(45, [52, 57, 60, 64], [[0, 72, 2, 0.92, true], [2, 71, 2, 0.86, true], [4, 69, 4, 0.88, true]]),
  b(43, [50, 55, 59, 62], [[0, 67, 2, 0.86], [2, 69, 2, 0.88, true], [4, 71, 2, 0.9, true], [6, 67, 2, 0.84, true]]),
  b(38, [50, 57, 62, 65], [[0, 69, 6, 0.92, true]]),
];

const RAMPART_ADV_B = transposeBars(RAMPART_ADV_A, 3);

// =============================================================================
// 5. TOWER — Arcane Snow-Peak (C Minor / Eb Major)
// =============================================================================

const TOWER_TOWN_A: readonly ComposedBar[] = [
  b(36, [48, 55, 60, 63], [[0, 72, 2, 0.9], [2, 75, 2, 0.94, true], [4, 79, 2, 0.98, true], [6, 77, 2, 0.9, true]], [[0, 60, 4, 0.56], [4, 63, 4, 0.56]], { glissando: true }),
  b(44, [51, 56, 60, 63], [[0, 75, 3, 0.92, true], [3, 74, 1, 0.84, true], [4, 72, 4, 0.9, true]]),
  b(39, [51, 55, 58, 63], [[0, 70, 2, 0.88], [2, 74, 2, 0.92, true], [4, 75, 4, 0.96, true]]),
  b(43, [50, 55, 59, 62], [[0, 74, 6, 0.92, true]], [[4, 79, 2, 0.62], [6, 83, 2, 0.6]]),
  b(36, [48, 55, 60, 63], [[0, 79, 2, 0.96], [2, 80, 2, 0.96, true], [4, 82, 2, 1.0, true], [6, 79, 2, 0.92, true]]),
  b(41, [53, 56, 60, 65], [[0, 77, 3, 0.94, true], [3, 75, 1, 0.86, true], [4, 72, 4, 0.9, true]]),
  b(43, [50, 55, 59, 62], [[0, 74, 2, 0.9], [2, 75, 2, 0.92, true], [4, 74, 2, 0.88, true], [6, 71, 2, 0.84, true]]),
  b(36, [48, 55, 60, 63], [[0, 72, 7, 0.94, true]], [[4, 75, 2, 0.56], [6, 79, 2, 0.58]]),
];

const TOWER_TOWN_B = transposeBars(TOWER_TOWN_A, 3);

const TOWER_ADV_A: readonly ComposedBar[] = [
  b(36, [48, 55, 60, 63], [[0, 67, 2, 0.88], [2, 72, 2, 0.92, true], [4, 75, 4, 0.96, true]], undefined, { glissando: true }),
  b(46, [53, 58, 62, 65], [[0, 74, 3, 0.9, true], [3, 72, 1, 0.82, true], [4, 70, 4, 0.88, true]]),
  b(44, [51, 56, 60, 63], [[0, 72, 2, 0.9], [2, 75, 2, 0.94, true], [4, 77, 2, 0.96, true], [6, 75, 2, 0.9, true]]),
  b(43, [50, 55, 59, 62], [[0, 74, 4, 0.9, true], [4, 71, 4, 0.86, true]]),
  b(41, [53, 56, 60, 65], [[0, 72, 2, 0.9], [2, 74, 2, 0.92, true], [4, 75, 4, 0.96, true]]),
  b(39, [51, 55, 58, 63], [[0, 79, 3, 0.96, true], [3, 77, 1, 0.88, true], [4, 75, 4, 0.92, true]]),
  b(43, [50, 55, 59, 62], [[0, 74, 2, 0.88], [2, 71, 2, 0.84, true], [4, 67, 2, 0.82, true], [6, 71, 2, 0.84, true]]),
  b(36, [48, 55, 60, 63], [[0, 72, 7, 0.92, true]]),
];

const TOWER_ADV_B = transposeBars(TOWER_ADV_A, 3);

// =============================================================================
// 6. INFERNO — Volcanic Abyss (E Phrygian / E Harmonic Minor)
// =============================================================================

const INFERNO_TOWN_A: readonly ComposedBar[] = [
  b(40, [52, 55, 59, 64], [[0, 64, 2, 0.96], [2, 65, 2, 0.94, true], [4, 64, 2, 0.92, true], [6, 62, 2, 0.88, true]], [[0, 52, 4, 0.68], [4, 53, 4, 0.68]]),
  b(41, [53, 57, 60, 65], [[0, 65, 3, 0.96, true], [3, 64, 1, 0.86, true], [4, 60, 4, 0.92, true]]),
  b(40, [52, 55, 59, 64], [[0, 59, 2, 0.92], [2, 64, 2, 0.96, true], [4, 67, 2, 1.0, true], [6, 65, 2, 0.92, true]]),
  b(47, [51, 54, 59, 63], [[0, 63, 4, 0.96, true], [4, 66, 2, 0.94, true], [6, 63, 2, 0.88, true]]),
  b(40, [52, 55, 59, 64], [[0, 71, 3, 1.02], [3, 69, 1, 0.9, true], [4, 67, 2, 0.94, true], [6, 65, 2, 0.9, true]]),
  b(41, [53, 57, 60, 65], [[0, 65, 2, 0.94, true], [2, 64, 2, 0.9, true], [4, 62, 4, 0.9, true]]),
  b(47, [51, 54, 59, 63], [[0, 63, 2, 0.92], [2, 64, 2, 0.94, true], [4, 66, 2, 0.96, true], [6, 63, 2, 0.88, true]]),
  b(40, [52, 55, 59, 64], [[0, 64, 7, 1.0, true]], [[4, 59, 2, 0.66], [6, 53, 2, 0.66]]),
];

const INFERNO_TOWN_B = transposeBars(INFERNO_TOWN_A, -2);

const INFERNO_ADV_A: readonly ComposedBar[] = [
  b(40, [52, 55, 59, 64], [[0, 59, 2, 0.94], [2, 60, 2, 0.92, true], [4, 64, 4, 0.98, true]], [[0, 52, 4, 0.62]]),
  b(41, [53, 57, 60, 65], [[0, 65, 3, 0.95, true], [3, 64, 1, 0.86, true], [4, 62, 4, 0.9, true]]),
  b(43, [50, 55, 59, 62], [[0, 67, 2, 0.94], [2, 65, 2, 0.9, true], [4, 64, 2, 0.88, true], [6, 62, 2, 0.84, true]]),
  b(47, [51, 54, 59, 63], [[0, 63, 6, 0.96, true]], [[4, 66, 2, 0.66], [6, 71, 2, 0.66]]),
  b(40, [52, 55, 59, 64], [[0, 64, 2, 0.94], [2, 67, 2, 0.96, true], [4, 65, 2, 0.94, true], [6, 64, 2, 0.9, true]]),
  b(41, [53, 57, 60, 65], [[0, 60, 2, 0.9], [2, 64, 2, 0.92, true], [4, 65, 4, 0.94, true]]),
  b(47, [51, 54, 59, 63], [[0, 63, 3, 0.92], [3, 62, 1, 0.86, true], [4, 59, 4, 0.9, true]]),
  b(40, [52, 55, 59, 64], [[0, 64, 7, 0.96, true]]),
];

const INFERNO_ADV_B = transposeBars(INFERNO_ADV_A, 1);

function pureOrchestralScore(
  mood: MoodScore['mood'],
  title: string,
  bpm: number,
  beatsPerBar: 3 | 4,
  reverbStyle: 'warm' | 'cathedral',
  reverbMix: number,
  delayMix: number,
  silkCutoffHz: number,
  sections: MoodScore['sections']
): MoodScore {
  return {
    mood,
    title,
    bpm,
    beatsPerBar,
    swing: 0,
    reverbStyle,
    reverbMix,
    delayMix,
    silkCutoffHz,
    wobbleRateHz: 0,
    wobbleDepthSec: 0,
    vinylGain: 0,
    fadeInSec: 0.7,
    sections,
  };
}

export type OrchestralFactionMood =
  | 'menu'
  | 'adventure_castle'
  | 'adventure_necropolis'
  | 'adventure_rampart'
  | 'adventure_tower'
  | 'adventure_inferno'
  | 'town_castle'
  | 'town_necropolis'
  | 'town_rampart'
  | 'town_tower'
  | 'town_inferno';

export const ORCHESTRAL_FACTION_SCORES: Record<OrchestralFactionMood, MoodScore> = {
  menu: pureOrchestralScore(
    'menu',
    'Chronicles of the Sovereign Crown',
    82,
    4,
    'cathedral',
    0.58,
    0.18,
    6200,
    {
      A: {
        id: 'A',
        bars: MAIN_A,
        leadVoice: 'horn',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.85,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: MAIN_B,
        leadVoice: 'horn_flute',
        counterVoice: 'strings',
        padVoice: 'choir_strings',
        accompaniment: 'harp_arp',
        drums: 'victory_march',
        padIntensity: 0.96,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: MAIN_C,
        leadVoice: 'oboe',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.78,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: MAIN_D,
        leadVoice: 'horn',
        counterVoice: 'harpsichord',
        padVoice: 'choir_strings',
        accompaniment: 'harp_arp',
        drums: 'victory_march',
        padIntensity: 1.0,
        nextSection: 'A',
      },
    }
  ),

  town_castle: pureOrchestralScore(
    'town_castle',
    'Citadel of the Dawn',
    92,
    3,
    'cathedral',
    0.56,
    0.16,
    6500,
    {
      A: {
        id: 'A',
        bars: CASTLE_TOWN_A,
        leadVoice: 'oboe',
        counterVoice: 'harpsichord',
        padVoice: 'strings',
        accompaniment: 'waltz_castle',
        drums: 'waltz_castle',
        padIntensity: 0.82,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: CASTLE_TOWN_B,
        leadVoice: 'horn_flute',
        counterVoice: 'harp',
        padVoice: 'choir_strings',
        accompaniment: 'waltz_castle',
        drums: 'waltz_castle',
        padIntensity: 0.94,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: CASTLE_TOWN_A,
        leadVoice: 'flute',
        counterVoice: 'harpsichord',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.74,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: CASTLE_TOWN_B,
        leadVoice: 'horn',
        counterVoice: 'harpsichord',
        padVoice: 'choir_strings',
        accompaniment: 'waltz_castle',
        drums: 'waltz_castle',
        padIntensity: 0.96,
        nextSection: 'A',
      },
    }
  ),

  adventure_castle: pureOrchestralScore(
    'adventure_castle',
    'March Across Erathia',
    96,
    4,
    'warm',
    0.5,
    0.18,
    6400,
    {
      A: {
        id: 'A',
        bars: CASTLE_ADV_A,
        leadVoice: 'horn',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.8,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: CASTLE_ADV_B,
        leadVoice: 'horn_flute',
        counterVoice: 'harpsichord',
        padVoice: 'choir_strings',
        accompaniment: 'harpsi_ostinato',
        drums: 'victory_march',
        padIntensity: 0.9,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: CASTLE_ADV_A,
        leadVoice: 'oboe',
        counterVoice: 'lute',
        padVoice: 'strings',
        accompaniment: 'lute_arp',
        drums: 'none',
        padIntensity: 0.74,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: CASTLE_ADV_B,
        leadVoice: 'horn',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.86,
        nextSection: 'A',
      },
    }
  ),

  town_necropolis: pureOrchestralScore(
    'town_necropolis',
    'Requiem of the Obsidian Spire',
    76,
    3,
    'cathedral',
    0.72,
    0.22,
    4600,
    {
      A: {
        id: 'A',
        bars: NECRO_TOWN_A,
        leadVoice: 'cello',
        counterVoice: 'harpsichord',
        padVoice: 'organ_choir',
        accompaniment: 'waltz_necro',
        drums: 'none',
        padIntensity: 0.88,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: NECRO_TOWN_B,
        leadVoice: 'cello_horn',
        counterVoice: 'harpsichord',
        padVoice: 'organ_strings',
        accompaniment: 'waltz_necro',
        drums: 'gothic_pulse',
        padIntensity: 0.96,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: NECRO_TOWN_A,
        leadVoice: 'oboe',
        counterVoice: 'celesta',
        padVoice: 'choir',
        accompaniment: 'sparse_bells',
        drums: 'none',
        padIntensity: 0.78,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: NECRO_TOWN_B,
        leadVoice: 'cello',
        counterVoice: 'harpsichord',
        padVoice: 'organ_choir',
        accompaniment: 'waltz_necro',
        drums: 'gothic_pulse',
        padIntensity: 0.98,
        nextSection: 'A',
      },
    }
  ),

  adventure_necropolis: pureOrchestralScore(
    'adventure_necropolis',
    'Ash & Shadowlands',
    78,
    4,
    'cathedral',
    0.68,
    0.24,
    4500,
    {
      A: {
        id: 'A',
        bars: NECRO_ADV_A,
        leadVoice: 'cello',
        counterVoice: 'harpsichord',
        padVoice: 'organ_strings',
        accompaniment: 'dark_ostinato',
        drums: 'none',
        padIntensity: 0.82,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: NECRO_ADV_B,
        leadVoice: 'cello_horn',
        counterVoice: 'celesta',
        padVoice: 'organ_choir',
        accompaniment: 'dark_ostinato',
        drums: 'gothic_pulse',
        padIntensity: 0.92,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: NECRO_ADV_A,
        leadVoice: 'oboe',
        counterVoice: 'harp',
        padVoice: 'choir',
        accompaniment: 'sparse_bells',
        drums: 'none',
        padIntensity: 0.75,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: NECRO_ADV_B,
        leadVoice: 'cello',
        counterVoice: 'harpsichord',
        padVoice: 'organ_strings',
        accompaniment: 'dark_ostinato',
        drums: 'none',
        padIntensity: 0.88,
        nextSection: 'A',
      },
    }
  ),

  town_rampart: pureOrchestralScore(
    'town_rampart',
    'Sanctuary of Silver Boughs',
    86,
    4,
    'warm',
    0.58,
    0.2,
    6600,
    {
      A: {
        id: 'A',
        bars: RAMPART_TOWN_A,
        leadVoice: 'flute',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.8,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: RAMPART_TOWN_B,
        leadVoice: 'oboe',
        counterVoice: 'harp',
        padVoice: 'choir_strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.88,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: RAMPART_TOWN_A,
        leadVoice: 'horn_flute',
        counterVoice: 'lute',
        padVoice: 'strings',
        accompaniment: 'lute_arp',
        drums: 'none',
        padIntensity: 0.84,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: RAMPART_TOWN_B,
        leadVoice: 'flute',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.78,
        nextSection: 'A',
      },
    }
  ),

  adventure_rampart: pureOrchestralScore(
    'adventure_rampart',
    'Paths of the Emerald Wood',
    92,
    4,
    'warm',
    0.54,
    0.2,
    6600,
    {
      A: {
        id: 'A',
        bars: RAMPART_ADV_A,
        leadVoice: 'flute',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.78,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: RAMPART_ADV_B,
        leadVoice: 'horn_flute',
        counterVoice: 'harp',
        padVoice: 'choir_strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.88,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: RAMPART_ADV_A,
        leadVoice: 'oboe',
        counterVoice: 'lute',
        padVoice: 'strings',
        accompaniment: 'lute_arp',
        drums: 'none',
        padIntensity: 0.76,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: RAMPART_ADV_B,
        leadVoice: 'horn',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.84,
        nextSection: 'A',
      },
    }
  ),

  town_tower: pureOrchestralScore(
    'town_tower',
    'Spires of Arcane Frost',
    84,
    4,
    'cathedral',
    0.66,
    0.26,
    7200,
    {
      A: {
        id: 'A',
        bars: TOWER_TOWN_A,
        leadVoice: 'celesta',
        counterVoice: 'harpsichord',
        padVoice: 'strings',
        accompaniment: 'celesta_arp',
        drums: 'none',
        padIntensity: 0.78,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: TOWER_TOWN_B,
        leadVoice: 'horn_flute',
        counterVoice: 'celesta',
        padVoice: 'choir_strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.9,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: TOWER_TOWN_A,
        leadVoice: 'oboe',
        counterVoice: 'harpsichord',
        padVoice: 'strings',
        accompaniment: 'harpsi_ostinato',
        drums: 'none',
        padIntensity: 0.82,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: TOWER_TOWN_B,
        leadVoice: 'celesta',
        counterVoice: 'harp',
        padVoice: 'choir',
        accompaniment: 'celesta_arp',
        drums: 'none',
        padIntensity: 0.85,
        nextSection: 'A',
      },
    }
  ),

  adventure_tower: pureOrchestralScore(
    'adventure_tower',
    'Winds Over Bracada',
    90,
    4,
    'cathedral',
    0.6,
    0.24,
    7000,
    {
      A: {
        id: 'A',
        bars: TOWER_ADV_A,
        leadVoice: 'oboe',
        counterVoice: 'celesta',
        padVoice: 'strings',
        accompaniment: 'celesta_arp',
        drums: 'none',
        padIntensity: 0.8,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: TOWER_ADV_B,
        leadVoice: 'horn',
        counterVoice: 'harpsichord',
        padVoice: 'choir_strings',
        accompaniment: 'harpsi_ostinato',
        drums: 'none',
        padIntensity: 0.92,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: TOWER_ADV_A,
        leadVoice: 'flute',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.76,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: TOWER_ADV_B,
        leadVoice: 'celesta',
        counterVoice: 'harpsichord',
        padVoice: 'strings',
        accompaniment: 'sparse_bells',
        drums: 'none',
        padIntensity: 0.84,
        nextSection: 'A',
      },
    }
  ),

  town_inferno: pureOrchestralScore(
    'town_inferno',
    'Furnace of the Abyss',
    88,
    4,
    'cathedral',
    0.64,
    0.2,
    4800,
    {
      A: {
        id: 'A',
        bars: INFERNO_TOWN_A,
        leadVoice: 'cello_horn',
        counterVoice: 'harpsichord',
        padVoice: 'organ_choir',
        accompaniment: 'dark_ostinato',
        drums: 'gothic_pulse',
        padIntensity: 0.92,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: INFERNO_TOWN_B,
        leadVoice: 'horn',
        counterVoice: 'cello',
        padVoice: 'organ_strings',
        accompaniment: 'dark_ostinato',
        drums: 'combat_necro',
        padIntensity: 0.98,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: INFERNO_TOWN_A,
        leadVoice: 'oboe',
        counterVoice: 'harpsichord',
        padVoice: 'choir',
        accompaniment: 'sparse_bells',
        drums: 'none',
        padIntensity: 0.8,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: INFERNO_TOWN_B,
        leadVoice: 'cello_horn',
        counterVoice: 'harpsichord',
        padVoice: 'organ_choir',
        accompaniment: 'dark_ostinato',
        drums: 'gothic_pulse',
        padIntensity: 0.96,
        nextSection: 'A',
      },
    }
  ),

  adventure_inferno: pureOrchestralScore(
    'adventure_inferno',
    'Cinders of Eeofol',
    94,
    4,
    'cathedral',
    0.58,
    0.22,
    4900,
    {
      A: {
        id: 'A',
        bars: INFERNO_ADV_A,
        leadVoice: 'horn',
        counterVoice: 'cello',
        padVoice: 'organ_strings',
        accompaniment: 'dark_ostinato',
        drums: 'gothic_pulse',
        padIntensity: 0.86,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: INFERNO_ADV_B,
        leadVoice: 'cello_horn',
        counterVoice: 'harpsichord',
        padVoice: 'organ_choir',
        accompaniment: 'dark_ostinato',
        drums: 'combat_necro',
        padIntensity: 0.94,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: INFERNO_ADV_A,
        leadVoice: 'cello',
        counterVoice: 'celesta',
        padVoice: 'choir',
        accompaniment: 'sparse_bells',
        drums: 'none',
        padIntensity: 0.78,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: INFERNO_ADV_B,
        leadVoice: 'horn',
        counterVoice: 'cello',
        padVoice: 'organ_strings',
        accompaniment: 'dark_ostinato',
        drums: 'gothic_pulse',
        padIntensity: 0.9,
        nextSection: 'A',
      },
    }
  ),
};
