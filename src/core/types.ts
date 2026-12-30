// =============================================================================
// Heroes of Might & Magic — Canonical TypeScript Contracts
// =============================================================================
// Owned by @architect. All modules (data, map, engine, renderer, ui, audio)
// import shared types from '@/core' or '@/core/types'.

import type {
  CustomBuildingSpecialEffect,
  CustomFactionBundle,
  CustomGrailBonusKind,
} from './customFaction';

// -----------------------------------------------------------------------------
// 1. Factions, Player Colors & Resources
// -----------------------------------------------------------------------------

export type CoreFactionId = 'castle' | 'necropolis' | 'rampart' | 'tower' | 'inferno';
export type CustomFactionId = `custom_${string}`;
export type FactionId = CoreFactionId | CustomFactionId;

export type FactionOrNeutral = FactionId | 'neutral';

export interface FactionMeta {
  id: FactionId;
  name: string;
  subtitle: string;
  alignment: 'Good' | 'Evil';
  nativeTerrain: TerrainType;
  accentHex: string;
  secondaryHex: string;
  grailBuildingName: string;
  grailBonusDescription: string;
  grailBonusKind?: CustomGrailBonusKind;
  resourceSiloResource: ResourceType;
  resourceSiloAmount: number;
  isCustom?: boolean;
  visualTemplate?: CoreFactionId;
  audioTheme?: CoreFactionId;
  description?: string;
  townNames?: string[];
}

export type PlayerColor =
  | 'red'
  | 'blue'
  | 'tan'
  | 'green'
  | 'orange'
  | 'purple'
  | 'teal'
  | 'pink';

export type ResourceType =
  | 'gold'
  | 'wood'
  | 'ore'
  | 'mercury'
  | 'sulfur'
  | 'crystal'
  | 'gems';

export type ResourceBundle = Record<ResourceType, number>;
export type PartialResourceBundle = Partial<ResourceBundle>;

// -----------------------------------------------------------------------------
// 2. Difficulties (Celestial Heavens AI) & Decoupled Resource Scarcity
// -----------------------------------------------------------------------------

export type DifficultyId =
  | 'imp'
  | 'intermediate'
  | 'intimidating'
  | 'insane'
  | 'impossible';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  classicRank: string;
  description: string;
  /** Classic HoMM III final score multiplier (0.8 / 1.0 / 1.3 / 1.6 / 2.0). */
  scoreMultiplier: number;
  /** Minimum days between AI town construction actions (lower = faster build). */
  aiBuildCadenceDays: number;
  /** Maximum active heroes AI will recruit simultaneously. */
  aiMaxHeroes: number;
  /** Daily bonus gold granted to AI players. */
  aiDailyGoldBonus: number;
  /** Daily bonus to each non-gold resource granted to AI players (fractional accumulated or per-week). */
  aiDailyWoodOreBonus: number;
  aiDailyRareResourceBonus: number;
  /** AI combat & expansion aggression (0.0 = cautious, 1.0 = fearless). */
  aiAggression: number;
  /** Fraction of obelisks (0..1) an AI visits before digging for the Grail. */
  aiGrailSearchThreshold: number;
  /** Multiplier applied to neutral stack guard strength. */
  neutralStrengthMultiplier: number;
}

export type ResourceScarcityId = 'abundant' | 'ample' | 'abysmal';

export interface ResourceScarcityConfig {
  id: ResourceScarcityId;
  label: string;
  description: string;
  /** Symmetric starting resources granted to every player (human & AI equally). */
  startingResources: ResourceBundle;
  /** Multiplier for adventure map resource pile density & amounts. */
  mapResourceDensity: number;
  /** Multiplier for treasure chest density & gold/XP rewards. */
  treasureDensity: number;
}

// -----------------------------------------------------------------------------
// 3. Adventure Map: Sizes, Layers, Terrain, Roads & Objects
// -----------------------------------------------------------------------------

export type MapSizeId = 'small' | 'medium' | 'large' | 'xlarge';

export interface MapSizeConfig {
  id: MapSizeId;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  recommendedPlayers: number;
}

/** 0 = Surface, 1 = Underground. */
export type MapLayer = 0 | 1;

export interface TilePos {
  x: number;
  y: number;
}

export interface MapCoord extends TilePos {
  layer: MapLayer;
}

export type TerrainType =
  | 'grass'
  | 'dirt'
  | 'sand'
  | 'snow'
  | 'swamp'
  | 'rough'
  | 'lava'
  | 'subterranean'
  | 'water'
  | 'rock';

export type RoadType = 'none' | 'dirt' | 'gravel' | 'cobblestone';

export type BorderGuardColor =
  | 'light_blue'
  | 'green'
  | 'red'
  | 'dark_blue'
  | 'brown'
  | 'purple'
  | 'white'
  | 'black';

export type FogState = 0 | 1 | 2; // 0 = unexplored shroud, 1 = explored fog, 2 = visible

export type MapTemplateId = 'starter_balanced' | 'random_generated' | 'preset_scenario';

export type RmgArchetypeId =
  | 'crossroads'
  | 'inner_sea'
  | 'archipelago'
  | 'twin_valleys'
  | 'open_plains'
  | 'riverlands'
  | 'volcanic_caldera'
  | 'frontier_marsh';

export type RmgArchetypeSelection = RmgArchetypeId | 'random';

export type MapObstacleKind =
  | 'mountain'
  | 'forest'
  | 'crater'
  | 'cavern_wall'
  | 'reef'
  | 'ruins'
  | 'standing_stones'
  | 'boulder'
  | 'cavern_fungi'
  | 'stalagmite'
  | 'bone_cairn'
  | 'waterfall_cliff'
  | 'ice_arch'
  | 'snow_ruins'
  | 'scenic_pond'
  | 'fallen_log'
  | 'ancient_statue'
  | 'ruined_wall'
  | 'desert_mesa'
  | 'ancient_oak'
  | 'crag_arch'
  | 'sunken_shrine';

export type MapDecorKind =
  | 'meadow_flora'
  | 'swamp_reeds'
  | 'snow_scrub'
  | 'lava_vent'
  | 'sand_scrub'
  | 'roadside_marker'
  | 'flowers_bed'
  | 'hedge_shrub'
  | 'snow_drift'
  | 'crystal_outcrop'
  | 'ancient_stones'
  | 'dead_stump'
  | 'battle_relic'
  | 'pine_sapling'
  | 'mushroom_ring'
  | 'pebble_cairn'
  | 'fallen_leaves'
  | 'cracked_earth';

export type MapBridgeKind = 'stone_h' | 'stone_v' | 'wood_h' | 'wood_v';

