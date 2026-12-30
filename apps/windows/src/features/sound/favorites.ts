import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getFavoriteDevices,
  setFavoriteDevices,
  type AudioDevice,
} from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';
import { useNotify } from '@/lib/use-notify';

const queryKey = queryKeys.favoriteDevices;

/** The devices marked as a favorite, by id. The tray menu lists them first too. */
export function useFavorites() {
  const queryClient = useQueryClient();
  const { notifyError } = useNotify();
  const query = useQuery({ queryKey, queryFn: readFavorites });

  const save = useMutation({
    mutationFn: setFavoriteDevices,
    onSuccess: (saved: string[]) => queryClient.setQueryData(queryKey, saved),
    onError: notifyError,
  });

  const favorites = new Set(query.data);

  function toggle(id: string) {
    const next = new Set(favorites);
    if (!next.delete(id)) next.add(id);

    save.mutate([...next]);
  }

  return { favorites, toggle, busy: save.isPending, loading: query.isPending };
}

/** Pane used to keep them in the browser profile, for each direction. */
const oldKeys = ['output', 'input'].map(
  (direction) => `pane.audio.favorites.${direction}`,
);

async function readFavorites() {
  const saved = await getFavoriteDevices();
  const old = oldKeys.flatMap(readOld);
  if (old.length === 0) return saved;

  const all = await setFavoriteDevices([...new Set([...saved, ...old])]);
  oldKeys.forEach((key) => localStorage.removeItem(key));

  return all;
}

function readOld(key: string): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');

    return Array.isArray(saved)
      ? saved.filter((id) => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

/** Favorites first, then by name. */
export function orderDevices(devices: AudioDevice[], favorites: Set<string>) {
  return devices.toSorted(
    (a, b) =>
      Number(favorites.has(b.id)) - Number(favorites.has(a.id)) ||
      a.name.localeCompare(b.name),
  );
}
