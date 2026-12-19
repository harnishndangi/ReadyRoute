"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Map as MapIcon,
  LogOut,
  Wifi,
  WifiOff,
  Check,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import {
  Banner,
  Button,
  Card,
  CriticalBadge,
  EmptyState,
  SkeletonBlock,
  TierBadge,
  Toast,
} from "@/components/ui";
import {
  formatAge,
  formatDistance,
  formatEta,
  formatTime24,
  labelForEmergency,
  labelForPreAlertState,
  labelForSeverity,
  labelForStatus,
} from "@/lib/format";
import {
  enqueueCrewAction,
  flushCrewActionQueue,
  getSimulatedOfflineFlag,
  listQueuedCrewActions,
  loadCrewSnapshot,
  makeClientActionId,
  saveCrewSnapshot,
  setSimulatedOfflineFlag,
} from "@/lib/offline-queue";
import type {
  AuthSession,
  HospitalWithReadiness,
  IncidentDetail,
  SeverityLevel,
} from "@/lib/types";

const MumbaiMap = dynamic(() => import("@/components/mumbai-map"), {
  ssr: false,
  loading: () => <SkeletonBlock className="h-[320px] w-full" />,
});

export function CrewViewClient({ session }: { session: AuthSession }) {
  const router = useRouter();
  const [incident, setIncident] = useState<IncidentDetail | null>(null);
  const [hospitals, setHospitals] = useState<HospitalWithReadiness[]>([]);
  const [syncedAt, setSyncedAt] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [simOffline, setSimOffline] = useState(false);
  const [browserOffline, setBrowserOffline] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const isOffline = browserOffline || simOffline;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 4000);
  }, []);

  const refreshQueueCount = useCallback(async () => {
    const q = await listQueuedCrewActions();
    setQueuedCount(q.length);
  }, []);

  const loadActive = useCallback(
    async (forceSkipNetwork = false) => {
      if (forceSkipNetwork || (typeof navigator !== "undefined" && !navigator.onLine) || getSimulatedOfflineFlag()) {
        const snap = await loadCrewSnapshot();
        if (snap) {
          setIncident(snap.incident);
          setHospitals(snap.hospitals);
          setSyncedAt(snap.syncedAt);
        }
        await refreshQueueCount();
        setLoading(false);
        return;
      }

      try {
        // Flush any queued offline actions before pulling latest server state (Flow D)
        const flushed = await flushCrewActionQueue();
        if (flushed.sentCount > 0) {
          showToast(`Synced ${flushed.sentCount} queued offline action(s).`);
        }
        setQueuedCount(flushed.remainingCount);

        const res = await fetch("/api/crew/active", { cache: "no-store" });
        if (!res.ok) throw new Error("Failed");
        const json = (await res.json()) as {
          incident: IncidentDetail | null;
          hospitals: HospitalWithReadiness[];
          ambulanceId: string | null;
          syncedAt: string;
        };
        setIncident(json.incident);
        setHospitals(json.hospitals);
        setSyncedAt(json.syncedAt);
        await saveCrewSnapshot({
          incident: json.incident,
          hospitals: json.hospitals,
          ambulanceId: json.ambulanceId,
          syncedAt: json.syncedAt,
        });
      } catch {
        setBrowserOffline(true);
        const snap = await loadCrewSnapshot();
        if (snap) {
          setIncident(snap.incident);
          setHospitals(snap.hospitals);
          setSyncedAt(snap.syncedAt);
        }
      } finally {
        setLoading(false);
      }
    },
    [refreshQueueCount, showToast]
  );

  useEffect(() => {
    setSimOffline(getSimulatedOfflineFlag());
    setBrowserOffline(typeof navigator !== "undefined" && !navigator.onLine);
    void loadActive();

    const onOnline = () => {
      setBrowserOffline(false);
      if (!getSimulatedOfflineFlag()) {
        void loadActive(false);
      }
    };
    const onOffline = () => setBrowserOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [loadActive]);

  useEffect(() => {
    if (isOffline) return;
    const es = new EventSource("/api/stream");
    es.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data) as { type?: string };
        if (
          d.type === "incident.updated" ||
          d.type === "hospital.updated" ||
          d.type === "prealert.updated" ||
          d.type === "traffic.updated"
        ) {
          void loadActive();
        }
      } catch {
        // Ignore
      }
    };
    return () => es.close();
  }, [isOffline, loadActive]);

  const rec = incident?.recommendation ?? null;
  const activeHospitalId =
    incident?.acceptedHospitalId ??
    incident?.assignedHospitalId ??
    rec?.recommendedHospitalId ??
    null;

  const destinationHospital = useMemo(
    () => hospitals.find((h) => h.id === activeHospitalId) ?? null,
    [hospitals, activeHospitalId]
  );

  const recommendedOption = useMemo(() => {
    if (!rec) return null;
    if (rec.recommended?.hospitalId === activeHospitalId) return rec.recommended;
    return (
      rec.backups.find((b) => b.hospitalId === activeHospitalId) ??
      rec.estimatedCandidates.find((b) => b.hospitalId === activeHospitalId) ??
      rec.recommended
    );
  }, [rec, activeHospitalId]);

  const hasNewRecommendationBanner = Boolean(
    incident &&
      rec?.recommendedHospitalId &&
      incident.acceptedHospitalId &&
      rec.recommendedHospitalId !== incident.acceptedHospitalId
  );

  async function handleAccept(targetHospitalId?: string) {
    if (!incident) return;
    const hospitalId =
      targetHospitalId ??
      rec?.recommendedHospitalId ??
      incident.assignedHospitalId;
    if (!hospitalId) return;

    setBusy(true);
    const clientActionId = makeClientActionId();
    const occurredAt = new Date().toISOString();

    if (isOffline) {
      await enqueueCrewAction({
        id: clientActionId,
        type: "accept",
        incidentId: incident.id,
        hospitalId,
        occurredAt,
      });
      await refreshQueueCount();
      showToast("Offline. Acceptance queued and will send on reconnection.");
      setBusy(false);
      return;
    }

    try {
      const res = await fetch("/api/crew/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          incidentId: incident.id,
          hospitalId,
          clientActionId,
          occurredAt,
        }),
      });
      if (!res.ok) throw new Error("Accept failed");
      await loadActive();
      showToast("Destination accepted. Pre-alert sent to hospital.");
    } catch {
      await enqueueCrewAction({
        id: clientActionId,
        type: "accept",
        incidentId: incident.id,
        hospitalId,
        occurredAt,
      });
      await refreshQueueCount();
      setBrowserOffline(true);
      showToast("Connection lost. Acceptance queued for sync.");
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusChange(severity: SeverityLevel) {
    if (!incident) return;
    setBusy(true);
    const clientActionId = makeClientActionId();
    const occurredAt = new Date().toISOString();

    if (isOffline) {
      await enqueueCrewAction({
        id: clientActionId,
        type: "status",
        incidentId: incident.id,
        severity,
        occurredAt,
      });
      setIncident({ ...incident, severity });
      await refreshQueueCount();
      showToast(`Status set to ${labelForSeverity(severity)} (queued offline).`);
      setBusy(false);
      return;
    }

    try {
      const res = await fetch("/api/crew/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          incidentId: incident.id,
          severity,
          clientActionId,
          occurredAt,
        }),
      });
      if (!res.ok) throw new Error("Status failed");
      await loadActive();
      showToast(
        severity === "arrest"
          ? "Critical override active: nearest stabilising hospital shown."
          : `Patient status updated to ${labelForSeverity(severity)}.`
      );
    } catch {
      await enqueueCrewAction({
        id: clientActionId,
        type: "status",
        incidentId: incident.id,
        severity,
        occurredAt,
      });
      await refreshQueueCount();
      setBrowserOffline(true);
      showToast("Offline. Status change queued.");
    } finally {
      setBusy(false);
    }
  }

  async function handleStabilised() {
    if (!incident) return;
    setBusy(true);
    const clientActionId = makeClientActionId();
    const occurredAt = new Date().toISOString();

    if (isOffline) {
      await enqueueCrewAction({
        id: clientActionId,
        type: "status",
        incidentId: incident.id,
        stabilised: true,
        occurredAt,
      });
      await refreshQueueCount();
      showToast("Stabilised event queued offline.");
      setBusy(false);
      return;
    }

    try {
      await fetch("/api/crew/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          incidentId: incident.id,
          stabilised: true,
          clientActionId,
          occurredAt,
        }),
      });
      await loadActive();
      showToast("Re-evaluated for definitive care.");
    } finally {
      setBusy(false);
    }
  }

  function toggleSimOffline() {
    const next = !simOffline;
    setSimOffline(next);
    setSimulatedOfflineFlag(next);
    if (!next) {
      showToast("Connection restored. Syncing queued actions...");
      void loadActive(false);
    } else {
      showToast("Simulated offline mode enabled.");
    }
  }

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#1F2933] pb-28">
      {/* Compact mobile top bar */}
      <header className="border-b border-[#D1D5DB] bg-white">
        <div className="mx-auto flex max-w-[430px] items-center justify-between gap-2 px-4 py-3">
          <div>
            <p className="text-[18px] font-semibold text-[#1D4E89]">
              {incident ? incident.id : "ReadyRoute Crew"}
            </p>
            <p className="text-[14px] text-[#4B5563]">
              {incident ? labelForStatus(incident.status) : session.ambulanceId}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleSimOffline}
              className={`inline-flex min-h-[48px] items-center gap-1.5 rounded-lg border px-2.5 text-[14px] font-semibold cursor-pointer ${
                isOffline
                  ? "border-[#B42318] bg-[#FEF3F2] text-[#B42318]"
                  : "border-[#6B7280] bg-white text-[#1F2933]"
              }`}
            >
              {isOffline ? (
                <>
                  <WifiOff className="h-4 w-4" aria-hidden="true" />
                  Go online
                </>
              ) : (
                <>
                  <Wifi className="h-4 w-4" aria-hidden="true" />
                  Offline test
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label="Sign out"
              className="inline-flex min-h-[48px] items-center gap-1 rounded-lg border border-[#6B7280] bg-white px-2.5 text-[14px] font-semibold text-[#1F2933] cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Exit
            </button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto max-w-[430px] px-4 py-4 space-y-4"
      >
        {/* Offline banner (PRD P05 exact copy pattern) */}
        {isOffline ? (
          <Banner tone="warning" title="Offline mode">
            Offline. Using saved route. Last synced{" "}
            {syncedAt ? formatTime24(syncedAt) : "--:--"}.
            {queuedCount > 0 ? (
              <p className="mt-1 font-semibold">
                {queuedCount} queued action(s) waiting to sync.
              </p>
            ) : null}
          </Banner>
        ) : queuedCount > 0 ? (
          <Banner tone="info" title="Syncing queued actions">
            {queuedCount} action(s) waiting to send.
          </Banner>
        ) : null}

        {loading ? (
          <div className="space-y-3">
            <SkeletonBlock className="h-44 w-full" />
            <SkeletonBlock className="h-24 w-full" />
          </div>
        ) : !incident ? (
          <EmptyState
            title="No active incident assigned"
            description="When dispatch assigns a job to your ambulance, the destination and route appear here."
            action={
              <Button size="crew" variant="secondary" onClick={() => void loadActive()}>
                <RefreshCw className="h-5 w-5" aria-hidden="true" />
                Refresh
              </Button>
            }
          />
        ) : (
          <>
            {/* New recommendation banner when hospital closes intake or re-evaluation changes destination (Flow B) */}
            {hasNewRecommendationBanner && rec?.recommended ? (
              <Banner
                tone="critical"
                title="New recommendation available"
                action={
                  <Button
                    size="crew"
                    onClick={() => void handleAccept(rec.recommendedHospitalId!)}
                  >
                    Accept {rec.recommended.code}
                  </Button>
                }
              >
                Re-evaluation recommends{" "}
                <span className="font-semibold">
                  {rec.recommended.code} ({rec.recommended.name})
                </span>
                . {rec.reason}
              </Banner>
            ) : null}

            {/* Critical override banner (Flow E) */}
            {rec?.criticalOverride ? (
              <div className="space-y-2">
                <CriticalBadge
                  label={
                    rec.criticalOverrideMode === "stabilisation"
                      ? "CRITICAL OVERRIDE · STABILISATION"
                      : "CRITICAL OVERRIDE"
                  }
                />
                {rec.criticalOverrideMode === "stabilisation" ? (
                  <Button
                    size="crew"
                    variant="secondary"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void handleStabilised()}
                  >
                    Patient stabilised — re-evaluate definitive care
                  </Button>
                ) : null}
              </div>
            ) : null}

            {/* Main destination block — Display 32/40px ETA */}
            <Card className="p-4 space-y-3 border-2 border-[#1D4E89]">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[14px] font-semibold text-[#4B5563]">
                  Destination hospital
                </p>
                {recommendedOption ? (
                  <TierBadge tier={recommendedOption.effectiveTier} />
                ) : destinationHospital ? (
                  <TierBadge tier={destinationHospital.effectiveTier} />
                ) : null}
              </div>

              <h1 className="text-[22px] font-semibold leading-[30px] text-[#1F2933]">
                {destinationHospital
                  ? `${destinationHospital.code}: ${destinationHospital.name}`
                  : recommendedOption
                    ? `${recommendedOption.code}: ${recommendedOption.name}`
                    : "Awaiting destination"}
              </h1>

              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <p className="text-[32px] font-semibold leading-[40px] text-[#1D4E89]">
                  {recommendedOption
                    ? formatEta(recommendedOption.travelEtaMinutes)
                    : "-- min"}
                </p>
                <p className="text-[18px] font-semibold text-[#1F2933]">
                  {recommendedOption
                    ? formatDistance(recommendedOption.distanceMeters)
                    : ""}
                </p>
              </div>

              <p className="text-[16px] text-[#4B5563]">
                {labelForEmergency(incident.emergencyType)} ·{" "}
                {labelForSeverity(incident.severity)} ·{" "}
                {incident.locationLabel}
              </p>

              <Button
                size="crew"
                variant="secondary"
                className="w-full"
                onClick={() => setMapOpen((v) => !v)}
              >
                <MapIcon className="h-5 w-5" aria-hidden="true" />
                {mapOpen ? "Hide route map" : "View route map"}
              </Button>
            </Card>

            {mapOpen ? (
              <MumbaiMap
                hospitals={hospitals}
                incidentLocation={{
                  lat: incident.lat,
                  lng: incident.lng,
                  label: incident.locationLabel,
                }}
                selectedHospitalId={activeHospitalId}
                excludedHospitalIds={rec?.excluded.map((e) => e.hospitalId) ?? []}
                routeCoordinates={recommendedOption?.coordinates ?? []}
                offline={isOffline}
                heightClass="h-[320px]"
              />
            ) : null}

            {/* Second block: one-line reason and freshness */}
            <Card className="p-4 space-y-2">
              <p className="text-[16px] font-semibold text-[#1F2933]">
                Why this hospital
              </p>
              <p className="text-[16px] text-[#1F2933]">
                {rec?.reason ?? "Assigned by dispatch."}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[14px] text-[#4B5563]">
                {destinationHospital ? (
                  <span>
                    Data age: {formatAge(destinationHospital.lastUpdatedAt)} (
                    {formatTime24(destinationHospital.lastUpdatedAt)})
                  </span>
                ) : null}
              </div>
              {incident.preAlert ? (
                <p className="border-t border-[#D1D5DB] pt-2 text-[16px] font-semibold text-[#1E6B3A]">
                  Hospital pre-alert: {labelForPreAlertState(incident.preAlert.state)}
                </p>
              ) : null}
            </Card>

            {/* Patient status segmented buttons (48px targets) */}
            <Card className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-[#B42318]" aria-hidden="true" />
                <p className="text-[16px] font-semibold text-[#1F2933]">
                  Patient status
                </p>
              </div>
              <div
                role="group"
                aria-label="Patient clinical status"
                className="grid grid-cols-3 gap-2"
              >
                {(["stable", "unstable", "arrest"] as SeverityLevel[]).map(
                  (sev) => {
                    const active = incident.severity === sev;
                    const critical = sev === "arrest" || sev === "unstable";
                    return (
                      <button
                        key={sev}
                        type="button"
                        disabled={busy}
                        aria-pressed={active}
                        onClick={() => void handleStatusChange(sev)}
                        className={`min-h-[48px] rounded-lg border-2 px-2 text-[16px] font-semibold cursor-pointer ${
                          active
                            ? critical
                              ? "border-[#B42318] bg-[#B42318] text-white"
                              : "border-[#1D4E89] bg-[#1D4E89] text-white"
                            : "border-[#6B7280] bg-white text-[#1F2933] hover:bg-[#F5F7FA]"
                        }`}
                      >
                        {labelForSeverity(sev)}
                      </button>
                    );
                  }
                )}
              </div>
              <p className="text-[14px] text-[#4B5563]">
                Unstable or Arrest applies critical override routing. Crew keeps final authority.
              </p>
            </Card>
          </>
        )}
      </main>

      {/* Sticky bottom bar — never covers content due to pb-28 on wrapper */}
      {incident ? (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#D1D5DB] bg-white">
          <div className="mx-auto grid max-w-[430px] grid-cols-2 gap-3 px-4 py-3">
            <Button
              size="crew"
              disabled={busy || !activeHospitalId}
              onClick={() => void handleAccept(activeHospitalId ?? undefined)}
            >
              <Check className="h-5 w-5" aria-hidden="true" />
              Accept
            </Button>
            <Link
              href={`/crew/override?incidentId=${encodeURIComponent(incident.id)}`}
              className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-[#6B7280] bg-white px-4 text-[16px] font-semibold text-[#1F2933] hover:bg-[#F5F7FA]"
            >
              Override
            </Link>
          </div>
        </div>
      ) : null}

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
