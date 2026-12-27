import type { MusicMood } from './types';
import { ORCHESTRAL_FACTION_SCORES } from './factionSuites';

export type SectionId = 'A' | 'B' | 'C' | 'D';

/**
 * Compact composed note tuple:
 * [stepInBar (0..7 for 4/4, 0..5 for 3/4), midiNote, durationInEighths, velocity (0..1)?, legato?]
 */
export type ComposedNote = readonly [
  step: number,
  midi: number,
  durEighths: number,
  vel?: number,
  legato?: boolean,
];

export interface ComposedBar {
  bass: number;
  /** Optional passing bass note played mid-bar */
  bassAlt?: number;
  voicing: readonly number[];
  melody?: readonly ComposedNote[];
  counter?: readonly ComposedNote[];
  /** Optional harp/celesta glissando sweep at bar start */
  glissando?: boolean;
}

export interface SuiteSection {
  id: SectionId;
  bars: readonly ComposedBar[];
  leadVoice: 'flute' | 'oboe' | 'cello' | 'celesta' | 'horn' | 'horn_flute' | 'cello_horn' | 'none';
  counterVoice: 'harp' | 'lute' | 'celesta' | 'strings' | 'cello' | 'harpsichord' | 'none';
  padVoice: 'rhodes' | 'strings' | 'organ' | 'choir' | 'choir_strings' | 'organ_choir' | 'rhodes_strings' | 'organ_strings' | 'none';
  accompaniment: 'harp_arp' | 'lute_arp' | 'celesta_arp' | 'harpsi_ostinato' | 'waltz_castle' | 'waltz_necro' | 'dark_ostinato' | 'sparse_bells' | 'none';
  drums: 'none' | 'lofi_pastoral' | 'waltz_castle' | 'waltz_necro' | 'gothic_pulse' | 'combat_castle' | 'combat_necro' | 'victory_march';
  padIntensity: number;
  nextSection: SectionId;
}

export interface MoodScore {
  mood: MusicMood;
  title: string;
  bpm: number;
  beatsPerBar: 3 | 4;
  swing: number;
  reverbStyle: 'warm' | 'cathedral';
  reverbMix: number;
  delayMix: number;
  silkCutoffHz: number;
  wobbleRateHz: number;
  wobbleDepthSec: number;
  vinylGain: number;
  fadeInSec: number;
  sections: Record<SectionId, SuiteSection>;
}

