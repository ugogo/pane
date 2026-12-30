import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@pickle-ui/react/button';
import { Card } from '@pickle-ui/react/card';
import { Grid } from '@pickle-ui/react/grid';
import { Switch } from '@pickle-ui/react/switch';
import { Text } from '@pickle-ui/react/text';
import { XStack } from '@pickle-ui/react/x-stack';
import { YStack } from '@pickle-ui/react/y-stack';
import { PageSpinner } from '@/components/page-spinner';
import { PageStatus } from '@/components/page-status';
import { getProcessMetrics } from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';
import { formatAppError } from '@/lib/format-app-error';
import { RecentProblems } from './recent-problems';
import { useRecentProblems } from './use-recent-problems';

function fmtMb(mb: number) {
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;

  return mb < 1 ? `${Math.round(mb * 1024)} KB` : `${mb.toFixed(1)} MB`;
}

/** Without a time as long as Pane is still starting. */
function fmtMs(ms: number | null) {
  if (ms === null) return '…';

  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

export function DiagnosticsPage() {
  const [autoRefresh, setAutoRefresh] = useState(true);
  const metricsQuery = useQuery({
    queryKey: queryKeys.metrics,
    queryFn: getProcessMetrics,
    refetchInterval: autoRefresh ? 2000 : false,
  });
  const problems = useRecentProblems(autoRefresh ? 2000 : false);
  const metrics = metricsQuery.data ?? null;
  const error = metricsQuery.error
    ? formatAppError(metricsQuery.error)
    : undefined;

  if (metricsQuery.isPending || problems.isPending) {
    return <PageSpinner />;
  }

  function refresh() {
    void metricsQuery.refetch();
    void problems.refetch();
  }

  return (
    <YStack gap={4}>
      <Text tone="muted">
        Live process metrics for the running Pane instance.
      </Text>

      <PageStatus status="fail">{error}</PageStatus>

      <XStack align="center" gap={3} wrap="wrap">
        <Button variant="outline" onClick={refresh}>
          Refresh
        </Button>
        <Switch
          checked={autoRefresh}
          label="Auto-refresh"
          onCheckedChange={setAutoRefresh}
        />
      </XStack>

      {metrics ? (
        <Card>
          <Card.Content>
            <Grid
              className="grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]"
              gap={3}
            >
              <Metric label="Working set" value={fmtMb(metrics.workingSetMb)} />
              <Metric
                label="Virtual mem"
                value={fmtMb(metrics.virtualMemoryMb)}
              />
              <Metric label="Startup time" value={fmtMs(metrics.startupMs)} />
              <Metric label="PID" value={String(metrics.pid)} />
            </Grid>
          </Card.Content>
        </Card>
      ) : null}

      <RecentProblems problems={problems.data} error={problems.error} />
    </YStack>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-36 flex-1 rounded-lg border border-border bg-muted p-3">
      <Text tone="muted">{label}</Text>
      <div className="mt-1">
        <Text variant="code" weight="bold">
          {value}
        </Text>
      </div>
    </div>
  );
}
