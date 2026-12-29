import React, { useEffect, useRef, useState } from 'react';
import { Clock, Copy, MessageSquare, Send } from 'lucide-react';
import {
  IconAlert,
  IconCloseRune,
  IconCrossedSwords,
  IconShield,
  IconUsers,
} from './FantasyIcons';
import {
  getFactionMeta,
  PLAYER_COLOR_HEX,
  type ChatMessage,
  type PlayerState,
  type RemoteCombatSummary,
} from '../core';
import { buildInviteUrl } from '../net/protocol';
import { RichTooltip } from './RichTooltip';

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

// -----------------------------------------------------------------------------
// 1. Turn Timer Pill (shared by Adventure HUD, Combat Overlay, etc.)
// -----------------------------------------------------------------------------

export interface TurnTimerPillProps {
  secondsRemaining: number;
  label?: string;
}

export const TurnTimerPill: React.FC<TurnTimerPillProps> = ({
  secondsRemaining,
  label,
}) => {
  const urgent = secondsRemaining <= 10;
  const warning = secondsRemaining <= 30 && !urgent;
  const color = urgent ? '#f87171' : warning ? '#fbbf24' : 'var(--gold-bright)';
  const bg = urgent
    ? 'rgba(185, 28, 28, 0.34)'
    : warning
      ? 'rgba(180, 83, 9, 0.28)'
      : 'rgba(212, 175, 55, 0.14)';

  return (
    <RichTooltip content={label ?? 'Per-turn countdown timer (ends turn or defends on timeout)'}>
      <div
        className={urgent ? 'mp-timer-pill urgent' : 'mp-timer-pill'}
        style={{
          borderColor: urgent ? '#ef4444' : warning ? '#f59e0b' : 'rgba(212, 175, 55, 0.38)',
          background: bg,
          color,
        }}
      >
        <Clock size={12} />
        <span>{formatTimer(secondsRemaining)}</span>
      </div>
    </RichTooltip>
  );
};

// -----------------------------------------------------------------------------
// 2. Online Room & Chat Top Bar Pill
// -----------------------------------------------------------------------------

export interface OnlineTopPillProps {
  roomCode: string;
  role: 'host' | 'guest';
  connectedCount: number;
  unreadChatCount: number;
  chatOpen: boolean;
  onToggleChat: () => void;
}

