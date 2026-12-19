"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Minus, Plus, CheckCircle2 } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import {
  Banner,
  Button,
  Card,
  NeedsUpdateLabel,
  SkeletonBlock,
  TierBadge,
  Toast,
} from "@/components/ui";
import { formatAge, formatTime24 } from "@/lib/format";
import type {
  AuthSession,
  HospitalWithReadiness,
  ResourceKey,
} from "@/lib/types";

const BLOOD_GROUPS: { key: ResourceKey; label: string }[] = [
  { key: "blood_o_pos", label: "O+" },
  { key: "blood_a_pos", label: "A+" },
  { key: "blood_b_pos", label: "B+" },
  { key: "blood_ab_pos", label: "AB+" },
  { key: "blood_o_neg", label: "O−" },
];

export function HospitalDashboardClient({ session }: { session: AuthSession }) {
  const [hospital, setHospital] = useState<HospitalWithReadiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 4000);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/hospitals", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load hospital");
      const json = (await res.json()) as {
        hospitals: HospitalWithReadiness[];
      };
      setHospital(json.hospitals[0] ?? null);
      setError(null);
    } catch {
      setError("Unable to load readiness data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data) as { type?: string };
        if (d.type === "hospital.updated") void load();
      } catch {
        // Ignore
      }
    };
    return () => es.close();
  }, [load]);

  async function patchReadiness(payload: Record<string, unknown>, msg: string) {
    if (!hospital) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/hospitals/${hospital.id}/readiness`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        hospital?: HospitalWithReadiness;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error ?? "Could not save readiness update.");
        return;
      }
      if (json.hospital) setHospital(json.hospital);
      else await load();
      showToast(msg);
    } catch {
      setError("Network error while saving readiness.");
    } finally {
      setSaving(false);
    }
  }

  async function simulateFeed(ageOffsetMinutes: number, tier: "live" | "reported") {
    if (!hospital) return;
    setSaving(true);
    try {
      const res = await fetch("/api/feed/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hospitalId: hospital.id,
          source:
            tier === "live"
              ? "Simulated HIS feed (Tier 1)"
              : "Duty desk portal (Tier 2)",
          tier,
          ageOffsetMinutes,
        }),
      });
      if (res.ok) {
        await load();
        showToast(
          ageOffsetMinutes > 5
            ? `Simulated stale feed (${ageOffsetMinutes} min old).`
            : "Simulated live feed received."
        );
      }
    } finally {
      setSaving(false);
    }
  }

  function freshnessMeta(resource: ResourceKey) {
    const item = hospital?.readiness[resource];
    if (!item) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] text-[#4B5563]">
        <div className="flex items-center gap-2">
          <TierBadge tier={item.effectiveTier} />
          {item.needsUpdate ? <NeedsUpdateLabel /> : null}
        </div>
        <span>
          {formatTime24(item.updatedAt)} ({formatAge(item.updatedAt)})
        </span>
      </div>
    );
  }

  function NumberCard({
    resource,
    title,
    unitLabel,
  }: {
    resource: ResourceKey;
    title: string;
    unitLabel: string;
  }) {
    const value = hospital?.readiness[resource]?.valueNum ?? 0;
    return (
      <Card className="p-4 space-y-3">
        <div>
          <h3 className="text-[18px] font-semibold text-[#1F2933]">{title}</h3>
          <p className="text-[14px] text-[#4B5563]">{unitLabel}</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={saving || value <= 0}
            aria-label={`Decrease ${title}`}
            onClick={() =>
              void patchReadiness(
                { updates: [{ resource, valueNum: Math.max(0, value - 1) }] },
                `${title} updated to ${Math.max(0, value - 1)}.`
              )
            }
            className="inline-flex h-[48px] w-[48px] items-center justify-center rounded-lg border border-[#6B7280] bg-white text-[#1F2933] hover:bg-[#F5F7FA] disabled:opacity-45 cursor-pointer"
          >
            <Minus className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="min-w-[56px] text-center text-[28px] font-semibold text-[#1F2933]">
            {value}
          </span>
          <button
            type="button"
            disabled={saving}
            aria-label={`Increase ${title}`}
            onClick={() =>
              void patchReadiness(
                { updates: [{ resource, valueNum: value + 1 }] },
                `${title} updated to ${value + 1}.`
              )
            }
            className="inline-flex h-[48px] w-[48px] items-center justify-center rounded-lg border border-[#6B7280] bg-white text-[#1F2933] hover:bg-[#F5F7FA] disabled:opacity-45 cursor-pointer"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {freshnessMeta(resource)}
      </Card>
    );
  }

  function BoolCard({
    resource,
    title,
    yesLabel,
    noLabel,
  }: {
    resource: ResourceKey;
    title: string;
    yesLabel: string;
    noLabel: string;
  }) {
    const val = Boolean(hospital?.readiness[resource]?.valueBool);
    return (
      <Card className="p-4 space-y-3">
        <h3 className="text-[18px] font-semibold text-[#1F2933]">{title}</h3>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={saving}
            aria-pressed={val}
            onClick={() =>
              void patchReadiness(
                { updates: [{ resource, valueBool: true }] },
                `${title}: ${yesLabel}.`
              )
            }
            className={`min-h-[48px] rounded-lg border text-[16px] font-semibold cursor-pointer ${
              val
                ? "border-[#1E6B3A] bg-[#1E6B3A] text-white"
                : "border-[#6B7280] bg-white text-[#1F2933] hover:bg-[#F5F7FA]"
            }`}
          >
            {yesLabel}
          </button>
          <button
            type="button"
            disabled={saving}
            aria-pressed={!val}
            onClick={() =>
              void patchReadiness(
                { updates: [{ resource, valueBool: false }] },
                `${title}: ${noLabel}.`
              )
            }
            className={`min-h-[48px] rounded-lg border text-[16px] font-semibold cursor-pointer ${
              !val
                ? "border-[#B42318] bg-[#B42318] text-white"
                : "border-[#6B7280] bg-white text-[#1F2933] hover:bg-[#F5F7FA]"
            }`}
          >
            {noLabel}
          </button>
        </div>
        {freshnessMeta(resource)}
      </Card>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#1F2933]">
      <AppHeader session={session} hospitalLabel={hospital?.code} />

      <main
        id="main-content"
        className="mx-auto max-w-[1200px] px-4 py-6 space-y-6"
      >
        {error ? <Banner tone="critical">{error}</Banner> : null}

        {loading || !hospital ? (
          <div className="space-y-4">
            <SkeletonBlock className="h-28 w-full" />
            <SkeletonBlock className="h-64 w-full" />
          </div>
        ) : (
          <>
            {/* Top intake switch card */}
            <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h1 className="text-[28px] font-semibold leading-[36px]">
                  {hospital.code}: {hospital.name}
                </h1>
                <div className="flex flex-wrap items-center gap-3 text-[14px] text-[#4B5563]">
                  <TierBadge tier={hospital.effectiveTier} />
                  {hospital.needsUpdate ? <NeedsUpdateLabel /> : null}
                  <span>
                    Last updated {formatTime24(hospital.lastUpdatedAt)} (
                    {formatAge(hospital.lastUpdatedAt)})
                  </span>
                </div>
              </div>

              <div
                role="group"
                aria-label="Hospital ambulance intake status"
                className="flex flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={hospital.accepting}
                  onClick={() => {
                    if (!hospital.accepting) {
                      void patchReadiness(
                        { accepting: true },
                        "Intake set to Accepting."
                      );
                    }
                  }}
                  className={`min-h-[48px] rounded-lg border-2 px-5 text-[16px] font-semibold cursor-pointer ${
                    hospital.accepting
                      ? "border-[#1E6B3A] bg-[#1E6B3A] text-white"
                      : "border-[#6B7280] bg-white text-[#1F2933] hover:bg-[#F5F7FA]"
                  }`}
                >
                  Accepting
                </button>
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={!hospital.accepting}
                  onClick={() => {
                    if (hospital.accepting) {
                      setConfirmCloseOpen(true);
                    }
                  }}
                  className={`min-h-[48px] rounded-lg border-2 px-5 text-[16px] font-semibold cursor-pointer ${
                    !hospital.accepting
                      ? "border-[#B42318] bg-[#B42318] text-white"
                      : "border-[#6B7280] bg-white text-[#1F2933] hover:bg-[#F5F7FA]"
                  }`}
                >
                  Not accepting
                </button>
              </div>
            </Card>

            {!hospital.accepting ? (
              <Banner tone="critical" title="Intake is closed">
                Your hospital is marked Not accepting. Active incidents are re-evaluated and routed to other eligible hospitals.
              </Banner>
            ) : null}

            {/* Readiness resource cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <NumberCard
                resource="icu_beds"
                title="ICU beds"
                unitLabel="Free beds ready now"
              />
              <BoolCard
                resource="cardiology_on_duty"
                title="Cardiology on duty"
                yesLabel="Yes"
                noLabel="No"
              />
              <BoolCard
                resource="cath_lab"
                title="Cath lab"
                yesLabel="Available"
                noLabel="Busy"
              />
              <BoolCard
                resource="ct_neuro"
                title="CT and neurology"
                yesLabel="Available"
                noLabel="Unavailable"
              />
              <BoolCard
                resource="trauma_team"
                title="Trauma team"
                yesLabel="On duty"
                noLabel="Off duty"
              />
              <BoolCard
                resource="operating_theatre"
                title="Operating theatre"
                yesLabel="Free"
                noLabel="Busy"
              />
              <NumberCard
                resource="ventilators"
                title="Ventilators"
                unitLabel="Available units"
              />
              <BoolCard
                resource="obstetric_theatre"
                title="Obstetric theatre"
                yesLabel="Free"
                noLabel="Busy"
              />
            </div>

            {/* Blood units by group */}
            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[22px] font-semibold leading-[30px]">
                  Blood units by group
                </h2>
                <span className="text-[14px] text-[#4B5563]">
                  Tap minus or plus to update
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {BLOOD_GROUPS.map((bg) => {
                  const val = hospital.readiness[bg.key]?.valueNum ?? 0;
                  return (
                    <div
                      key={bg.key}
                      className="rounded-lg border border-[#D1D5DB] bg-[#F5F7FA] p-3 space-y-2"
                    >
                      <p className="text-[16px] font-semibold text-[#1F2933]">
                        Group {bg.label}
                      </p>
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          disabled={saving || val <= 0}
                          aria-label={`Decrease blood group ${bg.label}`}
                          onClick={() =>
                            void patchReadiness(
                              {
                                updates: [
                                  {
                                    resource: bg.key,
                                    valueNum: Math.max(0, val - 1),
                                  },
                                ],
                              },
                              `Blood ${bg.label} updated.`
                            )
                          }
                          className="inline-flex h-[48px] w-[48px] items-center justify-center rounded-lg border border-[#6B7280] bg-white cursor-pointer disabled:opacity-45"
                        >
                          <Minus className="h-5 w-5" aria-hidden="true" />
                        </button>
                        <span className="text-[22px] font-semibold">{val}</span>
                        <button
                          type="button"
                          disabled={saving}
                          aria-label={`Increase blood group ${bg.label}`}
                          onClick={() =>
                            void patchReadiness(
                              {
                                updates: [{ resource: bg.key, valueNum: val + 1 }],
                              },
                              `Blood ${bg.label} updated.`
                            )
                          }
                          className="inline-flex h-[48px] w-[48px] items-center justify-center rounded-lg border border-[#6B7280] bg-white cursor-pointer"
                        >
                          <Plus className="h-5 w-5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {freshnessMeta("blood_o_pos")}
            </Card>

            {/* Primary 1-tap confirmation */}
            <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-[18px] font-semibold">
                  Confirm all readiness values
                </h2>
                <p className="text-[16px] text-[#4B5563]">
                  Confirms every pre-filled value above in one tap and refreshes the timestamp.
                </p>
              </div>
              <Button
                size="crew"
                disabled={saving}
                onClick={() =>
                  void patchReadiness(
                    { confirmAll: true },
                    "All readiness values confirmed."
                  )
                }
              >
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                Still correct
              </Button>
            </Card>

            {/* Simulated feed controls (FR-24) */}
            <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[14px] text-[#4B5563]">
                <p className="font-semibold text-[#1F2933]">
                  Simulated feed controls (MVP demo)
                </p>
                <p>Source: {hospital.feedSource}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={saving}
                  onClick={() => void simulateFeed(0, "live")}
                >
                  Send LIVE feed ping
                </Button>
                <Button
                  variant="secondary"
                  disabled={saving}
                  onClick={() => void simulateFeed(38, "reported")}
                >
                  Simulate 38 min stale
                </Button>
              </div>
            </Card>
          </>
        )}
      </main>

      {/* Confirm switching intake to Not accepting */}
      {confirmCloseOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-close-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <Card className="w-full max-w-[460px] p-6 space-y-4">
            <h2
              id="confirm-close-title"
              className="text-[22px] font-semibold text-[#1F2933]"
            >
              Switch intake to Not accepting?
            </h2>
            <p className="text-[16px] text-[#4B5563]">
              Active ambulance incidents routed to {hospital?.code} will be re-evaluated immediately, and dispatchers and crews will be alerted.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setConfirmCloseOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={saving}
                onClick={() => {
                  setConfirmCloseOpen(false);
                  void patchReadiness(
                    { accepting: false },
                    "Intake closed. Active incidents re-evaluated."
                  );
                }}
              >
                Confirm Not accepting
              </Button>
            </div>
          </Card>
        </div>
      ) : null}

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
