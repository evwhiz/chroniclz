import React, { useEffect, useMemo, useState } from 'react';
import {
  IconCalendarSun,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconChronicleBook,
  IconCloseRune,
  IconCloverLuck,
  IconCompassRose,
  IconCrown,
  IconExchangeArrows,
  IconFastForward,
  IconGrid,
  IconHammer,
  IconHorseshoe,
  IconHourglass,
  IconLayers,
  IconMapScroll,
  IconPauseMenu,
  IconScrollText,
  IconShovel,
  IconSoundOff,
  IconSoundOn,
  IconSparkleStar,
  IconStar,
} from './FantasyIcons';
import {
  getFactionMeta,
  isCoreFaction,
  MAX_ARMY_SLOTS,
  PLAYER_COLOR_HEX,
  RESOURCE_META,
  RESOURCE_TYPES,
  type ArtifactDefinition,
  type AudioSettings,
  type CreatureDefinition,
  type CreatureId,
  type FactionId,
  type GameState,
  type HeroState,
  type MapLayer,
  type PlayerColor,
  type TownState,
} from '../core';
import {
  FactionCrestSvg,
  ResourceSvgIcon,
  SafePortraitImg,
  computePlayerDailyIncome,
  formatNumber,
  getCreatureAccentHex,
  getHeroEffectiveStats,
  getTownTierSummary,
  humanizeId,
  type UiAssetResolver,
} from './uiHelpers';
import {
  AbilityBadgesRow,
  CreatureTooltipBody,
  HeroTooltipBody,
  RichTooltip,
  StatBaseModValue,
} from './RichTooltip';
import {
  buildTurnChecklist,
  computeUnitEffectiveStats,
  type TurnChecklistItem,
} from './hudLogic';
import { TurnTimerPill } from './MultiplayerHud';
import { useTouchInspect } from './TouchInspectContext';

export interface AiTurnBannerStatus {
  playerName: string;
  playerColor: PlayerColor;
  faction: FactionId;
  actionText: string;
  isSkipping: boolean;
}

export interface OvernightReportItem {
  kind: 'move' | 'capture_mine' | 'capture_town' | 'combat_human' | 'day' | 'warning';
  text: string;
  colorHex?: string;
}

export interface OvernightReportData {
  dayLabel: string;
  weekEventTitle?: string;
  weekEventDesc?: string;
  items: OvernightReportItem[];
}

export interface AdventureHudProps {
  state: GameState;
  currentLayer: MapLayer;
  audioSettings: AudioSettings;
  creaturesById: Record<CreatureId, CreatureDefinition>;
  assets?: UiAssetResolver;
  minimapCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onMinimapInteract?: (clientX: number, clientY: number, rect: DOMRect) => void;
  onSelectHero: (heroId: string) => void;
  onOpenHeroModal: (heroId: string) => void;
  onSelectTown: (townId: string) => void;
  onOpenTownModal: (townId: string) => void;
  onEndTurn: () => void;
  onNextHero: () => void;
  onMoveActiveHero: () => void;
  onOpenSpellbook: () => void;
  onOpenKingdomOverview: () => void;
  onOpenPuzzleMap: () => void;
  onDigGrail: () => void;
  onToggleLayer: () => void;
  showGrid?: boolean;
  onToggleGrid?: () => void;
  onOpenPause: () => void;
  onUpdateAudio: (partial: Partial<AudioSettings>) => void;
  onHudPointerEnter?: () => void;
  onRailOpenChange?: (open: boolean) => void;
  adjacentTradeHero?: HeroState | null;
  onOpenHeroTrade?: (otherHeroId: string) => void;
  artifactsById?: Record<string, ArtifactDefinition>;
  aiTurnStatus?: AiTurnBannerStatus | null;
  onSkipAiTurn?: () => void;
  overnightReport?: OvernightReportData | null;
  onDismissOvernightReport?: () => void;
  viewerPlayerId?: string;
  isLocalTurn?: boolean;
  turnTimerSeconds?: number | null;
  onlineTopSlot?: React.ReactNode;
  seatFaction?: FactionId;
  turnChecklist?: TurnChecklistItem[];
  nextActionItem?: TurnChecklistItem | null;
  onNextAction?: () => void;
  onSelectChecklistItem?: (item: TurnChecklistItem) => void;
}

function getEventAccentColor(kind: GameState['eventLog'][number]['kind']): string {
  if (kind === 'combat') return '#ef4444';
  if (kind === 'resource') return '#f5c542';
  if (kind === 'quest') return '#a855f7';
  if (kind === 'warning') return '#f97316';
  if (kind === 'town') return '#38bdf8';
  return '#d4af37';
}

