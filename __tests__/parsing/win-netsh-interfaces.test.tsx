/**
 * Test parsing for Windows of the `netsh wlan show interfaces` in
 *   several localized languages
 */

import {
  expect,
  test,
  //describe, it, beforeAll
} from "vitest";
import fs from "fs";
import path from "path";
import { parseNetshInterfaces } from "../../src/lib/wifiScanner-windows";

test("parsing netsh output where only some labels match keeps defaults for the rest", () => {
  // Some labels are deliberately mangled (X-SSID, X-Channel...). Since 0.4.1
  // this no longer throws (issue #75): unmatched fields keep their defaults.
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-interfaces-no-match.txt"),
    "utf-8",
  );
  const output = parseNetshInterfaces(netsh_output);
  expect(output.signalStrength).toBe(35); // Windows says 42%: -79 dBm
  expect(output.bssid).toBe("fedcba098702");
  expect(output.ssid).toBe(""); // "X-SSID" did not match
  expect(output.channel).toBe(0); // "X-Channel" did not match
  expect(output.txRate).toBe(0);
});

test("parsing netsh output where no labels match at all", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-interfaces-unlocalized.txt"),
    "utf-8",
  );

  expect(() => parseNetshInterfaces(netsh_output)).toThrow(
    `Could not read Wi-Fi info. Perhaps wifi-heatmapper is not localized for your system. See https://github.com/hnykda/wifi-heatmapper/issues/26 for details.`,
  );
});

test("parsing english netsh ... interfaces output", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-interfaces-en.txt"),
    "utf-8",
  );
  const output = parseNetshInterfaces(netsh_output);
  expect(output).toStrictEqual({
    name: "Wi-Fi",
    ssid: "SSID-1",
    bssid: "fedcba098702",
    rssi: -79,
    signalStrength: 35, // Windows says 42%
    channel: 44,
    band: 5, // 5GHz since channel is > 14
    channelWidth: 0, // Windows doesn't provide this info
    txRate: 103,
    phyMode: "802.11ax",
    security: "WPA2-Personal",
    currentSSID: false,
    strongestSSID: null,
  });
});

test("parsing italian netsh output", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-interfaces-it.txt"),
    "utf-8",
  );
  const output = parseNetshInterfaces(netsh_output);
  expect(output).toStrictEqual({
    name: "Wi-Fi",
    ssid: "SSID-1",
    bssid: "fedcba098702",
    rssi: -57,
    signalStrength: 72, // Windows says 85%
    channel: 4,
    band: 2.4, // 2.4GHz since channel is <= 14
    channelWidth: 0, // Windows doesn't provide this info
    txRate: 130,
    phyMode: "802.11n",
    security: "WPA2-Personal",
    currentSSID: false,
    strongestSSID: null,
  });
});

test("parsing German netsh output", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-interfaces-de.txt"),
    "utf-8",
  );
  const output = parseNetshInterfaces(netsh_output);
  expect(output).toStrictEqual({
    name: "WLAN",
    ssid: "SSID-1",
    bssid: "fedcba098702",
    rssi: -78,
    signalStrength: 37, // Windows says 43%
    channel: 116,
    band: 5, // 2.4GHz since channel is <= 14
    channelWidth: 0, // Windows doesn't provide this info
    txRate: 300,
    phyMode: "802.11ac",
    security: "WPA2-Enterprise",
    currentSSID: false,
    strongestSSID: null,
  });
});

test("parsing French netsh output", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-interfaces-fr.txt"),
    "utf-8",
  );
  const output = parseNetshInterfaces(netsh_output);
  expect(output).toStrictEqual({
    name: "Wi-Fi",
    ssid: "SSID-1",
    bssid: "fedcba098702",
    rssi: -60,
    signalStrength: 67, // Windows says 80%
    channel: 11,
    band: 2.4, // 2.4GHz since channel is <= 14
    channelWidth: 0, // Windows doesn't provide this info
    txRate: 206,
    phyMode: "802.11ax",
    security: "Ouvrir",
    currentSSID: false,
    strongestSSID: null,
  });
});

test("parsing Spanish netsh output", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-interfaces-es.txt"),
    "utf-8",
  );
  const output = parseNetshInterfaces(netsh_output);
  expect(output).toStrictEqual({
    name: "Wi-Fi",
    ssid: "SSID-1",
    bssid: "fedcba098702",
    rssi: -59,
    signalStrength: 68, // Windows says 81%
    channel: 11,
    band: 2.4, // 2.4GHz since channel is <= 14
    channelWidth: 0, // Windows doesn't provide this info
    txRate: 206,
    phyMode: "802.11ax",
    security: "Abierta",
    currentSSID: false,
    strongestSSID: null,
  });
});
