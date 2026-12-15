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

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  managerOnly?: boolean;
}

const PRIMARY_NAV: NavItem[] = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/roster", label: "Roster", icon: CalendarRange },
  { href: "/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/conflicts", label: "Conflicts", icon: AlertTriangle, managerOnly: true },
  { href: "/team", label: "Employees", icon: Users, managerOnly: true },
  { href: "/brands", label: "Brands", icon: Store },
  { href: "/attendance", label: "Attendance", icon: ClipboardCheck },
  { href: "/leave", label: "Leave", icon: CalendarOff },
  { href: "/history", label: "History", icon: History, managerOnly: true },
];

const UTILITY_NAV: NavItem[] = [
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/help", label: "Help & Support", icon: HelpCircle },
];

interface SearchResults {
  employees: Array<{ id: string; employeeCode: string | null; name: string; roleTitle: string; pod: { name: string } | null }>;
  brands: Array<{ id: string; name: string; websiteUrl: string | null; pod: { name: string } | null }>;
  tasks: Array<{ id: string; title: string; priority: string; status: string; brand: { name: string } | null }>;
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

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);

  const visibleNav = PRIMARY_NAV.filter(
    (item) => !item.managerOnly || viewMode === "MANAGER"
  );

  // Keyboard shortcut Cmd/Ctrl + K for search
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

  // Debounced global search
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
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery, viewMode, selectedEmployeeId]);

  // Load persisted notifications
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

  const renderNavLinks = (items: NavItem[], isCompact: boolean) =>
    items.map((item) => {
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
          className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
            isActive
              ? "bg-gradient-to-r from-[#55D99A]/20 via-[#55D99A]/10 to-transparent text-white border border-[#55D99A]/25"
              : "text-zinc-400 hover:bg-zinc-900 hover:text-white border border-transparent"
          } ${isCompact ? "justify-center px-2" : ""}`}
        >
          <Icon
            className={`h-4 w-4 shrink-0 ${
              isActive ? "text-[#55D99A]" : "text-zinc-400 group-hover:text-white"
            }`}
            aria-hidden="true"
          />
          {!isCompact && <span className="truncate">{item.label}</span>}
        </Link>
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
    <div className="min-h-screen bg-[#111111] text-[#111827] flex flex-col">
      <a
        href="#main-content"
        className="visually-hidden fixed left-4 top-4 z-50 rounded-lg bg-[#55D99A] px-4 py-2 text-sm font-semibold text-[#111111] shadow-lg"
      >
        Skip to main content
      </a>

      {/* Top Black Bar spanning full width */}
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-3 bg-[#111111] px-4 sm:px-6 border-b border-zinc-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="rounded-lg border border-zinc-800 p-2 text-zinc-300 hover:bg-zinc-900 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#55D99A] text-[#111111] font-bold text-sm">
              RO
            </div>
            <div className="hidden sm:block">
              <p className="text-sm font-semibold text-white tracking-tight leading-tight">
                RosterOps
              </p>
              <p className="text-[11px] text-zinc-400 leading-tight">
                Workforce Operations
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:inline-flex items-center justify-center rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-white ml-2"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Center Global Search */}
        <div className="relative flex-1 max-w-md mx-2 hidden md:block">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => searchResults && setSearchOpen(true)}
            placeholder="Search employees, brands, tasks..."
            aria-label="Global search"
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 py-2 pl-9 pr-14 text-sm text-white placeholder-zinc-500 focus:border-[#55D99A] focus:outline-none"
          />
          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
            ⌘K
          </span>

          {searchOpen && searchResults && searchQuery.trim() && (
            <div className="absolute left-0 right-0 mt-2 rounded-2xl border border-[#E9EBEA] bg-white p-3 shadow-xl text-[#111827] z-50 max-h-96 overflow-y-auto">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E9EBEA]">
                <span className="text-xs font-medium text-zinc-500">
                  Results for &ldquo;{searchQuery}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  className="text-xs text-zinc-500 hover:text-zinc-900"
                >
                  Close
                </button>
              </div>
              {searchResults.employees.length === 0 &&
              searchResults.brands.length === 0 &&
              searchResults.tasks.length === 0 ? (
                <p className="py-4 text-center text-sm text-zinc-500">No matching records.</p>
              ) : (
                <div className="space-y-3 text-sm">
                  {searchResults.employees.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                        Employees
                      </p>
                      {searchResults.employees.map((emp) => (
                        <Link
                          key={emp.id}
                          href={`/team?employeeId=${emp.id}`}
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery("");
                          }}
                          className="flex items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-[#F5F6F5]"
                        >
                          <span className="font-medium text-zinc-900">
                            {emp.name}{" "}
                            {emp.employeeCode && (
                              <span className="text-xs text-zinc-400">({emp.employeeCode})</span>
                            )}
                          </span>
                          <span className="text-xs text-zinc-500">{emp.pod?.name ?? emp.roleTitle}</span>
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
                          className="flex items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-[#F5F6F5]"
                        >
                          <span className="font-medium text-zinc-900">{b.name}</span>
                          <span className="text-xs text-zinc-500">{b.pod?.name ?? "No Pod"}</span>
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
                          className="flex items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-[#F5F6F5]"
                        >
                          <span className="font-medium text-zinc-900 truncate pr-2">{t.title}</span>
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

        {/* Right Controls: Role Switcher + Notifications + Profile */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Role Switcher */}
          <div
            role="group"
            aria-label="Workspace role switcher"
            className="inline-flex rounded-xl bg-zinc-900 p-1 border border-zinc-800"
          >
            <button
              type="button"
              onClick={() => setViewMode("MANAGER")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "MANAGER"
                  ? "bg-[#55D99A] text-[#111111]"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Manager</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("EMPLOYEE")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "EMPLOYEE"
                  ? "bg-[#B9A0F5] text-[#111111]"
                  : "text-zinc-400 hover:text-white"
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
              className="max-w-[140px] sm:max-w-[180px] rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-white focus:border-[#55D99A]"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode ? `${emp.employeeCode} · ` : ""}
                  {emp.name}
                </option>
              ))}
            </select>
          )}

          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((o) => !o);
                if (!notifOpen) void loadNotifications();
              }}
              aria-label="Notifications"
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#55D99A] px-1 text-[10px] font-bold text-[#111111]">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[#E9EBEA] bg-white shadow-xl text-[#111827] z-50">
                <div className="flex items-center justify-between border-b border-[#E9EBEA] px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">Notifications</p>
                    <p className="text-xs text-zinc-500">
                      {unreadCount} unread in {viewMode === "MANAGER" ? "Manager" : "Employee"} view
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void markAllRead()}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#065F46] hover:bg-[#55D99A]/15"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[#E9EBEA]">
                  {notifications.length === 0 ? (
                    <p className="px-4 py-6 text-center text-sm text-zinc-500">
                      No notifications yet.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => void markRead(n)}
                        className={`w-full text-left px-4 py-3 hover:bg-[#F5F6F5] transition-colors ${
                          n.isRead ? "opacity-75" : "bg-[#55D99A]/5"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-zinc-900">{n.title}</p>
                          {!n.isRead && (
                            <span className="mt-1 h-2 w-2 rounded-full bg-[#55D99A] shrink-0" />
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-600 line-clamp-2">{n.message}</p>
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

          {/* Profile Avatar link to Settings */}
          <Link
            href="/settings"
            title={
              viewMode === "MANAGER"
                ? "Operations Manager · Account & Settings"
                : `${selectedEmployee?.name ?? "Employee"} · Settings`
            }
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-800 border border-zinc-700 text-xs font-semibold text-white hover:border-[#55D99A]"
          >
            {activeInitials}
          </Link>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop Black Sidebar */}
        <aside
          className={`hidden lg:flex lg:flex-col lg:shrink-0 bg-[#111111] transition-all duration-200 ${
            collapsed ? "lg:w-[72px]" : "lg:w-60"
          }`}
        >
          <nav
            aria-label="Primary"
            className="flex-1 space-y-1 px-3 py-4 overflow-y-auto"
          >
            {renderNavLinks(visibleNav, collapsed)}
          </nav>

          <div className="border-t border-zinc-800/80 px-3 py-3 space-y-1">
            {renderNavLinks(UTILITY_NAV, collapsed)}
          </div>

          {!collapsed && (
            <div className="mx-3 mb-4 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 text-xs">
              <p className="font-medium text-zinc-300">
                {viewMode === "MANAGER"
                  ? "Operations Manager"
                  : selectedEmployee?.name ?? "Employee View"}
              </p>
              <p className="mt-0.5 text-zinc-500">
                {viewMode === "MANAGER"
                  ? "Full Workforce Controls"
                  : selectedEmployee?.podName ?? "Restricted Workspace"}
              </p>
            </div>
          )}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/60"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-50 flex w-64 flex-col bg-[#111111] border-r border-zinc-800">
              <div className="flex h-16 items-center justify-between border-b border-zinc-800 px-5">
                <span className="text-sm font-semibold text-white">RosterOps</span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav aria-label="Mobile Primary" className="flex-1 space-y-1 px-3 py-4">
                {renderNavLinks(visibleNav, false)}
                <div className="pt-4 mt-4 border-t border-zinc-800 space-y-1">
                  {renderNavLinks(UTILITY_NAV, false)}
                </div>
              </nav>
            </aside>
          </div>
        )}

        {/* Workspace Main Panel (Rounded soft-grey surface matching screenshot) */}
        <div className="flex-1 min-w-0 bg-[#F5F6F5] lg:rounded-tl-3xl overflow-x-hidden">
          <main
            id="main-content"
            className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-8 sm:py-7"
          >
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
