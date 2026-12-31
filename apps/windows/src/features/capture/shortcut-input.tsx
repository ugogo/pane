import { useState, type KeyboardEvent } from 'react';
import { Button } from '@pickle-ui/react/button';
import { heldModifiers, keyLabels, keyName } from './shortcut';

/** Records the next shortcut pressed. Escape cancels, Backspace clears. */
export function ShortcutInput({
  label,
  value,
  onCommit,
  onClear,
}: {
  label: string;
  value: string;
  onCommit: (shortcut: string) => void;
  onClear: () => void;
}) {
  /** The keys held so far, or null while not recording. */
  const [held, setHeld] = useState<string[] | null>(null);

  function press(event: KeyboardEvent<HTMLButtonElement>) {
    const { altKey, ctrlKey, key: pressed, metaKey } = event;

    // Moves on to the next field, as everywhere else.
    if (pressed === 'Tab' && !altKey && !ctrlKey && !metaKey) return;

    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Escape') {
      event.currentTarget.blur();
      return;
    }

    const modifiers = heldModifiers(event);

    if (modifiers.length === 0 && ['Backspace', 'Delete'].includes(event.key)) {
      setHeld([]);
      onClear();
      return;
    }

    const key = keyName(event);

    if (!key) {
      setHeld(modifiers);
      return;
    }

    onCommit([...modifiers, key].join('+'));
    event.currentTarget.blur();
  }

  const shown = keyLabels(held ? held.join('+') : value).join('+');

  return (
    <Button
      variant="outline"
      aria-label={label}
      aria-pressed={held !== null}
      data-pressed={held ? '' : undefined}
      className="w-full justify-start"
      title={shown}
      onFocus={() => setHeld([])}
      onBlur={() => setHeld(null)}
      onKeyDown={press}
      onKeyUp={(event) => setHeld((keys) => keys && heldModifiers(event))}
    >
      <span className="truncate">
        {held
          ? shown || 'Press the keys, or Backspace to clear'
          : shown || 'Click, then press the keys'}
      </span>
    </Button>
  );
}
