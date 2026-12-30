// =============================================================================
// Adventure Map Actions: Movement, Interactions, Progression, Grail & Spells
// =============================================================================

import {
  ALL_SECONDARY_SKILL_IDS,
  ARTIFACT_SLOTS,
  ARTIFACT_SLOT_TO_TYPE,
  MAX_SECONDARY_SKILLS,
  SHIPYARD_BOAT_COST,
  SPELL_SCHOOL_META,
  getXpForLevel,
} from '../core';
import type {
  AdventureObject,
  ArtifactId,
  ArtifactSlot,
  GameState,
  HeroClassId,
  HeroState,
  LevelUpChoice,
  MapCoord,
  PrimaryStats,
  ResourceType,
  SecondarySkillId,
  SkillLevel,
  SpellId,
  TownState,
} from '../core';
import { ARTIFACTS, CREATURES, SECONDARY_SKILLS, SPELLS } from '../data';
import {
  OBSERVATION_TOWER_RADIUS,
  applyViewAir,
  applyViewEarth,
  isTileExplored,
  revealRadius,
  updateFogOfWar,
} from '../map';
import {
  canTakeMoveStepThisTurn,
  getGuardingMonsterAt,
  getMonsterGuardZone,
  getTileMoveCost,
} from '../map/pathfinding';
import {
  addArmyToSlots,
  addLogEntry,
  coordsEqual,
  countTotalUnits,
  createEmptyArmy,
  findAdjacentWaterCoord,
  findOpenArtifactSlot,
  getArmyStrength,
  getAvailableSpellsForHero,
  getHeroAtCoord,
  getHeroEffectiveStats,
  getHeroMaxMana,
  getHeroMaxMovement,
  getHeroSkillLevel,
  getHeroSkillMastery,
  getHeroSkillValue,
  getNextSkillLevel,
  getObjectAtCoord,
  getPlayerById,
  getTownAtCoord,
  grantDailyAdventureBuff,
  hasDailyAdventureBuff,
  heroHasArtifactGrantedSpell,
  isPlayerAllied,
  makeArmyFromSlots,
  nextInt,
  nextRandom,
  normalizeArmy,
  pickRandom,
  scaleResourceCost,
  spendResources,
} from './utils';
import {
  finishCombat,
  startCombat,
  stepAutoCombat,
  type CombatFinishResult,
} from './combatEngine';
import {
  applyTownSpecialVisitBonuses,
  canHeroLearnSpell,
  splitArmyStack,
  swapArmySlots,
  teachTownSpellsToHero,
} from './townEngine';

export { getGuardingMonsterAt, getMonsterGuardZone };

function appendHeroTrail(hero: HeroState, coord: MapCoord): void {
  if (!hero.recentTrail) {
    hero.recentTrail = [{ ...coord }];
    return;
  }
  const last = hero.recentTrail[hero.recentTrail.length - 1];
  if (!last || !coordsEqual(last, coord)) {
    hero.recentTrail.push({ ...coord });
    if (hero.recentTrail.length > 64) {
      hero.recentTrail.splice(0, hero.recentTrail.length - 64);
    }
  }
}

// -----------------------------------------------------------------------------
// Result & Modal Prompt Contracts
// -----------------------------------------------------------------------------

export type AdventurePrompt =
  | {
      kind: 'treasure_chest';
      heroId: string;
      objectId: string;
      goldAmount: number;
      xpAmount: number;
    }
  | {
      kind: 'diplomacy_join';
      heroId: string;
      objectId: string;
      creatureId: NonNullable<AdventureObject['data']['creatureId']>;
      count: number;
      costGold: number;
    }
  | {
      kind: 'level_up';
      choice: LevelUpChoice;
    }
  | {
      kind: 'enter_town';
      townId: string;
    }
  | {
      kind: 'hero_trade';
      heroAId: string;
      heroBId: string;
    }
  | {
      kind: 'trading_post';
      heroId: string;
      objectId: string;
    }
  | {
      kind: 'tavern';
      heroId: string;
      objectId: string;
    }
  | {
      kind: 'obelisk_puzzle';
      playerId: string;
      obelisksVisited: number;
      totalObelisks: number;
      previousObelisksVisited: number;
      message: string;
    }
  | {
      kind: 'info';
      title: string;
      message: string;
    };

export interface AdventureActionResult {
  ok: boolean;
  message: string;
  sfx?: string;
  stepsMoved: number;
  combatStarted?: boolean;
  prompt?: AdventurePrompt;
  revealedLocations?: Array<{ label: string; coord: MapCoord }>;
}

// -----------------------------------------------------------------------------
// Movement Cost Calculation
// -----------------------------------------------------------------------------

export function calculateStepCost(
  state: GameState,
  hero: HeroState,
  from: MapCoord,
  to: MapCoord,
  canFly?: boolean,
): number {
  return getTileMoveCost(state.map, from, to, hero, {
    allowFly: canFly,
    allowWaterWalk: hasDailyAdventureBuff(state, hero.id, 'water_walk'),
  });
}

// -----------------------------------------------------------------------------
// Hero Movement & Path Execution
// -----------------------------------------------------------------------------

export function stepHero(
  state: GameState,
  heroId: string,
  nextCoord: MapCoord,
  options?: { flyingOver?: boolean },
): AdventureActionResult {
  const hero = state.heroes[heroId];
  if (!hero || !hero.alive) {
    return { ok: false, message: 'Hero not found.', stepsMoved: 0, sfx: 'error' };
  }
  if (hero.garrisonedTownId) {
    return {
      ok: false,
      message: `${hero.name} is garrisoned in a town. Swap to the town gate to move.`,
      stepsMoved: 0,
      sfx: 'error',
    };
  }
  if (state.combat) {
    return { ok: false, message: 'Cannot move while in combat.', stepsMoved: 0, sfx: 'error' };
  }

  const targetTile = state.map.layers[nextCoord.layer]?.[nextCoord.y]?.[nextCoord.x];
  if (!targetTile) {
    return { ok: false, message: 'Destination is out of bounds.', stepsMoved: 0, sfx: 'error' };
  }

  // Allow stepping onto interactive objects even if marked blocking
  const targetObj = getObjectAtCoord(state, nextCoord);
  const targetHero = getHeroAtCoord(state, nextCoord, hero.id);
  const targetTown = getTownAtCoord(state, nextCoord);

  // Check Boat embarkation / disembarkation (or Water Walk / Fly buffs)
  const canFly = hasDailyAdventureBuff(state, hero.id, 'fly');
  const canWaterWalk = hasDailyAdventureBuff(state, hero.id, 'water_walk');
  const flyingOver = Boolean(canFly && options?.flyingOver);
  const targetIsWater = targetTile.terrain === 'water';

  // Intermediate flight step: soar straight over water, obstacles, border guards, monsters, and objects
  if (flyingOver) {
    const cost = calculateStepCost(state, hero, hero.coord, nextCoord, true);
    if (!canTakeMoveStepThisTurn(hero.movement, cost)) {
      return { ok: false, message: 'Not enough movement points.', stepsMoved: 0, sfx: 'error' };
    }
    leaveCurrentTown(state, hero);
    hero.movement = Math.max(0, hero.movement - cost);
    hero.coord = { ...nextCoord };
    appendHeroTrail(hero, hero.coord);
    updateFogOfWar(state, hero.ownerId);
    return {
      ok: true,
      message: `${hero.name} flies onward.`,
      stepsMoved: 1,
      sfx: 'horse_step',
    };
  }

  if (!hero.inBoat && targetIsWater) {
    if (targetObj?.type === 'boat' && !targetObj.data.boatHeroId && !canFly) {
      // Embark into unoccupied boat (uses remaining movement or 100 minimum)
      if (hero.movement <= 0) {
        return { ok: false, message: 'No movement points left to embark.', stepsMoved: 0, sfx: 'error' };
      }
      leaveCurrentTown(state, hero);
      hero.coord = { ...nextCoord };
      appendHeroTrail(hero, hero.coord);
      hero.inBoat = true;
      hero.boatObjectId = targetObj.id;
      hero.movement = 0; // Classic HoMM III: embarking ends movement for the day
      hero.maxMovement = getHeroMaxMovement(state, hero);
      targetObj.data.boatHeroId = hero.id;
      updateFogOfWar(state, hero.ownerId);
      return {
        ok: true,
        message: `${hero.name} embarked on a boat.`,
        stepsMoved: 1,
        sfx: 'boat_sail',
      };
    }
    if (!canWaterWalk && !canFly) {
      return { ok: false, message: 'Cannot walk on water without a boat.', stepsMoved: 0, sfx: 'error' };
    }
  }

  if (hero.inBoat && !targetIsWater) {
    if (!targetTile.passable && !targetObj && !targetTown) {
      return { ok: false, message: 'Cannot disembark onto impassable terrain.', stepsMoved: 0, sfx: 'error' };
    }
    if (hero.movement <= 0) {
      return { ok: false, message: 'No movement points left to disembark.', stepsMoved: 0, sfx: 'error' };
    }
    // Leave boat behind at previous water tile
    if (hero.boatObjectId && state.map.objects[hero.boatObjectId]) {
      const boat = state.map.objects[hero.boatObjectId];
      boat.coord = { ...hero.coord };
      boat.data.boatHeroId = null;
      const prevTile = state.map.layers[hero.coord.layer]?.[hero.coord.y]?.[hero.coord.x];
      if (prevTile) prevTile.objectId = boat.id;
    }
    hero.inBoat = false;
    hero.boatObjectId = undefined;
    hero.coord = { ...nextCoord };
    appendHeroTrail(hero, hero.coord);
    hero.movement = 0; // Disembarking ends daily movement
    hero.maxMovement = getHeroMaxMovement(state, hero);
    updateFogOfWar(state, hero.ownerId);
    if (targetObj) {
      const interaction = interactWithObject(state, hero, targetObj);
      return { ...interaction, stepsMoved: 1 };
    }
    return {
      ok: true,
      message: `${hero.name} disembarked onto land.`,
      stepsMoved: 1,
      sfx: 'horse_step',
    };
  }

  // Border Guard keymaster check BEFORE entering
  if (targetObj?.type === 'border_guard') {
    const player = getPlayerById(state, hero.ownerId);
    const keyColor = targetObj.data.keyColor;
    if (keyColor && !player?.visitedKeymasterColors.includes(keyColor)) {
      return {
        ok: false,
        message: `Blocked by ${keyColor.replace(/_/g, ' ')} Border Guard. Visit the matching Keymaster Tent first!`,
        stepsMoved: 0,
        sfx: 'error',
      };
    }
    // Unlock & remove border guard
    targetObj.consumed = true;
    const t = state.map.layers[targetObj.coord.layer]?.[targetObj.coord.y]?.[targetObj.coord.x];
    if (t) {
      t.objectId = undefined;
      t.passable = true;
    }
    addLogEntry(
      state,
      `${hero.name} passed the ${keyColor?.replace(/_/g, ' ') ?? ''} Border Guard.`,
      'quest',
      hero.ownerId,
    );
  }

  if (!targetTile.passable && !targetObj && !targetTown && !targetHero && !canFly) {
    return { ok: false, message: 'Tile is impassable.', stepsMoved: 0, sfx: 'error' };
  }

  // Match pathfinding diagonal river/isthmus guard (land diagonal between mountains/trees is allowed!)
  if (
    !canFly &&
    nextCoord.layer === hero.coord.layer &&
    Math.abs(nextCoord.x - hero.coord.x) === 1 &&
    Math.abs(nextCoord.y - hero.coord.y) === 1
  ) {
    const layerTiles = state.map.layers[hero.coord.layer];
    const adj1 = layerTiles?.[hero.coord.y]?.[nextCoord.x];
    const adj2 = layerTiles?.[nextCoord.y]?.[hero.coord.x];
    if (adj1 && adj2) {
      const w1 = adj1.terrain === 'water' && !adj1.bridge;
      const w2 = adj2.terrain === 'water' && !adj2.bridge;
      if (!hero.inBoat && !canWaterWalk && !targetIsWater) {
        if (w1 && w2) {
          return { ok: false, message: 'Cannot leap diagonally across water.', stepsMoved: 0, sfx: 'error' };
        }
      } else if (hero.inBoat && targetIsWater) {
        if (!w1 && !w2) {
          return { ok: false, message: 'Cannot sail diagonally across land.', stepsMoved: 0, sfx: 'error' };
        }
      }
    }
  }

  // Movement cost check (allow final step onto adjacent tile if hero has at least 50 MP)
  const cost = calculateStepCost(state, hero, hero.coord, nextCoord, canFly);
  if (!canTakeMoveStepThisTurn(hero.movement, cost)) {
    return { ok: false, message: 'Not enough movement points.', stepsMoved: 0, sfx: 'error' };
  }

  // Update facing
  if (nextCoord.x > hero.coord.x) hero.facing = 'right';
  else if (nextCoord.x < hero.coord.x) hero.facing = 'left';

  // --- Encounter another Hero ---
  if (targetHero) {
    if (isPlayerAllied(state, hero.ownerId, targetHero.ownerId)) {
      // Friendly hero: share Scholar spells and open trade
      shareScholarSpells(state, hero, targetHero);
      return {
        ok: true,
        message: `${hero.name} met ${targetHero.name}.`,
        stepsMoved: 0,
        sfx: 'click',
        prompt: { kind: 'hero_trade', heroAId: hero.id, heroBId: targetHero.id },
      };
    }
    // Enemy hero: trigger battle!
    hero.movement = Math.max(0, hero.movement - cost);
    startCombat(state, {
      terrain: targetTile.terrain,
      attackerPlayerId: hero.ownerId,
      attackerHeroId: hero.id,
      attackerArmy: hero.army,
      defenderPlayerId: targetHero.ownerId,
      defenderHeroId: targetHero.id,
      defenderArmy: targetHero.army,
    });
    return {
      ok: true,
      message: `${hero.name} engages ${targetHero.name} in battle!`,
      stepsMoved: 1,
      combatStarted: true,
      sfx: 'combat_start',
    };
  }

  // --- Encounter a Town ---
  if (targetTown) {
    if (isPlayerAllied(state, hero.ownerId, targetTown.ownerId)) {
      if (targetTown.visitingHeroId && targetTown.visitingHeroId !== hero.id) {
        const visitor = state.heroes[targetTown.visitingHeroId];
        if (visitor) {
          shareScholarSpells(state, hero, visitor);
          return {
            ok: true,
            message: `${hero.name} met ${visitor.name} at ${targetTown.name}'s gate.`,
            stepsMoved: 0,
            prompt: { kind: 'hero_trade', heroAId: hero.id, heroBId: visitor.id },
          };
        }
      }
      leaveCurrentTown(state, hero);
      hero.movement = Math.max(0, hero.movement - cost);
      hero.coord = { ...targetTown.coord };
      appendHeroTrail(hero, hero.coord);
      hero.visitingTownId = targetTown.id;
      targetTown.visitingHeroId = hero.id;
      teachTownSpellsToHero(state, targetTown, hero);
      applyTownSpecialVisitBonuses(state, targetTown, hero);
      updateFogOfWar(state, hero.ownerId);
      return {
        ok: true,
        message: `${hero.name} entered ${targetTown.name}.`,
        stepsMoved: 1,
        sfx: 'click',
        prompt: { kind: 'enter_town', townId: targetTown.id },
      };
    }

    // Enemy or neutral town
    hero.movement = Math.max(0, hero.movement - cost);
    const defHero =
      (targetTown.garrisonHeroId ? state.heroes[targetTown.garrisonHeroId] : null) ??
      (targetTown.visitingHeroId ? state.heroes[targetTown.visitingHeroId] : null);
    const defArmy = defHero ? defHero.army : targetTown.garrisonArmy;

    if (countTotalUnits(defArmy) === 0 && !defHero) {
      // Undefended town captured immediately!
      captureTownPeacefully(state, hero, targetTown);
      updateFogOfWar(state, hero.ownerId);
      return {
        ok: true,
        message: `${hero.name} captured the undefended town of ${targetTown.name}!`,
        stepsMoved: 1,
        sfx: 'combat_win',
        prompt: { kind: 'enter_town', townId: targetTown.id },
      };
    }

    startCombat(state, {
      terrain: targetTile.terrain,
      attackerPlayerId: hero.ownerId,
      attackerHeroId: hero.id,
      attackerArmy: hero.army,
      defenderPlayerId: targetTown.ownerId,
      defenderHeroId: defHero?.id ?? null,
      defenderArmy: defArmy,
      townId: targetTown.id,
    });
    return {
      ok: true,
      message: `${hero.name} lays siege to ${targetTown.name}!`,
      stepsMoved: 1,
      combatStarted: true,
      sfx: 'combat_start',
    };
  }

  // --- Normal movement onto tile (or into an adventure object) ---
  hero.movement = Math.max(0, hero.movement - cost);

  // Move boat object with hero if sailing
  if (hero.inBoat && hero.boatObjectId && state.map.objects[hero.boatObjectId]) {
    const oldTile = state.map.layers[hero.coord.layer]?.[hero.coord.y]?.[hero.coord.x];
    if (oldTile && oldTile.objectId === hero.boatObjectId) oldTile.objectId = undefined;
    state.map.objects[hero.boatObjectId].coord = { ...nextCoord };
  }

  // 3x3 Monster Zone of Control interception BEFORE claiming any mine/chest/object on nextCoord!
  if (!hero.inBoat && !canFly) {
    const guardMonster = getGuardingMonsterAt(state, nextCoord);
    if (guardMonster) {
      const res = interactWithObject(state, hero, guardMonster);
      return { ...res, stepsMoved: 1 };
    }
  }

  // If stepping onto a combat-triggering object (neutral stack / creature bank / utopia / enemy garrison),
  // keep hero at previous tile until victorious
  if (
    targetObj &&
    (targetObj.type === 'neutral_stack' ||
      targetObj.type === 'creature_bank' ||
      targetObj.type === 'dragon_utopia' ||
      (targetObj.type === 'garrison' && !isPlayerAllied(state, hero.ownerId, targetObj.ownerId ?? null)))
  ) {
    const res = interactWithObject(state, hero, targetObj);
    return { ...res, stepsMoved: 1 };
  }

  leaveCurrentTown(state, hero);
  hero.coord = { ...nextCoord };
  appendHeroTrail(hero, hero.coord);
  updateFogOfWar(state, hero.ownerId);

  if (targetObj && targetObj.id !== hero.boatObjectId) {
    const res = interactWithObject(state, hero, targetObj);
    return { ...res, stepsMoved: 1 };
  }

  return {
    ok: true,
    message: 'Moved.',
    stepsMoved: 1,
    sfx: hero.inBoat ? 'boat_sail' : 'horse_step',
  };
}

