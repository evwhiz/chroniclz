import React, { useState } from 'react';
import {
  BookOpen,
  Castle,
  ChevronDown,
  ChevronUp,
  Cpu,
  Flag,
  Handshake,
  Hourglass,
  ScrollText,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import {
  type ArtifactDefinition,
  type ArtifactId,
  type CombatState,
  type CreatureDefinition,
  type CreatureId,
  type HeroState,
  type SpellDefinition,
  type SpellId,
} from '../core';
import {
  SafePortraitImg,
  formatNumber,
  humanizeId,
  type UiAssetResolver,
} from './uiHelpers';

export interface CombatOverlayProps {
  combat: CombatState;
  attackerHero: HeroState | null;
  defenderHero: HeroState | null;
  creaturesById: Record<CreatureId, CreatureDefinition>;
  artifactsById: Record<ArtifactId, ArtifactDefinition>;
  spellsById: Record<SpellId, SpellDefinition>;
  combatCanvasHostRef: React.Ref<HTMLDivElement>;
  selectedSpellId: SpellId | null;
  isHumanTurn: boolean;
  assets?: UiAssetResolver;
  onWait: () => void;
  onDefend: () => void;
  onOpenSpellbook: () => void;
  onCancelSpell: () => void;
  onToggleAutoCombat: () => void;
  onRetreat: () => void;
  onSurrender: () => void;
  onContinueAfterCombat: () => void;
}

export const CombatOverlay: React.FC<CombatOverlayProps> = ({
  combat,
  attackerHero,
  defenderHero,
  creaturesById,
  artifactsById,
  spellsById,
  combatCanvasHostRef,
  selectedSpellId,
  isHumanTurn,
  assets,
  onWait,
  onDefend,
  onOpenSpellbook,
  onCancelSpell,
  onToggleAutoCombat,
  onRetreat,
  onSurrender,
  onContinueAfterCombat,
}) => {
  const [logExpanded, setLogExpanded] = useState(false);

  const activeUnit = combat.units.find((u) => u.id === combat.activeUnitId) ?? null;

  const unitsById = new Map(combat.units.map((u) => [u.id, u]));
  const turnOrderUnits = combat.turnOrder
    .map((id) => unitsById.get(id))
    .filter((u): u is NonNullable<typeof u> => Boolean(u && u.count > 0));

  const activeSpell = selectedSpellId ? spellsById[selectedSpellId] : null;
  const canAct =
    isHumanTurn && combat.phase === 'active' && !combat.autoCombat && Boolean(activeUnit);
  const canWait = canAct && Boolean(activeUnit && !activeUnit.hasWaitedThisRound);
  const activeSide = activeUnit?.side ?? 'attacker';
  const activeSideHero = activeSide === 'attacker' ? attackerHero : defenderHero;
  const alreadyCastThisRound =
    activeSide === 'attacker'
      ? combat.attackerCastThisRound
      : combat.defenderCastThisRound;
  const canOpenSpellbook = Boolean(
    canAct && activeSideHero?.hasSpellbook && !alreadyCastThisRound,
  );
  const canSurrender = Boolean(
    canAct &&
      combat.defenderPlayerId &&
      combat.surrenderCost !== undefined &&
      combat.surrenderCost > 0,
  );

  const intactWalls = combat.siege
    ? Object.values(combat.siege.walls).filter((w) => w.state !== 'destroyed').length
    : 0;
  const aliveTowers = combat.siege
    ? combat.siege.arrowTowers.filter((t) => t.alive).length
    : 0;

  return (
    <div className="combat-fullscreen">
      {/* PixiJS 15x11 Hex Battlefield Canvas */}
      <div
        ref={combatCanvasHostRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 1 }}
      />

      {/* Top Tactical Header */}
      <div className="combat-top-hud">
        {/* Attacker Banner */}
        <div
          className="hud-glass"
          style={{
            padding: '7px 12px',
            borderRadius: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            minWidth: 225,
            borderColor: 'rgba(59, 130, 246, 0.5)',
          }}
        >
          <SafePortraitImg
            src={
              attackerHero
                ? assets?.getHeroPortraitUrl?.(
                    attackerHero.templateId,
                    attackerHero.faction,
                  )
                : undefined
            }
            alt={attackerHero?.name ?? 'Attacker'}
            size={40}
            accent="#3b82f6"
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-parchment)' }}>
              {attackerHero?.name ?? 'Attacking Force'}
            </div>
            {attackerHero ? (
              <>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                  A:{attackerHero.stats.attack} D:{attackerHero.stats.defense} P:
                  {attackerHero.stats.power} K:{attackerHero.stats.knowledge}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                  <div className="homm-bar-track" style={{ flex: 1 }}>
                    <div
                      className="homm-bar-fill"
                      style={{
                        width: `${(attackerHero.mana / Math.max(1, attackerHero.maxMana)) * 100}%`,
                        background: '#3b82f6',
                      }}
                    />
                  </div>
                  <span style={{ fontSize: '0.66rem', color: '#93c5fd' }}>
                    {attackerHero.mana}/{attackerHero.maxMana}
                  </span>
                </div>
              </>
            ) : (
              <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                No commanding hero
              </div>
            )}
          </div>
        </div>

        {/* Center Round & Siege Status */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <div
            className="hud-glass"
            style={{
              padding: '6px 16px',
              borderRadius: 999,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: '0.78rem',
            }}
          >
            <Swords size={14} color="#f7dc84" />
            <span className="font-display" style={{ color: 'var(--gold-bright)', fontWeight: 700 }}>
              Round {combat.round}
            </span>
            <span style={{ color: 'var(--text-secondary)' }}>
              · {humanizeId(combat.terrain)}
            </span>
            {combat.siege && (
              <span
                className="pill-badge"
                style={{
                  background: 'rgba(245, 158, 11, 0.16)',
                  color: '#fde68a',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                }}
              >
                <Castle size={11} />
                Siege ({humanizeId(combat.siege.fortificationLevel)} · {intactWalls}/5 Walls ·{' '}
                {aliveTowers} Towers)
              </span>
            )}
          </div>

          {activeSpell && (
            <div
              className="hud-glass-strong"
              style={{
                padding: '6px 14px',
                borderRadius: 999,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                borderColor: '#60a5fa',
                fontSize: '0.78rem',
              }}
            >
              <Sparkles size={14} color="#60a5fa" />
              <span>
                Select target for <strong style={{ color: '#bae6fd' }}>{activeSpell.name}</strong>
              </span>
              <button
                type="button"
                className="hud-icon-btn"
                style={{ height: 22, padding: '0 7px' }}
                onClick={onCancelSpell}
              >
                <X size={12} /> Cancel
              </button>
            </div>
          )}
        </div>

        {/* Defender Banner */}
        <div
          className="hud-glass"
          style={{
            padding: '7px 12px',
            borderRadius: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            minWidth: 225,
            borderColor: 'rgba(239, 68, 68, 0.5)',
            flexDirection: 'row-reverse',
            textAlign: 'right',
          }}
        >
          <SafePortraitImg
            src={
              defenderHero
                ? assets?.getHeroPortraitUrl?.(
                    defenderHero.templateId,
                    defenderHero.faction,
                  )
                : undefined
            }
            alt={defenderHero?.name ?? 'Defenders'}
            size={40}
            accent="#ef4444"
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-parchment)' }}>
              {defenderHero?.name ?? (combat.townId ? 'Town Garrison' : 'Neutral Guardians')}
            </div>
            {defenderHero ? (
              <>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                  A:{defenderHero.stats.attack} D:{defenderHero.stats.defense} P:
                  {defenderHero.stats.power} K:{defenderHero.stats.knowledge}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                  <span style={{ fontSize: '0.66rem', color: '#93c5fd' }}>
                    {defenderHero.mana}/{defenderHero.maxMana}
                  </span>
                  <div className="homm-bar-track" style={{ flex: 1 }}>
                    <div
                      className="homm-bar-fill"
                      style={{
                        width: `${(defenderHero.mana / Math.max(1, defenderHero.maxMana)) * 100}%`,
                        background: '#ef4444',
                      }}
                    />
                  </div>
                </div>
              </>
            ) : (
              <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                {combat.siege ? 'Fortified Defenders' : 'Wandering Host'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible Combat Log Drawer */}
      <div
        style={{
          position: 'absolute',
          left: 12,
          bottom: 84,
          width: 340,
          maxWidth: '42vw',
          zIndex: 14,
        }}
      >
        <button
          type="button"
          className="hud-icon-btn hud-glass"
          style={{ marginBottom: 4 }}
          onClick={() => setLogExpanded((v) => !v)}
        >
          <ScrollText size={13} />
          <span>Combat Log ({combat.log.length})</span>
          {logExpanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
        </button>
        {logExpanded && (
          <div
            className="hud-glass-strong"
            style={{
              maxHeight: 190,
              overflowY: 'auto',
              padding: '8px 10px',
              borderRadius: 9,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: '0.73rem',
            }}
          >
            {combat.log.slice(-24).map((entry) => (
              <div
                key={entry.id}
                style={{
                  color:
                    entry.kind === 'spell'
                      ? '#93c5fd'
                      : entry.kind === 'morale' || entry.kind === 'luck'
                        ? '#f7dc84'
                        : entry.kind === 'siege'
                          ? '#fdba74'
                          : 'var(--text-primary)',
                }}
              >
                <span style={{ color: 'var(--text-muted)', marginRight: 5 }}>
                  R{entry.round}
                </span>
                {entry.text}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Tactical Control Dock */}
      <div className="combat-bottom-dock hud-glass">
        {/* Initiative Turn Order Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            overflowX: 'auto',
            flex: 1,
            minWidth: 0,
            paddingBottom: 2,
          }}
        >
          {turnOrderUnits.map((unit) => {
            const cr = creaturesById[unit.creatureId];
            const isActive = unit.id === combat.activeUnitId;
            const sideColor = unit.side === 'attacker' ? '#3b82f6' : '#ef4444';
            return (
              <div
                key={unit.id}
                title={`${unit.count} ${cr?.name ?? unit.creatureId} (${unit.side}) · HP ${unit.currentHp}/${unit.maxHp}`}
                style={{
                  position: 'relative',
                  padding: 3,
                  borderRadius: 8,
                  border: `2px solid ${isActive ? '#f7dc84' : sideColor}`,
                  background: isActive
                    ? 'rgba(247, 220, 132, 0.2)'
                    : 'rgba(10, 12, 20, 0.75)',
                  boxShadow: isActive ? '0 0 14px rgba(247, 220, 132, 0.45)' : 'none',
                  flexShrink: 0,
                  opacity: unit.hasActedThisRound ? 0.55 : 1,
                }}
              >
                <SafePortraitImg
                  src={assets?.getCreaturePortraitUrl?.(unit.creatureId)}
                  alt={cr?.name ?? unit.creatureId}
                  size={38}
                  accent={sideColor}
                />
                <span className="army-slot-count" style={{ top: 'auto', bottom: 1, right: 2 }}>
                  {unit.count}
                </span>
                {unit.hasWaitedThisRound && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -4,
                      right: -4,
                      background: '#0f172a',
                      border: '1px solid #f7dc84',
                      borderRadius: '50%',
                      width: 15,
                      height: 15,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.58rem',
                      color: '#f7dc84',
                    }}
                  >
                    W
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            className="hud-icon-btn"
            disabled={!canWait}
            onClick={onWait}
            title="Wait until end of round (W)"
          >
            <Hourglass size={14} />
            <span>Wait (W)</span>
          </button>
          <button
            type="button"
            className="hud-icon-btn"
            disabled={!canAct}
            onClick={onDefend}
            title="Defend +20% Defense (D)"
          >
            <Shield size={14} />
            <span>Defend (D)</span>
          </button>
          <button
            type="button"
            className="hud-icon-btn"
            disabled={!canOpenSpellbook}
            onClick={onOpenSpellbook}
            title="Cast Combat Spell (C)"
          >
            <BookOpen size={14} />
            <span>Spells (C)</span>
          </button>
          <button
            type="button"
            className={`hud-icon-btn ${combat.autoCombat ? 'active' : ''}`}
            disabled={combat.phase !== 'active'}
            onClick={onToggleAutoCombat}
            title="Toggle Auto-Combat AI (Q)"
          >
            <Cpu size={14} />
            <span>Auto (Q)</span>
          </button>
          <button
            type="button"
            className="hud-icon-btn"
            disabled={!canAct}
            onClick={onRetreat}
            title="Retreat from battle (hero returns to tavern pool)"
          >
            <Flag size={14} />
            <span>Retreat</span>
          </button>
          <button
            type="button"
            className="hud-icon-btn"
            disabled={!canSurrender}
            onClick={onSurrender}
            title={
              combat.surrenderCost
                ? `Surrender and keep remaining army for ${formatNumber(combat.surrenderCost)} Gold`
                : 'Surrender only available against enemy heroes'
            }
          >
            <Handshake size={14} />
            <span>
              Surrender{combat.surrenderCost ? ` (${formatNumber(combat.surrenderCost)}g)` : ''}
            </span>
          </button>
        </div>
      </div>

      {/* Combat Outcome Summary Modal */}
      {combat.phase === 'ended' && combat.outcome && (
        <div className="homm-modal-backdrop" style={{ zIndex: 60 }}>
          <div
            className="homm-modal-window hud-glass-strong"
            style={{ width: 580, maxWidth: '94vw' }}
          >
            <div className="homm-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {combat.outcome.winner === 'attacker' ? (
                  <Trophy size={22} color="#f7dc84" />
                ) : (
                  <Skull size={22} color="#f87171" />
                )}
                <div>
                  <h2 style={{ fontSize: '1.15rem' }}>
                    {combat.outcome.winner === 'attacker'
                      ? 'Glorious Victory!'
                      : combat.outcome.winner === 'defender'
                        ? 'Defeat on the Field'
                        : 'Battle Concluded'}
                  </h2>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Outcome: {humanizeId(combat.outcome.reason)} · {combat.round} Rounds
                  </div>
                </div>
              </div>
            </div>

            <div
              className="homm-modal-body"
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              {/* XP & Necromancy / Artifacts */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'rgba(59, 130, 246, 0.1)',
                    border: '1px solid rgba(59, 130, 246, 0.35)',
                  }}
                >
                  <div className="hud-section-header">
                    <span>Attacker Casualties</span>
                    <span style={{ color: '#93c5fd' }}>
                      +{formatNumber(combat.outcome.attackerXpGained)} XP
                    </span>
                  </div>
                  {combat.outcome.attackerLosses.length === 0 ? (
                    <div style={{ fontSize: '0.78rem', color: '#86efac' }}>
                      No losses sustained!
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {combat.outcome.attackerLosses.map((loss) => (
                        <div
                          key={loss.creatureId}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: '0.78rem',
                          }}
                        >
                          <span>{creaturesById[loss.creatureId]?.name ?? loss.creatureId}</span>
                          <strong style={{ color: '#fca5a5' }}>-{loss.count}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                  }}
                >
                  <div className="hud-section-header">
                    <span>Defender Casualties</span>
                    <span style={{ color: '#fca5a5' }}>
                      +{formatNumber(combat.outcome.defenderXpGained)} XP
                    </span>
                  </div>
                  {combat.outcome.defenderLosses.length === 0 ? (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      None
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {combat.outcome.defenderLosses.map((loss) => (
                        <div
                          key={loss.creatureId}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: '0.78rem',
                          }}
                        >
                          <span>{creaturesById[loss.creatureId]?.name ?? loss.creatureId}</span>
                          <strong style={{ color: '#fca5a5' }}>-{loss.count}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Necromancy Raised Skeletons */}
              {combat.outcome.raisedUndead && combat.outcome.raisedUndead.count > 0 && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 9,
                    background: 'rgba(74, 222, 128, 0.1)',
                    border: '1px solid rgba(74, 222, 128, 0.38)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <Skull size={18} color="#4ade80" />
                  <div style={{ fontSize: '0.82rem' }}>
                    <strong style={{ color: '#86efac' }}>Necromancy:</strong> Raised{' '}
                    <strong>
                      {combat.outcome.raisedUndead.count}{' '}
                      {creaturesById[combat.outcome.raisedUndead.creatureId]?.pluralName ??
                        'Skeletons'}
                    </strong>{' '}
                    from the fallen!
                  </div>
                </div>
              )}

              {/* Artifacts Looted */}
              {combat.outcome.artifactsCaptured.length > 0 && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 9,
                    background: 'rgba(212, 175, 55, 0.1)',
                    border: '1px solid rgba(212, 175, 55, 0.35)',
                  }}
                >
                  <div className="hud-section-header">
                    <span>Artifacts Captured</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {combat.outcome.artifactsCaptured.map((artId) => (
                      <span
                        key={artId}
                        className="pill-badge"
                        style={{
                          background: 'rgba(247, 220, 132, 0.18)',
                          color: 'var(--gold-bright)',
                        }}
                      >
                        {artifactsById[artId]?.name ?? humanizeId(artId)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {combat.outcome.ransomPaid && combat.outcome.ransomPaid > 0 && (
                <div style={{ fontSize: '0.8rem', color: 'var(--gold-bright)' }}>
                  Surrender ransom paid: {formatNumber(combat.outcome.ransomPaid)} Gold.
                </div>
              )}
            </div>

            <div className="homm-modal-footer">
              <button
                type="button"
                className="homm-btn homm-btn-primary"
                onClick={onContinueAfterCombat}
              >
                Return to Adventure Map
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
