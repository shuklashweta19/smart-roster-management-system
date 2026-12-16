"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Search,
  X,
  ArrowRight,
  Compass,
  ShieldCheck,
  UserCheck,
  BookOpen,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { RosterStatusPill, type RosterCode } from "@/components/RosterStatusPill";
import {
  HoverPreviewLink,
  useIsTouchDevice,
  useReducedMotion,
} from "@/components/MotionEffects";

type GuideGroupName =
  | "Schedule"
  | "Coverage"
  | "Leave"
  | "People and Brands"
  | "Undo";

interface TaskGuide {
  id: string;
  group: GuideGroupName;
  anchor: string;
  title: string;
  steps: string[];
  href: string;
  cta: string;
}

const GUIDE_GROUPS: Array<{ name: GuideGroupName; summary: string }> = [
  {
    name: "Schedule",
    summary: "Build monthly rosters, inspect views, edit shifts and publish.",
  },
  {
    name: "Coverage",
    summary: "Fix open gaps, handle surprise absences, mark sick days and protect thin brands.",
  },
  {
    name: "Leave",
    summary: "Preview coverage impact before approving time-off requests.",
  },
  {
    name: "People and Brands",
    summary: "Add team members or brands, configure calendars and manage assignments.",
  },
  {
    name: "Undo",
    summary: "Review schedule edits and revert changes safely.",
  },
];

const WHAT_TO_DO: TaskGuide[] = [
  {
    id: "build-schedule",
    group: "Schedule",
    anchor: "roster",
    title: "Build a monthly schedule",
    steps: [
      "Open Roster from the sidebar.",
      "Pick the month you want to plan at the top.",
      "Click Build this month's schedule to place qualified staff automatically.",
    ],
    href: "/roster",
    cta: "Open Roster",
  },
  {
    id: "who-working",
    group: "Schedule",
    anchor: "overview",
    title: "See who is working today",
    steps: [
      "Open Dashboard to see Gaps today, At-risk brands, Pending leave and Days covered.",
      "Open Roster to switch between Company, Pod, Brand, Process and Employee views (use More options for Week/Day view).",
    ],
    href: "/roster",
    cta: "Open Roster",
  },
  {
    id: "edit-cell",
    group: "Schedule",
    anchor: "roster",
    title: "Edit a schedule day",
    steps: [
      "Open Roster (make sure the month is in Draft, not Published).",
      "Tap any grid cell or day tile to open the side panel and change shift status or brand assignments.",
      "Click Save & Re-Validate — rules are checked immediately.",
    ],
    href: "/roster",
    cta: "Open Roster",
  },
  {
    id: "publish-schedule",
    group: "Schedule",
    anchor: "roster",
    title: "Publish a schedule",
    steps: [
      "Resolve open gaps on Needs attention first.",
      "On Roster, open More and click Publish schedule to lock the month.",
    ],
    href: "/roster",
    cta: "Open Roster",
  },
  {
    id: "surprise-absence",
    group: "Coverage",
    anchor: "needs-attention",
    title: "Handle a surprise absence",
    steps: [
      "When the only person on a brand takes leave, open Needs attention from the sidebar.",
      "Select the dated gap on the left to view the ranked Suggested cover list on the right.",
      "Click Apply cover to assign a trained backup — or open History from the sidebar to undo if needed.",
    ],
    href: "/conflicts",
    cta: "Open Needs attention",
  },
  {
    id: "fix-gap",
    group: "Coverage",
    anchor: "needs-attention",
    title: "Fix a gap with a suggested backup",
    steps: [
      "Open Needs attention from the sidebar.",
      "Click a gap or expand a brand row on the left list.",
      "Pick a replacement under Suggested cover on the right and click Apply cover (or click Assign as backup on a brand without backup).",
    ],
    href: "/conflicts",
    cta: "Open Needs attention",
  },
  {
    id: "sick-day",
    group: "Coverage",
    anchor: "overview",
    title: "Mark someone sick",
    steps: [
      "On Dashboard, click Mark sick in the top bar.",
      "Pick the team member and date to list every brand they cover.",
      "Confirm the suggested replacements to repair only that day cleanly.",
    ],
    href: "/",
    cta: "Open Dashboard",
  },
  {
    id: "single-person-brands",
    group: "Coverage",
    anchor: "brands",
    title: "Find brands that rely on one person",
    steps: [
      "Open Brands from the sidebar.",
      "Click the At-risk brands filter chip to view accounts with no backup.",
      "Open any listed brand and assign a Free to assign backup in one click.",
    ],
    href: "/brands?risk=1",
    cta: "Open Brands",
  },
  {
    id: "approve-leave",
    group: "Leave",
    anchor: "leave",
    title: "Approve leave and preview its impact",
    steps: [
      "Open Leave and time off from the sidebar.",
      "Click Preview impact directly on a pending request to check coverage without editing the schedule.",
      "Click Approve request inside the preview panel once cover is safe.",
    ],
    href: "/leave",
    cta: "Open Leave and time off",
  },
  {
    id: "set-brand-calendar",
    group: "People and Brands",
    anchor: "brands",
    title: "Set a brand's working days and minimum staff",
    steps: [
      "Open Brands from the sidebar and click a brand card.",
      "Choose a schedule rule per process: 365 days, Daily except holidays, or Off Sundays & holidays.",
      "Adjust minimum staff when adding a brand or editing a process rule, then rebuild your draft on Roster.",
    ],
    href: "/brands",
    cta: "Open Brands",
  },
  {
    id: "check-brand",
    group: "People and Brands",
    anchor: "brands",
    title: "Check a brand's coverage",
    steps: [
      "Open Brands from the sidebar.",
      "Tap any brand card to see Days covered, Backup status, primary staff and handover notes.",
    ],
    href: "/brands",
    cta: "Open Brands",
  },
  {
    id: "check-overloaded-risk",
    group: "People and Brands",
    anchor: "team",
    title: "Check who is overloaded or at risk",
    steps: [
      "On Dashboard, check At-risk brands and the Fairness score card.",
      "Open Team from the sidebar to spot who is Free to assign vs. Busy or Full.",
      "Open Brands and tap At-risk brands to find single-person accounts with no backup.",
    ],
    href: "/team",
    cta: "Open Team",
  },
  {
    id: "add-brand-employee",
    group: "People and Brands",
    anchor: "team",
    title: "Add a brand or team member",
    steps: [
      "Open Team and click Add team member to set skills, daily load cap and days off.",
      "Open Brands and click Add brand for the guided 4-step setup.",
    ],
    href: "/brands?action=new",
    cta: "Open Brands",
  },
  {
    id: "undo-change",
    group: "Undo",
    anchor: "roster",
    title: "Undo a change",
    steps: [
      "Open History from the sidebar.",
      "Click Undo last change at the top or Undo this change on a specific row.",
    ],
    href: "/history",
    cta: "Open History",
  },
];

