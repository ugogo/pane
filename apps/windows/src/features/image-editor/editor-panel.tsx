import {
  CheckIcon,
  ClipboardIcon,
  Redo2Icon,
  RotateCcwIcon,
  SaveIcon,
  Undo2Icon,
} from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Separator } from '@pickle-ui/react/separator';
import type { Dispatch, EditorState } from './editor-state';
import { fills } from './geometry';
import {
  BackgroundSection,
  CropSection,
  SectionTitle,
  StyleSection,
} from './panel-sections';
import { tools } from './tools';

const saveLabels = { idle: 'Save', busy: 'Saving…', done: 'Saved' };

export function EditorPanel({
  state,
  dispatch,
  onCopy,
  onSave,
}: {
  state: EditorState;
  dispatch: Dispatch;
  onCopy: () => void;
  onSave: () => void;
}) {
  const { capture, edit, padding, redo, save, tool, undo } = state;

  const isUnchanged =
    !capture ||
    (fills(edit.crop, capture.size) &&
      edit.annotations.length === 0 &&
      padding === 0);

  return (
    <div className="flex w-[248px] shrink-0 flex-col border-l border-border bg-muted">
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4 *:shrink-0">
        <SectionTitle>Tools</SectionTitle>
        <div className="-mt-1 grid grid-cols-6 gap-1.5">
          {tools.map(({ id, label, icon, hint }) => (
            <Button
              key={id}
              aria-label={label}
              aria-pressed={tool === id}
              className="aspect-square w-full"
              size="icon-sm"
              title={`${label} (${hint})`}
              variant={tool === id ? 'default' : 'secondary'}
              onClick={() => dispatch({ type: 'set-tool', tool: id })}
            >
              <Button.Icon icon={icon} />
            </Button>
          ))}
        </div>

        <div className="mb-1.5 flex gap-1.5">
          <Button
            aria-label="Undo"
            disabled={undo.length === 0}
            size="icon-sm"
            title="Undo (Ctrl+Z)"
            variant="secondary"
            onClick={() => dispatch({ type: 'undo' })}
          >
            <Button.Icon icon={Undo2Icon} />
          </Button>
          <Button
            aria-label="Redo"
            disabled={redo.length === 0}
            size="icon-sm"
            title="Redo (Ctrl+Y)"
            variant="secondary"
            onClick={() => dispatch({ type: 'redo' })}
          >
            <Button.Icon icon={Redo2Icon} />
          </Button>
        </div>

        <Line />
        <StyleSection state={state} dispatch={dispatch} />
        <Line />
        <BackgroundSection state={state} dispatch={dispatch} />
        <Line />
        <CropSection state={state} dispatch={dispatch} />
      </div>

      {/* Always in sight, however low the window is. */}
      <div className="flex flex-col gap-2 border-t border-border p-4">
        <Button
          disabled={isUnchanged}
          variant="ghost"
          onClick={() => dispatch({ type: 'reset' })}
        >
          <Button.Icon icon={RotateCcwIcon} />
          Reset
        </Button>
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={!capture || save === 'busy'}
            title="Save and copy (Ctrl+C)"
            variant="secondary"
            onClick={onCopy}
          >
            <Button.Icon icon={ClipboardIcon} />
            Copy
          </Button>
          <Button
            className="flex-1"
            disabled={!capture || save === 'busy'}
            title="Save (Ctrl+S)"
            onClick={onSave}
          >
            <Button.Icon icon={save === 'done' ? CheckIcon : SaveIcon} />
            {saveLabels[save]}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Line() {
  return <Separator className="bg-foreground/14" />;
}
