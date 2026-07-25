import { describe, expect, it } from "vitest";
import { DEFAULT_CALIBRATION } from "./calibration.js";
import { generateDemand } from "./demand.js";
import { makeRng } from "./rng.js";
import { TX_TYPES } from "./model.js";

const cal = DEFAULT_CALIBRATION;

describe("generateDemand", () => {
  it("produces exactly applicantsPerDay applicants", () => {
    expect(generateDemand(makeRng(1), cal)).toHaveLength(cal.applicantsPerDay);
  });

  it("is deterministic for a given seed", () => {
    expect(generateDemand(makeRng(5), cal)).toEqual(generateDemand(makeRng(5), cal));
  });

  it("differs across seeds", () => {
    expect(generateDemand(makeRng(5), cal)).not.toEqual(generateDemand(makeRng(6), cal));
  });

  it("assigns unique ids", () => {
    const people = generateDemand(makeRng(2), cal);
    expect(new Set(people.map((p) => p.id)).size).toBe(people.length);
  });

  it("only uses known transaction types", () => {
    for (const p of generateDemand(makeRng(3), cal)) {
      expect(TX_TYPES).toContain(p.txType);
    }
  });

  it("produces an incomplete-document rate near docFailRate", () => {
    const people = generateDemand(makeRng(4), cal);
    const share = people.filter((p) => !p.docsComplete).length / people.length;
    expect(share).toBeCloseTo(cal.docFailRate, 1);
  });

  it("never assigns negative patience", () => {
    for (const p of generateDemand(makeRng(8), cal)) {
      expect(p.patienceMinutes).toBeGreaterThan(0);
    }
  });
});
