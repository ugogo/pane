import { MicIcon, MicOffIcon, Volume2Icon, VolumeXIcon } from 'lucide-react';
import { Card } from '@pickle-ui/react/card';
import { ScrollArea } from '@pickle-ui/react/scroll-area';
import { Text } from '@pickle-ui/react/text';
import { Toggle } from '@pickle-ui/react/toggle';
import { XStack } from '@pickle-ui/react/x-stack';
import { LabeledSlider } from '@/components/labeled-slider';
import type { AudioDirection, Volume } from '@/lib/commands';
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
        <Card.Title render={(props) => <h2 {...props} />}>{label}</Card.Title>

        {devices.length === 0 ? (
          <div className="mt-3">
            <Text tone="muted">No devices.</Text>
          </div>
        ) : (
          <ScrollArea
            className="mt-3 rounded-lg border border-border"
            classNames={{ viewport: 'max-h-46' }}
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
              <Toggle
                aria-label={muteLabel}
                pressed={volume.muted}
                size="icon"
                variant="secondary"
                onPressedChange={(muted) => onMute({ ...volume, muted })}
              >
                <Toggle.Icon icon={volume.muted ? mutedIcon : icon} />
              </Toggle>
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
