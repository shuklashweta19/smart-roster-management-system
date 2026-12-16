"use client";

import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, X } from "lucide-react";

export interface SummaryFact {
  label: string;
  value: string;
}

export function PanelSummaryRow({ facts }: { facts: SummaryFact[] }) {
  if (facts.length === 0) return null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
      {facts.slice(0, 3).map((fact) => (
        <div
          key={fact.label}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-soft)]/55 px-3.5 py-2.5"
        >
          <p className="text-[12px] font-semibold text-[var(--text-muted)]">{fact.label}</p>
          <p className="text-[15px] font-bold text-[var(--text-primary)] truncate mt-0.5">
            {fact.value}
          </p>
        </div>
      ))}
    </div>
  );
}

export function CollapsibleSection({
  title,
  badge,
  defaultOpen = false,
  children,
}: {
  title: string;
  badge?: string | number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[var(--accent-soft)]/45 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">{title}</h3>
          {badge !== undefined && (
            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--text-primary)]">
              {badge}
            </span>
          )}
        </div>
        {open ? (
          <ChevronDown className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        )}
      </button>
      {open && (
        <div className="border-t border-[var(--border-subtle)] px-4 py-4 text-[15px] text-[var(--text-primary)] space-y-3">
          {children}
        </div>
      )}
    </section>
  );
}

export function SidePanel({
  title,
  subtitle,
  badges,
  headerExtra,
  summaryFacts,
  primaryFooter,
  secondaryFooter,
  maxWidthClass = "max-w-2xl",
  ariaLabel,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  badges?: React.ReactNode;
  headerExtra?: React.ReactNode;
  summaryFacts?: SummaryFact[];
  primaryFooter?: React.ReactNode;
  secondaryFooter?: React.ReactNode;
  maxWidthClass?: string;
  ariaLabel?: string;
  onClose: () => void;
  onSubmit?: (e: React.FormEvent) => void;
  children: React.ReactNode;
}) {
  const [closing, setClosing] = useState(false);

  const triggerClose = () => {
    setClosing(true);
    setTimeout(() => {
      onClose();
    }, 180);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") triggerClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const panelInner = (
    <>
      {/* Sticky Header */}
      <header className="sticky top-0 z-20 shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-card-solid)]/95 backdrop-blur-md px-6 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[22px] font-bold leading-snug text-[var(--text-primary)]">
                {title}
              </h2>
              {badges}
            </div>
            {subtitle && (
              <div className="text-[14px] text-[var(--text-muted)]">{subtitle}</div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {headerExtra}
            <button
              type="button"
              onClick={triggerClose}
              aria-label={`Close ${ariaLabel ?? title}`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-[15px]">
        {summaryFacts && summaryFacts.length > 0 && <PanelSummaryRow facts={summaryFacts} />}
        {children}
      </div>

      {/* Sticky Bottom Primary Action Footer */}
      {(primaryFooter || secondaryFooter) && (
        <footer className="sticky bottom-0 z-20 shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-card-solid)]/95 backdrop-blur-md px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">{secondaryFooter}</div>
          <div className="flex items-center gap-2 ml-auto">{primaryFooter}</div>
        </footer>
      )}
    </>
  );

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px] ${
        closing ? "panel-backdrop-out" : "panel-backdrop-in"
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel ?? title}
      onClick={(e) => {
        if (e.target === e.currentTarget) triggerClose();
      }}
    >
      {onSubmit ? (
        <form
          onSubmit={onSubmit}
          className={`flex flex-col w-full ${maxWidthClass} h-full bg-[var(--bg-card-solid)] border-l border-[var(--border-subtle)] shadow-2xl ${
            closing ? "panel-drawer-out" : "panel-drawer-in"
          }`}
        >
          {panelInner}
        </form>
      ) : (
        <div
          className={`flex flex-col w-full ${maxWidthClass} h-full bg-[var(--bg-card-solid)] border-l border-[var(--border-subtle)] shadow-2xl ${
            closing ? "panel-drawer-out" : "panel-drawer-in"
          }`}
        >
          {panelInner}
        </div>
      )}
    </div>
  );
}
