"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, Phone, Mail } from "lucide-react";
import { Banner, Button, Card } from "@/components/ui";

const DEMO_ACCOUNTS = [
  {
    label: "Dispatcher",
    detail: "dispatcher@readyroute.demo",
    mode: "staff" as const,
    email: "dispatcher@readyroute.demo",
    password: "DemoPassword!1",
    dest: "Dispatch board",
  },
  {
    label: "Ambulance crew",
    detail: "9820010801 · OTP 123456",
    mode: "crew" as const,
    phone: "9820010801",
    otp: "123456",
    dest: "Crew view (AMB-108-04)",
  },
  {
    label: "Hospital B (KEM)",
    detail: "hospital-b@readyroute.demo",
    mode: "staff" as const,
    email: "hospital-b@readyroute.demo",
    password: "DemoPassword!1",
    dest: "Readiness & pre-alerts",
  },
  {
    label: "Hospital A (Sion)",
    detail: "hospital-a@readyroute.demo",
    mode: "staff" as const,
    email: "hospital-a@readyroute.demo",
    password: "DemoPassword!1",
    dest: "Hospital A isolated view",
  },
  {
    label: "Clinical lead",
    detail: "clinical@readyroute.demo",
    mode: "staff" as const,
    email: "clinical@readyroute.demo",
    password: "DemoPassword!1",
    dest: "Audit & read-only board",
  },
  {
    label: "Platform admin",
    detail: "admin@readyroute.demo",
    mode: "staff" as const,
    email: "admin@readyroute.demo",
    password: "DemoPassword!1",
    dest: "Audit & CSV export",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"staff" | "crew">("staff");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitCredentials(
    payload:
      | { mode: "staff"; email: string; password: string }
      | { mode: "crew"; phone: string; otp: string }
  ) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.redirectTo) {
        setError(
          json.error ?? "Invalid sign-in details. Please check and try again."
        );
        return;
      }
      router.push(json.redirectTo);
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "crew") {
      void submitCredentials({ mode: "crew", phone, otp });
    } else {
      void submitCredentials({ mode: "staff", email, password });
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#1F2933]">
      <header className="border-b border-[#D1D5DB] bg-white">
        <div className="mx-auto flex max-w-[1000px] items-center justify-between px-4 py-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[18px] font-semibold text-[#1D4E89]"
          >
            <Activity className="h-6 w-6 stroke-[2.2]" aria-hidden="true" />
            ReadyRoute
          </Link>
          <Link
            href="/"
            className="text-[16px] font-semibold text-[#1D4E89] hover:underline"
          >
            Back to overview
          </Link>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto grid max-w-[1000px] gap-6 px-4 py-8 md:grid-cols-5"
      >
        <Card className="p-6 md:col-span-3">
          <h1 className="text-[28px] font-semibold leading-[36px] text-[#1F2933]">
            Sign in
          </h1>
          <p className="mt-1 text-[16px] text-[#4B5563]">
            Crew sessions last a full 12-hour shift. Staff sessions expire after 15 minutes of inactivity.
          </p>

          <div
            role="tablist"
            aria-label="Sign-in method"
            className="mt-5 grid grid-cols-2 gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "staff"}
              onClick={() => {
                setMode("staff");
                setError(null);
              }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border text-[16px] font-semibold cursor-pointer ${
                mode === "staff"
                  ? "border-[#1D4E89] bg-[#EEF4FB] text-[#1D4E89]"
                  : "border-[#6B7280] bg-white text-[#1F2933] hover:bg-[#F5F7FA]"
              }`}
            >
              <Mail className="h-5 w-5" aria-hidden="true" />
              Staff email
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "crew"}
              onClick={() => {
                setMode("crew");
                setError(null);
              }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border text-[16px] font-semibold cursor-pointer ${
                mode === "crew"
                  ? "border-[#1D4E89] bg-[#EEF4FB] text-[#1D4E89]"
                  : "border-[#6B7280] bg-white text-[#1F2933] hover:bg-[#F5F7FA]"
              }`}
            >
              <Phone className="h-5 w-5" aria-hidden="true" />
              Crew phone
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === "staff" ? (
              <>
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-[14px] font-semibold text-[#1F2933]"
                  >
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px] text-[#1F2933]"
                    placeholder="name@readyroute.demo"
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-[14px] font-semibold text-[#1F2933]"
                  >
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px] text-[#1F2933]"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="login-phone"
                    className="block text-[14px] font-semibold text-[#1F2933]"
                  >
                    Phone number
                  </label>
                  <input
                    id="login-phone"
                    type="tel"
                    required
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 min-h-[48px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px] text-[#1F2933]"
                    placeholder="9820010801"
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-otp"
                    className="block text-[14px] font-semibold text-[#1F2933]"
                  >
                    One-time code
                  </label>
                  <input
                    id="login-otp"
                    type="text"
                    inputMode="numeric"
                    required
                    autoComplete="one-time-code"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    className="mt-1 min-h-[48px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px] text-[#1F2933]"
                    placeholder="123456"
                  />
                  <p className="mt-1 text-[14px] text-[#4B5563]">
                    Demo code for AMB-108-04: 123456
                  </p>
                </div>
              </>
            )}

            {error ? <Banner tone="critical">{error}</Banner> : null}

            <Button
              type="submit"
              size={mode === "crew" ? "crew" : "desktop"}
              disabled={loading}
              className="w-full"
            >
              {loading ? "Signing in..." : "Sign in"}
            </Button>
          </form>
        </Card>

        <Card className="p-5 md:col-span-2 space-y-3">
          <h2 className="text-[18px] font-semibold leading-[26px] text-[#1F2933]">
            MVP demo accounts
          </h2>
          <p className="text-[14px] text-[#4B5563]">
            Select a role below to fill the form. Password for staff accounts:{" "}
            <code className="rounded bg-[#F5F7FA] px-1.5 py-0.5 text-[#1F2933]">
              DemoPassword!1
            </code>
          </p>
          <div className="space-y-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.label}
                type="button"
                onClick={() => {
                  setError(null);
                  if (acc.mode === "crew") {
                    setMode("crew");
                    setPhone(acc.phone);
                    setOtp(acc.otp);
                  } else {
                    setMode("staff");
                    setEmail(acc.email);
                    setPassword(acc.password);
                  }
                }}
                className="w-full rounded-lg border border-[#6B7280] bg-white px-3 py-2 text-left hover:bg-[#F5F7FA] cursor-pointer"
              >
                <p className="text-[16px] font-semibold text-[#1D4E89]">
                  {acc.label}
                </p>
                <p className="text-[14px] text-[#4B5563]">{acc.detail}</p>
                <p className="text-[14px] text-[#4B5563]">Opens: {acc.dest}</p>
              </button>
            ))}
          </div>
        </Card>
      </main>
    </div>
  );
}
