import type {
  DataTier,
  EmergencyType,
  ExcludedHospital,
  HospitalWithReadiness,
  RankedHospitalOption,
  ResourceKey,
  RouteGeometry,
  SeverityLevel,
  TrafficMode,
} from "./types";
import { getTrafficFactor } from "./routing";

/**
 * FR-22: Staleness thresholds in minutes.
 * - Tier 1 (live) downgrades after 5 minutes of silence -> reported (and to estimated after 45 min)
 * - Tier 2 (reported) downgrades after 45 minutes -> estimated
 * - Needs update flag shown on hospital/card data older than 30 minutes (P07)
 */
export const TIER1_STALE_MINUTES = 5;
export const TIER2_STALE_MINUTES = 45;
export const NEEDS_UPDATE_MINUTES = 30;
export const FREEZE_SECONDS = 60;
export const PREALERT_UNACK_SECONDS = 120;

export function computeEffectiveTier(
  declaredTier: DataTier,
  updatedAtIso: string,
  nowMs = Date.now()
): { effectiveTier: DataTier; ageMinutes: number; needsUpdate: boolean } {
  const ts = new Date(updatedAtIso).getTime();
  const ageMinutes = Number.isNaN(ts)
    ? 999
    : Math.max(0, (nowMs - ts) / 60_000);

  let effectiveTier: DataTier = declaredTier;
  if (declaredTier === "live") {
    if (ageMinutes > TIER2_STALE_MINUTES) {
      effectiveTier = "estimated";
    } else if (ageMinutes > TIER1_STALE_MINUTES) {
      effectiveTier = "reported";
    }
  } else if (declaredTier === "reported") {
    if (ageMinutes > TIER2_STALE_MINUTES) {
      effectiveTier = "estimated";
    }
  }

  return {
    effectiveTier,
    ageMinutes: Math.round(ageMinutes),
    needsUpdate: ageMinutes > NEEDS_UPDATE_MINUTES,
  };
}

function tierConfidenceRank(tier: DataTier): number {
  if (tier === "live") return 3;
  if (tier === "reported") return 2;
  return 1;
}

export function requiredResourcesForEmergency(
  emergencyType: EmergencyType,
  stabilisationMode: boolean
): string[] {
  if (stabilisationMode) {
    return ["ICU bed", "Ventilator", "Emergency resuscitation"];
  }
  switch (emergencyType) {
    case "cardiac":
      return ["Cardiology on duty", "ICU bed", "Cath lab / PCI"];
    case "stroke":
      return ["CT scanner", "Neurology on duty", "ICU / stroke bed"];
    case "trauma":
      return ["Trauma team", "Operating theatre", "Blood units"];
    case "obstetric":
      return ["Obstetric theatre", "ICU bed", "Blood units"];
  }
}

export function requiredResourceKeys(
  emergencyType: EmergencyType,
  stabilisationMode: boolean
): ResourceKey[] {
  if (stabilisationMode) {
    return ["icu_beds", "ventilators"];
  }
  switch (emergencyType) {
    case "cardiac":
      return ["cardiology_on_duty", "icu_beds", "cath_lab"];
    case "stroke":
      return ["ct_neuro", "icu_beds"];
    case "trauma":
      return ["trauma_team", "operating_theatre", "blood_o_pos"];
    case "obstetric":
      return ["obstetric_theatre", "icu_beds", "blood_o_pos"];
  }
}

function totalBloodUnits(hospital: HospitalWithReadiness): number {
  const keys: ResourceKey[] = [
    "blood_o_pos",
    "blood_a_pos",
    "blood_b_pos",
    "blood_ab_pos",
    "blood_o_neg",
  ];
  return keys.reduce((sum, key) => sum + (hospital.readiness[key]?.valueNum ?? 0), 0);
}

/**
 * Evaluates whether a single hospital satisfies the gate for the incident.
 * Returns empty array if eligible; otherwise plain-language reasons (FR-04).
 */