export type MapObjectType =
  | 'town'
  | 'mine'
  | 'dwelling'
  | 'neutral_stack'
  | 'resource_pile'
  | 'treasure_chest'
  | 'artifact'
  | 'shrine_1'
  | 'shrine_2'
  | 'shrine_3'
  | 'witch_hut'
  | 'learning_stone'
  | 'windmill'
  | 'water_wheel'
  | 'obelisk'
  | 'dragon_utopia'
  | 'creature_bank'
  | 'subterranean_gate'
  | 'shipyard'
  | 'whirlpool'
  | 'monolith_one_way_in'
  | 'monolith_one_way_out'
  | 'monolith_two_way'
  | 'keymaster_tent'
  | 'border_guard'
  | 'garrison'
  | 'tavern'
  | 'trading_post'
  | 'boat'
  | 'campfire'
  | 'magic_well'
  | 'stables'
  | 'temple'
  | 'fountain_of_youth'
  | 'arena'
  | 'mercenary_camp'
  | 'marletto_tower'
  | 'star_axis'
  | 'garden_of_revelation'
  | 'observation_tower'
  | 'lighthouse'
  | 'buoy'
  | 'flotsam'
  | 'sea_chest'
  | 'signpost'
  | 'grail_dig_site';

export type NeutralDisposition =
  | 'compliant'
  | 'friendly'
  | 'aggressive'
  | 'hostile'
  | 'savage';

export type CreatureBankType =
  | 'dragon_utopia'
  | 'griffin_conservatory'
  | 'crypt'
  | 'naga_bank'
  | 'dwarven_treasury';

export interface MapTile {
  x: number;
  y: number;
  layer: MapLayer;
  terrain: TerrainType;
  road: RoadType;
  passable: boolean;
  /** Decorative impassable obstacle variant (trees, mountains, cliffs, ruins) if any. */
  obstacleKind?: MapObstacleKind;
  /** Optional passable ground prop / biome flora rendered without blocking movement. */
  decorKind?: MapDecorKind;
  /** Optional walkable bridge spanning a river/channel beneath this road tile. */
  bridge?: MapBridgeKind;
  /** Reference to an AdventureObject.id anchored or occupying this tile. */
  objectId?: string;
  /** True if a hero has already dug for the Grail on this tile. */
  dug?: boolean;
  /** Zone index from RMG (useful for AI / balance verification). */
  zoneId?: number;
}

export interface AdventureObjectBase {
  id: string;
  type: MapObjectType;
  coord: MapCoord;
  name: string;
  /** Tiles occupied by multi-tile objects relative to coord (default [{x:0,y:0}]). */
  footprint?: TilePos[];
  /** Interactive entry tile (defaults to coord). */
  visitCoord?: MapCoord;
  /** Owner player ID if flaggable (mines, dwellings, garrisons, towns, lighthouses). */
  ownerId?: string | null;
  /** Hero IDs that have permanently visited this one-time object. */
  visitedByHeroIds?: string[];
  /** True if a weekly object (windmill, water wheel) has already been looted this week. */
  lootedThisWeek?: boolean;
  /** True if one-time consumable object has been picked up / cleared. */
  consumed?: boolean;
}

export interface AdventureObjectData {
  // Town
  townId?: string;
  // Mine / Resource Pile
  resourceType?: ResourceType;
  resourceAmount?: number;
  // Secondary campfire / chest rewards
  secondaryResourceType?: ResourceType;
  secondaryResourceAmount?: number;
  goldAmount?: number;
  xpAmount?: number;
  // Dwelling
  creatureId?: CreatureId;
  availableCount?: number;
  // Neutral Stack
  stackCount?: number;
  disposition?: NeutralDisposition;
  neverFlee?: boolean;
  // Artifact
  artifactId?: ArtifactId;
  // Shrine
  spellId?: SpellId;
  // Witch Hut
  skillId?: SecondarySkillId;
  // Obelisk
  obeliskIndex?: number;
  visitedByPlayerIds?: string[];
  // Creature Bank / Dragon Utopia
  bankType?: CreatureBankType;
  guardArmy?: Army;
  rewardGold?: number;
  rewardResources?: PartialResourceBundle;
  rewardArtifacts?: ArtifactId[];
  rewardCreatures?: ArmySlot;
  // Portals & Subterranean Gates
  targetCoord?: MapCoord;
  portalChannel?: number;
  // Keymaster & Border Guard
  keyColor?: BorderGuardColor;
  // Garrison
  garrisonArmy?: Army;
  antiMagic?: boolean;
  // Boat
  boatHeroId?: string | null;
  // Signpost
  message?: string;
}

export interface AdventureObject extends AdventureObjectBase {
  data: AdventureObjectData;
}

export interface GrailLocation {
  coord: MapCoord;
  found: boolean;
  foundByPlayerId?: string;
  builtInTownId?: string;
}

export interface AdventureMap {
  width: number;
  height: number;
  hasUnderground: boolean;
  seed: number;
  mapTemplate: MapTemplateId;
  scenarioId?: string;
  scenarioName?: string;
  rmgArchetype?: RmgArchetypeId;
  /** layers[0] = Surface tiles [y][x], layers[1] = Underground tiles [y][x]. */
  layers: [MapTile[][], MapTile[][]];
  objects: Record<string, AdventureObject>;
  grail: GrailLocation;
  totalObelisks: number;
}

// -----------------------------------------------------------------------------
// 4. Creatures (28 Castle/Necropolis + Neutral Dragon Utopia Guards)
// -----------------------------------------------------------------------------

export type CreatureTier = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type CastleCreatureId =
  | 'pikeman'
  | 'halberdier'
  | 'archer'
  | 'marksman'
  | 'griffin'
  | 'royal_griffin'
  | 'swordsman'
  | 'crusader'
  | 'monk'
  | 'zealot'
  | 'cavalier'
  | 'champion'
  | 'angel'
  | 'archangel';

export type NecropolisCreatureId =
  | 'skeleton'
  | 'skeleton_warrior'
  | 'walking_dead'
  | 'zombie'
  | 'wight'
  | 'wraith'
  | 'vampire'
  | 'vampire_lord'
  | 'lich'
  | 'power_lich'
  | 'black_knight'
  | 'dread_knight'
  | 'bone_dragon'
  | 'ghost_dragon';

export type RampartCreatureId =
  | 'centaur'
  | 'centaur_captain'
  | 'dwarf'
  | 'battle_dwarf'
  | 'wood_elf'
  | 'grand_elf'
  | 'pegasus'
  | 'silver_pegasus'
  | 'dendroid_guard'
  | 'dendroid_soldier'
  | 'unicorn'
  | 'war_unicorn'
  | 'green_dragon'
  | 'gold_dragon';

