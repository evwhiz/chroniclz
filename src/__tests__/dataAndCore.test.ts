import { describe, expect, it } from 'vitest';
import {
  ALL_SECONDARY_SKILL_IDS,
  ARTIFACT_SLOTS,
  ARTIFACT_SLOT_TO_TYPE,
  CASTLE_CREATURE_IDS,
  COMBAT_GRID_COLS,
  COMBAT_GRID_ROWS,
  DIFFICULTY_CONFIGS,
  DIFFICULTY_ORDER,
  FACTIONS,
  FACTION_CREATURE_IDS,
  GAME_TITLE,
  HALL_OF_FAME_RANKS,
  INFERNO_CREATURE_IDS,
  MAP_SIZE_CONFIGS,
  MAP_SIZE_ORDER,
  NECROPOLIS_CREATURE_IDS,
  NEUTRAL_CREATURE_IDS,
  RAMPART_CREATURE_IDS,
  RESOURCE_SCARCITY_CONFIGS,
  RESOURCE_SCARCITY_ORDER,
  SPELL_SCHOOLS,
  SPELL_TIER_REQUIRED_WISDOM,
  TOWER_CREATURE_IDS,
  calculateHallOfFameScore,
  formatWisdomRequirement,
  getRequiredWisdomForSpell,
} from '../core';
import {
  ARTIFACTS,
  ARTIFACT_LIST,
  CASTLE_BUILDINGS,
  CREATURES,
  CREATURE_LIST,
  HEROES,
  HERO_LIST,
  INFERNO_BUILDINGS,
  MAP_OBJECTS,
  NECROPOLIS_BUILDINGS,
  RAMPART_BUILDINGS,
  SECONDARY_SKILLS,
  SECONDARY_SKILL_LIST,
  SPELLS,
  SPELL_LIST,
  TOWER_BUILDINGS,
  getBuildingDef,
  getCreature,
  getFactionBuildings,
  getFactionCreatures,
  getFactionHeroes,
  getHeroTemplate,
  getSkillDef,
  getSpellDef,
} from '../data';
import {
  ALL_MUSIC_MOODS,
  ALL_SFX_NAMES,
  createAudioEngine,
} from '../audio';

