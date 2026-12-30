import { CheckIcon, StarIcon } from 'lucide-react';
import { Badge } from '@pickle-ui/react/badge';
import { Button } from '@pickle-ui/react/button';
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
        className="min-w-0 flex-1 justify-start truncate"
        disabled={busy}
        type="button"
        onClick={onSelect}
      >
        {device.isDefault ? (
          <CheckIcon
            aria-hidden
            className="mr-2 size-3.5 shrink-0 text-primary"
          />
        ) : (
          <span className="mr-2 inline-block size-1.5 shrink-0 rounded-full bg-current opacity-40" />
        )}
        {device.name}
        {device.isDefault ? (
          <Badge variant="outline" className="ml-2 shrink-0">
            Default
          </Badge>
        ) : null}
      </Button>
      <Button
        aria-label={isFavorite ? 'Remove favorite' : 'Add favorite'}
        size="icon"
        disabled={busy}
        variant="ghost"
        onClick={onToggleFavorite}
      >
        <Button.Icon
          icon={StarIcon}
          fill={isFavorite ? 'currentColor' : 'none'}
        />
      </Button>
    </div>
  );
}
