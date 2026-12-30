import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  setDefaultAudioDevice,
  setMute,
  setVolume,
  type AudioDirection,
  type Volume,
  type VolumeChange,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { queryKeys } from '@/lib/query-keys';
import type { StatusMessage } from '@/lib/status';
import { useActionStatus } from '@/lib/use-action-status';
import { useDebouncedWrite } from '@/lib/use-debounced-write';
import { useTauriEvent } from '@/lib/use-tauri-event';
import { fetchSound, type SoundQueryData } from './sound-query';
import { toPercent } from './volume';

const queryKey = queryKeys.sound;

/** Audio devices and volumes, and changes to them. Windows can change both. */
export function useSound() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey, queryFn: fetchSound });
  const { schedule } = useDebouncedWrite();
  const result = useActionStatus();

  const selectDevice = useMutation({
    mutationFn: setDefaultAudioDevice,
    onMutate: () => result.clear(),
    onSuccess: () => void query.refetch(),
    onError: showError,
  });

  function showError(error: unknown) {
    result.set('fail', formatAppError(error));
  }

  function showVolume(direction: AudioDirection, volume: Volume) {
    queryClient.setQueryData<SoundQueryData>(
      queryKey,
      (sound) =>
        sound && { ...sound, [direction]: { ...sound[direction], volume } },
    );
  }

  useTauriEvent<VolumeChange>('audio-volume-changed', ({ payload }) => {
    const { direction, ...next } = payload;
    const shown = query.data?.[direction].volume;

    // Windows reports our own changes too, rounded: they would move the slider.
    if (
      shown?.muted === next.muted &&
      toPercent(shown.volume) === toPercent(next.volume)
    ) {
      return;
    }

    showVolume(direction, next);
  });

  useTauriEvent('audio-devices-changed', () => void query.refetch());

  function pageStatus(): StatusMessage {
    if (result.message) return result;

    return query.isError
      ? { status: 'fail', message: formatAppError(query.error) }
      : (query.data?.status ?? { status: 'idle', message: '' });
  }

  return {
    sound: query.data,
    loading: query.isPending,
    busy: query.isFetching || selectDevice.isPending,
    status: pageStatus(),
    refresh: () => void query.refetch(),
    selectDevice: (id: string) => selectDevice.mutate(id),

    changeVolume(direction: AudioDirection, volume: Volume) {
      showVolume(direction, volume);

      schedule(direction, () => {
        void setVolume(direction, volume.volume).catch(showError);
      });
    },

    changeMute(direction: AudioDirection, volume: Volume) {
      showVolume(direction, volume);
      void setMute(direction, volume.muted).catch(showError);
    },
  };
}
