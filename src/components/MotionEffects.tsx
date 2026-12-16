"use client";

import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";

function subscribeMedia(query: string, cb: () => void) {
  if (typeof window === "undefined") return () => {};
  const mql = window.matchMedia(query);
  mql.addEventListener("change", cb);
  return () => mql.removeEventListener("change", cb);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => subscribeMedia("(prefers-reduced-motion: reduce)", cb),
    () =>
      typeof window !== "undefined"
        ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
        : false,
    () => false
  );
}

export function useIsTouchDevice(): boolean {
  return useSyncExternalStore(
    (cb) => subscribeMedia("(pointer: coarse)", cb),
    () =>
      typeof window !== "undefined"
        ? window.matchMedia("(pointer: coarse)").matches ||
          window.matchMedia("(hover: none)").matches
        : false,
    () => false
  );
}

/**
 * Subtle magnetic pull on primary action buttons only (max 6px radius).
 * Disabled on touch devices and reduced motion.
 */
export function MagneticWrap({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const isTouch = useIsTouchDevice();
  const wrapRef = useRef<HTMLDivElement>(null);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reduced || isTouch || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const relX = (e.clientX - (rect.left + rect.width / 2)) / Math.max(1, rect.width / 2);
    const relY = (e.clientY - (rect.top + rect.height / 2)) / Math.max(1, rect.height / 2);
    const dx = Math.max(-6, Math.min(6, relX * 6));
    const dy = Math.max(-6, Math.min(6, relY * 6));
    wrapRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  };

  const handleLeave = () => {
    if (wrapRef.current) {
      wrapRef.current.style.transform = "translate3d(0, 0, 0)";
    }
  };

  return (
    <div
      ref={wrapRef}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`inline-block transition-transform duration-150 ease-out ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Gentle 3D tilt (max 6 degrees) exclusively for Team and Brand directory cards.
 */
export function TiltCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const isTouch = useIsTouchDevice();
  const cardRef = useRef<HTMLDivElement>(null);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reduced || isTouch || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    const rotY = (px - 0.5) * 10; // capped below +/- 6 deg
    const rotX = (0.5 - py) * 10;
    const clampedY = Math.max(-6, Math.min(6, rotY));
    const clampedX = Math.max(-6, Math.min(6, rotX));
    cardRef.current.style.transform = `perspective(900px) rotateX(${clampedX.toFixed(
      2
    )}deg) rotateY(${clampedY.toFixed(2)}deg) translateY(-2px)`;
  };

  const handleLeave = () => {
    if (cardRef.current) {
      cardRef.current.style.transform = "perspective(900px) rotateX(0deg) rotateY(0deg)";
    }
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`transition-transform duration-200 ease-out ${className}`}
      style={{ transformStyle: "preserve-3d" }}
    >
      {children}
    </div>
  );
}

/**
 * Floating preview popover on hover/focus for brand names and help links.
 */
export function HoverPreviewLink({
  href,
  label,
  previewTitle,
  previewDetail,
  previewTag,
  className = "",
}: {
  href: string;
  label: React.ReactNode;
  previewTitle: string;
  previewDetail: string;
  previewTag?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const isTouch = useIsTouchDevice();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: -9999,
    left: -9999,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!open || isTouch) return;
    const update = () => {
      const a = triggerRef.current;
      const t = tooltipRef.current;
      if (!a || !t) return;
      const aRect = a.getBoundingClientRect();
      const tRect = t.getBoundingClientRect();
      const pad = 8;
      let left = aRect.left;
      if (left + tRect.width > window.innerWidth - pad) {
        left = window.innerWidth - pad - tRect.width;
      }
      if (left < pad) left = pad;

      const fitsBelow = aRect.bottom + 8 + tRect.height <= window.innerHeight - pad;
      const top = fitsBelow
        ? aRect.bottom + 8
        : Math.max(pad, aRect.top - 8 - tRect.height);
      setCoords({ top, left, ready: true });
    };
    const raf = requestAnimationFrame(update);
    return () => cancelAnimationFrame(raf);
  }, [open, isTouch]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <span
      ref={triggerRef}
      className="relative inline-flex items-center"
      onMouseEnter={() => {
        if (!isTouch) setOpen(true);
      }}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <Link href={href} className={`animated-link ${className}`}>
        {label}
      </Link>
      {open &&
        !isTouch &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            ref={tooltipRef}
            role="tooltip"
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              zIndex: 230,
              opacity: coords.ready ? 1 : 0,
            }}
            className={`pointer-events-none w-64 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-3.5 shadow-xl text-left ${
              reduced ? "" : "panel-backdrop-in"
            }`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-bold text-[var(--text-primary)]">
                {previewTitle}
              </span>
              {previewTag && (
                <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                  {previewTag}
                </span>
              )}
            </span>
            <span className="mt-1 block text-[12px] text-[var(--text-muted)] leading-snug">
              {previewDetail}
            </span>
          </span>,
          document.body
        )}
    </span>
  );
}

/**
 * Smooth animated integer counter for Dashboard KPI cards & Fairness score.
 */
export function AnimatedNumber({
  value,
  suffix = "",
}: {
  value: number;
  suffix?: string;
}) {
  const reduced = useReducedMotion();
  const numRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = numRef.current;
    if (!el) return;
    if (reduced) {
      el.textContent = String(value);
      return;
    }
    let frame = 0;
    const duration = 360;
    const start = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      if (numRef.current) {
        numRef.current.textContent = String(Math.round(value * eased));
      }
      if (t < 1) {
        frame = requestAnimationFrame(step);
      }
    };

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);

  return (
    <>
      <span ref={numRef}>{value}</span>
      {suffix}
    </>
  );
}

/**
 * Smooth load-animated progress bar respecting prefers-reduced-motion.
 */
export function AnimatedProgressBar({
  percent,
  color,
}: {
  percent: number;
  color: string;
}) {
  const reduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div className="h-1.5 w-full bg-[var(--accent-soft)] overflow-hidden">
      <div
        className={`h-full origin-left ${reduced ? "" : "progress-grow"}`}
        style={{
          width: `${clamped}%`,
          backgroundColor: color,
        }}
      />
    </div>
  );
}
