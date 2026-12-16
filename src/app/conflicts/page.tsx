"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Play,
  RefreshCw,
  AlertTriangle,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  Info,
  Layers,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { PillTabs } from "@/components/PillTabs";
import { HandoverCard, HandoverBrandData } from "@/components/HandoverCard";
import { CollapsibleSection, PanelSummaryRow } from "@/components/SidePanel";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { formatDateISO } from "@/lib/validators";
import { formatHumanText } from "@/lib/humanText";
import {
  fetchJsonCached,
  getCached,
  invalidateCacheDomains,
} from "@/lib/clientCache";

interface ConflictItem {
  id?: string;
  date: string;
  conflictType: string;
  severity: "GAP" | "AT_RISK" | "INFO";
  brandProcessId?: string | null;
  employeeId?: string | null;
  title: string;
  explanation: string;
  brandProcess?: {
    id: string;
    brand: { name: string };
    process: { code: string; name: string };
  } | null;
  employee?: { id: string; name: string } | null;
}

interface RosterSummary {
  exists: boolean;
  monthKey?: string;
  roster?: {
    id: string;
    monthKey: string;
    status: "DRAFT" | "PUBLISHED";
    generatedAt: string | null;
    conflicts: ConflictItem[];
  };
}

interface SuggestionItem {
  employeeId: string;
  employeeName: string;
  score: number;
  currentLoad: number;
  projectedLoad: number;
  dailyWorkloadLimit: number;
  currentStatus: string;
  requiresWoSwap: boolean;
  reasons: string[];
}

interface BandwidthCandidate {
  id: string;
  name: string;
  isActive: boolean;
  onApprovedLeave: boolean;
  activeWorkload: number;
  dailyWorkloadLimit: number;
  remainingBandwidth: number;
  availablePercent: number;
  isFreeToAssign: boolean;
  backupCount: number;
  skills: Array<{ processId: string }>;
}

interface BrandProcessMeta {
  id: string;
  processId: string;
  assignments: Array<{ employeeId: string }>;
}

function humanConflictLabel(type: string) {
  switch (type) {
    case "NO_ONE_AVAILABLE":
      return "Gap";
    case "UNDERSTAFFED":
      return "Gap";
    case "EXCESS_WORKLOAD":
    case "LEAVE_CLASH":
    case "WEEKLY_OFF_VIOLATION":
      return "Rule issue";
    case "PREFERENCE_BROKEN":
      return "Scheduled on preferred day off";
    case "NO_BACKUP_RISK":
      return "Only one person trained";
    default:
      return "Rule issue";
  }
}

function isCoverageGapType(type: string) {
  return type === "NO_ONE_AVAILABLE" || type === "UNDERSTAFFED";
}

function isRuleWarningType(type: string) {
  return (
    type === "WEEKLY_OFF_VIOLATION" ||
    type === "EXCESS_WORKLOAD" ||
    type === "LEAVE_CLASH"
  );
}

interface GroupedBrandRisk {
  brandName: string;
  items: Array<{ key: string; item: ConflictItem }>;
}

function getConflictKey(item: ConflictItem, idx: number): string {
  return (
    item.id ??
    `${item.conflictType}-${item.brandProcessId ?? item.employeeId ?? item.title}-${item.date}-${idx}`
  );
}

function formatBrandRiskSummary(brandName: string, count: number): string {
  if (count >= 4) {
    return `${brandName}: no backup on all ${count} processes`;
  }
  if (count === 1) {
    return `${brandName}: no backup on 1 process`;
  }
  return `${brandName}: no backup on ${count} processes`;
}

