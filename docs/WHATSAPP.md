# WhatsApp: confirmación de pedidos + webhook y chatbot

El enlace `wa.me` abre un chat con el resumen del pedido, pero abrirlo no demuestra que el mensaje se haya enviado o recibido. Por eso, el clic del cliente no confirma el pedido por sí solo.

Después de comprobar el mensaje recibido, un miembro de **Administración, Mesero o Domicilios** registra la validación desde el detalle del pedido de su panel. Se guarda la hora y el perfil autenticado que la hizo. Cocina, clientes y superadmin no pueden confirmar mediante esta acción.

Hasta que exista una validación guardada por el equipo, el cliente conserva el recibo inicial, pero el seguimiento del pedido, sus artículos y su historial de estados permanecen ocultos. Supabase aplica este bloqueo además de la interfaz. Las fechas históricas sin un perfil confirmador no se consideran válidas.

## Configuración del número en la app

Copia `.env.example` a `.env` y ajusta el número del restaurante:

```env
VITE_WHATSAPP_NUMBER=573219954827
```

## Webhook de WhatsApp Cloud API (Netlify Function)

Meta pide tres datos en **WhatsApp → Configuración → Configurar webhooks**:

| Campo de Meta | Qué poner | ¿Obligatorio? |
| --- | --- | --- |
| **URL de devolución de llamada** | `https://domitacosapp.netlify.app/api/whatsapp` (usa tu dominio real de Netlify) | Sí |
| **Token de verificación** | El mismo valor de `WHATSAPP_VERIFY_TOKEN` que configures en Netlify | Sí |
| **Adjunta un certificado de cliente** / Información sobre los certificados | Déjalo vacío | No (opcional) |

> El certificado de cliente (mTLS) es una seguridad adicional que Meta ofrece. **No es necesario para enlazar la app ni para que el chatbot funcione.** Si no tienes un certificado emitido por una CA, deja esos campos vacíos.

El endpoint ya está en el repo:

- `netlify/functions/whatsapp-webhook.mjs`: recibe `GET` (verificación de Meta) y `POST` (mensajes y estados).
- `netlify/lib/whatsapp.mjs`: valida la firma de Meta, arma las respuestas del chatbot y envía mensajes por la Cloud API.
- `netlify.toml`: publica la ruta limpia `/api/whatsapp`.

### 1. Generar el token de verificación

Es un texto secreto que tú inventas. Genera uno aleatorio (32 bytes en hexadecimal):

```powershell
# PowerShell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
```

```bash
# Alternativa con openssl
openssl rand -hex 32
```

Guarda el resultado; lo usarás en dos lugares: variable `WHATSAPP_VERIFY_TOKEN` de Netlify y campo **Token de verificación** de Meta.

> El repo incluye un token de verificación por defecto para el primer enlace (definido en `netlify/lib/whatsapp.mjs`). Puedes usarlo tal cual o reemplazarlo por uno propio definiendo `WHATSAPP_VERIFY_TOKEN` en Netlify. La seguridad real de los mensajes entrantes la da la firma con `WHATSAPP_APP_SECRET`.

### 2. Obtener las credenciales en Meta

En <https://developers.facebook.com/apps> → tu app:

1. **App settings → Basic → App Secret** → cópialo en `WHATSAPP_APP_SECRET`.
   Se usa para validar la firma `X-Hub-Signature-256` de cada webhook.
2. **WhatsApp → API Setup**:
   - **Phone number ID** → `WHATSAPP_PHONE_NUMBER_ID`.
   - **Access token** → `WHATSAPP_TOKEN`. El token temporal dura 24 h; para producción crea un **System User token** permanente en Business Settings con permisos `whatsapp_business_messaging` y `whatsapp_business_management`.
3. **WhatsApp → Configuration**: ahí mismo está la sección de webhooks.

### 3. Configurar variables en Netlify y desplegar

En **Netlify → Site configuration → Environment variables** agrega:

```env
WHATSAPP_VERIFY_TOKEN=<el token que generaste>
WHATSAPP_APP_SECRET=<App Secret de Meta>
WHATSAPP_TOKEN=<Access token de WhatsApp>
WHATSAPP_PHONE_NUMBER_ID=<Phone number ID>
WHATSAPP_GRAPH_VERSION=v21.0
PUBLIC_APP_URL=https://domitacosapp.netlify.app
```

> Son variables de servidor: **nunca** les pongas el prefijo `VITE_` ni las subas al repo.

