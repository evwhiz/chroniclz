// =============================================================================
// Town Management Engine (Building, Recruiting, Upgrading, Market, Tavern, etc.)
// =============================================================================

import {
  CASTLE_CREATURE_IDS,
  FORTIFICATION_GROWTH_MULTIPLIER,
  INFERNO_CREATURE_IDS,
  MAX_ARMY_SLOTS,
  MAX_HEROES_PER_PLAYER,
  NECROPOLIS_CREATURE_IDS,
  RAMPART_CREATURE_IDS,
  SHIPYARD_BOAT_COST,
  SPELLBOOK_COST,
  TAVERN_HERO_COST,
  TOWER_CREATURE_IDS,
  WAR_MACHINE_COSTS,
  createDefaultTemporaryBonuses,
  createDefaultWarMachines,
  createEmptyEquipment,
  getFactionMeta,
  getRequiredWisdomForSpell,
  heroMeetsWisdomForSpell,
} from '../core';
import type {
  Army,
  BuildingDefinition,
  BuildingId,
  CoreFactionId,
  CreatureId,
  FactionId,
  GameState,
  HeroState,
  HeroTemplate,
  MapCoord,
  PartialResourceBundle,
  ResourceType,
  SecondarySkillLevel,
  SpellDefinition,
  SpellId,
  TownState,
  WarMachineType,
  WeekEvent,
} from '../core';
import {
  CREATURES,
  HEROES,
  SPELLS,
  getBuildingDef,
  getFactionBuildings,
  getFactionCreatures,
} from '../data';
import { applyCoverOfDarkness, updateFogOfWar } from '../map';
import {
  addArmyToSlots,
  addLogEntry,
  countOccupiedSlots,
  countTotalUnits,
  createEmptyArmy,
  findAdjacentWaterCoord,
  getHeroMaxMana,
  getHeroMaxMovement,
  getPlayerById,
  hasResources,
  makeArmyFromSlots,
  normalizeArmy,
  pickRandom,
  scaleResourceCost,
  shuffleDeterministic,
  spendResources,
} from './utils';

export interface EngineActionResult {
  ok: boolean;
  message: string;
  sfx?: string;
  learnedSpells?: SpellId[];
}

export interface HeroLearnSpellCheck {
  canLearn: boolean;
  reason?: 'no_spellbook' | 'needs_wisdom' | 'already_known';
  requiredWisdom?: SecondarySkillLevel | null;
}

export interface RecruitAllResult {
  ok: boolean;
  totalRecruited: number;
  goldSpent: number;
  summary: string;
  sfx?: string;
}

// -----------------------------------------------------------------------------
// Lookup Helpers (works seamlessly with data tables)
// -----------------------------------------------------------------------------

export function getAllHeroTemplates(): HeroTemplate[] {
  if (Array.isArray(HEROES)) {
    return HEROES as HeroTemplate[];
  }
  return Object.values(HEROES as Record<string, HeroTemplate>);
}

export function findHeroTemplate(templateId: string): HeroTemplate | undefined {
  if (Array.isArray(HEROES)) {
    return (HEROES as HeroTemplate[]).find((h) => h.id === templateId);
  }
  return (HEROES as Record<string, HeroTemplate>)[templateId];
}

export function getTownBuildingsForFaction(faction: FactionId): BuildingDefinition[] {
  return getFactionBuildings(faction);
}

const FACTION_CREATURE_LISTS: Record<CoreFactionId, readonly CreatureId[]> = {
  castle: CASTLE_CREATURE_IDS,
  necropolis: NECROPOLIS_CREATURE_IDS,
  rampart: RAMPART_CREATURE_IDS,
  tower: TOWER_CREATURE_IDS,
  inferno: INFERNO_CREATURE_IDS,
};

export function getDwellingCreatureForTown(
  faction: FactionId,
  tier: number,
  upgraded: boolean,
): CreatureId {
  const customMatch = getFactionCreatures(faction).find(
    (c) => c.tier === tier && c.upgraded === upgraded,
  );
  if (customMatch) return customMatch.id;
  const list = FACTION_CREATURE_LISTS[faction as CoreFactionId] ?? CASTLE_CREATURE_IDS;
  const idx = (tier - 1) * 2 + (upgraded ? 1 : 0);
  return list[idx] ?? CASTLE_CREATURE_IDS[idx];
}

export function getActiveDwellingCreature(
  town: TownState,
  tier: number,
): CreatureId | null {
  const upgId = `dwelling_${tier}_upg` as BuildingId;
  const baseId = `dwelling_${tier}` as BuildingId;
  if (town.buildings.includes(upgId)) {
    return getDwellingCreatureForTown(town.faction, tier, true);
  }
  if (town.buildings.includes(baseId)) {
    return getDwellingCreatureForTown(town.faction, tier, false);
  }
  return null;
}

export function getTownFortificationLevel(
  town: TownState,
): 'none' | 'fort' | 'citadel' | 'castle' {
  if (town.buildings.includes('castle')) return 'castle';
  if (town.buildings.includes('citadel')) return 'citadel';
  if (town.buildings.includes('fort')) return 'fort';
  return 'none';
}

export function getTownMageGuildLevel(town: TownState): number {
  for (let lvl = 5; lvl >= 1; lvl--) {
    if (town.buildings.includes(`mage_guild_${lvl}` as BuildingId)) return lvl;
  }
  return 0;
}

// -----------------------------------------------------------------------------
// Weekly Creature Growth Calculation
// -----------------------------------------------------------------------------

export function getCreatureWeeklyGrowth(
  state: GameState,
  town: TownState,
  creatureId: CreatureId,
  weekEvent?: WeekEvent,
): number {
  const def = CREATURES[creatureId];
  if (!def) return 0;

  const base = def.weeklyGrowth;
  const fort = getTownFortificationLevel(town);
  const fortMult = FORTIFICATION_GROWTH_MULTIPLIER[fort];
  const grailBonus = town.hasGrail ? FORTIFICATION_GROWTH_MULTIPLIER.grailBonus : 0;

  let total = Math.floor(base * (fortMult + grailBonus));

  // Faction growth buildings (Griffin Bastion +3 Griffins, Unearthed Graves +6 Skeletons)
  for (const bId of town.buildings) {
    const bDef = getBuildingDef(bId, town.faction);
    if (
      bDef?.weeklyGrowthBonus &&
      (bDef.weeklyGrowthBonus.creatureId === creatureId ||
        bDef.weeklyGrowthBonus.creatureId === def.baseCreatureId)
    ) {
      total += bDef.weeklyGrowthBonus.amount;
    }
  }

  // External flagged adventure-map dwellings of matching base creature grant +1/week
  if (town.ownerId) {
    for (const obj of Object.values(state.map.objects)) {
      if (
        obj.type === 'dwelling' &&
        obj.ownerId === town.ownerId &&
        obj.data.creatureId
      ) {
        const extDef = CREATURES[obj.data.creatureId];
        if (extDef && extDef.baseCreatureId === def.baseCreatureId) {
          total += 1;
        }
      }
    }
  }

  // Weekly event bonus
  const ev = weekEvent ?? state.currentWeekEvent;
  if (
    ev?.bonusCreatureId &&
    ev.bonusGrowth &&
    (ev.bonusCreatureId === creatureId || ev.bonusCreatureId === def.baseCreatureId)
  ) {
    total += ev.bonusGrowth;
  }

  return Math.max(1, total);
}

// -----------------------------------------------------------------------------
// Mage Guild Spell Generation & Teaching
// -----------------------------------------------------------------------------

const MAGE_GUILD_SPELLS_PER_TIER: Record<number, number> = {
  1: 5,
  2: 4,
  3: 3,
  4: 2,
  5: 1,
};