const FEATURE_MAP = [
  { anchor: "overview", name: "Dashboard", href: "/", purpose: "See today's 4 summary cards (Gaps today, At-risk brands, Pending leave, Days covered), Needs attention, Fairness score and Recent changes.", key: "4 KPI cards, Needs attention, Fairness score, Recent changes, Mark sick" },
  { anchor: "roster", name: "Roster", href: "/roster", purpose: "Build, edit, inspect and publish monthly schedules across Company, Pod, Brand, Process and Employee views.", key: "5 views, Filters panel, More menu, Key popover" },
  { anchor: "needs-attention", name: "Needs attention", href: "/conflicts", purpose: "Review dated gaps first and grouped brands without backup, with one-click cover and backup assignment.", key: "Dated gaps first, Brand risk groups, One-click backup, Handover card" },
  { anchor: "leave", name: "Leave and time off", href: "/leave", purpose: "Review time-off requests, preview leave impact per request, check day tiles, holidays and comp-offs.", key: "Preview impact button, Tile calendar, Holidays, Comp-offs" },
  { anchor: "team", name: "Team", href: "/team", purpose: "Search specialists, check Free to assign capacity, manage pods, skills and brand allocations.", key: "Search & filter chips, 4-tab profile drawer, Fairness score" },
  { anchor: "brands", name: "Brands", href: "/brands", purpose: "Manage brand priority, operational status (Ongoing, Not started, On hold, Completed, Inactive), backup coverage and handover notes.", key: "At-risk brands chip, Free to assign first, 4-step Add brand" },
  { anchor: "history", name: "History", href: "/history", purpose: "Review recent schedule updates and revert changes safely with one-click Undo.", key: "Undo last change, Filter by month, Full audit trail" },
  { anchor: "help", name: "Help", href: "/help", purpose: "Searchable task guides grouped by workflow, glossary and status icon key.", key: "Search bar, 5 task groups, 8-page feature map, Glossary" },
];

