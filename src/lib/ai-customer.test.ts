import { describe, it, expect } from "vitest";
import { tagFromPlan, isUserLimitBody } from "./ai-customer.server";

describe("AI customer tag", () => {
  it("owner/admin is uncapped (null)", () => {
    expect(tagFromPlan("u1", { isOwner: true, isSubscribed: true })).toBeNull();
  });
  it("paid user is tagged pro", () => {
    expect(tagFromPlan("u1", { isOwner: false, isSubscribed: true })).toEqual({ userId: "u1", plan: "pro" });
  });
  it("no subscription is tagged free", () => {
    expect(tagFromPlan("u1", { isOwner: false, isSubscribed: false })).toEqual({ userId: "u1", plan: "free" });
  });
  it("detects 429 user_limit_reached only", () => {
    expect(isUserLimitBody(429, { error: "user_limit_reached" })).toBe(true);
    expect(isUserLimitBody(429, { error: "rate_limited" })).toBe(false);
    expect(isUserLimitBody(500, { error: "user_limit_reached" })).toBe(false);
  });
});
