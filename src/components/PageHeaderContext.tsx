"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export interface PageHeaderOverride {
  title?: string;
  subtitle?: string;
  helpAnchor?: string;
  actions?: React.ReactNode;
  filters?: React.ReactNode;
}

interface PageHeaderContextValue {
  override: PageHeaderOverride | null;
  setOverride: (next: PageHeaderOverride | null) => void;
}

const PageHeaderContext = createContext<PageHeaderContextValue>({
  override: null,
  setOverride: () => {},
});

export function PageHeaderProvider({ children }: { children: React.ReactNode }) {
  const [override, setOverrideState] = useState<PageHeaderOverride | null>(null);
  const setOverride = useCallback((next: PageHeaderOverride | null) => {
    setOverrideState(next);
  }, []);

  return (
    <PageHeaderContext.Provider value={{ override, setOverride }}>
      {children}
    </PageHeaderContext.Provider>
  );
}

export function usePageHeader() {
  return useContext(PageHeaderContext);
}

/**
 * Lets individual pages push their page-specific filters and primary pill actions
 * straight into the #1C1C21 charcoal header band.
 */
export function PageHeaderConfig({
  title,
  subtitle,
  helpAnchor,
  actions,
  filters,
}: PageHeaderOverride) {
  const { setOverride } = usePageHeader();

  useEffect(() => {
    setOverride({ title, subtitle, helpAnchor, actions, filters });
    return () => setOverride(null);
  }, [title, subtitle, helpAnchor, actions, filters, setOverride]);

  return null;
}
