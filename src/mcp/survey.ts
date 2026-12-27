/**
 * survey.ts - turn a survey file into what an agent needs to read it:
 * one compact record per point and a summary (min/median/max per metric,
 * weak points, access points seen). Pure functions.
 */
import type {
  AccessPoint,
  ApMapping,
  IperfResults,
  IperfTestProperty,
  NearbyNetwork,
  SurveyPoint,
} from "../lib/types";
import { apNameFor, formatApPattern } from "../lib/apName";
import { accessPointName, withMarkerNames } from "../lib/access-points";
import {
  hasScans,
  networkName,
  ownNetwork,
  radioLabel,
  scanMapSpecs,
  scannedNetworks,
  type ScannedNetwork,
} from "../lib/nearby-networks";
import {
  isValidMacAddress,
  normalizeMacAddress,
  packetLossPercent,
  snrOf,
  validNoise,
} from "../lib/utils";

const round = (value: number, digits = 1) => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};

/** These Wi-Fi values are never really 0: a 0 (or missing) is unknown. */
const known = (n: number | undefined) =>
  typeof n === "number" && Number.isFinite(n) && n !== 0 ? n : null;

export interface PointTest {
  mbps: number;
  jitterMs?: number | null;
  /** lost packets in percent of those sent, as the app's map shows it */
  packetLossPercent?: number | null;
  lostPackets?: number | null;
  /** packets that arrived, without the lost ones */
  packetsReceived?: number | null;
  retransmits?: number;
}

/** One access point radio a point's scan heard (includeScans). */
export interface ScanEntry {
  /** "" for a network that hides its name */
  ssid: string;
  bssid: string;
  apName: string | null;
  signalPercent: number;
  rssiDbm: number;
  channel: number | null;
  bandGHz: number | null;
  channelWidthMHz: number | null;
}

export function describeScanEntry(
  n: NearbyNetwork,
  apMapping: ApMapping[] | undefined,
): ScanEntry {
  return {
    ssid: n.ssid,
    bssid: n.bssid,
    apName: apNameFor(n.bssid, apMapping) ?? null,
    signalPercent: n.signalStrength,
    rssiDbm: n.rssi,
    channel: known(n.channel),
    bandGHz: known(n.band),
    channelWidthMHz: known(n.channelWidth),
  };
}

export interface PointRecord {
  id: string;
  /** the name the person gave the point ("Kitchen"), or null; use it when talking about the point */
  label: string | null;
  x: number;
  y: number;
  enabled: boolean;
  measuredAt: string | null;
  ssid: string;
  bssid: string;
  apName: string | null;
  signalPercent: number;
  rssiDbm: number;
  /** dBm, or null where the platform reports no noise (Windows) */
  noiseDbm: number | null;
  /** RSSI minus noise, in dB */
  snrDb: number | null;
  /** channel, band, width and TX rate: null where the system did not report it */
  channel: number | null;
  bandGHz: number | null;
  channelWidthMHz: number | null;
  txRateMbps: number | null;
  phyMode: string;
  security: string;
  /**
   * null when that test did not run (signal only, no iperf3 server, or it
   * failed). A test that ran and got nothing through is { mbps: 0 }.
   */
  tcpDownload: PointTest | null;
  tcpUpload: PointTest | null;
  udpDownload: PointTest | null;
  udpUpload: PointTest | null;
  /**
   * how many access point radios (BSSIDs) the scan at this point heard, of
   * any network; null when the point was measured without a scan
   */
  accessPointsInRange: number | null;
  /** the scan itself, strongest first; only with includeScans */
  scan?: ScanEntry[];
}

function describeTest(
  test: IperfTestProperty | null | undefined,
  kind: "tcp" | "udp",
): PointTest | null {
  if (!test) return null; // did not run; a measured 0 Mbps is { mbps: 0 }
  const out: PointTest = { mbps: round(test.bitsPerSecond / 1e6, 2) };
  if (kind === "tcp") {
    if (typeof test.retransmits === "number") {
      out.retransmits = test.retransmits;
    }
  } else {
    out.jitterMs =
      typeof test.jitterMs === "number" ? round(test.jitterMs, 3) : null;
    const loss = packetLossPercent(test);
    out.packetLossPercent = loss === null ? null : round(loss, 2);
    out.lostPackets = test.lostPackets;
    out.packetsReceived = test.packetsReceived;
  }
  return out;
}

