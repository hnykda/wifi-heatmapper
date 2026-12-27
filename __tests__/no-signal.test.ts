/**
 * "No signal" points: which scanner answers count as "not connected" (and
 * can be saved as one), and how such a point shows everywhere.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PartialHeatmapSettings, SurveyPoint } from "@/lib/types";
import { defaultIperfCommands } from "@/lib/iperfUtils";
import {
  getDefaultIperfResults,
  getDefaultWifiResults,
  isNoSignal,
  snrOf,
} from "@/lib/utils";
import { surveyPointsToCsv } from "@/lib/exportCsv";
import { pointValueText } from "@/lib/heatmap-label";
import { heatmapPoints } from "@/lib/heatmap-grid";
import { parseSurveyFile } from "@/lib/schema";
import { describePoint, summarizeSurvey } from "@/mcp/survey";
import { plainResult } from "@/mcp/measure";
import { isRadioOff } from "@/lib/wlan-api-parse";

const helper = vi.hoisted(() => ({ run: vi.fn() }));
const sudo = vi.hoisted(() => ({ runWithSudo: vi.fn() }));
const wlan = vi.hoisted(() => ({
  getCurrentConnection: vi.fn(),
  wifiUnavailable: vi.fn(),
}));
vi.mock("@/lib/macos-helper", () => ({
  findMacosHelper: () => "/helper",
  runMacosHelper: helper.run,
}));
vi.mock("@/lib/sudo", async (original) => ({
  ...(await original<typeof import("@/lib/sudo")>()),
  runWithSudo: sudo.runWithSudo,
}));
vi.mock("@/lib/wlan-api", async (original) => ({
  ...(await original<typeof import("@/lib/wlan-api")>()),
  ...wlan,
}));
vi.mock("@/lib/server-utils", async (original) => ({
  ...(await original<typeof import("@/lib/server-utils")>()),
  execAsync: vi.fn(async () => ({ stdout: "", stderr: "" })),
  delay: vi.fn(async () => {}),
}));

const { MacOSWifiActions, wdutilNoConnection } =
  await import("@/lib/wifiScanner-macos");
const { WindowsWifiActions } = await import("@/lib/wifiScanner-windows");
const { isInterfaceUp } = await import("@/lib/wifiScanner-linux");

const data = (name: string) =>
  readFileSync(join(__dirname, "data", name), "utf-8");
const settings: PartialHeatmapSettings = {
  iperfServerAdrs: "",
  testDuration: 1,
  sudoerPassword: "pw",
  iperfCommands: defaultIperfCommands,
};

beforeEach(() => vi.resetAllMocks());

describe("which readings are 'not connected'", () => {
  it("macOS helper: Wi-Fi on without a network, but not switched off", async () => {
    const off = JSON.parse(data("mac-helper-info-wifi-off.json"));
    const mac = new MacOSWifiActions();
    mac.useHelper = true;
    helper.run.mockResolvedValue(off);
    const switchedOff = await mac.getWifi(settings);
    expect(switchedOff.reason).toMatch(/Wi-Fi is off/);
    expect(switchedOff.notConnected).toBeUndefined();

    off.interface.powerOn = true;
    const idle = await mac.getWifi(settings);
    expect(idle).toMatchObject({ SSIDs: [], notConnected: true });
  });

  it("macOS wdutil: no connection, switched off, and a hidden network", async () => {
    const none = data("mac-wdutil-nosignal-en.txt");
    sudo.runWithSudo.mockResolvedValue({ stdout: none, stderr: "" });
    const mac = new MacOSWifiActions();
    expect(await mac.getWifi(settings)).toMatchObject({
      SSIDs: [],
      notConnected: true,
    });
    sudo.runWithSudo.mockResolvedValue({
      stdout: none.replace("On [On]", "Off [Off]"),
      stderr: "",
    });
    const off = await mac.getWifi(settings);
    expect(off.reason).toMatch(/^Wi-Fi is off/);
    expect(off.notConnected).toBeUndefined();
    sudo.runWithSudo.mockRejectedValue(new Error("sudo: not connected"));
    const failed = await mac.getWifi(settings);
    expect(failed.reason).toContain("sudo: not connected");
    expect(failed.notConnected).toBeUndefined();
    // connected, but macOS hides the names
    expect(wdutilNoConnection(data("macOS15-wdutil-5GHz-en.txt"))).toBeNull();
  });

  it("Windows: no connection, but not a radio that is off or no adapter", async () => {
    const windows = new WindowsWifiActions();
    wlan.getCurrentConnection.mockResolvedValue(null);
    wlan.wifiUnavailable.mockResolvedValue(null);
    expect(await windows.getWifi(settings)).toMatchObject({
      SSIDs: [],
      notConnected: true,
    });
    for (const [state, reason] of [
      ["off", /Wi-Fi is off/],
      ["no-adapter", /No Wi-Fi adapter/],
    ] as const) {
      wlan.wifiUnavailable.mockResolvedValue(state);
      const answer = await windows.getWifi(settings);
      expect(answer.reason).toMatch(reason);
      expect(answer.notConnected).toBeUndefined();
    }
  });

  it("decodes WLAN_RADIO_STATE", () => {
    const radio = (...phys: [software: number, hardware: number][]) => {
      const buf = Buffer.alloc(4 + 64 * 12);
      buf.writeUInt32LE(phys.length, 0);
      phys.forEach(([software, hardware], i) => {
        buf.writeInt32LE(software, 4 + i * 12 + 4);
        buf.writeInt32LE(hardware, 4 + i * 12 + 8);
      });
      return buf;
    };
    expect(isRadioOff(radio([1, 1], [1, 1]))).toBe(false);
    expect(isRadioOff(radio([2, 1], [2, 1]))).toBe(true);
    expect(isRadioOff(radio([1, 2]))).toBe(true);
    expect(isRadioOff(radio([2, 1], [1, 1]))).toBe(false);
    expect(isRadioOff(radio())).toBe(false);
  });

  it("Linux: an interface that is down is switched off", () => {
    expect(isInterfaceUp("0x1003\n")).toBe(true);
    expect(isInterfaceUp("0x1002\n")).toBe(false);
  });
});

describe("a no-signal point", () => {
  const point: SurveyPoint = {
    id: "Point_1",
    x: 10,
    y: 20,
    isEnabled: true,
    timestamp: Date.UTC(2026, 11, 1),
    wifiData: getDefaultWifiResults(),
    iperfData: getDefaultIperfResults(),
  };
  const heard: SurveyPoint = {
    ...point,
    id: "Point_2",
    x: 200,
    wifiData: {
      ...getDefaultWifiResults(),
      ssid: "Home",
      bssid: "021122334455",
      signalStrength: 50,
      rssi: -70,
      noise: -90,
    },
  };

  it("is told apart from a very weak reading", () => {
    expect(isNoSignal(point.wifiData)).toBe(true);
    expect(isNoSignal({ signalStrength: 0, rssi: -100 })).toBe(false);
  });

  it("is 0% on the signal map, and on no other map", () => {
    const points = [point, heard];
    expect(heatmapPoints(points, "signalStrength").map((p) => p.value)).toEqual(
      [0, 50],
    );
    expect(snrOf(point.wifiData)).toBeNull();
    expect(heatmapPoints(points, "snr")).toHaveLength(1);
    expect(heatmapPoints(points, "tcpDownload-bitsPerSecond")).toEqual([]);
    const label = (percent: boolean) =>
      pointValueText(0, "signalStrength", "signalStrength", percent);
    expect(label(true)).toBe("0%");
    expect(label(false)).toBe("No signal");
  });

  it("has no dBm value in the CSV", () => {
    const [header, row] = surveyPointsToCsv([point], []).split("\n");
    const cell = (name: string) =>
      row.split(",")[header.split(",").indexOf(name)];
    expect(cell("signal_percent")).toBe("0");
    expect(cell("rssi_dbm")).toBe("");
    expect(cell("snr_db")).toBe("");
  });

  it("loads unchanged, from old files too", () => {
    for (const schemaVersion of [2, 3]) {
      const survey = parseSurveyFile(
        { surveyPoints: [point], meta: { schemaVersion } },
        "plan.png",
      );
      expect(isNoSignal(survey.surveyPoints[0].wifiData)).toBe(true);
    }
  });

  it("is a dead zone for the MCP server, without an RSSI or access point", () => {
    const records = [point, heard].map((p) => describePoint(p, []));
    expect(records[0]).toMatchObject({ signalPercent: 0, rssiDbm: null });
    expect(plainResult(records[0])).toMatch(/^No signal/);
    const summary = summarizeSurvey(records);
    expect(summary.deadZonePointIds).toEqual(["Point_1"]);
    expect(summary.metrics.signalPercent).toMatchObject({ count: 2, min: 0 });
    expect(summary.metrics.rssiDbm).toMatchObject({ count: 1, max: -70 });
    expect(summary.accessPoints.map((ap) => ap.bssid)).toEqual([
      "021122334455",
    ]);
  });
});