const ICONIC_L1_COMBAT_SPELLS: readonly SpellId[] = [
  'magic_arrow',
  'bless',
  'haste',
  'shield',
  'slow',
  'curse',
  'bloodlust',
  'stone_skin',
];

const ICONIC_L1_ADVENTURE_SPELLS: readonly SpellId[] = [
  'view_earth',
  'view_air',
  'summon_boat',
];

export function canHeroLearnSpell(
  hero: HeroState,
  spell: SpellDefinition,
): HeroLearnSpellCheck {
  const requiredWisdom = getRequiredWisdomForSpell(spell.tier);
  if (!hero.hasSpellbook) {
    return { canLearn: false, reason: 'no_spellbook', requiredWisdom };
  }
  if (hero.spellbook.includes(spell.id)) {
    return { canLearn: false, reason: 'already_known', requiredWisdom };
  }
  if (!heroMeetsWisdomForSpell(hero, spell.tier)) {
    return { canLearn: false, reason: 'needs_wisdom', requiredWisdom };
  }
  return { canLearn: true, requiredWisdom };
}

export function generateMageGuildLevelSpells(
  state: GameState,
  town: TownState,
  level: number,
): SpellId[] {
  const baseCount = MAGE_GUILD_SPELLS_PER_TIER[level] ?? 1;
  const hasLibrary = town.buildings.some(
    (bId) =>
      (town.faction === 'tower' && bId === 'library') ||
      getBuildingDef(bId, town.faction)?.specialEffect?.kind === 'mage_guild_extra_spell',
  );
  const count = baseCount + (hasLibrary ? 1 : 0);
  const activeCustomIds = new Set<string>((state.customFactions ?? []).map((b) => b.id));
  const allSpells = Object.values(SPELLS).filter((s) => {
    if (s.tier !== level) return false;
    if (!s.id.startsWith('custom_spell_')) return true;
    return s.factionAffinity === town.faction || (s.factionAffinity ? activeCustomIds.has(s.factionAffinity) : false);
  });

  // Authentic HoMM III guild affinity across the 5 factions
  const filtered = allSpells.filter((s) => {
    if (
      (town.faction === 'castle' || town.faction === 'rampart') &&
      (s.id === 'animate_dead' || s.id === 'death_ripple')
    ) {
      return false;
    }
    if (town.faction === 'necropolis' && (s.id === 'bless' || s.id === 'destroy_undead')) {
      return false;
    }
    return true;
  });

  const pool = filtered.length >= count ? filtered : allSpells;
  const shuffled = shuffleDeterministic(state, pool);
  const chosen: SpellId[] = [];

  // Prioritize custom faction's own signature spells for this tier
  for (const s of shuffled) {
    if (chosen.length >= count) break;
    if (s.factionAffinity === town.faction) chosen.push(s.id);
  }

  // Level 1 Mage Guild guarantees at least 1 iconic Combat spell AND 1 Adventure utility spell
  if (level === 1 && count >= 2) {
    const combatCandidates = shuffled.filter(
      (s) => s.context === 'combat' && ICONIC_L1_COMBAT_SPELLS.includes(s.id),
    );
    const advCandidates = shuffled.filter(
      (s) => s.context === 'adventure' && ICONIC_L1_ADVENTURE_SPELLS.includes(s.id),
    );
    if (chosen.length < count && combatCandidates.length > 0 && !chosen.includes(combatCandidates[0].id)) {
      chosen.push(combatCandidates[0].id);
    }
    if (chosen.length < count && advCandidates.length > 0 && !chosen.includes(advCandidates[0].id)) {
      chosen.push(advCandidates[0].id);
    }
  }
  for (const s of shuffled) {
    if (chosen.length >= count) break;
    if (!chosen.includes(s.id)) chosen.push(s.id);
  }

  return chosen;
}

export function applyTownSpecialVisitBonuses(
  state: GameState,
  town: TownState,
  hero: HeroState,
): void {
  const specials: Array<{
    building: BuildingId;
    stat: 'knowledge' | 'power';
    label: string;
  }> = [
    { building: 'wall_of_knowledge', stat: 'knowledge', label: 'Wall of Knowledge (+1 Knowledge)' },
    { building: 'order_of_fire', stat: 'power', label: 'Order of Fire (+1 Spell Power)' },
  ];
  for (const sp of specials) {
    if (!town.buildings.includes(sp.building)) continue;
    const visitKey = `town_special:${town.id}:${sp.building}`;
    hero.visitedTownSpecials = hero.visitedTownSpecials ?? [];
    if (hero.visitedTownSpecials.includes(visitKey)) continue;
    hero.visitedTownSpecials.push(visitKey);
    hero.stats[sp.stat] += 1;
    if (sp.stat === 'knowledge') {
      hero.maxMana = getHeroMaxMana(hero);
    }
    addLogEntry(
      state,
      `${hero.name} visited ${town.name}'s ${sp.label}.`,
      'hero',
      hero.ownerId,
    );
  }

  // Custom faction special buildings with visit effects
  for (const bId of town.buildings) {
    if (!bId.startsWith('custom_bldg_')) continue;
    const bDef = getBuildingDef(bId, town.faction);
    const fx = bDef?.specialEffect;
    if (!fx) continue;

    if (fx.kind === 'visit_stat_bonus') {
      const visitKey = `town_special:${town.id}:${bId}`;
      hero.visitedTownSpecials = hero.visitedTownSpecials ?? [];
      if (hero.visitedTownSpecials.includes(visitKey)) continue;
      hero.visitedTownSpecials.push(visitKey);
      hero.stats[fx.stat] += fx.amount;
      if (fx.stat === 'knowledge') hero.maxMana = getHeroMaxMana(hero);
      addLogEntry(
        state,
        `${hero.name} visited ${town.name}'s ${bDef.name} (+${fx.amount} ${fx.stat}).`,
        'hero',
        hero.ownerId,
      );
    } else if (fx.kind === 'visit_movement_bonus') {
      const weekKey = `town_week:${state.date.month}:${state.date.week}:${town.id}:${bId}`;
      hero.visitedTownSpecials = hero.visitedTownSpecials ?? [];
      if (hero.visitedTownSpecials.includes(weekKey)) continue;
      hero.visitedTownSpecials.push(weekKey);
      hero.temporaryBonuses.movementBonusThisWeek += fx.amount;
      hero.movement += fx.amount;
      addLogEntry(state, `${hero.name} gained +${fx.amount} movement from ${bDef.name}.`, 'hero', hero.ownerId);
    } else if (fx.kind === 'visit_morale_bonus') {
      hero.temporaryBonuses.moraleUntilNextBattle = Math.max(
        hero.temporaryBonuses.moraleUntilNextBattle,
        fx.amount,
      );
    } else if (fx.kind === 'visit_luck_bonus') {
      hero.temporaryBonuses.luckUntilNextBattle = Math.max(
        hero.temporaryBonuses.luckUntilNextBattle,
        fx.amount,
      );
    }
  }
}

export function teachTownSpellsToHero(
  state: GameState,
  town: TownState,
  hero: HeroState,
): SpellId[] {
  // Visiting a town with a Mage Guild always restores full mana
  if (getTownMageGuildLevel(town) > 0) {
    hero.maxMana = getHeroMaxMana(hero);
    if (hero.mana < hero.maxMana) {
      hero.mana = hero.maxMana;
    }
  }

  if (!hero.hasSpellbook) return [];

  const learned: SpellId[] = [];
  for (let tierIdx = 0; tierIdx < town.mageGuildSpells.length; tierIdx++) {
    const spells = town.mageGuildSpells[tierIdx] ?? [];
    for (const spellId of spells) {
      const def = SPELLS[spellId];
      if (!def) continue;
      if (canHeroLearnSpell(hero, def).canLearn) {
        hero.spellbook.push(spellId);
        learned.push(spellId);
      }
    }
  }

  if (learned.length > 0) {
    addLogEntry(
      state,
      `${hero.name} learned ${learned.length} new spell(s) at ${town.name}'s Mage Guild.`,
      'hero',
      hero.ownerId,
    );
  }
  return learned;
}

