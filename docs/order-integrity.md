# Integridad de pedidos: estados, idempotencia, recuperación y concurrencia

Documento de la migración `supabase/migrations/20261222000100_order_integrity_and_recovery.sql`
y de los cambios de frontend que la acompañan. El objetivo es que los pedidos
no se dupliquen, no lleguen a estados inválidos y no se pierdan al recargar,
omitir WhatsApp o reintentar envíos.

## Archivos principales

| Archivo | Responsabilidad |
| --- | --- |
| `supabase/migrations/20261222000100_order_integrity_and_recovery.sql` | Columnas de control, triggers, máquina de estados, RPCs y permisos. |
| `supabase/tests/order_integrity.test.sql` | 107 aserciones pgTAP sobre estados, permisos, idempotencia y recuperación. |
| `supabase/tests/order_concurrency.test.ts` | 3 pruebas de concurrencia real con dos conexiones Postgres. |
| `supabase/tests/whatsapp_verification_gate.test.sql` | Actualizado: ya no asume `UPDATE` directo sobre `orders`; usa `update_order_status`. |
| `src/lib/orderIdempotency.ts` | Generación, huella y persistencia de la clave del checkout. |
| `src/lib/orderRecovery.ts` | Reglas para considerar un pedido recuperable e integrarlo sin duplicarlo. |
| `src/db/api.ts` | `place_order` con clave, `update_order_status`, `get_my_pending_order`. |
| `src/store.tsx` | Estado `pendingOrder`, recuperación al cargar/refrescar y reconciliación de versión. |
| `src/views/ClientApp.tsx` | Reabre el recibo recuperado y reutiliza la clave en reintentos. |
| `src/views/MeseroApp.tsx` | Guarda de envío y clave estable por comanda en «Enviar a cocina». |

---

## 1. Máquina de estados en el servidor

La máquina de estados vive en `order_status_transition_allowed(tipo, origen,
destino, rol)` y se aplica en dos capas dentro de Postgres:

1. `update_order_status` (RPC `SECURITY DEFINER`): valida sesión, rol, bloquea
   la fila, valida estado y ejecuta la transición.
2. Trigger `orders_status_transition_guard` (`BEFORE UPDATE OF status`): rechaza
   cualquier cambio inválido aunque en el futuro se concediera `UPDATE` directo.
   Las operaciones de mantenimiento sin JWT (`auth.uid()` nulo) pasan.

Estados existentes del enum `order_status`: `pending`, `ready`, `picked_up`,
`on_the_way`, `delivered` (se conserva el enum; no se agregó `cancelled`).
`delivered` es terminal.

| Tipo de servicio | Rol | Transiciones permitidas |
| --- | --- | --- |
| `dine_in` | `kitchen` | `pending → ready`, `ready → pending` |
| `dine_in` | `mesero` | `pending ↔ ready`, `ready → delivered` |
| `delivery` | `mesero` | `pending ↔ ready` |
| `delivery` | `kitchen` | `pending → ready`, `ready → pending` |
| `delivery` | `delivery` | `ready → picked_up`, `picked_up → on_the_way`, `on_the_way → delivered` |
| `dine_in` y `delivery` | `admin`, `superadmin` | `pending → ready`, `ready → pending`, `ready → delivered` (mesa) o `ready → picked_up → on_the_way → delivered` (domicilio) |
| Cualquiera | `client` u otro | Ninguna |

Reglas adicionales de `update_order_status(p_order_id, p_status, p_courier,
p_paid_at, p_expected_version)`:

- Devuelve `jsonb`: `{id, status, courier, paid_at, version, updated_at, applied}`.
- Mismo estado destino: éxito idempotente `applied: false`, sin escribir ni
  incrementar `version`; se evalúa antes de comparar la versión esperada para
  que un doble clic no produzca un conflicto falso.
- Errores: `28000` sin sesión, `42501` rol no autorizado, `40001` versión
  esperada desactualizada, `23514` transición no permitida, `22023` courier en
  pedido que no es a domicilio o `paid_at` en estado distinto de `delivered`,
  `P0002` pedido inexistente.
- `courier` solo se asigna a pedidos `delivery`; `paid_at` solo se registra al
  llegar a `delivered` y se conserva el valor existente (`coalesce`).

## 2. Recuperación del pedido pendiente

Antes, el seguimiento dependía de `activeOrderId` en `localStorage` y la RLS de
lectura ocultaba el pedido hasta la validación por WhatsApp: al recargar o
cerrar el recibo sin verificar, el pedido seguía en la base pero el cliente no
tenía forma de recuperarlo.

