import React, { useMemo, useState } from 'react';
import {
  Compass,
  Crown,
  Dices,
  FolderOpen,
  Info,
  Layers,
  Play,
  Shield,
  Sliders,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DIFFICULTY_CONFIGS,
  DIFFICULTY_ORDER,
  FACTIONS,
  FACTION_META,
  MAP_SIZE_CONFIGS,
  MAP_SIZE_ORDER,
  PLAYER_COLORS,
  PLAYER_COLOR_HEX,
  RESOURCE_SCARCITY_CONFIGS,
  RESOURCE_SCARCITY_ORDER,
  type AudioSettings,
  type DifficultyId,
  type FactionId,
  type MapSizeId,
  type NewGameConfig,
  type NewGamePlayerConfig,
  type PlayerColor,
  type ResourceScarcityId,
} from '../core';
import { FactionCrestSvg, ResourceSvgIcon, formatNumber } from './uiHelpers';
import { RichTooltip } from './RichTooltip';

export interface StartScreenProps {
  onStartGame: (config: NewGameConfig) => void;
  onOpenLoadGame: () => void;
  onOpenHallOfFame: () => void;
  saveCount?: number;
  audioSettings?: AudioSettings;
  onToggleMute?: () => void;
  onPlayClick?: () => void;
}

const DEFAULT_NAMES = [
  'Lord Roland',
  'Sandro the Lich',
  'Lady Catherine',
  'Lord Haart',
  'Archlich Thant',
  'Sir Christian',
  'Vidomina',
  'Sir Orrin',
];

const AMBIENT_EMBERS = [
  { left: '8%', size: 3, dur: '11s', delay: '0s' },
  { left: '16%', size: 4, dur: '14s', delay: '2.4s' },
  { left: '25%', size: 2.5, dur: '10s', delay: '1.1s' },
  { left: '34%', size: 3.5, dur: '13s', delay: '4.2s' },
  { left: '46%', size: 3, dur: '12s', delay: '0.7s' },
  { left: '58%', size: 4, dur: '15s', delay: '3.1s' },
  { left: '68%', size: 2.5, dur: '9.5s', delay: '5.0s' },
  { left: '77%', size: 3.5, dur: '13.5s', delay: '1.8s' },
  { left: '86%', size: 3, dur: '11.5s', delay: '3.8s' },
  { left: '93%', size: 4, dur: '14.5s', delay: '0.4s' },
];

function makeInitialPlayers(count: number): NewGamePlayerConfig[] {
  const players: NewGamePlayerConfig[] = [];
  for (let i = 0; i < count; i++) {
    const faction: FactionId = i % 2 === 0 ? 'castle' : 'necropolis';
    const color: PlayerColor = PLAYER_COLORS[i % PLAYER_COLORS.length];
    players.push({
      name: DEFAULT_NAMES[i] ?? `Player ${i + 1}`,
      color,
      faction,
      type: i === 0 ? 'human' : 'ai',
      team: i,
    });
  }
  return players;
}

function randomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

