import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  listMonitors,
  setMonitor,
  type MonitorControl,
  type MonitorInfo,
} from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';
import { useDebouncedWrite } from '@/lib/use-debounced-write';
import { useTauriEvent } from '@/lib/use-tauri-event';
import { withValues } from './monitor-values';

// A monitor often misses the first reads right after it powers on. Read again
// until every one answers, but not forever: some never do.
const READ_INTERVAL_MS = 700;
const READ_ATTEMPTS = 8;

const queryKey = queryKeys.displayMonitors;

/** The connected monitors, and changes to them. */
export function useMonitors(onWriteError: (error: unknown) => void) {
  const queryClient = useQueryClient();
  const schedule = useDebouncedWrite();

  const query = useQuery({
    queryKey,
    queryFn: listMonitors,
    refetchInterval: ({ state }) => {
      const waiting = state.data?.some(({ ready }) => !ready);

      return waiting && state.dataUpdateCount < READ_ATTEMPTS
        ? READ_INTERVAL_MS
        : false;
    },
  });

  function patch(change: (monitors: MonitorInfo[]) => MonitorInfo[]) {
    queryClient.setQueryData<MonitorInfo[]>(
      queryKey,
      (monitors) => monitors && change(monitors),
    );
  }

  /** Sent when a brightness key on the keyboard was pressed. */
  useTauriEvent<MonitorInfo[]>('brightness-changed', ({ payload }) => {
    patch((monitors) =>
      payload.reduce(
        (list, { id, brightness }) =>
          withValues(list, id, { brightness: brightness.value }),
        monitors,
      ),
    );
  });

  function change(id: string, values: Partial<Record<MonitorControl, number>>) {
    // A read already under way would bring back the value from before the change.
    void queryClient.cancelQueries({ queryKey });
    patch((monitors) => withValues(monitors, id, values));

    const controls = Object.keys(values).join();
    schedule(`${id}:${controls}`, () => {
      void write(id, values).catch(onWriteError);
    });
  }

  return { ...query, monitors: query.data ?? [], change };
}

async function write(
  id: string,
  values: Partial<Record<MonitorControl, number>>,
) {
  for (const [control, value] of Object.entries(values)) {
    // One at a time, so that a monitor that refuses one is not sent the rest.
    // eslint-disable-next-line react-doctor/async-await-in-loop -- see above
    await setMonitor(id, control as MonitorControl, value);
  }
}