/** An access point marker, as get_survey reports it. */
export interface AccessPointLocation {
  name: string;
  x: number;
  y: number;
  note: string | null;
  /** router, wifi (mesh node or extender) or tower (outdoor) */
  icon: string;
  /** the BSSIDs it broadcasts or that have its name, as MAC addresses or "…-*" prefixes */
  bssids: string[];
}

/** Access point names, from Settings and from the markers. */
export function namesOf(
  survey:
    | { apMapping?: ApMapping[]; accessPoints?: AccessPoint[] }
    | null
    | undefined,
): ApMapping[] {
  return withMarkerNames(survey?.apMapping, survey?.accessPoints);
}

export function describeAccessPoints(
  accessPoints: AccessPoint[],
  apMapping: ApMapping[],
): AccessPointLocation[] {
  return accessPoints.map((ap) => {
    const name = accessPointName(ap);
    return {
      name,
      x: round(ap.x),
      y: round(ap.y),
      note: ap.note ?? null,
      icon: ap.icon ?? "router",
      bssids: [
        ...new Set([
          ...(ap.bssids ?? []).map(formatApPattern),
          ...apMapping
            .filter((row) => row.apName === name)
            .map((row) => formatApPattern(row.macAddress)),
        ]),
      ],
    };
  });
}

export function describePoint(
  point: SurveyPoint,
  apMapping: ApMapping[] | undefined,
  options: { includeScans?: boolean } = {},
): PointRecord {
  const w = point.wifiData ?? ({} as SurveyPoint["wifiData"]);
  const iperf = point.iperfData ?? ({} as IperfResults);
  return {
    id: point.id,
    label: point.label?.trim() || null,
    x: round(point.x),
    y: round(point.y),
    enabled: point.isEnabled !== false,
    measuredAt:
      typeof point.timestamp === "number" && point.timestamp > 0
        ? new Date(point.timestamp).toISOString()
        : null,
    ssid: w.ssid ?? "",
    bssid: w.bssid ?? "",
    apName: apNameFor(w.bssid, apMapping) ?? null,
    signalPercent: w.signalStrength,
    rssiDbm: w.rssi,
    noiseDbm: validNoise(w.noise),
    snrDb: snrOf(w),
    channel: known(w.channel),
    bandGHz: known(w.band),
    channelWidthMHz: known(w.channelWidth),
    txRateMbps: known(w.txRate),
    phyMode: w.phyMode ?? "",
    security: w.security ?? "",
    tcpDownload: describeTest(iperf.tcpDownload, "tcp"),
    tcpUpload: describeTest(iperf.tcpUpload, "tcp"),
    udpDownload: describeTest(iperf.udpDownload, "udp"),
    udpUpload: describeTest(iperf.udpUpload, "udp"),
    accessPointsInRange: point.nearby ? point.nearby.length : null,
    ...(options.includeScans && point.nearby
      ? {
          scan: [...point.nearby]
            .sort((a, b) => b.signalStrength - a.signalStrength)
            .map((n) => describeScanEntry(n, apMapping)),
        }
      : {}),
  };
}

export interface Stats {
  count: number;
  min: number;
  median: number;
  max: number;
}

export function stats(values: number[], digits = 1): Stats | null {
  const v = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  const median = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  return {
    count: v.length,
    min: round(v[0], digits),
    median: round(median, digits),
    max: round(v[v.length - 1], digits),
  };
}

export interface SummaryThresholds {
  /**
   * Signal below this (%) is weak. 55% is -67 dBm, where the heat map's
   * default colours turn from yellow to green (survey-defaults.ts).
   */
  weakSignalPercent: number;
  /** Signal below this (%) is a dead zone. 25% is about -85 dBm. */
  deadSignalPercent: number;
  /** TCP download below this (Mbps) is slow. */
  slowDownloadMbps: number;
}

