/** Adding a floor plan by paste and drop, from a PDF, and with its survey. */
import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { test, expect } from "./fixtures";
import {
  gotoTab,
  makePdf,
  makePng,
  measureAt,
  readSurvey,
  uploadFloorplan,
} from "./helpers";

interface TestFile {
  name: string;
  type: string;
  buffer: Buffer;
}

/** Paste or drop files on what `target` matches, as the browser would. */
async function give(
  page: Page,
  how: "paste" | "dragover" | "drop",
  files: TestFile[],
  target = "body",
) {
  await page.evaluate(
    ([event, selector, items]) => {
      const data = new DataTransfer();
      for (const { name, type, base64 } of items) {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        data.items.add(new File([bytes], name, { type }));
      }
      const init = { bubbles: true, cancelable: true };
      document
        .querySelector(selector)!
        .dispatchEvent(
          event === "paste"
            ? new ClipboardEvent(event, { ...init, clipboardData: data })
            : new DragEvent(event, { ...init, dataTransfer: data }),
        );
    },
    [
      how,
      target,
      files.map(({ name, type, buffer }) => ({
        name,
        type,
        base64: buffer.toString("base64"),
      })),
    ] as const,
  );
}

const png = (name: string): TestFile => ({
  name,
  type: "image/png",
  buffer: makePng(300, 200),
});
const pdfFile = (name: string, buffer: Buffer) => ({
  name,
  mimeType: "application/pdf",
  buffer,
});

const images = async (page: Page): Promise<string[]> =>
  (await (await page.request.get("/api/media")).json()).files;

/** The size of a stored image, and how much of it is dark (drawn on). */
function imageInfo(page: Page, name: string) {
  return page.evaluate(
    async (url) => {
      const bitmap = await createImageBitmap(await (await fetch(url)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const dark = (x: number, y: number, w: number, h: number) => {
        const { data } = context.getImageData(x, y, w, h);
        let count = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i] < 128) count++;
        return count;
      };
      const { width, height } = bitmap;
      return {
        width,
        height,
        ink: dark(0, 0, width, height),
        // where makePdf() writes the label
        label: dark(width * 0.1, height * 0.17, width * 0.35, height * 0.1),
      };
    },
    `/api/media/${encodeURIComponent(name)}`,
  );
}

test.describe("paste and drop", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("floorplan-canvas")).toBeVisible();
  });

  test("a pasted screenshot becomes the floor plan, under its own name", async ({
    page,
  }) => {
    const picker = page.getByTestId("floorplan-picker");
    await give(page, "paste", [png("image.png")]);
    await expect(picker).toContainText(/Pasted \d{4}-\d\d-\d\d \d\d\.\d\d/);

    // a copied file keeps its name, and a number if that is taken
    await give(page, "paste", [png("Attic.png")]);
    await expect(picker).toContainText("Attic.png");
    await give(page, "paste", [png("Attic.png")]);
    await expect(picker).toContainText("Attic 2.png");
  });

  test("a dropped image becomes the floor plan, on any tab", async ({
    page,
  }) => {
    await gotoTab(page, "points");
    await give(page, "dragover", [png("Cellar.png")]);
    await expect(page.getByTestId("drop-highlight")).toBeVisible();
    await give(page, "drop", [png("Cellar.png")]);
    await expect(page.getByTestId("drop-highlight")).toHaveCount(0);
    await expect(page.getByTestId("floorplan-picker")).toContainText(
      "Cellar.png",
    );
  });

  test("a file that can't be used says what works", async ({ page }) => {
    const gif = { ...png("plan.gif"), type: "image/gif" };
    await give(page, "drop", [gif]);
    await expect(
      page.getByText("Use a PNG, JPEG or WebP image, a PDF").first(),
    ).toBeVisible();
    await give(page, "drop", [png("a.png"), png("b.png")]);
    await expect(
      page.getByText("Add one file at a time").first(),
    ).toBeVisible();
    expect(await images(page)).toHaveLength(2); // the bundled ones
  });

  test("a paste into a text field, or with a dialog open, is left alone", async ({
    page,
  }) => {
    const before = await images(page);
    const uploads: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST") uploads.push(r.url());
    });
    await gotoTab(page, "points");
    await give(page, "paste", [png("Field.png")], "input[placeholder]");

    await gotoTab(page, "settings");
    await page.getByTestId("copy-settings-open").click();
    await expect(page.getByTestId("copy-settings-dialog")).toBeVisible();
    await give(page, "paste", [png("Dialog.png")]);
    await give(page, "dragover", [png("Dialog.png")]);
    await give(page, "drop", [png("Dialog.png")]);
    await expect(page.getByTestId("drop-highlight")).toHaveCount(0);

    // the next one is taken, so the ones before had their chance
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("copy-settings-dialog")).toHaveCount(0);
    await give(page, "paste", [png("After.png")]);
    await expect(page.getByTestId("floorplan-picker")).toContainText(
      "After.png",
    );
    expect((await images(page)).sort()).toEqual(
      [...before, "After.png"].sort(),
    );
    expect(uploads).toHaveLength(1);
  });

  test("nothing is added while a measurement runs", async ({ page, mock }) => {
    await mock.set({ delayMs: 20_000 });
    await measureAt(page, 0.5, 0.5, { wait: false });
    const checked = () =>
      page.waitForResponse((r) => r.url().endsWith("?action=status"));
    for (const how of ["paste", "drop"] as const) {
      const answer = checked();
      await give(page, how, [png("Busy.png")]);
      expect((await (await answer).json()).job).not.toBeNull();
    }
    await expect(page.getByTestId("measurement-panel")).toHaveAttribute(
      "data-phase",
      "running",
    );
    expect(await images(page)).not.toContain("Busy.png");
  });
});

