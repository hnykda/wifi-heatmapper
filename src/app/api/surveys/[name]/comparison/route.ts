/**
 * /api/surveys/[name]/comparison - compare before and after a change
 *
 * POST   -> keep every point's reading as its "before" (replaces an earlier
 *           one); measuring a point again then leaves that in place
 * DELETE -> forget the "before" readings
 *
 * Both return the survey. Neither changes the current readings.
 */
import { NextRequest, NextResponse } from "next/server";
import * as store from "@/lib/survey-store";
import { setComparison } from "@/lib/survey-ops";
import { storeErrorResponse } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ name: string }> };

async function change({ params }: Context, on: boolean) {
  const { name } = await params;
  try {
    const survey = await store.mutate(name, (s) => setComparison(s, on));
    return NextResponse.json(survey);
  } catch (err) {
    return storeErrorResponse(err, "Unable to change the comparison");
  }
}

export function POST(_request: NextRequest, context: Context) {
  return change(context, true);
}

export function DELETE(_request: NextRequest, context: Context) {
  return change(context, false);
}
