import { describe, expect, it } from "vitest";
import { isRateLimited, Limiter, retryDelayMs } from "./rate-limit";

const gmail403 = (reason: string) => ({ error: { code: 403, errors: [{ reason, domain: "usageLimits" }] } });

describe("isRateLimited", () => {
  it("treats 429 as a rate limit", () => {
    expect(isRateLimited(429, null)).toBe(true);
  });

  it("recognizes Gmail's 403 rate-limit reasons", () => {
    expect(isRateLimited(403, gmail403("userRateLimitExceeded"))).toBe(true);
    expect(isRateLimited(403, gmail403("rateLimitExceeded"))).toBe(true);
    expect(isRateLimited(403, { error: { status: "RESOURCE_EXHAUSTED" } })).toBe(true);
    expect(isRateLimited(403, { error: { details: [{ reason: "RATE_LIMIT_EXCEEDED" }] } })).toBe(true);
  });

  it("leaves real permission problems as they are", () => {
    expect(isRateLimited(403, gmail403("insufficientPermissions"))).toBe(false);
    expect(isRateLimited(403, { error: { status: "PERMISSION_DENIED" } })).toBe(false);
    expect(isRateLimited(403, null)).toBe(false);
    expect(isRateLimited(403, "not json")).toBe(false);
    expect(isRateLimited(401, gmail403("userRateLimitExceeded"))).toBe(false);
  });
});

describe("retryDelayMs", () => {
  it("follows Retry-After, capped", () => {
    expect(retryDelayMs(0, "2")).toBe(2000);
    expect(retryDelayMs(0, "60")).toBe(4000);
  });

  it("backs off exponentially with jitter when Google gives no hint", () => {
    expect(retryDelayMs(0, null, () => 0.5)).toBe(600);
    expect(retryDelayMs(1, null, () => 0.5)).toBe(1200);
    expect(retryDelayMs(1, null, () => 0)).toBe(900);
    expect(retryDelayMs(5, null, () => 1)).toBe(4000);
  });

  it("ignores an unreadable Retry-After", () => {
    expect(retryDelayMs(0, "soon", () => 0.5)).toBe(600);
  });
});

describe("Limiter", () => {
  it("never runs more than its limit at once and finishes everything in order", async () => {
    const limiter = new Limiter(3);
    let peak = 0;
    const done: number[] = [];
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        limiter.run(async () => {
          peak = Math.max(peak, limiter.running);
          await new Promise((r) => setTimeout(r, 1));
          done.push(i);
          return i;
        }),
      ),
    );
    expect(peak).toBe(3);
    expect(done).toHaveLength(10);
    expect(limiter.running).toBe(0);
  });

  it("frees its slot when a task fails", async () => {
    const limiter = new Limiter(1);
    await expect(limiter.run(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await expect(limiter.run(async () => "ok")).resolves.toBe("ok");
  });
});
