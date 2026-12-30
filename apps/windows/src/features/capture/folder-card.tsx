import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@pickle-ui/react/button';
import { SettingCard } from '@/components/setting-card';
import {
  chooseCaptureFolder,
  saveCapturesToDesktop,
  type CaptureFolder,
} from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';
import { useNotify } from '@/lib/use-notify';
import { useCaptureFolder } from './use-capture-folder';

export function FolderCard() {
  const queryClient = useQueryClient();
  const { notifyError } = useNotify();
  const { data: folder } = useCaptureFolder();

  const change = useMutation({
    mutationFn: (choose: () => Promise<CaptureFolder>) => choose(),
    onSuccess: (folder) =>
      queryClient.setQueryData(queryKeys.captureFolder, folder),
    onError: notifyError,
  });

  return (
    <SettingCard
      title="Save folder"
      description={<FolderPath path={folder?.path ?? 'Desktop'} />}
      control={
        <div className="flex gap-2">
          {folder && !folder.isDesktop ? (
            <Button
              disabled={change.isPending}
              variant="ghost"
              onClick={() => change.mutate(saveCapturesToDesktop)}
            >
              Use Desktop
            </Button>
          ) : null}
          <Button
            disabled={change.isPending}
            variant="outline"
            onClick={() => change.mutate(chooseCaptureFolder)}
          >
            Change…
          </Button>
        </div>
      }
    />
  );
}

/** Cuts a long path in the middle: its end says which folder it is. */
function FolderPath({ path }: { path: string }) {
  const end = path.lastIndexOf('\\');

  return (
    <span className="flex" title={path}>
      <span className="min-w-12 truncate">
        {path.slice(0, Math.max(end, 0))}
      </span>
      <span className="max-w-3/4 shrink-0 truncate">
        {path.slice(Math.max(end, 0))}
      </span>
    </span>
  );
}
