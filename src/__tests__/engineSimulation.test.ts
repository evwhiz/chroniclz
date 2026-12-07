import { beforeEach, describe, expect, it } from 'vitest';
import type { NewGameConfig } from '../core';
import {
  DAYS_WITHOUT_TOWN_LIMIT,
  DIFFICULTY_CONFIGS,
  RESOURCE_SCARCITY_CONFIGS,
  heroMeetsWisdomForSpell,
} from '../core';
import { SPELLS } from '../data';
import {
  advanceDay,
  buildStructure,
  buySpellbook,
  buyWarMachine,
  canBuildStructure,
  canHeroLearnSpell,
  castAdventureSpell,
  clearMemoryPersistenceForTests,
  confirmHotseatHandoff,
  createNewGame,
  deleteSaveSlot,
  endTurn,
  exportSaveJson,
  getDimensionDoorValidTiles,
  getHallOfFame,
  getMarketplaceRate,
  hireHeroAtTavern,
  importSaveJson,
  listSaveSlots,
  loadGameFromSlot,
  recordHallOfFameEntry,
  recruitAllAvailable,
  recruitCreature,
  runAiTurn,
  saveGameToSlot,
  tradeMarketResource,
  transformSkeletons,
  upgradeCreatureInTown,
} from '../engine';

function makeConfig(overrides: Partial<NewGameConfig> = {}): NewGameConfig {
  return {
    mapTemplate: 'starter_balanced',
    mapSize: 'small',
    hasUnderground: true,
    seed: 10101,
    difficulty: 'intermediate',
    resourceScarcity: 'ample',
    grailVictoryEnabled: true,
    players: [
      { name: 'Queen Catherine', color: 'red', faction: 'castle', type: 'human', team: 0 },
      { name: 'Lord Sandro', color: 'blue', faction: 'necropolis', type: 'ai', team: 1 },
    ],
    ...overrides,
  };
}

