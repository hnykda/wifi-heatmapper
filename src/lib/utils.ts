/**
 * A collection of helper functions that may be called either by client
 * or server code.
 */

import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  IperfTestProperty,
  testTypes,
  HeatmapProperty,
  MeasurementTestType,
  WifiResults,
  IperfResults,
} from "./types";
import { LocalizerMap } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Sanitize filename to prevent directory traversal and filesystem issues.
 * Replaces any character that isn't alphanumeric, dot, underscore, or hyphen.
 */
export function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export const rssiToPercentage = (rssi: number): number => {
  if (rssi == 0) return 0;
  if (rssi <= -100) return 0;
  if (rssi >= -40) return 100;
  return Math.round(((rssi + 100) / 60) * 100);
};

export const percentageToRssi = (percentage: number): number => {
  return Math.round(-100 + (percentage / 100) * 60);
};

/**
 * Windows' signal quality (netsh, WLAN API) as dBm. It has its own scale:
 * 0% is -100 dBm and 100% is -50 dBm (WLAN_ASSOCIATION_ATTRIBUTES), so it
 * must never be used as the app's percentage.
 */
export const windowsQualityToRssi = (quality: number): number =>
  Math.round(-100 + quality / 2);

/**
 * toMbps - convert a number to a "Mbps" value - two significant digits
 * @param the value (in bits/second) to convert
 * @returns String in format "123.45" (no units)
 */
/**
 * averageRssi - the RSSI to store for a measurement: the average of the dBm
 * readings taken during it. Every backend reports an RSSI (netsh only a
 * percentage, which it converts). Falls back to converting the average
 * percentage if any reading has no RSSI (0).
 * @param rssis - dBm readings
 * @param strength - the average signal strength (%)
 */
export const averageRssi = (rssis: number[], strength: number): number => {
  if (rssis.length === 0 || rssis.some((r) => !r)) {
    return percentageToRssi(strength);
  }
  return Math.round(rssis.reduce((a, b) => a + b, 0) / rssis.length);
};

/** A usable noise reading in dBm: a finite negative number, else null. */
export const validNoise = (noise: number | null | undefined): number | null =>
  typeof noise === "number" && Number.isFinite(noise) && noise < 0
    ? noise
    : null;

/**
 * averageNoise - the noise floor to store for a measurement: the average of
 * the readings that have one. null if none did (Windows, some Linux drivers).
 * @param noises - dBm readings, null/undefined when the OS gave none
 */
export const averageNoise = (
  noises: (number | null | undefined)[],
): number | null => {
  const valid = noises.map(validNoise).filter((n): n is number => n !== null);
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
};

/**
 * snrOf - signal-to-noise ratio in dB (RSSI - noise), or null when either
 * is unknown. An RSSI of 0 means "no reading".
 */
export const snrOf = (
  wifi: Pick<WifiResults, "rssi" | "noise"> | null | undefined,
): number | null => {
  if (!wifi) return null;
  const noise = validNoise(wifi.noise);
  if (noise === null || !wifi.rssi || !Number.isFinite(wifi.rssi)) return null;
  return wifi.rssi - noise;
};

/**
 * isNoSignal - a spot saved as "no signal": 0% and no RSSI. The RSSI stays
 * 0, which means "no reading" everywhere, so nothing averages, subtracts or
 * exports a dBm value nobody measured.
 */
export const isNoSignal = (
  wifi: Pick<WifiResults, "rssi" | "signalStrength">,
): boolean => wifi.signalStrength === 0 && wifi.rssi === 0;

export const toMbps = (value: number): string => {
  return `${(value / 1000000).toFixed(2)}`;
};

/**
 * format the parameter according to its "natural type" as a string
 *  signalStrength: add "dBm" or "%" as required
 *  snr: xx dB
 *  throughput: xxx.xx Mbps (two decimal places)
 *  jitter: xxxx ms (four significant digits)
 *  packet loss: x.x% (two decimals below 1%)
 *  other numbers: just their value as a string

 * @param value
 * @param metric
 * @param testType
 * @param showSignalStrengthAsPercentage
 * @returns
 */
export const metricFormatter = (
  value: number,
  metric: MeasurementTestType,
  testType?: HeatmapProperty,
  showSignalStrengthAsPercentage?: boolean,
): string => {
  if (metric === testTypes.snr || testType === "snr") {
    return `${Math.round(value)} dB`;
  }
  if (metric === testTypes.signalStrength) {
    return showSignalStrengthAsPercentage
      ? `${Math.round(value)}%`
      : `${Math.round(value)} dBm`;
  }
  if (testType === "bitsPerSecond") {
    return `${toMbps(value)} Mbps`;
  }
  if (testType === "jitterMs") {
    return `${value.toFixed(4)} ms`;
  }
  if (testType === "packetLoss") {
    return `${Number(value.toFixed(value < 1 ? 2 : 1))}%`;
  }
  if (testType === "retransmits") {
    return Math.round(value).toString();
  }
  return value.toFixed(2);
};

