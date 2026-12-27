/**
 * Export and import of a survey with its floor plan, through the route
 * handlers, against a temporary data directory. Imported files are
 * untrusted: names, content and sizes are checked here.
 */
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import * as fsPromises from "fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import * as importRoute from "@/app/api/surveys/import/route";
import * as exportRoute from "@/app/api/surveys/[name]/export/route";
import * as mediaRoute from "@/app/api/media/route";
import { MAX_IMAGE_BYTES, MAX_SURVEY_FILE_BYTES } from "@/lib/floorplan-files";
import { SURVEY_SCHEMA_VERSION } from "@/lib/schema";
import { getDefaultIperfResults, getDefaultWifiResults } from "@/lib/utils";

vi.mock("fs/promises", async (original) => {
  const real = await original<typeof import("fs/promises")>();
  return { ...real, rename: vi.fn(real.rename) };
});

const root = mkdtempSync(join(tmpdir(), "wifi-heatmapper-transfer-"));
const dataDir = join(root, "data");
const surveysDir = join(dataDir, "surveys");
const mediaDir = join(dataDir, "media");
const previous = process.env.WIFI_HEATMAPPER_DATA_DIR;
process.env.WIFI_HEATMAPPER_DATA_DIR = dataDir;

afterAll(() => {
  if (previous === undefined) delete process.env.WIFI_HEATMAPPER_DATA_DIR;
  else process.env.WIFI_HEATMAPPER_DATA_DIR = previous;
  rmSync(root, { recursive: true, force: true });
});
beforeEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
  mkdirSync(surveysDir, { recursive: true });
  mkdirSync(mediaDir, { recursive: true });
});
// whatever a test did, nothing may appear next to the data directory
afterEach(() => expect(readdirSync(root)).toEqual(["data"]));

const PNG = Buffer.from("\x89PNG\r\n\x1a\nthe rest", "latin1");
const JPEG = Buffer.from("\xff\xd8\xff\xe0the rest", "latin1");
const WEBP = Buffer.from("RIFF\x10\0\0\0WEBPVP8 ", "latin1");

const point = {
  id: "Point_1",
  x: 10,
  y: 20,
  wifiData: { ...getDefaultWifiResults(), ssid: "Home", rssi: -50 },
  iperfData: getDefaultIperfResults(),
  timestamp: 1_700_000_000_000,
  isEnabled: true,
};
const exported = (extra: Record<string, unknown> = {}, image = PNG) => ({
  floorplanImageName: "Plan.png",
  surveyPoints: [point],
  meta: {
    schemaVersion: SURVEY_SCHEMA_VERSION,
    appVersion: "1",
    platform: "linux",
    osName: "Linux",
    savedAt: "2026-01-01T00:00:00.000Z",
  },
  exportVersion: 1,
  floorplanImage: { mimeType: "image/png", data: image.toString("base64") },
  ...extra,
});

