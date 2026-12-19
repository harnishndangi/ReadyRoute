import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getHospitalsWithReadiness } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiSession();
  if ("response" in auth) return auth.response;

  const hospitals = getHospitalsWithReadiness();

  // FR-80: Hospital users only see their own hospital's full data.
  if (auth.session.role === "hospital") {
    const own = hospitals.filter((h) => h.id === auth.session.hospitalId);
    return NextResponse.json({
      hospitals: own,
      updatedAt: new Date().toISOString(),
    });
  }

  return NextResponse.json({
    hospitals,
    updatedAt: new Date().toISOString(),
  });
}
