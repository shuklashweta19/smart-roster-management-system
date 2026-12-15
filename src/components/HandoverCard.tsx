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
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-4 text-xs space-y-2.5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-[var(--status-covered)]" aria-hidden="true" />
          <span className="font-semibold text-[var(--text-main)]">
            Handover Card: {brand.name}
            {processesLabel ? ` (${processesLabel})` : ""}
          </span>
        </div>
        {canEdit && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--text-main)] hover:opacity-85"
          >
            <Pencil className="h-3 w-3" aria-hidden="true" />
            Edit Notes
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-[var(--status-gap)] font-medium">
          {error}
        </p>
      )}

      {editing ? (
        <form onSubmit={handleSave} className="space-y-2 bg-[var(--accent-soft)]/50 rounded-2xl p-3 border border-[var(--border-subtle)]">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-[var(--text-main)]">Brand POC</label>
              <input
                value={form.contactName}
                onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                className="mt-0.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium text-[var(--text-main)]">Contact Channel</label>
              <input
                value={form.contactChannel}
                onChange={(e) => setForm({ ...form, contactChannel: e.target.value })}
                className="mt-0.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-2.5 py-1.5"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-[var(--text-main)]">Regular Tasks</label>
            <textarea
              rows={2}
              value={form.handoverTasks}
              onChange={(e) => setForm({ ...form, handoverTasks: e.target.value })}
              className="mt-0.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="block font-medium text-[var(--text-main)]">Pending Items</label>
            <textarea
              rows={2}
              value={form.pendingItems}
              onChange={(e) => setForm({ ...form, pendingItems: e.target.value })}
              className="mt-0.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-2.5 py-1.5"
            />
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-1 text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-primary)] px-3.5 py-1 font-semibold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <p className="font-semibold text-[var(--text-main)]">Daily Tasks</p>
            <p className="text-[var(--text-muted)] mt-0.5">
              {brand.handoverTasks || "No routine tasks recorded."}
            </p>
          </div>
          <div>
            <p className="font-semibold text-[var(--text-main)]">Pending Items</p>
            <p className="text-[var(--text-muted)] mt-0.5">
              {brand.pendingItems || "No pending escalations."}
            </p>
          </div>
          <div className="sm:col-span-2 flex items-center gap-1.5 text-[var(--text-muted)] pt-1.5 border-t border-[var(--border-subtle)]">
            <Phone className="h-3.5 w-3.5 text-[var(--status-covered)]" aria-hidden="true" />
            <span>
              <strong className="text-[var(--text-main)]">Contact:</strong> {brand.contactName || "—"} ·{" "}
              {brand.contactChannel || "—"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
