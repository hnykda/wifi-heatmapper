/**
 * access-points.ts - access point markers on the floor plan (issues #154,
 * #156): where a router or mesh node is, with a name, an optional note and
 * an icon. They are for reference only and never feed a heat map. No Zod
 * here, so the browser can use it (the schemas are in schema.ts).
 *
 * A marker lists the BSSIDs it broadcasts. Points measured on one of them
 * show the marker's name, unless Settings names that BSSID ("Office 5G"):
 * a name from Settings always wins, so ticking never overwrites one (#171).
 * withMarkerNames() applies that rule for everything that shows names.
 */
import { apNameFor } from "./apName";
import type { AccessPoint, ApMapping, SurveyPoint } from "./types";
import { normalizeMacAddress } from "./utils";

/** Longest name, in characters, after trimming. */
export const ACCESS_POINT_NAME_MAX = 60;
/** Longest note, in characters, after trimming. */
export const ACCESS_POINT_NOTE_MAX = 500;
/** Most BSSIDs one marker can have. */
export const ACCESS_POINT_BSSIDS_MAX = 64;
/** Most markers one survey can have. */
export const ACCESS_POINTS_MAX = 100;

/** A note as it is stored: trimmed, at most ACCESS_POINT_NOTE_MAX, or none. */
export function cleanAccessPointNote(value: string): string | undefined {
  const note = value.trim().slice(0, ACCESS_POINT_NOTE_MAX).trim();
  return note === "" ? undefined : note;
}

/** What to call a marker: its name, or "Access point" if it has none. */
export function accessPointName(ap: Pick<AccessPoint, "name">): string {
  return ap.name.trim() || "Access point";
}

/**
 * A new marker at (x, y): the first free "AP_N" id, named "Access point"
 * with a number when there are others already.
 */
export function newAccessPoint(
  existing: readonly AccessPoint[],
  x: number,
  y: number,
): AccessPoint {
  const used = new Set(existing.map((ap) => ap.id));
  let n = 1;
  while (used.has(`AP_${n}`)) n++;
  return {
    id: `AP_${n}`,
    x: Math.round(x),
    y: Math.round(y),
    name: existing.length === 0 ? "Access point" : `Access point ${n}`,
  };
}

/* ---------- the BSSIDs a marker broadcasts ---------- */

/** One BSSID measured in the survey, as the marker's popup lists it. */
export interface MeasuredBssid {
  /** normalized: 12 lowercase hex digits */
  bssid: string;
  /** the network name of its latest point ("" if not known) */
  ssid: string;
  /** bands it was measured on, in GHz, ascending */
  bands: number[];
  /** points measured on it */
  points: number;
  /**
   * from the marker, in image pixels, to its nearest point; with scans, to
   * the point that heard it best (the closest we know to where it is)
   */
  distance: number;
  /** points whose scan heard it (only when the survey scans) */
  heard?: number;
  /** this marker broadcasts it */
  mine: boolean;
  /** the name it has in Settings, else the other marker it is ticked on */
  name?: string;
}

/**
 * The survey's access point names with the markers' added: each BSSID a
 * marker broadcasts that has no name in Settings gets the marker's.
 */
export function withMarkerNames(
  apMapping: readonly ApMapping[] | undefined,
  accessPoints: readonly AccessPoint[] | undefined,
): ApMapping[] {
  const names = [...(apMapping ?? [])];
  const fromMarkers = (accessPoints ?? []).flatMap((ap) =>
    (ap.bssids ?? [])
      .filter((bssid) => apNameFor(bssid, names) === undefined)
      .map((macAddress) => ({ apName: accessPointName(ap), macAddress })),
  );
  return [...names, ...fromMarkers];
}

/**
 * Every BSSID measured in the survey, for the marker `ap`: the ones ticked
 * on it first, then the rest, nearest first. The nearest are most
 * likely the ones it broadcasts.
 *
 * With scans (nearby-networks.ts), the radios of the networks the survey
 * connected to are listed too, even if no point was connected to them, and
 * "nearest" is where each was heard best. Neighbours' networks are left out.
 */
