import React, { useState } from 'react';
import {
  IconAward,
  IconBackpack,
  IconChronicleBook,
  IconCloseRune,
  IconCloverLuck,
  IconCrossedSwords,
  IconFlamePower,
  IconShield,
  IconSparkleStar,
  IconTrash,
  IconWandArcane,
} from './FantasyIcons';
import {
  ARTIFACT_SLOT_TO_TYPE,
  getFactionMeta,
  MAX_ARMY_SLOTS,
  MAX_SECONDARY_SKILLS,
  type ArtifactDefinition,
  type ArtifactId,
  type ArtifactSlot,
  type CreatureDefinition,
  type CreatureId,
  type HeroState,
  type SecondarySkillDefinition,
  type SecondarySkillId,
} from '../core';
import {
  FactionCrestSvg,
  SafePortraitImg,
  formatNumber,
  getCreatureAccentHex,
  getHeroEffectiveStats,
  getHeroXpProgress,
  humanizeId,
  type UiAssetResolver,
} from './uiHelpers';
import { CreatureTooltipBody, RichTooltip } from './RichTooltip';

export interface HeroModalProps {
  hero: HeroState;
  creaturesById: Record<CreatureId, CreatureDefinition>;
  skillsById: Record<SecondarySkillId, SecondarySkillDefinition>;
  artifactsById: Record<ArtifactId, ArtifactDefinition>;
  assets?: UiAssetResolver;
  onEquipArtifact: (heroId: string, backpackIndex: number, slot?: ArtifactSlot) => void;
  onUnequipArtifact: (heroId: string, slot: ArtifactSlot) => void;
  onSwapArmySlots: (heroId: string, fromSlot: number, toSlot: number) => void;
  onSplitArmySlot?: (heroId: string, fromSlot: number, toSlot: number) => void;
  onDismissArmySlot?: (heroId: string, slotIndex: number) => void;
  onOpenSpellbook: () => void;
  onClose: () => void;
}

const PAPER_DOLL_LAYOUT: Array<{
  slot: ArtifactSlot;
  label: string;
  col: number;
  row: number;
}> = [
  { slot: 'cape', label: 'Cape', col: 1, row: 1 },
  { slot: 'helm', label: 'Helm', col: 2, row: 1 },
  { slot: 'neck', label: 'Neck', col: 3, row: 1 },
  { slot: 'weapon', label: 'Weapon', col: 1, row: 2 },
  { slot: 'torso', label: 'Torso', col: 2, row: 2 },
  { slot: 'shield', label: 'Shield', col: 3, row: 2 },
  { slot: 'ring1', label: 'Ring L', col: 1, row: 3 },
  { slot: 'feet', label: 'Feet', col: 2, row: 3 },
  { slot: 'ring2', label: 'Ring R', col: 3, row: 3 },
  { slot: 'misc1', label: 'Misc 1', col: 1, row: 4 },
  { slot: 'misc2', label: 'Misc 2', col: 2, row: 4 },
  { slot: 'misc3', label: 'Misc 3', col: 3, row: 4 },
  { slot: 'misc4', label: 'Misc 4', col: 2, row: 5 },
];

const RARITY_COLOR: Record<string, string> = {
  treasure: '#94a3b8',
  minor: '#4ade80',
  major: '#60a5fa',
  relic: '#f59e0b',
};

