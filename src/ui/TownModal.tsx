import React, { useState } from 'react';
import {
  IconAnchor,
  IconArrowUpCircle,
  IconBuilding,
  IconCalendarSun,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChronicleBook,
  IconCloseRune,
  IconCoins,
  IconCrossedSwords,
  IconExchangeArrows,
  IconHammer,
  IconLock,
  IconShield,
  IconSkull,
  IconSparkleStar,
  IconUsers,
} from './FantasyIcons';
import {
  getFactionMeta,
  isCoreFaction,
  MAX_ARMY_SLOTS,
  RESOURCE_META,
  RESOURCE_TYPES,
  SHIPYARD_BOAT_COST,
  SPELLBOOK_COST,
  SPELL_SCHOOL_META,
  TAVERN_HERO_COST,
  WAR_MACHINE_COSTS,
  heroMeetsWisdomForSpell,
  type ArtifactDefinition,
  type ArtifactId,
  type BuildingDefinition,
  type BuildingId,
  type CreatureDefinition,
  type CreatureId,
  type GameDate,
  type HeroState,
  type HeroTemplate,
  type PlayerState,
  type ResourceType,
  type SecondarySkillDefinition,
  type SecondarySkillId,
  type SpellDefinition,
  type SpellId,
  type TownState,
  type WarMachineType,
  type WeekEvent,
} from '../core';
import {
  FactionCrestSvg,
  ResourceSvgIcon,
  SafePortraitImg,
  canAffordCost,
  formatNumber,
  formatWisdomShortBadge,
  getCostEntries,
  getHeroEffectiveStats,
  getSpellMasteryForHero,
  humanizeId,
  type UiAssetResolver,
} from './uiHelpers';
import {
  BuildingTooltipBody,
  CreatureTooltipBody,
  RichTooltip,
  SpellTooltipBody,
} from './RichTooltip';
import { useTouchInspect } from './TouchInspectContext';

export type TownTabId =
  | 'build'
  | 'recruit'
  | 'army'
  | 'mage_guild'
  | 'marketplace'
  | 'tavern'
  | 'blacksmith'
  | 'shipyard'
  | 'specials'
  | 'transformer';

export interface TavernHeroPreview {
  template: HeroTemplate;
  retainedHero: HeroState | null;
  isRetreated: boolean;
}

export interface TownModalProps {
  town: TownState;
  player: PlayerState;
  visitingHero: HeroState | null;
  garrisonHero: HeroState | null;
  townCanvasHostRef: React.Ref<HTMLDivElement>;
  activeTab: TownTabId;
  onChangeTab: (tab: TownTabId) => void;
  buildings: BuildingDefinition[];
  creaturesById: Record<CreatureId, CreatureDefinition>;
  spellsById: Record<SpellId, SpellDefinition>;
  heroTemplatesById: Record<string, HeroTemplate>;
  skillsById?: Record<SecondarySkillId, SecondarySkillDefinition>;
  artifactsById?: Record<ArtifactId, ArtifactDefinition>;
  getTavernPreview?: (templateId: string) => TavernHeroPreview | null;
  marketplaceCount: number;
  getMarketRate?: (
    sell: ResourceType,
    buy: ResourceType,
  ) => { give: number; receive: number };
  canBuildGrail: boolean;
  assets?: UiAssetResolver;
  townNotice?: string | null;
  onHoverBuilding?: (buildingId: BuildingId | null) => void;
  onBuildStructure: (buildingId: BuildingId) => void;
  onRecruitCreature: (creatureId: CreatureId, count: number) => void;
  onRecruitAllAvailable?: () => void;
  onUpgradeArmySlot: (location: 'garrison' | 'visiting', slotIndex: number) => void;
  onSwapTownArmySlots: (
    from: { location: 'garrison' | 'visiting'; slot: number },
    to: { location: 'garrison' | 'visiting'; slot: number },
    split?: boolean,
  ) => void;
  onSwapGarrisonVisitingHero?: () => void;
  onBuySpellbook: () => void;
  onTradeResource: (sell: ResourceType, buy: ResourceType, buyAmount: number) => void;
  onHireHero: (templateId: string) => void;
  onBuyWarMachine: (machine: WarMachineType) => void;
  onBuildBoat: () => void;
  onTransformSkeletons: (location: 'garrison' | 'visiting', slotIndex: number) => void;
  onOpenVisitingHeroSheet?: () => void;
  ownedTowns?: TownState[];
  date?: GameDate;
  currentWeekEvent?: WeekEvent;
  onSwitchTown?: (townId: string) => void;
  onPrevTown?: () => void;
  onNextTown?: () => void;
  onClose: () => void;
}

function getMarketSellAmount(
  sell: ResourceType,
  buy: ResourceType,
  marketplaceCount: number,
): number {
  const m = Math.max(1, Math.min(9, marketplaceCount));
  const efficiency = 0.2 + ((m - 1) / 8) * 0.3;
  const sellVal = RESOURCE_META[sell].marketBaseValue;
  const buyVal = RESOURCE_META[buy].marketBaseValue;
  if (buy === 'gold') return 1;
  return Math.max(1, Math.ceil(buyVal / (sellVal * efficiency)));
}

function getMarketGoldForSellingOne(
  sell: ResourceType,
  marketplaceCount: number,
): number {
  const m = Math.max(1, Math.min(9, marketplaceCount));
  const efficiency = 0.2 + ((m - 1) / 8) * 0.3;
  return Math.max(10, Math.floor(RESOURCE_META[sell].marketBaseValue * efficiency));
}

