// =============================================================================
// Heroes of Might & Magic — Canonical Constants & Configuration Tables
// =============================================================================

import type {
  ArtifactSlot,
  ArtifactSlotType,
  AudioSettings,
  BorderGuardColor,
  CastleCreatureId,
  CoreFactionId,
  CreatureId,
  CustomFactionId,
  DifficultyConfig,
  DifficultyId,
  FactionCreatureId,
  FactionId,
  FactionMeta,
  HeroEquipment,
  HeroState,
  HeroTemporaryBonuses,
  HeroWarMachines,
  InfernoCreatureId,
  MapSizeConfig,
  MapSizeId,
  NecropolisCreatureId,
  NeutralCreatureId,
  PlayerColor,
  RampartCreatureId,
  ResourceBundle,
  ResourceScarcityConfig,
  ResourceScarcityId,
  ResourceType,
  RmgArchetypeId,
  RoadType,
  SecondarySkillId,
  SecondarySkillLevel,
  SkillLevel,
  SpellSchool,
  SpellTier,
  TerrainType,
  TowerCreatureId,
} from './types';

export const GAME_SCHEMA_VERSION = 1;

// -----------------------------------------------------------------------------
// Branding Constants
// -----------------------------------------------------------------------------

export const GAME_TITLE = 'Chroniclz';
export const GAME_SUBTITLE = 'HD Fantasy Strategy';
export const GAME_TAGLINE = 'Chronicles of Castle & Necropolis';

// -----------------------------------------------------------------------------
// Core Limits & Economy Constants
// -----------------------------------------------------------------------------

export const MAX_ARMY_SLOTS = 7;
export const MAX_SECONDARY_SKILLS = 8;
export const MAX_HEROES_PER_PLAYER = 8;
export const DAYS_WITHOUT_TOWN_LIMIT = 7;
export const DAYS_PER_WEEK = 7;
export const WEEKS_PER_MONTH = 4;

export const COMBAT_GRID_COLS = 15;
export const COMBAT_GRID_ROWS = 11;

export const MIN_MORALE = -3;
export const MAX_MORALE = 3;
export const MIN_LUCK = -3;
export const MAX_LUCK = 3;

export const TAVERN_HERO_COST = 2500;
export const SPELLBOOK_COST = 500;
export const SHIPYARD_BOAT_COST: Partial<ResourceBundle> = {
  gold: 1000,
  wood: 10,
};

export const WAR_MACHINE_COSTS = {
  ballista: 2500,
  first_aid_tent: 750,
  ammo_cart: 1000,
  catapult: 0,
} as const;

export const MINE_DAILY_YIELD: Record<ResourceType, number> = {
  gold: 1000,
  wood: 2,
  ore: 2,
  mercury: 1,
  sulfur: 1,
  crystal: 1,
  gems: 1,
};

export const TOWN_HALL_DAILY_GOLD = {
  village_hall: 500,
  town_hall: 1000,
  city_hall: 2000,
  capitol: 4000,
  grail_building: 5000,
} as const;

export const FORTIFICATION_GROWTH_MULTIPLIER = {
  none: 1.0,
  fort: 1.0,
  citadel: 1.5,
  castle: 2.0,
  grailBonus: 0.5,
} as const;

// -----------------------------------------------------------------------------
// Factions, Colors & Resources
// -----------------------------------------------------------------------------

export const CORE_FACTIONS: readonly CoreFactionId[] = [
  'castle',
  'necropolis',
  'rampart',
  'tower',
  'inferno',
] as const;

export const FACTIONS: FactionId[] = [...CORE_FACTIONS];

export function isCoreFaction(id: string): id is CoreFactionId {
  return (CORE_FACTIONS as readonly string[]).includes(id);
}

export function isCustomFaction(id: string): id is CustomFactionId {
  return id.startsWith('custom_');
}

