// =============================================================================
// Secondary Skills Data — All 28 Classic HoMM III Secondary Skills
// =============================================================================

import type {
  HeroClassId,
  PrimaryStats,
  SecondarySkillDefinition,
  SecondarySkillId,
} from '../core/types';

export const SECONDARY_SKILLS: Record<SecondarySkillId, SecondarySkillDefinition> = {
  air_magic: {
    id: 'air_magic',
    name: 'Air Magic',
    values: { basic: 1, advanced: 2, expert: 3 },
    descriptions: {
      basic: 'Reduces Air spell mana cost and enhances Air spell effects to Basic mastery.',
      advanced: 'Significantly increases Air spell power and enables advanced Air effects.',
      expert: 'Maximizes Air spell power and unlocks mass Haste, Fortune, and Counterstrike.',
    },
  },
  archery: {
    id: 'archery',
    name: 'Archery',
    values: { basic: 0.1, advanced: 0.25, expert: 0.5 },
    descriptions: {
      basic: 'Increases ranged attack damage dealt by allied troops by 10%.',
      advanced: 'Increases ranged attack damage dealt by allied troops by 25%.',
      expert: 'Increases ranged attack damage dealt by allied troops by 50%.',
    },
  },
  armorer: {
    id: 'armorer',
    name: 'Armorer',
    values: { basic: 0.05, advanced: 0.1, expert: 0.15 },
    descriptions: {
      basic: 'Reduces physical combat damage received by allied troops by 5%.',
      advanced: 'Reduces physical combat damage received by allied troops by 10%.',
      expert: 'Reduces physical combat damage received by allied troops by 15%.',
    },
  },
  artillery: {
    id: 'artillery',
    name: 'Artillery',
    values: { basic: 1, advanced: 2, expert: 3 },
    descriptions: {
      basic: 'Grants manual Ballista targeting with a 50% chance for double damage.',
      advanced: 'Ballista fires twice per round with a 75% chance for double damage.',
      expert: 'Ballista fires twice per round and always deals double damage.',
    },
  },
  ballistics: {
    id: 'ballistics',
    name: 'Ballistics',
    values: { basic: 1, advanced: 2, expert: 3 },
    descriptions: {
      basic: 'Grants manual Catapult control and increases siege wall damage.',
      advanced: 'Catapult fires twice per round with higher accuracy and wall damage.',
      expert: 'Catapult fires twice per round at maximum accuracy and devastating damage.',
    },
  },
  diplomacy: {
    id: 'diplomacy',
    name: 'Diplomacy',
    values: { basic: 0.2, advanced: 0.4, expert: 0.6 },
    descriptions: {
      basic: 'Reduces surrender cost by 20% and improves neutral creature joining odds.',
      advanced: 'Reduces surrender cost by 40% and greatly improves neutral joining odds.',
      expert: 'Reduces surrender cost by 60% and maximizes neutral creature joining odds.',
    },
  },
  eagle_eye: {
    id: 'eagle_eye',
    name: 'Eagle Eye',
    values: { basic: 0.4, advanced: 0.5, expert: 0.6 },
    descriptions: {
      basic: '40% chance to learn any level 1–2 spell cast by an enemy hero in combat.',
      advanced: '50% chance to learn any level 1–3 spell cast by an enemy hero in combat.',
      expert: '60% chance to learn any level 1–4 spell cast by an enemy hero in combat.',
    },
  },
  earth_magic: {
    id: 'earth_magic',
    name: 'Earth Magic',
    values: { basic: 1, advanced: 2, expert: 3 },
    descriptions: {
      basic: 'Reduces Earth spell mana cost and enhances Earth spells to Basic mastery.',
      advanced: 'Allows Town Portal selection and strengthens Earth spells.',
      expert: 'Unlocks Mass Slow, Mass Shield, Mass Stone Skin, and permanent Resurrection.',
    },
  },
  estates: {
    id: 'estates',
    name: 'Estates',
    values: { basic: 125, advanced: 250, expert: 500 },
    descriptions: {
      basic: 'Hero contributes an extra 125 gold per day to the kingdom treasury.',
      advanced: 'Hero contributes an extra 250 gold per day to the kingdom treasury.',
      expert: 'Hero contributes an extra 500 gold per day to the kingdom treasury.',
    },
  },
  fire_magic: {
    id: 'fire_magic',
    name: 'Fire Magic',
    values: { basic: 1, advanced: 2, expert: 3 },
    descriptions: {
      basic: 'Reduces Fire spell mana cost and enhances Fire spells to Basic mastery.',
      advanced: 'Significantly increases Fire spell damage and debuff potency.',
      expert: 'Maximizes Fire spell damage and enables Mass Bloodlust, Curse, and Misfortune.',
    },
  },
  first_aid: {
    id: 'first_aid',
    name: 'First Aid',
    values: { basic: 50, advanced: 75, expert: 100 },
    descriptions: {
      basic: 'Allows manual First Aid Tent targeting, healing up to 50 HP.',
      advanced: 'First Aid Tent heals up to 75 HP per round.',
      expert: 'First Aid Tent heals up to 100 HP per round.',
    },
  },
  intelligence: {
    id: 'intelligence',
    name: 'Intelligence',
    values: { basic: 0.25, advanced: 0.5, expert: 1.0 },
    descriptions: {
      basic: 'Increases the hero’s maximum spell points by 25%.',
      advanced: 'Increases the hero’s maximum spell points by 50%.',
      expert: 'Doubles (+100%) the hero’s maximum spell points.',
    },
  },
  leadership: {
    id: 'leadership',
    name: 'Leadership',
    values: { basic: 1, advanced: 2, expert: 3 },
    descriptions: {
      basic: 'Increases the Morale of all living allied troops by +1.',
      advanced: 'Increases the Morale of all living allied troops by +2.',
      expert: 'Increases the Morale of all living allied troops by +3.',
    },
  },
  learning: {
    id: 'learning',
    name: 'Learning',
    values: { basic: 0.05, advanced: 0.1, expert: 0.15 },
    descriptions: {
      basic: 'Increases experience points earned by the hero by 5%.',
      advanced: 'Increases experience points earned by the hero by 10%.',
      expert: 'Increases experience points earned by the hero by 15%.',
    },
  },
  logistics: {
    id: 'logistics',
    name: 'Logistics',
    values: { basic: 0.1, advanced: 0.2, expert: 0.3 },
    descriptions: {
      basic: 'Increases the hero’s daily land movement points by 10%.',
      advanced: 'Increases the hero’s daily land movement points by 20%.',
      expert: 'Increases the hero’s daily land movement points by 30%.',
    },
  },
  luck: {
    id: 'luck',
    name: 'Luck',
    values: { basic: 1, advanced: 2, expert: 3 },
    descriptions: {
      basic: 'Increases the Luck of all allied troops by +1.',
      advanced: 'Increases the Luck of all allied troops by +2.',
      expert: 'Increases the Luck of all allied troops by +3.',
    },
  },
  mysticism: {
    id: 'mysticism',
    name: 'Mysticism',
    values: { basic: 2, advanced: 3, expert: 4 },
    descriptions: {
      basic: 'Regenerates 2 spell points per day (instead of 1).',
      advanced: 'Regenerates 3 spell points per day.',
      expert: 'Regenerates 4 spell points per day.',
    },
  },
  navigation: {
    id: 'navigation',
    name: 'Navigation',
    values: { basic: 0.5, advanced: 1.0, expert: 1.5 },
    descriptions: {
      basic: 'Increases sea movement points while sailing by 50%.',
      advanced: 'Increases sea movement points while sailing by 100%.',
      expert: 'Increases sea movement points while sailing by 150%.',
    },
  },
  necromancy: {
    id: 'necromancy',
    name: 'Necromancy',
    values: { basic: 0.1, advanced: 0.2, expert: 0.3 },
    descriptions: {
      basic: 'Raises 10% of slain enemy creatures after battle as Skeletons.',
      advanced: 'Raises 20% of slain enemy creatures after battle as Skeletons.',
      expert: 'Raises 30% of slain enemy creatures after battle as Skeletons.',
    },
  },
  offense: {
    id: 'offense',
    name: 'Offense',
    values: { basic: 0.1, advanced: 0.2, expert: 0.3 },
    descriptions: {
      basic: 'Increases melee attack damage dealt by allied troops by 10%.',
      advanced: 'Increases melee attack damage dealt by allied troops by 20%.',
      expert: 'Increases melee attack damage dealt by allied troops by 30%.',
    },
  },
  pathfinding: {
    id: 'pathfinding',
    name: 'Pathfinding',
    values: { basic: 0.25, advanced: 0.5, expert: 1.0 },
    descriptions: {
      basic: 'Reduces rough terrain movement penalty by 25%.',
      advanced: 'Reduces rough terrain movement penalty by 50%.',
      expert: 'Eliminates all rough terrain movement penalties.',
    },
  },
  resistance: {
    id: 'resistance',
    name: 'Resistance',
    values: { basic: 0.05, advanced: 0.1, expert: 0.2 },
    descriptions: {
      basic: 'Grants allied creatures a 5% chance to resist enemy spells.',
      advanced: 'Grants allied creatures a 10% chance to resist enemy spells.',
      expert: 'Grants allied creatures a 20% chance to resist enemy spells.',
    },
  },
  scholar: {
    id: 'scholar',
    name: 'Scholar',
    values: { basic: 2, advanced: 3, expert: 4 },
    descriptions: {
      basic: 'Allows heroes meeting on the map to exchange up to level 2 spells.',
      advanced: 'Allows heroes meeting on the map to exchange up to level 3 spells.',
      expert: 'Allows heroes meeting on the map to exchange up to level 4 spells.',
    },
  },
  scouting: {
    id: 'scouting',
    name: 'Scouting',
    values: { basic: 1, advanced: 2, expert: 3 },
    descriptions: {
      basic: 'Increases hero visibility radius through Fog of War by +1 tile.',
      advanced: 'Increases hero visibility radius through Fog of War by +2 tiles.',
      expert: 'Increases hero visibility radius through Fog of War by +3 tiles.',
    },
  },
  sorcery: {
    id: 'sorcery',
    name: 'Sorcery',
    values: { basic: 0.05, advanced: 0.1, expert: 0.15 },
    descriptions: {
      basic: 'Increases damage dealt by hero combat spells by 5%.',
      advanced: 'Increases damage dealt by hero combat spells by 10%.',
      expert: 'Increases damage dealt by hero combat spells by 15%.',
    },
  },
  tactics: {
    id: 'tactics',
    name: 'Tactics',
    values: { basic: 3, advanced: 5, expert: 7 },
    descriptions: {
      basic: 'Allows repositioning troops up to 3 hexes forward before combat begins.',
      advanced: 'Allows repositioning troops up to 5 hexes forward before combat begins.',
      expert: 'Allows repositioning troops up to 7 hexes forward before combat begins.',
    },
  },
  water_magic: {
    id: 'water_magic',
    name: 'Water Magic',
    values: { basic: 1, advanced: 2, expert: 3 },
    descriptions: {
      basic: 'Reduces Water spell mana cost and enhances Water spells to Basic mastery.',
      advanced: 'Strengthens Water spells and enables higher-tier Clone & Teleport effects.',
      expert: 'Unlocks Mass Bless, Mass Prayer, Mass Cure, Mass Dispel, and Mass Weakness.',
    },
  },
  wisdom: {
    id: 'wisdom',
    name: 'Wisdom',
    values: { basic: 3, advanced: 4, expert: 5 },
    descriptions: {
      basic: 'Allows the hero to learn level 3 spells from Mage Guilds and Shrines.',
      advanced: 'Allows the hero to learn level 4 spells.',
      expert: 'Allows the hero to learn level 5 spells.',
    },
  },
};

