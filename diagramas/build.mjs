/**
 * Genera los diagramas de DomiTacos como:
 *  - .drawio  -> editable en https://app.diagrams.net
 *  - .svg     -> vista previa vectorial
 *  - enlaces.md -> enlaces que abren cada diagrama en app.diagrams.net
 *
 * Ejecutar:  node diagramas/build.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = dirname(fileURLToPath(import.meta.url));
const FONT = "Segoe UI, Helvetica, Arial, sans-serif";

const COLORS = {
  bg: "#FFFBF5",
  entityFill: "#FFEDD5",
  entityStroke: "#9A3412",
  procFill: "#FFDDC2",
  procStroke: "#C2410C",
  storeFill: "#F3EFE9",
  storeStroke: "#78716C",
  ucFill: "#FFF1D6",
  ucStroke: "#C2410C",
  actor: "#44403C",
  line: "#57534E",
  text: "#292524",
  muted: "#78716C",
  noteFill: "#FEF9E7",
  noteStroke: "#D97706",
};

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */
const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const drawioLabel = (s) => esc(s).replace(/\n/g, "&lt;br&gt;");

const round = (n) => Math.round(n * 10) / 10;

function center(n) {
  return [n.x + n.w / 2, n.y + n.h / 2];
}

/** Punto del borde del nodo en dirección al punto (tx,ty). */
function anchor(n, tx, ty) {
  const [cx, cy] = center(n);
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return [cx, cy];
  if (n.kind === "usecase" || n.kind === "process" && n.ellipse) {
    const t = 1 / Math.sqrt((dx * dx) / (n.w / 2) ** 2 + (dy * dy) / (n.h / 2) ** 2);
    return [cx + dx * t, cy + dy * t];
  }
  const sx = dx !== 0 ? n.w / 2 / Math.abs(dx) : Infinity;
  const sy = dy !== 0 ? n.h / 2 / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return [cx + dx * s, cy + dy * s];
}

/** Ruta completa de una arista (incluye waypoints). */
function edgePoints(edge, byId) {
  const from = byId[edge.from];
  const to = byId[edge.to];
  const pts = [];
  const wps = edge.points ?? [];
  const target = wps.length ? wps[0] : center(to);
  pts.push(anchor(from, target[0], target[1]));
  for (const p of wps) pts.push(p);
  const back = wps.length ? wps[wps.length - 1] : center(from);
  pts.push(anchor(to, back[0], back[1]));
  return pts;
}

function routeActorAssociations(diagram) {
  const byId = Object.fromEntries(diagram.nodes.map((n) => [n.id, n]));
  for (const e of diagram.edges) {
    if (e.type !== "assoc" || e.points) continue;
    const a = byId[e.from];
    const t = byId[e.to];
    if (!a || !t || a.kind !== "actor") continue;
    const ax = a.x + a.w / 2;
    const ay = a.y + a.h / 2;
    const left = ax < t.x + t.w / 2;
    const trunkX = left ? 330 : 1700;
    e.points = [
      [trunkX, ay],
      [trunkX, t.y + t.h / 2],
    ];
  }
}

function polylineMidpoint(pts) {
  let total = 0;
  const segs = [];
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    segs.push(d);
    total += d;
  }
  let acc = 0;
  for (let i = 0; i < segs.length; i++) {
    if (acc + segs[i] >= total / 2) {
      const t = (total / 2 - acc) / segs[i];
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
      ];
    }
    acc += segs[i];
  }
  return pts[pts.length - 1];
}

/* ------------------------------------------------------------------ */
/* SVG                                                                 */
/* ------------------------------------------------------------------ */
function svgText(cx, cy, label, { size = 13, weight = 400, color = COLORS.text, anchorX = "middle" } = {}) {
  const lines = String(label).split("\n");
  const lh = size * 1.28;
  const start = cy - ((lines.length - 1) * lh) / 2;
  return lines
    .map(
      (line, i) =>
        `<text x="${round(cx)}" y="${round(start + i * lh)}" text-anchor="${anchorX}" dominant-baseline="middle" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(line)}</text>`,
    )
    .join("");
}

function drawActorSvg(n) {
  const cx = n.x + n.w / 2;
  const top = n.y;
  const r = 9;
  const headY = top + r + 2;
  const bodyTop = headY + r + 2;
  const bodyBottom = top + n.h - 20;
  const armY = bodyTop + 12;
  const half = 15;
  const legY = top + n.h - 2;
  return `
  <g stroke="${COLORS.actor}" stroke-width="1.7" fill="none" stroke-linecap="round">
    <circle cx="${round(cx)}" cy="${round(headY)}" r="${r}" fill="${COLORS.bg}"/>
    <line x1="${round(cx)}" y1="${round(bodyTop)}" x2="${round(cx)}" y2="${round(bodyBottom)}"/>
    <line x1="${round(cx - half)}" y1="${round(armY)}" x2="${round(cx + half)}" y2="${round(armY)}"/>
    <line x1="${round(cx)}" y1="${round(bodyBottom)}" x2="${round(cx - 12)}" y2="${round(legY)}"/>
    <line x1="${round(cx)}" y1="${round(bodyBottom)}" x2="${round(cx + 12)}" y2="${round(legY)}"/>
  </g>
  ${svgText(cx, top + n.h + 16, n.label, { size: 13, weight: 700 })}`;
}

