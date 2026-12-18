# Backend en Supabase (PostgreSQL)

Guía para pasar DomiTacos del prototipo con `localStorage` a una base de datos
real. La app puede seguir funcionando sin conexión mientras se hace la
migración, porque el modo se controla con `VITE_DATA_MODE`.

## Qué hay en este repo

| Archivo | Para qué sirve |
| --- | --- |
| `supabase/migrations/20261204000100_init.sql` | Tablas, enums, índices, triggers y vistas de reportes. |
| `supabase/migrations/20261204000200_rls.sql` | Seguridad por fila (quién ve y edita qué) + permisos. |
| `supabase/migrations/20261205000100_ordering_and_reviews.sql` | Propina, confirmación por WhatsApp, imágenes en ítems, reseñas, RPCs de pedidos/cobros y Realtime. |
| `supabase/migrations/20261209000100_staff_status_realtime.sql` | Permisos admin para agregar/actualizar personal y Realtime del roster. |
| `supabase/migrations/20261211000100_payment_methods.sql` | Habilita Nequi, Daviplata, Bancolombia y Llaves en el enum de pago del checkout. |
| `supabase/migrations/20261212000100_whatsapp_verification_gate.sql` | Confirmación manual con actor, permisos por rol y bloqueo del seguimiento hasta validar. |
| `supabase/migrations/20261218000100_staff_shift_management.sql` | Check-in automático para Mesero y retiro seguro de integrantes con revocación del rol de personal. |
| `supabase/seed.sql` | Menú inicial, 12 mesas, configuración, personal y reseñas. |
| `supabase/tests/staff_shift_and_removal.test.sql` | Pruebas pgTAP de check-in, baja segura y protección del último administrador. |
| `src/db/` | Cliente, mapeadores y operaciones contra Supabase. |
| `.env.example` | Variables que necesita el frontend. |

## Qué hago yo y qué tienes que hacer tú

Yo puedo dejar listos el esquema, las políticas, los datos iniciales y el
código del frontend. **No puedo crear tu cuenta ni tu proyecto de Supabase**
(requiere iniciar sesión con tu correo). Son 5 pasos manuales, ~10 minutos:

### 1. Crear el proyecto

1. Entra a <https://supabase.com> y crea una cuenta (puedes usar GitHub).
2. **New project** → nombre `domitacos`, contraseña de base de datos fuerte
   (guárdala), región **South America (São Paulo)** o **US East**.
3. Espera a que termine el aprovisionamiento (~2 min).

### 2. Copiar las llaves

En **Project Settings → API Keys** (o el botón **Connect**):

- `Project URL` → `VITE_SUPABASE_URL`
- **`Publishable key`** (`sb_publishable_...`) → `VITE_SUPABASE_PUBLISHABLE_KEY`

La *publishable key* es la versión moderna de la antigua *anon key*: es la
llave pública que va en el navegador y queda limitada por RLS. Si tu proyecto
todavía muestra la `anon` antigua (un JWT que empieza por `eyJ`), también
sirve: usa esa en el mismo campo. **Nunca** pongas la *Secret key*
(`sb_secret_...`) ni la antigua `service_role` en el frontend.

Crea `.env.local` (ya está ignorado por git) copiando `.env.example` y
reemplazando los valores:

```env
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
VITE_DATA_MODE=local
VITE_WHATSAPP_NUMBER=573105552214
```

### 3. Activar el acceso anónimo de clientes

**Authentication → Sign In / Providers → Anonymous sign-ins → Enable.**

Así un cliente puede pedir sin crear cuenta, pero la base igual sabe que el
pedido es suyo (`auth.uid()`), y las políticas RLS impiden que vea pedidos
ajenos. Sin esto, el modo `supabase` no puede crear pedidos de clientes.

> Recomendación: mientras no existan cuentas de personal, desactiva
> **Email sign-ups** para que nadie cree cuentas por su cuenta. Los usuarios
> del equipo se crean manualmente en el paso 5.

### 4. Aplicar el esquema

En **Project Settings → Database → Connection string → Session pooler**, copia
la cadena. Esa cadena contiene la contraseña de la base: **no la subas al
repo**. Úsala solo en la terminal, en una variable de sesión:

```powershell
$env:SUPABASE_DB_URL = "postgresql://postgres.TU_PROYECTO:TU_PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres"

& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261204000100_init.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261204000200_rls.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261205000100_ordering_and_reviews.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261209000100_staff_status_realtime.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261211000100_payment_methods.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261212000100_whatsapp_verification_gate.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261218000100_staff_shift_management.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

O, si prefieres no usar `psql`, pega las siete migraciones y luego `seed.sql`
en **SQL Editor** del dashboard (ocho archivos en total).

> `.env.local` es solo para las variables `VITE_*` que usa el frontend.
> `SUPABASE_DB_URL` es para las migraciones y no debe quedar en ningún archivo
> versionado.

### 5. Crear las cuentas del personal

El equipo inicia sesión con **correo y contraseña**. Por cada persona:

1. **Authentication → Users → Add user**: correo, contraseña y
   **Auto Confirm User** activado.
2. En **SQL Editor**, asígnale el rol de la app:

```sql
-- Cambia el correo y el rol por los reales.
-- Roles válidos: admin, kitchen, mesero, delivery, superadmin.
update public.profiles p
set role = 'admin',
    full_name = coalesce(nullif(p.full_name, ''), u.email)
