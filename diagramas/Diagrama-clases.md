# Diagrama de clases — DomiTacos Zipaquirá

Diagrama UML de clases del prototipo **React + TypeScript + Vite** (`src/`), generado a
partir de los tipos de `src/types.ts`, el store de `src/store.tsx`, los datos de
`src/data.ts`, los helpers de `src/lib.ts`, `src/App.tsx` y la capa de presentación en
`src/views/` + `src/components/`.

Archivos (regenerables):

- `Diagrama-clases.drawio` — editable en [app.diagrams.net](https://app.diagrams.net)
- `Diagrama-clases.svg` — vista vectorial
- `Diagrama-clases.png` — vista rápida (ver `node diagramas/png.mjs`)

```bash
node diagramas/build.mjs   # regenera .drawio + .svg (+ enlaces/index)
node diagramas/png.mjs     # regenera los .png (Chrome headless)
```

El diseño vive en `diagramas/build.mjs` (sección *Diagrama 4: Diagrama de clases*).

## Notación

- **Caja UML de clase** con tres compartimentos: *título* (nombre + estereotipo) ·
  *atributos* · *operaciones*. Visibilidad `+` pública (todo es público en TS), `-`
  privada, `#` protegida; `?` = opcional en TypeScript; `[0..*]`, `[1..*]`, `[1]`
  = multiplicidad.
- **«interface»** = `interface` de TypeScript. **«enumeration»** = unión de *string
  literals* (`type X = "a" | "b"`). **«value object»** = objeto calculado. **«module»**
  = módulo TS con funciones/constantes. **«React component» / «React view» /
  «React provider»** = función React (no son clases; se modelan como componentes).
- Relaciones UML:
  - **asociación** `—` (línea, punta abierta) con multiplicidad.
  - **composición** `◆—` (diamante relleno): el todo posee y destruye las partes
    (`Order` ↔ `OrderItem`, `TableOrderInput` ↔ `TableOrderLineInput`, `App` ↔ `RoleRouter`).
  - **dependencia** `- - - >` (discontinua, punta abierta): un elemento usa/referencia a
    otro sin poseerlo (métodos, `productId`, tipos de parámetros, `useApp()`, etc.).
  - **No hay herencia / generalización** en este código: no hay `class X extends Y`, ni
    `interface A extends B`. Las seis vistas son funciones independientes que consumen el
    mismo store.
- **Persistencia**: no hay clase DAO/repositorio. El `AppState` completo se serializa a
  JSON en `window.localStorage` con la clave **`domitacos-demo-v2`** (`STORAGE_KEY`);
  `loadState()` lo recupera y normaliza, `resetDemo()` restaura `createInitialState()`.

## Capas

1. **Dominio** (`src/types.ts`, `src/data.ts`): `AppState`, `Product`, `Order`,
   `OrderItem`, `CartLine`, `CustomerDetails`, `StaffMember`, `TableSpot`,
   `TableOrderInput`, `TableOrderLineInput`, `TablePaymentSummary`, enumerados.
2. **Aplicación / store** (`src/store.tsx`, `src/data.ts`, `src/lib.ts`):
   `AppProvider`, `AppContextValue`, `store`, `data`, `lib`. Única fuente de verdad y
   únicas mutaciones.
3. **Presentación** (`src/App.tsx`, `src/views/*`, `src/components/UI.tsx`, …):
   `App`, `RoleRouter`, `ClientApp`, `AdminApp`, `KitchenApp`, `MeseroApp`,
   `DeliveryApp`, `SuperAdminApp`, `RoleSwitcher`, `ToastProvider`, …

## Relaciones clave

- `AppState` agrega `Product[0..*]`, `Order[0..*]`, `CartLine[0..*]`, `StaffMember[0..*]`
  y `CustomerDetails`, y referencia `activeOrderId`, `role`, `theme`.
- `Order` **compone** `OrderItem[1..*]`; `OrderItem` es una **copia por valor** de los
  datos del `Product` al momento del pedido (`productId`, `name`, `price`, `image`,
  `notes`), no una referencia viva: cambiar el catálogo no altera pedidos ya creados.
- `OrderItem.productId`, `CartLine.productId`, `TableOrderLineInput.productId`,
  `Order.tableNumber`, `Order.waiter`/`courier`, `Order.customer*` son referencias
  débiles (por id o por nombre/valor), dibujadas como dependencia.
- `AppProvider` provee `AppContextValue`; `AppContextValue` expone `state: AppState` +
  derivados (`activeOrder`, `cartItems`, `productById`) + 20 operaciones de mutación.
- `App` compone `RoleRouter`; `RoleRouter` elige la vista por `Role`; cada vista y
  `RoleSwitcher` consumen `AppContextValue` con `useApp()`. `SuperAdminApp` es la
  excepción: no usa el store.

## Trazabilidad de casos de uso (verificación contra `diagramas/Casos-de-uso.drawio`)

Los **30 casos de uso** y **6 actores** de `Casos-de-uso.drawio` (ya validados contra la
app en el propio diagrama) se contrastan aquí con las clases y operaciones reales.
Roles UML (`Role`): `client`, `admin`, `kitchen`, `mesero`, `delivery`, `superadmin`.
**No hay autenticación**: el rol se cambia con «Ver como» (`setRole`, `RoleSwitcher`);
los actores del caso de uso son roles de UI, no identidades verificadas.

### Cliente (`client` → `ClientApp`)

| Caso de uso | Realizado por (clases / operaciones) | Notas |
| --- | --- | --- |
| Ver menú y filtrar productos | `Product`, `Category`, `AppState.products`, `productById`, `AppContextValue` | filtros por categoría/búsqueda en `ClientApp`; solo `available` |
| Consultar detalle del producto («extend»→Ver menú) | `Product` (todos los campos), `SpicyLevel`, `prepTime`, `badge` | modal de detalle |
| Gestionar carrito | `CartLine`, `addToCart`, `setCartQuantity`, `removeCartLine`, `clearCart`, `cartItems`, `cartCount` | `clearCart` existe pero ninguna vista la invoca; `placeOrder` vacía `cart`. Unión por `productId + notes`. `addToCart` ignora `!available`. |
| Seguir estado del pedido | `Order.status`, `OrderStatus`, `activeOrder`, `activeOrderId`, `trackOrder`, `statusLabelFor`, `orderLocation`, `orderEta`, `statusProgress`, `CLIENT_STEPS`/`CLIENT_DINE_IN_STEPS` | etiquetas distintas mesa/domicilio; `setServiceMode`. **ClientApp declara «No usamos mapa ni seguimiento GPS»** |
| Repetir pedido anterior | `Order.items`, `addToCart(productId, quantity, notes)` | botón «Repetir este pedido» re-agrega `OrderItem`s; `addToCart` revalida `available` |
| Pedir a domicilio | `placeOrder`, `CustomerDetails` (`serviceType: 'delivery'`, `address`, `addressNotes`), `PaymentMethod`, `Order`, `DELIVERY_FEE=6000`, `orderIsDineIn` | envío fijo $6.000 (`deliveryFee`); `etaMinutes=38` |
| ↳ «include» Registrar dirección de entrega | `CustomerDetails.address`, `CustomerDetails.addressNotes`, `Order.address`, `Order.addressNotes`, `orderLocation` | |
| ↳ «include» Realizar pago (efectivo o tarjeta) | `PaymentMethod` (`cash`/`card`), `Order.paymentMethod`, `PAYMENT_LABELS` | **el prototipo solo registra el medio; no procesa pagos reales** |
| Pedir en mesa | `placeOrder`, `CustomerDetails` (`serviceType: 'dine_in'`, `tableNumber`, `tableZone`), `tableZone()`, `TABLES`, `TableSpot`, `TableZone`, `Order.tableNumber/tableZone` | `tableNumber` por defecto 7; zona por defecto `tableZone()`; `deliveryFee=0`; `etaMinutes=22`; dirección `Mesa N · Zona` |
| ↳ «include» Elegir mesa y zona | `TableSpot`, `TABLES` (12 mesas), `TableZone`, `CustomerDetails.tableNumber/tableZone` | Salón(1–6)·4, Terraza(7–10)·6, Barra(11–12)·2 |
| ↳ «include» Realizar pago (efectivo o tarjeta) | `PaymentMethod`, `Order.paymentMethod`, luego `paidAt` vía `payTable` | ver nota de pago |
| Ver ruta en el mapa («extend»→Seguir estado, `ucMapaCliente`) | **no implementado para Cliente**; solo `orderLocation` | el mapa de Google se enlaza en **Domiciliario** (`ucRuta`) y `STORE` en Admin; ClientApp dice no usar mapa/GPS → **hallazgo** |

### Mesero (`mesero` → `MeseroApp`)

| Caso de uso | Realizado por | Notas |
| --- | --- | --- |
| Tomar comanda de mesa | `placeTableOrder`, `TableOrderInput`, `TableOrderLineInput`, `Order` (`serviceType:'dine_in'`, `waiter`, `tableNumber`, `tableZone`, `paymentMethod`), `WAITER_NAME`, `tableZone()` | `customerName` por defecto `Mesa N`; `deliveryFee=0`; `etaMinutes=22`; **cada comanda es un `Order` independiente** |
| Agregar ronda a la mesa («extend»→Tomar comanda) | `placeTableOrder` de nuevo | «una segunda ronda se registra como una comanda nueva»; no mezcla tiempos de cocina |
| Servir comanda en la mesa | `updateOrderStatus(orderId, 'delivered')`, `Order.status` | requiere `status==='ready'` (cocina) |
| Liberar mesa | `releaseTable(tableNumber)`, `Order.tableReleasedAt` | **solo si todas las comandas de la mesa están `delivered` y `paidAt`, y ninguna `tableReleasedAt`**; `payTable` + `reopenTable` |

(El mesero también cobra mesas: `payTable`, `reopenTable`. El pago de mesa en el caso de
uso `ucPago` se realiza por el actor **Mesero**, además del cliente.)

### Taquero / Cocina (`kitchen` → `KitchenApp`)

| Caso de uso | Realizado por | Notas |
| --- | --- | --- |
| Ver comandas por estado | `Order`, `OrderStatus`, filtros `pending/preparing→pendiente`, `ready→listo`, `orderItemsCount`, `formatClock`, `minutesAgo` | **cocina trabaja con 2 estados reales: `pending`→`ready`**; `preparing` es legado y se normaliza a `pending` en `loadState`; `KITCHEN_STATUS_LABELS` |
| Cambiar estado del pedido | `updateOrderStatus(orderId, 'ready'|'pending')` | `advance`/`moveBack`; también `OrderStatus` permite más valores pero cocina solo usa dos |
| Imprimir comanda | **stub**: `notify("Comanda … enviada a impresión")` | **no imprime de verdad** (no `window.print`, no documento). Botón `Printer`. → **hallazgo** |

### Domiciliario (`delivery` → `DeliveryApp`)

| Caso de uso | Realizado por | Notas |
| --- | --- | --- |
| Ver pedidos disponibles | `Order`, `serviceType==='delivery'`, `status==='ready'`, `orderLocation` | pedidos a domicilio listos |
| Aceptar pedido | `updateOrderStatus(orderId, 'picked_up', courier)`, `Order.courier` | `courier="Diego Ramírez"` |
| Actualizar estado de entrega | `updateOrderStatus(orderId, 'on_the_way'|'delivered', courier)` | `Order.updatedAt`; `STATUS_LABELS` |
| Consultar ruta en el mapa («extend»→Actualizar estado) | enlace `https://maps.google.com/?q=…order.address` | **Google Maps externo**; `orderLocation`. (Distinto de `ucMapaCliente`.) |

### Administrador (`admin` → `AdminApp`)

| Caso de uso | Realizado por | Notas |
| --- | --- | --- |
| Gestionar menú y productos | `saveProduct`, `deleteProduct`, `toggleProductAvailability`, `Product`, `Category`, `SpicyLevel`, `productById`, `seedProducts` | crear/editar/ocultar/eliminar; `deleteProduct` limpia `cart` |
| Gestionar equipo y turnos | `StaffMember`, `StaffRole`, `StaffStatus`, `addStaffMember`, `toggleStaffStatus`, `seedStaff`, `toggleStaffStatus` active→break→off | `ROLE_LABELS`; `Order.waiter/courier` por nombre |
| Consultar pedidos y ventas | `Order`, `tablePaymentSummary`, `orderItemsCount`, `money`, `payTable`, `reopenTable`, `trackOrder` | `TablePaymentSummary`; `paidAt`; mesas y domicilio |
| Ver reportes de ventas | `Order`, `OrderStatus`, `ServiceType`, `money`, `compactMoney`, `minutesAgo`, `timeAgo`, `AdminView='reports'` | |
| Exportar reporte CSV («extend»→Ver reportes) | `toCsv`, `downloadFile`, `money` | CSV `\r\n`, comillas `""`, BOM `\ufeff`; `AdminApp` |

### Superadministrador (`superadmin` → `SuperAdminApp`)

| Caso de uso | Realizado por | Notas |
| --- | --- | --- |
| Ver impacto del negocio | `compactMoney`, `money` sobre **KPIs de demostración** | **no lee `AppState`**; `SuperAdminApp` no llama `useApp()`; `kpis`, `beforeValues`/`afterValues`, `months` hardcoded |
| Consultar reporte ejecutivo | `downloadFile`, `toCsv`, `money`, `compactMoney` + datos hardcoded | reporte ejecutivo + exportación CSV |
| Proyectar expansión | `afterValues` (proyección hardcoded), `compactMoney`, `money` | curva «antes/después» + expansión; no persiste |

### Casos transversales (no son casos de uso explícitos)

- `setRole`, `setTheme`, `resetDemo` — «Ver como», tema claro/oscuro (`Theme`, `Role`),
  **Reiniciar datos demo** (`createInitialState`), `RoleSwitcher`.
- `trackOrder`, `setServiceMode`, `activeOrder`, `activeOrderId`.
- `OrderStatus`, `STATUS_LABELS`, `KITCHEN_STATUS_LABELS`, `statusLabelFor`,
  `statusProgress`, `statusTone`, `SERVICE_LABELS`, `PAYMENT_LABELS`.

## Hallazgos al cruzar el diagrama de clases con los casos de uso

Confirmados contra el código (no se inventan requisitos; los casos de uso no añaden
clases nuevas, todos se mapean a `AppContextValue` + dominio):

1. **No hay autenticación ni clase `Usuario`/`Actor`.** Los 6 actores son `Role` de UI;
   `RoleSwitcher` cambia `state.role`. (Ya advertido en `Casos-de-uso.drawio`.)
2. **`ucPago` (Realizar pago efectivo/tarjeta)** no tiene clase de pago ni integración
   con pasarela: `PaymentMethod` solo **registra** `cash|card`. En mesa hay dos momentos:
   `paymentMethod` al crear y `paidAt` al cobrar con `payTable`. `reopenTable` revierte
   `paidAt`. No se modela `Pago`/`Recibo`.
3. **`ucMapaCliente` (Ver ruta en el mapa, «extend»→Seguir estado, actor Cliente)** no
   tiene implementación en `ClientApp` (texto explícito «No usamos mapa ni seguimiento
   GPS»). El enlace a Google Maps existe en `DeliveryApp` (`ucRuta`, Domiciliario) y en
   `AdminApp`. El DFD lo trata como entidad externa «Google Maps».
4. **`ucImprimir` (Imprimir comanda, Taquero)** es un *stub*: solo notificación; no
   genera ni imprime una comanda. No hay clase `Comanda` separada: la «comanda» **es** un
   `Order` (`serviceType==='dine_in'`); «comanda de mesa» = `Order` de cocina.
5. **`ucCambiar`/estados de cocina vs `OrderStatus`.** El enum tiene 6 valores
   (`pending`, `preparing` legado, `ready`, `picked_up`, `on_the_way`, `delivered`),
   pero cocina solo transiciona `pending↔ready`, mesero `→delivered`, domiciliario
   `picked_up→on_the_way→delivered`. `preparing` se normaliza a `pending` al cargar.
   El caso de uso simplifica a «cambiar estado».
6. **`ucRepetir`** reusa datos **snapshot** de `OrderItem`, no re-resuelve el `Product`
   actual; `addToCart` revalida `available`. No hay clase `PedidoRepetido`.
7. **`ucCsv`** se realiza en `AdminApp` y `SuperAdminApp` con `lib.toCsv` +
   `lib.downloadFile`; en `SuperAdminApp` sobre KPIs hardcoded.
8. **`SuperAdminApp` no usa el store** (`AppContextValue`): sus tres casos de uso operan
   sobre datos de demostración; no hay clase de «impacto/proyección» persistida.
9. **`clearCart`** está en `AppContextValue` pero ninguna vista lo usa (el carrito se
   vacía dentro de `placeOrder`).
10. **Sin herencia ni clases abstractas.** Polimorfismo por `serviceType`
    (`dine_in`/`delivery`), `status`, `role`; vistas independientes.
11. **`Order.waiter` / `Order.courier`** son **nombres** (`string`), no referencias a
    `StaffMember`. No hay `Order → StaffMember` por id. `paidAt`, `tableReleasedAt`,
    `courier`, `waiter`, `badge`, `tableNumber`, `tableZone`, `courier`… son opcionales.
12. **Persistencia** `localStorage` (`domitacos-demo-v2`); no hay `Repositorio`,
    `DAO`, base de datos ni servidor; `loadState` normaliza `status`/`deliveryFee`/`total`.
