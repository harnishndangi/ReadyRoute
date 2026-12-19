import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb, getHospitalsWithReadiness, getIncidentDetail } from "@/lib/db";
import { emitEvent } from "@/lib/events";
import {
  appendAudit,
  closeIncident,
  confirmIncidentRecommendation,
  generateRecommendationForIncident,
  reassignIncidentHospital,
  runWatchdogTick,
} from "@/lib/services";
import { incidentActionSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession([
    "dispatcher",
    "clinical_lead",
    "admin",
  ]);
  if ("response" in auth) return auth.response;

  runWatchdogTick();

  const { id } = await context.params;
  const detail = getIncidentDetail(id);
  if (!detail) {
    return NextResponse.json({ error: "Incident not found." }, { status: 404 });
  }

  return NextResponse.json({
    incident: detail,
    hospitals: getHospitalsWithReadiness(),
    updatedAt: new Date().toISOString(),
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["dispatcher"]);
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const existing = getIncidentDetail(id);
  if (!existing) {
    return NextResponse.json({ error: "Incident not found." }, { status: 404 });
  }

  try {
    const body = await request.json();
    const parsed = incidentActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid action." },
        { status: 400 }
      );
    }

    const db = getDb();
    const data = parsed.data;

    if (data.action === "confirm") {
      const incident = await confirmIncidentRecommendation({
        session: auth.session,
        incidentId: id,
        hospitalId: data.hospitalId,
      });
      return NextResponse.json({ ok: true, incident });
    }

    if (data.action === "reassign") {
      const incident = await reassignIncidentHospital({
        session: auth.session,
        incidentId: id,
        hospitalId: data.hospitalId,
        reason: data.reason,
      });
      return NextResponse.json({ ok: true, incident });
    }

    if (data.action === "reevaluate") {
      const res = await generateRecommendationForIncident({
        incidentId: id,
        trigger: "dispatcher_request",
        actor: {
          id: auth.session.userId,
          role: auth.session.role,
          label: auth.session.displayName,
        },
        bypassFreeze: true,
      });
      return NextResponse.json({
        ok: true,
        skippedDueToFreeze: res.skippedDueToFreeze,
        incident: res.detail,
      });
    }

    if (data.action === "merge") {
      const nowIso = new Date().toISOString();
      db.prepare(
        "UPDATE incidents SET status = 'merged', merged_into = ?, updated_at = ? WHERE id = ?"
      ).run(data.targetIncidentId, nowIso, id);
      appendAudit({
        actorId: auth.session.userId,
        actorRole: auth.session.role,
        actorLabel: auth.session.displayName,
        eventType: "INCIDENT_MERGED",
        incidentId: id,
        payload: { mergedInto: data.targetIncidentId },
      });
      emitEvent({ type: "incident.updated", incidentId: id });
      return NextResponse.json({ ok: true, incident: getIncidentDetail(id) });
    }

    if (data.action === "dismiss_duplicate") {
      db.prepare(
        "UPDATE incidents SET duplicate_dismissed = 1, updated_at = ? WHERE id = ?"
      ).run(new Date().toISOString(), id);
      appendAudit({
        actorId: auth.session.userId,
        actorRole: auth.session.role,
        actorLabel: auth.session.displayName,
        eventType: "INCIDENT_DUPLICATE_DISMISSED",
        incidentId: id,
        payload: { message: "Dispatcher confirmed incidents are separate." },
      });
      emitEvent({ type: "incident.updated", incidentId: id });
      return NextResponse.json({ ok: true, incident: getIncidentDetail(id) });
    }

    if (data.action === "mark_arrived") {
      db.prepare(
        "UPDATE incidents SET status = 'arrived', updated_at = ? WHERE id = ?"
      ).run(new Date().toISOString(), id);
      emitEvent({ type: "incident.updated", incidentId: id });
      return NextResponse.json({ ok: true, incident: getIncidentDetail(id) });
    }

    if (data.action === "close") {
      const incident = closeIncident({
        session: auth.session,
        incidentId: id,
        outcomeCategory: data.outcomeCategory,
        outcomeHospitalId: data.outcomeHospitalId,
      });
      return NextResponse.json({ ok: true, incident });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Action failed." },
      { status: 400 }
    );
  }
}
