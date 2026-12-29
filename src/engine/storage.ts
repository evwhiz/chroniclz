// =============================================================================
// Persistence Layer: IndexedDB Save/Load, JSON Import/Export & Hall of Fame
// =============================================================================

import {
  GAME_SCHEMA_VERSION,
  HALL_OF_FAME_RANKS,
  calculateHallOfFameScore,
} from '../core';
import type {
  CustomFactionBundle,
  DifficultyId,
  FactionId,
  GameState,
  HallOfFameEntry,
  MapSizeId,
  ResourceScarcityId,
  SaveSlotMeta,
  SerializedGameState,
} from '../core';
import { validateAndNormalizeFactionBundle } from '../factionBuilder/validator';

const DB_NAME = 'homm3_web_persistence';
const DB_VERSION = 2;
const STORE_SAVES = 'saves';
const STORE_HOF = 'hall_of_fame';
const STORE_CUSTOM_FACTIONS = 'custom_factions';

const LS_SAVES_KEY = 'homm3_saves_v1';
const LS_HOF_KEY = 'homm3_hof_v1';
const LS_CUSTOM_FACTIONS_KEY = 'chroniclz_custom_factions_v1';
export const AUTOSAVE_SLOT_ID = '__autosave__';
const MAX_HOF_ENTRIES = 25;

// In-memory fallback for non-browser / Node / Vitest environments
const memorySaves = new Map<string, SerializedGameState>();
const memoryCustomFactions = new Map<string, CustomFactionBundle>();
let memoryHof: HallOfFameEntry[] = [];

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function hasLocalStorage(): boolean {
  try {
    if (
      typeof localStorage === 'undefined' ||
      localStorage === null ||
      typeof localStorage.getItem !== 'function' ||
      typeof localStorage.setItem !== 'function' ||
      typeof localStorage.removeItem !== 'function'
    ) {
      return false;
    }
    const probeKey = '__homm3_ls_probe__';
    localStorage.setItem(probeKey, '1');
    localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!hasIndexedDB()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SAVES)) {
          db.createObjectStore(STORE_SAVES, { keyPath: 'meta.id' });
        }
        if (!db.objectStoreNames.contains(STORE_HOF)) {
          db.createObjectStore(STORE_HOF, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_CUSTOM_FACTIONS)) {
          db.createObjectStore(STORE_CUSTOM_FACTIONS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function buildSaveMeta(
  state: GameState,
  slotId: string,
  slotName: string,
  isAutoSave = false,
): SaveSlotMeta {
  const current = state.players[state.currentPlayerIndex] ?? state.players[0];
  const humanPlayerCount = state.players.filter((p) => p.type === 'human').length;
  return {
    id: slotId,
    name: slotName,
    savedAt: new Date().toISOString(),
    mapTemplate: state.config.mapTemplate,
    mapSize: state.config.mapSize,
    difficulty: state.config.difficulty,
    resourceScarcity: state.config.resourceScarcity,
    date: { ...state.date },
    currentPlayerName: current?.name ?? 'Unknown',
    currentPlayerFaction: current?.faction ?? 'castle',
    currentPlayerColor: current?.color ?? 'red',
    isAutoSave,
    humanPlayerCount,
    playerSummaries: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      faction: p.faction,
      type: p.type,
      team: p.team,
      eliminated: p.eliminated,
    })),
  };
}

function deepCloneState<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function readLocalSaves(): Record<string, SerializedGameState> {
  if (!hasLocalStorage()) return {};
  try {
    const raw = localStorage.getItem(LS_SAVES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, SerializedGameState>;
  } catch {
    return {};
  }
}

function writeLocalSaves(map: Record<string, SerializedGameState>): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(LS_SAVES_KEY, JSON.stringify(map));
  } catch {
    // Quota exceeded or private mode — keep memory fallback intact
  }
}

// -----------------------------------------------------------------------------
// Save / Load API
// -----------------------------------------------------------------------------

export async function saveGameToSlot(
  state: GameState,
  slotId: string,
  slotName: string,
  isAutoSave = false,
): Promise<SaveSlotMeta> {
  const meta = buildSaveMeta(state, slotId, slotName, isAutoSave);
  const payload: SerializedGameState = {
    schemaVersion: GAME_SCHEMA_VERSION,
    meta,
    state: deepCloneState(state),
  };

  memorySaves.set(slotId, payload);

  const db = await openDatabase();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_SAVES, 'readwrite');
        tx.objectStore(STORE_SAVES).put(payload);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
    return meta;
  }

  const ls = readLocalSaves();
  ls[slotId] = payload;
  writeLocalSaves(ls);
  return meta;
}

