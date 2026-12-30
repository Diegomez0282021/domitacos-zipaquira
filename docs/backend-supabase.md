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
| `supabase/migrations/20261218000100_review_admin_paid_backfill.sql` | Moderación de reseñas por admin y pedidos a domicilio entregados como pagados. |
| `supabase/migrations/20261218000100_staff_shift_management.sql` | Check-in automático para Mesero y retiro seguro de integrantes con revocación del rol de personal. |
| `supabase/migrations/20261218000200_whatsapp_phone_required.sql` | Teléfono obligatorio para pedidos creados por clientes. |
| `supabase/migrations/20261220000100_client_whatsapp_confirmation.sql` | Confirmación del cliente al enviar el mensaje de WhatsApp. |
| `supabase/migrations/20261221000100_staff_only_whatsapp_confirmation.sql` | Solo el personal autorizado puede marcar un pedido como verificado por WhatsApp. |
| `supabase/migrations/20261221000200_zipaquira_delivery_locations.sql` | Coordenadas verificadas de entrega dentro de Zipaquirá. |
| `supabase/migrations/20261221000300_allow_delivery_payment_update.sql` | El domiciliario registra `paid_at` al entregar (luego reemplazado por la RPC de estado). |
| `supabase/migrations/20261222000100_order_integrity_and_recovery.sql` | Máquina de estados, `update_order_status`, idempotencia de `place_order`, recuperación de pedido pendiente y cierre de escrituras directas sobre `orders`. |
| `supabase/migrations/20261222000200_role_security_guard.sql` | Impide que un admin asigne `superadmin`, modifique cuentas `superadmin` o cambie su propio rol/permisos. |
| `supabase/migrations/20261222000300_product_images_storage.sql` | Bucket público `product-images` en Supabase Storage con escritura limitada a `admin`/`superadmin`. |
| `supabase/migrations/20261222000400_product_gallery.sql` | Tabla `product_images`, RLS de lectura/escritura, trigger de portada y RPC `replace_product_images` para la galería por producto. |
| `supabase/migrations/20261223000100_role_operation_matrix.sql` | Separa operaciones por rol: cobros/mesas solo mesero/admin y creación de pedidos del personal solo mesero/admin. |
| `supabase/migrations/20261223000200_waiter_prepare_orders.sql` | El mesero también puede mover pedidos entre pendiente y listo. |
| `supabase/migrations/20261223000300_pending_order_lifecycle.sql` | Ventana de 30 min para confirmar pedidos de clientes por WhatsApp, cancelación propia, limpieza de expirados y job de pg_cron. |
| `supabase/migrations/20261223000400_multi_branch.sql` | Modelo multisucursal: `branches`, `branch_news`, `branch_id` en catálogo/pedidos/mesas/personal/reseñas/perfiles, llaves compuestas, RLS por sede y RPCs con `p_branch_id`. |
| `supabase/migrations/20261223000500_all_staff_branch_access.sql` | Permite al personal elegir sucursal activa en la interfaz (luego acotado por la siguiente migración). |
| `supabase/migrations/20261223000600_lock_operational_branch.sql` | Fija a `kitchen`/taquero y `mesero` en la sucursal asignada; admin, superadmin y domiciliario conservan acceso a todas las sedes activas. |
| `supabase/migrations/20261223000700_branch_isolation_hardening.sql` | Invariantes de sucursal entre pedidos/líneas/reseñas, índices compuestos por sede, vistas de reportes por sucursal y Realtime con `replica identity full`. |
| `supabase/migrations/20261223000800_waiter_direct_serve.sql` | Permite al mesero marcar una comanda de mesa como servida directamente desde pendiente o lista, para un flujo de un solo paso. |
| `supabase/migrations/20261223000900_security_hardening.sql` | Endurecimiento S1/S10: cada usuario solo lee su propio perfil (admin/superadmin listan todos) y la limpieza de expirados solo borra pedidos propios salvo admin/superadmin o pg_cron. |
| `supabase/migrations/20261223001000_delivery_hours.sql` | Restringe pedidos a domicilio al horario de la sucursal (`branches.hours`); horario vacío/inválido bloquea domicilios. |
| `supabase/migrations/20261224000100_branch_news_images.sql` | Agrega `branch_news.image_url` para mostrar una imagen opcional subida al bucket `product-images` (carpeta `news/`). |
| `supabase/migrations/20261230000200_shared_menu.sql` | Renombra la sede de Calle 4 # 6-12 como **DomiTacos Sede Principal**, comparte el menú e imágenes de esa sede en todas las sedes (`is_shared`) y conserva productos adicionales por sede (`is_shared = false`) con disponibilidad independiente. |
| `supabase/seed.sql` | Datos iniciales por sucursal: menú, 12 mesas, personal y reseñas para Centro y Norte. |
| `supabase/tests/order_integrity.test.sql` | Pruebas pgTAP de estados, permisos, idempotencia, recuperación y horario de domicilios (112 aserciones). |
| `supabase/tests/delivery_hours.test.sql` | Pruebas pgTAP del parser/evaluador SQL de horarios de domicilio. |
| `supabase/tests/order_concurrency.test.ts` | Pruebas de concurrencia real con dos sesiones de Postgres (`TEST_DATABASE_URL`). |
| `supabase/tests/whatsapp_verification_gate.test.sql` | Pruebas pgTAP de la validación por WhatsApp y transiciones de estado. |
| `supabase/tests/staff_shift_and_removal.test.sql` | Pruebas pgTAP de check-in, baja segura y protección del último administrador. |
| `supabase/tests/role_security.test.sql` | Pruebas pgTAP de las reglas de seguridad de roles. |
| `supabase/tests/product_images_storage.test.sql` | Pruebas pgTAP del bucket y las políticas de imágenes de productos. |
| `supabase/tests/product_gallery.test.sql` | Pruebas pgTAP de la galería, portada sincronizada, RLS y permisos de `replace_product_images`. |
| `supabase/tests/role_operation_matrix.test.sql` | Pruebas pgTAP de que cocina/domiciliario no cobran mesas ni crean pedidos, y mesero/admin sí operan mesas. |
| `supabase/tests/pending_order_lifecycle.test.sql` | Pruebas pgTAP de cancelación del cliente, expiración, confirmación tardía bloqueada y limpieza. |
| `supabase/tests/security_hardening.test.sql` | Pruebas pgTAP de visibilidad de perfiles por rol y limpieza de expirados acotada al dueño. |
| `docs/roles-permissions.md` | Matriz de permisos por rol (frontend y base de datos). |
| `docs/order-integrity.md` | Detalle de la máquina de estados, idempotencia, recuperación, concurrencia y resultados de pruebas. |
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
VITE_WHATSAPP_NUMBER=573219954827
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
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261218000100_review_admin_paid_backfill.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261218000100_staff_shift_management.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261218000200_whatsapp_phone_required.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261220000100_client_whatsapp_confirmation.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261221000100_staff_only_whatsapp_confirmation.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261221000200_zipaquira_delivery_locations.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261221000300_allow_delivery_payment_update.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261222000100_order_integrity_and_recovery.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261222000200_role_security_guard.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261222000300_product_images_storage.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261222000400_product_gallery.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261223000100_role_operation_matrix.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261223000200_waiter_prepare_orders.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261223000300_pending_order_lifecycle.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261223000400_multi_branch.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261223000500_all_staff_branch_access.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261223000600_lock_operational_branch.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261223000700_branch_isolation_hardening.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261223000800_waiter_direct_serve.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261223000900_security_hardening.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261223001000_delivery_hours.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

