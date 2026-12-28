/**
 * Fixing a survey without starting over: measure a point again in place,
 * save a spot without a connection as "no signal", drag a misplaced point.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { gotoTab, measureAt, readSurvey, uploadFloorplan } from "./helpers";

/** A spot of the floor plan in page coords, as a fraction of its size. */
async function at(page: Page, fx: number, fy: number) {
  const canvas = page.getByTestId("floorplan-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  return { x: box.x + box.width * fx, y: box.y + box.height * fy };
}

async function clickAt(page: Page, fx: number, fy: number) {
  const spot = await at(page, fx, fy);
  await page.mouse.click(spot.x, spot.y);
}

const phase = (page: Page, value: string) =>
  expect(page.getByTestId("measurement-panel")).toHaveAttribute(
    "data-phase",
    value,
    { timeout: 30_000 },
  );

test("measure again replaces a point's reading in place", async ({
  page,
  mock,
}) => {
  await mock.set({ signal: 30 });
  const name = await uploadFloorplan(page);
  await page.getByTestId("scan-nearby").click();
  await readSurvey(page, name, (s) => s.scanNearby === true);
  await gotoTab(page, "floorplan");
  await measureAt(page, 0.3, 0.4);
  const [first] = (await readSurvey(page, name, (s) => !!s.surveyPoints[0]))
    .surveyPoints;
  expect(first.nearby.length).toBeGreaterThan(0);
  await gotoTab(page, "settings");
  await page.getByTestId("scan-nearby").click();
  await readSurvey(page, name, (s) => s.scanNearby === false);
  await gotoTab(page, "floorplan");

  await clickAt(page, 0.3, 0.4);
  const details = page.getByTestId("point-details");
  await expect(details).toContainText("30%");
  const again = details.getByTestId("point-measure-again");

  // cancelled: the old reading stays
  await mock.set({ signal: 90, delayMs: 3000 });
  await again.click();
  await phase(page, "running");
  await expect(again).toBeDisabled();
  await page.getByTestId("measurement-cancel").click();
  await phase(page, "cancelled");
  await expect(again).toBeEnabled();
  expect((await readSurvey(page, name)).surveyPoints).toEqual([first]);

  // failed: the same
  await mock.set({ wifi: "error", delayMs: 50 });
  await again.click();
  await phase(page, "error");
  expect((await readSurvey(page, name)).surveyPoints).toEqual([first]);

  await mock.set({ wifi: "ok" });
  await again.click();
  await phase(page, "done");
  await expect(details).toContainText("90%");
  const survey = await readSurvey(page, name);
  expect(survey.surveyPoints).toHaveLength(1);
  const [point] = survey.surveyPoints;
  expect(point).toMatchObject({ id: first.id, x: first.x, y: first.y });
  expect(point.wifiData.signalStrength).toBe(90);
  expect(point.timestamp).toBeGreaterThan(first.timestamp);
  // measured without a scan this time
  expect(point.nearby).toBeUndefined();
});

test("a spot without a connection can be saved as no signal", async ({
  page,
  mock,
}) => {
  await mock.set({ wifi: "not-connected" });
  const name = await uploadFloorplan(page);
  await gotoTab(page, "floorplan");
  await clickAt(page, 0.3, 0.4);
  await phase(page, "error");
  const save = page.getByTestId("measurement-save-no-signal");
  await save.click();
  await phase(page, "done");
  await expect(page.getByTestId("measurement-panel")).toContainText(
    "No signal",
  );
  const [point] = (await readSurvey(page, name, (s) => !!s.surveyPoints[0]))
    .surveyPoints;
  expect(point.wifiData).toMatchObject({ signalStrength: 0, rssi: 0 });
  expect(point.iperfData.tcpDownload).toBeNull();

  await clickAt(page, 0.3, 0.4);
  const details = page.getByTestId("point-details");
  await expect(details).toContainText("No signal");
  await expect(details).not.toContainText("dBm");

  // measured again with a connection, then again without one: same point
  await mock.set({ wifi: "ok", signal: 60 });
  await details.getByTestId("point-measure-again").click();
  await expect(details).toContainText("60%");
  await mock.set({ wifi: "not-connected" });
  await details.getByTestId("point-measure-again").click();
  await phase(page, "error");
  await expect(details).toContainText("60%");
  await save.click();
  await expect(details).toContainText("No signal");
  const survey = await readSurvey(page, name);
  expect(survey.surveyPoints).toHaveLength(1);
  expect(survey.surveyPoints[0].id).toBe(point.id);

  await gotoTab(page, "points");
  await expect(page.getByRole("cell", { name: "No signal" })).toBeVisible();
});

test("other failures don't offer to save no signal", async ({ page, mock }) => {
  await uploadFloorplan(page);
  await gotoTab(page, "floorplan");
  const panel = page.getByTestId("measurement-panel");
  for (const scenario of [
    { wifi: "error", wifiError: "Wi-Fi is not connected" },
    { wifi: "needs-sudo" },
  ] as const) {
    await mock.set(scenario);
    await clickAt(page, 0.3, 0.4);
    await phase(page, "error");
    await expect(page.getByTestId("measurement-save-no-signal")).toHaveCount(0);
    await panel.getByRole("button", { name: "Dismiss" }).click();
  }
});

test("a point can be dragged with its details closed or open", async ({
  page,
  mock,
}) => {
  await mock.set({ signal: 50 });
  const name = await uploadFloorplan(page);
  await gotoTab(page, "floorplan");
  await measureAt(page, 0.3, 0.4);
  const read = async () => (await readSurvey(page, name)).surveyPoints;
  await readSurvey(page, name, (s) => s.surveyPoints.length === 1);
  const [before] = await read();
  const patches: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PATCH") patches.push(r.url());
  });
  const drag = async (from: [number, number], to: [number, number]) => {
    const a = await at(page, ...from);
    const b = await at(page, ...to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.mouse.up();
  };

  // details closed: it moves, with one save; that doesn't open them, and
  // nothing is measured
  const details = page.getByTestId("point-details");
  await drag([0.3, 0.4], [0.6, 0.6]);
  await expect.poll(read).toEqual([
    {
      ...before,
      x: expect.closeTo(480, -1),
      y: expect.closeTo(300, -1),
    },
  ]);
  await expect(details).toHaveCount(0);
  expect(patches).toHaveLength(1);

  // details open: the same, and they stay open
  await clickAt(page, 0.6, 0.6);
  await expect(details).toBeVisible();
  await drag([0.6, 0.6], [0.2, 0.7]);
  await expect(details).toContainText(/x (159|160|161), y (349|350|351)/);
  await expect.poll(read).toEqual([
    {
      ...before,
      x: expect.closeTo(160, -1),
      y: expect.closeTo(350, -1),
    },
  ]);
  expect(patches).toHaveLength(2);

  // dropped outside the plan: kept at its edge
  await drag([0.2, 0.7], [-0.03, 0.7]);
  await expect.poll(async () => (await read())[0].x).toBe(0);
  expect(patches).toHaveLength(3);
});
