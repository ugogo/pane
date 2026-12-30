import { readFileSync } from 'node:fs';

function readRust(path: string) {
  return readFileSync(new URL(`../tauri/src/${path}`, import.meta.url), 'utf8');
}

const registered = [
  ...readRust('lib.rs').matchAll(/commands::\w+::(\w+),/g),
].map(([, command]) => command);

const ownerTable =
  /fn owner\([\s\S]*?\n}/.exec(readRust('commands/mod.rs'))?.[0] ?? '';

const owners = new Map(
  [...ownerTable.matchAll(/((?:"\w+"[\s|]*)+)=>\s*"([\w-]+)"/g)].flatMap(
    ([, commands, window]) =>
      [...commands.matchAll(/\w+/g)].map(([command]) => [command, window]),
  ),
);

if (registered.length === 0 || owners.size === 0) {
  throw new Error('Could not read the command list from the Rust source.');
}

/** Why the real backend would refuse this call, if it would. */
export function refusal(command: string, window: string) {
  if (!registered.includes(command)) return `${command} does not exist`;

  const owner = owners.get(command) ?? 'main';

  return owner === window
    ? undefined
    : `${command} belongs to ${owner}, not ${window}`;
}