export async function saveAutosave(state: GameState): Promise<SaveSlotMeta> {
  const label = `Autosave — M${state.date.month} W${state.date.week} D${state.date.day}`;
  return saveGameToSlot(state, AUTOSAVE_SLOT_ID, label, true);
}

export async function loadGameFromSlot(
  slotId: string,
): Promise<SerializedGameState | null> {
  const db = await openDatabase();
  if (db) {
    const loaded = await new Promise<SerializedGameState | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_SAVES, 'readonly');
        const req = tx.objectStore(STORE_SAVES).get(slotId);
        req.onsuccess = () => resolve((req.result as SerializedGameState) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    db.close();
    if (loaded) return deepCloneState(loaded);
  }

  const ls = readLocalSaves();
  if (ls[slotId]) return deepCloneState(ls[slotId]);

  const mem = memorySaves.get(slotId);
  return mem ? deepCloneState(mem) : null;
}

export async function listSaveSlots(): Promise<SaveSlotMeta[]> {
  let metas: SaveSlotMeta[] = [];

  const db = await openDatabase();
  if (db) {
    metas = await new Promise<SaveSlotMeta[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_SAVES, 'readonly');
        const req = tx.objectStore(STORE_SAVES).getAll();
        req.onsuccess = () => {
          const all = (req.result as SerializedGameState[]) ?? [];
          resolve(all.map((s) => s.meta));
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    db.close();
  } else if (hasLocalStorage()) {
    const ls = readLocalSaves();
    const byId = new Map<string, SaveSlotMeta>();
    for (const s of Object.values(ls)) {
      byId.set(s.meta.id, s.meta);
    }
    for (const s of memorySaves.values()) {
      if (!byId.has(s.meta.id)) {
        byId.set(s.meta.id, s.meta);
      }
    }
    metas = Array.from(byId.values());
  } else {
    metas = Array.from(memorySaves.values()).map((s) => s.meta);
  }

  return metas.sort((a, b) => {
    if (a.isAutoSave && !b.isAutoSave) return -1;
    if (!a.isAutoSave && b.isAutoSave) return 1;
    return b.savedAt.localeCompare(a.savedAt);
  });
}

export async function deleteSaveSlot(slotId: string): Promise<void> {
  memorySaves.delete(slotId);

  const db = await openDatabase();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_SAVES, 'readwrite');
        tx.objectStore(STORE_SAVES).delete(slotId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
    return;
  }

  const ls = readLocalSaves();
  if (slotId in ls) {
    delete ls[slotId];
    writeLocalSaves(ls);
  }
}

// -----------------------------------------------------------------------------
// JSON Export / Import
// -----------------------------------------------------------------------------

export function exportSaveJson(
  state: GameState,
  slotName?: string,
): string {
  const id = `export_${Date.now()}`;
  const name =
    slotName ??
    `Chroniclz Save M${state.date.month} W${state.date.week} D${state.date.day}`;
  const payload: SerializedGameState = {
    schemaVersion: GAME_SCHEMA_VERSION,
    meta: buildSaveMeta(state, id, name, false),
    state: deepCloneState(state),
  };
  return JSON.stringify(payload, null, 2);
}

