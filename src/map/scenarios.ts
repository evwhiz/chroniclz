// =============================================================================
// Curated Preselectable Scenarios (3 per Map Size: S / M / L / XL = 12 Total)
// =============================================================================

import type {
  AdventureMap,
  MapSizeId,
  NewGameConfig,
  RmgArchetypeId,
  TerrainType,
} from '../core';
import { ensureAllObjectsReachable } from './mapHelpers';
import { generateRandomMap } from './rmg';

export interface PresetScenarioMeta {
  id: string;
  name: string;
  mapSize: MapSizeId;
  archetype: RmgArchetypeId;
  fixedSeed: number;
  hasUnderground: boolean;
  recommendedPlayers: number;
  minPlayers: number;
  maxPlayers: number;
  tagline: string;
  description: string;
  accentBiomes: readonly TerrainType[];
  expansionBiome: TerrainType;
  centerBiome: TerrainType;
}

export const PRESET_SCENARIOS: readonly PresetScenarioMeta[] = [
  // --- Small (36×36) ---
  {
    id: 'small_emerald_crossroads',
    name: 'Emerald Crossroads',
    mapSize: 'small',
    archetype: 'crossroads',
    fixedSeed: 101201,
    hasUnderground: true,
    recommendedPlayers: 2,
    minPlayers: 2,
    maxPlayers: 3,
    tagline: 'Fast land duel over a fertile heartland',
    description:
      'Verdant plains and spruce ridges funnel rival armies onto cobblestone crossroads converging on a rich central sanctuary.',
    accentBiomes: ['grass', 'rough'],
    expansionBiome: 'grass',
    centerBiome: 'rough',
  },
  {
    id: 'small_shattered_isles',
    name: 'Shattered Isles',
    mapSize: 'small',
    archetype: 'archipelago',
    fixedSeed: 102307,
    hasUnderground: false,
    recommendedPlayers: 2,
    minPlayers: 2,
    maxPlayers: 3,
    tagline: 'Naval skirmishes across sunlit atolls',
    description:
      'Compact island realms separated by sparkling straits, rewarding swift shipyard launches, sea chests, and daring island landings.',
    accentBiomes: ['sand', 'water'],
    expansionBiome: 'sand',
    centerBiome: 'grass',
  },
  {
    id: 'small_twin_bastions',
    name: 'Twin Bastions',
    mapSize: 'small',
    archetype: 'twin_valleys',
    fixedSeed: 103409,
    hasUnderground: true,
    recommendedPlayers: 2,
    minPlayers: 2,
    maxPlayers: 3,
    tagline: 'Fortified mountain passes & deep tunnels',
    description:
      'Twin highland valleys divided by craggy peaks where chokepoint guards and underground flank tunnels decide the siege.',
    accentBiomes: ['snow', 'rough'],
    expansionBiome: 'snow',
    centerBiome: 'rough',
  },

  // --- Medium (72×72) ---
  {
    id: 'medium_crown_of_erathia',
    name: 'Crown of Erathia',
    mapSize: 'medium',
    archetype: 'open_plains',
    fixedSeed: 201511,
    hasUnderground: true,
    recommendedPlayers: 4,
    minPlayers: 2,
    maxPlayers: 6,
    tagline: 'Sweeping royal plains built for maneuver',
    description:
      'Wide sunlit meadows crisscrossed by ancient imperial highways, welcoming aggressive early scouting and multi-front campaigns.',
    accentBiomes: ['grass', 'dirt'],
    expansionBiome: 'grass',
    centerBiome: 'grass',
  },
  {
    id: 'medium_ring_of_storms',
    name: 'Ring of Storms',
    mapSize: 'medium',
    archetype: 'inner_sea',
    fixedSeed: 202613,
    hasUnderground: true,
    recommendedPlayers: 4,
    minPlayers: 2,
    maxPlayers: 6,
    tagline: 'Coastal empires circling a tempestuous sea',
    description:
      'Swamp-ringed coasts frame a treacherous inner sea dotted with whirlpools, shipyards, and treasure-laden barrier islands.',
    accentBiomes: ['swamp', 'sand'],
    expansionBiome: 'swamp',
    centerBiome: 'sand',
  },
  {
    id: 'medium_iron_divide',
    name: 'Iron Divide',
    mapSize: 'medium',
    archetype: 'twin_valleys',
    fixedSeed: 203719,
    hasUnderground: true,
    recommendedPlayers: 4,
    minPlayers: 2,
    maxPlayers: 6,
    tagline: 'High-stakes ridges & mineral-rich canyons',
    description:
      'Towering iron peaks carve the realm into defensible valleys connected by heavily guarded mountain gates and cavernous passages.',
    accentBiomes: ['rough', 'snow'],
    expansionBiome: 'rough',
    centerBiome: 'rough',
  },

  // --- Large (108×108) ---
  {
    id: 'large_seven_kingdoms',
    name: 'Seven Kingdoms',
    mapSize: 'large',
    archetype: 'crossroads',
    fixedSeed: 301823,
    hasUnderground: true,
    recommendedPlayers: 6,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Grand continental war for the central throne',
    description:
      'Sprawling border provinces radiate around a legendary central stronghold packed with Dragon Utopias, shrines, and ancient relics.',
    accentBiomes: ['grass', 'dirt'],
    expansionBiome: 'dirt',
    centerBiome: 'grass',
  },
  {
    id: 'large_archipelago_imperium',
    name: 'Archipelago Imperium',
    mapSize: 'large',
    archetype: 'archipelago',
    fixedSeed: 302929,
    hasUnderground: true,
    recommendedPlayers: 6,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Expansive maritime empire of sovereign isles',
    description:
      'Sovereign continents float amid open waters with rich outer treasure islands, bustling shipyards, and subterranean sea routes.',
    accentBiomes: ['sand', 'water'],
    expansionBiome: 'sand',
    centerBiome: 'grass',
  },
  {
    id: 'large_caverns_of_ash',
    name: 'Caverns of Ash',
    mapSize: 'large',
    archetype: 'twin_valleys',
    fixedSeed: 303131,
    hasUnderground: true,
    recommendedPlayers: 6,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Scorched highland passes over deep vaults',
    description:
      'Weathered badlands and narrow volcanic canyons shield vast underground halls brimming with rare ore, artifacts, and guarded treasures.',
    accentBiomes: ['rough', 'lava'],
    expansionBiome: 'rough',
    centerBiome: 'dirt',
  },

  // --- Extra Large (144×144) ---
  {
    id: 'xl_chronicles_of_eternity',
    name: 'Chronicles of Eternity',
    mapSize: 'xlarge',
    archetype: 'open_plains',
    fixedSeed: 401237,
    hasUnderground: true,
    recommendedPlayers: 8,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Epic all-out continent of grand armies',
    description:
      'A colossal patchwork of kingdoms linked by grand cobblestones, offering sweeping late-game clashes and endless exploration.',
    accentBiomes: ['grass', 'sand'],
    expansionBiome: 'grass',
    centerBiome: 'grass',
  },
  {
    id: 'xl_shattered_seas',
    name: 'Shattered Seas',
    mapSize: 'xlarge',
    archetype: 'inner_sea',
    fixedSeed: 402341,
    hasUnderground: true,
    recommendedPlayers: 8,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Northern fjords framing a vast inland ocean',
    description:
      'Glacial borderlands surround a monumental sea network where naval mastery, whirlpool ambushes, and island forts rule.',
    accentBiomes: ['snow', 'water'],
    expansionBiome: 'snow',
    centerBiome: 'sand',
  },
  {
    id: 'xl_dragons_abyss',
    name: "Dragon's Abyss",
    mapSize: 'xlarge',
    archetype: 'crossroads',
    fixedSeed: 403443,
    hasUnderground: true,
    recommendedPlayers: 8,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Mythic gauntlet to the deepest dragon vault',
    description:
      'A monumental land realm of ancient ruins, monster-guarded highways, and a perilous central basin harboring untold artifacts.',
    accentBiomes: ['rough', 'dirt'],
    expansionBiome: 'dirt',
    centerBiome: 'rough',
  },
] as const;

