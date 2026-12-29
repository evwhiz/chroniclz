// =============================================================================
// Core HoMM III Game Simulation Engine: Initialization, Calendar & Turn Loop
// =============================================================================

import {
  CORE_FACTIONS,
  DAYS_PER_WEEK,
  DAYS_WITHOUT_TOWN_LIMIT,
  DIFFICULTY_CONFIGS,
  FACTION_CREATURE_IDS,
  GAME_SCHEMA_VERSION,
  RESOURCE_SCARCITY_CONFIGS,
  WEEKS_PER_MONTH,
  calculateHallOfFameScore,
  getFactionMeta,
  isCustomFaction,
} from '../core';
import type {
  AiPersona,
  CreatureId,
  CustomFactionBundle,
  FactionId,
  GameState,
  GameVictoryState,
  NewGameConfig,
  PlayerState,
  ResourceType,
  WeekEvent,
} from '../core';
import {
  CREATURES,
  getBuildingDef,
  getCustomFactionBundle,
  registerCustomFaction,
} from '../data';
import {
  applyCoverOfDarkness,
  createEmptyVisibility,
  createScenarioMap,
  createStarterMap,
  generateRandomMap,
  updateFogOfWar,
} from '../map';
import {
  addLogEntry,
  addResources,
  clearDailyAdventureBuffs,
  cloneResources,
  getHeroMaxMana,
  getHeroMaxMovement,
  getHeroSkillValue,
  getPlayerById,
  getPlayerDailyIncome,
  makeArmyFromSlots,
  nextInt,
  nextRandom,
  pickRandom,
  sumArtifactEffect,
} from './utils';
import {
  createTownStateFromMapObject,
  findHeroTemplate,
  getActiveDwellingCreature,
  getAllHeroTemplates,
  getCreatureWeeklyGrowth,
  getDwellingCreatureForTown,
  getTownMageGuildLevel,
  refreshTavernForTown,
  spawnHeroFromTemplate,
  teachTownSpellsToHero,
} from './townEngine';

export interface DayAdvanceReport {
  newDay: number;
  newWeek: boolean;
  newMonth: boolean;
  weekEvent?: WeekEvent;
  eliminatedPlayerIds: string[];
  victory: GameVictoryState | null;
}

export interface EndTurnResult {
  nextPlayerId: string;
  turnPhase: GameState['turnPhase'];
  dayAdvanced: boolean;
  dayReport?: DayAdvanceReport;
  victory: GameVictoryState | null;
}

const AI_PERSONAS: readonly AiPersona[] = ['warrior', 'builder', 'explorer'] as const;

// -----------------------------------------------------------------------------
// New Game Creation
// -----------------------------------------------------------------------------

