// =============================================================================
// Chroniclz OnlineSessionController — Host-Authoritative P2P Room, Lobby,
// Fog-Filtered State Sync, Disconnect Recovery, Turn Timer, AI Runner & Chat
// (Injectable P2PTransport factory -> 100% unit-testable in Node/Vitest)
// =============================================================================

import {
  FACTIONS,
  PLAYER_COLORS,
  getFactionMeta,
  isCustomFaction,
  type AdventureAnimEvent,
  type ChatMessage,
  type CombatVisualEvent,
  type CustomFactionBundle,
  type DifficultyId,
  type FactionId,
  type GameState,
  type LevelUpChoice,
  type MapSizeId,
  type MapTemplateId,
  type MultiplayerCommand,
  type NewGameConfig,
  type OnlineLobbySlot,
  type OnlineLobbyState,
  type OnlinePeerServerConfig,
  type RemoteCombatSummary,
  type ResourceScarcityId,
  type RmgArchetypeSelection,
  type SerializedGameState,
  type SpellId,
} from '../core';
import {
  HERO_LIST,
  getCustomFactionBundle,
  getFactionHeroes,
  getRegisteredCustomFactions,
  registerCustomFaction,
} from '../data';
import { validateAndNormalizeFactionBundle } from '../factionBuilder/validator';
import {
  convertPlayerSeatToAi,
  createNewGame,
  endTurn,
  enforceTurnTimeout,
  executeMultiplayerCommand,
  fogFilterStateForPlayer,
  getRemoteCombatSummary,
  reclaimPlayerSeatAsHuman,
  runAiTurn,
  type AdventurePrompt,
  type MultiplayerCommandResult,
} from '../engine';
import {
  LocalBroadcastTransport,
  PeerJsWebRtcTransport,
  type P2PTransport,
  type SignalingState,
} from './peerClient';
import {
  DEFAULT_PEER_SERVER,
  generateRoomCode,
  isLocalRoomCode,
  normalizeRoomCode,
  roomCodeToHostPeerId,
  type GuestSlotPatch,
  type GuestToHostMessage,
  type HostLobbySettingsPatch,
  type HostToGuestMessage,
  type OvernightSyncItem,
} from './protocol';

export type TransportFactory = (
  roomCode: string,
  serverConfig: OnlinePeerServerConfig,
) => P2PTransport;

export interface OnlineSessionCallbacks {
  onLobbyChange?: (lobby: OnlineLobbyState | null, localPlayerId?: string | null) => void;
  onGameSync?: (payload: {
    state: GameState;
    localPlayerId: string | null;
    remoteCombat: RemoteCombatSummary | null;
    disconnectedPlayerIds: string[];
    turnTimerRemaining: number | null;
    animEvents: AdventureAnimEvent[];
    combatEvents: CombatVisualEvent[];
    levelUpChoices: LevelUpChoice[];
    overnightItems: OvernightSyncItem[];
    isHost: boolean;
  }) => void;
  onTimerSync?: (remaining: number | null) => void;
  onChat?: (messages: ChatMessage[]) => void;
  onPrompt?: (prompt: AdventurePrompt) => void;
  onExchangeOpened?: (payload: {
    heroAId: string;
    heroBId: string;
    sharedSpells: SpellId[];
  }) => void;
  onCommandAck?: (payload: {
    ok: boolean;
    message: string;
    townNotice?: string;
    combatToast?: string;
    sfx?: string;
  }) => void;
  onStatusChange?: (status: {
    role: 'host' | 'guest' | 'none';
    localPlayerId: string | null;
    signaling: SignalingState;
    connected: boolean;
    reconnecting: boolean;
    error: string | null;
    notice: string | null;
  }) => void;
  onHostClosed?: (reason: string) => void;
}

interface PeerRecord {
  peerId: string;
  rejoinToken: string;
  displayName: string;
  hasCustomName?: boolean;
  playerId: string | null;
  connected: boolean;
}

const SESSION_TOKEN_KEY_PREFIX = 'chroniclz_rejoin_';

function loadSessionToken(roomCode: string): string | undefined {
  try {
    if (typeof sessionStorage === 'undefined') return undefined;
    return sessionStorage.getItem(`${SESSION_TOKEN_KEY_PREFIX}${roomCode}`) ?? undefined;
  } catch {
    return undefined;
  }
}

function saveSessionToken(roomCode: string, token: string): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(`${SESSION_TOKEN_KEY_PREFIX}${roomCode}`, token);
  } catch {
    // ignore storage errors
  }
}

function generateId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function defaultHeroIdForFaction(faction: FactionId, used: Set<string>): string | undefined {
  const list = getFactionHeroes(faction);
  const free = list.find((h) => !used.has(h.id));
  return free?.id ?? list[0]?.id;
}

function heroNameById(id: string | undefined): string | undefined {
  if (!id) return undefined;
  return HERO_LIST.find((h) => h.id === id)?.name;
}

function defaultTransportFactory(
  roomCode: string,
  serverConfig: OnlinePeerServerConfig,
): P2PTransport {
  if (serverConfig.localMode || isLocalRoomCode(roomCode)) {
    return new LocalBroadcastTransport(normalizeRoomCode(roomCode));
  }
  return new PeerJsWebRtcTransport(serverConfig);
}

export interface CreateRoomOptions {
  hostDisplayName: string;
  serverConfig?: Partial<OnlinePeerServerConfig>;
  rehostSave?: SerializedGameState;
  mapTemplate?: MapTemplateId;
  scenarioId?: string;
  rmgArchetype?: RmgArchetypeSelection;
  mapSize?: MapSizeId;
  hasUnderground?: boolean;
  difficulty?: DifficultyId;
  resourceScarcity?: ResourceScarcityId;
  mapElementDensity?: number;
  grailVictoryEnabled?: boolean;
  turnTimerSeconds?: number;
  seed?: number;
}

export class OnlineSessionController {
  private readonly callbacks: OnlineSessionCallbacks;
  private readonly transportFactory: TransportFactory;
  private readonly enableTimers: boolean;

  private transport: P2PTransport | null = null;
  private role: 'host' | 'guest' | 'none' = 'none';
  private serverConfig: OnlinePeerServerConfig = { ...DEFAULT_PEER_SERVER };
  private roomCode = '';
  private hostPeerId = '';
  private myPeerId = '';
  private localPlayerId: string | null = null;
  private rejoinToken = '';
  private signaling: SignalingState = 'idle';
  private connected = false;
  private reconnecting = false;
  private lastError: string | null = null;
  private lastNotice: string | null = null;

  private lobby: OnlineLobbyState | null = null;
  private chat: ChatMessage[] = [];
  private gameState: GameState | null = null;
  private rehostBaseState: GameState | null = null;
  private syncSeq = 0;

  // Host registries
  private readonly peersById = new Map<string, PeerRecord>();
  private readonly peersByToken = new Map<string, PeerRecord>();
  private readonly pendingOvernightByPlayer = new Map<string, OvernightSyncItem[]>();

  // Turn timer
  private turnTimerRemaining: number | null = null;
  private turnTimerInterval: ReturnType<typeof setInterval> | null = null;
  private turnTimerKey = '';

  // Guest command sequencing & reconnect
  private cmdSeq = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private guestDisplayName = 'Commander';

  // AI step loop guard
  private aiRunning = false;

