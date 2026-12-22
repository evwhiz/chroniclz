// =============================================================================
// Celestial Heavens HoMM III Strategic AI Engine (Imp -> Impossible)
// =============================================================================

import { DIFFICULTY_CONFIGS, MAX_ARMY_SLOTS } from '../core';
import type {
  AiTurnStep,
  BuildingId,
  GameState,
  HeroState,
  MapCoord,
  MapSizeId,
  PlayerState,
  TownState,
} from '../core';
import { CREATURES } from '../data';
import { getFogAt } from '../map';
import { findPath, getGuardingMonsterAt } from '../map/pathfinding';
import {
  addArmyToSlots,
  countTotalUnits,
  getArmyStrength,
  getPlayerById,
  isPlayerAllied,
  normalizeArmy,
} from './utils';
import {
  buildStructure,
  canBuildStructure,
  getActiveDwellingCreature,
  hireHeroAtTavern,
  recruitCreature,
  upgradeCreatureInTown,
} from './townEngine';
import {
  digForGrail,
  moveHeroAlongPath,
  resolveActiveCombatAutomatically,
} from './adventureActions';
import { evaluateVictory } from './gameEngine';

export type { AiTurnStep };

export interface AiTurnSummary {
  playerId: string;
  buildingsConstructed: number;
  creaturesRecruited: number;
  heroesHired: number;
  battlesFought: number;
  stepsMoved: number;
  dugForGrail: boolean;
  steps: AiTurnStep[];
  pausedForHumanCombat?: boolean;
}

export type AiTurnResult = AiTurnSummary;

function getAllLivingHumanPlayerIds(state: GameState): string[] {
  return state.players
    .filter((p) => p.type === 'human' && !p.eliminated)
    .map((p) => p.id);
}

function getVisibleHumanPlayerIds(state: GameState, coord: MapCoord): string[] {
  const ids: string[] = [];
  for (const p of state.players) {
    if (p.type !== 'human' || p.eliminated) continue;
    if (getFogAt(p.visibility, state.map.width, coord) >= 1) {
      ids.push(p.id);
    }
  }
  return ids;
}

function getVisibleHumanPlayerIdsForPath(state: GameState, path: MapCoord[]): string[] {
  const set = new Set<string>();
  for (const coord of path) {
    for (const id of getVisibleHumanPlayerIds(state, coord)) {
      set.add(id);
    }
  }
  return Array.from(set);
}

const MAP_SIZE_HERO_CAP: Record<MapSizeId, number> = {
  small: 3,
  medium: 5,
  large: 7,
  xlarge: 8,
};

const PRIORITY_BUILD_ORDER: readonly BuildingId[] = [
  'grail_building',
  'town_hall',
  'tavern',
  'fort',
  'marketplace',
  'blacksmith',
  'mage_guild_1',
  'city_hall',
  'dwelling_2',
  'dwelling_3',
  'citadel',
  'dwelling_4',
  'dwelling_5',
  'castle',
  'capitol',
  'dwelling_6',
  'dwelling_7',
  'dwelling_1_upg',
  'dwelling_2_upg',
  'dwelling_3_upg',
  'dwelling_4_upg',
  'dwelling_5_upg',
  'dwelling_6_upg',
  'dwelling_7_upg',
  'necromancy_amplifier',
  'unearthed_graves',
  'griffin_bastion',
  'stables',
  'resource_silo',
  'mage_guild_2',
  'mage_guild_3',
  'mage_guild_4',
  'mage_guild_5',
  'brotherhood_of_the_sword',
  'cover_of_darkness',
  'skeleton_transformer',
];

// -----------------------------------------------------------------------------
// Town Construction, Recruiting & Army Consolidation
// -----------------------------------------------------------------------------

