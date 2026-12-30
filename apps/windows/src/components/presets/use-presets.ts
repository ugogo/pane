import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { Toast } from '@pickle-ui/react/toast';
import { formatAppError } from '@/lib/format-app-error';
import type { StatusMessage } from '@/lib/status';
import { useNotify } from '@/lib/use-notify';

/** How long a change can be taken back, in milliseconds. */
const UNDO_TIME = 8000;

interface PresetActions<Preset> {
  queryKey: QueryKey;
  list: () => Promise<Preset[]>;
  /** Save the current settings under a name. Returns every preset. */
  save: (name: string) => Promise<Preset[]>;
  /** Returns the presets that are left. */
  remove: (name: string) => Promise<Preset[]>;
  /** Bring back one that was deleted or replaced. Returns every preset. */
  restore: (name: string) => Promise<Preset[]>;
  /** Returns what the page does not show by itself. */
  apply: (name: string) => Promise<StatusMessage>;
}

export function usePresets<Preset extends { name: string }>({
  queryKey,
  list,
  save,
  remove,
  restore,
  apply,
}: PresetActions<Preset>) {
  const queryClient = useQueryClient();
  const toasts = Toast.useToast();
  const { notify, notifyError } = useNotify();
  const query = useQuery({ queryKey, queryFn: list });

  const action = useMutation({
    mutationFn: (run: () => Promise<StatusMessage>) => run(),
    onSuccess: notify,
    onError: notifyError,
  });

  const names = query.data?.map((preset) => preset.name) ?? [];

  function offerUndo(name: string, title: string) {
    const id = toasts.add({
      title,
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

  async function store(name: string): Promise<StatusMessage> {
    queryClient.setQueryData(queryKey, await save(name));

    const isKnown = names.some(
      (known) => known.toLowerCase() === name.toLowerCase(),
    );

    // A new one shows in the toolbar.
    if (isKnown) offerUndo(name, `Updated "${name}" to current settings.`);

    return { status: 'idle', message: '' };
  }

  return {
    names,
    busy: action.isPending,
    pending: query.isPending,
    error: query.isError
      ? `Could not load presets: ${formatAppError(query.error)}`
      : '',
    apply: (name: string) => action.mutate(() => apply(name)),
    /** Replaces one that has this name. */
    save: (name: string) => action.mutate(() => store(name)),
    remove: (name: string) =>
      action.mutate(async () => {
        queryClient.setQueryData(queryKey, await remove(name));
        offerUndo(name, `Deleted "${name}"`);

        return { status: 'idle', message: '' };
      }),
  };
}

export type Presets = ReturnType<typeof usePresets>;