export function createNewGame(config: NewGameConfig): GameState {
  // Ensure any supplied custom faction bundles are registered before map/town creation
  if (config.customFactions?.length) {
    for (const bundle of config.customFactions) {
      registerCustomFaction(bundle);
    }
  }
  const activeCustomMap = new Map<string, CustomFactionBundle>();
  for (const bundle of config.customFactions ?? []) {
    activeCustomMap.set(bundle.id, bundle);
  }
  for (const pCfg of config.players) {
    if (isCustomFaction(pCfg.faction)) {
      const reg = getCustomFactionBundle(pCfg.faction);
      if (reg) activeCustomMap.set(reg.id, reg);
    }
  }
  const activeCustomBundles = Array.from(activeCustomMap.values());
  const activeCustomIds = new Set<string>(activeCustomBundles.map((b) => b.id));

  const map =
    config.mapTemplate === 'preset_scenario' && config.scenarioId
      ? createScenarioMap(config)
      : config.mapTemplate === 'starter_balanced'
        ? createStarterMap(config)
        : generateRandomMap(config);

  const scarcityCfg =
    RESOURCE_SCARCITY_CONFIGS[config.resourceScarcity] ??
    RESOURCE_SCARCITY_CONFIGS.ample;

  const players: PlayerState[] = config.players.map((pCfg, idx) => ({
    id: `player_${idx}`,
    name: pCfg.name,
    color: pCfg.color,
    faction: pCfg.faction,
    type: pCfg.type,
    team: pCfg.team,
    // Decoupled Resource Scarcity applies symmetrically to EVERY player (human & AI)
    resources: cloneResources(scarcityCfg.startingResources),
    heroIds: [],
    townIds: [],
    mineIds: [],
    visitedKeymasterColors: [],
    obelisksVisited: 0,
    visibility: createEmptyVisibility(map.width, map.height),
    eliminated: false,
    daysWithoutTown: 0,
    aiPersona: pCfg.type === 'ai' ? AI_PERSONAS[idx % AI_PERSONAS.length] : undefined,
  }));

  const allTemplateIds = getAllHeroTemplates()
    .filter((h) => !isCustomFaction(h.faction) || activeCustomIds.has(h.faction))
    .map((h) => h.id);

  const state: GameState = {
    schemaVersion: GAME_SCHEMA_VERSION,
    id: `game_${config.seed}_${Date.now()}`,
    config: {
      ...config,
      players: config.players.map((p) => ({ ...p })),
      ...(activeCustomBundles.length > 0
        ? { customFactions: activeCustomBundles.map((b) => JSON.parse(JSON.stringify(b)) as CustomFactionBundle) }
        : {}),
    },
    date: {
      day: 1,
      week: 1,
      month: 1,
      totalDays: 1,
    },
    currentPlayerIndex: 0,
    turnPhase: players[0]?.type === 'ai' ? 'ai_turn' : 'player_turn',
    players,
    map,
    heroes: {},
    towns: {},
    heroPoolTemplateIds: [...allTemplateIds],
    activeHeroId: null,
    activeTownId: null,
    combat: null,
    victory: null,
    currentWeekEvent: {
      name: 'Week of the Dawn',
      description: 'A new era begins across the realm. Normal creature growth.',
    },
    eventLog: [],
    rngState: (config.seed || 1337) >>> 0,
    ...(activeCustomBundles.length > 0
      ? { customFactions: activeCustomBundles.map((b) => JSON.parse(JSON.stringify(b)) as CustomFactionBundle) }
      : {}),
  };

  // 1. Instantiate TownState records for every map town object
  let neutralIdx = 0;
  for (const obj of Object.values(state.map.objects)) {
    if (obj.type !== 'town') continue;
    const townId = obj.data.townId ?? obj.id;
    obj.data.townId = townId;

    const owner = obj.ownerId ? getPlayerById(state, obj.ownerId) : undefined;
    const tile = state.map.layers[obj.coord.layer]?.[obj.coord.y]?.[obj.coord.x];
    const faction: FactionId = owner
      ? owner.faction
      : tile?.terrain === 'dirt'
        ? 'necropolis'
        : tile?.terrain === 'snow'
          ? 'tower'
          : tile?.terrain === 'lava'
            ? 'inferno'
            : tile?.terrain === 'grass'
              ? neutralIdx % 2 === 0
                ? 'castle'
                : 'rampart'
              : CORE_FACTIONS[neutralIdx % CORE_FACTIONS.length];

    if (!owner) neutralIdx++;

    const town = createTownStateFromMapObject(
      state,
      townId,
      obj.name,
      faction,
      owner?.id ?? null,
      obj.coord,
      Boolean(owner),
    );

    // Give neutral towns a modest garrison guard so conquering them is meaningful
    if (!owner) {
      town.garrisonArmy = makeArmyFromSlots([
        { creatureId: getDwellingCreatureForTown(faction, 1, false), count: 16 },
        { creatureId: getDwellingCreatureForTown(faction, 2, false), count: 8 },
      ]);
    }

    state.towns[town.id] = town;
    if (owner && !owner.townIds.includes(town.id)) {
      owner.townIds.push(town.id);
    }
  }

  // 2. Sync any pre-owned mines on the map
  for (const obj of Object.values(state.map.objects)) {
    if (obj.type === 'mine' && obj.ownerId) {
      const owner = getPlayerById(state, obj.ownerId);
      if (owner && !owner.mineIds.includes(obj.id)) {
        owner.mineIds.push(obj.id);
      }
    }
  }

  // 3. Spawn each player's starting faction hero at their starting town
  config.players.forEach((pCfg, idx) => {
    const player = state.players[idx];
    if (!player) return;

    const startingTown =
      player.townIds.length > 0 ? state.towns[player.townIds[0]] : undefined;
    const spawnCoord = startingTown
      ? { ...startingTown.coord }
      : { x: Math.min(4 + idx * 4, map.width - 2), y: 4, layer: 0 as const };

    // Choose starting hero template
    let tplId = pCfg.startingHeroTemplateId;
    if (!tplId || !state.heroPoolTemplateIds.includes(tplId)) {
      tplId =
        state.heroPoolTemplateIds.find(
          (id) => findHeroTemplate(id)?.faction === player.faction,
        ) ?? state.heroPoolTemplateIds[0];
    }

    if (tplId) {
      state.heroPoolTemplateIds = state.heroPoolTemplateIds.filter((id) => id !== tplId);
      const hero = spawnHeroFromTemplate(state, tplId, player.id, spawnCoord);
      if (
        !pCfg.startingHeroTemplateId &&
        (!player.name.trim() || player.name.trim() === getFactionMeta(player.faction).subtitle)
      ) {
        player.name = hero.name;
      }
      if (startingTown) {
        startingTown.visitingHeroId = hero.id;
        hero.visitingTownId = startingTown.id;
        teachTownSpellsToHero(state, startingTown, hero);
      }
    }
  });

  // 4. Refresh tavern hero pools with remaining unrecruited heroes
  for (const town of Object.values(state.towns)) {
    refreshTavernForTown(state, town);
  }

  // 5. Initialize Fog of War for all players
  updateFogOfWar(state);

  // 6. Select first player's active hero and town
  const firstPlayer = state.players[0];
  if (firstPlayer) {
    state.activeHeroId = firstPlayer.heroIds[0] ?? null;
    state.activeTownId = firstPlayer.townIds[0] ?? null;
  }

  addLogEntry(
    state,
    `Month 1, Week 1, Day 1 — The campaign begins (${DIFFICULTY_CONFIGS[config.difficulty].label} / ${scarcityCfg.label}).`,
    'info',
  );

  return state;
}