O, si prefieres no usar `psql`, pega las migraciones en orden (incluidas las
de seguridad de roles, imágenes, galería, matriz de operaciones y
multi-sucursal) y luego `seed.sql` en **SQL Editor** del dashboard.

> Guía detallada de despliegue, verificación y operación multisucursal:
> `docs/multi-sucursal-base-datos.md`.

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

El trigger de `profiles` permite a un administrador autenticado gestionar roles
operativos del equipo, pero le impide asignar `superadmin`, modificar cuentas
`superadmin` o cambiar su propio rol/permisos. Solo un `superadmin` puede
gestionar permisos de superadministración. Los cambios hechos desde el
**SQL Editor** (donde no hay `auth.uid()`) siguen permitidos para el arranque
inicial, incluida la asignación de `superadmin`.

### 6. Imágenes de productos (Supabase Storage)

Las fotos reales del menú se guardan en **Supabase Storage**, no dentro del
repositorio. La migración `20261222000300_product_images_storage.sql` crea el
bucket público `product-images` con estas reglas:

- Lectura pública para mostrar el menú a clientes anónimos.
- Escritura (subir, reemplazar y eliminar) solo para cuentas autenticadas con
  rol `admin` o `superadmin` (`public.is_admin()` cubre ambos).
- Límite de 5 MB por archivo y formatos JPG, PNG o WebP.

