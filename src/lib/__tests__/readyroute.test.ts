import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Isolate test database cleanly before importing db.ts
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "readyroute-test-"));
process.env.READYROUTE_DB_PATH = path.join(tmpDir, "test.db");
process.env.READYROUTE_DISABLE_OSRM = "1";

import { getDb, getHospitalsWithReadiness, hashSecret, verifySecret } from "../db";
import {
  canAutoChangeAfterAcceptance,
  computeEffectiveTier,
  computeHospitalRanking,
} from "../matching";
import { buildFallbackRoute } from "../routing";
import { createIncidentSchema, preAlertActionSchema } from "../validation";
import {
  closeIncident,
  confirmIncidentRecommendation,
  createIncidentWithRecommendation,
  crewAcceptIncident,
  crewOverrideIncident,
  crewUpdatePatientStatus,
  updateHospitalReadiness,
  updatePreAlertState,
} from "../services";
import type { AuthSession, RouteGeometry } from "../types";

const dispatcherSession: AuthSession = {
  userId: "user-dispatcher",
  role: "dispatcher",
  displayName: "Meera Kulkarni",
  hospitalId: null,
  ambulanceId: null,
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
};

const crewSession: AuthSession = {
  userId: "user-crew-1",
  role: "crew",
  displayName: "Rohan Patil (AMB-108-04)",
  hospitalId: null,
  ambulanceId: "AMB-108-04",
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
};

const hospitalBSession: AuthSession = {
  userId: "user-hosp-b",
  role: "hospital",
  displayName: "Dr. Ananya Deshmukh",
  hospitalId: "hosp-b",
  ambulanceId: null,
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
};

function makeRoutes(lat: number, lng: number): Record<string, RouteGeometry> {
  const hospitals = getHospitalsWithReadiness();
  const map: Record<string, RouteGeometry> = {};
  for (const h of hospitals) {
    map[h.id] = buildFallbackRoute(lat, lng, h.lat, h.lng);
  }
  return map;
}

test("PRD Section 16: Cardiac unstable recommends Hospital B, excludes A & C, keeps F as Estimated", () => {
  const hospitals = getHospitalsWithReadiness();
  const routes = makeRoutes(19.0265, 72.8525); // Dadar East
  const result = computeHospitalRanking({
    hospitals,
    routesByHospitalId: routes,
    emergencyType: "cardiac",
    severity: "unstable",
    trafficMode: "normal",
  });

  assert.equal(result.recommended?.hospitalId, "hosp-b");
  assert.equal(result.criticalOverride, true);
  assert.equal(result.requiresDispatcherConfirmation, false);
  assert.equal(result.backups.length, 2);
  assert.ok(result.backups.every((b) => b.effectiveTier !== "estimated"));

  const excludedIds = result.excluded.map((e) => e.hospitalId);
  assert.ok(excludedIds.includes("hosp-a"));
  assert.ok(excludedIds.includes("hosp-c"));

  const hospA = result.excluded.find((e) => e.hospitalId === "hosp-a");
  assert.ok(hospA?.reasons.some((r) => /ICU|cath lab/i.test(r)));

  const hospC = result.excluded.find((e) => e.hospitalId === "hosp-c");
  assert.ok(hospC?.reasons.some((r) => /cardiology|cath lab/i.test(r)));

  // FR-05: Tier 3 hospital F is held out of automatic selection
  assert.ok(result.estimatedCandidates.some((c) => c.hospitalId === "hosp-f"));
});

test("FR-06 Flow E: Arrest triggers nearest stabilising hospital (C), then definitive care returns B", () => {
  const hospitals = getHospitalsWithReadiness();
  const routes = makeRoutes(19.0265, 72.8525);
  const arrestRes = computeHospitalRanking({
    hospitals,
    routesByHospitalId: routes,
    emergencyType: "cardiac",
    severity: "arrest",
    trafficMode: "normal",
  });

  assert.equal(arrestRes.criticalOverrideMode, "stabilisation");
  assert.equal(arrestRes.recommended?.hospitalId, "hosp-c");

  const stabilisedRes = computeHospitalRanking({
    hospitals,
    routesByHospitalId: routes,
    emergencyType: "cardiac",
    severity: "arrest",
    trafficMode: "normal",
    forceDefinitiveCare: true,
  });
  assert.equal(stabilisedRes.criticalOverrideMode, "none");
  assert.equal(stabilisedRes.recommended?.hospitalId, "hosp-b");
});

