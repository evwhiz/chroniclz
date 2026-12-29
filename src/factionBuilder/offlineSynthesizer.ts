// =============================================================================
// Custom Faction Builder — Offline Theme Synthesizer & Starter Blueprints
// =============================================================================
// 100% Node-safe (no DOM, React, or PixiJS imports).
// Generates complete, balanced, illustrated 14-creature / 4-hero / 3-spell /
// 2-relic / 3-special-building factions offline with zero API calls.

import type {
  ArtifactDefinition,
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
  TerrainType,
} from '../core';
import { slugifyFactionId, validateAndNormalizeFactionBundle } from './validator';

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

function extractCustomName(prompt: string, fallback: string): string {
  const m = prompt.match(/(?:called|named|titled)\s+["']?([A-Za-z][A-Za-z0-9\s'-]{2,26})["']?/i);
  if (m) return m[1].trim();
  return fallback;
}

function buildBundleFromTheme(pack: ThemePack, conceptPrompt: string, nameOverride?: string): CustomFactionBundle {
  const factionName = nameOverride || pack.name;
  const factionId = slugifyFactionId(factionName);
  const short = factionId.slice(7, 20);

  const tierBases = [
    { atk: 4, def: 4, minD: 1, maxD: 3, hp: 9, spd: 5, growth: 14, gold: 60, aiVal: 80 },
    { atk: 6, def: 5, minD: 2, maxD: 4, hp: 14, spd: 5, growth: 9, gold: 120, aiVal: 145 },
    { atk: 8, def: 8, minD: 3, maxD: 6, hp: 25, spd: 6, growth: 7, gold: 210, aiVal: 320 },
    { atk: 10, def: 10, minD: 6, maxD: 9, hp: 38, spd: 6, growth: 4, gold: 380, aiVal: 560 },
    { atk: 13, def: 12, minD: 10, maxD: 14, hp: 55, spd: 7, growth: 3, gold: 580, aiVal: 900 },
    { atk: 16, def: 15, minD: 15, maxD: 24, hp: 100, spd: 8, growth: 2, gold: 1100, aiVal: 1680 },
    { atk: 22, def: 22, minD: 35, maxD: 48, hp: 200, spd: 11, growth: 1, gold: 3200, aiVal: 4200 },
  ];

  const creatures: CreatureDefinition[] = [];
  pack.roster.forEach((slot, idx) => {
    const tier = (idx + 1) as CreatureTier;
    const tb = tierBases[idx];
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
    const isDmg = sp.mode === 'damage' || sp.mode === 'chain';
    const isHeal = sp.mode === 'heal';
    const isBuff = sp.mode === 'buff';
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
      scaling: {
        none: {
          manaCost: 5 + sp.tier * 2,
          baseValue: isDmg ? 15 + sp.tier * 18 : isHeal ? 20 + sp.tier * 10 : 3,
          powerMultiplier: isDmg ? 12 + sp.tier * 4 : isHeal ? 15 : 0,
          durationRounds: isBuff ? 4 : undefined,
          description: isDmg ? `Deals ${15 + sp.tier * 18} + ${12 + sp.tier * 4}×Power damage.` : isHeal ? `Heals ${20 + sp.tier * 10} + 15×Power HP.` : '+3 Speed to target ally.',
        },
        basic: {
          manaCost: 4 + sp.tier * 2,
          baseValue: isDmg ? 20 + sp.tier * 20 : isHeal ? 25 + sp.tier * 12 : 4,
          powerMultiplier: isDmg ? 12 + sp.tier * 4 : isHeal ? 15 : 0,
          durationRounds: isBuff ? 5 : undefined,
          description: isDmg ? `Deals ${20 + sp.tier * 20} + ${12 + sp.tier * 4}×Power damage.` : isHeal ? `Heals ${25 + sp.tier * 12} + 15×Power HP.` : '+4 Speed to target ally.',
        },
        advanced: {
          manaCost: 4 + sp.tier * 2,
          baseValue: isDmg ? 30 + sp.tier * 24 : isHeal ? 35 + sp.tier * 15 : 4,
          powerMultiplier: isDmg ? 14 + sp.tier * 4 : isHeal ? 18 : 0,
          durationRounds: isBuff ? 6 : undefined,
          massTarget: isBuff,
          description: isDmg ? `Deals ${30 + sp.tier * 24} + ${14 + sp.tier * 4}×Power damage.` : isHeal ? `Heals & cures ${35 + sp.tier * 15} + 18×Power HP.` : '+4 Speed to all allied stacks.',
        },
        expert: {
          manaCost: 3 + sp.tier * 2,
          baseValue: isDmg ? 40 + sp.tier * 28 : isHeal ? 45 + sp.tier * 18 : 5,
          powerMultiplier: isDmg ? 16 + sp.tier * 4 : isHeal ? 20 : 0,
          durationRounds: isBuff ? 8 : undefined,
          massTarget: isBuff || isHeal,
          description: isDmg ? `Deals ${40 + sp.tier * 28} + ${16 + sp.tier * 4}×Power damage.` : isHeal ? `Mass heals & cures ${45 + sp.tier * 18} + 20×Power HP.` : '+5 Speed to all allied stacks.',
        },
      },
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
    designNotes: `Synthesized offline from the "${pack.name}" archetype with balanced Tier 1–7 curves and custom layered SVG artwork.`,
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

export function synthesizeFactionFromPrompt(prompt: string, seed = 0): CustomFactionBundle {
  const cleanPrompt = prompt.trim() || 'A mythic sunken coral empire called Tidebound Atlantis';
  const matched =
    THEME_PACKS.find((p) => p.match.test(cleanPrompt)) ??
    THEME_PACKS[Math.abs(seed) % THEME_PACKS.length];
  const customName = extractCustomName(cleanPrompt, matched.name);
  return buildBundleFromTheme(matched, cleanPrompt, customName);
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
