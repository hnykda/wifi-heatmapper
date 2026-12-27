/**
 * survey-transfer.ts - a survey and its floor plan as one file, to keep or
 * to open on another computer.
 *
 * The file is the survey file (schema.ts) plus two keys:
 *
 *   exportVersion   EXPORT_VERSION
 *   floorplanImage  { mimeType, data: the image in base64 }
 *
 * so it is still a valid survey file, and an export from before 1.1 is the
 * same thing without an image.
 *
 * An imported file is untrusted. Its image must be a PNG, JPEG or WebP by
 * name and by content; its name goes through the same clean-up as an
 * upload's; the survey goes through survey-store.ts, which reads it like any
 * old file and drops what isn't part of a survey (a sudo password). Nothing
 * that exists is overwritten: a taken name gets a number ("Plan 2.png").
 */
import { mkdir, readdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";
import { MAX_IMAGE_BYTES, megabytes, nameCandidates } from "./floorplan-files";
import {
  EXPORT_VERSION,
  type SurveyDocument,
  type SurveyExport,
  surveyExportSchema,
} from "./schema";
import {
  contentTypeFor,
  getMediaDir,
  isImageFileName,
  normalizeUploadName,
  safeFileName,
} from "./server-paths";
import * as store from "./survey-store";
import { SurveyChangeError } from "./survey-store";
import { sanitizeFilename } from "./utils";

/** Longest name (without extension) an import keeps. */
const MAX_NAME_LENGTH = 120;

/** The image extension for these bytes, or null if they are no such image. */
export function imageExtensionOf(bytes: Buffer): string | null {
  const starts = (at: number, signature: string) =>
    bytes.toString("latin1", at, at + signature.length) === signature;
  if (starts(0, "\x89PNG\r\n\x1a\n")) return ".png";
  if (starts(0, "\xff\xd8\xff")) return ".jpg";
  if (starts(0, "RIFF") && starts(8, "WEBP")) return ".webp";
  return null;
}

async function listImages(): Promise<string[]> {
  await mkdir(getMediaDir(), { recursive: true });
  return (await readdir(getMediaDir())).filter(isImageFileName);
}

/** Two floor plans whose names give the same survey file share a survey. */
const surveyKey = (name: string) => sanitizeFilename(name).toLowerCase();

/** The stored image of a floor plan: this very name, or one that reads as it. */
async function readImage(
  floorPlan: string,
): Promise<{ name: string; bytes: Buffer } | null> {
  const images = await listImages();
  const name = images.includes(floorPlan)
    ? floorPlan
    : images.find((i) => surveyKey(i) === surveyKey(floorPlan));
  if (!name) return null;
  return { name, bytes: await readFile(path.join(getMediaDir(), name)) };
}

/**
 * The survey with its floor plan inside; null if there is no survey. The
 * image is left out when it is gone or too large to import again.
 */
export async function exportSurvey(
  floorPlan: string,
): Promise<SurveyExport | null> {
  const survey = await store.read(floorPlan);
  if (!survey) return null;
  const image = await readImage(floorPlan);
  if (!image || image.bytes.length > MAX_IMAGE_BYTES) return survey;
  const extension = imageExtensionOf(image.bytes);
  if (!extension) return survey;
  return {
    ...survey,
    exportVersion: EXPORT_VERSION,
    floorplanImage: {
      mimeType: contentTypeFor(`image${extension}`),
      data: image.bytes.toString("base64"),
    },
  };
}

/** Base64 as bytes; null if it isn't base64 (Buffer skips what it can't read). */
function decodeBase64(text: string): Buffer | null {
  const bytes = Buffer.from(text, "base64");
  const length = text.replace(/=+$/, "").length;
  return Math.floor((length * 3) / 4) === bytes.length ? bytes : null;
}

/** The checked image of an imported file. */
async function imageFrom(
  file: ReturnType<typeof surveyExportSchema.parse>,
): Promise<Buffer> {
  const wanted = file.floorplanImageName;
  if (!file.floorplanImage) {
    // An export from before 1.1. With the plan already here, use its image.
    const existing = safeFileName(wanted) ? await readImage(wanted) : null;
    if (existing) return existing.bytes;
    throw new SurveyChangeError(
      `This file has no floor plan image in it. Add the image as "${wanted}" first, then import the file again.`,
    );
  }
  const bytes = decodeBase64(file.floorplanImage.data);
  if (!bytes?.length) {
    throw new SurveyChangeError("The floor plan image in this file is damaged");
  }
  return bytes;
}

/**
 * Save an exported file as a new floor plan with its survey, under a free
 * name; returns that survey. Throws SurveyChangeError if the file can't be
 * used. If anything fails, neither the image nor the survey is left behind.
 */
export async function importSurvey(raw: unknown): Promise<SurveyDocument> {
  const parsed = surveyExportSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SurveyChangeError("This file is not a Wi-Fi Heatmapper survey");
  }
  const file = parsed.data;
  if ((file.exportVersion ?? 0) > EXPORT_VERSION) {
    throw new SurveyChangeError(
      "This file was made by a newer version of the app. Update the app to import it.",
    );
  }

  const name = normalizeUploadName(file.floorplanImageName);
  if (!name || !isImageFileName(name)) {
    throw new SurveyChangeError(
      "The floor plan in this file does not have the name of a PNG, JPEG or WebP image",
    );
  }
  const bytes = await imageFrom(file);
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new SurveyChangeError(
      `The floor plan image in this file is too large (at most ${megabytes(MAX_IMAGE_BYTES)} MB)`,
      413,
    );
  }
  const extension = imageExtensionOf(bytes);
  if (!extension) {
    throw new SurveyChangeError(
      "The floor plan in this file is not a PNG, JPEG or WebP image",
    );
  }
  // The extension says what the image really is (a JPEG saved as .png)
  const given = path.extname(name);
  const matches = contentTypeFor(name) === contentTypeFor(`image${extension}`);
  const base = path.basename(name, given).slice(0, MAX_NAME_LENGTH);
  const wanted = `${base}${matches ? given : extension}`;

  const { exportVersion: _version, floorplanImage: _image, ...survey } = file;
  return saveAsNew(wanted, bytes, survey);
}

async function saveAsNew(
  wanted: string,
  bytes: Buffer,
  survey: Record<string, unknown>,
): Promise<SurveyDocument> {
  const taken = new Set(
    [...(await listImages()), ...(await store.list())].map(surveyKey),
  );
  for (const name of nameCandidates(wanted)) {
    if (taken.has(surveyKey(name))) continue;
    const imagePath = path.join(getMediaDir(), name);
    try {
      await writeFile(imagePath, bytes, { flag: "wx" });
    } catch (err) {
      if (hasCode(err, "EEXIST")) continue; // added this very moment
      await unlink(imagePath).catch(() => {});
      throw err;
    }
    try {
      return await store.create(name, survey);
    } catch (err) {
      await unlink(imagePath).catch(() => {});
      if (err instanceof SurveyChangeError && err.status === 409) continue;
      throw err;
    }
  }
  throw new SurveyChangeError(`Every name like "${wanted}" is taken`, 409);
}

const hasCode = (err: unknown, code: string) =>
  err instanceof Error && "code" in err && err.code === code;
