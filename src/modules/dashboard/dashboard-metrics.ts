import { daysBetween, shiftIsoDate } from '../../common/utils/iso-date.js';

export function sumDays(
  counts: Map<string, number>,
  today: string,
  fromOffset: number,
  toOffset: number,
): number {
  let total = 0;
  for (let offset = fromOffset; offset <= toOffset; offset++) {
    total += counts.get(shiftIsoDate(today, offset)) ?? 0;
  }
  return total;
}

// activeDays = days with at least one completed task
export function computeStreaks(
  activeDays: string[],
  today: string,
): { current: number; best: number } {
  const sorted = [...new Set(activeDays)].sort();

  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of sorted) {
    run = previous !== null && daysBetween(previous, day) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }

  // Today may still be empty: the streak is alive until the day ends
  const active = new Set(sorted);
  let cursor = active.has(today) ? today : shiftIsoDate(today, -1);
  let current = 0;
  while (active.has(cursor)) {
    current++;
    cursor = shiftIsoDate(cursor, -1);
  }
  return { current, best };
}
