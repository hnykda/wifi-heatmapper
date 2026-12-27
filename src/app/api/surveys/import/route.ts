/**
 * POST /api/surveys/import - add an exported survey and its floor plan
 *
 * Body: the file "Export JSON" gives (see lib/survey-transfer.ts). Saved
 * under a free name, never over an existing floor plan or survey. Returns
 * the saved survey; its floorplanImageName is the name it got.
 * 400 if the file can't be used, 413 if it is too large.
 */
import { NextRequest, NextResponse } from "next/server";
import { jsonError, readTextUpTo, storeErrorResponse } from "@/lib/api-helpers";
import { MAX_SURVEY_FILE_BYTES, megabytes } from "@/lib/floorplan-files";
import { importSurvey } from "@/lib/survey-transfer";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const text = await readTextUpTo(request, MAX_SURVEY_FILE_BYTES);
  if (text === null) {
    return jsonError(
      413,
      `The file is too large (at most ${megabytes(MAX_SURVEY_FILE_BYTES)} MB)`,
    );
  }
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return jsonError(400, "This file is not a Wi-Fi Heatmapper survey");
  }
  try {
    return NextResponse.json(await importSurvey(file));
  } catch (err) {
    return storeErrorResponse(err, "Unable to import the survey");
  }
}
