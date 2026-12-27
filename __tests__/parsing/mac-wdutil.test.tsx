import { expect, test } from "vitest";
import fs from "fs";
import path from "path";
import {
  parseChannel,
  parseWdutilOutput,
} from "../../src/lib/wifiScanner-macos";

// ============================

test("parsing macOS 15 (Sequoia) 5GHz wdutil output", () => {
  const input = fs.readFileSync(
    path.join(__dirname, "../data/macOS15-wdutil-5GHz-en.txt"),
    "utf-8",
  );
  const output = parseWdutilOutput(input);
  expect(output).toStrictEqual({
    bssid: "<redacted>",
    channel: 44,
    channelWidth: 40,
    band: 5,
    phyMode: "11ax",
    rssi: -79,
    noise: -91,
    signalStrength: 35,
    security: "WPA2 Personal",
    ssid: "<redacted>",
    txRate: 103,
  });
});

// ============================

test("parsing macOS 15 (Sequoia) 2.4GHz wdutil output", () => {
  const input = fs.readFileSync(
    path.join(__dirname, "../data/macOS15-wdutil-2.4GHz-en.txt"),
    "utf-8",
  );
  const output = parseWdutilOutput(input);
  expect(output).toStrictEqual({
    bssid: "<redacted>",
    channel: 1,
    channelWidth: 20,
    band: 2.4,
    phyMode: "11ax",
    rssi: -63,
    noise: -97,
    signalStrength: 62,
    security: "None",
    ssid: "<redacted>",
    txRate: 48,
  });
});

// ============================

test("parsing macOS 12 (Catalina) 2.4GHz wdutil output", () => {
  const input = fs.readFileSync(
    path.join(__dirname, "../data/macOS12-wdutil-2.4GHz-en.txt"),
    "utf-8",
  );
  const output = parseWdutilOutput(input);
  expect(output).toStrictEqual({
    bssid: "fedcba098765",
    channel: 1,
    channelWidth: 20,
    band: 2.4,
    phyMode: "11n",
    rssi: -55,
    noise: -98,
    signalStrength: 75,
    security: "None",
    ssid: "SomeSSID-2.4",
    txRate: 145.0,
  });
});

// ============================

test("parsing macOS 12 (Catalina) 5GHz wdutil output", () => {
  const input = fs.readFileSync(
    path.join(__dirname, "../data/macOS12-wdutil-5GHz-en.txt"),
    "utf-8",
  );
  const output = parseWdutilOutput(input);
  expect(output).toStrictEqual({
    bssid: "fedcba098765",
    channel: 144,
    channelWidth: 40,
    band: 5,
    phyMode: "11ac",
    rssi: -61,
    noise: -96,
    signalStrength: 65,
    security: "WPA2 Personal",
    ssid: "SomeSSID-5",
    txRate: 324.0,
  });
});

// ==============================

test("parsing wdutil with no wifi signal", () => {
  const input = fs.readFileSync(
    path.join(__dirname, "../data/mac-wdutil-nosignal-en.txt"),
    "utf-8",
  );
  const output = parseWdutilOutput(input);
  expect(output).toStrictEqual({
    ssid: "None",
    bssid: "none",
    rssi: 0,
    noise: null,
    signalStrength: 0,
    channel: 1,
    band: 2.4, // 5GHz since channel is > 14
    channelWidth: 20, // Windows doesn't provide this info
    txRate: 0,
    phyMode: "None",
    security: "None",
  });
});

test.each([
  ["2g1/20", [2.4, 1, 20]],
  ["5g144/40", [5, 144, 40]],
  ["6g37/160", [6, 37, 160]],
  ["6g5/80", [6, 5, 80]], // not 2.4: the number alone can't tell
  ["5g165 (20 MHz, Active)", [5, 165, 20]],
  ["11 (20 MHz, Active)", [2.4, 11, 20]],
  ["144 (40Mhz, DFS)", [5, 144, 40]],
  ["", [2.4, 0, 0]],
])("wdutil channel %j", (text, expected) => {
  expect(parseChannel(text)).toEqual(expected);
});
