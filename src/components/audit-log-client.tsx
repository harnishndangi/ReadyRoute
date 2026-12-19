"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  SkeletonBlock,
  TierBadge,
} from "@/components/ui";
import {
  formatDateTime,
  labelForEventType,
  labelForRole,
} from "@/lib/format";
import type { AuditEventRecord, AuthSession } from "@/lib/types";

export function AuditLogClient({ session }: { session: AuthSession }) {
  const [events, setEvents] = useState<AuditEventRecord[]>([]);
  const [eventTypes, setEventTypes] = useState<string[]>([]);
  const [canExportCsv, setCanExportCsv] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dateFilter, setDateFilter] = useState("");
  const [incidentFilter, setIncidentFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");

  const buildQuery = useCallback(() => {
    const qs = new URLSearchParams();
    if (dateFilter) qs.set("date", dateFilter);
    if (incidentFilter.trim()) qs.set("incidentId", incidentFilter.trim());
    if (typeFilter !== "all") qs.set("eventType", typeFilter);
    if (roleFilter !== "all") qs.set("role", roleFilter);
    return qs.toString();
  }, [dateFilter, incidentFilter, typeFilter, roleFilter]);

  const load = useCallback(async () => {
    try {
      const qs = buildQuery();
      const res = await fetch(`/api/audit${qs ? `?${qs}` : ""}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setError("Could not load audit log.");
        return;
      }
      const json = (await res.json()) as {
        events: AuditEventRecord[];
        eventTypes: string[];
        canExportCsv: boolean;
      };
      setEvents(json.events);
      setEventTypes(json.eventTypes);
      setCanExportCsv(json.canExportCsv);
      setError(null);
    } catch {
      setError("Network error while loading audit log.");
    } finally {
      setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data) as { type?: string };
        if (d.type === "audit.created") void load();
      } catch {
        // Ignore
      }
    };
    return () => es.close();
  }, [load]);

  const exportUrl = `/api/audit?${buildQuery()}${buildQuery() ? "&" : ""}format=csv`;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#1F2933]">
      <AppHeader session={session} />
      <main
        id="main-content"
        className="mx-auto max-w-[1200px] px-4 py-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-semibold leading-[36px]">
              Audit log
            </h1>
            <p className="text-[16px] text-[#4B5563]">
              Append-only record of recommendations, acceptances, overrides, readiness changes, and pre-alerts. No role can edit or delete entries.
            </p>
          </div>
          {canExportCsv ? (
            <a
              href={exportUrl}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#1D4E89] px-4 text-[16px] font-semibold text-white hover:bg-[#163B68]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export CSV
            </a>
          ) : null}
        </div>

        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="audit-date"
                className="block text-[14px] font-semibold"
              >
                Date
              </label>
              <input
                id="audit-date"
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
              />
            </div>

            <div>
              <label
                htmlFor="audit-incident"
                className="block text-[14px] font-semibold"
              >
                Incident ID
              </label>
              <input
                id="audit-incident"
                type="text"
                placeholder="INC-1001"
                value={incidentFilter}
                onChange={(e) => setIncidentFilter(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
              />
            </div>

            <div>
              <label
                htmlFor="audit-type"
                className="block text-[14px] font-semibold"
              >
                Event type
              </label>
              <select
                id="audit-type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
              >
                <option value="all">All events</option>
                {eventTypes.map((et) => (
                  <option key={et} value={et}>
                    {labelForEventType(et)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="audit-role"
                className="block text-[14px] font-semibold"
              >
                Role
              </label>
              <select
                id="audit-role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px]"
              >
                <option value="all">All roles</option>
                <option value="dispatcher">Dispatcher</option>
                <option value="crew">Ambulance crew</option>
                <option value="hospital">Hospital staff</option>
                <option value="clinical_lead">Clinical lead</option>
                <option value="admin">Platform admin</option>
                <option value="system">System</option>
              </select>
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <Button
              variant="secondary"
              onClick={() => {
                setDateFilter("");
                setIncidentFilter("");
                setTypeFilter("all");
                setRoleFilter("all");
              }}
            >
              Clear filters
            </Button>
          </div>
        </Card>

        {error ? <Banner tone="critical">{error}</Banner> : null}

        {loading ? (
          <SkeletonBlock className="h-64 w-full" />
        ) : events.length === 0 ? (
          <EmptyState
            title="No audit events match these filters"
            description="Adjust filters or perform an incident action to record new events."
          />
        ) : (
          <Card className="overflow-x-auto">
            <table className="rr-table w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-[#D1D5DB] text-[#1F2933]">
                  <th className="px-3 py-3 font-semibold">Time</th>
                  <th className="px-3 py-3 font-semibold">Event</th>
                  <th className="px-3 py-3 font-semibold">Actor</th>
                  <th className="px-3 py-3 font-semibold">Incident</th>
                  <th className="px-3 py-3 font-semibold">Tier</th>
                  <th className="px-3 py-3 font-semibold">Details (non-personal)</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr
                    key={ev.id}
                    className="h-[44px] border-b border-[#D1D5DB] align-top"
                  >
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#4B5563]">
                      {formatDateTime(ev.occurredAt)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-[#1F2933]">
                      {labelForEventType(ev.eventType)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className="font-semibold">{ev.actorLabel}</span>
                      <span className="block text-[#4B5563]">
                        {labelForRole(ev.actorRole)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#1D4E89] font-semibold">
                      {ev.incidentId ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {ev.dataTier ? <TierBadge tier={ev.dataTier} /> : "—"}
                    </td>
                    <td className="px-3 py-2.5 max-w-[360px] break-words text-[#4B5563]">
                      {Object.entries(ev.payload)
                        .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
                        .join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </main>
    </div>
  );
}
