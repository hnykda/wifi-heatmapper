/**
 * survey-ops.ts - the changes the API makes to a survey, as pure functions.
 * The server applies them under the file's lock (survey-store.ts); the
 * browser applies the same ones to its copy so the change shows at once,
 * then takes whatever the server answers.
 */
import { withMarkerNames } from "./access-points";
import type {
  HeatmapKey,
  HeatmapRanges,
  NewSurveyPoint,
  SettingsPatch,
  SurveyDocument,
  SurveyPointPatch,
} from "./types";

/** What a measurement gives a point. */
export type PointReading = Pick<
  NewSurveyPoint,
  "wifiData" | "iperfData" | "timestamp" | "nearby"
>;

/** The settings PATCH /api/settings can change (settingsPatchSchema). */
export const SETTINGS_PATCH_KEYS = [
  "measureSpeed",
  "iperfServerAdrs",
  "testDuration",
  "udpTests",
  "scanNearby",
  "apMapping",
  "accessPoints",
  "dimensions",
  "radiusDivider",
  "maxOpacity",
  "minOpacity",
  "showPointValues",
  "pointValueScale",
  "pointValueOpacity",
  "pointValueColor",
  "gradient",
  "heatmapRanges",
  "iperfCommands",
] as const satisfies readonly (keyof SettingsPatch)[];

/**
 * What "Copy settings from…" can copy from one survey to another. Never
 * the points, the floor plan, its size or the sudo password.
 */
export const COPY_PARTS = {
  /** What to measure, the iperf3 server, test duration and commands */
  speed: [
    "measureSpeed",
    "iperfServerAdrs",
    "testDuration",
    "udpTests",
    "scanNearby",
    "iperfCommands",
  ],
  /** Access point names */
  apNames: ["apMapping"],
  /** Heat spot radius, opacity, labels, colours and fixed colour scales */
  heatmapLook: [
    "radiusDivider",
    "maxOpacity",
    "minOpacity",
    "showPointValues",
    "pointValueScale",
    "pointValueOpacity",
    "pointValueColor",
    "gradient",
    "heatmapRanges",
  ],
} as const satisfies Record<string, readonly (keyof SurveyDocument)[]>;

export type CopyPart = keyof typeof COPY_PARTS;
export const COPY_PART_NAMES = Object.keys(COPY_PARTS) as CopyPart[];

/** `target` with the given parts of `source`'s settings (deep copies). */
export function copySettings<T extends SurveyDocument>(
  target: T,
  source: SurveyDocument,
  parts: readonly CopyPart[],
): T {
  const next: T = { ...target };
  for (const part of parts) {
    for (const key of COPY_PARTS[part]) {
      (next as Record<string, unknown>)[key] = structuredClone(
        copied(source, key),
      );
    }
  }
  return next;
}

/** The value to copy: names include the ones from access point markers. */
function copied(survey: SurveyDocument, key: keyof SurveyDocument) {
  return key === "apMapping"
    ? withMarkerNames(survey.apMapping, survey.accessPoints)
    : survey[key];
}

/** true if every setting in `part` is the same in both surveys. */
export function samePart(
  a: SurveyDocument,
  b: SurveyDocument,
  part: CopyPart,
): boolean {
  return COPY_PARTS[part].every(
    (key) => JSON.stringify(copied(a, key)) === JSON.stringify(copied(b, key)),
  );
}

/** Apply a validated settings patch. */
export function applySettingsPatch<T extends SurveyDocument>(
  survey: T,
  patch: SettingsPatch,
): T {
  const { heatmapRanges, iperfCommands, ...plain } = patch;
  const next: T = { ...survey };
  for (const [key, value] of Object.entries(plain)) {
    if (value !== undefined) (next as Record<string, unknown>)[key] = value;
  }
  if (iperfCommands) {
    next.iperfCommands = { ...survey.iperfCommands };
    for (const [key, command] of Object.entries(iperfCommands)) {
      if (command !== undefined) {
        next.iperfCommands[key as keyof typeof iperfCommands] = command;
      }
    }
  }
  if (heatmapRanges) {
    const ranges: HeatmapRanges = { ...survey.heatmapRanges };
    for (const [key, scale] of Object.entries(heatmapRanges)) {
      if (scale === null) delete ranges[key as HeatmapKey];
      else if (scale) ranges[key as HeatmapKey] = scale;
    }
    next.heatmapRanges = ranges;
  }
  return next;
}

