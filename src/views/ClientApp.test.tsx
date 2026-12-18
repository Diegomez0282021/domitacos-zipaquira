import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../data";
import { useApp } from "../store";
import type { Order } from "../types";
import { OrderSuccess } from "./ClientApp";

vi.mock("../store", () => ({
  useApp: vi.fn(),
}));

const demoOrder = createInitialState().orders.find(
  (order) => order.serviceType === "delivery",
);
if (!demoOrder) throw new Error("The demo state needs an order for this test.");

const mockedUseApp = vi.mocked(useApp);

function mockOrderState(order: Order) {
  mockedUseApp.mockReturnValue({
    state: { orders: [order] },
    confirmOrderWhatsApp: vi.fn().mockResolvedValue(undefined),
  } as unknown as ReturnType<typeof useApp>);
}

describe("OrderSuccess WhatsApp confirmation gate", () => {
  const onTrack = vi.fn();
  const onHome = vi.fn();

  beforeEach(() => {
    onTrack.mockReset();
    onHome.mockReset();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    });
  });

  afterEach(() => {
    cleanup();
    mockedUseApp.mockReset();
  });

  it("keeps tracking disabled while WhatsApp confirmation is pending", () => {
    const pendingOrder = { ...demoOrder, whatsappConfirmedAt: undefined };
    mockOrderState(pendingOrder);

    render(
      <OrderSuccess order={pendingOrder} onTrack={onTrack} onHome={onHome} />,
    );

    const trackButton = screen.getByRole("button", { name: /Seguir mi pedido/i });
    expect(trackButton.hasAttribute("disabled")).toBe(true);

    fireEvent.click(trackButton);
    expect(onTrack).not.toHaveBeenCalled();

    const homeButton = screen.getByRole("button", { name: /Volver al menú/i });
    expect(homeButton.hasAttribute("disabled")).toBe(false);
    fireEvent.click(homeButton);
    expect(onHome).toHaveBeenCalledOnce();
  });

  it("enables tracking after the order gains WhatsApp confirmation", () => {
    const pendingOrder = { ...demoOrder, whatsappConfirmedAt: undefined };
    mockOrderState(pendingOrder);

    const view = render(
      <OrderSuccess order={pendingOrder} onTrack={onTrack} onHome={onHome} />,
    );
    const trackButton = screen.getByRole("button", { name: /Seguir mi pedido/i });
    expect(trackButton.hasAttribute("disabled")).toBe(true);

    const confirmedOrder = {
      ...pendingOrder,
      whatsappConfirmedAt: Date.now(),
    };
    mockOrderState(confirmedOrder);
    view.rerender(
      <OrderSuccess order={confirmedOrder} onTrack={onTrack} onHome={onHome} />,
    );

    expect(trackButton.hasAttribute("disabled")).toBe(false);
    fireEvent.click(trackButton);
    expect(onTrack).toHaveBeenCalledOnce();
  });
});