// -----------------------------------------------------------------------------
// Building Structures
// -----------------------------------------------------------------------------

export function canBuildStructure(
  state: GameState,
  townId: string,
  buildingId: BuildingId,
): { ok: boolean; reason?: string } {
  const town = state.towns[townId];
  if (!town) return { ok: false, reason: 'Town not found.' };
  if (!town.ownerId) return { ok: false, reason: 'Town has no owner.' };

  const player = getPlayerById(state, town.ownerId);
  if (!player) return { ok: false, reason: 'Owner not found.' };

  const def = getBuildingDef(buildingId, town.faction);
  if (!def) return { ok: false, reason: 'Unknown building.' };

  if (def.faction !== 'common' && def.faction !== town.faction) {
    return { ok: false, reason: `Not available for ${getFactionMeta(town.faction).name}.` };
  }

  if (town.buildings.includes(buildingId)) {
    return { ok: false, reason: 'Already constructed.' };
  }

  if (town.builtToday) {
    return { ok: false, reason: 'Already built a structure in this town today.' };
  }

  // Capitol limit: at most 1 Capitol per player
  if (buildingId === 'capitol') {
    const hasCapitol = Object.values(state.towns).some(
      (t) => t.ownerId === town.ownerId && t.buildings.includes('capitol'),
    );
    if (hasCapitol) {
      return { ok: false, reason: 'Only one Capitol may be built per kingdom.' };
    }
  }

  // Shipyard requires coastal access
  if (buildingId === 'shipyard' && !town.hasWaterAccess) {
    return { ok: false, reason: 'Town has no adjacent coastal water for a Shipyard.' };
  }

  // Grail monument requires the Grail to be found by this player and not yet built
  if (buildingId === 'grail_building') {
    if (!state.map.grail.found || state.map.grail.foundByPlayerId !== town.ownerId) {
      return { ok: false, reason: 'You must first dig up the Grail to build this monument.' };
    }
    if (state.map.grail.builtInTownId) {
      return { ok: false, reason: 'The Grail monument has already been constructed.' };
    }
  }

  // Prerequisites
  for (const prereq of def.prerequisites) {
    if (!town.buildings.includes(prereq)) {
      const pName = getBuildingDef(prereq, town.faction)?.name ?? prereq;
      return { ok: false, reason: `Requires ${pName}.` };
    }
  }

  // Resource check
  if (!hasResources(player.resources, def.cost)) {
    return { ok: false, reason: 'Insufficient resources.' };
  }

  return { ok: true };
}

export function buildStructure(
  state: GameState,
  townId: string,
  buildingId: BuildingId,
): EngineActionResult {
  const check = canBuildStructure(state, townId, buildingId);
  if (!check.ok) {
    return { ok: false, message: check.reason ?? 'Cannot construct building.', sfx: 'error' };
  }

  const town = state.towns[townId];
  const player = getPlayerById(state, town.ownerId!)!;
  const def = getBuildingDef(buildingId, town.faction)!;

  spendResources(player.resources, def.cost);
  town.buildings.push(buildingId);
  town.builtToday = true;

  // Handle Mage Guild levels 1..5
  const mgMatch = /^mage_guild_(\d)$/.exec(buildingId);
  if (mgMatch) {
    const level = Number(mgMatch[1]);
    while (town.mageGuildSpells.length < level) {
      town.mageGuildSpells.push([]);
    }
    if (town.mageGuildSpells[level - 1].length === 0) {
      town.mageGuildSpells[level - 1] = generateMageGuildLevelSpells(state, town, level);
    }
    if (town.visitingHeroId && state.heroes[town.visitingHeroId]) {
      teachTownSpellsToHero(state, town, state.heroes[town.visitingHeroId]);
    }
    if (town.garrisonHeroId && state.heroes[town.garrisonHeroId]) {
      teachTownSpellsToHero(state, town, state.heroes[town.garrisonHeroId]);
    }
  }

  // Handle Dwelling unlocks: immediately add 1 week of growth on initial construction,
  // or upgrade existing available count when building upgraded dwelling
  if (def.dwellingTier) {
    const tier = def.dwellingTier;
    const baseCreature = getDwellingCreatureForTown(town.faction, tier, false);
    const upgCreature = getDwellingCreatureForTown(town.faction, tier, true);
    if (def.upgradedDwelling) {
      const existing = town.availableCreatures[baseCreature] ?? 0;
      town.availableCreatures[baseCreature] = 0;
      town.availableCreatures[upgCreature] =
        (town.availableCreatures[upgCreature] ?? 0) + existing;
    } else {
      const growth = getCreatureWeeklyGrowth(state, town, baseCreature);
      town.availableCreatures[baseCreature] =
        (town.availableCreatures[baseCreature] ?? 0) + growth;
    }
  }

  // Handle Tavern built if not yet populated
  if (buildingId === 'tavern' && town.tavernHeroTemplateIds.length === 0) {
    refreshTavernForTown(state, town);
  }

  // Handle Tower Library & custom mage_guild_extra_spell (+1 bonus spell per built Mage Guild tier)
  if (
    buildingId === 'library' ||
    def.specialEffect?.kind === 'mage_guild_extra_spell'
  ) {
    const activeCustomIds = new Set<string>((state.customFactions ?? []).map((b) => b.id));
    for (let idx = 0; idx < town.mageGuildSpells.length; idx++) {
      const level = idx + 1;
      const maxForLevel = (MAGE_GUILD_SPELLS_PER_TIER[level] ?? 1) + 1;
      if (town.mageGuildSpells[idx].length < maxForLevel) {
        const candidates = shuffleDeterministic(
          state,
          Object.values(SPELLS).filter(
            (s) =>
              s.tier === level &&
              !town.mageGuildSpells[idx].includes(s.id) &&
              (!s.id.startsWith('custom_spell_') ||
                s.factionAffinity === town.faction ||
                (s.factionAffinity ? activeCustomIds.has(s.factionAffinity) : false)),
          ),
        );
        if (candidates.length > 0) {
          town.mageGuildSpells[idx].push(candidates[0].id);
        }
      }
    }
    if (town.visitingHeroId && state.heroes[town.visitingHeroId]) {
      teachTownSpellsToHero(state, town, state.heroes[town.visitingHeroId]);
    }
    if (town.garrisonHeroId && state.heroes[town.garrisonHeroId]) {
      teachTownSpellsToHero(state, town, state.heroes[town.garrisonHeroId]);
    }
  }

  // Handle once-per-hero / weekly visiting stat buildings
  const isVisitSpecial =
    buildingId === 'wall_of_knowledge' ||
    buildingId === 'order_of_fire' ||
    def.specialEffect?.kind === 'visit_stat_bonus' ||
    def.specialEffect?.kind === 'visit_movement_bonus' ||
    def.specialEffect?.kind === 'visit_morale_bonus' ||
    def.specialEffect?.kind === 'visit_luck_bonus';
  if (isVisitSpecial) {
    if (town.visitingHeroId && state.heroes[town.visitingHeroId]) {
      applyTownSpecialVisitBonuses(state, town, state.heroes[town.visitingHeroId]);
    }
    if (town.garrisonHeroId && state.heroes[town.garrisonHeroId]) {
      applyTownSpecialVisitBonuses(state, town, state.heroes[town.garrisonHeroId]);
    }
  }

  // Handle Necropolis Cover of Darkness (shrouds enemy players within radius)
  if (buildingId === 'cover_of_darkness') {
    applyCoverOfDarkness(state, town);
  }

  // Handle Lookout Tower / custom scouting_radius_bonus fog reveal
  if (
    buildingId === 'lookout_tower' ||
    def.specialEffect?.kind === 'scouting_radius_bonus'
  ) {
    updateFogOfWar(state, player.id);
  }

  // Handle Grail Monument
  if (buildingId === 'grail_building') {
    town.hasGrail = true;
    state.map.grail.builtInTownId = town.id;
    // Remove Grail token from hero backpack if stored
    for (const h of Object.values(state.heroes)) {
      const idx = h.backpack.indexOf('grail');
      if (idx >= 0) h.backpack.splice(idx, 1);
    }
    // Tower Skyship or custom spell_power Grail reveals the entire adventure map
    if (
      town.faction === 'tower' ||
      getFactionMeta(town.faction).grailBonusKind === 'spell_power'
    ) {
      updateFogOfWar(state, player.id);
    }
    addLogEntry(
      state,
      `${player.name} constructed the ${getFactionMeta(town.faction).grailBuildingName} (Grail) in ${town.name}!`,
      'quest',
      player.id,
    );
  } else {
    addLogEntry(
      state,
      `${town.name} constructed ${def.name}.`,
      'town',
      player.id,
    );
  }

  return {
    ok: true,
    message: `Constructed ${def.name} in ${town.name}.`,
    sfx: 'build_structure',
  };
}

