"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Activity } from "lucide-react";
import type { AuthSession } from "@/lib/types";
import { labelForRole } from "@/lib/format";

export function AppHeader({
  session,
  hospitalLabel,
  rightSlot,
}: {
  session: AuthSession;
  hospitalLabel?: string;
  rightSlot?: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const navItems: { href: string; label: string }[] = [];
  if (
    session.role === "dispatcher" ||
    session.role === "clinical_lead" ||
    session.role === "admin"
  ) {
    navItems.push({ href: "/dispatch", label: "Dispatch board" });
  }
  if (session.role === "crew") {
    navItems.push({ href: "/crew", label: "Crew view" });
  }
  if (session.role === "hospital") {
    navItems.push({ href: "/hospital", label: "Readiness" });
    navItems.push({ href: "/hospital/pre-alerts", label: "Pre-alerts" });
  }
  if (
    session.role === "dispatcher" ||
    session.role === "hospital" ||
    session.role === "clinical_lead" ||
    session.role === "admin"
  ) {
    navItems.push({ href: "/audit", label: "Audit log" });
  }

  return (
    <header className="border-b border-[#D1D5DB] bg-white">
      <div className="mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 max-w-[1600px]">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[18px] font-semibold text-[#1D4E89] whitespace-nowrap"
          >
            <Activity className="h-6 w-6 stroke-[2.2]" aria-hidden="true" />
            ReadyRoute
          </Link>
          <nav aria-label="Primary" className="flex flex-wrap items-center gap-1">
            {navItems.map((item) => {
              const active =
                pathname === item.href ||
                (item.href !== "/hospital" &&
                  item.href !== "/crew" &&
                  pathname.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex min-h-[40px] items-center rounded-lg px-3 text-[16px] font-semibold whitespace-nowrap ${
                    active
                      ? "bg-[#EEF4FB] text-[#1D4E89] border border-[#1D4E89]"
                      : "text-[#1F2933] border border-transparent hover:bg-[#F5F7FA]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {rightSlot}
          <div className="text-[14px] leading-[20px] text-[#4B5563] text-right">
            <p className="font-semibold text-[#1F2933]">
              {session.displayName}
              {hospitalLabel ? ` · ${hospitalLabel}` : ""}
            </p>
            <p>{labelForRole(session.role)}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#6B7280] bg-white px-3 text-[14px] font-semibold text-[#1F2933] hover:bg-[#F5F7FA] cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
