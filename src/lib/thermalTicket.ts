import type { Order, StoreInfo } from "../types";
import { money, orderItemsCount, orderLocation } from "../lib";
import { needsWhatsappConfirmationBeforeKitchen } from "./orderActions";

/** Ancho térmico estándar para mini impresoras de cocina (80 mm). */
export const THERMAL_TICKET_WIDTH_MM = 80;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function ticketTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("es-CO", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ticketDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function buildSingleTicket(order: Order, store: StoreInfo): string {
  const dineIn = order.serviceType === "dine_in";
  const itemCount = orderItemsCount(order);
  const waiter = order.waiter?.trim();
  const items = order.items
    .map((item) => {
      const note = item.notes.trim()
        ? `<div class="item-note">NOTA: ${escapeHtml(item.notes.trim())}</div>`
        : "";
      return `<div class="item">
        <span class="item-qty">${item.quantity}x</span>
        <span class="item-name">${escapeHtml(item.name)}</span>
      </div>${note}`;
    })
    .join("");

  const locationBlock = dineIn
    ? `<div class="callout">SERVIR EN MESA ${escapeHtml(String(order.tableNumber ?? ""))} · ${escapeHtml(
        order.tableZone ?? "",
      )}</div>`
    : `<div class="block">
        <div class="label">ENTREGA A DOMICILIO</div>
        <div class="strong">${escapeHtml(order.customerName)} · ${escapeHtml(order.phone || "sin teléfono")}</div>
        <div>${escapeHtml(order.address || orderLocation(order))}</div>
        ${
          order.addressNotes
            ? `<div class="note">Indicaciones: ${escapeHtml(order.addressNotes)}</div>`
            : ""
        }
        <div>Domicilio ${escapeHtml(money(order.deliveryFee))} · Total ${escapeHtml(money(order.total))}</div>
      </div>`;

  return `<section class="ticket">
    <div class="center brand">DOMITACOS</div>
    <div class="center branch">${escapeHtml(store.name)}</div>
    <div class="center tiny">${escapeHtml(store.address)} · ${escapeHtml(store.city)}</div>
    <div class="center tiny">Tel. ${escapeHtml(store.phone)}</div>

    <hr />

    <div class="row hero">
      <span>${dineIn ? `MESA ${escapeHtml(String(order.tableNumber ?? ""))}` : "DOMICILIO"}</span>
      <span>${escapeHtml(order.code)}</span>
    </div>
    <div class="row">
      <span>${escapeHtml(ticketDate(order.createdAt))}</span>
      <span>${escapeHtml(ticketTime(order.createdAt))}</span>
    </div>
    <div class="row">
      <span>${itemCount} ${itemCount === 1 ? "ítem" : "ítems"}</span>
      <span>${dineIn ? escapeHtml(order.tableZone ?? "") : "Para entregar"}</span>
    </div>
    ${
      dineIn && waiter
        ? `<div class="row"><span>Mesero: ${escapeHtml(waiter)}</span><span>Comanda</span></div>`
        : ""
    }
    ${
      needsWhatsappConfirmationBeforeKitchen(order)
        ? `<div class="callout callout--warn">WHATSAPP PENDIENTE DE VALIDAR</div>`
        : ""
    }

    <hr />

    <div class="items">${items}</div>

    <hr />

    ${
      dineIn
        ? `<div class="block"><div class="label">CLIENTE</div><div>${escapeHtml(order.customerName)}</div></div>${locationBlock}`
        : locationBlock
    }

    <div class="center tiny footer">
      ${escapeHtml(order.code)} · ${escapeHtml(store.name)} · ${escapeHtml(
        ticketDate(Date.now()),
      )} ${escapeHtml(ticketTime(Date.now()))}
    </div>
    <div class="center tiny">Comanda de cocina · DomiTacos</div>
  </section>`;
}

export function buildThermalTicketsHtml(
  orders: readonly Order[],
  store: StoreInfo,
): string {
  const tickets = orders.map((order) => buildSingleTicket(order, store)).join("");
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Comandas DomiTacos</title>
<style>
  @page { size: ${THERMAL_TICKET_WIDTH_MM}mm auto; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: ${THERMAL_TICKET_WIDTH_MM}mm;
    background: #fff;
    color: #000;
    font-family: "Courier New", Courier, monospace;
    font-size: 12px;
    line-height: 1.25;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .ticket {
    width: ${THERMAL_TICKET_WIDTH_MM}mm;
    padding: 3mm 4mm 5mm;
    page-break-after: always;
    break-after: page;
  }
  .ticket:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .center { text-align: center; }
  .brand { font-size: 20px; font-weight: 900; letter-spacing: 1px; }
  .branch { font-size: 13px; font-weight: 700; margin-top: 1px; }
  .tiny { font-size: 10px; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .hero { font-size: 18px; font-weight: 900; margin: 1px 0 2px; }
  .strong { font-weight: 700; }
  .label { font-size: 10px; font-weight: 700; letter-spacing: 0.5px; }
  .block { margin: 4px 0; }
  .note { font-size: 11px; }
  hr { border: 0; border-top: 1px dashed #000; margin: 2.5mm 0; }
  .items { display: flex; flex-direction: column; gap: 1.5mm; }
  .item { display: flex; align-items: flex-start; gap: 2mm; font-size: 15px; font-weight: 700; }
  .item-qty { flex: 0 0 9mm; }
  .item-name { flex: 1; min-width: 0; word-break: break-word; }
  .item-note { margin: -0.5mm 0 0 11mm; font-size: 11px; font-weight: 700; }
  .callout {
    margin: 2mm 0;
    padding: 1.5mm 2mm;
    border: 1.5px solid #000;
    text-align: center;
    font-size: 15px;
    font-weight: 900;
  }
  .callout--warn { font-size: 11px; }
  .footer { margin-top: 3mm; }
</style>
</head>
<body>${tickets}</body>
</html>`;
}

/**
 * Envía las comandas a la mini impresora térmica usando el diálogo de
 * impresión del navegador dentro de un iframe oculto. Con la impresora
 * configurada como predeterminada y "silenciosa" (kiosk/print), imprime
 * automáticamente al entrar cada pedido.
 */
export function printThermalTickets(
  orders: readonly Order[],
  store: StoreInfo,
): Promise<boolean> {
  if (typeof document === "undefined" || orders.length === 0) {
    return Promise.resolve(false);
  }
  const html = buildThermalTicketsHtml(orders, store);
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("tabindex", "-1");
    frame.style.cssText =
      "position:fixed;left:-10000px;top:0;width:80mm;height:0;border:0;opacity:0;pointer-events:none;";
    document.body.appendChild(frame);

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.setTimeout(() => frame.remove(), 500);
      resolve(ok);
    };

    const trigger = () => {
      if (settled) return;
      try {
        const win = frame.contentWindow;
        if (!win) {
          finish(false);
          return;
        }
        win.onafterprint = () => finish(true);
        win.focus();
        win.print();
        window.setTimeout(() => finish(true), 700);
      } catch {
        finish(false);
      }
    };

    frame.onload = () => {
      window.setTimeout(trigger, 80);
    };

    frame.srcdoc = html;

    // Respaldo por si el navegador no dispara onload en iframes ocultos.
    window.setTimeout(trigger, 900);
  });
}
