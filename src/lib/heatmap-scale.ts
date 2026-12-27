import { isDefaultGradient } from "./survey-defaults";
import type {
  Gradient,
  HeatmapKey,
  HeatmapProperty,
  HeatmapRange,
  HeatmapScale,
  MeasurementTestType,
  SpeedProperty,
} from "./types";

export function heatmapKey(
  metric: MeasurementTestType,
  property: HeatmapProperty,
): HeatmapKey {
  if (metric === "signalStrength" || metric === "snr") return metric;
  return `${metric}-${property as SpeedProperty}`;
}

/** Automatic SNR range in dB: 0 (unusable) to 50 (excellent). */
export const SNR_RANGE: HeatmapRange = { min: 0, max: 50 };

/**
 * Automatic ranges where low is good. They don't follow the worst spot, or
 * 0.05% loss would be red in a good survey and 10% green next to a dead spot.
 * With the default colours, green ends at about 45% of the range: 40 ms and
 * 2%, the most Zoom recommends for calls
 * (developers.zoom.us/docs/rtms/latency-targets). Red starts at 60%.
 */
export const JITTER_RANGE: HeatmapRange = { min: 0, max: 90 };
export const PACKET_LOSS_RANGE: HeatmapRange = { min: 0, max: 5 };
/**
 * Retransmits are a count without a published limit. The range ends at the
 * map's maximum, but not below this, so a handful doesn't look bad.
 */
export const RETRANSMITS_MIN_MAX = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rawFactor(property: HeatmapProperty): number {
  return property === "bitsPerSecond" ? 1e6 : 1;
}

/** Maps in percent, whose bounds end at 100. */
export function isPercentage(property: HeatmapProperty): boolean {
  return property === "signalStrength" || property === "packetLoss";
}

export function isValidHeatmapRange(
  range: unknown,
  property: HeatmapProperty,
): range is HeatmapRange {
  if (!isRecord(range)) return false;
  const { min, max } = range;
  if (
    typeof min !== "number" ||
    typeof max !== "number" ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    min < 0 ||
    max <= min ||
    (isPercentage(property) && max > 100)
  ) {
    return false;
  }
  const factor = rawFactor(property);
  const rawMin = min * factor;
  const rawMax = max * factor;
  // Adjacent display values can round to the same float after conversion.
  return Number.isFinite(rawMin) && Number.isFinite(rawMax) && rawMax > rawMin;
}

function isFixed(
  property: HeatmapProperty,
  scale?: HeatmapScale,
): scale is HeatmapScale {
  return scale?.enabled === true && isValidHeatmapRange(scale, property);
}

/** The fixed range, or the automatic one, in raw measurement units. */
export function resolveHeatmapRange(
  property: HeatmapProperty,
  values: number[],
  scale?: HeatmapScale,
): HeatmapRange {
  if (isFixed(property, scale)) {
    const factor = rawFactor(property);
    return { min: scale.min * factor, max: scale.max * factor };
  }
  if (property === "signalStrength") return { min: 0, max: 100 };
  if (property === "snr") return { ...SNR_RANGE };
  if (property === "jitterMs") return { ...JITTER_RANGE };
  if (property === "packetLoss") return { ...PACKET_LOSS_RANGE };
  const max = values.reduce(
    (max, value) => (Number.isFinite(value) ? Math.max(max, value) : max),
    property === "retransmits" ? RETRANSMITS_MIN_MAX : 0,
  );
  return { min: 0, max: max > 0 ? max : 1 };
}

/** Convert an automatic raw range to the units used by scale controls. */
export function toDisplayRange(
  property: HeatmapProperty,
  rawRange: HeatmapRange,
): HeatmapRange {
  const factor = rawFactor(property);
  return { min: rawRange.min / factor, max: rawRange.max / factor };
}

/** Maps where a low value is the good one: their colours are reversed. */
export function lowIsGood(property: HeatmapProperty): boolean {
  return (
    property === "jitterMs" ||
    property === "packetLoss" ||
    property === "retransmits"
  );
}

/**
 * The automatic speed scale, in Mbps, evenly spaced along the legend. It is
 * the same for every map, so a speed keeps its colour whatever the best
 * spot reached. The steps are what people do with a connection:
 *
 * - 5: one full HD stream (Netflix, help.netflix.com/node/306, and YouTube,
 *   support.google.com/youtube/answer/78358) or a 1080p video call (Zoom:
 *   3.8 up, 3.0 down, support.zoom.com KB0060748). Below it: red.
 * - 25: one 4K stream (Netflix 15, YouTube 20) with something to spare.
 *   Green from here; also the "slow" limit in survey-findings.ts.
 * - 100, 300, 1000: large downloads. 10 GB takes about 13 minutes at 100
 *   Mbps and under 2 at 1000. All good, so they only differ in how deep the
 *   green is.
 */
export const SPEED_TICKS_MBPS = [0, 5, 25, 100, 300, 1000];

/**
 * Colours for SPEED_TICKS_MBPS (its ticks are at 0, 0.2, ... 1), with the
 * short blends below each threshold that the signal colours have.
 */
const SPEED_GRADIENT: Gradient = {
  0: "rgba(255, 0, 0, 0.6)",
  0.17: "rgba(255, 0, 0, 0.6)",
  0.2: "rgba(255, 255, 0, 0.6)", // 5 Mbps
  0.37: "rgba(255, 255, 0, 0.6)",
  0.4: "rgba(0, 255, 0, 0.6)", // 25 Mbps
  0.6: "rgba(0, 205, 40, 0.6)", // 100 Mbps
  0.8: "rgba(0, 150, 50, 0.6)", // 300 Mbps
  1: "rgba(0, 90, 45, 0.6)", // 1000 Mbps
};

/** How many steps a scale's ticks make (the legend and the shader). */
export const SCALE_STEPS = 5;

/** How a map turns values into colours. */
export interface ColourScale {
  /**
   * SCALE_STEPS + 1 values in raw units, evenly spaced along the gradient
   * from its start (poor) to its end (good). They fall where low is good.
   */
  ticks: number[];
  gradient: Gradient;
}

/** Does this map use the automatic speed scale, the same for every map? */
export function usesSpeedScale(
  property: HeatmapProperty,
  gradient: Gradient,
  scale?: HeatmapScale,
): boolean {
  return (
    property === "bitsPerSecond" &&
    !isFixed(property, scale) &&
    isDefaultGradient(gradient)
  );
}

/**
 * The colours of a map, for the renderer and the legend. Speed has its own
 * scale unless the survey sets a fixed one or its own colours: those are
 * spread evenly over the map's range, as are all other maps.
 */
export function resolveColourScale(
  property: HeatmapProperty,
  values: number[],
  gradient: Gradient,
  scale?: HeatmapScale,
): ColourScale {
  if (usesSpeedScale(property, gradient, scale)) {
    return {
      ticks: SPEED_TICKS_MBPS.map((mbps) => mbps * rawFactor(property)),
      gradient: SPEED_GRADIENT,
    };
  }
  const { min, max } = resolveHeatmapRange(property, values, scale);
  const [poor, good] = lowIsGood(property) ? [max, min] : [min, max];
  const ticks = Array.from(
    { length: SCALE_STEPS + 1 },
    (_, i) => poor + ((good - poor) * i) / SCALE_STEPS,
  );
  return { ticks, gradient };
}

// Saved scales are read with normalizeHeatmapRanges() in schema.ts.
