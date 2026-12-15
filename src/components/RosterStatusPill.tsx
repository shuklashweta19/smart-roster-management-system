"use client";

import React, { useState } from "react";
import {
  Briefcase,
  Moon,
  Plane,
  Star,
  ArrowLeftRight,
  AlertCircle,
  AlertTriangle,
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
    gridExceptionClass: string;
    dotClass: string;
  }
> = {
  W: {
    label: "Working",
    description: "Scheduled to cover assigned brands on this day.",
    Icon: Briefcase,
    pillClass:
      "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered-border)]",
    gridExceptionClass:
      "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered-border)]",
    dotClass: "bg-[var(--status-covered)]",
  },
  WO: {
    label: "Day off",
    description: "Scheduled weekly rest day.",
    Icon: Moon,
    pillClass:
      "bg-[var(--priority-low-bg)] text-[var(--priority-low-text)] border-[var(--priority-low-border)]",
    gridExceptionClass:
      "bg-[var(--priority-low-bg)] text-[var(--priority-low-text)] border-[var(--priority-low-border)]",
    dotClass: "bg-[var(--priority-low-text)]",
  },
  L: {
    label: "Leave",
    description: "Away on approved planned, sick, or emergency leave.",
    Icon: Plane,
    pillClass:
      "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-[var(--status-risk-border)]",
    gridExceptionClass:
      "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-[var(--status-risk-border)]",
    dotClass: "bg-[var(--status-risk)]",
  },
  H: {
    label: "Holiday",
    description: "Public holiday rest day.",
    Icon: Star,
    pillClass:
      "bg-[var(--priority-normal-bg)] text-[var(--priority-normal-text)] border-[var(--priority-normal-border)]",
    gridExceptionClass:
      "bg-[var(--priority-normal-bg)] text-[var(--priority-normal-text)] border-[var(--priority-normal-border)]",
    dotClass: "bg-[var(--priority-normal-text)]",
  },
  CO: {
    label: "Comp-off",
    description: "Compensatory day earned for extra holiday coverage.",
    Icon: ArrowLeftRight,
    pillClass:
      "bg-[var(--bg-slate-panel)]/35 text-[var(--text-primary)] border-[var(--bg-slate-panel)]",
    gridExceptionClass:
      "bg-[var(--bg-slate-panel)]/35 text-[var(--text-primary)] border-[var(--bg-slate-panel)]",
    dotClass: "bg-[var(--bg-slate-panel)]",
  },
};

