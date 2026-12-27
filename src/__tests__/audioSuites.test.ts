import { describe, expect, it } from 'vitest';
import { ALL_MUSIC_MOODS, MOOD_SCORES } from '../audio';

describe('Classic Orchestral Fantasy Music Suites', () => {
  it('defines a complete 4-section pure orchestral score for every MusicMood', () => {
    for (const mood of ALL_MUSIC_MOODS) {
      const score = MOOD_SCORES[mood];
      expect(score, `missing score for ${mood}`).toBeDefined();
      expect(score.mood).toBe(mood);
      expect(score.bpm).toBeGreaterThanOrEqual(50);
      expect(score.bpm).toBeLessThanOrEqual(160);
      // Pure orchestral fantasy: zero vinyl crackle & zero tape wobble
      expect(score.vinylGain).toBe(0);
      expect(score.wobbleDepthSec).toBe(0);

      for (const secId of ['A', 'B', 'C', 'D'] as const) {
        const sec = score.sections[secId];
        expect(sec, `missing section ${secId} for ${mood}`).toBeDefined();
        expect(sec.bars.length).toBeGreaterThan(0);
        expect(['A', 'B', 'C', 'D']).toContain(sec.nextSection);

        for (const bar of sec.bars) {
          expect(bar.bass).toBeGreaterThanOrEqual(24);
          expect(bar.bass).toBeLessThanOrEqual(84);
          expect(bar.voicing.length).toBeGreaterThan(0);
          for (const v of bar.voicing) {
            expect(v).toBeGreaterThanOrEqual(36);
            expect(v).toBeLessThanOrEqual(96);
          }
          if (bar.melody) {
            for (const [step, midi, dur] of bar.melody) {
              expect(step).toBeGreaterThanOrEqual(0);
              expect(midi).toBeGreaterThanOrEqual(40);
              expect(midi).toBeLessThanOrEqual(96);
              expect(dur).toBeGreaterThan(0);
            }
          }
        }
      }
    }
  });

  it('gives all 5 factions distinct Town and Adventure scores', () => {
    const factions = ['castle', 'necropolis', 'rampart', 'tower', 'inferno'] as const;
    const titles = new Set<string>();
    for (const f of factions) {
      const town = MOOD_SCORES[`town_${f}`];
      const adv = MOOD_SCORES[`adventure_${f}`];
      expect(town.title).not.toBe(adv.title);
      titles.add(town.title);
      titles.add(adv.title);
    }
    expect(titles.size).toBe(10);
  });
});
