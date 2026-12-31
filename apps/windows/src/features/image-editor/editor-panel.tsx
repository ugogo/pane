import {
  CheckIcon,
  ClipboardIcon,
  Redo2Icon,
  RotateCcwIcon,
  Undo2Icon,
} from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { ScrollArea } from '@pickle-ui/react/scroll-area';
import { Separator } from '@pickle-ui/react/separator';
import { Toggle } from '@pickle-ui/react/toggle';
import { Hint } from '@/components/hint';
import type { Dispatch, EditorState } from './editor-state';
import { fills } from './geometry';
import {
  BackgroundSection,
  CropSection,
  SectionTitle,
  StyleSection,
} from './panel-sections';
import { tools } from './tools';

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
      <ScrollArea
        className="min-h-0 flex-1"
        classNames={{ content: 'flex flex-col gap-3.5 p-4' }}
      >
        <SectionTitle>Tools</SectionTitle>
        <Toggle.Group
          aria-label="Tools"
          className="-mt-1 grid w-full grid-cols-6 gap-1.5"
          required
          size="icon-sm"
          value={[tool]}
          variant="secondary"
          onValueChange={([tool]) => {
            if (tool) dispatch({ type: 'set-tool', tool });
          }}
        >
          {tools.map(({ id, label, icon, hint }) => (
            <Hint key={id} text={`${label} (${hint})`}>
              <Toggle
                aria-label={label}
                className="aspect-square w-full"
                value={id}
              >
                <Toggle.Icon icon={icon} />
              </Toggle>
            </Hint>
          ))}
        </Toggle.Group>

        <div className="mb-1.5 flex gap-1.5">
          <Hint text="Undo (Ctrl+Z)">
            <Button
              aria-label="Undo"
              disabled={undo.length === 0}
              size="icon-sm"
              variant="secondary"
              onClick={() => dispatch({ type: 'undo' })}
            >
              <Button.Icon icon={Undo2Icon} />
            </Button>
          </Hint>
          <Hint text="Redo (Ctrl+Y)">
            <Button
              aria-label="Redo"
              disabled={redo.length === 0}
              size="icon-sm"
              variant="secondary"
              onClick={() => dispatch({ type: 'redo' })}
            >
              <Button.Icon icon={Redo2Icon} />
            </Button>
          </Hint>
        </div>

        <Line />
        <StyleSection state={state} dispatch={dispatch} />
        <Line />
        <BackgroundSection state={state} dispatch={dispatch} />
        <Line />
        <CropSection state={state} dispatch={dispatch} />
      </ScrollArea>

      {/* Always in sight, however low the window is. */}
      <div className="flex flex-col gap-2 border-t border-border p-4">
        <Button
          disabled={isUnchanged}
          size="sm"
          variant="ghost"
          onClick={() => dispatch({ type: 'reset' })}
        >
          <Button.Icon icon={RotateCcwIcon} />
          Reset
        </Button>
        <div className="flex gap-2">
          <Hint text="Keep the edit and copy it (Ctrl+C)">
            <Button
              className="flex-1"
              disabled={!capture || save === 'busy'}
              size="sm"
              variant="secondary"
              onClick={onCopy}
            >
              <Button.Icon icon={ClipboardIcon} />
              Copy
            </Button>
          </Hint>
          <Hint text="Keep the edit (Ctrl+S)">
            <Button
              className="flex-1"
              disabled={!capture || save === 'busy'}
              size="sm"
              onClick={onSave}
            >
              <Button.Icon icon={CheckIcon} />
              Done
            </Button>
          </Hint>
        </div>
      </div>
    </div>
  );
}

function Line() {
  return <Separator className="bg-foreground/14" />;
}