Ahora:

- `get_my_pending_order()` (`STABLE`, `SECURITY DEFINER`) devuelve el pedido
  no entregado más reciente cuyo `customer_id = auth.uid()` junto con sus
  ítems, o `null`. Solo es ejecutable por `authenticated`.
- La RLS restrictiva `orders_select` se mantiene intacta: el cliente sigue sin
  leer directamente pedidos sin verificación por WhatsApp.
- `src/store.tsx` expone `pendingOrder`: pedido propio no entregado recuperado
  del servidor, con los datos en vivo de `state.orders` cuando existen.
- La recuperación se ejecuta en la carga inicial, en `refreshOrders`,
  `refreshData` y al refrescar la ventana. Las respuestas viejas se descartan
  con un contador de solicitud para evitar carreras.
- Al crear un pedido, el propio pedido queda como `pendingOrder` recuperable en
  la sesión actual.
- `ClientApp` muestra el banner existente (`ActiveOrderBanner`) en modo
  recuperado; al pulsarlo abre `CheckoutFlow` directamente en el recibo del
  pedido (`OrderSuccess`), sin volver a llamar a `place_order`. Desde ahí el
  cliente puede abrir WhatsApp, verificarlo o continuar sin verificar.
- `activeOrder` sigue exigiendo verificación de WhatsApp; el banner recuperado
  no relaja esa regla de seguimiento.
- Al cerrar sesión o cambiar de cuenta se limpia el pedido recuperado y la
  clave de checkout; un fallo puntual de la RPC no borra el pedido ya mostrado.

La persistencia real está en Postgres (`orders`, `order_items`); el navegador
solo conserva carrito, preferencias y la clave de idempotencia.

## 3. Idempotencia de «Enviar a cocina» y creación de pedidos

Esquema:

- `orders.idempotency_key text` con restricción única
  `orders_idempotency_key_key` y `CHECK` de longitud 8–128 cuando no es nula.
- `orders.created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`,
  rellenado con el `auth.uid()` que creó el pedido (para pedidos previos se
  copió `customer_id` cuando existía).

`place_order` (nueva firma de 14 argumentos; se eliminó la sobrecarga de 13
para que PostgREST no tenga ambigüedad) recibe `p_idempotency_key`:

- Clave ausente, vacía o fuera de 8–128 caracteres: error `22023`.
- Si la clave ya existe y `created_by = auth.uid()`: devuelve exactamente el
  primer `order` + `items` sin insertar nada, aunque el payload haya cambiado.
- Si la clave existe pero pertenece a otro usuario: error `42501`.
- Inserción con `ON CONFLICT (idempotency_key) DO NOTHING RETURNING *` y
  lectura de respaldo si otro intento concurrente ganó la carrera: solo puede
  existir un pedido por clave.

Frontend:

- `CheckoutFlow` calcula una huella estable del intento (servicio, datos de
  entrega, pago, propina, ítems) y obtiene/crea una clave en `localStorage`
  asociada a esa huella. Un reintento o recarga del mismo intento reutiliza la
  misma clave; al confirmarse el pedido la clave se limpia. Una huella distinta
  genera una clave nueva.
- `MeseroApp → OrderComposer` usa una clave estable por apertura de comanda,
  una guarda `useRef` contra dobles clics, deshabilita el botón mientras envía
  y conserva la clave si el envío falla para que el reintento no cree otra
  comanda.
- `placeOrder` genera una clave si algún llamador no la pasa; la API valida la
  clave antes de llamar a la RPC.

## 4. Auditoría de RLS, roles, RPCs y accesos directos

### Hallazgos

1. **`UPDATE` directo sobre `orders` concedido a `authenticated`**: la
   migración `20261221000300` concedió `UPDATE (status, courier, paid_at)` y la
   política `orders_update` solo comprobaba `is_staff()`. Cualquier rol de
   personal podía hacer `PATCH /rest/v1/orders` y saltarse las reglas de rol y
   de secuencia (por ejemplo, cocina marcando `delivered`, un domiciliario
   entregando un pedido `pending` o un mesero tocando pedidos a domicilio).
2. **Sin control de transiciones**: nada en la base impedía `pending →
   delivered`, `delivered → ready` ni cambios de `paid_at` en pedidos no
   entregados.
3. **Actualizaciones concurrentes last-write-wins**: dos sesiones que leían el
   mismo estado podían sobrescribirse sin aviso.