export const DEFAULT_THRESHOLDS: SummaryThresholds = {
  weakSignalPercent: 55,
  deadSignalPercent: 25,
  slowDownloadMbps: 25,
};

/** Metrics summarised, with how to read each from a point record. */
const METRICS: {
  key: string;
  unit: string;
  digits: number;
  read: (p: PointRecord) => number | null | undefined;
}[] = [
  { key: "signalPercent", unit: "%", digits: 0, read: (p) => p.signalPercent },
  { key: "rssiDbm", unit: "dBm", digits: 0, read: (p) => p.rssiDbm },
  { key: "noiseDbm", unit: "dBm", digits: 0, read: (p) => p.noiseDbm },
  { key: "snrDb", unit: "dB", digits: 0, read: (p) => p.snrDb },
  {
    key: "tcpDownloadMbps",
    unit: "Mbps",
    digits: 1,
    read: (p) => p.tcpDownload?.mbps,
  },
  {
    key: "tcpUploadMbps",
    unit: "Mbps",
    digits: 1,
    read: (p) => p.tcpUpload?.mbps,
  },
  {
    key: "udpDownloadMbps",
    unit: "Mbps",
    digits: 1,
    read: (p) => p.udpDownload?.mbps,
  },
  {
    key: "udpUploadMbps",
    unit: "Mbps",
    digits: 1,
    read: (p) => p.udpUpload?.mbps,
  },
  {
    key: "tcpDownloadRetransmits",
    unit: "count",
    digits: 0,
    read: (p) => p.tcpDownload?.retransmits,
  },
  {
    key: "udpDownloadJitterMs",
    unit: "ms",
    digits: 2,
    read: (p) => p.udpDownload?.jitterMs,
  },
  {
    key: "udpUploadJitterMs",
    unit: "ms",
    digits: 2,
    read: (p) => p.udpUpload?.jitterMs,
  },
  {
    key: "udpDownloadPacketLoss",
    unit: "%",
    digits: 2,
    read: (p) => p.udpDownload?.packetLossPercent,
  },
  {
    key: "udpUploadPacketLoss",
    unit: "%",
    digits: 2,
    read: (p) => p.udpUpload?.packetLossPercent,
  },
];

export interface AccessPointSeen {
  bssid: string;
  apName: string | null;
  ssid: string;
  bandGHz: number | null;
  channels: number[];
  points: number;
  medianSignalPercent: number | null;
}

export interface SurveySummary {
  points: number;
  enabledPoints: number;
  disabledPoints: number;
  throughputMeasuredPoints: number;
  thresholds: SummaryThresholds;
  metrics: Record<string, (Stats & { unit: string }) | null>;
  deadZonePointIds: string[];
  /** weak but not dead: the app's "weak" is both lists together */
  weakSignalPointIds: string[];
  slowDownloadPointIds: string[];
  accessPoints: AccessPointSeen[];
  firstMeasuredAt: string | null;
  lastMeasuredAt: string | null;
}

/**
 * summarizeSurvey() - over enabled points only, like the heat maps.
 * A throughput test that did not run is left out (not counted as 0).
 */
