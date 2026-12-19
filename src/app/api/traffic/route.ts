import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getTrafficMode } from "@/lib/db";
import { getTrafficFactor } from "@/lib/routing";
import { setTrafficMode } from "@/lib/services";
import { trafficUpdateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiSession();
  if ("response" in auth) return auth.response;
  const mode = getTrafficMode();
  return NextResponse.json({ mode, factor: getTrafficFactor(mode) });
}

export async function PATCH(request: Request) {
  const auth = await requireApiSession(["dispatcher", "admin"]);
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json();
    const parsed = trafficUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Select normal, peak, or heavy traffic mode." },
        { status: 400 }
      );
    }
    await setTrafficMode(parsed.data.mode, auth.session);
    return NextResponse.json({
      ok: true,
      mode: parsed.data.mode,
      factor: getTrafficFactor(parsed.data.mode),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update traffic." },
      { status: 400 }
    );
  }
}
