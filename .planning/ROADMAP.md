# Roadmap: ReadyRoute MVP

## Overview

Built the complete ReadyRoute MVP web application from `PRD.md` in 6 sequential phases, validated with automated tests, production build, and live HTTP end-to-end verification of Flows A–E.

## Phases

- [x] **Phase 1: Foundation & Design System** — Next.js 15 App Router, Tailwind v4 tokens, typography, icons, formatting utilities, and status pills.
- [x] **Phase 2: Database, Auth & Matching Engine** — SQLite schema with append-only audit triggers, Mumbai 6-hospital seed, scrypt/session RBAC auth, and pure eligibility/ranking/critical-override engine.
- [x] **Phase 3: API, OSRM Routing & Real-Time SSE** — Strict Zod-validated REST APIs, OSRM + fallback routing with traffic factor, SSE pub/sub, staleness & 2-min pre-alert watchdog, and simulated feed endpoints.
- [x] **Phase 4: Public, Login, Dispatch & Audit Views** — P01 Landing, P02 Login, P03 Dispatcher board (with Leaflet tier-labelled map), P04 Incident detail, and P14 Audit log with CSV export.
- [x] **Phase 5: Hospital & Offline-Capable Crew PWA** — P07 Hospital readiness dashboard, P08 Incoming pre-alerts (with audio/visual alert), P05 Crew mobile PWA, P06 Override form, Service Worker, and IndexedDB offline queue.
- [x] **Phase 6: Verification & Demo Script E2E** — Unit tests (8/8 pass), Next.js production build, and live HTTP end-to-end verification of Flows A–E across roles including idempotent replay and RBAC isolation.

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation & Design System | 1/1 | Complete | 2026-12-19 |
| 2. Database, Auth & Matching Engine | 1/1 | Complete | 2026-12-19 |
| 3. API, OSRM Routing & Real-Time SSE | 1/1 | Complete | 2026-12-19 |
| 4. Public, Login, Dispatch & Audit Views | 1/1 | Complete | 2026-12-19 |
| 5. Hospital & Offline-Capable Crew PWA | 1/1 | Complete | 2026-12-19 |
| 6. Verification & Demo Script E2E | 1/1 | Complete | 2026-12-19 |
