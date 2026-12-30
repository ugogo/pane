import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { formatAppError } from '@/lib/format-app-error';
import type { StatusMessage } from '@/lib/status';

interface PresetActions<Preset> {
  queryKey: QueryKey;
  list: () => Promise<Preset[]>;
  /** Save the current settings under a name. Returns every preset. */
  save: (name: string) => Promise<Preset[]>;
  /** Returns the presets that are left. */
  remove: (name: string) => Promise<Preset[]>;
  /** Returns what to tell the user. */
  apply: (name: string) => Promise<StatusMessage>;
  onStatus: (status: StatusMessage) => void;
}

export function usePresets<Preset extends { name: string }>({
  queryKey,
  list,
  save,
  remove,
  apply,
  onStatus,
}: PresetActions<Preset>) {
  const queryClient = useQueryClient();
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
      action.mutate(() => store(remove(name), `Deleted "${name}".`)),
  };
}

export type Presets = ReturnType<typeof usePresets>;
