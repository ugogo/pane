import { expect, test } from './pane';

test('saving a crop sends only its position', async ({ pane, page }) => {
  await pane.open('image-editor');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect
    .poll(() => pane.calls('commit_latest_capture_edit'))
    .toEqual([
      { sessionId: 1, crop: { x: 160, y: 90, width: 900, height: 500 } },
    ]);

  expect(pane.calls('replace_latest_capture_with_edit')).toEqual([]);
});

test('saving with padding sends a new image and closes', async ({
  pane,
  page,
}) => {
  await pane.open('image-editor');
  await pane.slider('Padding').press('ArrowRight');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect
    .poll(() => pane.calls('replace_latest_capture_with_edit'))
    .toEqual([{ dataUrl: expect.stringMatching(/^data:image\/png;base64,/) }]);

  expect(pane.calls('hide_image_editor')).toHaveLength(1);
});

test('Ctrl and the wheel zoom the capture', async ({ pane, page }) => {
  await pane.open('image-editor');
  const canvas = page.getByLabel('Capture annotation canvas');
  await canvas.hover({ force: true });
  const before = await canvas.boundingBox();

  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -300);

  await expect
    .poll(async () => (await canvas.boundingBox())?.width)
    .toBeGreaterThan(before!.width * 1.2);

  await page.getByRole('button', { name: 'Fit to window' }).click();

  await expect.poll(() => canvas.boundingBox()).toEqual(before);
});
