"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface FloatingPopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  align?: "left" | "right";
  widthClass?: string;
  className?: string;
  role?: "dialog" | "menu" | "region";
  ariaLabel?: string;
  offset?: number;
  children: React.ReactNode;
}

/**
 * Viewport-aware floating menu/popover rendered into document.body via React Portal
 * so ancestor overflow, backdrop blur, or transforms never clip or trap it.
 * Automatically flips upward near the bottom edge and closes on outside click or Escape.
 */
export function FloatingPopover({
  open,
  onClose,
  anchorRef,
  align = "left",
  widthClass = "w-64",
  className = "",
  role = "dialog",
  ariaLabel,
  offset = 8,
  children,
}: FloatingPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: -9999,
    left: -9999,
    ready: false,
  });

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;

    const aRect = anchor.getBoundingClientRect();
    const pRect = panel.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;

    let left = align === "right" ? aRect.right - pRect.width : aRect.left;
    if (left + pRect.width > vw - pad) {
      left = vw - pad - pRect.width;
    }
    if (left < pad) {
      left = pad;
    }

    const fitsBelow = aRect.bottom + offset + pRect.height <= vh - pad;
    const fitsAbove = aRect.top - offset - pRect.height >= pad;

    let top: number;
    if (fitsBelow || !fitsAbove) {
      top = Math.min(vh - pad - pRect.height, aRect.bottom + offset);
    } else {
      top = Math.max(pad, aRect.top - offset - pRect.height);
    }
    if (top < pad) top = pad;

    setCoords({ top, left, ready: true });
  }, [anchorRef, align, offset]);

  useLayoutEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(updatePosition);
    return () => cancelAnimationFrame(raf);
  }, [open, updatePosition, children]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    const onReposition = () => updatePosition();

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown, { passive: true });
    window.addEventListener("scroll", onReposition, true);
    window.addEventListener("resize", onReposition);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      window.removeEventListener("scroll", onReposition, true);
      window.removeEventListener("resize", onReposition);
    };
  }, [open, onClose, anchorRef, updatePosition]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={panelRef}
      role={role}
      aria-label={ariaLabel}
      style={{
        position: "fixed",
        top: coords.top,
        left: coords.left,
        zIndex: 220,
        opacity: coords.ready ? 1 : 0,
      }}
      className={`${widthClass} max-h-[calc(100vh-24px)] overflow-y-auto rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] shadow-2xl text-[var(--text-primary)] ${className}`}
    >
      {children}
    </div>,
    document.body
  );
}
