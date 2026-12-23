# Permisos y operaciones por rol

Matriz de lo que puede hacer cada rol en DomiTacos. Se aplica en dos capas:

1. **Frontend:** qué vistas y botones se muestran (`roleCanAccess`, `canConfirmWhatsapp`).
2. **Base de datos:** RLS de lectura/escritura y validaciones dentro de las RPC
   (`my_role()`, `is_admin()`, máquina de estados).

Un rol nunca debe poder hacer una operación que la otra capa le niegue.

## Vistas disponibles en producción

| Rol | Vistas a las que entra |
| --- | --- |
| `kitchen` (Cocina) | Cocina y menú del cliente |
| `mesero` (Mesero) | Mesero y menú del cliente |
| `delivery` (Domiciliario) | Domicilios y menú del cliente |
| `admin` (Administrador) | Todas menos Superadministración |
| `superadmin` | Todas |

## Operaciones

| Operación | Cocina | Mesero | Domiciliario | Admin/Superadmin |
| --- | :---: | :---: | :---: | :---: |
| Ver pedidos (RLS de personal) | ✅ | ✅ | ✅ | ✅ |
| Ver menú público | ✅ | ✅ | ✅ | ✅ |
| Crear comanda de mesa (`place_order` como personal) | ❌ | ✅ | ❌ | ✅ |
| Preparar pedido (`pending ↔ ready`) | ✅ | ✅ | ❌ | ✅ |
| Servir mesa (`pending\|ready → delivered` en mesa) | ❌ | ✅ | ❌ | ✅ |
| Ruta a domicilio (`ready → picked_up → on_the_way → delivered`) | ❌ | ❌ | ✅ | ✅ |
| Confirmar WhatsApp (`confirm_order_whatsapp`) | ❌ | ✅ | ✅ | ✅ (`admin` y `superadmin`) |
| Cobrar mesa o pedido (`pay_table`, `pay_order`) | ❌ | ✅ | ❌ | ✅ |
| Liberar/reabrir mesa (`release_table`, `reopen_table`) | ❌ | ✅ | ❌ | ✅ |
| Iniciar turno de mesero (`start_mesero_shift`) | ❌ | ✅ | ❌ | ❌ |
| Gestionar menú, fotos y disponibilidad | ❌ | ❌ | ❌ | ✅ |
| Gestionar personal | ❌ | ❌ | ❌ | ✅ |
| Retirar integrante (`remove_staff_member`) | ❌ | ❌ | ❌ | ✅ |
| Configuración del negocio | ❌ | ❌ | ❌ | ✅ |
| Moderar reseñas | ❌ | ❌ | ❌ | ✅ |

Notas:

- El cambio de estado siempre pasa por `update_order_status`, que valida rol,
  transición y versión. No hay `UPDATE` directo sobre `orders`.
- `confirm_order_whatsapp` está disponible para `admin`, `superadmin`,
  `mesero` y `delivery`, pero no para `kitchen` ni `client`. La migración
  `20261223000400_multi_branch.sql` amplió la autorización a `superadmin`
  (con validación de sucursal), y el frontend (`canConfirmWhatsapp`) refleja la
  misma lista.
- La lectura pública de productos solo muestra los disponibles; el personal ve
  todo.
- Los pedidos creados por clientes no llegan a prepararse en cocina hasta que
  el equipo confirma WhatsApp (ver `KitchenApp`).
- La migración `20261223000100_role_operation_matrix.sql` restringe los
  cobros/liberaciones de mesa y la creación de pedidos del personal a los roles
  de la matriz.
