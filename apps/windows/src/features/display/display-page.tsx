import { useState } from 'react';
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
import { MonitorCard, PendingMonitorCard } from './monitor-card';
import { describeMonitors, describePresetResult } from './monitor-values';
import { useMonitors } from './use-monitors';

export function DisplayPage() {
  const queryClient = useQueryClient();
  /** The result of the last action, shown instead of the state of the page. */
  const [result, setResult] = useState<StatusMessage | null>(null);

  const { monitors, change, flush, ...query } = useMonitors((error) =>
    setResult({ status: 'fail', message: formatAppError(error) }),
  );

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
    onStatus: setResult,
  });

  function pageStatus(): StatusMessage {
    if (query.isError) {
      return { status: 'fail', message: formatAppError(query.error) };
    }

    const status = describeMonitors(monitors);

    return presets.error && status.status !== 'idle'
      ? { status: 'warn', message: presets.error }
      : status;
  }

  if (query.isPending) {
    return <PageSpinner />;
  }

  const { status, message } = result ?? pageStatus();

  return (
    <YStack gap={4}>
      <PresetBar
        presets={presets}
        busy={presets.busy || query.isFetching}
        hasDevices={monitors.length > 0}
        onRefresh={() => {
          setResult(null);
          void query.refetch();
        }}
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
