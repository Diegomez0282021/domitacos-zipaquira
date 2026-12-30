# Correos gratis y confirmación de cuentas

## 1. Por qué Supabase bloquea

El SMTP de cortesía de Supabase tiene un límite muy bajo de correos por hora.
Al crear varias cuentas o pedir recuperaciones seguidas aparece:

```text
Email rate limit exceeded
```

Ese límite no se cambia desde el frontend. Hay dos caminos gratuitos.

## 2. Opción recomendada: desactivar la confirmación por correo

Si el correo de confirmación no es obligatorio para el negocio, desactívalo en
Supabase:

1. Entra a **Authentication → Sign In / Providers → Email**.
2. Desactiva **Confirm email** (o “Enable email confirmations”).
3. Guarda los cambios.

Con eso:

- `signUp` crea la cuenta y devuelve sesión inmediatamente.
- El cliente no depende de recibir un correo para entrar.
- Se elimina el límite de correos de confirmación.
- La cuenta queda con rol `client` y puede pedir de inmediato.

> Es una decisión de producto: permite correos escritos con errores, pero evita
> que un cliente no pueda registrarse por el límite de correos. Para un
> restaurante suele ser aceptable.

### Cuentas que ya quedaron sin confirmar

Las cuentas creadas antes de desactivar la confirmación siguen sin sesión hasta
confirmarse. Se pueden confirmar desde **Authentication → Users** o eliminar si
no se usaron.

## 3. Si necesitas recuperación por correo: SMTP gratis

La recuperación de contraseña sí necesita enviar un correo con un enlace
seguro. Para eso configura un SMTP gratuito en:

**Supabase → Authentication → SMTP Settings**

| Servicio | Plan gratis | SMTP | Notas |
| --- | --- | --- | --- |
| **Brevo** | 300 correos/día | `smtp-relay.brevo.com` puerto `587` | Recomendado para empezar. Verifica el remitente. |
| **Resend** | 100/día · 3.000/mes | `smtp.resend.com` puerto `465` o `587` | Usuario `resend`, contraseña = API key. Verifica dominio. |
| **SendGrid** | 100/día | `smtp.sendgrid.net` puerto `587` | Usuario `apikey`, contraseña = API key. |
| **Gmail** | ~500/día | `smtp.gmail.com` puerto `465` | Requiere contraseña de aplicación; menos confiable para producción. |

En Supabase configura:

- Host y puerto.
- Usuario y contraseña del proveedor.
- Correo remitente verificado.
- Nombre del remitente: `DomiTacos`.

Después envía una recuperación de prueba.

## 4. EmailJS en la recuperación de contraseña

La recuperación ahora usa EmailJS como proveedor de correo **desde el backend**
(`netlify/functions/password-recovery.mjs`). Supabase Admin genera el enlace y
el código OTP (`generate_link`, que no envía correo ni gasta el límite de
Supabase) y EmailJS entrega un correo con diseño de DomiTacos. El código se
valida con Supabase Auth; las llaves secretas viven solo en Netlify.

No se usa EmailJS directamente desde el navegador para restablecer contraseñas:
sería inseguro. Mientras EmailJS no esté configurado, la app conserva el
respaldo del enlace de Supabase.

Guía completa y plantilla HTML:
[`docs/EMAILJS-RECUPERACION.md`](EMAILJS-RECUPERACION.md) y
[`docs/email-templates/password-recovery-domitacos.html`](email-templates/password-recovery-domitacos.html).

## 5. Fallback implementado en la app

Mientras se configura el SMTP o si vuelve el límite:

- La app muestra “Espera unos minutos y vuelve a intentarlo”.
- Muestra el correo de soporte configurado con `VITE_SUPPORT_EMAIL`.
- Bloquea el botón 120 segundos.
- Ofrece **Continuar sin cuenta**, para que el cliente pueda pedir como
  invitado aunque no pueda crear su cuenta en ese momento.

## 6. Resumen recomendado

1. Desactiva **Confirm email** para que el registro de clientes sea inmediato.
2. Configura **Brevo** (300/día gratis) como SMTP de Supabase para recuperación.
3. Deja `VITE_SUPPORT_EMAIL` con el correo real de soporte.
4. No uses EmailJS para autenticación.