function drawStoreSvg(n) {
  const divider = n.x + 58;
  return `
  <g>
    <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" fill="${COLORS.storeFill}" stroke="${COLORS.storeStroke}" stroke-width="1.5"/>
    <line x1="${divider}" y1="${n.y}" x2="${divider}" y2="${n.y + n.h}" stroke="${COLORS.storeStroke}" stroke-width="1.5"/>
    ${svgText(n.x + 29, n.y + n.h / 2, n.code, { size: 13, weight: 700 })}
    ${svgText(divider + (n.x + n.w - divider) / 2, n.y + n.h / 2, n.label, { size: 12.5, weight: 600 })}
  </g>`;
}

function drawNoteSvg(n) {
  const fold = 14;
  const x = n.x, y = n.y, w = n.w, h = n.h;
  return `
  <g>
    <path d="M${x},${y} H${x + w - fold} L${x + w},${y + fold} V${y + h} H${x} Z"
      fill="${COLORS.noteFill}" stroke="${COLORS.noteStroke}" stroke-width="1.3"/>
    <path d="M${x + w - fold},${y} V${y + fold} H${x + w}" fill="none" stroke="${COLORS.noteStroke}" stroke-width="1.1"/>
    ${String(n.label)
      .split("\n")
      .map(
        (line, i) =>
          `<text x="${x + 12}" y="${y + 24 + i * 16}" font-family="${FONT}" font-size="11.5" fill="#78350F">${esc(line)}</text>`,
      )
      .join("")}
  </g>`;
}

function svgNode(n) {
  switch (n.kind) {
    case "actor":
      return drawActorSvg(n);
    case "store":
      return drawStoreSvg(n);
    case "note":
      return drawNoteSvg(n);
    case "usecase":
      return `
  <g>
    <ellipse cx="${n.x + n.w / 2}" cy="${n.y + n.h / 2}" rx="${n.w / 2}" ry="${n.h / 2}"
      fill="${COLORS.ucFill}" stroke="${COLORS.ucStroke}" stroke-width="1.5"/>
    ${svgText(n.x + n.w / 2, n.y + n.h / 2, n.label, { size: 13, weight: 600 })}
  </g>`;
    case "boundary":
      return `
  <g>
    <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="6" fill="none"
      stroke="${COLORS.muted}" stroke-width="1.4" stroke-dasharray="0"/>
    ${svgText(n.x + 16, n.y + 26, n.label, { size: 13, weight: 700, color: COLORS.muted, anchorX: "start" })}
  </g>`;
    case "process":
      return `
  <g>
    <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="14" ry="14"
      fill="${COLORS.procFill}" stroke="${COLORS.procStroke}" stroke-width="1.8"/>
    ${svgText(n.x + n.w / 2, n.y + n.h / 2, n.label, { size: 13, weight: 600 })}
  </g>`;
    default: // entity
      return `
  <g>
    <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" fill="${COLORS.entityFill}"
      stroke="${COLORS.entityStroke}" stroke-width="1.7"/>
    ${svgText(n.x + n.w / 2, n.y + n.h / 2, n.label, { size: 13.5, weight: 700 })}
  </g>`;
  }
}

function labelBox(x, y, label, size) {
  const lines = String(label).split("\n");
  const w = Math.max(...lines.map((l) => l.length)) * size * 0.55 + 12;
  const h = lines.length * size * 1.28 + 6;
  return `<rect x="${round(x - w / 2)}" y="${round(y - h / 2)}" width="${round(w)}" height="${round(h)}" rx="4" fill="${COLORS.bg}" fill-opacity="0.92" stroke="none"/>`;
}