4. **Pedidos duplicados**: `place_order` no tenía clave de idempotencia; un
   doble clic, reintento de red o comanda repetida creaba filas nuevas.
5. **Recuperación dependiente del navegador**: la RLS de lectura ocultaba el
   pedido sin verificar y no existía una RPC de recuperación propia.
6. **Funciones internas y RPCs**: las funciones auxiliares/trigger tenían
   `EXECUTE` por defecto para `PUBLIC`; `place_order` y las nuevas RPCs no
   tenían un conjunto de permisos explícito y acotado.

### Correcciones aplicadas

- Se elimina la política `orders_update` y se revocan `UPDATE` de tabla y de
  columnas `(status, courier, paid_at)` sobre `public.orders` para `public`,
  `anon` y `authenticated`.
- Todos los cambios de estado pasan por `update_order_status`; el trigger
  `orders_status_transition_guard` actúa como defensa en profundidad.
- `place_order`, `update_order_status` y `get_my_pending_order`: `EXECUTE`
  revocado de `public`/`anon` y concedido solo a `authenticated`.
- `order_status_transition_allowed`, `orders_bump_version` y
  `orders_status_transition_guard`: `EXECUTE` revocado de
  `public`/`anon`/`authenticated`.
- `get_my_pending_order` solo devuelve pedidos con `customer_id = auth.uid()`
  (sin sesión devuelve `null`); un cliente no puede recuperar pedidos ajenos ni
  el personal recupera pedidos de clientes por esta vía.
- La RLS de lectura `orders_select` y la de `order_items` no se relajan.
- `place_order` mantiene las validaciones previas de teléfono, ubicación en
  Zipaquirá, productos disponibles y cálculo de totales en servidor.

## 5. Persistencia tras recargar o reiniciar

- El pedido y sus ítems viven en Postgres; `customer_id`, `created_by`,
  `idempotency_key` y `version` son columnas del servidor.
- La sesión de Supabase (anónima o con cuenta) identifica al dueño tras
  recargar o reiniciar el navegador; `get_my_pending_order` usa `auth.uid()`.
- El cliente no depende de `localStorage` para saber si tiene un pedido
  pendiente: la fuente es la RPC. `localStorage` solo guarda carrito,
  preferencias y la clave de idempotencia del intento de checkout.
- Las pruebas pgTAP y de tienda simulan la recarga vaciando el estado local y
  remontando la app; la recuperación vuelve a obtener el pedido del servidor
  sin llamar a `place_order`.

## 6. Concurrencia

Se combinan dos mecanismos con propósitos distintos:

- **`SELECT ... FOR UPDATE` dentro de `update_order_status`**: serializa las
  escrituras sobre el mismo pedido. La segunda transacción espera a que la
  primera confirme y luego lee el estado y la versión ya actualizados. Sin este
  bloqueo, dos transacciones podrían validar la transición y escribir a la vez
  bajo `READ COMMITTED`.
- **Versión optimista (`orders.version` + trigger `orders_bump_version`)**:
  cada actualización real incrementa la versión; el cliente envía
  `p_expected_version`. Si la versión cambió y el destino es distinto, la RPC
  responde `40001` y el frontend refresca para reconciliar en lugar de pisar el
  cambio ajeno. El trigger incrementa la versión en cualquier `UPDATE` real,
  por lo que no depende de que la RPC sea el único camino futuro.
- **Mismo destino**: se responde `applied: false` sin escribir ni incrementar
  la versión, de modo que el doble clic legítimo no genera conflictos falsos.
- **Creación concurrente con la misma clave**: la restricción única +
  `ON CONFLICT DO NOTHING` resuelven la carrera; el perdedor lee el pedido
  ganador y lo devuelve.

Se prefirió este esquema frente a `SERIALIZABLE` global (obligaría a reintentar
otras operaciones y complica el manejo desde PostgREST) y frente a bloqueos de
aplicación (no protegen escrituras hechas por RPC/SQL). El bloqueo de fila
acota la serialización al pedido afectado y la versión da al cliente una señal
clara de conflicto.

## 7. Pruebas y resultados

### Pruebas SQL (pgTAP)

Levantar Postgres local (o usar un proyecto de prueba) con las migraciones y el
seed aplicados, y ejecutar:

```powershell
$psql = "C:\Program Files\PostgreSQL\18\bin\psql.exe"
& $psql -h localhost -p 55432 -U postgres -d domitacos_test -v ON_ERROR_STOP=1 -X -q `
  -c "set search_path = public, test_harness;" -f supabase/tests/order_integrity.test.sql