/**
 * delay a given number of milliseconds
 * @param ms:number - number of milliseconds to delay
 * @returns Promise<void>
 */
export async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const getDefaultWifiResults = (): WifiResults => {
  return {
    ssid: "",
    bssid: "",
    rssi: 0,
    signalStrength: 0,
    channel: 0,
    band: 0, // frequency band will be either 2.4 or 5 (GHz)
    channelWidth: 0,
    txRate: 0,
    phyMode: "",
    security: "",
    currentSSID: false, // true if this is the SSID actually in useact
    strongestSSID: null, // WifiResults for the strongest SSID in neighborhood
  };
};

/**
 * formatMacAddress() - add punctuation: convert "0123456789ab" to "01-23-45-67-89-AB"
 * @param macAddress
 * @returns formatted string
 */
export const formatMacAddress = (macAddress: string) => {
  if (macAddress.includes("redacted")) {
    return macAddress;
  }
  return macAddress.replace(/../g, "$&-").toUpperCase().slice(0, -1);
};

/**
 * normalizeMacAddress - remove punctuation ("-", ":") from MAC address
 * @param macAddress
 * @returns
 */
export const normalizeMacAddress = (macAddress: string): string => {
  return macAddress.replace(/[:-]/g, "").toLowerCase();
};

/**
 * isValidMacAddress - return true if it's a valid MAC address
 * @param macAddress
 * @returns
 */
export const isValidMacAddress = (macAddress: string): boolean => {
  const cleanedMacAddress = normalizeMacAddress(macAddress);
  if (cleanedMacAddress === "000000000000") {
    // sometimes returned by ioreg, for example
    return false;
  }
  return /^[0-9a-f]{12}$/.test(cleanedMacAddress);
};
/**
 * The share of a fixed-rate (UDP) test's packets that got lost, in percent
 * of those sent; null when the test gave no counts. packetsReceived is what
 * arrived, without the lost ones (since schema version 3).
 */
export function packetLossPercent(
  test: Pick<IperfTestProperty, "lostPackets" | "packetsReceived">,
): number | null {
  const { lostPackets: lost, packetsReceived: received } = test;
  if (typeof lost !== "number" || typeof received !== "number") return null;
  const sent = lost + received;
  return lost >= 0 && received >= 0 && sent > 0 ? (lost / sent) * 100 : null;
}

/** UDP packets that arrived; null if iperf3 gave no count. */
function arrivedPackets(
  totals: { packets?: number; lost_packets?: number } | undefined,
): number | null {
  if (typeof totals?.packets !== "number") return null;
  return Math.max(0, totals.packets - (totals.lost_packets ?? 0));
}

/**
 * The UDP rate that arrived, from the rate sent and the packet counts
 * (`packets` includes the lost ones).
 */
export function arrivedBitsPerSecond<T extends number | undefined>(
  sentBitsPerSecond: T,
  packets: number | null | undefined,
  lostPackets: number | null | undefined,
): T | number {
  if (typeof sentBitsPerSecond !== "number" || !packets || !lostPackets) {
    return sentBitsPerSecond;
  }
  return sentBitsPerSecond * Math.max(0, 1 - lostPackets / packets);
}

/**
 * The iperfRunner code receives a JSON object of all the test results.
 * This function extracts the interesting values and returns
 * an IperfTestProperty containing those results.
 *
 * @param result - JSON object of the iperf test results
 * @param isUdp - flag whether it's a TCP or UDP test
 * @returns IperfTestProperty
 */
