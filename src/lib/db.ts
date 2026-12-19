import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type {
  AmbulanceRecord,
  AuditEventRecord,
  DataTier,
  EmergencyType,
  HospitalWithReadiness,
  IncidentDetail,
  IncidentSummary,
  PreAlertRecord,
  ReadinessItem,
  RecommendationResult,
  ResourceKey,
  TrafficMode,
  UserRole,
} from "./types";
import { computeEffectiveTier } from "./matching";
import { inferDefaultTrafficMode } from "./routing";

export const ALL_RESOURCES: ResourceKey[] = [
  "icu_beds",
  "cardiology_on_duty",
  "cath_lab",
  "ct_neuro",
  "trauma_team",
  "operating_theatre",
  "ventilators",
  "obstetric_theatre",
  "blood_o_pos",
  "blood_a_pos",
  "blood_b_pos",
  "blood_ab_pos",
  "blood_o_neg",
];

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(secret, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifySecret(secret: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derived = crypto.scryptSync(secret, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

const globalForDb = globalThis as typeof globalThis & {
  __readyRouteDb?: DatabaseSync;
  __readyRouteDbPath?: string;
};

function resolveDbPath(): string {
  if (process.env.READYROUTE_DB_PATH) {
    return process.env.READYROUTE_DB_PATH;
  }
  return path.join(process.cwd(), "data", "readyroute.db");
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS system_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hospitals (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_label TEXT NOT NULL,
      address TEXT NOT NULL,
      zone TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      accepting INTEGER NOT NULL DEFAULT 1,
      expected_wait_minutes INTEGER NOT NULL DEFAULT 4,
      tier TEXT NOT NULL CHECK (tier IN ('live', 'reported', 'estimated')),
      feed_source TEXT NOT NULL,
      last_updated_at TEXT NOT NULL,
      pci_capable INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS capabilities (
      hospital_id TEXT NOT NULL REFERENCES hospitals(id),
      emergency_type TEXT NOT NULL CHECK (emergency_type IN ('cardiac', 'stroke', 'trauma', 'obstetric')),
      pci_capable INTEGER NOT NULL DEFAULT 0,
      verified_by TEXT NOT NULL,
      verified_at TEXT NOT NULL,
      PRIMARY KEY (hospital_id, emergency_type)
    );

    CREATE TABLE IF NOT EXISTS readiness_records (
      hospital_id TEXT NOT NULL REFERENCES hospitals(id),
      resource TEXT NOT NULL,
      value_num INTEGER,
      value_bool INTEGER,
      tier TEXT NOT NULL CHECK (tier IN ('live', 'reported', 'estimated')),
      source TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (hospital_id, resource)
    );

    CREATE TABLE IF NOT EXISTS data_feeds (
      hospital_id TEXT PRIMARY KEY REFERENCES hospitals(id),
      source_type TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      health TEXT NOT NULL CHECK (health IN ('healthy', 'stale', 'offline'))
    );

    CREATE TABLE IF NOT EXISTS ambulances (
      id TEXT PRIMARY KEY,
      operator TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('available', 'dispatched', 'transporting')),
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('crew', 'dispatcher', 'hospital', 'clinical_lead', 'admin')),
      display_name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT UNIQUE,
      secret_hash TEXT NOT NULL,
      hospital_id TEXT REFERENCES hospitals(id),
      ambulance_id TEXT REFERENCES ambulances(id),
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      last_active_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      emergency_type TEXT NOT NULL CHECK (emergency_type IN ('cardiac', 'stroke', 'trauma', 'obstetric')),
      severity TEXT NOT NULL CHECK (severity IN ('stable', 'unstable', 'arrest')),
      location_label TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      zone TEXT NOT NULL,
      patient_count INTEGER NOT NULL CHECK (patient_count >= 1),
      status TEXT NOT NULL CHECK (status IN ('pending_confirmation', 'assigned', 'en_route', 'arrived', 'closed', 'merged')),
      ambulance_id TEXT NOT NULL REFERENCES ambulances(id),
      recommended_hospital_id TEXT REFERENCES hospitals(id),
      assigned_hospital_id TEXT REFERENCES hospitals(id),
      accepted_hospital_id TEXT REFERENCES hospitals(id),
      accepted_at TEXT,
      frozen_until TEXT,
      stabilisation_active INTEGER NOT NULL DEFAULT 0,
      merged_into TEXT REFERENCES incidents(id),
      duplicate_of_id TEXT REFERENCES incidents(id),
      duplicate_dismissed INTEGER NOT NULL DEFAULT 0,
      outcome_category TEXT CHECK (outcome_category IN ('arrived', 'diverted', 'cancelled')),
      outcome_hospital_id TEXT REFERENCES hospitals(id),
      outcome_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recommendations (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL REFERENCES incidents(id),
      version INTEGER NOT NULL,
      recommended_hospital_id TEXT REFERENCES hospitals(id),
      payload_json TEXT NOT NULL,
      reason TEXT NOT NULL,
      critical_override INTEGER NOT NULL DEFAULT 0,
      critical_override_mode TEXT NOT NULL DEFAULT 'none',
      requires_confirmation INTEGER NOT NULL DEFAULT 0,
      traffic_mode TEXT NOT NULL,
      traffic_factor REAL NOT NULL,
      trigger TEXT NOT NULL,
      created_at TEXT NOT NULL,
      superseded_by TEXT
    );

    CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL REFERENCES incidents(id),
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      actor_label TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('confirm', 'accept', 'override', 'reassign', 'reevaluate')),
      hospital_id TEXT REFERENCES hospitals(id),
      previous_hospital_id TEXT REFERENCES hospitals(id),
      reason_code TEXT,
      note TEXT,
      client_action_id TEXT UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pre_alerts (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL REFERENCES incidents(id),
      hospital_id TEXT NOT NULL REFERENCES hospitals(id),
      emergency_type TEXT NOT NULL,
      condition_category TEXT NOT NULL,
      severity TEXT NOT NULL,
      eta_minutes INTEGER NOT NULL,
      required_resources_json TEXT NOT NULL,
      ambulance_id TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('sent', 'acknowledged', 'preparing', 'ready', 'unable_to_receive')),
      unable_reason TEXT,
      sent_at TEXT NOT NULL,
      acknowledged_at TEXT,
      updated_at TEXT NOT NULL,
      unack_alert_triggered INTEGER NOT NULL DEFAULT 0,
      eta_updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS outcomes (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL UNIQUE REFERENCES incidents(id),
      final_hospital_id TEXT REFERENCES hospitals(id),
      category TEXT NOT NULL CHECK (category IN ('arrived', 'diverted', 'cancelled')),
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      occurred_at TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      actor_label TEXT NOT NULL,
      event_type TEXT NOT NULL,
      incident_id TEXT,
      hospital_id TEXT,
      data_tier TEXT,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pilot_requests (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      organisation TEXT NOT NULL,
      role TEXT NOT NULL,
      city TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS processed_client_actions (
      client_action_id TEXT PRIMARY KEY,
      action_type TEXT NOT NULL,
      incident_id TEXT NOT NULL,
      response_json TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );

    -- FR-71: Enforce append-only immutability on audit_events
    CREATE TRIGGER IF NOT EXISTS audit_events_no_update
    BEFORE UPDATE ON audit_events
    BEGIN
      SELECT RAISE(ABORT, 'Audit log is append-only and cannot be updated');
    END;

    CREATE TRIGGER IF NOT EXISTS audit_events_no_delete
    BEFORE DELETE ON audit_events
    BEGIN
      SELECT RAISE(ABORT, 'Audit log is append-only and cannot be deleted');
    END;

    CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_recommendations_incident ON recommendations(incident_id, version);
    CREATE INDEX IF NOT EXISTS idx_prealerts_hospital ON pre_alerts(hospital_id, state, eta_minutes);
    CREATE INDEX IF NOT EXISTS idx_audit_occurred ON audit_events(occurred_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_incident ON audit_events(incident_id);
    CREATE INDEX IF NOT EXISTS idx_audit_hospital ON audit_events(hospital_id);
  `);
}

interface SeedHospital {
  id: string;
  code: string;
  name: string;
  shortLabel: string;
  address: string;
  zone: string;
  lat: number;
  lng: number;
  accepting: boolean;
  expectedWaitMinutes: number;
  tier: DataTier;
  feedSource: string;
  ageMinutes: number;
  pciCapable: boolean;
  capabilities: EmergencyType[];
  resources: Record<ResourceKey, { num: number | null; bool: boolean | null }>;
}

function getSeedHospitals(): SeedHospital[] {
  return [
    {
      id: "hosp-a",
      code: "Hospital A",
      name: "Sion Trauma & Heart Centre",
      shortLabel: "Sion Trauma",
      address: "Dr Ambedkar Road, Sion East, Mumbai",
      zone: "Central",
      lat: 19.0402,
      lng: 72.8634,
      accepting: true,
      expectedWaitMinutes: 3,
      tier: "live",
      feedSource: "Simulated HIS feed (Tier 1)",
      ageMinutes: 1,
      pciCapable: true,
      capabilities: ["cardiac", "trauma", "stroke", "obstetric"],
      resources: {
        icu_beds: { num: 0, bool: null },
        cardiology_on_duty: { num: null, bool: true },
        cath_lab: { num: null, bool: false },
        ct_neuro: { num: null, bool: true },
        trauma_team: { num: null, bool: true },
        operating_theatre: { num: null, bool: true },
        ventilators: { num: 0, bool: null },
        obstetric_theatre: { num: null, bool: false },
        blood_o_pos: { num: 6, bool: null },
        blood_a_pos: { num: 3, bool: null },
        blood_b_pos: { num: 4, bool: null },
        blood_ab_pos: { num: 2, bool: null },
        blood_o_neg: { num: 1, bool: null },
      },
    },
    {
      id: "hosp-b",
      code: "Hospital B",
      name: "KEM Cardiac Care Hospital",
      shortLabel: "KEM Cardiac",
      address: "Acharya Donde Marg, Parel, Mumbai",
      zone: "Central",
      lat: 19.0026,
      lng: 72.8421,
      accepting: true,
      expectedWaitMinutes: 4,
      tier: "live",
      feedSource: "Simulated HIS feed (Tier 1)",
      ageMinutes: 1,
      pciCapable: true,
      capabilities: ["cardiac", "stroke", "trauma", "obstetric"],
      resources: {
        icu_beds: { num: 3, bool: null },
        cardiology_on_duty: { num: null, bool: true },
        cath_lab: { num: null, bool: true },
        ct_neuro: { num: null, bool: true },
        trauma_team: { num: null, bool: true },
        operating_theatre: { num: null, bool: true },
        ventilators: { num: 4, bool: null },
        obstetric_theatre: { num: null, bool: true },
        blood_o_pos: { num: 8, bool: null },
        blood_a_pos: { num: 5, bool: null },
        blood_b_pos: { num: 6, bool: null },
        blood_ab_pos: { num: 3, bool: null },
        blood_o_neg: { num: 2, bool: null },
      },
    },
    {
      id: "hosp-c",
      code: "Hospital C",
      name: "Bandra General Hospital",
      shortLabel: "Bandra General",
      address: "Station Road, Mahim West, Mumbai",
      zone: "West",
      lat: 19.0375,
      lng: 72.838,
      accepting: true,
      expectedWaitMinutes: 6,
      tier: "reported",
      feedSource: "Duty desk portal (Tier 2)",
      ageMinutes: 36,
      pciCapable: false,
      capabilities: ["trauma", "obstetric"],
      resources: {
        icu_beds: { num: 2, bool: null },
        cardiology_on_duty: { num: null, bool: false },
        cath_lab: { num: null, bool: false },
        ct_neuro: { num: null, bool: false },
        trauma_team: { num: null, bool: true },
        operating_theatre: { num: null, bool: true },
        ventilators: { num: 2, bool: null },
        obstetric_theatre: { num: null, bool: true },
        blood_o_pos: { num: 4, bool: null },
        blood_a_pos: { num: 2, bool: null },
        blood_b_pos: { num: 3, bool: null },
        blood_ab_pos: { num: 1, bool: null },
        blood_o_neg: { num: 1, bool: null },
      },
    },
    {
      id: "hosp-d",
      code: "Hospital D",
      name: "Nair Super Speciality Hospital",
      shortLabel: "Nair Hospital",
      address: "Dr A L Nair Road, Mumbai Central",
      zone: "South",
      lat: 18.9735,
      lng: 72.8226,
      accepting: true,
      expectedWaitMinutes: 4,
      tier: "live",
      feedSource: "Simulated HIS feed (Tier 1)",
      ageMinutes: 2,
      pciCapable: true,
      capabilities: ["cardiac", "stroke", "trauma", "obstetric"],
      resources: {
        icu_beds: { num: 4, bool: null },
        cardiology_on_duty: { num: null, bool: true },
        cath_lab: { num: null, bool: true },
        ct_neuro: { num: null, bool: true },
        trauma_team: { num: null, bool: true },
        operating_theatre: { num: null, bool: true },
        ventilators: { num: 5, bool: null },
        obstetric_theatre: { num: null, bool: true },
        blood_o_pos: { num: 10, bool: null },
        blood_a_pos: { num: 4, bool: null },
        blood_b_pos: { num: 5, bool: null },
        blood_ab_pos: { num: 2, bool: null },
        blood_o_neg: { num: 3, bool: null },
      },
    },
    {
      id: "hosp-e",
      code: "Hospital E",
      name: "Lilavati Heart & Vascular Institute",
      shortLabel: "Lilavati Heart",
      address: "A-791 Bandra Reclamation, Mumbai",
      zone: "West",
      lat: 19.051,
      lng: 72.829,
      accepting: true,
      expectedWaitMinutes: 7,
      tier: "reported",
      feedSource: "Duty desk portal (Tier 2)",
      ageMinutes: 14,
      pciCapable: true,
      capabilities: ["cardiac", "stroke", "trauma"],
      resources: {
        icu_beds: { num: 2, bool: null },
        cardiology_on_duty: { num: null, bool: true },
        cath_lab: { num: null, bool: true },
        ct_neuro: { num: null, bool: true },
        trauma_team: { num: null, bool: true },
        operating_theatre: { num: null, bool: true },
        ventilators: { num: 3, bool: null },
        obstetric_theatre: { num: null, bool: false },
        blood_o_pos: { num: 5, bool: null },
        blood_a_pos: { num: 3, bool: null },
        blood_b_pos: { num: 3, bool: null },
        blood_ab_pos: { num: 2, bool: null },
        blood_o_neg: { num: 2, bool: null },
      },
    },
    {
      id: "hosp-f",
      code: "Hospital F",
      name: "Worli Civic Care Hospital",
      shortLabel: "Worli Civic",
      address: "Dr Annie Besant Road, Worli, Mumbai",
      zone: "South",
      lat: 19.0095,
      lng: 72.8156,
      accepting: true,
      expectedWaitMinutes: 3,
      tier: "estimated",
      feedSource: "Historical model (Tier 3)",
      ageMinutes: 58,
      pciCapable: true,
      capabilities: ["cardiac", "stroke", "obstetric"],
      resources: {
        icu_beds: { num: 2, bool: null },
        cardiology_on_duty: { num: null, bool: true },
        cath_lab: { num: null, bool: true },
        ct_neuro: { num: null, bool: true },
        trauma_team: { num: null, bool: false },
        operating_theatre: { num: null, bool: true },
        ventilators: { num: 2, bool: null },
        obstetric_theatre: { num: null, bool: true },
        blood_o_pos: { num: 3, bool: null },
        blood_a_pos: { num: 2, bool: null },
        blood_b_pos: { num: 2, bool: null },
        blood_ab_pos: { num: 1, bool: null },
        blood_o_neg: { num: 0, bool: null },
      },
    },
  ];
}

export function seedDatabase(db: DatabaseSync, options?: { force?: boolean }): void {
  const existing = db
    .prepare("SELECT COUNT(*) as count FROM hospitals")
    .get() as { count: number };

  if (existing.count > 0 && !options?.force) {
    return;
  }

  const now = Date.now();
  const isoOffset = (minutesAgo: number) =>
    new Date(now - minutesAgo * 60_000).toISOString();

  if (options?.force) {
    db.exec(`
      DELETE FROM processed_client_actions;
      DELETE FROM outcomes;
      DELETE FROM pre_alerts;
      DELETE FROM decisions;
      DELETE FROM recommendations;
      DELETE FROM incidents;
      DELETE FROM sessions;
      DELETE FROM users;
      DELETE FROM ambulances;
      DELETE FROM data_feeds;
      DELETE FROM readiness_records;
      DELETE FROM capabilities;
      DELETE FROM hospitals;
      DELETE FROM system_state;
    `);
  }

  const insertState = db.prepare(
    "INSERT OR REPLACE INTO system_state (key, value, updated_at) VALUES (?, ?, ?)"
  );
  insertState.run(
    "traffic_mode",
    inferDefaultTrafficMode(),
    new Date(now).toISOString()
  );

  const insertHospital = db.prepare(`
    INSERT INTO hospitals (
      id, code, name, short_label, address, zone, lat, lng,
      accepting, expected_wait_minutes, tier, feed_source, last_updated_at, pci_capable
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertCap = db.prepare(`
    INSERT INTO capabilities (hospital_id, emergency_type, pci_capable, verified_by, verified_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  const insertReadiness = db.prepare(`
    INSERT INTO readiness_records (hospital_id, resource, value_num, value_bool, tier, source, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const insertFeed = db.prepare(`
    INSERT INTO data_feeds (hospital_id, source_type, last_seen_at, health)
    VALUES (?, ?, ?, ?)
  `);

  for (const h of getSeedHospitals()) {
    const ts = isoOffset(h.ageMinutes);
    insertHospital.run(
      h.id,
      h.code,
      h.name,
      h.shortLabel,
      h.address,
      h.zone,
      h.lat,
      h.lng,
      h.accepting ? 1 : 0,
      h.expectedWaitMinutes,
      h.tier,
      h.feedSource,
      ts,
      h.pciCapable ? 1 : 0
    );

    for (const cap of h.capabilities) {
      insertCap.run(
        h.id,
        cap,
        h.pciCapable ? 1 : 0,
        "Clinical lead (demo)",
        isoOffset(60 * 24 * 7)
      );
    }

    for (const resource of ALL_RESOURCES) {
      const val = h.resources[resource];
      insertReadiness.run(
        h.id,
        resource,
        val.num,
        val.bool === null ? null : val.bool ? 1 : 0,
        h.tier,
        h.feedSource,
        ts
      );
    }

    insertFeed.run(
      h.id,
      h.feedSource,
      ts,
      h.tier === "estimated" || h.ageMinutes > 30 ? "stale" : "healthy"
    );
  }

  const insertAmbulance = db.prepare(`
    INSERT INTO ambulances (id, operator, status, lat, lng, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const tsNow = new Date(now).toISOString();
  insertAmbulance.run("AMB-108-04", "108 Mumbai EMS", "available", 19.0265, 72.8525, tsNow);
  insertAmbulance.run("AMB-108-11", "108 Mumbai EMS", "available", 19.0155, 72.847, tsNow);
  insertAmbulance.run("AMB-PVT-02", "Metro Care EMS", "available", 19.048, 72.841, tsNow);

  const insertUser = db.prepare(`
    INSERT INTO users (id, role, display_name, email, phone, secret_hash, hospital_id, ambulance_id, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
  `);

  const demoPasswordHash = hashSecret("DemoPassword!1");
  const demoOtpHash = hashSecret("123456");

  insertUser.run(
    "user-dispatcher",
    "dispatcher",
    "Meera Kulkarni",
    "dispatcher@readyroute.demo",
    null,
    demoPasswordHash,
    null,
    null
  );
  insertUser.run(
    "user-crew-1",
    "crew",
    "Rohan Patil (AMB-108-04)",
    null,
    "9820010801",
    demoOtpHash,
    null,
    "AMB-108-04"
  );
  insertUser.run(
    "user-hosp-b",
    "hospital",
    "Dr. Ananya Deshmukh",
    "hospital-b@readyroute.demo",
    null,
    demoPasswordHash,
    "hosp-b",
    null
  );
  insertUser.run(
    "user-hosp-a",
    "hospital",
    "Dr. Sameer Joshi",
    "hospital-a@readyroute.demo",
    null,
    demoPasswordHash,
    "hosp-a",
    null
  );
  insertUser.run(
    "user-hosp-d",
    "hospital",
    "Nurse Kavita Nair",
    "hospital-d@readyroute.demo",
    null,
    demoPasswordHash,
    "hosp-d",
    null
  );
  insertUser.run(
    "user-clinical",
    "clinical_lead",
    "Dr. Vikram Rao",
    "clinical@readyroute.demo",
    null,
    demoPasswordHash,
    null,
    null
  );
  insertUser.run(
    "user-admin",
    "admin",
    "Priya Sharma",
    "admin@readyroute.demo",
    null,
    demoPasswordHash,
    null,
    null
  );

  // Record initial system seed event if audit_events is empty
  const auditCount = db
    .prepare("SELECT COUNT(*) as count FROM audit_events")
    .get() as { count: number };
  if (auditCount.count === 0) {
    db.prepare(`
      INSERT INTO audit_events (
        id, occurred_at, actor_id, actor_role, actor_label, event_type,
        incident_id, hospital_id, data_tier, payload_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `aud-${crypto.randomUUID().slice(0, 8)}`,
      tsNow,
      "system",
      "system",
      "System",
      "FEED_INGESTED",
      null,
      null,
      "live",
      JSON.stringify({
        message: "Initial simulated Mumbai 6-hospital readiness feed loaded.",
        hospitals: 6,
      })
    );
  }
}

export function getDb(): DatabaseSync {
  const targetPath = resolveDbPath();
  if (
    globalForDb.__readyRouteDb &&
    globalForDb.__readyRouteDbPath === targetPath
  ) {
    return globalForDb.__readyRouteDb;
  }

  if (targetPath !== ":memory:") {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(targetPath);
  initSchema(db);
  seedDatabase(db);

  globalForDb.__readyRouteDb = db;
  globalForDb.__readyRouteDbPath = targetPath;
  return db;
}

export function getTrafficMode(db = getDb()): TrafficMode {
  const row = db
    .prepare("SELECT value FROM system_state WHERE key = 'traffic_mode'")
    .get() as { value: string } | undefined;
  if (row?.value === "peak" || row?.value === "heavy" || row?.value === "normal") {
    return row.value;
  }
  return inferDefaultTrafficMode();
}

export function getHospitalsWithReadiness(
  db = getDb(),
  nowMs = Date.now()
): HospitalWithReadiness[] {
  const hospitalRows = db
    .prepare("SELECT * FROM hospitals ORDER BY code ASC")
    .all() as Array<{
    id: string;
    code: string;
    name: string;
    short_label: string;
    address: string;
    zone: string;
    lat: number;
    lng: number;
    accepting: number;
    expected_wait_minutes: number;
    tier: DataTier;
    feed_source: string;
    last_updated_at: string;
    pci_capable: number;
  }>;

  const capRows = db
    .prepare("SELECT hospital_id, emergency_type FROM capabilities")
    .all() as Array<{ hospital_id: string; emergency_type: EmergencyType }>;

  const readinessRows = db
    .prepare("SELECT * FROM readiness_records")
    .all() as Array<{
    hospital_id: string;
    resource: ResourceKey;
    value_num: number | null;
    value_bool: number | null;
    tier: DataTier;
    source: string;
    updated_at: string;
  }>;

  const capsMap = new Map<string, EmergencyType[]>();
  for (const c of capRows) {
    const arr = capsMap.get(c.hospital_id) ?? [];
    arr.push(c.emergency_type);
    capsMap.set(c.hospital_id, arr);
  }

  const readMap = new Map<string, Record<ResourceKey, ReadinessItem>>();
  for (const r of readinessRows) {
    const { effectiveTier, ageMinutes, needsUpdate } = computeEffectiveTier(
      r.tier,
      r.updated_at,
      nowMs
    );
    const existing = readMap.get(r.hospital_id) ?? ({} as Record<ResourceKey, ReadinessItem>);
    existing[r.resource] = {
      hospitalId: r.hospital_id,
      resource: r.resource,
      valueNum: r.value_num,
      valueBool: r.value_bool === null ? null : Boolean(r.value_bool),
      tier: r.tier,
      effectiveTier,
      source: r.source,
      updatedAt: r.updated_at,
      ageMinutes,
      needsUpdate,
    };
    readMap.set(r.hospital_id, existing);
  }

  return hospitalRows.map((h) => {
    const { effectiveTier, ageMinutes, needsUpdate } = computeEffectiveTier(
      h.tier,
      h.last_updated_at,
      nowMs
    );
    return {
      id: h.id,
      code: h.code,
      name: h.name,
      shortLabel: h.short_label,
      address: h.address,
      zone: h.zone,
      lat: h.lat,
      lng: h.lng,
      accepting: Boolean(h.accepting),
      expectedWaitMinutes: h.expected_wait_minutes,
      tier: h.tier,
      effectiveTier,
      feedSource: h.feed_source,
      lastUpdatedAt: h.last_updated_at,
      ageMinutes,
      needsUpdate,
      readiness: readMap.get(h.id) ?? ({} as Record<ResourceKey, ReadinessItem>),
      capabilities: capsMap.get(h.id) ?? [],
      pciCapable: Boolean(h.pci_capable),
    };
  });
}

export function getAmbulances(db = getDb()): AmbulanceRecord[] {
  const rows = db
    .prepare("SELECT * FROM ambulances ORDER BY id ASC")
    .all() as Array<{
    id: string;
    operator: string;
    status: "available" | "dispatched" | "transporting";
    lat: number;
    lng: number;
    last_seen_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    operator: r.operator,
    status: r.status,
    lat: r.lat,
    lng: r.lng,
    lastSeenAt: r.last_seen_at,
  }));
}

function mapRecommendationRow(row: {
  id: string;
  incident_id: string;
  version: number;
  recommended_hospital_id: string | null;
  payload_json: string;
  reason: string;
  critical_override: number;
  critical_override_mode: string;
  requires_confirmation: number;
  traffic_mode: string;
  traffic_factor: number;
  trigger: string;
  created_at: string;
  superseded_by: string | null;
}): RecommendationResult {
  const payload = JSON.parse(row.payload_json) as Pick<
    RecommendationResult,
    "recommended" | "backups" | "estimatedCandidates" | "excluded"
  >;
  return {
    id: row.id,
    incidentId: row.incident_id,
    version: row.version,
    recommendedHospitalId: row.recommended_hospital_id,
    recommended: payload.recommended ?? null,
    backups: payload.backups ?? [],
    estimatedCandidates: payload.estimatedCandidates ?? [],
    excluded: payload.excluded ?? [],
    reason: row.reason,
    criticalOverride: Boolean(row.critical_override),
    criticalOverrideMode:
      row.critical_override_mode === "stabilisation" ? "stabilisation" : "none",
    requiresDispatcherConfirmation: Boolean(row.requires_confirmation),
    trafficMode: (row.traffic_mode as TrafficMode) ?? "normal",
    trafficFactor: row.traffic_factor,
    trigger: row.trigger,
    createdAt: row.created_at,
    supersededBy: row.superseded_by,
  };
}

export function mapPreAlertRow(row: {
  id: string;
  incident_id: string;
  hospital_id: string;
  hospital_name: string;
  hospital_code: string;
  emergency_type: EmergencyType;
  condition_category: string;
  severity: PreAlertRecord["severity"];
  eta_minutes: number;
  required_resources_json: string;
  ambulance_id: string;
  state: PreAlertRecord["state"];
  unable_reason: PreAlertRecord["unableReason"];
  sent_at: string;
  acknowledged_at: string | null;
  updated_at: string;
  unack_alert_triggered: number;
  eta_updated_at: string;
}): PreAlertRecord {
  return {
    id: row.id,
    incidentId: row.incident_id,
    hospitalId: row.hospital_id,
    hospitalName: row.hospital_name,
    hospitalCode: row.hospital_code,
    emergencyType: row.emergency_type,
    conditionCategory: row.condition_category,
    severity: row.severity,
    etaMinutes: row.eta_minutes,
    requiredResources: JSON.parse(row.required_resources_json) as string[],
    ambulanceId: row.ambulance_id,
    state: row.state,
    unableReason: row.unable_reason,
    sentAt: row.sent_at,
    acknowledgedAt: row.acknowledged_at,
    updatedAt: row.updated_at,
    unackAlertTriggered: Boolean(row.unack_alert_triggered),
    etaUpdatedAt: row.eta_updated_at,
  };
}

export function mapAuditRow(row: {
  id: string;
  occurred_at: string;
  actor_id: string;
  actor_role: UserRole | "system";
  actor_label: string;
  event_type: string;
  incident_id: string | null;
  hospital_id: string | null;
  data_tier: DataTier | null;
  payload_json: string;
}): AuditEventRecord {
  return {
    id: row.id,
    occurredAt: row.occurred_at,
    actorId: row.actor_id,
    actorRole: row.actor_role,
    actorLabel: row.actor_label,
    eventType: row.event_type,
    incidentId: row.incident_id,
    hospitalId: row.hospital_id,
    dataTier: row.data_tier,
    payload: JSON.parse(row.payload_json) as Record<string, unknown>,
  };
}

export function listIncidents(db = getDb()): IncidentSummary[] {
  const rows = db
    .prepare("SELECT * FROM incidents WHERE status != 'merged' ORDER BY created_at DESC")
    .all() as Array<Record<string, unknown>>;

  const latestRecs = db
    .prepare(`
      SELECT r.* FROM recommendations r
      INNER JOIN (
        SELECT incident_id, MAX(version) as max_v FROM recommendations GROUP BY incident_id
      ) m ON r.incident_id = m.incident_id AND r.version = m.max_v
    `)
    .all() as Array<Parameters<typeof mapRecommendationRow>[0]>;
  const recMap = new Map<string, RecommendationResult>();
  for (const r of latestRecs) {
    recMap.set(r.incident_id, mapRecommendationRow(r));
  }

  const latestAlerts = db
    .prepare(`
      SELECT p.*, h.name as hospital_name, h.code as hospital_code
      FROM pre_alerts p
      JOIN hospitals h ON h.id = p.hospital_id
      ORDER BY p.sent_at DESC
    `)
    .all() as Array<Parameters<typeof mapPreAlertRow>[0]>;
  const alertMap = new Map<string, PreAlertRecord>();
  for (const a of latestAlerts) {
    if (!alertMap.has(a.incident_id)) {
      alertMap.set(a.incident_id, mapPreAlertRow(a));
    }
  }

  const severityRank: Record<string, number> = {
    arrest: 0,
    unstable: 1,
    stable: 2,
  };

  const summaries: IncidentSummary[] = rows.map((row) => ({
    id: String(row.id),
    emergencyType: row.emergency_type as EmergencyType,
    severity: row.severity as IncidentSummary["severity"],
    locationLabel: String(row.location_label),
    lat: Number(row.lat),
    lng: Number(row.lng),
    zone: String(row.zone),
    patientCount: Number(row.patient_count),
    status: row.status as IncidentSummary["status"],
    ambulanceId: String(row.ambulance_id),
    recommendedHospitalId: (row.recommended_hospital_id as string | null) ?? null,
    assignedHospitalId: (row.assigned_hospital_id as string | null) ?? null,
    acceptedHospitalId: (row.accepted_hospital_id as string | null) ?? null,
    acceptedAt: (row.accepted_at as string | null) ?? null,
    frozenUntil: (row.frozen_until as string | null) ?? null,
    stabilisationActive: Boolean(row.stabilisation_active),
    mergedInto: (row.merged_into as string | null) ?? null,
    duplicateOfId: (row.duplicate_of_id as string | null) ?? null,
    duplicateDismissed: Boolean(row.duplicate_dismissed),
    outcomeCategory: (row.outcome_category as IncidentSummary["outcomeCategory"]) ?? null,
    outcomeHospitalId: (row.outcome_hospital_id as string | null) ?? null,
    outcomeAt: (row.outcome_at as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    recommendation: recMap.get(String(row.id)) ?? null,
    preAlert: alertMap.get(String(row.id)) ?? null,
  }));

  // Queue sort: open before closed, severity (arrest > unstable > stable), then newest
  summaries.sort((a, b) => {
    const closedA = a.status === "closed" ? 1 : 0;
    const closedB = b.status === "closed" ? 1 : 0;
    if (closedA !== closedB) return closedA - closedB;
    const sevDiff = severityRank[a.severity] - severityRank[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return summaries;
}

export function getIncidentDetail(
  incidentId: string,
  db = getDb()
): IncidentDetail | null {
  const row = db
    .prepare("SELECT * FROM incidents WHERE id = ?")
    .get(incidentId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const recRows = db
    .prepare("SELECT * FROM recommendations WHERE incident_id = ? ORDER BY version DESC")
    .all(incidentId) as Array<Parameters<typeof mapRecommendationRow>[0]>;
  const recs = recRows.map(mapRecommendationRow);

  const decisionRows = db
    .prepare("SELECT * FROM decisions WHERE incident_id = ? ORDER BY created_at DESC")
    .all(incidentId) as Array<{
    id: string;
    incident_id: string;
    actor_id: string;
    actor_role: UserRole;
    actor_label: string;
    action: IncidentDetail["decisions"][number]["action"];
    hospital_id: string | null;
    previous_hospital_id: string | null;
    reason_code: string | null;
    note: string | null;
    client_action_id: string | null;
    created_at: string;
  }>;

  const alertRows = db
    .prepare(`
      SELECT p.*, h.name as hospital_name, h.code as hospital_code
      FROM pre_alerts p
      JOIN hospitals h ON h.id = p.hospital_id
      WHERE p.incident_id = ?
      ORDER BY p.sent_at DESC
    `)
    .all(incidentId) as Array<Parameters<typeof mapPreAlertRow>[0]>;
  const alerts = alertRows.map(mapPreAlertRow);

  const auditRows = db
    .prepare("SELECT * FROM audit_events WHERE incident_id = ? ORDER BY occurred_at DESC")
    .all(incidentId) as Array<Parameters<typeof mapAuditRow>[0]>;

  return {
    id: String(row.id),
    emergencyType: row.emergency_type as EmergencyType,
    severity: row.severity as IncidentSummary["severity"],
    locationLabel: String(row.location_label),
    lat: Number(row.lat),
    lng: Number(row.lng),
    zone: String(row.zone),
    patientCount: Number(row.patient_count),
    status: row.status as IncidentSummary["status"],
    ambulanceId: String(row.ambulance_id),
    recommendedHospitalId: (row.recommended_hospital_id as string | null) ?? null,
    assignedHospitalId: (row.assigned_hospital_id as string | null) ?? null,
    acceptedHospitalId: (row.accepted_hospital_id as string | null) ?? null,
    acceptedAt: (row.accepted_at as string | null) ?? null,
    frozenUntil: (row.frozen_until as string | null) ?? null,
    stabilisationActive: Boolean(row.stabilisation_active),
    mergedInto: (row.merged_into as string | null) ?? null,
    duplicateOfId: (row.duplicate_of_id as string | null) ?? null,
    duplicateDismissed: Boolean(row.duplicate_dismissed),
    outcomeCategory: (row.outcome_category as IncidentSummary["outcomeCategory"]) ?? null,
    outcomeHospitalId: (row.outcome_hospital_id as string | null) ?? null,
    outcomeAt: (row.outcome_at as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    recommendation: recs[0] ?? null,
    preAlert: alerts[0] ?? null,
    recommendationHistory: recs,
    decisions: decisionRows.map((d) => ({
      id: d.id,
      incidentId: d.incident_id,
      actorId: d.actor_id,
      actorRole: d.actor_role,
      actorLabel: d.actor_label,
      action: d.action,
      hospitalId: d.hospital_id,
      previousHospitalId: d.previous_hospital_id,
      reasonCode: d.reason_code,
      note: d.note,
      clientActionId: d.client_action_id,
      createdAt: d.created_at,
    })),
    preAlerts: alerts,
    auditEvents: auditRows.map(mapAuditRow),
  };
}