test.describe("PDF floor plans", () => {
  test("a one-page PDF is drawn and used, with files of this app only", async ({
    page,
    baseURL,
  }) => {
    const urls: string[] = [];
    page.on("request", (r) => urls.push(r.url()));
    await page.goto("/");
    await expect(page.getByTestId("floorplan-canvas")).toBeVisible();
    expect(urls.filter((u) => u.includes("pdfjs"))).toEqual([]);

    await page
      .getByTestId("floorplan-file-input")
      .setInputFiles(pdfFile("House.pdf", makePdf(["Ground floor"])));
    await expect(page.getByTestId("floorplan-picker")).toContainText(
      "House.png",
    );
    expect(urls.some((u) => u.includes("/pdfjs/pdf.min.mjs"))).toBe(true);
    const elsewhere = urls.filter(
      (u) => !u.startsWith(baseURL!) && !/^(blob|data):/.test(u),
    );
    expect(elsewhere).toEqual([]);

    // A4 at 300 dpi, with the outline and the text on it
    const image = await imageInfo(page, "House.png");
    expect([image.width, image.height]).toEqual([3508, 2479]);
    expect(image.ink).toBeGreaterThan(50_000);
    expect(image.label).toBeGreaterThan(5_000);
    await readSurvey(page, "House.png", (s) => s.dimensions.width === 3508);
  });

  test("a PDF with more pages asks which one", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("floorplan-canvas")).toBeVisible();
    const file = {
      name: "Plans.pdf",
      type: "application/pdf",
      buffer: makePdf(["Cover", ""]),
    };
    await give(page, "drop", [file]);
    const dialog = page.getByTestId("pdf-page-dialog");
    await expect(dialog).toContainText("Plans.pdf has 2 pages");
    await expect(dialog.locator("img")).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await images(page)).toHaveLength(2);

    await give(page, "paste", [file]);
    await page.getByTestId("pdf-page-2").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("floorplan-picker")).toContainText(
      "Plans page 2.png",
    );
    // the second page has the outline but no label
    const image = await imageInfo(page, "Plans page 2.png");
    expect(image.ink).toBeGreaterThan(50_000);
    expect(image.label).toBe(0);
  });

  test("a locked or damaged PDF gives a plain message", async ({ page }) => {
    await page.goto("/");
    const input = page.getByTestId("floorplan-file-input");
    await input.setInputFiles(
      pdfFile("Locked.pdf", makePdf(["Secret"], { locked: true })),
    );
    await expect(
      page.getByText("protected with a password").first(),
    ).toBeVisible();
    await input.setInputFiles(pdfFile("Bad.pdf", Buffer.from("no PDF at all")));
    await expect(page.getByText("may be damaged").first()).toBeVisible();
    await expect(page.getByTestId("floorplan-upload")).toBeEnabled();
    expect(await images(page)).toHaveLength(2);
  });
});

test("a survey is exported with its floor plan and imported again", async ({
  page,
}, testInfo) => {
  const name = await uploadFloorplan(page, "Home.png", [640, 400]);
  await gotoTab(page, "floorplan");
  await measureAt(page, 0.4, 0.4);
  await gotoTab(page, "points");
  const download = page.waitForEvent("download");
  await page.getByTestId("export-json").click();
  const path = testInfo.outputPath("Home.png.json");
  await (await download).saveAs(path);

  // Home.png is taken, so the import is a second floor plan
  await page.getByTestId("floorplan-picker").click();
  await expect(page.getByTestId("survey-import")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("survey-import-input").setInputFiles(path);
  await expect(page.getByTestId("floorplan-picker")).toContainText(
    "Home 2.png",
  );
  await expect(page.getByTestId("summary-points")).toContainText("1");
  const copy = await readSurvey(page, "Home 2.png");
  const original = await readSurvey(page, name);
  expect(copy.surveyPoints).toEqual(original.surveyPoints);
  await gotoTab(page, "floorplan");
  await expect(page.getByTestId("floorplan-canvas")).toBeVisible();

  // an export from before the image was included, for a plan not here
  const {
    floorplanImage: _image,
    exportVersion: _version,
    ...old
  } = JSON.parse(await readFile(path, "utf8"));
  old.floorplanImageName = "Office.png";
  await page.getByTestId("survey-import-input").setInputFiles({
    name: "Office.png.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(old)),
  });
  await expect(
    page.getByText('Add the image as "Office.png" first').first(),
  ).toBeVisible();
  expect(await images(page)).toHaveLength(4);
});
