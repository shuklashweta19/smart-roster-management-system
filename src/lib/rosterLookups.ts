import { DAY_NAMES } from "./types";
import type { SchedulerHoliday } from "./scheduler/types";

export interface DateMeta {
  dowIdx: number;
  dayName: string;
  isWeekend: boolean;
  isToday: boolean;
  holiday: SchedulerHoliday | undefined;
}

/**
 * In-place push helper for building Map<string, T[]> without O(N^2) array-spread copies.
 */
export function pushToMultiMap<T>(
  map: Map<string, T[]>,
  key: string,
  value: T
): void {
  const existing = map.get(key);
  if (existing) {
    existing.push(value);
  } else {
    map.set(key, [value]);
  }
}

/**
 * Precompute weekday index, weekend flag, today flag, and holiday lookup once per render
 * instead of constructing new Date() instances inside 900+ grid cells.
 */
export function buildDateMetaMap(
  dates: string[],
  holidayMap: Map<string, SchedulerHoliday>,
  todayIso: string
): Map<string, DateMeta> {
  const map = new Map<string, DateMeta>();
  for (const d of dates) {
    const dowIdx = new Date(`${d}T00:00:00.000Z`).getUTCDay();
    map.set(d, {
      dowIdx,
      dayName: DAY_NAMES[dowIdx] ?? "",
      isWeekend: dowIdx === 0 || dowIdx === 6,
      isToday: d === todayIso,
      holiday: holidayMap.get(d),
    });
  }
  return map;
}

/**
 * Compute total workload units and plain-English brand-process names for one cell in O(k),
 * where k is the number of assigned processes for that employee on that date, via Map lookup.
 */
export function summarizeEmployeeDayAssignments<
  T extends {
    id: string;
    workloadWeight: number;
    processName: string;
    brandName: string;
  }
>(
  bpIds: readonly string[],
  bpById: Map<string, T>
): { totalUnits: number; labelText: string } {
  if (bpIds.length === 0) {
    return { totalUnits: 0, labelText: "" };
  }
  let totalUnits = 0;
  const names: string[] = [];
  for (let i = 0; i < bpIds.length; i++) {
    const bp = bpById.get(bpIds[i]);
    if (bp) {
      totalUnits += bp.workloadWeight ?? 1;
      names.push(`${bp.processName} at ${bp.brandName}`);
    }
  }
  return {
    totalUnits,
    labelText: names.join(", "),
  };
}