test("FR-22: Staleness downgrades tiers correctly", () => {
  const now = Date.now();
  const liveFresh = computeEffectiveTier(
    "live",
    new Date(now - 2 * 60_000).toISOString(),
    now
  );
  assert.equal(liveFresh.effectiveTier, "live");
  assert.equal(liveFresh.needsUpdate, false);

  const liveStale = computeEffectiveTier(
    "live",
    new Date(now - 7 * 60_000).toISOString(),
    now
  );
  assert.equal(liveStale.effectiveTier, "reported");

  const reportedNeedsUpdate = computeEffectiveTier(
    "reported",
    new Date(now - 35 * 60_000).toISOString(),
    now
  );
  assert.equal(reportedNeedsUpdate.effectiveTier, "reported");
  assert.equal(reportedNeedsUpdate.needsUpdate, true);

  const reportedExpired = computeEffectiveTier(
    "reported",
    new Date(now - 50 * 60_000).toISOString(),
    now
  );
  assert.equal(reportedExpired.effectiveTier, "estimated");
  assert.equal(reportedExpired.needsUpdate, true);
});

test("FR-08: 60-second freeze rule blocks non-safety triggers but permits safety triggers", () => {
  const now = Date.now();
  const frozenUntilIso = new Date(now + 45_000).toISOString();

  assert.equal(
    canAutoChangeAfterAcceptance({
      frozenUntilIso,
      trigger: "eta_changed",
      nowMs: now,
    }),
    false
  );
  assert.equal(
    canAutoChangeAfterAcceptance({
      frozenUntilIso,
      trigger: "intake_closed",
      nowMs: now,
    }),
    true
  );
  assert.equal(
    canAutoChangeAfterAcceptance({
      frozenUntilIso,
      trigger: "patient_status_changed",
      nowMs: now,
    }),
    true
  );
});

test("FR-71: Audit log triggers reject UPDATE and DELETE", () => {
  const db = getDb();
  const row = db
    .prepare("SELECT id FROM audit_events LIMIT 1")
    .get() as { id: string };
  assert.ok(row?.id);

  assert.throws(() => {
    db.prepare("UPDATE audit_events SET event_type = 'TAMPERED' WHERE id = ?").run(
      row.id
    );
  }, /append-only/i);

  assert.throws(() => {
    db.prepare("DELETE FROM audit_events WHERE id = ?").run(row.id);
  }, /append-only/i);
});

test("FR-90: Zod schemas reject patient PII fields and require unable reason", () => {
  const withPii = createIncidentSchema.safeParse({
    emergencyType: "cardiac",
    severity: "unstable",
    locationLabel: "Dadar East",
    lat: 19.0265,
    lng: 72.8525,
    zone: "Central",
    patientCount: 1,
    patientName: "Should Be Rejected",
  });
  assert.equal(withPii.success, false);

  const unableNoReason = preAlertActionSchema.safeParse({
    state: "unable_to_receive",
  });
  assert.equal(unableNoReason.success, false);
});

test("Auth: scrypt password hashing and verification", () => {
  const hashed = hashSecret("DemoPassword!1");
  assert.equal(verifySecret("DemoPassword!1", hashed), true);
  assert.equal(verifySecret("WrongPassword", hashed), false);
});

