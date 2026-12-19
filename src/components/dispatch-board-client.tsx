"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Plus, RefreshCw, ArrowRight, Wifi, WifiOff } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import {
  Banner,
  Button,
  Card,
  CriticalBadge,
  EmptyState,
  ExcludedBadge,
  NeedsUpdateLabel,
  SelectedBadge,
  SkeletonBlock,
  TierBadge,
  Toast,
} from "@/components/ui";
import {
  formatDistance,
  formatEta,
  formatTime24,
  labelForEmergency,
  labelForPreAlertState,
  labelForSeverity,
  labelForStatus,
} from "@/lib/format";
import type {
  AmbulanceRecord,
  AuthSession,
  EmergencyType,
  HospitalWithReadiness,
  IncidentSummary,
  SeverityLevel,
  TrafficMode,
} from "@/lib/types";

const MumbaiMap = dynamic(() => import("@/components/mumbai-map"), {
  ssr: false,
  loading: () => <SkeletonBlock className="h-[520px] w-full" />,
});

const LOCATION_PRESETS = [
  { label: "Dadar East (TT Circle)", lat: 19.0265, lng: 72.8525, zone: "Central" },
  { label: "Sion Flyover Junction", lat: 19.0412, lng: 72.8615, zone: "Central" },
  { label: "Bandra West (Linking Rd)", lat: 19.0596, lng: 72.8295, zone: "West" },
  { label: "Worli Sea Face", lat: 19.007, lng: 72.8152, zone: "South" },
  { label: "Parel Bridge", lat: 19.0035, lng: 72.845, zone: "Central" },
];

