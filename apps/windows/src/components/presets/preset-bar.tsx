import { EllipsisIcon, SaveIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Group } from '@pickle-ui/react/group';
import { Menu } from '@pickle-ui/react/menu';
import { XStack } from '@pickle-ui/react/x-stack';
import { SavePresetDialog } from './save-preset-dialog';
import type { Presets } from './use-presets';

/** The toolbar of a page with presets. */
export function PresetBar({
  presets,
  refreshing,
  hasDevices,
  onRefresh,
}: {
  presets: Presets;
  /** The rest still works: what the user does comes after the refresh. */
  refreshing: boolean;
  /** Without a device there is nothing to save or to apply a preset to. */
  hasDevices: boolean;
  onRefresh: () => void;
}) {
  const { busy } = presets;

  return (
    <XStack align="center" gap={2} wrap="wrap">
      <Button
        disabled={busy || refreshing}
        variant="outline"
        onClick={onRefresh}
      >
        Refresh
      </Button>

      {presets.names.map((name) => (
        <Group key={name} aria-label={`${name} preset`}>
          <Button
            className="max-w-70"
            disabled={busy || !hasDevices}
            title={name}
            variant="secondary"
            onClick={() => presets.apply(name)}
          >
            <span className="truncate">{name}</span>
          </Button>
          <Group.Separator />
          <Menu>
            <Menu.Trigger
              render={
                <Button
                  aria-label={`${name} preset options`}
                  disabled={busy}
                  size="icon"
                  variant="secondary"
                />
              }
            >
              <Button.Icon icon={EllipsisIcon} />
            </Menu.Trigger>
            <Menu.Content align="end">
              <Menu.Item
                disabled={!hasDevices}
                onClick={() => presets.save(name)}
              >
                <Menu.Icon icon={SaveIcon} />
                Replace with current settings
              </Menu.Item>
              <Menu.Item
                variant="destructive"
                onClick={() => presets.remove(name)}
              >
                <Menu.Icon icon={Trash2Icon} />
                Delete
              </Menu.Item>
            </Menu.Content>
          </Menu>
        </Group>
      ))}

      <SavePresetDialog
        disabled={busy || !hasDevices}
        onSave={(name) => presets.save(name)}
      />
    </XStack>
  );
}