export const OnlineTopPill: React.FC<OnlineTopPillProps> = ({
  roomCode,
  role,
  connectedCount,
  unreadChatCount,
  chatOpen,
  onToggleChat,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    const url = buildInviteUrl(roomCode);
    void navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
      <RichTooltip content={copied ? 'Invite link copied!' : `Online ${role === 'host' ? 'Host' : 'Guest'} — click to copy invite link`}>
        <button
          type="button"
          className="hud-icon-btn"
          style={{
            height: 28,
            padding: '0 8px',
            fontSize: '0.7rem',
            gap: 5,
            borderColor: 'rgba(56, 189, 248, 0.45)',
            color: '#bae6fd',
          }}
          onClick={handleCopy}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: '#22c55e',
              boxShadow: '0 0 6px rgba(34, 197, 94, 0.85)',
            }}
          />
          <span style={{ fontWeight: 700, letterSpacing: '0.04em' }}>
            {copied ? 'Copied!' : roomCode}
          </span>
          <Copy size={11} />
          <span style={{ color: 'var(--text-secondary)' }}>({connectedCount})</span>
        </button>
      </RichTooltip>

      <RichTooltip content="Toggle In-Match Chat">
        <button
          type="button"
          className={`hud-icon-btn ${chatOpen ? 'active' : ''}`}
          style={{ height: 28, padding: '0 8px', position: 'relative' }}
          onClick={onToggleChat}
        >
          <MessageSquare size={13} />
          {unreadChatCount > 0 && !chatOpen && (
            <span
              style={{
                position: 'absolute',
                top: -4,
                right: -4,
                minWidth: 15,
                height: 15,
                borderRadius: 999,
                padding: '0 4px',
                fontSize: '0.6rem',
                fontWeight: 700,
                background: '#ef4444',
                color: '#fff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {unreadChatCount > 9 ? '9+' : unreadChatCount}
            </span>
          )}
        </button>
      </RichTooltip>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 3. Waiting / Remote Combat Status Banner
// -----------------------------------------------------------------------------

export interface OnlineTurnBannerProps {
  activePlayer: PlayerState;
  remoteCombat: RemoteCombatSummary | null;
}

export const OnlineTurnBanner: React.FC<OnlineTurnBannerProps> = ({
  activePlayer,
  remoteCombat,
}) => {
  const colorInfo = PLAYER_COLOR_HEX[activePlayer.color];
  return (
    <div
      className="hud-glass-strong"
      style={{
        position: 'fixed',
        top: 62,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 28,
        padding: '7px 16px',
        borderRadius: 999,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        borderColor: `${colorInfo.primary}99`,
        pointerEvents: 'none',
        fontSize: '0.78rem',
        boxShadow: '0 10px 26px rgba(0, 0, 0, 0.65)',
      }}
    >
      <span
        style={{
          width: 9,
          height: 9,
          borderRadius: '50%',
          background: colorInfo.primary,
          boxShadow: `0 0 9px ${colorInfo.primary}`,
        }}
      />
      <span>
        Waiting for{' '}
        <strong style={{ color: colorInfo.light }}>{activePlayer.name}</strong> (
        {getFactionMeta(activePlayer.faction).name})…
      </span>
      {remoteCombat && (
        <span
          className="pill-badge"
          style={{
            background: 'rgba(239, 68, 68, 0.22)',
            color: '#fecaca',
            border: '1px solid rgba(239, 68, 68, 0.45)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
          }}
        >
          <IconCrossedSwords size={11} />
          Battle R{remoteCombat.round}: {remoteCombat.attackerName} vs{' '}
          {remoteCombat.defenderName}
        </span>
      )}
    </div>
  );
};

// -----------------------------------------------------------------------------
// 4. Slide-Out Match Chat Drawer
// -----------------------------------------------------------------------------

export interface MatchChatDrawerProps {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  onClose: () => void;
}

export const MatchChatDrawer: React.FC<MatchChatDrawerProps> = ({
  messages,
  onSend,
  onClose,
}) => {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onSend(clean);
    setDraft('');
  };

  return (
    <div
      className="hud-glass-strong mp-chat-drawer"
      onPointerEnter={(e) => e.stopPropagation()}
    >
      <div className="mp-chat-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <MessageSquare size={14} color="#f7dc84" />
          <strong className="font-display" style={{ fontSize: '0.82rem' }}>
            Match Chat
          </strong>
        </span>
        <button
          type="button"
          className="hud-icon-btn"
          style={{ width: 24, height: 24, padding: 0 }}
          onClick={onClose}
        >
          <IconCloseRune size={12} />
        </button>
      </div>
      <div className="mp-chat-messages">
        {messages.length === 0 ? (
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', textAlign: 'center', padding: 12 }}>
            No messages yet. Say hello!
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              style={{
                fontSize: '0.75rem',
                lineHeight: 1.35,
                color: m.system ? '#fde68a' : 'var(--text-parchment)',
                fontStyle: m.system ? 'italic' : 'normal',
              }}
            >
              {!m.system && (
                <strong
                  style={{
                    color: m.senderColor
                      ? PLAYER_COLOR_HEX[m.senderColor].light
                      : 'var(--gold-bright)',
                    marginRight: 5,
                  }}
                >
                  {m.senderName}:
                </strong>
              )}
              <span>{m.text}</span>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>
      <form onSubmit={submit} style={{ display: 'flex', gap: 5, padding: 8, borderTop: '1px solid rgba(212,175,55,0.2)' }}>
        <input
          type="text"
          className="homm-input"
          style={{ flex: 1, padding: '5px 8px', fontSize: '0.75rem' }}
          placeholder="Message…"
          maxLength={280}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="homm-btn homm-btn-primary" style={{ padding: '5px 10px' }}>
          <Send size={13} />
        </button>
      </form>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 5. Online Disconnect / Rejoin Overlay (Host & Guest variants)
// -----------------------------------------------------------------------------

export interface OnlineDisconnectOverlayProps {
  role: 'host' | 'guest';
  roomCode: string;
  disconnectedPlayerName?: string;
  isBlockingTurn?: boolean;
  onRetryReconnect?: () => void;
  onHandSeatToAi?: () => void;
  onSaveAndExit?: () => void;
  onLeaveMatch?: () => void;
}

export const OnlineDisconnectOverlay: React.FC<OnlineDisconnectOverlayProps> = ({
  role,
  roomCode,
  disconnectedPlayerName,
  isBlockingTurn = false,
  onRetryReconnect,
  onHandSeatToAi,
  onSaveAndExit,
  onLeaveMatch,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyRejoin = () => {
    void navigator.clipboard?.writeText(buildInviteUrl(roomCode)).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (role === 'host' && !isBlockingTurn) {
    return (
      <div
        className="hud-glass-strong"
        style={{
          position: 'fixed',
          top: 108,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 55,
          padding: '8px 14px',
          borderRadius: 10,
          borderColor: 'rgba(245, 158, 11, 0.7)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: '0.76rem',
        }}
      >
        <IconAlert size={14} color="#fbbf24" />
        <span>
          <strong>{disconnectedPlayerName ?? 'A player'}</strong> disconnected (seat reserved).
        </span>
        <button type="button" className="hud-icon-btn" style={{ height: 24, fontSize: '0.7rem' }} onClick={handleCopyRejoin}>
          <Copy size={11} />
          {copied ? 'Copied!' : 'Rejoin Link'}
        </button>
        {onHandSeatToAi && (
          <button type="button" className="hud-icon-btn" style={{ height: 24, fontSize: '0.7rem' }} onClick={onHandSeatToAi}>
            Hand to AI
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="homm-modal-backdrop" style={{ background: 'rgba(5, 6, 12, 0.88)', zIndex: 90 }}>
      <div
        className="homm-modal-window hud-glass-strong"
        style={{ width: 420, maxWidth: '92vw', textAlign: 'center', borderColor: '#f59e0b' }}
      >
        <div
          className="homm-modal-body"
          style={{
            padding: '24px 22px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <IconAlert size={28} color="#fbbf24" />
          <h2 style={{ fontSize: '1.15rem' }}>
            {role === 'host'
              ? `${disconnectedPlayerName ?? 'Player'} Disconnected`
              : 'Connection Lost'}
          </h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.45 }}>
            {role === 'host'
              ? 'Their seat is reserved so they can rejoin instantly using the room code or invite link.'
              : 'Reconnecting to the Host automatically. Your seat is reserved on the Host.'}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', marginTop: 6 }}>
            {role === 'host' ? (
              <>
                <button type="button" className="homm-btn homm-btn-primary" onClick={handleCopyRejoin}>
                  <Copy size={14} />
                  {copied ? 'Rejoin Link Copied!' : `Copy Rejoin Link (${roomCode})`}
                </button>
                {onHandSeatToAi && (
                  <button type="button" className="homm-btn" onClick={onHandSeatToAi}>
                    <IconUsers size={14} />
                    Hand Seat to AI
                  </button>
                )}
                {onSaveAndExit && (
                  <button type="button" className="homm-btn" onClick={onSaveAndExit}>
                    Save &amp; Exit to Menu
                  </button>
                )}
              </>
            ) : (
              <>
                {onRetryReconnect && (
                  <button type="button" className="homm-btn homm-btn-primary" onClick={onRetryReconnect}>
                    Retry Reconnect
                  </button>
                )}
                {onLeaveMatch && (
                  <button type="button" className="homm-btn" onClick={onLeaveMatch}>
                    Leave Match
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// 6. Opaque Hotseat AI Turn Privacy Curtain (conceals Player 1's map!)
// -----------------------------------------------------------------------------

export interface AiPrivacyCurtainProps {
  player: PlayerState;
  actionText?: string;
}

export const AiPrivacyCurtain: React.FC<AiPrivacyCurtainProps> = ({
  player,
  actionText,
}) => {
  const colorInfo = PLAYER_COLOR_HEX[player.color];
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#05060c',
        zIndex: 72,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        className="hud-glass-strong"
        style={{
          width: 400,
          maxWidth: '92vw',
          borderRadius: 14,
          padding: '28px 24px',
          textAlign: 'center',
          borderColor: `${colorInfo.primary}88`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <IconShield size={28} color={colorInfo.light} />
        <div
          style={{
            fontSize: '0.72rem',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'var(--text-secondary)',
          }}
        >
          Hotseat Privacy Curtain
        </div>
        <h2 style={{ fontSize: '1.25rem', color: colorInfo.light }}>
          {player.name} (AI) is moving…
        </h2>
        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          {actionText ?? 'Actions visible to your faction will appear in your turn report.'}
        </div>
      </div>
    </div>
  );
};
