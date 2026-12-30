import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  listMonitors,
  setMonitor,
  type MonitorControl,
  type MonitorInfo,
} from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';
import { useDebouncedWrite } from '@/lib/use-debounced-write';
import { withValues } from './monitor-values';

// A monitor often misses the first reads right after it powers on. Read again
// until every one answers, but not forever: some never do.
const READ_INTERVAL_MS = 700;
const READ_ATTEMPTS = 8;

const queryKey = queryKeys.displayMonitors;

/** The connected monitors, and changes to them. */
export function useMonitors(onWriteError: (error: unknown) => void) {
  const queryClient = useQueryClient();
  const { schedule, flush } = useDebouncedWrite({ live: true });

  const query = useQuery({
    queryKey,
    queryFn: listMonitors,
    refetchInterval: ({ state }) => {
      return isWaiting(state.data) && state.dataUpdateCount < READ_ATTEMPTS
        ? READ_INTERVAL_MS
        : false;
    },
  });

  function change(id: string, values: Partial<Record<MonitorControl, number>>) {
    // A read already under way would bring back the value from before the change.
    void queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<MonitorInfo[]>(
      queryKey,
      (monitors) => monitors && withValues(monitors, id, values),
    );

    const controls = Object.keys(values).join();
    schedule(`${id}:${controls}`, () => write(id, values).catch(onWriteError));
  }

  return {
    ...query,
    monitors: query.data ?? [],
    waiting: isWaiting(query.data),
    change,
    flush,
  };
}

/** Whether a monitor has not answered yet. */
function isWaiting(monitors: MonitorInfo[] = []) {
  return monitors.some(({ ready }) => !ready);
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
