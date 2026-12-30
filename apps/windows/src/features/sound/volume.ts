/** Windows gives a volume from 0 to 1. */
export function toPercent(volume: number) {
  return Math.round(volume * 100);
}
