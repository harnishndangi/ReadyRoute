import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { crewOverrideIncident } from "@/lib/services";
import { crewOverrideSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const auth = await requireApiSession(["crew"]);
  if ("response" in auth) return auth.response;

  try {
    const body = await request.json();
    const parsed = crewOverrideSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Select a reason and hospital." },
        { status: 400 }
      );
    }

    const res = await crewOverrideIncident({
      session: auth.session,
      ...parsed.data,
    });
    return NextResponse.json({
      ok: true,
      duplicate: res.duplicate,
      incident: res.detail,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Override failed." },
      { status: 400 }
    );
  }
}
