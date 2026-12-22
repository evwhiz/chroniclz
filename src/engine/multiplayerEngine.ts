// =============================================================================
// Chroniclz Headless Multiplayer Engine: Fog Filtering, Command Validation,
// PvP Turn Auth, Seat Handoff & Timeout Enforcement (100% Node-safe)
// =============================================================================

import { MAX_ARMY_SLOTS } from '../core';
import type {
  AdventureAnimEvent,
  AiPersona,
  BuildingId,
  CombatAction,
  CombatVisualEvent,
  GameState,
  HeroState,
  LevelUpChoice,
  MapCoord,
  MultiplayerCommand,
  RemoteCombatSummary,
  ResourceBundle,
  SfxId,
  SpellId,
} from '../core';
import { getFogAt, updateFogOfWar } from '../map';
import {
  castAdventureSpell,
  completeCombatAndAwardXp,
  digForGrail,
  equipArtifact,
  initiateHeroExchange,
  interactWithObject,
  moveHeroAlongPath,
  resolveChestChoice,
  resolveDiplomacyChoice,
  resolveLevelUp,
  tradeHeroArmySlot,
  transferAllTroopsBetweenHeroes,
  transferHeroArtifact,
  unequipArtifact,
  type AdventurePrompt,
} from './adventureActions';
import { performCombatAction } from './combatEngine';
import { endTurn, evaluateVictory } from './gameEngine';
import {
  buildShip,
  buildStructure,
  buySpellbook,
  buyWarMachine,
  hireHeroAtTavern,
  recruitAllAvailable,
  recruitCreature,
  splitArmyStack,
  swapArmySlots,
  swapTownHeroes,
  tradeMarketResource,
  transferTownArmy,
  transformSkeletons,
  upgradeCreatureInTown,
} from './townEngine';
import { getPlayerById, isPlayerAllied } from './utils';

const AI_PERSONAS: readonly AiPersona[] = ['warrior', 'builder', 'explorer'] as const;

const FORT_BUILDINGS: ReadonlySet<BuildingId> = new Set<BuildingId>([
  'fort',
  'citadel',
  'castle',
]);

function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function emptyResources(): ResourceBundle {
  return {
    gold: 0,
    wood: 0,
    ore: 0,
    mercury: 0,
    sulfur: 0,
    crystal: 0,
    gems: 0,
  };
}

function getVisibleHumanIdsForCoord(state: GameState, coord: MapCoord): string[] {
  const ids: string[] = [];
  for (const p of state.players) {
    if (p.type !== 'human' || p.eliminated) continue;
    if (getFogAt(p.visibility, state.map.width, coord) >= 1) {
      ids.push(p.id);
    }
  }
  return ids;
}

function getVisibleHumanIdsForPath(state: GameState, path: MapCoord[]): string[] {
  const set = new Set<string>();
  for (const coord of path) {
    for (const id of getVisibleHumanIdsForCoord(state, coord)) {
      set.add(id);
    }
  }
  return Array.from(set);
}

// -----------------------------------------------------------------------------
// Competitive-Fair Fog-of-War State Filtering (Per Peer)
// -----------------------------------------------------------------------------

