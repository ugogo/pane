import type { Page } from '@playwright/test';
import { expect, test } from './pane';

interface View {
  name: string;
  route?: string;
  size?: { width: number; height: number };
  /** The window is see-through, so put a pattern behind it. */
  transparent?: boolean;
  ready: (page: Page) => Promise<void>;
}

const text = (value: string) => (page: Page) =>
  expect(page.getByText(value).first()).toBeVisible();

const image = (name: string) => (page: Page) =>
  expect(page.getByRole('img', { name })).toBeVisible();

const views: View[] = [
  { name: 'capture', ready: text('Floating preview') },
  { name: 'display', ready: text('Dell U2723QE') },
  {
    name: 'save-preset',
    route: 'display',
    async ready(page) {
      await page.getByRole('button', { name: '+ Save preset' }).click();
      await page.getByLabel('Preset name').fill('Night');
    },
  },
  {
    name: 'preset-options',
    route: 'display',
    async ready(page) {
      await page.getByRole('button', { name: 'Night preset options' }).click();
      await expect(page.getByRole('menu')).toBeVisible();
    },
  },
  { name: 'sound', ready: text('Speakers (Realtek)') },
  {
    name: 'lights',
    async ready(page) {
      await page.getByRole('button', { name: 'Adjust' }).click();
      await expect(
        page.getByRole('slider', { name: 'Saturation' }),
      ).toBeVisible();
    },
  },
  {
    name: 'lights-color-picker',
    route: 'lights',
    async ready(page) {
      await page.getByRole('button', { name: /Color for MSI/ }).click();
    },
  },
  { name: 'accent', ready: text('How accents work') },
  { name: 'startup', ready: text('Start with Windows') },
  { name: 'diagnostics', ready: text('4242') },
  {
    name: 'image-editor',
    size: { width: 1280, height: 800 },
    async ready(page) {
      await expect(page.getByLabel('Capture annotation canvas')).toBeVisible();
    },
  },
  {
    name: 'image-editor-discard',
    route: 'image-editor',
    size: { width: 1280, height: 800 },
    async ready(page) {
      await page.getByRole('slider', { name: 'Padding' }).press('ArrowRight');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('alertdialog')).toBeVisible();
    },
  },
  {
    name: 'preview',
    size: { width: 250, height: 232 },
    transparent: true,
    ready: image('Capture preview'),
  },
  {
    name: 'preview-hover',
    route: 'preview',
    size: { width: 250, height: 232 },
    transparent: true,
    async ready(page) {
      await page.getByRole('img', { name: 'Capture preview' }).waitFor();
      await page.mouse.move(120, 120);
    },
  },
  {
    name: 'capture-zoom',
    size: { width: 900, height: 506 },
    transparent: true,
    ready: image('Enlarged capture preview'),
  },
  {
    name: 'area-selector',
    size: { width: 900, height: 600 },
    transparent: true,
    async ready(page) {
      await text('Drag to select')(page);
      await page.mouse.move(200, 150);
      await page.mouse.down();
      await page.mouse.move(600, 420);
      await text('400 x 270')(page);
    },
  },
  {
    name: 'accent-popup',
    route: 'accent-popup?chars=à,â,ä,æ,ã,å,ā',
    size: { width: 320, height: 52 },
    transparent: true,
    ready: text('ā'),
  },
];

for (const { name, route = name, size, transparent, ready } of views) {
  test(`${name} looks the same`, async ({ pane, page }) => {
    await page.setViewportSize(size ?? { width: 900, height: 1100 });
    await pane.open(route);

    if (transparent) {
      await page.addStyleTag({
        content:
          'html { background: repeating-conic-gradient(#fff 0 25%, #7ab 0 50%) 0 0 / 40px 40px !important }',
      });
    }

    await ready(page);
    await expect(page).toHaveScreenshot(`${name}.png`);
  });
}

test('a failed start looks the same', async ({ pane, page }) => {
  await page.clock.install();
  pane.hold('plugin:app|version');
  await page.setViewportSize({ width: 900, height: 600 });
  await pane.open('capture');
  await page.getByLabel('Starting Pane').waitFor();
  await page.clock.fastForward(16_000);

  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveScreenshot('boot-failure.png');
});
