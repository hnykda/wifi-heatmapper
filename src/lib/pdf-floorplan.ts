/**
 * pdf-floorplan.ts - turn a page of a PDF into a floor plan image, in the
 * browser. The server only ever gets the PNG.
 *
 * pdf.js is loaded when a PDF is chosen, never with the page. All its files
 * come from this app (public/pdfjs, filled by scripts/copy-pdfjs.mjs). It is
 * imported by URL instead of through the bundler, so the bundlers can't
 * pull it (and its Node-only canvas package) into the server build.
 *
 * A PDF is untrusted. pdf.js only draws it: this version has no option that
 * evaluates code from the file any more, a PDF's own JavaScript needs
 * pdf.sandbox (not shipped), and parsing runs in a worker that is stopped
 * when it takes too long.
 */
import type { PDFDocumentProxy } from "pdfjs-dist";

const PDFJS_URL = "/pdfjs/";

export const MAX_PDF_BYTES = 100 * 1024 * 1024;
/** pdf.js leaves out images inside the PDF with more pixels than this. */
const MAX_EMBEDDED_IMAGE_PIXELS = 2 ** 28;
/** Opening a PDF or drawing a page may take this long. */
const TIMEOUT_MS = 60_000;

/**
 * The size of the image: sharp enough to read the labels of an A0 drawing,
 * within what every browser can put on a canvas (Safari on iOS: 16.7
 * million pixels) and a graphics card can take as a texture (4096).
 */
const MAX_SIDE = 4096;
const MAX_PIXELS = 12_000_000;
/** Small pages are not blown up beyond 300 dpi (a PDF point is 1/72 inch). */
const MAX_SCALE = 300 / 72;

/** How much to enlarge a page of this size (in PDF points). */
export function renderScale(width: number, height: number): number {
  return Math.min(
    MAX_SCALE,
    MAX_SIDE / Math.max(width, height),
    Math.sqrt(MAX_PIXELS / (width * height)),
  );
}

/** A PDF that can't be used; the message is for the user. */
export class PdfError extends Error {}

const TOO_SLOW =
  "This PDF takes too long to draw. Export it as an image, or take a screenshot of the plan.";

/** pdf.js's errors, by name, in plain words. */
export function pdfErrorMessage(err: unknown): string {
  if (err instanceof PdfError) return err.message;
  switch (err instanceof Error ? err.name : "") {
    case "PasswordException":
      return "This PDF is protected with a password. Save a copy without the password, or take a screenshot of the plan.";
    case "InvalidPDFException":
      return "This PDF can't be read. The file may be damaged.";
    default:
      return "This PDF can't be drawn. Export it as an image, or take a screenshot of the plan.";
  }
}

export interface OpenPdf {
  pageCount: number;
  /** The page as a floor plan image. */
  render(page: number): Promise<Blob>;
  /** A small picture of the page, as a data URL. */
  thumbnail(page: number, side: number): Promise<string>;
  close(): void;
}

function limited<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new PdfError(TOO_SLOW)), TIMEOUT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Draw a page on a new canvas, `scaleFor(width, height)` times its size. */
async function draw(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  scaleFor: (width: number, height: number) => number,
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  const size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({
    scale: scaleFor(size.width, size.height),
  });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const task = page.render({ canvas, viewport });
  try {
    await limited(task.promise);
  } catch (err) {
    task.cancel();
    throw err;
  } finally {
    page.cleanup();
  }
  return canvas;
}

/** Give the canvas's memory back now, not at the next garbage collection. */
function release(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

/** Open a PDF; close() it when done. Rejects with a PdfError. */
export async function openPdf(file: File): Promise<OpenPdf> {
  if (file.size > MAX_PDF_BYTES) {
    throw new PdfError(
      "This PDF is too large (at most 100 MB). Export just the floor plan page, or take a screenshot of it.",
    );
  }
  const base = new URL(PDFJS_URL, window.location.href).href;
  let worker: Worker | undefined;
  try {
    const pdfjs = (await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ `${base}pdf.min.mjs`
    )) as typeof import("pdfjs-dist");
    const data = new Uint8Array(await file.arrayBuffer());
    // Our own worker, so close() can stop it even when it is stuck
    const port = new Worker(`${base}pdf.worker.min.mjs`, { type: "module" });
    worker = port;
    const failed = new Promise<never>((_, reject) => {
      port.addEventListener("error", () =>
        reject(new Error("the pdf.js worker failed")),
      );
    });
    const pdf = await limited(
      Promise.race([
        failed,
        pdfjs.getDocument({
          data,
          worker: pdfjs.PDFWorker.create({ port }),
          cMapUrl: `${base}cmaps/`,
          standardFontDataUrl: `${base}standard_fonts/`,
          iccUrl: `${base}iccs/`,
          wasmUrl: `${base}wasm/`,
          enableXfa: false,
          maxImageSize: MAX_EMBEDDED_IMAGE_PIXELS,
          verbosity: pdfjs.VerbosityLevel.ERRORS,
        }).promise,
      ]),
    );
    failed.catch(() => {}); // nobody is waiting for it any more
    return {
      pageCount: pdf.numPages,
      async render(page) {
        const canvas = await draw(pdf, page, renderScale);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/png"),
        );
        release(canvas);
        if (!blob) throw new Error("the canvas gave no image");
        return blob;
      },
      async thumbnail(page, side) {
        const canvas = await draw(
          pdf,
          page,
          (width, height) => side / Math.max(width, height),
        );
        const url = canvas.toDataURL("image/png");
        release(canvas);
        return url;
      },
      close: () => port.terminate(),
    };
  } catch (err) {
    worker?.terminate();
    throw err instanceof PdfError ? err : new PdfError(pdfErrorMessage(err));
  }
}
