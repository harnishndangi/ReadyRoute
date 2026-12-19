import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import {
  getHospitalsWithReadiness,
  getIncidentDetail,
  listIncidents,
} from "@/lib/db";
import { runWatchdogTick } from "@/lib/services";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiSession(["crew"]);
  if ("response" in auth) return auth.response;

  runWatchdogTick();

  const ambulanceId = auth.session.ambulanceId;
  const all = listIncidents().filter(
    (inc) => inc.status !== "closed" && inc.status !== "merged"
  );

  // Prefer active incident assigned to this crew's ambulance; fall back to any assigned/open incident
  const matching =
    all.find(
      (inc) =>
        inc.ambulanceId === ambulanceId && inc.status !== "pending_confirmation"
    ) ??
    all.find((inc) => inc.ambulanceId === ambulanceId) ??
    null;

  const hospitals = getHospitalsWithReadiness();
  const detail = matching ? getIncidentDetail(matching.id) : null;

  return NextResponse.json({
    incident: detail,
    hospitals,
    ambulanceId,
    syncedAt: new Date().toISOString(),
  });
}