function runAiTownManagement(
  state: GameState,
  player: PlayerState,
  summary: AiTurnSummary,
): void {
  const diff = DIFFICULTY_CONFIGS[state.config.difficulty];
  const ownedTowns = Object.values(state.towns).filter(
    (t) => t.ownerId === player.id,
  );

  // 1. Celestial Heavens build cadence (Imp: every 4d, Intermediate: 3d, Intimidating: 2d, Insane/Impossible: daily)
  const shouldBuildToday =
    state.date.totalDays === 1 ||
    (state.date.totalDays - 1) % Math.max(1, diff.aiBuildCadenceDays) === 0;

  for (const town of ownedTowns) {
    // Always construct the Grail monument immediately if we hold it!
    if (canBuildStructure(state, town.id, 'grail_building').ok) {
      if (buildStructure(state, town.id, 'grail_building').ok) {
        summary.buildingsConstructed++;
        const allHumans = getAllLivingHumanPlayerIds(state);
        summary.steps.push({
          kind: 'build',
          playerId: player.id,
          coord: { ...town.coord },
          layer: town.coord.layer,
          summary: `${player.name} constructed the Grail Monument in ${town.name}!`,
          visibleToHuman: allHumans.length > 0,
          visibleToPlayerIds: allHumans,
        });
        continue;
      }
    }

    if (shouldBuildToday && !town.builtToday) {
      for (const bId of PRIORITY_BUILD_ORDER) {
        if (canBuildStructure(state, town.id, bId).ok) {
          if (buildStructure(state, town.id, bId).ok) {
            summary.buildingsConstructed++;
            const viewers = getVisibleHumanPlayerIds(state, town.coord);
            summary.steps.push({
              kind: 'build',
              playerId: player.id,
              coord: { ...town.coord },
              layer: town.coord.layer,
              summary: `${player.name} expanded ${town.name}.`,
              visibleToHuman: viewers.length > 0,
              visibleToPlayerIds: viewers,
            });
            break;
          }
        }
      }
    }

    // 2. Recruit highest-tier affordable creatures into visiting hero or town garrison
    for (let tier = 7; tier >= 1; tier--) {
      const cid = getActiveDwellingCreature(town, tier);
      if (!cid) continue;
      const avail = town.availableCreatures[cid] ?? 0;
      if (avail <= 0) continue;
      const def = CREATURES[cid];
      if (!def) continue;

      const goldCost = def.cost.gold ?? 100;
      const maxByGold = goldCost > 0 ? Math.floor(player.resources.gold / goldCost) : avail;
      const qty = Math.min(avail, maxByGold);
      if (qty > 0) {
        const res = recruitCreature(
          state,
          town.id,
          cid,
          qty,
          town.visitingHeroId ? 'visiting' : 'garrison',
        );
        if (res.ok) {
          summary.creaturesRecruited += qty;
        }
      }
    }

    // 3. Upgrade visiting hero's troops when town has upgraded dwellings
    if (town.visitingHeroId && state.heroes[town.visitingHeroId]) {
      for (let slot = 0; slot < MAX_ARMY_SLOTS; slot++) {
        upgradeCreatureInTown(state, town.id, 'visiting', slot);
      }
    }

    // 4. Consolidate loose town garrison troops onto visiting hero
    if (
      town.visitingHeroId &&
      state.heroes[town.visitingHeroId] &&
      countTotalUnits(town.garrisonArmy) > 0
    ) {
      const visitor = state.heroes[town.visitingHeroId];
      for (let i = 0; i < MAX_ARMY_SLOTS; i++) {
        const gSlot = town.garrisonArmy[i];
        if (!gSlot) continue;
        if (addArmyToSlots(visitor.army, gSlot.creatureId, gSlot.count)) {
          town.garrisonArmy[i] = null;
        }
      }
      normalizeArmy(town.garrisonArmy);
    }
  }

  // 5. Recruit additional heroes up to difficulty & map-size cap
  const maxHeroes = Math.min(
    diff.aiMaxHeroes,
    MAP_SIZE_HERO_CAP[state.config.mapSize] ?? 4,
  );
  const activeHeroes = player.heroIds.filter((id) => state.heroes[id]?.alive);
  if (
    activeHeroes.length < maxHeroes &&
    player.resources.gold >= (activeHeroes.length === 0 ? 2500 : 5000)
  ) {
    for (const town of ownedTowns) {
      if (
        town.buildings.includes('tavern') &&
        !town.visitingHeroId &&
        town.tavernHeroTemplateIds.length > 0
      ) {
        const res = hireHeroAtTavern(state, town.id, town.tavernHeroTemplateIds[0]);
        if (res.ok) {
          summary.heroesHired++;
          const hiredHeroId = player.heroIds[player.heroIds.length - 1];
          const hiredHero = hiredHeroId ? state.heroes[hiredHeroId] : undefined;
          const viewers = getVisibleHumanPlayerIds(state, town.coord);
          summary.steps.push({
            kind: 'hire',
            playerId: player.id,
            heroId: hiredHero?.id,
            heroName: hiredHero?.name,
            coord: { ...town.coord },
            layer: town.coord.layer,
            summary: `${player.name} hired ${hiredHero?.name ?? 'a hero'} at ${town.name}.`,
            visibleToHuman: viewers.length > 0,
            visibleToPlayerIds: viewers,
          });
          break;
        }
      }
    }
  }
}

