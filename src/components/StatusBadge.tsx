import { CheckCircle2, AlertTriangle, XCircle, Info } from "lucide-react";

export type StatusKind = "covered" | "at_risk" | "gap" | "info";

const STYLES: Record<
  StatusKind,
  { wrapper: string; Icon: typeof CheckCircle2; defaultLabel: string }
> = {
  covered: {
    wrapper:
      "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-emerald-200",
    Icon: CheckCircle2,
    defaultLabel: "Covered",
  },
  at_risk: {
    wrapper:
      "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-amber-200",
    Icon: AlertTriangle,
    defaultLabel: "At risk",
  },
  gap: {
    wrapper:
      "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)] border-red-200",
    Icon: XCircle,
    defaultLabel: "Gap",
  },
  info: {
    wrapper:
      "bg-[var(--accent-lavender-soft)] text-[var(--accent-lavender-text)] border-[var(--accent-lavender)]/40",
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
