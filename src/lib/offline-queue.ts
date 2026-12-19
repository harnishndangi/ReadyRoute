"use client";

import type {
  HospitalWithReadiness,
  IncidentDetail,
  OverrideReason,
  SeverityLevel,
} from "./types";

const DB_NAME = "readyroute-offline";
const DB_VERSION = 1;
const SNAPSHOT_STORE = "snapshots";
const QUEUE_STORE = "action_queue";

export interface CrewCachedSnapshot {
  key: "active";
  incident: IncidentDetail | null;
  hospitals: HospitalWithReadiness[];
  ambulanceId: string | null;
  syncedAt: string;
}

export type QueuedCrewAction =
  | {
      id: string;
      type: "accept";
      incidentId: string;
      hospitalId: string;
      occurredAt: string;
    }
  | {
      id: string;
      type: "override";
      incidentId: string;
      hospitalId: string;
      reasonCode: OverrideReason;
      note?: string;
      occurredAt: string;
    }
  | {
      id: string;
      type: "status";
      incidentId: string;
      severity?: SeverityLevel;
      stabilised?: boolean;
      occurredAt: string;
    };

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCrewSnapshot(
  snapshot: Omit<CrewCachedSnapshot, "key">
): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SNAPSHOT_STORE, "readwrite");
      tx.objectStore(SNAPSHOT_STORE).put({ key: "active", ...snapshot });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback to localStorage if IndexedDB blocked
    try {
      localStorage.setItem(
        "rr_crew_snapshot",
        JSON.stringify({ key: "active", ...snapshot })
      );
    } catch {
      // Ignore quota failures
    }
  }
}

export async function loadCrewSnapshot(): Promise<CrewCachedSnapshot | null> {
  try {
    const db = await openOfflineDb();
    const res = await new Promise<CrewCachedSnapshot | null>(
      (resolve, reject) => {
        const tx = db.transaction(SNAPSHOT_STORE, "readonly");
        const req = tx.objectStore(SNAPSHOT_STORE).get("active");
        req.onsuccess = () => resolve((req.result as CrewCachedSnapshot) ?? null);
        req.onerror = () => reject(req.error);
      }
    );
    db.close();
    if (res) return res;
  } catch {
    // Fallback to localStorage
  }
  try {
    const raw = localStorage.getItem("rr_crew_snapshot");
    if (!raw) return null;
    return JSON.parse(raw) as CrewCachedSnapshot;
  } catch {
    return null;
  }
}

export async function enqueueCrewAction(
  action: QueuedCrewAction
): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, "readwrite");
      tx.objectStore(QUEUE_STORE).put(action);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    const list = await listQueuedCrewActions();
    list.push(action);
    localStorage.setItem("rr_crew_queue", JSON.stringify(list));
  }
}

export async function listQueuedCrewActions(): Promise<QueuedCrewAction[]> {
  try {
    const db = await openOfflineDb();
    const rows = await new Promise<QueuedCrewAction[]>((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, "readonly");
      const req = tx.objectStore(QUEUE_STORE).getAll();
      req.onsuccess = () => resolve((req.result as QueuedCrewAction[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort(
      (a, b) =>
        new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
    );
  } catch {
    try {
      const raw = localStorage.getItem("rr_crew_queue");
      return raw ? (JSON.parse(raw) as QueuedCrewAction[]) : [];
    } catch {
      return [];
    }
  }
}

export async function removeQueuedCrewAction(id: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, "readwrite");
      tx.objectStore(QUEUE_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    const list = (await listQueuedCrewActions()).filter((a) => a.id !== id);
    localStorage.setItem("rr_crew_queue", JSON.stringify(list));
  }
}

export async function flushCrewActionQueue(): Promise<{
  sentCount: number;
  remainingCount: number;
}> {
  const queue = await listQueuedCrewActions();
  let sentCount = 0;

  for (const item of queue) {
    let url = "";
    let body: Record<string, unknown> = {};
    if (item.type === "accept") {
      url = "/api/crew/accept";
      body = {
        incidentId: item.incidentId,
        hospitalId: item.hospitalId,
        clientActionId: item.id,
        occurredAt: item.occurredAt,
      };
    } else if (item.type === "override") {
      url = "/api/crew/override";
      body = {
        incidentId: item.incidentId,
        hospitalId: item.hospitalId,
        reasonCode: item.reasonCode,
        note: item.note,
        clientActionId: item.id,
        occurredAt: item.occurredAt,
      };
    } else {
      url = "/api/crew/status";
      body = {
        incidentId: item.incidentId,
        severity: item.severity,
        stabilised: item.stabilised,
        clientActionId: item.id,
        occurredAt: item.occurredAt,
      };
    }

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok || res.status === 400 || res.status === 404) {
        await removeQueuedCrewAction(item.id);
        if (res.ok) sentCount += 1;
      } else {
        // 401/5xx: keep queued for retry
        break;
      }
    } catch {
      // Network still down
      break;
    }
  }

  const remaining = await listQueuedCrewActions();
  return { sentCount, remainingCount: remaining.length };
}

export function getSimulatedOfflineFlag(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem("rr_sim_offline") === "1";
}

export function setSimulatedOfflineFlag(offline: boolean): void {
  if (typeof window === "undefined") return;
  if (offline) {
    localStorage.setItem("rr_sim_offline", "1");
  } else {
    localStorage.removeItem("rr_sim_offline");
  }
}

export function makeClientActionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `act-${crypto.randomUUID()}`;
  }
  return `act-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
