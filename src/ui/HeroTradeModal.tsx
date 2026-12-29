import React, { useState } from 'react';
import {
  IconArrowLeft,
  IconArrowRight,
  IconAward,
  IconBackpack,
  IconCloseRune,
  IconCloverLuck,
  IconExchangeArrows,
  IconSparkleStar,
} from './FantasyIcons';
import {
  ARTIFACT_SLOTS,
  getFactionMeta,
  MAX_ARMY_SLOTS,
  type ArtifactDefinition,
  type ArtifactId,
  type ArtifactSlot,
  type CreatureDefinition,
  type CreatureId,
  type HeroState,
  type SpellDefinition,
  type SpellId,
} from '../core';
import {
  FactionCrestSvg,
  SafePortraitImg,
  getHeroEffectiveStats,
  humanizeId,
  type UiAssetResolver,
} from './uiHelpers';
import { CreatureTooltipBody, RichTooltip, SpellTooltipBody } from './RichTooltip';

export interface HeroTradeModalProps {
  heroA: HeroState;
  heroB: HeroState;
  sharedSpells: SpellId[];
  creaturesById: Record<CreatureId, CreatureDefinition>;
  artifactsById: Record<ArtifactId, ArtifactDefinition>;
  spellsById: Record<SpellId, SpellDefinition>;
  assets?: UiAssetResolver;
  onSwapArmySlot: (
    fromHeroId: string,
    fromSlot: number,
    toHeroId: string,
    toSlot: number,
    split?: boolean,
  ) => void;
  onTransferAllTroops: (fromHeroId: string, toHeroId: string) => void;
  onTransferArtifact: (
    fromHeroId: string,
    toHeroId: string,
    artifactId: ArtifactId,
    fromSlot?: ArtifactSlot | 'backpack',
  ) => void;
  onClose: () => void;
}

const RARITY_COLOR: Record<string, string> = {
  treasure: '#94a3b8',
  minor: '#4ade80',
  major: '#60a5fa',
  relic: '#f59e0b',
};

