# Diagramas de DomiTacos

Diagramas del prototipo (React + localStorage) para la entrega de análisis y diseño.

| Diagrama | Archivo | Contenido |
| --- | --- | --- |
| DFD de contexto (nivel 0) | `DFD-0-contexto.drawio` | El sistema como una sola caja y 7 entidades externas. |
| DFD nivel 1 | `DFD-1-nivel-1.drawio` | 7 procesos, 6 almacenes y los flujos entre roles. |
| Casos de uso | `Casos-de-uso.drawio` | 6 actores y 30 casos de uso con «include» / «extend». |
| Diagrama de clases | `Diagrama-clases.drawio` | UML de clases del prototipo (dominio, store React, vistas), verificado contra los casos de uso. Ver `Diagrama-clases.md`. |

Cada diagrama está en tres formatos: `.drawio` (editable), `.svg` (vectorial) y `.png` (vista rápida).

## Abrir en app.diagrams.net

- `index.html` reúne las vistas previas y un botón **Abrir en app.diagrams.net** por diagrama.
- `enlaces.md` tiene los enlaces directos (el diagrama viene comprimido dentro del propio enlace).
- O abre el `.drawio` desde el editor: **File → Open From → Device**.

## Notación

**DFD (Gane–Sarson simplificado)**

- Rectángulo = entidad externa (quien entrega o recibe datos).
- Rectángulo redondeado = proceso (numerado `1.0`, `2.0`…).
- Recuadro con código a la izquierda (`D1`, `D2`…) = almacén de datos.
- Flecha = flujo de datos; doble punta = intercambio en ambos sentidos.
- En el prototipo los almacenes viven en memoria y se persisten completos en
  `localStorage` (clave `domitacos-demo-v2`); `D6` representa ese estado local.

**Casos de uso (UML)**

- Monigote = actor; elipse = caso de uso; rectángulo = frontera del sistema.
- Línea continua = asociación actor–caso de uso.
- `«include»` (flecha discontinua) = comportamiento obligatorio dentro del caso base.
- `«extend»` (flecha discontinua) = comportamiento opcional que amplía al caso base.
- El prototipo no tiene autenticación: el rol se cambia con el selector «Ver como».

## Procesos del DFD nivel 1

1. **Gestionar catálogo y menú** — el administrador crea, edita y oculta productos (`D1`).
2. **Gestionar carrito y checkout** — el cliente arma el pedido, elige mesa o dirección (`D3`).
3. **Registrar pedido y pago** — confirma el pedido (cliente o comanda de mesa del mesero), calcula envío y guarda cliente y pedido (`D2`, `D4`).
4. **Preparar pedido (cocina)** — comandas por estado: pendiente → en preparación → listo (`D2`).
5. **Gestionar entrega a domicilio** — pedidos listos, ruta en Google Maps y estados de entrega (`D2`, `D4`).
6. **Administrar operación y reportes** — pedidos, ventas, equipo y exportación CSV (`D2`, `D5`).
7. **Servir mesa y liberar mesa (mesero)** — lee las comandas listas, las marca servidas y deja la mesa disponible para un nuevo pedido (`D2`).

## Flujo de mesa (mesero)

1. El mesero toma la comanda desde la mesa; entra a cocina con número de mesa.
2. Cocina la marca `preparando → lista` y no la sirve.
3. El mesero sirve la comanda y la marca `entregada`.
4. Solo cuando todas las comandas de la mesa están servidas, el mesero libera la mesa.
5. Una segunda ronda se registra como una comanda nueva para no mezclar tiempos de cocina.

## Regenerar

```bash
node diagramas/build.mjs   # .drawio, .svg, .png links e index.html
node diagramas/png.mjs     # solo los .png (usa Chrome/Edge headless)
```

El diseño de cada diagrama vive en `build.mjs` (nodos, coordenadas y flujos);
los enlaces de diagrams.net se recalculan en cada ejecución.

El **diagrama de clases** (`Diagrama-clases.*`) se genera en la sección
*Diagrama 4* de `build.mjs` y se documenta en `Diagrama-clases.md`, incluida la
tabla de trazabilidad con los 30 casos de uso.
