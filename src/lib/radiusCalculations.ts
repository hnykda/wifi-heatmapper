import { SurveyPoint } from "./types";

/** The radius when the points give no scale: one point, or all in one spot. */
const DEFAULT_RADIUS = 30;

/** The average distance from a point to its nearest neighbour. */
function averageSpacing(points: SurveyPoint[]): number {
  let total = 0;
  for (const a of points) {
    let nearest = Infinity;
    for (const b of points) {
      if (a !== b)
        nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y));
    }
    total += nearest;
  }
  return total / points.length;
}

/**
 * The automatic heat map radius, in image pixels: from the area the points
 * cover and how many there are. Points along a line (a corridor) cover
 * almost no area, so it is never less than 60% of their spacing, which
 * makes neighbours overlap.
 */
export function calculateRadiusByBoundingBox(points: SurveyPoint[]): number {
  if (points.length <= 1) return DEFAULT_RADIUS;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const area =
    (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  const byArea = Math.sqrt(area / (points.length * Math.PI)) * 2;
  return Math.max(byArea, averageSpacing(points) * 0.6) || DEFAULT_RADIUS;
}