export const StartScreen: React.FC<StartScreenProps> = ({
  onStartGame,
  onOpenLoadGame,
  onOpenHallOfFame,
  saveCount = 0,
  audioSettings,
  onToggleMute,
  onPlayClick,
}) => {
  const [view, setView] = useState<'landing' | 'rmg'>('landing');

  // Quick-start & RMG shared settings
  const [mapSize, setMapSize] = useState<MapSizeId>('medium');
  const [hasUnderground, setHasUnderground] = useState(true);
  const [difficulty, setDifficulty] = useState<DifficultyId>('intermediate');
  const [resourceScarcity, setResourceScarcity] = useState<ResourceScarcityId>('ample');
  const [grailVictoryEnabled, setGrailVictoryEnabled] = useState(true);
  const [seed, setSeed] = useState<number>(() => randomSeed());
  const [playerCount, setPlayerCount] = useState<number>(2);
  const [players, setPlayers] = useState<NewGamePlayerConfig[]>(() => makeInitialPlayers(2));
  const [hoveredDifficulty, setHoveredDifficulty] = useState<DifficultyId | null>(null);

  const activeDifficultyInfo = DIFFICULTY_CONFIGS[hoveredDifficulty ?? difficulty];
  const activeScarcityInfo = RESOURCE_SCARCITY_CONFIGS[resourceScarcity];

  const handlePlayerCountChange = (nextCount: number) => {
    const clamped = Math.max(2, Math.min(8, nextCount));
    setPlayerCount(clamped);
    setPlayers((prev) => {
      if (prev.length === clamped) return prev;
      if (prev.length > clamped) return prev.slice(0, clamped);
      const next = [...prev];
      const usedColors = new Set(next.map((p) => p.color));
      for (let i = prev.length; i < clamped; i++) {
        const nextColor =
          PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
          PLAYER_COLORS[i % PLAYER_COLORS.length];
        usedColors.add(nextColor);
        next.push({
          name: DEFAULT_NAMES[i] ?? `Player ${i + 1}`,
          color: nextColor,
          faction: i % 2 === 0 ? 'castle' : 'necropolis',
          type: 'ai',
          team: i,
        });
      }
      return next;
    });
  };

  const updatePlayer = (index: number, patch: Partial<NewGamePlayerConfig>) => {
    setPlayers((prev) =>
      prev.map((p, idx) => (idx === index ? { ...p, ...patch } : p)),
    );
  };

  const humanCount = useMemo(
    () => players.filter((p) => p.type === 'human').length,
    [players],
  );

  const handleQuickStartStarter = () => {
    onPlayClick?.();
    const starterConfig: NewGameConfig = {
      mapTemplate: 'starter_balanced',
      mapSize: 'small',
      hasUnderground: true,
      seed: 19990303,
      difficulty,
      resourceScarcity,
      grailVictoryEnabled: true,
      players: [
        {
          name: 'Lord Roland',
          color: 'blue',
          faction: 'castle',
          type: 'human',
          team: 0,
        },
        {
          name: 'Sandro the Lich',
          color: 'red',
          faction: 'necropolis',
          type: 'ai',
          team: 1,
        },
      ],
    };
    onStartGame(starterConfig);
  };

  const handleLaunchRmg = () => {
    onPlayClick?.();
    const sanitizedPlayers = players.map((p, idx) => ({
      ...p,
      name: p.name.trim() || `Lord ${idx + 1}`,
    }));
    if (!sanitizedPlayers.some((p) => p.type === 'human')) {
      sanitizedPlayers[0] = { ...sanitizedPlayers[0], type: 'human' };
    }
    onStartGame({
      mapTemplate: 'random_generated',
      mapSize,
      hasUnderground,
      seed: Number.isFinite(seed) ? Math.abs(Math.floor(seed)) : randomSeed(),
      difficulty,
      resourceScarcity,
      grailVictoryEnabled,
      players: sanitizedPlayers,
    });
  };

  return (
    <div className="start-screen-bg">
      {/* Subtle floating ember motes */}
      <div className="chroniclz-embers-layer" aria-hidden="true">
        {AMBIENT_EMBERS.map((e, i) => (
          <span
            key={i}
            className="chroniclz-ember"
            style={{
              left: e.left,
              width: e.size,
              height: e.size,
              animationDuration: e.dur,
              animationDelay: e.delay,
            }}
          />
        ))}
      </div>

      {/* Subtle top-right audio control */}
      {audioSettings && onToggleMute && (
        <div style={{ position: 'fixed', top: 14, right: 16, zIndex: 20 }}>
          <RichTooltip
            content={
              <span>
                {audioSettings.muted
                  ? 'Click to unmute Chroniclz orchestral & lo-fi soundtrack'
                  : 'Click to mute soundtrack & sound effects'}
              </span>
            }
          >
            <button
              type="button"
              className="hud-icon-btn hud-glass"
              onClick={() => {
                onPlayClick?.();
                onToggleMute();
              }}
            >
              {audioSettings.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              <span>{audioSettings.muted ? 'Muted' : 'Audio On'}</span>
            </button>
          </RichTooltip>
        </div>
      )}

      {view === 'landing' ? (
        <div
          style={{
            position: 'relative',
            zIndex: 5,
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px 20px',
            gap: 18,
          }}
        >
          {/* Animated Dark-Fantasy Crest */}
          <div
            className="start-crest-glow"
            style={{
              width: 102,
              height: 102,
              borderRadius: '50%',
              border: '2px solid rgba(247, 220, 132, 0.78)',
              background:
                'radial-gradient(circle at 50% 35%, rgba(212, 175, 55, 0.3), rgba(12, 15, 26, 0.96) 72%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
            }}
          >
            <svg width="68" height="68" viewBox="0 0 80 80" aria-hidden="true">
              <defs>
                <linearGradient id="crest-gold" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fff3b0" />
                  <stop offset="50%" stopColor="#d4af37" />
                  <stop offset="100%" stopColor="#855d12" />
                </linearGradient>
              </defs>
              <path
                d="M16 62 L62 16 M64 62 L18 16"
                stroke="url(#crest-gold)"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <path
                d="M40 12 L62 20 V38 C62 54 52 64 40 70 C28 64 18 54 18 38 V20 Z"
                fill="#12172a"
                stroke="url(#crest-gold)"
                strokeWidth="3"
              />
              <path d="M40 15 V66" stroke="rgba(247,220,132,0.45)" strokeWidth="1.5" />
              <path d="M27 26 L36 33 L32 48 L24 41 Z" fill="#3b82f6" opacity="0.88" />
              <path d="M53 26 L44 33 L48 48 L56 41 Z" fill="#4ade80" opacity="0.85" />
              <path d="M28 24 L33 15 L40 21 L47 15 L52 24 Z" fill="url(#crest-gold)" />
            </svg>
          </div>

          {/* Brand Title Block */}
          <div style={{ textAlign: 'center', maxWidth: 680 }}>
            <div className="chroniclz-plaque" style={{ fontSize: '0.72rem', marginBottom: 10 }}>
              <Sparkles size={12} />
              <span>HD Turn-Based Fantasy Strategy</span>
              <Sparkles size={12} />
            </div>
            <h1
              style={{
                fontSize: 'clamp(2.4rem, 4.6vw, 3.8rem)',
                fontWeight: 700,
                letterSpacing: '0.14em',
                background:
                  'linear-gradient(180deg, #fff9dc 0%, #f1ca5a 48%, #9b731d 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                filter: 'drop-shadow(0 4px 18px rgba(0, 0, 0, 0.85))',
                lineHeight: 1.08,
              }}
            >
              CHRONICLZ
            </h1>
            <p
              className="font-serif"
              style={{
                margin: '10px auto 0',
                fontSize: '1.08rem',
                color: '#dfd8c7',
                textShadow: '0 2px 10px rgba(0,0,0,0.85)',
                maxWidth: 540,
              }}
            >
              Command Castle paladins or Necropolis liches across sunlit alpine citadels,
              coastal seas, and aurora-lit caverns in tactical hex conquest.
            </p>
          </div>

          {/* Primary Royal Obsidian Action Card */}
          <div
            className="hud-glass-strong"
            style={{
              width: '100%',
              maxWidth: 650,
              borderRadius: 14,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            {/* Quick-start Balanced Starter Map CTA */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                padding: '14px 16px',
                borderRadius: 10,
                background:
                  'linear-gradient(135deg, rgba(212, 175, 55, 0.16) 0%, rgba(37, 99, 235, 0.12) 50%, rgba(74, 222, 128, 0.09) 100%)',
                border: '1px solid rgba(247, 220, 132, 0.48)',
              }}
            >
              <div style={{ flex: '1 1 280px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Crown size={16} color="#f7dc84" />
                  <span
                    className="font-display"
                    style={{
                      fontSize: '0.98rem',
                      fontWeight: 700,
                      color: 'var(--gold-bright)',
                    }}
                  >
                    Shattered Crown
                  </span>
                  <span
                    className="pill-badge"
                    style={{
                      background: 'rgba(212, 175, 55, 0.2)',
                      color: 'var(--gold-bright)',
                      border: '1px solid rgba(212, 175, 55, 0.4)',
                    }}
                  >
                    Balanced Starter Map
                  </span>
                </div>
                <div
                  style={{
                    fontSize: '0.8rem',
                    color: 'var(--text-secondary)',
                    marginTop: 5,
                  }}
                >
                  Castle vs. Necropolis • Surface &amp; Underground • Inner Sea,
                  Obelisks, Grail &amp; Dragon Utopia
                </div>
              </div>
              <button
                type="button"
                className="homm-btn homm-btn-primary"
                style={{ padding: '10px 18px', fontSize: '0.86rem' }}
                onClick={handleQuickStartStarter}
              >
                <Play size={15} fill="currentColor" />
                Quick Start
              </button>
            </div>

            {/* Quick Difficulty & Scarcity inline strip for Starter Map */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 10,
              }}
            >
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.035)',
                  border: '1px solid rgba(212,175,55,0.2)',
                }}
              >
                <div
                  style={{
                    fontSize: '0.7rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--gold-primary)',
                    marginBottom: 5,
                  }}
                >
                  AI Difficulty ({DIFFICULTY_CONFIGS[difficulty].classicRank})
                </div>
                <select
                  className="homm-select"
                  style={{ width: '100%' }}
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as DifficultyId)}
                >
                  {DIFFICULTY_ORDER.map((d) => (
                    <option key={d} value={d}>
                      {DIFFICULTY_CONFIGS[d].label} — {DIFFICULTY_CONFIGS[d].classicRank}
                    </option>
                  ))}
                </select>
              </div>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.035)',
                  border: '1px solid rgba(212,175,55,0.2)',
                }}
              >
                <div
                  style={{
                    fontSize: '0.7rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--gold-primary)',
                    marginBottom: 5,
                  }}
                >
                  Resource Scarcity (Symmetric)
                </div>
                <select
                  className="homm-select"
                  style={{ width: '100%' }}
                  value={resourceScarcity}
                  onChange={(e) =>
                    setResourceScarcity(e.target.value as ResourceScarcityId)
                  }
                >
                  {RESOURCE_SCARCITY_ORDER.map((s) => (
                    <option key={s} value={s}>
                      {RESOURCE_SCARCITY_CONFIGS[s].label} (
                      {formatNumber(
                        RESOURCE_SCARCITY_CONFIGS[s].startingResources.gold,
                      )}{' '}
                      Gold)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Secondary Menu Buttons */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 10,
              }}
            >
              <button
                type="button"
                className="homm-btn"
                style={{ padding: '11px 12px' }}
                onClick={() => {
                  onPlayClick?.();
                  setView('rmg');
                }}
              >
                <Sliders size={15} />
                Random Map
              </button>
              <button
                type="button"
                className="homm-btn"
                style={{ padding: '11px 12px' }}
                onClick={() => {
                  onPlayClick?.();
                  onOpenLoadGame();
                }}
              >
                <FolderOpen size={15} />
                Load Game{saveCount > 0 ? ` (${saveCount})` : ''}
              </button>
              <button
                type="button"
                className="homm-btn"
                style={{ padding: '11px 12px' }}
                onClick={() => {
                  onPlayClick?.();
                  onOpenHallOfFame();
                }}
              >
                <Trophy size={15} />
                Hall of Fame
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              fontSize: '0.75rem',
              color: '#b8b09c',
              textShadow: '0 1px 6px rgba(0,0,0,0.9)',
            }}
          >
            <span>28 Classic Creatures</span>
            <span>•</span>
            <span>15×11 Hex Siege Combat</span>
            <span>•</span>
            <span>Hotseat &amp; Celestial Heavens AI</span>
          </div>
        </div>
      ) : (
        /* RMG Configurator View */
        <div
          style={{
            position: 'relative',
            zIndex: 5,
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px 16px',
          }}
        >
          <div
            className="hud-glass-strong homm-modal-window"
            style={{ width: '100%', maxWidth: 980 }}
          >
            <div className="homm-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Compass size={20} color="#f7dc84" />
                <div>
                  <h2 style={{ fontSize: '1.1rem' }}>
                    Chroniclz — Random Map Generator (RMG)
                  </h2>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Symmetric zone-graph generator with fairness validation,
                    ocean islands, underground caverns &amp; Grail
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="homm-btn"
                onClick={() => {
                  onPlayClick?.();
                  setView('landing');
                }}
              >
                Back
              </button>
            </div>

            <div
              className="homm-modal-body"
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 1fr)',
                gap: 18,
              }}
            >
              {/* Left Column: World, Difficulty, Scarcity */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Map Size */}
                <div>
                  <div className="hud-section-header">
                    <span>Map Size</span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Recommended: {MAP_SIZE_CONFIGS[mapSize].recommendedPlayers} players
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                      gap: 6,
                    }}
                  >
                    {MAP_SIZE_ORDER.map((id) => {
                      const cfg = MAP_SIZE_CONFIGS[id];
                      const active = mapSize === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            onPlayClick?.();
                            setMapSize(id);
                          }}
                          className={`hud-icon-btn ${active ? 'active' : ''}`}
                          style={{
                            height: 'auto',
                            flexDirection: 'column',
                            padding: '8px 6px',
                            gap: 2,
                          }}
                        >
                          <span
                            className="font-display"
                            style={{ fontSize: '0.82rem', fontWeight: 700 }}
                          >
                            {cfg.shortLabel}
                          </span>
                          <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                            {cfg.width}×{cfg.height}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Difficulty with Celestial Heavens AI Summary */}
                <div>
                  <div className="hud-section-header">
                    <span>AI Difficulty</span>
                    <span style={{ color: 'var(--gold-bright)' }}>
                      Score ×{activeDifficultyInfo.scoreMultiplier.toFixed(1)}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
                      gap: 5,
                    }}
                  >
                    {DIFFICULTY_ORDER.map((id) => {
                      const cfg = DIFFICULTY_CONFIGS[id];
                      const active = difficulty === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onMouseEnter={() => setHoveredDifficulty(id)}
                          onMouseLeave={() => setHoveredDifficulty(null)}
                          onClick={() => {
                            onPlayClick?.();
                            setDifficulty(id);
                          }}
                          className={`hud-icon-btn ${active ? 'active' : ''}`}
                          style={{
                            height: 'auto',
                            flexDirection: 'column',
                            padding: '7px 4px',
                            gap: 2,
                          }}
                        >
                          <span style={{ fontSize: '0.73rem', fontWeight: 600 }}>
                            {cfg.label}
                          </span>
                          <span style={{ fontSize: '0.64rem', color: 'var(--text-secondary)' }}>
                            {Math.round(cfg.scoreMultiplier * 100)}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {/* Celestial Heavens AI Tooltip Card */}
                  <div
                    style={{
                      marginTop: 7,
                      padding: '9px 11px',
                      borderRadius: 8,
                      background: 'rgba(212, 175, 55, 0.08)',
                      border: '1px solid rgba(212, 175, 55, 0.25)',
                      fontSize: '0.75rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 4,
                        color: 'var(--gold-bright)',
                        fontWeight: 600,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Info size={13} />
                        Celestial Heavens AI — {activeDifficultyInfo.label} (
                        {activeDifficultyInfo.classicRank})
                      </span>
                    </div>
                    <div style={{ color: 'var(--text-secondary)', marginBottom: 5 }}>
                      {activeDifficultyInfo.description}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '6px 12px',
                        color: 'var(--text-primary)',
                        fontSize: '0.71rem',
                      }}
                    >
                      <span>
                        Build Cadence:{' '}
                        <strong>
                          Every {activeDifficultyInfo.aiBuildCadenceDays}d
                        </strong>
                      </span>
                      <span>
                        Max AI Heroes:{' '}
                        <strong>{activeDifficultyInfo.aiMaxHeroes}</strong>
                      </span>
                      <span>
                        AI Gold Bonus:{' '}
                        <strong>
                          +{formatNumber(activeDifficultyInfo.aiDailyGoldBonus)}/d
                        </strong>
                      </span>
                      <span>
                        Neutrals:{' '}
                        <strong>
                          {Math.round(
                            activeDifficultyInfo.neutralStrengthMultiplier * 100,
                          )}
                          %
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Resource Scarcity (Decoupled) */}
                <div>
                  <div className="hud-section-header">
                    <span>Resource Scarcity (Decoupled)</span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Symmetric for Human &amp; AI
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                      gap: 6,
                    }}
                  >
                    {RESOURCE_SCARCITY_ORDER.map((id) => {
                      const cfg = RESOURCE_SCARCITY_CONFIGS[id];
                      const active = resourceScarcity === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            onPlayClick?.();
                            setResourceScarcity(id);
                          }}
                          className={`hud-icon-btn ${active ? 'active' : ''}`}
                          style={{
                            height: 'auto',
                            flexDirection: 'column',
                            padding: '8px 6px',
                            gap: 2,
                          }}
                        >
                          <span style={{ fontWeight: 600 }}>{cfg.label}</span>
                          <span style={{ fontSize: '0.67rem', color: 'var(--text-secondary)' }}>
                            {formatNumber(cfg.startingResources.gold)} Gold
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div
                    style={{
                      marginTop: 6,
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: '0.72rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <ResourceSvgIcon type="gold" size={13} />
                      {formatNumber(activeScarcityInfo.startingResources.gold)}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <ResourceSvgIcon type="wood" size={13} />
                      {activeScarcityInfo.startingResources.wood}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <ResourceSvgIcon type="ore" size={13} />
                      {activeScarcityInfo.startingResources.ore}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <ResourceSvgIcon type="gems" size={13} />
                      {activeScarcityInfo.startingResources.gems} each rare
                    </span>
                    <span>
                      • Map Density:{' '}
                      {Math.round(activeScarcityInfo.mapResourceDensity * 100)}%
                    </span>
                  </div>
                </div>

                {/* Seed & Toggles */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr auto',
                    gap: 8,
                    alignItems: 'end',
                  }}
                >
                  <div>
                    <div className="hud-section-header">
                      <span>Map Seed</span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="number"
                        className="homm-input"
                        style={{ flex: 1 }}
                        value={seed}
                        onChange={(e) => setSeed(Number(e.target.value) || 1)}
                      />
                      <RichTooltip content="Generate a fresh deterministic map seed">
                        <button
                          type="button"
                          className="hud-icon-btn"
                          onClick={() => {
                            onPlayClick?.();
                            setSeed(randomSeed());
                          }}
                        >
                          <Dices size={15} />
                          Roll
                        </button>
                      </RichTooltip>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <RichTooltip content="Include Subterranean cavern layer connected by gates">
                      <button
                        type="button"
                        className={`hud-icon-btn ${hasUnderground ? 'active' : ''}`}
                        onClick={() => {
                          onPlayClick?.();
                          setHasUnderground((v) => !v);
                        }}
                      >
                        <Layers size={14} />
                        Underground
                      </button>
                    </RichTooltip>
                    <RichTooltip content="Enable winning by excavating & constructing the Grail Monument">
                      <button
                        type="button"
                        className={`hud-icon-btn ${grailVictoryEnabled ? 'active' : ''}`}
                        onClick={() => {
                          onPlayClick?.();
                          setGrailVictoryEnabled((v) => !v);
                        }}
                      >
                        <Sparkles size={14} />
                        Grail
                      </button>
                    </RichTooltip>
                  </div>
                </div>
              </div>

              {/* Right Column: Players, Hotseat, Factions & Colors */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div className="hud-section-header" style={{ marginBottom: 0 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Users size={13} />
                      Players ({playerCount})
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {[2, 3, 4, 6, 8].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        className={`hud-icon-btn ${playerCount === cnt ? 'active' : ''}`}
                        style={{ height: 26, padding: '0 8px', fontSize: '0.72rem' }}
                        onClick={() => {
                          onPlayClick?.();
                          handlePlayerCountChange(cnt);
                        }}
                      >
                        {cnt}P
                      </button>
                    ))}
                  </div>
                </div>

                {humanCount > 1 && (
                  <div
                    style={{
                      padding: '6px 10px',
                      borderRadius: 7,
                      background: 'rgba(56, 189, 248, 0.1)',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      fontSize: '0.74rem',
                      color: '#bae6fd',
                    }}
                  >
                    Hotseat Mode active ({humanCount} human commanders) — turn
                    handoff screen will conceal the map between players.
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    maxHeight: 330,
                    overflowY: 'auto',
                    paddingRight: 2,
                  }}
                >
                  {players.map((p, idx) => {
                    const colorHex = PLAYER_COLOR_HEX[p.color];
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '28px minmax(0, 1fr) 74px 106px 70px',
                          gap: 6,
                          alignItems: 'center',
                          padding: '6px 8px',
                          borderRadius: 8,
                          background: 'rgba(255,255,255,0.035)',
                          border: `1px solid ${colorHex.primary}55`,
                        }}
                      >
                        <FactionCrestSvg faction={p.faction} size={24} />
                        <input
                          type="text"
                          className="homm-input"
                          style={{ padding: '4px 7px', fontSize: '0.78rem' }}
                          value={p.name}
                          maxLength={22}
                          onChange={(e) =>
                            updatePlayer(idx, { name: e.target.value })
                          }
                        />
                        <button
                          type="button"
                          className={`hud-icon-btn ${p.type === 'human' ? 'active' : ''}`}
                          style={{ height: 28, fontSize: '0.72rem' }}
                          onClick={() => {
                            onPlayClick?.();
                            updatePlayer(idx, {
                              type: p.type === 'human' ? 'ai' : 'human',
                            });
                          }}
                        >
                          {p.type === 'human' ? 'Human' : 'AI'}
                        </button>
                        <select
                          className="homm-select"
                          style={{ padding: '4px 6px', fontSize: '0.76rem' }}
                          value={p.faction}
                          onChange={(e) =>
                            updatePlayer(idx, {
                              faction: e.target.value as FactionId,
                            })
                          }
                        >
                          {FACTIONS.map((f) => (
                            <option key={f} value={f}>
                              {FACTION_META[f].name}
                            </option>
                          ))}
                        </select>
                        <select
                          className="homm-select"
                          style={{
                            padding: '4px 5px',
                            fontSize: '0.74rem',
                            borderColor: colorHex.primary,
                          }}
                          value={p.color}
                          onChange={(e) =>
                            updatePlayer(idx, {
                              color: e.target.value as PlayerColor,
                            })
                          }
                        >
                          {PLAYER_COLORS.map((c) => (
                            <option key={c} value={c}>
                              {PLAYER_COLOR_HEX[c].label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    marginTop: 'auto',
                    padding: '9px 11px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.07)',
                    fontSize: '0.74rem',
                    color: 'var(--text-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Shield size={15} color="#d4af37" />
                  <span>
                    Every starting zone receives mirrored mines, dwellings,
                    and balanced guard values verified by BFS connectivity.
                  </span>
                </div>
              </div>
            </div>

            <div className="homm-modal-footer">
              <button
                type="button"
                className="homm-btn"
                onClick={() => {
                  onPlayClick?.();
                  setView('landing');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="homm-btn homm-btn-primary"
                onClick={handleLaunchRmg}
              >
                <Swords size={15} />
                Generate &amp; Begin Campaign
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
