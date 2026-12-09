export interface IPerfSample {
  scope: string;
  label: string;
  durationMs: number;
  meta?: Record<string, string | number | boolean>;
  timestamp: string;
}

const MAX_PERF_SAMPLES = 50;

const getTimestampMs = (): number => {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
};

const isDefaultDevEnabled = (): boolean => {
  return typeof __DEV__ !== 'undefined' && Boolean(__DEV__);
};

export class PerfLogger {
  private enabled: boolean = isDefaultDevEnabled();
  private samples: IPerfSample[] = [];

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(flag: boolean): void {
    this.enabled = flag;
  }

  record(
    scope: string,
    label: string,
    durationMs: number,
    meta?: Record<string, string | number | boolean>
  ): void {
    if (!this.enabled) {
      return;
    }

    const roundedDuration = Math.round(durationMs * 100) / 100;
    const sample: IPerfSample = {
      scope,
      label,
      durationMs: roundedDuration,
      ...(meta ? { meta } : {}),
      timestamp: new Date().toISOString(),
    };

    if (this.samples.length >= MAX_PERF_SAMPLES) {
      this.samples.shift();
    }
    this.samples.push(sample);

    if (typeof process === 'undefined' || process.env?.NODE_ENV !== 'test') {
      console.debug(`[Perf][${scope}] ${label}: ${roundedDuration} ms`, meta ?? '');
    }
  }

  async measureAsync<T>(
    scope: string,
    label: string,
    fn: () => Promise<T>,
    meta?: Record<string, string | number | boolean>
  ): Promise<T> {
    if (!this.enabled) {
      return fn();
    }

    const start = getTimestampMs();
    try {
      return await fn();
    } finally {
      const duration = Math.max(0, getTimestampMs() - start);
      this.record(scope, label, duration, meta);
    }
  }

  getSamples(): IPerfSample[] {
    return [...this.samples];
  }

  clearSamples(): void {
    this.samples = [];
  }
}

export const perfLogger = new PerfLogger();
