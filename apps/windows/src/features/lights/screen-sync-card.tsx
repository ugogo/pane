import { useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon, MonitorIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Card } from '@pickle-ui/react/card';
import { Switch } from '@pickle-ui/react/switch';
import { Text } from '@pickle-ui/react/text';
import { XStack } from '@pickle-ui/react/x-stack';
import { StatusText } from '@/components/status-ui';
import { LabeledSlider } from '@/components/labeled-slider';
import { useScreenSync, type SyncSliders } from './use-screen-sync';

const fields: {
  key: keyof SyncSliders;
  label: string;
  min: number;
  max: number;
  step: number;
  formatValue?: (value: number) => string;
}[] = [
  { key: 'brightness', label: 'Brightness', min: 0, max: 100, step: 1 },
  { key: 'saturation', label: 'Saturation', min: 100, max: 300, step: 5 },
  { key: 'warmth', label: 'Warmth', min: 0, max: 200, step: 1 },
  {
    key: 'zones',
    label: 'Zones',
    min: 1,
    max: 10,
    step: 1,
    formatValue: (n) => (n === 1 ? '1 (single color)' : String(n)),
  },
  {
    key: 'fps',
    label: 'Frame rate',
    min: 5,
    max: 60,
    step: 1,
    formatValue: (n) => `${n} fps`,
  },
];

export function ScreenSyncCard() {
  const { busy, change, result, running, sliders, toggle } = useScreenSync();
  const [expanded, setExpanded] = useState(false);

  return (
    <Card>
      <Card.Content>
        <XStack align="center" gap={3}>
          <div className="flex size-8 items-center justify-center rounded-lg border border-border bg-muted">
            <MonitorIcon size={16} aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <Text weight="bold" truncate>
              Screen sync
            </Text>
            <Text tone="muted" truncate>
              DX Light strip follows your screen's color
            </Text>
          </div>
          <Switch
            checked={running}
            disabled={busy}
            aria-label="Screen sync"
            onCheckedChange={() => void toggle()}
          />
        </XStack>

        <div className="mt-2">
          <Button variant="ghost" onClick={() => setExpanded((v) => !v)}>
            {expanded ? (
              <Button.Icon icon={ChevronDownIcon} />
            ) : (
              <Button.Icon icon={ChevronRightIcon} />
            )}
            Adjust
          </Button>
        </div>

        {expanded ? (
          <div className="mt-3">
            <XStack align="end" gap={3} wrap="wrap">
              {fields.map(({ key, ...field }) => (
                <div key={key} className="min-w-40 flex-1">
                  <LabeledSlider
                    {...field}
                    value={sliders[key]}
                    onValueChange={(value) => change({ [key]: value })}
                  />
                </div>
              ))}
            </XStack>
          </div>
        ) : null}

        {result.message ? (
          <StatusText status={result.status}>{result.message}</StatusText>
        ) : null}
      </Card.Content>
    </Card>
  );
}