// -----------------------------------------------------------------------------
// Weekly / Monthly Events & Day Advancement
// -----------------------------------------------------------------------------

function rollWeekEvent(state: GameState, isNewMonth: boolean): WeekEvent {
  // Inferno Grail (Deity of Fire) or custom attack Grail: +15 weekly Tier-1 creature growth
  const attackGrailTown = Object.values(state.towns).find(
    (t) =>
      t.ownerId !== null &&
      t.hasGrail &&
      (t.faction === 'inferno' || getFactionMeta(t.faction).grailBonusKind === 'attack'),
  );
  if (attackGrailTown) {
    if (attackGrailTown.faction === 'inferno') {
      return {
        name: 'Week of the Imp',
        description:
          'Deity of Fire blazes! Every week is Week of the Imp (+15 weekly Imp growth in matching dwellings).',
        bonusCreatureId: 'imp',
        bonusGrowth: 15,
      };
    }
    const tier1 = getDwellingCreatureForTown(attackGrailTown.faction, 1, false);
    const t1Def = CREATURES[tier1];
    return {
      name: `Week of the ${t1Def?.name ?? 'Vanguard'}`,
      description: `${getFactionMeta(attackGrailTown.faction).grailBuildingName} blazes! (+15 weekly ${t1Def?.name ?? 'Tier-1'} growth.)`,
      bonusCreatureId: tier1,
      bonusGrowth: 15,
    };
  }

  // Classic HoMM III: Month of the Plague (rare, only Month >= 2)
  if (isNewMonth && state.date.month >= 2 && nextRandom(state) < 0.15) {
    return {
      name: 'Month of the Plague!',
      description: 'A dark plague sweeps the land! Unrecruited creature populations are halved.',
      isPlague: true,
    };
  }

  // Classic "Week of the <Creature>" (+5 bonus growth)
  if (nextRandom(state) < 0.65) {
    const cid = pickRandom(state, FACTION_CREATURE_IDS) as CreatureId;
    const def = CREATURES[cid];
    if (def) {
      return {
        name: `Week of the ${def.name}`,
        description: `${def.pluralName} populations surge! (+5 weekly growth in all matching dwellings.)`,
        bonusCreatureId: def.baseCreatureId,
        bonusGrowth: 5,
      };
    }
  }

  const flavorNames = [
    'Week of the Harvest',
    'Week of the Falcon',
    'Week of the Squirrel',
    'Week of the Festival',
    'Week of the Eclipse',
    'Week of the Griffin',
  ];
  const name = pickRandom(state, flavorNames) ?? 'Week of the Harvest';
  return {
    name,
    description: 'All dwellings replenish normally across the realm.',
  };
}

