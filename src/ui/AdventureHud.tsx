import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crown,
  Eye,
  Hourglass,
  Layers,
  Map as MapIcon,
  Navigation,
  Pause,
  Shovel,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  FACTION_META,
  PLAYER_COLOR_HEX,
  RESOURCE_META,
  RESOURCE_TYPES,
  type ArtifactDefinition,
  type AudioSettings,
  type GameState,
  type HeroState,
  type MapLayer,
  type TownState,
} from '../core';
import {
  FactionCrestSvg,
  ResourceSvgIcon,
  SafePortraitImg,
  computePlayerDailyIncome,
  formatNumber,
  type UiAssetResolver,
} from './uiHelpers';

export interface AdventureHudProps {
  state: GameState;
  currentLayer: MapLayer;
  audioSettings: AudioSettings;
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
  onOpenPause: () => void;
  onUpdateAudio: (partial: Partial<AudioSettings>) => void;
  artifactsById?: Record<string, ArtifactDefinition>;
}

export const AdventureHud: React.FC<AdventureHudProps> = ({
  state,
  currentLayer,
  audioSettings,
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
  onOpenPause,
  onUpdateAudio,
  artifactsById,
}) => {
  const [railOpen, setRailOpen] = useState(true);
  const [audioPopoverOpen, setAudioPopoverOpen] = useState(false);
  const [minimapDragging, setMinimapDragging] = useState(false);

  const currentPlayer = state.players[state.currentPlayerIndex] ?? state.players[0];
  const isAiTurn = state.turnPhase === 'ai_turn' || currentPlayer?.type === 'ai';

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

  const activeHero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
  const hasPlannedPath = Boolean(
    activeHero && activeHero.plannedPath && activeHero.plannedPath.length > 0,
  );

  const recentEvents = state.eventLog.slice(-5);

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
      {/* Top Sleek Glassmorphic Resource & Calendar Bar */}
      <header className="hud-top-bar hud-glass">
        {/* Left: 7 Resources + Daily Income */}
        <div className="hud-resource-strip">
          {RESOURCE_TYPES.map((res) => {
            const amount = currentPlayer.resources[res] ?? 0;
            const inc = dailyIncome?.[res] ?? 0;
            return (
              <div
                key={res}
                className="hud-resource-pill"
                title={`${RESOURCE_META[res].label}: ${formatNumber(amount)} (+${formatNumber(inc)}/day)`}
              >
                <ResourceSvgIcon type={res} size={15} />
                <span className="hud-resource-val">{formatNumber(amount)}</span>
                {inc > 0 && (
                  <span className="hud-resource-inc">+{formatNumber(inc)}</span>
                )}
              </div>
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
          <div
            className="hud-calendar-pill"
            title={`${state.currentWeekEvent.name}: ${state.currentWeekEvent.description}`}
          >
            <Calendar size={13} />
            <span>
              M{state.date.month} · W{state.date.week} · D{state.date.day}
            </span>
          </div>

          {/* Active Player Banner */}
          <div
            className="hud-player-badge"
            style={{ borderColor: `${colorInfo.primary}88` }}
            title={`${currentPlayer.name} (${FACTION_META[currentPlayer.faction].name})`}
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

          {/* Surface / Underground Toggle */}
          {state.map.hasUnderground && (
            <button
              type="button"
              className={`hud-icon-btn ${currentLayer === 1 ? 'active' : ''}`}
              onClick={onToggleLayer}
              title="Toggle Surface / Underground (U)"
            >
              <Layers size={14} />
              <span>{currentLayer === 0 ? 'Surface' : 'Under'}</span>
            </button>
          )}

          {/* Audio Quick Popover */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className={`hud-icon-btn ${audioSettings.muted ? '' : 'active'}`}
              onClick={() => setAudioPopoverOpen((v) => !v)}
              title="Audio Controls"
            >
              {audioSettings.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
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

          {/* Pause Button */}
          <button
            type="button"
            className="hud-icon-btn"
            onClick={onOpenPause}
            title="Pause / Menu (P)"
          >
            <Pause size={14} />
          </button>
        </div>
      </header>

      {/* AI Turn Banner */}
      {isAiTurn && (
        <div
          className="hud-glass-strong"
          style={{
            position: 'absolute',
            top: 66,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '8px 18px',
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            pointerEvents: 'auto',
            borderColor: colorInfo.primary,
          }}
        >
          <Hourglass size={15} color={colorInfo.light} />
          <span
            className="font-display"
            style={{ fontSize: '0.84rem', color: 'var(--text-parchment)' }}
          >
            {currentPlayer.name} is plotting moves…
          </span>
        </div>
      )}

      {/* Right Rail Collapse Toggle */}
      <button
        type="button"
        className={`hud-rail-toggle hud-glass ${railOpen ? 'open' : ''}`}
        style={{ pointerEvents: 'auto' }}
        onClick={() => setRailOpen((v) => !v)}
        title={railOpen ? 'Collapse Command Rail' : 'Expand Command Rail'}
      >
        {railOpen ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
      </button>

      {/* Collapsible Right Rail */}
      <aside className={`hud-right-rail hud-glass ${railOpen ? '' : 'collapsed'}`}>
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
              background: 'rgba(6, 8, 14, 0.78)',
              fontSize: '0.64rem',
              color: 'var(--text-secondary)',
              pointerEvents: 'none',
            }}
          >
            {currentLayer === 0 ? 'Surface' : 'Underground'} · {state.map.width}×
            {state.map.height}
          </div>
        </div>

        {/* Hero Roster */}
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
                return (
                  <button
                    key={hero.id}
                    type="button"
                    className={`hud-roster-card ${selected ? 'selected' : ''}`}
                    onClick={() => onSelectHero(hero.id)}
                    onDoubleClick={() => onOpenHeroModal(hero.id)}
                    title={`${hero.name} (Lv.${hero.level}) — Move ${Math.round(hero.movement)}/${Math.round(hero.maxMovement)}, Mana ${hero.mana}/${hero.maxMana}`}
                  >
                    <SafePortraitImg
                      src={portrait}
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
                            fontSize: '0.66rem',
                            color: 'var(--gold-bright)',
                            fontWeight: 700,
                          }}
                        >
                          Lv.{hero.level}
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4 }}>
                        <div className="homm-bar-track" title="Movement Points">
                          <div
                            className="homm-bar-fill"
                            style={{
                              width: `${movePct}%`,
                              background: 'linear-gradient(90deg, #22c55e, #86efac)',
                            }}
                          />
                        </div>
                        <div className="homm-bar-track" title="Spell Points">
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
                  <button
                    key={town.id}
                    type="button"
                    className={`hud-roster-card ${selected ? 'selected' : ''}`}
                    onClick={() => onSelectTown(town.id)}
                    onDoubleClick={() => onOpenTownModal(town.id)}
                    title={`${town.name} (${FACTION_META[town.faction].name}) — ${town.builtToday ? 'Built today' : 'Can build today'}`}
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
                    {/* Built-today Jewel */}
                    <span
                      title={
                        town.builtToday
                          ? 'Already constructed a building today'
                          : 'Construction available today'
                      }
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
                );
              })
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="hud-action-grid">
          <button
            type="button"
            className="hud-action-btn"
            disabled={isAiTurn || playerHeroes.length === 0}
            onClick={onNextHero}
            title="Cycle to Next Hero (H)"
          >
            <Compass size={14} />
            <span>Hero</span>
            <span className="hotkey-tag">H</span>
          </button>
          <button
            type="button"
            className="hud-action-btn"
            disabled={isAiTurn || !hasPlannedPath}
            onClick={onMoveActiveHero}
            title="Move Hero Along Plotted Path (M)"
          >
            <Navigation size={14} />
            <span>Move</span>
            <span className="hotkey-tag">M</span>
          </button>
          <button
            type="button"
            className="hud-action-btn"
            disabled={isAiTurn || !activeHero}
            onClick={onOpenSpellbook}
            title="Open Hero Spellbook (C)"
          >
            <BookOpen size={14} />
            <span>Spells</span>
            <span className="hotkey-tag">C</span>
          </button>
          <button
            type="button"
            className="hud-action-btn"
            disabled={isAiTurn}
            onClick={onOpenKingdomOverview}
            title="Kingdom Overview (K)"
          >
            <Crown size={14} />
            <span>Realm</span>
            <span className="hotkey-tag">K</span>
          </button>
          <button
            type="button"
            className="hud-action-btn"
            disabled={isAiTurn}
            onClick={onOpenPuzzleMap}
            title="Obelisk Puzzle Map (V)"
          >
            <MapIcon size={14} />
            <span>Puzzle</span>
            <span className="hotkey-tag">V</span>
          </button>
          <button
            type="button"
            className="hud-action-btn"
            disabled={isAiTurn || !activeHero}
            onClick={onDigGrail}
            title="Dig for the Grail (D) — Requires Full Movement"
          >
            <Shovel size={14} />
            <span>Dig</span>
            <span className="hotkey-tag">D</span>
          </button>
        </div>

        {/* End Turn Primary CTA */}
        <button
          type="button"
          className="homm-btn homm-btn-primary"
          style={{ width: '100%', padding: '9px 12px' }}
          disabled={isAiTurn}
          onClick={onEndTurn}
          title="End Turn (E)"
        >
          <Hourglass size={14} />
          End Turn (E)
        </button>
      </aside>

      {/* Bottom-Left Subtle Event Feed & Active Hero Quick Chip */}
      <div className="hud-event-feed">
        {state.currentWeekEvent && state.date.day === 1 && (
          <div
            className="hud-event-item"
            style={{
              borderLeftColor: '#f7dc84',
              background: 'rgba(26, 22, 12, 0.86)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Sparkles size={13} color="#f7dc84" />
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
        {activeHero && !isAiTurn && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 10px',
              borderRadius: 7,
              background: 'rgba(12, 15, 25, 0.72)',
              border: '1px solid rgba(212, 175, 55, 0.2)',
              fontSize: '0.72rem',
              color: 'var(--text-secondary)',
              width: 'fit-content',
              pointerEvents: 'auto',
              cursor: 'pointer',
            }}
            onClick={() => onOpenHeroModal(activeHero.id)}
            title="Click to open Hero Sheet"
          >
            <Eye size={12} color="#d4af37" />
            <span>
              <strong style={{ color: 'var(--text-parchment)' }}>
                {activeHero.name}
              </strong>{' '}
              · Move {Math.round(activeHero.movement)}/{Math.round(activeHero.maxMovement)}{' '}
              · Mana {activeHero.mana}/{activeHero.maxMana}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
