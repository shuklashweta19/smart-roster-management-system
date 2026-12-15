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
      "Open Roster from the Plan section in the sidebar.",
      "Pick the month you want to plan in the top charcoal bar.",
      "Click Build this month's schedule to place qualified staff cleanly.",
    ],
    href: "/roster",
    cta: "Open Roster",
  },
  {
    id: "who-working",
    anchor: "overview",
    title: "See who is working today",
    steps: [
      "Open Dashboard to see today's active headcount, people away, and check-ins.",
      "Switch to the Who is free tab or open Roster and pick Day view.",
    ],
    href: "/",
    cta: "Open Dashboard",
  },
  {
    id: "check-brand",
    anchor: "brands",
    title: "Check a brand's coverage",
    steps: [
      "Open Brands from People and Work.",
      "Tap any brand card to see assigned primary people, backups, and handover notes.",
    ],
    href: "/brands",
    cta: "Open Brands",
  },
  {
    id: "fix-gap",
    anchor: "needs-attention",
    title: "Fix a gap with a suggested backup",
    steps: [
      "Open Needs attention from the Plan section.",
      "Click an item showing Nobody covering on the left.",
      "Pick a suggested replacement on the right and click Assign cover.",
    ],
    href: "/conflicts",
    cta: "Open Needs attention",
  },
  {
    id: "approve-leave",
    anchor: "leave",
    title: "Approve leave and preview its impact",
    steps: [
      "Open Leave and switch to the Preview impact tab.",
      "Select the person and dates to check whether coverage stays safe or needs backup.",
      "Return to Requests and click Approve once cover is ready.",
    ],
    href: "/leave",
    cta: "Open Leave",
  },
  {
    id: "sick-day",
    anchor: "overview",
    title: "Mark someone sick",
    steps: [
      "On Dashboard, click Someone out sick? in the top bar.",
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
      "Go to Team and click Add team member to set skills, workload cap and rest days.",
      "Go to Brands and click Add brand for the guided 4-step setup.",
    ],
    href: "/brands?action=new",
    cta: "Add brand",
  },
  {
    id: "edit-cell",
    anchor: "roster",
    title: "Edit a schedule day",
    steps: [
      "Open Roster (make sure the schedule is in Draft, not Published).",
      "Tap any person's day dot/pill to change shift status or brand assignments.",
      "Click Save change — rules are re-checked instantly.",
    ],
    href: "/roster",
    cta: "Edit on Roster",
  },
  {
    id: "publish-schedule",
    anchor: "roster",
    title: "Publish a schedule",
    steps: [
      "Review any remaining alerts on Needs attention.",
      "In Roster, click Publish schedule to lock the month against accidental edits.",
    ],
    href: "/roster",
    cta: "Open Roster",
  },
  {
    id: "undo-change",
    anchor: "history",
    title: "Undo a change",
    steps: [
      "Open History under Admin.",
      "Find the manual edit, sick day, or cover assignment you want to revert.",
      "Click Undo this change to restore the previous schedule safely.",
    ],
    href: "/history",
    cta: "Open History",
  },
  {
    id: "assign-task",
    anchor: "tasks",
    title: "Assign a task and track it",
    steps: [
      "Open Tasks and click Assign task.",
      "Pick the brand, priority (Urgent shows an instant pop-up), start date, due date, and planned hours.",
      "Watch the green/orange/red bar as the assignee logs progress and time.",
    ],
    href: "/tasks",
    cta: "Open Tasks",
  },
  {
    id: "give-feedback",
    anchor: "team",
    title: "Give private feedback",
    steps: [
      "Open Team and click the person's card.",
      "Select the Feedback tab inside their profile panel.",
      "Choose Praise, Improvement or General and save — only they and managers see it.",
    ],
    href: "/team",
    cta: "Open Team",
  },
  {
    id: "single-person-brands",
    anchor: "brands",
    title: "Find brands that rely on one person",
    steps: [
      "Open Brands from People and Work.",
      "Click the Relies on one person filter pill to view brands without a backup.",
      "Open any listed brand and add a Free to assign backup in one click.",
    ],
    href: "/brands",
    cta: "Filter risky brands",
  },
  {
    id: "check-in-attendance",
    anchor: "attendance",
    title: "Check in for attendance",
    steps: [
      "Switch to Employee view using the pill in the top bar (or open Attendance).",
      "Click Check in now on your Dashboard or Mark Present on Attendance.",
    ],
    href: "/attendance",
    cta: "Open Attendance",
  },
];

