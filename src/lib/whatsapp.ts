import { money } from "../lib";
import type { Order } from "../types";

/**
 * Número del restaurante en formato internacional, sin "+" ni espacios.
 * Se puede sobreescribir con VITE_WHATSAPP_NUMBER en el archivo .env.
 */
const FALLBACK_NUMBER = "573105552214";

const digits = (value: string) => value.replace(/\D/g, "");

export const RESTAURANT_WHATSAPP_NUMBER = digits(
  import.meta.env.VITE_WHATSAPP_NUMBER || FALLBACK_NUMBER,
);

export const RESTAURANT_WHATSAPP_DISPLAY = "+57 310 555 2214";

const paymentLabels: Record<Order["paymentMethod"], string> = {
  cash: "Efectivo al recibir",
  nequi: "Nequi al recibir",
  daviplata: "Daviplata al recibir",
  bancolombia: "Bancolombia al recibir",
  llaves: "Llaves al recibir",
  card: "Tarjeta",
};

const serviceLabel = (order: Order) =>
  order.serviceType === "dine_in"
    ? `Mesa ${order.tableNumber} · ${order.tableZone}`
    : `Domicilio · ${order.address}`;

const itemLines = (order: Order) =>
  order.items.map((item) => {
    const notes = item.notes ? ` — ${item.notes}` : "";
    return `• ${item.quantity}× ${item.name}${notes}`;
  });

/**
 * Mensaje que el cliente envía al restaurante para validar su pedido.
 * Incluye código, datos de contacto y detalle completo para contrastar
 * contra el pedido creado en el sistema.
 */
export interface WhatsAppBranchContact {
  name?: string;
  phone?: string;
}

export function buildOrderWhatsAppMessage(
  order: Order,
  branch?: WhatsAppBranchContact,
) {
  const lines = [
    "Hola DomiTacos, quiero confirmar mi pedido:",
    "",
    ...(branch?.name ? [`Sucursal: ${branch.name}`] : []),
    ...(branch?.phone ? [`Contacto: ${branch.phone}`] : []),
    ...(branch?.name || branch?.phone ? [""] : []),
    `Código: ${order.code}`,
    `Cliente: ${order.customerName}`,
    `Teléfono: ${order.phone}`,
    `Servicio: ${serviceLabel(order)}`,
  ];

  if (order.serviceType === "delivery" && order.addressNotes) {
    lines.push(`Indicaciones: ${order.addressNotes}`);
  }

  lines.push(
    "",
    "Productos:",
    ...itemLines(order),
    "",
    `Subtotal: ${money(order.subtotal)}`,
  );

  if (order.deliveryFee > 0) {
    lines.push(`Domicilio: ${money(order.deliveryFee)}`);
  }

  if (order.tip && order.tip > 0) {
    lines.push(`Propina: ${money(order.tip)}`);
  }

  lines.push(
    `Total: ${money(order.total)}`,
    `Pago: ${paymentLabels[order.paymentMethod]}`,
  );

  if (order.paymentNotes) {
    lines.push(`Notas: ${order.paymentNotes}`);
  }

  lines.push(
    "",
    "Confirmo que este pedido fue realizado por mí. ¡Gracias!",
  );

  return lines.join("\n");
}

export function buildRestaurantWhatsAppLink(message: string, phone?: string) {
  const number = phone ? customerWhatsAppNumber(phone) : "";
  return `https://wa.me/${number || RESTAURANT_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function buildRestaurantOrderWhatsAppLink(
  order: Order,
  branch?: WhatsAppBranchContact,
) {
  return buildRestaurantWhatsAppLink(
    buildOrderWhatsAppMessage(order, branch),
    branch?.phone,
  );
}

export function buildGeneralWhatsAppLink(
  message = "Hola DomiTacos, quiero hacer un pedido.",
  phone?: string,
) {
  return buildRestaurantWhatsAppLink(message, phone);
}

/**
 * Normaliza números colombianos para wa.me. Si el teléfono local tiene
 * 10 dígitos se agrega el indicativo 57; si ya viene completo se respeta.
 */
export function customerWhatsAppNumber(phone: string) {
  const value = digits(phone);
  if (!value) return "";
  if (value.startsWith("57") && value.length >= 11) return value;
  if (value.length === 10) return `57${value}`;
  return value;
}

export function buildCustomerWhatsAppChatLink(phone: string) {
  const number = customerWhatsAppNumber(phone);
  return number ? `https://wa.me/${number}` : "";
}

/**
 * Mensaje que el equipo envía al cliente para verificar que el pedido
 * realmente existe antes de prepararlo o despacharlo.
 */
export function buildCustomerOrderWhatsAppLink(
  order: Order,
  branchName?: string,
) {
  const phone = customerWhatsAppNumber(order.phone);
  if (!phone) return "";

  const message = [
    `Hola ${order.customerName.split(" ")[0]}, te escribimos de ${branchName || "DomiTacos"}.`,
    `Registramos el pedido ${order.code} por ${money(order.total)}.`,
    "¿Nos confirmas que lo realizaste para continuar con la preparación?",
    "Si no reconoces este pedido, ignora este mensaje.",
  ].join(" ");

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
