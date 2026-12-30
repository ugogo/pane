import { useQueryClient } from '@tanstack/react-query';
import { YStack } from '@pickle-ui/react/y-stack';
import { PageSpinner } from '@/components/page-spinner';
import { PageStatus } from '@/components/page-status';
import { PresetBar } from '@/components/presets/preset-bar';
import { usePresets } from '@/components/presets/use-presets';
import {
  applyMonitorPreset,
  deleteMonitorPreset,
  getMonitorPresets,
  restoreMonitorPreset,
  saveMonitorPreset,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { queryKeys } from '@/lib/query-keys';
import type { StatusMessage } from '@/lib/status';
import { useNotify } from '@/lib/use-notify';
import { MonitorCard, PendingMonitorCard } from './monitor-card';
import { describeMonitors, describePresetResult } from './monitor-values';
import { useMonitors } from './use-monitors';

export function DisplayPage() {
  const queryClient = useQueryClient();
  const { notifyError } = useNotify();
  const { monitors, change, flush, waiting, ...query } =
    useMonitors(notifyError);

  const presets = usePresets({
    queryKey: queryKeys.displayPresets,
    list: getMonitorPresets,
    async save(name) {
      await flush();
      return saveMonitorPreset(name);
    },
    remove: deleteMonitorPreset,
    restore: restoreMonitorPreset,
    async apply(name) {
      await flush();
      const { monitors, refused } = await applyMonitorPreset(name);
      queryClient.setQueryData(queryKeys.displayMonitors, monitors);
      return describePresetResult(name, refused);
    },
  });

  function pageStatus(): StatusMessage {
    if (query.isError) {
      return { status: 'fail', message: formatAppError(query.error) };
    }

    return presets.error
      ? { status: 'warn', message: presets.error }
      : describeMonitors(monitors);
  }

  if (query.isPending || presets.pending) {
    return <PageSpinner />;
  }

  const { status, message } = pageStatus();

  return (
    <YStack gap={4}>
      <PresetBar
        presets={presets}
        // While a monitor does not answer, Pane reads them all again and again.
        busy={presets.busy || (query.isFetching && !waiting)}
        hasDevices={monitors.length > 0}
        onRefresh={() => void query.refetch()}
      />

      <PageStatus status={status}>{message}</PageStatus>

      <YStack gap={3}>
        {monitors.map((monitor) =>
          monitor.ready ? (
            <MonitorCard
              key={monitor.id}
              monitor={monitor}
              disabled={presets.busy}
              onChange={(values) => change(monitor.id, values)}
            />
          ) : (
            <PendingMonitorCard key={monitor.id} monitor={monitor} />
          ),
        )}
      </YStack>
    </YStack>
  );
}