export function moveHeroAlongPath(
  state: GameState,
  heroId: string,
  path?: MapCoord[],
): AdventureActionResult {
  const hero = state.heroes[heroId];
  if (!hero || !hero.alive) {
    return { ok: false, message: 'Hero not found.', stepsMoved: 0, sfx: 'error' };
  }
  if (hero.garrisonedTownId) {
    return {
      ok: false,
      message: `${hero.name} is garrisoned in a town. Swap to the town gate to move.`,
      stepsMoved: 0,
      sfx: 'error',
    };
  }

  const route = path ? [...path] : [...(hero.plannedPath ?? [])];
  if (route.length === 0) {
    return { ok: false, message: 'No movement path plotted.', stepsMoved: 0 };
  }

  // Drop leading coordinate if it matches hero's current position
  if (coordsEqual(route[0], hero.coord)) {
    route.shift();
  }

  let totalSteps = 0;
  let lastResult: AdventureActionResult = {
    ok: true,
    message: 'Path completed.',
    stepsMoved: 0,
  };

  const canFly = hasDailyAdventureBuff(state, hero.id, 'fly');
  while (route.length > 0) {
    const next = route[0];
    const stepRes = stepHero(state, heroId, next, {
      flyingOver: canFly && route.length > 1,
    });
    if (!stepRes.ok) {
      lastResult = {
        ...stepRes,
        stepsMoved: totalSteps,
      };
      break;
    }

    route.shift();
    // If stepping onto a subterranean gate / monolith / whirlpool teleported the
    // hero onto the next planned coordinate, consume it cleanly without
    // re-stepping onto the exit portal or double-charging movement points.
    while (route.length > 0 && coordsEqual(route[0], hero.coord)) {
      route.shift();
    }
    totalSteps += stepRes.stepsMoved;
    lastResult = {
      ...stepRes,
      stepsMoved: totalSteps,
    };

    if (
      stepRes.combatStarted ||
      stepRes.prompt ||
      hero.movement <= 0 ||
      (hero.pendingLevelUps && hero.pendingLevelUps.length > 0)
    ) {
      break;
    }
  }

  hero.plannedPath = route;
  return lastResult;
}

function leaveCurrentTown(state: GameState, hero: HeroState): void {
  if (hero.visitingTownId && state.towns[hero.visitingTownId]) {
    const t = state.towns[hero.visitingTownId];
    if (t.visitingHeroId === hero.id) t.visitingHeroId = null;
    hero.visitingTownId = null;
  }
  if (hero.garrisonedTownId && state.towns[hero.garrisonedTownId]) {
    const t = state.towns[hero.garrisonedTownId];
    if (t.garrisonHeroId === hero.id) t.garrisonHeroId = null;
    hero.garrisonedTownId = null;
  }
}

function captureTownPeacefully(
  state: GameState,
  hero: HeroState,
  town: TownState,
): void {
  const oldOwner = town.ownerId ? getPlayerById(state, town.ownerId) : null;
  const newOwner = getPlayerById(state, hero.ownerId);
  if (oldOwner) {
    oldOwner.townIds = oldOwner.townIds.filter((id) => id !== town.id);
  }
  town.ownerId = hero.ownerId;
  if (newOwner && !newOwner.townIds.includes(town.id)) {
    newOwner.townIds.push(town.id);
    newOwner.daysWithoutTown = 0;
  }
  for (const obj of Object.values(state.map.objects)) {
    if (obj.type === 'town' && obj.data.townId === town.id) {
      obj.ownerId = hero.ownerId;
    }
  }
  leaveCurrentTown(state, hero);
  hero.coord = { ...town.coord };
  hero.visitingTownId = town.id;
  town.visitingHeroId = hero.id;
  teachTownSpellsToHero(state, town, hero);
  addLogEntry(
    state,
    `${hero.name} captured ${town.name}!`,
    'town',
    hero.ownerId,
  );
}

// -----------------------------------------------------------------------------
// Adventure Map Object Interactions
// -----------------------------------------------------------------------------

function consumeMapObject(state: GameState, obj: AdventureObject): void {
  obj.consumed = true;
  const tile = state.map.layers[obj.coord.layer]?.[obj.coord.y]?.[obj.coord.x];
  if (tile && tile.objectId === obj.id) {
    tile.objectId = undefined;
  }
}

