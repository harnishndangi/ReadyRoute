import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { pilotRequestSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = pilotRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Check your form entries." },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = `PIL-${crypto.randomBytes(4).toString("hex")}`;
    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO pilot_requests (id, name, organisation, role, city, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      id,
      parsed.data.name,
      parsed.data.organisation,
      parsed.data.role,
      parsed.data.city,
      nowIso
    );

    return NextResponse.json(
      { ok: true, referenceId: id, createdAt: nowIso },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to submit request right now." },
      { status: 500 }
    );
  }
}
