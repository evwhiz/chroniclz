// =============================================================================
// Iteration 14 — Faction Forge Prompt Synthesis, Incremental Edits & ID Stability
// =============================================================================

import { afterEach, describe, expect, it } from 'vitest';
import type { CoreSpellId, CustomFactionBundle, CustomFactionId, SpellId } from '../core';
import {
  HEROES,
  registerCustomFaction,
  unregisterCustomFaction,
  SPELLS,
} from '../data';
import {
  castAdventureSpell,
  castCombatSpell,
  computeDamagePreview,
  createNewGame,
  endTurn,
  getDimensionDoorValidTiles,
  getHeroEffectiveStats,
  getHeroMaxMana,
  getHeroMaxMovement,
  getHeroScoutingRadius,
  getUnitEffectiveSpeed,
  makeArmyFromSlots,
  startCombat,
} from '../engine';
import {
  ALL_BULK_ART_GROUP_IDS,
  DEFAULT_AI_TOKEN_CONFIG,
  type AiTokenConfig,
  analyzeFactionBalance,
  applyFactionPatch,
  buildBulkArtGenerationPlan,
  buildFactionCohesionBrief,
  createBlankCustomFaction,
  getArtSheetPreviewSpec,
  getBulkArtGroupSummaries,
  getDefaultArtPrompt,
  normalizeAiPatch,
  pruneDisconnectedSheetArtifacts,
  runFactionAdvisorTurn,
  runFullFactionForge,
  splitMultiSheetPrompt,
  synthesizeFactionFromPrompt,
  validateAndNormalizeFactionBundle,
} from '../factionBuilder';

const SPORTAGEN_PROMPT =
  "The sportagen faction. This faction represents a riff on the modern athletic family - The family that's always on a constant run around to make it to the next sporting event. Soccer basketball, volleyball hockey you name. Monsters include t-ballers Junior hockey players, volleyball spikers basketball dunkers overly aggressive parents and the final tier monster is the Superstar. Two heroes. Johnsavius and JoAnus. Spells include The mom screech that inflicts damage upon all of those non-sporting entities on the map. Another spell is for game time snacks that heals sporting entities. This is a good faction, not evil. Normally dwelling in The woodlands.";

const registeredIds: CustomFactionId[] = [];
const originalFetch = globalThis.fetch;

const GEMINI_TEST_CONFIG: AiTokenConfig = {
  ...DEFAULT_AI_TOKEN_CONFIG,
  provider: 'gemini',
  apiKey: 'test-gemini-key',
  model: 'gemini-2.5-flash-lite',
};

