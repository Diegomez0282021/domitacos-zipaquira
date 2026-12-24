# Integridad de pedidos: estados, idempotencia, recuperación y concurrencia

Documento de la migración `supabase/migrations/20261222000100_order_integrity_and_recovery.sql`,
de las migraciones posteriores que ampliaron la máquina de estados y el alcance
por sucursal (`20261223000400_multi_branch.sql`,
`20261223000800_waiter_direct_serve.sql`) y de los cambios de frontend que las
acompañan. El objetivo es que los pedidos no se dupliquen, no lleguen a estados
inválidos y no se pierdan al recargar, omitir WhatsApp o reintentar envíos.

## Archivos principales

| Archivo | Responsabilidad |
| --- | --- |
| `supabase/migrations/20261222000100_order_integrity_and_recovery.sql` | Columnas de control, triggers, máquina de estados, RPCs y permisos. |
| `supabase/migrations/20261223000800_waiter_direct_serve.sql` | Permite al mesero servir una comanda de mesa directamente desde `pending` o `ready`, y actualiza el trigger/políticas asociadas. |
| `supabase/migrations/20261223001000_delivery_hours.sql` | Restringe `place_order` a domicilio al horario de la sucursal (`branches.hours`) y agrega helpers SQL para validar el horario. |
| `supabase/tests/order_integrity.test.sql` | 112 aserciones pgTAP sobre estados, permisos, trigger de transición, idempotencia, recuperación y horario de domicilios. |
| `supabase/tests/delivery_hours.test.sql` | 24 aserciones pgTAP del parser/evaluador SQL de horarios (días, rangos, overnight, 24:00, zona Bogotá, fallo cerrado). |
| `supabase/tests/order_concurrency.test.ts` | 3 pruebas de concurrencia real con dos conexiones Postgres. |
| `supabase/tests/whatsapp_verification_gate.test.sql` | 25 aserciones: `UPDATE` directo bloqueado, confirmación por rol (incluido `superadmin`) y uso de `update_order_status`. |
| `src/lib/orderIdempotency.ts` | Generación, huella y persistencia de la clave del checkout. |
| `src/lib/orderStatusMachine.ts` | Espejo en cliente de `order_status_transition_allowed` para el modo local/demo. |
| `src/lib/orderRecovery.ts` | Reglas para considerar un pedido recuperable e integrarlo sin duplicarlo. |
| `src/db/api.ts` | `place_order` con clave, `update_order_status`, `get_my_pending_order`. |
| `src/store.tsx` | Estado `pendingOrder`, recuperación al cargar/refrescar, reconciliación de versión, validación local de transiciones e idempotencia local. |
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
| `dine_in` | `mesero` | `pending ↔ ready`, `pending → delivered`, `ready → delivered` |
| `delivery` | `mesero` | Ninguna (solo opera mesas) |
| `delivery` | `kitchen` | `pending → ready`, `ready → pending` |
| `delivery` | `delivery` | `ready → picked_up`, `picked_up → on_the_way`, `on_the_way → delivered` |
| `dine_in` | `admin`, `superadmin` | `pending ↔ ready`, `ready → delivered` |
| `delivery` | `admin`, `superadmin` | `pending ↔ ready`, `ready → picked_up → on_the_way → delivered` |
| Cualquiera | `client`, `preparing` u otro | Ninguna |

El estado legado `preparing` no existe en el enum de Postgres y se normaliza a
`pending` al leer filas; tampoco es un destino válido en la máquina de estados.

Reglas adicionales de `update_order_status(p_order_id, p_status, p_courier,
p_paid_at, p_expected_version, p_branch_id)`:

- Devuelve `jsonb`: `{id, status, courier, paid_at, version, updated_at, applied}`.
- Valida sesión, rol, sucursal del pedido, `courier` solo en domicilios y
  `paid_at` solo al llegar a `delivered` antes de resolver un mismo estado.
- Mismo estado destino: éxito idempotente `applied: false`, sin escribir ni
  incrementar `version`; se evalúa antes de comparar la versión esperada para
  que un doble clic no produzca un conflicto falso.
