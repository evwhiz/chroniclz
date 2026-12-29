// =============================================================================
// Chroniclz Online Multiplayer Wire Protocol, Room Codes & Payload Chunking
// (100% Node-safe; browser helpers check typeof window safely)
// =============================================================================

import type {
  AdventureAnimEvent,
  ChatMessage,
  CombatVisualEvent,
  CustomFactionBundle,
  DifficultyId,
  FactionId,
  GameState,
  LevelUpChoice,
  MapSizeId,
  MapTemplateId,
  MultiplayerCommand,
  OnlineLobbySlot,
  OnlineLobbyState,
  OnlinePeerServerConfig,
  PlayerColor,
  RemoteCombatSummary,
  ResourceScarcityId,
  RmgArchetypeSelection,
  SpellId,
} from '../core';
import type { AdventurePrompt } from '../engine/adventureActions';

export const DEFAULT_PEER_SERVER: OnlinePeerServerConfig = {
  host: '0.peerjs.com',
  port: 443,
  path: '/',
  key: 'peerjs',
  secure: true,
  localMode: false,
};

export const PEER_ID_PREFIX = 'chroniclz-v1-';
export const RTC_CHUNK_SIZE = 14000;
const CHUNK_STALE_MS = 15000;

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(localMode = false): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return localMode ? `LOCAL-${code}` : code;
}

export function normalizeRoomCode(input: string): string {
  const trimmed = input.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (trimmed.startsWith('LOCAL-')) {
    return `LOCAL-${trimmed.slice(6).replace(/-/g, '').slice(0, 8)}`;
  }
  return trimmed.replace(/-/g, '').slice(0, 12);
}

export function isLocalRoomCode(code: string): boolean {
  return normalizeRoomCode(code).startsWith('LOCAL-');
}

export function roomCodeToHostPeerId(code: string): string {
  const normalized = normalizeRoomCode(code).replace(/[^A-Z0-9]/g, '').toLowerCase();
  return `${PEER_ID_PREFIX}${normalized}`;
}

