import { RefreshCwIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { StatusText } from '@/components/status-ui';
import { SettingCard } from '@/components/setting-card';
import type { StatusMessage } from '@/lib/status';
import { useUpdates, type UpdateState } from '@/lib/updates';

export function UpdatesCard() {
  const { state, checkNow } = useUpdates();
  const { status, message } = describe(state);

  const canCheck = !['skipped', 'installing', 'installed'].includes(
    state.status,
  );

  return (
    <SettingCard
      title="Software updates"
      description="Check GitHub Releases for a newer signed version of Pane."
      control={
        <Button
          disabled={!canCheck}
          loading={state.status === 'checking'}
          variant="outline"
          onClick={() => void checkNow()}
        >
          <Button.Icon icon={RefreshCwIcon} />
          Check for updates
        </Button>
      }
    >
      <StatusText status={status}>{message}</StatusText>
    </SettingCard>
  );
}

function describe(state: UpdateState): StatusMessage {
  switch (state.status) {
    case 'checking':
      return { status: 'warn', message: 'Checking for updates…' };
    case 'current':
      return { status: 'pass', message: 'Pane is up to date.' };
    case 'skipped':
      return {
        status: 'disabled',
        message: 'Update checks are unavailable in dev builds.',
      };
    case 'available':
      return {
        status: 'warn',
        message: `A new update is available: Pane ${state.version}.`,
      };
    case 'installing':
      return {
        status: 'warn',
        message: `Downloading and installing Pane ${state.version}…`,
      };
    case 'installed':
      return {
        status: 'pass',
        message: `Pane ${state.version} is ready. Restart to finish the update.`,
      };
    case 'unchecked':
      return {
        status: 'warn',
        message: `Could not check for updates: ${state.message}`,
      };
    case 'failed':
      return { status: 'fail', message: `Update failed: ${state.message}` };
  }
}
