import { useEffect, useEffectEvent } from 'react';
import { hideImageEditor } from '@/lib/commands';
import type { EditorAction } from './editor-state';
import { tools } from './tools';

/** The change that a key makes. */
function actionFor(event: KeyboardEvent): EditorAction | null {
  const { code } = event;

  if (event.ctrlKey || event.metaKey) {
    if (code === 'KeyY') return { type: 'redo' };
    if (code === 'KeyZ') return { type: event.shiftKey ? 'redo' : 'undo' };
    return null;
  }

  // The other keys have their usual meaning in a text field.
  const isTyping =
    event.target instanceof Element &&
    event.target.closest('input:not([type=range])');
  if (isTyping || event.altKey) return null;

  if (code === 'Delete' || code === 'Backspace') return { type: 'delete' };

  const tool = tools.find((tool) => tool.code === code);
  return tool ? { type: 'set-tool', tool: tool.id } : null;
}

export function useShortcuts(dispatch: (action: EditorAction) => void) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.code === 'Escape') {
      event.preventDefault();
      void hideImageEditor();
      return;
    }

    const action = actionFor(event);
    if (!action) return;

    event.preventDefault();
    dispatch(action);
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener('keydown', listener);

    return () => window.removeEventListener('keydown', listener);
  }, []);
}
