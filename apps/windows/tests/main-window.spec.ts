import { monitors } from './fake-data';
import { expect, test } from './pane';

test('leaving Display sends the last slider change', async ({ pane }) => {
  await pane.open('display');
  await pane.pressSlider('Brightness', 'ArrowRight');
  await pane.goTo('Sound');

  await expect
    .poll(() => pane.calls('set_monitor'))
    .toEqual([{ id: '0', control: 'brightness', value: 71 }]);
});

test('leaving Sound sends the last volume change', async ({ pane }) => {
  await pane.open('sound');
  await pane.pressSlider('Volume', 'ArrowRight');
  await pane.goTo('Display');

  await expect
    .poll(() => pane.calls('set_volume'))
    .toEqual([{ direction: 'output', volume: 0.61 }]);
});

test('screen sync settings survive leaving Lights', async ({ pane, page }) => {
  await pane.open('lights');
  await page.getByRole('button', { name: 'Adjust' }).click();
  // A hidden slider takes no keys.
  await expect(pane.slider('Brightness')).toBeVisible();
  await pane.pressSlider('Brightness', 'ArrowRight');
  await pane.goTo('Sound');

  await expect
    .poll(() => pane.calls('retune_ambient_sync'))
    .toEqual([{ settings: expect.objectContaining({ brightness: 0.61 }) }]);
  await expect
    .poll(() => pane.calls('save_ambient_settings'))
    .toEqual([{ settings: expect.objectContaining({ brightness: 0.61 }) }]);

  await pane.goTo('Lights');
  await page.getByRole('button', { name: 'Adjust' }).click();

  await expect(pane.slider('Brightness')).toHaveValue('61');
});

test('a slow monitor read does not undo a slider change', async ({ pane }) => {
  const [monitor, other] = monitors;
  const reads = () => pane.calls('list_monitors').length;

  // Pane reads again until every monitor is ready.
  pane.reply('list_monitors', [monitor, { ...other, ready: false }]);
  await pane.open('display');
  await expect(pane.slider('Brightness')).toHaveValue('70');

  pane.reply('list_monitors', [monitor, other]);
  pane.hold('list_monitors');
  await expect.poll(reads).toBe(2);
  await pane.pressSlider('Brightness', 'ArrowRight');

  const moved = { ...monitor.brightness, value: 71 };
  pane.reply('list_monitors', [{ ...monitor, brightness: moved }, other]);
  pane.release('list_monitors');

  // The second answer is dropped, so a third read follows.
  await expect.poll(reads).toBe(3);
  await expect(pane.slider('Brightness')).toHaveValue('71');
});

test('the volume slider follows Windows', async ({ pane }) => {
  await pane.open('sound');
  await expect(pane.slider('Volume')).toHaveValue('60');

  await pane.emit('audio-volume-changed', {
    direction: 'output',
    volume: 0.25,
    muted: false,
  });

  await expect(pane.slider('Volume')).toHaveValue('25');
});

test('warmth changes the color balance of the monitor', async ({ pane }) => {
  await pane.open('display');
  await pane.slider('Warmth').fill('100');

  await expect
    .poll(() => pane.calls('set_monitor'))
    .toEqual([
      { id: '0', control: 'redGain', value: 100 },
      { id: '0', control: 'greenGain', value: 65 },
      { id: '0', control: 'blueGain', value: 15 },
    ]);
});

test('muting and choosing a device act on the right side', async ({
  pane,
  page,
}) => {
  await pane.open('sound');
  await page.getByRole('button', { name: 'Toggle input mute' }).click();
  await page.getByRole('button', { name: 'Headphones', exact: true }).click();

  await expect
    .poll(() => pane.calls('set_mute'))
    .toEqual([{ direction: 'input', muted: false }]);
  await expect
    .poll(() => pane.calls('set_default_audio_device'))
    .toEqual([{ deviceId: 'b' }]);
});

test('a failed capture shows the error', async ({ pane, page }) => {
  pane.fail('capture_fullscreen', 'The screen could not be read.');
  await pane.open('capture');
  await page.getByRole('button', { name: 'Capture full screen' }).click();

  await expect(page.getByText('The screen could not be read.')).toBeVisible();
  expect(pane.calls('show_capture_preview')).toEqual([]);
});

