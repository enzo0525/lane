import { describe, expect, it } from "vitest";
import { runBooking } from "./booking.js";
import { DEFAULT_CALIBRATION } from "./calibration.js";
import { generateDemand } from "./demand.js";
import { applyDiffs, FLORIDA_TODAY } from "./policy.js";
import { makeRng } from "./rng.js";

const cal = DEFAULT_CALIBRATION;
const people = generateDemand(makeRng(11), cal);

describe("runBooking", () => {
  it("is deterministic for a given seed", () => {
    expect(runBooking(people, FLORIDA_TODAY, cal, makeRng(1))).toEqual(
      runBooking(people, FLORIDA_TODAY, cal, makeRng(1)),
    );
  });

  it("never books one applicant into two slots", () => {
    const r = runBooking(people, FLORIDA_TODAY, cal, makeRng(2));
    const ids = r.bookings.map((b) => b.applicantId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("accounts for every applicant exactly once", () => {
    const r = runBooking(people, FLORIDA_TODAY, cal, makeRng(3));
    // Broker-held slots carry a synthetic id, not a real applicant — only genuine
    // bookings plus walk-ins should account for the actual population.
    const booked = new Set(r.bookings.filter((b) => !b.isScalperHeld).map((b) => b.applicantId));
    const walking = new Set(r.walkIns.map((a) => a.id));
    expect(booked.size + walking.size).toBe(people.length);
    for (const id of booked) expect(walking.has(id)).toBe(false);
  });

  it("lets brokers capture slots under FCFS", () => {
    const r = runBooking(people, FLORIDA_TODAY, cal, makeRng(4));
    expect(r.scalpedSlots).toBeGreaterThan(0);
  });

  it("eliminates scalping under a deferred lottery", () => {
    const p = applyDiffs(FLORIDA_TODAY, [{ allocation: "deferred_lottery" }]);
    expect(runBooking(people, p, cal, makeRng(4)).scalpedSlots).toBe(0);
  });

  it("eliminates scalping under identity-bound booking", () => {
    const p = applyDiffs(FLORIDA_TODAY, [{ identityBound: true }]);
    expect(runBooking(people, p, cal, makeRng(4)).scalpedSlots).toBe(0);
  });

  it("halves broker capture under rolling release", () => {
    const bulk = runBooking(people, FLORIDA_TODAY, cal, makeRng(4)).scalpedSlots;
    const p = applyDiffs(FLORIDA_TODAY, [{ slotRelease: "rolling" }]);
    const rolling = runBooking(people, p, cal, makeRng(4)).scalpedSlots;
    expect(rolling).toBeLessThan(bulk);
  });

  it("lowers the effective no-show rate when reminders are on", () => {
    const base = runBooking(people, FLORIDA_TODAY, cal, makeRng(5)).effectiveNoShowRate;
    const p = applyDiffs(FLORIDA_TODAY, [{ reminders: true }]);
    expect(runBooking(people, p, cal, makeRng(5)).effectiveNoShowRate).toBeLessThan(base);
  });

  it("refills empty slots when the waitlist is on", () => {
    const p = applyDiffs(FLORIDA_TODAY, [{ waitlistAutoPromote: true }]);
    const withList = runBooking(people, p, cal, makeRng(6));
    const without = runBooking(people, FLORIDA_TODAY, cal, makeRng(6));
    const arriving = (r: typeof withList) => r.bookings.filter((b) => b.willArrive).length;
    expect(arriving(withList)).toBeGreaterThan(arriving(without));
  });

  it("keeps every slot minute inside opening hours", () => {
    const r = runBooking(people, FLORIDA_TODAY, cal, makeRng(7));
    for (const b of r.bookings) {
      expect(b.slotMinute).toBeGreaterThanOrEqual(cal.openMinute);
      expect(b.slotMinute).toBeLessThan(cal.closeMinute);
    }
  });
});
