import { describe, expect, it } from "vitest";
import {
  canonicalizeCopPriceInput,
  DEFAULT_NEW_PRODUCT_PRICE,
  isValidCopProductPrice,
  parseCopPriceInput,
  sanitizeCopPriceInput,
} from "./productPrice";

describe("COP price input", () => {
  it("starts a newly-created product at zero", () => {
    expect(DEFAULT_NEW_PRODUCT_PRICE).toBe(0);
  });

  it("keeps the editor value numeric while accepting pasted separators", () => {
    expect(sanitizeCopPriceInput("$20.000 COP")).toBe("20000");
    expect(parseCopPriceInput("$20.000 COP")).toBe(20_000);
    expect(parseCopPriceInput("")).toBe(0);
  });

  it("allows an empty field while editing and normalizes leading zeros on blur", () => {
    expect(sanitizeCopPriceInput("")).toBe("");
    expect(canonicalizeCopPriceInput("02000")).toBe("2000");
    expect(canonicalizeCopPriceInput("")).toBe("");
  });

  it("does not turn oversized prices into Infinity", () => {
    expect(parseCopPriceInput("9".repeat(400))).toBe(0);
    expect(canonicalizeCopPriceInput("9".repeat(400))).toBe("9".repeat(400));
  });

  it("validates a safe COP price within the supported range", () => {
    expect(isValidCopProductPrice(1_000)).toBe(true);
    expect(isValidCopProductPrice(10_000_000)).toBe(true);
    expect(isValidCopProductPrice(999)).toBe(false);
    expect(isValidCopProductPrice(10_000_001)).toBe(false);
    expect(isValidCopProductPrice(Number.POSITIVE_INFINITY)).toBe(false);
  });
});
