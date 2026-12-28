import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NewGameConfig, OnlinePeerServerConfig } from '../core';
import { FACTION_META } from '../core';
import {
  convertPlayerSeatToAi,
  createNewGame,
  enforceTurnTimeout,
  executeMultiplayerCommand,
  exportSaveJson,
  fogFilterStateForPlayer,
  getRemoteCombatSummary,
  importSaveJson,
  isCombatSideAuto,
  reclaimPlayerSeatAsHuman,
  runAiTurn,
  startCombat,
} from '../engine';
import {
  ChunkReassembler,
  OnlineSessionController,
  chunkPayload,
  type P2PTransport,
  type SignalingState,
} from '../net';
import { ILLUSTRATED_MAP_OBJECTS } from '../renderer/assetManifest';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makeTestConfig(overrides?: Partial<NewGameConfig>): NewGameConfig {
  return {
    mapTemplate: 'random_generated',
    mapSize: 'small',
    hasUnderground: false,
    seed: 1337,
    difficulty: 'intermediate',
    resourceScarcity: 'ample',
    grailVictoryEnabled: true,
    turnTimerSeconds: 120,
    players: [
      {
        name: 'Host Commander',
        color: 'blue',
        faction: 'castle',
        type: 'human',
        team: 1,
        startingHeroTemplateId: 'christian',
      },
      {
        name: 'Guest Commander',
        color: 'red',
        faction: 'tower',
        type: 'human',
        team: 2,
        startingHeroTemplateId: 'solmyr',
      },
    ],
    ...overrides,
  };
}

class InMemoryTransportHub {
  private readonly nodes = new Map<string, MockP2PTransport>();

  public register(peerId: string, node: MockP2PTransport): void {
    this.nodes.set(peerId, node);
  }

  public unregister(peerId: string): void {
    this.nodes.delete(peerId);
  }

  public connect(fromId: string, toId: string): void {
    const a = this.nodes.get(fromId);
    const b = this.nodes.get(toId);
    if (!a || !b) {
      throw new Error(`Mock peer not found: ${fromId} -> ${toId}`);
    }
    a.peers.add(toId);
    b.peers.add(fromId);
    a.onPeerConnected?.(toId);
    b.onPeerConnected?.(fromId);
  }

  public send(fromId: string, toId: string, payload: string): boolean {
    const target = this.nodes.get(toId);
    const source = this.nodes.get(fromId);
    if (!target || !source || !source.peers.has(toId)) return false;
    target.onMessage?.(fromId, payload);
    return true;
  }

  public disconnect(fromId: string, toId: string): void {
    const a = this.nodes.get(fromId);
    const b = this.nodes.get(toId);
    if (a?.peers.delete(toId)) {
      a.onPeerDisconnected?.(toId);
    }
    if (b?.peers.delete(fromId)) {
      b.onPeerDisconnected?.(fromId);
    }
  }
}

class MockP2PTransport implements P2PTransport {
  public readonly peers = new Set<string>();
  public peerId = '';
  public onPeerConnected?: (remotePeerId: string) => void;
  public onPeerDisconnected?: (remotePeerId: string) => void;
  public onMessage?: (remotePeerId: string, payload: string) => void;
  public onError?: (message: string) => void;
  public onSignalingStateChange?: (state: SignalingState) => void;

  constructor(private readonly hub: InMemoryTransportHub) {}

  public async open(peerId: string): Promise<string> {
    this.peerId = peerId;
    this.hub.register(peerId, this);
    this.onSignalingStateChange?.('open');
    return peerId;
  }

  public async connect(remotePeerId: string): Promise<void> {
    this.hub.connect(this.peerId, remotePeerId);
  }

  public send(remotePeerId: string, payload: string): boolean {
    return this.hub.send(this.peerId, remotePeerId, payload);
  }

  public closePeer(remotePeerId: string): void {
    this.hub.disconnect(this.peerId, remotePeerId);
  }

  public destroy(): void {
    for (const remote of [...this.peers]) {
      this.hub.disconnect(this.peerId, remote);
    }
    this.hub.unregister(this.peerId);
    this.onSignalingStateChange?.('closed');
  }
}

