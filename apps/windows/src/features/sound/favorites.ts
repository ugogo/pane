import { useState } from 'react';
import type { AudioDevice, AudioDirection } from '@/lib/commands';

/** The devices marked as a favorite, by id, kept in this browser profile. */
export function useFavorites(direction: AudioDirection) {
  const key = `pane.audio.favorites.${direction}`;
  const [favorites, setFavorites] = useState(() => read(key));

  function toggle(id: string) {
    const next = new Set(favorites);
    if (!next.delete(id)) next.add(id);

    setFavorites(next);
    write(key, next);
  }

  return { favorites, toggle };
}

function read(key: string): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');

    return Array.isArray(saved)
      ? new Set(saved.filter((id) => typeof id === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function write(key: string, favorites: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...favorites]));
  } catch {
    // Without storage, favorites last until the page closes.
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
