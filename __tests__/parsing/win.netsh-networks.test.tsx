/**
 * Test conversion from `netsh wlan show interfaces mode=bssid`
 * to WifiResults
 */
import { expect, test } from "vitest";
import fs from "fs";
import path from "path";
import { parseNetshNetworks } from "../../src/lib/wifiScanner-windows";
import { WifiResults } from "../../src/lib/types";
// import { initLocalization } from "../../src/lib/localization";

function checkEachItem(item: WifiResults) {
  // console.log(`checkEachItem: ${JSON.stringify(item)}`);
  expect(item.rssi).toBeLessThan(0);
  expect(item.signalStrength).toBeGreaterThanOrEqual(0);
  expect(item.signalStrength).toBeLessThanOrEqual(100);
  expect(item.channelWidth).toBeGreaterThanOrEqual(0);
  expect(item.ssid).toContain("SSID-");
}

// ========= English Win11 'netsh wlan show networks mode=bssid' ===============

test("Parsing English Win11 'netsh ... networks'", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-networks-en.txt"),
    "utf-8",
  );
  const results = parseNetshNetworks(netsh_output);

  // console.log(`Test routine shows: ${JSON.stringify(results, null, 2)}`);

  expect(results.length).toEqual(8);

  expect(results[0]).toStrictEqual({
    ssid: "SSID-1",
    bssid: "fedcba098703",
    channel: 6,
    phyMode: "802.11n",
    security: "Open",
    rssi: -56,
    signalStrength: 73, // Windows says 88%
    band: 2.4,
    txRate: 0, // candidates don't give txRate
    channelWidth: 0,
    currentSSID: false,
    strongestSSID: null,
  });

  results.forEach(checkEachItem);
});

// ========= English Win11 'netsh wlan show networks' with blank SSID ===============

test("Parsing English Win11 'netsh ... networks'-Blank SSID", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-networks-blank-ssid-en.txt"),
    "utf-8",
  );
  const results = parseNetshNetworks(netsh_output);

  // console.log(`Test routine shows: ${JSON.stringify(results, null, 2)}`);

  expect(results.length).toEqual(14);

  expect(results[0]).toStrictEqual({
    ssid: "SSID-2",
    bssid: "fedcba098703",
    channel: 11,
    phyMode: "802.11ax",
    security: "Open",
    rssi: -59,
    signalStrength: 68, // Windows says 81%
    band: 2.4,
    txRate: 0, // candidates don't give txRate
    channelWidth: 0,
    currentSSID: false,
    strongestSSID: null,
  });

  results.forEach(checkEachItem);
});

// ========= French Win11 'netsh wlan show networks mode=bssid' ===============

test("Parsing French Win11 'netsh ... networks'", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-networks-fr.txt"),
    "utf-8",
  );
  const results = parseNetshNetworks(netsh_output);

  // console.log(`Test routine shows: ${JSON.stringify(results, null, 2)}`);

  expect(results.length).toEqual(8);

  expect(results[0]).toStrictEqual({
    ssid: "SSID-3",
    bssid: "fedcba098707",
    channel: 1,
    phyMode: "802.11ax",
    security: "Ouvrir",
    rssi: -59,
    signalStrength: 68, // Windows says 81%
    band: 2.4,
    txRate: 0, // candidates don't give txRate
    channelWidth: 0,
    currentSSID: false,
    strongestSSID: null,
  });

  results.forEach(checkEachItem);
});

// ========= German Win11 'netsh wlan show networks mode=bssid' ===============

test("Parsing German Win11 'netsh ... networks'", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-networks-de.txt"),
    "utf-8",
  );
  const results = parseNetshNetworks(netsh_output);

  // console.log(`Test routine shows: ${JSON.stringify(results, null, 2)}`);

  expect(results.length).toEqual(9);

  expect(results.find((r) => r.ssid === "SSID-4")).toStrictEqual({
    ssid: "SSID-4",
    bssid: "fedcba098706",
    channel: 6,
    phyMode: "802.11n",
    security: "Offen",
    rssi: -56,
    signalStrength: 73, // Windows says 88%
    band: 2.4,
    txRate: 0, // candidates don't give txRate
    channelWidth: 0,
    currentSSID: false,
    strongestSSID: null,
  });

  results.forEach(checkEachItem);
});

// ========= Italian Win11 'netsh wlan show networks mode=bssid' ===============

test("Parsing Italian Win11 'netsh ... networks'", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-networks-it.txt"),
    "utf-8",
  );
  const results = parseNetshNetworks(netsh_output);

  // console.log(`Test routine shows: ${JSON.stringify(results, null, 2)}`);

  expect(results.length).toEqual(10);

  expect(results[0]).toStrictEqual({
    ssid: "SSID-6",
    bssid: "fedcba098709",
    channel: 6,
    phyMode: "802.11n",
    security: "Aperta",
    rssi: -54,
    signalStrength: 77, // Windows says 92%
    band: 2.4,
    txRate: 0, // candidates don't give txRate
    channelWidth: 0,
    currentSSID: false,
    strongestSSID: null,
  });

  results.forEach(checkEachItem);
});

// ========= Spanish Win11 'netsh wlan show networks mode=bssid' ===============

test("Parsing Spanish Win11 'netsh ... networks'", () => {
  const netsh_output = fs.readFileSync(
    path.join(__dirname, "../data/win-netsh-networks-es.txt"),
    "utf-8",
  );
  const results = parseNetshNetworks(netsh_output);

  // console.log(`Test routine shows: ${JSON.stringify(results, null, 2)}`);

  expect(results.length).toEqual(7);

  expect(results[0]).toStrictEqual({
    ssid: "SSID-3",
    bssid: "fedcba098706",
    channel: 6,
    phyMode: "802.11n",
    security: "Abierta",
    rssi: -55,
    signalStrength: 75, // Windows says 90%
    band: 2.4,
    txRate: 0, // candidates don't give txRate
    channelWidth: 0,
    currentSSID: false,
    strongestSSID: null,
  });

  results.forEach(checkEachItem);
});
