import type { MonitorFeature, MonitorInfo } from '@/lib/commands';

/** How much of each gain the warmest setting takes away. */
const GREEN_REDUCTION = 0.35;
const BLUE_REDUCTION = 0.85;

function maxGain({ max }: MonitorFeature) {
  return max || 100;
}

/** The color gains for a warmth from 0 (neutral) to 100. */
export function warmthToGains(warmth: number, monitor: MonitorInfo) {
  const amount = Math.min(Math.max(warmth, 0), 100) / 100;
  const { redGain, greenGain, blueGain } = monitor;

  return {
    redGain: maxGain(redGain),
    greenGain: Math.round(maxGain(greenGain) * (1 - GREEN_REDUCTION * amount)),
    blueGain: Math.round(maxGain(blueGain) * (1 - BLUE_REDUCTION * amount)),
  };
}

/** Blue moves the most, so it tells the warmth best. */
export function gainsToWarmth({ blueGain }: MonitorInfo) {
  const amount = (1 - blueGain.value / maxGain(blueGain)) / BLUE_REDUCTION;

  return Math.round(Math.min(Math.max(amount, 0), 1) * 100);
}
