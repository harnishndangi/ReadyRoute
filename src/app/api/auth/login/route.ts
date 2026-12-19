import { NextResponse } from "next/server";
import {
  attachSessionCookie,
  authenticateCrew,
  authenticateStaff,
  createSessionToken,
} from "@/lib/auth";
import { homeRouteForRole } from "@/lib/format";
import { appendAudit } from "@/lib/services";
import { loginSchema } from "@/lib/validation";

// P02: One generic error message; never reveals whether an account exists.
const GENERIC_AUTH_ERROR =
  "Invalid sign-in details. Please check and try again.";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: GENERIC_AUTH_ERROR }, { status: 401 });
    }

    const session =
      parsed.data.mode === "crew"
        ? authenticateCrew(parsed.data.phone, parsed.data.otp)
        : authenticateStaff(parsed.data.email, parsed.data.password);

    if (!session) {
      return NextResponse.json({ error: GENERIC_AUTH_ERROR }, { status: 401 });
    }

    const token = createSessionToken(session);
    appendAudit({
      actorId: session.userId,
      actorRole: session.role,
      actorLabel: session.displayName,
      eventType: "AUTH_LOGIN",
      hospitalId: session.hospitalId,
      payload: { role: session.role },
    });

    const response = NextResponse.json({
      ok: true,
      user: session,
      redirectTo: homeRouteForRole(session.role),
    });
    const isHttps =
      request.url.startsWith("https://") ||
      request.headers.get("x-forwarded-proto") === "https";
    attachSessionCookie(response, token, session.role, isHttps);
    return response;
  } catch {
    return NextResponse.json({ error: GENERIC_AUTH_ERROR }, { status: 401 });
  }
}
