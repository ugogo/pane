import type { KeyboardEvent } from 'react';

/** Keys that Tauri names differently from the browser. */
const names: Record<string, string> = {
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Backquote: '`',
};

const SAME_NAME =
  /^(F\d{1,2}|Space|Enter|Tab|Escape|Backspace|Insert|Delete|Home|End|PageUp|PageDown)$/;

/** The key in Tauri's syntax. Null for a modifier or a key it doesn't know. */
export function keyName({ code }: KeyboardEvent): string | null {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `num${code.slice(6).toLowerCase()}`;

  return names[code] ?? (SAME_NAME.test(code) ? code : null);
}

const shown: Record<string, string> = { CmdOrCtrl: 'Ctrl', Super: 'Win' };

/** The keys of a shortcut as they are called on a Windows keyboard. */
export function keyLabels(shortcut: string) {
  return shortcut.split('+').map((key) => shown[key] ?? key);
}

export function heldModifiers(event: KeyboardEvent) {
  const { altKey, ctrlKey, metaKey, shiftKey } = event;

  return [
    ctrlKey && 'CmdOrCtrl',
    altKey && 'Alt',
    shiftKey && 'Shift',
    metaKey && 'Super',
  ].filter((name) => name !== false);
}