export function extractIperfResults(
  result: {
    end: {
      sum_received?: {
        bits_per_second: number;
        lost_packets?: number;
        packets?: number; // UDP; lost ones included
      };
      sum_sent?: { retransmits?: number };
      sum?: {
        bits_per_second?: number;
        jitter_ms?: number;
        lost_packets?: number;
        packets?: number;
        lost_percent?: number;
        retransmits?: number;
      };
      streams?: Array<{
        udp?: {
          jitter_ms?: number;
          lost_packets?: number;
          packets?: number;
        };
      }>;
    };
    version?: string;
  },
  isUdp: boolean,
): IperfTestProperty {
  const end = result.end;

  // Check if we're dealing with newer iPerf (Mac - v3.17+) or older iPerf (Ubuntu - v3.9)
  // Newer versions have sum_received and sum_sent, older versions only have sum
  const isNewVersion = !!end.sum_received;

  /**
   * In newer versions (Mac):
   * - TCP: sum_received contains download/upload bps, sum_sent contains retransmits
   * - UDP: sum_received contains what arrived (~51 Mbps),
   *        sum contains what was sent (~948 Mbps)
   *
   * In older versions (Ubuntu):
   * - TCP: sum contains both bps and retransmits
   * - UDP: sum contains all metrics (bps, jitter, packet loss)
   */

  // What arrived. For UDP, `sum` counts what was sent, lost packets included,
  // so without sum_received the lost share is taken off.
  const bitsPerSecond = isNewVersion
    ? end.sum_received!.bits_per_second
    : isUdp
      ? arrivedBitsPerSecond(
          end.sum?.bits_per_second,
          end.sum?.packets,
          end.sum?.lost_packets,
        )
      : end.sum?.bits_per_second;

  // 0 is a result (nothing got through: a dead spot); missing is not
  if (typeof bitsPerSecond !== "number" || !Number.isFinite(bitsPerSecond)) {
    throw new Error(
      "No bits per second found in iperf results. This is fatal.",
    );
  }

  // `packets` includes the lost ones
  const udpTotals = end.sum_received ?? end.sum;

  const retransmits = isNewVersion
    ? end.sum_sent?.retransmits || 0
    : end.sum?.retransmits || 0;

  return {
    bitsPerSecond,
    retransmits,

    // UDP metrics - only relevant for UDP tests
    // These fields will be null for TCP tests (0 lost packets is a value)
    jitterMs: isUdp ? (end.sum?.jitter_ms ?? null) : null,
    lostPackets: isUdp ? (end.sum?.lost_packets ?? null) : null,
    packetsReceived: isUdp ? arrivedPackets(udpTotals) : null,
    signalStrength: 0,
  };
}

/**
 * bySignalStrength() - takes the signalStrength from two WifiResults and gives their ordering
 * @param a
 * @param b
 * @returns
 */
// sort by the signalStrength value (may be null)
export function bySignalStrength(a: any, b: any): number {
  const signalA = a.signalStrength;
  const signalB = b.signalStrength;

  if (signalA === null && signalB === null) return 0;
  if (signalA === null) return 1; // move A to end
  if (signalB === null) return -1; // move B to end

  // Descending: stronger (less negative) signal first
  return signalB - signalA;
}

/**
 * splitLine - split a line from command output into the label and value
 * Look up the label in the (optional) localization table to get the "real" label
 * Remove digits and whitespace from a label containing SSID or BSSID
 * Remove '"' from returned value
 * @param line - a "label" separated by a ":" followed by a value
 * @returns array of strings: [label, key, value] may be ["", "",""] if no ":"
 */
export function splitLine(line: string, localizer: LocalizerMap): string[] {
  const pos = line.indexOf(":");
  if (pos == -1) return ["", "", ""]; // no ":"? return empty values
  let label = line.slice(0, pos).trim(); // the (trimmed) label up to the ":"
  const val = line
    .slice(pos + 1)
    .trim()
    .replace(/"/g, ""); // use the rest of the line trimming '"' and whitespace

  // remove trailing digits from BSSID or SSID line
  label = label.replace(/^(B?SSID)\s*\d*\s*$/, "$1");

  // localize the label to produce the key
  let key = label;
  if (localizer) {
    key = localizer[label];
    if (!key) key = "";
  }
  return [label, key, val];
}

/**
 * channelToBand - convert channel (number) to the band (number)
 * @param channel
 * @returns 2.4 or 5 (as number)
 */
export function channelToBand(channel: number): number {
  return channel <= 14 ? 2.4 : 5;
}

/** A point's speed tests before any has run: all null (not measured). */
export function getDefaultIperfResults(): IperfResults {
  return {
    tcpDownload: null,
    tcpUpload: null,
    udpDownload: null,
    udpUpload: null,
  };
}

/** A speed test that ran, with the values iperf3 gave (the rest unknown). */
export function iperfTestResult(
  bitsPerSecond: number,
  values: Partial<Omit<IperfTestProperty, "bitsPerSecond">> = {},
): IperfTestProperty {
  return {
    bitsPerSecond,
    retransmits: 0,
    jitterMs: null,
    lostPackets: null,
    packetsReceived: null,
    signalStrength: 0,
    ...values,
  };
}