from auth.users u
where p.id = u.id
  and u.email = 'admin@domitacos.co';
```

3. En **Administración → Equipo → Editar turno**, vincula la cuenta de Auth con
   la ficha de personal. Esto permite el check-in automático del Mesero al
   iniciar sesión. También puedes hacerlo desde SQL Editor:

```sql
update public.staff s
set profile_id = p.id
from public.profiles p
join auth.users u on u.id = p.id
where u.email = 'admin@domitacos.co'
   and s.name = 'Valentina Ruiz';
```

Un mesero inicia su turno automáticamente al iniciar sesión si la ficha tiene
su `profile_id` vinculado. La app no adivina la cuenta por nombre. Administración
puede editar el horario/estado, vincular la cuenta y cerrar el turno desde
**Equipo**.

Al quitar a alguien del equipo, la ficha se elimina y el perfil vinculado se
degrada a `client`; no se borra la cuenta Auth ni el historial de pedidos. La
app protege contra quitar al último perfil administrador.

El trigger de `profiles` solo permite cambiar roles a un administrador
autenticado, pero deja pasar los cambios hechos desde el **SQL Editor** (donde
no hay `auth.uid()`). Eso permite el arranque inicial sin cuentas previas.

## Cómo funciona el frontend

| `VITE_DATA_MODE` | Comportamiento |
| --- | --- |
| `local` (por defecto) | Todo vive en `localStorage`. No toca la red. Es el modo de la demo. |
| `supabase` | Menú, pedidos, personal y reseñas vienen de Postgres. El carrito, el tema y el pedido activo se guardan en el navegador. |

En modo `supabase`:

- El cliente recibe una **sesión anónima** automáticamente. Ve el recibo
  inmediato; el pedido, sus artículos y su historial solo quedan disponibles
  para seguimiento después de la validación del equipo.
- El personal entra por la pantalla **Ingreso del personal** con correo y
  contraseña. La vista disponible depende de su rol.
- Los cambios del roster (`staff`) se sincronizan por Realtime entre sesiones
  autenticadas del equipo. Si el perfil está vinculado a su ficha de personal
  (o coincide su nombre), el mesero ve su estado actualizado en su panel.
  Cambiar el estado del roster no bloquea la cuenta de Auth.
- Si el navegador no puede conectar, la app muestra un aviso y no inventa
  datos: nunca pisa la base con el estado de demostración.

### Operaciones que ya usan la base

| Acción en la app | Implementación |
| --- | --- |
| Crear pedido (cliente) | RPC `place_order` (calcula precios y total en el servidor). |
| Crear comanda (mesero) | RPC `place_order` con `waiter`. |
| Cambiar estado | `update` sobre `orders` (RLS exige personal). |
| Cobrar mesa / pedido | RPC `pay_table` / `pay_order` (atómicas). |
| Liberar / reabrir mesa | RPC `release_table` / `reopen_table`. |
| Confirmar por WhatsApp | RPC `confirm_order_whatsapp`, autorizada para `admin`, `mesero` y `delivery`; registra el perfil y la hora del primer verificador. |
| Gestionar turnos del equipo | `update` en `staff` para admin; RPC `start_mesero_shift` activa solo la ficha vinculada al perfil Mesero autenticado. |
| Retirar un miembro | RPC `remove_staff_member`: elimina la ficha, degrada el perfil vinculado a `client` y conserva la cuenta Auth y pedidos anteriores. |
| Menú y reseñas | `select`/`insert`/`update`/`delete` con RLS. |
| Sincronización en vivo | Realtime sobre `orders`, `order_items`, `products`, `reviews` y `staff`. |

El código `DT-####` lo genera una secuencia de Postgres, no el navegador. La
secuencia arranca en 1049 para continuar el historial del prototipo. Puedes
ajustarla una sola vez si vas a empezar en otro número:

```sql
select setval('public.order_code_seq', 1051, false); -- el próximo será DT-1051
```

## Modelo de seguridad (RLS)

