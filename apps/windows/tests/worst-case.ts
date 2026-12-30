import { replies } from './fake-data';

/** Real devices with long names, many of them, and awkward values. */
const LONG_DEVICE =
  'Speakers (2- Focusrite Scarlett 18i20 USB Audio Interface – Loopback)';
const LONG_ERROR =
  'Could not open \\\\?\\hid#vid_1462&pid_7e06&mi_00#8&2f4c5a9d&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}: Access is denied. (os error 5)';

const [monitor] = replies.list_monitors;
const [keyboard, msi, strip] = replies.list_lights.lights;
const names = [
  'Evening',
  'Film & TV',
  '夜のモード',
  'Working from home with the blinds closed',
  'J',
  'Bildschirmhintergrundbeleuchtung',
];

/** Awkward answers for every page, for `pane.reply`. */
export const worstCase: Record<string, unknown> = {
  get_capture_folder: {
    path: 'C:\\Users\\aleksandra.wisniewska-kowalczyk\\OneDrive - Northwind Industries Holdings\\Pictures\\Screenshots\\Q3 Board Deck — FINAL (revised) v12',
    isDesktop: false,
  },
  get_capture_hotkeys: {
    fullscreen: 'CmdOrCtrl+Alt+Shift+Super+PageDown',
    area: 'CmdOrCtrl+Alt+Shift+Super+NumpadMultiply',
    inactive: ['fullscreen', 'area'],
  },
  list_monitors: [
    {
      ...monitor,
      name: 'Samsung Odyssey Neo G9 S49CG954SU DisplayPort (2) – connected through a dock',
    },
    { ...monitor, id: '1', name: '' },
    { ...monitor, id: '2', name: 'LG', ready: false },
  ],
  get_monitor_presets: names.map((name) => ({ name })),
  get_light_presets: names.map((name) => ({ name, targets: [] })),
  list_lights: {
    lights: [
      {
        ...keyboard,
        name: 'Razer BlackWidow V4 Pro 75% Wireless Mechanical Gaming Keyboard',
        disabledReason: LONG_ERROR,
      },
      msi,
      strip,
    ],
    problems: [LONG_ERROR],
  },
  list_audio_devices: ({ direction }: { direction: string }) =>
    direction === 'input'
      ? []
      : [
          { id: 'a', name: LONG_DEVICE, isDefault: true },
          { id: 'b', name: 'TV', isDefault: false },
          ...Array.from({ length: 9 }, (_, index) => ({
            id: `m${index}`,
            name: `${LONG_DEVICE} ${index + 1}`,
            isDefault: false,
          })),
        ],
  // Without a device there is no volume.
  get_volume: ({ direction }: { direction: string }) =>
    direction === 'input' ? null : { volume: 1, muted: false },
  get_recent_problems: Array.from({ length: 50 }, (_, index) => ({
    text: `[lights] restoring ${LONG_DEVICE.replaceAll(' ', '_')} ${index} failed`,
    at: Date.UTC(2026, 0, 5, 12),
    count: 4294967295,
  })),
  get_process_metrics: {
    pid: 4294967,
    startupMs: 0,
    workingSetBytes: 9e9,
    workingSetMb: 8593.4,
    virtualMemoryBytes: 2e12,
    virtualMemoryMb: 2117452.8,
  },
};
