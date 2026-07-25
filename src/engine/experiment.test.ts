import { describe, expect, it } from "vitest";
import { DEFAULT_CALIBRATION } from "./calibration.js";
import { runExperiment, runPolicy } from "./experiment.js";
import { applyDiffs, FLORIDA_TODAY, INTERVENTIONS } from "./policy.js";

const cal = { ...DEFAULT_CALIBRATION };

describe("runPolicy", () => {
  it("is deterministic for a given seed", () => {
    expect(runPolicy(FLORIDA_TODAY, cal, 3)).toEqual(runPolicy(FLORIDA_TODAY, cal, 3));
  });

  it("separates a clearly better policy from the baseline", () => {
    const better = applyDiffs(FLORIDA_TODAY, [
      { checkinMode: "self_serve" },
      { preFilledForms: true },
      { mustStartOnline: true },
    ]);
    expect(runPolicy(better, cal, 3).avgWaitMinutes).toBeLessThan(
      runPolicy(FLORIDA_TODAY, cal, 3).avgWaitMinutes,
    );
  });
});

describe("runExperiment", () => {
  const result = runExperiment(cal, 4, 99);

  it("returns one result per intervention", () => {
    expect(result.levers).toHaveLength(INTERVENTIONS.length);
  });

  it("marks unmodeled and reporting-only levers as not measurable", () => {
    for (const l of result.levers) {
      if (l.intervention.kind === "notModeledV1" || l.intervention.kind === "reportingOnly") {
        expect(l.measurable).toBe(false);
      }
    }
  });

  it("flags levers whose effect depends on an estimated parameter", () => {
    const lottery = result.levers.find((l) => l.intervention.id === "lottery");
    expect(lottery?.dependsOnEstimate).toBe(true);
  });

  it("produces a bundle that beats the baseline", () => {
    expect(result.bundle.deltaAvgWait).toBeLessThan(0);
    expect(result.bundle.ids.length).toBeGreaterThan(0);
  });

  it("is deterministic — same seed, same ranking", () => {
    const again = runExperiment(cal, 4, 99);
    expect(again.bundle.ids).toEqual(result.bundle.ids);
    expect(again.levers.map((l) => l.intervention.id)).toEqual(
      result.levers.map((l) => l.intervention.id),
    );
  });

  it("never selects an unmeasurable lever into the bundle", () => {
    const unmeasurable = new Set(
      result.levers.filter((l) => !l.measurable).map((l) => l.intervention.id),
    );
    for (const id of result.bundle.ids) expect(unmeasurable.has(id)).toBe(false);
  });
});
