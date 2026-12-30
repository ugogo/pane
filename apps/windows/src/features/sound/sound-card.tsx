import { MicIcon, MicOffIcon, Volume2Icon, VolumeXIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Card } from '@pickle-ui/react/card';
import { ScrollArea } from '@pickle-ui/react/scroll-area';
import { Text } from '@pickle-ui/react/text';
import { XStack } from '@pickle-ui/react/x-stack';
import { LabeledSlider } from '@/components/labeled-slider';
import type { AudioDirection, Volume } from '@/lib/commands';
import { pressed } from '@/lib/pressed';
import { AudioDeviceRow } from './audio-device-row';
import { orderDevices } from './favorites';
import type { Sound } from './sound-query';
import { toPercent } from './volume';

const directions = {
  output: {
    label: 'Output',
    muteLabel: 'Toggle output mute',
    icon: Volume2Icon,
    mutedIcon: VolumeXIcon,
  },
  input: {
    label: 'Input',
    muteLabel: 'Toggle input mute',
    icon: MicIcon,
    mutedIcon: MicOffIcon,
  },
};

export function SoundCard({
  direction,
  sound: { devices, volume },
  favorites,
  busy,
  onSelect,
  onToggleFavorite,
  onMute,
  onVolume,
}: {
  direction: AudioDirection;
  sound: Sound;
  favorites: Set<string>;
  busy: boolean;
  onSelect: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onMute: (volume: Volume) => void;
  onVolume: (volume: Volume) => void;
}) {
  const { label, muteLabel, icon, mutedIcon } = directions[direction];

  return (
    <Card>
      <Card.Content>
        <Text as="h2" weight="bold">
          {label}
        </Text>

        {devices.length === 0 ? (
          <div className="mt-3">
            <Text tone="muted">No devices.</Text>
          </div>
        ) : (
          <ScrollArea
            className="mt-3 rounded-lg border border-border"
            classNames={{ viewport: 'max-h-43' }}
          >
            {orderDevices(devices, favorites).map((device, index) => (
              <AudioDeviceRow
                key={device.id}
                busy={busy}
                device={device}
                isFavorite={favorites.has(device.id)}
                showTopBorder={index > 0}
                onSelect={() => {
                  if (!device.isDefault) onSelect(device.id);
                }}
                onToggleFavorite={() => onToggleFavorite(device.id)}
              />
            ))}
          </ScrollArea>
        )}

        {volume ? (
          <div className="mt-3">
            <XStack align="center" gap={2.5}>
              <Button
                aria-label={muteLabel}
                {...pressed(volume.muted)}
                size="icon"
                variant="secondary"
                onClick={() => onMute({ ...volume, muted: !volume.muted })}
              >
                <Button.Icon icon={volume.muted ? mutedIcon : icon} />
              </Button>
              <div className="min-w-0 flex-1">
                <LabeledSlider
                  label="Volume"
                  min={0}
                  max={100}
                  step={1}
                  value={toPercent(volume.volume)}
                  formatValue={(n) => (volume.muted ? 'Muted' : `${n}%`)}
                  onValueChange={(percent) =>
                    onVolume({ ...volume, volume: percent / 100 })
                  }
                />
              </div>
            </XStack>
          </div>
        ) : (
          <div className="mt-2">
            <Text tone="muted">No volume control available.</Text>
          </div>
        )}
      </Card.Content>
    </Card>
  );
}
