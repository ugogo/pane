import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EyeIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Grid } from '@pickle-ui/react/grid';
import { YStack } from '@pickle-ui/react/y-stack';
import { PageSpinner } from '@/components/page-spinner';
import { PageStatus } from '@/components/page-status';
import { SettingCard } from '@/components/setting-card';
import {
  captureFullscreen,
  clearCaptureHotkey,
  getCaptureHotkeys,
  setCaptureHotkey,
  showAreaSelector,
  toggleCapturePreview,
  type CaptureAction,
  type CaptureHotkeys,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { queryKeys } from '@/lib/query-keys';
import { useNotify } from '@/lib/use-notify';
import { CaptureCard } from './capture-card';
import { FolderCard } from './folder-card';
import { OptionCards } from './option-cards';
import { keyLabels } from './shortcut';
import { useCaptureFolder } from './use-capture-folder';
import { useCaptureOptions } from './use-capture-options';

const captures = [
  {
    kind: 'fullscreen',
    title: 'Full screen capture',
    action: 'Capture full screen',
    start: captureFullscreen,
  },
  {
    kind: 'area',
    title: 'Area capture',
    action: 'Select area',
    start: showAreaSelector,
  },
] as const;

const noShortcuts: CaptureHotkeys = {
  fullscreen: '',
  area: '',
  inactive: [],
};

function describeInactive(shortcuts: CaptureHotkeys) {
  const taken = shortcuts.inactive.map((kind) =>
    keyLabels(shortcuts[kind]).join('+'),
  );

  if (taken.length === 0) return null;

  return `Another app already uses ${taken.join(' and ')}. Close that app and start Pane again, or choose another shortcut.`;
}

async function saveShortcut(kind: CaptureAction, shortcut: string) {
  await (shortcut
    ? setCaptureHotkey(kind, shortcut)
    : clearCaptureHotkey(kind));
}

export function CapturePage() {
  const queryClient = useQueryClient();
  const { notifyError } = useNotify();
  const folder = useCaptureFolder();
  const options = useCaptureOptions();

  const query = useQuery({
    queryKey: queryKeys.captureHotkeys,
    queryFn: getCaptureHotkeys,
  });

  const shortcuts = query.data ?? noShortcuts;

  const changeShortcut = useMutation({
    mutationFn: ({
      kind,
      shortcut,
    }: {
      kind: CaptureAction;
      shortcut: string;
    }) => saveShortcut(kind, shortcut),
    onSuccess(_, { kind, shortcut }) {
      queryClient.setQueryData<CaptureHotkeys>(
        queryKeys.captureHotkeys,
        (saved = noShortcuts) => ({
          ...saved,
          [kind]: shortcut,
          // Rust refuses one that another app holds.
          inactive: saved.inactive.filter((action) => action !== kind),
        }),
      );
    },
    onError: notifyError,
  });

  const capture = useMutation({
    mutationFn: (start: () => Promise<void>) => start(),
    onError: notifyError,
  });

  const preview = useMutation({
    mutationFn: toggleCapturePreview,
    onError: notifyError,
  });

  if (query.isPending || folder.isPending || options.isPending) {
    return <PageSpinner />;
  }

  return (
    <YStack gap={4}>
      <PageStatus status="warn">
        {query.isError
          ? `Could not load saved hotkeys: ${formatAppError(query.error)}`
          : describeInactive(shortcuts)}
      </PageStatus>

      <Grid
        className="grid-cols-[repeat(auto-fit,minmax(17.5rem,1fr))]"
        gap={3}
      >
        {captures.map(({ kind, title, action, start }) => (
          <CaptureCard
            key={kind}
            title={title}
            action={action}
            busy={capture.isPending}
            shortcut={shortcuts[kind]}
            onCapture={() => capture.mutate(start)}
            onShortcut={(shortcut) => changeShortcut.mutate({ kind, shortcut })}
          />
        ))}
      </Grid>

      <OptionCards />
      <FolderCard />

      <SettingCard
        title="Floating preview"
        description="Shows the last capture again, or hides it."
        control={
          <Button variant="outline" onClick={() => preview.mutate()}>
            <Button.Icon icon={EyeIcon} />
            Show or hide
          </Button>
        }
      />
    </YStack>
  );
}
