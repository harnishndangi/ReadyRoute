import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import {
  getAmbulances,
  getDb,
  getHospitalsWithReadiness,
  getTrafficMode,
  listIncidents,
} from "@/lib/db";
import { getTrafficFactor, haversineMeters } from "@/lib/routing";
import {
  createIncidentWithRecommendation,
  runWatchdogTick,
} from "@/lib/services";
import { createIncidentSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireApiSession([
    "dispatcher",
    "clinical_lead",
    "admin",
  ]);
  if ("response" in auth) return auth.response;

  runWatchdogTick();

  const url = new URL(request.url);
  const statusFilter = url.searchParams.get("status");
  const zoneFilter = url.searchParams.get("zone");

  const db = getDb();
  let incidents = listIncidents(db);

  // FR-51: Attach possible duplicate candidates (within 300 m and 10 min)
  const openList = incidents.filter(
    (inc) => inc.status !== "closed" && inc.status !== "merged"
  );
  incidents = incidents.map((inc) => {
    if (inc.status === "closed" || inc.duplicateDismissed) return inc;
    const candidates = openList
      .filter((other) => other.id !== inc.id)
      .map((other) => {
        const dist = haversineMeters(inc.lat, inc.lng, other.lat, other.lng);
        const dtMin =
          Math.abs(
            new Date(inc.createdAt).getTime() -
              new Date(other.createdAt).getTime()
          ) / 60_000;
        return { other, dist, dtMin };
      })
      .filter((c) => c.dist <= 300 && c.dtMin <= 10)
      .map((c) => ({
        id: c.other.id,
        distanceMeters: Math.round(c.dist),
        createdAt: c.other.createdAt,
        emergencyType: c.other.emergencyType,
      }));
    return { ...inc, duplicateCandidates: candidates };
  });

  if (statusFilter && statusFilter !== "all") {
    incidents = incidents.filter((inc) => inc.status === statusFilter);
  }
  if (zoneFilter && zoneFilter !== "all") {
    incidents = incidents.filter((inc) => inc.zone === zoneFilter);
  }

  const hospitals = getHospitalsWithReadiness(db);
  const ambulances = getAmbulances(db);
  const trafficMode = getTrafficMode(db);

  return NextResponse.json({
    incidents,
    hospitals,
    ambulances,
    trafficMode,
    trafficFactor: getTrafficFactor(trafficMode),
    updatedAt: new Date().toISOString(),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["dispatcher"]);
  if ("response" in auth) return auth.response;

  try {
    const body = await request.json();
    const parsed = createIncidentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid incident data." },
        { status: 400 }
      );
    }

    const detail = await createIncidentWithRecommendation({
      session: auth.session,
      ...parsed.data,
    });

    return NextResponse.json({ ok: true, incident: detail }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create incident." },
      { status: 400 }
    );
  }
}
