/**
 * Before and after: keep the readings, measure points again, and see what
 * changed in words and as a pair of maps.
 */
import { test, expect } from "./fixtures";
import { gotoTab, measureAt, readSurvey, uploadFloorplan } from "./helpers";

test("compare the readings before and after a change", async ({
  page,
  mock,
}) => {
  await mock.set({ signal: 30 });
  const name = await uploadFloorplan(page);
  await gotoTab(page, "floorplan");
  await measureAt(page, 0.3, 0.4);
  await measureAt(page, 0.7, 0.4);
  await readSurvey(page, name, (s) => s.surveyPoints.length === 2);

  await gotoTab(page, "heatmaps");
  await expect(page.getByTestId("comparison")).toHaveCount(0);
  await page.getByTestId("comparison-keep").click();
  const comparison = page.getByTestId("comparison");
  await expect(comparison).toContainText("0 of 2 points measured again");
  await expect(page.getByTestId("comparison-start")).toHaveCount(0);
  // no pair of maps until there is something to compare
  await expect(page.getByTestId("heatmap-signalStrength")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("heatmap-signalStrength-before")).toHaveCount(
    0,
  );
  await readSurvey(page, name, (s) => !!s.surveyPoints[1].before);

  // the router moved: the first point is better now
  await mock.set({ signal: 90 });
  await gotoTab(page, "floorplan");
  const canvas = page.getByTestId("floorplan-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4);
  const details = page.getByTestId("point-details");
  await details.getByTestId("point-measure-again").click();
  await expect(details).toContainText("90%", { timeout: 30_000 });

  await gotoTab(page, "heatmaps");
  await expect(comparison).toContainText("1 of 2 points measured again");
  await expect(comparison).toContainText(
    "Signal: better at 1. Median 30% → 90%.",
  );
  const before = page.getByTestId("heatmap-signalStrength-before");
  const after = page.getByTestId("heatmap-signalStrength");
  await expect(before).toContainText("Before: Signal strength", {
    timeout: 30_000,
  });
  await expect(after).toContainText("After: Signal strength");
  const src = (map: typeof after) => map.locator("img").getAttribute("src");
  expect(await src(before)).not.toBe(await src(after));

  // kept in the file, so it is still there after a reload
  await page.reload();
  await gotoTab(page, "heatmaps");
  await page.getByTestId("comparison-end").click();
  await page.getByRole("button", { name: "End comparison" }).last().click();
  await expect(comparison).toHaveCount(0);
  await expect(before).toHaveCount(0);
  const { surveyPoints } = await readSurvey(
    page,
    name,
    (s) => !s.surveyPoints[0].before,
  );
  expect(surveyPoints[0].wifiData.signalStrength).toBe(90);
});
