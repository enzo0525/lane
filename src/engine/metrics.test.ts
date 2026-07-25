import { describe, expect, it } from "vitest";
import { runBooking } from "./booking.js";
import { DEFAULT_CALIBRATION } from "./calibration.js";
import { createDay, runDay } from "./day.js";
import { generateDemand } from "./demand.js";
import { computeMetrics } from "./metrics.js";
import { applyDiffs, FLORIDA_TODAY } from "./policy.js";
import { makeRng } from "./rng.js";

const cal = DEFAULT_CALIBRATION;

function metricsFor(policy = FLORIDA_TODAY, seed = 1) {
  const people = generateDemand(makeRng(seed), cal);
  const booking = runBooking(people, policy, cal, makeRng(seed + 1));
  const state = runDay(
    createDay(people, booking, policy, cal, makeRng(seed + 2)),
    policy,
    cal,
    makeRng(seed + 3),
  );
  return computeMetrics(state, cal);
}

describe("computeMetrics", () => {
  it("has outcomes that sum to the population", () => {
    const people = generateDemand(makeRng(1), cal);
    const booking = runBooking(people, FLORIDA_TODAY, cal, makeRng(2));
    const state = runDay(
      createDay(people, booking, FLORIDA_TODAY, cal, makeRng(3)),
      FLORIDA_TODAY,
      cal,
      makeRng(4),
    );
    const m = computeMetrics(state, cal);
    expect(m.served + m.turnedAwayDocs + m.abandoned + m.closedBeforeSeen).toBe(state.visits.size);
  });

  it("reports p90 at or above the average", () => {
    const m = metricsFor();
    expect(m.p90WaitMinutes).toBeGreaterThanOrEqual(m.avgWaitMinutes);
  });

  it("keeps utilization strictly between 0 and 1 for the baseline", () => {
    const m = metricsFor();
    expect(m.counterUtilization).toBeGreaterThan(0);
    expect(m.counterUtilization).toBeLessThan(1);
  });

  it("spreads the same demand thinner as counters increase", () => {
    const few = metricsFor(FLORIDA_TODAY, 23);

    const manyCal = { ...cal, counters: cal.counters * 5 };
    const people = generateDemand(makeRng(23), manyCal);
    const booking = runBooking(people, FLORIDA_TODAY, manyCal, makeRng(24));
    const state = runDay(
      createDay(people, booking, FLORIDA_TODAY, manyCal, makeRng(25)),
      FLORIDA_TODAY,
      manyCal,
      makeRng(26),
    );
    const many = computeMetrics(state, manyCal);

    expect(many.counterUtilization).toBeLessThan(few.counterUtilization);
  });

  it("shows a shorter average wait for the improved policy", () => {
    const before = metricsFor(FLORIDA_TODAY, 21);
    const after = metricsFor(
      applyDiffs(FLORIDA_TODAY, [
        { checkinMode: "self_serve" },
        { triageAtBooking: true },
        { preFilledForms: true },
        { mustStartOnline: true },
        { paperlessDocs: true },
        { waitlistAutoPromote: true },
        { identityBound: true },
        { allocation: "deferred_lottery" },
      ]),
      21,
    );
    expect(after.avgWaitMinutes).toBeLessThan(before.avgWaitMinutes);
    expect(after.served).toBeGreaterThan(before.served);
  });

  it("records a peak outdoor line under the paper process and none without it", () => {
    expect(metricsFor(FLORIDA_TODAY, 22).peakOutsideLine).toBeGreaterThan(0);
    expect(
      metricsFor(applyDiffs(FLORIDA_TODAY, [{ checkinMode: "self_serve" }]), 22).peakOutsideLine,
    ).toBe(0);
  });
});
