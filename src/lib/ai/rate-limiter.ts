export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Concurrency semaphore bounding simultaneous AI API requests.
 */
export class AsyncSemaphore {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly maxConcurrency: number) {
    if (maxConcurrency < 1) {
      throw new Error("maxConcurrency must be >= 1");
    }
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await task();
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.maxConcurrency) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.queue.push(() => {
        this.active++;
        resolve();
      });
    });
  }

  private release(): void {
    this.active = Math.max(0, this.active - 1);
    const next = this.queue.shift();
    if (next) next();
  }
}

/**
 * Coordinates pacing and shared cooldowns when a provider returns HTTP 429.
 */
export class RateLimitCoordinator {
  private nextAllowedAt = 0;
  private cooldownUntil = 0;

  constructor(private readonly minIntervalMs = 150) {}

  async waitTurn(): Promise<void> {
    const now = Date.now();
    const target = Math.max(this.nextAllowedAt, this.cooldownUntil, now);
    this.nextAllowedAt = target + this.minIntervalMs;

    const delay = target - now;
    if (delay > 0) {
      await sleep(delay);
    }
  }

  triggerCooldown(delayMs: number): void {
    const candidate = Date.now() + Math.max(0, delayMs);
    if (candidate > this.cooldownUntil) {
      this.cooldownUntil = candidate;
    }
  }
}

export function computeBackoffMs(
  attempt: number,
  retryAfterHeader?: string | null,
  baseDelayMs = 800
): number {
  if (retryAfterHeader) {
    const numericSeconds = Number(retryAfterHeader);
    if (Number.isFinite(numericSeconds) && numericSeconds > 0) {
      return Math.min(30_000, Math.round(numericSeconds * 1000));
    }
    const parsedDate = Date.parse(retryAfterHeader);
    if (!Number.isNaN(parsedDate)) {
      return Math.min(30_000, Math.max(500, parsedDate - Date.now()));
    }
  }

  const exponential = baseDelayMs * 2 ** Math.max(0, attempt - 1);
  const jitter = Math.floor(Math.random() * 350);
  return Math.min(20_000, exponential + jitter);
}
