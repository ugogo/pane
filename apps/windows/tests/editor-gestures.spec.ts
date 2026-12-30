import type { Page } from '@playwright/test';
import { expect, test } from './pane';

/*
 * The capture is 1280 × 720. It opens at 77.5%, with its corner at (20, 139)
 * and a crop of 900 × 500 at (160, 90).
 */
test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ pane, page }) => {
  await pane.open('image-editor');
  await expect.poll(() => crop(page)).toBe('160 90 900 500');

  // The capture only fits its window once that is measured.
  await expect
    .poll(async () => {
      const box = await page.locator('.image-editor-frame').boundingBox();
      return box && [Math.round(box.x), Math.round(box.y)];
    })
    .toEqual([20, 139]);
});

/** Left, top, width and height, as the panel shows them. */
async function crop(page: Page) {
  const fields = await page.getByRole('spinbutton').all();
  const values = await Promise.all(fields.map((field) => field.inputValue()));
  return values.join(' ');
}

type Spot = [x: number, y: number];

async function drag(page: Page, from: Spot, to: Spot, release = true) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
  await page.mouse.move(...to);
  if (release) await page.mouse.up();
}

test('dragging outside the crop draws a new one', async ({ page }) => {
  await drag(page, [40, 160], [400, 450]);
  expect(await crop(page)).toBe('26 27 465 374');
  await expect(page).toHaveScreenshot('editor-crop-preview.png');

  // The drawn crop fills the window. Another one can be drawn inside it.
  await drag(page, [300, 300], [600, 500]);
  expect(await crop(page)).toBe('43 96 300 200');

  // A click shows the whole capture again.
  await page.mouse.click(500, 400);
  await expect(page).toHaveScreenshot('editor-crop-full.png');

  await page.keyboard.press('Control+z');
  expect(await crop(page)).toBe('26 27 465 374');
  await page.keyboard.press('Control+z');
  expect(await crop(page)).toBe('160 90 900 500');
  await page.keyboard.press('Control+y');
  expect(await crop(page)).toBe('26 27 465 374');
});

