"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ViewMode = "MANAGER" | "EMPLOYEE";

export interface SimpleEmployee {
  id: string;
  employeeCode?: string | null;
  name: string;
  roleTitle: string;
  podName: string | null;
}

interface ViewModeContextValue {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  selectedEmployeeId: string;
  setSelectedEmployeeId: (id: string) => void;
  employees: SimpleEmployee[];
  refreshEmployees: () => Promise<void>;
  selectedMonth: string;
  setSelectedMonth: (month: string) => void;
}

const ViewModeContext = createContext<ViewModeContextValue | null>(null);

function getDefaultMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function ViewModeProvider({ children }: { children: React.ReactNode }) {
  const [viewMode, setViewModeState] = useState<ViewMode>("MANAGER");
  const [selectedEmployeeId, setSelectedEmployeeIdState] = useState<string>("");
  const [employees, setEmployees] = useState<SimpleEmployee[]>([]);
  const [selectedMonth, setSelectedMonthState] = useState<string>(getDefaultMonthKey);

  const refreshEmployees = async () => {
    try {
      const res = await fetch("/api/employees");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        const mapped: SimpleEmployee[] = data.map((e) => ({
          id: e.id,
          employeeCode: e.employeeCode ?? null,
          name: e.name,
          roleTitle: e.roleTitle,
          podName: e.pod?.name ?? null,
        }));
        setEmployees(mapped);
        setSelectedEmployeeIdState((prev) => {
          if (prev && mapped.some((m) => m.id === prev)) return prev;
          const defaultManish = mapped.find((m) => m.name === "Manish Tiwari");
          return defaultManish?.id ?? mapped[0]?.id ?? "";
        });
      }
    } catch {
      // Ignore silent header preload failure if DB is not yet migrated
    }
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      const savedMode = localStorage.getItem("roster_view_mode");
      const savedEmp = localStorage.getItem("roster_selected_emp");
      const savedMonth = localStorage.getItem("roster_selected_month");
      try {
        const res = await fetch("/api/employees");
        if (!active) return;
        if (savedMode === "MANAGER" || savedMode === "EMPLOYEE") {
          setViewModeState(savedMode);
        }
        if (savedEmp) {
          setSelectedEmployeeIdState(savedEmp);
        }
        if (savedMonth && /^\d{4}-\d{2}$/.test(savedMonth)) {
          setSelectedMonthState(savedMonth);
        }
        if (res.ok) {
          const data = await res.json();
          if (active && Array.isArray(data)) {
            const mapped: SimpleEmployee[] = data.map((e) => ({
              id: e.id,
              employeeCode: e.employeeCode ?? null,
              name: e.name,
              roleTitle: e.roleTitle,
              podName: e.pod?.name ?? null,
            }));
            setEmployees(mapped);
            setSelectedEmployeeIdState((prev) => {
              if (prev && mapped.some((m) => m.id === prev)) return prev;
              const defaultManish = mapped.find((m) => m.name === "Manish Tiwari");
              return savedEmp && mapped.some((m) => m.id === savedEmp)
                ? savedEmp
                : defaultManish?.id ?? mapped[0]?.id ?? "";
            });
          }
        }
      } catch {
        // Ignore silent preload failure if DB is not yet migrated
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const setViewMode = (mode: ViewMode) => {
    setViewModeState(mode);
    localStorage.setItem("roster_view_mode", mode);
  };

  const setSelectedEmployeeId = (id: string) => {
    setSelectedEmployeeIdState(id);
    localStorage.setItem("roster_selected_emp", id);
  };

  const setSelectedMonth = (month: string) => {
    setSelectedMonthState(month);
    localStorage.setItem("roster_selected_month", month);
  };

  return (
    <ViewModeContext.Provider
      value={{
        viewMode,
        setViewMode,
        selectedEmployeeId,
        setSelectedEmployeeId,
        employees,
        refreshEmployees,
        selectedMonth,
        setSelectedMonth,
      }}
    >
      {children}
    </ViewModeContext.Provider>
  );
}

export function useViewMode() {
  const ctx = useContext(ViewModeContext);
  if (!ctx) {
    throw new Error("useViewMode must be used within ViewModeProvider");
  }
  return ctx;
}