export const SECONDARY_SKILL_LIST: readonly SecondarySkillDefinition[] =
  Object.values(SECONDARY_SKILLS);

export function getSkillDef(id: SecondarySkillId): SecondarySkillDefinition {
  return SECONDARY_SKILLS[id];
}

/** Authentic HoMM III class primary stat level-up percentage weights (levels 2-9 / 10+). */
export const HERO_CLASS_STAT_WEIGHTS: Record<
  HeroClassId,
  { lowLevel: PrimaryStats; highLevel: PrimaryStats }
> = {
  knight: {
    lowLevel: { attack: 35, defense: 45, power: 10, knowledge: 10 },
    highLevel: { attack: 40, defense: 40, power: 10, knowledge: 10 },
  },
  cleric: {
    lowLevel: { attack: 20, defense: 15, power: 30, knowledge: 35 },
    highLevel: { attack: 20, defense: 20, power: 30, knowledge: 30 },
  },
  death_knight: {
    lowLevel: { attack: 30, defense: 25, power: 20, knowledge: 25 },
    highLevel: { attack: 25, defense: 25, power: 25, knowledge: 25 },
  },
  necromancer: {
    lowLevel: { attack: 15, defense: 15, power: 35, knowledge: 35 },
    highLevel: { attack: 25, defense: 25, power: 25, knowledge: 25 },
  },
  ranger: {
    lowLevel: { attack: 35, defense: 45, power: 10, knowledge: 10 },
    highLevel: { attack: 30, defense: 30, power: 20, knowledge: 20 },
  },
  druid: {
    lowLevel: { attack: 10, defense: 20, power: 35, knowledge: 35 },
    highLevel: { attack: 20, defense: 20, power: 30, knowledge: 30 },
  },
  alchemist: {
    lowLevel: { attack: 30, defense: 30, power: 20, knowledge: 20 },
    highLevel: { attack: 30, defense: 30, power: 20, knowledge: 20 },
  },
  wizard: {
    lowLevel: { attack: 10, defense: 10, power: 40, knowledge: 40 },
    highLevel: { attack: 20, defense: 20, power: 30, knowledge: 30 },
  },
  demoniac: {
    lowLevel: { attack: 35, defense: 35, power: 15, knowledge: 15 },
    highLevel: { attack: 30, defense: 30, power: 20, knowledge: 20 },
  },
  heretic: {
    lowLevel: { attack: 15, defense: 15, power: 35, knowledge: 35 },
    highLevel: { attack: 20, defense: 20, power: 30, knowledge: 30 },
  },
};