test('a display preset can be saved, updated, applied and deleted', async ({
  pane,
  page,
}) => {
  const saved = ['Day', 'Night', 'Film'].map((name) => ({ name }));
  pane.reply('save_monitor_preset', saved);
  await pane.open('display');

  await page.getByRole('button', { name: 'Save preset' }).click();
  await page.getByLabel('Preset name').fill('Film');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('button', { name: 'Film', exact: true }),
  ).toBeVisible();

  const options = page.getByRole('button', { name: 'Night preset options' });
  await options.click();
  await page.getByRole('menuitem', { name: 'Replace' }).click();
  await expect(
    page.getByText('Updated "Night" to current settings.'),
  ).toBeVisible();

  pane.reply('restore_monitor_preset', saved);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect
    .poll(() => pane.calls('restore_monitor_preset'))
    .toEqual([{ name: 'Night' }]);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeHidden();

  await page.getByRole('button', { name: 'Night', exact: true }).click();
  await expect
    .poll(() => pane.calls('apply_monitor_preset'))
    .toEqual([{ name: 'Night' }]);

  pane.reply('delete_monitor_preset', [saved[0], saved[2]]);
  await options.click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(options).toBeHidden();

  pane.reply('restore_monitor_preset', saved);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(options).toBeVisible();
  await expect(page.getByText('Deleted "Night"')).toBeHidden();

  expect(pane.calls('save_monitor_preset')).toEqual([
    { name: 'Film' },
    { name: 'Night' },
  ]);
  expect(pane.calls('apply_monitor_preset')).toEqual([{ name: 'Night' }]);
  expect(pane.calls('delete_monitor_preset')).toEqual([{ name: 'Night' }]);
  expect(pane.calls('restore_monitor_preset')).toEqual([
    { name: 'Night' },
    { name: 'Night' },
  ]);
});

test('a display preset is saved after the last slider change', async ({
  pane,
  page,
}) => {
  pane.hold('set_monitor');
  await pane.open('display');
  await pane.pressSlider('Brightness', 'ArrowRight');
  await page.getByRole('button', { name: 'Night preset options' }).click();
  await page.getByRole('menuitem', { name: 'Replace' }).click();

  await expect.poll(() => pane.calls('set_monitor')).toHaveLength(1);
  expect(pane.calls('save_monitor_preset')).toEqual([]);

  pane.release('set_monitor');
  await expect.poll(() => pane.calls('save_monitor_preset')).toHaveLength(1);
});

test('a display preset names the monitor that refused it', async ({
  pane,
  page,
}) => {
  pane.reply('apply_monitor_preset', { monitors, refused: ['LG 27GP850'] });
  await pane.open('display');
  await page.getByRole('button', { name: 'Night', exact: true }).click();

  await expect(
    page.getByText('Applied "Night", but not all of it reached LG 27GP850.'),
  ).toBeVisible();
});

test('a capture shortcut can be recorded and cleared', async ({
  pane,
  page,
}) => {
  await pane.open('capture');
  const shortcut = page.getByRole('button', { name: 'Area capture shortcut' });

  await shortcut.click();
  await page.keyboard.down('Control');
  await expect(shortcut).toHaveText('Ctrl');
  await page.keyboard.press('Shift+ArrowUp');
  await expect(shortcut).toHaveText('Ctrl+Shift+Up');
  await page.keyboard.up('Control');

  await shortcut.click();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await expect(shortcut).toHaveText('Click, then press the keys');

  expect(pane.calls('set_capture_hotkey')).toEqual([
    { action: 'area', accelerator: 'CmdOrCtrl+Shift+Up' },
  ]);
  expect(pane.calls('clear_capture_hotkey')).toEqual([{ action: 'area' }]);
});

test('Tab passes a shortcut field without recording it', async ({
  pane,
  page,
}) => {
  await pane.open('capture');
  const shortcut = page.getByRole('button', { name: 'Area capture shortcut' });

  await shortcut.focus();
  await page.keyboard.press('Tab');
  await expect(shortcut).not.toBeFocused();

  await shortcut.click();
  await page.keyboard.press('Meta+Shift+4');
  await expect
    .poll(() => pane.calls('set_capture_hotkey'))
    .toEqual([{ action: 'area', accelerator: 'Shift+Super+4' }]);
});

test('new captures can stay off the clipboard', async ({ pane, page }) => {
  pane.reply('set_capture_options', { copy: false, sound: true });
  await pane.open('capture');
  const copy = page.getByRole('switch', { name: 'Copy new captures' });
  await copy.click();

  await expect(copy).not.toBeChecked();
  expect(pane.calls('set_capture_options')).toEqual([
    { options: { copy: false, sound: true } },
  ]);
});

test('a shortcut that another app holds is reported', async ({
  pane,
  page,
}) => {
  pane.reply('get_capture_hotkeys', {
    fullscreen: 'Ctrl+Shift+1',
    area: '',
    inactive: ['fullscreen'],
  });
  await pane.open('capture');

  const warning = page.getByText('Another app already uses Ctrl+Shift+1.');
  await expect(warning).toBeVisible();

  await page
    .getByRole('button', { name: 'Full screen capture shortcut' })
    .click();
  await page.keyboard.press('Control+Shift+2');
  await expect(warning).toHaveCount(0);
});

