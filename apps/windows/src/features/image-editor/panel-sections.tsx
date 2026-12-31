import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@pickle-ui/react/button';
import { InputGroup } from '@pickle-ui/react/input-group';
import { Text } from '@pickle-ui/react/text';
import { Hint } from '@/components/hint';
import { LabeledSlider } from '@/components/labeled-slider';
import {
  selectedAnnotation,
  shownStroke,
  type Dispatch,
  type Edit,
  type EditorState,
} from './editor-state';
import type { Rect } from './geometry';
import { gradientCss, gradients } from './gradients';

const COLORS = ['#f43f5e', '#38bdf8', '#facc15', '#22c55e', '#f8fafc'];
const MAX_PADDING = 256;

interface SectionProps {
  state: EditorState;
  dispatch: Dispatch;
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <Text as="h2" variant="small" weight="bold" tone="muted">
      {children}
    </Text>
  );
}

/** The style of the selected annotation, or else of the next one. */
export function StyleSection({ state, dispatch }: SectionProps) {
  const selected = selectedAnnotation(state);
  const color = selected?.color ?? state.color;
  const width = shownStroke(state);

  return (
    <>
      <SectionTitle>Style</SectionTitle>
      <Swatches>
        {COLORS.map((swatch) => (
          <Swatch
            key={swatch}
            label={swatch}
            isOn={color === swatch}
            background={swatch}
            onClick={() => dispatch({ type: 'set-color', color: swatch })}
          />
        ))}
      </Swatches>
      <LabeledSlider
        className="mb-1.5"
        label="Stroke"
        min={2}
        max={18}
        step={1}
        value={width ?? state.strokeWidth}
        disabled={width === null}
        formatValue={(value) => `${value}`}
        onValueChange={(width) => dispatch({ type: 'set-stroke-width', width })}
      />
    </>
  );
}

export function BackgroundSection({ state, dispatch }: SectionProps) {
  return (
    <>
      <SectionTitle>Background</SectionTitle>
      <LabeledSlider
        className="mb-1.5"
        label="Padding"
        min={0}
        max={MAX_PADDING}
        step={2}
        value={state.padding}
        formatValue={(value) => `${value}px`}
        onValueChange={(padding) => dispatch({ type: 'set-padding', padding })}
      />
      <Swatches>
        {gradients.map((gradient) => (
          <Swatch
            key={gradient.id}
            label={`${gradient.label} gradient`}
            isOn={state.background === gradient}
            background={gradientCss(gradient)}
            onClick={() =>
              dispatch({ type: 'set-background', background: gradient })
            }
          />
        ))}
      </Swatches>
    </>
  );
}

export function CropSection({ state, dispatch }: SectionProps) {
  return (
    <>
      <SectionTitle>Crop</SectionTitle>
      <div className="-mt-1 grid grid-cols-2 gap-x-3 gap-y-2.5">
        {(
          [
            ['x', 'X'],
            ['y', 'Y'],
            ['w', 'Width'],
            ['h', 'Height'],
          ] as const
        ).map(([side, label]) => (
          <CropField
            key={side}
            side={side}
            label={label}
            state={state}
            dispatch={dispatch}
          />
        ))}
      </div>
    </>
  );
}

/**
 * The crop follows what is typed, but the field keeps the text until it is left:
 * otherwise it would correct a number that is only half typed.
 */
function CropField({
  side,
  label,
  state,
  dispatch,
}: SectionProps & { side: keyof Rect; label: string }) {
  const { edit } = state;
  const [text, setText] = useState<string | null>(null);
  /** The edit when typing started: undo goes back to it. */
  const before = useRef<Edit>(null);

  function type({ value, valueAsNumber }: HTMLInputElement) {
    const start = before.current ?? edit;
    before.current = start;
    setText(value);
    if (Number.isNaN(valueAsNumber)) return;

    dispatch({
      type: 'set-crop',
      // From the start, because a number on the way can cut the other sides.
      crop: { ...start.crop, [side]: valueAsNumber },
    });
  }

  function finish() {
    if (before.current) dispatch({ type: 'commit', before: before.current });
    before.current = null;
    setText(null);
  }

  return (
    <label className="flex min-w-0 flex-col items-stretch gap-1">
      <Text as="span" variant="small" weight="bold" tone="muted">
        {label}
      </Text>
      <InputGroup>
        <InputGroup.Input
          size="sm"
          type="number"
          min={side === 'x' || side === 'y' ? 0 : 1}
          value={text ?? edit.crop[side]}
          disabled={!state.capture}
          onBlur={finish}
          onChange={({ currentTarget }) => type(currentTarget)}
          onKeyDown={({ ctrlKey, key, metaKey }) => {
            // Ctrl+Z then takes back what was typed.
            if (key === 'Enter' || ctrlKey || metaKey) finish();
          }}
        />
        <InputGroup.Addon align="inline-end">
          <InputGroup.Text>px</InputGroup.Text>
        </InputGroup.Addon>
      </InputGroup>
    </label>
  );
}

function Swatches({ children }: { children: ReactNode }) {
  return <div className="-mt-1 flex flex-wrap gap-1.5">{children}</div>;
}

function Swatch({
  label,
  isOn,
  background,
  onClick,
}: {
  label: string;
  isOn: boolean;
  background: string;
  onClick: () => void;
}) {
  return (
    <Hint text={label}>
      <Button
        aria-label={`Use ${label}`}
        aria-pressed={isOn}
        className="size-7 rounded-full inset-ring inset-ring-foreground/15 aria-pressed:shadow-[0_0_0_2px_var(--background),0_0_0_4px_var(--foreground)]"
        size="icon-sm"
        style={{ background }}
        variant="secondary"
        onClick={onClick}
      />
    </Hint>
  );
}
