/**
 * macOS command output that used to go through grep/sed/awk in a shell and
 * is now parsed in JavaScript.
 */
import { describe, expect, test } from "vitest";
import {
  parseIoregBssid,
  parseIoregSsid,
} from "../../src/lib/wifiScanner-macos";

describe("ioreg", () => {
  const ssidOutput = [
    '    | |   "IO80211CountryCode" = "CZ"',
    '    | |   "IO80211SSID" = "My Home Net"',
    '    | |   "IO80211Channel" = 36',
  ].join("\n");
  const bssidOutput = [
    '    | |   "IO80211SSID" = "My Home Net"',
    '    | |   "IO80211BSSID" = <9e05d696e830>',
  ].join("\n");

  test("the SSID, spaces as underscores (like the old sed)", () => {
    expect(parseIoregSsid(ssidOutput)).toBe("My_Home_Net");
    expect(parseIoregSsid("nothing here")).toBe("");
  });

  test("the BSSID without <>", () => {
    expect(parseIoregBssid(bssidOutput)).toBe("9e05d696e830");
    expect(parseIoregBssid("nothing here")).toBe("");
  });
});
