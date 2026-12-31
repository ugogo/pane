import { ContrastIcon, InfoIcon, SunIcon, SunsetIcon } from 'lucide-react';
import { Alert } from '@pickle-ui/react/alert';
import { Card } from '@pickle-ui/react/card';
import { Text } from '@pickle-ui/react/text';
import { XStack } from '@pickle-ui/react/x-stack';
import { LabeledSlider } from '@/components/labeled-slider';
import type { MonitorControl, MonitorInfo } from '@/lib/commands';
import { percent } from './monitor-values';
import { gainsToWarmth, warmthToGains } from './warmth';

const sliders = [
  { control: 'brightness', icon: SunIcon, label: 'Brightness' },
  { control: 'contrast', icon: ContrastIcon, label: 'Contrast' },
] as const;

export function MonitorCard({
  monitor,
  disabled,
  onChange,
}: {
  monitor: MonitorInfo;
  disabled: boolean;
  onChange: (values: Partial<Record<MonitorControl, number>>) => void;
}) {
  const { brightness, contrast, redGain, greenGain, blueGain } = monitor;

  const hasColor =
    redGain.supported && greenGain.supported && blueGain.supported;

  const hasNothing = ![brightness, contrast, redGain, greenGain, blueGain].some(
    ({ supported }) => supported,
  );

  return (
    <Card>
      <Card.Content>
        <MonitorName monitor={monitor} />

        {sliders.map(({ control, icon: Icon, label }) => {
          const { max, supported, value } = monitor[control];

          return (
            <div key={control} className="mt-2">
              {supported ? (
                <LabeledSlider
                  label={label}
                  leadingIcon={Icon}
                  min={0}
                  max={max}
                  step={1}
                  disabled={disabled}
                  value={value}
                  formatValue={(value) => `${percent({ value, max })}%`}
                  onValueChange={(value) => onChange({ [control]: value })}
                />
              ) : (
                <XStack align="center" gap={1}>
                  <Icon aria-hidden size={12} />
                  <Text tone="muted">
                    {label} not supported by this monitor
                  </Text>
                </XStack>
              )}
            </div>
          );
        })}

        {hasColor ? (
          <div className="mt-2">
            <LabeledSlider
              label="Warmth"
              leadingIcon={SunsetIcon}
              min={0}
              max={100}
              step={1}
              disabled={disabled}
              value={gainsToWarmth(monitor)}
              formatValue={(n) => (n === 0 ? 'Default' : `${n}%`)}
              onValueChange={(value) => onChange(warmthToGains(value, monitor))}
            />
          </div>
        ) : null}

        {hasNothing ? (
          <Alert className="mt-2">
            <Alert.Icon>
              <InfoIcon />
            </Alert.Icon>
            <Alert.Title>DDC/CI unavailable</Alert.Title>
            <Alert.Description>
              Enable it in this monitor&apos;s on-screen menu.
            </Alert.Description>
          </Alert>
        ) : null}
      </Card.Content>
    </Card>
  );
}

/** For a monitor that has not answered yet: its values mean nothing. */
export function PendingMonitorCard({ monitor }: { monitor: MonitorInfo }) {
  return (
    <Card>
      <Card.Content>
        <MonitorName monitor={monitor} />
        <div className="mt-2">
          <Text tone="muted">
            Reading settings over DDC/CI… Press Refresh if this persists.
          </Text>
        </div>
      </Card.Content>
    </Card>
  );
}

function MonitorName({ monitor: { id, name } }: { monitor: MonitorInfo }) {
  return (
    <Card.Title render={(props) => <h2 {...props} />} title={name} truncate>
      {name || `Monitor ${id}`}
    </Card.Title>
  );
}