export const TownModal: React.FC<TownModalProps> = ({
  town,
  player,
  visitingHero,
  garrisonHero,
  townCanvasHostRef,
  activeTab,
  onChangeTab,
  buildings,
  creaturesById,
  spellsById,
  heroTemplatesById,
  skillsById,
  artifactsById,
  getTavernPreview,
  marketplaceCount,
  getMarketRate,
  canBuildGrail,
  assets,
  townNotice,
  onHoverBuilding,
  onBuildStructure,
  onRecruitCreature,
  onRecruitAllAvailable,
  onUpgradeArmySlot,
  onSwapTownArmySlots,
  onSwapGarrisonVisitingHero,
  onBuySpellbook,
  onTradeResource,
  onHireHero,
  onBuyWarMachine,
  onBuildBoat,
  onTransformSkeletons,
  onOpenVisitingHeroSheet,
  ownedTowns,
  date,
  currentWeekEvent,
  onSwitchTown,
  onPrevTown,
  onNextTown,
  onClose,
}) => {
  const [selectedArmyRef, setSelectedArmyRef] = useState<{
    location: 'garrison' | 'visiting';
    slot: number;
  } | null>(null);
  const [recruitCounts, setRecruitCounts] = useState<Record<string, number>>({});
  const [marketSell, setMarketSell] = useState<ResourceType>('gold');
  const [marketBuy, setMarketBuy] = useState<ResourceType>('wood');
  const [marketQty, setMarketQty] = useState<number>(1);
  const [selectedTavernTplId, setSelectedTavernTplId] = useState<string | null>(
    town.tavernHeroTemplateIds[0] ?? null,
  );
  const { isTouchDevice, inspectMode, toggleInspectMode } = useTouchInspect();
  const [townSwitcherOpen, setTownSwitcherOpen] = useState(false);

  const factionMeta = getFactionMeta(town.faction);
  const builtSet = new Set(town.buildings);

  const hasMarketplace = builtSet.has('marketplace');
  const hasTavern = builtSet.has('tavern');
  const hasBlacksmith = builtSet.has('blacksmith');
  const hasShipyard = builtSet.has('shipyard');
  const hasTransformer = builtSet.has('skeleton_transformer');
  const hasLibrary = town.faction === 'tower' && builtSet.has('library');
  let mageGuildLevel = 0;
  for (let lvl = 5; lvl >= 1; lvl--) {
    if (builtSet.has(`mage_guild_${lvl}` as BuildingId)) {
      mageGuildLevel = lvl;
      break;
    }
  }

  // Recruitable creatures per tier (1..7)
  const recruitableTiers: Array<{
    tier: number;
    creature: CreatureDefinition;
    available: number;
    upgraded: boolean;
  }> = [];
  for (let tier = 1; tier <= 7; tier++) {
    const upgId = `dwelling_${tier}_upg` as BuildingId;
    const baseId = `dwelling_${tier}` as BuildingId;
    const upgDef = buildings.find((b) => b.id === upgId);
    const baseDef = buildings.find((b) => b.id === baseId);
    const activeBuilding = builtSet.has(upgId)
      ? upgDef
      : builtSet.has(baseId)
        ? baseDef
        : null;
    if (!activeBuilding?.creatureId) continue;
    const creature = creaturesById[activeBuilding.creatureId];
    if (!creature) continue;
    const baseAvailable = baseDef?.creatureId
      ? town.availableCreatures[baseDef.creatureId] ?? 0
      : 0;
    const upgAvailable = upgDef?.creatureId
      ? town.availableCreatures[upgDef.creatureId] ?? 0
      : 0;
    const available = builtSet.has(upgId)
      ? Math.max(upgAvailable, town.availableCreatures[creature.id] ?? baseAvailable)
      : town.availableCreatures[creature.id] ?? 0;
    recruitableTiers.push({
      tier,
      creature,
      available,
      upgraded: builtSet.has(upgId),
    });
  }

  const totalAvailableUnits = recruitableTiers.reduce((acc, r) => acc + r.available, 0);

  const handleArmySlotClick = (
    location: 'garrison' | 'visiting',
    slot: number,
    shiftKey: boolean,
  ) => {
    const targetArmy = location === 'garrison' ? town.garrisonArmy : visitingHero?.army;
    if (!targetArmy) return;

    if (!selectedArmyRef) {
      if (targetArmy[slot]) {
        setSelectedArmyRef({ location, slot });
      }
      return;
    }
    if (selectedArmyRef.location === location && selectedArmyRef.slot === slot) {
      setSelectedArmyRef(null);
      return;
    }
    const isSplit = shiftKey && !targetArmy[slot];
    onSwapTownArmySlots(selectedArmyRef, { location, slot }, isSplit);
    setSelectedArmyRef(null);
  };

  const tabs: Array<{ id: TownTabId; label: string; icon: React.ReactNode; show: boolean }> = [
    { id: 'build', label: 'Build Tree', icon: <IconBuilding size={13} />, show: true },
    {
      id: 'recruit',
      label: `Recruit${totalAvailableUnits > 0 ? ` (${totalAvailableUnits})` : ''}`,
      icon: <IconCrossedSwords size={13} />,
      show: true,
    },
    { id: 'army', label: 'Garrison & Hero', icon: <IconShield size={13} />, show: true },
    {
      id: 'mage_guild',
      label: `Mage Guild${mageGuildLevel ? ` L${mageGuildLevel}` : ''}`,
      icon: <IconChronicleBook size={13} />,
      show: true,
    },
    { id: 'marketplace', label: 'Market', icon: <IconCoins size={13} />, show: true },
    { id: 'tavern', label: 'Tavern', icon: <IconUsers size={13} />, show: true },
    { id: 'blacksmith', label: 'Blacksmith', icon: <IconHammer size={13} />, show: true },
    { id: 'specials', label: `${factionMeta.name} Specials`, icon: <IconSparkleStar size={13} />, show: true },
    { id: 'shipyard', label: 'Shipyard', icon: <IconAnchor size={13} />, show: town.hasWaterAccess },
    {
      id: 'transformer',
      label: 'Skeleton Transformer',
      icon: <IconSkull size={13} />,
      show: town.faction === 'necropolis',
    },
  ];

  const activeRate = getMarketRate
    ? getMarketRate(marketSell, marketBuy)
    : marketBuy === 'gold'
      ? {
          give: 1,
          receive: getMarketGoldForSellingOne(marketSell, marketplaceCount),
        }
      : {
          give: getMarketSellAmount(marketSell, marketBuy, marketplaceCount),
          receive: 1,
        };

  const totalGive = activeRate.give * marketQty;
  const totalReceive = activeRate.receive * marketQty;
  const canExecuteTrade =
    hasMarketplace &&
    marketSell !== marketBuy &&
    marketQty > 0 &&
    (player.resources[marketSell] ?? 0) >= totalGive;

  const activeSpellHero = visitingHero ?? garrisonHero;

  return (
    <div className="town-fullscreen" data-faction={isCoreFaction(town.faction) ? town.faction : (factionMeta.visualTemplate ?? 'castle')} style={!isCoreFaction(town.faction) ? ({ '--faction-accent': factionMeta.accentHex, '--faction-accent-bright': factionMeta.secondaryHex } as React.CSSProperties) : undefined}>
      {/* Top Panoramic Interactive Town Scene */}
      <div className="town-scene-stage">
        <div
          ref={townCanvasHostRef}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        />

        {/* Sleek Single-Row Floating Town Header Bar (Zero Wrap at 1280x720 & 1440x900) */}
        <div className="town-header-bar hud-glass">
          <div className="town-header-identity">
            <FactionCrestSvg faction={town.faction} size={26} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <h2
                  style={{
                    fontSize: '0.98rem',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {town.name}
                </h2>
                {ownedTowns && ownedTowns.length > 1 && onSwitchTown && (
                  <div
                    style={{
                      position: 'relative',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 2,
                      flexShrink: 0,
                    }}
                  >
                    <RichTooltip content="Previous Town (Hotkey: [ or ←)">
                      <button
                        type="button"
                        className="hud-icon-btn"
                        style={{ width: 22, height: 22, padding: 0 }}
                        aria-label="Previous Town"
                        onClick={() => {
                          setTownSwitcherOpen(false);
                          if (onPrevTown) {
                            onPrevTown();
                          } else {
                            const idx = ownedTowns.findIndex((t) => t.id === town.id);
                            const prev =
                              ownedTowns[(idx - 1 + ownedTowns.length) % ownedTowns.length];
                            if (prev) onSwitchTown(prev.id);
                          }
                        }}
                      >
                        <IconChevronLeft size={13} />
                      </button>
                    </RichTooltip>
                    <button
                      type="button"
                      className={`hud-icon-btn ${townSwitcherOpen ? 'active' : ''}`}
                      style={{
                        height: 22,
                        padding: '0 6px',
                        fontSize: '0.67rem',
                        fontWeight: 700,
                        gap: 3,
                        color: 'var(--gold-bright)',
                      }}
                      aria-label="Switch Town"
                      onClick={() => setTownSwitcherOpen((v) => !v)}
                    >
                      <span>
                        {Math.max(1, ownedTowns.findIndex((t) => t.id === town.id) + 1)}/
                        {ownedTowns.length}
                      </span>
                      <IconChevronDown size={11} />
                    </button>
                    <RichTooltip content="Next Town (Hotkey: ] or → or T)">
                      <button
                        type="button"
                        className="hud-icon-btn"
                        style={{ width: 22, height: 22, padding: 0 }}
                        aria-label="Next Town"
                        onClick={() => {
                          setTownSwitcherOpen(false);
                          if (onNextTown) {
                            onNextTown();
                          } else {
                            const idx = ownedTowns.findIndex((t) => t.id === town.id);
                            const next = ownedTowns[(idx + 1) % ownedTowns.length];
                            if (next) onSwitchTown(next.id);
                          }
                        }}
                      >
                        <IconChevronRight size={13} />
                      </button>
                    </RichTooltip>

                    {townSwitcherOpen && (
                      <div
                        className="hud-glass-strong"
                        style={{
                          position: 'absolute',
                          top: 28,
                          left: 0,
                          minWidth: 218,
                          padding: 6,
                          borderRadius: 9,
                          zIndex: 50,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                          boxShadow: '0 12px 30px rgba(0,0,0,0.8)',
                        }}
                      >
                        {ownedTowns.map((t) => {
                          const isCurrent = t.id === town.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                setTownSwitcherOpen(false);
                                if (!isCurrent) onSwitchTown(t.id);
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                width: '100%',
                                padding: '5px 8px',
                                borderRadius: 6,
                                border: isCurrent
                                  ? '1px solid rgba(247, 220, 132, 0.55)'
                                  : '1px solid transparent',
                                background: isCurrent
                                  ? 'rgba(212, 175, 55, 0.16)'
                                  : 'transparent',
                                color: isCurrent
                                  ? 'var(--gold-bright)'
                                  : 'var(--text-parchment)',
                                fontSize: '0.74rem',
                                textAlign: 'left',
                                cursor: 'pointer',
                              }}
                            >
                              <FactionCrestSvg faction={t.faction} size={18} />
                              <span
                                style={{
                                  flex: 1,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                  fontWeight: isCurrent ? 700 : 500,
                                }}
                              >
                                {t.name}
                              </span>
                              <span
                                title={t.builtToday ? 'Built today (1/1)' : 'Ready to build (0/1)'}
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: '50%',
                                  flexShrink: 0,
                                  background: t.builtToday ? '#ef4444' : '#22c55e',
                                  boxShadow: t.builtToday
                                    ? '0 0 5px rgba(239,68,68,0.65)'
                                    : '0 0 6px rgba(34,197,94,0.8)',
                                }}
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                <span
                  className="pill-badge"
                  style={{
                    background: `${factionMeta.accentHex}22`,
                    color: factionMeta.accentHex,
                    flexShrink: 0,
                  }}
                >
                  {factionMeta.name} · {factionMeta.subtitle}
                </span>
                {town.hasGrail && (
                  <span
                    className="pill-badge"
                    style={{
                      background: 'rgba(247, 220, 132, 0.2)',
                      color: '#f7dc84',
                      flexShrink: 0,
                    }}
                  >
                    ★ {factionMeta.grailBuildingName}
                  </span>
                )}
              </div>
              <div
                className="town-header-subtitle"
                style={{
                  fontSize: '0.68rem',
                  color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {town.builtToday ? (
                  <span style={{ color: '#fca5a5' }}>Built today (1/1)</span>
                ) : (
                  <span style={{ color: '#4ade80' }}>Ready to build (0/1)</span>
                )}{' '}
                ·{' '}
                {isTouchDevice
                  ? 'Long-press or tap ? Inspect to preview blueprints'
                  : 'Hover structures below to preview blueprints'}
              </div>
            </div>
          </div>

          {/* Single-Row Calendar + Scrollable Resource Strip + Inspect + Leave Town */}
          <div className="town-header-right">
            {date && (
              <RichTooltip
                content={
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 240 }}>
                    <strong className="font-display" style={{ color: 'var(--gold-bright)' }}>
                      Month {date.month}, Week {date.week}, Day {date.day} (Day {date.day} of 7)
                    </strong>
                    {currentWeekEvent && (
                      <>
                        <div style={{ color: '#fde68a', fontWeight: 600 }}>
                          {currentWeekEvent.name}
                        </div>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.73rem' }}>
                          {currentWeekEvent.description}
                        </div>
                      </>
                    )}
                  </div>
                }
              >
                <div className="hud-calendar-pill town-header-calendar" data-testid="town-calendar-pill">
                  <IconCalendarSun size={13} />
                  <span>
                    M{date.month} · W{date.week} · Day {date.day}
                  </span>
                </div>
              </RichTooltip>
            )}
            <div className="town-header-resources">
              {RESOURCE_TYPES.map((res) => (
                <RichTooltip
                  key={res}
                  content={`${RESOURCE_META[res].label}: ${formatNumber(player.resources[res] ?? 0)}`}
                >
                  <div className="hud-resource-pill">
                    <ResourceSvgIcon type={res} size={14} />
                    <span className="hud-resource-val">
                      {formatNumber(player.resources[res] ?? 0)}
                    </span>
                  </div>
                </RichTooltip>
              ))}
            </div>
            <button
              type="button"
              className={`hud-icon-btn town-inspect-btn ${inspectMode ? 'active' : ''}`}
              aria-pressed={inspectMode}
              aria-label="Toggle Inspect Mode"
              title={inspectMode ? 'Inspect Mode ON (tap to exit)' : 'Inspect Mode (tap any structure or button to inspect)'}
              onClick={toggleInspectMode}
              style={{ flexShrink: 0, minWidth: 32, padding: '5px 8px', fontWeight: 800 }}
            >
              ?
            </button>
            <button
              type="button"
              className="homm-btn town-leave-btn"
              style={{
                padding: '5px 11px',
                fontSize: '0.74rem',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
              onClick={onClose}
            >
              <IconCloseRune size={13} />
              <span className="town-leave-label">Leave Town</span>
            </button>
          </div>
        </div>

        {/* Town Action Notice Toast */}
        {townNotice && (
          <div
            className="hud-glass-strong"
            style={{
              position: 'absolute',
              bottom: 12,
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '6px 16px',
              borderRadius: 999,
              fontSize: '0.78rem',
              color: 'var(--gold-bright)',
              zIndex: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 7,
            }}
          >
            <IconSparkleStar size={13} />
            <span>{townNotice}</span>
          </div>
        )}
      </div>

      {/* Bottom Illuminated Control Deck */}
      <div className="town-control-deck">
        {/* Tabs Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 14px',
            borderBottom: '1px solid rgba(212, 175, 55, 0.22)',
            gap: 10,
            flexShrink: 0,
          }}
        >
          <div className="homm-tab-bar">
            {tabs
              .filter((t) => t.show)
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`homm-tab ${activeTab === t.id ? 'active' : ''}`}
                  onClick={() => onChangeTab(t.id)}
                >
                  {t.icon}
                  {t.label}
                </button>
              ))}
          </div>

          {visitingHero && onOpenVisitingHeroSheet && (
            <button
              type="button"
              className="hud-icon-btn"
              onClick={onOpenVisitingHeroSheet}
            >
              Visiting: <strong>{visitingHero.name}</strong>
            </button>
          )}
        </div>

        {/* Tab Content Panel */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', minHeight: 0 }}>
          {/* 1. BUILD TREE (Hover previews blueprint on TownCanvas + RichTooltip!) */}
          {activeTab === 'build' && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))',
                gap: 8,
              }}
              onMouseLeave={() => onHoverBuilding?.(null)}
            >
              {buildings
                .filter((b) => (b.id === 'shipyard' ? town.hasWaterAccess : true))
                .map((b) => {
                  const isBuilt = builtSet.has(b.id);
                  const missingPrereqs = b.prerequisites.filter((p) => !builtSet.has(p));
                  const prereqsMet = missingPrereqs.length === 0;
                  const isGrail = b.id === 'grail_building';
                  const affordable = canAffordCost(player.resources, b.cost);
                  const canBuild =
                    !isBuilt &&
                    !town.builtToday &&
                    prereqsMet &&
                    affordable &&
                    (!isGrail || canBuildGrail);

                  return (
                    <RichTooltip
                      key={b.id}
                      style={{ width: '100%' }}
                      content={
                        <BuildingTooltipBody
                          building={b}
                          faction={town.faction}
                          builtSet={builtSet}
                          allBuildings={buildings}
                          treasury={player.resources}
                          builtToday={town.builtToday}
                          assets={assets}
                        />
                      }
                    >
                      <div
                        onMouseEnter={() => onHoverBuilding?.(isBuilt ? null : b.id)}
                        onMouseLeave={() => onHoverBuilding?.(null)}
                        style={{
                          width: '100%',
                          padding: '9px 10px',
                          borderRadius: 9,
                          background: isBuilt
                            ? 'rgba(34, 197, 94, 0.09)'
                            : canBuild
                              ? 'rgba(212, 175, 55, 0.1)'
                              : 'rgba(255, 255, 255, 0.03)',
                          border: `1px solid ${
                            isBuilt
                              ? 'rgba(34, 197, 94, 0.38)'
                              : canBuild
                                ? 'rgba(247, 220, 132, 0.5)'
                                : 'rgba(255, 255, 255, 0.08)'
                          }`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <SafePortraitImg
                              src={assets?.getBuildingIconUrl?.(b.id, town.faction)}
                              alt={b.name}
                              size={36}
                              accent={isBuilt ? '#4ade80' : factionMeta.accentHex}
                              rounded={6}
                            />
                            <span
                              style={{
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                color: isBuilt ? '#86efac' : 'var(--text-parchment)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {b.name}
                            </span>
                          </div>
                          {isBuilt ? (
                            <IconCheck size={14} color="#4ade80" />
                          ) : !prereqsMet ? (
                            <IconLock size={13} color="#94a3b8" />
                          ) : null}
                        </div>

                        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                          {b.description}
                        </div>

                        {!isBuilt && (
                          <>
                            {missingPrereqs.length > 0 && (
                              <div style={{ fontSize: '0.67rem', color: '#f59e0b' }}>
                                Requires:{' '}
                                {missingPrereqs
                                  .map(
                                    (id) =>
                                      buildings.find((x) => x.id === id)?.name ??
                                      humanizeId(id),
                                  )
                                  .join(', ')}
                              </div>
                            )}
                            {isGrail && !canBuildGrail && (
                              <div style={{ fontSize: '0.67rem', color: '#f59e0b' }}>
                                Requires visiting hero carrying the unearthed Grail
                              </div>
                            )}
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: 6,
                                marginTop: 'auto',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                              }}
                            >
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                {getCostEntries(b.cost).map(({ resource, amount }) => {
                                  const enough = (player.resources[resource] ?? 0) >= amount;
                                  return (
                                    <span
                                      key={resource}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 3,
                                        fontSize: '0.69rem',
                                        color: enough ? 'var(--text-primary)' : '#f87171',
                                      }}
                                    >
                                      <ResourceSvgIcon type={resource} size={12} />
                                      {formatNumber(amount)}
                                    </span>
                                  );
                                })}
                              </div>
                              <button
                                type="button"
                                className={`homm-btn ${canBuild ? 'homm-btn-primary' : ''}`}
                                style={{ padding: '4px 10px', fontSize: '0.7rem' }}
                                disabled={!canBuild}
                                onClick={() => onBuildStructure(b.id)}
                              >
                                Build
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </RichTooltip>
                  );
                })}
            </div>
          )}

          {/* 2. RECRUIT & 1-CLICK RECRUIT ALL */}
          {activeTab === 'recruit' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recruitableTiers.length > 0 && onRecruitAllAvailable && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '7px 11px',
                    borderRadius: 8,
                    background: 'rgba(212, 175, 55, 0.08)',
                    border: '1px solid rgba(212, 175, 55, 0.28)',
                  }}
                >
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    <strong>{totalAvailableUnits}</strong> creature(s) ready to recruit across{' '}
                    {recruitableTiers.length} dwelling(s)
                  </span>
                  <button
                    type="button"
                    className="homm-btn homm-btn-primary"
                    style={{ padding: '5px 12px', fontSize: '0.74rem' }}
                    disabled={totalAvailableUnits <= 0}
                    onClick={onRecruitAllAvailable}
                  >
                    <IconCrossedSwords size={13} />
                    Recruit All Available
                  </button>
                </div>
              )}

              {recruitableTiers.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 24 }}>
                  Construct creature dwellings in the Build Tree to recruit troops.
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
                    gap: 8,
                  }}
                >
                  {recruitableTiers.map(({ tier, creature, available }) => {
                    const costGold = creature.cost.gold ?? 1;
                    let maxAffordable = available;
                    for (const { resource, amount } of getCostEntries(creature.cost)) {
                      if (amount > 0) {
                        maxAffordable = Math.min(
                          maxAffordable,
                          Math.floor((player.resources[resource] ?? 0) / amount),
                        );
                      }
                    }
                    const desired = Math.min(
                      Math.max(1, recruitCounts[creature.id] ?? Math.max(1, maxAffordable)),
                      Math.max(1, maxAffordable),
                    );
                    const totalGold = costGold * desired;

                    return (
                      <div
                        key={creature.id}
                        style={{
                          padding: '9px 11px',
                          borderRadius: 9,
                          background: 'rgba(255,255,255,0.035)',
                          border: '1px solid rgba(212, 175, 55, 0.24)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <RichTooltip
                          style={{ width: '100%' }}
                          content={
                            <CreatureTooltipBody
                              creature={creature}
                              count={available}
                              assets={assets}
                            />
                          }
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
                            <SafePortraitImg
                              src={assets?.getCreaturePortraitUrl?.(creature.id)}
                              fallbackSrc={assets?.getCreatureFallbackUrl?.(creature.id)}
                              alt={creature.name}
                              size={46}
                              accent={factionMeta.accentHex}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                }}
                              >
                                <strong style={{ color: 'var(--text-parchment)', fontSize: '0.84rem' }}>
                                  T{tier} · {creature.name}
                                </strong>
                                <span
                                  className="pill-badge"
                                  style={{
                                    background:
                                      available > 0
                                        ? 'rgba(74, 222, 128, 0.16)'
                                        : 'rgba(255,255,255,0.06)',
                                    color: available > 0 ? '#86efac' : 'var(--text-muted)',
                                  }}
                                >
                                  Avail: {available}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.69rem', color: 'var(--text-secondary)' }}>
                                A:{creature.attack} D:{creature.defense} Dmg:{creature.minDamage}–
                                {creature.maxDamage} HP:{creature.hp} Spd:{creature.speed} · +
                                {creature.weeklyGrowth}/wk
                              </div>
                              <div style={{ display: 'flex', gap: 7, marginTop: 3 }}>
                                {getCostEntries(creature.cost).map(({ resource, amount }) => (
                                  <span
                                    key={resource}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3,
                                      fontSize: '0.68rem',
                                    }}
                                  >
                                    <ResourceSvgIcon type={resource} size={11} />
                                    {formatNumber(amount)}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </RichTooltip>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <input
                            type="range"
                            className="homm-slider"
                            min={1}
                            max={Math.max(1, maxAffordable)}
                            disabled={maxAffordable <= 0}
                            value={maxAffordable > 0 ? desired : 1}
                            onChange={(e) =>
                              setRecruitCounts((prev) => ({
                                ...prev,
                                [creature.id]: Number(e.target.value),
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="hud-icon-btn"
                            style={{ height: 26, fontSize: '0.69rem' }}
                            disabled={maxAffordable <= 0}
                            onClick={() =>
                              setRecruitCounts((prev) => ({
                                ...prev,
                                [creature.id]: maxAffordable,
                              }))
                            }
                          >
                            Max ({maxAffordable})
                          </button>
                          <button
                            type="button"
                            className="homm-btn homm-btn-primary"
                            style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                            disabled={maxAffordable <= 0}
                            onClick={() => onRecruitCreature(creature.id, desired)}
                          >
                            Buy {maxAffordable > 0 ? desired : 0} ({formatNumber(totalGold)}g)
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 3. ARMY MANAGEMENT (Garrison <-> Visiting Hero + Upgrades + Rich Tooltips) */}
          {activeTab === 'army' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.76rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <span>
                  Click any two slots across Garrison &amp; Visiting Hero to swap or
                  merge. Shift+Click an empty slot to split a stack in half.
                </span>
                {onSwapGarrisonVisitingHero && (visitingHero || garrisonHero) && (
                  <button
                    type="button"
                    className="hud-icon-btn"
                    onClick={onSwapGarrisonVisitingHero}
                  >
                    <IconExchangeArrows size={13} />
                    Swap Garrison ↔ Visitor
                  </button>
                )}
              </div>

              {(
                [
                  {
                    location: 'garrison' as const,
                    title: garrisonHero
                      ? `Town Garrison (${garrisonHero.name})`
                      : 'Town Garrison',
                    army: town.garrisonArmy,
                  },
                  {
                    location: 'visiting' as const,
                    title: visitingHero
                      ? `Visiting Hero: ${visitingHero.name} (Lv.${visitingHero.level})`
                      : 'Visiting Hero (None at Gate)',
                    army: visitingHero?.army ?? null,
                  },
                ]
              ).map(({ location, title, army }) => (
                <div key={location}>
                  <div className="hud-section-header">
                    <span>{title}</span>
                  </div>
                  {army ? (
                    <div className="army-strip">
                      {Array.from({ length: MAX_ARMY_SLOTS }).map((_, idx) => {
                        const slot = army[idx] ?? null;
                        const creature = slot ? creaturesById[slot.creatureId] : null;
                        const selected =
                          selectedArmyRef?.location === location &&
                          selectedArmyRef?.slot === idx;

                        const upgradedId = creature?.upgradesTo;
                        const canUpgradeHere = Boolean(
                          creature &&
                            upgradedId &&
                            creature.faction === town.faction &&
                            builtSet.has(`dwelling_${creature.tier}_upg` as BuildingId),
                        );

                        return (
                          <div
                            key={idx}
                            style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                          >
                            <RichTooltip
                              style={{ width: '100%' }}
                              content={
                                slot && creature ? (
                                  <CreatureTooltipBody
                                    creature={creature}
                                    count={slot.count}
                                    assets={assets}
                                  />
                                ) : null
                              }
                            >
                              <button
                                type="button"
                                className={`army-slot ${selected ? 'selected' : ''}`}
                                style={{ width: '100%' }}
                                onClick={(e) =>
                                  handleArmySlotClick(location, idx, e.shiftKey)
                                }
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
                                      accent={factionMeta.accentHex}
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
                            {canUpgradeHere && (
                              <RichTooltip
                                content={`Upgrade ${slot?.count ?? 0} ${creature?.pluralName} to ${creaturesById[upgradedId!]?.pluralName}`}
                              >
                                <button
                                  type="button"
                                  className="hud-icon-btn"
                                  style={{ height: 22, fontSize: '0.64rem', width: '100%' }}
                                  onClick={() => onUpgradeArmySlot(location, idx)}
                                >
                                  <IconArrowUpCircle size={11} color="#4ade80" />
                                  Upgrade
                                </button>
                              </RichTooltip>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: 14,
                        borderRadius: 8,
                        border: '1px dashed rgba(255,255,255,0.1)',
                        textAlign: 'center',
                        fontSize: '0.76rem',
                        color: 'var(--text-muted)',
                      }}
                    >
                      Move a hero onto this town&apos;s entrance or hire one at the Tavern.
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* 4. MAGE GUILD (Complete Spell Level, Wisdom Badges, School, Context & RichTooltip!) */}
          {activeTab === 'mage_guild' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {mageGuildLevel > 0
                      ? `Mage Guild Level ${mageGuildLevel} — Visiting heroes with a Spellbook copy eligible spells (Level 3+ requires Wisdom) and restore full mana.`
                      : 'Construct Mage Guild Level 1 in the Build Tree to unlock spells.'}
                  </div>
                  {hasLibrary && (
                    <span
                      className="pill-badge"
                      style={{
                        background: 'rgba(56, 189, 248, 0.16)',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        color: '#bae6fd',
                      }}
                    >
                      <IconSparkleStar size={11} />
                      Library Active (+1 Spell / Tier)
                    </span>
                  )}
                </div>
                {activeSpellHero && !activeSpellHero.hasSpellbook && mageGuildLevel > 0 && (
                  <button
                    type="button"
                    className="homm-btn homm-btn-primary"
                    disabled={player.resources.gold < SPELLBOOK_COST}
                    onClick={onBuySpellbook}
                  >
                    <IconChronicleBook size={14} />
                    Buy Spellbook ({SPELLBOOK_COST} Gold)
                  </button>
                )}
              </div>

              {mageGuildLevel > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {Array.from({ length: mageGuildLevel }).map((_, idx) => {
                    const tierSpells = town.mageGuildSpells[idx] ?? [];
                    const tierNum = (idx + 1) as 1 | 2 | 3 | 4 | 5;
                    return (
                      <div
                        key={idx}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'rgba(255,255,255,0.03)',
                          border: '1px solid rgba(212, 175, 55, 0.2)',
                        }}
                      >
                        <div className="hud-section-header">
                          <span>Level {tierNum} Spells</span>
                          <span style={{ color: 'var(--text-secondary)' }}>
                            Wisdom: {formatWisdomShortBadge(tierNum)}
                          </span>
                        </div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
                            gap: 7,
                          }}
                        >
                          {tierSpells.map((spellId) => {
                            const sp = spellsById[spellId];
                            if (!sp) return null;
                            const schoolMeta = SPELL_SCHOOL_META[sp.school];
                            const mastery = getSpellMasteryForHero(activeSpellHero, sp);
                            const manaCost = sp.scaling[mastery].manaCost;
                            const known = Boolean(activeSpellHero?.spellbook.includes(spellId));
                            const meetsWis = activeSpellHero
                              ? heroMeetsWisdomForSpell(activeSpellHero, sp.tier)
                              : true;
                            const status:
                              | 'known'
                              | 'can_learn'
                              | 'needs_spellbook'
                              | 'needs_wisdom' = !activeSpellHero
                              ? 'can_learn'
                              : known
                                ? 'known'
                                : !activeSpellHero.hasSpellbook
                                  ? 'needs_spellbook'
                                  : !meetsWis
                                    ? 'needs_wisdom'
                                    : 'can_learn';

                            return (
                              <RichTooltip
                                key={spellId}
                                style={{ width: '100%' }}
                                content={
                                  <SpellTooltipBody
                                    spell={sp}
                                    hero={activeSpellHero}
                                    assets={assets}
                                    learnedStatus={activeSpellHero ? status : undefined}
                                  />
                                }
                              >
                                <div
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    padding: '6px 9px',
                                    borderRadius: 8,
                                    background:
                                      status === 'known'
                                        ? 'rgba(34, 197, 94, 0.1)'
                                        : 'rgba(212, 175, 55, 0.08)',
                                    border: `1px solid ${
                                      status === 'known'
                                        ? 'rgba(74, 222, 128, 0.42)'
                                        : status === 'needs_wisdom'
                                          ? 'rgba(239, 68, 68, 0.35)'
                                          : 'rgba(212, 175, 55, 0.32)'
                                    }`,
                                  }}
                                >
                                  <SafePortraitImg
                                    src={assets?.getSpellIconUrl?.(spellId)}
                                    alt={sp.name}
                                    size={30}
                                    accent={schoolMeta.color}
                                    rounded={5}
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
                                      <strong
                                        style={{
                                          fontSize: '0.76rem',
                                          color: 'var(--text-parchment)',
                                          whiteSpace: 'nowrap',
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                        }}
                                      >
                                        {sp.name}
                                      </strong>
                                      {status === 'known' ? (
                                        <IconCheck size={12} color="#4ade80" />
                                      ) : status === 'needs_wisdom' ||
                                        status === 'needs_spellbook' ? (
                                        <IconLock size={11} color="#f59e0b" />
                                      ) : null}
                                    </div>
                                    <div
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        fontSize: '0.64rem',
                                        marginTop: 1,
                                      }}
                                    >
                                      <span style={{ color: schoolMeta.color }}>
                                        L{sp.tier} · {sp.context === 'combat' ? 'Combat' : 'Adv.'}
                                      </span>
                                      <span style={{ color: '#93c5fd', fontWeight: 700 }}>
                                        {manaCost} MP
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </RichTooltip>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 5. MARKETPLACE */}
          {activeTab === 'marketplace' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {!hasMarketplace ? (
                <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 24 }}>
                  Construct a Marketplace in the Build Tree to trade resources.
                </div>
              ) : (
                <>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    Owned Marketplaces:{' '}
                    <strong style={{ color: 'var(--gold-bright)' }}>
                      {Math.max(1, marketplaceCount)}
                    </strong>{' '}
                    — More marketplaces across your kingdom improve exchange rates.
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr 180px',
                      gap: 12,
                      alignItems: 'start',
                    }}
                  >
                    <div>
                      <div className="hud-section-header">
                        <span>Sell Resource</span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {RESOURCE_TYPES.map((res) => (
                          <button
                            key={res}
                            type="button"
                            className={`hud-icon-btn ${marketSell === res ? 'active' : ''}`}
                            onClick={() => setMarketSell(res)}
                          >
                            <ResourceSvgIcon type={res} size={14} />
                            <span>{RESOURCE_META[res].label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="hud-section-header">
                        <span>Receive Resource</span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {RESOURCE_TYPES.map((res) => (
                          <button
                            key={res}
                            type="button"
                            disabled={res === marketSell}
                            className={`hud-icon-btn ${marketBuy === res ? 'active' : ''}`}
                            onClick={() => setMarketBuy(res)}
                          >
                            <ResourceSvgIcon type={res} size={14} />
                            <span>{RESOURCE_META[res].label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div
                      style={{
                        padding: 10,
                        borderRadius: 9,
                        background: 'rgba(255,255,255,0.035)',
                        border: '1px solid rgba(212, 175, 55, 0.25)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                        Quantity:{' '}
                        <strong style={{ color: 'var(--text-parchment)' }}>
                          {marketQty}
                        </strong>
                      </div>
                      <input
                        type="range"
                        className="homm-slider"
                        min={1}
                        max={20}
                        value={marketQty}
                        onChange={(e) => setMarketQty(Number(e.target.value))}
                      />
                      <div style={{ fontSize: '0.73rem', color: 'var(--gold-bright)' }}>
                        {marketSell === marketBuy
                          ? 'Pick two different resources'
                          : `Trade ${formatNumber(totalGive)} ${RESOURCE_META[marketSell].label} → ${formatNumber(totalReceive)} ${RESOURCE_META[marketBuy].label}`}
                      </div>
                      <button
                        type="button"
                        className="homm-btn homm-btn-primary"
                        disabled={!canExecuteTrade}
                        onClick={() => onTradeResource(marketSell, marketBuy, marketQty)}
                      >
                        Trade
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 6. TAVERN (Full Hero Dossier & Retreated Hero Showcase) */}
          {activeTab === 'tavern' && (
            <div>
              {!hasTavern ? (
                <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 24 }}>
                  Construct a Tavern in the Build Tree to recruit Heroes.
                </div>
              ) : town.tavernHeroTemplateIds.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 24 }}>
                  No heroes available in the Tavern this week.
                </div>
              ) : (
                (() => {
                  const previews: TavernHeroPreview[] = town.tavernHeroTemplateIds
                    .map((tplId) => {
                      if (getTavernPreview) {
                        const p = getTavernPreview(tplId);
                        if (p) return p;
                      }
                      const tpl = heroTemplatesById[tplId];
                      if (!tpl) return null;
                      return { template: tpl, retainedHero: null, isRetreated: false };
                    })
                    .filter((p): p is TavernHeroPreview => Boolean(p));

                  const activePreview =
                    previews.find((p) => p.template.id === selectedTavernTplId) ??
                    previews[0] ??
                    null;
                  const blocked = Boolean(visitingHero && garrisonHero);
                  const affordable = player.resources.gold >= TAVERN_HERO_COST;

                  return (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(280px, 340px) minmax(0, 1fr)',
                        gap: 12,
                        alignItems: 'start',
                      }}
                    >
                      {/* Left Column: Selectable Tavern Hero Cards */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div className="hud-section-header" style={{ marginBottom: 0 }}>
                          <span>Available Heroes ({previews.length})</span>
                          <span style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>
                            Click to inspect
                          </span>
                        </div>
                        {previews.map((preview) => {
                          const { template: tpl, retainedHero, isRetreated } = preview;
                          const isSelected = activePreview?.template.id === tpl.id;
                          const accent = getFactionMeta(tpl.faction).accentHex;
                          const level = retainedHero?.level ?? 1;
                          const stats = retainedHero
                            ? getHeroEffectiveStats(retainedHero, artifactsById).total
                            : tpl.startingStats;
                          const skills = retainedHero?.secondarySkills ?? tpl.startingSkills;
                          const hasSpellbook = retainedHero
                            ? retainedHero.hasSpellbook
                            : tpl.startingSpells.length > 0;
                          const spellCount = retainedHero
                            ? retainedHero.spellbook.length
                            : tpl.startingSpells.length;

                          return (
                            <div
                              key={tpl.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => setSelectedTavernTplId(tpl.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setSelectedTavernTplId(tpl.id);
                                }
                              }}
                              style={{
                                padding: '10px 11px',
                                borderRadius: 10,
                                cursor: 'pointer',
                                background: isSelected
                                  ? 'linear-gradient(135deg, rgba(212, 175, 55, 0.16), rgba(15, 23, 42, 0.72))'
                                  : isRetreated
                                    ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.11), rgba(255,255,255,0.03))'
                                    : 'rgba(255,255,255,0.035)',
                                border: `1px solid ${
                                  isSelected
                                    ? 'rgba(247, 220, 132, 0.75)'
                                    : isRetreated
                                      ? 'rgba(251, 191, 36, 0.45)'
                                      : 'rgba(212, 175, 55, 0.22)'
                                }`,
                                boxShadow: isSelected
                                  ? '0 0 14px rgba(212, 175, 55, 0.18)'
                                  : 'none',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 8,
                              }}
                            >
                              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <SafePortraitImg
                                  src={assets?.getHeroPortraitUrl?.(tpl.id, tpl.faction)}
                                  fallbackSrc={assets?.getHeroFallbackUrl?.(tpl.id, tpl.faction)}
                                  alt={tpl.name}
                                  size={54}
                                  accent={isRetreated ? '#fbbf24' : accent}
                                  rounded={8}
                                />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                      flexWrap: 'wrap',
                                    }}
                                  >
                                    <strong
                                      className="font-display"
                                      style={{ color: 'var(--gold-bright)', fontSize: '0.88rem' }}
                                    >
                                      {tpl.name}
                                    </strong>
                                    <span
                                      className="pill-badge"
                                      style={{
                                        background: 'rgba(255,255,255,0.08)',
                                        color: 'var(--text-parchment)',
                                      }}
                                    >
                                      Lv.{level}
                                    </span>
                                    {isRetreated && (
                                      <span
                                        className="pill-badge"
                                        style={{
                                          background: 'rgba(245, 158, 11, 0.24)',
                                          border: '1px solid rgba(251, 191, 36, 0.65)',
                                          color: '#fde68a',
                                          boxShadow: '0 0 8px rgba(245, 158, 11, 0.35)',
                                        }}
                                      >
                                        ★ Retreated Hero
                                      </span>
                                    )}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: '0.71rem',
                                      color: 'var(--text-secondary)',
                                      marginTop: 1,
                                    }}
                                  >
                                    {tpl.title} · {tpl.heroClassLabel ?? humanizeId(tpl.heroClass)}
                                  </div>
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 8,
                                      fontSize: '0.7rem',
                                      color: 'var(--text-primary)',
                                      marginTop: 3,
                                    }}
                                  >
                                    <span>A:{stats.attack}</span>
                                    <span>D:{stats.defense}</span>
                                    <span>P:{stats.power}</span>
                                    <span>K:{stats.knowledge}</span>
                                    <span style={{ color: hasSpellbook ? '#93c5fd' : 'var(--text-muted)' }}>
                                      · {hasSpellbook ? `${spellCount} Spells` : 'No Book'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                }}
                              >
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    flexWrap: 'wrap',
                                    minWidth: 0,
                                  }}
                                >
                                  {skills.slice(0, 3).map((sk) => (
                                    <span
                                      key={sk.skillId}
                                      className="pill-badge"
                                      style={{
                                        background:
                                          sk.skillId === 'wisdom'
                                            ? 'rgba(59, 130, 246, 0.18)'
                                            : 'rgba(255,255,255,0.06)',
                                        border:
                                          sk.skillId === 'wisdom'
                                            ? '1px solid rgba(96, 165, 250, 0.45)'
                                            : '1px solid rgba(255,255,255,0.1)',
                                        color:
                                          sk.skillId === 'wisdom'
                                            ? '#bfdbfe'
                                            : 'var(--text-secondary)',
                                      }}
                                    >
                                      {humanizeId(sk.level).slice(0, 3)}.{' '}
                                      {skillsById?.[sk.skillId]?.name ?? humanizeId(sk.skillId)}
                                    </span>
                                  ))}
                                  {skills.length > 3 && (
                                    <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                                      +{skills.length - 3}
                                    </span>
                                  )}
                                </div>
                                <RichTooltip
                                  content={
                                    blocked
                                      ? 'Both town gate and garrison are occupied by heroes'
                                      : !affordable
                                        ? `Requires ${formatNumber(TAVERN_HERO_COST)} Gold`
                                        : isRetreated
                                          ? `Re-hire returning hero ${tpl.name} (keeps Level, Skills, Spells & Artifacts) for ${formatNumber(TAVERN_HERO_COST)} Gold`
                                          : `Recruit ${tpl.name} for ${formatNumber(TAVERN_HERO_COST)} Gold`
                                  }
                                >
                                  <button
                                    type="button"
                                    className="homm-btn homm-btn-primary"
                                    style={{ padding: '5px 11px', fontSize: '0.72rem', flexShrink: 0 }}
                                    disabled={blocked || !affordable}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onHireHero(tpl.id);
                                    }}
                                  >
                                    {isRetreated ? 'Re-Hire' : 'Hire'} ({formatNumber(TAVERN_HERO_COST)}g)
                                  </button>
                                </RichTooltip>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Right Column: Live Hero Dossier & Retreated Showcase */}
                      {activePreview &&
                        (() => {
                          const { template: tpl, retainedHero, isRetreated } = activePreview;
                          const accent = getFactionMeta(tpl.faction).accentHex;
                          const level = retainedHero?.level ?? 1;
                          const effective = retainedHero
                            ? getHeroEffectiveStats(retainedHero, artifactsById)
                            : null;
                          const stats = effective ? effective.total : tpl.startingStats;
                          const skills = retainedHero?.secondarySkills ?? tpl.startingSkills;
                          const hasSpellbook = retainedHero
                            ? retainedHero.hasSpellbook
                            : tpl.startingSpells.length > 0;
                          const knownSpells = retainedHero
                            ? retainedHero.spellbook
                            : tpl.startingSpells;
                          const armySlots = tpl.startingArmy;
                          const retainedArtifactIds: ArtifactId[] = retainedHero
                            ? [
                                ...Object.values(retainedHero.equipment).filter(
                                  (id): id is ArtifactId => Boolean(id),
                                ),
                                ...retainedHero.backpack,
                              ]
                            : [];

                          return (
                            <div
                              style={{
                                padding: '12px 14px',
                                borderRadius: 10,
                                background:
                                  'linear-gradient(180deg, rgba(16, 20, 34, 0.88), rgba(10, 13, 24, 0.94))',
                                border: `1px solid ${
                                  isRetreated
                                    ? 'rgba(251, 191, 36, 0.5)'
                                    : 'rgba(212, 175, 55, 0.3)'
                                }`,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 10,
                              }}
                            >
                              {/* Dossier Header */}
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  justifyContent: 'space-between',
                                  gap: 12,
                                }}
                              >
                                <div style={{ display: 'flex', gap: 11, alignItems: 'center', minWidth: 0 }}>
                                  <SafePortraitImg
                                    src={assets?.getHeroPortraitUrl?.(tpl.id, tpl.faction)}
                                    fallbackSrc={assets?.getHeroFallbackUrl?.(tpl.id, tpl.faction)}
                                    alt={tpl.name}
                                    size={64}
                                    accent={isRetreated ? '#fbbf24' : accent}
                                    rounded={9}
                                  />
                                  <div style={{ minWidth: 0 }}>
                                    <div
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 7,
                                        flexWrap: 'wrap',
                                      }}
                                    >
                                      <h3
                                        className="font-display"
                                        style={{
                                          margin: 0,
                                          fontSize: '1.02rem',
                                          color: 'var(--gold-bright)',
                                        }}
                                      >
                                        {tpl.name}
                                      </h3>
                                      <span
                                        className="pill-badge"
                                        style={{
                                          background: 'rgba(212, 175, 55, 0.16)',
                                          color: 'var(--gold-bright)',
                                        }}
                                      >
                                        Lv.{level} {tpl.heroClassLabel ?? humanizeId(tpl.heroClass)}
                                      </span>
                                      {isRetreated && (
                                        <span
                                          className="pill-badge"
                                          style={{
                                            background: 'rgba(245, 158, 11, 0.24)',
                                            border: '1px solid rgba(251, 191, 36, 0.7)',
                                            color: '#fde68a',
                                            boxShadow: '0 0 10px rgba(245, 158, 11, 0.38)',
                                          }}
                                        >
                                          ★ Retreated Hero · Retained Progress
                                        </span>
                                      )}
                                    </div>
                                    <div
                                      style={{
                                        fontSize: '0.74rem',
                                        color: 'var(--text-secondary)',
                                        marginTop: 2,
                                      }}
                                    >
                                      {tpl.title} · {getFactionMeta(tpl.faction).name}
                                    </div>
                                    <div
                                      style={{
                                        fontSize: '0.72rem',
                                        color: '#fde68a',
                                        marginTop: 3,
                                      }}
                                    >
                                      <strong>Specialty — {tpl.specialty.label}:</strong>{' '}
                                      <span style={{ color: 'var(--text-parchment)' }}>
                                        {tpl.specialty.description}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Primary Stats 4-Pill Strip */}
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(4, 46px)',
                                    gap: 5,
                                    flexShrink: 0,
                                  }}
                                >
                                  {(
                                    [
                                      ['ATK', stats.attack, '#fca5a5'],
                                      ['DEF', stats.defense, '#93c5fd'],
                                      ['POW', stats.power, '#d8b4fe'],
                                      ['KNW', stats.knowledge, '#86efac'],
                                    ] as const
                                  ).map(([lbl, val, col]) => (
                                    <div
                                      key={lbl}
                                      style={{
                                        padding: '5px 4px',
                                        borderRadius: 7,
                                        background: 'rgba(255,255,255,0.04)',
                                        border: '1px solid rgba(212, 175, 55, 0.2)',
                                        textAlign: 'center',
                                      }}
                                    >
                                      <div style={{ fontSize: '0.58rem', color: 'var(--text-muted)' }}>
                                        {lbl}
                                      </div>
                                      <div
                                        className="font-display"
                                        style={{ fontSize: '0.92rem', fontWeight: 700, color: col }}
                                      >
                                        {val}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              {/* Skills + Spellbook Row */}
                              <div
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: '1.25fr 1fr',
                                  gap: 10,
                                }}
                              >
                                {/* Secondary Skills with Illustrated Icons */}
                                <div
                                  style={{
                                    padding: '8px 10px',
                                    borderRadius: 8,
                                    background: 'rgba(255,255,255,0.03)',
                                    border: '1px solid rgba(255,255,255,0.08)',
                                  }}
                                >
                                  <div
                                    style={{
                                      fontSize: '0.66rem',
                                      textTransform: 'uppercase',
                                      letterSpacing: '0.07em',
                                      color: 'var(--gold-primary)',
                                      marginBottom: 6,
                                    }}
                                  >
                                    {isRetreated ? 'Retained Secondary Skills' : 'Starting Secondary Skills'} ({skills.length})
                                  </div>
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                    {skills.map((sk) => {
                                      const def = skillsById?.[sk.skillId];
                                      return (
                                        <RichTooltip
                                          key={sk.skillId}
                                          content={
                                            <div style={{ maxWidth: 230 }}>
                                              <strong style={{ color: 'var(--gold-bright)' }}>
                                                {humanizeId(sk.level)} {def?.name ?? humanizeId(sk.skillId)}
                                              </strong>
                                              {def?.descriptions?.[sk.level] && (
                                                <div
                                                  style={{
                                                    fontSize: '0.72rem',
                                                    color: 'var(--text-secondary)',
                                                    marginTop: 3,
                                                  }}
                                                >
                                                  {def.descriptions[sk.level]}
                                                </div>
                                              )}
                                            </div>
                                          }
                                        >
                                          <div
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: 6,
                                              padding: '4px 7px',
                                              borderRadius: 7,
                                              background:
                                                sk.skillId === 'wisdom'
                                                  ? 'rgba(59, 130, 246, 0.14)'
                                                  : 'rgba(255,255,255,0.04)',
                                              border:
                                                sk.skillId === 'wisdom'
                                                  ? '1px solid rgba(96, 165, 250, 0.45)'
                                                  : '1px solid rgba(212, 175, 55, 0.2)',
                                            }}
                                          >
                                            <SafePortraitImg
                                              src={assets?.getSecondarySkillIconUrl?.(sk.skillId, sk.level)}
                                              alt={def?.name ?? sk.skillId}
                                              size={28}
                                              accent={sk.skillId === 'wisdom' ? '#60a5fa' : '#d4af37'}
                                              rounded={5}
                                            />
                                            <div style={{ lineHeight: 1.15 }}>
                                              <div
                                                style={{
                                                  fontSize: '0.71rem',
                                                  fontWeight: 600,
                                                  color: 'var(--text-parchment)',
                                                }}
                                              >
                                                {def?.name ?? humanizeId(sk.skillId)}
                                              </div>
                                              <div style={{ fontSize: '0.62rem', color: 'var(--gold-primary)' }}>
                                                {humanizeId(sk.level)}
                                              </div>
                                            </div>
                                          </div>
                                        </RichTooltip>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Spellbook & Known Spells */}
                                <div
                                  style={{
                                    padding: '8px 10px',
                                    borderRadius: 8,
                                    background: 'rgba(255,255,255,0.03)',
                                    border: '1px solid rgba(255,255,255,0.08)',
                                  }}
                                >
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      marginBottom: 6,
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: '0.66rem',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.07em',
                                        color: 'var(--gold-primary)',
                                      }}
                                    >
                                      Spellbook &amp; Spells
                                    </span>
                                    <span
                                      className="pill-badge"
                                      style={{
                                        background: hasSpellbook
                                          ? 'rgba(59, 130, 246, 0.18)'
                                          : 'rgba(148, 163, 184, 0.14)',
                                        color: hasSpellbook ? '#93c5fd' : 'var(--text-muted)',
                                      }}
                                    >
                                      <IconChronicleBook size={10} />
                                      {hasSpellbook
                                        ? `${knownSpells.length} Known`
                                        : 'No Spellbook'}
                                    </span>
                                  </div>
                                  {knownSpells.length === 0 ? (
                                    <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                                      {hasSpellbook
                                        ? 'Carries an empty Spellbook ready to copy Mage Guild spells.'
                                        : 'Begins without a Spellbook (can buy one for 500g at a Mage Guild).'}
                                    </div>
                                  ) : (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                      {knownSpells.slice(0, 8).map((spId) => {
                                        const sp = spellsById[spId];
                                        if (!sp) return null;
                                        return (
                                          <RichTooltip
                                            key={spId}
                                            content={
                                              <SpellTooltipBody
                                                spell={sp}
                                                hero={retainedHero}
                                                assets={assets}
                                              />
                                            }
                                          >
                                            <div
                                              style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: 4,
                                                padding: '2px 6px',
                                                borderRadius: 6,
                                                background: 'rgba(59, 130, 246, 0.12)',
                                                border: '1px solid rgba(96, 165, 250, 0.3)',
                                                fontSize: '0.68rem',
                                                color: '#dbeafe',
                                              }}
                                            >
                                              <SafePortraitImg
                                                src={assets?.getSpellIconUrl?.(sp.id)}
                                                alt={sp.name}
                                                size={18}
                                                accent={SPELL_SCHOOL_META[sp.school].color}
                                                rounded={3}
                                              />
                                              <span>{sp.name}</span>
                                            </div>
                                          </RichTooltip>
                                        );
                                      })}
                                      {knownSpells.length > 8 && (
                                        <span
                                          style={{
                                            fontSize: '0.68rem',
                                            color: '#93c5fd',
                                            alignSelf: 'center',
                                          }}
                                        >
                                          +{knownSpells.length - 8} more
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Starting / Fresh Army & Retained Artifacts Row */}
                              <div
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns:
                                    retainedArtifactIds.length > 0 ? '1fr 1fr' : '1fr',
                                  gap: 10,
                                }}
                              >
                                <div
                                  style={{
                                    padding: '8px 10px',
                                    borderRadius: 8,
                                    background: 'rgba(255,255,255,0.03)',
                                    border: '1px solid rgba(255,255,255,0.08)',
                                  }}
                                >
                                  <div
                                    style={{
                                      fontSize: '0.66rem',
                                      textTransform: 'uppercase',
                                      letterSpacing: '0.07em',
                                      color: 'var(--gold-primary)',
                                      marginBottom: 6,
                                    }}
                                  >
                                    {isRetreated ? 'Fresh Recruiting Army' : 'Starting Army'}
                                  </div>
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                                    {armySlots.map((slot, idx) => {
                                      const cr = creaturesById[slot.creatureId];
                                      if (!cr) return null;
                                      return (
                                        <RichTooltip
                                          key={`${slot.creatureId}-${idx}`}
                                          content={
                                            <CreatureTooltipBody
                                              creature={cr}
                                              count={slot.count}
                                              assets={assets}
                                            />
                                          }
                                        >
                                          <div
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: 7,
                                              padding: '4px 8px',
                                              borderRadius: 7,
                                              background: 'rgba(255,255,255,0.04)',
                                              border: '1px solid rgba(212, 175, 55, 0.22)',
                                            }}
                                          >
                                            <SafePortraitImg
                                              src={assets?.getCreaturePortraitUrl?.(cr.id)}
                                              fallbackSrc={assets?.getCreatureFallbackUrl?.(cr.id)}
                                              alt={cr.name}
                                              size={32}
                                              accent={accent}
                                              rounded={6}
                                            />
                                            <div>
                                              <div
                                                style={{
                                                  fontSize: '0.72rem',
                                                  fontWeight: 600,
                                                  color: 'var(--text-parchment)',
                                                }}
                                              >
                                                {cr.name}
                                              </div>
                                              <div
                                                style={{
                                                  fontSize: '0.67rem',
                                                  color: 'var(--gold-bright)',
                                                  fontWeight: 700,
                                                }}
                                              >
                                                ×{slot.count}
                                              </div>
                                            </div>
                                          </div>
                                        </RichTooltip>
                                      );
                                    })}
                                  </div>
                                </div>

                                {retainedArtifactIds.length > 0 && (
                                  <div
                                    style={{
                                      padding: '8px 10px',
                                      borderRadius: 8,
                                      background: 'rgba(245, 158, 11, 0.06)',
                                      border: '1px solid rgba(251, 191, 36, 0.28)',
                                    }}
                                  >
                                    <div
                                      style={{
                                        fontSize: '0.66rem',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.07em',
                                        color: '#fde68a',
                                        marginBottom: 6,
                                      }}
                                    >
                                      Retained Artifacts ({retainedArtifactIds.length})
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                      {retainedArtifactIds.map((artId, idx) => {
                                        const art = artifactsById?.[artId];
                                        return (
                                          <RichTooltip
                                            key={`${artId}-${idx}`}
                                            content={
                                              <div style={{ maxWidth: 235 }}>
                                                <strong style={{ color: 'var(--gold-bright)' }}>
                                                  {art?.name ?? humanizeId(artId)}
                                                </strong>
                                                {art && (
                                                  <>
                                                    <div
                                                      style={{
                                                        fontSize: '0.67rem',
                                                        color: '#fde68a',
                                                        textTransform: 'uppercase',
                                                        marginTop: 1,
                                                      }}
                                                    >
                                                      {art.rarity} · {humanizeId(art.slotType)}
                                                    </div>
                                                    <div
                                                      style={{
                                                        fontSize: '0.72rem',
                                                        color: 'var(--text-secondary)',
                                                        marginTop: 3,
                                                      }}
                                                    >
                                                      {art.description}
                                                    </div>
                                                  </>
                                                )}
                                              </div>
                                            }
                                          >
                                            <span
                                              className="pill-badge"
                                              style={{
                                                background: 'rgba(245, 158, 11, 0.16)',
                                                border: '1px solid rgba(251, 191, 36, 0.45)',
                                                color: '#fef3c7',
                                                fontSize: '0.68rem',
                                              }}
                                            >
                                              <IconSparkleStar size={10} color="#fbbf24" />
                                              {art?.name ?? humanizeId(artId)}
                                            </span>
                                          </RichTooltip>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* Hero Biography */}
                              <div
                                className="font-serif"
                                style={{
                                  fontSize: '0.78rem',
                                  lineHeight: 1.45,
                                  color: 'var(--text-secondary)',
                                  padding: '6px 10px',
                                  borderRadius: 7,
                                  background: 'rgba(0,0,0,0.22)',
                                  borderLeft: `2px solid ${accent}`,
                                  fontStyle: 'italic',
                                }}
                              >
                                &ldquo;{tpl.biography}&rdquo;
                              </div>
                            </div>
                          );
                        })()}
                    </div>
                  );
                })()
              )}
            </div>
          )}

          {/* 7. BLACKSMITH */}
          {activeTab === 'blacksmith' && (
            <div>
              {!hasBlacksmith ? (
                <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 24 }}>
                  Construct a Blacksmith to purchase War Machines for visiting heroes.
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: 10,
                  }}
                >
                  {(
                    [
                      {
                        id: 'ballista' as WarMachineType,
                        name: 'Ballista',
                        desc: 'Heavy siege crossbow firing each combat round.',
                        owned: Boolean(visitingHero?.warMachines.ballista),
                      },
                      {
                        id: 'first_aid_tent' as WarMachineType,
                        name: 'First Aid Tent',
                        desc: 'Heals injured allied creatures during combat.',
                        owned: Boolean(visitingHero?.warMachines.firstAidTent),
                      },
                      {
                        id: 'ammo_cart' as WarMachineType,
                        name: 'Ammo Cart',
                        desc: 'Grants unlimited ammunition to all friendly shooters.',
                        owned: Boolean(visitingHero?.warMachines.ammoCart),
                      },
                    ]
                  ).map((wm) => {
                    const cost = WAR_MACHINE_COSTS[wm.id];
                    const canBuy =
                      Boolean(visitingHero) &&
                      !wm.owned &&
                      player.resources.gold >= cost;
                    return (
                      <div
                        key={wm.id}
                        style={{
                          padding: 12,
                          borderRadius: 9,
                          background: 'rgba(255,255,255,0.035)',
                          border: '1px solid rgba(212, 175, 55, 0.22)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <strong style={{ color: 'var(--text-parchment)' }}>{wm.name}</strong>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                          {wm.desc}
                        </div>
                        <button
                          type="button"
                          className="homm-btn homm-btn-primary"
                          style={{ marginTop: 'auto' }}
                          disabled={!canBuy}
                          onClick={() => onBuyWarMachine(wm.id)}
                        >
                          {wm.owned
                            ? 'Owned'
                            : !visitingHero
                              ? 'Needs Visiting Hero'
                              : `Buy (${formatNumber(cost)}g)`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 8. SHIPYARD */}
          {activeTab === 'shipyard' && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 14 }}>
              {!hasShipyard ? (
                <div style={{ color: 'var(--text-muted)' }}>
                  Construct a Shipyard in the Build Tree to launch naval vessels.
                </div>
              ) : (
                <>
                  <div>
                    <h3 style={{ fontSize: '0.96rem' }}>Coastal Shipyard</h3>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                      Constructs a seaworthy boat at this town&apos;s harbor so heroes can sail the inner sea.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="homm-btn homm-btn-primary"
                    disabled={!canAffordCost(player.resources, SHIPYARD_BOAT_COST)}
                    onClick={onBuildBoat}
                  >
                    <IconAnchor size={14} />
                    Build Boat (1,000g + 10 Wood)
                  </button>
                </>
              )}
            </div>
          )}

          {/* 8b. FACTION UNIQUE STRUCTURES & REALM SPECIALS */}
          {activeTab === 'specials' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <span>
                  <strong style={{ color: factionMeta.accentHex }}>
                    {factionMeta.name} ({factionMeta.subtitle})
                  </strong>{' '}
                  — Signature structures, stat shrines, siege wards, &amp; Grail wonder (
                  <strong style={{ color: '#fde68a' }}>{factionMeta.grailBuildingName}</strong>).
                </span>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                  Resource Silo: +{factionMeta.resourceSiloAmount}{' '}
                  {RESOURCE_META[factionMeta.resourceSiloResource].label}/day
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(268px, 1fr))',
                  gap: 9,
                }}
                onMouseLeave={() => onHoverBuilding?.(null)}
              >
                {buildings
                  .filter(
                    (b) =>
                      b.faction === town.faction ||
                      b.category === 'special' ||
                      b.category === 'grail' ||
                      b.id === 'resource_silo',
                  )
                  .filter((b) => !b.dwellingTier)
                  .map((b) => {
                    const isBuilt = builtSet.has(b.id);
                    const missingPrereqs = b.prerequisites.filter((p) => !builtSet.has(p));
                    const prereqsMet = missingPrereqs.length === 0;
                    const isGrail = b.id === 'grail_building';
                    const affordable = canAffordCost(player.resources, b.cost);
                    const canBuild =
                      !isBuilt &&
                      !town.builtToday &&
                      prereqsMet &&
                      affordable &&
                      (!isGrail || canBuildGrail);

                    // Live faction-specific status line
                    let liveStatus: string | null = null;
                    if (isBuilt) {
                      if (b.id === 'wall_of_knowledge' || b.id === 'order_of_fire') {
                        const targetHero = visitingHero ?? garrisonHero;
                        const visitKey = `town_special:${town.id}:${b.id}`;
                        if (targetHero) {
                          const visited = targetHero.visitedTownSpecials?.includes(visitKey);
                          liveStatus = visited
                            ? `${targetHero.name}: Permanent +1 ${
                                b.id === 'wall_of_knowledge' ? 'Knowledge' : 'Power'
                              } claimed`
                            : `${targetHero.name}: Ready to claim`;
                        } else {
                          liveStatus = 'Visit with any hero for permanent +1 bonus';
                        }
                      } else if (b.id === 'castle_gate') {
                        const linked = (ownedTowns ?? []).filter(
                          (t) =>
                            t.id !== town.id &&
                            t.faction === 'inferno' &&
                            t.buildings.includes('castle_gate'),
                        );
                        liveStatus =
                          linked.length > 0
                            ? `Linked gates: ${linked.map((t) => t.name).join(', ')}`
                            : 'Build another Inferno Castle Gate to link teleport network';
                      } else if (b.id === 'library') {
                        liveStatus = 'Expanding all Mage Guild tiers (+1 spell/tier)';
                      } else if (b.id === 'lookout_tower') {
                        liveStatus = 'Vision radius expanded to 20 tiles';
                      } else if (b.id === 'treasury') {
                        liveStatus = '+10% Kingdom Gold weekly on Day 1';
                      } else if (b.id === 'mystic_pond') {
                        liveStatus = 'Generates 1–4 rare resources weekly';
                      } else if (b.id === 'fountain_of_fortune') {
                        liveStatus = 'Defending heroes/garrison gain +2 Luck';
                      } else if (b.id === 'brimstone_stormclouds') {
                        liveStatus = 'Defending heroes gain +2 Spell Power';
                      } else if (b.id === 'birthing_pools') {
                        liveStatus = '+8 weekly Imp / Familiar growth active';
                      } else if (b.id === 'cages') {
                        liveStatus = '+3 weekly Hell Hound / Cerberus growth active';
                      } else if (b.id === 'artifact_merchants') {
                        liveStatus = 'Arcane artifact bourse constructed';
                      }
                    }

                    return (
                      <RichTooltip
                        key={b.id}
                        style={{ width: '100%' }}
                        content={
                          <BuildingTooltipBody
                            building={b}
                            faction={town.faction}
                            builtSet={builtSet}
                            allBuildings={buildings}
                            treasury={player.resources}
                            builtToday={town.builtToday}
                            assets={assets}
                          />
                        }
                      >
                        <div
                          onMouseEnter={() => onHoverBuilding?.(isBuilt ? null : b.id)}
                          onMouseLeave={() => onHoverBuilding?.(null)}
                          style={{
                            width: '100%',
                            padding: '10px 11px',
                            borderRadius: 9,
                            background: isBuilt
                              ? `${factionMeta.accentHex}18`
                              : canBuild
                                ? 'rgba(212, 175, 55, 0.09)'
                                : 'rgba(255, 255, 255, 0.03)',
                            border: `1px solid ${
                              isBuilt
                                ? `${factionMeta.accentHex}70`
                                : canBuild
                                  ? 'rgba(247, 220, 132, 0.5)'
                                  : 'rgba(255, 255, 255, 0.08)'
                            }`,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <SafePortraitImg
                                src={assets?.getBuildingIconUrl?.(b.id, town.faction)}
                                alt={b.name}
                                size={38}
                                accent={isBuilt ? factionMeta.accentHex : '#d4af37'}
                                rounded={7}
                              />
                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    fontSize: '0.82rem',
                                    fontWeight: 700,
                                    color: isBuilt ? factionMeta.accentHex : 'var(--text-parchment)',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {b.name}
                                </div>
                                <div style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>
                                  {humanizeId(b.category)}
                                </div>
                              </div>
                            </div>
                            {isBuilt ? (
                              <span
                                className="pill-badge"
                                style={{
                                  background: 'rgba(34, 197, 94, 0.16)',
                                  color: '#86efac',
                                }}
                              >
                                <IconCheck size={11} /> Active
                              </span>
                            ) : !prereqsMet ? (
                              <IconLock size={13} color="#94a3b8" />
                            ) : null}
                          </div>

                          <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                            {b.description}
                          </div>

                          {liveStatus && (
                            <div
                              style={{
                                fontSize: '0.69rem',
                                padding: '3px 7px',
                                borderRadius: 5,
                                background: 'rgba(255,255,255,0.05)',
                                color: '#fde68a',
                              }}
                            >
                              {liveStatus}
                            </div>
                          )}

                          {!isBuilt && (
                            <>
                              {missingPrereqs.length > 0 && (
                                <div style={{ fontSize: '0.67rem', color: '#f59e0b' }}>
                                  Requires:{' '}
                                  {missingPrereqs
                                    .map(
                                      (id) =>
                                        buildings.find((x) => x.id === id)?.name ??
                                        humanizeId(id),
                                    )
                                    .join(', ')}
                                </div>
                              )}
                              {isGrail && !canBuildGrail && (
                                <div style={{ fontSize: '0.67rem', color: '#f59e0b' }}>
                                  Requires visiting hero carrying the unearthed Grail
                                </div>
                              )}
                              <div
                                style={{
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  gap: 6,
                                  marginTop: 'auto',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                }}
                              >
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                  {getCostEntries(b.cost).map(({ resource, amount }) => {
                                    const enough = (player.resources[resource] ?? 0) >= amount;
                                    return (
                                      <span
                                        key={resource}
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 3,
                                          fontSize: '0.69rem',
                                          color: enough ? 'var(--text-primary)' : '#f87171',
                                        }}
                                      >
                                        <ResourceSvgIcon type={resource} size={12} />
                                        {formatNumber(amount)}
                                      </span>
                                    );
                                  })}
                                </div>
                                <button
                                  type="button"
                                  className={`homm-btn ${canBuild ? 'homm-btn-primary' : ''}`}
                                  style={{ padding: '4px 10px', fontSize: '0.7rem' }}
                                  disabled={!canBuild}
                                  onClick={() => onBuildStructure(b.id)}
                                >
                                  Construct
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </RichTooltip>
                    );
                  })}
              </div>
            </div>
          )}

          {/* 9. SKELETON TRANSFORMER (NECROPOLIS) */}
          {activeTab === 'transformer' && (
            <div>
              {!hasTransformer ? (
                <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 24 }}>
                  Construct the Skeleton Transformer in the Build Tree to raise Skeletons from living or captured troops.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    Click any creature stack below to transform it into Skeletons (Dragons become Bone Dragons!).
                  </div>
                  {(
                    [
                      { loc: 'garrison' as const, label: 'Garrison Stacks', army: town.garrisonArmy },
                      { loc: 'visiting' as const, label: 'Visiting Hero Stacks', army: visitingHero?.army ?? null },
                    ]
                  ).map(({ loc, label, army }) =>
                    army ? (
                      <div key={loc}>
                        <div className="hud-section-header">
                          <span>{label}</span>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                          {army.map((slot, idx) => {
                            if (!slot) return null;
                            const cr = creaturesById[slot.creatureId];
                            const alreadySkeleton =
                              slot.creatureId === 'skeleton' ||
                              slot.creatureId === 'skeleton_warrior' ||
                              slot.creatureId === 'bone_dragon' ||
                              slot.creatureId === 'ghost_dragon';
                            return (
                              <button
                                key={idx}
                                type="button"
                                className="hud-icon-btn"
                                disabled={alreadySkeleton}
                                onClick={() => onTransformSkeletons(loc, idx)}
                              >
                                <IconSkull size={13} color="#4ade80" />
                                <span>
                                  {slot.count} {cr?.name ?? slot.creatureId} →{' '}
                                  {slot.creatureId.includes('dragon')
                                    ? 'Bone Dragons'
                                    : 'Skeletons'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null,
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
