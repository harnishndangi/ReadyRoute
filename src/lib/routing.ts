import type { RouteGeometry, TrafficMode } from "./types";

const EARTH_RADIUS_METERS = 6_371_000;

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Simulated time-of-day Mumbai traffic multiplier (FR-11).
 * Peak IST windows: 08:30-11:30 and 17:30-21:30.
 */
export function getTrafficFactor(mode: TrafficMode): number {
  if (mode === "heavy") return 1.8;
  if (mode === "peak") return 1.45;
  return 1.0;
}

export function inferDefaultTrafficMode(date = new Date()): TrafficMode {
  // Convert to IST (+05:30)
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  const istMinutes = (utcMinutes + 330) % 1440;
  const isMorningPeak = istMinutes >= 510 && istMinutes <= 690;
  const isEveningPeak = istMinutes >= 1050 && istMinutes <= 1290;
  if (isMorningPeak || isEveningPeak) return "peak";
  return "normal";
}

/**
 * Deterministic road-network fallback when OSRM is unreachable or offline.
 * Models Mumbai urban road winding factor (1.35x) and ~25 km/h base speed.
 */
export function buildFallbackRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): RouteGeometry {
  const straight = haversineMeters(fromLat, fromLng, toLat, toLng);
  const roadDistance = Math.max(400, straight * 1.35);
  // 25 km/h = 6.94 m/s base free-ish urban ambulance speed before traffic factor
  const baseDurationSeconds = roadDistance / 6.94;

  // Create a gentle 5-point road-like curve so map polyline reads clearly
  const midLat1 = fromLat + (toLat - fromLat) * 0.25 + (toLng - fromLng) * 0.08;
  const midLng1 = fromLng + (toLng - fromLng) * 0.25 - (toLat - fromLat) * 0.08;
  const midLat2 = fromLat + (toLat - fromLat) * 0.55;
  const midLng2 = fromLng + (toLng - fromLng) * 0.55 + (toLat - fromLat) * 0.05;
  const midLat3 = fromLat + (toLat - fromLat) * 0.8 + (toLng - fromLng) * 0.03;
  const midLng3 = fromLng + (toLng - fromLng) * 0.8;

  return {
    coordinates: [
      [fromLat, fromLng],
      [midLat1, midLng1],
      [midLat2, midLng2],
      [midLat3, midLng3],
      [toLat, toLng],
    ],
    distanceMeters: Math.round(roadDistance),
    durationSeconds: Math.round(baseDurationSeconds),
    source: "fallback",
  };
}

const osrmMemoryCache = new Map<string, { data: RouteGeometry; cachedAt: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function cacheKey(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): string {
  const r = (n: number) => n.toFixed(4);
  return `${r(fromLat)},${r(fromLng)}->${r(toLat)},${r(toLng)}`;
}

/**
 * Fetches driving route from OSRM public router with a short timeout.
 * Falls back cleanly to deterministic urban estimation on timeout/offline.
 */
export async function fetchRouteWithFallback(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  options?: { allowNetwork?: boolean; timeoutMs?: number }
): Promise<RouteGeometry> {
  const key = cacheKey(fromLat, fromLng, toLat, toLng);
  const now = Date.now();
  const cached = osrmMemoryCache.get(key);
  if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
    return cached.data;
  }

  const allowNetwork =
    options?.allowNetwork ?? process.env.READYROUTE_DISABLE_OSRM !== "1";
  if (!allowNetwork) {
    const fb = buildFallbackRoute(fromLat, fromLng, toLat, toLng);
    osrmMemoryCache.set(key, { data: fb, cachedAt: now });
    return fb;
  }

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options?.timeoutMs ?? 2000
  );

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "ReadyRoute-MVP/1.0" },
    });
    if (!res.ok) {
      throw new Error(`OSRM status ${res.status}`);
    }
    const json = (await res.json()) as {
      routes?: Array<{
        distance: number;
        duration: number;
        geometry?: { coordinates?: [number, number][] };
      }>;
    };
    const route = json.routes?.[0];
    if (!route || !route.geometry?.coordinates?.length) {
      throw new Error("No OSRM route");
    }
    const geom: RouteGeometry = {
      coordinates: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      distanceMeters: Math.round(route.distance),
      durationSeconds: Math.round(route.duration),
      source: "osrm",
    };
    osrmMemoryCache.set(key, { data: geom, cachedAt: now });
    return geom;
  } catch {
    const fb = buildFallbackRoute(fromLat, fromLng, toLat, toLng);
    osrmMemoryCache.set(key, { data: fb, cachedAt: now });
    return fb;
  } finally {
    clearTimeout(timer);
  }
}
