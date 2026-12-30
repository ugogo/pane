import { expect, test } from './pane';
import { worstCase } from './worst-case';

declare global {
  interface Window {
    /** What moved without a click, from the browser's own measure. */
    __shifts: string[];
  }
}

interface LayoutShift extends PerformanceEntry {
  sources: { node: Node | null }[];
}

const pages = [
  'capture',
  'display',
  'sound',
  'lights',
  'accent',
  'startup',
  'diagnostics',
];

/** The usual window, the smallest one, and text at twice its size. */
const sizes = [
  { name: 'usual', width: 900, height: 600 },
  { name: 'smallest', width: 480, height: 400 },
  { name: 'enlarged', width: 450, height: 300 },
];

test.beforeEach(async ({ pane, page }) => {
  for (const [command, value] of Object.entries(worstCase)) {
    pane.reply(command, value);
  }

  await page.addInitScript(() => {
    window.__shifts = [];

    new PerformanceObserver((list) => {
      for (const { sources } of list.getEntries() as LayoutShift[]) {
        window.__shifts.push(
          ...sources.map(({ node }) => node?.textContent ?? ''),
        );
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
});

for (const route of pages) {
  for (const { name, ...size } of sizes) {
    test(`${route} holds awkward data, ${name}`, async ({ pane, page }) => {
      await page.setViewportSize(size);
      await pane.open(route);

      const main = page.getByRole('main');
      await expect(main.locator('[data-slot="card"]').first()).toBeAttached();
      await page.evaluate(() => document.fonts.ready);

      const outside = await main.evaluate((main) => {
        const { left, right } = main.getBoundingClientRect();

        return [...main.querySelectorAll('button, p, span, input, h2')]
          .filter((element) => {
            const box = element.getBoundingClientRect();
            return box.width > 0 && (box.left < left || box.right > right);
          })
          .map((element) => element.outerHTML);
      });

      expect(outside).toEqual([]);
      expect(await page.evaluate(() => window.__shifts)).toEqual([]);
    });
  }
}

test('the default device is marked however long its name is', async ({
  pane,
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 600 });
  await pane.open('sound');

  await expect(page.getByText('Default', { exact: true })).toBeInViewport({
    ratio: 1,
  });
});

test('an error in the editor lies above the handles of the crop', async ({
  pane,
  page,
}) => {
  pane.fail('finish_edit', 'The disk is full. '.repeat(10));
  await page.setViewportSize({ width: 560, height: 420 });
  await pane.open('image-editor');
  await page.getByRole('button', { name: 'Done' }).click();

  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible();

  const covered = await alert.evaluate((alert) => {
    const { left, right, top, bottom } = alert.getBoundingClientRect();

    return [...document.querySelectorAll('.image-editor-handle')].filter(
      (handle) => {
        const box = handle.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const isUnder = x > left && x < right && y > top && y < bottom;

        return isUnder && !alert.contains(document.elementFromPoint(x, y));
      },
    ).length;
  });

  expect(covered).toBe(0);
});

test('a long error fits over the area selector', async ({ pane, page }) => {
  const error = `Could not open C:${'\\A long folder name'.repeat(20)}`;
  pane.fail('commit_region_capture', error);
  await page.setViewportSize({ width: 700, height: 400 });
  await pane.open('area-selector');
  await page.getByText('Drag to select').waitFor();

  await page.mouse.move(100, 100);
  await page.mouse.down();
  await page.mouse.move(300, 250);
  await page.mouse.up();

  const alert = page.getByRole('alert');
  await expect(alert).toHaveText(error);
  await expect(alert).toBeInViewport({ ratio: 1 });

  const isCut = await alert.evaluate(
    ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth,
  );
  expect(isCut).toBe(false);
});
