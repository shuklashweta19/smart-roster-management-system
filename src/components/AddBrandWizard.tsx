"use client";

import React, { useEffect, useState } from "react";
import { X, ArrowRight, ArrowLeft, CheckCircle2, Globe } from "lucide-react";
import { CALENDAR_TYPE_LABELS } from "@/lib/types";
import { fetchJsonCached, invalidateCacheDomains } from "@/lib/clientCache";
import type { BrandPriority } from "@prisma/client";

interface PodOption {
  id: string;
  name: string;
}

interface ProcessOption {
  id: string;
  code: string;
  name: string;
  defaultWorkloadWeight: number;
}

interface BandwidthEmployee {
  id: string;
  name: string;
  employeeCode: string | null;
  isActive: boolean;
  onApprovedLeave: boolean;
  activeWorkload: number;
  dailyWorkloadLimit: number;
  remainingBandwidth: number;
  availablePercent: number;
  isFreeToAssign: boolean;
  skills: Array<{ processId: string }>;
}

export function AddBrandWizard({
  open,
  pods,
  processes,
  onClose,
  onCreated,
}: {
  open: boolean;
  pods: PodOption[];
  processes: ProcessOption[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [bwEmployees, setBwEmployees] = useState<BandwidthEmployee[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [description, setDescription] = useState("");
  const [podId, setPodId] = useState("");
  const [priority, setPriority] = useState<BrandPriority>("MEDIUM");
  const [contactName, setContactName] = useState("");
  const [contactChannel, setContactChannel] = useState("");

  const [selectedProcesses, setSelectedProcesses] = useState<
    Record<
      string,
      {
        enabled: boolean;
        calendarType: "DAYS_365" | "DAILY_EXCEPT_HOLIDAYS" | "OFF_SUNDAYS_AND_HOLIDAYS";
        minStaff: number;
        primaryId: string;
        backupId: string;
      }
    >
  >({});

  useEffect(() => {
    if (!open) return;
    let active = true;
    const t = setTimeout(() => {
      if (!active) return;
      setStep(1);
      setError(null);
      setPriority("MEDIUM");
      const initial: typeof selectedProcesses = {};
      for (const p of processes) {
        initial[p.id] = {
          enabled: true,
          calendarType: "DAYS_365",
          minStaff: 1,
          primaryId: "",
          backupId: "",
        };
      }
      setSelectedProcesses(initial);
    }, 0);

    fetchJsonCached<{ employees?: BandwidthEmployee[] }>("/api/bandwidth", {
      key: "bandwidth:today",
      staleAfterMs: 30_000,
    })
      .then((d) => {
        if (active) setBwEmployees(d.employees ?? []);
      })
      .catch(() => {});

    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [open, processes]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const enabledList = processes.filter((p) => selectedProcesses[p.id]?.enabled);

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const processAllocations = enabledList.map((p) => {
        const cfg = selectedProcesses[p.id];
        return {
          processId: p.id,
          calendarType: cfg.calendarType,
          minStaff: cfg.minStaff,
          primaryEmployeeIds: cfg.primaryId ? [cfg.primaryId] : [],
          backupEmployeeIds: cfg.backupId ? [cfg.backupId] : [],
        };
      });

      const res = await fetch("/api/brands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          websiteUrl: websiteUrl.trim() || null,
          description: description.trim() || null,
          podId: podId || null,
          priority,
          contactName: contactName.trim() || null,
          contactChannel: contactChannel.trim() || null,
          processAllocations,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not add brand.");
      } else {
        setName("");
        setWebsiteUrl("");
        setDescription("");
        setContactName("");
        setContactChannel("");
        invalidateCacheDomains([
          "brands",
          "bandwidth",
          "employees",
          "roster",
          "overview",
          "insights",
        ]);
        onCreated();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Add brand wizard"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">Add a brand</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Step {step} of 4 —{" "}
              {step === 1
                ? "Basic details & priority"
                : step === 2
                ? "Processes & schedule rules"
                : step === 3
                ? "Assign people (Free to assign shown first)"
                : "Review & save"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wizard"
            className="rounded-full p-1.5 text-zinc-400 hover:bg-[var(--bg-page)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2">
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-full ${
                s <= step ? "bg-[var(--accent-primary)]" : "bg-[var(--accent-soft)]"
              }`}
            />
          ))}
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-[var(--status-gap-bg)] px-3.5 py-2.5 text-xs text-[var(--status-gap-text)]">
            {error}
          </div>
        )}

        {step === 1 && (
          <div className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Brand name <span className="text-red-600">*</span>
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. AuraGlow Botanicals"
                  className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Website URL <span className="text-zinc-400 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full rounded-xl border border-[var(--border-subtle)] pl-9 pr-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Notes <span className="text-zinc-400 font-normal">(Optional)</span>
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short summary for the team..."
                className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as BrandPriority)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm bg-white"
                >
                  <option value="URGENT">Urgent</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Normal</option>
                  <option value="LOW">Low</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Pod
                </label>
                <select
                  value={podId}
                  onChange={(e) => setPodId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm bg-white"
                >
                  <option value="">No Pod</option>
                  {pods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Contact <span className="text-zinc-400 font-normal">(Optional)</span>
                </label>
                <input
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Founder / POC"
                  className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Channel <span className="text-zinc-400 font-normal">(Optional)</span>
                </label>
                <input
                  value={contactChannel}
                  onChange={(e) => setContactChannel(e.target.value)}
                  placeholder="Slack #brand"
                  className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-5 space-y-3">
            <p className="text-xs text-zinc-500">
              Choose which processes this brand uses and when they run.
            </p>
            {processes.map((proc) => {
              const cfg = selectedProcesses[proc.id];
              if (!cfg) return null;
              return (
                <div
                  key={proc.id}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    cfg.enabled
                      ? "border-[var(--border-subtle)] bg-white"
                      : "border-[var(--border-subtle)] bg-[var(--bg-page)] opacity-65"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-zinc-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cfg.enabled}
                        onChange={(e) =>
                          setSelectedProcesses((prev) => ({
                            ...prev,
                            [proc.id]: { ...prev[proc.id], enabled: e.target.checked },
                          }))
                        }
                        className="h-4 w-4 rounded"
                      />
                      {proc.name} ({proc.code})
                    </label>

                    {cfg.enabled && (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`${proc.code} calendar`}
                          value={cfg.calendarType}
                          onChange={(e) =>
                            setSelectedProcesses((prev) => ({
                              ...prev,
                              [proc.id]: {
                                ...prev[proc.id],
                                calendarType: e.target.value as typeof cfg.calendarType,
                              },
                            }))
                          }
                          className="rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-xs bg-white"
                        >
                          {Object.entries(CALENDAR_TYPE_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                        <label className="text-xs text-zinc-500">Min people:</label>
                        <input
                          type="number"
                          min={1}
                          max={5}
                          value={cfg.minStaff}
                          onChange={(e) =>
                            setSelectedProcesses((prev) => ({
                              ...prev,
                              [proc.id]: {
                                ...prev[proc.id],
                                minStaff: Math.max(1, Number(e.target.value) || 1),
                              },
                            }))
                          }
                          className="w-16 rounded-full border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs text-center"
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {step === 3 && (
          <div className="mt-5 space-y-3">
            <p className="text-xs text-zinc-500">
              People <strong>Free to assign</strong> (&lt;70% loaded) are shown first. Anyone over their daily limit is blocked automatically.
            </p>
            {enabledList.map((proc) => {
              const cfg = selectedProcesses[proc.id];
              const qualified = bwEmployees.filter(
                (e) => e.isActive && e.skills.some((s) => s.processId === proc.id)
              );
              return (
                <div
                  key={proc.id}
                  className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-2.5"
                >
                  <p className="text-xs font-bold text-zinc-900">
                    {proc.name} ({proc.code}) · {proc.defaultWorkloadWeight} load unit
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-600 mb-1">
                        Primary person
                      </label>
                      <select
                        value={cfg.primaryId}
                        onChange={(e) =>
                          setSelectedProcesses((prev) => ({
                            ...prev,
                            [proc.id]: { ...prev[proc.id], primaryId: e.target.value },
                          }))
                        }
                        className="w-full rounded-xl border border-[var(--border-subtle)] px-2.5 py-2 text-xs bg-white"
                      >
                        <option value="">Assign later</option>
                        {qualified.map((e) => (
                          <option
                            key={e.id}
                            value={e.id}
                            disabled={e.remainingBandwidth < proc.defaultWorkloadWeight}
                          >
                            {e.isFreeToAssign ? "★ Free: " : ""}
                            {e.name} ({e.availablePercent}% free · {e.activeWorkload}/
                            {e.dailyWorkloadLimit})
                            {e.remainingBandwidth < proc.defaultWorkloadWeight
                              ? " [At limit]"
                              : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-600 mb-1">
                        Named backup
                      </label>
                      <select
                        value={cfg.backupId}
                        onChange={(e) =>
                          setSelectedProcesses((prev) => ({
                            ...prev,
                            [proc.id]: { ...prev[proc.id], backupId: e.target.value },
                          }))
                        }
                        className="w-full rounded-xl border border-[var(--border-subtle)] px-2.5 py-2 text-xs bg-white"
                      >
                        <option value="">No backup yet</option>
                        {qualified
                          .filter((e) => e.id !== cfg.primaryId)
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.isFreeToAssign ? "★ Free: " : ""}
                              {e.name} ({e.availablePercent}% free)
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {step === 4 && (
          <div className="mt-5 space-y-4 text-xs">
            <div className="rounded-2xl bg-[var(--bg-page)] p-4 space-y-1.5">
              <p className="text-sm font-bold text-zinc-900">
                {name} ({priority === "MEDIUM" ? "Normal" : priority} priority)
              </p>
              {websiteUrl && <p className="text-zinc-600">Website: {websiteUrl}</p>}
              {description && <p className="text-zinc-600">{description}</p>}
              <p className="text-zinc-500">
                Pod: {pods.find((p) => p.id === podId)?.name ?? "None"} · Contact:{" "}
                {contactName || "—"}
              </p>
            </div>
            <div className="space-y-2">
              <p className="font-bold text-zinc-900">
                Processes ({enabledList.length})
              </p>
              {enabledList.map((p) => {
                const cfg = selectedProcesses[p.id];
                const prim = bwEmployees.find((e) => e.id === cfg.primaryId)?.name;
                const bkp = bwEmployees.find((e) => e.id === cfg.backupId)?.name;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2"
                  >
                    <span className="font-medium text-zinc-800">
                      {p.code} (Min {cfg.minStaff})
                    </span>
                    <span className="text-zinc-600">
                      Primary: {prim ?? "None"} · Backup: {bkp ?? "None"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between pt-4 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => {
              if (step === 1) onClose();
              else setStep((s) => (s - 1) as typeof step);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-[var(--bg-page)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {step === 1 ? "Cancel" : "Back"}
          </button>

          {step < 4 ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                if (step === 1 && !name.trim()) {
                  setError("Please enter a brand name.");
                  return;
                }
                if (step === 2 && enabledList.length === 0) {
                  setError("Choose at least one process.");
                  return;
                }
                setStep((s) => (s + 1) as typeof step);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-5 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
            >
              Next
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-5 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Adding..." : "Save brand"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
