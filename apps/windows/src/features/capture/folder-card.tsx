import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@pickle-ui/react/button';
import { SettingCard } from '@/components/setting-card';
import {
  chooseCaptureFolder,
  getCaptureFolder,
  saveCapturesToDesktop,
  type CaptureFolder,
} from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';

/** Where the preview saves a capture. */
export function FolderCard({ onError }: { onError: (error: unknown) => void }) {
  const queryClient = useQueryClient();
  const { data: folder } = useQuery({
    queryKey: queryKeys.captureFolder,
    queryFn: getCaptureFolder,
  });

  const change = useMutation({
    mutationFn: (choose: () => Promise<CaptureFolder>) => choose(),
    onSuccess: (folder) =>
      queryClient.setQueryData(queryKeys.captureFolder, folder),
    onError,
  });

  return (
    <SettingCard
      title="Save folder"
      description={folder?.path ?? 'Desktop'}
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