function svgEdge(edge, byId) {
  const pts = edgePoints(edge, byId);
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${round(p[0])},${round(p[1])}`).join(" ");
  const dashed = edge.type === "include" || edge.type === "extend" || edge.type === "dashed";
  const open = edge.type === "include" || edge.type === "extend";
  const start = edge.both ? (open ? "url(#arrowOpen)" : "url(#arrow)") : "";
  const end =
    edge.type === "assoc" || edge.type === "dashed-note"
      ? ""
      : open
        ? "url(#arrowOpen)"
        : "url(#arrow)";

  const mid = polylineMidpoint(pts);
  const lx = mid[0] + (edge.lx ?? 0);
  const ly = mid[1] + (edge.ly ?? 0);

  return `
  <g>
    <path d="${d}" fill="none" stroke="${COLORS.line}" stroke-width="1.5"
      ${dashed ? 'stroke-dasharray="6 5"' : ""}
      ${start ? `marker-start="${start}"` : ""} ${end ? `marker-end="${end}"` : ""}/>
    ${
      edge.label
        ? `${labelBox(lx, ly, edge.label, 12)}${svgText(lx, ly, edge.label, { size: 12, color: "#44403C" })}`
        : ""
    }
  </g>`;
}

function renderSvg(diagram) {
  const byId = Object.fromEntries(diagram.nodes.map((n) => [n.id, n]));
  const { w, h } = diagram.page;
  const nodes = diagram.nodes.map(svgNode).join("\n");
  const edges = diagram.edges.map((e) => svgEdge(e, byId)).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="9.2" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="${COLORS.line}"/>
    </marker>
    <marker id="arrowOpen" viewBox="0 0 14 14" refX="12" refY="7" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
      <path d="M1,1 L13,7 L1,13" fill="none" stroke="${COLORS.line}" stroke-width="1.5"/>
    </marker>
  </defs>
  <rect width="${w}" height="${h}" fill="${COLORS.bg}"/>
${edges}
${nodes}
</svg>
`;
}

/* ------------------------------------------------------------------ */
/* draw.io                                                             */
/* ------------------------------------------------------------------ */
function drawioStyle(n) {
  const base = "whiteSpace=wrap;html=1;";
  switch (n.kind) {
    case "actor":
      return `shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;html=1;fillColor=${COLORS.bg};strokeColor=${COLORS.actor};fontColor=${COLORS.text};fontSize=12;fontStyle=1;`;
    case "store":
      return `rounded=0;whiteSpace=wrap;html=1;fillColor=${COLORS.storeFill};strokeColor=${COLORS.storeStroke};strokeWidth=1.4;fontColor=${COLORS.text};fontSize=12.5;fontStyle=1;`;
    case "note":
      return `shape=note;${base}backgroundOutline=1;fillColor=${COLORS.noteFill};strokeColor=${COLORS.noteStroke};fontColor=#78350F;fontSize=11.5;align=left;spacingLeft=8;spacingTop=4;`;
    case "usecase":
      return `ellipse;${base}fillColor=${COLORS.ucFill};strokeColor=${COLORS.ucStroke};strokeWidth=1.5;fontColor=${COLORS.text};fontSize=12;fontStyle=1;`;
    case "boundary":
      return `rounded=1;arcSize=2;${base}fillColor=none;strokeColor=${COLORS.muted};strokeWidth=1.4;align=left;verticalAlign=top;spacingLeft=14;spacingTop=8;fontColor=${COLORS.muted};fontSize=13;fontStyle=1;`;
    case "process":
      return `rounded=1;arcSize=14;${base}fillColor=${COLORS.procFill};strokeColor=${COLORS.procStroke};strokeWidth=1.8;fontColor=${COLORS.text};fontSize=12.5;fontStyle=1;`;
    default:
      return `rounded=0;${base}fillColor=${COLORS.entityFill};strokeColor=${COLORS.entityStroke};strokeWidth=1.7;fontColor=${COLORS.text};fontSize=12.5;fontStyle=1;`;
  }
}

function drawioEdgeStyle(edge) {
  const parts = [
    "edgeStyle=none",
    "rounded=0",
    "html=1",
    "strokeColor=#57534E",
    "strokeWidth=1.5",
    "fontColor=#44403C",
    "fontSize=11",
    "labelBackgroundColor=#FFFBF5",
    "endFill=1",
  ];
  if (edge.type === "assoc" || edge.type === "dashed-note") {
    parts.push("endArrow=none");
  } else if (edge.type === "include" || edge.type === "extend") {
    parts.push("endArrow=open", "endFill=0", "dashed=1");
  } else {
    parts.push("endArrow=classic");
  }
  if (edge.both) parts.push("startArrow=classic", "startFill=1");
  if (edge.type === "dashed") parts.push("dashed=1");
  return parts.join(";") + ";";
}

