import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './ui/ui.css';
import {
  DIFFICULTY_CONFIGS,
  PLAYER_COLOR_HEX,
  RESOURCE_SCARCITY_CONFIGS,
  type AdventureObject,
  type ArtifactSlot,
  type AudioSettings,
  type BuildingId,
  type CreatureId,
  type GameState,
  type HallOfFameEntry,
  type HeroState,
  type HexCoord,
  type LevelUpChoice,
  type MapCoord,
  type MapLayer,
  type MapTile,
  type MusicMood,
  type NewGameConfig,
  type PlayerState,
  type ResourceType,
  type SaveSlotMeta,
  type SecondarySkillId,
  type SfxName,
  type SpellId,
  type TownState,
  type WarMachineType,
} from './core';
import {
  ARTIFACTS,
  CREATURES,
  HEROES,
  SECONDARY_SKILLS,
  SPELLS,
  getFactionBuildings,
} from './data';
import { findPath, updateFogOfWar } from './map';
import {
  buildShip,
  buildStructure,
  buySpellbook,
  buyWarMachine,
  canHeroesTrade,
  canUnitShoot,
  castAdventureSpell,
  completeCombatAndAwardXp,
  confirmHotseatHandoff,
  countPlayerMarketplaces,
  createNewGame,
  deleteSaveSlot,
  digForGrail,
  endTurn,
  equipArtifact,
  evaluateVictory,
  exportSaveJson,
  getCombatAttackHoverPreview,
  getDimensionDoorValidTiles,
  getGuardingMonsterAt,
  getHallOfFame,
  getMapObjectVisitStatus,
  getMarketplaceRate,
  getMonsterGuardZone,
  getReachableHexes,
  getTavernHeroPreview,
  getValidCombatSpellTargets,
  hireHeroAtTavern,
  importSaveJson,
  initiateHeroExchange,
  interactWithObject,
  listSaveSlots,
  loadGameFromSlot,
  moveHeroAlongPath,
  performCombatAction,
  recordVictoryToHallOfFame,
  recruitAllAvailable,
  recruitCreature,
  resolveChestChoice,
  resolveDiplomacyChoice,
  resolveLevelUp,
  runAiTurn,
  saveAutosave,
  saveGameToSlot,
  splitArmyStack,
  stepAutoCombat,
  swapArmySlots,
  swapTownHeroes,
  tradeHeroArmySlot,
  tradeMarketResource,
  transferAllTroopsBetweenHeroes,
  transferHeroArtifact,
  transferTownArmy,
  transformSkeletons,
  unequipArtifact,
  upgradeCreatureInTown,
  type AdventurePrompt,
} from './engine';
import {
  AdventureCanvasController,
  CombatCanvasController,
  TownCanvasController,
  getArtifactIconUrl,
  getBuildingIconUrl,
  getCreaturePortraitUrl,
  getFallbackCreaturePortraitUrl,
  getFallbackHeroPortraitUrl,
  getHeroPortraitUrl,
  getResourceIconUrl,
  getSecondarySkillIconUrl,
  getSpellIconUrl,
  minimapClientToTile,
  renderMinimap,
  type CameraViewport,
  type SpellPreviewSpec,
} from './renderer';
import { audioEngine, ALL_SFX_NAMES } from './audio';
import {
  AdventureHoverTooltipBody,
  AdventureHud,
  CombatOverlay,
  DiplomacyModal,
  FloatingTooltipCard,
  HallOfFameModal,
  HeroModal,
  HeroTradeModal,
  HotseatHandoffModal,
  InfoPromptModal,
  KingdomOverviewModal,
  LevelUpModal,
  ObeliskPuzzleModal,
  PauseMenuModal,
  RightClickInspectTooltip,
  SaveLoadModal,
  SpellbookModal,
  StartScreen,
  TownModal,
  TownPortalModal,
  TreasureChestModal,
  VictoryDefeatModal,
  getSpellMasteryForHero,
  useHotkeys,
  type AiTurnBannerStatus,
  type CombatHoverPreviewState,
  type GuardedByInfo,
  type InspectTooltipData,
  type ObjectVisitStatusInfo,
  type OvernightReportData,
  type OvernightReportItem,
  type TownTabId,
  type UiAssetResolver,
} from './ui';

const VALID_SFX_SET = new Set<string>(ALL_SFX_NAMES);

function playSfxSafe(name?: string | null): void {
  if (!name) return;
  if (VALID_SFX_SET.has(name)) {
    audioEngine.playSfx(name as SfxName);
  }
}

function mapBuildingToTownTab(buildingId: BuildingId): TownTabId {
  if (buildingId.startsWith('mage_guild_')) return 'mage_guild';
  if (buildingId === 'marketplace' || buildingId === 'resource_silo') return 'marketplace';
  if (buildingId === 'tavern') return 'tavern';
  if (buildingId === 'blacksmith') return 'blacksmith';
  if (buildingId === 'shipyard') return 'shipyard';
  if (buildingId === 'skeleton_transformer') return 'transformer';
  if (
    buildingId === 'mystic_pond' ||
    buildingId === 'fountain_of_fortune' ||
    buildingId === 'treasury' ||
    buildingId === 'artifact_merchants' ||
    buildingId === 'library' ||
    buildingId === 'wall_of_knowledge' ||
    buildingId === 'lookout_tower' ||
    buildingId === 'birthing_pools' ||
    buildingId === 'brimstone_stormclouds' ||
    buildingId === 'castle_gate' ||
    buildingId === 'order_of_fire' ||
    buildingId === 'cages' ||
    buildingId === 'stables' ||
    buildingId === 'griffin_bastion' ||
    buildingId === 'brotherhood_of_the_sword' ||
    buildingId === 'lighthouse' ||
    buildingId === 'cover_of_darkness' ||
    buildingId === 'necromancy_amplifier' ||
    buildingId === 'unearthed_graves'
  ) {
    return 'specials';
  }
  if (buildingId.startsWith('dwelling_')) return 'recruit';
  return 'build';
}

interface AdventureHoverState {
  screenX: number;
  screenY: number;
  tile: MapTile;
  object: AdventureObject | null;
  hero: HeroState | null;
  town: TownState | null;
  owner: PlayerState | null;
  visitStatus: ObjectVisitStatusInfo | null;
  guardedBy: GuardedByInfo | null;
  exchangeHint: string | null;
}

const MAP_GRID_STORAGE_KEY = 'chroniclz_map_grid';

function readPersistedMapGrid(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MAP_GRID_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writePersistedMapGrid(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MAP_GRID_STORAGE_KEY, enabled ? '1' : '0');
    }
  } catch {
    // Ignore storage errors in restricted modes
  }
}

