"use client";

import React from "react";
import Link from "next/link";
import { HelpCircle, CalendarRange, CheckSquare, ClipboardCheck, ShieldAlert } from "lucide-react";

const GUIDES = [
  {
    icon: CalendarRange,
    title: "Monthly Roster & Deterministic Scheduling",
    desc: "Generate a draft roster for any month on the Roster page. Manual edits trigger instant conflict re-validation and preserve overrides during automatic repairs.",
    href: "/roster",
    cta: "Open Roster",
  },
  {
    icon: CheckSquare,
    title: "Task Tracking & Duration Visualization",
    desc: "Create brand-linked tasks with deadlines and estimates. The duration bar displays planned time (Green), actual overrun (Orange), and unstarted status (Red).",
    href: "/tasks",
    cta: "Open Tasks",
  },
  {
    icon: ClipboardCheck,
    title: "Attendance vs. Roster Status",
    desc: "Roster W only indicates a scheduled working shift. Actual presence is tracked separately via Employee Check-In or Manager Attendance marking.",
    href: "/attendance",
    cta: "Open Attendance",
  },
  {
    icon: ShieldAlert,
    title: "Coverage Risks, Leave Simulator & Undo",
    desc: "Use the Leave page to preview coverage impacts with the read-only What-If Simulator, or visit History to inspect changes and perform transactional Undo.",
    href: "/leave",
    cta: "Open Leave & Simulator",
  },
];

export default function HelpPage() {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <div className="inline-flex items-center gap-2 rounded-full bg-[#55D99A]/20 px-3 py-1 text-xs font-semibold text-[#065F46]">
          <HelpCircle className="h-3.5 w-3.5" />
          Help &amp; Operations Guide
        </div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900">
          Using RosterOps
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Quick reference for roster status codes, constraints, task tracking, and attendance workflows.
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2">
        {GUIDES.map((g) => {
          const Icon = g.icon;
          return (
            <div
              key={g.title}
              className="rounded-2xl border border-[#E9EBEA] bg-white p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5F6F5] text-zinc-900">
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="mt-3 text-sm font-semibold text-zinc-900">{g.title}</h2>
                <p className="mt-1 text-xs text-zinc-600 leading-relaxed">{g.desc}</p>
              </div>
              <Link
                href={g.href}
                className="mt-4 inline-flex items-center text-xs font-semibold text-[#065F46] hover:underline"
              >
                {g.cta} →
              </Link>
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-[#E9EBEA] bg-white p-6">
        <h2 className="text-sm font-semibold text-zinc-900">
          Roster Status Code Legend
        </h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-5 text-xs">
          <div className="rounded-xl bg-[#F5F6F5] p-3">
            <p className="font-bold text-zinc-900">W — Working</p>
            <p className="mt-0.5 text-zinc-500">Scheduled to cover assigned brands</p>
          </div>
          <div className="rounded-xl bg-[#F5F6F5] p-3">
            <p className="font-bold text-zinc-900">WO — Weekly Off</p>
            <p className="mt-0.5 text-zinc-500">Scheduled rest day (min 1/week)</p>
          </div>
          <div className="rounded-xl bg-[#F5F6F5] p-3">
            <p className="font-bold text-zinc-900">L — Leave</p>
            <p className="mt-0.5 text-zinc-500">Approved planned, sick, or comp leave</p>
          </div>
          <div className="rounded-xl bg-[#F5F6F5] p-3">
            <p className="font-bold text-zinc-900">CO — Comp-Off</p>
            <p className="mt-0.5 text-zinc-500">Earned or redeemed extra-day off</p>
          </div>
          <div className="rounded-xl bg-[#F5F6F5] p-3">
            <p className="font-bold text-zinc-900">H — Holiday</p>
            <p className="mt-0.5 text-zinc-500">Public holiday rest day</p>
          </div>
        </div>
      </section>
    </div>
  );
}
