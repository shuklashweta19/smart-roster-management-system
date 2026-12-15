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
  CheckSquare,
  ClipboardCheck,
  HelpCircle,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { useViewMode } from "./ViewModeContext";
import { usePageHeader } from "./PageHeaderContext";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  managerOnly?: boolean;
  employeeOnly?: boolean;
}

const SIDEBAR_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/roster", label: "Roster", icon: CalendarRange },
  { href: "/conflicts", label: "Needs attention", icon: AlertTriangle, managerOnly: true },
  { href: "/tasks", label: "Tasks", icon: CheckSquare, employeeOnly: true },
  { href: "/attendance", label: "Attendance", icon: ClipboardCheck, employeeOnly: true },
  { href: "/leave", label: "Leave and time off", icon: CalendarOff },
  { href: "/team", label: "Team", icon: Users, managerOnly: true },
  { href: "/brands", label: "Brands", icon: Store },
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
    subtitle: "Check brand priorities, coverage and assigned team members.",
    helpAnchor: "brands",
  },
  "/tasks": {
    title: "Tasks",
    subtitle: "Track assigned work, status updates and planned vs. actual hours.",
    helpAnchor: "tasks",
  },
  "/attendance": {
    title: "Attendance",
    subtitle: "Daily check-ins and monthly attendance counts.",
    helpAnchor: "attendance",
  },
  "/history": {
    title: "History",
    subtitle: "Review recent schedule changes and undo if needed.",
    helpAnchor: "history",
  },
  "/settings": {
    title: "Settings",
    subtitle: "Switch between Manager and Employee view or pick a month.",
    helpAnchor: "settings",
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
  }>;
  tasks: Array<{
    id: string;
    title: string;
    priority: string;
    status: string;
    brand: { name: string } | null;
  }>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [attentionCount, setAttentionCount] = useState(0);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setUserMenuOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointerDown);
    };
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
    const run = async () => {
      try {
        const res = await fetch(
          `/api/overview?month=${encodeURIComponent(selectedMonth)}`
        );
        if (active && res.ok) {
          const data = await res.json();
          const count = Number(
            (data?.monthGapsCount ?? data?.todayGapsCount ?? 0) +
              (data?.ruleIssuesCount ?? 0) +
              (data?.atRiskBrandCount ?? 0)
          );
          setAttentionCount(Number.isFinite(count) ? count : 0);
        }
      } catch {
        // Silent
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [selectedMonth, pathname]);

  const renderNavLink = (item: NavItem, isCompact: boolean) => {
    const isActive =
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
    const Icon = item.icon;
    const showCountBadge = item.href === "/conflicts" && attentionCount > 0;

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileOpen(false)}
        aria-current={isActive ? "page" : undefined}
        title={isCompact ? item.label : undefined}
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
          {!isCompact && <span className="truncate">{item.label}</span>}
        </span>

        {showCountBadge && !isCompact && (
          <span
            className={`inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${
              isActive
                ? "bg-[var(--bg-dark)] text-[var(--text-on-dark)]"
                : "bg-[var(--status-gap)] text-white"
            }`}
          >
            {attentionCount > 99 ? "99+" : attentionCount}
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
      if (item.employeeOnly && viewMode !== "EMPLOYEE") return false;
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
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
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

      {/* Main Column: Charcoal Header Band (#26282C) holding Top Bar, Title & Filters */}
      <div className="flex flex-1 flex-col min-w-0">
        <div className="bg-[var(--bg-dark)] text-[var(--text-on-dark)] px-4 pt-4 pb-14 sm:px-8 border-b border-[var(--border-dark)]">
          <div className="mx-auto w-full max-w-[1440px] space-y-4">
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
                    <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[var(--text-on-dark)] leading-tight">
                      {activeTitle}
                    </h1>
                    <Link
                      href={helpHref}
                      title={`Help guide for ${activeTitle}`}
                      aria-label={`Open help guide for ${activeTitle}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-dark)] bg-white/10 text-xs font-semibold text-[var(--text-on-dark)] hover:bg-[var(--accent-primary)] hover:text-[var(--accent-primary-text)] hover:border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
                    >
                      ?
                    </Link>
                  </div>
                  <p className="mt-1 text-[16px] text-[var(--text-on-dark-muted)] truncate">
                    {activeSubtitle}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                {/* Single Small Global Search Field */}
                <div className="relative w-48 sm:w-56">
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

                  {searchOpen && searchResults && searchQuery.trim() && (
                    <div className="absolute left-0 right-0 mt-2 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-4 shadow-xl text-[var(--text-primary)] z-50 max-h-96 overflow-y-auto">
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
                      searchResults.brands.length === 0 &&
                      searchResults.tasks.length === 0 ? (
                        <p className="py-4 text-center text-sm text-[var(--text-muted)]">
                          Nothing matched. Try a person&apos;s name, brand or task title.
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
                              {searchResults.brands.map((b) => (
                                <Link
                                  key={b.id}
                                  href="/brands"
                                  onClick={() => {
                                    setSearchOpen(false);
                                    setSearchQuery("");
                                  }}
                                  className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[var(--accent-soft)]"
                                >
                                  <span className="font-medium text-[var(--text-primary)]">
                                    {b.name}
                                  </span>
                                  <span className="text-xs text-[var(--text-muted)]">
                                    {b.pod?.name ?? "No pod"}
                                  </span>
                                </Link>
                              ))}
                            </div>
                          )}
                          {searchResults.tasks.length > 0 && (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                Tasks
                              </p>
                              {searchResults.tasks.map((t) => (
                                <Link
                                  key={t.id}
                                  href={`/tasks?taskId=${t.id}`}
                                  onClick={() => {
                                    setSearchOpen(false);
                                    setSearchQuery("");
                                  }}
                                  className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[var(--accent-soft)]"
                                >
                                  <span className="font-medium text-[var(--text-primary)] truncate pr-2">
                                    {t.title}
                                  </span>
                                  <span className="text-xs text-[var(--text-muted)] shrink-0">
                                    {t.brand?.name ?? t.status.replaceAll("_", " ")}
                                  </span>
                                </Link>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Header User Menu: View Switcher + Acting Person Picker */}
                <div className="relative" ref={userMenuRef}>
                  <button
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

                  {userMenuOpen && (
                    <div
                      role="dialog"
                      aria-label="Switch view mode and person"
                      className="absolute right-0 mt-2 w-72 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-4 shadow-xl text-[var(--text-primary)] z-50 space-y-4"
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
                    </div>
                  )}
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

        {/* Overlapping Light Frosted Content Container */}
        <main
          id="main-content"
          className="-mt-8 relative z-10 flex-1 mx-auto w-full max-w-[1440px] px-4 pb-12 sm:px-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