export function interactWithObject(
  state: GameState,
  hero: HeroState,
  obj: AdventureObject,
): AdventureActionResult {
  const player = getPlayerById(state, hero.ownerId);
  if (!player || obj.consumed) {
    return { ok: true, message: '', stepsMoved: 0 };
  }

  switch (obj.type) {
    // --- Mines ---
    case 'mine': {
      const oldOwnerId = obj.ownerId ?? null;
      if (oldOwnerId && oldOwnerId !== player.id) {
        const oldOwner = getPlayerById(state, oldOwnerId);
        if (oldOwner) {
          oldOwner.mineIds = oldOwner.mineIds.filter((id) => id !== obj.id);
        }
      }
      obj.ownerId = player.id;
      if (!player.mineIds.includes(obj.id)) {
        player.mineIds.push(obj.id);
      }
      const resLabel = obj.data.resourceType ?? 'resource';
      addLogEntry(state, `${hero.name} flagged ${obj.name} (${resLabel}).`, 'resource', player.id);
      return { ok: true, message: `Captured ${obj.name}!`, stepsMoved: 0, sfx: 'pickup_resource' };
    }

    // --- Resource Pile ---
    case 'resource_pile': {
      const res = obj.data.resourceType ?? 'gold';
      const amt = obj.data.resourceAmount ?? (res === 'gold' ? 500 : 5);
      player.resources[res] += amt;
      consumeMapObject(state, obj);
      addLogEntry(state, `${hero.name} collected ${amt} ${res}.`, 'resource', player.id);
      return { ok: true, message: `Picked up ${amt} ${res}.`, stepsMoved: 0, sfx: 'pickup_resource' };
    }

    // --- Campfire / Flotsam / Sea Chest ---
    case 'campfire':
    case 'flotsam':
    case 'sea_chest': {
      const gold = obj.data.goldAmount ?? (obj.type === 'sea_chest' ? 1500 : 500);
      player.resources.gold += gold;
      let extra = `${gold} gold`;
      if (obj.data.secondaryResourceType && obj.data.secondaryResourceAmount) {
        player.resources[obj.data.secondaryResourceType] += obj.data.secondaryResourceAmount;
        extra += ` and ${obj.data.secondaryResourceAmount} ${obj.data.secondaryResourceType}`;
      }
      if (obj.data.artifactId && ARTIFACTS[obj.data.artifactId]) {
        giveArtifactToHero(state, hero, obj.data.artifactId);
        extra += ` + ${ARTIFACTS[obj.data.artifactId].name}`;
      }
      consumeMapObject(state, obj);
      addLogEntry(state, `${hero.name} found ${extra} at ${obj.name}.`, 'resource', player.id);
      return { ok: true, message: `Found ${extra}!`, stepsMoved: 0, sfx: 'pickup_treasure' };
    }

    // --- Treasure Chest (Gold vs XP choice) ---
    case 'treasure_chest': {
      const goldAmount = obj.data.goldAmount ?? 1500;
      const xpAmount = obj.data.xpAmount ?? 1000;
      if (player.type === 'ai') {
        const choice = player.resources.gold < 4000 ? 'gold' : 'xp';
        resolveChestChoice(state, hero.id, obj.id, choice);
        return { ok: true, message: `AI opened chest (${choice}).`, stepsMoved: 0, sfx: 'pickup_treasure' };
      }
      return {
        ok: true,
        message: 'Choose Gold or Experience from the Treasure Chest!',
        stepsMoved: 0,
        sfx: 'pickup_treasure',
        prompt: {
          kind: 'treasure_chest',
          heroId: hero.id,
          objectId: obj.id,
          goldAmount,
          xpAmount,
        },
      };
    }

    // --- Artifact ---
    case 'artifact': {
      const artId = obj.data.artifactId;
      consumeMapObject(state, obj);
      if (artId && ARTIFACTS[artId]) {
        const equipped = giveArtifactToHero(state, hero, artId);
        const msg = `${hero.name} acquired ${ARTIFACTS[artId].name}${equipped ? ' (equipped)' : ' (backpack)'}.`;
        addLogEntry(state, msg, 'hero', player.id);
        return {
          ok: true,
          message: msg,
          stepsMoved: 0,
          sfx: 'pickup_treasure',
          prompt:
            player.type === 'human'
              ? { kind: 'info', title: ARTIFACTS[artId].name, message: ARTIFACTS[artId].description }
              : undefined,
        };
      }
      return { ok: true, message: 'Collected artifact.', stepsMoved: 0, sfx: 'pickup_treasure' };
    }

    // --- Neutral Stack (Diplomacy or Combat) ---
    case 'neutral_stack': {
      const creatureId = obj.data.creatureId ?? 'pikeman';
      const count = obj.data.stackCount ?? 10;
      const def = CREATURES[creatureId];

      // Diplomacy join / flee check
      const dipCheck = evaluateDiplomacy(state, hero, obj);
      if (dipCheck.outcome === 'join_free' || dipCheck.outcome === 'join_gold') {
        if (player.type === 'ai') {
          if (dipCheck.costGold <= player.resources.gold) {
            resolveDiplomacyChoice(state, hero.id, obj.id, true);
            return { ok: true, message: 'Neutral creatures joined AI hero.', stepsMoved: 0, sfx: 'recruit_unit' };
          }
        } else {
          return {
            ok: true,
            message: `${count} ${def.pluralName} wish to join ${hero.name}!`,
            stepsMoved: 0,
            sfx: 'morale_good',
            prompt: {
              kind: 'diplomacy_join',
              heroId: hero.id,
              objectId: obj.id,
              creatureId,
              count,
              costGold: dipCheck.costGold,
            },
          };
        }
      } else if (dipCheck.outcome === 'flee' && !obj.data.neverFlee) {
        consumeMapObject(state, obj);
        hero.coord = { ...obj.coord };
        addLogEntry(
          state,
          `${count} ${def.pluralName} fled in terror before ${hero.name}!`,
          'combat',
          player.id,
        );
        return {
          ok: true,
          message: `The ${def.pluralName} fled before your army!`,
          stepsMoved: 0,
          sfx: 'morale_good',
        };
      }

      // Otherwise trigger combat!
      const tile = state.map.layers[obj.coord.layer]?.[obj.coord.y]?.[obj.coord.x];
      const neutralArmy = buildNeutralArmyStacks(creatureId, count);
      startCombat(state, {
        terrain: tile?.terrain ?? 'grass',
        attackerPlayerId: hero.ownerId,
        attackerHeroId: hero.id,
        attackerArmy: hero.army,
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: neutralArmy,
        neutralObjectId: obj.id,
      });
      return {
        ok: true,
        message: `${hero.name} engages ${count} ${def.pluralName}!`,
        stepsMoved: 0,
        combatStarted: true,
        sfx: 'combat_start',
      };
    }

    // --- Dragon Utopia & Creature Banks ---
    case 'dragon_utopia':
    case 'creature_bank': {
      const tile = state.map.layers[obj.coord.layer]?.[obj.coord.y]?.[obj.coord.x];
      const guardArmy =
        obj.data.guardArmy ??
        makeArmyFromSlots(
          obj.type === 'dragon_utopia'
            ? [
                { creatureId: 'green_dragon', count: 8 },
                { creatureId: 'red_dragon', count: 5 },
                { creatureId: 'gold_dragon', count: 2 },
                { creatureId: 'black_dragon', count: 1 },
              ]
            : [{ creatureId: 'griffin', count: 25 }],
        );
      startCombat(state, {
        terrain: tile?.terrain ?? 'rough',
        attackerPlayerId: hero.ownerId,
        attackerHeroId: hero.id,
        attackerArmy: hero.army,
        defenderPlayerId: null,
        defenderHeroId: null,
        defenderArmy: guardArmy,
        neutralObjectId: obj.id,
      });
      return {
        ok: true,
        message: `${hero.name} assaults ${obj.name}!`,
        stepsMoved: 0,
        combatStarted: true,
        sfx: 'combat_start',
      };
    }

    // --- External Creature Dwelling ---
    case 'dwelling': {
      obj.ownerId = player.id;
      const cid = obj.data.creatureId;
      const avail = obj.data.availableCount ?? 0;
      if (cid && avail > 0) {
        const def = CREATURES[cid];
        const isFree = def.tier === 1;
        const maxAffordable = isFree
          ? avail
          : Math.min(
              avail,
              def.cost.gold && def.cost.gold > 0
                ? Math.floor(player.resources.gold / def.cost.gold)
                : avail,
            );
        if (maxAffordable > 0) {
          const cost = isFree ? {} : scaleResourceCost(def.cost, maxAffordable);
          if (spendResources(player.resources, cost) && addArmyToSlots(hero.army, cid, maxAffordable)) {
            obj.data.availableCount = avail - maxAffordable;
            hero.maxMovement = getHeroMaxMovement(state, hero);
            addLogEntry(
              state,
              `${hero.name} flagged ${obj.name} and recruited ${maxAffordable} ${def.pluralName}.`,
              'hero',
              player.id,
            );
            return {
              ok: true,
              message: `Flagged ${obj.name} and recruited ${maxAffordable} ${def.pluralName}!`,
              stepsMoved: 0,
              sfx: 'recruit_unit',
            };
          }
        }
      }
      addLogEntry(state, `${hero.name} flagged ${obj.name} (+1 weekly growth).`, 'hero', player.id);
      return { ok: true, message: `Flagged ${obj.name}.`, stepsMoved: 0, sfx: 'click' };
    }

    // --- Shrines L1-3 ---
    case 'shrine_1':
    case 'shrine_2':
    case 'shrine_3': {
      const spellId = obj.data.spellId;
      const spellDef = spellId ? SPELLS[spellId] : undefined;
      if (!spellId || !spellDef) {
        return { ok: true, message: 'The shrine is silent.', stepsMoved: 0 };
      }
      const check = canHeroLearnSpell(hero, spellDef);
      if (check.canLearn) {
        hero.spellbook.push(spellId);
        addLogEntry(state, `${hero.name} learned ${spellDef.name} at ${obj.name}.`, 'hero', player.id);
        return { ok: true, message: `Learned ${spellDef.name}!`, stepsMoved: 0, sfx: 'spell_buff' };
      }
      if (check.reason === 'no_spellbook') {
        return { ok: true, message: `${hero.name} needs a Spellbook to learn ${spellDef.name}.`, stepsMoved: 0 };
      }
      if (check.reason === 'needs_wisdom') {
        const req = check.requiredWisdom
          ? `${check.requiredWisdom[0].toUpperCase()}${check.requiredWisdom.slice(1)} Wisdom`
          : 'Wisdom';
        return { ok: true, message: `${hero.name} needs ${req} to learn ${spellDef.name}.`, stepsMoved: 0 };
      }
      return { ok: true, message: `${hero.name} already knows ${spellDef.name}.`, stepsMoved: 0 };
    }

    // --- Witch Hut ---
    case 'witch_hut': {
      const skillId = obj.data.skillId;
      if (!skillId || !SECONDARY_SKILLS[skillId]) {
        return { ok: true, message: 'The Witch Hut is empty.', stepsMoved: 0 };
      }
      const already = getHeroSkillLevel(hero, skillId);
      if (already) {
        return { ok: true, message: `${hero.name} already knows ${SECONDARY_SKILLS[skillId].name}.`, stepsMoved: 0 };
      }
      if (hero.secondarySkills.length >= MAX_SECONDARY_SKILLS) {
        return { ok: true, message: `${hero.name} cannot learn any more secondary skills.`, stepsMoved: 0 };
      }
      hero.secondarySkills.push({ skillId, level: 'basic' });
      hero.maxMana = getHeroMaxMana(hero);
      hero.maxMovement = getHeroMaxMovement(state, hero);
      addLogEntry(
        state,
        `Witch Hut taught ${hero.name} Basic ${SECONDARY_SKILLS[skillId].name}.`,
        'hero',
        player.id,
      );
      return {
        ok: true,
        message: `Learned Basic ${SECONDARY_SKILLS[skillId].name}!`,
        stepsMoved: 0,
        sfx: 'level_up',
      };
    }

    // --- Learning Stone ---
    case 'learning_stone': {
      obj.visitedByHeroIds = obj.visitedByHeroIds ?? [];
      if (obj.visitedByHeroIds.includes(hero.id)) {
        return { ok: true, message: `${hero.name} already studied this Learning Stone.`, stepsMoved: 0 };
      }
      obj.visitedByHeroIds.push(hero.id);
      const lvlChoices = awardHeroXp(state, hero.id, 1000);
      return {
        ok: true,
        message: `${hero.name} gained 1,000 XP from the Learning Stone!`,
        stepsMoved: 0,
        sfx: 'level_up',
        prompt: lvlChoices[0] ? { kind: 'level_up', choice: lvlChoices[0] } : undefined,
      };
    }

    // --- Weekly Windmill & Water Wheel ---
    case 'windmill':
    case 'water_wheel': {
      if (obj.lootedThisWeek) {
        return { ok: true, message: `${obj.name} has nothing left this week.`, stepsMoved: 0 };
      }
      obj.lootedThisWeek = true;
      if (obj.type === 'water_wheel') {
        const gold = state.date.week === 1 && state.date.month === 1 ? 500 : 1000;
        player.resources.gold += gold;
        addLogEntry(state, `${hero.name} collected ${gold} gold from ${obj.name}.`, 'resource', player.id);
        return { ok: true, message: `Collected ${gold} gold!`, stepsMoved: 0, sfx: 'pickup_resource' };
      }
      const rareTypes: ResourceType[] = ['ore', 'mercury', 'sulfur', 'crystal', 'gems'];
      const res = pickRandom(state, rareTypes) ?? 'mercury';
      const amt = nextInt(state, 3, 6);
      player.resources[res] += amt;
      addLogEntry(state, `${hero.name} collected ${amt} ${res} from ${obj.name}.`, 'resource', player.id);
      return { ok: true, message: `Windmill yielded ${amt} ${res}!`, stepsMoved: 0, sfx: 'pickup_resource' };
    }

    // --- Obelisk (Grail Puzzle Map) ---
    case 'obelisk': {
      obj.data.visitedByPlayerIds = obj.data.visitedByPlayerIds ?? [];
      if (obj.data.visitedByPlayerIds.includes(player.id)) {
        return { ok: true, message: 'Your kingdom has already recorded this Obelisk.', stepsMoved: 0 };
      }
      obj.data.visitedByPlayerIds.push(player.id);
      const prevVisited = player.obelisksVisited;
      player.obelisksVisited += 1;
      const totalObelisks = Math.max(1, state.map.totalObelisks);
      const msg = `Obelisk deciphered! (${player.obelisksVisited}/${totalObelisks} puzzle pieces revealed)`;
      addLogEntry(state, `${player.name}: ${msg}`, 'quest', player.id);
      return {
        ok: true,
        message: msg,
        stepsMoved: 0,
        sfx: 'spell_buff',
        prompt:
          player.type === 'human'
            ? {
                kind: 'obelisk_puzzle',
                playerId: player.id,
                obelisksVisited: player.obelisksVisited,
                totalObelisks,
                previousObelisksVisited: prevVisited,
                message: msg,
              }
            : undefined,
      };
    }

    // --- Keymaster Tent ---
    case 'keymaster_tent': {
      const color = obj.data.keyColor;
      if (color && !player.visitedKeymasterColors.includes(color)) {
        player.visitedKeymasterColors.push(color);
        const msg = `Learned the ${color.replace(/_/g, ' ')} Keymaster's password!`;
        addLogEntry(state, `${player.name}: ${msg}`, 'quest', player.id);
        return { ok: true, message: msg, stepsMoved: 0, sfx: 'pickup_treasure' };
      }
      return { ok: true, message: 'Keymaster password already known.', stepsMoved: 0 };
    }

    // --- Subterranean Gate / Monoliths / Whirlpool ---
    case 'subterranean_gate':
    case 'monolith_one_way_in':
    case 'monolith_two_way':
    case 'whirlpool': {
      let dest = obj.data.targetCoord;
      if (!dest) {
        // Auto-resolve matching portal by channel or type
        const targetType =
          obj.type === 'monolith_one_way_in' ? 'monolith_one_way_out' : obj.type;
        const candidates = Object.values(state.map.objects).filter(
          (o) =>
            o.id !== obj.id &&
            o.type === targetType &&
            (obj.data.portalChannel === undefined ||
              o.data.portalChannel === obj.data.portalChannel),
        );
        const chosen = pickRandom(state, candidates);
        if (chosen) dest = chosen.coord;
      }
      if (dest) {
        hero.coord = { ...dest };
        appendHeroTrail(hero, hero.coord);
        if (hero.inBoat && hero.boatObjectId && state.map.objects[hero.boatObjectId]) {
          state.map.objects[hero.boatObjectId].coord = { ...dest };
        }
        updateFogOfWar(state, hero.ownerId);
        addLogEntry(state, `${hero.name} traveled through ${obj.name}.`, 'hero', player.id);
        return { ok: true, message: `Teleported via ${obj.name}!`, stepsMoved: 0, sfx: 'portal' };
      }
      return { ok: true, message: `${obj.name} leads nowhere.`, stepsMoved: 0 };
    }

    // --- Garrison ---
    case 'garrison': {
      if (isPlayerAllied(state, hero.ownerId, obj.ownerId ?? null)) {
        return { ok: true, message: `Passed through allied ${obj.name}.`, stepsMoved: 0 };
      }
      const garrisonArmy = obj.data.garrisonArmy ?? createEmptyArmy();
      if (countTotalUnits(garrisonArmy) === 0) {
        obj.ownerId = hero.ownerId;
        return { ok: true, message: `Captured undefended ${obj.name}.`, stepsMoved: 0 };
      }
      const tile = state.map.layers[obj.coord.layer]?.[obj.coord.y]?.[obj.coord.x];
      startCombat(state, {
        terrain: tile?.terrain ?? 'rough',
        attackerPlayerId: hero.ownerId,
        attackerHeroId: hero.id,
        attackerArmy: hero.army,
        defenderPlayerId: obj.ownerId ?? null,
        defenderHeroId: null,
        defenderArmy: garrisonArmy,
        neutralObjectId: obj.id,
      });
      return { ok: true, message: `${hero.name} attacks ${obj.name}!`, stepsMoved: 0, combatStarted: true, sfx: 'combat_start' };
    }

    // --- Magic Well ---
    case 'magic_well': {
      hero.maxMana = getHeroMaxMana(hero);
      hero.mana = Math.max(hero.mana, hero.maxMana);
      return { ok: true, message: `${hero.name}'s spell points were fully restored.`, stepsMoved: 0, sfx: 'spell_buff' };
    }

    // --- Stables ---
    case 'stables': {
      let upgraded = 0;
      for (const slot of hero.army) {
        if (slot && slot.creatureId === 'cavalier') {
          slot.creatureId = 'champion';
          upgraded += slot.count;
        }
      }
      if (!hero.temporaryBonuses.visitedStablesThisWeek) {
        hero.temporaryBonuses.visitedStablesThisWeek = true;
        hero.temporaryBonuses.movementBonusThisWeek += 400;
        hero.movement += 400;
        hero.maxMovement = getHeroMaxMovement(state, hero);
      }
      return {
        ok: true,
        message: `Stables granted +400 movement this week${upgraded > 0 ? ` and trained ${upgraded} Cavaliers into Champions` : ''}!`,
        stepsMoved: 0,
        sfx: 'horse_step',
      };
    }

    // --- Fountain of Youth / Temple / Buoy ---
    case 'fountain_of_youth': {
      if (!hero.temporaryBonuses.visitedFountainThisWeek) {
        hero.temporaryBonuses.visitedFountainThisWeek = true;
        hero.temporaryBonuses.movementBonusThisWeek += 400;
        hero.movement += 400;
        hero.temporaryBonuses.moraleUntilNextBattle += 1;
        hero.maxMovement = getHeroMaxMovement(state, hero);
      }
      return { ok: true, message: '+400 movement and +1 Morale until next battle!', stepsMoved: 0, sfx: 'morale_good' };
    }

    case 'temple':
    case 'buoy': {
      const bonus = obj.type === 'temple' && state.date.day === 7 ? 2 : 1;
      hero.temporaryBonuses.moraleUntilNextBattle = Math.max(
        hero.temporaryBonuses.moraleUntilNextBattle,
        bonus,
      );
      return { ok: true, message: `+${bonus} Morale until next battle.`, stepsMoved: 0, sfx: 'morale_good' };
    }

    // --- Permanent Stat Boosters (once per hero) ---
    case 'arena':
    case 'mercenary_camp':
    case 'marletto_tower':
    case 'star_axis':
    case 'garden_of_revelation': {
      obj.visitedByHeroIds = obj.visitedByHeroIds ?? [];
      if (obj.visitedByHeroIds.includes(hero.id)) {
        return { ok: true, message: `${hero.name} already trained at ${obj.name}.`, stepsMoved: 0 };
      }
      obj.visitedByHeroIds.push(hero.id);
      let label = '';
      if (obj.type === 'arena') {
        hero.stats.attack += 1;
        hero.stats.defense += 1;
        label = '+1 Attack and +1 Defense';
      } else if (obj.type === 'mercenary_camp') {
        hero.stats.attack += 1;
        label = '+1 Attack';
      } else if (obj.type === 'marletto_tower') {
        hero.stats.defense += 1;
        label = '+1 Defense';
      } else if (obj.type === 'star_axis') {
        hero.stats.power += 1;
        label = '+1 Spell Power';
      } else {
        hero.stats.knowledge += 1;
        hero.maxMana = getHeroMaxMana(hero);
        label = '+1 Knowledge';
      }
      addLogEntry(state, `${hero.name} gained ${label} at ${obj.name}.`, 'hero', player.id);
      return { ok: true, message: `${hero.name} permanently gained ${label}!`, stepsMoved: 0, sfx: 'level_up' };
    }

    // --- Observation Tower ---
    case 'observation_tower': {
      obj.visitedByHeroIds = obj.visitedByHeroIds ?? [];
      if (!obj.visitedByHeroIds.includes(hero.id)) {
        obj.visitedByHeroIds.push(hero.id);
      }
      revealRadius(
        player.visibility,
        state.map.width,
        state.map.height,
        obj.coord,
        OBSERVATION_TOWER_RADIUS,
        1,
      );
      return { ok: true, message: `${obj.name} revealed the surrounding lands!`, stepsMoved: 0, sfx: 'spell_buff' };
    }

    // --- Lighthouse ---
    case 'lighthouse': {
      obj.ownerId = player.id;
      return { ok: true, message: `Flagged ${obj.name} (+500 sea movement).`, stepsMoved: 0, sfx: 'click' };
    }

    // --- Adventure Map Shipyard ---
    case 'shipyard': {
      const waterCoord = findAdjacentWaterCoord(state, obj.coord);
      if (waterCoord && spendResources(player.resources, SHIPYARD_BOAT_COST)) {
        const boatId = `boat_sy_${state.date.totalDays}_${Object.keys(state.map.objects).length + 1}`;
        state.map.objects[boatId] = {
          id: boatId,
          type: 'boat',
          coord: waterCoord,
          name: 'Boat',
          ownerId: player.id,
          data: { boatHeroId: null },
        };
        const wt = state.map.layers[waterCoord.layer]?.[waterCoord.y]?.[waterCoord.x];
        if (wt) wt.objectId = boatId;
        return { ok: true, message: 'Built a Boat at the Shipyard!', stepsMoved: 0, sfx: 'boat_sail' };
      }
      return { ok: true, message: 'Need 1000 gold, 10 wood, and free water to build a Boat.', stepsMoved: 0 };
    }

    // --- Trading Post / Tavern / Signpost ---
    case 'trading_post':
      return {
        ok: true,
        message: 'Visited Trading Post (5-Marketplace exchange rates).',
        stepsMoved: 0,
        prompt: { kind: 'trading_post', heroId: hero.id, objectId: obj.id },
      };

    case 'tavern':
      return {
        ok: true,
        message: 'Visited Tavern.',
        stepsMoved: 0,
        prompt: { kind: 'tavern', heroId: hero.id, objectId: obj.id },
      };

    case 'signpost':
      return {
        ok: true,
        message: obj.data.message ?? 'The signpost is weathered and unreadable.',
        stepsMoved: 0,
        prompt:
          player.type === 'human'
            ? { kind: 'info', title: 'Signpost', message: obj.data.message ?? 'Beware the dragons ahead.' }
            : undefined,
      };

    default:
      return { ok: true, message: '', stepsMoved: 0 };
  }
}

