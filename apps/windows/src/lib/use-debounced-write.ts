import { useEffect, useState } from 'react';

/**
 * Default delay for hardware/IPC writes that shouldn't fire on every pixel of a
 * slider drag. DDC/CI and audio endpoints are slow; we push once the value
 * settles. (Display historically used 150ms, sound 100ms — unified.)
 */
export const WRITE_DEBOUNCE_MS = 120;

/** Handles its own errors. */
type Write = () => void | Promise<void>;

interface Options {
  delayMs?: number;
  /** Also writes while a slider moves, instead of only once it stops. */
  live?: boolean;
}

/**
 * Delays writes **per key**, so dragging one control never cancels the pending
 * write of another. Writes of one key never overlap: while a slow device is busy,
 * only the last one waits.
 */
class DebouncedWrites {
  #pending = new Map<
    string,
    { timer: ReturnType<typeof setTimeout>; write: Write; isDue: boolean }
  >();
  #running = new Map<string, Promise<void>>();

  constructor(readonly options: Options) {}

  schedule = (key: string, write: Write) => {
    const { delayMs = WRITE_DEBOUNCE_MS, live } = this.options;
    const pending = this.#pending.get(key);

    if (pending && live) {
      pending.write = write;
      return;
    }

    clearTimeout(pending?.timer);
    const timer = setTimeout(() => this.#start(key), delayMs);
    this.#pending.set(key, { timer, write, isDue: false });
  };

  /** Takes the place of what is pending, and does not wait for more. */
  runNow = (key: string, write: Write) => {
    this.schedule(key, write);
    this.#start(key);
  };

  /**
   * Starts what is pending, and waits for every write that has not finished.
   * Call it before Rust has to act on what the user sees.
   */
  flush = async () => {
    for (const key of [...this.#pending.keys()]) this.#start(key);

    // One that finishes can start the next one of its key.
    while (this.#running.size > 0) {
      await Promise.all(this.#running.values());
    }
  };

  #start(key: string) {
    const pending = this.#pending.get(key);
    if (!pending) return;

    clearTimeout(pending.timer);

    if (this.#running.has(key)) {
      pending.isDue = true;
      return;
    }

    this.#pending.delete(key);

    const running = Promise.resolve(pending.write()).then(() => {
      this.#running.delete(key);
      if (this.#pending.get(key)?.isDue) this.#start(key);
    });

    this.#running.set(key, running);
  }
}

/**
 * Pending writes run at once on unmount, so a change made just before leaving
 * the page still reaches the device.
 */
export function useDebouncedWrite(options: Options = {}) {
  const [writes] = useState(() => new DebouncedWrites(options));

  useEffect(() => () => void writes.flush(), [writes]);

  return writes;
}

export type Writes = DebouncedWrites;
