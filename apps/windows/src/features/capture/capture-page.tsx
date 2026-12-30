import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EyeIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Card } from '@pickle-ui/react/card';
import { Grid } from '@pickle-ui/react/grid';
import { Text } from '@pickle-ui/react/text';
import { YStack } from '@pickle-ui/react/y-stack';
import { PageSpinner } from '@/components/page-spinner';
import { PageStatus } from '@/components/page-status';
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
import { useActionStatus } from '@/lib/use-action-status';
import { CaptureCard } from './capture-card';
import { FolderCard } from './folder-card';

const captures = [
  {
    kind: 'fullscreen',
    name: 'Full screen',
    title: 'Fullscreen capture',
    action: 'Capture full screen',
    async start() {
      await captureFullscreen();
      return 'Captured the full screen.';
    },
  },
  {
    kind: 'area',
    name: 'Area',
    title: 'Area capture',
    action: 'Select area',
    async start() {
      await showAreaSelector();
      return 'Area selection is ready.';
    },
  },
] as const;

const noShortcuts: CaptureHotkeys = { fullscreen: '', area: '' };

async function saveShortcut(kind: CaptureAction, shortcut: string) {
  await (shortcut
    ? setCaptureHotkey(kind, shortcut)
    : clearCaptureHotkey(kind));
}

export function CapturePage() {
  const queryClient = useQueryClient();
  const result = useActionStatus();
  const [previewVisible, setPreviewVisible] = useState<boolean | null>(null);

  const query = useQuery({
    queryKey: queryKeys.captureHotkeys,
    queryFn: getCaptureHotkeys,
  });

  const shortcuts = query.data ?? noShortcuts;

  function showError(error: unknown) {
    result.set('fail', formatAppError(error));
  }

  const changeShortcut = useMutation({
    mutationFn: ({
      kind,
      shortcut,
    }: {
      kind: CaptureAction;
      name: string;
      shortcut: string;
    }) => saveShortcut(kind, shortcut),
    onSuccess(_, { kind, name, shortcut }) {
      queryClient.setQueryData<CaptureHotkeys>(
        queryKeys.captureHotkeys,
        (saved = noShortcuts) => ({ ...saved, [kind]: shortcut }),
      );
      result.set('pass', `${name} shortcut ${shortcut ? 'saved' : 'cleared'}.`);
    },
    onError: showError,
  });

  const capture = useMutation({
    mutationFn: (start: () => Promise<string>) => start(),
    onSuccess: (message) => result.set('pass', message),
    onError: showError,
  });

  const preview = useMutation({
    mutationFn: toggleCapturePreview,
    onSuccess(visible) {
      setPreviewVisible(visible);
      result.set(
        'pass',
        `Floating preview is ${visible ? 'visible' : 'hidden'}.`,
      );
    },
    onError: showError,
  });

  if (query.isPending) {
    return <PageSpinner />;
  }

  return (
    <YStack gap={4}>
      <PageStatus status={result.status}>{result.message}</PageStatus>
      <PageStatus status="warn">
        {query.isError
          ? `Could not load saved hotkeys: ${formatAppError(query.error)}`
          : null}
      </PageStatus>

      <Grid
        className="grid-cols-[repeat(auto-fit,minmax(17.5rem,1fr))]"
        gap={3}
      >
        {captures.map(({ kind, name, title, action, start }) => (
          <CaptureCard
            key={kind}
            title={title}
            action={action}
            busy={capture.isPending}
            shortcut={shortcuts[kind]}
            onCapture={() => capture.mutate(start)}
            onShortcut={(shortcut) =>
              changeShortcut.mutate({ kind, name, shortcut })
            }
          />
        ))}
      </Grid>

      <FolderCard onError={showError} />

      <Card>
        <Card.Content>
          <YStack gap={2}>
            <Text as="h2" weight="bold">
              Floating preview
            </Text>
            <Text tone="muted">
              Show or hide the capture preview window after taking a screenshot.
            </Text>
            <div className="grid">
              <Button
                aria-pressed={previewVisible ?? undefined}
                variant="secondary"
                onClick={() => preview.mutate()}
              >
                <Button.Icon icon={EyeIcon} />
                {previewVisible
                  ? 'Hide floating preview'
                  : 'Show floating preview'}
              </Button>
            </div>
          </YStack>
        </Card.Content>
      </Card>
    </YStack>
  );
}