export type TowerCreatureId =
  | 'gremlin'
  | 'master_gremlin'
  | 'stone_gargoyle'
  | 'obsidian_gargoyle'
  | 'stone_golem'
  | 'iron_golem'
  | 'mage'
  | 'arch_mage'
  | 'genie'
  | 'master_genie'
  | 'naga'
  | 'naga_queen'
  | 'giant'
  | 'titan';

export type InfernoCreatureId =
  | 'imp'
  | 'familiar'
  | 'gog'
  | 'magog'
  | 'hell_hound'
  | 'cerberus'
  | 'demon'
  | 'horned_demon'
  | 'pit_fiend'
  | 'pit_lord'
  | 'efreeti'
  | 'efreet_sultan'
  | 'devil'
  | 'arch_devil';

export type NeutralCreatureId =
  | 'red_dragon'
  | 'black_dragon';

export type FactionCreatureId =
  | CastleCreatureId
  | NecropolisCreatureId
  | RampartCreatureId
  | TowerCreatureId
  | InfernoCreatureId;
export type CustomCreatureId = `custom_${string}`;
export type CreatureId = FactionCreatureId | NeutralCreatureId | CustomCreatureId;

export type CreatureAbilityId =
  | 'undead'
  | 'flying'
  | 'shooter'
  | 'no_melee_penalty'
  | 'no_obstacle_penalty'
  | 'no_retaliation'
  | 'extra_retaliation'
  | 'unlimited_retaliation'
  | 'double_strike'
  | 'double_shot'
  | 'jousting'
  | 'immune_to_jousting'
  | 'archangel_resurrect'
  | 'morale_aura'
  | 'negative_morale_aura'
  | 'hates_devils'
  | 'disease'
  | 'regenerate_top'
  | 'mana_drain'
  | 'life_drain'
  | 'death_cloud'
  | 'curse'
  | 'death_blow'
  | 'aging'
  | 'fear'
  | 'dragon_breath'
  | 'magic_immunity'
  | 'spell_immunity_1_3'
  | 'spell_immunity_1_4'
  | 'mind_immunity';

export interface CreatureDefinition {
  id: CreatureId;
  name: string;
  pluralName: string;
  faction: FactionOrNeutral;
  tier: CreatureTier;
  upgraded: boolean;
  baseCreatureId: CreatureId;
  upgradesTo?: CreatureId;
  /** 1 = single-hex creature, 2 = wide two-hex creature (Cavaliers, Dragons, etc.). */
  size: 1 | 2;
  attack: number;
  defense: number;
  minDamage: number;
  maxDamage: number;
  hp: number;
  speed: number;
  shots: number;
  weeklyGrowth: number;
  aiValue: number;
  fightValue: number;
  cost: PartialResourceBundle;
  abilities: CreatureAbilityId[];
  description: string;
}

export interface ArmySlot {
  creatureId: CreatureId;
  count: number;
}

/** Fixed-length 7-slot army representation (null = empty slot). */
export type Army = (ArmySlot | null)[];

// -----------------------------------------------------------------------------
// 5. Secondary Skills (All 28 Classic HoMM III Skills), Artifacts & Heroes
// -----------------------------------------------------------------------------

export type SecondarySkillId =
  | 'air_magic'
  | 'archery'
  | 'armorer'
  | 'artillery'
  | 'ballistics'
  | 'diplomacy'
  | 'eagle_eye'
  | 'earth_magic'
  | 'estates'
  | 'fire_magic'
  | 'first_aid'
  | 'intelligence'
  | 'leadership'
  | 'learning'
  | 'logistics'
  | 'luck'
  | 'mysticism'
  | 'navigation'
  | 'necromancy'
  | 'offense'
  | 'pathfinding'
  | 'resistance'
  | 'scholar'
  | 'scouting'
  | 'sorcery'
  | 'tactics'
  | 'water_magic'
  | 'wisdom';

export type SkillLevel = 'basic' | 'advanced' | 'expert';
export type SecondarySkillLevel = SkillLevel;
export type SkillMastery = 'none' | SkillLevel;

export interface SecondarySkillDefinition {
  id: SecondarySkillId;
  name: string;
  descriptions: Record<SkillLevel, string>;
  values: Record<SkillLevel, number>;
}

export interface HeroSecondarySkill {
  skillId: SecondarySkillId;
  level: SkillLevel;
}

export type ArtifactSlot =
  | 'helm'
  | 'cape'
  | 'neck'
  | 'weapon'
  | 'shield'
  | 'torso'
  | 'ring1'
  | 'ring2'
  | 'feet'
  | 'misc1'
  | 'misc2'
  | 'misc3'
  | 'misc4';

export type ArtifactSlotType =
  | 'helm'
  | 'cape'
  | 'neck'
  | 'weapon'
  | 'shield'
  | 'torso'
  | 'ring'
  | 'feet'
  | 'misc';

export type ArtifactRarity = 'treasure' | 'minor' | 'major' | 'relic';

export type ArtifactId = string;

export interface ArtifactEffect {
  kind:
    | 'primary_stat'
    | 'morale'
    | 'luck'
    | 'speed'
    | 'movement'
    | 'sea_movement'
    | 'mana_regen'
    | 'spell_duration'
    | 'spell_power_pct'
    | 'necromancy_pct'
    | 'magic_resistance_pct'
    | 'daily_resource'
    | 'grant_all_spells_school'
    | 'grant_spell'
    | 'archer_damage_pct'
    | 'no_range_penalty'
    | 'prevent_morale_penalty'
    | 'shackles_of_war';
  stat?: keyof PrimaryStats;
  resource?: ResourceType;
  school?: SpellSchool;
  spellId?: SpellId;
  value: number;
}

export interface ArtifactDefinition {
  id: ArtifactId;
  name: string;
  slotType: ArtifactSlotType;
  rarity: ArtifactRarity;
  cost: number;
  description: string;
  effects: ArtifactEffect[];
}

export type HeroEquipment = Record<ArtifactSlot, ArtifactId | null>;

export type WarMachineType =
  | 'ballista'
  | 'first_aid_tent'
  | 'ammo_cart'
  | 'catapult';

export interface HeroWarMachines {
  ballista: boolean;
  firstAidTent: boolean;
  ammoCart: boolean;
  catapult: boolean;
}

