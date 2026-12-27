/**
 * What the heat maps say: colours that mean the same on every map (speed on
 * one scale, low loss is green), "What this shows" in words, and the choices
 * that stay while other tabs are open.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { gotoTab, readSurvey, uploadFloorplan } from "./helpers";

type Spot = {
  label: string;
  signal: number;
  mbps: number;
  lost?: number;
  nearby?: unknown[];
};

const wifi = (signal: number) => ({
  ssid: "Home",
  bssid: "aabbccddee01",
  rssi: Math.round(-100 + signal * 0.6),
  signalStrength: signal,
  channel: 36,
  band: 5,
});

const X = [150, 400, 650];

/** A survey with these spots in a row (800 x 500), opened on Heat maps. */
async function openSurvey(page: Page, spots: Spot[], extra = {}) {
  const name = await uploadFloorplan(page);
  const survey = await readSurvey(page, name);
  const response = await page.request.post("/api/settings", {
    data: {
      ...survey,
      ...extra,
      dimensions: { width: 800, height: 500 },
      radiusDivider: 100,
      // solid colours, so a pixel tells which one it is
      minOpacity: 1,
      maxOpacity: 1,
      surveyPoints: spots.map((s, i) => ({
        id: `Point_${i + 1}`,
        label: s.label,
        x: X[i % 3],
        y: 250,
        timestamp: 1_790_000_000_000,
        isEnabled: true,
        wifiData: wifi(s.signal),
        ...(s.nearby ? { nearby: s.nearby } : {}),
        iperfData: {
          tcpDownload: { bitsPerSecond: s.mbps * 1e6, retransmits: 0 },
          tcpUpload: null,
          udpDownload:
            s.lost === undefined
              ? null
              : {
                  bitsPerSecond: 50e6,
                  jitterMs: 1,
                  lostPackets: s.lost,
                  packetsReceived: 1000 - s.lost,
                },
          udpUpload: null,
        },
      })),
    },
  });
  expect(response.ok()).toBe(true);
  await page.reload();
  await gotoTab(page, "settings");
  await page.getByTestId("floorplan-picker").click();
  await page.getByRole("menuitem", { name }).click();
  await expect(page.getByTestId("summary-floorplan")).toContainText(name);
  await gotoTab(page, "heatmaps");
  return name;
}

/** "red", "yellow" or "green" at each spot of a map. */
async function coloursOf(page: Page, map: string) {
  const image = page.getByTestId(`heatmap-${map}`).locator("img");
  await expect(image).toBeVisible({ timeout: 30_000 });
  return image.evaluate(async (element, xs) => {
    const img = element as HTMLImageElement;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return xs.map((x) => {
      // 16: the margin around the floor plan at this size
      const [r, g] = ctx.getImageData(16 + x, 16 + 250, 1, 1).data;
      return Math.abs(r - g) < 25 ? "yellow" : r > g ? "red" : "green";
    });
  }, X);
}

