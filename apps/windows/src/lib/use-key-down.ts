import { useEffect, useEffectEvent } from 'react';

/** Handles every key press in the window. The handler always sees the latest state. */
export function useKeyDown(handler: (event: KeyboardEvent) => void) {
  const onKeyDown = useEffectEvent(handler);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener('keydown', listener);

    return () => window.removeEventListener('keydown', listener);
  }, []);
}

/** Whether these keys are Ctrl and the letter, and nothing else. */
export function isCtrl(event: KeyboardEvent, letter: string) {
  const { altKey, code, ctrlKey, metaKey, shiftKey } = event;

  return ctrlKey && !altKey && !metaKey && !shiftKey && code === `Key${letter}`;
}
