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
import { useNotify } from '@/lib/use-notify';
import { UpdatesCard } from './updates-card';

export function SystemPage() {
  const queryClient = useQueryClient();
  const { notifyError } = useNotify();

  const startup = useQuery({
    queryKey: queryKeys.runAtStartup,
    queryFn: getRunAtStartup,
  });

  const changeStartup = useMutation({
    mutationFn: setRunAtStartup,
    onSuccess({ enabled }) {
      queryClient.setQueryData(queryKeys.runAtStartup, enabled);
    },
    onError: notifyError,
  });

  const sleep = useMutation({
    mutationFn: sleepComputer,
    onError: notifyError,
  });

  if (startup.isPending) {
    return <PageSpinner />;
  }

  return (
    <YStack gap={4}>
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