export function getScenariosForSize(size: MapSizeId): readonly PresetScenarioMeta[] {
  return PRESET_SCENARIOS.filter((s) => s.mapSize === size);
}

export function getScenarioById(id: string | undefined): PresetScenarioMeta | undefined {
  if (!id) return undefined;
  return PRESET_SCENARIOS.find((s) => s.id === id);
}

/**
 * Generates a curated preset scenario map using its fixed seed, archetype,
 * and biome overrides while honoring the player's factions, difficulty,
 * resource scarcity, and player count.
 */
export function createScenarioMap(config: NewGameConfig): AdventureMap {
  const scenario =
    getScenarioById(config.scenarioId) ??
    getScenariosForSize(config.mapSize)[0] ??
    PRESET_SCENARIOS[0];

  const scenarioConfig: NewGameConfig = {
    ...config,
    mapTemplate: 'preset_scenario',
    scenarioId: scenario.id,
    mapSize: scenario.mapSize,
    seed: scenario.fixedSeed,
    hasUnderground: config.hasUnderground ?? scenario.hasUnderground,
    rmgArchetype: scenario.archetype,
  };

  const map = generateRandomMap(scenarioConfig, {
    archetype: scenario.archetype,
    expansionBiome: scenario.expansionBiome,
    centerBiome: scenario.centerBiome,
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    mapTemplate: 'preset_scenario',
  });

  ensureAllObjectsReachable(map);
  return map;
}
