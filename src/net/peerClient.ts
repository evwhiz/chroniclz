// =============================================================================
// Zero-Dependency P2P Transports:
//   1. PeerJsWebRtcTransport — standard PeerJS WebSocket signaling + WebRTC
//      RTCDataChannel (zero npm deps, works on static GitHub Pages)
//   2. LocalBroadcastTransport — BroadcastChannel for instant 2-tab testing
//      in the same browser with zero network connectivity
// =============================================================================

import type { OnlinePeerServerConfig } from '../core';
import { ChunkReassembler, DEFAULT_PEER_SERVER, chunkPayload } from './protocol';

export type SignalingState = 'idle' | 'connecting' | 'open' | 'closed' | 'error';

export interface P2PTransport {
  open(peerId: string): Promise<string>;
  connect(remotePeerId: string): Promise<void>;
  send(remotePeerId: string, payload: string): boolean;
  closePeer(remotePeerId: string): void;
  destroy(): void;
  onPeerConnected?: (remotePeerId: string) => void;
  onPeerDisconnected?: (remotePeerId: string) => void;
  onMessage?: (remotePeerId: string, payload: string) => void;
  onError?: (message: string) => void;
  onSignalingStateChange?: (state: SignalingState) => void;
}

const RTC_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

function randomToken(len = 12): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function buildPeerJsWsUrl(cfg: OnlinePeerServerConfig, peerId: string, token: string): string {
  const proto = cfg.secure ? 'wss' : 'ws';
  const rawPath = cfg.path.trim() || '/';
  const normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const pathWithSlash = normalizedPath.endsWith('/') ? normalizedPath : `${normalizedPath}/`;
  const defaultPort = cfg.secure ? 443 : 80;
  const portPart = cfg.port && cfg.port !== defaultPort ? `:${cfg.port}` : '';
  return `${proto}://${cfg.host}${portPart}${pathWithSlash}peerjs?key=${encodeURIComponent(cfg.key || 'peerjs')}&id=${encodeURIComponent(peerId)}&token=${encodeURIComponent(token)}`;
}

interface PeerConnectionEntry {
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  connectionId: string;
  remoteDescSet: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  reassembler: ChunkReassembler;
  openWaiters: Array<{ resolve: () => void; reject: (err: Error) => void }>;
  connectedNotified: boolean;
  closed: boolean;
}

interface PeerJsSignalMessage {
  type: string;
  src?: string;
  dst?: string;
  payload?: {
    type?: string;
    msg?: string;
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
    connectionId?: string;
    label?: string;
    serialization?: string;
    reliable?: boolean;
  };
}

export class PeerJsWebRtcTransport implements P2PTransport {
  private readonly cfg: OnlinePeerServerConfig;
  private ws: WebSocket | null = null;
  private peerId = '';
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private readonly peers = new Map<string, PeerConnectionEntry>();
  private msgSeq = 0;
  private destroyed = false;

  public onPeerConnected?: (remotePeerId: string) => void;
  public onPeerDisconnected?: (remotePeerId: string) => void;
  public onMessage?: (remotePeerId: string, payload: string) => void;
  public onError?: (message: string) => void;
  public onSignalingStateChange?: (state: SignalingState) => void;

  constructor(config?: Partial<OnlinePeerServerConfig>) {
    this.cfg = { ...DEFAULT_PEER_SERVER, ...config };
  }

