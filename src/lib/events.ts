import { EventEmitter } from "node:events";

export interface BusEvent {
  type:
    | "incident.updated"
    | "hospital.updated"
    | "prealert.updated"
    | "prealert.timeout"
    | "audit.created"
    | "traffic.updated"
    | "heartbeat";
  incidentId?: string;
  hospitalId?: string;
  message?: string;
  timestamp: string;
}

const globalForBus = globalThis as typeof globalThis & {
  __readyRouteBus?: EventEmitter;
};

export function getEventBus(): EventEmitter {
  if (!globalForBus.__readyRouteBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForBus.__readyRouteBus = emitter;
  }
  return globalForBus.__readyRouteBus;
}

export function emitEvent(event: Omit<BusEvent, "timestamp">): void {
  const payload: BusEvent = {
    ...event,
    timestamp: new Date().toISOString(),
  };
  getEventBus().emit("rr-event", payload);
}
