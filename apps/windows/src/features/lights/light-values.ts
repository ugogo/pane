import type {
  Light,
  LightPresetTarget,
  LightState,
  applyLightPreset,
} from '@/lib/commands';
import type { StatusMessage } from '@/lib/status';

export type Rgb = Pick<LightState, 'r' | 'g' | 'b'>;

/** Shown for a light that Pane has not set yet. */
const DEFAULT_STATE: LightState = {
  r: 255,
  g: 255,
  b: 255,
  brightness: 0.75,
  on: true,
};

/** What the card of a light starts with. */
export function initialValues({ state }: Light) {
  const { brightness, on, ...color } = state ?? DEFAULT_STATE;
  const lit = on && brightness > 0;

  return {
    color: rgbToHex(color),
    brightness: Math.round((lit ? brightness : DEFAULT_STATE.brightness) * 100),
  };
}

export function presetTarget({ id, state }: Light): LightPresetTarget {
  return { key: id, ...(state ?? DEFAULT_STATE) };
}

export function hexToRgb(hex: string): Rgb | null {
  const digits = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!digits) return null;

  const value = Number.parseInt(digits, 16);
  return { r: value >> 16, g: (value >> 8) & 255, b: value & 255 };
}

export function rgbToHex({ r, g, b }: Rgb) {
  const digits = [r, g, b].map((channel) =>
    channel.toString(16).padStart(2, '0'),
  );

  return `#${digits.join('')}`;
}

export function describePresetResults(
  name: string,
  results: Awaited<ReturnType<typeof applyLightPreset>>,
): StatusMessage {
  if (results.length === 0) {
    return { status: 'warn', message: `Preset "${name}" has no saved lights.` };
  }

  const errors = results.filter(([, error]) => error !== null);

  if (errors.length === 0) {
    return {
      status: 'pass',
      message: `Applied "${name}" to ${results.length} light${results.length === 1 ? '' : 's'}.`,
    };
  }

  const failed = errors.map(([key, error]) => `${key} (${error})`).join(', ');

  return {
    status: 'warn',
    message: `Applied ${results.length - errors.length}/${results.length}; failed: ${failed}`,
  };
}