& $psql -h localhost -p 55432 -U postgres -d domitacos_test -v ON_ERROR_STOP=1 -X -q `
  -c "set search_path = public, test_harness;" -f supabase/tests/whatsapp_verification_gate.test.sql
& $psql -h localhost -p 55432 -U postgres -d domitacos_test -v ON_ERROR_STOP=1 -X -q `
  -c "set search_path = public, test_harness;" -f supabase/tests/staff_shift_and_removal.test.sql
```

Resultados en la base local `domitacos_test` (PostgreSQL 18, puerto 55432):

| Prueba | Antes de la migración | Después |
| --- | --- | --- |
| `order_integrity.test.sql` | Falla en la aserción 20: `update_order_status` no existe | 107/107 aserciones OK |
| `whatsapp_verification_gate.test.sql` | Asumía `UPDATE` directo; se actualizó para usar la RPC | 24/24 aserciones OK |
| `staff_shift_and_removal.test.sql` | — | 16/16 aserciones OK |

`order_integrity.test.sql` cubre: permisos y revocaciones, política
`orders_update` eliminada, triggers de versión y transición, bloqueo de
`UPDATE` directo y de RPC para clientes, matriz de transiciones por rol
(kitchen, delivery, mesero, admin, superadmin), mismo estado idempotente,
historial y versión, validación de `courier`/`paid_at`, versión desactualizada
`40001`, doble y triple clic en `place_order`, replay con payload distinto,
clave ajena `42501`, clave faltante/corta `22023`, validaciones de teléfono y
ubicación, y aislamiento de `get_my_pending_order` (entre clientes, sin sesión,
pedidos entregados).

### Pruebas de concurrencia real

```powershell
$env:TEST_DATABASE_URL = "postgresql://postgres@localhost:55432/domitacos_test"
npx vitest run supabase/tests/order_concurrency.test.ts
```

Sin `TEST_DATABASE_URL` estas 3 pruebas se marcan como omitidas para no romper
`npm test` en equipos sin Postgres. Con la base local: 3/3 OK.

- Conflicto de versión: la segunda sesión queda bloqueada por `FOR UPDATE`
  mientras la primera no confirma; al liberarse recibe `40001` con la versión
  esperada desactualizada.
- Doble clic al mismo destino: ambas llamadas responden éxito, una con
  `applied: true` y otra con `applied: false`; la versión sube una sola vez y
  se registra una sola fila de historial.
- Dos `place_order` concurrentes con la misma clave: devuelven el mismo id y
  código, con un solo pedido, un solo juego de ítems y un solo historial.

### Pruebas de frontend (Vitest)

```powershell
npm test
# Resultado: 14 archivos, 79 pruebas aprobadas (sin TEST_DATABASE_URL; las 3 de concurrencia se omiten).
# Con TEST_DATABASE_URL: 14 archivos, 79/79 aprobadas.

npm run build
# tsc + vite build: OK.
```

Cobertura agregada:

- `src/lib/orderIdempotency.test.ts` (8): claves válidas/únicas, rango 8–128,
  huella estable, cambio de huella, reutilización tras recarga, nueva clave al
  cambiar el intento y limpieza segura.
- `src/lib/orderRecovery.test.ts` (4): pedido propio no entregado recuperable,
  integración sin duplicados, conservación de la versión más reciente y no
  reversión de un pedido entregado.
- `src/db/api.test.ts` (ampliado): clave enviada a `place_order`, rechazo local
  de clave inválida, error de propiedad, clave por defecto en comandas, mapeo
  de `get_my_pending_order`, argumentos y resultado de `update_order_status`,
  `applied: false` y traducción de errores `40001/23514/42501/P0002`.
- `src/store.test.tsx` (6): recuperación tras «recarga» sin recrear el pedido,
  reintento con la misma clave, pedido nuevo expuesto como `pendingOrder` sin
  saltarse la verificación de WhatsApp, actualización en vivo y limpieza al
  entregarse, envío de versión esperada y reconciliación ante conflicto, y
  deduplicación de comandas de mesa.

> Nota: la prueba `order_integrity.test.sql` usa los shims locales de pgTAP y
> utilidades de `auth`/`my_role` preparados para la instancia de prueba; no se
> versionaron en el repo. En Supabase real basta aplicar la migración y ejecutar
> las pruebas contra una base de prueba con el mismo esquema.