| Rol | Puede |
| --- | --- |
| `anon` (sin sesión) | Ver productos disponibles, mesas, configuración y reseñas. Nada más. |
| `client` (anónimo con sesión) | Crear un pedido y dejar reseña; solo puede leer su pedido, ítems e historial después de la validación manual del equipo. No puede confirmar pedidos. |
| `mesero`, `kitchen`, `delivery` | Ver todos los pedidos, cambiar estado, cobrar y liberar mesas. |
| `admin`, `superadmin` | Todo lo anterior + menú, personal, configuración y borrar. |

Reglas importantes:

- Solo `admin`, `mesero` y `delivery` pueden validar manualmente un mensaje de
  WhatsApp. `kitchen`, `client` y `superadmin` no tienen ese permiso. Abrir el
  enlace `wa.me` no confirma el envío ni la recepción del mensaje.
- La confirmación se guarda con el perfil y la hora del primer verificador;
  las fechas antiguas sin perfil no habilitan el seguimiento. Los campos de
  confirmación no se pueden actualizar directamente por REST.
- Un mesero inicia turno al autenticarse. La RPC requiere perfil `mesero` y
  actualiza exclusivamente la ficha con `profile_id = auth.uid()`; no adivina
  la cuenta usando un nombre editable.
- Retirar a alguien no borra su usuario Auth ni el historial, pero el perfil
  deja de tener permisos de personal. No se permite retirar al último admin.
- El rol vive en `profiles.role`; cuentas autenticadas solo pueden cambiar roles
  los administradores. El SQL Editor conserva el acceso de bootstrap, pero el
  último perfil admin/superadmin no puede degradarse por ninguna de las dos vías.
- El precio y el nombre se copian a `order_items` al crear el pedido
  (snapshot). Cambiar el menú no altera recibos pasados.
- Los totales de un pedido se calculan dentro de `place_order`; el navegador
  no puede alterar precios ni propina negativa.
- La llave `service_role` **nunca** se usa en el frontend. Solo aparece si
  algún día agregas una Edge Function o un cron del lado del servidor.

## Reportes

```sql
-- Ventas por día
select * from daily_sales order by day desc;

-- Productos más vendidos
select * from product_sales order by units desc;
```

Si algún día la tabla crece mucho (no es el caso con ~1.000 pedidos/mes), se
puede convertir `daily_sales` en vista materializada y refrescarla cada noche.

## Despliegue (Netlify)

En **Site configuration → Environment variables** agrega:

```env
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
VITE_DATA_MODE=supabase
VITE_WHATSAPP_NUMBER=573105552214
```

Luego **Deploys → Trigger deploy → Clear cache and deploy site**. Las
variables `VITE_*` se incrustan en el build; si las cambias, hay que volver a
desplegar.

Para volver atrás sin tocar la base, cambia `VITE_DATA_MODE=local` y
redespliega: la app vuelve al prototipo con `localStorage`.

## Verificación rápida

```sql
select count(*) from products;            -- 10
select count(*) from restaurant_tables;   -- 12
select count(*) from staff;               -- 5
select count(*) from reviews;             -- 3
select count(*) from pg_policies where schemaname = 'public'; -- 22
select * from daily_sales;                -- vacío hasta que haya pedidos
```

Desde el frontend, con la publishable key:

```bash
curl "https://TU-PROYECTO.supabase.co/rest/v1/products?select=id&limit=1" \
  -H "apikey: sb_publishable_..." \
  -H "Prefer: count=exact" \
  -H "Range: 0-0"
# Content-Range: 0-0/10
```

## Costos y límites

| Plan | Cuándo | Costo |
| --- | --- | --- |
| Free | Desarrollo / piloto | $0 — 500 MB, 1 GB Storage, 200 conexiones Realtime |
| Pro | Negocio en producción | ~$25/mes — 8 GB, backups diarios, no se pausa |

Con ~1.000 pedidos/mes el uso real es una fracción mínima del plan Free. El
único motivo para pasar a Pro es **no depender de que el proyecto no se pause**
por inactividad y tener backups automáticos.

## Problemas comunes

| Síntoma | Causa / solución |
| --- | --- |
| `permission denied for table ...` | Falta un `grant` o una política RLS para ese rol. |
| `new row violates row-level security policy` | El `with check` no coincide con el `customer_id`/rol. |
| `relation "auth.users" does not exist` | Estás aplicando el SQL en una base que no es Supabase. |
| El pedido no aparece | El cliente no tiene sesión anónima activa (`auth.uid()` nulo) o falta activar *Anonymous sign-ins*. |
| `Se requiere una sesión para crear el pedido` | La sesión anónima no se creó; revisa el paso 3. |
| `password authentication failed` | Usa la cadena del **Session pooler**, no la conexión directa. |
| El personal no puede entrar | La cuenta existe en Auth pero `profiles.role` sigue en `client`; ejecuta el SQL del paso 5. |
| Cambios de menú no se ven en cocina | Revisa que la tabla esté en la publicación `supabase_realtime` (la migración 3 la agrega). |
