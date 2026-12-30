// =============================================================================
// Custom Faction Builder — Offline Theme Synthesizer & Starter Blueprints
// =============================================================================
// 100% Node-safe (no DOM, React, or PixiJS imports).
// Generates complete, balanced, illustrated 14-creature / 4-hero / 3-spell /
// 2-relic / 3-special-building factions offline with zero API calls.

import type {
  ArtifactDefinition,
  ArtifactSlotType,
  BuildingDefinition,
  CoreFactionId,
  CreatureAbilityId,
  CreatureDefinition,
  CreatureTier,
  CustomFactionBundle,
  CustomGrailBonusKind,
  HeroClassId,
  HeroTemplate,
  ResourceType,
  SpellDefinition,
  SpellSchool,
  SpellTargetType,
  SpellTier,
  StatusEffectType,
  TerrainType,
} from '../core';
import type { AdvisorTurnResult, BuilderStage } from './types';
import {
  applyFactionPatch,
  slugifyFactionId,
  summarizeBundleChanges,
  validateAndNormalizeFactionBundle,
} from './validator';

interface ThemePack {
  key: string;
  match: RegExp;
  name: string;
  subtitle: string;
  alignment: 'Good' | 'Evil';
  terrain: TerrainType;
  visualTemplate: CoreFactionId;
  audioTheme: CoreFactionId;
  accentHex: string;
  secondaryHex: string;
  grailName: string;
  grailBonus: CustomGrailBonusKind;
  siloResource: ResourceType;
  description: string;
  townNames: string[];
  school: SpellSchool;
  roster: Array<{
    base: string; upg: string; baseDesc: string; upgDesc: string;
    size?: 1 | 2; abilities: CreatureAbilityId[]; upgAbilities: CreatureAbilityId[];
    shots?: number; upgShots?: number;
  }>;
  dwellingNames: [string, string, string, string, string, string, string];
  specials: Array<{ name: string; desc: string; kind: 'visit_stat_bonus' | 'daily_gold_interest_pct' | 'mage_guild_extra_spell' | 'allied_morale_aura' | 'scouting_radius_bonus'; stat?: 'attack' | 'defense' | 'power' | 'knowledge'; amount: number }>;
  heroes: Array<{ name: string; title: string; cls: HeroClassId; label: string; bio: string }>;
  spells: Array<{ name: string; desc: string; tier: 1 | 2 | 3 | 4 | 5; mode: 'damage' | 'heal' | 'chain' | 'buff' }>;
  artifacts: Array<{ name: string; slot: 'weapon' | 'helm' | 'neck' | 'misc'; rarity: 'minor' | 'major' | 'relic'; desc: string; stat: 'attack' | 'defense' | 'power' | 'knowledge'; val: number }>;
}

