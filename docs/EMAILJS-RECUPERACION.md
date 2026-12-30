# Recuperación de contraseña con EmailJS

La recuperación de contraseña ahora puede enviar un **código de verificación de
6 dígitos** (y un botón directo) al correo del usuario usando **EmailJS**, sin
depender del SMTP de cortesía de Supabase ni de su límite de correos.

## Cómo funciona (seguro)

1. El usuario escribe su correo en **Ingresar → ¿Olvidaste tu contraseña?**.
2. La app llama a la función de Netlify `POST /api/password-recovery`.
3. La función, desde el servidor, pide a Supabase Admin
   (`/auth/v1/admin/generate_link`) un enlace y un OTP de recuperación. Esta
   llamada **no envía correos** ni consume el límite de correos de Supabase.
4. La función envía el correo por la API de EmailJS con el diseño de DomiTacos
   (plantilla HTML incluida en `docs/email-templates/password-recovery-domitacos.html`).
5. El usuario escribe el código y su nueva contraseña en la app. La app valida
   el código con `supabase.auth.verifyOtp({ type: "recovery" })` y cambia la
   contraseña con `updateUser`. El botón del correo también funciona: abre la
   pantalla **Nueva contraseña** de siempre.
6. Las llaves secretas (`SUPABASE_SERVICE_ROLE_KEY`, `EMAILJS_PRIVATE_KEY`) viven
   solo en Netlify; nunca se exponen en el navegador.

> Si EmailJS todavía no está configurado, o si estás en desarrollo local con
> Vite (sin función de Netlify), la app usa automáticamente el enlace de
> recuperación de Supabase como respaldo. Así nada se rompe mientras configuras
> EmailJS.

## Configuración paso a paso

### 1. Crear la cuenta y el servicio en EmailJS

1. Entra a [emailjs.com](https://www.emailjs.com/) y crea una cuenta gratis.
2. Ve a **Email Services → Add New Service** y conecta tu correo (Gmail u otro).
   Verifica la dirección si el proveedor lo pide.
3. Copia el **Service ID** (se ve como `service_xxxxxxx`).

### 2. Crear la plantilla del correo

1. Ve a **Email Templates → Create New Template**.
2. Nombre: `DomiTacos recuperación de contraseña`.
3. En **Subject** escribe: `{{subject}}`
4. En **To Email** escribe: `{{to_email}}`
5. En **From Name** escribe: `DomiTacos`
6. En **Content** elige la vista **Code** (HTML) y pega todo el contenido de
   [`docs/email-templates/password-recovery-domitacos.html`](email-templates/password-recovery-domitacos.html).
7. Guarda y copia el **Template ID** (se ve como `template_xxxxxxx`).

La plantilla usa estas variables que la función envía automáticamente:

| Variable | Contenido |
| --- | --- |
| `{{to_email}}` | Correo del usuario |
| `{{to_name}}` | Nombre del usuario o parte inicial del correo |
| `{{subject}}` | Asunto del correo |
| `{{passcode}}` | Código de verificación de 6 dígitos |
| `{{recovery_link}}` | Enlace seguro de recuperación |
| `{{expiry_minutes}}` | Minutos de vigencia (60 por defecto) |
| `{{app_url}}` | URL pública de la app |
| `{{support_email}}` | Correo de soporte |

### 3. Obtener las llaves de EmailJS

En el panel de EmailJS, abre **Account → General** (API keys) y copia:

- **Public Key**
- **Private Key** (necesaria para enviar desde el servidor/Netlify)

### 4. Configurar variables de entorno en Netlify

En **Netlify → Site configuration → Environment variables** agrega (sin el
prefijo `VITE_` para las secretas):

```env
SUPABASE_URL=https://TU-PROYECTO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=TU_LLAVE_SECRETA_DE_SUPABASE
EMAILJS_SERVICE_ID=service_xxxxxxx
EMAILJS_TEMPLATE_ID=template_xxxxxxx
EMAILJS_PUBLIC_KEY=TU_PUBLIC_KEY
EMAILJS_PRIVATE_KEY=TU_PRIVATE_KEY
PUBLIC_APP_URL=https://domitacosapp.netlify.app
```

Opcionales:

```env
RECOVERY_SUPPORT_EMAIL=soporte@domitacos.co
RECOVERY_CODE_EXPIRY_MINUTES=60
```

- `SUPABASE_SERVICE_ROLE_KEY` está en **Supabase → Project Settings → API**
  (llave `service_role` / secret). **Nunca** la pongas con prefijo `VITE_` ni la
  subas al repositorio.
- Si ya tienes `VITE_SUPABASE_URL` en Netlify, la función también la usa como
  respaldo; aun así se recomienda definir `SUPABASE_URL`.
- `RECOVERY_CODE_EXPIRY_MINUTES` solo cambia el texto del correo. Para cambiar
  la vigencia real, ajusta **Supabase → Authentication → Providers → Email →
  Email OTP Expiration** (por ejemplo 3600 segundos = 60 minutos).
- `PUBLIC_APP_URL` se usa para el enlace de retorno. Debe estar permitido en
  **Supabase → Authentication → URL Configuration → Redirect URLs** junto con
  `http://localhost:5173/`.

Después de guardar las variables, haz un nuevo deploy en Netlify para que la
función las tome.

### 5. Probar

1. En producción, abre **Mi cuenta → ¿Olvidaste tu contraseña?**.
2. Escribe el correo de una cuenta existente y envía.
3. Debe llegar el correo con el diseño de tacos y el código de 6 dígitos.
4. Escribe el código + nueva contraseña y guarda. Luego inicia sesión con la
   nueva contraseña.
5. Prueba también el botón **Crear nueva contraseña** del correo.

> En local con `npm run dev` (Vite) la función de Netlify no corre, así que la
> app usa el respaldo de Supabase. Para probar EmailJS en local usa
> `netlify dev` con las variables en tu entorno o prueba directo en un deploy
> de vista previa de Netlify.

## Seguridad y límites

- El backend limita los reenvíos seguidos para el mismo correo (60 segundos;
  el límite es por instancia de la función) y la app también aplica una espera
  de 60 segundos antes de reenviar.
- Nunca se revela si un correo tiene cuenta o no: la respuesta es la misma.
- El código se valida en Supabase Auth, no en el navegador; no se guarda en
  `localStorage` ni en la base de datos.
- EmailJS tiene su propia cuota gratuita (consulta tu panel de EmailJS); el
  límite de correos de Supabase ya no aplica a la recuperación cuando EmailJS
  está configurado.
