"use client";

import React from "react";
import type { LucideIcon } from "lucide-react";

export interface PillTabItem<T extends string = string> {
  id: T;
  label: string;
  description?: string;
  icon?: LucideIcon;
  count?: number;
}

/**
 * Large, obvious pill tabs (>=44px height, 15px text, icon + count badge,
 * visible border when inactive, lime highlight when active) with an
 * optional one-line description under the tab bar.
 */
export function PillTabs<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel = "Section tabs",
}: {
  items: PillTabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
}) {
  const activeItem = items.find((i) => i.id === value);

  return (
    <div className="space-y-2">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex flex-wrap items-center gap-2.5"
      >
        {items.map((item) => {
          const active = item.id === value;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 py-2 text-[15px] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bg-dark)] ${
                active
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] font-bold border-2 border-[var(--bg-dark)]/20 shadow-xs"
                  : "bg-[var(--bg-card-solid)] text-[var(--text-primary)] font-medium border border-[var(--border-subtle)] hover:bg-[var(--accent-soft)]"
              }`}
            >
              {Icon && <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />}
              <span>{item.label}</span>
              {typeof item.count === "number" && (
                <span
                  className={`inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-[12px] font-semibold ${
                    active
                      ? "bg-[var(--bg-dark)] text-[var(--text-on-dark)]"
                      : "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeItem?.description && (
        <p className="text-[13px] text-[var(--text-muted)] px-1">
          {activeItem.description}
        </p>
      )}
    </div>
  );
}