// -----------------------------------------------------------------------------
// Treasure Chest & Diplomacy Resolution
// -----------------------------------------------------------------------------

export function resolveChestChoice(
  state: GameState,
  heroId: string,
  objectId: string,
  choice: 'gold' | 'xp',
): AdventureActionResult {
  const hero = state.heroes[heroId];
  const obj = state.map.objects[objectId];
  if (!hero || !obj || obj.consumed) {
    return { ok: false, message: 'Treasure chest already claimed.', stepsMoved: 0, sfx: 'error' };
  }
  const player = getPlayerById(state, hero.ownerId);
  if (!player) return { ok: false, message: 'Owner not found.', stepsMoved: 0, sfx: 'error' };

  const goldAmount = obj.data.goldAmount ?? 1500;
  const xpAmount = obj.data.xpAmount ?? 1000;
  consumeMapObject(state, obj);

  if (choice === 'gold') {
    player.resources.gold += goldAmount;
    addLogEntry(state, `${hero.name} claimed ${goldAmount} gold from a Treasure Chest.`, 'resource', player.id);
    return { ok: true, message: `Claimed ${goldAmount} gold!`, stepsMoved: 0, sfx: 'pickup_treasure' };
  }

  const choices = awardHeroXp(state, hero.id, xpAmount);
  addLogEntry(state, `${hero.name} gained ${xpAmount} XP from a Treasure Chest.`, 'hero', player.id);
  return {
    ok: true,
    message: `Gained ${xpAmount} experience!`,
    stepsMoved: 0,
    sfx: 'level_up',
    prompt: choices[0] ? { kind: 'level_up', choice: choices[0] } : undefined,
  };
}