La migración `20261222000400_product_gallery.sql` agrega la tabla
`product_images` (varias fotos ordenadas por producto), sus políticas RLS, el
trigger que mantiene `products.image` sincronizado con la portada y la RPC
`replace_product_images` para guardar la galería completa de forma atómica.
La portada es siempre la primera foto (`sort_order` menor) y se copia en
`products.image` para conservar compatibilidad con el menú y los pedidos.

Desde **Administración → Menú → Editar/Agregar producto** puedes:

- Subir varias fotos a la vez (máximo 6 por producto).
- Marcar cualquiera como **Portada**.
- Reordenar las fotos con las flechas.
- Reemplazar una foto por otra subida nueva o eliminarla.

El botón **Guardar cambios** envía la galería a `product_images` y actualiza
la portada en `products.image`. El navegador optimiza cada foto (máximo
1600 px, JPEG) antes de subirla; la URL pública se usa en el menú y el detalle
del producto muestra la galería con miniaturas. Las imágenes de ejemplo siguen
disponibles y se pueden agregar a la galería. Un `superadmin` puede entrar a
**Ver como → Administración** para usar el mismo editor.

Al reemplazar o eliminar una foto (o al borrar un producto), la app revisa si
el archivo de Storage sigue referenciado por otra galería o por
`products.image`; solo lo borra del bucket cuando ninguna referencia queda.
La limpieza es *best-effort*: si falla la verificación, conserva el archivo.

En modo `local` la foto optimizada se guarda como `data:` URL en
`localStorage` para que la demo siga funcionando sin Supabase. En producción
usa `VITE_DATA_MODE=supabase` para que las fotos queden en el bucket.

Notas de administración:

- Las imágenes se organizan como `products/<id-producto>/<uuid>.<ext>`; cada
  subida usa un nombre nuevo para no pisar fotos anteriores.
- Si subes fotos y cancelas el editor antes de guardar, esos archivos pueden
  quedar en el bucket; puedes eliminarlos desde **Storage → product-images**
  cuando ya no se usen.
- El bucket está incluido en el plan Free de Supabase (1 GB de Storage).

### 7. Ciclo de vida del pedido pendiente

Los pedidos hechos por clientes tienen 30 minutos (`confirmation_expires_at`) para que el equipo confirme el mensaje de WhatsApp:

- En la app el cliente ve la cuenta regresiva y puede **volver al carrito** (se cancela el pedido y sus productos vuelven al carrito) o **cancelar el pedido**.
- `cancel_my_pending_order` solo borra pedidos propios (`customer_id = auth.uid()`) sin confirmar y en estado `pending`.
- `confirm_order_whatsapp` rechaza pedidos expirados.
- `get_my_pending_order` deja de recuperar pedidos expirados.
- `cleanup_expired_orders` elimina los expirados. La migración programa un job de **pg_cron** cada 10 minutos si la extensión está disponible; si no, la app ejecuta la limpieza al cargar.

Las comandas creadas por el personal no expiran. Si el pedido ya fue confirmado o está en preparación, la cancelación se rechaza y la app indica contactar al restaurante.

