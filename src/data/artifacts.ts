// =============================================================================
// Artifacts Data — 51 Classic HoMM III Artifacts Across All Paper-Doll Slots
// =============================================================================

import type { ArtifactDefinition, ArtifactId, ArtifactRarity } from '../core/types';

export const ARTIFACTS: Record<ArtifactId, ArtifactDefinition> = {
  // ---------------------------------------------------------------------------
  // HELM (5)
  // ---------------------------------------------------------------------------
  helm_of_the_alabaster_unicorn: {
    id: 'helm_of_the_alabaster_unicorn',
    name: 'Helm of the Alabaster Unicorn',
    slotType: 'helm',
    rarity: 'treasure',
    cost: 1000,
    description: '+1 Knowledge.',
    effects: [{ kind: 'primary_stat', stat: 'knowledge', value: 1 }],
  },
  skull_helmet: {
    id: 'skull_helmet',
    name: 'Skull Helmet',
    slotType: 'helm',
    rarity: 'treasure',
    cost: 3000,
    description: '+2 Knowledge.',
    effects: [{ kind: 'primary_stat', stat: 'knowledge', value: 2 }],
  },
  helm_of_chaos: {
    id: 'helm_of_chaos',
    name: 'Helm of Chaos',
    slotType: 'helm',
    rarity: 'minor',
    cost: 4000,
    description: '+3 Knowledge.',
    effects: [{ kind: 'primary_stat', stat: 'knowledge', value: 3 }],
  },
  crown_of_dragontooth: {
    id: 'crown_of_dragontooth',
    name: 'Crown of Dragontooth',
    slotType: 'helm',
    rarity: 'relic',
    cost: 8000,
    description: '+4 Spell Power and +4 Knowledge.',
    effects: [
      { kind: 'primary_stat', stat: 'power', value: 4 },
      { kind: 'primary_stat', stat: 'knowledge', value: 4 },
    ],
  },
  spellbinders_hat: {
    id: 'spellbinders_hat',
    name: "Spellbinder's Hat",
    slotType: 'helm',
    rarity: 'relic',
    cost: 30000,
    description: 'Grants the wearer access to all level 5 spells (including Fly, Dimension Door, and Implosion).',
    effects: [
      { kind: 'grant_spell', spellId: 'fly', value: 1 },
      { kind: 'grant_spell', spellId: 'dimension_door', value: 1 },
      { kind: 'grant_spell', spellId: 'implosion', value: 1 },
      { kind: 'primary_stat', stat: 'knowledge', value: 2 },
    ],
  },

  // ---------------------------------------------------------------------------
  // CAPE (5)
  // ---------------------------------------------------------------------------
  cape_of_conjuring: {
    id: 'cape_of_conjuring',
    name: 'Cape of Conjuring',
    slotType: 'cape',
    rarity: 'treasure',
    cost: 1500,
    description: 'Increases the duration of all hero combat spells by +3 rounds.',
    effects: [{ kind: 'spell_duration', value: 3 }],
  },
  vampires_cowl: {
    id: 'vampires_cowl',
    name: "Vampire's Cowl",
    slotType: 'cape',
    rarity: 'minor',
    cost: 4000,
    description: 'Increases Necromancy skill effectiveness by +10%.',
    effects: [{ kind: 'necromancy_pct', value: 0.1 }],
  },
  surcoat_of_counterpoise: {
    id: 'surcoat_of_counterpoise',
    name: 'Surcoat of Counterpoise',
    slotType: 'cape',
    rarity: 'major',
    cost: 4000,
    description: 'Grants +10% Magic Resistance to all allied troops.',
    effects: [{ kind: 'magic_resistance_pct', value: 0.1 }],
  },
  cape_of_velocity: {
    id: 'cape_of_velocity',
    name: 'Cape of Velocity',
    slotType: 'cape',
    rarity: 'major',
    cost: 10000,
    description: 'Increases the combat Speed of all allied troops by +2.',
    effects: [{ kind: 'speed', value: 2 }],
  },
  angel_wings: {
    id: 'angel_wings',
    name: 'Angel Wings',
    slotType: 'cape',
    rarity: 'relic',
    cost: 20000,
    description: 'Grants permanent flight over all adventure map terrain and obstacles.',
    effects: [{ kind: 'grant_spell', spellId: 'fly', value: 1 }],
  },

  // ---------------------------------------------------------------------------
  // NECK (5)
  // ---------------------------------------------------------------------------
  amulet_of_the_undertaker: {
    id: 'amulet_of_the_undertaker',
    name: 'Amulet of the Undertaker',
    slotType: 'neck',
    rarity: 'treasure',
    cost: 2000,
    description: 'Increases Necromancy skill effectiveness by +5%.',
    effects: [{ kind: 'necromancy_pct', value: 0.05 }],
  },
  necklace_of_swiftness: {
    id: 'necklace_of_swiftness',
    name: 'Necklace of Swiftness',
    slotType: 'neck',
    rarity: 'treasure',
    cost: 5000,
    description: 'Increases the combat Speed of all allied troops by +1.',
    effects: [{ kind: 'speed', value: 1 }],
  },
  garniture_of_interference: {
    id: 'garniture_of_interference',
    name: 'Garniture of Interference',
    slotType: 'neck',
    rarity: 'major',
    cost: 2000,
    description: 'Grants +5% Magic Resistance to all allied troops.',
    effects: [{ kind: 'magic_resistance_pct', value: 0.05 }],
  },
  statesmans_medal: {
    id: 'statesmans_medal',
    name: "Statesman's Medal",
    slotType: 'neck',
    rarity: 'major',
    cost: 5000,
    description: 'Reduces surrender costs and boosts Diplomacy, plus +1 Knowledge.',
    effects: [{ kind: 'primary_stat', stat: 'knowledge', value: 1 }],
  },
  celestial_necklace_of_bliss: {
    id: 'celestial_necklace_of_bliss',
    name: 'Celestial Necklace of Bliss',
    slotType: 'neck',
    rarity: 'relic',
    cost: 12000,
    description: 'Increases all four Primary Skills by +3.',
    effects: [
      { kind: 'primary_stat', stat: 'attack', value: 3 },
      { kind: 'primary_stat', stat: 'defense', value: 3 },
      { kind: 'primary_stat', stat: 'power', value: 3 },
      { kind: 'primary_stat', stat: 'knowledge', value: 3 },
    ],
  },

  // ---------------------------------------------------------------------------
  // WEAPON (5)
  // ---------------------------------------------------------------------------
  centaurs_axe: {
    id: 'centaurs_axe',
    name: "Centaur's Axe",
    slotType: 'weapon',
    rarity: 'treasure',
    cost: 2000,
    description: '+2 Attack.',
    effects: [{ kind: 'primary_stat', stat: 'attack', value: 2 }],
  },
  blackshard_of_the_dead_knight: {
    id: 'blackshard_of_the_dead_knight',
    name: 'Blackshard of the Dead Knight',
    slotType: 'weapon',
    rarity: 'minor',
    cost: 3000,
    description: '+3 Attack.',
    effects: [{ kind: 'primary_stat', stat: 'attack', value: 3 }],
  },
  ogres_club_of_havoc: {
    id: 'ogres_club_of_havoc',
    name: "Ogre's Club of Havoc",
    slotType: 'weapon',
    rarity: 'major',
    cost: 5000,
    description: '+5 Attack.',
    effects: [{ kind: 'primary_stat', stat: 'attack', value: 5 }],
  },
  sword_of_hellfire: {
    id: 'sword_of_hellfire',
    name: 'Sword of Hellfire',
    slotType: 'weapon',
    rarity: 'major',
    cost: 6000,
    description: '+6 Attack.',
    effects: [{ kind: 'primary_stat', stat: 'attack', value: 6 }],
  },
  titans_gladius: {
    id: 'titans_gladius',
    name: "Titan's Gladius",
    slotType: 'weapon',
    rarity: 'relic',
    cost: 10000,
    description: '+12 Attack, -3 Defense.',
    effects: [
      { kind: 'primary_stat', stat: 'attack', value: 12 },
      { kind: 'primary_stat', stat: 'defense', value: -3 },
    ],
  },

  // ---------------------------------------------------------------------------
  // SHIELD (4)
  // ---------------------------------------------------------------------------
  shield_of_the_dwarven_lords: {
    id: 'shield_of_the_dwarven_lords',
    name: 'Shield of the Dwarven Lords',
    slotType: 'shield',
    rarity: 'treasure',
    cost: 2000,
    description: '+2 Defense.',
    effects: [{ kind: 'primary_stat', stat: 'defense', value: 2 }],
  },
  shield_of_the_yawning_dead: {
    id: 'shield_of_the_yawning_dead',
    name: 'Shield of the Yawning Dead',
    slotType: 'shield',
    rarity: 'minor',
    cost: 3000,
    description: '+3 Defense.',
    effects: [{ kind: 'primary_stat', stat: 'defense', value: 3 }],
  },
  targ_of_the_rampaging_ogre: {
    id: 'targ_of_the_rampaging_ogre',
    name: 'Targ of the Rampaging Ogre',
    slotType: 'shield',
    rarity: 'major',
    cost: 5000,
    description: '+5 Defense.',
    effects: [{ kind: 'primary_stat', stat: 'defense', value: 5 }],
  },
  sentinels_shield: {
    id: 'sentinels_shield',
    name: "Sentinel's Shield",
    slotType: 'shield',
    rarity: 'relic',
    cost: 10000,
    description: '+12 Defense, -3 Attack.',
    effects: [
      { kind: 'primary_stat', stat: 'defense', value: 12 },
      { kind: 'primary_stat', stat: 'attack', value: -3 },
    ],
  },

  // ---------------------------------------------------------------------------
  // TORSO (4)
  // ---------------------------------------------------------------------------
  breastplate_of_petrified_wood: {
    id: 'breastplate_of_petrified_wood',
    name: 'Breastplate of Petrified Wood',
    slotType: 'torso',
    rarity: 'treasure',
    cost: 1000,
    description: '+1 Spell Power.',
    effects: [{ kind: 'primary_stat', stat: 'power', value: 1 }],
  },
  rib_cage: {
    id: 'rib_cage',
    name: 'Rib Cage',
    slotType: 'torso',
    rarity: 'minor',
    cost: 3000,
    description: '+2 Spell Power.',
    effects: [{ kind: 'primary_stat', stat: 'power', value: 2 }],
  },
  armor_of_wonder: {
    id: 'armor_of_wonder',
    name: 'Armor of Wonder',
    slotType: 'torso',
    rarity: 'minor',
    cost: 4000,
    description: '+1 to all four Primary Skills.',
    effects: [
      { kind: 'primary_stat', stat: 'attack', value: 1 },
      { kind: 'primary_stat', stat: 'defense', value: 1 },
      { kind: 'primary_stat', stat: 'power', value: 1 },
      { kind: 'primary_stat', stat: 'knowledge', value: 1 },
    ],
  },
  titans_cuirass: {
    id: 'titans_cuirass',
    name: "Titan's Cuirass",
    slotType: 'torso',
    rarity: 'relic',
    cost: 10000,
    description: '+10 Spell Power, -2 Knowledge.',
    effects: [
      { kind: 'primary_stat', stat: 'power', value: 10 },
      { kind: 'primary_stat', stat: 'knowledge', value: -2 },
    ],
  },

  // ---------------------------------------------------------------------------
  // RING (5)
  // ---------------------------------------------------------------------------
  ring_of_vitality: {
    id: 'ring_of_vitality',
    name: 'Ring of Vitality',
    slotType: 'ring',
    rarity: 'treasure',
    cost: 5000,
    description: 'Increases allied creature vitality (+1 Defense and +1 Morale).',
    effects: [
      { kind: 'primary_stat', stat: 'defense', value: 1 },
      { kind: 'morale', value: 1 },
    ],
  },
  equestrians_gloves: {
    id: 'equestrians_gloves',
    name: "Equestrian's Gloves",
    slotType: 'ring',
    rarity: 'minor',
    cost: 3000,
    description: 'Grants +300 daily adventure map land movement points.',
    effects: [{ kind: 'movement', value: 300 }],
  },
  ring_of_the_wayfarer: {
    id: 'ring_of_the_wayfarer',
    name: 'Ring of the Wayfarer',
    slotType: 'ring',
    rarity: 'major',
    cost: 5000,
    description: 'Increases the combat Speed of all allied troops by +1.',
    effects: [{ kind: 'speed', value: 1 }],
  },
  still_eye_of_the_dragon: {
    id: 'still_eye_of_the_dragon',
    name: 'Still Eye of the Dragon',
    slotType: 'ring',
    rarity: 'treasure',
    cost: 2000,
    description: 'Grants +1 Morale and +1 Luck.',
    effects: [
      { kind: 'morale', value: 1 },
      { kind: 'luck', value: 1 },
    ],
  },
  ring_of_infinite_gems: {
    id: 'ring_of_infinite_gems',
    name: 'Ring of Infinite Gems',
    slotType: 'ring',
    rarity: 'major',
    cost: 5000,
    description: 'Produces +1 Gems per day for the kingdom.',
    effects: [{ kind: 'daily_resource', resource: 'gems', value: 1 }],
  },

  // ---------------------------------------------------------------------------
  // FEET (4)
  // ---------------------------------------------------------------------------
  boots_of_speed: {
    id: 'boots_of_speed',
    name: 'Boots of Speed',
    slotType: 'feet',
    rarity: 'minor',
    cost: 6000,
    description: 'Grants +600 daily adventure map land movement points.',
    effects: [{ kind: 'movement', value: 600 }],
  },
  dead_mans_boots: {
    id: 'dead_mans_boots',
    name: "Dead Man's Boots",
    slotType: 'feet',
    rarity: 'major',
    cost: 6000,
    description: 'Increases Necromancy skill effectiveness by +15%.',
    effects: [{ kind: 'necromancy_pct', value: 0.15 }],
  },
  boots_of_polarity: {
    id: 'boots_of_polarity',
    name: 'Boots of Polarity',
    slotType: 'feet',
    rarity: 'relic',
    cost: 6000,
    description: 'Grants +15% Magic Resistance to all allied troops.',
    effects: [{ kind: 'magic_resistance_pct', value: 0.15 }],
  },
  sandals_of_the_saint: {
    id: 'sandals_of_the_saint',
    name: 'Sandals of the Saint',
    slotType: 'feet',
    rarity: 'relic',
    cost: 8000,
    description: 'Increases all four Primary Skills by +2.',
    effects: [
      { kind: 'primary_stat', stat: 'attack', value: 2 },
      { kind: 'primary_stat', stat: 'defense', value: 2 },
      { kind: 'primary_stat', stat: 'power', value: 2 },
      { kind: 'primary_stat', stat: 'knowledge', value: 2 },
    ],
  },

  // ---------------------------------------------------------------------------
  // MISC (14 — Tomes, Economy, Bows, Utility, Shackles of War)
  // ---------------------------------------------------------------------------
  clover_of_fortune: {
    id: 'clover_of_fortune',
    name: 'Clover of Fortune',
    slotType: 'misc',
    rarity: 'treasure',
    cost: 1000,
    description: '+1 Luck.',
    effects: [{ kind: 'luck', value: 1 }],
  },
  glyph_of_gallantry: {
    id: 'glyph_of_gallantry',
    name: 'Glyph of Gallantry',
    slotType: 'misc',
    rarity: 'treasure',
    cost: 1000,
    description: '+1 Morale.',
    effects: [{ kind: 'morale', value: 1 }],
  },
  charm_of_mana: {
    id: 'charm_of_mana',
    name: 'Charm of Mana',
    slotType: 'misc',
    rarity: 'treasure',
    cost: 500,
    description: 'Regenerates +1 extra Spell Point per day.',
    effects: [{ kind: 'mana_regen', value: 1 }],
  },
  bow_of_elven_cherrywood: {
    id: 'bow_of_elven_cherrywood',
    name: 'Bow of Elven Cherrywood',
    slotType: 'misc',
    rarity: 'treasure',
    cost: 2000,
    description: 'Increases allied ranged damage by +5%.',
    effects: [{ kind: 'archer_damage_pct', value: 0.05 }],
  },
  golden_bow: {
    id: 'golden_bow',
    name: 'Golden Bow',
    slotType: 'misc',
    rarity: 'major',
    cost: 8000,
    description: 'Eliminates range and obstacle penalties for all allied ranged units.',
    effects: [{ kind: 'no_range_penalty', value: 1 }],
  },
  endless_purse_of_gold: {
    id: 'endless_purse_of_gold',
    name: 'Endless Purse of Gold',
    slotType: 'misc',
    rarity: 'major',
    cost: 5000,
    description: 'Generates +500 Gold per day.',
    effects: [{ kind: 'daily_resource', resource: 'gold', value: 500 }],
  },
  endless_bag_of_gold: {
    id: 'endless_bag_of_gold',
    name: 'Endless Bag of Gold',
    slotType: 'misc',
    rarity: 'major',
    cost: 7500,
    description: 'Generates +750 Gold per day.',
    effects: [{ kind: 'daily_resource', resource: 'gold', value: 750 }],
  },
  endless_sack_of_gold: {
    id: 'endless_sack_of_gold',
    name: 'Endless Sack of Gold',
    slotType: 'misc',
    rarity: 'relic',
    cost: 10000,
    description: 'Generates +1000 Gold per day.',
    effects: [{ kind: 'daily_resource', resource: 'gold', value: 1000 }],
  },
  spirit_of_oppression: {
    id: 'spirit_of_oppression',
    name: 'Spirit of Oppression',
    slotType: 'misc',
    rarity: 'treasure',
    cost: 2000,
    description: 'Prevents negative morale penalties from Undead and mixed-faction armies.',
    effects: [{ kind: 'prevent_morale_penalty', value: 1 }],
  },
  shackles_of_war: {
    id: 'shackles_of_war',
    name: 'Shackles of War',
    slotType: 'misc',
    rarity: 'major',
    cost: 5000,
    description: 'Prevents either hero from retreating or surrendering in combat.',
    effects: [{ kind: 'shackles_of_war', value: 1 }],
  },
  tome_of_air_magic: {
    id: 'tome_of_air_magic',
    name: 'Tome of Air Magic',
    slotType: 'misc',
    rarity: 'relic',
    cost: 20000,
    description: 'Grants access to every Air Magic spell while equipped.',
    effects: [{ kind: 'grant_all_spells_school', school: 'air', value: 1 }],
  },
  tome_of_earth_magic: {
    id: 'tome_of_earth_magic',
    name: 'Tome of Earth Magic',
    slotType: 'misc',
    rarity: 'relic',
    cost: 20000,
    description: 'Grants access to every Earth Magic spell while equipped.',
    effects: [{ kind: 'grant_all_spells_school', school: 'earth', value: 1 }],
  },
  tome_of_fire_magic: {
    id: 'tome_of_fire_magic',
    name: 'Tome of Fire Magic',
    slotType: 'misc',
    rarity: 'relic',
    cost: 20000,
    description: 'Grants access to every Fire Magic spell while equipped.',
    effects: [{ kind: 'grant_all_spells_school', school: 'fire', value: 1 }],
  },
  tome_of_water_magic: {
    id: 'tome_of_water_magic',
    name: 'Tome of Water Magic',
    slotType: 'misc',
    rarity: 'relic',
    cost: 20000,
    description: 'Grants access to every Water Magic spell while equipped.',
    effects: [{ kind: 'grant_all_spells_school', school: 'water', value: 1 }],
  },
};

export const ARTIFACT_LIST: ArtifactDefinition[] = Object.values(ARTIFACTS);

export function syncArtifactList(): void {
  ARTIFACT_LIST.splice(0, ARTIFACT_LIST.length, ...Object.values(ARTIFACTS));
}

export function getArtifactDef(id: ArtifactId): ArtifactDefinition | undefined {
  return ARTIFACTS[id];
}

export function getArtifactsByRarity(rarity: ArtifactRarity): ArtifactDefinition[] {
  return ARTIFACT_LIST.filter((a) => a.rarity === rarity);
}