export function advanceDay(state: GameState): DayAdvanceReport {
  state.date.totalDays += 1;
  state.date.day += 1;

  let newWeek = false;
  let newMonth = false;
  if (state.date.day > DAYS_PER_WEEK) {
    state.date.day = 1;
    state.date.week += 1;
    newWeek = true;
    if (state.date.week > WEEKS_PER_MONTH) {
      state.date.week = 1;
      state.date.month += 1;
      newMonth = true;
    }
  }

  const diffCfg = DIFFICULTY_CONFIGS[state.config.difficulty];
  const eliminatedPlayerIds: string[] = [];
  clearDailyAdventureBuffs(state);

  // 1. Daily income, AI bonuses, build reset, hero refresh & 7-day townless check
  for (const player of state.players) {
    if (player.eliminated) continue;

    // Daily economic income
    const dailyIncome = getPlayerDailyIncome(state, player.id);
    addResources(player.resources, dailyIncome);

    // Celestial Heavens AI difficulty daily income bonuses
    if (player.type === 'ai') {
      player.resources.gold += diffCfg.aiDailyGoldBonus;
      if (diffCfg.aiDailyWoodOreBonus > 0) {
        player.resources.wood += diffCfg.aiDailyWoodOreBonus;
        player.resources.ore += diffCfg.aiDailyWoodOreBonus;
      }
      if (diffCfg.aiDailyRareResourceBonus > 0) {
        player.resources.mercury += diffCfg.aiDailyRareResourceBonus;
        player.resources.sulfur += diffCfg.aiDailyRareResourceBonus;
        player.resources.crystal += diffCfg.aiDailyRareResourceBonus;
        player.resources.gems += diffCfg.aiDailyRareResourceBonus;
      }
    }

    // Town daily build flag reset & Necropolis Cover of Darkness wave
    const ownedTowns = Object.values(state.towns).filter((t) => t.ownerId === player.id);
    player.townIds = ownedTowns.map((t) => t.id);
    for (const town of ownedTowns) {
      town.builtToday = false;
      if (town.buildings.includes('cover_of_darkness')) {
        applyCoverOfDarkness(state, town);
      }
    }

    // Hero movement & mana regeneration
    const aliveHeroes = Object.values(state.heroes).filter(
      (h) => h.ownerId === player.id && h.alive,
    );
    player.heroIds = aliveHeroes.map((h) => h.id);

    for (const hero of aliveHeroes) {
      hero.temporaryBonuses.flyActiveToday = false;
      hero.temporaryBonuses.waterWalkActiveToday = false;
      hero.temporaryBonuses.visionsActiveToday = false;
      hero.temporaryBonuses.disguiseActiveToday = false;
      hero.temporaryBonuses.dimensionDoorCastsToday = 0;

      hero.maxMovement = getHeroMaxMovement(state, hero);
      hero.movement = hero.maxMovement;

      hero.maxMana = getHeroMaxMana(hero);
      const townId = hero.visitingTownId ?? hero.garrisonedTownId;
      const inMageGuildTown =
        townId && state.towns[townId] && getTownMageGuildLevel(state.towns[townId]) > 0;
      if (inMageGuildTown) {
        hero.mana = Math.max(hero.mana, hero.maxMana);
      } else {
        const mystVal = getHeroSkillValue(hero, 'mysticism');
        const artRegen = sumArtifactEffect(hero, 'mana_regen');
        const regen = 1 + mystVal + artRegen;
        if (hero.mana < hero.maxMana) {
          hero.mana = Math.min(hero.maxMana, hero.mana + regen);
        }
      }
    }

    // 7-day townless elimination countdown (classic HoMM III rule)
    if (ownedTowns.length === 0) {
      player.daysWithoutTown += 1;
      if (aliveHeroes.length === 0 || player.daysWithoutTown >= DAYS_WITHOUT_TOWN_LIMIT) {
        player.eliminated = true;
        eliminatedPlayerIds.push(player.id);
        for (const h of aliveHeroes) {
          h.alive = false;
        }
        player.heroIds = [];
        addLogEntry(
          state,
          `${player.name} has been eliminated from the realm!`,
          'warning',
          player.id,
        );
      } else {
        const daysLeft = DAYS_WITHOUT_TOWN_LIMIT - player.daysWithoutTown;
        addLogEntry(
          state,
          `${player.name} has no towns! ${daysLeft} day(s) left to capture a town or face defeat.`,
          'warning',
          player.id,
        );
      }
    } else {
      player.daysWithoutTown = 0;
    }
  }

  // 2. Weekly / Monthly Events, Creature Growth & Tavern Refresh
  let weekEvent: WeekEvent | undefined;
  if (newWeek) {
    weekEvent = rollWeekEvent(state, newMonth);
    state.currentWeekEvent = weekEvent;

    addLogEntry(
      state,
      `Month ${state.date.month}, Week ${state.date.week} — ${weekEvent.name}: ${weekEvent.description}`,
      'info',
    );

    // Town weekly growth & tavern refresh
    for (const town of Object.values(state.towns)) {
      if (weekEvent.isPlague) {
        for (const cid of Object.keys(town.availableCreatures) as CreatureId[]) {
          const cur = town.availableCreatures[cid] ?? 0;
          town.availableCreatures[cid] = Math.floor(cur / 2);
        }
      } else {
        for (let tier = 1; tier <= 7; tier++) {
          const cid = getActiveDwellingCreature(town, tier);
          if (!cid) continue;
          const growth = getCreatureWeeklyGrowth(state, town, cid, weekEvent);
          town.availableCreatures[cid] =
            (town.availableCreatures[cid] ?? 0) + growth;
        }
      }
      refreshTavernForTown(state, town);

      // Rampart weekly special buildings: Treasury (+10% gold) & Mystic Pond (+1..4 random rare resource)
      if (town.ownerId) {
        const tOwner = getPlayerById(state, town.ownerId);
        if (tOwner && !tOwner.eliminated) {
          if (town.buildings.includes('treasury')) {
            const interest = Math.floor(tOwner.resources.gold * 0.1);
            if (interest > 0) {
              tOwner.resources.gold += interest;
              addLogEntry(
                state,
                `${town.name}'s Treasury yielded +${interest.toLocaleString()} gold interest.`,
                'town',
                tOwner.id,
              );
            }
          }
          if (town.buildings.includes('mystic_pond')) {
            const rarePool: ResourceType[] = ['mercury', 'sulfur', 'crystal', 'gems'];
            const res = pickRandom(state, rarePool) ?? 'crystal';
            const amt = nextInt(state, 1, 4);
            tOwner.resources[res] += amt;
            addLogEntry(
              state,
              `${town.name}'s Mystic Pond produced +${amt} ${res}.`,
              'town',
              tOwner.id,
            );
          }
          for (const bId of town.buildings) {
            if (!bId.startsWith('custom_bldg_')) continue;
            const bDef = getBuildingDef(bId, town.faction);
            const fx = bDef?.specialEffect;
            if (!fx) continue;
            if (fx.kind === 'daily_gold_interest_pct') {
              const interest = Math.floor(tOwner.resources.gold * (Math.max(1, fx.pct) / 100));
              if (interest > 0) {
                tOwner.resources.gold += interest;
                addLogEntry(state, `${town.name}'s ${bDef.name} yielded +${interest.toLocaleString()} gold interest.`, 'town', tOwner.id);
              }
            } else if (fx.kind === 'weekly_random_resource') {
              const rarePool: ResourceType[] = ['mercury', 'sulfur', 'crystal', 'gems'];
              const res = pickRandom(state, rarePool) ?? 'crystal';
              const amt = nextInt(state, Math.max(1, fx.minAmount), Math.max(fx.minAmount, fx.maxAmount));
              tOwner.resources[res] += amt;
              addLogEntry(state, `${town.name}'s ${bDef.name} produced +${amt} ${res}.`, 'town', tOwner.id);
            }
          }
        }
      }
    }

    // Adventure map dwellings replenish & weekly objects reset
    for (const obj of Object.values(state.map.objects)) {
      if (obj.consumed) continue;
      if (obj.type === 'dwelling' && obj.data.creatureId) {
        const def = CREATURES[obj.data.creatureId];
        if (def) {
          obj.data.availableCount = (obj.data.availableCount ?? 0) + def.weeklyGrowth;
        }
      }
      if (obj.type === 'windmill' || obj.type === 'water_wheel') {
        obj.lootedThisWeek = false;
      }
    }

    // Reset hero weekly temporary bonuses
    for (const hero of Object.values(state.heroes)) {
      if (!hero.alive) continue;
      hero.temporaryBonuses.movementBonusThisWeek = 0;
      hero.temporaryBonuses.visitedStablesThisWeek = false;
      hero.temporaryBonuses.visitedFountainThisWeek = false;
      hero.maxMovement = getHeroMaxMovement(state, hero);
      hero.movement = hero.maxMovement;
    }
  }

  // 3. Recompute Fog of War and evaluate Victory / Defeat
  updateFogOfWar(state);
  const victory = evaluateVictory(state);

  return {
    newDay: state.date.totalDays,
    newWeek,
    newMonth,
    weekEvent,
    eliminatedPlayerIds,
    victory,
  };
}

