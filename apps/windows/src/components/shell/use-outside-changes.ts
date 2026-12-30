import { useQueryClient } from '@tanstack/react-query';
import { withValues } from '@/features/display/monitor-values';
import type { SoundQueryData } from '@/features/sound/sound-query';
import { toPercent } from '@/features/sound/volume';
import type { MonitorInfo, VolumeChange } from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';
import { useNotify } from '@/lib/use-notify';
import { useTauriEvent } from '@/lib/use-tauri-event';

/**
 * Keeps what the pages show true when something else changes it: the tray menu, a
 * key on the keyboard or Windows. It runs on every page, because a page keeps its
 * data while another one is open.
 */
export function useOutsideChanges() {
  const queryClient = useQueryClient();
  const { notify } = useNotify();

  /** The tray menu applied a preset. */
  useTauriEvent<MonitorInfo[]>('monitors-changed', ({ payload }) => {
    // A read already under way would bring back the values from before.
    void queryClient.cancelQueries({ queryKey: queryKeys.displayMonitors });
    queryClient.setQueryData(queryKeys.displayMonitors, payload);
  });

  /** The tray menu changed the lights, or screen sync went on by itself. */
  useTauriEvent('lights-changed', () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.lights });
    void queryClient.invalidateQueries({ queryKey: queryKeys.ambientSync });
  });

  /** A brightness key was pressed. */
  useTauriEvent<MonitorInfo[]>('brightness-changed', ({ payload }) => {
    queryClient.setQueryData<MonitorInfo[]>(
      queryKeys.displayMonitors,
      (monitors) =>
        monitors &&
        payload.reduce(
          (list, { id, brightness }) =>
            withValues(list, id, { brightness: brightness.value }),
          monitors,
        ),
    );
  });

  /** Someone can have used the buttons of a monitor since it was closed. */
  useTauriEvent('window-reopened', () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.displayMonitors });
    void queryClient.invalidateQueries({ queryKey: queryKeys.lights });
  });

  useTauriEvent(
    'audio-devices-changed',
    () => void queryClient.invalidateQueries({ queryKey: queryKeys.sound }),
  );

  useTauriEvent<VolumeChange>('audio-volume-changed', ({ payload }) => {
    const { direction, ...volume } = payload;

    queryClient.setQueryData<SoundQueryData>(queryKeys.sound, (sound) => {
      const shown = sound?.[direction].volume;

      // Windows reports our own changes too, rounded: they would move the slider.
      const isSame =
        shown?.muted === volume.muted &&
        toPercent(shown.volume) === toPercent(volume.volume);

      return !sound || isSame
        ? sound
        : { ...sound, [direction]: { ...sound[direction], volume } };
    });
  });

  /** An action of the tray menu did not work, or only in part. */
  useTauriEvent<string>('tray-notice', ({ payload }) =>
    notify({ status: 'fail', message: payload }),
  );
}
