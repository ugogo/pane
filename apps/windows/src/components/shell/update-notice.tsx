import {
  AlertTriangleIcon,
  CheckIcon,
  DownloadIcon,
  RotateCcwIcon,
} from 'lucide-react';
import { relaunch } from '@tauri-apps/plugin-process';
import { Alert } from '@pickle-ui/react/alert';
import { Button } from '@pickle-ui/react/button';
import { Progress } from '@pickle-ui/react/progress';
import { useUpdates } from '@/lib/updates';

/** Tells on every page about an update that needs something from the user. */
export function UpdateNotice() {
  const notice = useNotice();
  if (!notice) return null;

  return (
    <div className="border-t border-border transition-[opacity,translate] duration-(--duration-long) ease-out-strong starting:opacity-0 motion-safe:starting:translate-y-4">
      <div className="mx-auto w-full max-w-190 px-8 py-4">{notice}</div>
    </div>
  );
}

function useNotice() {
  const { state, install } = useUpdates();

  switch (state.status) {
    case 'available':
      return (
        <Alert>
          <Alert.Icon>
            <DownloadIcon />
          </Alert.Icon>
          <Alert.Title>Pane {state.version} is available</Alert.Title>
          <Alert.Description>Update when ready.</Alert.Description>
          <Alert.Action>
            <Button onClick={() => void install(state.update)}>
              <Button.Icon icon={DownloadIcon} />
              Update
            </Button>
          </Alert.Action>
        </Alert>
      );

    case 'installing':
      return (
        <Alert>
          <Progress className="grid-cols-[1fr_auto]" value={state.percent}>
            <Progress.Label>Installing Pane {state.version}</Progress.Label>
            <Progress.Value />
            <Progress.Track className="col-span-2">
              <Progress.Indicator />
            </Progress.Track>
          </Progress>
        </Alert>
      );

    case 'installed':
      return (
        <Alert variant="success">
          <Alert.Icon>
            <CheckIcon />
          </Alert.Icon>
          <Alert.Title>Pane {state.version} is installed</Alert.Title>
          <Alert.Description>Restart when ready.</Alert.Description>
          <Alert.Action>
            <Button onClick={() => void relaunch()}>
              <Button.Icon icon={RotateCcwIcon} />
              Restart
            </Button>
          </Alert.Action>
        </Alert>
      );

    case 'failed':
      return (
        <Alert role="alert" variant="destructive">
          <Alert.Icon>
            <AlertTriangleIcon />
          </Alert.Icon>
          <Alert.Title>Update failed</Alert.Title>
          <Alert.Description>{state.message}</Alert.Description>
        </Alert>
      );

    default:
      return null;
  }
}