export function evaluateDiplomacy(
  state: GameState,
  hero: HeroState,
  obj: AdventureObject,
): { outcome: 'join_free' | 'join_gold' | 'flee' | 'fight'; costGold: number } {
  const cid = obj.data.creatureId ?? 'pikeman';
  const count = obj.data.stackCount ?? 10;
  const def = CREATURES[cid];
  if (!def) return { outcome: 'fight', costGold: 0 };

  const heroPower = getArmyStrength(hero.army, hero);
  const neutralPower = def.aiValue * count;
  const ratio = neutralPower > 0 ? heroPower / neutralPower : 10;

  const dipLvl = getHeroSkillLevel(hero, 'diplomacy');
  const dipBonus = dipLvl === 'expert' ? 3 : dipLvl === 'advanced' ? 2 : dipLvl === 'basic' ? 1 : 0;
  const hasStatesmansMedal = hero.equipment.neck === 'statesmans_medal';
  const artifactSympathy = hasStatesmansMedal ? 1 : 0;

  const dispScore: Record<string, number> = {
    compliant: 4,
    friendly: 2,
    aggressive: 0,
    hostile: -2,
    savage: -4,
  };
  const sympathy = (dispScore[obj.data.disposition ?? 'aggressive'] ?? 0) + dipBonus * 1.5 + artifactSympathy;

  if (ratio >= 2.2 && sympathy >= 2) {
    return { outcome: 'join_free', costGold: 0 };
  }
  if (ratio >= 1.5 && (dipBonus > 0 || hasStatesmansMedal) && sympathy >= 1) {
    const discountMult = (1 - dipBonus * 0.15) * (hasStatesmansMedal ? 0.85 : 1);
    const costGold = Math.round((def.cost.gold ?? 100) * count * discountMult);
    return { outcome: 'join_gold', costGold };
  }
  if (ratio >= 3.0 && !obj.data.neverFlee && nextRandom(state) < 0.75) {
    return { outcome: 'flee', costGold: 0 };
  }
  return { outcome: 'fight', costGold: 0 };
}

export function resolveDiplomacyChoice(
  state: GameState,
  heroId: string,
  objectId: string,
  accept: boolean,
): AdventureActionResult {
  const hero = state.heroes[heroId];
  const obj = state.map.objects[objectId];
  if (!hero || !obj || obj.consumed) {
    return { ok: false, message: 'Encounter no longer active.', stepsMoved: 0 };
  }

  const cid = obj.data.creatureId ?? 'pikeman';
  const count = obj.data.stackCount ?? 10;
  const def = CREATURES[cid];
  const player = getPlayerById(state, hero.ownerId)!;

  if (accept) {
    const dip = evaluateDiplomacy(state, hero, obj);
    if (dip.costGold > 0 && !spendResources(player.resources, { gold: dip.costGold })) {
      return { ok: false, message: `Need ${dip.costGold} gold for them to join.`, stepsMoved: 0, sfx: 'error' };
    }
    if (!addArmyToSlots(hero.army, cid, count)) {
      if (dip.costGold > 0) player.resources.gold += dip.costGold;
      return { ok: false, message: 'No empty army slots to accept these creatures.', stepsMoved: 0, sfx: 'error' };
    }
    consumeMapObject(state, obj);
    hero.coord = { ...obj.coord };
    hero.maxMovement = getHeroMaxMovement(state, hero);
    addLogEntry(state, `${count} ${def.pluralName} joined ${hero.name}'s army!`, 'hero', player.id);
    return { ok: true, message: `${count} ${def.pluralName} joined your army!`, stepsMoved: 0, sfx: 'recruit_unit' };
  }

  // Declined: fight them!
  const tile = state.map.layers[obj.coord.layer]?.[obj.coord.y]?.[obj.coord.x];
  startCombat(state, {
    terrain: tile?.terrain ?? 'grass',
    attackerPlayerId: hero.ownerId,
    attackerHeroId: hero.id,
    attackerArmy: hero.army,
    defenderPlayerId: null,
    defenderHeroId: null,
    defenderArmy: buildNeutralArmyStacks(cid, count),
    neutralObjectId: obj.id,
  });
  return {
    ok: true,
    message: `${hero.name} attacks the ${def.pluralName}!`,
    stepsMoved: 0,
    combatStarted: true,
    sfx: 'combat_start',
  };
}

function buildNeutralArmyStacks(
  creatureId: NonNullable<AdventureObject['data']['creatureId']>,
  totalCount: number,
) {
  const stackNum = totalCount >= 24 ? 4 : totalCount >= 10 ? 3 : totalCount >= 4 ? 2 : 1;
  const perStack = Math.floor(totalCount / stackNum);
  let rem = totalCount - perStack * stackNum;
  const slots = [];
  for (let i = 0; i < stackNum; i++) {
    const cnt = perStack + (rem > 0 ? 1 : 0);
    if (rem > 0) rem--;
    if (cnt > 0) slots.push({ creatureId, count: cnt });
  }
  return makeArmyFromSlots(slots);
}

// -----------------------------------------------------------------------------
// Artifacts & Hero-to-Hero Trading
// -----------------------------------------------------------------------------

export function giveArtifactToHero(
  state: GameState,
  hero: HeroState,
  artifactId: ArtifactId,
): boolean {
  const openSlot = findOpenArtifactSlot(hero, artifactId);
  if (openSlot) {
    hero.equipment[openSlot] = artifactId;
    recalcHeroDerivedStats(state, hero);
    return true;
  }
  hero.backpack.push(artifactId);
  return false;
}

export function equipArtifact(
  state: GameState,
  heroId: string,
  artifactId: ArtifactId,
  preferredSlot?: ArtifactSlot,
): AdventureActionResult {
  const hero = state.heroes[heroId];
  if (!hero) return { ok: false, message: 'Hero not found.', stepsMoved: 0, sfx: 'error' };
  const def = ARTIFACTS[artifactId];
  if (!def) return { ok: false, message: 'Artifact not found.', stepsMoved: 0, sfx: 'error' };

  const bpIdx = hero.backpack.indexOf(artifactId);
  if (bpIdx < 0) return { ok: false, message: 'Artifact not in backpack.', stepsMoved: 0, sfx: 'error' };

  let targetSlot: ArtifactSlot | null = null;
  if (preferredSlot && ARTIFACT_SLOT_TO_TYPE[preferredSlot] === def.slotType) {
    targetSlot = preferredSlot;
  } else {
    targetSlot =
      findOpenArtifactSlot(hero, artifactId) ??
      ARTIFACT_SLOTS.find((s) => ARTIFACT_SLOT_TO_TYPE[s] === def.slotType) ??
      null;
  }
  if (!targetSlot) return { ok: false, message: 'No matching artifact slot.', stepsMoved: 0, sfx: 'error' };

  hero.backpack.splice(bpIdx, 1);
  const existing = hero.equipment[targetSlot];
  if (existing) hero.backpack.push(existing);
  hero.equipment[targetSlot] = artifactId;

  // Apply grant_all_spells_school Tome effects immediately if hero has spellbook
  for (const eff of def.effects) {
    if (eff.kind === 'grant_all_spells_school' && eff.school && hero.hasSpellbook) {
      for (const s of Object.values(SPELLS)) {
        if (s.school === eff.school && !hero.spellbook.includes(s.id)) {
          hero.spellbook.push(s.id);
        }
      }
    }
  }

  recalcHeroDerivedStats(state, hero);
  return { ok: true, message: `Equipped ${def.name}.`, stepsMoved: 0, sfx: 'click' };
}

export function unequipArtifact(
  state: GameState,
  heroId: string,
  slot: ArtifactSlot,
): AdventureActionResult {
  const hero = state.heroes[heroId];
  if (!hero) return { ok: false, message: 'Hero not found.', stepsMoved: 0, sfx: 'error' };
  const existing = hero.equipment[slot];
  if (!existing) return { ok: false, message: 'Slot is empty.', stepsMoved: 0 };

  hero.equipment[slot] = null;
  hero.backpack.push(existing);
  recalcHeroDerivedStats(state, hero);
  return { ok: true, message: `Unequipped ${ARTIFACTS[existing]?.name ?? existing}.`, stepsMoved: 0, sfx: 'click' };
}

function recalcHeroDerivedStats(state: GameState, hero: HeroState): void {
  hero.maxMana = getHeroMaxMana(hero);
  hero.mana = Math.min(hero.mana, hero.maxMana * 2);
  hero.maxMovement = getHeroMaxMovement(state, hero);
}

function shareScholarSpells(state: GameState, a: HeroState, b: HeroState): SpellId[] {
  const shared: SpellId[] = [];
  const teach = (teacher: HeroState, student: HeroState) => {
    const sch = getHeroSkillLevel(teacher, 'scholar');
    if (!sch || !student.hasSpellbook) return;
    const maxTier = sch === 'expert' ? 4 : sch === 'advanced' ? 3 : 2;
    let count = 0;
    for (const sid of teacher.spellbook) {
      const def = SPELLS[sid];
      if (def && def.tier <= maxTier && !student.spellbook.includes(sid)) {
        student.spellbook.push(sid);
        shared.push(sid);
        count++;
      }
    }
    if (count > 0) {
      addLogEntry(state, `${teacher.name} taught ${student.name} ${count} spell(s) via Scholar.`, 'hero', teacher.ownerId);
    }
  };
  teach(a, b);
  teach(b, a);
  return shared;
}

export function canHeroesTrade(
  state: GameState,
  heroAId: string,
  heroBId: string,
): boolean {
  if (heroAId === heroBId) return false;
  const a = state.heroes[heroAId];
  const b = state.heroes[heroBId];
  if (!a || !b || !a.alive || !b.alive) return false;
  if (a.ownerId !== b.ownerId) return false;
  if (a.garrisonedTownId || b.garrisonedTownId) return false;
  if (a.coord.layer !== b.coord.layer) return false;
  const chebyshev = Math.max(
    Math.abs(a.coord.x - b.coord.x),
    Math.abs(a.coord.y - b.coord.y),
  );
  return chebyshev <= 1;
}

export function initiateHeroExchange(
  state: GameState,
  heroAId: string,
  heroBId: string,
): { ok: boolean; sharedSpells: SpellId[]; message: string } {
  if (!canHeroesTrade(state, heroAId, heroBId)) {
    return {
      ok: false,
      sharedSpells: [],
      message: 'Heroes must be alive, allied, and standing adjacent to exchange.',
    };
  }
  const a = state.heroes[heroAId];
  const b = state.heroes[heroBId];
  const sharedSpells = shareScholarSpells(state, a, b);
  const message =
    sharedSpells.length > 0
      ? `${a.name} and ${b.name} exchanged ${sharedSpells.length} spell(s) via Scholar!`
      : `${a.name} and ${b.name} opened trade.`;
  return { ok: true, sharedSpells, message };
}

export function tradeHeroArmySlot(
  state: GameState,
  heroAId: string,
  slotA: number,
  heroBId: string,
  slotB: number,
  splitAmount?: number,
): AdventureActionResult {
  const a = state.heroes[heroAId];
  const b = state.heroes[heroBId];
  if (!a || !b) return { ok: false, message: 'Hero not found.', stepsMoved: 0, sfx: 'error' };
  const res =
    splitAmount !== undefined
      ? splitArmyStack(a.army, slotA, b.army, slotB, splitAmount, true)
      : swapArmySlots(a.army, slotA, b.army, slotB, true, true);
  if (res.ok) {
    a.maxMovement = getHeroMaxMovement(state, a);
    b.maxMovement = getHeroMaxMovement(state, b);
  }
  return { ...res, stepsMoved: 0 };
}

export function transferAllTroopsBetweenHeroes(
  state: GameState,
  fromHeroId: string,
  toHeroId: string,
): AdventureActionResult {
  const from = state.heroes[fromHeroId];
  const to = state.heroes[toHeroId];
  if (!from || !to) {
    return { ok: false, message: 'Hero not found.', stepsMoved: 0, sfx: 'error' };
  }

  // Pick the weakest stack (lowest creature aiValue) to keep 1 unit so fromHero never has 0 creatures
  let keepSlotIdx = -1;
  let lowestVal = Infinity;
  for (let i = 0; i < from.army.length; i++) {
    const s = from.army[i];
    if (!s || s.count <= 0) continue;
    const val = CREATURES[s.creatureId]?.aiValue ?? 100;
    if (val < lowestVal) {
      lowestVal = val;
      keepSlotIdx = i;
    }
  }
  if (keepSlotIdx < 0) {
    return { ok: false, message: `${from.name} has no troops to transfer.`, stepsMoved: 0, sfx: 'error' };
  }

  let transferredStacks = 0;
  let transferredUnits = 0;
  for (let i = 0; i < from.army.length; i++) {
    const s = from.army[i];
    if (!s || s.count <= 0) continue;
    const movable = i === keepSlotIdx ? s.count - 1 : s.count;
    if (movable <= 0) continue;
    if (addArmyToSlots(to.army, s.creatureId, movable)) {
      s.count -= movable;
      if (s.count <= 0) from.army[i] = null;
      transferredStacks++;
      transferredUnits += movable;
    }
  }

  normalizeArmy(from.army);
  normalizeArmy(to.army);
  from.maxMovement = getHeroMaxMovement(state, from);
  to.maxMovement = getHeroMaxMovement(state, to);

  if (transferredUnits === 0) {
    return {
      ok: false,
      message: `No additional troops could be transferred to ${to.name}.`,
      stepsMoved: 0,
      sfx: 'error',
    };
  }

  return {
    ok: true,
    message: `Transferred ${transferredUnits} troop(s) across ${transferredStacks} stack(s) to ${to.name}.`,
    stepsMoved: 0,
    sfx: 'click',
  };
}

