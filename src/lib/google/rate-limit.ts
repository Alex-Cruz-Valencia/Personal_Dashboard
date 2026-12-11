/**
 * Google rate limits, kept apart from auth failures.
 *
 * Gmail answers a burst of reads with 403 `userRateLimitExceeded` / `rateLimitExceeded` (or 429),
 * not only with 429. Read as a plain 403 that looked like "Google rejected the credentials" and
 * offered Reconnect, which can't help: the sign-in was fine and the limit clears in seconds.
 * Pure helpers here; `googleFetch` (tokens.ts) uses them to queue, retry and relabel.
 */

/** Reasons Google gives for "too many requests", as opposed to a real permission problem. */
const RATE_REASONS = new Set(["rateLimitExceeded", "userRateLimitExceeded", "RATE_LIMIT_EXCEEDED", "quotaExceeded"]);

interface GoogleErrorBody {
  error?: {
    status?: string;
    errors?: { reason?: string }[];
    details?: { reason?: string }[];
  };
}

/** True when a Google answer means "slow down", whatever status it came with. */
export function isRateLimited(status: number, body: unknown): boolean {
  if (status === 429) return true;
  if (status !== 403) return false;
  const err = (body as GoogleErrorBody | null)?.error;
  if (!err) return false;
  if (err.status === "RESOURCE_EXHAUSTED") return true;
  const reasons = [...(err.errors ?? []), ...(err.details ?? [])].map((e) => e?.reason);
  return reasons.some((r) => r != null && RATE_REASONS.has(r));
}

/** Retries after a rate limit; the page render can't wait long. */
export const RATE_RETRIES = 2;
const BASE_DELAY_MS = 600;
const MAX_DELAY_MS = 4_000;

/**
 * How long to wait before retry `attempt` (0-based): Google's Retry-After when it gives one,
 * else exponential backoff with jitter, capped so a render never stalls for long.
 */
export function retryDelayMs(attempt: number, retryAfter: string | null, random: () => number = Math.random): number {
  const seconds = retryAfter != null ? Number(retryAfter) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, MAX_DELAY_MS);
  const backoff = BASE_DELAY_MS * 2 ** attempt;
  return Math.min(Math.round(backoff * (0.75 + random() * 0.5)), MAX_DELAY_MS);
}

/**
 * At most `limit` tasks in flight at once; the rest wait their turn in order. Shared by every
 * Gmail read in one server instance, so Clarify, Waiting and Messages can't burst together.
 */
export class Limiter {
  private active = 0;
  private readonly queue: (() => void)[] = [];

  constructor(private readonly limit: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) await new Promise<void>((resolve) => this.queue.push(resolve));
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }

  /** For tests: tasks running right now. */
  get running(): number {
    return this.active;
  }
}