const THEME_PACKS: ThemePack[] = [
  {
    key: 'atlantis',
    match: /ocean|sea|water|atlantis|coral|mermaid|triton|tide|aqua|leviathan|naga|pirate/i,
    name: 'Tidebound Atlantis',
    subtitle: 'Sunken Coral Empire',
    alignment: 'Good',
    terrain: 'swamp',
    visualTemplate: 'tower',
    audioTheme: 'tower',
    accentHex: '#2dd4bf',
    secondaryHex: '#0c4a6e',
    grailName: 'Abyssal Conduit',
    grailBonus: 'spell_power',
    siloResource: 'gems',
    description: 'Bioluminescent sea-knights, coral archers, and tempest-wielding tidecallers rising from sunken marble domes.',
    townNames: ['Thalassia', 'Coralspire', 'Pelagios', 'Nereid Hold', 'Tidehaven', 'Pearlgate'],
    school: 'water',
    roster: [
      { base: 'Reef Guard', upg: 'Pearl Hoplite', baseDesc: 'Sturdy coral-armored defenders of the sunken gates.', upgDesc: 'Gleaming phalanx shrugging off cavalry charges.', abilities: ['immune_to_jousting'], upgAbilities: ['immune_to_jousting', 'extra_retaliation'] },
      { base: 'Brine Archer', upg: 'Tide Marksman', baseDesc: 'Skirmishers firing barbed coral bolts.', upgDesc: 'Rapid-fire mariners loosing twin volleys.', abilities: ['shooter'], upgAbilities: ['shooter', 'double_shot'], shots: 12, upgShots: 24 },
      { base: 'Kelp Sprite', upg: 'Maelstrom Nymph', baseDesc: 'Swift winged sea-spirits slipping past defenses.', upgDesc: 'Untouchable spirits whose strikes allow no retaliation.', abilities: ['flying'], upgAbilities: ['flying', 'no_retaliation'] },
      { base: 'Siren Oracle', upg: 'Abyssal Enchantress', baseDesc: 'Spell-singers blasting foes with pressurized water.', upgDesc: 'High priestesses immune to melee penalties.', abilities: ['shooter'], upgAbilities: ['shooter', 'no_melee_penalty'], shots: 10, upgShots: 16 },
      { base: 'Shellback Titan', upg: 'Reef Colossus', baseDesc: 'Living bastion turtles regenerating cracked carapaces.', upgDesc: 'Ancient behemoths shrugging off wounds each round.', abilities: ['regenerate_top'], upgAbilities: ['regenerate_top', 'immune_to_jousting'] },
      { base: 'Tidebreaker Rider', upg: 'Tempest Lancer', baseDesc: 'Hippocampus cavalry charging down battlefield lanes.', upgDesc: 'Lightning-crowned riders striking twice on impact.', size: 2, abilities: ['jousting'], upgAbilities: ['jousting', 'double_strike'] },
      { base: 'Sea Leviathan', upg: 'Elder Kraken-Wyrm', baseDesc: 'Colossal apex serpent dominating sky and surf.', upgDesc: 'Mythic storm-dragon with sweeping tidal breath.', size: 2, abilities: ['flying', 'dragon_breath'], upgAbilities: ['flying', 'dragon_breath', 'spell_immunity_1_3'] },
    ],
    dwellingNames: ['Coral Barracks', 'Archery Reef', 'Kelp Grotto', 'Siren Sanctuary', 'Tidepool Basin', 'Hippocamp Stables', 'Abyssal Trench'],
    specials: [
      { name: 'Pearl Conservatory', desc: 'Visiting heroes permanently gain +1 Spell Power once.', kind: 'visit_stat_bonus', stat: 'power', amount: 1 },
      { name: 'Tidal Observatory', desc: 'Adds 1 extra bonus spell to every Mage Guild level.', kind: 'mage_guild_extra_spell', amount: 1 },
      { name: 'Beacon Lighthouse', desc: 'Widens town scouting radius by +3 tiles.', kind: 'scouting_radius_bonus', amount: 3 },
    ],
    heroes: [
      { name: 'Nerissa', title: 'Tidecaller Queen', cls: 'wizard', label: 'Tidecaller', bio: 'Keeper of the bioluminescent codices beneath the crushing trench.' },
      { name: 'Pelagos', title: 'Coral Warden', cls: 'knight', label: 'Sea Marshal', bio: 'Unbroken shield-captain who held the Pearl Gate against three invasions.' },
      { name: 'Kalypso', title: 'Siren Seer', cls: 'druid', label: 'Oracle', bio: 'Reads storms in the spiral shells and heals battered fleets mid-battle.' },
      { name: 'Dorian', title: 'Maelstrom Corsair', cls: 'ranger', label: 'Corsair', bio: 'Swift raider commanding hippocampus outriders along misty coastlines.' },
    ],
    spells: [
      { name: 'Riptide Surge', desc: 'Crashes pressurized seawater onto a foe, dealing heavy magic damage.', tier: 2, mode: 'damage' },
      { name: 'Tidal Renewal', desc: 'Mends wounded living allies with restorative spring water.', tier: 2, mode: 'heal' },
      { name: 'Maelstrom Chain', desc: 'Leaps storm-charged brine across up to 4 enemy stacks.', tier: 4, mode: 'chain' },
    ],
    artifacts: [
      { name: 'Trident of the Deeps', slot: 'weapon', rarity: 'major', desc: 'Grants +3 Attack and +2 Spell Power.', stat: 'attack', val: 3 },
      { name: 'Crown of Pearls', slot: 'helm', rarity: 'relic', desc: 'Grants +4 Knowledge and commands the tide.', stat: 'knowledge', val: 4 },
    ],
  },
  {
    key: 'clockwork',
    match: /clockwork|steam|gear|brass|golem|auto|sky|airship|engineer|machin|construct|iron|forge/i,
    name: 'Clockwork Sky-Citadel',
    subtitle: 'Brass Guild of Aetheris',
    alignment: 'Good',
    terrain: 'rough',
    visualTemplate: 'castle',
    audioTheme: 'tower',
    accentHex: '#f59e0b',
    secondaryHex: '#475569',
    grailName: 'Perpetual Chronometer',
    grailBonus: 'speed',
    siloResource: 'ore',
    description: 'Brass-plated automata, steam-powered sharpshooters, and sky-ship engineers defending floating citadels.',
    townNames: ['Aetheris', 'Gearhaven', 'Brasspeak', 'Cogsworth', 'Foundry Gate', 'Cloudforge'],
    school: 'air',
    roster: [
      { base: 'Riveter Drone', upg: 'Alloy Sentinel', baseDesc: 'Compact brass footmen wielding hydraulic hammers.', upgDesc: 'Reinforced constructs unaffected by fear or morale drops.', abilities: ['immune_to_jousting'], upgAbilities: ['immune_to_jousting', 'mind_immunity'] },
      { base: 'Flintlock Sapper', upg: 'Aether Rifleman', baseDesc: 'Guild marksmen firing pressurized brass slugs.', upgDesc: 'Twin-barrel marksmen piercing distant armor.', abilities: ['shooter'], upgAbilities: ['shooter', 'no_obstacle_penalty'], shots: 14, upgShots: 20 },
      { base: 'Gyro Scout', upg: 'Tempest Ornithopter', baseDesc: 'Winged scout frames swooping across siege walls.', upgDesc: 'Bladed rotors cutting cleanly without retaliation.', abilities: ['flying'], upgAbilities: ['flying', 'no_retaliation'] },
      { base: 'Tesla Arcanist', upg: 'Voltaic Coilmaster', baseDesc: 'Engineers projecting crackling arcs across the field.', upgDesc: 'High-voltage casters holding steady in melee.', abilities: ['shooter'], upgAbilities: ['shooter', 'no_melee_penalty'], shots: 12, upgShots: 16 },
      { base: 'Steam Juggernaut', upg: 'Furnace Behemoth', baseDesc: 'Pressurized heavy walkers built to hold chokepoints.', upgDesc: 'Self-sealing armor patching leaks each turn.', abilities: ['mind_immunity'], upgAbilities: ['mind_immunity', 'regenerate_top'] },
      { base: 'Iron Lancer', upg: 'Piston Dragoon', baseDesc: 'Spring-driven cavalry delivering brutal momentum hits.', upgDesc: 'Steam-boosted dragoons striking twice on charge.', size: 2, abilities: ['jousting'], upgAbilities: ['jousting', 'double_strike'] },
      { base: 'Sky Dreadnought', upg: 'Solar Titan-Engine', baseDesc: 'Flying brass battleship raining molten flak.', upgDesc: 'Sovereign automaton shrugging off low-tier magic.', size: 2, abilities: ['flying', 'dragon_breath'], upgAbilities: ['flying', 'dragon_breath', 'spell_immunity_1_3'] },
    ],
    dwellingNames: ['Assembly Bay', 'Ballistics Range', 'Rotor Hangar', 'Coil Spire', 'Boiler Foundry', 'Piston Yard', 'Drydock Citadel'],
    specials: [
      { name: 'Guild Mint', desc: 'Generates +10% compound interest on your Gold treasury each week.', kind: 'daily_gold_interest_pct', amount: 10 },
      { name: 'Calibration Hall', desc: 'Visiting heroes permanently gain +1 Defense once.', kind: 'visit_stat_bonus', stat: 'defense', amount: 1 },
      { name: 'Signal Mast', desc: 'Extends town vision radius by +4 tiles.', kind: 'scouting_radius_bonus', amount: 4 },
    ],
    heroes: [
      { name: 'Kaelen', title: 'Grand Artificer', cls: 'alchemist', label: 'Artificer', bio: 'Architect of the floating keel and pioneer of pressurized aether brass.' },
      { name: 'Tamsin', title: 'Sky-Captain', cls: 'ranger', label: 'Aviator', bio: 'Daring helmswoman who charted the lightning reefs above the cloudline.' },
      { name: 'Bram', title: 'Foundry Marshal', cls: 'knight', label: 'Machinist', bio: 'Commands shield-walls of brass sentinels with clockwork precision.' },
      { name: 'Vespera', title: 'Coil Savant', cls: 'wizard', label: 'Volt Mage', bio: 'Harnesses static tempests to supercharge allied constructs mid-siege.' },
    ],
    spells: [
      { name: 'Arc Overload', desc: 'Blasts an enemy unit with crackling voltaic energy.', tier: 1, mode: 'damage' },
      { name: 'Overclock Gears', desc: 'Supercharges an allied stack with heightened speed.', tier: 2, mode: 'buff' },
      { name: 'Tesla Cascade', desc: 'Chains lightning arcs through up to 5 nearby stacks.', tier: 4, mode: 'chain' },
    ],
    artifacts: [
      { name: 'Brass Astrolabe', slot: 'misc', rarity: 'minor', desc: 'Grants +2 Knowledge.', stat: 'knowledge', val: 2 },
      { name: 'Chronos Mainspring', slot: 'neck', rarity: 'relic', desc: 'Grants +3 Defense and +2 Attack.', stat: 'defense', val: 3 },
    ],
  },
  {
    key: 'astral',
    match: /astral|star|cosmic|void|galaxy|nebula|moon|celestial|sun|solar|eclipse|light/i,
    name: 'Astral Starweavers',
    subtitle: 'Sanctum of the Comet',
    alignment: 'Good',
    terrain: 'snow',
    visualTemplate: 'rampart',
    audioTheme: 'rampart',
    accentHex: '#c084fc',
    secondaryHex: '#1e1b4b',
    grailName: 'Heart of the Supernova',
    grailBonus: 'luck',
    siloResource: 'crystal',
    description: 'Luminous star-monks, nebula phoenixes, and gravity-bending prophets reading fate across shimmering constellations.',
    townNames: ['Solstice', 'Astral Keep', 'Vega Spire', 'Zenith', 'Starfall', 'Cometwatch'],
    school: 'fire',
    roster: [
      { base: 'Star Initiate', upg: 'Dawn Acolyte', baseDesc: 'Robed novices guiding beams of concentrated starlight.', upgDesc: 'Devoted priests boosting nearby allied resolve.', abilities: ['morale_aura'], upgAbilities: ['morale_aura', 'mind_immunity'] },
      { base: 'Comet Slingers', upg: 'Meteor Archers', baseDesc: 'Marksmen hurling glowing meteor shards from afar.', upgDesc: 'Twin-comet volleys tearing through thick armor.', abilities: ['shooter'], upgAbilities: ['shooter', 'double_shot'], shots: 12, upgShots: 20 },
      { base: 'Eclipse Moth', upg: 'Nebula Wisp', baseDesc: 'Iridescent nocturnal flyers fluttering over ramparts.', upgDesc: 'Elusive glimmers that strike without reprisal.', abilities: ['flying'], upgAbilities: ['flying', 'no_retaliation'] },
      { base: 'Moon Oracle', upg: 'Astral Seer', baseDesc: 'Prophets channeling solar beams across the grid.', upgDesc: 'Radiant casters immune to close-range penalties.', abilities: ['shooter'], upgAbilities: ['shooter', 'no_melee_penalty'], shots: 10, upgShots: 16 },
      { base: 'Prism Sentinel', upg: 'Starlight Warden', baseDesc: 'Crystalline guardians refracting incoming strikes.', upgDesc: 'Radiant statues resisting low-tier incantations.', abilities: ['immune_to_jousting'], upgAbilities: ['immune_to_jousting', 'spell_immunity_1_3'] },
      { base: 'Constellation Knight', upg: 'Supernova Paladin', baseDesc: 'Luminous riders leaving aurora trails across the charge.', upgDesc: 'Celestial champions hitting with twin solar lances.', size: 2, abilities: ['jousting'], upgAbilities: ['jousting', 'double_strike'] },
      { base: 'Star Phoenix', upg: 'Solar Arch-Wyrm', baseDesc: 'Blazing celestial sovereigns gliding high above siege walls.', upgDesc: 'Mythic star-dragons scorching front and rear lines.', size: 2, abilities: ['flying', 'dragon_breath'], upgAbilities: ['flying', 'dragon_breath', 'spell_immunity_1_3'] },
    ],
    dwellingNames: ['Lantern Cloister', 'Comet Belfry', 'Nebula Terrace', 'Lunar Sanctum', 'Prism Vault', 'Aurora Stables', 'Zenith Roost'],
    specials: [
      { name: 'Starlight Observatory', desc: 'Adds 1 extra spell per Mage Guild level.', kind: 'mage_guild_extra_spell', amount: 1 },
      { name: 'Hall of Constellations', desc: 'Grants +2 Morale to defending and allied town heroes.', kind: 'allied_morale_aura', amount: 2 },
      { name: 'Astral Sundial', desc: 'Visiting heroes permanently gain +1 Knowledge once.', kind: 'visit_stat_bonus', stat: 'knowledge', amount: 1 },
    ],
    heroes: [
      { name: 'Lyra', title: 'Starweaver Matriarch', cls: 'wizard', label: 'Starweaver', bio: 'Maps the trajectories of falling comets to forecast every war.' },
      { name: 'Orion', title: 'Solar Templar', cls: 'knight', label: 'Dawn Knight', bio: 'Bears a refracting blade lit by the first star above Solstice.' },
      { name: 'Selene', title: 'Eclipse Confessor', cls: 'cleric', label: 'Seer', bio: 'Restores shattered regiments beneath violet moonlight.' },
      { name: 'Altair', title: 'Comet Rider', cls: 'ranger', label: 'Astral Scout', bio: 'Swift vanguard who rides through shimmering aurora gates.' },
    ],
    spells: [
      { name: 'Starbolt', desc: 'Hurls a focused dart of white starlight at a single foe.', tier: 1, mode: 'damage' },
      { name: 'Lunar Mend', desc: 'Soothes living allies with cool celestial light.', tier: 2, mode: 'heal' },
      { name: 'Supernova Arc', desc: 'Ricochets radiant plasma across up to 4 enemy stacks.', tier: 4, mode: 'chain' },
    ],
    artifacts: [
      { name: 'Starshard Amulet', slot: 'neck', rarity: 'major', desc: 'Grants +3 Spell Power.', stat: 'power', val: 3 },
      { name: 'Diadem of Zenith', slot: 'helm', rarity: 'relic', desc: 'Grants +3 Knowledge and +2 Attack.', stat: 'knowledge', val: 3 },
    ],
  },
  {
    key: 'fungal',
    match: /fung|mushroom|spore|swamp|moss|bog|rot|druid|forest|sylvan|fae|nature|poison/i,
    name: 'Mycelial Sylvan',
    subtitle: 'Deepwood Sporeclave',
    alignment: 'Evil',
    terrain: 'swamp',
    visualTemplate: 'necropolis',
    audioTheme: 'rampart',
    accentHex: '#a3e635',
    secondaryHex: '#3f2e56',
    grailName: 'Heartcap Monarch',
    grailBonus: 'defense',
    siloResource: 'wood',
    description: 'Bioluminescent mushroom knights, venomous spore-flingers, and regenerating bog ancients creeping from twilight hollows.',
    townNames: ['Sporehaven', 'Gloomcap', 'Mossveil', 'Blightwood', 'Hollowroot', 'Fungal Keep'],
    school: 'earth',
    roster: [
      { base: 'Sporeling', upg: 'Blightcap', baseDesc: 'Agile mushroom thralls swarming intruders beneath the canopy.', upgDesc: 'Toxic caps whose blows spread weakening disease.', abilities: [], upgAbilities: ['disease'] },
      { base: 'Dart Toadstool', upg: 'Venom Spitter', baseDesc: 'Lobs stinging spore needles across mossy glades.', upgDesc: 'Corrosive spores ignoring castle cover.', abilities: ['shooter'], upgAbilities: ['shooter', 'no_obstacle_penalty'], shots: 12, upgShots: 18 },
      { base: 'Moth Stalker', upg: 'Gloom Glider', baseDesc: 'Dust-winged predators drifting noiselessly overhead.', upgDesc: 'Blinding wing-dust prevents retaliation.', abilities: ['flying'], upgAbilities: ['flying', 'no_retaliation'] },
      { base: 'Bog Witch', upg: 'Spore Matron', baseDesc: 'Mycelial mystics cursing foes from afar.', upgDesc: 'Venomous casters fighting freely in melee.', abilities: ['shooter'], upgAbilities: ['shooter', 'no_melee_penalty'], shots: 10, upgShots: 16 },
      { base: 'Moss Troll', upg: 'Rootbound Hulk', baseDesc: 'Massive bark-and-fungus brutes regenerating rapidly.', upgDesc: 'Ancient horrors shrugging off wounds and fear.', abilities: ['regenerate_top'], upgAbilities: ['regenerate_top', 'mind_immunity'] },
      { base: 'Stag Crawler', upg: 'Antler Fiend', baseDesc: 'Great chitin-horned chargers erupting from mire.', upgDesc: 'Vicious gore-beasts striking twice on impact.', size: 2, abilities: ['jousting'], upgAbilities: ['jousting', 'double_strike'] },
      { base: 'Bog Wyrm', upg: 'Ancient Rot-Dragon', baseDesc: 'Venomous winged wyrm haunting sunken catacombs.', upgDesc: 'Elder sovereign breathing caustic miasma.', size: 2, abilities: ['flying', 'dragon_breath'], upgAbilities: ['flying', 'dragon_breath', 'disease'] },
    ],
    dwellingNames: ['Spore Bed', 'Thorn Bog', 'Moth Hollow', 'Witch Hut', 'Mire Pit', 'Stag Den', 'Rot Cavern'],
    specials: [
      { name: 'Mycelial Nexus', desc: 'Adds 1 extra spell per Mage Guild level.', kind: 'mage_guild_extra_spell', amount: 1 },
      { name: 'Sap Brewery', desc: 'Visiting heroes permanently gain +1 Defense once.', kind: 'visit_stat_bonus', stat: 'defense', amount: 1 },
      { name: 'Canopy Watch', desc: 'Expands town scouting radius by +3 tiles.', kind: 'scouting_radius_bonus', amount: 3 },
    ],
    heroes: [
      { name: 'Morwen', title: 'Spore Sovereign', cls: 'necromancer', label: 'Mycelist', bio: 'Weaves silent root-networks beneath every marshy borderland.' },
      { name: 'Thorn', title: 'Hollow Warden', cls: 'ranger', label: 'Bog Hunter', bio: 'Tracks trespassers through blinding mist by spore-vibration alone.' },
      { name: 'Bramble', title: 'Moss Tyrant', cls: 'death_knight', label: 'Blight Knight', bio: 'Carries an iron-bark halberd crusted with ancient lichen.' },
      { name: 'Vexia', title: 'Venom Seer', cls: 'druid', label: 'Hex Druid', bio: 'Brews luminous elixirs restoring injured spore-hosts mid-battle.' },
    ],
    spells: [
      { name: 'Spore Burst', desc: 'Hurls corrosive spores causing sharp magic damage.', tier: 1, mode: 'damage' },
      { name: 'Sap Renewal', desc: 'Regrows wounded living allies rapidly.', tier: 2, mode: 'heal' },
      { name: 'Mycelial Surge', desc: 'Empowers allied stacks with rapid fungal vigor.', tier: 3, mode: 'buff' },
    ],
    artifacts: [
      { name: 'Heartcap Ring', slot: 'misc', rarity: 'minor', desc: 'Grants +2 Defense.', stat: 'defense', val: 2 },
      { name: 'Staff of Roots', slot: 'weapon', rarity: 'major', desc: 'Grants +3 Spell Power.', stat: 'power', val: 3 },
    ],
  },
  {
    key: 'obsidian',
    match: /shadow|void|obsidian|ash|blood|vamp|demon|crimson|ember|desert|sand|dune|solar|fire|dragon/i,
    name: 'Obsidian Sunblade',
    subtitle: 'Dune Sovereign Order',
    alignment: 'Evil',
    terrain: 'sand',
    visualTemplate: 'inferno',
    audioTheme: 'inferno',
    accentHex: '#fb7185',
    secondaryHex: '#450a0a',
    grailName: 'Obsidian Eclipse',
    grailBonus: 'attack',
    siloResource: 'sulfur',
    description: 'Sun-scorched blade-dancers, glass-forged scorpions, and winged cinder sphinxes ruling crimson dune citadels.',
    townNames: ['Mirage Keep', 'Cinderwall', 'Saffron Gate', 'Dune Spire', 'Ashara', 'Sunscorch'],
    school: 'fire',
    roster: [
      { base: 'Dune Jackal', upg: 'Sandblade Scout', baseDesc: 'Swift skirmishers bounding over scorched dunes.', upgDesc: 'Relentless raiders denying enemy counterstrikes.', abilities: [], upgAbilities: ['no_retaliation'] },
      { base: 'Glass Archer', upg: 'Mirage Sharpshooter', baseDesc: 'Fires sun-heated obsidian arrowheads.', upgDesc: 'Deadly marksmen unleashing double volleys.', abilities: ['shooter'], upgAbilities: ['shooter', 'double_shot'], shots: 12, upgShots: 20 },
      { base: 'Ember Hawk', upg: 'Solar Harrier', baseDesc: 'Burning raptors diving straight behind castle walls.', upgDesc: 'Blazing flyers striking twice in rapid succession.', abilities: ['flying'], upgAbilities: ['flying', 'no_retaliation'] },
      { base: 'Cinder Adept', upg: 'Pyre Warlock', baseDesc: 'Scorching priests hurling molten sandbolts.', upgDesc: 'Ash-robed masters unbothered by melee range.', abilities: ['shooter'], upgAbilities: ['shooter', 'no_melee_penalty'], shots: 10, upgShots: 16 },
      { base: 'Basalt Scorpion', upg: 'Obsidian Stalker', baseDesc: 'Armored arachnids piercing plate with venomous stings.', upgDesc: 'Terror-inducing hunters inflicting lethal blows.', size: 2, abilities: ['disease'], upgAbilities: ['disease', 'death_blow'] },
      { base: 'Sunfire Lancer', upg: 'Eclipse Champion', baseDesc: 'Crimson-armored cavalry charging in scorching arcs.', upgDesc: 'Blazing veterans striking twice across the line.', size: 2, abilities: ['jousting'], upgAbilities: ['jousting', 'double_strike'] },
      { base: 'Cinder Sphinx', upg: 'Obsidian Dragon-God', baseDesc: 'Winged desert sovereign radiating furnace heat.', upgDesc: 'Apex juggernaut incinerating twin hexes in breath.', size: 2, abilities: ['flying', 'dragon_breath'], upgAbilities: ['flying', 'dragon_breath', 'spell_immunity_1_3'] },
    ],
    dwellingNames: ['Jackal Den', 'Glass Parapet', 'Hawk Roost', 'Pyre Altar', 'Scorpion Pit', 'Sunfire Yard', 'Eclipse Sanctum'],
    specials: [
      { name: 'Blazing Forge', desc: 'Visiting heroes permanently gain +1 Attack once.', kind: 'visit_stat_bonus', stat: 'attack', amount: 1 },
      { name: 'Merchant Caravan', desc: 'Earns +10% compound weekly Gold interest.', kind: 'daily_gold_interest_pct', amount: 10 },
      { name: 'Watch Obelisk', desc: 'Extends town vision radius by +3 tiles.', kind: 'scouting_radius_bonus', amount: 3 },
    ],
    heroes: [
      { name: 'Zarek', title: 'Ashblade Emir', cls: 'demoniac', label: 'Sunblade', bio: 'Conquered seven oasis cities beneath a blood-red solar eclipse.' },
      { name: 'Sera', title: 'Pyre Weaver', cls: 'heretic', label: 'Cinder Mage', bio: 'Channels molten glass straight from the deep dune furnaces.' },
      { name: 'Malik', title: 'Dune Tactician', cls: 'knight', label: 'Mirage Lord', bio: 'Lures heavier armies across blinding sands into swift ambushes.' },
      { name: 'Nadia', title: 'Eclipse Archer', cls: 'ranger', label: 'Glass Hunter', bio: 'Never misses a heartbeat at three hundred paces in howling wind.' },
    ],
    spells: [
      { name: 'Glass Shard', desc: 'Launches superheated obsidian shards at a target enemy.', tier: 1, mode: 'damage' },
      { name: 'Solar Frenzy', desc: 'Ignites an allied stack with blazing speed.', tier: 2, mode: 'buff' },
      { name: 'Cinder Storm', desc: 'Bounces scorching flame arcs across up to 4 enemy stacks.', tier: 4, mode: 'chain' },
    ],
    artifacts: [
      { name: 'Obsidian Scimitar', slot: 'weapon', rarity: 'major', desc: 'Grants +3 Attack.', stat: 'attack', val: 3 },
      { name: 'Sun-Crown of Ash', slot: 'helm', rarity: 'relic', desc: 'Grants +3 Power and +2 Attack.', stat: 'power', val: 3 },
    ],
  },
];