export function measuredBssids(
  ap: AccessPoint,
  points: readonly SurveyPoint[],
  apMapping: readonly ApMapping[],
  accessPoints: readonly AccessPoint[] = [],
): MeasuredBssid[] {
  const mine = new Set(ap.bssids);
  // its own name is no news in its own list
  const names = withMarkerNames(
    apMapping,
    accessPoints.filter((other) => other.id !== ap.id),
  );
  const byBssid = new Map<
    string,
    MeasuredBssid & {
      bandSet: Set<number>;
      latest: number;
      /** the strongest scan of it: signal (percent) and how far that was */
      best?: { strength: number; distance: number };
    }
  >();
  const ownNetworks = new Set(
    points.map((p) => p.wifiData.ssid).filter(Boolean),
  );
  const entryFor = (bssid: string, distance: number) => {
    let entry = byBssid.get(bssid);
    if (!entry) {
      entry = {
        bssid,
        ssid: "",
        bands: [],
        points: 0,
        distance,
        mine: mine.has(bssid),
        name: apNameFor(bssid, names),
        bandSet: new Set(),
        latest: -Infinity,
      };
      byBssid.set(bssid, entry);
    }
    return entry;
  };
  for (const point of points) {
    const distance = Math.hypot(point.x - ap.x, point.y - ap.y);
    const raw = point.wifiData.bssid;
    if (raw) {
      const entry = entryFor(normalizeMacAddress(raw), distance);
      entry.points++;
      entry.distance = Math.min(entry.distance, distance);
      if (point.wifiData.band) entry.bandSet.add(point.wifiData.band);
      if (point.timestamp >= entry.latest && point.wifiData.ssid) {
        entry.latest = point.timestamp;
        entry.ssid = point.wifiData.ssid;
      }
    }
    for (const n of point.nearby ?? []) {
      if (!ownNetworks.has(n.ssid) && !byBssid.has(n.bssid)) continue;
      const entry = entryFor(n.bssid, distance);
      entry.heard = (entry.heard ?? 0) + 1;
      if (n.band) entry.bandSet.add(n.band);
      if (!entry.ssid) entry.ssid = n.ssid;
      if (!entry.best || n.signalStrength > entry.best.strength) {
        entry.best = { strength: n.signalStrength, distance };
      }
    }
  }
  return [...byBssid.values()]
    .map(({ bandSet, latest: _latest, best, ...entry }) => ({
      ...entry,
      distance: best ? best.distance : entry.distance,
      bands: [...bandSet].sort((a, b) => a - b),
    }))
    .sort(
      (a, b) =>
        Number(b.mine) - Number(a.mine) ||
        a.distance - b.distance ||
        a.bssid.localeCompare(b.bssid),
    );
}

/**
 * The measured BSSIDs that have no name yet, neither in Settings nor from a
 * marker: the ones with the most points first. Settings offers them to name.
 */
export function unnamedBssids(
  points: readonly SurveyPoint[],
  apMapping: readonly ApMapping[],
  accessPoints: readonly AccessPoint[],
): MeasuredBssid[] {
  const nowhere: AccessPoint = { id: "", x: 0, y: 0, name: "" };
  return measuredBssids(nowhere, points, apMapping, accessPoints)
    .filter((b) => b.name === undefined)
    .sort(
      (a, b) =>
        b.points - a.points ||
        (b.heard ?? 0) - (a.heard ?? 0) ||
        a.bssid.localeCompare(b.bssid),
    );
}

/**
 * The markers with `bssid` ticked (linked = true) or not on the marker
 * `id`. One access point broadcasts a BSSID, so ticking takes it off any
 * other marker.
 */
export function linkBssid(
  accessPoints: readonly AccessPoint[],
  id: string,
  bssid: string,
  linked: boolean,
): AccessPoint[] {
  const target = normalizeMacAddress(bssid);
  return accessPoints.map((ap) => {
    if (ap.id !== id && !ap.bssids?.includes(target)) return ap;
    if (ap.id !== id && !linked) return ap;
    const { bssids = [], ...rest } = ap;
    const next = bssids.filter((b) => b !== target);
    if (ap.id === id && linked) next.push(target);
    return next.length ? { ...rest, bssids: next } : rest;
  });
}

/** Was `point` measured on a BSSID the marker broadcasts? */
export function servedBy(ap: AccessPoint, point: SurveyPoint): boolean {
  const { bssid } = point.wifiData;
  return !!bssid && !!ap.bssids?.includes(normalizeMacAddress(bssid));
}

/**
 * Before schema version 3 a ticked BSSID was a row of the access point
 * names under the marker's name. Move those rows to the marker; every
 * point keeps the name it had.
 */
