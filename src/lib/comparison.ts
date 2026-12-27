/**
 * comparison.ts - did a change help? Each point keeps its earlier reading
 * as `before` (setComparison in survey-ops.ts) and is measured again in
 * place, so the same spots are compared. Pure functions.
 */
import { pointNames } from "./survey-findings";
import type { SurveyPoint } from "./types";

/**
 * A smaller difference is not called a change: readings at one spot differ
 * by a few dB from one minute to the next, and speeds by more. 10% of
 * signal is 6 dB, a quarter or four times the power.
 */
export const SIGNAL_CHANGE_PERCENT = 10;
/** A speed changed if it is this many times higher or lower... */
export const SPEED_CHANGE_RATIO = 1.25;
/** ...and by at least this much, so 1 to 2 Mbps is no improvement. */
export const SPEED_CHANGE_MBPS = 5;

/** The point as it was before, or null if it has no earlier reading. */
export function asBefore(point: SurveyPoint): SurveyPoint | null {
  const { before, nearby: _nearby, ...rest } = point;
  return before ? { ...rest, ...before } : null;
}

export const isMeasuredAgain = (point: SurveyPoint): boolean =>
  point.before !== undefined && point.before.timestamp !== point.timestamp;

export interface Comparison {
  /** points in use with an earlier reading */
  kept: number;
  /** how many of them were measured again since */
  again: number;
  /** what changed, in plain sentences; empty until something is measured */
  findings: string[];
}

type Pair = { point: SurveyPoint; before: number; after: number };

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** "Signal: better at 6, worse at 1 (Hall), about the same at 2. Median ..." */
function describe(
  title: string,
  pairs: Pair[],
  /** above 0: better, below: worse, 0: about the same */
  change: (pair: Pair) => number,
  format: (value: number) => string,
): string[] {
  if (pairs.length === 0) return [];
  const better = pairs.filter((p) => change(p) > 0);
  const worse = pairs.filter((p) => change(p) < 0);
  const same = pairs.length - better.length - worse.length;
  const parts = [
    better.length > 0 && `better at ${better.length}`,
    worse.length > 0 &&
      `worse at ${worse.length} (${pointNames(worse.map((p) => p.point))})`,
    same > 0 && `about the same at ${same}`,
  ].filter(Boolean);
  const before = format(median(pairs.map((p) => p.before)));
  const after = format(median(pairs.map((p) => p.after)));
  return [`${title}: ${parts.join(", ")}. Median ${before} → ${after}.`];
}

/** Compare the points in use; null if no reading was kept. */
export function compareReadings(
  surveyPoints: readonly SurveyPoint[],
): Comparison | null {
  const kept = surveyPoints.filter((p) => p.isEnabled && p.before);
  if (kept.length === 0) return null;
  const again = kept.filter(isMeasuredAgain);

  const signal = again.map((point) => ({
    point,
    before: point.before!.wifiData.signalStrength,
    after: point.wifiData.signalStrength,
  }));
  const speed = again.flatMap((point) => {
    const before = point.before!.iperfData.tcpDownload;
    const after = point.iperfData.tcpDownload;
    return before && after // both measured (0 is a value)
      ? [
          {
            point,
            before: before.bitsPerSecond / 1e6,
            after: after.bitsPerSecond / 1e6,
          },
        ]
      : [];
  });

  return {
    kept: kept.length,
    again: again.length,
    findings: [
      ...describe(
        "Signal",
        signal,
        ({ before, after }) =>
          Math.abs(after - before) >= SIGNAL_CHANGE_PERCENT
            ? after - before
            : 0,
        (v) => `${Math.round(v)}%`,
      ),
      ...describe(
        "Download speed",
        speed,
        ({ before, after }) =>
          Math.abs(after - before) >= SPEED_CHANGE_MBPS &&
          Math.max(before, after) >=
            SPEED_CHANGE_RATIO * Math.min(before, after)
            ? after - before
            : 0,
        (v) => `${v < 10 ? Number(v.toFixed(1)) : Math.round(v)} Mbps`,
      ),
    ],
  };
}
