import { useState } from 'react';
import { CpuIcon, LightbulbIcon, MonitorIcon, MouseIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Card } from '@pickle-ui/react/card';
import { ColorPicker } from '@pickle-ui/react/color-picker';
import { Text } from '@pickle-ui/react/text';
import { XStack } from '@pickle-ui/react/x-stack';
import { StatusBadge, StatusText } from '@/components/status-ui';
import { LabeledSlider } from '@/components/labeled-slider';
import {
  setLight,
  turnOffLight,
  type Light,
  type LightState,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { useActionStatus } from '@/lib/use-action-status';
import { cardValues, hexToRgb, lookOf, type Rgb } from './light-values';

/** Returns what to tell the user. */
async function applyLight(id: string, { r, g, b }: Rgb, brightness: number) {
  const level = `rgb(${r},${g},${b}) at ${Math.round(brightness * 100)}%.`;
  const warning = await setLight(id, r, g, b, brightness);

  return warning ? `${level} ${warning}` : level;
}

export function LightCard({
  light,
  onApplied,
}: {
  light: Light;
  onApplied: (state: LightState) => void;
}) {
  const { disabledReason } = light;
  const saved = cardValues(light.state);
  const look = lookOf(light.state);
  const [color, setColor] = useState(saved.color);
  const [brightness, setBrightness] = useState(saved.brightness);
  const [seenLook, setSeenLook] = useState(look);
  /** What this card itself asked for last. */
  const [ownLook, setOwnLook] = useState(look);
  const [busy, setBusy] = useState(false);
  const result = useActionStatus();
  const disabled = Boolean(disabledReason);
  const visibleStatus = disabled ? 'disabled' : result.status;

  if (look !== seenLook) {
    setSeenLook(look);

    // After its own change, the card may already hold the next choice.
    if (look !== ownLook) {
      setOwnLook(look);
      setColor(saved.color);
      setBrightness(saved.brightness);
    }
  }

  function remember(state: LightState) {
    setOwnLook(lookOf(state));
    onApplied(state);
  }

  async function apply() {
    const rgb = hexToRgb(color);

    if (!rgb) {
      result.set('fail', 'Invalid color (expected #RRGGBB).');
      return;
    }

    setBusy(true);

    try {
      const level = brightness / 100;
      const message = await applyLight(light.id, rgb, level);
      remember({ ...rgb, brightness: level, on: level > 0 });
      result.set('pass', message);
    } catch (e) {
      result.set('fail', formatAppError(e));
    }

    setBusy(false);
  }

  async function turnOff() {
    const rgb = hexToRgb(color) ?? { r: 0, g: 0, b: 0 };
    setBusy(true);

    try {
      await turnOffLight(light.id);
      remember({ ...rgb, brightness: 0, on: false });
      result.set('pass', 'Off.');
    } catch (e) {
      result.set('fail', formatAppError(e));
    }

    setBusy(false);
  }

  return (
    <Card>
      <Card.Content>
        <XStack align="center" gap={3} wrap="wrap">
          <div className="flex size-8 items-center justify-center rounded-lg border border-border bg-muted">
            <LightIcon light={light} />
          </div>
          <div className="min-w-0 flex-1">
            <Text weight="bold" truncate>
              {light.name}
            </Text>
            <Text tone="muted" truncate>
              {light.description}
            </Text>
          </div>
          <StatusBadge status={visibleStatus} />
        </XStack>

        <div className="mt-3">
          <XStack align="center" gap={3} wrap="wrap">
            <ColorPicker
              disabled={disabled}
              value={color}
              onValueChange={setColor}
            >
              <ColorPicker.Trigger
                aria-label={`Color for ${light.name}`}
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
                  <ColorPicker.Input />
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
                disabled={disabled}
                onValueChange={setBrightness}
              />
            </div>
            <Button
              disabled={busy || disabled}
              variant="outline"
              onClick={() => void apply()}
            >
              Apply
            </Button>
            <Button
              disabled={busy || disabled}
              variant="ghost"
              onClick={() => void turnOff()}
            >
              Off
            </Button>
          </XStack>
        </div>

        {disabledReason ? (
          <div className="mt-3 rounded-lg border border-border bg-muted p-3">
            <Text tone="muted">{disabledReason}</Text>
          </div>
        ) : null}

        {result.message ? (
          <StatusText status={result.status}>{result.message}</StatusText>
        ) : null}
      </Card.Content>
    </Card>
  );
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
