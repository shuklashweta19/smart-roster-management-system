"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  CalendarRange,
  AlertTriangle,
  Users,
  Store,
  CalendarOff,
  History,
  Menu,
  X,
  UserCheck,
  ShieldCheck,
  CheckSquare,
  ClipboardCheck,
  Settings,
  HelpCircle,
  Search,
  Bell,
  ChevronLeft,
  ChevronRight,
  Check,
} from "lucide-react";
import { useViewMode } from "./ViewModeContext";
import { usePageHeader } from "./PageHeaderContext";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  managerOnly?: boolean;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: "Plan",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/roster", label: "Roster", icon: CalendarRange },
      { href: "/conflicts", label: "Needs attention", icon: AlertTriangle, managerOnly: true },
      { href: "/leave", label: "Leave", icon: CalendarOff },
    ],
  },
  {
    heading: "People and Work",
    items: [
      { href: "/team", label: "Team", icon: Users, managerOnly: true },
      { href: "/brands", label: "Brands", icon: Store },
      { href: "/tasks", label: "Tasks", icon: CheckSquare },
      { href: "/attendance", label: "Attendance", icon: ClipboardCheck },
    ],
  },
  {
    heading: "Admin",
    items: [
      { href: "/history", label: "History", icon: History, managerOnly: true },
      { href: "/settings", label: "Settings", icon: Settings },
      { href: "/help", label: "Help", icon: HelpCircle },
    ],
  },
];

const ROUTE_DEFAULTS: Record<
  string,
  { title: string; subtitle: string; helpAnchor: string }