  public open(peerId: string): Promise<string> {
    if (this.destroyed) {
      return Promise.reject(new Error('Transport destroyed.'));
    }
    this.peerId = peerId;
    const token = randomToken(16);
    const url = buildPeerJsWsUrl(this.cfg, peerId, token);
    this.onSignalingStateChange?.('connecting');

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      const fail = (msg: string) => {
        if (!settled) {
          settled = true;
          this.onSignalingStateChange?.('error');
          reject(new Error(msg));
        }
      };

      const timeout = setTimeout(() => {
        fail('Timed out connecting to signaling server.');
      }, 12000);

      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch (err) {
        clearTimeout(timeout);
        fail(err instanceof Error ? err.message : 'Unable to open WebSocket.');
        return;
      }
      this.ws = ws;

      ws.onopen = () => {
        // Wait for PeerJS OPEN confirmation frame
      };

      ws.onmessage = (evt) => {
        if (typeof evt.data !== 'string') return;
        let msg: PeerJsSignalMessage;
        try {
          msg = JSON.parse(evt.data) as PeerJsSignalMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'OPEN': {
            clearTimeout(timeout);
            settled = true;
            this.onSignalingStateChange?.('open');
            this.startHeartbeat();
            resolve(peerId);
            break;
          }
          case 'ID-TAKEN': {
            clearTimeout(timeout);
            fail('Room code is already in use. Please try creating a fresh room.');
            break;
          }
          case 'ERROR': {
            const detail = msg.payload?.msg ?? 'Signaling server error.';
            if (!settled) {
              clearTimeout(timeout);
              fail(detail);
            } else {
              this.onError?.(detail);
            }
            break;
          }
          case 'EXPIRE': {
            this.onError?.('Could not reach the remote peer (room code not found or expired).');
            if (msg.src) this.closePeer(msg.src);
            break;
          }
          case 'LEAVE': {
            if (msg.src) this.closePeer(msg.src);
            break;
          }
          case 'OFFER': {
            if (msg.src && msg.payload?.sdp) {
              void this.handleIncomingOffer(
                msg.src,
                msg.payload.sdp,
                msg.payload.connectionId ?? `dc_${randomToken(8)}`,
              );
            }
            break;
          }
          case 'ANSWER': {
            if (msg.src && msg.payload?.sdp) {
              void this.handleIncomingAnswer(msg.src, msg.payload.sdp);
            }
            break;
          }
          case 'CANDIDATE': {
            if (msg.src && msg.payload?.candidate) {
              void this.handleIncomingCandidate(msg.src, msg.payload.candidate);
            }
            break;
          }
          case 'HEARTBEAT':
            break;
          default:
            break;
        }
      };

      ws.onerror = () => {
        if (!settled) {
          clearTimeout(timeout);
          fail('Unable to reach PeerJS signaling server. Check your internet connection or try Local Test Mode.');
        } else if (!this.destroyed) {
          this.onSignalingStateChange?.('error');
        }
      };

      ws.onclose = () => {
        this.stopHeartbeat();
        if (!settled) {
          clearTimeout(timeout);
          fail('Signaling connection closed before opening.');
        } else if (!this.destroyed) {
          this.onSignalingStateChange?.('closed');
        }
      };
    });
  }

  public connect(remotePeerId: string): Promise<void> {
    if (this.destroyed) {
      return Promise.reject(new Error('Transport destroyed.'));
    }
    const existing = this.peers.get(remotePeerId);
    if (existing && existing.dc?.readyState === 'open') {
      return Promise.resolve();
    }
    if (existing) {
      this.closePeer(remotePeerId);
    }

    const connectionId = `dc_${randomToken(10)}`;
    const entry = this.createPeerEntry(remotePeerId, connectionId);
    const dc = entry.pc.createDataChannel('chroniclz-data', { ordered: true });
    this.attachDataChannel(remotePeerId, entry, dc);

    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        entry.openWaiters = entry.openWaiters.filter((w) => w.reject !== wrappedReject);
        this.closePeer(remotePeerId);
        reject(new Error('Timed out connecting to Host. Verify the room code and try again.'));
      }, 15000);

      const wrappedResolve = () => {
        clearTimeout(timeout);
        resolve();
      };
      const wrappedReject = (err: Error) => {
        clearTimeout(timeout);
        reject(err);
      };
      entry.openWaiters.push({ resolve: wrappedResolve, reject: wrappedReject });

      void entry.pc
        .createOffer()
        .then((offer) => entry.pc.setLocalDescription(offer).then(() => offer))
        .then((offer) => {
          this.sendSignal({
            type: 'OFFER',
            dst: remotePeerId,
            payload: {
              sdp: offer,
              type: 'data',
              connectionId,
              label: 'chroniclz-data',
              serialization: 'raw',
              reliable: true,
            },
          });
        })
        .catch((err) => {
          wrappedReject(err instanceof Error ? err : new Error('WebRTC offer failed.'));
        });
    });
  }

  public send(remotePeerId: string, payload: string): boolean {
    const entry = this.peers.get(remotePeerId);
    if (!entry || !entry.dc || entry.dc.readyState !== 'open') return false;
    const msgId = `m${++this.msgSeq}_${this.peerId.slice(-4)}`;
    const chunks = chunkPayload(msgId, payload);
    try {
      for (const part of chunks) {
        entry.dc.send(part);
      }
      return true;
    } catch {
      return false;
    }
  }

  public closePeer(remotePeerId: string): void {
    const entry = this.peers.get(remotePeerId);
    if (!entry || entry.closed) return;
    entry.closed = true;
    this.peers.delete(remotePeerId);

    for (const waiter of entry.openWaiters) {
      waiter.reject(new Error('Connection closed.'));
    }
    entry.openWaiters = [];
    entry.reassembler.clear();
    try {
      entry.dc?.close();
    } catch {
      // ignore
    }
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
    if (entry.connectedNotified) {
      this.onPeerDisconnected?.(remotePeerId);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopHeartbeat();
    for (const id of Array.from(this.peers.keys())) {
      this.closePeer(id);
    }
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    this.ws = null;
    this.onSignalingStateChange?.('closed');
  }

  private createPeerEntry(remotePeerId: string, connectionId: string): PeerConnectionEntry {
    const pc = new RTCPeerConnection({ iceServers: RTC_ICE_SERVERS });
    const entry: PeerConnectionEntry = {
      pc,
      dc: null,
      connectionId,
      remoteDescSet: false,
      pendingCandidates: [],
      reassembler: new ChunkReassembler(),
      openWaiters: [],
      connectedNotified: false,
      closed: false,
    };
    this.peers.set(remotePeerId, entry);

    pc.onicecandidate = (evt) => {
      if (evt.candidate) {
        this.sendSignal({
          type: 'CANDIDATE',
          dst: remotePeerId,
          payload: {
            candidate: evt.candidate.toJSON(),
            type: 'data',
            connectionId: entry.connectionId,
          },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeer(remotePeerId);
      }
    };

    pc.ondatachannel = (evt) => {
      this.attachDataChannel(remotePeerId, entry, evt.channel);
    };

    return entry;
  }

  private attachDataChannel(
    remotePeerId: string,
    entry: PeerConnectionEntry,
    dc: RTCDataChannel,
  ): void {
    entry.dc = dc;
    dc.onopen = () => {
      if (entry.closed) return;
      if (!entry.connectedNotified) {
        entry.connectedNotified = true;
        this.onPeerConnected?.(remotePeerId);
      }
      for (const waiter of entry.openWaiters) {
        waiter.resolve();
      }
      entry.openWaiters = [];
    };

    dc.onmessage = (evt) => {
      if (entry.closed || typeof evt.data !== 'string') return;
      const assembled = entry.reassembler.push(evt.data);
      if (assembled !== null) {
        this.onMessage?.(remotePeerId, assembled);
      }
    };

    dc.onclose = () => {
      this.closePeer(remotePeerId);
    };

    dc.onerror = () => {
      // Wait for close/state change to clean up
    };
  }

  private async handleIncomingOffer(
    remotePeerId: string,
    sdp: RTCSessionDescriptionInit,
    connectionId: string,
  ): Promise<void> {
    if (this.destroyed) return;
    if (this.peers.has(remotePeerId)) {
      this.closePeer(remotePeerId);
    }
    const entry = this.createPeerEntry(remotePeerId, connectionId);
    try {
      await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      entry.remoteDescSet = true;
      await this.flushCandidates(entry);
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      this.sendSignal({
        type: 'ANSWER',
        dst: remotePeerId,
        payload: {
          sdp: answer,
          type: 'data',
          connectionId,
        },
      });
    } catch (err) {
      this.onError?.(err instanceof Error ? err.message : 'Failed to accept WebRTC offer.');
      this.closePeer(remotePeerId);
    }
  }

  private async handleIncomingAnswer(
    remotePeerId: string,
    sdp: RTCSessionDescriptionInit,
  ): Promise<void> {
    const entry = this.peers.get(remotePeerId);
    if (!entry || entry.closed) return;
    try {
      await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      entry.remoteDescSet = true;
      await this.flushCandidates(entry);
    } catch (err) {
      this.onError?.(err instanceof Error ? err.message : 'Failed to apply WebRTC answer.');
      this.closePeer(remotePeerId);
    }
  }

  private async handleIncomingCandidate(
    remotePeerId: string,
    candidate: RTCIceCandidateInit,
  ): Promise<void> {
    const entry = this.peers.get(remotePeerId);
    if (!entry || entry.closed) return;
    if (!entry.remoteDescSet) {
      entry.pendingCandidates.push(candidate);
      return;
    }
    try {
      await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // ignore benign out-of-order candidates
    }
  }

  private async flushCandidates(entry: PeerConnectionEntry): Promise<void> {
    const queue = entry.pendingCandidates.splice(0, entry.pendingCandidates.length);
    for (const c of queue) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore
      }
    }
  }

  private sendSignal(payload: PeerJsSignalMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // ignore
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      this.sendSignal({ type: 'HEARTBEAT' });
    }, 20000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}

