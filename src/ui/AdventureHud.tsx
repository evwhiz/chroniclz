import React, { useState } from 'react';
import {
  IconCalendarSun,
  IconChevronLeft,
  IconChevronRight,
  IconChronicleBook,
  IconCloseRune,
  IconCompassRose,
  IconCrown,
  IconExchangeArrows,
  IconFastForward,
  IconGrid,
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
} from './FantasyIcons';
import {
  FACTION_META,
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
  type UiAssetResolver,
} from './uiHelpers';
import {
  CreatureTooltipBody,
  HeroTooltipBody,
  RichTooltip,
} from './RichTooltip';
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
}) => {
  const { inspectMode, toggleInspectMode, setInspectMode } = useTouchInspect();
  const [railOpen, setRailOpen] = useState(true);
  const [audioPopoverOpen, setAudioPopoverOpen] = useState(false);
  const [minimapDragging, setMinimapDragging] = useState(false);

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
  const hasPlannedPath = Boolean(
    activeHero && activeHero.plannedPath && activeHero.plannedPath.length > 0,
  );
  const activeHeroEffective = activeHero
    ? getHeroEffectiveStats(activeHero, artifactsById)
    : null;

  const recentEvents = state.eventLog.slice(-4);
  const firstTownName = playerTowns[0]?.name ?? 'your Town';

  const handleMinimapPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onMinimapInteract) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onMinimapInteract(e.clientX, e.clientY, rect);
  };

  if (!currentPlayer) return null;

  const colorInfo = PLAYER_COLOR_HEX[currentPlayer.color];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 20,
      }}
    >
      {/* Top Illuminated Royal Obsidian Resource & Calendar Bar */}
      <header className="hud-top-bar hud-glass" onPointerEnter={onHudPointerEnter}>
        {/* Left: 7 Resources + Daily Income */}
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

        {/* Right: Calendar, Active Player, Underground Toggle, Audio, Pause */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            flexShrink: 0,
          }}
        >
          {/* Calendar Pill */}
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

          {/* Active Player Banner */}
          <RichTooltip
            content={
              <div>
                <strong style={{ color: colorInfo.light }}>{currentPlayer.name}</strong>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>
                  {FACTION_META[currentPlayer.faction].name} ({FACTION_META[currentPlayer.faction].subtitle}) ·{' '}
                  {playerTowns.length} Towns · {playerHeroes.length} Heroes
                </div>
              </div>
            }
          >
            <div
              className="hud-player-badge"
              style={{ borderColor: `${colorInfo.primary}88` }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  background: colorInfo.primary,
                  boxShadow: `0 0 8px ${colorInfo.primary}`,
                }}
              />
              <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {currentPlayer.name}
              </span>
            </div>
          </RichTooltip>

          {/* Surface / Underground Toggle */}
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

          {/* Unmistakable Labeled Smooth / Grid Toggle (G) */}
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

          {/* Audio Quick Popover */}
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
                className="hud-glass-strong"
                style={{
                  position: 'absolute',
                  top: 38,
                  right: 0,
                  width: 224,
                  padding: 12,
                  borderRadius: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  zIndex: 40,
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

          {/* Inspect (?) Mode Toggle */}
          <button
            type="button"
            className={`hud-icon-btn hud-inspect-btn ${inspectMode ? 'active' : ''}`}
            aria-pressed={inspectMode}
            aria-label="Toggle Inspect Mode"
            title="Toggle Inspect Mode — tap any tile, unit, or button to inspect"
            onClick={toggleInspectMode}
            style={{ minWidth: 32, fontWeight: 800 }}
          >
            ?
          </button>

          {/* Pause Button */}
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
        <div className="inspect-mode-banner hud-glass-strong" role="status">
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

      {/* AI Turn Playback Banner with Fast-Forward / Skip */}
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
              className="hud-glass-strong"
              onPointerEnter={onHudPointerEnter}
              style={{
                position: 'absolute',
                top: 64,
                left: '50%',
                transform: 'translateX(-50%)',
                pointerEvents: 'auto',
                borderRadius: 12,
                padding: '7px 14px',
                border: `1px solid ${bannerColor.primary}`,
                boxShadow: `0 8px 26px rgba(0,0,0,0.65), 0 0 18px ${bannerColor.primary}44`,
                display: 'flex',
                alignItems: 'center',
                gap: 11,
                maxWidth: 'min(540px, 90vw)',
                zIndex: 35,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                <span
                  style={{
                    width: 11,
                    height: 11,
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

      {/* Overnight Report Toast Card (New Day / Visible Enemy Activity Summary) */}
      {!isAiTurn && !aiTurnStatus && overnightReport && (
        <div
          className="hud-glass-strong"
          onPointerEnter={onHudPointerEnter}
          style={{
            position: 'absolute',
            top: 64,
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: 'auto',
            borderRadius: 11,
            padding: '10px 14px',
            border: '1px solid rgba(212, 175, 55, 0.55)',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.7)',
            width: 'min(420px, 88vw)',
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

      {/* Right Rail Collapse Toggle */}
      <button
        type="button"
        className={`hud-rail-toggle hud-glass ${railOpen ? 'open' : ''}`}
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
        {railOpen ? <IconChevronRight size={16} /> : <IconChevronLeft size={16} />}
      </button>

      {/* Collapsible Right Rail */}
      <aside
        className={`hud-right-rail hud-glass ${railOpen ? '' : 'collapsed'}`}
        onPointerEnter={onHudPointerEnter}
      >
        {/* Interactive Minimap */}
        <div className="hud-minimap-frame">
          <canvas
            ref={minimapCanvasRef}
            width={220}
            height={220}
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
              left: 6,
              padding: '1px 6px',
              borderRadius: 4,
              background: 'rgba(6, 8, 14, 0.82)',
              fontSize: '0.64rem',
              color: 'var(--text-secondary)',
              pointerEvents: 'none',
            }}
          >
            {currentLayer === 0 ? 'Surface' : 'Underground'} · {state.map.width}×
            {state.map.height}
          </div>
        </div>

        {/* Hero Roster (Hover shows full 7-slot army via HeroTooltipBody!) */}
        <div className="hud-roster-section">
          <div className="hud-section-header">
            <span>Heroes ({playerHeroes.length})</span>
            <span style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>
              2× click sheet
            </span>
          </div>
          <div className="hud-roster-list">
            {playerHeroes.length === 0 ? (
              <div
                style={{
                  fontSize: '0.74rem',
                  color: 'var(--text-muted)',
                  padding: '8px 6px',
                  textAlign: 'center',
                }}
              >
                No active heroes — hire at a Tavern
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
                const portrait = assets?.getHeroPortraitUrl?.(
                  hero.templateId,
                  hero.faction,
                );
                const fallback = assets?.getHeroFallbackUrl?.(
                  hero.templateId,
                  hero.faction,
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
                        src={portrait}
                        fallbackSrc={fallback}
                        alt={hero.name}
                        size={36}
                        accent={FACTION_META[hero.faction].accentHex}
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
                              fontSize: '0.77rem',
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
                              gap: 4,
                              flexShrink: 0,
                            }}
                          >
                            {hero.garrisonedTownId && (
                              <span
                                style={{
                                  fontSize: '0.56rem',
                                  fontWeight: 700,
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.03em',
                                  padding: '1px 4px',
                                  borderRadius: 4,
                                  color: '#fde68a',
                                  background: 'rgba(217, 119, 6, 0.25)',
                                  border: '1px solid rgba(245, 158, 11, 0.45)',
                                }}
                              >
                                Garrison
                              </span>
                            )}
                            <span
                              style={{
                                fontSize: '0.66rem',
                                color: 'var(--gold-bright)',
                                fontWeight: 700,
                              }}
                            >
                              Lv.{hero.level}
                            </span>
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4 }}>
                          <div className="homm-bar-track">
                            <div
                              className="homm-bar-fill"
                              style={{
                                width: `${movePct}%`,
                                background: 'linear-gradient(90deg, #22c55e, #86efac)',
                              }}
                            />
                          </div>
                          <div className="homm-bar-track">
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

        {/* Town Roster */}
        <div className="hud-roster-section" style={{ flex: '0.85 1 0' }}>
          <div className="hud-section-header">
            <span>Towns ({playerTowns.length})</span>
            <span style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>
              2× click enter
            </span>
          </div>
          <div className="hud-roster-list">
            {playerTowns.length === 0 ? (
              <div
                style={{
                  fontSize: '0.74rem',
                  color: '#fca5a5',
                  padding: '6px',
                  textAlign: 'center',
                }}
              >
                No towns! {Math.max(0, 7 - currentPlayer.daysWithoutTown)}d remaining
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
                        <strong className="font-display" style={{ color: FACTION_META[town.faction].accentHex }}>
                          {town.name} ({FACTION_META[town.faction].name})
                        </strong>
                        <div style={{ fontSize: '0.71rem', color: 'var(--text-parchment)' }}>
                          {getTownTierSummary(town).label}
                        </div>
                        {town.hasGrail && (
                          <div style={{ fontSize: '0.68rem', color: '#fde68a' }}>
                            ★ {FACTION_META[town.faction].grailBuildingName}:{' '}
                            {FACTION_META[town.faction].grailBonusDescription}
                          </div>
                        )}
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                          {town.buildings.length} structures built ·{' '}
                          <span style={{ color: town.builtToday ? '#fca5a5' : '#4ade80' }}>
                            {town.builtToday ? 'Built today (1/1)' : 'Ready to build (0/1)'}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)' }}>
                          Click to center · Double-click to enter Town Screen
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
                      <FactionCrestSvg faction={town.faction} size={28} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '0.77rem',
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
                            gap: 6,
                            fontSize: '0.67rem',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <span>{FACTION_META[town.faction].name}</span>
                          {town.hasGrail && (
                            <span style={{ color: 'var(--gold-bright)' }}>★ Grail</span>
                          )}
                        </div>
                      </div>
                      <span
                        style={{
                          width: 9,
                          height: 9,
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

        {/* Action Buttons */}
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
          <RichTooltip content="Move selected Hero along plotted horseshoe path (Hotkey: M)">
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
          <RichTooltip content="Inspect Obelisk Puzzle Map to locate the Grail (Hotkey: V)">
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
          <RichTooltip content="Dig for the Grail at current tile — requires full movement points (Hotkey: D)">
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

        {/* End Turn Primary CTA */}
        <button
          type="button"
          className="homm-btn homm-btn-primary"
          style={{ width: '100%', padding: '9px 12px' }}
          disabled={isAiTurn}
          onClick={onEndTurn}
        >
          <IconHourglass size={14} />
          {!isLocalTurn ? "Opponent's Turn" : 'End Turn (E)'}
        </button>
      </aside>

      {/* Bottom-Center Selected Hero Command Dock (Portrait + Stats + Gauges + All 7 Army Slots!) */}
      {activeHero && activeHeroEffective && !isAiTurn && (
        <section
          className="hud-hero-dock hud-glass-strong"
          onPointerEnter={onHudPointerEnter}
        >
          {/* Portrait & Quick Open Hero Sheet */}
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
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                textAlign: 'left',
                flexShrink: 0,
              }}
            >
              <SafePortraitImg
                src={assets?.getHeroPortraitUrl?.(activeHero.templateId, activeHero.faction)}
                fallbackSrc={assets?.getHeroFallbackUrl?.(
                  activeHero.templateId,
                  activeHero.faction,
                )}
                alt={activeHero.name}
                size={46}
                accent={FACTION_META[activeHero.faction].accentHex}
                rounded={8}
              />
              <div style={{ minWidth: 112 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <strong
                    className="font-display"
                    style={{
                      fontSize: '0.82rem',
                      color: 'var(--gold-bright)',
                      maxWidth: 96,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {activeHero.name}
                  </strong>
                  <span style={{ fontSize: '0.67rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    L{activeHero.level}
                  </span>
                </div>
                {/* Primary Stat Chips */}
                <div style={{ display: 'flex', gap: 5, fontSize: '0.67rem', color: 'var(--text-primary)', marginTop: 2 }}>
                  <span>A <strong>{activeHeroEffective.total.attack}</strong></span>
                  <span>D <strong>{activeHeroEffective.total.defense}</strong></span>
                  <span>P <strong>{activeHeroEffective.total.power}</strong></span>
                  <span>K <strong>{activeHeroEffective.total.knowledge}</strong></span>
                </div>
                {/* Movement & Mana Gauges */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, marginTop: 4 }}>
                  <div title={`Movement ${Math.round(activeHero.movement)}/${Math.round(activeHero.maxMovement)}`}>
                    <div className="homm-bar-track" style={{ height: 4 }}>
                      <div
                        className="homm-bar-fill"
                        style={{
                          width: `${Math.max(0, Math.min(100, (activeHero.movement / Math.max(1, activeHero.maxMovement)) * 100))}%`,
                          background: 'linear-gradient(90deg, #22c55e, #86efac)',
                        }}
                      />
                    </div>
                    <div style={{ fontSize: '0.58rem', color: '#86efac', marginTop: 1 }}>
                      {Math.round(activeHero.movement)}/{Math.round(activeHero.maxMovement)}
                    </div>
                  </div>
                  <div title={`Mana ${activeHero.mana}/${activeHero.maxMana}`}>
                    <div className="homm-bar-track" style={{ height: 4 }}>
                      <div
                        className="homm-bar-fill"
                        style={{
                          width: `${Math.max(0, Math.min(100, (activeHero.mana / Math.max(1, activeHero.maxMana)) * 100))}%`,
                          background: 'linear-gradient(90deg, #2563eb, #60a5fa)',
                        }}
                      />
                    </div>
                    <div style={{ fontSize: '0.58rem', color: '#93c5fd', marginTop: 1 }}>
                      {activeHero.mana}/{activeHero.maxMana} MP
                    </div>
                  </div>
                </div>
              </div>
            </button>
          </RichTooltip>

          {/* Divider */}
          <div
            style={{
              width: 1,
              height: 44,
              background: 'linear-gradient(180deg, transparent, rgba(212,175,55,0.4), transparent)',
              flexShrink: 0,
            }}
          />

          {/* Always-Visible 7-Slot Hero Army Strip */}
          <div className="hud-hero-dock-army">
            {Array.from({ length: MAX_ARMY_SLOTS }).map((_, idx) => {
              const slot = activeHero.army[idx];
              const cr = slot ? creaturesById[slot.creatureId] : null;
              if (!slot || !cr) {
                return (
                  <div key={idx} className="hud-hero-dock-slot empty" />
                );
              }
              const accent = getCreatureAccentHex(cr.faction);
              return (
                <RichTooltip
                  key={idx}
                  content={
                    <CreatureTooltipBody
                      creature={cr}
                      count={slot.count}
                      assets={assets}
                    />
                  }
                >
                  <button
                    type="button"
                    className="hud-hero-dock-slot"
                    onClick={() => onOpenHeroModal(activeHero.id)}
                    style={{ padding: 0 }}
                  >
                    <SafePortraitImg
                      src={assets?.getCreaturePortraitUrl?.(slot.creatureId)}
                      fallbackSrc={assets?.getCreatureFallbackUrl?.(slot.creatureId)}
                      alt={cr.name}
                      size={44}
                      accent={accent}
                      rounded={6}
                    />
                    <span
                      className="army-slot-count"
                      style={{ top: 2, right: 2, fontSize: '0.62rem', padding: '0px 4px' }}
                    >
                      {slot.count}
                    </span>
                  </button>
                </RichTooltip>
              );
            })}
          </div>

          {/* Quick Spellbook Medallion */}
          <RichTooltip
            content={
              activeHero.hasSpellbook ? (
                <div>
                  <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                    Open Spellbook (C)
                  </strong>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                    {activeHero.spellbook.length} spell(s) known · {activeHero.mana}/
                    {activeHero.maxMana} Mana
                  </div>
                </div>
              ) : (
                <div>
                  <strong style={{ color: '#f59e0b' }}>No Spellbook Equipped</strong>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                    Visit {firstTownName}&apos;s Mage Guild and purchase a Spellbook
                    for 500 Gold to copy &amp; cast spells.
                  </div>
                </div>
              )
            }
          >
            <button
              type="button"
              className={`hud-icon-btn ${activeHero.hasSpellbook ? 'active' : ''}`}
              style={{
                width: 38,
                height: 44,
                padding: 0,
                flexDirection: 'column',
                gap: 2,
                opacity: activeHero.hasSpellbook ? 1 : 0.62,
              }}
              onClick={onOpenSpellbook}
            >
              <IconChronicleBook size={16} />
              <span style={{ fontSize: '0.58rem' }}>
                {activeHero.hasSpellbook ? `${activeHero.spellbook.length}` : 'Lock'}
              </span>
            </button>
          </RichTooltip>

          {/* Glowing Adjacent Ally Hero Exchange Button */}
          {adjacentTradeHero && onOpenHeroTrade && (
            <RichTooltip
              content={`Exchange armies, artifacts & Scholar spells with adjacent hero ${adjacentTradeHero.name}`}
            >
              <button
                type="button"
                className="homm-btn homm-btn-primary"
                style={{
                  height: 44,
                  padding: '0 10px',
                  fontSize: '0.7rem',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
                onClick={() => onOpenHeroTrade(adjacentTradeHero.id)}
              >
                <IconExchangeArrows size={14} />
                <span>Trade · {adjacentTradeHero.name}</span>
              </button>
            </RichTooltip>
          )}
        </section>
      )}

      {/* Bottom-Left Compact Event Feed */}
      <div className="hud-event-feed" onPointerEnter={onHudPointerEnter}>
        {state.currentWeekEvent && state.date.day === 1 && (
          <div
            className="hud-event-item"
            style={{
              borderLeftColor: '#f7dc84',
              background: 'rgba(26, 22, 12, 0.9)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <IconSparkleStar size={13} color="#f7dc84" />
            <span>
              <strong>{state.currentWeekEvent.name}:</strong>{' '}
              {state.currentWeekEvent.description}
            </span>
          </div>
        )}
        {recentEvents.map((ev) => {
          const borderColor =
            ev.kind === 'combat'
              ? '#ef4444'
              : ev.kind === 'resource'
                ? '#f5c542'
                : ev.kind === 'quest'
                  ? '#a855f7'
                  : ev.kind === 'warning'
                    ? '#f97316'
                    : ev.kind === 'town'
                      ? '#38bdf8'
                      : '#d4af37';
          return (
            <div
              key={ev.id}
              className="hud-event-item"
              style={{ borderLeftColor: borderColor }}
            >
              <span style={{ color: 'var(--text-muted)', marginRight: 6 }}>
                D{ev.day}
              </span>
              <span>{ev.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
