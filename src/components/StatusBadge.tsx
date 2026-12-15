import { CheckCircle2, AlertTriangle, XCircle, Info } from "lucide-react";

export type StatusKind = "covered" | "at_risk" | "gap" | "info";

const STYLES: Record<
  StatusKind,
  { wrapper: string; Icon: typeof CheckCircle2; defaultLabel: string }
> = {
  covered: {
    wrapper: "bg-[#55D99A]/20 text-[#065F46] border-[#55D99A]/50",
    Icon: CheckCircle2,
    defaultLabel: "Covered",
  },
  at_risk: {
    wrapper: "bg-amber-50 text-amber-800 border-amber-200",
    Icon: AlertTriangle,
    defaultLabel: "At Risk",
  },
  gap: {
    wrapper: "bg-red-50 text-red-700 border-red-200",
    Icon: XCircle,
    defaultLabel: "Gap",
  },
  info: {
    wrapper: "bg-[#F5F6F5] text-slate-700 border-[#E9EBEA]",
    Icon: Info,
    defaultLabel: "Info",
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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.wrapper} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}
