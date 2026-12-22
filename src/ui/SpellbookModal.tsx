import React, { useState } from 'react';
import {
  IconCheck,
  IconChronicleBook,
  IconCloseRune,
  IconLock,
  IconSparkleStar,
  IconWandArcane,
} from './FantasyIcons';
import {
  SPELL_SCHOOL_META,
  SPELL_SCHOOLS,
  type HeroState,
  type SkillMastery,
  type SpellContext,
  type SpellDefinition,
  type SpellId,
  type SpellSchool,
} from '../core';
import {
  SafePortraitImg,
  formatWisdomRequirementLabel,
  formatWisdomShortBadge,
  getSpellMasteryForHero,
  heroMeetsWisdomTier,
  humanizeId,
  type UiAssetResolver,
} from './uiHelpers';
import { RichTooltip, SpellTooltipBody } from './RichTooltip';

export interface SpellbookModalProps {
  hero: HeroState;
  context: SpellContext;
  spellsById: Record<SpellId, SpellDefinition>;
  canCastNow: boolean;
  disabledReason?: string;
  assets?: UiAssetResolver;
  onCastSpell: (spellId: SpellId) => void;
  onClose: () => void;
}

const MASTERY_LABELS: Record<SkillMastery, string> = {
  none: 'Untrained',
  basic: 'Basic',
  advanced: 'Advanced',
  expert: 'Expert',
};