export function RosterStatusPill({
  code,
  tooltip,
  compact = false,
  variant = "badge",
  hasGap = false,
  hasRuleIssue = false,
  hasManualEdit = false,
}: {
  code: RosterCode;
  tooltip?: string;
  compact?: boolean;
  variant?: "badge" | "grid";
  hasGap?: boolean;
  hasRuleIssue?: boolean;
  hasManualEdit?: boolean;
}) {
  const meta = ROSTER_STATUS_META[code];
  const Icon = hasGap ? AlertCircle : hasRuleIssue ? AlertTriangle : meta.Icon;
  const fullTooltip = tooltip ?? `${meta.label} — ${meta.description}`;

  if (hasGap) {
    return (
      <span
        title={fullTooltip}
        aria-label={fullTooltip}
        className="inline-flex min-h-[30px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[var(--status-gap-border)] bg-[var(--status-gap-bg)] px-2.5 py-1 text-xs font-bold text-[var(--status-gap-text)]"
      >
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Gap</span>
        {hasManualEdit && (
          <span
            className="h-1.5 w-1.5 rounded-full bg-[var(--status-gap-text)]"
            aria-label="Manually edited"
          />
        )}
      </span>
    );
  }

  if (hasRuleIssue) {
    return (
      <span
        title={fullTooltip}
        aria-label={fullTooltip}
        className="inline-flex min-h-[30px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] px-2.5 py-1 text-xs font-bold text-[var(--status-risk-text)]"
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Rule issue</span>
        {hasManualEdit && (
          <span
            className="h-1.5 w-1.5 rounded-full bg-[var(--status-risk-text)]"
            aria-label="Manually edited"
          />
        )}
      </span>
    );
  }

  if (variant === "grid") {
    if (code === "W") {
      return (
        <span
          title={fullTooltip}
          aria-label={fullTooltip}
          className={`relative inline-flex h-[30px] w-9 items-center justify-center rounded-xl border transition-colors ${meta.gridExceptionClass}`}
        >
          <Briefcase className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="sr-only">Working</span>
          {hasManualEdit && (
            <span
              className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[var(--status-covered-text)]"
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
        className={`inline-flex min-h-[30px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-2.5 py-1 text-xs font-semibold transition-colors ${meta.gridExceptionClass}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{meta.label}</span>
        {hasManualEdit && (
          <span
            className="h-1.5 w-1.5 rounded-full bg-[var(--text-primary)]"
            aria-label="Manually edited"
          />
        )}
      </span>
    );
  }

  if (compact) {
    return (
      <span
        title={fullTooltip}
        aria-label={fullTooltip}
        className={`relative inline-flex items-center justify-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${meta.pillClass}`}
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
                  <p className="text-xs text-[var(--text-muted)]">
                    {m.description}
                  </p>
                </div>
              </div>
            );
          })}
          <div className="flex items-start gap-2.5 text-xs">
            <RosterStatusPill code="W" hasGap />
            <div>
              <p className="font-semibold text-[var(--text-primary)]">Gap</p>
              <p className="text-xs text-[var(--text-muted)]">
                Nobody covers a required process on this day — click to fix.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 text-xs">
            <RosterStatusPill code="W" hasRuleIssue />
            <div>
              <p className="font-semibold text-[var(--text-primary)]">Rule issue</p>
              <p className="text-xs text-[var(--text-muted)]">
                Rule warning such as missing weekly off or over workload limit.
              </p>
            </div>
          </div>
          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="h-2 w-2 rounded-full bg-[var(--text-primary)] shrink-0" />
            <span>Dark dot marks a manual change saved by a manager.</span>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Clean inline colour legend for the Manager Roster Calendar.
 * Strictly reuses existing CSS theme variables from globals.css.
 */
export function RosterGridLegend({ mode }: { mode: "people" | "coverage" }) {
  if (mode === "coverage") {
    return (
      <div
        aria-label="Coverage status legend"
        className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2.5 border-t border-[var(--border-subtle)] text-xs"
      >
        <span className="font-semibold text-[var(--text-muted)]">Legend:</span>
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-covered-text)]">
          <span className="h-3 w-3 rounded border border-[var(--status-covered-border)] bg-[var(--status-covered-bg)]" />
          Safe (Covered &amp; backed up)
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-risk-text)]">
          <span className="h-3 w-3 rounded border border-[var(--status-risk-border)] bg-[var(--status-risk-bg)]" />
          Risky (No backup)
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-gap-text)]">
          <span className="h-3 w-3 rounded border border-[var(--status-gap-border)] bg-[var(--status-gap-bg)]" />
          Blocked (Gap)
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--priority-low-text)]">
          <span className="h-3 w-3 rounded border border-[var(--priority-low-border)] bg-[var(--priority-low-bg)]" />
          Closed / Off
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
          <span className="h-3 w-3 rounded border border-[var(--accent-primary)] bg-[var(--accent-primary)]/25" />
          Today
        </span>
      </div>
    );
  }

  return (
    <div
      aria-label="Roster status legend"
      className="flex flex-wrap items-center gap-x-3.5 gap-y-2 pt-2.5 border-t border-[var(--border-subtle)] text-xs"
    >
      <span className="font-semibold text-[var(--text-muted)]">Legend:</span>
      {(
        [
          { code: "W" as RosterCode, text: "Working" },
          { code: "WO" as RosterCode, text: "Weekly off (WO)" },
          { code: "L" as RosterCode, text: "Leave (L)" },
          { code: "H" as RosterCode, text: "Holiday (H)" },
          { code: "CO" as RosterCode, text: "Comp-off (CO)" },
        ] as const
      ).map(({ code, text }) => {
        const meta = ROSTER_STATUS_META[code];
        const Icon = meta.Icon;
        return (
          <span
            key={code}
            className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]"
          >
            <span
              className={`inline-flex h-5 w-5 items-center justify-center rounded-md border ${meta.pillClass}`}
            >
              <Icon className="h-3 w-3" aria-hidden="true" />
            </span>
            {text}
          </span>
        );
      })}
      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-risk-text)]">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-[var(--status-risk-border)] bg-[var(--status-risk-bg)]">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        </span>
        Risky / Rule issue
      </span>
      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-gap-text)]">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-[var(--status-gap-border)] bg-[var(--status-gap-bg)]">
          <AlertCircle className="h-3 w-3" aria-hidden="true" />
        </span>
        Blocked / Gap
      </span>
      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
        <span className="h-4 w-4 rounded-md border border-[var(--accent-primary)] bg-[var(--accent-primary)]/25" />
        Today
      </span>
    </div>
  );
}
