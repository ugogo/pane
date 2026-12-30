import { useState } from 'react';
import {
  CpuIcon,
  InfoIcon,
  LightbulbIcon,
  MonitorIcon,
  MouseIcon,
} from 'lucide-react';
import { Alert } from '@pickle-ui/react/alert';
import { Card } from '@pickle-ui/react/card';
import { ColorPicker } from '@pickle-ui/react/color-picker';
import { Switch } from '@pickle-ui/react/switch';
import { Text } from '@pickle-ui/react/text';
import { XStack } from '@pickle-ui/react/x-stack';
import { StatusBadge, StatusText } from '@/components/status-ui';
import { LabeledSlider } from '@/components/labeled-slider';
import {
  setLight,
  turnOffLight,
  type Light,
  type LightChange,
  type LightState,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import type { StatusMessage } from '@/lib/status';
import type { Writes } from '@/lib/use-debounced-write';
import {
  cardValues,
  DEFAULT_BRIGHTNESS,
  hexToRgb,
  lookOf,
} from './light-values';

/** What the user picked for a light. */
interface Choice {
  color: string;
  brightness: number;
  on: boolean;
}

/** One light. Every change reaches it while the user makes it. */
export function LightCard({
  light,
  writes,
  onChanged,
}: {
  light: Light;
  writes: Writes;
  onChanged: (state: LightState) => void;
}) {
  const { disabledReason, id, name } = light;
  const saved = cardValues(light.state);
  const look = lookOf(light.state);
  const [choice, setChoice] = useState<Choice>(saved);
  const [seenLook, setSeenLook] = useState(look);
  /** What this card itself asked for last. */
  const [ownLook, setOwnLook] = useState(look);
  const [result, setResult] = useState<StatusMessage | null>(null);
  const { brightness, color, on } = choice;

  if (look !== seenLook) {
    setSeenLook(look);

    // After its own change, the card may already hold the next choice.
    if (look !== ownLook) {
      setOwnLook(look);
      setChoice(saved);
    }
  }

  function show(sent: Choice, { state, warning }: LightChange) {
    setOwnLook(lookOf(state));
    onChanged(state);
    setResult(warning ? { status: 'warn', message: warning } : null);

    // Some lights are off at brightness 0.
    setChoice((latest) =>
      latest === sent ? { ...sent, on: state.on } : latest,
    );
  }

  function send(next: Choice) {
    return setChosen(id, next).then(
      (change) => show(next, change),
      (e: unknown) => setResult({ status: 'fail', message: formatAppError(e) }),
    );
  }

  /** Picking a color or a brightness also turns the light on. */
  function pick(part: Partial<Choice>) {
    const next = { ...choice, on: true, ...part };
    setChoice(next);
    writes.schedule(id, () => send(next));
  }

  function toggle(on: boolean) {
    // It would stay dark otherwise.
    const next = {
      ...choice,
      on,
      brightness: brightness || DEFAULT_BRIGHTNESS,
    };
    setChoice(next);
    writes.runNow(id, () => send(next));
  }

  return (
    <Card>
      <Card.Content>
        <XStack align="center" gap={3} wrap="wrap">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted">
            <LightIcon light={light} />
          </div>
          <div className="min-w-0 flex-1">
            <Text title={name} weight="bold" truncate>
              {name}
            </Text>
            <Text tone="muted" truncate>
              {light.description}
            </Text>
          </div>
          {disabledReason ? (
            <StatusBadge status="disabled" />
          ) : (
            <Switch aria-label={name} checked={on} onCheckedChange={toggle} />
          )}
        </XStack>

        {disabledReason ? (
          <Alert className="mt-3">
            <Alert.Icon>
              <InfoIcon />
            </Alert.Icon>
            <Alert.Description>{disabledReason}</Alert.Description>
          </Alert>
        ) : (
          <div className="mt-3">
            <XStack align="center" gap={3} wrap="wrap">
              <ColorPicker
                value={color}
                onValueChange={(color) => pick({ color })}
              >
                <ColorPicker.Trigger
                  aria-label={`Color for ${name}`}
                  variant="outline"
                  size="icon"
                  className="p-0"
                >
                  <ColorPicker.Swatch className="size-full rounded-[calc(var(--radius-lg)-2px)]" />
                </ColorPicker.Trigger>
                <ColorPicker.Content>
                  <ColorPicker.Area />
                  <ColorPicker.HueSlider />
                  <div className="flex items-center gap-2">
                    <ColorPicker.EyeDropper />
                    <ColorPicker.Input withoutAlpha />
                  </div>
                </ColorPicker.Content>
              </ColorPicker>
              <div className="min-w-40 flex-1">
                <LabeledSlider
                  label="Brightness"
                  min={0}
                  max={100}
                  step={1}
                  value={brightness}
                  onValueChange={(brightness) => pick({ brightness })}
                />
              </div>
            </XStack>
          </div>
        )}

        {result ? (
          <StatusText status={result.status}>{result.message}</StatusText>
        ) : null}
      </Card.Content>
    </Card>
  );
}

async function setChosen(id: string, { brightness, color, on }: Choice) {
  if (!on) return turnOffLight(id);

  const rgb = hexToRgb(color);
  if (!rgb) throw new Error('Invalid color (expected #RRGGBB).');

  return setLight(id, rgb.r, rgb.g, rgb.b, brightness / 100);
}

function LightIcon({ light }: { light: Light }) {
  const [kind] = light.id.split(':');

  switch (kind) {
    case 'msi':
      return <CpuIcon size={16} aria-hidden />;
    case 'dxlight':
      return <MonitorIcon size={16} aria-hidden />;
    case 'dynamic':
      return <MouseIcon size={16} aria-hidden />;
    default:
      return <LightbulbIcon size={16} aria-hidden />;
  }
}