Después despliega el sitio con las funciones. Si Netlify está conectado al repositorio de GitHub, basta con hacer push a `main`. Si despliegas manualmente, publica también la carpeta `netlify/`:

```bash
npm run build
npx netlify deploy --prod
```

La función queda disponible en `https://domitacosapp.netlify.app/api/whatsapp` y también en `/.netlify/functions/whatsapp-webhook`.

### 4. Pegar los datos en Meta y verificar

En **Meta → WhatsApp → Configuration → Webhooks → Edit**:

1. **URL de devolución de llamada**: `https://domitacosapp.netlify.app/api/whatsapp`
2. **Token de verificación**: el mismo `WHATSAPP_VERIFY_TOKEN`
3. Deja vacío el certificado de cliente.
4. Clic en **Verificar y guardar**. Meta hará un `GET` con `hub.mode=subscribe`, `hub.verify_token` y `hub.challenge`; la función responde el challenge si el token coincide.
5. En **Webhook fields**, suscríbete al campo **messages**.

Puedes probar la verificación manualmente antes de Meta:

```powershell
Invoke-WebRequest "https://domitacosapp.netlify.app/api/whatsapp?hub.mode=subscribe&hub.verify_token=TU_TOKEN&hub.challenge=12345" -UseBasicParsing
```

Debe responder `12345` con estado 200. Si responde 403, el token no coincide; si responde 500, falta `WHATSAPP_VERIFY_TOKEN` en Netlify.

### Diagnóstico de credenciales

Para revisar si las variables están configuradas y si el token/Phone Number ID son
válidos sin exponer sus valores:

```powershell
Invoke-WebRequest "https://domitacosapp.netlify.app/api/whatsapp?diagnostico=61b99df9e025976932019a84c312a3b09ae818a1a24893a54abd029e30772d00" -UseBasicParsing
```

Responde un JSON con `env` (booleanos de cada variable) y `graph` (resultado real
de Graph API: `ok`, número de negocio y error si el token venció o el ID no existe).

### 5. Probar el chatbot

1. En **WhatsApp → API Setup** agrega tu número personal como destinatario de prueba (mientras la app no esté publicada).
2. Envía cualquier mensaje al número de negocio de producción (**+57 321 995 4827**).
3. El webhook responde automáticamente con el mensaje de bienvenida de Tacos Xochimilco y el enlace a la app (texto libre, válido dentro de la ventana de servicio de 24 h).

> Mientras la app esté sin publicar, Meta solo entrega webhooks de prueba enviados desde el panel. Para recibir mensajes reales de producción, publica la app (**App Mode → Live**) y completa la verificación de negocio.

### Respuesta del chatbot

El chatbot reconoce saludos, preguntas frecuentes y un menú de opciones
numerado. El cliente responde con el número de la opción (por ejemplo `1`) y el
bot ejecuta esa opción.

- **Saludo o mensaje no reconocido**: envía el mensaje de bienvenida con el menú:
  1. Horarios
  2. Sedes y direcciones
  3. Hacer pedido
  4. Domicilios
  5. Hablar con alguien

  También se puede volver al menú escribiendo `opciones` (o `0`). Después de
  cada respuesta se recuerda escribir `opciones` para ver el menú de nuevo.
- **Menú / hacer pedido / precios / carta**: responde con el enlace a la app
  (`PUBLIC_APP_URL` o `https://domitacosapp.netlify.app`).
- **Horarios**: todos los días de 12:00 p. m. a 9:00 p. m. (hora de Bogotá).
  Calcula si está **Abierto ahora** o **Cerrado ahora** y cuándo abre.
- **Sedes**:
  - Sede principal: Café Estación, Cra. 10a #506, Zipaquirá.
  - Sede secundaria: Restaurante Xochimilco, Calle 3D # 13-12, Local 2C,
    Centro Comercial Nogal, Barrio San Pablo, Zipaquirá.
  - Cada una incluye enlace a Google Maps (la principal usa el enlace directo
    de Café Estación y la secundaria una búsqueda de Google Maps).
- **Domicilios**: solo se hacen envíos dentro de Zipaquirá e incluye el enlace
  para pedir.
- **Hablar con alguien**: avisa que una persona del equipo atenderá y pausa el
  bot para ese número durante `WHATSAPP_HANDOFF_MINUTES` (30 por defecto).
  Mientras está en pausa no responde; si el cliente escribe `menú`, `opciones`,
  `bot`, `inicio`, `volver` o `reiniciar`, se reactiva.