// -----------------------------------------------------------------------------
// Reusable Spell Scaling & Color / Biome Dictionaries
// -----------------------------------------------------------------------------

const COLOR_HEX_MAP: Array<{ match: RegExp; accent: string; secondary: string; name: string }> = [
  { match: /\bemerald\b/i, accent: '#10b981', secondary: '#064e3b', name: 'emerald' },
  { match: /\bjade\b/i, accent: '#34d399', secondary: '#14532d', name: 'jade' },
  { match: /\b(?:gold|golden|antique gold)\b/i, accent: '#f59e0b', secondary: '#78350f', name: 'gold' },
  { match: /\bamber\b/i, accent: '#fbbf24', secondary: '#713f12', name: 'amber' },
  { match: /\bcrimson\b/i, accent: '#ef4444', secondary: '#7f1d1d', name: 'crimson' },
  { match: /\bruby\b|\bscarlet\b/i, accent: '#f43f5e', secondary: '#881337', name: 'ruby' },
  { match: /\bazure\b|\bcobalt\b|\bsapphire\b/i, accent: '#38bdf8', secondary: '#1e3a8a', name: 'azure' },
  { match: /\bteal\b|\bcyan\b|\bturquoise\b|\baqua\b/i, accent: '#2dd4bf', secondary: '#115e59', name: 'teal' },
  { match: /\bviolet\b|\bamethyst\b|\bpurple\b/i, accent: '#a855f7', secondary: '#4c1d95', name: 'violet' },
  { match: /\bsilver\b|\bfrost\b|\bice\b|\bivory\b/i, accent: '#cbd5e1', secondary: '#334155', name: 'silver' },
  { match: /\bbronze\b|\bcopper\b/i, accent: '#d97706', secondary: '#451a03', name: 'bronze' },
  { match: /\bobsidian\b|\bblack\b|\bshadow\b/i, accent: '#94a3b8', secondary: '#0f172a', name: 'obsidian' },
  { match: /\bcoral\b/i, accent: '#fb7185', secondary: '#0c4a6e', name: 'coral' },
  { match: /\bgreen\b/i, accent: '#22c55e', secondary: '#14532d', name: 'green' },
  { match: /\bblue\b/i, accent: '#3b82f6', secondary: '#1e3a8a', name: 'blue' },
  { match: /\bred\b/i, accent: '#ef4444', secondary: '#7f1d1d', name: 'red' },
  { match: /\borange\b/i, accent: '#f97316', secondary: '#7c2d12', name: 'orange' },
  { match: /\byellow\b/i, accent: '#eab308', secondary: '#713f12', name: 'yellow' },
];

const BIOME_RULES: Array<{
  match: RegExp;
  terrain: TerrainType;
  visualTemplate: CoreFactionId;
  audioTheme: CoreFactionId;
  defaultAlignment: 'Good' | 'Evil';
  school: SpellSchool;
  silo: ResourceType;
  accent: string;
  secondary: string;
}> = [
  { match: /\b(?:woodlands?|forests?|groves?|glades?|meadows?|grass|fields?|parks?|jungles?|athletic|sports?)\b/i, terrain: 'grass', visualTemplate: 'rampart', audioTheme: 'rampart', defaultAlignment: 'Good', school: 'earth', silo: 'wood', accent: '#22c55e', secondary: '#14532d' },
  { match: /\b(?:snow|ice|frost|frozen|tundra|glaciers?|winter|blizzard|nordic|vikings?)\b/i, terrain: 'snow', visualTemplate: 'tower', audioTheme: 'tower', defaultAlignment: 'Good', school: 'water', silo: 'gems', accent: '#7dd3fc', secondary: '#1e3a8a' },
  { match: /\b(?:deserts?|sands?|dunes?|oasis|arid|cinder|sphinx|solar|sun)\b/i, terrain: 'sand', visualTemplate: 'inferno', audioTheme: 'inferno', defaultAlignment: 'Evil', school: 'fire', silo: 'sulfur', accent: '#f59e0b', secondary: '#7c2d12' },
  { match: /\b(?:swamps?|bogs?|marsh(?:es)?|mires?|fungal|spores?|poison|bayou|rot)\b/i, terrain: 'swamp', visualTemplate: 'necropolis', audioTheme: 'necropolis', defaultAlignment: 'Evil', school: 'earth', silo: 'mercury', accent: '#84cc16', secondary: '#1a2e05' },
  { match: /\b(?:lava|volcan(?:o|ic)|magma|hell|demons?|infernal|fire|flame|ash)\b/i, terrain: 'lava', visualTemplate: 'inferno', audioTheme: 'inferno', defaultAlignment: 'Evil', school: 'fire', silo: 'sulfur', accent: '#f97316', secondary: '#7f1d1d' },
  { match: /\b(?:underground|caves?|caverns?|crypts?|tombs?|subterranean|dungeons?|undead|vampires?|skeletons?)\b/i, terrain: 'subterranean', visualTemplate: 'necropolis', audioTheme: 'necropolis', defaultAlignment: 'Evil', school: 'earth', silo: 'mercury', accent: '#a855f7', secondary: '#1e1b4b' },
  { match: /\b(?:rough|crags?|canyons?|badlands?|rocks?|cliffs?|mountains?|stones?|iron|brass|clockwork)\b/i, terrain: 'rough', visualTemplate: 'castle', audioTheme: 'castle', defaultAlignment: 'Good', school: 'air', silo: 'ore', accent: '#f59e0b', secondary: '#475569' },
];

export type SimpleSpellMode = 'damage' | 'heal' | 'buff' | 'debuff';

export function buildSpellScaling(
  mode: SimpleSpellMode,
  tier: SpellTier,
  opts?: { baseMana?: number; baseValue?: number; powerMultiplier?: number; mass?: boolean; statusEffect?: StatusEffectType },
): SpellDefinition['scaling'] {
  const isDmg = mode === 'damage';
  const isHeal = mode === 'heal';
  const isBuffOrDebuff = mode === 'buff' || mode === 'debuff';
  const baseMana = opts?.baseMana ?? Math.max(4, 4 + tier * 2);
  const baseVal =
    opts?.baseValue ??
    (isDmg ? 18 + tier * 18 : isHeal ? 22 + tier * 12 : 3);
  const mult =
    opts?.powerMultiplier ??
    (isDmg ? 12 + tier * 4 : isHeal ? 15 : 0);
  const label = opts?.statusEffect ? opts.statusEffect.replace(/_/g, ' ') : mode === 'buff' ? 'haste' : 'weakness';

  const makeDesc = (v: number, m: number, mass: boolean) => {
    const scope = mass ? (isDmg || mode === 'debuff' ? ' all enemies' : ' all allies') : ' target';
    if (isDmg) return `Deals ${v} + ${m}×Power damage to${scope}.`;
    if (isHeal) return `Heals${scope} for ${v} + ${m}×Power HP.`;
    return `Applies ${label} (${v} potency) to${scope}.`;
  };

  return {
    none: {
      manaCost: baseMana,
      baseValue: baseVal,
      powerMultiplier: mult,
      durationRounds: isBuffOrDebuff ? 3 : undefined,
      massTarget: Boolean(opts?.mass),
      description: makeDesc(baseVal, mult, Boolean(opts?.mass)),
    },
    basic: {
      manaCost: Math.max(2, baseMana - 1),
      baseValue: Math.round(baseVal * 1.15),
      powerMultiplier: mult,
      durationRounds: isBuffOrDebuff ? 4 : undefined,
      massTarget: Boolean(opts?.mass),
      description: makeDesc(Math.round(baseVal * 1.15), mult, Boolean(opts?.mass)),
    },
    advanced: {
      manaCost: Math.max(2, baseMana - 1),
      baseValue: Math.round(baseVal * 1.35),
      powerMultiplier: isDmg ? mult + 2 : isHeal ? mult + 3 : mult,
      durationRounds: isBuffOrDebuff ? 6 : undefined,
      massTarget: Boolean(opts?.mass) || isBuffOrDebuff,
      description: makeDesc(Math.round(baseVal * 1.35), isDmg ? mult + 2 : isHeal ? mult + 3 : mult, Boolean(opts?.mass) || isBuffOrDebuff),
    },
    expert: {
      manaCost: Math.max(2, baseMana - 2),
      baseValue: Math.round(baseVal * 1.6),
      powerMultiplier: isDmg ? mult + 4 : isHeal ? mult + 5 : mult,
      durationRounds: isBuffOrDebuff ? 8 : undefined,
      massTarget: Boolean(opts?.mass) || isBuffOrDebuff || isHeal,
      description: makeDesc(Math.round(baseVal * 1.6), isDmg ? mult + 4 : isHeal ? mult + 5 : mult, Boolean(opts?.mass) || isBuffOrDebuff || isHeal),
    },
  };
}

function titleCase(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word) => {
      if (!word) return '';
      if (word.includes('-')) {
        return word
          .split('-')
          .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : ''))
          .join('-');
      }
      // Preserve intentional mixed case like "JoAnus" or "T-Baller"
      if (/[a-z][A-Z]/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function singularizeUnit(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^(?:the|a|an|some|our|their)\s+/i, '')
    .replace(/[.!?;:,]+$/g, '')
    .trim();
  if (!cleaned) return '';
  const words = cleaned.split(/\s+/);
  const last = words[words.length - 1];
  let sing = last;
  if (/^[A-Za-z-]{4,}s$/i.test(last) && !/(?:ss|us|is)$/i.test(last)) {
    if (/ies$/i.test(last) && last.length > 4) {
      sing = last.slice(0, -3) + 'y';
    } else if (/(?:ches|shes|xes|zes|oes)$/i.test(last)) {
      sing = last.slice(0, -2);
    } else {
      sing = last.slice(0, -1);
    }
  }
  words[words.length - 1] = sing;
  return titleCase(words.join(' ')).slice(0, 34);
}

