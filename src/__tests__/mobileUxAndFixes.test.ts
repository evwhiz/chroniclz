import { describe, expect, it } from 'vitest';
import {
  syncStarterSelectionIntoPlayers,
} from '../ui/StartScreen';
import {
  getAllAttackApproaches,
  hexKey,
} from '../renderer/CombatCanvas';
import {
  getGraphicsQualityProfile,
  isValidGraphicsQuality,
} from '../renderer/graphicsQuality';
import { normalizePlannedPathWithOrigin } from '../renderer/AdventureCanvas';
import { computeTouchTooltipAnchor } from '../ui/CombatOverlay';
import type { NewGamePlayerConfig } from '../core';

describe('Iteration 8 — Mobile UX & Title/Town Fixes', () => {
  describe('syncStarterSelectionIntoPlayers', () => {
    it('preserves chosen hero, faction, name, and color when entering RMG/Hotseat', () => {
      const initial: NewGamePlayerConfig[] = [
        {
          name: 'Orrin',
          color: 'blue',
          faction: 'castle',
          type: 'human',
          team: 0,
          startingHeroTemplateId: 'orrin',
        },
        {
          name: 'Sandro',
          color: 'purple',
          faction: 'necropolis',
          type: 'ai',
          team: 1,
          startingHeroTemplateId: 'sandro',
        },
      ];

      const synced = syncStarterSelectionIntoPlayers(initial, {
        faction: 'necropolis',
        heroId: 'sandro',
        name: 'Custom Necro',
        color: 'purple',
      });

      expect(synced[0].faction).toBe('necropolis');
      expect(synced[0].startingHeroTemplateId).toBe('sandro');
      expect(synced[0].name).toBe('Custom Necro');
      expect(synced[0].color).toBe('purple');

      // Collision resolved: player 1 gets a different color and non-duplicate hero
      expect(synced[1].color).not.toBe('purple');
      expect(synced[1].startingHeroTemplateId).not.toBe('sandro');
    });

    it('falls back to default commander name when starter name is blank', () => {
      const initial: NewGamePlayerConfig[] = [
        {
          name: 'Orrin',
          color: 'blue',
          faction: 'castle',
          type: 'human',
          team: 0,
          startingHeroTemplateId: 'orrin',
        },
      ];
      const synced = syncStarterSelectionIntoPlayers(initial, {
        faction: 'rampart',
        heroId: 'mephala',
        name: '   ',
        color: 'green',
      });
      expect(synced[0].faction).toBe('rampart');
      expect(synced[0].startingHeroTemplateId).toBe('mephala');
      expect(synced[0].name.trim().length).toBeGreaterThan(0);
      expect(synced[0].color).toBe('green');
    });

    it('does not mutate the input array', () => {
      const initial: NewGamePlayerConfig[] = [
        {
          name: 'Orrin',
          color: 'blue',
          faction: 'castle',
          type: 'human',
          team: 0,
          startingHeroTemplateId: 'orrin',
        },
        {
          name: 'Thant',
          color: 'red',
          faction: 'necropolis',
          type: 'ai',
          team: 1,
          startingHeroTemplateId: 'thant',
        },
      ];
      const synced = syncStarterSelectionIntoPlayers(initial, {
        faction: 'inferno',
        heroId: 'rashka',
        name: 'Rashka',
        color: 'red',
      });
      expect(initial[0].faction).toBe('castle');
      expect(initial[1].color).toBe('red');
      expect(synced[0].color).toBe('red');
      expect(synced[1].color).not.toBe('red');
    });
  });

  describe('getAllAttackApproaches', () => {
    it('returns all reachable unique adjacent hexes for a 1-hex attacker', () => {
      const target = { col: 7, row: 5 };
      const valid = new Set([
        hexKey({ col: 6, row: 5 }),
        hexKey({ col: 8, row: 5 }),
        hexKey({ col: 7, row: 4 }),
      ]);
      const approaches = getAllAttackApproaches(target, valid);
      expect(approaches.length).toBe(3);
      const contacts = new Set(approaches.map((a) => hexKey(a.contactHex)));
      expect(contacts.has('6,5')).toBe(true);
      expect(contacts.has('8,5')).toBe(true);
      expect(contacts.has('7,4')).toBe(true);
    });

    it('returns empty array when no adjacent hexes are reachable', () => {
      const target = { col: 10, row: 5 };
      const valid = new Set([hexKey({ col: 1, row: 1 })]);
      expect(getAllAttackApproaches(target, valid)).toEqual([]);
    });

    it('deduplicates contact hexes and computes tail hexes for 2-hex attackers', () => {
      const target = { col: 7, row: 5 };
      const valid = new Set([
        hexKey({ col: 6, row: 5 }),
        hexKey({ col: 7, row: 4 }),
        hexKey({ col: 8, row: 4 }),
      ]);
      const approaches = getAllAttackApproaches(target, valid, {
        facing: 'right',
        currentHead: { col: 3, row: 5 },
        currentTail: { col: 2, row: 5 },
      });
      expect(approaches.length).toBeGreaterThanOrEqual(2);
      const contacts = approaches.map((a) => hexKey(a.contactHex));
      expect(new Set(contacts).size).toBe(contacts.length);
      for (const ap of approaches) {
        expect(ap.tailHex).toBeDefined();
      }
    });
  });

  describe('graphicsQuality presets', () => {
    it('validates known quality strings', () => {
      expect(isValidGraphicsQuality('high')).toBe(true);
      expect(isValidGraphicsQuality('balanced')).toBe(true);
      expect(isValidGraphicsQuality('performance')).toBe(true);
      expect(isValidGraphicsQuality('ultra')).toBe(false);
    });

    it('caps DPR and disables expensive bloom blur on balanced and performance presets', () => {
      const high = getGraphicsQualityProfile('high');
      const balanced = getGraphicsQualityProfile('balanced');
      const perf = getGraphicsQualityProfile('performance');

      expect(high.maxDpr).toBe(2);
      expect(high.bloomBlur).toBe(true);
      expect(high.antialias).toBe(true);

      expect(balanced.maxDpr).toBe(1.5);
      expect(balanced.bloomBlur).toBe(false);
      expect(balanced.bloomAdditiveGlow).toBe(true);
      expect(balanced.ambientMotesScale).toBeLessThan(high.ambientMotesScale);

      expect(perf.maxDpr).toBe(1);
      expect(perf.bloomBlur).toBe(false);
      expect(perf.bloomAdditiveGlow).toBe(false);
      expect(perf.ambientMotesScale).toBe(0);
      expect(perf.waterAnimFps).toBe(0);
      expect(perf.ambientUnitAuras).toBe(false);
    });
  });

  describe('normalizePlannedPathWithOrigin', () => {
    it('returns empty array when plannedPath is empty', () => {
      expect(normalizePlannedPathWithOrigin({ x: 5, y: 5, layer: 0 }, [])).toEqual([]);
    });

    it('prepends hero origin for 1-step paths targeting adjacent monsters or dwellings', () => {
      const origin = { x: 5, y: 5, layer: 0 as const };
      const dest = { x: 6, y: 5, layer: 0 as const };
      expect(normalizePlannedPathWithOrigin(origin, [dest])).toEqual([origin, dest]);
    });

    it('does not duplicate origin when plannedPath already starts at hero coord', () => {
      const origin = { x: 5, y: 5, layer: 0 as const };
      const dest = { x: 6, y: 5, layer: 0 as const };
      expect(normalizePlannedPathWithOrigin(origin, [origin, dest])).toEqual([origin, dest]);
    });

    it('prepends origin when hero is on a different layer than step 0', () => {
      const origin = { x: 5, y: 5, layer: 0 as const };
      const dest = { x: 5, y: 5, layer: 1 as const };
      expect(normalizePlannedPathWithOrigin(origin, [dest])).toEqual([origin, dest]);
    });
  });

  describe('computeTouchTooltipAnchor', () => {
    it('docks tooltip to the right edge when target is on the left half', () => {
      expect(computeTouchTooltipAnchor(200, 960)).toEqual({ x: 948, side: 'right' });
    });

    it('docks tooltip to the left edge when target is on the right half', () => {
      expect(computeTouchTooltipAnchor(700, 960)).toEqual({ x: 12, side: 'left' });
    });

    it('clamps cleanly for narrow viewports', () => {
      expect(computeTouchTooltipAnchor(5, 24)).toEqual({ x: 12, side: 'right' });
    });
  });
});
