import { runBooking } from "./booking.js";
import { type Calibration, ESTIMATED_KEYS } from "./calibration.js";
import { createDay, runDay } from "./day.js";
import { generateDemand } from "./demand.js";
import { computeMetrics, type Metrics } from "./metrics.js";
import {
  applyDiffs,
  FLORIDA_TODAY,
  INTERVENTIONS,
  type Intervention,
  type Policy,
} from "./policy.js";
import { makeRng } from "./rng.js";

export type LeverResult = {
  intervention: Intervention;
  mean: Metrics;
  deltaAvgWait: number;
  iqrAvgWait: [number, number];
  measurable: boolean;
  dependsOnEstimate: boolean;
};

export type ExperimentResult = {
  baseline: Metrics;
  levers: LeverResult[];
  bundle: { ids: string[]; metrics: Metrics; deltaAvgWait: number };
};

/** Which calibration keys each intervention's effect flows through. A lever whose
 *  effect rides on an estimated number gets marked in the UI. */
const LEVER_PARAMS: Record<string, Array<keyof Calibration>> = {
  "online-eligible": ["applicantsPerDay"],
  "must-start-online": ["docFailRate"],
  kiosks: ["applicantsPerDay"],
  "mail-fulfillment": [],
  lottery: ["scalperShare", "slotsPerDay"],
  "identity-bound": ["scalperShare", "slotsPerDay"],
  waitlist: ["noShowRate", "slotsPerDay"],
  reminders: ["noShowRate"],
  deposit: ["noShowRate", "depositNoShowMultiplier"],
  "rolling-release": ["scalperShare"],
  "self-checkin": ["gateMinutes", "deskMinutes"],
  "door-doc-check": ["docFailRate"],
  "onsite-checkin": [],
  "triage-at-booking": ["gateMinutes"],
  prefill: ["preFillMultiplier", "preFillAdoption"],
  paperless: ["paperLoopMinutes"],
  "skill-routing": [],
  "cross-trained": [],
  "tap-to-pay": [],
  "offline-checkin": ["outageMinutesPerDay"],
};

export function runPolicy(policy: Policy, cal: Calibration, seed: number): Metrics {
  const people = generateDemand(makeRng(seed), cal);
  const booking = runBooking(people, policy, cal, makeRng(seed + 10_007));
  const day = createDay(people, booking, policy, cal, makeRng(seed + 20_011));
  return computeMetrics(runDay(day, policy, cal, makeRng(seed + 30_013)), cal);
}

function meanMetrics(runs: readonly Metrics[]): Metrics {
  const n = Math.max(1, runs.length);
  const sum = (f: (m: Metrics) => number): number => runs.reduce((s, m) => s + f(m), 0) / n;
  return {
    served: sum((m) => m.served),
    avgWaitMinutes: sum((m) => m.avgWaitMinutes),
    p90WaitMinutes: sum((m) => m.p90WaitMinutes),
    under15Share: sum((m) => m.under15Share),
    turnedAwayDocs: sum((m) => m.turnedAwayDocs),
    abandoned: sum((m) => m.abandoned),
    closedBeforeSeen: sum((m) => m.closedBeforeSeen),
    counterUtilization: sum((m) => m.counterUtilization),
    peakOutsideLine: sum((m) => m.peakOutsideLine),
  };
}

function quartiles(values: readonly number[]): [number, number] {
  const s = [...values].sort((a, b) => a - b);
  const at = (p: number): number => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  return [at(0.25), at(0.75)];
}

function replicate(policy: Policy, cal: Calibration, seed: number, reps: number): Metrics[] {
  return Array.from({ length: reps }, (_, r) => runPolicy(policy, cal, seed + r * 101));
}

export function runExperiment(
  cal: Calibration,
  replications: number,
  seed: number,
): ExperimentResult {
  const baseRuns = replicate(FLORIDA_TODAY, cal, seed, replications);
  const baseline = meanMetrics(baseRuns);

  const levers: LeverResult[] = INTERVENTIONS.map((iv) => {
    const modeled = iv.kind === "modeled" || iv.kind === "policyModeled";
    const dependsOnEstimate = (LEVER_PARAMS[iv.id] ?? []).some((k) => ESTIMATED_KEYS.has(k));
    if (!modeled) {
      return {
        intervention: iv,
        mean: baseline,
        deltaAvgWait: 0,
        iqrAvgWait: [0, 0],
        measurable: false,
        dependsOnEstimate,
      };
    }
    const runs = replicate(applyDiffs(FLORIDA_TODAY, [iv.diff]), cal, seed, replications);
    const deltas = runs.map((m, i) => m.avgWaitMinutes - (baseRuns[i]?.avgWaitMinutes ?? 0));
    const iqr = quartiles(deltas);
    return {
      intervention: iv,
      mean: meanMetrics(runs),
      deltaAvgWait: meanMetrics(runs).avgWaitMinutes - baseline.avgWaitMinutes,
      iqrAvgWait: iqr,
      measurable: !(iqr[0] <= 0 && iqr[1] >= 0),
      dependsOnEstimate,
    };
  });

  levers.sort((a, b) => {
    if (a.measurable !== b.measurable) return a.measurable ? -1 : 1;
    return a.deltaAvgWait - b.deltaAvgWait;
  });

  // Greedy forward selection. Stops once a lever buys less than 2 minutes,
  // which is what exposes redundant levers fixing the same bottleneck.
  const chosen: string[] = [];
  const diffs: Array<(typeof INTERVENTIONS)[number]["diff"]> = [];
  let current = baseline;
  const candidates = levers.filter((l) => l.measurable).map((l) => l.intervention);

  for (;;) {
    let best: { iv: Intervention; metrics: Metrics; gain: number } | null = null;
    for (const iv of candidates) {
      if (chosen.includes(iv.id)) continue;
      const trial = meanMetrics(
        replicate(applyDiffs(FLORIDA_TODAY, [...diffs, iv.diff]), cal, seed, replications),
      );
      const gain = current.avgWaitMinutes - trial.avgWaitMinutes;
      if (best === null || gain > best.gain) best = { iv, metrics: trial, gain };
    }
    if (best === null || best.gain < 2) break;
    chosen.push(best.iv.id);
    diffs.push(best.iv.diff);
    current = best.metrics;
  }

  return {
    baseline,
    levers,
    bundle: {
      ids: chosen,
      metrics: current,
      deltaAvgWait: current.avgWaitMinutes - baseline.avgWaitMinutes,
    },
  };
}
