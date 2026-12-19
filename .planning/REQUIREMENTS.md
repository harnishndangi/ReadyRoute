# Requirements: ReadyRoute MVP

**Defined:** 2026-12-19
**Core Value:** Recommend the hospital that can treat the patient now with transparent data freshness, route, pre-alert with minimal data, offline crew resilience, and append-only audit logging.

## v1 MVP Requirements

### Matching & Routing
- [ ] **FR-01**: Compute eligible hospitals from emergency type and readiness gate (Cardiac, Stroke, Trauma, Obstetric + Accepting)
- [ ] **FR-02**: Rank eligible hospitals by travel ETA + expected wait; break ties by distance, then data confidence
- [ ] **FR-03**: Return 1 recommendation and 2 ordered backups
- [ ] **FR-04**: List every excluded hospital with a plain-language reason
- [ ] **FR-05**: Estimated (Tier 3) data cannot satisfy automatic selection; requires dispatcher confirmation
- [ ] **FR-06**: Critical override for Unstable or Arrest status (nearest stabilising hospital + re-evaluate after stabilisation)
- [ ] **FR-07**: Re-evaluate on resource drop to zero, intake closed, ETA shift >3 min, patient status change, override, dispatcher request
- [ ] **FR-08**: 60-second freeze rule after crew acceptance unless a safety trigger applies
- [ ] **FR-10**: Route from ambulance to hospital using OSRM (with deterministic fallback when unreachable)
- [ ] **FR-11**: Apply simulated time-of-day traffic factor to ETA

### Readiness & Pre-alerts
- [ ] **FR-20**: Store readiness values with tier (Live/Reported/Estimated), timestamp, and source
- [ ] **FR-21**: Update hospital readiness in <=3 taps (1-tap 'Still correct' confirmation)
- [ ] **FR-22**: Downgrade tier when stale (Tier 1 after 5 min silence; Tier 2 after 45 min)
- [ ] **FR-23**: Show freshness indicator and 'NEEDS UPDATE' (>30 min) everywhere hospital data appears
- [ ] **FR-24**: Accept simulated hospital feed updates in documented schema
- [ ] **FR-30**: Send pre-alert upon crew acceptance containing only allowed non-personal fields (Sec 10.7)
- [ ] **FR-31**: Track pre-alert states: Sent, Acknowledged, Preparing, Ready, Unable to receive (with reason)
- [ ] **FR-32**: Alert dispatcher if unacknowledged after 2 minutes; never auto-divert
- [ ] **FR-33**: Refresh pre-alert ETA every 30 seconds while active

### Crew, Incidents, Audit & Access
- [ ] **FR-40**: Crew can accept, override with mandatory reason + optional 140-char note, and set patient status
- [ ] **FR-41**: Queue crew actions while offline (IndexedDB) and sync idempotently on reconnection
- [ ] **FR-42**: Cache route and hospital list on device via Service Worker + IndexedDB
- [ ] **FR-50**: Create incidents with type, severity, location, and patient count (no PII)
- [ ] **FR-51**: Flag possible duplicates within 300 m and 10 min; allow merge or dismiss
- [ ] **FR-52**: Close incidents with outcome: arrived, diverted, or cancelled
- [ ] **FR-70**: Log every recommendation, acceptance, override, readiness change, and pre-alert event with actor, time, and data tier
- [ ] **FR-71**: Append-only audit log (SQLite triggers block UPDATE and DELETE)
- [ ] **FR-80**: Role-based access control on all APIs; hospital users isolated strictly to own hospital
- [ ] **FR-90**: No patient name, address, phone, ID, or DOB on dispatch, pre-alerts, or audit logs

### Pages (MVP)
- [ ] **PAGE-P01**: Landing page + pilot interest form (no patient data)
- [ ] **PAGE-P02**: Login & role selection (phone+OTP for crew, email+password for staff, generic error, role redirects)
- [ ] **PAGE-P03**: Dispatcher board (3-column, tier-labelled map pins, live SSE, keyboard nav)
- [ ] **PAGE-P04**: Incident detail (recommended, 2 backups, excluded list with reasons, timeline, actions)
- [ ] **PAGE-P05**: Crew incident view (mobile PWA, large ETA, route map, status buttons, sticky bar, offline banner)
- [ ] **PAGE-P06**: Override form (required reason, 140-char note, ranked/full list, offline queue)
- [ ] **PAGE-P07**: Hospital readiness dashboard (intake switch w/ confirm, steppers, 'Still correct', freshness)
- [ ] **PAGE-P08**: Incoming pre-alerts (sorted by ETA, state actions, audible/visual alert, 2-min escalation)
- [ ] **PAGE-P14**: Basic audit log (read-only, filters, role scoping, CSV export for admin/clinical)

## v2 Requirements (Deferred to Pilot / Scale)
- **P09–P13, P15–P16**: Capability matrix, rules approval, replay/shadow review, onboarding, feed health, family view, settings
- **FR-12, FR-13**: Verified road closure handling and ETA uncertainty ranges
- **FR-60, FR-81, FR-91, FR-100**: SMS/push fallback, role assignment UI, family consent, Hindi/Marathi localization

## Out of Scope
| Feature | Reason |
|---------|--------|
| Replacing 108 CAD | ReadyRoute is decision support only |
| Patient medical records / diagnosis | DPDP privacy boundary |
| Live hospital HIS integration | Simulated feed for MVP |
| Fleet management / billing | Explicitly excluded in PRD v1 |
| Dark mode | Planned for Pilot |

## Traceability
| Requirement | Phase | Status |
|-------------|-------|--------|
| PAGE-P01, Design System | Phase 1 | Pending |
| FR-01..FR-08, FR-20, FR-22, FR-70, FR-71, FR-80, FR-90 | Phase 2 | Pending |
| FR-10, FR-11, FR-24, FR-30..FR-33, FR-50..FR-52 | Phase 3 | Pending |
| PAGE-P02, PAGE-P03, PAGE-P04, PAGE-P14 | Phase 4 | Pending |
| FR-21, FR-23, FR-40..FR-42, PAGE-P05..PAGE-P08 | Phase 5 | Pending |
| Section 16 Demo Script & Build Verification | Phase 6 | Pending |

**Coverage:**
- v1 requirements: 38 mapped, 0 unmapped
