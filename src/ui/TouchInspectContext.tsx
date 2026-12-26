import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { detectTouchDevice } from '../renderer/graphicsQuality';

export interface TouchInspectContextValue {
  isTouchDevice: boolean;
  inspectMode: boolean;
  setInspectMode: (enabled: boolean) => void;
  toggleInspectMode: () => void;
  activeTooltipId: string | null;
  setActiveTooltipId: (id: string | null) => void;
}

const DEFAULT_VALUE: TouchInspectContextValue = {
  isTouchDevice: false,
  inspectMode: false,
  setInspectMode: () => {},
  toggleInspectMode: () => {},
  activeTooltipId: null,
  setActiveTooltipId: () => {},
};

const TouchInspectContext = createContext<TouchInspectContextValue>(DEFAULT_VALUE);

export const TouchInspectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectTouchDevice());
  const [inspectMode, setInspectModeState] = useState(false);
  const [activeTooltipId, setActiveTooltipId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse)');
    const sync = () => setIsTouchDevice(detectTouchDevice());
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    return undefined;
  }, []);

  const setInspectMode = useCallback((enabled: boolean) => {
    setInspectModeState(enabled);
    if (!enabled) setActiveTooltipId(null);
  }, []);

  const toggleInspectMode = useCallback(() => {
    setInspectModeState((prev) => {
      if (prev) setActiveTooltipId(null);
      return !prev;
    });
  }, []);

  const value = useMemo<TouchInspectContextValue>(
    () => ({
      isTouchDevice,
      inspectMode,
      setInspectMode,
      toggleInspectMode,
      activeTooltipId,
      setActiveTooltipId,
    }),
    [isTouchDevice, inspectMode, setInspectMode, toggleInspectMode, activeTooltipId],
  );

  return <TouchInspectContext.Provider value={value}>{children}</TouchInspectContext.Provider>;
};

export function useTouchInspect(): TouchInspectContextValue {
  return useContext(TouchInspectContext);
}
