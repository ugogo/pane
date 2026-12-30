import type { LightPresetResult, LightState } from '@/lib/commands';
import type { StatusMessage } from '@/lib/status';

export type Rgb = Pick<LightState, 'r' | 'g' | 'b'>;

/** In percent, for a light that has none to go back to. */
export const DEFAULT_BRIGHTNESS = 75;

/** Shown for a light that Pane has not set yet. */
const DEFAULT_STATE: LightState = {
  r: 255,
  g: 255,
  b: 255,
  brightness: DEFAULT_BRIGHTNESS / 100,
  on: true,
};

/** What the card shows for the saved state of a light. */
export function cardValues(state: LightState | null) {
  const saved = state ?? DEFAULT_STATE;
  const { brightness } = saved.on ? saved : DEFAULT_STATE;

  return {
    color: rgbToHex(saved),
    brightness: Math.round(brightness * 100),
    on: saved.on,
  };
}

/** Differs between two states when a card has to show something else. */
export function lookOf(state: LightState | null) {
  const { brightness, color, on } = cardValues(state);

  // Pane keeps the color of a light that it turns off.
  return on ? `${color} ${brightness}` : 'off';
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
  results: LightPresetResult[],
): StatusMessage {
  if (results.length === 0) {
    return { status: 'warn', message: `Preset "${name}" has no saved lights.` };
  }

  const errors = results.filter(({ error }) => error !== null);

  if (errors.length === 0) {
    const warnings = results.flatMap(({ name, warning }) =>
      warning ? `${name}: ${warning}` : [],
    );

    return warnings.length > 0
      ? { status: 'warn', message: warnings.join(' ') }
      : { status: 'pass', message: '' };
  }

  const failed = errors
    .map(({ name, error }) => `${name} (${error})`)
    .join(', ');

  return {
    status: 'warn',
    message: `Applied ${results.length - errors.length}/${results.length}; failed: ${failed}`,
  };
}