> = {
  "/": {
    title: "Dashboard",
    subtitle: "See who is working today, what needs attention and upcoming tasks.",
    helpAnchor: "overview",
  },
  "/roster": {
    title: "Roster",
    subtitle: "Build this month's schedule, check coverage and adjust shifts.",
    helpAnchor: "roster",
  },
  "/conflicts": {
    title: "Needs attention",
    subtitle: "Days with nobody covering or brands that need one more person.",
    helpAnchor: "needs-attention",
  },
  "/leave": {
    title: "Leave",
    subtitle: "Preview leave impact first and manage time-off requests.",
    helpAnchor: "leave",
  },
  "/team": {
    title: "Team",
    subtitle: "See who is free to assign, busy or away.",
    helpAnchor: "team",
  },
  "/brands": {
    title: "Brands",
    subtitle: "Check brand priorities, ongoing work, operating rules and backups.",
    helpAnchor: "brands",
  },
  "/tasks": {
    title: "Tasks",
    subtitle: "Assign work, track progress and compare planned vs. actual hours.",
    helpAnchor: "tasks",
  },
  "/attendance": {
    title: "Attendance",
    subtitle: "Check in daily and review actual attendance separately from your roster.",
    helpAnchor: "attendance",
  },
  "/history": {
    title: "History",
    subtitle: "See every change made and undo mistakes in one click.",
    helpAnchor: "history",
  },
  "/settings": {
    title: "Settings",
    subtitle: "Choose your view mode, active person and default month.",
    helpAnchor: "settings",
  },
  "/help": {
    title: "Help & guide",
    subtitle: "Simple step-by-step answers, status icons and tips for every page.",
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

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const {
    viewMode,
    setViewMode,
    selectedEmployeeId,
    setSelectedEmployeeId,
    employees,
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
        setNotifOpen(false);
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

  const loadNotifications = async () => {
    try {
      const params = new URLSearchParams({
        role: viewMode === "MANAGER" ? "Manager" : "Employee",
      });
      if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
        params.set("employeeId", selectedEmployeeId);
      }
      const res = await fetch(`/api/notifications?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications ?? []);
        setUnreadCount(data.unreadCount ?? 0);
      }
    } catch {
      // Silent
    }
  };

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const params = new URLSearchParams({
          role: viewMode === "MANAGER" ? "Manager" : "Employee",
        });
        if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
          params.set("employeeId", selectedEmployeeId);
        }
        const res = await fetch(`/api/notifications?${params.toString()}`);
        if (active && res.ok) {
          const data = await res.json();
          setNotifications(data.notifications ?? []);
          setUnreadCount(data.unreadCount ?? 0);
        }
      } catch {
        // Silent
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [viewMode, selectedEmployeeId, pathname]);

  const markRead = async (n: NotificationItem) => {
    if (!n.isRead) {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: n.id,
          role: viewMode === "MANAGER" ? "Manager" : "Employee",
          employeeId: selectedEmployeeId,
        }),
      });
      void loadNotifications();
    }
    setNotifOpen(false);
    if (n.linkUrl) {
      router.push(n.linkUrl);
    }
  };

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        markAllRead: true,
        role: viewMode === "MANAGER" ? "Manager" : "Employee",
        employeeId: selectedEmployeeId,
      }),
    });
    void loadNotifications();
  };

  const renderSidebarGroups = (isCompact: boolean) =>
    NAV_GROUPS.map((group) => {
      const items = group.items.filter(
        (item) => !item.managerOnly || viewMode === "MANAGER"
      );
      if (items.length === 0) return null;
      return (
        <div key={group.heading} className="space-y-1">
          {!isCompact && (
            <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              {group.heading}
            </p>
          )}
          {items.map((item) => {
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={isActive ? "page" : undefined}
                title={isCompact ? item.label : undefined}
                className={`group flex items-center gap-3 rounded-full px-3.5 py-2 text-sm font-medium transition-all ${
                  isActive
                    ? "bg-[var(--accent-lavender)] text-[var(--accent-lavender-text)] font-semibold shadow-xs"
                    : "text-zinc-300 hover:bg-white/10 hover:text-white"
                } ${isCompact ? "justify-center px-2" : ""}`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? "text-[var(--accent-lavender-text)]"
                      : "text-zinc-400 group-hover:text-white"
                  }`}
                  aria-hidden="true"
                />
                {!isCompact && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </div>
      );
    });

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
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex">
      <a
        href="#main-content"
        className="visually-hidden fixed left-4 top-4 z-50 rounded-full bg-[var(--accent-lavender)] px-4 py-2 text-sm font-semibold text-[var(--accent-lavender-text)] shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Left Sidebar (#1C1C21) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 bg-[var(--bg-sidebar)] text-white border-r border-white/10 transition-all duration-200 ${
          collapsed ? "lg:w-[76px]" : "lg:w-64"
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4 border-b border-white/10">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-lavender)] text-[var(--accent-lavender-text)] font-bold text-sm">
              RO
            </div>
            {!collapsed && (
              <div className="truncate">
                <p className="text-sm font-bold text-white leading-tight">
                  RosterOps
                </p>
                <p className="text-[11px] text-zinc-400 leading-tight">
                  Team &amp; Schedule
                </p>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:inline-flex items-center justify-center rounded-full border border-white/15 p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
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
          className="flex-1 space-y-3 px-3 py-4 overflow-y-auto"
        >
          {renderSidebarGroups(collapsed)}
        </nav>

        {!collapsed && (
          <div className="mx-3 mb-4 rounded-2xl border border-white/10 bg-white/5 p-3 text-xs">
            <p className="font-semibold text-white">
              {viewMode === "MANAGER"
                ? "Manager view"
                : selectedEmployee?.name ?? "Employee view"}
            </p>
            <p className="mt-0.5 text-zinc-400">
              {viewMode === "MANAGER"
                ? "Full planning controls"
                : selectedEmployee?.podName ?? "Personal workspace"}
            </p>
          </div>
        )}
      </aside>

      {/* Mobile Drawer (#1C1C21) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-64 flex-col bg-[var(--bg-sidebar)] text-white border-r border-white/10">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
              <span className="text-sm font-bold text-white">RosterOps</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav
              aria-label="Mobile Primary"
              className="flex-1 space-y-3 px-3 py-4 overflow-y-auto"
            >
              {renderSidebarGroups(false)}
            </nav>
          </aside>
        </div>
      )}

      {/* Right Column: Top Bar + Charcoal Header Band + Overlapping Content */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Utility Bar (#1C1C21) */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 bg-[var(--bg-header)] px-4 sm:px-8 border-b border-white/10">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-full border border-white/15 p-2 text-zinc-300 hover:bg-white/10 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Global Search */}
            <div className="relative flex-1 max-w-md">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => searchResults && setSearchOpen(true)}
                placeholder="Search team, brands or tasks..."
                aria-label="Global search"
                className="w-full rounded-full border border-white/15 bg-white/10 py-2 pl-10 pr-14 text-sm text-white placeholder-zinc-400 focus:border-[var(--accent-lavender)] focus:bg-white/15 focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchResults(null);
                    setSearchOpen(false);
                  }}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-zinc-300 hover:bg-white/15 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <span className="pointer-events-none hidden sm:inline-block absolute right-3 top-1/2 -translate-y-1/2 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                  ⌘K
                </span>
              )}

              {searchOpen && searchResults && searchQuery.trim() && (
                <div className="absolute left-0 right-0 mt-2 rounded-2xl border border-[var(--border-subtle)] bg-white p-3 shadow-xl text-[var(--text-primary)] z-50 max-h-96 overflow-y-auto">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border-subtle)]">
                    <span className="text-xs font-medium text-zinc-500">
                      Matches for &ldquo;{searchQuery}&rdquo;
                    </span>
                    <button
                      type="button"
                      onClick={() => setSearchOpen(false)}
                      className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
                    >
                      Close
                    </button>
                  </div>
                  {searchResults.employees.length === 0 &&
                  searchResults.brands.length === 0 &&
                  searchResults.tasks.length === 0 ? (
                    <p className="py-4 text-center text-sm text-zinc-500">
                      Nothing matched. Try a person&apos;s name, brand or task title.
                    </p>
                  ) : (
                    <div className="space-y-3 text-sm">
                      {searchResults.employees.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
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
                              className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[var(--accent-lavender-soft)]"
                            >
                              <span className="font-medium text-zinc-900">
                                {emp.name}{" "}
                                {emp.employeeCode && (
                                  <span className="text-xs text-zinc-500">
                                    ({emp.employeeCode})
                                  </span>
                                )}
                              </span>
                              <span className="text-xs text-zinc-500">
                                {emp.pod?.name ?? emp.roleTitle}
                              </span>
                            </Link>
                          ))}
                        </div>
                      )}
                      {searchResults.brands.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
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
                              className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[var(--accent-lavender-soft)]"
                            >
                              <span className="font-medium text-zinc-900">{b.name}</span>
                              <span className="text-xs text-zinc-500">
                                {b.pod?.name ?? "No Pod"}
                              </span>
                            </Link>
                          ))}
                        </div>
                      )}
                      {searchResults.tasks.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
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
                              className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[var(--accent-lavender-soft)]"
                            >
                              <span className="font-medium text-zinc-900 truncate pr-2">
                                {t.title}
                              </span>
                              <span className="text-xs text-zinc-500 shrink-0">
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
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Manager / Employee Pill Switcher */}
            <div
              role="group"
              aria-label="View mode switcher"
              className="inline-flex rounded-full bg-white/10 p-1 border border-white/10"
            >
              <button
                type="button"
                onClick={() => setViewMode("MANAGER")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  viewMode === "MANAGER"
                    ? "bg-[var(--accent-lavender)] text-[var(--accent-lavender-text)]"
                    : "text-zinc-300 hover:text-white"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Manager</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("EMPLOYEE")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  viewMode === "EMPLOYEE"
                    ? "bg-[var(--accent-lavender)] text-[var(--accent-lavender-text)]"
                    : "text-zinc-300 hover:text-white"
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Employee</span>
              </button>
            </div>

            {viewMode === "EMPLOYEE" && employees.length > 0 && (
              <select
                aria-label="Acting employee account"
                value={selectedEmployeeId}
                onChange={(e) => setSelectedEmployeeId(e.target.value)}
                className="max-w-[140px] sm:max-w-[180px] rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-white focus:border-[var(--accent-lavender)]"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id} className="text-zinc-900">
                    {emp.employeeCode ? `${emp.employeeCode} · ` : ""}
                    {emp.name}
                  </option>
                ))}
              </select>
            )}

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  if (!notifOpen) void loadNotifications();
                }}
                aria-label="Notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-zinc-200 hover:bg-white/20 hover:text-white"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-lavender)] px-1 text-[10px] font-bold text-[var(--accent-lavender-text)]">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[var(--border-subtle)] bg-white shadow-xl text-[var(--text-primary)] z-50">
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold text-zinc-900">Updates</p>
                      <p className="text-xs text-zinc-500">
                        {unreadCount} unread in{" "}
                        {viewMode === "MANAGER" ? "Manager" : "Employee"} view
                      </p>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllRead()}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-lavender-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-lavender-text)] hover:opacity-85"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-sm text-zinc-500">
                        You&apos;re all caught up.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void markRead(n)}
                          className={`w-full text-left px-4 py-3 hover:bg-[var(--bg-page)] transition-colors ${
                            n.isRead ? "opacity-75" : "bg-[var(--accent-lavender-soft)]/50"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-zinc-900">
                              {n.title}
                            </p>
                            {!n.isRead && (
                              <span className="mt-1 h-2 w-2 rounded-full bg-[var(--accent-lavender)] shrink-0" />
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-zinc-600 line-clamp-2">
                            {n.message}
                          </p>
                          <p className="mt-1 text-[11px] text-zinc-400">
                            {new Date(n.createdAt).toLocaleString()}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Avatar -> Settings */}
            <Link
              href="/settings"
              title={
                viewMode === "MANAGER"
                  ? "Manager settings"
                  : `${selectedEmployee?.name ?? "Employee"} settings`
              }
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-lavender)] text-xs font-bold text-[var(--accent-lavender-text)] hover:opacity-90"
            >
              {activeInitials}
            </Link>
          </div>
        </header>

        {/* Charcoal Page Header Band (#1C1C21) */}
        <div className="bg-[var(--bg-header)] text-white px-4 pt-6 pb-14 sm:px-8">
          <div className="mx-auto w-full max-w-[1440px] space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    {activeTitle}
                  </h1>
                  <Link
                    href={helpHref}
                    title={`Help guide for ${activeTitle}`}
                    aria-label={`Open help guide for ${activeTitle}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-white/10 text-xs font-bold text-zinc-200 hover:bg-[var(--accent-lavender)] hover:text-[var(--accent-lavender-text)] hover:border-transparent transition-colors"
                  >
                    ?
                  </Link>
                </div>
                <p className="mt-1 text-sm text-zinc-300 max-w-2xl">
                  {activeSubtitle}
                </p>
              </div>

              {override?.actions && (
                <div className="flex flex-wrap items-center gap-2">
                  {override.actions}
                </div>
              )}
            </div>

            {override?.filters && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {override.filters}
              </div>
            )}
          </div>
        </div>

        {/* Overlapping Light Grey Page Body (#F4F4F6) */}
        <main
          id="main-content"
          className="-mt-8 relative z-10 flex-1 mx-auto w-full max-w-[1440px] px-4 pb-10 sm:px-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
