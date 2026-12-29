// =============================================================================
// Iteration 14 — Faction Forge Prompt Synthesis, Incremental Edits & ID Stability
// =============================================================================

import { afterEach, describe, expect, it } from 'vitest';
import type { CustomFactionId } from '../core';
import {
  registerCustomFaction,
  unregisterCustomFaction,
  SPELLS,
} from '../data';
import { createNewGame } from '../engine';
import {
  DEFAULT_AI_TOKEN_CONFIG,
  analyzeFactionBalance,
  applyFactionPatch,
  createBlankCustomFaction,
  runFactionAdvisorTurn,
  runFullFactionForge,
  synthesizeFactionFromPrompt,
  validateAndNormalizeFactionBundle,
} from '../factionBuilder';

const SPORTAGEN_PROMPT =
  "The sportagen faction. This faction represents a riff on the modern athletic family - The family that's always on a constant run around to make it to the next sporting event. Soccer basketball, volleyball hockey you name. Monsters include t-ballers Junior hockey players, volleyball spikers basketball dunkers overly aggressive parents and the final tier monster is the Superstar. Two heroes. Johnsavius and JoAnus. Spells include The mom screech that inflicts damage upon all of those non-sporting entities on the map. Another spell is for game time snacks that heals sporting entities. This is a good faction, not evil. Normally dwelling in The woodlands.";

const registeredIds: CustomFactionId[] = [];

function registerTracked<T extends { id: CustomFactionId }>(bundle: T): T {
  registeredIds.push(bundle.id);
  registerCustomFaction(bundle as Parameters<typeof registerCustomFaction>[0]);
  return bundle;
}

afterEach(() => {
  while (registeredIds.length > 0) {
    const id = registeredIds.pop()!;
    unregisterCustomFaction(id);
  }
});

