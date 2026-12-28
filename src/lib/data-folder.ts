/** data-folder.ts - opening the data folder from the About window. */

/** Only for a browser on the same computer as the app, and not in Docker. */
export function canOpenDataFolder(hostname: string, docker: boolean): boolean {
  return !docker && /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i.test(hostname);
}

/** The program that opens a folder given as its only argument. */
export function openFolderCommand(platform: NodeJS.Platform): string {
  if (platform === "darwin") return "open";
  return platform === "win32" ? "explorer.exe" : "xdg-open";
}
