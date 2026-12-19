"use client";

import React, { useState } from "react";
import { Banner, Button, Card } from "./ui";

export function PilotRequestForm() {
  const [name, setName] = useState("");
  const [organisation, setOrganisation] = useState("");
  const [role, setRole] = useState("108 Dispatch Lead");
  const [city, setCity] = useState("Mumbai");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/pilot-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, organisation, role, city }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        referenceId?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error ?? "Check your entries and try again.");
        return;
      }
      setReferenceId(json.referenceId ?? "CONFIRMED");
      setName("");
      setOrganisation("");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="p-6">
      <h2 className="text-[22px] font-semibold leading-[30px] text-[#1F2933]">
        Request a pilot briefing
      </h2>
      <p className="mt-1 text-[16px] text-[#4B5563]">
        Share your contact details for pilot onboarding. Do not enter any patient information.
      </p>

      {referenceId ? (
        <div className="mt-4">
          <Banner tone="info" title="Pilot request received">
            Thank you. Your reference ID is{" "}
            <span className="font-semibold">{referenceId}</span>. Our pilot team will follow up.
          </Banner>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => setReferenceId(null)}
          >
            Submit another request
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="pilot-name"
              className="block text-[14px] font-semibold leading-[20px] text-[#1F2933]"
            >
              Name
            </label>
            <input
              id="pilot-name"
              name="name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px] text-[#1F2933]"
              placeholder="Dr. Rajesh Mehta"
            />
          </div>

          <div>
            <label
              htmlFor="pilot-org"
              className="block text-[14px] font-semibold leading-[20px] text-[#1F2933]"
            >
              Organisation
            </label>
            <input
              id="pilot-org"
              name="organisation"
              type="text"
              required
              minLength={2}
              value={organisation}
              onChange={(e) => setOrganisation(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px] text-[#1F2933]"
              placeholder="KEM Hospital / 108 Operations"
            />
          </div>

          <div>
            <label
              htmlFor="pilot-role"
              className="block text-[14px] font-semibold leading-[20px] text-[#1F2933]"
            >
              Role
            </label>
            <select
              id="pilot-role"
              name="role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px] text-[#1F2933]"
            >
              <option value="108 Dispatch Lead">108 Dispatch Lead</option>
              <option value="Hospital Duty Doctor">Hospital Duty Doctor</option>
              <option value="Hospital Operations">Hospital Operations</option>
              <option value="Ambulance Operator">Ambulance Operator</option>
              <option value="Public Health / Civic Officer">
                Public Health / Civic Officer
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="pilot-city"
              className="block text-[14px] font-semibold leading-[20px] text-[#1F2933]"
            >
              City
            </label>
            <input
              id="pilot-city"
              name="city"
              type="text"
              required
              minLength={2}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-[#6B7280] bg-white px-3 text-[16px] text-[#1F2933]"
              placeholder="Mumbai"
            />
          </div>

          {error ? (
            <div className="sm:col-span-2">
              <Banner tone="critical">{error}</Banner>
            </div>
          ) : null}

          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[14px] text-[#4B5563]">
              No patient details are collected on this form.
            </p>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit pilot request"}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