- Errores: `28000` sin sesión, `42501` rol no autorizado o sucursal ajena,
  `40001` versión esperada desactualizada, `23514` transición no permitida,
  `22023` courier en pedido que no es a domicilio o `paid_at` en estado distinto
  de `delivered`, `P0002` pedido inexistente.
- `courier` solo se asigna a pedidos `delivery`; `paid_at` solo se registra al
  llegar a `delivered` y se conserva el valor existente (`coalesce`).
- En el modo local/demo, `src/lib/orderStatusMachine.ts` reproduce esta matriz y
  `src/store.tsx → updateOrderStatus` rechaza transiciones inválidas, ignora
  cambios de mismo estado sin tocar `updatedAt` y no deja el pedido en un estado
  incorrecto; el trigger `orders_status_transition_guard` sigue siendo defensa
  en profundidad aunque existiera un `UPDATE` directo.

## 2. Recuperación del pedido pendiente

Antes, el seguimiento dependía de `activeOrderId` en `localStorage` y la RLS de
lectura ocultaba el pedido hasta la validación por WhatsApp: al recargar o
cerrar el recibo sin verificar, el pedido seguía en la base pero el cliente no
tenía forma de recuperarlo.

Ahora:

- `get_my_pending_order(p_branch_id)` (`STABLE`, `SECURITY DEFINER`, con
  `p_branch_id` opcional) devuelve el pedido no entregado más reciente cuyo
  `customer_id = auth.uid()` junto con sus ítems, o `null`. Solo es ejecutable
  por `authenticated`.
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

`place_order` (firma vigente de 15 argumentos, con `p_idempotency_key` y
`p_branch_id`; se eliminaron las sobrecargas anteriores para que PostgREST no
tenga ambigüedad) recibe `p_idempotency_key`:

- Clave ausente, vacía o fuera de 8–128 caracteres: error `22023`.
- Si la clave ya existe y `created_by = auth.uid()`: devuelve exactamente el
  primer `order` + `items` sin insertar nada, aunque el payload haya cambiado.
- Si la clave existe pero pertenece a otro usuario: error `42501`.
- Inserción con `ON CONFLICT (idempotency_key) DO NOTHING RETURNING *` y
  lectura de respaldo si otro intento concurrente ganó la carrera: solo puede
  existir un pedido por clave.
- La clave es única globalmente y el pedido queda asociado a `p_branch_id`; el
  cliente y el mesero deben enviar la sede activa.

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
- En modo local/demo, `store.tsx` recuerda en memoria la clave → pedido creado
  para `placeOrder` y `placeTableOrder`: un doble clic o reintento con la misma
  clave devuelve el primer pedido y no lo inserta dos veces en `state.orders`.
  La clave se valida con el mismo rango 8–128; un pedido local nuevo lleva
  `branchId` para que el aislamiento por sede sea consistente tras recargar.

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

## 7. Horario de domicilios

`place_order` rechaza pedidos `delivery` fuera del horario configurado en `branches.hours` (zona horaria `America/Bogota`). El horario vacío o malformado se trata como cerrado (fail-closed) para no aceptar domicilios sin una ventana válida.

- **DB:** `20261223001000_delivery_hours.sql` agrega helpers SQL (`delivery_schedule_*`) y valida el horario dentro de `place_order` antes de crear el pedido. Los pedidos `dine_in` no se ven afectados.
- **Frontend:** `src/lib/deliverySchedule.ts` evalúa el horario localmente, el carrito/checkout muestran disponibilidad y deshabilitan el envío fuera de horario, y `store.tsx` bloquea `placeOrder` de domicilio como defensa en cliente.
- **Admin:** el editor de horarios valida días/franjas antes de guardar para evitar configuraciones inválidas.

## 7. Pruebas y resultados

### Pruebas SQL (pgTAP)

Levantar Postgres local (o usar un proyecto de prueba) con todas las
migraciones de `supabase/migrations/` y `supabase/seed.sql` aplicados, y
ejecutar cada suite con:

```powershell
$psql = "C:\Program Files\PostgreSQL\17\bin\psql.exe"
Get-ChildItem supabase/tests -Filter *.sql | Sort-Object Name | ForEach-Object {
  & $psql -h 127.0.0.1 -p 55432 -U postgres -w -X -d domitacos_test -v ON_ERROR_STOP=1 -q `
    -c "set search_path = public, test_harness;" -f $_.FullName
}
```

Resultados en la base local `domitacos_test` (PostgreSQL 17, puerto 55432,
cluster temporal con autenticación `trust`):

| Prueba | Plan | Resultado |
| --- | --- | --- |
| `order_integrity.test.sql` | 111 | 111/111 OK |
| `pending_order_lifecycle.test.sql` | 10 | 10/10 OK |
| `product_gallery.test.sql` | 26 | 26/26 OK |
| `product_images_storage.test.sql` | 16 | 16/16 OK |
| `role_operation_matrix.test.sql` | 9 | 9/9 OK |
| `role_security.test.sql` | 18 | 18/18 OK |
| `security_hardening.test.sql` | 11 | 11/11 OK |
| `staff_shift_and_removal.test.sql` | 16 | 16/16 OK |
| `whatsapp_verification_gate.test.sql` | 25 | 25/25 OK |

`order_integrity.test.sql` cubre: permisos y revocaciones, política
`orders_update` eliminada, triggers de versión y transición (incluido un
`UPDATE` directo inválido rechazado con `23514` aunque se salten los GRANT),
bloqueo de `UPDATE` directo y de RPC para clientes, matriz de transiciones por
rol (kitchen, delivery, mesero, admin, superadmin), servir directo una comanda
`pending → delivered` como `mesero`, mismo estado idempotente, historial y
versión, validación de `courier`/`paid_at`, versión desactualizada `40001`,
doble y triple clic en `place_order`, replay con payload distinto, clave ajena
`42501`, clave faltante/corta `22023`, validaciones de teléfono y ubicación, y
aislamiento de `get_my_pending_order` por cliente, sucursal, sin sesión y
pedidos entregados.

### Pruebas de concurrencia real

```powershell
$env:TEST_DATABASE_URL = "postgresql://postgres@127.0.0.1:55432/domitacos_test"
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
# Resultado: 22 archivos aprobados, 1 omitido (23); 155 pruebas aprobadas,
# 3 omitidas (las de concurrencia sin TEST_DATABASE_URL).
# Con TEST_DATABASE_URL: 23 archivos, 158/158 aprobadas.

npm run build
# tsc + vite build: OK.
```

Cobertura agregada:

- `src/lib/orderIdempotency.test.ts` (8): claves válidas/únicas, rango 8–128,
  huella estable, cambio de huella, reutilización tras recarga, nueva clave al
  cambiar el intento y limpieza segura.
- `src/lib/orderStatusMachine.test.ts` (4): matriz completa 6 roles × 2
  servicios × 5 estados × 5 estados contra la lista permitida (paridad con
  `order_status_transition_allowed`), mismo estado nunca permitido, `delivered`
  terminal y saltos inválidos de rol/estado bloqueados (incluido `mesero` en
  domicilio y `client`/`preparing`).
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
- `src/store.local.test.tsx` (4, modo local/demo): doble clic y reintento de
  `placeOrder` y `placeTableOrder` con la misma clave devuelven el primer
  pedido sin duplicar ni ítems ni entradas; `updateOrderStatus` rechaza
  transiciones inválidas por rol/estado sin mutar el pedido, trata el mismo
  estado como no-op sin tocar `updatedAt`, respeta la ruta completa de
  domicilio, bloquea asignar domiciliario a una mesa, permite al `mesero`
  servir una comanda `pending → delivered` y mantiene `delivered` terminal.
- `src/lib/whatsappConfirmation.test.ts`: alineado con la RPC
  `confirm_order_whatsapp` vigente; `superadmin` puede confirmar (la prueba SQL
  `whatsapp_verification_gate.test.sql` también lo verifica).

> Nota: las suites SQL usan los shims locales de pgTAP y utilidades de
> `auth`/`my_role` preparados para la instancia de prueba; no se versionaron en
> el repo. En Supabase real basta aplicar las migraciones y ejecutar las pruebas
> contra una base de prueba con el mismo esquema. `src/test/setup.ts` instala un
> `localStorage` en memoria cuando jsdom no lo entrega (Node 26 sin
> `--localstorage-file`), para que las pruebas de persistencia corran igual que
> en Node 20 (CI).
