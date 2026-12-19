# Roadmap: ReadyRoute MVP

## Overview

Build the complete ReadyRoute MVP web application from `PRD.md` in 6 sequential phases, ending with a full production build and automated + browser verification of the Section 16 cardiac demo script (Flows A–E).

## Phases

- [ ] **Phase 1: Foundation & Design System** — Scaffold Next.js App Router, Tailwind v4 tokens, typography, icons, formatting utilities, and status pills.
- [ ] **Phase 2: Database, Auth & Matching Engine** — SQLite schema with append-only audit triggers, Mumbai 6-hospital seed, scrypt/session RBAC auth, and pure eligibility/ranking/critical-override engine.
- [ ] **Phase 3: API, OSRM Routing & Real-Time SSE** — Strict Zod-validated REST APIs, OSRM + fallback routing with traffic factor, SSE pub/sub, staleness & 2-min pre-alert watchdog, and simulated feed endpoints.
- [ ] **Phase 4: Public, Login, Dispatch & Audit Views** — P01 Landing, P02 Login, P03 Dispatcher board (with Leaflet tier-labelled map), P04 Incident detail, and P14 Audit log with CSV export.
- [ ] **Phase 5: Hospital & Offline-Capable Crew PWA** — P07 Hospital readiness dashboard, P08 Incoming pre-alerts (with audio/visual alert), P05 Crew mobile PWA, P06 Override form, Service Worker, and IndexedDB offline queue.
- [ ] **Phase 6: Verification & Demo Script E2E** — Unit tests for matching/freeze/staleness/RBAC, Next.js production build, and live end-to-end verification of Flows A–E across roles including offline queue sync.

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation & Design System | 0/1 | Not started | - |
| 2. Database, Auth & Matching Engine | 0/1 | Not started | - |
| 3. API, OSRM Routing & Real-Time SSE | 0/1 | Not started | - |
| 4. Public, Login, Dispatch & Audit Views | 0/1 | Not started | - |
| 5. Hospital & Offline-Capable Crew PWA | 0/1 | Not started | - |
| 6. Verification & Demo Script E2E | 0/1 | Not started | - |
