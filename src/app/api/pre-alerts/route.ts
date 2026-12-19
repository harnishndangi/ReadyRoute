import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb, mapPreAlertRow } from "@/lib/db";
import { runWatchdogTick } from "@/lib/services";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiSession([
    "hospital",
    "dispatcher",
    "clinical_lead",
    "admin",
  ]);
  if ("response" in auth) return auth.response;

  runWatchdogTick();

  const db = getDb();
  let rows: Array<Parameters<typeof mapPreAlertRow>[0]>;

  if (auth.session.role === "hospital") {
    // FR-80: Hospital users see only their own hospital's pre-alerts
    rows = db
      .prepare(`
        SELECT p.*, h.name as hospital_name, h.code as hospital_code
        FROM pre_alerts p
        JOIN hospitals h ON h.id = p.hospital_id
        WHERE p.hospital_id = ?
        ORDER BY p.eta_minutes ASC, p.sent_at DESC
      `)
      .all(auth.session.hospitalId) as Array<Parameters<typeof mapPreAlertRow>[0]>;
  } else {
    rows = db
      .prepare(`
        SELECT p.*, h.name as hospital_name, h.code as hospital_code
        FROM pre_alerts p
        JOIN hospitals h ON h.id = p.hospital_id
        ORDER BY p.eta_minutes ASC, p.sent_at DESC
      `)
      .all() as Array<Parameters<typeof mapPreAlertRow>[0]>;
  }

  return NextResponse.json({
    preAlerts: rows.map(mapPreAlertRow),
    updatedAt: new Date().toISOString(),
  });
}
