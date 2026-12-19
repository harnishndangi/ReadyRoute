import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getHospitalsWithReadiness } from "@/lib/db";
import { updateHospitalReadiness } from "@/lib/services";
import { readinessUpdateSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["hospital", "admin"]);
  if ("response" in auth) return auth.response;

  const { id } = await context.params;

  // FR-80: Hospital users can only mutate their own hospital
  if (auth.session.role === "hospital" && auth.session.hospitalId !== id) {
    return NextResponse.json(
      { error: "You can only update your own hospital." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsed = readinessUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid readiness update." },
        { status: 400 }
      );
    }

    await updateHospitalReadiness({
      session: auth.session,
      hospitalId: id,
      ...parsed.data,
    });

    const hospital = getHospitalsWithReadiness().find((h) => h.id === id);
    return NextResponse.json({ ok: true, hospital });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed." },
      { status: 400 }
    );
  }
}