// -----------------------------------------------------------------------------
// Turn Rotation & Hotseat Handoff
// -----------------------------------------------------------------------------

export interface EndTurnOptions {
  skipHotseatHandoff?: boolean;
}

export function endTurn(state: GameState, options?: EndTurnOptions): EndTurnResult {
  const existingVictory = evaluateVictory(state);
  if (existingVictory) {
    return {
      nextPlayerId: state.players[state.currentPlayerIndex]?.id ?? 'player_0',
      turnPhase: 'game_over',
      dayAdvanced: false,
      victory: existingVictory,
    };
  }

  const prevIndex = state.currentPlayerIndex;
  const prevPlayer = state.players[prevIndex];
  const n = state.players.length;

  let nextIndex = prevIndex;
  let wrapped = false;
  for (let step = 1; step <= n; step++) {
    const idx = (prevIndex + step) % n;
    if (idx <= prevIndex) wrapped = true;
    if (!state.players[idx].eliminated) {
      nextIndex = idx;
      break;
    }
  }

  let dayReport: DayAdvanceReport | undefined;
  if (wrapped) {
    dayReport = advanceDay(state);
    if (dayReport.victory) {
      return {
        nextPlayerId: state.players[nextIndex].id,
        turnPhase: 'game_over',
        dayAdvanced: true,
        dayReport,
        victory: dayReport.victory,
      };
    }
    // Re-check if nextIndex got eliminated on day advance
    if (state.players[nextIndex].eliminated) {
      const aliveIdx = state.players.findIndex((p) => !p.eliminated);
      if (aliveIdx >= 0) nextIndex = aliveIdx;
    }
  }

  state.currentPlayerIndex = nextIndex;
  const nextPlayer = state.players[nextIndex];
  state.activeHeroId = nextPlayer.heroIds[0] ?? null;
  state.activeTownId = nextPlayer.townIds[0] ?? null;

  // Reset recentTrail ONLY for the incoming player's alive heroes so rival/AI
  // heroes' most recent turn trails stay visible during the human player's turn!
  for (const hId of nextPlayer.heroIds) {
    const h = state.heroes[hId];
    if (h && h.alive) {
      h.recentTrail = [{ ...h.coord }];
    }
  }

  const humanCount = state.players.filter((p) => p.type === 'human' && !p.eliminated).length;
  if (nextPlayer.type === 'ai') {
    state.turnPhase = 'ai_turn';
  } else if (
    !options?.skipHotseatHandoff &&
    humanCount > 1 &&
    prevPlayer &&
    prevPlayer.id !== nextPlayer.id
  ) {
    // Clean Hotseat handoff screen between distinct human players
    state.turnPhase = 'hotseat_handoff';
  } else {
    state.turnPhase = 'player_turn';
  }

  return {
    nextPlayerId: nextPlayer.id,
    turnPhase: state.turnPhase,
    dayAdvanced: wrapped,
    dayReport,
    victory: state.victory,
  };
}

