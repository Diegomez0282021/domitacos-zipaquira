# DomiTacos · Base de datos multi-sucursal paso a paso

Guía para dejar Supabase con datos separados por sede (Zipaquirá Centro y
Zipaquirá Norte), relaciones fuertes y operación segura cuando hay mucha gente
pidiendo desde ambas sedes al mismo tiempo.

> Las migraciones de `supabase/migrations/` se aplican **una sola vez y en orden**
> desde el **SQL Editor** de Supabase o con `psql`. No las edites después de
> aplicarlas en producción: crea una migración nueva.

---

## 1. Respaldo antes de tocar producción

1. En Supabase abre **Database → Backups** y confirma que existe un backup
   reciente (o descarga uno manual).
2. Si usas terminal, guarda un dump:

```powershell
$env:SUPABASE_DB_URL = "postgresql://postgres.TU_PROYECTO:TU_PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres"
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" $env:SUPABASE_DB_URL --schema=public --file=backup-domitacos.sql
```

3. Anota qué migraciones ya estaban aplicadas en tu proyecto. En una base que
   ya tenía el sistema anterior, normalmente ya corrieron hasta
   `20261223000200_waiter_prepare_orders.sql`.

---

## 2. Orden exacto de migraciones

Aplica en este orden (si alguna ya estaba aplicada, no la repitas):

| Orden | Archivo | Qué agrega |
| --- | --- | --- |
| 1 | `20261223000300_pending_order_lifecycle.sql` | `confirmation_expires_at`, cancelación de pedido pendiente, limpieza y `confirm_order_whatsapp` con expiración. |
| 2 | `20261223000400_multi_branch.sql` | Tablas `branches` y `branch_news`; `branch_id` en productos, imágenes, mesas, pedidos, líneas, personal, reseñas y perfiles; llaves compuestas por sede; RLS; RPC con `p_branch_id`; datos iniciales de Centro/Norte. Conserva la expiración de pedidos pendientes y el filtro por sucursal. |
| 3 | `20261223000500_all_staff_branch_access.sql` | Helper base de acceso a sedes activas para el personal. |
| 4 | `20261223000600_lock_operational_branch.sql` | Sucursal fija para `kitchen`/taquero y `mesero`; admin, superadmin y domiciliario pueden consultar/cambiar entre sedes activas. |
| 5 | `20261223000700_branch_isolation_hardening.sql` | Triggers que impiden mezclar sedes en líneas/reseñas y cambiar la sede de un pedido; índices compuestos; vistas de reportes con `branch_id`; Realtime con `replica identity full`. |
| 6 | `20261223000800_waiter_direct_serve.sql` | El mesero marca servido directamente una comanda de mesa (pendiente o lista) y desaparece del panel del taquero. |
| 7 | `supabase/seed.sql` | Datos iniciales idempotentes por sede (menú, 12 mesas por sede, personal y reseñas). |

### Opción A: SQL Editor de Supabase

1. Abre **SQL Editor → New query**.
2. Pega el contenido completo de cada archivo en el orden de la tabla.
3. Ejecuta con **Run** y verifica que no haya errores.
4. Al final pega `supabase/seed.sql` y ejecútalo.

### Opción B: `psql` desde PowerShell

```powershell
$psql = "C:\Program Files\PostgreSQL\18\bin\psql.exe"
$files = @(
  "supabase/migrations/20261223000300_pending_order_lifecycle.sql",
  "supabase/migrations/20261223000400_multi_branch.sql",
  "supabase/migrations/20261223000500_all_staff_branch_access.sql",
  "supabase/migrations/20261223000600_lock_operational_branch.sql",
  "supabase/migrations/20261223000700_branch_isolation_hardening.sql",
  "supabase/migrations/20261223000800_waiter_direct_serve.sql",
  "supabase/seed.sql"
)
foreach ($f in $files) {
  Write-Host "Aplicando $f"
  & $psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f $f
  if ($LASTEXITCODE -ne 0) { throw "Falló $f" }
}
```

La migración `20261223000400_multi_branch.sql` incluye los datos de la sede
Norte (productos, mesas, personal y reseñas) y asigna los datos históricos
existentes a `zipaquira-centro`. Es seguro ejecutarla una vez sobre la base
actual; si tu base ya tenía ambas sedes creadas a mano, revisa primero que los
IDs de sucursal sean `zipaquira-centro` y `zipaquira-norte`.

---

## 3. Verificación inmediata después de aplicar

Ejecuta en SQL Editor:

