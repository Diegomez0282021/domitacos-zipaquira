# Confirmación de pedidos por WhatsApp

El demo abre WhatsApp con el resumen del pedido y registra `whatsappConfirmedAt` cuando el cliente toca la tarjeta de confirmación. Administración ve el estado y puede solicitar la validación al cliente.

## Configuración

Copia `.env.example` a `.env` y ajusta el número del restaurante:

```env
VITE_WHATSAPP_NUMBER=573105552214
```

## Integración automática

Para enviar la confirmación sin depender de que el cliente abra WhatsApp, conecta un backend con WhatsApp Cloud API:

- `WHATSAPP_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_VERIFY_TOKEN`
- `WHATSAPP_TEMPLATE_NAME`
- `WHATSAPP_TEMPLATE_LANG`

El backend debe crear el pedido, enviar una plantilla aprobada y validar por webhook que el número que responde coincide con el teléfono del pedido. Nunca expongas el token en variables `VITE_*`.