export function confirmHotseatHandoff(state: GameState): void {
  if (state.turnPhase === 'hotseat_handoff') {
    state.turnPhase = 'player_turn';
  }
}

// -----------------------------------------------------------------------------
// Victory / Defeat Evaluation (Elimination & Grail)
// -----------------------------------------------------------------------------

export function evaluateVictory(state: GameState): GameVictoryState | null {
  if (state.victory) return state.victory;

  // 1. Check Grail Victory
  if (state.config.grailVictoryEnabled && state.map.grail.builtInTownId) {
    const grailTown = state.towns[state.map.grail.builtInTownId];
    if (grailTown && grailTown.hasGrail && grailTown.ownerId) {
      const winner = getPlayerById(state, grailTown.ownerId);
      if (winner) {
        return finalizeVictory(state, winner, 'grail');
      }
    }
  }

  // 2. Check Conquest / Elimination Victory
  // First mark any player with 0 towns and 0 alive heroes as eliminated immediately
  for (const p of state.players) {
    if (p.eliminated) continue;
    const hasTown = Object.values(state.towns).some((t) => t.ownerId === p.id);
    const hasHero = Object.values(state.heroes).some((h) => h.ownerId === p.id && h.alive);
    if (!hasTown && !hasHero) {
      p.eliminated = true;
      addLogEntry(state, `${p.name} has no remaining towns or heroes and is defeated!`, 'warning', p.id);
    }
  }

  const remainingTeams = new Set(
    state.players.filter((p) => !p.eliminated).map((p) => p.team),
  );
  if (remainingTeams.size <= 1) {
    const winner =
      state.players.find((p) => !p.eliminated && p.type === 'human') ??
      state.players.find((p) => !p.eliminated) ??
      state.players[0];
    if (winner) {
      return finalizeVictory(state, winner, 'conquest');
    }
  }

  return null;
}

