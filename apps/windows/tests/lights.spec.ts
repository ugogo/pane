import type { Page } from '@playwright/test';
import type { LightState } from '../src/lib/commands';
import { replies } from './fake-data';
import { expect, test } from './pane';

const blue = { r: 0, g: 0, b: 255, brightness: 0.3, on: true };

/** What a preset did to a light. */
const reached = (id: string, name: string, state: LightState) => ({
  id,
  name,
  state,
  error: null,
  warning: null,
});
const busyStrip = {
  id: 'dxlight',
  name: 'DX Light strip',
  state: null,
  error: 'device is busy',
  warning: null,
};

function lightCard(page: Page, name: string) {
  const swatch = page.getByRole('button', { name: `Color for ${name}` });
  const card = page.locator('[data-slot="card"]').filter({ has: swatch });

  return {
    color: swatch.locator('[data-slot="color-picker-swatch"]'),
    brightness: card.getByRole('slider', { name: 'Brightness' }),
    power: card.getByRole('switch', { name }),
  };
}

/** The usual lights, with another state for the MSI motherboard. */
function lightsWith(state: LightState) {
  const lights = replies.list_lights.lights.map((light) =>
    light.id === 'msi' ? { ...light, state } : light,
  );

  return { lights, problems: [] };
}

test('a light follows every change, and can be turned off', async ({
  pane,
  page,
}) => {
  await pane.open('lights');
  const msi = lightCard(page, 'MSI motherboard');

  await msi.brightness.press('ArrowRight');
  await expect
    .poll(() => pane.calls('set_light'))
    .toEqual([{ id: 'msi', r: 255, g: 120, b: 40, brightness: 0.71 }]);

  await msi.power.click();
  await expect(msi.power).not.toBeChecked();
  await expect
    .poll(() => pane.calls('turn_off_light'))
    .toEqual([{ id: 'msi' }]);

  await msi.power.click();
  await expect(msi.power).toBeChecked();
  await expect.poll(() => pane.calls('set_light')).toHaveLength(2);
});

test('a slow light only gets the last of several changes', async ({
  pane,
  page,
}) => {
  await pane.open('lights');
  const msi = lightCard(page, 'MSI motherboard');
  const levels = () =>
    pane.calls('set_light').map(({ brightness }) => brightness);

  pane.hold('set_light');
  await msi.brightness.press('ArrowLeft');
  await expect.poll(levels).toEqual([0.69]);

  await msi.brightness.press('ArrowLeft');
  await msi.brightness.press('ArrowLeft');
  await page.waitForTimeout(300);
  expect(levels()).toEqual([0.69]);

  pane.release('set_light');
  await expect.poll(levels).toEqual([0.69, 0.67]);
  await expect(msi.brightness).toHaveValue('67');
});

test('a light that fails says why', async ({ pane, page }) => {
  pane.fail('set_light', 'The light is unplugged.');
  await pane.open('lights');
  await lightCard(page, 'MSI motherboard').brightness.press('ArrowLeft');

  await expect(page.getByText('The light is unplugged.')).toBeVisible();
});

test('a light is saved in a preset with its last change', async ({
  pane,
  page,
}) => {
  pane.reply('save_light_preset', [{ name: 'Evening', targets: [] }]);
  pane.hold('set_light');
  await pane.open('lights');
  await lightCard(page, 'MSI motherboard').brightness.press('ArrowLeft');
  await page.getByRole('button', { name: 'Evening preset options' }).click();
  await page.getByRole('menuitem', { name: 'Replace' }).click();

  await expect.poll(() => pane.calls('set_light')).toHaveLength(1);
  expect(pane.calls('save_light_preset')).toEqual([]);

  pane.release('set_light');
  await expect.poll(() => pane.calls('save_light_preset')).toHaveLength(1);
});

test('a preset reports the lights that failed', async ({ pane, page }) => {
  pane.reply('apply_light_preset', [
    reached('msi', 'MSI motherboard', blue),
    busyStrip,
  ]);
  await pane.open('lights');
  await page.getByRole('button', { name: 'Evening', exact: true }).click();

  await expect(
    page.getByText('Applied 1/2; failed: DX Light strip (device is busy)'),
  ).toBeVisible();
});

test('a preset tells that the strip follows the screen for now', async ({
  pane,
  page,
}) => {
  const warning = 'It shows this once screen sync stops.';
  pane.reply('apply_light_preset', [
    { ...reached('dxlight', 'DX Light strip', blue), warning },
  ]);
  await pane.open('lights');
  await page.getByRole('button', { name: 'Evening', exact: true }).click();

  await expect(page.getByText(`DX Light strip: ${warning}`)).toBeVisible();
});

test('screen sync that goes on by itself shows on the page', async ({
  pane,
  page,
}) => {
  pane.reply('ambient_sync_status', false);
  await pane.open('lights');
  const sync = page.getByRole('switch', { name: 'Screen sync' });
  await expect(sync).not.toBeChecked();

  pane.reply('ambient_sync_status', true);
  await pane.emit('lights-changed');
  await expect(sync).toBeChecked();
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
  await page.getByRole('button', { name: 'Save preset' }).click();

  const dialog = page.getByRole('dialog', { name: 'Save preset' });
  const save = dialog.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();

  await dialog.getByLabel('Preset name').fill(' Film ');
  await save.click();
  await expect(dialog).toBeHidden();

  await expect(
    page.getByRole('button', { name: 'Film preset options' }),
  ).toBeVisible();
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

  await strip.brightness.press('ArrowLeft');

  pane.reply('apply_light_preset', [
    reached('msi', 'MSI motherboard', blue),
    busyStrip,
  ]);
  await page.getByRole('button', { name: 'Evening', exact: true }).click();

  await expect(msi.brightness).toHaveValue('30');
  await expect(msi.color).toHaveCSS('background-color', 'rgb(0, 0, 255)');
  // The preset did not reach this one, so it keeps what was picked.
  await expect(strip.brightness).toHaveValue('74');
});

test('a refresh shows what changed outside the card', async ({
  pane,
  page,
}) => {
  await pane.open('lights');
  const msi = lightCard(page, 'MSI motherboard');

  pane.reply('list_lights', lightsWith(blue));
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(msi.brightness).toHaveValue('30');

  pane.reply('list_lights', lightsWith({ ...blue, brightness: 0, on: false }));
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(msi.power).not.toBeChecked();
});

test('the page reads the lights again when the window reopens', async ({
  pane,
  page,
}) => {
  await pane.open('lights');
  const { power } = lightCard(page, 'MSI motherboard');
  await expect(power).toBeChecked();

  pane.reply('list_lights', lightsWith({ ...blue, on: false }));
  await pane.emit('window-reopened');
  await expect(power).not.toBeChecked();
});
