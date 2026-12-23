import { jsPDF } from "jspdf";
import { STORE } from "../data";
import type { StoreInfo } from "../types";
import {
  money,
  orderEta,
  orderItemsCount,
  orderLocation,
  PAYMENT_LABELS,
  statusLabelFor,
} from "../lib";
import type { Order } from "../types";
import { isWhatsappConfirmationVerified } from "./whatsappConfirmation";

/**
 * Generación de PDFs de DomiTacos.
 *
 * Regla de producto: estas funciones SOLO crean y descargan el archivo PDF.
 * No abren el diálogo de impresión del navegador; la impresión se hace después,
 * desde el archivo descargado.
 */

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 14;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const FOOTER_Y = PAGE_HEIGHT - 12;

const COLORS = {
  ink: [30, 42, 35] as const,
  muted: [112, 106, 98] as const,
  line: [214, 205, 192] as const,
  soft: [247, 242, 233] as const,
  brand: [166, 61, 50] as const,
  gold: [201, 151, 66] as const,
  white: [255, 255, 255] as const,
};

function sanitizeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9-_]+/g, "-").replace(/-+/g, "-");
}

function stamp(): string {
  return new Date().toLocaleString("es-CO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function createDoc(documentTitle: string): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  doc.setProperties({
    title: documentTitle,
    subject: "DomiTacos Zipaquirá",
    author: "DomiTacos",
    creator: "DomiTacos",
  });
  return doc;
}

function drawHeader(
  doc: jsPDF,
  documentLabel: string,
  store: StoreInfo,
): number {
  doc.setFillColor(...COLORS.brand);
  doc.rect(0, 0, PAGE_WIDTH, 29, "F");

  doc.setTextColor(...COLORS.white);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(store.name.toUpperCase(), MARGIN, 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(`${store.address} · ${store.phone}`, MARGIN, 19);
  doc.text(store.city, MARGIN, 23.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(documentLabel.toUpperCase(), PAGE_WIDTH - MARGIN, 13, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text(stamp(), PAGE_WIDTH - MARGIN, 19, { align: "right" });

  return 38;
}

function drawFooter(doc: jsPDF, note: string): void {
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...COLORS.line);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, FOOTER_Y - 4, PAGE_WIDTH - MARGIN, FOOTER_Y - 4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.muted);
    doc.text(note, MARGIN, FOOTER_Y);
    doc.text(`Página ${page} de ${pages}`, PAGE_WIDTH - MARGIN, FOOTER_Y, {
      align: "right",
    });
  }
}

function labelValue(
  doc: jsPDF,
  label: string,
  value: string,
  x: number,
  y: number,
  width: number,
): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.muted);
  doc.text(label.toUpperCase(), x, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.ink);
  const lines = doc.splitTextToSize(value || "—", width);
  doc.text(lines, x, y + 4.5);
  return y + 4.5 + lines.length * 4.2;
}

function drawSectionTitle(doc: jsPDF, title: string, y: number): number {
  doc.setFillColor(...COLORS.soft);
  doc.roundedRect(MARGIN, y - 4, CONTENT_WIDTH, 8, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.ink);
  doc.text(title.toUpperCase(), MARGIN + 3, y + 1);
  return y + 10;
}

function drawItemsTable(
  doc: jsPDF,
  order: Order,
  startY: number,
  store: StoreInfo,
): number {
  let y = startY;
  const xQty = MARGIN + 2;
  const xName = MARGIN + 11;
  const nameWidth = 100;
  const xUnit = MARGIN + 118;
  const xTotal = PAGE_WIDTH - MARGIN - 2;

  doc.setDrawColor(...COLORS.line);
  doc.setFillColor(...COLORS.soft);
  doc.rect(MARGIN, y - 5, CONTENT_WIDTH, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.muted);
  doc.text("CANT.", xQty, y);
  doc.text("PRODUCTO", xName, y);
  doc.text("VALOR", xUnit, y, { align: "right" });
  doc.text("TOTAL", xTotal, y, { align: "right" });
  y += 7;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);

  for (const item of order.items) {
    const nameLines = doc.splitTextToSize(item.name, nameWidth);
    const noteLines = item.notes
      ? doc.splitTextToSize(item.notes, nameWidth - 4)
      : [];
    const rowHeight = 5.5 + Math.max(0, nameLines.length - 1) * 3.8 + noteLines.length * 3.6;

    if (y + rowHeight > PAGE_HEIGHT - 30) {
      doc.addPage();
      y = drawHeader(doc, "Comprobante de pedido", store);
    }

    doc.setTextColor(...COLORS.ink);
    doc.text(String(item.quantity), xQty, y);
    doc.text(nameLines, xName, y);
    doc.text(money(item.price), xUnit, y, { align: "right" });
    doc.text(money(item.price * item.quantity), xTotal, y, { align: "right" });

    let noteY = y + 3.6 + Math.max(1, nameLines.length) * 3.2;
    if (noteLines.length) {
      doc.setFontSize(7);
      doc.setTextColor(...COLORS.muted);
      doc.text(noteLines, xName, noteY);
      doc.setFontSize(8.5);
    }

    y += rowHeight;
    doc.setDrawColor(...COLORS.line);
    doc.setLineWidth(0.15);
    doc.line(MARGIN, y - 2, PAGE_WIDTH - MARGIN, y - 2);
  }

  return y + 3;
}