describe('Core Constants & Static Data Integrity', () => {
  it('defines all 70 faction creatures (Castle, Necropolis, Rampart, Tower, Inferno) plus 2 neutral dragons with authentic abilities', () => {
    expect(CASTLE_CREATURE_IDS).toHaveLength(14);
    expect(NECROPOLIS_CREATURE_IDS).toHaveLength(14);
    expect(RAMPART_CREATURE_IDS).toHaveLength(14);
    expect(TOWER_CREATURE_IDS).toHaveLength(14);
    expect(INFERNO_CREATURE_IDS).toHaveLength(14);
    expect(FACTION_CREATURE_IDS).toHaveLength(70);
    expect(NEUTRAL_CREATURE_IDS).toHaveLength(2);
    expect(CREATURE_LIST).toHaveLength(72);

    for (const faction of FACTIONS) {
      expect(getFactionCreatures(faction)).toHaveLength(14);
    }

    for (const id of [...FACTION_CREATURE_IDS, ...NEUTRAL_CREATURE_IDS]) {
      const def = getCreature(id);
      expect(def).toBeDefined();
      expect(def.hp).toBeGreaterThan(0);
      expect(def.speed).toBeGreaterThan(0);
      expect(def.minDamage).toBeGreaterThan(0);
      expect(def.maxDamage).toBeGreaterThanOrEqual(def.minDamage);
      expect(def.cost.gold ?? 0).toBeGreaterThan(0);
      expect(def.size === 1 || def.size === 2).toBe(true);
    }

    // Verify iconic faction abilities
    expect(CREATURES.archangel.abilities).toContain('archangel_resurrect');
    expect(CREATURES.archangel.abilities).toContain('morale_aura');
    expect(CREATURES.cavalier.abilities).toContain('jousting');
    expect(CREATURES.champion.abilities).toContain('jousting');
    expect(CREATURES.champion.size).toBe(2);
    expect(CREATURES.crusader.abilities).toContain('double_strike');
    expect(CREATURES.marksman.abilities).toContain('double_shot');
    expect(CREATURES.royal_griffin.abilities).toContain('unlimited_retaliation');
    expect(CREATURES.zealot.abilities).toContain('no_melee_penalty');

    expect(CREATURES.vampire_lord.abilities).toContain('life_drain');
    expect(CREATURES.vampire_lord.abilities).toContain('no_retaliation');
    expect(CREATURES.power_lich.abilities).toContain('death_cloud');
    expect(CREATURES.dread_knight.abilities).toContain('death_blow');
    expect(CREATURES.dread_knight.abilities).toContain('curse');
    expect(CREATURES.ghost_dragon.abilities).toContain('aging');
    expect(CREATURES.wraith.abilities).toContain('mana_drain');
    expect(CREATURES.black_dragon.abilities).toContain('magic_immunity');
    expect(CREATURES.black_dragon.size).toBe(2);

    // All Necropolis creatures are undead
    for (const id of NECROPOLIS_CREATURE_IDS) {
      expect(CREATURES[id].abilities).toContain('undead');
    }
  });

  it('defines 41 heroes (9 in Rampart, 8 in Castle, Necropolis, Tower, Inferno)', () => {
    expect(HERO_LIST).toHaveLength(41);
    for (const faction of FACTIONS) {
      expect(getFactionHeroes(faction)).toHaveLength(faction === 'rampart' ? 9 : 8);
    }

    const ryland = getHeroTemplate('ryland');
    expect(ryland).toBeDefined();
    expect(ryland!.faction).toBe('rampart');
    expect(ryland!.heroClass).toBe('ranger');
    expect(ryland!.startingSkills).toEqual([
      { skillId: 'leadership', level: 'basic' },
      { skillId: 'diplomacy', level: 'basic' },
    ]);
    expect(ryland!.startingSpells).toEqual([]);
    expect(ryland!.specialty.kind).toBe('creature');
    expect(ryland!.specialty.targetId).toBe('dendroid_guard');

    for (const hero of HERO_LIST) {
      expect(getHeroTemplate(hero.id)).toEqual(hero);
      expect(HEROES[hero.id]).toBeDefined();
      expect(hero.startingArmy.length).toBeGreaterThan(0);
      for (const slot of hero.startingArmy) {
        expect(CREATURES[slot.creatureId]).toBeDefined();
        expect(slot.count).toBeGreaterThan(0);
      }
      for (const skill of hero.startingSkills) {
        expect(SECONDARY_SKILLS[skill.skillId]).toBeDefined();
      }
      for (const spellId of hero.startingSpells) {
        expect(SPELLS[spellId]).toBeDefined();
      }
    }
  });

  it('defines all 28 classic HoMM III secondary skills with Basic/Advanced/Expert scaling', () => {
    expect(ALL_SECONDARY_SKILL_IDS).toHaveLength(28);
    expect(SECONDARY_SKILL_LIST).toHaveLength(28);

    for (const id of ALL_SECONDARY_SKILL_IDS) {
      const def = getSkillDef(id);
      expect(def).toBeDefined();
      expect(def.values.basic).toBeGreaterThan(0);
      expect(def.values.advanced).toBeGreaterThanOrEqual(def.values.basic);
      expect(def.values.expert).toBeGreaterThanOrEqual(def.values.advanced);
    }
  });

  it('defines 58 spells across 4 schools and tiers 1-5 with full mastery scaling & Wisdom helpers', () => {
    expect(GAME_TITLE).toBe('Chroniclz');
    expect(SPELL_LIST.length).toBeGreaterThanOrEqual(55);

    expect(SPELL_TIER_REQUIRED_WISDOM[1]).toBeNull();
    expect(SPELL_TIER_REQUIRED_WISDOM[2]).toBeNull();
    expect(SPELL_TIER_REQUIRED_WISDOM[3]).toBe('basic');
    expect(SPELL_TIER_REQUIRED_WISDOM[4]).toBe('advanced');
    expect(SPELL_TIER_REQUIRED_WISDOM[5]).toBe('expert');
    expect(getRequiredWisdomForSpell(3)).toBe('basic');
    expect(formatWisdomRequirement(1)).toContain('None');
    expect(formatWisdomRequirement(5)).toContain('Expert');

    for (const school of SPELL_SCHOOLS) {
      const schoolSpells = SPELL_LIST.filter((s) => s.school === school);
      expect(schoolSpells.length).toBeGreaterThanOrEqual(12);
    }

    for (const spell of SPELL_LIST) {
      expect(getSpellDef(spell.id)).toEqual(spell);
      expect(spell.description.length).toBeGreaterThan(5);
      expect(spell.tier).toBeGreaterThanOrEqual(1);
      expect(spell.tier).toBeLessThanOrEqual(5);
      for (const mastery of ['none', 'basic', 'advanced', 'expert'] as const) {
        const s = spell.scaling[mastery];
        expect(s).toBeDefined();
        expect(s.manaCost).toBeGreaterThan(0);
      }
      // Skilled casting should not cost more mana than unskilled
      expect(spell.scaling.expert.manaCost).toBeLessThanOrEqual(spell.scaling.none.manaCost);
    }

    // Key adventure & combat spells present
    expect(SPELLS.dimension_door.context).toBe('adventure');
    expect(SPELLS.town_portal.context).toBe('adventure');
    expect(SPELLS.summon_boat.context).toBe('adventure');
    expect(SPELLS.scuttle_boat.context).toBe('adventure');
    expect(SPELLS.visions.context).toBe('adventure');
    expect(SPELLS.disguise.context).toBe('adventure');
    expect(SPELLS.view_air.context).toBe('adventure');
    expect(SPELLS.view_earth.context).toBe('adventure');
    expect(SPELLS.resurrection.context).toBe('combat');
    expect(SPELLS.animate_dead.context).toBe('combat');
    expect(SPELLS.implosion.tier).toBe(5);
  });

  it('defines ~50 artifacts covering all 9 paper-doll slot types', () => {
    expect(ARTIFACT_LIST.length).toBeGreaterThanOrEqual(45);
    const coveredSlotTypes = new Set(ARTIFACT_LIST.map((a) => a.slotType));
    const expectedSlotTypes = new Set(ARTIFACT_SLOTS.map((s) => ARTIFACT_SLOT_TO_TYPE[s]));
    for (const slotType of expectedSlotTypes) {
      expect(coveredSlotTypes.has(slotType)).toBe(true);
    }

    expect(ARTIFACTS.boots_of_speed).toBeDefined();
    expect(ARTIFACTS.shackles_of_war).toBeDefined();
    expect(ARTIFACTS.angel_wings).toBeDefined();
    expect(ARTIFACTS.amulet_of_the_undertaker).toBeDefined();
    expect(ARTIFACTS.vampires_cowl).toBeDefined();
    expect(ARTIFACTS.dead_mans_boots).toBeDefined();
  });

  it('defines complete 5-faction building trees with valid prerequisites & creature links', () => {
    const castleBuildings = getFactionBuildings('castle');
    const necroBuildings = getFactionBuildings('necropolis');
    const rampartBuildings = getFactionBuildings('rampart');
    const towerBuildings = getFactionBuildings('tower');
    const infernoBuildings = getFactionBuildings('inferno');
    expect(castleBuildings.length).toBe(Object.keys(CASTLE_BUILDINGS).length);
    expect(necroBuildings.length).toBe(Object.keys(NECROPOLIS_BUILDINGS).length);
    expect(rampartBuildings.length).toBe(Object.keys(RAMPART_BUILDINGS).length);
    expect(towerBuildings.length).toBe(Object.keys(TOWER_BUILDINGS).length);
    expect(infernoBuildings.length).toBe(Object.keys(INFERNO_BUILDINGS).length);
    expect(castleBuildings.length).toBeGreaterThanOrEqual(34);
    expect(necroBuildings.length).toBeGreaterThanOrEqual(34);
    expect(rampartBuildings.length).toBeGreaterThanOrEqual(34);
    expect(towerBuildings.length).toBeGreaterThanOrEqual(34);
    expect(infernoBuildings.length).toBeGreaterThanOrEqual(34);

    for (const faction of FACTIONS) {
      const tree = getFactionBuildings(faction);
      const idSet = new Set(tree.map((b) => b.id));
      for (const b of tree) {
        expect(getBuildingDef(b.id, faction)?.id).toBe(b.id);
        for (const prereq of b.prerequisites) {
          expect(idSet.has(prereq)).toBe(true);
        }
        if (b.creatureId) {
          expect(CREATURES[b.creatureId]).toBeDefined();
        }
      }
    }

    // Faction specials & Grail monuments
    expect(getBuildingDef('grail_building', 'castle')?.name).toBe('Colossus');
    expect(getBuildingDef('grail_building', 'necropolis')?.name).toBe('Soul Prison');
    expect(getBuildingDef('grail_building', 'rampart')?.name).toBe('Spirit Guardian');
    expect(getBuildingDef('grail_building', 'tower')?.name).toBe('Skyship');
    expect(getBuildingDef('grail_building', 'inferno')?.name).toBe('Deity of Fire');
    expect(getBuildingDef('stables', 'castle')).toBeDefined();
    expect(getBuildingDef('brotherhood_of_the_sword', 'castle')).toBeDefined();
    expect(getBuildingDef('skeleton_transformer', 'necropolis')).toBeDefined();
    expect(getBuildingDef('necromancy_amplifier', 'necropolis')).toBeDefined();
    expect(getBuildingDef('cover_of_darkness', 'necropolis')).toBeDefined();
    expect(getBuildingDef('mystic_pond', 'rampart')).toBeDefined();
    expect(getBuildingDef('fountain_of_fortune', 'rampart')).toBeDefined();
    expect(getBuildingDef('treasury', 'rampart')).toBeDefined();
    expect(getBuildingDef('artifact_merchants', 'tower')).toBeDefined();
    expect(getBuildingDef('library', 'tower')).toBeDefined();
    expect(getBuildingDef('wall_of_knowledge', 'tower')).toBeDefined();
    expect(getBuildingDef('lookout_tower', 'tower')).toBeDefined();
    expect(getBuildingDef('birthing_pools', 'inferno')).toBeDefined();
    expect(getBuildingDef('brimstone_stormclouds', 'inferno')).toBeDefined();
    expect(getBuildingDef('castle_gate', 'inferno')).toBeDefined();
    expect(getBuildingDef('order_of_fire', 'inferno')).toBeDefined();
    expect(getBuildingDef('cages', 'inferno')).toBeDefined();

    // Map object catalog sanity
    expect(Object.keys(MAP_OBJECTS).length).toBeGreaterThanOrEqual(40);
  });

  it('validates canonical grid, map sizes, difficulties, scarcity, and Hall of Fame score formula', () => {
    expect(COMBAT_GRID_COLS).toBe(15);
    expect(COMBAT_GRID_ROWS).toBe(11);

    expect(MAP_SIZE_ORDER).toEqual(['small', 'medium', 'large', 'xlarge']);
    expect(MAP_SIZE_CONFIGS.small.width).toBe(36);
    expect(MAP_SIZE_CONFIGS.medium.width).toBe(72);
    expect(MAP_SIZE_CONFIGS.large.width).toBe(108);
    expect(MAP_SIZE_CONFIGS.xlarge.width).toBe(144);

    expect(DIFFICULTY_ORDER).toEqual(['imp', 'intermediate', 'intimidating', 'insane', 'impossible']);
    expect(DIFFICULTY_CONFIGS.imp.scoreMultiplier).toBe(0.8);
    expect(DIFFICULTY_CONFIGS.intermediate.scoreMultiplier).toBe(1.0);
    expect(DIFFICULTY_CONFIGS.intimidating.scoreMultiplier).toBe(1.3);
    expect(DIFFICULTY_CONFIGS.insane.scoreMultiplier).toBe(1.6);
    expect(DIFFICULTY_CONFIGS.impossible.scoreMultiplier).toBe(2.0);

    expect(RESOURCE_SCARCITY_ORDER).toEqual(['abundant', 'ample', 'abysmal']);
    expect(RESOURCE_SCARCITY_CONFIGS.abundant.startingResources.gold).toBeGreaterThan(
      RESOURCE_SCARCITY_CONFIGS.ample.startingResources.gold,
    );
    expect(RESOURCE_SCARCITY_CONFIGS.ample.startingResources.gold).toBeGreaterThan(
      RESOURCE_SCARCITY_CONFIGS.abysmal.startingResources.gold,
    );

    // Classic HoMM III Hall of Fame score formula check:
    // base = 200 - floor((days + 10) / (towns + 5)) + 25 (allEnemiesDefeated) + 25 (grailBuilt)
    const perfectImpossible = calculateHallOfFameScore({
      days: 20,
      townsOwned: 5,
      allEnemiesDefeated: true,
      grailBuilt: true,
      difficulty: 'impossible',
    });
    // penalty = floor(30 / 10) = 3 => base = 247 => final = round(247 * 2.0) = 494 => Archangel
    expect(perfectImpossible.baseScore).toBe(247);
    expect(perfectImpossible.finalScore).toBe(494);
    expect(perfectImpossible.rank.creatureId).toBe('archangel');

    const slowImp = calculateHallOfFameScore({
      days: 900,
      townsOwned: 1,
      allEnemiesDefeated: false,
      grailBuilt: false,
      difficulty: 'imp',
    });
    // penalty = floor(910 / 6) = 151 => base = 49 => final = round(49 * 0.8) = 39 => Skeleton
    expect(slowImp.baseScore).toBe(49);
    expect(slowImp.finalScore).toBe(39);
    expect(slowImp.rank.creatureId).toBe('skeleton');
    expect(HALL_OF_FAME_RANKS[0].creatureId).toBe('archangel');
  });

  it('runs AudioEngine safely in headless Node/Vitest without AudioContext', () => {
    const engine = createAudioEngine({ autoAttachUnlockListeners: false });
    expect(ALL_MUSIC_MOODS).toHaveLength(15);
    expect(ALL_SFX_NAMES).toHaveLength(30);

    for (const mood of ALL_MUSIC_MOODS) {
      expect(() => engine.setMood(mood)).not.toThrow();
      expect(engine.getCurrentMood()).toBe(mood);
    }
    for (const sfx of ALL_SFX_NAMES) {
      expect(() => engine.playSfx(sfx)).not.toThrow();
    }

    engine.updateSettings({ masterVolume: 0.5, muted: true });
    expect(engine.getSettings().masterVolume).toBe(0.5);
    expect(engine.getSettings().muted).toBe(true);
    expect(() => engine.dispose()).not.toThrow();
  });
});
