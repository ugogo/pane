import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/** React Compiler can stop running without an error, so look for its output. */
test('React Compiler ran on every module page', () => {
  const assets = new URL('../dist/assets/', import.meta.url);

  const scripts = readdirSync(assets)
    .filter((name) => name.endsWith('.js'))
    .map((name) => ({
      name,
      code: readFileSync(new URL(name, assets), 'utf8'),
    }));

  for (const page of [
    'capture',
    'display',
    'sound',
    'lights',
    'image-editor',
  ]) {
    const compiled = scripts.filter(
      ({ name, code }) =>
        name.startsWith(`${page}-`) && code.includes('memo_cache_sentinel'),
    );

    expect(compiled, page).not.toHaveLength(0);
  }
});
