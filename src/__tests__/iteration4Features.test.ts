import { describe, expect, it } from 'vitest';
import type { NewGameConfig } from '../core';
import { findPath } from '../map';
import {
  canHeroesTrade,
  createNewGame,
  endTurn,
  getGuardingMonsterAt,
  getMapObjectVisitStatus,
  getMonsterGuardZone,
  initiateHeroExchange,
  makeArmyFromSlots,
  resolveActiveCombatAutomatically,
  spawnHeroFromTemplate,
  startCombat,
  stepHero,
  transferAllTroopsBetweenHeroes,
  transferHeroArtifact,
} from '../engine';

function makeConfig(overrides: Partial<NewGameConfig> = {}): NewGameConfig {
  return {
    mapTemplate: 'starter_balanced',
    mapSize: 'small',
    hasUnderground: true,
    seed: 4444,
    difficulty: 'impossible',
    resourceScarcity: 'ample',
    grailVictoryEnabled: true,
    players: [
      { name: 'Lord Roland', color: 'blue', faction: 'castle', type: 'human', team: 0 },
      { name: 'Sandro', color: 'red', faction: 'necropolis', type: 'ai', team: 1 },
    ],
    ...overrides,
  };
}

describe('Iteration 4 Features: 3x3 Monster ZoC, Hero Exchange, Riding Fog Trail, Visit Status & Battle Chronicle', () => {
  it('enforces 3x3 Monster ZoC in getGuardingMonsterAt, getMonsterGuardZone, findPath, and stepHero interception', () => {
    const state = createNewGame(makeConfig());
    const hero = Object.values(state.heroes).find((h) => h.ownerId === 'player_0')!;
    const monster = Object.values(state.map.objects).find(
      (o) => o.type === 'neutral_stack' && !o.consumed && o.coord.layer === 0,
    )!;
    expect(monster).toBeDefined();

    // 3x3 guard zone includes monster tile + adjacent passable land tiles
    const zone = getMonsterGuardZone(state, monster);
    expect(zone.length).toBeGreaterThanOrEqual(2);
    expect(getGuardingMonsterAt(state, monster.coord)?.id).toBe(monster.id);

    // Find an adjacent passable tile in the monster's ZoC (not the monster's own tile)
    const adjTile = zone.find((c) => c.x !== monster.coord.x || c.y !== monster.coord.y)!;
    expect(adjTile).toBeDefined();
    expect(getGuardingMonsterAt(state, adjTile)?.id).toBe(monster.id);

    // Pathing into a guarded tile marks triggersCombat & guardedByObjectId
    const pathIntoZoc = findPath(state, hero, adjTile);
    expect(pathIntoZoc.reachable).toBe(true);
    expect(pathIntoZoc.triggersCombat).toBe(true);
    expect(pathIntoZoc.guardedByObjectId).toBe(monster.id);

    // Stepping into a ZoC tile intercepts and initiates combat BEFORE claiming any object on that tile
    hero.coord = { x: adjTile.x + 1, y: adjTile.y, layer: adjTile.layer };
    hero.movement = 1500;
    // Make monster strong so it never flees
    monster.data.stackCount = 80;
    monster.data.neverFlee = true;
    const stepRes = stepHero(state, hero.id, adjTile);
    expect(stepRes.combatStarted).toBe(true);
    expect(state.combat).not.toBeNull();
  });

  it('supports Hero-to-Hero Exchange (canHeroesTrade, Scholar sharing, transferAllTroopsBetweenHeroes, transferHeroArtifact)', () => {
    const state = createNewGame(makeConfig());
    const heroA = Object.values(state.heroes).find((h) => h.ownerId === 'player_0')!;
    const heroB = spawnHeroFromTemplate(state, 'valeska', 'player_0', {
      x: heroA.coord.x + 1,
      y: heroA.coord.y,
      layer: heroA.coord.layer,
    });

    expect(canHeroesTrade(state, heroA.id, heroB.id)).toBe(true);

    // Scholar spell sharing on initiateHeroExchange
    heroA.hasSpellbook = true;
    heroA.spellbook = ['magic_arrow', 'haste'];
    heroA.secondarySkills.push({ skillId: 'scholar', level: 'basic' });
    heroB.hasSpellbook = true;
    heroB.spellbook = ['bless'];

    const exch = initiateHeroExchange(state, heroA.id, heroB.id);
    expect(exch.ok).toBe(true);
    expect(exch.sharedSpells.length).toBeGreaterThan(0);
    expect(heroB.spellbook).toContain('magic_arrow');

    // Transfer All troops leaves at least 1 unit on source hero
    heroA.army = makeArmyFromSlots([
      { creatureId: 'pikeman', count: 10 },
      { creatureId: 'griffin', count: 4 },
    ]);
    heroB.army = makeArmyFromSlots([{ creatureId: 'archer', count: 5 }]);
    const xfer = transferAllTroopsBetweenHeroes(state, heroA.id, heroB.id);
    expect(xfer.ok).toBe(true);
    expect(heroB.army.some((s) => s?.creatureId === 'griffin' && s.count === 4)).toBe(true);
    const remainingOnA = heroA.army.reduce((sum, s) => sum + (s?.count ?? 0), 0);
    expect(remainingOnA).toBeGreaterThanOrEqual(1);

    // Transfer Artifact from equipped slot to other hero
    heroA.equipment.feet = 'boots_of_speed';
    const artRes = transferHeroArtifact(state, heroA.id, heroB.id, 'boots_of_speed');
    expect(artRes.ok).toBe(true);
    expect(heroA.equipment.feet).toBeNull();
    expect(
      heroB.equipment.feet === 'boots_of_speed' || heroB.backpack.includes('boots_of_speed'),
    ).toBe(true);
  });

  it('records Hero recentTrail steps during turn and resets only the next active player on endTurn', () => {
    const state = createNewGame(makeConfig());
    const p0Hero = Object.values(state.heroes).find((h) => h.ownerId === 'player_0')!;
    const p1Hero = Object.values(state.heroes).find((h) => h.ownerId === 'player_1')!;

    expect(p0Hero.recentTrail?.length).toBeGreaterThanOrEqual(1);
    const target = { x: p0Hero.coord.x, y: p0Hero.coord.y + 1, layer: p0Hero.coord.layer };
    stepHero(state, p0Hero.id, target);
    expect((p0Hero.recentTrail?.length ?? 0)).toBeGreaterThanOrEqual(2);

    // Ending player 0's turn switches to player 1: player 0's trail persists while player 1's resets
    p1Hero.recentTrail = [
      { ...p1Hero.coord },
      { x: p1Hero.coord.x + 1, y: p1Hero.coord.y, layer: p1Hero.coord.layer },
    ];
    endTurn(state);
    expect((p0Hero.recentTrail?.length ?? 0)).toBeGreaterThanOrEqual(2);
    expect(p1Hero.recentTrail?.length).toBe(1);
  });

  it('reports accurate weekly and once-per-hero visit status via getMapObjectVisitStatus', () => {
    const state = createNewGame(makeConfig());
    const hero = Object.values(state.heroes).find((h) => h.ownerId === 'player_0')!;

    const weeklyObj = Object.values(state.map.objects).find(
      (o) => o.type === 'water_wheel' || o.type === 'windmill',
    );
    if (weeklyObj) {
      weeklyObj.lootedThisWeek = false;
      expect(getMapObjectVisitStatus(state, weeklyObj, hero).status).toBe('available');
      weeklyObj.lootedThisWeek = true;
      expect(getMapObjectVisitStatus(state, weeklyObj, hero).status).toBe('visited');
    }

    const onceHeroObj = Object.values(state.map.objects).find(
      (o) => o.type === 'learning_stone' || o.type === 'shrine_1' || o.type === 'witch_hut',
    );
    if (onceHeroObj) {
      onceHeroObj.visitedByHeroIds = [];
      expect(getMapObjectVisitStatus(state, onceHeroObj, hero).status).toBe('available');
      onceHeroObj.visitedByHeroIds = [hero.id];
      expect(getMapObjectVisitStatus(state, onceHeroObj, hero).status).toBe('visited');
    }
  });

  it('populates enriched CombatOutcome fields (attackerSurviving, defenderSurviving, attackerLeveledUp)', () => {
    const state = createNewGame(makeConfig());
    const hero = Object.values(state.heroes).find((h) => h.ownerId === 'player_0')!;
    hero.army = makeArmyFromSlots([{ creatureId: 'archangel', count: 10 }]);
    hero.xp = 900; // close to level 2 (1000 XP)

    startCombat(state, {
      terrain: 'grass',
      attackerPlayerId: 'player_0',
      attackerHeroId: hero.id,
      attackerArmy: hero.army,
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: makeArmyFromSlots([{ creatureId: 'pikeman', count: 30 }]),
    });

    const finished = resolveActiveCombatAutomatically(state);
    expect(finished).not.toBeNull();
    expect(finished?.outcome.winner).toBe('attacker');
    expect(finished?.outcome.attackerSurviving?.length).toBeGreaterThan(0);
    expect(finished?.outcome.defenderSurviving).toEqual([]);
    expect(finished?.outcome.attackerLevelBefore).toBe(1);
    expect(finished?.outcome.attackerLeveledUp).toBe(true);
    expect((finished?.outcome.attackerLevelAfter ?? 1)).toBeGreaterThanOrEqual(2);
  });
});
