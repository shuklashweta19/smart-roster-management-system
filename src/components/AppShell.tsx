"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarRange,
  AlertTriangle,
  Users,
  Store,
  CalendarOff,
  Menu,
  X,
  UserCheck,
  ShieldCheck,
  HelpCircle,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  History,
  RotateCcw,
} from "lucide-react";
import { useViewMode } from "./ViewModeContext";
import { usePageHeader } from "./PageHeaderContext";
import { HoverPreviewLink } from "./MotionEffects";
import { FloatingPopover } from "./FloatingPopover";
import {
  fetchJsonCached,
  invalidateCacheDomains,
  prefetchJsonCached,
  subscribeCache,
} from "@/lib/clientCache";

interface NavItem {
  href: string;
  label: string;
  employeeLabel?: string;
  icon: typeof LayoutDashboard;
  managerOnly?: boolean;
}

const SIDEBAR_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, managerOnly: true },
  { href: "/roster", label: "Roster", employeeLabel: "My Schedule", icon: CalendarRange },
  { href: "/conflicts", label: "Needs attention", icon: AlertTriangle, managerOnly: true },
  { href: "/leave", label: "Leave and time off", icon: CalendarOff },
  { href: "/team", label: "Team", icon: Users, managerOnly: true },
  { href: "/brands", label: "Brands", employeeLabel: "My Brands", icon: Store },
  { href: "/history", label: "History", icon: History, managerOnly: true },
  { href: "/help", label: "Help", icon: HelpCircle },
];

const ROUTE_DEFAULTS: Record<
  string,
  { title: string; subtitle: string; helpAnchor: string }
> = {
  "/": {
    title: "Dashboard",
    subtitle: "See today's coverage, items needing attention and recent updates.",
    helpAnchor: "overview",
  },
  "/roster": {
    title: "Roster",
    subtitle: "Build this month's schedule, check coverage and edit shifts.",
    helpAnchor: "roster",
  },
  "/conflicts": {
    title: "Needs attention",
    subtitle: "Open gaps and thin backups you can fix in one click.",
    helpAnchor: "needs-attention",
  },
  "/leave": {
    title: "Leave and time off",
    subtitle: "Preview leave impact, review requests and view holidays.",
    helpAnchor: "leave",
  },
  "/team": {
    title: "Team",
    subtitle: "See who is free to assign, busy or away.",
    helpAnchor: "team",
  },
  "/brands": {
    title: "Brands",
    subtitle: "Manage brand status, priorities, coverage and handover notes.",
    helpAnchor: "brands",
  },
  "/history": {
    title: "History",
    subtitle: "Review recent schedule changes and undo if needed.",
    helpAnchor: "history",
  },
  "/help": {
    title: "Help",
    subtitle: "Step-by-step guides and plain-word definitions for every page.",
    helpAnchor: "top",
  },
};

interface SearchResults {
  employees: Array<{
    id: string;
    employeeCode: string | null;
    name: string;
    roleTitle: string;
    pod: { name: string } | null;
  }>;
  brands: Array<{
    id: string;
    name: string;
    websiteUrl: string | null;
    pod: { name: string } | null;
    activeProcesses?: number;
    backedProcesses?: number;
    backupNames?: string[];
  }>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuButtonRef = useRef<HTMLButtonElement>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchAnchorRef = useRef<HTMLDivElement>(null);

  const [attentionCount, setAttentionCount] = useState(0);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const {
    viewMode,
    setViewMode,
    selectedEmployeeId,
    setSelectedEmployeeId,
    employees,
    selectedMonth,
  } = useViewMode();

