import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getTrafficMode } from "@/lib/db";
import { fetchRouteWithFallback, getTrafficFactor } from "@/lib/routing";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireApiSession();
  if ("response" in auth) return auth.response;

  const url = new URL(request.url);
  const fromLat = Number(url.searchParams.get("fromLat"));
  const fromLng = Number(url.searchParams.get("fromLng"));
  const toLat = Number(url.searchParams.get("toLat"));
  const toLng = Number(url.searchParams.get("toLng"));

  if (
    !Number.isFinite(fromLat) ||
    !Number.isFinite(fromLng) ||
    !Number.isFinite(toLat) ||
    !Number.isFinite(toLng)
  ) {
    return NextResponse.json(
      { error: "Provide valid fromLat, fromLng, toLat, toLng coordinates." },
      { status: 400 }
    );
  }

  const route = await fetchRouteWithFallback(fromLat, fromLng, toLat, toLng);
  const trafficMode = getTrafficMode();
  const trafficFactor = getTrafficFactor(trafficMode);
  const etaMinutes = Math.max(
    1,
    Math.round((route.durationSeconds * trafficFactor) / 60)
  );

  return NextResponse.json({
    ...route,
    trafficMode,
    trafficFactor,
    etaMinutes,
  });
}
