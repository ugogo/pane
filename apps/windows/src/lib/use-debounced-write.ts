import { useEffect, useRef } from 'react';

/**
 * Default delay for hardware/IPC writes that shouldn't fire on every pixel of a
 * slider drag. DDC/CI and audio endpoints are slow; we push once the value
 * settles. (Display historically used 150ms, sound 100ms — unified.)
 */
export const WRITE_DEBOUNCE_MS = 120;

interface PendingWrite {
  timer: ReturnType<typeof setTimeout>;
  run: () => void;
}

/**
 * Returns `schedule(key, run)` that debounces `run` **per key**, so dragging one
 * control never cancels another control's pending write (the bug a single shared
 * timer caused). Pending writes run at once on unmount, so a change made just
 * before leaving the page still reaches the device.
 */
export function useDebouncedWrite(delayMs = WRITE_DEBOUNCE_MS) {
  const pending = useRef(new Map<string, PendingWrite>());

  useEffect(() => {
    const writes = pending.current;

    return () => {
      const unsent = [...writes.values()];
      writes.clear();

      for (const { timer, run } of unsent) {
        clearTimeout(timer);
        run();
      }
    };
  }, []);

  return (key: string, run: () => void) => {
    const writes = pending.current;
    clearTimeout(writes.get(key)?.timer);

    const timer = setTimeout(() => {
      writes.delete(key);
      run();
    }, delayMs);

    writes.set(key, { timer, run });
  };
}
