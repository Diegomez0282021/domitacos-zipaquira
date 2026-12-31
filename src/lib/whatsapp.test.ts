import { describe, expect, it } from "vitest";
import { createInitialState } from "../data";
import {
  buildCustomerWhatsAppChatLink,
  buildGeneralWhatsAppLink,
  buildOrderWhatsAppMessage,
  buildRestaurantOrderWhatsAppLink,
  buildRestaurantWhatsAppLink,
} from "./whatsapp";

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

describe("restaurant WhatsApp links", () => {
  const order = createInitialState().orders.find(
    (item) => item.serviceType === "delivery",
  );
  if (!order) throw new Error("The demo state needs a delivery order.");

  it("always uses the official business number", () => {
    expect(buildRestaurantWhatsAppLink("hola")).toBe(
      "https://wa.me/573219954827?text=hola",
    );
    expect(buildGeneralWhatsAppLink()).toBe(
      `https://wa.me/573219954827?text=${encodeURIComponent("Hola DomiTacos, quiero hacer un pedido.")}`,
    );
  });

  it("builds the order verification link to the official number with the code", () => {
    const link = buildRestaurantOrderWhatsAppLink(order, {
      name: "DomiTacos Zipaquirá Centro",
    });
    expect(link.startsWith("https://wa.me/573219954827?text=")).toBe(true);
    const decoded = decodeURIComponent(link.split("?text=")[1]);
    expect(decoded).toContain(`Código: ${order.code}`);
    expect(decoded).toContain("Sucursal: DomiTacos Zipaquirá Centro");
    expect(decoded).not.toContain("310 555 2214");
  });

  it("does not include placeholder branch phones in the message", () => {
    const message = buildOrderWhatsAppMessage(order, {
      name: "DomiTacos Zipaquirá Centro",
    });
    expect(message).not.toContain("Contacto:");
    expect(message).toContain(`Código: ${order.code}`);
  });
});