describe('Game Simulation, Town Management, AI & Persistence Engine', () => {
  beforeEach(() => {
    clearMemoryPersistenceForTests();
  });

  it('decouples Difficulty (imp..impossible) from symmetric Resource Scarcity (abundant/ample/abysmal)', () => {
    for (const scarcity of ['abundant', 'ample', 'abysmal'] as const) {
      const impState = createNewGame(makeConfig({ difficulty: 'imp', resourceScarcity: scarcity }));
      const impossibleState = createNewGame(
        makeConfig({ difficulty: 'impossible', resourceScarcity: scarcity }),
      );

      const expected = RESOURCE_SCARCITY_CONFIGS[scarcity].startingResources;
      // Both human and AI get exact symmetric starting resources independent of difficulty
      expect(impState.players[0].resources).toEqual(expected);
      expect(impState.players[1].resources).toEqual(expected);
      expect(impossibleState.players[0].resources).toEqual(expected);
      expect(impossibleState.players[1].resources).toEqual(expected);

      // Verify difficulty daily AI bonus triggers on day advance while human does not get AI bonus
      const aiGoldImpBefore = impState.players[1].resources.gold;
      const aiGoldImpossibleBefore = impossibleState.players[1].resources.gold;
      advanceDay(impState);
      advanceDay(impossibleState);

      const impGain = impState.players[1].resources.gold - aiGoldImpBefore;
      const impossibleGain = impossibleState.players[1].resources.gold - aiGoldImpossibleBefore;
      expect(impossibleGain - impGain).toBe(
        DIFFICULTY_CONFIGS.impossible.aiDailyGoldBonus - DIFFICULTY_CONFIGS.imp.aiDailyGoldBonus,
      );
    }
  });

  it('advances daily/weekly turn cycle, hotseat handoff, weekly growth, and 7-day townless timer', () => {
    const state = createNewGame(
      makeConfig({
        players: [
          { name: 'P1', color: 'red', faction: 'castle', type: 'human', team: 0 },
          { name: 'P2', color: 'blue', faction: 'necropolis', type: 'human', team: 1 },
        ],
      }),
    );

    expect(state.date).toEqual({ day: 1, week: 1, month: 1, totalDays: 1 });

    // Hotseat turn handoff P1 -> P2
    const turn1 = endTurn(state);
    expect(turn1.nextPlayerId).toBe('player_1');
    expect(turn1.turnPhase).toBe('hotseat_handoff');
    expect(turn1.dayAdvanced).toBe(false);
    confirmHotseatHandoff(state);
    expect(state.turnPhase).toBe('player_turn');

    // P2 ends turn -> Day 2
    const turn2 = endTurn(state);
    expect(turn2.dayAdvanced).toBe(true);
    expect(state.date.day).toBe(2);
    expect(state.date.totalDays).toBe(2);

    // Advance through to Week 2 Day 1 and check creature growth increases
    const castleTown = Object.values(state.towns).find((t) => t.ownerId === 'player_0')!;
    const pikemenBeforeWeek2 = castleTown.availableCreatures.pikeman ?? 0;
    let sawNewWeek = false;
    for (let i = 0; i < 6; i++) {
      const report = advanceDay(state);
      if (report.newWeek) sawNewWeek = true;
    }
    expect(sawNewWeek).toBe(true);
    expect(state.date.week).toBe(2);
    expect(state.date.day).toBe(1);
    expect(castleTown.availableCreatures.pikeman ?? 0).toBeGreaterThan(pikemenBeforeWeek2);

    // 7-day townless timer eliminates player 1 if they own 0 towns
    const p1 = state.players[1];
    for (const townId of [...p1.townIds]) {
      state.towns[townId].ownerId = 'player_0';
      state.players[0].townIds.push(townId);
    }
    p1.townIds = [];
    p1.daysWithoutTown = 0;

    for (let d = 1; d < DAYS_WITHOUT_TOWN_LIMIT; d++) {
      advanceDay(state);
      expect(p1.eliminated).toBe(false);
      expect(p1.daysWithoutTown).toBe(d);
    }
    const finalReport = advanceDay(state);
    expect(p1.eliminated).toBe(true);
    expect(finalReport.eliminatedPlayerIds).toContain(p1.id);
    expect(state.victory).not.toBeNull();
    expect(state.victory?.winnerPlayerId).toBe('player_0');
    expect(state.victory?.reason).toBe('conquest');
  });

  it('supports town building, daily limit, Mage Guild spell teaching, recruitment, upgrades, marketplace, tavern, and Skeleton Transformer', () => {
    const state = createNewGame(makeConfig({ resourceScarcity: 'abundant' }));
    const p0 = state.players[0];
    const p1 = state.players[1];
    const castleTown = Object.values(state.towns).find((t) => t.ownerId === p0.id)!;
    const necroTown = Object.values(state.towns).find((t) => t.ownerId === p1.id)!;

    // 1. Build Fort on day 1, second build same day blocked
    expect(canBuildStructure(state, castleTown.id, 'fort').ok).toBe(true);
    const fortRes = buildStructure(state, castleTown.id, 'fort');
    expect(fortRes.ok).toBe(true);
    expect(castleTown.buildings).toContain('fort');
    expect(castleTown.builtToday).toBe(true);
    expect(canBuildStructure(state, castleTown.id, 'marketplace').ok).toBe(false);

    // Starting towns pre-build Mage Guild Level 1 with >=1 combat & >=1 adventure spell!
    expect(castleTown.buildings).toContain('mage_guild_1');
    expect(castleTown.mageGuildSpells[0].length).toBeGreaterThanOrEqual(2);
    expect(castleTown.mageGuildSpells[0].some((sid) => SPELLS[sid].context === 'combat')).toBe(true);
    expect(castleTown.mageGuildSpells[0].some((sid) => SPELLS[sid].context === 'adventure')).toBe(true);

    // Advance day -> buy Spellbook (immediately learns Mage Guild 1 spells!) & build Mage Guild 2
    advanceDay(state);
    const hero0 = state.heroes[p0.heroIds[0]];
    hero0.coord = { ...castleTown.coord };
    castleTown.visitingHeroId = hero0.id;
    hero0.visitingTownId = castleTown.id;

    if (!hero0.hasSpellbook) {
      expect(canHeroLearnSpell(hero0, SPELLS.magic_arrow).reason).toBe('no_spellbook');
      const sbRes = buySpellbook(state, castleTown.id, hero0.id);
      expect(sbRes.ok).toBe(true);
    }
    expect(hero0.spellbook.length).toBeGreaterThan(0);

    // Wisdom gating: Tier 1-2 allowed without Wisdom, Tier 3-5 gated
    expect(heroMeetsWisdomForSpell(hero0, 1)).toBe(true);
    expect(heroMeetsWisdomForSpell(hero0, 2)).toBe(true);
    const hasWisdom = hero0.secondarySkills.some((s) => s.skillId === 'wisdom');
    if (!hasWisdom) {
      expect(canHeroLearnSpell(hero0, SPELLS.fireball).canLearn).toBe(false);
      expect(canHeroLearnSpell(hero0, SPELLS.fireball).reason).toBe('needs_wisdom');
    }

    const mg2Res = buildStructure(state, castleTown.id, 'mage_guild_2');
    expect(mg2Res.ok).toBe(true);
    expect(castleTown.mageGuildSpells[1].length).toBeGreaterThan(0);

    // 2. Recruit Pikemen into visiting hero & upgrade dwelling -> upgrade Pikemen to Halberdiers
    const availPikemen = castleTown.availableCreatures.pikeman ?? 0;
    expect(availPikemen).toBeGreaterThan(0);
    const recRes = recruitCreature(state, castleTown.id, 'pikeman', 5, 'visiting');
    expect(recRes.ok).toBe(true);

    advanceDay(state);
    const upgBuild = buildStructure(state, castleTown.id, 'dwelling_1_upg');
    expect(upgBuild.ok).toBe(true);

    const pikemanSlotIdx = hero0.army.findIndex((s) => s?.creatureId === 'pikeman');
    expect(pikemanSlotIdx).toBeGreaterThanOrEqual(0);
    const upgRes = upgradeCreatureInTown(state, castleTown.id, 'visiting', pikemanSlotIdx);
    expect(upgRes.ok).toBe(true);
    expect(hero0.army.some((s) => s?.creatureId === 'halberdier')).toBe(true);

    // 3. Marketplace rate improves with more marketplaces & trades resources cleanly
    const rate1 = getMarketplaceRate(1, 'wood', 'gold');
    const rate5 = getMarketplaceRate(5, 'wood', 'gold');
    const rate9 = getMarketplaceRate(9, 'wood', 'gold');
    expect(rate5.receive).toBeGreaterThan(rate1.receive);
    expect(rate9.receive).toBeGreaterThan(rate5.receive);

    advanceDay(state);
    p0.resources.wood += 10; // ensure wood available after Fort + Mage Guild + Marketplace builds
    expect(buildStructure(state, castleTown.id, 'marketplace').ok).toBe(true);
    const woodBefore = p0.resources.wood;
    const goldBefore = p0.resources.gold;
    const tradeRes = tradeMarketResource(state, p0.id, 'wood', 'gold', 2);
    expect(tradeRes.ok).toBe(true);
    expect(p0.resources.wood).toBe(woodBefore - 2);
    expect(p0.resources.gold).toBe(goldBefore + rate1.receive * 2);

    // 4. Blacksmith war machine purchase & Tavern hero hire
    advanceDay(state);
    expect(buildStructure(state, castleTown.id, 'blacksmith').ok).toBe(true);
    const wmRes = buyWarMachine(state, castleTown.id, hero0.id, 'ballista');
    expect(wmRes.ok).toBe(true);
    expect(hero0.warMachines.ballista).toBe(true);

    const tavernCandidate = castleTown.tavernHeroTemplateIds[0];
    expect(tavernCandidate).toBeDefined();
    const hireRes = hireHeroAtTavern(state, castleTown.id, tavernCandidate);
    expect(hireRes.ok).toBe(true);
    expect(p0.heroIds.length).toBe(2);

    // 5. Necropolis Skeleton Transformer: regular creatures -> Skeletons, neutral dragons -> Bone Dragons
    necroTown.buildings.push('skeleton_transformer');
    necroTown.garrisonArmy[0] = { creatureId: 'pikeman', count: 10 };
    necroTown.garrisonArmy[1] = { creatureId: 'green_dragon', count: 2 };

    const skelRes = transformSkeletons(state, necroTown.id, 'garrison', 0);
    expect(skelRes.ok).toBe(true);
    expect(necroTown.garrisonArmy.some((s) => s?.creatureId === 'skeleton' && s.count === 10)).toBe(true);

    const dragonSlotIdx = necroTown.garrisonArmy.findIndex((s) => s?.creatureId === 'green_dragon');
    const dragonRes = transformSkeletons(state, necroTown.id, 'garrison', dragonSlotIdx);
    expect(dragonRes.ok).toBe(true);
    expect(necroTown.garrisonArmy.some((s) => s?.creatureId === 'bone_dragon' && s.count === 2)).toBe(true);

    // 6. 1-click Recruit All Available recruits remaining troops cleanly
    castleTown.availableCreatures.halberdier = 4;
    const allRec = recruitAllAvailable(state, castleTown.id);
    expect(allRec.ok).toBe(true);
    expect(allRec.totalRecruited).toBeGreaterThanOrEqual(4);

    // 7. Adventure Spells (View Earth, Visions, Fly, Dimension Door valid tiles)
    hero0.hasSpellbook = true;
    hero0.mana = 60;
    hero0.maxMana = 60;
    hero0.spellbook.push('view_earth', 'visions', 'fly', 'dimension_door');
    expect(castAdventureSpell(state, hero0.id, 'view_earth').ok).toBe(true);
    expect(castAdventureSpell(state, hero0.id, 'visions').ok).toBe(true);
    expect(hero0.temporaryBonuses.visionsActiveToday).toBe(true);
    expect(castAdventureSpell(state, hero0.id, 'fly').ok).toBe(true);
    expect(hero0.temporaryBonuses.flyActiveToday).toBe(true);
    expect(getDimensionDoorValidTiles(state, hero0.id).length).toBeGreaterThan(0);
  });

  it('runs Celestial Heavens AI cleanly across imp, intermediate, and impossible difficulties', () => {
    for (const difficulty of ['imp', 'intermediate', 'impossible'] as const) {
      const state = createNewGame(
        makeConfig({ difficulty, resourceScarcity: 'abundant', seed: 4040 }),
      );
      const aiPlayer = state.players[1];
      const aiTown = Object.values(state.towns).find((t) => t.ownerId === aiPlayer.id)!;
      const initialBuildings = aiTown.buildings.length;

      for (let day = 0; day < 4; day++) {
        state.currentPlayerIndex = 1;
        expect(() => runAiTurn(state, aiPlayer.id)).not.toThrow();
        advanceDay(state);
      }

      if (difficulty === 'impossible') {
        expect(aiTown.buildings.length).toBeGreaterThan(initialBuildings);
      }
    }
  });

  it('persists saves via slot API, JSON export/import roundtrip, and Hall of Fame ranking', async () => {
    const state = createNewGame(makeConfig({ seed: 5150 }));
    const meta = await saveGameToSlot(state, 'slot_1', 'Test Campaign');
    expect(meta.id).toBe('slot_1');

    const slots = await listSaveSlots();
    expect(slots.some((s) => s.id === 'slot_1')).toBe(true);

    const loaded = await loadGameFromSlot('slot_1');
    expect(loaded).not.toBeNull();
    expect(loaded?.state.config.seed).toBe(5150);

    await deleteSaveSlot('slot_1');
    expect(await loadGameFromSlot('slot_1')).toBeNull();

    // JSON export/import roundtrip + Chroniclz branding + malformed rejection
    const defaultExport = exportSaveJson(state);
    expect(importSaveJson(defaultExport).meta.name).toContain('Chroniclz');
    const exported = exportSaveJson(state, 'Backup');
    const imported = importSaveJson(exported);
    expect(imported.state.config.seed).toBe(5150);
    expect(imported.meta.name).toBe('Backup');
    expect(() => importSaveJson('{bad json')).toThrow();
    expect(() => importSaveJson(JSON.stringify({ schemaVersion: 999, state: {} }))).toThrow();

    // Hall of Fame recording & sorting (highest score first)
    await recordHallOfFameEntry({
      playerName: 'Novice',
      faction: 'castle',
      difficulty: 'imp',
      resourceScarcity: 'abundant',
      mapSize: 'small',
      victoryReason: 'conquest',
      days: 120,
      townsOwned: 2,
      grailBuilt: false,
      allEnemiesDefeated: true,
    });
    await recordHallOfFameEntry({
      playerName: 'Grandmaster',
      faction: 'necropolis',
      difficulty: 'impossible',
      resourceScarcity: 'abysmal',
      mapSize: 'xlarge',
      victoryReason: 'grail',
      days: 18,
      townsOwned: 6,
      grailBuilt: true,
      allEnemiesDefeated: true,
    });

    const hof = await getHallOfFame();
    expect(hof).toHaveLength(2);
    expect(hof[0].playerName).toBe('Grandmaster');
    expect(hof[0].finalScore).toBeGreaterThan(hof[1].finalScore);
  });
});
