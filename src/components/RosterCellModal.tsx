"use client";

import React, { useState } from "react";
import { AlertTriangle, Lock } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { CollapsibleSection, SidePanel } from "./SidePanel";

export type DayStatusCode = "W" | "WO" | "L" | "H" | "CO";

export interface ModalEmployee {
  id: string;
  name: string;
  pod: { id: string; name: string } | null;
  dailyWorkloadLimit: number;
  skills: Array<{ processId: string }>;
}

export interface ModalBrandProcess {
  id: string;
  brandId: string;
  brandName: string;
  processId: string;
  processCode: string;
  processName: string;
  workloadWeight: number;
}

export interface ModalConflict {
  date: string;
  conflictType: string;
  severity: "GAP" | "AT_RISK" | "INFO";
  title: string;
  explanation: string;
  employeeId?: string | null;
  brandProcessId?: string | null;
}

interface RosterCellModalProps {
  monthKey: string;
  dateStr: string;
  employee: ModalEmployee;
  initialStatus: DayStatusCode;
  initialNotes: string;
  isManualOverride: boolean;
  initialAssignedBpIds: string[];
  allBrandProcesses: ModalBrandProcess[];
  conflictsForCell: ModalConflict[];
  canEdit: boolean;
  isPublished: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const STATUS_OPTIONS: Array<{ code: DayStatusCode; label: string }> = [
  { code: "W", label: "W — Working" },
  { code: "WO", label: "WO — Weekly Off" },
  { code: "L", label: "L — Approved / Planned Leave" },
  { code: "H", label: "H — Public Holiday Off" },
  { code: "CO", label: "CO — Comp-Off Redeemed" },
];

export function RosterCellModal({
  monthKey,
  dateStr,
  employee,
  initialStatus,
  initialNotes,
  isManualOverride,
  initialAssignedBpIds,
  allBrandProcesses,
  conflictsForCell,
  canEdit,
  isPublished,
  onClose,
  onSaved,
}: RosterCellModalProps) {
  const [statusCode, setStatusCode] = useState<DayStatusCode>(initialStatus);
  const [selectedBpIds, setSelectedBpIds] = useState<string[]>(initialAssignedBpIds);
  const [notes, setNotes] = useState(initialNotes);
  const [reason, setReason] = useState("");
  const [bpSearch, setBpSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const skillSet = new Set(employee.skills.map((s) => s.processId));
  const qualifiedBps = allBrandProcesses.filter((bp) => skillSet.has(bp.processId));
  const visibleBps = qualifiedBps.filter((bp) => {
    if (!bpSearch.trim()) return true;
    const q = bpSearch.toLowerCase();
    return (
      bp.brandName.toLowerCase().includes(q) ||
      bp.processCode.toLowerCase().includes(q)
    );
  });

  const plannedWorkload =
    statusCode === "W"
      ? selectedBpIds.reduce((sum, id) => {
          const bp = allBrandProcesses.find((b) => b.id === id);
          return sum + (bp?.workloadWeight ?? 1);
        }, 0)
      : 0;
  const overWorkload = plannedWorkload > employee.dailyWorkloadLimit;

  const toggleBp = (bpId: string) => {
    setSelectedBpIds((prev) =>
      prev.includes(bpId) ? prev.filter((id) => id !== bpId) : [...prev, bpId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/roster/cell", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: "Manager",
          actorName: "Operations Manager",
          monthKey,
          employeeId: employee.id,
          date: dateStr,
          statusCode,
          notes,
          brandProcessIds: statusCode === "W" ? selectedBpIds : [],
          reason: reason.trim() || "Manual roster cell update",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? "Failed to update roster cell.");
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save cell.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel
      title={`${employee.name} — ${dateStr}`}
      subtitle={`${employee.pod?.name ?? "No Pod"} · Daily limit ${employee.dailyWorkloadLimit}`}
      badges={
        <>
          {isManualOverride && <StatusBadge status="info" label="Manual edit" />}
          {isPublished && <StatusBadge status="covered" label="Published" />}
        </>
      }
      summaryFacts={[
        { label: "Shift status", value: statusCode },
        {
          label: "Working load",
          value: `${plannedWorkload} of ${employee.dailyWorkloadLimit}`,
        },
        {
          label: "Issues",
          value: conflictsForCell.length === 0 ? "None" : `${conflictsForCell.length} flagged`,
        },
      ]}
      maxWidthClass="max-w-lg"
      onClose={onClose}
      onSubmit={handleSave}
      secondaryFooter={
        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[14px] font-medium text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
        >
          Close
        </button>
      }
      primaryFooter={
        canEdit ? (
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
          >
            {saving ? "Saving & Validating..." : "Save & Re-Validate"}
          </button>
        ) : undefined
      }
    >
      {isPublished && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[15px] text-amber-900">
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            This schedule is <strong>Published</strong>. Reopen it as a draft if you need to make changes.
          </span>
        </div>
      )}

      {conflictsForCell.length > 0 && (
        <div className="space-y-1.5 rounded-2xl border border-red-200 bg-red-50/70 p-4">
          <p className="text-[15px] font-semibold text-red-900 flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-red-700" aria-hidden="true" />
            Needs attention on this day
          </p>
          <ul className="space-y-1 text-[14px] text-red-800">
            {conflictsForCell.map((c, idx) => (
              <li key={`${c.conflictType}-${idx}`}>
                <strong>{c.title}:</strong> {c.explanation}
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-800"
        >
          {error}
        </div>
      )}

      <CollapsibleSection title="Overview & shift" defaultOpen>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cell-status" className="block text-[14px] font-semibold text-zinc-700">
              Day status
            </label>
            <select
              id="cell-status"
              disabled={!canEdit}
              value={statusCode}
              onChange={(e) => setStatusCode(e.target.value as DayStatusCode)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-[15px] disabled:bg-slate-100"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cell-notes" className="block text-[14px] font-semibold text-slate-700">
              Cell note (optional)
            </label>
            <input
              id="cell-notes"
              disabled={!canEdit}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Covering GlowSkin CS"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-[15px] disabled:bg-slate-100"
            />
          </div>
        </div>

        {canEdit && (
          <div>
            <label htmlFor="cell-reason" className="block text-[14px] font-semibold text-slate-700">
              Reason for change (saved in History)
            </label>
            <input
              id="cell-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Swap weekly off to cover sale weekend"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-[15px]"
            />
          </div>
        )}
      </CollapsibleSection>

      {statusCode === "W" && (
        <CollapsibleSection
          title="Processes & brand assignments"
          badge={selectedBpIds.length}
          defaultOpen={false}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] text-[var(--text-muted)]">
              Choose qualified processes for this day.
            </p>
            <StatusBadge
              status={overWorkload ? "gap" : "covered"}
              label={`Load: ${plannedWorkload} of ${employee.dailyWorkloadLimit}`}
            />
          </div>
          {overWorkload && (
            <p className="text-[14px] text-red-700">
              Heads up: this goes over {employee.name}&apos;s daily limit and will show under Needs attention.
            </p>
          )}

          <input
            type="search"
            placeholder="Filter qualified brands..."
            aria-label="Filter qualified brand-processes"
            value={bpSearch}
            onChange={(e) => setBpSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-[15px]"
          />

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
            {visibleBps.length === 0 ? (
              <p className="p-3 text-[14px] text-slate-500">
                No qualified brand-processes match.
              </p>
            ) : (
              visibleBps.map((bp) => {
                const checked = selectedBpIds.includes(bp.id);
                return (
                  <label
                    key={bp.id}
                    className="flex items-center justify-between px-3.5 py-2.5 text-[15px] hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={checked}
                        onChange={() => toggleBp(bp.id)}
                        className="rounded border-[var(--border-subtle)] text-[var(--status-covered)]"
                      />
                      <span className="font-medium text-[var(--text-main)]">
                        {bp.brandName}
                      </span>
                      <span className="font-mono text-xs font-bold text-[var(--status-covered)]">
                        {bp.processCode}
                      </span>
                    </span>
                    <span className="text-[13px] text-slate-500">
                      +{bp.workloadWeight} load
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </CollapsibleSection>
      )}
    </SidePanel>
  );
}
