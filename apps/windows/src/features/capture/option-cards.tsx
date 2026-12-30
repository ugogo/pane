import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Switch } from '@pickle-ui/react/switch';
import { SettingCard } from '@/components/setting-card';
import { setCaptureOptions, type CaptureOptions } from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';
import { useNotify } from '@/lib/use-notify';
import { useCaptureOptions } from './use-capture-options';

const switches = [
  {
    option: 'copy',
    title: 'Copy new captures',
    description: 'Puts each one on the clipboard, ready to paste.',
  },
  {
    option: 'sound',
    title: 'Shutter sound',
    description: 'Plays with each capture.',
  },
] as const;

/** What happens with each new capture. */
export function OptionCards() {
  const queryClient = useQueryClient();
  const { notifyError } = useNotify();
  const { data: options } = useCaptureOptions();

  const change = useMutation({
    mutationFn: setCaptureOptions,
    onSuccess: (saved: CaptureOptions) =>
      queryClient.setQueryData(queryKeys.captureOptions, saved),
    onError: notifyError,
  });

  return switches.map(({ option, title, description }) => (
    <SettingCard
      key={option}
      title={title}
      description={description}
      control={
        <Switch
          aria-label={title}
          checked={options?.[option] ?? false}
          disabled={!options || change.isPending}
          onCheckedChange={(on) =>
            options && change.mutate({ ...options, [option]: on })
          }
        />
      }
    />
  ));
}