async function post(body: unknown) {
  const res = await importRoute.POST(
    new NextRequest("http://localhost/api/surveys/import", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: res.status, body: await res.json() };
}
async function getExport(name: string) {
  const res = await exportRoute.GET(
    new NextRequest(`http://localhost/api/surveys/x/export`),
    { params: Promise.resolve({ name }) },
  );
  return { status: res.status, body: await res.json() };
}
const stored = () => ({
  images: readdirSync(mediaDir).sort(),
  surveys: readdirSync(surveysDir).sort(),
});
const NOTHING = { images: [], surveys: [] };

describe("import", () => {
  it("saves the image and the survey", async () => {
    const { status, body } = await post(exported());
    expect(status).toBe(200);
    expect(body.floorplanImageName).toBe("Plan.png");
    expect(body.surveyPoints[0]).toMatchObject({ id: "Point_1", x: 10 });
    expect(stored()).toEqual({
      images: ["Plan.png"],
      surveys: ["Plan.png.json"],
    });
    expect(readFileSync(join(mediaDir, "Plan.png"))).toEqual(PNG);
  });

  it("never stores a sudo password or the image in the survey file", async () => {
    await post(exported({ sudoerPassword: "hunter2" }));
    const text = readFileSync(join(surveysDir, "Plan.png.json"), "utf8");
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("sudoerPassword");
    expect(text).not.toContain('floorplanImage"');
  });

  it("uses a free name when the floor plan or only its survey exists", async () => {
    writeFileSync(join(mediaDir, "Plan.png"), "mine");
    writeFileSync(join(surveysDir, "Plan_2.png.json"), "also mine");
    const { body } = await post(exported());
    expect(body.floorplanImageName).toBe("Plan 3.png");
    expect(body.floorplanImagePath).toBe("/api/media/Plan%203.png");
    expect(readFileSync(join(mediaDir, "Plan.png"), "utf8")).toBe("mine");
    expect(readFileSync(join(surveysDir, "Plan_2.png.json"), "utf8")).toBe(
      "also mine",
    );
  });

  it("does not take over the survey of a plan whose name reads the same", async () => {
    // both would be saved as A_B.png.json
    writeFileSync(join(mediaDir, "A B.png"), "mine");
    const { body } = await post(exported({ floorplanImageName: "a_b.png" }));
    expect(body.floorplanImageName).toBe("a_b 2.png");
  });

  it("gives imports at the same moment a name each", async () => {
    const all = await Promise.all([1, 2, 3, 4].map(() => post(exported())));
    const names = all.map((r) => r.body.floorplanImageName);
    expect(new Set(names).size).toBe(4);
    expect(stored().images).toHaveLength(4);
    expect(stored().surveys).toHaveLength(4);
  });

  it.each([
    ["../../evil.png", "evil.png"],
    ["/etc/evil.png", "evil.png"],
    ["a/b.png", "b.png"],
    ["C:\\temp\\evil.png", "C__temp_evil.png"],
    ["evil\0.png", "evil_.png"],
  ])("keeps %j inside the data folder", async (name, saved) => {
    const { status, body } = await post(exported({ floorplanImageName: name }));
    expect(status).toBe(200);
    expect(body.floorplanImageName).toBe(saved);
    expect(stored().images).toEqual([saved]);
    expect(stored().surveys).toEqual([`${saved}.json`]);
  });

  it.each(["..", "../..", ".png", "..\\..\\x.png", "x.svg", "x.png.exe", "x"])(
    "refuses the name %j",
    async (name) => {
      const { status } = await post(exported({ floorplanImageName: name }));
      expect(status).toBe(400);
      expect(stored()).toEqual(NOTHING);
    },
  );

  it("cuts a very long name", async () => {
    const name = `${"x".repeat(5000)}.png`;
    const { status } = await post(exported({ floorplanImageName: name }));
    expect(status).toBe(200);
    expect(stored().images[0]).toHaveLength(124);
  });

  it.each([
    ["text", Buffer.from("<svg onload=alert(1)>")],
    ["a GIF", Buffer.from("GIF89a...........")],
    ["another RIFF file", Buffer.from("RIFF\x10\0\0\0WAVEfmt ", "latin1")],
    ["nothing", Buffer.alloc(0)],
  ])("refuses an image that is %s", async (_what, bytes) => {
    const { status } = await post(exported({}, bytes));
    expect(status).toBe(400);
    expect(stored()).toEqual(NOTHING);
  });

  it("refuses an image that is not base64", async () => {
    const floorplanImage = { mimeType: "image/png", data: "iVBORw0KGgo<>!!" };
    const { status, body } = await post(exported({ floorplanImage }));
    expect(status).toBe(400);
    expect(body.error).toContain("damaged");
  });

  it("names the image after what it is", async () => {
    const jpeg = await post(exported({}, JPEG)); // called Plan.png
    expect(jpeg.body.floorplanImageName).toBe("Plan.jpg");
    const webp = await post(
      exported({ floorplanImageName: "Plan.webp" }, WEBP),
    );
    expect(webp.body.floorplanImageName).toBe("Plan.webp");
    const jpegName = { floorplanImageName: "Other.JPEG" };
    const kept = await post(exported(jpegName, JPEG));
    expect(kept.body.floorplanImageName).toBe("Other.JPEG");
  });

  it("refuses an image or a file that is too large", async () => {
    const image = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES)]);
    const large = await post(exported({}, image));
    expect(large.status).toBe(413);
    const file = await post(" ".repeat(MAX_SURVEY_FILE_BYTES + 1));
    expect(file.status).toBe(413);
    expect(stored()).toEqual(NOTHING);
  });

  it.each([
    ["not JSON", "{"],
    ["a list", []],
    ["null", null],
    ["something else", { name: "package", version: "1.0.0" }],
  ])("refuses a file that is %s", async (_what, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("not a Wi-Fi Heatmapper survey");
  });

  it("refuses a file from a newer version", async () => {
    const res = await post(exported({ exportVersion: 2 }));
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Update the app");
  });

  it("leaves nothing behind when saving the survey fails", async () => {
    vi.mocked(fsPromises.rename).mockRejectedValueOnce(new Error("disk full"));
    const res = await post(exported());
    expect(res.status).toBe(500);
    expect(stored()).toEqual(NOTHING);
  });

  it("takes an export without an image if the floor plan is here", async () => {
    const old = {
      ...exported(),
      exportVersion: undefined,
      floorplanImage: undefined,
    };
    const missing = await post(old);
    expect(missing.status).toBe(400);
    expect(missing.body.error).toContain('Add the image as "Plan.png" first');

    writeFileSync(join(mediaDir, "Plan.png"), PNG);
    const { body } = await post(old);
    expect(body.floorplanImageName).toBe("Plan 2.png");
    expect(body.surveyPoints).toHaveLength(1);
    expect(readFileSync(join(mediaDir, "Plan 2.png"))).toEqual(PNG);
  });

  it("does not read an image outside the media folder", async () => {
    writeFileSync(join(dataDir, "outside.png"), PNG);
    const old = {
      floorplanImageName: "../outside.png",
      surveyPoints: [],
    };
    expect((await post(old)).status).toBe(400);
    expect(stored()).toEqual(NOTHING);
  });
});

