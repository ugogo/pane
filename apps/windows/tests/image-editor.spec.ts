import { readFileSync } from 'node:fs';
import { expect, test } from './pane';

const tauriConfig = JSON.parse(
  readFileSync(new URL('../tauri/tauri.conf.json', import.meta.url), 'utf8'),
) as { app: { security: { csp: string } } };

test('a capture can be edited when Rust serves its image', async ({
  pane,
  page,
}) => {
  const url = 'http://capture.localhost/7/editor';
  let requests = 0;

  await page.route(url, (route) => {
    requests += 1;

    return route.fulfill({
      path: new URL('screenshots/accent.png', import.meta.url).pathname,
      headers: {
        'access-control-allow-origin': '*',
        'cache-control': 'no-store',
      },
    });
  });

  // The app's own policy, which the test server does not send.
  await page.route('**/image-editor', async (route) => {
    const response = await route.fetch();
    const csp = tauriConfig.app.security.csp;

    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': csp },
    });
  });

  pane.reply('take_latest_capture_edit', {
    sessionId: 1,
    url,
    width: 900,
    height: 1100,
    crop: { x: 0, y: 0, width: 900, height: 1100 },
  });

  await pane.open('image-editor');
  await pane.pressSlider('Padding', 'ArrowRight');
  await page.getByRole('button', { name: 'Done' }).click();

  await expect
    .poll(() => pane.calls('replace_latest_capture_with_edit'))
    .toHaveLength(1);

  expect(requests).toBe(1);
});

test('saving a crop sends only its position', async ({ pane, page }) => {
  await pane.open('image-editor');
  await page.getByRole('button', { name: 'Done' }).click();

  await expect
    .poll(() => pane.calls('commit_latest_capture_edit'))
    .toEqual([
      { sessionId: 1, crop: { x: 160, y: 90, width: 900, height: 500 } },
    ]);

  expect(pane.calls('replace_latest_capture_with_edit')).toEqual([]);
});

test('saving with padding sends a new image', async ({ pane, page }) => {
  await pane.open('image-editor');
  await pane.pressSlider('Padding', 'ArrowRight');
  await page.getByRole('button', { name: 'Done' }).click();

  await expect
    .poll(() => pane.calls('replace_latest_capture_with_edit'))
    // How every PNG starts, in base64.
    .toEqual([{ bytes: expect.stringMatching(/^iVBORw0KGgo/) }]);
});

test('an edit that cannot be saved stays open', async ({ pane, page }) => {
  pane.fail('replace_latest_capture_with_edit', 'Out of memory.');
  await pane.open('image-editor');
  await pane.pressSlider('Padding', 'ArrowRight');
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('alert')).toContainText('Out of memory.');
  await expect(page.getByRole('button', { name: 'Done' })).toBeEnabled();
  expect(pane.calls('hide_image_editor')).toEqual([]);
});

test('Done stays in reach in a low window', async ({ pane, page }) => {
  await page.setViewportSize({ width: 560, height: 420 });
  await pane.open('image-editor');

  await expect(page.getByRole('button', { name: 'Done' })).toBeInViewport({
    ratio: 1,
  });
  await page
    .getByRole('spinbutton', { name: 'Height' })
    .scrollIntoViewIfNeeded();
  await expect(page.getByRole('spinbutton', { name: 'Height' })).toBeInViewport(
    { ratio: 1 },
  );
});

test('an edit can be saved and copied with the keyboard', async ({
  pane,
  page,
}) => {
  await pane.open('image-editor');
  await expect(page.getByRole('button', { name: 'Copy' })).toBeEnabled();
  await page.keyboard.press('Control+C');
  await expect.poll(() => pane.calls('finish_edit')).toEqual([{ copy: 8 }]);
  await expect(page.getByRole('button', { name: 'Done' })).toBeEnabled();

  await page.keyboard.press('Control+S');
  await expect
    .poll(() => pane.calls('finish_edit'))
    .toEqual([{ copy: 8 }, { copy: null }]);
});

test('Escape asks before it drops an edit', async ({ pane, page }) => {
  await pane.open('image-editor');
  const closed = () => pane.calls('hide_image_editor').length;
  const dialog = page.getByRole('alertdialog', { name: 'Discard changes?' });

  await pane.pressSlider('Padding', 'ArrowRight');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(closed()).toBe(0);
  await expect(pane.slider('Padding')).toHaveValue('2');

  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Discard' }).click();
  await expect.poll(closed).toBe(1);
  await expect(pane.slider('Padding')).toHaveValue('0');

  // Nothing is left to lose.
  await expect(dialog).toBeHidden();
  await page.keyboard.press('Escape');
  await expect.poll(closed).toBe(2);
});

test('another capture does not replace an unsaved edit', async ({
  pane,
  page,
}) => {
  await pane.open('image-editor');
  await pane.pressSlider('Padding', 'ArrowRight');
  await pane.emit('refresh-capture');

  await page.getByRole('button', { name: 'Keep editing' }).click();
  expect(pane.calls('take_latest_capture_edit')).toHaveLength(1);

  await pane.emit('refresh-capture');
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect
    .poll(() => pane.calls('take_latest_capture_edit'))
    .toHaveLength(2);
  expect(pane.calls('hide_image_editor')).toEqual([]);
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

test('the editor opens with the style it was left with', async ({
  pane,
  page,
}) => {
  pane.reply('get_editor_settings', {
    tool: 'arrow',
    color: '#22c55e',
    strokeWidth: 12,
    padding: 40,
    background: 'ocean',
  });
  await pane.open('image-editor');

  await expect(page.getByRole('button', { name: 'Arrow' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(pane.slider('Stroke')).toHaveValue('12');
  await expect(pane.slider('Padding')).toHaveValue('40');

  // Nothing was edited yet, so it closes without a question.
  await pane.pressSlider('Stroke', 'ArrowRight');
  await page.keyboard.press('Escape');
  await expect
    .poll(() => pane.calls('save_editor_settings'))
    .toEqual([
      {
        settings: {
          tool: 'arrow',
          color: '#22c55e',
          strokeWidth: 13,
          padding: 40,
          background: 'ocean',
        },
      },
    ]);
  await expect.poll(() => pane.calls('hide_image_editor')).toHaveLength(1);
});

test('a tool that Pane does not know becomes the first one', async ({
  pane,
  page,
}) => {
  pane.reply('get_editor_settings', {
    tool: 'laser',
    color: '#22c55e',
    strokeWidth: 8,
    padding: 0,
    background: 'laser',
  });
  await pane.open('image-editor');

  await expect(
    page.getByRole('button', { name: 'Crop', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('a hint shows for the keyboard, and Escape still closes the editor', async ({
  pane,
  page,
}) => {
  await pane.open('image-editor');
  await page.getByRole('button', { name: 'Crop', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Hand (pan) (Space)')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect.poll(() => pane.calls('hide_image_editor')).toHaveLength(1);
  await expect(page.getByText('Hand (pan) (Space)')).toBeHidden();
});