export function importSaveJson(json: string): SerializedGameState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Invalid save file: malformed JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid save file: expected JSON object.');
  }

  const candidate = parsed as Partial<SerializedGameState>;
  if (
    typeof candidate.schemaVersion !== 'number' ||
    !candidate.state ||
    typeof candidate.state !== 'object' ||
    !Array.isArray(candidate.state.players) ||
    !candidate.state.map ||
    !candidate.state.date
  ) {
    throw new Error('Invalid save file: missing required Chroniclz game state fields.');
  }

  if (candidate.schemaVersion > GAME_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported save version ${candidate.schemaVersion} (max supported: ${GAME_SCHEMA_VERSION}).`,
    );
  }

  const meta =
    candidate.meta ??
    buildSaveMeta(
      candidate.state,
      `imported_${Date.now()}`,
      'Imported Save',
      false,
    );

  return {
    schemaVersion: candidate.schemaVersion,
    meta,
    state: deepCloneState(candidate.state),
  };
}

// -----------------------------------------------------------------------------
// Hall of Fame Persistence
// -----------------------------------------------------------------------------

export interface RecordHallOfFameInput {
  playerName: string;
  faction: FactionId;
  difficulty: DifficultyId;
  resourceScarcity: ResourceScarcityId;
  mapSize: MapSizeId;
  victoryReason: 'conquest' | 'grail';
  days: number;
  townsOwned: number;
  grailBuilt: boolean;
  allEnemiesDefeated: boolean;
}

function readLocalHof(): HallOfFameEntry[] {
  if (!hasLocalStorage()) return [...memoryHof];
  try {
    const raw = localStorage.getItem(LS_HOF_KEY);
    if (!raw) return [...memoryHof];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HallOfFameEntry[]) : [...memoryHof];
  } catch {
    return [...memoryHof];
  }
}

function writeLocalHof(entries: HallOfFameEntry[]): void {
  memoryHof = [...entries];
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(LS_HOF_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage quota errors
  }
}

export async function getHallOfFame(): Promise<HallOfFameEntry[]> {
  let entries: HallOfFameEntry[] = [];

  const db = await openDatabase();
  if (db) {
    entries = await new Promise<HallOfFameEntry[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_HOF, 'readonly');
        const req = tx.objectStore(STORE_HOF).getAll();
        req.onsuccess = () => resolve((req.result as HallOfFameEntry[]) ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    db.close();
  } else {
    entries = readLocalHof();
  }

  return entries
    .sort((a, b) => b.finalScore - a.finalScore || a.days - b.days)
    .slice(0, MAX_HOF_ENTRIES);
}

export async function recordHallOfFameEntry(
  input: RecordHallOfFameInput,
): Promise<HallOfFameEntry> {
  const scored = calculateHallOfFameScore({
    days: input.days,
    townsOwned: input.townsOwned,
    allEnemiesDefeated: input.allEnemiesDefeated,
    grailBuilt: input.grailBuilt,
    difficulty: input.difficulty,
  });

  const rank =
    HALL_OF_FAME_RANKS.find((r) => scored.finalScore >= r.minScore) ??
    scored.rank;

  const entry: HallOfFameEntry = {
    id: `hof_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
    playerName: input.playerName,
    faction: input.faction,
    difficulty: input.difficulty,
    resourceScarcity: input.resourceScarcity,
    mapSize: input.mapSize,
    victoryReason: input.victoryReason,
    days: input.days,
    townsOwned: input.townsOwned,
    grailBuilt: input.grailBuilt,
    allEnemiesDefeated: input.allEnemiesDefeated,
    baseScore: scored.baseScore,
    finalScore: scored.finalScore,
    rankCreatureId: rank.creatureId,
    rankTitle: rank.title,
    achievedAt: new Date().toISOString(),
  };

  const db = await openDatabase();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_HOF, 'readwrite');
        tx.objectStore(STORE_HOF).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  const current = readLocalHof();
  current.push(entry);
  current.sort((a, b) => b.finalScore - a.finalScore || a.days - b.days);
  writeLocalHof(current.slice(0, MAX_HOF_ENTRIES));

  return entry;
}

export async function recordVictoryToHallOfFame(
  state: GameState,
): Promise<HallOfFameEntry | null> {
  if (!state.victory) return null;
  const winner = state.players.find((p) => p.id === state.victory?.winnerPlayerId);
  if (!winner) return null;

  const townsOwned = Object.values(state.towns).filter(
    (t) => t.ownerId === winner.id,
  ).length;
  const grailBuilt = Object.values(state.towns).some(
    (t) => t.ownerId === winner.id && t.hasGrail,
  );
  const allEnemiesDefeated = state.players.every(
    (p) => p.team === winner.team || p.eliminated,
  );

  return recordHallOfFameEntry({
    playerName: winner.name,
    faction: winner.faction,
    difficulty: state.config.difficulty,
    resourceScarcity: state.config.resourceScarcity,
    mapSize: state.config.mapSize,
    victoryReason: state.victory.reason,
    days: state.date.totalDays,
    townsOwned,
    grailBuilt,
    allEnemiesDefeated,
  });
}

