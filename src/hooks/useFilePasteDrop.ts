"use client";
/**
 * useFilePasteDrop - files pasted or dropped anywhere on the page.
 *
 * A paste into a text field stays a normal paste. Nothing happens while a
 * dialog is open or a measurement runs; a dropped file is still caught
 * then, or the browser would leave the app to open it.
 */
import { useEffect, useEffectEvent, useState } from "react";

const EDITABLE =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

const dialogIsOpen = () =>
  document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;

/** Ask the server: a measurement may have been started in another tab. */
async function isMeasuring(): Promise<boolean> {
  try {
    const res = await fetch("/api/start-task?action=status");
    return res.ok && (await res.json()).job !== null;
  } catch {
    return false; // adding the file will say that the app doesn't answer
  }
}

/** Calls onFiles; `dropping` is true while files are held over the page. */
export function useFilePasteDrop(
  onFiles: (files: File[], how: "paste" | "drop") => void,
): { dropping: boolean } {
  const [dropping, setDropping] = useState(false);

  const add = useEffectEvent(async (files: File[], how: "paste" | "drop") => {
    if (files.length === 0 || dialogIsOpen() || (await isMeasuring())) return;
    onFiles(files, how);
  });

  useEffect(() => {
    // Something dragged from this page (a heat map) is not a new file
    let fromPage = false;
    // Counts drags, so a slow answer can't light up a drag that has ended
    let drag = 0;
    let over = false;

    const hasFiles = (e: DragEvent) =>
      !fromPage && !!e.dataTransfer?.types.includes("Files");
    const end = () => {
      drag += 1;
      over = false;
      setDropping(false);
    };

    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest(EDITABLE)) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length > 0) void add(files, "paste");
    };
    const onDragStart = () => {
      fromPage = true;
    };
    const onDragEnd = () => {
      fromPage = false;
    };
    const onDragOver = async (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (over) return;
      over = true;
      drag += 1;
      const thisDrag = drag;
      if (dialogIsOpen() || (await isMeasuring())) return;
      if (thisDrag === drag) setDropping(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) end(); // left the window
    };
    const onDrop = (e: DragEvent) => {
      if (hasFiles(e)) {
        e.preventDefault();
        void add([...(e.dataTransfer?.files ?? [])], "drop");
      }
      end();
    };

    window.addEventListener("paste", onPaste);
    window.addEventListener("dragstart", onDragStart);
    window.addEventListener("dragend", onDragEnd);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("dragstart", onDragStart);
      window.removeEventListener("dragend", onDragEnd);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  return { dropping };
}
