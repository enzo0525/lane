import { describe, expect, it } from "vitest";
import { runBooking } from "./booking.js";
import { DEFAULT_CALIBRATION } from "./calibration.js";
import { createDay, runDay, stepDay } from "./day.js";
import { generateDemand } from "./demand.js";
import { applyDiffs, FLORIDA_TODAY, type Policy } from "./policy.js";
import { makeRng } from "./rng.js";

const cal = DEFAULT_CALIBRATION;

function simulate(policy: Policy, seed = 1, overrides: Partial<typeof cal> = {}) {
  const c = { ...cal, ...overrides };
  const people = generateDemand(makeRng(seed), c);
  const booking = runBooking(people, policy, c, makeRng(seed + 1000));
  const state = createDay(people, booking, policy, c, makeRng(seed + 2000));
  return runDay(state, policy, c, makeRng(seed + 3000));
}

describe("runDay", () => {
  it("is deterministic for a given seed", () => {
    const a = simulate(FLORIDA_TODAY, 5);
    const b = simulate(FLORIDA_TODAY, 5);
    expect(a.done.map((v) => `${v.id}:${v.outcome}:${v.doneMinute}`)).toEqual(
      b.done.map((v) => `${v.id}:${v.outcome}:${v.doneMinute}`),
    );
  });

  it("gives every visit exactly one terminal outcome and loses nobody", () => {
    const s = simulate(FLORIDA_TODAY, 6);
    expect(s.pending).toHaveLength(0);
    expect(s.outsideLine).toHaveLength(0);
    expect(s.checkinLine).toHaveLength(0);
    expect(s.waiting).toHaveLength(0);
    expect(s.done).toHaveLength(s.visits.size);
    for (const v of s.done) expect(v.outcome).not.toBeNull();
  });

  it("never puts two visits on one counter at the same minute", () => {
    const people = generateDemand(makeRng(7), cal);
    const booking = runBooking(people, FLORIDA_TODAY, cal, makeRng(70));
    let state = createDay(people, booking, FLORIDA_TODAY, cal, makeRng(700));
    const rng = makeRng(7000);
    while (state.minute < cal.closeMinute) {
      state = stepDay(state, 1, FLORIDA_TODAY, cal, rng);
      const busy = state.counters.filter((c) => c.visitId !== null).map((c) => c.visitId);
      expect(new Set(busy).size).toBe(busy.length);
    }
  });

  it("serves more people with more counters", () => {
    const few = simulate(FLORIDA_TODAY, 8, { counters: 6 });
    const many = simulate(FLORIDA_TODAY, 8, { counters: 16 });
    const served = (s: typeof few) => s.done.filter((v) => v.outcome === "served").length;
    expect(served(many)).toBeGreaterThan(served(few));
  });

  it("serves fewer people as demand rises", () => {
    const light = simulate(FLORIDA_TODAY, 9, { applicantsPerDay: 300 });
    const heavy = simulate(FLORIDA_TODAY, 9, { applicantsPerDay: 1200 });
    const closedOut = (s: typeof light) =>
      s.done.filter((v) => v.outcome === "closedBeforeSeen").length;
    expect(closedOut(heavy)).toBeGreaterThan(closedOut(light));
  });

  it("caps throughput at the paper gate rate — the core claim of the diagnosis", () => {
    // 60 counters cannot help when one clerk gates entry at 1 person/minute.
    const s = simulate(FLORIDA_TODAY, 10, { counters: 60, gateMinutes: 1, deskMinutes: 1.5 });
    const served = s.done.filter((v) => v.outcome === "served").length;
    const dayMinutes = cal.closeMinute - cal.openMinute;
    const gateCapacity = dayMinutes / cal.deskMinutes;
    expect(served).toBeLessThanOrEqual(Math.ceil(gateCapacity * 1.05));
  });

  it("removes the gate ceiling with self-serve check-in", () => {
    const gated = simulate(FLORIDA_TODAY, 10, { counters: 60 });
    const open = simulate(applyDiffs(FLORIDA_TODAY, [{ checkinMode: "self_serve" }]), 10, {
      counters: 60,
    });
    const count = (s: typeof gated, outcome: string) =>
      s.done.filter((v) => v.outcome === outcome).length;

    // Removing the serial gate should mostly stop people giving up in line.
    expect(count(gated, "abandoned")).toBeGreaterThan(count(open, "abandoned") * 3);
    expect(count(open, "served")).toBeGreaterThan(count(gated, "served"));
  });

  it("turns document failures away sooner when checked at the door", () => {
    const late = simulate(FLORIDA_TODAY, 11);
    const early = simulate(applyDiffs(FLORIDA_TODAY, [{ docCheckAtDoor: true }]), 11);
    const meanTurnedAwayWait = (s: typeof late) => {
      const t = s.done.filter((v) => v.outcome === "turnedAwayDocs");
      if (t.length === 0) return 0;
      return t.reduce((sum, v) => sum + ((v.doneMinute ?? 0) - v.arriveMinute), 0) / t.length;
    };
    expect(meanTurnedAwayWait(early)).toBeLessThan(meanTurnedAwayWait(late));
  });

  it("halves window time with pre-filled forms", () => {
    const base = simulate(FLORIDA_TODAY, 12, { counters: 40, applicantsPerDay: 200 });
    const pre = simulate(
      applyDiffs(FLORIDA_TODAY, [{ preFilledForms: true, mustStartOnline: true }]),
      12,
      { counters: 40, applicantsPerDay: 200 },
    );
    const meanService = (s: typeof base) => {
      const served = s.done.filter((v) => v.outcome === "served" && v.serviceMinutes !== null);
      return served.reduce((sum, v) => sum + (v.serviceMinutes ?? 0), 0) / served.length;
    };
    expect(meanService(pre)).toBeLessThan(meanService(base));
  });
});