export type HeroClassId =
  | 'knight'
  | 'cleric'
  | 'death_knight'
  | 'necromancer'
  | 'ranger'
  | 'druid'
  | 'alchemist'
  | 'wizard'
  | 'demoniac'
  | 'heretic';

export type HeroTemplateId =
  // Castle
  | 'orrin'
  | 'valeska'
  | 'edric'
  | 'sylvia'
  | 'lord_haart'
  | 'sorsha'
  | 'christian'
  | 'adela'
  // Necropolis
  | 'straker'
  | 'vokial'
  | 'moandor'
  | 'charna'
  | 'tamika'
  | 'isra'
  | 'clavius'
  | 'sandro'
  // Rampart
  | 'mephala'
  | 'ivor'
  | 'kyrre'
  | 'ufretin'
  | 'ryland'
  | 'gem'
  | 'elleshar'
  | 'coronius'
  | 'uland'
  // Tower
  | 'fafner'
  | 'neela'
  | 'josephine'
  | 'torosar'
  | 'solmyr'
  | 'theodorus'
  | 'astral'
  | 'cyra'
  // Inferno
  | 'calh'
  | 'fiona'
  | 'marius'
  | 'rashka'
  | 'xarfax'
  | 'zyidar'
  | 'ayden'
  | 'ash';

export interface PrimaryStats {
  attack: number;
  defense: number;
  power: number;
  knowledge: number;
}

export interface HeroSpecialty {
  kind: 'creature' | 'spell' | 'skill' | 'resource' | 'speed' | 'stats';
  targetId?: string;
  label: string;
  description: string;
  flatBonus?: number;
  perLevelBonus?: number;
}

export interface HeroTemplate {
  id: HeroTemplateId | string;
  name: string;
  title: string;
  faction: FactionId;
  heroClass: HeroClassId;
  heroClassLabel?: string;
  biography: string;
  startingStats: PrimaryStats;
  startingSkills: HeroSecondarySkill[];
  startingSpells: SpellId[];
  startingArmy: ArmySlot[];
  startingWarMachines?: Partial<HeroWarMachines>;
  specialty: HeroSpecialty;
  portraitPalette: [string, string, string];
}

export interface HeroTemporaryBonuses {
  moraleUntilNextBattle: number;
  luckUntilNextBattle: number;
  movementBonusThisWeek: number;
  visitedStablesThisWeek: boolean;
  visitedFountainThisWeek: boolean;
  /** Active adventure spell buffs for the current day. */
  flyActiveToday?: boolean;
  waterWalkActiveToday?: boolean;
  visionsActiveToday?: boolean;
  disguiseActiveToday?: boolean;
  dimensionDoorCastsToday?: number;
}

export interface LevelUpChoice {
  heroId: string;
  newLevel: number;
  primaryStatIncreased: keyof PrimaryStats;
  skillOptions: Array<{
    skillId: SecondarySkillId;
    nextLevel: SkillLevel;
  }>;
}

export interface HeroState {
  id: string;
  templateId: string;
  name: string;
  title: string;
  faction: FactionId;
  heroClass: HeroClassId;
  heroClassLabel?: string;
  ownerId: string;
  level: number;
  xp: number;
  stats: PrimaryStats;
  mana: number;
  maxMana: number;
  movement: number;
  maxMovement: number;
  coord: MapCoord;
  facing: 'left' | 'right';
  army: Army;
  secondarySkills: HeroSecondarySkill[];
  hasSpellbook: boolean;
  spellbook: SpellId[];
  equipment: HeroEquipment;
  backpack: ArtifactId[];
  warMachines: HeroWarMachines;
  specialty: HeroSpecialty;
  inBoat: boolean;
  boatObjectId?: string;
  garrisonedTownId: string | null;
  visitingTownId: string | null;
  alive: boolean;
  temporaryBonuses: HeroTemporaryBonuses;
  /** Active plotted movement path on the adventure map. */
  plannedPath?: MapCoord[];
  /** Pending level-up choices waiting for player selection. */
  pendingLevelUps?: LevelUpChoice[];
  /** Hero's recent tile coordinates for the mystical translucent "riding fog" trail. */
  recentTrail?: MapCoord[];
  /** Once-per-hero town special buildings visited (e.g. Wall of Knowledge, Order of Fire). */
  visitedTownSpecials?: string[];
}

// -----------------------------------------------------------------------------
// 6. Spells (4 Schools, Tiers 1-5, Combat & Adventure Spells)
// -----------------------------------------------------------------------------

export type SpellSchool = 'air' | 'earth' | 'fire' | 'water';
export type SpellTier = 1 | 2 | 3 | 4 | 5;
export type SpellContext = 'combat' | 'adventure';

export type SpellTargetType =
  | 'single_enemy'
  | 'single_ally'
  | 'all_enemies'
  | 'all_allies'
  | 'all_units'
  | 'hex_area_1'
  | 'hex_area_2'
  | 'empty_hex'
  | 'dead_ally'
  | 'obstacle'
  | 'self'
  | 'map_tile'
  | 'town';

export type CoreSpellId =
  // Air Magic (14)
  | 'haste'
  | 'magic_arrow'
  | 'view_air'
  | 'disguise'
  | 'disrupting_ray'
  | 'fortune'
  | 'lightning_bolt'
  | 'precision'
  | 'air_shield'
  | 'destroy_undead'
  | 'chain_lightning'
  | 'counterstrike'
  | 'dimension_door'
  | 'fly'
  // Earth Magic (16)
  | 'shield'
  | 'slow'
  | 'stone_skin'
  | 'view_earth'
  | 'death_ripple'
  | 'quicksand'
  | 'visions'
  | 'animate_dead'
  | 'anti_magic'
  | 'earthquake'
  | 'force_field'
  | 'meteor_shower'
  | 'resurrection'
  | 'sorrow'
  | 'town_portal'
  | 'implosion'
  // Fire Magic (13)
  | 'bloodlust'
  | 'curse'
  | 'blind'
  | 'fire_wall'
  | 'fireball'
  | 'land_mine'
  | 'misfortune'
  | 'armageddon'
  | 'berserk'
  | 'fire_shield'
  | 'frenzy'
  | 'inferno'
  | 'slayer'
  // Water Magic (15)
  | 'bless'
  | 'cure'
  | 'dispel'
  | 'summon_boat'
  | 'ice_bolt'
  | 'remove_obstacle'
  | 'scuttle_boat'
  | 'weakness'
  | 'forgetfulness'
  | 'frost_ring'
  | 'mirth'
  | 'teleport'
  | 'clone'
  | 'prayer'
  | 'water_walk';

export type CustomSpellId = `custom_spell_${string}`;
export type SpellId = CoreSpellId | CustomSpellId;

