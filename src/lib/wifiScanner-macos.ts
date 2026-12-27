import {
  PartialHeatmapSettings,
  WifiResults,
  WifiScanResults,
  WifiActions,
} from "./types";
import {
  checkSudoPassword,
  runWithSudo,
  SUDO_PASSWORD_INVALID,
  sudoPasswordMissing,
} from "./sudo";
import { execAsync } from "./server-utils";
import {
  rssiToPercentage,
  isValidMacAddress,
  normalizeMacAddress,
  channelToBand,
  getDefaultWifiResults,
  validNoise,
} from "./utils";
import { getLogger } from "./logger";
import { recordWifiMethod, WIFI_METHOD } from "./diagnostics-state";
import { findMacosHelper, runMacosHelper } from "./macos-helper";
import { parseHelperInfo, parseHelperScan } from "./macos-helper-parse";
import {
  failedReading,
  NotConnectedError,
  WifiOffError,
} from "./not-connected";
const logger = getLogger("wifi-macOS");

/** Logged once per server run when SSID/BSSID are hidden. */
const LOCATION_HINT =
  'macOS hides the network name and access point until you allow Location for "WiFi Heatmapper Helper" (Settings tab, or System Settings > Privacy & Security > Location Services).';

export class MacOSWifiActions implements WifiActions {
  currentSSIDName: string = ""; // name of the current SSID
  // true when the CoreWLAN helper answered the last preflight: no sudo needed
  useHelper: boolean = false;
  private warnedAboutLocation = false;

  /**
   * tryHelper() - is the native helper (native/macos-wifi-helper) built and
   * working? It reads the signal without sudo. Falls back to wdutil if not.
   */
  private async tryHelper(): Promise<boolean> {
    if (!findMacosHelper()) {
      this.useHelper = false;
      return false;
    }
    try {
      const info = parseHelperInfo(await runMacosHelper("info"));
      this.useHelper = true;
      if (!info.locationAuthorized && !this.warnedAboutLocation) {
        logger.warn(LOCATION_HINT);
        this.warnedAboutLocation = true;
      }
      return true;
    } catch (err) {
      logger.warn(`Wi-Fi helper failed, falling back to wdutil + sudo: ${err}`);
      this.useHelper = false;
      return false;
    }
  }

  /**
   * preflightSettings - check whether the Wi-Fi can be read
   * (the speed test is checked separately, in speed-test.ts)
   * Tests:
   *   * sudoerPassword - non-empty and correct
   *     (skipped when the native Wi-Fi helper works: it needs no sudo)
   *
   * @param settings
   * @returns empty array of SSIDs, plus "" or error string
   */
  async preflightSettings(
    settings: PartialHeatmapSettings,
  ): Promise<WifiScanResults> {
    const response: WifiScanResults = {
      SSIDs: [],
      reason: "",
    };

    let reason: string = "";
    // The speed test (iperf3 installed, server address, duration) is
    // checked for every OS in speed-test.ts; this only covers Wi-Fi.

    // the native helper reads Wi-Fi without sudo
    if (await this.tryHelper()) {
      // nothing more to check
    }

    // without it, wdutil needs a sudo password
    else if (!settings.sudoerPassword || settings.sudoerPassword == "") {
      reason = sudoPasswordMissing(
        Boolean(process.env.WIFI_HEATMAPPER_RESOURCES_DIR),
      );
    }

    // check that the sudo password is actually correct
    // (once per password value, see sudo.ts)
    else {
      if (!(await checkSudoPassword(settings.sudoerPassword))) {
        reason = SUDO_PASSWORD_INVALID;
      }
    }

    // fill in the reason and return it
    response.reason = reason;
    return response;
  }

  /**
   * scanWifi() - return an array of available wifi SSIDs plus a reason string
   * These are sorted by the strongest RSSI
   */
  async scanWifi(
    _settings: PartialHeatmapSettings,
    { fresh = false }: { fresh?: boolean } = {},
  ): Promise<WifiScanResults> {
    const response: WifiScanResults = {
      SSIDs: [],
      reason: "",
    };

    // A fresh scan (~5 s) for a survey that scans all access points. Only
    // CoreWLAN, through the helper, can scan; wdutil can't.
    if (fresh) {
      if (!this.useHelper && !(await this.tryHelper())) {
        response.reason =
          "Scanning access points on macOS needs the Wi-Fi helper (it comes with the desktop app).";
        return response;
      }
      try {
        const scan = parseHelperScan(await runMacosHelper("scan"));
        response.SSIDs = scan.networks;
      } catch (err) {
        response.reason = `Cannot scan for access points: ${err instanceof Error ? err.message : String(err)}`;
      }
      return response;
    }

    // The helper's last scan results are instant (a fresh scan takes ~5 s
    // and would disturb the throughput test).
    if (this.useHelper) {
      try {
        const scan = parseHelperScan(
          await runMacosHelper("scan", ["--cached"]),
        );
        response.SSIDs = scan.networks;
        const current = scan.networks.find((n) => n.currentSSID);
        if (current?.ssid) this.currentSSIDName = current.ssid;
        return response;
      } catch (err) {
        logger.warn(`Wi-Fi helper scan failed: ${err}`);
      }
    }

    // macOS 26 returns "<redacted>" both for SSID and BSSID
    // There is no longer a reason to call system_profiler
    // (which takes several seconds) when it doesn't
    // produce any information not available from `wdutil`
    //
    // Therefore: Just create a default result,
    // set ssid to <redacted> and mark it as the currentSSID
    const netInfo = getDefaultWifiResults();
    netInfo.ssid = "<redacted>";
    netInfo.currentSSID = true;
    response.SSIDs.push(netInfo);
    return response;
  }

