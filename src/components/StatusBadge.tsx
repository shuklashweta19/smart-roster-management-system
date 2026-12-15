import { CheckCircle2, AlertTriangle, AlertCircle, Info } from "lucide-react";

export type StatusKind = "covered" | "at_risk" | "gap" | "info";

const STYLES: Record<
  StatusKind,
  { wrapper: string; Icon: typeof CheckCircle2; defaultLabel: string }
> = {
  covered: {
    wrapper:
      "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered-border)]",
    Icon: CheckCircle2,
    defaultLabel: "Covered",
  },
  at_risk: {
    wrapper:
      "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-[var(--status-risk-border)]",
    Icon: AlertTriangle,
    defaultLabel: "At risk",
  },
  gap: {
    wrapper:
      "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)] border-[var(--status-gap-border)]",
    Icon: AlertCircle,
    defaultLabel: "Gap",
  },
  info: {
    wrapper:
      "bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border-[var(--border-subtle)]",
    Icon: Info,
    defaultLabel: "Note",
  },
};

export function StatusBadge({
  status,
  label,
  className = "",
}: {
  status: StatusKind;
  label?: string;
  className?: string;
}) {
  const cfg = STYLES[status];
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${cfg.wrapper} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}
