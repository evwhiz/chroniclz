import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAward,
  IconCloseRune,
  IconCoins,
  IconCrown,
  IconDownload,
  IconFolderOpen,
  IconGrid,
  IconKeyboard,
  IconLogOut,
  IconMapScroll,
  IconPlayCrest,
  IconSave,
  IconSkull,
  IconSoundOff,
  IconSoundOn,
  IconSparkleStar,
  IconTrash,
  IconTrophyChalice,
  IconUpload,
  IconUsers,
} from './FantasyIcons';
import {
  DIFFICULTY_CONFIGS,
  getFactionMeta,
  MAP_SIZE_CONFIGS,
  MINE_DAILY_YIELD,
  PLAYER_COLOR_HEX,
  RESOURCE_META,
  RESOURCE_SCARCITY_CONFIGS,
  RESOURCE_TYPES,
  type AdventureObject,
  type ArtifactDefinition,
  type ArtifactId,
  type AudioSettings,
  type CreatureDefinition,
  type CreatureId,
  type GameState,
  type GameVictoryState,
  type HallOfFameEntry,
  type HeroState,
  type LevelUpChoice,
  type MapTile,
  type PlayerState,
  type SaveSlotMeta,
  type SecondarySkillDefinition,
  type SecondarySkillId,
  type TerrainType,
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
  getMonsterQuantityTier,
  getTownTierSummary,
  humanizeId,
  type UiAssetResolver,
} from './uiHelpers';
import {
  AbilityBadgesRow,
  GuardedByWarningBadge,
  MoveCostBadge,
  StatBaseModValue,
  ThreatBadge,
  VisitStatusBadge,
  type GuardedByInfo,
  type ObjectVisitStatusInfo,
} from './RichTooltip';
import {
  computeEnemyStackDamageRange,
  computeHeroArmyDamageRange,
  type MoveCostPreview,
  type ThreatAssessment,
} from './hudLogic';
import {
  GRAPHICS_QUALITY_DESCRIPTIONS,
  GRAPHICS_QUALITY_LABELS,
  type GraphicsQuality,
} from '../renderer/graphicsQuality';

// -----------------------------------------------------------------------------
// 1. Pause Menu Modal
// -----------------------------------------------------------------------------

export interface PauseMenuModalProps {
  audioSettings: AudioSettings;
  graphicsQuality?: GraphicsQuality;
  onUpdateGraphicsQuality?: (quality: GraphicsQuality) => void;
  showGrid?: boolean;
  onToggleGrid?: () => void;
  onlineInfo?: { role: 'host' | 'guest'; roomCode: string } | null;
  canLoad?: boolean;
  onUpdateAudio: (partial: Partial<AudioSettings>) => void;
  onResume: () => void;
  onOpenSave: () => void;
  onOpenLoad: () => void;
  onOpenHallOfFame: () => void;
  onReturnToMenu: () => void;
}

const HOTKEY_REFERENCE: Array<[string, string]> = [
  ['E', 'End Turn'],
  ['N', 'Next Action (Unmoved Hero / Unbuilt Town)'],
  ['H', 'Next Hero'],
  ['T', 'Next Town'],
  ['M', 'Move Hero Along Path'],
  ['C', 'Open Spellbook'],
  ['U', 'Toggle Surface / Underground'],
  ['G', 'Toggle Map Tile Grid'],
  ['K', 'Kingdom Overview'],
  ['V', 'Obelisk Puzzle Map'],
  ['D', 'Dig for Grail (Adv) / Defend (Combat)'],
  ['W', 'Wait Unit Turn (Combat)'],
  ['Q', 'Toggle Auto-Combat'],
  ['Space', 'Revisit Tile / Confirm'],
  ['Arrows / WASD', 'Pan Adventure Map'],
  ['Right-Click / Hold', 'Inspect Tile / Hero / Monster / Town'],
  ['P / Esc', 'Pause Menu / Close Window'],
];

