import { expect, test } from './pane';

test('a light can be set and turned off', async ({ pane, page }) => {
  await pane.open('lights');
  const swatch = page.getByRole('button', { name: /Color for MSI/ });
  const card = page.locator('[data-slot="card"]').filter({ has: swatch });

  await card.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('MSI: rgb(255,120,40) at 70%.')).toBeVisible();

  await card.getByRole('button', { name: 'Off' }).click();
  await expect(page.getByText('Off.', { exact: true })).toBeVisible();

  expect(pane.calls('apply_msi_lighting')).toEqual([
    { r: 255, g: 120, b: 40, brightness: 0.7 },
    { r: 0, g: 0, b: 0, brightness: 0 },
  ]);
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
