import { useEffect, useRef, useState } from 'react';

type WakeLockNavigator = Navigator & {
  wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinel> };
};

export function useTransferLifecycle(active: boolean, onBackgroundChange: (hidden: boolean) => void) {
  const callbackRef = useRef(onBackgroundChange);
  const [screenAwake, setScreenAwake] = useState(false);
  const [backgrounded, setBackgrounded] = useState(false);
  callbackRef.current = onBackgroundChange;

  useEffect(() => {
    if (!active) {
      setScreenAwake(false);
      setBackgrounded(false);
      return;
    }

    let disposed = false;
    let sentinel: WakeLockSentinel | undefined;

    const acquireWakeLock = async () => {
      if (disposed || document.hidden || sentinel || !(navigator as WakeLockNavigator).wakeLock) return;
      try {
        const next = await (navigator as WakeLockNavigator).wakeLock?.request('screen');
        if (!next || disposed) {
          await next?.release();
          return;
        }
        sentinel = next;
        setScreenAwake(true);
        next.addEventListener('release', () => {
          if (sentinel === next) sentinel = undefined;
          if (!disposed) setScreenAwake(false);
        }, { once: true });
      } catch {
        setScreenAwake(false);
      }
    };

    const handleVisibility = () => {
      const hidden = document.hidden;
      setBackgrounded(hidden);
      callbackRef.current(hidden);
      if (!hidden) void acquireWakeLock();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    handleVisibility();
    void acquireWakeLock();

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      callbackRef.current(false);
      void sentinel?.release();
    };
  }, [active]);

  return {
    backgrounded,
    screenAwake,
    wakeLockSupported: 'wakeLock' in navigator,
  };
}