function renderDrawio(diagram) {
  const cells = [];
  let i = 0;
  for (const n of diagram.nodes) {
    if (n.kind === "store") {
      // Recuadro del almacén + compartimento del código + nombre + separador
      cells.push(
        `        <mxCell id="${n.id}" value="" style="${drawioStyle(n)}" vertex="1" parent="1">\n          <mxGeometry x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" as="geometry" />\n        </mxCell>`,
        `        <mxCell id="${n.id}-div" value="" style="rounded=0;html=1;fillColor=${COLORS.storeStroke};strokeColor=none;" vertex="1" parent="1">\n          <mxGeometry x="${n.x + 58}" y="${n.y + 1}" width="1.4" height="${n.h - 2}" as="geometry" />\n        </mxCell>`,
        `        <mxCell id="${n.id}-code" value="${drawioLabel(n.code)}" style="text;html=1;align=center;verticalAlign=middle;strokeColor=none;fillColor=none;fontSize=13;fontStyle=1;fontColor=${COLORS.text};" vertex="1" parent="1">\n          <mxGeometry x="${n.x + 2}" y="${n.y}" width="54" height="${n.h}" as="geometry" />\n        </mxCell>`,
        `        <mxCell id="${n.id}-name" value="${drawioLabel(n.label)}" style="text;html=1;align=center;verticalAlign=middle;strokeColor=none;fillColor=none;fontSize=12.5;fontStyle=0;fontColor=${COLORS.text};" vertex="1" parent="1">\n          <mxGeometry x="${n.x + 60}" y="${n.y}" width="${n.w - 60}" height="${n.h}" as="geometry" />\n        </mxCell>`,
      );
      continue;
    }
    const id = n.id;
    cells.push(
      `        <mxCell id="${id}" value="${drawioLabel(n.label)}" style="${drawioStyle(n)}" vertex="1" parent="1">\n          <mxGeometry x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" as="geometry" />\n        </mxCell>`,
    );
  }
  for (const e of diagram.edges) {
    const id = `e${++i}`;
    const geo = e.points?.length
      ? `\n            <Array as="points">\n${e.points
          .map((p) => `              <mxPoint x="${p[0]}" y="${p[1]}" />`)
          .join("\n")}\n            </Array>`
      : "";
    const offset =
      e.lx || e.ly
        ? `\n            <mxPoint x="${e.lx ?? 0}" y="${e.ly ?? 0}" as="offset" />`
        : "";
    cells.push(
      `        <mxCell id="${id}" value="${drawioLabel(e.label ?? "")}" style="${drawioEdgeStyle(e)}" edge="1" parent="1" source="${e.from}" target="${e.to}">\n          <mxGeometry relative="1" as="geometry">${geo}${offset}\n          </mxGeometry>\n        </mxCell>`,
    );
  }
  return `<mxfile host="app.diagrams.net" agent="DomiTacos diagram builder" version="24.7.17">
  <diagram id="${diagram.id}" name="${esc(diagram.name)}">
    <mxGraphModel dx="1400" dy="900" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="${diagram.page.w}" pageHeight="${diagram.page.h}" math="0" shadow="0">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />
${cells.join("\n")}
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
`;
}

function drawioLink(xml) {
  // draw.io espera base64 estándar (con +, / y =) detrás de #R
  const b64 = deflateRawSync(Buffer.from(xml, "utf8")).toString("base64");
  return "https://app.diagrams.net/#R" + b64;
}

/* ------------------------------------------------------------------ */
/* Diagrama 1: DFD de contexto (nivel 0)                               */
/* ------------------------------------------------------------------ */
const dfdContexto = {
  id: "dfd-contexto",
  name: "DFD - Contexto (nivel 0)",
  file: "DFD-0-contexto",
  page: { w: 1620, h: 980 },
  nodes: [
    {
      id: "p0",
      kind: "process",
      x: 610,
      y: 420,
      w: 390,
      h: 190,
      label: "0\nSistema DomiTacos\n\nPedidos en mesa y a domicilio",
    },
    { id: "cliente", kind: "entity", x: 70, y: 190, w: 200, h: 100, label: "Cliente\n(mesa / domicilio)" },
    { id: "mesero", kind: "entity", x: 70, y: 470, w: 200, h: 100, label: "Mesero" },
    { id: "admin", kind: "entity", x: 70, y: 760, w: 200, h: 100, label: "Administrador" },
    { id: "super", kind: "entity", x: 665, y: 70, w: 280, h: 90, label: "Superadministrador" },
    { id: "taquero", kind: "entity", x: 1350, y: 170, w: 200, h: 100, label: "Taquero / Cocina" },
    { id: "domi", kind: "entity", x: 1350, y: 470, w: 200, h: 100, label: "Domiciliario" },
    { id: "maps", kind: "entity", x: 1350, y: 790, w: 200, h: 90, label: "Google Maps\n(rutas externas)" },
  ],
  edges: [
    {
      from: "cliente",
      to: "p0",
      both: true,
      label: "pedido, pago y datos de mesa/entrega\n⇄ menú, total y seguimiento",
      ly: -34,
    },
    {
      from: "mesero",
      to: "p0",
      both: true,
      label: "comandas de mesa y servicio\n⇄ comandas listas y mesas",
      ly: -34,
    },
    {
      from: "taquero",
      to: "p0",
      both: true,
      label: "comandas y estados\n⇄ prioridades de cocina",
      ly: -34,
    },
    {
      from: "domi",
      to: "p0",
      both: true,
      label: "aceptación y entrega\n⇄ pedidos listos y dirección",
      ly: -40,
    },
    {
      from: "admin",
      to: "p0",
      both: true,
      label: "productos, menú y equipo\n⇄ pedidos, ventas y reportes",
      ly: -40,
    },
    {
      from: "super",
      to: "p0",
      both: true,
      label: "consulta de indicadores ⇄ KPIs y proyección",
      ly: -22,
    },
    { from: "p0", to: "maps", label: "dirección de entrega", ly: -20 },
  ],
};

