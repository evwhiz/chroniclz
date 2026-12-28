import { useEffect } from 'react';

export interface HotkeyHandlers {
  enabled: boolean;
  mode: 'menu' | 'adventure' | 'town' | 'combat' | 'modal';
  onEndTurn?: () => void;
  onNextAction?: () => void;
  onNextHero?: () => void;
  onPrevTown?: () => void;
  onNextTown?: () => void;
  onMoveHero?: () => void;
  onWait?: () => void;
  onDefend?: () => void;
  onSpellbook?: () => void;
  onToggleUnderground?: () => void;
  onToggleGrid?: () => void;
  onKingdomOverview?: () => void;
  onPuzzleMap?: () => void;
  onDigGrail?: () => void;
  onToggleAutoCombat?: () => void;
  onPause?: () => void;
  onSpaceAction?: () => void;
  onEscape?: () => void;
  onPanCamera?: (dx: number, dy: number) => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

/**
 * Authentic HoMM III keyboard shortcuts:
 * E: End Turn | N: Next Action | H: Next Hero | T: Next Town | M: Move Hero
 * W: Wait (Combat) | D: Defend (Combat) / Dig Grail (Adventure)
 * C: Spellbook | U: Surface/Underground | G: Map Grid | K: Kingdom Overview
 * V: Puzzle Map | Q: Auto-Combat | P: Pause | Space: Revisit/Confirm | Esc: Close/Pause
 * Arrows / WASD (Adventure): Pan Camera
 */
export function useHotkeys(handlers: HotkeyHandlers): void {
  const {
    enabled,
    mode,
    onEndTurn,
    onNextAction,
    onNextHero,
    onPrevTown,
    onNextTown,
    onMoveHero,
    onWait,
    onDefend,
    onSpellbook,
    onToggleUnderground,
    onToggleGrid,
    onKingdomOverview,
    onPuzzleMap,
    onDigGrail,
    onToggleAutoCombat,
    onPause,
    onSpaceAction,
    onEscape,
    onPanCamera,
  } = handlers;

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();

      if (key === 'escape') {
        e.preventDefault();
        onEscape?.();
        return;
      }

      if (mode === 'modal') {
        if (key === 'p' && onPause) {
          e.preventDefault();
          onPause();
        }
        return;
      }

      if (mode === 'menu') {
        return;
      }

      if (mode === 'combat') {
        switch (key) {
          case 'w':
            e.preventDefault();
            onWait?.();
            break;
          case 'd':
          case ' ':
            e.preventDefault();
            onDefend?.();
            break;
          case 'c':
            e.preventDefault();
            onSpellbook?.();
            break;
          case 'q':
            e.preventDefault();
            onToggleAutoCombat?.();
            break;
          case 'p':
            e.preventDefault();
            onPause?.();
            break;
          default:
            break;
        }
        return;
      }

      if (mode === 'town') {
        if (key === 't' || key === ']' || key === 'arrowright') {
          e.preventDefault();
          onNextTown?.();
        } else if (key === '[' || key === 'arrowleft') {
          e.preventDefault();
          onPrevTown?.();
        } else if (key === 'tab') {
          e.preventDefault();
          if (e.shiftKey) {
            onPrevTown?.();
          } else {
            onNextTown?.();
          }
        } else if (key === 'p') {
          e.preventDefault();
          onPause?.();
        }
        return;
      }

      // Adventure mode
      switch (key) {
        case 'e':
          e.preventDefault();
          onEndTurn?.();
          break;
        case 'n':
          e.preventDefault();
          onNextAction?.();
          break;
        case 'h':
          e.preventDefault();
          onNextHero?.();
          break;
        case 't':
          e.preventDefault();
          onNextTown?.();
          break;
        case 'm':
          e.preventDefault();
          onMoveHero?.();
          break;
        case 'c':
          e.preventDefault();
          onSpellbook?.();
          break;
        case 'u':
          e.preventDefault();
          onToggleUnderground?.();
          break;
        case 'g':
          e.preventDefault();
          onToggleGrid?.();
          break;
        case 'k':
          e.preventDefault();
          onKingdomOverview?.();
          break;
        case 'v':
          e.preventDefault();
          onPuzzleMap?.();
          break;
        case 'd':
          e.preventDefault();
          onDigGrail?.();
          break;
        case 'p':
          e.preventDefault();
          onPause?.();
          break;
        case ' ':
          e.preventDefault();
          onSpaceAction?.();
          break;
        case 'arrowup':
        case 'w':
          e.preventDefault();
          onPanCamera?.(0, -1);
          break;
        case 'arrowdown':
        case 's':
          e.preventDefault();
          onPanCamera?.(0, 1);
          break;
        case 'arrowleft':
        case 'a':
          e.preventDefault();
          onPanCamera?.(-1, 0);
          break;
        case 'arrowright':
          e.preventDefault();
          onPanCamera?.(1, 0);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    enabled,
    mode,
    onEndTurn,
    onNextAction,
    onNextHero,
    onPrevTown,
    onNextTown,
    onMoveHero,
    onWait,
    onDefend,
    onSpellbook,
    onToggleUnderground,
    onToggleGrid,
    onKingdomOverview,
    onPuzzleMap,
    onDigGrail,
    onToggleAutoCombat,
    onPause,
    onSpaceAction,
    onEscape,
    onPanCamera,
  ]);
}