export interface SpellLevelScaling {
  manaCost: number;
  /** Damage or effect base constant (before spell power * powerMultiplier). */
  baseValue: number;
  /** Multiplier applied to hero's Spell Power. */
  powerMultiplier: number;
  /** Duration in combat rounds (if undefined, defaults to hero Spell Power). */
  durationRounds?: number;
  /** Hex radius for AoE spells. */
  aoeRadius?: number;
  /** When true, upgrades single-target spell to affect all allies/enemies. */
  massTarget?: boolean;
  description: string;
}

export interface SpellDefinition {
  id: SpellId;
  name: string;
  school: SpellSchool;
  tier: SpellTier;
  context: SpellContext;
  targetType: SpellTargetType;
  /** Concise overview description of the spell's effect. */
  description: string;
  scaling: Record<SkillMastery, SpellLevelScaling>;
  isDamageSpell?: boolean;
  isMindSpell?: boolean;
  affectsUndead?: boolean;
  onlyUndead?: boolean;
  statusEffect?: StatusEffectType;
  /** Optional custom-spell VFX color hex (used in combat bursts). */
  vfxColorHex?: string;
  /** Optional faction affinity (prioritized in that faction's Mage Guild). */
  factionAffinity?: FactionId;
  /** If true, restores HP to living allied stack(s) and removes negative statuses at Advanced/Expert. */
  healAmount?: boolean;
  /** If true, resurrects fallen living allied stacks (like Resurrection). */
  resurrectLiving?: boolean;
  /** If true, resurrects fallen undead allied stacks (like Animate Dead). */
  resurrectUndead?: boolean;
  /** Optional chain-lightning bounce count with 50% falloff per jump. */
  chainBounces?: number;
  /** If true, damages the 6 adjacent ring hexes around targetHex (excludes centerHex). */
  ringAoe?: boolean;
  /** Optional core spell ID whose exact engine mechanics this custom spell mimics. */
  mimicSpellId?: CoreSpellId;
}

// -----------------------------------------------------------------------------
// 7. Towns & Buildings (Castle & Necropolis)
// -----------------------------------------------------------------------------

export type CommonBuildingId =
  | 'village_hall'
  | 'town_hall'
  | 'city_hall'
  | 'capitol'
  | 'fort'
  | 'citadel'
  | 'castle'
  | 'tavern'
  | 'marketplace'
  | 'resource_silo'
  | 'blacksmith'
  | 'shipyard'
  | 'mage_guild_1'
  | 'mage_guild_2'
  | 'mage_guild_3'
  | 'mage_guild_4'
  | 'mage_guild_5'
  | 'grail_building'
  | 'dwelling_1'
  | 'dwelling_1_upg'
  | 'dwelling_2'
  | 'dwelling_2_upg'
  | 'dwelling_3'
  | 'dwelling_3_upg'
  | 'dwelling_4'
  | 'dwelling_4_upg'
  | 'dwelling_5'
  | 'dwelling_5_upg'
  | 'dwelling_6'
  | 'dwelling_6_upg'
  | 'dwelling_7'
  | 'dwelling_7_upg';

export type CastleSpecialBuildingId =
  | 'lighthouse'
  | 'stables'
  | 'griffin_bastion'
  | 'brotherhood_of_the_sword';

export type NecropolisSpecialBuildingId =
  | 'cover_of_darkness'
  | 'necromancy_amplifier'
  | 'skeleton_transformer'
  | 'unearthed_graves';

export type RampartSpecialBuildingId =
  | 'mystic_pond'
  | 'fountain_of_fortune'
  | 'treasury';

export type TowerSpecialBuildingId =
  | 'artifact_merchants'
  | 'library'
  | 'wall_of_knowledge'
  | 'lookout_tower';

export type InfernoSpecialBuildingId =
  | 'birthing_pools'
  | 'brimstone_stormclouds'
  | 'castle_gate'
  | 'order_of_fire'
  | 'cages';

export type CustomSpecialBuildingId = `custom_bldg_${string}`;

export type BuildingId =
  | CommonBuildingId
  | CastleSpecialBuildingId
  | NecropolisSpecialBuildingId
  | RampartSpecialBuildingId
  | TowerSpecialBuildingId
  | InfernoSpecialBuildingId
  | CustomSpecialBuildingId;

export type BuildingCategory =
  | 'hall'
  | 'fortification'
  | 'mage_guild'
  | 'economy'
  | 'special'
  | 'dwelling'
  | 'grail';

export interface BuildingDefinition {
  id: BuildingId;
  name: string;
  faction: FactionId | 'common';
  category: BuildingCategory;
  description: string;
  cost: PartialResourceBundle;
  prerequisites: BuildingId[];
  /** Dwelling tier (1..7) if this building unlocks/upgrades creature recruitment. */
  dwellingTier?: CreatureTier;
  upgradedDwelling?: boolean;
  creatureId?: CreatureId;
  /** Extra weekly growth granted to a specific creature (e.g. Griffin Bastion, Unearthed Graves). */
  weeklyGrowthBonus?: {
    creatureId: CreatureId;
    amount: number;
  };
  dailyGoldIncome?: number;
  dailyResourceIncome?: PartialResourceBundle;
  /** Generic engine hook for custom faction special buildings. */
  specialEffect?: CustomBuildingSpecialEffect;
}

export interface TownState {
  id: string;
  name: string;
  faction: FactionId;
  ownerId: string | null;
  coord: MapCoord;
  buildings: BuildingId[];
  builtToday: boolean;
  /** Spells per Mage Guild level (index 0 = L1, up to index 4 = L5). */
  mageGuildSpells: SpellId[][];
  /** Creatures currently available to recruit this week. */
  availableCreatures: Partial<Record<CreatureId, number>>;
  garrisonArmy: Army;
  garrisonHeroId: string | null;
  visitingHeroId: string | null;
  /** True if adjacent to water so Shipyard can be built and boats launched. */
  hasWaterAccess: boolean;
  /** Water tile coordinate where constructed boats spawn. */
  shipyardSpawnCoord?: MapCoord;
  hasGrail: boolean;
  /** Up to 2 recruitable hero template IDs currently in this town's tavern. */
  tavernHeroTemplateIds: string[];
}

// -----------------------------------------------------------------------------
// 8. Tactical Combat (15x11 Hex Grid + Castle Sieges)
// -----------------------------------------------------------------------------

export interface HexCoord {
  /** 0..14 (15 columns). */
  col: number;
  /** 0..10 (11 rows). */
  row: number;
}

export type CombatSide = 'attacker' | 'defender';