export function fogFilterStateForPlayer(
  state: GameState,
  viewerPlayerId: string,
): GameState {
  const filtered = deepClone(state);
  const viewer = state.players.find((p) => p.id === viewerPlayerId);

  if (!viewer) {
    // Fallback safe redaction if viewer ID is unknown
    filtered.combat = null;
    filtered.heroes = {};
    filtered.heroPoolTemplateIds = [];
    filtered.retreatedHeroes = undefined;
    filtered.activeHeroId = null;
    filtered.activeTownId = null;
    for (const p of filtered.players) {
      p.resources = emptyResources();
      p.visibility = [[], []];
      p.visitedKeymasterColors = [];
      p.heroIds = [];
    }
    return filtered;
  }

  const combat = state.combat;
  const isCombatParticipant = Boolean(
    combat &&
      (combat.attackerPlayerId === viewer.id || combat.defenderPlayerId === viewer.id),
  );
  if (!isCombatParticipant) {
    filtered.combat = null;
  }

  const combatHeroIds = new Set<string>();
  if (isCombatParticipant && combat) {
    if (combat.attackerHeroId) combatHeroIds.add(combat.attackerHeroId);
    if (combat.defenderHeroId) combatHeroIds.add(combat.defenderHeroId);
  }

  // 1. Filter heroes: allied full, combat participants full, visible enemy redacted, shrouded removed
  const keptHeroes: Record<string, HeroState> = {};
  for (const [heroId, hero] of Object.entries(filtered.heroes)) {
    const allied = isPlayerAllied(state, viewer.id, hero.ownerId);
    if (allied || combatHeroIds.has(heroId)) {
      keptHeroes[heroId] = hero;
      continue;
    }

    const isVisibleOnMap =
      hero.alive &&
      !hero.garrisonedTownId &&
      getFogAt(viewer.visibility, state.map.width, hero.coord) >= 2;

    if (isVisibleOnMap) {
      keptHeroes[heroId] = {
        ...hero,
        backpack: [],
        spellbook: [],
        pendingLevelUps: [],
        plannedPath: undefined,
      };
    }
  }
  filtered.heroes = keptHeroes;

  // 2. Filter players: redact enemy treasuries, visibility arrays, keymasters, and hidden hero IDs
  for (const p of filtered.players) {
    const allied = isPlayerAllied(state, viewer.id, p.id);
    if (!allied) {
      p.resources = emptyResources();
      p.visibility = [[], []];
      p.visitedKeymasterColors = [];
      p.heroIds = p.heroIds.filter((hid) => Boolean(keptHeroes[hid]));
    }
  }

  // 3. Filter towns: keep identity/fortifications for enemies, redact creatures/garrison/tavern/spells
  const alliedTavernTemplateIds = new Set<string>();
  for (const town of Object.values(filtered.towns)) {
    const allied = Boolean(town.ownerId && isPlayerAllied(state, viewer.id, town.ownerId));
    if (allied) {
      for (const tplId of town.tavernHeroTemplateIds) {
        alliedTavernTemplateIds.add(tplId);
      }
      continue;
    }

    town.buildings = town.buildings.filter((b) => FORT_BUILDINGS.has(b));
    town.availableCreatures = {};
    town.garrisonArmy = Array.from({ length: MAX_ARMY_SLOTS }, () => null);
    town.garrisonHeroId =
      town.garrisonHeroId && keptHeroes[town.garrisonHeroId] ? town.garrisonHeroId : null;
    town.visitingHeroId =
      town.visitingHeroId && keptHeroes[town.visitingHeroId] ? town.visitingHeroId : null;
    town.tavernHeroTemplateIds = [];
    town.mageGuildSpells = [];
  }

  // 4. Mask unrevealed Grail location until viewer visits at least 1 obelisk
  if (
    !state.map.grail.dugUp &&
    !state.map.grail.builtInTownId &&
    viewer.obelisksVisited === 0
  ) {
    filtered.map.grail.coord = { x: -1, y: -1, layer: 0 };
  }

  // 5. Never leak global unrecruited hero pool or enemy retreated hero snapshots
  filtered.heroPoolTemplateIds = [];
  if (filtered.retreatedHeroes) {
    const keptRetreated: Record<string, HeroState> = {};
    for (const [tplId, snapshot] of Object.entries(filtered.retreatedHeroes)) {
      if (alliedTavernTemplateIds.has(tplId)) {
        keptRetreated[tplId] = snapshot;
      }
    }
    filtered.retreatedHeroes =
      Object.keys(keptRetreated).length > 0 ? keptRetreated : undefined;
  }

  // 6. Filter event log to public/warning/quest + allied entries
  filtered.eventLog = filtered.eventLog.filter(
    (entry) =>
      !entry.playerId ||
      isPlayerAllied(state, viewer.id, entry.playerId) ||
      entry.kind === 'warning' ||
      entry.kind === 'quest',
  );

  // 7. Clear hidden active selections
  if (filtered.activeHeroId && !keptHeroes[filtered.activeHeroId]) {
    filtered.activeHeroId = null;
  }

  return filtered;
}

