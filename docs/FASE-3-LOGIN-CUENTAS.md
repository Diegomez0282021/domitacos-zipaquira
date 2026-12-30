# Fase 3 · Login privado, cuentas y recuperación

## 1. Por qué en local no pedía login

El proyecto arrancaba con `VITE_DATA_MODE=local`: un modo de demostración que
guarda todo en `localStorage` y permite cambiar de rol desde el selector. En
ese modo **no existe autenticación**, por eso no pedía credenciales.

Para probar el login real en local se creó `.env.local` (ignorado por Git) con
la configuración pública de Supabase:

```env
VITE_DATA_MODE=supabase
VITE_SUPABASE_URL=...
VITE_SUPABASE_PUBLISHABLE_KEY=...
VITE_WHATSAPP_NUMBER=...
```

Con eso, `http://localhost:5173/` usa el mismo Supabase que producción y el
login funciona.

## 2. El rol se deduce de la credencial

1. El usuario entra por **Mi cuenta**, la misma pantalla para clientes y equipo.
2. Supabase valida correo y contraseña.
3. `getStaffSession()` lee `profiles.role`.
4. La app abre el panel correspondiente:
   - `admin` → Administración.
   - `kitchen` → Cocina.
   - `mesero` → Mesero.
   - `delivery` → Domicilios.
   - `superadmin` → Superadministración.
5. Al recargar, la sesión se conserva y vuelve al panel de su rol.

Verificado con `mesero@domitacos.co` → abrió el módulo de Mesero y mostró
**“En turno”** después de vincular la cuenta con la ficha de Camila Beltrán.

## 3. Privacidad de roles

- El visitante sin sesión solo ve **Mi cuenta**.
- No hay selector público de roles en producción.
- Tampoco existe un botón separado de “Acceso para el equipo”: todos usan la
  misma pantalla de cuenta.
- El texto del login es neutral (pedidos, seguimiento y direcciones); no
  menciona cocina, mesas, reportes ni cargos.
- El personal autenticado solo ve las vistas que su rol permite.

El selector de roles sigue existiendo únicamente en el modo demo local.

## 4. Cuenta de cliente

En la misma pantalla **Mi cuenta → Crear cuenta** el cliente registra:

- Nombre.
- Correo.
- Contraseña.

Supabase crea el usuario y el trigger `handle_new_user` le asigna el rol
`client`. Si el proyecto exige confirmar el correo, se muestra el aviso y el
cliente podrá entrar después de confirmarlo.

Al iniciar sesión, la app carga solo los pedidos de ese cliente y guarda su
`activeOrderId` para el seguimiento.

## 5. Recuperación de contraseña

Flujos disponibles:

- **Cliente:** Mi cuenta → Ingresar → ¿Olvidaste tu contraseña?
- **Equipo:** Acceso privado → ¿Olvidaste tu contraseña?

El enlace se envía con **Supabase Auth** (`resetPasswordForEmail`). Cuando el
usuario abre el enlace, la app muestra la pantalla **Nueva contraseña**
(componente `PasswordRecovery`) y actualiza la clave con `updateUser`.

### Sobre EmailJS

La recuperación ahora usa EmailJS como proveedor de correo **desde el backend**
(`netlify/functions/password-recovery.mjs`). Supabase Admin genera el enlace y
el código OTP (`generate_link`, que no envía correo) y EmailJS entrega el
mensaje con diseño de DomiTacos. El código se valida con Supabase Auth; las
llaves secretas viven solo en Netlify.

Si EmailJS no está configurado, la app conserva el respaldo del enlace de
Supabase Auth (`resetPasswordForEmail`). Guía completa:
[`docs/EMAILJS-RECUPERACION.md`](EMAILJS-RECUPERACION.md).

> Requisito: configurar el SMTP de Supabase y agregar la URL del sitio
> (`http://localhost:5173/` y `https://domitacosapp.netlify.app/`) en
> **Authentication → URL Configuration → Redirect URLs**.

## 6. Límite de correos (“Email rate limit exceeded”)

Supabase limita los correos que envía con su SMTP de cortesía. Al solicitar
varias recuperaciones o confirmaciones seguidas aparece:

> Email rate limit exceeded

La app ahora muestra un mensaje claro, bloquea el botón 120 segundos y ofrece
un correo de soporte configurable con `VITE_SUPPORT_EMAIL`. Para producción se
debe configurar un **SMTP propio** en **Supabase → Authentication → SMTP
Settings** (Resend, Brevo, SendGrid, Amazon SES, etc.). Ese ajuste elimina el
límite de cortesía y permite que los enlaces de recuperación lleguen de forma
confiable.

EmailJS no sirve como SMTP de Supabase Auth; es un servicio de envío por API.
Por eso se usa desde una función de Netlify que genera el código con la API de
administración de Supabase, tal como se explica en
[`docs/EMAILJS-RECUPERACION.md`](EMAILJS-RECUPERACION.md).

## 7. Cuentas enlazadas al equipo

Se vincularon las cuentas existentes con sus fichas de personal:

| Cuenta | Ficha |
| --- | --- |
| `admin@domitacos.co` | Valentina Ruiz |
| `cocina@domitacos.co` | Beto Domínguez |
| `mesero@domitacos.co` | Camila Beltrán |
| `domicilios@domitacos.co` | Diego Ramírez |

Esto elimina el estado **“Sin vincular”** en Mesero y permite mostrar el nombre
y estado real del turno.

## 8. Pendiente de credencial de admin

`admin@domitacos.co` existe con rol `admin`, pero su contraseña no fue
suministrada. El dominio `domitacos.co` no recibe correos de recuperación, por
lo que la contraseña debe definirse desde **Supabase → SQL Editor** con el
procedimiento de `docs/CUENTAS-PERSONAL.md`.

## 9. Archivos tocados

- `src/components/UI.tsx` (cuenta de cliente y recuperación)
- `src/components/PasswordRecovery.tsx` (nuevo)
- `src/views/StaffLogin.tsx`
- `src/store.tsx`
- `src/db/api.ts`
- `src/App.tsx`
- `src/styles/auth.css`
- `.env.local` (local, no versionado)
- `docs/CUENTAS-PERSONAL.md`
