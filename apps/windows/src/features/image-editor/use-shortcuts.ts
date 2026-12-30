import { isCtrl, useKeyDown } from '@/lib/use-key-down';
import type { EditorAction } from './editor-state';
import { tools } from './tools';

/** Most keys have their usual meaning in a text field. */
function isTyping({ target }: KeyboardEvent) {
  return (
    target instanceof Element &&
    target.closest('input:not([type=range])') !== null
  );
}

/** The change that a key makes. */
function actionFor(event: KeyboardEvent): EditorAction | null {
  const { code } = event;

  if (event.ctrlKey || event.metaKey) {
    if (code === 'KeyY') return { type: 'redo' };
    if (code === 'KeyZ') return { type: event.shiftKey ? 'redo' : 'undo' };
    return null;
  }

  if (isTyping(event) || event.altKey) return null;

  if (code === 'Delete' || code === 'Backspace') return { type: 'delete' };

  const tool = tools.find((tool) => tool.code === code);
  return tool ? { type: 'set-tool', tool: tool.id } : null;
}

export function useShortcuts({
  enabled,
  dispatch,
  onClose,
  onCopy,
  onSave,
}: {
  enabled: boolean;
  dispatch: (action: EditorAction) => void;
  onClose: () => void;
  onCopy: () => void;
  onSave: () => void;
}) {
  function commandFor(event: KeyboardEvent) {
    if (event.code === 'Escape') return onClose;
    if (isCtrl(event, 'S')) return event.repeat ? () => {} : onSave;
    if (isCtrl(event, 'C') && !isTyping(event)) return onCopy;

    const action = actionFor(event);
    return action && (() => dispatch(action));
  }

  useKeyDown((event) => {
    if (!enabled) return;
    const run = commandFor(event);
    if (!run) return;

    event.preventDefault();
    run();
  });
}