const CORE_FACTION_META: Record<CoreFactionId, FactionMeta> = {
  castle: {
    id: 'castle',
    name: 'Castle',
    subtitle: 'Kingdom of Erathia',
    alignment: 'Good',
    nativeTerrain: 'grass',
    accentHex: '#d4af37',
    secondaryHex: '#2563eb',
    grailBuildingName: 'Colossus',
    grailBonusDescription: '+5000 gold/day, +50% creature growth, +2 Morale to all allied heroes.',
    grailBonusKind: 'morale',
    resourceSiloResource: 'wood',
    resourceSiloAmount: 1,
    visualTemplate: 'castle',
    audioTheme: 'castle',
  },
  necropolis: {
    id: 'necropolis',
    name: 'Necropolis',
    subtitle: 'Empire of Deyja',
    alignment: 'Evil',
    nativeTerrain: 'dirt',
    accentHex: '#4ade80',
    secondaryHex: '#7e22ce',
    grailBuildingName: 'Soul Prison',
    grailBonusDescription: '+5000 gold/day, +50% creature growth, +20% Necromancy to all allied heroes.',
    grailBonusKind: 'necromancy',
    resourceSiloResource: 'wood',
    resourceSiloAmount: 1,
    visualTemplate: 'necropolis',
    audioTheme: 'necropolis',
  },
  rampart: {
    id: 'rampart',
    name: 'Rampart',
    subtitle: 'Woodland Realm of AvLee',
    alignment: 'Good',
    nativeTerrain: 'grass',
    accentHex: '#22c55e',
    secondaryHex: '#eab308',
    grailBuildingName: 'Spirit Guardian',
    grailBonusDescription: '+5000 gold/day, +50% creature growth, +2 Luck to all allied heroes.',
    grailBonusKind: 'luck',
    resourceSiloResource: 'crystal',
    resourceSiloAmount: 1,
    visualTemplate: 'rampart',
    audioTheme: 'rampart',
  },
  tower: {
    id: 'tower',
    name: 'Tower',
    subtitle: 'Arcane Citadel of Bracada',
    alignment: 'Good',
    nativeTerrain: 'snow',
    accentHex: '#38bdf8',
    secondaryHex: '#94a3b8',
    grailBuildingName: 'Skyship',
    grailBonusDescription: '+5000 gold/day, +50% creature growth, reveals the entire world map and +2 Spell Power to allied heroes.',
    grailBonusKind: 'spell_power',
    resourceSiloResource: 'gems',
    resourceSiloAmount: 1,
    visualTemplate: 'tower',
    audioTheme: 'tower',
  },
  inferno: {
    id: 'inferno',
    name: 'Inferno',
    subtitle: 'Demonic Wastes of Eeofol',
    alignment: 'Evil',
    nativeTerrain: 'lava',
    accentHex: '#f97316',
    secondaryHex: '#dc2626',
    grailBuildingName: 'Deity of Fire',
    grailBonusDescription: '+5000 gold/day, +50% creature growth, +15 weekly Imp growth and +2 Attack to all allied heroes.',
    grailBonusKind: 'attack',
    resourceSiloResource: 'mercury',
    resourceSiloAmount: 1,
    visualTemplate: 'inferno',
    audioTheme: 'inferno',
  },
};

export const FACTION_META: Record<FactionId, FactionMeta> = {
  ...CORE_FACTION_META,
} as Record<FactionId, FactionMeta>;

