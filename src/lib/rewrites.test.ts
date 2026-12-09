import { describe, it, expect } from "vitest";
import { rewriteBullet, scoreBullet } from "./rewrites";

describe("rewriteBullet", () => {
  it("upgrades a weak verb and scores the improvement honestly", () => {
    const r = rewriteBullet("helped manage marketing campaigns for products");
    expect(r.rewritten.startsWith("Led")).toBe(true);
    expect(r.afterScore).toBeGreaterThan(r.beforeScore);
    expect(r.needsNumber).toBe(true);
    expect(r.changes.join(" ")).toContain("number");
  });

  it("never invents a number", () => {
    const r = rewriteBullet("worked on the checkout page");
    expect(/\d/.test(r.rewritten)).toBe(false);
    expect(r.needsNumber).toBe(true);
  });

  it("keeps a number the user actually wrote", () => {
    const r = rewriteBullet("built a dashboard used by 500 users, cutting load time by 30%");
    expect(r.rewritten).toContain("500");
    expect(r.rewritten).toContain("30%");
    expect(r.needsNumber).toBe(false);
  });

  it("drops a leading I and tightens filler", () => {
    const r = rewriteBullet("I was responsible for very large migration work");
    expect(r.rewritten.startsWith("I ")).toBe(false);
    expect(r.rewritten).not.toContain("very");
  });

  it("scores strong bullets higher than weak ones", () => {
    expect(scoreBullet("Led 6 engineers and shipped 4 features, cutting churn 18%.")).toBeGreaterThan(
      scoreBullet("helped with some things"),
    );
  });
});