// -----------------------------------------------------------------------------
// Local Same-Browser BroadcastChannel Transport (Zero Network / Instant 2-Tab)
// -----------------------------------------------------------------------------

interface LocalFrame {
  kind: 'connect' | 'connect_ack' | 'data' | 'disconnect';
  src: string;
  dst: string;
  payload?: string;
}

export class LocalBroadcastTransport implements P2PTransport {
  private readonly channelName: string;
  private channel: BroadcastChannel | null = null;
  private peerId = '';
  private readonly connectedPeers = new Set<string>();
  private readonly pendingConnects = new Map<
    string,
    Array<{ resolve: () => void; reject: (err: Error) => void }>
  >();
  private destroyed = false;

  public onPeerConnected?: (remotePeerId: string) => void;
  public onPeerDisconnected?: (remotePeerId: string) => void;
  public onMessage?: (remotePeerId: string, payload: string) => void;
  public onError?: (message: string) => void;
  public onSignalingStateChange?: (state: SignalingState) => void;

  constructor(roomCode: string) {
    this.channelName = `chroniclz-local-p2p-${roomCode.toUpperCase()}`;
  }

  public async open(peerId: string): Promise<string> {
    if (typeof BroadcastChannel === 'undefined') {
      throw new Error('BroadcastChannel is not supported in this browser.');
    }
    this.peerId = peerId;
    this.channel = new BroadcastChannel(this.channelName);
    this.channel.onmessage = (evt) => {
      const frame = evt.data as LocalFrame;
      if (!frame || frame.dst !== this.peerId) return;
      switch (frame.kind) {
        case 'connect': {
          this.channel?.postMessage({
            kind: 'connect_ack',
            src: this.peerId,
            dst: frame.src,
          } satisfies LocalFrame);
          if (!this.connectedPeers.has(frame.src)) {
            this.connectedPeers.add(frame.src);
            this.onPeerConnected?.(frame.src);
          }
          break;
        }
        case 'connect_ack': {
          if (!this.connectedPeers.has(frame.src)) {
            this.connectedPeers.add(frame.src);
            this.onPeerConnected?.(frame.src);
          }
          const waiters = this.pendingConnects.get(frame.src) ?? [];
          this.pendingConnects.delete(frame.src);
          for (const w of waiters) w.resolve();
          break;
        }
        case 'data': {
          if (typeof frame.payload === 'string') {
            this.onMessage?.(frame.src, frame.payload);
          }
          break;
        }
        case 'disconnect': {
          if (this.connectedPeers.delete(frame.src)) {
            this.onPeerDisconnected?.(frame.src);
          }
          break;
        }
      }
    };
    this.onSignalingStateChange?.('open');
    return peerId;
  }

