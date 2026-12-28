import { describe, expect, it } from "vitest";
import {
  describeIssues,
  parseSurveyFile,
  settingsPatchSchema,
} from "@/lib/schema";
import {
  ACCESS_POINT_NAME_MAX,
  ACCESS_POINT_NOTE_MAX,
  accessPointName,
  linkBssid,
  measuredBssids,
  newAccessPoint,
  moveNamesToMarkers,
  servedBy,
  unnamedBssids,
  withMarkerNames,
} from "@/lib/access-points";
import { apNameFor } from "@/lib/apName";
import type { SurveyPoint } from "@/lib/types";
import { getDefaultIperfResults, getDefaultWifiResults } from "@/lib/utils";
import { defaultSurvey } from "@/lib/survey-defaults";
import { applySettingsPatch } from "@/lib/survey-ops";

const load = (accessPoints: unknown) =>
  parseSurveyFile({ accessPoints }, "Plan.png").accessPoints;

describe("access point markers in a survey file (lenient)", () => {
  it("a file without them has none", () => {
    expect(parseSurveyFile({}, "Plan.png").accessPoints).toEqual([]);
    expect(load("nope")).toEqual([]);
  });

  it("keeps usable markers, drops ones without an id or position", () => {
    expect(
      load([
        { id: "AP_1", x: 10, y: 20, name: " Hall ", note: " on the shelf " },
        { id: "AP_2", x: 5, y: 6, name: 7, note: "   " },
        { id: "", x: 1, y: 1, name: "no id" },
        { id: "AP_3", x: "far", y: 1, name: "no x" },
        "junk",
      ]),
    ).toEqual([
      { id: "AP_1", x: 10, y: 20, name: "Hall", note: "on the shelf" },
      { id: "AP_2", x: 5, y: 6, name: "" },
    ]);
  });

  it("cuts a long name and note", () => {
    const [ap] = load([
      {
        id: "AP_1",
        x: 0,
        y: 0,
        name: "x".repeat(100),
        note: "y".repeat(1000),
      },
    ]);
    expect(ap.name).toHaveLength(ACCESS_POINT_NAME_MAX);
    expect(ap.note).toHaveLength(ACCESS_POINT_NOTE_MAX);
  });
});

describe("access point markers in PATCH /api/settings (strict)", () => {
  it("replaces the whole list, trimmed, an empty note left out", () => {
    const patch = settingsPatchSchema.parse({
      accessPoints: [
        { id: "AP_1", x: 1, y: 2, name: " Router ", note: "" },
        { id: "AP_2", x: 3, y: 4, name: "Upstairs", note: " ceiling " },
      ],
    });
    expect(patch.accessPoints).toEqual([
      { id: "AP_1", x: 1, y: 2, name: "Router" },
      { id: "AP_2", x: 3, y: 4, name: "Upstairs", note: "ceiling" },
    ]);
    const survey = {
      ...defaultSurvey("Plan.png"),
      accessPoints: [{ id: "AP_9", x: 0, y: 0, name: "Old" }],
    };
    expect(applySettingsPatch(survey, patch).accessPoints).toEqual(
      patch.accessPoints,
    );
    expect(
      settingsPatchSchema.parse({ accessPoints: [] }).accessPoints,
    ).toEqual([]);
  });

  it("refuses bad markers", () => {
    const problem = (accessPoints: unknown) => {
      const parsed = settingsPatchSchema.safeParse({ accessPoints });
      return parsed.success ? null : describeIssues(parsed.error);
    };
    expect(problem([{ id: "AP_1", x: 1, y: 2 }])).toMatch(/name/);
    expect(problem([{ id: "", x: 1, y: 2, name: "a" }])).toMatch(/id/);
    expect(
      problem([{ id: "AP_1", x: 1, y: 2, name: "a", bssid: "aa" }]),
    ).toMatch(/unknown bssid/);
    expect(
      problem([
        { id: "AP_1", x: 1, y: 2, name: "a" },
        { id: "AP_1", x: 3, y: 4, name: "b" },
      ]),
    ).toBe('accessPoints.1.id: "AP_1" is used twice');
    expect(
      problem([
        { id: "AP_1", x: 1, y: 2, name: "x".repeat(ACCESS_POINT_NAME_MAX + 1) },
      ]),
    ).toBe("accessPoints.0.name: a name is at most 60 characters");
  });
});

