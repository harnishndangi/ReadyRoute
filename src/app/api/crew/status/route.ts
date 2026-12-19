import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { crewUpdatePatientStatus } from "@/lib/services";
import { crewStatusSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const auth = await requireApiSession(["crew"]);
  if ("response" in auth) return auth.response;

  try {
    const body = await request.json();
    const parsed = crewStatusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid status update." },
        { status: 400 }
      );
    }

    const res = await crewUpdatePatientStatus({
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
      { error: err instanceof Error ? err.message : "Status update failed." },
      { status: 400 }
    );
  }
}
