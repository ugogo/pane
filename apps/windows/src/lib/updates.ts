import { createContext, use, useEffect, useEffectEvent, useState } from 'react';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { formatAppError } from '@/lib/format-app-error';

export type UpdateState =
  | { status: 'checking' | 'current' | 'skipped' }
  | { status: 'available'; version: string; update: Update }
  /** `percent` is null while the size is unknown. */
  | { status: 'installing'; version: string; percent: number | null }
  | { status: 'installed'; version: string }
  /** Only the System page tells: nothing is wrong for someone who is offline. */
  | { status: 'unchecked'; message: string }
  /** An update the user asked for was not installed. */
  | { status: 'failed'; message: string };

/** Pane can run in the tray for weeks. */
const DAY = 24 * 60 * 60 * 1000;

/** Looks for an update when Pane starts, once a day, and on request. */
export function useUpdateState() {
  const [state, setState] = useState<UpdateState>({ status: 'checking' });

  useEffect(() => {
    void findUpdate().then(setState);
  }, []);

  /** Leaves an update alone that the page already offers or installs. */
  const checkAgain = useEffectEvent(() => {
    if (canCheckAgain(state)) {
      void findUpdate().then((found) =>
        setState((latest) => (canCheckAgain(latest) ? found : latest)),
      );
    }
  });

  useEffect(() => {
    const timer = setInterval(() => checkAgain(), DAY);

    return () => clearInterval(timer);
  }, []);

  async function checkNow() {
    setState({ status: 'checking' });
    setState(await findUpdate());
  }

  async function install(update: Update) {
    setState(await installUpdate(update, setState));
  }

  return { state, checkNow, install };
}

export const UpdatesContext = createContext<ReturnType<
  typeof useUpdateState
> | null>(null);

export function useUpdates() {
  const updates = use(UpdatesContext);
  if (!updates) throw new Error('UpdatesContext is unavailable.');

  return updates;
}

function canCheckAgain({ status }: UpdateState) {
  return status === 'current' || status === 'unchecked';
}

async function findUpdate(): Promise<UpdateState> {
  // A dev build has a placeholder version and no signed release to compare with.
  if (__DEV__) return { status: 'skipped' };

  try {
    const update = await check();

    return update
      ? { status: 'available', version: update.version, update }
      : { status: 'current' };
  } catch (e) {
    return { status: 'unchecked', message: formatAppError(e) };
  }
}

/** Fails when the installer is not signed with the key built into Pane. */
async function installUpdate(
  update: Update,
  onProgress: (state: UpdateState) => void,
): Promise<UpdateState> {
  const { version } = update;
  let size = 0;
  let received = 0;

  onProgress({ status: 'installing', version, percent: null });

  try {
    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') size = event.data.contentLength ?? 0;
      if (event.event === 'Progress') received += event.data.chunkLength;

      const percent =
        size > 0 ? Math.min(100, Math.round((received / size) * 100)) : null;

      onProgress({ status: 'installing', version, percent });
    });

    return { status: 'installed', version };
  } catch (e) {
    return { status: 'failed', message: formatAppError(e) };
  }
}
