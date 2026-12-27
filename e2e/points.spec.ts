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