// -----------------------------------------------------------------------------
// Creature Recruitment & Upgrading
// -----------------------------------------------------------------------------

export function recruitCreature(
  state: GameState,
  townId: string,
  creatureId: CreatureId,
  count: number,
  target: 'visiting' | 'garrison' = 'visiting',
): EngineActionResult {
  const town = state.towns[townId];
  if (!town || !town.ownerId) {
    return { ok: false, message: 'Town not found.', sfx: 'error' };
  }
  const player = getPlayerById(state, town.ownerId);
  if (!player) {
    return { ok: false, message: 'Owner not found.', sfx: 'error' };
  }
  const def = CREATURES[creatureId];
  if (!def) {
    return { ok: false, message: 'Unknown creature.', sfx: 'error' };
  }
  const available = town.availableCreatures[creatureId] ?? 0;
  const qty = Math.floor(count);
  if (qty <= 0 || qty > available) {
    return { ok: false, message: `Only ${available} ${def.pluralName} available.`, sfx: 'error' };
  }

  const totalCost = scaleResourceCost(def.cost, qty);
  if (!hasResources(player.resources, totalCost)) {
    return { ok: false, message: 'Insufficient resources to recruit.', sfx: 'error' };
  }

  // Choose destination army (visiting hero -> garrison hero -> town garrison)
  let destArmy: Army = town.garrisonArmy;
  let destHero: HeroState | null = null;
  if (target === 'visiting' && town.visitingHeroId && state.heroes[town.visitingHeroId]) {
    destHero = state.heroes[town.visitingHeroId];
    destArmy = destHero.army;
  } else if (town.garrisonHeroId && state.heroes[town.garrisonHeroId]) {
    destHero = state.heroes[town.garrisonHeroId];
    destArmy = destHero.army;
  }

  // Check if destination has space; if visiting is full, fall back to town garrison
  const hasSlotInDest =
    destArmy.some((s) => s !== null && s.creatureId === creatureId) ||
    countOccupiedSlots(destArmy) < MAX_ARMY_SLOTS;

  if (!hasSlotInDest) {
    const canPutInGarrison =
      destArmy !== town.garrisonArmy &&
      (town.garrisonArmy.some((s) => s !== null && s.creatureId === creatureId) ||
        countOccupiedSlots(town.garrisonArmy) < MAX_ARMY_SLOTS);
    if (canPutInGarrison) {
      destArmy = town.garrisonArmy;
      destHero = null;
    } else {
      return { ok: false, message: 'No empty army slots available.', sfx: 'error' };
    }
  }

  spendResources(player.resources, totalCost);
  town.availableCreatures[creatureId] = available - qty;
  addArmyToSlots(destArmy, creatureId, qty);

  if (destHero) {
    destHero.maxMovement = getHeroMaxMovement(state, destHero);
  }

  addLogEntry(
    state,
    `Recruited ${qty} ${qty === 1 ? def.name : def.pluralName} in ${town.name}.`,
    'town',
    player.id,
  );

  return {
    ok: true,
    message: `Recruited ${qty} ${qty === 1 ? def.name : def.pluralName}.`,
    sfx: 'recruit_unit',
  };
}

export function getUpgradeCost(
  baseId: CreatureId,
  upgradedId: CreatureId,
  count: number,
): PartialResourceBundle {
  const base = CREATURES[baseId];
  const upg = CREATURES[upgradedId];
  if (!base || !upg) return {};
  const diff: PartialResourceBundle = {};
  const keys = ['gold', 'wood', 'ore', 'mercury', 'sulfur', 'crystal', 'gems'] as const;
  for (const k of keys) {
    const delta = Math.max(0, (upg.cost[k] ?? 0) - (base.cost[k] ?? 0));
    if (delta > 0) diff[k] = delta * count;
  }
  return diff;
}

export function upgradeCreatureInTown(
  state: GameState,
  townId: string,
  source: 'garrison' | 'visiting',
  slotIndex: number,
): EngineActionResult {
  const town = state.towns[townId];
  if (!town || !town.ownerId) {
    return { ok: false, message: 'Town not found.', sfx: 'error' };
  }
  const player = getPlayerById(state, town.ownerId);
  if (!player) {
    return { ok: false, message: 'Owner not found.', sfx: 'error' };
  }

  const army = getTownSlotArmy(state, town, source);
  if (!army) {
    return { ok: false, message: 'No hero or garrison army present.', sfx: 'error' };
  }
  const slot = army[slotIndex];
  if (!slot || slot.count <= 0) {
    return { ok: false, message: 'Selected slot is empty.', sfx: 'error' };
  }

  const def = CREATURES[slot.creatureId];
  if (!def || !def.upgradesTo) {
    return { ok: false, message: 'This unit cannot be upgraded.', sfx: 'error' };
  }
  if (def.faction !== town.faction) {
    return { ok: false, message: 'Unit does not belong to this town faction.', sfx: 'error' };
  }

  const upgBuilding = `dwelling_${def.tier}_upg` as BuildingId;
  if (!town.buildings.includes(upgBuilding)) {
    return { ok: false, message: 'Upgraded dwelling has not been built yet.', sfx: 'error' };
  }

  const cost = getUpgradeCost(slot.creatureId, def.upgradesTo, slot.count);
  if (!hasResources(player.resources, cost)) {
    return { ok: false, message: 'Insufficient resources to upgrade stack.', sfx: 'error' };
  }

  spendResources(player.resources, cost);
  const upgDef = CREATURES[def.upgradesTo];
  slot.creatureId = def.upgradesTo;

  if (source === 'visiting' && town.visitingHeroId && state.heroes[town.visitingHeroId]) {
    const h = state.heroes[town.visitingHeroId];
    h.maxMovement = getHeroMaxMovement(state, h);
  }

  return {
    ok: true,
    message: `Upgraded ${slot.count} ${def.pluralName} to ${upgDef.pluralName}.`,
    sfx: 'recruit_unit',
  };
}

// -----------------------------------------------------------------------------
// Army Slot Swap, Merge & Split
// -----------------------------------------------------------------------------

function getTownSlotArmy(
  state: GameState,
  town: TownState,
  which: 'garrison' | 'visiting',
): Army | null {
  if (which === 'visiting') {
    return town.visitingHeroId ? state.heroes[town.visitingHeroId]?.army ?? null : null;
  }
  if (town.garrisonHeroId && state.heroes[town.garrisonHeroId]) {
    return state.heroes[town.garrisonHeroId].army;
  }
  return town.garrisonArmy;
}