function drawTotals(doc: jsPDF, order: Order, startY: number): number {
  let y = startY;
  const labelX = PAGE_WIDTH - MARGIN - 62;
  const valueX = PAGE_WIDTH - MARGIN;

  const row = (label: string, value: string, strong = false) => {
    doc.setFont("helvetica", strong ? "bold" : "normal");
    doc.setFontSize(strong ? 10 : 8.5);
    const tone = strong ? COLORS.ink : COLORS.muted;
    doc.setTextColor(tone[0], tone[1], tone[2]);
    doc.text(label, labelX, y);
    doc.setTextColor(...COLORS.ink);
    doc.text(value, valueX, y, { align: "right" });
    y += strong ? 7 : 5.5;
  };

  row("Subtotal", money(order.subtotal));
  row(order.serviceType === "dine_in" ? "Servicio en mesa" : "Domicilio", money(order.deliveryFee));
  if (order.tip) row("Propina", money(order.tip));

  doc.setDrawColor(...COLORS.ink);
  doc.setLineWidth(0.3);
  doc.line(labelX, y - 3, valueX, y - 3);
  y += 1;
  row("TOTAL", money(order.total), true);
  return y;
}

export function downloadOrderPdf(order: Order, store: StoreInfo = STORE): void {
  const doc = createDoc(`Pedido ${order.code}`);
  let y = drawHeader(doc, "Comprobante de pedido", store);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.setTextColor(...COLORS.ink);
  doc.text(`Pedido ${order.code}`, MARGIN, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.muted);
  const totalItems = orderItemsCount(order);
  doc.text(
    `${statusLabelFor(order)} · ${totalItems} ${totalItems === 1 ? "ítem" : "ítems"} · ${
      order.serviceType === "dine_in" ? "Servicio en mesa" : "Domicilio"
    }`,
    MARGIN,
    y + 7,
  );
  y += 16;

  y = drawSectionTitle(doc, "Datos del pedido", y);

  const columnWidth = (CONTENT_WIDTH - 8) / 2;
  const leftX = MARGIN;
  const rightX = MARGIN + columnWidth + 8;
  let leftY = y;
  let rightY = y;

  leftY = labelValue(doc, "Cliente", order.customerName, leftX, leftY, columnWidth);
  leftY += 3;
  leftY = labelValue(doc, "Teléfono", order.phone, leftX, leftY, columnWidth);
  leftY += 3;
  leftY = labelValue(
    doc,
    order.serviceType === "dine_in" ? "Ubicación" : "Dirección",
    orderLocation(order),
    leftX,
    leftY,
    columnWidth,
  );
  leftY += 3;
  leftY = labelValue(
    doc,
    order.serviceType === "dine_in" ? "Mesero" : "Domiciliario",
    order.serviceType === "dine_in"
      ? order.waiter || "Sin asignar"
      : order.courier || "Sin asignar",
    leftX,
    leftY,
    columnWidth,
  );

  rightY = labelValue(
    doc,
    "Fecha del pedido",
    new Date(order.createdAt).toLocaleString("es-CO"),
    rightX,
    rightY,
    columnWidth,
  );
  rightY += 3;
  rightY = labelValue(
    doc,
    "Método de pago",
    `${PAYMENT_LABELS[order.paymentMethod]} · ${
      order.paidAt ? `Pagado ${new Date(order.paidAt).toLocaleTimeString("es-CO")}` : "Pago al recibir"
    }`,
    rightX,
    rightY,
    columnWidth,
  );
  rightY += 3;
  rightY = labelValue(
    doc,
    "Estado",
    statusLabelFor(order),
    rightX,
    rightY,
    columnWidth,
  );

  y = Math.max(leftY, rightY) + 4;

  if (order.addressNotes) {
    y = labelValue(doc, "Indicaciones", order.addressNotes, MARGIN, y, CONTENT_WIDTH);
    y += 4;
  }

  y = drawSectionTitle(doc, "Productos", y + 2);
  y = drawItemsTable(doc, order, y, store);
  y = drawTotals(doc, order, y + 2);

  y += 2;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.muted);
  doc.text(
    isWhatsappConfirmationVerified({
      confirmedAt: order.whatsappConfirmedAt,
      confirmedBy: order.whatsappConfirmedBy,
    })
      ? "Pedido confirmado por WhatsApp."
      : "Confirmación por WhatsApp pendiente.",
    MARGIN,
    y,
  );

  drawFooter(
    doc,
    `Documento generado por DomiTacos · ${stamp()} · Este archivo se puede imprimir cuando lo necesites.`,
  );
  doc.save(`domitacos-pedido-${sanitizeFilename(order.code)}.pdf`);
}

