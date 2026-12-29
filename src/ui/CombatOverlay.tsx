import React, { useState } from 'react';
import {
  IconAlert,
  IconAutoBattle,
  IconCastleTower,
  IconChevronDown,
  IconChevronUp,
  IconChronicleBook,
  IconCloseRune,
  IconCrossedSwords,
  IconCrosshair,
  IconFlagRetreat,
  IconHandshake,
  IconHourglass,
  IconPauseMenu,
  IconRotateCcw,
  IconScrollText,
  IconShield,
  IconSkull,
  IconSparkleStar,
  IconStar,
  IconTrophyChalice,
} from './FantasyIcons';
import {
  ARTIFACT_SLOTS,
  getFactionMeta,
  PLAYER_COLOR_HEX,
  getXpForLevel,
  type ArmySlot,
  type ArtifactDefinition,
  type ArtifactId,
  type CombatLogEntry,
  type CombatState,
  type CombatUnit,
  type CreatureDefinition,
  type CreatureId,
  type HeroState,
  type PartialResourceBundle,
  type PlayerState,
  type SpellDefinition,
  type SpellId,
} from '../core';
import {
  ResourceSvgIcon,
  SafePortraitImg,
  formatNumber,
  getCostEntries,
  humanizeId,
  type UiAssetResolver,
} from './uiHelpers';
import {
  CombatHoverTooltipBody,
  CreatureTooltipBody,
  FloatingTooltipCard,
  RichTooltip,
  type CombatAttackPreviewData,
} from './RichTooltip';
import { TurnTimerPill } from './MultiplayerHud';
import { useTouchInspect } from './TouchInspectContext';

export interface CombatHoverPreviewState {
  screenX: number;
  screenY: number;
  unit: CombatUnit;
  attackPreview?: CombatAttackPreviewData | null;
}

/**
 * Docks a touch preview tooltip on the opposite horizontal side of the
 * tapped/hovered unit so it never covers the unit or adjacent approach hexes.
 */
export function computeTouchTooltipAnchor(
  targetScreenX: number,
  viewportWidth: number,
): { x: number; side: 'left' | 'right' } {
  const vw = Math.max(24, viewportWidth);
  if (targetScreenX < vw / 2) {
    return { x: Math.max(12, vw - 12), side: 'right' };
  }
  return { x: 12, side: 'left' };
}

function getCombatTickerVisual(entry: CombatLogEntry): {
  icon: React.ReactNode;
  color: string;
} {
  const txt = entry.text.toLowerCase();

  if (entry.kind === 'attack') {
    if (txt.includes('retaliat')) {
      return { icon: <IconRotateCcw size={11} style={{ flexShrink: 0 }} />, color: '#fb923c' };
    }
    if (txt.includes('shoot') || txt.includes('volley') || txt.includes('fire')) {
      return { icon: <IconCrosshair size={11} style={{ flexShrink: 0 }} />, color: '#38bdf8' };
    }
    const hasKills = /\([1-9]\d*\s+perished\)/.test(txt) || txt.includes('slain');
    if (hasKills) {
      return { icon: <IconSkull size={11} style={{ flexShrink: 0 }} />, color: '#f87171' };
    }
    return { icon: <IconCrossedSwords size={11} style={{ flexShrink: 0 }} />, color: '#fca5a5' };
  }
  if (entry.kind === 'spell') {
    return { icon: <IconSparkleStar size={11} style={{ flexShrink: 0 }} />, color: '#93c5fd' };
  }
  if (entry.kind === 'morale' || entry.kind === 'luck') {
    return { icon: <IconStar size={11} style={{ flexShrink: 0 }} />, color: '#f7dc84' };
  }
  if (entry.kind === 'siege') {
    return { icon: <IconCastleTower size={11} style={{ flexShrink: 0 }} />, color: '#fdba74' };
  }
  if (entry.kind === 'ability') {
    return { icon: <IconSkull size={11} style={{ flexShrink: 0 }} />, color: '#4ade80' };
  }
  if (txt.includes('wait')) {
    return { icon: <IconHourglass size={11} style={{ flexShrink: 0 }} />, color: '#cbd5e1' };
  }
  if (txt.includes('defen')) {
    return { icon: <IconShield size={11} style={{ flexShrink: 0 }} />, color: '#a5b4fc' };
  }
  return { icon: <IconScrollText size={11} style={{ flexShrink: 0 }} />, color: 'var(--text-secondary)' };
}

function computeEffectiveXpFallback(hero: HeroState | null, baseXp: number): number {
  if (!hero || baseXp <= 0) return Math.max(0, baseXp);
  const learning = hero.secondarySkills.find((s) => s.skillId === 'learning');
  const mult =
    learning?.level === 'expert'
      ? 1.15
      : learning?.level === 'advanced'
        ? 1.1
        : learning?.level === 'basic'
          ? 1.05
          : 1;
  return Math.round(baseXp * mult);
}

