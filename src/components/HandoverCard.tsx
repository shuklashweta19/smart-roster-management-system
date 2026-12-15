"use client";

import React, { useState } from "react";
import { Pencil, Check, X, ClipboardList, Phone } from "lucide-react";

export interface HandoverBrandData {
  id: string;
  name: string;
  contactName: string | null;
  contactChannel: string | null;
  handoverTasks: string | null;
  pendingItems: string | null;
  notes: string | null;
}

export function HandoverCard({
  brand,
  processesLabel,
  canEdit = true,
  onUpdated,
}: {
  brand: HandoverBrandData;
  processesLabel?: string;
  canEdit?: boolean;
  onUpdated?: (updated: HandoverBrandData) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    contactName: brand.contactName ?? "",
    contactChannel: brand.contactChannel ?? "",
    handoverTasks: brand.handoverTasks ?? "",
    pendingItems: brand.pendingItems ?? "",
    notes: brand.notes ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/brands/${brand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to save handover card.");
      setEditing(false);
      onUpdated?.({
        id: brand.id,
        name: brand.name,
        contactName: json.contactName,
        contactChannel: json.contactChannel,
        handoverTasks: json.handoverTasks,
        pendingItems: json.pendingItems,
        notes: json.notes,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save handover notes.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 text-xs space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-[#065F46]" aria-hidden="true" />
          <span className="font-semibold text-slate-900">
            Handover Card: {brand.name}
            {processesLabel ? ` (${processesLabel})` : ""}
          </span>
        </div>
        {canEdit && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1 rounded-md border border-teal-300 bg-white px-2 py-1 text-[11px] font-medium text-[#065F46] hover:bg-teal-50"
          >
            <Pencil className="h-3 w-3" aria-hidden="true" />
            Edit Notes
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-red-700 font-medium">
          {error}
        </p>
      )}

      {editing ? (
        <form onSubmit={handleSave} className="space-y-2 bg-white rounded-lg p-3 border border-slate-200">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700">Brand POC</label>
              <input
                value={form.contactName}
                onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Contact Channel</label>
              <input
                value={form.contactChannel}
                onChange={(e) => setForm({ ...form, contactChannel: e.target.value })}
                className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700">Regular Tasks</label>
            <textarea
              rows={2}
              value={form.handoverTasks}
              onChange={(e) => setForm({ ...form, handoverTasks: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Pending Items</label>
            <textarea
              rows={2}
              value={form.pendingItems}
              onChange={(e) => setForm({ ...form, pendingItems: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1"
            />
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1 rounded bg-[#111111] px-2.5 py-1 font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <p className="font-semibold text-slate-700">Daily Tasks</p>
            <p className="text-slate-700 mt-0.5">
              {brand.handoverTasks || "No routine tasks recorded."}
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-700">Pending Items</p>
            <p className="text-slate-700 mt-0.5">
              {brand.pendingItems || "No pending escalations."}
            </p>
          </div>
          <div className="sm:col-span-2 flex items-center gap-1.5 text-slate-600 pt-1 border-t border-teal-100">
            <Phone className="h-3.5 w-3.5 text-[#065F46]" aria-hidden="true" />
            <span>
              <strong>Contact:</strong> {brand.contactName || "—"} ·{" "}
              {brand.contactChannel || "—"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
