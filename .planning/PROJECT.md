# ReadyRoute

## What This Is

ReadyRoute is a golden-hour ambulance routing and hospital pre-alert web platform designed for Mumbai (Singularity 2.0, PS-01). It helps ambulance crews and dispatchers choose the hospital that can actually treat the patient now—rather than merely the nearest one—routes the ambulance, pre-alerts the receiving hospital with minimal non-personal data, and keeps a full append-only audit trail.

## Core Value

Every ambulance recommendation clearly surfaces data freshness (Live, Reported, or Estimated), routes to an eligible hospital with backups and excluded-hospital reasons, and keeps crews working offline without losing a single decision.

## Requirements

### Validated

(None yet — ship MVP to validate)

### Active

- [ ] Landing page (P01) explaining problem, 3 steps, and pilot interest form with zero patient data
- [ ] Role-based authentication & session management (P02) for Crew, Dispatcher, Hospital, Clinical Lead, and Admin
- [ ] Dispatcher board (P03) with 3-column layout, tier-labelled Leaflet map, incident creation, duplicate check, and SSE real-time updates
- [ ] Incident detail (P04) with recommendation, 2 backups, excluded hospitals + plain-language reasons, timeline, and closing outcomes
- [ ] Crew incident view (P05) mobile-first PWA with 32px ETA, route drawer, patient status critical override, sticky bottom bar, and offline caching
- [ ] Crew override form (P06) with mandatory reason, 140-char note, ranked/full hospital list, and IndexedDB offline queue with idempotent sync
- [ ] Hospital readiness dashboard (P07) with Accepting/Not accepting confirmation, steppers, 1-tap 'Still correct', freshness/staleness labels, and simulated feed
- [ ] Incoming pre-alerts (P08) sorted by ETA with Acknowledge/Preparing/Ready/Unable-to-receive, audible/visual alert, and 2-minute unacknowledged escalation
- [ ] Append-only Audit log (P14 basic) with SQLite immutability triggers, filters, role scoping, and CSV export
- [ ] Deterministic eligibility gate, ranking engine, critical override, freeze rule, and OSRM routing with time-of-day traffic factor

### Out of Scope

- Replacing 108 call handling or CAD systems — decision support only
- Storing patient medical records or clinical diagnosis — DPDP minimal-data rule
- Live hospital HIS integration in MVP — simulated feed used in hackathon demo
- Fleet management, billing, or family tracking beyond Pilot/Scale (P15)
- Pilot/Scale pages (P09–P13, P15–P16), Hindi/Marathi localization, and dark mode — deferred post-MVP

## Context

- Source PRD: `PRD.md` (Version 1.0, Draft for review, 19 Dec 2026)
- Environment: Windows, Node v24.12.0 (native `node:sqlite`), npm 11.8.0, zero external API keys required
- Demo scenario (Section 16): Mumbai 6-hospital dataset where Hospital A (nearest, Sion) and Hospital C (Bandra General) are excluded for cardiac care, and Hospital B (KEM Cardiac Care) is recommended #1 with two backups (D, E) and one Tier 3 Estimated hospital (F) requiring dispatcher confirmation.

## Constraints

- **Tech stack**: Next.js (App Router, TypeScript, Tailwind CSS) + local SQLite (`node:sqlite`) + SSE real-time + Leaflet/OSRM + PWA offline queue — runs locally with zero external keys
- **Design system**: Strict calm high-contrast palette (Ink `#1F2933`, Accent `#1D4E89`, Live `#1E6B3A`, Reported `#8A5300`, Estimated `#5B6470`, Critical `#B42318`, Surface `#F5F7FA`, Card `#FFFFFF`), regular/semibold weights only, >=14px text everywhere (>=16px crew), >=48px crew touch targets, no gradients/glass/shadows/emojis/sparkle AI styling
- **Privacy (FR-90)**: Zero patient name, address, phone, ID, or DOB anywhere on dispatch, pre-alerts, or audit logs
- **Accessibility**: WCAG 2.2 AA, status always written as text with shape cues, reduced-motion respected, full keyboard navigation
- **Languages**: English only for MVP

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Node `node:sqlite` (`DatabaseSync`) | Zero native addon build risk on Windows with Node 24; supports WAL & triggers for append-only audit | — Pending |
| SSE + `EventEmitter` + polling fallback | Cross-window live sync (<1s) with standard HTTP, no custom WS server needed inside Next.js | — Pending |
| OSRM public API + deterministic Haversine fallback | Satisfies FR-10 even when offline or OSRM rate-limited | — Pending |
| IndexedDB offline queue + Service Worker + demo offline toggle | Full Flow D support both in DevTools Offline mode and live hackathon demo | — Pending |
| 6 seeded Mumbai hospitals (A–F) | Matches PRD Section 16 A/B/C exclusion story while providing 2 real backups + Tier 3 Estimated edge case | — Pending |
| Strict `zod` schemas excluding PII fields | Enforces FR-90 structurally at API boundary | — Pending |

---
*Last updated: 2026-12-19 after project initialization*