// -----------------------------------------------------------------------------
// Non-Spoiler Remote Combat Summary (for Waiting / Non-Participating Peers)
// -----------------------------------------------------------------------------

export function getRemoteCombatSummary(state: GameState): RemoteCombatSummary | null {
  const combat = state.combat;
  if (!combat) return null;

  const attackerP = getPlayerById(state, combat.attackerPlayerId);
  const defenderP = combat.defenderPlayerId
    ? getPlayerById(state, combat.defenderPlayerId)
    : undefined;
  const attackerHero = combat.attackerHeroId ? state.heroes[combat.attackerHeroId] : null;
  const defenderHero = combat.defenderHeroId ? state.heroes[combat.defenderHeroId] : null;
  const town = combat.townId ? state.towns[combat.townId] : null;
  const neutralObj = combat.neutralObjectId
    ? state.map.objects[combat.neutralObjectId]
    : null;

  const isPvP = Boolean(attackerP?.type === 'human' && defenderP?.type === 'human');

  return {
    attackerName: attackerHero?.name ?? attackerP?.name ?? 'Attacker',
    attackerColor: attackerP?.color ?? 'blue',
    defenderName: defenderHero?.name ?? defenderP?.name ?? neutralObj?.name ?? 'Neutral Guardians',
    defenderColor: defenderP?.color,
    isPvP,
    round: combat.round,
    isSiege: Boolean(combat.siege),
    locationName: town?.name ?? neutralObj?.name,
  };
}

// -----------------------------------------------------------------------------
// Authoritative Command Execution & Permission Validation
// -----------------------------------------------------------------------------

export interface MultiplayerCommandResult {
  ok: boolean;
  message: string;
  sfx?: string;
  prompt?: AdventurePrompt;
  levelUpChoices?: LevelUpChoice[];
  exchange?: { heroAId: string; heroBId: string; sharedSpells: SpellId[] };
  townNotice?: string;
  combatToast?: string;
  combatStarted?: boolean;
  combatEnded?: boolean;
  dayAdvanced?: boolean;
  animEvents: AdventureAnimEvent[];
  combatEvents: CombatVisualEvent[];
}

function asSfxId(sfx?: string): SfxId | undefined {
  return sfx ? (sfx as SfxId) : undefined;
}

function failResult(message: string): MultiplayerCommandResult {
  return {
    ok: false,
    message,
    sfx: 'error',
    animEvents: [],
    combatEvents: [],
  };
}

function checkHeroOwner(
  state: GameState,
  senderPlayerId: string,
  heroId: string,
): HeroState | null {
  const hero = state.heroes[heroId];
  if (!hero || hero.ownerId !== senderPlayerId) return null;
  return hero;
}