const FEATURE_MAP = [
  { anchor: "overview", name: "Dashboard", href: "/", purpose: "See today's headcount, urgent tasks, sick-day tool, and attendance at a glance.", key: "KPI cards, pod capacity, urgent employee alerts" },
  { anchor: "roster", name: "Roster", href: "/roster", purpose: "Build, edit, inspect and publish monthly schedules across the company.", key: "Month/Week/Day views, icon cells, Key popover" },
  { anchor: "needs-attention", name: "Needs attention", href: "/conflicts", purpose: "Spot uncovered days or missing backups and assign cover in one click.", key: "Plain-English issues, ranked replacements" },
  { anchor: "leave", name: "Leave", href: "/leave", purpose: "Preview time-off impact, review requests, manage comp-offs and holidays.", key: "What-if preview, clean schedule calendar" },
  { anchor: "team", name: "Team", href: "/team", purpose: "Search specialists, see Free to assign capacity and share private feedback.", key: "Instant search, 6-tab profile drawer" },
  { anchor: "brands", name: "Brands", href: "/brands", purpose: "Track brand priorities, live work status, handover notes and backups.", key: "Priority sort, Free to assign first, 4-step wizard" },
  { anchor: "tasks", name: "Tasks", href: "/tasks", purpose: "Assign brand work and track planned vs. actual hours visually.", key: "Green/Orange/Red bar, employee updates" },
  { anchor: "attendance", name: "Attendance", href: "/attendance", purpose: "Record daily check-ins completely separate from planned shifts.", key: "Self check-in, daily register, mini calendar" },
  { anchor: "history", name: "History", href: "/history", purpose: "Audit every schedule and task change with safe one-click Undo.", key: "Who/what/when/why log, transactional Undo" },
  { anchor: "settings", name: "Settings", href: "/settings", purpose: "Switch Manager/Employee views and set your default workspace month.", key: "Role switcher, acting user picker" },
];

const GLOSSARY = [
  { term: "Free to assign", desc: "A team member who is active, not away on leave, and currently under 70% of their daily workload limit." },
  { term: "Pod", desc: "A small team grouping specialists and brands together under one Pod lead." },
  { term: "Nobody covering", desc: "A brand process is open on a day, but no trained person is scheduled to cover it." },
  { term: "Needs one more person", desc: "A brand requires 2+ specialists on a busy day, but fewer than required are assigned." },
  { term: "Comp-off", desc: "A compensatory day off earned when someone works on a public holiday or scheduled rest day." },
  { term: "Draft vs. Published", desc: "Draft schedules allow manual edits and automatic repairs; Published schedules are locked to protect finalized plans." },
  { term: "Attendance vs. Roster", desc: "Roster is the planned shift ahead of time; Attendance records who actually checked in on that day." },
  { term: "Handover card", desc: "Quick contact details, routine tasks and pending escalations so a backup can step in smoothly." },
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
                <p className="mt-2 rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-main)]">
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
            Every shift dot uses a clear icon and hover tooltip instead of letter codes.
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
                    ? "Moon — Week off"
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
                <li>Build, edit &amp; publish rosters</li>
                <li>Add people, pods &amp; brands</li>
                <li>Assign tasks &amp; private feedback</li>
                <li>Preview &amp; approve leave requests</li>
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
                <li>Mark &ldquo;I&apos;m working on this&rdquo; &amp; log hours</li>
                <li>See clean personal schedule calendar</li>
                <li>Read your manager&apos;s feedback</li>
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
              Start on <strong>Dashboard</strong> to scan today&apos;s team, risks and check-in summary.
            </li>
            <li>
              Open <strong>Roster</strong> and try the <strong>Month / Week / Day</strong> toggle and <strong>Key</strong> popover.
            </li>
            <li>
              Visit <strong>Needs attention</strong> to assign a suggested backup in one click.
            </li>
            <li>
              Open <strong>Team</strong>, tap a card, check <strong>Free to assign</strong> capacity and send Praise/Improvement feedback.
            </li>
            <li>
              Switch to <strong>Employee view</strong> in the top bar (pick <em>Manish Tiwari</em>) to see the Urgent task pop-up, check-in button, and private feedback.
            </li>
          </ol>
        </div>
      </section>
    </div>
  );
}
