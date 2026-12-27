import { describe, expect, it } from "vitest";
import { surveyFindings } from "@/lib/survey-findings";
import { describePoint, summarizeSurvey } from "@/mcp/survey";
import {
  getDefaultIperfResults,
  getDefaultWifiResults,
  iperfTestResult,
  percentageToRssi,
} from "@/lib/utils";
import type { NearbyNetwork, SurveyPoint } from "@/lib/types";

const HALL = "aabbccddee01";
const ATTIC = "112233445501";

function point(
  id: string,
  signal: number,
  opts: {
    label?: string;
    mbps?: number;
    enabled?: boolean;
    nearby?: NearbyNetwork[];
  } = {},
): SurveyPoint {
  return {
    id,
    x: 1,
    y: 1,
    isEnabled: opts.enabled ?? true,
    timestamp: 1,
    ...(opts.label ? { label: opts.label } : {}),
    wifiData: {
      ...getDefaultWifiResults(),
      ssid: "Home",
      bssid: "AA:BB:CC:DD:EE:01",
      signalStrength: signal,
      rssi: percentageToRssi(signal),
      band: 5,
    },
    iperfData: {
      ...getDefaultIperfResults(),
      tcpDownload:
        opts.mbps === undefined ? null : iperfTestResult(opts.mbps * 1e6),
    },
    ...(opts.nearby ? { nearby: opts.nearby } : {}),
  };
}

const heard = (
  bssid: string,
  rssi: number,
  more: Partial<NearbyNetwork> = {},
): NearbyNetwork => ({
  ssid: "Home",
  bssid,
  rssi,
  signalStrength: 50,
  channel: 36,
  band: 5,
  channelWidth: 80,
  ...more,
});

const texts = (points: SurveyPoint[], names = []) =>
  surveyFindings(points, names).map((f) => f.text);

describe("surveyFindings", () => {
  it("says nothing below three points that are switched on", () => {
    expect(texts([])).toEqual([]);
    expect(
      texts([
        point("a", 10),
        point("b", 10),
        point("c", 10, { enabled: false }),
      ]),
    ).toEqual([]);
  });

  it("says in one line that all is well", () => {
    expect(texts([point("a", 40), point("b", 90), point("c", 70)])).toEqual([
      "No weak spots: the signal is usable at all 3 spots.",
    ]);
  });

  it("names weak spots (red on the map), weakest first, by label or id", () => {
    expect(
      texts([
        point("Point_1", 39, { label: "Hall" }),
        point("Point_2", 12, { label: "WC" }),
        point("Point_3", 30),
        point("Point_4", 40),
      ]),
    ).toEqual(["3 of 4 spots are weak: WC, Point_3, Hall."]);
    expect(texts([point("a", 1), point("b", 90), point("c", 90)])).toEqual([
      "1 of 3 spots is weak: a.",
    ]);
  });

  it("shortens a long list", () => {
    const many = Array.from({ length: 10 }, (_, i) => point(`P${i}`, 10 + i));
    expect(texts(many)).toEqual([
      "10 of 10 spots are weak: P0, P1, P2, P3, P4 and 5 more.",
    ]);
  });

  it("finds slow spots, but only where the signal is good", () => {
    expect(
      texts([
        point("a", 80, { mbps: 24, label: "Desk" }),
        point("b", 50, { mbps: 3 }), // the signal explains it
        point("c", 80, { mbps: 25 }),
        point("d", 80),
      ]),
    ).toEqual([
      "1 of 3 spots is slow (download under 25 Mbps) despite a good signal: Desk.",
    ]);
  });

  describe("a far access point", () => {
    const stays = (nearby: NearbyNetwork[], signal = 45, names: any = []) =>
      surveyFindings(
        [point("a", signal, { nearby }), point("b", 80), point("c", 80)],
        names,
      ).some((f) => f.kind === "farAccessPoint");

    it("needs 12 dB more from another access point of the network", () => {
      expect(stays([heard(HALL, -73), heard(ATTIC, -61)])).toBe(true);
      expect(stays([heard(HALL, -73), heard(ATTIC, -62)])).toBe(false);
      expect(
        stays([heard(HALL, -73), heard(ATTIC, -40, { ssid: "Next door" })]),
      ).toBe(false);
    });

    it("doesn't take another band, or a named access point's other radio, for one", () => {
      expect(stays([heard(HALL, -73), heard(ATTIC, -50, { band: 2.4 })])).toBe(
        false,
      );
      const names = [HALL, ATTIC].map((macAddress) => ({
        apName: "Tri-band",
        macAddress,
      }));
      expect(stays([heard(HALL, -73), heard(ATTIC, -50)], 45, names)).toBe(
        false,
      );
    });

    it("leaves out a good connection and a scan without the connected one", () => {
      expect(stays([heard(HALL, -60), heard(ATTIC, -40)], 67)).toBe(false);
      expect(stays([heard(ATTIC, -40)])).toBe(false);
    });

    it("counts only the spots that can tell", () => {
      const nearby = [heard(HALL, -73), heard(ATTIC, -50)];
      expect(
        texts([
          point("a", 45, { nearby, label: "Attic" }),
          point("b", 80, { nearby }),
          point("c", 80),
        ]),
      ).toEqual([
        "At 1 of 2 spots the computer stayed on a clearly weaker access point than another one it could hear: Attic.",
      ]);
    });
  });

  it("finds the same weak spots as the MCP server's summary", () => {
    const points = [10, 24, 25, 39, 40, 55, 90].map((s, i) =>
      point(`P${i}`, s),
    );
    const summary = summarizeSurvey(points.map((p) => describePoint(p, [])));
    const weak = surveyFindings(points, []).find((f) => f.kind === "weak");
    expect(weak?.pointIds.sort()).toEqual(
      [...summary.deadZonePointIds, ...summary.weakSignalPointIds].sort(),
    );
  });
});
