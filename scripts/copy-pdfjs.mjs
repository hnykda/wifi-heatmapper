/**
 * copy-pdfjs.mjs - put the parts of pdf.js the browser loads into
 * public/pdfjs, so the app serves them itself and PDF floor plans work
 * offline (src/lib/pdf-floorplan.ts).
 *
 * next.config.mjs calls this for every dev server and every build (Turbopack
 * or webpack, Docker, desktop), so there is no extra step to forget. The
 * folder is not in git; it is made again when the pdfjs-dist version changes.
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "pdfjs-dist");
const to = join(root, "public", "pdfjs");

/**
 * The legacy build also runs in the older system web views the desktop app
 * uses. Not copied: pdf.sandbox and quickjs (they run a PDF's JavaScript,
 * which the app never does) and the fallbacks for browsers without wasm.
 */
const FILES = [
  ["LICENSE"],
  ["legacy/build/pdf.min.mjs", "pdf.min.mjs"],
  ["legacy/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
  ["cmaps"], // text in Chinese, Japanese and Korean fonts
  ["standard_fonts"], // fonts a PDF may use without including them
  ["iccs"], // CMYK colours
  ["wasm/openjpeg.wasm"], // JPEG 2000 images
  ["wasm/jbig2.wasm"], // scanned black and white pages
  ["wasm/qcms_bg.wasm"], // colour profiles
  ["wasm/LICENSE_OPENJPEG"],
  ["wasm/LICENSE_PDFJS_OPENJPEG"],
  ["wasm/LICENSE_JBIG2"],
  ["wasm/LICENSE_PDFJS_JBIG2"],
  ["wasm/LICENSE_QCMS"],
  ["wasm/LICENSE_PDFJS_QCMS"],
];

export function copyPdfjs() {
  const { version } = JSON.parse(
    readFileSync(join(from, "package.json"), "utf8"),
  );
  // Written with the rest, so a folder that has it is complete
  const stamp = join(to, "version.txt");
  const isCurrent = () =>
    existsSync(stamp) && readFileSync(stamp, "utf8") === version;
  if (isCurrent()) return;

  // Two builds may run at once: fill a folder of our own, then swap it in
  mkdirSync(join(root, "public"), { recursive: true });
  const work = mkdtempSync(join(root, "public", ".pdfjs-"));
  try {
    const out = join(work, "pdfjs");
    for (const [source, target = source] of FILES) {
      cpSync(join(from, source), join(out, target), { recursive: true });
    }
    writeFileSync(join(out, "version.txt"), version);
    try {
      rmSync(to, { recursive: true, force: true });
      renameSync(out, to);
    } catch (err) {
      if (!isCurrent()) throw err; // else the other build was first
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
