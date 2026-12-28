import { describe, expect, it } from "vitest";
import { canOpenDataFolder, openFolderCommand } from "@/lib/data-folder";

describe("opening the data folder", () => {
  it("is only for a browser on the same computer", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      expect(canOpenDataFolder(host, false)).toBe(true);
      expect(canOpenDataFolder(host, true)).toBe(false); // Docker
    }
    for (const host of ["192.168.1.5", "nas.local", "localhost.evil.com"]) {
      expect(canOpenDataFolder(host, false)).toBe(false);
    }
  });

  it("uses the file manager of each system", () => {
    expect(openFolderCommand("darwin")).toBe("open");
    expect(openFolderCommand("win32")).toBe("explorer.exe");
    expect(openFolderCommand("linux")).toBe("xdg-open");
  });
});