  const { override } = usePageHeader();

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);
  const routeMeta = ROUTE_DEFAULTS[pathname] ?? {
    title: "RosterOps",
    subtitle: "Team and schedule workspace",
    helpAnchor: "top",
  };

  const activeTitle = override?.title ?? routeMeta.title;
  const activeSubtitle = override?.subtitle ?? routeMeta.subtitle;
  const helpAnchor = override?.helpAnchor ?? routeMeta.helpAnchor;
  const helpHref = helpAnchor && helpAnchor !== "top" ? `/help#${helpAnchor}` : "/help";

  const handleConfirmDemoReset = async () => {
    setResettingDemo(true);
    setResetError(null);
    try {
      const res = await fetch("/api/demo/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorRole: viewMode === "MANAGER" ? "Manager" : "Employee" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not reset demo data.");
      invalidateCacheDomains(["all"]);
      localStorage.removeItem("roster_selected_emp");
      setResetConfirmOpen(false);
      window.location.reload();
    } catch (err) {
      setResetError(err instanceof Error ? err.message : "Could not reset demo data.");
    } finally {
      setResettingDemo(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setUserMenuOpen(false);
        setMobileOpen(false);
        setResetConfirmOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) {
      const t = setTimeout(() => {
        setSearchResults(null);
      }, 0);
      return () => clearTimeout(t);
    }
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: searchQuery.trim(),
          role: viewMode === "MANAGER" ? "Manager" : "Employee",
        });
        if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
          params.set("employeeId", selectedEmployeeId);
        }
        const res = await fetch(`/api/search?${params.toString()}`);
        if (res.ok) {
          setSearchResults(await res.json());
          setSearchOpen(true);
        }
      } catch {
        // Silent
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, viewMode, selectedEmployeeId]);

  useEffect(() => {
    let active = true;
    const cacheKey = `overview:${selectedMonth}`;
    const applyOverview = (data: {
      monthGapsCount?: number;
      todayGapsCount?: number;
      ruleIssuesCount?: number;
      atRiskBrandCount?: number;
    } | null) => {
      if (!active || !data) return;
      const count = Number(
        (data?.monthGapsCount ?? data?.todayGapsCount ?? 0) +
          (data?.ruleIssuesCount ?? 0) +
          (data?.atRiskBrandCount ?? 0)
      );
      setAttentionCount(Number.isFinite(count) ? count : 0);
    };

    const unsubscribe = subscribeCache<{
      monthGapsCount?: number;
      todayGapsCount?: number;
      ruleIssuesCount?: number;
      atRiskBrandCount?: number;
    }>(cacheKey, applyOverview);

    const run = async () => {
      try {
        const data = await fetchJsonCached<{
          monthGapsCount?: number;
          todayGapsCount?: number;
          ruleIssuesCount?: number;
          atRiskBrandCount?: number;
        }>(`/api/overview?month=${encodeURIComponent(selectedMonth)}`, {
          key: cacheKey,
          staleAfterMs: 120_000,
          onBackgroundUpdate: applyOverview,
        });
        applyOverview(data);
      } catch {
        // Silent
      }
    };
    void run();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [selectedMonth]);

  const prefetchTimerRef = useRef<number | null>(null);

  const clearPrefetchTimer = () => {
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  };

  const scheduleRoutePrefetch = (href: string) => {
    clearPrefetchTimer();
    prefetchTimerRef.current = window.setTimeout(() => {
      if (href === "/") {
        if (viewMode === "MANAGER") {
          prefetchJsonCached(
            `/api/overview?month=${encodeURIComponent(selectedMonth)}`,
            { key: `overview:${selectedMonth}`, staleAfterMs: 120_000 }
          );
        }
      } else if (href === "/roster") {
        const empId =
          viewMode === "EMPLOYEE" && selectedEmployeeId ? selectedEmployeeId : null;
        const key = empId
          ? `roster:${selectedMonth}:emp:${empId}`
          : `roster:${selectedMonth}:full`;
        const url = empId
          ? `/api/roster?month=${encodeURIComponent(selectedMonth)}&full=1&employeeId=${encodeURIComponent(empId)}`
          : `/api/roster?month=${encodeURIComponent(selectedMonth)}&full=1`;
        prefetchJsonCached(url, { key, staleAfterMs: 120_000 });
      } else if (href === "/team") {
        prefetchJsonCached("/api/employees?withDirectory=1", {
          key: "employees:directory",
          staleAfterMs: 120_000,
        });
      } else if (href === "/brands") {
        if (viewMode === "EMPLOYEE" && !selectedEmployeeId) return;
        const bKey =
          viewMode === "EMPLOYEE"
            ? `brands:emp:${selectedEmployeeId}`
            : "brands:manager";
        const bUrl =
          viewMode === "EMPLOYEE"
            ? `/api/brands?viewerRole=Employee&viewerEmployeeId=${encodeURIComponent(selectedEmployeeId)}`
            : "/api/brands?viewerRole=Manager";
        prefetchJsonCached(bUrl, { key: bKey, staleAfterMs: 120_000 });
      } else if (href === "/leave") {
        prefetchJsonCached("/api/leaves", {
          key: "leaves:all",
          staleAfterMs: 120_000,
        });
      } else if (href === "/history") {
        prefetchJsonCached("/api/history?paginated=1&limit=30&offset=0", {
          key: "history:all:30",
          staleAfterMs: 120_000,
        });
      } else if (href === "/conflicts") {
        prefetchJsonCached(
          `/api/roster?month=${encodeURIComponent(selectedMonth)}`,
          { key: `rosterSummary:${selectedMonth}`, staleAfterMs: 120_000 }
        );
      }
    }, 85);
  };

  const renderNavLink = (item: NavItem, isCompact: boolean) => {
    const isActive =
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
    const Icon = item.icon;
    const label =
      viewMode === "EMPLOYEE" && item.employeeLabel ? item.employeeLabel : item.label;
    const showCountBadge = item.href === "/conflicts" && attentionCount > 0;

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => {
          clearPrefetchTimer();
          setMobileOpen(false);
        }}
        onMouseEnter={() => scheduleRoutePrefetch(item.href)}
        onFocus={() => scheduleRoutePrefetch(item.href)}
        onMouseLeave={clearPrefetchTimer}
        onBlur={clearPrefetchTimer}
        aria-current={isActive ? "page" : undefined}
        title={isCompact ? label : undefined}
        className={`group relative flex items-center gap-3 rounded-full px-4 py-2.5 text-[15px] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] ${
          isActive
            ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] font-semibold shadow-xs"
            : "text-[var(--text-on-dark-muted)] font-medium hover:bg-white/10 hover:text-[var(--text-on-dark)]"
        } ${isCompact ? "justify-center px-2" : "justify-between"}`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className={`h-[18px] w-[18px] shrink-0 ${
              isActive
                ? "text-[var(--accent-primary-text)]"
                : "text-[var(--text-on-dark-muted)] group-hover:text-[var(--text-on-dark)]"
            }`}
            aria-hidden="true"
          />
          {!isCompact && <span className="truncate">{label}</span>}
        </span>

        {showCountBadge && !isCompact && (
          <span
            title={`${attentionCount} items to fix (open gaps, rule issues, and brands without backup)`}
            className={`inline-flex shrink-0 items-center justify-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
              isActive
                ? "bg-[var(--bg-dark)] text-[var(--text-on-dark)]"
                : "bg-[var(--status-gap)] text-white"
            }`}
          >
            {attentionCount > 99 ? "99+ to fix" : `${attentionCount} to fix`}
          </span>
        )}
        {showCountBadge && isCompact && (
          <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-[var(--status-gap)]" />
        )}
      </Link>
    );
  };

  const renderSidebarGroups = (isCompact: boolean) => {
    const visibleItems = SIDEBAR_NAV_ITEMS.filter((item) => {
      if (item.managerOnly && viewMode !== "MANAGER") return false;
      return true;
    });

    return (
      <div className="space-y-1">
        {visibleItems.map((item) => renderNavLink(item, isCompact))}
      </div>
    );
  };

  const activeInitials =
    viewMode === "MANAGER"
      ? "OM"
      : (selectedEmployee?.name ?? "EM")
          .split(" ")
          .map((p) => p[0])
          .join("")
          .slice(0, 2)
          .toUpperCase();

  return (
    <div className="min-h-screen text-[var(--text-primary)] flex">
      <a
        href="#main-content"
        className="visually-hidden fixed left-4 top-4 z-50 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-primary-text)] shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Left Sidebar (#26282C) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 bg-[var(--bg-dark)] text-[var(--text-on-dark)] border-r border-[var(--border-dark)] transition-all duration-200 ${
          collapsed ? "lg:w-20" : "lg:w-64"
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4 border-b border-[var(--border-dark)]">
          <Link
            href={viewMode === "MANAGER" ? "/" : "/roster"}
            className="flex items-center gap-2.5 min-w-0"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-text)] font-bold text-sm">
              RO
            </div>
            {!collapsed && (
              <div className="truncate">
                <p className="text-sm font-semibold text-[var(--text-on-dark)] leading-tight">
                  RosterOps
                </p>
                <p className="text-xs text-[var(--text-on-dark-muted)] leading-tight">
                  Team &amp; Schedule
                </p>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:inline-flex items-center justify-center rounded-full border border-[var(--border-dark)] p-1.5 text-[var(--text-on-dark-muted)] hover:bg-white/10 hover:text-[var(--text-on-dark)]"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav
          aria-label="Primary"
          className="flex-1 space-y-2 px-3 py-4 overflow-y-auto"
        >
          {renderSidebarGroups(collapsed)}
        </nav>

        {/* Bottom User Card */}
        <div className="p-3 border-t border-[var(--border-dark)]">
          <button
            type="button"
            onClick={() => setUserMenuOpen((o) => !o)}
            className={`w-full text-left flex items-center gap-3 rounded-2xl border border-[var(--border-dark)] bg-white/5 p-3 hover:bg-white/10 transition-colors ${
              collapsed ? "justify-center p-2" : ""
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] text-xs font-bold text-[var(--accent-primary-text)]">
              {activeInitials}
            </span>
            {!collapsed && (
              <div className="min-w-0 text-xs">
                <p className="truncate font-semibold text-[var(--text-on-dark)]">
                  {viewMode === "MANAGER"
                    ? "Operations Manager"
                    : selectedEmployee?.name ?? "Employee"}
                </p>
                <p className="truncate text-[var(--text-on-dark-muted)]">
                  {viewMode === "MANAGER"
                    ? "Manager view"
                    : selectedEmployee?.podName ?? "Employee view"}
                </p>
              </div>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer (#26282C) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-64 flex-col bg-[var(--bg-dark)] text-[var(--text-on-dark)] border-r border-[var(--border-dark)]">
            <div className="flex h-16 items-center justify-between border-b border-[var(--border-dark)] px-5">
              <span className="text-sm font-semibold text-[var(--text-on-dark)]">
                RosterOps
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-full p-1.5 text-[var(--text-on-dark-muted)] hover:bg-white/10 hover:text-[var(--text-on-dark)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav
              aria-label="Mobile Primary"
              className="flex-1 space-y-2 px-3 py-4 overflow-y-auto"
            >
              {renderSidebarGroups(false)}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column: Charcoal Header Band (#26282C) scrolling normally with the page */}
      <div className="flex flex-1 flex-col min-w-0">
        <div className="header-band-dark text-[var(--text-on-dark)] px-4 py-6 sm:px-8 border-b border-[var(--border-dark)] relative">
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            <div className="pointer-events-none absolute -top-20 right-10 h-64 w-64 rounded-full bg-[var(--accent-primary)]/10 blur-3xl" />
          </div>
          <div className="relative mx-auto w-full max-w-[1440px] space-y-4">
            {/* Top Utility Row: Mobile menu + Title + Pill Search + ? Help + Notifications + Switcher */}
            <header className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  aria-label="Open navigation menu"
                  className="rounded-full border border-[var(--border-dark)] p-2 text-[var(--text-on-dark)] hover:bg-white/10 lg:hidden"
                >
                  <Menu className="h-5 w-5" />
                </button>

                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <h1 className="font-display text-[30px] sm:text-[36px] font-extrabold tracking-tight text-[var(--text-on-dark)] leading-tight">
                      {activeTitle}
                    </h1>
                    <HoverPreviewLink
                      href={helpHref}
                      label={
                        <span
                          aria-label={`Open help guide for ${activeTitle}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-dark)] bg-white/10 text-xs font-semibold text-[var(--text-on-dark)] hover:bg-[var(--accent-primary)] hover:text-[var(--accent-primary-text)] hover:border-transparent transition-colors"
                        >
                          ?
                        </span>
                      }
                      previewTitle={`Help: ${activeTitle}`}
                      previewDetail={`Open step-by-step instructions and glossary for ${activeTitle}.`}
                      previewTag="Guide"
                    />
                  </div>
                  <p className="mt-1 text-[16px] text-[var(--text-on-dark-muted)]">
                    {activeSubtitle}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                {/* Single Small Global Search Field */}
                <div ref={searchAnchorRef} className="relative w-48 sm:w-56">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-on-dark-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onFocus={() => searchResults && setSearchOpen(true)}
                    placeholder="Search..."
                    aria-label="Global search"
                    className="w-full rounded-full border border-[var(--border-dark)] bg-white/10 py-1.5 pl-9 pr-8 text-[13px] text-[var(--text-on-dark)] placeholder-[var(--text-on-dark-muted)] focus:border-[var(--accent-primary)] focus:bg-white/15 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setSearchResults(null);
                        setSearchOpen(false);
                      }}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[var(--text-on-dark-muted)] hover:bg-white/15 hover:text-[var(--text-on-dark)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <FloatingPopover
                    open={Boolean(searchOpen && searchResults && searchQuery.trim())}
                    onClose={() => setSearchOpen(false)}
                    anchorRef={searchAnchorRef}
                    align="right"
                    widthClass="w-72 sm:w-80"
                    className="p-4 max-h-96"
                    ariaLabel="Global search results"
                  >
                    {searchResults && (
                      <>
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border-subtle)]">
                          <span className="text-xs font-medium text-[var(--text-muted)]">
                            Matches for &ldquo;{searchQuery}&rdquo;
                          </span>
                          <button
                            type="button"
                            onClick={() => setSearchOpen(false)}
                            className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            Close
                          </button>
                        </div>
                        {searchResults.employees.length === 0 &&
                        searchResults.brands.length === 0 ? (
                          <p className="py-4 text-center text-sm text-[var(--text-muted)]">
                            Nothing matched. Try a person&apos;s name or brand name.
                          </p>
                        ) : (
                          <div className="space-y-3 text-sm">
                            {searchResults.employees.length > 0 && (
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                  Team
                                </p>
                                {searchResults.employees.map((emp) => (
                                  <Link
                                    key={emp.id}
                                    href={`/team?employeeId=${emp.id}`}
                                    onClick={() => {
                                      setSearchOpen(false);
                                      setSearchQuery("");
                                    }}
                                    className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[var(--accent-soft)]"
                                  >
                                    <span className="font-medium text-[var(--text-primary)]">
                                      {emp.name}{" "}
                                      {emp.employeeCode && (
                                        <span className="text-xs text-[var(--text-muted)]">
                                          ({emp.employeeCode})
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-xs text-[var(--text-muted)]">
                                      {emp.pod?.name ?? emp.roleTitle}
                                    </span>
                                  </Link>
                                ))}
                              </div>
                            )}
                            {searchResults.brands.length > 0 && (
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                  Brands
                                </p>
                                {searchResults.brands.map((b) => {
                                  const total = b.activeProcesses ?? 0;
                                  const backed = b.backedProcesses ?? 0;
                                  const procWord = total === 1 ? "process" : "processes";
                                  const backupLabel =
                                    total === 0
                                      ? b.pod?.name ?? "No pod"
                                      : backed === 0
                                        ? "No backup person"
                                        : backed === total
                                          ? `Backup ready: all ${total} ${procWord}`
                                          : `Backup on ${backed} of ${total} ${procWord}`;
                                  const names = b.backupNames ?? [];
                                  const backupPeople =
                                    names.length > 0
                                      ? `Backup: ${names.slice(0, 2).join(", ")}${
                                          names.length > 2 ? ` +${names.length - 2}` : ""
                                        }`
                                      : null;
                                  return (
                                    <Link
                                      key={b.id}
                                      href="/brands"
                                      onClick={() => {
                                        setSearchOpen(false);
                                        setSearchQuery("");
                                      }}
                                      className="block rounded-xl px-3 py-2 hover:bg-[var(--accent-soft)] space-y-0.5"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium text-[var(--text-primary)]">
                                          {b.name}
                                        </span>
                                        <span className="text-xs text-[var(--text-muted)]">
                                          {backupLabel}
                                        </span>
                                      </div>
                                      {backupPeople && (
                                        <p className="text-xs text-[var(--text-muted)]">
                                          {backupPeople}
                                        </p>
                                      )}
                                    </Link>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </FloatingPopover>
                </div>

                {/* Header User Menu: View Switcher + Acting Person Picker */}
                <div className="relative">
                  <button
                    ref={userMenuButtonRef}
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={userMenuOpen}
                    aria-label="User role and account menu"
                    onClick={() => setUserMenuOpen((o) => !o)}
                    className="inline-flex items-center gap-2 rounded-full border border-[var(--border-dark)] bg-white/10 py-1 pl-1.5 pr-3 text-xs font-semibold text-[var(--text-on-dark)] hover:bg-white/15 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[11px] font-bold text-[var(--accent-primary-text)]">
                      {activeInitials}
                    </span>
                    <span className="hidden sm:inline max-w-[140px] truncate">
                      {viewMode === "MANAGER"
                        ? "Manager"
                        : selectedEmployee?.name ?? "Employee"}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                  </button>

                  <FloatingPopover
                    open={userMenuOpen}
                    onClose={() => setUserMenuOpen(false)}
                    anchorRef={userMenuButtonRef}
                    align="right"
                    widthClass="w-72"
                    className="p-4 space-y-4"
                    ariaLabel="Switch view mode and person"
                  >
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        View as
                      </p>
                      <div
                        role="group"
                        aria-label="View mode switcher"
                        className="grid grid-cols-2 gap-1.5 rounded-full bg-[var(--bg-page)] p-1 border border-[var(--border-subtle)]"
                      >
                        <button
                          type="button"
                          onClick={() => setViewMode("MANAGER")}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                            viewMode === "MANAGER"
                              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Manager</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode("EMPLOYEE")}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                            viewMode === "EMPLOYEE"
                              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Employee</span>
                        </button>
                      </div>
                    </div>

                    {viewMode === "EMPLOYEE" && employees.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                        <label
                          htmlFor="header-acting-employee"
                          className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                        >
                          Acting person
                        </label>
                        <select
                          id="header-acting-employee"
                          aria-label="Acting employee account"
                          value={selectedEmployeeId}
                          onChange={(e) => setSelectedEmployeeId(e.target.value)}
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
                        >
                          {employees.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.employeeCode ? `${emp.employeeCode} · ` : ""}
                              {emp.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {viewMode === "MANAGER" && (
                      <div className="pt-2 border-t border-[var(--border-subtle)]">
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            setResetError(null);
                            setResetConfirmOpen(true);
                          }}
                          className="flex w-full items-center justify-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--status-gap-bg)] hover:border-[var(--status-gap-border)] hover:text-[var(--status-gap-text)] transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reset demo data</span>
                        </button>
                      </div>
                    )}
                  </FloatingPopover>
                </div>
              </div>
            </header>

            {/* Page-Specific Filters & Actions Bar inside Dark Header Band */}
            {(override?.filters || override?.actions) && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  {override?.filters}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {override?.actions}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Workspace Content Container (no negative margin overlap over header band) */}
        <main
          id="main-content"
          className="relative flex-1 mx-auto w-full max-w-[1440px] px-4 pt-6 pb-12 sm:px-8"
        >
          <div key={pathname} className="page-transition">
            {children}
          </div>
        </main>
      </div>
      {resetConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-reset-title"
          onClick={(e) => {
            if (!resettingDemo && e.target === e.currentTarget) {
              setResetConfirmOpen(false);
            }
          }}
          className="fixed inset-0 z-[240] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="demo-reset-title"
                  className="font-display text-lg font-bold text-[var(--text-primary)]"
                >
                  Reset demo data?
                </h2>
                <p className="mt-1 text-[14px] text-[var(--text-muted)]">
                  This clears rosters, leaves, assignments, and change history, restores the starter demo story, and builds one fresh December 2026 schedule.
                </p>
              </div>
              <button
                type="button"
                disabled={resettingDemo}
                onClick={() => setResetConfirmOpen(false)}
                aria-label="Close confirmation"
                className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {resetError && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {resetError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={resettingDemo}
                onClick={() => setResetConfirmOpen(false)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resettingDemo}
                onClick={handleConfirmDemoReset}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {resettingDemo ? "Resetting..." : "Reset demo data"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
