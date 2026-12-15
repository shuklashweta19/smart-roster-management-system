"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  X,
  ArrowRight,
  Compass,
  ShieldCheck,
  UserCheck,
  BookOpen,
  PlayCircle,
} from "lucide-react";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { RosterStatusPill, type RosterCode } from "@/components/RosterStatusPill";

interface TaskGuide {
  id: string;
  anchor: string;
  title: string;
  steps: string[];
  href: string;
  cta: string;
}

const WHAT_TO_DO: TaskGuide[] = [
  {
    id: "build-schedule",
    anchor: "roster",
    title: "Build a monthly schedule",
    steps: [
      "Open Roster from Main in the sidebar.",
      "Pick the month you want to plan at the top.",
      "Click Build this month's schedule to place qualified staff automatically.",
    ],
    href: "/roster",
    cta: "Open Roster",
  },
  {
    id: "who-working",
    anchor: "overview",
    title: "See who is working today",
    steps: [
      "Open Dashboard from Main to see Gaps today, At-risk brands and Coverage %.",
      "Open Roster to view Company, Pod, Brand, Process or Employee views (use More options for Week/Day view).",
    ],
    href: "/roster",
    cta: "Open Roster",
  },
  {
    id: "set-brand-calendar",
    anchor: "brands",
    title: "Set a brand's working days and minimum staff",
    steps: [
      "Open Brands from Main and click a brand card.",
      "Choose a schedule rule per process: 365 days, Daily except holidays, or Off Sundays & holidays.",
      "Adjust minimum staff when adding a brand or editing a process rule, then rebuild your draft on Roster.",
    ],
    href: "/brands",
    cta: "Open Brands",
  },
  {
    id: "surprise-absence",
    anchor: "needs-attention",
    title: "Handle a surprise absence",
    steps: [
      "When the only person on a brand takes leave, open Needs attention from Main.",
      "Select the gap on the left to view the ranked Suggested cover list on the right.",
      "Click Apply cover to assign a trained backup — or click Undo last change in History if needed.",
    ],
    href: "/conflicts",
    cta: "Open Needs attention",
  },
  {
    id: "check-brand",
    anchor: "brands",
    title: "Check a brand's coverage",
    steps: [
      "Open Brands from Main in the sidebar.",
      "Tap any brand card to see assigned primary staff, backups and handover notes.",
    ],
    href: "/brands",
    cta: "Open Brands",
  },
  {
    id: "check-overloaded-risk",
    anchor: "team",
    title: "Check who is overloaded or at risk",
    steps: [
      "On Dashboard, check At-risk brands and the Fairness score card.",
      "Open Team from Main to spot who is Free to assign vs. Busy or Full.",
      "Open Brands and tap At-risk brands to find single-person accounts with no backup.",
    ],
    href: "/team",
    cta: "Open Team",
  },
  {
    id: "fix-gap",
    anchor: "needs-attention",
    title: "Fix a gap with a suggested backup",
    steps: [
      "Open Needs attention from Main in the sidebar.",
      "Click an item on the left list.",
      "Pick a replacement under Suggested cover on the right and click Apply cover.",
    ],
    href: "/conflicts",
    cta: "Open Needs attention",
  },
  {
    id: "approve-leave",
    anchor: "leave",
    title: "Approve leave and preview its impact",
    steps: [
      "Open Leave and time off from Main.",
      "Click Preview impact directly on a pending request to check coverage without editing the schedule.",
      "Click Approve request inside the preview panel once cover is safe.",
    ],
    href: "/leave",
    cta: "Open Leave and time off",
  },
  {
    id: "sick-day",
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
    id: "add-brand-employee",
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
    id: "edit-cell",
    anchor: "roster",
    title: "Edit a schedule day",
    steps: [
      "Open Roster (make sure the month is in Draft, not Published).",
      "Tap any day tile or grid cell to open the side panel and change shift status or brand assignments.",
      "Click Save & Re-Validate — rules are checked immediately.",
    ],
    href: "/roster",
    cta: "Open Roster",
  },
  {
    id: "publish-schedule",
    anchor: "roster",
    title: "Publish a schedule",
    steps: [
      "Resolve open gaps on Needs attention first.",
      "On Roster, open More options and click Publish schedule to lock the month.",
    ],
    href: "/roster",
    cta: "Open Roster",
  },
  {
    id: "undo-change",
    anchor: "history",
    title: "Undo a change",
    steps: [
      "Expand More tools in the sidebar and open History.",
      "Click Undo last change at the top or Undo this change on a specific entry.",
    ],
    href: "/history",
    cta: "Open History",
  },
  {
    id: "assign-task",
    anchor: "tasks",
    title: "Assign a task and track it",
    steps: [
      "Expand More tools and open Tasks, then click Assign task.",
      "Expand any row with Start / Update to view the green/orange/red duration bar and log hours.",
    ],
    href: "/tasks",
    cta: "Open Tasks",
  },
  {
    id: "give-feedback",
    anchor: "team",
    title: "Give private feedback",
    steps: [
      "Open Team and click a person's card.",
      "Open the Feedback tab in their profile panel.",
      "Pick Praise, Improvement or General, write your note and click Save feedback.",
    ],
    href: "/team",
    cta: "Open Team",
  },
  {
    id: "single-person-brands",
    anchor: "brands",
    title: "Find brands that rely on one person",
    steps: [
      "Open Brands from Main.",
      "Click the At-risk brands filter chip to view accounts with no backup.",
      "Open any listed brand and assign a Free to assign backup in one click.",
    ],
    href: "/brands?risk=1",
    cta: "Open Brands",
  },
  {
    id: "check-in-attendance",
    anchor: "attendance",
    title: "Check in for attendance",
    steps: [
      "Switch to Employee view using the top toggle (or open More tools → Attendance).",
      "Click Check in on Dashboard or Attendance.",
    ],
    href: "/attendance",
    cta: "Open Attendance",
  },
];