export type StatusEffectType =
  | 'haste'
  | 'slow'
  | 'bless'
  | 'curse'
  | 'shield'
  | 'air_shield'
  | 'stone_skin'
  | 'bloodlust'
  | 'precision'
  | 'prayer'
  | 'mirth'
  | 'fortune'
  | 'misfortune'
  | 'sorrow'
  | 'weakness'
  | 'blind'
  | 'berserk'
  | 'frenzy'
  | 'counterstrike'
  | 'anti_magic'
  | 'forgetfulness'
  | 'fire_shield'
  | 'disrupting_ray'
  | 'slayer'
  | 'aging'
  | 'disease'
  | 'defending';

export interface ActiveStatusEffect {
  type: StatusEffectType;
  remainingRounds: number;
  power: number;
  mastery: SkillMastery;
  sourceSpellId?: SpellId;
  /** Optional bonus magnitude from a casting hero's spell specialty. */
  specialtyBonus?: number;
}

export interface CombatUnit {
  id: string;
  side: CombatSide;
  slotIndex: number;
  creatureId: CreatureId;
  initialCount: number;
  count: number;
  /** Remaining HP of the top creature in the stack. */
  currentHp: number;
  maxHp: number;
  /** Head hex position (always valid). */
  hex: HexCoord;
  /** Tail hex for 2-hex creatures (behind head based on facing). */
  tailHex?: HexCoord;
  facing: 'right' | 'left';
  shotsRemaining: number;
  retaliationsRemaining: number;
  maxRetaliations: number;
  hasActedThisRound: boolean;
  hasWaitedThisRound: boolean;
  isDefending: boolean;
  isClone?: boolean;
  isSummoned?: boolean;
  /** Units raised by unskilled Resurrection that vanish when combat ends. */
  tempResurrectedCount?: number;
  /** Archangel once-per-battle resurrection tracking. */
  resurrectionUsed?: boolean;
  statusEffects: ActiveStatusEffect[];
  attackBonus: number;
  defenseBonus: number;
  speedBonus: number;
  moraleBonus: number;
  luckBonus: number;
}

export type WallSectionId =
  | 'upper_wall'
  | 'upper_mid_wall'
  | 'gate'
  | 'lower_mid_wall'
  | 'lower_wall';

export interface WallSectionState {
  id: WallSectionId;
  hex: HexCoord;
  hp: number;
  maxHp: number;
  state: 'intact' | 'damaged' | 'destroyed';
}

export interface ArrowTowerState {
  id: 'keep' | 'upper_tower' | 'lower_tower';
  hex: HexCoord;
  hp: number;
  maxHp: number;
  alive: boolean;
  minDamage: number;
  maxDamage: number;
}

export interface SiegeState {
  fortificationLevel: 'fort' | 'citadel' | 'castle';
  townFaction: FactionId;
  walls: Record<WallSectionId, WallSectionState>;
  hasMoat: boolean;
  moatHexes: HexCoord[];
  moatDamage: number;
  drawbridgeOpen: boolean;
  arrowTowers: ArrowTowerState[];
  catapultAlive: boolean;
  catapultHp: number;
  catapultShotsPerRound: number;
}

export interface CombatObstacle {
  id: string;
  kind: 'rock' | 'tree' | 'quicksand' | 'land_mine' | 'force_field' | 'fire_wall';
  hexes: HexCoord[];
  blocksMovement: boolean;
  blocksLineOfSight?: boolean;
  ownerSide?: CombatSide;
  remainingRounds?: number;
  damage?: number;
}

export interface CombatLogEntry {
  id: string;
  round: number;
  text: string;
  kind: 'attack' | 'spell' | 'morale' | 'luck' | 'ability' | 'siege' | 'system';
}

export interface CombatOutcome {
  winner: CombatSide | 'draw';
  reason: 'victory' | 'retreat' | 'surrender';
  attackerLosses: ArmySlot[];
  defenderLosses: ArmySlot[];
  attackerSurviving?: ArmySlot[];
  defenderSurviving?: ArmySlot[];
  attackerXpGained: number;
  defenderXpGained: number;
  attackerEffectiveXpGained?: number;
  defenderEffectiveXpGained?: number;
  attackerLeveledUp?: boolean;
  attackerLevelBefore?: number;
  attackerLevelAfter?: number;
  defenderLeveledUp?: boolean;
  defenderLevelBefore?: number;
  defenderLevelAfter?: number;
  raisedUndead?: ArmySlot;
  ransomPaid?: number;
  artifactsCaptured: ArtifactId[];
  lootedResources?: PartialResourceBundle;
  lootedCreatures?: ArmySlot;
}

export interface CombatState {
  id: string;
  terrain: TerrainType;
  round: number;
  phase: 'tactics' | 'active' | 'ended';
  attackerPlayerId: string;
  defenderPlayerId: string | null;
  attackerHeroId: string | null;
  defenderHeroId: string | null;
  townId?: string;
  neutralObjectId?: string;
  units: CombatUnit[];
  /** Ordered list of CombatUnit.id for the current round. */
  turnOrder: string[];
  activeUnitId: string | null;
  attackerCastThisRound: boolean;
  defenderCastThisRound: boolean;
  obstacles: CombatObstacle[];
  siege: SiegeState | null;
  autoCombat: boolean;
  /** Per-side auto-combat overrides for live PvP battles. */
  attackerAutoCombat?: boolean;
  defenderAutoCombat?: boolean;
  log: CombatLogEntry[];
  outcome: CombatOutcome | null;
  surrenderCost?: number;
  /** Distinct spells cast by each side during battle (for Eagle Eye learning). */
  castSpellsBySide?: { attacker: SpellId[]; defender: SpellId[] };
}

export interface CombatAction {
  type:
    | 'move'
    | 'melee_attack'
    | 'ranged_attack'
    | 'cast_spell'
    | 'wait'
    | 'defend'
    | 'archangel_resurrect'
    | 'retreat'
    | 'surrender'
    | 'toggle_auto_combat';
  unitId?: string;
  targetHex?: HexCoord;
  /** For melee attacks, the hex the attacker moves to before striking. */
  attackFromHex?: HexCoord;
  targetUnitId?: string;
  spellId?: SpellId;
  /** Side issuing toggle_auto_combat in PvP battles. */
  actorSide?: CombatSide;
}

// -----------------------------------------------------------------------------
// 9. Players, Calendar, GameState, Config, Persistence & Hall of Fame
// -----------------------------------------------------------------------------

export type PlayerType = 'human' | 'ai';
export type AiPersona = 'warrior' | 'builder' | 'explorer';