  constructor(
    callbacks: OnlineSessionCallbacks = {},
    options?: { transportFactory?: TransportFactory; enableTimers?: boolean },
  ) {
    this.callbacks = callbacks;
    this.transportFactory = options?.transportFactory ?? defaultTransportFactory;
    this.enableTimers = options?.enableTimers ?? true;
  }

  // ---------------------------------------------------------------------------
  // Read-only Getters
  // ---------------------------------------------------------------------------

  public getRole(): 'host' | 'guest' | 'none' {
    return this.role;
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  public getLocalPlayerId(): string | null {
    return this.localPlayerId;
  }

  public getLobby(): OnlineLobbyState | null {
    return this.lobby;
  }

  public getGameState(): GameState | null {
    return this.gameState;
  }

  public getChat(): ChatMessage[] {
    return this.chat;
  }

  public getDisconnectedPlayerIds(): string[] {
    if (!this.lobby) return [];
    return this.lobby.slots
      .filter((s) => s.kind === 'human_joined' && !s.connected)
      .map((s) => s.playerId);
  }

  // ---------------------------------------------------------------------------
  // Host: Create & Configure Room
  // ---------------------------------------------------------------------------

  public async createRoom(options: CreateRoomOptions): Promise<string> {
    this.destroy();
    const cfg: OnlinePeerServerConfig = {
      ...DEFAULT_PEER_SERVER,
      ...options.serverConfig,
    };
    const code = generateRoomCode(Boolean(cfg.localMode));
    const hostPeerId = roomCodeToHostPeerId(code);

    this.serverConfig = cfg;
    this.roomCode = code;
    this.hostPeerId = hostPeerId;
    this.myPeerId = hostPeerId;
    this.role = 'host';
    this.rejoinToken = generateId('hosttok');
    this.chat = [];
    this.syncSeq = 0;
    this.lastError = null;
    this.lastNotice = null;
    this.emitStatus();

    const transport = this.transportFactory(code, cfg);
    this.transport = transport;
    this.bindHostTransportEvents(transport);

    await transport.open(hostPeerId);
    this.connected = true;

    if (options.rehostSave) {
      this.loadRehostSave(options.rehostSave, options.hostDisplayName);
    } else {
      const hostName = options.hostDisplayName.trim() || 'Orrin';
      const usedHeroes = new Set<string>();
      const h0 = defaultHeroIdForFaction('castle', usedHeroes);
      if (h0) usedHeroes.add(h0);
      const h1 = defaultHeroIdForFaction('necropolis', usedHeroes);
      if (h1) usedHeroes.add(h1);

      const hostSlotName =
        options.hostDisplayName.trim() || heroNameById(h0) || getFactionMeta('castle').subtitle;
      this.lobby = {
        roomCode: code,
        mode: 'new_game',
        mapTemplate: options.mapTemplate ?? 'starter_balanced',
        scenarioId: options.scenarioId,
        rmgArchetype: options.rmgArchetype,
        mapSize: options.mapSize ?? 'medium',
        hasUnderground: options.hasUnderground ?? true,
        seed: options.seed ?? Math.floor(100000 + Math.random() * 899999),
        difficulty: options.difficulty ?? 'intermediate',
        resourceScarcity: options.resourceScarcity ?? 'ample',
        mapElementDensity: options.mapElementDensity ?? 1.0,
        grailVictoryEnabled: options.grailVictoryEnabled ?? true,
        turnTimerSeconds: options.turnTimerSeconds ?? 0,
        status: 'lobby',
        slots: [
          {
            slotIndex: 0,
            playerId: 'player_0',
            kind: 'host',
            peerId: hostPeerId,
            guestName: hostName,
            name: hostSlotName,
            nameCustomized: Boolean(options.hostDisplayName.trim()),
            color: 'blue',
            faction: 'castle',
            team: 0,
            startingHeroTemplateId: h0,
            ready: true,
            connected: true,
          },
          {
            slotIndex: 1,
            playerId: 'player_1',
            kind: 'open',
            peerId: null,
            guestName: null,
            name: heroNameById(h1) ?? 'Open Seat',
            color: 'red',
            faction: 'necropolis',
            team: 1,
            startingHeroTemplateId: h1,
            ready: false,
            connected: false,
          },
        ],
      };
      this.localPlayerId = 'player_0';
    }

    this.pushSystemChat(`Room ${code} opened. Share the code or invite link for others to join.`);
    this.emitLobby();
    this.emitStatus();
    return code;
  }

  public loadRehostSave(save: SerializedGameState, hostDisplayName?: string): void {
    if (this.role !== 'host' || !this.roomCode) return;
    const cloned =
      typeof structuredClone === 'function'
        ? structuredClone(save.state)
        : (JSON.parse(JSON.stringify(save.state)) as GameState);

    this.rehostBaseState = cloned;
    for (const peer of this.peersById.values()) {
      peer.playerId = null;
    }
    for (const peer of this.peersByToken.values()) {
      peer.playerId = null;
    }
    const firstHumanIdx = Math.max(
      0,
      cloned.players.findIndex((p) => p.type === 'human' && !p.eliminated),
    );
    const slots: OnlineLobbySlot[] = cloned.players.map((p, idx) => {
      const isHost = idx === firstHumanIdx;
      const isHuman = p.type === 'human' && !p.eliminated;
      return {
        slotIndex: idx,
        playerId: p.id,
        kind: isHost ? 'host' : isHuman ? 'open' : 'ai',
        peerId: isHost ? this.hostPeerId : null,
        guestName: isHost ? (hostDisplayName?.trim() || p.name) : null,
        name: p.name,
        nameCustomized: true,
        color: p.color,
        faction: p.faction,
        team: p.team,
        ready: isHost || !isHuman,
        connected: isHost,
      };
    });

    this.localPlayerId = cloned.players[firstHumanIdx]?.id ?? 'player_0';
    this.lobby = {
      roomCode: this.roomCode,
      mode: 'rehost_save',
      savedSlotId: save.meta.id,
      savedSlotName: save.meta.name,
      savedDateLabel: `M${cloned.date.month} W${cloned.date.week} D${cloned.date.day}`,
      mapTemplate: cloned.config.mapTemplate,
      mapSize: cloned.config.mapSize,
      hasUnderground: cloned.config.hasUnderground,
      seed: cloned.config.seed,
      difficulty: cloned.config.difficulty,
      resourceScarcity: cloned.config.resourceScarcity,
      mapElementDensity: cloned.config.mapElementDensity,
      grailVictoryEnabled: cloned.config.grailVictoryEnabled,
      turnTimerSeconds: cloned.config.turnTimerSeconds ?? 0,
      slots,
      status: 'lobby',
    };
    this.pushSystemChat(
      `Loaded saved match "${save.meta.name}" (${this.lobby.savedDateLabel}). Friends can claim open seats.`,
    );
    this.broadcastLobby();
    this.emitStatus();
  }

  public clearRehostSave(): void {
    if (this.role !== 'host' || !this.lobby) return;
    this.rehostBaseState = null;
    this.lobby.mode = 'new_game';
    this.lobby.savedSlotId = undefined;
    this.lobby.savedSlotName = undefined;
    this.lobby.savedDateLabel = undefined;
    this.setHostPlayerCount(2);
  }

  public updateHostLobbySettings(patch: HostLobbySettingsPatch): void {
    if (this.role !== 'host' || !this.lobby || this.lobby.status !== 'lobby') return;
    Object.assign(this.lobby, patch);
    if (patch.mapTemplate === 'starter_balanced' && this.lobby.slots.length > 2) {
      this.setHostPlayerCount(2);
      return;
    }
    this.broadcastLobby();
  }

  public setHostPlayerCount(count: number): void {
    if (this.role !== 'host' || !this.lobby || this.lobby.status !== 'lobby') return;
    if (this.lobby.mode === 'rehost_save') return;
    const clamped =
      this.lobby.mapTemplate === 'starter_balanced' ? 2 : Math.max(2, Math.min(8, count));
    const current = this.lobby.slots;
    if (current.length === clamped) {
      this.broadcastLobby();
      return;
    }
    if (current.length > clamped) {
      const removed = current.slice(clamped);
      for (const s of removed) {
        if (s.peerId && s.peerId !== this.hostPeerId) {
          const rec = this.peersById.get(s.peerId);
          if (rec) rec.playerId = null;
        }
      }
      this.lobby.slots = current.slice(0, clamped);
    } else {
      const usedColors = new Set(current.map((s) => s.color));
      const usedHeroes = new Set(
        current.map((s) => s.startingHeroTemplateId).filter((x): x is string => Boolean(x)),
      );
      const next = [...current];
      for (let i = current.length; i < clamped; i++) {
        const faction = FACTIONS[i % FACTIONS.length];
        const color =
          PLAYER_COLORS.find((c) => !usedColors.has(c)) ?? PLAYER_COLORS[i % PLAYER_COLORS.length];
        usedColors.add(color);
        const heroId = defaultHeroIdForFaction(faction, usedHeroes);
        if (heroId) usedHeroes.add(heroId);
        next.push({
          slotIndex: i,
          playerId: `player_${i}`,
          kind: 'ai',
          peerId: null,
          guestName: null,
          name: heroNameById(heroId) ?? getFactionMeta(faction).subtitle,
          color,
          faction,
          team: i,
          startingHeroTemplateId: heroId,
          ready: true,
          connected: false,
        });
      }
      this.lobby.slots = next;
    }
    this.broadcastLobby();
  }

  public updateHostSlot(
    slotIndex: number,
    patch: Partial<
      Pick<
        OnlineLobbySlot,
        'kind' | 'name' | 'nameCustomized' | 'color' | 'faction' | 'team' | 'startingHeroTemplateId'
      >
    >,
  ): void {
    if (this.role !== 'host' || !this.lobby || this.lobby.status !== 'lobby') return;
    const slot = this.lobby.slots[slotIndex];
    if (!slot) return;

    if (patch.kind && slot.kind !== 'host' && patch.kind !== slot.kind) {
      if (slot.kind === 'human_joined' && slot.peerId) {
        this.kickGuest(slotIndex);
      }
      if (patch.kind === 'ai') {
        slot.kind = 'ai';
        slot.peerId = null;
        slot.guestName = null;
        slot.ready = true;
        slot.connected = false;
      } else if (patch.kind === 'open') {
        slot.kind = 'open';
        slot.peerId = null;
        slot.guestName = null;
        slot.ready = false;
        slot.connected = false;
      }
    }

    if (slot.kind === 'human_joined') {
      return;
    }

    if (patch.faction && patch.faction !== slot.faction) {
      slot.faction = patch.faction;
      const used = new Set(
        this.lobby.slots
          .filter((_, i) => i !== slotIndex)
          .map((s) => s.startingHeroTemplateId)
          .filter((x): x is string => Boolean(x)),
      );
      const nextHero = defaultHeroIdForFaction(patch.faction, used);
      slot.startingHeroTemplateId = nextHero;
      if (!slot.nameCustomized) {
        slot.name = heroNameById(nextHero) ?? getFactionMeta(patch.faction).subtitle;
      }
    }

    if (patch.startingHeroTemplateId !== undefined) {
      slot.startingHeroTemplateId = patch.startingHeroTemplateId || undefined;
      if (!slot.nameCustomized) {
        slot.name =
          heroNameById(slot.startingHeroTemplateId) ?? getFactionMeta(slot.faction).subtitle;
      }
    }

    if (patch.color) slot.color = patch.color;
    if (patch.team !== undefined) slot.team = patch.team;
    if (patch.name !== undefined) {
      slot.name = patch.name.slice(0, 22);
      if (patch.nameCustomized !== undefined) slot.nameCustomized = patch.nameCustomized;
    }

    this.broadcastLobby();
  }

  public fillOpenSeatsWithAi(): void {
    if (this.role !== 'host' || !this.lobby || this.lobby.status !== 'lobby') return;
    for (const s of this.lobby.slots) {
      if (s.kind === 'open') {
        s.kind = 'ai';
        s.ready = true;
      }
    }
    this.broadcastLobby();
  }

  public kickGuest(slotIndex: number): void {
    if (this.role !== 'host' || !this.lobby) return;
    const slot = this.lobby.slots[slotIndex];
    if (!slot || slot.kind !== 'human_joined' || !slot.peerId) return;
    const kickedPeerId = slot.peerId;
    const rec = this.peersById.get(kickedPeerId);
    if (rec) {
      rec.playerId = null;
    }
    this.sendToPeer(kickedPeerId, {
      type: 'error',
      message: 'You were removed from the seat by the Host.',
    });
    slot.kind = 'open';
    slot.peerId = null;
    slot.guestName = null;
    slot.ready = false;
    slot.connected = false;
    if (this.lobby.mode === 'new_game') {
      slot.name = heroNameById(slot.startingHeroTemplateId) ?? getFactionMeta(slot.faction).subtitle;
      slot.nameCustomized = false;
    }
    this.broadcastLobby();
  }

  public registerCustomFaction(bundle: CustomFactionBundle): void {
    const normalized = validateAndNormalizeFactionBundle(bundle).value;
    registerCustomFaction(normalized);
    if (this.role === 'host' && this.lobby) {
      const list = [...(this.lobby.customFactions ?? []).filter((b) => b.id !== normalized.id), normalized];
      this.lobby.customFactions = list;
      this.broadcastLobby();
    } else if (this.role === 'guest' && this.hostPeerId) {
      this.sendToPeer(this.hostPeerId, { type: 'register_custom_faction', bundle: normalized });
    }
  }

  public launchGame(): { ok: boolean; error?: string } {
    if (this.role !== 'host' || !this.lobby || this.lobby.status !== 'lobby') {
      return { ok: false, error: 'Lobby is not ready.' };
    }

    let state: GameState;
    if (this.lobby.mode === 'rehost_save' && this.rehostBaseState) {
      state = this.rehostBaseState;
      state.config.turnTimerSeconds = this.lobby.turnTimerSeconds;
      for (const slot of this.lobby.slots) {
        const p = state.players.find((pl) => pl.id === slot.playerId);
        if (!p) continue;
        if (slot.kind === 'ai') {
          convertPlayerSeatToAi(state, p.id);
        } else {
          reclaimPlayerSeatAsHuman(state, p.id);
        }
      }
    } else {
      const activeCustomMap = new Map<string, CustomFactionBundle>();
      for (const b of this.lobby.customFactions ?? []) activeCustomMap.set(b.id, b);
      for (const b of getRegisteredCustomFactions()) activeCustomMap.set(b.id, b);
      const customFactions = Array.from(activeCustomMap.values()).filter((b) =>
        this.lobby!.slots.some((s) => s.faction === b.id),
      );
      for (const slot of this.lobby.slots) {
        if (isCustomFaction(slot.faction)) {
          const found = getCustomFactionBundle(slot.faction);
          if (found && !customFactions.some((x) => x.id === found.id)) {
            customFactions.push(found);
          }
        }
      }
      const config: NewGameConfig = {
        mapTemplate: this.lobby.mapTemplate,
        scenarioId: this.lobby.scenarioId,
        rmgArchetype: this.lobby.rmgArchetype,
        mapSize: this.lobby.mapSize,
        hasUnderground: this.lobby.hasUnderground,
        seed: this.lobby.seed,
        difficulty: this.lobby.difficulty,
        resourceScarcity: this.lobby.resourceScarcity,
        mapElementDensity: this.lobby.mapElementDensity,
        grailVictoryEnabled: this.lobby.grailVictoryEnabled,
        turnTimerSeconds: this.lobby.turnTimerSeconds || undefined,
        ...(customFactions.length > 0 ? { customFactions } : {}),
        players: this.lobby.slots.map((s) => ({
          name: s.name.trim() || heroNameById(s.startingHeroTemplateId) || getFactionMeta(s.faction).subtitle,
          color: s.color,
          faction: s.faction,
          type: s.kind === 'ai' ? 'ai' : 'human',
          team: s.team,
          startingHeroTemplateId: s.startingHeroTemplateId,
        })),
      };
      state = createNewGame(config);
      // Sync final resolved player names back to lobby slots
      for (let i = 0; i < this.lobby.slots.length; i++) {
        if (state.players[i]) {
          this.lobby.slots[i].playerId = state.players[i].id;
          this.lobby.slots[i].name = state.players[i].name;
        }
      }
    }

    // If any seat was left 'open' on launch, treat it as AI so game never stalls
    for (const slot of this.lobby.slots) {
      if (slot.kind === 'open') {
        slot.kind = 'ai';
        slot.ready = true;
        convertPlayerSeatToAi(state, slot.playerId);
      }
    }

    this.gameState = state;
    this.lobby.status = 'in_game';
    this.pushSystemChat('Match started! Good luck, commanders.');
    this.broadcastLobby();
    this.resetTurnTimerIfKeyChanged();
    this.startHostTimerLoop();
    this.broadcastGameSync();
    this.maybeRunHostAiTurn();
    return { ok: true };
  }

  public handSeatToAi(playerId: string): boolean {
    if (this.role !== 'host' || !this.gameState || !this.lobby) return false;
    const changed = convertPlayerSeatToAi(this.gameState, playerId);
    if (!changed) return false;
    const p = this.gameState.players.find((pl) => pl.id === playerId);
    this.pushSystemChat(`Host handed ${p?.name ?? playerId}'s seat over to AI.`);
    this.broadcastLobby();
    this.broadcastGameSync();
    this.maybeRunHostAiTurn();
    return true;
  }

  public dispatchHostCommand(command: MultiplayerCommand): MultiplayerCommandResult {
    if (this.role !== 'host' || !this.gameState || !this.localPlayerId) {
      return {
        ok: false,
        message: 'Host match is not active.',
        sfx: 'error',
        animEvents: [],
        combatEvents: [],
      };
    }
    const res = executeMultiplayerCommand(this.gameState, this.localPlayerId, command, {
      isOnline: true,
    });
    if (res.ok) {
      if (res.dayAdvanced) {
        this.pushNewDayOvernightItems();
      }
      this.resetTurnTimerIfKeyChanged();
      this.broadcastGameSync(res.animEvents, res.combatEvents, res.levelUpChoices, this.localPlayerId);
      this.maybeRunHostAiTurn();
    }
    return res;
  }

  public runHostAutoCombatStep(stepFn: (state: GameState) => { sfx?: string; ended: boolean }): boolean {
    if (this.role !== 'host' || !this.gameState || !this.gameState.combat) return false;
    const res = stepFn(this.gameState);
    const combatEvents: CombatVisualEvent[] = res.sfx
      ? [{ kind: 'sfx', sfx: res.sfx as CombatVisualEvent['sfx'] }]
      : [];
    this.resetTurnTimerIfKeyChanged();
    this.broadcastGameSync([], combatEvents);
    return true;
  }

  public closeRoomAsHost(reason = 'Host closed the room.'): void {
    if (this.role === 'host') {
      for (const peer of this.peersById.values()) {
        if (peer.connected) {
          this.sendToPeer(peer.peerId, { type: 'host_closed', reason });
        }
      }
    }
    this.destroy();
  }

  // ---------------------------------------------------------------------------
  // Guest: Join, Rejoin, Lobby Controls & Commands
  // ---------------------------------------------------------------------------

  public async joinRoom(
    roomCodeInput: string,
    displayName: string,
    serverConfig?: Partial<OnlinePeerServerConfig>,
  ): Promise<void> {
    this.destroy();
    const code = normalizeRoomCode(roomCodeInput);
    if (code.length < 4) {
      throw new Error('Please enter a valid room code.');
    }

    const cfg: OnlinePeerServerConfig = {
      ...DEFAULT_PEER_SERVER,
      ...serverConfig,
      localMode: Boolean(serverConfig?.localMode || isLocalRoomCode(code)),
    };

    this.serverConfig = cfg;
    this.roomCode = code;
    this.hostPeerId = roomCodeToHostPeerId(code);
    this.myPeerId = `${this.hostPeerId}-g-${Math.random().toString(36).slice(2, 8)}`;
    this.role = 'guest';
    this.guestDisplayName = displayName.trim();
    this.rejoinToken = loadSessionToken(code) ?? generateId('tok');
    saveSessionToken(code, this.rejoinToken);
    this.lastError = null;
    this.lastNotice = null;
    this.emitStatus();

    const transport = this.transportFactory(code, cfg);
    this.transport = transport;
    this.bindGuestTransportEvents(transport);

    await transport.open(this.myPeerId);
    await transport.connect(this.hostPeerId);
    this.connected = true;
    this.reconnecting = false;
    this.emitStatus();

    const savedTok = loadSessionToken(code);
    this.sendToPeer(this.hostPeerId, {
      type: savedTok && savedTok === this.rejoinToken ? 'hello' : 'hello',
      displayName: this.guestDisplayName,
      rejoinToken: this.rejoinToken,
    });
  }

  public attemptReconnect(): void {
    if (this.role !== 'guest' || !this.roomCode || this.connected) return;
    this.reconnecting = true;
    this.lastError = null;
    this.emitStatus();
    void this.joinRoom(this.roomCode, this.guestDisplayName, this.serverConfig).catch((err) => {
      this.reconnecting = false;
      this.lastError = err instanceof Error ? err.message : 'Reconnect failed.';
      this.emitStatus();
      this.scheduleGuestReconnect();
    });
  }

  public claimSeat(slotIndex: number): void {
    if (this.role !== 'guest') return;
    this.sendToPeer(this.hostPeerId, { type: 'claim_seat', slotIndex });
  }

  public updateMySlot(patch: GuestSlotPatch): void {
    if (this.role !== 'guest') return;
    const wirePatch: GuestSlotPatch =
      'startingHeroTemplateId' in patch && patch.startingHeroTemplateId === undefined
        ? { ...patch, startingHeroTemplateId: null }
        : patch;
    this.sendToPeer(this.hostPeerId, { type: 'update_my_slot', patch: wirePatch });
  }

  public setReady(ready: boolean): void {
    if (this.role !== 'guest') return;
    this.sendToPeer(this.hostPeerId, { type: 'set_ready', ready });
  }

  public sendCommand(command: MultiplayerCommand): string | null {
    if (this.role !== 'guest' || !this.connected) return null;
    const reqId = `cmd_${++this.cmdSeq}`;
    const ok = this.sendToPeer(this.hostPeerId, {
      type: 'command',
      reqId,
      command,
    });
    return ok ? reqId : null;
  }

  // ---------------------------------------------------------------------------
  // Shared Chat & Cleanup
  // ---------------------------------------------------------------------------

  public sendChat(text: string): void {
    const clean = text.trim().slice(0, 280);
    if (!clean) return;
    if (this.role === 'host') {
      const slot = this.lobby?.slots.find((s) => s.playerId === this.localPlayerId);
      const msg: ChatMessage = {
        id: generateId('msg'),
        senderId: this.localPlayerId ?? 'host',
        senderName: slot?.name ?? 'Host',
        senderColor: slot?.color,
        text: clean,
        timestamp: Date.now(),
      };
      this.chat = [...this.chat.slice(-99), msg];
      this.broadcastChat(msg);
    } else if (this.role === 'guest') {
      this.sendToPeer(this.hostPeerId, { type: 'chat', text: clean });
    }
  }

  public destroy(): void {
    if (this.turnTimerInterval !== null) {
      clearInterval(this.turnTimerInterval);
      this.turnTimerInterval = null;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.transport?.destroy();
    this.transport = null;
    this.peersById.clear();
    this.peersByToken.clear();
    this.pendingOvernightByPlayer.clear();
    this.role = 'none';
    this.connected = false;
    this.reconnecting = false;
    this.signaling = 'closed';
    this.lobby = null;
    this.gameState = null;
    this.rehostBaseState = null;
    this.localPlayerId = null;
    this.turnTimerRemaining = null;
    this.aiRunning = false;
    this.emitStatus();
  }

  // ---------------------------------------------------------------------------
  // Internal Host Logic
  // ---------------------------------------------------------------------------

  private bindHostTransportEvents(transport: P2PTransport): void {
    transport.onSignalingStateChange = (s) => {
      this.signaling = s;
      this.emitStatus();
    };
    transport.onError = (msg) => {
      this.lastError = msg;
      this.emitStatus();
    };
    transport.onPeerConnected = (remotePeerId) => {
      if (!this.peersById.has(remotePeerId)) {
        this.peersById.set(remotePeerId, {
          peerId: remotePeerId,
          rejoinToken: '',
          displayName: 'Guest',
          playerId: null,
          connected: true,
        });
      }
    };
    transport.onPeerDisconnected = (remotePeerId) => {
      const rec = this.peersById.get(remotePeerId);
      if (!rec) return;
      rec.connected = false;
      if (this.lobby && rec.playerId) {
        const slot = this.lobby.slots.find((s) => s.playerId === rec.playerId);
        if (slot && slot.kind === 'human_joined') {
          slot.connected = false;
          this.pushSystemChat(`${slot.name} disconnected. Seat reserved for rejoin.`);
          this.broadcastLobby();
          if (this.gameState) {
            this.broadcastGameSync();
          }
        }
      }
    };
    transport.onMessage = (remotePeerId, raw) => {
      let msg: GuestToHostMessage;
      try {
        msg = JSON.parse(raw) as GuestToHostMessage;
      } catch {
        return;
      }
      this.handleGuestMessage(remotePeerId, msg);
    };
  }

  private handleGuestMessage(remotePeerId: string, msg: GuestToHostMessage): void {
    if (!this.lobby) return;
    let rec = this.peersById.get(remotePeerId);
    if (!rec) {
      rec = {
        peerId: remotePeerId,
        rejoinToken: '',
        displayName: 'Guest',
        playerId: null,
        connected: true,
      };
      this.peersById.set(remotePeerId, rec);
    }

    switch (msg.type) {
      case 'hello':
      case 'rejoin': {
        const token = msg.rejoinToken || generateId('tok');
        const rawName = (msg.displayName || '').trim().slice(0, 22);
        const hasCustomName = rawName.length > 0;
        const chatName = rawName || 'Guest';
        rec.displayName = chatName;
        rec.hasCustomName = hasCustomName;
        rec.rejoinToken = token;
        rec.connected = true;

        // 1. Check rejoin token for seamless mid-game or refresh recovery
        const existingByToken = this.peersByToken.get(token);
        let rejoined = false;
        if (existingByToken?.playerId) {
          const slot = this.lobby.slots.find((s) => s.playerId === existingByToken.playerId);
          if (slot) {
            if (existingByToken.peerId !== remotePeerId) {
              this.peersById.delete(existingByToken.peerId);
            }
            rec.playerId = slot.playerId;
            slot.peerId = remotePeerId;
            slot.connected = true;
            slot.kind = 'human_joined';
            this.peersByToken.set(token, rec);
            rejoined = true;
            if (this.gameState) {
              reclaimPlayerSeatAsHuman(this.gameState, slot.playerId);
              this.pushSystemChat(`${slot.name} reconnected and reclaimed their seat.`);
            }
          }
        }

        // 2. Otherwise assign first open human slot if available
        if (!rejoined) {
          const openSlot = this.lobby.slots.find((s) => s.kind === 'open');
          if (openSlot) {
            openSlot.kind = 'human_joined';
            openSlot.peerId = remotePeerId;
            openSlot.guestName = chatName;
            openSlot.connected = true;
            openSlot.ready = false;
            if (this.lobby.mode === 'new_game' && !openSlot.nameCustomized && hasCustomName) {
              openSlot.name = rawName;
              openSlot.nameCustomized = true;
            }
            rec.playerId = openSlot.playerId;
          }
          this.peersByToken.set(token, rec);
          this.pushSystemChat(
            openSlot
              ? this.lobby.mode === 'rehost_save'
                ? `${chatName} joined ${openSlot.name}'s seat.`
                : `${chatName} joined Seat ${openSlot.slotIndex + 1}.`
              : `${chatName} joined the lobby (no open seat — host can open a slot).`,
          );
        }

        this.sendToPeer(remotePeerId, {
          type: 'welcome',
          assignedPlayerId: rec.playerId,
          rejoinToken: token,
          lobby: this.lobby,
          chat: this.chat,
          rejoined,
        });
        this.broadcastLobby();
        if (this.gameState && rec.playerId) {
          this.sendFilteredSyncToPeer(remotePeerId, rec.playerId);
          if (rejoined) this.broadcastGameSync();
        }
        break;
      }

      case 'claim_seat': {
        if (this.lobby.status !== 'lobby') return;
        const target = this.lobby.slots[msg.slotIndex];
        if (!target || target.kind !== 'open') return;
        if (rec.playerId) {
          const prev = this.lobby.slots.find((s) => s.playerId === rec.playerId);
          if (prev && prev.peerId === remotePeerId) {
            prev.kind = 'open';
            prev.peerId = null;
            prev.guestName = null;
            prev.connected = false;
            prev.ready = false;
            if (this.lobby.mode === 'new_game') {
              prev.name = heroNameById(prev.startingHeroTemplateId) ?? getFactionMeta(prev.faction).subtitle;
              prev.nameCustomized = false;
            }
          }
        }
        target.kind = 'human_joined';
        target.peerId = remotePeerId;
        target.guestName = rec.displayName;
        target.connected = true;
        target.ready = false;
        if (this.lobby.mode === 'new_game' && !target.nameCustomized && rec.hasCustomName) {
          target.name = rec.displayName;
          target.nameCustomized = true;
        }
        rec.playerId = target.playerId;
        this.sendToPeer(remotePeerId, {
          type: 'welcome',
          assignedPlayerId: rec.playerId,
          rejoinToken: rec.rejoinToken,
          lobby: this.lobby,
          chat: this.chat,
        });
        this.broadcastLobby();
        break;
      }

      case 'register_custom_faction': {
        if (this.lobby.status !== 'lobby') return;
        try {
          const normalized = validateAndNormalizeFactionBundle(msg.bundle).value;
          registerCustomFaction(normalized);
          this.lobby.customFactions = [
            ...(this.lobby.customFactions ?? []).filter((b) => b.id !== normalized.id),
            normalized,
          ];
          this.broadcastLobby();
        } catch {
          // Ignore malformed guest bundle
        }
        break;
      }

      case 'update_my_slot': {
        if (this.lobby.status !== 'lobby' || !rec.playerId || this.lobby.mode !== 'new_game') return;
        const slot = this.lobby.slots.find((s) => s.playerId === rec.playerId);
        if (!slot || slot.peerId !== remotePeerId) return;
        const patch = msg.patch;
        if (patch.faction && FACTIONS.includes(patch.faction) && patch.faction !== slot.faction) {
          slot.faction = patch.faction;
          const used = new Set(
            this.lobby.slots
              .filter((s) => s.playerId !== slot.playerId)
              .map((s) => s.startingHeroTemplateId)
              .filter((x): x is string => Boolean(x)),
          );
          const nextHero = defaultHeroIdForFaction(patch.faction, used);
          slot.startingHeroTemplateId = nextHero;
          if (!slot.nameCustomized) {
            slot.name = heroNameById(nextHero) ?? getFactionMeta(patch.faction).subtitle;
          }
        }
        if ('startingHeroTemplateId' in patch) {
          const requested = patch.startingHeroTemplateId;
          if (requested === null || requested === '' || requested === undefined) {
            slot.startingHeroTemplateId = undefined;
            if (!slot.nameCustomized) {
              slot.name = getFactionMeta(slot.faction).subtitle;
            }
          } else {
            const validForFaction = getFactionHeroes(slot.faction).some((h) => h.id === requested);
            const takenByOther = this.lobby.slots.some(
              (s) => s.playerId !== slot.playerId && s.startingHeroTemplateId === requested,
            );
            if (validForFaction && !takenByOther) {
              slot.startingHeroTemplateId = requested;
              if (!slot.nameCustomized) {
                slot.name = heroNameById(requested) ?? getFactionMeta(slot.faction).subtitle;
              }
            }
          }
        }
        if (patch.color && PLAYER_COLORS.includes(patch.color)) slot.color = patch.color;
        if (
          typeof patch.team === 'number' &&
          Number.isInteger(patch.team) &&
          patch.team >= 0 &&
          patch.team < Math.max(4, this.lobby.slots.length)
        ) {
          slot.team = patch.team;
        }
        if (patch.name !== undefined) {
          slot.name = patch.name.slice(0, 22);
          slot.nameCustomized =
            patch.nameCustomized !== undefined ? patch.nameCustomized : Boolean(patch.name.trim());
        }
        this.broadcastLobby();
        break;
      }

      case 'set_ready': {
        if (this.lobby.status !== 'lobby' || !rec.playerId) return;
        const slot = this.lobby.slots.find((s) => s.playerId === rec.playerId);
        if (!slot || slot.peerId !== remotePeerId) return;
        slot.ready = msg.ready;
        this.broadcastLobby();
        break;
      }

      case 'chat': {
        const clean = msg.text.trim().slice(0, 280);
        if (!clean) return;
        const slot = rec.playerId
          ? this.lobby.slots.find((s) => s.playerId === rec.playerId)
          : undefined;
        const chatMsg: ChatMessage = {
          id: generateId('msg'),
          senderId: rec.playerId ?? remotePeerId,
          senderName: slot?.name ?? rec.displayName,
          senderColor: slot?.color,
          text: clean,
          timestamp: Date.now(),
        };
        this.chat = [...this.chat.slice(-99), chatMsg];
        this.broadcastChat(chatMsg);
        break;
      }

      case 'command': {
        if (!this.gameState || !rec.playerId) {
          this.sendToPeer(remotePeerId, {
            type: 'command_ack',
            reqId: msg.reqId,
            ok: false,
            message: 'You are not assigned to an active player seat.',
          });
          return;
        }
        const res = executeMultiplayerCommand(this.gameState, rec.playerId, msg.command, {
          isOnline: true,
        });
        this.sendToPeer(remotePeerId, {
          type: 'command_ack',
          reqId: msg.reqId,
          ok: res.ok,
          message: res.message,
          townNotice: res.townNotice,
          combatToast: res.combatToast,
          sfx: res.sfx,
        });
        if (res.prompt) {
          this.sendToPeer(remotePeerId, {
            type: 'adventure_prompt',
            prompt: res.prompt,
          });
        }
        if (res.exchange) {
          this.sendToPeer(remotePeerId, {
            type: 'exchange_opened',
            heroAId: res.exchange.heroAId,
            heroBId: res.exchange.heroBId,
            sharedSpells: res.exchange.sharedSpells,
          });
        }
        if (res.ok) {
          if (res.dayAdvanced) {
            this.pushNewDayOvernightItems();
          }
          this.resetTurnTimerIfKeyChanged();
          this.broadcastGameSync(
            res.animEvents,
            res.combatEvents,
            res.levelUpChoices,
            rec.playerId,
          );
          this.maybeRunHostAiTurn();
        }
        break;
      }

      case 'ping': {
        this.sendToPeer(remotePeerId, { type: 'pong', ts: msg.ts });
        break;
      }
    }
  }

  private pushNewDayOvernightItems(): void {
    const state = this.gameState;
    if (!state) return;
    const weekBanner =
      state.date.day === 1
        ? `${state.currentWeekEvent.name}: ${state.currentWeekEvent.description}`
        : undefined;
    for (const p of state.players) {
      if (p.type !== 'human' || p.eliminated) continue;
      const list = this.pendingOvernightByPlayer.get(p.id) ?? [];
      if (weekBanner) {
        list.push({ kind: 'day', text: weekBanner });
      }
      this.pendingOvernightByPlayer.set(p.id, list);
    }
  }

  private maybeRunHostAiTurn(): void {
    if (
      this.role !== 'host' ||
      !this.gameState ||
      this.gameState.turnPhase !== 'ai_turn' ||
      this.gameState.combat ||
      this.gameState.victory ||
      this.aiRunning
    ) {
      return;
    }

    this.aiRunning = true;
    const runStep = () => {
      const state = this.gameState;
      if (
        !state ||
        this.role !== 'host' ||
        state.turnPhase !== 'ai_turn' ||
        state.combat ||
        state.victory
      ) {
        this.aiRunning = false;
        return;
      }

      const aiPlayer = state.players[state.currentPlayerIndex];
      const res = runAiTurn(state);
      const animEvents: AdventureAnimEvent[] = [];

      for (const step of res.steps) {
        const viewers = step.visibleToPlayerIds ?? [];
        if (viewers.length === 0) continue;
        for (const vid of viewers) {
          if (
            step.kind === 'move' ||
            step.kind === 'capture_mine' ||
            step.kind === 'capture_town' ||
            step.kind === 'combat_human'
          ) {
            const list = this.pendingOvernightByPlayer.get(vid) ?? [];
            list.push({
              kind: step.kind,
              text: step.summary,
            });
            this.pendingOvernightByPlayer.set(vid, list.slice(-8));
          }
        }
        if (step.kind === 'move' && step.heroId && step.path && step.path.length > 0) {
          animEvents.push({
            kind: 'hero_move',
            heroId: step.heroId,
            path: step.path,
            visibleToPlayerIds: viewers,
          });
        } else if (
          step.coord &&
          (step.kind === 'capture_mine' ||
            step.kind === 'capture_town' ||
            step.kind === 'combat_human')
        ) {
          animEvents.push({
            kind: 'floating_text',
            coord: step.coord,
            text:
              step.kind === 'capture_town'
                ? 'Town Captured!'
                : step.kind === 'capture_mine'
                  ? 'Mine Claimed!'
                  : 'Under Attack!',
            visibleToPlayerIds: viewers,
          });
        }
      }

      if (res.pausedForHumanCombat || state.combat) {
        this.aiRunning = false;
        this.resetTurnTimerIfKeyChanged();
        this.broadcastGameSync(animEvents);
        return;
      }

      const endRes = endTurn(state, { skipHotseatHandoff: true });
      if (endRes.dayAdvanced) {
        this.pushNewDayOvernightItems();
      }
      if (aiPlayer && state.turnPhase === 'ai_turn' && !state.victory) {
        this.broadcastGameSync(animEvents);
        if (this.enableTimers) {
          setTimeout(runStep, 120);
        } else {
          runStep();
        }
        return;
      }

      this.aiRunning = false;
      this.resetTurnTimerIfKeyChanged();
      this.broadcastGameSync(animEvents);
    };

    if (this.enableTimers) {
      setTimeout(runStep, 120);
    } else {
      runStep();
    }
  }

  private getCurrentTimerKey(state: GameState): string {
    if (state.victory) return 'over';
    if (state.combat && state.combat.phase === 'active') {
      const unit = state.combat.units.find((u) => u.id === state.combat?.activeUnitId);
      return `c:${state.combat.id}:${state.combat.round}:${unit?.id ?? ''}`;
    }
    if (state.turnPhase === 'player_turn') {
      return `t:${state.date.totalDays}:${state.currentPlayerIndex}`;
    }
    return 'idle';
  }

  private resetTurnTimerIfKeyChanged(): void {
    const state = this.gameState;
    if (!state || !state.config.turnTimerSeconds || state.config.turnTimerSeconds <= 0) {
      this.turnTimerRemaining = null;
      this.turnTimerKey = '';
      return;
    }
    const nextKey = this.getCurrentTimerKey(state);
    if (nextKey === 'over' || nextKey === 'idle') {
      this.turnTimerRemaining = null;
      this.turnTimerKey = nextKey;
      return;
    }
    if (nextKey !== this.turnTimerKey) {
      this.turnTimerKey = nextKey;
      this.turnTimerRemaining = state.config.turnTimerSeconds;
    }
  }

  private startHostTimerLoop(): void {
    if (!this.enableTimers) return;
    if (this.turnTimerInterval !== null) {
      clearInterval(this.turnTimerInterval);
      this.turnTimerInterval = null;
    }
    this.turnTimerInterval = setInterval(() => {
      if (this.role !== 'host' || !this.gameState) return;
      if (this.turnTimerRemaining === null) return;
      this.turnTimerRemaining = Math.max(0, this.turnTimerRemaining - 1);
      this.callbacks.onTimerSync?.(this.turnTimerRemaining);
      for (const peer of this.peersById.values()) {
        if (peer.connected) {
          this.sendToPeer(peer.peerId, {
            type: 'timer_sync',
            turnTimerRemaining: this.turnTimerRemaining,
          });
        }
      }
      if (this.turnTimerRemaining === 0) {
        enforceTurnTimeout(this.gameState, { isOnline: true });
        this.resetTurnTimerIfKeyChanged();
        this.broadcastGameSync();
        this.maybeRunHostAiTurn();
      }
    }, 1000);
  }

  private broadcastLobby(): void {
    if (!this.lobby) return;
    this.emitLobby();
    for (const peer of this.peersById.values()) {
      if (peer.connected) {
        this.sendToPeer(peer.peerId, {
          type: 'lobby_state',
          lobby: this.lobby,
        });
      }
    }
  }

  private broadcastChat(message: ChatMessage): void {
    this.callbacks.onChat?.([...this.chat]);
    if (this.role === 'host') {
      for (const peer of this.peersById.values()) {
        if (peer.connected) {
          this.sendToPeer(peer.peerId, { type: 'chat', message });
        }
      }
    }
  }

  private pushSystemChat(text: string): void {
    const msg: ChatMessage = {
      id: generateId('sys'),
      senderId: 'system',
      senderName: 'Chronicle',
      text,
      timestamp: Date.now(),
      system: true,
    };
    this.chat = [...this.chat.slice(-99), msg];
    this.broadcastChat(msg);
  }

  private broadcastGameSync(
    animEvents: AdventureAnimEvent[] = [],
    combatEvents: CombatVisualEvent[] = [],
    levelUpChoices: LevelUpChoice[] = [],
    _actorPlayerId?: string,
  ): void {
    const state = this.gameState;
    if (!state) return;
    this.syncSeq += 1;
    const remoteCombat = getRemoteCombatSummary(state);
    const disconnectedPlayerIds = this.getDisconnectedPlayerIds();

    // Deliver to Host UI directly
    const hostPlayerId = this.localPlayerId ?? state.players[0]?.id ?? 'player_0';
    const hostOvernight = this.consumeOvernightForPlayer(state, hostPlayerId);
    const hostAnims = animEvents.filter((e) => e.visibleToPlayerIds.includes(hostPlayerId));
    const hostLevels = levelUpChoices.filter(
      (c) => state.heroes[c.heroId]?.ownerId === hostPlayerId,
    );

    this.callbacks.onGameSync?.({
      state,
      localPlayerId: hostPlayerId,
      remoteCombat,
      disconnectedPlayerIds,
      turnTimerRemaining: this.turnTimerRemaining,
      animEvents: hostAnims,
      combatEvents,
      levelUpChoices: hostLevels,
      overnightItems: hostOvernight,
      isHost: true,
    });

    // Deliver fog-filtered snapshots to every connected guest
    for (const peer of this.peersById.values()) {
      if (!peer.connected || !peer.playerId) continue;
      this.sendFilteredSyncToPeer(
        peer.peerId,
        peer.playerId,
        animEvents,
        combatEvents,
        levelUpChoices,
      );
    }
  }

  private sendFilteredSyncToPeer(
    peerId: string,
    playerId: string,
    animEvents: AdventureAnimEvent[] = [],
    combatEvents: CombatVisualEvent[] = [],
    levelUpChoices: LevelUpChoice[] = [],
  ): void {
    const state = this.gameState;
    if (!state) return;
    const filtered = fogFilterStateForPlayer(state, playerId);
    const isCombatParticipant = Boolean(
      state.combat &&
        (state.combat.attackerPlayerId === playerId ||
          state.combat.defenderPlayerId === playerId),
    );
    const peerAnims = animEvents.filter((e) => e.visibleToPlayerIds.includes(playerId));
    const peerLevels = levelUpChoices.filter(
      (c) => state.heroes[c.heroId]?.ownerId === playerId,
    );
    const overnightItems = this.consumeOvernightForPlayer(state, playerId);

    this.sendToPeer(peerId, {
      type: 'game_sync',
      state: filtered,
      seq: this.syncSeq,
      remoteCombat: getRemoteCombatSummary(state),
      disconnectedPlayerIds: this.getDisconnectedPlayerIds(),
      turnTimerRemaining: this.turnTimerRemaining,
      animEvents: peerAnims,
      combatEvents: isCombatParticipant ? combatEvents : [],
      levelUpChoices: peerLevels,
      overnightItems,
    });
  }

  private consumeOvernightForPlayer(state: GameState, playerId: string): OvernightSyncItem[] {
    const cp = state.players[state.currentPlayerIndex];
    if (!cp || cp.id !== playerId || state.turnPhase !== 'player_turn') return [];
    const items = this.pendingOvernightByPlayer.get(playerId) ?? [];
    if (items.length > 0) {
      this.pendingOvernightByPlayer.set(playerId, []);
    }
    return items;
  }

  // ---------------------------------------------------------------------------
  // Internal Guest Logic
  // ---------------------------------------------------------------------------

  private bindGuestTransportEvents(transport: P2PTransport): void {
    transport.onSignalingStateChange = (s) => {
      this.signaling = s;
      this.emitStatus();
    };
    transport.onError = (msg) => {
      this.lastError = msg;
      this.emitStatus();
    };
    transport.onPeerDisconnected = () => {
      this.connected = false;
      this.lastNotice = 'Lost connection to Host — attempting to reconnect…';
      this.emitStatus();
      if (this.role === 'guest') {
        this.scheduleGuestReconnect();
      }
    };
    transport.onMessage = (_remote, raw) => {
      let msg: HostToGuestMessage;
      try {
        msg = JSON.parse(raw) as HostToGuestMessage;
      } catch {
        return;
      }
      this.handleHostMessage(msg);
    };
  }

  private scheduleGuestReconnect(): void {
    if (!this.enableTimers || this.role !== 'guest' || this.reconnectTimer !== null) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.role === 'guest' && !this.connected) {
        this.attemptReconnect();
      }
    }, 3500);
  }

  private handleHostMessage(msg: HostToGuestMessage): void {
    switch (msg.type) {
      case 'welcome': {
        this.localPlayerId = msg.assignedPlayerId;
        this.rejoinToken = msg.rejoinToken;
        saveSessionToken(this.roomCode, msg.rejoinToken);
        if (msg.lobby.customFactions?.length) {
          for (const b of msg.lobby.customFactions) {
            try { registerCustomFaction(validateAndNormalizeFactionBundle(b).value); } catch { /* ignore invalid */ }
          }
        }
        this.lobby = msg.lobby;
        this.chat = msg.chat;
        this.lastNotice = msg.rejoined ? 'Reconnected to your seat!' : null;
        this.emitLobby();
        this.callbacks.onChat?.([...this.chat]);
        this.emitStatus();
        break;
      }
      case 'lobby_state': {
        if (msg.lobby.customFactions?.length) {
          for (const b of msg.lobby.customFactions) {
            try { registerCustomFaction(validateAndNormalizeFactionBundle(b).value); } catch { /* ignore invalid */ }
          }
        }
        this.lobby = msg.lobby;
        const prevLocalPlayerId = this.localPlayerId;
        if (this.myPeerId) {
          const assigned = msg.lobby.slots.find(
            (s) => s.kind === 'human_joined' && s.peerId === this.myPeerId,
          );
          this.localPlayerId = assigned ? assigned.playerId : null;
        }
        this.emitLobby();
        if (this.localPlayerId !== prevLocalPlayerId) {
          this.emitStatus();
        }
        break;
      }
      case 'game_sync': {
        if (msg.state.customFactions?.length) {
          for (const b of msg.state.customFactions) {
            try { registerCustomFaction(validateAndNormalizeFactionBundle(b).value); } catch { /* ignore invalid */ }
          }
        }
        this.gameState = msg.state;
        this.turnTimerRemaining = msg.turnTimerRemaining;
        this.callbacks.onGameSync?.({
          state: msg.state,
          localPlayerId: this.localPlayerId,
          remoteCombat: msg.remoteCombat,
          disconnectedPlayerIds: msg.disconnectedPlayerIds,
          turnTimerRemaining: msg.turnTimerRemaining,
          animEvents: msg.animEvents ?? [],
          combatEvents: msg.combatEvents ?? [],
          levelUpChoices: msg.levelUpChoices ?? [],
          overnightItems: msg.overnightItems ?? [],
          isHost: false,
        });
        break;
      }
      case 'timer_sync': {
        this.turnTimerRemaining = msg.turnTimerRemaining;
        this.callbacks.onTimerSync?.(msg.turnTimerRemaining);
        break;
      }
      case 'adventure_prompt': {
        this.callbacks.onPrompt?.(msg.prompt);
        break;
      }
      case 'exchange_opened': {
        this.callbacks.onExchangeOpened?.({
          heroAId: msg.heroAId,
          heroBId: msg.heroBId,
          sharedSpells: msg.sharedSpells,
        });
        break;
      }
      case 'command_ack': {
        this.callbacks.onCommandAck?.({
          ok: msg.ok,
          message: msg.message,
          townNotice: msg.townNotice,
          combatToast: msg.combatToast,
          sfx: msg.sfx,
        });
        break;
      }
      case 'chat': {
        this.chat = [...this.chat.slice(-99), msg.message];
        this.callbacks.onChat?.([...this.chat]);
        break;
      }
      case 'seat_notice': {
        this.lastNotice = msg.message;
        this.emitStatus();
        break;
      }
      case 'host_closed': {
        this.callbacks.onHostClosed?.(msg.reason);
        this.destroy();
        break;
      }
      case 'error': {
        this.lastError = msg.message;
        this.emitStatus();
        break;
      }
      case 'pong':
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Emit Helpers
  // ---------------------------------------------------------------------------

  private sendToPeer(peerId: string, msg: HostToGuestMessage | GuestToHostMessage): boolean {
    if (!this.transport) return false;
    return this.transport.send(peerId, JSON.stringify(msg));
  }

  private emitLobby(): void {
    this.callbacks.onLobbyChange?.(
      this.lobby ? { ...this.lobby, slots: this.lobby.slots.map((s) => ({ ...s })) } : null,
      this.localPlayerId,
    );
  }

  private emitStatus(): void {
    this.callbacks.onStatusChange?.({
      role: this.role,
      localPlayerId: this.localPlayerId,
      signaling: this.signaling,
      connected: this.connected,
      reconnecting: this.reconnecting,
      error: this.lastError,
      notice: this.lastNotice,
    });
  }
}
