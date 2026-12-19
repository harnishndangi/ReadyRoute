import type {
  DataTier,
  EmergencyType,
  IncidentOutcomeCategory,
  IncidentStatus,
  OverrideReason,
  PreAlertState,
  SeverityLevel,
  UnableReason,
  UserRole,
} from "./types";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** 24-hour time formatted in IST or local browser time, e.g., 14:32 */
export function formatTime24(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "--:--";
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${hours}:${mins}`;
}

/** Date formatted as "19 Dec 2026" per PRD 13.8 */
export function formatDateShort(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "--";
  const day = d.getDate();
  const mon = MONTHS[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${mon} ${year}`;
}

export function formatDateTime(iso: string | Date): string {
  return `${formatDateShort(iso)}, ${formatTime24(iso)}`;
}

/** Distances in kilometres and metres, digits only */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "0 m";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

/** ETA in minutes */
export function formatEta(minutes: number): string {
  const rounded = Math.max(1, Math.round(minutes));
  return `${rounded} min`;
}

/** Human-readable age string for freshness lines */
export function formatAge(updatedAtIso: string, nowMs = Date.now()): string {
  const ts = new Date(updatedAtIso).getTime();
  if (Number.isNaN(ts)) return "Unknown age";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return `${diffSec} sec ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr} hr ${diffMin % 60} min ago`;
}

export function labelForTier(tier: DataTier): string {
  if (tier === "live") return "LIVE";
  if (tier === "reported") return "REPORTED";
  return "ESTIMATED";
}

export function labelForEmergency(type: EmergencyType): string {
  switch (type) {
    case "cardiac":
      return "Cardiac";
    case "stroke":
      return "Stroke";
    case "trauma":
      return "Trauma";
    case "obstetric":
      return "Obstetric";
  }
}

export function labelForSeverity(severity: SeverityLevel): string {
  switch (severity) {
    case "stable":
      return "Stable";
    case "unstable":
      return "Unstable";
    case "arrest":
      return "Arrest";
  }
}

export function labelForStatus(status: IncidentStatus): string {
  switch (status) {
    case "pending_confirmation":
      return "Awaiting confirmation";
    case "assigned":
      return "Sent to crew";
    case "en_route":
      return "En route";
    case "arrived":
      return "Arrived";
    case "closed":
      return "Closed";
    case "merged":
      return "Merged duplicate";
  }
}

export function labelForPreAlertState(state: PreAlertState): string {
  switch (state) {
    case "sent":
      return "Sent";
    case "acknowledged":
      return "Acknowledged";
    case "preparing":
      return "Preparing";
    case "ready":
      return "Ready";
    case "unable_to_receive":
      return "Unable to receive";
  }
}

export function labelForOverrideReason(reason: OverrideReason | string): string {
  switch (reason) {
    case "road_blocked":
      return "Road blocked";
    case "hospital_refused_or_closed":
      return "Hospital refused or closed";
    case "patient_preference":
      return "Patient preference";
    case "already_diverted":
      return "Already diverted";
    case "crew_clinical_judgement":
      return "Crew clinical judgement";
    case "other":
      return "Other";
    default:
      return reason;
  }
}

export function labelForUnableReason(reason: UnableReason | string): string {
  switch (reason) {
    case "no_bed":
      return "No bed";
    case "no_specialist":
      return "No specialist";
    case "no_equipment":
      return "No equipment";
    case "other":
      return "Other";
    default:
      return reason;
  }
}

export function labelForOutcome(outcome: IncidentOutcomeCategory): string {
  switch (outcome) {
    case "arrived":
      return "Arrived";
    case "diverted":
      return "Diverted";
    case "cancelled":
      return "Cancelled";
  }
}

export function labelForRole(role: UserRole | "system"): string {
  switch (role) {
    case "crew":
      return "Ambulance crew";
    case "dispatcher":
      return "Dispatcher";
    case "hospital":
      return "Hospital staff";
    case "clinical_lead":
      return "Clinical lead";
    case "admin":
      return "Platform admin";
    case "system":
      return "System";
  }
}

export function homeRouteForRole(role: UserRole): string {
  switch (role) {
    case "dispatcher":
      return "/dispatch";
    case "crew":
      return "/crew";
    case "hospital":
      return "/hospital";
    case "clinical_lead":
    case "admin":
      return "/audit";
  }
}

export const OVERRIDE_REASONS: { value: OverrideReason; label: string }[] = [
  { value: "road_blocked", label: "Road blocked" },
  { value: "hospital_refused_or_closed", label: "Hospital refused or closed" },
  { value: "patient_preference", label: "Patient preference" },
  { value: "already_diverted", label: "Already diverted" },
  { value: "crew_clinical_judgement", label: "Crew clinical judgement" },
  { value: "other", label: "Other" },
];

export const UNABLE_REASONS: { value: UnableReason; label: string }[] = [
  { value: "no_bed", label: "No bed" },
  { value: "no_specialist", label: "No specialist" },
  { value: "no_equipment", label: "No equipment" },
  { value: "other", label: "Other" },
];

export const EVENT_TYPE_LABELS: Record<string, string> = {
  INCIDENT_CREATED: "Incident created",
  INCIDENT_MERGED: "Duplicate merged",
  INCIDENT_DUPLICATE_DISMISSED: "Duplicate dismissed",
  INCIDENT_CLOSED: "Incident closed",
  RECOMMENDATION_CREATED: "Recommendation generated",
  RECOMMENDATION_REEVALUATED: "Re-evaluated",
  DISPATCHER_CONFIRMED: "Dispatcher confirmed",
  DISPATCHER_REASSIGNED: "Dispatcher reassigned",
  CREW_ACCEPTED: "Crew accepted",
  CREW_OVERRIDE: "Crew override",
  CREW_STATUS_CHANGED: "Patient status changed",
  CREW_STABILISED: "Patient stabilised",
  READINESS_UPDATED: "Readiness updated",
  READINESS_CONFIRMED: "Readiness confirmed",
  INTAKE_CHANGED: "Intake status changed",
  FEED_INGESTED: "Simulated feed received",
  PREALERT_SENT: "Pre-alert sent",
  PREALERT_STATE_CHANGED: "Pre-alert updated",
  PREALERT_ETA_REFRESHED: "Pre-alert ETA refreshed",
  PREALERT_UNACK_TIMEOUT: "Pre-alert timeout alert",
  STALENESS_DOWNGRADED: "Tier downgraded (stale)",
  AUTH_LOGIN: "User signed in",
  AUTH_LOGOUT: "User signed out",
};

export function labelForEventType(eventType: string): string {
  return EVENT_TYPE_LABELS[eventType] ?? eventType;
}