export function summarizeSurvey(
  records: PointRecord[],
  thresholds: SummaryThresholds = DEFAULT_THRESHOLDS,
): SurveySummary {
  const enabled = records.filter((p) => p.enabled);

  const metrics: SurveySummary["metrics"] = {};
  for (const m of METRICS) {
    const values = enabled
      .map(m.read)
      .filter((v): v is number => typeof v === "number");
    const s = stats(values, m.digits);
    metrics[m.key] = s ? { ...s, unit: m.unit } : null;
  }

  const byBssid = new Map<string, PointRecord[]>();
  for (const p of enabled) {
    const key = p.bssid || "(unknown)";
    byBssid.set(key, [...(byBssid.get(key) ?? []), p]);
  }
  const accessPoints: AccessPointSeen[] = [...byBssid.entries()]
    .map(([bssid, pts]) => ({
      bssid,
      apName: pts[0].apName,
      ssid: pts[0].ssid,
      bandGHz: pts[0].bandGHz,
      channels: [
        ...new Set(
          pts.map((p) => p.channel).filter((c): c is number => c !== null),
        ),
      ].sort((a, b) => a - b),
      points: pts.length,
      medianSignalPercent:
        stats(
          pts.map((p) => p.signalPercent),
          0,
        )?.median ?? null,
    }))
    .sort((a, b) => b.points - a.points);

  const times = enabled
    .map((p) => p.measuredAt)
    .filter((t): t is string => !!t)
    .sort();

  return {
    points: records.length,
    enabledPoints: enabled.length,
    disabledPoints: records.length - enabled.length,
    throughputMeasuredPoints: enabled.filter(
      (p) => p.tcpDownload || p.tcpUpload || p.udpDownload || p.udpUpload,
    ).length,
    thresholds,
    metrics,
    deadZonePointIds: enabled
      .filter((p) => p.signalPercent < thresholds.deadSignalPercent)
      .map((p) => p.id),
    weakSignalPointIds: enabled
      .filter(
        (p) =>
          p.signalPercent >= thresholds.deadSignalPercent &&
          p.signalPercent < thresholds.weakSignalPercent,
      )
      .map((p) => p.id),
    slowDownloadPointIds: enabled
      .filter(
        (p) =>
          p.tcpDownload && p.tcpDownload.mbps < thresholds.slowDownloadMbps,
      )
      .map((p) => p.id),
    accessPoints,
    firstMeasuredAt: times[0] ?? null,
    lastMeasuredAt: times[times.length - 1] ?? null,
  };
}

/* ---------- scans of every access point in range ---------- */

/** One access point radio over all of a survey's scans. */
export interface ScannedAccessPointSeen {
  bssid: string;
  /** "" for a network that hides its name */
  ssid: string;
  apName: string | null;
  bandGHz: number | null;
  channels: number[];
  /** how many points' scans heard it */
  pointsHeard: number;
  strongestSignalPercent: number;
  /** the point that heard it best: the closest we know to where it is */
  strongestAtPointId: string;
  /** its network is one the survey's points were connected to */
  own: boolean;
}

/**
 * Every access point radio the survey's scans heard: the person's own
 * first, then strongest first. Empty when no point has a scan. Disabled
 * points count, like the app's list (scannedNetworks).
 */
export function describeScannedAccessPoints(
  points: readonly SurveyPoint[],
  apMapping: ApMapping[] | undefined,
): ScannedAccessPointSeen[] {
  const connected = new Set(
    points.map((p) => p.wifiData?.ssid).filter((ssid) => !!ssid),
  );
  return scannedNetworks(points)
    .flatMap((network) =>
      network.accessPoints.map((ap) => ({
        bssid: ap.bssid,
        ssid: ap.ssid,
        apName: apNameFor(ap.bssid, apMapping) ?? null,
        bandGHz: known(ap.band),
        channels: ap.channels,
        pointsHeard: ap.heardAt,
        strongestSignalPercent: ap.strongest,
        strongestAtPointId: ap.strongestPointId,
        own: connected.has(ap.ssid),
      })),
    )
    .sort(
      (a, b) =>
        Number(b.own) - Number(a.own) ||
        b.strongestSignalPercent - a.strongestSignalPercent ||
        a.bssid.localeCompare(b.bssid),
    );
}

/** What a scanned-signal grid shows. */
export interface ScanSelection {
  /** the network (SSID); "" for one that hides its name */
  network: string;
  /** "Home", "Home, 5 GHz", "Living room": as the app labels the map */
  label: string;
  /** the access point radios it takes the strongest of */
  include: Set<string>;
}

const sameText = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

const quoted = (items: string[]) => items.map((i) => `"${i}"`).join(", ");