### 8. Multi-sucursal (Zipaquirá Centro y Norte)

Cada sede tiene su propio menú, disponibilidad, mesas, pedidos, personal,
reseñas y novedades. La app envía `p_branch_id` en las RPC y las políticas RLS
validan la sede con `can_access_branch(...)`; además, la base impide mezclar
sedes entre un pedido, sus líneas y sus reseñas (`20261223000700`).

- **Cliente**: elige sede antes de pedir; carrito, checkout y pedido quedan
  bloqueados a esa sede. Cambiar de sede vacía el carrito.
- **Taquero/cocina y mesero**: usan siempre la sede asignada por el
  administrador en `profiles.branch_id` / `staff.branch_id`; no pueden cambiar
  de sede desde la interfaz ni por RPC.
- **Admin y superadmin**: pueden filtrar y medir estadísticas por sede; las
  vistas `daily_sales` y `product_sales` incluyen `branch_id`.
- **Domiciliario**: puede cambiar de sede, ve la sucursal de recogida y solo
  opera pedidos de la sede activa.

Para crear/editar sedes, asignar personal y validar el aislamiento paso a paso,
consulta `docs/multi-sucursal-base-datos.md`.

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
| Crear pedido (cliente) | RPC `place_order` con `p_idempotency_key` (calcula precios y total en el servidor; un reintento con la misma clave devuelve el primer pedido). |
| Crear comanda (mesero) | RPC `place_order` con `waiter` y clave de idempotencia estable por comanda. |
| Cambiar estado | RPC `update_order_status`: valida rol y transición, bloquea la fila, compara `p_expected_version` y devuelve `{status, version, applied}`. No hay `UPDATE` directo sobre `orders`. |
| Recuperar pedido pendiente | RPC `get_my_pending_order`: devuelve el último pedido no entregado propio (`customer_id = auth.uid()`) con sus ítems, aunque la RLS de lectura aún lo oculte por falta de verificación. |
| Cobrar mesa / pedido | RPC `pay_table` / `pay_order` (atómicas). |
| Liberar / reabrir mesa | RPC `release_table` / `reopen_table`. |
| Confirmar por WhatsApp | RPC `confirm_order_whatsapp`, autorizada para `admin`, `superadmin`, `mesero` y `delivery`; valida la sucursal del pedido y registra el perfil y la hora del primer verificador. |
| Gestionar turnos del equipo | `update` en `staff` para admin; RPC `start_mesero_shift` activa solo la ficha vinculada al perfil Mesero autenticado. |
| Retirar un miembro | RPC `remove_staff_member`: elimina la ficha, degrada el perfil vinculado a `client` y conserva la cuenta Auth y pedidos anteriores. |
| Subir y gestionar fotos de producto | `storage.from('product-images').upload(...)` con RLS de admin/superadmin; la galería ordenada se guarda en `product_images` vía RPC `replace_product_images` y la portada se sincroniza en `products.image`. |
| Limpiar fotos de producto | Antes de `storage.remove(...)` se verifica que la ruta ya no esté en `product_images` ni en `products.image` de ningún producto. |
| Menú y reseñas | `select`/`insert`/`update`/`delete` con RLS. |
| Sincronización en vivo | Realtime sobre `orders`, `order_items`, `products`, `reviews` y `staff`, filtrado por `branch_id` de la sede activa y con ráfagas agrupadas para no saturar la app. |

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
| `client` (anónimo con sesión) | Crear un pedido por RPC y dejar reseña; solo puede leer su pedido, ítems e historial después de la validación manual del equipo. No puede actualizar `orders` directamente ni confirmar pedidos. Puede recuperar su pedido propio no entregado con `get_my_pending_order`. |
| `mesero` | Ver los pedidos de su sucursal asignada, crear comandas de mesa, servir, cobrar/liberar/reabrir mesas y confirmar WhatsApp. |
| `kitchen` | Ver y preparar (`pending ↔ ready`) solo los pedidos de su sucursal asignada. |
| `delivery` | Ver todos los pedidos de la sucursal activa y completar la ruta; no cobra mesas ni crea pedidos. |
| `admin`, `superadmin` | Todo lo anterior en cualquier sucursal + menú, imágenes de productos, personal, configuración, novedades y borrar. |

