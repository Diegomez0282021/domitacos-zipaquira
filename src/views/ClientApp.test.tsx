// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/UI";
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
  const onSkip = vi.fn();
  const onCancelOrder = vi.fn().mockResolvedValue(true);

  const renderSuccess = (
    order: Order,
    props: Partial<{
      skipped: boolean;
      onTrack: () => void;
      onHome: () => void;
      onSkip: () => void;
      onCancelOrder: (restoreCart: boolean) => Promise<boolean>;
    }> = {},
  ) =>
    render(
      <ToastProvider>
        <OrderSuccess
          order={order}
          nudge={0}
          skipped={props.skipped ?? false}
          onTrack={props.onTrack ?? onTrack}
          onHome={props.onHome ?? onHome}
          onSkip={props.onSkip ?? onSkip}
          onCancelOrder={props.onCancelOrder ?? onCancelOrder}
        />
      </ToastProvider>,
    );

  beforeEach(() => {
    onTrack.mockReset();
    onHome.mockReset();
    onSkip.mockReset();
    onCancelOrder.mockReset();
    onCancelOrder.mockResolvedValue(true);
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    });
  });

  afterEach(() => {
    cleanup();
    mockedUseApp.mockReset();
  });

  it("keeps tracking disabled but lets the customer leave while WhatsApp confirmation is pending", () => {
    const pendingOrder = { ...demoOrder, whatsappConfirmedAt: undefined };
    mockOrderState(pendingOrder);
    renderSuccess(pendingOrder);

    const trackButton = screen.getByRole("button", {
      name: /Seguimiento pendiente de validación/i,
    });
    expect(trackButton.hasAttribute("disabled")).toBe(true);
    fireEvent.click(trackButton);
    expect(onTrack).not.toHaveBeenCalled();

    const homeButton = screen.getByRole("button", { name: /Volver al menú/i });
    expect(homeButton.hasAttribute("disabled")).toBe(false);
    fireEvent.click(homeButton);
    expect(onHome).toHaveBeenCalledOnce();
  });

  it("does not let the customer confirm the order or leave the receipt", () => {
    const pendingOrder = { ...demoOrder, whatsappConfirmedAt: undefined };
    const confirmOrderWhatsApp = vi.fn().mockResolvedValue(undefined);
    mockedUseApp.mockReturnValue({
      state: { orders: [pendingOrder] },
      confirmOrderWhatsApp,
    } as unknown as ReturnType<typeof useApp>);
    renderSuccess(pendingOrder);

    const whatsappLink = screen.getByRole("link", {
      name: /Verifica tu pedido por WhatsApp/i,
    });
    fireEvent.click(whatsappLink);

    const confirmButton = screen.getByRole("button", { name: /Ya envié mi mensaje/i });
    fireEvent.click(confirmButton);

    expect(confirmOrderWhatsApp).not.toHaveBeenCalled();
    expect(onHome).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", {
        name: /Mensaje enviado · esperando validación/i,
      }),
    ).toHaveProperty("disabled", true);
  });

  it("keeps the customer on the receipt while staff verification is pending", () => {
    const pendingOrder = { ...demoOrder, whatsappConfirmedAt: undefined };
    const confirmOrderWhatsApp = vi.fn().mockRejectedValue(
      new Error("No puedes validar este pedido por WhatsApp."),
    );
    mockedUseApp.mockReturnValue({
      state: { orders: [pendingOrder] },
      confirmOrderWhatsApp,
    } as unknown as ReturnType<typeof useApp>);
    renderSuccess(pendingOrder);

    fireEvent.click(
      screen.getByRole("link", { name: /Verifica tu pedido por WhatsApp/i }),
    );
    const sendButton = screen.getByRole("button", {
      name: /Ya envié mi mensaje/i,
    });
    fireEvent.click(sendButton);

    expect(confirmOrderWhatsApp).not.toHaveBeenCalled();
    expect(onHome).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", {
        name: /Seguimiento pendiente de validación/i,
      }),
    ).toHaveProperty("disabled", true);
  });

  it("enables actions after the order gains WhatsApp confirmation", () => {
    const pendingOrder = { ...demoOrder, whatsappConfirmedAt: undefined };
    mockOrderState(pendingOrder);

    const view = renderSuccess(pendingOrder);
    const pendingButton = screen.getByRole("button", {
      name: /Seguimiento pendiente de validación/i,
    });
    expect(pendingButton.hasAttribute("disabled")).toBe(true);

    const confirmedOrder = {
      ...pendingOrder,
      whatsappConfirmedAt: Date.now(),
      whatsappConfirmedBy: "staff-profile-id",
    };
    mockOrderState(confirmedOrder);
    view.rerender(
      <ToastProvider>
        <OrderSuccess
          order={confirmedOrder}
          nudge={0}
          skipped={false}
          onTrack={onTrack}
          onHome={onHome}
          onSkip={onSkip}
          onCancelOrder={onCancelOrder}
        />
      </ToastProvider>,
    );

    const trackButton = screen.getByRole("button", { name: /Seguir mi pedido/i });
    expect(trackButton.hasAttribute("disabled")).toBe(false);
    expect(screen.getByText("Pedido verificado por WhatsApp")).toBeTruthy();
    expect(
      screen.getByText(
        "Nuestro equipo confirmó tu pedido. Puedes consultar tu pedido aquí o en la campana de notificaciones.",
      ),
    ).toBeTruthy();
    fireEvent.click(trackButton);
    expect(onTrack).toHaveBeenCalledOnce();
  });

  it("enables actions when the customer explicitly chooses to continue unverified", () => {
    const pendingOrder = { ...demoOrder, whatsappConfirmedAt: undefined };
    mockOrderState(pendingOrder);

    const view = renderSuccess(pendingOrder);
    fireEvent.click(screen.getByRole("button", { name: /Continuar sin verificar/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Sí, continuar sin verificar/i }),
    );
    expect(onSkip).toHaveBeenCalledOnce();

    view.rerender(
      <ToastProvider>
        <OrderSuccess
          order={pendingOrder}
          nudge={0}
          skipped
          onTrack={onTrack}
          onHome={onHome}
          onSkip={onSkip}
          onCancelOrder={onCancelOrder}
        />
      </ToastProvider>,
    );
    expect(
      screen
        .getByRole("button", {
          name: /Seguimiento pendiente de validación/i,
        })
        .hasAttribute("disabled"),
    ).toBe(false);
  });

  it("cancels the pending order and restores the cart when going back", async () => {
    const pendingOrder = { ...demoOrder, whatsappConfirmedAt: undefined };
    mockOrderState(pendingOrder);
    const cancel = vi.fn().mockResolvedValue(true);
    renderSuccess(pendingOrder, { onCancelOrder: cancel });

    fireEvent.click(
      screen.getByRole("button", { name: /Volver y agregar más/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Sí, volver al carrito/i }),
    );

    await waitFor(() => expect(cancel).toHaveBeenCalledWith(true));
  });

  it("blocks the WhatsApp step and offers a reorder after the window expires", () => {
    const expiredOrder = {
      ...demoOrder,
      whatsappConfirmedAt: undefined,
      whatsappConfirmedBy: undefined,
      confirmationExpiresAt: Date.now() - 1000,
    };
    mockOrderState(expiredOrder);
    renderSuccess(expiredOrder);

    expect(
      screen.getByText(/El tiempo para confirmar expiró/i),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Ya envié mi mensaje/i }),
    ).toBeNull();
    expect(
      screen.getByRole("link", { name: /Verifica tu pedido por WhatsApp/i }),
    ).toHaveProperty("ariaDisabled", "true");
  });
});
