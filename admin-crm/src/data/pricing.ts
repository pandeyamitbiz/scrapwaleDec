import type { Segment } from './types';

export const priceKey = (subtypeId: string, zoneId: string, segment: Segment | string) => `${subtypeId}|${zoneId}|${segment}`;

/** New price after a percent change. Rounded to the nearest 50 paise (the step prices already use) and never below 50 paise. */
export function applyPercent(paise: number, percent: number): number {
  return Math.max(50, Math.round((paise * (1 + percent / 100)) / 50) * 50);
}