export function moveNamesToMarkers(
  apMapping: readonly ApMapping[],
  accessPoints: readonly AccessPoint[],
): { apMapping: ApMapping[]; accessPoints: AccessPoint[] } {
  let markers = [...accessPoints];
  const kept = apMapping.filter((row) => {
    const bssid = normalizeMacAddress(row.macAddress.trim());
    const marker = markers.find((ap) => accessPointName(ap) === row.apName);
    if (!marker || !/^[0-9a-f]{12}$/.test(bssid)) return true;
    markers = linkBssid(markers, marker.id, bssid, true);
    return false;
  });
  // a prefix row could now name a moved BSSID: then leave everything as is
  const moved = withMarkerNames(kept, markers);
  const same = apMapping.every(
    (row) =>
      row.macAddress.trim().endsWith("*") ||
      apNameFor(row.macAddress, moved) ===
        apNameFor(row.macAddress, apMapping as ApMapping[]),
  );
  return {
    apMapping: same ? kept : [...apMapping],
    accessPoints: markers,
  };
}

/* ---------- icons ---------- */

/**
 * The icons a marker can have, from Lucide (ISC licence, as in
 * lucide-react) on its 24 x 24 grid, so canvas markers match the icons
 * the app shows in buttons. Shapes are written as paths.
 */
export const ACCESS_POINT_ICONS = {
  router: {
    label: "Router",
    paths: [
      "M4 14h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z",
      "M6.01 18H6",
      "M10.01 18H10",
      "M15 10v4",
      "M17.84 7.17a4 4 0 0 0-5.66 0",
      "M20.66 4.34a8 8 0 0 0-11.31 0",
    ],
  },
  wifi: {
    label: "Mesh node or extender",
    paths: [
      "M12 20h.01",
      "M2 8.82a15 15 0 0 1 20 0",
      "M5 12.859a10 10 0 0 1 14 0",
      "M8.5 16.429a5 5 0 0 1 7 0",
    ],
  },
  tower: {
    label: "Outdoor access point",
    paths: [
      "M4.9 16.1C1 12.2 1 5.8 4.9 1.9",
      "M7.8 4.7a6.14 6.14 0 0 0-.8 7.5",
      "M10 9a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
      "M16.2 4.8c2 2 2.26 5.11.8 7.47",
      "M19.1 1.9a9.96 9.96 0 0 1 0 14.1",
      "M9.5 18h5",
      "m8 22 4-11 4 11",
    ],
  },
} as const;

export type AccessPointIcon = keyof typeof ACCESS_POINT_ICONS;
export const ACCESS_POINT_ICON_NAMES = Object.keys(
  ACCESS_POINT_ICONS,
) as AccessPointIcon[];

/* ---------- drawing ---------- */

const iconPaths = new Map<AccessPointIcon, Path2D[]>();

/**
 * Draw one access point marker centred on (x, y): a rounded square badge
 * with its icon, `size` across, and its name below when `label` is given.
 * Squares, so they never read as a measurement's round dot.
 */
export function drawAccessPointMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  {
    icon = "router",
    label,
    font,
    selected = false,
  }: {
    icon?: AccessPointIcon;
    label?: string;
    font?: number;
    selected?: boolean;
  } = {},
) {
  let paths = iconPaths.get(icon);
  if (!paths) {
    paths = ACCESS_POINT_ICONS[icon].paths.map((d) => new Path2D(d));
    iconPaths.set(icon, paths);
  }
  const half = size / 2;
  ctx.save();

  if (selected) {
    ctx.beginPath();
    ctx.roundRect(
      x - half * 1.45,
      y - half * 1.45,
      size * 1.45,
      size * 1.45,
      size * 0.38,
    );
    ctx.lineWidth = size * 0.12;
    ctx.strokeStyle = "hsl(252 56% 57%)";
    ctx.stroke();
  }

  // badge
  ctx.beginPath();
  ctx.roundRect(x - half, y - half, size, size, size * 0.24);
  ctx.fillStyle = "#14181f";
  ctx.fill();
  ctx.lineWidth = size * 0.08;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  // icon, on the 24-unit grid, in white
  const box = size * 0.68;
  const k = box / 24;
  ctx.save();
  ctx.translate(x - box / 2, y - box / 2);
  ctx.scale(k, k);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const path of paths) ctx.stroke(path);
  ctx.restore();

  // name
  if (label && font) {
    const pad = font * 0.3;
    ctx.font = `600 ${font}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const w = ctx.measureText(label).width + pad * 2;
    const h = font * 1.25 + pad * 2;
    const top = y + half + size * 0.25;
    ctx.fillStyle = "rgba(20, 24, 31, 0.85)";
    ctx.beginPath();
    ctx.roundRect(x - w / 2, top, w, h, pad);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, x, top + pad);
  }

  ctx.restore();
}