export interface PlayerState {
  id: string;
  name: string;
  color: PlayerColor;
  faction: FactionId;
  type: PlayerType;
  team: number;
  resources: ResourceBundle;
  heroIds: string[];
  townIds: string[];
  mineIds: string[];
  visitedKeymasterColors: BorderGuardColor[];
  obelisksVisited: number;
  /** Flat row-major FogState array (length = width * height) for surface (0) and underground (1). */
  visibility: [FogState[], FogState[]];
  eliminated: boolean;
  /** Classic HoMM III 7-day countdown when a player owns zero towns. */
  daysWithoutTown: number;
  aiPersona?: AiPersona;
}

export interface GameDate {
  /** Day of week: 1..7. */
  day: number;
  /** Week of month: 1..4. */
  week: number;
  /** Month: 1..N. */
  month: number;
  /** Total elapsed days (starts at 1). */
  totalDays: number;
}

export interface NewGamePlayerConfig {
  name: string;
  color: PlayerColor;
  faction: FactionId;
  type: PlayerType;
  team: number;
  startingHeroTemplateId?: string;
}

export interface NewGameConfig {
  mapTemplate: MapTemplateId;
  scenarioId?: string;
  rmgArchetype?: RmgArchetypeSelection;
  mapSize: MapSizeId;
  hasUnderground: boolean;
  seed: number;
  difficulty: DifficultyId;
  resourceScarcity: ResourceScarcityId;
  /** Optional RMG world richness & scenery slider (0.5..1.5, default 1.0). */
  mapElementDensity?: number;
  grailVictoryEnabled: boolean;
  /** Optional per-turn timer in seconds (0 or undefined = unlimited). */
  turnTimerSeconds?: number;
  /** Embedded custom faction bundles required for this game. */
  customFactions?: CustomFactionBundle[];
  players: NewGamePlayerConfig[];
}

export type GameScreen =
  | 'main_menu'
  | 'new_game'
  | 'adventure'
  | 'town'
  | 'combat'
  | 'hall_of_fame'
  | 'faction_builder';

export type TurnPhase =
  | 'player_turn'
  | 'ai_turn'
  | 'hotseat_handoff'
  | 'game_over';

export interface GameLogEntry {
  id: string;
  day: number;
  playerId?: string;
  text: string;
  kind: 'info' | 'resource' | 'combat' | 'town' | 'hero' | 'quest' | 'warning';
}

export interface WeekEvent {
  name: string;
  description: string;
  bonusCreatureId?: CreatureId;
  bonusGrowth?: number;
  isPlague?: boolean;
}

export interface GameVictoryState {
  winnerPlayerId: string;
  winnerName: string;
  winnerFaction: FactionId;
  reason: 'conquest' | 'grail';
  baseScore: number;
  finalScore: number;
  rankCreatureId: CreatureId;
  rankTitle: string;
  totalDays: number;
}

export interface AiTurnStep {
  kind: 'move' | 'capture_mine' | 'capture_town' | 'combat_human' | 'build' | 'hire';
  playerId: string;
  heroId?: string;
  heroName?: string;
  path?: MapCoord[];
  coord?: MapCoord;
  layer?: MapLayer;
  summary: string;
  visibleToHuman: boolean;
  /** Exact non-eliminated human player IDs allowed to see this step. */
  visibleToPlayerIds?: string[];
}

export interface GameState {
  schemaVersion: number;
  id: string;
  config: NewGameConfig;
  date: GameDate;
  currentPlayerIndex: number;
  turnPhase: TurnPhase;
  players: PlayerState[];
  map: AdventureMap;
  heroes: Record<string, HeroState>;
  towns: Record<string, TownState>;
  /** Unrecruited hero template IDs remaining in the global pool. */
  heroPoolTemplateIds: string[];
  /** Preserved HeroState snapshots for retreated heroes (keyed by templateId) ready for Tavern re-hire. */
  retreatedHeroes?: Record<string, HeroState>;
  activeHeroId: string | null;
  activeTownId: string | null;
  combat: CombatState | null;
  victory: GameVictoryState | null;
  currentWeekEvent: WeekEvent;
  eventLog: GameLogEntry[];
  /** Deterministic PRNG state for reproducible saves & combat/map rolls. */
  rngState: number;
  /** Embedded custom faction bundles so saved games remain self-contained. */
  customFactions?: CustomFactionBundle[];
}

export interface SaveSlotPlayerSummary {
  id: string;
  name: string;
  color: PlayerColor;
  faction: FactionId;
  type: PlayerType;
  team: number;
  eliminated: boolean;
}

export interface SaveSlotMeta {
  id: string;
  name: string;
  savedAt: string;
  mapTemplate: MapTemplateId;
  mapSize: MapSizeId;
  difficulty: DifficultyId;
  resourceScarcity: ResourceScarcityId;
  date: GameDate;
  currentPlayerName: string;
  currentPlayerFaction: FactionId;
  currentPlayerColor: PlayerColor;
  isAutoSave?: boolean;
  humanPlayerCount?: number;
  playerSummaries?: SaveSlotPlayerSummary[];
}

export interface SerializedGameState {
  schemaVersion: number;
  meta: SaveSlotMeta;
  state: GameState;
}

export interface HallOfFameEntry {
  id: string;
  playerName: string;
  faction: FactionId;
  difficulty: DifficultyId;
  resourceScarcity: ResourceScarcityId;
  mapSize: MapSizeId;
  victoryReason: 'conquest' | 'grail';
  days: number;
  townsOwned: number;
  grailBuilt: boolean;
  allEnemiesDefeated: boolean;
  baseScore: number;
  finalScore: number;
  rankCreatureId: CreatureId;
  rankTitle: string;
  achievedAt: string;
}

// -----------------------------------------------------------------------------
// 10. Audio Hook Contracts (aligned with src/audio)
// -----------------------------------------------------------------------------

export type MusicMood =
  | 'menu'
  | 'adventure_castle'
  | 'adventure_necropolis'
  | 'adventure_rampart'
  | 'adventure_tower'
  | 'adventure_inferno'
  | 'town_castle'
  | 'town_necropolis'
  | 'town_rampart'
  | 'town_tower'
  | 'town_inferno'
  | 'combat_castle'
  | 'combat_necropolis'
  | 'victory'
  | 'defeat';

/** Alias for MusicMood. */
export type MusicTheme = MusicMood;
export type MusicTrackId = MusicMood;

