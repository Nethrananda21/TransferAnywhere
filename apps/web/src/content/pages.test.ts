import { describe, expect, it } from "vitest";
import { pageBySlug, pages } from "./pages";

describe("indexable page content", () => {
  it("uses unique slugs, titles, descriptions, and primary headings", () => {
    const unique = (values: string[]) => new Set(values).size === values.length;

    expect(unique(pages.map((page) => page.slug))).toBe(true);
    expect(unique(pages.map((page) => page.title))).toBe(true);
    expect(unique(pages.map((page) => page.description))).toBe(true);
    expect(unique(pages.map((page) => page.heading))).toBe(true);

    for (const page of pages) {
      expect(page.title).toContain("AllFileGo");
      expect(page.description.trim()).not.toBe("");
      expect(page.introduction.trim()).not.toBe("");
      expect(page.sections.length).toBeGreaterThan(0);
    }
  });

  it("keeps every related link descriptive, valid, and non-recursive", () => {
    for (const page of pages) {
      expect(page.related.length).toBeGreaterThan(0);
      expect(new Set(page.related).size).toBe(page.related.length);

      for (const slug of page.related) {
        expect(slug).not.toBe(page.slug);
        expect(pageBySlug.has(slug)).toBe(true);
      }
    }
  });
});