// -----------------------------------------------------------------------------
// Target Selection & Threat Evaluation
// -----------------------------------------------------------------------------

interface AiTargetCandidate {
  coord: MapCoord;
  score: number;
  kind: 'grail_return' | 'grail_dig' | 'town' | 'mine' | 'pickup' | 'enemy_hero' | 'objective' | 'neutral';
}

function estimateGuardStrength(
  state: GameState,
  coord: MapCoord,
  player: PlayerState,
): number {
  const town = Object.values(state.towns).find(
    (t) => t.coord.x === coord.x && t.coord.y === coord.y && t.coord.layer === coord.layer,
  );
  if (town && !isPlayerAllied(state, player.id, town.ownerId)) {
    const defHero =
      (town.garrisonHeroId ? state.heroes[town.garrisonHeroId] : null) ??
      (town.visitingHeroId ? state.heroes[town.visitingHeroId] : null);
    const baseStr = defHero
      ? getArmyStrength(defHero.army, defHero)
      : getArmyStrength(town.garrisonArmy);
    // Account for fortification walls/towers
    const fortMult = town.buildings.includes('castle')
      ? 1.5
      : town.buildings.includes('citadel')
        ? 1.3
        : town.buildings.includes('fort')
          ? 1.15
          : 1.0;
    return Math.round(baseStr * fortMult);
  }

  for (const obj of Object.values(state.map.objects)) {
    if (
      obj.consumed ||
      obj.coord.x !== coord.x ||
      obj.coord.y !== coord.y ||
      obj.coord.layer !== coord.layer
    ) {
      continue;
    }
    if (obj.type === 'neutral_stack' && obj.data.creatureId) {
      const def = CREATURES[obj.data.creatureId];
      return (def?.aiValue ?? 100) * (obj.data.stackCount ?? 10);
    }
    if ((obj.type === 'creature_bank' || obj.type === 'dragon_utopia') && obj.data.guardArmy) {
      return getArmyStrength(obj.data.guardArmy);
    }
    if (obj.type === 'garrison' && !isPlayerAllied(state, player.id, obj.ownerId ?? null)) {
      return obj.data.garrisonArmy ? getArmyStrength(obj.data.garrisonArmy) : 0;
    }
  }

  // Check 3x3 Zone of Control guard protecting this tile (e.g. guarded Mine or Chest)
  const zocGuard = getGuardingMonsterAt(state, coord);
  if (zocGuard && zocGuard.data.creatureId) {
    const def = CREATURES[zocGuard.data.creatureId];
    return (def?.aiValue ?? 100) * (zocGuard.data.stackCount ?? 10);
  }

  return 0;
}

