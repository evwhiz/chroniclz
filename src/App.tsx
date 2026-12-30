import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './ui/ui.css';
import {
  DIFFICULTY_CONFIGS,
  getFactionMeta,
  isCoreFaction,
  PLAYER_COLOR_HEX,
  RESOURCE_SCARCITY_CONFIGS,
  type AdventureAnimEvent,
  type AdventureObject,
  type ArtifactId,
  type ArtifactSlot,
  type AudioSettings,
  type BuildingId,
  type ChatMessage,
  type CombatState,
  type CoreFactionId,
  type CustomFactionBundle,
  type CustomFactionId,
  type CreatureId,
  type FactionId,
  type GameState,
  type HallOfFameEntry,
  type HeroState,
  type HexCoord,
  type LevelUpChoice,
  type MapCoord,
  type MapLayer,
  type MapTile,
  type MultiplayerCommand,
  type MultiplayerMode,
  type MusicMood,
  type NewGameConfig,
  type OnlineLobbyState,
  type PlayerState,
  type RemoteCombatSummary,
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
  getRegisteredCustomFactions,
  registerCustomFaction,
  subscribeCustomFactions,
  unregisterCustomFaction,
} from './data';
import { annotatePlannedPath, findPath, updateFogOfWar } from './map';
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
  deleteCustomFactionBundle,
  deleteSaveSlot,
  digForGrail,
  endTurn,
  enforceTurnTimeout,
  equipArtifact,
  evaluateVictory,
  exportSaveJson,
  getCombatAttackHoverPreview,
  getDimensionDoorValidTiles,
  getGuardingMonsterAt,
  getHallOfFame,
  getHeroEffectiveStats,
  getMapObjectVisitStatus,
  getMarketplaceRate,
  getMonsterGuardZone,
  getReachableHexes,
  getTavernHeroPreview,
  getValidCombatSpellTargets,
  hireHeroAtTavern,
  importCustomFactionJson,
  importSaveJson,
  initiateHeroExchange,
  interactWithObject,
  isCombatSideAuto,
  listCustomFactionBundles,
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
  saveCustomFactionBundle,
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
  OnlineSessionController,
  parseJoinCodeFromUrl,
} from './net';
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
  loadGraphicsQuality,
  minimapClientToTile,
  renderMinimap,
  saveGraphicsQuality,
  type CameraViewport,
  type GraphicsQuality,
  type SpellPreviewSpec,
} from './renderer';
import { audioEngine, ALL_SFX_NAMES } from './audio';
import {
  AdventureHoverTooltipBody,
  AdventureHud,
  AiPrivacyCurtain,
  CombatOverlay,
  DiplomacyModal,
  FactionBuilderModal,
  FloatingTooltipCard,
  HallOfFameModal,
  HeroModal,
  HeroTradeModal,
  HotseatHandoffModal,
  InfoPromptModal,
  KingdomOverviewModal,
  LevelUpModal,
  MatchChatDrawer,
  ObeliskPuzzleModal,
  OnlineDisconnectOverlay,
  OnlineLobbyModal,
  OnlineTopPill,
  OnlineTurnBanner,
  PauseMenuModal,
  RightClickInspectTooltip,
  SaveLoadModal,
  SpellbookModal,
  StartScreen,
  TouchInspectProvider,
  TownModal,
  TownPortalModal,
  TreasureChestModal,
  VictoryDefeatModal,
  buildTurnChecklist,
  computeArmyPower,
  computeThreatAssessment,
  getSpellMasteryForHero,
  pickNextTurnAction,
  resolveHumanSeatPlayer,
  summarizePathMoveCost,
  useHotkeys,
  useTouchInspect,
  type AiTurnBannerStatus,
  type CombatHoverPreviewState,
  type GuardedByInfo,
  type InspectTooltipData,
  type MoveCostPreview,
  type ObjectVisitStatusInfo,
  type OvernightReportData,
  type OvernightReportItem,
  type ThreatAssessment,
  type TownTabId,
  type TurnChecklistItem,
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
  threat: ThreatAssessment | null;
  moveCost: MoveCostPreview | null;
  isEnemyHero: boolean;
}

function arePlayersAllied(
  state: GameState,
  playerAId: string | null,
  playerBId: string | null,
): boolean {
  if (!playerAId || !playerBId) return false;
  if (playerAId === playerBId) return true;
  const a = state.players.find((p) => p.id === playerAId);
  const b = state.players.find((p) => p.id === playerBId);
  return Boolean(a && b && typeof a.team === 'number' && a.team === b.team);
}

