"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarOff,
  ArrowUpRight,
  Database,
  Thermometer,
  AlertTriangle,
  Plus,
  CheckCircle2,
  ChevronDown,
  ShieldCheck,
  AlertCircle,
  Award,
  Clock,
  CalendarDays,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { SickDayModal } from "@/components/SickDayModal";
import { FloatingPopover } from "@/components/FloatingPopover";
import { formatHumanText } from "@/lib/humanText";
import {
  fetchJsonCached,
  getCached,
  invalidateCacheDomains,
} from "@/lib/clientCache";
import {
  AnimatedNumber,
  AnimatedProgressBar,
  HoverPreviewLink,
  MagneticWrap,
} from "@/components/MotionEffects";

interface ColumnCardItem {
  id: string;
  kind: "gap" | "risk" | "rule";
  title: string;
  subtitle: string;
  href: string;
  tag: string;
}

interface OverviewData {
  connected: boolean;
  employeeCount?: number;
  podCount?: number;
  brandCount?: number;
  pendingLeaves?: number;
  avgFairness?: number | null;
  atRiskBrandCount?: number;
  rosterStatus?: "DRAFT" | "PUBLISHED" | null;
  todayGapsCount?: number;
  monthGapsCount?: number;
  ruleIssuesCount?: number;
  backupWarningsCount?: number;
  managerAnalytics?: {
    totalEmployees: number;
    activeEmployees: number;
    employeesOnLeaveToday: number;
    availableBandwidthCount: number;
    freeToAssignCount?: number;
    coveragePercent?: number;
    totalActiveProcesses?: number;
    statusColumns?: {
      needsAttention: ColumnCardItem[];
    };
    recentActivity: Array<{
      id: string;
      actorName: string;
      actorRole: string;
      actionType: string;
      summary: string;
      createdAt: string;
    }>;
  };
  error?: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const { viewMode, employees, selectedMonth } = useViewMode();
  const cacheKey = `overview:${selectedMonth}`;
  const [data, setData] = useState<OverviewData | null>(() =>
    getCached<OverviewData>(cacheKey) ?? null
  );
  const [loading, setLoading] = useState(() => !getCached<OverviewData>(cacheKey));
  const [sickDayOpen, setSickDayOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const quickMenuBtnRef = useRef<HTMLButtonElement>(null);

  const loadDashboard = useCallback(
    async (forceRefresh = false) => {
      if (viewMode === "EMPLOYEE") return;
      const key = `overview:${selectedMonth}`;
      const cached = !forceRefresh ? getCached<OverviewData>(key) : undefined;
      if (cached) {
        setData(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      try {
        const fresh = await fetchJsonCached<OverviewData>(
          `/api/overview?month=${encodeURIComponent(selectedMonth)}`,
          {
            key,
            staleAfterMs: 120_000,
            forceRefresh,
            onBackgroundUpdate: (updated) => setData(updated),
          }
        );
        setData(fresh);
      } catch {
        setData((prev) =>
          prev ?? { connected: false, error: "Could not load your dashboard right now." }
        );
      } finally {
        setLoading(false);
      }
    },
    [viewMode, selectedMonth]
  );

  const refreshDashboard = useCallback(async () => {
    invalidateCacheDomains([
      "overview",
      "roster",
      "insights",
      "history",
      "leaves",
      "employees",
    ]);
    await loadDashboard(true);
  }, [loadDashboard]);

  useEffect(() => {
    if (viewMode === "EMPLOYEE") {
      router.replace("/roster");
      return;
    }
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadDashboard(false);
    });
    return () => {
      active = false;
    };
  }, [viewMode, router, loadDashboard]);

  const todayDisplay = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  const headerActions = useMemo(() => {
    if (viewMode === "EMPLOYEE") return null;

    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSickDayOpen(true)}
          className="inline-flex items-center gap-2 rounded-full border border-[var(--border-dark)] bg-white/10 px-4 py-2 text-[13px] font-semibold text-[var(--text-on-dark)] hover:bg-white/20"
        >
          <Thermometer className="h-4 w-4 text-[var(--status-risk)]" aria-hidden="true" />
          Mark sick
        </button>

        <div className="relative">
          <button
            ref={quickMenuBtnRef}
            type="button"
            aria-expanded={quickMenuOpen}
            onClick={() => setQuickMenuOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-dark)] bg-white/10 px-4 py-2 text-[13px] font-semibold text-[var(--text-on-dark)] hover:bg-white/20"
          >
            More options
            <ChevronDown className="h-4 w-4" />
          </button>
          <FloatingPopover
            open={quickMenuOpen}
            onClose={() => setQuickMenuOpen(false)}
            anchorRef={quickMenuBtnRef}
            align="right"
            widthClass="w-56"
            className="p-2 text-[13px]"
            ariaLabel="More dashboard options"
          >
            <Link
              href="/brands?risk=1"
              onClick={() => setQuickMenuOpen(false)}
              className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
            >
              At-risk brands
            </Link>
            <Link
              href="/team?action=new"
              onClick={() => setQuickMenuOpen(false)}
              className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
            >
              Add team member
            </Link>
            <Link
              href="/brands?action=new"
              onClick={() => setQuickMenuOpen(false)}
              className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
            >
              Add brand
            </Link>
          </FloatingPopover>
        </div>

        <MagneticWrap>
          <Link
            href="/roster"
            className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Build this month&apos;s schedule
          </Link>
        </MagneticWrap>
      </div>
    );
  }, [viewMode, quickMenuOpen]);

  if (viewMode === "EMPLOYEE") {
    return (
      <div className="surface-card p-8 text-center space-y-4">
        <PageHeaderConfig
          title="My Schedule"
          subtitle="Opening your personal monthly schedule..."
          helpAnchor="roster"
        />
        <CalendarDays className="mx-auto h-8 w-8 text-[var(--text-primary)]" aria-hidden="true" />
        <p className="text-[15px] text-[var(--text-muted)]">
          Taking you to My Schedule...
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

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeaderConfig title="Dashboard" subtitle="Loading your workspace..." helpAnchor="overview" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="surface-card h-28 animate-pulse" />
          ))}
        </div>
        <div className="surface-card h-64 animate-pulse" />
      </div>
    );
  }

  if (!data?.connected) {
    return (
      <div className="surface-card p-8 text-center">
        <PageHeaderConfig
          title="Database Setup Required"
          subtitle="Connect Postgres and seed your sample team to start."
          helpAnchor="overview"
        />
        <Database className="mx-auto h-8 w-8 text-[var(--status-risk)]" aria-hidden="true" />
        <h2 className="mt-3 text-[20px] font-semibold text-[var(--text-primary)]">
          Database Not Connected
        </h2>
        <p className="mt-1 text-[15px] text-[var(--text-muted)]">
          {data?.error ?? "Check DATABASE_URL and run migrations + seed."}
        </p>
      </div>
    );
  }

  // =========================================================================
  // MANAGER DASHBOARD (Strictly 3 Clean Bands: 4 Summary Cards -> Needs Attention -> Fairness + Recent Changes)
  // =========================================================================
  const ma = data.managerAnalytics;
  const coveragePct = ma?.coveragePercent ?? 100;
  const gapsToday = data.todayGapsCount ?? 0;
  const atRiskCount = data.atRiskBrandCount ?? 0;
  const pendingLeaves = data.pendingLeaves ?? 0;
  const attentionItems = ma?.statusColumns?.needsAttention ?? [];
  const rawRecentHistory = ma?.recentActivity ?? [];
  const recentHistory = (() => {
    const collapsed: typeof rawRecentHistory = [];
    let seenGenerated = false;
    let generatedCount = 0;
    for (const item of rawRecentHistory) {
      if (item.actionType === "GENERATE_ROSTER") {
        generatedCount++;
        if (!seenGenerated) {
          seenGenerated = true;
          collapsed.push(item);
        }
      } else {
        collapsed.push(item);
      }
    }
    if (generatedCount > 1) {
      return collapsed.map((item) =>
        item.actionType === "GENERATE_ROSTER"
          ? {
              ...item,
              summary: `${item.summary} (${generatedCount} builds)`,
            }
          : item
      );
    }
    return collapsed;
  })();

  return (
    <div className="space-y-8">
      <PageHeaderConfig
        title="Dashboard"
        subtitle={`Overview for ${todayDisplay} · Active schedule month ${selectedMonth}`}
        helpAnchor="overview"
        actions={headerActions}
      />

      {/* Section 1: 4 Summary Cards */}
      <section aria-label="Today's key numbers" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/conflicts"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
              <span>Gaps today</span>
              <AlertCircle className="h-4 w-4 text-[var(--status-gap)]" />
            </div>
            <p className="font-display mt-2 text-3xl sm:text-4xl font-extrabold text-[var(--text-primary)]">
              <AnimatedNumber value={gapsToday} />
            </p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              {gapsToday === 0 ? "Every shift covered" : "Nobody covering"}
            </p>
          </div>
          <AnimatedProgressBar
            percent={gapsToday === 0 ? 100 : Math.min(100, gapsToday * 25)}
            color={gapsToday === 0 ? "var(--status-covered)" : "var(--status-gap)"}
          />
        </Link>

        <Link
          href="/brands?risk=1"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
              <span>At-risk brands</span>
              <AlertTriangle className="h-4 w-4 text-[var(--status-risk)]" />
            </div>
            <p className="font-display mt-2 text-3xl sm:text-4xl font-extrabold text-[var(--text-primary)]">
              <AnimatedNumber value={atRiskCount} />
            </p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              {atRiskCount === 0
                ? "All brands backed up"
                : `${atRiskCount === 1 ? "Brand" : "Brands"} without backup`}
            </p>
          </div>
          <AnimatedProgressBar
            percent={Math.round((atRiskCount / Math.max(1, data.brandCount ?? 20)) * 100)}
            color="var(--status-risk)"
          />
        </Link>

        <Link
          href="/leave"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
              <span>Pending leave</span>
              <CalendarOff className="h-4 w-4 text-[var(--priority-normal-text)]" />
            </div>
            <p className="font-display mt-2 text-3xl sm:text-4xl font-extrabold text-[var(--text-primary)]">
              <AnimatedNumber value={pendingLeaves} />
            </p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              {ma?.employeesOnLeaveToday ?? 0} away today
            </p>
          </div>
          <AnimatedProgressBar
            percent={Math.max(10, pendingLeaves * 20)}
            color="var(--priority-normal-text)"
          />
        </Link>

        <Link
          href="/roster"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
              <span>Days covered</span>
              <ShieldCheck className="h-4 w-4 text-[var(--status-covered)]" />
            </div>
            <p className="font-display mt-2 text-3xl sm:text-4xl font-extrabold text-[var(--text-primary)]">
              <AnimatedNumber value={coveragePct} suffix="%" />
            </p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              {(data.monthGapsCount ?? 0) === 0
                ? (data.backupWarningsCount ?? 0) > 0
                  ? `0 gaps · ${data.backupWarningsCount} ${
                      data.backupWarningsCount === 1 ? "brand" : "brands"
                    } without backup`
                  : `${ma?.freeToAssignCount ?? 0} free to assign`
                : `${data.monthGapsCount} ${data.monthGapsCount === 1 ? "gap" : "gaps"} in ${selectedMonth}`}
            </p>
          </div>
          <AnimatedProgressBar
            percent={coveragePct}
            color="var(--status-covered)"
          />
        </Link>
      </section>

      {/* Section 2: Needs attention list */}
      <section className="surface-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="type-section-heading">Needs attention</h2>
          <Link
            href="/conflicts"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
          >
            Suggested cover
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>

        {attentionItems.length === 0 ? (
          <div className="rounded-2xl bg-[var(--status-covered-bg)] border border-[var(--status-covered-border)] p-5 flex items-center gap-3 text-[15px] font-medium text-[var(--status-covered-text)]">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>Everything is covered for {selectedMonth}. No open gaps.</span>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)]">
            {attentionItems.slice(0, 8).map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-[var(--accent-soft)]/50 transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <HoverPreviewLink
                    href={item.href}
                    label={
                      <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </span>
                    }
                    previewTitle={item.title}
                    previewDetail={item.subtitle}
                    previewTag={item.tag}
                  />
                  <p className="text-[13px] text-[var(--text-muted)] line-clamp-1">
                    {item.subtitle}
                  </p>
                </div>
                <Link href={item.href} className="flex items-center gap-2 shrink-0">
                  <StatusBadge
                    status={item.kind === "gap" ? "gap" : "at_risk"}
                    label={item.tag}
                  />
                  <ArrowUpRight className="h-4 w-4 text-[var(--text-muted)]" />
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Small Bottom Row — Fairness Card + Recent Changes */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Fairness Score Card */}
        <div className="lg:col-span-5 surface-card p-6 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="type-section-heading">Fairness score</h2>
              <p className="type-helper mt-1">
                Measures how evenly weekly days off and extra cover shifts are shared across the team.
              </p>
            </div>
            <Award className="h-6 w-6 text-[var(--status-covered)] shrink-0" />
          </div>

          <div className="flex items-end justify-between pt-2 border-t border-[var(--border-subtle)]">
            <div>
              <p className="font-display text-3xl sm:text-4xl font-extrabold text-[var(--text-primary)]">
                {data?.avgFairness !== null && data?.avgFairness !== undefined ? (
                  <AnimatedNumber value={data.avgFairness} suffix=" / 100" />
                ) : (
                  "—"
                )}
              </p>
              <p className="text-[12px] font-semibold text-[var(--text-muted)]">
                Team average for {selectedMonth}
              </p>
            </div>
            <Link
              href="/team"
              className="animated-link rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              See details
            </Link>
          </div>
        </div>

        {/* Recent Changes Card (notification & history content) */}
        <div className="lg:col-span-7 surface-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="type-section-heading">Recent changes</h2>
            </div>
            <Link
              href="/history"
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              History &amp; undo
            </Link>
          </div>

          {recentHistory.length === 0 ? (
            <p className="py-4 text-[15px] text-[var(--text-muted)]">
              No recent changes recorded yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {recentHistory.slice(0, 4).map((h) => (
                <li
                  key={h.id}
                  className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--accent-soft)]/55 px-4 py-3 text-[13px]"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--text-primary)] line-clamp-1">
                      {formatHumanText(h.summary)}
                    </p>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      {h.actorName} ({h.actorRole})
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[12px] text-[var(--text-muted)]">
                    <Clock className="h-3.5 w-3.5" />
                    {new Date(h.createdAt).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {sickDayOpen && (
        <SickDayModal
          employees={employees}
          onClose={() => setSickDayOpen(false)}
          onConfirmed={refreshDashboard}
        />
      )}
    </div>
  );
}