export const HeroTradeModal: React.FC<HeroTradeModalProps> = ({
  heroA,
  heroB,
  sharedSpells,
  creaturesById,
  artifactsById,
  spellsById,
  assets,
  onSwapArmySlot,
  onTransferAllTroops,
  onTransferArtifact,
  onClose,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<{
    heroId: string;
    slot: number;
  } | null>(null);

  const handleSlotClick = (hero: HeroState, slotIdx: number, shiftKey: boolean) => {
    if (!selectedSlot) {
      if (hero.army[slotIdx]) {
        setSelectedSlot({ heroId: hero.id, slot: slotIdx });
      }
      return;
    }
    if (selectedSlot.heroId === hero.id && selectedSlot.slot === slotIdx) {
      setSelectedSlot(null);
      return;
    }
    const isSplit = shiftKey && !hero.army[slotIdx];
    onSwapArmySlot(selectedSlot.heroId, selectedSlot.slot, hero.id, slotIdx, isSplit);
    setSelectedSlot(null);
  };

  const renderHeroColumn = (hero: HeroState, otherHero: HeroState, side: 'left' | 'right') => {
    const factionMeta = getFactionMeta(hero.faction);
    const eff = getHeroEffectiveStats(hero, artifactsById);
    const equippedEntries = ARTIFACT_SLOTS.map((slot) => ({
      slot,
      artId: hero.equipment[slot],
    })).filter((e): e is { slot: ArtifactSlot; artId: ArtifactId } => Boolean(e.artId));

    return (
      <div
        style={{
          padding: 12,
          borderRadius: 11,
          background: 'rgba(12, 15, 25, 0.72)',
          border: `1px solid ${factionMeta.accentHex}44`,
          display: 'flex',
          flexDirection: 'column',
          gap: 11,
          minWidth: 0,
        }}
      >
        {/* Hero Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <SafePortraitImg
            src={assets?.getHeroPortraitUrl?.(hero.templateId, hero.faction)}
            fallbackSrc={assets?.getHeroFallbackUrl?.(hero.templateId, hero.faction)}
            alt={hero.name}
            size={54}
            accent={factionMeta.accentHex}
            rounded={9}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <strong
                className="font-display"
                style={{
                  fontSize: '0.96rem',
                  color: 'var(--gold-bright)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {hero.name}
              </strong>
              <FactionCrestSvg faction={hero.faction} size={18} />
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
              Lv.{hero.level} {hero.heroClassLabel ?? humanizeId(hero.heroClass)} · {hero.specialty.label}
            </div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                fontSize: '0.71rem',
                color: 'var(--text-primary)',
                marginTop: 3,
              }}
            >
              <span>A <strong>{eff.total.attack}</strong></span>
              <span>D <strong>{eff.total.defense}</strong></span>
              <span>P <strong>{eff.total.power}</strong></span>
              <span>K <strong>{eff.total.knowledge}</strong></span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#f7dc84' }}>
                <IconAward size={11} /> {eff.morale >= 0 ? `+${eff.morale}` : eff.morale}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#4ade80' }}>
                <IconCloverLuck size={11} /> {eff.luck >= 0 ? `+${eff.luck}` : eff.luck}
              </span>
            </div>
          </div>
        </div>

        {/* 7-Slot Army */}
        <div>
          <div className="hud-section-header">
            <span>Army (Click Swap/Merge · Shift+Click Split)</span>
            <RichTooltip
              content={`Transfer all possible troops to ${otherHero.name} (keeps 1 unit so ${hero.name} remains active)`}
            >
              <button
                type="button"
                className="hud-icon-btn"
                style={{ height: 22, padding: '0 7px', fontSize: '0.65rem' }}
                onClick={() => {
                  setSelectedSlot(null);
                  onTransferAllTroops(hero.id, otherHero.id);
                }}
              >
                {side === 'left' ? (
                  <>
                    <span>Transfer All</span>
                    <IconArrowRight size={11} />
                  </>
                ) : (
                  <>
                    <IconArrowLeft size={11} />
                    <span>Transfer All</span>
                  </>
                )}
              </button>
            </RichTooltip>
          </div>

          <div className="army-strip">
            {Array.from({ length: MAX_ARMY_SLOTS }).map((_, idx) => {
              const slot = hero.army[idx] ?? null;
              const cr = slot ? creaturesById[slot.creatureId] : null;
              const isSelected =
                selectedSlot?.heroId === hero.id && selectedSlot.slot === idx;
              return (
                <RichTooltip
                  key={idx}
                  style={{ width: '100%' }}
                  content={
                    slot && cr ? (
                      <CreatureTooltipBody creature={cr} count={slot.count} assets={assets} />
                    ) : null
                  }
                >
                  <button
                    type="button"
                    className={`army-slot ${isSelected ? 'selected' : ''}`}
                    style={{ width: '100%', minHeight: 62 }}
                    onClick={(e) => handleSlotClick(hero, idx, e.shiftKey)}
                  >
                    {slot && cr ? (
                      <>
                        <SafePortraitImg
                          src={assets?.getCreaturePortraitUrl?.(slot.creatureId)}
                          fallbackSrc={assets?.getCreatureFallbackUrl?.(slot.creatureId)}
                          alt={cr.name}
                          size={36}
                          accent={factionMeta.accentHex}
                        />
                        <span
                          style={{
                            fontSize: '0.58rem',
                            color: 'var(--text-secondary)',
                            maxWidth: '100%',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {cr.name}
                        </span>
                        <span className="army-slot-count">{slot.count}</span>
                      </>
                    ) : (
                      <span style={{ fontSize: '0.6rem', color: 'var(--text-muted)' }}>
                        Empty
                      </span>
                    )}
                  </button>
                </RichTooltip>
              );
            })}
          </div>
        </div>

        {/* Artifacts: Equipped & Backpack (Click to send to other hero) */}
        <div>
          <div className="hud-section-header">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <IconBackpack size={12} />
              Artifacts (Click to Give to {otherHero.name})
            </span>
          </div>
          {equippedEntries.length === 0 && hero.backpack.length === 0 ? (
            <div
              style={{
                padding: '10px',
                borderRadius: 8,
                border: '1px dashed rgba(255,255,255,0.1)',
                textAlign: 'center',
                fontSize: '0.73rem',
                color: 'var(--text-muted)',
              }}
            >
              No artifacts carried
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 132, overflowY: 'auto' }}>
              {equippedEntries.map(({ slot, artId }) => {
                const art = artifactsById[artId];
                const rarityCol = RARITY_COLOR[art?.rarity ?? 'treasure'] ?? '#d4af37';
                return (
                  <RichTooltip
                    key={`eq-${slot}`}
                    content={
                      <div style={{ width: 220 }}>
                        <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                          {art?.name ?? humanizeId(artId)}
                        </strong>
                        <div style={{ fontSize: '0.68rem', color: rarityCol, textTransform: 'uppercase' }}>
                          Equipped ({slot}) · {art?.rarity ?? 'artifact'}
                        </div>
                        <div style={{ fontSize: '0.72rem', marginTop: 3 }}>
                          {art?.description ?? ''}
                        </div>
                        <div style={{ fontSize: '0.67rem', color: '#86efac', marginTop: 4 }}>
                          Click to transfer to {otherHero.name}
                        </div>
                      </div>
                    }
                  >
                    <button
                      type="button"
                      className="hud-icon-btn"
                      style={{
                        height: 'auto',
                        padding: '4px 7px',
                        borderColor: `${rarityCol}88`,
                        gap: 6,
                      }}
                      onClick={() => onTransferArtifact(hero.id, otherHero.id, artId, slot)}
                    >
                      <SafePortraitImg
                        src={assets?.getArtifactIconUrl?.(artId)}
                        alt={art?.name ?? artId}
                        size={24}
                        accent={rarityCol}
                        rounded={4}
                      />
                      <span style={{ fontSize: '0.7rem' }}>
                        {art?.name ?? humanizeId(artId)}
                      </span>
                    </button>
                  </RichTooltip>
                );
              })}

              {hero.backpack.map((artId, idx) => {
                const art = artifactsById[artId];
                const rarityCol = RARITY_COLOR[art?.rarity ?? 'treasure'] ?? '#d4af37';
                return (
                  <RichTooltip
                    key={`bp-${artId}-${idx}`}
                    content={
                      <div style={{ width: 220 }}>
                        <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                          {art?.name ?? humanizeId(artId)}
                        </strong>
                        <div style={{ fontSize: '0.68rem', color: rarityCol, textTransform: 'uppercase' }}>
                          Backpack · {art?.rarity ?? 'artifact'}
                        </div>
                        <div style={{ fontSize: '0.72rem', marginTop: 3 }}>
                          {art?.description ?? ''}
                        </div>
                        <div style={{ fontSize: '0.67rem', color: '#86efac', marginTop: 4 }}>
                          Click to transfer to {otherHero.name}
                        </div>
                      </div>
                    }
                  >
                    <button
                      type="button"
                      className="hud-icon-btn"
                      style={{
                        height: 'auto',
                        padding: '4px 7px',
                        borderStyle: 'dashed',
                        borderColor: `${rarityCol}66`,
                        gap: 6,
                      }}
                      onClick={() => onTransferArtifact(hero.id, otherHero.id, artId, 'backpack')}
                    >
                      <SafePortraitImg
                        src={assets?.getArtifactIconUrl?.(artId)}
                        alt={art?.name ?? artId}
                        size={24}
                        accent={rarityCol}
                        rounded={4}
                      />
                      <span style={{ fontSize: '0.7rem' }}>
                        {art?.name ?? humanizeId(artId)}
                      </span>
                    </button>
                  </RichTooltip>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="homm-modal-backdrop" onClick={onClose}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 1020, maxWidth: '97vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="homm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <IconExchangeArrows size={20} color="#f7dc84" />
            <div>
              <h2 style={{ fontSize: '1.1rem' }}>
                Hero Exchange — {heroA.name} &amp; {heroB.name}
              </h2>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Swap or split army stacks, exchange artifacts, and share arcane knowledge
              </div>
            </div>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose}>
            <IconCloseRune size={15} />
          </button>
        </div>

        <div className="homm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Scholar Spell-Sharing Banner */}
          {sharedSpells.length > 0 && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 9,
                background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.14), rgba(212, 175, 55, 0.1))',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                fontSize: '0.78rem',
              }}
            >
              <IconSparkleStar size={15} color="#7dd3fc" />
              <strong style={{ color: '#bae6fd' }}>Scholar Knowledge Shared:</strong>
              {sharedSpells.map((spellId) => {
                const sp = spellsById[spellId];
                if (!sp) return null;
                return (
                  <RichTooltip
                    key={spellId}
                    content={<SpellTooltipBody spell={sp} hero={heroA} assets={assets} />}
                  >
                    <span
                      className="pill-badge"
                      style={{
                        background: 'rgba(15, 23, 42, 0.85)',
                        border: '1px solid rgba(125, 211, 252, 0.4)',
                        color: 'var(--text-parchment)',
                        padding: '2px 7px 2px 4px',
                      }}
                    >
                      <SafePortraitImg
                        src={assets?.getSpellIconUrl?.(spellId)}
                        alt={sp.name}
                        size={18}
                        rounded={4}
                      />
                      <span>{sp.name}</span>
                    </span>
                  </RichTooltip>
                );
              })}
            </div>
          )}

          {/* Side-by-Side Hero Columns */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
              gap: 14,
            }}
          >
            {renderHeroColumn(heroA, heroB, 'left')}
            {renderHeroColumn(heroB, heroA, 'right')}
          </div>
        </div>

        <div className="homm-modal-footer">
          <button type="button" className="homm-btn homm-btn-primary" onClick={onClose}>
            Done Exchanging
          </button>
        </div>
      </div>
    </div>
  );
};