export function swapArmySlots(
  armyA: Army,
  slotA: number,
  armyB: Army,
  slotB: number,
  requireNonEmptyA = false,
  requireNonEmptyB = false,
): EngineActionResult {
  if (
    slotA < 0 ||
    slotA >= MAX_ARMY_SLOTS ||
    slotB < 0 ||
    slotB >= MAX_ARMY_SLOTS
  ) {
    return { ok: false, message: 'Invalid army slot index.', sfx: 'error' };
  }
  if (armyA === armyB && slotA === slotB) {
    return { ok: true, message: 'No change.' };
  }

  const a = armyA[slotA];
  const b = armyB[slotB];

  // Prevent emptying a hero's last unit
  if (armyA !== armyB) {
    if (requireNonEmptyA && a && !b && countOccupiedSlots(armyA) <= 1) {
      return { ok: false, message: 'A hero must keep at least one creature.', sfx: 'error' };
    }
    if (requireNonEmptyB && b && !a && countOccupiedSlots(armyB) <= 1) {
      return { ok: false, message: 'A hero must keep at least one creature.', sfx: 'error' };
    }
  }

  // Merge if same creature type
  if (a && b && a.creatureId === b.creatureId) {
    if (requireNonEmptyA && armyA !== armyB && countOccupiedSlots(armyA) <= 1) {
      if (a.count <= 1) {
        return { ok: false, message: 'A hero must keep at least one creature.', sfx: 'error' };
      }
      b.count += a.count - 1;
      a.count = 1;
      return { ok: true, message: 'Merged stack (left 1 unit with hero).', sfx: 'click' };
    }
    b.count += a.count;
    armyA[slotA] = null;
    normalizeArmy(armyA);
    normalizeArmy(armyB);
    return { ok: true, message: 'Merged creature stacks.', sfx: 'click' };
  }

  armyA[slotA] = b ? { ...b } : null;
  armyB[slotB] = a ? { ...a } : null;
  normalizeArmy(armyA);
  normalizeArmy(armyB);
  return { ok: true, message: 'Swapped army slots.', sfx: 'click' };
}

export function splitArmyStack(
  armyA: Army,
  slotA: number,
  armyB: Army,
  slotB: number,
  amount: number,
  requireNonEmptyA = false,
): EngineActionResult {
  if (
    slotA < 0 ||
    slotA >= MAX_ARMY_SLOTS ||
    slotB < 0 ||
    slotB >= MAX_ARMY_SLOTS
  ) {
    return { ok: false, message: 'Invalid slot index.', sfx: 'error' };
  }
  const source = armyA[slotA];
  if (!source || source.count <= 1) {
    return { ok: false, message: 'Need at least 2 units to split a stack.', sfx: 'error' };
  }

  const qty = Math.floor(amount);
  const maxMovable =
    requireNonEmptyA && armyA !== armyB && countOccupiedSlots(armyA) <= 1
      ? source.count - 1
      : source.count - 1;
  if (qty <= 0 || qty > maxMovable) {
    return { ok: false, message: `Choose between 1 and ${maxMovable} units to split.`, sfx: 'error' };
  }

  const dest = armyB[slotB];
  if (dest && dest.creatureId !== source.creatureId) {
    return { ok: false, message: 'Target slot holds a different creature.', sfx: 'error' };
  }

  source.count -= qty;
  if (dest) {
    dest.count += qty;
  } else {
    armyB[slotB] = { creatureId: source.creatureId, count: qty };
  }
  normalizeArmy(armyA);
  normalizeArmy(armyB);
  return { ok: true, message: `Split ${qty} units.`, sfx: 'click' };
}

export function transferTownArmy(
  state: GameState,
  townId: string,
  from: 'garrison' | 'visiting',
  fromSlot: number,
  to: 'garrison' | 'visiting',
  toSlot: number,
  splitAmount?: number,
): EngineActionResult {
  const town = state.towns[townId];
  if (!town) return { ok: false, message: 'Town not found.', sfx: 'error' };

  const armyA = getTownSlotArmy(state, town, from);
  const armyB = getTownSlotArmy(state, town, to);
  if (!armyA || !armyB) {
    return { ok: false, message: 'Target army not present.', sfx: 'error' };
  }

  const requireA = from === 'visiting' || (from === 'garrison' && town.garrisonHeroId !== null);
  const requireB = to === 'visiting' || (to === 'garrison' && town.garrisonHeroId !== null);

  const res =
    splitAmount !== undefined
      ? splitArmyStack(armyA, fromSlot, armyB, toSlot, splitAmount, requireA)
      : swapArmySlots(armyA, fromSlot, armyB, toSlot, requireA, requireB);

  if (res.ok) {
    if (town.visitingHeroId && state.heroes[town.visitingHeroId]) {
      const h = state.heroes[town.visitingHeroId];
      h.maxMovement = getHeroMaxMovement(state, h);
    }
    if (town.garrisonHeroId && state.heroes[town.garrisonHeroId]) {
      const h = state.heroes[town.garrisonHeroId];
      h.maxMovement = getHeroMaxMovement(state, h);
    }
  }
  return res;
}

export function swapTownHeroes(state: GameState, townId: string): EngineActionResult {
  const town = state.towns[townId];
  if (!town) return { ok: false, message: 'Town not found.', sfx: 'error' };

  const oldGarrisonId = town.garrisonHeroId;
  const oldVisitingId = town.visitingHeroId;

  // If moving a visiting hero into garrison when town has loose garrison troops, merge them if possible
  if (!oldGarrisonId && oldVisitingId && countTotalUnits(town.garrisonArmy) > 0) {
    const hero = state.heroes[oldVisitingId];
    for (let i = 0; i < MAX_ARMY_SLOTS; i++) {
      const slot = town.garrisonArmy[i];
      if (slot && addArmyToSlots(hero.army, slot.creatureId, slot.count)) {
        town.garrisonArmy[i] = null;
      }
    }
  }

  town.garrisonHeroId = oldVisitingId;
  town.visitingHeroId = oldGarrisonId;

  if (town.garrisonHeroId && state.heroes[town.garrisonHeroId]) {
    const h = state.heroes[town.garrisonHeroId];
    h.garrisonedTownId = town.id;
    h.visitingTownId = null;
    h.coord = { ...town.coord };
    h.plannedPath = [];
  }
  if (town.visitingHeroId && state.heroes[town.visitingHeroId]) {
    const h = state.heroes[town.visitingHeroId];
    h.garrisonedTownId = null;
    h.visitingTownId = town.id;
    h.coord = { ...town.coord };
    h.plannedPath = [];
  }

  // Keep activeHeroId pointing at a movable (non-garrisoned) hero after swap
  const activeHero = state.activeHeroId ? state.heroes[state.activeHeroId] : null;
  if (
    town.visitingHeroId &&
    state.heroes[town.visitingHeroId] &&
    (state.activeHeroId === oldVisitingId ||
      !state.activeHeroId ||
      Boolean(activeHero?.garrisonedTownId))
  ) {
    state.activeHeroId = town.visitingHeroId;
  } else if (
    !town.visitingHeroId &&
    town.garrisonHeroId &&
    state.activeHeroId === town.garrisonHeroId
  ) {
    const owner = town.ownerId
      ? state.players.find((p) => p.id === town.ownerId)
      : undefined;
    const nextMovable = owner?.heroIds.find((id) => {
      const candidate = state.heroes[id];
      return Boolean(candidate && candidate.alive && !candidate.garrisonedTownId);
    });
    state.activeHeroId = nextMovable ?? null;
  }

  return { ok: true, message: 'Swapped garrison and visiting heroes.', sfx: 'click' };
}

// -----------------------------------------------------------------------------
// Tavern & Hero Recruitment
// -----------------------------------------------------------------------------

