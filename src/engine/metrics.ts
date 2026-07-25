import type { Calibration } from "./calibration.js";
import type { DayState } from "./day.js";
import { waitMinutes } from "./model.js";

export type Metrics = {
  served: number;
  avgWaitMinutes: number;
  p90WaitMinutes: number;
  under15Share: number;
  turnedAwayDocs: number;
  abandoned: number;
  closedBeforeSeen: number;
  counterUtilization: number;
  peakOutsideLine: number;
};

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(p * sorted.length));
  return sorted[idx] ?? 0;
}

export function computeMetrics(s: DayState, cal: Calibration): Metrics {
  const served = s.done.filter((v) => v.outcome === "served");
  const waits = served.map(waitMinutes).sort((a, b) => a - b);
  const total = waits.reduce((sum, w) => sum + w, 0);

  // Utilization counts every visit that occupied a counter, not just served
  // ones: a doc rejection at the counter still burns the transaction time.
  // runDay ticks past closeMinute so in-flight transactions finish, so each
  // transaction is clipped to opening hours before summing — otherwise that
  // overtime has no capacity in the denominator and inflates the ratio.
  const occupied = s.done.filter((v) => v.serviceMinutes !== null);
  const serviceTotal = occupied.reduce((sum, v) => {
    const end = v.doneMinute ?? 0;
    const start = end - (v.serviceMinutes ?? 0);
    const overlap = Math.min(end, cal.closeMinute) - Math.max(start, cal.openMinute);
    return sum + Math.max(0, overlap);
  }, 0);
  const capacity = cal.counters * (cal.closeMinute - cal.openMinute);

  return {
    served: served.length,
    avgWaitMinutes: waits.length === 0 ? 0 : total / waits.length,
    p90WaitMinutes: percentile(waits, 0.9),
    under15Share: waits.length === 0 ? 0 : waits.filter((w) => w < 15).length / waits.length,
    turnedAwayDocs: s.done.filter((v) => v.outcome === "turnedAwayDocs").length,
    abandoned: s.done.filter((v) => v.outcome === "abandoned").length,
    closedBeforeSeen: s.done.filter((v) => v.outcome === "closedBeforeSeen").length,
    counterUtilization: capacity === 0 ? 0 : Math.min(1, serviceTotal / capacity),
    peakOutsideLine: s.peakOutsideLine,
  };
}