export function executeMultiplayerCommand(
  state: GameState,
  senderPlayerId: string,
  command: MultiplayerCommand,
  options?: { isOnline?: boolean },
): MultiplayerCommandResult {
  const sender = getPlayerById(state, senderPlayerId);
  if (!sender || sender.eliminated) {
    return failResult('Player is not active in this match.');
  }

  const animEvents: AdventureAnimEvent[] = [];
  const combatEvents: CombatVisualEvent[] = [];

  // 1. Combat actions (authorized by combat participant / active unit side)
  if (command.type === 'combat_action') {
    const combat = state.combat;
    if (!combat || combat.phase !== 'active') {
      return failResult('No active combat.');
    }

    const isAttacker = combat.attackerPlayerId === senderPlayerId;
    const isDefender = combat.defenderPlayerId === senderPlayerId;

    if (command.action.type === 'toggle_auto_combat') {
      if (!isAttacker && !isDefender) {
        return failResult('Only combat participants can toggle Auto-Combat.');
      }
      const actionWithSide: CombatAction = {
        ...command.action,
        actorSide: isAttacker ? 'attacker' : 'defender',
      };
      const res = performCombatAction(state, actionWithSide);
      if (res.sfx) combatEvents.push({ kind: 'sfx', sfx: asSfxId(res.sfx) });
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        combatEnded: res.ended,
        combatToast: res.ok ? undefined : res.message,
        animEvents,
        combatEvents,
      };
    }

    const activeUnit = combat.units.find((u) => u.id === combat.activeUnitId);
    if (!activeUnit) {
      return failResult('No active combat unit.');
    }
    const activeOwnerId =
      activeUnit.side === 'attacker' ? combat.attackerPlayerId : combat.defenderPlayerId;
    if (activeOwnerId !== senderPlayerId) {
      return failResult('It is your opponent’s turn to act in combat.');
    }

    const res = performCombatAction(state, command.action);
    if (res.sfx) combatEvents.push({ kind: 'sfx', sfx: asSfxId(res.sfx) });
    if (command.action.type === 'cast_spell' && command.action.spellId) {
      combatEvents.push({
        kind: 'spell',
        spellId: command.action.spellId,
        hexes: command.action.targetHex ? [command.action.targetHex] : undefined,
        side: activeUnit.side,
        sfx: asSfxId(res.sfx),
      });
    } else if (
      (command.action.type === 'melee_attack' || command.action.type === 'ranged_attack') &&
      command.action.targetUnitId
    ) {
      combatEvents.push({
        kind: 'attack',
        attackerUnitId: activeUnit.id,
        targetUnitId: command.action.targetUnitId,
        sfx: asSfxId(res.sfx),
      });
    }

    return {
      ok: res.ok,
      message: res.message,
      sfx: res.sfx,
      combatEnded: res.ended,
      combatToast: res.ok ? undefined : res.message,
      animEvents,
      combatEvents,
    };
  }

  // 2. Post-combat Continue (any combat participant may finalize once ended)
  if (command.type === 'combat_continue') {
    const combat = state.combat;
    if (!combat || combat.phase !== 'ended') {
      return failResult('Combat has not ended yet.');
    }
    if (
      combat.attackerPlayerId !== senderPlayerId &&
      combat.defenderPlayerId !== senderPlayerId
    ) {
      return failResult('Only combat participants can close the battle summary.');
    }
    const { levelUpChoices } = completeCombatAndAwardXp(state);
    evaluateVictory(state);
    updateFogOfWar(state);
    return {
      ok: true,
      message: 'Combat completed.',
      sfx: 'click',
      levelUpChoices,
      animEvents,
      combatEvents,
    };
  }

  // 3. Level-up choice (owner may resolve even right after defending PvP combat)
  if (command.type === 'resolve_level_up') {
    const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
    if (!hero) return failResult('You do not own this hero.');
    const res = resolveLevelUp(state, hero.id, command.skillId);
    return {
      ok: res.ok,
      message: res.message,
      sfx: res.sfx,
      animEvents,
      combatEvents,
    };
  }

  // 4. All remaining commands require adventure player_turn owned by sender
  if (state.combat) {
    return failResult('Finish the active battle before taking adventure actions.');
  }
  if (state.turnPhase !== 'player_turn') {
    return failResult('Cannot act right now.');
  }
  const currentPlayer = state.players[state.currentPlayerIndex];
  if (!currentPlayer || currentPlayer.id !== senderPlayerId) {
    return failResult('It is not your turn.');
  }

  switch (command.type) {
    case 'end_turn': {
      const endRes = endTurn(state, { skipHotseatHandoff: options?.isOnline });
      return {
        ok: true,
        message: 'Turn ended.',
        sfx: endRes.dayAdvanced ? (state.date.day === 1 ? 'new_week' : 'new_day') : 'click',
        dayAdvanced: endRes.dayAdvanced,
        animEvents,
        combatEvents,
      };
    }

    case 'move_hero': {
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!hero || !hero.alive) return failResult('Hero not found.');
      const startCoord = { ...hero.coord };
      const res = moveHeroAlongPath(state, hero.id, command.path);
      const traversed =
        res.stepsMoved > 0 ? command.path.slice(0, res.stepsMoved) : [];
      if (traversed.length > 0) {
        const viewers = getVisibleHumanIdsForPath(state, [startCoord, ...traversed]);
        if (!viewers.includes(senderPlayerId)) viewers.push(senderPlayerId);
        animEvents.push({
          kind: 'hero_move',
          heroId: hero.id,
          path: traversed,
          sfx: hero.inBoat ? 'boat_sail' : 'horse_step',
          visibleToPlayerIds: viewers,
        });
      }
      if (res.combatStarted) {
        evaluateVictory(state);
      }
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        prompt: res.prompt,
        combatStarted: Boolean(res.combatStarted),
        animEvents,
        combatEvents,
      };
    }

    case 'interact_tile': {
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!hero || !hero.alive) return failResult('Hero not found.');
      const tile = state.map.layers[hero.coord.layer]?.[hero.coord.y]?.[hero.coord.x];
      const obj = tile?.objectId ? state.map.objects[tile.objectId] : undefined;
      if (!obj) return failResult('Nothing to interact with on this tile.');
      const res = interactWithObject(state, hero, obj);
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        prompt: res.prompt,
        combatStarted: Boolean(res.combatStarted),
        animEvents,
        combatEvents,
      };
    }

    case 'dig_grail': {
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!hero || !hero.alive) return failResult('Hero not found.');
      const res = digForGrail(state, hero.id);
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        prompt: res.prompt,
        animEvents,
        combatEvents,
      };
    }

    case 'cast_adventure_spell': {
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!hero || !hero.alive) return failResult('Hero not found.');
      const res = castAdventureSpell(state, hero.id, command.spellId, {
        targetCoord: command.targetCoord,
        targetTownId: command.targetTownId,
      });
      if (res.ok) {
        const viewers = getVisibleHumanIdsForCoord(state, hero.coord);
        if (!viewers.includes(senderPlayerId)) viewers.push(senderPlayerId);
        animEvents.push({
          kind: 'spell_cast',
          heroId: hero.id,
          coord: { ...hero.coord },
          colorHex: '#93c5fd',
          sfx: asSfxId(res.sfx) ?? 'spell_cast',
          visibleToPlayerIds: viewers,
        });
      }
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        prompt: res.prompt,
        animEvents,
        combatEvents,
      };
    }

    case 'resolve_chest': {
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!hero) return failResult('Hero not found.');
      const res = resolveChestChoice(state, hero.id, command.objectId, command.choice);
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        prompt: res.prompt,
        animEvents,
        combatEvents,
      };
    }

    case 'resolve_diplomacy': {
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!hero) return failResult('Hero not found.');
      const res = resolveDiplomacyChoice(state, hero.id, command.objectId, command.accept);
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        prompt: res.prompt,
        combatStarted: Boolean(res.combatStarted),
        animEvents,
        combatEvents,
      };
    }

    case 'build_structure': {
      const town = state.towns[command.townId];
      if (!town || town.ownerId !== senderPlayerId) return failResult('Town not owned.');
      const res = buildStructure(state, town.id, command.buildingId);
      if (res.ok) {
        evaluateVictory(state);
        updateFogOfWar(state, senderPlayerId);
      }
      return {
        ok: res.ok,
        message: res.message,
        townNotice: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'recruit_creature': {
      const town = state.towns[command.townId];
      if (!town || town.ownerId !== senderPlayerId) return failResult('Town not owned.');
      const res = recruitCreature(state, town.id, command.creatureId, command.count);
      return {
        ok: res.ok,
        message: res.message,
        townNotice: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'recruit_all': {
      const town = state.towns[command.townId];
      if (!town || town.ownerId !== senderPlayerId) return failResult('Town not owned.');
      const res = recruitAllAvailable(state, town.id);
      return {
        ok: res.ok,
        message: res.summary,
        townNotice: res.summary,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'upgrade_town_slot': {
      const town = state.towns[command.townId];
      if (!town || town.ownerId !== senderPlayerId) return failResult('Town not owned.');
      const res = upgradeCreatureInTown(state, town.id, command.location, command.slotIndex);
      return {
        ok: res.ok,
        message: res.message,
        townNotice: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'transfer_town_army': {
      const town = state.towns[command.townId];
      if (!town || town.ownerId !== senderPlayerId) return failResult('Town not owned.');
      const res = transferTownArmy(
        state,
        town.id,
        command.fromLocation,
        command.fromSlot,
        command.toLocation,
        command.toSlot,
        command.splitAmount,
      );
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'swap_town_heroes': {
      const town = state.towns[command.townId];
      if (!town || town.ownerId !== senderPlayerId) return failResult('Town not owned.');
      const res = swapTownHeroes(state, town.id);
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'buy_spellbook': {
      const town = state.towns[command.townId];
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!town || town.ownerId !== senderPlayerId || !hero) {
        return failResult('Town or hero not owned.');
      }
      const res = buySpellbook(state, town.id, hero.id);
      const notice =
        res.ok && res.learnedSpells && res.learnedSpells.length > 0
          ? `Purchased Spellbook & learned ${res.learnedSpells.length} spell(s)!`
          : res.message;
      return {
        ok: res.ok,
        message: notice,
        townNotice: notice,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'trade_market': {
      const res = tradeMarketResource(
        state,
        senderPlayerId,
        command.sell,
        command.buy,
        command.buyAmount,
      );
      return {
        ok: res.ok,
        message: res.message,
        townNotice: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'hire_hero': {
      const town = state.towns[command.townId];
      if (!town || town.ownerId !== senderPlayerId) return failResult('Town not owned.');
      const res = hireHeroAtTavern(state, town.id, command.templateId);
      if (res.ok) updateFogOfWar(state, senderPlayerId);
      return {
        ok: res.ok,
        message: res.message,
        townNotice: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'buy_war_machine': {
      const town = state.towns[command.townId];
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!town || town.ownerId !== senderPlayerId || !hero) {
        return failResult('Town or hero not owned.');
      }
      const res = buyWarMachine(state, town.id, hero.id, command.machine);
      return {
        ok: res.ok,
        message: res.message,
        townNotice: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'build_ship': {
      const town = state.towns[command.townId];
      if (!town || town.ownerId !== senderPlayerId) return failResult('Town not owned.');
      const res = buildShip(state, town.id);
      return {
        ok: res.ok,
        message: res.message,
        townNotice: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'transform_skeletons': {
      const town = state.towns[command.townId];
      if (!town || town.ownerId !== senderPlayerId) return failResult('Town not owned.');
      const res = transformSkeletons(state, town.id, command.location, command.slotIndex);
      return {
        ok: res.ok,
        message: res.message,
        townNotice: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'equip_artifact': {
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!hero) return failResult('Hero not owned.');
      const res = equipArtifact(state, hero.id, command.artifactId, command.slot);
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'unequip_artifact': {
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!hero) return failResult('Hero not owned.');
      const res = unequipArtifact(state, hero.id, command.slot);
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'swap_hero_army': {
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!hero) return failResult('Hero not owned.');
      const cnt = hero.army[command.fromSlot]?.count ?? 0;
      const res =
        command.split && cnt > 1
          ? splitArmyStack(
              hero.army,
              command.fromSlot,
              hero.army,
              command.toSlot,
              Math.floor(cnt / 2),
            )
          : swapArmySlots(hero.army, command.fromSlot, hero.army, command.toSlot);
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'dismiss_hero_army': {
      const hero = checkHeroOwner(state, senderPlayerId, command.heroId);
      if (!hero) return failResult('Hero not owned.');
      const occupied = hero.army.filter(Boolean).length;
      if (occupied <= 1) return failResult('A hero must keep at least one creature stack.');
      hero.army[command.slotIndex] = null;
      return {
        ok: true,
        message: 'Stack dismissed.',
        sfx: 'click',
        animEvents,
        combatEvents,
      };
    }

    case 'initiate_exchange': {
      const heroA = state.heroes[command.heroAId];
      const heroB = state.heroes[command.heroBId];
      if (!heroA || !heroB) return failResult('Hero not found.');
      if (!isPlayerAllied(state, senderPlayerId, heroA.ownerId) || !isPlayerAllied(state, senderPlayerId, heroB.ownerId)) {
        return failResult('Heroes must be allied to exchange.');
      }
      const res = initiateHeroExchange(state, heroA.id, heroB.id);
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.ok ? 'click' : 'error',
        exchange: res.ok
          ? { heroAId: heroA.id, heroBId: heroB.id, sharedSpells: res.sharedSpells }
          : undefined,
        animEvents,
        combatEvents,
      };
    }

    case 'trade_hero_army': {
      const heroA = state.heroes[command.fromHeroId];
      const heroB = state.heroes[command.toHeroId];
      if (!heroA || !heroB) return failResult('Hero not found.');
      if (!isPlayerAllied(state, senderPlayerId, heroA.ownerId) || !isPlayerAllied(state, senderPlayerId, heroB.ownerId)) {
        return failResult('Heroes must be allied to trade.');
      }
      const res = tradeHeroArmySlot(
        state,
        command.fromHeroId,
        command.fromSlot,
        command.toHeroId,
        command.toSlot,
        command.splitAmount,
      );
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'transfer_all_troops': {
      const heroA = state.heroes[command.fromHeroId];
      const heroB = state.heroes[command.toHeroId];
      if (!heroA || !heroB) return failResult('Hero not found.');
      if (!isPlayerAllied(state, senderPlayerId, heroA.ownerId) || !isPlayerAllied(state, senderPlayerId, heroB.ownerId)) {
        return failResult('Heroes must be allied to trade.');
      }
      const res = transferAllTroopsBetweenHeroes(state, command.fromHeroId, command.toHeroId);
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }

    case 'transfer_hero_artifact': {
      const heroA = state.heroes[command.fromHeroId];
      const heroB = state.heroes[command.toHeroId];
      if (!heroA || !heroB) return failResult('Hero not found.');
      if (!isPlayerAllied(state, senderPlayerId, heroA.ownerId) || !isPlayerAllied(state, senderPlayerId, heroB.ownerId)) {
        return failResult('Heroes must be allied to trade.');
      }
      const res = transferHeroArtifact(
        state,
        command.fromHeroId,
        command.toHeroId,
        command.artifactId,
      );
      return {
        ok: res.ok,
        message: res.message,
        sfx: res.sfx,
        animEvents,
        combatEvents,
      };
    }
  }
}

// -----------------------------------------------------------------------------
// Seat Takeover (Disconnect -> AI / Rejoin -> Human) & Turn Timeout Enforcement
// -----------------------------------------------------------------------------

export function convertPlayerSeatToAi(state: GameState, playerId: string): boolean {
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx < 0) return false;
  const player = state.players[idx];
  if (player.type === 'ai') return false;

  player.type = 'ai';
  player.aiPersona = player.aiPersona ?? AI_PERSONAS[idx % AI_PERSONAS.length];

  if (state.currentPlayerIndex === idx && state.turnPhase === 'player_turn' && !state.combat) {
    state.turnPhase = 'ai_turn';
  }
  return true;
}

export function reclaimPlayerSeatAsHuman(state: GameState, playerId: string): boolean {
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx < 0) return false;
  const player = state.players[idx];
  if (player.type === 'human') return false;

  player.type = 'human';
  if (state.currentPlayerIndex === idx && state.turnPhase === 'ai_turn' && !state.combat) {
    state.turnPhase = 'player_turn';
  }
  return true;
}

export function enforceTurnTimeout(
  state: GameState,
  options?: { isOnline?: boolean },
): MultiplayerCommandResult {
  if (state.combat && state.combat.phase === 'active') {
    const res = performCombatAction(state, { type: 'defend' });
    return {
      ok: res.ok,
      message: 'Turn timer expired — unit defends.',
      sfx: res.sfx,
      combatEnded: res.ended,
      animEvents: [],
      combatEvents: res.sfx ? [{ kind: 'sfx', sfx: asSfxId(res.sfx) }] : [],
    };
  }
  if (state.turnPhase === 'player_turn' && !state.combat) {
    const endRes = endTurn(state, { skipHotseatHandoff: options?.isOnline });
    return {
      ok: true,
      message: 'Turn timer expired — ending turn.',
      sfx: endRes.dayAdvanced ? (state.date.day === 1 ? 'new_week' : 'new_day') : 'click',
      dayAdvanced: endRes.dayAdvanced,
      animEvents: [],
      combatEvents: [],
    };
  }
  return {
    ok: false,
    message: 'No active timed turn.',
    animEvents: [],
    combatEvents: [],
  };
}
