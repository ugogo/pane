import { useId, useState } from 'react';
import { ChevronRightIcon, MonitorIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Card } from '@pickle-ui/react/card';
import { Switch } from '@pickle-ui/react/switch';
import { Text } from '@pickle-ui/react/text';
import { XStack } from '@pickle-ui/react/x-stack';
import { LabeledSlider } from '@/components/labeled-slider';
import { cn } from '@/lib/cn';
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
  const { busy, change, running, sliders, toggle } = useScreenSync();
  const [expanded, setExpanded] = useState(false);
  const settingsId = useId();

  return (
    <Card>
      <Card.Content>
        <XStack align="center" gap={3}>
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted">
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
          <Button
            aria-controls={settingsId}
            aria-expanded={expanded}
            variant="ghost"
            onClick={() => setExpanded((v) => !v)}
          >
            <Button.Icon
              icon={ChevronRightIcon}
              className={cn(
                'transition-[rotate] ease-out-strong motion-reduce:transition-none',
                expanded && 'rotate-90',
              )}
            />
            Adjust
          </Button>
        </div>

        <div
          className={cn(
            'grid transition-[grid-template-rows,opacity,visibility] duration-(--duration-long) ease-out-strong motion-reduce:transition-[opacity,visibility]',
            expanded
              ? 'grid-rows-[1fr]'
              : 'invisible grid-rows-[0fr] opacity-0',
          )}
          id={settingsId}
        >
          {/* The margins make room for the shadow and the outline of a handle. */}
          <div className="-mx-3 min-h-0 overflow-hidden px-3">
            <div className="pt-3 pb-1">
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
          </div>
        </div>
      </Card.Content>
    </Card>
  );
}
