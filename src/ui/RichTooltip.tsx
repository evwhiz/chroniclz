import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconCheck,
  IconCrossedSwords,
  IconExchangeArrows,
  IconHorseshoe,
  IconLock,
  IconShield,
  IconSkull,
  IconSparkleStar,
  IconZap,
} from './FantasyIcons';
import {
  getFactionMeta,
  MAX_ARMY_SLOTS,
  MINE_DAILY_YIELD,
  PLAYER_COLOR_HEX,
  RESOURCE_META,
  SPELL_SCHOOL_META,
  TERRAIN_MOVEMENT_COST,
  type AdventureObject,
  type ArtifactDefinition,
  type ArtifactId,
  type BuildingDefinition,
  type BuildingId,
  type CombatUnit,
  type CreatureAbilityId,
  type CreatureDefinition,
  type CreatureId,
  type FactionId,
  type HeroState,
  type MapTile,
  type PlayerState,
  type ResourceBundle,
  type SkillMastery,
  type SpellDefinition,
  type TownState,
} from '../core';
import {
  CREATURE_ABILITY_INFO,
  FactionCrestSvg,
  ResourceSvgIcon,
  SafePortraitImg,
  formatNumber,
  formatWisdomRequirementLabel,
  getCostEntries,
  getCreatureAccentHex,
  getHeroEffectiveStats,
  getMonsterQuantityTier,
  getSpellMasteryForHero,
  getTownTierSummary,
  heroMeetsWisdomTier,
  humanizeId,
  type UiAssetResolver,
} from './uiHelpers';
import {
  computeEnemyStackDamageRange,
  computeHeroArmyDamageRange,
  computeUnitEffectiveStats,
  formatAbilityShortLabel,
  type MoveCostPreview,
  type ThreatAssessment,
} from './hudLogic';
import { useTouchInspect } from './TouchInspectContext';

// -----------------------------------------------------------------------------
// 1. Viewport-Clamped Floating Portal Card (Used by RichTooltip & Canvas Hovers)
// -----------------------------------------------------------------------------

export interface TooltipBounds {
  minX?: number;
  maxX?: number;
  minY?: number;
  maxY?: number;
}

export interface FloatingTooltipCardProps {
  x: number;
  y: number;
  offsetX?: number;
  offsetY?: number;
  bounds?: TooltipBounds;
  children: React.ReactNode;
}

export const FloatingTooltipCard: React.FC<FloatingTooltipCardProps> = ({
  x,
  y,
  offsetX = 14,
  offsetY = 14,
  bounds,
  children,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({
    left: x + offsetX,
    top: y + offsetY,
  });

  useLayoutEffect(() => {
    const el = cardRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minX = bounds?.minX ?? 10;
    const maxX = bounds?.maxX ?? vw - 10;
    const minY = bounds?.minY ?? 10;
    const maxY = bounds?.maxY ?? vh - 10;

    const w = el ? el.offsetWidth : 280;
    const h = el ? el.offsetHeight : 140;

    let left = x + offsetX;
    let top = y + offsetY;

    if (left + w > maxX) {
      left = x - w - offsetX;
    }
    if (top + h > maxY) {
      top = y - h - offsetY;
    }
    left = Math.max(minX, Math.min(Math.max(minX, maxX - w), left));
    top = Math.max(minY, Math.min(Math.max(minY, maxY - h), top));

    setPos({ left, top });
  }, [x, y, offsetX, offsetY, bounds?.minX, bounds?.maxX, bounds?.minY, bounds?.maxY, children]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={cardRef}
      className="rich-tooltip-portal"
      style={{ left: pos.left, top: pos.top }}
    >
      <div className="rich-tooltip-card">{children}</div>
    </div>,
    document.body,
  );
};

// -----------------------------------------------------------------------------
// 2. Declarative <RichTooltip> Wrapper Component
// -----------------------------------------------------------------------------

export interface RichTooltipProps {
  content: React.ReactNode | null | undefined;
  delayMs?: number;
  disabled?: boolean;
  style?: React.CSSProperties;
  className?: string;
  children: React.ReactNode;
}

export const RichTooltip: React.FC<RichTooltipProps> = ({
  content,
  delayMs = 130,
  disabled = false,
  style,
  className,
  children,
}) => {
  const { inspectMode, activeTooltipId, setActiveTooltipId } = useTouchInspect();
  const instanceIdRef = useRef<string>(`tt_${Math.random().toString(36).slice(2, 10)}`);
  const [hoverVisible, setHoverVisible] = useState(false);
  const [coords, setCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

  const touchVisible = activeTooltipId === instanceIdRef.current;
  const visible = hoverVisible || touchVisible;

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(
    () => () => {
      clearTimer();
      clearLongPressTimer();
    },
    [],
  );

  // Dismiss open touch tooltip when tapping outside its wrapper
  useEffect(() => {
    if (!touchVisible) return;
    const onOutsidePointerDown = (e: PointerEvent) => {
      if (wrapperRef.current && wrapperRef.current.contains(e.target as Node)) return;
      setActiveTooltipId(null);
    };
    window.addEventListener('pointerdown', onOutsidePointerDown, true);
    return () => window.removeEventListener('pointerdown', onOutsidePointerDown, true);
  }, [touchVisible, setActiveTooltipId]);

  if (!content || disabled) {
    return <>{children}</>;
  }

  return (
    <div
      ref={wrapperRef}
      className={className}
      style={{ display: 'inline-flex', minWidth: 0, ...style }}
      onMouseEnter={(e) => {
        if (touchVisible) return;
        setCoords({ x: e.clientX, y: e.clientY });
        clearTimer();
        timerRef.current = window.setTimeout(() => setHoverVisible(true), delayMs);
      }}
      onMouseMove={(e) => {
        if (touchVisible) return;
        setCoords({ x: e.clientX, y: e.clientY });
      }}
      onMouseLeave={() => {
        clearTimer();
        setHoverVisible(false);
      }}
      onMouseDown={() => {
        clearTimer();
        setHoverVisible(false);
      }}
      onPointerDown={(e) => {
        suppressNextClickRef.current = false;
        clearLongPressTimer();

        if (inspectMode) {
          setCoords({ x: e.clientX, y: e.clientY });
          setActiveTooltipId(instanceIdRef.current);
          suppressNextClickRef.current = true;
          return;
        }

        if (e.pointerType === 'mouse') return;
        touchStartRef.current = { x: e.clientX, y: e.clientY };

        const sx = e.clientX;
        const sy = e.clientY;
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTimerRef.current = null;
          setCoords({ x: sx, y: sy });
          setActiveTooltipId(instanceIdRef.current);
          suppressNextClickRef.current = true;
        }, 350);
      }}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' || !touchStartRef.current) return;
        if (
          Math.hypot(e.clientX - touchStartRef.current.x, e.clientY - touchStartRef.current.y) > 10
        ) {
          clearLongPressTimer();
          touchStartRef.current = null;
        }
      }}
      onPointerUp={(e) => {
        if (e.pointerType === 'mouse') return;
        clearLongPressTimer();
        touchStartRef.current = null;
      }}
      onPointerCancel={() => {
        clearLongPressTimer();
        touchStartRef.current = null;
        suppressNextClickRef.current = false;
      }}
      onClickCapture={(e) => {
        if (inspectMode || suppressNextClickRef.current) {
          e.preventDefault();
          e.stopPropagation();
          suppressNextClickRef.current = false;
        }
      }}
    >
      {children}
      {visible && (
        <FloatingTooltipCard x={coords.x} y={coords.y}>
          {content}
        </FloatingTooltipCard>
      )}
    </div>
  );
};

