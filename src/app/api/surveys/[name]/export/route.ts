/**
 * GET /api/surveys/[name]/export - the survey with its floor plan image
 * inside, as one JSON file (lib/survey-transfer.ts). Without
 * `floorplanImage` if the image is gone. 404 if there is no survey.
 */
import { NextRequest, NextResponse } from "next/server";
import { jsonError, storeErrorResponse } from "@/lib/api-helpers";
import { exportSurvey } from "@/lib/survey-transfer";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ name: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  const { name } = await params;
  try {
    const survey = await exportSurvey(name);
    return survey
      ? NextResponse.json(survey)
      : jsonError(404, "Survey not found");
  } catch (err) {
    return storeErrorResponse(err, "Unable to export the survey");
  }
}
