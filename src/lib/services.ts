import crypto from "node:crypto";
import {
  getDb,
  getHospitalsWithReadiness,
  getIncidentDetail,
  getTrafficMode,
  listIncidents,
} from "./db";
import { emitEvent } from "./events";
import {
  FREEZE_SECONDS,
  PREALERT_UNACK_SECONDS,
  canAutoChangeAfterAcceptance,
  computeEffectiveTier,
  computeHospitalRanking,
  requiredResourcesForEmergency,
} from "./matching";
import { fetchRouteWithFallback, haversineMeters } from "./routing";
import type {
  AuthSession,
  DataTier,
  EmergencyType,
  IncidentDetail,
  OverrideReason,
  PreAlertState,
  ResourceKey,
  RouteGeometry,
  SeverityLevel,
  TrafficMode,
  UnableReason,
  UserRole,
} from "./types";

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
}

function nextIncidentId(): string {
  const db = getDb();
  const count = db
    .prepare("SELECT COUNT(*) as c FROM incidents")
    .get() as { c: number };
  return `INC-${String(1001 + count.c)}`;
}

export function appendAudit(params: {
  actorId: string;
  actorRole: UserRole | "system";
  actorLabel: string;
  eventType: string;
  incidentId?: string | null;
  hospitalId?: string | null;
  dataTier?: DataTier | null;
  payload: Record<string, unknown>;
  occurredAt?: string;
}): void {
  const db = getDb();
  const ts = params.occurredAt ?? new Date().toISOString();
  db.prepare(`
    INSERT INTO audit_events (
      id, occurred_at, actor_id, actor_role, actor_label, event_type,
      incident_id, hospital_id, data_tier, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId("AUD"),
    ts,
    params.actorId,
    params.actorRole,
    params.actorLabel,
    params.eventType,
    params.incidentId ?? null,
    params.hospitalId ?? null,
    params.dataTier ?? null,
    JSON.stringify(params.payload)
  );
  emitEvent({
    type: "audit.created",
    incidentId: params.incidentId ?? undefined,
    hospitalId: params.hospitalId ?? undefined,
  });
}

async function computeRoutesForIncident(
  lat: number,
  lng: number,
  hospitals = getHospitalsWithReadiness()
): Promise<Record<string, RouteGeometry>> {
  const entries = await Promise.all(
    hospitals.map(async (h) => {
      const route = await fetchRouteWithFallback(lat, lng, h.lat, h.lng);
      return [h.id, route] as const;
    })
  );
  return Object.fromEntries(entries);
}

export async function generateRecommendationForIncident(params: {
  incidentId: string;
  trigger: string;
  actor: { id: string; role: UserRole | "system"; label: string };
  forceDefinitiveCare?: boolean;
  bypassFreeze?: boolean;
}): Promise<{ skippedDueToFreeze: boolean; detail: IncidentDetail | null }> {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM incidents WHERE id = ?")
    .get(params.incidentId) as
    | {
        id: string;
        emergency_type: EmergencyType;
        severity: SeverityLevel;
        lat: number;
        lng: number;
        status: string;
        frozen_until: string | null;
        recommended_hospital_id: string | null;
        assigned_hospital_id: string | null;
        accepted_hospital_id: string | null;
        stabilisation_active: number;
      }
    | undefined;

  if (!row || row.status === "closed" || row.status === "merged") {
    return { skippedDueToFreeze: false, detail: getIncidentDetail(params.incidentId) };
  }

  // FR-08: 60-second freeze rule unless safety trigger
  if (
    !params.bypassFreeze &&
    !canAutoChangeAfterAcceptance({
      frozenUntilIso: row.frozen_until,
      trigger: params.trigger,
    })
  ) {
    return { skippedDueToFreeze: true, detail: getIncidentDetail(params.incidentId) };
  }

  const hospitals = getHospitalsWithReadiness(db);
  const routes = await computeRoutesForIncident(row.lat, row.lng, hospitals);
  const trafficMode = getTrafficMode(db);
  const ranking = computeHospitalRanking({
    hospitals,
    routesByHospitalId: routes,
    emergencyType: row.emergency_type,
    severity: row.severity,
    trafficMode,
    forceDefinitiveCare: params.forceDefinitiveCare,
  });

  const latestRec = db
    .prepare(
      "SELECT id, version FROM recommendations WHERE incident_id = ? ORDER BY version DESC LIMIT 1"
    )
    .get(params.incidentId) as { id: string; version: number } | undefined;

  const nextVersion = (latestRec?.version ?? 0) + 1;
  const recId = newId("REC");
  const nowIso = new Date().toISOString();

  db.prepare(`
    INSERT INTO recommendations (
      id, incident_id, version, recommended_hospital_id, payload_json, reason,
      critical_override, critical_override_mode, requires_confirmation,
      traffic_mode, traffic_factor, trigger, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    recId,
    params.incidentId,
    nextVersion,
    ranking.recommended?.hospitalId ?? null,
    JSON.stringify({
      recommended: ranking.recommended,
      backups: ranking.backups,
      estimatedCandidates: ranking.estimatedCandidates,
      excluded: ranking.excluded,
    }),
    ranking.reason,
    ranking.criticalOverride ? 1 : 0,
    ranking.criticalOverrideMode,
    ranking.requiresDispatcherConfirmation ? 1 : 0,
    trafficMode,
    ranking.trafficFactor,
    params.trigger,
    nowIso
  );

  if (latestRec) {
    db.prepare("UPDATE recommendations SET superseded_by = ? WHERE id = ?").run(
      recId,
      latestRec.id
    );
  }

  const prevRecommended = row.recommended_hospital_id;
  const nextRecommended = ranking.recommended?.hospitalId ?? null;
  const isStabilisation = ranking.criticalOverrideMode === "stabilisation";

  db.prepare(`
    UPDATE incidents
    SET recommended_hospital_id = ?,
        stabilisation_active = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    nextRecommended,
    isStabilisation ? 1 : 0,
    nowIso,
    params.incidentId
  );

  // If hospital changed during active transport/assignment because of intake closure / resource drop / status change,
  // expose the new recommendation to crew while retaining assigned_hospital_id until crew accepts/overrides.
  const isReeval = nextVersion > 1;
  appendAudit({
    actorId: params.actor.id,
    actorRole: params.actor.role,
    actorLabel: params.actor.label,
    eventType: isReeval ? "RECOMMENDATION_REEVALUATED" : "RECOMMENDATION_CREATED",
    incidentId: params.incidentId,
    hospitalId: nextRecommended,
    dataTier: ranking.recommended?.effectiveTier ?? null,
    payload: {
      version: nextVersion,
      trigger: params.trigger,
      previousHospitalId: prevRecommended,
      recommendedHospitalId: nextRecommended,
      recommendedCode: ranking.recommended?.code ?? null,
      totalMinutes: ranking.recommended?.totalMinutes ?? null,
      criticalOverride: ranking.criticalOverride,
      criticalOverrideMode: ranking.criticalOverrideMode,
      requiresDispatcherConfirmation: ranking.requiresDispatcherConfirmation,
      reason: ranking.reason,
      excludedCount: ranking.excluded.length,
    },
  });

  emitEvent({
    type: "incident.updated",
    incidentId: params.incidentId,
    message: ranking.reason,
  });

  return { skippedDueToFreeze: false, detail: getIncidentDetail(params.incidentId) };
}

export async function createIncidentWithRecommendation(params: {
  session: AuthSession;
  emergencyType: EmergencyType;
  severity: SeverityLevel;
  locationLabel: string;
  lat: number;
  lng: number;
  zone: string;
  patientCount: number;
  ambulanceId?: string;
}): Promise<IncidentDetail> {
  const db = getDb();
  const id = nextIncidentId();
  const nowIso = new Date().toISOString();
  const ambulanceId = params.ambulanceId ?? "AMB-108-04";

  // FR-51: Duplicate detection (within 300 m and 10 min)
  const recentOpen = db
    .prepare(
      "SELECT id, lat, lng, created_at, emergency_type FROM incidents WHERE status NOT IN ('closed', 'merged')"
    )
    .all() as Array<{
    id: string;
    lat: number;
    lng: number;
    created_at: string;
    emergency_type: EmergencyType;
  }>;

  let duplicateOfId: string | null = null;
  for (const inc of recentOpen) {
    const ageMin = (Date.now() - new Date(inc.created_at).getTime()) / 60_000;
    const dist = haversineMeters(params.lat, params.lng, inc.lat, inc.lng);
    if (ageMin <= 10 && dist <= 300) {
      duplicateOfId = inc.id;
      break;
    }
  }

  db.prepare(`
    INSERT INTO incidents (
      id, emergency_type, severity, location_label, lat, lng, zone, patient_count,
      status, ambulance_id, duplicate_of_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_confirmation', ?, ?, ?, ?)
  `).run(
    id,
    params.emergencyType,
    params.severity,
    params.locationLabel,
    params.lat,
    params.lng,
    params.zone,
    params.patientCount,
    ambulanceId,
    duplicateOfId,
    nowIso,
    nowIso
  );

  // Move ambulance to incident location for clean map visuals
  db.prepare(
    "UPDATE ambulances SET lat = ?, lng = ?, status = 'dispatched', last_seen_at = ? WHERE id = ?"
  ).run(params.lat, params.lng, nowIso, ambulanceId);

  appendAudit({
    actorId: params.session.userId,
    actorRole: params.session.role,
    actorLabel: params.session.displayName,
    eventType: "INCIDENT_CREATED",
    incidentId: id,
    payload: {
      emergencyType: params.emergencyType,
      severity: params.severity,
      locationLabel: params.locationLabel,
      zone: params.zone,
      patientCount: params.patientCount,
      ambulanceId,
      possibleDuplicateOf: duplicateOfId,
    },
  });

  const { detail } = await generateRecommendationForIncident({
    incidentId: id,
    trigger: "incident_created",
    actor: {
      id: params.session.userId,
      role: params.session.role,
      label: params.session.displayName,
    },
    bypassFreeze: true,
  });

  return detail!;
}

export async function confirmIncidentRecommendation(params: {
  session: AuthSession;
  incidentId: string;
  hospitalId?: string;
}): Promise<IncidentDetail> {
  const db = getDb();
  const detail = getIncidentDetail(params.incidentId);
  if (!detail) throw new Error("Incident not found");

  const chosenHospitalId =
    params.hospitalId ??
    detail.recommendedHospitalId ??
    detail.recommendation?.recommendedHospitalId;
  if (!chosenHospitalId) {
    throw new Error("No eligible hospital available to confirm");
  }

  const hospital = getHospitalsWithReadiness(db).find(
    (h) => h.id === chosenHospitalId
  );
  if (!hospital) throw new Error("Hospital not found");

  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE incidents
    SET assigned_hospital_id = ?,
        status = CASE WHEN status = 'pending_confirmation' THEN 'assigned' ELSE status END,
        updated_at = ?
    WHERE id = ?
  `).run(chosenHospitalId, nowIso, params.incidentId);

  db.prepare(`
    INSERT INTO decisions (
      id, incident_id, actor_id, actor_role, actor_label, action,
      hospital_id, previous_hospital_id, reason_code, note, created_at
    ) VALUES (?, ?, ?, ?, ?, 'confirm', ?, ?, NULL, NULL, ?)
  `).run(
    newId("DEC"),
    params.incidentId,
    params.session.userId,
    params.session.role,
    params.session.displayName,
    chosenHospitalId,
    detail.assignedHospitalId,
    nowIso
  );

  appendAudit({
    actorId: params.session.userId,
    actorRole: params.session.role,
    actorLabel: params.session.displayName,
    eventType: "DISPATCHER_CONFIRMED",
    incidentId: params.incidentId,
    hospitalId: chosenHospitalId,
    dataTier: hospital.effectiveTier,
    payload: {
      hospitalCode: hospital.code,
      hospitalName: hospital.name,
      requiresTier3Confirmation:
        detail.recommendation?.requiresDispatcherConfirmation ?? false,
    },
  });

  emitEvent({
    type: "incident.updated",
    incidentId: params.incidentId,
    hospitalId: chosenHospitalId,
    message: `Assigned ${hospital.code} and sent to crew.`,
  });

  return getIncidentDetail(params.incidentId)!;
}

export async function reassignIncidentHospital(params: {
  session: AuthSession;
  incidentId: string;
  hospitalId: string;
  reason: string;
}): Promise<IncidentDetail> {
  const db = getDb();
  const detail = getIncidentDetail(params.incidentId);
  if (!detail) throw new Error("Incident not found");

  const hospital = getHospitalsWithReadiness(db).find(
    (h) => h.id === params.hospitalId
  );
  if (!hospital) throw new Error("Hospital not found");

  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE incidents
    SET assigned_hospital_id = ?,
        status = CASE WHEN status = 'pending_confirmation' THEN 'assigned' ELSE status END,
        updated_at = ?
    WHERE id = ?
  `).run(params.hospitalId, nowIso, params.incidentId);

  db.prepare(`
    INSERT INTO decisions (
      id, incident_id, actor_id, actor_role, actor_label, action,
      hospital_id, previous_hospital_id, reason_code, note, created_at
    ) VALUES (?, ?, ?, ?, ?, 'reassign', ?, ?, 'dispatcher_reassign', ?, ?)
  `).run(
    newId("DEC"),
    params.incidentId,
    params.session.userId,
    params.session.role,
    params.session.displayName,
    params.hospitalId,
    detail.assignedHospitalId ?? detail.recommendedHospitalId,
    params.reason,
    nowIso
  );

  appendAudit({
    actorId: params.session.userId,
    actorRole: params.session.role,
    actorLabel: params.session.displayName,
    eventType: "DISPATCHER_REASSIGNED",
    incidentId: params.incidentId,
    hospitalId: params.hospitalId,
    dataTier: hospital.effectiveTier,
    payload: {
      previousHospitalId: detail.assignedHospitalId ?? detail.recommendedHospitalId,
      hospitalCode: hospital.code,
      reason: params.reason,
    },
  });

  emitEvent({
    type: "incident.updated",
    incidentId: params.incidentId,
    hospitalId: params.hospitalId,
  });

  return getIncidentDetail(params.incidentId)!;
}

/**
 * FR-30: Creates minimal-data pre-alert containing ONLY Section 10.7 fields.
 */
async function createPreAlert(params: {
  incidentId: string;
  hospitalId: string;
  session: AuthSession;
}): Promise<void> {
  const db = getDb();
  const detail = getIncidentDetail(params.incidentId);
  if (!detail) return;
  const hospitals = getHospitalsWithReadiness(db);
  const hospital = hospitals.find((h) => h.id === params.hospitalId);
  if (!hospital) return;

  const route = await fetchRouteWithFallback(
    detail.lat,
    detail.lng,
    hospital.lat,
    hospital.lng
  );
  const trafficMode = getTrafficMode(db);
  const factor = trafficMode === "heavy" ? 1.8 : trafficMode === "peak" ? 1.45 : 1.0;
  const etaMinutes = Math.max(1, Math.round((route.durationSeconds * factor) / 60));
  const nowIso = new Date().toISOString();
  const reqResources = requiredResourcesForEmergency(
    detail.emergencyType,
    detail.stabilisationActive
  );

  const conditionCategory =
    detail.emergencyType === "cardiac"
      ? "Acute cardiac"
      : detail.emergencyType === "stroke"
        ? "Suspected stroke"
        : detail.emergencyType === "trauma"
          ? "Major trauma"
          : "Obstetric emergency";

  const alertId = newId("PA");
  db.prepare(`
    INSERT INTO pre_alerts (
      id, incident_id, hospital_id, emergency_type, condition_category, severity,
      eta_minutes, required_resources_json, ambulance_id, state,
      sent_at, updated_at, unack_alert_triggered, eta_updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?, 0, ?)
  `).run(
    alertId,
    detail.id,
    hospital.id,
    detail.emergencyType,
    conditionCategory,
    detail.severity,
    etaMinutes,
    JSON.stringify(reqResources),
    detail.ambulanceId,
    nowIso,
    nowIso,
    nowIso
  );

  // FR-90: Only non-personal fields in audit payload
  appendAudit({
    actorId: params.session.userId,
    actorRole: params.session.role,
    actorLabel: params.session.displayName,
    eventType: "PREALERT_SENT",
    incidentId: detail.id,
    hospitalId: hospital.id,
    dataTier: hospital.effectiveTier,
    payload: {
      preAlertId: alertId,
      conditionCategory,
      severity: detail.severity,
      etaMinutes,
      requiredResources: reqResources,
      ambulanceId: detail.ambulanceId,
    },
  });

  emitEvent({
    type: "prealert.updated",
    incidentId: detail.id,
    hospitalId: hospital.id,
    message: `New pre-alert for ${detail.id} (${conditionCategory}, ETA ${etaMinutes} min).`,
  });
}

function getCachedClientAction(clientActionId?: string): Record<string, unknown> | null {
  if (!clientActionId) return null;
  const db = getDb();
  const row = db
    .prepare(
      "SELECT response_json FROM processed_client_actions WHERE client_action_id = ?"
    )
    .get(clientActionId) as { response_json: string } | undefined;
  if (!row) return null;
  return JSON.parse(row.response_json) as Record<string, unknown>;
}

function saveClientAction(
  clientActionId: string | undefined,
  actionType: string,
  incidentId: string,
  response: Record<string, unknown>
): void {
  if (!clientActionId) return;
  const db = getDb();
  db.prepare(`
    INSERT OR IGNORE INTO processed_client_actions (
      client_action_id, action_type, incident_id, response_json, processed_at
    ) VALUES (?, ?, ?, ?, ?)
  `).run(
    clientActionId,
    actionType,
    incidentId,
    JSON.stringify(response),
    new Date().toISOString()
  );
}

export async function crewAcceptIncident(params: {
  session: AuthSession;
  incidentId: string;
  hospitalId: string;
  clientActionId?: string;
  occurredAt?: string;
}): Promise<{ duplicate: boolean; detail: IncidentDetail }> {
  const existing = getCachedClientAction(params.clientActionId);
  if (existing) {
    return { duplicate: true, detail: getIncidentDetail(params.incidentId)! };
  }

  const db = getDb();
  const detail = getIncidentDetail(params.incidentId);
  if (!detail) throw new Error("Incident not found");

  const hospital = getHospitalsWithReadiness(db).find(
    (h) => h.id === params.hospitalId
  );
  if (!hospital) throw new Error("Hospital not found");

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const frozenUntil = new Date(nowMs + FREEZE_SECONDS * 1000).toISOString();

  db.prepare(`
    UPDATE incidents
    SET accepted_hospital_id = ?,
        assigned_hospital_id = ?,
        accepted_at = ?,
        frozen_until = ?,
        status = 'en_route',
        updated_at = ?
    WHERE id = ?
  `).run(
    params.hospitalId,
    params.hospitalId,
    nowIso,
    frozenUntil,
    nowIso,
    params.incidentId
  );

  db.prepare(
    "UPDATE ambulances SET status = 'transporting', last_seen_at = ? WHERE id = ?"
  ).run(nowIso, detail.ambulanceId);

  db.prepare(`
    INSERT INTO decisions (
      id, incident_id, actor_id, actor_role, actor_label, action,
      hospital_id, previous_hospital_id, reason_code, note, client_action_id, created_at
    ) VALUES (?, ?, ?, ?, ?, 'accept', ?, ?, NULL, NULL, ?, ?)
  `).run(
    newId("DEC"),
    params.incidentId,
    params.session.userId,
    params.session.role,
    params.session.displayName,
    params.hospitalId,
    detail.acceptedHospitalId ?? detail.assignedHospitalId,
    params.clientActionId ?? null,
    params.occurredAt ?? nowIso
  );

  appendAudit({
    actorId: params.session.userId,
    actorRole: params.session.role,
    actorLabel: params.session.displayName,
    eventType: "CREW_ACCEPTED",
    incidentId: params.incidentId,
    hospitalId: params.hospitalId,
    dataTier: hospital.effectiveTier,
    occurredAt: params.occurredAt ?? nowIso,
    payload: {
      hospitalCode: hospital.code,
      hospitalName: hospital.name,
      frozenUntil,
      queuedOffline: Boolean(params.occurredAt),
    },
  });

  await createPreAlert({
    incidentId: params.incidentId,
    hospitalId: params.hospitalId,
    session: params.session,
  });

  emitEvent({
    type: "incident.updated",
    incidentId: params.incidentId,
    hospitalId: params.hospitalId,
    message: `Crew accepted ${hospital.code}.`,
  });

  const updated = getIncidentDetail(params.incidentId)!;
  saveClientAction(params.clientActionId, "accept", params.incidentId, {
    ok: true,
    incidentId: params.incidentId,
  });
  return { duplicate: false, detail: updated };
}

export async function crewOverrideIncident(params: {
  session: AuthSession;
  incidentId: string;
  hospitalId: string;
  reasonCode: OverrideReason;
  note?: string;
  clientActionId?: string;
  occurredAt?: string;
}): Promise<{ duplicate: boolean; detail: IncidentDetail }> {
  const existing = getCachedClientAction(params.clientActionId);
  if (existing) {
    return { duplicate: true, detail: getIncidentDetail(params.incidentId)! };
  }

  const db = getDb();
  const detail = getIncidentDetail(params.incidentId);
  if (!detail) throw new Error("Incident not found");

  const hospital = getHospitalsWithReadiness(db).find(
    (h) => h.id === params.hospitalId
  );
  if (!hospital) throw new Error("Hospital not found");

  const prevHospitalId =
    detail.acceptedHospitalId ??
    detail.assignedHospitalId ??
    detail.recommendedHospitalId;
  const nowIso = new Date().toISOString();

  // Keep server hospital readiness untouched (Flow D rule); crew choice recorded as separate event
  db.prepare(`
    UPDATE incidents
    SET assigned_hospital_id = ?,
        accepted_hospital_id = ?,
        status = CASE WHEN status IN ('pending_confirmation', 'assigned') THEN 'en_route' ELSE status END,
        updated_at = ?
    WHERE id = ?
  `).run(params.hospitalId, params.hospitalId, nowIso, params.incidentId);

  db.prepare(`
    INSERT INTO decisions (
      id, incident_id, actor_id, actor_role, actor_label, action,
      hospital_id, previous_hospital_id, reason_code, note, client_action_id, created_at
    ) VALUES (?, ?, ?, ?, ?, 'override', ?, ?, ?, ?, ?, ?)
  `).run(
    newId("DEC"),
    params.incidentId,
    params.session.userId,
    params.session.role,
    params.session.displayName,
    params.hospitalId,
    prevHospitalId,
    params.reasonCode,
    params.note?.slice(0, 140) ?? null,
    params.clientActionId ?? null,
    params.occurredAt ?? nowIso
  );

  appendAudit({
    actorId: params.session.userId,
    actorRole: params.session.role,
    actorLabel: params.session.displayName,
    eventType: "CREW_OVERRIDE",
    incidentId: params.incidentId,
    hospitalId: params.hospitalId,
    dataTier: hospital.effectiveTier,
    occurredAt: params.occurredAt ?? nowIso,
    payload: {
      previousHospitalId: prevHospitalId,
      newHospitalId: params.hospitalId,
      newHospitalCode: hospital.code,
      reasonCode: params.reasonCode,
      note: params.note?.slice(0, 140) ?? "",
      queuedOffline: Boolean(params.occurredAt),
    },
  });

  await createPreAlert({
    incidentId: params.incidentId,
    hospitalId: params.hospitalId,
    session: params.session,
  });

  emitEvent({
    type: "incident.updated",
    incidentId: params.incidentId,
    hospitalId: params.hospitalId,
    message: `Crew overrode destination to ${hospital.code} (${params.reasonCode}).`,
  });

  saveClientAction(params.clientActionId, "override", params.incidentId, {
    ok: true,
    incidentId: params.incidentId,
  });

  return { duplicate: false, detail: getIncidentDetail(params.incidentId)! };
}

export async function crewUpdatePatientStatus(params: {
  session: AuthSession;
  incidentId: string;
  severity?: SeverityLevel;
  stabilised?: boolean;
  clientActionId?: string;
  occurredAt?: string;
}): Promise<{ duplicate: boolean; detail: IncidentDetail }> {
  const existing = getCachedClientAction(params.clientActionId);
  if (existing) {
    return { duplicate: true, detail: getIncidentDetail(params.incidentId)! };
  }

  const db = getDb();
  const detail = getIncidentDetail(params.incidentId);
  if (!detail) throw new Error("Incident not found");

  const nowIso = new Date().toISOString();

  if (params.stabilised) {
    appendAudit({
      actorId: params.session.userId,
      actorRole: params.session.role,
      actorLabel: params.session.displayName,
      eventType: "CREW_STABILISED",
      incidentId: params.incidentId,
      occurredAt: params.occurredAt ?? nowIso,
      payload: {
        message: "Patient stabilised; re-evaluating for definitive care.",
      },
    });
    const { detail: updated } = await generateRecommendationForIncident({
      incidentId: params.incidentId,
      trigger: "crew_stabilised",
      actor: {
        id: params.session.userId,
        role: params.session.role,
        label: params.session.displayName,
      },
      forceDefinitiveCare: true,
      bypassFreeze: true,
    });
    saveClientAction(params.clientActionId, "stabilised", params.incidentId, {
      ok: true,
    });
    return { duplicate: false, detail: updated! };
  }

  if (params.severity && params.severity !== detail.severity) {
    const previousSeverity = detail.severity;
    db.prepare(
      "UPDATE incidents SET severity = ?, updated_at = ? WHERE id = ?"
    ).run(params.severity, nowIso, params.incidentId);

    appendAudit({
      actorId: params.session.userId,
      actorRole: params.session.role,
      actorLabel: params.session.displayName,
      eventType: "CREW_STATUS_CHANGED",
      incidentId: params.incidentId,
      occurredAt: params.occurredAt ?? nowIso,
      payload: {
        previousSeverity,
        newSeverity: params.severity,
        criticalOverrideTriggered:
          params.severity === "unstable" || params.severity === "arrest",
      },
    });

    const { detail: updated } = await generateRecommendationForIncident({
      incidentId: params.incidentId,
      trigger: "patient_status_changed",
      actor: {
        id: params.session.userId,
        role: params.session.role,
        label: params.session.displayName,
      },
      bypassFreeze: true,
    });
    saveClientAction(params.clientActionId, "status", params.incidentId, {
      ok: true,
    });
    return { duplicate: false, detail: updated! };
  }

  return { duplicate: false, detail };
}

export async function reevaluateActiveIncidentsForHospital(params: {
  hospitalId: string;
  trigger: string;
  actor: { id: string; role: UserRole | "system"; label: string };
}): Promise<number> {
  const incidents = listIncidents().filter(
    (inc) => inc.status !== "closed" && inc.status !== "merged"
  );
  let count = 0;
  for (const inc of incidents) {
    await generateRecommendationForIncident({
      incidentId: inc.id,
      trigger: params.trigger,
      actor: params.actor,
      bypassFreeze:
        params.trigger === "intake_closed" ||
        params.trigger === "resource_dropped_to_zero" ||
        params.trigger === "unable_to_receive",
    });
    count += 1;
  }
  return count;
}

export async function updateHospitalReadiness(params: {
  session: AuthSession;
  hospitalId: string;
  accepting?: boolean;
  expectedWaitMinutes?: number;
  confirmAll?: boolean;
  updates?: Array<{
    resource: ResourceKey;
    valueNum?: number | null;
    valueBool?: boolean | null;
    tier?: DataTier;
  }>;
}): Promise<void> {
  const db = getDb();
  const hospitals = getHospitalsWithReadiness(db);
  const hospital = hospitals.find((h) => h.id === params.hospitalId);
  if (!hospital) throw new Error("Hospital not found");

  const nowIso = new Date().toISOString();
  let trigger: string | null = null;

  if (typeof params.accepting === "boolean" && params.accepting !== hospital.accepting) {
    db.prepare(
      "UPDATE hospitals SET accepting = ?, last_updated_at = ?, tier = 'reported' WHERE id = ?"
    ).run(params.accepting ? 1 : 0, nowIso, params.hospitalId);

    appendAudit({
      actorId: params.session.userId,
      actorRole: params.session.role,
      actorLabel: params.session.displayName,
      eventType: "INTAKE_CHANGED",
      hospitalId: params.hospitalId,
      dataTier: "reported",
      payload: {
        hospitalCode: hospital.code,
        previousAccepting: hospital.accepting,
        accepting: params.accepting,
      },
    });
    trigger = params.accepting ? "intake_opened" : "intake_closed";
  }

  if (typeof params.expectedWaitMinutes === "number") {
    db.prepare(
      "UPDATE hospitals SET expected_wait_minutes = ?, last_updated_at = ? WHERE id = ?"
    ).run(params.expectedWaitMinutes, nowIso, params.hospitalId);
  }

  if (params.updates && params.updates.length > 0) {
    let resourceDroppedToZero = false;
    const stmt = db.prepare(`
      UPDATE readiness_records
      SET value_num = COALESCE(?, value_num),
          value_bool = COALESCE(?, value_bool),
          tier = ?,
          source = 'Duty desk portal (Tier 2)',
          updated_at = ?
      WHERE hospital_id = ? AND resource = ?
    `);
    for (const u of params.updates) {
      const nextBool =
        typeof u.valueBool === "boolean" ? (u.valueBool ? 1 : 0) : null;
      const nextNum = typeof u.valueNum === "number" ? u.valueNum : null;
      stmt.run(
        nextNum,
        nextBool,
        u.tier ?? "reported",
        nowIso,
        params.hospitalId,
        u.resource
      );
      if (nextNum === 0 || nextBool === 0) {
        resourceDroppedToZero = true;
      }
    }

    db.prepare(
      "UPDATE hospitals SET last_updated_at = ?, tier = 'reported', feed_source = 'Duty desk portal (Tier 2)' WHERE id = ?"
    ).run(nowIso, params.hospitalId);

    db.prepare(
      "UPDATE data_feeds SET last_seen_at = ?, health = 'healthy' WHERE hospital_id = ?"
    ).run(nowIso, params.hospitalId);

    appendAudit({
      actorId: params.session.userId,
      actorRole: params.session.role,
      actorLabel: params.session.displayName,
      eventType: "READINESS_UPDATED",
      hospitalId: params.hospitalId,
      dataTier: "reported",
      payload: {
        hospitalCode: hospital.code,
        updatedFields: params.updates,
      },
    });

    if (resourceDroppedToZero) {
      trigger = trigger ?? "resource_dropped_to_zero";
    } else {
      trigger = trigger ?? "readiness_updated";
    }
  }

  if (params.confirmAll) {
    // 1-tap 'Still correct' refreshes timestamp & tier without altering values
    db.prepare(
      "UPDATE readiness_records SET updated_at = ?, tier = CASE WHEN tier = 'estimated' THEN 'reported' ELSE tier END WHERE hospital_id = ?"
    ).run(nowIso, params.hospitalId);
    db.prepare(
      "UPDATE hospitals SET last_updated_at = ?, tier = CASE WHEN tier = 'estimated' THEN 'reported' ELSE tier END WHERE id = ?"
    ).run(nowIso, params.hospitalId);
    db.prepare(
      "UPDATE data_feeds SET last_seen_at = ?, health = 'healthy' WHERE hospital_id = ?"
    ).run(nowIso, params.hospitalId);

    appendAudit({
      actorId: params.session.userId,
      actorRole: params.session.role,
      actorLabel: params.session.displayName,
      eventType: "READINESS_CONFIRMED",
      hospitalId: params.hospitalId,
      dataTier: hospital.tier === "estimated" ? "reported" : hospital.tier,
      payload: {
        hospitalCode: hospital.code,
        message: "Staff confirmed all readiness values remain correct.",
      },
    });
  }

  emitEvent({
    type: "hospital.updated",
    hospitalId: params.hospitalId,
    message: `${hospital.code} readiness updated.`,
  });

  if (trigger) {
    await reevaluateActiveIncidentsForHospital({
      hospitalId: params.hospitalId,
      trigger,
      actor: {
        id: params.session.userId,
        role: params.session.role,
        label: params.session.displayName,
      },
    });
  }
}

export async function ingestSimulatedFeed(params: {
  actor: { id: string; role: UserRole | "system"; label: string };
  hospitalId: string;
  source: string;
  tier: DataTier;
  ageOffsetMinutes?: number;
  accepting?: boolean;
  expectedWaitMinutes?: number;
  resources?: Array<{
    resource: ResourceKey;
    valueNum?: number | null;
    valueBool?: boolean | null;
  }>;
}): Promise<void> {
  const db = getDb();
  const hospitals = getHospitalsWithReadiness(db);
  const hospital = hospitals.find((h) => h.id === params.hospitalId);
  if (!hospital) throw new Error("Hospital not found");

  const ts = new Date(
    Date.now() - (params.ageOffsetMinutes ?? 0) * 60_000
  ).toISOString();

  db.prepare(`
    UPDATE hospitals
    SET tier = ?,
        feed_source = ?,
        last_updated_at = ?,
        accepting = COALESCE(?, accepting),
        expected_wait_minutes = COALESCE(?, expected_wait_minutes)
    WHERE id = ?
  `).run(
    params.tier,
    params.source,
    ts,
    typeof params.accepting === "boolean" ? (params.accepting ? 1 : 0) : null,
    typeof params.expectedWaitMinutes === "number"
      ? params.expectedWaitMinutes
      : null,
    params.hospitalId
  );

  let dropped = false;
  if (params.resources?.length) {
    const stmt = db.prepare(`
      UPDATE readiness_records
      SET value_num = COALESCE(?, value_num),
          value_bool = COALESCE(?, value_bool),
          tier = ?,
          source = ?,
          updated_at = ?
      WHERE hospital_id = ? AND resource = ?
    `);
    for (const r of params.resources) {
      const nb = typeof r.valueBool === "boolean" ? (r.valueBool ? 1 : 0) : null;
      const nn = typeof r.valueNum === "number" ? r.valueNum : null;
      stmt.run(nn, nb, params.tier, params.source, ts, params.hospitalId, r.resource);
      if (nn === 0 || nb === 0) dropped = true;
    }
  } else {
    db.prepare(
      "UPDATE readiness_records SET tier = ?, source = ?, updated_at = ? WHERE hospital_id = ?"
    ).run(params.tier, params.source, ts, params.hospitalId);
  }

  const eff = computeEffectiveTier(params.tier, ts);
  db.prepare(
    "UPDATE data_feeds SET source_type = ?, last_seen_at = ?, health = ? WHERE hospital_id = ?"
  ).run(
    params.source,
    ts,
    eff.needsUpdate || eff.effectiveTier === "estimated" ? "stale" : "healthy",
    params.hospitalId
  );

  appendAudit({
    actorId: params.actor.id,
    actorRole: params.actor.role,
    actorLabel: params.actor.label,
    eventType: "FEED_INGESTED",
    hospitalId: params.hospitalId,
    dataTier: eff.effectiveTier,
    payload: {
      hospitalCode: hospital.code,
      source: params.source,
      declaredTier: params.tier,
      effectiveTier: eff.effectiveTier,
      ageOffsetMinutes: params.ageOffsetMinutes ?? 0,
      accepting: params.accepting,
    },
  });

  emitEvent({
    type: "hospital.updated",
    hospitalId: params.hospitalId,
  });

  if (params.accepting === false) {
    await reevaluateActiveIncidentsForHospital({
      hospitalId: params.hospitalId,
      trigger: "intake_closed",
      actor: params.actor,
    });
  } else if (dropped) {
    await reevaluateActiveIncidentsForHospital({
      hospitalId: params.hospitalId,
      trigger: "resource_dropped_to_zero",
      actor: params.actor,
    });
  }
}

export async function updatePreAlertState(params: {
  session: AuthSession;
  preAlertId: string;
  state: PreAlertState;
  unableReason?: UnableReason;
}): Promise<void> {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM pre_alerts WHERE id = ?")
    .get(params.preAlertId) as
    | {
        id: string;
        incident_id: string;
        hospital_id: string;
        state: PreAlertState;
        acknowledged_at: string | null;
      }
    | undefined;
  if (!row) throw new Error("Pre-alert not found");

  if (
    params.session.role === "hospital" &&
    params.session.hospitalId !== row.hospital_id
  ) {
    throw new Error("FORBIDDEN");
  }

  const nowIso = new Date().toISOString();
  const ackAt =
    row.acknowledged_at ??
    (params.state === "acknowledged" ||
    params.state === "preparing" ||
    params.state === "ready"
      ? nowIso
      : null);

  db.prepare(`
    UPDATE pre_alerts
    SET state = ?,
        unable_reason = ?,
        acknowledged_at = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    params.state,
    params.state === "unable_to_receive" ? params.unableReason ?? "other" : null,
    ackAt,
    nowIso,
    params.preAlertId
  );

  appendAudit({
    actorId: params.session.userId,
    actorRole: params.session.role,
    actorLabel: params.session.displayName,
    eventType: "PREALERT_STATE_CHANGED",
    incidentId: row.incident_id,
    hospitalId: row.hospital_id,
    payload: {
      preAlertId: params.preAlertId,
      previousState: row.state,
      state: params.state,
      unableReason: params.unableReason ?? null,
    },
  });

  emitEvent({
    type: "prealert.updated",
    incidentId: row.incident_id,
    hospitalId: row.hospital_id,
    message: `Pre-alert ${params.state.replaceAll("_", " ")}.`,
  });

  if (params.state === "unable_to_receive") {
    await generateRecommendationForIncident({
      incidentId: row.incident_id,
      trigger: "unable_to_receive",
      actor: {
        id: params.session.userId,
        role: params.session.role,
        label: params.session.displayName,
      },
      bypassFreeze: true,
    });
  }
}

export function closeIncident(params: {
  session: AuthSession;
  incidentId: string;
  outcomeCategory: "arrived" | "diverted" | "cancelled";
  outcomeHospitalId?: string;
}): IncidentDetail {
  const db = getDb();
  const detail = getIncidentDetail(params.incidentId);
  if (!detail) throw new Error("Incident not found");

  const finalHospital =
    params.outcomeHospitalId ??
    detail.acceptedHospitalId ??
    detail.assignedHospitalId ??
    detail.recommendedHospitalId;
  const nowIso = new Date().toISOString();

  db.prepare(`
    UPDATE incidents
    SET status = 'closed',
        outcome_category = ?,
        outcome_hospital_id = ?,
        outcome_at = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    params.outcomeCategory,
    finalHospital,
    nowIso,
    nowIso,
    params.incidentId
  );

  db.prepare(`
    INSERT OR REPLACE INTO outcomes (id, incident_id, final_hospital_id, category, recorded_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(newId("OUT"), params.incidentId, finalHospital, params.outcomeCategory, nowIso);

  db.prepare(
    "UPDATE ambulances SET status = 'available', last_seen_at = ? WHERE id = ?"
  ).run(nowIso, detail.ambulanceId);

  appendAudit({
    actorId: params.session.userId,
    actorRole: params.session.role,
    actorLabel: params.session.displayName,
    eventType: "INCIDENT_CLOSED",
    incidentId: params.incidentId,
    hospitalId: finalHospital,
    payload: {
      outcomeCategory: params.outcomeCategory,
      finalHospitalId: finalHospital,
    },
  });

  emitEvent({
    type: "incident.updated",
    incidentId: params.incidentId,
    message: `Incident ${params.incidentId} closed (${params.outcomeCategory}).`,
  });

  return getIncidentDetail(params.incidentId)!;
}

export async function setTrafficMode(
  mode: TrafficMode,
  session: AuthSession
): Promise<void> {
  const db = getDb();
  const nowIso = new Date().toISOString();
  db.prepare(
    "INSERT OR REPLACE INTO system_state (key, value, updated_at) VALUES ('traffic_mode', ?, ?)"
  ).run(mode, nowIso);

  emitEvent({ type: "traffic.updated", message: `Traffic mode set to ${mode}.` });

  const open = listIncidents(db).filter(
    (inc) => inc.status !== "closed" && inc.status !== "merged"
  );
  for (const inc of open) {
    await generateRecommendationForIncident({
      incidentId: inc.id,
      trigger: "eta_changed",
      actor: {
        id: session.userId,
        role: session.role,
        label: session.displayName,
      },
    });
  }
}

/**
 * Lightweight background watchdog (FR-32 2-min pre-alert unack alert, FR-33 30s ETA refresh).
 * Never auto-diverts.
 */
export function runWatchdogTick(): void {
  const db = getDb();
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  // FR-32: Alert dispatcher if unacknowledged after 2 minutes (120 seconds)
  const unacked = db
    .prepare(`
      SELECT id, incident_id, hospital_id, sent_at
      FROM pre_alerts
      WHERE state = 'sent' AND unack_alert_triggered = 0
    `)
    .all() as Array<{
    id: string;
    incident_id: string;
    hospital_id: string;
    sent_at: string;
  }>;

  for (const a of unacked) {
    const elapsedSec = (now - new Date(a.sent_at).getTime()) / 1000;
    if (elapsedSec >= PREALERT_UNACK_SECONDS) {
      db.prepare(
        "UPDATE pre_alerts SET unack_alert_triggered = 1, updated_at = ? WHERE id = ?"
      ).run(nowIso, a.id);

      appendAudit({
        actorId: "system",
        actorRole: "system",
        actorLabel: "System watchdog",
        eventType: "PREALERT_UNACK_TIMEOUT",
        incidentId: a.incident_id,
        hospitalId: a.hospital_id,
        payload: {
          preAlertId: a.id,
          elapsedSeconds: Math.round(elapsedSec),
          action: "Dispatcher alerted; route unchanged (no auto-divert).",
        },
      });

      emitEvent({
        type: "prealert.timeout",
        incidentId: a.incident_id,
        hospitalId: a.hospital_id,
        message: `No acknowledgement after 2 minutes for ${a.incident_id}. Route unchanged.`,
      });
    }
  }

  // FR-33: Refresh active pre-alert ETA timestamp every 30s
  const activeAlerts = db
    .prepare(`
      SELECT p.id, p.incident_id, p.hospital_id, p.eta_minutes, p.eta_updated_at
      FROM pre_alerts p
      JOIN incidents i ON i.id = p.incident_id
      WHERE i.status IN ('assigned', 'en_route')
        AND p.state IN ('sent', 'acknowledged', 'preparing', 'ready')
    `)
    .all() as Array<{
    id: string;
    incident_id: string;
    hospital_id: string;
    eta_minutes: number;
    eta_updated_at: string;
  }>;

  for (const pa of activeAlerts) {
    const elapsedSec = (now - new Date(pa.eta_updated_at).getTime()) / 1000;
    if (elapsedSec >= 30) {
      db.prepare("UPDATE pre_alerts SET eta_updated_at = ? WHERE id = ?").run(
        nowIso,
        pa.id
      );
      emitEvent({
        type: "prealert.updated",
        incidentId: pa.incident_id,
        hospitalId: pa.hospital_id,
      });
    }
  }
}

const globalForWatchdog = globalThis as typeof globalThis & {
  __readyRouteWatchdog?: ReturnType<typeof setInterval>;
};

export function ensureWatchdogStarted(): void {
  if (globalForWatchdog.__readyRouteWatchdog) return;
  globalForWatchdog.__readyRouteWatchdog = setInterval(() => {
    try {
      runWatchdogTick();
    } catch {
      // Never crash the server loop on transient DB busy error
    }
  }, 15_000);
  if (typeof globalForWatchdog.__readyRouteWatchdog.unref === "function") {
    globalForWatchdog.__readyRouteWatchdog.unref();
  }
}