  public connect(remotePeerId: string): Promise<void> {
    if (this.destroyed || !this.channel) {
      return Promise.reject(new Error('Local transport is not open.'));
    }
    if (this.connectedPeers.has(remotePeerId)) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        const list = this.pendingConnects.get(remotePeerId) ?? [];
        this.pendingConnects.set(
          remotePeerId,
          list.filter((w) => w.reject !== wrappedReject),
        );
        reject(new Error('No open tab found hosting that LOCAL room code.'));
      }, 5000);

      const wrappedResolve = () => {
        clearTimeout(timeout);
        resolve();
      };
      const wrappedReject = (err: Error) => {
        clearTimeout(timeout);
        reject(err);
      };

      const list = this.pendingConnects.get(remotePeerId) ?? [];
      list.push({ resolve: wrappedResolve, reject: wrappedReject });
      this.pendingConnects.set(remotePeerId, list);

      this.channel?.postMessage({
        kind: 'connect',
        src: this.peerId,
        dst: remotePeerId,
      } satisfies LocalFrame);
    });
  }

  public send(remotePeerId: string, payload: string): boolean {
    if (!this.channel || !this.connectedPeers.has(remotePeerId)) return false;
    try {
      this.channel.postMessage({
        kind: 'data',
        src: this.peerId,
        dst: remotePeerId,
        payload,
      } satisfies LocalFrame);
      return true;
    } catch {
      return false;
    }
  }

  public closePeer(remotePeerId: string): void {
    if (this.connectedPeers.delete(remotePeerId)) {
      try {
        this.channel?.postMessage({
          kind: 'disconnect',
          src: this.peerId,
          dst: remotePeerId,
        } satisfies LocalFrame);
      } catch {
        // ignore
      }
      this.onPeerDisconnected?.(remotePeerId);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const remote of Array.from(this.connectedPeers)) {
      try {
        this.channel?.postMessage({
          kind: 'disconnect',
          src: this.peerId,
          dst: remote,
        } satisfies LocalFrame);
      } catch {
        // ignore
      }
    }
    this.connectedPeers.clear();
    for (const waiters of this.pendingConnects.values()) {
      for (const w of waiters) w.reject(new Error('Transport destroyed.'));
    }
    this.pendingConnects.clear();
    this.channel?.close();
    this.channel = null;
    this.onSignalingStateChange?.('closed');
  }
}
