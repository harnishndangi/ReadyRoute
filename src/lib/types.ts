export type UserRole =
  | "crew"
  | "dispatcher"
  | "hospital"
  | "clinical_lead"
  | "admin";

export type EmergencyType = "cardiac" | "stroke" | "trauma" | "obstetric";

export type SeverityLevel = "stable" | "unstable" | "arrest";

export type DataTier = "live" | "reported" | "estimated";

export type IncidentStatus =
  | "pending_confirmation"
  | "assigned"
  | "en_route"
  | "arrived"
  | "closed"
  | "merged";

export type IncidentOutcomeCategory = "arrived" | "diverted" | "cancelled";

export type PreAlertState =
  | "sent"
  | "acknowledged"
  | "preparing"
  | "ready"
  | "unable_to_receive";

export type UnableReason =
  | "no_bed"
  | "no_specialist"
  | "no_equipment"
  | "other";

export type OverrideReason =
  | "road_blocked"
  | "hospital_refused_or_closed"
  | "patient_preference"
  | "already_diverted"
  | "crew_clinical_judgement"
  | "other";

export type TrafficMode = "normal" | "peak" | "heavy";

export type ResourceKey =
  | "icu_beds"
  | "cardiology_on_duty"
  | "cath_lab"
  | "ct_neuro"
  | "trauma_team"
  | "operating_theatre"
  | "ventilators"
  | "obstetric_theatre"
  | "blood_o_pos"
  | "blood_a_pos"
  | "blood_b_pos"
  | "blood_ab_pos"
  | "blood_o_neg";

export interface ReadinessItem {
  hospitalId: string;
  resource: ResourceKey;
  valueNum: number | null;
  valueBool: boolean | null;
  tier: DataTier;
  effectiveTier: DataTier;
  source: string;
  updatedAt: string;
  ageMinutes: number;
  needsUpdate: boolean;
}

export interface HospitalCapability {
  hospitalId: string;
  emergencyType: EmergencyType;
  pciCapable: boolean;
  verifiedBy: string;
  verifiedAt: string;
}

export interface HospitalWithReadiness {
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
  effectiveTier: DataTier;
  feedSource: string;
  lastUpdatedAt: string;
  ageMinutes: number;
  needsUpdate: boolean;
  readiness: Record<ResourceKey, ReadinessItem>;
  capabilities: EmergencyType[];
  pciCapable: boolean;
}

export interface RouteGeometry {
  coordinates: [number, number][]; // [lat, lng]
  distanceMeters: number;
  durationSeconds: number;
  source: "osrm" | "fallback";
}

export interface RankedHospitalOption {
  hospitalId: string;
  code: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
  tier: DataTier;
  effectiveTier: DataTier;
  needsUpdate: boolean;
  lastUpdatedAt: string;
  ageMinutes: number;
  distanceMeters: number;
  travelEtaMinutes: number;
  expectedWaitMinutes: number;
  totalMinutes: number;
  requiresDispatcherConfirmation: boolean;
  routeSource: "osrm" | "fallback";
  coordinates: [number, number][];
}

export interface ExcludedHospital {
  hospitalId: string;
  code: string;
  name: string;
  zone: string;
  tier: DataTier;
  effectiveTier: DataTier;
  needsUpdate: boolean;
  reasons: string[];
  distanceMeters: number;
}

export interface RecommendationResult {
  id: string;
  incidentId: string;
  version: number;
  recommendedHospitalId: string | null;
  recommended: RankedHospitalOption | null;
  backups: RankedHospitalOption[];
  estimatedCandidates: RankedHospitalOption[];
  excluded: ExcludedHospital[];
  reason: string;
  criticalOverride: boolean;
  criticalOverrideMode: "none" | "stabilisation";
  requiresDispatcherConfirmation: boolean;
  trafficMode: TrafficMode;
  trafficFactor: number;
  trigger: string;
  createdAt: string;
  supersededBy: string | null;
}

export interface PreAlertRecord {
  id: string;
  incidentId: string;
  hospitalId: string;
  hospitalName: string;
  hospitalCode: string;
  emergencyType: EmergencyType;
  conditionCategory: string;
  severity: SeverityLevel;
  etaMinutes: number;
  requiredResources: string[];
  ambulanceId: string;
  state: PreAlertState;
  unableReason: UnableReason | null;
  sentAt: string;
  acknowledgedAt: string | null;
  updatedAt: string;
  unackAlertTriggered: boolean;
  etaUpdatedAt: string;
}

export interface DecisionRecord {
  id: string;
  incidentId: string;
  actorId: string;
  actorRole: UserRole;
  actorLabel: string;
  action: "confirm" | "accept" | "override" | "reassign" | "reevaluate";
  hospitalId: string | null;
  previousHospitalId: string | null;
  reasonCode: string | null;
  note: string | null;
  clientActionId: string | null;
  createdAt: string;
}

export interface IncidentSummary {
  id: string;
  emergencyType: EmergencyType;
  severity: SeverityLevel;
  locationLabel: string;
  lat: number;
  lng: number;
  zone: string;
  patientCount: number;
  status: IncidentStatus;
  ambulanceId: string;
  recommendedHospitalId: string | null;
  assignedHospitalId: string | null;
  acceptedHospitalId: string | null;
  acceptedAt: string | null;
  frozenUntil: string | null;
  stabilisationActive: boolean;
  mergedInto: string | null;
  duplicateOfId: string | null;
  duplicateDismissed: boolean;
  outcomeCategory: IncidentOutcomeCategory | null;
  outcomeHospitalId: string | null;
  outcomeAt: string | null;
  createdAt: string;
  updatedAt: string;
  recommendation: RecommendationResult | null;
  preAlert: PreAlertRecord | null;
  duplicateCandidates?: { id: string; distanceMeters: number; createdAt: string; emergencyType: EmergencyType }[];
}

export interface IncidentDetail extends IncidentSummary {
  recommendationHistory: RecommendationResult[];
  decisions: DecisionRecord[];
  preAlerts: PreAlertRecord[];
  auditEvents: AuditEventRecord[];
}

export interface AuditEventRecord {
  id: string;
  occurredAt: string;
  actorId: string;
  actorRole: UserRole | "system";
  actorLabel: string;
  eventType: string;
  incidentId: string | null;
  hospitalId: string | null;
  dataTier: DataTier | null;
  payload: Record<string, unknown>;
}

export interface AmbulanceRecord {
  id: string;
  operator: string;
  status: "available" | "dispatched" | "transporting";
  lat: number;
  lng: number;
  lastSeenAt: string;
}

export interface AuthSession {
  userId: string;
  role: UserRole;
  displayName: string;
  hospitalId: string | null;
  ambulanceId: string | null;
  expiresAt: string;
}