/* ------------------------------------------------------------------ */
/* Diagrama 2: DFD nivel 1                                             */
/* ------------------------------------------------------------------ */
const dfdNivel1 = {
  id: "dfd-nivel-1",
  name: "DFD - Nivel 1",
  file: "DFD-1-nivel-1",
  page: { w: 1900, h: 1240 },
  nodes: [
    { id: "cliente", kind: "entity", x: 60, y: 300, w: 180, h: 90, label: "Cliente" },
    { id: "admin", kind: "entity", x: 60, y: 760, w: 180, h: 90, label: "Administrador" },
    { id: "mesero", kind: "entity", x: 60, y: 620, w: 180, h: 90, label: "Mesero" },
    { id: "super", kind: "entity", x: 1650, y: 890, w: 190, h: 90, label: "Superadministrador" },
    { id: "taquero", kind: "entity", x: 1650, y: 300, w: 190, h: 90, label: "Taquero / Cocina" },
    { id: "domi", kind: "entity", x: 1650, y: 560, w: 190, h: 90, label: "Domiciliario" },
    { id: "maps", kind: "entity", x: 1650, y: 760, w: 190, h: 80, label: "Google Maps" },

    { id: "p1", kind: "process", x: 330, y: 90, w: 220, h: 100, label: "1.0\nGestionar catálogo\ny menú" },
    { id: "p2", kind: "process", x: 330, y: 340, w: 220, h: 100, label: "2.0\nGestionar carrito\ny checkout" },
    { id: "p3", kind: "process", x: 330, y: 590, w: 220, h: 100, label: "3.0\nRegistrar pedido\ny pago" },
    { id: "p4", kind: "process", x: 1160, y: 295, w: 220, h: 100, label: "4.0\nPreparar pedido\n(cocina)" },
    { id: "p5", kind: "process", x: 1160, y: 555, w: 220, h: 100, label: "5.0\nGestionar entrega\na domicilio" },
    { id: "p6", kind: "process", x: 1160, y: 885, w: 220, h: 100, label: "6.0\nAdministrar operación\ny reportes" },
    { id: "p7", kind: "process", x: 1160, y: 1080, w: 220, h: 100, label: "7.0\nServir mesa y\nliberar mesa" },

    { id: "d1", kind: "store", code: "D1", x: 700, y: 105, w: 230, h: 70, label: "Productos" },
    { id: "d3", kind: "store", code: "D3", x: 700, y: 355, w: 230, h: 70, label: "Carrito" },
    { id: "d2", kind: "store", code: "D2", x: 700, y: 605, w: 230, h: 70, label: "Pedidos" },
    { id: "d4", kind: "store", code: "D4", x: 700, y: 770, w: 230, h: 70, label: "Clientes" },
    { id: "d5", kind: "store", code: "D5", x: 700, y: 900, w: 230, h: 70, label: "Equipo" },
    {
      id: "d6",
      kind: "store",
      code: "D6",
      x: 330,
      y: 1080,
      w: 300,
      h: 80,
      label: "Estado local\n(localStorage)",
    },
  ],
  edges: [
    { from: "cliente", to: "p2", both: true, label: "productos y cantidades\n⇄ resumen, envío y total", lx: -40, ly: 58 },
    { from: "d1", to: "p2", label: "productos disponibles\ny precios", lx: 34, ly: -22 },
    { from: "p2", to: "d3", both: true, label: "carrito actualizado", ly: -16 },
    { from: "p2", to: "p3", label: "carrito confirmado, mesa\no dirección y pago", lx: 96, ly: 34 },
    { from: "p3", to: "d2", label: "nuevo pedido:\ncódigo, ítems, total", ly: -26 },
    { from: "p3", to: "d4", label: "datos del cliente", lx: 30, ly: 8 },
    { from: "p4", to: "d2", both: true, label: "comandas ⇄ estado\n(pendiente, listo)", lx: -14, ly: 30 },
    { from: "taquero", to: "p4", both: true, label: "comandas en pantalla\n⇄ cambio de estado", ly: -28 },
    { from: "d2", to: "p5", both: true, label: "listos para recoger\n⇄ entregado", lx: 4, ly: 30 },
    { from: "domi", to: "p5", both: true, label: "acepta y entrega\n⇄ dirección y datos", ly: -34 },
    { from: "d4", to: "p5", label: "dirección y\nteléfono", lx: 20, ly: -18 },
    { from: "p5", to: "maps", label: "abrir ruta", lx: -26, ly: -16 },
    {
      from: "d2",
      to: "cliente",
      label: "seguimiento del pedido\ny ETA",
      points: [[600, 480], [160, 480]],
      lx: 96,
      ly: -20,
    },
    {
      from: "admin",
      to: "p1",
      both: true,
      label: "producto, precio,\ndisponibilidad",
      lx: -26,
      ly: 44,
    },
    { from: "p1", to: "d1", label: "catálogo actualizado", lx: 0, ly: -20 },
    {
      from: "admin",
      to: "p6",
      both: true,
      label: "consultas ⇄ ventas, equipo,\nreportes y CSV",
      points: [[150, 1035], [1270, 1035]],
      lx: 0,
      ly: -22,
    },
    { from: "d2", to: "p6", label: "historial de pedidos", lx: 34, ly: -20 },
    { from: "d5", to: "p6", both: true, label: "equipo y turnos", ly: -18 },
    { from: "p6", to: "super", label: "KPIs y\nproyección", ly: -26 },
    { from: "p3", to: "d6", both: true, label: "guarda y recupera\nel estado (JSON)", lx: 74 },
    {
      from: "mesero",
      to: "p3",
      both: true,
      label: "comanda de mesa\ny pago ⇄ código y total",
      points: [[240, 700], [300, 700], [300, 640]],
      lx: 40,
      ly: 40,
    },
    {
      from: "mesero",
      to: "p7",
      both: true,
      label: "comandas listas\n⇄ servir y liberar mesa",
      points: [[30, 665], [30, 1195], [1110, 1195]],
      ly: -14,
    },
    {
      from: "p7",
      to: "d2",
      both: true,
      label: "comandas listas\n⇄ servidas en mesa",
      points: [[1430, 1130], [1430, 700]],
      lx: 30,
      ly: 30,
    },
  ],
};