  /**
   * getWifi - return the WifiResults for the currently-associated SSID
   * @param settings
   * @returns
   */
  async getWifi(settings: PartialHeatmapSettings): Promise<WifiScanResults> {
    const response: WifiScanResults = {
      SSIDs: [],
      reason: "",
    };
    if (this.useHelper) {
      try {
        const info = parseHelperInfo(await runMacosHelper("info"));
        if (!info.associated) {
          return failedReading(
            info.powerOn ? new NotConnectedError() : new WifiOffError(),
          );
        }
        response.SSIDs.push(info.wifi);
        recordWifiMethod(WIFI_METHOD.macosHelper);
        return response;
      } catch (err) {
        logger.warn(`Wi-Fi helper failed: ${err}`);
        if (!settings.sudoerPassword) {
          response.reason = `Can't getWifi: ${err}`;
          return response;
        }
        // fall through to wdutil, which works with the sudo password
      }
    }
    try {
      const netInfo: WifiResults = await getWdutilResults(settings);
      recordWifiMethod(
        WIFI_METHOD.wdutil,
        findMacosHelper()
          ? "the Wi-Fi helper is built but did not answer"
          : "the Wi-Fi helper is not built",
      );
      // if the returned SSID contains "redacted" use the "global SSID"
      if (netInfo.ssid.includes("redacted")) {
        netInfo.ssid = this.currentSSIDName; // patch up the SSID
      }
      response.SSIDs.push(netInfo);
    } catch (err) {
      return failedReading(err, "Can't getWifi: ");
    }
    return response;
  }
}
/**
 * END OF MacOSWifiActions - the remainder is a set of helper functions
 */

/**
 * getWdutilResults() call `wdutil` to get the signal strength, etc.
 * This code simply parses the response, returning all the values it finds
 * (txRate may not be available right away, so the caller may re-try)
 * @param settings - the full set of settings, including sudoerPassword
 * @returns a WiFiResults description to be added to the surveyPoints
 */
async function getWdutilResults(
  settings: PartialHeatmapSettings,
): Promise<WifiResults> {
  // Issue the OS command
  // the password goes to sudo on stdin
  const wdutilOutput = await runWithSudo(settings.sudoerPassword, [
    "wdutil",
    "info",
  ]);
  const unavailable = wdutilNoConnection(wdutilOutput.stdout);
  if (unavailable) throw unavailable;
  // parse that command into wdutilNetworkInfo
  const wdutilNetworkInfo = parseWdutilOutput(wdutilOutput.stdout);
  // logger.trace("WDUTIL output:", wdutilNetworkInfo);

  if (!isValidMacAddress(wdutilNetworkInfo.ssid)) {
    // logger.trace("Invalid SSID, getting it from ioreg");
    const ssidOutput = await getIoregSsid();
    if (isValidMacAddress(ssidOutput)) {
      wdutilNetworkInfo.ssid = ssidOutput;
    }
  }

  if (!isValidMacAddress(wdutilNetworkInfo.bssid)) {
    // logger.trace("Invalid BSSID, getting it from ioreg");
    const bssidOutput = await getIoregBssid();
    if (isValidMacAddress(bssidOutput)) {
      wdutilNetworkInfo.bssid = bssidOutput;
    }
  }

  logger.trace("Final WiFi data:", wdutilNetworkInfo);
  return wdutilNetworkInfo;
}

/**
 * parse `ioreg` commands (used if "wdutil" doesn't work)
 * @returns
 */
const getIoregSsid = async (): Promise<string> => {
  const { stdout } = await execAsync("ioreg", ["-l", "-n", "AirPortDriver"]);
  return parseIoregSsid(stdout);
};

const getIoregBssid = async (): Promise<string> => {
  const { stdout } = await execAsync("ioreg", ["-l"]);
  return parseIoregBssid(stdout);
};