export const HeroModal: React.FC<HeroModalProps> = ({
  hero,
  creaturesById,
  skillsById,
  artifactsById,
  assets,
  onEquipArtifact,
  onUnequipArtifact,
  onSwapArmySlots,
  onSplitArmySlot,
  onDismissArmySlot,
  onOpenSpellbook,
  onClose,
}) => {
  const [selectedArmySlot, setSelectedArmySlot] = useState<number | null>(null);
  const [selectedBackpackIdx, setSelectedBackpackIdx] = useState<number | null>(null);
  const [inspectedArtifactId, setInspectedArtifactId] = useState<ArtifactId | null>(null);

  const factionMeta = getFactionMeta(hero.faction);
  const effective = getHeroEffectiveStats(hero, artifactsById);
  const xpInfo = getHeroXpProgress(hero);

  const selectedBackpackArt =
    selectedBackpackIdx !== null ? hero.backpack[selectedBackpackIdx] ?? null : null;
  const selectedBackpackDef = selectedBackpackArt
    ? artifactsById[selectedBackpackArt]
    : null;

  const inspectedArtDef = inspectedArtifactId
    ? artifactsById[inspectedArtifactId]
    : selectedBackpackDef;

  const handleArmySlotClick = (slotIdx: number, shiftKey: boolean) => {
    if (selectedArmySlot === null) {
      if (hero.army[slotIdx]) {
        setSelectedArmySlot(slotIdx);
      }
      return;
    }
    if (selectedArmySlot === slotIdx) {
      setSelectedArmySlot(null);
      return;
    }
    if (shiftKey && onSplitArmySlot && !hero.army[slotIdx]) {
      onSplitArmySlot(hero.id, selectedArmySlot, slotIdx);
    } else {
      onSwapArmySlots(hero.id, selectedArmySlot, slotIdx);
    }
    setSelectedArmySlot(null);
  };

  const handlePaperDollClick = (slot: ArtifactSlot) => {
    const equipped = hero.equipment[slot];
    if (selectedBackpackIdx !== null && selectedBackpackDef) {
      if (ARTIFACT_SLOT_TO_TYPE[slot] === selectedBackpackDef.slotType) {
        onEquipArtifact(hero.id, selectedBackpackIdx, slot);
        setSelectedBackpackIdx(null);
        return;
      }
    }
    if (equipped) {
      onUnequipArtifact(hero.id, slot);
      setInspectedArtifactId(equipped);
    }
  };

  const handleBackpackClick = (idx: number) => {
    const artId = hero.backpack[idx];
    if (!artId) return;
    setInspectedArtifactId(artId);
    if (selectedBackpackIdx === idx) {
      onEquipArtifact(hero.id, idx);
      setSelectedBackpackIdx(null);
    } else {
      setSelectedBackpackIdx(idx);
    }
  };

  const warMachineEntries = [
    { key: 'ballista', label: 'Ballista', owned: hero.warMachines.ballista, desc: 'Fires bolts at enemy stacks each round.' },
    { key: 'first_aid_tent', label: 'First Aid Tent', owned: hero.warMachines.firstAidTent, desc: 'Heals injured allied stacks during battle.' },
    { key: 'ammo_cart', label: 'Ammo Cart', owned: hero.warMachines.ammoCart, desc: 'Provides unlimited shots for all allied shooters.' },
    { key: 'catapult', label: 'Catapult', owned: hero.warMachines.catapult, desc: 'Breaches fortified castle walls during sieges.' },
  ];

  const nonEmptySlotsCount = hero.army.filter(Boolean).length;

  return (
    <div className="homm-modal-backdrop" onClick={onClose}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 960, maxWidth: '97vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <SafePortraitImg
              src={assets?.getHeroPortraitUrl?.(hero.templateId, hero.faction)}
              fallbackSrc={assets?.getHeroFallbackUrl?.(hero.templateId, hero.faction)}
              alt={hero.name}
              size={52}
              accent={factionMeta.accentHex}
              rounded={10}
            />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 style={{ fontSize: '1.15rem' }}>{hero.name}</h2>
                <span
                  className="pill-badge"
                  style={{
                    background: `${factionMeta.accentHex}22`,
                    color: factionMeta.accentHex,
                    border: `1px solid ${factionMeta.accentHex}55`,
                  }}
                >
                  Lv.{hero.level} {hero.heroClassLabel ?? humanizeId(hero.heroClass)}
                </span>
                <FactionCrestSvg faction={hero.faction} size={20} />
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  marginTop: 5,
                  fontSize: '0.75rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: 190 }}>
                  <span>XP</span>
                  <div className="homm-bar-track" style={{ flex: 1, height: 6 }}>
                    <div
                      className="homm-bar-fill"
                      style={{
                        width: `${xpInfo.pct}%`,
                        background: 'linear-gradient(90deg, #d4af37, #f7dc84)',
                      }}
                    />
                  </div>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatNumber(hero.xp)} / {formatNumber(xpInfo.nextLevelXp)}
                  </span>
                </div>
                <span>
                  Move:{' '}
                  <strong style={{ color: '#4ade80' }}>
                    {Math.round(hero.movement)}/{Math.round(hero.maxMovement)}
                  </strong>
                </span>
                <span>
                  Mana:{' '}
                  <strong style={{ color: '#60a5fa' }}>
                    {hero.mana}/{hero.maxMana}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <RichTooltip
              content={
                hero.hasSpellbook
                  ? `Open ${hero.name}'s Spellbook (${hero.spellbook.length} spells known)`
                  : 'No Spellbook equipped — visit a Town Mage Guild and buy a Spellbook for 500 Gold.'
              }
            >
              <button
                type="button"
                className="homm-btn"
                disabled={!hero.hasSpellbook}
                onClick={onOpenSpellbook}
              >
                <IconChronicleBook size={15} />
                Spellbook
              </button>
            </RichTooltip>
            <button type="button" className="hud-icon-btn" onClick={onClose}>
              <IconCloseRune size={16} />
            </button>
          </div>
        </div>

        {/* Body: 2 Columns */}
        <div
          className="homm-modal-body"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 0.95fr)',
            gap: 16,
          }}
        >
          {/* Left Column: Primary Stats, Specialty, Secondary Skills, Army & War Machines */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* 4 Primary Stats + Morale / Luck */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
                gap: 6,
              }}
            >
              {(
                [
                  {
                    label: 'Attack',
                    val: effective.total.attack,
                    bonus: effective.bonus.attack,
                    desc: 'Increases physical damage dealt by your army (+5% per point above enemy Defense).',
                    icon: <IconCrossedSwords size={14} color="#f87171" />,
                  },
                  {
                    label: 'Defense',
                    val: effective.total.defense,
                    bonus: effective.bonus.defense,
                    desc: 'Reduces physical damage taken by your army (-2.5% per point above enemy Attack).',
                    icon: <IconShield size={14} color="#60a5fa" />,
                  },
                  {
                    label: 'Power',
                    val: effective.total.power,
                    bonus: effective.bonus.power,
                    desc: 'Increases spell damage, healing potency, and buff/debuff duration in combat.',
                    icon: <IconFlamePower size={14} color="#fb923c" />,
                  },
                  {
                    label: 'Knowl.',
                    val: effective.total.knowledge,
                    bonus: effective.bonus.knowledge,
                    desc: 'Determines Maximum Mana (10 × Knowledge, boosted by Intelligence).',
                    icon: <IconWandArcane size={14} color="#c084fc" />,
                  },
                  {
                    label: 'Morale',
                    val: effective.morale,
                    bonus: 0,
                    signed: true,
                    desc: 'Positive Morale grants extra combat turns; negative Morale can cause units to freeze.',
                    icon: <IconAward size={14} color="#f7dc84" />,
                  },
                  {
                    label: 'Luck',
                    val: effective.luck,
                    bonus: 0,
                    signed: true,
                    desc: 'Positive Luck gives a chance to strike for double base damage.',
                    icon: <IconCloverLuck size={14} color="#4ade80" />,
                  },
                ] as Array<{
                  label: string;
                  val: number;
                  bonus: number;
                  desc: string;
                  signed?: boolean;
                  icon: React.ReactNode;
                }>
              ).map((stat) => (
                <RichTooltip key={stat.label} style={{ width: '100%' }} content={stat.desc}>
                  <div
                    style={{
                      width: '100%',
                      padding: '8px 6px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.035)',
                      border: '1px solid rgba(212, 175, 55, 0.22)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 3,
                    }}
                  >
                    {stat.icon}
                    <span style={{ fontSize: '0.66rem', color: 'var(--text-secondary)' }}>
                      {stat.label}
                    </span>
                    <span
                      className="font-display"
                      style={{
                        fontSize: '1.05rem',
                        fontWeight: 700,
                        color:
                          stat.signed && stat.val < 0
                            ? '#f87171'
                            : stat.signed && stat.val > 0
                              ? '#4ade80'
                              : 'var(--text-parchment)',
                      }}
                    >
                      {stat.signed && stat.val > 0 ? `+${stat.val}` : stat.val}
                    </span>
                    {stat.bonus !== 0 && (
                      <span
                        style={{
                          fontSize: '0.62rem',
                          color: stat.bonus > 0 ? '#4ade80' : '#f87171',
                        }}
                      >
                        ({stat.bonus > 0 ? `+${stat.bonus}` : stat.bonus} art)
                      </span>
                    )}
                  </div>
                </RichTooltip>
              ))}
            </div>

            {/* Hero Specialty Card */}
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 9,
                background: 'rgba(212, 175, 55, 0.08)',
                border: '1px solid rgba(212, 175, 55, 0.3)',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <IconSparkleStar size={18} color="#f7dc84" />
              <div>
                <div
                  style={{
                    fontSize: '0.72rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--gold-primary)',
                  }}
                >
                  Specialty · {hero.specialty.label}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-parchment)' }}>
                  {hero.specialty.description}
                </div>
              </div>
            </div>

            {/* 8 Secondary Skills */}
            <div>
              <div className="hud-section-header">
                <span>
                  Secondary Skills ({hero.secondarySkills.length} / {MAX_SECONDARY_SKILLS})
                </span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 6,
                }}
              >
                {Array.from({ length: MAX_SECONDARY_SKILLS }).map((_, idx) => {
                  const sk = hero.secondarySkills[idx];
                  if (!sk) {
                    return (
                      <div
                        key={idx}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 7,
                          border: '1px dashed rgba(255,255,255,0.1)',
                          color: 'var(--text-muted)',
                          fontSize: '0.74rem',
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        Empty Skill Slot
                      </div>
                    );
                  }
                  const def = skillsById[sk.skillId];
                  const levelColor =
                    sk.level === 'expert'
                      ? '#f7dc84'
                      : sk.level === 'advanced'
                        ? '#60a5fa'
                        : '#94a3b8';
                  return (
                    <RichTooltip
                      key={sk.skillId}
                      style={{ width: '100%' }}
                      content={
                        def ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, width: 250 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                                {def.name}
                              </strong>
                              <span style={{ color: levelColor, textTransform: 'uppercase', fontSize: '0.7rem', fontWeight: 700 }}>
                                {sk.level}
                              </span>
                            </div>
                            {(['basic', 'advanced', 'expert'] as const).map((lvl) => (
                              <div
                                key={lvl}
                                style={{
                                  fontSize: '0.71rem',
                                  color: sk.level === lvl ? 'var(--text-parchment)' : 'var(--text-secondary)',
                                  fontWeight: sk.level === lvl ? 600 : 400,
                                }}
                              >
                                <span style={{ textTransform: 'capitalize' }}>{lvl}:</span>{' '}
                                {def.descriptions[lvl]}
                              </div>
                            ))}
                          </div>
                        ) : null
                      }
                    >
                      <div
                        style={{
                          width: '100%',
                          padding: '6px 8px',
                          borderRadius: 7,
                          background: 'rgba(255,255,255,0.035)',
                          border: `1px solid ${levelColor}44`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <SafePortraitImg
                          src={assets?.getSecondarySkillIconUrl?.(sk.skillId, sk.level)}
                          alt={def?.name ?? sk.skillId}
                          size={34}
                          accent={levelColor}
                          rounded={6}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                            }}
                          >
                            <span
                              style={{
                                fontSize: '0.78rem',
                                fontWeight: 600,
                                color: 'var(--text-parchment)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {def?.name ?? humanizeId(sk.skillId)}
                            </span>
                            <span
                              style={{
                                fontSize: '0.64rem',
                                fontWeight: 700,
                                textTransform: 'uppercase',
                                color: levelColor,
                                flexShrink: 0,
                              }}
                            >
                              {sk.level}
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: '0.68rem',
                              color: 'var(--text-secondary)',
                              marginTop: 2,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {def?.descriptions[sk.level] ?? ''}
                          </div>
                        </div>
                      </div>
                    </RichTooltip>
                  );
                })}
              </div>
            </div>

            {/* 7-Slot Army Strip */}
            <div>
              <div className="hud-section-header">
                <span>Army (Click to Swap/Merge · Shift+Click Empty to Split)</span>
                {selectedArmySlot !== null &&
                  onDismissArmySlot &&
                  nonEmptySlotsCount > 1 && (
                    <button
                      type="button"
                      className="hud-icon-btn"
                      style={{ height: 22, padding: '0 7px', color: '#fca5a5' }}
                      onClick={() => {
                        onDismissArmySlot(hero.id, selectedArmySlot);
                        setSelectedArmySlot(null);
                      }}
                    >
                      <IconTrash size={11} />
                      Dismiss Slot
                    </button>
                  )}
              </div>
              <div className="army-strip">
                {Array.from({ length: MAX_ARMY_SLOTS }).map((_, idx) => {
                  const slot = hero.army[idx] ?? null;
                  const creature = slot ? creaturesById[slot.creatureId] : null;
                  const selected = selectedArmySlot === idx;
                  return (
                    <RichTooltip
                      key={idx}
                      style={{ width: '100%' }}
                      content={
                        slot && creature ? (
                          <CreatureTooltipBody
                            creature={creature}
                            count={slot.count}
                            assets={assets}
                            ownerHero={hero}
                            artifactsById={artifactsById}
                          />
                        ) : null
                      }
                    >
                      <button
                        type="button"
                        className={`army-slot ${selected ? 'selected' : ''}`}
                        style={{ width: '100%' }}
                        onClick={(e) => handleArmySlotClick(idx, e.shiftKey)}
                      >
                        {slot && creature ? (
                          <>
                            <SafePortraitImg
                              src={assets?.getCreaturePortraitUrl?.(slot.creatureId)}
                              fallbackSrc={assets?.getCreatureFallbackUrl?.(
                                slot.creatureId,
                              )}
                              alt={creature.name}
                              size={38}
                              accent={getCreatureAccentHex(creature.faction)}
                            />
                            <span
                              style={{
                                fontSize: '0.64rem',
                                color: 'var(--text-secondary)',
                                maxWidth: '100%',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {creature.name}
                            </span>
                            <span className="army-slot-count">{slot.count}</span>
                          </>
                        ) : (
                          <span style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>
                            Empty
                          </span>
                        )}
                      </button>
                    </RichTooltip>
                  );
                })}
              </div>
              {selectedArmySlot !== null &&
                hero.army[selectedArmySlot] &&
                creaturesById[hero.army[selectedArmySlot]!.creatureId] && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'rgba(13, 17, 29, 0.85)',
                      border: '1px solid rgba(212, 175, 55, 0.35)',
                      display: 'flex',
                      justifyContent: 'center',
                    }}
                  >
                    <CreatureTooltipBody
                      creature={creaturesById[hero.army[selectedArmySlot]!.creatureId]}
                      count={hero.army[selectedArmySlot]!.count}
                      assets={assets}
                      ownerHero={hero}
                      artifactsById={artifactsById}
                    />
                  </div>
                )}
            </div>

            {/* War Machines Strip */}
            <div>
              <div className="hud-section-header">
                <span>War Machines</span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: 6,
                }}
              >
                {warMachineEntries.map((wm) => (
                  <RichTooltip
                    key={wm.key}
                    style={{ width: '100%' }}
                    content={
                      <div>
                        <strong style={{ color: 'var(--gold-bright)' }}>{wm.label}</strong>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                          {wm.desc}
                        </div>
                        <div style={{ fontSize: '0.69rem', marginTop: 2, color: wm.owned ? '#4ade80' : '#94a3b8' }}>
                          {wm.owned ? 'Equipped' : 'Purchase at a Town Blacksmith'}
                        </div>
                      </div>
                    }
                  >
                    <div
                      style={{
                        width: '100%',
                        padding: '6px 8px',
                        borderRadius: 7,
                        background: wm.owned
                          ? 'rgba(212, 175, 55, 0.14)'
                          : 'rgba(255, 255, 255, 0.025)',
                        border: `1px solid ${
                          wm.owned
                            ? 'rgba(212, 175, 55, 0.45)'
                            : 'rgba(255, 255, 255, 0.07)'
                        }`,
                        textAlign: 'center',
                        fontSize: '0.73rem',
                        color: wm.owned ? 'var(--gold-bright)' : 'var(--text-muted)',
                      }}
                    >
                      {wm.label}
                    </div>
                  </RichTooltip>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: 13-Slot Interactive Paper Doll + Backpack */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="hud-section-header">
              <span>Artifact Equipment (Click to Unequip)</span>
              {selectedBackpackDef && (
                <span style={{ color: '#4ade80' }}>
                  Equipping: {selectedBackpackDef.slotType}
                </span>
              )}
            </div>

            <div
              style={{
                padding: '12px 10px',
                borderRadius: 10,
                background: 'rgba(8, 10, 18, 0.65)',
                border: '1px solid rgba(212, 175, 55, 0.24)',
              }}
            >
              <div className="paper-doll-grid">
                {PAPER_DOLL_LAYOUT.map(({ slot, label, col, row }) => {
                  const artId = hero.equipment[slot];
                  const artDef = artId ? artifactsById[artId] : null;
                  const canAcceptSelected = Boolean(
                    selectedBackpackDef &&
                      ARTIFACT_SLOT_TO_TYPE[slot] === selectedBackpackDef.slotType,
                  );
                  return (
                    <RichTooltip
                      key={slot}
                      style={{ gridColumn: col, gridRow: row }}
                      content={
                        artDef ? (
                          <div style={{ width: 220 }}>
                            <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                              {artDef.name}
                            </strong>
                            <div style={{ fontSize: '0.68rem', color: RARITY_COLOR[artDef.rarity], textTransform: 'uppercase' }}>
                              {artDef.rarity} · {label}
                            </div>
                            <div style={{ fontSize: '0.73rem', marginTop: 4 }}>
                              {artDef.description}
                            </div>
                            <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', marginTop: 4 }}>
                              Click to unequip to backpack
                            </div>
                          </div>
                        ) : (
                          <span>Empty {label} slot</span>
                        )
                      }
                    >
                      <button
                        type="button"
                        className={`artifact-slot-box ${artDef ? 'filled' : ''}`}
                        style={{
                          borderColor: canAcceptSelected
                            ? '#4ade80'
                            : artDef
                              ? RARITY_COLOR[artDef.rarity] ?? '#d4af37'
                              : undefined,
                          boxShadow: canAcceptSelected
                            ? '0 0 12px rgba(74, 222, 128, 0.45)'
                            : undefined,
                        }}
                        onClick={() => handlePaperDollClick(slot)}
                        onMouseEnter={() => artId && setInspectedArtifactId(artId)}
                      >
                        {artDef ? (
                          <>
                            <SafePortraitImg
                              src={assets?.getArtifactIconUrl?.(artDef.id)}
                              alt={artDef.name}
                              size={34}
                              accent={RARITY_COLOR[artDef.rarity] ?? '#d4af37'}
                            />
                            <span
                              style={{
                                fontSize: '0.57rem',
                                color: 'var(--text-parchment)',
                                maxWidth: '100%',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {artDef.name}
                            </span>
                          </>
                        ) : (
                          <span
                            style={{
                              fontSize: '0.62rem',
                              color: canAcceptSelected ? '#4ade80' : 'var(--text-muted)',
                              textTransform: 'uppercase',
                            }}
                          >
                            {label}
                          </span>
                        )}
                      </button>
                    </RichTooltip>
                  );
                })}
              </div>
            </div>

            {/* Backpack */}
            <div>
              <div className="hud-section-header">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <IconBackpack size={13} />
                  Backpack ({hero.backpack.length}) — Click to Select, Double-Click to Equip
                </span>
              </div>
              {hero.backpack.length === 0 ? (
                <div
                  style={{
                    padding: '12px',
                    borderRadius: 8,
                    border: '1px dashed rgba(255,255,255,0.1)',
                    textAlign: 'center',
                    fontSize: '0.75rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  Backpack is empty
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
                    gap: 6,
                    maxHeight: 112,
                    overflowY: 'auto',
                  }}
                >
                  {hero.backpack.map((artId, idx) => {
                    const artDef = artifactsById[artId];
                    const selected = selectedBackpackIdx === idx;
                    return (
                      <RichTooltip
                        key={`${artId}-${idx}`}
                        style={{ width: '100%' }}
                        content={
                          artDef ? (
                            <div style={{ width: 220 }}>
                              <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                                {artDef.name}
                              </strong>
                              <div style={{ fontSize: '0.68rem', color: RARITY_COLOR[artDef.rarity], textTransform: 'uppercase' }}>
                                {artDef.rarity} · {artDef.slotType}
                              </div>
                              <div style={{ fontSize: '0.73rem', marginTop: 4 }}>
                                {artDef.description}
                              </div>
                            </div>
                          ) : null
                        }
                      >
                        <button
                          type="button"
                          onClick={() => handleBackpackClick(idx)}
                          onMouseEnter={() => setInspectedArtifactId(artId)}
                          style={{
                            width: '100%',
                            padding: 5,
                            borderRadius: 7,
                            background: selected
                              ? 'rgba(74, 222, 128, 0.18)'
                              : 'rgba(255,255,255,0.04)',
                            border: `1px solid ${
                              selected
                                ? '#4ade80'
                                : RARITY_COLOR[artDef?.rarity ?? 'treasure'] ??
                                  'rgba(212,175,55,0.3)'
                            }`,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 3,
                          }}
                        >
                          <SafePortraitImg
                            src={assets?.getArtifactIconUrl?.(artId)}
                            alt={artDef?.name ?? artId}
                            size={30}
                            accent={RARITY_COLOR[artDef?.rarity ?? 'treasure'] ?? '#d4af37'}
                          />
                          <span
                            style={{
                              fontSize: '0.58rem',
                              color: 'var(--text-primary)',
                              maxWidth: '100%',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {artDef?.name ?? humanizeId(artId)}
                          </span>
                        </button>
                      </RichTooltip>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Inspected Artifact Info Card */}
            <div
              style={{
                marginTop: 'auto',
                padding: '9px 11px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(212, 175, 55, 0.22)',
                minHeight: 62,
                fontSize: '0.76rem',
              }}
            >
              {inspectedArtDef ? (
                <>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <strong style={{ color: 'var(--gold-bright)' }}>
                      {inspectedArtDef.name}
                    </strong>
                    <span
                      style={{
                        fontSize: '0.67rem',
                        textTransform: 'uppercase',
                        color: RARITY_COLOR[inspectedArtDef.rarity] ?? '#d4af37',
                      }}
                    >
                      {inspectedArtDef.rarity} · {inspectedArtDef.slotType}
                    </span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>
                    {inspectedArtDef.description}
                  </div>
                </>
              ) : (
                <div style={{ color: 'var(--text-muted)' }}>
                  Hover or click any artifact to inspect its bonuses.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