function cleanStopwordName(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:a|an|the|my|new|custom)\s+/i, '')
    .replace(/\s+(?:faction|realm|kingdom|clan|order|empire|coven|tribe)$/i, '')
    .replace(/[.!?;:,"']+$/g, '')
    .trim();
}

function extractCustomName(prompt: string, fallback: string): string {
  // 1) "faction name is X" / "name of the faction is X" always wins and ends at punctuation.
  const declared = prompt.match(
    /\b(?:faction(?:'s)?\s+name|name\s+of\s+(?:the|this|my)\s+faction)\s*(?:is|are|=|:|-)?\s*[“"']?([A-Za-z][A-Za-z0-9'-]*(?:[ \t]+[A-Za-z0-9'-]+){0,3})/i,
  );
  if (declared) {
    const cut = declared[1].split(/\s+(?:and|but|who|which|that|they|their|from|with|is|are|a|an|the)\b/i)[0];
    return titleCase(cleanStopwordName(cut));
  }

  // 2) "called/named X" — but ignore ones naming a spell, hero, relic, unit or building.
  const calledRe = /(?:called|named|titled)\s+[“"']?([A-Za-z][A-Za-z0-9\s'-]{1,28})[”"']?/gi;
  let cm: RegExpExecArray | null;
  while ((cm = calledRe.exec(prompt)) !== null) {
    const before = prompt.slice(Math.max(0, cm.index - 50), cm.index);
    if (/\b(?:spell|hero|heroes|artifact|relic|monster|creature|unit|building|town|dwelling|champion|specialty)\b/i.test(before)) continue;
    return titleCase(cleanStopwordName(cm[1]));
  }

  const kv = prompt.match(/\bfaction\s*(?:name)?\s*[:=-]\s*["']?([A-Za-z][A-Za-z0-9\s'-]{1,28})["']?/i);
  if (kv) return titleCase(cleanStopwordName(kv[1]));

  const leadFaction = prompt.match(
    /(?:^|[.!?\n]\s*)(?:the\s+)?([A-Za-z][A-Za-z0-9'-]+(?:\s+[A-Za-z0-9'-]+){0,2})\s+faction\b/i,
  );
  if (leadFaction) {
    const candidate = cleanStopwordName(leadFaction[1]);
    if (candidate && !/^(?:this|that|good|evil|new|my|our|a|an|the)$/i.test(candidate)) {
      return titleCase(candidate);
    }
  }

  const createMatch = prompt.match(
    /\b(?:create|build|make|forge)\s+(?:a|an|the|my)?\s*([A-Za-z][A-Za-z0-9\s'-]{2,26})\s+(?:faction|realm|kingdom|clan|order|empire|coven|tribe)\b/i,
  );
  if (createMatch) {
    const candidate = cleanStopwordName(createMatch[1]);
    if (candidate && !/^(?:new|custom|good|evil|my|our|a|an|the)$/i.test(candidate)) {
      return titleCase(candidate);
    }
  }

  const genericSuffix = prompt.match(
    /^([A-Za-z][A-Za-z0-9'-]+(?:\s+[A-Za-z0-9'-]+){0,2})\s+(?:kingdom|empire|clan|order|coven|tribe|realm|legion|syndicate|guild)\b/i,
  );
  if (genericSuffix) {
    const candidate = cleanStopwordName(genericSuffix[1]);
    if (candidate && !/^(?:a|an|the|my|new|bioluminescent|sunken|floating|celestial)$/i.test(candidate)) {
      return titleCase(genericSuffix[0]);
    }
  }

  return fallback;
}

function deriveFallbackTopicName(prompt: string): string {
  const stop = new Set([
    'a', 'an', 'the', 'of', 'in', 'on', 'with', 'and', 'or', 'for', 'to', 'by', 'is', 'are',
    'this', 'that', 'these', 'those', 'their', 'from', 'into', 'like', 'about', 'faction',
    'realm', 'make', 'create', 'build', 'forge', 'good', 'evil', 'not', 'very', 'always',
    'monsters', 'monster', 'creatures', 'creature', 'units', 'unit', 'heroes', 'hero',
    'spells', 'spell', 'artifacts', 'relics', 'include', 'including', 'dwelling', 'normally',
  ]);
  const words = prompt
    .replace(/[^A-Za-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w.toLowerCase()));
  if (words.length === 0) return 'Custom Realm';
  return titleCase(words.slice(0, 2).join(' ')).slice(0, 32);
}

function capAtBoundary(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastPeriod = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('; '));
  if (lastPeriod >= Math.floor(maxLen * 0.55)) {
    return slice.slice(0, lastPeriod).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.55) ? slice.slice(0, lastSpace) : slice;
  return cut.replace(/[,;:\s—–-]+$/, '').trim();
}

function extractThemePitch(rawPrompt: string, factionName: string): string {
  const sentences = rawPrompt
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const escapedName = factionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const kept: string[] = [];
  for (const s of sentences) {
    // Drop pure faction-name header sentences like "The Sportagen faction."
    if (new RegExp(`^(?:the\\s+)?${escapedName}\\s+faction\\.?$`, 'i').test(s)) continue;
    if (/^faction\s*(?:name)?\s*[:=-]/i.test(s)) continue;
    // Drop structural entity list & directive sentences
    if (/^(?:monsters?|creatures?|units?|troops?|roster|army)\s*(?:include|are|featuring|:|-)/i.test(s)) continue;
    if (/^(?:final\s+tier|tier\s*[1-7])\s*(?:monster|creature|unit)?/i.test(s)) continue;
    if (/^(?:(?:one|two|three|four|five|six|seven|eight|\d+)\s+)?heroes?\b/i.test(s)) continue;
    if (/^(?:spells?|another\s+spell|also\s+(?:a\s+)?spell)\b/i.test(s)) continue;
    if (/^(?:artifacts?|relics?|items?)\s*(?:include|are|featuring|:|-)/i.test(s)) continue;
    if (/^this\s+is\s+a\s+(?:good|evil)\s+faction\b/i.test(s)) continue;
    if (/^normally\s+dwelling\s+in\b/i.test(s)) continue;
    // Drop bare proper-name pairs that immediately followed "Two heroes." (e.g. "Johnsavius and JoAnus.")
    if (/^[A-Za-z][A-Za-z0-9'-]+(?:\s*(?:,|and)\s*[A-Za-z][A-Za-z0-9'-]+)*\.?$/i.test(s) && s.split(/\s+/).length <= 5) continue;

    // Clean filler intros & stray trailing labels
    let cleaned = s
      .replace(/^(?:the\s+)?[A-Za-z][A-Za-z0-9\s'-]{1,28}\s+faction\.\s*/i, '')
      .replace(/^(?:this\s+faction\s+(?:represents|is(?:\s+about)?)|a\s+faction\s+(?:of|about))\s+/i, '')
      .replace(/\s*\byou\s+name(?:\s+it)?\.?$/i, '')
      .replace(/[.!?]+$/, '')
      .trim();

    if (cleaned.length >= 6) kept.push(cleaned);
  }

  return capAtBoundary(kept.join(' — '), 165);
}

interface ParsedSpellSpec {
  name: string;
  desc: string;
  mode: SimpleSpellMode;
  targetType: SpellTargetType;
  tier: SpellTier;
  school: SpellSchool;
  statusEffect?: StatusEffectType;
}

interface ParsedFactionPrompt {
  rawPrompt: string;
  name: string;
  hasExplicitName: boolean;
  alignment: 'Good' | 'Evil';
  hasExplicitAlignment: boolean;
  terrain: TerrainType;
  visualTemplate: CoreFactionId;
  audioTheme: CoreFactionId;
  school: SpellSchool;
  siloResource: ResourceType;
  accentHex: string;
  secondaryHex: string;
  hasExplicitColors: boolean;
  isAthletic: boolean;
  extractedCreatures: string[];
  pinnedTierCreatures: Partial<Record<CreatureTier, string>>;
  extractedHeroes: string[];
  extractedSpells: ParsedSpellSpec[];
  extractedArtifacts: string[];
  hasCustomElements: boolean;
}

function splitMonsterChunk(rawList: string): string[] {
  const withoutFinal = rawList
    .replace(/,?\s*\band\s+(?:the\s+)?(?:final\s+tier|tier\s*[1-7])\b.*$/i, '')
    .replace(/,?\s*(?:the\s+)?(?:final\s+tier|tier\s*[1-7])\s*(?:monster|creature|unit)\b.*$/i, '');

  const primaryParts = withoutFinal
    .split(/[,;\n]+|\s+\band\b\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const result: string[] = [];
  for (const part of primaryParts) {
    // Split run-on phrases where lowercase plural precedes Capitalized unit (e.g. "t-ballers Junior hockey players")
    const capSplit = part.split(/(?<=\b[a-z-]+s)\s+(?=[A-Z])/);
    for (const sub of capSplit) {
      const words = sub.trim().split(/\s+/).filter(Boolean);
      if (words.length >= 4) {
        // Split run-on phrases after plural agent nouns (e.g. "volleyball spikers basketball dunkers overly aggressive parents")
        const agentSplit = sub
          .split(/(?<=\b[a-z-]+(?:ers|ors|ists|parents|players|guards|knights|warriors|archers|mages|beasts|hunters|dragons|spirits|golems|titans))\s+(?=[A-Za-z])/i)
          .map((x) => x.trim())
          .filter(Boolean);
        result.push(...agentSplit);
      } else if (words.length > 0) {
        result.push(sub.trim());
      }
    }
  }

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const item of result) {
    const sing = singularizeUnit(item);
    if (!sing || sing.length < 2) continue;
    const key = sing.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(sing);
    }
  }
  return unique;
}

function parseSpellClause(clause: string, defaultSchool: SpellSchool): ParsedSpellSpec | null {
  const trimmed = clause.trim().replace(/^(?:for|called|named|a|an)\s+/i, '').replace(/[.!]+$/, '').trim();
  if (!trimmed || trimmed.length < 3) return null;

  const splitMatch = trimmed.split(/\s+(?:that|which)\s+|\s+[—–-]\s+|\s*:\s*/i);
  const rawName = (splitMatch[0] ?? trimmed).trim().slice(0, 34);
  const rawEffect = splitMatch.slice(1).join(' ').trim();
  const fullText = `${rawName} ${rawEffect}`.toLowerCase();

  let mode: SimpleSpellMode = 'damage';
  let statusEffect: StatusEffectType | undefined;
  if (/\b(?:heal|heals|healing|cure|cures|restore|restores|mend|mends|revive|snack|snacks|soothe)\b/.test(fullText)) {
    mode = 'heal';
  } else if (/\b(?:damage|damages|inflict|inflicts|blast|burn|strike|bolt|screech|smite|hurt|crush|shock|zap|explode)\b/.test(fullText)) {
    mode = 'damage';
  } else if (/\b(?:slows?|freezes?|curses?|blinds?|weakens?|weakness|berserk|misfortune|sorrow|disrupts?)\b/.test(fullText)) {
    mode = 'debuff';
    statusEffect = /slow|freeze/.test(fullText) ? 'slow' : /blind/.test(fullText) ? 'blind' : /curse/.test(fullText) ? 'curse' : 'weakness';
  } else if (/\b(?:speed|haste|fast|boost|rally|shield|bless|prayer|armor|strength|buff|protect)\b/.test(fullText)) {
    mode = 'buff';
    statusEffect = /shield|armor|protect/.test(fullText) ? 'shield' : /bless/.test(fullText) ? 'bless' : /prayer/.test(fullText) ? 'prayer' : 'haste';
  }

  const isMass = /\b(?:all|every|mass|entire|map|non-)\b/.test(fullText);
  const targetType: SpellTargetType =
    mode === 'damage' || mode === 'debuff'
      ? isMass ? 'all_enemies' : 'single_enemy'
      : isMass ? 'all_allies' : 'single_ally';

  const tier: SpellTier =
    mode === 'damage' && isMass ? 3 : mode === 'heal' && isMass ? 3 : mode === 'damage' ? 2 : 2;
  const school: SpellSchool =
    mode === 'heal' ? 'water' : /fire|burn|screech|flame|lava/.test(fullText) ? 'fire' : /bolt|shock|wind|air|lightning|speed|haste/.test(fullText) ? 'air' : defaultSchool;

  const desc = rawEffect
    ? rawEffect.charAt(0).toUpperCase() + rawEffect.slice(1).replace(/\.?$/, '.')
    : mode === 'heal'
      ? `Restores health to ${isMass ? 'all allied units' : 'an allied unit'}.`
      : mode === 'damage'
        ? `Deals magic damage to ${isMass ? 'all enemy stacks' : 'a target enemy stack'}.`
        : `Applies ${statusEffect ?? mode} to ${isMass ? 'multiple stacks' : 'target stack'}.`;

  return {
    name: titleCase(rawName).slice(0, 34),
    desc: desc.slice(0, 200),
    mode,
    targetType,
    tier,
    school,
    statusEffect,
  };
}

export function parseFactionPrompt(prompt: string): ParsedFactionPrompt {
  const cleanPrompt = prompt.trim();
  const explicitName = extractCustomName(cleanPrompt, '');
  const hasExplicitName = explicitName.length > 0;
  const name = hasExplicitName ? explicitName : deriveFallbackTopicName(cleanPrompt);

  // Alignment: check negations BEFORE bare keywords!
  let alignment: 'Good' | 'Evil' | null = null;
  if (/\bnot\s+evil\b|\bgood\s+faction\b/i.test(cleanPrompt)) {
    alignment = 'Good';
  } else if (/\bnot\s+good\b|\bevil\s+faction\b/i.test(cleanPrompt)) {
    alignment = 'Evil';
  } else if (/\b(?:good|noble|righteous|holy|benevolent|heroic)\b/i.test(cleanPrompt)) {
    alignment = 'Good';
  } else if (/\b(?:evil|dark|wicked|undead|demonic?|corrupt|cursed|hellish|sinister)\b/i.test(cleanPrompt)) {
    alignment = 'Evil';
  }

  const biome = BIOME_RULES.find((b) => b.match.test(cleanPrompt));
  const terrain: TerrainType = biome?.terrain ?? 'grass';
  const visualTemplate: CoreFactionId = biome?.visualTemplate ?? 'castle';
  const audioTheme: CoreFactionId = biome?.audioTheme ?? visualTemplate;
  const school: SpellSchool = biome?.school ?? 'water';
  const siloResource: ResourceType = biome?.silo ?? 'crystal';
  const finalAlignment: 'Good' | 'Evil' = alignment ?? biome?.defaultAlignment ?? 'Good';

  const matchedColors = COLOR_HEX_MAP.filter((c) => c.match.test(cleanPrompt));
  const accentHex = matchedColors[0]?.accent ?? biome?.accent ?? '#38bdf8';
  const secondaryHex = matchedColors[1]?.secondary ?? matchedColors[0]?.secondary ?? biome?.secondary ?? '#1e3a8a';

  const isAthletic = /\b(?:sport\w*|athlet\w*|soccer|basketball|volleyball|hockey|t-ball\w*|superstar|game\s+time)\b/i.test(cleanPrompt);

  // Pinned tier monsters (e.g. "final tier monster is the Superstar", "tier 7: Dragon")
  const pinnedTierCreatures: Partial<Record<CreatureTier, string>> = {};
  const finalTierMatch = cleanPrompt.match(
    /(?:final\s+tier|tier\s*7)\s*(?:monster|creature|unit)?\s*(?:is|are|:)\s*(?:the\s+)?([A-Za-z][A-Za-z0-9\s'-]{1,28}?)(?=[.!?,;\n]|$)/i,
  );
  if (finalTierMatch) {
    const t7 = singularizeUnit(finalTierMatch[1]);
    if (t7) pinnedTierCreatures[7] = t7;
  }
  const tierLineRe = /\btier\s*([1-7])\s*(?:monster|creature|unit)?\s*(?:is|:|-)\s*(?:the\s+)?([A-Za-z][A-Za-z0-9\s'-]{1,26}?)(?=[.!?,;\n]|$)/gi;
  for (const m of cleanPrompt.matchAll(tierLineRe)) {
    const tierNum = Number(m[1]) as CreatureTier;
    const uName = singularizeUnit(m[2]);
    if (tierNum >= 1 && tierNum <= 7 && uName) {
      pinnedTierCreatures[tierNum] = uName;
    }
  }

  // Monster list extraction
  const extractedCreatures: string[] = [];
  const monsterClauseRe = /(?:monsters?|creatures?|units?|troops?|roster|army)\s*(?:include|are|featuring|:|-)\s*([^.!?\n]+)/gi;
  for (const m of cleanPrompt.matchAll(monsterClauseRe)) {
    const parts = splitMonsterChunk(m[1]);
    for (const p of parts) {
      if (!extractedCreatures.some((x) => x.toLowerCase() === p.toLowerCase())) {
        extractedCreatures.push(p);
      }
    }
  }

  // Hero extraction (handles "Two heroes. Johnsavius and JoAnus." and "Heroes: A, B")
  const extractedHeroes: string[] = [];
  const heroClauseRe = /(?:(?:one|two|three|four|five|six|seven|eight|\d+)\s+)?heroes?\s*(?:include|are|named|called|:|-|\.)\s*([^.!?\n]+)/gi;
  for (const m of cleanPrompt.matchAll(heroClauseRe)) {
    const chunks = m[1]
      .split(/[,;&\n]+|\s+\band\b\s+/i)
      .map((s) => s.trim().replace(/^(?:named|called|are|is|include)\s+/i, '').replace(/[.!?,;:"']+$/g, '').trim())
      .filter((s) => s.length >= 2 && s.length <= 32);
    for (const h of chunks) {
      if (/\b(?:spell|monster|creature|artifact|relic|this is|good|evil|dwelling)\b/i.test(h)) continue;
      if (!extractedHeroes.some((x) => x.toLowerCase() === h.toLowerCase())) {
        // Preserve author casing like "Johnsavius" and "JoAnus"
        const formatted = /[A-Z]/.test(h) ? h : titleCase(h);
        extractedHeroes.push(formatted);
      }
    }
  }

  // Spell extraction (handles multiple sentences: "Spells include X... Another spell is for Y...")
  const extractedSpells: ParsedSpellSpec[] = [];
  const spellClauseRe = /(?:spells?\s*(?:include|are|:|-)|another\s+spell\s*(?:is(?:\s+for)?|:|-)|also\s+(?:a\s+)?spell\s*(?:called|named|for|is)?)\s*([^.!?\n]+)/gi;
  for (const m of cleanPrompt.matchAll(spellClauseRe)) {
    // Handle comma-separated simple spell lists only when no "that"/"which" description clause exists
    const rawClause = m[1].trim();
    const subClauses = /\b(?:that|which)\b/i.test(rawClause)
      ? [rawClause]
      : rawClause.split(/[,;\n]+|\s+\band\b\s+(?=(?:the|a|an)?\s*[A-Za-z])/i);
    for (const sc of subClauses) {
      const parsed = parseSpellClause(sc, school);
      if (parsed && !extractedSpells.some((s) => s.name.toLowerCase() === parsed.name.toLowerCase())) {
        extractedSpells.push(parsed);
      }
    }
  }

  // Artifact / Relic extraction
  const extractedArtifacts: string[] = [];
  const artClauseRe = /(?:artifacts?|relics?|items?)\s*(?:include|are|featuring|:|-)\s*([^.!?\n]+)/gi;
  for (const m of cleanPrompt.matchAll(artClauseRe)) {
    const chunks = m[1]
      .split(/[,;\n]+|\s+\band\b\s+/i)
      .map((s) => titleCase(s.replace(/^(?:the|a|an)\s+/i, '').trim()))
      .filter((s) => s.length >= 2 && s.length <= 38);
    for (const a of chunks) {
      if (!extractedArtifacts.some((x) => x.toLowerCase() === a.toLowerCase())) {
        extractedArtifacts.push(a);
      }
    }
  }

  const hasCustomElements =
    hasExplicitName ||
    extractedCreatures.length > 0 ||
    Object.keys(pinnedTierCreatures).length > 0 ||
    extractedHeroes.length > 0 ||
    extractedSpells.length > 0 ||
    extractedArtifacts.length > 0;

  return {
    rawPrompt: cleanPrompt,
    name,
    hasExplicitName,
    alignment: finalAlignment,
    hasExplicitAlignment: alignment !== null,
    terrain,
    visualTemplate,
    audioTheme,
    school,
    siloResource,
    accentHex,
    secondaryHex,
    hasExplicitColors: matchedColors.length > 0,
    isAthletic,
    extractedCreatures,
    pinnedTierCreatures,
    extractedHeroes: extractedHeroes.slice(0, 8),
    extractedSpells: extractedSpells.slice(0, 8),
    extractedArtifacts: extractedArtifacts.slice(0, 6),
    hasCustomElements,
  };
}

function inferUnitAbilities(name: string, tier: CreatureTier, upgraded: boolean): { abilities: CreatureAbilityId[]; shots: number; size: 1 | 2 } {
  const lower = name.toLowerCase();
  const abilities: CreatureAbilityId[] = [];
  let shots = 0;
  let size: 1 | 2 = tier >= 7 ? 2 : 1;

  if (/spiker|archer|pitcher|thrower|sniper|gunner|caster|mage|oracle|marksman|ranger|shooter|bow/.test(lower)) {
    abilities.push('shooter');
    shots = upgraded ? 18 : 12;
    if (upgraded) abilities.push('no_melee_penalty');
  }
  if (/dragon|phoenix|hawk|winged|flying|dunker|aerial|sky|griffin|angels?|bat|wasp|fairy|sprite|imp/.test(lower)) {
    abilities.push('flying');
  }
  if (/dragon/.test(lower)) {
    abilities.push('dragon_breath');
    size = 2;
  }
  if (/aggressive|berserk|fury|rage|assassin|duelist|blade|mom/.test(lower)) {
    abilities.push('double_strike');
  }
  if (/superstar|titan|colossus|leviathan|giant|boss|champion|captain|hero|commander|mvp/.test(lower)) {
    if (tier >= 6) size = 2;
    abilities.push('morale_aura');
  }
  if (/rider|knight|cavalry|lancer|hockey|skater|runner|sprinter/.test(lower)) {
    abilities.push('jousting');
  }
  if (/undead|skeleton|zombie|ghost|wraith|lich|vampire|mummy/.test(lower)) {
    abilities.push('undead');
  }
  if (tier === 7 && upgraded && !abilities.includes('spell_immunity_1_3')) {
    abilities.push('spell_immunity_1_3');
  }
  return { abilities: Array.from(new Set(abilities)), shots, size };
}

const TIER_BASES = [
  { atk: 4, def: 4, minD: 1, maxD: 3, hp: 9, spd: 5, growth: 14, gold: 60, aiVal: 80 },
  { atk: 6, def: 5, minD: 2, maxD: 4, hp: 14, spd: 5, growth: 9, gold: 120, aiVal: 145 },
  { atk: 8, def: 8, minD: 3, maxD: 6, hp: 25, spd: 6, growth: 7, gold: 210, aiVal: 320 },
  { atk: 10, def: 10, minD: 6, maxD: 9, hp: 38, spd: 6, growth: 4, gold: 380, aiVal: 560 },
  { atk: 13, def: 12, minD: 10, maxD: 14, hp: 55, spd: 7, growth: 3, gold: 580, aiVal: 900 },
  { atk: 16, def: 15, minD: 15, maxD: 24, hp: 100, spd: 8, growth: 2, gold: 1100, aiVal: 1680 },
  { atk: 22, def: 22, minD: 35, maxD: 48, hp: 200, spd: 11, growth: 1, gold: 3200, aiVal: 4200 },
];

function buildUpgradeName(baseName: string, tier: CreatureTier, isAthletic: boolean): string {
  const prefixes = isAthletic
    ? ['Varsity', 'Pro', 'All-Star', 'Clutch', 'Elite', 'MVP', 'Hall-of-Fame']
    : ['Veteran', 'Elite', 'Grand', 'Royal', 'High', 'Elder', 'Apex'];
  const prefix = prefixes[tier - 1] ?? 'Elite';
  const combined = `${prefix} ${baseName}`;
  return combined.length <= 36 ? combined : `Pro ${baseName}`.slice(0, 36);
}

function buildBundleFromParsedPrompt(parsed: ParsedFactionPrompt): CustomFactionBundle {
  const factionName = parsed.name;
  const shortName = factionName.split(/\s+/)[0] || 'Realm';
  const factionId = slugifyFactionId(factionName);
  const short = factionId.slice(7, 20);

  // Fill 7 tier slots with pinned units first, then extracted list order, then faction-themed defaults
  const baseSlots: Array<string | undefined> = Array(7).fill(undefined);
  for (let t = 1; t <= 7; t++) {
    const pinned = parsed.pinnedTierCreatures[t as CreatureTier];
    if (pinned) baseSlots[t - 1] = pinned;
  }

  const remainingExtracted = parsed.extractedCreatures.filter(
    (u) => !baseSlots.some((s) => s && s.toLowerCase() === u.toLowerCase()),
  );
  let exIdx = 0;
  for (let i = 0; i < 7 && exIdx < remainingExtracted.length; i++) {
    if (!baseSlots[i]) {
      baseSlots[i] = remainingExtracted[exIdx++];
    }
  }

  const athleticFillers = [
    'Rookie Sprinter',
    'Benchwarmer',
    'Midfield Striker',
    'Linebacker',
    'Varsity Captain',
    'Tournament Coach',
    'League Superstar',
  ];
  const fantasyFillers = [
    `${shortName} Initiate`,
    `${shortName} Scout`,
    `${shortName} Ranger`,
    `${shortName} Warden`,
    `${shortName} Veteran`,
    `${shortName} Champion`,
    `${shortName} Sovereign`,
  ];

  const creatures: CreatureDefinition[] = [];
  const dwellingNames: string[] = [];
  for (let i = 0; i < 7; i++) {
    const tier = (i + 1) as CreatureTier;
    const tb = TIER_BASES[i];
    const baseName = baseSlots[i] || (parsed.isAthletic ? athleticFillers[i] : fantasyFillers[i]);
    const upgName = buildUpgradeName(baseName, tier, parsed.isAthletic);
    const baseId = `custom_${short}_${baseName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` as CreatureDefinition['id'];
    const upgId = `custom_${short}_${upgName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` as CreatureDefinition['id'];
    const baseTrait = inferUnitAbilities(baseName, tier, false);
    const upgTrait = inferUnitAbilities(upgName, tier, true);
    const rareCost = tier === 7 ? { [parsed.siloResource]: 1 } : {};
    const rareCostUpg = tier === 7 ? { [parsed.siloResource]: 2 } : {};

    dwellingNames.push(
      parsed.isAthletic
        ? tier === 7 ? `${baseName} Arena` : `${baseName} Court`
        : tier === 7 ? `${baseName} Sanctum` : `${baseName} Hall`,
    );

    creatures.push({
      id: baseId,
      name: baseName,
      pluralName: baseName.endsWith('s') ? baseName : `${baseName}s`,
      faction: factionId,
      tier,
      upgraded: false,
      baseCreatureId: baseId,
      upgradesTo: upgId,
      size: baseTrait.size,
      attack: tb.atk,
      defense: tb.def,
      minDamage: tb.minD,
      maxDamage: tb.maxD,
      hp: tb.hp,
      speed: tb.spd,
      shots: baseTrait.shots,
      weeklyGrowth: tb.growth,
      aiValue: tb.aiVal,
      fightValue: Math.round(tb.aiVal * 0.85),
      cost: { gold: tb.gold, ...rareCost },
      abilities: baseTrait.abilities,
      description: `Tier ${tier} ${factionName} unit fighting for the realm.`,
    });
    creatures.push({
      id: upgId,
      name: upgName,
      pluralName: upgName.endsWith('s') ? upgName : `${upgName}s`,
      faction: factionId,
      tier,
      upgraded: true,
      baseCreatureId: baseId,
      size: upgTrait.size,
      attack: tb.atk + 2,
      defense: tb.def + 2,
      minDamage: Math.ceil(tb.minD * 1.25),
      maxDamage: Math.ceil(tb.maxD * 1.25),
      hp: Math.round(tb.hp * 1.25),
      speed: tb.spd + 1,
      shots: Math.max(baseTrait.shots, upgTrait.shots),
      weeklyGrowth: tb.growth,
      aiValue: Math.round(tb.aiVal * 1.3),
      fightValue: Math.round(tb.aiVal * 1.1),
      cost: { gold: Math.round(tb.gold * 1.28), ...rareCostUpg },
      abilities: upgTrait.abilities,
      description: `Upgraded Tier ${tier} champion of ${factionName}.`,
    });
  }

  // Spells
  const spellSpecs: ParsedSpellSpec[] =
    parsed.extractedSpells.length > 0
      ? parsed.extractedSpells
      : parsed.isAthletic
        ? [
            { name: 'Coach Whistle', desc: 'Rallies allied units with renewed speed.', mode: 'buff', targetType: 'all_allies', tier: 2, school: 'air', statusEffect: 'haste' },
            { name: 'Power Play', desc: 'Unleashes a forceful strike against an enemy stack.', mode: 'damage', targetType: 'single_enemy', tier: 2, school: 'fire' },
          ]
        : [
            { name: `${shortName} Bolt`, desc: `Strikes a target enemy with ${shortName} energy.`, mode: 'damage', targetType: 'single_enemy', tier: 2, school: parsed.school },
            { name: `${shortName} Renewal`, desc: `Restores health to wounded ${factionName} allies.`, mode: 'heal', targetType: 'single_ally', tier: 2, school: 'water' },
            { name: `${shortName} Surge`, desc: `Empowers allied stacks with swift battlefield speed.`, mode: 'buff', targetType: 'all_allies', tier: 3, school: 'air', statusEffect: 'haste' },
          ];

  const spells: SpellDefinition[] = spellSpecs.map((sp) => {
    const id = `custom_spell_${short}_${sp.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` as SpellDefinition['id'];
    const isMass = sp.targetType === 'all_enemies' || sp.targetType === 'all_allies';
    return {
      id,
      name: sp.name,
      school: sp.school,
      tier: sp.tier,
      context: 'combat',
      targetType: sp.targetType,
      description: sp.desc,
      isDamageSpell: sp.mode === 'damage',
      healAmount: sp.mode === 'heal',
      statusEffect: sp.statusEffect,
      vfxColorHex: parsed.accentHex,
      factionAffinity: factionId,
      scaling: buildSpellScaling(sp.mode, sp.tier, { mass: isMass, statusEffect: sp.statusEffect }),
    };
  });

  const themePitch = extractThemePitch(parsed.rawPrompt, factionName);
  const terrainLabel = parsed.terrain === 'grass' ? 'woodland' : parsed.terrain;

  // Heroes: honor exact list if user named them; otherwise synthesize 4 themed heroes
  const heroDefs: Array<{ name: string; title: string; cls: HeroClassId; label: string; bio: string }> =
    parsed.extractedHeroes.length > 0
      ? parsed.extractedHeroes.map((hName, i) => ({
          name: hName,
          title: i % 2 === 0 ? `Captain of ${factionName}` : `Strategist of ${factionName}`,
          cls: parsed.alignment === 'Evil' ? (i % 2 === 0 ? 'death_knight' : 'necromancer') : (i % 2 === 0 ? 'knight' : 'druid'),
          label: parsed.isAthletic ? (i % 2 === 0 ? 'Team Captain' : 'Playcaller') : (i % 2 === 0 ? 'Marshal' : 'Mystic'),
          bio: parsed.isAthletic
            ? `${hName} rallies ${factionName}'s ${terrainLabel} athletic family squads, balancing nonstop tournament runs with ${i % 2 === 0 ? 'fearless sideline leadership' : 'clutch game-day tactics'}.`
            : themePitch
              ? `${hName} leads ${factionName} across the ${terrainLabel} frontier, championing ${capAtBoundary(themePitch, 96).replace(/\.$/, '')}.`
              : `${hName} leads the forces of ${factionName} across the ${terrainLabel} realms.`,
        }))
      : [
          { name: `${shortName} Marshal`, title: `Vanguard of ${factionName}`, cls: parsed.alignment === 'Evil' ? 'death_knight' : 'knight', label: 'Marshal', bio: `Battle-hardened commander sworn to ${factionName}.` },
          { name: `${shortName} Seer`, title: `Spellkeeper of ${factionName}`, cls: parsed.alignment === 'Evil' ? 'necromancer' : 'wizard', label: 'Seer', bio: `Master of ${factionName}'s signature magic.` },
          { name: `${shortName} Scout`, title: `Pathfinder of ${factionName}`, cls: 'ranger', label: 'Scout', bio: `Swift outrider patrolling the ${terrainLabel} borders.` },
          { name: `${shortName} Elder`, title: `Keeper of ${factionName}`, cls: 'druid', label: 'Elder', bio: `Guards the ancient banners and traditions of ${factionName}.` },
        ];

  const heroes: HeroTemplate[] = heroDefs.map((h, i) => ({
    id: `custom_${short}_hero_${h.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    name: h.name,
    title: h.title,
    faction: factionId,
    heroClass: h.cls,
    heroClassLabel: h.label,
    biography: h.bio,
    startingStats:
      i % 2 === 0
        ? { attack: 2, defense: 2, power: 1, knowledge: 1 }
        : { attack: 1, defense: 1, power: 2, knowledge: 2 },
    startingSkills:
      i % 2 === 0
        ? [{ skillId: 'offense', level: 'basic' }, { skillId: 'leadership', level: 'basic' }]
        : [{ skillId: 'wisdom', level: 'basic' }, { skillId: `${parsed.school}_magic` as HeroTemplate['startingSkills'][0]['skillId'], level: 'basic' }],
    startingSpells: spells.length ? [spells[i % spells.length].id] : ['magic_arrow'],
    startingArmy: [
      { creatureId: creatures[0].id, count: 16 },
      { creatureId: creatures[2].id, count: 6 },
      { creatureId: creatures[4].id, count: 2 },
    ],
    specialty: {
      kind: i % 2 === 0 ? 'creature' : 'spell',
      targetId: i % 2 === 0 ? creatures[0].id : spells[0]?.id,
      label: i % 2 === 0 ? creatures[0].pluralName : spells[0]?.name ?? 'Magic',
      description:
        i % 2 === 0
          ? `Boosts ${creatures[0].pluralName} as ${h.name} gains levels.`
          : `Amplifies ${spells[0]?.name ?? 'signature magic'} effectiveness.`,
      perLevelBonus: 0.05,
    },
    portraitPalette: [parsed.accentHex, parsed.secondaryHex, '#0f172a'],
  }));

  // Artifacts / Relics
  const artifacts: ArtifactDefinition[] =
    parsed.extractedArtifacts.length > 0
      ? parsed.extractedArtifacts.map((aName, idx) => ({
          id: `custom_${short}_art_${aName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          name: aName,
          slotType: (idx % 3 === 0 ? 'weapon' : idx % 3 === 1 ? 'misc' : 'ring') as ArtifactSlotType,
          rarity: idx === 0 ? 'major' : 'relic',
          cost: idx === 0 ? 6000 : 12000,
          description: `Signature relic forged for ${factionName}.`,
          effects: [{ kind: 'primary_stat', stat: idx % 2 === 0 ? 'attack' : 'power', value: idx === 0 ? 3 : 4 }],
        }))
      : parsed.isAthletic
        ? [
            {
              id: `custom_${short}_art_golden_trophy`,
              name: 'Golden Trophy',
              slotType: 'misc',
              rarity: 'major',
              cost: 6000,
              description: 'Grants +3 Attack to the proud bearer.',
              effects: [{ kind: 'primary_stat', stat: 'attack', value: 3 }],
            },
            {
              id: `custom_${short}_art_championship_ring`,
              name: 'Championship Ring',
              slotType: 'ring',
              rarity: 'relic',
              cost: 12000,
              description: 'Grants +3 Spell Power to the champion.',
              effects: [{ kind: 'primary_stat', stat: 'power', value: 3 }],
            },
          ]
        : [
            {
              id: `custom_${short}_art_crest`,
              name: `${shortName} Crest`,
              slotType: 'misc',
              rarity: 'major',
              cost: 6000,
              description: `Grants +2 Attack to heroes of ${factionName}.`,
              effects: [{ kind: 'primary_stat', stat: 'attack', value: 2 }],
            },
            {
              id: `custom_${short}_art_crown`,
              name: `Crown of ${shortName}`,
              slotType: 'helm',
              rarity: 'relic',
              cost: 12000,
              description: `Grants +3 Spell Power to leaders of ${factionName}.`,
              effects: [{ kind: 'primary_stat', stat: 'power', value: 3 }],
            },
          ];

  // Dwellings + Specials
  const buildings: BuildingDefinition[] = [];
  dwellingNames.forEach((dName, idx) => {
    const tier = (idx + 1) as CreatureTier;
    buildings.push({
      id: `dwelling_${tier}` as BuildingDefinition['id'],
      name: dName,
      faction: factionId,
      category: 'dwelling',
      description: `Recruits ${creatures[idx * 2].pluralName}.`,
      cost: {},
      prerequisites: [],
      dwellingTier: tier,
      upgradedDwelling: false,
      creatureId: creatures[idx * 2].id,
    });
    buildings.push({
      id: `dwelling_${tier}_upg` as BuildingDefinition['id'],
      name: `Upg. ${dName}`,
      faction: factionId,
      category: 'dwelling',
      description: `Recruits ${creatures[idx * 2 + 1].pluralName}.`,
      cost: {},
      prerequisites: [`dwelling_${tier}` as BuildingDefinition['id']],
      dwellingTier: tier,
      upgradedDwelling: true,
      creatureId: creatures[idx * 2 + 1].id,
    });
  });

  const specials: Array<{ name: string; desc: string; kind: 'visit_stat_bonus' | 'allied_morale_aura' | 'mage_guild_extra_spell'; stat?: 'attack' | 'power'; amount: number }> = parsed.isAthletic
    ? [
        { name: 'Training Field', desc: 'Visiting heroes permanently gain +1 Attack once.', kind: 'visit_stat_bonus', stat: 'attack', amount: 1 },
        { name: 'Booster Club Hall', desc: 'Raises defending army morale by +2.', kind: 'allied_morale_aura', amount: 2 },
      ]
    : [
        { name: `${shortName} Armory`, desc: 'Visiting heroes permanently gain +1 Attack once.', kind: 'visit_stat_bonus', stat: 'attack', amount: 1 },
        { name: `${shortName} Archive`, desc: 'Adds 1 bonus spell to every Mage Guild level.', kind: 'mage_guild_extra_spell', amount: 1 },
      ];

  for (const sp of specials) {
    buildings.push({
      id: `custom_bldg_${short}_${sp.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` as BuildingDefinition['id'],
      name: sp.name,
      faction: factionId,
      category: 'special',
      description: sp.desc,
      cost: { gold: 2500, wood: 5, ore: 5 },
      prerequisites: ['fort'],
      specialEffect:
        sp.kind === 'visit_stat_bonus'
          ? { kind: 'visit_stat_bonus', stat: sp.stat ?? 'attack', amount: sp.amount }
          : sp.kind === 'mage_guild_extra_spell'
            ? { kind: 'mage_guild_extra_spell' }
            : { kind: 'allied_morale_aura', amount: sp.amount },
    });
  }

  const townNames = parsed.isAthletic
    ? [`${shortName} Stadium`, `Home Turf`, `Victory Park`, `Championship Field`, `Highland Courts`, `All-Star Arena`]
    : [`${shortName} Citadel`, `High ${shortName}`, `${shortName} Keep`, `New ${shortName}`, `${shortName} Spire`, `Dawnwatch`];

  const heroLead =
    heroes.length >= 2
      ? `${heroes[0].name} and ${heroes[1].name}`
      : heroes[0]?.name ?? `${shortName} champions`;
  const firstUnit = creatures[0]?.pluralName ?? 'footmen';
  const lastUnit = creatures[creatures.length - 2]?.name ?? creatures[creatures.length - 1]?.name ?? 'champion';
  const pitchSentence = themePitch
    ? `A ${parsed.alignment} ${terrainLabel} faction built around ${capAtBoundary(themePitch, 128).replace(/[.!]+$/, '')}.`
    : parsed.isAthletic
      ? `A ${parsed.alignment} ${terrainLabel} faction riffing on the nonstop modern athletic family chasing the next game.`
      : `A ${parsed.alignment} ${terrainLabel} faction rising across the ${terrainLabel} frontier.`;
  const descCandidate = `${pitchSentence} Led by ${heroLead}, their roster marches from ${firstUnit} to the ${lastUnit}.`;
  const desc = descCandidate.length <= 240
    ? descCandidate
    : `${capAtBoundary(descCandidate, 236).replace(/[.!]+$/, '')}.`;

  const motifHints = parsed.isAthletic
    ? 'athletic jerseys, team pennants, championship trophies, whistles, balls/sticks/hoops, and field-side banners blended into painterly woodland fantasy architecture and armor'
    : themePitch
      ? `costumes, heraldic banners, weaponry, and ${terrainLabel} architecture directly evoking ${capAtBoundary(themePitch, 110).replace(/[.!]+$/, '')}`
      : `cohesive ${parsed.alignment.toLowerCase()} heraldry, weathered armor, and ${terrainLabel} architecture`;
  const designNotes = `${factionName} (${parsed.alignment} ${terrainLabel} realm) visual direction: ${motifHints}. Palette: primary ${parsed.accentHex}, secondary ${parsed.secondaryHex}. Keep all creatures, heroes, icons, and town buildings unmistakably grounded in this theme.`;

  return validateAndNormalizeFactionBundle({
    id: factionId,
    conceptPrompt: parsed.rawPrompt,
    visualTemplate: parsed.visualTemplate,
    audioTheme: parsed.audioTheme,
    designNotes,
    meta: {
      id: factionId,
      name: factionName,
      subtitle: parsed.isAthletic ? 'Modern Athletic Family Realm' : `Realm of ${factionName}`,
      alignment: parsed.alignment,
      nativeTerrain: parsed.terrain,
      accentHex: parsed.accentHex,
      secondaryHex: parsed.secondaryHex,
      grailBuildingName: parsed.isAthletic ? 'Grand Championship Cup' : `${shortName} Monument`,
      grailBonusKind: parsed.alignment === 'Evil' ? 'attack' : 'morale',
      resourceSiloResource: parsed.siloResource,
      resourceSiloAmount: 1,
      isCustom: true,
      visualTemplate: parsed.visualTemplate,
      audioTheme: parsed.audioTheme,
      description: desc,
      townNames,
    },
    townNames,
    creatures,
    heroes,
    spells,
    artifacts,
    buildings,
  }).value;
}

function buildBundleFromTheme(pack: ThemePack, conceptPrompt: string, nameOverride?: string): CustomFactionBundle {
  const factionName = nameOverride || pack.name;
  const factionId = slugifyFactionId(factionName);
  const short = factionId.slice(7, 20);

  const creatures: CreatureDefinition[] = [];
  pack.roster.forEach((slot, idx) => {
    const tier = (idx + 1) as CreatureTier;
    const tb = TIER_BASES[idx];
    const baseId = `custom_${short}_${slot.base.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` as CreatureDefinition['id'];
    const upgId = `custom_${short}_${slot.upg.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` as CreatureDefinition['id'];
    const rareCost = tier === 7 ? { [pack.siloResource]: 1 } : {};
    const rareCostUpg = tier === 7 ? { [pack.siloResource]: 2 } : {};

    creatures.push({
      id: baseId,
      name: slot.base,
      pluralName: slot.base.endsWith('s') ? slot.base : `${slot.base}s`,
      faction: factionId,
      tier,
      upgraded: false,
      baseCreatureId: baseId,
      upgradesTo: upgId,
      size: slot.size ?? 1,
      attack: tb.atk,
      defense: tb.def,
      minDamage: tb.minD,
      maxDamage: tb.maxD,
      hp: tb.hp,
      speed: tb.spd,
      shots: slot.shots ?? 0,
      weeklyGrowth: tb.growth,
      aiValue: tb.aiVal,
      fightValue: Math.round(tb.aiVal * 0.85),
      cost: { gold: tb.gold, ...rareCost },
      abilities: slot.abilities,
      description: slot.baseDesc,
    });
    creatures.push({
      id: upgId,
      name: slot.upg,
      pluralName: slot.upg.endsWith('s') ? slot.upg : `${slot.upg}s`,
      faction: factionId,
      tier,
      upgraded: true,
      baseCreatureId: baseId,
      size: slot.size ?? 1,
      attack: tb.atk + 2,
      defense: tb.def + 2,
      minDamage: Math.ceil(tb.minD * 1.25),
      maxDamage: Math.ceil(tb.maxD * 1.25),
      hp: Math.round(tb.hp * 1.25),
      speed: tb.spd + 1,
      shots: slot.upgShots ?? slot.shots ?? 0,
      weeklyGrowth: tb.growth,
      aiValue: Math.round(tb.aiVal * 1.3),
      fightValue: Math.round(tb.aiVal * 1.1),
      cost: { gold: Math.round(tb.gold * 1.28), ...rareCostUpg },
      abilities: slot.upgAbilities,
      description: slot.upgDesc,
    });
  });

  const spells: SpellDefinition[] = pack.spells.map((sp) => {
    const id = `custom_spell_${short}_${sp.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` as SpellDefinition['id'];
    const mode: SimpleSpellMode = sp.mode === 'heal' ? 'heal' : sp.mode === 'buff' ? 'buff' : 'damage';
    const isDmg = mode === 'damage';
    const isHeal = mode === 'heal';
    const isBuff = mode === 'buff';
    return {
      id,
      name: sp.name,
      school: pack.school,
      tier: sp.tier,
      context: 'combat',
      targetType: isDmg ? 'single_enemy' : 'single_ally',
      description: sp.desc,
      isDamageSpell: isDmg,
      healAmount: isHeal,
      statusEffect: isBuff ? 'haste' : undefined,
      chainBounces: sp.mode === 'chain' ? 4 : undefined,
      vfxColorHex: pack.accentHex,
      factionAffinity: factionId,
      scaling: buildSpellScaling(mode, sp.tier, { statusEffect: isBuff ? 'haste' : undefined }),
    };
  });

  const heroes: HeroTemplate[] = pack.heroes.map((h, i) => ({
    id: `custom_${short}_hero_${h.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    name: h.name,
    title: h.title,
    faction: factionId,
    heroClass: h.cls,
    heroClassLabel: h.label,
    biography: h.bio,
    startingStats:
      i % 2 === 0
        ? { attack: 1, defense: 1, power: 2, knowledge: 2 }
        : { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills:
      i % 2 === 0
        ? [{ skillId: 'wisdom', level: 'basic' }, { skillId: `${pack.school}_magic` as HeroTemplate['startingSkills'][0]['skillId'], level: 'basic' }]
        : [{ skillId: 'offense', level: 'basic' }, { skillId: 'leadership', level: 'basic' }],
    startingSpells: spells.length ? [spells[i % spells.length].id] : ['magic_arrow'],
    startingArmy: [
      { creatureId: creatures[0].id, count: 16 },
      { creatureId: creatures[2].id, count: 6 },
      { creatureId: creatures[4].id, count: 2 },
    ],
    specialty: {
      kind: i % 2 === 0 ? 'spell' : 'creature',
      targetId: i % 2 === 0 ? spells[0]?.id : creatures[0].id,
      label: i % 2 === 0 ? spells[0]?.name ?? 'Magic' : creatures[0].pluralName,
      description: i % 2 === 0 ? `Amplifies ${spells[0]?.name ?? 'signature magic'} effectiveness.` : `Boosts ${creatures[0].pluralName} as ${h.name} gains levels.`,
      perLevelBonus: 0.05,
    },
    portraitPalette: [pack.accentHex, pack.secondaryHex, '#0f172a'],
  }));

  const artifacts: ArtifactDefinition[] = pack.artifacts.map((a) => ({
    id: `custom_${short}_art_${a.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    name: a.name,
    slotType: a.slot,
    rarity: a.rarity,
    cost: a.rarity === 'relic' ? 12000 : a.rarity === 'major' ? 6000 : 3000,
    description: a.desc,
    effects: [{ kind: 'primary_stat', stat: a.stat, value: a.val }],
  }));

  const buildings: BuildingDefinition[] = [];
  pack.dwellingNames.forEach((dName, idx) => {
    const tier = (idx + 1) as CreatureTier;
    buildings.push({
      id: `dwelling_${tier}` as BuildingDefinition['id'],
      name: dName,
      faction: factionId,
      category: 'dwelling',
      description: `Recruits ${creatures[idx * 2].pluralName}.`,
      cost: {},
      prerequisites: [],
      dwellingTier: tier,
      upgradedDwelling: false,
      creatureId: creatures[idx * 2].id,
    });
    buildings.push({
      id: `dwelling_${tier}_upg` as BuildingDefinition['id'],
      name: `Upg. ${dName}`,
      faction: factionId,
      category: 'dwelling',
      description: `Recruits ${creatures[idx * 2 + 1].pluralName}.`,
      cost: {},
      prerequisites: [`dwelling_${tier}` as BuildingDefinition['id']],
      dwellingTier: tier,
      upgradedDwelling: true,
      creatureId: creatures[idx * 2 + 1].id,
    });
  });

  pack.specials.forEach((sp) => {
    buildings.push({
      id: `custom_bldg_${short}_${sp.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` as BuildingDefinition['id'],
      name: sp.name,
      faction: factionId,
      category: 'special',
      description: sp.desc,
      cost: { gold: 2500, wood: 5, ore: 5 },
      prerequisites: ['fort'],
      specialEffect:
        sp.kind === 'visit_stat_bonus'
          ? { kind: 'visit_stat_bonus', stat: sp.stat ?? 'power', amount: sp.amount }
          : sp.kind === 'daily_gold_interest_pct'
            ? { kind: 'daily_gold_interest_pct', pct: sp.amount }
            : sp.kind === 'mage_guild_extra_spell'
              ? { kind: 'mage_guild_extra_spell' }
              : sp.kind === 'allied_morale_aura'
                ? { kind: 'allied_morale_aura', amount: sp.amount }
                : { kind: 'scouting_radius_bonus', amount: sp.amount },
    });
  });

  return validateAndNormalizeFactionBundle({
    id: factionId,
    conceptPrompt,
    visualTemplate: pack.visualTemplate,
    audioTheme: pack.audioTheme,
    designNotes: `Synthesized offline from the "${pack.name}" archetype with balanced Tier 1–7 curves.`,
    meta: {
      id: factionId,
      name: factionName,
      subtitle: pack.subtitle,
      alignment: pack.alignment,
      nativeTerrain: pack.terrain,
      accentHex: pack.accentHex,
      secondaryHex: pack.secondaryHex,
      grailBuildingName: pack.grailName,
      grailBonusKind: pack.grailBonus,
      resourceSiloResource: pack.siloResource,
      resourceSiloAmount: 1,
      isCustom: true,
      visualTemplate: pack.visualTemplate,
      audioTheme: pack.audioTheme,
      description: pack.description,
      townNames: pack.townNames,
    },
    townNames: pack.townNames,
    creatures,
    heroes,
    spells,
    artifacts,
    buildings,
  }).value;
}

export function synthesizeFactionFromPrompt(prompt: string, _seed = 0): CustomFactionBundle {
  const cleanPrompt = prompt.trim() || 'A mythic sunken coral empire called Tidebound Atlantis';
  const parsed = parseFactionPrompt(cleanPrompt);
  const matchedPack = THEME_PACKS.find((p) => p.match.test(cleanPrompt));

  // Only delegate to a curated starter pack when the prompt genuinely matches that pack
  // AND has no custom faction name, creatures, heroes, spells, or artifacts requested.
  if (matchedPack && !parsed.hasCustomElements) {
    return buildBundleFromTheme(matchedPack, cleanPrompt, matchedPack.name);
  }

  return buildBundleFromParsedPrompt(parsed);
}

export function createBlankCustomFaction(name = 'My Custom Faction'): CustomFactionBundle {
  const cleanName = titleCase(name.trim() || 'My Custom Faction').slice(0, 38);
  const short = slugifyFactionId(cleanName).slice(7, 20);
  const factionId = slugifyFactionId(cleanName);

  const tierLabels = ['Initiate', 'Scout', 'Skirmisher', 'Warden', 'Knight', 'Champion', 'Avatar'];
  const creatures: CreatureDefinition[] = [];
  const buildings: BuildingDefinition[] = [];

  for (let i = 0; i < 7; i++) {
    const tier = (i + 1) as CreatureTier;
    const tb = TIER_BASES[i];
    const baseName = `${tierLabels[i]}`;
    const upgName = `Elite ${tierLabels[i]}`;
    const baseId = `custom_${short}_t${tier}` as CreatureDefinition['id'];
    const upgId = `custom_${short}_t${tier}_upg` as CreatureDefinition['id'];

    creatures.push({
      id: baseId,
      name: baseName,
      pluralName: `${baseName}s`,
      faction: factionId,
      tier,
      upgraded: false,
      baseCreatureId: baseId,
      upgradesTo: upgId,
      size: tier === 7 ? 2 : 1,
      attack: tb.atk,
      defense: tb.def,
      minDamage: tb.minD,
      maxDamage: tb.maxD,
      hp: tb.hp,
      speed: tb.spd,
      shots: tier === 2 ? 12 : 0,
      weeklyGrowth: tb.growth,
      aiValue: tb.aiVal,
      fightValue: Math.round(tb.aiVal * 0.85),
      cost: { gold: tb.gold, ...(tier === 7 ? { gems: 1 } : {}) },
      abilities: tier === 2 ? ['shooter'] : tier === 7 ? ['flying'] : [],
      description: `Tier ${tier} unit — click to rename and customize stats.`,
    });
    creatures.push({
      id: upgId,
      name: upgName,
      pluralName: `${upgName}s`,
      faction: factionId,
      tier,
      upgraded: true,
      baseCreatureId: baseId,
      size: tier === 7 ? 2 : 1,
      attack: tb.atk + 2,
      defense: tb.def + 2,
      minDamage: Math.ceil(tb.minD * 1.25),
      maxDamage: Math.ceil(tb.maxD * 1.25),
      hp: Math.round(tb.hp * 1.25),
      speed: tb.spd + 1,
      shots: tier === 2 ? 16 : 0,
      weeklyGrowth: tb.growth,
      aiValue: Math.round(tb.aiVal * 1.3),
      fightValue: Math.round(tb.aiVal * 1.1),
      cost: { gold: Math.round(tb.gold * 1.28), ...(tier === 7 ? { gems: 2 } : {}) },
      abilities: tier === 2 ? ['shooter', 'no_melee_penalty'] : tier === 7 ? ['flying', 'morale_aura'] : [],
      description: `Upgraded Tier ${tier} unit — click to rename and customize stats.`,
    });
    buildings.push({
      id: `dwelling_${tier}` as BuildingDefinition['id'],
      name: `Tier ${tier} Hall`,
      faction: factionId,
      category: 'dwelling',
      description: `Recruits ${baseName}s.`,
      cost: {},
      prerequisites: [],
      dwellingTier: tier,
      upgradedDwelling: false,
      creatureId: baseId,
    });
    buildings.push({
      id: `dwelling_${tier}_upg` as BuildingDefinition['id'],
      name: `Upg. Tier ${tier} Hall`,
      faction: factionId,
      category: 'dwelling',
      description: `Recruits ${upgName}s.`,
      cost: {},
      prerequisites: [`dwelling_${tier}` as BuildingDefinition['id']],
      dwellingTier: tier,
      upgradedDwelling: true,
      creatureId: upgId,
    });
  }

  const spells: SpellDefinition[] = [
    {
      id: `custom_spell_${short}_bolt` as SpellDefinition['id'],
      name: 'Signature Bolt',
      school: 'fire',
      tier: 1,
      context: 'combat',
      targetType: 'single_enemy',
      description: 'Deals focused magic damage to a single enemy stack.',
      isDamageSpell: true,
      vfxColorHex: '#f59e0b',
      factionAffinity: factionId,
      scaling: buildSpellScaling('damage', 1),
    },
    {
      id: `custom_spell_${short}_mend` as SpellDefinition['id'],
      name: 'Rallying Mend',
      school: 'water',
      tier: 2,
      context: 'combat',
      targetType: 'single_ally',
      description: 'Restores HP to a wounded allied stack.',
      healAmount: true,
      vfxColorHex: '#38bdf8',
      factionAffinity: factionId,
      scaling: buildSpellScaling('heal', 2),
    },
  ];

  const heroes: HeroTemplate[] = [
    {
      id: `custom_${short}_hero_champion`,
      name: 'First Captain',
      title: `Commander of ${cleanName}`,
      faction: factionId,
      heroClass: 'knight',
      heroClassLabel: 'Captain',
      biography: 'Starter martial hero — customize name, stats, spells, and army in the Heroes tab.',
      startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
      startingSkills: [{ skillId: 'offense', level: 'basic' }, { skillId: 'leadership', level: 'basic' }],
      startingSpells: [spells[0].id],
      startingArmy: [
        { creatureId: creatures[0].id, count: 16 },
        { creatureId: creatures[2].id, count: 6 },
      ],
      specialty: {
        kind: 'creature',
        targetId: creatures[0].id,
        label: creatures[0].pluralName,
        description: `Boosts ${creatures[0].pluralName} per hero level.`,
        perLevelBonus: 0.05,
      },
      portraitPalette: ['#d4af37', '#1e3a8a', '#0f172a'],
    },
    {
      id: `custom_${short}_hero_mystic`,
      name: 'First Mystic',
      title: `Mage of ${cleanName}`,
      faction: factionId,
      heroClass: 'wizard',
      heroClassLabel: 'Mystic',
      biography: 'Starter spellcaster hero — customize name, stats, spells, and army in the Heroes tab.',
      startingStats: { attack: 1, defense: 1, power: 2, knowledge: 2 },
      startingSkills: [{ skillId: 'wisdom', level: 'basic' }, { skillId: 'water_magic', level: 'basic' }],
      startingSpells: [spells[1].id],
      startingArmy: [
        { creatureId: creatures[0].id, count: 14 },
        { creatureId: creatures[2].id, count: 5 },
      ],
      specialty: {
        kind: 'spell',
        targetId: spells[1].id,
        label: spells[1].name,
        description: `Amplifies ${spells[1].name} effectiveness.`,
        perLevelBonus: 0.05,
      },
      portraitPalette: ['#38bdf8', '#0c4a6e', '#0f172a'],
    },
  ];

  const artifacts: ArtifactDefinition[] = [
    {
      id: `custom_${short}_art_sigil`,
      name: 'Founder Sigil',
      slotType: 'misc',
      rarity: 'major',
      cost: 6000,
      description: 'Grants +2 Attack.',
      effects: [{ kind: 'primary_stat', stat: 'attack', value: 2 }],
    },
    {
      id: `custom_${short}_art_banner`,
      name: 'Banner of Resolve',
      slotType: 'cape',
      rarity: 'minor',
      cost: 3000,
      description: 'Grants +1 Morale.',
      effects: [{ kind: 'morale', value: 1 }],
    },
  ];

  buildings.push(
    {
      id: `custom_bldg_${short}_training_yard` as BuildingDefinition['id'],
      name: 'Training Yard',
      faction: factionId,
      category: 'special',
      description: 'Visiting heroes permanently gain +1 Attack once.',
      cost: { gold: 2500, wood: 5, ore: 5 },
      prerequisites: ['fort'],
      specialEffect: { kind: 'visit_stat_bonus', stat: 'attack', amount: 1 },
    },
    {
      id: `custom_bldg_${short}_archive` as BuildingDefinition['id'],
      name: 'Spell Archive',
      faction: factionId,
      category: 'special',
      description: 'Adds 1 bonus spell to every Mage Guild level.',
      cost: { gold: 2500, wood: 5, ore: 5 },
      prerequisites: ['fort'],
      specialEffect: { kind: 'mage_guild_extra_spell' },
    },
  );

  return validateAndNormalizeFactionBundle({
    id: factionId,
    conceptPrompt: `Blank editable template for ${cleanName}.`,
    visualTemplate: 'castle',
    audioTheme: 'castle',
    designNotes: 'Blank faction ready for manual editing across all tabs.',
    meta: {
      id: factionId,
      name: cleanName,
      subtitle: 'Custom Realm',
      alignment: 'Good',
      nativeTerrain: 'grass',
      accentHex: '#d4af37',
      secondaryHex: '#1e3a8a',
      grailBuildingName: `${cleanName} Monument`,
      grailBonusKind: 'morale',
      resourceSiloResource: 'gems',
      resourceSiloAmount: 1,
      isCustom: true,
      visualTemplate: 'castle',
      audioTheme: 'castle',
      description: 'Start editing your faction name, creatures, heroes, spells, relics, and buildings in the Showcase tabs.',
      townNames: [`${cleanName} Citadel`, `High Keep`, `New Haven`, `Dawn Spire`],
    },
    townNames: [`${cleanName} Citadel`, `High Keep`, `New Haven`, `Dawn Spire`],
    creatures,
    heroes,
    spells,
    artifacts,
    buildings,
  }).value;
}

export function applyOfflineEditTurn(
  bundle: CustomFactionBundle,
  userMessage: string,
  _activeStage: BuilderStage,
): AdvisorTurnResult {
  const msg = userMessage.trim();
  const lower = msg.toLowerCase();
  const suggestions = [
    'Make Tier 7 a flying dragon with dragon breath',
    'Shift colors to emerald and antique gold',
    'Give heroes stronger starting armies',
  ];

  // 1. Targeted tier edit (e.g., "Make Tier 7 a flying dragon with dragon breath")
  const tierMatch = msg.match(/\b(?:tier\s*([1-7])|final\s+tier)\b/i);
  if (tierMatch && msg.length < 160 && !/\b(?:monsters?|creatures?)\s+include\b/i.test(msg)) {
    const tier = (tierMatch[1] ? Number(tierMatch[1]) : 7) as CreatureTier;
    const isDragon = /\bdragon\b/i.test(msg);
    const wantsFly = /\bfly(?:ing)?|wings?\b/i.test(msg) || isDragon;
    const wantsBreath = /\bbreath\b/i.test(msg) || isDragon;
    const wantsShoot = /\bshoot(?:er)?|ranged|archer\b/i.test(msg);
    const wantsDouble = /\bdouble\s*strike\b/i.test(msg);
    const renameMatch = msg.match(/(?:tier\s*[1-7]|final\s+tier)\s+(?:into|to|a|an)?\s*([A-Za-z][A-Za-z0-9\s'-]{2,26}?)(?:\s+with\b|[.!]|$)/i);

    const creatures = bundle.creatures.map((c) => {
      if (c.tier !== tier) return c;
      const abilities = new Set<CreatureAbilityId>(c.abilities);
      if (wantsFly) abilities.add('flying');
      if (wantsBreath) abilities.add('dragon_breath');
      if (wantsShoot) abilities.add('shooter');
      if (wantsDouble) abilities.add('double_strike');
      let nextName = c.name;
      if (renameMatch) {
        const raw = renameMatch[1].replace(/\b(?:flying|ranged|stronger|faster|bigger)\b/gi, '').trim();
        if (raw.length >= 3) {
          const baseTitle = titleCase(raw);
          nextName = c.upgraded ? `Elder ${baseTitle}`.slice(0, 36) : baseTitle.slice(0, 36);
        }
      }
      return {
        ...c,
        name: nextName,
        pluralName: nextName.endsWith('s') ? nextName : `${nextName}s`,
        size: isDragon ? (2 as const) : c.size,
        abilities: Array.from(abilities),
        shots: wantsShoot ? Math.max(12, c.shots) : c.shots,
        hp: /\bstronger|tougher|tank/i.test(msg) ? Math.round(c.hp * 1.15) : c.hp,
        speed: /\bfaster|quick/i.test(msg) ? Math.min(18, c.speed + 2) : c.speed,
      };
    });

    const next = applyFactionPatch(bundle, { creatures });
    return {
      reply: `Updated Tier ${tier} creatures on "${bundle.meta.name}"${isDragon ? ' into flying dragons with dragon breath' : ''}.`,
      suggestedPrompts: suggestions,
      patch: { creatures: next.creatures },
      appliedSummary: summarizeBundleChanges(bundle, next),
      offlineFallback: true,
    };
  }

  // 2. Color shift (e.g., "Shift colors to emerald and antique gold")
  if (/\b(?:colou?rs?|palette|theme\s+colou?r)\b/i.test(lower)) {
    const matched = COLOR_HEX_MAP.filter((c) => c.match.test(msg));
    if (matched.length > 0) {
      const accentHex = matched[0].accent;
      const secondaryHex = matched[1]?.secondary ?? matched[0].secondary;
      const next = applyFactionPatch(bundle, { meta: { accentHex, secondaryHex } });
      return {
        reply: `Shifted "${bundle.meta.name}" palette to ${matched.map((m) => m.name).slice(0, 2).join(' & ')} (${accentHex} / ${secondaryHex}).`,
        suggestedPrompts: suggestions,
        patch: { meta: { accentHex, secondaryHex } },
        appliedSummary: summarizeBundleChanges(bundle, next),
        offlineFallback: true,
      };
    }
  }

  // 3. Stronger starting armies
  if (/\b(?:stronger|bigger|boost|more)\b.*\barm(?:y|ies)\b/i.test(lower)) {
    const heroes = bundle.heroes.map((h) => ({
      ...h,
      startingArmy: h.startingArmy.map((slot) => ({
        ...slot,
        count: Math.min(60, Math.max(slot.count + 4, Math.round(slot.count * 1.35))),
      })),
    }));
    const next = applyFactionPatch(bundle, { heroes });
    return {
      reply: `Boosted starting army counts for all ${heroes.length} heroes of "${bundle.meta.name}".`,
      suggestedPrompts: suggestions,
      patch: { heroes },
      appliedSummary: summarizeBundleChanges(bundle, next),
      offlineFallback: true,
    };
  }

  // 4. Add Hero
  const addHeroMatch = msg.match(/\badd\s+(?:a\s+|an\s+)?hero\s+(?:named\s+|called\s+)?([A-Za-z][A-Za-z0-9\s'-]{1,28})/i);
  if (addHeroMatch && bundle.heroes.length < 8) {
    const hName = addHeroMatch[1].replace(/[.!]+$/, '').trim();
    const short = bundle.id.slice(7, 20);
    const newHero: HeroTemplate = {
      id: `custom_${short}_hero_${hName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: /[A-Z]/.test(hName) ? hName : titleCase(hName),
      title: `Champion of ${bundle.meta.name}`,
      faction: bundle.id,
      heroClass: bundle.meta.alignment === 'Evil' ? 'death_knight' : 'knight',
      heroClassLabel: 'Champion',
      biography: `Newly recruited champion sworn to ${bundle.meta.name}.`,
      startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
      startingSkills: [{ skillId: 'offense', level: 'basic' }, { skillId: 'leadership', level: 'basic' }],
      startingSpells: bundle.spells.length ? [bundle.spells[0].id] : ['magic_arrow'],
      startingArmy: [{ creatureId: bundle.creatures[0].id, count: 16 }, { creatureId: bundle.creatures[2].id, count: 6 }],
      specialty: {
        kind: 'creature',
        targetId: bundle.creatures[0].id,
        label: bundle.creatures[0].pluralName,
        description: `Boosts ${bundle.creatures[0].pluralName} per level.`,
        perLevelBonus: 0.05,
      },
      portraitPalette: [bundle.meta.accentHex, bundle.meta.secondaryHex, '#0f172a'],
    };
    const next = applyFactionPatch(bundle, { heroes: [...bundle.heroes, newHero] });
    return {
      reply: `Added hero "${newHero.name}" to "${bundle.meta.name}".`,
      suggestedPrompts: suggestions,
      patch: { heroes: next.heroes },
      appliedSummary: summarizeBundleChanges(bundle, next),
      offlineFallback: true,
    };
  }

  // 5. Add Spell
  const addSpellMatch = msg.match(/\badd\s+(?:a\s+|an\s+)?spell\s+(?:named\s+|called\s+)?(.+)/i);
  if (addSpellMatch && bundle.spells.length < 8) {
    const parsed = parseSpellClause(addSpellMatch[1], 'water');
    if (parsed) {
      const short = bundle.id.slice(7, 20);
      const isMass = parsed.targetType === 'all_enemies' || parsed.targetType === 'all_allies';
      const newSpell: SpellDefinition = {
        id: `custom_spell_${short}_${parsed.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` as SpellDefinition['id'],
        name: parsed.name,
        school: parsed.school,
        tier: parsed.tier,
        context: 'combat',
        targetType: parsed.targetType,
        description: parsed.desc,
        isDamageSpell: parsed.mode === 'damage',
        healAmount: parsed.mode === 'heal',
        statusEffect: parsed.statusEffect,
        vfxColorHex: bundle.meta.accentHex,
        factionAffinity: bundle.id,
        scaling: buildSpellScaling(parsed.mode, parsed.tier, { mass: isMass, statusEffect: parsed.statusEffect }),
      };
      const next = applyFactionPatch(bundle, { spells: [...bundle.spells, newSpell] });
      return {
        reply: `Inscribed new spell "${newSpell.name}" (${newSpell.targetType.replace(/_/g, ' ')}) into "${bundle.meta.name}".`,
        suggestedPrompts: suggestions,
        patch: { spells: next.spells },
        appliedSummary: summarizeBundleChanges(bundle, next),
        offlineFallback: true,
      };
    }
  }

  // 6. Add Relic / Artifact
  const addArtMatch = msg.match(/\badd\s+(?:a\s+|an\s+)?(?:relic|artifact)\s+(?:named\s+|called\s+)?([A-Za-z][A-Za-z0-9\s'-]{1,34})/i);
  if (addArtMatch && bundle.artifacts.length < 6) {
    const aName = titleCase(addArtMatch[1].replace(/[.!]+$/, '').trim());
    const short = bundle.id.slice(7, 20);
    const newArt: ArtifactDefinition = {
      id: `custom_${short}_art_${aName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: aName,
      slotType: 'misc',
      rarity: 'major',
      cost: 6000,
      description: `Grants +3 Attack to heroes of ${bundle.meta.name}.`,
      effects: [{ kind: 'primary_stat', stat: 'attack', value: 3 }],
    };
    const next = applyFactionPatch(bundle, { artifacts: [...bundle.artifacts, newArt] });
    return {
      reply: `Forged relic "${newArt.name}" for "${bundle.meta.name}".`,
      suggestedPrompts: suggestions,
      patch: { artifacts: next.artifacts },
      appliedSummary: summarizeBundleChanges(bundle, next),
      offlineFallback: true,
    };
  }

  // 7. Rename / alignment / terrain quick commands
  const renameFactionMatch = msg.match(/\brename\s+(?:the\s+)?faction\s+(?:to\s+)?["']?([A-Za-z][A-Za-z0-9\s'-]{1,32})["']?/i);
  if (renameFactionMatch) {
    const nextName = titleCase(renameFactionMatch[1].replace(/[.!]+$/, ''));
    const next = applyFactionPatch(bundle, { meta: { name: nextName } });
    return {
      reply: `Renamed your faction to "${nextName}".`,
      suggestedPrompts: suggestions,
      patch: { meta: { name: nextName } },
      appliedSummary: summarizeBundleChanges(bundle, next),
      offlineFallback: true,
    };
  }

  if (/\b(?:alignment|make\s+it)\b.*\b(good|evil)\b/i.test(lower) && msg.length < 60) {
    const alignment: 'Good' | 'Evil' = /\bevil\b/i.test(lower) ? 'Evil' : 'Good';
    const next = applyFactionPatch(bundle, { meta: { alignment } });
    return {
      reply: `Set "${bundle.meta.name}" alignment to ${alignment}.`,
      suggestedPrompts: suggestions,
      patch: { meta: { alignment } },
      appliedSummary: summarizeBundleChanges(bundle, next),
      offlineFallback: true,
    };
  }

  const terrainMatch = msg.match(/\bterrain\s+(?:to\s+)?(grass|woodlands?|forest|snow|sand|desert|swamp|rough|lava|subterranean|underground)\b/i);
  if (terrainMatch) {
    const biome = BIOME_RULES.find((b) => b.match.test(terrainMatch[1]));
    const nativeTerrain: TerrainType = biome?.terrain ?? 'grass';
    const next = applyFactionPatch(bundle, {
      visualTemplate: biome?.visualTemplate ?? bundle.visualTemplate,
      meta: { nativeTerrain },
    });
    return {
      reply: `Changed "${bundle.meta.name}" homeland terrain to ${nativeTerrain}.`,
      suggestedPrompts: suggestions,
      patch: { visualTemplate: next.visualTemplate, meta: { nativeTerrain } },
      appliedSummary: summarizeBundleChanges(bundle, next),
      offlineFallback: true,
    };
  }

  // 8. Full faction description -> forge a brand-new faction cleanly (replaceBundle: true!)
  if (msg.split(/\s+/).length >= 4 || /\bfaction\b/i.test(lower)) {
    const forged = synthesizeFactionFromPrompt(msg, msg.length);
    return {
      reply: `Forged "${forged.meta.name}" locally from your prompt with ${forged.creatures.length} units, ${forged.heroes.length} heroes, ${forged.spells.length} spells, and ${forged.artifacts.length} relics. Inspect or fine-tune any tab on the right, or click Save & Play!`,
      suggestedPrompts: suggestions,
      appliedSummary: summarizeBundleChanges(null, forged),
      patch: forged,
      replaceBundle: true,
      offlineFallback: true,
    };
  }

  return {
    reply: `Local Mode couldn't match a specific edit for "${msg}". Try naming a faction/units/heroes/spells, or try commands like "Make Tier 7 a flying dragon", "Shift colors to emerald and gold", "Add hero Aria", or "Add spell Firestorm that damages all enemies".`,
    suggestedPrompts: suggestions,
    offlineFallback: true,
  };
}

export function getStarterFactionBlueprints(): CustomFactionBundle[] {
  return [
    buildBundleFromTheme(
      THEME_PACKS[0],
      'Sunken bioluminescent coral empire wielding tidal magic, reef phalanxes, and sea leviathans.',
    ),
    buildBundleFromTheme(
      THEME_PACKS[1],
      'Floating brass clockwork sky-citadel with steam automata, voltaic tesla casters, and airship dreadnoughts.',
    ),
    buildBundleFromTheme(
      THEME_PACKS[2],
      'Celestial order of starweavers commanding comet archers, crystal sentinels, and supernova phoenixes.',
    ),
  ];
}