test("End-to-end Section 16 Flows A-E with idempotent offline queue replay", async () => {
  // Step 1: Create unstable cardiac incident -> recommends Hospital B
  const created = await createIncidentWithRecommendation({
    session: dispatcherSession,
    emergencyType: "cardiac",
    severity: "unstable",
    locationLabel: "Dadar East",
    lat: 19.0265,
    lng: 72.8525,
    zone: "Central",
    patientCount: 1,
    ambulanceId: "AMB-108-04",
  });
  assert.equal(created.recommendedHospitalId, "hosp-b");

  // Step 2: Confirm
  const confirmed = await confirmIncidentRecommendation({
    session: dispatcherSession,
    incidentId: created.id,
  });
  assert.equal(confirmed.assignedHospitalId, "hosp-b");
  assert.equal(confirmed.status, "assigned");

  // Step 3: Crew accept -> sends pre-alert to Hospital B
  const accepted = await crewAcceptIncident({
    session: crewSession,
    incidentId: created.id,
    hospitalId: "hosp-b",
    clientActionId: "act-accept-1",
  });
  assert.equal(accepted.duplicate, false);
  assert.equal(accepted.detail.preAlert?.hospitalId, "hosp-b");
  assert.equal(accepted.detail.preAlert?.state, "sent");

  // Idempotent duplicate replay returns duplicate=true without creating 2nd pre-alert
  const dupAccept = await crewAcceptIncident({
    session: crewSession,
    incidentId: created.id,
    hospitalId: "hosp-b",
    clientActionId: "act-accept-1",
  });
  assert.equal(dupAccept.duplicate, true);

  // Step 4: Hospital B acknowledges, marks Preparing, Ready
  const paId = accepted.detail.preAlert!.id;
  await updatePreAlertState({
    session: hospitalBSession,
    preAlertId: paId,
    state: "acknowledged",
  });
  await updatePreAlertState({
    session: hospitalBSession,
    preAlertId: paId,
    state: "preparing",
  });
  await updatePreAlertState({
    session: hospitalBSession,
    preAlertId: paId,
    state: "ready",
  });

  // Step 5: Hospital B switches to Not accepting -> triggers re-evaluation away from B
  await updateHospitalReadiness({
    session: hospitalBSession,
    hospitalId: "hosp-b",
    accepting: false,
  });

  const db = getDb();
  const afterClose = db
    .prepare("SELECT recommended_hospital_id FROM incidents WHERE id = ?")
    .get(created.id) as { recommended_hospital_id: string };
  assert.notEqual(afterClose.recommended_hospital_id, "hosp-b");

  // Step 6-8: Crew overrides (offline-queued timestamp + idempotent key)
  const over = await crewOverrideIncident({
    session: crewSession,
    incidentId: created.id,
    hospitalId: "hosp-d",
    reasonCode: "road_blocked",
    note: "Flyover closed due to waterlogging",
    clientActionId: "act-override-1",
    occurredAt: new Date().toISOString(),
  });
  assert.equal(over.detail.acceptedHospitalId, "hosp-d");

  // Flow E: status arrest -> stabilise
  await crewUpdatePatientStatus({
    session: crewSession,
    incidentId: created.id,
    severity: "arrest",
  });
  await crewUpdatePatientStatus({
    session: crewSession,
    incidentId: created.id,
    stabilised: true,
  });

  // Close incident
  const closed = closeIncident({
    session: dispatcherSession,
    incidentId: created.id,
    outcomeCategory: "arrived",
    outcomeHospitalId: "hosp-d",
  });
  assert.equal(closed.status, "closed");

  // Audit log captures the full sequence
  const types = new Set(closed.auditEvents.map((e) => e.eventType));
  for (const required of [
    "INCIDENT_CREATED",
    "RECOMMENDATION_CREATED",
    "DISPATCHER_CONFIRMED",
    "CREW_ACCEPTED",
    "PREALERT_SENT",
    "PREALERT_STATE_CHANGED",
    "RECOMMENDATION_REEVALUATED",
    "CREW_OVERRIDE",
    "CREW_STATUS_CHANGED",
    "CREW_STABILISED",
    "INCIDENT_CLOSED",
  ]) {
    assert.ok(types.has(required), `Missing audit event: ${required}`);
  }
});
