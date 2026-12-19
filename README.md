# ReadyRoute MVP

Golden-hour ambulance routing and hospital pre-alert platform for Mumbai (Singularity 2.0, PS-01), built from [PRD.md](PRD.md).

## Quick start

```bash
npm install
npm run seed      # Optional: resets SQLite demo data to the 6 Mumbai hospitals
npm run dev       # Development server on http://localhost:3000
```

Production build:

```bash
npm run build
npm start         # Serves on http://localhost:3000
```

Verify types and tests:

```bash
npm run typecheck
npm test          # 8 unit & end-to-end tests covering FR-01..FR-90 & Flows A-E
```

## Demo accounts (`/login`)

| Role | Credentials | Lands on |
|------|-------------|----------|
| Dispatcher | `dispatcher@readyroute.demo` / `DemoPassword!1` | `/dispatch` |
| Ambulance crew (`AMB-108-04`) | Phone `9820010801` / OTP `123456` | `/crew` |
| Hospital B (KEM Cardiac) | `hospital-b@readyroute.demo` / `DemoPassword!1` | `/hospital` |
| Hospital A (Sion Trauma) | `hospital-a@readyroute.demo` / `DemoPassword!1` | `/hospital` |
| Hospital D (Nair Super Speciality) | `hospital-d@readyroute.demo` / `DemoPassword!1` | `/hospital` |
| Clinical lead | `clinical@readyroute.demo` / `DemoPassword!1` | `/audit` |
| Platform admin | `admin@readyroute.demo` / `DemoPassword!1` | `/audit` |

Hospital users are strictly isolated to their own hospital's readiness and pre-alerts (`FR-80`).

## MVP pages

- `/` (**P01 Landing**) — Problem overview, 3 steps (Match, Route, Pre-alert), data tier legend, pilot request form (no patient data).
- `/login` (**P02 Login**) — Staff email/password & Crew phone/OTP, generic error message, role-based redirects.
- `/dispatch` (**P03 Dispatcher board**) — 3-column layout, tier-labelled Leaflet map pins, SSE live updates, traffic multiplier (`Normal`/`Peak`/`Heavy`), incident creation, duplicate detection.
- `/dispatch/incidents/[id]` (**P04 Incident detail**) — Recommendation, 2 ordered backups, excluded hospitals with plain-language reasons, Tier 3 Estimated confirmation warning, event timeline, reassignment & closing outcome.
- `/crew` (**P05 Crew incident view**) — Mobile-first PWA (`<=430px`), large 32px ETA, cached Leaflet route map drawer, `Stable` / `Unstable` / `Arrest` critical override control, sticky `Accept` / `Override` bar, offline banner & `Offline test` toggle.
- `/crew/override` (**P06 Override form**) — Mandatory reason, 140-char note, ranked & full hospital lists, IndexedDB offline queue with idempotent sync on reconnection.
- `/hospital` (**P07 Hospital readiness**) — `Accepting` / `Not accepting` switch with confirmation, 48px steppers & toggles, freshness labels, 1-tap `Still correct`, simulated feed controls.
- `/hospital/pre-alerts` (**P08 Incoming pre-alerts**) — Sorted by ETA, minimal non-PII handoff data, `Acknowledge` / `Preparing` / `Ready` / `Unable to receive` (with reason), visual & optional Web Audio chime alert, 2-minute overdue dispatcher alert.
- `/audit` (**P14 Audit log**) — Read-only append-only log enforced by SQLite triggers, filters, role scoping, and CSV export (clinical lead & admin).

## Section 16 Demo Script

1. Sign in as Dispatcher → click **New incident** → **Cardiac**, **Unstable**, **Dadar East (TT Circle)**, 1 patient → recommends **Hospital B**, 2 backups (**D**, **E**), excludes **A** (no ICU/cath lab) and **C** (no cardiology/cath lab), holds **F** as Tier 3 Estimated.
2. Click **Confirm & send to crew**.
3. Open a second window/incognito → sign in as Crew → click **Accept**.
4. Open a third window → sign in as Hospital B → open **Pre-alerts** → **Acknowledge**, **Preparing**, **Ready**.
5. Go to **Readiness** on Hospital B → switch to **Not accepting** and confirm → active incident re-evaluates away from Hospital B; Crew sees the red **New recommendation available** banner.
6. On Crew, click **Override** → choose a reason & Hospital D → submit.
7. Toggle **Offline test** on Crew (or DevTools Network Offline) → banner reads `Offline. Using saved route.` → submit another override → queued in IndexedDB.
8. Click **Go online** → queued override syncs idempotently → close incident as Dispatcher → inspect full sequence in `/audit` (and export CSV as Admin/Clinical lead).

## Environment variables

- `READYROUTE_DB_PATH` — Optional SQLite file path (defaults to `./data/readyroute.db`).
- `READYROUTE_DISABLE_OSRM=1` — Skip public OSRM HTTP requests and always use deterministic urban road fallback.
- `READYROUTE_COOKIE_SECURE=1` — Force `Secure` cookie attribute when behind an HTTPS reverse proxy that strips protocol headers.

## Stack

Next.js 15 (App Router, TypeScript), Tailwind CSS v4, Node 24 built-in `node:sqlite`, Server-Sent Events, Leaflet + OpenStreetMap + OSRM (with deterministic fallback), Service Worker + IndexedDB offline queue. Zero external API keys required.
