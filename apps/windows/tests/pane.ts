import { test as base, expect, type Page } from '@playwright/test';
import { replies } from './fake-data';
import { refusal } from './rust-commands';

type Args = Record<string, unknown>;

/** The Tauri window that shows each popup route; other routes are in `main`. */
const popups: Record<string, string> = {
  'accent-popup': 'accent-popup',
  'area-selector': 'area-selector',
  'capture-zoom': 'capture-zoom',
  'image-editor': 'image-editor',
  preview: 'capture-preview',
};

/** Pane's built frontend in a browser, with a fake Rust backend behind it. */
class Pane {
  /** Everything that must not happen in any test. */
  readonly problems: string[] = [];

  #calls: { command: string; args: Args }[] = [];
  #listeners = new Map<number, string>();
  #replies: Record<string, unknown> = { ...replies };
  #failures = new Map<string, unknown>();
  #held = new Map<string, (() => void)[]>();
  #window = 'main';

  constructor(readonly page: Page) {
    page.on('pageerror', (error) => this.problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') this.problems.push(message.text());
    });
  }

  /** Open a route, such as `display` or `accent-popup?chars=à`. */
  async open(route: string) {
    this.#window = popups[route.split('?')[0]] ?? 'main';

    await this.page.exposeFunction(
      '__callBackend',
      (command: string, args?: Args) => this.#answer(command, args ?? {}),
    );
    await this.page.addInitScript(connectToBackend, this.#window);
    await this.page.goto(`/${route}`);
  }

  /** Go to another page of the main window without reloading. */
  async goTo(module: string) {
    await this.page.getByRole('link', { name: module }).click();
  }

  slider(name: string) {
    return this.page.getByRole('slider', { name }).first();
  }

  /** The browser drops a key that comes before it has drawn the slider. */
  async pressSlider(name: string, key: string) {
    await this.slider(name).waitFor();
    await this.page.evaluate(
      () =>
        new Promise((resume) => {
          requestAnimationFrame(() => requestAnimationFrame(resume));
        }),
    );
    await this.slider(name).press(key);
  }

  /** The arguments of every call made to a command so far. */
  calls(command: string) {
    return this.#calls
      .filter((call) => call.command === command)
      .map((call) => call.args);
  }

  /** What a command answers: a value, or a function of the arguments. */
  reply(command: string, value: unknown) {
    this.#replies[command] = value;
  }

  fail(command: string, message: string) {
    // A plugin gives its errors as text, without a code.
    const isPlugin = command.startsWith('plugin:');
    this.#failures.set(
      command,
      isPlugin ? message : { code: 'failed', message },
    );
  }

  recover(command: string) {
    this.#failures.delete(command);
  }

  /** Answer new calls to a command with what is known now, but only on `release`. */
  hold(command: string) {
    this.#held.set(command, []);
  }

  release(command: string) {
    this.#held.get(command)?.forEach((resume) => resume());
    this.#held.delete(command);
  }

  /** Send an event as Rust would. */
  async emit(event: string, payload: unknown = null) {
    const ids = [...this.#listeners]
      .filter(([, name]) => name === event)
      .map(([id]) => id);

    await this.page.evaluate(
      ([ids, event, payload]) => {
        for (const id of ids) {
          window.__callbacks.get(id)?.({ event, id, payload });
        }
      },
      [ids, event, payload] as const,
    );
  }

  /** Errors come back as values: Tauri rejects with plain data, not an Error. */
  async #answer(command: string, args: Args) {
    if (command === 'plugin:event|listen') {
      const id = Number(args.handler);
      this.#listeners.set(id, String(args.event));
      return { value: id };
    }

    if (command === 'plugin:event|unlisten') {
      this.#listeners.delete(Number(args.eventId));
      return { value: null };
    }

    this.#calls.push({ command, args });

    const refused = command.startsWith('plugin:')
      ? undefined
      : refusal(command, this.#window);

    if (refused) {
      this.problems.push(refused);
      return { error: refused };
    }

    const error = this.#failures.get(command);
    const reply = this.#replies[command];
    const value: unknown = typeof reply === 'function' ? reply(args) : reply;
    const answer = error ? { error } : { value: value ?? null };

    const waiting = this.#held.get(command);
    if (waiting) await new Promise<void>((resume) => waiting.push(resume));

    return answer;
  }
}

type BackendAnswer = { value: unknown } | { error: unknown };

declare global {
  interface Window {
    __callbacks: Map<number, (event: unknown) => void>;
    __callBackend: (command: string, args?: Args) => Promise<BackendAnswer>;
  }
}

/** Runs in the page, before Pane: stands in for Tauri's injected script. */
function connectToBackend(label: string) {
  let lastId = 0;
  window.__callbacks = new Map();

  // The page sends its calls to the test as JSON.
  const toBase64 = (bytes: Uint8Array) =>
    btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

  Object.assign(window, {
    __TAURI_INTERNALS__: {
      metadata: {
        currentWindow: { label },
        currentWebview: { windowLabel: label, label },
      },
      transformCallback(callback: (event: unknown) => void) {
        lastId += 1;
        window.__callbacks.set(lastId, callback);
        return lastId;
      },
      unregisterCallback: (id: number) => window.__callbacks.delete(id),
      async invoke(command: string, args?: Args | Uint8Array) {
        const answer = await window.__callBackend(
          command,
          args instanceof Uint8Array ? { bytes: toBase64(args) } : args,
        );
        if ('error' in answer) throw answer.error;
        return answer.value;
      },
    },
    __TAURI_EVENT_PLUGIN_INTERNALS__: {
      unregisterListener: (_event: string, id: number) =>
        window.__callbacks.delete(id),
    },
  });
}

export const test = base.extend<{ pane: Pane }>({
  pane: async ({ page }, use) => {
    const pane = new Pane(page);
    await use(pane);
    expect(pane.problems).toEqual([]);
  },
});

export { expect };
