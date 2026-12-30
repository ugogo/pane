import { expect, test } from './pane';

test('a light can be set and turned off', async ({ pane, page }) => {
  await pane.open('lights');
  const swatch = page.getByRole('button', { name: /Color for MSI/ });
  const card = page.locator('[data-slot="card"]').filter({ has: swatch });

  await card.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('rgb(255,120,40) at 70%.')).toBeVisible();

  await card.getByRole('button', { name: 'Off' }).click();
  await expect(page.getByText('Off.', { exact: true })).toBeVisible();

  expect(pane.calls('set_light')).toEqual([
    { id: 'msi', r: 255, g: 120, b: 40, brightness: 0.7 },
  ]);
  expect(pane.calls('turn_off_light')).toEqual([{ id: 'msi' }]);
});

test('a preset reports the lights that failed', async ({ pane, page }) => {
  pane.reply('apply_light_preset', [
    ['msi', null],
    ['dxlight', 'device is busy'],
  ]);
  await pane.open('lights');
  await page.getByRole('button', { name: 'Evening', exact: true }).click();

  await expect(
    page.getByText('Applied 1/2; failed: dxlight (device is busy)'),
  ).toBeVisible();
});

test('a kind of light that cannot be listed does not hide the others', async ({
  pane,
  page,
}) => {
  pane.reply('list_lights', {
    lights: [
      {
        id: 'new-kind',
        name: 'Desk lamp',
        description: 'A kind the page does not know',
        disabledReason: null,
        state: null,
      },
    ],
    problems: ['MSI lighting unavailable: no HID'],
  });
  await pane.open('lights');

  await expect(page.getByText('Desk lamp')).toBeVisible();
  await expect(
    page.getByText('MSI lighting unavailable: no HID'),
  ).toBeVisible();
});

test('saving a preset takes the current state of every light', async ({
  pane,
  page,
}) => {
  await pane.open('lights');
  await page.getByRole('button', { name: '+ Save preset' }).click();

  const dialog = page.getByRole('dialog', { name: 'Save preset' });
  const save = dialog.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();

  await dialog.getByLabel('Preset name').fill(' Film ');
  await save.click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText('Saved "Film".')).toBeVisible();
  expect(pane.calls('save_light_preset')).toEqual([
    {
      preset: {
        name: 'Film',
        targets: [
          {
            key: 'dynamic:k',
            r: 255,
            g: 255,
            b: 255,
            brightness: 0.75,
            on: true,
          },
          { key: 'msi', r: 255, g: 120, b: 40, brightness: 0.7, on: true },
          {
            key: 'dxlight',
            r: 255,
            g: 255,
            b: 255,
            brightness: 0.75,
            on: true,
          },
        ],
      },
    },
  ]);
});
