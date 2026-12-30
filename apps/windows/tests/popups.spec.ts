import { expect, test } from './pane';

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
    'copy_latest_capture_to_clipboard',
    'save_latest_capture_to_desktop',
    'show_image_editor',
    'hide_capture_preview',
  ]) {
    await expect.poll(() => pane.calls(command), command).toHaveLength(1);
  }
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
