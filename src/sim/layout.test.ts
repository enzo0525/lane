import { describe, expect, it } from "vitest";
import { makeFloorPlan } from "./layout.js";

const plan = makeFloorPlan(20, 40, 420, 224, 10);

describe("makeFloorPlan", () => {
  it("puts the outdoor line outside the building", () => {
    expect(plan.outsideSlot(0).x).toBeLessThan(plan.buildingLeft);
  });

  it("keeps waiting positions inside the building", () => {
    for (let i = 0; i < 40; i++) {
      const p = plan.waitingSlot(i);
      expect(p.x).toBeGreaterThan(plan.buildingLeft);
      expect(p.x).toBeLessThan(plan.bounds.x + plan.bounds.w);
    }
  });

  it("spaces counters without overlap and inside the vertical bounds", () => {
    const ys = Array.from({ length: 10 }, (_, i) => plan.counterSlot(i).y);
    expect(new Set(ys).size).toBe(10);
    for (const y of ys) {
      expect(y).toBeGreaterThanOrEqual(plan.bounds.y);
      expect(y).toBeLessThanOrEqual(plan.bounds.y + plan.bounds.h);
    }
  });

  it("handles a single counter without dividing by zero", () => {
    const one = makeFloorPlan(0, 0, 200, 100, 1);
    expect(Number.isFinite(one.counterSlot(0).y)).toBe(true);
  });

  it("wraps the outdoor line into columns rather than off-canvas", () => {
    expect(plan.outsideSlot(30).x).toBeLessThan(plan.outsideSlot(0).x);
  });
});
