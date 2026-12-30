import type * as Commands from '../src/lib/commands';

type Api = typeof Commands;
type Reply<Name extends keyof Api> = Api[Name] extends (
  ...args: never[]
) => Promise<infer Value>
  ? Value
  : never;

const sampleImage = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">
    <rect width="1280" height="720" fill="#cfe0f5"/>
    <rect x="120" y="100" width="700" height="420" rx="16" fill="#fff"/>
    <rect x="160" y="150" width="380" height="36" fill="#234"/>
    <rect x="160" y="220" width="600" height="16" fill="#9ab"/>
    <rect x="160" y="256" width="540" height="16" fill="#9ab"/>
    <circle cx="1040" cy="300" r="120" fill="#e8743b"/>
  </svg>`,
)}`;

const capture: Reply<'takeLatestCaptureFull'> = {
  id: 7,
  url: sampleImage,
  width: 1280,
  height: 720,
  problem: null,
};

const feature = (value: number, supported = true) => ({
  value,
  max: 100,
  supported,
});

const unsupported = feature(0, false);

export const monitors: Reply<'listMonitors'> = [
  {
    id: '0',
    name: 'Dell U2723QE',
    ready: true,
    brightness: feature(70),
    contrast: feature(60),
    redGain: feature(100),
    greenGain: feature(90),
    blueGain: feature(80),
  },
  {
    id: '1',
    name: 'LG 27GP850',
    ready: true,
    brightness: unsupported,
    contrast: unsupported,
    redGain: unsupported,
    greenGain: unsupported,
    blueGain: unsupported,
  },
];

const monitorPresets: Reply<'getMonitorPresets'> = ['Day', 'Night'].map(
  (name) => ({
    name,
    brightnessPct: 50,
    contrastPct: 50,
    redGainPct: 100,
    greenGainPct: 100,
    blueGainPct: 100,
  }),
);

const byDirection =
  <Value>(values: Record<Commands.AudioDirection, Value>) =>
  ({ direction }: { direction: Commands.AudioDirection }) =>
    values[direction];

/** What each command answers unless a test says otherwise. Others give null. */
export const replies = {
  'plugin:app|version': '2.0.0',

  get_recent_problems: [
    {
      text: '[restore] could not go on with screen sync: not connected',
      at: Date.UTC(2026, 0, 5, 12),
      count: 3,
    },
  ] satisfies Reply<'getRecentProblems'>,
  get_process_metrics: {
    pid: 4242,
    startupMs: 812,
    workingSetBytes: 9e7,
    workingSetMb: 90,
    virtualMemoryBytes: 2e8,
    virtualMemoryMb: 200,
  } satisfies Reply<'getProcessMetrics'>,
  get_run_at_startup: true satisfies Reply<'getRunAtStartup'>,

  get_capture_hotkeys: {
    fullscreen: 'Ctrl+Shift+1',
    area: '',
    inactive: [],
  } satisfies Reply<'getCaptureHotkeys'>,
  get_capture_options: {
    copy: true,
    sound: true,
  } satisfies Reply<'getCaptureOptions'>,
  get_capture_folder: {
    path: 'C:\\Users\\Sam\\Pictures\\Captures',
    isDesktop: false,
  } satisfies Reply<'getCaptureFolder'>,
  take_latest_capture: capture,
  take_latest_capture_full: capture,
  take_latest_capture_edit: {
    ...capture,
    sessionId: 1,
    crop: { x: 160, y: 90, width: 900, height: 500 },
  } satisfies Reply<'takeLatestCaptureEdit'>,
  get_editor_settings: {
    tool: 'crop',
    color: '#f43f5e',
    strokeWidth: 8,
    padding: 0,
    background: '',
  } satisfies Reply<'getEditorSettings'>,
  commit_latest_capture_edit: 8,
  replace_latest_capture_with_edit: 9,
  area_selector_origin: [100, 50] satisfies Reply<'areaSelectorOrigin'>,

  list_monitors: monitors,
  get_monitor_presets: monitorPresets,
  apply_monitor_preset: {
    monitors,
    refused: [],
  } satisfies Reply<'applyMonitorPreset'>,

  list_audio_devices: byDirection<Reply<'listAudioDevices'>>({
    output: [
      { id: 'a', name: 'Speakers (Realtek)', isDefault: true },
      { id: 'b', name: 'Headphones', isDefault: false },
    ],
    input: [{ id: 'c', name: 'Microphone (USB)', isDefault: true }],
  }),
  get_favorite_devices: [] satisfies Reply<'getFavoriteDevices'>,
  set_favorite_devices: ({ ids }: { ids: string[] }) =>
    ids satisfies Reply<'setFavoriteDevices'>,
  get_volume: byDirection<Reply<'getVolume'>>({
    output: { volume: 0.6, muted: false },
    input: { volume: 0.8, muted: true },
  }),

  set_light: ({ r, g, b, brightness }: Commands.LightState) =>
    ({
      state: { r, g, b, brightness, on: true },
      warning: null,
    }) satisfies Reply<'setLight'>,
  turn_off_light: {
    state: { r: 255, g: 120, b: 40, brightness: 0, on: false },
    warning: null,
  } satisfies Reply<'turnOffLight'>,

  list_lights: {
    lights: [
      {
        id: 'dynamic:k',
        name: 'Gaming keyboard',
        description: 'Windows Dynamic Lighting',
        disabledReason: 'Package identity missing.',
        state: null,
      },
      {
        id: 'msi',
        name: 'MSI motherboard',
        description: 'Mystic Light ARGB headers',
        disabledReason: null,
        state: { r: 255, g: 120, b: 40, brightness: 0.7, on: true },
      },
      {
        id: 'dxlight',
        name: 'DX Light strip',
        description: 'Robobloq monitor bias strip',
        disabledReason: null,
        state: null,
      },
    ],
    problems: [],
  } satisfies Reply<'listLights'>,
  get_light_presets: [
    { name: 'Evening', targets: [] },
  ] satisfies Reply<'getLightPresets'>,
  ambient_sync_status: true satisfies Reply<'ambientSyncStatus'>,
  get_ambient_settings: {
    brightness: 0.6,
    saturation: 1.5,
    warmth: 1,
    zones: 5,
    fps: 30,
  } satisfies Reply<'getAmbientSettings'>,

  get_accent_popup_enabled: true satisfies Reply<'getAccentPopupEnabled'>,
} satisfies Record<string, unknown>;
