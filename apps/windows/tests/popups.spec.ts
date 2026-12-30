import type { Page } from '@playwright/test';
import { replies } from './fake-data';
import { expect, test } from './pane';

/** A capture that differs from the one in the preview. */
async function otherCapture(page: Page) {
  const src = await page.getByRole('img').getAttribute('src');
  return { id: 8, url: `${src}#2`, width: 640, height: 480, problem: null };
}

test('the preview copies, saves, edits, enlarges and closes', async ({
  pane,
  page,
}) => {
  await pane.open('preview');
  await page.getByRole('img', { name: 'Capture preview' }).hover({
    force: true,
  });

  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Copy' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Edit capture' }).click();
  await page.getByRole('button', { name: 'Close preview' }).click();

  for (const command of [
    'toggle_capture_zoom',
    'copy_capture_to_clipboard',
    'save_capture',
    'show_image_editor',
    'hide_capture_preview',
  ]) {
    await expect.poll(() => pane.calls(command), command).toHaveLength(1);
  }
});

test('the preview works with the keyboard alone', async ({ pane, page }) => {
  await pane.open('preview');
  const card = page.locator('.capture-preview');
  await expect(card).toHaveAttribute('data-phase', 'shown');

  await page.keyboard.press('Control+C');
  // Nothing is hovered, so this only shows because of the key.
  const copied = page.getByRole('button', { name: 'Copied' });
  await expect(copied.locator('..')).toHaveCSS('opacity', '1');

  await page.keyboard.press('Control+S');
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  await page.keyboard.press('e');
  await page.keyboard.press('Escape');
  await expect(card).toHaveAttribute('data-phase', 'hidden');

  expect(pane.calls('copy_capture_to_clipboard')).toEqual([{ id: 7 }]);
  expect(pane.calls('save_capture')).toEqual([{ id: 7 }]);
  expect(pane.calls('show_image_editor')).toHaveLength(1);
});

test('the preview shows again after it was closed', async ({ pane, page }) => {
  await pane.open('preview');
  const card = page.locator('.capture-preview');
  await expect(card).toHaveAttribute('data-phase', 'shown');

  await page.getByRole('button', { name: 'Close preview' }).click();
  await expect(card).toHaveAttribute('data-phase', 'hidden');

  // The same capture again.
  await pane.emit('refresh-capture');
  await expect(card).toHaveAttribute('data-phase', 'shown');
});

test('the preview works without motion', async ({ pane, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await pane.open('preview');
  const card = page.locator('.capture-preview');
  await expect(card).toHaveAttribute('data-phase', 'shown');

  pane.reply('take_latest_capture', await otherCapture(page));
  await pane.emit('refresh-capture');
  await expect(page.getByText('640 × 480')).toBeAttached();
  await expect(card).toHaveAttribute('data-phase', 'shown');

  await page.getByRole('button', { name: 'Close preview' }).click();
  await expect(card).toHaveAttribute('data-phase', 'hidden');
});

test('a new capture replaces the one in the preview', async ({
  pane,
  page,
}) => {
  await page.clock.install();
  await pane.open('preview');
  const card = page.locator('.capture-preview');
  await expect(card).toHaveAttribute('data-phase', 'shown');

  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();

  pane.reply('take_latest_capture', await otherCapture(page));
  await pane.emit('refresh-capture');
  await expect(page.getByText('640 × 480')).toBeAttached();
  await expect(page.getByRole('button', { name: 'Copy' })).toBeAttached();

  expect(pane.calls('copy_capture_to_clipboard')).toEqual([{ id: 7 }]);

  // The copy of the previous one would have closed the preview by now.
  await page.clock.fastForward(3000);
  await expect(card).toHaveAttribute('data-phase', 'shown');
  expect(pane.calls('hide_capture_preview')).toEqual([]);
});

test('the preview closes after a copy', async ({ pane, page }) => {
  await page.clock.install();
  await pane.open('preview');
  await page.getByRole('button', { name: 'Copy' }).click();
  await page.getByRole('button', { name: 'Copied' }).waitFor();
  await page.clock.fastForward(3000);

  await expect.poll(() => pane.calls('hide_capture_preview')).toHaveLength(1);
});

test('the preview closes at once after a copy with the keyboard', async ({
  pane,
  page,
}) => {
  await page.clock.install();
  await pane.open('preview');
  const card = page.locator('.capture-preview');
  await expect(card).toHaveAttribute('data-phase', 'shown');
  await page.keyboard.press('Control+c');
  await page.getByRole('button', { name: 'Copied' }).waitFor();
  await page.clock.fastForward(500);

  await expect.poll(() => pane.calls('hide_capture_preview')).toHaveLength(1);
});

test('a capture that could not be copied by itself says so', async ({
  pane,
  page,
}) => {
  await pane.open('preview');
  const card = page.locator('.capture-preview');
  await expect(card).toHaveAttribute('data-phase', 'shown');

  const capture = replies.take_latest_capture;
  const problem = 'Not copied: another app holds the clipboard.';
  pane.reply('take_latest_capture', { ...capture, problem });
  await pane.emit('refresh-capture');

  await expect(page.getByText(problem)).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Capture preview' }),
  ).toBeVisible();
});