export function spawnHeroFromTemplate(
  state: GameState,
  templateId: string,
  ownerId: string,
  coord: MapCoord,
): HeroState {
  const tpl =
    findHeroTemplate(templateId) ?? getAllHeroTemplates()[0];
  const id = `hero_${tpl.id}_${Object.keys(state.heroes).length + 1}`;

  const warMachines = {
    ...createDefaultWarMachines(),
    ...(tpl.startingWarMachines ?? {}),
  };

  const hero: HeroState = {
    id,
    templateId: tpl.id,
    name: tpl.name,
    title: tpl.title,
    faction: tpl.faction,
    heroClass: tpl.heroClass,
    heroClassLabel: tpl.heroClassLabel,
    ownerId,
    level: 1,
    xp: 0,
    stats: { ...tpl.startingStats },
    mana: tpl.startingStats.knowledge * 10,
    maxMana: tpl.startingStats.knowledge * 10,
    movement: 1600,
    maxMovement: 1600,
    coord: { ...coord },
    facing: 'right',
    army: makeArmyFromSlots(tpl.startingArmy),
    secondarySkills: tpl.startingSkills.map((s) => ({ ...s })),
    hasSpellbook:
      tpl.startingSpells.length > 0 ||
      tpl.heroClass === 'cleric' ||
      tpl.heroClass === 'necromancer',
    spellbook: [...tpl.startingSpells],
    equipment: createEmptyEquipment(),
    backpack: [],
    warMachines,
    specialty: { ...tpl.specialty },
    inBoat: false,
    garrisonedTownId: null,
    visitingTownId: null,
    alive: true,
    temporaryBonuses: createDefaultTemporaryBonuses(),
    plannedPath: [],
    pendingLevelUps: [],
    recentTrail: [{ ...coord }],
  };

  hero.maxMana = getHeroMaxMana(hero);
  hero.mana = hero.maxMana;
  hero.maxMovement = getHeroMaxMovement(state, hero);
  hero.movement = hero.maxMovement;

  state.heroes[hero.id] = hero;
  const player = getPlayerById(state, ownerId);
  if (player && !player.heroIds.includes(hero.id)) {
    player.heroIds.push(hero.id);
  }
  return hero;
}

export function refreshTavernForTown(state: GameState, town: TownState): void {
  const pool = state.heroPoolTemplateIds;
  if (pool.length === 0) {
    town.tavernHeroTemplateIds = [];
    return;
  }

  const nativePool = pool.filter((id) => findHeroTemplate(id)?.faction === town.faction);
  const chosen: string[] = [];

  const first =
    (nativePool.length > 0 ? pickRandom(state, nativePool) : pickRandom(state, pool));
  if (first) chosen.push(first);

  const rest = pool.filter((id) => !chosen.includes(id));
  const second = pickRandom(state, rest);
  if (second) chosen.push(second);

  town.tavernHeroTemplateIds = chosen;
}

export interface TavernHeroPreview {
  template: HeroTemplate;
  retainedHero: HeroState | null;
  isRetreated: boolean;
}

export function getTavernHeroPreview(
  state: GameState,
  templateId: string,
): TavernHeroPreview {
  const template = findHeroTemplate(templateId) ?? getAllHeroTemplates()[0];
  const retained = state.retreatedHeroes?.[templateId] ?? null;
  return {
    template,
    retainedHero: retained,
    isRetreated: retained !== null,
  };
}

export function hireHeroAtTavern(
  state: GameState,
  townId: string,
  templateId: string,
): EngineActionResult {
  const town = state.towns[townId];
  if (!town || !town.ownerId) {
    return { ok: false, message: 'Town not found.', sfx: 'error' };
  }
  if (!town.buildings.includes('tavern')) {
    return { ok: false, message: 'Tavern is not built in this town.', sfx: 'error' };
  }

  const player = getPlayerById(state, town.ownerId);
  if (!player) {
    return { ok: false, message: 'Owner not found.', sfx: 'error' };
  }

  const activeHeroes = player.heroIds.filter((id) => state.heroes[id]?.alive);
  if (activeHeroes.length >= MAX_HEROES_PER_PLAYER) {
    return { ok: false, message: `Maximum of ${MAX_HEROES_PER_PLAYER} active heroes reached.`, sfx: 'error' };
  }

  if (town.visitingHeroId && town.garrisonHeroId) {
    return { ok: false, message: 'Town gate and garrison are both occupied by heroes.', sfx: 'error' };
  }

  if (!town.tavernHeroTemplateIds.includes(templateId)) {
    return { ok: false, message: 'Hero is not available in this Tavern.', sfx: 'error' };
  }

  if (!spendResources(player.resources, { gold: TAVERN_HERO_COST })) {
    return { ok: false, message: `Need ${TAVERN_HERO_COST} gold to hire a hero.`, sfx: 'error' };
  }

  // Remove from global pool and all towns' taverns so hero cannot be hired twice
  state.heroPoolTemplateIds = state.heroPoolTemplateIds.filter((id) => id !== templateId);
  for (const t of Object.values(state.towns)) {
    t.tavernHeroTemplateIds = t.tavernHeroTemplateIds.filter((id) => id !== templateId);
  }

  // Refill vacant tavern slot if pool has more heroes
  const nextPool = state.heroPoolTemplateIds.filter(
    (id) => !town.tavernHeroTemplateIds.includes(id),
  );
  const replacement = pickRandom(state, nextPool);
  if (replacement) {
    town.tavernHeroTemplateIds.push(replacement);
  }

  const retained = state.retreatedHeroes?.[templateId];
  let hero: HeroState;

  if (retained) {
    // Restore full retreated HeroState (level, XP, stats, skills, spellbook, spells, artifacts, war machines)
    const tpl = findHeroTemplate(templateId) ?? getAllHeroTemplates()[0];
    const starterSlot = tpl.startingArmy[0] ?? {
      creatureId: getDwellingCreatureForTown(tpl.faction, 1, false),
      count: 8,
    };
    const freshCount = Math.min(10, Math.max(5, starterSlot.count));

    hero = {
      ...retained,
      ownerId: player.id,
      alive: true,
      coord: { ...town.coord },
      facing: 'right',
      army: makeArmyFromSlots([{ creatureId: starterSlot.creatureId, count: freshCount }]),
      inBoat: false,
      boatObjectId: undefined,
      garrisonedTownId: null,
      visitingTownId: null,
      plannedPath: [],
      recentTrail: [{ ...town.coord }],
    };
    hero.maxMana = getHeroMaxMana(hero);
    hero.mana = hero.maxMana;
    hero.maxMovement = getHeroMaxMovement(state, hero);
    hero.movement = hero.maxMovement;

    state.heroes[hero.id] = hero;
    if (!player.heroIds.includes(hero.id)) {
      player.heroIds.push(hero.id);
    }
    delete state.retreatedHeroes![templateId];
  } else {
    hero = spawnHeroFromTemplate(state, templateId, player.id, town.coord);
  }

  if (!town.visitingHeroId) {
    town.visitingHeroId = hero.id;
    hero.visitingTownId = town.id;
  } else {
    town.garrisonHeroId = hero.id;
    hero.garrisonedTownId = town.id;
  }

  teachTownSpellsToHero(state, town, hero);
  updateFogOfWar(state, player.id);

  addLogEntry(
    state,
    retained
      ? `${player.name} re-hired retreated hero ${hero.name} (Lv.${hero.level}) at ${town.name}'s Tavern!`
      : `${player.name} hired ${hero.name} (${hero.title}) at ${town.name}'s Tavern.`,
    'hero',
    player.id,
  );

  return {
    ok: true,
    message: retained ? `Re-hired ${hero.name} (Lv.${hero.level})!` : `Hired ${hero.name}!`,
    sfx: 'recruit_unit',
  };
}

