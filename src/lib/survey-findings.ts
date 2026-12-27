/**
 * survey-findings.ts - what stands out in a survey, in plain sentences:
 * "What this shows" on the Heat maps tab, and `findings` in the MCP
 * server's get_survey. Findings only, no advice. Pure functions.
 */
import { apNameFor } from "./apName";
import { pointName } from "./point-label";
import type { ApMapping, SurveyPoint } from "./types";
import { normalizeMacAddress } from "./utils";

export interface SummaryThresholds {
  /**
   * Signal below this (%) is weak. 40% is -76 dBm, where the heat map's
   * default colours turn red (survey-defaults.ts).
   */
  weakSignalPercent: number;
  /** Signal below this (%) is a dead zone. 25% is about -85 dBm. */
  deadSignalPercent: number;
  /**
   * TCP download below this (Mbps) is slow. 25 is where the speed map's
   * automatic scale turns green (heatmap-scale.ts).
   */
  slowDownloadMbps: number;
}

export const DEFAULT_THRESHOLDS: SummaryThresholds = {
  weakSignalPercent: 40,
  deadSignalPercent: 25,
  slowDownloadMbps: 25,
};

/** Signal from here (%) is good: -67 dBm, where the signal map turns green. */
export const GOOD_SIGNAL_PERCENT = 55;

/**
 * How much stronger (dB) another access point must be before the connected
 * one counts as clearly weaker. 12 dB is the difference at which a Mac
 * itself would rather switch (support.apple.com/102002), and well above
 * the few dB by which one scan differs from the next.
 */
export const FAR_ACCESS_POINT_DB = 12;

/** Fewer points than this say nothing about a place. */
const MIN_POINTS = 3;
/** Names listed before "and 5 more". */
const MAX_NAMES = 5;

export interface Finding {
  kind: "weak" | "farAccessPoint" | "slow" | "none";
  pointIds: string[];
  text: string;
}

/**
 * Did the computer stay on an access point although its scan heard a clearly
 * stronger one of the same network? null when the point can't tell: it has
 * no scan, or the scan doesn't have the connected access point.
 *
 * Only radios on the same band are compared: 2.4 GHz is nearly always
 * louder than the 5 GHz of the same router, and staying on 5 GHz is right.
 * Both signals come from the one scan. A connection that is good anyway
 * (green on the map) doesn't count.
 */
export function heldFarAccessPoint(
  point: SurveyPoint,
  apMapping: ApMapping[] | undefined,
): boolean | null {
  const bssid = normalizeMacAddress(point.wifiData.bssid);
  const current = point.nearby?.find((n) => n.bssid === bssid);
  if (!point.nearby || !current) return null;
  if (point.wifiData.signalStrength >= GOOD_SIGNAL_PERCENT) return false;
  const name = apNameFor(current.bssid, apMapping);
  return point.nearby.some(
    (n) =>
      n.bssid !== current.bssid &&
      n.ssid === current.ssid &&
      n.band === current.band &&
      n.rssi - current.rssi >= FAR_ACCESS_POINT_DB &&
      // two radios of one access point, going by their name
      !(name && apNameFor(n.bssid, apMapping) === name),
  );
}

/** "WC, Hall, Bedroom", or "WC, Hall, ... and 5 more". */
export function pointNames(points: SurveyPoint[]): string {
  const shown = points.slice(0, MAX_NAMES).map(pointName).join(", ");
  const more = points.length - MAX_NAMES;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

/**
 * What stands out, over the points that are switched on, like the heat maps:
 * weak spots, spots that stayed on a far access point, and slow spots with a
 * good signal. One "none" finding if there is nothing; empty below
 * MIN_POINTS points.
 */
export function surveyFindings(
  surveyPoints: readonly SurveyPoint[],
  apMapping: ApMapping[] | undefined,
  thresholds: SummaryThresholds = DEFAULT_THRESHOLDS,
): Finding[] {
  const points = surveyPoints.filter((p) => p.isEnabled);
  if (points.length < MIN_POINTS) return [];
  const findings: Finding[] = [];
  const add = (
    kind: Finding["kind"],
    found: SurveyPoint[],
    of: number,
    text: (spots: string, one: boolean) => string,
  ) => {
    if (found.length === 0) return;
    const spots = `${found.length} of ${of} ${of === 1 ? "spot" : "spots"}`;
    findings.push({
      kind,
      pointIds: found.map((p) => p.id),
      text: `${text(spots, found.length === 1)}: ${pointNames(found)}.`,
    });
  };

  add(
    "weak",
    points
      .filter((p) => p.wifiData.signalStrength < thresholds.weakSignalPercent)
      .sort((a, b) => a.wifiData.signalStrength - b.wifiData.signalStrength),
    points.length,
    (spots, one) => `${spots} ${one ? "is" : "are"} weak`,
  );

  const scanned = points
    .map((point) => ({ point, held: heldFarAccessPoint(point, apMapping) }))
    .filter(({ held }) => held !== null);
  add(
    "farAccessPoint",
    scanned.filter(({ held }) => held).map(({ point }) => point),
    scanned.length,
    (spots) =>
      `At ${spots} the computer stayed on a clearly weaker access point than another one it could hear`,
  );

  const tested = points.flatMap((point) => {
    const test = point.iperfData.tcpDownload;
    return test ? [{ point, mbps: test.bitsPerSecond / 1e6 }] : [];
  });
  add(
    "slow",
    tested
      .filter(
        ({ point, mbps }) =>
          mbps < thresholds.slowDownloadMbps &&
          point.wifiData.signalStrength >= GOOD_SIGNAL_PERCENT,
      )
      .sort((a, b) => a.mbps - b.mbps)
      .map(({ point }) => point),
    tested.length,
    (spots, one) =>
      `${spots} ${one ? "is" : "are"} slow (download under ${thresholds.slowDownloadMbps} Mbps) despite a good signal`,
  );

  if (findings.length === 0) {
    findings.push({
      kind: "none",
      pointIds: [],
      text: `No weak spots: the signal is usable at all ${points.length} spots.`,
    });
  }
  return findings;
}