export const SpellbookModal: React.FC<SpellbookModalProps> = ({
  hero,
  context,
  spellsById,
  canCastNow,
  disabledReason,
  assets,
  onCastSpell,
  onClose,
}) => {
  const combatCount = hero.spellbook.filter(
    (id) => spellsById[id]?.context === 'combat',
  ).length;
  const adventureCount = hero.spellbook.filter(
    (id) => spellsById[id]?.context === 'adventure',
  ).length;

  // Auto-select non-empty tab if active context has 0 spells
  const initialContext: SpellContext =
    context === 'combat'
      ? combatCount > 0 || adventureCount === 0
        ? 'combat'
        : 'adventure'
      : adventureCount > 0 || combatCount === 0
        ? 'adventure'
        : 'combat';

  const [schoolFilter, setSchoolFilter] = useState<SpellSchool | 'all'>('all');
  const [contextFilter, setContextFilter] = useState<SpellContext>(initialContext);
  const [selectedSpellId, setSelectedSpellId] = useState<SpellId | null>(null);

  const knownSpells: SpellDefinition[] = [];
  for (const id of hero.spellbook) {
    const def = spellsById[id];
    if (!def) continue;
    if (def.context !== contextFilter) continue;
    if (schoolFilter !== 'all' && def.school !== schoolFilter) continue;
    knownSpells.push(def);
  }
  knownSpells.sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));

  const activeSpell =
    selectedSpellId && knownSpells.some((s) => s.id === selectedSpellId)
      ? spellsById[selectedSpellId]
      : knownSpells[0] ?? null;

  const activeMastery = activeSpell
    ? getSpellMasteryForHero(hero, activeSpell)
    : 'none';
  const activeScaling = activeSpell ? activeSpell.scaling[activeMastery] : null;
  const isRightContext = activeSpell ? activeSpell.context === context : false;
  const hasEnoughMana = activeScaling ? hero.mana >= activeScaling.manaCost : false;
  const canCastSelected = Boolean(
    activeSpell && isRightContext && canCastNow && hasEnoughMana,
  );
  const spellPower = Math.max(1, hero.stats.power);
  const activeCalcPower = activeScaling
    ? Math.round(activeScaling.baseValue + spellPower * activeScaling.powerMultiplier)
    : 0;
  const activeDuration = activeScaling
    ? activeScaling.durationRounds ?? spellPower
    : spellPower;

  return (
    <div className="homm-modal-backdrop" onClick={onClose}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 880, maxWidth: '96vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <IconChronicleBook size={20} color="#f7dc84" />
            <div>
              <h2 style={{ fontSize: '1.08rem' }}>
                {hero.name}&apos;s Spellbook
              </h2>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Spell Points:{' '}
                <strong style={{ color: '#60a5fa' }}>
                  {hero.mana} / {hero.maxMana}
                </strong>{' '}
                · Spell Power: <strong style={{ color: '#f7dc84' }}>{hero.stats.power}</strong>{' '}
                · Known Spells: <strong>{hero.spellbook.length}</strong>
              </div>
            </div>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose}>
            <IconCloseRune size={15} />
          </button>
        </div>

        <div className="homm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Filter Controls */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div className="homm-tab-bar">
              <button
                type="button"
                className={`homm-tab ${schoolFilter === 'all' ? 'active' : ''}`}
                onClick={() => setSchoolFilter('all')}
              >
                All Schools
              </button>
              {SPELL_SCHOOLS.map((school) => {
                const meta = SPELL_SCHOOL_META[school];
                return (
                  <button
                    key={school}
                    type="button"
                    className={`homm-tab ${schoolFilter === school ? 'active' : ''}`}
                    style={
                      schoolFilter === school
                        ? { borderColor: meta.color, color: meta.color }
                        : undefined
                    }
                    onClick={() => setSchoolFilter(school)}
                  >
                    {meta.label.replace(' Magic', '')}
                  </button>
                );
              })}
            </div>

            <div className="homm-tab-bar">
              <button
                type="button"
                className={`homm-tab ${contextFilter === 'combat' ? 'active' : ''}`}
                onClick={() => setContextFilter('combat')}
              >
                Combat ({combatCount})
              </button>
              <button
                type="button"
                className={`homm-tab ${contextFilter === 'adventure' ? 'active' : ''}`}
                onClick={() => setContextFilter('adventure')}
              >
                Adventure ({adventureCount})
              </button>
            </div>
          </div>

          {/* Dual-Page Spread */}
          <div className="spellbook-spread">
            {/* Left Page: Known Spell List */}
            <div className="spellbook-page">
              <div className="hud-section-header">
                <span>
                  {contextFilter === 'combat' ? 'Combat Spells' : 'Adventure Spells'} (
                  {knownSpells.length})
                </span>
                <span>Lv · Wis · MP</span>
              </div>
              {knownSpells.length === 0 ? (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-muted)',
                    gap: 6,
                    textAlign: 'center',
                    padding: 20,
                  }}
                >
                  <IconSparkleStar size={24} opacity={0.5} />
                  <span>No {contextFilter} spells learned in this school.</span>
                  <span style={{ fontSize: '0.73rem' }}>
                    Visit a Town Mage Guild or Adventure Shrine to copy spells into your Spellbook.
                  </span>
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 6,
                    maxHeight: 330,
                    overflowY: 'auto',
                    paddingRight: 2,
                  }}
                >
                  {knownSpells.map((spell) => {
                    const mastery = getSpellMasteryForHero(hero, spell);
                    const cost = spell.scaling[mastery].manaCost;
                    const schoolMeta = SPELL_SCHOOL_META[spell.school];
                    const selected = activeSpell?.id === spell.id;
                    const affordable = hero.mana >= cost;
                    const meetsWis = heroMeetsWisdomTier(hero, spell.tier);
                    return (
                      <RichTooltip
                        key={spell.id}
                        style={{ width: '100%' }}
                        content={
                          <SpellTooltipBody
                            spell={spell}
                            hero={hero}
                            assets={assets}
                            learnedStatus="known"
                          />
                        }
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedSpellId(spell.id)}
                          onDoubleClick={() => {
                            if (
                              spell.context === context &&
                              canCastNow &&
                              hero.mana >= cost
                            ) {
                              onCastSpell(spell.id);
                            }
                          }}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '7px 8px',
                            borderRadius: 8,
                            textAlign: 'left',
                            background: selected
                              ? 'rgba(212, 175, 55, 0.22)'
                              : 'rgba(255, 255, 255, 0.04)',
                            border: `1px solid ${
                              selected ? '#f7dc84' : 'rgba(212, 175, 55, 0.18)'
                            }`,
                            opacity: affordable ? 1 : 0.62,
                          }}
                        >
                          <SafePortraitImg
                            src={assets?.getSpellIconUrl?.(spell.id)}
                            alt={spell.name}
                            size={34}
                            accent={schoolMeta.color}
                            rounded={6}
                          />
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
                              {spell.name}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                fontSize: '0.65rem',
                                marginTop: 2,
                              }}
                            >
                              <span style={{ color: schoolMeta.color }}>
                                Lv.{spell.tier} · {schoolMeta.label.split(' ')[0]}
                              </span>
                              <span
                                style={{
                                  color: affordable ? '#60a5fa' : '#f87171',
                                  fontWeight: 700,
                                }}
                              >
                                {cost} MP
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: '0.6rem',
                                color: meetsWis ? '#86efac' : '#f59e0b',
                                marginTop: 1,
                              }}
                            >
                              {formatWisdomShortBadge(spell.tier)}
                            </div>
                          </div>
                        </button>
                      </RichTooltip>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Page: Selected Spell Complete Metadata, Wisdom & Scaling */}
            <div className="spellbook-page">
              {activeSpell && activeScaling ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <SafePortraitImg
                      src={assets?.getSpellIconUrl?.(activeSpell.id)}
                      alt={activeSpell.name}
                      size={54}
                      accent={SPELL_SCHOOL_META[activeSpell.school].color}
                      rounded={8}
                    />
                    <div style={{ flex: 1 }}>
                      <h3 style={{ fontSize: '1.08rem' }}>{activeSpell.name}</h3>
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: 6,
                          marginTop: 4,
                          fontSize: '0.72rem',
                        }}
                      >
                        <span
                          className="pill-badge"
                          style={{
                            background: `${SPELL_SCHOOL_META[activeSpell.school].color}22`,
                            color: SPELL_SCHOOL_META[activeSpell.school].color,
                            border: `1px solid ${SPELL_SCHOOL_META[activeSpell.school].color}55`,
                          }}
                        >
                          Level {activeSpell.tier} · {SPELL_SCHOOL_META[activeSpell.school].label}
                        </span>
                        <span
                          className="pill-badge"
                          style={{
                            background: 'rgba(212, 175, 55, 0.16)',
                            color: 'var(--gold-bright)',
                          }}
                        >
                          {MASTERY_LABELS[activeMastery]}
                        </span>
                        <span
                          className="pill-badge"
                          style={{
                            background: heroMeetsWisdomTier(hero, activeSpell.tier)
                              ? 'rgba(34, 197, 94, 0.18)'
                              : 'rgba(239, 68, 68, 0.18)',
                            color: heroMeetsWisdomTier(hero, activeSpell.tier)
                              ? '#86efac'
                              : '#fca5a5',
                          }}
                        >
                          {heroMeetsWisdomTier(hero, activeSpell.tier) ? (
                            <IconCheck size={10} />
                          ) : (
                            <IconLock size={10} />
                          )}
                          {formatWisdomRequirementLabel(activeSpell.tier)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Metadata Summary Grid */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gap: 6,
                      padding: '7px 10px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.035)',
                      border: '1px solid rgba(212,175,55,0.2)',
                      fontSize: '0.72rem',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>Context</div>
                      <strong>{activeSpell.context === 'combat' ? 'Combat' : 'Adventure'}</strong>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>Target</div>
                      <strong>{humanizeId(activeSpell.targetType)}</strong>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>Mana Cost</div>
                      <strong style={{ color: '#60a5fa' }}>{activeScaling.manaCost} MP</strong>
                    </div>
                  </div>

                  {/* Active Mastery Effect + Calculated Hero Power Box */}
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(212, 175, 55, 0.09)',
                      border: '1px solid rgba(212, 175, 55, 0.32)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.75rem',
                        marginBottom: 4,
                      }}
                    >
                      <span style={{ color: 'var(--gold-bright)', fontWeight: 600 }}>
                        Current Effect ({MASTERY_LABELS[activeMastery]})
                      </span>
                      {(activeScaling.powerMultiplier > 0 || activeSpell.statusEffect) && (
                        <span style={{ color: '#93c5fd', fontWeight: 600 }}>
                          {activeScaling.powerMultiplier > 0
                            ? `${activeCalcPower} ${activeSpell.isDamageSpell ? 'dmg' : 'pwr'}`
                            : ''}
                          {activeSpell.statusEffect
                            ? `${activeScaling.powerMultiplier > 0 ? ' · ' : ''}${activeDuration}r`
                            : ''}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-parchment)' }}>
                      {activeScaling.description}
                    </div>
                    {activeScaling.massTarget && (
                      <div
                        style={{
                          marginTop: 5,
                          fontSize: '0.72rem',
                          color: '#4ade80',
                          fontWeight: 600,
                        }}
                      >
                        ★ Mass Spell — Affects all valid targets at once
                      </div>
                    )}
                  </div>

                  {/* All Mastery Scaling Tiers */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div className="hud-section-header" style={{ marginBottom: 0 }}>
                      <span>School Mastery Progression</span>
                    </div>
                    {(['basic', 'advanced', 'expert'] as const).map((lvl) => {
                      const sc = activeSpell.scaling[lvl];
                      const isCurrent = activeMastery === lvl;
                      return (
                        <div
                          key={lvl}
                          style={{
                            padding: '6px 9px',
                            borderRadius: 6,
                            background: isCurrent
                              ? 'rgba(212, 175, 55, 0.14)'
                              : 'rgba(255, 255, 255, 0.025)',
                            border: `1px solid ${
                              isCurrent
                                ? 'rgba(247, 220, 132, 0.5)'
                                : 'rgba(255, 255, 255, 0.06)'
                            }`,
                            fontSize: '0.72rem',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              fontWeight: 600,
                              color: isCurrent
                                ? 'var(--gold-bright)'
                                : 'var(--text-secondary)',
                            }}
                          >
                            <span>{MASTERY_LABELS[lvl]}</span>
                            <span>{sc.manaCost} MP</span>
                          </div>
                          <div style={{ color: 'var(--text-primary)', marginTop: 2 }}>
                            {sc.description}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ marginTop: 'auto', paddingTop: 8 }}>
                    {!isRightContext ? (
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--color-warning)',
                          marginBottom: 6,
                        }}
                      >
                        This spell can only be cast on the{' '}
                        {activeSpell.context === 'combat' ? 'Battlefield' : 'Adventure Map'}.
                      </div>
                    ) : !canCastNow && disabledReason ? (
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--color-warning)',
                          marginBottom: 6,
                        }}
                      >
                        {disabledReason}
                      </div>
                    ) : !hasEnoughMana ? (
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: '#f87171',
                          marginBottom: 6,
                        }}
                      >
                        Insufficient mana ({hero.mana} / {activeScaling.manaCost}).
                      </div>
                    ) : null}

                    <button
                      type="button"
                      className="homm-btn homm-btn-primary"
                      style={{ width: '100%' }}
                      disabled={!canCastSelected}
                      onClick={() => onCastSpell(activeSpell.id)}
                    >
                      <IconWandArcane size={15} />
                      Cast {activeSpell.name} ({activeScaling.manaCost} MP)
                    </button>
                  </div>
                </>
              ) : (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-muted)',
                  }}
                >
                  Select a spell to inspect its level, Wisdom requirement, and scaling.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