// -----------------------------------------------------------------------------
// Marketplace (Authentic HoMM III Rate Scaling by Number of Marketplaces)
// -----------------------------------------------------------------------------

// Classic HoMM III marketplace efficiency by owned marketplace count (1..9+)
// Selling resource -> Gold gives `sellWoodGold` (wood/ore) or 2x for rare resources.
// Buying wood/ore with Gold costs `buyWoodGold`, rare costs 2x.
// Resource-to-resource exchange: wood/ore->wood/ore, rare->rare, etc.
const MARKET_EFFICIENCY = [
  0, // 0 markets (unused, Trading Post counts as 5)
  0.2, // 1 market: buy wood=2500g, sell wood=100g, swap 10:1
  0.25, // 2 markets
  0.3, // 3 markets
  0.35, // 4 markets
  0.4, // 5 markets (Trading Post equivalent)
  0.45, // 6 markets
  0.5, // 7 markets
  0.55, // 8 markets
  0.6, // 9+ markets: best possible HoMM III rate
] as const;

export function countPlayerMarketplaces(state: GameState, playerId: string): number {
  let count = 0;
  for (const town of Object.values(state.towns)) {
    if (town.ownerId === playerId && town.buildings.includes('marketplace')) {
      count++;
    }
  }
  return count;
}

export function getMarketplaceRate(
  marketCount: number,
  sellResource: ResourceType,
  buyResource: ResourceType,
): { give: number; receive: number } {
  if (sellResource === buyResource) return { give: 1, receive: 1 };
  const clamped = Math.max(1, Math.min(9, marketCount));
  const eff = MARKET_EFFICIENCY[clamped];

  const isRare = (r: ResourceType) =>
    r === 'mercury' || r === 'sulfur' || r === 'crystal' || r === 'gems';
  const baseUnitValue = (r: ResourceType) =>
    r === 'gold' ? 1 : isRare(r) ? 500 : 250;

  if (buyResource === 'gold') {
    // Selling 1 resource for gold
    const goldPerUnit = Math.max(25, Math.round(baseUnitValue(sellResource) * eff));
    return { give: 1, receive: goldPerUnit };
  }

  if (sellResource === 'gold') {
    // Buying 1 resource with gold
    const goldCost = Math.max(
      100,
      Math.round(baseUnitValue(buyResource) / eff),
    );
    return { give: goldCost, receive: 1 };
  }

  // Resource-to-resource trade
  const ratio = baseUnitValue(buyResource) / (baseUnitValue(sellResource) * eff);
  const give = Math.max(2, Math.round(ratio));
  return { give, receive: 1 };
}

export function tradeMarketResource(
  state: GameState,
  playerId: string,
  sellResource: ResourceType,
  buyResource: ResourceType,
  tradesCount: number,
  atTradingPost = false,
): EngineActionResult {
  const player = getPlayerById(state, playerId);
  if (!player) return { ok: false, message: 'Player not found.', sfx: 'error' };
  if (sellResource === buyResource) {
    return { ok: false, message: 'Choose two different resources.', sfx: 'error' };
  }

  const markets = atTradingPost
    ? Math.max(5, countPlayerMarketplaces(state, playerId))
    : countPlayerMarketplaces(state, playerId);
  if (markets <= 0) {
    return { ok: false, message: 'Build a Marketplace first.', sfx: 'error' };
  }

  const qty = Math.floor(tradesCount);
  if (qty <= 0) {
    return { ok: false, message: 'Trade quantity must be at least 1.', sfx: 'error' };
  }

  const rate = getMarketplaceRate(markets, sellResource, buyResource);
  const totalGive = rate.give * qty;
  const totalReceive = rate.receive * qty;

  if (player.resources[sellResource] < totalGive) {
    return { ok: false, message: `Not enough ${sellResource} for this trade.`, sfx: 'error' };
  }

  player.resources[sellResource] -= totalGive;
  player.resources[buyResource] += totalReceive;

  return {
    ok: true,
    message: `Traded ${totalGive} ${sellResource} for ${totalReceive} ${buyResource}.`,
    sfx: 'pickup_resource',
  };
}

// -----------------------------------------------------------------------------
// Blacksmith (War Machines), Spellbook, Shipyard & Skeleton Transformer
// -----------------------------------------------------------------------------

export function buyWarMachine(
  state: GameState,
  townId: string,
  heroId: string,
  machine: WarMachineType,
): EngineActionResult {
  const town = state.towns[townId];
  const hero = state.heroes[heroId];
  if (!town || !hero || town.ownerId !== hero.ownerId) {
    return { ok: false, message: 'Town or hero not found.', sfx: 'error' };
  }
  if (!town.buildings.includes('blacksmith')) {
    return { ok: false, message: 'Blacksmith is not built in this town.', sfx: 'error' };
  }

  const player = getPlayerById(state, hero.ownerId);
  if (!player) return { ok: false, message: 'Owner not found.', sfx: 'error' };

  if (machine === 'catapult') {
    return { ok: false, message: 'Every hero already owns a Catapult.', sfx: 'error' };
  }

  const propMap: Record<Exclude<WarMachineType, 'catapult'>, keyof HeroState['warMachines']> = {
    ballista: 'ballista',
    first_aid_tent: 'firstAidTent',
    ammo_cart: 'ammoCart',
  };
  const key = propMap[machine];
  if (hero.warMachines[key]) {
    return { ok: false, message: `${hero.name} already owns this War Machine.`, sfx: 'error' };
  }

  const cost = WAR_MACHINE_COSTS[machine];
  if (!spendResources(player.resources, { gold: cost })) {
    return { ok: false, message: `Need ${cost} gold.`, sfx: 'error' };
  }

  hero.warMachines[key] = true;
  return {
    ok: true,
    message: `${hero.name} purchased a ${machine.replace(/_/g, ' ')}.`,
    sfx: 'build_structure',
  };
}

export function buySpellbook(
  state: GameState,
  townId: string,
  heroId: string,
): EngineActionResult {
  const town = state.towns[townId];
  const hero = state.heroes[heroId];
  if (!town || !hero || town.ownerId !== hero.ownerId) {
    return { ok: false, message: 'Town or hero not found.', sfx: 'error' };
  }
  if (getTownMageGuildLevel(town) <= 0) {
    return { ok: false, message: 'Build a Mage Guild Level 1 first.', sfx: 'error' };
  }
  if (hero.hasSpellbook) {
    return { ok: false, message: `${hero.name} already owns a Spellbook.`, sfx: 'error' };
  }
  const player = getPlayerById(state, hero.ownerId);
  if (!player) return { ok: false, message: 'Owner not found.', sfx: 'error' };

  if (!spendResources(player.resources, { gold: SPELLBOOK_COST })) {
    return { ok: false, message: `Need ${SPELLBOOK_COST} gold for a Spellbook.`, sfx: 'error' };
  }

  hero.hasSpellbook = true;
  const learnedSpells = teachTownSpellsToHero(state, town, hero);
  return {
    ok: true,
    message:
      learnedSpells.length > 0
        ? `${hero.name} purchased a Spellbook and learned ${learnedSpells.length} guild spell(s)!`
        : `${hero.name} purchased a Spellbook.`,
    sfx: 'spell_buff',
    learnedSpells,
  };
}

