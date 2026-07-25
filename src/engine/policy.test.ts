import { describe, expect, it } from "vitest";
import { DEFAULT_CALIBRATION } from "./calibration.js";
import { runPolicy } from "./experiment.js";
import { applyDiffs, FLORIDA_TODAY, INTERVENTIONS } from "./policy.js";

describe("INTERVENTIONS", () => {
  it("has 23 entries with unique ids", () => {
    expect(INTERVENTIONS).toHaveLength(23);
    expect(new Set(INTERVENTIONS.map((i) => i.id)).size).toBe(23);
  });

  it("gives every modeled intervention a non-empty diff", () => {
    for (const iv of INTERVENTIONS) {
      if (iv.kind === "modeled" || iv.kind === "policyModeled") {
        expect(Object.keys(iv.diff).length, `${iv.id} has an empty diff`).toBeGreaterThan(0);
      }
    }
  });

  it("gives reporting-only and unmodeled interventions an empty diff", () => {
    for (const iv of INTERVENTIONS) {
      if (iv.kind === "reportingOnly" || iv.kind === "notModeledV1") {
        expect(Object.keys(iv.diff), `${iv.id} should not change dynamics`).toHaveLength(0);
      }
    }
  });

  it("only references keys that exist on Policy", () => {
    const keys = new Set(Object.keys(FLORIDA_TODAY));
    for (const iv of INTERVENTIONS) {
      for (const k of Object.keys(iv.diff)) {
        expect(keys.has(k), `${iv.id} references unknown policy key ${k}`).toBe(true);
      }
    }
  });

  it("has every intervention actually change the baseline", () => {
    for (const iv of INTERVENTIONS) {
      if (iv.kind !== "modeled" && iv.kind !== "policyModeled") continue;
      const next = applyDiffs(FLORIDA_TODAY, [iv.diff]);
      expect(next, `${iv.id} is a no-op against the baseline`).not.toEqual(FLORIDA_TODAY);
    }
  });

  // A differing Policy object is not evidence of a differing simulation: kiosks,
  // onsite-checkin and cross-trained each shipped a live-looking diff the engine
  // never read, and each reported "no measurable effect" from a run in which the
  // lever was never applied. Only running the day catches that.
  it("has every modeled intervention change the simulated day", () => {
    // Several seeds, not one: a live lever can land on exactly zero at a given
    // seed (offline-checkin does, whenever the outage falls where the front
    // door is not the binding constraint). A structurally dead lever is
    // identical at every seed, which is what this actually tests for.
    // Compares whole diffs, not individual keys: cross-trained now bundles
    // routing with crossTrained, so an inert flag could hide behind a live
    // sibling. Per-key coverage would need a diff-splitting harness.
    const seeds = [1, 2, 3, 4, 5, 6];
    const modeled = INTERVENTIONS.filter(
      (iv) => iv.kind === "modeled" || iv.kind === "policyModeled",
    );
    expect(modeled.length).toBeGreaterThan(0);
    for (const iv of modeled) {
      const changed = seeds.some((s) => {
        const base = runPolicy(FLORIDA_TODAY, DEFAULT_CALIBRATION, s);
        const next = runPolicy(applyDiffs(FLORIDA_TODAY, [iv.diff]), DEFAULT_CALIBRATION, s);
        return JSON.stringify(next) !== JSON.stringify(base);
      });
      expect(
        changed,
        `${iv.id} produces a byte-identical day at every seed — the engine ignores its diff`,
      ).toBe(true);
    }
  });

  it("cites evidence for every entry", () => {
    for (const iv of INTERVENTIONS) expect(iv.evidence.length).toBeGreaterThan(10);
  });
});

describe("applyDiffs", () => {
  it("layers diffs left to right without mutating the base", () => {
    const out = applyDiffs(FLORIDA_TODAY, [{ preFilledForms: true }, { paperlessDocs: true }]);
    expect(out.preFilledForms).toBe(true);
    expect(out.paperlessDocs).toBe(true);
    expect(FLORIDA_TODAY.preFilledForms).toBe(false);
  });
});
