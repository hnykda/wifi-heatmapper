/**
 * floorplan-files.ts - what can be added as a floor plan, and how the files
 * are named. Shared by the browser (upload, paste, drop) and the server.
 */

/** Largest floor plan image the app takes, uploaded or inside a survey file. */
export const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
/**
 * Largest survey file with its floor plan inside: the image in base64 (4/3)
 * plus the points. next.config.mjs lets request bodies up to a little more
 * than this through (proxyClientMaxBodySize).
 */
export const MAX_SURVEY_FILE_BYTES = 64 * 1024 * 1024;

export const megabytes = (bytes: number) => Math.round(bytes / 1024 / 1024);

export type FloorplanFileKind = "image" | "pdf" | "survey";

/** What a chosen, pasted or dropped file is, or null if the app can't use it. */
export function kindOfFile(file: {
  name: string;
  type: string;
}): FloorplanFileKind | null {
  const extension = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase();
  if (file.type === "application/pdf" || extension === "pdf") return "pdf";
  if (file.type === "application/json" || extension === "json") return "survey";
  if (/^image\/(png|jpeg|webp)$/.test(file.type)) return "image";
  if (!file.type && /^(png|jpe?g|webp)$/.test(extension ?? "")) return "image";
  return null;
}

const stem = (name: string) => name.replace(/\.[^.]*$/, "");

/**
 * The name for a pasted image. A copied file keeps its own name; a
 * screenshot or a copied picture arrives as "image.png", so it gets the
 * date and time: "Pasted 2026-12-27 19.30.05.png".
 */
export function pastedImageName(
  file: { name: string; type: string },
  now: Date,
): string {
  if (file.name && !/^image\.\w+$/i.test(file.name)) return file.name;
  const two = (n: number) => String(n).padStart(2, "0");
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()];
  const extension = file.type.replace(/^image\//, "").replace("jpeg", "jpg");
  return `Pasted ${date.map(two).join("-")} ${time.map(two).join(".")}.${extension}`;
}

/** The image name for a page of a PDF: "Plan.png", or "Plan page 2.png". */
export function pdfPageName(
  pdfName: string,
  page: number,
  pageCount: number,
): string {
  const base = stem(pdfName) || "Floor plan";
  return pageCount > 1 ? `${base} page ${page}.png` : `${base}.png`;
}

/** How many names to try before giving up on finding a free one. */
const MAX_NAMES = 1000;

/** "Plan.png", then "Plan 2.png", "Plan 3.png"... for when a name is taken. */
export function* nameCandidates(name: string): Generator<string> {
  const base = stem(name);
  const extension = name.slice(base.length);
  yield name;
  for (let n = 2; n <= MAX_NAMES; n++) yield `${base} ${n}${extension}`;
}
