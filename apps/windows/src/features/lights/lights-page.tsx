import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { YStack } from '@pickle-ui/react/y-stack';
import { PageSpinner } from '@/components/page-spinner';
import { PageSection } from '@/components/page-section';
import { PageStatus } from '@/components/page-status';
import { PresetBar } from '@/components/presets/preset-bar';
import { usePresets } from '@/components/presets/use-presets';
import {
  applyLightPreset,
  deleteLightPreset,
  getLightPresets,
  restoreLightPreset,
  saveLightPreset,
  type LightPresetResult,
  type LightState,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { queryKeys } from '@/lib/query-keys';
import type { StatusMessage } from '@/lib/status';
import { useDebouncedWrite } from '@/lib/use-debounced-write';
import { LightCard } from './light-card';
import { describePresetResults } from './light-values';
import {
  fetchLights,
  withLightState,
  type LightsQueryData,
} from './lights-query';
import { ScreenSyncCard } from './screen-sync-card';

export function LightsPage() {
  const queryClient = useQueryClient();
  const writes = useDebouncedWrite({ live: true });
  /** The result of the last action, shown instead of the state of the page. */
  const [result, setResult] = useState<StatusMessage | null>(null);
  /** How often a preset set each light. */
  const [presetRuns, setPresetRuns] = useState<Record<string, number>>({});
  const query = useQuery({ queryKey: queryKeys.lights, queryFn: fetchLights });
  const lights = query.data?.lights ?? [];

  const presets = usePresets({
    queryKey: queryKeys.lightPresets,
    list: getLightPresets,
    async save(name) {
      await writes.flush();
      return saveLightPreset(name);
    },
    remove: deleteLightPreset,
    restore: restoreLightPreset,
    async apply(name) {
      await writes.flush();
      const results = await applyLightPreset(name);
      showPreset(results);
      return describePresetResults(name, results);
    },
    onStatus: setResult,
  });

  /** Start the cards of these lights again, without what was picked on them. */
  function showPreset(results: LightPresetResult[]) {
    for (const { id, state } of results) {
      if (state) rememberState(id, state);
    }

    setPresetRuns((runs) => {
      const next = { ...runs };

      for (const { id, state } of results) {
        if (state) next[id] = (runs[id] ?? 0) + 1;
      }

      return next;
    });
  }

  function pageStatus(): StatusMessage {
    if (query.isError) {
      return { status: 'fail', message: formatAppError(query.error) };
    }

    return presets.error
      ? { status: 'warn', message: presets.error }
      : (query.data?.scan ?? { status: 'idle', message: '' });
  }

  function rememberState(id: string, state: LightState) {
    queryClient.setQueryData<LightsQueryData>(
      queryKeys.lights,
      (data) => data && withLightState(data, id, state),
    );
  }

  if (query.isPending) {
    return <PageSpinner />;
  }

  const { status, message } = result ?? pageStatus();

  return (
    <YStack gap={4}>
      <PresetBar
        presets={presets}
        busy={presets.busy || presets.loading || query.isFetching}
        hasDevices={lights.length > 0}
        onRefresh={() => {
          setResult(null);
          void query.refetch();
        }}
      />

      <PageStatus status={status}>{message}</PageStatus>

      {lights.some(({ id }) => id === 'dxlight') ? (
        <PageSection title="Ambient">
          <ScreenSyncCard />
        </PageSection>
      ) : null}

      <PageSection title="Devices">
        <YStack gap={3}>
          {lights.map((light) => (
            <LightCard
              key={`${light.id} ${presetRuns[light.id] ?? 0}`}
              light={light}
              writes={writes}
              onChanged={(state) => rememberState(light.id, state)}
            />
          ))}
        </YStack>
      </PageSection>
    </YStack>
  );
}
