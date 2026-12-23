import { describe, expect, it } from "vitest";
import {
  formatCountdown,
  hasUnconfirmedPendingOrder,
  orderConfirmationRemainingMs,
  ORDER_CONFIRMATION_WINDOW_MS,
} from "./orderLifecycle";

describe("orderConfirmationRemainingMs", () => {
  const now = Date.parse("2026-12-23T10:00:00.000Z");

  it("returns the remaining window for an unconfirmed order", () => {
    const expiresAt = now + 5 * 60_000;
    expect(
      orderConfirmationRemainingMs({ confirmationExpiresAt: expiresAt }, now),
    ).toBe(5 * 60_000);
    expect(
      orderConfirmationRemainingMs(
        { confirmationExpiresAt: now + ORDER_CONFIRMATION_WINDOW_MS },
        now,
      ),
    ).toBe(ORDER_CONFIRMATION_WINDOW_MS);
  });

  it("clamps to zero after the window and ignores confirmed orders", () => {
    expect(
      orderConfirmationRemainingMs({ confirmationExpiresAt: now - 1 }, now),
    ).toBe(0);
    expect(
      orderConfirmationRemainingMs(
        {
          confirmationExpiresAt: now + 60_000,
          whatsappConfirmedAt: now - 1,
          whatsappConfirmedBy: "staff-id",
        },
        now,
      ),
    ).toBeNull();
  });

  it("returns null when the order has no window", () => {
    expect(orderConfirmationRemainingMs({}, now)).toBeNull();
  });
});

describe("formatCountdown", () => {
  it("formats minutes and seconds", () => {
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(24 * 60_000 + 31_000)).toBe("24:31");
    expect(formatCountdown(59_500)).toBe("1:00");
    expect(formatCountdown(90_000)).toBe("1:30");
  });
});

describe("hasUnconfirmedPendingOrder", () => {
  const now = Date.parse("2026-12-23T10:00:00.000Z");

  it("warns while the order is unconfirmed and inside the window", () => {
    expect(
      hasUnconfirmedPendingOrder(
        { confirmationExpiresAt: now + 60_000 },
        now,
      ),
    ).toBe(true);
  });

  it("stays quiet once confirmed, expired or absent", () => {
    expect(
      hasUnconfirmedPendingOrder(
        {
          confirmationExpiresAt: now + 60_000,
          whatsappConfirmedAt: now,
          whatsappConfirmedBy: "staff-id",
        },
        now,
      ),
    ).toBe(false);
    expect(
      hasUnconfirmedPendingOrder(
        { confirmationExpiresAt: now - 1 },
        now,
      ),
    ).toBe(false);
    expect(hasUnconfirmedPendingOrder(undefined, now)).toBe(false);
  });
});
