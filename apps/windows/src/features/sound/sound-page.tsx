import { Button } from '@pickle-ui/react/button';
import { YStack } from '@pickle-ui/react/y-stack';
import { PageSpinner } from '@/components/page-spinner';
import { PageStatus } from '@/components/page-status';
import { SoundCard } from './sound-card';
import { useSound } from './use-sound';

export function SoundPage() {
  const {
    busy,
    changeMute,
    changeVolume,
    loading,
    refresh,
    selectDevice,
    sound,
    status,
  } = useSound();

  if (loading) {
    return <PageSpinner />;
  }

  return (
    <YStack gap={4}>
      <div>
        <Button disabled={busy} variant="outline" onClick={refresh}>
          Refresh
        </Button>
      </div>

      <PageStatus status={status.status}>{status.message}</PageStatus>

      {sound ? (
        <YStack gap={3}>
          {(['output', 'input'] as const).map((direction) => (
            <SoundCard
              key={direction}
              direction={direction}
              sound={sound[direction]}
              busy={busy}
              onSelect={selectDevice}
              onMute={(volume) => changeMute(direction, volume)}
              onVolume={(volume) => changeVolume(direction, volume)}
            />
          ))}
        </YStack>
      ) : null}
    </YStack>
  );
}
