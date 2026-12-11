# DomiTacos · Fase 1 de correcciones

Rama de trabajo: `fix/cliente-checkout-tema-superadmin` (creada desde `main`,
sin publicar ni desplegar).

Esta intervención corrige tres frentes sin cambiar la arquitectura, las
tecnologías, las variables de entorno ni los datos históricos:

1. Confirmación del pedido del cliente.
2. Visibilidad del selector de tema claro/oscuro.
3. Datos reales del panel de superadministración.

---

## 1. Cliente · Confirmar pedido

### Causas encontradas

| # | Problema | Efecto |
|---|---|---|
| 1 | La confirmación esperaba 850 ms artificiales (`window.setTimeout`) antes de llamar al backend. | El botón parecía no reaccionar, sobre todo en redes lentas. |
| 2 | `placeOrder` atrapaba el error de Supabase y devolvía `null`. El checkout mostraba un mensaje genérico y perdía el motivo real. | Era imposible saber si falló la sesión, la RLS, el método de pago o la red. |
| 3 | No había un candado síncrono contra doble clic. Solo se deshabilitaba el botón después del re-render. | Riesgo de pedidos duplicados con clics muy rápidos. |
| 4 | El temporizador del "vuelo" del producto (`quickAdd`) podía abrir el carrito 650 ms después, incluso encima del checkout. | El carrito reaparecía durante el pago y tapaba parte del flujo. |
| 5 | El enum `payment_method` de la base solo tenía `cash` y `card`, pero la interfaz ofrece `nequi`, `daviplata`, `bancolombia` y `llaves`. | La RPC `place_order` fallaba antes de insertar. El pedido no se registraba y el botón parecía "muerto". |

### Cambios aplicados

- Se eliminó la espera artificial: el indicador **Confirmando…** aparece de
  inmediato mientras se espera la respuesta real de la base.
- `placeOrder` ahora propaga el error al checkout; solo se muestra la pantalla
  de éxito cuando la base devolvió el pedido creado.
- Se añadió un candado con `useRef` + botón deshabilitado para impedir envíos
  duplicados.
- Se revalidan nombre, teléfono, dirección/mesa y carrito justo antes de
  confirmar. Si falta algo, se vuelve al paso 1 con el campo marcado.
- Se traducen los errores técnicos a mensajes accionables (sesión anónima,
  método de pago no habilitado, permisos, red, producto no disponible).
- Se cancelan los temporizadores de apertura del carrito al abrir el checkout
  o cerrar el carrito.
- Se agregó la migración aditiva
  [`supabase/migrations/20261211000100_payment_methods.sql`](../supabase/migrations/20261211000100_payment_methods.sql)
  para habilitar los métodos de pago que ya usa la interfaz.

### Requisito obligatorio para producción

