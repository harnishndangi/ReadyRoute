"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, WifiOff } from "lucide-react";
import { Banner, Button, Card, TierBadge } from "@/components/ui";
import { OVERRIDE_REASONS, formatEta } from "@/lib/format";
import {
  enqueueCrewAction,
  getSimulatedOfflineFlag,
  loadCrewSnapshot,
  makeClientActionId,
} from "@/lib/offline-queue";
import type {
  AuthSession,
  HospitalWithReadiness,
  IncidentDetail,
  OverrideReason,
} from "@/lib/types";

export function CrewOverrideClient({
  session,
}: {
  session: AuthSession;
}) {
  void session;
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryIncidentId = searchParams.get("incidentId");

  const [incident, setIncident] = useState<IncidentDetail | null>(null);
  const [hospitals, setHospitals] = useState<HospitalWithReadiness[]>([]);
  const [reasonCode, setReasonCode] = useState<OverrideReason | "">("");
  const [note, setNote] = useState("");
  const [hospitalId, setHospitalId] = useState("");
  const [showFullList, setShowFullList] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const offline =
      (typeof navigator !== "undefined" && !navigator.onLine) ||
      getSimulatedOfflineFlag();
    setIsOffline(offline);

    async function load() {
      const snap = await loadCrewSnapshot();
      if (snap) {
        setIncident(snap.incident);
        setHospitals(snap.hospitals);
        const firstBackup = snap.incident?.recommendation?.backups[0]?.hospitalId;
        setHospitalId(firstBackup ?? snap.hospitals[0]?.id ?? "");
      }
      if (!offline) {
        try {
          const res = await fetch("/api/crew/active", { cache: "no-store" });
          if (res.ok) {
            const json = (await res.json()) as {
              incident: IncidentDetail | null;
              hospitals: HospitalWithReadiness[];
            };
            if (json.incident) setIncident(json.incident);
            setHospitals(json.hospitals);
            if (!hospitalId) {
              const fb = json.incident?.recommendation?.backups[0]?.hospitalId;
              setHospitalId(fb ?? json.hospitals[0]?.id ?? "");
            }
          }
        } catch {
          setIsOffline(true);
        }
      }
    }
    void load();
  }, [hospitalId]);

  const rankedIds = useMemo(() => {
    const rec = incident?.recommendation;
    const ids: string[] = [];
    if (rec?.recommended) ids.push(rec.recommended.hospitalId);
    for (const b of rec?.backups ?? []) ids.push(b.hospitalId);
    for (const e of rec?.estimatedCandidates ?? []) ids.push(e.hospitalId);
    return ids;
  }, [incident]);

  const rankedOptions = useMemo(() => {
    const rec = incident?.recommendation;
    const items = [];
    if (rec?.recommended) items.push(rec.recommended);
    for (const b of rec?.backups ?? []) items.push(b);
    for (const e of rec?.estimatedCandidates ?? []) items.push(e);
    return items;
  }, [incident]);

  const nonRankedHospitals = useMemo(
    () => hospitals.filter((h) => !rankedIds.includes(h.id)),
    [hospitals, rankedIds]
  );

  const targetIncidentId = queryIncidentId ?? incident?.id ?? "";
  const canSubmit = Boolean(targetIncidentId && reasonCode && hospitalId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || !reasonCode) {
      setError("Choose a reason and an alternative hospital before submitting.");
      return;
    }

    setSubmitting(true);
    setError(null);
    const clientActionId = makeClientActionId();
    const occurredAt = new Date().toISOString();

    if (isOffline || getSimulatedOfflineFlag()) {
      await enqueueCrewAction({
        id: clientActionId,
        type: "override",
        incidentId: targetIncidentId,
        hospitalId,
        reasonCode,
        note: note.trim() || undefined,
        occurredAt,
      });
      router.push("/crew");
      return;
    }

    try {
      const res = await fetch("/api/crew/override", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          incidentId: targetIncidentId,
          hospitalId,
          reasonCode,
          note: note.trim() || undefined,
          clientActionId,
          occurredAt,
        }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setError(json.error ?? "Override could not be submitted.");
        return;
      }
      router.push("/crew");
      router.refresh();
    } catch {
      await enqueueCrewAction({
        id: clientActionId,
        type: "override",
        incidentId: targetIncidentId,
        hospitalId,
        reasonCode,
        note: note.trim() || undefined,
        occurredAt,
      });
      router.push("/crew");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#1F2933]">
      <header className="border-b border-[#D1D5DB] bg-white">
        <div className="mx-auto flex max-w-[430px] items-center justify-between px-4 py-3">
          <Link
            href="/crew"
            className="inline-flex min-h-[48px] items-center gap-1.5 text-[16px] font-semibold text-[#1D4E89]"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            Back to crew view
          </Link>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto max-w-[430px] px-4 py-5 space-y-4"
      >
        <div>
          <h1 className="text-[28px] font-semibold leading-[36px]">
            Override hospital
          </h1>
          <p className="text-[16px] text-[#4B5563]">
            {targetIncidentId ? `Incident ${targetIncidentId}. ` : ""}
            Both the previous recommendation and your choice are logged for audit.
          </p>
        </div>

        {isOffline ? (
          <Banner tone="warning" title="Offline queue active">
            <span className="inline-flex items-center gap-1.5">
              <WifiOff className="h-4 w-4" aria-hidden="true" />
              This override will be saved on your device and sent on reconnection.
            </span>
          </Banner>
        ) : null}

        {error ? <Banner tone="critical">{error}</Banner> : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Card className="p-4 space-y-3">
            <h2 className="text-[18px] font-semibold">Reason (required)</h2>
            <div className="space-y-2">
              {OVERRIDE_REASONS.map((r) => (
                <label
                  key={r.value}
                  className={`flex min-h-[48px] items-center gap-3 rounded-lg border px-3 cursor-pointer ${
                    reasonCode === r.value
                      ? "border-[#1D4E89] bg-[#EEF4FB]"
                      : "border-[#6B7280] bg-white"
                  }`}
                >
                  <input
                    type="radio"
                    name="override-reason"
                    value={r.value}
                    checked={reasonCode === r.value}
                    onChange={() => setReasonCode(r.value)}
                    className="h-5 w-5"
                  />
                  <span className="text-[16px] font-semibold">{r.label}</span>
                </label>
              ))}
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <h2 className="text-[18px] font-semibold">
              Alternative hospital
            </h2>
            {rankedOptions.length > 0 ? (
              <div className="space-y-2">
                <p className="text-[14px] font-semibold text-[#4B5563]">
                  Ranked eligible hospitals
                </p>
                {rankedOptions.map((opt) => (
                  <label
                    key={opt.hospitalId}
                    className={`flex min-h-[56px] items-center justify-between gap-2 rounded-lg border px-3 py-2 cursor-pointer ${
                      hospitalId === opt.hospitalId
                        ? "border-[#1D4E89] bg-[#EEF4FB]"
                        : "border-[#6B7280] bg-white"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="radio"
                        name="alt-hospital"
                        checked={hospitalId === opt.hospitalId}
                        onChange={() => setHospitalId(opt.hospitalId)}
                        className="h-5 w-5 shrink-0"
                      />
                      <span>
                        <span className="block text-[16px] font-semibold">
                          {opt.code}: {opt.name}
                        </span>
                        <span className="block text-[14px] text-[#4B5563]">
                          {formatEta(opt.totalMinutes)} total
                        </span>
                      </span>
                    </span>
                    <TierBadge tier={opt.effectiveTier} />
                  </label>
                ))}
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => setShowFullList((v) => !v)}
              className="min-h-[48px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px] font-semibold text-[#1D4E89] cursor-pointer"
            >
              {showFullList
                ? "Hide full hospital list"
                : "Show full hospital list"}
            </button>

            {showFullList && nonRankedHospitals.length > 0 ? (
              <div className="space-y-2">
                {nonRankedHospitals.map((h) => (
                  <label
                    key={h.id}
                    className={`flex min-h-[56px] items-center justify-between gap-2 rounded-lg border px-3 py-2 cursor-pointer ${
                      hospitalId === h.id
                        ? "border-[#1D4E89] bg-[#EEF4FB]"
                        : "border-[#6B7280] bg-white"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="radio"
                        name="alt-hospital"
                        checked={hospitalId === h.id}
                        onChange={() => setHospitalId(h.id)}
                        className="h-5 w-5 shrink-0"
                      />
                      <span>
                        <span className="block text-[16px] font-semibold">
                          {h.code}: {h.name}
                        </span>
                        <span className="block text-[14px] text-[#4B5563]">
                          {h.accepting ? "Accepting" : "Not accepting"}
                        </span>
                      </span>
                    </span>
                    <TierBadge tier={h.effectiveTier} />
                  </label>
                ))}
              </div>
            ) : null}
          </Card>

          <Card className="p-4 space-y-2">
            <label
              htmlFor="override-note"
              className="block text-[16px] font-semibold"
            >
              Optional note (max 140 characters)
            </label>
            <textarea
              id="override-note"
              rows={3}
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Do not enter patient names or IDs."
              className="w-full rounded-lg border border-[#6B7280] bg-white p-3 text-[16px] text-[#1F2933]"
            />
            <p className="text-[14px] text-[#4B5563] text-right">
              {note.length} / 140
            </p>
          </Card>

          {!reasonCode ? (
            <p className="text-[14px] text-[#B42318] font-semibold">
              Select a reason above to enable override submission.
            </p>
          ) : null}

          <Button
            type="submit"
            size="crew"
            variant="destructive"
            disabled={!canSubmit || submitting}
            className="w-full"
          >
            {submitting
              ? "Saving..."
              : isOffline
                ? "Queue override offline"
                : "Submit override"}
          </Button>
        </form>
      </main>
    </div>
  );
}