export function buildInviteUrl(roomCode: string): string {
  const code = normalizeRoomCode(roomCode);
  if (typeof window === 'undefined') {
    return `?join=${encodeURIComponent(code)}`;
  }
  const url = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(code)}`;
  return url;
}

export function parseJoinCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('join');
    if (!raw) return null;
    const norm = normalizeRoomCode(raw);
    return norm.length >= 4 ? norm : null;
  } catch {
    return null;
  }
}

// -----------------------------------------------------------------------------
// Chunking / Reassembly (safe under WebRTC SCTP 16KB message limits)
// -----------------------------------------------------------------------------

interface ChunkEnvelope {
  __c: 1;
  id: string;
  i: number;
  n: number;
  d: string;
}

export function chunkPayload(msgId: string, json: string, chunkSize = RTC_CHUNK_SIZE): string[] {
  if (json.length <= chunkSize) {
    return [json];
  }
  const total = Math.ceil(json.length / chunkSize);
  const parts: string[] = [];
  for (let i = 0; i < total; i++) {
    const env: ChunkEnvelope = {
      __c: 1,
      id: msgId,
      i,
      n: total,
      d: json.slice(i * chunkSize, (i + 1) * chunkSize),
    };
    parts.push(JSON.stringify(env));
  }
  return parts;
}

interface PendingChunkBuffer {
  total: number;
  received: number;
  parts: Array<string | null>;
  updatedAt: number;
}

export class ChunkReassembler {
  private readonly buffers = new Map<string, PendingChunkBuffer>();

  public push(raw: string, now = Date.now()): string | null {
    this.pruneStale(now);
    if (!raw.startsWith('{"__c":1,')) {
      return raw;
    }
    let env: ChunkEnvelope;
    try {
      env = JSON.parse(raw) as ChunkEnvelope;
    } catch {
      return null;
    }
    if (
      env.__c !== 1 ||
      typeof env.id !== 'string' ||
      typeof env.i !== 'number' ||
      typeof env.n !== 'number' ||
      typeof env.d !== 'string' ||
      env.n <= 0 ||
      env.i < 0 ||
      env.i >= env.n
    ) {
      return null;
    }

    let buf = this.buffers.get(env.id);
    if (!buf || buf.total !== env.n) {
      buf = {
        total: env.n,
        received: 0,
        parts: Array.from({ length: env.n }, () => null),
        updatedAt: now,
      };
      this.buffers.set(env.id, buf);
    }

    if (buf.parts[env.i] === null) {
      buf.parts[env.i] = env.d;
      buf.received += 1;
    }
    buf.updatedAt = now;

    if (buf.received === buf.total) {
      this.buffers.delete(env.id);
      return buf.parts.join('');
    }
    return null;
  }

  public pruneStale(now = Date.now()): void {
    for (const [id, buf] of this.buffers.entries()) {
      if (now - buf.updatedAt > CHUNK_STALE_MS) {
        this.buffers.delete(id);
      }
    }
  }

  public clear(): void {
    this.buffers.clear();
  }
}

// -----------------------------------------------------------------------------
// Strongly Typed Wire Messages (Guest <-> Host)
// -----------------------------------------------------------------------------

export interface GuestSlotPatch {
  name?: string;
  nameCustomized?: boolean;
  faction?: FactionId;
  color?: PlayerColor;
  team?: number;
  startingHeroTemplateId?: string | null;
}

export interface HostLobbySettingsPatch {
  mapTemplate?: MapTemplateId;
  scenarioId?: string;
  rmgArchetype?: RmgArchetypeSelection;
  mapSize?: MapSizeId;
  hasUnderground?: boolean;
  seed?: number;
  difficulty?: DifficultyId;
  resourceScarcity?: ResourceScarcityId;
  mapElementDensity?: number;
  grailVictoryEnabled?: boolean;
  turnTimerSeconds?: number;
}

export interface OvernightSyncItem {
  kind: 'move' | 'capture_mine' | 'capture_town' | 'combat_human' | 'day' | 'warning';
  text: string;
  colorHex?: string;
}

export type GuestToHostMessage =
  | { type: 'hello'; displayName: string; rejoinToken?: string }
  | { type: 'rejoin'; rejoinToken: string; displayName: string }
  | { type: 'claim_seat'; slotIndex: number }
  | { type: 'update_my_slot'; patch: GuestSlotPatch }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'command'; reqId: string; command: MultiplayerCommand }
  | { type: 'chat'; text: string }
  | { type: 'register_custom_faction'; bundle: CustomFactionBundle }
  | { type: 'ping'; ts: number };

export type HostToGuestMessage =
  | {
      type: 'welcome';
      assignedPlayerId: string | null;
      rejoinToken: string;
      lobby: OnlineLobbyState;
      chat: ChatMessage[];
      rejoined?: boolean;
    }
  | { type: 'lobby_state'; lobby: OnlineLobbyState }
  | {
      type: 'game_sync';
      state: GameState;
      seq: number;
      remoteCombat: RemoteCombatSummary | null;
      disconnectedPlayerIds: string[];
      turnTimerRemaining: number | null;
      animEvents?: AdventureAnimEvent[];
      combatEvents?: CombatVisualEvent[];
      levelUpChoices?: LevelUpChoice[];
      overnightItems?: OvernightSyncItem[];
    }
  | {
      type: 'timer_sync';
      turnTimerRemaining: number | null;
    }
  | { type: 'adventure_prompt'; prompt: AdventurePrompt }
  | {
      type: 'exchange_opened';
      heroAId: string;
      heroBId: string;
      sharedSpells: SpellId[];
    }
  | {
      type: 'command_ack';
      reqId: string;
      ok: boolean;
      message: string;
      townNotice?: string;
      combatToast?: string;
      sfx?: string;
    }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'seat_notice'; message: string; playerId?: string }
  | { type: 'host_closed'; reason: string }
  | { type: 'error'; message: string }
  | { type: 'pong'; ts: number };

export type WireMessage = GuestToHostMessage | HostToGuestMessage;

export type { OnlineLobbySlot };