export default function ConflictsPage() {
  const { viewMode, selectedEmployeeId, selectedMonth } = useViewMode();
  const [monthKey, setMonthKey] = useState(selectedMonth || "2026-12");
  const [data, setData] = useState<RosterSummary | null>(
    () => getCached<RosterSummary>(`rosterSummary:${monthKey}`) ?? null
  );
  const [loading, setLoading] = useState(
    () => !getCached<RosterSummary>(`rosterSummary:${monthKey}`)
  );
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<"ALL" | "GAP" | "AT_RISK" | "INFO">(
    "ALL"
  );
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [expandedBrands, setExpandedBrands] = useState<Record<string, boolean>>({});

  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [bandwidthList, setBandwidthList] = useState<BandwidthCandidate[]>(
    () => getCached<{ employees?: BandwidthCandidate[] }>("bandwidth:today")?.employees ?? []
  );
  const [activeBpMeta, setActiveBpMeta] = useState<BrandProcessMeta | null>(null);
  const [handover, setHandover] = useState<HandoverBrandData | null>(null);
  const [loadingCover, setLoadingCover] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [assigningBackupId, setAssigningBackupId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedKey(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedKey]);

  const loadRosterSummary = useCallback(
    async (targetMonth: string, forceRefresh = false) => {
      setError(null);
      const cachedSummary = !forceRefresh
        ? getCached<RosterSummary>(`rosterSummary:${targetMonth}`)
        : undefined;
      if (cachedSummary) {
        setData(cachedSummary);
        setLoading(false);
      } else {
        setLoading(true);
      }
      try {
        const [json, bwJson] = await Promise.all([
          fetchJsonCached<RosterSummary>(
            `/api/roster?month=${encodeURIComponent(targetMonth)}`,
            {
              key: `rosterSummary:${targetMonth}`,
              staleAfterMs: 120_000,
              forceRefresh,
              onBackgroundUpdate: (updated) => setData(updated),
            }
          ),
          viewMode === "MANAGER"
            ? fetchJsonCached<{ employees?: BandwidthCandidate[] }>("/api/bandwidth", {
                key: "bandwidth:today",
                staleAfterMs: 120_000,
                forceRefresh,
                onBackgroundUpdate: (updated) => {
                  if (updated?.employees) setBandwidthList(updated.employees);
                },
              }).catch(() => null)
            : Promise.resolve(null),
        ]);
        setData(json);
        if (bwJson?.employees) {
          setBandwidthList(bwJson.employees);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load items.");
      } finally {
        setLoading(false);
      }
    },
    [viewMode]
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadRosterSummary(monthKey, false);
    });
    return () => {
      active = false;
    };
  }, [monthKey, loadRosterSummary]);

  const rawConflicts = data?.roster?.conflicts ?? [];
  const scopedConflicts =
    viewMode === "EMPLOYEE" && selectedEmployeeId
      ? rawConflicts.filter((c) => c.employee?.id === selectedEmployeeId)
      : rawConflicts;

  const keyedConflicts = scopedConflicts.map((item, idx) => ({
    key: getConflictKey(item, idx),
    item,
  }));

  const datedGaps = keyedConflicts
    .filter(({ item }) => isCoverageGapType(item.conflictType))
    .sort((a, b) => formatDateISO(a.item.date).localeCompare(formatDateISO(b.item.date)));

  const ruleWarnings = keyedConflicts
    .filter(({ item }) => isRuleWarningType(item.conflictType))
    .sort((a, b) => formatDateISO(a.item.date).localeCompare(formatDateISO(b.item.date)));

  const standingRiskRaw = keyedConflicts.filter(
    ({ item }) => item.severity === "AT_RISK" && item.conflictType === "NO_BACKUP_RISK"
  );
  const otherAtRisk = keyedConflicts.filter(
    ({ item }) =>
      item.severity === "AT_RISK" &&
      item.conflictType !== "NO_BACKUP_RISK" &&
      !isRuleWarningType(item.conflictType)
  );
  const infoNotes = keyedConflicts.filter(({ item }) => item.severity === "INFO");

  const brandRiskMap = new Map<string, GroupedBrandRisk>();
  for (const entry of standingRiskRaw) {
    const brandName = entry.item.brandProcess?.brand.name ?? entry.item.title;
    const existing = brandRiskMap.get(brandName);
    if (existing) {
      existing.items.push(entry);
    } else {
      brandRiskMap.set(brandName, { brandName, items: [entry] });
    }
  }
  const brandRiskGroups = Array.from(brandRiskMap.values()).sort((a, b) =>
    a.brandName.localeCompare(b.brandName)
  );

  const visibleDatedGaps =
    severityFilter === "ALL" || severityFilter === "GAP" ? datedGaps : [];
  const visibleBrandGroups =
    severityFilter === "ALL" || severityFilter === "AT_RISK" ? brandRiskGroups : [];
  const visibleOtherAtRisk =
    severityFilter === "ALL" || severityFilter === "AT_RISK" ? otherAtRisk : [];
  const visibleRuleWarnings =
    severityFilter === "ALL" ? ruleWarnings : [];
  const visibleInfoNotes =
    severityFilter === "ALL" || severityFilter === "INFO" ? infoNotes : [];

  const selectableEntries = [
    ...visibleDatedGaps,
    ...visibleBrandGroups.flatMap((g) => g.items),
    ...visibleOtherAtRisk,
    ...visibleRuleWarnings,
    ...visibleInfoNotes,
  ];
  const activeEntry =
    selectableEntries.find((entry) => entry.key === selectedKey) ??
    selectableEntries[0] ??
    null;
  const activeItem = activeEntry?.item ?? null;

  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.resolve();
      if (!active) return;
      if (!activeItem) {
        setSuggestions([]);
        setHandover(null);
        setActiveBpMeta(null);
        return;
      }
      const bpId = activeItem.brandProcessId ?? activeItem.brandProcess?.id;
      if (!bpId) {
        setSuggestions([]);
        setHandover(null);
        setActiveBpMeta(null);
        return;
      }
      const dateStr = formatDateISO(activeItem.date);
      const sugKey = `suggestions:${monthKey}:${bpId}:${dateStr}`;
      type SugResponse = {
        candidates?: SuggestionItem[];
        brandProcess?: {
          id?: string;
          processId?: string;
          assignedEmployeeIds?: string[];
          handover?: {
            brandId: string;
            brandName: string;
            contactName: string | null;
            contactChannel: string | null;
            handoverTasks: string | null;
            pendingItems: string | null;
            notes: string | null;
          };
        };
      };
      const applySuggestionJson = (json: SugResponse) => {
        setSuggestions(json.candidates ?? []);
        const bpInfo = json.brandProcess;
        if (bpInfo?.processId) {
          setActiveBpMeta({
            id: bpInfo.id ?? bpId,
            processId: bpInfo.processId,
            assignments: (bpInfo.assignedEmployeeIds ?? []).map((employeeId) => ({
              employeeId,
            })),
          });
        } else {
          setActiveBpMeta(null);
        }
        const h = bpInfo?.handover;
        setHandover(
          h
            ? {
                id: h.brandId,
                name: h.brandName,
                contactName: h.contactName,
                contactChannel: h.contactChannel,
                handoverTasks: h.handoverTasks,
                pendingItems: h.pendingItems,
                notes: h.notes,
              }
            : null
        );
      };

      const cachedSug = getCached<SugResponse>(sugKey);
      if (cachedSug) {
        applySuggestionJson(cachedSug);
        setLoadingCover(false);
      } else {
        setLoadingCover(true);
      }

      try {
        const json = await fetchJsonCached<SugResponse>(
          `/api/roster/suggestions?month=${encodeURIComponent(
            monthKey
          )}&brandProcessId=${encodeURIComponent(bpId)}&date=${encodeURIComponent(dateStr)}`,
          {
            key: sugKey,
            staleAfterMs: 120_000,
            onBackgroundUpdate: (updated) => {
              if (active) applySuggestionJson(updated);
            },
          }
        );
        if (!active) return;
        applySuggestionJson(json);
      } finally {
        if (active) setLoadingCover(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeItem, monthKey]);

  const handleGenerate = async () => {
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const [yStr, mStr] = monthKey.split("-");
      const res = await fetch("/api/roster/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: viewMode === "MANAGER" ? "Manager" : "Employee",
          year: Number(yStr),
          month: Number(mStr),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not build schedule.");
      const list: ConflictItem[] = Array.isArray(json.conflicts) ? json.conflicts : [];
      const genGaps = list.filter((c) => isCoverageGapType(c.conflictType)).length;
      const genRules = list.filter((c) => isRuleWarningType(c.conflictType)).length;
      const genBackupBrands = new Set(
        list
          .filter((c) => c.severity === "AT_RISK" && c.conflictType === "NO_BACKUP_RISK")
          .map(
            (c) =>
              c.brandProcess?.brand.name ??
              c.title.replace(/^No backup:\s*/i, "").replace(/\s*\([^)]+\)$/, "")
          )
      ).size;
      const genToFix = genGaps + genRules + genBackupBrands;
      const genNotes = list.filter((c) => c.severity === "INFO").length;
      setNotice(
        genToFix > 0 || genNotes > 0
          ? `Schedule ready. ${genToFix} to fix${
              genNotes > 0 ? ` and ${genNotes} ${genNotes === 1 ? "note" : "notes"}` : ""
            }.`
          : "Schedule ready. Everything is covered."
      );
      invalidateCacheDomains([
        "roster",
        "overview",
        "insights",
        "history",
        "leaveCalendar",
        "suggestions",
        "bandwidth",
        "brands",
      ]);
      await loadRosterSummary(monthKey, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build schedule.");
    } finally {
      setRunning(false);
    }
  };

  const handleRevalidate = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/roster/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthKey }),
      });
      if (!res.ok) throw new Error("Check failed.");
      invalidateCacheDomains([
        "roster",
        "overview",
        "insights",
        "history",
        "suggestions",
      ]);
      await loadRosterSummary(monthKey, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check failed.");
    } finally {
      setRunning(false);
    }
  };

  const applyCover = async (replacementEmployeeId: string) => {
    if (!activeItem) return;
    const bpId = activeItem.brandProcessId ?? activeItem.brandProcess?.id;
    if (!bpId) return;
    setApplyingId(replacementEmployeeId);
    setError(null);
    try {
      const removeEmpId =
        activeItem.conflictType === "LEAVE_CLASH"
          ? activeItem.employeeId ?? null
          : null;
      const res = await fetch("/api/roster/replace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: "Manager",
          actorName: "Operations Manager",
          monthKey,
          brandProcessId: bpId,
          date: formatDateISO(activeItem.date),
          replacementEmployeeId,
          removeEmployeeId: removeEmpId,
          reason: `Assigned cover for ${humanConflictLabel(activeItem.conflictType)}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not assign cover.");
      setNotice("Cover assigned and schedule updated.");
      invalidateCacheDomains([
        "roster",
        "overview",
        "insights",
        "history",
        "leaveCalendar",
        "suggestions",
        "bandwidth",
      ]);
      await loadRosterSummary(monthKey, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign cover.");
    } finally {
      setApplyingId(null);
    }
  };

  const assignStandingBackup = async (employeeId: string) => {
    if (!activeItem) return;
    const bpId = activeItem.brandProcessId ?? activeItem.brandProcess?.id;
    if (!bpId) return;
    setAssigningBackupId(employeeId);
    setError(null);
    try {
      const res = await fetch("/api/bandwidth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandProcessId: bpId,
          employeeId,
          assignmentType: "BACKUP",
          actorRole: "Manager",
          actorName: "Operations Manager",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not add backup person.");

      await fetch("/api/roster/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthKey }),
      });

      setNotice("Backup person assigned and schedule re-checked.");
      invalidateCacheDomains([
        "roster",
        "overview",
        "insights",
        "history",
        "suggestions",
        "bandwidth",
        "brands",
        "employees",
      ]);
      await loadRosterSummary(monthKey, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add backup person.");
    } finally {
      setAssigningBackupId(null);
    }
  };

  const gapCount = datedGaps.length;
  const riskCount = brandRiskGroups.length + otherAtRisk.length;
  const toFixCount = gapCount + ruleWarnings.length + riskCount;
  const infoCount = infoNotes.length;
  const totalVisibleRows =
    visibleDatedGaps.length +
    visibleBrandGroups.length +
    visibleOtherAtRisk.length +
    visibleRuleWarnings.length +
    visibleInfoNotes.length;

  if (viewMode === "EMPLOYEE") {
    return (
      <div className="surface-card p-8 text-center space-y-4">
        <PageHeaderConfig
          title="Needs attention"
          subtitle="Coverage troubleshooting and replacement tools are for Managers."
          helpAnchor="roster"
        />
        <AlertTriangle className="mx-auto h-8 w-8 text-[var(--status-risk)]" aria-hidden="true" />
        <p className="text-[15px] text-[var(--text-muted)]">
          Open My Schedule to view your monthly shifts and leave dates.
        </p>
        <Link
          href="/roster"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-bold text-[var(--accent-primary-text)]"
        >
          Open My Schedule
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title="Needs attention"
        subtitle="Plain-English list of days with nobody covering, thin backup or rule clashes."
        helpAnchor="needs-attention"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              aria-label="Schedule month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white"
            />
            {viewMode === "MANAGER" && (
              <>
                <button
                  type="button"
                  disabled={running}
                  onClick={handleRevalidate}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh check
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={handleGenerate}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                >
                  <Play className="h-3.5 w-3.5" />
                  Build this month&apos;s schedule
                </button>
              </>
            )}
          </div>
        }
      />

      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-[var(--status-covered-bg)] px-4 py-3 text-sm font-medium text-[var(--status-covered-text)]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-[var(--status-gap-bg)] px-4 py-3 text-sm text-[var(--status-gap-text)]">
          {error}
        </div>
      )}

      {/* Part 6: Large Obvious Pill Tabs directly under page title */}
      <PillTabs
        ariaLabel="Filter issues needing attention"
        value={severityFilter}
        onChange={(next) => {
          setSeverityFilter(next as typeof severityFilter);
          setSelectedKey(null);
        }}
        items={[
          {
            id: "ALL",
            label: "All",
            count: gapCount + riskCount + ruleWarnings.length + infoCount,
            icon: Layers,
          },
          {
            id: "GAP",
            label: "Gaps (days with nobody)",
            count: gapCount,
            icon: AlertCircle,
          },
          {
            id: "AT_RISK",
            label: "Brands without backup",
            count: riskCount,
            icon: AlertTriangle,
          },
          {
            id: "INFO",
            label: "Notes",
            count: infoCount,
            icon: Info,
          },
        ]}
      />

      {/* Split Layout: Left Dark Issue List + Right Slate-Blue Detail Panel */}
      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-muted)]">
          Checking schedule...
        </div>
      ) : !data?.exists ? (
        <div className="surface-card border-dashed p-10 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-[var(--status-risk)]" />
          <p className="mt-3 text-base font-medium text-[var(--text-main)]">
            No schedule built for {monthKey} yet
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Click <strong>Build this month&apos;s schedule</strong> above to scan for gaps.
          </p>
        </div>
      ) : totalVisibleRows === 0 ? (
        <div className="surface-card p-10 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-[var(--status-covered)]" />
          <p className="mt-3 text-base font-medium text-[var(--text-main)]">
            Nothing needs attention here
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            All filtered days are covered cleanly.
          </p>
        </div>
      ) : (
        <section className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left Dark Issue List */}
          <div className="lg:col-span-5 panel-dark p-4 space-y-4 max-h-[700px] overflow-y-auto">
            <div className="px-1 flex items-center justify-between text-xs text-[var(--text-on-dark-muted)]">
              <span>
                {severityFilter === "ALL"
                  ? `${toFixCount} to fix${infoCount > 0 ? ` · ${infoCount} ${infoCount === 1 ? "note" : "notes"}` : ""}`
                  : `${totalVisibleRows} ${totalVisibleRows === 1 ? "item" : "items"}`}
              </span>
              <span>Click one to review</span>
            </div>

            {/* 1. Dated gaps shown first */}
            {visibleDatedGaps.length > 0 && (
              <div className="space-y-2">
                <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-red-300">
                  Dated gaps ({visibleDatedGaps.length})
                </p>
                {visibleDatedGaps.map(({ key, item }) => {
                  const isSelected = activeEntry?.key === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedKey(key)}
                      className={`w-full text-left rounded-2xl border p-4 transition-all space-y-1.5 ${
                        isSelected
                          ? "border-[var(--accent-primary)] bg-white/12 ring-1 ring-[var(--accent-primary)]"
                          : "border-white/10 bg-white/5 hover:bg-white/10"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge
                          status="gap"
                          label={humanConflictLabel(item.conflictType)}
                        />
                        <span className="text-xs font-semibold text-[var(--text-on-dark-muted)]">
                          {formatDateISO(item.date)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[var(--text-on-dark)]">
                        {item.brandProcess
                          ? `${item.brandProcess.brand.name} · ${item.brandProcess.process.code}`
                          : item.employee?.name ?? item.title}
                      </p>
                      <p className="text-xs text-[var(--text-on-dark-muted)] line-clamp-2">
                        {formatHumanText(item.explanation)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 2. Standing backup risks grouped by brand (no date shown) */}
            {(visibleBrandGroups.length > 0 || visibleOtherAtRisk.length > 0) && (
              <div className="space-y-2">
                <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
                  {visibleBrandGroups.length + visibleOtherAtRisk.length}{" "}
                  {visibleBrandGroups.length + visibleOtherAtRisk.length === 1
                    ? "brand"
                    : "brands"}{" "}
                  without backup
                </p>

                {visibleBrandGroups.map((group) => {
                  const isExpanded = Boolean(expandedBrands[group.brandName]);
                  const hasSelectedChild = group.items.some(
                    (entry) => entry.key === activeEntry?.key
                  );
                  const backupHint =
                    group.items.length === 1
                      ? "Add one more trained person to 1 process."
                      : `Add one more trained person to each of the ${group.items.length} processes.`;
                  return (
                    <div
                      key={group.brandName}
                      className={`rounded-2xl border transition-all overflow-hidden ${
                        hasSelectedChild
                          ? "border-[var(--accent-primary)] bg-white/12 ring-1 ring-[var(--accent-primary)]"
                          : "border-white/10 bg-white/5"
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => {
                          setExpandedBrands((prev) => ({
                            ...prev,
                            [group.brandName]: !isExpanded,
                          }));
                          if (!hasSelectedChild && group.items[0]) {
                            setSelectedKey(group.items[0].key);
                          }
                        }}
                        className="w-full text-left p-4 hover:bg-white/10 transition-colors space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge status="at_risk" label="No backup person" />
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-on-dark-muted)]">
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                            {isExpanded ? "Hide processes" : "Show processes"}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-[var(--text-on-dark)]">
                          {formatBrandRiskSummary(group.brandName, group.items.length)}
                        </p>
                        <p className="text-xs text-[var(--text-on-dark-muted)]">
                          {backupHint}
                        </p>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-white/10 bg-black/20 p-2 space-y-1.5">
                          <p className="px-2 pt-1 text-[11px] font-semibold text-[var(--text-on-dark-muted)]">
                            {group.items.length}{" "}
                            {group.items.length === 1 ? "process" : "processes"} without backup:
                          </p>
                          {group.items.map(({ key, item }) => {
                            const isChildSelected = activeEntry?.key === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setSelectedKey(key)}
                                className={`w-full text-left rounded-xl px-3 py-2.5 text-xs transition-colors ${
                                  isChildSelected
                                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] font-semibold"
                                    : "bg-white/5 text-[var(--text-on-dark)] hover:bg-white/12"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span>
                                    {item.brandProcess?.process.name ?? item.title}
                                  </span>
                                  <span className="opacity-80">
                                    {item.brandProcess?.process.code ?? ""}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {visibleOtherAtRisk.map(({ key, item }) => {
                  const isSelected = activeEntry?.key === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedKey(key)}
                      className={`w-full text-left rounded-2xl border p-4 transition-all space-y-1.5 ${
                        isSelected
                          ? "border-[var(--accent-primary)] bg-white/12 ring-1 ring-[var(--accent-primary)]"
                          : "border-white/10 bg-white/5 hover:bg-white/10"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge
                          status="at_risk"
                          label={humanConflictLabel(item.conflictType)}
                        />
                        <span className="text-xs font-semibold text-[var(--text-on-dark-muted)]">
                          {formatDateISO(item.date)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[var(--text-on-dark)]">
                        {item.brandProcess
                          ? `${item.brandProcess.brand.name} · ${item.brandProcess.process.code}`
                          : item.employee?.name ?? item.title}
                      </p>
                      <p className="text-xs text-[var(--text-on-dark-muted)] line-clamp-2">
                        {formatHumanText(item.explanation)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 3. Rule warnings */}
            {visibleRuleWarnings.length > 0 && (
              <div className="space-y-2">
                <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
                  Rule issues ({visibleRuleWarnings.length})
                </p>
                {visibleRuleWarnings.map(({ key, item }) => {
                  const isSelected = activeEntry?.key === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedKey(key)}
                      className={`w-full text-left rounded-2xl border p-4 transition-all space-y-1.5 ${
                        isSelected
                          ? "border-[var(--accent-primary)] bg-white/12 ring-1 ring-[var(--accent-primary)]"
                          : "border-white/10 bg-white/5 hover:bg-white/10"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge status="at_risk" label="Rule issue" />
                        <span className="text-xs font-semibold text-[var(--text-on-dark-muted)]">
                          {formatDateISO(item.date)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[var(--text-on-dark)]">
                        {item.title}
                      </p>
                      <p className="text-xs text-[var(--text-on-dark-muted)] line-clamp-2">
                        {formatHumanText(item.explanation)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 4. Preference notes */}
            {visibleInfoNotes.length > 0 && (
              <div className="space-y-2">
                <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-on-dark-muted)]">
                  Notes ({visibleInfoNotes.length})
                </p>
                {visibleInfoNotes.map(({ key, item }) => {
                  const isSelected = activeEntry?.key === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedKey(key)}
                      className={`w-full text-left rounded-2xl border p-4 transition-all space-y-1.5 ${
                        isSelected
                          ? "border-[var(--accent-primary)] bg-white/12 ring-1 ring-[var(--accent-primary)]"
                          : "border-white/10 bg-white/5 hover:bg-white/10"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge
                          status="info"
                          label={humanConflictLabel(item.conflictType)}
                        />
                        <span className="text-xs font-semibold text-[var(--text-on-dark-muted)]">
                          {formatDateISO(item.date)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[var(--text-on-dark)]">
                        {item.brandProcess
                          ? `${item.brandProcess.brand.name} · ${item.brandProcess.process.code}`
                          : item.employee?.name ?? item.title}
                      </p>
                      <p className="text-xs text-[var(--text-on-dark-muted)] line-clamp-2">
                        {formatHumanText(item.explanation)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Detail Panel (Consistent Header, 3 Summary Facts, Collapsible Sections, Pinned Action) */}
          <div className="lg:col-span-7 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] shadow-lg overflow-hidden flex flex-col">
            {activeItem && (
              <>
                <header className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-6 py-4 flex items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        status={
                          isCoverageGapType(activeItem.conflictType)
                            ? "gap"
                            : isRuleWarningType(activeItem.conflictType) ||
                                activeItem.severity === "AT_RISK"
                              ? "at_risk"
                              : "info"
                        }
                        label={humanConflictLabel(activeItem.conflictType)}
                      />
                      <span className="text-xs font-semibold text-[var(--text-muted)]">
                        {activeItem.conflictType === "NO_BACKUP_RISK"
                          ? "Standing risk"
                          : formatDateISO(activeItem.date)}
                      </span>
                    </div>
                    <h2 className="text-[20px] font-bold text-[var(--text-primary)]">
                      {activeItem.brandProcess
                        ? `${activeItem.brandProcess.brand.name} (${activeItem.brandProcess.process.name})`
                        : activeItem.employee?.name ?? activeItem.title}
                    </h2>
                  </div>

                  {selectedKey && (
                    <button
                      type="button"
                      onClick={() => setSelectedKey(null)}
                      aria-label="Reset selection"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]"
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  )}
                </header>

                <div className="p-6 space-y-5 text-[15px]">
                  <PanelSummaryRow
                    facts={[
                      ...(activeItem.brandProcess
                        ? [
                            {
                              label: "Brand",
                              value: activeItem.brandProcess.brand.name,
                            },
                            {
                              label: "Process",
                              value:
                                activeItem.conflictType === "NO_BACKUP_RISK"
                                  ? activeItem.brandProcess.process.code
                                  : `${activeItem.brandProcess.process.code} · ${formatDateISO(activeItem.date)}`,
                            },
                          ]
                        : [
                            {
                              label: "Schedule month",
                              value: monthKey,
                            },
                            {
                              label: "Date",
                              value: formatDateISO(activeItem.date),
                            },
                          ]),
                      {
                        label: "Type",
                        value: humanConflictLabel(activeItem.conflictType),
                      },
                    ]}
                  />

                  <CollapsibleSection title="Overview" defaultOpen>
                    <p className="text-[15px] text-[var(--text-primary)] leading-relaxed">
                      {formatHumanText(activeItem.explanation)}
                    </p>
                  </CollapsibleSection>

                  {activeItem.conflictType === "NO_BACKUP_RISK" &&
                  (activeItem.brandProcessId || activeItem.brandProcess?.id) ? (
                    (() => {
                      const bpId = activeItem.brandProcessId ?? activeItem.brandProcess!.id;
                      const bpMeta = activeBpMeta?.id === bpId ? activeBpMeta : null;
                      const alreadyIds = new Set(
                        (bpMeta?.assignments ?? []).map((a) => a.employeeId)
                      );
                      const qualifiedAll = bpMeta
                        ? bandwidthList.filter(
                            (emp) =>
                              emp.isActive &&
                              emp.skills.some((s) => s.processId === bpMeta.processId)
                          )
                        : [];
                      const unassignedBackups = qualifiedAll.filter(
                        (emp) => !alreadyIds.has(emp.id)
                      );
                      const alreadyAssigned = qualifiedAll.filter((emp) =>
                        alreadyIds.has(emp.id)
                      );
                      const orderedCandidates = [...unassignedBackups, ...alreadyAssigned];

                      return (
                        <CollapsibleSection
                          title="Backups"
                          badge={unassignedBackups.length}
                          defaultOpen
                        >
                          <p className="text-[14px] text-[var(--text-muted)]">
                            Add one trained person as a permanent backup for this process. Backups don&apos;t add to daily working load until needed.
                          </p>

                          {orderedCandidates.length === 0 ? (
                            <p className="rounded-2xl bg-[var(--accent-soft)]/50 p-4 text-[15px] text-[var(--text-main)]">
                              No trained team members available for this process.
                            </p>
                          ) : (
                            <div className="space-y-2.5">
                              {orderedCandidates.slice(0, 8).map((emp) => {
                                const isAssigned = alreadyIds.has(emp.id);
                                const atPrimaryLimit = emp.remainingBandwidth <= 0;
                                return (
                                  <div
                                    key={emp.id}
                                    className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)]/50 p-3.5 text-xs ${
                                      isAssigned ? "opacity-75" : ""
                                    }`}
                                  >
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-semibold text-[var(--text-main)] text-[15px]">
                                          {emp.name}
                                        </span>
                                        {isAssigned ? (
                                          <span className="rounded-full bg-[var(--priority-low-bg)] border border-[var(--priority-low-border)] px-2.5 py-0.5 text-xs font-semibold text-[var(--priority-low-text)]">
                                            Already assigned
                                          </span>
                                        ) : emp.isFreeToAssign ? (
                                          <span className="rounded-full bg-[var(--status-covered-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-covered-text)]">
                                            Free to assign
                                          </span>
                                        ) : atPrimaryLimit ? (
                                          <span className="rounded-full bg-[var(--status-risk-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-risk-text)]">
                                            At primary limit
                                          </span>
                                        ) : null}
                                      </div>
                                      <p className="text-[13px] text-[var(--text-muted)]">
                                        Working load: {emp.activeWorkload}/{emp.dailyWorkloadLimit} ({emp.availablePercent}% free) · Backup for: {emp.backupCount ?? 0}
                                        {emp.onApprovedLeave ? " · On leave today" : ""}
                                      </p>
                                    </div>

                                    {viewMode === "MANAGER" && !isAssigned && (
                                      <button
                                        type="button"
                                        disabled={assigningBackupId === emp.id}
                                        onClick={() => void assignStandingBackup(emp.id)}
                                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
                                      >
                                        <UserCheck className="h-4 w-4" />
                                        {assigningBackupId === emp.id
                                          ? "Assigning..."
                                          : "Assign as backup"}
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </CollapsibleSection>
                      );
                    })()
                  ) : activeItem.brandProcessId || activeItem.brandProcess?.id ? (
                    <CollapsibleSection
                      title="Suggested cover"
                      badge={suggestions.length}
                      defaultOpen
                    >
                      {loadingCover ? (
                        <p className="rounded-2xl bg-[var(--accent-soft)]/50 p-4 text-[15px] text-[var(--text-muted)]">
                          Finding qualified team members...
                        </p>
                      ) : suggestions.length === 0 ? (
                        <p className="rounded-2xl bg-[var(--accent-soft)]/50 p-4 text-[15px] text-[var(--text-main)]">
                          Everyone trained for this process is away or at full daily capacity.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {suggestions.slice(0, 5).map((s) => {
                            const freeUnder70 =
                              Math.round((s.currentLoad / Math.max(1, s.dailyWorkloadLimit)) * 100) <
                              70;
                            return (
                              <div
                                key={s.employeeId}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)]/50 p-3.5 text-xs"
                              >
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-[var(--text-main)] text-[15px]">
                                      {s.employeeName}
                                    </span>
                                    {freeUnder70 && (
                                      <span className="rounded-full bg-[var(--status-covered-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-covered-text)]">
                                        Free to assign
                                      </span>
                                    )}
                                    <span className="text-[var(--text-muted)]">
                                      {s.currentLoad}/{s.dailyWorkloadLimit} → {s.projectedLoad}/
                                      {s.dailyWorkloadLimit} load
                                    </span>
                                  </div>
                                  <p className="text-[13px] text-[var(--text-muted)]">
                                    {s.reasons.map((r) => formatHumanText(r)).join(" · ")}
                                  </p>
                                </div>

                                {viewMode === "MANAGER" && (
                                  <button
                                    type="button"
                                    disabled={applyingId === s.employeeId}
                                    onClick={() => void applyCover(s.employeeId)}
                                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
                                  >
                                    <UserCheck className="h-4 w-4" />
                                    {applyingId === s.employeeId ? "Applying..." : "Apply cover"}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </CollapsibleSection>
                  ) : null}

                  {handover && (
                    <CollapsibleSection title="Handover" defaultOpen={false}>
                      <HandoverCard
                        brand={handover}
                        canEdit={viewMode === "MANAGER"}
                        onUpdated={() => void loadRosterSummary(monthKey)}
                      />
                    </CollapsibleSection>
                  )}
                </div>

                {viewMode === "MANAGER" && (
                  <footer className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-6 py-3.5 flex justify-end">
                    {!activeItem.brandProcess && activeItem.employee ? (
                      <Link
                        href={`/roster?employeeId=${encodeURIComponent(
                          activeItem.employee.id
                        )}&month=${encodeURIComponent(monthKey)}`}
                        className="rounded-full bg-[var(--accent-primary)] px-5 py-2 text-[14px] font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                      >
                        Open roster
                      </Link>
                    ) : (
                      <Link
                        href="/brands"
                        className="rounded-full bg-[var(--accent-primary)] px-5 py-2 text-[14px] font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                      >
                        Open Brands
                      </Link>
                    )}
                  </footer>
                )}
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
