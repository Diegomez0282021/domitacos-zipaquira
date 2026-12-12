# Confirmación de pedidos por WhatsApp

El enlace `wa.me` abre un chat con el resumen del pedido, pero abrirlo no demuestra que el mensaje se haya enviado o recibido. Por eso, el clic del cliente no confirma el pedido.

Después de comprobar el mensaje recibido, un miembro de **Administración, Mesero o Domicilios** registra la validación desde el detalle del pedido de su panel. Se guarda la hora y el perfil autenticado que la hizo. Cocina, clientes y superadmin no pueden confirmar mediante esta acción.

Hasta que exista una validación guardada por el equipo, el cliente conserva el recibo inicial, pero el seguimiento del pedido, sus artículos y su historial de estados permanecen ocultos. Supabase aplica este bloqueo además de la interfaz. Las fechas históricas sin un perfil confirmador no se consideran válidas.

## Configuración

Copia `.env.example` a `.env` y ajusta el número del restaurante:

```env
VITE_WHATSAPP_NUMBER=573105552214
```

## Integración automática

Para automatizar el envío y comprobar respuestas sin una validación manual, conecta un backend con WhatsApp Cloud API:

- `WHATSAPP_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_VERIFY_TOKEN`
- `WHATSAPP_TEMPLATE_NAME`
- `WHATSAPP_TEMPLATE_LANG`

El backend debe crear el pedido, enviar una plantilla aprobada y validar por webhook que la respuesta corresponde al teléfono y pedido esperados. Nunca expongas el token en variables `VITE_*`.
