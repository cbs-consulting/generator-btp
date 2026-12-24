import { describe, expect, it } from "vitest";
import { normalizeName, validateName } from "../naming.js";

describe("normalizeName", () => {
  it("lowercases the value", () => {
    expect(normalizeName("MyProject")).toBe("myproject");
  });

  it("replaces spaces with hyphens", () => {
    expect(normalizeName("My Project")).toBe("my-project");
  });

  it("collapses runs of whitespace into a single hyphen", () => {
    expect(normalizeName("Multi   Space  Name")).toBe("multi-space-name");
  });

  it("lowercases and hyphenates uppercase names with spaces", () => {
    expect(normalizeName("UPPER CASE NAME")).toBe("upper-case-name");
  });

  it.each([
    ["Müller & Söhne", "mueller-soehne"],
    ["Mu\u0308ller", "mueller"],
    ["Straße 7", "strasse-7"],
    ["Crédit Łódź", "credit-lodz"],
    ["O'Brien GmbH & Co. KG", "obrien-gmbh-co-kg"],
    ["Sales: Order App ", "sales-order-app"],
    ["my_app.v2", "my-app-v2"],
    ["$(whoami)", "whoami"],
    ["日本", ""],
  ])("turns %s into a valid technical name", (name, slug) => {
    expect(normalizeName(name)).toBe(slug);
  });
});

describe("validateName", () => {
  const validate = validateName("Project name");

  it("accepts a name with letters or digits", () => {
    expect(validate("Müller")).toBe(true);
  });

  it("refuses an empty name", () => {
    expect(validate("  ")).toBe("Project name must not be empty.");
  });

  it("refuses a name that gives no technical name", () => {
    expect(validate("日本")).toMatch(/at least one letter/);
  });
});
