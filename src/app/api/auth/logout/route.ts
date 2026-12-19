import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  deleteSessionToken,
  readSessionByToken,
} from "@/lib/auth";
import { appendAudit } from "@/lib/services";

export async function POST() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const session = readSessionByToken(token);
    if (session) {
      appendAudit({
        actorId: session.userId,
        actorRole: session.role,
        actorLabel: session.displayName,
        eventType: "AUTH_LOGOUT",
        hospitalId: session.hospitalId,
        payload: { role: session.role },
      });
    }
    deleteSessionToken(token);
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
