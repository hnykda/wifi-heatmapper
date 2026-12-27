"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { OpenPdf } from "@/lib/pdf-floorplan";

/** Pages offered: enough for any set of plans, not for a whole book. */
const MAX_PAGES = 60;
const THUMBNAIL_SIDE = 320;

const pageNumbers = (count: number) =>
  Array.from({ length: count }, (_, i) => i + 1);

/** Choose which page of a PDF is the floor plan. */
export function PdfPageDialog({
  pdf,
  fileName,
  onChoose,
  onCancel,
}: {
  pdf: OpenPdf;
  fileName: string;
  onChoose: (page: number) => void;
  onCancel: () => void;
}) {
  const count = Math.min(pdf.pageCount, MAX_PAGES);
  // page -> its picture; null: this page can't be drawn
  const [pictures, setPictures] = useState<Record<number, string | null>>({});

  // One after another: pdf.js works on one page at a time anyway
  useEffect(() => {
    let open = true;
    async function drawAll() {
      for (const page of pageNumbers(count)) {
        if (!open) return;
        const picture = await pdf
          .thumbnail(page, THUMBNAIL_SIDE)
          .catch(() => null);
        if (open) setPictures((p) => ({ ...p, [page]: picture }));
      }
    }
    void drawAll();
    return () => {
      open = false;
    };
  }, [pdf, count]);

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-2xl" data-testid="pdf-page-dialog">
        <DialogHeader>
          <DialogTitle>Which page is the floor plan?</DialogTitle>
          <DialogDescription className="break-words">
            {fileName} has {pdf.pageCount} pages
            {pdf.pageCount > count ? `; these are the first ${count}` : ""}.
          </DialogDescription>
        </DialogHeader>
        <div className="-m-1 grid max-h-[60vh] grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-3">
          {pageNumbers(count).map((page) => (
            <button
              key={page}
              type="button"
              onClick={() => onChoose(page)}
              data-testid={`pdf-page-${page}`}
              className="grid gap-1.5 rounded-md border p-2 text-sm transition-colors hover:border-brand hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex h-36 items-center justify-center text-xs text-muted-foreground">
                {pictures[page] ? (
                  <img
                    src={pictures[page]}
                    alt=""
                    className="max-h-full max-w-full border bg-white"
                  />
                ) : pictures[page] === null ? (
                  "No preview"
                ) : (
                  "Loading"
                )}
              </span>
              Page {page}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