function computeProjectedHeroXpDisplay(
  hero: HeroState,
  effectiveXpGained: number,
  levelBeforeOverride?: number,
  levelAfterOverride?: number,
  leveledUpOverride?: boolean,
): {
  levelBefore: number;
  levelAfter: number;
  leveledUp: boolean;
  projectedXp: number;
  currentLevelFloorXp: number;
  nextLevelXp: number;
  pct: number;
} {
  const levelBefore = levelBeforeOverride ?? hero.level;
  // completeCombatAndAwardXp runs on Continue, so hero.xp may not include post-battle XP yet.
  const projectedXp = hero.xp + Math.max(0, effectiveXpGained);
  let levelAfter = Math.max(levelBefore, levelAfterOverride ?? hero.level);
  while (projectedXp >= getXpForLevel(levelAfter + 1)) {
    levelAfter += 1;
  }
  const currentLevelFloorXp = getXpForLevel(levelAfter);
  const nextLevelXp = getXpForLevel(levelAfter + 1);
  const span = Math.max(1, nextLevelXp - currentLevelFloorXp);
  const pct = Math.max(0, Math.min(100, ((projectedXp - currentLevelFloorXp) / span) * 100));
  const leveledUp = Boolean(
    leveledUpOverride ||
      levelAfter > levelBefore ||
      (hero.pendingLevelUps && hero.pendingLevelUps.length > 0),
  );
  return {
    levelBefore,
    levelAfter,
    leveledUp,
    projectedXp,
    currentLevelFloorXp,
    nextLevelXp,
    pct,
  };
}

export interface CombatOverlayProps {
  combat: CombatState;
  attackerHero: HeroState | null;
  defenderHero: HeroState | null;
  attackerPlayer?: PlayerState | null;
  defenderPlayer?: PlayerState | null;
  isPvP?: boolean;
  localAutoCombat?: boolean;
  turnTimerSeconds?: number | null;
  waitingLabel?: string | null;
  creaturesById: Record<CreatureId, CreatureDefinition>;
  artifactsById: Record<ArtifactId, ArtifactDefinition>;
  spellsById: Record<SpellId, SpellDefinition>;
  combatCanvasHostRef: React.Ref<HTMLDivElement>;
  selectedSpellId: SpellId | null;
  isHumanTurn: boolean;
  hoverPreview?: CombatHoverPreviewState | null;
  inspectedUnit?: CombatUnit | null;
  onInspectUnit?: (unit: CombatUnit | null) => void;
  onOpenPause?: () => void;
  touchLockInfo?: { targetUnitId: string; approachCount: number; isRanged: boolean } | null;
  onCancelTouchLock?: () => void;
  combatToast?: string | null;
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
  attackerPlayer,
  defenderPlayer,
  isPvP = false,
  localAutoCombat,
  turnTimerSeconds = null,
  waitingLabel = null,
  creaturesById,
  artifactsById,
  spellsById,
  combatCanvasHostRef,
  selectedSpellId,
  isHumanTurn,
  hoverPreview,
  inspectedUnit,
  onInspectUnit,
  onOpenPause,
  touchLockInfo,
  onCancelTouchLock,
  combatToast,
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
  const { isTouchDevice, inspectMode, toggleInspectMode, setInspectMode } = useTouchInspect();
  const [logExpanded, setLogExpanded] = useState(false);

  const activeUnit = combat.units.find((u) => u.id === combat.activeUnitId) ?? null;

  const unitsById = new Map(combat.units.map((u) => [u.id, u]));
  const turnOrderUnits = combat.turnOrder
    .map((id) => unitsById.get(id))
    .filter((u): u is NonNullable<typeof u> => Boolean(u && u.count > 0));

  const activeSpell = selectedSpellId ? spellsById[selectedSpellId] : null;
  const effectiveAuto = localAutoCombat ?? combat.autoCombat;
  const canAct =
    isHumanTurn && combat.phase === 'active' && !effectiveAuto && Boolean(activeUnit);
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

  const spellDisabledTooltip = !canAct
    ? effectiveAuto
      ? 'Disable Auto-Combat (Q) to cast spells manually.'
      : waitingLabel ?? 'Wait for your unit’s turn to cast a spell.'
    : !activeSideHero
      ? 'No hero is commanding this side.'
      : !activeSideHero.hasSpellbook
        ? `${activeSideHero.name} does not own a Spellbook! Purchase one for 500 Gold at any Town’s Mage Guild.`
        : alreadyCastThisRound
          ? 'You have already cast a spell this combat round (1 spell per round).'
          : 'Open Hero Spellbook to cast a Combat Spell (Hotkey: C).';