// -----------------------------------------------------------------------------
// 3. Structured Tooltip Bodies & Reusable Tactical Badges
// -----------------------------------------------------------------------------

export const StatBaseModValue: React.FC<{ base: number; mod: number }> = ({ base, mod }) => {
  if (mod === base) {
    return <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{base}</strong>;
  }
  return (
    <span style={{ fontVariantNumeric: 'tabular-nums' }}>
      <strong>{base}</strong>{' '}
      <span className={mod > base ? 'hud-stat-mod-up' : 'hud-stat-mod-down'}>
        ({mod})
      </span>
    </span>
  );
};

export const AbilityBadgesRow: React.FC<{
  abilities: CreatureAbilityId[];
  maxVisible?: number;
}> = ({ abilities, maxVisible = 6 }) => {
  if (abilities.length === 0) return null;
  const shown = abilities.slice(0, maxVisible);
  const extra = abilities.length - shown.length;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
      {shown.map((ab) => (
        <span key={ab} className="hud-ability-pill">
          {formatAbilityShortLabel(ab)}
        </span>
      ))}
      {extra > 0 && (
        <span className="hud-ability-pill" style={{ color: 'var(--gold-bright)' }}>
          +{extra}
        </span>
      )}
    </div>
  );
};

export const ThreatBadge: React.FC<{ threat: ThreatAssessment }> = ({ threat }) => {
  const Icon =
    threat.level === 'deadly'
      ? IconSkull
      : threat.level === 'high' || threat.level === 'moderate'
        ? IconCrossedSwords
        : IconShield;
  return (
    <span
      className="pill-badge"
      style={{
        background: threat.bg,
        border: `1px solid ${threat.border}`,
        color: threat.color,
        fontSize: '0.67rem',
        fontWeight: 700,
      }}
    >
      <Icon size={11} />
      <span>Threat: {threat.label}</span>
    </span>
  );
};