```sql
-- 1. Deben existir las dos sedes activas
select id, name, is_active, delivery_fee, sort_order
from public.branches
order by sort_order;

-- 2. Todas las tablas operativas deben tener branch_id
select table_name, column_name, is_nullable
from information_schema.columns
where table_schema = 'public'
  and column_name = 'branch_id'
order by table_name;

-- 3. Funciones clave de aislamiento
select proname
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in (
    'can_access_branch', 'resolve_branch_id', 'staff_branch_id',
    'place_order', 'update_order_status', 'get_my_pending_order',
    'cancel_my_pending_order', 'cleanup_expired_orders',
    'confirm_order_whatsapp', 'pay_table', 'pay_order'
  )
order by proname;

-- 4. Índices compuestos por sucursal
select indexname
from pg_indexes
where schemaname = 'public'
  and indexname like '%branch%'
order by indexname;

-- 5. RLS activo en las tablas sensibles
select relname, relrowsecurity
from pg_class
where relnamespace = 'public'::regnamespace
  and relname in (
    'branches','branch_news','products','product_images',
    'restaurant_tables','orders','order_items','order_status_history',
    'reviews','staff'
  )
order by relname;
```

Todos los `relrowsecurity` deben ser `true`.

---

## 4. Asignar cada persona del equipo a su sede

Los roles `kitchen` (taquero/cocina) y `mesero` **solo** ven la sucursal que
tengan asignada. El admin la cambia desde **Equipo → editar integrante**, o por
SQL:

```sql
-- Ejemplo: asignar un mesero a la sede Norte por correo
update public.profiles p
   set branch_id = 'zipaquira-norte'
  from auth.users u
 where p.id = u.id
   and u.email = 'mesero.norte@domitacos.co';

-- La ficha de personal debe apuntar a la misma sede
update public.staff s
   set branch_id = 'zipaquira-norte'
  from public.profiles p
 where s.profile_id = p.id
   and p.branch_id = 'zipaquira-norte';

-- Verificar asignaciones
select u.email, p.role, p.branch_id as perfil_sede, s.name, s.branch_id as ficha_sede
from public.profiles p
join auth.users u on u.id = p.id
left join public.staff s on s.profile_id = p.id
where p.role in ('admin','superadmin','kitchen','mesero','delivery')
order by p.role, u.email;
```

Reglas:

- `kitchen` y `mesero`: `profiles.branch_id` y `staff.branch_id` deben coincidir.
  Si falta la ficha, asígnala desde el admin o con SQL.
- `admin`, `superadmin` y `delivery`: `profiles.branch_id` puede quedar `null`;
  pueden operar en cualquier sede activa desde el selector.
- Un cambio de sede de un integrante sincroniza el perfil por trigger
  (`staff_sync_profile_branch`) y queda protegido contra autoescalamiento.

---

## 5. Cómo queda garantizado que un pedido no cruce de sede

Capas independientes (si una falla, las otras siguen protegiendo):

1. **Interfaz**: el cliente elige sede antes de pedir; carrito, checkout y
   pedido quedan bloqueados a esa sede. Cambiar de sede vacía carrito.
2. **RPC `place_order`**: resuelve `p_branch_id`, valida que el producto exista
   y esté disponible en esa sede, valida la mesa contra
   `restaurant_tables(branch_id, number)`, toma el domicilio de
   `branches.delivery_fee` de esa sede y guarda `orders.branch_id` y
   `order_items.branch_id`.
3. **Idempotencia**: si la clave de idempotencia pertenece a otra sede, la RPC
   lanza error `22023`.
4. **RLS**: `orders`, `order_items`, `order_status_history`, `products`,
   `product_images`, `restaurant_tables`, `staff` y `reviews` se filtran con
   `can_access_branch(branch_id)`.
5. **Roles operativos**: `can_access_branch` solo devuelve `true` para la sede
   asignada de `kitchen`/`mesero`; aunque llamen la RPC con otra sede, reciben
   `42501`.
6. **Integridad relacional** (`20261223000700`):
   - `orders.branch_id` no se puede cambiar después de creado.
   - `order_items.branch_id` debe ser la del pedido padre.
   - `reviews.branch_id` debe ser la del pedido si tiene `order_id`.
   - Llaves foráneas compuestas: producto/imagen y mesa pertenecen a la misma
     sede; `(branch_id, id)` de pedidos permite relaciones por sede.
7. **Realtime**: cada pestaña escucha `branch_id=eq.<sede-activa>` y agrupa
   ráfagas; los eventos de la otra sede no despiertan consultas.

### Prueba manual sugerida (dos navegadores)

1. En un navegador pide como cliente en **Centro**; en otro pide en **Norte**.
2. En Admin cambia entre sedes: cada una debe mostrar solo sus pedidos, menú,
   equipo, reseñas, novedades y estadísticas.
