import { describe, it, expect } from "vitest";
import {
  canAccess,
  versionLimitFor,
  formatInr,
  FREE_STATE,
  type SubscriptionState,
} from "./subscription";

const pro: SubscriptionState = { ...FREE_STATE, plan: "career_pro", billingReady: true };
const edge: SubscriptionState = { ...FREE_STATE, plan: "interview_edge", billingReady: true };
const admin: SubscriptionState = { ...FREE_STATE, plan: "free", isAdmin: true, billingReady: true };
const expiredPro: SubscriptionState = {
  ...pro,
  expiresAt: new Date(Date.now() - 1000).toISOString(),
};

describe("canAccess — the plan matrix", () => {
  it("free users get voice + drafts and nothing premium", () => {
    expect(canAccess("voice_resume", FREE_STATE)).toBe(true);
    expect(canAccess("basic_drafts", FREE_STATE)).toBe(true);
    expect(canAccess("advanced_rewrites", FREE_STATE)).toBe(false);
    expect(canAccess("ats_tuning", FREE_STATE)).toBe(false);
    expect(canAccess("multi_version", FREE_STATE)).toBe(false);
    expect(canAccess("recruiter_sim", FREE_STATE)).toBe(false);
    expect(canAccess("benchmark", FREE_STATE)).toBe(false);
    expect(canAccess("interview_prep", FREE_STATE)).toBe(false);
  });

  it("career pro unlocks pro features but not interview edge", () => {
    expect(canAccess("advanced_rewrites", pro)).toBe(true);
    expect(canAccess("ats_tuning", pro)).toBe(true);
    expect(canAccess("multi_version", pro)).toBe(true);
    expect(canAccess("recruiter_sim", pro)).toBe(false);
    expect(canAccess("benchmark", pro)).toBe(false);
    expect(canAccess("interview_prep", pro)).toBe(false);
  });

  it("interview edge unlocks everything", () => {
    for (const f of ["voice_resume", "advanced_rewrites", "ats_tuning", "multi_version", "recruiter_sim", "benchmark", "interview_prep"] as const) {
      expect(canAccess(f, edge)).toBe(true);
    }
  });

  it("admin unlocks everything without paying", () => {
    for (const f of ["advanced_rewrites", "ats_tuning", "multi_version", "recruiter_sim", "benchmark", "interview_prep"] as const) {
      expect(canAccess(f, admin)).toBe(true);
    }
  });

  it("an expired pro subscription falls back to free access", () => {
    expect(canAccess("ats_tuning", expiredPro)).toBe(false);
    expect(canAccess("voice_resume", expiredPro)).toBe(true);
    expect(versionLimitFor(expiredPro)).toBe(1);
  });
});

describe("version limits", () => {
  it("free keeps 1 version, paid and admin keep unlimited", () => {
    expect(versionLimitFor(FREE_STATE)).toBe(1);
    expect(versionLimitFor(pro)).toBe(Number.POSITIVE_INFINITY);
    expect(versionLimitFor(edge)).toBe(Number.POSITIVE_INFINITY);
    expect(versionLimitFor(admin)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("formatInr", () => {
  it("formats paise as INR", () => {
    expect(formatInr(99600)).toBe("₹996.00");
    expect(formatInr(240700)).toBe("₹2,407.00");
  });
});
