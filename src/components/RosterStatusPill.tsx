"use client";

import React, { useState } from "react";
import {
  Briefcase,
  Moon,
  Plane,
  Star,
  ArrowLeftRight,
  HelpCircle,
} from "lucide-react";

export type RosterCode = "W" | "WO" | "L" | "H" | "CO";

export const ROSTER_STATUS_META: Record<
  RosterCode,
  {
    label: string;
    description: string;
    Icon: typeof Briefcase;
    pillClass: string;
    dotClass: string;
  }
> = {
  W: {
    label: "Working",
    description: "Scheduled to cover assigned brands on this day.",
    Icon: Briefcase,
    pillClass:
      "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-emerald-200",
    dotClass: "bg-[var(--status-covered)]",
  },
  WO: {
    label: "Week off",
    description: "Scheduled weekly rest day.",
    Icon: Moon,
    pillClass: "bg-zinc-100 text-zinc-700 border-zinc-200",
    dotClass: "bg-zinc-400",
  },
  L: {
    label: "Leave",
    description: "Away on approved planned, sick, or emergency leave.",
    Icon: Plane,
    pillClass:
      "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-amber-200",
    dotClass: "bg-[var(--status-risk)]",
  },
  H: {
    label: "Holiday",
    description: "Public holiday rest day.",
    Icon: Star,
    pillClass:
      "bg-[var(--accent-lavender-soft)] text-[var(--accent-lavender-text)] border-[var(--accent-lavender)]/40",
    dotClass: "bg-[var(--accent-lavender)]",
  },
  CO: {
    label: "Comp-off",
    description: "Compensatory day earned for extra holiday coverage.",
    Icon: ArrowLeftRight,
    pillClass: "bg-sky-50 text-sky-800 border-sky-200",
    dotClass: "bg-sky-500",
  },
};

export function RosterStatusPill({
  code,
  tooltip,
  compact = false,
  hasManualEdit = false,
}: {
  code: RosterCode;
  tooltip?: string;
  compact?: boolean;
  hasManualEdit?: boolean;
}) {
  const meta = ROSTER_STATUS_META[code];
  const Icon = meta.Icon;
  const fullTooltip = tooltip ?? `${meta.label} — ${meta.description}`;

  if (compact) {
    return (
      <span
        title={fullTooltip}
        aria-label={fullTooltip}
        className={`relative inline-flex items-center justify-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.pillClass}`}
      >
        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="sr-only">{meta.label}</span>
        {hasManualEdit && (
          <span
            className="h-1.5 w-1.5 rounded-full bg-[var(--accent-lavender)]"
            aria-label="Manually edited"
          />
        )}
      </span>
    );
  }

  return (
    <span
      title={fullTooltip}
      aria-label={fullTooltip}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.pillClass}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
      {hasManualEdit && (
        <span
          className="h-1.5 w-1.5 rounded-full bg-[var(--accent-lavender)]"
          title="Manually edited"
        />
      )}
    </span>
  );
}

/**
 * Compact "Key" popover button replacing childish full-width status code legends.
 */
export function RosterKeyPopover({ darkTrigger = false }: { darkTrigger?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
          darkTrigger
            ? "border-white/20 bg-white/10 text-white hover:bg-white/20"
            : "border-[var(--border-subtle)] bg-white text-zinc-700 hover:bg-zinc-50"
        }`}
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Key</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Schedule status key"
          className="absolute right-0 mt-2 w-72 rounded-2xl border border-[var(--border-subtle)] bg-white p-4 shadow-xl text-[var(--text-primary)] z-50 space-y-2.5"
        >
          <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border-subtle)]">
            <p className="text-xs font-bold text-zinc-900">Schedule status key</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
            >
              Close
            </button>
          </div>
          {(Object.keys(ROSTER_STATUS_META) as RosterCode[]).map((code) => {
            const m = ROSTER_STATUS_META[code];
            return (
              <div key={code} className="flex items-start gap-2.5 text-xs">
                <RosterStatusPill code={code} compact />
                <div>
                  <p className="font-semibold text-zinc-900">{m.label}</p>
                  <p className="text-[11px] text-zinc-500">{m.description}</p>
                </div>
              </div>
            );
          })}
          <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center gap-2 text-[11px] text-zinc-500">
            <span className="h-2 w-2 rounded-full bg-[var(--accent-lavender)] shrink-0" />
            <span>Lavender dot marks a manual change saved by a manager.</span>
          </div>
        </div>
      )}
    </div>
  );
}