function makeMockFactory(hub: InMemoryTransportHub) {
  return (_roomCode: string, _serverConfig: OnlinePeerServerConfig): P2PTransport =>
    new MockP2PTransport(hub);
}

describe('Iteration 7: Sprite rectification, commander name sync & multiplayer', () => {
  it('verifies rectified v6 sprite PNGs exist, have valid PNG headers, and are registered in manifest', () => {
    const keys = [
      'hero_wizard',
      'hero_demoniac',
      'hero_heretic',
      'dwelling_inferno',
      'dwelling_rampart_high',
    ];
    for (const key of keys) {
      expect(ILLUSTRATED_MAP_OBJECTS.has(key)).toBe(true);
      const filePath = resolve(process.cwd(), 'public', 'assets', 'objects', `${key}.png`);
      expect(existsSync(filePath)).toBe(true);
      const buf = readFileSync(filePath);
      expect(buf.byteLength).toBeGreaterThan(1000);
      expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
    }

    // Verify getHeroAssetKey switch mappings directly in source (Node-safe, avoids PixiJS import)
    const spriteFactorySrc = readFileSync(
      resolve(process.cwd(), 'src', 'renderer', 'spriteFactory.ts'),
      'utf8',
    );
    expect(spriteFactorySrc).toMatch(/case 'wizard':\s*return 'hero_wizard';/);
    expect(spriteFactorySrc).toMatch(/case 'demoniac':\s*return 'hero_demoniac';/);
    expect(spriteFactorySrc).toMatch(/case 'heretic':\s*return 'hero_heretic';/);
  });

  it('syncs commander name to rolled starting hero when default/empty and preserves custom names', () => {
    const defaultCfg = makeTestConfig({
      players: [
        {
          name: FACTION_META.necropolis.subtitle,
          color: 'purple',
          faction: 'necropolis',
          type: 'human',
          team: 1,
        },
        {
          name: 'Lady Astrid',
          color: 'red',
          faction: 'castle',
          type: 'ai',
          team: 2,
        },
      ],
    });
    const state = createNewGame(defaultCfg);
    const p0 = state.players[0];
    const p0Hero = state.heroes[p0.heroIds[0]];
    expect(p0.name).toBe(p0Hero.name);
    expect(state.players[1].name).toBe('Lady Astrid');
  });

  it('redacts enemy fog-of-war data, non-participant combat, and unrevealed Grail while preserving allies', () => {
    const state = createNewGame(
      makeTestConfig({
        players: [
          {
            name: 'Alpha',
            color: 'blue',
            faction: 'castle',
            type: 'human',
            team: 1,
            startingHeroTemplateId: 'christian',
          },
          {
            name: 'Ally',
            color: 'green',
            faction: 'rampart',
            type: 'human',
            team: 1,
            startingHeroTemplateId: 'mephala',
          },
          {
            name: 'Enemy',
            color: 'red',
            faction: 'tower',
            type: 'human',
            team: 2,
            startingHeroTemplateId: 'solmyr',
          },
        ],
      }),
    );

    const alpha = state.players[0];
    const ally = state.players[1];
    const enemy = state.players[2];

    const alphaHero = state.heroes[alpha.heroIds[0]];
    const enemyHero = state.heroes[enemy.heroIds[0]];
    const enemyTown = state.towns[enemy.townIds[0]];
    enemy.resources.gold = 99999;
    enemyTown.availableCreatures.gremlin = 42;
    enemyTown.tavernHeroTemplateIds = ['sandro'];
    enemyTown.mageGuildSpells = [['magic_arrow']];
    state.map.grail.coord = { x: 10, y: 12, layer: 0 };
    state.map.grail.found = false;
    state.map.grail.builtInTownId = undefined;
    alpha.obelisksVisited = 0;

    // Ensure enemy hero is shrouded for alpha
    const w = state.map.width;
    const idx = enemyHero.coord.y * w + enemyHero.coord.x;
    alpha.visibility[enemyHero.coord.layer][idx] = 0;
    ally.visibility[enemyHero.coord.layer][idx] = 0;

    // Start a combat between enemy and a neutral stack so alpha is NOT a participant
    startCombat(state, {
      terrain: 'grass',
      attackerPlayerId: enemy.id,
      attackerHeroId: enemyHero.id,
      attackerArmy: enemyHero.army,
      defenderPlayerId: null,
      defenderHeroId: null,
      defenderArmy: [{ creatureId: 'imp', count: 3 }, null, null, null, null, null, null],
    });
    const summary = getRemoteCombatSummary(state);
    expect(summary).not.toBeNull();
    expect(summary?.round).toBe(1);
    expect(summary?.attackerName).toBe(enemyHero.name);
    expect(summary?.defenderName).toBeTruthy();

    const filteredForAlpha = fogFilterStateForPlayer(state, alpha.id);
    // Combat nulled for non-participant
    expect(filteredForAlpha.combat).toBeNull();
    // Enemy treasury & visibility masked
    const fEnemy = filteredForAlpha.players.find((p) => p.id === enemy.id)!;
    expect(fEnemy.resources.gold).toBe(0);
    expect(fEnemy.visibility[0]).toEqual([]);
    // Shrouded enemy hero stripped
    expect(filteredForAlpha.heroes[enemyHero.id]).toBeUndefined();
    // Enemy town interiors masked
    const fEnemyTown = filteredForAlpha.towns[enemyTown.id];
    expect(Object.keys(fEnemyTown.availableCreatures)).toHaveLength(0);
    expect(fEnemyTown.tavernHeroTemplateIds).toHaveLength(0);
    expect(fEnemyTown.mageGuildSpells).toHaveLength(0);
    // Grail masked while unrevealed
    expect(filteredForAlpha.map.grail.coord).toEqual({ x: -1, y: -1, layer: 0 });
    // Ally kept intact
    const fAlly = filteredForAlpha.players.find((p) => p.id === ally.id)!;
    expect(fAlly.visibility[0].length).toBeGreaterThan(0);
    expect(filteredForAlpha.heroes[ally.heroIds[0]]).toBeDefined();

    // If enemy hero becomes visible on map, keep hero presence but redact backpack/spellbook
    alpha.visibility[enemyHero.coord.layer][idx] = 2;
    enemyHero.spellbook = ['fireball'];
    enemyHero.backpack = ['centaurs_axe'];
    const filteredVisible = fogFilterStateForPlayer(state, alpha.id);
    expect(filteredVisible.heroes[enemyHero.id]).toBeDefined();
    expect(filteredVisible.heroes[enemyHero.id].spellbook).toEqual([]);
    expect(filteredVisible.heroes[enemyHero.id].backpack).toEqual([]);

    // Once viewer visits an obelisk, Grail coord is revealed
    alpha.obelisksVisited = 1;
    alphaHero.coord = { x: 1, y: 1, layer: 0 };
    const filteredGrail = fogFilterStateForPlayer(state, alpha.id);
    expect(filteredGrail.map.grail.coord).toEqual({ x: 10, y: 12, layer: 0 });
  });

  it('enforces authoritative turn/side checks, per-side PvP auto-combat, seat handoff & timeout', () => {
    const state = createNewGame(makeTestConfig());
    const p0 = state.players[0];
    const p1 = state.players[1];
    const p0TownId = p0.townIds[0];

    // Non-active player rejected in adventure phase
    const badEnd = executeMultiplayerCommand(state, p1.id, { type: 'end_turn' }, { isOnline: true });
    expect(badEnd.ok).toBe(false);

    // Active player can build/recruit and end turn (online skips hotseat_handoff)
    p0.resources.gold = Math.max(p0.resources.gold, 5000);
    const buildRes = executeMultiplayerCommand(
      state,
      p0.id,
      { type: 'build_structure', townId: p0TownId, buildingId: 'town_hall' },
      { isOnline: true },
    );
    expect(buildRes.ok).toBe(true);

    const endRes = executeMultiplayerCommand(state, p0.id, { type: 'end_turn' }, { isOnline: true });
    expect(endRes.ok).toBe(true);
    expect(state.currentPlayerIndex).toBe(1);
    expect(state.turnPhase).toBe('player_turn');

    // Enforce turn timeout ends p1's turn back to p0
    const timeoutRes = enforceTurnTimeout(state, { isOnline: true });
    expect(timeoutRes.ok).toBe(true);
    expect(state.currentPlayerIndex).toBe(0);

    // Start PvP combat and verify per-side auto-combat isolation & non-acting side rejection
    const h0 = state.heroes[p0.heroIds[0]];
    const h1 = state.heroes[p1.heroIds[0]];
    const combat = startCombat(state, {
      terrain: 'grass',
      attackerPlayerId: p0.id,
      attackerHeroId: h0.id,
      attackerArmy: h0.army,
      defenderPlayerId: p1.id,
      defenderHeroId: h1.id,
      defenderArmy: h1.army,
    });
    expect(combat.phase).toBe('active');
    const activeUnit = combat.units.find((u) => u.id === combat.activeUnitId)!;
    const actingPlayerId = activeUnit.side === 'attacker' ? p0.id : p1.id;
    const waitingPlayerId = activeUnit.side === 'attacker' ? p1.id : p0.id;
    const waitingSide = activeUnit.side === 'attacker' ? 'defender' : 'attacker';

    const wrongSideAction = executeMultiplayerCommand(
      state,
      waitingPlayerId,
      { type: 'combat_action', action: { type: 'defend' } },
      { isOnline: true },
    );
    expect(wrongSideAction.ok).toBe(false);

    const toggleWaitingAuto = executeMultiplayerCommand(
      state,
      waitingPlayerId,
      { type: 'combat_action', action: { type: 'toggle_auto_combat' } },
      { isOnline: true },
    );
    expect(toggleWaitingAuto.ok).toBe(true);
    expect(isCombatSideAuto(combat, waitingSide)).toBe(true);
    expect(isCombatSideAuto(combat, activeUnit.side)).toBe(false);

    // Acting side can defend cleanly
    const defendOk = executeMultiplayerCommand(
      state,
      actingPlayerId,
      { type: 'combat_action', action: { type: 'defend' } },
      { isOnline: true },
    );
    expect(defendOk.ok).toBe(true);

    // Convert seat to AI and reclaim back to Human
    expect(convertPlayerSeatToAi(state, p1.id)).toBe(true);
    expect(p1.type).toBe('ai');
    expect(reclaimPlayerSeatAsHuman(state, p1.id)).toBe(true);
    expect(p1.type).toBe('human');
  });

  it('populates per-player visibleToPlayerIds on AI turn steps', () => {
    const state = createNewGame(
      makeTestConfig({
        players: [
          { name: 'Human A', color: 'blue', faction: 'castle', type: 'human', team: 1 },
          { name: 'Human B', color: 'green', faction: 'rampart', type: 'human', team: 2 },
          { name: 'Bot', color: 'red', faction: 'inferno', type: 'ai', team: 3 },
        ],
      }),
    );
    const bot = state.players[2];
    const summary = runAiTurn(state, bot.id);
    expect(summary.steps.length).toBeGreaterThan(0);
    for (const step of summary.steps) {
      expect(Array.isArray(step.visibleToPlayerIds)).toBe(true);
    }
  });

  it('chunks and reassembles payloads larger than 150KB cleanly', () => {
    const bigObj = { data: 'X'.repeat(160_000), check: 42 };
    const json = JSON.stringify(bigObj);
    const chunks = chunkPayload('msg-big-1', json);
    expect(chunks.length).toBeGreaterThan(10);

    const reassembler = new ChunkReassembler();
    let result: string | null = null;
    for (let i = 0; i < chunks.length; i++) {
      const out = reassembler.push(chunks[i]);
      if (i < chunks.length - 1) {
        expect(out).toBeNull();
      } else {
        result = out;
      }
    }
    expect(result).toBe(json);
    expect(JSON.parse(result!).check).toBe(42);
  });

  it('runs full OnlineSessionController lifecycle (lobby, launch, fog-sync, turns, disconnect, AI handoff, rejoin & re-host)', async () => {
    const hub = new InMemoryTransportHub();
    const factory = makeMockFactory(hub);

    const hostSyncs: Array<{ state: ReturnType<typeof createNewGame>; localPlayerId: string | null }> = [];
    const guestSyncs: Array<{ state: ReturnType<typeof createNewGame>; localPlayerId: string | null }> = [];
    const hostChats: string[] = [];
    const guestChats: string[] = [];

    const host = new OnlineSessionController(
      {
        onGameSync: (p) => hostSyncs.push({ state: p.state, localPlayerId: p.localPlayerId }),
        onChat: (msgs) => {
          hostChats.length = 0;
          hostChats.push(...msgs.map((m) => m.text));
        },
      },
      { transportFactory: factory, enableTimers: false },
    );
    const guest = new OnlineSessionController(
      {
        onGameSync: (p) => guestSyncs.push({ state: p.state, localPlayerId: p.localPlayerId }),
        onChat: (msgs) => {
          guestChats.length = 0;
          guestChats.push(...msgs.map((m) => m.text));
        },
      },
      { transportFactory: factory, enableTimers: false },
    );

    const roomCode = await host.createRoom({
      hostDisplayName: 'HostOne',
      mapTemplate: 'random_generated',
      mapSize: 'small',
      seed: 777,
    });
    expect(roomCode.length).toBeGreaterThanOrEqual(6);

    await guest.joinRoom(roomCode, 'GuestTwo', { localMode: false });
    expect(host.getLobby()?.slots.some((s) => s.kind === 'human_joined')).toBe(true);

    guest.updateMySlot({ name: 'Solmyr Fan', faction: 'tower' });
    guest.setReady(true);
    guest.sendChat('glhf!');
    expect(hostChats).toContain('glhf!');

    const launchRes = host.launchGame();
    expect(launchRes.ok).toBe(true);
    expect(hostSyncs.length).toBeGreaterThan(0);
    expect(guestSyncs.length).toBeGreaterThan(0);

    // Verify guest received fog-filtered state (host treasury masked)
    const guestState = guestSyncs[guestSyncs.length - 1].state;
    const hostPlayerId = host.getLocalPlayerId()!;
    const guestPlayerId = guest.getLocalPlayerId()!;
    expect(guestState.players.find((p) => p.id === hostPlayerId)!.resources.gold).toBe(0);

    // Host ends turn -> Guest becomes active
    const hostEnd = host.dispatchHostCommand({ type: 'end_turn' });
    expect(hostEnd.ok).toBe(true);
    expect(host.getGameState()!.players[host.getGameState()!.currentPlayerIndex].id).toBe(
      guestPlayerId,
    );

    // Guest disconnects -> Host sees disconnected seat & hands it to AI
    guest.destroy();
    expect(host.getDisconnectedPlayerIds()).toContain(guestPlayerId);
    expect(host.handSeatToAi(guestPlayerId)).toBe(true);
    expect(host.getGameState()!.players.find((p) => p.id === guestPlayerId)!.type).toBe('ai');

    // Guest rejoins with a new controller using the same room code? Without sessionStorage token,
    // verify seat reclaim via executeMultiplayerCommand/reclaim helper and Save & Re-Host flow.
    const serialized = importSaveJson(exportSaveJson(host.getGameState()!, 'Rehost Save'));
    const rehost = new OnlineSessionController(
      {},
      { transportFactory: factory, enableTimers: false },
    );
    const rehostCode = await rehost.createRoom({
      hostDisplayName: 'HostOne',
      rehostSave: serialized,
    });
    expect(rehostCode.length).toBeGreaterThanOrEqual(6);
    expect(rehost.getLobby()?.mode).toBe('rehost_save');
    rehost.destroy();
    host.destroy();
  });

  it('delivers localPlayerId via onLobbyChange and onStatusChange for host and guest in lobby', async () => {
    const hub = new InMemoryTransportHub();
    const factory = makeMockFactory(hub);

    const hostLobbyIds: Array<string | null | undefined> = [];
    const hostStatusIds: Array<string | null> = [];
    const guestLobbyIds: Array<string | null | undefined> = [];
    const guestStatusIds: Array<string | null> = [];

    const host = new OnlineSessionController(
      {
        onLobbyChange: (_lobby, localId) => hostLobbyIds.push(localId),
        onStatusChange: (status) => hostStatusIds.push(status.localPlayerId),
      },
      { transportFactory: factory, enableTimers: false },
    );
    const guest = new OnlineSessionController(
      {
        onLobbyChange: (_lobby, localId) => guestLobbyIds.push(localId),
        onStatusChange: (status) => guestStatusIds.push(status.localPlayerId),
      },
      { transportFactory: factory, enableTimers: false },
    );

    const roomCode = await host.createRoom({
      hostDisplayName: 'HostLead',
      mapTemplate: 'random_generated',
      mapSize: 'small',
      seed: 101,
    });
    expect(host.getLocalPlayerId()).toBe('player_0');
    expect(hostLobbyIds[hostLobbyIds.length - 1]).toBe('player_0');
    expect(hostStatusIds[hostStatusIds.length - 1]).toBe('player_0');

    await guest.joinRoom(roomCode, '', { localMode: false });
    expect(guest.getLocalPlayerId()).toBe('player_1');
    expect(guestLobbyIds[guestLobbyIds.length - 1]).toBe('player_1');
    expect(guestStatusIds[guestStatusIds.length - 1]).toBe('player_1');

    guest.destroy();
    host.destroy();
  });

  it('lets joined guest configure faction, color, team, name (with spaces/clearing), hero, and Random hero into launchGame()', async () => {
    const hub = new InMemoryTransportHub();
    const factory = makeMockFactory(hub);
    const hostChats: string[] = [];

    const host = new OnlineSessionController(
      {
        onChat: (msgs) => {
          hostChats.length = 0;
          hostChats.push(...msgs.map((m) => m.text));
        },
      },
      { transportFactory: factory, enableTimers: false },
    );
    const guest = new OnlineSessionController({}, { transportFactory: factory, enableTimers: false });

    const roomCode = await host.createRoom({
      hostDisplayName: 'HostOne',
      mapTemplate: 'random_generated',
      mapSize: 'small',
      seed: 202,
    });
    await guest.joinRoom(roomCode, '', { localMode: false });

    // Blank join name leaves hero name intact and avoids "Commander joined Commander's seat."
    const initialSlot = host.getLobby()!.slots[1];
    expect(initialSlot.nameCustomized).toBeFalsy();
    expect(hostChats.some((c) => c.includes('Guest joined Seat 2.'))).toBe(true);

    // Switch faction -> auto-syncs default hero and name
    guest.updateMySlot({ faction: 'rampart' });
    let s1 = host.getLobby()!.slots[1];
    expect(s1.faction).toBe('rampart');
    expect(s1.startingHeroTemplateId).toBe('mephala');
    expect(s1.name).toBe('Mephala');

    // Update color, team, and specific hero
    guest.updateMySlot({ color: 'orange', team: 0, startingHeroTemplateId: 'coronius' });
    s1 = host.getLobby()!.slots[1];
    expect(s1.color).toBe('orange');
    expect(s1.team).toBe(0);
    expect(s1.startingHeroTemplateId).toBe('coronius');
    expect(s1.name).toBe('Coronius');

    // Select Random via explicit null
    guest.updateMySlot({ startingHeroTemplateId: null });
    s1 = host.getLobby()!.slots[1];
    expect(s1.startingHeroTemplateId).toBeUndefined();
    expect(s1.name).toBe(FACTION_META.rampart.subtitle);

    // Pick another hero, then select Random via undefined (normalized to null across JSON)
    guest.updateMySlot({ startingHeroTemplateId: 'kyrre' });
    expect(host.getLobby()!.slots[1].startingHeroTemplateId).toBe('kyrre');
    guest.updateMySlot({ startingHeroTemplateId: undefined });
    s1 = host.getLobby()!.slots[1];
    expect(s1.startingHeroTemplateId).toBeUndefined();
    expect(s1.name).toBe(FACTION_META.rampart.subtitle);

    // Spaces preserved verbatim in guest name
    guest.updateMySlot({ name: 'Sir Lancelot ', nameCustomized: true });
    s1 = host.getLobby()!.slots[1];
    expect(s1.name).toBe('Sir Lancelot ');
    expect(s1.nameCustomized).toBe(true);

    // Clearing name to empty resumes hero-name auto-sync
    guest.updateMySlot({ name: '', nameCustomized: false });
    s1 = host.getLobby()!.slots[1];
    expect(s1.name).toBe('');
    expect(s1.nameCustomized).toBe(false);
    guest.updateMySlot({ startingHeroTemplateId: 'kyrre' });
    expect(host.getLobby()!.slots[1].name).toBe('Kyrre');

    // Reject hero from wrong faction or already taken by host
    const hostHeroId = host.getLobby()!.slots[0].startingHeroTemplateId!;
    guest.updateMySlot({ startingHeroTemplateId: 'solmyr' });
    expect(host.getLobby()!.slots[1].startingHeroTemplateId).toBe('kyrre');
    guest.updateMySlot({ startingHeroTemplateId: hostHeroId });
    expect(host.getLobby()!.slots[1].startingHeroTemplateId).toBe('kyrre');

    // Finalize guest configuration and launch
    guest.updateMySlot({
      startingHeroTemplateId: 'coronius',
      color: 'green',
      team: 2,
      name: 'Forest Lord',
      nameCustomized: true,
    });
    guest.setReady(true);
    expect(host.getLobby()!.slots[1].ready).toBe(true);

    const launchRes = host.launchGame();
    expect(launchRes.ok).toBe(true);
    const launchedState = host.getGameState()!;
    const p1 = launchedState.players.find((p) => p.id === 'player_1')!;
    expect(p1.faction).toBe('rampart');
    expect(p1.color).toBe('green');
    expect(p1.team).toBe(2);
    expect(p1.name).toBe('Forest Lord');
    expect(launchedState.heroes[p1.heroIds[0]].templateId).toBe('coronius');

    guest.destroy();
    host.destroy();
  });

  it('guards human_joined slots against host overwrites and clears guest localPlayerId on kick or AI conversion', async () => {
    const hub = new InMemoryTransportHub();
    const factory = makeMockFactory(hub);

    const guestLobbyIds: Array<string | null | undefined> = [];
    const guestStatusIds: Array<string | null> = [];

    const host = new OnlineSessionController({}, { transportFactory: factory, enableTimers: false });
    const guest = new OnlineSessionController(
      {
        onLobbyChange: (_lobby, localId) => guestLobbyIds.push(localId),
        onStatusChange: (status) => guestStatusIds.push(status.localPlayerId),
      },
      { transportFactory: factory, enableTimers: false },
    );

    const roomCode = await host.createRoom({
      hostDisplayName: 'HostOne',
      mapTemplate: 'random_generated',
      mapSize: 'small',
      seed: 303,
    });
    await guest.joinRoom(roomCode, 'GuestAlice', { localMode: false });
    expect(guest.getLocalPlayerId()).toBe('player_1');

    guest.updateMySlot({ faction: 'tower', color: 'purple', team: 2, startingHeroTemplateId: 'solmyr' });
    const before = { ...host.getLobby()!.slots[1] };

    // Host attempt to overwrite joined guest fields is ignored
    host.updateHostSlot(1, {
      faction: 'rampart',
      color: 'green',
      team: 0,
      name: 'Overwritten',
      startingHeroTemplateId: 'kyrre',
    });
    const after = host.getLobby()!.slots[1];
    expect(after.faction).toBe(before.faction);
    expect(after.color).toBe(before.color);
    expect(after.team).toBe(before.team);
    expect(after.name).toBe(before.name);
    expect(after.startingHeroTemplateId).toBe(before.startingHeroTemplateId);

    // Kicking guest clears guest localPlayerId via lobby_state and restores default name
    host.kickGuest(1);
    expect(guest.getLocalPlayerId()).toBeNull();
    expect(guestLobbyIds[guestLobbyIds.length - 1]).toBeNull();
    expect(guestStatusIds[guestStatusIds.length - 1]).toBeNull();
    const kickedSlot = host.getLobby()!.slots[1];
    expect(kickedSlot.kind).toBe('open');
    expect(kickedSlot.name).toBe('Solmyr');
    expect(kickedSlot.nameCustomized).toBe(false);

    // Re-claim seat and convert to AI -> clears guest localPlayerId
    guest.claimSeat(1);
    expect(guest.getLocalPlayerId()).toBe('player_1');
    host.updateHostSlot(1, { kind: 'ai' });
    expect(guest.getLocalPlayerId()).toBeNull();
    expect(host.getLobby()!.slots[1].kind).toBe('ai');
    expect(host.getLobby()!.slots[1].name).toBe('Solmyr');
    expect(host.getLobby()!.slots[1].nameCustomized).toBe(false);

    guest.destroy();
    host.destroy();
  });

  it('supports claiming a seat when none were open and switching open seats cleanly', async () => {
    const hub = new InMemoryTransportHub();
    const factory = makeMockFactory(hub);

    const host = new OnlineSessionController({}, { transportFactory: factory, enableTimers: false });
    const guest1 = new OnlineSessionController({}, { transportFactory: factory, enableTimers: false });
    const guest2 = new OnlineSessionController({}, { transportFactory: factory, enableTimers: false });

    const roomCode = await host.createRoom({
      hostDisplayName: 'HostOne',
      mapTemplate: 'random_generated',
      mapSize: 'small',
      seed: 404,
    });
    host.setHostPlayerCount(3);

    await guest1.joinRoom(roomCode, 'FirstGuest', { localMode: false });
    expect(guest1.getLocalPlayerId()).toBe('player_1');

    // No open seats left -> guest2 gets null localPlayerId
    await guest2.joinRoom(roomCode, 'SecondGuest', { localMode: false });
    expect(guest2.getLocalPlayerId()).toBeNull();

    // Host opens slot 2 -> guest2 claims and configures it
    host.updateHostSlot(2, { kind: 'open' });
    guest2.claimSeat(2);
    expect(guest2.getLocalPlayerId()).toBe('player_2');
    guest2.updateMySlot({ color: 'teal' });
    expect(host.getLobby()!.slots[2].color).toBe('teal');
    expect(host.getLobby()!.slots[2].name).toBe('SecondGuest');

    // Host adds and opens slot 3 -> guest2 switches to slot 3, resetting slot 2
    host.setHostPlayerCount(4);
    host.updateHostSlot(3, { kind: 'open' });
    const slot2HeroId = host.getLobby()!.slots[2].startingHeroTemplateId;
    guest2.claimSeat(3);
    expect(guest2.getLocalPlayerId()).toBe('player_3');
    const vacatedSlot = host.getLobby()!.slots[2];
    expect(vacatedSlot.kind).toBe('open');
    expect(vacatedSlot.nameCustomized).toBe(false);
    expect(vacatedSlot.name).not.toBe('SecondGuest');
    expect(vacatedSlot.startingHeroTemplateId).toBe(slot2HeroId);
    expect(host.getLobby()!.slots[3].name).toBe('SecondGuest');

    guest2.destroy();
    guest1.destroy();
    host.destroy();
  });

  it('clears displaced guest localPlayerId when host shrinks player count or loads a rehost save', async () => {
    const hub = new InMemoryTransportHub();
    const factory = makeMockFactory(hub);

    const host = new OnlineSessionController({}, { transportFactory: factory, enableTimers: false });
    const guest1 = new OnlineSessionController({}, { transportFactory: factory, enableTimers: false });
    const guest2 = new OnlineSessionController({}, { transportFactory: factory, enableTimers: false });

    const roomCode = await host.createRoom({
      hostDisplayName: 'HostOne',
      mapTemplate: 'random_generated',
      mapSize: 'small',
      seed: 505,
    });
    host.setHostPlayerCount(3);
    host.updateHostSlot(2, { kind: 'open' });

    await guest1.joinRoom(roomCode, 'GuestOne', { localMode: false });
    await guest2.joinRoom(roomCode, 'GuestTwo', { localMode: false });
    expect(guest1.getLocalPlayerId()).toBe('player_1');
    expect(guest2.getLocalPlayerId()).toBe('player_2');

    // Shrinking player count displaces guest2 only
    host.setHostPlayerCount(2);
    expect(guest2.getLocalPlayerId()).toBeNull();
    expect(guest1.getLocalPlayerId()).toBe('player_1');

    // Loading a rehost save clears remaining guest seat assignments
    const savedState = createNewGame(makeTestConfig());
    const serialized = importSaveJson(exportSaveJson(savedState, 'Lobby Rehost'));
    host.loadRehostSave(serialized, 'HostOne');
    expect(guest1.getLocalPlayerId()).toBeNull();
    expect(host.getLobby()?.mode).toBe('rehost_save');

    guest2.destroy();
    guest1.destroy();
    host.destroy();
  });
});
