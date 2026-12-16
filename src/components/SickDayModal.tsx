"use client";

import React, { useEffect, useState } from "react";
import { X, Thermometer, CheckCircle2, AlertTriangle } from "lucide-react";
import { HandoverCard, HandoverBrandData } from "./HandoverCard";
import { StatusBadge } from "./StatusBadge";
import { invalidateCacheDomains } from "@/lib/clientCache";

interface SuggestionItem {
  employeeId: string;
  employeeName: string;
  score: number;
  projectedLoad: number;
  dailyWorkloadLimit: number;
  requiresWoSwap: boolean;
  reasons: string[];
}

interface AffectedItem {
  brandProcessId: string;
  brandId: string;
  brandName: string;
  processCode: string;
  processName: string;
  handover: HandoverBrandData | null;
  suggestions: SuggestionItem[];
}

interface PreviewResponse {
  employeeName: string;
  date: string;
  monthKey: string;
  rosterStatus: "DRAFT" | "PUBLISHED";
  affectedItems: AffectedItem[];
}

export function SickDayModal({
  employees,
  onClose,
  onConfirmed,
}: {
  employees: Array<{ id: string; name: string; podName: string | null }>;
  onClose: () => void;
  onConfirmed: () => Promise<void>;
}) {
  const [employeeId, setEmployeeId] = useState(employees[0]?.id ?? "");
  const [dateStr, setDateStr] = useState("2026-12-14");
  const [reason, setReason] = useState("Reported sick day");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [coverChoices, setCoverChoices] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handlePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setPreview(null);
    try {
      const res = await fetch("/api/sick-day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "preview",
          employeeId,
          date: dateStr,
          reason,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to preview sick day.");
      setPreview(json);
      const defaults: Record<string, string> = {};
      for (const item of json.affectedItems as AffectedItem[]) {
        if (item.suggestions[0]) {
          defaults[item.brandProcessId] = item.suggestions[0].employeeId;
        }
      }
      setCoverChoices(defaults);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to preview sick day.");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    setConfirming(true);
    setError(null);
    try {
      const res = await fetch("/api/sick-day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "confirm",
          actorRole: "Manager",
          actorName: "Operations Manager",
          employeeId,
          date: dateStr,
          reason,
          coverChoices,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to confirm sick day.");
      invalidateCacheDomains(["all"]);
      await onConfirmed();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to confirm sick day.");
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sickday-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <Thermometer className="h-5 w-5 text-[var(--status-gap)]" aria-hidden="true" />
            <h2 id="sickday-title" className="text-lg font-medium text-[var(--text-main)]">
              One-Tap Sick Day &amp; Instant Cover
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handlePreview} className="grid gap-3 sm:grid-cols-3 items-end">
          <div>
            <label htmlFor="sd-emp" className="block text-xs font-medium text-[var(--text-muted)]">
              Employee
            </label>
            <select
              id="sd-emp"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-sm"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} {emp.podName ? `(${emp.podName})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sd-date" className="block text-xs font-medium text-[var(--text-muted)]">
              Sick Date
            </label>
            <input
              id="sd-date"
              type="date"
              required
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-full bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Checking..." : "Check Affected Brands"}
          </button>
        </form>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            {error}
          </div>
        )}

        {preview && (
          <div className="space-y-4 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">
                Impact for {preview.employeeName} on {preview.date}
              </p>
              <StatusBadge
                status={preview.affectedItems.length > 0 ? "at_risk" : "covered"}
                label={`${preview.affectedItems.length} ${
                  preview.affectedItems.length === 1 ? "process" : "processes"
                } affected`}
              />
            </div>

            {preview.rosterStatus === "PUBLISHED" && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  This month&apos;s roster is <strong>Published</strong>. Reopen it as Draft on the Roster page to confirm changes.
                </span>
              </div>
            )}

            {preview.affectedItems.length === 0 ? (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                {preview.employeeName} has no assigned brand duties on {preview.date}. Confirming will record an approved sick day safely.
              </p>
            ) : (
              <div className="space-y-3">
                {preview.affectedItems.map((item) => (
                  <div
                    key={item.brandProcessId}
                    className="rounded-xl border border-slate-200 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-main)]">
                        {item.brandName} ·{" "}
                        <span className="font-mono text-[var(--status-covered)]">
                          {item.processCode}
                        </span>
                      </span>
                      {item.suggestions.length > 0 ? (
                        <StatusBadge status="covered" label="Cover Available" />
                      ) : (
                        <StatusBadge status="gap" label="No Qualified Cover" />
                      )}
                    </div>

                    {item.suggestions.length > 0 && (
                      <div>
                        <label
                          htmlFor={`cover-${item.brandProcessId}`}
                          className="block text-xs font-medium text-slate-700"
                        >
                          Select Replacement (Ranked by Backup, Pod, Workload &amp; Fairness)
                        </label>
                        <select
                          id={`cover-${item.brandProcessId}`}
                          value={coverChoices[item.brandProcessId] ?? ""}
                          onChange={(e) =>
                            setCoverChoices((prev) => ({
                              ...prev,
                              [item.brandProcessId]: e.target.value,
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          {item.suggestions.map((s, idx) => (
                            <option key={s.employeeId} value={s.employeeId}>
                              #{idx + 1} {s.employeeName} (Score {s.score}) —{" "}
                              {s.reasons.join(", ")}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {item.handover && (
                      <HandoverCard
                        brand={item.handover}
                        processesLabel={item.processCode}
                        canEdit={true}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            <div>
              <label htmlFor="sd-reason" className="block text-xs font-medium text-slate-700">
                Sick-Day Note
              </label>
              <input
                id="sd-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirming || preview.rosterStatus === "PUBLISHED"}
                onClick={handleConfirm}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {confirming ? "Applying..." : "Confirm Sick Day & Assign Cover"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