/* ------------------------------------------------------------------ */
/* Diagrama 3: Casos de uso                                            */
/* ------------------------------------------------------------------ */
const casosUso = {
  id: "casos-uso",
  name: "Casos de uso",
  file: "Casos-de-uso",
  page: { w: 2000, h: 1860 },
  nodes: [
    {
      id: "sys",
      kind: "boundary",
      x: 400,
      y: 60,
      w: 1250,
      h: 1740,
      label: "DomiTacos — gestión de pedidos en mesa y a domicilio",
    },

    { id: "cliente", kind: "actor", x: 140, y: 380, w: 56, h: 70, label: "Cliente" },
    { id: "mesero", kind: "actor", x: 140, y: 900, w: 56, h: 70, label: "Mesero" },
    { id: "taquero", kind: "actor", x: 1830, y: 180, w: 56, h: 70, label: "Taquero" },
    { id: "domi", kind: "actor", x: 1830, y: 610, w: 56, h: 70, label: "Domiciliario" },
    { id: "admin", kind: "actor", x: 1830, y: 1120, w: 56, h: 70, label: "Administrador" },
    { id: "super", kind: "actor", x: 140, y: 1440, w: 56, h: 70, label: "Superadministrador" },

    { id: "ucMenu", kind: "usecase", x: 470, y: 105, w: 280, h: 70, label: "Ver menú y filtrar\nproductos" },
    { id: "ucDetalle", kind: "usecase", x: 470, y: 215, w: 280, h: 70, label: "Consultar detalle\ndel producto" },
    { id: "ucCarrito", kind: "usecase", x: 470, y: 325, w: 280, h: 70, label: "Gestionar carrito" },
    { id: "ucSeguir", kind: "usecase", x: 470, y: 435, w: 280, h: 70, label: "Seguir estado\ndel pedido" },
    { id: "ucRepetir", kind: "usecase", x: 470, y: 545, w: 280, h: 70, label: "Repetir pedido\nanterior" },
    { id: "ucDomicilio", kind: "usecase", x: 470, y: 665, w: 280, h: 70, label: "Pedir a domicilio" },
    { id: "ucMesa", kind: "usecase", x: 470, y: 785, w: 280, h: 70, label: "Pedir en mesa" },

    { id: "ucComandaMesa", kind: "usecase", x: 470, y: 890, w: 280, h: 70, label: "Tomar comanda\nde mesa" },
    { id: "ucRonda", kind: "usecase", x: 470, y: 1000, w: 280, h: 70, label: "Agregar ronda\na la mesa" },
    { id: "ucServirMesa", kind: "usecase", x: 470, y: 1110, w: 280, h: 70, label: "Servir comanda\nen la mesa" },
    { id: "ucLiberarMesa", kind: "usecase", x: 470, y: 1220, w: 280, h: 70, label: "Liberar mesa" },

    { id: "ucPago", kind: "usecase", x: 830, y: 960, w: 280, h: 70, label: "Realizar pago\n(efectivo o tarjeta)" },
    { id: "ucDireccion", kind: "usecase", x: 830, y: 665, w: 280, h: 70, label: "Registrar dirección\nde entrega" },
    { id: "ucMesaElegir", kind: "usecase", x: 830, y: 785, w: 280, h: 70, label: "Elegir mesa y zona" },
    { id: "ucMapaCliente", kind: "usecase", x: 830, y: 545, w: 280, h: 70, label: "Ver ruta en el mapa" },

    { id: "ucComandas", kind: "usecase", x: 1270, y: 95, w: 280, h: 70, label: "Ver comandas\npor estado" },
    { id: "ucCambiar", kind: "usecase", x: 1270, y: 205, w: 280, h: 70, label: "Cambiar estado del pedido" },
    { id: "ucImprimir", kind: "usecase", x: 1270, y: 315, w: 280, h: 70, label: "Imprimir comanda" },
    { id: "ucDisponibles", kind: "usecase", x: 1270, y: 440, w: 280, h: 70, label: "Ver pedidos\ndisponibles" },
    { id: "ucAceptar", kind: "usecase", x: 1270, y: 550, w: 280, h: 70, label: "Aceptar pedido" },
    { id: "ucEntrega", kind: "usecase", x: 1270, y: 660, w: 280, h: 70, label: "Actualizar estado\nde entrega" },
    { id: "ucRuta", kind: "usecase", x: 1270, y: 780, w: 280, h: 70, label: "Consultar ruta\nen el mapa" },

    { id: "ucProductos", kind: "usecase", x: 1270, y: 960, w: 280, h: 70, label: "Gestionar menú\ny productos" },
    { id: "ucEquipo", kind: "usecase", x: 1270, y: 1070, w: 280, h: 70, label: "Gestionar equipo\ny turnos" },
    { id: "ucVentas", kind: "usecase", x: 1270, y: 1180, w: 280, h: 70, label: "Consultar pedidos\ny ventas" },
    { id: "ucReportes", kind: "usecase", x: 1270, y: 1290, w: 280, h: 70, label: "Ver reportes\nde ventas" },
    { id: "ucCsv", kind: "usecase", x: 930, y: 1390, w: 260, h: 70, label: "Exportar reporte\nCSV" },

    { id: "ucImpacto", kind: "usecase", x: 470, y: 1330, w: 280, h: 70, label: "Ver impacto\ndel negocio" },
    { id: "ucEjecutivo", kind: "usecase", x: 470, y: 1440, w: 280, h: 70, label: "Consultar reporte\nejecutivo" },
    { id: "ucExpansion", kind: "usecase", x: 470, y: 1550, w: 280, h: 70, label: "Proyectar\nexpansión" },

    {
      id: "nota",
      kind: "note",
      x: 430,
      y: 1660,
      w: 360,
      h: 120,
      label: "Prototipo sin autenticación:\nel rol se cambia con el selector\n«Ver como». Los datos viven en\nlocalStorage, no en un servidor.",
    },
  ],
  edges: [
    { from: "cliente", to: "ucMenu", type: "assoc" },
    { from: "cliente", to: "ucCarrito", type: "assoc" },
    { from: "cliente", to: "ucSeguir", type: "assoc" },
    { from: "cliente", to: "ucRepetir", type: "assoc" },
    { from: "cliente", to: "ucDomicilio", type: "assoc" },
    { from: "cliente", to: "ucMesa", type: "assoc" },

    { from: "mesero", to: "ucComandaMesa", type: "assoc" },
    { from: "mesero", to: "ucServirMesa", type: "assoc" },
    { from: "mesero", to: "ucLiberarMesa", type: "assoc" },

    { from: "ucDetalle", to: "ucMenu", type: "extend", label: "«extend»", lx: 46 },
    { from: "ucMapaCliente", to: "ucSeguir", type: "extend", label: "«extend»", lx: -44, ly: -6 },
    { from: "ucDomicilio", to: "ucDireccion", type: "include", label: "«include»" },
    { from: "ucMesa", to: "ucMesaElegir", type: "include", label: "«include»" },
    { from: "ucDomicilio", to: "ucPago", type: "include", label: "«include»", lx: -26, ly: 26 },
    { from: "ucMesa", to: "ucPago", type: "include", label: "«include»", lx: 42, ly: 6 },
    { from: "ucRonda", to: "ucComandaMesa", type: "extend", label: "«extend»", lx: 50 },

    { from: "taquero", to: "ucComandas", type: "assoc" },
    { from: "taquero", to: "ucCambiar", type: "assoc" },
    { from: "taquero", to: "ucImprimir", type: "assoc" },

    { from: "domi", to: "ucDisponibles", type: "assoc" },
    { from: "domi", to: "ucAceptar", type: "assoc" },
    { from: "domi", to: "ucEntrega", type: "assoc" },
    { from: "domi", to: "ucRuta", type: "assoc" },
    { from: "ucRuta", to: "ucEntrega", type: "extend", label: "«extend»", lx: 48 },

    { from: "admin", to: "ucProductos", type: "assoc" },
    { from: "admin", to: "ucEquipo", type: "assoc" },
    { from: "admin", to: "ucVentas", type: "assoc" },
    { from: "admin", to: "ucReportes", type: "assoc" },
    { from: "ucCsv", to: "ucReportes", type: "extend", label: "«extend»", ly: 16 },

    { from: "super", to: "ucImpacto", type: "assoc" },
    { from: "super", to: "ucEjecutivo", type: "assoc" },
    { from: "super", to: "ucExpansion", type: "assoc" },
  ],
};