/** What `scan` can be for this network, for an error message. */
function scanChoices(
  network: ScannedNetwork,
  apName: (bssid: string) => string | undefined,
): string {
  const bands = [
    ...new Set(network.accessPoints.map((ap) => ap.band).filter(Boolean)),
  ].sort((a, b) => a - b);
  const names = [
    ...new Set(
      network.accessPoints
        .map((ap) => apName(ap.bssid))
        .filter((n): n is string => !!n),
    ),
  ];
  return [
    '"best"',
    ...(bands.length ? [`a band (${quoted(bands.map(String))})`] : []),
    ...(names.length ? [`an access point name (${quoted(names)})`] : []),
    `a BSSID (${network.accessPoints.map((ap) => `${ap.bssid}, ${radioLabel(ap)}`).join("; ")})`,
  ].join(", ");
}

/**
 * selectScan() - which access point radios a scanned-signal grid uses.
 *
 * network: an SSID ("(no name)" or "" for a hidden one); left out, the
 * survey's own network (ownNetwork). scan: "best" (the default; every
 * access point of the network), a band ("2.4", "5", "6", with or without
 * "GHz"), an access point name (all radios with that name) or one BSSID.
 * Without `network`, a name or BSSID is also looked up in the other
 * networks. Throws with what is available when nothing matches.
 */
export function selectScan(
  points: readonly SurveyPoint[],
  apMapping: ApMapping[] | undefined,
  wanted: { network?: string; scan?: string } = {},
): ScanSelection {
  if (!hasScans(points)) {
    throw new Error(
      "This survey has no scans of the access points in range, so there is no scanned signal to map. " +
        "Turn on scanNearby with update_settings (Scan all access points in the app's Settings; about 5 seconds more per spot) and measure again: only points measured with it on have a scan.",
    );
  }
  const networks = scannedNetworks(points);
  if (networks.length === 0) {
    throw new Error("The scans in this survey heard no access points.");
  }
  const apName = (bssid: string) => apNameFor(bssid, apMapping);
  // the person's own network first
  const own = ownNetwork(points, networks);
  const first = networks.find((n) => n.ssid === own) ?? networks[0];
  const ordered = [first, ...networks.filter((n) => n !== first)];
  const available = `Networks the scans heard: ${quoted(ordered.map((n) => networkName(n.ssid)))}.`;

  let candidates = ordered;
  if (wanted.network !== undefined) {
    const name = wanted.network.trim();
    const found =
      networks.find((n) => n.ssid === name) ??
      networks.find((n) => sameText(networkName(n.ssid), name));
    if (!found) {
      throw new Error(`No scan heard a network "${name}". ${available}`);
    }
    candidates = [found];
  }
  const main = candidates[0];
  const scan = (wanted.scan ?? "best").trim();

  if (scan === "" || sameText(scan, "best")) {
    const [spec] = scanMapSpecs(main, "best");
    return { network: main.ssid, label: spec.label, include: spec.include };
  }

  const band = /^(\d+(?:\.\d+)?)\s*(?:ghz)?$/i.exec(scan);
  if (band) {
    const spec = scanMapSpecs(main, "band").find(
      (s) => s.id === `band-${Number(band[1])}`,
    );
    if (spec) {
      return { network: main.ssid, label: spec.label, include: spec.include };
    }
  }

  for (const network of candidates) {
    const named = scanMapSpecs(network, "accessPoint", apName).find(
      (s) => s.id.startsWith("name-") && sameText(s.label, scan),
    );
    if (named) {
      return {
        network: network.ssid,
        label: named.label,
        include: named.include,
      };
    }
    if (isValidMacAddress(scan)) {
      const bssid = normalizeMacAddress(scan);
      const ap = network.accessPoints.find((a) => a.bssid === bssid);
      if (ap) {
        const name = apName(bssid);
        return {
          network: network.ssid,
          label: name ? `${name}, ${radioLabel(ap)}` : radioLabel(ap),
          include: new Set([bssid]),
        };
      }
    }
  }
  throw new Error(
    `Nothing in the scans of "${networkName(main.ssid)}" matches scan "${scan}". Use ${scanChoices(main, apName)}. ${available}`,
  );
}
