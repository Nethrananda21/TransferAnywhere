import { describe, expect, it } from "vitest";
import {
  comparisonProviders,
  comparisonReviewedAt,
  comparisonRows,
  comparisonSources,
} from "./comparison";

describe("file-transfer comparison content", () => {
  it("uses the six decision factors and four verified providers", () => {
    expect(comparisonRows.map((row) => row.factor)).toEqual([
      "Transfer speed",
      "File size",
      "Privacy",
      "Setup",
      "Device compatibility",
      "Reliability",
    ]);
    expect(comparisonProviders.map((provider) => provider.name)).toEqual([
      "AllFileGo",
      "WeTransfer",
      "Send Anywhere",
      "Google Drive",
    ]);
  });

  it("provides a concise, complete value for every provider", () => {
    for (const row of comparisonRows) {
      expect(row.question.length).toBeGreaterThan(0);
      for (const provider of comparisonProviders) {
        const value = row.values[provider.id];
        expect(value.summary.length).toBeGreaterThan(0);
        expect(value.summary.length).toBeLessThanOrEqual(30);
        expect(value.detail.length).toBeGreaterThan(0);
        expect(value.detail.length).toBeLessThanOrEqual(90);
      }
    }
  });

  it("uses markers only for the strongest AllFileGo differentiators", () => {
    expect(
      comparisonRows
        .filter((row) => row.values.allfilego.marker)
        .map((row) => [row.factor, row.values.allfilego.marker]),
    ).toEqual([
      ["Transfer speed", "↔"],
      ["Privacy", "◉"],
      ["Setup", "⚡"],
      ["Device compatibility", "▣"],
    ]);

    for (const row of comparisonRows) {
      for (const provider of comparisonProviders.filter((item) => item.id !== "allfilego")) {
        expect(row.values[provider.id].marker).toBeUndefined();
      }
    }
  });

  it("dates the review and links every factual source with crawlable URLs", () => {
    expect(Number.isNaN(Date.parse(comparisonReviewedAt))).toBe(false);
    expect(comparisonSources.length).toBeGreaterThanOrEqual(7);
    for (const source of comparisonSources) {
      expect(source.label.length).toBeGreaterThan(0);
      expect(source.href.startsWith("/") || source.href.startsWith("https://")).toBe(true);
    }
  });
});
