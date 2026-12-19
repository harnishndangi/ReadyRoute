import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb, verifySecret } from "./db";
import type { AuthSession, UserRole } from "./types";

export const SESSION_COOKIE_NAME = "rr_session";
const CREW_SHIFT_MS = 12 * 60 * 60 * 1000; // Full shift (12h)
const STAFF_IDLE_MS = 15 * 60 * 1000; // 15 minutes inactivity timeout

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function authenticateCrew(phone: string, otp: string): AuthSession | null {
  const db = getDb();
  const normalizedPhone = phone.replace(/[\s\-+]/g, "");
  const row = db
    .prepare("SELECT * FROM users WHERE role = 'crew' AND status = 'active' AND phone = ?")
    .get(normalizedPhone) as
    | {
        id: string;
        role: UserRole;
        display_name: string;
        secret_hash: string;
        hospital_id: string | null;
        ambulance_id: string | null;
      }
    | undefined;

  if (!row) return null;
  if (!verifySecret(otp, row.secret_hash)) return null;

  return {
    userId: row.id,
    role: row.role,
    displayName: row.display_name,
    hospitalId: row.hospital_id,
    ambulanceId: row.ambulance_id,
    expiresAt: new Date(Date.now() + CREW_SHIFT_MS).toISOString(),
  };
}

export function authenticateStaff(
  email: string,
  password: string
): AuthSession | null {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT * FROM users WHERE role != 'crew' AND status = 'active' AND LOWER(email) = LOWER(?)"
    )
    .get(email.trim()) as
    | {
        id: string;
        role: UserRole;
        display_name: string;
        secret_hash: string;
        hospital_id: string | null;
        ambulance_id: string | null;
      }
    | undefined;

  if (!row) return null;
  if (!verifySecret(password, row.secret_hash)) return null;

  return {
    userId: row.id,
    role: row.role,
    displayName: row.display_name,
    hospitalId: row.hospital_id,
    ambulanceId: row.ambulance_id,
    expiresAt: new Date(Date.now() + STAFF_IDLE_MS).toISOString(),
  };
}

export function createSessionToken(session: AuthSession): string {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256(rawToken);
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, created_at, last_active_at, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(tokenHash, session.userId, nowIso, nowIso, session.expiresAt);
  return rawToken;
}

export function deleteSessionToken(rawToken: string): void {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(rawToken));
}

export function readSessionByToken(rawToken: string | undefined): AuthSession | null {
  if (!rawToken) return null;
  const db = getDb();
  const tokenHash = sha256(rawToken);
  const row = db
    .prepare(`
      SELECT s.token_hash, s.last_active_at, s.expires_at,
             u.id as user_id, u.role, u.display_name, u.hospital_id, u.ambulance_id, u.status
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash) as
    | {
        token_hash: string;
        last_active_at: string;
        expires_at: string;
        user_id: string;
        role: UserRole;
        display_name: string;
        hospital_id: string | null;
        ambulance_id: string | null;
        status: string;
      }
    | undefined;

  if (!row || row.status !== "active") return null;

  const now = Date.now();
  if (new Date(row.expires_at).getTime() <= now) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }

  // Sliding refresh for staff 15-min inactivity timeout
  let nextExpiresAt = row.expires_at;
  if (row.role !== "crew") {
    const lastActiveMs = new Date(row.last_active_at).getTime();
    if (now - lastActiveMs > STAFF_IDLE_MS) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
      return null;
    }
    nextExpiresAt = new Date(now + STAFF_IDLE_MS).toISOString();
    db.prepare(
      "UPDATE sessions SET last_active_at = ?, expires_at = ? WHERE token_hash = ?"
    ).run(new Date(now).toISOString(), nextExpiresAt, tokenHash);
  }

  return {
    userId: row.user_id,
    role: row.role,
    displayName: row.display_name,
    hospitalId: row.hospital_id,
    ambulanceId: row.ambulance_id,
    expiresAt: nextExpiresAt,
  };
}

export async function getCurrentSession(): Promise<AuthSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return readSessionByToken(token);
}

export function attachSessionCookie(
  response: NextResponse,
  rawToken: string,
  role: UserRole,
  isHttps = false
): void {
  const maxAgeSec = role === "crew" ? 12 * 60 * 60 : 8 * 60 * 60;
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps || process.env.READYROUTE_COOKIE_SECURE === "1",
    path: "/",
    maxAge: maxAgeSec,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function requireApiSession(
  allowedRoles?: UserRole[]
): Promise<{ session: AuthSession } | { response: NextResponse }> {
  const session = await getCurrentSession();
  if (!session) {
    return {
      response: NextResponse.json(
        { error: "Authentication required. Please sign in." },
        { status: 401 }
      ),
    };
  }
  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return {
      response: NextResponse.json(
        { error: "You do not have permission for this action." },
        { status: 403 }
      ),
    };
  }
  return { session };
}
