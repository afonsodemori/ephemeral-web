// In-memory rate limiting, per process. Nothing is written to disk.

export interface RateLimiterOptions {
  /** Hits allowed per key in one window. */
  limit: number;
  windowMs: number;
  /** Past this many keys, expired windows are swept so memory stays bounded. */
  maxKeys?: number;
}

export interface RateLimiter {
  /** Counts a hit for `key`. False once the key is over the limit in the current window. */
  hit(key: string, now?: number): boolean;
}

/** Fixed window per key: the first hit opens a window of `windowMs`. */
export function createRateLimiter({ limit, windowMs, maxKeys = 10_000 }: RateLimiterOptions): RateLimiter {
  const windows = new Map<string, { count: number; resetAt: number }>();

  return {
    hit(key, now = Date.now()) {
      if (windows.size >= maxKeys) {
        for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
      }

      const window = windows.get(key);
      if (!window || window.resetAt <= now) {
        windows.set(key, { count: 1, resetAt: now + windowMs });
        return true;
      }

      window.count++;
      return window.count <= limit;
    },
  };
}