// -----------------------------------------------------------------------------
// Custom Faction Bundle Persistence & JSON Export / Import
// -----------------------------------------------------------------------------

function readLocalCustomFactions(): Record<string, CustomFactionBundle> {
  if (!hasLocalStorage()) return {};
  try {
    const raw = localStorage.getItem(LS_CUSTOM_FACTIONS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CustomFactionBundle>) : {};
  } catch {
    return {};
  }
}

function writeLocalCustomFactions(map: Record<string, CustomFactionBundle>): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(LS_CUSTOM_FACTIONS_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors — memory fallback remains available
  }
}

export async function saveCustomFactionBundle(
  bundle: CustomFactionBundle,
): Promise<CustomFactionBundle> {
  const normalized = validateAndNormalizeFactionBundle(bundle).value;
  const cloned = deepCloneState(normalized);
  memoryCustomFactions.set(cloned.id, cloned);

  const db = await openDatabase();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_CUSTOM_FACTIONS, 'readwrite');
        tx.objectStore(STORE_CUSTOM_FACTIONS).put(cloned);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
    return cloned;
  }

  const ls = readLocalCustomFactions();
  ls[cloned.id] = cloned;
  writeLocalCustomFactions(ls);
  return cloned;
}

export async function loadCustomFactionBundle(
  factionId: string,
): Promise<CustomFactionBundle | null> {
  const db = await openDatabase();
  if (db) {
    const loaded = await new Promise<CustomFactionBundle | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_CUSTOM_FACTIONS, 'readonly');
        const req = tx.objectStore(STORE_CUSTOM_FACTIONS).get(factionId);
        req.onsuccess = () => resolve((req.result as CustomFactionBundle) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    db.close();
    if (loaded) return deepCloneState(validateAndNormalizeFactionBundle(loaded).value);
  }

  const ls = readLocalCustomFactions();
  if (ls[factionId]) return deepCloneState(validateAndNormalizeFactionBundle(ls[factionId]).value);

  const mem = memoryCustomFactions.get(factionId);
  return mem ? deepCloneState(mem) : null;
}

export async function listCustomFactionBundles(): Promise<CustomFactionBundle[]> {
  let rawList: CustomFactionBundle[] = [];
  const db = await openDatabase();
  if (db) {
    rawList = await new Promise<CustomFactionBundle[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_CUSTOM_FACTIONS, 'readonly');
        const req = tx.objectStore(STORE_CUSTOM_FACTIONS).getAll();
        req.onsuccess = () => resolve((req.result as CustomFactionBundle[]) ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    db.close();
  } else if (hasLocalStorage()) {
    const ls = readLocalCustomFactions();
    const byId = new Map<string, CustomFactionBundle>();
    for (const b of Object.values(ls)) byId.set(b.id, b);
    for (const b of memoryCustomFactions.values()) {
      if (!byId.has(b.id)) byId.set(b.id, b);
    }
    rawList = Array.from(byId.values());
  } else {
    rawList = Array.from(memoryCustomFactions.values());
  }

  return rawList
    .map((b) => {
      try {
        return validateAndNormalizeFactionBundle(b).value;
      } catch {
        return null;
      }
    })
    .filter((b): b is CustomFactionBundle => b !== null)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deleteCustomFactionBundle(factionId: string): Promise<void> {
  memoryCustomFactions.delete(factionId);
  const db = await openDatabase();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_CUSTOM_FACTIONS, 'readwrite');
        tx.objectStore(STORE_CUSTOM_FACTIONS).delete(factionId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
    return;
  }

  const ls = readLocalCustomFactions();
  if (factionId in ls) {
    delete ls[factionId];
    writeLocalCustomFactions(ls);
  }
}

export function exportCustomFactionJson(bundle: CustomFactionBundle): string {
  const normalized = validateAndNormalizeFactionBundle(bundle).value;
  return JSON.stringify(normalized, null, 2);
}

export function importCustomFactionJson(json: string): CustomFactionBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Invalid faction bundle: malformed JSON.');
  }
  return validateAndNormalizeFactionBundle(parsed).value;
}

export function clearMemoryPersistenceForTests(): void {
  memorySaves.clear();
  memoryCustomFactions.clear();
  memoryHof = [];
}
