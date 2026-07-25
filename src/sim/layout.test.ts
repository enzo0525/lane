import { describe, expect, it } from "vitest";
import type { FloorPlan, Point } from "./layout.js";
import { makeFloorPlan } from "./layout.js";

const plan = makeFloorPlan(20, 40, 420, 224, 10);

function expectWithinBounds(p: Point, bounds: FloorPlan["bounds"]) {
  expect(p.x).toBeGreaterThanOrEqual(bounds.x);
  expect(p.x).toBeLessThanOrEqual(bounds.x + bounds.w);
  expect(p.y).toBeGreaterThanOrEqual(bounds.y);
  expect(p.y).toBeLessThanOrEqual(bounds.y + bounds.h);
}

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

  it("keeps counter positions inside a building too short for the default spread", () => {
    const short = makeFloorPlan(0, 0, 200, 20, 3);
    for (let id = 0; id < 3; id++) expectWithinBounds(short.counterSlot(id), short.bounds);
  });

  it("wraps the outdoor line into columns rather than off-canvas", () => {
    expect(plan.outsideSlot(30).x).toBeLessThan(plan.outsideSlot(0).x);
  });
});

describe("makeFloorPlan bounds", () => {
  // Past comfortable capacity, slots must wrap and overlap rather than
  // leave the rectangle — a packed outdoor line can exceed 260 people.
  const regions: Array<[string, (i: number) => Point]> = [
    ["outsideSlot", plan.outsideSlot],
    ["checkinSlot", plan.checkinSlot],
    ["waitingSlot", plan.waitingSlot],
  ];

  for (const [name, slot] of regions) {
    it(`keeps every ${name} index within the rectangle`, () => {
      for (let i = 0; i <= 500; i++) expectWithinBounds(slot(i), plan.bounds);
    });
  }
});
