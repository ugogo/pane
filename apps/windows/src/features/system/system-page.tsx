import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoonIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Switch } from '@pickle-ui/react/switch';
import { YStack } from '@pickle-ui/react/y-stack';
import { PageSpinner } from '@/components/page-spinner';
import { PageSection } from '@/components/page-section';
import { PageStatus } from '@/components/page-status';
import { SettingCard } from '@/components/setting-card';
import {
  getRunAtStartup,
  setRunAtStartup,
  sleepComputer,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { queryKeys } from '@/lib/query-keys';
import { useActionStatus } from '@/lib/use-action-status';
import { UpdatesCard } from './updates-card';

export function SystemPage() {
  const queryClient = useQueryClient();
  const result = useActionStatus();

  const startup = useQuery({
    queryKey: queryKeys.runAtStartup,
    queryFn: getRunAtStartup,
  });

  function showError(error: unknown) {
    result.set('fail', formatAppError(error));
  }

  const changeStartup = useMutation({
    mutationFn: setRunAtStartup,
    onMutate: () => result.clear(),
    onSuccess({ enabled }) {
      queryClient.setQueryData(queryKeys.runAtStartup, enabled);
      result.set('pass', 'Startup preference saved.');
    },
    onError: showError,
  });

  const sleep = useMutation({
    mutationFn: sleepComputer,
    onMutate: () => result.clear(),
    onError: showError,
  });

  if (startup.isPending) {
    return <PageSpinner />;
  }

  return (
    <YStack gap={4}>
      <PageStatus status={result.status}>{result.message}</PageStatus>
      <PageStatus status="fail">
        {startup.isError
          ? `Could not load startup preference: ${formatAppError(startup.error)}`
          : null}
      </PageStatus>

      <PageSection title="Launch">
        <SettingCard
          title="Start with Windows"
          description={
            __DEV__
              ? 'Disabled in dev so the debug binary is not registered.'
              : 'Keep capture and accents available after sign-in.'
          }
          control={
            <Switch
              aria-label="Start with Windows"
              checked={startup.data ?? false}
              disabled={startup.isError || __DEV__}
              onCheckedChange={(enabled) => changeStartup.mutate(enabled)}
            />
          }
        />
      </PageSection>

      <PageSection title="Updates">
        <UpdatesCard />
      </PageSection>

      <PageSection title="Power">
        <SettingCard
          title="Sleep computer"
          description="Put Windows into sleep mode now."
          control={
            <Button variant="outline" onClick={() => sleep.mutate()}>
              <Button.Icon icon={MoonIcon} />
              Sleep
            </Button>
          }
        />
      </PageSection>
    </YStack>
  );
}
