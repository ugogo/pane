import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { Toast } from '@pickle-ui/react/toast';
import { formatAppError } from '@/lib/format-app-error';
import type { StatusMessage } from '@/lib/status';

/** How long a deletion can be taken back, in milliseconds. */
const UNDO_TIME = 8000;

interface PresetActions<Preset> {
  queryKey: QueryKey;
  list: () => Promise<Preset[]>;
  /** Save the current settings under a name. Returns every preset. */
  save: (name: string) => Promise<Preset[]>;
  /** Returns the presets that are left. */
  remove: (name: string) => Promise<Preset[]>;
  /** Bring a deleted one back. Returns every preset. */
  restore: (name: string) => Promise<Preset[]>;
  /** Returns what to tell the user. */
  apply: (name: string) => Promise<StatusMessage>;
  onStatus: (status: StatusMessage) => void;
}

export function usePresets<Preset extends { name: string }>({
  queryKey,
  list,
  save,
  remove,
  restore,
  apply,
  onStatus,
}: PresetActions<Preset>) {
  const queryClient = useQueryClient();
  const toasts = Toast.useToast();
  const query = useQuery({ queryKey, queryFn: list });

  const action = useMutation({
    mutationFn: (run: () => Promise<StatusMessage>) => run(),
    onMutate: () => onStatus({ status: 'idle', message: '' }),
    onSuccess: onStatus,
    onError: (e) => onStatus({ status: 'fail', message: formatAppError(e) }),
  });

  async function store(change: Promise<Preset[]>, message: string) {
    queryClient.setQueryData(queryKey, await change);
    return { status: 'pass' as const, message };
  }

  function offerUndo(name: string) {
    const id = toasts.add({
      title: `Deleted "${name}"`,
      timeout: UNDO_TIME,
      actionProps: {
        children: 'Undo',
        onClick() {
          toasts.close(id);
          void undo(name);
        },
      },
    });
  }

  /** The user can be on another page by now, so a toast says what went wrong. */
  async function undo(name: string) {
    try {
      queryClient.setQueryData(queryKey, await restore(name));
    } catch (e) {
      toasts.add({
        type: 'error',
        title: `Could not bring "${name}" back`,
        description: formatAppError(e),
      });
    }
  }

  return {
    names: query.data?.map((preset) => preset.name) ?? [],
    busy: action.isPending,
    loading: query.isFetching,
    error: query.isError
      ? `Could not load presets: ${formatAppError(query.error)}`
      : '',
    apply: (name: string) => action.mutate(() => apply(name)),
    save: (name: string) =>
      action.mutate(() => store(save(name), `Saved "${name}".`)),
    update: (name: string) =>
      action.mutate(() =>
        store(save(name), `Updated "${name}" to current settings.`),
      ),
    remove: (name: string) =>
      action.mutate(async () => {
        queryClient.setQueryData(queryKey, await remove(name));
        offerUndo(name);

        return { status: 'idle', message: '' };
      }),
  };
}

export type Presets = ReturnType<typeof usePresets>;
