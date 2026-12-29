import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Globe, Link2, MessageSquare, Send, Upload, UserMinus } from 'lucide-react';
import {
  DIFFICULTY_CONFIGS,
  DIFFICULTY_ORDER,
  FACTIONS,
  getFactionMeta,
  isCustomFaction,
  MAP_ELEMENT_DENSITY_DEFAULT,
  MAP_ELEMENT_DENSITY_MAX,
  MAP_ELEMENT_DENSITY_MIN,
  MAP_ELEMENT_DENSITY_STEP,
  MAP_SIZE_CONFIGS,
  MAP_SIZE_ORDER,
  PLAYER_COLORS,
  PLAYER_COLOR_HEX,
  RESOURCE_SCARCITY_CONFIGS,
  RESOURCE_SCARCITY_ORDER,
  type ChatMessage,
  type CustomFactionBundle,
  type DifficultyId,
  type FactionId,
  type HeroTemplate,
  type MapSizeId,
  type MapTemplateId,
  type OnlineLobbySlot,
  type OnlineLobbyState,
  type OnlinePeerServerConfig,
  type PlayerColor,
  type ResourceScarcityId,
  type SaveSlotMeta,
} from '../core';
import { CREATURES, HERO_LIST, SECONDARY_SKILLS, SPELLS } from '../data';
import { importCustomFactionJson } from '../engine/storage';
import { getScenarioById, getScenariosForSize } from '../map';
import {
  DEFAULT_PEER_SERVER,
  buildInviteUrl,
  normalizeRoomCode,
  type GuestSlotPatch,
  type HostLobbySettingsPatch,
} from '../net';
import {
  IconCheck,
  IconCloseRune,
  IconDicesRune,
  IconFolderOpen,
  IconLayers,
  IconPlayCrest,
  IconSparkleStar,
  IconUsers,
} from './FantasyIcons';
import { HeroGalleryInspector } from './StartScreen';
import { FactionCrestSvg, SafePortraitImg, type UiAssetResolver } from './uiHelpers';

export interface OnlineLobbyModalProps {
  initialJoinCode?: string | null;
  lobby: OnlineLobbyState | null;
  role: 'host' | 'guest' | 'none';
  localPlayerId: string | null;
  connected: boolean;
  statusError: string | null;
  statusNotice: string | null;
  chatMessages: ChatMessage[];
  saveSlots: SaveSlotMeta[];
  assets?: UiAssetResolver;
  onCreateRoom: (options: {
    hostDisplayName: string;
    serverConfig: OnlinePeerServerConfig;
    mapTemplate: MapTemplateId;
    rehostSlotId?: string;
  }) => Promise<void>;
  onJoinRoom: (
    roomCode: string,
    displayName: string,
    serverConfig: OnlinePeerServerConfig,
  ) => Promise<void>;
  onLoadRehostSave: (slotId: string) => Promise<void>;
  onClearRehostSave: () => void;
  onUpdateHostSettings: (patch: HostLobbySettingsPatch) => void;
  onSetHostPlayerCount: (count: number) => void;
  onUpdateHostSlot: (
    slotIndex: number,
    patch: Partial<
      Pick<
        OnlineLobbySlot,
        'kind' | 'name' | 'nameCustomized' | 'color' | 'faction' | 'team' | 'startingHeroTemplateId'
      >
    >,
  ) => void;
  onFillOpenWithAi: () => void;
  onKickGuest: (slotIndex: number) => void;
  onClaimSeat: (slotIndex: number) => void;
  onUpdateMySlot: (patch: GuestSlotPatch) => void;
  onSetReady: (ready: boolean) => void;
  onSendChat: (text: string) => void;
  onRegisterCustomFaction?: (bundle: CustomFactionBundle) => void;
  onLaunchMatch: () => void;
  onClose: () => void;
}

const TIMER_OPTIONS: ReadonlyArray<{ label: string; seconds: number }> = [
  { label: 'Unlimited', seconds: 0 },
  { label: '2 min', seconds: 120 },
  { label: '5 min', seconds: 300 },
  { label: '10 min', seconds: 600 },
];

