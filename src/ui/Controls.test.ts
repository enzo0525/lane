import { describe, expect, it } from "vitest";
import { DEFAULT_CALIBRATION } from "../engine/calibration.js";
import { RANGES } from "./Controls.js";

describe("calibration sliders", () => {
  // A Calibration key with no slider is a number the reader cannot challenge.
  it("exposes every calibration parameter", () => {
    expect(RANGES.length).toBe(Object.keys(DEFAULT_CALIBRATION).length);
    for (const key of Object.keys(DEFAULT_CALIBRATION) as Array<keyof typeof DEFAULT_CALIBRATION>) {
      expect(
        RANGES.some((r) => r.key === key),
        `${key} has no slider`,
      ).toBe(true);
    }
  });

  it("brackets every default inside its own range", () => {
    for (const r of RANGES) {
      const v = DEFAULT_CALIBRATION[r.key];
      expect(v, `${r.key} default ${v} is outside [${r.min}, ${r.max}]`).toBeGreaterThanOrEqual(
        r.min,
      );
      expect(v).toBeLessThanOrEqual(r.max);
    }
  });
});
