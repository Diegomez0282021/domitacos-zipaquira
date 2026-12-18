import { describe, expect, it } from "vitest";
import {
  canonicalizeCopPriceInput,
  sanitizeCopPriceInput,
} from "./productPrice";

describe("COP price input", () => {
  it("keeps the editor value numeric while accepting pasted separators", () => {
    expect(sanitizeCopPriceInput("$20.000 COP")).toBe("20000");
  });

  it("allows an empty field while editing and normalizes leading zeros on blur", () => {
    expect(sanitizeCopPriceInput("")).toBe("");
    expect(canonicalizeCopPriceInput("02000")).toBe("2000");
    expect(canonicalizeCopPriceInput("")).toBe("");
  });
});
