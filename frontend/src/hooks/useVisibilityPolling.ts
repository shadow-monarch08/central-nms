import { useEffect, useRef } from 'react';

/**
 * Runs a polling callback on a fixed interval only while the tab is visible,
 * and triggers an immediate tick when returning from background visibility.
 */
export function useVisibilityPolling(
  callback: () => void | Promise<void>,
  intervalMs: number,
  enabled = true
): void {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return;

    const tick = () => {
      if (!document.hidden) {
        void callbackRef.current();
      }
    };

    const timer = window.setInterval(tick, intervalMs);
    const onVisibilityChange = () => {
      if (!document.hidden) {
        void callbackRef.current();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [intervalMs, enabled]);
}