test("speed colours don't depend on the best spot; low loss is green", async ({
  page,
}) => {
  await openSurvey(page, [
    { label: "Desk", signal: 90, mbps: 850, lost: 0 },
    { label: "Sofa", signal: 80, mbps: 60, lost: 15 },
    { label: "Bed", signal: 70, mbps: 10, lost: 500 },
  ]);
  await page.getByLabel("Download speed", { exact: true }).click();
  expect(await coloursOf(page, "tcpDownload-bitsPerSecond")).toEqual([
    "green",
    "green",
    "yellow",
  ]);

  await page.getByLabel("Fixed-rate download (UDP)", { exact: true }).click();
  await expect(page.getByLabel("Packets received")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Lost packets (%)" }).click();
  const lost = "udpDownload-packetLoss";
  expect(await coloursOf(page, lost)).toEqual(["green", "green", "red"]);

  // the same way round on a fixed scale, which ends at 100%
  await page.getByTestId("colour-scales-toggle").click();
  const scale = page.getByTestId(`scale-${lost}`);
  await scale.getByRole("switch").click();
  const label = "Fixed-rate download (UDP): lost packets (%)";
  await expect(scale.getByLabel(`${label} upper value`)).toHaveValue("5");
  await scale.getByLabel(`${label} upper value`).fill("101");
  await expect(scale.getByRole("alert")).toContainText("100 or less");
  await scale.getByLabel(`${label} upper value`).fill("1");
  await expect
    .poll(() => coloursOf(page, lost))
    .toEqual(["green", "red", "red"]);
});

test("a survey's own colours spread over the speed map's range", async ({
  page,
}) => {
  await openSurvey(
    page,
    [
      { label: "Desk", signal: 90, mbps: 800 },
      { label: "Sofa", signal: 80, mbps: 60 },
      { label: "Bed", signal: 70, mbps: 10 },
    ],
    { gradient: { 0: "rgba(255, 0, 0, 0.6)", 1: "rgba(0, 255, 0, 0.6)" } },
  );
  await page.getByLabel("Download speed", { exact: true }).click();
  expect(await coloursOf(page, "tcpDownload-bitsPerSecond")).toEqual([
    "green",
    "red",
    "red",
  ]);
  await page.getByTestId("colour-scales-toggle").click();
  await expect(
    page.getByTestId("scale-tcpDownload-bitsPerSecond"),
  ).toContainText("0 to this map's maximum");
});

test("What this shows names weak, held back and slow spots", async ({
  page,
}) => {
  const heard = (bssid: string, rssi: number) => ({
    ssid: "Home",
    bssid,
    rssi,
    signalStrength: 50,
    channel: 36,
    band: 5,
    channelWidth: 80,
  });
  await openSurvey(page, [
    { label: "Desk", signal: 90, mbps: 8 },
    { label: "WC", signal: 20, mbps: 5 },
    {
      label: "Attic",
      signal: 45,
      mbps: 40,
      nearby: [heard("aabbccddee01", -73), heard("112233445501", -50)],
    },
  ]);
  const findings = page.getByTestId("survey-findings");
  await expect(findings.locator("p")).toHaveText([
    "1 of 3 spots is weak: WC.",
    "At 1 of 1 spot the computer stayed on a clearly weaker access point than another one it could hear: Attic.",
    "1 of 3 spots is slow (download under 25 Mbps) despite a good signal: Desk.",
  ]);
  await expect(findings.getByRole("link")).toHaveAttribute(
    "href",
    "https://wifi-heatmapper.danielalder.cz/docs/getting-started#weak-or-slow-spots",
  );
});

test("What this shows: one line when all is well, nothing for two spots", async ({
  page,
}) => {
  const good = { signal: 80, mbps: 300 };
  await openSurvey(page, [
    { label: "A", ...good },
    { label: "B", ...good },
    { label: "C", ...good },
  ]);
  const findings = page.getByTestId("survey-findings");
  await expect(findings.locator("p")).toHaveText([
    "No weak spots: the signal is usable at all 3 spots.",
  ]);
  await expect(findings.getByRole("link")).toHaveCount(0);

  await gotoTab(page, "points");
  await page.getByTestId("points-row").first().getByRole("switch").click();
  await gotoTab(page, "heatmaps");
  await expect(page.getByTestId("heatmap-signalStrength")).toBeVisible();
  await expect(findings).toHaveCount(0);
});

test("the choices stay per survey while the page is open", async ({ page }) => {
  const spots = ["A", "B", "C"].map((label) => ({
    label,
    signal: 80,
    mbps: 300,
    lost: 0,
  }));
  const name = await openSurvey(page, spots);
  const signal = page.getByLabel("Signal strength", { exact: true });
  const speed = page.getByLabel("Download speed", { exact: true });
  const legend = page.getByRole("switch", { name: /Signal legend/ });
  await speed.click();
  await page
    .getByRole("checkbox", { name: "Resent data (retransmits)" })
    .click();
  await legend.click();

  await gotoTab(page, "points");
  await gotoTab(page, "heatmaps");
  await expect(speed).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Resent data (retransmits)" }),
  ).toBeChecked();
  await expect(legend).not.toBeChecked();
  await expect(
    page.getByTestId("heatmap-tcpDownload-retransmits"),
  ).toBeVisible();

  // another survey has its own
  await uploadFloorplan(page);
  await gotoTab(page, "heatmaps");
  await expect(signal).toBeChecked();
  await expect(legend).toBeChecked();

  // uploadFloorplan() goes to /#settings without a reload
  await page.getByTestId("floorplan-picker").click();
  await page.getByRole("menuitem", { name }).click();
  await expect(speed).toBeChecked();
  await expect(legend).not.toBeChecked();

  // in memory only
  await page.reload();
  await page.getByTestId("floorplan-picker").click();
  await page.getByRole("menuitem", { name }).click();
  await expect(speed).not.toBeChecked();
});
