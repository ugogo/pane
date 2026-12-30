import type { Page } from '@playwright/test';
import type { LightState } from '../src/lib/commands';
import { replies } from './fake-data';
import { expect, test } from './pane';

const orange = { r: 255, g: 120, b: 40, brightness: 0.7, on: true };
const blue = { r: 0, g: 0, b: 255, brightness: 0.3, on: true };

/** What a preset did to a light. */
const reached = (id: string, state: LightState) => ({ id, state, error: null });
const busyStrip = { id: 'dxlight', state: null, error: 'device is busy' };

function lightCard(page: Page, name: string) {
  const swatch = page.getByRole('button', { name: `Color for ${name}` });
  const card = page.locator('[data-slot="card"]').filter({ has: swatch });

  return {
    color: swatch.locator('[data-slot="color-picker-swatch"]'),
    brightness: card.getByRole('slider', { name: 'Brightness' }),
    apply: card.getByRole('button', { name: 'Apply' }),
    off: card.getByRole('button', { name: 'Off' }),
  };
}

/** The usual lights, with another state for the MSI motherboard. */
function lightsWith(state: LightState) {
  const lights = replies.list_lights.lights.map((light) =>
    light.id === 'msi' ? { ...light, state } : light,
  );

  return { lights, problems: [] };
}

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
  pane.reply('apply_light_preset', [reached('msi', blue), busyStrip]);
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

test('saving a preset needs a name', async ({ pane, page }) => {
  pane.reply('save_light_preset', [{ name: 'Film', targets: [] }]);
  await pane.open('lights');
  await page.getByRole('button', { name: '+ Save preset' }).click();

  const dialog = page.getByRole('dialog', { name: 'Save preset' });
  const save = dialog.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();

  await dialog.getByLabel('Preset name').fill(' Film ');
  await save.click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText('Saved "Film".')).toBeVisible();
  expect(pane.calls('save_light_preset')).toEqual([{ name: 'Film' }]);
});

test('a strip that still glows at brightness 0 is not shown as off', async ({
  pane,
  page,
}) => {
  const lights = replies.list_lights.lights.map((light) => ({
    ...light,
    state: { ...blue, brightness: 0 },
  }));
  pane.reply('list_lights', { lights, problems: [] });
  await pane.open('lights');

  await expect(lightCard(page, 'DX Light strip').brightness).toHaveValue('0');
});

test('a card shows what a preset gave its light', async ({ pane, page }) => {
  await pane.open('lights');
  const msi = lightCard(page, 'MSI motherboard');
  const strip = lightCard(page, 'DX Light strip');

  await msi.apply.click();
  await expect(page.getByText('rgb(255,120,40) at 70%.')).toBeVisible();
  await strip.brightness.press('ArrowLeft');

  pane.reply('apply_light_preset', [reached('msi', blue), busyStrip]);
  await page.getByRole('button', { name: 'Evening', exact: true }).click();

  await expect(msi.brightness).toHaveValue('30');
  await expect(msi.color).toHaveCSS('background-color', 'rgb(0, 0, 255)');
  await expect(page.getByText('rgb(255,120,40) at 70%.')).toBeHidden();
  // The preset did not reach this one, so it keeps what was picked.
  await expect(strip.brightness).toHaveValue('74');
});

test('a preset replaces a choice that was not applied', async ({
  pane,
  page,
}) => {
  await pane.open('lights');
  const msi = lightCard(page, 'MSI motherboard');
  await msi.brightness.press('ArrowLeft');
  await expect(msi.brightness).toHaveValue('69');

  pane.reply('apply_light_preset', [reached('msi', orange)]);
  await page.getByRole('button', { name: 'Evening', exact: true }).click();

  await expect(msi.brightness).toHaveValue('70');
});

test('refresh only replaces a choice when the light changed', async ({
  pane,
  page,
}) => {
  await pane.open('lights');
  const msi = lightCard(page, 'MSI motherboard');
  const refresh = page.getByRole('button', { name: 'Refresh' });
  await msi.brightness.press('ArrowLeft');

  pane.reply('list_lights', lightsWith({ ...orange }));
  await refresh.click();
  await expect.poll(() => pane.calls('list_lights').length).toBe(2);
  await expect(refresh).toBeEnabled();
  await expect(msi.brightness).toHaveValue('69');

  pane.reply('list_lights', lightsWith(blue));
  await refresh.click();
  await expect(msi.brightness).toHaveValue('30');
});

test('a card keeps what is picked while it applies', async ({ pane, page }) => {
  await pane.open('lights');
  const msi = lightCard(page, 'MSI motherboard');
  await msi.brightness.press('ArrowLeft');

  pane.hold('set_light');
  await msi.apply.click();
  await msi.brightness.press('ArrowLeft');
  pane.release('set_light');

  await expect(page.getByText('rgb(255,120,40) at 69%.')).toBeVisible();
  await expect(msi.brightness).toHaveValue('68');

  await msi.off.click();
  await expect(page.getByText('Off.', { exact: true })).toBeVisible();
  await expect(msi.brightness).toHaveValue('68');
});
