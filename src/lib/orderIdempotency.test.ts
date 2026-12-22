// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import {
  checkoutFingerprint,
  clearCheckoutIdempotencyKey,
  createIdempotencyKey,
  getCheckoutIdempotencyKey,
  isValidIdempotencyKey,
  type CheckoutFingerprintInput,
} from "./orderIdempotency";

const baseCheckout: CheckoutFingerprintInput = {
  serviceType: "delivery",
  customerName: "Camila Restrepo",
  phone: "312 456 7890",
  address: "Calle 4 # 6-12, Zipaquirá",
  addressNotes: "Torre 2, apto 301",
  addressLatitude: 5.026,
  addressLongitude: -74.004,
  paymentMethod: "cash",
  tip: 2000,
  etaMinutes: 38,
  items: [
    { productId: "taco-birria", quantity: 2, notes: "sin cebolla" },
    { productId: "agua-horchata", quantity: 1, notes: "" },
  ],
};

describe("orderIdempotency", () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearCheckoutIdempotencyKey();
  });

  it("generates valid, unique keys within the database length limits", () => {
    const first = createIdempotencyKey();
    const second = createIdempotencyKey();
    expect(isValidIdempotencyKey(first)).toBe(true);
    expect(isValidIdempotencyKey(second)).toBe(true);
    expect(first).not.toBe(second);
  });

  it("rejects keys outside the 8–128 character range", () => {
    expect(isValidIdempotencyKey("short")).toBe(false);
    expect(isValidIdempotencyKey("1234567")).toBe(false);
    expect(isValidIdempotencyKey("12345678")).toBe(true);
    expect(isValidIdempotencyKey("x".repeat(129))).toBe(false);
    expect(isValidIdempotencyKey(null)).toBe(false);
  });

  it("builds a stable fingerprint for the same checkout intent", () => {
    const first = checkoutFingerprint(baseCheckout);
    const second = checkoutFingerprint({
      ...baseCheckout,
      customerName: "  Camila Restrepo  ",
      items: baseCheckout.items.map((item) => ({ ...item })),
    });
    expect(second).toBe(first);
  });

  it("changes the fingerprint when the cart, tip or payment changes", () => {
    const original = checkoutFingerprint(baseCheckout);
    expect(
      checkoutFingerprint({ ...baseCheckout, paymentMethod: "nequi" }),
    ).not.toBe(original);
    expect(checkoutFingerprint({ ...baseCheckout, tip: 0 })).not.toBe(original);
    expect(
      checkoutFingerprint({
        ...baseCheckout,
        items: [{ productId: "taco-birra", quantity: 1, notes: "" }],
      }),
    ).not.toBe(original);
  });

  it("reuses the same key across retries and reloads of the same attempt", () => {
    const fingerprint = checkoutFingerprint(baseCheckout);
    const key = getCheckoutIdempotencyKey(fingerprint);
    expect(getCheckoutIdempotencyKey(fingerprint)).toBe(key);

    // Simula una recarga: la clave sigue en localStorage.
    const raw = window.localStorage.getItem("domitacos-checkout-idempotency-v1");
    expect(raw).toContain(key);
    expect(getCheckoutIdempotencyKey(fingerprint)).toBe(key);
  });

  it("creates a new key when the checkout intent changes", () => {
    const originalKey = getCheckoutIdempotencyKey(
      checkoutFingerprint(baseCheckout),
    );
    const changedKey = getCheckoutIdempotencyKey(
      checkoutFingerprint({ ...baseCheckout, tip: 0 }),
    );
    expect(changedKey).not.toBe(originalKey);
    const changedFingerprint = checkoutFingerprint({
      ...baseCheckout,
      tip: 0,
    });
    expect(getCheckoutIdempotencyKey(changedFingerprint)).toBe(changedKey);
    // Solo se conserva el intento vigente; volver atrás cuenta como uno nuevo.
    expect(
      getCheckoutIdempotencyKey(checkoutFingerprint(baseCheckout)),
    ).not.toBe(originalKey);
  });

  it("clears the persisted key only when it matches, so the next order is new", () => {
    const fingerprint = checkoutFingerprint(baseCheckout);
    const key = getCheckoutIdempotencyKey(fingerprint);

    clearCheckoutIdempotencyKey("otra-clave-distinta");
    expect(getCheckoutIdempotencyKey(fingerprint)).toBe(key);

    clearCheckoutIdempotencyKey(key);
    expect(getCheckoutIdempotencyKey(fingerprint)).not.toBe(key);
  });

  it("replaces a corrupted stored key instead of sending it to the server", () => {
    window.localStorage.setItem(
      "domitacos-checkout-idempotency-v1",
      JSON.stringify({ key: "bad", fingerprint: "x", createdAt: 0 }),
    );
    const key = getCheckoutIdempotencyKey(checkoutFingerprint(baseCheckout));
    expect(isValidIdempotencyKey(key)).toBe(true);
    expect(key).not.toBe("bad");
  });
});
