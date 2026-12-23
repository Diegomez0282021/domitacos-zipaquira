import { describe, expect, it } from "vitest";
import type { Order, StoreInfo } from "../types";
import {
  THERMAL_TICKET_WIDTH_MM,
  buildThermalTicketsHtml,
} from "./thermalTicket";

const store: StoreInfo = {
  name: "DomiTacos Zipaquirá Centro",
  address: "Calle 4 # 6-12, Centro",
  city: "Zipaquirá, Cundinamarca",
  phone: "310 555 2214",
  hours: "12:00 p.m. – 10:00 p.m.",
};

const baseOrder: Order = {
  id: "order-1",
  code: "DT-1052",
  createdAt: Date.UTC(2026, 11, 23, 15, 14),
  updatedAt: Date.UTC(2026, 11, 23, 15, 14),
  status: "pending",
  serviceType: "dine_in",
  tableNumber: 1,
  tableZone: "Salón",
  customerName: "Mesa 1",
  phone: "",
  address: "",
  addressNotes: "",
  paymentMethod: "cash",
  items: [
    {
      productId: "pastor",
      name: "Taco al Pastor",
      price: 16900,
      quantity: 2,
      notes: "Sin cebolla",
      image: "",
    },
    {
      productId: "quesabirria",
      name: "Quesabirria",
      price: 24900,
      quantity: 1,
      notes: "",
      image: "",
    },
  ],
  subtotal: 58700,
  deliveryFee: 0,
  total: 58700,
  etaMinutes: 22,
  waiter: "Camila Beltrán",
};

describe("buildThermalTicketsHtml", () => {
  it("formats an 80 mm thermal comanda with table, code, items and notes", () => {
    const html = buildThermalTicketsHtml([baseOrder], store);
    expect(html).toContain(
      `@page { size: ${THERMAL_TICKET_WIDTH_MM}mm auto; margin: 0; }`,
    );
    expect(html).toContain("width: 80mm");
    expect(html).toContain("DOMITACOS");
    expect(html).toContain("DomiTacos Zipaquirá Centro");
    expect(html).toContain("MESA 1");
    expect(html).toContain("DT-1052");
    expect(html).toContain("2x");
    expect(html).toContain("Taco al Pastor");
    expect(html).toContain("NOTA: Sin cebolla");
    expect(html).toContain("1x");
    expect(html).toContain("Quesabirria");
    expect(html).toContain("SERVIR EN MESA 1 · Salón");
  });

  it("prints delivery details and escapes user-provided text", () => {
    const html = buildThermalTicketsHtml(
      [
        {
          ...baseOrder,
          id: "order-2",
          code: "DT-2002",
          serviceType: "delivery",
          tableNumber: undefined,
          tableZone: undefined,
          customerName: "<Cliente & Cía>",
          address: "Calle 1 <script>alert(1)</script>",
          addressNotes: "Torre \"A\"",
          phone: "3001234567",
          deliveryFee: 6000,
          total: 64700,
        },
      ],
      store,
    );
    expect(html).toContain("ENTREGA A DOMICILIO");
    expect(html).toContain("&lt;Cliente &amp; Cía&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("Torre &quot;A&quot;");
    expect(html).toContain("Domicilio");
  });

  it("separates multiple comandas as individual thermal tickets", () => {
    const html = buildThermalTicketsHtml(
      [baseOrder, { ...baseOrder, id: "order-3", code: "DT-1053", tableNumber: 4 }],
      store,
    );
    expect(html.match(/class="ticket"/g)).toHaveLength(2);
    expect(html).toContain("DT-1052");
    expect(html).toContain("DT-1053");
    expect(html).toContain("page-break-after: always");
  });
});