describe("newAccessPoint()", () => {
  it("takes the first free id and a rounded position", () => {
    const first = newAccessPoint([], 10.4, 20.6);
    expect(first).toEqual({ id: "AP_1", x: 10, y: 21, name: "Access point" });
    const others = [
      { id: "AP_1", x: 0, y: 0, name: "" },
      { id: "AP_3", x: 0, y: 0, name: "" },
    ];
    expect(newAccessPoint(others, 0, 0)).toMatchObject({
      id: "AP_2",
      name: "Access point 2",
    });
  });

  it("names a marker without a name 'Access point'", () => {
    expect(accessPointName({ name: " " })).toBe("Access point");
    expect(accessPointName({ name: "Hall" })).toBe("Hall");
  });
});

const measured = (
  id: string,
  x: number,
  y: number,
  bssid: string,
  extra = {},
) =>
  ({
    id,
    x,
    y,
    timestamp: 1,
    isEnabled: true,
    wifiData: {
      ...getDefaultWifiResults(),
      bssid,
      ssid: "Home",
      band: 5,
      ...extra,
    },
    iperfData: getDefaultIperfResults(),
  }) as SurveyPoint;

describe("the BSSIDs a marker broadcasts", () => {
  const ap = { id: "AP_1", x: 0, y: 0, name: "Hall" };
  const points = [
    measured("Point_1", 300, 0, "aa:bb:cc:dd:ee:01"),
    measured("Point_2", 10, 0, "AA-BB-CC-DD-EE-02", { band: 2.4 }),
    measured("Point_3", 50, 0, "aabbccddee02", { band: 5, ssid: "Home 5G" }),
    measured("Point_4", 20, 0, ""),
  ];

  it("lists each measured BSSID once, nearest first, with bands and counts", () => {
    expect(measuredBssids(ap, points, [])).toEqual([
      {
        bssid: "aabbccddee02",
        ssid: "Home 5G",
        bands: [2.4, 5],
        points: 2,
        distance: 10,
        mine: false,
        name: undefined,
      },
      {
        bssid: "aabbccddee01",
        ssid: "Home",
        bands: [5],
        points: 1,
        distance: 300,
        mine: false,
        name: undefined,
      },
    ]);
  });

  it("with scans, lists the own networks' radios by where they were heard best", () => {
    const heard = (ssid: string, bssid: string, signalStrength: number) => ({
      ssid,
      bssid,
      rssi: -60,
      signalStrength,
      channel: 44,
      band: 5,
      channelWidth: 80,
    });
    const scanned = [
      {
        ...measured("Point_1", 300, 0, "aabbccddee01"),
        nearby: [
          heard("Home", "aabbccddee01", 90),
          heard("Home", "aabbccddee09", 20),
          heard("Neighbour", "ffffffffff01", 80),
        ],
      },
      {
        ...measured("Point_2", 10, 0, "aabbccddee01"),
        nearby: [
          heard("Home", "aabbccddee01", 30),
          heard("Home", "aabbccddee09", 95),
        ],
      },
    ];
    expect(
      measuredBssids(ap, scanned, []).map((m) => [
        m.bssid,
        m.points,
        m.heard,
        m.distance,
      ]),
    ).toEqual([
      // never connected to, but in range: heard best 10 px from the marker
      ["aabbccddee09", 0, 2, 10],
      // connected at both points, heard best at the far one
      ["aabbccddee01", 2, 2, 300],
    ]);
  });

  const hall = { ...ap, bssids: ["aabbccddee01"] };
  const garden = { id: "AP_2", x: 9, y: 9, name: "Garden" };

  it("puts the marker's own BSSIDs first, with the names others have", () => {
    const list = measuredBssids(
      hall,
      points,
      [{ apName: "Hall 5G", macAddress: "aabbccddee01" }],
      [hall, { ...garden, bssids: ["aabbccddee02"] }],
    );
    expect(list.map((m) => [m.bssid, m.mine, m.name])).toEqual([
      ["aabbccddee01", true, "Hall 5G"],
      ["aabbccddee02", false, "Garden"],
    ]);
  });

  it("ticking moves a BSSID to the marker; unticking takes it off", () => {
    const ticked = linkBssid([hall, garden], "AP_2", "AA:BB:CC:DD:EE:01", true);
    expect(ticked).toEqual([ap, { ...garden, bssids: ["aabbccddee01"] }]);
    expect(servedBy(ticked[1], points[0])).toBe(true);
    expect(servedBy(ticked[1], points[1])).toBe(false);
    expect(servedBy(ticked[1], points[3])).toBe(false); // no BSSID
    expect(linkBssid(ticked, "AP_2", "aabbccddee01", false)).toEqual([
      ap,
      garden,
    ]);
  });

  it("a name from Settings wins over the marker's (#171)", () => {
    const marker = { ...ap, bssids: ["aabbccddee01", "aabbccddee02"] };
    const names = withMarkerNames(
      [{ apName: "Hall 5G", macAddress: "AA-BB-CC-DD-EE-01" }],
      [marker],
    );
    expect(apNameFor("aabbccddee01", names)).toBe("Hall 5G");
    expect(apNameFor("aabbccddee02", names)).toBe("Hall");
    expect(
      withMarkerNames([{ apName: "All", macAddress: "aabb*" }], [marker]),
    ).toEqual([{ apName: "All", macAddress: "aabb*" }]);
  });

  it("old files: names made by ticking move to the marker", () => {
    const other = { apName: "Attic", macAddress: "aabbccddee03" };
    const prefix = { apName: "Hall", macAddress: "ffee*" };
    const row = { apName: "Hall", macAddress: "aabbccddee01" };
    expect(moveNamesToMarkers([row, other, prefix], [ap])).toEqual({
      apMapping: [other, prefix],
      accessPoints: [hall],
    });
    // a prefix would rename it: the row stays, so no name changes
    const wide = { apName: "Mesh", macAddress: "aabb*" };
    expect(moveNamesToMarkers([row, wide], [ap])).toEqual({
      apMapping: [row, wide],
      accessPoints: [hall],
    });
  });

  it("are read leniently and checked in requests", () => {
    const marker = { id: "AP_1", x: 0, y: 0, name: "a" };
    const bssids = ["AA:BB:CC:DD:EE:01", "junk", 7];
    expect(load([{ ...marker, bssids }])[0].bssids).toEqual(["aabbccddee01"]);
    const patch = (list: unknown) =>
      settingsPatchSchema.safeParse({
        accessPoints: [{ ...marker, bssids: list }],
      });
    expect(patch(bssids).success).toBe(false);
    expect(patch(["AA:BB:CC:DD:EE:01"]).data?.accessPoints).toEqual([
      { ...marker, bssids: ["aabbccddee01"] },
    ]);
    expect(patch([]).data?.accessPoints).toEqual([marker]);
  });
});

