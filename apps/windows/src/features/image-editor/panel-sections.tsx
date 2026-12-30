import type { ReactNode } from 'react';
import { Button } from '@pickle-ui/react/button';
import { InputGroup } from '@pickle-ui/react/input-group';
import { Text } from '@pickle-ui/react/text';
import { LabeledSlider } from '@/components/labeled-slider';
import {
  selectedAnnotation,
  widthOf,
  type Dispatch,
  type EditorState,
} from './editor-state';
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
  const width = selected ? widthOf(selected) : state.strokeWidth;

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
        formatValue={(value) => `${value}px`}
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
  const { crop } = state.edit;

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
          <label
            key={side}
            className="flex min-w-0 flex-col items-stretch gap-1"
          >
            <Text as="span" variant="small" weight="bold" tone="muted">
              {label}
            </Text>
            <InputGroup>
              <InputGroup.Input
                type="number"
                min={side === 'x' || side === 'y' ? 0 : 1}
                value={crop[side]}
                disabled={!state.capture}
                onChange={({ currentTarget }) =>
                  dispatch({
                    type: 'set-crop',
                    crop: { ...crop, [side]: currentTarget.valueAsNumber },
                  })
                }
              />
              <InputGroup.Addon align="inline-end">
                <InputGroup.Text>px</InputGroup.Text>
              </InputGroup.Addon>
            </InputGroup>
          </label>
        ))}
      </div>
    </>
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
    <Button
      aria-label={`Use ${label}`}
      aria-pressed={isOn}
      className="size-7 rounded-full inset-ring inset-ring-foreground/15 aria-pressed:shadow-[0_0_0_2px_var(--background),0_0_0_4px_var(--foreground)]"
      size="icon-sm"
      style={{ background }}
      title={label}
      variant="secondary"
      onClick={onClick}
    />
  );
}