test('an update can be installed', async ({ pane, page }) => {
  pane.reply('plugin:updater|check', { rid: 1, version: '2.1.0' });
  await pane.open('startup');

  const notice = page.locator('[data-slot="alert"]');
  await expect(notice).toContainText('Pane 2.1.0 is available');
  await expect(notice).toHaveScreenshot('update-available.png');

  pane.hold('plugin:updater|download_and_install');
  await notice.getByRole('button', { name: 'Update' }).click();
  await expect(notice).toContainText('Installing Pane 2.1.0');
  await expect(
    page.getByRole('button', { name: 'Check for updates' }),
  ).toBeDisabled();

  await pane.release('plugin:updater|download_and_install');
  await expect(notice).toContainText('Pane 2.1.0 is installed');
  await notice.getByRole('button', { name: 'Restart' }).click();
  await expect.poll(() => pane.calls('plugin:process|restart')).toHaveLength(1);
});

test('Pane looks for an update once a day', async ({ pane, page }) => {
  await page.clock.install();
  await pane.open('startup');
  const checks = () => pane.calls('plugin:updater|check');
  await expect(page.getByText('Pane is up to date.')).toBeVisible();
  expect(checks()).toHaveLength(1);

  pane.reply('plugin:updater|check', { rid: 1, version: '2.1.0' });
  await page.clock.fastForward('24:00:00');
  await expect(page.locator('[data-slot="alert"]')).toContainText(
    'Pane 2.1.0 is available',
  );

  // It is on offer already.
  await page.clock.fastForward('24:00:00');
  await expect.poll(checks).toHaveLength(2);
});

test('favorite devices come first, also those from older versions', async ({
  pane,
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('pane.audio.favorites.output', '["a"]');
  });
  await pane.open('sound');

  const favorites = page.getByRole('button', { name: /^Favorite/ });
  await expect(favorites.first()).toHaveAccessibleName(/Speakers/);
  expect(pane.calls('set_favorite_devices')).toEqual([{ ids: ['a'] }]);

  await page.getByRole('button', { name: 'Favorite Headphones' }).click();
  await expect(favorites.first()).toHaveAccessibleName(/Headphones/);
  expect(pane.calls('set_favorite_devices')).toEqual([
    { ids: ['a'] },
    { ids: ['a', 'b'] },
  ]);
});

test('a failed update check only shows on the System page', async ({
  pane,
  page,
}) => {
  pane.fail('plugin:updater|check', 'No network.');
  await pane.open('capture');
  await expect(page.getByRole('button', { name: 'Select area' })).toBeVisible();
  await expect(page.getByText('No network.')).toHaveCount(0);

  await pane.goTo('System');
  await expect(
    page.getByText('Could not check for updates: No network.'),
  ).toBeVisible();
});

test('Rust decides whether the window shows at the start', async ({ pane }) => {
  await pane.open('capture');

  await expect.poll(() => pane.calls('main_window_ready')).toHaveLength(1);
  expect(pane.calls('plugin:window|show')).toEqual([]);
});

test('the folder for captures can be changed', async ({ pane, page }) => {
  pane.reply('save_captures_to_desktop', {
    path: 'C:\\Users\\Sam\\Desktop',
    isDesktop: true,
  });
  pane.reply('choose_capture_folder', { path: 'D:\\Shots', isDesktop: false });
  await pane.open('capture');

  await page.getByRole('button', { name: 'Use Desktop' }).click();
  await expect(page.getByText('C:\\Users\\Sam\\Desktop')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use Desktop' })).toBeHidden();

  await page.getByRole('button', { name: 'Change…' }).click();
  await expect(page.getByText('D:\\Shots')).toBeVisible();
});

test('Pane opens on the last page', async ({ pane, page }) => {
  await pane.open('');
  await expect(page).toHaveURL(/capture$/);
  await pane.goTo('Sound');
  await expect(page).toHaveURL(/sound$/);

  await page.goto('/');
  await expect(page).toHaveURL(/sound$/);
});

test('the pages show what the tray menu changed', async ({ pane, page }) => {
  await pane.open('display');
  const brightness = pane.slider('Brightness');
  await expect(brightness).toBeVisible();
  const dimmed = monitors.map((monitor) => ({
    ...monitor,
    brightness: { ...monitor.brightness, value: 12 },
  }));

  await pane.emit('monitors-changed', dimmed);
  await expect(brightness).toHaveValue('12');

  // Also while another page is open.
  await pane.goTo('Sound');
  await expect(pane.slider('Volume')).toBeVisible();
  await pane.emit('monitors-changed', monitors);
  await pane.goTo('Display');
  await expect(brightness).toHaveValue(String(monitors[0].brightness.value));

  const reads = pane.calls('list_audio_devices').length;
  await pane.emit('audio-devices-changed');
  await pane.goTo('Sound');
  await expect
    .poll(() => pane.calls('list_audio_devices').length)
    .toBeGreaterThan(reads);

  await pane.emit('tray-notice', 'The strip is unplugged.');
  await expect(page.getByText('The strip is unplugged.')).toBeVisible();
});