export function DispatchBoardClient({ session }: { session: AuthSession }) {
  const isReadOnly = session.role !== "dispatcher";
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [hospitals, setHospitals] = useState<HospitalWithReadiness[]>([]);
  const [ambulances, setAmbulances] = useState<AmbulanceRecord[]>([]);
  const [trafficMode, setTrafficMode] = useState<TrafficMode>("normal");
  const [trafficFactor, setTrafficFactor] = useState<number>(1.0);
  const [updatedAt, setUpdatedAt] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);

  const [statusFilter, setStatusFilter] = useState("all");
  const [zoneFilter, setZoneFilter] = useState("all");

  const [createOpen, setCreateOpen] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignHospitalId, setReassignHospitalId] = useState("");
  const [reassignReason, setReassignReason] = useState("");
  const [busyAction, setBusyAction] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [timeoutNotice, setTimeoutNotice] = useState<string | null>(null);

  // Create incident form state
  const [newEmergencyType, setNewEmergencyType] =
    useState<EmergencyType>("cardiac");
  const [newSeverity, setNewSeverity] = useState<SeverityLevel>("unstable");
  const [newPresetIdx, setNewPresetIdx] = useState(0);
  const [newLocationLabel, setNewLocationLabel] = useState(
    LOCATION_PRESETS[0].label
  );
  const [newLat, setNewLat] = useState(LOCATION_PRESETS[0].lat);
  const [newLng, setNewLng] = useState(LOCATION_PRESETS[0].lng);
  const [newZone, setNewZone] = useState(LOCATION_PRESETS[0].zone);
  const [newPatientCount, setNewPatientCount] = useState(1);
  const [newAmbulanceId, setNewAmbulanceId] = useState("AMB-108-04");

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 4000);
  }, []);

  const loadBoard = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (zoneFilter !== "all") qs.set("zone", zoneFilter);
      const res = await fetch(`/api/incidents?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Feed unavailable");
      const json = (await res.json()) as {
        incidents: IncidentSummary[];
        hospitals: HospitalWithReadiness[];
        ambulances: AmbulanceRecord[];
        trafficMode: TrafficMode;
        trafficFactor: number;
        updatedAt: string;
      };
      setIncidents(json.incidents);
      setHospitals(json.hospitals);
      setAmbulances(json.ambulances);
      setTrafficMode(json.trafficMode);
      setTrafficFactor(json.trafficFactor);
      setUpdatedAt(json.updatedAt);
      setConnected(true);
      setErrorBanner(null);

      // Keep currently selected incident stable across live updates (PRD P03)
      if (!selectedIdRef.current && json.incidents.length > 0) {
        setSelectedId(json.incidents[0].id);
      } else if (
        selectedIdRef.current &&
        !json.incidents.some((inc) => inc.id === selectedIdRef.current)
      ) {
        setSelectedId(json.incidents[0]?.id ?? null);
      }
    } catch {
      setConnected(false);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, zoneFilter]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  // SSE live updates + fallback poll
  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onopen = () => setConnected(true);
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as {
          type?: string;
          message?: string;
        };
        if (data.type === "heartbeat") return;
        if (data.type === "prealert.timeout" && data.message) {
          setTimeoutNotice(data.message);
        }
        void loadBoard();
      } catch {
        // Ignore malformed event
      }
    };
    es.onerror = () => {
      setConnected(false);
    };

    const poll = setInterval(() => {
      void loadBoard();
    }, 5000);

    return () => {
      es.close();
      clearInterval(poll);
    };
  }, [loadBoard]);

  const tierCounts = useMemo(() => {
    let live = 0;
    let reported = 0;
    let estimated = 0;
    for (const h of hospitals) {
      if (h.effectiveTier === "live") live += 1;
      else if (h.effectiveTier === "reported") reported += 1;
      else estimated += 1;
    }
    return { live, reported, estimated };
  }, [hospitals]);

  const selectedIncident = useMemo(
    () => incidents.find((inc) => inc.id === selectedId) ?? null,
    [incidents, selectedId]
  );

  const selectedRec = selectedIncident?.recommendation ?? null;
  const activeDestId =
    selectedIncident?.acceptedHospitalId ??
    selectedIncident?.assignedHospitalId ??
    selectedRec?.recommendedHospitalId ??
    null;

  const activeRouteCoords = useMemo(() => {
    if (!selectedRec) return [];
    const targetId = activeDestId;
    if (selectedRec.recommended?.hospitalId === targetId) {
      return selectedRec.recommended.coordinates;
    }
    const backup = selectedRec.backups.find((b) => b.hospitalId === targetId);
    if (backup) return backup.coordinates;
    const est = selectedRec.estimatedCandidates.find(
      (b) => b.hospitalId === targetId
    );
    if (est) return est.coordinates;
    return selectedRec.recommended?.coordinates ?? [];
  }, [selectedRec, activeDestId]);

  const excludedHospitalIds = useMemo(
    () => selectedRec?.excluded.map((e) => e.hospitalId) ?? [],
    [selectedRec]
  );

  const hospitalById = useMemo(
    () => new Map(hospitals.map((h) => [h.id, h])),
    [hospitals]
  );

  async function handleCreateIncident(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emergencyType: newEmergencyType,
          severity: newSeverity,
          locationLabel: newLocationLabel,
          lat: Number(newLat),
          lng: Number(newLng),
          zone: newZone,
          patientCount: Number(newPatientCount),
          ambulanceId: newAmbulanceId,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        incident?: IncidentSummary;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.incident) {
        setErrorBanner(json.error ?? "Could not create incident.");
        return;
      }
      setSelectedId(json.incident.id);
      setCreateOpen(false);
      await loadBoard();
      showToast(`Incident ${json.incident.id} created.`);
    } catch {
      setErrorBanner("Network error while creating incident.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleConfirm() {
    if (!selectedIncident) return;
    setBusyAction(true);
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/incidents/${selectedIncident.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          hospitalId: selectedRec?.recommendedHospitalId ?? undefined,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorBanner(json.error ?? "Failed to confirm recommendation.");
        return;
      }
      await loadBoard();
      showToast("Recommendation confirmed and sent to crew.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleReassignSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedIncident) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/incidents/${selectedIncident.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reassign",
          hospitalId: reassignHospitalId,
          reason: reassignReason,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorBanner(json.error ?? "Failed to reassign.");
        return;
      }
      setReassignOpen(false);
      setReassignReason("");
      await loadBoard();
      showToast("Incident reassigned.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleReevaluate() {
    if (!selectedIncident) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/incidents/${selectedIncident.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reevaluate" }),
      });
      if (!res.ok) {
        setErrorBanner("Failed to re-evaluate incident.");
        return;
      }
      await loadBoard();
      showToast("Recommendation re-evaluated.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleMerge(targetId: string) {
    if (!selectedIncident) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/incidents/${selectedIncident.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "merge", targetIncidentId: targetId }),
      });
      if (res.ok) {
        setSelectedId(targetId);
        await loadBoard();
        showToast(`Merged into ${targetId}.`);
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDismissDuplicate() {
    if (!selectedIncident) return;
    await fetch(`/api/incidents/${selectedIncident.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dismiss_duplicate" }),
    });
    await loadBoard();
  }

  async function handleTrafficChange(mode: TrafficMode) {
    const res = await fetch("/api/traffic", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    if (res.ok) {
      await loadBoard();
      showToast(`Traffic factor updated (${mode}).`);
    }
  }

  const unackTimedOutIncidents = incidents.filter(
    (inc) => inc.preAlert?.unackAlertTriggered && inc.preAlert.state === "sent"
  );

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#1F2933]">
      <AppHeader
        session={session}
        rightSlot={
          !isReadOnly ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              New incident
            </Button>
          ) : null
        }
      />

      {/* Status top bar per PRD P03 */}
      <div className="border-b border-[#D1D5DB] bg-white">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2">
          <div className="flex flex-wrap items-center gap-4 text-[14px]">
            <span
              className={`inline-flex items-center gap-1.5 font-semibold ${
                connected ? "text-[#1E6B3A]" : "text-[#B42318]"
              }`}
            >
              {connected ? (
                <Wifi className="h-4 w-4" aria-hidden="true" />
              ) : (
                <WifiOff className="h-4 w-4" aria-hidden="true" />
              )}
              {connected ? "Connected" : "Offline"}
            </span>
            <span className="text-[#4B5563]">
              Updated {updatedAt ? formatTime24(updatedAt) : "--:--"}
            </span>
            {isReadOnly ? (
              <span className="rounded border border-[#6B7280] px-2 py-0.5 font-semibold text-[#1F2933]">
                Read only
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[14px]">
            <span className="font-semibold text-[#1F2933]">Hospitals:</span>
            <span className="inline-flex items-center gap-1.5">
              <TierBadge tier="live" />
              <span>{tierCounts.live}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <TierBadge tier="reported" />
              <span>{tierCounts.reported}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <TierBadge tier="estimated" />
              <span>{tierCounts.estimated}</span>
            </span>
            {!isReadOnly ? (
              <label className="inline-flex items-center gap-1.5 border-l border-[#D1D5DB] pl-3">
                <span className="font-semibold text-[#1F2933]">Traffic:</span>
                <select
                  aria-label="Simulated traffic factor"
                  value={trafficMode}
                  onChange={(e) =>
                    void handleTrafficChange(e.target.value as TrafficMode)
                  }
                  className="min-h-[36px] rounded border border-[#6B7280] bg-white px-2 text-[14px] text-[#1F2933]"
                >
                  <option value="normal">Normal (1.0x)</option>
                  <option value="peak">Peak (1.45x)</option>
                  <option value="heavy">Heavy (1.8x)</option>
                </select>
              </label>
            ) : (
              <span className="text-[#4B5563]">
                Traffic: {trafficMode} ({trafficFactor}x)
              </span>
            )}
          </div>
        </div>
      </div>

      <main id="main-content" className="mx-auto max-w-[1600px] p-4 space-y-3">
        {!connected ? (
          <Banner tone="critical" title="Feed offline">
            Live connection lost. Showing last saved board snapshot. Fall back to phone or radio if outage continues.
          </Banner>
        ) : null}

        {timeoutNotice || unackTimedOutIncidents.length > 0 ? (
          <Banner
            tone="warning"
            title="Pre-alert acknowledgement overdue (2+ min)"
            action={
              timeoutNotice ? (
                <Button
                  variant="secondary"
                  onClick={() => setTimeoutNotice(null)}
                >
                  Acknowledge alert
                </Button>
              ) : null
            }
          >
            {timeoutNotice ??
              `${unackTimedOutIncidents.map((i) => i.id).join(", ")} has not been acknowledged by the receiving hospital. The route has NOT been changed automatically.`}
          </Banner>
        ) : null}

        {errorBanner ? <Banner tone="critical">{errorBanner}</Banner> : null}

        {/* Three-column layout per PRD 13.5: queue 320px, map flexible, summary 360px */}
        <div className="grid gap-4 xl:grid-cols-[320px_1fr_360px]">
          {/* Left Column: Incident Queue */}
          <Card className="flex flex-col overflow-hidden">
            <div className="border-b border-[#D1D5DB] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <h1 className="text-[18px] font-semibold text-[#1F2933]">
                  Incident queue
                </h1>
                <span className="text-[14px] font-semibold text-[#4B5563]">
                  {incidents.length} total
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="min-h-[38px] rounded border border-[#6B7280] bg-white px-2 text-[14px]"
                >
                  <option value="all">All statuses</option>
                  <option value="pending_confirmation">Awaiting confirmation</option>
                  <option value="assigned">Sent to crew</option>
                  <option value="en_route">En route</option>
                  <option value="closed">Closed</option>
                </select>
                <select
                  aria-label="Filter by zone"
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                  className="min-h-[38px] rounded border border-[#6B7280] bg-white px-2 text-[14px]"
                >
                  <option value="all">All zones</option>
                  <option value="Central">Central</option>
                  <option value="West">West</option>
                  <option value="South">South</option>
                </select>
              </div>
            </div>

            <div className="max-h-[580px] overflow-y-auto p-2 space-y-2">
              {loading ? (
                <>
                  <SkeletonBlock className="h-24 w-full" />
                  <SkeletonBlock className="h-24 w-full" />
                </>
              ) : incidents.length === 0 ? (
                <EmptyState
                  title="No open incidents"
                  description="Create an incident to run the eligibility gate and generate a hospital recommendation."
                  action={
                    !isReadOnly ? (
                      <Button onClick={() => setCreateOpen(true)}>
                        New incident
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                incidents.map((inc) => {
                  const active = inc.id === selectedId;
                  const destHosp = hospitalById.get(
                    inc.acceptedHospitalId ??
                      inc.assignedHospitalId ??
                      inc.recommendedHospitalId ??
                      ""
                  );
                  return (
                    <button
                      key={inc.id}
                      type="button"
                      onClick={() => setSelectedId(inc.id)}
                      className={`w-full rounded-lg border-2 p-3 text-left cursor-pointer ${
                        active
                          ? "border-[#1D4E89] bg-[#EEF4FB]"
                          : "border-[#D1D5DB] bg-white hover:bg-[#F5F7FA]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[16px] font-semibold text-[#1F2933]">
                          {inc.id}
                        </span>
                        <span className="text-[14px] text-[#4B5563]">
                          {formatTime24(inc.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[16px] font-semibold text-[#1D4E89]">
                        {labelForEmergency(inc.emergencyType)} ·{" "}
                        {labelForSeverity(inc.severity)}
                      </p>
                      <p className="text-[14px] text-[#4B5563]">
                        {inc.locationLabel} ({inc.zone})
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[14px]">
                        <span className="font-semibold text-[#1F2933]">
                          {labelForStatus(inc.status)}
                        </span>
                        {destHosp ? (
                          <span className="text-[#4B5563]">{destHosp.code}</span>
                        ) : null}
                      </div>
                      {inc.preAlert ? (
                        <p className="mt-1 text-[14px] font-semibold text-[#1E6B3A]">
                          Pre-alert: {labelForPreAlertState(inc.preAlert.state)}
                        </p>
                      ) : null}
                      {inc.duplicateCandidates && inc.duplicateCandidates.length > 0 ? (
                        <p className="mt-1 text-[14px] font-semibold text-[#8A5300]">
                          Possible duplicate detected
                        </p>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </Card>

          {/* Centre Column: Map */}
          <div className="space-y-3">
            <MumbaiMap
              hospitals={hospitals}
              ambulances={ambulances}
              incidentLocation={
                selectedIncident
                  ? {
                      lat: selectedIncident.lat,
                      lng: selectedIncident.lng,
                      label: `${selectedIncident.id}: ${selectedIncident.locationLabel}`,
                    }
                  : null
              }
              selectedHospitalId={activeDestId}
              excludedHospitalIds={excludedHospitalIds}
              routeCoordinates={activeRouteCoords}
              heightClass="h-[560px]"
            />

            {/* Compact hospital legend table under map */}
            <Card className="p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                <p className="font-semibold text-[#1F2933]">
                  Hospital readiness snapshot (click pin on map for detail)
                </p>
                <span className="text-[#4B5563]">
                  Labels always show text tier, not colour alone
                </span>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {hospitals.map((h) => (
                  <div
                    key={h.id}
                    className="rounded border border-[#D1D5DB] bg-[#F5F7FA] px-2.5 py-2 text-[14px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#1F2933]">{h.code}</span>
                      <TierBadge tier={h.effectiveTier} />
                    </div>
                    <p className="truncate text-[#4B5563]">{h.shortLabel}</p>
                    <p className="text-[#1F2933]">
                      {h.accepting ? "Accepting" : "Not accepting"} · ICU{" "}
                      {h.readiness.icu_beds?.valueNum ?? 0}
                      {h.needsUpdate ? (
                        <span className="ml-2">
                          <NeedsUpdateLabel />
                        </span>
                      ) : null}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Right Column: Selected Incident Summary */}
          <Card className="p-4 space-y-4 h-fit">
            {!selectedIncident ? (
              <EmptyState
                title="No incident selected"
                description="Choose an incident from the queue or create a new incident."
              />
            ) : (
              <>
                <div className="flex items-start justify-between gap-2 border-b border-[#D1D5DB] pb-3">
                  <div>
                    <h2 className="text-[22px] font-semibold leading-[30px] text-[#1F2933]">
                      {selectedIncident.id}
                    </h2>
                    <p className="text-[16px] text-[#4B5563]">
                      {labelForEmergency(selectedIncident.emergencyType)} ·{" "}
                      {labelForSeverity(selectedIncident.severity)} ·{" "}
                      {selectedIncident.patientCount}{" "}
                      {selectedIncident.patientCount === 1 ? "patient" : "patients"}
                    </p>
                    <p className="text-[14px] text-[#4B5563]">
                      {selectedIncident.locationLabel} ({selectedIncident.ambulanceId})
                    </p>
                  </div>
                  <Link
                    href={`/dispatch/incidents/${selectedIncident.id}`}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#6B7280] bg-white px-3 text-[14px] font-semibold text-[#1D4E89] hover:bg-[#F5F7FA]"
                  >
                    Detail
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>

                {selectedIncident.duplicateCandidates &&
                selectedIncident.duplicateCandidates.length > 0 &&
                !isReadOnly ? (
                  <Banner tone="warning" title="Possible duplicate">
                    Within 300 m and 10 min of{" "}
                    {selectedIncident.duplicateCandidates[0].id} (
                    {selectedIncident.duplicateCandidates[0].distanceMeters} m).
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        onClick={() =>
                          void handleMerge(
                            selectedIncident.duplicateCandidates![0].id
                          )
                        }
                      >
                        Merge into {selectedIncident.duplicateCandidates[0].id}
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => void handleDismissDuplicate()}
                      >
                        Keep separate
                      </Button>
                    </div>
                  </Banner>
                ) : null}

                {selectedRec?.criticalOverride ? (
                  <div className="space-y-1">
                    <CriticalBadge
                      label={
                        selectedRec.criticalOverrideMode === "stabilisation"
                          ? "CRITICAL OVERRIDE · STABILISATION"
                          : "CRITICAL OVERRIDE"
                      }
                    />
                  </div>
                ) : null}

                {selectedRec?.requiresDispatcherConfirmation ? (
                  <Banner tone="warning" title="Tier 3 Estimated data only">
                    Dispatcher confirmation is required before sending this destination to the crew.
                  </Banner>
                ) : null}

                {/* Recommended Hospital (above the fold!) */}
                <div className="rounded-lg border-2 border-[#1D4E89] bg-[#EEF4FB] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <SelectedBadge label="RECOMMENDED" />
                    {selectedRec?.recommended ? (
                      <TierBadge tier={selectedRec.recommended.effectiveTier} />
                    ) : null}
                  </div>
                  {selectedRec?.recommended ? (
                    <>
                      <p className="text-[18px] font-semibold text-[#1F2933]">
                        {selectedRec.recommended.code}:{" "}
                        {selectedRec.recommended.name}
                      </p>
                      <p className="text-[16px] font-semibold text-[#1D4E89]">
                        {formatEta(selectedRec.recommended.totalMinutes)} total (
                        {formatEta(selectedRec.recommended.travelEtaMinutes)} drive +{" "}
                        {selectedRec.recommended.expectedWaitMinutes} min wait) ·{" "}
                        {formatDistance(selectedRec.recommended.distanceMeters)}
                      </p>
                      <p className="text-[14px] text-[#1F2933]">
                        {selectedRec.reason}
                      </p>
                    </>
                  ) : (
                    <p className="text-[16px] text-[#B42318]">
                      No hospital currently meets the readiness gate.
                    </p>
                  )}
                </div>

                {/* Pre-alert live status */}
                {selectedIncident.preAlert ? (
                  <div className="rounded-lg border border-[#D1D5DB] bg-[#F5F7FA] p-3 text-[14px] space-y-1">
                    <p className="font-semibold text-[#1F2933]">
                      Pre-alert to {selectedIncident.preAlert.hospitalCode}
                    </p>
                    <p className="text-[#1D4E89] font-semibold">
                      State: {labelForPreAlertState(selectedIncident.preAlert.state)}
                    </p>
                    <p className="text-[#4B5563]">
                      ETA {selectedIncident.preAlert.etaMinutes} min · Sent{" "}
                      {formatTime24(selectedIncident.preAlert.sentAt)}
                    </p>
                  </div>
                ) : null}

                {/* Primary & secondary actions */}
                {!isReadOnly && selectedIncident.status !== "closed" ? (
                  <div className="space-y-2">
                    <Button
                      className="w-full"
                      disabled={
                        busyAction || !selectedRec?.recommendedHospitalId
                      }
                      onClick={() => void handleConfirm()}
                    >
                      {selectedIncident.status === "pending_confirmation"
                        ? "Confirm & send to crew"
                        : "Confirm current recommendation"}
                    </Button>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="secondary"
                        disabled={busyAction}
                        onClick={() => {
                          setReassignHospitalId(
                            selectedRec?.backups[0]?.hospitalId ??
                              hospitals[0]?.id ??
                              ""
                          );
                          setReassignOpen(true);
                        }}
                      >
                        Reassign
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={busyAction}
                        onClick={() => void handleReevaluate()}
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Re-evaluate
                      </Button>
                    </div>
                  </div>
                ) : null}

                {/* Backups */}
                {selectedRec && selectedRec.backups.length > 0 ? (
                  <div className="space-y-1.5 border-t border-[#D1D5DB] pt-3">
                    <h3 className="text-[14px] font-semibold text-[#1F2933]">
                      Ordered backups ({selectedRec.backups.length})
                    </h3>
                    {selectedRec.backups.map((b, i) => (
                      <div
                        key={b.hospitalId}
                        className="flex items-center justify-between gap-2 rounded border border-[#D1D5DB] bg-white px-2.5 py-2 text-[14px]"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#1F2933] truncate">
                            {i + 1}. {b.code} ({b.name})
                          </p>
                          <p className="text-[#4B5563]">
                            {formatEta(b.totalMinutes)} total ·{" "}
                            {formatDistance(b.distanceMeters)}
                          </p>
                        </div>
                        <TierBadge tier={b.effectiveTier} />
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* Excluded summary */}
                {selectedRec && selectedRec.excluded.length > 0 ? (
                  <div className="space-y-1.5 border-t border-[#D1D5DB] pt-3">
                    <h3 className="text-[14px] font-semibold text-[#1F2933]">
                      Excluded ({selectedRec.excluded.length})
                    </h3>
                    {selectedRec.excluded.map((ex) => (
                      <div
                        key={ex.hospitalId}
                        className="rounded border border-[#D1D5DB] bg-white px-2.5 py-2 text-[14px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#1F2933]">
                            {ex.code}
                          </span>
                          <ExcludedBadge />
                        </div>
                        <p className="mt-1 text-[#4B5563]">
                          {ex.reasons.join(" ")}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </Card>
        </div>
      </main>

      {/* Create Incident Modal */}
      {createOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-incident-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <Card className="w-full max-w-[540px] p-6 space-y-4">
            <h2
              id="create-incident-title"
              className="text-[22px] font-semibold text-[#1F2933]"
            >
              Create incident
            </h2>
            <p className="text-[14px] text-[#4B5563]">
              Do not enter patient name, address, phone number, or ID.
            </p>
            <form onSubmit={handleCreateIncident} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="inc-type"
                    className="block text-[14px] font-semibold"
                  >
                    Emergency type
                  </label>
                  <select
                    id="inc-type"
                    value={newEmergencyType}
                    onChange={(e) =>
                      setNewEmergencyType(e.target.value as EmergencyType)
                    }
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
                  >
                    <option value="cardiac">Cardiac</option>
                    <option value="stroke">Stroke</option>
                    <option value="trauma">Trauma</option>
                    <option value="obstetric">Obstetric</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="inc-severity"
                    className="block text-[14px] font-semibold"
                  >
                    Severity
                  </label>
                  <select
                    id="inc-severity"
                    value={newSeverity}
                    onChange={(e) =>
                      setNewSeverity(e.target.value as SeverityLevel)
                    }
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
                  >
                    <option value="unstable">Unstable</option>
                    <option value="stable">Stable</option>
                    <option value="arrest">Arrest</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="inc-preset"
                  className="block text-[14px] font-semibold"
                >
                  Mumbai location preset
                </label>
                <select
                  id="inc-preset"
                  value={newPresetIdx}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    const p = LOCATION_PRESETS[idx];
                    setNewPresetIdx(idx);
                    setNewLocationLabel(p.label);
                    setNewLat(p.lat);
                    setNewLng(p.lng);
                    setNewZone(p.zone);
                  }}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
                >
                  {LOCATION_PRESETS.map((p, idx) => (
                    <option key={p.label} value={idx}>
                      {p.label} ({p.zone})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="inc-patients"
                    className="block text-[14px] font-semibold"
                  >
                    Patient count
                  </label>
                  <input
                    id="inc-patients"
                    type="number"
                    min={1}
                    max={20}
                    value={newPatientCount}
                    onChange={(e) => setNewPatientCount(Number(e.target.value))}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inc-amb"
                    className="block text-[14px] font-semibold"
                  >
                    Ambulance ID
                  </label>
                  <select
                    id="inc-amb"
                    value={newAmbulanceId}
                    onChange={(e) => setNewAmbulanceId(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
                  >
                    {ambulances.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.id}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busyAction}>
                  {busyAction ? "Matching..." : "Create & recommend"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}

      {/* Reassign Modal */}
      {reassignOpen && selectedIncident ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reassign-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <Card className="w-full max-w-[460px] p-6 space-y-4">
            <h2
              id="reassign-title"
              className="text-[22px] font-semibold text-[#1F2933]"
            >
              Reassign {selectedIncident.id}
            </h2>
            <form onSubmit={handleReassignSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="reassign-hosp"
                  className="block text-[14px] font-semibold"
                >
                  Hospital
                </label>
                <select
                  id="reassign-hosp"
                  value={reassignHospitalId}
                  onChange={(e) => setReassignHospitalId(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
                >
                  {hospitals.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.code}: {h.name} ({h.effectiveTier.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="reassign-reason"
                  className="block text-[14px] font-semibold"
                >
                  Reason (required)
                </label>
                <input
                  id="reassign-reason"
                  type="text"
                  required
                  minLength={2}
                  maxLength={140}
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                  placeholder="Road closure verified / hospital confirmation"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  onClick={() => setReassignOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busyAction}>
                  Save reassignment
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
