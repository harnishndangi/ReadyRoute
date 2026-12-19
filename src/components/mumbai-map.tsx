"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import type {
  AmbulanceRecord,
  DataTier,
  HospitalWithReadiness,
} from "@/lib/types";
import { labelForTier } from "@/lib/format";

function tierColors(tier: DataTier, excluded: boolean, selected: boolean) {
  if (selected) {
    return {
      bg: "#1D4E89",
      border: "#1D4E89",
      text: "#FFFFFF",
      borderStyle: "solid",
    };
  }
  if (excluded) {
    return {
      bg: "#FFFFFF",
      border: "#B42318",
      text: "#B42318",
      borderStyle: "solid",
    };
  }
  if (tier === "live") {
    return {
      bg: "#1E6B3A",
      border: "#1E6B3A",
      text: "#FFFFFF",
      borderStyle: "solid",
    };
  }
  if (tier === "reported") {
    return {
      bg: "#FFFFFF",
      border: "#8A5300",
      text: "#8A5300",
      borderStyle: "solid",
    };
  }
  return {
    bg: "#FFFFFF",
    border: "#5B6470",
    text: "#5B6470",
    borderStyle: "dashed",
  };
}

export default function MumbaiMap({
  hospitals,
  ambulances = [],
  incidentLocation = null,
  selectedHospitalId = null,
  excludedHospitalIds = [],
  routeCoordinates = [],
  offline = false,
  heightClass = "h-[460px]",
  onSelectHospital,
}: {
  hospitals: HospitalWithReadiness[];
  ambulances?: AmbulanceRecord[];
  incidentLocation?: { lat: number; lng: number; label: string } | null;
  selectedHospitalId?: string | null;
  excludedHospitalIds?: string[];
  routeCoordinates?: [number, number][];
  offline?: boolean;
  heightClass?: string;
  onSelectHospital?: (hospitalId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [19.022, 72.842],
      zoom: 13,
      zoomControl: true,
      attributionControl: true,
    });

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Toggle OSM tile layer depending on offline state
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (offline) {
      if (tileLayerRef.current) {
        map.removeLayer(tileLayerRef.current);
        tileLayerRef.current = null;
      }
      return;
    }

    if (!tileLayerRef.current) {
      tileLayerRef.current = L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          attribution: "&copy; OpenStreetMap contributors",
          maxZoom: 18,
        }
      ).addTo(map);
    }
  }, [offline]);

  // Draw markers and route polyline
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const excludedSet = new Set(excludedHospitalIds);
    const boundsPoints: [number, number][] = [];

    // Subtle fallback geographic grid lines when offline
    if (offline) {
      for (let lat = 18.95; lat <= 19.08; lat += 0.02) {
        L.polyline(
          [
            [lat, 72.79],
            [lat, 72.89],
          ],
          { color: "#CBD5E1", weight: 1, interactive: false }
        ).addTo(group);
      }
      for (let lng = 72.79; lng <= 72.89; lng += 0.02) {
        L.polyline(
          [
            [18.95, lng],
            [19.08, lng],
          ],
          { color: "#CBD5E1", weight: 1, interactive: false }
        ).addTo(group);
      }
    }

    // Active route polyline
    if (routeCoordinates.length > 1) {
      L.polyline(routeCoordinates, {
        color: "#1D4E89",
        weight: 5,
        opacity: 0.95,
      }).addTo(group);
      for (const pt of routeCoordinates) {
        boundsPoints.push(pt);
      }
    }

    // Incident pin
    if (incidentLocation) {
      const icon = L.divIcon({
        className: "rr-map-pin",
        html: `<div style="display:inline-flex;align-items:center;gap:4px;background:#B42318;color:#FFFFFF;border:2px solid #FFFFFF;border-radius:6px;padding:3px 8px;font-size:14px;font-weight:600;white-space:nowrap;">INCIDENT</div>`,
        iconSize: [86, 28],
        iconAnchor: [43, 14],
      });
      L.marker([incidentLocation.lat, incidentLocation.lng], { icon })
        .bindPopup(`<strong>Incident</strong><br/>${incidentLocation.label}`)
        .addTo(group);
      boundsPoints.push([incidentLocation.lat, incidentLocation.lng]);
    }

    // Ambulances
    for (const amb of ambulances) {
      const icon = L.divIcon({
        className: "rr-map-pin",
        html: `<div style="display:inline-flex;align-items:center;background:#1F2933;color:#FFFFFF;border:2px solid #FFFFFF;border-radius:6px;padding:2px 6px;font-size:14px;font-weight:600;white-space:nowrap;">${amb.id}</div>`,
        iconSize: [96, 26],
        iconAnchor: [48, 28],
      });
      L.marker([amb.lat, amb.lng], { icon })
        .bindPopup(`<strong>${amb.id}</strong><br/>${amb.operator}<br/>Status: ${amb.status}`)
        .addTo(group);
      boundsPoints.push([amb.lat, amb.lng]);
    }

    // Hospital pins — ALWAYS include tier text label (PRD P03 rule)
    for (const h of hospitals) {
      const isSelected = h.id === selectedHospitalId;
      const isExcluded = excludedSet.has(h.id) || !h.accepting;
      const colors = tierColors(h.effectiveTier, isExcluded, isSelected);
      const shortCode = h.code.replace("Hospital ", "H");
      const statusText = !h.accepting
        ? "CLOSED"
        : isSelected
          ? `SELECTED · ${labelForTier(h.effectiveTier)}`
          : isExcluded
            ? `EXCLUDED · ${labelForTier(h.effectiveTier)}`
            : labelForTier(h.effectiveTier);

      const icon = L.divIcon({
        className: "rr-map-pin",
        html: `<div style="display:inline-flex;align-items:center;gap:4px;background:${colors.bg};color:${colors.text};border:2px ${colors.borderStyle} ${colors.border};border-radius:999px;padding:3px 9px;font-size:14px;font-weight:600;white-space:nowrap;"><span>${shortCode}</span><span style="opacity:0.9;">${statusText}</span></div>`,
        iconSize: [140, 28],
        iconAnchor: [70, 14],
      });

      const marker = L.marker([h.lat, h.lng], { icon }).bindPopup(
        `<strong>${h.code}: ${h.name}</strong><br/>Zone: ${h.zone}<br/>Tier: ${labelForTier(h.effectiveTier)}${h.needsUpdate ? " (NEEDS UPDATE)" : ""}<br/>Intake: ${h.accepting ? "Accepting" : "Not accepting"}`
      );
      if (onSelectHospital) {
        marker.on("click", () => onSelectHospital(h.id));
      }
      marker.addTo(group);
      boundsPoints.push([h.lat, h.lng]);
    }

    if (boundsPoints.length >= 2) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
    }
  }, [
    hospitals,
    ambulances,
    incidentLocation,
    selectedHospitalId,
    excludedHospitalIds,
    routeCoordinates,
    offline,
    onSelectHospital,
  ]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-lg border border-[#D1D5DB] bg-[#E5E9F0] ${heightClass}`}
      aria-label={
        offline
          ? "Offline Mumbai hospital and route map"
          : "Mumbai hospital readiness and route map"
      }
    >
      <div ref={containerRef} className="h-full w-full" />
      {offline ? (
        <div className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded border border-[#6B7280] bg-white px-2.5 py-1 text-[14px] font-semibold text-[#1F2933]">
          Cached map view (offline)
        </div>
      ) : null}
    </div>
  );
}