export function transferHeroArtifact(
  state: GameState,
  fromHeroId: string,
  toHeroId: string,
  artifactId: ArtifactId,
): AdventureActionResult {
  const from = state.heroes[fromHeroId];
  const to = state.heroes[toHeroId];
  if (!from || !to) return { ok: false, message: 'Hero not found.', stepsMoved: 0, sfx: 'error' };

  const bpIdx = from.backpack.indexOf(artifactId);
  if (bpIdx >= 0) {
    from.backpack.splice(bpIdx, 1);
  } else {
    // Also support transferring directly from an equipped paper-doll slot!
    const eqSlot = ARTIFACT_SLOTS.find((s) => from.equipment[s] === artifactId);
    if (!eqSlot) {
      return { ok: false, message: `${from.name} does not carry that artifact.`, stepsMoved: 0, sfx: 'error' };
    }
    from.equipment[eqSlot] = null;
  }

  giveArtifactToHero(state, to, artifactId);
  recalcHeroDerivedStats(state, from);
  recalcHeroDerivedStats(state, to);
  return { ok: true, message: `Transferred ${ARTIFACTS[artifactId]?.name ?? artifactId} to ${to.name}.`, stepsMoved: 0, sfx: 'click' };
}

// -----------------------------------------------------------------------------
// Visited / Already-Collected Status Helper (All Map Objects)
// -----------------------------------------------------------------------------

export interface MapObjectVisitStatus {
  status: 'available' | 'visited' | 'owned' | 'enemy' | 'neutral';
  label: string;
  detail?: string;
}

export function getMapObjectVisitStatus(
  state: GameState,
  obj: AdventureObject,
  hero: HeroState | null,
): MapObjectVisitStatus {
  const heroName = hero?.name ?? 'Hero';
  const playerId = hero?.ownerId ?? state.players[state.currentPlayerIndex]?.id ?? null;
  const player = playerId ? getPlayerById(state, playerId) : undefined;

  if (obj.consumed) {
    return { status: 'visited', label: 'Already claimed / cleared' };
  }

  switch (obj.type) {
    // Weekly income objects
    case 'water_wheel':
    case 'windmill':
      return obj.lootedThisWeek
        ? {
            status: 'visited',
            label: 'Already visited this week (Resets Day 1)',
          }
        : {
            status: 'available',
            label: '✓ Ready this week',
          };

    // Weekly hero buff objects
    case 'stables':
      return hero?.temporaryBonuses.visitedStablesThisWeek
        ? {
            status: 'visited',
            label: `Already visited by ${heroName} this week (Resets Day 1)`,
          }
        : {
            status: 'available',
            label: '✓ Ready this week (+400 Movement)',
          };

    case 'fountain_of_youth':
      return hero?.temporaryBonuses.visitedFountainThisWeek
        ? {
            status: 'visited',
            label: `Already visited by ${heroName} this week (Resets Day 1)`,
          }
        : {
            status: 'available',
            label: '✓ Ready this week (+400 Movement, +1 Morale)',
          };

    // Battle-buff objects
    case 'temple':
    case 'buoy':
      return (hero?.temporaryBonuses.moraleUntilNextBattle ?? 0) > 0
        ? {
            status: 'visited',
            label: `Morale blessing already active on ${heroName}`,
          }
        : {
            status: 'available',
            label: '✓ Ready to visit (+Morale until next battle)',
          };

    case 'magic_well':
      return hero && hero.mana >= hero.maxMana
        ? {
            status: 'visited',
            label: `${heroName}'s mana is already full`,
          }
        : {
            status: 'available',
            label: '✓ Restores full Spell Points',
          };

    // Permanent once-per-hero objects
    case 'learning_stone':
    case 'arena':
    case 'mercenary_camp':
    case 'marletto_tower':
    case 'star_axis':
    case 'garden_of_revelation':
    case 'observation_tower': {
      const visited = Boolean(hero && (obj.visitedByHeroIds ?? []).includes(hero.id));
      return visited
        ? { status: 'visited', label: `Already visited by ${heroName}` }
        : { status: 'available', label: `✓ Not visited by ${heroName}` };
    }

    case 'witch_hut': {
      const skillId = obj.data.skillId;
      const already = Boolean(hero && skillId && getHeroSkillLevel(hero, skillId));
      return already
        ? { status: 'visited', label: `Already known by ${heroName}` }
        : { status: 'available', label: `✓ Not visited by ${heroName}` };
    }

    case 'shrine_1':
    case 'shrine_2':
    case 'shrine_3': {
      const spellId = obj.data.spellId;
      const spellDef = spellId ? SPELLS[spellId] : undefined;
      if (hero && spellId && hero.spellbook.includes(spellId)) {
        return { status: 'visited', label: `Already learned by ${heroName}` };
      }
      return {
        status: 'available',
        label: `✓ Not visited by ${heroName}`,
        detail: spellDef ? `Teaches ${spellDef.name}` : undefined,
      };
    }

    case 'obelisk': {
      const visited = Boolean(
        playerId && (obj.data.visitedByPlayerIds ?? []).includes(playerId),
      );
      return visited
        ? { status: 'visited', label: 'Already visited by your kingdom' }
        : { status: 'available', label: '✓ Not visited (Reveals Grail Puzzle)' };
    }

    case 'keymaster_tent': {
      const color = obj.data.keyColor;
      const held = Boolean(color && player?.visitedKeymasterColors.includes(color));
      return held
        ? { status: 'visited', label: `${color?.replace(/_/g, ' ') ?? ''} Key already held` }
        : { status: 'available', label: `✓ Unclaimed ${color?.replace(/_/g, ' ') ?? ''} Keymaster Tent` };
    }

    case 'border_guard': {
      const color = obj.data.keyColor;
      const held = Boolean(color && player?.visitedKeymasterColors.includes(color));
      return held
        ? { status: 'available', label: `✓ Password held — passable` }
        : { status: 'enemy', label: `Locked (Requires ${color?.replace(/_/g, ' ') ?? ''} Keymaster)` };
    }

    // One-time consumables & Creature Banks
    case 'treasure_chest':
    case 'resource_pile':
    case 'artifact':
    case 'campfire':
    case 'flotsam':
    case 'sea_chest':
      return { status: 'available', label: '✓ Unclaimed pickup' };

    case 'dragon_utopia':
    case 'creature_bank':
      return { status: 'available', label: '✓ Guarded treasure site (Unclaimed)' };

    // Flaggable Mines, Lighthouses, Garrisons, Towns
    case 'mine':
    case 'lighthouse':
    case 'garrison':
    case 'town': {
      if (!obj.ownerId) {
        return { status: 'neutral', label: 'Neutral (Uncaptured)' };
      }
      if (playerId && obj.ownerId === playerId) {
        return { status: 'owned', label: 'Owned by you' };
      }
      const owner = getPlayerById(state, obj.ownerId);
      if (playerId && isPlayerAllied(state, playerId, obj.ownerId)) {
        return { status: 'owned', label: `Allied (${owner?.name ?? 'Ally'})` };
      }
      return { status: 'enemy', label: `Enemy (${owner?.name ?? 'Rival'})` };
    }

    case 'dwelling': {
      const avail = obj.data.availableCount ?? 0;
      const cid = obj.data.creatureId;
      const cName = cid ? CREATURES[cid]?.pluralName ?? cid : 'Creatures';
      const detail = `${avail} ${cName} available`;
      if (!obj.ownerId) {
        return { status: 'neutral', label: 'Neutral Dwelling', detail };
      }
      if (playerId && obj.ownerId === playerId) {
        return { status: 'owned', label: 'Owned by you', detail };
      }
      const owner = getPlayerById(state, obj.ownerId);
      return { status: 'enemy', label: `Enemy (${owner?.name ?? 'Rival'})`, detail };
    }

    default:
      return { status: 'available', label: 'Visitable location' };
  }
}

// -----------------------------------------------------------------------------
// Hero XP & Leveling Progression (Class Primary Stat Weights + 2 Skill Choices)
// -----------------------------------------------------------------------------

const CLASS_STAT_WEIGHTS: Record<HeroClassId, Record<keyof PrimaryStats, number>> = {
  knight: { attack: 35, defense: 45, power: 10, knowledge: 10 },
  cleric: { attack: 20, defense: 20, power: 30, knowledge: 30 },
  death_knight: { attack: 30, defense: 25, power: 25, knowledge: 20 },
  necromancer: { attack: 15, defense: 15, power: 35, knowledge: 35 },
  ranger: { attack: 35, defense: 45, power: 10, knowledge: 10 },
  druid: { attack: 15, defense: 25, power: 30, knowledge: 30 },
  alchemist: { attack: 30, defense: 30, power: 20, knowledge: 20 },
  wizard: { attack: 10, defense: 10, power: 40, knowledge: 40 },
  demoniac: { attack: 35, defense: 35, power: 15, knowledge: 15 },
  heretic: { attack: 15, defense: 15, power: 35, knowledge: 35 },
};

function rollPrimaryStatForClass(
  state: GameState,
  heroClass: HeroClassId,
): keyof PrimaryStats {
  const weights = CLASS_STAT_WEIGHTS[heroClass];
  const roll = nextRandom(state) * 100;
  let acc = 0;
  for (const stat of ['attack', 'defense', 'power', 'knowledge'] as const) {
    acc += weights[stat];
    if (roll < acc) return stat;
  }
  return 'attack';
}

function generateSkillOptions(
  state: GameState,
  hero: HeroState,
): LevelUpChoice['skillOptions'] {
  const upgradeable = hero.secondarySkills
    .map((s) => ({ skillId: s.skillId, nextLevel: getNextSkillLevel(s.level) }))
    .filter((x): x is { skillId: SecondarySkillId; nextLevel: SkillLevel } => x.nextLevel !== null);

  const ownedIds = new Set(hero.secondarySkills.map((s) => s.skillId));
  const newCandidates: Array<{ skillId: SecondarySkillId; nextLevel: SkillLevel }> =
    hero.secondarySkills.length < MAX_SECONDARY_SKILLS
      ? ALL_SECONDARY_SKILL_IDS.filter((id) => !ownedIds.has(id)).map((skillId) => ({
          skillId,
          nextLevel: 'basic',
        }))
      : [];

  const options: LevelUpChoice['skillOptions'] = [];
  if (upgradeable.length > 0) {
    const first = pickRandom(state, upgradeable)!;
    options.push(first);
  }
  const secondPool =
    newCandidates.length > 0
      ? newCandidates
      : upgradeable.filter((u) => !options.some((o) => o.skillId === u.skillId));

  if (secondPool.length > 0) {
    options.push(pickRandom(state, secondPool)!);
  } else if (upgradeable.length > 1) {
    const alt = upgradeable.find((u) => !options.some((o) => o.skillId === u.skillId));
    if (alt) options.push(alt);
  }

  // Ensure at least 2 choices whenever possible
  if (options.length < 2 && newCandidates.length > 0) {
    const alt = newCandidates.find((c) => !options.some((o) => o.skillId === c.skillId));
    if (alt) options.push(alt);
  }

  return options;
}