/** The SSID in `ioreg -l -n AirPortDriver` output (spaces as "_"). */
export function parseIoregSsid(output: string): string {
  const m = /"IO80211SSID" = "(.*)"/.exec(output);
  return m ? m[1].replace(/ /g, "_") : "";
}

/** The BSSID in `ioreg -l` output, without the <>. */
export function parseIoregBssid(output: string): string {
  const line = output.split("\n").find((l) => l.includes("IO80211BSSID"));
  const value = line?.split(" = ")[1] ?? "";
  return value.replace(/[<>]/g, "").trim();
}

/**
 * parseChannel() from the `wdutil info` output
 * macos 15 gives "2g1/20" where the channel is "1"
 * macos 15 gives "5g144/40" where the channel is "144"
 * macos 12 gives "11 (20 MHz, Active)" where the channel is "11"
 * macos 12 gives "144 (40Mhz, DFS)" where the channel is "144"
 * @param channelString - see the formats above
 * @returns [ band (2.4 or 5 GHz), channel, channelWidth ]
 */
export const parseChannel = (channelString: string): number[] => {
  // "2g1/20", "5g144/40", "6g37/160" or "5g165 (20 MHz, Active)": the digit
  // before the "g" is the band (6 GHz channel numbers overlap the others)
  const withBand = channelString.match(/^\s*([256])g(\d+)/);
  const channel = parseInt(withBand?.[2] ?? channelString) || 0;
  const width =
    channelString.match(/\/\s*(\d+)/) ?? channelString.match(/(\d+)\s*MHz/i); // "144 (40Mhz, DFS)"
  const channelWidth = width ? parseInt(width[1]) : 0;
  const band = withBand
    ? { "2": 2.4, "5": 5, "6": 6 }[withBand[1]]!
    : channelToBand(channel);
  return [band, channel, channelWidth];
};

/**
 * wdutilNoConnection - why `wdutil info` has no reading: Wi-Fi is switched
 * off, or on without a connection (no BSSID and an RSSI of 0; macOS shows
 * "<redacted>", not "None", for one it hides). Null if there is one.
 */
export function wdutilNoConnection(output: string): Error | null {
  const wifi = (output.split("WIFI")[1] ?? "").split("BLUETOOTH")[0];
  const value = (key: string) =>
    wifi.match(new RegExp(`^\\s*${key}[ \\t]*:(.*)$`, "m"))?.[1].trim();
  if (value("Power")?.startsWith("Off")) return new WifiOffError();
  return value("BSSID") === "None" && value("RSSI") === "0 dBm"
    ? new NotConnectedError()
    : null;
}

/**
 * parseWdutilOutput - parses the output from `wdutil` into a WifiNetwork object
 */
export function parseWdutilOutput(output: string): WifiResults {
  const partialNetworkInfo: Partial<WifiResults> = {};
  const wifiSection = output.split("WIFI")[1].split("BLUETOOTH")[0];
  const lines = wifiSection.split("\n");
  logger.silly("WDUTIL lines:", lines);

  lines.forEach((line) => {
    if (line.includes(":")) {
      const colonIndex = line.indexOf(":");
      const key = line.substring(0, colonIndex).trim();
      const value = line.substring(colonIndex + 1).trim();
      switch (key) {
        case "SSID":
          partialNetworkInfo.ssid = value;
          break;
        case "BSSID":
          partialNetworkInfo.bssid = normalizeMacAddress(value);
          break;
        case "RSSI":
          partialNetworkInfo.rssi = parseInt(value.split(" ")[0]);
          // macOS returns dBm - convert to percentage
          partialNetworkInfo.signalStrength = rssiToPercentage(
            partialNetworkInfo.rssi,
          );
          break;
        case "Noise":
          // "0 dBm" when there is no signal
          partialNetworkInfo.noise = validNoise(parseInt(value.split(" ")[0]));
          break;
        case "Channel": {
          [
            partialNetworkInfo.band,
            partialNetworkInfo.channel,
            partialNetworkInfo.channelWidth,
          ] = parseChannel(value);
          break;
        }
        case "Tx Rate":
          partialNetworkInfo.txRate = parseFloat(value.split(" ")[0]);
          break;
        case "PHY Mode":
          partialNetworkInfo.phyMode = value;
          break;
        case "Security":
          partialNetworkInfo.security = value;
          break;
      }
    }
  });
  if (partialNetworkInfo.txRate != 0) {
    // logger.info(
    //   `RSSI: ${partialNetworkInfo.rssi} txRate: ${partialNetworkInfo.txRate}`,
    // );
  }

  const networkInfo: WifiResults = partialNetworkInfo as WifiResults;
  // logger.info(`Final WiFi data: ${JSON.stringify(networkInfo)}`);
  return networkInfo;
}
