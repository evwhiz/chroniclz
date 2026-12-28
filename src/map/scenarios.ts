// =============================================================================
// Curated Preselectable Scenarios (5 per Map Size: S / M / L / XL = 20 Total)
// =============================================================================
// All scenarios support flexible player counts:
//   - Small (36×36): 2–4 Players
//   - Medium (72×72): 2–6 Players
//   - Large (108×108): 2–8 Players
//   - Extra Large (144×144): 2–8 Players

import type {
  AdventureMap,
  MapSizeId,
  NewGameConfig,
  RmgArchetypeId,
  TerrainType,
} from '../core';
import { ensureAllObjectsReachable } from './mapHelpers';
import { generateRandomMap } from './rmg';

export type MapDensityPreset = 'low' | 'medium' | 'high';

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
  loreBlurb: string;
  accentBiomes: readonly TerrainType[];
  expansionBiome: TerrainType;
  centerBiome: TerrainType;
  homeBiomeOverride?: TerrainType;
  riverDensity?: 'none' | MapDensityPreset;
  forestDensity?: MapDensityPreset;
  mountainDensity?: MapDensityPreset;
}

export const PRESET_SCENARIOS: readonly PresetScenarioMeta[] = [
  // ---------------------------------------------------------------------------
  // Small (36×36) — 2–4 Players (5 Curated Realms)
  // ---------------------------------------------------------------------------
  {
    id: 'small_emerald_crossroads',
    name: 'Emerald Crossroads',
    mapSize: 'small',
    archetype: 'crossroads',
    fixedSeed: 101201,
    hasUnderground: true,
    recommendedPlayers: 2,
    minPlayers: 2,
    maxPlayers: 4,
    tagline: 'Fast woodland duel over a fertile heartland',
    description:
      'Verdant plains and spruce ridges funnel rival armies onto cobblestone crossroads converging on a rich central sanctuary.',
    loreBlurb:
      'Where ancient trade roads intersect beneath mossy stone arches, petty barons once swore peace—now banners rise again over the crossroads sanctum.',
    accentBiomes: ['grass', 'rough'],
    expansionBiome: 'grass',
    centerBiome: 'rough',
    riverDensity: 'low',
    forestDensity: 'high',
    mountainDensity: 'medium',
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
    maxPlayers: 4,
    tagline: 'Naval skirmishes across sunlit atolls',
    description:
      'Compact island realms separated by reef-studded straits, rewarding swift shipyard launches, sea chests, and daring island landings.',
    loreBlurb:
      'Sundered by a forgotten tidal cataclysm, the amber reefs shelter buried vaults and beacon towers guiding swift war-galleons between rival shores.',
    accentBiomes: ['sand', 'water'],
    expansionBiome: 'sand',
    centerBiome: 'grass',
    riverDensity: 'none',
    forestDensity: 'medium',
    mountainDensity: 'low',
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
    maxPlayers: 4,
    tagline: 'Fortified mountain passes & deep tunnels',
    description:
      'Highland valleys divided by craggy alpine peaks where guarded passes and subterranean flank tunnels decide the siege.',
    loreBlurb:
      'Frost-capped ramparts seal each valley from sudden raids, forcing warlords to contest narrow iron gates or gamble in the glowing caverns below.',
    accentBiomes: ['snow', 'rough'],
    expansionBiome: 'snow',
    centerBiome: 'rough',
    riverDensity: 'low',
    forestDensity: 'medium',
    mountainDensity: 'high',
  },
  {
    id: 'small_whispering_fords',
    name: 'Whispering Fords',
    mapSize: 'small',
    archetype: 'riverlands',
    fixedSeed: 104513,
    hasUnderground: true,
    recommendedPlayers: 3,
    minPlayers: 2,
    maxPlayers: 4,
    tagline: 'Winding emerald rivers & contested stone bridges',
    description:
      'Silver brooks weave between dense timber groves, linking riverfront mills and bridgehead skirmishes across compact wooded glades.',
    loreBlurb:
      'Merchants tell of lantern-lit bridge tolls and enchanted springs nestled beside the murmuring reeds where forest rangers ambush careless riders.',
    accentBiomes: ['grass', 'water'],
    expansionBiome: 'grass',
    centerBiome: 'grass',
    homeBiomeOverride: 'grass',
    riverDensity: 'high',
    forestDensity: 'high',
    mountainDensity: 'low',
  },
  {
    id: 'small_cinder_basin',
    name: 'Cinder Basin',
    mapSize: 'small',
    archetype: 'volcanic_caldera',
    fixedSeed: 105619,
    hasUnderground: true,
    recommendedPlayers: 4,
    minPlayers: 2,
    maxPlayers: 4,
    tagline: 'Four-way melee inside an obsidian caldera',
    description:
      'Compact rim peaks encircle magma fissures, scorched craters, and stone spans leading into a relic-strewn volcanic crucible.',
    loreBlurb:
      'Smoke curls from cracked basalt beneath ancient bone cairns as four ambitious houses race to claim the furnace crown at the crater’s heart.',
    accentBiomes: ['lava', 'rough'],
    expansionBiome: 'lava',
    centerBiome: 'lava',
    riverDensity: 'medium',
    forestDensity: 'low',
    mountainDensity: 'high',
  },

  // ---------------------------------------------------------------------------
  // Medium (72×72) — 2–6 Players (5 Curated Realms)
  // ---------------------------------------------------------------------------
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
    tagline: 'Sweeping royal meadows framed by timber groves',
    description:
      'Sunlit rolling pastures crisscrossed by imperial highways, wayside taverns, and gentle streams welcoming multi-front campaigns.',
    loreBlurb:
      'Rich farmland, bustling stables, and storied inns knit together the heartland provinces—yet ruin-marked hills hide sleeping guardians.',
    accentBiomes: ['grass', 'dirt'],
    expansionBiome: 'grass',
    centerBiome: 'grass',
    riverDensity: 'medium',
    forestDensity: 'medium',
    mountainDensity: 'low',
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
      'Swamp-ringed coasts frame a treacherous inner sea dotted with reefs, whirlpools, shipyards, and treasure-laden barrier islands.',
    loreBlurb:
      'Lighthouses pierce the coastal squalls while fleets dart past jagged coral shelves toward the sunken relics crowning the central isle.',
    accentBiomes: ['swamp', 'sand'],
    expansionBiome: 'swamp',
    centerBiome: 'sand',
    riverDensity: 'low',
    forestDensity: 'medium',
    mountainDensity: 'medium',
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
    loreBlurb:
      'Fortified mining towns cling to granite walls where dwarven vaults and crystal veins ignite endless border wars across the passes.',
    accentBiomes: ['rough', 'snow'],
    expansionBiome: 'rough',
    centerBiome: 'rough',
    riverDensity: 'low',
    forestDensity: 'high',
    mountainDensity: 'high',
  },
  {
    id: 'medium_silver_reaches',
    name: 'Silver Reaches',
    mapSize: 'medium',
    archetype: 'riverlands',
    fixedSeed: 204823,
    hasUnderground: true,
    recommendedPlayers: 4,
    minPlayers: 2,
    maxPlayers: 6,
    tagline: 'Braided river valleys & bustling stone bridges',
    description:
      'Winding silver rivers cleave lush woodland valleys into verdant peninsulas stitched together by fortified stone spans and water mills.',
    loreBlurb:
      'Every bridgehead across the Reaches holds a toll, a tavern rumor, and a bloody memory from the War of the Three Currents.',
    accentBiomes: ['grass', 'water'],
    expansionBiome: 'grass',
    centerBiome: 'rough',
    riverDensity: 'high',
    forestDensity: 'high',
    mountainDensity: 'medium',
  },
  {
    id: 'medium_dread_fen',
    name: 'Dread Fen',
    mapSize: 'medium',
    archetype: 'frontier_marsh',
    fixedSeed: 205931,
    hasUnderground: true,
    recommendedPlayers: 6,
    minPlayers: 2,
    maxPlayers: 6,
    tagline: 'Misty bayous, sunken ruins & timber causeways',
    description:
      'Dark reed-choked wetlands laced with wooden bridges, ancient stone circles, witch covens, and bone-strewn border cairns.',
    loreBlurb:
      'Will-o’-the-wisps drift between rotten cypress roots while crumbling sanctuaries whisper forbidden spells to those who brave the bog.',
    accentBiomes: ['swamp', 'dirt'],
    expansionBiome: 'swamp',
    centerBiome: 'swamp',
    riverDensity: 'high',
    forestDensity: 'high',
    mountainDensity: 'low',
  },

  // ---------------------------------------------------------------------------
  // Large (108×108) — 2–8 Players (5 Curated Realms)
  // ---------------------------------------------------------------------------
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
      'Sprawling border provinces with wilderness strongholds radiate around a legendary central stronghold packed with Dragon Utopias and relics.',
    loreBlurb:
      'Imperial cobbles wind through dense royal forests and frontier garrisons where forgotten war-banners still flutter atop mossy ruins.',
    accentBiomes: ['grass', 'dirt'],
    expansionBiome: 'dirt',
    centerBiome: 'grass',
    riverDensity: 'medium',
    forestDensity: 'high',
    mountainDensity: 'medium',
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
      'Sovereign continents float amid open waters with rich outer treasure islands, coral reefs, shipyards, and subterranean sea routes.',
    loreBlurb:
      'From palm-lined coves to mist-veiled monoliths, admirals chart daring sea lanes to knit fragmented archipelagos into one crown.',
    accentBiomes: ['sand', 'water'],
    expansionBiome: 'sand',
    centerBiome: 'grass',
    riverDensity: 'none',
    forestDensity: 'medium',
    mountainDensity: 'medium',
  },
  {
    id: 'large_caverns_of_ash',
    name: 'Caverns of Ash',
    mapSize: 'large',
    archetype: 'volcanic_caldera',
    fixedSeed: 303131,
    hasUnderground: true,
    recommendedPlayers: 6,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Scorched volcanic highlands over glowing vaults',
    description:
      'Obsidian ridges and narrow magma-bridged canyons shield sprawling cavern halls brimming with rare crystals, stalagmites, and ancient hoards.',
    loreBlurb:
      'Beneath ash-darkened peaks, bioluminescent fungi illuminate colossal subterranean highways leading straight to the dragons’ fiery heart.',
    accentBiomes: ['rough', 'lava'],
    expansionBiome: 'lava',
    centerBiome: 'lava',
    riverDensity: 'medium',
    forestDensity: 'low',
    mountainDensity: 'high',
  },
  {
    id: 'large_vales_of_avlee',
    name: 'Vales of AvLee',
    mapSize: 'large',
    archetype: 'riverlands',
    fixedSeed: 304241,
    hasUnderground: true,
    recommendedPlayers: 6,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Ancient elven river vales & sacred groves',
    description:
      'Lush emerald watersheds thread between soaring spruce ridges, sacred standing-stone glades, wayside inns, and countless timber bridges.',
    loreBlurb:
      'Old AvLee guarded these emerald valleys with horn and bow; today every winding bend conceals forgotten shrines and roaring water wheels.',
    accentBiomes: ['grass', 'water'],
    expansionBiome: 'grass',
    centerBiome: 'grass',
    homeBiomeOverride: 'grass',
    riverDensity: 'high',
    forestDensity: 'high',
    mountainDensity: 'medium',
  },
  {
    id: 'large_frostspire_marches',
    name: 'Frostspire Marches',
    mapSize: 'large',
    archetype: 'twin_valleys',
    fixedSeed: 305353,
    hasUnderground: true,
    recommendedPlayers: 8,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Frozen alpine corridors & arcane mountain citadels',
    description:
      'Glacial pine valleys cut between towering snow peaks hide icy passes, observation towers, rune monoliths, and deep crystal mines.',
    loreBlurb:
      'Snow-shrouded passes echo with distant watchtower bells as rival columns march across frosted bridges toward the arcane heartland.',
    accentBiomes: ['snow', 'rough'],
    expansionBiome: 'snow',
    centerBiome: 'snow',
    homeBiomeOverride: 'snow',
    riverDensity: 'low',
    forestDensity: 'high',
    mountainDensity: 'high',
  },

  // ---------------------------------------------------------------------------
  // Extra Large (144×144) — 2–8 Players (5 Curated Realms)
  // ---------------------------------------------------------------------------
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
    tagline: 'Epic all-out continent of grand empires',
    description:
      'A colossal patchwork of kingdoms linked by grand cobblestones, scenic river valleys, wilderness keeps, and endless exploration.',
    loreBlurb:
      'Bards sing of an unbroken age when a single high king rode from the eastern meadows to the western fens in forty nights.',
    accentBiomes: ['grass', 'sand'],
    expansionBiome: 'grass',
    centerBiome: 'grass',
    riverDensity: 'medium',
    forestDensity: 'medium',
    mountainDensity: 'medium',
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
      'Glacial borderlands surround a monumental sea network where naval mastery, reef channels, whirlpool ambushes, and island forts rule.',
    loreBlurb:
      'Frozen harbors launch longships into twilight waters where forgotten barrier islands hoard treasures of the drowned kings.',
    accentBiomes: ['snow', 'water'],
    expansionBiome: 'snow',
    centerBiome: 'sand',
    riverDensity: 'low',
    forestDensity: 'medium',
    mountainDensity: 'medium',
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
      'A monumental land realm of ancient ruins, monster-guarded highways, frontier garrisons, and a perilous central basin harboring relics.',
    loreBlurb:
      'Every signpost points inward toward the scarred heart of the continent, where gilded ruins mask the oldest dragon roosts in the world.',
    accentBiomes: ['rough', 'dirt'],
    expansionBiome: 'dirt',
    centerBiome: 'rough',
    riverDensity: 'medium',
    forestDensity: 'high',
    mountainDensity: 'high',
  },
  {
    id: 'xl_mire_of_kings',
    name: 'Mire of Kings',
    mapSize: 'xlarge',
    archetype: 'frontier_marsh',
    fixedSeed: 404557,
    hasUnderground: true,
    recommendedPlayers: 8,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Colossal sunken realm of forgotten empires',
    description:
      'Vast misty swamplands braided with black rivers, rotting bridge causeways, ancient bone cairns, hidden strongholds, and eerie shrines.',
    loreBlurb:
      'Seven empires sank beneath these endless reeds; their shattered arches, crypts, and flooded highways await bold conquerors.',
    accentBiomes: ['swamp', 'dirt'],
    expansionBiome: 'swamp',
    centerBiome: 'rough',
    riverDensity: 'high',
    forestDensity: 'high',
    mountainDensity: 'low',
  },
  {
    id: 'xl_obsidian_crown',
    name: 'Obsidian Crown',
    mapSize: 'xlarge',
    archetype: 'volcanic_caldera',
    fixedSeed: 405661,
    hasUnderground: true,
    recommendedPlayers: 8,
    minPlayers: 2,
    maxPlayers: 8,
    tagline: 'Monumental volcanic empire of fire & stone',
    description:
      'Sprawling obsidian highlands and magma-crossed plains ring a titanic caldera packed with creature banks, forts, and subterranean vaults.',
    loreBlurb:
      'Forged in primordial fire, the colossal basalt ring demands iron nerves, fearless armies, and mastery of both surface ash and deep caverns.',
    accentBiomes: ['lava', 'rough'],
    expansionBiome: 'rough',
    centerBiome: 'lava',
    riverDensity: 'high',
    forestDensity: 'low',
    mountainDensity: 'high',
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
 * and biome/density overrides while honoring the player's factions, difficulty,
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
    homeBiomeOverride: scenario.homeBiomeOverride,
    riverDensity: scenario.riverDensity,
    forestDensity: scenario.forestDensity,
    mountainDensity: scenario.mountainDensity,
    mapElementDensity: config.mapElementDensity,
    loreBlurb: scenario.loreBlurb,
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    mapTemplate: 'preset_scenario',
  });

  ensureAllObjectsReachable(map);
  return map;
}
