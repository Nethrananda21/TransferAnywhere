import { describe, expect, it } from "vitest";
import { TransferRateEstimator } from "./transfer-rate.js";

describe("recent transfer rate", () => {
  it("starts measuring from the first delivered-byte sample", () => {
    const rate = new TransferRateEstimator();

    expect(rate.sample(20_000_000, 30_000)).toBe(0);
    expect(rate.sample(21_000_000, 31_000)).toBe(1_000_000);
  });

  it("uses a bounded five-second window", () => {
    const rate = new TransferRateEstimator();

    rate.sample(0, 0);
    rate.sample(1_000_000, 1_000);
    rate.sample(2_000_000, 2_000);
    expect(rate.sample(7_000_000, 7_000)).toBe(1_000_000);
  });

  it("restarts after a stall instead of averaging the stall into recovery", () => {
    const rate = new TransferRateEstimator();

    rate.sample(0, 0);
    expect(rate.sample(1_000_000, 1_000)).toBe(1_000_000);
    expect(rate.sample(2_000_000, 7_000)).toBe(0);
    expect(rate.sample(3_000_000, 8_000)).toBe(1_000_000);
  });

  it("resets safely if byte or clock values move backwards", () => {
    const rate = new TransferRateEstimator();

    rate.sample(2_000_000, 1_000);
    expect(rate.sample(1_000_000, 2_000)).toBe(0);
    expect(rate.sample(2_000_000, 3_000)).toBe(1_000_000);
  });

  it("rejects invalid samples", () => {
    const rate = new TransferRateEstimator();

    rate.sample(0, 0);
    expect(rate.sample(Number.NaN, 1_000)).toBe(0);
    expect(rate.sample(1_000_000, 2_000)).toBe(0);
  });
});
