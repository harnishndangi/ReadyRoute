import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb, mapAuditRow } from "@/lib/db";

export const dynamic = "force-dynamic";

function csvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (safe.includes(",") || safe.includes('"') || safe.includes("\n")) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export async function GET(request: Request) {
  const auth = await requireApiSession([
    "dispatcher",
    "hospital",
    "clinical_lead",
    "admin",
  ]);
  if ("response" in auth) return auth.response;

  const url = new URL(request.url);
  const dateFilter = url.searchParams.get("date"); // YYYY-MM-DD
  const incidentId = url.searchParams.get("incidentId")?.trim();
  const eventType = url.searchParams.get("eventType");
  const roleFilter = url.searchParams.get("role");
  const format = url.searchParams.get("format");

  const db = getDb();
  const where: string[] = [];
  const args: string[] = [];

  // Role-based scoping per PRD Section 5 Permissions Summary
  if (auth.session.role === "hospital") {
    where.push("hospital_id = ?");
    args.push(auth.session.hospitalId ?? "__none__");
  } else if (auth.session.role === "dispatcher") {
    where.push("(incident_id IS NOT NULL OR actor_id = ?)");
    args.push(auth.session.userId);
  }

  if (dateFilter) {
    where.push("substr(occurred_at, 1, 10) = ?");
    args.push(dateFilter);
  }
  if (incidentId) {
    where.push("LOWER(incident_id) LIKE LOWER(?)");
    args.push(`%${incidentId}%`);
  }
  if (eventType && eventType !== "all") {
    where.push("event_type = ?");
    args.push(eventType);
  }
  if (roleFilter && roleFilter !== "all") {
    where.push("actor_role = ?");
    args.push(roleFilter);
  }

  const sql = `
    SELECT * FROM audit_events
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY occurred_at DESC
    LIMIT 500
  `;

  const rows = db.prepare(sql).all(...args) as Array<
    Parameters<typeof mapAuditRow>[0]
  >;
  const events = rows.map(mapAuditRow);

  if (format === "csv") {
    // Only admins and clinical leads can export CSV (P14)
    if (
      auth.session.role !== "admin" &&
      auth.session.role !== "clinical_lead"
    ) {
      return NextResponse.json(
        { error: "CSV export is limited to clinical leads and admins." },
        { status: 403 }
      );
    }

    const header = [
      "ID",
      "Time (ISO)",
      "Event type",
      "Actor role",
      "Actor",
      "Incident ID",
      "Hospital ID",
      "Data tier",
      "Details",
    ];
    const lines = [
      header.map(csvCell).join(","),
      ...events.map((e) =>
        [
          e.id,
          e.occurredAt,
          e.eventType,
          e.actorRole,
          e.actorLabel,
          e.incidentId ?? "",
          e.hospitalId ?? "",
          e.dataTier ?? "",
          JSON.stringify(e.payload),
        ]
          .map(csvCell)
          .join(",")
      ),
    ];

    return new Response(lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="readyroute-audit-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  const eventTypes = (
    db
      .prepare("SELECT DISTINCT event_type FROM audit_events ORDER BY event_type ASC")
      .all() as Array<{ event_type: string }>
  ).map((r) => r.event_type);

  return NextResponse.json({
    events,
    eventTypes,
    canExportCsv:
      auth.session.role === "admin" || auth.session.role === "clinical_lead",
  });
}