function makeGeminiJsonResponse(payload: unknown, totalTokens = 420): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
      usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 220, totalTokenCount: totalTokens },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function registerTracked(bundle: CustomFactionBundle): CustomFactionBundle {
  registeredIds.push(bundle.id);
  registerCustomFaction(bundle);
  return bundle;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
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

  it('normalizes nested AI patches, string tiers, base/upgraded pairs, spell aliases, and artifact effects', () => {
    const fallback = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);
    const normalized = normalizeAiPatch(
      {
        patch: {
          faction: {
            factionName: 'Sportagen',
            alignment: 'Good',
            terrain: 'Grass',
            monsters: [
              {
                tier: 'Tier 2',
                base: { name: 'Rink Skater', attack: 5, defense: 4, hp: 16, speed: 6 },
                upgraded: { name: 'Power Skater', attack: 7, defense: 5, hp: 20, speed: 7 },
              },
            ],
            spells: [
              { title: 'Whistle Blast', school: 'air', description: 'Deals shock damage to all enemies.' },
              { spellName: 'Halftime Juice', school: 'water', description: 'Heals target friendly stack.' },
            ],
            relics: [
              {
                name: 'Golden Cleats',
                slotType: 'boots',
                rarity: 'minor',
                description: 'Boosts attack power.',
                effects: [{ kind: 'primary_stat', bonus: 3 }],
              },
            ],
          },
        },
      },
      fallback,
    );

    expect(normalized).toBeDefined();
    expect(normalized?.meta?.name).toBe('Sportagen');
    expect(normalized?.meta?.nativeTerrain).toBe('grass');

    // Partial creature merge retains all 14 slots without "<Faction> Tier N" corruption
    expect(normalized?.creatures).toHaveLength(14);
    const t2Base = normalized!.creatures!.find((c) => c.tier === 2 && !c.upgraded)!;
    const t2Upg = normalized!.creatures!.find((c) => c.tier === 2 && c.upgraded)!;
    expect(t2Base.name).toBe('Rink Skater');
    expect(t2Upg.name).toBe('Power Skater');
    expect(normalized!.creatures!.some((c) => /Sportagen Tier \d/i.test(c.name))).toBe(false);

    // Spell aliases & damage/heal inference
    const merged = applyFactionPatch(fallback, normalized!);
    const blast = merged.spells.find((s) => s.name === 'Whistle Blast');
    const juice = merged.spells.find((s) => s.name === 'Halftime Juice');
    expect(blast).toBeDefined();
    expect(blast!.isDamageSpell).toBe(true);
    expect(blast!.targetType).toBe('all_enemies');
    expect(juice).toBeDefined();
    expect(juice!.healAmount).toBe(true);

    // Artifact numeric coercion & default primary_stat
    const cleats = merged.artifacts.find((a) => a.name === 'Golden Cleats');
    expect(cleats).toBeDefined();
    expect(cleats!.effects[0].kind).toBe('primary_stat');
    expect(cleats!.effects[0].stat).toBe('attack');
    expect(cleats!.effects[0].value).toBe(3);
  });

  it('guards against Gemini commentary-only replies by replacing the starter faction via Local Forge', async () => {
    const starter = createBlankCustomFaction('Tidebound Atlantis');
    let callCount = 0;
    globalThis.fetch = (async () => {
      callCount += 1;
      return makeGeminiJsonResponse({
        reply: "I've created a draft for the Sportagen faction.",
      }, 4990);
    }) as unknown as typeof fetch;

    const turn = await runFactionAdvisorTurn(
      GEMINI_TEST_CONFIG,
      starter,
      [],
      SPORTAGEN_PROMPT,
      'concept',
    );

    expect(callCount).toBe(1);
    expect(turn.replaceBundle).toBe(true);
    expect(turn.patch?.meta?.name).toBe('Sportagen');
    expect(turn.patch?.creatures?.length).toBe(14);
    expect(turn.appliedSummary?.length).toBeGreaterThanOrEqual(4);
    expect(turn.reply).toContain('Local Forge');
  });

  it('forges a full AI faction in exactly 2 cohesive Gemini calls without spell or artifact fallbacks', async () => {
    const phase1Creatures = Array.from({ length: 7 }, (_, i) => ({
      tier: `Tier ${i + 1}`,
      base: { name: `Sportagen Base ${i + 1}`, attack: 3 + i * 2, defense: 3 + i * 2, hp: 10 + i * 18, speed: 5 + Math.floor(i / 2) },
      upgraded: { name: `Sportagen Pro ${i + 1}`, attack: 4 + i * 2, defense: 4 + i * 2, hp: 14 + i * 20, speed: 6 + Math.floor(i / 2) },
    }));

    let callCount = 0;
    globalThis.fetch = (async () => {
      callCount += 1;
      if (callCount === 1) {
        return makeGeminiJsonResponse({
          reply: 'Forged Sportagen core identity and roster.',
          patch: {
            meta: {
              name: 'Sportagen',
              subtitle: 'Suburban Athletic Dynasty',
              alignment: 'Good',
              nativeTerrain: 'grass',
              description: 'An energetic sports-family faction rallying across grass fields.',
              accentHex: '#10b981',
              secondaryHex: '#f59e0b',
            },
            creatures: phase1Creatures,
          },
        }, 1800);
      }
      return makeGeminiJsonResponse({
        reply: 'Added heroes, spells, relics, and special buildings.',
        patch: {
          heroes: [
            { name: 'Johnsavius', heroClass: 'knight', specialtyName: 'Team Spirit', specialtyDescription: 'Boosts allied speed.' },
            { name: 'JoAnus', heroClass: 'cleric', specialtyName: 'Sideline Recovery', specialtyDescription: 'Boosts healing spells.' },
          ],
          spells: [
            { title: 'The Mom Screech', school: 'air', level: 3, manaCost: 12, description: 'Inflicts sonic damage on all enemies.' },
            { spellName: 'Game Time Snacks', school: 'water', level: 2, manaCost: 8, description: 'Heals target friendly stack.' },
          ],
          relics: [
            {
              name: 'Coach Stopwatch',
              slotType: 'misc',
              rarity: 'major',
              cost: 5000,
              description: 'Grants +2 Attack.',
              effects: [{ kind: 'primary_stat', bonus: 2 }],
            },
          ],
        },
      }, 1500);
    }) as unknown as typeof fetch;

    const result = await runFullFactionForge(GEMINI_TEST_CONFIG, SPORTAGEN_PROMPT);
    expect(callCount).toBe(2);
    expect(result.bundle.meta.name).toBe('Sportagen');
    expect(result.bundle.creatures).toHaveLength(14);
    expect(result.bundle.spells.some((s) => /Arcane Surge/i.test(s.name))).toBe(false);
    expect(result.bundle.spells.some((s) => s.name === 'The Mom Screech')).toBe(true);
    expect(result.bundle.spells.some((s) => s.name === 'Game Time Snacks')).toBe(true);
    const stopwatch = result.bundle.artifacts.find((a) => a.name === 'Coach Stopwatch');
    expect(stopwatch).toBeDefined();
    expect(stopwatch!.effects[0].value).toBe(2);
    expect(result.totalTokens).toBe(3300);
  });

  it('builds cohesive AI Art Studio prompts and exact affected-asset scope specs', () => {
    const bundle = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);
    const brief = buildFactionCohesionBrief(bundle, 'Painterly gouache sports banners with warm dusk lighting');
    expect(brief).toContain('Sportagen');
    expect(brief).toContain(bundle.meta.accentHex);
    expect(brief).toContain(bundle.meta.secondaryHex);
    expect(brief).toContain(bundle.meta.nativeTerrain);
    expect(brief).toContain('Painterly gouache sports banners with warm dusk lighting');

    const crestPrompt = getDefaultArtPrompt(bundle, { kind: 'crest' });
    expect(crestPrompt.scopeLabel).toBe('Updates 1 Asset · 1 API Call');
    expect(crestPrompt.defaultPrompt.length).toBeGreaterThan(15);

    const c0 = bundle.creatures[0];
    const portraitPrompt = getDefaultArtPrompt(bundle, { kind: 'creaturePortrait', id: c0.id, label: c0.name });
    expect(portraitPrompt.scopeLabel).toBe('Updates 1 Asset · 1 API Call');
    expect(portraitPrompt.defaultPrompt.length).toBeGreaterThan(15);

    const iconsSheet = getArtSheetPreviewSpec(bundle, ['icons']);
    expect(iconsSheet.apiCalls).toBe(1);
    expect(iconsSheet.affectedItems).toHaveLength(4);
    expect(iconsSheet.scopeLabel).toBe('Updates 4 Assets · 1 API Call');

    const allCreaturesSheet = getArtSheetPreviewSpec(bundle, ['creatures_t1_t4', 'creatures_t5_t7']);
    expect(allCreaturesSheet.apiCalls).toBe(2);
    expect(allCreaturesSheet.affectedItems).toHaveLength(14);
    expect(allCreaturesSheet.scopeLabel).toBe('Updates 14 Assets · 2 API Calls');
  });

  it('synthesizes clean in-world faction lore and rich art direction without echoing raw prompts', () => {
    const duplicatedPrompt = `The Sportagen faction. ${SPORTAGEN_PROMPT}`;
    const bundle = synthesizeFactionFromPrompt(duplicatedPrompt);

    expect(bundle.meta.name).toBe('Sportagen');
    expect(bundle.meta.description).not.toMatch(/monsters?\s+include/i);
    expect(bundle.meta.description).not.toMatch(/the\s+sportagen\s+faction.*sportagen\s+faction/i);
    expect(bundle.meta.description).not.toMatch(/monsters\s+inc\.{0,3}$/i);
    expect((bundle.meta.description ?? '').length).toBeLessThanOrEqual(240);
    expect(bundle.meta.description).toMatch(/athletic family|sporting/i);
    expect(bundle.meta.description).toMatch(/\.$/);

    expect(bundle.designNotes).not.toMatch(/^Synthesized locally directly from your prompt/i);
    expect(bundle.designNotes).toContain('Sportagen');
    expect(bundle.designNotes).toMatch(/athletic|jerseys|pennants|trophies/i);
    expect(bundle.designNotes).toContain(bundle.meta.accentHex);

    expect(bundle.heroes[0].biography).toMatch(/athletic|sport|tournament/i);
  });

  it('carries forward faction theme into every single-asset and sheet art prompt with alignment-aware hero mood', () => {
    const bundle = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);
    const themePattern = /athletic|sport/i;

    const singleTargets = [
      { kind: 'crest' as const },
      { kind: 'townMapIcon' as const },
      { kind: 'townPanorama' as const },
      { kind: 'combatArena' as const },
      { kind: 'creatureSprite' as const, id: bundle.creatures[0].id, label: bundle.creatures[0].name },
      { kind: 'heroPortrait' as const, id: bundle.heroes[0].id, label: bundle.heroes[0].name },
      { kind: 'buildingIcon' as const, id: bundle.buildings[0].id, label: bundle.buildings[0].name },
    ];
    for (const target of singleTargets) {
      const preview = getDefaultArtPrompt(bundle, target);
      expect(preview.defaultPrompt).toMatch(themePattern);
    }

    const heroPrompt = getDefaultArtPrompt(bundle, {
      kind: 'heroPortrait',
      id: bundle.heroes[0].id,
      label: bundle.heroes[0].name,
    });
    expect(heroPrompt.defaultPrompt).not.toMatch(/no smiling/i);

    const iconsSheet = getArtSheetPreviewSpec(bundle, ['icons']);
    expect(iconsSheet.defaultPrompt).toMatch(themePattern);

    const heroesSheet = getArtSheetPreviewSpec(bundle, ['heroes']);
    expect(heroesSheet.defaultPrompt).toMatch(themePattern);
    expect(heroesSheet.defaultPrompt).not.toMatch(/no smiling/i);
  });

  it('builds batched Town Buildings AI sheets covering all buildings in 2 calls and splits multi-sheet prompts cleanly', () => {
    const bundle = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);
    const spec = getArtSheetPreviewSpec(bundle, ['buildings_t1_t4', 'buildings_t5_special']);

    expect(spec.apiCalls).toBe(2);
    expect(spec.affectedItems).toHaveLength(bundle.buildings.length);
    expect(spec.scopeLabel).toBe(`Updates ${bundle.buildings.length} Assets · 2 API Calls`);
    expect(spec.title).toBe('All Town Buildings (2 Sheets)');
    expect(spec.defaultPrompt).toContain(bundle.buildings[0].name);
    expect(spec.defaultPrompt).toMatch(/athletic|sport/i);

    const parts = splitMultiSheetPrompt(spec.defaultPrompt, ['buildings_t1_t4', 'buildings_t5_special']);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain(bundle.buildings[0].name);
    expect(parts[1]).toContain(bundle.buildings[bundle.buildings.length - 1].name);
    expect(parts[0]).not.toContain('=== Sheet 1');
    expect(parts[1]).not.toContain('=== Sheet 2');

    // Custom single override without headers falls back safely to both sheets
    const fallbackParts = splitMultiSheetPrompt('Unified green woodland stadium buildings', ['buildings_t1_t4', 'buildings_t5_special']);
    expect(fallbackParts).toEqual([
      'Unified green woodland stadium buildings',
      'Unified green woodland stadium buildings',
    ]);
  });

  it('adds Creature Portraits & Spells/Relics bulk sheets and carries theme once without cell prompt bloat', () => {
    const bundle = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);
    const portraitsSpec = getArtSheetPreviewSpec(bundle, ['creature_portraits_t1_t4', 'creature_portraits_t5_t7']);
    expect(portraitsSpec.apiCalls).toBe(2);
    expect(portraitsSpec.affectedItems).toHaveLength(14);
    expect(portraitsSpec.title).toBe('All 14 Creature Portraits (2 Sheets)');
    expect(portraitsSpec.scopeLabel).toBe('Updates 14 Assets · 2 API Calls');

    // Theme header appears ONCE at the top instead of repeated on all 14 cells
    const themeOccurrences = portraitsSpec.defaultPrompt.match(/modern athletic family/gi) ?? [];
    expect(themeOccurrences).toHaveLength(1);

    const parts = splitMultiSheetPrompt(portraitsSpec.defaultPrompt, ['creature_portraits_t1_t4', 'creature_portraits_t5_t7']);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain('Theme (Sportagen):');
    expect(parts[1]).toContain('Theme (Sportagen):');
    expect(parts[0]).toContain(bundle.creatures[0].name);
    expect(parts[1]).toContain(bundle.creatures[13].name);

    const spellsRelicsSpec = getArtSheetPreviewSpec(bundle, ['spells_relics']);
    expect(spellsRelicsSpec.apiCalls).toBe(1);
    expect(spellsRelicsSpec.affectedItems).toHaveLength(bundle.spells.length + bundle.artifacts.length);
  });

  it('prunes detached edge fragments from sliced sprite cells while preserving the main sprite', () => {
    const w = 60;
    const h = 40;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const paintRect = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const o = (y * w + x) * 4;
          rgba[o] = 120;
          rgba[o + 1] = 180;
          rgba[o + 2] = 90;
          rgba[o + 3] = 255;
        }
      }
    };

    // Main centered sprite (20x24 = 480 px)
    paintRect(24, 8, 44, 32);
    // Detached neighbor-cell staff/sliver on far left (6x14 = 84 px, gap >= 18px)
    paintRect(1, 10, 7, 24);

    pruneDisconnectedSheetArtifacts(rgba, w, h);

    // Every detached edge sliver pixel must be cleared
    for (let y = 10; y < 24; y++) {
      for (let x = 1; x < 7; x++) {
        expect(rgba[(y * w + x) * 4 + 3]).toBe(0);
      }
    }
    // Every main sprite pixel must remain intact
    for (let y = 8; y < 32; y++) {
      for (let x = 24; x < 44; x++) {
        expect(rgba[(y * w + x) * 4 + 3]).toBe(255);
      }
    }
  });

  it('builds ordered Bulk All-Assets approval plans and skips already-customized assets when requested', () => {
    const bundle = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);
    const fullPlan = buildBulkArtGenerationPlan(bundle, ALL_BULK_ART_GROUP_IDS, { skipExisting: false });
    expect(fullPlan.totalCalls).toBe(12);
    expect(fullPlan.steps[0].groupId).toBe('crest');
    expect(fullPlan.steps[1].groupId).toBe('townPanorama');
    expect(fullPlan.totalAssets).toBe(
      4 + bundle.creatures.length * 2 + bundle.heroes.length + bundle.spells.length + bundle.artifacts.length + bundle.buildings.length,
    );

    const summaries = getBulkArtGroupSummaries(bundle);
    expect(summaries).toHaveLength(9);
    expect(summaries.every((s) => s.existingCustomCount === 0)).toBe(true);

    // Populate crest + all hero portraits and confirm skipExisting omits those 2 API calls
    const withCustom = {
      ...bundle,
      assets: {
        ...bundle.assets,
        crest: { format: 'image_data_url' as const, dataUrl: 'data:image/png;base64,AA==', width: 256, height: 256 },
        heroPortraits: Object.fromEntries(
          bundle.heroes.map((h) => [
            h.id,
            { format: 'image_data_url' as const, dataUrl: 'data:image/webp;base64,AA==', width: 256, height: 256 },
          ]),
        ),
      },
    };
    const skippedPlan = buildBulkArtGenerationPlan(withCustom, ALL_BULK_ART_GROUP_IDS, { skipExisting: true });
    expect(skippedPlan.totalCalls).toBe(10);
    expect(skippedPlan.steps.some((s) => s.groupId === 'crest')).toBe(false);
    expect(skippedPlan.steps.some((s) => s.groupId === 'heroPortraits')).toBe(false);
  });

  it('preserves mimicSpellId and full mechanics for all 58 core spells (48 combat + 10 adventure) through validation', () => {
    const coreSpells = Object.values(SPELLS).filter((s) => !s.id.startsWith('custom_spell_'));
    expect(coreSpells).toHaveLength(58);
    expect(coreSpells.filter((s) => s.context === 'combat')).toHaveLength(48);
    expect(coreSpells.filter((s) => s.context === 'adventure')).toHaveLength(10);

    const baseBundle = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);
    const verifiedIds = new Set<string>();

    for (let i = 0; i < coreSpells.length; i += 8) {
      const chunk = coreSpells.slice(i, i + 8);
      const patched = applyFactionPatch(baseBundle, {
        spells: chunk.map((core) => ({
          id: `custom_spell_test_${core.id}` as SpellId,
          name: `Custom ${core.name}`,
          school: core.school,
          tier: core.tier,
          context: core.context,
          targetType: core.targetType,
          description: `Sportagen echo of ${core.name}.`,
          isDamageSpell: core.isDamageSpell,
          healAmount: core.healAmount,
          statusEffect: core.statusEffect,
          isMindSpell: core.isMindSpell,
          affectsUndead: core.affectsUndead,
          onlyUndead: core.onlyUndead,
          resurrectLiving: core.resurrectLiving,
          resurrectUndead: core.resurrectUndead,
          chainBounces: core.chainBounces,
          ringAoe: core.ringAoe,
          vfxColorHex: '#38bdf8',
          factionAffinity: baseBundle.id,
          mimicSpellId: core.id as CoreSpellId,
          scaling: JSON.parse(JSON.stringify(core.scaling)),
        })),
      });

      const res = validateAndNormalizeFactionBundle(patched);
      expect(res.value.spells).toHaveLength(chunk.length);

      for (let j = 0; j < chunk.length; j++) {
        const core = chunk[j];
        const norm = res.value.spells[j];
        expect(norm.mimicSpellId).toBe(core.id as CoreSpellId);
        expect(norm.context).toBe(core.context);
        expect(norm.targetType).toBe(core.targetType);
        expect(Boolean(norm.isDamageSpell)).toBe(Boolean(core.isDamageSpell));
        expect(Boolean(norm.healAmount)).toBe(Boolean(core.healAmount));
        expect(norm.statusEffect).toBe(core.statusEffect);
        expect(Boolean(norm.resurrectLiving)).toBe(Boolean(core.resurrectLiving));
        expect(Boolean(norm.resurrectUndead)).toBe(Boolean(core.resurrectUndead));
        expect(norm.chainBounces).toBe(core.chainBounces);
        expect(Boolean(norm.ringAoe)).toBe(Boolean(core.ringAoe));
        for (const m of ['none', 'basic', 'advanced', 'expert'] as const) {
          expect(norm.scaling[m].manaCost).toBe(core.scaling[m].manaCost);
          expect(norm.scaling[m].baseValue).toBe(core.scaling[m].baseValue);
          expect(norm.scaling[m].powerMultiplier).toBe(core.scaling[m].powerMultiplier);
          expect(norm.scaling[m].massTarget).toBe(Boolean(core.scaling[m].massTarget));
        }
        verifiedIds.add(core.id);
      }
    }

    expect(verifiedIds.size).toBe(58);
  });

  it('executes mimicked custom combat and adventure spells with full core engine parity', () => {
    const baseBundle = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);
    const makeMimic = (coreId: CoreSpellId, customSlug: string) => {
      const core = SPELLS[coreId];
      return {
        id: `custom_spell_sportagen_${customSlug}` as SpellId,
        name: `Sport ${core.name}`,
        school: core.school,
        tier: core.tier,
        context: core.context,
        targetType: core.targetType,
        description: `Custom ${core.name}.`,
        isDamageSpell: core.isDamageSpell,
        healAmount: core.healAmount,
        statusEffect: core.statusEffect,
        isMindSpell: core.isMindSpell,
        affectsUndead: core.affectsUndead,
        onlyUndead: core.onlyUndead,
        resurrectLiving: core.resurrectLiving,
        resurrectUndead: core.resurrectUndead,
        chainBounces: core.chainBounces,
        ringAoe: core.ringAoe,
        vfxColorHex: '#f59e0b',
        factionAffinity: baseBundle.id,
        mimicSpellId: coreId,
        scaling: JSON.parse(JSON.stringify(core.scaling)),
      };
    };

    const combatBundle = registerTracked(
      validateAndNormalizeFactionBundle(
        applyFactionPatch(baseBundle, {
          spells: [
            makeMimic('teleport', 'blink'),
            makeMimic('clone', 'decoy'),
            makeMimic('dispel', 'whistle'),
            makeMimic('fire_wall', 'chalk_line'),
            makeMimic('resurrection', 'halftime_revive'),
            makeMimic('haste', 'sprint'),
            makeMimic('fly', 'jetpack'),
            makeMimic('dimension_door', 'portal_play'),
          ],
        }),
      ).value,
    );
    const idOf = (mimic: CoreSpellId) =>
      combatBundle.spells.find((s) => s.mimicSpellId === mimic)!.id;

    const state = createNewGame({
      mapTemplate: 'starter_balanced',
      mapSize: 'small',
      hasUnderground: false,
      seed: 9012,
      difficulty: 'intermediate',
      resourceScarcity: 'abundant',
      grailVictoryEnabled: true,
      players: [
        { name: 'Coach', color: 'red', faction: combatBundle.id, type: 'human', team: 0 },
        { name: 'Rival', color: 'blue', faction: 'castle', type: 'ai', team: 1 },
      ],
    });
    const hero = state.heroes[state.players[0].heroIds[0]];
    hero.hasSpellbook = true;
    hero.stats = { attack: 4, defense: 4, power: 6, knowledge: 10 };
    hero.maxMana = 200;
    hero.mana = 200;
    hero.spellbook = combatBundle.spells.map((s) => s.id);
    hero.secondarySkills = [
      { skillId: 'water_magic', level: 'expert' },
      { skillId: 'air_magic', level: 'expert' },
      { skillId: 'earth_magic', level: 'expert' },
      { skillId: 'fire_magic', level: 'expert' },
    ];

    // 1. Adventure spells: fly & dimension_door mimics
    const flyRes = castAdventureSpell(state, hero.id, idOf('fly'));
    expect(flyRes.ok).toBe(true);
    expect(hero.temporaryBonuses.flyActiveToday).toBe(true);

    const ddTiles = getDimensionDoorValidTiles(state, hero.id, idOf('dimension_door'));
    expect(ddTiles.length).toBeGreaterThan(0);
    const ddDest = ddTiles[0];
    const ddRes = castAdventureSpell(state, hero.id, idOf('dimension_door'), { targetCoord: ddDest });
    expect(ddRes.ok).toBe(true);
    expect(hero.coord).toEqual(ddDest);

    // 2. Combat spells: teleport, clone, dispel, fire_wall, resurrection mimics
    const combat = startCombat(state, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: hero.id,
      attackerArmy: makeArmyFromSlots([
        { creatureId: 'pikeman', count: 10 },
        { creatureId: 'archer', count: 10 },
      ]),
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'imp', count: 10 }]),
    });
    const pike = combat.units.find((u) => u.creatureId === 'pikeman')!;
    const arch = combat.units.find((u) => u.creatureId === 'archer')!;

    combat.attackerCastThisRound = false;
    const tpRes = castCombatSpell(state, combat, 'attacker', idOf('teleport'), undefined, { col: 5, row: 5 });
    expect(tpRes.ok).toBe(false); // requires target unit
    const tpOk = castCombatSpell(state, combat, 'attacker', idOf('teleport'), pike.id, { col: 5, row: 5 });
    expect(tpOk.ok).toBe(true);
    expect(pike.hex).toEqual({ col: 5, row: 5 });

    combat.attackerCastThisRound = false;
    const cloneRes = castCombatSpell(state, combat, 'attacker', idOf('clone'), pike.id);
    expect(cloneRes.ok).toBe(true);
    expect(combat.units.some((u) => u.isClone && u.creatureId === 'pikeman')).toBe(true);

    combat.attackerCastThisRound = false;
    const hasteRes = castCombatSpell(state, combat, 'attacker', idOf('haste'), arch.id);
    expect(hasteRes.ok).toBe(true);
    expect(arch.statusEffects.some((s) => s.type === 'haste')).toBe(true);

    combat.attackerCastThisRound = false;
    const dispelRes = castCombatSpell(state, combat, 'attacker', idOf('dispel'), arch.id);
    expect(dispelRes.ok).toBe(true);
    expect(arch.statusEffects).toHaveLength(0);

    combat.attackerCastThisRound = false;
    const fwRes = castCombatSpell(state, combat, 'attacker', idOf('fire_wall'), undefined, { col: 8, row: 5 });
    expect(fwRes.ok).toBe(true);
    expect(combat.obstacles.some((o) => o.kind === 'fire_wall')).toBe(true);

    // Lower stack count for resurrection mimic
    arch.count = 3;
    arch.currentHp = 1;
    combat.attackerCastThisRound = false;
    const resOk = castCombatSpell(state, combat, 'attacker', idOf('resurrection'), arch.id);
    expect(resOk.ok).toBe(true);
    expect(arch.count).toBeGreaterThan(3);

    // 3. Town Portal & View Earth mimics via a second registered bundle
    const advBundle = registerTracked(
      validateAndNormalizeFactionBundle({
        ...baseBundle,
        id: 'custom_sportagen_adv' as CustomFactionId,
        spells: [makeMimic('town_portal', 'home_game'), makeMimic('view_earth', 'scout_field')],
      }).value,
    );
    const tpSpell = advBundle.spells.find((s) => s.mimicSpellId === 'town_portal')!;
    const veSpell = advBundle.spells.find((s) => s.mimicSpellId === 'view_earth')!;
    hero.spellbook.push(tpSpell.id, veSpell.id);
    const ownTown = Object.values(state.towns).find((t) => t.ownerId === 'player_0')!;
    const veRes = castAdventureSpell(state, hero.id, veSpell.id);
    expect(veRes.ok).toBe(true);
    const tpTownRes = castAdventureSpell(state, hero.id, tpSpell.id, { targetTownId: ownTown.id });
    expect(tpTownRes.ok).toBe(true);
    expect(hero.coord).toEqual(ownTown.coord);
  });

  it('preserves all 41 core hero abilities through validation and enforces all 6 specialty kinds in engine', () => {
    const coreHeroes = Object.values(HEROES).filter((h) => !h.id.startsWith('custom_'));
    expect(coreHeroes).toHaveLength(41);

    const baseBundle = synthesizeFactionFromPrompt(SPORTAGEN_PROMPT);
    const solmyr = HEROES['solmyr'];
    const christian = HEROES['christian'];
    const clavius = HEROES['clavius'];
    const torosar = HEROES['torosar'];

    const specialtyBundle = registerTracked(
      validateAndNormalizeFactionBundle(
        applyFactionPatch(baseBundle, {
          heroes: [
            { ...baseBundle.heroes[0], id: 'h_solmyr', name: 'Volt Coach', specialty: { ...solmyr.specialty }, startingSpells: ['chain_lightning' as SpellId] },
            { ...baseBundle.heroes[0], id: 'h_christian', name: 'Artillery Coach', specialty: { ...christian.specialty }, startingSkills: [{ skillId: 'artillery', level: 'basic' }], startingWarMachines: { ...christian.startingWarMachines } },
            { ...baseBundle.heroes[0], id: 'h_clavius', name: 'Sponsor', specialty: { ...clavius.specialty } },
            { ...baseBundle.heroes[0], id: 'h_torosar', name: 'Ballista Tech', specialty: { ...torosar.specialty }, startingWarMachines: { ...torosar.startingWarMachines } },
          ],
        }),
      ).value,
    );

    expect(specialtyBundle.heroes[0].specialty.kind).toBe('spell');
    expect(specialtyBundle.heroes[0].specialty.targetId).toBe('chain_lightning');
    expect(specialtyBundle.heroes[1].specialty.kind).toBe('skill');
    expect(specialtyBundle.heroes[1].specialty.targetId).toBe('artillery');
    expect(specialtyBundle.heroes[1].startingWarMachines?.ballista).toBe(true);
    expect(specialtyBundle.heroes[2].specialty.kind).toBe('resource');
    expect(specialtyBundle.heroes[2].specialty.targetId).toBe('gold');
    expect(specialtyBundle.heroes[2].specialty.flatBonus).toBe(350);
    expect(specialtyBundle.heroes[3].specialty.kind).toBe('stats');
    expect(specialtyBundle.heroes[3].startingWarMachines?.ballista).toBe(true);

    // Build two identical games to compare baseline vs enforced specialty bonuses
    const makeMatch = () =>
      createNewGame({
        mapTemplate: 'starter_balanced',
        mapSize: 'small',
        hasUnderground: false,
        seed: 5151,
        difficulty: 'intermediate',
        resourceScarcity: 'abundant',
        grailVictoryEnabled: true,
        players: [
          { name: 'Coach', color: 'red', faction: specialtyBundle.id, type: 'human', team: 0 },
          { name: 'Rival', color: 'blue', faction: 'castle', type: 'ai', team: 1 },
        ],
      });

    const baseState = makeMatch();
    const specState = makeMatch();
    const baseHero = baseState.heroes[baseState.players[0].heroIds[0]];
    const specHero = specState.heroes[specState.players[0].heroIds[0]];
    baseHero.level = 10;
    specHero.level = 10;
    baseHero.stats = { attack: 4, defense: 4, power: 4, knowledge: 6 };
    specHero.stats = { attack: 4, defense: 4, power: 4, knowledge: 6 };
    baseHero.maxMana = 200;
    specHero.maxMana = 200;
    baseHero.mana = 200;
    specHero.mana = 200;
    baseHero.secondarySkills = [
      { skillId: 'intelligence', level: 'expert' },
      { skillId: 'logistics', level: 'expert' },
      { skillId: 'scouting', level: 'expert' },
      { skillId: 'offense', level: 'expert' },
      { skillId: 'archery', level: 'expert' },
    ];
    specHero.secondarySkills = [...baseHero.secondarySkills];
    baseHero.spellbook = ['haste', 'cure', 'lightning_bolt'];
    specHero.spellbook = ['haste', 'cure', 'lightning_bolt'];

    // Baseline hero has unrelated specialty
    baseHero.specialty = { kind: 'stats', targetId: 'defense', flatBonus: 0, label: 'None', description: 'None' };

    // 1. Stats specialty (+3 attack)
    specHero.specialty = { kind: 'stats', targetId: 'attack', flatBonus: 3, perLevelBonus: 0, label: 'Power', description: '+3 Atk' };
    expect(getHeroEffectiveStats(specHero).attack).toBe(getHeroEffectiveStats(baseHero).attack + 3);

    // 2. Skill specialties (intelligence, logistics, scouting, offense, archery)
    specHero.specialty = { kind: 'skill', targetId: 'intelligence', perLevelBonus: 0.05, label: 'Intel', description: 'Intel' };
    expect(getHeroMaxMana(specHero)).toBeGreaterThan(getHeroMaxMana(baseHero));

    specHero.specialty = { kind: 'skill', targetId: 'logistics', perLevelBonus: 0.05, label: 'Logi', description: 'Logi' };
    expect(getHeroMaxMovement(specState, specHero)).toBeGreaterThan(getHeroMaxMovement(baseState, baseHero));

    specHero.specialty = { kind: 'skill', targetId: 'scouting', perLevelBonus: 0.05, label: 'Scout', description: 'Scout' };
    expect(getHeroScoutingRadius(specHero)).toBeGreaterThan(getHeroScoutingRadius(baseHero));

    // 3. Creature & Speed specialties in combat
    const customCre = specialtyBundle.creatures[0];
    const customUpg = specialtyBundle.creatures[1];
    const startCombatPair = () => {
      const cBase = startCombat(baseState, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: baseHero.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: customCre.id, count: 10 },
          { creatureId: customUpg.id, count: 10 },
          { creatureId: 'archer', count: 10 },
        ]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 50 }]),
      });
      const cSpec = startCombat(specState, {
        terrain: 'grass',
        attackerPlayerId: 'player_0',
        attackerHeroId: specHero.id,
        attackerArmy: makeArmyFromSlots([
          { creatureId: customCre.id, count: 10 },
          { creatureId: customUpg.id, count: 10 },
          { creatureId: 'archer', count: 10 },
        ]),
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 50 }]),
      });
      return { cBase, cSpec };
    };

    specHero.specialty = { kind: 'creature', targetId: customCre.id, flatBonus: 1, perLevelBonus: 0.05, label: customCre.name, description: 'Cre' };
    const { cBase, cSpec } = startCombatPair();
    const baseCreUnit = cBase.units.find((u) => u.creatureId === customCre.id)!;
    const specCreUnit = cSpec.units.find((u) => u.creatureId === customCre.id)!;
    const specUpgUnit = cSpec.units.find((u) => u.creatureId === customUpg.id)!;
    expect(getUnitEffectiveSpeed(specState, cSpec, specCreUnit)).toBe(getUnitEffectiveSpeed(baseState, cBase, baseCreUnit) + 1);
    expect(getUnitEffectiveSpeed(specState, cSpec, specUpgUnit)).toBeGreaterThan(
      getUnitEffectiveSpeed(baseState, cBase, cBase.units.find((u) => u.creatureId === customUpg.id)!),
    );

    // 4. Speed specialty (+2 all units)
    specHero.specialty = { kind: 'speed', flatBonus: 2, label: 'Haste Aura', description: '+2 Speed' };
    expect(getUnitEffectiveSpeed(specState, cSpec, specCreUnit)).toBe(getUnitEffectiveSpeed(baseState, cBase, baseCreUnit) + 2);

    // Offense & Archery skill specialty damage boosts
    const baseArch = cBase.units.find((u) => u.creatureId === 'archer')!;
    const specArch = cSpec.units.find((u) => u.creatureId === 'archer')!;
    const baseDef = cBase.units.find((u) => u.creatureId === 'pikeman')!;
    const specDef = cSpec.units.find((u) => u.creatureId === 'pikeman')!;
    specHero.specialty = { kind: 'skill', targetId: 'archery', perLevelBonus: 0.05, label: 'Archery', description: 'Archery' };
    expect(computeDamagePreview(specState, cSpec, specArch.id, specDef.id, { isRanged: true }).maxDamage).toBeGreaterThan(
      computeDamagePreview(baseState, cBase, baseArch.id, baseDef.id, { isRanged: true }).maxDamage,
    );
    specHero.specialty = { kind: 'skill', targetId: 'offense', perLevelBonus: 0.05, label: 'Offense', description: 'Offense' };
    expect(computeDamagePreview(specState, cSpec, specCreUnit.id, specDef.id, { isRanged: false }).maxDamage).toBeGreaterThan(
      computeDamagePreview(baseState, cBase, baseCreUnit.id, baseDef.id, { isRanged: false }).maxDamage,
    );

    // 5. Spell specialty (damage, heal, buff potency + duration)
    specHero.specialty = { kind: 'spell', targetId: 'lightning_bolt', perLevelBonus: 0.05, label: 'Bolt', description: 'Bolt' };
    const baseHpBefore = baseDef.count * baseDef.maxHp;
    const specHpBefore = specDef.count * specDef.maxHp;
    castCombatSpell(baseState, cBase, 'attacker', 'lightning_bolt', baseDef.id);
    castCombatSpell(specState, cSpec, 'attacker', 'lightning_bolt', specDef.id);
    const baseDmgDealt = baseHpBefore - ((baseDef.count - 1) * baseDef.maxHp + baseDef.currentHp);
    const specDmgDealt = specHpBefore - ((specDef.count - 1) * specDef.maxHp + specDef.currentHp);
    expect(specDmgDealt).toBeGreaterThan(baseDmgDealt);

    baseCreUnit.currentHp = 1;
    specCreUnit.currentHp = 1;
    cBase.attackerCastThisRound = false;
    cSpec.attackerCastThisRound = false;
    specHero.specialty = { kind: 'spell', targetId: 'cure', perLevelBonus: 0.05, label: 'Cure', description: 'Cure' };
    castCombatSpell(baseState, cBase, 'attacker', 'cure', baseCreUnit.id);
    castCombatSpell(specState, cSpec, 'attacker', 'cure', specCreUnit.id);
    expect(specCreUnit.currentHp).toBeGreaterThanOrEqual(baseCreUnit.currentHp);

    cBase.attackerCastThisRound = false;
    cSpec.attackerCastThisRound = false;
    specHero.specialty = { kind: 'spell', targetId: 'haste', perLevelBonus: 0.05, label: 'Haste', description: 'Haste' };
    castCombatSpell(baseState, cBase, 'attacker', 'haste', baseCreUnit.id);
    castCombatSpell(specState, cSpec, 'attacker', 'haste', specCreUnit.id);
    const baseHaste = baseCreUnit.statusEffects.find((s) => s.type === 'haste')!;
    const specHaste = specCreUnit.statusEffects.find((s) => s.type === 'haste')!;
    expect(specHaste.specialtyBonus).toBeGreaterThan(0);
    expect(specHaste.remainingRounds).toBeGreaterThan(baseHaste.remainingRounds);
    expect(getUnitEffectiveSpeed(specState, cSpec, specCreUnit)).toBeGreaterThan(
      getUnitEffectiveSpeed(baseState, cBase, baseCreUnit),
    );

    // 6. Resource specialty (+350 gold/day on endTurn)
    const gBaseState = makeMatch();
    const gSpecState = makeMatch();
    const gBaseHero = gBaseState.heroes[gBaseState.players[0].heroIds[0]];
    const gSpecHero = gSpecState.heroes[gSpecState.players[0].heroIds[0]];
    gBaseHero.specialty = { kind: 'speed', flatBonus: 2, label: 'None', description: 'None' };
    gSpecHero.specialty = { kind: 'resource', targetId: 'gold', flatBonus: 350, label: 'Gold', description: '+350g' };
    const startGoldBase = gBaseState.players[0].resources.gold;
    const startGoldSpec = gSpecState.players[0].resources.gold;
    endTurn(gBaseState);
    endTurn(gBaseState);
    endTurn(gSpecState);
    endTurn(gSpecState);
    expect(gSpecState.players[0].resources.gold - startGoldSpec).toBe(
      gBaseState.players[0].resources.gold - startGoldBase + 350,
    );
  });
});

describe('faction name extraction', () => {
  it('uses "faction name is X" and ignores spell "called" names', async () => {
    const { parseFactionPrompt } = await import('../factionBuilder/offlineSynthesizer');
    const p = parseFactionPrompt(
      'Forge full faction: they faction name is Putrid.From a long line of thugs. Another spell is called Cheeto fingers which slows enemies and hastens putrid monsters.',
    );
    expect(p.name).toBe('Putrid');
    expect(p.hasExplicitName).toBe(true);
  });
});
