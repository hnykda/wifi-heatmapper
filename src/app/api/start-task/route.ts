/**
 * start-task API - /api/start-task?action=... (see lib/measurement-job.ts)
 * - POST action=start  { survey, x, y, settings, pointId? } -> { jobId, job };
 *        409 { error, jobId, job } while another measurement runs. With
 *        pointId that point is measured again: its reading is replaced
 * - POST action=stop   { jobId? } -> { stopped }; stops that job (or the
 *        running one) at once, killing a running iperf3
 * - POST action=save-no-signal { jobId } -> { job }; saves the spot of a
 *        job that failed because Wi-Fi is not connected (409 for others)
 * - GET  action=status&id=<jobId> -> the job (404 if unknown);
 *        without id: { job } for the running job, or { job: null }
 * When a job finishes, the server has saved the point; the "done" event
 * and the status carry its id. A start with an empty sudoerPassword (the
 * MCP server's) uses the password the Settings tab gave the server.
 */
import { NextRequest, NextResponse } from "next/server";
import {
  currentJob,
  getJob,
  saveNoSignal,
  startMeasurement,
  stopMeasurement,
} from "@/lib/measurement-job";
import { jsonError, readBody, storeErrorResponse } from "@/lib/api-helpers";
import { saveNoSignalSchema, startTaskSchema } from "@/lib/schema";
import { getLogger } from "@/lib/logger";
import { sudoPasswordFor } from "@/lib/sudo-session";
const logger = getLogger("start-task");

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");
  if (action !== "status") {
    return jsonError(400, `Invalid action "${action}"`);
  }
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ job: currentJob() });
  const job = getJob(id);
  return job
    ? NextResponse.json(job)
    : jsonError(404, `No measurement "${id}"`);
}

export async function POST(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");

  if (action === "start") {
    const body = await readBody(req, startTaskSchema);
    if (!body.ok) return body.response;
    const { survey, x, y, pointId } = body.data;
    // a start without a password (an MCP agent's) uses the one the
    // Settings tab gave the server, if any (lib/sudo-session.ts)
    const settings = {
      ...body.data.settings,
      sudoerPassword: sudoPasswordFor(body.data.settings.sudoerPassword),
    };
    const { sudoerPassword: _pw, ...loggable } = settings;
    logger.debug(
      `action=start: ${survey} (${x}, ${y}) ${JSON.stringify(loggable)}`,
    );
    const started = await startMeasurement({
      survey,
      x,
      y,
      pointId,
      settings,
    });
    if (!started.ok) {
      return NextResponse.json(
        {
          error: "A measurement is already running. Wait for it to finish.",
          jobId: started.running.id,
          job: started.running,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ jobId: started.job.id, job: started.job });
  }

  if (action === "stop") {
    const body = await req.json().catch(() => ({}));
    const jobId =
      typeof body?.jobId === "string" && body.jobId ? body.jobId : undefined;
    return NextResponse.json({ stopped: stopMeasurement(jobId) });
  }

  if (action === "save-no-signal") {
    const body = await readBody(req, saveNoSignalSchema);
    if (!body.ok) return body.response;
    try {
      const job = await saveNoSignal(body.data.jobId);
      return job
        ? NextResponse.json({ job })
        : jsonError(409, "This spot can't be saved as no signal any more.");
    } catch (err) {
      return storeErrorResponse(err, "The point could not be saved");
    }
  }

  logger.debug(`Unexpected action received: ${action}`);
  return jsonError(400, `Invalid action "${action}"`);
}
