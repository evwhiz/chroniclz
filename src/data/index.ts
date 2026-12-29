export {
  CREATURES,
  CREATURE_LIST,
  syncCreatureList,
  getCreature,
  getFactionCreatures,
} from './creatures';

export {
  HEROES,
  HERO_LIST,
  syncHeroList,
  getHeroTemplate,
  getFactionHeroes,
} from './heroes';

export {
  SECONDARY_SKILLS,
  SECONDARY_SKILL_LIST,
  HERO_CLASS_STAT_WEIGHTS,
  getSkillDef,
} from './skills';

export {
  SPELLS,
  SPELL_LIST,
  syncSpellList,
  getSpellDef,
  getSpellsByTier,
  getSpellsBySchool,
} from './spells';

export {
  ARTIFACTS,
  ARTIFACT_LIST,
  syncArtifactList,
  getArtifactDef,
  getArtifactsByRarity,
} from './artifacts';

export {
  BUILDINGS,
  CASTLE_BUILDINGS,
  NECROPOLIS_BUILDINGS,
  RAMPART_BUILDINGS,
  TOWER_BUILDINGS,
  INFERNO_BUILDINGS,
  BUILDINGS_BY_FACTION,
  createCommonBuildingsForFaction,
  getBuildingDef,
  getFactionBuildings,
} from './buildings';

export {
  registerCustomFaction,
  unregisterCustomFaction,
  syncCustomFactions,
  getRegisteredCustomFactions,
  getCustomFactionBundle,
  subscribeCustomFactions,
} from './customFactionRegistry';

export {
  MAP_OBJECTS,
  getMapObjectDef,
  type MapObjectDefinition,
  type ObjectVisitPolicy,
  type MapObjectCategory,
} from './objects';
