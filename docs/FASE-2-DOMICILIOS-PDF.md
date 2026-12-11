# DomiTacos · Fase 2: domicilios y PDFs

Rama: `fix/cliente-checkout-tema-superadmin`

## 1. Cliente: solo domicilios

El panel del cliente ya no permite crear pedidos en mesa. Los pedidos en mesa
siguen existiendo para el rol **Mesero**, que es el único que debe tomar
comandas en el local.

Cambios:

- Se eliminó el selector **“A domicilio / En el local”** del carrito.
- Se eliminó el selector de mesas del checkout.
- El checkout fuerza `serviceType: "delivery"` y limpia `tableNumber` /
  `tableZone` antes de guardar.
- Si el navegador tenía guardado un cliente con `serviceType: "dine_in"`, el
  checkout lo normaliza a domicilio al abrirse.
- Se actualizaron los textos de portada y del pie: ya no prometen servicio en
  mesa desde el panel del cliente.
- El seguimiento y los recibos conservan la lógica para pedidos antiguos en
  mesa; solo se bloquea la **creación** de nuevos pedidos en mesa desde el
  cliente.

Verificado: el carrito y el checkout no muestran “En el local”; el pedido
creado queda con `serviceType: "delivery"`, sin mesa y con domicilio de $6.000.

## 2. PDFs: solo generar el archivo

Regla aplicada: los botones de impresión **no abren el diálogo de impresión**.
Generan y descargan un PDF; la impresión se hace después desde ese archivo.

Se añadió `src/lib/pdf.ts` con generación real de PDF (jsPDF, cargado de forma
diferida para no aumentar la carga inicial).

### Dónde están los botones

| Vista | Botón anterior | Comportamiento nuevo | Archivo |
| --- | --- | --- | --- |
| Administrador → detalle del pedido | “Imprimir” (`window.print`) | “Generar PDF” | `domitacos-pedido-DT-XXXX.pdf` |
| Cocina → cabecera | “Imprimir turno” (solo aviso) | “Generar PDF del turno” | `domitacos-turno-AAAA-MM-DD.pdf` |
| Cocina → tarjeta de comanda | “Imprimir comanda” (solo aviso) | Generar PDF de la comanda | `domitacos-comanda-DT-XXXX.pdf` |

### Contenido

- **Comprobante de pedido:** encabezado de DomiTacos, código, estado, cliente,
  teléfono, dirección/indicaciones, fecha, método de pago, productos con notas,
  subtotal, domicilio, propina, total y estado de confirmación por WhatsApp.
- **Comanda de cocina:** código, servicio (domicilio o mesa), hora, cliente,
  ítems, cantidades y observaciones. Sin precios, para uso en cocina.
- **Turno de cocina:** todas las comandas activas (pendientes y listas), con
  saltos de página automáticos.

### Verificación realizada

- Se descargó y abrió el PDF de un pedido real de la demo.
- Se descargó el turno de cocina y la comanda individual.
- No hubo errores de consola.
- `npm run build` compila correctamente.

## 3. “Estado sin vincular”

Auditoría:

- El texto **“Estado sin vincular”** no existe en el panel del cliente.
- Solo aparece en el panel del **Mesero** cuando hay una sesión de Supabase
  (`staffSession`) pero esa cuenta no coincide con ninguna fila de `staff`
  (ni por `profile_id` ni por nombre).
- En modo demo, sin sesión de staff, el estado se muestra como **“En turno”**.
- Para que un mesero vea su estado real, su usuario de Supabase debe estar
  vinculado a una fila de `staff` (`profile_id`) o tener el mismo nombre que
  la ficha del equipo.

No se cambió este comportamiento para no inventar un estado de turno. Si el
equipo quiere, el siguiente paso es añadir en Administración la acción de
vincular una cuenta de Supabase con su ficha de personal.

## 4. Archivos tocados en esta fase

- `src/views/ClientApp.tsx` (solo domicilios)
- `src/views/AdminApp.tsx` (PDF del pedido, carga diferida)
- `src/views/KitchenApp.tsx` (PDF del turno y de la comanda)
- `src/lib/pdf.ts` (nuevo generador de PDF)
- `src/lib.ts` (descripción del rol cliente)
- `README.md`
- `package.json` / `package-lock.json` (dependencia `jspdf`)
- `docs/FASE-2-DOMICILIOS-PDF.md` (este documento)
