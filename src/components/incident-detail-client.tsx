"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import {
  Banner,
  Button,
  Card,
  CriticalBadge,
  ExcludedBadge,
  SelectedBadge,
  SkeletonBlock,
  TierBadge,
  Toast,
} from "@/components/ui";
import {
  formatDateTime,
  formatDistance,
  formatEta,
  labelForEmergency,
  labelForEventType,
  labelForOutcome,
  labelForPreAlertState,
  labelForRole,
  labelForSeverity,
  labelForStatus,
} from "@/lib/format";
import type {
  AuthSession,
  HospitalWithReadiness,
  IncidentDetail,
  IncidentOutcomeCategory,
} from "@/lib/types";

export function IncidentDetailClient({
  session,
  incidentId,
}: {
  session: AuthSession;
  incidentId: string;
}) {
  const isReadOnly = session.role !== "dispatcher";
  const [incident, setIncident] = useState<IncidentDetail | null>(null);
  const [hospitals, setHospitals] = useState<HospitalWithReadiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [altHospitalId, setAltHospitalId] = useState("");
  const [altReason, setAltReason] = useState("");
  const [outcome, setOutcome] = useState<IncidentOutcomeCategory>("arrived");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/incidents/${incidentId}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setError("Incident not found.");
        return;
      }
      const json = (await res.json()) as {
        incident: IncidentDetail;
        hospitals: HospitalWithReadiness[];
      };
      setIncident(json.incident);
      setHospitals(json.hospitals);
      if (!altHospitalId && json.hospitals.length > 0) {
        setAltHospitalId(json.hospitals[0].id);
      }
    } catch {
      setError("Could not load incident.");
    } finally {
      setLoading(false);
    }
  }, [incidentId, altHospitalId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onmessage = () => void load();
    return () => es.close();
  }, [load]);

  async function postAction(payload: Record<string, unknown>, msg: string) {
    setError(null);
    const res = await fetch(`/api/incidents/${incidentId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setError(json.error ?? "Action failed.");
      return;
    }
    await load();
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  const rec = incident?.recommendation;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#1F2933]">
      <AppHeader session={session} />

      <main
        id="main-content"
        className="mx-auto max-w-[1200px] px-4 py-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/dispatch"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#6B7280] bg-white px-3 text-[16px] font-semibold text-[#1D4E89] hover:bg-[#F5F7FA]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to dispatch board
          </Link>
        </div>

        {error ? <Banner tone="critical">{error}</Banner> : null}

        {loading || !incident ? (
          <div className="space-y-4">
            <SkeletonBlock className="h-28 w-full" />
            <SkeletonBlock className="h-48 w-full" />
          </div>
        ) : (
          <>
            <Card className="p-5 flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[28px] font-semibold leading-[36px]">
                    {incident.id}
                  </h1>
                  {rec?.criticalOverride ? <CriticalBadge /> : null}
                </div>
                <p className="text-[16px] text-[#1F2933]">
                  {labelForEmergency(incident.emergencyType)} ·{" "}
                  {labelForSeverity(incident.severity)} ·{" "}
                  {incident.patientCount}{" "}
                  {incident.patientCount === 1 ? "patient" : "patients"} ·{" "}
                  {incident.locationLabel} ({incident.zone})
                </p>
                <p className="text-[14px] text-[#4B5563]">
                  Status: <span className="font-semibold text-[#1F2933]">{labelForStatus(incident.status)}</span>{" "}
                  · Ambulance: {incident.ambulanceId} · Created{" "}
                  {formatDateTime(incident.createdAt)}
                </p>
                <p className="text-[14px] text-[#4B5563]">
                  No patient name, phone number, address, or ID is stored.
                </p>
              </div>

              {!isReadOnly && incident.status !== "closed" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    disabled={!rec?.recommendedHospitalId}
                    onClick={() =>
                      void postAction(
                        {
                          action: "confirm",
                          hospitalId: rec?.recommendedHospitalId ?? undefined,
                        },
                        "Confirmed and sent to crew."
                      )
                    }
                  >
                    Confirm & send to crew
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      void postAction(
                        { action: "reevaluate" },
                        "Re-evaluated."
                      )
                    }
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Re-evaluate
                  </Button>
                </div>
              ) : null}
            </Card>

            <div className="grid gap-6 lg:grid-cols-3">
              {/* Recommended + Backups */}
              <div className="space-y-4 lg:col-span-2">
                <Card className="p-5 space-y-3 border-2 border-[#1D4E89]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <SelectedBadge label="RECOMMENDED" />
                    {rec?.recommended ? (
                      <TierBadge tier={rec.recommended.effectiveTier} />
                    ) : null}
                  </div>
                  {rec?.recommended ? (
                    <>
                      <h2 className="text-[22px] font-semibold">
                        {rec.recommended.code}: {rec.recommended.name}
                      </h2>
                      <p className="text-[16px] font-semibold text-[#1D4E89]">
                        {formatEta(rec.recommended.totalMinutes)} total (
                        {formatEta(rec.recommended.travelEtaMinutes)} drive +{" "}
                        {rec.recommended.expectedWaitMinutes} min wait) ·{" "}
                        {formatDistance(rec.recommended.distanceMeters)} · Route:{" "}
                        {rec.recommended.routeSource.toUpperCase()}
                      </p>
                      <p className="text-[16px] text-[#1F2933]">{rec.reason}</p>
                    </>
                  ) : (
                    <p className="text-[#B42318]">No eligible hospital available.</p>
                  )}
                </Card>

                <Card className="p-5 space-y-3">
                  <h2 className="text-[18px] font-semibold">
                    Ordered backups ({rec?.backups.length ?? 0})
                  </h2>
                  {rec?.backups.length ? (
                    <div className="space-y-2">
                      {rec.backups.map((b, idx) => (
                        <div
                          key={b.hospitalId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D1D5DB] p-3"
                        >
                          <div>
                            <p className="text-[16px] font-semibold">
                              Backup {idx + 1}: {b.code} — {b.name}
                            </p>
                            <p className="text-[14px] text-[#4B5563]">
                              {formatEta(b.totalMinutes)} total ({b.travelEtaMinutes} min drive + {b.expectedWaitMinutes} min wait) ·{" "}
                              {formatDistance(b.distanceMeters)}
                            </p>
                          </div>
                          <TierBadge tier={b.effectiveTier} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[16px] text-[#4B5563]">
                      No backup hospitals meet the readiness gate right now.
                    </p>
                  )}
                </Card>

                {rec?.estimatedCandidates.length ? (
                  <Card className="p-5 space-y-3">
                    <h2 className="text-[18px] font-semibold">
                      Estimated data candidates (manual confirmation required)
                    </h2>
                    {rec.estimatedCandidates.map((e) => (
                      <div
                        key={e.hospitalId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-[#5B6470] p-3"
                      >
                        <div>
                          <p className="font-semibold">
                            {e.code} — {e.name}
                          </p>
                          <p className="text-[14px] text-[#4B5563]">
                            {formatEta(e.totalMinutes)} estimated total ·{" "}
                            {formatDistance(e.distanceMeters)}. Tier 3 cannot be auto-selected.
                          </p>
                        </div>
                        <TierBadge tier="estimated" />
                      </div>
                    ))}
                  </Card>
                ) : null}

                {/* Excluded hospitals */}
                <Card className="p-5 space-y-3">
                  <h2 className="text-[18px] font-semibold">
                    Excluded hospitals ({rec?.excluded.length ?? 0})
                  </h2>
                  {rec?.excluded.length ? (
                    <div className="space-y-2">
                      {rec.excluded.map((ex) => (
                        <div
                          key={ex.hospitalId}
                          className="rounded-lg border border-[#D1D5DB] p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[16px] font-semibold">
                              {ex.code} — {ex.name}
                            </p>
                            <div className="flex items-center gap-2">
                              <TierBadge tier={ex.effectiveTier} />
                              <ExcludedBadge />
                            </div>
                          </div>
                          <p className="mt-1 text-[14px] text-[#4B5563]">
                            Distance: {formatDistance(ex.distanceMeters)}
                          </p>
                          <p className="mt-1 text-[16px] text-[#1F2933]">
                            Reason: {ex.reasons.join(" ")}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[16px] text-[#4B5563]">
                      No hospitals were excluded.
                    </p>
                  )}
                </Card>
              </div>

              {/* Actions & Pre-alert & Timeline */}
              <div className="space-y-4">
                {incident.preAlert ? (
                  <Card className="p-4 space-y-1">
                    <h2 className="text-[18px] font-semibold">Pre-alert</h2>
                    <p className="font-semibold text-[#1D4E89]">
                      {incident.preAlert.hospitalCode}:{" "}
                      {labelForPreAlertState(incident.preAlert.state)}
                    </p>
                    <p className="text-[14px] text-[#4B5563]">
                      ETA {incident.preAlert.etaMinutes} min · Sent{" "}
                      {formatDateTime(incident.preAlert.sentAt)}
                    </p>
                    {incident.preAlert.unableReason ? (
                      <p className="text-[14px] text-[#B42318]">
                        Unable reason: {incident.preAlert.unableReason}
                      </p>
                    ) : null}
                  </Card>
                ) : null}

                {!isReadOnly && incident.status !== "closed" ? (
                  <Card className="p-4 space-y-4">
                    <h2 className="text-[18px] font-semibold">
                      Choose another hospital
                    </h2>
                    <select
                      aria-label="Alternative hospital"
                      value={altHospitalId}
                      onChange={(e) => setAltHospitalId(e.target.value)}
                      className="min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
                    >
                      {hospitals.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.code}: {h.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Reason (required)"
                      maxLength={140}
                      value={altReason}
                      onChange={(e) => setAltReason(e.target.value)}
                      className="min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
                    />
                    <Button
                      variant="secondary"
                      className="w-full"
                      disabled={altReason.trim().length < 2}
                      onClick={() => {
                        void postAction(
                          {
                            action: "reassign",
                            hospitalId: altHospitalId,
                            reason: altReason.trim(),
                          },
                          "Hospital reassigned."
                        );
                        setAltReason("");
                      }}
                    >
                      Reassign with reason
                    </Button>

                    <div className="border-t border-[#D1D5DB] pt-4 space-y-2">
                      <h2 className="text-[18px] font-semibold">
                        Close incident
                      </h2>
                      <select
                        aria-label="Outcome"
                        value={outcome}
                        onChange={(e) =>
                          setOutcome(e.target.value as IncidentOutcomeCategory)
                        }
                        className="min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
                      >
                        <option value="arrived">Arrived</option>
                        <option value="diverted">Diverted</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                      <Button
                        variant="destructive"
                        className="w-full"
                        onClick={() =>
                          void postAction(
                            { action: "close", outcomeCategory: outcome },
                            `Incident closed (${labelForOutcome(outcome)}).`
                          )
                        }
                      >
                        Close incident
                      </Button>
                    </div>
                  </Card>
                ) : incident.outcomeCategory ? (
                  <Card className="p-4">
                    <h2 className="text-[18px] font-semibold">Outcome</h2>
                    <p className="mt-1 text-[16px]">
                      {labelForOutcome(incident.outcomeCategory)}
                    </p>
                    {incident.outcomeAt ? (
                      <p className="text-[14px] text-[#4B5563]">
                        {formatDateTime(incident.outcomeAt)}
                      </p>
                    ) : null}
                  </Card>
                ) : null}

                {/* Event timeline */}
                <Card className="p-4 space-y-3">
                  <h2 className="text-[18px] font-semibold">Event timeline</h2>
                  <ol className="space-y-2">
                    {incident.auditEvents.map((ev) => (
                      <li
                        key={ev.id}
                        className="rounded border border-[#D1D5DB] bg-[#F5F7FA] p-2.5 text-[14px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#1F2933]">
                            {labelForEventType(ev.eventType)}
                          </span>
                          {ev.dataTier ? <TierBadge tier={ev.dataTier} /> : null}
                        </div>
                        <p className="text-[#4B5563]">
                          {ev.actorLabel} ({labelForRole(ev.actorRole)}) ·{" "}
                          {formatDateTime(ev.occurredAt)}
                        </p>
                      </li>
                    ))}
                  </ol>
                </Card>
              </div>
            </div>
          </>
        )}
      </main>
      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