/* ------------------------------------------------------------------ */
/* Salida                                                              */
/* ------------------------------------------------------------------ */
mkdirSync(OUT, { recursive: true });
const links = [];
for (const diagram of [dfdContexto, dfdNivel1, casosUso]) {
  routeActorAssociations(diagram);
  const xml = renderDrawio(diagram);
  const svg = renderSvg(diagram);
  writeFileSync(join(OUT, `${diagram.file}.drawio`), xml, "utf8");
  writeFileSync(join(OUT, `${diagram.file}.svg`), svg, "utf8");
  links.push({
    name: diagram.name,
    file: `${diagram.file}.drawio`,
    png: `${diagram.file}.png`,
    svg: `${diagram.file}.svg`,
    notes:
      diagram.id === "dfd-contexto"
        ? "Nivel 0: el sistema como una sola caja frente a sus entidades externas."
        : diagram.id === "dfd-nivel-1"
          ? `${diagram.nodes.filter((n) => n.kind === "process").length} procesos, ${diagram.nodes.filter((n) => n.kind === "store").length} almacenes de datos y los flujos entre roles.`
          : `${diagram.nodes.filter((n) => n.kind === "actor").length} actores, ${diagram.nodes.filter((n) => n.kind === "usecase").length} casos de uso y relaciones «include» / «extend».`,
    url: drawioLink(xml),
  });
  console.log(`ok ${diagram.file}.drawio / .svg`);
}

