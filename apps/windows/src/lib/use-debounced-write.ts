import { useEffect, useState } from 'react';

/**
 * Default delay for hardware/IPC writes that shouldn't fire on every pixel of a
 * slider drag. DDC/CI and audio endpoints are slow; we push once the value
 * settles. (Display historically used 150ms, sound 100ms — unified.)
 */
export const WRITE_DEBOUNCE_MS = 120;

/** Handles its own errors. */
type Write = () => void | Promise<void>;

/**
 * Debounces **per key**, so dragging one control never cancels another
 * control's pending write (the bug a single shared timer caused).
 */
class DebouncedWrites {
  #pending = new Map<
    string,
    { timer: ReturnType<typeof setTimeout>; write: Write }
  >();
  #running = new Set<Promise<void>>();

  constructor(readonly delayMs: number) {}

  schedule = (key: string, write: Write) => {
    clearTimeout(this.#pending.get(key)?.timer);
    const timer = setTimeout(() => this.#start(key), this.delayMs);
    this.#pending.set(key, { timer, write });
  };

  /**
   * Starts what is pending, and waits for every write that has not finished.
   * Call it before Rust has to act on what the user sees.
   */
  flush = async () => {
    for (const key of [...this.#pending.keys()]) this.#start(key);

    await Promise.all(this.#running);
  };

  #start(key: string) {
    const pending = this.#pending.get(key);
    if (!pending) return;

    clearTimeout(pending.timer);
    this.#pending.delete(key);

    const running = Promise.resolve(pending.write());
    this.#running.add(running);
    void running.then(() => this.#running.delete(running));
  }
}

/**
 * Pending writes run at once on unmount, so a change made just before leaving
 * the page still reaches the device.
 */
export function useDebouncedWrite(delayMs = WRITE_DEBOUNCE_MS) {
  const [writes] = useState(() => new DebouncedWrites(delayMs));

  useEffect(() => () => void writes.flush(), [writes]);

  return writes;
}
