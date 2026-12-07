import React, { useState } from 'react';
import { BookOpen, Sparkles, Wand2, X } from 'lucide-react';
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
  getSpellMasteryForHero,
  type UiAssetResolver,
} from './uiHelpers';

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
  const [schoolFilter, setSchoolFilter] = useState<SpellSchool | 'all'>('all');
  const [contextFilter, setContextFilter] = useState<SpellContext>(context);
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

  return (
    <div className="homm-modal-backdrop" onClick={onClose}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 820, maxWidth: '96vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BookOpen size={20} color="#f7dc84" />
            <div>
              <h2 style={{ fontSize: '1.05rem' }}>{hero.name}&apos;s Spellbook</h2>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Spell Points:{' '}
                <strong style={{ color: '#60a5fa' }}>
                  {hero.mana} / {hero.maxMana}
                </strong>{' '}
                · Spell Power: <strong style={{ color: '#f7dc84' }}>{hero.stats.power}</strong>
              </div>
            </div>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose}>
            <X size={15} />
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
                Combat
              </button>
              <button
                type="button"
                className={`homm-tab ${contextFilter === 'adventure' ? 'active' : ''}`}
                onClick={() => setContextFilter('adventure')}
              >
                Adventure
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
                <span>Mana</span>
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
                  <Sparkles size={24} opacity={0.5} />
                  <span>No {contextFilter} spells learned in this school.</span>
                  <span style={{ fontSize: '0.73rem' }}>
                    Visit a Town Mage Guild or Adventure Shrine to learn spells.
                  </span>
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 6,
                    maxHeight: 310,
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
                    return (
                      <button
                        key={spell.id}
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
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '7px 8px',
                          borderRadius: 8,
                          textAlign: 'left',
                          background: selected
                            ? 'rgba(212, 175, 55, 0.2)'
                            : 'rgba(255, 255, 255, 0.035)',
                          border: `1px solid ${
                            selected ? '#f7dc84' : 'rgba(212, 175, 55, 0.16)'
                          }`,
                          opacity: affordable ? 1 : 0.58,
                        }}
                      >
                        <SafePortraitImg
                          src={assets?.getSpellIconUrl?.(spell.id)}
                          alt={spell.name}
                          size={32}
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
                              fontSize: '0.67rem',
                            }}
                          >
                            <span style={{ color: schoolMeta.color }}>
                              T{spell.tier} · {schoolMeta.label.split(' ')[0]}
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
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Page: Selected Spell Scaling & Cast */}
            <div className="spellbook-page">
              {activeSpell && activeScaling ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <SafePortraitImg
                      src={assets?.getSpellIconUrl?.(activeSpell.id)}
                      alt={activeSpell.name}
                      size={52}
                      accent={SPELL_SCHOOL_META[activeSpell.school].color}
                      rounded={8}
                    />
                    <div style={{ flex: 1 }}>
                      <h3 style={{ fontSize: '1.05rem' }}>{activeSpell.name}</h3>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          marginTop: 3,
                          fontSize: '0.74rem',
                        }}
                      >
                        <span
                          style={{
                            color: SPELL_SCHOOL_META[activeSpell.school].color,
                            fontWeight: 600,
                          }}
                        >
                          {SPELL_SCHOOL_META[activeSpell.school].label} · Tier{' '}
                          {activeSpell.tier}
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
                      </div>
                    </div>
                  </div>

                  {/* Active Mastery Effect Box */}
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(212, 175, 55, 0.08)',
                      border: '1px solid rgba(212, 175, 55, 0.28)',
                      marginTop: 4,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.76rem',
                        marginBottom: 4,
                      }}
                    >
                      <span style={{ color: 'var(--gold-bright)', fontWeight: 600 }}>
                        Current Effect ({MASTERY_LABELS[activeMastery]})
                      </span>
                      <span style={{ color: '#60a5fa', fontWeight: 700 }}>
                        Cost: {activeScaling.manaCost} Mana
                      </span>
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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 4 }}>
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
                            fontSize: '0.73rem',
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
                      <Wand2 size={15} />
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
                  Select a spell to inspect its incantation.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