function finalizeVictory(
  state: GameState,
  winner: PlayerState,
  reason: 'conquest' | 'grail',
): GameVictoryState {
  const townsOwned = Object.values(state.towns).filter(
    (t) => t.ownerId === winner.id,
  ).length;
  const grailBuilt = Object.values(state.towns).some(
    (t) => t.ownerId === winner.id && t.hasGrail,
  );
  const allEnemiesDefeated = state.players.every(
    (p) => p.team === winner.team || p.eliminated,
  );

  const scored = calculateHallOfFameScore({
    days: state.date.totalDays,
    townsOwned,
    allEnemiesDefeated,
    grailBuilt,
    difficulty: state.config.difficulty,
  });

  const victory: GameVictoryState = {
    winnerPlayerId: winner.id,
    winnerName: winner.name,
    winnerFaction: winner.faction,
    reason,
    baseScore: scored.baseScore,
    finalScore: scored.finalScore,
    rankCreatureId: scored.rank.creatureId,
    rankTitle: scored.rank.title,
    totalDays: state.date.totalDays,
  };

  state.victory = victory;
  state.turnPhase = 'game_over';

  addLogEntry(
    state,
    `${winner.name} achieved ${reason === 'grail' ? 'Grail' : 'Conquest'} Victory in ${state.date.totalDays} days! Score: ${scored.finalScore} (${scored.rank.title})`,
    'quest',
    winner.id,
  );

  return victory;
}