- También se puede responder con el número de la opción (1 a 5) o escribir
  directamente "horario", "dirección", "domicilio", "menú", etc.

Los textos y datos están en `netlify/lib/whatsapp.mjs` (`WELCOME_REPLY`,
`BRANCHES`, `BUSINESS_HOURS`, `BOT_MENU_SECTIONS`). Si quieres cambiar un
mensaje, una dirección o el horario, edita ese archivo y vuelve a desplegar.

#### Verificación automática de pedidos

Cuando el cliente hace un pedido desde la app, el botón de verificación abre
WhatsApp con el resumen prellenado (incluye `Código: DT-...`). Al enviarlo, el
webhook:

1. Extrae el código `DT-...` del mensaje.
2. Busca el pedido en Supabase.
3. Comprueba que el WhatsApp remitente coincida con el teléfono registrado en
   el pedido (últimos 10 dígitos).
4. Comprueba que el pedido siga pendiente, sin confirmar y sin expirar.
5. Lo marca como verificado automáticamente (`whatsapp_confirmed_at` y
   `whatsapp_confirmed_by` con el identificador interno del sistema) y responde
   al cliente por WhatsApp con la confirmación.

La app consulta el pedido cada pocos segundos y por Realtime; en cuanto queda
verificado se habilita el seguimiento y cocina puede prepararlo. Si el código
no existe, el teléfono no coincide o el pedido expiró, no se confirma y se le
responde al cliente el motivo.

Para que funcione, el backend de Netlify necesita `SUPABASE_URL` y
`SUPABASE_SERVICE_ROLE_KEY` (la misma service role que usa la recuperación de
contraseña). Los enlaces de WhatsApp del negocio usan siempre el número oficial
`VITE_WHATSAPP_NUMBER` (`573219954827`), nunca el teléfono de una sucursal.

#### Pausa para atención humana

Para que la pausa sobreviva entre invocaciones de Netlify, aplica la migración
`supabase/migrations/20261231000100_whatsapp_handoffs.sql` en el SQL Editor de
Supabase y configura `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en Netlify.
Si no están configuradas, la pausa funciona solo en memoria mientras la
instancia de la función siga activa (se puede perder en un arranque en frío).

El menú se envía como texto plano numerado para que funcione en cualquier
teléfono y el cliente pueda responder solo con el número. El webhook conserva
además soporte para respuestas de botones/listas interactivas (`replyId`) por si
en el futuro se quiere usar un mensaje `interactive`.

### Número de producción

El número del negocio es **+57 321 995 4827** (`573219954827` en formato internacional).
Debe estar registrado y verificado como número de WhatsApp Business en Meta, y su
**Phone number ID** debe ser el valor de `WHATSAPP_PHONE_NUMBER_ID` en Netlify.
La app usa `VITE_WHATSAPP_NUMBER=573219954827` para abrir los chats con ese mismo número.

## Envío proactivo con plantillas (opcional)

Para escribirle a un cliente fuera de la ventana de 24 h (por ejemplo, avisar que el pedido salió a domicilio) se necesita una **plantilla aprobada** por Meta:

- `WHATSAPP_TEMPLATE_NAME`
- `WHATSAPP_TEMPLATE_LANG`

El backend debe crear el pedido, enviar la plantilla aprobada y validar por webhook que la respuesta corresponde al teléfono y pedido esperados. Nunca expongas el token en variables `VITE_*`.

## Solución de problemas

| Síntoma | Causa / solución |
| --- | --- |
| Meta dice "No se pudo verificar la URL" | Revisa que `/api/whatsapp` responda 200 con el challenge; verifica que `WHATSAPP_VERIFY_TOKEN` esté en Netlify y que el último deploy incluya `netlify/functions/`. |
| `401 Invalid signature` en logs | `WHATSAPP_APP_SECRET` no coincide con el App Secret de Meta. |
| El webhook recibe el mensaje pero no responde | Faltan `WHATSAPP_TOKEN` o `WHATSAPP_PHONE_NUMBER_ID`, o el token venció (el temporal dura 24 h). |
| Respuesta `403` al verificar | El **Token de verificación** de Meta no es idéntico a `WHATSAPP_VERIFY_TOKEN`. |
| No llegan mensajes reales | La app sigue en modo desarrollo sin publicar; publica la app o agrega el número como destinatario de prueba. |
