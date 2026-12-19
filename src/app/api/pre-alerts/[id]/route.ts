import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { updatePreAlertState } from "@/lib/services";
import { preAlertActionSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["hospital"]);
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = preAlertActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid pre-alert update." },
        { status: 400 }
      );
    }

    await updatePreAlertState({
      session: auth.session,
      preAlertId: id,
      state: parsed.data.state,
      unableReason: parsed.data.unableReason,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json(
        { error: "You can only update pre-alerts for your own hospital." },
        { status: 403 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Pre-alert update failed." },
      { status: 400 }
    );
  }
}
