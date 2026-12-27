import { describe, expect, it } from "vitest";
import { asBefore, compareReadings } from "../src/lib/comparison";
import { parseSurveyFile, SURVEY_SCHEMA_VERSION } from "../src/lib/schema";
import { defaultSurvey } from "../src/lib/survey-defaults";
import { replaceReading, setComparison } from "../src/lib/survey-ops";
import type { SurveyDocument, SurveyPoint } from "../src/lib/types";
import {
  getDefaultIperfResults,
  getDefaultWifiResults,
} from "../src/lib/utils";

const reading = (signal: number, timestamp: number, mbps?: number) => ({
  timestamp,
  wifiData: { ...getDefaultWifiResults(), signalStrength: signal, rssi: -60 },
  iperfData: {
    ...getDefaultIperfResults(),
    ...(mbps === undefined
      ? {}
      : { tcpDownload: { bitsPerSecond: mbps * 1e6 } }),
  } as SurveyPoint["iperfData"],
});

const survey = (...readings: ReturnType<typeof reading>[]): SurveyDocument => ({
  ...defaultSurvey("Plan.png"),
  surveyPoints: readings.map((r, i) => ({
    id: `Point_${i + 1}`,
    label: ["Desk", "Hall", "WC", "Bed"][i],
    x: i * 10,
    y: 5,
    isEnabled: true,
    ...r,
  })),
});

/** Measure points again, by index. */
const again = (
  s: SurveyDocument,
  readings: Record<number, ReturnType<typeof reading>>,
) =>
  Object.entries(readings).reduce(
    (doc, [i, r]) => replaceReading(doc, `Point_${Number(i) + 1}`, r)!,
    s,
  );

describe("setComparison", () => {
  it("keeps readings, survives measuring again, and can be undone", () => {
    const original = survey(reading(40, 1, 20), reading(80, 1));
    original.surveyPoints[0].nearby = [];
    const kept = setComparison(original, true);
    expect(kept.surveyPoints[0].before).toEqual(reading(40, 1, 20));
    const measured = again(kept, { 0: reading(70, 2, 90) });
    expect(measured.surveyPoints[0]).toMatchObject({
      label: "Desk",
      timestamp: 2,
      before: { timestamp: 1 },
    });
    // keeping again starts from the current readings
    expect(
      setComparison(measured, true).surveyPoints[0].before?.timestamp,
    ).toBe(2);
    const ended = setComparison(measured, false).surveyPoints;
    expect(ended.every((p) => !("before" in p))).toBe(true);
    expect(ended[0].timestamp).toBe(2);
  });

  it("is saved with the survey; a damaged one is dropped, not the point", () => {
    const kept = setComparison(survey(reading(40, 1), reading(50, 1)), true);
    const file = JSON.parse(JSON.stringify(kept));
    file.meta = { schemaVersion: SURVEY_SCHEMA_VERSION };
    file.surveyPoints[1].before = { timestamp: "yesterday" };
    const read = parseSurveyFile(file, "Plan.png").surveyPoints;
    expect(read[0].before).toMatchObject({ timestamp: 1 });
    expect(read[1].before).toBeUndefined();
    expect(read[1].wifiData.signalStrength).toBe(50);
  });
});

describe("asBefore", () => {
  it("is the point with its earlier reading, without the newer scan", () => {
    const kept = setComparison(survey(reading(40, 1)), true);
    const now = again(kept, { 0: { ...reading(70, 2), nearby: [] } as never });
    expect(asBefore(now.surveyPoints[0])).toEqual({
      id: "Point_1",
      label: "Desk",
      x: 0,
      y: 5,
      isEnabled: true,
      ...reading(40, 1),
    });
    expect(asBefore(survey(reading(40, 1)).surveyPoints[0])).toBeNull();
  });
});

describe("compareReadings", () => {
  const start = () =>
    setComparison(
      survey(
        reading(40, 1, 20),
        reading(60, 1, 100),
        reading(20, 1),
        reading(70, 1, 2),
      ),
      true,
    );

  it("is null without kept readings, and says nothing too early", () => {
    expect(compareReadings(survey(reading(40, 1)).surveyPoints)).toBeNull();
    expect(compareReadings(start().surveyPoints)).toEqual({
      kept: 4,
      again: 0,
      findings: [],
    });
  });

  it("counts better, worse and the same, over points measured again", () => {
    const now = again(start(), {
      0: reading(70, 2, 200), // both better
      1: reading(45, 2, 90), // signal worse, speed within the usual spread
      2: reading(29, 2), // 9 points: not a change
    });
    expect(compareReadings(now.surveyPoints)).toEqual({
      kept: 4,
      again: 3,
      findings: [
        "Signal: better at 1, worse at 1 (Hall), about the same at 1. Median 40% → 45%.",
        "Download speed: better at 1, about the same at 1. Median 60 Mbps → 145 Mbps.",
      ],
    });
  });

  it("small speeds and switched-off points don't count as changes", () => {
    const now = again(start(), { 3: reading(70, 2, 4), 0: reading(90, 2) });
    now.surveyPoints[0].isEnabled = false;
    expect(compareReadings(now.surveyPoints)).toEqual({
      kept: 3,
      again: 1,
      findings: [
        "Signal: about the same at 1. Median 70% → 70%.",
        "Download speed: about the same at 1. Median 2 Mbps → 4 Mbps.",
      ],
    });
  });
});
