# Revisión final: estados relacionados y estadísticas reales

## 1. Flujo único de estados

El estado del pedido se mueve solo por acciones de los roles operativos. El
administrador ya no puede cambiarlo a mano.

| Acción | Rol | Estado guardado | Lo que ve el admin |
| --- | --- | --- | --- |
| Pedido creado | Cliente | `pending` | En preparación |
| Cocina marca listo | Taquero/Cocina | `ready` | Preparado |
| Domiciliario recibe el pedido | Domiciliario | `picked_up` | En camino |
| Domiciliario inicia ruta | Domiciliario | `on_the_way` | En camino |
| Mesero sirve en mesa | Mesero | `delivered` | Servido |
| Domiciliario confirma entrega | Domiciliario | `delivered` | Entregado |

Estados visibles en Administración: **En preparación, Preparado, En camino,
Entregado/Servido**.

- Se eliminaron los botones manuales de estado del detalle del pedido.
- Se eliminó `preparing` como estado seleccionable (el esquema de Supabase no lo
  tiene; podía provocar errores).
- La barra de progreso del admin ahora tiene 4 pasos.
- El filtro de Pedidos usa los mismos 4 estados.

## 2. Paneles conectados

- **Taquero:** al marcar listo actualiza `ready`; el admin lo ve al instante.
- **Mesero:** al servir actualiza `delivered`; el admin lo ve como Servido.
- **Domiciliario:**
  - Al recoger, `picked_up` y se asigna el courier.
  - Al iniciar ruta, `on_the_way` y abre Google Maps o Waze.
  - Al confirmar entrega, `delivered`.
- **Admin:** solo consulta; no puede generar estados inconsistentes.
- **Cliente:** el seguimiento refleja el mismo estado del pedido.

## 3. Estadísticas reales

### Administración

- Ventas de hoy/semana/mes/total: pedidos con `paidAt`, sin duplicar.
- Ticket promedio: solo pedidos cobrados.
- Tiempo promedio: pedidos completados hoy, calculado con
  `updatedAt - createdAt`.
- Gráfico de ventas: datos reales por hora, día o período de 3 días.
- Productos populares: pedidos de hoy.
- Estado de operación: conteos reales de preparación, preparados y en camino.
- Capacidad de cocina: pedidos activos sobre capacidad de referencia.
- Taquero en turno: ficha real de `staff`.

### Domicilios

- Entregas completadas y entregas de hoy.
- Ganancias de hoy: domicilio + propina de pedidos entregados hoy.
- Propinas de hoy.
- Saldo por cobrar de pedidos activos.
- Efectividad y avance del turno calculados con pedidos reales.
- Calificación y total de entregas de la ficha del domiciliario.
- Turno real desde `staff`.

### Mesero

- Mesas ocupadas, listas por servir, servidas y cuentas por cobrar se calculan
  desde los pedidos y pagos reales.

### Superadministración

- Ventas cobradas, pedidos, métodos de pago, transacciones, clientes y
  productos se calculan desde Supabase/local.
- No se cuentan pedidos sin pago como ingreso.

## 4. Dirección y datos del local

### Domiciliario puede reabrir la dirección

- Se mantiene un botón **“Ver dirección”** en la tarjeta activa y en el detalle.
- Abre el selector **Google Maps / Waze** sin cambiar el estado del pedido.
- **Iniciar ruta** sigue siendo la acción que cambia el pedido a `on_the_way`.
- Los enlaces agregan la ciudad del local para evitar que Maps/Waze busquen en
  otra ciudad.

### Datos del local editables

En Administración, el selector de sucursal abre la información del local y el
botón **Editar datos** permite cambiar:

- Nombre.
- Dirección.
- Teléfono.
- Horarios de atención: se pueden agregar varias franjas, por ejemplo
  “Lunes a jueves” y “Viernes a domingo” con horarios distintos.

Los cambios se guardan en `business_settings` cuando Supabase está conectado y
en `localStorage` en modo demo. Se reflejan en:

- Panel de administración.
- Pie de página del cliente.
- Teléfono de ayuda del checkout.
- Encabezado de los PDFs de pedidos y comandas.

### Dirección del cliente

El checkout ahora:

- Marca el teléfono como **obligatorio**.
- Explica que se usará para llamar si hay algún problema.
- Pide escribir calle o carrera, número y barrio.
- Rechaza direcciones sin número o sin vía/barrio.
- Agrega automáticamente la ciudad del local al guardar la dirección, para que
  Maps/Waze no busquen en otra ciudad.

## 5. Verificación

- `npm run build` ✅
- Probado con cuentas reales de mesero, domiciliario, cocina y superadmin.
- Sin errores en consola.
- Los cambios de estado de un rol se reflejan en el admin y en el cliente por
  Realtime.
