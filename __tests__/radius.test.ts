import { describe, expect, it } from "vitest";
import { calculateRadiusByBoundingBox } from "@/lib/radiusCalculations";
import type { SurveyPoint } from "@/lib/types";

const at = (...xy: [number, number][]) =>
  xy.map(([x, y]) => ({ x, y }) as SurveyPoint);

describe("the automatic heat map radius", () => {
  it("joins points along a corridor", () => {
    const straight = at([0, 50], [300, 50], [600, 50], [900, 50]);
    const almost = at([0, 50], [300, 51], [600, 50], [900, 52]);
    // more than half the spacing, so neighbours overlap
    expect(calculateRadiusByBoundingBox(straight)).toBeGreaterThan(150);
    expect(calculateRadiusByBoundingBox(almost)).toBeGreaterThan(150);
  });

  it("follows the area covered when there is one", () => {
    const grid = at(
      ...Array.from({ length: 25 }, (_, i): [number, number] => [
        (i % 5) * 100,
        Math.floor(i / 5) * 100,
      ]),
    );
    expect(calculateRadiusByBoundingBox(grid)).toBeCloseTo(90.3, 1);
  });

  it("has a default without any scale", () => {
    expect(calculateRadiusByBoundingBox([])).toBe(30);
    expect(calculateRadiusByBoundingBox(at([5, 5]))).toBe(30);
    expect(calculateRadiusByBoundingBox(at([5, 5], [5, 5]))).toBe(30);
  });
});
