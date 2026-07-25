import { describe, expect, it } from "vitest";
import { DEFAULT_CALIBRATION } from "./calibration.js";
import { type ExperimentResult, type LeverResult, stableBundle } from "./experiment.js";
import type { Metrics } from "./metrics.js";
import { INTERVENTIONS } from "./policy.js";

const ZERO: Metrics = {
  served: 0,
  avgWaitMinutes: 0,
  p90WaitMinutes: 0,
  under15Share: 0,
  turnedAwayDocs: 0,
  abandoned: 0,
  closedBeforeSeen: 0,
  counterUtilization: 0,
  peakOutsideLine: 0,
};

/** Synthetic per-seed result. Only the fields stableBundle reads carry meaning:
 *  which levers that seed selected, and each lever's standalone delta. */
function fakeResult(selected: readonly string[], deltas: Record<string, number>): ExperimentResult {
  const levers: LeverResult[] = INTERVENTIONS.map((intervention) => ({
    intervention,
    mean: ZERO,
    deltaAvgWait: deltas[intervention.id] ?? 0,
    iqrAvgWait: [0, 0],
    measurable: true,
    measurableP90: false,
    measurableTurnedAway: false,
    measurablePeakLine: false,
    measurableServed: false,
    dependsOnEstimate: false,
  }));
  return {
    baseline: ZERO,
    levers,
    bundle: { ids: [...selected], metrics: ZERO, deltaAvgWait: 0 },
  };
}

// One replication keeps the stable bundle's re-measurement cheap; this suite is
// about the selection logic, not the engine.
const run = (results: readonly ExperimentResult[], seeds: readonly number[]) =>
  stableBundle(results, DEFAULT_CALIBRATION, 1, seeds);

const ids = (levers: readonly { intervention: { id: string } }[]) =>
  levers.map((l) => l.intervention.id);

describe("stableBundle", () => {
  it("keeps levers selected at all but one seed and drops the rest", () => {
    const r = run(
      [
        fakeResult(["paperless", "prefill", "lottery"], {}),
        fakeResult(["paperless", "prefill", "waitlist"], {}),
        fakeResult(["paperless", "prefill"], {}),
        fakeResult(["paperless", "lottery"], {}),
      ],
      [1, 2, 3, 4],
    );

    expect(ids(r.stable)).toEqual(["paperless", "prefill"]);
    expect(ids(r.unstable)).toEqual(["lottery", "waitlist"]);
  });

  it("orders by selection frequency, then by mean standalone effect", () => {
    const deltas = { paperless: -30, prefill: -10, lottery: -20 };
    const r = run(
      [
        fakeResult(["paperless", "prefill", "lottery"], deltas),
        fakeResult(["paperless", "prefill", "lottery"], deltas),
        fakeResult(["paperless", "prefill", "lottery"], deltas),
        fakeResult(["paperless"], deltas),
      ],
      [1, 2, 3, 4],
    );

    // paperless 4/4 leads on frequency; prefill and lottery tie at 3/4 and
    // break by delta, so the bigger improvement (lottery, -20) comes first.
    expect(ids(r.stable)).toEqual(["paperless", "lottery", "prefill"]);
    expect(r.stable.map((l) => l.selectedAt)).toEqual([4, 3, 3]);
  });

  it("reports each excluded lever's own frequency", () => {
    const r = run(
      [
        fakeResult(["paperless", "lottery", "waitlist"], { waitlist: 21 }),
        fakeResult(["paperless", "lottery"], { waitlist: 21 }),
        fakeResult(["paperless", "lottery"], { waitlist: 21 }),
        fakeResult(["paperless", "waitlist"], { waitlist: 21 }),
      ],
      [1, 2, 3, 4],
    );

    expect(ids(r.unstable)).toEqual(["waitlist"]);
    expect(r.unstable[0]?.selectedAt).toBe(2);
    expect(r.unstable[0]?.deltaAvgWait).toBe(21);
  });

  // The assertion a half-revert of the multi-seed mechanism would fail: the
  // threshold has to track the number of seeds, not sit at a hardcoded 3.
  it("moves the threshold with the seed count", () => {
    const three = run(
      [
        fakeResult(["paperless", "prefill"], {}),
        fakeResult(["paperless", "prefill"], {}),
        fakeResult(["paperless", "lottery"], {}),
      ],
      [1, 2, 3],
    );
    // 2 of 3 clears a threshold of 2; 1 of 3 does not.
    expect(ids(three.stable)).toEqual(["paperless", "prefill"]);
    expect(ids(three.unstable)).toEqual(["lottery"]);

    const five = run(
      [
        fakeResult(["paperless", "prefill"], {}),
        fakeResult(["paperless", "prefill"], {}),
        fakeResult(["paperless", "prefill"], {}),
        fakeResult(["paperless", "prefill"], {}),
        fakeResult(["paperless"], {}),
      ],
      [1, 2, 3, 4, 5],
    );
    // The same 4-selection lever that was stable out of 4 seeds is still
    // stable out of 5 only because the threshold rose to 4 with it.
    expect(ids(five.stable)).toEqual(["paperless", "prefill"]);
    expect(five.stable.map((l) => l.selectedAt)).toEqual([5, 4]);
  });

  it("measures the stable bundle once per seed", () => {
    const seeds = [1, 2, 3, 4];
    const r = run(
      [
        fakeResult(["paperless"], {}),
        fakeResult(["paperless"], {}),
        fakeResult(["paperless"], {}),
        fakeResult(["paperless"], {}),
      ],
      seeds,
    );

    expect(r.seeds).toEqual(seeds);
    expect(r.bundleAvgWait.min).toBeLessThanOrEqual(r.bundleAvgWait.mean);
    expect(r.bundleAvgWait.mean).toBeLessThanOrEqual(r.bundleAvgWait.max);
    expect(r.bundleAvgWait.min).toBeGreaterThan(0);
  });

  it("rejects an empty result set rather than inventing a bundle", () => {
    expect(() => run([], [1])).toThrow();
  });
});