export function recruitAllAvailable(
  state: GameState,
  townId: string,
): RecruitAllResult {
  const town = state.towns[townId];
  if (!town || !town.ownerId) {
    return { ok: false, totalRecruited: 0, goldSpent: 0, summary: 'Town not found.', sfx: 'error' };
  }
  const player = getPlayerById(state, town.ownerId);
  if (!player) {
    return { ok: false, totalRecruited: 0, goldSpent: 0, summary: 'Owner not found.', sfx: 'error' };
  }

  const goldBefore = player.resources.gold;
  let totalRecruited = 0;
  const recruitedParts: string[] = [];
  const target: 'visiting' | 'garrison' = town.visitingHeroId ? 'visiting' : 'garrison';

  // Recruit highest-tier affordable troops first without disrupting existing stacks
  for (let tier = 7; tier >= 1; tier--) {
    const cid = getActiveDwellingCreature(town, tier);
    if (!cid) continue;
    const avail = town.availableCreatures[cid] ?? 0;
    if (avail <= 0) continue;
    const def = CREATURES[cid];
    if (!def) continue;

    // Determine maximum affordable count across ALL 7 resources
    let maxQty = avail;
    const resKeys = ['gold', 'wood', 'ore', 'mercury', 'sulfur', 'crystal', 'gems'] as const;
    for (const r of resKeys) {
      const unitCost = def.cost[r] ?? 0;
      if (unitCost > 0) {
        maxQty = Math.min(maxQty, Math.floor(player.resources[r] / unitCost));
      }
    }
    if (maxQty <= 0) continue;

    const res = recruitCreature(state, townId, cid, maxQty, target);
    if (res.ok) {
      totalRecruited += maxQty;
      recruitedParts.push(`${maxQty} ${maxQty === 1 ? def.name : def.pluralName}`);
    }
  }

  const goldSpent = Math.max(0, goldBefore - player.resources.gold);
  if (totalRecruited === 0) {
    return {
      ok: false,
      totalRecruited: 0,
      goldSpent: 0,
      summary: 'No creatures could be recruited (check available stock, resources, or army slots).',
      sfx: 'error',
    };
  }

  const summary = `Recruited ${recruitedParts.join(', ')} (${goldSpent.toLocaleString()} Gold).`;
  return {
    ok: true,
    totalRecruited,
    goldSpent,
    summary,
    sfx: 'recruit_unit',
  };
}

export function buildShip(state: GameState, townId: string): EngineActionResult {
  const town = state.towns[townId];
  if (!town || !town.ownerId) {
    return { ok: false, message: 'Town not found.', sfx: 'error' };
  }
  if (!town.buildings.includes('shipyard')) {
    return { ok: false, message: 'Build a Shipyard first.', sfx: 'error' };
  }
  if (!town.hasWaterAccess) {
    return { ok: false, message: 'No coastal water available.', sfx: 'error' };
  }

  const spawnCoord = town.shipyardSpawnCoord ?? findAdjacentWaterCoord(state, town.coord);
  if (!spawnCoord) {
    return { ok: false, message: 'No free adjacent water tile to launch a boat.', sfx: 'error' };
  }

  // Check if a boat already sits on spawnCoord
  const existingBoat = Object.values(state.map.objects).find(
    (o) =>
      o.type === 'boat' &&
      !o.consumed &&
      o.coord.x === spawnCoord.x &&
      o.coord.y === spawnCoord.y &&
      o.coord.layer === spawnCoord.layer,
  );
  if (existingBoat) {
    return { ok: false, message: 'A boat is already docked at this Shipyard.', sfx: 'error' };
  }

  const player = getPlayerById(state, town.ownerId);
  if (!player) return { ok: false, message: 'Owner not found.', sfx: 'error' };
  if (!spendResources(player.resources, SHIPYARD_BOAT_COST)) {
    return { ok: false, message: 'Need 1000 gold and 10 wood to build a boat.', sfx: 'error' };
  }

  const boatId = `boat_${town.id}_${state.date.totalDays}_${Object.keys(state.map.objects).length + 1}`;
  state.map.objects[boatId] = {
    id: boatId,
    type: 'boat',
    coord: { ...spawnCoord },
    name: 'Boat',
    ownerId: player.id,
    data: { boatHeroId: null },
  };
  const waterTile = state.map.layers[spawnCoord.layer]?.[spawnCoord.y]?.[spawnCoord.x];
  if (waterTile) {
    waterTile.objectId = boatId;
  }

  addLogEntry(state, `${town.name}'s Shipyard launched a new Boat.`, 'town', player.id);
  return { ok: true, message: 'Built a new Boat at the Shipyard!', sfx: 'boat_sail' };
}

export function transformSkeletons(
  state: GameState,
  townId: string,
  source: 'garrison' | 'visiting',
  slotIndex: number,
): EngineActionResult {
  const town = state.towns[townId];
  if (!town || !town.ownerId) {
    return { ok: false, message: 'Town not found.', sfx: 'error' };
  }
  if (town.faction !== 'necropolis' || !town.buildings.includes('skeleton_transformer')) {
    return { ok: false, message: 'Requires Necropolis Skeleton Transformer.', sfx: 'error' };
  }

  const army = getTownSlotArmy(state, town, source);
  if (!army) return { ok: false, message: 'Army not found.', sfx: 'error' };
  const slot = army[slotIndex];
  if (!slot || slot.count <= 0) {
    return { ok: false, message: 'Select a non-empty creature stack.', sfx: 'error' };
  }

  if (slot.creatureId === 'skeleton' || slot.creatureId === 'skeleton_warrior') {
    return { ok: false, message: 'Stack is already Skeletons.', sfx: 'error' };
  }

  const isDragon =
    slot.creatureId === 'green_dragon' ||
    slot.creatureId === 'red_dragon' ||
    slot.creatureId === 'gold_dragon' ||
    slot.creatureId === 'black_dragon';

  const resultId: CreatureId = isDragon ? 'bone_dragon' : 'skeleton';
  const oldName = CREATURES[slot.creatureId]?.pluralName ?? slot.creatureId;
  const newName = CREATURES[resultId]?.pluralName ?? resultId;
  const qty = slot.count;

  // Check if another slot already holds resultId so we can merge cleanly
  slot.creatureId = resultId;
  for (let i = 0; i < MAX_ARMY_SLOTS; i++) {
    if (i !== slotIndex && army[i]?.creatureId === resultId) {
      army[i]!.count += slot.count;
      army[slotIndex] = null;
      break;
    }
  }
  normalizeArmy(army);

  addLogEntry(
    state,
    `Skeleton Transformer turned ${qty} ${oldName} into ${qty} ${newName} at ${town.name}.`,
    'town',
    town.ownerId,
  );
  return {
    ok: true,
    message: `Transformed ${qty} ${oldName} into ${qty} ${newName}!`,
    sfx: 'undead_hit',
  };
}

export function createTownStateFromMapObject(
  state: GameState,
  townId: string,
  name: string,
  faction: FactionId,
  ownerId: string | null,
  coord: MapCoord,
  prebuildMageGuild = false,
): TownState {
  const waterAdj = findAdjacentWaterCoord(state, coord);
  const tier1Creature = getDwellingCreatureForTown(faction, 1, false);
  const tier1Def = CREATURES[tier1Creature];

  const startBuildings: BuildingId[] = ['village_hall', 'tavern', 'dwelling_1'];
  if (prebuildMageGuild) {
    startBuildings.push('mage_guild_1');
  }

  const town: TownState = {
    id: townId,
    name,
    faction,
    ownerId,
    coord: { ...coord },
    buildings: startBuildings,
    builtToday: false,
    mageGuildSpells: [],
    availableCreatures: {
      [tier1Creature]: tier1Def ? tier1Def.weeklyGrowth : 12,
    },
    garrisonArmy: createEmptyArmy(),
    garrisonHeroId: null,
    visitingHeroId: null,
    hasWaterAccess: Boolean(waterAdj),
    shipyardSpawnCoord: waterAdj,
    hasGrail: false,
    tavernHeroTemplateIds: [],
  };

  if (prebuildMageGuild) {
    town.mageGuildSpells = [generateMageGuildLevelSpells(state, town, 1)];
  }

  refreshTavernForTown(state, town);
  return town;
}
