"use client";

import React, { useState } from "react";
import { X, AlertTriangle, Lock } from "lucide-react";
import { StatusBadge } from "./StatusBadge";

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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cell-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <form
        onSubmit={handleSave}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 id="cell-modal-title" className="text-lg font-semibold text-slate-900">
              {employee.name} — {dateStr}
            </h2>
            <p className="text-xs text-slate-500">
              {employee.pod?.name ?? "No Pod"} · Daily limit: {employee.dailyWorkloadLimit}{" "}
              units
              {isManualOverride && " · Manual Override"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {isPublished && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              This roster is <strong>PUBLISHED</strong>. Move it back to Draft to edit cells.
            </span>
          </div>
        )}

        {conflictsForCell.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-red-200 bg-red-50/70 p-3">
            <p className="text-xs font-semibold text-red-900 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-red-700" aria-hidden="true" />
              Active Conflicts on This Cell
            </p>
            <ul className="space-y-1 text-xs text-red-800">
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
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            {error}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="cell-status" className="block text-xs font-medium text-slate-700">
              Day Status Code
            </label>
            <select
              id="cell-status"
              disabled={!canEdit}
              value={statusCode}
              onChange={(e) => setStatusCode(e.target.value as DayStatusCode)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cell-notes" className="block text-xs font-medium text-slate-700">
              Cell Note (optional)
            </label>
            <input
              id="cell-notes"
              disabled={!canEdit}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Covering GlowSkin CS"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            />
          </div>
        </div>

        {statusCode === "W" && (
          <div className="space-y-2 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800">
                Qualified Brand-Process Assignments
              </p>
              <StatusBadge
                status={overWorkload ? "gap" : "covered"}
                label={`Workload: ${plannedWorkload} / ${employee.dailyWorkloadLimit}`}
              />
            </div>
            {overWorkload && (
              <p className="text-xs text-red-700">
                Warning: saving this workload exceeds {employee.name}&apos;s daily limit and will flag an EXCESS_WORKLOAD conflict.
              </p>
            )}

            <input
              type="search"
              placeholder="Filter qualified brand-processes..."
              aria-label="Filter qualified brand-processes"
              value={bpSearch}
              onChange={(e) => setBpSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />

            <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
              {visibleBps.length === 0 ? (
                <p className="p-3 text-xs text-slate-500">
                  No qualified brand-processes match.
                </p>
              ) : (
                visibleBps.map((bp) => {
                  const checked = selectedBpIds.includes(bp.id);
                  return (
                    <label
                      key={bp.id}
                      className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={checked}
                          onChange={() => toggleBp(bp.id)}
                          className="rounded border-slate-300 text-[#065F46]"
                        />
                        <span className="font-medium text-slate-900">
                          {bp.brandName}
                        </span>
                        <span className="font-mono text-[11px] text-[#065F46]">
                          {bp.processCode}
                        </span>
                      </span>
                      <span className="text-slate-500">+{bp.workloadWeight}u</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        )}

        {canEdit && (
          <div>
            <label htmlFor="cell-reason" className="block text-xs font-medium text-slate-700">
              Reason for Change (recorded in History)
            </label>
            <input
              id="cell-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Swap weekly off to cover sale weekend"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          {canEdit && (
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#111111] px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {saving ? "Saving & Validating..." : "Save & Re-Validate"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