function scoreTargetsForHero(
  state: GameState,
  player: PlayerState,
  hero: HeroState,
  isPrimaryHero: boolean,
): AiTargetCandidate[] {
  const diff = DIFFICULTY_CONFIGS[state.config.difficulty];
  const heroPower = getArmyStrength(hero.army, hero);
  // Aggression determines what enemy strength ratio AI is willing to attack
  const maxSafeThreat = heroPower * (0.65 + diff.aiAggression * 0.55);
  const candidates: AiTargetCandidate[] = [];

  const manhattan = (c: MapCoord) =>
    Math.abs(c.x - hero.coord.x) +
    Math.abs(c.y - hero.coord.y) +
    (c.layer !== hero.coord.layer ? 20 : 0);

  // 1. If carrying the Grail, return immediately to nearest owned town!
  if (hero.backpack.includes('grail')) {
    for (const town of Object.values(state.towns)) {
      if (town.ownerId === player.id) {
        candidates.push({
          coord: town.coord,
          score: 50000 - manhattan(town.coord) * 10,
          kind: 'grail_return',
        });
      }
    }
    return candidates;
  }

  // 2. Grail hunting when Obelisk threshold reached
  const totalObelisks = Math.max(1, state.map.totalObelisks);
  if (
    !state.map.grail.found &&
    state.config.grailVictoryEnabled &&
    player.obelisksVisited / totalObelisks >= diff.aiGrailSearchThreshold
  ) {
    candidates.push({
      coord: state.map.grail.coord,
      score: 9000 - manhattan(state.map.grail.coord) * 15,
      kind: 'grail_dig',
    });
  }

  // 3. Enemy & neutral towns
  for (const town of Object.values(state.towns)) {
    if (isPlayerAllied(state, player.id, town.ownerId)) {
      // Primary hero returns to collect large town garrison armies
      const garrisonStr = getArmyStrength(town.garrisonArmy);
      if (isPrimaryHero && garrisonStr > heroPower * 0.35 && !town.visitingHeroId) {
        candidates.push({
          coord: town.coord,
          score: 1400 - manhattan(town.coord) * 15,
          kind: 'town',
        });
      }
      continue;
    }
    const threat = estimateGuardStrength(state, town.coord, player);
    if (threat <= maxSafeThreat) {
      const baseVal = town.ownerId ? 3200 : 2200;
      candidates.push({
        coord: town.coord,
        score: baseVal - manhattan(town.coord) * 20 - threat * 0.05,
        kind: 'town',
      });
    }
  }

  // 4. Enemy heroes
  for (const enemyHero of Object.values(state.heroes)) {
    if (!enemyHero.alive || isPlayerAllied(state, player.id, enemyHero.ownerId)) continue;
    const threat = getArmyStrength(enemyHero.army, enemyHero);
    if (threat <= maxSafeThreat) {
      candidates.push({
        coord: enemyHero.coord,
        score: 2400 - manhattan(enemyHero.coord) * 22,
        kind: 'enemy_hero',
      });
    }
  }

  // 5. Adventure Map Objects (Mines, Pickups, Chests, Artifacts, Dwellings, Obelisks, Banks)
  for (const obj of Object.values(state.map.objects)) {
    if (obj.consumed) continue;
    const d = manhattan(obj.coord);
    if (d > 48) continue;

    switch (obj.type) {
      case 'mine':
        if (!isPlayerAllied(state, player.id, obj.ownerId ?? null)) {
          const mineVal = obj.data.resourceType === 'gold' ? 1900 : 1500;
          candidates.push({ coord: obj.coord, score: mineVal - d * 25, kind: 'mine' });
        }
        break;

      case 'resource_pile':
      case 'campfire':
      case 'treasure_chest':
      case 'artifact': {
        const val = obj.type === 'artifact' ? 1400 : obj.type === 'treasure_chest' ? 1150 : 900;
        candidates.push({ coord: obj.coord, score: val - d * 25, kind: 'pickup' });
        break;
      }

      case 'windmill':
      case 'water_wheel':
        if (!obj.lootedThisWeek) {
          candidates.push({ coord: obj.coord, score: 850 - d * 22, kind: 'pickup' });
        }
        break;

      case 'dwelling':
        if (
          !isPlayerAllied(state, player.id, obj.ownerId ?? null) ||
          (obj.data.availableCount ?? 0) > 0
        ) {
          candidates.push({ coord: obj.coord, score: 1100 - d * 22, kind: 'objective' });
        }
        break;

      case 'obelisk':
        if (!(obj.data.visitedByPlayerIds ?? []).includes(player.id)) {
          candidates.push({ coord: obj.coord, score: 1150 - d * 20, kind: 'objective' });
        }
        break;

      case 'learning_stone':
      case 'arena':
      case 'mercenary_camp':
      case 'marletto_tower':
      case 'star_axis':
      case 'garden_of_revelation':
        if (!(obj.visitedByHeroIds ?? []).includes(hero.id)) {
          candidates.push({ coord: obj.coord, score: 950 - d * 20, kind: 'objective' });
        }
        break;

      case 'keymaster_tent':
        if (obj.data.keyColor && !player.visitedKeymasterColors.includes(obj.data.keyColor)) {
          candidates.push({ coord: obj.coord, score: 1200 - d * 20, kind: 'objective' });
        }
        break;

      case 'neutral_stack': {
        const threat = estimateGuardStrength(state, obj.coord, player);
        if (threat <= maxSafeThreat && threat > 0) {
          candidates.push({ coord: obj.coord, score: 700 - d * 20, kind: 'neutral' });
        }
        break;
      }

      case 'creature_bank':
      case 'dragon_utopia': {
        const threat = estimateGuardStrength(state, obj.coord, player);
        if (threat <= maxSafeThreat * 0.9) {
          const val = obj.type === 'dragon_utopia' ? 2800 : 1600;
          candidates.push({ coord: obj.coord, score: val - d * 22, kind: 'objective' });
        }
        break;
      }

      default:
        break;
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 14);
}

// -----------------------------------------------------------------------------
// Main AI Turn Execution
// -----------------------------------------------------------------------------

export function runAiTurn(
  state: GameState,
  playerId?: string,
): AiTurnSummary {
  const player = playerId
    ? getPlayerById(state, playerId)
    : state.players[state.currentPlayerIndex];

  const summary: AiTurnSummary = {
    playerId: player?.id ?? '',
    buildingsConstructed: 0,
    creaturesRecruited: 0,
    heroesHired: 0,
    battlesFought: 0,
    stepsMoved: 0,
    dugForGrail: false,
    steps: [],
    pausedForHumanCombat: false,
  };

  if (!player || player.eliminated) return summary;

  // Phase 1: Town development, recruiting & hero hiring
  runAiTownManagement(state, player, summary);

  // Phase 2: Move and act with every alive AI hero (strongest hero first)
  const heroes = player.heroIds
    .map((id) => state.heroes[id])
    .filter((h): h is HeroState => Boolean(h && h.alive))
    .sort((a, b) => getArmyStrength(b.army, b) - getArmyStrength(a.army, a));

  for (let heroIdx = 0; heroIdx < heroes.length; heroIdx++) {
    const hero = heroes[heroIdx];
    const isPrimary = heroIdx === 0;
    let actionLoopGuard = 0;

    while (hero.alive && hero.movement >= 100 && actionLoopGuard < 4) {
      actionLoopGuard++;

      // If standing on or next to the Grail and ready to dig
      if (
        !state.map.grail.found &&
        hero.movement >= hero.maxMovement &&
        hero.coord.layer === state.map.grail.coord.layer &&
        Math.max(
          Math.abs(hero.coord.x - state.map.grail.coord.x),
          Math.abs(hero.coord.y - state.map.grail.coord.y),
        ) <= 1
      ) {
        const digRes = digForGrail(state, hero.id);
        if (digRes.ok) {
          summary.dugForGrail = true;
          break;
        }
      }

      const candidates = scoreTargetsForHero(state, player, hero, isPrimary);
      let moved = false;

      for (const cand of candidates) {
        if (
          cand.coord.x === hero.coord.x &&
          cand.coord.y === hero.coord.y &&
          cand.coord.layer === hero.coord.layer
        ) {
          continue;
        }
        const pathRes = findPath(state, hero, cand.coord);
        if (!pathRes.reachable || pathRes.coords.length === 0) continue;

        const prevCoord: MapCoord = { ...hero.coord };
        const trailLenBefore = hero.recentTrail?.length ?? 0;
        const minesBefore = new Set(player.mineIds);
        const townsBefore = new Set(player.townIds);

        const moveRes = moveHeroAlongPath(state, hero.id, pathRes.coords);
        summary.stepsMoved += moveRes.stepsMoved;

        // Capture actual traversed path for animated AI turn playback
        const traversed: MapCoord[] =
          hero.recentTrail && hero.recentTrail.length > trailLenBefore
            ? [prevCoord, ...hero.recentTrail.slice(trailLenBefore).map((c) => ({ ...c }))]
            : prevCoord.x !== hero.coord.x || prevCoord.y !== hero.coord.y || prevCoord.layer !== hero.coord.layer
              ? [prevCoord, { ...hero.coord }]
              : [];

        if (traversed.length >= 2) {
          const viewers = getVisibleHumanPlayerIdsForPath(state, traversed);
          summary.steps.push({
            kind: 'move',
            playerId: player.id,
            heroId: hero.id,
            heroName: hero.name,
            path: traversed,
            coord: { ...traversed[traversed.length - 1] },
            layer: traversed[traversed.length - 1].layer,
            summary: `${hero.name} marched across the realm.`,
            visibleToHuman: viewers.length > 0,
            visibleToPlayerIds: viewers,
          });
        }

        // Record newly captured mines
        for (const mineId of player.mineIds) {
          if (!minesBefore.has(mineId)) {
            const mineObj = state.map.objects[mineId];
            if (mineObj) {
              const viewers = getVisibleHumanPlayerIds(state, mineObj.coord);
              summary.steps.push({
                kind: 'capture_mine',
                playerId: player.id,
                heroId: hero.id,
                heroName: hero.name,
                coord: { ...mineObj.coord },
                layer: mineObj.coord.layer,
                summary: `${hero.name} captured ${mineObj.name}!`,
                visibleToHuman: viewers.length > 0,
                visibleToPlayerIds: viewers,
              });
            }
          }
        }

        // Record newly captured towns (peaceful capture)
        for (const townId of player.townIds) {
          if (!townsBefore.has(townId)) {
            const t = state.towns[townId];
            if (t) {
              const allHumans = getAllLivingHumanPlayerIds(state);
              summary.steps.push({
                kind: 'capture_town',
                playerId: player.id,
                heroId: hero.id,
                heroName: hero.name,
                coord: { ...t.coord },
                layer: t.coord.layer,
                summary: `${hero.name} captured ${t.name}!`,
                visibleToHuman: allHumans.length > 0,
                visibleToPlayerIds: allHumans,
              });
            }
          }
        }

        if (moveRes.combatStarted && state.combat) {
          summary.battlesFought++;
          const defPlayer = state.combat.defenderPlayerId
            ? getPlayerById(state, state.combat.defenderPlayerId)
            : null;
          if (defPlayer?.type === 'human') {
            // Pause AI turn immediately so the human player defends interactively!
            summary.pausedForHumanCombat = true;
            const viewerSet = new Set<string>(getVisibleHumanPlayerIds(state, cand.coord));
            viewerSet.add(defPlayer.id);
            for (const p of state.players) {
              if (p.type === 'human' && !p.eliminated && isPlayerAllied(state, p.id, defPlayer.id)) {
                viewerSet.add(p.id);
              }
            }
            summary.steps.push({
              kind: 'combat_human',
              playerId: player.id,
              heroId: hero.id,
              heroName: hero.name,
              coord: { ...cand.coord },
              layer: cand.coord.layer,
              summary: `${hero.name} attacked ${defPlayer.name}!`,
              visibleToHuman: true,
              visibleToPlayerIds: Array.from(viewerSet),
            });
            return summary;
          }
          const finish = resolveActiveCombatAutomatically(state);
          if (finish?.capturedTownId && state.towns[finish.capturedTownId]) {
            const ct = state.towns[finish.capturedTownId];
            const allHumans = getAllLivingHumanPlayerIds(state);
            summary.steps.push({
              kind: 'capture_town',
              playerId: player.id,
              heroId: hero.id,
              heroName: hero.name,
              coord: { ...ct.coord },
              layer: ct.coord.layer,
              summary: `${hero.name} conquered ${ct.name}!`,
              visibleToHuman: allHumans.length > 0,
              visibleToPlayerIds: allHumans,
            });
          }
        }

        // If AI returned to town with the Grail, build it immediately!
        if (hero.alive && hero.visitingTownId && hero.backpack.includes('grail')) {
          const town: TownState | undefined = state.towns[hero.visitingTownId];
          if (town && canBuildStructure(state, town.id, 'grail_building').ok) {
            buildStructure(state, town.id, 'grail_building');
            summary.buildingsConstructed++;
          }
        }

        moved = moveRes.stepsMoved > 0 || Boolean(moveRes.combatStarted);
        if (moved) break;
      }

      if (!moved) break;
    }
  }

  // Final town check (e.g., if AI captured a new town or gathered gold/resources)
  runAiTownManagement(state, player, summary);
  evaluateVictory(state);

  return summary;
}
