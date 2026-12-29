import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CORE_FACTIONS,
  FACTIONS,
  getFactionMeta,
  isCustomFaction,
  type CustomFactionBundle,
  type NewGameConfig,
  type SpellDefinition,
  type SpellId,
} from '../core';
import {
  ARTIFACTS,
  BUILDINGS,
  CREATURES,
  HEROES,
  HERO_LIST,
  SPELLS,
  getFactionBuildings,
  getFactionCreatures,
  getFactionHeroes,
  getRegisteredCustomFactions,
  registerCustomFaction,
  unregisterCustomFaction,
} from '../data';
import {
  advanceDay,
  buildStructure,
  castCombatSpell,
  clearMemoryPersistenceForTests,
  createNewGame,
  deleteCustomFactionBundle,
  exportCustomFactionJson,
  exportSaveJson,
  generateMageGuildLevelSpells,
  getGrailHeroStatBonuses,
  getUnitEffectiveSpeed,
  hireHeroAtTavern,
  importCustomFactionJson,
  importSaveJson,
  listCustomFactionBundles,
  loadCustomFactionBundle,
  recruitCreature,
  saveCustomFactionBundle,
  startCombat,
} from '../engine';
import { findPath, getTownSightRadius } from '../map';
import {
  DEFAULT_AI_TOKEN_CONFIG,
  GEMINI_IMAGE_MODEL_PRESETS,
  GEMINI_TEXT_MODEL_PRESETS,
  analyzeFactionBalance,
  buildGeminiJsonPayload,
  classifyChromaPixel,
  computeSheetGridRects,
  getStarterFactionBlueprints,
  runFactionAiJson,
  sanitizeSvgMarkup,
  synthesizeFactionFromPrompt,
  validateAndNormalizeFactionBundle,
} from '../factionBuilder';
import { OnlineSessionController } from '../net';

const cleanupIds = new Set<string>();

function cleanupRegisteredCustomFactions(): void {
  for (const id of [...cleanupIds]) {
    unregisterCustomFaction(id as CustomFactionBundle['id']);
    cleanupIds.delete(id);
  }
  for (const b of getRegisteredCustomFactions()) {
    unregisterCustomFaction(b.id);
  }
}

function registerTracked(bundle: CustomFactionBundle): CustomFactionBundle {
  registerCustomFaction(bundle);
  cleanupIds.add(bundle.id);
  return bundle;
}