const GLOSSARY = [
  { term: "Required rule vs preference", desc: "Coverage rules (approved leave, training, daily load caps, minimum staff and weekly days off) always beat a soft preferred day off." },
  { term: "Operating calendar", desc: "Sets when a brand process is open: 365 days, daily except public holidays, or closed Sundays and holidays, plus special date overrides." },
  { term: "Minimum staff", desc: "The lowest number of trained people required on every open day for a brand process." },
  { term: "Free to assign", desc: "A team member who is active, not on leave, and currently under 70% of their daily workload cap." },
  { term: "Pod", desc: "A small team grouping specialists and brands together under one Pod lead." },
  { term: "Nobody covering", desc: "A brand process is open on a day, but no trained person is scheduled to cover it." },
  { term: "Needs one more person", desc: "A brand needs 2+ people on a busy day, but fewer are scheduled." },
  { term: "Comp-off", desc: "A compensatory day off earned when someone works on a public holiday or scheduled day off." },
  { term: "Draft vs. Published", desc: "Draft schedules allow manual edits and automatic repairs; Published schedules are locked to protect final plans." },
  { term: "Brand status vs. Priority", desc: "Managers set both Brand operational status (Ongoing, Not started, On hold, Completed, Inactive) and account Priority tier independently." },
  { term: "Handover card", desc: "Short summary of brand contact, regular tasks and pending items shown during Apply cover." },
];

