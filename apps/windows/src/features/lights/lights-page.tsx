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
  saveLightPreset,
  type LightState,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { queryKeys } from '@/lib/query-keys';
import type { StatusMessage } from '@/lib/status';
import { LightCard } from './light-card';
import { describePresetResults, presetTarget } from './light-values';
import {
  fetchLights,
  withLightState,
  type LightsQueryData,
} from './lights-query';
import { ScreenSyncCard } from './screen-sync-card';

export function LightsPage() {
  const queryClient = useQueryClient();
  /** The result of the last action, shown instead of the state of the page. */
  const [result, setResult] = useState<StatusMessage | null>(null);
  /** How often a preset set each light. */
  const [presetRuns, setPresetRuns] = useState<Record<string, number>>({});
  const query = useQuery({ queryKey: queryKeys.lights, queryFn: fetchLights });
  const lights = query.data?.lights ?? [];

  const presets = usePresets({
    queryKey: queryKeys.lightPresets,
    list: getLightPresets,
    save: (name) =>
      saveLightPreset({ name, targets: lights.map(presetTarget) }),
    remove: deleteLightPreset,
    async apply(name) {
      const results = await applyLightPreset(name);
      void showPreset(results);
      return describePresetResults(name, results);
    },
    onStatus: setResult,
  });

  /** Start the cards of these lights again, without what was picked on them. */
  async function showPreset(
    results: Awaited<ReturnType<typeof applyLightPreset>>,
  ) {
    const { isSuccess } = await query.refetch();
    if (!isSuccess) return;

    setPresetRuns((runs) => {
      const next = { ...runs };

      for (const [id, error] of results) {
        if (error === null) next[id] = (runs[id] ?? 0) + 1;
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
              onApplied={(state) => rememberState(light.id, state)}
            />
          ))}
        </YStack>
      </PageSection>
    </YStack>
  );
}
