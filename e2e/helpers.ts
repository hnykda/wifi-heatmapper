import type { Page } from "@playwright/test";
import { expect } from "./fixtures";
import { deflateSync } from "node:zlib";

/** A plain white PNG of the given size, built without any image library. */
export function makePng(width: number, height: number): Buffer {
  const crcTable = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c;
  }
  const crc32 = (buf: Buffer) => {
    let c = -1;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.alloc(1 + width * 3, 0xff);
  row[0] = 0; // filter: none
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * A PDF with one page per label: a room outline and the label as text, in a
 * font the PDF doesn't include. With `locked` it asks for a password.
 */
export function makePdf(labels: string[], { locked = false } = {}): Buffer {
  const kids = labels.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${labels.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  labels.forEach((label, i) => {
    // A4 landscape
    const drawing = `4 w 60 60 722 475 re S 400 60 m 400 400 l S BT /F1 48 Tf 90 440 Td (${label}) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
      `<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`,
    );
  });
  let trailer = `/Size ${objects.length + 1} /Root 1 0 R`;
  if (locked) {
    // no password, not even an empty one, matches these
    const key = "ab".repeat(32);
    trailer += ` /ID [<00> <00>] /Encrypt << /Filter /Standard /V 1 /R 2 /P -4 /O <${key}> /U <${key}> >>`;
  }
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const at = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const at of offsets) pdf += `${String(at).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< ${trailer} >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

let counter = 0;
export function uniqueName(prefix = "e2e"): string {
  counter++;
  return `${prefix}-${Date.now().toString(36)}-${counter}.png`;
}

/**
 * Upload a fresh floor plan so the test owns an empty survey.
 * Returns the floor plan file name. Like in the app, the new survey
 * starts with the speed settings of the last saved one; each test starts
 * without surveys (fixtures.ts), so that is one this test saved.
 */
export async function uploadFloorplan(
  page: Page,
  name = uniqueName(),
  size: [number, number] = [800, 500],
): Promise<string> {
  await page.goto("/#settings");
  await page.getByTestId("floorplan-picker").waitFor();
  await page.getByTestId("floorplan-file-input").setInputFiles({
    name,
    mimeType: "image/png",
    buffer: makePng(size[0], size[1]),
  });
  await expect(page.getByTestId("floorplan-picker")).toContainText(name);
  await expect(page.getByTestId("summary-floorplan")).toContainText(name);
  return name;
}

/** Settings: switch this survey to "Signal and speed" and set the server. */
export async function useSpeedServer(page: Page, server: string) {
  await page.getByTestId("measure-mode-speed").click();
  await page.getByLabel("Speed test server (uses iperf3)").fill(server);
}

export async function gotoTab(
  page: Page,
  tab: "settings" | "floorplan" | "heatmaps" | "points",
) {
  await page.getByTestId(`tab-${tab}`).click();
}

/**
 * Click an empty spot on the floor plan and wait for the mock measurement
 * (or, with wait: false, only until it is running).
 */
export async function measureAt(
  page: Page,
  fx: number,
  fy: number,
  { wait = true }: { wait?: boolean } = {},
) {
  const canvas = page.getByTestId("floorplan-canvas");
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width * fx, y: box.height * fy } });
  const panel = page.getByTestId("measurement-panel");
  await expect(panel).toHaveAttribute("data-phase", "running");
  if (!wait) return;
  await expect(panel).toHaveAttribute("data-phase", "done", {
    timeout: 30_000,
  });
}

type Survey = any;

/**
 * Read the survey file. Saves are asynchronous, so pass `until` to wait for
 * the state you expect (polls for up to 5 s).
 */
export async function readSurvey(
  page: Page,
  name: string,
  until: (survey: Survey) => boolean = () => true,
): Promise<Survey> {
  let last: Survey = null;
  await expect
    .poll(
      async () => {
        const res = await page.request.get(
          `/api/settings?name=${encodeURIComponent(name)}`,
        );
        if (!res.ok()) return false;
        last = await res.json();
        return until(last);
      },
      { timeout: 5_000 },
    )
    .toBe(true);
  return last;
}
