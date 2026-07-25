import { describe, expect, it } from "vitest";
import { clamp, makeRng, normal, pickWeighted } from "./rng.js";

describe("makeRng", () => {
  it("is deterministic for a given seed", () => {
    const a = makeRng(42);
    const b = makeRng(42);
    const seqA = Array.from({ length: 100 }, () => a());
    const seqB = Array.from({ length: 100 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it("produces different sequences for different seeds", () => {
    const a = makeRng(1);
    const b = makeRng(2);
    expect(a()).not.toEqual(b());
  });

  it("stays in [0, 1)", () => {
    const r = makeRng(7);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("pickWeighted", () => {
  it("respects the weights within tolerance", () => {
    const rng = makeRng(3);
    const counts = { a: 0, b: 0 };
    for (let i = 0; i < 10_000; i++) {
      counts[pickWeighted(rng, ["a", "b"] as const, [0.75, 0.25])]++;
    }
    expect(counts.a / 10_000).toBeCloseTo(0.75, 1);
  });

  it("never returns undefined when weights sum below 1", () => {
    const rng = makeRng(4);
    for (let i = 0; i < 500; i++) {
      expect(pickWeighted(rng, ["x", "y"] as const, [0.1, 0.1])).toBeDefined();
    }
  });
});

describe("normal", () => {
  it("has approximately the requested mean", () => {
    const rng = makeRng(9);
    let sum = 0;
    for (let i = 0; i < 20_000; i++) sum += normal(rng, 10, 3);
    expect(sum / 20_000).toBeCloseTo(10, 1);
  });
});

describe("clamp", () => {
  it("bounds on both sides", () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-5, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });
});
