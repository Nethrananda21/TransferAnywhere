type RateSample = {
  bytes: number;
  at: number;
};

/**
 * Measures recently delivered bytes instead of averaging connection setup,
 * recovery, or user pauses into the displayed transfer rate.
 */
export class TransferRateEstimator {
  private samples: RateSample[] = [];
  private rate = 0;

  constructor(
    private readonly windowMs = 5_000,
    private readonly minimumSampleMs = 750,
  ) {}

  reset(): void {
    this.samples = [];
    this.rate = 0;
  }

  sample(bytes: number, at: number): number {
    if (!Number.isFinite(bytes) || !Number.isFinite(at) || bytes < 0) {
      this.reset();
      return this.rate;
    }
    const previous = this.samples.at(-1);
    if (previous && (bytes < previous.bytes || at <= previous.at)) {
      this.reset();
    }

    const latest = this.samples.at(-1);
    if (latest && at - latest.at > this.windowMs) this.reset();

    this.samples.push({ bytes, at });
    const cutoff = at - this.windowMs;
    while (this.samples.length > 2 && this.samples[1]!.at <= cutoff)
      this.samples.shift();

    const baseline = this.samples[0]!;
    const elapsedMs = at - baseline.at;
    if (elapsedMs >= this.minimumSampleMs)
      this.rate = ((bytes - baseline.bytes) * 1_000) / elapsedMs;
    return this.rate;
  }
}