const FEATURE_MAP = [
  { anchor: "overview", name: "Dashboard", href: "/", purpose: "See today's 4 summary cards, open Needs attention list, Fairness score and Recent changes.", key: "4 KPI cards, Needs attention, Fairness score, Recent changes, Mark sick" },
  { anchor: "roster", name: "Roster", href: "/roster", purpose: "Build, edit, inspect and publish monthly schedules across Company, Pod, Brand, Process and Employee views.", key: "5 views, Conflicts only toggle, Day tiles, Side panel editor" },
  { anchor: "needs-attention", name: "Needs attention", href: "/conflicts", purpose: "Review uncovered days or thin backups and assign Suggested cover in one click.", key: "Issue list, Suggested cover, Apply cover, Handover card" },
  { anchor: "leave", name: "Leave and time off", href: "/leave", purpose: "Review time-off requests, preview leave impact per request, check day tiles, holidays and comp-offs.", key: "Preview impact button, Tile calendar, Holidays, Comp-offs" },
  { anchor: "team", name: "Team", href: "/team", purpose: "Search specialists, check Free to assign capacity and send private feedback.", key: "Search & filter chips, 6-tab profile drawer, Give feedback" },
  { anchor: "brands", name: "Brands", href: "/brands", purpose: "Track brand status, At-risk brands, operating calendars, handover notes and backups.", key: "At-risk brands chip, Free to assign first, 4-step Add brand" },
  { anchor: "tasks", name: "Tasks", href: "/tasks", purpose: "View one simple task list and expand any row to see planned vs. actual hours.", key: "Start / Update expand, Green/Orange/Red bar, Urgent pop-up" },
  { anchor: "attendance", name: "Attendance", href: "/attendance", purpose: "Check in daily and view Present, Absent and Leave totals separately from the roster.", key: "Check in button, 3 monthly counts, View details register" },
  { anchor: "history", name: "History", href: "/history", purpose: "Audit who changed what and undo schedule edits safely.", key: "Undo last change, Per-row undo" },
  { anchor: "settings", name: "Settings", href: "/settings", purpose: "Switch Manager/Employee view, pick acting employee and set default month.", key: "Workspace view, Acting person, Default month" },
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
  { term: "Attendance vs. Roster", desc: "Roster is the planned shift ahead of time; Attendance records real daily check-ins." },
  { term: "Handover card", desc: "Short summary of brand contact, regular tasks and pending items shown during Apply cover." },
];

export default function HelpPage() {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const filteredTasks = useMemo(
    () =>
      WHAT_TO_DO.filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.steps.some((s) => s.toLowerCase().includes(q))
      ),
    [q]
  );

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

      {/* Search Box */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search guides, tasks, pages or glossary terms (e.g. sick, backup, comp-off)..."
            aria-label="Search help guide"
            className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)]/50 py-2.5 pl-11 pr-10 text-sm text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-card-solid)] focus:outline-none"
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
      </section>

      {/* What do you want to do? */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-[var(--text-main)]" />
          <h2 className="text-lg font-medium text-[var(--text-main)]">
            What do you want to do? ({filteredTasks.length})
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredTasks.map((guide) => (
            <div
              key={guide.id}
              id={guide.id}
              className="surface-card p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-main)]">{guide.title}</h3>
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
      </section>

      {/* Feature Map (One Card Per Page with Anchors for ? Buttons) */}
      <section className="space-y-4">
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
              <Link
                href={m.href}
                className="inline-flex items-center justify-between rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-1.5 text-xs font-semibold text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
              >
                <span>Open {m.name}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Glossary + Roster Status Icons */}
      <section className="grid gap-6 lg:grid-cols-12">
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

      {/* Manager View vs Employee View + Short Demo Walkthrough */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 rounded-2xl border border-[var(--border-subtle)] bg-white p-6 space-y-4">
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
                <li>Assign tasks &amp; private feedback</li>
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
                <li>Check in daily for attendance</li>
                <li>View Assigned to you &amp; Urgent pop-up</li>
                <li>Click Start / Update &amp; log hours</li>
                <li>Browse your large day-tile calendar</li>
                <li>Read Feedback for you</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-[var(--border-subtle)] bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-zinc-900 inline-flex items-center gap-2">
            <PlayCircle className="h-5 w-5 text-emerald-600" />
            5-minute demo walkthrough
          </h2>
          <ol className="space-y-2 text-xs text-zinc-700 list-decimal pl-5">
            <li>
              Start on <strong>Dashboard</strong> to check the 4 summary cards, <strong>Needs attention</strong>, <strong>Fairness score</strong> and <strong>Recent changes</strong>.
            </li>
            <li>
              Open <strong>Roster</strong> to explore Company, Pod, Brand, Process and Employee day-tile views (plus <strong>Conflicts only</strong>).
            </li>
            <li>
              Open <strong>Needs attention</strong> to pick a gap and click <strong>Apply cover</strong> under <strong>Suggested cover</strong>.
            </li>
            <li>
              Open <strong>Leave and time off</strong> and click <strong>Preview impact</strong> on a request, or open <strong>Team</strong> to give feedback.
            </li>
            <li>
              Switch to <strong>Employee view</strong> in the top bar to test <strong>Check in</strong>, the Urgent task pop-up and <strong>Feedback for you</strong>.
            </li>
          </ol>
        </div>
      </section>
    </div>
  );
}
