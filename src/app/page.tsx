import Link from "next/link";
import { Activity, MapPin, ShieldCheck, BellRing } from "lucide-react";
import { Card, TierBadge } from "@/components/ui";
import { PilotRequestForm } from "@/components/pilot-form";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#1F2933]">
      <header className="border-b border-[#D1D5DB] bg-white">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[18px] font-semibold text-[#1D4E89]"
          >
            <Activity className="h-6 w-6 stroke-[2.2]" aria-hidden="true" />
            ReadyRoute
          </Link>
          <Link
            href="/login"
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[#1D4E89] px-4 text-[16px] font-semibold text-white hover:bg-[#163B68]"
          >
            Sign in
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 space-y-10">
        <section className="max-w-[760px] space-y-4">
          <h1 className="text-[28px] font-semibold leading-[36px] text-[#1F2933] sm:text-[32px] sm:leading-[40px]">
            Route ambulances to the hospital that can treat the patient now, not just the nearest one.
          </h1>
          <p className="text-[16px] leading-[24px] text-[#4B5563]">
            ReadyRoute connects dispatchers, ambulance crews, and receiving hospitals in Mumbai with verified readiness data freshness, minimal-data pre-alerts, offline crew support, and an append-only audit log. Decision support only: clinicians and crews keep final authority at every step.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/login"
              className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-[#1D4E89] px-5 text-[16px] font-semibold text-white hover:bg-[#163B68]"
            >
              Open MVP workspace
            </Link>
            <a
              href="#pilot-form"
              className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-[#6B7280] bg-white px-5 text-[16px] font-semibold text-[#1F2933] hover:bg-[#F5F7FA]"
            >
              Request pilot briefing
            </a>
          </div>
        </section>

        <section aria-labelledby="how-it-works" className="space-y-4">
          <h2
            id="how-it-works"
            className="text-[22px] font-semibold leading-[30px] text-[#1F2933]"
          >
            How ReadyRoute works
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="p-5 space-y-2">
              <div className="flex items-center gap-2 text-[#1D4E89]">
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                <h3 className="text-[18px] font-semibold leading-[26px] text-[#1F2933]">
                  1. Match
                </h3>
              </div>
              <p className="text-[16px] text-[#4B5563]">
                Filter hospitals by emergency capability and live readiness, rank by travel ETA plus expected wait, and explain every excluded hospital in plain words.
              </p>
            </Card>

            <Card className="p-5 space-y-2">
              <div className="flex items-center gap-2 text-[#1D4E89]">
                <MapPin className="h-6 w-6" aria-hidden="true" />
                <h3 className="text-[18px] font-semibold leading-[26px] text-[#1F2933]">
                  2. Route
                </h3>
              </div>
              <p className="text-[16px] text-[#4B5563]">
                Calculate road routing with time-of-day traffic factors. Crew phones cache the active route and hospital list so guidance stays available inside tunnels.
              </p>
            </Card>

            <Card className="p-5 space-y-2">
              <div className="flex items-center gap-2 text-[#1D4E89]">
                <BellRing className="h-6 w-6" aria-hidden="true" />
                <h3 className="text-[18px] font-semibold leading-[26px] text-[#1F2933]">
                  3. Pre-alert
                </h3>
              </div>
              <p className="text-[16px] text-[#4B5563]">
                Send receiving hospitals an advance alert with case ID, condition category, severity, ETA, and required resources — never patient names or IDs.
              </p>
            </Card>
          </div>
        </section>

        <section aria-labelledby="data-tiers" className="space-y-3">
          <h2
            id="data-tiers"
            className="text-[22px] font-semibold leading-[30px] text-[#1F2933]"
          >
            Every recommendation shows how current its data is
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="p-4 space-y-2">
              <TierBadge tier="live" />
              <p className="text-[16px] text-[#4B5563]">
                Tier 1 data updated within 5 minutes from a connected hospital feed.
              </p>
            </Card>
            <Card className="p-4 space-y-2">
              <TierBadge tier="reported" />
              <p className="text-[16px] text-[#4B5563]">
                Tier 2 data updated by duty staff within 45 minutes.
              </p>
            </Card>
            <Card className="p-4 space-y-2">
              <TierBadge tier="estimated" />
              <p className="text-[16px] text-[#4B5563]">
                Tier 3 historical estimate. Never auto-selected without dispatcher confirmation.
              </p>
            </Card>
          </div>
        </section>

        <section id="pilot-form" aria-label="Pilot request form">
          <PilotRequestForm />
        </section>
      </main>

      <footer className="border-t border-[#D1D5DB] bg-white">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-[14px] text-[#4B5563] sm:px-6">
          <p>ReadyRoute MVP · Singularity 2.0, PS-01 (Mumbai) · 19 Dec 2026</p>
          <p>Decision support only. No patient medical records stored.</p>
        </div>
      </footer>
    </div>
  );
}