function drawKitchenOrder(
  doc: jsPDF,
  order: Order,
  startY: number,
  store: StoreInfo,
): number {
  let y = startY;

  doc.setFillColor(...COLORS.soft);
  doc.roundedRect(MARGIN, y - 5, CONTENT_WIDTH, 10, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.ink);
  doc.text(order.code, MARGIN + 3, y + 2);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const itemCount = orderItemsCount(order);
  doc.text(
    `${order.serviceType === "dine_in" ? orderLocation(order) : "Domicilio"} · ${formatTime(
      order.createdAt,
    )} · ${itemCount} ${itemCount === 1 ? "ítem" : "ítems"}`,
    PAGE_WIDTH - MARGIN - 3,
    y + 2,
    { align: "right" },
  );
  y += 13;

  for (const item of order.items) {
    const lines = doc.splitTextToSize(item.name, 145);
    const noteLines = item.notes ? doc.splitTextToSize(item.notes, 135) : [];
    const height = 6.5 + Math.max(0, lines.length - 1) * 4 + noteLines.length * 4;

    if (y + height > PAGE_HEIGHT - 30) {
      doc.addPage();
      y = drawHeader(doc, "Comanda de cocina", store);
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.brand);
    doc.text(`${item.quantity}×`, MARGIN + 2, y);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.ink);
    doc.text(lines, MARGIN + 12, y);

    if (noteLines.length) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.muted);
      doc.text(noteLines, MARGIN + 12, y + 4 + Math.max(0, lines.length - 1) * 3.6);
    }

    y += height;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.muted);
  doc.text(
    `Cliente: ${order.customerName} · ${order.phone || "sin teléfono"} · ${orderEta(order)}`,
    MARGIN,
    y,
  );

  doc.setDrawColor(...COLORS.line);
  doc.setLineWidth(0.2);
  doc.line(MARGIN, y + 4, PAGE_WIDTH - MARGIN, y + 4);
  return y + 10;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("es-CO", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function downloadKitchenOrderPdf(
  order: Order,
  store: StoreInfo = STORE,
): void {
  const width = 80;
  const margin = 5;
  const contentWidth = width - margin * 2;
  const itemLines = order.items.reduce((total, item) => {
    const nameLines = Math.max(1, Math.ceil(item.name.length / 22));
    const noteLines = item.notes
      ? Math.max(1, Math.ceil(item.notes.length / 28))
      : 0;
    return total + nameLines * 4.5 + noteLines * 3.6 + 3;
  }, 0);
  const extraBlock =
    order.serviceType === "dine_in" ? 18 : 30;
  const height = Math.max(
    80,
    Math.ceil(48 + itemLines + extraBlock + (order.addressNotes ? 8 : 0)),
  );
  const doc = new jsPDF({
    unit: "mm",
    format: [width, height],
    compress: true,
  });
  doc.setProperties({
    title: `Comanda ${order.code}`,
    subject: "DomiTacos Zipaquirá",
    author: "DomiTacos",
    creator: "DomiTacos",
  });

  const center = width / 2;
  let y = 8;
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("DOMITACOS", center, y, { align: "center" });
  y += 5;
  doc.setFontSize(9);
  doc.text(store.name, center, y, { align: "center", maxWidth: contentWidth });
  y += 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.text(`${store.address} · ${store.city}`, center, y, {
    align: "center",
    maxWidth: contentWidth,
  });
  y += 3.2;
  doc.text(`Tel. ${store.phone}`, center, y, { align: "center" });
  y += 3.5;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.line(margin, y, width - margin, y);
  doc.setLineDashPattern([], 0);
  y += 5.5;

  const dineIn = order.serviceType === "dine_in";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(dineIn ? `MESA ${order.tableNumber ?? ""}` : "DOMICILIO", margin, y);
  doc.text(order.code, width - margin, y, { align: "right" });
  y += 5;
  doc.setFontSize(7.5);
  doc.text(
    `${formatTime(order.createdAt)} · ${orderItemsCount(order)} ${
      orderItemsCount(order) === 1 ? "ítem" : "ítems"
    }`,
    margin,
    y,
  );
  doc.text(dineIn ? order.tableZone ?? "" : "Para entregar", width - margin, y, {
    align: "right",
  });
  y += 4;
  if (dineIn && order.waiter) {
    doc.setFont("helvetica", "normal");
    doc.text(`Mesero: ${order.waiter}`, margin, y);
    y += 4;
  }

  const rule = () => {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.line(margin, y, width - margin, y);
    doc.setLineDashPattern([], 0);
    y += 4.5;
  };
  rule();

  for (const item of order.items) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    const qty = `${item.quantity}x`;
    doc.text(qty, margin, y);
    const lines = doc.splitTextToSize(item.name, contentWidth - 8);
    doc.text(lines, margin + 7, y);
    y += Math.max(1, lines.length) * 4.4;
    if (item.notes) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      const noteLines = doc.splitTextToSize(`NOTA: ${item.notes}`, contentWidth - 8);
      doc.text(noteLines, margin + 7, y);
      y += noteLines.length * 3.5;
    }
    y += 2.4;
  }

  rule();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  if (dineIn) {
    doc.text(
      `SERVIR EN MESA ${order.tableNumber ?? ""} · ${order.tableZone ?? ""}`,
      center,
      y,
      { align: "center", maxWidth: contentWidth },
    );
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(`Cliente: ${order.customerName}`, margin, y);
    y += 4;
  } else {
    doc.text(
      `ENTREGA A DOMICILIO · ${order.customerName} · ${order.phone || "sin teléfono"}`,
      margin,
      y,
      { maxWidth: contentWidth },
    );
    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    const addressLines = doc.splitTextToSize(
      `${order.address || orderLocation(order)}${order.addressNotes ? ` · ${order.addressNotes}` : ""}`,
      contentWidth,
    );
    doc.text(addressLines, margin, y);
    y += addressLines.length * 3.5 + 1;
    doc.setFont("helvetica", "bold");
    doc.text(
      `Domicilio ${money(order.deliveryFee)} · Total ${money(order.total)}`,
      margin,
      y,
    );
    y += 4.5;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.text(
    `${order.code} · ${store.name} · ${stamp()}`,
    center,
    Math.min(y + 2, height - 5),
    { align: "center", maxWidth: contentWidth },
  );
  doc.save(`domitacos-comanda-${sanitizeFilename(order.code)}.pdf`);
}

export function downloadKitchenTurnPdf(
  orders: Order[],
  store: StoreInfo = STORE,
): void {
  const doc = createDoc("Turno de cocina");
  let y = drawHeader(doc, "Turno de cocina", store);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(...COLORS.ink);
  doc.text("Turno de cocina", MARGIN, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.muted);
  doc.text(
    `${orders.length} ${orders.length === 1 ? "comanda activa" : "comandas activas"} · ${stamp()}`,
    MARGIN,
    y + 7,
  );
  y += 17;

  if (orders.length === 0) {
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.muted);
    doc.text("No hay comandas pendientes en este momento.", MARGIN, y);
  } else {
    for (const order of orders) {
      if (y > PAGE_HEIGHT - 60) {
        doc.addPage();
        y = drawHeader(doc, "Turno de cocina", store);
      }
      y = drawKitchenOrder(doc, order, y, store);
    }
  }

  drawFooter(
    doc,
    "Turno de cocina · Generado por DomiTacos · La impresión se realiza después, desde este PDF.",
  );
  doc.save(`domitacos-turno-${new Date().toISOString().slice(0, 10)}.pdf`);
}
