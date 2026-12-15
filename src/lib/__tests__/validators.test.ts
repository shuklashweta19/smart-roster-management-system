import { describe, it, expect } from "vitest";
import {
  canRedeemCompOff,
  validateDateRange,
  validatePodLeadCandidate,
  validateWeeklyOffPattern,
} from "../validators";

describe("Phase 1 Domain Validators", () => {
  it("accepts valid configurable weekly-off patterns", () => {
    expect(validateWeeklyOffPattern("PREFERRED", 1, [0])).toEqual({
      valid: true,
      normalizedDays: [0],
    });
    expect(validateWeeklyOffPattern("FIXED", 2, [6, 0, 6])).toEqual({
      valid: true,
      normalizedDays: [0, 6],
    });
    expect(validateWeeklyOffPattern("ROTATIONAL", 1, [])).toEqual({
      valid: true,
      normalizedDays: [],
    });
  });

  it("rejects invalid weekly-off counts or fixed mode without enough days", () => {
    expect(validateWeeklyOffPattern("FIXED", 2, [0]).valid).toBe(false);
    expect(validateWeeklyOffPattern("PREFERRED", 0, [0]).valid).toBe(false);
    expect(validateWeeklyOffPattern("PREFERRED", 1, [9]).valid).toBe(false);
  });

  it("validates pod lead uniqueness and active status", () => {
    expect(
      validatePodLeadCandidate({
        employeeActive: false,
        employeePodId: "pod-1",
        targetPodId: "pod-1",
        alreadyLeadingPodId: null,
      }).valid
    ).toBe(false);

    expect(
      validatePodLeadCandidate({
        employeeActive: true,
        employeePodId: "pod-1",
        targetPodId: "pod-2",
        alreadyLeadingPodId: "pod-1",
      }).valid
    ).toBe(false);

    expect(
      validatePodLeadCandidate({
        employeeActive: true,
        employeePodId: "pod-1",
        targetPodId: "pod-1",
        alreadyLeadingPodId: "pod-1",
      }).valid
    ).toBe(true);
  });

  it("prevents duplicate or expired comp-off redemption", () => {
    const expiresAt = new Date("2027-01-30T00:00:00.000Z");

    expect(
      canRedeemCompOff({
        status: "AVAILABLE",
        usedLeaveRequestId: null,
        expiresAt,
        targetDate: new Date("2026-12-20T00:00:00.000Z"),
      }).valid
    ).toBe(true);

    expect(
      canRedeemCompOff({
        status: "USED",
        usedLeaveRequestId: "leave-123",
        expiresAt,
        targetDate: new Date("2026-12-20T00:00:00.000Z"),
      }).valid
    ).toBe(false);

    expect(
      canRedeemCompOff({
        status: "AVAILABLE",
        usedLeaveRequestId: null,
        expiresAt,
        targetDate: new Date("2027-02-10T00:00:00.000Z"),
      }).valid
    ).toBe(false);
  });

  it("validates leave date ranges", () => {
    expect(validateDateRange("2026-12-20", "2026-12-22").valid).toBe(true);
    expect(validateDateRange("2026-12-22", "2026-12-20").valid).toBe(false);
  });
});
