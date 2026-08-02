import { describe, expect, it } from "vitest";
import { formatBytes, formatRate } from "./format.js";

describe("file and transfer-rate formatting", () => {
  it("uses decimal units that match their KB, MB, and GB labels", () => {
    expect(formatBytes(1_000)).toBe("1.0 KB");
    expect(formatBytes(1_000_000)).toBe("1.0 MB");
    expect(formatBytes(1_000_000_000)).toBe("1.0 GB");
  });

  it("uses the same decimal units for throughput", () => {
    expect(formatRate(16_000_000)).toBe("16 MB/s · 128 Mbps");
  });
});
