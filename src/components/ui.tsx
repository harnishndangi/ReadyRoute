import React from "react";
import {
  Check,
  X,
  Clock,
  Circle,
  Square,
  AlertTriangle,
  Info,
  XCircle,
} from "lucide-react";
import type { DataTier } from "@/lib/types";
import { labelForTier } from "@/lib/format";

export function TierBadge({
  tier,
  className = "",
}: {
  tier: DataTier;
  className?: string;
}) {
  if (tier === "live") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-[#1E6B3A] px-2.5 py-0.5 text-[14px] font-semibold leading-[20px] text-white whitespace-nowrap ${className}`}
      >
        <Circle className="h-3 w-3 fill-white stroke-white" aria-hidden="true" />
        {labelForTier(tier)}
      </span>
    );
  }
  if (tier === "reported") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border-2 border-[#8A5300] bg-white px-2.5 py-0.5 text-[14px] font-semibold leading-[20px] text-[#8A5300] whitespace-nowrap ${className}`}
      >
        <Square className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
        {labelForTier(tier)}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border-2 border-dashed border-[#5B6470] bg-white px-2.5 py-0.5 text-[14px] font-semibold leading-[20px] text-[#5B6470] whitespace-nowrap ${className}`}
    >
      <Clock className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
      {labelForTier(tier)}
    </span>
  );
}

export function SelectedBadge({ label = "SELECTED" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#1D4E89] px-2.5 py-0.5 text-[14px] font-semibold leading-[20px] text-white whitespace-nowrap">
      <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
      {label}
    </span>
  );
}

export function ExcludedBadge({ label = "EXCLUDED" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border-2 border-[#B42318] bg-white px-2.5 py-0.5 text-[14px] font-semibold leading-[20px] text-[#B42318] whitespace-nowrap">
      <X className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
      {label}
    </span>
  );
}

export function NeedsUpdateLabel() {
  return (
    <span className="inline-flex items-center gap-1 text-[14px] font-semibold leading-[20px] text-[#8A5300] whitespace-nowrap">
      <Clock className="h-4 w-4 stroke-[2]" aria-hidden="true" />
      NEEDS UPDATE
    </span>
  );
}

export function CriticalBadge({ label = "CRITICAL OVERRIDE" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#B42318] px-2.5 py-0.5 text-[14px] font-semibold leading-[20px] text-white whitespace-nowrap">
      <AlertTriangle className="h-3.5 w-3.5 stroke-[2.2]" aria-hidden="true" />
      {label}
    </span>
  );
}

export function Banner({
  tone,
  title,
  children,
  action,
}: {
  tone: "info" | "warning" | "critical";
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const styles =
    tone === "critical"
      ? "border-[#B42318] bg-[#FEF3F2] text-[#1F2933]"
      : tone === "warning"
        ? "border-[#8A5300] bg-[#FFFBEB] text-[#1F2933]"
        : "border-[#1D4E89] bg-[#EEF4FB] text-[#1F2933]";

  const Icon =
    tone === "critical"
      ? XCircle
      : tone === "warning"
        ? AlertTriangle
        : Info;

  const iconColor =
    tone === "critical"
      ? "text-[#B42318]"
      : tone === "warning"
        ? "text-[#8A5300]"
        : "text-[#1D4E89]";

  return (
    <div
      role={tone === "critical" ? "alert" : "status"}
      className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border-2 px-4 py-3 text-[16px] leading-[24px] ${styles}`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} aria-hidden="true" />
        <div className="min-w-0">
          {title ? <p className="font-semibold">{title}</p> : null}
          <div>{children}</div>
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-lg border border-[#D1D5DB] bg-white ${className}`}
    >
      {children}
    </div>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "destructive";
  size?: "desktop" | "crew";
};

export function Button({
  variant = "primary",
  size = "desktop",
  className = "",
  type = "button",
  disabled,
  ...props
}: ButtonProps) {
  const height = size === "crew" ? "min-h-[48px] px-5" : "min-h-[40px] px-4";
  const base =
    "inline-flex items-center justify-center gap-2 rounded-lg text-[16px] font-semibold leading-[24px] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap";

  const colors =
    variant === "primary"
      ? "bg-[#1D4E89] text-white border border-[#1D4E89] hover:bg-[#163B68]"
      : variant === "destructive"
        ? "bg-[#B42318] text-white border border-[#B42318] hover:bg-[#911B13]"
        : "bg-white text-[#1F2933] border border-[#6B7280] hover:bg-[#F5F7FA]";

  return (
    <button
      type={type}
      disabled={disabled}
      className={`${height} ${base} ${colors} ${className}`}
      {...props}
    />
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-[#D1D5DB] bg-white p-6 text-center">
      <p className="text-[18px] font-semibold text-[#1F2933]">{title}</p>
      <p className="mt-1 text-[16px] text-[#4B5563]">{description}</p>
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function SkeletonBlock({ className = "h-12 w-full" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-lg bg-[#E5E9F0] ${className}`}
    />
  );
}

export function Toast({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-lg border-2 border-[#1D4E89] bg-white px-4 py-3 text-[16px] font-semibold text-[#1F2933]"
    >
      <span>{message}</span>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="rounded border border-[#6B7280] px-2 py-0.5 text-[14px] text-[#1F2933] hover:bg-[#F5F7FA]"
        >
          Close
        </button>
      ) : null}
    </div>
  );
}
