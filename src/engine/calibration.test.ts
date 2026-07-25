import { describe, expect, it } from "vitest";
import { DEFAULT_CALIBRATION, ESTIMATED_KEYS, SOURCES } from "./calibration.js";

describe("calibration", () => {
  it("gives every parameter a source string", () => {
    for (const key of Object.keys(DEFAULT_CALIBRATION) as Array<keyof typeof DEFAULT_CALIBRATION>) {
      expect(SOURCES[key], `missing source for ${key}`).toBeTruthy();
    }
  });

  it("marks every estimated parameter as an estimate in its source text", () => {
    for (const key of ESTIMATED_KEYS) {
      expect(SOURCES[key].toLowerCase()).toContain("estimate");
    }
  });

  // The converse of the rule above. Without it a key can be honestly described
  // as an estimate in its source text and still never reach the UI's marker.
  it("classifies every parameter whose source says estimate as estimated", () => {
    for (const key of Object.keys(SOURCES) as Array<keyof typeof DEFAULT_CALIBRATION>) {
      if (!SOURCES[key].toLowerCase().includes("estimate")) continue;
      expect(ESTIMATED_KEYS.has(key), `${key} reads as an estimate but is not marked one`).toBe(
        true,
      );
    }
  });

  it("does not mark sourced parameters as estimates", () => {
    expect(ESTIMATED_KEYS.has("noShowRate")).toBe(false);
    expect(ESTIMATED_KEYS.has("preFillMultiplier")).toBe(false);
    expect(ESTIMATED_KEYS.has("paperLoopMinutes")).toBe(false);
  });

  it("uses the researched Florida defaults", () => {
    expect(DEFAULT_CALIBRATION.noShowRate).toBe(0.27);
    expect(DEFAULT_CALIBRATION.preFillMultiplier).toBe(0.5);
    expect(DEFAULT_CALIBRATION.paperLoopMinutes).toBe(8);
    expect(DEFAULT_CALIBRATION.applicantsPerDay).toBe(700);
  });

  it("opens before it closes", () => {
    expect(DEFAULT_CALIBRATION.openMinute).toBeLessThan(DEFAULT_CALIBRATION.closeMinute);
  });
});