/**
 * Add a point. It keeps a given id that is free, else gets the next free
 * "Point_N" (never below nextPointNum, never one already used).
 */
export function addPoint<T extends SurveyDocument>(
  survey: T,
  point: NewSurveyPoint,
): T {
  const used = new Set(survey.surveyPoints.map((p) => p.id));
  let num = Math.max(1, survey.nextPointNum);
  let id = point.id && !used.has(point.id) ? point.id : "";
  if (!id) {
    while (used.has(`Point_${num}`)) num++;
    id = `Point_${num}`;
  }
  return {
    ...survey,
    nextPointNum: num + 1,
    surveyPoints: [...survey.surveyPoints, { ...point, id }],
  };
}

/** Change one point; returns null if there is no point with that id. */
export function updatePoint<T extends SurveyDocument>(
  survey: T,
  id: string,
  patch: SurveyPointPatch,
): T | null {
  if (!survey.surveyPoints.some((p) => p.id === id)) return null;
  return {
    ...survey,
    surveyPoints: survey.surveyPoints.map((p) =>
      p.id === id ? { ...p, ...patch, id } : p,
    ),
  };
}

/**
 * Replace what was measured at a point (measured again in place); its id,
 * name, position and on/off switch stay. A scan of the reading before is
 * dropped if the new one has none. Null if there is no point with that id.
 */
export function replaceReading<T extends SurveyDocument>(
  survey: T,
  id: string,
  reading: PointReading,
): T | null {
  if (!survey.surveyPoints.some((p) => p.id === id)) return null;
  return {
    ...survey,
    surveyPoints: survey.surveyPoints.map((p) => {
      if (p.id !== id) return p;
      const { nearby: _stale, ...kept } = p;
      return { ...kept, ...reading };
    }),
  };
}

/**
 * Keep every point's reading as its `before`, to compare with once it is
 * measured again (comparison.ts), or forget them. The scan is not kept: it
 * is large, and the comparison doesn't use it.
 */
export function setComparison<T extends SurveyDocument>(
  survey: T,
  on: boolean,
): T {
  return {
    ...survey,
    surveyPoints: survey.surveyPoints.map(({ before: _old, ...point }) => {
      if (!on) return point;
      const { wifiData, iperfData, timestamp } = point;
      return { ...point, before: { wifiData, iperfData, timestamp } };
    }),
  };
}

/** Remove points by id; unknown ids are ignored. */
export function deletePoints<T extends SurveyDocument>(
  survey: T,
  ids: string[],
): T {
  const gone = new Set(ids);
  return {
    ...survey,
    surveyPoints: survey.surveyPoints.filter((p) => !gone.has(p.id)),
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

/**
 * keepUnchanged() - `next`, but reusing every part of `previous` that is
 * equal to it, so React memos and effects keyed on (say) the points array
 * don't rerun when the server answers with the same data.
 */
export function keepUnchanged<T>(previous: T, next: T): T {
  if (Object.is(previous, next)) return previous;
  if (Array.isArray(previous) && Array.isArray(next)) {
    const items = next.map((item, i) => keepUnchanged(previous[i], item));
    return items.length === previous.length &&
      items.every((item, i) => item === previous[i])
      ? previous
      : (items as T);
  }
  if (isPlainObject(previous) && isPlainObject(next)) {
    const keys = Object.keys(next);
    const out: Record<string, unknown> = {};
    let same = keys.length === Object.keys(previous).length;
    for (const key of keys) {
      out[key] = keepUnchanged(previous[key], next[key]);
      if (out[key] !== previous[key] || !(key in previous)) same = false;
    }
    return same ? previous : (out as T);
  }
  return next;
}
