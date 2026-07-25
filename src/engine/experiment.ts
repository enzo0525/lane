import { runBooking } from "./booking.js";
import { type Calibration, ESTIMATED_KEYS } from "./calibration.js";
import { createDay, type DayState, runDay } from "./day.js";
import { generateDemand } from "./demand.js";
import { computeMetrics, type Metrics } from "./metrics.js";
import {
  applyDiffs,
  FLORIDA_TODAY,
  INTERVENTIONS,
  type Intervention,
  type Policy,
} from "./policy.js";
import { makeRng, type Rng } from "./rng.js";

export type LeverResult = {
  intervention: Intervention;
  mean: Metrics;
  deltaAvgWait: number;
  iqrAvgWait: [number, number];
  measurable: boolean;
  /** The same IQR-straddles-zero test, applied to the other outcomes the board
   *  reports. A lever can be unmeasurable on wait and decisive on these. */
  measurableP90: boolean;
  measurableTurnedAway: boolean;
  measurablePeakLine: boolean;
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
  "online-eligible": ["applicantsPerDay", "onlineEligibleShare"],
  "must-start-online": ["docFailRate", "preClearanceRate"],
  "mail-fulfillment": ["mailFulfillmentMinutes"],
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
  "cross-trained": ["crossTrainedShare"],
  "tap-to-pay": ["tapToPayMinutes"],
  "offline-checkin": ["outageMinutesPerDay"],
};

/** The one seeding scheme. The live simulator uses it too, so both surfaces
 *  report the same day for the same policy. Offsets are far apart because
 *  near-adjacent LCG seeds produce correlated streams. */
export function buildDay(policy: Policy, cal: Calibration, seed: number): DayState {
  const people = generateDemand(makeRng(seed), cal);
  const booking = runBooking(people, policy, cal, makeRng(seed + 10_007));
  return createDay(people, booking, policy, cal, makeRng(seed + 20_011));
}

export function dayRng(seed: number): Rng {
  return makeRng(seed + 30_013);
}

export function runPolicy(policy: Policy, cal: Calibration, seed: number): Metrics {
  return computeMetrics(runDay(buildDay(policy, cal, seed), policy, cal, dayRng(seed)), cal);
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

/** Paired per-replication deltas of one metric against a reference set of runs.
 *  Pairing is what makes 12-20 replications enough: both arms see the same
 *  people, so the shared day-to-day variance cancels. */
function deltaIqr(
  runs: readonly Metrics[],
  reference: readonly Metrics[],
  f: (m: Metrics) => number,
): [number, number] {
  return quartiles(
    runs.map((m, i) => {
      const r = reference[i];
      return f(m) - (r === undefined ? 0 : f(r));
    }),
  );
}

/** The project's one honesty test: an effect counts only if the middle half of
 *  the paired deltas sits entirely on one side of zero. */
function measurableFrom(iqr: readonly [number, number]): boolean {
  return !(iqr[0] <= 0 && iqr[1] >= 0);
}

function replicate(policy: Policy, cal: Calibration, seed: number, reps: number): Metrics[] {
  return Array.from({ length: reps }, (_, r) => runPolicy(policy, cal, seed + r * 101));
}

export type BundleLever = {
  intervention: Intervention;
  /** How many of the seeds greedily selected this lever. */
  selectedAt: number;
  /** Standalone effect, averaged over the seeds. */
  deltaAvgWait: number;
};

export type Spread = { min: number; max: number; mean: number };

export type StableResult = {
  seeds: readonly number[];
  /** One seed's full ranking, for the lever table. Ranking across seeds is a
   *  different and larger change; the board labels this as single-seed. */
  ranking: ExperimentResult;
  stable: BundleLever[];
  unstable: BundleLever[];
  baselineAvgWait: Spread;
  /** The stable bundle re-measured at every seed. Not the spread of the
   *  per-seed greedy bundles — those are different bundles, and quoting the
   *  best of them next to this lever list would credit four levers with a
   *  seven-lever result. */
  bundleAvgWait: Spread;
  bundleServed: Spread;
  /** What each seed's own greedy bundle reached. Wider than bundleAvgWait
   *  because these are different bundles of different sizes — reported as the
   *  spread of the search, never as this bundle's range. */
  greedyAvgWait: Spread;
};

function spread(values: readonly number[]): Spread {
  const n = Math.max(1, values.length);
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    mean: values.reduce((s, v) => s + v, 0) / n,
  };
}

export function measureBundle(
  ids: readonly string[],
  cal: Calibration,
  replications: number,
  seed: number,
): Metrics {
  const diffs = INTERVENTIONS.filter((iv) => ids.includes(iv.id)).map((iv) => iv.diff);
  return meanMetrics(replicate(applyDiffs(FLORIDA_TODAY, diffs), cal, seed, replications));
}