function computeTileTacticalIntel(
  state: GameState,
  viewerPlayerId: string,
  activeHero: HeroState | null,
  coord: MapCoord,
  tile: MapTile,
  obj: AdventureObject | null,
  heroOnTile: HeroState | null,
  townOnTile: TownState | null,
  guardObj: AdventureObject | null,
): { threat: ThreatAssessment | null; moveCost: MoveCostPreview | null; isEnemyHero: boolean } {
  const ownActiveHero =
    activeHero && activeHero.alive && activeHero.ownerId === viewerPlayerId ? activeHero : null;
  const isEnemyHero = Boolean(
    heroOnTile && !arePlayersAllied(state, viewerPlayerId, heroOnTile.ownerId),
  );
  let enemyPower = 0;

  if (isEnemyHero && heroOnTile) {
    enemyPower = computeArmyPower(heroOnTile.army, CREATURES, heroOnTile, ARTIFACTS);
  } else if (obj?.type === 'neutral_stack' && !obj.consumed && obj.data.creatureId) {
    const def = CREATURES[obj.data.creatureId];
    if (def) {
      enemyPower = def.aiValue * Math.max(1, obj.data.stackCount ?? 1);
    }
  } else if (guardObj?.data.creatureId && obj?.id !== guardObj.id) {
    const def = CREATURES[guardObj.data.creatureId];
    if (def) {
      enemyPower = def.aiValue * Math.max(1, guardObj.data.stackCount ?? 1);
    }
  } else if (townOnTile && !arePlayersAllied(state, viewerPlayerId, townOnTile.ownerId)) {
    const defHero =
      (townOnTile.garrisonHeroId ? state.heroes[townOnTile.garrisonHeroId] ?? null : null) ??
      (townOnTile.visitingHeroId ? state.heroes[townOnTile.visitingHeroId] ?? null : null);
    if (defHero && defHero.alive) {
      enemyPower = computeArmyPower(defHero.army, CREATURES, defHero, ARTIFACTS);
    } else {
      enemyPower = computeArmyPower(townOnTile.garrisonArmy, CREATURES, null, ARTIFACTS);
    }
  }

  const threat =
    enemyPower > 0
      ? computeThreatAssessment(ownActiveHero, enemyPower, CREATURES, ARTIFACTS)
      : null;

  let moveCost: MoveCostPreview | null = null;
  if (
    ownActiveHero &&
    !ownActiveHero.garrisonedTownId &&
    tile.passable &&
    !(
      ownActiveHero.coord.layer === coord.layer &&
      ownActiveHero.coord.x === coord.x &&
      ownActiveHero.coord.y === coord.y
    )
  ) {
    const path = findPath(state, ownActiveHero, coord);
    moveCost = summarizePathMoveCost(path, ownActiveHero.movement);
  }

  return { threat, moveCost, isEnemyHero };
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
  const [puzzleRevealFromVisited, setPuzzleRevealFromVisited] = useState<number | null>(null);
  const [puzzleDiscoveryMessage, setPuzzleDiscoveryMessage] = useState<string | null>(null);
  const [townPortalOpen, setTownPortalOpen] = useState(false);
  const [townPortalSpellId, setTownPortalSpellId] = useState<SpellId>('town_portal');
  const [pendingDimensionDoor, setPendingDimensionDoor] = useState(false);
  const [pendingDimensionDoorSpellId, setPendingDimensionDoorSpellId] = useState<SpellId>('dimension_door');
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

  // Graphics quality preset state (auto-defaults to Balanced on touch devices)
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(() =>
    loadGraphicsQuality(),
  );
  const [combatTouchLockInfo, setCombatTouchLockInfo] = useState<{
    targetUnitId: string;
    approachCount: number;
    isRanged: boolean;
  } | null>(null);
  const [inspectedCombatUnitId, setInspectedCombatUnitId] = useState<string | null>(null);

  const graphicsQualityRef = useRef<GraphicsQuality>(graphicsQuality);
  graphicsQualityRef.current = graphicsQuality;

  const handleUpdateGraphicsQuality = useCallback((next: GraphicsQuality) => {
    setGraphicsQuality(next);
    graphicsQualityRef.current = next;
    saveGraphicsQuality(next);
    adventureControllerRef.current?.setGraphicsQuality(next);
    townControllerRef.current?.setGraphicsQuality(next);
    combatControllerRef.current?.setGraphicsQuality(next);
  }, []);

  // Pointer position tracking (used for right-click inspect popover placement)
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 300, y: 200 });
  const lastHumanPlayerIdRef = useRef<string | null>(null);
  const nextActionCursorIdRef = useRef<string | null>(null);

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
  const pendingOvernightByPlayerRef = useRef<Record<string, OvernightReportItem[]>>({});
  const [defendHandoff, setDefendHandoff] = useState<{
    playerId: string;
    attackerLabel: string;
  } | null>(null);

  // Multiplayer (Hotseat + Online WebRTC P2P / Local Broadcast) state
  const [multiplayerMode, setMultiplayerMode] = useState<MultiplayerMode>('single');
  const onlineSessionRef = useRef<OnlineSessionController | null>(null);
  const [onlineLobbyOpen, setOnlineLobbyOpen] = useState(false);
  const [customFactions, setCustomFactions] = useState<CustomFactionBundle[]>(() => getRegisteredCustomFactions());
  const [factionBuilderOpen, setFactionBuilderOpen] = useState(false);
  const [preselectedFaction, setPreselectedFaction] = useState<FactionId | null>(null);
  const [initialJoinCode, setInitialJoinCode] = useState<string | null>(null);
  const [onlineLobby, setOnlineLobby] = useState<OnlineLobbyState | null>(null);
  const [onlineRole, setOnlineRole] = useState<'host' | 'guest' | 'none'>('none');
  const [onlineLocalPlayerId, setOnlineLocalPlayerId] = useState<string | null>(null);
  const [onlineConnected, setOnlineConnected] = useState(false);
  const [onlineStatusError, setOnlineStatusError] = useState<string | null>(null);
  const [onlineStatusNotice, setOnlineStatusNotice] = useState<string | null>(null);
  const [onlineRemoteCombat, setOnlineRemoteCombat] = useState<RemoteCombatSummary | null>(null);
  const [onlineDisconnectedPlayerIds, setOnlineDisconnectedPlayerIds] = useState<string[]>([]);
  const [onlineChatMessages, setOnlineChatMessages] = useState<ChatMessage[]>([]);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const chatDrawerOpenRef = useRef(false);
  chatDrawerOpenRef.current = chatDrawerOpen;
  const [turnTimerRemaining, setTurnTimerRemaining] = useState<number | null>(null);
  const [latchedCombatSnapshot, setLatchedCombatSnapshot] = useState<{
    combat: CombatState;
    attackerHero: HeroState | null;
    defenderHero: HeroState | null;
    attackerPlayer: PlayerState | null;
    defenderPlayer: PlayerState | null;
  } | null>(null);
  const [inspectedCombatHero, setInspectedCombatHero] = useState<{
    side: 'attacker' | 'defender';
    heroId: string;
  } | null>(null);
  const [hoveredCombatHero, setHoveredCombatHero] = useState<{
    side: 'attacker' | 'defender';
    heroId: string;
    x: number;
    y: number;
  } | null>(null);
  const localTimerKeyRef = useRef<string>('');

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
  const isOnlineMode = multiplayerMode === 'online_host' || multiplayerMode === 'online_guest';
  const viewerPlayer = game
    ? isOnlineMode && onlineLocalPlayerId
      ? game.players.find((p) => p.id === onlineLocalPlayerId) ?? currentPlayer
      : currentPlayer
    : null;
  useEffect(() => {
    if (!game) {
      lastHumanPlayerIdRef.current = null;
      return;
    }
    if (
      lastHumanPlayerIdRef.current &&
      !game.players.some((p) => p.id === lastHumanPlayerIdRef.current)
    ) {
      lastHumanPlayerIdRef.current = null;
    }
    if (currentPlayer && currentPlayer.type === 'human' && !currentPlayer.eliminated) {
      lastHumanPlayerIdRef.current = currentPlayer.id;
    }
  }, [game, currentPlayer?.id, currentPlayer?.type, currentPlayer?.eliminated]);
  useEffect(() => {
    nextActionCursorIdRef.current = null;
  }, [game, game?.currentPlayerIndex, game?.date.month, game?.date.week, game?.date.day]);
  const seatPlayer = game
    ? resolveHumanSeatPlayer(game, {
        isOnlineMode,
        onlineLocalPlayerId,
        lastHumanPlayerId: lastHumanPlayerIdRef.current,
      })
    : null;
  const seatFaction = seatPlayer?.faction ?? 'castle';
  const turnChecklist: TurnChecklistItem[] =
    game && viewerPlayer ? buildTurnChecklist(game, viewerPlayer.id) : [];
  const nextActionItem: TurnChecklistItem | null = pickNextTurnAction(
    turnChecklist,
    nextActionCursorIdRef.current,
  );
  const isLocalPlayerTurn = !game
    ? false
    : isOnlineMode
      ? Boolean(
          onlineLocalPlayerId &&
            currentPlayer?.id === onlineLocalPlayerId &&
            game.turnPhase === 'player_turn',
        )
      : game.turnPhase === 'player_turn' && currentPlayer?.type === 'human';
  const livingHumanCount = game
    ? game.players.filter((p) => p.type === 'human' && !p.eliminated).length
    : 0;
  const isHotseatMode = !isOnlineMode && livingHumanCount > 1;
  const hasAlliedTeams = game
    ? (() => {
        const seen = new Set<number>();
        for (const p of game.players) {
          if (typeof p.team === 'number') {
            if (seen.has(p.team)) return true;
            seen.add(p.team);
          }
        }
        return false;
      })()
    : false;
  const activeHero =
    game && game.activeHeroId ? game.heroes[game.activeHeroId] ?? null : null;
  const openTown = game && openTownId ? game.towns[openTownId] ?? null : null;
  const activeThemeFaction = openTown?.faction ?? seatFaction;
  const activeThemeMeta = getFactionMeta(activeThemeFaction);
  const activeThemeTemplate = isCoreFaction(activeThemeFaction)
    ? activeThemeFaction
    : (activeThemeMeta.visualTemplate ?? 'castle');
  useEffect(() => {
    document.documentElement.dataset.faction = activeThemeTemplate;
    if (!isCoreFaction(activeThemeFaction)) {
      document.documentElement.style.setProperty('--faction-accent', activeThemeMeta.accentHex);
      document.documentElement.style.setProperty('--faction-accent-bright', activeThemeMeta.secondaryHex);
    } else {
      document.documentElement.style.removeProperty('--faction-accent');
      document.documentElement.style.removeProperty('--faction-accent-bright');
    }
    return () => {
      delete document.documentElement.dataset.faction;
      document.documentElement.style.removeProperty('--faction-accent');
      document.documentElement.style.removeProperty('--faction-accent-bright');
    };
  }, [activeThemeFaction, activeThemeMeta.accentHex, activeThemeMeta.secondaryHex, activeThemeTemplate]);
  const openHero = game && openHeroId ? game.heroes[openHeroId] ?? null : null;
  const rawCombat = game?.combat ?? null;
  const combat =
    rawCombat &&
    (!isOnlineMode ||
      (onlineLocalPlayerId !== null &&
        (rawCombat.attackerPlayerId === onlineLocalPlayerId ||
          rawCombat.defenderPlayerId === onlineLocalPlayerId)))
      ? rawCombat
      : null;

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

  const hydrateCustomFactions = useCallback((bundles?: CustomFactionBundle[]) => {
    for (const bundle of bundles ?? []) {
      registerCustomFaction(bundle);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeCustomFactions(() => {
      setCustomFactions(getRegisteredCustomFactions());
    });
    void listCustomFactionBundles()
      .then((bundles) => {
        for (const bundle of bundles) {
          registerCustomFaction(bundle);
        }
        setCustomFactions(getRegisteredCustomFactions());
      })
      .catch(() => {
        // Safe fallback in restricted environments
      });
    return unsubscribe;
  }, []);

  useEffect(() => {
    void refreshPersistence();
    const join = parseJoinCodeFromUrl();
    if (join) {
      setInitialJoinCode(join);
      setOnlineLobbyOpen(true);
    }
  }, [refreshPersistence]);

  // Cleanup timers & online session on unmount
  useEffect(() => {
    return () => {
      onlineSessionRef.current?.destroy();
      onlineSessionRef.current = null;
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
        const audioTheme: CoreFactionId = getFactionMeta(attacker?.faction ?? currentPlayer?.faction ?? 'castle').audioTheme ?? 'castle';
        mood = audioTheme === 'necropolis' || audioTheme === 'inferno' ? 'combat_necropolis' : 'combat_castle';
      } else if (openTown) {
        const audioTheme: CoreFactionId = getFactionMeta(openTown.faction).audioTheme ?? 'castle';
        mood = `town_${audioTheme}` as MusicMood;
      } else {
        const audioTheme: CoreFactionId = getFactionMeta(currentPlayer?.faction ?? 'castle').audioTheme ?? 'castle';
        mood = `adventure_${audioTheme}` as MusicMood;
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
      const online = multiplayerMode === 'online_host' || multiplayerMode === 'online_guest';
      const viewer = online && onlineLocalPlayerId
        ? state.players.find((p) => p.id === onlineLocalPlayerId) ?? activeP
        : activeP?.type === 'ai'
          ? state.players.find((p) => p.type === 'human' && !p.eliminated) ?? activeP
          : activeP;
      const hero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
      const plannedPath =
        hero && hero.alive && hero.ownerId === viewer?.id ? hero.plannedPath ?? [] : [];
      const pathBreakdown =
        hero && plannedPath.length > 0
          ? annotatePlannedPath(state, hero, plannedPath)
          : null;
      const dimensionDoorTiles =
        pendingDimensionDoor && hero && hero.alive && hero.ownerId === viewer?.id
          ? getDimensionDoorValidTiles(state, hero.id, pendingDimensionDoorSpellId)
          : [];

      if (adventureControllerRef.current) {
        adventureControllerRef.current.updateState(state, {
          activeLayer: layer,
          viewerPlayerId: viewer?.id,
          plannedPath,
          turn1EndIndex: pathBreakdown?.turn1EndIndex,
          dayBadges: pathBreakdown?.dayBadges,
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
      pendingDimensionDoorSpellId,
      showAdventureGrid,
      guardZoneTiles,
      pathTriggersCombat,
      exchangeHoverHeroId,
      multiplayerMode,
      onlineLocalPlayerId,
    ],
  );

  // Helper: enqueue multi-level choices strictly for the active local human player
  const enqueueLevelUpChoices = useCallback(
    (state: GameState, initialChoices: LevelUpChoice[] = []) => {
      const online = multiplayerMode === 'online_host' || multiplayerMode === 'online_guest';
      const localOwnerId =
        online && onlineLocalPlayerId
          ? onlineLocalPlayerId
          : state.players[state.currentPlayerIndex]?.type === 'human'
            ? state.players[state.currentPlayerIndex].id
            : null;
      if (!localOwnerId) return;

      const queue: LevelUpChoice[] = [];
      const seen = new Set<string>();

      const pushUnique = (choice: LevelUpChoice) => {
        const h = state.heroes[choice.heroId];
        if (!h || !h.alive || h.ownerId !== localOwnerId) return;
        const key = `${choice.heroId}:${choice.newLevel}`;
        if (!seen.has(key)) {
          seen.add(key);
          queue.push(choice);
        }
      };

      for (const c of initialChoices) {
        pushUnique(c);
      }
      const ownerP = state.players.find((p) => p.id === localOwnerId);
      if (ownerP && ownerP.type === 'human' && !ownerP.eliminated) {
        for (const hid of ownerP.heroIds) {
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
    [multiplayerMode, onlineLocalPlayerId],
  );

  // Helper: inspect any pending level ups for current local human player
  const checkPendingLevelUps = useCallback(
    (state: GameState) => {
      const online = multiplayerMode === 'online_host' || multiplayerMode === 'online_guest';
      const targetPlayer =
        online && onlineLocalPlayerId
          ? state.players.find((p) => p.id === onlineLocalPlayerId)
          : state.players[state.currentPlayerIndex];
      if (!targetPlayer || targetPlayer.type !== 'human') return;
      const pending: LevelUpChoice[] = [];
      for (const hid of targetPlayer.heroIds) {
        const h = state.heroes[hid];
        if (h && h.alive && h.pendingLevelUps && h.pendingLevelUps.length > 0) {
          pending.push(...h.pendingLevelUps);
        }
      }
      if (pending.length > 0) {
        enqueueLevelUpChoices(state, pending);
      }
    },
    [enqueueLevelUpChoices, multiplayerMode, onlineLocalPlayerId],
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
      if (prompt.kind === 'obelisk_puzzle') {
        clearAdventureHover();
        setPuzzleRevealFromVisited(prompt.previousObelisksVisited);
        setPuzzleDiscoveryMessage(prompt.message);
        setPuzzleOpen(true);
        return;
      }
      setActivePrompt(prompt);
    },
    [checkPendingLevelUps, clearAdventureHover, enqueueLevelUpChoices],
  );

  // Helper: replay visible AdventureAnimEvents received from Host/Local session
  const playAdventureAnimEvents = useCallback(
    (events: AdventureAnimEvent[]) => {
      for (const ev of events) {
        if (ev.sfx) playSfxSafe(ev.sfx);
        if (ev.kind === 'hero_move' && ev.heroId && ev.path && ev.path.length >= 2) {
          void adventureControllerRef.current?.animateHeroMove(ev.heroId, ev.path, 85);
        } else if (ev.kind === 'floating_text' && ev.coord && ev.text) {
          adventureControllerRef.current?.showFloatingText(ev.coord, ev.text, ev.colorHex);
        } else if (ev.kind === 'spell_cast' && ev.coord) {
          adventureControllerRef.current?.showFloatingText(
            ev.coord,
            'Spell Cast!',
            ev.colorHex ?? '#93c5fd',
          );
        }
      }
    },
    [],
  );

  // Helper: create/bind OnlineSessionController for Host or Guest
  const ensureOnlineSession = useCallback((): OnlineSessionController => {
    if (onlineSessionRef.current) return onlineSessionRef.current;
    const ctrl = new OnlineSessionController({
      onLobbyChange: (nextLobby, nextLocalPlayerId) => {
        setOnlineLobby(nextLobby);
        setOnlineLocalPlayerId(nextLocalPlayerId ?? ctrl.getLocalPlayerId());
        if (nextLobby?.status === 'in_game') {
          setOnlineLobbyOpen(false);
        }
      },
      onGameSync: (payload) => {
        const prevCombat = gameRef.current?.combat;
        hydrateCustomFactions(payload.state.customFactions);
        gameRef.current = payload.state;
        setOnlineLocalPlayerId(payload.localPlayerId);
        setOnlineRemoteCombat(payload.remoteCombat);
        setOnlineDisconnectedPlayerIds(payload.disconnectedPlayerIds);
        setTurnTimerRemaining(payload.turnTimerRemaining);
        setMultiplayerMode(payload.isHost ? 'online_host' : 'online_guest');
        setOnlineLobbyOpen(false);

        // Latch finished combat snapshot for non-dismissing participant in PvP battles
        if (payload.state.combat?.phase === 'ended') {
          const c = payload.state.combat;
          setLatchedCombatSnapshot({
            combat: c,
            attackerHero: c.attackerHeroId ? payload.state.heroes[c.attackerHeroId] ?? null : null,
            defenderHero: c.defenderHeroId ? payload.state.heroes[c.defenderHeroId] ?? null : null,
            attackerPlayer: payload.state.players.find((p) => p.id === c.attackerPlayerId) ?? null,
            defenderPlayer: c.defenderPlayerId
              ? payload.state.players.find((p) => p.id === c.defenderPlayerId) ?? null
              : null,
          });
        } else if (prevCombat?.phase === 'ended' && !payload.state.combat) {
          // Keep latched summary visible so the other player can dismiss cleanly
        } else if (!payload.state.combat) {
          setLatchedCombatSnapshot(null);
        }

        if (payload.animEvents.length > 0) {
          playAdventureAnimEvents(payload.animEvents);
        }
        if (payload.combatEvents.length > 0) {
          for (const ce of payload.combatEvents) {
            if (ce.sfx) playSfxSafe(ce.sfx);
            if (ce.kind === 'spell' && ce.spellId && ce.hexes && ce.side) {
              void combatControllerRef.current?.animateSpellCast(ce.spellId, ce.hexes, ce.side);
            }
          }
        }
        if (payload.levelUpChoices.length > 0) {
          enqueueLevelUpChoices(payload.state, payload.levelUpChoices);
        }
        if (payload.overnightItems.length > 0) {
          showOvernightReport({
            dayLabel: `M${payload.state.date.month} · W${payload.state.date.week} · D${payload.state.date.day}`,
            items: payload.overnightItems,
          });
        }
        bump();
      },
      onTimerSync: (remaining) => setTurnTimerRemaining(remaining),
      onChat: (msgs) => {
        setOnlineChatMessages(msgs);
        if (!chatDrawerOpenRef.current) {
          setUnreadChatCount((c) => c + 1);
        }
      },
      onPrompt: (prompt) => {
        const st = gameRef.current;
        if (st) handleAdventurePrompt(st, prompt);
      },
      onExchangeOpened: (ex) => {
        playSfxSafe(ex.sharedSpells.length > 0 ? 'spell_buff' : 'click');
        setTradeState(ex);
      },
      onCommandAck: (ack) => {
        if (ack.sfx) playSfxSafe(ack.sfx);
        if (ack.townNotice) showTownNotice(ack.townNotice);
        if (ack.combatToast) showCombatToast(ack.combatToast);
        if (!ack.ok && !ack.townNotice && !ack.combatToast && ack.message) {
          setActivePrompt({ kind: 'info', title: 'Action Unavailable', message: ack.message });
        }
      },
      onStatusChange: (status) => {
        setOnlineRole(status.role);
        setOnlineLocalPlayerId(status.localPlayerId);
        setOnlineConnected(status.connected);
        setOnlineStatusError(status.error);
        setOnlineStatusNotice(status.notice);
        if (status.role === 'host') setMultiplayerMode('online_host');
        else if (status.role === 'guest') setMultiplayerMode('online_guest');
      },
      onHostClosed: (reason) => {
        setOnlineStatusError(reason);
        setOnlineLobby(null);
        setOnlineRole('none');
        setOnlineLocalPlayerId(null);
        setMultiplayerMode('single');
        gameRef.current = null;
        setActivePrompt({ kind: 'info', title: 'Room Closed', message: reason });
        bump();
      },
    });
    onlineSessionRef.current = ctrl;
    return ctrl;
  }, [
    bump,
    enqueueLevelUpChoices,
    handleAdventurePrompt,
    playAdventureAnimEvents,
    showCombatToast,
    showOvernightReport,
    showTownNotice,
  ]);

  // Unified Command Dispatcher (Guest -> Host P2P | Host -> Authoritative Broadcast | Local -> Direct)
  const dispatchOnlineCommand = useCallback(
    (cmd: MultiplayerCommand) => {
      const ctrl = onlineSessionRef.current;
      if (!ctrl) return false;
      if (multiplayerMode === 'online_guest') {
        ctrl.sendCommand(cmd);
        return true;
      }
      if (multiplayerMode === 'online_host') {
        const res = ctrl.dispatchHostCommand(cmd);
        if (res.sfx) playSfxSafe(res.sfx);
        if (res.townNotice) showTownNotice(res.townNotice);
        if (res.combatToast) showCombatToast(res.combatToast);
        if (res.prompt && gameRef.current) handleAdventurePrompt(gameRef.current, res.prompt);
        if (res.exchange) setTradeState(res.exchange);
        bump();
        return res.ok;
      }
      return false;
    },
    [bump, handleAdventurePrompt, multiplayerMode, showCombatToast, showTownNotice],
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

    if (isOnlineMode) {
      if (!isLocalPlayerTurn || hero.ownerId !== onlineLocalPlayerId) return;
      const planned = [...hero.plannedPath];
      hero.plannedPath = [];
      clearAdventureHover();
      dispatchOnlineCommand({ type: 'move_hero', heroId: hero.id, path: planned });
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
        const walkedPlanned =
          prevPlanned.length > 0 &&
          prevPlanned[0].x === startCoord.x &&
          prevPlanned[0].y === startCoord.y &&
          prevPlanned[0].layer === startCoord.layer
            ? prevPlanned.slice(1)
            : prevPlanned;
        const animCoords: MapCoord[] = [
          startCoord,
          ...walkedPlanned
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
  }, [
    bump,
    clearAdventureHover,
    currentLayer,
    dispatchOnlineCommand,
    handleAdventurePrompt,
    isLocalPlayerTurn,
    isOnlineMode,
    onlineLocalPlayerId,
    openHeroTrade,
  ]);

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
      state.turnPhase === 'hotseat_handoff' ||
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

    const cp = viewerPlayer ?? state.players[state.currentPlayerIndex];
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
      if (gameRef.current !== state || isMovingHeroRef.current) return;
      const intel = computeTileTacticalIntel(
        state,
        cp.id,
        activeH,
        coord,
        tile,
        obj,
        heroOnTile,
        townOnTile,
        guardObj,
      );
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
        threat: intel.threat,
        moveCost: intel.moveCost,
        isEnemyHero: intel.isEnemyHero,
      });
    }, 220);
  };

  // Ref for latest tile click handler (avoid remounting PixiJS when state updates)
  const tileClickHandlerRef = useRef<(coord: MapCoord, button: 'left' | 'right') => void>(() => {});
  tileClickHandlerRef.current = (coord: MapCoord, button: 'left' | 'right') => {
    const state = gameRef.current;
    if (!state || state.combat || state.turnPhase === 'hotseat_handoff') return;
    const cp = viewerPlayer ?? state.players[state.currentPlayerIndex];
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
      const intel =
        fogState > 0
          ? computeTileTacticalIntel(
              state,
              cp.id,
              activeH,
              coord,
              tile,
              obj,
              heroOnTile,
              townOnTile,
              guardObj,
            )
          : { threat: null, moveCost: null, isEnemyHero: false };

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
        threat: intel.threat,
        moveCost: intel.moveCost,
        isEnemyHero: intel.isEnemyHero,
        fogState,
      });
      return;
    }

    // Left-click actions require active local player turn
    if (state.turnPhase !== 'player_turn' || !isLocalPlayerTurn) return;

    // Left click dismisses tooltip
    setInspectTooltip(null);

    // If casting Dimension Door (or mimicked custom spell), teleport to clicked tile!
    if (pendingDimensionDoor && state.activeHeroId) {
      const ddSpellId = pendingDimensionDoorSpellId;
      const ddName = SPELLS[ddSpellId]?.name ?? 'Dimension Door';
      setPendingDimensionDoor(false);
      if (isOnlineMode) {
        dispatchOnlineCommand({
          type: 'cast_adventure_spell',
          heroId: state.activeHeroId,
          spellId: ddSpellId,
          targetCoord: coord,
        });
        return;
      }
      const res = castAdventureSpell(state, state.activeHeroId, ddSpellId, {
        targetCoord: coord,
      });
      playSfxSafe(res.sfx ?? (res.ok ? 'portal' : 'error'));
      if (res.ok) {
        adventureControllerRef.current?.centerOnTile(coord.x, coord.y, false);
        adventureControllerRef.current?.showFloatingText(coord, `${ddName}!`, '#93c5fd');
      } else {
        setActivePrompt({ kind: 'info', title: ddName, message: res.message });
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
    const rawActiveH = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
    const activeH = rawActiveH && !rawActiveH.garrisonedTownId ? rawActiveH : null;
    if (clickedFriendlyHero && activeH && clickedFriendlyHero.id !== activeH.id) {
      if (canHeroesTrade(state, activeH.id, clickedFriendlyHero.id)) {
        pendingExchangeHeroIdRef.current = null;
        if (isOnlineMode) {
          if (!isLocalPlayerTurn) return;
          dispatchOnlineCommand({
            type: 'initiate_exchange',
            heroAId: activeH.id,
            heroBId: clickedFriendlyHero.id,
          });
          return;
        }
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
    const rawHero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
    const hero = rawHero && !rawHero.garrisonedTownId ? rawHero : null;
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

    const controller = new AdventureCanvasController(
      {
        onTileClick: (coord, button) => tileClickHandlerRef.current(coord, button),
        onTileHover: (coord, screenX, screenY) =>
          tileHoverHandlerRef.current(coord, screenX, screenY),
        onTileInspect: (coord, screenX, screenY) => {
          pointerPosRef.current = { x: screenX, y: screenY };
          tileClickHandlerRef.current(coord, 'right');
        },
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
      },
      undefined,
      graphicsQualityRef.current,
    );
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
    const controller = new TownCanvasController(
      {
        onBuildingClick: (buildingId) => {
          playSfxSafe('click');
          setTownTab(mapBuildingToTownTab(buildingId));
        },
      },
      undefined,
      graphicsQualityRef.current,
    );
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

  // Determine if local human controls current combat unit (online- & PvP-aware)
  const isHumanCombatTurn = useMemo(() => {
    if (!game || !combat || combat.phase !== 'active') return false;
    const unit = combat.units.find((u) => u.id === combat.activeUnitId);
    if (!unit) return false;
    const sidePlayerId =
      unit.side === 'attacker' ? combat.attackerPlayerId : combat.defenderPlayerId;
    if (!sidePlayerId) return false;
    if (isOnlineMode) {
      return Boolean(onlineLocalPlayerId && sidePlayerId === onlineLocalPlayerId);
    }
    const p = game.players.find((pl) => pl.id === sidePlayerId);
    return p?.type === 'human';
  }, [game, combat, isOnlineMode, onlineLocalPlayerId, rev]);

  const localCombatAuto = useMemo(() => {
    if (!combat) return false;
    if (isOnlineMode && onlineLocalPlayerId) {
      if (combat.attackerPlayerId === onlineLocalPlayerId) {
        return isCombatSideAuto(combat, 'attacker');
      }
      if (combat.defenderPlayerId === onlineLocalPlayerId) {
        return isCombatSideAuto(combat, 'defender');
      }
      return combat.autoCombat;
    }
    const activeUnit = combat.units.find((u) => u.id === combat.activeUnitId);
    return activeUnit ? isCombatSideAuto(combat, activeUnit.side) : combat.autoCombat;
  }, [combat, isOnlineMode, onlineLocalPlayerId, rev]);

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
      !(activeUnit && isCombatSideAuto(c, activeUnit.side)) &&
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
    if (!state || !state.combat || state.combat.phase !== 'active') {
      return;
    }
    if (!isHumanCombatTurn) return;

    const c = state.combat;
    const activeUnit = c.units.find((u) => u.id === c.activeUnitId);
    if (!activeUnit || isCombatSideAuto(c, activeUnit.side)) return;

    // 1. Casting armed spell (engine preserves mana & cast if invalid target!)
    if (selectedCombatSpellId) {
      if (isOnlineMode) {
        dispatchOnlineCommand({
          type: 'combat_action',
          action: {
            type: 'cast_spell',
            spellId: selectedCombatSpellId,
            targetHex: hex,
            targetUnitId,
          },
        });
        setSelectedCombatSpellId(null);
        setCombatToast(null);
        return;
      }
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
        if (isOnlineMode) {
          dispatchOnlineCommand({
            type: 'combat_action',
            action: {
              type: actionType,
              unitId: activeUnit.id,
              targetUnitId: target.id,
              targetHex: hex,
              attackFromHex,
            },
          });
          return;
        }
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
    if (isOnlineMode) {
      dispatchOnlineCommand({
        type: 'combat_action',
        action: {
          type: 'move',
          unitId: activeUnit.id,
          targetHex: hex,
        },
      });
      return;
    }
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
    setInspectedCombatUnitId(null);
    setInspectedCombatHero(null);
    setHoveredCombatHero(null);
    if (!combatId || !combatHostEl || !gameRef.current?.combat) return;
    const controller = new CombatCanvasController(
      {
        onHexClick: (hex, attackFromHex, targetUnitId) =>
          combatClickHandlerRef.current(hex, attackFromHex, targetUnitId),
        onHexHover: (hex, attackFromHex, targetUnitId, screenX, screenY) =>
          combatHoverHandlerRef.current(hex, attackFromHex, targetUnitId, screenX, screenY),
        onUnitRightClick: (unit) => {
          setCombatHoverPreview(null);
          setInspectedCombatHero(null);
          setInspectedCombatUnitId(unit.id);
        },
        onHeroClick: (side, hero) => {
          setHoveredCombatHero(null);
          setInspectedCombatUnitId(null);
          setInspectedCombatHero((prev) =>
            prev?.heroId === hero.id ? null : { side, heroId: hero.id },
          );
        },
        onHeroHover: (side, hero, sx, sy) => {
          setHoveredCombatHero(
            hero ? { side, heroId: hero.id, x: sx ?? 0, y: sy ?? 0 } : null,
          );
        },
        onTouchLockChange: (info) => setCombatTouchLockInfo(info),
      },
      undefined,
      graphicsQualityRef.current,
    );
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
          attackerHero: c.attackerHeroId ? st.heroes[c.attackerHeroId] ?? null : null,
          defenderHero: c.defenderHeroId ? st.heroes[c.defenderHeroId] ?? null : null,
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

  // Automated combat step runner (Host/Local ONLY — never on online Guest; respects per-side PvP auto!)
  useEffect(() => {
    if (!game || !rawCombat || rawCombat.phase !== 'active') return;
    if (defendHandoff) return;
    if (multiplayerMode === 'online_guest') return;

    const activeUnit = rawCombat.units.find((u) => u.id === rawCombat.activeUnitId);
    if (!activeUnit) return;
    const sidePlayerId =
      activeUnit.side === 'attacker' ? rawCombat.attackerPlayerId : rawCombat.defenderPlayerId;
    const sidePlayer = sidePlayerId
      ? game.players.find((pl) => pl.id === sidePlayerId)
      : undefined;
    const shouldStepAi =
      isCombatSideAuto(rawCombat, activeUnit.side) || sidePlayer?.type !== 'human';
    if (!shouldStepAi) return;

    const timer = window.setTimeout(() => {
      const st = gameRef.current;
      if (!st || !st.combat || st.combat.phase !== 'active') return;
      if (multiplayerMode === 'online_host' && onlineSessionRef.current) {
        onlineSessionRef.current.runHostAutoCombatStep((s) => stepAutoCombat(s));
        return;
      }
      const res = stepAutoCombat(st);
      if (res.sfx) playSfxSafe(res.sfx);
      if (res.ended) {
        playSfxSafe(res.outcome?.winner === 'attacker' ? 'combat_win' : 'combat_lose');
        setCombatHoverPreview(null);
      }
      bump();
    }, 320);

    return () => window.clearTimeout(timer);
  }, [game, rawCombat, defendHandoff, multiplayerMode, rev, bump]);

  // Local / Hotseat 1-second per-turn timer countdown (Online mode uses Host authoritative timer)
  useEffect(() => {
    if (!game || isOnlineMode || game.victory) {
      if (!isOnlineMode) setTurnTimerRemaining(null);
      return;
    }
    const configured = game.config.turnTimerSeconds ?? 0;
    if (configured <= 0) {
      setTurnTimerRemaining(null);
      return;
    }
    const key =
      game.combat && game.combat.phase === 'active'
        ? `c:${game.combat.id}:${game.combat.round}:${game.combat.activeUnitId ?? ''}`
        : game.turnPhase === 'player_turn'
          ? `t:${game.date.totalDays}:${game.currentPlayerIndex}`
          : 'idle';
    if (key === 'idle' || defendHandoff) {
      return;
    }
    if (localTimerKeyRef.current !== key) {
      localTimerKeyRef.current = key;
      setTurnTimerRemaining(configured);
    }

    const interval = window.setInterval(() => {
      setTurnTimerRemaining((prev) => {
        if (prev === null) return configured;
        const next = Math.max(0, prev - 1);
        if (next === 0 && gameRef.current) {
          enforceTurnTimeout(gameRef.current, { isOnline: false });
          localTimerKeyRef.current = '';
          bump();
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [game, isOnlineMode, defendHandoff, rev, bump]);

  // AI Turn Runner on Adventure Map (Local / Hotseat ONLY — Online Host runs AI inside OnlineSessionController!)
  useEffect(() => {
    if (
      !game ||
      isOnlineMode ||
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
        isOnlineMode ||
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

          const humanCount = st.players.filter((p) => p.type === 'human' && !p.eliminated).length;
          const privateHotseat = humanCount > 1;
          const aiColorHex = PLAYER_COLOR_HEX[aiPlayer.color].light;
          setAiTurnStatus({
            playerName: aiPlayer.name,
            playerColor: aiPlayer.color,
            faction: aiPlayer.faction,
            actionText: privateHotseat ? 'Concealed AI turn in progress…' : 'Plotting strategy…',
            isSkipping: false,
          });

          const res = runAiTurn(st);

          // Route visible enemy actions to EACH player's isolated overnight report queue
          for (const step of res.steps ?? []) {
            if (
              step.kind !== 'move' &&
              step.kind !== 'capture_mine' &&
              step.kind !== 'capture_town' &&
              step.kind !== 'combat_human'
            ) {
              continue;
            }
            const viewers = step.visibleToPlayerIds ?? [];
            for (const vid of viewers) {
              const bucket = pendingOvernightByPlayerRef.current[vid] ?? [];
              bucket.push({
                kind: step.kind,
                text: step.summary,
                colorHex: aiColorHex,
              });
              pendingOvernightByPlayerRef.current[vid] = bucket.slice(-8);
            }
          }

          // In single-human mode, animate visible enemy steps directly on the canvas.
          // In multi-human Hotseat, keep the opaque AI Privacy Curtain up so P1 never sees P2's map!
          if (!privateHotseat) {
            const visibleSteps = (res.steps ?? []).filter((step) => step.visibleToHuman);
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
          }

          if (gameRef.current !== st) return;

          // If AI attacked a human player, stop immediately so human defends interactively!
          if (res.pausedForHumanCombat || st.combat) {
            playSfxSafe('combat_start');
            if (privateHotseat && st.combat?.defenderPlayerId) {
              const atkHero = st.combat.attackerHeroId ? st.heroes[st.combat.attackerHeroId] : null;
              setDefendHandoff({
                playerId: st.combat.defenderPlayerId,
                attackerLabel: atkHero?.name ?? aiPlayer.name,
              });
            }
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
          if (nextP?.type === 'human' && st.turnPhase === 'player_turn') {
            const h = st.activeHeroId ? st.heroes[st.activeHeroId] : null;
            const t = !h && st.activeTownId ? st.towns[st.activeTownId] : null;
            const focus = h?.coord ?? t?.coord;
            if (focus) {
              setCurrentLayer(focus.layer);
              adventureControllerRef.current?.setLayer(focus.layer);
              adventureControllerRef.current?.centerOnTile(focus.x, focus.y, false);
            }

            // Show Overnight Report toast for THIS player ONLY
            const collected = (pendingOvernightByPlayerRef.current[nextP.id] ?? []).slice(-6);
            pendingOvernightByPlayerRef.current[nextP.id] = [];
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
    isOnlineMode,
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
      onlineSessionRef.current?.destroy();
      onlineSessionRef.current = null;
      const nextState = createNewGame(config);
      gameRef.current = nextState;
      const humans = config.players.filter((p) => p.type === 'human').length;
      setMultiplayerMode(humans > 1 ? 'hotseat' : 'single');
      setOnlineRole('none');
      setOnlineLobby(null);
      setOnlineLobbyOpen(false);
      setOnlineLocalPlayerId(null);
      setOnlineRemoteCombat(null);
      setOnlineDisconnectedPlayerIds([]);
      setLatchedCombatSnapshot(null);
      setDefendHandoff(null);
      localTimerKeyRef.current = '';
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
      pendingOvernightByPlayerRef.current = {};
      isRunningAiTurnRef.current = false;
      skipAiAnimRef.current = false;
      clearAdventureHover();
      setCurrentLayer(0);
      playSfxSafe('new_day');
      void saveAutosave(nextState).then(() => refreshPersistence());
      bump();
    },
    [bump, clearAdventureHover, dismissOvernightReport, refreshPersistence],
  );

  const handleReturnToMenu = useCallback(() => {
    if (onlineRole === 'host') {
      onlineSessionRef.current?.closeRoomAsHost('Host returned to menu.');
    } else {
      onlineSessionRef.current?.destroy();
    }
    onlineSessionRef.current = null;
    setMultiplayerMode('single');
    setOnlineRole('none');
    setOnlineLobby(null);
    setOnlineLobbyOpen(false);
    setOnlineLocalPlayerId(null);
    setOnlineRemoteCombat(null);
    setOnlineDisconnectedPlayerIds([]);
    setOnlineChatMessages([]);
    setChatDrawerOpen(false);
    setUnreadChatCount(0);
    setLatchedCombatSnapshot(null);
    setDefendHandoff(null);
    setTurnTimerRemaining(null);
    localTimerKeyRef.current = '';
    pendingOvernightByPlayerRef.current = {};
    gameRef.current = null;
    setOpenTownId(null);
    setOpenHeroId(null);
    setTradeState(null);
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
  }, [bump, clearAdventureHover, onlineRole]);

  const handleEndTurn = useCallback(() => {
    const state = gameRef.current;
    if (!state || state.combat || state.turnPhase !== 'player_turn') return;
    if (isOnlineMode) {
      if (!isLocalPlayerTurn) return;
      setInspectTooltip(null);
      clearAdventureHover();
      setPendingDimensionDoor(false);
      dismissOvernightReport();
      dispatchOnlineCommand({ type: 'end_turn' });
      return;
    }
    setInspectTooltip(null);
    clearAdventureHover();
    setPendingDimensionDoor(false);
    dismissOvernightReport();
    const res = endTurn(state);
    if (res.dayAdvanced) {
      playSfxSafe(state.date.day === 1 ? 'new_week' : 'new_day');
      void saveAutosave(state).then(() => refreshPersistence());
    } else {
      playSfxSafe('click');
    }
    const nextPlayer = state.players[state.currentPlayerIndex];
    if (nextPlayer?.type === 'human' && state.turnPhase === 'player_turn') {
      const hero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
      if (hero) {
        setCurrentLayer(hero.coord.layer);
        adventureControllerRef.current?.setLayer(hero.coord.layer);
        adventureControllerRef.current?.centerOnTile(hero.coord.x, hero.coord.y, false);
      }
    }
    bump();
  }, [
    bump,
    clearAdventureHover,
    dismissOvernightReport,
    dispatchOnlineCommand,
    isLocalPlayerTurn,
    isOnlineMode,
    refreshPersistence,
  ]);

  const handleSelectHero = useCallback(
    (heroId: string) => {
      const state = gameRef.current;
      if (!state) return;
      const hero = state.heroes[heroId];
      if (!hero || !hero.alive) return;
      if (hero.garrisonedTownId && state.towns[hero.garrisonedTownId]) {
        const town = state.towns[hero.garrisonedTownId];
        state.activeTownId = town.id;
        setOpenTownId(town.id);
        setTownTab('build');
        playSfxSafe('click');
        if (town.coord.layer !== currentLayer) {
          setCurrentLayer(town.coord.layer);
          adventureControllerRef.current?.setLayer(town.coord.layer);
        }
        adventureControllerRef.current?.centerOnTile(town.coord.x, town.coord.y, false);
        bump();
        return;
      }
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
    const cp = viewerPlayer ?? state.players[state.currentPlayerIndex];
    if (!cp) return;
    const aliveIds = cp.heroIds.filter(
      (id) => state.heroes[id]?.alive && !state.heroes[id]?.garrisonedTownId,
    );
    if (aliveIds.length === 0) return;
    const currIdx = state.activeHeroId ? aliveIds.indexOf(state.activeHeroId) : -1;
    const nextId = aliveIds[(currIdx + 1) % aliveIds.length];
    handleSelectHero(nextId);
  }, [handleSelectHero, viewerPlayer]);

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

  const handleSelectChecklistItem = useCallback(
    (item: TurnChecklistItem) => {
      nextActionCursorIdRef.current = item.id;
      if (item.kind === 'hero') {
        handleSelectHero(item.targetId);
        return;
      }
      handleSelectTown(item.targetId);
      if (isLocalPlayerTurn) {
        clearAdventureHover();
        setOpenTownId(item.targetId);
        setTownTab('build');
      }
    },
    [clearAdventureHover, handleSelectHero, handleSelectTown, isLocalPlayerTurn],
  );

  const handleNextAction = useCallback(() => {
    if (!isLocalPlayerTurn) return;
    const state = gameRef.current;
    if (!state) return;
    const cp = viewerPlayer ?? state.players[state.currentPlayerIndex];
    if (!cp) return;
    const fresh = buildTurnChecklist(state, cp.id);
    const next = pickNextTurnAction(fresh, nextActionCursorIdRef.current);
    if (!next) return;
    handleSelectChecklistItem(next);
  }, [handleSelectChecklistItem, isLocalPlayerTurn, viewerPlayer]);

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
    const cp = viewerPlayer ?? state.players[state.currentPlayerIndex];
    if (!cp || cp.townIds.length === 0) return;
    const currIdx = openTownId
      ? cp.townIds.indexOf(openTownId)
      : state.activeTownId
        ? cp.townIds.indexOf(state.activeTownId)
        : 0;
    const prevId = cp.townIds[(currIdx - 1 + cp.townIds.length) % cp.townIds.length];
    handleSwitchTown(prevId);
  }, [handleSwitchTown, openTownId, viewerPlayer]);

  const handleNextTown = useCallback(() => {
    const state = gameRef.current;
    if (!state) return;
    const cp = viewerPlayer ?? state.players[state.currentPlayerIndex];
    if (!cp || cp.townIds.length === 0) return;
    const currIdx = openTownId
      ? cp.townIds.indexOf(openTownId)
      : state.activeTownId
        ? cp.townIds.indexOf(state.activeTownId)
        : -1;
    const nextId = cp.townIds[(currIdx + 1) % cp.townIds.length];
    handleSwitchTown(nextId);
  }, [handleSwitchTown, openTownId, viewerPlayer]);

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
    if (isOnlineMode) {
      if (!isLocalPlayerTurn) return;
      dispatchOnlineCommand({ type: 'dig_grail', heroId: state.activeHeroId });
      return;
    }
    const res = digForGrail(state, state.activeHeroId);
    playSfxSafe(res.sfx);
    if (res.prompt) {
      setActivePrompt(res.prompt);
    } else if (res.message) {
      setActivePrompt({ kind: 'info', title: 'Excavation Result', message: res.message });
    }
    bump();
  }, [bump, dispatchOnlineCommand, isLocalPlayerTurn, isOnlineMode]);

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
          if (isOnlineMode) {
            dispatchOnlineCommand({
              type: 'combat_action',
              action: { type: 'cast_spell', spellId },
            });
            return;
          }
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
      if (!state.activeHeroId || !isLocalPlayerTurn) return;
      setSpellbookOpen(false);
      clearAdventureHover();

      const behaviorId = spell.mimicSpellId ?? spellId;
      if (behaviorId === 'dimension_door') {
        const validTiles = getDimensionDoorValidTiles(state, state.activeHeroId, spellId);
        if (validTiles.length === 0) {
          playSfxSafe('error');
          setActivePrompt({
            kind: 'info',
            title: spell.name,
            message: `No explored passable destination tiles within ${spell.name} range.`,
          });
          return;
        }
        setPendingDimensionDoorSpellId(spellId);
        setPendingDimensionDoor(true);
        playSfxSafe('click');
        return;
      }

      if (behaviorId === 'town_portal') {
        const cp = viewerPlayer ?? state.players[state.currentPlayerIndex];
        setTownPortalSpellId(spellId);
        if (cp && cp.townIds.length > 1) {
          setTownPortalOpen(true);
          playSfxSafe('click');
          return;
        }
        const targetTownId = cp?.townIds[0];
        if (isOnlineMode) {
          dispatchOnlineCommand({
            type: 'cast_adventure_spell',
            heroId: state.activeHeroId,
            spellId,
            targetTownId,
          });
          return;
        }
        const res = castAdventureSpell(state, state.activeHeroId, spellId, {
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
          setActivePrompt({ kind: 'info', title: spell.name, message: res.message });
        }
        bump();
        return;
      }

      if (isOnlineMode) {
        dispatchOnlineCommand({
          type: 'cast_adventure_spell',
          heroId: state.activeHeroId,
          spellId,
        });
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
    [
      bump,
      clearAdventureHover,
      dispatchOnlineCommand,
      isLocalPlayerTurn,
      isOnlineMode,
      showCombatToast,
      viewerPlayer,
    ],
  );

  // ---------------------------------------------------------------------------
  // Save / Load Handlers
  // ---------------------------------------------------------------------------

  const handleSaveSlot = useCallback(
    async (slotName: string) => {
      const state =
        onlineRole === 'host'
          ? onlineSessionRef.current?.getGameState() ?? gameRef.current
          : gameRef.current;
      if (!state) return;
      const slotId = `slot_${Date.now()}`;
      await saveGameToSlot(state, slotId, slotName);
      playSfxSafe('pickup_treasure');
      await refreshPersistence();
      setSaveLoadMode(null);
    },
    [onlineRole, refreshPersistence],
  );

  const handleLoadSlot = useCallback(
    async (slotId: string) => {
      const loaded = await loadGameFromSlot(slotId);
      if (!loaded) {
        playSfxSafe('error');
        return;
      }
      hydrateCustomFactions(loaded.state.customFactions);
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
    [bump, clearAdventureHover, hydrateCustomFactions],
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
      hydrateCustomFactions(parsed.state.customFactions);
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
    [bump, clearAdventureHover, hydrateCustomFactions],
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
      onlineLobbyOpen ||
      factionBuilderOpen ||
      Boolean(defendHandoff) ||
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
    onNextAction: handleNextAction,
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
      } else if (!isLocalPlayerTurn) {
        return;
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
        if (isOnlineMode) {
          dispatchOnlineCommand({ type: 'combat_action', action: { type: 'wait' } });
          return;
        }
        const res = performCombatAction(gameRef.current, { type: 'wait' });
        playSfxSafe(res.sfx ?? 'click');
        bump();
      }
    },
    onDefend: () => {
      if (gameRef.current?.combat && isHumanCombatTurn) {
        if (isOnlineMode) {
          dispatchOnlineCommand({ type: 'combat_action', action: { type: 'defend' } });
          return;
        }
        const res = performCombatAction(gameRef.current, { type: 'defend' });
        playSfxSafe(res.sfx ?? 'click');
        bump();
      }
    },
    onToggleAutoCombat: () => {
      if (gameRef.current?.combat) {
        if (isOnlineMode) {
          dispatchOnlineCommand({
            type: 'combat_action',
            action: { type: 'toggle_auto_combat' },
          });
          return;
        }
        performCombatAction(gameRef.current, { type: 'toggle_auto_combat' });
        playSfxSafe('click');
        bump();
      }
    },
    onPause: () => setPauseOpen((v) => !v),
    onSpaceAction: () => {
      const st = gameRef.current;
      if (!st || !st.activeHeroId || !isLocalPlayerTurn) return;
      if (isOnlineMode) {
        dispatchOnlineCommand({ type: 'interact_tile', heroId: st.activeHeroId });
        return;
      }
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
        setPuzzleRevealFromVisited(null);
        setPuzzleDiscoveryMessage(null);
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

  const displayCombat = combat ?? latchedCombatSnapshot?.combat ?? null;
  const displayAttackerHero = combat
    ? combat.attackerHeroId
      ? game?.heroes[combat.attackerHeroId] ?? null
      : null
    : latchedCombatSnapshot?.attackerHero ?? null;
  const displayDefenderHero = combat
    ? combat.defenderHeroId
      ? game?.heroes[combat.defenderHeroId] ?? null
      : null
    : latchedCombatSnapshot?.defenderHero ?? null;
  const displayAttackerPlayer = combat
    ? game?.players.find((p) => p.id === combat.attackerPlayerId) ?? null
    : latchedCombatSnapshot?.attackerPlayer ?? null;
  const displayDefenderPlayer = combat
    ? combat.defenderPlayerId
      ? game?.players.find((p) => p.id === combat.defenderPlayerId) ?? null
      : null
    : latchedCombatSnapshot?.defenderPlayer ?? null;
  const isPvPCombat = Boolean(
    displayAttackerPlayer?.type === 'human' && displayDefenderPlayer?.type === 'human',
  );
  const combatWaitingLabel = (() => {
    if (!displayCombat || !isPvPCombat || isHumanCombatTurn || displayCombat.phase !== 'active') {
      return null;
    }
    const activeUnit = displayCombat.units.find((u) => u.id === displayCombat.activeUnitId);
    const actingPlayer =
      activeUnit?.side === 'defender' ? displayDefenderPlayer : displayAttackerPlayer;
    return actingPlayer ? `Waiting for ${actingPlayer.name}…` : 'Waiting for opponent…';
  })();

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <TouchInspectProvider>
    <InspectModeCanvasSync
      adventureRef={adventureControllerRef}
      townRef={townControllerRef}
      combatRef={combatControllerRef}
      adventureHostEl={adventureHostEl}
      townHostEl={townHostEl}
      combatHostEl={combatHostEl}
    />
    <div
      className="homm-app-root"
      data-faction={activeThemeTemplate}
      style={!isCoreFaction(activeThemeFaction) ? ({ '--faction-accent': activeThemeMeta.accentHex, '--faction-accent-bright': activeThemeMeta.secondaryHex } as React.CSSProperties) : undefined}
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
          onOpenOnlineLobby={() => {
            setOnlineLobbyOpen(true);
          }}
          onOpenFactionBuilder={() => {
            setFactionBuilderOpen(true);
          }}
          onImportFactionBundle={async (json) => {
            const bundle = importCustomFactionJson(json);
            await saveCustomFactionBundle(bundle);
            registerCustomFaction(bundle);
            setPreselectedFaction(bundle.id);
            playSfxSafe('new_day');
          }}
          customFactions={customFactions}
          preselectedFaction={preselectedFaction}
          onConsumePreselectedFaction={() => setPreselectedFaction(null)}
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

          {/* Online Waiting Turn Banner */}
          {isOnlineMode && !isLocalPlayerTurn && !combat && !openTown && currentPlayer && (
            <OnlineTurnBanner
              activePlayer={currentPlayer}
              remoteCombat={onlineRemoteCombat}
            />
          )}

          {!combat &&
            !latchedCombatSnapshot &&
            !openTown &&
            game.turnPhase !== 'hotseat_handoff' &&
            !defendHandoff && (
            <AdventureHud
              state={game}
              currentLayer={currentLayer}
              audioSettings={audioSettings}
              creaturesById={CREATURES}
              assets={assets}
              minimapCanvasRef={minimapCanvasRef}
              viewerPlayerId={viewerPlayer?.id}
              isLocalTurn={isLocalPlayerTurn}
              turnTimerSeconds={turnTimerRemaining}
              onlineTopSlot={
                isOnlineMode && onlineLobby ? (
                  <OnlineTopPill
                    roomCode={onlineLobby.roomCode}
                    role={onlineRole === 'host' ? 'host' : 'guest'}
                    connectedCount={
                      onlineLobby.slots.filter((s) => s.connected && s.kind !== 'ai').length
                    }
                    unreadChatCount={unreadChatCount}
                    chatOpen={chatDrawerOpen}
                    onToggleChat={() => {
                      setChatDrawerOpen((v) => {
                        const next = !v;
                        if (next) setUnreadChatCount(0);
                        return next;
                      });
                    }}
                  />
                ) : undefined
              }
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
                if (!isLocalPlayerTurn) return;
                if (activeHero?.hasSpellbook) {
                  playSfxSafe('click');
                  clearAdventureHover();
                  setSpellbookOpen(true);
                } else {
                  playSfxSafe('error');
                  const townName =
                    viewerPlayer?.townIds[0] && game.towns[viewerPlayer.townIds[0]]
                      ? game.towns[viewerPlayer.townIds[0]].name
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
                activeHero && viewerPlayer
                  ? viewerPlayer.heroIds
                      .map((id) => game.heroes[id])
                      .find(
                        (h): h is HeroState =>
                          Boolean(h && h.id !== activeHero.id && canHeroesTrade(game, activeHero.id, h.id)),
                      ) ?? null
                  : null
              }
              onOpenHeroTrade={(otherHeroId) => {
                if (!activeHero) return;
                if (isOnlineMode) {
                  if (!isLocalPlayerTurn) return;
                  dispatchOnlineCommand({
                    type: 'initiate_exchange',
                    heroAId: activeHero.id,
                    heroBId: otherHeroId,
                  });
                  return;
                }
                openHeroTrade(activeHero.id, otherHeroId);
              }}
              onOpenPause={() => {
                playSfxSafe('click');
                clearAdventureHover();
                setPauseOpen(true);
              }}
              onUpdateAudio={handleUpdateAudio}
              artifactsById={ARTIFACTS}
              aiTurnStatus={isHotseatMode ? null : aiTurnStatus}
              onSkipAiTurn={handleSkipAiTurn}
              overnightReport={overnightReport}
              onDismissOvernightReport={dismissOvernightReport}
              seatFaction={seatFaction}
              turnChecklist={turnChecklist}
              nextActionItem={nextActionItem}
              onNextAction={handleNextAction}
              onSelectChecklistItem={handleSelectChecklistItem}
            />
          )}

          {/* Adventure Map 220ms Debounced Hover Tooltip (Clamped strictly inside map viewport!) */}
          {adventureHover &&
            !combat &&
            !openTown &&
            !hasModalOpen &&
            !inspectTooltip &&
            game.turnPhase !== 'hotseat_handoff' &&
            !defendHandoff && (
            <FloatingTooltipCard
              x={adventureHover.screenX}
              y={adventureHover.screenY}
              bounds={{
                minX: 12,
                maxX: window.innerWidth - (railOpen ? 302 : 14),
                minY: 50,
                maxY: window.innerHeight - 12,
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
                threat={adventureHover.threat}
                moveCost={adventureHover.moveCost}
                isEnemyHero={adventureHover.isEnemyHero}
                viewerPlayerId={viewerPlayer?.id}
                creaturesById={CREATURES}
                artifactsById={ARTIFACTS}
                assets={assets}
              />
            </FloatingTooltipCard>
          )}

          {/* 3. Fullscreen Panoramic Town Modal */}
          {openTown && viewerPlayer && !combat && (
            <TownModal
              town={openTown}
              player={viewerPlayer}
              date={game.date}
              currentWeekEvent={game.currentWeekEvent}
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
              ownedTowns={viewerPlayer.townIds
                .map((id) => game.towns[id])
                .filter((t): t is TownState => Boolean(t))}
              onSwitchTown={handleSwitchTown}
              onPrevTown={handlePrevTown}
              onNextTown={handleNextTown}
              marketplaceCount={countPlayerMarketplaces(game, viewerPlayer.id)}
              getMarketRate={(sell, buy) =>
                getMarketplaceRate(
                  Math.max(1, countPlayerMarketplaces(game, viewerPlayer.id)),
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
                if (isOnlineMode) {
                  const ok = dispatchOnlineCommand({
                    type: 'build_structure',
                    townId: openTown.id,
                    buildingId,
                  });
                  if (ok) {
                    townControllerRef.current?.setPreviewBuilding(null);
                    townControllerRef.current?.playBuildCelebration(buildingId);
                  }
                  return;
                }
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
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'recruit_creature',
                    townId: openTown.id,
                    creatureId,
                    count,
                  });
                  return;
                }
                const res = recruitCreature(game, openTown.id, creatureId, count);
                playSfxSafe(res.sfx ?? (res.ok ? 'recruit_unit' : 'error'));
                showTownNotice(res.message);
                bump();
              }}
              onRecruitAllAvailable={() => {
                if (isOnlineMode) {
                  dispatchOnlineCommand({ type: 'recruit_all', townId: openTown.id });
                  return;
                }
                const res = recruitAllAvailable(game, openTown.id);
                playSfxSafe(res.sfx ?? (res.ok ? 'recruit_unit' : 'error'));
                showTownNotice(res.summary);
                bump();
              }}
              onUpgradeArmySlot={(location, slotIndex) => {
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'upgrade_town_slot',
                    townId: openTown.id,
                    location,
                    slotIndex,
                  });
                  return;
                }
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
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'transfer_town_army',
                    townId: openTown.id,
                    fromLocation: from.location,
                    fromSlot: from.slot,
                    toLocation: to.location,
                    toSlot: to.slot,
                    splitAmount,
                  });
                  return;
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
                if (isOnlineMode) {
                  dispatchOnlineCommand({ type: 'swap_town_heroes', townId: openTown.id });
                  return;
                }
                const res = swapTownHeroes(game, openTown.id);
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onBuySpellbook={() => {
                const heroId = openTown.visitingHeroId ?? openTown.garrisonHeroId;
                if (!heroId) return;
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'buy_spellbook',
                    townId: openTown.id,
                    heroId,
                  });
                  return;
                }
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
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'trade_market',
                    sell,
                    buy,
                    buyAmount: qty,
                  });
                  return;
                }
                const res = tradeMarketResource(game, viewerPlayer.id, sell, buy, qty);
                playSfxSafe(res.sfx ?? 'pickup_resource');
                showTownNotice(res.message);
                bump();
              }}
              onHireHero={(templateId) => {
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'hire_hero',
                    townId: openTown.id,
                    templateId,
                  });
                  return;
                }
                const res = hireHeroAtTavern(game, openTown.id, templateId);
                playSfxSafe(res.sfx ?? (res.ok ? 'recruit_unit' : 'error'));
                if (res.ok) {
                  updateFogOfWar(game, viewerPlayer.id);
                }
                showTownNotice(res.message);
                bump();
              }}
              onBuyWarMachine={(machine: WarMachineType) => {
                if (!openTown.visitingHeroId) return;
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'buy_war_machine',
                    townId: openTown.id,
                    heroId: openTown.visitingHeroId,
                    machine,
                  });
                  return;
                }
                const res = buyWarMachine(game, openTown.id, openTown.visitingHeroId, machine);
                playSfxSafe(res.sfx ?? 'build_structure');
                showTownNotice(res.message);
                bump();
              }}
              onBuildBoat={() => {
                if (isOnlineMode) {
                  dispatchOnlineCommand({ type: 'build_ship', townId: openTown.id });
                  return;
                }
                const res = buildShip(game, openTown.id);
                playSfxSafe(res.sfx ?? 'boat_sail');
                showTownNotice(res.message);
                bump();
              }}
              onTransformSkeletons={(location, slotIndex) => {
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'transform_skeletons',
                    townId: openTown.id,
                    location,
                    slotIndex,
                  });
                  return;
                }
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
          {displayCombat && (
            <CombatOverlay
              combat={displayCombat}
              attackerHero={displayAttackerHero}
              defenderHero={displayDefenderHero}
              attackerPlayer={displayAttackerPlayer}
              defenderPlayer={displayDefenderPlayer}
              isPvP={isPvPCombat}
              localAutoCombat={localCombatAuto}
              turnTimerSeconds={combat?.phase === 'active' ? turnTimerRemaining : null}
              waitingLabel={combatWaitingLabel}
              creaturesById={CREATURES}
              artifactsById={ARTIFACTS}
              spellsById={SPELLS}
              combatCanvasHostRef={setCombatHostEl}
              selectedSpellId={selectedCombatSpellId}
              isHumanTurn={isHumanCombatTurn}
              hoverPreview={combatHoverPreview}
              inspectedUnit={
                inspectedCombatUnitId
                  ? displayCombat.units.find(
                      (u) => u.id === inspectedCombatUnitId && u.count > 0,
                    ) ?? null
                  : null
              }
              onInspectUnit={(u) => {
                if (u) setCombatHoverPreview(null);
                setInspectedCombatUnitId(u ? u.id : null);
              }}
              onOpenPause={() => {
                playSfxSafe('click');
                setPauseOpen(true);
              }}
              touchLockInfo={combatTouchLockInfo}
              onCancelTouchLock={() => combatControllerRef.current?.clearTouchTargetLock()}
              combatToast={combatToast}
              assets={assets}
              onWait={() => {
                if (!combat) return;
                if (isOnlineMode) {
                  dispatchOnlineCommand({ type: 'combat_action', action: { type: 'wait' } });
                  return;
                }
                const res = performCombatAction(game, { type: 'wait' });
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onDefend={() => {
                if (!combat) return;
                if (isOnlineMode) {
                  dispatchOnlineCommand({ type: 'combat_action', action: { type: 'defend' } });
                  return;
                }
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
                if (!combat) return;
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'combat_action',
                    action: { type: 'toggle_auto_combat' },
                  });
                  return;
                }
                performCombatAction(game, { type: 'toggle_auto_combat' });
                playSfxSafe('click');
                bump();
              }}
              onRetreat={() => {
                if (!combat) return;
                if (isOnlineMode) {
                  dispatchOnlineCommand({ type: 'combat_action', action: { type: 'retreat' } });
                  return;
                }
                const res = performCombatAction(game, { type: 'retreat' });
                playSfxSafe(res.sfx ?? 'combat_lose');
                bump();
              }}
              onSurrender={() => {
                if (!combat) return;
                if (isOnlineMode) {
                  dispatchOnlineCommand({ type: 'combat_action', action: { type: 'surrender' } });
                  return;
                }
                const res = performCombatAction(game, { type: 'surrender' });
                playSfxSafe(res.sfx ?? 'combat_lose');
                bump();
              }}
              onContinueAfterCombat={() => {
                if (!combat) {
                  setLatchedCombatSnapshot(null);
                  setSelectedCombatSpellId(null);
                  setCombatHoverPreview(null);
                  setCombatToast(null);
                  setSpellbookOpen(false);
                  playSfxSafe('click');
                  return;
                }
                if (isOnlineMode) {
                  setSelectedCombatSpellId(null);
                  setCombatHoverPreview(null);
                  setCombatToast(null);
                  setSpellbookOpen(false);
                  setLatchedCombatSnapshot(null);
                  dispatchOnlineCommand({ type: 'combat_continue' });
                  return;
                }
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

          {/* 4b. Flanking Battle Hero Inspection Card (click/hover on hero entity) */}
          {displayCombat &&
            (inspectedCombatHero || hoveredCombatHero) &&
            (() => {
              const target = inspectedCombatHero ?? hoveredCombatHero;
              if (!target) return null;
              const heroObj = game.heroes[target.heroId];
              if (!heroObj) return null;
              const isPinned = Boolean(inspectedCombatHero);
              const isAtk = target.side === 'attacker';
              const hoverX = !isPinned && hoveredCombatHero ? hoveredCombatHero.x : 0;
              const hoverY = !isPinned && hoveredCombatHero ? hoveredCombatHero.y : 0;
              const eff = getHeroEffectiveStats(heroObj);
              const equippedIds = Object.values(heroObj.equipment).filter(
                (id): id is ArtifactId => Boolean(id),
              );
              const manaPct =
                heroObj.maxMana > 0
                  ? Math.min(100, Math.round((heroObj.mana / heroObj.maxMana) * 100))
                  : 0;
              return (
                <div
                  className="hud-glass-strong"
                  style={{
                    position: 'fixed',
                    top: isPinned ? '50%' : Math.min(window.innerHeight - 260, Math.max(72, hoverY - 40)),
                    left: isPinned ? '50%' : isAtk ? Math.min(260, hoverX + 28) : undefined,
                    right: !isPinned && !isAtk ? Math.min(260, window.innerWidth - hoverX + 28) : undefined,
                    transform: isPinned ? 'translate(-50%, -50%)' : undefined,
                    zIndex: 68,
                    width: isPinned ? 320 : 250,
                    padding: 12,
                    borderRadius: 11,
                    border: `1px solid ${isAtk ? 'rgba(96,165,250,0.65)' : 'rgba(248,113,113,0.65)'}`,
                    boxShadow: '0 14px 36px rgba(0,0,0,0.62)',
                    pointerEvents: isPinned ? 'auto' : 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                    <img
                      src={assets.getHeroPortraitUrl?.(heroObj.templateId, heroObj.faction)}
                      alt={heroObj.name}
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 8,
                        objectFit: 'cover',
                        border: `1px solid ${getFactionMeta(heroObj.faction).accentHex}`,
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="font-display" style={{ fontSize: '0.94rem', color: 'var(--gold-bright)' }}>
                        {heroObj.name}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                        Lv.{heroObj.level} {getFactionMeta(heroObj.faction).name} · {heroObj.heroClassLabel ?? heroObj.heroClass}
                      </div>
                    </div>
                    {isPinned && (
                      <button
                        type="button"
                        className="homm-btn"
                        style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                        onClick={() => setInspectedCombatHero(null)}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(4, 1fr)',
                      gap: 6,
                      textAlign: 'center',
                      fontSize: '0.74rem',
                      marginBottom: 8,
                    }}
                  >
                    {[
                      ['ATK', eff.attack, '#f87171'],
                      ['DEF', eff.defense, '#60a5fa'],
                      ['PWR', eff.power, '#c084fc'],
                      ['KNW', eff.knowledge, '#38bdf8'],
                    ].map(([lbl, val, col]) => (
                      <div
                        key={String(lbl)}
                        style={{
                          background: 'rgba(15,23,42,0.72)',
                          borderRadius: 6,
                          padding: '4px 2px',
                          border: '1px solid rgba(255,255,255,0.08)',
                        }}
                      >
                        <div style={{ fontSize: '0.62rem', color: String(col) }}>{lbl}</div>
                        <strong style={{ color: '#fef3c7' }}>{val}</strong>
                      </div>
                    ))}
                  </div>
                  <div style={{ marginBottom: equippedIds.length > 0 ? 8 : 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: '#93c5fd', marginBottom: 2 }}>
                      <span>Spell Points</span>
                      <span>
                        {heroObj.mana} / {heroObj.maxMana}
                      </span>
                    </div>
                    <div className="homm-bar-track" style={{ height: 6 }}>
                      <div
                        className="homm-bar-fill"
                        style={{
                          width: `${manaPct}%`,
                          background: 'linear-gradient(90deg, #2563eb, #67e8f9)',
                        }}
                      />
                    </div>
                  </div>
                  {equippedIds.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {equippedIds.map((artId, idx) => (
                        <img
                          key={`${artId}-${idx}`}
                          src={assets.getArtifactIconUrl?.(artId)}
                          alt={ARTIFACTS[artId]?.name ?? artId}
                          title={ARTIFACTS[artId]?.name ?? artId}
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 4,
                            border: '1px solid rgba(247,220,132,0.4)',
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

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
                if (isOnlineMode) {
                  if (!isLocalPlayerTurn) return;
                  dispatchOnlineCommand({
                    type: 'equip_artifact',
                    heroId,
                    artifactId: artId,
                    slot,
                  });
                  return;
                }
                const res = equipArtifact(game, heroId, artId, slot);
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onUnequipArtifact={(heroId, slot) => {
                if (isOnlineMode) {
                  if (!isLocalPlayerTurn) return;
                  dispatchOnlineCommand({ type: 'unequip_artifact', heroId, slot });
                  return;
                }
                const res = unequipArtifact(game, heroId, slot);
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onSwapArmySlots={(heroId, fromSlot, toSlot) => {
                if (isOnlineMode) {
                  if (!isLocalPlayerTurn) return;
                  dispatchOnlineCommand({
                    type: 'swap_hero_army',
                    heroId,
                    fromSlot,
                    toSlot,
                    split: false,
                  });
                  return;
                }
                const h = game.heroes[heroId];
                if (!h) return;
                const res = swapArmySlots(h.army, fromSlot, h.army, toSlot);
                playSfxSafe(res.sfx ?? 'click');
                bump();
              }}
              onSplitArmySlot={(heroId, fromSlot, toSlot) => {
                if (isOnlineMode) {
                  if (!isLocalPlayerTurn) return;
                  dispatchOnlineCommand({
                    type: 'swap_hero_army',
                    heroId,
                    fromSlot,
                    toSlot,
                    split: true,
                  });
                  return;
                }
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
                if (isOnlineMode) {
                  if (!isLocalPlayerTurn) return;
                  dispatchOnlineCommand({ type: 'dismiss_hero_army', heroId, slotIndex });
                  return;
                }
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
                  if (isOnlineMode) {
                    if (!isLocalPlayerTurn) return;
                    if (fromHeroId === toHeroId) {
                      dispatchOnlineCommand({
                        type: 'swap_hero_army',
                        heroId: fromHeroId,
                        fromSlot,
                        toSlot,
                        split: Boolean(split),
                      });
                    } else {
                      const cnt = srcHero.army[fromSlot]?.count ?? 0;
                      const splitAmount = split && cnt > 1 ? Math.floor(cnt / 2) : undefined;
                      dispatchOnlineCommand({
                        type: 'trade_hero_army',
                        fromHeroId,
                        fromSlot,
                        toHeroId,
                        toSlot,
                        splitAmount,
                      });
                    }
                    return;
                  }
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
                  if (isOnlineMode) {
                    if (!isLocalPlayerTurn) return;
                    dispatchOnlineCommand({
                      type: 'transfer_all_troops',
                      fromHeroId,
                      toHeroId,
                    });
                    return;
                  }
                  const res = transferAllTroopsBetweenHeroes(game, fromHeroId, toHeroId);
                  playSfxSafe(res.sfx ?? 'click');
                  bump();
                }}
                onTransferArtifact={(fromHeroId, toHeroId, artifactId) => {
                  if (isOnlineMode) {
                    if (!isLocalPlayerTurn) return;
                    dispatchOnlineCommand({
                      type: 'transfer_hero_artifact',
                      fromHeroId,
                      toHeroId,
                      artifactId,
                    });
                    return;
                  }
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
                  : isLocalPlayerTurn && !openTown
              }
              disabledReason={
                combat
                  ? 'You have already cast a spell this combat round.'
                  : !isLocalPlayerTurn
                    ? 'Wait for your turn to cast adventure spells.'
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
          {kingdomOpen && viewerPlayer && (
            <KingdomOverviewModal
              state={game}
              player={viewerPlayer}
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

          {puzzleOpen && viewerPlayer && (
            <ObeliskPuzzleModal
              state={game}
              player={viewerPlayer}
              previousVisited={puzzleRevealFromVisited}
              discoveryMessage={puzzleDiscoveryMessage}
              onClose={() => {
                setPuzzleOpen(false);
                setPuzzleRevealFromVisited(null);
                setPuzzleDiscoveryMessage(null);
              }}
            />
          )}

          {townPortalOpen && viewerPlayer && activeHero && (
            <TownPortalModal
              towns={viewerPlayer.townIds
                .map((id) => game.towns[id])
                .filter((t): t is NonNullable<typeof t> => Boolean(t))}
              onSelectTown={(townId) => {
                if (isOnlineMode) {
                  setTownPortalOpen(false);
                  if (!isLocalPlayerTurn) return;
                  dispatchOnlineCommand({
                    type: 'cast_adventure_spell',
                    heroId: activeHero.id,
                    spellId: townPortalSpellId,
                    targetTownId: townId,
                  });
                  return;
                }
                const res = castAdventureSpell(game, activeHero.id, townPortalSpellId, {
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
                  if (isOnlineMode) {
                    dispatchOnlineCommand({
                      type: 'resolve_level_up',
                      heroId: current.heroId,
                      skillId,
                    });
                    setPendingLevelUpQueue((prev) => prev.slice(1));
                    return;
                  }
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
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'resolve_chest',
                    heroId: activePrompt.heroId,
                    objectId: activePrompt.objectId,
                    choice,
                  });
                  setActivePrompt(null);
                  return;
                }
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

          {activePrompt?.kind === 'diplomacy_join' && viewerPlayer && (
            <DiplomacyModal
              creature={CREATURES[activePrompt.creatureId] ?? null}
              creatureId={activePrompt.creatureId}
              count={activePrompt.count}
              costGold={activePrompt.costGold}
              playerGold={viewerPlayer.resources.gold}
              assets={assets}
              onDecide={(accept) => {
                if (isOnlineMode) {
                  dispatchOnlineCommand({
                    type: 'resolve_diplomacy',
                    heroId: activePrompt.heroId,
                    objectId: activePrompt.objectId,
                    accept,
                  });
                  setActivePrompt(null);
                  return;
                }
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

          {/* Hotseat AI Turn Privacy Curtain (opaque backdrop conceals human players' maps) */}
          {isHotseatMode &&
            game.turnPhase === 'ai_turn' &&
            !combat &&
            !defendHandoff &&
            currentPlayer && (
              <AiPrivacyCurtain
                player={currentPlayer}
                actionText={aiTurnStatus?.actionText}
              />
            )}

          {/* Hotseat Turn / Combat Defense Handoff Privacy Overlay */}
          {defendHandoff &&
            (() => {
              const defPlayer = game.players.find((p) => p.id === defendHandoff.playerId);
              if (!defPlayer) return null;
              return (
                <HotseatHandoffModal
                  player={defPlayer}
                  date={game.date}
                  reason="defend_combat"
                  attackerLabel={defendHandoff.attackerLabel}
                  showTeamBadge={hasAlliedTeams}
                  onBeginTurn={() => {
                    setDefendHandoff(null);
                    playSfxSafe('combat_start');
                  }}
                />
              );
            })()}

          {!defendHandoff &&
            game.turnPhase === 'hotseat_handoff' &&
            currentPlayer &&
            !game.victory && (
              <HotseatHandoffModal
                player={currentPlayer}
                date={game.date}
                showTeamBadge={hasAlliedTeams}
                onBeginTurn={() => {
                  confirmHotseatHandoff(game);
                  playSfxSafe('new_day');
                  const h = game.activeHeroId ? game.heroes[game.activeHeroId] : null;
                  if (h) {
                    setCurrentLayer(h.coord.layer);
                    adventureControllerRef.current?.setLayer(h.coord.layer);
                    adventureControllerRef.current?.centerOnTile(h.coord.x, h.coord.y, true);
                  } else if (currentPlayer.townIds.length > 0) {
                    const t = game.towns[currentPlayer.townIds[0]];
                    if (t) {
                      setCurrentLayer(t.coord.layer);
                      adventureControllerRef.current?.setLayer(t.coord.layer);
                      adventureControllerRef.current?.centerOnTile(t.coord.x, t.coord.y, true);
                    }
                  }
                  const queued = pendingOvernightByPlayerRef.current[currentPlayer.id];
                  if (queued && queued.length > 0) {
                    pendingOvernightByPlayerRef.current[currentPlayer.id] = [];
                    showOvernightReport({
                      dayLabel: `M${game.date.month} · W${game.date.week} · D${game.date.day}`,
                      items: queued.slice(-6),
                    });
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
              assets={assets}
              onDismiss={() => setInspectTooltip(null)}
            />
          )}

          {/* In-Match Online Chat Drawer */}
          {isOnlineMode && chatDrawerOpen && (
            <MatchChatDrawer
              messages={onlineChatMessages}
              onSend={(text) => onlineSessionRef.current?.sendChat(text)}
              onClose={() => setChatDrawerOpen(false)}
            />
          )}

          {/* Online Disconnect / Seat Reservation Overlays */}
          {isOnlineMode && onlineRole === 'guest' && !onlineConnected && onlineLobby && (
            <OnlineDisconnectOverlay
              role="guest"
              roomCode={onlineLobby.roomCode}
              onRetryReconnect={() => onlineSessionRef.current?.attemptReconnect()}
              onLeaveMatch={handleReturnToMenu}
            />
          )}

          {isOnlineMode &&
            onlineRole === 'host' &&
            onlineDisconnectedPlayerIds.length > 0 &&
            onlineLobby &&
            (() => {
              const isBlocking = Boolean(
                currentPlayer && onlineDisconnectedPlayerIds.includes(currentPlayer.id),
              );
              const blockedId = isBlocking
                ? currentPlayer!.id
                : onlineDisconnectedPlayerIds[0];
              const blockedPlayer = game.players.find((p) => p.id === blockedId);
              return (
                <OnlineDisconnectOverlay
                  role="host"
                  roomCode={onlineLobby.roomCode}
                  disconnectedPlayerName={blockedPlayer?.name ?? 'A player'}
                  isBlockingTurn={isBlocking}
                  onHandSeatToAi={() => {
                    onlineSessionRef.current?.handSeatToAi(blockedId);
                    bump();
                  }}
                  onSaveAndExit={() => {
                    void (async () => {
                      await handleSaveSlot(`Online Save ${onlineLobby.roomCode}`);
                      handleReturnToMenu();
                    })();
                  }}
                />
              );
            })()}

          {/* Pause Menu Modal */}
          {pauseOpen && (
            <PauseMenuModal
              audioSettings={audioSettings}
              graphicsQuality={graphicsQuality}
              onUpdateGraphicsQuality={handleUpdateGraphicsQuality}
              showGrid={showAdventureGrid}
              onlineInfo={
                isOnlineMode && onlineLobby
                  ? {
                      role: onlineRole === 'host' ? 'host' : 'guest',
                      roomCode: onlineLobby.roomCode,
                    }
                  : null
              }
              canLoad={!isOnlineMode}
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

      {/* Online Multiplayer Lobby Modal (accessible from Start Screen or ?join=CODE link) */}
      {onlineLobbyOpen && !game && (
        <OnlineLobbyModal
          initialJoinCode={initialJoinCode}
          lobby={onlineLobby}
          role={onlineRole}
          localPlayerId={onlineLocalPlayerId}
          connected={onlineConnected}
          statusError={onlineStatusError}
          statusNotice={onlineStatusNotice}
          chatMessages={onlineChatMessages}
          saveSlots={saveSlots}
          assets={assets}
          onCreateRoom={async (opts) => {
            const loaded = opts.rehostSlotId
              ? await loadGameFromSlot(opts.rehostSlotId)
              : null;
            hydrateCustomFactions(loaded?.state.customFactions);
            await ensureOnlineSession().createRoom({
              hostDisplayName: opts.hostDisplayName,
              serverConfig: opts.serverConfig,
              mapTemplate: opts.mapTemplate,
              rehostSave: loaded ?? undefined,
            });
          }}
          onJoinRoom={async (roomCode, displayName, serverConfig) => {
            await ensureOnlineSession().joinRoom(roomCode, displayName, serverConfig);
          }}
          onLoadRehostSave={async (slotId) => {
            const loaded = await loadGameFromSlot(slotId);
            if (loaded) {
              hydrateCustomFactions(loaded.state.customFactions);
              ensureOnlineSession().loadRehostSave(loaded);
            }
          }}
          onClearRehostSave={() => ensureOnlineSession().clearRehostSave()}
          onUpdateHostSettings={(patch) => ensureOnlineSession().updateHostLobbySettings(patch)}
          onSetHostPlayerCount={(count) => ensureOnlineSession().setHostPlayerCount(count)}
          onUpdateHostSlot={(slotIndex, patch) =>
            ensureOnlineSession().updateHostSlot(slotIndex, patch)
          }
          onFillOpenWithAi={() => ensureOnlineSession().fillOpenSeatsWithAi()}
          onKickGuest={(slotIndex) => ensureOnlineSession().kickGuest(slotIndex)}
          onClaimSeat={(slotIndex) => ensureOnlineSession().claimSeat(slotIndex)}
          onUpdateMySlot={(patch) => ensureOnlineSession().updateMySlot(patch)}
          onSetReady={(ready) => ensureOnlineSession().setReady(ready)}
          onSendChat={(text) => ensureOnlineSession().sendChat(text)}
          onRegisterCustomFaction={(bundle) => {
            void saveCustomFactionBundle(bundle);
            registerCustomFaction(bundle);
            ensureOnlineSession().registerCustomFaction(bundle);
          }}
          onLaunchMatch={() => {
            const res = ensureOnlineSession().launchGame();
            if (!res.ok && res.error) {
              setOnlineStatusError(res.error);
            }
          }}
          onClose={() => {
            playSfxSafe('click');
            if (onlineRole === 'host') {
              onlineSessionRef.current?.closeRoomAsHost('Host closed lobby.');
            } else {
              onlineSessionRef.current?.destroy();
            }
            setOnlineLobby(null);
            setOnlineRole('none');
            setOnlineLocalPlayerId(null);
            setOnlineConnected(false);
            setOnlineStatusError(null);
            setOnlineStatusNotice(null);
            setOnlineChatMessages([]);
            setMultiplayerMode('single');
            setInitialJoinCode(null);
            setOnlineLobbyOpen(false);
          }}
        />
      )}

      {/* Global Save / Load Modal (Accessible from Start Screen or Pause Menu) */}
      {saveLoadMode && (
        <SaveLoadModal
          mode={saveLoadMode}
          slots={saveSlots}
          canSave={Boolean(game) && onlineRole !== 'guest'}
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

      {/* Global Faction Forge & Showcase Room Modal */}
      {factionBuilderOpen && !game && (
        <FactionBuilderModal
          savedFactions={customFactions}
          onSaveFaction={async (bundle) => {
            await saveCustomFactionBundle(bundle);
            registerCustomFaction(bundle);
          }}
          onDeleteFaction={async (id) => {
            await deleteCustomFactionBundle(id);
            if (id.startsWith('custom_')) {
              unregisterCustomFaction(id as CustomFactionId);
            }
          }}
          onPlayFaction={(factionId) => {
            setPreselectedFaction(factionId);
            setFactionBuilderOpen(false);
          }}
          onPreviewAudioTheme={(theme) => {
            void audioEngine.unlock();
            audioEngine.setMood(`town_${theme}` as MusicMood);
          }}
          onClose={() => {
            playSfxSafe('click');
            setFactionBuilderOpen(false);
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
    </TouchInspectProvider>
  );
}

const InspectModeCanvasSync: React.FC<{
  adventureRef: React.MutableRefObject<AdventureCanvasController | null>;
  townRef: React.MutableRefObject<TownCanvasController | null>;
  combatRef: React.MutableRefObject<CombatCanvasController | null>;
  adventureHostEl: HTMLDivElement | null;
  townHostEl: HTMLDivElement | null;
  combatHostEl: HTMLDivElement | null;
}> = ({
  adventureRef,
  townRef,
  combatRef,
  adventureHostEl,
  townHostEl,
  combatHostEl,
}) => {
  const { inspectMode } = useTouchInspect();
  useEffect(() => {
    adventureRef.current?.setInspectMode(inspectMode);
    townRef.current?.setInspectMode(inspectMode);
    combatRef.current?.setInspectMode(inspectMode);
  }, [
    inspectMode,
    adventureRef,
    townRef,
    combatRef,
    adventureHostEl,
    townHostEl,
    combatHostEl,
  ]);
  return null;
};

export default App;
