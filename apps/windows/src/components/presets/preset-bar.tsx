import { RotateCcwIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { XStack } from '@pickle-ui/react/x-stack';
import { SavePresetDialog } from './save-preset-dialog';
import type { Presets } from './use-presets';

/** The toolbar of a page with presets. */
export function PresetBar({
  presets,
  busy,
  hasDevices,
  onRefresh,
}: {
  presets: Presets;
  busy: boolean;
  /** Without a device there is nothing to save or to apply a preset to. */
  hasDevices: boolean;
  onRefresh: () => void;
}) {
  return (
    <XStack align="center" gap={2} wrap="wrap">
      <Button disabled={busy} variant="outline" onClick={onRefresh}>
        Refresh
      </Button>

      {presets.names.map((name) => (
        <XStack key={name} gap={0.5}>
          <Button
            disabled={busy || !hasDevices}
            variant="secondary"
            onClick={() => presets.apply(name)}
          >
            {name}
          </Button>
          <Button
            aria-label={`Update ${name} preset`}
            size="icon"
            disabled={busy || !hasDevices}
            variant="ghost"
            onClick={() => presets.update(name)}
          >
            <Button.Icon icon={RotateCcwIcon} />
          </Button>
          <Button
            aria-label={`Delete ${name} preset`}
            size="icon"
            disabled={busy}
            variant="ghost"
            onClick={() => presets.remove(name)}
          >
            <Button.Icon icon={Trash2Icon} />
          </Button>
        </XStack>
      ))}

      <SavePresetDialog
        disabled={busy || !hasDevices}
        onSave={(name) => presets.save(name)}
      />
    </XStack>
  );
}