La migración anterior **debe aplicarse en el proyecto de Supabase**; el
frontend no puede modificar el enum por sí solo:

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261211000100_payment_methods.sql
```

También conviene verificar que estén aplicadas las migraciones previas
(`20261204000100_init.sql`, `20261204000200_rls.sql` y
`20261205000100_ordering_and_reviews.sql`) y que el acceso anónimo de clientes
esté activo en Supabase. Sin eso, el checkout muestra ahora el error real en
lugar de una confirmación falsa, pero el pedido no se puede registrar.

---

## 2. Cliente · Selector de tema

- Se añadió `ThemeToggle` en `src/components/UI.tsx`.
- Reutiliza el mismo `state.theme` y `setTheme` del contexto existente: no hay
  estados, contextos ni sistemas de tema duplicados.
- Se ubicó en la cabecera del cliente, junto al selector de rol, visible en
  escritorio y móvil.
- Usa iconos de sol y luna, etiqueta "Modo oscuro"/"Modo claro", `aria-label`,
  `aria-pressed` y un área táctil de 38 × 38 px en móvil.
- La preferencia sigue guardándose con la persistencia que ya existía
  (`domitacos-demo-v2` en local y `domitacos-ui-v1` en Supabase).
- El control anterior dentro del menú de roles se conservó, pero ya no es la
  única forma de cambiar de tema.

---

## 3. Superadministrador · Datos reales

El panel dejó de usar las cifras de demostración y ahora calcula todo desde
`state.orders`, `state.products`, `state.staff` y `state.reviews`.

### Reglas de cálculo

- **Ventas**: solo pedidos con `paidAt` (pago registrado). Se usa `total`
  (subtotal + domicilio + propina). Cada pedido se suma una sola vez.
- **Ventas del día / semana / mes / totales**: por fecha de pago. La semana
  empieza el lunes y el mes es el calendario en curso.
- **Por cobrar**: pedidos sin `paidAt`; no se presentan como ingreso.
- **Pedidos pendientes**: todo pedido no cancelado y no entregado.
- **Pedidos completados**: `status = delivered`.
- **Cancelados**: el esquema actual (`order_status`) no tiene estado de
  cancelación; se muestra `0` y se documenta. Si se agrega en el futuro, el
  panel ya los excluye de las ventas.
- **Ingresos por método de pago**: agrupación de pedidos pagados por
  `paymentMethod`.
- **Historial de transacciones**: pedidos pagados, del más reciente al más
  antiguo.
- **Clientes**:
  - En Supabase se consulta `profiles` con rol `client`.
  - En modo local, o si la consulta de perfiles falla, se muestran teléfonos
    únicos de pedidos no cancelados y se cambia la etiqueta a
    **Clientes con pedidos**.
- **Productos**: total y disponibles desde el menú cargado.
- **Reseñas y equipo**: conteos y promedio real de las fuentes existentes.
- **Recompra**: porcentaje de clientes con más de un pedido pagado.
- **Tiempo promedio de entrega**: aproximado con `updatedAt - createdAt` de
  pedidos entregados.

### Limitaciones documentadas

1. **Histórico máximo**: `fetchOrders` trae hasta 2.000 pedidos
   (`ORDER_LIMIT`). Los totales históricos reflejan ese límite.
2. **Cancelaciones**: no existe el estado en el esquema; hoy no se pueden
   registrar ni contar.
3. **Usuarios registrados**: depende de la política RLS de `profiles` y de que
   el superadministrador tenga sesión de personal.
4. **Modo local**: no hay tabla de perfiles; se usa el conteo de clientes con
   pedidos.
5. **Proyección de expansión**: se mantiene como estimación y se etiqueta
   explícitamente como modelo financiero, no como dato histórico.

### Reporte ejecutivo

El botón **Descargar reporte real** ahora exporta ventas, pedidos, clientes,
productos, ingresos por método de pago y las últimas transacciones calculadas
desde los registros cargados.

---

## 4. Verificación realizada

- `npm run build` compila sin errores de TypeScript.
- Checkout probado en modo local: pedido creado, carrito vaciado, pantalla de
  éxito mostrada y una sola orden creada tras triple clic en **Confirmar**.
- Validación de datos obligatorios probada al volver al paso 1.
- Selector de tema probado: alterna claro/oscuro y conserva la preferencia al
  recargar.
- Panel de superadministración probado con datos locales: KPIs, gráfico,
  métodos de pago, historial y conteos se calculan desde los pedidos; no hay
  errores en consola.
- No se modificaron `.env`, credenciales, migraciones históricas ni registros.

## 5. Archivos tocados

- `src/views/ClientApp.tsx`
- `src/store.tsx`
- `src/components/UI.tsx`
- `src/db/api.ts`
- `src/views/SuperAdminApp.tsx`
- `src/styles/overhaul.css`
- `src/styles/super.css`
- `supabase/migrations/20261211000100_payment_methods.sql` (nuevo)
- `docs/FASE-1-CORRECCIONES.md` (este documento)
