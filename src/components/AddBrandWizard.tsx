"use client";

import React, { useEffect, useState } from "react";
import { X, ArrowRight, ArrowLeft, CheckCircle2, Globe } from "lucide-react";
import { CALENDAR_TYPE_LABELS } from "@/lib/types";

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

  // Step 1: Basic Info
  const [name, setName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [description, setDescription] = useState("");
  const [podId, setPodId] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactChannel, setContactChannel] = useState("");

  // Step 2: Operations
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

    fetch("/api/bandwidth")
      .then((r) => (r.ok ? r.json() : { employees: [] }))
      .then((d) => {
        if (active) setBwEmployees(d.employees ?? []);
      })
      .catch(() => {});

    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [open, processes]);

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
          contactName: contactName.trim() || null,
          contactChannel: contactChannel.trim() || null,
          processAllocations,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to create brand.");
      } else {
        setName("");
        setWebsiteUrl("");
        setDescription("");
        setContactName("");
        setContactChannel("");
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
      aria-label="Add brand or website wizard"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[#E9EBEA] bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-[#E9EBEA]">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">
              Add Brand / Website
            </h2>
            <p className="text-xs text-zinc-500">
              Step {step} of 4 —{" "}
              {step === 1
                ? "Basic Information"
                : step === 2
                ? "Operational Processes & Calendar"
                : step === 3
                ? "Employee Allocation (Qualified & Capacity Checked)"
                : "Review & Confirm"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wizard"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="mt-4 grid grid-cols-4 gap-2">
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-full ${
                s <= step ? "bg-[#55D99A]" : "bg-zinc-200"
              }`}
            />
          ))}
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* STEP 1: Basic Info */}
        {step === 1 && (
          <div className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Brand Name <span className="text-red-600">*</span>
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., AuraGlow Botanicals"
                  className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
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
                    className="w-full rounded-xl border border-[#E9EBEA] pl-9 pr-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Brand Description <span className="text-zinc-400 font-normal">(Optional)</span>
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief note on category, tone, or key SLAs..."
                className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Assigned Pod
                </label>
                <select
                  value={podId}
                  onChange={(e) => setPodId(e.target.value)}
                  className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm bg-white"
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
                  Contact Name <span className="text-zinc-400 font-normal">(Optional)</span>
                </label>
                <input
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Client founder / lead"
                  className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Contact Channel <span className="text-zinc-400 font-normal">(Optional)</span>
                </label>
                <input
                  value={contactChannel}
                  onChange={(e) => setContactChannel(e.target.value)}
                  placeholder="Slack #brand / WhatsApp"
                  className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: Operations */}
        {step === 2 && (
          <div className="mt-5 space-y-3">
            <p className="text-xs text-zinc-500">
              Select the operational processes this brand runs and their operating calendar.
            </p>
            {processes.map((proc) => {
              const cfg = selectedProcesses[proc.id];
              if (!cfg) return null;
              return (
                <div
                  key={proc.id}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    cfg.enabled ? "border-[#E9EBEA] bg-white" : "border-[#E9EBEA] bg-[#F5F6F5] opacity-70"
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
                        className="h-4 w-4 rounded accent-[#111111]"
                      />
                      {proc.code} — {proc.name}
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
                          className="rounded-xl border border-[#E9EBEA] px-2.5 py-1.5 text-xs bg-white"
                        >
                          {Object.entries(CALENDAR_TYPE_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                        <label className="text-xs text-zinc-500">Min staff:</label>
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
                          className="w-16 rounded-xl border border-[#E9EBEA] px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* STEP 3: Employee Allocation */}
        {step === 3 && (
          <div className="mt-5 space-y-3">
            <p className="text-xs text-zinc-500">
              Assign primary and backup specialists. Only active employees qualified for each process are listed, alongside their remaining capacity.
            </p>
            {enabledList.map((proc) => {
              const cfg = selectedProcesses[proc.id];
              const qualified = bwEmployees.filter(
                (e) => e.isActive && e.skills.some((s) => s.processId === proc.id)
              );
              return (
                <div
                  key={proc.id}
                  className="rounded-2xl border border-[#E9EBEA] p-4 space-y-2.5"
                >
                  <p className="text-xs font-bold text-zinc-900">
                    {proc.code} — {proc.name} (Weight {proc.defaultWorkloadWeight})
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                        Primary Specialist
                      </label>
                      <select
                        value={cfg.primaryId}
                        onChange={(e) =>
                          setSelectedProcesses((prev) => ({
                            ...prev,
                            [proc.id]: { ...prev[proc.id], primaryId: e.target.value },
                          }))
                        }
                        className="w-full rounded-xl border border-[#E9EBEA] px-2.5 py-2 text-xs bg-white"
                      >
                        <option value="">Assign later</option>
                        {qualified.map((e) => (
                          <option
                            key={e.id}
                            value={e.id}
                            disabled={e.remainingBandwidth < proc.defaultWorkloadWeight}
                          >
                            {e.name} · {e.availablePercent}% free ({e.activeWorkload}/
                            {e.dailyWorkloadLimit})
                            {e.onApprovedLeave ? " [On Leave]" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                        Named Backup
                      </label>
                      <select
                        value={cfg.backupId}
                        onChange={(e) =>
                          setSelectedProcesses((prev) => ({
                            ...prev,
                            [proc.id]: { ...prev[proc.id], backupId: e.target.value },
                          }))
                        }
                        className="w-full rounded-xl border border-[#E9EBEA] px-2.5 py-2 text-xs bg-white"
                      >
                        <option value="">No backup yet</option>
                        {qualified
                          .filter((e) => e.id !== cfg.primaryId)
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.name} · {e.availablePercent}% free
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

        {/* STEP 4: Review */}
        {step === 4 && (
          <div className="mt-5 space-y-4 text-xs">
            <div className="rounded-2xl bg-[#F5F6F5] p-4 space-y-1.5">
              <p className="text-sm font-bold text-zinc-900">{name}</p>
              {websiteUrl && <p className="text-zinc-600">Website: {websiteUrl}</p>}
              {description && <p className="text-zinc-600">{description}</p>}
              <p className="text-zinc-500">
                Pod: {pods.find((p) => p.id === podId)?.name ?? "None"} · Contact:{" "}
                {contactName || "—"} ({contactChannel || "—"})
              </p>
            </div>
            <div className="space-y-2">
              <p className="font-semibold text-zinc-900">
                Enabled Processes ({enabledList.length})
              </p>
              {enabledList.map((p) => {
                const cfg = selectedProcesses[p.id];
                const prim = bwEmployees.find((e) => e.id === cfg.primaryId)?.name;
                const bkp = bwEmployees.find((e) => e.id === cfg.backupId)?.name;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-[#E9EBEA] px-3 py-2"
                  >
                    <span className="font-medium text-zinc-800">
                      {p.code} ({CALENDAR_TYPE_LABELS[cfg.calendarType]}, min {cfg.minStaff})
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

        {/* Footer Controls */}
        <div className="mt-6 flex items-center justify-between pt-4 border-t border-[#E9EBEA]">
          <button
            type="button"
            onClick={() => {
              if (step === 1) onClose();
              else setStep((s) => (s - 1) as typeof step);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9EBEA] px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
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
                  setError("Select at least one operational process.");
                  return;
                }
                setStep((s) => (s + 1) as typeof step);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              Next Step
              <ArrowRight className="h-3.5 w-3.5 text-[#55D99A]" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#55D99A] px-5 py-2 text-xs font-bold text-[#111111] hover:bg-[#44c788] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Creating Brand..." : "Confirm & Create Brand"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
