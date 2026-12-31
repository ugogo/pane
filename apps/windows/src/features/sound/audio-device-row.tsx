import { CheckIcon, StarIcon } from 'lucide-react';
import { Badge } from '@pickle-ui/react/badge';
import { Button } from '@pickle-ui/react/button';
import { Toggle } from '@pickle-ui/react/toggle';
import { Hint } from '@/components/hint';
import { cn } from '@/lib/cn';
import type { AudioDevice } from '@/lib/commands';

export function AudioDeviceRow({
  device,
  busy,
  isFavorite,
  showTopBorder,
  onSelect,
  onToggleFavorite,
}: {
  device: AudioDevice;
  busy: boolean;
  isFavorite: boolean;
  showTopBorder: boolean;
  onSelect: () => void;
  onToggleFavorite: () => void;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 px-2 py-2',
        showTopBorder && 'border-t border-border',
        device.isDefault && 'bg-accent',
      )}
    >
      <Button
        variant="ghost"
        className="min-w-0 flex-1 justify-start"
        disabled={busy}
        title={device.name}
        type="button"
        onClick={onSelect}
      >
        <span className="flex size-3.5 shrink-0 items-center justify-center">
          {device.isDefault ? (
            <CheckIcon aria-hidden className="size-full text-primary" />
          ) : (
            <span className="size-1.5 rounded-full bg-current opacity-40" />
          )}
        </span>
        <span className="truncate">{device.name}</span>
        {device.isDefault ? (
          <Badge variant="outline" className="shrink-0">
            Default
          </Badge>
        ) : null}
      </Button>
      <Hint text={isFavorite ? 'Remove from favorites' : 'Add to favorites'}>
        <Toggle
          aria-label={`Favorite ${device.name}`}
          disabled={busy}
          pressed={isFavorite}
          size="icon"
          variant="ghost"
          onPressedChange={onToggleFavorite}
        >
          <Toggle.Icon
            icon={StarIcon}
            fill={isFavorite ? 'currentColor' : 'none'}
          />
        </Toggle>
      </Hint>
    </div>
  );
}
