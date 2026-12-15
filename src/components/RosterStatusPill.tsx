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
      "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered-border)]",
    dotClass: "bg-[var(--status-covered)]",
  },
  WO: {
    label: "Week off",
    description: "Scheduled weekly rest day.",
    Icon: Moon,
    pillClass:
      "bg-[var(--priority-low-bg)] text-[var(--priority-low-text)] border-[var(--priority-low-border)]",
    dotClass: "bg-[var(--text-muted)]",
  },
  L: {
    label: "Leave",
    description: "Away on approved planned, sick, or emergency leave.",
    Icon: Plane,
    pillClass:
      "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-[var(--status-risk-border)]",
    dotClass: "bg-[var(--status-risk)]",
  },
  H: {
    label: "Holiday",
    description: "Public holiday rest day.",
    Icon: Star,
    pillClass:
      "bg-[var(--priority-normal-bg)] text-[var(--priority-normal-text)] border-[var(--priority-normal-border)]",
    dotClass: "bg-[var(--priority-normal-text)]",
  },
  CO: {
    label: "Comp-off",
    description: "Compensatory day earned for extra holiday coverage.",
    Icon: ArrowLeftRight,
    pillClass:
      "bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border-[var(--border-subtle)]",
    dotClass: "bg-[var(--priority-normal-text)]",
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
            className="h-1.5 w-1.5 rounded-full bg-[var(--text-primary)]"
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
          className="h-1.5 w-1.5 rounded-full bg-[var(--text-primary)]"
          title="Manually edited"
        />
      )}
    </span>
  );
}

/**
 * Compact "Key" popover button replacing full-width status code legends.
 */
export function RosterKeyPopover({ darkTrigger = false }: { darkTrigger?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
          darkTrigger
            ? "border-[var(--border-dark)] bg-white/10 text-[var(--text-on-dark)] hover:bg-white/20"
            : "border-[var(--border-subtle)] bg-[var(--bg-card-solid)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
        }`}
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Key</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Schedule status key"
          className="absolute right-0 mt-2 w-72 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-4 shadow-xl text-[var(--text-primary)] z-50 space-y-2.5"
        >
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Schedule status key
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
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
                  <p className="font-semibold text-[var(--text-primary)]">{m.label}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {m.description}
                  </p>
                </div>
              </div>
            );
          })}
          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
            <span className="h-2 w-2 rounded-full bg-[var(--text-primary)] shrink-0" />
            <span>Dark dot marks a manual change saved by a manager.</span>
          </div>
        </div>
      )}
    </div>
  );
}
