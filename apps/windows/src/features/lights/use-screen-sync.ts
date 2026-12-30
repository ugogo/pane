import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ambientSyncStatus,
  getAmbientSettings,
  retuneAmbientSync,
  saveAmbientSettings,
  startAmbientSync,
  stopAmbientSync,
  type AmbientSettings,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { queryKeys } from '@/lib/query-keys';
import { useActionStatus } from '@/lib/use-action-status';
import { useDebouncedWrite } from '@/lib/use-debounced-write';

/** Percentages, except for the counts `zones` and `fps`. */
export type SyncSliders = AmbientSettings;

function toSliders(settings: AmbientSettings): SyncSliders {
  return {
    ...settings,
    brightness: Math.round(settings.brightness * 100),
    saturation: Math.round(settings.saturation * 100),
    warmth: Math.round(settings.warmth * 100),
  };
}

function fromSliders(sliders: SyncSliders): AmbientSettings {
  return {
    ...sliders,
    brightness: sliders.brightness / 100,
    saturation: sliders.saturation / 100,
    warmth: sliders.warmth / 100,
  };
}

/** Whether the strip follows the screen, and how. */
export function useScreenSync() {
  const queryClient = useQueryClient();
  const { schedule } = useDebouncedWrite({ delayMs: 500 });
  const [busy, setBusy] = useState(false);
  const result = useActionStatus();

  const statusQuery = useQuery({
    queryKey: queryKeys.ambientSync,
    queryFn: ambientSyncStatus,
    // It can stop by itself, for example when the strip is unplugged.
    refetchInterval: ({ state }) => (state.data ? 2000 : false),
  });

  const running = statusQuery.data ?? false;

  const settingsQuery = useQuery({
    queryKey: queryKeys.ambientSettings,
    queryFn: getAmbientSettings,
  });

  const [sliders, setSliders] = useState<SyncSliders>({
    brightness: 60,
    saturation: 150,
    warmth: 100,
    zones: 5,
    fps: 30,
  });

  const seeded = useRef(false);

  useEffect(() => {
    const saved = settingsQuery.data;
    if (!saved || seeded.current) return;
    seeded.current = true;
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-derived-state -- seeds the editable sliders once; they are not derived afterwards
    setSliders(toSliders(saved));
  }, [settingsQuery.data]);

  /** Show the new value, pass it to a running loop, and save it a bit later. */
  function change(patch: Partial<SyncSliders>) {
    const next = { ...sliders, ...patch };
    const settings = fromSliders(next);
    setSliders(next);

    // The query seeds the sliders on the next visit, and it never goes stale.
    queryClient.setQueryData(queryKeys.ambientSettings, settings);

    if (running) void retuneAmbientSync(settings);

    schedule('settings', () => {
      void saveAmbientSettings(settings).catch((e) =>
        result.set('fail', formatAppError(e)),
      );
    });
  }

  async function toggle() {
    const { zones, fps } = sliders;
    const zoneCount = `${zones} zone${zones === 1 ? '' : 's'}`;
    setBusy(true);

    try {
      if (running) {
        await stopAmbientSync();
        result.set('pass', 'Screen sync off.');
      } else {
        await startAmbientSync(fromSliders(sliders));
        result.set(
          'pass',
          `Syncing the strip to your screen — ${zoneCount} at ${fps} fps.`,
        );
      }

      await queryClient.invalidateQueries({ queryKey: queryKeys.ambientSync });
    } catch (e) {
      result.set('fail', formatAppError(e));
    }

    setBusy(false);
  }

  return { busy, change, result, running, sliders, toggle };
}