3. En una sesión de mesero/cocina de Norte intenta abrir/actualizar un pedido
   de Centro (o llama `update_order_status` con el UUID de Centro): la base
   debe responder `42501` / “El pedido pertenece a otra sucursal”.
4. Verifica que `daily_sales` y `product_sales` se puedan filtrar por
   `branch_id`:

```sql
select branch_id, day, orders, revenue, avg_ticket
from public.daily_sales
order by day desc, branch_id;

select branch_id, product_id, name, units, revenue
from public.product_sales
order by branch_id, units desc;
```

---

## 6. Rendimiento cuando hay mucha gente en ambas sedes

Ya incluido en el código y las migraciones:

- **Índices compuestos** por `(branch_id, ...)`: pedidos por estado/fecha,
  pedidos abiertos de mesa, pedidos por cliente, pagos, líneas por pedido,
  reseñas, personal y novedades.
- **Índice parcial** de pedidos pendientes por expiración
  (`orders_confirmation_expiry_idx`) para que la limpieza de `pg_cron` no
  escanee toda la tabla.
- **RPC atómicas** con `SELECT ... FOR UPDATE` y versión optimista en
  `update_order_status` para evitar condiciones de carrera entre dos personas
  editando el mismo pedido.
- **Idempotencia** de pedidos mediante clave única; reintentos de red no
  duplican pedidos.
- **Realtime filtrado por sede** y *debounce* de 180–260 ms en el frontend:
  una ráfaga de eventos de la sede contraria no dispara consultas; una ráfaga
  propia se agrupa en una sola recarga.
- **Límite de consultas** en `fetchOrders` (`ORDER_LIMIT`) y `fetchReviews`
  (`limit(200)`), y consultas ramificadas en `Promise.all` al iniciar sesión.
- **Limpieza de expirados**: job `pg_cron` cada 10 minutos si está disponible;
  la app además ejecuta una limpieza oportunista best-effort.

Recomendaciones operativas:

1. Mantén `pg_cron` habilitado en Supabase (`Database → Extensions`) para que
   `domitacos-cleanup-expired-orders` corra solo.
2. Usa el **Session pooler** para migraciones y revisa los límites del plan de
   Supabase; el frontend usa la publishable key (nunca `service_role`).
3. Revisa en **Database → Query Performance** las consultas lentas después de
   una jornada alta; los índices de la migración `00700` cubren los filtros
   principales del panel.
4. Si el negocio crece a más sedes o miles de pedidos al día, el siguiente paso
   natural es paginar pedidos por rango de fechas (`created_at`) y mover los
   reportes pesados a vistas materializadas refrescadas cada noche, siempre
   agrupando por `branch_id`.
5. No consultes tablas sin `.eq("branch_id", sedeActiva)` desde el cliente ni
   suscribas Realtime sin `filter: "branch_id=eq.<sede>"`.

---

## 7. Realtime y réplica

`20261223000700_branch_isolation_hardening.sql`:

- Agrega las tablas operativas a la publicación `supabase_realtime` si faltan.
- Configura `replica identity full` en `orders`, `order_items`, `products`,
  `reviews`, `staff` y `branch_news` para que los eventos `DELETE` incluyan
  `branch_id` y el filtro por sede funcione también al borrar.
- No expongas `service_role` en el navegador.

---

## 8. Solución de problemas frecuentes

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `column branch_id does not exist` | Se saltó `20261223000400` | Aplicar migraciones en orden desde `00300`. |
| `function get_my_pending_order() does not exist` o error de firma | Se aplicó `00400` sin `00300` o quedó una firma vieja | Verificar `\df public.get_my_pending_order*`; `00400` deja la firma `(p_branch_id text default null)`. |
| Un mesero no ve pedidos | Su `profiles.branch_id` no coincide con `staff.branch_id` o no tiene ficha | Asignar sede desde Admin o con el SQL de la sección 4. |
| `Tu perfil no tiene acceso a esta sucursal` | Rol bloqueado intentando operar otra sede | Asignar la sede correcta; es el comportamiento de seguridad esperado. |
| `El pedido pertenece a otra sucursal` | RPC con `p_branch_id` distinto al del pedido | Revisar que la app envíe la sede activa correcta; no desactivar la validación. |
| El panel se actualiza lento con mucha gente | Realtime sin filtro o consultas sin índice | Confirmar `00700` aplicada, uso de filtros por `branch_id` y revisar Query Performance. |
| Un pedido expirado sigue apareciendo | `pending_order_lifecycle` no aplicada o `00400` sin el parche de expiración | Reaplicar desde `00300`; `00400` conserva `confirmation_expires_at` en `get_my_pending_order` y `confirm_order_whatsapp`. |
