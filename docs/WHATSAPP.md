# Confirmación de pedidos por WhatsApp

## Qué queda implementado en el demo

- Al terminar el checkout, la pantalla de éxito muestra una tarjeta para **confirmar el pedido por WhatsApp**.
- El enlace abre `wa.me` con un mensaje listo que incluye:
  - Código del pedido.
  - Nombre y teléfono del cliente.
  - Domicilio o mesa.
  - Productos, cantidades y observaciones.
  - Subtotal, domicilio, total y método de pago.
- Al tocar la tarjeta se guarda `whatsappConfirmedAt` en el pedido.
- En **Administración → Pedidos → detalle** aparece el estado de validación:
  - **Sin confirmar por WhatsApp**.
  - **Confirmado por WhatsApp**.
  - Botón **Solicitar** para escribirle al cliente con el código y el total.
  - Botón **Marcar confirmado** para cuando el equipo ya verificó la respuesta.
- El enlace de WhatsApp del footer usa el mismo número configurado.

> Importante: el flujo actual es *click-to-chat*. WhatsApp se abre con el mensaje escrito, pero el usuario debe pulsar **Enviar**. El frontend no puede enviar mensajes por sí solo ni certificar que el mensaje llegó.

## Configurar el número

1. Copia `.env.example` a `.env`.
2. Ajusta el número en formato internacional, sin `+` ni espacios:

```env
VITE_WHATSAPP_NUMBER=573105552214
```

3. Reinicia el servidor de desarrollo o vuelve a compilar.

El valor por defecto está en `src/lib/whatsapp.ts`.

## Cómo convertirlo en confirmación automática

Para que el cliente reciba un WhatsApp automático y el pedido quede validado sin depender de que el cliente envíe un mensaje, se necesita un backend con **WhatsApp Cloud API** (Meta).

### Variables de entorno del backend

Nunca pongas estos secretos en variables `VITE_*` ni en el frontend.

```env
WHATSAPP_TOKEN=EAAG...
WHATSAPP_PHONE_NUMBER_ID=1234567890
WHATSAPP_VERIFY_TOKEN=un-token-largo-y-aleatorio
WHATSAPP_TEMPLATE_NAME=confirmacion_pedido_domitacos
WHATSAPP_TEMPLATE_LANG=es_CO
```

### Flujo recomendado

1. El cliente crea el pedido en el frontend.
2. El backend guarda el pedido y llama a WhatsApp Cloud API con una plantilla aprobada.
3. El cliente recibe el mensaje: “Hola Camila, recibimos tu pedido DT-1052 por $56.700. Responde CONFIRMO DT-1052 para validarlo”.
4. El webhook recibe la respuesta, valida que el número que responde sea el mismo del pedido y marca `whatsappConfirmedAt`.
5. Administración ve el pedido como **Confirmado por WhatsApp**. Los pedidos sin confirmar después de X minutos se revisan manualmente o se cancelan.

### Ejemplo de envío (Node/Express)

```js
await fetch(
  `https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizePhone(order.phone),
      type: "template",
      template: {
        name: process.env.WHATSAPP_TEMPLATE_NAME,
        language: { code: process.env.WHATSAPP_TEMPLATE_LANG },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: order.customerName.split(" ")[0] },
              { type: "text", text: order.code },
              { type: "text", text: formatMoney(order.total) },
            ],
          },
        ],
      },
    }),
  },
);
```

### Webhook de confirmación

- `GET /webhooks/whatsapp` para verificar con `hub.challenge`.
- `POST /webhooks/whatsapp` para recibir mensajes y estados.
- Cuando llegue un texto como `CONFIRMO DT-1052`:
  - Buscar el pedido por código.
  - Comparar el número remitente con `order.phone`.
  - Guardar `whatsappConfirmedAt`.
  - Responder con un mensaje de confirmación.
- Los eventos de estado (`sent`, `delivered`, `read`) sirven para auditoría, no para validar identidad.

### Recomendaciones antifraude

- No despachar pedidos de alto valor sin confirmación por WhatsApp o llamada.
- Validar que el número que responde coincida con el teléfono del pedido.
- Limitar intentos por número/IP y registrar intentos fallidos.
- Revisar manualmente pedidos sin confirmar después de 10–15 minutos.
- Pedir un código de confirmación en el mensaje y no aceptar solo “sí”.
- Tratar los teléfonos como datos personales: consentimiento, retención mínima y acceso restringido (Ley 1581 de Colombia).

## Archivos relevantes

- `src/lib/whatsapp.ts`: número, mensajes, enlaces y normalización de teléfonos.
- `src/store.tsx`: acción `confirmOrderWhatsApp`.
- `src/types.ts`: campo `whatsappConfirmedAt` en `Order`.
- `src/views/ClientApp.tsx`: tarjeta de confirmación en la pantalla de éxito.
- `src/views/AdminApp.tsx`: estado de validación en el detalle del pedido.