export function awardHeroXp(
  state: GameState,
  heroId: string,
  rawXp: number,
): LevelUpChoice[] {
  const hero = state.heroes[heroId];
  if (!hero || !hero.alive || rawXp <= 0) return [];

  const learningVal = getHeroSkillValue(hero, 'learning');
  const learningFrac = learningVal > 2 ? learningVal / 100 : learningVal;
  const gained = Math.round(rawXp * (1 + learningFrac));
  hero.xp += gained;

  const owner = getPlayerById(state, hero.ownerId);
  const newChoices: LevelUpChoice[] = [];

  while (hero.xp >= getXpForLevel(hero.level + 1)) {
    hero.level += 1;
    const stat = rollPrimaryStatForClass(state, hero.heroClass);
    hero.stats[stat] += 1;
    recalcHeroDerivedStats(state, hero);

    const skillOptions = generateSkillOptions(state, hero);
    const choice: LevelUpChoice = {
      heroId: hero.id,
      newLevel: hero.level,
      primaryStatIncreased: stat,
      skillOptions,
    };

    addLogEntry(
      state,
      `${hero.name} reached Level ${hero.level} (+1 ${stat})!`,
      'hero',
      hero.ownerId,
    );

    if (owner?.type === 'ai' && skillOptions.length > 0) {
      // Auto-resolve for AI immediately
      applySkillChoice(state, hero, skillOptions[0].skillId, skillOptions[0].nextLevel);
    } else if (skillOptions.length > 0) {
      hero.pendingLevelUps = hero.pendingLevelUps ?? [];
      hero.pendingLevelUps.push(choice);
      newChoices.push(choice);
    }
  }

  return newChoices;
}

function applySkillChoice(
  state: GameState,
  hero: HeroState,
  skillId: SecondarySkillId,
  nextLevel: SkillLevel,
): void {
  const existing = hero.secondarySkills.find((s) => s.skillId === skillId);
  if (existing) {
    existing.level = nextLevel;
  } else if (hero.secondarySkills.length < MAX_SECONDARY_SKILLS) {
    hero.secondarySkills.push({ skillId, level: nextLevel });
  }
  recalcHeroDerivedStats(state, hero);
}

export function resolveLevelUp(
  state: GameState,
  heroId: string,
  chosenSkillId: SecondarySkillId,
): AdventureActionResult {
  const hero = state.heroes[heroId];
  if (!hero || !hero.pendingLevelUps || hero.pendingLevelUps.length === 0) {
    return { ok: false, message: 'No pending level-up for this hero.', stepsMoved: 0 };
  }

  const current = hero.pendingLevelUps[0];
  const option =
    current.skillOptions.find((o) => o.skillId === chosenSkillId) ??
    current.skillOptions[0];

  if (option) {
    applySkillChoice(state, hero, option.skillId, option.nextLevel);
  }
  hero.pendingLevelUps.shift();

  const skillName = option ? SECONDARY_SKILLS[option.skillId]?.name ?? option.skillId : '';
  return {
    ok: true,
    message: `${hero.name} learned ${option?.nextLevel ?? ''} ${skillName}!`,
    stepsMoved: 0,
    sfx: 'level_up',
    prompt:
      hero.pendingLevelUps.length > 0
        ? { kind: 'level_up', choice: hero.pendingLevelUps[0] }
        : undefined,
  };
}

// -----------------------------------------------------------------------------
// Digging for the Grail
// -----------------------------------------------------------------------------

export function digForGrail(
  state: GameState,
  heroId: string,
): AdventureActionResult {
  const hero = state.heroes[heroId];
  if (!hero || !hero.alive) {
    return { ok: false, message: 'Hero not found.', stepsMoved: 0, sfx: 'error' };
  }
  if (hero.inBoat) {
    return { ok: false, message: 'Cannot dig for the Grail at sea!', stepsMoved: 0, sfx: 'error' };
  }
  if (hero.movement < hero.maxMovement) {
    return {
      ok: false,
      message: 'Digging for the Grail requires a full day of movement points (start of turn).',
      stepsMoved: 0,
      sfx: 'error',
    };
  }

  const tile = state.map.layers[hero.coord.layer]?.[hero.coord.y]?.[hero.coord.x];
  if (!tile || !tile.passable || tile.terrain === 'water' || tile.terrain === 'rock') {
    return { ok: false, message: 'Cannot dig on this terrain.', stepsMoved: 0, sfx: 'error' };
  }
  if (tile.dug) {
    return { ok: false, message: 'This ground has already been excavated.', stepsMoved: 0, sfx: 'error' };
  }

  tile.dug = true;
  hero.movement = 0;

  const grail = state.map.grail;
  if (grail.found) {
    return {
      ok: true,
      message: 'Nothing here — the Grail has already been unearthed elsewhere!',
      stepsMoved: 0,
      sfx: 'dig_grail',
    };
  }

  const sameLayer = hero.coord.layer === grail.coord.layer;
  const dx = grail.coord.x - hero.coord.x;
  const dy = grail.coord.y - hero.coord.y;
  const chebyshev = Math.max(Math.abs(dx), Math.abs(dy));

  if (sameLayer && chebyshev <= 1) {
    grail.found = true;
    grail.foundByPlayerId = hero.ownerId;
    if (!hero.backpack.includes('grail')) {
      hero.backpack.push('grail');
    }
    const msg = `${hero.name} UNEARTHED THE GRAIL! Return to an owned town to construct the Grail Monument!`;
    addLogEntry(state, msg, 'quest', hero.ownerId);
    return {
      ok: true,
      message: msg,
      stepsMoved: 0,
      sfx: 'pickup_treasure',
      prompt: { kind: 'info', title: 'The Grail is Found!', message: msg },
    };
  }

  // Classic HoMM III directional compass hint
  let hint: string;
  if (!sameLayer) {
    hint =
      grail.coord.layer === 1
        ? 'Nothing here. Try searching Underground!'
        : 'Nothing here. Try searching on the Surface!';
  } else {
    const ns = dy < -1 ? 'North' : dy > 1 ? 'South' : '';
    const ew = dx < -1 ? 'West' : dx > 1 ? 'East' : '';
    const dir = ns && ew ? `${ns}-${ew}` : ns || ew || 'nearby';
    hint = `Nothing here. Try searching farther ${dir}.`;
  }

  addLogEntry(state, `${hero.name} dug for the Grail: ${hint}`, 'quest', hero.ownerId);
  return {
    ok: true,
    message: hint,
    stepsMoved: 0,
    sfx: 'dig_grail',
  };
}

// -----------------------------------------------------------------------------
// Adventure Spells (Dimension Door, Town Portal, Fly, Water Walk, Summon Boat, View Air/Earth)
// -----------------------------------------------------------------------------

export function getDimensionDoorValidTiles(
  state: GameState,
  heroId: string,
  spellId: SpellId = 'dimension_door',
): MapCoord[] {
  const hero = state.heroes[heroId];
  if (!hero || !hero.alive) return [];

  const spell = SPELLS[spellId] ?? SPELLS['dimension_door'];
  const mastery = spell
    ? getHeroSkillMastery(hero, SPELL_SCHOOL_META[spell.school].skillId)
    : 'none';
  const maxRange =
    spell?.scaling[mastery]?.aoeRadius ??
    (mastery === 'expert' ? 8 : mastery === 'advanced' ? 7 : 6);
  const player = getPlayerById(state, hero.ownerId);

  const layer = hero.coord.layer;
  const layerTiles = state.map.layers[layer];
  if (!layerTiles) return [];

  const minX = Math.max(0, hero.coord.x - maxRange);
  const maxX = Math.min(state.map.width - 1, hero.coord.x + maxRange);
  const minY = Math.max(0, hero.coord.y - maxRange);
  const maxY = Math.min(state.map.height - 1, hero.coord.y + maxRange);

  const valid: MapCoord[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (x === hero.coord.x && y === hero.coord.y) continue;
      if (Math.hypot(x - hero.coord.x, y - hero.coord.y) > maxRange) continue;
      const tile = layerTiles[y]?.[x];
      if (!tile || !tile.passable || tile.terrain === 'water' || tile.terrain === 'rock') continue;
      const coord: MapCoord = { x, y, layer };
      if (player && player.type === 'human' && !isTileExplored(state.map, player.visibility, coord)) {
        continue;
      }
      if (getHeroAtCoord(state, coord, hero.id)) continue;
      const obj = getObjectAtCoord(state, coord);
      if (obj && (obj.type === 'border_guard' || obj.type === 'neutral_stack' || obj.type === 'town')) {
        continue;
      }
      valid.push(coord);
    }
  }
  return valid;
}

