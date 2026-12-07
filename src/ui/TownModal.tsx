import React, { useState } from 'react';
import {
  Anchor,
  ArrowLeftRight,
  ArrowUpCircle,
  BookOpen,
  Building2,
  Check,
  Coins,
  Hammer,
  Lock,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Users,
  X,
} from 'lucide-react';
import {
  FACTION_META,
  MAX_ARMY_SLOTS,
  RESOURCE_META,
  RESOURCE_TYPES,
  SHIPYARD_BOAT_COST,
  SPELLBOOK_COST,
  SPELL_SCHOOL_META,
  TAVERN_HERO_COST,
  WAR_MACHINE_COSTS,
  heroMeetsWisdomForSpell,
  type BuildingDefinition,
  type BuildingId,
  type CreatureDefinition,
  type CreatureId,
  type HeroState,
  type HeroTemplate,
  type PlayerState,
  type ResourceType,
  type SpellDefinition,
  type SpellId,
  type TownState,
  type WarMachineType,
} from '../core';
import {
  FactionCrestSvg,
  ResourceSvgIcon,
  SafePortraitImg,
  canAffordCost,
  formatNumber,
  formatWisdomShortBadge,
  getCostEntries,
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

export type TownTabId =
  | 'build'
  | 'recruit'
  | 'army'
  | 'mage_guild'
  | 'marketplace'
  | 'tavern'
  | 'blacksmith'
  | 'shipyard'
  | 'transformer';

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

  const factionMeta = FACTION_META[town.faction];
  const builtSet = new Set(town.buildings);

  const hasMarketplace = builtSet.has('marketplace');
  const hasTavern = builtSet.has('tavern');
  const hasBlacksmith = builtSet.has('blacksmith');
  const hasShipyard = builtSet.has('shipyard');
  const hasTransformer = builtSet.has('skeleton_transformer');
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
    { id: 'build', label: 'Build Tree', icon: <Building2 size={13} />, show: true },
    {
      id: 'recruit',
      label: `Recruit${totalAvailableUnits > 0 ? ` (${totalAvailableUnits})` : ''}`,
      icon: <Swords size={13} />,
      show: true,
    },
    { id: 'army', label: 'Garrison & Hero', icon: <Shield size={13} />, show: true },
    {
      id: 'mage_guild',
      label: `Mage Guild${mageGuildLevel ? ` L${mageGuildLevel}` : ''}`,
      icon: <BookOpen size={13} />,
      show: true,
    },
    { id: 'marketplace', label: 'Market', icon: <Coins size={13} />, show: true },
    { id: 'tavern', label: 'Tavern', icon: <Users size={13} />, show: true },
    { id: 'blacksmith', label: 'Blacksmith', icon: <Hammer size={13} />, show: true },
    { id: 'shipyard', label: 'Shipyard', icon: <Anchor size={13} />, show: town.hasWaterAccess },
    {
      id: 'transformer',
      label: 'Skeleton Transformer',
      icon: <Skull size={13} />,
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
    <div className="town-fullscreen" data-faction={town.faction}>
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
                <span
                  className="pill-badge"
                  style={{
                    background: `${factionMeta.accentHex}22`,
                    color: factionMeta.accentHex,
                    flexShrink: 0,
                  }}
                >
                  {factionMeta.name}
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
                · Hover structures below to preview blueprints
              </div>
            </div>
          </div>

          {/* Single-Row Resource Strip + Leave Town */}
          <div className="town-header-right">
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
              className="homm-btn"
              style={{
                padding: '5px 11px',
                fontSize: '0.74rem',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
              onClick={onClose}
            >
              <X size={13} />
              Leave Town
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
            <Sparkles size={13} />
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
                            <Check size={14} color="#4ade80" />
                          ) : !prereqsMet ? (
                            <Lock size={13} color="#94a3b8" />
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
                    <Swords size={13} />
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
                    <ArrowLeftRight size={13} />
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
                                  <ArrowUpCircle size={11} color="#4ade80" />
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
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {mageGuildLevel > 0
                    ? `Mage Guild Level ${mageGuildLevel} — Visiting heroes with a Spellbook copy eligible spells (Level 3+ requires Wisdom) and restore full mana.`
                    : 'Construct Mage Guild Level 1 in the Build Tree to unlock spells.'}
                </div>
                {activeSpellHero && !activeSpellHero.hasSpellbook && mageGuildLevel > 0 && (
                  <button
                    type="button"
                    className="homm-btn homm-btn-primary"
                    disabled={player.resources.gold < SPELLBOOK_COST}
                    onClick={onBuySpellbook}
                  >
                    <BookOpen size={14} />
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
                                        <Check size={12} color="#4ade80" />
                                      ) : status === 'needs_wisdom' ||
                                        status === 'needs_spellbook' ? (
                                        <Lock size={11} color="#f59e0b" />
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

          {/* 6. TAVERN */}
          {activeTab === 'tavern' && (
            <div>
              {!hasTavern ? (
                <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 24 }}>
                  Construct a Tavern in the Build Tree to recruit Heroes.
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 12,
                  }}
                >
                  {town.tavernHeroTemplateIds.length === 0 ? (
                    <div style={{ color: 'var(--text-muted)' }}>
                      No heroes available in the Tavern this week.
                    </div>
                  ) : (
                    town.tavernHeroTemplateIds.map((tplId) => {
                      const tpl = heroTemplatesById[tplId];
                      if (!tpl) return null;
                      const blocked = Boolean(visitingHero && garrisonHero);
                      const affordable = player.resources.gold >= TAVERN_HERO_COST;
                      return (
                        <div
                          key={tplId}
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            background: 'rgba(255,255,255,0.035)',
                            border: '1px solid rgba(212, 175, 55, 0.24)',
                            display: 'flex',
                            gap: 12,
                            alignItems: 'center',
                          }}
                        >
                          <SafePortraitImg
                            src={assets?.getHeroPortraitUrl?.(tpl.id, tpl.faction)}
                            fallbackSrc={assets?.getHeroFallbackUrl?.(tpl.id, tpl.faction)}
                            alt={tpl.name}
                            size={54}
                            accent={FACTION_META[tpl.faction].accentHex}
                            rounded={8}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <strong style={{ color: 'var(--text-parchment)' }}>
                              {tpl.name}
                            </strong>
                            <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                              {humanizeId(tpl.heroClass)} · {tpl.specialty.label}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 2 }}>
                              A:{tpl.startingStats.attack} D:{tpl.startingStats.defense} P:
                              {tpl.startingStats.power} K:{tpl.startingStats.knowledge}
                            </div>
                          </div>
                          <RichTooltip
                            content={
                              blocked
                                ? 'Both town gate and garrison are occupied by heroes'
                                : `Recruit ${tpl.name} for ${formatNumber(TAVERN_HERO_COST)} Gold`
                            }
                          >
                            <button
                              type="button"
                              className="homm-btn homm-btn-primary"
                              disabled={blocked || !affordable}
                              onClick={() => onHireHero(tpl.id)}
                            >
                              Hire ({formatNumber(TAVERN_HERO_COST)}g)
                            </button>
                          </RichTooltip>
                        </div>
                      );
                    })
                  )}
                </div>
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
                    <Anchor size={14} />
                    Build Boat (1,000g + 10 Wood)
                  </button>
                </>
              )}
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
                                <Skull size={13} color="#4ade80" />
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
