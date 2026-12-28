/**
 * POST /api/data-folder - open the data folder in Finder, Explorer or the
 * file manager of the computer the app runs on (the About window). Takes no
 * path: it only ever opens the app's own folder. 403 for a browser on
 * another computer, where the window would open unseen, and in Docker.
 */
import { NextRequest, NextResponse } from "next/server";
import { getAppStatus } from "@/lib/app-info";
import { jsonError } from "@/lib/api-helpers";
import { canOpenDataFolder, openFolderCommand } from "@/lib/data-folder";
import { getLogger } from "@/lib/logger";
import { execAsync } from "@/lib/server-utils";

export const dynamic = "force-dynamic";
const logger = getLogger("data-folder");

export async function POST(request: NextRequest) {
  const { docker, mockMode, dataDir } = await getAppStatus();
  const { hostname } = new URL(`http://${request.headers.get("host")}`);
  if (!canOpenDataFolder(hostname, docker)) {
    return jsonError(403, "The folder is on the computer the app runs on.");
  }
  if (mockMode) return NextResponse.json({ opened: dataDir });
  try {
    await execAsync(openFolderCommand(process.platform), [dataDir]);
  } catch (err) {
    // Explorer exits with 1 even when it has opened the folder
    if (process.platform !== "win32") {
      logger.error(`Could not open ${dataDir}: ${err}`);
      return jsonError(500, "The folder could not be opened.");
    }
  }
  return NextResponse.json({ opened: dataDir });
}