const md = `# Abrir en app.diagrams.net

Haz clic en un enlace para abrir el diagrama directamente en el editor
(también puedes abrir el archivo \`.drawio\` con **File → Open From → Device**).

${links.map((l) => `## ${l.name}\n\n[${l.name} — abrir en app.diagrams.net](${l.url})\n\nArchivo local: \`diagramas/${l.file}\`\n`).join("\n")}
`;
writeFileSync(join(OUT, "enlaces.md"), md, "utf8");

const sections = links
  .map(
    (l) => `  <section>
    <div class="head">
      <div>
        <h2>${l.name}</h2>
        <div class="meta">${l.notes}</div>
      </div>
      <div class="actions">
        <a class="btn primary" href="${l.url}" target="_blank" rel="noreferrer">Abrir en app.diagrams.net</a>
        <a class="btn ghost" href="${l.file}">Descargar .drawio</a>
      </div>
    </div>
    <a class="preview" href="${l.png}" target="_blank"><img src="${l.png}" alt="${l.name}" loading="lazy" /></a>
  </section>`,
  )
  .join("\n");

const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Diagramas DomiTacos</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #FBF3E7; color: #292524; font-family: "Segoe UI", Helvetica, Arial, sans-serif; }
  header { padding: 40px 32px 16px; max-width: 1180px; margin: 0 auto; }
  h1 { margin: 0 0 6px; font-size: 30px; letter-spacing: -0.4px; }
  p.lead { margin: 0; color: #57534E; max-width: 72ch; line-height: 1.5; }
  main { max-width: 1180px; margin: 0 auto; padding: 24px 32px 48px; display: grid; gap: 28px; }
  section { background: #fff; border: 1px solid #E7DED0; border-radius: 14px; overflow: hidden; box-shadow: 0 1px 2px rgba(41,37,36,.04); }
  .head { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid #F0E7DA; }
  h2 { margin: 0; font-size: 17px; }
  .meta { color: #78716C; font-size: 13px; margin-top: 3px; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  a.btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 9px; font-size: 13px; font-weight: 600; text-decoration: none; border: 1px solid #C2410C; }
  a.btn.primary { background: #C2410C; color: #fff; }
  a.btn.ghost { background: #fff; color: #9A3412; }
  a.btn:hover { filter: brightness(.96); }
  .preview { display: block; background: #FFFBF5; }
  .preview img { display: block; width: 100%; height: auto; }
  footer { max-width: 1180px; margin: 0 auto; padding: 0 32px 48px; color: #78716C; font-size: 13px; line-height: 1.6; }
  code { background: #F1E8DA; padding: 1px 5px; border-radius: 4px; font-size: 12px; }
</style>
</head>
<body>
<header>
  <h1>Diagramas de DomiTacos</h1>
  <p class="lead">Flujo de datos (contexto y nivel 1) y casos de uso del prototipo. Los botones abren el diagrama editable en app.diagrams.net; los archivos <code>.drawio</code> también se abren con <em>File → Open From → Device</em>.</p>
</header>
<main>
${sections}
</main>
<footer>
  Generado con <code>node diagramas/build.mjs</code>. Archivos editables, SVG y PNG en la carpeta <code>diagramas/</code>.
</footer>
</body>
</html>
`;
writeFileSync(join(OUT, "index.html"), html, "utf8");
console.log("ok index.html / enlaces.md");

