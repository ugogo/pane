import { modules } from './modules';

const KEY = 'pane.last-page';

/** The page to open Pane on. */
export function lastPage() {
  const saved = localStorage.getItem(KEY);

  return modules.find(({ path }) => path === saved)?.path ?? modules[0].path;
}

export function rememberPage(path: string) {
  localStorage.setItem(KEY, path);
}