export function App(): React.ReactElement {
  // Core GameState (mutable engine state wrapped with revision counter for React sync)
  const gameRef = useRef<GameState | null>(null);
  const [rev, setRev] = useState(0);
  const bump = useCallback(() => setRev((r) => r + 1), []);

  // View / Modal state
  const [currentLayer, setCurrentLayer] = useState<MapLayer>(0);
  const [showAdventureGrid, setShowAdventureGrid] = useState<boolean>(() =>
    readPersistedMapGrid(),
  );
  const [railOpen, setRailOpen] = useState(true);
  const [openTownId, setOpenTownId] = useState<string | null>(null);
  const [townTab, setTownTab] = useState<TownTabId>('build');
  const [townNotice, setTownNotice] = useState<string | null>(null);
  const [openHeroId, setOpenHeroId] = useState<string | null>(null);
  const [tradeState, setTradeState] = useState<{
    heroAId: string;
    heroBId: string;
    sharedSpells: SpellId[];
  } | null>(null);
  const [guardZoneTiles, setGuardZoneTiles] = useState<MapCoord[]>([]);
  const [exchangeHoverHeroId, setExchangeHoverHeroId] = useState<string | null>(null);
  const [pathTriggersCombat, setPathTriggersCombat] = useState(false);
  const pendingExchangeHeroIdRef = useRef<string | null>(null);
  const [spellbookOpen, setSpellbookOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [saveLoadMode, setSaveLoadMode] = useState<'save' | 'load' | null>(null);
  const [hofOpen, setHofOpen] = useState(false);
  const [kingdomOpen, setKingdomOpen] = useState(false);
  const [puzzleOpen, setPuzzleOpen] = useState(false);
  const [townPortalOpen, setTownPortalOpen] = useState(false);
  const [pendingDimensionDoor, setPendingDimensionDoor] = useState(false);
  const [selectedCombatSpellId, setSelectedCombatSpellId] = useState<SpellId | null>(null);
  const [combatToast, setCombatToast] = useState<string | null>(null);
  const [combatHoverPreview, setCombatHoverPreview] =
    useState<CombatHoverPreviewState | null>(null);
  const [adventureHover, setAdventureHover] = useState<AdventureHoverState | null>(null);
  const [activePrompt, setActivePrompt] = useState<AdventurePrompt | null>(null);
  const [pendingLevelUpQueue, setPendingLevelUpQueue] = useState<LevelUpChoice[]>([]);
  const [inspectTooltip, setInspectTooltip] = useState<InspectTooltipData | null>(null);

  // Timers for debounced hovers & transient toasts
  const adventureHoverTimerRef = useRef<number | null>(null);
  const combatToastTimerRef = useRef<number | null>(null);
  const townNoticeTimerRef = useRef<number | null>(null);

  const showCombatToast = useCallback((msg: string) => {
    setCombatToast(msg);
    if (combatToastTimerRef.current !== null) {
      window.clearTimeout(combatToastTimerRef.current);
    }
    combatToastTimerRef.current = window.setTimeout(() => {
      setCombatToast(null);
    }, 2600);
  }, []);

  const showTownNotice = useCallback((msg: string) => {
    setTownNotice(msg);
    if (townNoticeTimerRef.current !== null) {
      window.clearTimeout(townNoticeTimerRef.current);
    }
    townNoticeTimerRef.current = window.setTimeout(() => {
      setTownNotice(null);
    }, 3200);
  }, []);

  const clearAdventureHover = useCallback(() => {
    if (adventureHoverTimerRef.current !== null) {
      window.clearTimeout(adventureHoverTimerRef.current);
      adventureHoverTimerRef.current = null;
    }
    setAdventureHover(null);
    setGuardZoneTiles([]);
    setExchangeHoverHeroId(null);
  }, []);

  const toggleAdventureGrid = useCallback(() => {
    playSfxSafe('click');
    setShowAdventureGrid((prev) => {
      const next = !prev;
      writePersistedMapGrid(next);
      return next;
    });
  }, []);

  const openHeroTrade = useCallback(
    (heroAId: string, heroBId: string) => {
      const st = gameRef.current;
      if (!st) return;
      const res = initiateHeroExchange(st, heroAId, heroBId);
      if (!res.ok) {
        playSfxSafe('error');
        return;
      }
      clearAdventureHover();
      playSfxSafe(res.sharedSpells.length > 0 ? 'spell_buff' : 'click');
      setTradeState({ heroAId, heroBId, sharedSpells: res.sharedSpells });
      bump();
    },
    [bump, clearAdventureHover],
  );

  // Persistence caches
  const [saveSlots, setSaveSlots] = useState<SaveSlotMeta[]>([]);
  const [hofEntries, setHofEntries] = useState<HallOfFameEntry[]>([]);
  const victoryRecordedRef = useRef<string | null>(null);

  // Audio settings state
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() =>
    audioEngine.getSettings(),
  );

  // Pointer position tracking (used for right-click inspect popover placement)
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 300, y: 200 });

  // Canvas Hosts (callback-ref state guarantees mount effects always fire) & PixiJS Controllers
  const [adventureHostEl, setAdventureHostEl] = useState<HTMLDivElement | null>(null);
  const adventureControllerRef = useRef<AdventureCanvasController | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraViewportRef = useRef<CameraViewport | null>(null);

  const [townHostEl, setTownHostEl] = useState<HTMLDivElement | null>(null);
  const townControllerRef = useRef<TownCanvasController | null>(null);

  const [combatHostEl, setCombatHostEl] = useState<HTMLDivElement | null>(null);
  const combatControllerRef = useRef<CombatCanvasController | null>(null);

  const isMovingHeroRef = useRef(false);
  const isRunningAiTurnRef = useRef(false);
  const skipAiAnimRef = useRef(false);
  const [aiTurnStatus, setAiTurnStatus] = useState<AiTurnBannerStatus | null>(null);
  const [overnightReport, setOvernightReport] = useState<OvernightReportData | null>(null);
  const overnightTimerRef = useRef<number | null>(null);
  const pendingOvernightItemsRef = useRef<OvernightReportItem[]>([]);

  const showOvernightReport = useCallback((report: OvernightReportData) => {
    setOvernightReport(report);
    if (overnightTimerRef.current !== null) {
      window.clearTimeout(overnightTimerRef.current);
    }
    overnightTimerRef.current = window.setTimeout(() => {
      setOvernightReport(null);
      overnightTimerRef.current = null;
    }, 9000);
  }, []);

  const dismissOvernightReport = useCallback(() => {
    if (overnightTimerRef.current !== null) {
      window.clearTimeout(overnightTimerRef.current);
      overnightTimerRef.current = null;
    }
    setOvernightReport(null);
  }, []);

  const handleSkipAiTurn = useCallback(() => {
    skipAiAnimRef.current = true;
    setAiTurnStatus((prev) => (prev ? { ...prev, isSkipping: true } : null));
  }, []);

  // Memoized HD Illustrated + Procedural Fallback Asset URL Resolver
  const assets: UiAssetResolver = useMemo(
    () => ({
      getCreaturePortraitUrl: (creatureId) => getCreaturePortraitUrl(creatureId),
      getCreatureFallbackUrl: (creatureId) => getFallbackCreaturePortraitUrl(creatureId),
      getHeroPortraitUrl: (templateId, faction) => {
        const tpl = HEROES[templateId];
        return getHeroPortraitUrl(templateId, faction, tpl?.portraitPalette);
      },
      getHeroFallbackUrl: (templateId, faction) => {
        const tpl = HEROES[templateId];
        return getFallbackHeroPortraitUrl(templateId, faction, tpl?.portraitPalette);
      },
      getArtifactIconUrl: (artifactId) => {
        const art = ARTIFACTS[artifactId];
        return getArtifactIconUrl(artifactId, art?.slotType, art?.rarity);
      },
      getSpellIconUrl: (spellId) => {
        const sp = SPELLS[spellId as SpellId];
        return getSpellIconUrl(spellId as SpellId, sp?.school);
      },
      getBuildingIconUrl: (buildingId, faction) =>
        getBuildingIconUrl(buildingId as BuildingId, faction),
      getSecondarySkillIconUrl: (skillId, level) =>
        getSecondarySkillIconUrl(skillId, level),
      getResourceIconUrl: (resource) => getResourceIconUrl(resource),
    }),
    [],
  );

  // Snapshot for current render
  const game = gameRef.current;
  const currentPlayer = game
    ? game.players[game.currentPlayerIndex] ?? game.players[0]
    : null;
  const activeHero =
    game && game.activeHeroId ? game.heroes[game.activeHeroId] ?? null : null;
  const openTown = game && openTownId ? game.towns[openTownId] ?? null : null;
  const openHero = game && openHeroId ? game.heroes[openHeroId] ?? null : null;
  const combat = game?.combat ?? null;

  // Refresh saved slots & Hall of Fame on mount
  const refreshPersistence = useCallback(async () => {
    try {
      const [slots, hof] = await Promise.all([listSaveSlots(), getHallOfFame()]);
      setSaveSlots(slots);
      setHofEntries(hof);
    } catch {
      // Safe fallback in restricted environments
    }
  }, []);

  useEffect(() => {
    void refreshPersistence();
  }, [refreshPersistence]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (adventureHoverTimerRef.current !== null) {
        window.clearTimeout(adventureHoverTimerRef.current);
      }
      if (combatToastTimerRef.current !== null) {
        window.clearTimeout(combatToastTimerRef.current);
      }
      if (townNoticeTimerRef.current !== null) {
        window.clearTimeout(townNoticeTimerRef.current);
      }
      if (overnightTimerRef.current !== null) {
        window.clearTimeout(overnightTimerRef.current);
      }
    };
  }, []);

  // Track pointer position globally & unlock Web Audio on first user gesture
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      pointerPosRef.current = { x: e.clientX, y: e.clientY };
    };
    const onFirstGesture = () => {
      void audioEngine.unlock();
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('click', onFirstGesture, { once: true, capture: true, passive: true });
    window.addEventListener('touchend', onFirstGesture, { once: true, capture: true, passive: true });
    window.addEventListener('pointerup', onFirstGesture, { once: true, capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { once: true, capture: true, passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('click', onFirstGesture, { capture: true });
      window.removeEventListener('touchend', onFirstGesture, { capture: true });
      window.removeEventListener('pointerup', onFirstGesture, { capture: true });
      window.removeEventListener('keydown', onFirstGesture, { capture: true });
    };
  }, []);

  // Audio Mood synchronization across Menu / Adventure / Town / Combat / Victory / Defeat
  useEffect(() => {
    let mood: MusicMood = 'menu';
    if (game) {
      if (game.victory) {
        const winner = game.players.find((p) => p.id === game.victory?.winnerPlayerId);
        mood = winner?.type === 'human' ? 'victory' : 'defeat';
      } else if (game.combat) {
        const attacker = game.players.find((p) => p.id === game.combat?.attackerPlayerId);
        const f = attacker?.faction ?? currentPlayer?.faction ?? 'castle';
        mood = f === 'necropolis' || f === 'inferno' ? 'combat_necropolis' : 'combat_castle';
      } else if (openTown) {
        mood =
          openTown.faction === 'necropolis'
            ? 'town_necropolis'
            : openTown.faction === 'rampart'
              ? 'town_rampart'
              : openTown.faction === 'tower'
                ? 'town_tower'
                : openTown.faction === 'inferno'
                  ? 'town_inferno'
                  : 'town_castle';
      } else {
        const f = currentPlayer?.faction ?? 'castle';
        mood = f === 'necropolis' || f === 'inferno' ? 'adventure_necropolis' : 'adventure_castle';
      }
    }
    audioEngine.setMood(mood);
  }, [game, game?.victory, game?.combat, openTown, currentPlayer?.faction, rev]);

  // Record Victory into Hall of Fame once per game victory
  useEffect(() => {
    if (!game?.victory) return;
    const key = `${game.id}_${game.victory.totalDays}_${game.victory.winnerPlayerId}`;
    if (victoryRecordedRef.current === key) return;
    victoryRecordedRef.current = key;
    void recordVictoryToHallOfFame(game).then(() => refreshPersistence());
  }, [game, game?.victory, refreshPersistence, rev]);

  const handleUpdateAudio = useCallback((partial: Partial<AudioSettings>) => {
    const updated = audioEngine.updateSettings(partial);
    setAudioSettings({ ...updated });
  }, []);

  const handleToggleMute = useCallback(() => {
    const curr = audioEngine.getSettings();
    const updated = audioEngine.updateSettings({ muted: !curr.muted });
    setAudioSettings({ ...updated });
  }, []);

  // Helper: sync AdventureCanvas & Minimap (including Dimension Door highlights!)
  const syncAdventureViews = useCallback(
    (state: GameState, layerOverride?: MapLayer) => {
      const layer = layerOverride ?? currentLayer;
      const activeP = state.players[state.currentPlayerIndex] ?? state.players[0];
      const viewer =
        activeP?.type === 'ai'
          ? state.players.find((p) => p.type === 'human' && !p.eliminated) ?? activeP
          : activeP;
      const hero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
      const plannedPath =
        hero && hero.alive && hero.ownerId === viewer?.id ? hero.plannedPath ?? [] : [];
      const dimensionDoorTiles =
        pendingDimensionDoor && hero && hero.alive && hero.ownerId === viewer?.id
          ? getDimensionDoorValidTiles(state, hero.id)
          : [];

      if (adventureControllerRef.current) {
        adventureControllerRef.current.updateState(state, {
          activeLayer: layer,
          viewerPlayerId: viewer?.id,
          plannedPath,
          dimensionDoorTiles,
          showGrid: showAdventureGrid,
          guardZoneTiles,
          pathTriggersCombat: plannedPath.length > 0 && pathTriggersCombat,
          exchangeTargetHeroId: exchangeHoverHeroId,
        });
      }
      if (minimapCanvasRef.current) {
        renderMinimap(minimapCanvasRef.current, state, {
          layer,
          viewerPlayerId: viewer?.id,
          viewport:
            cameraViewportRef.current ??
            adventureControllerRef.current?.getViewport() ??
            null,
        });
      }
    },
    [
      currentLayer,
      pendingDimensionDoor,
      showAdventureGrid,
      guardZoneTiles,
      pathTriggersCombat,
      exchangeHoverHeroId,
    ],
  );

  // Helper: enqueue multi-level choices cleanly without dropping any sequential level-ups
  const enqueueLevelUpChoices = useCallback(
    (state: GameState, initialChoices: LevelUpChoice[] = []) => {
      const humanIds = new Set(
        state.players.filter((p) => p.type === 'human' && !p.eliminated).map((p) => p.id),
      );
      const queue: LevelUpChoice[] = [];
      const seen = new Set<string>();

      const pushUnique = (choice: LevelUpChoice) => {
        const h = state.heroes[choice.heroId];
        if (!h || !h.alive || !humanIds.has(h.ownerId)) return;
        const key = `${choice.heroId}:${choice.newLevel}`;
        if (!seen.has(key)) {
          seen.add(key);
          queue.push(choice);
        }
      };

      for (const c of initialChoices) {
        pushUnique(c);
      }
      const cp = state.players[state.currentPlayerIndex];
      if (cp && cp.type === 'human') {
        for (const hid of cp.heroIds) {
          const h = state.heroes[hid];
          if (h && h.alive && h.pendingLevelUps) {
            for (const c of h.pendingLevelUps) pushUnique(c);
          }
        }
      }
      for (const p of state.players) {
        if (p.type !== 'human' || p.eliminated) continue;
        for (const hid of p.heroIds) {
          const h = state.heroes[hid];
          if (h && h.alive && h.pendingLevelUps) {
            for (const c of h.pendingLevelUps) pushUnique(c);
          }
        }
      }

      if (queue.length > 0) {
        setPendingLevelUpQueue((prev) => {
          const merged = [...prev];
          const existingKeys = new Set(prev.map((c) => `${c.heroId}:${c.newLevel}`));
          for (const c of queue) {
            const k = `${c.heroId}:${c.newLevel}`;
            if (!existingKeys.has(k)) {
              existingKeys.add(k);
              merged.push(c);
            }
          }
          return merged;
        });
        playSfxSafe('level_up');
      }
    },
    [],
  );

  // Helper: inspect any pending level ups for current human player
  const checkPendingLevelUps = useCallback(
    (state: GameState) => {
      const cp = state.players[state.currentPlayerIndex];
      if (!cp || cp.type !== 'human') return;
      const pending: LevelUpChoice[] = [];
      for (const hid of cp.heroIds) {
        const h = state.heroes[hid];
        if (h && h.alive && h.pendingLevelUps && h.pendingLevelUps.length > 0) {
          pending.push(...h.pendingLevelUps);
        }
      }
      if (pending.length > 0) {
        enqueueLevelUpChoices(state, pending);
      }
    },
    [enqueueLevelUpChoices],
  );

  // Handle adventure prompt returned by engine
  const handleAdventurePrompt = useCallback(
    (state: GameState, prompt?: AdventurePrompt) => {
      if (!prompt) {
        checkPendingLevelUps(state);
        return;
      }
      if (prompt.kind === 'enter_town') {
        clearAdventureHover();
        setOpenTownId(prompt.townId);
        setTownTab('build');
        return;
      }
      if (prompt.kind === 'level_up') {
        const heroChoices = state.heroes[prompt.choice.heroId]?.pendingLevelUps;
        enqueueLevelUpChoices(
          state,
          heroChoices && heroChoices.length > 0 ? heroChoices : [prompt.choice],
        );
        setActivePrompt(null);
        return;
      }
      setActivePrompt(prompt);
    },
    [checkPendingLevelUps, clearAdventureHover, enqueueLevelUpChoices],
  );

  // Move active hero along its plotted plannedPath with animation
  const handleMoveActiveHero = useCallback(async () => {
    const state = gameRef.current;
    if (!state || isMovingHeroRef.current || state.combat || state.turnPhase !== 'player_turn') {
      return;
    }
    const hero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
    if (!hero || !hero.alive || !hero.plannedPath || hero.plannedPath.length === 0) {
      return;
    }

    isMovingHeroRef.current = true;
    setInspectTooltip(null);
    clearAdventureHover();
    const startCoord = { ...hero.coord };
    const prevPlanned = [...hero.plannedPath];

    try {
      const res = moveHeroAlongPath(state, hero.id);
      playSfxSafe(res.sfx ?? (res.stepsMoved > 0 ? 'horse_step' : 'error'));

      // Hold newly triggered combat until adventure movement animation finishes
      // so CombatOverlay mounts cleanly in one atomic transition.
      const deferredCombat = res.combatStarted ? state.combat : null;
      if (deferredCombat) {
        state.combat = null;
      }

      // Animate visual hero path on AdventureCanvas if steps moved on same layer
      if (
        res.stepsMoved > 0 &&
        adventureControllerRef.current &&
        hero.coord.layer === startCoord.layer
      ) {
        const animCoords: MapCoord[] = [
          startCoord,
          ...prevPlanned
            .slice(0, res.stepsMoved)
            .filter((c) => c.layer === startCoord.layer),
        ];
        if (animCoords.length >= 2) {
          await adventureControllerRef.current.animateHeroMove(
            hero.id,
            animCoords,
            105,
          );
        }
      }

      if (deferredCombat) {
        state.combat = deferredCombat;
      }

      // Switch visible layer if hero traversed a Subterranean Gate
      if (hero.coord.layer !== currentLayer) {
        setCurrentLayer(hero.coord.layer);
        adventureControllerRef.current?.setLayer(hero.coord.layer);
      }

      adventureControllerRef.current?.centerOnTile(hero.coord.x, hero.coord.y, false);

      if (res.combatStarted) {
        playSfxSafe('combat_start');
        setSelectedCombatSpellId(null);
        setCombatHoverPreview(null);
        setPathTriggersCombat(false);
        pendingExchangeHeroIdRef.current = null;
      } else {
        if (!hero.plannedPath || hero.plannedPath.length === 0) {
          setPathTriggersCombat(false);
        }
        if (res.message && res.stepsMoved > 0) {
          adventureControllerRef.current?.showFloatingText(hero.coord, res.message);
        }
        // Automatically open Hero Trade Modal upon arriving adjacent to target ally!
        const targetExchangeId = pendingExchangeHeroIdRef.current;
        if (targetExchangeId && canHeroesTrade(state, hero.id, targetExchangeId)) {
          pendingExchangeHeroIdRef.current = null;
          openHeroTrade(hero.id, targetExchangeId);
          return;
        }
      }

      handleAdventurePrompt(state, res.prompt);
      evaluateVictory(state);
      bump();
    } finally {
      isMovingHeroRef.current = false;
    }
  }, [bump, clearAdventureHover, currentLayer, handleAdventurePrompt, openHeroTrade]);

  // Ref for latest Adventure Map tile hover handler (220ms non-intrusive tooltip)
  const tileHoverHandlerRef = useRef<
    (coord: MapCoord | null, screenX: number, screenY: number) => void
  >(() => {});
  tileHoverHandlerRef.current = (coord, screenX, screenY) => {
    if (adventureHoverTimerRef.current !== null) {
      window.clearTimeout(adventureHoverTimerRef.current);
      adventureHoverTimerRef.current = null;
    }

    const state = gameRef.current;
    if (
      !coord ||
      !state ||
      state.combat ||
      openTownId ||
      openHeroId ||
      tradeState ||
      spellbookOpen ||
      pauseOpen ||
      kingdomOpen ||
      puzzleOpen ||
      inspectTooltip ||
      isMovingHeroRef.current
    ) {
      setAdventureHover(null);
      setGuardZoneTiles([]);
      setExchangeHoverHeroId(null);
      return;
    }

    const cp = state.players[state.currentPlayerIndex];
    if (!cp || cp.type !== 'human') {
      setAdventureHover(null);
      setGuardZoneTiles([]);
      setExchangeHoverHeroId(null);
      return;
    }

    const tile = state.map.layers[coord.layer]?.[coord.y]?.[coord.x];
    if (!tile) {
      setAdventureHover(null);
      setGuardZoneTiles([]);
      setExchangeHoverHeroId(null);
      return;
    }

    const fogIdx = coord.y * state.map.width + coord.x;
    const fogState = cp.visibility[coord.layer]?.[fogIdx] ?? 0;
    if (fogState === 0) {
      setAdventureHover(null);
      setGuardZoneTiles([]);
      setExchangeHoverHeroId(null);
      return;
    }

    const activeH = state.activeHeroId ? state.heroes[state.activeHeroId] ?? null : null;
    const obj = tile.objectId ? state.map.objects[tile.objectId] ?? null : null;
    const heroOnTile =
      Object.values(state.heroes).find(
        (h) =>
          h.alive &&
          !h.garrisonedTownId &&
          h.coord.layer === coord.layer &&
          h.coord.x === coord.x &&
          h.coord.y === coord.y,
      ) ?? null;
    const townOnTile =
      obj?.type === 'town' && obj.data.townId
        ? state.towns[obj.data.townId] ?? null
        : Object.values(state.towns).find(
            (t) =>
              t.coord.layer === coord.layer &&
              t.coord.x === coord.x &&
              t.coord.y === coord.y,
          ) ?? null;
    const ownerId = heroOnTile?.ownerId ?? townOnTile?.ownerId ?? obj?.ownerId ?? null;
    const owner = ownerId ? state.players.find((p) => p.id === ownerId) ?? null : null;

    // 3x3 Monster ZoC Guard Zone highlight
    const guardObj =
      obj?.type === 'neutral_stack' && !obj.consumed
        ? obj
        : getGuardingMonsterAt(state, coord);
    setGuardZoneTiles(guardObj ? getMonsterGuardZone(state, guardObj) : []);
    const guardedBy: GuardedByInfo | null =
      guardObj && guardObj.data.creatureId && obj?.id !== guardObj.id
        ? {
            creatureId: guardObj.data.creatureId,
            count: guardObj.data.stackCount ?? 1,
          }
        : null;

    // Friendly Hero Exchange hover highlight
    const isOtherFriendlyHero = Boolean(
      heroOnTile &&
        heroOnTile.ownerId === cp.id &&
        activeH &&
        heroOnTile.id !== activeH.id,
    );
    setExchangeHoverHeroId(isOtherFriendlyHero && heroOnTile ? heroOnTile.id : null);
    const exchangeHint =
      isOtherFriendlyHero && heroOnTile && activeH
        ? canHeroesTrade(state, activeH.id, heroOnTile.id)
          ? `Click to trade with ${heroOnTile.name}`
          : `Click to walk & trade with ${heroOnTile.name}`
        : null;

    const visitStatus: ObjectVisitStatusInfo | null =
      obj && obj.type !== 'neutral_stack' && obj.type !== 'town'
        ? getMapObjectVisitStatus(state, obj, activeH)
        : null;

    adventureHoverTimerRef.current = window.setTimeout(() => {
      setAdventureHover({
        screenX,
        screenY,
        tile,
        object: obj,
        hero: heroOnTile,
        town: townOnTile,
        owner,
        visitStatus,
        guardedBy,
        exchangeHint,
      });
    }, 220);
  };

  // Ref for latest tile click handler (avoid remounting PixiJS when state updates)
  const tileClickHandlerRef = useRef<(coord: MapCoord, button: 'left' | 'right') => void>(() => {});
  tileClickHandlerRef.current = (coord: MapCoord, button: 'left' | 'right') => {
    const state = gameRef.current;
    if (!state || state.combat || state.turnPhase !== 'player_turn') return;
    const cp = state.players[state.currentPlayerIndex];
    if (!cp || cp.type !== 'human') return;

    const tile = state.map.layers[coord.layer]?.[coord.y]?.[coord.x];
    if (!tile) return;

    clearAdventureHover();

    if (button === 'right') {
      const fogIdx = coord.y * state.map.width + coord.x;
      const fogState = cp.visibility[coord.layer]?.[fogIdx] ?? 0;
      const obj = tile.objectId ? state.map.objects[tile.objectId] ?? null : null;
      const heroOnTile =
        Object.values(state.heroes).find(
          (h) =>
            h.alive &&
            !h.garrisonedTownId &&
            h.coord.layer === coord.layer &&
            h.coord.x === coord.x &&
            h.coord.y === coord.y,
        ) ?? null;
      const townOnTile =
        obj?.type === 'town' && obj.data.townId
          ? state.towns[obj.data.townId] ?? null
          : Object.values(state.towns).find(
              (t) =>
                t.coord.layer === coord.layer &&
                t.coord.x === coord.x &&
                t.coord.y === coord.y,
            ) ?? null;
      const ownerId = heroOnTile?.ownerId ?? townOnTile?.ownerId ?? obj?.ownerId ?? null;
      const owner = ownerId ? state.players.find((p) => p.id === ownerId) ?? null : null;

      const activeH = state.activeHeroId ? state.heroes[state.activeHeroId] ?? null : null;
      const guardObj = getGuardingMonsterAt(state, coord);
      const guardedBy: GuardedByInfo | null =
        guardObj && guardObj.data.creatureId && obj?.id !== guardObj.id
          ? {
              creatureId: guardObj.data.creatureId,
              count: guardObj.data.stackCount ?? 1,
            }
          : null;
      const visitStatus: ObjectVisitStatusInfo | null =
        obj && obj.type !== 'neutral_stack' && obj.type !== 'town'
          ? getMapObjectVisitStatus(state, obj, activeH)
          : null;

      setInspectTooltip({
        screenX: pointerPosRef.current.x,
        screenY: pointerPosRef.current.y,
        tile,
        object: obj,
        hero: heroOnTile,
        town: townOnTile,
        owner,
        visitStatus,
        guardedBy,
        fogState,
      });
      return;
    }

    // Left click dismisses tooltip
    setInspectTooltip(null);

    // If casting Dimension Door adventure spell, teleport to clicked tile!
    if (pendingDimensionDoor && state.activeHeroId) {
      const res = castAdventureSpell(state, state.activeHeroId, 'dimension_door', {
        targetCoord: coord,
      });
      playSfxSafe(res.sfx ?? (res.ok ? 'portal' : 'error'));
      setPendingDimensionDoor(false);
      if (res.ok) {
        adventureControllerRef.current?.centerOnTile(coord.x, coord.y, false);
        adventureControllerRef.current?.showFloatingText(coord, 'Dimension Door!', '#93c5fd');
      } else {
        setActivePrompt({ kind: 'info', title: 'Dimension Door', message: res.message });
      }
      bump();
      return;
    }

    // Clicking another friendly hero on the map -> Trade immediately if adjacent, or plot/walk adjacent to trade!
    const clickedFriendlyHero = Object.values(state.heroes).find(
      (h) =>
        h.alive &&
        !h.garrisonedTownId &&
        h.ownerId === cp.id &&
        h.coord.layer === coord.layer &&
        h.coord.x === coord.x &&
        h.coord.y === coord.y,
    );
    const activeH = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
    if (clickedFriendlyHero && activeH && clickedFriendlyHero.id !== activeH.id) {
      if (canHeroesTrade(state, activeH.id, clickedFriendlyHero.id)) {
        pendingExchangeHeroIdRef.current = null;
        openHeroTrade(activeH.id, clickedFriendlyHero.id);
        return;
      }
      // If we already plotted a path to trade with this hero, walk now!
      if (
        pendingExchangeHeroIdRef.current === clickedFriendlyHero.id &&
        activeH.plannedPath &&
        activeH.plannedPath.length > 0
      ) {
        void handleMoveActiveHero();
        return;
      }
      const res = findPath(state, activeH, clickedFriendlyHero.coord);
      if (res.reachable && res.coords.length > 0) {
        activeH.plannedPath = res.coords;
        pendingExchangeHeroIdRef.current = res.exchangeWithHeroId ?? clickedFriendlyHero.id;
        setPathTriggersCombat(Boolean(res.triggersCombat));
        playSfxSafe('path_plot');
        bump();
      } else {
        activeH.plannedPath = [];
        pendingExchangeHeroIdRef.current = null;
        setPathTriggersCombat(false);
        playSfxSafe('error');
        bump();
      }
      return;
    }
    if (clickedFriendlyHero && !activeH) {
      state.activeHeroId = clickedFriendlyHero.id;
      playSfxSafe('click');
      bump();
      return;
    }

    // Clicking own town opens town screen if hero is already there or no active hero
    const clickedOwnedTown = Object.values(state.towns).find(
      (t) =>
        t.ownerId === cp.id &&
        t.coord.layer === coord.layer &&
        Math.abs(t.coord.x - coord.x) <= 1 &&
        Math.abs(t.coord.y - coord.y) <= 1 &&
        (tile.objectId === t.id ||
          (t.coord.x === coord.x && t.coord.y === coord.y)),
    );
    const hero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
    if (
      clickedOwnedTown &&
      (!hero ||
        (hero.coord.x === clickedOwnedTown.coord.x &&
          hero.coord.y === clickedOwnedTown.coord.y &&
          hero.coord.layer === clickedOwnedTown.coord.layer))
    ) {
      state.activeTownId = clickedOwnedTown.id;
      setOpenTownId(clickedOwnedTown.id);
      setTownTab('build');
      playSfxSafe('click');
      bump();
      return;
    }

    if (!hero || !hero.alive) return;

    // Clicking the hero's own tile revisits object under hero
    if (
      hero.coord.layer === coord.layer &&
      hero.coord.x === coord.x &&
      hero.coord.y === coord.y
    ) {
      if (tile.objectId && state.map.objects[tile.objectId]) {
        const res = interactWithObject(state, hero, state.map.objects[tile.objectId]);
        playSfxSafe(res.sfx);
        handleAdventurePrompt(state, res.prompt);
        bump();
      }
      return;
    }

    // Classic HoMM III: if clicking same destination as current planned path -> move!
    const existingPath = hero.plannedPath ?? [];
    const lastStep = existingPath[existingPath.length - 1];
    if (
      lastStep &&
      lastStep.layer === coord.layer &&
      lastStep.x === coord.x &&
      lastStep.y === coord.y
    ) {
      void handleMoveActiveHero();
      return;
    }

    // Otherwise plot new A* path
    pendingExchangeHeroIdRef.current = null;
    const result = findPath(state, hero, coord);
    if (result.reachable && result.coords.length > 0) {
      hero.plannedPath = result.coords;
      setPathTriggersCombat(Boolean(result.triggersCombat));
      playSfxSafe('path_plot');
      bump();
    } else {
      hero.plannedPath = [];
      setPathTriggersCombat(false);
      playSfxSafe('error');
      bump();
    }
  };

  // Mount AdventureCanvasController whenever a game is active & host mounts
  const hasGame = Boolean(game);
  useEffect(() => {
    if (!hasGame || !adventureHostEl) return;

    const controller = new AdventureCanvasController({
      onTileClick: (coord, button) => tileClickHandlerRef.current(coord, button),
      onTileHover: (coord, screenX, screenY) =>
        tileHoverHandlerRef.current(coord, screenX, screenY),
      onCameraChange: (vp) => {
        cameraViewportRef.current = vp;
        const st = gameRef.current;
        if (st && minimapCanvasRef.current) {
          const viewer = st.players[st.currentPlayerIndex] ?? st.players[0];
          renderMinimap(minimapCanvasRef.current, st, {
            layer: vp.layer,
            viewerPlayerId: viewer?.id,
            viewport: vp,
          });
        }
      },
    });
    adventureControllerRef.current = controller;

    let cancelled = false;
    void controller
      .mount(adventureHostEl)
      .then(() => {
        if (cancelled) return;
        const st = gameRef.current;
        if (!st) return;
        const activeH = st.activeHeroId ? st.heroes[st.activeHeroId] : null;
        const activeT = st.activeTownId ? st.towns[st.activeTownId] : null;
        const startCoord = activeH?.coord ?? activeT?.coord ?? { x: 8, y: 8, layer: 0 as MapLayer };
        setCurrentLayer(startCoord.layer);
        controller.setLayer(startCoord.layer);
        syncAdventureViews(st, startCoord.layer);
        controller.centerOnTile(startCoord.x, startCoord.y, true);
      })
      .catch((err) => {
        console.error('[AdventureCanvas] mount failed:', err);
      });

    return () => {
      cancelled = true;
      controller.destroy();
      if (adventureControllerRef.current === controller) {
        adventureControllerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasGame, adventureHostEl]);

  // Sync AdventureCanvas & Minimap on state/layer/DimensionDoor/Grid/Hover revisions
  useEffect(() => {
    if (!game) return;
    syncAdventureViews(game, currentLayer);
  }, [
    game,
    rev,
    currentLayer,
    pendingDimensionDoor,
    showAdventureGrid,
    guardZoneTiles,
    pathTriggersCombat,
    exchangeHoverHeroId,
    syncAdventureViews,
  ]);

  // Mount TownCanvasController when TownModal is open & host mounts
  useEffect(() => {
    if (!openTownId || !townHostEl || !gameRef.current) return;
    const controller = new TownCanvasController({
      onBuildingClick: (buildingId) => {
        playSfxSafe('click');
        setTownTab(mapBuildingToTownTab(buildingId));
      },
    });
    townControllerRef.current = controller;

    let cancelled = false;
    void controller
      .mount(townHostEl)
      .then(() => {
        if (cancelled) return;
        const town = gameRef.current?.towns[openTownId];
        if (town) controller.updateTown(town);
      })
      .catch((err) => {
        console.error('[TownCanvas] mount failed:', err);
      });

    return () => {
      cancelled = true;
      controller.destroy();
      if (townControllerRef.current === controller) {
        townControllerRef.current = null;
      }
    };
  }, [openTownId, townHostEl]);

  // Keep TownCanvas updated when structures are built
  useEffect(() => {
    if (openTown && townControllerRef.current) {
      townControllerRef.current.updateTown(openTown);
    }
  }, [openTown, rev]);

  // Determine if human controls current combat unit
  const isHumanCombatTurn = useMemo(() => {
    if (!game || !combat || combat.phase !== 'active') return false;
    const unit = combat.units.find((u) => u.id === combat.activeUnitId);
    if (!unit) return false;
    const sidePlayerId =
      unit.side === 'attacker' ? combat.attackerPlayerId : combat.defenderPlayerId;
    if (!sidePlayerId) return false;
    const p = game.players.find((pl) => pl.id === sidePlayerId);
    return p?.type === 'human';
  }, [game, combat, rev]);

  // Combat hex hover handler ref (live damage/kill/retaliation + unit status preview)
  const combatHoverHandlerRef = useRef<
    (
      hex: HexCoord | null,
      attackFromHex?: HexCoord,
      targetUnitId?: string,
      screenX?: number,
      screenY?: number,
    ) => void
  >(() => {});
  combatHoverHandlerRef.current = (hex, attackFromHex, targetUnitId, screenX, screenY) => {
    const state = gameRef.current;
    if (!hex || !state || !state.combat || state.combat.phase !== 'active') {
      setCombatHoverPreview(null);
      return;
    }

    const c = state.combat;
    const hoveredUnit =
      (targetUnitId ? c.units.find((u) => u.id === targetUnitId && u.count > 0) : null) ??
      c.units.find(
        (u) =>
          u.count > 0 &&
          ((u.hex.col === hex.col && u.hex.row === hex.row) ||
            (u.tailHex && u.tailHex.col === hex.col && u.tailHex.row === hex.row)),
      ) ??
      null;

    if (!hoveredUnit) {
      setCombatHoverPreview(null);
      return;
    }

    const activeUnit = c.units.find((u) => u.id === c.activeUnitId);
    let attackPreview = null;
    if (
      isHumanCombatTurn &&
      !c.autoCombat &&
      !selectedCombatSpellId &&
      activeUnit &&
      activeUnit.side !== hoveredUnit.side
    ) {
      const shooterReady = canUnitShoot(c, activeUnit);
      if (shooterReady || attackFromHex) {
        attackPreview = getCombatAttackHoverPreview(
          state,
          c,
          activeUnit.id,
          hoveredUnit.id,
          attackFromHex,
        );
      }
    }

    setCombatHoverPreview({
      screenX: screenX ?? pointerPosRef.current.x,
      screenY: screenY ?? pointerPosRef.current.y,
      unit: hoveredUnit,
      attackPreview,
    });
  };

  // Combat hex click handler ref
  const combatClickHandlerRef = useRef<
    (hex: HexCoord, attackFromHex?: HexCoord, targetUnitId?: string) => void
  >(() => {});
  combatClickHandlerRef.current = (hex, attackFromHex, targetUnitId) => {
    const state = gameRef.current;
    if (!state || !state.combat || state.combat.phase !== 'active' || state.combat.autoCombat) {
      return;
    }
    if (!isHumanCombatTurn) return;

    const c = state.combat;
    const activeUnit = c.units.find((u) => u.id === c.activeUnitId);
    if (!activeUnit) return;

    // 1. Casting armed spell (engine preserves mana & cast if invalid target!)
    if (selectedCombatSpellId) {
      const res = performCombatAction(state, {
        type: 'cast_spell',
        spellId: selectedCombatSpellId,
        targetHex: hex,
        targetUnitId,
      });
      playSfxSafe(res.sfx ?? (res.ok ? 'spell_cast' : 'error'));
      if (res.ok) {
        void combatControllerRef.current?.animateSpellCast(
          selectedCombatSpellId,
          [hex],
          activeUnit.side,
        );
        setSelectedCombatSpellId(null);
        setCombatToast(null);
        bump();
      } else {
        showCombatToast(res.message || 'Invalid spell target — choose a highlighted target.');
      }
      return;
    }

    // 2. Attacking an enemy unit
    if (targetUnitId) {
      const target = c.units.find((u) => u.id === targetUnitId);
      if (target && target.side !== activeUnit.side && target.count > 0) {
        const shooterReady = canUnitShoot(c, activeUnit);
        const beforeCount = target.count;
        const actionType = shooterReady ? 'ranged_attack' : 'melee_attack';
        const res = performCombatAction(state, {
          type: actionType,
          unitId: activeUnit.id,
          targetUnitId: target.id,
          targetHex: hex,
          attackFromHex,
        });
        playSfxSafe(res.sfx ?? (shooterReady ? 'arrow_shoot' : 'sword_hit'));
        if (res.ok) {
          const kills = Math.max(0, beforeCount - target.count);
          if (kills > 0) {
            combatControllerRef.current?.showFloatingDamage(
              target.hex,
              `-${kills}`,
              '#f87171',
            );
          }
          if (res.ended) {
            playSfxSafe(res.outcome?.winner === 'attacker' ? 'combat_win' : 'combat_lose');
            setCombatHoverPreview(null);
          }
          bump();
        }
        return;
      }
    }

    // 3. Moving to a reachable hex
    const res = performCombatAction(state, {
      type: 'move',
      unitId: activeUnit.id,
      targetHex: hex,
    });
    if (res.ok) {
      playSfxSafe(res.sfx ?? 'horse_step');
      bump();
    }
  };

  // Mount CombatCanvasController when combat starts & host mounts
  const combatId = combat?.id ?? null;
  useEffect(() => {
    if (!combatId || !combatHostEl || !gameRef.current?.combat) return;
    const controller = new CombatCanvasController({
      onHexClick: (hex, attackFromHex, targetUnitId) =>
        combatClickHandlerRef.current(hex, attackFromHex, targetUnitId),
      onHexHover: (hex, attackFromHex, targetUnitId, screenX, screenY) =>
        combatHoverHandlerRef.current(hex, attackFromHex, targetUnitId, screenX, screenY),
    });
    combatControllerRef.current = controller;

    let cancelled = false;
    void controller
      .mount(combatHostEl)
      .then(() => {
        if (cancelled || !gameRef.current?.combat) return;
        const st = gameRef.current;
        const c = st.combat!;
        const active = c.units.find((u) => u.id === c.activeUnitId);
        const sidePlayerId = active
          ? active.side === 'attacker'
            ? c.attackerPlayerId
            : c.defenderPlayerId
          : null;
        const humanActive = Boolean(
          sidePlayerId &&
            st.players.find((pl) => pl.id === sidePlayerId)?.type === 'human',
        );
        controller.updateState(c, {
          reachableHexes:
            humanActive && !c.autoCombat && active
              ? getReachableHexes(st, c, active.id)
              : [],
          activeUnitCanShoot: active ? canUnitShoot(c, active) : false,
        });
      })
      .catch((err) => {
        console.error('[CombatCanvas] mount failed:', err);
      });

    return () => {
      cancelled = true;
      controller.destroy();
      if (combatControllerRef.current === controller) {
        combatControllerRef.current = null;
      }
    };
  }, [combatId, combatHostEl]);

  // Keep CombatCanvas synced with combat state, reachable hexes, & spell target highlights
  useEffect(() => {
    if (!game || !combat || !combatControllerRef.current) return;
    const active = combat.units.find((u) => u.id === combat.activeUnitId);
    const reachable =
      isHumanCombatTurn && !combat.autoCombat && active && !selectedCombatSpellId
        ? getReachableHexes(game, combat, active.id)
        : [];
    const activeSide = active?.side ?? 'attacker';
    const activeHeroForSpell =
      activeSide === 'attacker'
        ? combat.attackerHeroId
          ? game.heroes[combat.attackerHeroId]
          : null
        : combat.defenderHeroId
          ? game.heroes[combat.defenderHeroId]
          : null;
    const spellDef = selectedCombatSpellId ? SPELLS[selectedCombatSpellId] : null;
    const spellTargets = selectedCombatSpellId
      ? getValidCombatSpellTargets(game, combat, activeSide, selectedCombatSpellId)
      : null;
    const spellPreview: SpellPreviewSpec | null = spellDef
      ? {
          spellId: spellDef.id,
          targetType: spellDef.targetType,
          aoeRadius:
            spellTargets?.aoeRadius ??
            spellDef.scaling[getSpellMasteryForHero(activeHeroForSpell, spellDef)]
              .aoeRadius,
        }
      : null;

    combatControllerRef.current.updateState(combat, {
      reachableHexes: reachable,
      activeUnitCanShoot: active ? canUnitShoot(combat, active) : false,
      spellPreview,
      validSpellHexes: spellTargets?.validHexes ?? [],
      validSpellUnitIds: spellTargets?.validUnitIds ?? [],
    });
  }, [game, combat, rev, isHumanCombatTurn, selectedCombatSpellId]);

  // Automated combat step runner (Auto-Combat or AI/Neutral side)
  useEffect(() => {
    if (!game || !combat || combat.phase !== 'active') return;
    const shouldStepAi = combat.autoCombat || !isHumanCombatTurn;
    if (!shouldStepAi) return;

    const timer = window.setTimeout(() => {
      const st = gameRef.current;
      if (!st || !st.combat || st.combat.phase !== 'active') return;
      const res = stepAutoCombat(st);
      if (res.sfx) playSfxSafe(res.sfx);
      if (res.ended) {
        playSfxSafe(res.outcome?.winner === 'attacker' ? 'combat_win' : 'combat_lose');
        setCombatHoverPreview(null);
      }
      bump();
    }, 320);

    return () => window.clearTimeout(timer);
  }, [game, combat, isHumanCombatTurn, rev, bump]);

  // AI Turn Runner on Adventure Map (with Visible Step Replay & Overnight Report)
  useEffect(() => {
    if (
      !game ||
      game.combat ||
      game.victory ||
      game.turnPhase !== 'ai_turn' ||
      isRunningAiTurnRef.current
    ) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const st = gameRef.current;
      if (
        cancelled ||
        !st ||
        st.combat ||
        st.victory ||
        st.turnPhase !== 'ai_turn' ||
        isRunningAiTurnRef.current
      ) {
        return;
      }

      isRunningAiTurnRef.current = true;
      skipAiAnimRef.current = false;

      void (async () => {
        try {
          const aiPlayer = st.players[st.currentPlayerIndex];
          if (!aiPlayer) return;

          const aiColorHex = PLAYER_COLOR_HEX[aiPlayer.color].light;
          setAiTurnStatus({
            playerName: aiPlayer.name,
            playerColor: aiPlayer.color,
            faction: aiPlayer.faction,
            actionText: 'Plotting strategy…',
            isSkipping: false,
          });

          const res = runAiTurn(st);

          // Record notable visible enemy actions for the Overnight Report
          const visibleSteps = (res.steps ?? []).filter((step) => step.visibleToHuman);
          for (const step of visibleSteps) {
            if (
              step.kind === 'move' ||
              step.kind === 'capture_mine' ||
              step.kind === 'capture_town' ||
              step.kind === 'combat_human'
            ) {
              pendingOvernightItemsRef.current.push({
                kind: step.kind,
                text: step.summary,
                colorHex: aiColorHex,
              });
            }
          }

          // Animate visible enemy steps unless skipped or interrupted
          for (const step of visibleSteps) {
            if (skipAiAnimRef.current || gameRef.current !== st) break;

            setAiTurnStatus({
              playerName: aiPlayer.name,
              playerColor: aiPlayer.color,
              faction: aiPlayer.faction,
              actionText: step.summary,
              isSkipping: skipAiAnimRef.current,
            });

            const focusCoord = step.path?.[0] ?? step.coord;
            if (focusCoord) {
              setCurrentLayer(focusCoord.layer);
              adventureControllerRef.current?.setLayer(focusCoord.layer);
              adventureControllerRef.current?.centerOnTile(focusCoord.x, focusCoord.y, false);
              syncAdventureViews(st, focusCoord.layer);
            }

            if (step.kind === 'move' && step.heroId && step.path && step.path.length > 0) {
              playSfxSafe('horse_step');
              await adventureControllerRef.current?.animateHeroMove(step.heroId, step.path, 85);
              if (gameRef.current === st) {
                syncAdventureViews(st, step.path[step.path.length - 1].layer);
              }
            } else if (
              step.coord &&
              (step.kind === 'capture_mine' ||
                step.kind === 'capture_town' ||
                step.kind === 'combat_human')
            ) {
              const floatLabel =
                step.kind === 'capture_town'
                  ? 'Town Captured!'
                  : step.kind === 'capture_mine'
                    ? 'Mine Claimed!'
                    : 'Under Attack!';
              adventureControllerRef.current?.showFloatingText(step.coord, floatLabel, aiColorHex);
              await new Promise<void>((resolve) => {
                window.setTimeout(resolve, skipAiAnimRef.current ? 0 : 420);
              });
            }
          }

          if (gameRef.current !== st) return;

          // If AI attacked a human player, stop immediately so human defends interactively!
          if (res.pausedForHumanCombat || st.combat) {
            playSfxSafe('combat_start');
            setAiTurnStatus(null);
            isRunningAiTurnRef.current = false;
            bump();
            return;
          }

          const endRes = endTurn(st);
          if (endRes.dayAdvanced) {
            playSfxSafe(st.date.day === 1 ? 'new_week' : 'new_day');
            void saveAutosave(st).then(() => refreshPersistence());
          }
          if (endRes.victory) {
            playSfxSafe('combat_win');
          }

          const nextP = st.players[st.currentPlayerIndex];
          if (nextP?.type === 'human') {
            const h = st.activeHeroId ? st.heroes[st.activeHeroId] : null;
            const t = !h && st.activeTownId ? st.towns[st.activeTownId] : null;
            const focus = h?.coord ?? t?.coord;
            if (focus) {
              setCurrentLayer(focus.layer);
              adventureControllerRef.current?.setLayer(focus.layer);
              adventureControllerRef.current?.centerOnTile(focus.x, focus.y, false);
            }

            // Show Overnight Report toast if anything visible happened or a new day/week dawned
            const collected = pendingOvernightItemsRef.current.slice(-6);
            pendingOvernightItemsRef.current = [];
            if (collected.length > 0 || endRes.dayAdvanced) {
              const dayLabel = `M${st.date.month} · W${st.date.week} · D${st.date.day}`;
              const items: OvernightReportItem[] =
                collected.length > 0
                  ? collected
                  : [
                      {
                        kind: 'day',
                        text: 'No enemy forces were sighted within your borders overnight.',
                      },
                    ];
              showOvernightReport({
                dayLabel,
                weekEventTitle:
                  endRes.dayAdvanced && st.date.day === 1
                    ? st.currentWeekEvent.name
                    : undefined,
                weekEventDesc:
                  endRes.dayAdvanced && st.date.day === 1
                    ? st.currentWeekEvent.description
                    : undefined,
                items,
              });
            }
          }

          setAiTurnStatus(null);
          isRunningAiTurnRef.current = false;
          bump();
        } catch (err) {
          console.error('[AI Turn] error:', err);
          setAiTurnStatus(null);
          isRunningAiTurnRef.current = false;
          bump();
        }
      })();
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    game,
    game?.turnPhase,
    game?.combat,
    game?.victory,
    rev,
    bump,
    refreshPersistence,
    syncAdventureViews,
    showOvernightReport,
  ]);

  // ---------------------------------------------------------------------------
  // Game Lifecycle Handlers
  // ---------------------------------------------------------------------------

  const handleStartGame = useCallback(
    (config: NewGameConfig) => {
      const nextState = createNewGame(config);
      gameRef.current = nextState;
      victoryRecordedRef.current = null;
      setOpenTownId(null);
      setOpenHeroId(null);
      setTradeState(null);
      setPathTriggersCombat(false);
      pendingExchangeHeroIdRef.current = null;
      setSpellbookOpen(false);
      setPauseOpen(false);
      setSaveLoadMode(null);
      setHofOpen(false);
      setKingdomOpen(false);
      setPuzzleOpen(false);
      setActivePrompt(null);
      setPendingLevelUpQueue([]);
      setInspectTooltip(null);
      setSelectedCombatSpellId(null);
      setCombatHoverPreview(null);
      setCombatToast(null);
      setPendingDimensionDoor(false);
      setAiTurnStatus(null);
      dismissOvernightReport();
      pendingOvernightItemsRef.current = [];
      isRunningAiTurnRef.current = false;
      skipAiAnimRef.current = false;
      clearAdventureHover();
      setCurrentLayer(0);
      playSfxSafe('new_day');
      void saveAutosave(nextState).then(() => refreshPersistence());
      bump();
    },
    [bump, clearAdventureHover, refreshPersistence],
  );

  const handleReturnToMenu = useCallback(() => {
    gameRef.current = null;
    setOpenTownId(null);
    setOpenHeroId(null);
    setSpellbookOpen(false);
    setPauseOpen(false);
    setSaveLoadMode(null);
    setKingdomOpen(false);
    setPuzzleOpen(false);
    setActivePrompt(null);
    setPendingLevelUpQueue([]);
    setInspectTooltip(null);
    setSelectedCombatSpellId(null);
    setCombatHoverPreview(null);
    setCombatToast(null);
    setPendingDimensionDoor(false);
    clearAdventureHover();
    bump();
  }, [bump, clearAdventureHover]);

  const handleEndTurn = useCallback(() => {
    const state = gameRef.current;
    if (!state || state.combat || state.turnPhase !== 'player_turn') return;
    setInspectTooltip(null);
    clearAdventureHover();
    setPendingDimensionDoor(false);
    dismissOvernightReport();
    pendingOvernightItemsRef.current = [];
    const res = endTurn(state);
    if (res.dayAdvanced) {
      playSfxSafe(state.date.day === 1 ? 'new_week' : 'new_day');
      void saveAutosave(state).then(() => refreshPersistence());
    } else {
      playSfxSafe('click');
    }
    const nextPlayer = state.players[state.currentPlayerIndex];
    if (nextPlayer?.type === 'human') {
      const hero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
      if (hero) {
        setCurrentLayer(hero.coord.layer);
        adventureControllerRef.current?.setLayer(hero.coord.layer);
        adventureControllerRef.current?.centerOnTile(hero.coord.x, hero.coord.y, false);
      }
    }
    bump();
  }, [bump, clearAdventureHover, refreshPersistence]);

  const handleSelectHero = useCallback(
    (heroId: string) => {
      const state = gameRef.current;
      if (!state) return;
      const hero = state.heroes[heroId];
      if (!hero || !hero.alive) return;
      state.activeHeroId = heroId;
      pendingExchangeHeroIdRef.current = null;
      setPathTriggersCombat(false);
      playSfxSafe('click');
      if (hero.coord.layer !== currentLayer) {
        setCurrentLayer(hero.coord.layer);
        adventureControllerRef.current?.setLayer(hero.coord.layer);
      }
      adventureControllerRef.current?.centerOnTile(hero.coord.x, hero.coord.y, false);
      bump();
    },
    [bump, currentLayer],
  );

  const handleNextHero = useCallback(() => {
    const state = gameRef.current;
    if (!state) return;
    const cp = state.players[state.currentPlayerIndex];
    if (!cp) return;
    const aliveIds = cp.heroIds.filter((id) => state.heroes[id]?.alive);
    if (aliveIds.length === 0) return;
    const currIdx = state.activeHeroId ? aliveIds.indexOf(state.activeHeroId) : -1;
    const nextId = aliveIds[(currIdx + 1) % aliveIds.length];
    handleSelectHero(nextId);
  }, [handleSelectHero]);

  const handleSelectTown = useCallback(
    (townId: string) => {
      const state = gameRef.current;
      if (!state) return;
      const town = state.towns[townId];
      if (!town) return;
      state.activeTownId = townId;
      playSfxSafe('click');
      if (town.coord.layer !== currentLayer) {
        setCurrentLayer(town.coord.layer);
        adventureControllerRef.current?.setLayer(town.coord.layer);
      }
      adventureControllerRef.current?.centerOnTile(town.coord.x, town.coord.y, false);
      bump();
    },
    [bump, currentLayer],
  );

  const handleSwitchTown = useCallback(
    (townId: string) => {
      const state = gameRef.current;
      if (!state || !state.towns[townId]) return;
      state.activeTownId = townId;
      setTownNotice(null);
      townControllerRef.current?.setPreviewBuilding(null);
      if (openTownId) {
        setOpenTownId(townId);
        playSfxSafe('click');
        bump();
      } else {
        handleSelectTown(townId);
      }
    },
    [bump, handleSelectTown, openTownId],
  );

  const handlePrevTown = useCallback(() => {
    const state = gameRef.current;
    if (!state) return;
    const cp = state.players[state.currentPlayerIndex];
    if (!cp || cp.townIds.length === 0) return;
    const currIdx = openTownId
      ? cp.townIds.indexOf(openTownId)
      : state.activeTownId
        ? cp.townIds.indexOf(state.activeTownId)
        : 0;
    const prevId = cp.townIds[(currIdx - 1 + cp.townIds.length) % cp.townIds.length];
    handleSwitchTown(prevId);
  }, [handleSwitchTown, openTownId]);

  const handleNextTown = useCallback(() => {
    const state = gameRef.current;
    if (!state) return;
    const cp = state.players[state.currentPlayerIndex];
    if (!cp || cp.townIds.length === 0) return;
    const currIdx = openTownId
      ? cp.townIds.indexOf(openTownId)
      : state.activeTownId
        ? cp.townIds.indexOf(state.activeTownId)
        : -1;
    const nextId = cp.townIds[(currIdx + 1) % cp.townIds.length];
    handleSwitchTown(nextId);
  }, [handleSwitchTown, openTownId]);

  const handleToggleLayer = useCallback(() => {
    const state = gameRef.current;
    if (!state || !state.map.hasUnderground) return;
    const next: MapLayer = currentLayer === 0 ? 1 : 0;
    setCurrentLayer(next);
    adventureControllerRef.current?.setLayer(next);
    clearAdventureHover();
    playSfxSafe('portal');
  }, [clearAdventureHover, currentLayer]);

  const handleDigGrail = useCallback(() => {
    const state = gameRef.current;
    if (!state || !state.activeHeroId) return;
    const res = digForGrail(state, state.activeHeroId);
    playSfxSafe(res.sfx);
    if (res.prompt) {
      setActivePrompt(res.prompt);
    } else if (res.message) {
      setActivePrompt({ kind: 'info', title: 'Excavation Result', message: res.message });
    }
    bump();
  }, [bump]);

  const handleCastSpellFromBook = useCallback(
    (spellId: SpellId) => {
      const state = gameRef.current;
      if (!state) return;
      const spell = SPELLS[spellId];
      if (!spell) return;

      // Combat spell
      if (state.combat) {
        setSpellbookOpen(false);
        const c = state.combat;
        const active = c.units.find((u) => u.id === c.activeUnitId);
        const activeSide = active?.side ?? 'attacker';
        const targets = getValidCombatSpellTargets(state, c, activeSide, spellId);

        if (targets.isAutoCast) {
          const res = performCombatAction(state, {
            type: 'cast_spell',
            spellId,
          });
          playSfxSafe(res.sfx ?? (res.ok ? 'spell_cast' : 'error'));
          if (res.ok && active) {
            void combatControllerRef.current?.animateSpellCast(
              spellId,
              [active.hex],
              active.side,
            );
          } else if (!res.ok) {
            showCombatToast(res.message);
          }
          bump();
        } else {
          if (targets.validHexes.length === 0 && targets.validUnitIds.length === 0) {
            playSfxSafe('error');
            showCombatToast(`No valid targets on the battlefield for ${spell.name}.`);
            return;
          }
          setSelectedCombatSpellId(spellId);
          playSfxSafe('click');
        }
        return;
      }

      // Adventure spell
      if (!state.activeHeroId) return;
      setSpellbookOpen(false);
      clearAdventureHover();

      if (spellId === 'dimension_door') {
        const validTiles = getDimensionDoorValidTiles(state, state.activeHeroId);
        if (validTiles.length === 0) {
          playSfxSafe('error');
          setActivePrompt({
            kind: 'info',
            title: 'Dimension Door',
            message: 'No explored passable destination tiles within Dimension Door range.',
          });
          return;
        }
        setPendingDimensionDoor(true);
        playSfxSafe('click');
        return;
      }

      if (spellId === 'town_portal') {
        const cp = state.players[state.currentPlayerIndex];
        if (cp && cp.townIds.length > 1) {
          setTownPortalOpen(true);
          playSfxSafe('click');
          return;
        }
        const targetTownId = cp?.townIds[0];
        const res = castAdventureSpell(state, state.activeHeroId, 'town_portal', {
          targetTownId,
        });
        playSfxSafe(res.sfx);
        if (res.ok) {
          const hero = state.heroes[state.activeHeroId];
          if (hero) {
            setCurrentLayer(hero.coord.layer);
            adventureControllerRef.current?.setLayer(hero.coord.layer);
            adventureControllerRef.current?.centerOnTile(hero.coord.x, hero.coord.y, false);
          }
        } else {
          setActivePrompt({ kind: 'info', title: 'Town Portal', message: res.message });
        }
        bump();
        return;
      }

      const res = castAdventureSpell(state, state.activeHeroId, spellId);
      playSfxSafe(res.sfx);
      if (res.ok) {
        const hero = state.heroes[state.activeHeroId];
        if (hero) {
          adventureControllerRef.current?.showFloatingText(hero.coord, spell.name, '#93c5fd');
        }
      }
      if (res.message) {
        setActivePrompt({ kind: 'info', title: spell.name, message: res.message });
      }
      bump();
    },
    [bump, clearAdventureHover, showCombatToast],
  );

  // ---------------------------------------------------------------------------
  // Save / Load Handlers
  // ---------------------------------------------------------------------------

  const handleSaveSlot = useCallback(
    async (slotName: string) => {
      const state = gameRef.current;
      if (!state) return;
      const slotId = `slot_${Date.now()}`;
      await saveGameToSlot(state, slotId, slotName);
      playSfxSafe('pickup_treasure');
      await refreshPersistence();
      setSaveLoadMode(null);
    },
    [refreshPersistence],
  );

  const handleLoadSlot = useCallback(
    async (slotId: string) => {
      const loaded = await loadGameFromSlot(slotId);
      if (!loaded) {
        playSfxSafe('error');
        return;
      }
      gameRef.current = loaded.state;
      victoryRecordedRef.current = null;
      setOpenTownId(null);
      setOpenHeroId(null);
      setTradeState(null);
      setPathTriggersCombat(false);
      pendingExchangeHeroIdRef.current = null;
      setSpellbookOpen(false);
      setPauseOpen(false);
      setSaveLoadMode(null);
      setActivePrompt(null);
      setPendingLevelUpQueue([]);
      setInspectTooltip(null);
      clearAdventureHover();
      const h = loaded.state.activeHeroId
        ? loaded.state.heroes[loaded.state.activeHeroId]
        : null;
      setCurrentLayer(h?.coord.layer ?? 0);
      playSfxSafe('new_day');
      bump();
    },
    [bump, clearAdventureHover],
  );

  const handleDeleteSlot = useCallback(
    async (slotId: string) => {
      await deleteSaveSlot(slotId);
      playSfxSafe('click');
      await refreshPersistence();
    },
    [refreshPersistence],
  );

  const handleExportJson = useCallback(() => {
    const state = gameRef.current;
    if (!state) return;
    const json = exportSaveJson(
      state,
      `Chroniclz Save M${state.date.month}W${state.date.week}D${state.date.day}`,
    );
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chroniclz-save-day-${state.date.totalDays}.json`;
    a.click();
    URL.revokeObjectURL(url);
    playSfxSafe('click');
  }, []);

  const handleImportJson = useCallback(
    (jsonText: string) => {
      const parsed = importSaveJson(jsonText);
      gameRef.current = parsed.state;
      victoryRecordedRef.current = null;
      setOpenTownId(null);
      setOpenHeroId(null);
      setPauseOpen(false);
      setSaveLoadMode(null);
      setActivePrompt(null);
      setPendingLevelUpQueue([]);
      clearAdventureHover();
      const h = parsed.state.activeHeroId
        ? parsed.state.heroes[parsed.state.activeHeroId]
        : null;
      setCurrentLayer(h?.coord.layer ?? 0);
      playSfxSafe('new_day');
      bump();
    },
    [bump, clearAdventureHover],
  );

  // ---------------------------------------------------------------------------
  // Hotkeys Binding
  // ---------------------------------------------------------------------------

  const hasModalOpen = Boolean(
    openHeroId ||
      tradeState ||
      spellbookOpen ||
      pauseOpen ||
      saveLoadMode ||
      hofOpen ||
      kingdomOpen ||
      puzzleOpen ||
      townPortalOpen ||
      activePrompt ||
      pendingLevelUpQueue.length > 0 ||
      game?.victory ||
      game?.turnPhase === 'hotseat_handoff',
  );

  const hotkeyMode = !game
    ? 'menu'
    : hasModalOpen
      ? 'modal'
      : combat
        ? 'combat'
        : openTownId
          ? 'town'
          : 'adventure';

  useHotkeys({
    enabled: true,
    mode: hotkeyMode,
    onEndTurn: handleEndTurn,
    onNextHero: handleNextHero,
    onPrevTown: handlePrevTown,
    onNextTown: handleNextTown,
    onMoveHero: () => void handleMoveActiveHero(),
    onSpellbook: () => {
      if (combat) {
        if (isHumanCombatTurn) {
          const active = combat.units.find((u) => u.id === combat.activeUnitId);
          const hero =
            active?.side === 'defender'
              ? combat.defenderHeroId
                ? game?.heroes[combat.defenderHeroId]
                : null
              : combat.attackerHeroId
                ? game?.heroes[combat.attackerHeroId]
                : null;
          if (!hero?.hasSpellbook) {
            showCombatToast(
              `${hero?.name ?? 'Hero'} needs a Spellbook (500 Gold at a Town Mage Guild).`,
            );
            playSfxSafe('error');
            return;
          }
          setSpellbookOpen(true);
        }
      } else if (activeHero?.hasSpellbook) {
        setSpellbookOpen(true);
      } else if (activeHero) {
        playSfxSafe('error');
        setActivePrompt({
          kind: 'info',
          title: 'No Spellbook',
          message:
            'This hero does not carry a Spellbook yet. Visit your Town’s Mage Guild to purchase one for 500 Gold.',
        });
      }
    },
    onToggleUnderground: handleToggleLayer,
    onToggleGrid: toggleAdventureGrid,
    onKingdomOverview: () => setKingdomOpen(true),
    onPuzzleMap: () => setPuzzleOpen(true),
    onDigGrail: handleDigGrail,
    onWait: () => {
      if (gameRef.current?.combat && isHumanCombatTurn) {
        const res = performCombatAction(gameRef.current, { type: 'wait' });
        playSfxSafe(res.sfx ?? 'click');
        bump();
      }
    },
    onDefend: () => {
      if (gameRef.current?.combat && isHumanCombatTurn) {
        const res = performCombatAction(gameRef.current, { type: 'defend' });
        playSfxSafe(res.sfx ?? 'click');
        bump();
      }
    },
    onToggleAutoCombat: () => {
      if (gameRef.current?.combat) {
        performCombatAction(gameRef.current, { type: 'toggle_auto_combat' });
        playSfxSafe('click');
        bump();
      }
    },
    onPause: () => setPauseOpen((v) => !v),
    onSpaceAction: () => {
      const st = gameRef.current;
      if (!st || !st.activeHeroId) return;
      const hero = st.heroes[st.activeHeroId];
      if (!hero) return;
      const tile = st.map.layers[hero.coord.layer]?.[hero.coord.y]?.[hero.coord.x];
      if (tile?.objectId && st.map.objects[tile.objectId]) {
        const res = interactWithObject(st, hero, st.map.objects[tile.objectId]);
        playSfxSafe(res.sfx);
        handleAdventurePrompt(st, res.prompt);
        bump();
      }
    },
    onEscape: () => {
      if (inspectTooltip) {
        setInspectTooltip(null);
      } else if (pendingDimensionDoor) {
        setPendingDimensionDoor(false);
      } else if (selectedCombatSpellId) {
        setSelectedCombatSpellId(null);
      } else if (spellbookOpen) {
        setSpellbookOpen(false);
      } else if (tradeState) {
        setTradeState(null);
      } else if (openHeroId) {
        setOpenHeroId(null);
      } else if (kingdomOpen) {
        setKingdomOpen(false);
      } else if (puzzleOpen) {
        setPuzzleOpen(false);
      } else if (townPortalOpen) {
        setTownPortalOpen(false);
      } else if (saveLoadMode) {
        setSaveLoadMode(null);
      } else if (hofOpen) {
        setHofOpen(false);
      } else if (pauseOpen) {
        setPauseOpen(false);
      } else if (openTownId) {
        setOpenTownId(null);
      } else if (game && !combat) {
        setPauseOpen(true);
      }
    },
    onPanCamera: (dx, dy) => {
      adventureControllerRef.current?.panBy(dx * 96, dy * 96);
    },
  });

  // ---------------------------------------------------------------------------
  // Active Spellbook Hero Resolution
  // ---------------------------------------------------------------------------

  const spellbookHero = !game
    ? null
    : combat
      ? (() => {
          const active = combat.units.find((u) => u.id === combat.activeUnitId);
          const hid =
            active?.side === 'defender' ? combat.defenderHeroId : combat.attackerHeroId;
          return hid ? game.heroes[hid] ?? null : null;
        })()
      : openHero ?? activeHero;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div
      className="homm-app-root"
      data-faction={openTown?.faction ?? currentPlayer?.faction ?? 'castle'}
      onContextMenu={(e) => {
        if (game) e.preventDefault();
      }}
    >
      {/* 1. Start Screen */}
      {!game && (
        <StartScreen
          onStartGame={handleStartGame}
          onOpenLoadGame={() => setSaveLoadMode('load')}
          onOpenHallOfFame={() => setHofOpen(true)}
          saveCount={saveSlots.length}
          audioSettings={audioSettings}
          assets={assets}
          onToggleMute={handleToggleMute}
          onPlayClick={() => playSfxSafe('click')}
        />
      )}

      {/* 2. Adventure Map WebGL Canvas & Illuminated HUD */}
      {game && (
        <>
          <div ref={setAdventureHostEl} className="homm-canvas-host" />

          {/* Dimension Door Targeting Banner */}
          {pendingDimensionDoor && !combat && !openTown && (
            <div
              className="hud-glass-strong"
              style={{
                position: 'fixed',
                top: 66,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 30,
                padding: '7px 16px',
                borderRadius: 999,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                borderColor: '#38bdf8',
                fontSize: '0.8rem',
              }}
            >
              <span>Click any glowing cyan tile to teleport with Dimension Door</span>
              <button
                type="button"
                className="hud-icon-btn"
                style={{ height: 24 }}
                onClick={() => setPendingDimensionDoor(false)}
              >
                Cancel
              </button>
            </div>
          )}

          {!combat && !openTown && (
            <AdventureHud
              state={game}
              currentLayer={currentLayer}
              audioSettings={audioSettings}
              creaturesById={CREATURES}
              assets={assets}
              minimapCanvasRef={minimapCanvasRef}
              onMinimapInteract={(clientX, clientY) => {
                if (!minimapCanvasRef.current || !adventureControllerRef.current) return;
                const tile = minimapClientToTile(
                  minimapCanvasRef.current,
                  clientX,
                  clientY,
                  game.map.width,
                  game.map.height,
                );
                adventureControllerRef.current.centerOnTile(tile.x, tile.y, true);
              }}
              onSelectHero={handleSelectHero}
              onOpenHeroModal={(hid) => {
                playSfxSafe('click');
                clearAdventureHover();
                setOpenHeroId(hid);
              }}
              onSelectTown={handleSelectTown}
              onOpenTownModal={(tid) => {
                playSfxSafe('click');
                clearAdventureHover();
                game.activeTownId = tid;
                setOpenTownId(tid);
                setTownTab('build');
              }}
              onEndTurn={handleEndTurn}
              onNextHero={handleNextHero}
              onMoveActiveHero={() => void handleMoveActiveHero()}
              onOpenSpellbook={() => {
                if (activeHero?.hasSpellbook) {
                  playSfxSafe('click');
                  clearAdventureHover();
                  setSpellbookOpen(true);
                } else {
                  playSfxSafe('error');
                  const townName =
                    currentPlayer?.townIds[0] && game.towns[currentPlayer.townIds[0]]
                      ? game.towns[currentPlayer.townIds[0]].name
                      : 'a Town';
                  setActivePrompt({
                    kind: 'info',
                    title: 'No Spellbook',
                    message: `This hero does not carry a Spellbook yet. Visit ${townName}’s Mage Guild to purchase one for 500 Gold and copy Level 1 spells.`,
                  });
                }
              }}
              onOpenKingdomOverview={() => {
                playSfxSafe('click');
                clearAdventureHover();
                setKingdomOpen(true);
              }}
              onOpenPuzzleMap={() => {
                playSfxSafe('click');
                clearAdventureHover();
                setPuzzleOpen(true);
              }}
              onDigGrail={handleDigGrail}
              onToggleLayer={handleToggleLayer}
              showGrid={showAdventureGrid}
              onToggleGrid={toggleAdventureGrid}
              onHudPointerEnter={clearAdventureHover}
              onRailOpenChange={setRailOpen}
              adjacentTradeHero={
                activeHero && currentPlayer
                  ? currentPlayer.heroIds
                      .map((id) => game.heroes[id])
                      .find(
                        (h): h is HeroState =>
                          Boolean(h && h.id !== activeHero.id && canHeroesTrade(game, activeHero.id, h.id)),
                      ) ?? null
                  : null
              }
              onOpenHeroTrade={(otherHeroId) => {
                if (activeHero) openHeroTrade(activeHero.id, otherHeroId);
              }}
              onOpenPause={() => {
                playSfxSafe('click');
                clearAdventureHover();
                setPauseOpen(true);
              }}
              onUpdateAudio={handleUpdateAudio}
              artifactsById={ARTIFACTS}
              aiTurnStatus={aiTurnStatus}
              onSkipAiTurn={handleSkipAiTurn}
              overnightReport={overnightReport}
              onDismissOvernightReport={dismissOvernightReport}
            />
          )}

          {/* Adventure Map 220ms Debounced Hover Tooltip (Clamped strictly inside map viewport!) */}
          {adventureHover && !combat && !openTown && !hasModalOpen && !inspectTooltip && (
            <FloatingTooltipCard
              x={adventureHover.screenX}
              y={adventureHover.screenY}
              bounds={{
                minX: 12,
                maxX: window.innerWidth - (railOpen ? 296 : 20),
                minY: 62,
                maxY: window.innerHeight - 118,
              }}
            >
              <AdventureHoverTooltipBody
                tile={adventureHover.tile}
                object={adventureHover.object}
                hero={adventureHover.hero}
                town={adventureHover.town}
                owner={adventureHover.owner}
                visitStatus={adventureHover.visitStatus}
                guardedBy={adventureHover.guardedBy}
                exchangeHint={adventureHover.exchangeHint}
                creaturesById={CREATURES}
                artifactsById={ARTIFACTS}
                assets={assets}
              />
            </FloatingTooltipCard>
          )}

          {/* 3. Fullscreen Panoramic Town Modal */}
          {openTown && currentPlayer && !combat && (
            <TownModal
              town={openTown}
              player={currentPlayer}
              visitingHero={
                openTown.visitingHeroId ? game.heroes[openTown.visitingHeroId] ?? null : null
              }
              garrisonHero={
                openTown.garrisonHeroId ? game.heroes[openTown.garrisonHeroId] ?? null : null
              }
              townCanvasHostRef={setTownHostEl}
              activeTab={townTab}
              onChangeTab={(tab) => {
                playSfxSafe('click');
                townControllerRef.current?.setPreviewBuilding(null);
                setTownTab(tab);
              }}
              buildings={getFactionBuildings(openTown.faction)}
              creaturesById={CREATURES}
              spellsById={SPELLS}
              heroTemplatesById={HEROES}
              skillsById={SECONDARY_SKILLS}
              artifactsById={ARTIFACTS}
              getTavernPreview={(tid) => getTavernHeroPreview(game, tid)}
              ownedTowns={currentPlayer.townIds
                .map((id) => game.towns[id])
                .filter((t): t is TownState => Boolean(t))}
              onSwitchTown={handleSwitchTown}
              onPrevTown={handlePrevTown}
              onNextTown={handleNextTown}
              marketplaceCount={countPlayerMarketplaces(game, currentPlayer.id)}
              getMarketRate={(sell, buy) =>
                getMarketplaceRate(
                  Math.max(1, countPlayerMarketplaces(game, currentPlayer.id)),
                  sell,
                  buy,
                )
              }
              canBuildGrail={Boolean(
                openTown.visitingHeroId &&
                  game.heroes[openTown.visitingHeroId]?.backpack.includes('grail'),
              )}
              assets={assets}
              townNotice={townNotice}
              onHoverBuilding={(buildingId) => {
                townControllerRef.current?.setPreviewBuilding(buildingId);
              }}
              onBuildStructure={(buildingId) => {
                const res = buildStructure(game, openTown.id, buildingId);
                playSfxSafe(res.sfx ?? (res.ok ? 'build_structure' : 'error'));
                if (res.ok) {
                  townControllerRef.current?.setPreviewBuilding(null);
                  townControllerRef.current?.playBuildCelebration(buildingId);
                  showTownNotice(res.message);
                  evaluateVictory(game);
                } else {
                  showTownNotice(res.message);
                }
                bump();
              }}
              onRecruitCreature={(creatureId: CreatureId, count: number) => {
                const res = recruitCreature(game, openTown.id, creatureId, count);
                playSfxSafe(res.sfx ?? (res.ok ? 'recruit_unit' : 'error'));
                showTownNotice(res.message);
                bump();
              }}
              onRecruitAllAvailable={() => {
                const res = recruitAllAvailable(game, openTown.id);
                playSfxSafe(res.sfx ?? (res.ok ? 'recruit_unit' : 'error'));
                showTownNotice(res.summary);
                bump();
              }}
              onUpgradeArmySlot={(location, slotIndex) => {
                const res = upgradeCreatureInTown(game, openTown.id, location, slotIndex);
                playSfxSafe(res.sfx ?? (res.ok ? 'recruit_unit' : 'error'));
                showTownNotice(res.message);
                bump();
              }}
              onSwapTownArmySlots={(from, to, split) => {
                let splitAmount: number | undefined;
                if (split) {
                  const srcArmy =
                    from.location === 'garrison'
                      ? openTown.garrisonArmy
                      : openTown.visitingHeroId
                        ? game.heroes[openTown.visitingHeroId]?.army
                        : null;
                  const srcCount = srcArmy?.[from.slot]?.count ?? 0;
                  if (srcCount > 1) splitAmount = Math.floor(srcCount / 2);
                }
                const res = transferTownArmy(
                  game,
                  openTown.id,
                  from.location,
                  from.slot,
                  to.location,
                  to.slot,
                  splitAmount,
                );
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onSwapGarrisonVisitingHero={() => {
                const res = swapTownHeroes(game, openTown.id);
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onBuySpellbook={() => {
                const heroId = openTown.visitingHeroId ?? openTown.garrisonHeroId;
                if (!heroId) return;
                const res = buySpellbook(game, openTown.id, heroId);
                playSfxSafe(res.sfx ?? 'spell_buff');
                if (res.ok && res.learnedSpells && res.learnedSpells.length > 0) {
                  showTownNotice(
                    `Purchased Spellbook & learned ${res.learnedSpells.length} spell(s)!`,
                  );
                } else {
                  showTownNotice(res.message);
                }
                bump();
              }}
              onTradeResource={(sell: ResourceType, buy: ResourceType, qty: number) => {
                const res = tradeMarketResource(game, currentPlayer.id, sell, buy, qty);
                playSfxSafe(res.sfx ?? 'pickup_resource');
                showTownNotice(res.message);
                bump();
              }}
              onHireHero={(templateId) => {
                const res = hireHeroAtTavern(game, openTown.id, templateId);
                playSfxSafe(res.sfx ?? (res.ok ? 'recruit_unit' : 'error'));
                if (res.ok) {
                  updateFogOfWar(game, currentPlayer.id);
                }
                showTownNotice(res.message);
                bump();
              }}
              onBuyWarMachine={(machine: WarMachineType) => {
                if (!openTown.visitingHeroId) return;
                const res = buyWarMachine(game, openTown.id, openTown.visitingHeroId, machine);
                playSfxSafe(res.sfx ?? 'build_structure');
                showTownNotice(res.message);
                bump();
              }}
              onBuildBoat={() => {
                const res = buildShip(game, openTown.id);
                playSfxSafe(res.sfx ?? 'boat_sail');
                showTownNotice(res.message);
                bump();
              }}
              onTransformSkeletons={(location, slotIndex) => {
                const res = transformSkeletons(game, openTown.id, location, slotIndex);
                playSfxSafe(res.sfx ?? 'undead_hit');
                showTownNotice(res.message);
                bump();
              }}
              onOpenVisitingHeroSheet={() => {
                if (openTown.visitingHeroId) {
                  setOpenHeroId(openTown.visitingHeroId);
                }
              }}
              onClose={() => {
                playSfxSafe('click');
                setTownNotice(null);
                setOpenTownId(null);
              }}
            />
          )}

          {/* 4. Fullscreen Tactical 15x11 Hex Combat Overlay */}
          {combat && (
            <CombatOverlay
              combat={combat}
              attackerHero={
                combat.attackerHeroId ? game.heroes[combat.attackerHeroId] ?? null : null
              }
              defenderHero={
                combat.defenderHeroId ? game.heroes[combat.defenderHeroId] ?? null : null
              }
              creaturesById={CREATURES}
              artifactsById={ARTIFACTS}
              spellsById={SPELLS}
              combatCanvasHostRef={setCombatHostEl}
              selectedSpellId={selectedCombatSpellId}
              isHumanTurn={isHumanCombatTurn}
              hoverPreview={combatHoverPreview}
              combatToast={combatToast}
              assets={assets}
              onWait={() => {
                const res = performCombatAction(game, { type: 'wait' });
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onDefend={() => {
                const res = performCombatAction(game, { type: 'defend' });
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onOpenSpellbook={() => {
                playSfxSafe('click');
                setCombatHoverPreview(null);
                setSpellbookOpen(true);
              }}
              onCancelSpell={() => {
                setSelectedCombatSpellId(null);
                setCombatToast(null);
              }}
              onToggleAutoCombat={() => {
                performCombatAction(game, { type: 'toggle_auto_combat' });
                playSfxSafe('click');
                bump();
              }}
              onRetreat={() => {
                const res = performCombatAction(game, { type: 'retreat' });
                playSfxSafe(res.sfx ?? 'combat_lose');
                bump();
              }}
              onSurrender={() => {
                const res = performCombatAction(game, { type: 'surrender' });
                playSfxSafe(res.sfx ?? 'combat_lose');
                bump();
              }}
              onContinueAfterCombat={() => {
                const { levelUpChoices } = completeCombatAndAwardXp(game);
                setSelectedCombatSpellId(null);
                setCombatHoverPreview(null);
                setCombatToast(null);
                setSpellbookOpen(false);
                evaluateVictory(game);
                enqueueLevelUpChoices(game, levelUpChoices);
                playSfxSafe('click');
                bump();
              }}
            />
          )}

          {/* 5. Hero Paper-Doll Sheet Modal */}
          {openHero && (
            <HeroModal
              hero={openHero}
              creaturesById={CREATURES}
              skillsById={SECONDARY_SKILLS}
              artifactsById={ARTIFACTS}
              assets={assets}
              onEquipArtifact={(heroId, bpIdx, slot?: ArtifactSlot) => {
                const artId = game.heroes[heroId]?.backpack[bpIdx];
                if (!artId) return;
                const res = equipArtifact(game, heroId, artId, slot);
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onUnequipArtifact={(heroId, slot) => {
                const res = unequipArtifact(game, heroId, slot);
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onSwapArmySlots={(heroId, fromSlot, toSlot) => {
                const h = game.heroes[heroId];
                if (!h) return;
                const res = swapArmySlots(h.army, fromSlot, h.army, toSlot);
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onSplitArmySlot={(heroId, fromSlot, toSlot) => {
                const h = game.heroes[heroId];
                if (!h) return;
                const cnt = h.army[fromSlot]?.count ?? 0;
                if (cnt <= 1) return;
                const res = splitArmyStack(
                  h.army,
                  fromSlot,
                  h.army,
                  toSlot,
                  Math.floor(cnt / 2),
                );
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onDismissArmySlot={(heroId, slotIndex) => {
                const h = game.heroes[heroId];
                if (!h) return;
                const occupied = h.army.filter(Boolean).length;
                if (occupied <= 1) {
                  playSfxSafe('error');
                  return;
                }
                h.army[slotIndex] = null;
                playSfxSafe('click');
                bump();
              }}
              onOpenSpellbook={() => {
                playSfxSafe('click');
                setSpellbookOpen(true);
              }}
              onClose={() => {
                playSfxSafe('click');
                setOpenHeroId(null);
              }}
            />
          )}

          {/* 5b. Hero-to-Hero Exchange Modal */}
          {tradeState &&
            game.heroes[tradeState.heroAId] &&
            game.heroes[tradeState.heroBId] && (
              <HeroTradeModal
                heroA={game.heroes[tradeState.heroAId]}
                heroB={game.heroes[tradeState.heroBId]}
                sharedSpells={tradeState.sharedSpells}
                creaturesById={CREATURES}
                artifactsById={ARTIFACTS}
                spellsById={SPELLS}
                assets={assets}
                onSwapArmySlot={(fromHeroId, fromSlot, toHeroId, toSlot, split) => {
                  const srcHero = game.heroes[fromHeroId];
                  const dstHero = game.heroes[toHeroId];
                  if (!srcHero || !dstHero) return;
                  if (fromHeroId === toHeroId) {
                    const cnt = srcHero.army[fromSlot]?.count ?? 0;
                    const res =
                      split && cnt > 1
                        ? splitArmyStack(
                            srcHero.army,
                            fromSlot,
                            srcHero.army,
                            toSlot,
                            Math.floor(cnt / 2),
                          )
                        : swapArmySlots(srcHero.army, fromSlot, srcHero.army, toSlot);
                    playSfxSafe(res.sfx ?? 'click');
                  } else {
                    const cnt = srcHero.army[fromSlot]?.count ?? 0;
                    const splitAmount = split && cnt > 1 ? Math.floor(cnt / 2) : undefined;
                    const res = tradeHeroArmySlot(
                      game,
                      fromHeroId,
                      fromSlot,
                      toHeroId,
                      toSlot,
                      splitAmount,
                    );
                    playSfxSafe(res.sfx ?? 'click');
                  }
                  bump();
                }}
                onTransferAllTroops={(fromHeroId, toHeroId) => {
                  const res = transferAllTroopsBetweenHeroes(game, fromHeroId, toHeroId);
                  playSfxSafe(res.sfx ?? 'click');
                  bump();
                }}
                onTransferArtifact={(fromHeroId, toHeroId, artifactId) => {
                  const res = transferHeroArtifact(game, fromHeroId, toHeroId, artifactId);
                  playSfxSafe(res.sfx ?? 'click');
                  bump();
                }}
                onClose={() => {
                  playSfxSafe('click');
                  setTradeState(null);
                }}
              />
            )}

          {/* 6. Dual-Page Spellbook Modal */}
          {spellbookOpen && spellbookHero && (
            <SpellbookModal
              hero={spellbookHero}
              context={combat ? 'combat' : 'adventure'}
              spellsById={SPELLS}
              canCastNow={
                combat
                  ? isHumanCombatTurn &&
                    !(
                      combat.units.find((u) => u.id === combat.activeUnitId)?.side ===
                      'defender'
                        ? combat.defenderCastThisRound
                        : combat.attackerCastThisRound
                    )
                  : game.turnPhase === 'player_turn' && !openTown
              }
              disabledReason={
                combat
                  ? 'You have already cast a spell this combat round.'
                  : openTown
                    ? 'Leave the town screen to cast adventure spells.'
                    : undefined
              }
              assets={assets}
              onCastSpell={handleCastSpellFromBook}
              onClose={() => {
                playSfxSafe('click');
                setSpellbookOpen(false);
              }}
            />
          )}

          {/* 7. Auxiliary Adventure & Prompt Modals */}
          {kingdomOpen && currentPlayer && (
            <KingdomOverviewModal
              state={game}
              player={currentPlayer}
              artifactsById={ARTIFACTS}
              assets={assets}
              onSelectHero={handleSelectHero}
              onOpenTown={(tid) => {
                game.activeTownId = tid;
                setOpenTownId(tid);
                setTownTab('build');
              }}
              onClose={() => setKingdomOpen(false)}
            />
          )}

          {puzzleOpen && currentPlayer && (
            <ObeliskPuzzleModal
              state={game}
              player={currentPlayer}
              onClose={() => setPuzzleOpen(false)}
            />
          )}

          {townPortalOpen && currentPlayer && activeHero && (
            <TownPortalModal
              towns={currentPlayer.townIds
                .map((id) => game.towns[id])
                .filter((t): t is NonNullable<typeof t> => Boolean(t))}
              onSelectTown={(townId) => {
                const res = castAdventureSpell(game, activeHero.id, 'town_portal', {
                  targetTownId: townId,
                });
                playSfxSafe(res.sfx ?? 'portal');
                setTownPortalOpen(false);
                if (res.ok) {
                  setCurrentLayer(activeHero.coord.layer);
                  adventureControllerRef.current?.setLayer(activeHero.coord.layer);
                  adventureControllerRef.current?.centerOnTile(
                    activeHero.coord.x,
                    activeHero.coord.y,
                    false,
                  );
                } else {
                  setActivePrompt({ kind: 'info', title: 'Town Portal', message: res.message });
                }
                bump();
              }}
              onClose={() => setTownPortalOpen(false)}
            />
          )}

          {/* Active Adventure Prompts: Multi-Level Queue, Treasure Chest, Diplomacy, Info */}
          {pendingLevelUpQueue.length > 0 &&
            game.heroes[pendingLevelUpQueue[0].heroId] && (
              <LevelUpModal
                hero={game.heroes[pendingLevelUpQueue[0].heroId]}
                choice={pendingLevelUpQueue[0]}
                skillsById={SECONDARY_SKILLS}
                assets={assets}
                onSelectSkill={(skillId: SecondarySkillId) => {
                  const current = pendingLevelUpQueue[0];
                  if (!current) return;
                  const res = resolveLevelUp(game, current.heroId, skillId);
                  playSfxSafe(res.sfx ?? 'level_up');
                  setPendingLevelUpQueue((prev) => {
                    const rest = prev.slice(1);
                    if (rest.length > 0) return rest;
                    const cp = game.players[game.currentPlayerIndex];
                    if (cp && cp.type === 'human') {
                      const extra: LevelUpChoice[] = [];
                      for (const hid of cp.heroIds) {
                        const h = game.heroes[hid];
                        if (h && h.alive && h.pendingLevelUps && h.pendingLevelUps.length > 0) {
                          extra.push(...h.pendingLevelUps);
                        }
                      }
                      return extra;
                    }
                    return [];
                  });
                  bump();
                }}
              />
            )}

          {activePrompt?.kind === 'treasure_chest' && (
            <TreasureChestModal
              heroName={game.heroes[activePrompt.heroId]?.name ?? 'Hero'}
              goldAmount={activePrompt.goldAmount}
              xpAmount={activePrompt.xpAmount}
              onChoose={(choice) => {
                const res = resolveChestChoice(
                  game,
                  activePrompt.heroId,
                  activePrompt.objectId,
                  choice,
                );
                playSfxSafe(res.sfx ?? 'pickup_treasure');
                if (res.prompt?.kind === 'level_up') {
                  handleAdventurePrompt(game, res.prompt);
                } else {
                  setActivePrompt(res.prompt ?? null);
                  checkPendingLevelUps(game);
                }
                bump();
              }}
            />
          )}

          {activePrompt?.kind === 'diplomacy_join' && currentPlayer && (
            <DiplomacyModal
              creature={CREATURES[activePrompt.creatureId] ?? null}
              creatureId={activePrompt.creatureId}
              count={activePrompt.count}
              costGold={activePrompt.costGold}
              playerGold={currentPlayer.resources.gold}
              assets={assets}
              onDecide={(accept) => {
                const res = resolveDiplomacyChoice(
                  game,
                  activePrompt.heroId,
                  activePrompt.objectId,
                  accept,
                );
                playSfxSafe(res.sfx ?? (accept ? 'recruit_unit' : 'combat_start'));
                setActivePrompt(null);
                bump();
              }}
            />
          )}

          {activePrompt?.kind === 'info' && (
            <InfoPromptModal
              title={activePrompt.title}
              message={activePrompt.message}
              onClose={() => {
                playSfxSafe('click');
                setActivePrompt(null);
              }}
            />
          )}

          {/* Hotseat Turn Handoff Privacy Overlay */}
          {game.turnPhase === 'hotseat_handoff' && currentPlayer && !game.victory && (
            <HotseatHandoffModal
              player={currentPlayer}
              date={game.date}
              onBeginTurn={() => {
                confirmHotseatHandoff(game);
                playSfxSafe('new_day');
                const h = game.activeHeroId ? game.heroes[game.activeHeroId] : null;
                if (h) {
                  setCurrentLayer(h.coord.layer);
                  adventureControllerRef.current?.setLayer(h.coord.layer);
                  adventureControllerRef.current?.centerOnTile(h.coord.x, h.coord.y, true);
                }
                checkPendingLevelUps(game);
                bump();
              }}
            />
          )}

          {/* Victory / Defeat Celebration Modal */}
          {game.victory && !hofOpen && (
            <VictoryDefeatModal
              victory={game.victory}
              isHumanVictory={
                game.players.find((p) => p.id === game.victory?.winnerPlayerId)?.type ===
                'human'
              }
              difficultyLabel={DIFFICULTY_CONFIGS[game.config.difficulty].label}
              scarcityLabel={RESOURCE_SCARCITY_CONFIGS[game.config.resourceScarcity].label}
              assets={assets}
              onOpenHallOfFame={() => setHofOpen(true)}
              onReturnToMenu={handleReturnToMenu}
            />
          )}

          {/* Right-Click Classic Inspect Tooltip */}
          {inspectTooltip && !combat && !openTown && (
            <RightClickInspectTooltip
              data={inspectTooltip}
              creaturesById={CREATURES}
              artifactsById={ARTIFACTS}
              onDismiss={() => setInspectTooltip(null)}
            />
          )}

          {/* Pause Menu Modal */}
          {pauseOpen && (
            <PauseMenuModal
              audioSettings={audioSettings}
              showGrid={showAdventureGrid}
              onToggleGrid={toggleAdventureGrid}
              onUpdateAudio={handleUpdateAudio}
              onResume={() => {
                playSfxSafe('click');
                setPauseOpen(false);
              }}
              onOpenSave={() => {
                playSfxSafe('click');
                setPauseOpen(false);
                setSaveLoadMode('save');
              }}
              onOpenLoad={() => {
                playSfxSafe('click');
                setPauseOpen(false);
                setSaveLoadMode('load');
              }}
              onOpenHallOfFame={() => {
                playSfxSafe('click');
                setPauseOpen(false);
                setHofOpen(true);
              }}
              onReturnToMenu={() => {
                playSfxSafe('click');
                handleReturnToMenu();
              }}
            />
          )}
        </>
      )}

      {/* Global Save / Load Modal (Accessible from Start Screen or Pause Menu) */}
      {saveLoadMode && (
        <SaveLoadModal
          mode={saveLoadMode}
          slots={saveSlots}
          canSave={Boolean(game)}
          onSaveSlot={(name) => void handleSaveSlot(name)}
          onLoadSlot={(id) => void handleLoadSlot(id)}
          onDeleteSlot={(id) => void handleDeleteSlot(id)}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onClose={() => {
            playSfxSafe('click');
            setSaveLoadMode(null);
          }}
        />
      )}

      {/* Global Hall of Fame Modal */}
      {hofOpen && (
        <HallOfFameModal
          entries={hofEntries}
          assets={assets}
          onClose={() => {
            playSfxSafe('click');
            setHofOpen(false);
          }}
        />
      )}
    </div>
  );
}

export default App;