describe('Iteration 14 — Faction Forge Usability & Prompt Synthesis', () => {
  it('synthesizes the exact Sportagen user prompt into a playable custom faction', async () => {
    const forged = await runFullFactionForge(DEFAULT_AI_TOKEN_CONFIG, SPORTAGEN_PROMPT);
    const bundle = registerTracked(forged.bundle);

    expect(forged.appliedSummary.length).toBeGreaterThanOrEqual(4);
    expect(forged.summary).toContain('Sportagen');

    // Faction identity & alignment negation ("good faction, not evil")
    expect(bundle.id).toBe('custom_sportagen');
    expect(bundle.meta.name).toBe('Sportagen');
    expect(bundle.meta.alignment).toBe('Good');
    expect(bundle.meta.nativeTerrain).toBe('grass');
    expect(bundle.visualTemplate).toBe('rampart');

    // Monsters & Tier 7 pinning
    const baseCreatures = bundle.creatures.filter((c) => !c.upgraded);
    expect(baseCreatures).toHaveLength(7);
    const baseNames = baseCreatures.map((c) => c.name);
    expect(baseNames).toContain('T-Baller');
    expect(baseNames).toContain('Junior Hockey Player');
    expect(baseNames).toContain('Volleyball Spiker');
    expect(baseNames).toContain('Basketball Dunker');
    expect(baseNames).toContain('Overly Aggressive Parent');
    expect(baseCreatures[6].tier).toBe(7);
    expect(baseCreatures[6].name).toBe('Superstar');

    // Exact heroes preserving author casing
    expect(bundle.heroes.map((h) => h.name)).toEqual(['Johnsavius', 'JoAnus']);

    // Custom spells with inferred mechanics
    const screech = bundle.spells.find((s) => s.name === 'The Mom Screech');
    const snacks = bundle.spells.find((s) => s.name === 'Game Time Snacks');
    expect(screech).toBeDefined();
    expect(screech!.isDamageSpell).toBe(true);
    expect(screech!.targetType).toBe('all_enemies');
    expect(snacks).toBeDefined();
    expect(snacks!.healAmount).toBe(true);

    // Balance report is valid
    const report = analyzeFactionBalance(bundle);
    expect(report.tierComparisons).toHaveLength(7);
    expect(report.averagePowerRatio).toBeGreaterThan(0.5);
    expect(report.averagePowerRatio).toBeLessThan(1.8);

    // Boots a real playable match with Sportagen town, hero, creatures, and spells
    const state = createNewGame({
      mapTemplate: 'starter_balanced',
      mapSize: 'small',
      hasUnderground: false,
      seed: 14141,
      difficulty: 'intermediate',
      resourceScarcity: 'abundant',
      grailVictoryEnabled: true,
      customFactions: [bundle],
      players: [
        {
          name: 'Coach',
          color: 'green',
          faction: bundle.id,
          type: 'human',
          team: 0,
          startingHeroTemplateId: bundle.heroes[0].id,
        },
        {
          name: 'Rival',
          color: 'red',
          faction: 'castle',
          type: 'ai',
          team: 1,
        },
      ],
    });

    const p0 = state.players[0];
    const hero = Object.values(state.heroes).find((h) => h.ownerId === p0.id)!;
    const town = Object.values(state.towns).find((t) => t.ownerId === p0.id)!;
    expect(town.faction).toBe('custom_sportagen');
    expect(hero.name).toBe('Johnsavius');
    expect(hero.army.some((slot) => slot && slot.creatureId === baseCreatures[0].id)).toBe(true);
    expect(SPELLS[screech!.id]).toBeDefined();
    expect(SPELLS[snacks!.id]).toBeDefined();
  });

  it('handles diverse prompts without falling back to unrelated starter packs', () => {
    const volcanic = synthesizeFactionFromPrompt(
      'The Emberclaw faction. Evil volcanic monsters dwelling in lava. Monsters include ash imps, magma hounds, and the final tier monster is the Volcanic Dragon. Heroes: Ignis and Vexara.',
    );
    expect(volcanic.meta.name).toBe('Emberclaw');
    expect(volcanic.meta.alignment).toBe('Evil');
    expect(volcanic.meta.nativeTerrain).toBe('lava');
    expect(volcanic.creatures.find((c) => c.tier === 7 && !c.upgraded)?.name).toBe('Volcanic Dragon');
    expect(volcanic.heroes.map((h) => h.name)).toEqual(['Ignis', 'Vexara']);

    const frost = synthesizeFactionFromPrompt(
      'Frostfang clan in snow tundra. Good faction. Monsters include ice scouts, shield maidens, frost wolves.',
    );
    expect(frost.meta.alignment).toBe('Good');
    expect(frost.meta.nativeTerrain).toBe('snow');
    expect(frost.creatures.some((c) => c.name === 'Ice Scout')).toBe(true);

    // Even though "pirate" matches Atlantis pack regex, explicit custom name builds its own faction
    const frog = synthesizeFactionFromPrompt('Pirate Frog Kingdom');
    expect(frog.meta.name).toBe('Pirate Frog Kingdom');
    expect(frog.id).not.toBe('custom_tidebound_atlantis');
  });

  it('applies targeted incremental offline edits and returns appliedSummary', async () => {
    const base = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);

    const t7Edit = await runFactionAdvisorTurn(
      DEFAULT_AI_TOKEN_CONFIG,
      base,
      [],
      'Make Tier 7 a flying dragon with dragon breath',
      'creatures',
    );
    expect(t7Edit.replaceBundle).toBeUndefined();
    expect(t7Edit.appliedSummary?.length).toBeGreaterThan(0);
    const afterT7 = applyFactionPatch(base, t7Edit.patch!);
    expect(afterT7.meta.name).toBe('Sportagen');
    const t7Base = afterT7.creatures.find((c) => c.tier === 7 && !c.upgraded)!;
    expect(t7Base.abilities).toContain('flying');
    expect(t7Base.abilities).toContain('dragon_breath');

    const colorEdit = await runFactionAdvisorTurn(
      DEFAULT_AI_TOKEN_CONFIG,
      afterT7,
      [],
      'Shift colors to emerald and antique gold',
      'concept',
    );
    const afterColor = applyFactionPatch(afterT7, colorEdit.patch!);
    expect(afterColor.meta.accentHex).toBe('#10b981');
    expect(afterColor.meta.name).toBe('Sportagen');

    const armyEdit = await runFactionAdvisorTurn(
      DEFAULT_AI_TOKEN_CONFIG,
      afterColor,
      [],
      'Give heroes stronger starting armies',
      'heroes',
    );
    const afterArmy = applyFactionPatch(afterColor, armyEdit.patch!);
    expect(afterArmy.heroes[0].startingArmy[0].count).toBeGreaterThan(
      afterColor.heroes[0].startingArmy[0].count,
    );

    const addHeroEdit = await runFactionAdvisorTurn(
      DEFAULT_AI_TOKEN_CONFIG,
      afterArmy,
      [],
      'Add hero Coach Mike',
      'heroes',
    );
    const afterHero = applyFactionPatch(afterArmy, addHeroEdit.patch!);
    expect(afterHero.heroes.some((h) => h.name === 'Coach Mike')).toBe(true);

    const addSpellEdit = await runFactionAdvisorTurn(
      DEFAULT_AI_TOKEN_CONFIG,
      afterHero,
      [],
      'Add spell Timeout Freeze that slows all enemies',
      'spells',
    );
    const afterSpell = applyFactionPatch(afterHero, addSpellEdit.patch!);
    const timeoutSpell = afterSpell.spells.find((s) => s.name === 'Timeout Freeze');
    expect(timeoutSpell).toBeDefined();
    expect(timeoutSpell!.statusEffect).toBe('slow');
    expect(timeoutSpell!.targetType).toBe('all_enemies');

    const addRelicEdit = await runFactionAdvisorTurn(
      DEFAULT_AI_TOKEN_CONFIG,
      afterSpell,
      [],
      'Add relic Lucky Whistle',
      'spells',
    );
    const afterRelic = applyFactionPatch(afterSpell, addRelicEdit.patch!);
    expect(afterRelic.artifacts.some((a) => a.name === 'Lucky Whistle')).toBe(true);

    // A full new faction prompt sets replaceBundle so it doesn't overwrite the old ID
    const newFactionTurn = await runFactionAdvisorTurn(
      DEFAULT_AI_TOKEN_CONFIG,
      afterRelic,
      [],
      'The Shadowpine faction. Evil faction in swamp with bog knights and spore archers.',
      'concept',
    );
    expect(newFactionTurn.replaceBundle).toBe(true);
    expect(newFactionTurn.patch?.meta?.name).toBe('Shadowpine');
  });

  it('keeps all entity IDs strictly idempotent across repeated validation and patching', () => {
    const initial = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);
    const once = validateAndNormalizeFactionBundle(initial).value;
    const twice = validateAndNormalizeFactionBundle(once).value;
    const patched = applyFactionPatch(twice, { meta: { subtitle: 'Updated Subtitle' } });

    expect(twice.creatures.map((c) => c.id)).toEqual(once.creatures.map((c) => c.id));
    expect(twice.heroes.map((h) => h.id)).toEqual(once.heroes.map((h) => h.id));
    expect(twice.spells.map((s) => s.id)).toEqual(once.spells.map((s) => s.id));
    expect(twice.artifacts.map((a) => a.id)).toEqual(once.artifacts.map((a) => a.id));
    expect(twice.buildings.map((b) => b.id)).toEqual(once.buildings.map((b) => b.id));

    expect(patched.creatures.map((c) => c.id)).toEqual(once.creatures.map((c) => c.id));
    expect(patched.heroes.map((h) => h.id)).toEqual(once.heroes.map((h) => h.id));
    expect(patched.spells.map((s) => s.id)).toEqual(once.spells.map((s) => s.id));
  });

  it('creates a clean, valid, balanced blank custom faction ready for manual editing', () => {
    const blank = createBlankCustomFaction('My Starlight Guild');
    expect(blank.id).toBe('custom_my_starlight_guild');
    expect(blank.meta.name).toBe('My Starlight Guild');
    expect(blank.creatures).toHaveLength(14);
    expect(blank.heroes.length).toBeGreaterThanOrEqual(2);
    expect(blank.spells.length).toBeGreaterThanOrEqual(2);
    expect(blank.artifacts.length).toBeGreaterThanOrEqual(2);
    expect(blank.buildings.some((b) => b.category === 'special')).toBe(true);

    const report = analyzeFactionBalance(blank);
    expect(report.tierComparisons).toHaveLength(7);
    expect(report.averagePowerRatio).toBeGreaterThan(0.5);
    expect(report.averagePowerRatio).toBeLessThan(1.8);
  });
});