Reglas importantes:

- Solo `admin`, `superadmin`, `mesero` y `delivery` pueden validar manualmente
  un mensaje de WhatsApp. `kitchen` y `client` no tienen ese permiso. Abrir el
  enlace `wa.me` no confirma el envío ni la recepción del mensaje.
- La confirmación se guarda con el perfil y la hora del primer verificador;
  las fechas antiguas sin perfil no habilitan el seguimiento. Los campos de
  confirmación no se pueden actualizar directamente por REST.
- `orders` no tiene `UPDATE` directo para `public`, `anon` ni `authenticated`
  (se revocaron permisos de tabla y de columnas y se eliminó la política
  `orders_update`). Todo cambio de estado pasa por `update_order_status`, que
  exige sesión, valida el rol contra la máquina de estados y usa
  `SELECT ... FOR UPDATE` + versión optimista. Ver `docs/order-integrity.md`.
- `place_order` exige una clave de idempotencia de 8 a 128 caracteres; la
  restricción única `orders_idempotency_key_key` impide pedidos duplicados y
  solo el dueño de la clave (`created_by = auth.uid()`) puede recuperar su
  resultado. La RPC de estado, `place_order` y `get_my_pending_order` solo son
  ejecutables por `authenticated`; los helpers internos y triggers no son
  invocables por clientes.
- Un mesero inicia turno al autenticarse. La RPC requiere perfil `mesero` y
  actualiza exclusivamente la ficha con `profile_id = auth.uid()`; no adivina
  la cuenta usando un nombre editable.
- Retirar a alguien no borra su usuario Auth ni el historial, pero el perfil
  deja de tener permisos de personal. No se permite retirar al último admin.
- El rol vive en `profiles.role`; cuentas autenticadas solo pueden cambiar roles
  los administradores. El SQL Editor conserva el acceso de bootstrap, pero el
  último perfil admin/superadmin no puede degradarse por ninguna de las dos vías.
- Las imágenes de productos viven en el bucket público `product-images`. Solo
  `admin` y `superadmin` autenticados pueden subir, reemplazar o borrar
  archivos; los clientes solo leen las URLs públicas. La validación de formato
  y tamaño también la aplica el bucket, no solo el navegador. La tabla
  `product_images` permite leer las fotos de productos disponibles al público
  (y todas al personal) y solo `admin`/`superadmin` pueden escribir; el
  trigger copia la portada a `products.image` y `replace_product_images`
  vuelve a validar `public.is_admin()` dentro de la función.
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
VITE_WHATSAPP_NUMBER=573219954827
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
select count(*) from product_images;      -- 0 hasta guardar fotos
select count(*) from pg_policies where schemaname = 'public' and tablename = 'product_images'; -- 2
select count(*) from pg_trigger where tgname = 'product_images_sync_cover'; -- 1
select id, public, file_size_limit from storage.buckets where id = 'product-images';
select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects';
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
| No aparece el botón **Subir fotos** o falla la subida | Verifica que aplicaste `20261222000300_product_images_storage.sql` y `20261222000400_product_gallery.sql`, y que la cuenta tiene rol `admin` o `superadmin`. |
| `new row violates row-level security policy` al subir una imagen | La sesión no es de admin/superadmin o la política del bucket `product-images` no está aplicada. |
| `Could not find the table 'public.product_images'` o la galería no guarda | Falta aplicar `20261222000400_product_gallery.sql`; ejecútala en **SQL Editor** y recarga el esquema. |
| `Solo un administrador puede administrar las fotos del producto` | La sesión actual no tiene rol `admin` ni `superadmin`; vuelve a iniciar sesión con una cuenta autorizada. |
| Cambios de menú no se ven en cocina | Revisa que la tabla esté en la publicación `supabase_realtime` (la migración 3 la agrega). |