// Helper to build an 8- or 16-bar phrase cleanly without repetition
function bar(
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

// ============================================================================
// 6. COMBAT CASTLE — "Banner of the Dawn" (116 BPM, 4/4, D Dorian)
// ============================================================================

const COMBAT_CASTLE_A: readonly ComposedBar[] = [
  // Stirring heroic brass & flute battle march (bars 1-16)
  bar(38, [50, 57, 62, 65], [[0, 62, 2, 0.96], [2, 62, 1, 0.84], [3, 64, 1, 0.86], [4, 65, 2, 0.96], [6, 69, 2, 1.0]]),
  bar(38, [50, 57, 62, 69], [[0, 67, 2, 0.94, true], [2, 65, 2, 0.9, true], [4, 64, 4, 0.92, true]]),
  bar(48, [55, 60, 64, 67], [[0, 60, 2, 0.92], [2, 64, 2, 0.94, true], [4, 67, 2, 0.98, true], [6, 72, 2, 1.02, true]]),
  bar(43, [50, 55, 59, 67], [[0, 71, 3, 0.98, true], [3, 69, 1, 0.88, true], [4, 67, 4, 0.94, true]]),
  bar(46, [53, 58, 62, 65], [[0, 69, 2, 0.96], [2, 70, 2, 0.96, true], [4, 74, 3, 1.04, true], [7, 72, 1, 0.9, true]]),
  bar(48, [55, 60, 64, 67], [[0, 72, 2, 0.98], [2, 71, 2, 0.92, true], [4, 67, 4, 0.94, true]]),
  bar(45, [52, 57, 62, 64], [[0, 69, 2, 0.94], [2, 67, 2, 0.9, true], [4, 65, 2, 0.9, true], [6, 64, 2, 0.88, true]]),
  bar(45, [52, 57, 60, 64], [[0, 64, 4, 0.92], [4, 69, 4, 0.96, true]]),
  bar(38, [50, 57, 62, 65], [[0, 74, 3, 1.02], [3, 72, 1, 0.9, true], [4, 69, 2, 0.96, true], [6, 65, 2, 0.9, true]]),
  bar(41, [53, 57, 60, 65], [[0, 69, 2, 0.96], [2, 72, 2, 0.98, true], [4, 74, 4, 1.02, true]]),
  bar(43, [50, 55, 59, 67], [[0, 76, 2, 1.02], [2, 74, 2, 0.96, true], [4, 71, 2, 0.94, true], [6, 67, 2, 0.88, true]]),
  bar(38, [50, 57, 62, 65], [[0, 69, 6, 0.96, true]]),
  bar(46, [53, 58, 62, 65], [[0, 70, 2, 0.96], [2, 69, 2, 0.92, true], [4, 65, 2, 0.9, true], [6, 69, 2, 0.94, true]]),
  bar(48, [55, 60, 64, 67], [[0, 72, 2, 0.98], [2, 69, 2, 0.92, true], [4, 67, 2, 0.9, true], [6, 64, 2, 0.88, true]]),
  bar(45, [52, 57, 60, 64], [[0, 65, 2, 0.92], [2, 64, 2, 0.88, true], [4, 62, 2, 0.88, true], [6, 64, 2, 0.9, true]]),
  bar(38, [50, 57, 62, 65], [[0, 62, 6, 0.98, true]]),
];

const COMBAT_CASTLE_B: readonly ComposedBar[] = [
  // Triumphant F Major / G Dorian tactical surge (horn + soaring flute dialogue)
  bar(41, [53, 57, 60, 65], [[0, 72, 2, 0.98], [2, 74, 2, 0.98, true], [4, 76, 2, 1.02, true], [6, 77, 2, 1.04, true]]),
  bar(48, [55, 60, 64, 67], [[0, 79, 4, 1.04, true], [4, 76, 4, 0.96, true]]),
  bar(43, [50, 55, 59, 67], [[0, 74, 2, 0.96], [2, 76, 2, 0.98, true], [4, 79, 2, 1.02, true], [6, 74, 2, 0.94, true]]),
  bar(38, [50, 57, 62, 65], [[0, 74, 6, 0.98, true]]),
  bar(46, [53, 58, 62, 65], [[0, 74, 2, 0.96], [2, 77, 2, 1.0, true], [4, 76, 2, 0.98, true], [6, 74, 2, 0.94, true]]),
  bar(41, [53, 57, 60, 65], [[0, 72, 2, 0.96], [2, 69, 2, 0.92, true], [4, 72, 4, 0.96, true]]),
  bar(43, [50, 55, 59, 67], [[0, 71, 2, 0.94], [2, 74, 2, 0.96, true], [4, 76, 2, 0.98, true], [6, 74, 2, 0.94, true]]),
  bar(45, [52, 57, 61, 64], [[0, 73, 4, 0.96], [4, 69, 4, 0.94, true]]),
  bar(41, [53, 57, 60, 65], [[0, 77, 3, 1.02], [3, 76, 1, 0.9, true], [4, 74, 2, 0.96, true], [6, 72, 2, 0.92, true]]),
  bar(48, [55, 60, 64, 67], [[0, 76, 2, 0.98], [2, 74, 2, 0.94, true], [4, 72, 4, 0.94, true]]),
  bar(46, [53, 58, 62, 65], [[0, 74, 2, 0.96], [2, 72, 2, 0.92, true], [4, 70, 2, 0.92, true], [6, 69, 2, 0.9, true]]),
  bar(43, [50, 55, 59, 67], [[0, 71, 2, 0.94], [2, 74, 2, 0.96, true], [4, 71, 4, 0.94, true]]),
  bar(48, [55, 60, 62, 67], [[0, 72, 2, 0.96], [2, 74, 2, 0.96, true], [4, 76, 4, 1.0, true]]),
  bar(45, [52, 57, 60, 64], [[0, 72, 2, 0.94], [2, 71, 2, 0.92, true], [4, 69, 4, 0.94, true]]),
  bar(43, [50, 55, 59, 67], [[0, 67, 2, 0.9], [2, 69, 2, 0.92, true], [4, 71, 2, 0.94, true], [6, 74, 2, 0.96, true]]),
  bar(45, [52, 57, 61, 64], [[0, 69, 6, 0.96, true]]),
];

const COMBAT_CASTLE_C: readonly ComposedBar[] = [
  // Urgent heroic cavalry charge: syncopated brass calls & driving eighth-note flute counterlines
  bar(38, [50, 57, 62, 65], [[0, 69, 1, 0.98], [1, 70, 1, 0.92, true], [2, 74, 2, 1.04, true], [4, 72, 1, 0.96, true], [5, 70, 1, 0.92, true], [6, 69, 2, 0.96, true]]),
  bar(48, [55, 60, 64, 67], [[0, 72, 1, 0.98], [1, 74, 1, 0.94, true], [2, 76, 2, 1.02, true], [4, 74, 2, 0.96, true], [6, 72, 2, 0.92, true]]),
  bar(43, [50, 55, 59, 67], [[0, 74, 2, 1.0], [2, 76, 1, 0.94, true], [3, 74, 1, 0.92, true], [4, 71, 2, 0.96, true], [6, 67, 2, 0.9, true]]),
  bar(45, [52, 57, 61, 64], [[0, 69, 1, 0.96], [1, 73, 1, 0.94, true], [2, 76, 2, 1.02, true], [4, 73, 2, 0.96, true], [6, 69, 2, 0.92, true]]),
  bar(46, [53, 58, 62, 65], [[0, 74, 2, 1.02], [2, 77, 2, 1.04, true], [4, 76, 1, 0.96, true], [5, 74, 1, 0.94, true], [6, 70, 2, 0.92, true]]),
  bar(41, [53, 57, 60, 65], [[0, 72, 2, 0.98], [2, 74, 1, 0.94, true], [3, 76, 1, 0.96, true], [4, 77, 2, 1.02, true], [6, 72, 2, 0.94, true]]),
  bar(43, [50, 55, 59, 67], [[0, 76, 2, 1.0], [2, 74, 1, 0.94, true], [3, 71, 1, 0.92, true], [4, 69, 2, 0.92, true], [6, 74, 2, 0.96, true]]),
  bar(38, [50, 57, 62, 65], [[0, 74, 4, 1.02, true], [4, 69, 4, 0.96, true]]),
];

const COMBAT_CASTLE_D: readonly ComposedBar[] = [
  // Brief tactical lull (8 bars: tense low heartbeat + lone distant horn)
  bar(38, [50, 57, 62], [[0, 62, 6, 0.72]]),
  bar(38, [50, 57, 62], undefined),
  bar(43, [50, 55, 62], [[0, 67, 6, 0.74]]),
  bar(45, [52, 57, 64], [[4, 69, 4, 0.78]]),
  bar(46, [53, 58, 62], [[0, 65, 6, 0.74]]),
  bar(48, [55, 60, 64], [[0, 67, 6, 0.76]]),
  bar(45, [52, 57, 62], [[0, 69, 4, 0.8], [4, 72, 4, 0.84]]),
  bar(45, [52, 57, 61], [[0, 69, 6, 0.85]]),
];

// ============================================================================
// 7. COMBAT NECROPOLIS — "March of the Pale Crown" (112 BPM, 4/4, E Harm Min)
// ============================================================================

const COMBAT_NECRO_A: readonly ComposedBar[] = [
  // Menacing lyrical gothic battle theme (cello + horn over pulsing organ & celesta)
  bar(40, [52, 55, 59, 64], [[0, 52, 2, 0.96], [2, 53, 1, 0.9], [3, 52, 1, 0.86], [4, 59, 4, 1.02, true]]),
  bar(41, [53, 57, 60, 64], [[0, 60, 2, 0.98, true], [2, 59, 2, 0.94, true], [4, 57, 2, 0.92, true], [6, 53, 2, 0.9, true]]),
  bar(40, [52, 56, 59, 64], [[0, 56, 3, 0.96], [3, 57, 1, 0.88, true], [4, 59, 2, 0.98, true], [6, 64, 2, 1.02, true]]),
  bar(45, [52, 57, 60, 64], [[0, 63, 2, 0.98, true], [2, 64, 2, 1.0, true], [4, 60, 4, 0.96, true]]),
  bar(48, [55, 60, 64, 67], [[0, 64, 2, 1.0], [2, 63, 2, 0.96, true], [4, 60, 2, 0.94, true], [6, 59, 2, 0.92, true]]),
  bar(41, [53, 57, 60, 65], [[0, 60, 3, 0.98], [3, 59, 1, 0.9, true], [4, 57, 4, 0.94, true]]),
  bar(38, [50, 53, 57, 62], [[0, 57, 2, 0.94], [2, 56, 2, 0.92, true], [4, 53, 2, 0.9, true], [6, 52, 2, 0.88, true]]),
  bar(47, [51, 57, 59, 63], [[0, 51, 2, 0.92], [2, 54, 2, 0.94, true], [4, 59, 4, 0.98, true]]),
  bar(40, [52, 55, 59, 64], [[0, 64, 3, 1.04], [3, 63, 1, 0.94, true], [4, 60, 2, 0.96, true], [6, 59, 2, 0.92, true]]),
  bar(41, [53, 57, 60, 64], [[0, 60, 2, 0.98], [2, 64, 2, 1.02, true], [4, 65, 4, 1.04, true]]),
  bar(43, [50, 55, 58, 62], [[0, 64, 2, 1.0], [2, 62, 2, 0.96, true], [4, 58, 4, 0.96, true]]),
  bar(45, [52, 57, 60, 64], [[0, 57, 2, 0.94], [2, 60, 2, 0.98, true], [4, 64, 4, 1.02, true]]),
  bar(48, [55, 60, 64, 67], [[0, 63, 2, 0.98], [2, 60, 2, 0.94, true], [4, 59, 2, 0.92, true], [6, 57, 2, 0.9, true]]),
  bar(41, [53, 57, 60, 64], [[0, 59, 2, 0.94], [2, 57, 2, 0.92, true], [4, 53, 4, 0.92, true]]),
  bar(47, [51, 57, 59, 63], [[0, 54, 2, 0.92], [2, 57, 2, 0.94, true], [4, 59, 2, 0.96, true], [6, 51, 2, 0.92, true]]),
  bar(40, [52, 55, 59, 64], [[0, 52, 6, 1.0, true]]),
];

const COMBAT_NECRO_B: readonly ComposedBar[] = [
  // Dramatic gothic counterpoint (swirling high celesta + sweeping cello/horn)
  bar(45, [52, 57, 60, 64], [[0, 69, 3, 0.98], [3, 67, 1, 0.9, true], [4, 64, 2, 0.94, true], [6, 60, 2, 0.9, true]]),
  bar(41, [53, 57, 60, 65], [[0, 65, 2, 0.98], [2, 64, 2, 0.94, true], [4, 60, 4, 0.94, true]]),
  bar(38, [50, 53, 57, 62], [[0, 62, 2, 0.96], [2, 65, 2, 0.98, true], [4, 69, 4, 1.02, true]]),
  bar(40, [52, 56, 59, 64], [[0, 68, 3, 1.02, true], [3, 69, 1, 0.92, true], [4, 64, 4, 0.96, true]]),
  bar(48, [55, 60, 64, 67], [[0, 67, 2, 0.98], [2, 64, 2, 0.94, true], [4, 60, 2, 0.92, true], [6, 64, 2, 0.96, true]]),
  bar(46, [53, 58, 62, 65], [[0, 65, 3, 1.0], [3, 64, 1, 0.92, true], [4, 62, 4, 0.96, true]]),
  bar(47, [51, 57, 59, 63], [[0, 63, 2, 0.98], [2, 64, 2, 1.0, true], [4, 66, 2, 1.02, true], [6, 63, 2, 0.96, true]]),
  bar(40, [52, 55, 59, 64], [[0, 64, 6, 1.0, true]]),
  bar(45, [52, 57, 60, 64], [[0, 64, 2, 0.96], [2, 67, 2, 0.98, true], [4, 69, 2, 1.02, true], [6, 72, 2, 1.04, true]]),
  bar(41, [53, 57, 60, 64], [[0, 71, 2, 1.02, true], [2, 69, 2, 0.96, true], [4, 65, 4, 0.96, true]]),
  bar(47, [51, 57, 59, 63], [[0, 66, 2, 0.98], [2, 63, 2, 0.94, true], [4, 59, 4, 0.94, true]]),
  bar(40, [52, 55, 59, 64], [[0, 64, 2, 0.98], [2, 59, 2, 0.94, true], [4, 55, 4, 0.92, true]]),
  bar(48, [55, 60, 64, 67], [[0, 60, 2, 0.94], [2, 64, 2, 0.98, true], [4, 67, 4, 1.0, true]]),
  bar(41, [53, 57, 60, 64], [[0, 65, 2, 0.98], [2, 64, 2, 0.94, true], [4, 60, 4, 0.94, true]]),
  bar(47, [51, 57, 59, 63], [[0, 59, 2, 0.94], [2, 63, 2, 0.98, true], [4, 66, 4, 1.0, true]]),
  bar(47, [51, 57, 59, 63], [[0, 63, 6, 0.98, true]]),
];

const COMBAT_NECRO_C: readonly ComposedBar[] = [
  // Relentless gothic climax: jagged tritone/minor-6th horn leaps & swirling celesta counter-patterns
  bar(40, [52, 55, 59, 64], [[0, 64, 1, 1.0], [1, 63, 1, 0.94, true], [2, 60, 2, 0.98, true], [4, 59, 2, 0.96, true], [6, 52, 2, 0.94, true]], [[4, 76, 2, 0.56], [6, 79, 2, 0.54]]),
  bar(41, [53, 57, 60, 65], [[0, 60, 1, 0.98], [1, 64, 1, 0.96, true], [2, 65, 2, 1.02, true], [4, 64, 2, 0.96, true], [6, 60, 2, 0.94, true]], [[4, 77, 2, 0.56], [6, 72, 2, 0.52]]),
  bar(47, [51, 57, 59, 63], [[0, 63, 2, 1.0], [2, 66, 1, 0.96, true], [3, 63, 1, 0.94, true], [4, 59, 2, 0.94, true], [6, 63, 2, 0.96, true]], [[4, 75, 4, 0.54]]),
  bar(40, [52, 56, 59, 64], [[0, 64, 2, 1.02], [2, 68, 2, 1.04, true], [4, 64, 4, 0.98, true]], [[4, 80, 2, 0.52], [6, 76, 2, 0.52]]),
  bar(48, [55, 60, 64, 67], [[0, 67, 1, 1.0], [1, 64, 1, 0.94, true], [2, 60, 2, 0.96, true], [4, 63, 2, 0.98, true], [6, 64, 2, 1.0, true]], [[4, 79, 2, 0.54], [6, 76, 2, 0.52]]),
  bar(38, [50, 53, 57, 62], [[0, 62, 2, 0.98], [2, 58, 1, 0.92, true], [3, 57, 1, 0.9, true], [4, 53, 2, 0.9, true], [6, 57, 2, 0.94, true]]),
  bar(47, [51, 57, 59, 63], [[0, 59, 1, 0.96], [1, 63, 1, 0.96, true], [2, 66, 2, 1.02, true], [4, 63, 2, 0.96, true], [6, 59, 2, 0.92, true]]),
  bar(40, [52, 55, 59, 64], [[0, 64, 4, 1.02, true], [4, 52, 4, 0.98, true]]),
];

const COMBAT_NECRO_D: readonly ComposedBar[] = [
  // Eerie ghostly calm before surge (8 bars)
  bar(40, [52, 59, 64], undefined, [[2, 76, 4, 0.56], [6, 77, 2, 0.52]]),
  bar(40, [52, 59, 65], undefined, [[4, 79, 4, 0.54]]),
  bar(41, [53, 57, 64], undefined, [[2, 81, 4, 0.56]]),
  bar(40, [52, 56, 64], undefined, [[4, 76, 4, 0.54]]),
  bar(45, [52, 57, 64], undefined, [[2, 72, 4, 0.54], [6, 76, 2, 0.52]]),
  bar(41, [53, 57, 65], undefined, [[4, 77, 4, 0.54]]),
  bar(47, [51, 57, 63], undefined, [[2, 75, 4, 0.56]]),
  bar(47, [51, 57, 63], undefined, [[4, 71, 4, 0.56]]),
];

// ============================================================================
// 8. VICTORY — "Crown of Triumph" (98 BPM, 4/4, D Major)
// ============================================================================

const VICTORY_A: readonly ComposedBar[] = [
  // Glorious 8-bar fanfare (French horn + harp glissandos + radiant strings)
  bar(38, [50, 57, 62, 66, 69], [[0, 62, 2, 1.0], [2, 66, 1, 0.92], [3, 69, 1, 0.96], [4, 74, 4, 1.06, true]], undefined, { glissando: true }),
  bar(43, [55, 59, 62, 66, 69], [[0, 71, 2, 0.98], [2, 73, 2, 1.0, true], [4, 74, 2, 1.02, true], [6, 76, 2, 1.04, true]]),
  bar(45, [52, 57, 61, 64, 69], [[0, 78, 3, 1.06, true], [3, 76, 1, 0.94, true], [4, 74, 2, 0.98, true], [6, 69, 2, 0.94, true]]),
  bar(38, [50, 57, 62, 66, 69], [[0, 74, 6, 1.04, true]], [[4, 81, 2, 0.68], [6, 86, 2, 0.66]]),
  bar(47, [54, 59, 62, 66, 69], [[0, 74, 2, 0.98], [2, 76, 2, 1.0, true], [4, 78, 2, 1.04, true], [6, 81, 2, 1.06, true]]),
  bar(43, [55, 59, 62, 67, 71], [[0, 79, 3, 1.04, true], [3, 78, 1, 0.94, true], [4, 76, 2, 0.98, true], [6, 74, 2, 0.96, true]]),
  bar(45, [52, 57, 62, 64, 69], [[0, 76, 4, 1.02], [4, 73, 4, 0.98, true]]),
  bar(38, [50, 57, 62, 66, 74], [[0, 74, 7, 1.06, true]], undefined, { glissando: true }),
];

const VICTORY_B: readonly ComposedBar[] = [
  // Radiant warm pastoral epilogue (flute + harp + warm Rhodes, 8 bars)
  bar(38, [50, 57, 62, 66, 69], [[0, 74, 3, 0.88], [3, 76, 1, 0.8, true], [4, 78, 4, 0.94, true]]),
  bar(43, [55, 59, 62, 66, 69], [[0, 79, 2, 0.94, true], [2, 78, 2, 0.88, true], [4, 74, 4, 0.9, true]]),
  bar(47, [54, 59, 62, 66, 69], [[0, 71, 2, 0.88], [2, 74, 2, 0.92, true], [4, 78, 4, 0.94, true]]),
  bar(45, [52, 57, 61, 64, 69], [[0, 76, 6, 0.92, true]]),
  bar(43, [55, 59, 62, 66, 71], [[0, 74, 2, 0.9], [2, 71, 2, 0.86, true], [4, 69, 2, 0.84, true], [6, 74, 2, 0.88, true]]),
  bar(40, [52, 55, 59, 62, 66], [[0, 76, 3, 0.92], [3, 74, 1, 0.84, true], [4, 71, 4, 0.88, true]]),
  bar(45, [52, 57, 62, 64, 69], [[0, 74, 4, 0.9], [4, 73, 4, 0.86, true]]),
  bar(38, [50, 57, 62, 66, 69], [[0, 74, 7, 0.92, true]], undefined, { glissando: true }),
];

const VICTORY_C: readonly ComposedBar[] = VICTORY_B;

const VICTORY_D: readonly ComposedBar[] = [
  bar(38, [50, 57, 62, 66, 69], undefined, [[2, 78, 4, 0.52]]),
  bar(43, [55, 59, 62, 66, 69], undefined, [[4, 74, 4, 0.5]]),
  bar(47, [54, 59, 62, 66, 69], undefined, [[2, 78, 4, 0.5]]),
  bar(45, [52, 57, 61, 64, 69], undefined, [[4, 76, 4, 0.48]]),
  bar(43, [55, 59, 62, 66, 71], undefined, [[2, 79, 4, 0.5]]),
  bar(40, [52, 55, 59, 62, 66], undefined, [[4, 76, 4, 0.48]]),
  bar(45, [52, 57, 62, 64, 69], undefined, [[2, 73, 4, 0.48]]),
  bar(38, [50, 57, 62, 66, 69], undefined, [[4, 74, 4, 0.5]]),
];

// ============================================================================
// 9. DEFEAT — "Elegy in Ash" (64 BPM, 4/4, D Minor)
// ============================================================================

const DEFEAT_A: readonly ComposedBar[] = [
  // Deeply expressive 8-bar solo cello & harp elegy
  bar(38, [50, 53, 57, 62], [[0, 57, 3, 0.92], [3, 55, 1, 0.82, true], [4, 53, 4, 0.9, true]]),
  bar(36, [48, 52, 55, 60], [[0, 52, 3, 0.88, true], [3, 53, 1, 0.82, true], [4, 55, 4, 0.9, true]]),
  bar(34, [46, 50, 53, 58], [[0, 58, 3, 0.94], [3, 57, 1, 0.86, true], [4, 53, 4, 0.88, true]]),
  bar(33, [45, 52, 57, 61], [[0, 52, 6, 0.88, true]]),
  bar(43, [50, 55, 58, 62], [[0, 55, 2, 0.9], [2, 57, 2, 0.92, true], [4, 58, 3, 0.96, true], [7, 57, 1, 0.84, true]]),
  bar(38, [50, 53, 57, 60], [[0, 57, 2, 0.92, true], [2, 55, 2, 0.88, true], [4, 53, 4, 0.88, true]]),
  bar(34, [46, 50, 53, 57], [[0, 53, 2, 0.88], [2, 52, 2, 0.84, true], [4, 50, 4, 0.86, true]]),
  bar(33, [45, 52, 55, 61], [[0, 49, 4, 0.84], [4, 50, 4, 0.88, true]]),
];

const DEFEAT_B: readonly ComposedBar[] = [
  // Quiet consoling harp & celesta nocturne
  bar(38, [50, 53, 57, 62], undefined, [[2, 74, 4, 0.48], [6, 77, 2, 0.44]]),
  bar(34, [46, 50, 53, 58], undefined, [[4, 74, 4, 0.46]]),
  bar(43, [50, 55, 58, 62], undefined, [[2, 70, 4, 0.45]]),
  bar(33, [45, 52, 57, 60], undefined, [[4, 72, 4, 0.44]]),
  bar(38, [50, 53, 57, 62], undefined, [[2, 69, 4, 0.45]]),
  bar(36, [48, 52, 55, 60], undefined, [[4, 72, 4, 0.44]]),
  bar(34, [46, 50, 53, 58], undefined, [[2, 70, 4, 0.44]]),
  bar(38, [50, 53, 57, 62], undefined, [[4, 69, 4, 0.45]]),
];

const DEFEAT_C: readonly ComposedBar[] = [
  // Gentle solo flute echo over dark strings
  bar(38, [50, 53, 57, 62], [[0, 69, 4, 0.82], [4, 65, 4, 0.78, true]]),
  bar(34, [46, 50, 53, 58], [[0, 67, 3, 0.82], [3, 65, 1, 0.76, true], [4, 62, 4, 0.78, true]]),
  bar(43, [50, 55, 58, 62], [[0, 67, 2, 0.82], [2, 69, 2, 0.84, true], [4, 70, 4, 0.86, true]]),
  bar(33, [45, 52, 57, 61], [[0, 69, 6, 0.82, true]]),
  bar(38, [50, 53, 57, 62], [[0, 65, 2, 0.8], [2, 64, 2, 0.78, true], [4, 62, 4, 0.8, true]]),
  bar(34, [46, 50, 53, 57], [[0, 65, 4, 0.8], [4, 62, 4, 0.76, true]]),
  bar(43, [50, 55, 58, 62], [[0, 64, 4, 0.78], [4, 62, 4, 0.76, true]]),
  bar(38, [50, 53, 57, 62], [[0, 62, 7, 0.8, true]]),
];

const DEFEAT_D: readonly ComposedBar[] = DEFEAT_B.slice(0, 6);

// ============================================================================

// Master Suite Registry (All 12 Moods)
// ============================================================================

export const MOOD_SCORES: Record<MusicMood, MoodScore> = {
  ...ORCHESTRAL_FACTION_SCORES,
  combat_castle: {
    mood: 'combat_castle',
    title: 'Banner of the Dawn',
    bpm: 116,
    beatsPerBar: 4,
    swing: 0.02,
    reverbStyle: 'warm',
    reverbMix: 0.38,
    delayMix: 0.14,
    silkCutoffHz: 5100,
    wobbleRateHz: 0,
    wobbleDepthSec: 0,
    vinylGain: 0,
    fadeInSec: 1.25,
    sections: {
      A: {
        id: 'A',
        bars: COMBAT_CASTLE_A,
        leadVoice: 'horn',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harpsi_ostinato',
        drums: 'combat_castle',
        padIntensity: 0.9,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: COMBAT_CASTLE_B,
        leadVoice: 'horn_flute',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harpsi_ostinato',
        drums: 'combat_castle',
        padIntensity: 1.0,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: COMBAT_CASTLE_C,
        leadVoice: 'horn_flute',
        counterVoice: 'harp',
        padVoice: 'rhodes_strings',
        accompaniment: 'harpsi_ostinato',
        drums: 'combat_castle',
        padIntensity: 1.0,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: COMBAT_CASTLE_D,
        leadVoice: 'horn',
        counterVoice: 'none',
        padVoice: 'strings',
        accompaniment: 'none',
        drums: 'gothic_pulse',
        padIntensity: 0.72,
        nextSection: 'A',
      },
    },
  },

  combat_necropolis: {
    mood: 'combat_necropolis',
    title: 'March of the Pale Crown',
    bpm: 112,
    beatsPerBar: 4,
    swing: 0.02,
    reverbStyle: 'cathedral',
    reverbMix: 0.5,
    delayMix: 0.2,
    silkCutoffHz: 4400,
    wobbleRateHz: 0,
    wobbleDepthSec: 0,
    vinylGain: 0,
    fadeInSec: 1.25,
    sections: {
      A: {
        id: 'A',
        bars: COMBAT_NECRO_A,
        leadVoice: 'cello_horn',
        counterVoice: 'celesta',
        padVoice: 'organ',
        accompaniment: 'dark_ostinato',
        drums: 'combat_necro',
        padIntensity: 0.92,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: COMBAT_NECRO_B,
        leadVoice: 'cello_horn',
        counterVoice: 'celesta',
        padVoice: 'organ_strings',
        accompaniment: 'celesta_arp',
        drums: 'combat_necro',
        padIntensity: 1.0,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: COMBAT_NECRO_C,
        leadVoice: 'cello_horn',
        counterVoice: 'celesta',
        padVoice: 'organ_strings',
        accompaniment: 'dark_ostinato',
        drums: 'combat_necro',
        padIntensity: 1.0,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: COMBAT_NECRO_D,
        leadVoice: 'none',
        counterVoice: 'celesta',
        padVoice: 'organ',
        accompaniment: 'sparse_bells',
        drums: 'gothic_pulse',
        padIntensity: 0.74,
        nextSection: 'A',
      },
    },
  },

  victory: {
    mood: 'victory',
    title: 'Crown of Triumph',
    bpm: 98,
    beatsPerBar: 4,
    swing: 0.02,
    reverbStyle: 'warm',
    reverbMix: 0.56,
    delayMix: 0.2,
    silkCutoffHz: 5000,
    wobbleRateHz: 0,
    wobbleDepthSec: 0,
    vinylGain: 0,
    fadeInSec: 0.45,
    sections: {
      A: {
        id: 'A',
        bars: VICTORY_A,
        leadVoice: 'horn',
        counterVoice: 'harp',
        padVoice: 'rhodes_strings',
        accompaniment: 'harp_arp',
        drums: 'victory_march',
        padIntensity: 1.0,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: VICTORY_B,
        leadVoice: 'flute',
        counterVoice: 'harp',
        padVoice: 'rhodes_strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.85,
        nextSection: 'D',
      },
      C: {
        id: 'C',
        bars: VICTORY_C,
        leadVoice: 'horn_flute',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.82,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: VICTORY_D,
        leadVoice: 'none',
        counterVoice: 'harp',
        padVoice: 'rhodes',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.65,
        nextSection: 'B',
      },
    },
  },

  defeat: {
    mood: 'defeat',
    title: 'Elegy in Ash',
    bpm: 64,
    beatsPerBar: 4,
    swing: 0.01,
    reverbStyle: 'cathedral',
    reverbMix: 0.7,
    delayMix: 0.26,
    silkCutoffHz: 3500,
    wobbleRateHz: 0,
    wobbleDepthSec: 0,
    vinylGain: 0,
    fadeInSec: 0.55,
    sections: {
      A: {
        id: 'A',
        bars: DEFEAT_A,
        leadVoice: 'cello',
        counterVoice: 'harp',
        padVoice: 'organ_strings',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.9,
        nextSection: 'B',
      },
      B: {
        id: 'B',
        bars: DEFEAT_B,
        leadVoice: 'none',
        counterVoice: 'celesta',
        padVoice: 'organ',
        accompaniment: 'harp_arp',
        drums: 'none',
        padIntensity: 0.68,
        nextSection: 'C',
      },
      C: {
        id: 'C',
        bars: DEFEAT_C,
        leadVoice: 'flute',
        counterVoice: 'harp',
        padVoice: 'strings',
        accompaniment: 'sparse_bells',
        drums: 'none',
        padIntensity: 0.76,
        nextSection: 'D',
      },
      D: {
        id: 'D',
        bars: DEFEAT_D,
        leadVoice: 'none',
        counterVoice: 'celesta',
        padVoice: 'organ',
        accompaniment: 'sparse_bells',
        drums: 'none',
        padIntensity: 0.6,
        nextSection: 'B',
      },
    },
  },
};