describe('Iteration 11 — Custom Faction Builder, Showcase & Bundles', () => {
  beforeEach(() => {
    clearMemoryPersistenceForTests();
    cleanupRegisteredCustomFactions();
  });

  afterEach(() => {
    cleanupRegisteredCustomFactions();
  });

  it('validates, prefixes IDs, clamps extreme stats, and repairs malformed bundles', () => {
    const base = synthesizeFactionFromPrompt('Astral clockwork citadel floating above sand');
    const tampered = {
      ...base,
      id: 'bad id!!',
      meta: { ...base.meta, name: 'Solar Vanguard!' },
      creatures: base.creatures.map((c, idx) =>
        idx === 0
          ? { ...c, hp: 999999, speed: 999, attack: -20, cost: { gold: 9999999 } }
          : c,
      ),
    };

    const res = validateAndNormalizeFactionBundle(tampered);
    expect(res.repaired).toBe(true);
    expect(res.value.id.startsWith('custom_')).toBe(true);
    expect(isCustomFaction(res.value.id)).toBe(true);
    expect(res.value.creatures).toHaveLength(14);

    const t1 = res.value.creatures[0];
    expect(t1.hp).toBeLessThanOrEqual(600);
    expect(t1.speed).toBeLessThanOrEqual(18);
    expect(t1.attack).toBeGreaterThanOrEqual(1);
    expect(t1.cost.gold).toBeLessThanOrEqual(50000);
  });

  it('sanitizes SVG artwork strictly against XSS payloads while preserving layered art', () => {
    const dirty = `
      \`\`\`svg
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" onload="alert(1)">
        <script>alert('xss')</script>
        <foreignObject width="64" height="64"><body>bad</body></foreignObject>
        <iframe src="https://evil.example"></iframe>
        <rect x="0" y="0" width="64" height="64" fill="#102030" onclick="steal()" />
        <a href="javascript:alert(2)"><circle cx="32" cy="32" r="14" fill="#f7dc84" /></a>
        <image href="https://tracker.example/pixel.png" width="1" height="1" />
      </svg>
      \`\`\`
    `;
    const safe = sanitizeSvgMarkup(dirty, 64, 64);
    expect(safe).not.toBeNull();
    expect(safe!.toLowerCase()).not.toContain('<script');
    expect(safe!.toLowerCase()).not.toContain('onload');
    expect(safe!.toLowerCase()).not.toContain('onclick');
    expect(safe!.toLowerCase()).not.toContain('javascript:');
    expect(safe!.toLowerCase()).not.toContain('<foreignobject');
    expect(safe!.toLowerCase()).not.toContain('<iframe');
    expect(safe!.toLowerCase()).not.toContain('tracker.example');
    expect(safe!).toContain('<rect');
    expect(safe!).toContain('<circle');
  });

  it('synthesizes complete offline factions and all 3 starter blueprints with valid assets and balance reports', () => {
    const synth = synthesizeFactionFromPrompt('Bioluminescent deep-sea atlantis empire', 42);
    const blueprints = getStarterFactionBlueprints();
    expect(blueprints).toHaveLength(3);

    for (const bundle of [synth, ...blueprints]) {
      expect(bundle.id.startsWith('custom_')).toBe(true);
      expect(bundle.creatures).toHaveLength(14);
      expect(bundle.heroes.length).toBeGreaterThanOrEqual(4);
      expect(bundle.spells.length).toBeGreaterThanOrEqual(1);
      expect(bundle.buildings.some((b) => b.category === 'special')).toBe(true);
      expect(bundle.assets.crest).toBeUndefined();
      expect(bundle.assets.townPanorama).toBeUndefined();
      expect(bundle.assets.townMapIcon).toBeUndefined();
      expect(bundle.assets.combatArena).toBeUndefined();
      expect(Object.keys(bundle.assets.creatureSprites)).toHaveLength(0);
      expect(Object.keys(bundle.assets.creaturePortraits)).toHaveLength(0);
      expect(Object.keys(bundle.assets.heroPortraits)).toHaveLength(0);

      const report = analyzeFactionBalance(bundle);
      expect(report.tierComparisons).toHaveLength(7);
      expect(report.averagePowerRatio).toBeGreaterThan(0.5);
      expect(report.averagePowerRatio).toBeLessThan(1.8);
    }
  });

  it('registers, isolates from core-only games, and unregisters cleanly', () => {
    const coreCount = FACTIONS.length;
    const coreHeroCount = HERO_LIST.length;
    const bundle = registerTracked(synthesizeFactionFromPrompt('Fungal spore guardians of the swamp'));
    const specialBuilding = bundle.buildings.find((b) => b.category === 'special')!;

    expect(FACTIONS).toContain(bundle.id);
    expect(getFactionMeta(bundle.id).name).toBe(bundle.meta.name);
    expect(getFactionCreatures(bundle.id)).toHaveLength(14);
    expect(getFactionHeroes(bundle.id)).toHaveLength(bundle.heroes.length);
    expect(CREATURES[bundle.creatures[0].id]).toBeDefined();
    expect(HEROES[bundle.heroes[0].id]).toBeDefined();
    expect(SPELLS[bundle.spells[0].id]).toBeDefined();
    if (bundle.artifacts[0]) {
      expect(ARTIFACTS[bundle.artifacts[0].id]).toBeDefined();
    }
    expect(BUILDINGS[specialBuilding.id]).toBeDefined();

    // Core-only match must NOT embed or leak inactive custom heroes
    const coreOnlyConfig: NewGameConfig = {
      mapTemplate: 'starter_balanced',
      mapSize: 'small',
      hasUnderground: true,
      seed: 12345,
      difficulty: 'intermediate',
      resourceScarcity: 'ample',
      grailVictoryEnabled: true,
      players: [
        { name: 'Knight', color: 'blue', faction: 'castle', type: 'human', team: 0 },
        { name: 'Necro', color: 'red', faction: 'necropolis', type: 'ai', team: 1 },
      ],
    };
    const coreGame = createNewGame(coreOnlyConfig);
    expect(coreGame.customFactions ?? []).toHaveLength(0);
    const customHeroIds = new Set(bundle.heroes.map((h) => h.id));
    for (const hid of coreGame.heroPoolTemplateIds) {
      expect(customHeroIds.has(hid)).toBe(false);
    }

    unregisterCustomFaction(bundle.id);
    cleanupIds.delete(bundle.id);
    expect(FACTIONS).toHaveLength(coreCount);
    expect(HERO_LIST).toHaveLength(coreHeroCount);
    expect(FACTIONS.includes(bundle.id)).toBe(false);
    expect(CREATURES[bundle.creatures[0].id]).toBeUndefined();
    expect(HEROES[bundle.heroes[0].id]).toBeUndefined();
    expect(SPELLS[bundle.spells[0].id]).toBeUndefined();
  });

  it('runs a full playable match with custom town, buildings, Grail, Mage Guild, pathfinding, and combat spells', () => {
    const base = synthesizeFactionFromPrompt('Clockwork brass automatons in snow mountains', 7);
    const arcSpell: SpellDefinition = {
      id: `custom_test_arc_${base.id.slice(7)}` as SpellId,
      name: 'Aether Arc',
      school: 'air',
      tier: 1,
      context: 'combat',
      targetType: 'single_enemy',
      description: 'Chain lightning burst dealing Air damage to an enemy stack and bouncing.',
      isDamageSpell: true,
      chainBounces: 2,
      factionAffinity: base.id,
      vfxColorHex: '#38bdf8',
      scaling: {
        none: { manaCost: 5, baseValue: 20, powerMultiplier: 10, description: 'Deals 20 + 10×Power damage and chains.' },
        basic: { manaCost: 5, baseValue: 25, powerMultiplier: 10, description: 'Deals 25 + 10×Power damage and chains.' },
        advanced: { manaCost: 4, baseValue: 30, powerMultiplier: 12, description: 'Deals 30 + 12×Power damage and chains.' },
        expert: { manaCost: 4, baseValue: 40, powerMultiplier: 15, description: 'Deals 40 + 15×Power damage and chains.' },
      },
    };
    const mendSpell: SpellDefinition = {
      id: `custom_test_mend_${base.id.slice(7)}` as SpellId,
      name: 'Brass Mend',
      school: 'water',
      tier: 1,
      context: 'combat',
      targetType: 'single_ally',
      description: 'Restores HP to a living allied stack.',
      healAmount: true,
      factionAffinity: base.id,
      vfxColorHex: '#34d399',
      scaling: {
        none: { manaCost: 4, baseValue: 30, powerMultiplier: 5, description: 'Restores 30 + 5×Power HP.' },
        basic: { manaCost: 4, baseValue: 35, powerMultiplier: 6, description: 'Restores 35 + 6×Power HP.' },
        advanced: { manaCost: 3, baseValue: 40, powerMultiplier: 7, description: 'Restores 40 + 7×Power HP.' },
        expert: { manaCost: 3, baseValue: 50, powerMultiplier: 8, description: 'Restores 50 + 8×Power HP.' },
      },
    };

    const nonSpecialBuildings = base.buildings.filter((b) => b.category !== 'special');
    const speedBundle: CustomFactionBundle = {
      ...base,
      meta: {
        ...base.meta,
        nativeTerrain: 'snow',
        grailBonusKind: 'speed',
      },
      spells: [arcSpell, mendSpell],
      buildings: [
        ...nonSpecialBuildings,
        {
          id: `custom_bldg_scouting_${base.id.slice(7)}` as CustomFactionBundle['buildings'][number]['id'],
          name: 'Sky Watchtower',
          faction: base.id,
          category: 'special',
          description: 'Expands town sight radius.',
          cost: { gold: 100 },
          prerequisites: ['fort'],
          specialEffect: { kind: 'scouting_radius_bonus', amount: 4 },
        },
        {
          id: `custom_bldg_guild_${base.id.slice(7)}` as CustomFactionBundle['buildings'][number]['id'],
          name: 'Arcane Annex',
          faction: base.id,
          category: 'special',
          description: 'Adds extra Mage Guild spells.',
          cost: { gold: 100 },
          prerequisites: ['mage_guild_1'],
          specialEffect: { kind: 'mage_guild_extra_spell' },
        },
        {
          id: `custom_bldg_interest_${base.id.slice(7)}` as CustomFactionBundle['buildings'][number]['id'],
          name: 'Chrono Vault',
          faction: base.id,
          category: 'special',
          description: 'Earns daily gold interest.',
          cost: { gold: 100 },
          prerequisites: ['fort'],
          specialEffect: { kind: 'daily_gold_interest_pct', pct: 5 },
        },
      ],
    };
    const bundle = registerTracked(validateAndNormalizeFactionBundle(speedBundle).value);

    const state = createNewGame({
      mapTemplate: 'starter_balanced',
      mapSize: 'small',
      hasUnderground: true,
      seed: 98765,
      difficulty: 'intermediate',
      resourceScarcity: 'abundant',
      grailVictoryEnabled: true,
      customFactions: [bundle],
      players: [
        {
          name: 'Artificer',
          color: 'teal',
          faction: bundle.id,
          type: 'human',
          team: 0,
          startingHeroTemplateId: bundle.heroes[0].id,
        },
        {
          name: 'Orrin',
          color: 'red',
          faction: 'castle',
          type: 'ai',
          team: 1,
        },
      ],
    });

    expect(state.customFactions?.some((f) => f.id === bundle.id)).toBe(true);
    const player = state.players[0];
    const hero = Object.values(state.heroes).find((h) => h.ownerId === player.id)!;
    const town = Object.values(state.towns).find((t) => t.ownerId === player.id)!;
    expect(hero.faction).toBe(bundle.id);
    expect(town.faction).toBe(bundle.id);

    // Give ample resources and ensure prerequisite fort exists before building custom specials
    player.resources.gold = 200000;
    player.resources.wood = 200;
    player.resources.ore = 200;
    player.resources.mercury = 50;
    player.resources.sulfur = 50;
    player.resources.crystal = 50;
    player.resources.gems = 50;
    if (!town.buildings.includes('fort')) {
      town.builtToday = false;
      expect(buildStructure(state, town.id, 'fort').ok).toBe(true);
    }

    const sightBefore = getTownSightRadius(town);
    const scoutBldgId = bundle.buildings.find((b) => b.specialEffect?.kind === 'scouting_radius_bonus')!.id;
    town.builtToday = false;
    expect(buildStructure(state, town.id, scoutBldgId).ok).toBe(true);
    expect(getTownSightRadius(town)).toBe(sightBefore + 4);

    // Build Mage Guild L1 if not already built and confirm custom factionAffinity spell can be generated
    if (!town.buildings.includes('mage_guild_1')) {
      town.builtToday = false;
      expect(buildStructure(state, town.id, 'mage_guild_1').ok).toBe(true);
    }
    const generated = generateMageGuildLevelSpells(state, town, 1);
    expect(generated.some((sid) => bundle.spells.some((sp) => sp.id === sid))).toBe(true);

    // Build tier 1 dwelling if not already built & recruit custom creature
    const t1Dwelling = getFactionBuildings(bundle.id).find((b) => b.id === 'dwelling_1')!;
    if (!town.buildings.includes(t1Dwelling.id)) {
      town.builtToday = false;
      expect(buildStructure(state, town.id, t1Dwelling.id).ok).toBe(true);
    }
    const baseT1 = bundle.creatures.find((c) => c.tier === 1 && !c.upgraded)!;
    const recruitRes = recruitCreature(state, town.id, baseT1.id, 1, 'garrison');
    expect(recruitRes.ok).toBe(true);

    // Hire custom hero at tavern if another exists
    if (bundle.heroes.length > 1) {
      town.tavernHeroTemplateIds = [bundle.heroes[1].id, bundle.heroes[2]?.id ?? bundle.heroes[1].id];
      const hireRes = hireHeroAtTavern(state, town.id, bundle.heroes[1].id);
      expect(hireRes.ok).toBe(true);
    }

    // Native terrain pathfinding check
    const neighbor = { x: Math.min(state.map.width - 1, hero.coord.x + 1), y: hero.coord.y, layer: hero.coord.layer };
    const pathRes = findPath(state, hero, neighbor);
    expect(pathRes).toBeDefined();
    expect(Array.isArray(pathRes.coords)).toBe(true);

    // Build interest vault and advance day to verify daily advance safety
    const interestBldgId = bundle.buildings.find((b) => b.specialEffect?.kind === 'daily_gold_interest_pct')!.id;
    town.builtToday = false;
    expect(buildStructure(state, town.id, interestBldgId).ok).toBe(true);
    advanceDay(state);

    // Grail bonus speed check (speed Grail should not inflate attack/defense/power)
    town.hasGrail = true;
    const enemyPlayer = state.players[1];
    const enemyHero = Object.values(state.heroes).find((h) => h.ownerId === enemyPlayer.id)!;
    const combat = startCombat(state, {
      terrain: 'snow',
      attackerPlayerId: player.id,
      attackerHeroId: hero.id,
      attackerArmy: [{ creatureId: baseT1.id, count: 10 }, null, null, null, null, null, null],
      defenderPlayerId: enemyPlayer.id,
      defenderHeroId: enemyHero.id,
      defenderArmy: [{ creatureId: 'pikeman', count: 10 }, null, null, null, null, null, null],
    });
    const customUnit = combat.units.find((u) => u.side === 'attacker')!;
    const enemyUnit = combat.units.find((u) => u.side === 'defender')!;
    expect(getUnitEffectiveSpeed(state, combat, customUnit)).toBeGreaterThanOrEqual(baseT1.speed + 1);
    expect(getGrailHeroStatBonuses(state, player.id)).toEqual({ attack: 0, defense: 0, power: 0 });

    // Custom combat chain spell & heal spell
    const regArcSpell = bundle.spells.find((s) => s.name === 'Aether Arc')!;
    const regMendSpell = bundle.spells.find((s) => s.name === 'Brass Mend')!;
    hero.hasSpellbook = true;
    hero.mana = 50;
    hero.spellbook = [regArcSpell.id, regMendSpell.id];
    const hpBefore = enemyUnit.count * enemyUnit.maxHp - (enemyUnit.maxHp - enemyUnit.currentHp);
    const castArc = castCombatSpell(state, combat, 'attacker', regArcSpell.id, enemyUnit.id, enemyUnit.hex);
    expect(castArc.ok).toBe(true);
    const hpAfter = enemyUnit.count * enemyUnit.maxHp - (enemyUnit.maxHp - enemyUnit.currentHp);
    expect(hpAfter).toBeLessThan(hpBefore);

    // Damage attacker slightly and cast custom heal spell
    combat.attackerCastThisRound = false;
    customUnit.currentHp = Math.max(1, customUnit.maxHp - 5);
    const woundedHp = customUnit.currentHp;
    const castMend = castCombatSpell(state, combat, 'attacker', regMendSpell.id, customUnit.id, customUnit.hex);
    expect(castMend.ok).toBe(true);
    expect(customUnit.currentHp).toBeGreaterThan(woundedHp);
  });

  it('persists faction bundles & game saves without leaking API tokens and syncs cleanly with OnlineSessionController', async () => {
    const bundle = registerTracked(synthesizeFactionFromPrompt('Obsidian volcanic titans'));
    const saved = await saveCustomFactionBundle(bundle);
    expect(saved.id).toBe(bundle.id);

    const loaded = await loadCustomFactionBundle(bundle.id);
    expect(loaded?.meta.name).toBe(bundle.meta.name);
    const listed = await listCustomFactionBundles();
    expect(listed.some((b) => b.id === bundle.id)).toBe(true);

    // Export/import JSON roundtrip must not embed token secrets
    const bundleJson = exportCustomFactionJson(bundle);
    expect(bundleJson.toLowerCase()).not.toContain('apikey');
    expect(bundleJson.toLowerCase()).not.toContain('api_key');
    const reimported = importCustomFactionJson(bundleJson);
    expect(reimported.id).toBe(bundle.id);

    // Game save roundtrip: unregister -> import save -> re-register embedded customFactions
    const state = createNewGame({
      mapTemplate: 'starter_balanced',
      mapSize: 'small',
      hasUnderground: true,
      seed: 4444,
      difficulty: 'intermediate',
      resourceScarcity: 'ample',
      grailVictoryEnabled: true,
      customFactions: [bundle],
      players: [
        { name: 'Titan', color: 'orange', faction: bundle.id, type: 'human', team: 0 },
        { name: 'Castle', color: 'blue', faction: CORE_FACTIONS[0], type: 'ai', team: 1 },
      ],
    });
    const saveJson = exportSaveJson(state, 'Custom Faction Save');
    unregisterCustomFaction(bundle.id);
    cleanupIds.delete(bundle.id);
    expect(FACTIONS.includes(bundle.id)).toBe(false);

    const importedSave = importSaveJson(saveJson);
    expect(importedSave.state.customFactions?.some((b) => b.id === bundle.id)).toBe(true);
    for (const embedded of importedSave.state.customFactions ?? []) {
      registerTracked(embedded);
    }
    expect(FACTIONS).toContain(bundle.id);
    expect(getFactionMeta(bundle.id).name).toBe(bundle.meta.name);

    await deleteCustomFactionBundle(bundle.id);
    expect(await loadCustomFactionBundle(bundle.id)).toBeNull();

    // OnlineSessionController custom faction registration sanity check
    const ctrl = new OnlineSessionController({});
    unregisterCustomFaction(bundle.id);
    ctrl.registerCustomFaction(bundle);
    expect(FACTIONS).toContain(bundle.id);
    ctrl.destroy();
  });

  it('uses verified Gemini generateContent presets, payload builder, chroma-key classifier, and sheet slicing rects', async () => {
    expect(DEFAULT_AI_TOKEN_CONFIG.model).toBe('gemini-2.5-flash-lite');
    expect(DEFAULT_AI_TOKEN_CONFIG.imageModel).toBe('gemini-3.1-flash-image-preview');
    expect(GEMINI_TEXT_MODEL_PRESETS.some((m) => m.id === 'gemini-2.5-flash-lite')).toBe(true);
    expect(GEMINI_IMAGE_MODEL_PRESETS[0].id).toBe('gemini-3.1-flash-image-preview');

    const payload = buildGeminiJsonPayload('sys-prompt', 'user-prompt') as {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{ role: string; parts: Array<{ text: string }> }>;
      generationConfig: { responseMimeType: string };
    };
    expect(payload.systemInstruction.parts[0].text).toBe('sys-prompt');
    expect(payload.contents[0].role).toBe('user');
    expect(payload.contents[0].parts[0].text).toBe('user-prompt');
    expect(payload.generationConfig.responseMimeType).toBe('application/json');

    // Mock fetch to verify :generateContent URL & response parsing
    const origFetch = globalThis.fetch;
    let calledUrl = '';
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calledUrl = String(input);
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true,"count":4}' }] } }],
          usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 8, totalTokenCount: 20 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const res = await runFactionAiJson<{ ok: boolean; count: number }>(
        { ...DEFAULT_AI_TOKEN_CONFIG, provider: 'gemini', apiKey: 'test-key' },
        'sys',
        'ping',
      );
      expect(calledUrl).toContain('/v1beta/models/gemini-2.5-flash-lite:generateContent');
      expect(calledUrl).not.toContain('interactions');
      expect(res.data).toEqual({ ok: true, count: 4 });
      expect(res.usage.totalTokens).toBe(20);
    } finally {
      globalThis.fetch = origFetch;
    }

    // Pure #FF00FF chroma-key pixel classifier
    expect(classifyChromaPixel(255, 0, 255)).toBe(true);
    expect(classifyChromaPixel(230, 25, 225)).toBe(true);
    expect(classifyChromaPixel(40, 44, 52)).toBe(false);
    expect(classifyChromaPixel(210, 175, 80)).toBe(false);

    // Sheet slicing geometry (4x2 grid)
    const rects = computeSheetGridRects(1408, 768, 4, 2, 0.03);
    expect(rects).toHaveLength(8);
    expect(rects[0].x).toBeGreaterThan(0);
    expect(rects[0].y).toBeGreaterThan(0);
    expect(rects[7].x + rects[7].w).toBeLessThanOrEqual(1408);
    expect(rects[7].y + rects[7].h).toBeLessThanOrEqual(768);
  });
});
