import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getHospitalsWithReadiness } from "@/lib/db";
import { ingestSimulatedFeed } from "@/lib/services";
import { simulatedFeedSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const auth = await requireApiSession(["hospital", "dispatcher", "admin"]);
  if ("response" in auth) return auth.response;

  try {
    const body = await request.json();
    const parsed = simulatedFeedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid feed payload." },
        { status: 400 }
      );
    }

    // FR-80: Hospital users may only simulate feed for their own hospital
    if (
      auth.session.role === "hospital" &&
      auth.session.hospitalId !== parsed.data.hospitalId
    ) {
      return NextResponse.json(
        { error: "You can only update your own hospital feed." },
        { status: 403 }
      );
    }

    await ingestSimulatedFeed({
      actor: {
        id: auth.session.userId,
        role: auth.session.role,
        label: auth.session.displayName,
      },
      ...parsed.data,
    });

    const hospital = getHospitalsWithReadiness().find(
      (h) => h.id === parsed.data.hospitalId
    );
    return NextResponse.json({ ok: true, hospital });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Feed ingestion failed." },
      { status: 400 }
    );
  }
}