export default function HelpPage() {
  const [query, setQuery] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const heroGlowRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const isTouch = useIsTouchDevice();
  const q = query.trim().toLowerCase();

  useEffect(() => {
    const glow = heroGlowRef.current;
    if (!glow) return;
    if (reducedMotion || isTouch) {
      glow.style.transform = "";
      return;
    }
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        if (!heroGlowRef.current) return;
        const offset = Math.min(28, window.scrollY * 0.14);
        heroGlowRef.current.style.transform = `translate3d(0, ${offset}px, 0)`;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion, isTouch]);

  const filteredTasks = useMemo(
    () =>
      WHAT_TO_DO.filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.group.toLowerCase().includes(q) ||
          t.steps.some((s) => s.toLowerCase().includes(q))
      ),
    [q]
  );

  const toggleGroup = (name: GuideGroupName) => {
    setExpandedGroups((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const filteredMap = useMemo(
    () =>
      FEATURE_MAP.filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.purpose.toLowerCase().includes(q) ||
          m.key.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredGlossary = useMemo(
    () =>
      GLOSSARY.filter(
        (g) =>
          !q ||
          g.term.toLowerCase().includes(q) ||
          g.desc.toLowerCase().includes(q)
      ),
    [q]
  );

  return (
    <div id="top" className="space-y-8">
      <PageHeaderConfig
        title="Help & guide"
        subtitle="Plain-English steps, status icons and tips so anyone can run RosterOps in minutes."
        helpAnchor="top"
      />

      {/* Light Parallax Hero + Search Box */}
      <section className="relative overflow-hidden rounded-[20px] border border-[var(--border-subtle)] bg-gradient-to-br from-[#FFFFFF] via-[#F7FAF7] to-[#EEF3FB] p-6 shadow-[var(--shadow-card)]">
        <div
          ref={heroGlowRef}
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-[var(--accent-primary)]/20 blur-2xl"
        />
        <div className="relative space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[22px] font-bold tracking-tight text-[var(--text-primary)]">
                How RosterOps works in plain English
              </h2>
              <p className="mt-1 text-[15px] text-[var(--text-secondary)]">
                Pick a task below, jump to any section on the left, or search a keyword.
              </p>
            </div>
            <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)]">
              8 pages · 5 task groups
            </span>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search guides, tasks, pages or glossary terms (e.g. sick, backup, comp-off)..."
              aria-label="Search help guide"
              className="w-full rounded-full border border-[var(--border-subtle)] bg-white py-2.5 pl-11 pr-10 text-sm text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear guide search"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <aside
          aria-label="Guide section navigation"
          className="surface-card no-hover-lift p-4 lg:col-span-3 lg:sticky lg:top-6 space-y-1.5"
        >
          <p className="px-2 pb-1 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Jump to section
          </p>
          {[
            { href: "#what-to-do", label: "What do you want to do?" },
            { href: "#feature-map", label: "Feature map" },
            { href: "#status-icons", label: "Status icons & glossary" },
            { href: "#roles", label: "Manager vs. Employee" },
          ].map((sec) => (
            <a
              key={sec.href}
              href={sec.href}
              className="animated-link block rounded-xl px-2.5 py-2 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              {sec.label}
            </a>
          ))}
        </aside>

        <div className="lg:col-span-9 space-y-8">
      {/* What do you want to do? (5 expandable groups) */}
      <section id="what-to-do" className="scroll-mt-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-[var(--text-main)]" />
            <h2 className="text-lg font-medium text-[var(--text-main)]">
              What do you want to do? ({filteredTasks.length} guides in {GUIDE_GROUPS.length} groups)
            </h2>
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            Click a group to expand
          </span>
        </div>

        <div className="space-y-3">
          {GUIDE_GROUPS.map((grp) => {
            const items = filteredTasks.filter((t) => t.group === grp.name);
            if (q && items.length === 0) return null;
            const isOpen = q.length > 0 || Boolean(expandedGroups[grp.name]);

            return (
              <div key={grp.name} className="surface-card overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(grp.name)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-[var(--accent-soft)]/50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
                        {grp.name}
                      </h3>
                      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                        {items.length}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {grp.summary}
                    </p>
                  </div>
                  {isOpen ? (
                    <ChevronDown className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
                  ) : (
                    <ChevronRight className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
                  )}
                </button>

                {isOpen && (
                  <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-page)]/40 p-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((guide) => (
                      <div
                        key={guide.id}
                        id={guide.id}
                        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-5 flex flex-col justify-between space-y-4"
                      >
                        <div>
                          <h4 className="text-sm font-semibold text-[var(--text-main)]">
                            {guide.title}
                          </h4>
                          <ol className="mt-3 space-y-1.5 text-xs text-[var(--text-muted)] list-decimal pl-4">
                            {guide.steps.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ol>
                        </div>
                        <Link
                          href={guide.href}
                          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                        >
                          {guide.cta}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Feature Map (One Card Per Page with Anchors for ? Buttons) */}
      <section id="feature-map" className="scroll-mt-6 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[var(--text-main)]" />
          <h2 className="text-lg font-medium text-[var(--text-main)]">
            Feature map ({filteredMap.length} pages)
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredMap.map((m) => (
            <div
              key={m.anchor}
              id={m.anchor}
              className="scroll-mt-24 surface-card p-5 flex flex-col justify-between space-y-3"
            >
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-main)]">{m.name}</h3>
                <p className="mt-1 text-xs text-[var(--text-muted)]">{m.purpose}</p>
                <p className="mt-2 rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--text-main)]">
                  Highlights: {m.key}
                </p>
              </div>
              <HoverPreviewLink
                href={m.href}
                previewTitle={m.name}
                previewDetail={m.purpose}
                previewTag={m.key}
                className="w-full"
                label={
                  <span className="animated-link inline-flex w-full items-center justify-between rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-1.5 text-xs font-semibold text-[var(--text-main)] hover:bg-[var(--accent-soft)]">
                    <span>Open {m.name}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                }
              />
            </div>
          ))}
        </div>
      </section>

      {/* Glossary + Roster Status Icons */}
      <section id="status-icons" className="scroll-mt-6 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-2xl border border-[var(--border-subtle)] bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-zinc-900">
            Schedule status icons
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Every day tile uses a plain label, soft tint and icon — never colour alone.
          </p>
          <div className="space-y-3">
            {(["W", "WO", "L", "H", "CO"] as RosterCode[]).map((code) => (
              <div
                key={code}
                className="flex items-center justify-between rounded-xl bg-[var(--bg-page)] p-3"
              >
                <RosterStatusPill code={code} />
                <span className="text-xs text-zinc-600 text-right max-w-[60%]">
                  {code === "W"
                    ? "Briefcase — Working"
                    : code === "WO"
                      ? "Moon — Day off"
                      : code === "L"
                        ? "Plane — Leave"
                        : code === "H"
                          ? "Star — Holiday"
                          : "Arrows — Comp-off"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-zinc-900">Glossary</h2>
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            {filteredGlossary.map((g) => (
              <div
                key={g.term}
                className="rounded-xl border border-[var(--border-subtle)] p-3.5"
              >
                <p className="font-bold text-zinc-900">{g.term}</p>
                <p className="mt-1 text-zinc-600 leading-relaxed">{g.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Manager View vs Employee View */}
      <section id="roles" className="scroll-mt-6">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-zinc-900">
            Manager view vs. Employee view
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-2xl bg-[var(--accent-soft)] p-4 space-y-2">
              <p className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-main)]">
                <ShieldCheck className="h-4 w-4" />
                Manager view
              </p>
              <ul className="space-y-1 text-zinc-700 list-disc pl-4">
                <li>Build, edit &amp; publish schedules</li>
                <li>Add people, pods &amp; brands</li>
                <li>Set brand priority, status &amp; handover notes</li>
                <li>Preview impact &amp; approve leave</li>
                <li>Undo changes in History</li>
              </ul>
            </div>
            <div className="rounded-2xl bg-[var(--bg-page)] p-4 space-y-2">
              <p className="inline-flex items-center gap-1.5 font-bold text-zinc-900">
                <UserCheck className="h-4 w-4" />
                Employee view
              </p>
              <ul className="space-y-1 text-zinc-700 list-disc pl-4">
                <li>Browse your My Schedule day-tile calendar</li>
                <li>Tap any day to see brand &amp; process shifts</li>
                <li>Request leave &amp; check safe leave dates</li>
                <li>Track available comp-offs &amp; holidays</li>
                <li>View assigned brands &amp; handover notes</li>
              </ul>
            </div>
          </div>
        </div>
      </section>
        </div>
      </div>
    </div>
  );
}