export const AdventureHud: React.FC<AdventureHudProps> = ({
  state,
  currentLayer,
  audioSettings,
  creaturesById,
  assets,
  minimapCanvasRef,
  onMinimapInteract,
  onSelectHero,
  onOpenHeroModal,
  onSelectTown,
  onOpenTownModal,
  onEndTurn,
  onNextHero,
  onMoveActiveHero,
  onOpenSpellbook,
  onOpenKingdomOverview,
  onOpenPuzzleMap,
  onDigGrail,
  onToggleLayer,
  showGrid = false,
  onToggleGrid,
  onOpenPause,
  onUpdateAudio,
  onHudPointerEnter,
  onRailOpenChange,
  adjacentTradeHero,
  onOpenHeroTrade,
  artifactsById,
  aiTurnStatus,
  onSkipAiTurn,
  overnightReport,
  onDismissOvernightReport,
  viewerPlayerId,
  isLocalTurn = true,
  turnTimerSeconds = null,
  onlineTopSlot,
  seatFaction,
  turnChecklist,
  nextActionItem,
  onNextAction,
  onSelectChecklistItem,
}) => {
  const { inspectMode, toggleInspectMode, setInspectMode } = useTouchInspect();
  const [railOpen, setRailOpen] = useState(true);
  const [audioPopoverOpen, setAudioPopoverOpen] = useState(false);
  const [minimapDragging, setMinimapDragging] = useState(false);
  const [middleTab, setMiddleTab] = useState<'command' | 'chronicle'>('command');
  const [selectedUnitSlot, setSelectedUnitSlot] = useState<number | null>(null);

  const activeTurnPlayer = state.players[state.currentPlayerIndex] ?? state.players[0];
  const currentPlayer =
    (viewerPlayerId ? state.players.find((p) => p.id === viewerPlayerId) : null) ??
    activeTurnPlayer;
  const isAiTurn =
    state.turnPhase === 'ai_turn' || activeTurnPlayer?.type === 'ai' || !isLocalTurn;

  const dailyIncome = currentPlayer
    ? computePlayerDailyIncome(state, currentPlayer.id, artifactsById)
    : null;

  const playerHeroes: HeroState[] = currentPlayer
    ? currentPlayer.heroIds
        .map((id) => state.heroes[id])
        .filter((h): h is HeroState => Boolean(h && h.alive))
    : [];

  const playerTowns: TownState[] = currentPlayer
    ? currentPlayer.townIds
        .map((id) => state.towns[id])
        .filter((t): t is TownState => Boolean(t))
    : [];

  const activeHeroRaw = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
  const activeHero =
    activeHeroRaw && currentPlayer && activeHeroRaw.ownerId === currentPlayer.id
      ? activeHeroRaw
      : playerHeroes[0] ?? null;

  useEffect(() => {
    setSelectedUnitSlot(null);
  }, [activeHero?.id]);

  const checklist = useMemo(() => {
    if (turnChecklist) return turnChecklist;
    if (!currentPlayer) return [];
    return buildTurnChecklist(state, currentPlayer.id);
  }, [turnChecklist, state, currentPlayer]);

  const resolvedNextAction = nextActionItem ?? checklist[0] ?? null;

  const hasPlannedPath = Boolean(
    activeHero && activeHero.plannedPath && activeHero.plannedPath.length > 0,
  );
  const activeHeroEffective = activeHero
    ? getHeroEffectiveStats(activeHero, artifactsById)
    : null;

  const chronicleEvents = state.eventLog.slice(-20).reverse();
  const latestEvent = state.eventLog.length > 0 ? state.eventLog[state.eventLog.length - 1] : null;
  const firstTown = playerTowns[0] ?? null;
  const firstTownName = firstTown?.name ?? 'your Town';

  const peekSlot =
    selectedUnitSlot !== null && activeHero ? activeHero.army[selectedUnitSlot] ?? null : null;
  const peekCreature = peekSlot ? creaturesById[peekSlot.creatureId] ?? null : null;

  const handleMinimapPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onMinimapInteract) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onMinimapInteract(e.clientX, e.clientY, rect);
  };

  const handleChecklistClick = (item: TurnChecklistItem) => {
    if (onSelectChecklistItem) {
      onSelectChecklistItem(item);
      return;
    }
    if (item.kind === 'hero') {
      onSelectHero(item.targetId);
    } else {
      onSelectTown(item.targetId);
      onOpenTownModal(item.targetId);
    }
  };

  if (!currentPlayer) return null;

  const effectiveSeatFaction: FactionId = seatFaction ?? currentPlayer.faction;
  const colorInfo = PLAYER_COLOR_HEX[currentPlayer.color];
  const mapCenterLeft = railOpen ? 'calc((100vw - var(--hud-rail-width, 292px)) / 2)' : '50%';
  const allTasksComplete = checklist.length === 0;
  const seatMeta = getFactionMeta(effectiveSeatFaction);

  return (
    <div
      className="hud-adventure-root"
      data-faction={isCoreFaction(effectiveSeatFaction) ? effectiveSeatFaction : (seatMeta.visualTemplate ?? 'castle')}
      style={!isCoreFaction(effectiveSeatFaction) ? ({ '--faction-accent': seatMeta.accentHex, '--faction-accent-bright': seatMeta.secondaryHex } as React.CSSProperties) : undefined}
    >
      {/* Flush Top Resource & Calendar Bar */}
      <header className="hud-top-bar" onPointerEnter={onHudPointerEnter}>
        <div className="hud-resource-strip">
          {RESOURCE_TYPES.map((res) => {
            const amount = currentPlayer.resources[res] ?? 0;
            const inc = dailyIncome?.[res] ?? 0;
            return (
              <RichTooltip
                key={res}
                content={
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ResourceSvgIcon type={res} size={15} />
                      <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                        {RESOURCE_META[res].label}
                      </strong>
                    </div>
                    <div>
                      Treasury: <strong>{formatNumber(amount)}</strong>
                    </div>
                    <div style={{ color: inc > 0 ? '#4ade80' : 'var(--text-secondary)' }}>
                      Daily Income: +{formatNumber(inc)}/day
                    </div>
                  </div>
                }
              >
                <div className="hud-resource-pill">
                  <ResourceSvgIcon type={res} size={15} />
                  <span className="hud-resource-val">{formatNumber(amount)}</span>
                  {inc > 0 && (
                    <span className="hud-resource-inc">+{formatNumber(inc)}</span>
                  )}
                </div>
              </RichTooltip>
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
          }}
        >
          <RichTooltip
            content={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 240 }}>
                <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                  Month {state.date.month}, Week {state.date.week}, Day {state.date.day}
                </strong>
                <div style={{ color: '#fde68a', fontWeight: 600 }}>
                  {state.currentWeekEvent.name}
                </div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.73rem' }}>
                  {state.currentWeekEvent.description}
                </div>
              </div>
            }
          >
            <div className="hud-calendar-pill">
              <IconCalendarSun size={13} />
              <span>
                M{state.date.month} · W{state.date.week} · D{state.date.day}
              </span>
            </div>
          </RichTooltip>

          {turnTimerSeconds !== null && (
            <TurnTimerPill secondsRemaining={turnTimerSeconds} />
          )}

          {onlineTopSlot}

          <RichTooltip
            content={
              <div>
                <strong style={{ color: colorInfo.light }}>{currentPlayer.name}</strong>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>
                  {getFactionMeta(currentPlayer.faction).name} ({getFactionMeta(currentPlayer.faction).subtitle}) ·{' '}
                  {playerTowns.length} Towns · {playerHeroes.length} Heroes
                </div>
              </div>
            }
          >
            <div
              className="hud-player-badge"
              style={{ borderColor: `${colorInfo.primary}88` }}
            >
              <FactionCrestSvg faction={currentPlayer.faction} size={15} />
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: colorInfo.primary,
                  boxShadow: `0 0 7px ${colorInfo.primary}`,
                  flexShrink: 0,
                }}
              />
              <span style={{ maxWidth: 108, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {currentPlayer.name}
              </span>
            </div>
          </RichTooltip>

          {state.map.hasUnderground && (
            <RichTooltip content="Toggle Surface / Subterranean Cavern Layer (Hotkey: U)">
              <button
                type="button"
                className={`hud-icon-btn ${currentLayer === 1 ? 'active' : ''}`}
                onClick={onToggleLayer}
              >
                <IconLayers size={14} />
                <span>{currentLayer === 0 ? 'Surface' : 'Under'}</span>
              </button>
            </RichTooltip>
          )}

          {onToggleGrid && (
            <RichTooltip content="Toggle Adventure Map Grid / Smooth Surface (Hotkey: G)">
              <button
                type="button"
                className={`hud-icon-btn ${showGrid ? 'active' : ''}`}
                onClick={onToggleGrid}
                aria-label="Toggle Map Grid"
              >
                <IconGrid size={14} />
                <span>{showGrid ? 'Grid' : 'Smooth'}</span>
              </button>
            </RichTooltip>
          )}

          <div style={{ position: 'relative' }}>
            <RichTooltip content="Open Audio Mixer & Mute Controls">
              <button
                type="button"
                className={`hud-icon-btn ${audioSettings.muted ? '' : 'active'}`}
                onClick={() => setAudioPopoverOpen((v) => !v)}
              >
                {audioSettings.muted ? <IconSoundOff size={14} /> : <IconSoundOn size={14} />}
              </button>
            </RichTooltip>
            {audioPopoverOpen && (
              <div
                className="hud-glass-strong hud-bevel-frame"
                style={{
                  position: 'absolute',
                  top: 36,
                  right: 0,
                  width: 224,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  zIndex: 45,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span
                    className="font-display"
                    style={{ fontSize: '0.78rem', color: 'var(--gold-bright)' }}
                  >
                    Audio Mixer
                  </span>
                  <button
                    type="button"
                    className="hud-icon-btn"
                    style={{ height: 24, padding: '0 8px', fontSize: '0.7rem' }}
                    onClick={() => onUpdateAudio({ muted: !audioSettings.muted })}
                  >
                    {audioSettings.muted ? 'Unmute' : 'Mute'}
                  </button>
                </div>
                {(
                  [
                    ['Master', 'masterVolume'],
                    ['Music', 'musicVolume'],
                    ['Effects', 'sfxVolume'],
                  ] as const
                ).map(([label, key]) => (
                  <label
                    key={key}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      fontSize: '0.73rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{label}</span>
                      <span>{Math.round(audioSettings[key] * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      className="homm-slider"
                      min={0}
                      max={1}
                      step={0.05}
                      value={audioSettings[key]}
                      onChange={(e) =>
                        onUpdateAudio({ [key]: Number(e.target.value), muted: false })
                      }
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className={`hud-icon-btn hud-inspect-btn ${inspectMode ? 'active' : ''}`}
            aria-pressed={inspectMode}
            aria-label="Toggle Inspect Mode"
            title="Toggle Inspect Mode — tap any tile, unit, or button to inspect"
            onClick={toggleInspectMode}
            style={{ minWidth: 30, fontWeight: 800 }}
          >
            ?
          </button>

          <button
            type="button"
            className="hud-icon-btn"
            aria-label="Open Pause Menu & Settings"
            title="Pause Menu, Save/Load, Audio, Graphics & Hotkeys (Hotkey: P / Esc)"
            onClick={onOpenPause}
          >
            <IconPauseMenu size={14} />
          </button>
        </div>
      </header>

      {/* Dismissible Inspect Mode Banner */}
      {inspectMode && (
        <div
          className="inspect-mode-banner hud-glass-strong"
          role="status"
          style={{ top: 52, left: mapCenterLeft }}
        >
          <span>Inspect Mode — tap any tile, unit, or button to inspect</span>
          <button
            type="button"
            className="hud-icon-btn"
            style={{ height: 24, padding: '0 8px', fontSize: '0.7rem' }}
            onClick={() => setInspectMode(false)}
          >
            Done
          </button>
        </div>
      )}

      {/* AI Turn Playback Banner */}
      {(isAiTurn || aiTurnStatus) &&
        (() => {
          const bannerColor = aiTurnStatus
            ? PLAYER_COLOR_HEX[aiTurnStatus.playerColor]
            : colorInfo;
          const bannerName = aiTurnStatus?.playerName ?? currentPlayer.name;
          const bannerFaction = aiTurnStatus?.faction ?? currentPlayer.faction;
          const bannerAction = aiTurnStatus?.actionText ?? 'Plotting strategy…';
          return (
            <div
              className="hud-glass-strong hud-bevel-frame"
              onPointerEnter={onHudPointerEnter}
              style={{
                position: 'absolute',
                top: 52,
                left: mapCenterLeft,
                transform: 'translateX(-50%)',
                pointerEvents: 'auto',
                padding: '7px 14px',
                borderColor: bannerColor.primary,
                boxShadow: `0 8px 26px rgba(0,0,0,0.68), 0 0 18px ${bannerColor.primary}44`,
                display: 'flex',
                alignItems: 'center',
                gap: 11,
                maxWidth: railOpen
                  ? 'min(500px, calc(100vw - var(--hud-rail-width, 292px) - 28px))'
                  : 'min(540px, 90vw)',
                zIndex: 35,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: bannerColor.primary,
                    boxShadow: `0 0 10px ${bannerColor.primary}`,
                  }}
                />
                <FactionCrestSvg faction={bannerFaction} size={22} />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  className="font-display"
                  style={{
                    fontSize: '0.8rem',
                    color: bannerColor.light,
                    letterSpacing: '0.03em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  Enemy Turn · {bannerName}
                </div>
                <div
                  style={{
                    fontSize: '0.7rem',
                    color: 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {bannerAction}
                </div>
              </div>
              {onSkipAiTurn && (
                <button
                  type="button"
                  className="hud-icon-btn"
                  style={{
                    height: 28,
                    padding: '0 10px',
                    fontSize: '0.7rem',
                    borderColor: `${bannerColor.primary}88`,
                    color: 'var(--gold-bright)',
                    flexShrink: 0,
                  }}
                  disabled={aiTurnStatus?.isSkipping}
                  onClick={onSkipAiTurn}
                >
                  <IconFastForward size={13} />
                  <span>{aiTurnStatus?.isSkipping ? 'Skipping…' : 'Fast-Forward'}</span>
                </button>
              )}
            </div>
          );
        })()}

      {/* Overnight Report Toast Card */}
      {!isAiTurn && !aiTurnStatus && overnightReport && (
        <div
          className="hud-glass-strong hud-bevel-frame"
          onPointerEnter={onHudPointerEnter}
          style={{
            position: 'absolute',
            top: 52,
            left: mapCenterLeft,
            transform: 'translateX(-50%)',
            pointerEvents: 'auto',
            padding: '10px 14px',
            width: railOpen
              ? 'min(420px, calc(100vw - var(--hud-rail-width, 292px) - 28px))'
              : 'min(420px, 88vw)',
            zIndex: 32,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <IconScrollText size={15} color="#f7dc84" />
              <strong
                className="font-display"
                style={{ fontSize: '0.82rem', color: 'var(--gold-bright)' }}
              >
                Overnight Report · {overnightReport.dayLabel}
              </strong>
            </div>
            {onDismissOvernightReport && (
              <button
                type="button"
                className="hud-icon-btn"
                style={{ width: 22, height: 22, padding: 0 }}
                onClick={onDismissOvernightReport}
                aria-label="Dismiss Overnight Report"
              >
                <IconCloseRune size={12} />
              </button>
            )}
          </div>

          {overnightReport.weekEventTitle && (
            <div
              style={{
                padding: '5px 8px',
                borderRadius: 6,
                background: 'rgba(212, 175, 55, 0.14)',
                border: '1px solid rgba(247, 220, 132, 0.35)',
                fontSize: '0.72rem',
                color: '#fde68a',
              }}
            >
              <strong>{overnightReport.weekEventTitle}:</strong>{' '}
              <span style={{ color: 'var(--text-parchment)' }}>
                {overnightReport.weekEventDesc}
              </span>
            </div>
          )}

          {overnightReport.items.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {overnightReport.items.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 7,
                    fontSize: '0.72rem',
                    color: 'var(--text-parchment)',
                    lineHeight: 1.35,
                  }}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      marginTop: 5,
                      flexShrink: 0,
                      background:
                        item.colorHex ??
                        (item.kind === 'capture_town' || item.kind === 'combat_human'
                          ? '#f87171'
                          : item.kind === 'capture_mine'
                            ? '#fb923c'
                            : item.kind === 'move'
                              ? '#60a5fa'
                              : '#f7dc84'),
                    }}
                  />
                  <span>{item.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Flush Right Rail Collapse Toggle */}
      <button
        type="button"
        className={`hud-rail-toggle hud-bevel-frame ${railOpen ? 'open' : ''}`}
        style={{ pointerEvents: 'auto' }}
        onPointerEnter={onHudPointerEnter}
        onClick={() => {
          setRailOpen((prev) => {
            const next = !prev;
            onRailOpenChange?.(next);
            return next;
          });
        }}
        aria-label={railOpen ? 'Collapse Command Rail' : 'Expand Command Rail'}
      >
        {railOpen ? <IconChevronRight size={15} /> : <IconChevronLeft size={15} />}
      </button>

      {/* Flush Zero-Waste Docked Right Command Rail */}
      <aside
        className={`hud-right-rail ${railOpen ? '' : 'collapsed'}`}
        onPointerEnter={onHudPointerEnter}
      >
        {/* 1. Compass-Framed Interactive Minimap */}
        <div className="hud-minimap-compass hud-bevel-corners">
          <span className="hud-compass-dir hud-compass-n">N</span>
          <span className="hud-compass-dir hud-compass-e">E</span>
          <span className="hud-compass-dir hud-compass-s">S</span>
          <span className="hud-compass-dir hud-compass-w">W</span>
          <div className="hud-minimap-frame">
            <canvas
              ref={minimapCanvasRef}
              width={240}
              height={240}
              style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }}
              onPointerDown={(e) => {
                setMinimapDragging(true);
                handleMinimapPointer(e);
              }}
              onPointerMove={(e) => {
                if (minimapDragging) handleMinimapPointer(e);
              }}
              onPointerUp={() => setMinimapDragging(false)}
              onPointerLeave={() => setMinimapDragging(false)}
            />
            <div
              style={{
                position: 'absolute',
                bottom: 4,
                left: 5,
                padding: '1px 5px',
                borderRadius: 3,
                background: 'rgba(6, 10, 19, 0.86)',
                border: '1px solid rgba(217, 178, 76, 0.25)',
                fontSize: '0.6rem',
                color: '#cbd5e1',
                pointerEvents: 'none',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {currentLayer === 0 ? 'Surface' : 'Under'} · {state.map.width}×{state.map.height}
            </div>
            {state.map.hasUnderground && (
              <button
                type="button"
                className="hud-minimap-layer-btn"
                onClick={onToggleLayer}
                title="Switch Surface / Underground (U)"
              >
                <IconLayers size={11} />
                <span>U</span>
              </button>
            )}
          </div>
        </div>

        {/* 2. Unified Active Hero + 7-Slot Army Card */}
        <section className="hud-active-hero-card hud-bevel-frame hud-bevel-corners">
          {activeHero && activeHeroEffective ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <RichTooltip
                  content={
                    <HeroTooltipBody
                      hero={activeHero}
                      creaturesById={creaturesById}
                      artifactsById={artifactsById}
                      assets={assets}
                    />
                  }
                >
                  <button
                    type="button"
                    onClick={() => onOpenHeroModal(activeHero.id)}
                    title="Open Hero Sheet"
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      textAlign: 'left',
                      flex: 1,
                      minWidth: 0,
                      cursor: 'pointer',
                    }}
                  >
                    <SafePortraitImg
                      src={assets?.getHeroPortraitUrl?.(activeHero.templateId, activeHero.faction)}
                      fallbackSrc={assets?.getHeroFallbackUrl?.(
                        activeHero.templateId,
                        activeHero.faction,
                      )}
                      alt={activeHero.name}
                      size={44}
                      accent={getFactionMeta(activeHero.faction).accentHex}
                      rounded={6}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                        <strong
                          className="font-display"
                          style={{
                            fontSize: '0.8rem',
                            color: 'var(--gold-bright)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {activeHero.name}
                        </strong>
                        <span
                          style={{
                            fontSize: '0.64rem',
                            color: getFactionMeta(activeHero.faction).accentHex,
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          Lv.{activeHero.level}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: '0.64rem',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {activeHero.heroClassLabel ?? humanizeId(activeHero.heroClass)}
                        {activeHero.garrisonedTownId ? ' · Garrisoned' : ''}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 2,
                            fontSize: '0.6rem',
                            color:
                              activeHeroEffective.morale > 0
                                ? '#86efac'
                                : activeHeroEffective.morale < 0
                                  ? '#fca5a5'
                                  : '#cbd5e1',
                          }}
                          title={`Morale: ${activeHeroEffective.morale}`}
                        >
                          <IconStar size={10} />
                          {activeHeroEffective.morale > 0
                            ? `+${activeHeroEffective.morale}`
                            : activeHeroEffective.morale}
                        </span>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 2,
                            fontSize: '0.6rem',
                            color:
                              activeHeroEffective.luck > 0
                                ? '#fde68a'
                                : activeHeroEffective.luck < 0
                                  ? '#fca5a5'
                                  : '#cbd5e1',
                          }}
                          title={`Luck: ${activeHeroEffective.luck}`}
                        >
                          <IconCloverLuck size={10} />
                          {activeHeroEffective.luck > 0
                            ? `+${activeHeroEffective.luck}`
                            : activeHeroEffective.luck}
                        </span>
                      </div>
                    </div>
                  </button>
                </RichTooltip>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flexShrink: 0 }}>
                  <RichTooltip
                    content={
                      activeHero.hasSpellbook ? (
                        <div>
                          <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                            Spellbook (C)
                          </strong>
                          <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                            {activeHero.spellbook.length} known · {activeHero.mana}/
                            {activeHero.maxMana} MP
                          </div>
                        </div>
                      ) : (
                        <div>
                          <strong style={{ color: '#f59e0b' }}>No Spellbook</strong>
                          <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                            Buy for 500 Gold at {firstTownName}&apos;s Mage Guild.
                          </div>
                        </div>
                      )
                    }
                  >
                    <button
                      type="button"
                      className={`hud-icon-btn ${activeHero.hasSpellbook ? 'active' : ''}`}
                      style={{
                        height: 24,
                        padding: '0 6px',
                        fontSize: '0.61rem',
                        opacity: activeHero.hasSpellbook ? 1 : 0.6,
                      }}
                      disabled={isAiTurn}
                      onClick={onOpenSpellbook}
                    >
                      <IconChronicleBook size={12} />
                      <span>{activeHero.hasSpellbook ? activeHero.spellbook.length : 'Lock'}</span>
                    </button>
                  </RichTooltip>
                  {adjacentTradeHero && onOpenHeroTrade && (
                    <RichTooltip
                      content={`Exchange armies & artifacts with ${adjacentTradeHero.name}`}
                    >
                      <button
                        type="button"
                        className="homm-btn homm-btn-primary"
                        style={{
                          height: 21,
                          padding: '0 6px',
                          fontSize: '0.58rem',
                          gap: 3,
                        }}
                        disabled={isAiTurn}
                        onClick={() => onOpenHeroTrade(adjacentTradeHero.id)}
                      >
                        <IconExchangeArrows size={11} />
                        <span>Trade</span>
                      </button>
                    </RichTooltip>
                  )}
                </div>
              </div>

              {/* 4-Column Base(Modified) Stats */}
              <div className="hud-hero-stat-grid">
                {(
                  [
                    ['ATK', activeHero.stats.attack, activeHeroEffective.total.attack],
                    ['DEF', activeHero.stats.defense, activeHeroEffective.total.defense],
                    ['POW', activeHero.stats.power, activeHeroEffective.total.power],
                    ['KNW', activeHero.stats.knowledge, activeHeroEffective.total.knowledge],
                  ] as const
                ).map(([label, base, mod]) => (
                  <div key={label} className="hud-hero-stat-cell">
                    <div className="hud-hero-stat-label">{label}</div>
                    <div className="hud-hero-stat-val">
                      <StatBaseModValue base={base} mod={mod} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Movement & Mana Gauges */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <div
                  title={`Movement ${Math.round(activeHero.movement)}/${Math.round(activeHero.maxMovement)}`}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.59rem',
                      marginBottom: 2,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <span style={{ color: '#94a3b8' }}>MP</span>
                    <span style={{ color: '#86efac', fontWeight: 700 }}>
                      {Math.round(activeHero.movement)}/{Math.round(activeHero.maxMovement)}
                    </span>
                  </div>
                  <div className="homm-bar-track" style={{ height: 4 }}>
                    <div
                      className="homm-bar-fill"
                      style={{
                        width: `${Math.max(0, Math.min(100, (activeHero.movement / Math.max(1, activeHero.maxMovement)) * 100))}%`,
                        background: 'linear-gradient(90deg, #16a34a, #86efac)',
                      }}
                    />
                  </div>
                </div>
                <div title={`Mana ${activeHero.mana}/${activeHero.maxMana}`}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.59rem',
                      marginBottom: 2,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <span style={{ color: '#94a3b8' }}>Mana</span>
                    <span style={{ color: '#93c5fd', fontWeight: 700 }}>
                      {activeHero.mana}/{activeHero.maxMana}
                    </span>
                  </div>
                  <div className="homm-bar-track" style={{ height: 4 }}>
                    <div
                      className="homm-bar-fill"
                      style={{
                        width: `${Math.max(0, Math.min(100, (activeHero.mana / Math.max(1, activeHero.maxMana)) * 100))}%`,
                        background: 'linear-gradient(90deg, #2563eb, #60a5fa)',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* HoMM3 7-Slot Army Grid (Click toggles inline peek, 2x click opens HeroModal) */}
              <div className="hud-army-grid-7">
                {Array.from({ length: MAX_ARMY_SLOTS }).map((_, idx) => {
                  const slot = activeHero.army[idx];
                  const cr = slot ? creaturesById[slot.creatureId] : null;
                  if (!slot || !cr) {
                    return <div key={idx} className="hud-army-slot-btn empty" />;
                  }
                  const selected = selectedUnitSlot === idx;
                  const accent = getCreatureAccentHex(cr.faction);
                  return (
                    <RichTooltip
                      key={idx}
                      content={
                        <CreatureTooltipBody
                          creature={cr}
                          count={slot.count}
                          assets={assets}
                          ownerHero={activeHero}
                          artifactsById={artifactsById}
                        />
                      }
                    >
                      <button
                        type="button"
                        className={`hud-army-slot-btn ${selected ? 'selected' : ''}`}
                        onClick={() =>
                          setSelectedUnitSlot((prev) => (prev === idx ? null : idx))
                        }
                        onDoubleClick={() => onOpenHeroModal(activeHero.id)}
                      >
                        <SafePortraitImg
                          src={assets?.getCreaturePortraitUrl?.(slot.creatureId)}
                          fallbackSrc={assets?.getCreatureFallbackUrl?.(slot.creatureId)}
                          alt={cr.name}
                          size={34}
                          accent={accent}
                          rounded={3}
                        />
                        <span
                          className="army-slot-count"
                          style={{
                            top: 1,
                            right: 1,
                            fontSize: '0.56rem',
                            padding: '0px 3px',
                          }}
                        >
                          {slot.count}
                        </span>
                      </button>
                    </RichTooltip>
                  );
                })}
              </div>

              {/* Inline Compact Unit Peek Drawer */}
              {peekSlot && peekCreature && (() => {
                const eff = computeUnitEffectiveStats(peekCreature, {
                  count: peekSlot.count,
                  ownerHero: activeHero,
                  artifactsById,
                });
                return (
                  <div className="hud-unit-peek">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <SafePortraitImg
                        src={assets?.getCreaturePortraitUrl?.(peekSlot.creatureId)}
                        fallbackSrc={assets?.getCreatureFallbackUrl?.(peekSlot.creatureId)}
                        alt={peekCreature.name}
                        size={30}
                        accent={getCreatureAccentHex(peekCreature.faction)}
                        rounded={4}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 4,
                          }}
                        >
                          <strong
                            style={{
                              fontSize: '0.69rem',
                              color: 'var(--gold-bright)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {peekCreature.name}
                          </strong>
                          <span
                            style={{
                              fontSize: '0.64rem',
                              color: '#fde68a',
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            ×{formatNumber(peekSlot.count)}
                          </span>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '2px 7px',
                            fontSize: '0.62rem',
                            color: '#e2e8f0',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          <span>
                            A <StatBaseModValue base={eff.attackBase} mod={eff.attackMod} />
                          </span>
                          <span>
                            D <StatBaseModValue base={eff.defenseBase} mod={eff.defenseMod} />
                          </span>
                          <span>
                            S <StatBaseModValue base={eff.speedBase} mod={eff.speedMod} />
                          </span>
                          <span>
                            Dmg <strong>{formatNumber(eff.stackMinDamage)}–{formatNumber(eff.stackMaxDamage)}</strong>
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="hud-icon-btn"
                        style={{ height: 22, padding: '0 6px', fontSize: '0.58rem', flexShrink: 0 }}
                        onClick={() => onOpenHeroModal(activeHero.id)}
                      >
                        Sheet
                      </button>
                    </div>
                    {peekCreature.abilities.length > 0 && (
                      <AbilityBadgesRow abilities={peekCreature.abilities} maxVisible={5} />
                    )}
                  </div>
                );
              })()}
            </>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '6px 4px',
              }}
            >
              <div>
                <div
                  className="font-display"
                  style={{ fontSize: '0.76rem', color: 'var(--gold-bright)' }}
                >
                  No Active Hero
                </div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>
                  Hire a champion at a Tavern
                </div>
              </div>
              {firstTown && (
                <button
                  type="button"
                  className="hud-icon-btn"
                  style={{ height: 26, fontSize: '0.64rem', flexShrink: 0 }}
                  disabled={isAiTurn}
                  onClick={() => onOpenTownModal(firstTown.id)}
                >
                  Open Tavern
                </button>
              )}
            </div>
          )}
        </section>

        {/* 3. Zero-Gap Middle Dock: Command (Checklist + Heroes + Towns) | Chronicle */}
        <section className="hud-rail-middle">
          <div className="hud-rail-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={middleTab === 'command'}
              className={`hud-rail-tab ${middleTab === 'command' ? 'active' : ''}`}
              onClick={() => setMiddleTab('command')}
            >
              <span>Command</span>
              {checklist.length > 0 && (
                <span className="hud-count-badge">{checklist.length}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={middleTab === 'chronicle'}
              className={`hud-rail-tab ${middleTab === 'chronicle' ? 'active' : ''}`}
              onClick={() => setMiddleTab('chronicle')}
            >
              <span>Chronicle</span>
              {state.eventLog.length > 0 && (
                <span className="hud-count-badge">{Math.min(state.eventLog.length, 99)}</span>
              )}
            </button>
          </div>

          <div className="hud-rail-scroll">
            {middleTab === 'command' ? (
              <>
                {/* Turn Checklist */}
                <div style={{ flex: '0 0 auto' }}>
                  <div className="hud-section-header">
                    <span>Turn Checklist</span>
                    <span
                      style={{
                        fontSize: '0.61rem',
                        color: allTasksComplete ? '#4ade80' : 'var(--gold-bright)',
                      }}
                    >
                      {allTasksComplete ? 'Ready' : `${checklist.length} left`}
                    </span>
                  </div>
                  {allTasksComplete ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '5px 8px',
                        borderRadius: 5,
                        background: 'rgba(20, 83, 45, 0.34)',
                        border: '1px solid rgba(74, 222, 128, 0.42)',
                        color: '#bbf7d0',
                        fontSize: '0.69rem',
                        fontWeight: 600,
                      }}
                    >
                      <IconCheck size={13} color="#4ade80" />
                      <span>All turn tasks complete</span>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {checklist.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="hud-checklist-item"
                          disabled={isAiTurn}
                          onClick={() => handleChecklistClick(item)}
                        >
                          {item.kind === 'hero' ? (
                            <IconHorseshoe
                              size={12}
                              color={item.hasPlannedPath ? '#4ade80' : '#f7dc84'}
                            />
                          ) : (
                            <IconHammer size={12} color="#38bdf8" />
                          )}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: '0.69rem',
                                fontWeight: 600,
                                color: '#f8f1dc',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {item.label}
                            </div>
                            <div style={{ fontSize: '0.59rem', color: '#94a3b8' }}>
                              {item.sublabel}
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: '0.6rem',
                              fontWeight: 700,
                              color: item.kind === 'hero' ? '#86efac' : '#7dd3fc',
                              fontVariantNumeric: 'tabular-nums',
                              flexShrink: 0,
                            }}
                          >
                            {item.detail}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Heroes Roster */}
                <div style={{ flex: '0 0 auto' }}>
                  <div className="hud-section-header">
                    <span>Heroes ({playerHeroes.length})</span>
                    <span style={{ fontSize: '0.59rem', color: 'var(--text-muted)' }}>
                      2× sheet
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {playerHeroes.length === 0 ? (
                      <div
                        style={{
                          fontSize: '0.69rem',
                          color: 'var(--text-muted)',
                          padding: '6px 4px',
                          textAlign: 'center',
                        }}
                      >
                        No active heroes
                      </div>
                    ) : (
                      playerHeroes.map((hero) => {
                        const selected = state.activeHeroId === hero.id;
                        const movePct = Math.max(
                          0,
                          Math.min(100, (hero.movement / Math.max(1, hero.maxMovement)) * 100),
                        );
                        const manaPct = Math.max(
                          0,
                          Math.min(100, (hero.mana / Math.max(1, hero.maxMana)) * 100),
                        );
                        return (
                          <RichTooltip
                            key={hero.id}
                            style={{ width: '100%' }}
                            content={
                              <HeroTooltipBody
                                hero={hero}
                                creaturesById={creaturesById}
                                artifactsById={artifactsById}
                                assets={assets}
                              />
                            }
                          >
                            <button
                              type="button"
                              className={`hud-roster-card ${selected ? 'selected' : ''}`}
                              onClick={() => onSelectHero(hero.id)}
                              onDoubleClick={() => onOpenHeroModal(hero.id)}
                            >
                              <SafePortraitImg
                                src={assets?.getHeroPortraitUrl?.(hero.templateId, hero.faction)}
                                fallbackSrc={assets?.getHeroFallbackUrl?.(
                                  hero.templateId,
                                  hero.faction,
                                )}
                                alt={hero.name}
                                size={32}
                                accent={getFactionMeta(hero.faction).accentHex}
                              />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 4,
                                  }}
                                >
                                  <span
                                    style={{
                                      fontSize: '0.73rem',
                                      fontWeight: 600,
                                      color: 'var(--text-parchment)',
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                  >
                                    {hero.name}
                                  </span>
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3,
                                      flexShrink: 0,
                                    }}
                                  >
                                    {hero.garrisonedTownId && (
                                      <span
                                        style={{
                                          fontSize: '0.53rem',
                                          fontWeight: 700,
                                          textTransform: 'uppercase',
                                          padding: '1px 3px',
                                          borderRadius: 3,
                                          color: '#fde68a',
                                          background: 'rgba(217, 119, 6, 0.25)',
                                          border: '1px solid rgba(245, 158, 11, 0.45)',
                                        }}
                                      >
                                        Garr
                                      </span>
                                    )}
                                    <span
                                      style={{
                                        fontSize: '0.62rem',
                                        color: 'var(--gold-bright)',
                                        fontWeight: 700,
                                      }}
                                    >
                                      Lv.{hero.level}
                                    </span>
                                  </span>
                                </div>
                                <div
                                  style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 2,
                                    marginTop: 3,
                                  }}
                                >
                                  <div className="homm-bar-track" style={{ height: 4 }}>
                                    <div
                                      className="homm-bar-fill"
                                      style={{
                                        width: `${movePct}%`,
                                        background: 'linear-gradient(90deg, #16a34a, #86efac)',
                                      }}
                                    />
                                  </div>
                                  <div className="homm-bar-track" style={{ height: 4 }}>
                                    <div
                                      className="homm-bar-fill"
                                      style={{
                                        width: `${manaPct}%`,
                                        background: 'linear-gradient(90deg, #2563eb, #60a5fa)',
                                      }}
                                    />
                                  </div>
                                </div>
                              </div>
                            </button>
                          </RichTooltip>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Towns Roster */}
                <div style={{ flex: '0 0 auto' }}>
                  <div className="hud-section-header">
                    <span>Towns ({playerTowns.length})</span>
                    <span style={{ fontSize: '0.59rem', color: 'var(--text-muted)' }}>
                      2× enter
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {playerTowns.length === 0 ? (
                      <div
                        style={{
                          fontSize: '0.69rem',
                          color: '#fca5a5',
                          padding: '6px 4px',
                          textAlign: 'center',
                        }}
                      >
                        No towns! {Math.max(0, 7 - currentPlayer.daysWithoutTown)}d left
                      </div>
                    ) : (
                      playerTowns.map((town) => {
                        const selected = state.activeTownId === town.id;
                        return (
                          <RichTooltip
                            key={town.id}
                            style={{ width: '100%' }}
                            content={
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                <strong
                                  className="font-display"
                                  style={{ color: getFactionMeta(town.faction).accentHex }}
                                >
                                  {town.name} ({getFactionMeta(town.faction).name})
                                </strong>
                                <div style={{ fontSize: '0.71rem', color: 'var(--text-parchment)' }}>
                                  {getTownTierSummary(town).label}
                                </div>
                                {town.hasGrail && (
                                  <div style={{ fontSize: '0.68rem', color: '#fde68a' }}>
                                    ★ {getFactionMeta(town.faction).grailBuildingName}:{' '}
                                    {getFactionMeta(town.faction).grailBonusDescription}
                                  </div>
                                )}
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                                  {town.buildings.length} structures built ·{' '}
                                  <span style={{ color: town.builtToday ? '#fca5a5' : '#4ade80' }}>
                                    {town.builtToday ? 'Built today (1/1)' : 'Ready to build (0/1)'}
                                  </span>
                                </div>
                              </div>
                            }
                          >
                            <button
                              type="button"
                              className={`hud-roster-card ${selected ? 'selected' : ''}`}
                              onClick={() => onSelectTown(town.id)}
                              onDoubleClick={() => onOpenTownModal(town.id)}
                            >
                              <FactionCrestSvg faction={town.faction} size={25} />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div
                                  style={{
                                    fontSize: '0.73rem',
                                    fontWeight: 600,
                                    color: 'var(--text-parchment)',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {town.name}
                                </div>
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    fontSize: '0.62rem',
                                    color: 'var(--text-secondary)',
                                  }}
                                >
                                  <span>{getFactionMeta(town.faction).name}</span>
                                  {town.hasGrail && (
                                    <span style={{ color: 'var(--gold-bright)' }}>★ Grail</span>
                                  )}
                                </div>
                              </div>
                              <span
                                title={town.builtToday ? 'Built today' : 'Build ready'}
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: '50%',
                                  background: town.builtToday ? '#ef4444' : '#22c55e',
                                  boxShadow: town.builtToday
                                    ? '0 0 6px rgba(239,68,68,0.65)'
                                    : '0 0 8px rgba(34,197,94,0.8)',
                                  flexShrink: 0,
                                }}
                              />
                            </button>
                          </RichTooltip>
                        );
                      })
                    )}
                  </div>
                </div>
              </>
            ) : (
              /* Chronicle Tab */
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {state.currentWeekEvent && (
                  <div
                    className="hud-chronicle-item"
                    style={{
                      borderLeftColor: '#f7dc84',
                      background: 'rgba(30, 26, 14, 0.9)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        color: '#fde68a',
                        fontWeight: 700,
                        marginBottom: 2,
                      }}
                    >
                      <IconSparkleStar size={12} color="#f7dc84" />
                      <span>{state.currentWeekEvent.name}</span>
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#e2e8f0' }}>
                      {state.currentWeekEvent.description}
                    </div>
                  </div>
                )}
                {chronicleEvents.length === 0 ? (
                  <div
                    style={{
                      fontSize: '0.7rem',
                      color: 'var(--text-muted)',
                      textAlign: 'center',
                      padding: '10px 4px',
                    }}
                  >
                    No chronicle entries yet.
                  </div>
                ) : (
                  chronicleEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="hud-chronicle-item"
                      style={{ borderLeftColor: getEventAccentColor(ev.kind) }}
                    >
                      <span style={{ color: '#94a3b8', marginRight: 5, fontWeight: 700 }}>
                        D{ev.day}
                      </span>
                      <span>{ev.text}</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </section>

        {/* 4. Docked Bottom Command Footer */}
        <div className="hud-rail-footer">
          {/* 1-line Clickable Chronicle Ticker */}
          <button
            type="button"
            className="hud-chronicle-ticker"
            style={{
              borderLeftColor: latestEvent
                ? getEventAccentColor(latestEvent.kind)
                : 'var(--gold-primary)',
            }}
            onClick={() => setMiddleTab('chronicle')}
            title="Open Chronicle log"
          >
            <IconScrollText size={11} color="#f7dc84" style={{ flexShrink: 0 }} />
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                flex: 1,
              }}
            >
              {latestEvent
                ? `D${latestEvent.day}: ${latestEvent.text}`
                : state.currentWeekEvent.name}
            </span>
          </button>

          {/* 3×2 Labeled Hotkey Grid */}
          <div className="hud-action-grid">
            <RichTooltip content="Cycle to Next Hero (Hotkey: H)">
              <button
                type="button"
                className="hud-action-btn"
                style={{ width: '100%' }}
                disabled={isAiTurn || playerHeroes.length === 0}
                onClick={onNextHero}
              >
                <IconCompassRose size={14} />
                <span>Hero</span>
                <span className="hotkey-tag">H</span>
              </button>
            </RichTooltip>
            <RichTooltip content="Move selected Hero along plotted path (Hotkey: M)">
              <button
                type="button"
                className="hud-action-btn"
                style={{ width: '100%' }}
                disabled={isAiTurn || !hasPlannedPath}
                onClick={onMoveActiveHero}
              >
                <IconHorseshoe size={14} />
                <span>Move</span>
                <span className="hotkey-tag">M</span>
              </button>
            </RichTooltip>
            <RichTooltip
              content={
                activeHero && !activeHero.hasSpellbook
                  ? `No Spellbook — buy one for 500 Gold at ${firstTownName}'s Mage Guild`
                  : 'Open selected Hero’s Spellbook (Hotkey: C)'
              }
            >
              <button
                type="button"
                className="hud-action-btn"
                style={{ width: '100%' }}
                disabled={isAiTurn || !activeHero}
                onClick={onOpenSpellbook}
              >
                <IconChronicleBook size={14} />
                <span>Spells</span>
                <span className="hotkey-tag">C</span>
              </button>
            </RichTooltip>
            <RichTooltip content="View Kingdom Overview, Mines & Daily Income (Hotkey: K)">
              <button
                type="button"
                className="hud-action-btn"
                style={{ width: '100%' }}
                disabled={isAiTurn}
                onClick={onOpenKingdomOverview}
              >
                <IconCrown size={14} />
                <span>Realm</span>
                <span className="hotkey-tag">K</span>
              </button>
            </RichTooltip>
            <RichTooltip content="Inspect Obelisk Puzzle Map (Hotkey: V)">
              <button
                type="button"
                className="hud-action-btn"
                style={{ width: '100%' }}
                disabled={isAiTurn}
                onClick={onOpenPuzzleMap}
              >
                <IconMapScroll size={14} />
                <span>Puzzle</span>
                <span className="hotkey-tag">V</span>
              </button>
            </RichTooltip>
            <RichTooltip content="Dig for the Grail at current tile (Hotkey: D)">
              <button
                type="button"
                className="hud-action-btn"
                style={{ width: '100%' }}
                disabled={isAiTurn || !activeHero}
                onClick={onDigGrail}
              >
                <IconShovel size={14} />
                <span>Dig</span>
                <span className="hotkey-tag">D</span>
              </button>
            </RichTooltip>
          </div>

          {/* Next Action Cycle Button Above END TURN */}
          <button
            type="button"
            className={`hud-next-action-btn ${allTasksComplete ? 'all-done' : ''}`}
            disabled={isAiTurn || allTasksComplete}
            onClick={() => {
              if (onNextAction) {
                onNextAction();
              } else if (resolvedNextAction) {
                handleChecklistClick(resolvedNextAction);
              }
            }}
            title={
              allTasksComplete
                ? 'All heroes have spent movement and towns have built today'
                : 'Cycle to next unmoved hero or unbuilt town (Hotkey: N)'
            }
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                minWidth: 0,
                flex: 1,
              }}
            >
              {allTasksComplete ? (
                <IconCheck size={13} color="#4ade80" />
              ) : resolvedNextAction?.kind === 'town' ? (
                <IconHammer size={13} color="#38bdf8" />
              ) : (
                <IconHorseshoe size={13} color="#f7dc84" />
              )}
              <span
                style={{
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {allTasksComplete
                  ? 'All Actions Done'
                  : `Next: ${resolvedNextAction?.label ?? 'Action'}`}
              </span>
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                flexShrink: 0,
              }}
            >
              {!allTasksComplete && (
                <span className="hud-count-badge">{checklist.length}</span>
              )}
              <span
                style={{
                  padding: '0 4px',
                  borderRadius: 3,
                  background: 'rgba(5, 8, 16, 0.85)',
                  border: '1px solid rgba(217, 178, 76, 0.35)',
                  fontSize: '0.57rem',
                  fontWeight: 700,
                  color: 'var(--gold-bright)',
                }}
              >
                N
              </span>
            </span>
          </button>

          {/* Prominent END TURN CTA */}
          <button
            type="button"
            className={`homm-btn homm-btn-primary hud-end-turn-btn ${allTasksComplete && isLocalTurn && !isAiTurn ? 'hud-end-turn-ready' : ''}`}
            disabled={isAiTurn}
            onClick={onEndTurn}
          >
            <IconHourglass size={14} />
            {!isLocalTurn ? "Opponent's Turn" : 'END TURN (E)'}
          </button>
        </div>
      </aside>
    </div>
  );
};