export const MoveCostBadge: React.FC<{ moveCost: MoveCostPreview }> = ({ moveCost }) => {
  const text = !moveCost.reachable
    ? 'Unreachable'
    : moveCost.canReachThisTurn
      ? `${formatNumber(moveCost.totalCost)} MP · This turn`
      : `${formatNumber(moveCost.totalCost)} MP · ${moveCost.turnsRequired}t`;
  const color = !moveCost.reachable
    ? '#f87171'
    : moveCost.canReachThisTurn
      ? '#86efac'
      : '#fde68a';
  const bg = !moveCost.reachable
    ? 'rgba(185, 28, 28, 0.22)'
    : moveCost.canReachThisTurn
      ? 'rgba(22, 163, 74, 0.18)'
      : 'rgba(202, 138, 4, 0.18)';
  const border = !moveCost.reachable
    ? 'rgba(248, 113, 113, 0.45)'
    : moveCost.canReachThisTurn
      ? 'rgba(74, 222, 128, 0.45)'
      : 'rgba(250, 204, 21, 0.45)';
  return (
    <span
      className="pill-badge"
      style={{
        background: bg,
        border: `1px solid ${border}`,
        color,
        fontSize: '0.67rem',
        fontWeight: 700,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <IconHorseshoe size={11} />
      <span>{text}</span>
    </span>
  );
};

export const CreatureTooltipBody: React.FC<{
  creature: CreatureDefinition;
  count?: number;
  assets?: UiAssetResolver;
  liveUnit?: CombatUnit | null;
  ownerHero?: HeroState | null;
  artifactsById?: Record<string, ArtifactDefinition>;
}> = ({ creature, count, assets, liveUnit, ownerHero, artifactsById }) => {
  const accent = getCreatureAccentHex(creature.faction);
  const eff = computeUnitEffectiveStats(creature, {
    count,
    ownerHero,
    artifactsById,
    liveUnit,
  });
  const effectiveCount = Math.max(1, count ?? liveUnit?.count ?? 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, width: 292 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <SafePortraitImg
          src={assets?.getCreaturePortraitUrl?.(creature.id)}
          fallbackSrc={assets?.getCreatureFallbackUrl?.(creature.id)}
          alt={creature.name}
          size={48}
          accent={accent}
          rounded={8}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <strong className="font-display" style={{ color: 'var(--gold-bright)', fontSize: '0.88rem' }}>
              {creature.name}
            </strong>
            {count !== undefined && (
              <span
                className="pill-badge"
                style={{ background: 'rgba(212,175,55,0.2)', color: 'var(--gold-bright)' }}
              >
                ×{formatNumber(count)}
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
            Tier {creature.tier} · {humanizeId(creature.faction)} · Growth +{creature.weeklyGrowth}/wk
          </div>
        </div>
      </div>

      {/* Stat Grid (Base (Modified)) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '4px 6px',
          padding: '6px 8px',
          borderRadius: 6,
          background: 'rgba(5, 8, 16, 0.72)',
          border: '1px solid rgba(217, 178, 76, 0.24)',
          fontSize: '0.71rem',
        }}
      >
        <div>
          <span style={{ color: '#94a3b8' }}>Atk </span>
          <StatBaseModValue base={eff.attackBase} mod={eff.attackMod} />
        </div>
        <div>
          <span style={{ color: '#94a3b8' }}>Def </span>
          <StatBaseModValue base={eff.defenseBase} mod={eff.defenseMod} />
        </div>
        <div>
          <span style={{ color: '#94a3b8' }}>Spd </span>
          <StatBaseModValue base={eff.speedBase} mod={eff.speedMod} />
        </div>
        <div>
          <span style={{ color: '#94a3b8' }}>HP </span>
          <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
            {eff.currentHp !== undefined ? `${eff.currentHp}/${eff.maxHp}` : eff.hp}
          </strong>
        </div>
        <div>
          <span style={{ color: '#94a3b8' }}>Dmg </span>
          <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
            {eff.minDamage}–{eff.maxDamage}
          </strong>
        </div>
        <div>
          <span style={{ color: '#94a3b8' }}>Shots </span>
          <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
            {eff.shots > 0
              ? eff.shotsRemaining !== undefined
                ? `${eff.shotsRemaining}/${eff.shots}`
                : eff.shots
              : '—'}
          </strong>
        </div>
        {effectiveCount > 1 && (
          <div style={{ gridColumn: '1 / -1', borderTop: '1px solid rgba(148,163,184,0.16)', paddingTop: 3, color: '#fde68a', fontVariantNumeric: 'tabular-nums' }}>
            Stack Damage: <strong>{formatNumber(eff.stackMinDamage)}–{formatNumber(eff.stackMaxDamage)}</strong>
          </div>
        )}
      </div>

      {/* Compact Ability Badges */}
      <AbilityBadgesRow abilities={creature.abilities} maxVisible={8} />

      {/* Live Status Effects (Combat only) */}
      {liveUnit && liveUnit.statusEffects.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {liveUnit.statusEffects.map((effItem, idx) => (
            <span
              key={`${effItem.type}-${idx}`}
              className="pill-badge"
              style={{
                background: 'rgba(56, 189, 248, 0.16)',
                color: '#bae6fd',
                border: '1px solid rgba(56, 189, 248, 0.35)',
              }}
            >
              {humanizeId(effItem.type)} ({effItem.remainingRounds}r)
            </span>
          ))}
        </div>
      )}

      {/* Abilities with Human Descriptions */}
      {creature.abilities.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {creature.abilities.map((ab) => {
            const info = CREATURE_ABILITY_INFO[ab];
            return (
              <div
                key={ab}
                style={{
                  fontSize: '0.68rem',
                  padding: '3px 6px',
                  borderRadius: 4,
                  background: 'rgba(212, 175, 55, 0.06)',
                  borderLeft: `2px solid ${accent}`,
                }}
              >
                <strong style={{ color: 'var(--text-parchment)' }}>
                  {info?.name ?? humanizeId(ab)}:
                </strong>{' '}
                <span style={{ color: 'var(--text-secondary)' }}>
                  {info?.description ?? ''}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const HeroTooltipBody: React.FC<{
  hero: HeroState;
  creaturesById: Record<CreatureId, CreatureDefinition>;
  artifactsById?: Record<ArtifactId, ArtifactDefinition>;
  assets?: UiAssetResolver;
  exchangeHint?: string | null;
  threat?: ThreatAssessment | null;
  moveCost?: MoveCostPreview | null;
  isEnemy?: boolean;
}> = ({
  hero,
  creaturesById,
  artifactsById,
  assets,
  exchangeHint,
  threat,
  moveCost,
  isEnemy = false,
}) => {
  const factionMeta = getFactionMeta(hero.faction);
  const effective = getHeroEffectiveStats(hero, artifactsById);
  const dmgRange = computeHeroArmyDamageRange(hero.army, creaturesById);
  const movePct = Math.max(0, Math.min(100, (hero.movement / Math.max(1, hero.maxMovement)) * 100));
  const manaPct = Math.max(0, Math.min(100, (hero.mana / Math.max(1, hero.maxMana)) * 100));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, width: 304 }}>
      {exchangeHint && (
        <div
          style={{
            padding: '5px 8px',
            borderRadius: 6,
            background: 'rgba(56, 189, 248, 0.16)',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            color: '#bae6fd',
            fontSize: '0.72rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <IconExchangeArrows size={13} />
          <span>{exchangeHint}</span>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
        <SafePortraitImg
          src={assets?.getHeroPortraitUrl?.(hero.templateId, hero.faction)}
          fallbackSrc={assets?.getHeroFallbackUrl?.(hero.templateId, hero.faction)}
          alt={hero.name}
          size={46}
          accent={factionMeta.accentHex}
          rounded={8}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <strong className="font-display" style={{ color: 'var(--gold-bright)', fontSize: '0.88rem' }}>
              {hero.name}
            </strong>
            <span style={{ fontSize: '0.7rem', color: factionMeta.accentHex, fontWeight: 700 }}>
              Lv.{hero.level}
            </span>
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
            {hero.heroClassLabel ?? humanizeId(hero.heroClass)} · {hero.specialty.label}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-primary)', marginTop: 2 }}>
            Atk <StatBaseModValue base={hero.stats.attack} mod={effective.total.attack} /> · Def{' '}
            <StatBaseModValue base={hero.stats.defense} mod={effective.total.defense} /> · Pow{' '}
            <StatBaseModValue base={hero.stats.power} mod={effective.total.power} /> · Knw{' '}
            <StatBaseModValue base={hero.stats.knowledge} mod={effective.total.knowledge} />
          </div>
        </div>
      </div>

      {/* Tactical Intel Bar (Threat, Army Damage Range, Movement Cost) */}
      {(isEnemy || threat || moveCost) && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 4,
            padding: '5px 7px',
            borderRadius: 6,
            background: 'rgba(5, 8, 16, 0.72)',
            border: '1px solid rgba(217, 178, 76, 0.24)',
          }}
        >
          {threat && <ThreatBadge threat={threat} />}
          {moveCost && <MoveCostBadge moveCost={moveCost} />}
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

      {/* Movement & Mana */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: '0.68rem' }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
            <span style={{ color: 'var(--text-secondary)' }}>Movement</span>
            <span style={{ color: '#86efac' }}>
              {Math.round(hero.movement)}/{Math.round(hero.maxMovement)}
            </span>
          </div>
          <div className="homm-bar-track">
            <div className="homm-bar-fill" style={{ width: `${movePct}%`, background: '#22c55e' }} />
          </div>
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
            <span style={{ color: 'var(--text-secondary)' }}>Mana</span>
            <span style={{ color: '#93c5fd' }}>
              {hero.mana}/{hero.maxMana}
            </span>
          </div>
          <div className="homm-bar-track">
            <div className="homm-bar-fill" style={{ width: `${manaPct}%`, background: '#3b82f6' }} />
          </div>
        </div>
      </div>

      {/* Compact 7-Slot Army Preview */}
      <div>
        <div
          style={{
            fontSize: '0.66rem',
            textTransform: 'uppercase',
            letterSpacing: '0.07em',
            color: 'var(--gold-primary)',
            marginBottom: 4,
          }}
        >
          Army Composition
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
          {Array.from({ length: MAX_ARMY_SLOTS }).map((_, idx) => {
            const slot = hero.army[idx];
            const cr = slot ? creaturesById[slot.creatureId] : null;
            return (
              <div
                key={idx}
                style={{
                  position: 'relative',
                  height: 36,
                  borderRadius: 5,
                  background: slot ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.3)',
                  border: slot
                    ? '1px solid rgba(212,175,55,0.34)'
                    : '1px dashed rgba(255,255,255,0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                {slot && cr && (
                  <>
                    <SafePortraitImg
                      src={assets?.getCreaturePortraitUrl?.(slot.creatureId)}
                      fallbackSrc={assets?.getCreatureFallbackUrl?.(slot.creatureId)}
                      alt={cr.name}
                      size={34}
                      rounded={4}
                    />
                    <span
                      style={{
                        position: 'absolute',
                        bottom: 1,
                        right: 2,
                        padding: '0 3px',
                        borderRadius: 3,
                        background: 'rgba(6,8,14,0.88)',
                        color: 'var(--gold-bright)',
                        fontSize: '0.58rem',
                        fontWeight: 700,
                      }}
                    >
                      {slot.count}
                    </span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const MASTERY_NAMES: Record<SkillMastery, string> = {
  none: 'Untrained',
  basic: 'Basic',
  advanced: 'Advanced',
  expert: 'Expert',
};

export const SpellTooltipBody: React.FC<{
  spell: SpellDefinition;
  hero?: HeroState | null;
  assets?: UiAssetResolver;
  learnedStatus?: 'known' | 'can_learn' | 'needs_spellbook' | 'needs_wisdom';
}> = ({ spell, hero, assets, learnedStatus }) => {
  const schoolMeta = SPELL_SCHOOL_META[spell.school];
  const mastery = getSpellMasteryForHero(hero, spell);
  const activeScale = spell.scaling[mastery];
  const baseMana = spell.scaling.none.manaCost;
  const meetsWisdom = heroMeetsWisdomTier(hero, spell.tier);
  const spellPower = hero ? Math.max(1, hero.stats.power) : 1;
  const calcPower = Math.round(
    activeScale.baseValue + spellPower * activeScale.powerMultiplier,
  );
  const duration = activeScale.durationRounds ?? spellPower;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, width: 312 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <SafePortraitImg
          src={assets?.getSpellIconUrl?.(spell.id)}
          alt={spell.name}
          size={44}
          accent={schoolMeta.color}
          rounded={7}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong className="font-display" style={{ color: 'var(--gold-bright)', fontSize: '0.9rem' }}>
            {spell.name}
          </strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 2 }}>
            <span
              className="pill-badge"
              style={{
                background: `${schoolMeta.color}22`,
                color: schoolMeta.color,
                border: `1px solid ${schoolMeta.color}55`,
              }}
            >
              Level {spell.tier} · {schoolMeta.label.replace(' Magic', '')}
            </span>
            <span
              className="pill-badge"
              style={{
                background: 'rgba(255,255,255,0.07)',
                color: 'var(--text-parchment)',
              }}
            >
              {spell.context === 'combat' ? 'Combat' : 'Adventure'}
            </span>
          </div>
        </div>
      </div>

      {/* Required Wisdom & Mana Cost */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 6,
          padding: '6px 8px',
          borderRadius: 7,
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(212,175,55,0.2)',
          fontSize: '0.71rem',
        }}
      >
        <div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.64rem' }}>Required Wisdom</div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontWeight: 600,
              color: meetsWisdom || !hero ? '#86efac' : '#f87171',
            }}
          >
            {hero ? (meetsWisdom ? <IconCheck size={11} /> : <IconLock size={11} />) : null}
            {formatWisdomRequirementLabel(spell.tier)}
          </div>
        </div>
        <div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.64rem' }}>Mana Cost</div>
          <div style={{ fontWeight: 700, color: '#93c5fd' }}>
            {activeScale.manaCost} MP
            {activeScale.manaCost < baseMana && (
              <span style={{ color: '#4ade80', fontWeight: 500, marginLeft: 4 }}>
                (was {baseMana})
              </span>
            )}
          </div>
        </div>
        <div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.64rem' }}>Target</div>
          <div style={{ color: 'var(--text-parchment)' }}>{humanizeId(spell.targetType)}</div>
        </div>
        <div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.64rem' }}>Mastery</div>
          <div style={{ color: 'var(--gold-bright)', fontWeight: 600 }}>
            {MASTERY_NAMES[mastery]}
          </div>
        </div>
      </div>

      {/* Hero Calculated Power / Duration */}
      {hero && (activeScale.powerMultiplier > 0 || spell.statusEffect) && (
        <div
          style={{
            padding: '5px 8px',
            borderRadius: 6,
            background: 'rgba(56, 189, 248, 0.1)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            fontSize: '0.72rem',
            color: '#e0f2fe',
          }}
        >
          <IconSparkleStar size={11} style={{ marginRight: 5, verticalAlign: '-1px' }} />
          With Spell Power <strong>{spellPower}</strong>:{' '}
          {activeScale.powerMultiplier > 0 && (
            <strong>
              {spell.isDamageSpell ? `${calcPower} dmg` : `${calcPower} potency`}
            </strong>
          )}
          {spell.statusEffect && (
            <span>
              {activeScale.powerMultiplier > 0 ? ' · ' : ''}
              Duration <strong>{duration} rounds</strong>
            </span>
          )}
          {activeScale.massTarget && (
            <span style={{ color: '#4ade80' }}> · Mass Target</span>
          )}
        </div>
      )}

      {/* Scaling Progression */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {(['basic', 'advanced', 'expert'] as const).map((lvl) => {
          const sc = spell.scaling[lvl];
          const active = mastery === lvl;
          return (
            <div
              key={lvl}
              style={{
                fontSize: '0.69rem',
                padding: '3px 6px',
                borderRadius: 5,
                background: active ? 'rgba(212,175,55,0.14)' : 'rgba(255,255,255,0.025)',
                borderLeft: `2px solid ${active ? '#f7dc84' : 'rgba(255,255,255,0.12)'}`,
              }}
            >
              <strong style={{ color: active ? 'var(--gold-bright)' : 'var(--text-secondary)' }}>
                {MASTERY_NAMES[lvl]} ({sc.manaCost} MP):
              </strong>{' '}
              <span style={{ color: 'var(--text-primary)' }}>{sc.description}</span>
            </div>
          );
        })}
      </div>

      {learnedStatus && (
        <div
          style={{
            fontSize: '0.7rem',
            fontWeight: 600,
            color:
              learnedStatus === 'known'
                ? '#4ade80'
                : learnedStatus === 'can_learn'
                  ? '#93c5fd'
                  : '#f59e0b',
          }}
        >
          {learnedStatus === 'known'
            ? '✓ Learned in visiting hero’s Spellbook'
            : learnedStatus === 'can_learn'
              ? 'Ready to copy into Spellbook'
              : learnedStatus === 'needs_spellbook'
                ? 'Requires a Spellbook (500 Gold at Mage Guild)'
                : `Locked — requires ${formatWisdomRequirementLabel(spell.tier)}`}
        </div>
      )}
    </div>
  );
};

export const BuildingTooltipBody: React.FC<{
  building: BuildingDefinition;
  faction: FactionId;
  builtSet: Set<BuildingId>;
  allBuildings: BuildingDefinition[];
  treasury: ResourceBundle;
  builtToday: boolean;
  assets?: UiAssetResolver;
}> = ({ building, faction, builtSet, allBuildings, treasury, builtToday, assets }) => {
  const isBuilt = builtSet.has(building.id);
  const costs = getCostEntries(building.cost);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, width: 290 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
        <SafePortraitImg
          src={assets?.getBuildingIconUrl?.(building.id, faction)}
          alt={building.name}
          size={40}
          accent={getFactionMeta(faction).accentHex}
          rounded={6}
        />
        <div>
          <strong className="font-display" style={{ color: 'var(--gold-bright)', fontSize: '0.88rem' }}>
            {building.name}
          </strong>
          <div style={{ fontSize: '0.7rem', color: isBuilt ? '#4ade80' : builtToday ? '#f59e0b' : 'var(--text-secondary)' }}>
            {isBuilt
              ? '✓ Already Constructed'
              : builtToday
                ? 'Daily build limit reached (1/1 today)'
                : humanizeId(building.category)}
          </div>
        </div>
      </div>

      <div style={{ fontSize: '0.74rem', color: 'var(--text-primary)' }}>
        {building.description}
      </div>

      {building.dailyGoldIncome && (
        <div style={{ fontSize: '0.72rem', color: '#fde68a' }}>
          Income: +{formatNumber(building.dailyGoldIncome)} Gold/day
        </div>
      )}

      {building.prerequisites.length > 0 && !isBuilt && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Prerequisites
          </div>
          {building.prerequisites.map((preId) => {
            const met = builtSet.has(preId);
            const name = allBuildings.find((b) => b.id === preId)?.name ?? humanizeId(preId);
            return (
              <div
                key={preId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: '0.72rem',
                  color: met ? '#86efac' : '#f87171',
                }}
              >
                {met ? <IconCheck size={12} /> : <IconLock size={11} />}
                <span>{name}</span>
              </div>
            );
          })}
        </div>
      )}

      {!isBuilt && costs.length > 0 && (
        <div>
          <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
            Construction Cost
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {costs.map(({ resource, amount }) => {
              const have = treasury[resource] ?? 0;
              const ok = have >= amount;
              return (
                <span
                  key={resource}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    color: ok ? '#86efac' : '#f87171',
                  }}
                >
                  <ResourceSvgIcon type={resource} size={13} />
                  {formatNumber(amount)}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

// -----------------------------------------------------------------------------
// 4. Live Combat Hover Preview (Damage / Kills / Retaliation + Unit Status)
// -----------------------------------------------------------------------------

export interface CombatAttackPreviewData {
  mode: 'melee' | 'ranged';
  minDamage: number;
  maxDamage: number;
  minKills: number;
  maxKills: number;
  targetWillRetaliate: boolean;
  rangedPenalty: boolean;
  joustBonusPct: number;
}

export const CombatHoverTooltipBody: React.FC<{
  targetUnit: CombatUnit;
  targetCreature: CreatureDefinition;
  attackPreview?: CombatAttackPreviewData | null;
  assets?: UiAssetResolver;
  compact?: boolean;
}> = ({ targetUnit, targetCreature, attackPreview, assets, compact = false }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 5 : 8, width: compact ? 224 : 286 }}>
      {attackPreview && (
        <div
          style={{
            padding: compact ? '6px 8px' : '8px 10px',
            borderRadius: 8,
            background: 'linear-gradient(135deg, rgba(239,68,68,0.18), rgba(212,175,55,0.12))',
            border: '1px solid rgba(248, 113, 113, 0.5)',
            display: 'flex',
            flexDirection: 'column',
            gap: compact ? 2 : 4,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span
              className="font-display"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: '0.78rem',
                color: '#fecaca',
                fontWeight: 700,
              }}
            >
              <IconCrossedSwords size={13} />
              {attackPreview.mode === 'ranged' ? 'Ranged Volley' : 'Melee Strike'}
            </span>
            <span
              className="pill-badge"
              style={{
                background: attackPreview.targetWillRetaliate
                  ? 'rgba(245, 158, 11, 0.2)'
                  : 'rgba(34, 197, 94, 0.2)',
                color: attackPreview.targetWillRetaliate ? '#fde68a' : '#86efac',
              }}
            >
              <IconShield size={10} />
              {attackPreview.targetWillRetaliate ? 'Will Retaliate' : 'No Retaliation'}
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
            <span style={{ color: 'var(--text-secondary)' }}>Damage:</span>
            <strong style={{ color: '#fef08a' }}>
              {formatNumber(attackPreview.minDamage)}–{formatNumber(attackPreview.maxDamage)}
            </strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
            <span style={{ color: 'var(--text-secondary)' }}>Estimated Kills:</span>
            <strong style={{ color: '#fca5a5' }}>
              {attackPreview.minKills === attackPreview.maxKills
                ? `${attackPreview.minKills}`
                : `${attackPreview.minKills}–${attackPreview.maxKills}`}
            </strong>
          </div>
          {(attackPreview.rangedPenalty || attackPreview.joustBonusPct > 0) && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: '0.68rem', marginTop: 2 }}>
              {attackPreview.rangedPenalty && (
                <span style={{ color: '#fb923c' }}>Half damage (long range / wall)</span>
              )}
              {attackPreview.joustBonusPct > 0 && (
                <span style={{ color: '#4ade80' }}>
                  <IconZap size={10} style={{ verticalAlign: '-1px' }} /> +{attackPreview.joustBonusPct}% Jousting
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <CreatureTooltipBody
        creature={targetCreature}
        count={targetUnit.count}
        liveUnit={targetUnit}
        assets={assets}
      />
    </div>
  );
};

// -----------------------------------------------------------------------------
// 5. Adventure Map Tile Hover Tooltip Body (with Visited Status, ZoC, & Trade)
// -----------------------------------------------------------------------------

export interface ObjectVisitStatusInfo {
  status: 'available' | 'visited' | 'owned' | 'enemy' | 'neutral';
  label: string;
  detail?: string;
}

export interface GuardedByInfo {
  creatureId: CreatureId;
  count: number;
}

export const VisitStatusBadge: React.FC<{ info: ObjectVisitStatusInfo }> = ({ info }) => {
  const palette: Record<
    ObjectVisitStatusInfo['status'],
    { bg: string; border: string; text: string }
  > = {
    available: {
      bg: 'rgba(34, 197, 94, 0.16)',
      border: 'rgba(74, 222, 128, 0.45)',
      text: '#86efac',
    },
    visited: {
      bg: 'rgba(148, 163, 184, 0.14)',
      border: 'rgba(148, 163, 184, 0.35)',
      text: '#cbd5e1',
    },
    owned: {
      bg: 'rgba(59, 130, 246, 0.18)',
      border: 'rgba(96, 165, 250, 0.45)',
      text: '#93c5fd',
    },
    enemy: {
      bg: 'rgba(239, 68, 68, 0.18)',
      border: 'rgba(248, 113, 113, 0.45)',
      text: '#fca5a5',
    },
    neutral: {
      bg: 'rgba(212, 175, 55, 0.14)',
      border: 'rgba(212, 175, 55, 0.38)',
      text: '#fde68a',
    },
  };
  const p = palette[info.status];
  return (
    <div
      style={{
        padding: '3px 7px',
        borderRadius: 6,
        background: p.bg,
        border: `1px solid ${p.border}`,
        color: p.text,
        fontSize: '0.69rem',
        fontWeight: 600,
      }}
    >
      {info.label}
      {info.detail ? (
        <span style={{ fontWeight: 400, opacity: 0.9 }}> · {info.detail}</span>
      ) : null}
    </div>
  );
};

export const GuardedByWarningBadge: React.FC<{
  guard: GuardedByInfo;
  creaturesById: Record<CreatureId, CreatureDefinition>;
  threat?: ThreatAssessment | null;
  moveCost?: MoveCostPreview | null;
  assets?: UiAssetResolver;
}> = ({ guard, creaturesById, threat, moveCost, assets }) => {
  const cr = creaturesById[guard.creatureId];
  const tier = getMonsterQuantityTier(guard.count);
  const dmg = cr ? computeEnemyStackDamageRange(cr, guard.count) : null;
  return (
    <div
      style={{
        padding: '6px 8px',
        borderRadius: 6,
        background: 'rgba(127, 29, 29, 0.24)',
        border: '1px solid rgba(248, 113, 113, 0.5)',
        color: '#fecaca',
        fontSize: '0.7rem',
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        {assets ? (
          <SafePortraitImg
            src={assets.getCreaturePortraitUrl?.(guard.creatureId)}
            fallbackSrc={assets.getCreatureFallbackUrl?.(guard.creatureId)}
            alt={cr?.name ?? guard.creatureId}
            size={28}
            accent={cr ? getCreatureAccentHex(cr.faction) : '#f87171'}
            rounded={5}
          />
        ) : (
          <IconCrossedSwords size={13} color="#f87171" />
        )}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 700, color: '#fecaca' }}>
            Guarded by {tier.label} {cr?.pluralName ?? humanizeId(guard.creatureId)} ({tier.range})
          </div>
          {cr && dmg && (
            <div style={{ fontSize: '0.66rem', color: '#fca5a5', fontVariantNumeric: 'tabular-nums' }}>
              Tier {cr.tier} · Dmg {formatNumber(dmg.stackMin)}–{formatNumber(dmg.stackMax)} ({dmg.unitMin}–{dmg.unitMax}/unit) · HP {cr.hp}
            </div>
          )}
        </div>
      </div>
      {(threat || moveCost) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {threat && <ThreatBadge threat={threat} />}
          {moveCost && <MoveCostBadge moveCost={moveCost} />}
        </div>
      )}
    </div>
  );
};

export const AdventureHoverTooltipBody: React.FC<{
  tile: MapTile;
  object?: AdventureObject | null;
  hero?: HeroState | null;
  town?: TownState | null;
  owner?: PlayerState | null;
  visitStatus?: ObjectVisitStatusInfo | null;
  guardedBy?: GuardedByInfo | null;
  exchangeHint?: string | null;
  threat?: ThreatAssessment | null;
  moveCost?: MoveCostPreview | null;
  isEnemyHero?: boolean;
  viewerPlayerId?: string;
  creaturesById: Record<CreatureId, CreatureDefinition>;
  artifactsById: Record<ArtifactId, ArtifactDefinition>;
  assets?: UiAssetResolver;
}> = ({
  tile,
  object,
  hero,
  town,
  owner,
  visitStatus,
  guardedBy,
  exchangeHint,
  threat,
  moveCost,
  isEnemyHero,
  viewerPlayerId,
  creaturesById,
  artifactsById,
  assets,
}) => {
  if (hero) {
    const isEnemy = isEnemyHero ?? Boolean(viewerPlayerId && hero.ownerId !== viewerPlayerId);
    return (
      <HeroTooltipBody
        hero={hero}
        creaturesById={creaturesById}
        artifactsById={artifactsById}
        assets={assets}
        exchangeHint={exchangeHint}
        threat={threat}
        moveCost={moveCost}
        isEnemy={isEnemy}
      />
    );
  }

  if (town) {
    const tier = getTownTierSummary(town);
    const fMeta = getFactionMeta(town.faction);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: 282 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <FactionCrestSvg faction={town.faction} size={26} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <strong className="font-display" style={{ color: fMeta.accentHex }}>
              {town.name}
            </strong>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
              {fMeta.name} ({fMeta.subtitle}) ·{' '}
              <span style={{ color: owner ? PLAYER_COLOR_HEX[owner.color].light : '#cbd5e1' }}>
                {owner?.name ?? 'Neutral'}
              </span>
            </div>
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 5,
            fontSize: '0.71rem',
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
              ★ {fMeta.grailBuildingName}
            </span>
          )}
        </div>
        {(threat || moveCost) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {threat && <ThreatBadge threat={threat} />}
            {moveCost && <MoveCostBadge moveCost={moveCost} />}
          </div>
        )}
      </div>
    );
  }

  if (object) {
    if (object.type === 'neutral_stack' && object.data.creatureId) {
      const cr = creaturesById[object.data.creatureId];
      const count = object.data.stackCount ?? 1;
      const tier = getMonsterQuantityTier(count);
      const dmg = cr ? computeEnemyStackDamageRange(cr, count) : null;
      const accent = cr ? getCreatureAccentHex(cr.faction) : '#f7dc84';
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: 288 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <SafePortraitImg
              src={assets?.getCreaturePortraitUrl?.(object.data.creatureId)}
              fallbackSrc={assets?.getCreatureFallbackUrl?.(object.data.creatureId)}
              alt={cr?.name ?? object.data.creatureId}
              size={46}
              accent={accent}
              rounded={7}
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <strong className="font-display" style={{ color: '#fde68a', fontSize: '0.86rem' }}>
                {tier.label} {cr?.pluralName ?? humanizeId(object.data.creatureId)}
              </strong>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                Est. {tier.range} · Tier {cr?.tier ?? '?'}
                {cr ? ` · ${humanizeId(cr.faction)}` : ''}
              </div>
              {object.data.disposition && (
                <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>
                  Disposition: {humanizeId(object.data.disposition)}
                </div>
              )}
            </div>
          </div>

          {(threat || moveCost) && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 4,
                padding: '5px 7px',
                borderRadius: 6,
                background: 'rgba(5, 8, 16, 0.72)',
                border: '1px solid rgba(217, 178, 76, 0.24)',
              }}
            >
              {threat && <ThreatBadge threat={threat} />}
              {moveCost && <MoveCostBadge moveCost={moveCost} />}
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
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, width: 274 }}>
        <strong className="font-display" style={{ color: 'var(--gold-bright)', fontSize: '0.84rem' }}>
          {object.name || humanizeId(object.type)}
        </strong>
        {visitStatus && <VisitStatusBadge info={visitStatus} />}
        {guardedBy && (
          <GuardedByWarningBadge
            guard={guardedBy}
            creaturesById={creaturesById}
            threat={threat}
            moveCost={moveCost}
            assets={assets}
          />
        )}
        {!guardedBy && (threat || moveCost) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {threat && <ThreatBadge threat={threat} />}
            {moveCost && <MoveCostBadge moveCost={moveCost} />}
          </div>
        )}
        {object.type === 'mine' && object.data.resourceType && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem' }}>
            <ResourceSvgIcon type={object.data.resourceType} size={13} />
            <span>
              +{MINE_DAILY_YIELD[object.data.resourceType]}{' '}
              {RESOURCE_META[object.data.resourceType].label}/day ·{' '}
              <strong>{owner?.name ?? 'Unclaimed'}</strong>
            </span>
          </div>
        )}
        {object.type === 'artifact' && object.data.artifactId && (
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
            {artifactsById[object.data.artifactId]?.description ?? 'Ancient artifact'}
          </div>
        )}
        {object.type === 'dwelling' && object.data.creatureId && (
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
            Recruits {creaturesById[object.data.creatureId]?.pluralName ?? object.data.creatureId} (
            {object.data.availableCount ?? 0} avail.)
          </div>
        )}
        {object.type !== 'mine' && object.type !== 'artifact' && object.type !== 'dwelling' && (
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
            {humanizeId(object.type)} · ({tile.x}, {tile.y})
          </div>
        )}
      </div>
    );
  }

  const SCENIC_OBSTACLE_LABELS: Record<string, string> = {
    waterfall_cliff: 'Cascading Waterfall Cliff',
    ice_arch: 'Glacial Ice Arch',
    snow_ruins: 'Frostbound Ruins',
    scenic_pond: 'Woodland Spring Pond',
    fallen_log: 'Mossy Fallen Giant Log',
    ancient_statue: 'Ancient Knight Statue',
    ruined_wall: 'Ruined Keep Wall',
    desert_mesa: 'Sandstone Oasis Arch',
    ruins: 'Ancient Ruined Archway',
    standing_stones: 'Rune Standing Stones',
    boulder: 'Mossy Highland Boulders',
    cavern_fungi: 'Bioluminescent Cavern Fungi',
    stalagmite: 'Crystal Cavern Stalagmites',
    bone_cairn: 'Grim Bone Cairn',
    ancient_oak: 'Ancient Elder Oak',
    crag_arch: 'Natural Crag Arch',
    sunken_shrine: 'Sunken Wayside Shrine',
  };

  const DECOR_FLORA_LABELS: Record<string, string> = {
    meadow_flora: 'Woodland Ferns & Wildflowers',
    swamp_reeds: 'Marsh Cattails & Lily Pads',
    snow_scrub: 'Frosted Alpine Juniper',
    lava_vent: 'Smoking Magma Vent',
    sand_scrub: 'Desert Oasis Scrub',
    roadside_marker: 'Wayside Lantern Milestone',
    flowers_bed: 'Wildflower Glade',
    hedge_shrub: 'Berry & Blossom Thicket',
    snow_drift: 'Wind-Carved Snowdrift',
    crystal_outcrop: 'Arcane Crystal Outcrop',
    ancient_stones: 'Ancient Carved Flagstones',
    dead_stump: 'Mossy Hollow Stump',
    battle_relic: 'Forgotten Battle Relic',
    pine_sapling: 'Alpine Pine Saplings',
    mushroom_ring: 'Fairy Mushroom Ring',
    pebble_cairn: 'Weathered Waystone Cairn',
    fallen_leaves: 'Scattered Autumn Leaves',
    cracked_earth: 'Fissured Dry Earth',
  };

  const getBiomeAwareObstacleLabel = (kind: string, terrain: string): string => {
    if (kind === 'scenic_pond') {
      if (terrain === 'swamp' || terrain === 'dirt') return 'Misty Bog Pool';
      if (terrain === 'snow') return 'Frozen Glacial Tarn';
      if (terrain === 'sand') return 'Desert Oasis Pool';
      if (terrain === 'lava') return 'Steaming Basalt Pool';
      return 'Woodland Spring Pond';
    }
    if (kind === 'ancient_statue') {
      if (terrain === 'dirt' || terrain === 'swamp' || terrain === 'lava') {
        return 'Dark Obsidian Monument';
      }
      if (terrain === 'snow') return 'Frostbound Sentinel';
      if (terrain === 'sand') return 'Weathered Sun Idol';
      return 'Ancient Knight Statue';
    }
    if (kind === 'ancient_oak') {
      if (terrain === 'dirt' || terrain === 'swamp') return 'Gnarled Blighted Oak';
      if (terrain === 'snow') return 'Rime-Crowned Elder Pine';
      if (terrain === 'lava') return 'Charred Ironwood Husk';
      return 'Ancient Elder Oak';
    }
    if (kind === 'sunken_shrine') {
      if (terrain === 'dirt' || terrain === 'swamp') return 'Desecrated Marsh Shrine';
      if (terrain === 'snow') return 'Snowbound Relic Shrine';
      if (terrain === 'sand') return 'Buried Sandstone Shrine';
      return 'Sunken Wayside Shrine';
    }
    if (kind === 'crag_arch') {
      if (terrain === 'lava') return 'Scorched Basalt Arch';
      if (terrain === 'snow') return 'Rime-Forged Stone Arch';
      if (terrain === 'sand') return 'Wind-Carved Sandstone Arch';
      return 'Natural Crag Arch';
    }
    if (kind === 'waterfall_cliff') {
      if (terrain === 'snow') return 'Frozen Cascade Cliff';
      if (terrain === 'dirt' || terrain === 'swamp') return 'Dark Mire Falls';
      return 'Cascading Waterfall Cliff';
    }
    return SCENIC_OBSTACLE_LABELS[kind] ?? humanizeId(kind);
  };

  const getBiomeAwareDecorLabel = (kind: string, terrain: string): string => {
    if (kind === 'hedge_shrub') {
      if (terrain === 'dirt' || terrain === 'swamp') return 'Dead Bramble Thicket';
      if (terrain === 'snow') return 'Frost-Laden Brush';
      if (terrain === 'sand') return 'Dry Thorn Scrub';
      return 'Berry & Blossom Thicket';
    }
    if (kind === 'ancient_stones') {
      if (terrain === 'dirt' || terrain === 'swamp') return 'Broken Graveyard Flags';
      if (terrain === 'snow') return 'Frost-Etched Flagstones';
      if (terrain === 'sand') return 'Half-Buried Temple Stones';
      return 'Ancient Carved Flagstones';
    }
    if (kind === 'fallen_leaves') {
      if (terrain === 'dirt' || terrain === 'swamp') return 'Withered Leaf Litter';
      if (terrain === 'lava') return 'Drifting Ash & Embers';
      return 'Scattered Autumn Leaves';
    }
    if (kind === 'cracked_earth') {
      if (terrain === 'lava') return 'Glowing Magma Fissures';
      if (terrain === 'snow') return 'Frost-Heaved Ground';
      return 'Fissured Dry Earth';
    }
    if (kind === 'mushroom_ring') {
      if (terrain === 'dirt' || terrain === 'swamp' || terrain === 'subterranean') {
        return 'Sporecap Toadstool Ring';
      }
      return 'Fairy Mushroom Ring';
    }
    return DECOR_FLORA_LABELS[kind] ?? humanizeId(kind);
  };

  const bridgeLabel = tile.bridge
    ? tile.bridge.startsWith('stone')
      ? 'Stone Bridge'
      : 'Wooden Bridge'
    : null;
  const obstacleLabel = tile.obstacleKind
    ? getBiomeAwareObstacleLabel(tile.obstacleKind, tile.terrain)
    : null;
  const decorLabel = tile.decorKind
    ? getBiomeAwareDecorLabel(tile.decorKind, tile.terrain)
    : null;
  const terrainMoveCost = TERRAIN_MOVEMENT_COST[tile.terrain];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 192 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
        <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
          {bridgeLabel ?? (!tile.passable && obstacleLabel ? obstacleLabel : decorLabel ?? humanizeId(tile.terrain))}
        </strong>
        <span style={{ fontSize: '0.69rem', color: 'var(--text-muted)' }}>
          ({tile.x}, {tile.y})
        </span>
      </div>
      <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
        {tile.passable
          ? `Tile cost: ${Number.isFinite(terrainMoveCost) ? terrainMoveCost : '—'}${bridgeLabel ? ` · ${bridgeLabel}` : tile.road !== 'none' ? ` · ${humanizeId(tile.road)} Road` : decorLabel ? ` · ${humanizeId(tile.terrain)}` : ''}`
          : `Impassable (${obstacleLabel ?? 'terrain'})`}
      </div>
      {tile.passable && moveCost && !guardedBy && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          <MoveCostBadge moveCost={moveCost} />
        </div>
      )}
      {guardedBy && (
        <GuardedByWarningBadge
          guard={guardedBy}
          creaturesById={creaturesById}
          threat={threat}
          moveCost={moveCost}
          assets={assets}
        />
      )}
    </div>
  );
};
