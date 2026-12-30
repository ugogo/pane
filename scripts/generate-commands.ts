/** Update `src/lib/commands.ts` after a change to a command or its types. */
import { spawnSync } from 'node:child_process';

const { status } = spawnSync(
  'cargo',
  ['test', '--quiet', '-p', 'pane-core', '--test', 'typescript'],
  {
    cwd: new URL('../apps/windows/tauri', import.meta.url),
    env: { ...process.env, UPDATE_COMMANDS: '1' },
    stdio: 'inherit',
  },
);

process.exit(status ?? 1);