describe("marker icons", () => {
  it("are read leniently and left out when they are the default", () => {
    expect(
      load([
        { id: "AP_1", x: 0, y: 0, name: "", icon: "wifi" },
        { id: "AP_2", x: 0, y: 0, name: "", icon: "toaster" },
      ]).map((ap) => ap.icon),
    ).toEqual(["wifi", undefined]);
    const patch = settingsPatchSchema.parse({
      accessPoints: [
        { id: "AP_1", x: 0, y: 0, name: "a", icon: "router" },
        { id: "AP_2", x: 0, y: 0, name: "b", icon: "tower" },
      ],
    });
    expect(patch.accessPoints).toEqual([
      { id: "AP_1", x: 0, y: 0, name: "a" },
      { id: "AP_2", x: 0, y: 0, name: "b", icon: "tower" },
    ]);
    expect(
      settingsPatchSchema.safeParse({
        accessPoints: [{ id: "AP_1", x: 0, y: 0, name: "a", icon: "toaster" }],
      }).success,
    ).toBe(false);
  });
});

describe("unnamedBssids", () => {
  const at = (id: string, bssid: string): SurveyPoint => ({
    id,
    x: 1,
    y: 1,
    timestamp: 1,
    isEnabled: true,
    wifiData: { ...getDefaultWifiResults(), ssid: "Home", bssid, band: 5 },
    iperfData: getDefaultIperfResults(),
  });
  const points = [
    at("a", "aa0000000001"),
    at("b", "bb0000000002"),
    at("c", "bb0000000002"),
    at("d", "cc0000000003"),
    at("e", "dd0000000004"),
  ];

  it("lists measured BSSIDs without a name, most points first", () => {
    expect(unnamedBssids(points, [], []).map((b) => b.bssid)).toEqual([
      "bb0000000002",
      "aa0000000001",
      "cc0000000003",
      "dd0000000004",
    ]);
  });

  it("leaves out ones named in Settings, by a prefix or by a marker", () => {
    const names = [
      { apName: "Hall", macAddress: "aa0000000001" },
      { apName: "Attic", macAddress: "cc*" },
    ];
    const marker = {
      id: "AP_1",
      x: 0,
      y: 0,
      name: "Office",
      bssids: ["dd0000000004"],
    };
    expect(unnamedBssids(points, names, [marker]).map((b) => b.bssid)).toEqual([
      "bb0000000002",
    ]);
  });
});