export const OnlineLobbyModal: React.FC<OnlineLobbyModalProps> = ({
  initialJoinCode,
  lobby,
  role,
  localPlayerId,
  connected,
  statusError,
  statusNotice,
  chatMessages,
  saveSlots,
  assets,
  onCreateRoom,
  onJoinRoom,
  onLoadRehostSave,
  onClearRehostSave,
  onUpdateHostSettings,
  onSetHostPlayerCount,
  onUpdateHostSlot,
  onFillOpenWithAi,
  onKickGuest,
  onClaimSeat,
  onUpdateMySlot,
  onSetReady,
  onSendChat,
  onRegisterCustomFaction,
  onLaunchMatch,
  onClose,
}) => {
  const [tab, setTab] = useState<'host' | 'join'>(initialJoinCode ? 'join' : 'host');
  const [displayName, setDisplayName] = useState('');
  const [joinCode, setJoinCode] = useState(initialJoinCode ?? '');
  const [hostMode, setHostMode] = useState<'new' | 'rehost'>('new');
  const [selectedSaveId, setSelectedSaveId] = useState<string>('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [localTestMode, setLocalTestMode] = useState(false);
  const [serverHost, setServerHost] = useState(DEFAULT_PEER_SERVER.host);
  const [serverPort, setServerPort] = useState(String(DEFAULT_PEER_SERVER.port));
  const [serverPath, setServerPath] = useState(DEFAULT_PEER_SERVER.path);
  const [serverKey, setServerKey] = useState(DEFAULT_PEER_SERVER.key);
  const [serverSecure, setServerSecure] = useState(DEFAULT_PEER_SERVER.secure);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedWhat, setCopiedWhat] = useState<'code' | 'link' | null>(null);
  const [editingHeroSlot, setEditingHeroSlot] = useState<number | null>(null);
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [focusedNamePlayerId, setFocusedNamePlayerId] = useState<string | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [factionImportMsg, setFactionImportMsg] = useState<string | null>(null);
  const lobbyFactionInputRef = useRef<HTMLInputElement | null>(null);

  const heroById = useMemo(() => {
    const map: Record<string, HeroTemplate> = {};
    for (const h of HERO_LIST) map[h.id] = h;
    return map;
  }, [lobby?.customFactions]);

  const serverConfig = useMemo<OnlinePeerServerConfig>(
    () => ({
      host: serverHost.trim() || DEFAULT_PEER_SERVER.host,
      port: Number(serverPort) || DEFAULT_PEER_SERVER.port,
      path: serverPath.trim() || '/',
      key: serverKey.trim() || 'peerjs',
      secure: serverSecure,
      localMode: localTestMode,
    }),
    [serverHost, serverPort, serverPath, serverKey, serverSecure, localTestMode],
  );

  const handleCreate = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await onCreateRoom({
        hostDisplayName: displayName.trim(),
        serverConfig,
        mapTemplate: 'starter_balanced',
        rehostSlotId: hostMode === 'rehost' && selectedSaveId ? selectedSaveId : undefined,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to create online room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    const norm = normalizeRoomCode(joinCode);
    if (norm.length < 4) {
      setLocalError('Enter a valid room code (e.g. AB12CD or LOCAL-AB12CD).');
      return;
    }
    setBusy(true);
    setLocalError(null);
    try {
      await onJoinRoom(norm, displayName.trim(), serverConfig);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setBusy(false);
    }
  };

  const copyText = (text: string, what: 'code' | 'link') => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedWhat(what);
    window.setTimeout(() => setCopiedWhat(null), 1800);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatDraft.trim();
    if (!clean) return;
    onSendChat(clean);
    setChatDraft('');
  };

  const canEditSlotObj = (slot: OnlineLobbySlot | undefined): boolean => {
    if (!lobby || !slot || lobby.mode !== 'new_game') return false;
    if (role === 'host') {
      return slot.kind === 'host' || slot.kind === 'ai' || slot.kind === 'open';
    }
    if (role === 'guest') {
      return slot.kind === 'human_joined' && slot.playerId === localPlayerId;
    }
    return false;
  };

  useEffect(() => {
    if (editingHeroSlot !== null && !canEditSlotObj(lobby?.slots[editingHeroSlot])) {
      setEditingHeroSlot(null);
    }
  }, [editingHeroSlot, lobby, role, localPlayerId]);

  const mySlot =
    lobby?.slots.find(
      (s) =>
        s.playerId === localPlayerId &&
        (role === 'host' ? s.kind === 'host' : s.kind === 'human_joined'),
    ) ?? null;
  const openSeatsCount = lobby ? lobby.slots.filter((s) => s.kind === 'open').length : 0;
  const effectiveError = localError || statusError;

  return (
    <div className="homm-modal-backdrop" style={{ zIndex: 82 }}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: lobby ? 1040 : 600, maxWidth: '96vw', maxHeight: '92vh' }}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Globe size={20} color="#38bdf8" />
            <div>
              <h2 style={{ fontSize: '1.1rem' }}>
                Online Multiplayer Lobby
              </h2>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                Serverless WebRTC P2P · Live sequential turns, PvP hex battles &amp; fog-filtered sync
              </div>
            </div>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose}>
            <IconCloseRune size={15} />
          </button>
        </div>

        <div
          className="homm-modal-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}
        >
          {effectiveError && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                background: 'rgba(185, 28, 28, 0.25)',
                border: '1px solid rgba(248, 113, 113, 0.5)',
                color: '#fecaca',
                fontSize: '0.78rem',
              }}
            >
              {effectiveError}
            </div>
          )}

          {statusNotice && !effectiveError && (
            <div
              style={{
                padding: '7px 12px',
                borderRadius: 8,
                background: 'rgba(14, 165, 233, 0.16)',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                color: '#bae6fd',
                fontSize: '0.76rem',
              }}
            >
              {statusNotice}
            </div>
          )}

          {/* Setup View (before creating/joining a room) */}
          {!lobby && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className={`hud-icon-btn ${tab === 'host' ? 'active' : ''}`}
                  style={{ height: 38, fontSize: '0.84rem' }}
                  onClick={() => {
                    setTab('host');
                    setLocalError(null);
                  }}
                >
                  Host Match
                </button>
                <button
                  type="button"
                  className={`hud-icon-btn ${tab === 'join' ? 'active' : ''}`}
                  style={{ height: 38, fontSize: '0.84rem' }}
                  onClick={() => {
                    setTab('join');
                    setLocalError(null);
                  }}
                >
                  Join Match
                </button>
              </div>

              <div>
                <div className="hud-section-header">
                  <span>Commander Name (optional)</span>
                </div>
                <input
                  type="text"
                  className="homm-input"
                  style={{ width: '100%' }}
                  placeholder="Leave blank to match your starting hero"
                  maxLength={22}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              {tab === 'host' ? (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button
                      type="button"
                      className={`hud-icon-btn ${hostMode === 'new' ? 'active' : ''}`}
                      style={{ height: 34, fontSize: '0.78rem' }}
                      onClick={() => setHostMode('new')}
                    >
                      <IconSparkleStar size={14} />
                      New Campaign
                    </button>
                    <button
                      type="button"
                      className={`hud-icon-btn ${hostMode === 'rehost' ? 'active' : ''}`}
                      style={{ height: 34, fontSize: '0.78rem' }}
                      onClick={() => setHostMode('rehost')}
                    >
                      <IconFolderOpen size={14} />
                      Re-Host Saved Match ({saveSlots.length})
                    </button>
                  </div>

                  {hostMode === 'rehost' && (
                    <div
                      style={{
                        maxHeight: 150,
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                        padding: 6,
                        borderRadius: 8,
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(212,175,55,0.2)',
                      }}
                    >
                      {saveSlots.length === 0 ? (
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', padding: 10, textAlign: 'center' }}>
                          No saved matches yet.
                        </div>
                      ) : (
                        saveSlots.map((slot) => {
                          const active = selectedSaveId === slot.id;
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              onClick={() => setSelectedSaveId(slot.id)}
                              className={`hud-icon-btn ${active ? 'active' : ''}`}
                              style={{
                                height: 'auto',
                                padding: '7px 10px',
                                justifyContent: 'space-between',
                                textAlign: 'left',
                              }}
                            >
                              <span>
                                <strong>{slot.name}</strong>
                                <span style={{ color: 'var(--text-secondary)', marginLeft: 8, fontSize: '0.72rem' }}>
                                  M{slot.date.month}W{slot.date.week}D{slot.date.day} · {slot.humanPlayerCount ?? 1}P Human
                                </span>
                              </span>
                              <span style={{ fontSize: '0.68rem', color: 'var(--gold-primary)' }}>
                                {slot.mapSize.toUpperCase()}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div>
                  <div className="hud-section-header">
                    <span>Room Code</span>
                  </div>
                  <input
                    type="text"
                    className="homm-input"
                    style={{
                      width: '100%',
                      fontSize: '1.05rem',
                      letterSpacing: '0.12em',
                      textTransform: 'uppercase',
                    }}
                    placeholder="e.g. AB12CD or LOCAL-AB12CD"
                    maxLength={16}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  />
                </div>
              )}

              {/* Collapsible Advanced Signaling Settings */}
              <div
                style={{
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'rgba(255,255,255,0.025)',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((v) => !v)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-secondary)',
                    fontSize: '0.75rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                  }}
                >
                  <span>
                    Signaling: <strong>{localTestMode ? 'Local Same-Browser (2 Tabs)' : `${serverHost}`}</strong>
                  </span>
                  <span>{advancedOpen ? 'Hide ▲' : 'Advanced ▼'}</span>
                </button>
                {advancedOpen && (
                  <div style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: '0.76rem',
                        color: '#bae6fd',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={localTestMode}
                        onChange={(e) => setLocalTestMode(e.target.checked)}
                      />
                      Local Same-Browser Test (2 Tabs via BroadcastChannel, zero internet needed)
                    </label>
                    {!localTestMode && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 78px 78px', gap: 6 }}>
                        <input
                          type="text"
                          className="homm-input"
                          value={serverHost}
                          onChange={(e) => setServerHost(e.target.value)}
                          placeholder="0.peerjs.com"
                          style={{ fontSize: '0.74rem' }}
                        />
                        <input
                          type="text"
                          className="homm-input"
                          value={serverPort}
                          onChange={(e) => setServerPort(e.target.value)}
                          placeholder="443"
                          style={{ fontSize: '0.74rem' }}
                        />
                        <input
                          type="text"
                          className="homm-input"
                          value={serverKey}
                          onChange={(e) => setServerKey(e.target.value)}
                          placeholder="peerjs"
                          style={{ fontSize: '0.74rem' }}
                        />
                        <input
                          type="text"
                          className="homm-input"
                          value={serverPath}
                          onChange={(e) => setServerPath(e.target.value)}
                          placeholder="/"
                          style={{ fontSize: '0.74rem' }}
                        />
                        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', gridColumn: 'span 2' }}>
                          <input
                            type="checkbox"
                            checked={serverSecure}
                            onChange={(e) => setServerSecure(e.target.checked)}
                          />
                          TLS / WSS
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="homm-btn homm-btn-primary"
                style={{ padding: '11px 18px' }}
                disabled={busy}
                onClick={() => void (tab === 'host' ? handleCreate() : handleJoin())}
              >
                <IconPlayCrest size={15} fill="currentColor" />
                {busy
                  ? tab === 'host'
                    ? 'Creating Room…'
                    : 'Connecting…'
                  : tab === 'host'
                    ? 'Create Online Room'
                    : 'Connect to Room'}
              </button>
            </>
          )}

          {/* Active Room Lobby View */}
          {lobby && (
            <>
              {/* Room Code & Invite Strip */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: 'rgba(14, 165, 233, 0.1)',
                  border: '1px solid rgba(56, 189, 248, 0.42)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    Room Code
                  </span>
                  <strong
                    className="font-display"
                    style={{ fontSize: '1.15rem', letterSpacing: '0.12em', color: '#f7dc84' }}
                  >
                    {lobby.roomCode}
                  </strong>
                  <button
                    type="button"
                    className="hud-icon-btn"
                    style={{ height: 28, fontSize: '0.72rem' }}
                    onClick={() => copyText(lobby.roomCode, 'code')}
                  >
                    <Copy size={12} />
                    {copiedWhat === 'code' ? 'Copied!' : 'Copy Code'}
                  </button>
                  <button
                    type="button"
                    className="hud-icon-btn"
                    style={{ height: 28, fontSize: '0.72rem' }}
                    onClick={() => copyText(buildInviteUrl(lobby.roomCode), 'link')}
                  >
                    <Link2 size={12} />
                    {copiedWhat === 'link' ? 'Copied!' : 'Copy Invite Link'}
                  </button>
                  {onRegisterCustomFaction && (
                    <>
                      <input
                        ref={lobbyFactionInputRef}
                        type="file"
                        accept=".json,.chroniclz-faction.json"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          void file
                            .text()
                            .then((txt) => {
                              const bundle = importCustomFactionJson(txt);
                              onRegisterCustomFaction(bundle);
                              setFactionImportMsg(`Loaded ${bundle.meta.name}`);
                            })
                            .catch((err) => {
                              setFactionImportMsg(
                                err instanceof Error ? err.message : 'Invalid bundle',
                              );
                            });
                        }}
                      />
                      <button
                        type="button"
                        className="hud-icon-btn"
                        style={{ height: 28, fontSize: '0.72rem' }}
                        onClick={() => lobbyFactionInputRef.current?.click()}
                      >
                        <Upload size={12} />
                        Import Faction
                      </button>
                    </>
                  )}
                  {factionImportMsg && (
                    <span style={{ fontSize: '0.7rem', color: '#f7dc84' }}>{factionImportMsg}</span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.74rem' }}>
                  <span
                    className="pill-badge"
                    style={{
                      background: connected ? 'rgba(34,197,94,0.2)' : 'rgba(245,158,11,0.2)',
                      color: connected ? '#4ade80' : '#fbbf24',
                    }}
                  >
                    {role === 'host' ? 'Host' : connected ? 'Connected' : 'Reconnecting…'}
                  </span>
                  {lobby.mode === 'rehost_save' && (
                    <span className="pill-badge" style={{ background: 'rgba(212,175,55,0.2)', color: '#f7dc84' }}>
                      Saved: {lobby.savedSlotName} ({lobby.savedDateLabel})
                    </span>
                  )}
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1.45fr) minmax(0, 0.75fr)',
                  gap: 14,
                }}
              >
                {/* Left: Settings + Player Seats */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {/* Match Settings Bar */}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 7,
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: 9,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(212,175,55,0.2)',
                      fontSize: '0.74rem',
                    }}
                  >
                    {role === 'host' && lobby.mode === 'new_game' ? (
                      <>
                        <button
                          type="button"
                          className={`hud-icon-btn ${lobby.mapTemplate === 'starter_balanced' ? 'active' : ''}`}
                          style={{ height: 26, fontSize: '0.71rem' }}
                          onClick={() =>
                            onUpdateHostSettings({
                              mapTemplate: 'starter_balanced',
                              scenarioId: undefined,
                            })
                          }
                        >
                          Shattered Crown (2P)
                        </button>
                        <button
                          type="button"
                          className={`hud-icon-btn ${lobby.mapTemplate === 'random_generated' ? 'active' : ''}`}
                          style={{ height: 26, fontSize: '0.71rem' }}
                          onClick={() =>
                            onUpdateHostSettings({
                              mapTemplate: 'random_generated',
                              scenarioId: undefined,
                            })
                          }
                        >
                          Random Map (2–8P)
                        </button>
                        <button
                          type="button"
                          className={`hud-icon-btn ${lobby.mapTemplate === 'preset_scenario' ? 'active' : ''}`}
                          style={{ height: 26, fontSize: '0.71rem' }}
                          onClick={() => {
                            const first = getScenariosForSize(lobby.mapSize)[0];
                            onUpdateHostSettings({
                              mapTemplate: 'preset_scenario',
                              scenarioId: first?.id,
                            });
                          }}
                        >
                          Curated Map
                        </button>
                        {lobby.mapTemplate !== 'starter_balanced' && (
                          <>
                            <select
                              className="homm-select"
                              style={{ padding: '3px 5px', fontSize: '0.72rem' }}
                              value={lobby.mapSize}
                              onChange={(e) => {
                                const nextSize = e.target.value as MapSizeId;
                                const nextFirst = getScenariosForSize(nextSize)[0];
                                onUpdateHostSettings({
                                  mapSize: nextSize,
                                  scenarioId:
                                    lobby.mapTemplate === 'preset_scenario'
                                      ? nextFirst?.id
                                      : undefined,
                                });
                                if (
                                  lobby.mapTemplate === 'preset_scenario' &&
                                  nextFirst &&
                                  lobby.slots.length > nextFirst.maxPlayers
                                ) {
                                  onSetHostPlayerCount(nextFirst.maxPlayers);
                                }
                              }}
                            >
                              {MAP_SIZE_ORDER.map((id) => (
                                <option key={id} value={id}>
                                  {MAP_SIZE_CONFIGS[id].shortLabel}
                                </option>
                              ))}
                            </select>
                            {lobby.mapTemplate === 'preset_scenario' && (
                              <select
                                className="homm-select"
                                style={{ padding: '3px 5px', fontSize: '0.72rem' }}
                                value={lobby.scenarioId ?? getScenariosForSize(lobby.mapSize)[0]?.id ?? ''}
                                onChange={(e) => {
                                  const nextSc = getScenarioById(e.target.value);
                                  onUpdateHostSettings({
                                    mapTemplate: 'preset_scenario',
                                    scenarioId: e.target.value,
                                  });
                                  if (nextSc) {
                                    if (lobby.slots.length > nextSc.maxPlayers) {
                                      onSetHostPlayerCount(nextSc.maxPlayers);
                                    } else if (lobby.slots.length < nextSc.minPlayers) {
                                      onSetHostPlayerCount(nextSc.minPlayers);
                                    }
                                  }
                                }}
                              >
                                {getScenariosForSize(lobby.mapSize).map((sc) => (
                                  <option key={sc.id} value={sc.id}>
                                    {sc.name} ({sc.minPlayers}–{sc.maxPlayers}P)
                                  </option>
                                ))}
                              </select>
                            )}
                            <select
                              className="homm-select"
                              style={{ padding: '3px 5px', fontSize: '0.72rem' }}
                              value={lobby.slots.length}
                              onChange={(e) => onSetHostPlayerCount(Number(e.target.value))}
                            >
                              {[2, 3, 4, 5, 6, 7, 8]
                                .filter((n) => {
                                  if (lobby.mapTemplate !== 'preset_scenario') return true;
                                  const sc =
                                    getScenarioById(lobby.scenarioId) ??
                                    getScenariosForSize(lobby.mapSize)[0];
                                  return sc ? n >= sc.minPlayers && n <= sc.maxPlayers : true;
                                })
                                .map((n) => (
                                  <option key={n} value={n}>
                                    {n} Players
                                  </option>
                                ))}
                            </select>
                          </>
                        )}
                        <select
                          className="homm-select"
                          style={{ padding: '3px 5px', fontSize: '0.72rem' }}
                          value={lobby.difficulty}
                          onChange={(e) =>
                            onUpdateHostSettings({ difficulty: e.target.value as DifficultyId })
                          }
                        >
                          {DIFFICULTY_ORDER.map((d) => (
                            <option key={d} value={d}>
                              AI: {DIFFICULTY_CONFIGS[d].label}
                            </option>
                          ))}
                        </select>
                        <select
                          className="homm-select"
                          style={{ padding: '3px 5px', fontSize: '0.72rem' }}
                          value={lobby.resourceScarcity}
                          onChange={(e) =>
                            onUpdateHostSettings({
                              resourceScarcity: e.target.value as ResourceScarcityId,
                            })
                          }
                        >
                          {RESOURCE_SCARCITY_ORDER.map((s) => (
                            <option key={s} value={s}>
                              {RESOURCE_SCARCITY_CONFIGS[s].label}
                            </option>
                          ))}
                        </select>
                        <select
                          className="homm-select"
                          style={{ padding: '3px 5px', fontSize: '0.72rem' }}
                          value={lobby.turnTimerSeconds}
                          onChange={(e) =>
                            onUpdateHostSettings({ turnTimerSeconds: Number(e.target.value) })
                          }
                        >
                          {TIMER_OPTIONS.map((o) => (
                            <option key={o.seconds} value={o.seconds}>
                              Timer: {o.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className={`hud-icon-btn ${lobby.hasUnderground ? 'active' : ''}`}
                          style={{ height: 26, fontSize: '0.71rem' }}
                          onClick={() =>
                            onUpdateHostSettings({ hasUnderground: !lobby.hasUnderground })
                          }
                        >
                          <IconLayers size={12} />
                          Underground
                        </button>
                        {lobby.mapTemplate !== 'starter_balanced' && (
                          <label
                            title="Scale scenic landmarks, groves, flora, and bonus wilderness points of interest"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '2px 7px',
                              borderRadius: 6,
                              background: 'rgba(212,175,55,0.08)',
                              border: '1px solid rgba(212,175,55,0.22)',
                              fontSize: '0.69rem',
                              color: 'var(--text-parchment)',
                            }}
                          >
                            <span>Elements</span>
                            <input
                              type="range"
                              min={MAP_ELEMENT_DENSITY_MIN}
                              max={MAP_ELEMENT_DENSITY_MAX}
                              step={MAP_ELEMENT_DENSITY_STEP}
                              value={lobby.mapElementDensity ?? MAP_ELEMENT_DENSITY_DEFAULT}
                              onChange={(e) =>
                                onUpdateHostSettings({ mapElementDensity: Number(e.target.value) })
                              }
                              style={{ width: 62, accentColor: '#d4af37', cursor: 'pointer' }}
                            />
                            <strong style={{ color: 'var(--gold-bright)', minWidth: 30, textAlign: 'right' }}>
                              {Math.round((lobby.mapElementDensity ?? MAP_ELEMENT_DENSITY_DEFAULT) * 100)}%
                            </strong>
                          </label>
                        )}
                        {saveSlots.length > 0 && (
                          <select
                            className="homm-select"
                            style={{ padding: '3px 5px', fontSize: '0.71rem' }}
                            value=""
                            onChange={(e) => {
                              if (e.target.value) void onLoadRehostSave(e.target.value);
                            }}
                          >
                            <option value="">Re-host save…</option>
                            {saveSlots.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} (M{s.date.month}W{s.date.week}D{s.date.day})
                              </option>
                            ))}
                          </select>
                        )}
                      </>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, color: 'var(--text-secondary)' }}>
                        <span>
                          Map: <strong style={{ color: 'var(--text-parchment)' }}>
                            {lobby.mapTemplate === 'starter_balanced'
                              ? 'Shattered Crown'
                              : lobby.mapTemplate === 'preset_scenario'
                                ? (getScenarioById(lobby.scenarioId)?.name ?? `Scenario ${MAP_SIZE_CONFIGS[lobby.mapSize].shortLabel}`)
                                : `RMG ${MAP_SIZE_CONFIGS[lobby.mapSize].shortLabel}`}
                          </strong>
                        </span>
                        <span>AI: <strong>{DIFFICULTY_CONFIGS[lobby.difficulty].label}</strong></span>
                        <span>Resources: <strong>{RESOURCE_SCARCITY_CONFIGS[lobby.resourceScarcity].label}</strong></span>
                        {lobby.mapTemplate !== 'starter_balanced' && (
                          <span>
                            Elements: <strong>{Math.round((lobby.mapElementDensity ?? MAP_ELEMENT_DENSITY_DEFAULT) * 100)}%</strong>
                          </span>
                        )}
                        <span>Timer: <strong>{lobby.turnTimerSeconds ? `${lobby.turnTimerSeconds / 60}m` : 'Unlimited'}</strong></span>
                        {role === 'host' && lobby.mode === 'rehost_save' && (
                          <button
                            type="button"
                            className="hud-icon-btn"
                            style={{ height: 22, fontSize: '0.68rem' }}
                            onClick={onClearRehostSave}
                          >
                            Switch to New Game
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Seats List */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflowY: 'auto' }}>
                    {lobby.slots.map((slot, idx) => {
                      const colorHex = PLAYER_COLOR_HEX[slot.color];
                      const isMine = slot.playerId === localPlayerId;
                      const canEditSlot = canEditSlotObj(slot);
                      const chosenHero = slot.startingHeroTemplateId
                        ? heroById[slot.startingHeroTemplateId]
                        : null;

                      return (
                        <div
                          key={slot.playerId}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '24px 96px minmax(0, 1fr) 82px 62px 72px 96px auto',
                            gap: 5,
                            alignItems: 'center',
                            padding: '6px 8px',
                            borderRadius: 8,
                            background: isMine
                              ? 'rgba(56, 189, 248, 0.08)'
                              : 'rgba(255,255,255,0.03)',
                            border: `1px solid ${isMine ? '#38bdf8' : `${colorHex.primary}55`}`,
                          }}
                        >
                          <FactionCrestSvg faction={slot.faction} size={20} />

                          {/* Role */}
                          {role === 'host' && slot.kind !== 'host' ? (
                            <select
                              className="homm-select"
                              style={{ padding: '3px 4px', fontSize: '0.69rem' }}
                              value={slot.kind === 'human_joined' ? 'human_joined' : slot.kind}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (v === 'ai' || v === 'open') {
                                  onUpdateHostSlot(idx, { kind: v });
                                }
                              }}
                            >
                              {slot.kind === 'human_joined' && (
                                <option value="human_joined">Joined ✓</option>
                              )}
                              <option value="open">Open Seat</option>
                              <option value="ai">AI</option>
                            </select>
                          ) : (
                            <span style={{ fontSize: '0.69rem', fontWeight: 700, color: slot.kind === 'host' ? '#f7dc84' : slot.kind === 'human_joined' ? (isMine ? '#38bdf8' : '#4ade80') : slot.kind === 'open' ? '#38bdf8' : 'var(--text-secondary)' }}>
                              {slot.kind === 'host'
                                ? 'Host'
                                : slot.kind === 'human_joined'
                                  ? isMine
                                    ? 'You'
                                    : slot.connected
                                      ? 'Online'
                                      : 'Offline'
                                  : slot.kind === 'open'
                                    ? 'Open'
                                    : 'AI'}
                            </span>
                          )}

                          {/* Name */}
                          <input
                            type="text"
                            className="homm-input"
                            style={{ padding: '4px 6px', fontSize: '0.74rem' }}
                            value={
                              focusedNamePlayerId === slot.playerId && canEditSlot
                                ? (nameDrafts[slot.playerId] ?? slot.name)
                                : slot.name
                            }
                            placeholder={chosenHero?.name ?? getFactionMeta(slot.faction).subtitle}
                            maxLength={22}
                            disabled={!canEditSlot}
                            onFocus={() => {
                              setFocusedNamePlayerId(slot.playerId);
                              setNameDrafts((prev) => ({ ...prev, [slot.playerId]: slot.name }));
                            }}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setNameDrafts((prev) => ({ ...prev, [slot.playerId]: nextVal }));
                              if (role === 'host') {
                                onUpdateHostSlot(idx, {
                                  name: nextVal,
                                  nameCustomized: Boolean(nextVal.trim()),
                                });
                              } else {
                                onUpdateMySlot({
                                  name: nextVal,
                                  nameCustomized: Boolean(nextVal.trim()),
                                });
                              }
                            }}
                            onBlur={() => {
                              setFocusedNamePlayerId((cur) => (cur === slot.playerId ? null : cur));
                            }}
                          />

                          {/* Faction */}
                          <select
                            className="homm-select"
                            style={{ padding: '3px 4px', fontSize: '0.71rem' }}
                            value={slot.faction}
                            disabled={!canEditSlot}
                            onChange={(e) => {
                              const faction = e.target.value as FactionId;
                              if (role === 'host') onUpdateHostSlot(idx, { faction });
                              else onUpdateMySlot({ faction });
                            }}
                          >
                            {FACTIONS.map((f) => (
                              <option key={f} value={f}>
                                {getFactionMeta(f).name}{isCustomFaction(f) ? ' ★' : ''}
                              </option>
                            ))}
                          </select>

                          {/* Color */}
                          <select
                            className="homm-select"
                            style={{ padding: '3px 4px', fontSize: '0.7rem', borderColor: colorHex.primary }}
                            value={slot.color}
                            disabled={!canEditSlot}
                            onChange={(e) => {
                              const color = e.target.value as PlayerColor;
                              if (role === 'host') onUpdateHostSlot(idx, { color });
                              else onUpdateMySlot({ color });
                            }}
                          >
                            {PLAYER_COLORS.map((c) => (
                              <option key={c} value={c}>
                                {PLAYER_COLOR_HEX[c].label}
                              </option>
                            ))}
                          </select>

                          {/* Team */}
                          <select
                            className="homm-select"
                            style={{ padding: '3px 4px', fontSize: '0.7rem' }}
                            value={slot.team}
                            disabled={!canEditSlot}
                            onChange={(e) => {
                              const team = Number(e.target.value);
                              if (role === 'host') onUpdateHostSlot(idx, { team });
                              else onUpdateMySlot({ team });
                            }}
                          >
                            {Array.from({ length: Math.max(4, lobby.slots.length) }).map((_, tIdx) => (
                              <option key={tIdx} value={tIdx}>
                                Team {tIdx + 1}
                              </option>
                            ))}
                          </select>

                          {/* Hero */}
                          <button
                            type="button"
                            className={`hud-icon-btn ${editingHeroSlot === idx ? 'active' : ''}`}
                            style={{ height: 26, padding: '0 5px', gap: 4, justifyContent: 'flex-start' }}
                            disabled={!canEditSlot}
                            onClick={() => setEditingHeroSlot(editingHeroSlot === idx ? null : idx)}
                          >
                            {chosenHero ? (
                              <SafePortraitImg
                                src={assets?.getHeroPortraitUrl?.(chosenHero.id, chosenHero.faction)}
                                fallbackSrc={assets?.getHeroFallbackUrl?.(chosenHero.id, chosenHero.faction)}
                                alt={chosenHero.name}
                                size={18}
                                rounded={3}
                              />
                            ) : (
                              <IconDicesRune size={12} />
                            )}
                            <span style={{ fontSize: '0.67rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {chosenHero?.name ?? 'Random'}
                            </span>
                          </button>

                          {/* Right action: Ready / Claim / Kick */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            {role === 'guest' && slot.kind === 'open' && !isMine && (
                              <button
                                type="button"
                                className="hud-icon-btn active"
                                style={{ height: 24, padding: '0 7px', fontSize: '0.68rem' }}
                                onClick={() => onClaimSeat(idx)}
                              >
                                Claim
                              </button>
                            )}
                            {slot.ready && slot.kind !== 'open' && (
                              <span title="Ready" style={{ color: '#4ade80', display: 'inline-flex' }}>
                                <IconCheck size={14} />
                              </span>
                            )}
                            {role === 'host' && slot.kind === 'human_joined' && (
                              <button
                                type="button"
                                className="hud-icon-btn"
                                title="Kick player from seat"
                                style={{ width: 24, height: 24, padding: 0 }}
                                onClick={() => onKickGuest(idx)}
                              >
                                <UserMinus size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {editingHeroSlot !== null && canEditSlotObj(lobby.slots[editingHeroSlot]) && (
                    <HeroGalleryInspector
                      faction={lobby.slots[editingHeroSlot].faction}
                      selectedHeroId={lobby.slots[editingHeroSlot].startingHeroTemplateId}
                      takenHeroIds={
                        new Set(
                          lobby.slots
                            .filter((_, i) => i !== editingHeroSlot)
                            .map((s) => s.startingHeroTemplateId)
                            .filter((x): x is string => Boolean(x)),
                        )
                      }
                      assets={assets}
                      creaturesById={CREATURES}
                      skillsById={SECONDARY_SKILLS}
                      spellsById={SPELLS}
                      onSelectHero={(hid) => {
                        if (role === 'host') {
                          onUpdateHostSlot(editingHeroSlot, { startingHeroTemplateId: hid });
                        } else {
                          onUpdateMySlot({ startingHeroTemplateId: hid ?? null });
                        }
                      }}
                    />
                  )}
                </div>

                {/* Right: Lobby Chat */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    borderRadius: 9,
                    background: 'rgba(8, 10, 18, 0.78)',
                    border: '1px solid rgba(212,175,55,0.22)',
                    minHeight: 240,
                    maxHeight: 360,
                  }}
                >
                  <div
                    style={{
                      padding: '7px 10px',
                      borderBottom: '1px solid rgba(212,175,55,0.2)',
                      fontSize: '0.76rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      color: 'var(--gold-bright)',
                    }}
                  >
                    <MessageSquare size={13} />
                    <strong>Lobby Chat</strong>
                  </div>
                  <div style={{ flex: 1, overflowY: 'auto', padding: 9, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {chatMessages.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          fontSize: '0.73rem',
                          lineHeight: 1.35,
                          color: m.system ? '#fde68a' : 'var(--text-parchment)',
                          fontStyle: m.system ? 'italic' : 'normal',
                        }}
                      >
                        {!m.system && (
                          <strong
                            style={{
                              color: m.senderColor
                                ? PLAYER_COLOR_HEX[m.senderColor].light
                                : 'var(--gold-bright)',
                              marginRight: 4,
                            }}
                          >
                            {m.senderName}:
                          </strong>
                        )}
                        {m.text}
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={handleChatSubmit}
                    style={{
                      display: 'flex',
                      gap: 5,
                      padding: 7,
                      borderTop: '1px solid rgba(212,175,55,0.16)',
                    }}
                  >
                    <input
                      type="text"
                      className="homm-input"
                      style={{ flex: 1, padding: '4px 7px', fontSize: '0.73rem' }}
                      placeholder="Chat…"
                      maxLength={280}
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                    />
                    <button type="submit" className="hud-icon-btn active" style={{ height: 28, padding: '0 8px' }}>
                      <Send size={12} />
                    </button>
                  </form>
                </div>
              </div>
            </>
          )}
        </div>

        {lobby && (
          <div className="homm-modal-footer" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="homm-btn" onClick={onClose}>
              Leave Lobby
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {role === 'host' ? (
                <>
                  {openSeatsCount > 0 && (
                    <button type="button" className="homm-btn" onClick={onFillOpenWithAi}>
                      <IconUsers size={14} />
                      Fill {openSeatsCount} Open with AI
                    </button>
                  )}
                  <button
                    type="button"
                    className="homm-btn homm-btn-primary"
                    onClick={onLaunchMatch}
                  >
                    <IconPlayCrest size={14} fill="currentColor" />
                    {lobby.mode === 'rehost_save' ? 'Resume Online Match' : 'Launch Match'}
                  </button>
                </>
              ) : (
                <>
                  {mySlot ? (
                    <>
                      <button
                        type="button"
                        className={`homm-btn ${mySlot.ready ? 'homm-btn-primary' : ''}`}
                        onClick={() => onSetReady(!mySlot.ready)}
                      >
                        <IconCheck size={14} />
                        {mySlot.ready ? 'Ready!' : 'Mark Ready'}
                      </button>
                      <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                        Waiting for Host to launch…
                      </span>
                    </>
                  ) : (
                    <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      Claim an open seat or wait for Host to open a slot…
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