/** Stability selection. Greedy search over a noisy objective does not reproduce
 *  across seeds — each accepted lever changes the state for every later round,
 *  so one marginal call near the boundary forks the whole path. Keeping only the
 *  levers that survive all but one seed drops that tail. The result is a smaller
 *  improvement that is actually the same improvement next time. */
export function stableBundle(
  results: readonly ExperimentResult[],
  cal: Calibration,
  replications: number,
  seeds: readonly number[],
): StableResult {
  const ranking = results[0];
  if (ranking === undefined) throw new Error("stableBundle needs at least one result");

  const counts = new Map<string, number>();
  for (const r of results) {
    for (const id of r.bundle.ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  const threshold = results.length - 1;
  const levers: BundleLever[] = [];
  for (const [id, selectedAt] of counts) {
    const iv = INTERVENTIONS.find((i) => i.id === id);
    if (iv === undefined) continue;
    const deltas = results.map(
      (r) => r.levers.find((l) => l.intervention.id === id)?.deltaAvgWait ?? 0,
    );
    levers.push({ intervention: iv, selectedAt, deltaAvgWait: spread(deltas).mean });
  }
  levers.sort((a, b) => b.selectedAt - a.selectedAt || a.deltaAvgWait - b.deltaAvgWait);

  const stable = levers.filter((l) => l.selectedAt >= threshold);
  const ids = stable.map((l) => l.intervention.id);
  const measured = seeds.map((s) => measureBundle(ids, cal, replications, s));

  return {
    seeds,
    ranking,
    stable,
    unstable: levers.filter((l) => l.selectedAt < threshold),
    baselineAvgWait: spread(results.map((r) => r.baseline.avgWaitMinutes)),
    bundleAvgWait: spread(measured.map((m) => m.avgWaitMinutes)),
    bundleServed: spread(measured.map((m) => m.served)),
    greedyAvgWait: spread(results.map((r) => r.bundle.metrics.avgWaitMinutes)),
  };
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
        measurableP90: false,
        measurableTurnedAway: false,
        measurablePeakLine: false,
        dependsOnEstimate,
      };
    }
    const runs = replicate(applyDiffs(FLORIDA_TODAY, [iv.diff]), cal, seed, replications);
    const mean = meanMetrics(runs);
    const iqr = deltaIqr(runs, baseRuns, (m) => m.avgWaitMinutes);
    return {
      intervention: iv,
      mean,
      deltaAvgWait: mean.avgWaitMinutes - baseline.avgWaitMinutes,
      iqrAvgWait: iqr,
      measurable: measurableFrom(iqr),
      measurableP90: measurableFrom(deltaIqr(runs, baseRuns, (m) => m.p90WaitMinutes)),
      measurableTurnedAway: measurableFrom(deltaIqr(runs, baseRuns, (m) => m.turnedAwayDocs)),
      measurablePeakLine: measurableFrom(deltaIqr(runs, baseRuns, (m) => m.peakOutsideLine)),
      dependsOnEstimate,
    };
  });

  levers.sort((a, b) => {
    if (a.measurable !== b.measurable) return a.measurable ? -1 : 1;
    return a.deltaAvgWait - b.deltaAvgWait;
  });

  // Greedy forward selection. A candidate must clear both bars: its paired
  // marginal deltas against the current bundle must have an IQR entirely below
  // zero — the same test the standalone ranking uses — and the mean gain must
  // beat 2 minutes. The point estimate alone is smaller than the replication
  // noise, so accepting on it made the whole bundle seed-dependent.
  const chosen: string[] = [];
  const diffs: Array<(typeof INTERVENTIONS)[number]["diff"]> = [];
  let current = baseline;
  let currentRuns = baseRuns;
  const candidates = levers.filter((l) => l.measurable).map((l) => l.intervention);

  for (;;) {
    let best: { iv: Intervention; runs: Metrics[]; metrics: Metrics; gain: number } | null = null;
    for (const iv of candidates) {
      if (chosen.includes(iv.id)) continue;
      const runs = replicate(
        applyDiffs(FLORIDA_TODAY, [...diffs, iv.diff]),
        cal,
        seed,
        replications,
      );
      if (deltaIqr(runs, currentRuns, (m) => m.avgWaitMinutes)[1] >= 0) continue;
      const metrics = meanMetrics(runs);
      const gain = current.avgWaitMinutes - metrics.avgWaitMinutes;
      if (gain < 2) continue;
      if (best === null || gain > best.gain) best = { iv, runs, metrics, gain };
    }
    if (best === null) break;
    chosen.push(best.iv.id);
    diffs.push(best.iv.diff);
    current = best.metrics;
    currentRuns = best.runs;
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