export function evaluateHospitalGate(
  hospital: HospitalWithReadiness,
  emergencyType: EmergencyType,
  severity: SeverityLevel
): { eligible: boolean; reasons: string[]; gateTier: DataTier } {
  const reasons: string[] = [];
  const r = hospital.readiness;

  if (!hospital.accepting) {
    reasons.push("Not accepting new ambulance intake.");
  }

  const icu = r.icu_beds?.valueNum ?? 0;
  const cardio = Boolean(r.cardiology_on_duty?.valueBool);
  const cath = Boolean(r.cath_lab?.valueBool);
  const ctNeuro = Boolean(r.ct_neuro?.valueBool);
  const trauma = Boolean(r.trauma_team?.valueBool);
  const ot = Boolean(r.operating_theatre?.valueBool);
  const vents = r.ventilators?.valueNum ?? 0;
  const obs = Boolean(r.obstetric_theatre?.valueBool);
  const bloodTotal = totalBloodUnits(hospital);

  // FR-06: Arrest uses nearest hospital capable of immediate stabilisation.
  // Unstable cardiac/etc. still checks definitive capability when available,
  // and labels the recommendation as a critical override.
  const isStabilisationOnly = severity === "arrest";

  if (isStabilisationOnly) {
    if (icu < 1) reasons.push("No ICU bed free for stabilisation.");
    if (vents < 1) reasons.push("No ventilator available.");
  } else {
    if (emergencyType === "cardiac") {
      if (!hospital.capabilities.includes("cardiac")) {
        reasons.push("Cardiac care capability is not verified.");
      }
      if (!cardio) reasons.push("Cardiology specialist not on duty.");
      if (icu < 1) reasons.push("No ICU bed free.");
      if (!cath && !hospital.pciCapable) {
        reasons.push("Cath lab is busy and hospital is not PCI-capable.");
      } else if (!cath) {
        reasons.push("Cath lab is currently busy.");
      }
    } else if (emergencyType === "stroke") {
      if (!hospital.capabilities.includes("stroke")) {
        reasons.push("Stroke capability is not verified.");
      }
      if (!ctNeuro) reasons.push("CT and neurology not available.");
      if (icu < 1) reasons.push("No stroke or ICU bed free.");
    } else if (emergencyType === "trauma") {
      if (!hospital.capabilities.includes("trauma")) {
        reasons.push("Trauma capability is not verified.");
      }
      if (!trauma) reasons.push("Trauma team not on duty.");
      if (!ot) reasons.push("Operating theatre not free.");
      if (bloodTotal < 2) reasons.push("Insufficient blood units available.");
    } else if (emergencyType === "obstetric") {
      if (!hospital.capabilities.includes("obstetric")) {
        reasons.push("Obstetric capability is not verified.");
      }
      if (!obs) reasons.push("Obstetric theatre not free.");
      if (icu < 1) reasons.push("No ICU bed free.");
      if (bloodTotal < 2) reasons.push("Insufficient blood units available.");
    }
  }

  // Worst effective tier across required gate items governs FR-05 auto-selection.
  const gateKeys = requiredResourceKeys(emergencyType, isStabilisationOnly);
  let gateTier: DataTier = hospital.effectiveTier;
  for (const k of gateKeys) {
    const item = r[k];
    if (!item) continue;
    if (tierConfidenceRank(item.effectiveTier) < tierConfidenceRank(gateTier)) {
      gateTier = item.effectiveTier;
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    gateTier,
  };
}

export interface ComputeRankingInput {
  hospitals: HospitalWithReadiness[];
  routesByHospitalId: Record<string, RouteGeometry>;
  emergencyType: EmergencyType;
  severity: SeverityLevel;
  trafficMode: TrafficMode;
  forceDefinitiveCare?: boolean;
}

export interface ComputeRankingOutput {
  recommended: RankedHospitalOption | null;
  backups: RankedHospitalOption[];
  estimatedCandidates: RankedHospitalOption[];
  excluded: ExcludedHospital[];
  reason: string;
  criticalOverride: boolean;
  criticalOverrideMode: "none" | "stabilisation";
  requiresDispatcherConfirmation: boolean;
  trafficFactor: number;
}

export function computeHospitalRanking(
  input: ComputeRankingInput
): ComputeRankingOutput {
  const effectiveSeverity: SeverityLevel =
    input.forceDefinitiveCare && input.severity === "arrest"
      ? "stable"
      : input.severity;
  const isStabilisation = effectiveSeverity === "arrest";
  const isCriticalOverride =
    !input.forceDefinitiveCare &&
    (input.severity === "unstable" || input.severity === "arrest");
  const trafficFactor = getTrafficFactor(input.trafficMode);

  const autoEligible: RankedHospitalOption[] = [];
  const estimatedEligible: RankedHospitalOption[] = [];
  const excluded: ExcludedHospital[] = [];

  for (const hospital of input.hospitals) {
    const route = input.routesByHospitalId[hospital.id];
    const distanceMeters = route?.distanceMeters ?? 5000;
    const rawEtaMinutes = route
      ? (route.durationSeconds * trafficFactor) / 60
      : 15;
    const travelEtaMinutes = Math.max(1, Math.round(rawEtaMinutes));
    const expectedWaitMinutes = isStabilisation
      ? 0
      : Math.max(0, hospital.expectedWaitMinutes);
    const totalMinutes = travelEtaMinutes + expectedWaitMinutes;

    const gate = evaluateHospitalGate(
      hospital,
      input.emergencyType,
      effectiveSeverity
    );

    if (!gate.eligible) {
      excluded.push({
        hospitalId: hospital.id,
        code: hospital.code,
        name: hospital.name,
        zone: hospital.zone,
        tier: hospital.tier,
        effectiveTier: hospital.effectiveTier,
        needsUpdate: hospital.needsUpdate,
        reasons: gate.reasons,
        distanceMeters,
      });
      continue;
    }

    const option: RankedHospitalOption = {
      hospitalId: hospital.id,
      code: hospital.code,
      name: hospital.name,
      zone: hospital.zone,
      lat: hospital.lat,
      lng: hospital.lng,
      tier: hospital.tier,
      effectiveTier: gate.gateTier,
      needsUpdate: hospital.needsUpdate,
      lastUpdatedAt: hospital.lastUpdatedAt,
      ageMinutes: hospital.ageMinutes,
      distanceMeters,
      travelEtaMinutes,
      expectedWaitMinutes,
      totalMinutes,
      requiresDispatcherConfirmation: gate.gateTier === "estimated",
      routeSource: route?.source ?? "fallback",
      coordinates: route?.coordinates ?? [[hospital.lat, hospital.lng]],
    };

    if (gate.gateTier === "estimated") {
      // FR-05: Estimated (Tier 3) data cannot satisfy automatic selection.
      estimatedEligible.push(option);
    } else {
      autoEligible.push(option);
    }
  }

  const compareOptions = (a: RankedHospitalOption, b: RankedHospitalOption) => {
    const primaryA = isCriticalOverride ? a.travelEtaMinutes : a.totalMinutes;
    const primaryB = isCriticalOverride ? b.travelEtaMinutes : b.totalMinutes;
    if (primaryA !== primaryB) return primaryA - primaryB;
    if (a.totalMinutes !== b.totalMinutes) return a.totalMinutes - b.totalMinutes;
    if (a.distanceMeters !== b.distanceMeters) {
      return a.distanceMeters - b.distanceMeters;
    }
    return (
      tierConfidenceRank(b.effectiveTier) - tierConfidenceRank(a.effectiveTier)
    );
  };

  autoEligible.sort(compareOptions);
  estimatedEligible.sort(compareOptions);
  excluded.sort((a, b) => a.distanceMeters - b.distanceMeters);

  let recommended: RankedHospitalOption | null = null;
  let backups: RankedHospitalOption[] = [];
  let requiresDispatcherConfirmation = false;

  if (autoEligible.length > 0) {
    recommended = autoEligible[0];
    backups = autoEligible.slice(1, 3);
  } else if (estimatedEligible.length > 0) {
    recommended = estimatedEligible[0];
    backups = estimatedEligible.slice(1, 3);
    requiresDispatcherConfirmation = true;
  }

  let reason = "No hospital currently meets the readiness gate.";
  if (recommended) {
    const nearestAny = [...autoEligible, ...estimatedEligible, ...excluded].reduce<
      number | null
    >((min, item) => {
      if (min === null) return item.distanceMeters;
      return Math.min(min, item.distanceMeters);
    }, null);

    const tierLabel = recommended.effectiveTier.toUpperCase();
    if (isStabilisation) {
      reason = `Critical override: ${recommended.code} (${recommended.name}) is the nearest hospital able to stabilise the patient (${recommended.travelEtaMinutes} min ETA, ${tierLabel} data).`;
    } else if (requiresDispatcherConfirmation) {
      reason = `${recommended.code} (${recommended.name}): only Tier 3 ESTIMATED data meets the gate. ${recommended.totalMinutes} min total. Dispatcher confirmation required.`;
    } else {
      const capSummary =
        input.emergencyType === "cardiac"
          ? "ICU bed, cardiology on duty, and cath lab ready."
          : input.emergencyType === "stroke"
            ? "CT/neurology and ICU bed ready."
            : input.emergencyType === "trauma"
              ? "Trauma team, operating theatre, and blood ready."
              : "Obstetric theatre, ICU bed, and blood ready.";
      const extraText =
        nearestAny !== null && recommended.distanceMeters > nearestAny + 200
          ? " Nearest option failed the readiness gate."
          : "";
      const overridePrefix = isCriticalOverride ? "Critical override: " : "";
      reason = `${overridePrefix}${recommended.code}: ${capSummary} ${recommended.totalMinutes} min total (${recommended.travelEtaMinutes} min drive + ${recommended.expectedWaitMinutes} min wait).${extraText}`;
    }
  }

  return {
    recommended,
    backups,
    estimatedCandidates: estimatedEligible,
    excluded,
    reason,
    criticalOverride: isCriticalOverride,
    criticalOverrideMode: isStabilisation ? "stabilisation" : "none",
    requiresDispatcherConfirmation,
    trafficFactor,
  };
}

/**
 * FR-08: 60-second freeze rule after crew acceptance unless a safety trigger applies.
 */
export function canAutoChangeAfterAcceptance(params: {
  frozenUntilIso: string | null;
  trigger: string;
  nowMs?: number;
}): boolean {
  const safetyTriggers = new Set([
    "intake_closed",
    "resource_dropped_to_zero",
    "patient_status_changed",
    "crew_override",
    "dispatcher_request",
    "crew_stabilised",
    "unable_to_receive",
  ]);
  if (safetyTriggers.has(params.trigger)) {
    return true;
  }
  if (!params.frozenUntilIso) return true;
  const frozenMs = new Date(params.frozenUntilIso).getTime();
  return (params.nowMs ?? Date.now()) >= frozenMs;
}
