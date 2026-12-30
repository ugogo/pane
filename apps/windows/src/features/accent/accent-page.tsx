import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch } from '@pickle-ui/react/switch';
import { Text } from '@pickle-ui/react/text';
import { YStack } from '@pickle-ui/react/y-stack';
import { PageSpinner } from '@/components/page-spinner';
import { PageStatus } from '@/components/page-status';
import { SettingCard } from '@/components/setting-card';
import { getAccentPopupEnabled, setAccentPopupEnabled } from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';
import { useActionStatus } from '@/lib/use-action-status';
import { formatAppError } from '@/lib/format-app-error';

export function AccentPage() {
  const queryClient = useQueryClient();
  const enabledQuery = useQuery({
    queryKey: queryKeys.accentEnabled,
    queryFn: getAccentPopupEnabled,
  });
  const enabled = enabledQuery.data ?? null;
  const enabledError = enabledQuery.isError
    ? `Could not load accent preference: ${formatAppError(enabledQuery.error)}`
    : '';
  const status = useActionStatus();

  const toggle = useMutation({
    mutationFn: setAccentPopupEnabled,
    onMutate: (next: boolean) => {
      status.clear();
      const prev = enabledQuery.data;
      queryClient.setQueryData(queryKeys.accentEnabled, next);
      return { prev };
    },
    onError: (err, _next, ctx) => {
      queryClient.setQueryData(queryKeys.accentEnabled, ctx?.prev);
      status.set('fail', formatAppError(err));
    },
  });

  if (enabledQuery.isPending && enabled === null && !status.message) {
    return <PageSpinner />;
  }

  return (
    <YStack gap={4}>
      <PageStatus status={status.status}>{status.message}</PageStatus>
      <PageStatus status="fail">{enabledError}</PageStatus>

      <div className="rounded-lg border border-border bg-muted p-4">
        <YStack gap={2}>
          <Text weight="bold">How accents work</Text>
          <Text tone="muted">
            Long-press a letter key anywhere in Windows to open the accent
            picker. Example: hold <Key>a</Key> to choose <Key>à</Key>,{' '}
            <Key>â</Key>, or <Key>ä</Key>.
          </Text>
          <Text tone="muted">
            Press number keys <Key>1</Key>, <Key>2</Key>, or <Key>3</Key> to
            pick a variant, or <Key>Esc</Key> to dismiss without typing.
          </Text>
        </YStack>
      </div>

      <SettingCard
        title="Enabled"
        description="Turn the accent popup on or off system-wide."
        control={
          <Switch
            aria-label="Accent popup"
            checked={enabled ?? false}
            disabled={enabled === null}
            onCheckedChange={(next) => toggle.mutate(next)}
          />
        }
      />
    </YStack>
  );
}

function Key({ children }: { children: string }) {
  return (
    <Text as="span" variant="code">
      {children}
    </Text>
  );
}
