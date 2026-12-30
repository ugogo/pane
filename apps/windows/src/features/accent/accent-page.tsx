import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch } from '@pickle-ui/react/switch';
import { Text } from '@pickle-ui/react/text';
import { YStack } from '@pickle-ui/react/y-stack';
import { PageSpinner } from '@/components/page-spinner';
import { PageStatus } from '@/components/page-status';
import { SettingCard } from '@/components/setting-card';
import { getAccentPopupEnabled, setAccentPopupEnabled } from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';
import { useNotify } from '@/lib/use-notify';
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
  const { notifyError } = useNotify();

  const toggle = useMutation({
    mutationFn: setAccentPopupEnabled,
    onMutate: (next: boolean) => {
      const prev = enabledQuery.data;
      queryClient.setQueryData(queryKeys.accentEnabled, next);
      return { prev };
    },
    onError: (err, _next, ctx) => {
      queryClient.setQueryData(queryKeys.accentEnabled, ctx?.prev);
      notifyError(err);
    },
  });

  if (enabledQuery.isPending) {
    return <PageSpinner />;
  }

  return (
    <YStack gap={4}>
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
            Click a variant or press its number. Or move with <Key>←</Key> and{' '}
            <Key>→</Key>, then press <Key>Enter</Key>. <Key>Esc</Key> closes the
            picker without a change.
          </Text>
          <Text tone="muted">
            These letters have variants: A, C, E, I, N, O, S, U, Y and Z.
          </Text>
        </YStack>
      </div>

      <SettingCard
        title="Accent popup"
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
