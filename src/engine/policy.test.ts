import { describe, expect, it } from "vitest";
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
