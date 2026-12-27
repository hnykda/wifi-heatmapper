import { describe, expect, it } from "vitest";
import {
  kindOfFile,
  nameCandidates,
  pastedImageName,
  pdfPageName,
} from "@/lib/floorplan-files";
import { PdfError, pdfErrorMessage, renderScale } from "@/lib/pdf-floorplan";

describe("kindOfFile", () => {
  it.each([
    ["a.png", "image/png", "image"],
    ["a.JPG", "image/jpeg", "image"],
    ["a.webp", "", "image"], // some systems give no type
    ["a.pdf", "application/pdf", "pdf"],
    ["a.PDF", "", "pdf"],
    ["Home.png.json", "application/json", "survey"],
    ["a.gif", "image/gif", null],
    ["a.heic", "image/heic", null],
    ["a.svg", "image/svg+xml", null],
    ["folder", "", null],
  ])("%s (%s) is %s", (name, type, kind) => {
    expect(kindOfFile({ name, type })).toBe(kind);
  });
});

describe("names", () => {
  const at = new Date(2026, 11, 7, 9, 5, 3);
  it("dates a pasted picture, keeps the name of a copied file", () => {
    expect(pastedImageName({ name: "image.png", type: "image/png" }, at)).toBe(
      "Pasted 2026-12-07 09.05.03.png",
    );
    expect(pastedImageName({ name: "", type: "image/jpeg" }, at)).toBe(
      "Pasted 2026-12-07 09.05.03.jpg",
    );
    expect(pastedImageName({ name: "Flat.png", type: "image/png" }, at)).toBe(
      "Flat.png",
    );
  });

  it("names a PDF page after the PDF", () => {
    expect(pdfPageName("My house.pdf", 1, 1)).toBe("My house.png");
    expect(pdfPageName("My house.PDF", 3, 8)).toBe("My house page 3.png");
    expect(pdfPageName(".pdf", 1, 1)).toBe("Floor plan.png");
  });

  it("numbers a taken name", () => {
    const names = nameCandidates("v1.2 plan.png");
    expect([1, 2, 3].map(() => names.next().value)).toEqual([
      "v1.2 plan.png",
      "v1.2 plan 2.png",
      "v1.2 plan 3.png",
    ]);
  });
});

describe("renderScale", () => {
  it.each([
    ["A4", 595, 842],
    ["A0 landscape", 3370, 2384],
    ["the largest PDF page", 14_400, 14_400],
    ["a long strip", 14_400, 20],
    ["a square", 4000, 4000],
    ["a stamp", 10, 10],
  ])("%s stays sharp and within the limits", (_name, width, height) => {
    const scale = renderScale(width, height);
    const [w, h] = [width * scale, height * scale];
    expect(Math.max(w, h)).toBeLessThanOrEqual(4096.001);
    expect(w * h).toBeLessThanOrEqual(12_000_001);
    expect(scale).toBeLessThanOrEqual(300 / 72);
    // as large as one of the three limits allows
    expect(scale > 4.16 || Math.max(w, h) > 4095 || w * h > 11_999_000).toBe(
      true,
    );
  });
});

it("explains pdf.js errors in plain words", () => {
  const named = (name: string) => Object.assign(new Error("x"), { name });
  expect(pdfErrorMessage(named("PasswordException"))).toContain("password");
  expect(pdfErrorMessage(named("InvalidPDFException"))).toContain("damaged");
  expect(pdfErrorMessage("?")).toContain("can't be drawn");
  expect(pdfErrorMessage(new PdfError("as is"))).toBe("as is");
});