describe("export", () => {
  it("holds the survey and the image, and imports as the same survey", async () => {
    await post(exported());
    const file = await getExport("Plan.png");
    expect(file.status).toBe(200);
    expect(file.body).toMatchObject({
      floorplanImageName: "Plan.png",
      exportVersion: 1,
      floorplanImage: { mimeType: "image/png", data: PNG.toString("base64") },
    });
    expect(file.body).not.toHaveProperty("sudoerPassword");
    const { body } = await post(file.body);
    expect(body.floorplanImageName).toBe("Plan 2.png");
    expect(body.surveyPoints).toEqual(file.body.surveyPoints);
  });

  it("never holds a sudo password an old file still has", async () => {
    const old = { ...exported(), sudoerPassword: "hunter2" };
    writeFileSync(join(surveysDir, "Plan.png.json"), JSON.stringify(old));
    writeFileSync(join(mediaDir, "Plan.png"), PNG);
    const { body } = await getExport("Plan.png");
    expect(body.floorplanImage).toBeDefined();
    expect(JSON.stringify(body)).not.toContain("hunter2");
  });

  it("leaves the image out when it is gone; 404 without a survey", async () => {
    await post(exported());
    rmSync(join(mediaDir, "Plan.png"));
    const { status, body } = await getExport("Plan.png");
    expect(status).toBe(200);
    expect(body).not.toHaveProperty("floorplanImage");
    expect((await getExport("Other.png")).status).toBe(404);
    expect((await getExport("../../etc/passwd")).status).toBe(404);
  });
});

it("an upload that is too large is refused", async () => {
  const form = new FormData();
  form.append(
    "file",
    new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], "Huge.png"),
  );
  const res = await mediaRoute.POST(
    new Request("http://localhost/api/media", { method: "POST", body: form }),
  );
  expect(res.status).toBe(413);
  expect(existsSync(join(mediaDir, "Huge.png"))).toBe(false);
});