test('a saved capture can be shown in its folder', async ({ pane, page }) => {
  await pane.open('preview');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Saved' }).click();

  await expect.poll(() => pane.calls('show_saved_capture')).toHaveLength(1);
  await expect.poll(() => pane.calls('hide_capture_preview')).toHaveLength(1);
  expect(pane.calls('save_capture')).toHaveLength(1);
});

test('the preview shows why an action failed', async ({ pane, page }) => {
  pane.fail('save_capture', 'The disk is full.');
  await pane.open('preview');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('The disk is full.')).toBeVisible();

  // The capture is still there, to try again.
  pane.recover('save_capture');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  await expect(page.getByText('The disk is full.')).toBeHidden();
});

test('the preview can be closed before it came into sight', async ({
  pane,
  page,
}) => {
  await pane.open('preview');
  const card = page.locator('.capture-preview');
  await page.getByRole('img', { name: 'Capture preview' }).waitFor();

  // Everything else in the preview is still see-through.
  await page.evaluate(() => {
    document
      .querySelector<HTMLElement>('[aria-label="Close preview"]')
      ?.click();
  });

  await expect(card).toHaveAttribute('data-phase', 'hidden');
  await expect.poll(() => pane.calls('hide_capture_preview')).toHaveLength(1);
});

test('the preview shows why a capture failed', async ({ pane, page }) => {
  await pane.open('preview');
  const card = page.locator('.capture-preview');
  await expect(card).toHaveAttribute('data-phase', 'shown');
  await page.getByRole('button', { name: 'Close preview' }).click();
  await expect(card).toHaveAttribute('data-phase', 'hidden');

  pane.fail('take_latest_capture', 'The screen could not be read.');
  await pane.emit('refresh-capture');

  await expect(page.getByText('The screen could not be read.')).toBeVisible();
  await expect(card).toHaveAttribute('data-phase', 'shown');

  // Not the one from before, which would look like the new capture.
  await expect(page.getByRole('img', { name: 'Capture preview' })).toHaveCount(
    0,
  );
});

test('Escape closes the enlarged preview', async ({ pane, page }) => {
  await pane.open('capture-zoom');
  await page.getByRole('img', { name: 'Enlarged capture preview' }).waitFor();
  await page.keyboard.press('Escape');

  await expect.poll(() => pane.calls('hide_capture_zoom')).toHaveLength(1);
});

test('dragging captures the selected area', async ({ pane, page }) => {
  await pane.open('area-selector');
  await page.getByText('Drag to select').waitFor();
  await page.mouse.move(200, 150);
  await page.mouse.down();
  await page.mouse.move(600, 420);
  await page.mouse.up();

  await expect
    .poll(() => pane.calls('commit_region_capture'))
    .toEqual([{ x: 300, y: 200, width: 400, height: 270 }]);
});

test('a click or Escape cancels the area selection', async ({ pane, page }) => {
  await pane.open('area-selector');
  await page.getByText('Drag to select').waitFor();
  await page.mouse.click(200, 150);
  await expect.poll(() => pane.calls('hide_area_selector')).toHaveLength(1);

  await page.keyboard.press('Escape');
  await expect.poll(() => pane.calls('hide_area_selector')).toHaveLength(2);

  expect(pane.calls('commit_region_capture')).toEqual([]);
});

test('picking an accent types it', async ({ pane, page }) => {
  await pane.open('accent-popup?chars=à,â');
  await page.getByRole('button', { name: 'Select â' }).click();

  await expect.poll(() => pane.calls('accent_select')).toEqual([{ ch: 'â' }]);
});

test.describe('on a screen at 150%', () => {
  test.use({ deviceScaleFactor: 1.5 });

  test('the area shows the size that the file gets', async ({ pane, page }) => {
    await pane.open('area-selector');
    await page.getByText('Drag to select').waitFor();
    await page.mouse.move(200, 150);
    await page.mouse.down();
    await page.mouse.move(600, 420);

    await expect(page.getByText('600 × 405')).toBeVisible();
  });
});