export type SfxName =
  | 'click'
  | 'hover'
  | 'path_plot'
  | 'horse_step'
  | 'boat_sail'
  | 'pickup_resource'
  | 'pickup_treasure'
  | 'build_structure'
  | 'recruit_unit'
  | 'new_day'
  | 'new_week'
  | 'level_up'
  | 'spell_cast'
  | 'spell_buff'
  | 'spell_damage'
  | 'sword_hit'
  | 'arrow_shoot'
  | 'undead_hit'
  | 'dragon_breath'
  | 'unit_die'
  | 'morale_good'
  | 'morale_bad'
  | 'luck_good'
  | 'siege_catapult'
  | 'combat_start'
  | 'combat_win'
  | 'combat_lose'
  | 'portal'
  | 'dig_grail'
  | 'error';

/** Alias for SfxName. */
export type SfxId = SfxName;

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
}

export type AudioCue =
  | { type: 'music'; theme: MusicTheme }
  | { type: 'sfx'; sfx: SfxId };

export interface AudioController {
  unlock(): Promise<boolean>;
  setMood(mood: MusicMood | null): void;
  getCurrentMood(): MusicMood | null;
  playSfx(name: SfxName): void;
  updateSettings(partial: Partial<AudioSettings>): AudioSettings;
  getSettings(): AudioSettings;
  isUnlocked(): boolean;
  dispose(): void;
}

// -----------------------------------------------------------------------------
// 11. Multiplayer Contracts (Hotseat + Online WebRTC P2P / Local Broadcast)
// -----------------------------------------------------------------------------

export type MultiplayerMode = 'single' | 'hotseat' | 'online_host' | 'online_guest';

export interface OnlinePeerServerConfig {
  host: string;
  port: number;
  path: string;
  key: string;
  secure: boolean;
  localMode?: boolean;
}

export interface OnlineLobbySlot {
  slotIndex: number;
  playerId: string;
  kind: 'host' | 'open' | 'human_joined' | 'ai';
  peerId: string | null;
  guestName: string | null;
  name: string;
  nameCustomized?: boolean;
  color: PlayerColor;
  faction: FactionId;
  team: number;
  startingHeroTemplateId?: string;
  ready: boolean;
  connected: boolean;
}

export interface OnlineLobbyState {
  roomCode: string;
  mode: 'new_game' | 'rehost_save';
  savedSlotId?: string;
  savedSlotName?: string;
  savedDateLabel?: string;
  mapTemplate: MapTemplateId;
  scenarioId?: string;
  rmgArchetype?: RmgArchetypeSelection;
  mapSize: MapSizeId;
  hasUnderground: boolean;
  seed: number;
  difficulty: DifficultyId;
  resourceScarcity: ResourceScarcityId;
  mapElementDensity?: number;
  grailVictoryEnabled: boolean;
  turnTimerSeconds: number;
  slots: OnlineLobbySlot[];
  customFactions?: CustomFactionBundle[];
  status: 'lobby' | 'in_game' | 'closed';
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor?: PlayerColor;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface RemoteCombatSummary {
  attackerName: string;
  attackerColor: PlayerColor;
  defenderName: string;
  defenderColor?: PlayerColor;
  isPvP: boolean;
  round: number;
  isSiege: boolean;
  locationName?: string;
}

export interface AdventureAnimEvent {
  kind: 'hero_move' | 'floating_text' | 'spell_cast';
  heroId?: string;
  path?: MapCoord[];
  coord?: MapCoord;
  text?: string;
  colorHex?: string;
  sfx?: SfxId;
  visibleToPlayerIds: string[];
}

export interface CombatVisualEvent {
  kind: 'attack' | 'spell' | 'damage' | 'sfx';
  attackerUnitId?: string;
  targetUnitId?: string;
  spellId?: SpellId;
  hexes?: HexCoord[];
  side?: CombatSide;
  damage?: number;
  kills?: number;
  isCritical?: boolean;
  sfx?: SfxId;
}

export type MultiplayerCommand =
  | { type: 'move_hero'; heroId: string; path: MapCoord[] }
  | { type: 'interact_tile'; heroId: string }
  | { type: 'dig_grail'; heroId: string }
  | {
      type: 'cast_adventure_spell';
      heroId: string;
      spellId: SpellId;
      targetCoord?: MapCoord;
      targetTownId?: string;
    }
  | { type: 'resolve_chest'; heroId: string; objectId: string; choice: 'gold' | 'xp' }
  | { type: 'resolve_diplomacy'; heroId: string; objectId: string; accept: boolean }
  | { type: 'resolve_level_up'; heroId: string; skillId: SecondarySkillId }
  | { type: 'end_turn' }
  | { type: 'build_structure'; townId: string; buildingId: BuildingId }
  | { type: 'recruit_creature'; townId: string; creatureId: CreatureId; count: number }
  | { type: 'recruit_all'; townId: string }
  | {
      type: 'upgrade_town_slot';
      townId: string;
      location: 'garrison' | 'visiting';
      slotIndex: number;
    }
  | {
      type: 'transfer_town_army';
      townId: string;
      fromLocation: 'garrison' | 'visiting';
      fromSlot: number;
      toLocation: 'garrison' | 'visiting';
      toSlot: number;
      splitAmount?: number;
    }
  | { type: 'swap_town_heroes'; townId: string }
  | { type: 'buy_spellbook'; townId: string; heroId: string }
  | { type: 'trade_market'; sell: ResourceType; buy: ResourceType; buyAmount: number }
  | { type: 'hire_hero'; townId: string; templateId: string }
  | { type: 'buy_war_machine'; townId: string; heroId: string; machine: WarMachineType }
  | { type: 'build_ship'; townId: string }
  | {
      type: 'transform_skeletons';
      townId: string;
      location: 'garrison' | 'visiting';
      slotIndex: number;
    }
  | { type: 'equip_artifact'; heroId: string; artifactId: ArtifactId; slot?: ArtifactSlot }
  | { type: 'unequip_artifact'; heroId: string; slot: ArtifactSlot }
  | { type: 'swap_hero_army'; heroId: string; fromSlot: number; toSlot: number; split?: boolean }
  | { type: 'dismiss_hero_army'; heroId: string; slotIndex: number }
  | { type: 'initiate_exchange'; heroAId: string; heroBId: string }
  | {
      type: 'trade_hero_army';
      fromHeroId: string;
      fromSlot: number;
      toHeroId: string;
      toSlot: number;
      splitAmount?: number;
    }
  | { type: 'transfer_all_troops'; fromHeroId: string; toHeroId: string }
  | { type: 'transfer_hero_artifact'; fromHeroId: string; toHeroId: string; artifactId: ArtifactId }
  | { type: 'combat_action'; action: CombatAction }
  | { type: 'combat_continue' };

