"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Volume2, VolumeX, BellRing } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  SkeletonBlock,
  Toast,
} from "@/components/ui";
import {
  UNABLE_REASONS,
  formatTime24,
  labelForPreAlertState,
  labelForSeverity,
  labelForUnableReason,
} from "@/lib/format";
import type { AuthSession, PreAlertRecord, UnableReason } from "@/lib/types";

function playAlertChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Audio playback blocked by autoplay policy; visual alert stays active.
  }
}

export function PreAlertsClient({ session }: { session: AuthSession }) {
  const [alerts, setAlerts] = useState<PreAlertRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [unableTarget, setUnableTarget] = useState<PreAlertRecord | null>(null);
  const [unableReason, setUnableReason] = useState<UnableReason>("no_bed");
  const seenSentIds = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 4000);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/pre-alerts", { cache: "no-store" });
      if (!res.ok) throw new Error("Load failed");
      const json = (await res.json()) as { preAlerts: PreAlertRecord[] };
      let hasNewSent = false;
      for (const pa of json.preAlerts) {
        if (pa.state === "sent" && !seenSentIds.current.has(pa.id)) {
          hasNewSent = true;
        }
        seenSentIds.current.add(pa.id);
      }
      if (hasNewSent && soundOn) {
        playAlertChime();
      }
      setAlerts(json.preAlerts);
      setError(null);
    } catch {
      setError("Could not load incoming pre-alerts.");
    } finally {
      setLoading(false);
    }
  }, [soundOn]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data) as { type?: string };
        if (
          d.type === "prealert.updated" ||
          d.type === "prealert.timeout" ||
          d.type === "incident.updated"
        ) {
          void load();
        }
      } catch {
        // Ignore
      }
    };
    const poll = setInterval(() => void load(), 5000);
    return () => {
      es.close();
      clearInterval(poll);
    };
  }, [load]);

  async function updateState(
    preAlertId: string,
    state: "acknowledged" | "preparing" | "ready" | "unable_to_receive",
    reason?: UnableReason
  ) {
    setError(null);
    const res = await fetch(`/api/pre-alerts/${preAlertId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        state === "unable_to_receive"
          ? { state, unableReason: reason }
          : { state }
      ),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setError(json.error ?? "Failed to update pre-alert.");
      return;
    }
    await load();
    showToast(`Pre-alert marked ${labelForPreAlertState(state)}.`);
  }

  const unackCount = alerts.filter((a) => a.state === "sent").length;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#1F2933]">
      <AppHeader
        session={session}
        rightSlot={
          <button
            type="button"
            onClick={() => setSoundOn((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#6B7280] bg-white px-3 text-[14px] font-semibold cursor-pointer"
          >
            {soundOn ? (
              <>
                <Volume2 className="h-4 w-4 text-[#1E6B3A]" aria-hidden="true" />
                Sound on
              </>
            ) : (
              <>
                <VolumeX className="h-4 w-4 text-[#5B6470]" aria-hidden="true" />
                Sound muted
              </>
            )}
          </button>
        }
      />

      <main
        id="main-content"
        className="mx-auto max-w-[1200px] px-4 py-6 space-y-5"
      >
        <div>
          <h1 className="text-[28px] font-semibold leading-[36px]">
            Incoming pre-alerts
          </h1>
          <p className="text-[16px] text-[#4B5563]">
            Sorted by ETA. Shows only minimum clinical handoff data (no patient name, address, phone, or ID).
          </p>
        </div>

        {unackCount > 0 ? (
          <Banner tone="warning" title={`${unackCount} new pre-alert awaiting acknowledgement`}>
            <span className="inline-flex items-center gap-1.5">
              <BellRing className="h-4 w-4" aria-hidden="true" />
              Dispatcher is alerted after 2 minutes without acknowledgement. The route is never changed automatically.
            </span>
          </Banner>
        ) : null}

        {error ? <Banner tone="critical">{error}</Banner> : null}

        {loading ? (
          <SkeletonBlock className="h-48 w-full" />
        ) : alerts.length === 0 ? (
          <EmptyState
            title="No incoming pre-alerts"
            description="When an ambulance crew accepts a trip to your hospital, the pre-alert appears here within 5 seconds."
          />
        ) : (
          <div className="space-y-4">
            {alerts.map((pa) => (
              <Card
                key={pa.id}
                className={`p-5 space-y-4 ${
                  pa.state === "sent"
                    ? "border-2 border-[#8A5300]"
                    : pa.state === "ready"
                      ? "border-2 border-[#1E6B3A]"
                      : pa.state === "unable_to_receive"
                        ? "border-2 border-[#B42318]"
                        : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-[22px] font-semibold text-[#1F2933]">
                        Case {pa.incidentId}
                      </h2>
                      <span className="rounded-full border border-[#1D4E89] bg-[#EEF4FB] px-3 py-0.5 text-[14px] font-semibold text-[#1D4E89]">
                        {labelForPreAlertState(pa.state)}
                      </span>
                      {pa.unackAlertTriggered && pa.state === "sent" ? (
                        <span className="rounded-full bg-[#B42318] px-3 py-0.5 text-[14px] font-semibold text-white">
                          OVERDUE (2+ min)
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[16px] font-semibold text-[#1F2933]">
                      {pa.conditionCategory} · {labelForSeverity(pa.severity)} ·{" "}
                      Ambulance {pa.ambulanceId}
                    </p>
                    <p className="text-[14px] text-[#4B5563]">
                      Required: {pa.requiredResources.join(", ")}
                    </p>
                    <p className="text-[14px] text-[#4B5563]">
                      Sent {formatTime24(pa.sentAt)} · ETA refreshed{" "}
                      {formatTime24(pa.etaUpdatedAt)}
                      {pa.unableReason
                        ? ` · Reason: ${labelForUnableReason(pa.unableReason)}`
                        : ""}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-[32px] font-semibold leading-[40px] text-[#1D4E89]">
                      {pa.etaMinutes} min
                    </p>
                    <p className="text-[14px] text-[#4B5563]">Estimated ETA</p>
                  </div>
                </div>

                {pa.state !== "unable_to_receive" ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {pa.state === "sent" ? (
                      <Button
                        size="crew"
                        onClick={() => void updateState(pa.id, "acknowledged")}
                      >
                        Acknowledge
                      </Button>
                    ) : null}
                    {pa.state === "sent" || pa.state === "acknowledged" ? (
                      <Button
                        size="crew"
                        variant={pa.state === "sent" ? "secondary" : "primary"}
                        onClick={() => void updateState(pa.id, "preparing")}
                      >
                        Preparing
                      </Button>
                    ) : null}
                    {pa.state !== "ready" ? (
                      <Button
                        size="crew"
                        variant={
                          pa.state === "preparing" ? "primary" : "secondary"
                        }
                        onClick={() => void updateState(pa.id, "ready")}
                      >
                        Ready
                      </Button>
                    ) : null}
                    <Button
                      size="crew"
                      variant="destructive"
                      onClick={() => {
                        setUnableReason("no_bed");
                        setUnableTarget(pa);
                      }}
                    >
                      Unable to receive
                    </Button>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
        )}
      </main>

      {unableTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="unable-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <Card className="w-full max-w-[440px] p-6 space-y-4">
            <h2 id="unable-title" className="text-[22px] font-semibold">
              Unable to receive {unableTarget.incidentId}
            </h2>
            <p className="text-[16px] text-[#4B5563]">
              Select a reason. The system will re-evaluate active routing for this incident immediately.
            </p>
            <div className="space-y-2">
              {UNABLE_REASONS.map((r) => (
                <label
                  key={r.value}
                  className="flex min-h-[48px] items-center gap-3 rounded-lg border border-[#6B7280] px-3 cursor-pointer"
                >
                  <input
                    type="radio"
                    name="unable-reason"
                    checked={unableReason === r.value}
                    onChange={() => setUnableReason(r.value)}
                    className="h-5 w-5"
                  />
                  <span className="text-[16px] font-semibold">{r.label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setUnableTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  const id = unableTarget.id;
                  setUnableTarget(null);
                  void updateState(id, "unable_to_receive", unableReason);
                }}
              >
                Confirm unable to receive
              </Button>
            </div>
          </Card>
        </div>
      ) : null}

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
