import type {
  MonitorControl,
  MonitorFeature,
  MonitorInfo,
  MonitorPreset,
} from '@/lib/commands';
import type { StatusMessage } from '@/lib/status';

export function percent({ value, max }: Pick<MonitorFeature, 'value' | 'max'>) {
  return max > 0 ? Math.round((value / max) * 100) : 0;
}

/** The same list after some controls of one monitor changed. */
export function withValues(
  monitors: MonitorInfo[],
  id: string,
  values: Partial<Record<MonitorControl, number>>,
) {
  return monitors.map((monitor) => {
    if (monitor.id !== id) return monitor;

    const next = { ...monitor };

    for (const [control, value] of Object.entries(values)) {
      const key = control as MonitorControl;
      next[key] = { ...monitor[key], value };
    }

    return next;
  });
}

/** A preset holds percentages, taken from the first monitor Pane can control. */
export function presetFrom(
  monitors: MonitorInfo[],
  name: string,
): MonitorPreset {
  const monitor =
    monitors.find(({ brightness }) => brightness.supported) ?? monitors[0];

  return {
    name,
    brightnessPct: percent(monitor.brightness),
    contrastPct: percent(monitor.contrast),
    redGainPct: percent(monitor.redGain),
    greenGainPct: percent(monitor.greenGain),
    blueGainPct: percent(monitor.blueGain),
  };
}

export function describeMonitors(monitors: MonitorInfo[]): StatusMessage {
  if (monitors.some(({ ready }) => !ready)) {
    return {
      status: 'idle',
      message: 'Reading display settings over DDC/CI…',
    };
  }

  if (monitors.length === 0) {
    return { status: 'warn', message: 'No monitors detected.' };
  }

  if (!monitors.some(({ brightness }) => brightness.supported)) {
    return {
      status: 'warn',
      message:
        "DDC/CI brightness is unavailable. Enable DDC/CI in the monitor's on-screen menu.",
    };
  }

  return { status: 'pass', message: '' };
}