export function getFactionMeta(id: FactionId | string): FactionMeta {
  return (
    FACTION_META[id as FactionId] ?? {
      id: id as FactionId,
      name: id.replace(/^custom_/, '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || 'Custom',
      subtitle: 'Custom Realm',
      alignment: 'Good',
      nativeTerrain: 'grass',
      accentHex: '#d4af37',
      secondaryHex: '#2563eb',
      grailBuildingName: 'Sanctum Monument',
      grailBonusDescription: '+5000 gold/day, +50% creature growth.',
      grailBonusKind: 'morale',
      resourceSiloResource: 'wood',
      resourceSiloAmount: 1,
      isCustom: isCustomFaction(id),
      visualTemplate: 'castle',
      audioTheme: 'castle',
    }
  );
}

export const PLAYER_COLORS: readonly PlayerColor[] = [
  'red',
  'blue',
  'tan',
  'green',
  'orange',
  'purple',
  'teal',
  'pink',
] as const;

export const PLAYER_COLOR_HEX: Record<
  PlayerColor,
  { label: string; primary: string; dark: string; light: string; num: number }
> = {
  red: { label: 'Red', primary: '#dc2626', dark: '#7f1d1d', light: '#fca5a5', num: 0xdc2626 },
  blue: { label: 'Blue', primary: '#2563eb', dark: '#1e3a8a', light: '#93c5fd', num: 0x2563eb },
  tan: { label: 'Tan', primary: '#c29b61', dark: '#6b4f27', light: '#e8d5b5', num: 0xc29b61 },
  green: { label: 'Green', primary: '#16a34a', dark: '#14532d', light: '#86efac', num: 0x16a34a },
  orange: { label: 'Orange', primary: '#ea580c', dark: '#7c2d12', light: '#fdba74', num: 0xea580c },
  purple: { label: 'Purple', primary: '#9333ea', dark: '#581c87', light: '#d8b4fe', num: 0x9333ea },
  teal: { label: 'Teal', primary: '#0d9488', dark: '#134e4a', light: '#5eead4', num: 0x0d9488 },
  pink: { label: 'Pink', primary: '#db2777', dark: '#831843', light: '#f9a8d4', num: 0xdb2777 },
};

export const BORDER_GUARD_COLORS: readonly BorderGuardColor[] = [
  'light_blue',
  'green',
  'red',
  'dark_blue',
  'brown',
  'purple',
  'white',
  'black',
] as const;

export const BORDER_GUARD_HEX: Record<BorderGuardColor, string> = {
  light_blue: '#38bdf8',
  green: '#22c55e',
  red: '#ef4444',
  dark_blue: '#1d4ed8',
  brown: '#92400e',
  purple: '#a855f7',
  white: '#f8fafc',
  black: '#18181b',
};

export const RESOURCE_TYPES: readonly ResourceType[] = [
  'gold',
  'wood',
  'ore',
  'mercury',
  'sulfur',
  'crystal',
  'gems',
] as const;

export const RESOURCE_META: Record<
  ResourceType,
  { id: ResourceType; label: string; color: string; marketBaseValue: number }
> = {
  gold: { id: 'gold', label: 'Gold', color: '#f5c542', marketBaseValue: 1 },
  wood: { id: 'wood', label: 'Wood', color: '#a16207', marketBaseValue: 125 },
  ore: { id: 'ore', label: 'Ore', color: '#94a3b8', marketBaseValue: 125 },
  mercury: { id: 'mercury', label: 'Mercury', color: '#cbd5e1', marketBaseValue: 250 },
  sulfur: { id: 'sulfur', label: 'Sulfur', color: '#eab308', marketBaseValue: 250 },
  crystal: { id: 'crystal', label: 'Crystal', color: '#ef4444', marketBaseValue: 250 },
  gems: { id: 'gems', label: 'Gems', color: '#38bdf8', marketBaseValue: 250 },
};

export function createEmptyResources(): ResourceBundle {
  return {
    gold: 0,
    wood: 0,
    ore: 0,
    mercury: 0,
    sulfur: 0,
    crystal: 0,
    gems: 0,
  };
}

// -----------------------------------------------------------------------------
// Difficulties (Celestial Heavens AI Parameters) & Decoupled Resource Scarcity
// -----------------------------------------------------------------------------

export const DIFFICULTY_ORDER: readonly DifficultyId[] = [
  'imp',
  'intermediate',
  'intimidating',
  'insane',
  'impossible',
] as const;

export const DIFFICULTY_CONFIGS: Record<DifficultyId, DifficultyConfig> = {
  imp: {
    id: 'imp',
    label: 'Imp',
    classicRank: 'Easy (80%)',
    description: 'Relaxed AI that expands slowly and rarely pressures your borders.',
    scoreMultiplier: 0.8,
    aiBuildCadenceDays: 4,
    aiMaxHeroes: 2,
    aiDailyGoldBonus: 0,
    aiDailyWoodOreBonus: 0,
    aiDailyRareResourceBonus: 0,
    aiAggression: 0.35,
    aiGrailSearchThreshold: 1.0,
    neutralStrengthMultiplier: 0.8,
  },
  intermediate: {
    id: 'intermediate',
    label: 'Intermediate',
    classicRank: 'Normal (100%)',
    description: 'Balanced AI matching classic HoMM III Knight difficulty.',
    scoreMultiplier: 1.0,
    aiBuildCadenceDays: 3,
    aiMaxHeroes: 3,
    aiDailyGoldBonus: 250,
    aiDailyWoodOreBonus: 0,
    aiDailyRareResourceBonus: 0,
    aiAggression: 0.55,
    aiGrailSearchThreshold: 0.9,
    neutralStrengthMultiplier: 1.0,
  },
  intimidating: {
    id: 'intimidating',
    label: 'Intimidating',
    classicRank: 'Hard (130%)',
    description: 'Proactive AI with faster town growth, scouting chains, and Grail hunting.',
    scoreMultiplier: 1.3,
    aiBuildCadenceDays: 2,
    aiMaxHeroes: 4,
    aiDailyGoldBonus: 500,
    aiDailyWoodOreBonus: 1,
    aiDailyRareResourceBonus: 0,
    aiAggression: 0.72,
    aiGrailSearchThreshold: 0.75,
    neutralStrengthMultiplier: 1.15,
  },
  insane: {
    id: 'insane',
    label: 'Insane',
    classicRank: 'Expert (160%)',
    description: 'Relentless AI building nearly every day with multi-hero flanking.',
    scoreMultiplier: 1.6,
    aiBuildCadenceDays: 1,
    aiMaxHeroes: 6,
    aiDailyGoldBonus: 1000,
    aiDailyWoodOreBonus: 2,
    aiDailyRareResourceBonus: 1,
    aiAggression: 0.88,
    aiGrailSearchThreshold: 0.6,
    neutralStrengthMultiplier: 1.3,
  },
  impossible: {
    id: 'impossible',
    label: 'Impossible',
    classicRank: 'Impossible (200%)',
    description: 'Full-tempo Celestial Heavens AI with ruthless economy and aggression.',
    scoreMultiplier: 2.0,
    aiBuildCadenceDays: 1,
    aiMaxHeroes: 8,
    aiDailyGoldBonus: 1750,
    aiDailyWoodOreBonus: 3,
    aiDailyRareResourceBonus: 2,
    aiAggression: 1.0,
    aiGrailSearchThreshold: 0.45,
    neutralStrengthMultiplier: 1.5,
  },
};

export const RESOURCE_SCARCITY_ORDER: readonly ResourceScarcityId[] = [
  'abundant',
  'ample',
  'abysmal',
] as const;

export const RESOURCE_SCARCITY_CONFIGS: Record<
  ResourceScarcityId,
  ResourceScarcityConfig
> = {
  abundant: {
    id: 'abundant',
    label: 'Abundant',
    description: 'Generous symmetric starting coffers and rich adventure map resource piles.',
    startingResources: {
      gold: 30000,
      wood: 30,
      ore: 30,
      mercury: 15,
      sulfur: 15,
      crystal: 15,
      gems: 15,
    },
    mapResourceDensity: 1.35,
    treasureDensity: 1.35,
  },
  ample: {
    id: 'ample',
    label: 'Ample',
    description: 'Standard symmetric starting treasury and balanced map resources.',
    startingResources: {
      gold: 20000,
      wood: 20,
      ore: 20,
      mercury: 10,
      sulfur: 10,
      crystal: 10,
      gems: 10,
    },
    mapResourceDensity: 1.0,
    treasureDensity: 1.0,
  },
  abysmal: {
    id: 'abysmal',
    label: 'Abysmal',
    description: 'Tight symmetric starting reserves and scarce wilderness pickups.',
    startingResources: {
      gold: 10000,
      wood: 10,
      ore: 10,
      mercury: 4,
      sulfur: 4,
      crystal: 4,
      gems: 4,
    },
    mapResourceDensity: 0.65,
    treasureDensity: 0.7,
  },
};

// -----------------------------------------------------------------------------
// Map Sizes, Movement & Terrain Costs
// -----------------------------------------------------------------------------

export const MAP_SIZE_ORDER: readonly MapSizeId[] = [
  'small',
  'medium',
  'large',
  'xlarge',
] as const;

export const MAP_SIZE_CONFIGS: Record<MapSizeId, MapSizeConfig> = {
  small: {
    id: 'small',
    label: 'Small (36×36)',
    shortLabel: 'S',
    width: 36,
    height: 36,
    recommendedPlayers: 2,
  },
  medium: {
    id: 'medium',
    label: 'Medium (72×72)',
    shortLabel: 'M',
    width: 72,
    height: 72,
    recommendedPlayers: 4,
  },
  large: {
    id: 'large',
    label: 'Large (108×108)',
    shortLabel: 'L',
    width: 108,
    height: 108,
    recommendedPlayers: 6,
  },
  xlarge: {
    id: 'xlarge',
    label: 'Extra Large (144×144)',
    shortLabel: 'XL',
    width: 144,
    height: 144,
    recommendedPlayers: 8,
  },
};

export const RMG_ARCHETYPE_ORDER: readonly RmgArchetypeId[] = [
  'crossroads',
  'inner_sea',
  'archipelago',
  'twin_valleys',
  'open_plains',
  'riverlands',
  'volcanic_caldera',
  'frontier_marsh',
] as const;

export const RMG_ARCHETYPE_META: Record<
  RmgArchetypeId,
  { id: RmgArchetypeId; label: string; shortLabel: string; description: string }
> = {
  crossroads: {
    id: 'crossroads',
    label: 'Crossroads',
    shortLabel: 'Crossroads',
    description: 'Land-first provinces divided by mountain ridges converging on a contested heartland.',
  },
  inner_sea: {
    id: 'inner_sea',
    label: 'Inner Sea',
    shortLabel: 'Inner Sea',
    description: 'Coastal realms ringing a navigable sea with shipyards, whirlpools, and a central island.',
  },
  archipelago: {
    id: 'archipelago',
    label: 'Archipelago',
    shortLabel: 'Islands',
    description: 'Separate home islands and neutral treasure isles linked by ships and monolith portals.',
  },
  twin_valleys: {
    id: 'twin_valleys',
    label: 'Twin Valleys',
    shortLabel: 'Valleys',
    description: 'Rugged canyons and guarded chokepoints with subterranean bypass tunnels.',
  },
  open_plains: {
    id: 'open_plains',
    label: 'Open Plains',
    shortLabel: 'Plains',
    description: 'Wide sweeping plains with fast road networks, groves, and scenic inland lakes.',
  },
  riverlands: {
    id: 'riverlands',
    label: 'Riverlands',
    shortLabel: 'Rivers',
    description: 'Braided winding rivers crossed by stone and timber bridges, water wheels, and wooded vales.',
  },
  volcanic_caldera: {
    id: 'volcanic_caldera',
    label: 'Volcanic Caldera',
    shortLabel: 'Caldera',
    description: 'Obsidian rim peaks and scorched magma ravines framing an ash-strewn relic basin.',
  },
  frontier_marsh: {
    id: 'frontier_marsh',
    label: 'Frontier Marsh',
    shortLabel: 'Marsh',
    description: 'Misty reed-lined wetlands, overgrown ruins, timber causeways, and sunken witch covens.',
  },
};

export const TERRAIN_MOVEMENT_COST: Record<TerrainType, number> = {
  grass: 100,
  dirt: 100,
  subterranean: 100,
  lava: 100,
  rough: 125,
  sand: 150,
  snow: 150,
  swamp: 175,
  water: 100,
  rock: Number.POSITIVE_INFINITY,
};

export const ROAD_MOVEMENT_MULTIPLIER: Record<RoadType, number> = {
  none: 1.0,
  dirt: 0.75,
  gravel: 0.65,
  cobblestone: 0.5,
};

export const DIAGONAL_MOVEMENT_MULTIPLIER = 1.414;

/** Classic HoMM III daily land movement points based on slowest unit in hero's army. */
export const BASE_MOVEMENT_BY_SLOWEST_SPEED: Record<number, number> = {
  3: 1500,
  4: 1560,
  5: 1630,
  6: 1700,
  7: 1760,
  8: 1830,
  9: 1900,
  10: 1960,
  11: 2000,
};

export const BASE_BOAT_MOVEMENT = 1500;
export const BASE_SCOUTING_RADIUS = 5;

export function getBaseMovementForSpeed(slowestSpeed: number): number {
  if (slowestSpeed <= 3) return 1500;
  if (slowestSpeed >= 11) return 2000;
  return BASE_MOVEMENT_BY_SLOWEST_SPEED[slowestSpeed] ?? 1700;
}

// -----------------------------------------------------------------------------
// Canonical ID Lists (Creatures, Skills, Artifacts, Spells)
// -----------------------------------------------------------------------------

export const CASTLE_CREATURE_IDS: readonly CastleCreatureId[] = [
  'pikeman',
  'halberdier',
  'archer',
  'marksman',
  'griffin',
  'royal_griffin',
  'swordsman',
  'crusader',
  'monk',
  'zealot',
  'cavalier',
  'champion',
  'angel',
  'archangel',
] as const;

export const NECROPOLIS_CREATURE_IDS: readonly NecropolisCreatureId[] = [
  'skeleton',
  'skeleton_warrior',
  'walking_dead',
  'zombie',
  'wight',
  'wraith',
  'vampire',
  'vampire_lord',
  'lich',
  'power_lich',
  'black_knight',
  'dread_knight',
  'bone_dragon',
  'ghost_dragon',
] as const;

export const RAMPART_CREATURE_IDS: readonly RampartCreatureId[] = [
  'centaur',
  'centaur_captain',
  'dwarf',
  'battle_dwarf',
  'wood_elf',
  'grand_elf',
  'pegasus',
  'silver_pegasus',
  'dendroid_guard',
  'dendroid_soldier',
  'unicorn',
  'war_unicorn',
  'green_dragon',
  'gold_dragon',
] as const;

export const TOWER_CREATURE_IDS: readonly TowerCreatureId[] = [
  'gremlin',
  'master_gremlin',
  'stone_gargoyle',
  'obsidian_gargoyle',
  'stone_golem',
  'iron_golem',
  'mage',
  'arch_mage',
  'genie',
  'master_genie',
  'naga',
  'naga_queen',
  'giant',
  'titan',
] as const;

export const INFERNO_CREATURE_IDS: readonly InfernoCreatureId[] = [
  'imp',
  'familiar',
  'gog',
  'magog',
  'hell_hound',
  'cerberus',
  'demon',
  'horned_demon',
  'pit_fiend',
  'pit_lord',
  'efreeti',
  'efreet_sultan',
  'devil',
  'arch_devil',
] as const;

export const FACTION_CREATURE_IDS: readonly FactionCreatureId[] = [
  ...CASTLE_CREATURE_IDS,
  ...NECROPOLIS_CREATURE_IDS,
  ...RAMPART_CREATURE_IDS,
  ...TOWER_CREATURE_IDS,
  ...INFERNO_CREATURE_IDS,
] as const;

export const NEUTRAL_CREATURE_IDS: readonly NeutralCreatureId[] = [
  'red_dragon',
  'black_dragon',
] as const;

export const ALL_SECONDARY_SKILL_IDS: readonly SecondarySkillId[] = [
  'air_magic',
  'archery',
  'armorer',
  'artillery',
  'ballistics',
  'diplomacy',
  'eagle_eye',
  'earth_magic',
  'estates',
  'fire_magic',
  'first_aid',
  'intelligence',
  'leadership',
  'learning',
  'logistics',
  'luck',
  'mysticism',
  'navigation',
  'necromancy',
  'offense',
  'pathfinding',
  'resistance',
  'scholar',
  'scouting',
  'sorcery',
  'tactics',
  'water_magic',
  'wisdom',
] as const;

export const SKILL_LEVEL_ORDER: readonly SkillLevel[] = [
  'basic',
  'advanced',
  'expert',
] as const;

export const SPELL_SCHOOLS: readonly SpellSchool[] = [
  'air',
  'earth',
  'fire',
  'water',
] as const;

export const SPELL_SCHOOL_META: Record<
  SpellSchool,
  { id: SpellSchool; label: string; color: string; skillId: SecondarySkillId }
> = {
  air: { id: 'air', label: 'Air Magic', color: '#7dd3fc', skillId: 'air_magic' },
  earth: { id: 'earth', label: 'Earth Magic', color: '#a3e635', skillId: 'earth_magic' },
  fire: { id: 'fire', label: 'Fire Magic', color: '#fb923c', skillId: 'fire_magic' },
  water: { id: 'water', label: 'Water Magic', color: '#38bdf8', skillId: 'water_magic' },
};

// -----------------------------------------------------------------------------
// Canonical Spell Tier Wisdom Requirements
// -----------------------------------------------------------------------------

export const SPELL_TIER_REQUIRED_WISDOM: Record<
  SpellTier,
  SecondarySkillLevel | null
> = {
  1: null,
  2: null,
  3: 'basic',
  4: 'advanced',
  5: 'expert',
};

const SKILL_LEVEL_RANK: Record<SecondarySkillLevel, number> = {
  basic: 1,
  advanced: 2,
  expert: 3,
};

export function getRequiredWisdomForSpell(
  tier: SpellTier
): SecondarySkillLevel | null {
  return SPELL_TIER_REQUIRED_WISDOM[tier];
}

export function formatWisdomRequirement(tier: SpellTier): string {
  const req = SPELL_TIER_REQUIRED_WISDOM[tier];
  if (req === null) return 'None (All Heroes)';
  if (req === 'basic') return 'Basic Wisdom';
  if (req === 'advanced') return 'Advanced Wisdom';
  return 'Expert Wisdom';
}

export function heroMeetsWisdomForSpell(
  hero: Pick<HeroState, 'secondarySkills'>,
  tier: SpellTier
): boolean {
  const req = SPELL_TIER_REQUIRED_WISDOM[tier];
  if (req === null) return true;
  const wisdom = hero.secondarySkills.find((s) => s.skillId === 'wisdom');
  if (!wisdom) return false;
  return SKILL_LEVEL_RANK[wisdom.level] >= SKILL_LEVEL_RANK[req];
}

export const ARTIFACT_SLOTS: readonly ArtifactSlot[] = [
  'helm',
  'cape',
  'neck',
  'weapon',
  'shield',
  'torso',
  'ring1',
  'ring2',
  'feet',
  'misc1',
  'misc2',
  'misc3',
  'misc4',
] as const;

export const ARTIFACT_SLOT_TO_TYPE: Record<ArtifactSlot, ArtifactSlotType> = {
  helm: 'helm',
  cape: 'cape',
  neck: 'neck',
  weapon: 'weapon',
  shield: 'shield',
  torso: 'torso',
  ring1: 'ring',
  ring2: 'ring',
  feet: 'feet',
  misc1: 'misc',
  misc2: 'misc',
  misc3: 'misc',
  misc4: 'misc',
};

export function createEmptyEquipment(): HeroEquipment {
  return {
    helm: null,
    cape: null,
    neck: null,
    weapon: null,
    shield: null,
    torso: null,
    ring1: null,
    ring2: null,
    feet: null,
    misc1: null,
    misc2: null,
    misc3: null,
    misc4: null,
  };
}

export function createDefaultWarMachines(): HeroWarMachines {
  return {
    ballista: false,
    firstAidTent: false,
    ammoCart: false,
    catapult: true,
  };
}

export function createDefaultTemporaryBonuses(): HeroTemporaryBonuses {
  return {
    moraleUntilNextBattle: 0,
    luckUntilNextBattle: 0,
    movementBonusThisWeek: 0,
    visitedStablesThisWeek: false,
    visitedFountainThisWeek: false,
  };
}

// -----------------------------------------------------------------------------
// Classic HoMM III Hero Experience Curve (Levels 1..30)
// -----------------------------------------------------------------------------

export const HERO_LEVEL_XP_THRESHOLDS: readonly number[] = [
  0, // Level 1
  1000, // Level 2
  2000, // Level 3
  3200, // Level 4
  4600, // Level 5
  6200, // Level 6
  8000, // Level 7
  10000, // Level 8
  12200, // Level 9
  14700, // Level 10
  17500, // Level 11
  20600, // Level 12
  24320, // Level 13
  28784, // Level 14
  34140, // Level 15
  40567, // Level 16
  48279, // Level 17
  57533, // Level 18
  68637, // Level 19
  81961, // Level 20
  97949, // Level 21
  117134, // Level 22
  140156, // Level 23
  167782, // Level 24
  200933, // Level 25
  240714, // Level 26
  288451, // Level 27
  345735, // Level 28
  414475, // Level 29
  496963, // Level 30
] as const;

export function getXpForLevel(level: number): number {
  if (level <= 1) return 0;
  if (level <= HERO_LEVEL_XP_THRESHOLDS.length) {
    return HERO_LEVEL_XP_THRESHOLDS[level - 1];
  }
  let xp = HERO_LEVEL_XP_THRESHOLDS[HERO_LEVEL_XP_THRESHOLDS.length - 1];
  let prev = HERO_LEVEL_XP_THRESHOLDS[HERO_LEVEL_XP_THRESHOLDS.length - 2];
  for (let l = HERO_LEVEL_XP_THRESHOLDS.length + 1; l <= level; l++) {
    const delta = Math.round((xp - prev) * 1.2);
    prev = xp;
    xp += delta;
  }
  return xp;
}

// -----------------------------------------------------------------------------
// Classic HoMM III Hall of Fame Score & Creature Ranks
// -----------------------------------------------------------------------------

export interface HallOfFameRank {
  minScore: number;
  title: string;
  creatureId: CreatureId;
}

/** Ordered highest-to-lowest so first matching minScore yields the rank. */
export const HALL_OF_FAME_RANKS: readonly HallOfFameRank[] = [
  { minScore: 460, title: 'Archangel', creatureId: 'archangel' },
  { minScore: 420, title: 'Black Dragon', creatureId: 'black_dragon' },
  { minScore: 380, title: 'Gold Dragon', creatureId: 'gold_dragon' },
  { minScore: 340, title: 'Ghost Dragon', creatureId: 'ghost_dragon' },
  { minScore: 300, title: 'Angel', creatureId: 'angel' },
  { minScore: 260, title: 'Champion', creatureId: 'champion' },
  { minScore: 230, title: 'Dread Knight', creatureId: 'dread_knight' },
  { minScore: 200, title: 'Cavalier', creatureId: 'cavalier' },
  { minScore: 175, title: 'Power Lich', creatureId: 'power_lich' },
  { minScore: 150, title: 'Zealot', creatureId: 'zealot' },
  { minScore: 125, title: 'Vampire Lord', creatureId: 'vampire_lord' },
  { minScore: 100, title: 'Crusader', creatureId: 'crusader' },
  { minScore: 80, title: 'Royal Griffin', creatureId: 'royal_griffin' },
  { minScore: 60, title: 'Marksman', creatureId: 'marksman' },
  { minScore: 40, title: 'Halberdier', creatureId: 'halberdier' },
  { minScore: 0, title: 'Skeleton', creatureId: 'skeleton' },
] as const;

/**
 * Classic HoMM III High Score formula:
 * baseScore = 200 - floor((days + 10) / (towns + 5)) + (allEnemiesDefeated ? 25 : 0) + (grailBuilt ? 25 : 0)
 * finalScore = round(max(1, baseScore) * difficulty.scoreMultiplier)
 */
export function calculateHallOfFameScore(params: {
  days: number;
  townsOwned: number;
  allEnemiesDefeated: boolean;
  grailBuilt: boolean;
  difficulty: DifficultyId;
}): { baseScore: number; finalScore: number; rank: HallOfFameRank } {
  const { days, townsOwned, allEnemiesDefeated, grailBuilt, difficulty } = params;
  const penalty = Math.floor((Math.max(1, days) + 10) / (Math.max(0, townsOwned) + 5));
  const rawBase =
    200 -
    penalty +
    (allEnemiesDefeated ? 25 : 0) +
    (grailBuilt ? 25 : 0);
  const baseScore = Math.max(1, rawBase);
  const mult = DIFFICULTY_CONFIGS[difficulty].scoreMultiplier;
  const finalScore = Math.max(1, Math.round(baseScore * mult));
  const rank =
    HALL_OF_FAME_RANKS.find((r) => finalScore >= r.minScore) ??
    HALL_OF_FAME_RANKS[HALL_OF_FAME_RANKS.length - 1];
  return { baseScore, finalScore, rank };
}

// -----------------------------------------------------------------------------
// Default Audio Settings
// -----------------------------------------------------------------------------

export const DEFAULT_AUDIO_SETTINGS: Readonly<AudioSettings> = {
  masterVolume: 0.75,
  musicVolume: 0.55,
  sfxVolume: 0.85,
  muted: false,
};

// -----------------------------------------------------------------------------
// RMG Map Elements & Scenery Density Slider
// -----------------------------------------------------------------------------

export const MAP_ELEMENT_DENSITY_MIN = 0.5;
export const MAP_ELEMENT_DENSITY_MAX = 1.5;
export const MAP_ELEMENT_DENSITY_DEFAULT = 1.0;
export const MAP_ELEMENT_DENSITY_STEP = 0.1;

export function getMapElementDensityMeta(value: number): {
  label: string;
  description: string;
} {
  if (value <= 0.65) {
    return {
      label: 'Sparse',
      description: 'Open sightlines with lighter groves, landmarks, and optional side stops.',
    };
  }
  if (value <= 0.85) {
    return {
      label: 'Balanced',
      description: 'Moderate scenery, winding valleys, and curated exploration pockets.',
    };
  }
  if (value <= 1.15) {
    return {
      label: 'Lush (Default)',
      description: 'Storybook groves, framed citadels, waterfalls, flora, and fair frontier sites.',
    };
  }
  if (value <= 1.35) {
    return {
      label: 'Storybook',
      description: 'Abundant ruins, ponds, scenic ridges, flora beds, and bonus points of interest.',
    };
  }
  return {
    label: 'Packed',
    description: 'Maximum fantasy diorama density with extra frontier vignettes and lush valleys.',
  };
}