export function castAdventureSpell(
  state: GameState,
  heroId: string,
  spellId: SpellId,
  options?: { targetCoord?: MapCoord; targetTownId?: string },
): AdventureActionResult {
  const hero = state.heroes[heroId];
  if (!hero || !hero.alive) {
    return { ok: false, message: 'Hero not found.', stepsMoved: 0, sfx: 'error' };
  }
  const spell = SPELLS[spellId];
  if (!spell || spell.context !== 'adventure') {
    return { ok: false, message: 'Not an adventure map spell.', stepsMoved: 0, sfx: 'error' };
  }
  if (!hero.hasSpellbook && !heroHasArtifactGrantedSpell(hero, spellId)) {
    return {
      ok: false,
      message: `${hero.name} needs a Spellbook to cast ${spell.name}. Purchase one at a Mage Guild.`,
      stepsMoved: 0,
      sfx: 'error',
    };
  }
  if (!getAvailableSpellsForHero(hero).has(spellId)) {
    return { ok: false, message: `${hero.name} does not know ${spell.name}.`, stepsMoved: 0, sfx: 'error' };
  }

  const schoolSkill = SPELL_SCHOOL_META[spell.school].skillId;
  const mastery = getHeroSkillMastery(hero, schoolSkill);
  const scale = spell.scaling[mastery];
  if (hero.mana < scale.manaCost) {
    return { ok: false, message: `Not enough mana (need ${scale.manaCost}).`, stepsMoved: 0, sfx: 'error' };
  }

  const behaviorId: SpellId = spell.mimicSpellId ?? spellId;
  switch (behaviorId) {
    case 'dimension_door': {
      const dest = options?.targetCoord;
      if (!dest || dest.layer !== hero.coord.layer) {
        return { ok: false, message: 'Select a valid passable tile on the same layer.', stepsMoved: 0, sfx: 'error' };
      }
      const maxRange = scale.aoeRadius ?? 8;
      const dist = Math.hypot(dest.x - hero.coord.x, dest.y - hero.coord.y);
      if (dist > maxRange) {
        return { ok: false, message: `Destination exceeds ${spell.name} range (${maxRange} tiles).`, stepsMoved: 0, sfx: 'error' };
      }
      const tile = state.map.layers[dest.layer]?.[dest.y]?.[dest.x];
      if (!tile || !tile.passable || tile.terrain === 'water' || tile.terrain === 'rock') {
        return { ok: false, message: 'Destination tile must be passable land.', stepsMoved: 0, sfx: 'error' };
      }
      if (getHeroAtCoord(state, dest, hero.id)) {
        return { ok: false, message: 'Cannot teleport onto a tile occupied by another hero.', stepsMoved: 0, sfx: 'error' };
      }
      const maxCastsPerDay = scale.baseValue || 1;
      const castsSoFar = hero.temporaryBonuses.dimensionDoorCastsToday ?? 0;
      if (castsSoFar >= maxCastsPerDay) {
        return {
          ok: false,
          message: `${hero.name} has already used ${spell.name} ${maxCastsPerDay} time(s) today.`,
          stepsMoved: 0,
          sfx: 'error',
        };
      }
      const moveCost = mastery === 'expert' ? 200 : 300;
      if (hero.movement < moveCost) {
        return { ok: false, message: `Need ${moveCost} movement points to cast ${spell.name}.`, stepsMoved: 0, sfx: 'error' };
      }
      hero.mana -= scale.manaCost;
      hero.movement -= moveCost;
      hero.temporaryBonuses.dimensionDoorCastsToday = castsSoFar + 1;
      leaveCurrentTown(state, hero);
      hero.coord = { ...dest };
      appendHeroTrail(hero, hero.coord);
      updateFogOfWar(state, hero.ownerId);
      addLogEntry(state, `${hero.name} cast ${spell.name}!`, 'hero', hero.ownerId);
      const landedObj = getObjectAtCoord(state, dest);
      if (landedObj && landedObj.type !== 'neutral_stack' && landedObj.type !== 'border_guard') {
        const res = interactWithObject(state, hero, landedObj);
        return { ...res, stepsMoved: 1, sfx: 'portal' };
      }
      return { ok: true, message: `Teleported via ${spell.name}!`, stepsMoved: 1, sfx: 'portal' };
    }

    case 'town_portal': {
      const ownedTowns = Object.values(state.towns).filter(
        (t) => t.ownerId === hero.ownerId && (!t.visitingHeroId || t.visitingHeroId === hero.id),
      );
      if (ownedTowns.length === 0) {
        return { ok: false, message: 'No owned town with an open gate available.', stepsMoved: 0, sfx: 'error' };
      }
      let targetTown: TownState | undefined;
      if ((mastery === 'advanced' || mastery === 'expert') && options?.targetTownId) {
        targetTown = ownedTowns.find((t) => t.id === options.targetTownId);
      }
      if (!targetTown) {
        targetTown = [...ownedTowns].sort(
          (a, b) =>
            Math.hypot(a.coord.x - hero.coord.x, a.coord.y - hero.coord.y) -
            Math.hypot(b.coord.x - hero.coord.x, b.coord.y - hero.coord.y),
        )[0];
      }
      const moveCost = mastery === 'expert' ? 200 : 300;
      if (hero.movement < moveCost) {
        return { ok: false, message: `Need ${moveCost} movement points for ${spell.name}.`, stepsMoved: 0, sfx: 'error' };
      }
      hero.mana -= scale.manaCost;
      hero.movement -= moveCost;
      leaveCurrentTown(state, hero);
      hero.coord = { ...targetTown.coord };
      appendHeroTrail(hero, hero.coord);
      hero.visitingTownId = targetTown.id;
      targetTown.visitingHeroId = hero.id;
      teachTownSpellsToHero(state, targetTown, hero);
      applyTownSpecialVisitBonuses(state, targetTown, hero);
      updateFogOfWar(state, hero.ownerId);
      addLogEntry(state, `${hero.name} cast ${spell.name} to ${targetTown.name}!`, 'hero', hero.ownerId);
      return {
        ok: true,
        message: `Teleported to ${targetTown.name}!`,
        stepsMoved: 1,
        sfx: 'portal',
        prompt: { kind: 'enter_town', townId: targetTown.id },
      };
    }

    case 'fly':
    case 'water_walk': {
      hero.mana -= scale.manaCost;
      grantDailyAdventureBuff(state, hero.id, behaviorId);
      const bonus = mastery === 'expert' ? 600 : mastery === 'advanced' ? 450 : 300;
      hero.movement += bonus;
      const desc =
        behaviorId === 'fly'
          ? `${hero.name} can now fly over terrain obstacles today (+${bonus} movement).`
          : `${hero.name} can now walk across water today (+${bonus} movement).`;
      addLogEntry(state, desc, 'hero', hero.ownerId);
      return {
        ok: true,
        message: desc,
        stepsMoved: 0,
        sfx: 'spell_buff',
      };
    }

    case 'summon_boat': {
      const waterCoord = findAdjacentWaterCoord(state, hero.coord);
      if (!waterCoord) {
        return { ok: false, message: 'Stand adjacent to coastal water to cast Summon Boat.', stepsMoved: 0, sfx: 'error' };
      }
      const existingAtShore = Object.values(state.map.objects).find(
        (o) => o.type === 'boat' && !o.consumed && coordsEqual(o.coord, waterCoord),
      );
      if (existingAtShore) {
        return { ok: false, message: 'A boat is already waiting at the adjacent shore.', stepsMoved: 0, sfx: 'error' };
      }
      hero.mana -= scale.manaCost;
      const emptyBoat = Object.values(state.map.objects).find(
        (o) => o.type === 'boat' && !o.consumed && !o.data.boatHeroId && o.coord.layer === hero.coord.layer,
      );
      if (emptyBoat) {
        const oldTile = state.map.layers[emptyBoat.coord.layer]?.[emptyBoat.coord.y]?.[emptyBoat.coord.x];
        if (oldTile && oldTile.objectId === emptyBoat.id) oldTile.objectId = undefined;
        emptyBoat.coord = { ...waterCoord };
        const wt = state.map.layers[waterCoord.layer]?.[waterCoord.y]?.[waterCoord.x];
        if (wt) wt.objectId = emptyBoat.id;
      } else {
        const boatId = `boat_spell_${state.date.totalDays}_${Object.keys(state.map.objects).length + 1}`;
        state.map.objects[boatId] = {
          id: boatId,
          type: 'boat',
          coord: { ...waterCoord },
          name: 'Summoned Boat',
          ownerId: hero.ownerId,
          data: { boatHeroId: null },
        };
        const wt = state.map.layers[waterCoord.layer]?.[waterCoord.y]?.[waterCoord.x];
        if (wt) wt.objectId = boatId;
      }
      addLogEntry(state, `${hero.name} summoned a Boat to the shore.`, 'hero', hero.ownerId);
      return { ok: true, message: 'Summoned a Boat to the nearby shore!', stepsMoved: 0, sfx: 'boat_sail' };
    }

    case 'view_air': {
      hero.mana -= scale.manaCost;
      const view = applyViewAir(state, hero.ownerId, mastery);
      const revealed = view.markers.map((m) => ({ label: m.label, coord: m.coord }));
      const msg = `View Air revealed ${revealed.length} location(s) (artifacts${mastery === 'advanced' || mastery === 'expert' ? ', heroes' : ''}${mastery === 'expert' ? ', towns' : ''}) on the map!`;
      addLogEntry(state, `${hero.name}: ${msg}`, 'hero', hero.ownerId);
      return {
        ok: true,
        message: msg,
        stepsMoved: 0,
        sfx: 'spell_buff',
        revealedLocations: revealed,
        prompt: { kind: 'info', title: 'View Air', message: msg },
      };
    }

    case 'view_earth': {
      hero.mana -= scale.manaCost;
      const view = applyViewEarth(state, hero.ownerId, mastery);
      const revealed = view.markers.map((m) => ({ label: m.label, coord: m.coord }));
      const msg = `View Earth revealed ${revealed.length} mine(s) & resource pile(s)${view.revealedFullTerrain ? ' plus the full world terrain' : ''} on the map!`;
      addLogEntry(state, `${hero.name}: ${msg}`, 'hero', hero.ownerId);
      return {
        ok: true,
        message: msg,
        stepsMoved: 0,
        sfx: 'spell_buff',
        revealedLocations: revealed,
        prompt: { kind: 'info', title: 'View Earth', message: msg },
      };
    }

    case 'visions': {
      hero.mana -= scale.manaCost;
      hero.temporaryBonuses.visionsActiveToday = true;
      const stats = getHeroEffectiveStats(hero);
      const radius = Math.max(
        3,
        stats.power * (mastery === 'expert' ? 3 : mastery === 'advanced' ? 2 : 1),
      );
      const player = getPlayerById(state, hero.ownerId);
      if (player) {
        revealRadius(player.visibility, state.map.width, state.map.height, hero.coord, Math.min(radius, 12), 1);
      }
      const sightings: Array<{ label: string; coord: MapCoord }> = [];
      for (const obj of Object.values(state.map.objects)) {
        if (obj.consumed || obj.type !== 'neutral_stack' || obj.coord.layer !== hero.coord.layer) {
          continue;
        }
        const dist = Math.hypot(obj.coord.x - hero.coord.x, obj.coord.y - hero.coord.y);
        if (dist > radius) continue;
        const cid = obj.data.creatureId ?? 'pikeman';
        const cnt = obj.data.stackCount ?? 10;
        const def = CREATURES[cid];
        const dip = evaluateDiplomacy(state, hero, obj);
        const attitude =
          dip.outcome === 'join_free'
            ? 'will join for free'
            : dip.outcome === 'join_gold'
              ? `may join for ${dip.costGold}g`
              : dip.outcome === 'flee'
                ? 'will likely flee'
                : 'will fight';
        sightings.push({
          label: `${cnt} ${def?.pluralName ?? cid} (${attitude})`,
          coord: obj.coord,
        });
      }
      const summary =
        sightings.length > 0
          ? `Visions (radius ${radius}): ${sightings.slice(0, 5).map((s) => s.label).join('; ')}.`
          : `Visions active (radius ${radius}): no neutral stacks detected nearby.`;
      addLogEntry(state, `${hero.name}: ${summary}`, 'hero', hero.ownerId);
      return {
        ok: true,
        message: summary,
        stepsMoved: 0,
        sfx: 'spell_buff',
        revealedLocations: sightings,
        prompt: { kind: 'info', title: 'Visions', message: summary },
      };
    }

    case 'scuttle_boat': {
      const range = mastery === 'expert' ? 12 : mastery === 'advanced' ? 6 : 2;
      const targetBoat = Object.values(state.map.objects)
        .filter(
          (o) =>
            o.type === 'boat' &&
            !o.consumed &&
            !o.data.boatHeroId &&
            o.coord.layer === hero.coord.layer &&
            Math.hypot(o.coord.x - hero.coord.x, o.coord.y - hero.coord.y) <= range,
        )
        .sort(
          (a, b) =>
            Math.hypot(a.coord.x - hero.coord.x, a.coord.y - hero.coord.y) -
            Math.hypot(b.coord.x - hero.coord.x, b.coord.y - hero.coord.y),
        )[0];
      if (!targetBoat) {
        return {
          ok: false,
          message: `No unoccupied boat within ${range} tiles to scuttle.`,
          stepsMoved: 0,
          sfx: 'error',
        };
      }
      hero.mana -= scale.manaCost;
      consumeMapObject(state, targetBoat);
      addLogEntry(state, `${hero.name} scuttled a Boat at (${targetBoat.coord.x}, ${targetBoat.coord.y}).`, 'hero', hero.ownerId);
      return { ok: true, message: 'Scuttled the unoccupied Boat!', stepsMoved: 0, sfx: 'boat_sail' };
    }

    case 'disguise': {
      hero.mana -= scale.manaCost;
      hero.temporaryBonuses.disguiseActiveToday = true;
      const msg = `${hero.name}'s army is disguised from enemy scouts until tomorrow!`;
      addLogEntry(state, msg, 'hero', hero.ownerId);
      return {
        ok: true,
        message: msg,
        stepsMoved: 0,
        sfx: 'spell_buff',
        prompt: { kind: 'info', title: 'Disguise', message: msg },
      };
    }

    default:
      return { ok: false, message: `${spell.name} cannot be cast right now.`, stepsMoved: 0, sfx: 'error' };
  }
}

// -----------------------------------------------------------------------------
// Combat Completion + XP + Fog Integration Helper
// -----------------------------------------------------------------------------

export function completeCombatAndAwardXp(state: GameState): {
  finish: CombatFinishResult | null;
  levelUpChoices: LevelUpChoice[];
} {
  const attackerHeroId = state.combat?.attackerHeroId ?? null;
  const defenderHeroId = state.combat?.defenderHeroId ?? null;
  const finish = finishCombat(state);
  if (!finish) return { finish: null, levelUpChoices: [] };

  const levelUpChoices: LevelUpChoice[] = [];
  for (const { heroId, xp } of finish.xpHeroIds) {
    const hero = state.heroes[heroId];
    const xpBefore = hero?.xp ?? 0;
    const choices = awardHeroXp(state, heroId, xp);
    levelUpChoices.push(...choices);
    if (hero) {
      const effectiveXp = Math.max(0, hero.xp - xpBefore);
      if (effectiveXp > 0) {
        addLogEntry(
          state,
          `${hero.name} gained ${effectiveXp.toLocaleString()} XP from battle.`,
          'hero',
          hero.ownerId,
        );
      }
      if (heroId === attackerHeroId) {
        finish.outcome.attackerEffectiveXpGained = effectiveXp;
        finish.outcome.attackerLevelAfter = hero.level;
        finish.outcome.attackerLeveledUp =
          hero.level > (finish.outcome.attackerLevelBefore ?? hero.level);
      }
      if (heroId === defenderHeroId) {
        finish.outcome.defenderEffectiveXpGained = effectiveXp;
        finish.outcome.defenderLevelAfter = hero.level;
        finish.outcome.defenderLeveledUp =
          hero.level > (finish.outcome.defenderLevelBefore ?? hero.level);
      }
    }
  }

  for (const p of state.players) {
    if (!p.eliminated) {
      updateFogOfWar(state, p.id);
    }
  }

  return { finish, levelUpChoices };
}

export function resolveActiveCombatAutomatically(state: GameState): CombatFinishResult | null {
  let guard = 0;
  while (state.combat && state.combat.phase !== 'ended' && guard < 400) {
    stepAutoCombat(state);
    guard++;
  }
  const { finish } = completeCombatAndAwardXp(state);
  return finish;
}

// Export stat helper so UI/tests can inspect hero stats cleanly
export { getHeroEffectiveStats };