  const attackerAccent = attackerPlayer
    ? PLAYER_COLOR_HEX[attackerPlayer.color].primary
    : '#3b82f6';
  const defenderAccent = defenderPlayer
    ? PLAYER_COLOR_HEX[defenderPlayer.color].primary
    : '#ef4444';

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
            borderColor: activeSide === 'attacker' && combat.phase === 'active'
              ? attackerAccent
              : `${attackerAccent}88`,
            boxShadow: activeSide === 'attacker' && combat.phase === 'active'
              ? `0 0 18px ${attackerAccent}55`
              : undefined,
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
            fallbackSrc={
              attackerHero
                ? assets?.getHeroFallbackUrl?.(
                    attackerHero.templateId,
                    attackerHero.faction,
                  )
                : undefined
            }
            alt={attackerHero?.name ?? 'Attacker'}
            size={42}
            accent="#3b82f6"
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-parchment)' }}>
                {attackerHero?.name ?? 'Attacking Force'}
              </span>
              {attackerHero && !attackerHero.hasSpellbook && (
                <RichTooltip content="Buy a Spellbook at your Town's Mage Guild for 500 Gold to unlock combat magic.">
                  <span
                    className="pill-badge"
                    style={{
                      background: 'rgba(245, 158, 11, 0.16)',
                      color: '#fde68a',
                      fontSize: '0.6rem',
                    }}
                  >
                    No Spellbook
                  </span>
                </RichTooltip>
              )}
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

        {/* Center Ornate Plaque: Round, Siege, Spell Target Banner & Error Toast */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <div className="chroniclz-plaque" style={{ fontSize: '0.78rem' }}>
            <IconCrossedSwords size={14} color="#f7dc84" />
            <span>Round {combat.round}</span>
            <span style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)', textTransform: 'none', letterSpacing: 0 }}>
              · {humanizeId(combat.terrain)}
            </span>
            {combat.siege && (
              <span
                className="pill-badge"
                style={{
                  background: 'rgba(245, 158, 11, 0.18)',
                  color: '#fde68a',
                  border: '1px solid rgba(245, 158, 11, 0.4)',
                  fontFamily: 'var(--font-sans)',
                  textTransform: 'none',
                }}
              >
                <IconCastleTower size={11} />
                {humanizeId(combat.siege.fortificationLevel)} · {intactWalls}/5 Walls ·{' '}
                {aliveTowers} Towers
              </span>
            )}
            {turnTimerSeconds !== null && combat.phase === 'active' && (
              <TurnTimerPill secondsRemaining={turnTimerSeconds} />
            )}
          </div>

          {isPvP && combat.phase === 'active' && (
            <div
              className="hud-glass-strong"
              style={{
                padding: '4px 12px',
                borderRadius: 999,
                fontSize: '0.72rem',
                borderColor: activeSide === 'attacker' ? attackerAccent : defenderAccent,
                color: waitingLabel ? 'var(--text-secondary)' : 'var(--gold-bright)',
              }}
            >
              {waitingLabel ??
                `${(activeSide === 'attacker' ? attackerPlayer : defenderPlayer)?.name ?? (activeSide === 'attacker' ? 'Attacker' : 'Defender')} to act`}
            </div>
          )}

          {activeSpell && (
            <div
              className="hud-glass-strong"
              style={{
                padding: '6px 14px',
                borderRadius: 999,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                borderColor: '#38bdf8',
                fontSize: '0.78rem',
              }}
            >
              <IconSparkleStar size={14} color="#38bdf8" />
              <span>
                Click a highlighted target for{' '}
                <strong style={{ color: '#bae6fd' }}>{activeSpell.name}</strong>
              </span>
              <button
                type="button"
                className="hud-icon-btn"
                style={{ height: 22, padding: '0 7px' }}
                onClick={onCancelSpell}
              >
                <IconCloseRune size={12} /> Cancel
              </button>
            </div>
          )}

          {combatToast && (
            <div
              className="hud-glass-strong"
              style={{
                padding: '6px 14px',
                borderRadius: 999,
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                borderColor: 'rgba(248, 113, 113, 0.7)',
                color: '#fecaca',
                fontSize: '0.76rem',
              }}
            >
              <IconAlert size={13} color="#f87171" />
              <span>{combatToast}</span>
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
            borderColor: activeSide === 'defender' && combat.phase === 'active'
              ? defenderAccent
              : `${defenderAccent}88`,
            boxShadow: activeSide === 'defender' && combat.phase === 'active'
              ? `0 0 18px ${defenderAccent}55`
              : undefined,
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
            fallbackSrc={
              defenderHero
                ? assets?.getHeroFallbackUrl?.(
                    defenderHero.templateId,
                    defenderHero.faction,
                  )
                : undefined
            }
            alt={defenderHero?.name ?? 'Defenders'}
            size={42}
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

      {/* Touch Target-Lock Banner (Compact Top-Sky HUD with live strike preview — zero battlefield obstruction!) */}
      {touchLockInfo && combat.phase === 'active' && (() => {
        const lockedUnit =
          (hoverPreview && hoverPreview.unit.id === touchLockInfo.targetUnitId
            ? hoverPreview.unit
            : combat.units.find((u) => u.id === touchLockInfo.targetUnitId)) ?? null;
        const lockedCreature = lockedUnit ? creaturesById[lockedUnit.creatureId] : null;
        const ap =
          hoverPreview && hoverPreview.unit.id === touchLockInfo.targetUnitId
            ? hoverPreview.attackPreview
            : null;
        return (
          <div className="combat-touch-lock-banner hud-glass-strong" role="status">
            <div className="combat-touch-lock-row">
              <span className="combat-touch-lock-target">
                <IconCrossedSwords size={12} />
                <strong>{lockedCreature?.name ?? 'Target'}</strong>
                {lockedUnit && (
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                    ×{lockedUnit.count}
                  </span>
                )}
              </span>
              {ap && (
                <>
                  <span className="combat-touch-lock-stat">
                    Dmg{' '}
                    <strong style={{ color: '#fef08a' }}>
                      {formatNumber(ap.minDamage)}–{formatNumber(ap.maxDamage)}
                    </strong>
                  </span>
                  <span className="combat-touch-lock-stat">
                    Kills{' '}
                    <strong style={{ color: '#fca5a5' }}>
                      {ap.minKills === ap.maxKills
                        ? ap.minKills
                        : `${ap.minKills}–${ap.maxKills}`}
                    </strong>
                  </span>
                  <span
                    className="pill-badge"
                    style={{
                      fontSize: '0.62rem',
                      padding: '1px 6px',
                      background: ap.targetWillRetaliate
                        ? 'rgba(245, 158, 11, 0.22)'
                        : 'rgba(34, 197, 94, 0.22)',
                      color: ap.targetWillRetaliate ? '#fde68a' : '#86efac',
                    }}
                  >
                    <IconShield size={9} />
                    {ap.targetWillRetaliate ? 'Will Retaliate' : 'No Retaliation'}
                  </span>
                  {ap.rangedPenalty && (
                    <span
                      className="pill-badge"
                      style={{
                        fontSize: '0.62rem',
                        padding: '1px 6px',
                        background: 'rgba(251, 146, 60, 0.2)',
                        color: '#fdba74',
                      }}
                    >
                      ½ Ranged
                    </span>
                  )}
                  {ap.joustBonusPct > 0 && (
                    <span
                      className="pill-badge"
                      style={{
                        fontSize: '0.62rem',
                        padding: '1px 6px',
                        background: 'rgba(34, 197, 94, 0.2)',
                        color: '#86efac',
                      }}
                    >
                      +{ap.joustBonusPct}% Joust
                    </span>
                  )}
                </>
              )}
              {onCancelTouchLock && (
                <button
                  type="button"
                  className="hud-icon-btn"
                  style={{ height: 24, minHeight: 24, padding: '0 8px', fontSize: '0.68rem' }}
                  onClick={onCancelTouchLock}
                >
                  Cancel
                </button>
              )}
            </div>
            <div className="combat-touch-lock-hint">
              {touchLockInfo.isRanged
                ? 'Tap enemy again to fire'
                : touchLockInfo.approachCount > 1
                  ? 'Tap highlighted hex to choose angle · Tap enemy again to strike'
                  : 'Tap enemy again to strike'}
            </div>
          </div>
        );
      })()}

      {/* Dismissible Inspect Mode Banner */}
      {inspectMode && combat.phase === 'active' && (
        <div className="inspect-mode-banner hud-glass-strong" role="status">
          <span>Inspect Mode — tap any unit or button to inspect</span>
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

      {/* Live Battlefield Hover Tooltip (suppressed during touch target-lock so battle grid stays clear) */}
      {!inspectedUnit &&
        !touchLockInfo &&
        hoverPreview &&
        combat.phase === 'active' &&
        creaturesById[hoverPreview.unit.creatureId] && (() => {
          const anchor = isTouchDevice
            ? computeTouchTooltipAnchor(
                hoverPreview.screenX,
                typeof window !== 'undefined' ? window.innerWidth : 960,
              )
            : null;
          return (
            <FloatingTooltipCard
              x={anchor ? anchor.x : hoverPreview.screenX}
              y={anchor ? 78 : hoverPreview.screenY}
              offsetX={anchor ? 0 : 14}
              offsetY={anchor ? 0 : 14}
            >
              <CombatHoverTooltipBody
                targetUnit={hoverPreview.unit}
                targetCreature={creaturesById[hoverPreview.unit.creatureId]}
                attackPreview={hoverPreview.attackPreview}
                assets={assets}
                compact={isTouchDevice}
              />
            </FloatingTooltipCard>
          );
        })()}

      {/* Pinned Unit Details Card (Tap own unit, initiative portrait, long-press, or ? Inspect) */}
      {inspectedUnit && combat.phase === 'active' && creaturesById[inspectedUnit.creatureId] && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 46,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(4, 6, 12, 0.35)',
            pointerEvents: 'auto',
          }}
          onClick={() => onInspectUnit?.(null)}
        >
          <div
            className="hud-glass-strong"
            role="dialog"
            aria-label="Unit Details"
            style={{
              padding: '12px 14px',
              borderRadius: 12,
              border: '1px solid rgba(212, 175, 55, 0.62)',
              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.72)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              maxWidth: 'calc(100vw - 24px)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span
                className="font-display"
                style={{
                  fontSize: '0.78rem',
                  color: inspectedUnit.side === 'attacker' ? '#93c5fd' : '#fca5a5',
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                }}
              >
                {inspectedUnit.side === 'attacker' ? 'Allied / Attacker Unit' : 'Enemy / Defender Unit'}
              </span>
              <button
                type="button"
                className="hud-icon-btn"
                aria-label="Close Unit Details"
                onClick={() => onInspectUnit?.(null)}
                style={{ minHeight: 28, height: 28, padding: '0 7px' }}
              >
                <IconCloseRune size={13} />
              </button>
            </div>
            <CreatureTooltipBody
              creature={creaturesById[inspectedUnit.creatureId]}
              count={inspectedUnit.count}
              liveUnit={inspectedUnit}
              assets={assets}
            />
          </div>
        </div>
      )}

      {/* Expanded Full Battle Log Drawer (rendered outside .combat-bottom-dock so overflow-x never clips it) */}
      {logExpanded && (
        <div
          className="hud-glass-strong combat-log-drawer"
          style={{
            position: 'fixed',
            left: 'max(10px, env(safe-area-inset-left, 0px))',
            bottom: 'calc(64px + env(safe-area-inset-bottom, 0px))',
            width: 'min(390px, calc(100vw - 20px))',
            maxHeight: 'min(240px, 46dvh)',
            overflowY: 'auto',
            padding: '8px 10px',
            borderRadius: 9,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            fontSize: '0.72rem',
            zIndex: 42,
            pointerEvents: 'auto',
            boxShadow: '0 12px 30px rgba(0,0,0,0.82)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px solid rgba(212, 175, 55, 0.24)',
              paddingBottom: 4,
              marginBottom: 2,
            }}
          >
            <strong className="font-display" style={{ fontSize: '0.76rem', color: 'var(--gold-bright)' }}>
              Full Battle Log ({combat.log.length})
            </strong>
            <button
              type="button"
              className="hud-icon-btn"
              style={{ height: 22, minHeight: 22, padding: '0 6px', fontSize: '0.64rem' }}
              onClick={() => setLogExpanded(false)}
              aria-label="Close Combat Log"
            >
              <IconCloseRune size={11} />
            </button>
          </div>
          {combat.log.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.71rem' }}>
              Battle joined — awaiting opening move.
            </div>
          ) : (
            combat.log
              .slice(-30)
              .reverse()
              .map((entry) => {
                const vis = getCombatTickerVisual(entry);
                return (
                  <div
                    key={entry.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 6,
                      color: vis.color,
                    }}
                  >
                    <span style={{ marginTop: 2 }}>{vis.icon}</span>
                    <span>
                      <span style={{ color: 'var(--text-muted)', marginRight: 5 }}>
                        R{entry.round}
                      </span>
                      {entry.text}
                    </span>
                  </div>
                );
              })
          )}
        </div>
      )}

      {/* Bottom Tactical Control Dock (Anchored cleanly in bottom frame without overlapping battlefield hexes) */}
      <div className="combat-bottom-dock hud-glass">
        {/* Compact 3-Move Live Combat Ticker + Click-to-Expand Full Log */}
        <div className="combat-live-ticker">
          {(() => {
            const recentThree = combat.log.slice(-3).reverse();
            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <div
                  className="combat-ticker-lines"
                  style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}
                >
                  {recentThree.length === 0 ? (
                    <div className="combat-ticker-row" style={{ color: 'var(--text-muted)' }}>
                      <IconScrollText size={11} style={{ flexShrink: 0 }} />
                      <span className="combat-ticker-text">Battle joined — awaiting opening move</span>
                    </div>
                  ) : (
                    recentThree.map((entry, idx) => {
                      const vis = getCombatTickerVisual(entry);
                      return (
                        <div
                          key={entry.id}
                          className="combat-ticker-row"
                          style={{
                            color: vis.color,
                            opacity: idx === 0 ? 1 : idx === 1 ? 0.82 : 0.66,
                          }}
                          title={`Round ${entry.round}: ${entry.text}`}
                        >
                          {vis.icon}
                          <span className="combat-ticker-text">
                            <span style={{ color: 'var(--text-muted)', marginRight: 4 }}>
                              R{entry.round}
                            </span>
                            {entry.text}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                <button
                  type="button"
                  className={`hud-icon-btn combat-log-toggle-btn ${logExpanded ? 'active' : ''}`}
                  style={{
                    height: 38,
                    padding: '0 6px',
                    flexDirection: 'column',
                    gap: 1,
                    fontSize: '0.6rem',
                    flexShrink: 0,
                  }}
                  onClick={() => setLogExpanded((v) => !v)}
                  aria-label="Toggle Combat Log"
                  aria-expanded={logExpanded}
                  title={logExpanded ? 'Collapse full combat log' : 'Expand full combat log'}
                >
                  <IconScrollText size={12} />
                  <span>{combat.log.length}</span>
                  {logExpanded ? <IconChevronDown size={10} /> : <IconChevronUp size={10} />}
                </button>
              </div>
            );
          })()}
        </div>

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
              <RichTooltip
                key={unit.id}
                content={
                  cr ? (
                    <CreatureTooltipBody
                      creature={cr}
                      count={unit.count}
                      liveUnit={unit}
                      assets={assets}
                    />
                  ) : null
                }
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onInspectUnit?.(unit)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onInspectUnit?.(unit);
                    }
                  }}
                  style={{
                    position: 'relative',
                    padding: 3,
                    borderRadius: 8,
                    border: `2px solid ${isActive ? '#f7dc84' : sideColor}`,
                    background: isActive
                      ? 'rgba(247, 220, 132, 0.22)'
                      : 'rgba(10, 12, 20, 0.8)',
                    boxShadow: isActive ? '0 0 14px rgba(247, 220, 132, 0.48)' : 'none',
                    flexShrink: 0,
                    opacity: unit.hasActedThisRound ? 0.55 : 1,
                    cursor: 'pointer',
                  }}
                >
                  <SafePortraitImg
                    src={assets?.getCreaturePortraitUrl?.(unit.creatureId)}
                    fallbackSrc={assets?.getCreatureFallbackUrl?.(unit.creatureId)}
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
              </RichTooltip>
            );
          })}
        </div>

        {/* Action Buttons with Rich Tooltips */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <RichTooltip content="Delay this stack’s turn until the end of the round in reverse speed order (Hotkey: W)">
            <button
              type="button"
              className="hud-icon-btn"
              disabled={!canWait}
              onClick={onWait}
            >
              <IconHourglass size={14} />
              <span>Wait (W)</span>
            </button>
          </RichTooltip>
          <RichTooltip content="End stack’s turn and gain +20% Defense until its next turn (Hotkey: D)">
            <button
              type="button"
              className="hud-icon-btn"
              disabled={!canAct}
              onClick={onDefend}
            >
              <IconShield size={14} />
              <span>Defend (D)</span>
            </button>
          </RichTooltip>
          <RichTooltip content={spellDisabledTooltip}>
            <span style={{ display: 'inline-flex' }}>
              <button
                type="button"
                className={`hud-icon-btn ${selectedSpellId ? 'active' : ''}`}
                disabled={!canOpenSpellbook}
                onClick={onOpenSpellbook}
              >
                <IconChronicleBook size={14} />
                <span>Spells (C)</span>
              </button>
            </span>
          </RichTooltip>
          <RichTooltip content="Toggle tactical Auto-Combat AI control (Hotkey: Q)">
            <button
              type="button"
              className={`hud-icon-btn ${effectiveAuto ? 'active' : ''}`}
              disabled={combat.phase !== 'active'}
              onClick={onToggleAutoCombat}
            >
              <IconAutoBattle size={14} />
              <span>Auto (Q)</span>
            </button>
          </RichTooltip>
          <button
            type="button"
            className={`hud-icon-btn hud-inspect-btn ${inspectMode ? 'active' : ''}`}
            aria-pressed={inspectMode}
            aria-label="Toggle Inspect Mode"
            title="Toggle Inspect Mode — tap any unit or button to inspect"
            onClick={toggleInspectMode}
            style={{ minWidth: 32, fontWeight: 800 }}
          >
            ?
          </button>
          {onOpenPause && (
            <button
              type="button"
              className="hud-icon-btn"
              aria-label="Open Settings & Pause Menu"
              title="Settings, Audio, Graphics Quality & Pause (Hotkey: P / Esc)"
              onClick={onOpenPause}
              style={{ minWidth: 32 }}
            >
              <IconPauseMenu size={14} />
            </button>
          )}
          <RichTooltip content="Flee the battlefield — hero survives to be re-hired at a Tavern, but remaining troops are lost.">
            <button
              type="button"
              className="hud-icon-btn"
              disabled={!canAct}
              onClick={onRetreat}
            >
              <IconFlagRetreat size={14} />
              <span>Retreat</span>
            </button>
          </RichTooltip>
          <RichTooltip
            content={
              combat.surrenderCost
                ? `Pay ${formatNumber(combat.surrenderCost)} Gold ransom to keep your hero and surviving army.`
                : 'Surrender is only available when fighting an enemy hero.'
            }
          >
            <span style={{ display: 'inline-flex' }}>
              <button
                type="button"
                className="hud-icon-btn"
                disabled={!canSurrender}
                onClick={onSurrender}
              >
                <IconHandshake size={14} />
                <span>
                  Surrender{combat.surrenderCost ? ` (${formatNumber(combat.surrenderCost)}g)` : ''}
                </span>
              </button>
            </span>
          </RichTooltip>
        </div>
      </div>

      {/* Full HD Chronicle Battle Outcome Modal */}
      {combat.phase === 'ended' && combat.outcome && (() => {
        const outcome = combat.outcome;
        const outcomeExt = outcome as typeof outcome & {
          attackerSurviving?: ArmySlot[];
          defenderSurviving?: ArmySlot[];
          attackerEffectiveXpGained?: number;
          defenderEffectiveXpGained?: number;
          attackerLeveledUp?: boolean;
          attackerLevelBefore?: number;
          attackerLevelAfter?: number;
          defenderLeveledUp?: boolean;
          defenderLevelBefore?: number;
          defenderLevelAfter?: number;
          lootedResources?: PartialResourceBundle;
          lootedCreatures?: ArmySlot;
        };

        // Compute surviving armies from live combat units if engine didn't populate explicitly
        const deriveSurviving = (side: 'attacker' | 'defender'): ArmySlot[] => {
          const totals = new Map<CreatureId, number>();
          for (const u of combat.units) {
            if (u.side === side && u.count > 0 && !u.isClone && !u.isSummoned) {
              totals.set(u.creatureId, (totals.get(u.creatureId) ?? 0) + u.count);
            }
          }
          return Array.from(totals.entries()).map(([creatureId, count]) => ({
            creatureId,
            count,
          }));
        };

        const attackerSurviving = outcomeExt.attackerSurviving ?? deriveSurviving('attacker');
        const defenderSurviving = outcomeExt.defenderSurviving ?? deriveSurviving('defender');
        const lootedResourceEntries = getCostEntries(outcomeExt.lootedResources);
        const attackerEffectiveXp =
          outcomeExt.attackerEffectiveXpGained ??
          computeEffectiveXpFallback(attackerHero, outcome.attackerXpGained);
        const defenderEffectiveXp =
          outcomeExt.defenderEffectiveXpGained ??
          computeEffectiveXpFallback(defenderHero, outcome.defenderXpGained);

        const renderMonsterRow = (
          items: ArmySlot[],
          prefix: string,
          badgeColor: string,
          emptyText: string,
        ) =>
          items.length === 0 ? (
            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{emptyText}</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {items.map((slot, idx) => {
                const cr = creaturesById[slot.creatureId];
                return (
                  <RichTooltip
                    key={`${slot.creatureId}-${idx}`}
                    content={
                      cr ? (
                        <CreatureTooltipBody creature={cr} count={slot.count} assets={assets} />
                      ) : null
                    }
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: 48,
                        height: 48,
                        borderRadius: 7,
                        border: `1px solid ${badgeColor}66`,
                        overflow: 'hidden',
                        background: '#0b0e18',
                      }}
                    >
                      <SafePortraitImg
                        src={assets?.getCreaturePortraitUrl?.(slot.creatureId)}
                        fallbackSrc={assets?.getCreatureFallbackUrl?.(slot.creatureId)}
                        alt={cr?.name ?? slot.creatureId}
                        size={46}
                        accent={badgeColor}
                        rounded={6}
                      />
                      <span
                        className="army-slot-count"
                        style={{
                          top: 2,
                          right: 2,
                          fontSize: '0.62rem',
                          color: badgeColor,
                          padding: '0 4px',
                        }}
                      >
                        {prefix}
                        {slot.count}
                      </span>
                    </div>
                  </RichTooltip>
                );
              })}
            </div>
          );

        const renderHeroChronicleCard = (
          side: 'attacker' | 'defender',
          hero: HeroState | null,
          baseXpGained: number,
          effectiveXpGained: number,
          losses: ArmySlot[],
          surviving: ArmySlot[],
        ) => {
          const isAtk = side === 'attacker';
          const borderCol = isAtk ? 'rgba(59, 130, 246, 0.45)' : 'rgba(239, 68, 68, 0.45)';
          const bgCol = isAtk ? 'rgba(59, 130, 246, 0.08)' : 'rgba(239, 68, 68, 0.08)';
          const equippedArts = hero
            ? ARTIFACT_SLOTS.map((s) => hero.equipment[s]).filter(
                (id): id is ArtifactId => Boolean(id),
              )
            : [];
          const xpDisplay = hero
            ? computeProjectedHeroXpDisplay(
                hero,
                effectiveXpGained,
                isAtk ? outcomeExt.attackerLevelBefore : outcomeExt.defenderLevelBefore,
                isAtk ? outcomeExt.attackerLevelAfter : outcomeExt.defenderLevelAfter,
                isAtk ? outcomeExt.attackerLeveledUp : outcomeExt.defenderLeveledUp,
              )
            : null;
          const learningBonusXp = Math.max(0, effectiveXpGained - baseXpGained);

          return (
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                background: bgCol,
                border: `1px solid ${borderCol}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 9,
              }}
            >
              {/* Hero Header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <SafePortraitImg
                  src={
                    hero
                      ? assets?.getHeroPortraitUrl?.(hero.templateId, hero.faction)
                      : undefined
                  }
                  fallbackSrc={
                    hero
                      ? assets?.getHeroFallbackUrl?.(hero.templateId, hero.faction)
                      : undefined
                  }
                  alt={hero?.name ?? (isAtk ? 'Attacker' : 'Defender')}
                  size={54}
                  accent={hero ? getFactionMeta(hero.faction).accentHex : isAtk ? '#3b82f6' : '#ef4444'}
                  rounded={9}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <strong className="font-display" style={{ fontSize: '0.94rem', color: 'var(--gold-bright)' }}>
                      {hero?.name ?? (isAtk ? 'Attacking Force' : combat.townId ? 'Town Garrison' : 'Neutral Host')}
                    </strong>
                    {effectiveXpGained > 0 && (
                      <RichTooltip
                        content={
                          learningBonusXp > 0
                            ? `Base XP: +${formatNumber(baseXpGained)} · Learning Bonus: +${formatNumber(learningBonusXp)}`
                            : `Combat Experience Awarded: +${formatNumber(effectiveXpGained)} XP`
                        }
                      >
                        <span
                          className="pill-badge"
                          style={{ background: 'rgba(56, 189, 248, 0.18)', color: '#93c5fd' }}
                        >
                          +{formatNumber(effectiveXpGained)} XP
                          {learningBonusXp > 0 ? ' (Lrn)' : ''}
                        </span>
                      </RichTooltip>
                    )}
                  </div>
                  {hero ? (
                    <>
                      <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                        Lv.{xpDisplay?.leveledUp
                          ? `${xpDisplay.levelBefore} → ${xpDisplay.levelAfter}`
                          : hero.level}{' '}
                        {hero.heroClassLabel ?? humanizeId(hero.heroClass)} · A:{hero.stats.attack} D:
                        {hero.stats.defense} P:{hero.stats.power} K:{hero.stats.knowledge}
                      </div>
                      {xpDisplay && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <div className="homm-bar-track" style={{ flex: 1, height: 6 }}>
                              <div
                                className="homm-bar-fill"
                                style={{
                                  width: `${xpDisplay.pct}%`,
                                  background: 'linear-gradient(90deg, #d4af37, #fef08a)',
                                }}
                              />
                            </div>
                            {xpDisplay.leveledUp && (
                              <span
                                className="pill-badge"
                                style={{
                                  background: 'rgba(247, 220, 132, 0.25)',
                                  border: '1px solid #f7dc84',
                                  color: '#fef08a',
                                  fontWeight: 700,
                                }}
                              >
                                ★ LEVEL UP!
                              </span>
                            )}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              fontSize: '0.62rem',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <span>
                              XP: {formatNumber(xpDisplay.projectedXp)} /{' '}
                              {formatNumber(xpDisplay.nextLevelXp)}
                            </span>
                            {learningBonusXp > 0 && (
                              <span style={{ color: '#93c5fd' }}>
                                +{formatNumber(learningBonusXp)} Learning
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                      {combat.siege ? 'Fortified Defenders' : 'Wandering Guardians'}
                    </div>
                  )}
                </div>
              </div>

              {/* Equipped Artifacts Strip */}
              {equippedArts.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.64rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Gear:
                  </span>
                  {equippedArts.map((artId, idx) => {
                    const art = artifactsById[artId];
                    return (
                      <RichTooltip
                        key={`${artId}-${idx}`}
                        content={
                          art ? (
                            <div style={{ width: 210 }}>
                              <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                                {art.name}
                              </strong>
                              <div style={{ fontSize: '0.72rem', marginTop: 3 }}>
                                {art.description}
                              </div>
                            </div>
                          ) : null
                        }
                      >
                        <div>
                          <SafePortraitImg
                            src={assets?.getArtifactIconUrl?.(artId)}
                            alt={art?.name ?? artId}
                            size={24}
                            rounded={4}
                          />
                        </div>
                      </RichTooltip>
                    );
                  })}
                </div>
              )}

              {/* Casualties */}
              <div>
                <div className="hud-section-header" style={{ marginBottom: 4 }}>
                  <span>Casualties</span>
                </div>
                {renderMonsterRow(losses, '-', '#f87171', 'No losses sustained!')}
              </div>

              {/* Surviving Army */}
              <div>
                <div className="hud-section-header" style={{ marginBottom: 4 }}>
                  <span>Surviving Army</span>
                </div>
                {renderMonsterRow(surviving, '×', '#4ade80', 'Army vanquished')}
              </div>
            </div>
          );
        };

        return (
          <div className="homm-modal-backdrop" style={{ zIndex: 60 }}>
            <div
              className="homm-modal-window hud-glass-strong"
              style={{ width: 780, maxWidth: '96vw' }}
            >
              <div className="homm-modal-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {outcome.winner === 'attacker' ? (
                    <IconTrophyChalice size={24} color="#f7dc84" />
                  ) : (
                    <IconSkull size={24} color="#f87171" />
                  )}
                  <div>
                    <h2 style={{ fontSize: '1.18rem' }}>
                      {outcome.winner === 'attacker'
                        ? 'Glorious Victory!'
                        : outcome.winner === 'defender'
                          ? 'Defeat on the Field'
                          : 'Battle Concluded'}
                    </h2>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      Battle Chronicle · {humanizeId(outcome.reason)} · {combat.round} Rounds
                    </div>
                  </div>
                </div>
              </div>

              <div
                className="homm-modal-body"
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                {/* Side-by-Side Attacker vs Defender Chronicle */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                    gap: 12,
                  }}
                >
                  {renderHeroChronicleCard(
                    'attacker',
                    attackerHero,
                    outcome.attackerXpGained,
                    attackerEffectiveXp,
                    outcome.attackerLosses,
                    attackerSurviving,
                  )}
                  {renderHeroChronicleCard(
                    'defender',
                    defenderHero,
                    outcome.defenderXpGained,
                    defenderEffectiveXp,
                    outcome.defenderLosses,
                    defenderSurviving,
                  )}
                </div>

                {/* Necromancy Raised Undead */}
                {outcome.raisedUndead && outcome.raisedUndead.count > 0 && (
                  <div
                    style={{
                      padding: '9px 12px',
                      borderRadius: 9,
                      background: 'rgba(74, 222, 128, 0.1)',
                      border: '1px solid rgba(74, 222, 128, 0.42)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <SafePortraitImg
                      src={assets?.getCreaturePortraitUrl?.(outcome.raisedUndead.creatureId)}
                      fallbackSrc={assets?.getCreatureFallbackUrl?.(
                        outcome.raisedUndead.creatureId,
                      )}
                      alt={outcome.raisedUndead.creatureId}
                      size={40}
                      accent="#4ade80"
                      rounded={6}
                    />
                    <div style={{ fontSize: '0.82rem' }}>
                      <strong style={{ color: '#86efac' }}>Necromancy Raised:</strong>{' '}
                      <strong style={{ color: '#fef08a' }}>
                        +{outcome.raisedUndead.count}{' '}
                        {creaturesById[outcome.raisedUndead.creatureId]?.pluralName ??
                          'Skeletons'}
                      </strong>{' '}
                      joined your army from the fallen!
                    </div>
                  </div>
                )}

                {/* Spoils & Rewards (Artifacts + Resources + Creatures) */}
                {(outcome.artifactsCaptured.length > 0 ||
                  lootedResourceEntries.length > 0 ||
                  Boolean(outcomeExt.lootedCreatures && outcomeExt.lootedCreatures.count > 0) ||
                  (outcome.ransomPaid && outcome.ransomPaid > 0)) && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 9,
                      background: 'rgba(212, 175, 55, 0.1)',
                      border: '1px solid rgba(212, 175, 55, 0.38)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div className="hud-section-header" style={{ marginBottom: 0 }}>
                      <span>Spoils &amp; Rewards</span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
                      {lootedResourceEntries.map(({ resource, amount }) => (
                        <span
                          key={resource}
                          className="pill-badge"
                          style={{
                            background: 'rgba(15, 23, 42, 0.8)',
                            border: '1px solid rgba(212, 175, 55, 0.35)',
                            color: '#fde68a',
                            padding: '3px 8px 3px 5px',
                          }}
                        >
                          <ResourceSvgIcon type={resource} size={15} />
                          <span>+{formatNumber(amount)}</span>
                        </span>
                      ))}
                      {outcome.artifactsCaptured.map((artId) => {
                        const artDef = artifactsById[artId];
                        return (
                          <RichTooltip
                            key={artId}
                            content={artDef?.description ?? 'Captured artifact'}
                          >
                            <span
                              className="pill-badge"
                              style={{
                                background: 'rgba(247, 220, 132, 0.18)',
                                border: '1px solid rgba(247, 220, 132, 0.45)',
                                color: 'var(--gold-bright)',
                                padding: '3px 8px 3px 4px',
                              }}
                            >
                              <SafePortraitImg
                                src={assets?.getArtifactIconUrl?.(artId)}
                                alt={artDef?.name ?? artId}
                                size={22}
                                rounded={4}
                              />
                              <span>{artDef?.name ?? humanizeId(artId)}</span>
                            </span>
                          </RichTooltip>
                        );
                      })}
                      {outcomeExt.lootedCreatures && outcomeExt.lootedCreatures.count > 0 && (() => {
                        const rc = outcomeExt.lootedCreatures;
                        const cDef = creaturesById[rc.creatureId];
                        return (
                          <span
                            className="pill-badge"
                            style={{
                              background: 'rgba(74, 222, 128, 0.16)',
                              border: '1px solid rgba(74, 222, 128, 0.45)',
                              color: '#86efac',
                              padding: '3px 8px 3px 4px',
                            }}
                          >
                            <SafePortraitImg
                              src={assets?.getCreaturePortraitUrl?.(rc.creatureId)}
                              fallbackSrc={assets?.getCreatureFallbackUrl?.(rc.creatureId)}
                              alt={cDef?.name ?? rc.creatureId}
                              size={22}
                              accent="#4ade80"
                              rounded={4}
                            />
                            <span>
                              +{rc.count}{' '}
                              {cDef
                                ? rc.count === 1
                                  ? cDef.name
                                  : cDef.pluralName
                                : humanizeId(rc.creatureId)}
                            </span>
                          </span>
                        );
                      })()}
                      {outcome.ransomPaid && outcome.ransomPaid > 0 && (
                        <span style={{ fontSize: '0.78rem', color: 'var(--gold-bright)' }}>
                          Surrender ransom paid: {formatNumber(outcome.ransomPaid)} Gold
                        </span>
                      )}
                    </div>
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
        );
      })()}
    </div>
  );
};