test('a click does not change the crop', async ({ page }) => {
  await drag(page, [40, 160], [44, 163]);
  expect(await crop(page)).toBe('160 90 900 500');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('dragging the crop moves it, up to the edge', async ({ page }) => {
  await drag(page, [500, 400], [577.5, 438.75]);
  expect(await crop(page)).toBe('260 140 900 500');

  // It fills the window now, so leave that first.
  await page.mouse.click(500, 400);
  await drag(page, [500, 400], [1000, 690]);
  expect(await crop(page)).toBe('380 220 900 500');
});

test('a handle resizes the crop', async ({ page }) => {
  const handle = page.locator('.image-editor-handle[data-pos="se"]');
  const at = async (): Promise<Spot> => {
    const box = await handle.boundingBox();
    return [box!.x + 6, box!.y + 6];
  };

  const start = await at();
  await drag(page, start, [start[0] - 155, start[1] - 77.5]);
  expect(await crop(page)).toBe('160 90 691 391');

  // From the crop that fills the window, the zoom stays and the image moves.
  await page.mouse.click(40, 160);
  await drag(page, [40, 160], [400, 450]);
  const zoomed = await at();
  await drag(page, zoomed, [zoomed[0] - 100, zoomed[1] - 100], false);
  await expect(page).toHaveScreenshot('editor-crop-resize.png');
  await page.mouse.up();
  expect(await crop(page)).toBe('26 27 358 267');
});

test('a crop can be typed, within the capture', async ({ page }) => {
  const width = page.getByRole('spinbutton', { name: 'Width' });
  await width.fill('5000');
  await width.press('Enter');
  await expect.poll(() => crop(page)).toBe('160 90 1120 500');

  // A letter typed here is not a shortcut for a tool.
  await page.keyboard.press('a');
  await expect(
    page.getByRole('button', { name: 'Crop', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Reset' }).click();
  await expect.poll(() => crop(page)).toBe('0 0 1280 720');
});

test('a typed crop keeps what is typed, and can be undone', async ({
  page,
}) => {
  const left = page.getByRole('spinbutton', { name: /^X/ });
  await left.click();

  // Half typed, it is nothing yet and must not jump back to a number.
  await left.fill('');
  await expect.poll(() => crop(page)).toBe(' 90 900 500');

  // 900 leaves less room than the width, and 90 enough again.
  await left.pressSequentially('900');
  await expect.poll(() => crop(page)).toBe('900 90 380 500');
  await left.press('Backspace');
  await expect.poll(() => crop(page)).toBe('90 90 900 500');

  await page.getByRole('spinbutton', { name: 'Height' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => crop(page)).toBe('160 90 900 500');

  await left.fill('40');
  await left.press('Control+z');
  await expect.poll(() => crop(page)).toBe('160 90 900 500');
});

test('annotations are drawn and saved in the image', async ({ pane, page }) => {
  await page.keyboard.press('a');
  await drag(page, [200, 520], [400, 420]);

  await page.keyboard.press('r');
  await drag(page, [450, 400], [650, 520]);

  await page.keyboard.press('h');
  await drag(page, [150, 250], [440, 290]);

  await page.keyboard.press('p');
  await drag(page, [700, 480], [760, 560], false);
  await page.mouse.move(820, 480);
  await page.mouse.up();
  await expect(page).toHaveScreenshot('editor-annotations.png');

  await pane.slider('Padding').fill('40');
  await page.getByRole('button', { name: 'Save' }).click();
  const saves = () => pane.calls('replace_latest_capture_with_edit');
  await expect.poll(saves).toHaveLength(1);

  const saved = Buffer.from(String(saves()[0].bytes), 'base64');
  expect(saved).toMatchSnapshot('editor-saved.png', {
    maxDiffPixels: 10,
  });
});

test('an annotation can be moved, restyled, resized and deleted', async ({
  page,
}) => {
  await page.keyboard.press('r');
  await drag(page, [300, 400], [500, 520]);

  // The new rectangle is selected.
  await page.getByRole('button', { name: 'Use #38bdf8' }).click();
  await drag(page, [400, 460], [600, 400]);
  const corner = page.locator('.image-editor-object-handle[data-pos="se"]');
  const box = await corner.boundingBox();
  const start: Spot = [box!.x + 5, box!.y + 5];
  await drag(page, start, [start[0] + 60, start[1] + 40]);
  await expect(page).toHaveScreenshot('editor-rectangle.png');

  await page.keyboard.press('Delete');
  await expect(corner).toHaveCount(0);

  // Delete, resize, move, color, draw.
  const undo = page.getByRole('button', { name: 'Undo' });
  for (let i = 0; i < 5; i += 1) await undo.click();
  await expect(undo).toBeDisabled();
});

test('each end of an arrow can be moved', async ({ page }) => {
  await page.keyboard.press('a');
  await drag(page, [300, 500], [500, 400]);
  await drag(page, [500, 400], [600, 500]);
  await drag(page, [300, 500], [300, 300]);
  await expect(page).toHaveScreenshot('editor-arrow.png');
});

test('the hand moves a zoomed capture', async ({ page }) => {
  await page.mouse.move(500, 400);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -500);
  await page.keyboard.up('Control');

  await page.keyboard.press('Space');
  await drag(page, [500, 400], [600, 450]);
  await expect(page).toHaveScreenshot('editor-pan.png');
  expect(await crop(page)).toBe('160 90 900 500');
});

test('tool keys still work after moving a slider', async ({ page }) => {
  await page.getByRole('slider', { name: 'Stroke' }).press('ArrowRight');
  await page.keyboard.press('a');

  await expect(page.getByRole('button', { name: 'Arrow' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