export const PauseMenuModal: React.FC<PauseMenuModalProps> = ({
  audioSettings,
  graphicsQuality = 'high',
  onUpdateGraphicsQuality,
  showGrid = false,
  onToggleGrid,
  onlineInfo,
  canLoad = true,
  onUpdateAudio,
  onResume,
  onOpenSave,
  onOpenLoad,
  onOpenHallOfFame,
  onReturnToMenu,
}) => {
  const [showHotkeys, setShowHotkeys] = useState(false);

  return (
    <div className="homm-modal-backdrop" onClick={onResume}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: showHotkeys ? 560 : 420, maxWidth: '94vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <IconSparkleStar size={17} color="#f7dc84" />
            <h2 style={{ fontSize: '1.1rem' }}>Chroniclz — Paused</h2>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onResume}>
            <IconCloseRune size={15} />
          </button>
        </div>

        <div className="homm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!showHotkeys ? (
            <>
              {onlineInfo && (
                <div
                  style={{
                    padding: '6px 10px',
                    borderRadius: 7,
                    background: 'rgba(14, 165, 233, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    fontSize: '0.75rem',
                    color: '#bae6fd',
                    textAlign: 'center',
                  }}
                >
                  Online {onlineInfo.role === 'host' ? 'Host' : 'Guest'} · Room{' '}
                  <strong>{onlineInfo.roomCode}</strong>
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  className="homm-btn homm-btn-primary"
                  onClick={onResume}
                >
                  <IconPlayCrest size={14} fill="currentColor" />
                  Resume Campaign
                </button>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    className="homm-btn"
                    disabled={onlineInfo?.role === 'guest'}
                    onClick={onOpenSave}
                  >
                    <IconSave size={14} />
                    {onlineInfo?.role === 'host' ? 'Save Match' : 'Save Game'}
                  </button>
                  <button
                    type="button"
                    className="homm-btn"
                    disabled={!canLoad || onlineInfo?.role === 'guest'}
                    onClick={onOpenLoad}
                  >
                    <IconFolderOpen size={14} />
                    Load Game
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    className="homm-btn"
                    onClick={() => setShowHotkeys(true)}
                  >
                    <IconKeyboard size={14} />
                    Hotkeys
                  </button>
                  <button type="button" className="homm-btn" onClick={onOpenHallOfFame}>
                    <IconTrophyChalice size={14} />
                    Hall of Fame
                  </button>
                </div>
                {onToggleGrid && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 11px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(212, 175, 55, 0.2)',
                      fontSize: '0.78rem',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
                      <IconGrid size={14} color="#f7dc84" />
                      Adventure Map Surface (G)
                    </span>
                    <button
                      type="button"
                      className={`hud-icon-btn ${showGrid ? 'active' : ''}`}
                      style={{ height: 26, padding: '0 10px', fontSize: '0.73rem' }}
                      onClick={onToggleGrid}
                    >
                      {showGrid ? 'Grid Overlay' : 'Smooth Terrain'}
                    </button>
                  </div>
                )}
              </div>

              {/* Audio Mixer */}
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 9,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(212, 175, 55, 0.2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="font-display" style={{ fontSize: '0.8rem', color: 'var(--gold-bright)' }}>
                    Audio Settings
                  </span>
                  <button
                    type="button"
                    className="hud-icon-btn"
                    style={{ height: 24, fontSize: '0.72rem' }}
                    onClick={() => onUpdateAudio({ muted: !audioSettings.muted })}
                  >
                    {audioSettings.muted ? <IconSoundOff size={13} /> : <IconSoundOn size={13} />}
                    {audioSettings.muted ? 'Muted' : 'Active'}
                  </button>
                </div>
                {(
                  [
                    ['Master Volume', 'masterVolume'],
                    ['Music Volume', 'musicVolume'],
                    ['SFX Volume', 'sfxVolume'],
                  ] as const
                ).map(([label, key]) => (
                  <label
                    key={key}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                      fontSize: '0.74rem',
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

              {onUpdateGraphicsQuality && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(212, 175, 55, 0.2)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <span className="font-display" style={{ fontSize: '0.8rem', color: 'var(--gold-bright)' }}>
                    Graphics &amp; Performance
                  </span>
                  <div
                    role="group"
                    aria-label="Graphics Quality"
                    style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}
                  >
                    {(['high', 'balanced', 'performance'] as const).map((preset) => {
                      const active = graphicsQuality === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          className={`hud-icon-btn ${active ? 'active' : ''}`}
                          aria-pressed={active}
                          onClick={() => onUpdateGraphicsQuality(preset)}
                          style={{
                            justifyContent: 'center',
                            minHeight: 34,
                            fontSize: '0.73rem',
                            fontWeight: active ? 700 : 500,
                          }}
                        >
                          {GRAPHICS_QUALITY_LABELS[preset]}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                    {GRAPHICS_QUALITY_DESCRIPTIONS[graphicsQuality]}
                  </div>
                </div>
              )}

              <button
                type="button"
                className="homm-btn homm-btn-danger"
                onClick={onReturnToMenu}
              >
                <IconLogOut size={14} />
                Return to Start Screen
              </button>
            </>
          ) : (
            <>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 6,
                }}
              >
                {HOTKEY_REFERENCE.map(([key, desc]) => (
                  <div
                    key={key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '6px 9px',
                      borderRadius: 7,
                      background: 'rgba(255,255,255,0.035)',
                      border: '1px solid rgba(255,255,255,0.07)',
                      fontSize: '0.74rem',
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{desc}</span>
                    <kbd
                      style={{
                        padding: '2px 6px',
                        borderRadius: 4,
                        background: 'rgba(212, 175, 55, 0.16)',
                        border: '1px solid rgba(212, 175, 55, 0.35)',
                        color: 'var(--gold-bright)',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {key}
                    </kbd>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="homm-btn"
                onClick={() => setShowHotkeys(false)}
              >
                Back to Pause Menu
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 2. Save / Load Modal (IndexedDB + JSON Export/Import)
// -----------------------------------------------------------------------------

export interface SaveLoadModalProps {
  mode: 'save' | 'load';
  slots: SaveSlotMeta[];
  canSave: boolean;
  onSaveSlot: (slotName: string) => void;
  onLoadSlot: (slotId: string) => void;
  onDeleteSlot: (slotId: string) => void;
  onExportJson: () => void;
  onImportJson: (jsonText: string) => void;
  onClose: () => void;
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({
  mode,
  slots,
  canSave,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onExportJson,
  onImportJson,
  onClose,
}) => {
  const [slotName, setSlotName] = useState(
    () => `Chroniclz ${new Date().toLocaleDateString()}`,
  );
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        setImportError(null);
        onImportJson(text);
      } catch {
        setImportError('Could not read save file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="homm-modal-backdrop" onClick={onClose}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 640, maxWidth: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            {mode === 'save' ? (
              <IconSave size={18} color="#f7dc84" />
            ) : (
              <IconFolderOpen size={18} color="#f7dc84" />
            )}
            <h2 style={{ fontSize: '1.08rem' }}>
              {mode === 'save' ? 'Save Campaign' : 'Load Campaign'}
            </h2>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose}>
            <IconCloseRune size={15} />
          </button>
        </div>

        <div className="homm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {mode === 'save' && canSave && (
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="homm-input"
                style={{ flex: 1 }}
                placeholder="Enter save slot name…"
                value={slotName}
                onChange={(e) => setSlotName(e.target.value)}
              />
              <button
                type="button"
                className="homm-btn homm-btn-primary"
                disabled={!slotName.trim()}
                onClick={() => onSaveSlot(slotName.trim())}
              >
                <IconSave size={14} />
                Save
              </button>
            </div>
          )}

          {importError && (
            <div
              style={{
                padding: '7px 10px',
                borderRadius: 7,
                background: 'rgba(239, 68, 68, 0.14)',
                border: '1px solid rgba(239, 68, 68, 0.45)',
                color: '#fecaca',
                fontSize: '0.78rem',
              }}
            >
              {importError}
            </div>
          )}

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
              maxHeight: 340,
              overflowY: 'auto',
            }}
          >
            {slots.length === 0 ? (
              <div
                style={{
                  padding: 28,
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  border: '1px dashed rgba(255,255,255,0.1)',
                  borderRadius: 9,
                }}
              >
                No saved campaigns found in browser storage.
              </div>
            ) : (
              slots.map((slot) => {
                const colorHex = PLAYER_COLOR_HEX[slot.currentPlayerColor];
                return (
                  <div
                    key={slot.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '9px 12px',
                      borderRadius: 9,
                      background: 'rgba(255,255,255,0.035)',
                      border: `1px solid ${colorHex.primary}44`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <FactionCrestSvg faction={slot.currentPlayerFaction} size={28} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong
                            style={{
                              color: 'var(--text-parchment)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {slot.name}
                          </strong>
                          {slot.isAutoSave && (
                            <span
                              className="pill-badge"
                              style={{
                                background: 'rgba(56, 189, 248, 0.18)',
                                color: '#7dd3fc',
                              }}
                            >
                              Autosave
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                          {slot.currentPlayerName} · M{slot.date.month} W{slot.date.week} D
                          {slot.date.day} · {DIFFICULTY_CONFIGS[slot.difficulty].label} ·{' '}
                          {MAP_SIZE_CONFIGS[slot.mapSize].shortLabel}
                        </div>
                        <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>
                          Saved {new Date(slot.savedAt).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="homm-btn homm-btn-primary"
                        style={{ padding: '5px 11px', fontSize: '0.72rem' }}
                        onClick={() => onLoadSlot(slot.id)}
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        className="hud-icon-btn"
                        style={{ color: '#fca5a5' }}
                        title="Delete Save"
                        onClick={() => onDeleteSlot(slot.id)}
                      >
                        <IconTrash size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="homm-modal-footer" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {canSave && (
              <button type="button" className="homm-btn" onClick={onExportJson}>
                <IconDownload size={14} />
                Export JSON
              </button>
            )}
            <button
              type="button"
              className="homm-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <IconUpload size={14} />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </div>
          <button type="button" className="homm-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 3. Hall of Fame Modal
// -----------------------------------------------------------------------------

export interface HallOfFameModalProps {
  entries: HallOfFameEntry[];
  assets?: UiAssetResolver;
  onClose: () => void;
}

export const HallOfFameModal: React.FC<HallOfFameModalProps> = ({
  entries,
  assets,
  onClose,
}) => {
  return (
    <div className="homm-modal-backdrop" onClick={onClose}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 820, maxWidth: '96vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <IconTrophyChalice size={20} color="#f7dc84" />
            <div>
              <h2 style={{ fontSize: '1.12rem' }}>Chroniclz — Hall of Fame</h2>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Legendary Commanders, High Scores &amp; Creature Ranks
              </div>
            </div>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose}>
            <IconCloseRune size={15} />
          </button>
        </div>

        <div className="homm-modal-body">
          {entries.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
              No victorious commanders recorded yet. Conquer your rivals or erect
              the Grail to claim your place in history!
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.8rem',
                }}
              >
                <thead>
                  <tr
                    style={{
                      borderBottom: '1px solid rgba(212, 175, 55, 0.3)',
                      color: 'var(--gold-primary)',
                      textAlign: 'left',
                      fontFamily: 'var(--font-display)',
                      fontSize: '0.72rem',
                      textTransform: 'uppercase',
                    }}
                  >
                    <th style={{ padding: '8px 6px' }}>#</th>
                    <th style={{ padding: '8px 6px' }}>Rank</th>
                    <th style={{ padding: '8px 6px' }}>Score</th>
                    <th style={{ padding: '8px 6px' }}>Player</th>
                    <th style={{ padding: '8px 6px' }}>Victory</th>
                    <th style={{ padding: '8px 6px' }}>Size</th>
                    <th style={{ padding: '8px 6px' }}>Difficulty</th>
                    <th style={{ padding: '8px 6px' }}>Scarcity</th>
                    <th style={{ padding: '8px 6px' }}>Days</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      style={{
                        borderBottom: '1px solid rgba(255,255,255,0.06)',
                        background:
                          idx === 0 ? 'rgba(247, 220, 132, 0.06)' : 'transparent',
                      }}
                    >
                      <td style={{ padding: '8px 6px', fontWeight: 700, color: 'var(--gold-bright)' }}>
                        {idx + 1}
                      </td>
                      <td style={{ padding: '8px 6px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <SafePortraitImg
                            src={assets?.getCreaturePortraitUrl?.(entry.rankCreatureId)}
                            alt={entry.rankTitle}
                            size={28}
                          />
                          <span style={{ fontWeight: 600, color: 'var(--text-parchment)' }}>
                            {entry.rankTitle}
                          </span>
                        </div>
                      </td>
                      <td
                        className="font-display"
                        style={{
                          padding: '8px 6px',
                          fontWeight: 700,
                          color: 'var(--gold-bright)',
                          fontSize: '0.92rem',
                        }}
                      >
                        {entry.finalScore}
                      </td>
                      <td style={{ padding: '8px 6px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <FactionCrestSvg faction={entry.faction} size={18} />
                          <span>{entry.playerName}</span>
                        </div>
                      </td>
                      <td style={{ padding: '8px 6px', color: 'var(--text-secondary)' }}>
                        {entry.victoryReason === 'grail' ? '★ Grail' : 'Conquest'}
                      </td>
                      <td style={{ padding: '8px 6px' }}>
                        {MAP_SIZE_CONFIGS[entry.mapSize].shortLabel}
                      </td>
                      <td style={{ padding: '8px 6px' }}>
                        {DIFFICULTY_CONFIGS[entry.difficulty].label}
                      </td>
                      <td style={{ padding: '8px 6px' }}>
                        {RESOURCE_SCARCITY_CONFIGS[entry.resourceScarcity].label}
                      </td>
                      <td style={{ padding: '8px 6px', fontVariantNumeric: 'tabular-nums' }}>
                        {entry.days}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="homm-modal-footer">
          <button type="button" className="homm-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 4. Level-Up Modal
// -----------------------------------------------------------------------------

export interface LevelUpModalProps {
  hero: HeroState;
  choice: LevelUpChoice;
  skillsById: Record<SecondarySkillId, SecondarySkillDefinition>;
  assets?: UiAssetResolver;
  onSelectSkill: (skillId: SecondarySkillId) => void;
}

export const LevelUpModal: React.FC<LevelUpModalProps> = ({
  hero,
  choice,
  skillsById,
  assets,
  onSelectSkill,
}) => {
  return (
    <div className="homm-modal-backdrop">
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 520, maxWidth: '94vw' }}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <IconAward size={22} color="#f7dc84" />
            <div>
              <h2 style={{ fontSize: '1.12rem' }}>
                {hero.name} reached Level {choice.newLevel}!
              </h2>
              <div style={{ fontSize: '0.76rem', color: '#4ade80' }}>
                Primary Stat Increased: +1 {humanizeId(choice.primaryStatIncreased)}
              </div>
            </div>
          </div>
        </div>

        <div className="homm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <SafePortraitImg
              src={assets?.getHeroPortraitUrl?.(hero.templateId, hero.faction)}
              alt={hero.name}
              size={58}
              accent={getFactionMeta(hero.faction).accentHex}
              rounded={10}
            />
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Through battlefield experience and exploration, {hero.name} has grown
              stronger. Choose one secondary skill to master:
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                choice.skillOptions.length > 1 ? '1fr 1fr' : '1fr',
              gap: 10,
            }}
          >
            {choice.skillOptions.map((opt) => {
              const def = skillsById[opt.skillId];
              return (
                <button
                  key={opt.skillId}
                  type="button"
                  onClick={() => onSelectSkill(opt.skillId)}
                  style={{
                    padding: '14px 12px',
                    borderRadius: 10,
                    background: 'rgba(212, 175, 55, 0.08)',
                    border: '1px solid rgba(247, 220, 132, 0.4)',
                    textAlign: 'left',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    transition: 'all 140ms ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <SafePortraitImg
                      src={assets?.getSecondarySkillIconUrl?.(opt.skillId, opt.nextLevel)}
                      alt={def?.name ?? opt.skillId}
                      size={42}
                      accent="#f7dc84"
                      rounded={7}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong className="font-display" style={{ color: 'var(--gold-bright)', fontSize: '0.9rem', display: 'block' }}>
                        {def?.name ?? humanizeId(opt.skillId)}
                      </strong>
                      <span
                        className="pill-badge"
                        style={{
                          background: 'rgba(212, 175, 55, 0.2)',
                          color: '#f7dc84',
                          textTransform: 'uppercase',
                          marginTop: 3,
                        }}
                      >
                        {opt.nextLevel}
                      </span>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.77rem', color: 'var(--text-primary)' }}>
                    {def?.descriptions[opt.nextLevel] ?? 'Improves hero prowess.'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 5. Treasure Chest Modal (Gold vs XP)
// -----------------------------------------------------------------------------

export interface TreasureChestModalProps {
  heroName: string;
  goldAmount: number;
  xpAmount: number;
  onChoose: (choice: 'gold' | 'xp') => void;
}

export const TreasureChestModal: React.FC<TreasureChestModalProps> = ({
  heroName,
  goldAmount,
  xpAmount,
  onChoose,
}) => {
  return (
    <div className="homm-modal-backdrop">
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 460, maxWidth: '94vw' }}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <IconCoins size={20} color="#f7dc84" />
            <h2 style={{ fontSize: '1.08rem' }}>Treasure Chest Discovered</h2>
          </div>
        </div>
        <div className="homm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            <strong>{heroName}</strong> uncovers an ancient chest overflowing with
            gold coins. Claim the treasure for your kingdom&apos;s coffers, or
            distribute it to the peasants for experience?
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button
              type="button"
              className="homm-btn homm-btn-primary"
              style={{ flexDirection: 'column', padding: '14px 12px', gap: 6 }}
              onClick={() => onChoose('gold')}
            >
              <ResourceSvgIcon type="gold" size={24} />
              <span>+{formatNumber(goldAmount)} Gold</span>
            </button>
            <button
              type="button"
              className="homm-btn"
              style={{ flexDirection: 'column', padding: '14px 12px', gap: 6 }}
              onClick={() => onChoose('xp')}
            >
              <IconSparkleStar size={24} color="#60a5fa" />
              <span>+{formatNumber(xpAmount)} Experience</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 6. Obelisk Puzzle Map Modal
// -----------------------------------------------------------------------------

export interface ObeliskPuzzleModalProps {
  state: GameState;
  player: PlayerState;
  previousVisited?: number | null;
  discoveryMessage?: string | null;
  onClose: () => void;
}

const TERRAIN_PUZZLE_COLOR: Record<TerrainType, string> = {
  grass: '#3f7d3a',
  dirt: '#6b4f35',
  sand: '#c9aa63',
  snow: '#cbd5e1',
  swamp: '#3a5743',
  rough: '#7d6b52',
  lava: '#8f2d1b',
  subterranean: '#3a3347',
  water: '#1d4f8a',
  rock: '#24262f',
};

export const ObeliskPuzzleModal: React.FC<ObeliskPuzzleModalProps> = ({
  state,
  player,
  previousVisited = null,
  discoveryMessage = null,
  onClose,
}) => {
  const totalObelisks = Math.max(1, state.map.totalObelisks);
  const visited = Math.min(totalObelisks, player.obelisksVisited);
  const totalPieces = 24;
  const revealedPieces = Math.round((visited / totalObelisks) * totalPieces);
  const prevVisitedClamped =
    previousVisited !== null && previousVisited !== undefined
      ? Math.max(0, Math.min(totalObelisks, previousVisited))
      : null;
  const prevRevealedPieces =
    prevVisitedClamped !== null
      ? Math.round((prevVisitedClamped / totalObelisks) * totalPieces)
      : revealedPieces;

  // Build deterministic shuffle order of puzzle piece indices so center is revealed last
  const pieceOrder = useMemo(() => {
    const indices = Array.from({ length: totalPieces }, (_, i) => i);
    // Keep center pieces (9, 10, 13, 14) near the end so Grail X appears as progress grows
    const center = new Set([9, 10, 13, 14]);
    const outer = indices.filter((i) => !center.has(i));
    const inner = indices.filter((i) => center.has(i));
    return [...outer, ...inner];
  }, []);

  const newlyRevealedOrder = useMemo(() => {
    if (prevVisitedClamped === null || revealedPieces <= prevRevealedPieces) {
      return [] as number[];
    }
    return pieceOrder.slice(prevRevealedPieces, revealedPieces);
  }, [pieceOrder, prevRevealedPieces, prevVisitedClamped, revealedPieces]);

  const newlyRevealedDelayMap = useMemo(() => {
    const map = new Map<number, number>();
    newlyRevealedOrder.forEach((pieceIdx, orderIdx) => {
      map.set(pieceIdx, orderIdx * 110);
    });
    return map;
  }, [newlyRevealedOrder]);

  const [revealStarted, setRevealStarted] = useState(
    () => newlyRevealedOrder.length === 0,
  );

  useEffect(() => {
    if (newlyRevealedOrder.length === 0) {
      setRevealStarted(true);
      return;
    }
    setRevealStarted(false);
    const timer = window.setTimeout(() => {
      setRevealStarted(true);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [newlyRevealedOrder, visited]);

  const revealedSet = useMemo(
    () => new Set(pieceOrder.slice(0, revealedPieces)),
    [pieceOrder, revealedPieces],
  );

  const grail = state.map.grail.coord;
  const layerTiles = state.map.layers[grail.layer] ?? state.map.layers[0];
  const viewHalfW = 6;
  const viewHalfH = 4;

  return (
    <div className="homm-modal-backdrop" onClick={onClose}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 620, maxWidth: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <IconMapScroll size={19} color="#f7dc84" />
            <div>
              <h2 style={{ fontSize: '1.08rem' }}>Obelisk Puzzle Map</h2>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Obelisks Visited: <strong style={{ color: 'var(--gold-bright)' }}>{visited} / {totalObelisks}</strong>{' '}
                · Grail Layer: {grail.layer === 0 ? 'Surface' : 'Underground'}
              </div>
            </div>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose}>
            <IconCloseRune size={15} />
          </button>
        </div>

        <div className="homm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {discoveryMessage && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                background: 'linear-gradient(90deg, rgba(212, 175, 55, 0.22), rgba(245, 158, 11, 0.12))',
                border: '1px solid rgba(247, 220, 132, 0.45)',
                color: '#fef08a',
                fontSize: '0.82rem',
                fontWeight: 600,
                textAlign: 'center',
                animation: 'obeliskBannerPulse 360ms ease both',
              }}
            >
              {discoveryMessage}
            </div>
          )}

          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '3 / 2',
              borderRadius: 10,
              overflow: 'hidden',
              border: '2px solid rgba(212, 175, 55, 0.45)',
              background: '#0c0f1a',
            }}
          >
            {/* Underlying Grail Region Terrain Grid */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                gridTemplateColumns: `repeat(${viewHalfW * 2 + 1}, 1fr)`,
                gridTemplateRows: `repeat(${viewHalfH * 2 + 1}, 1fr)`,
              }}
            >
              {Array.from({ length: viewHalfH * 2 + 1 }).map((_, dy) =>
                Array.from({ length: viewHalfW * 2 + 1 }).map((__, dx) => {
                  const tx = grail.x - viewHalfW + dx;
                  const ty = grail.y - viewHalfH + dy;
                  const tile = layerTiles?.[ty]?.[tx];
                  const isCenter = dx === viewHalfW && dy === viewHalfH;
                  return (
                    <div
                      key={`${dx}-${dy}`}
                      style={{
                        background: tile
                          ? TERRAIN_PUZZLE_COLOR[tile.terrain]
                          : '#111420',
                        border: '1px solid rgba(0,0,0,0.12)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        position: 'relative',
                      }}
                    >
                      {tile?.road && tile.road !== 'none' && (
                        <span
                          style={{
                            width: '45%',
                            height: '45%',
                            borderRadius: '50%',
                            background: 'rgba(226, 200, 150, 0.55)',
                          }}
                        />
                      )}
                      {isCenter && (
                        <span
                          style={{
                            fontWeight: 900,
                            fontSize: '1.1rem',
                            color: '#fef08a',
                            textShadow: '0 0 8px #000, 0 0 12px #f59e0b',
                          }}
                        >
                          ✕
                        </span>
                      )}
                    </div>
                  );
                }),
              )}
            </div>

            {/* Shrouded Puzzle Tile Overlay (6 x 4 = 24 pieces) */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                gridTemplateColumns: 'repeat(6, 1fr)',
                gridTemplateRows: 'repeat(4, 1fr)',
              }}
            >
              {Array.from({ length: totalPieces }).map((_, idx) => {
                const isRevealed = revealedSet.has(idx);
                const delayMs = newlyRevealedDelayMap.get(idx);
                const isNewlyRevealed = delayMs !== undefined;
                const showShroud = !isRevealed || (isNewlyRevealed && !revealStarted);
                const animateDissolve = isNewlyRevealed && revealStarted;

                return (
                  <div
                    key={idx}
                    className={animateDissolve ? 'obelisk-piece-revealing' : undefined}
                    style={{
                      background:
                        showShroud || animateDissolve
                          ? 'linear-gradient(135deg, rgba(22, 26, 42, 0.96), rgba(11, 14, 24, 0.98))'
                          : 'transparent',
                      border:
                        showShroud || animateDissolve
                          ? '1px solid rgba(212, 175, 55, 0.28)'
                          : '1px solid rgba(255,255,255,0.04)',
                      animationDelay: animateDissolve ? `${delayMs}ms` : undefined,
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
            {state.map.grail.found
              ? 'The Grail has already been unearthed!'
              : visited === 0
                ? 'Visit Obelisks across the realm to lift pieces of the shroud and pinpoint the Grail.'
                : 'Send a hero with full movement points to the marked X and press D (Dig) to unearth the Grail.'}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <button
              type="button"
              className="homm-btn-primary"
              style={{ minWidth: 136 }}
              onClick={onClose}
            >
              Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 7. Kingdom Overview Modal
// -----------------------------------------------------------------------------

export interface KingdomOverviewModalProps {
  state: GameState;
  player: PlayerState;
  artifactsById?: Record<ArtifactId, ArtifactDefinition>;
  assets?: UiAssetResolver;
  onSelectHero: (heroId: string) => void;
  onOpenTown: (townId: string) => void;
  onClose: () => void;
}

export const KingdomOverviewModal: React.FC<KingdomOverviewModalProps> = ({
  state,
  player,
  artifactsById,
  assets,
  onSelectHero,
  onOpenTown,
  onClose,
}) => {
  const dailyIncome = computePlayerDailyIncome(state, player.id, artifactsById);

  const ownedMines: Record<string, number> = {};
  for (const obj of Object.values(state.map.objects)) {
    if (obj.type === 'mine' && obj.ownerId === player.id && obj.data.resourceType) {
      ownedMines[obj.data.resourceType] = (ownedMines[obj.data.resourceType] ?? 0) + 1;
    }
  }

  const towns = player.townIds
    .map((id) => state.towns[id])
    .filter((t): t is TownState => Boolean(t));
  const heroes = player.heroIds
    .map((id) => state.heroes[id])
    .filter((h): h is HeroState => Boolean(h && h.alive));

  return (
    <div className="homm-modal-backdrop" onClick={onClose}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 780, maxWidth: '96vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <IconCrown size={20} color="#f7dc84" />
            <div>
              <h2 style={{ fontSize: '1.1rem' }}>
                Kingdom of {player.name}
              </h2>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Month {state.date.month}, Week {state.date.week}, Day {state.date.day} ·{' '}
                {towns.length} Towns · {heroes.length} Heroes
              </div>
            </div>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose}>
            <IconCloseRune size={15} />
          </button>
        </div>

        <div className="homm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Daily Income & Mines Summary */}
          <div>
            <div className="hud-section-header">
              <span>Treasury, Mines &amp; Daily Income</span>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                gap: 6,
              }}
            >
              {RESOURCE_TYPES.map((res) => (
                <div
                  key={res}
                  style={{
                    padding: '8px 6px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.035)',
                    border: '1px solid rgba(212, 175, 55, 0.2)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <ResourceSvgIcon type={res} size={18} />
                  <span style={{ fontSize: '0.67rem', color: 'var(--text-secondary)' }}>
                    {RESOURCE_META[res].label}
                  </span>
                  <strong style={{ fontSize: '0.84rem', color: 'var(--text-parchment)' }}>
                    {formatNumber(player.resources[res] ?? 0)}
                  </strong>
                  <span style={{ fontSize: '0.68rem', color: '#4ade80' }}>
                    +{formatNumber(dailyIncome[res] ?? 0)}/d
                  </span>
                  <span style={{ fontSize: '0.63rem', color: 'var(--text-muted)' }}>
                    {ownedMines[res] ?? 0} mines
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Towns & Heroes Columns */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <div className="hud-section-header">
                <span>Towns ({towns.length})</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {towns.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="hud-roster-card"
                    onClick={() => {
                      onClose();
                      onOpenTown(t.id);
                    }}
                  >
                    <FactionCrestSvg faction={t.faction} size={26} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-parchment)' }}>
                        {t.name}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        {t.buildings.length} structures ·{' '}
                        {t.builtToday ? 'Built today' : 'Build ready'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="hud-section-header">
                <span>Heroes ({heroes.length})</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {heroes.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className="hud-roster-card"
                    onClick={() => {
                      onClose();
                      onSelectHero(h.id);
                    }}
                  >
                    <SafePortraitImg
                      src={assets?.getHeroPortraitUrl?.(h.templateId, h.faction)}
                      alt={h.name}
                      size={32}
                      accent={getFactionMeta(h.faction).accentHex}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-parchment)' }}>
                        {h.name} (Lv.{h.level})
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        A:{h.stats.attack} D:{h.stats.defense} P:{h.stats.power} K:
                        {h.stats.knowledge} · Move {Math.round(h.movement)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 8. Hotseat Turn Handoff Modal
// -----------------------------------------------------------------------------

export interface HotseatHandoffModalProps {
  player: PlayerState;
  date: GameState['date'];
  reason?: 'turn' | 'defend_combat';
  attackerLabel?: string;
  showTeamBadge?: boolean;
  onBeginTurn: () => void;
}

export const HotseatHandoffModal: React.FC<HotseatHandoffModalProps> = ({
  player,
  date,
  reason = 'turn',
  attackerLabel,
  showTeamBadge = false,
  onBeginTurn,
}) => {
  const colorHex = PLAYER_COLOR_HEX[player.color];
  const isDefend = reason === 'defend_combat';
  return (
    <div
      className="homm-modal-backdrop"
      style={{ background: '#05060c', zIndex: 92 }}
    >
      <div
        className="homm-modal-window hud-glass-strong"
        style={{
          width: 440,
          maxWidth: '92vw',
          textAlign: 'center',
          borderColor: isDefend ? '#ef4444' : colorHex.primary,
        }}
      >
        <div
          className="homm-modal-body"
          style={{
            padding: '28px 24px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <IconUsers size={26} color={isDefend ? '#f87171' : colorHex.light} />
          <FactionCrestSvg faction={player.faction} size={56} />
          <div>
            <div style={{ fontSize: '0.75rem', color: isDefend ? '#fca5a5' : 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
              {isDefend
                ? `Incoming Attack · M${date.month} W${date.week} D${date.day}`
                : `Hotseat Turn Handoff · M${date.month} W${date.week} D${date.day}`}
            </div>
            <h2 style={{ fontSize: '1.35rem', marginTop: 4 }}>
              {isDefend
                ? `Pass Device to ${player.name}!`
                : `${player.name}'s Turn`}
            </h2>
            {isDefend && attackerLabel && (
              <div style={{ fontSize: '0.8rem', color: '#fecaca', marginTop: 5 }}>
                Under attack by <strong>{attackerLabel}</strong>!
              </div>
            )}
            <div style={{ fontSize: '0.82rem', color: colorHex.light, marginTop: 4 }}>
              {colorHex.label} Banner · {getFactionMeta(player.faction).name}
              {showTeamBadge ? ` · Team ${player.team + 1}` : ''}
            </div>
          </div>
          <button
            type="button"
            className="homm-btn homm-btn-primary"
            style={{ width: '100%', padding: '11px 18px', marginTop: 6 }}
            onClick={onBeginTurn}
          >
            <IconPlayCrest size={15} fill="currentColor" />
            {isDefend ? 'Enter Battle & Defend' : 'Begin Turn'}
          </button>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 9. Victory / Defeat Celebration Modal
// -----------------------------------------------------------------------------

export interface VictoryDefeatModalProps {
  victory: GameVictoryState;
  isHumanVictory: boolean;
  difficultyLabel: string;
  scarcityLabel: string;
  assets?: UiAssetResolver;
  onOpenHallOfFame: () => void;
  onReturnToMenu: () => void;
}

export const VictoryDefeatModal: React.FC<VictoryDefeatModalProps> = ({
  victory,
  isHumanVictory,
  difficultyLabel,
  scarcityLabel,
  assets,
  onOpenHallOfFame,
  onReturnToMenu,
}) => {
  return (
    <div className="homm-modal-backdrop" style={{ zIndex: 80 }}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 520, maxWidth: '94vw', textAlign: 'center' }}
      >
        <div
          className="homm-modal-body"
          style={{
            padding: '28px 24px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
          }}
        >
          {isHumanVictory ? (
            <IconTrophyChalice size={42} color="#f7dc84" />
          ) : (
            <IconSkull size={42} color="#f87171" />
          )}

          <div>
            <div
              style={{
                fontSize: '0.75rem',
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                color: isHumanVictory ? 'var(--gold-primary)' : '#fca5a5',
              }}
            >
              {victory.reason === 'grail' ? 'Grail Monument Erected' : 'Total Conquest'}
            </div>
            <h2 style={{ fontSize: '1.6rem', marginTop: 4 }}>
              {isHumanVictory ? 'VICTORY!' : 'DEFEAT'}
            </h2>
            <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: 4 }}>
              <strong>{victory.winnerName}</strong> ({getFactionMeta(victory.winnerFaction).name})
              claims the realm in {victory.totalDays} days.
            </div>
          </div>

          {/* Score & Classic Creature Rank */}
          <div
            style={{
              width: '100%',
              padding: 14,
              borderRadius: 11,
              background: 'rgba(212, 175, 55, 0.09)',
              border: '1px solid rgba(247, 220, 132, 0.38)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-around',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <SafePortraitImg
                src={assets?.getCreaturePortraitUrl?.(victory.rankCreatureId)}
                alt={victory.rankTitle}
                size={52}
                rounded={8}
              />
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '0.69rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Creature Rank
                </div>
                <div className="font-display" style={{ fontSize: '1.05rem', color: 'var(--gold-bright)', fontWeight: 700 }}>
                  {victory.rankTitle}
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.69rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                Final Score
              </div>
              <div className="font-display" style={{ fontSize: '1.5rem', color: 'var(--gold-bright)', fontWeight: 700 }}>
                {victory.finalScore}
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                Base {victory.baseScore} · {difficultyLabel} · {scarcityLabel}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, width: '100%', marginTop: 6 }}>
            <button
              type="button"
              className="homm-btn"
              style={{ flex: 1 }}
              onClick={onOpenHallOfFame}
            >
              <IconTrophyChalice size={14} />
              Hall of Fame
            </button>
            <button
              type="button"
              className="homm-btn homm-btn-primary"
              style={{ flex: 1 }}
              onClick={onReturnToMenu}
            >
              Return to Start Screen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 10. Classic Right-Click Inspect Tooltip
// -----------------------------------------------------------------------------

export interface InspectTooltipData {
  screenX: number;
  screenY: number;
  tile: MapTile;
  object?: AdventureObject | null;
  hero?: HeroState | null;
  town?: TownState | null;
  owner?: PlayerState | null;
  visitStatus?: ObjectVisitStatusInfo | null;
  guardedBy?: GuardedByInfo | null;
  threat?: ThreatAssessment | null;
  moveCost?: MoveCostPreview | null;
  isEnemyHero?: boolean;
  fogState: 0 | 1 | 2;
}

export interface RightClickInspectTooltipProps {
  data: InspectTooltipData;
  creaturesById: Record<CreatureId, CreatureDefinition>;
  artifactsById: Record<ArtifactId, ArtifactDefinition>;
  assets?: UiAssetResolver;
  onDismiss: () => void;
}

export const RightClickInspectTooltip: React.FC<RightClickInspectTooltipProps> = ({
  data,
  creaturesById,
  artifactsById,
  assets,
  onDismiss,
}) => {
  // Clamp position inside viewport (accounts for 312px popover width)
  const left = Math.min(window.innerWidth - 324, Math.max(12, data.screenX + 12));
  const top = Math.min(window.innerHeight - 250, Math.max(50, data.screenY + 12));

  return (
    <div
      className="homm-inspect-popover hud-glass-strong"
      style={{ left, top }}
      onClick={onDismiss}
      onContextMenu={(e) => {
        e.preventDefault();
        onDismiss();
      }}
    >
      {data.fogState === 0 ? (
        <div style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
          <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
            Uncharted Territory
          </strong>
          <div style={{ marginTop: 4 }}>Send a hero nearby to lift the shroud.</div>
        </div>
      ) : data.hero ? (
        (() => {
          const hero = data.hero;
          if (!hero) return null;
          const effective = getHeroEffectiveStats(hero, artifactsById);
          const dmgRange = computeHeroArmyDamageRange(hero.army, creaturesById);
          const accent = getFactionMeta(hero.faction).accentHex;
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <SafePortraitImg
                  src={assets?.getHeroPortraitUrl?.(hero.templateId, hero.faction)}
                  fallbackSrc={assets?.getHeroFallbackUrl?.(hero.templateId, hero.faction)}
                  alt={hero.name}
                  size={44}
                  accent={accent}
                  rounded={7}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <strong className="font-display" style={{ color: 'var(--gold-bright)', fontSize: '0.88rem' }}>
                      {hero.name}
                    </strong>
                    <span style={{ fontSize: '0.7rem', color: accent, fontWeight: 700 }}>
                      Lv.{hero.level}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                    {hero.heroClassLabel ?? humanizeId(hero.heroClass)}
                    {data.owner && (
                      <>
                        {' · '}
                        <span style={{ color: PLAYER_COLOR_HEX[data.owner.color].light }}>
                          {data.owner.name}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {(data.isEnemyHero || data.threat || data.moveCost || dmgRange.totalMax > 0) && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 4,
                    padding: '5px 7px',
                    borderRadius: 6,
                    background: 'rgba(5, 8, 16, 0.76)',
                    border: '1px solid rgba(217, 178, 76, 0.24)',
                  }}
                >
                  {data.threat && <ThreatBadge threat={data.threat} />}
                  {data.moveCost && <MoveCostBadge moveCost={data.moveCost} />}
                  {dmgRange.totalMax > 0 && (
                    <span
                      className="pill-badge"
                      style={{
                        background: 'rgba(217, 178, 76, 0.14)',
                        border: '1px solid rgba(217, 178, 76, 0.36)',
                        color: '#fde68a',
                        fontSize: '0.67rem',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      Dmg {formatNumber(dmgRange.totalMin)}–{formatNumber(dmgRange.totalMax)}
                    </span>
                  )}
                </div>
              )}

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: 4,
                  fontSize: '0.71rem',
                  textAlign: 'center',
                }}
              >
                {(
                  [
                    ['ATK', hero.stats.attack, effective.total.attack],
                    ['DEF', hero.stats.defense, effective.total.defense],
                    ['POW', hero.stats.power, effective.total.power],
                    ['KNW', hero.stats.knowledge, effective.total.knowledge],
                  ] as const
                ).map(([label, base, mod]) => (
                  <div
                    key={label}
                    style={{
                      padding: '3px 4px',
                      borderRadius: 5,
                      background: 'rgba(5, 8, 16, 0.7)',
                      border: '1px solid rgba(217, 178, 76, 0.2)',
                    }}
                  >
                    <div style={{ fontSize: '0.57rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      {label}
                    </div>
                    <StatBaseModValue base={base} mod={mod} />
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {hero.army.map((slot, idx) => {
                  if (!slot) return null;
                  const cr = creaturesById[slot.creatureId];
                  const tier = getMonsterQuantityTier(slot.count);
                  return (
                    <span
                      key={idx}
                      className="pill-badge"
                      style={{
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(217, 178, 76, 0.22)',
                        color: 'var(--text-parchment)',
                        fontSize: '0.67rem',
                      }}
                    >
                      {tier.label} {cr?.pluralName ?? slot.creatureId}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })()
      ) : data.town ? (
        (() => {
          const town = data.town;
          if (!town) return null;
          const tier = getTownTierSummary(town);
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FactionCrestSvg faction={town.faction} size={24} />
                <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                  {town.name}
                </strong>
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                {getFactionMeta(town.faction).name} Town · Owner:{' '}
                <strong style={{ color: data.owner ? PLAYER_COLOR_HEX[data.owner.color].light : '#cbd5e1' }}>
                  {data.owner?.name ?? 'Neutral'}
                </strong>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 6,
                  fontSize: '0.73rem',
                  color: 'var(--text-primary)',
                }}
              >
                <span>
                  {tier.hallLabel} · {tier.fortLabel}
                </span>
                {tier.hasGrail && (
                  <span
                    className="pill-badge"
                    style={{
                      background: 'rgba(247, 220, 132, 0.18)',
                      border: '1px solid rgba(247, 220, 132, 0.5)',
                      color: '#fde68a',
                    }}
                  >
                    ★ Grail Monument
                  </span>
                )}
              </div>
              {(data.threat || data.moveCost) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {data.threat && <ThreatBadge threat={data.threat} />}
                  {data.moveCost && <MoveCostBadge moveCost={data.moveCost} />}
                </div>
              )}
            </div>
          );
        })()
      ) : data.object ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {data.object.type !== 'neutral_stack' && (
            <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
              {data.object.name || humanizeId(data.object.type)}
            </strong>
          )}
          {data.visitStatus && <VisitStatusBadge info={data.visitStatus} />}
          {data.guardedBy && (
            <GuardedByWarningBadge
              guard={data.guardedBy}
              creaturesById={creaturesById}
              threat={data.threat}
              moveCost={data.moveCost}
              assets={assets}
            />
          )}
          {!data.guardedBy && data.object.type !== 'neutral_stack' && (data.threat || data.moveCost) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {data.threat && <ThreatBadge threat={data.threat} />}
              {data.moveCost && <MoveCostBadge moveCost={data.moveCost} />}
            </div>
          )}

          {data.object.type === 'neutral_stack' && data.object.data.creatureId && (
            <>
              {(() => {
                const obj = data.object;
                const creatureId = obj?.data.creatureId;
                if (!obj || !creatureId) return null;
                const cr = creaturesById[creatureId];
                const cnt = obj.data.stackCount ?? 1;
                const tier = getMonsterQuantityTier(cnt);
                const dmg = cr ? computeEnemyStackDamageRange(cr, cnt) : null;
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <SafePortraitImg
                        src={assets?.getCreaturePortraitUrl?.(creatureId)}
                        fallbackSrc={assets?.getCreatureFallbackUrl?.(creatureId)}
                        alt={cr?.name ?? creatureId}
                        size={44}
                        accent={cr ? getCreatureAccentHex(cr.faction) : '#fde68a'}
                        rounded={7}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong className="font-display" style={{ color: '#fde68a', fontSize: '0.86rem' }}>
                          {tier.label} {cr?.pluralName ?? humanizeId(creatureId)}
                        </strong>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                          Est. {tier.range} · Tier {cr?.tier ?? '?'}
                          {cr ? ` · ${humanizeId(cr.faction)}` : ''}
                        </div>
                        {obj.data.disposition && (
                          <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>
                            Disposition: {humanizeId(obj.data.disposition)}
                          </div>
                        )}
                      </div>
                    </div>

                    {(data.threat || data.moveCost) && (
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 4,
                          padding: '5px 7px',
                          borderRadius: 6,
                          background: 'rgba(5, 8, 16, 0.76)',
                          border: '1px solid rgba(217, 178, 76, 0.24)',
                        }}
                      >
                        {data.threat && <ThreatBadge threat={data.threat} />}
                        {data.moveCost && <MoveCostBadge moveCost={data.moveCost} />}
                      </div>
                    )}

                    {cr && dmg && (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, 1fr)',
                          gap: 4,
                          padding: '5px 7px',
                          borderRadius: 6,
                          background: 'rgba(255,255,255,0.04)',
                          border: '1px solid rgba(217, 178, 76, 0.2)',
                          fontSize: '0.69rem',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Atk</span> <strong>{cr.attack}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Def</span> <strong>{cr.defense}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>HP</span> <strong>{cr.hp}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Spd</span> <strong>{cr.speed}</strong>
                        </div>
                        <div style={{ gridColumn: 'span 2' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Dmg</span>{' '}
                          <strong style={{ color: '#fde68a' }}>
                            {dmg.unitMin}–{dmg.unitMax}
                          </strong>{' '}
                          <span style={{ color: 'var(--text-secondary)', fontSize: '0.64rem' }}>
                            (stack {formatNumber(dmg.stackMin)}–{formatNumber(dmg.stackMax)})
                          </span>
                        </div>
                      </div>
                    )}

                    {cr && cr.abilities.length > 0 && <AbilityBadgesRow abilities={cr.abilities} />}
                  </div>
                );
              })()}
            </>
          )}

          {data.object.type === 'mine' && data.object.data.resourceType && (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              Produces +{MINE_DAILY_YIELD[data.object.data.resourceType]}{' '}
              {RESOURCE_META[data.object.data.resourceType].label}/day · Owner:{' '}
              <strong>{data.owner?.name ?? 'Unclaimed'}</strong>
            </div>
          )}

          {data.object.type === 'artifact' && data.object.data.artifactId && (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              {artifactsById[data.object.data.artifactId]?.description ??
                'A mysterious relic waiting to be claimed.'}
            </div>
          )}

          {data.object.type === 'dwelling' && data.object.data.creatureId && (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              Recruits {creaturesById[data.object.data.creatureId]?.pluralName ?? data.object.data.creatureId}{' '}
              ({data.object.data.availableCount ?? 0} available) · Owner:{' '}
              <strong>{data.owner?.name ?? 'Neutral'}</strong>
            </div>
          )}

          {data.object.type === 'signpost' && data.object.data.message && (
            <div className="font-serif" style={{ fontSize: '0.84rem', color: 'var(--text-parchment)' }}>
              &ldquo;{data.object.data.message}&rdquo;
            </div>
          )}

          {data.object.type !== 'neutral_stack' &&
            data.object.type !== 'mine' &&
            data.object.type !== 'artifact' &&
            data.object.type !== 'dwelling' &&
            data.object.type !== 'signpost' && (
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                {humanizeId(data.object.type)} · ({data.tile.x}, {data.tile.y})
              </div>
            )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
              {data.tile.bridge
                ? data.tile.bridge.startsWith('stone')
                  ? 'Stone Bridge'
                  : 'Wooden Bridge'
                : humanizeId(data.tile.terrain)}
            </strong>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              ({data.tile.x}, {data.tile.y})
            </span>
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
            {data.tile.passable
              ? data.tile.decorKind
                ? `Passable · ${humanizeId(data.tile.decorKind)}`
                : 'Passable terrain'
              : `Impassable (${humanizeId(data.tile.obstacleKind ?? 'obstacle')})`}
            {data.tile.bridge
              ? ` · ${data.tile.bridge.startsWith('stone') ? 'Stone Bridge' : 'Wooden Bridge'}`
              : data.tile.road !== 'none'
                ? ` · ${humanizeId(data.tile.road)} Road`
                : ''}
          </div>
          {data.tile.dug && (
            <div style={{ fontSize: '0.71rem', color: '#f59e0b' }}>
              Already excavated for the Grail.
            </div>
          )}
          {data.tile.passable && data.moveCost && !data.guardedBy && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              <MoveCostBadge moveCost={data.moveCost} />
            </div>
          )}
          {data.guardedBy && (
            <GuardedByWarningBadge
              guard={data.guardedBy}
              creaturesById={creaturesById}
              threat={data.threat}
              moveCost={data.moveCost}
              assets={assets}
            />
          )}
        </div>
      )}
    </div>
  );
};

// -----------------------------------------------------------------------------
// 11. Diplomacy Join Modal
// -----------------------------------------------------------------------------

export interface DiplomacyModalProps {
  creature: CreatureDefinition | null;
  creatureId: CreatureId;
  count: number;
  costGold: number;
  playerGold: number;
  assets?: UiAssetResolver;
  onDecide: (accept: boolean) => void;
}

export const DiplomacyModal: React.FC<DiplomacyModalProps> = ({
  creature,
  creatureId,
  count,
  costGold,
  playerGold,
  assets,
  onDecide,
}) => {
  const canAfford = costGold <= 0 || playerGold >= costGold;
  return (
    <div className="homm-modal-backdrop">
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 460, maxWidth: '94vw' }}
      >
        <div className="homm-modal-header">
          <h2 style={{ fontSize: '1.06rem' }}>Neutral Creatures Parley</h2>
        </div>
        <div
          className="homm-modal-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <SafePortraitImg
              src={assets?.getCreaturePortraitUrl?.(creatureId)}
              alt={creature?.name ?? creatureId}
              size={56}
            />
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              A band of{' '}
              <strong style={{ color: 'var(--gold-bright)' }}>
                {count} {creature?.pluralName ?? humanizeId(creatureId)}
              </strong>{' '}
              is awed by your army&apos;s might and offers to join your banner
              {costGold > 0
                ? ` for a fee of ${formatNumber(costGold)} Gold.`
                : ' free of charge!'}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button
              type="button"
              className="homm-btn homm-btn-primary"
              disabled={!canAfford}
              onClick={() => onDecide(true)}
            >
              {costGold > 0 ? `Accept (${formatNumber(costGold)}g)` : 'Accept Offer'}
            </button>
            <button
              type="button"
              className="homm-btn homm-btn-danger"
              onClick={() => onDecide(false)}
            >
              Decline &amp; Fight
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 12. Info / Quest Message Modal
// -----------------------------------------------------------------------------

export interface InfoPromptModalProps {
  title: string;
  message: string;
  onClose: () => void;
}

export const InfoPromptModal: React.FC<InfoPromptModalProps> = ({
  title,
  message,
  onClose,
}) => {
  return (
    <div className="homm-modal-backdrop" onClick={onClose}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 440, maxWidth: '92vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconSparkleStar size={18} color="#f7dc84" />
            <h2 style={{ fontSize: '1.06rem' }}>{title}</h2>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose}>
            <IconCloseRune size={15} />
          </button>
        </div>
        <div className="homm-modal-body" style={{ fontSize: '0.86rem', color: 'var(--text-parchment)' }}>
          {message}
        </div>
        <div className="homm-modal-footer">
          <button type="button" className="homm-btn homm-btn-primary" onClick={onClose}>
            Understood
          </button>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 13. Town Portal Destination Picker Modal
// -----------------------------------------------------------------------------

export interface TownPortalModalProps {
  towns: TownState[];
  onSelectTown: (townId: string) => void;
  onClose: () => void;
}

export const TownPortalModal: React.FC<TownPortalModalProps> = ({
  towns,
  onSelectTown,
  onClose,
}) => {
  return (
    <div className="homm-modal-backdrop" onClick={onClose}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 440, maxWidth: '92vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="homm-modal-header">
          <h2 style={{ fontSize: '1.05rem' }}>Town Portal — Choose Destination</h2>
          <button type="button" className="hud-icon-btn" onClick={onClose}>
            <IconCloseRune size={15} />
          </button>
        </div>
        <div className="homm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {towns.map((town) => (
            <button
              key={town.id}
              type="button"
              className="hud-roster-card"
              onClick={() => onSelectTown(town.id)}
            >
              <FactionCrestSvg faction={town.faction} size={26} />
              <div style={{ flex: 1 }}>
                <strong style={{ color: 'var(--text-parchment)' }}>{town.name}</strong>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                  {getFactionMeta(town.faction).name} · ({town.coord.x}, {town.coord.y})
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
