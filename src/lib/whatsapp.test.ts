import { describe, expect, it } from "vitest";
import { buildCustomerWhatsAppChatLink } from "./whatsapp";

describe("buildCustomerWhatsAppChatLink", () => {
  it("builds a wa.me link for a Colombian local number", () => {
    expect(buildCustomerWhatsAppChatLink("312 456 7890")).toBe(
      "https://wa.me/573124567890",
    );
  });

  it("preserves an international Colombian number", () => {
    expect(buildCustomerWhatsAppChatLink("+57 312 456 7890")).toBe(
      "https://wa.me/573124567890",
    );
  });

  it("returns no link when the order has no phone number", () => {
    expect(buildCustomerWhatsAppChatLink("")).toBe("");
  });
});
