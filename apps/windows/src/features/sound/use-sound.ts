import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  setDefaultAudioDevice,
  setMute,
  setVolume,
  type AudioDirection,
  type Volume,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { queryKeys } from '@/lib/query-keys';
import type { StatusMessage } from '@/lib/status';
import { useDebouncedWrite } from '@/lib/use-debounced-write';
import { useNotify } from '@/lib/use-notify';
import { fetchSound, type SoundQueryData } from './sound-query';

const queryKey = queryKeys.sound;

/** Audio devices and volumes, and changes to them. */
export function useSound() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey, queryFn: fetchSound });
  const { schedule } = useDebouncedWrite({ live: true });
  const { notifyError } = useNotify();

  const selectDevice = useMutation({
    mutationFn: setDefaultAudioDevice,
    onSuccess: () => void query.refetch(),
    onError: notifyError,
  });

  function showVolume(direction: AudioDirection, volume: Volume) {
    queryClient.setQueryData<SoundQueryData>(
      queryKey,
      (sound) =>
        sound && { ...sound, [direction]: { ...sound[direction], volume } },
    );
  }

  function pageStatus(): StatusMessage {
    return query.isError
      ? { status: 'fail', message: formatAppError(query.error) }
      : (query.data?.status ?? { status: 'idle', message: '' });
  }

  return {
    sound: query.data,
    loading: query.isPending,
    busy: selectDevice.isPending,
    status: pageStatus(),
    refresh: () => void query.refetch(),
    selectDevice: (id: string) => selectDevice.mutate(id),

    changeVolume(direction: AudioDirection, volume: Volume) {
      showVolume(direction, volume);

      schedule(direction, () =>
        setVolume(direction, volume.volume).catch(notifyError),
      );
    },

    changeMute(direction: AudioDirection, volume: Volume) {
      showVolume(direction, volume);
      void setMute(direction, volume.muted).catch(notifyError);
    },
  };
}
