import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bike,
  CalendarDays,
  Check,
  ChefHat,
  ChevronDown,
  Clock3,
  Crown,
  Download,
  Info,
  Repeat2,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Target,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { Avatar, Brand, Modal, RoleSwitcher, useToast } from "../components/UI";
import { compactMoney, downloadFile, money, toCsv } from "../lib";

const months = ["Dic", "Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov"];
const beforeValues = [24.2, 25.1, 26.4, 27.2, 28.5, 27.8, 29.1, 30.4, 31.8, 33.2, 35.1, 38.4];
const afterValues = [null, null, null, null, null, null, null, 41.2, 48.6, 56.4, 63.8, 71.2];

const kpis = [
  {
    label: "Ventas mensuales",
    value: "$71,2M",
    before: "$38,4M",
    delta: "+85%",
    positive: true,
    icon: <Wallet size={19} />,
    tone: "red",
  },
  {
    label: "Pedidos mensuales",
    value: "2.164",
    before: "1.248",
    delta: "+73%",
    positive: true,
    icon: <ShoppingBag size={19} />,
    tone: "orange",
  },
  {
    label: "Ticket promedio",
    value: "$32.900",
    before: "$30.700",
    delta: "+7%",
    positive: true,
    icon: <Target size={19} />,
    tone: "green",
  },
  {
    label: "Tiempo de entrega",
    value: "28 min",
    before: "46 min",
    delta: "−39%",
    positive: true,
    icon: <Clock3 size={19} />,
    tone: "blue",
  },
] as const;

export default function SuperAdminApp() {
  const { notify } = useToast();
  const [period, setPeriod] = useState<"6m" | "12m">("6m");
  const [periodOpen, setPeriodOpen] = useState(false);
  const [projectionOpen, setProjectionOpen] = useState(false);

  const goHome = () => {
    setPeriod("6m");
    setPeriodOpen(false);
    setProjectionOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const downloadExecutiveReport = () => {
    const rows: Array<Array<string | number>> = [
      ["Reporte ejecutivo DomiTacos", new Date().toLocaleDateString("es-CO")],
      [],
      ["Métrica", "Antes de la app", "Después de la app", "Cambio"],
      ["Ventas mensuales", "$38.400.000", "$71.200.000", "+85%"],
      ["Pedidos mensuales", 1248, 2164, "+73%"],
      ["Ticket promedio", "$30.700", "$32.900", "+7%"],
      ["Tiempo de entrega", "46 min", "28 min", "-39%"],
      [],
      ["Canal", "Participación", "Pedidos mensuales"],
      ["En mesa", "38%", 822],
      ["A domicilio", "62%", 1342],
      [],
      ["Satisfacción", "4.9 / 5", "4.210 clientes activos"],
    ];
    downloadFile(
      `domitacos-reporte-ejecutivo-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(rows),
    );
    notify("Reporte ejecutivo descargado en CSV");
  };

  return (
    <div className="super-app">
      <header className="super-topbar">
        <div className="super-topbar__left">
          <button type="button" className="brand-button" onClick={goHome} aria-label="Ir al inicio">
            <Brand />
          </button>
          <span className="super-admin-pill">
            <Crown size={12} /> Superadministrador
          </span>
        </div>
        <div className="super-topbar__right">
          <span className="super-view-label">Vista general</span>
          <RoleSwitcher tone="light" />
          <div className="super-user">
            <Avatar name="Alejandra Ríos" size="sm" tone="dark" />
            <span>
              <strong>Alejandra Ríos</strong>
              <small>Dirección general</small>
            </span>
          </div>
        </div>
      </header>

      <main className="super-content">
        <div className="super-page-head">
          <div>
            <span className="eyebrow eyebrow--small">Impacto del negocio · 2026</span>
            <h1>El crecimiento, <em>en blanco y negro.</em></h1>
            <p>
              Compara cómo operaba DomiTacos antes de la app y qué está pasando hoy.
            </p>
          </div>
          <div className="period-selector">
            <button type="button" onClick={() => setPeriodOpen((value) => !value)}>
              <CalendarDays size={15} />
              {period === "6m" ? "Últimos 6 meses" : "Últimos 12 meses"}
              <ChevronDown size={14} />
            </button>
            {periodOpen && (
              <div className="period-menu">
                <button
                  type="button"
                  className={period === "6m" ? "is-active" : ""}
                  onClick={() => {
                    setPeriod("6m");
                    setPeriodOpen(false);
                  }}
                >
                  Últimos 6 meses
                  {period === "6m" && <Check size={13} />}
                </button>
                <button
                  type="button"
                  className={period === "12m" ? "is-active" : ""}
                  onClick={() => {
                    setPeriod("12m");
                    setPeriodOpen(false);
                  }}
                >
                  Últimos 12 meses
                  {period === "12m" && <Check size={13} />}
                </button>
              </div>
            )}
          </div>
        </div>

        <section className="super-hero">
          <div className="super-hero__glow" />
          <div className="super-hero__grid" />
          <div className="super-hero__copy">
            <span className="super-hero__eyebrow">
              <span className="live-dot" /> Resultados después de DomiTacos
            </span>
            <h2>
              Más pedidos. Mejor operación.
              <br />
              <em>El mismo sabor.</em>
            </h2>
            <p>
              La app conectó la cocina, el domicilio y al cliente. Hoy el negocio vende
              más, entrega mejor y decide con datos.
            </p>
            <button
              type="button"
              className="btn btn--cream"
              onClick={downloadExecutiveReport}
            >
              <Download size={16} />
              Descargar reporte
            </button>
          </div>
          <div className="super-hero__impact">
            <div className="super-hero__impact-main">
              <span>Crecimiento en ventas</span>
              <strong>+85<span>%</span></strong>
              <small>después de implementar la app</small>
            </div>
            <div className="super-hero__compare">
              <div>
                <span>Antes</span>
                <strong>$38,4M</strong>
                <i><span style={{ width: "42%" }} /></i>
              </div>
              <div>
                <span>Después</span>
                <strong>$71,2M</strong>
                <i><span style={{ width: "100%" }} /></i>
              </div>
            </div>
            <div className="super-hero__foot">
              <span><Users size={14} /> 4.210 clientes activos</span>
              <span><Star size={14} fill="currentColor" /> 4.9 de satisfacción</span>
            </div>
          </div>
        </section>

        <div className="super-kpi-grid">
          {kpis.map((kpi) => (
            <div className={`super-kpi super-kpi--${kpi.tone}`} key={kpi.label}>
              <div className="super-kpi__head">
                <span className="super-kpi__icon">{kpi.icon}</span>
                <span className={`trend ${kpi.positive ? "trend--positive" : "trend--negative"}`}>
                  <ArrowUpRight size={13} /> {kpi.delta}
                </span>
              </div>
              <span className="super-kpi__label">{kpi.label}</span>
              <strong>{kpi.value}</strong>
              <span className="super-kpi__before">
                Antes: <b>{kpi.before}</b>
              </span>
            </div>
          ))}
        </div>

        <div className="super-grid">
          <section className="panel super-chart-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Evolución</span>
                <h2>Ventas mes a mes</h2>
              </div>
              <div className="segmented">
                <button
                  type="button"
                  className={period === "6m" ? "is-active" : ""}
                  onClick={() => setPeriod("6m")}
                >
                  6 meses
                </button>
                <button
                  type="button"
                  className={period === "12m" ? "is-active" : ""}
                  onClick={() => setPeriod("12m")}
                >
                  12 meses
                </button>
              </div>
            </div>
            <div className="super-chart-summary">
              <div>
                <strong>$71,2M</strong>
                <span className="trend trend--positive">
                  <TrendingUp size={14} /> +85% vs. antes
                </span>
              </div>
              <span>
                <i className="legend-dot legend-dot--primary" /> Después de la app
                <i className="legend-dot legend-dot--muted" /> Antes
              </span>
            </div>
            <GrowthChart period={period} />
            <div className="super-chart-note">
              <Sparkles size={14} />
              <span>
                <strong>Julio 2026:</strong> lanzamiento de DomiTacos. El crecimiento
                sostenido comienza en ese punto.
              </span>
            </div>
          </section>

          <section className="panel effectiveness-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Operación</span>
                <h2>Efectividad</h2>
              </div>
              <span className="super-badge"><span className="live-dot" /> En vivo</span>
            </div>
            <div className="effectiveness-ring">
              <svg viewBox="0 0 140 140" aria-hidden="true">
                <circle cx="70" cy="70" r="55" fill="none" stroke="rgba(29,20,16,.08)" strokeWidth="12" />
                <circle
                  cx="70"
                  cy="70"
                  r="55"
                  fill="none"
                  stroke="#A63D32"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray="345.6"
                  strokeDashoffset={345.6 * (1 - 0.94)}
                  transform="rotate(-90 70 70)"
                />
              </svg>
              <div>
                <strong>94%</strong>
                <span>entregas a tiempo</span>
              </div>
            </div>
            <div className="effectiveness-list">
              <div>
                <span><Bike size={14} /> Entregas a tiempo</span>
                <strong>94%</strong>
              </div>
              <div>
                <span><Repeat2 size={14} /> Clientes que recompra</span>
                <strong>46%</strong>
              </div>
              <div>
                <span><Clock3 size={14} /> Tiempo promedio</span>
                <strong>28 min</strong>
              </div>
              <div>
                <span><ShoppingBag size={14} /> Pedidos cancelados</span>
                <strong>2,1%</strong>
              </div>
            </div>
            <div className="effectiveness-note">
              <ArrowUpRight size={14} />
              <span>La efectividad subió 21 puntos desde el lanzamiento.</span>
            </div>
          </section>
        </div>

        <div className="super-grid super-grid--bottom">
          <section className="panel comparison-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Antes y después</span>
                <h2>La diferencia en números</h2>
              </div>
              <span className="comparison-legend">
                <i className="legend-dot legend-dot--muted" /> Antes
                <i className="legend-dot legend-dot--primary" /> Después
              </span>
            </div>
            <div className="comparison-table">
              <div className="comparison-head">
                <span>Métrica</span>
                <span>Antes</span>
                <span>Después</span>
                <span>Cambio</span>
              </div>
              {[
                { label: "Ventas mensuales", before: "$38,4M", after: "$71,2M", delta: "+85%", pct: 85 },
                { label: "Pedidos mensuales", before: "1.248", after: "2.164", delta: "+73%", pct: 73 },
                { label: "Ticket promedio", before: "$30.700", after: "$32.900", delta: "+7%", pct: 7 },
                { label: "Tiempo de respuesta", before: "46 min", after: "28 min", delta: "−39%", pct: 39 },
              ].map((row) => (
                <div className="comparison-row" key={row.label}>
                  <span className="comparison-row__label">{row.label}</span>
                  <span>{row.before}</span>
                  <span>
                    <strong>{row.after}</strong>
                    <i className="comparison-bar"><span style={{ width: `${row.pct}%` }} /></i>
                  </span>
                  <span className={row.label === "Tiempo de respuesta" ? "comparison-down" : "comparison-up"}>
                    {row.delta}
                  </span>
                </div>
              ))}
            </div>
            <div className="comparison-foot">
              <Info size={14} />
              Datos demostrativos basados en los últimos 6 meses de operación.
            </div>
          </section>

          <section className="panel changes-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Lo que cambió</span>
                <h2>Resultados que se sienten</h2>
              </div>
            </div>
            <div className="changes-list">
              <div className="change-item">
                <span className="change-item__icon change-item__icon--red"><Store size={17} /></span>
                <div>
                  <strong>Más ventas, sin más mesas</strong>
                  <p>El canal propio de pedidos abrió una nueva fuente de ingresos.</p>
                </div>
              </div>
              <div className="change-item">
                <span className="change-item__icon change-item__icon--green"><ChefHat size={17} /></span>
                <div>
                  <strong>Una cocina más ordenada</strong>
                  <p>Los pedidos llegan claros y en orden. Menos errores, menos estrés.</p>
                </div>
              </div>
              <div className="change-item">
                <span className="change-item__icon change-item__icon--orange"><Bike size={17} /></span>
                <div>
                  <strong>Entregas más rápidas</strong>
                  <p>El seguimiento en vivo redujo el tiempo de entrega 18 minutos.</p>
                </div>
              </div>
              <div className="change-item">
                <span className="change-item__icon change-item__icon--blue"><BarChart3 size={17} /></span>
                <div>
                  <strong>Decisiones con datos</strong>
                  <p>Ahora saben qué se vende, cuándo y qué falta antes de que pase.</p>
                </div>
              </div>
            </div>
            <div className="changes-cta">
              <div>
                <span className="changes-cta__icon"><Sparkles size={18} /></span>
                <span>
                  <strong>El siguiente paso</strong>
                  <small>Expandir a una segunda sucursal</small>
                </span>
              </div>
              <button type="button" onClick={() => setProjectionOpen(true)}>
                Ver proyección
                <ArrowRight size={14} />
              </button>
            </div>
          </section>
        </div>

        <footer className="super-footer">
          <span>DomiTacos · Panel de superadministración</span>
          <span>
            <span className="live-dot" /> Datos actualizados hace 2 min · Prototipo visual
          </span>
        </footer>
      </main>

      <Modal
        open={projectionOpen}
        onClose={() => setProjectionOpen(false)}
        className="projection-modal"
        label="Proyección de expansión"
      >
        <div className="projection-head">
          <span className="projection-head__icon">
            <Target size={22} />
          </span>
          <div>
            <span className="eyebrow eyebrow--small">Proyección de expansión</span>
            <h2>Segunda sucursal DomiTacos</h2>
            <p>Modelo financiero estimado con el desempeño actual de Zipaquirá.</p>
          </div>
        </div>

        <div className="projection-kpis">
          <div>
            <small>Inversión inicial</small>
            <strong>$180M</strong>
            <span>Adecuación, equipo y marca</span>
          </div>
          <div>
            <small>Ventas proyectadas</small>
            <strong>$58M / mes</strong>
            <span>Escenario conservador</span>
          </div>
          <div>
            <small>Punto de equilibrio</small>
            <strong>7 meses</strong>
            <span>Con 1.400 pedidos/mes</span>
          </div>
        </div>

        <div className="projection-timeline">
          <span>Hoy</span>
          <i />
          <span>Mes 1–2<br /><small>Adecuación</small></span>
          <i />
          <span>Mes 3<br /><small>Apertura</small></span>
          <i />
          <span>Mes 7<br /><small>Break-even</small></span>
          <i />
          <span>Mes 12<br /><small>Rentabilidad</small></span>
        </div>

        <div className="projection-branches">
          <article>
            <span className="projection-branches__icon"><Store size={17} /></span>
            <div>
              <strong>Zipaquirá · actual</strong>
              <small>12 mesas · salón, terraza y barra</small>
            </div>
            <span className="projection-branches__tag">Operando</span>
          </article>
          <article>
            <span className="projection-branches__icon projection-branches__icon--next"><Sparkles size={17} /></span>
            <div>
              <strong>Sucursal Norte · Chía</strong>
              <small>16 mesas · cocina centralizada</small>
            </div>
            <span className="projection-branches__tag projection-branches__tag--next">Proyectada</span>
          </article>
        </div>

        <div className="projection-actions">
          <button type="button" className="btn btn--ghost" onClick={() => setProjectionOpen(false)}>
            Cerrar
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              const rows: Array<Array<string | number>> = [
                ["Proyección de expansión DomiTacos", new Date().toLocaleDateString("es-CO")],
                ["Inversión inicial", "$180.000.000"],
                ["Ventas proyectadas por mes", "$58.000.000"],
                ["Punto de equilibrio", "7 meses"],
                ["Pedidos mensuales para break-even", 1400],
                ["Sucursal propuesta", "Chía, Cundinamarca"],
              ];
              downloadFile("domitacos-proyeccion.csv", toCsv(rows));
              notify("Proyección descargada en CSV");
            }}
          >
            <Download size={15} />
            Descargar proyección
          </button>
        </div>
      </Modal>
    </div>
  );
}

function GrowthChart({ period }: { period: "6m" | "12m" }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  useEffect(() => setActiveIndex(null), [period]);
  const startIndex = period === "6m" ? 5 : 0;
  const labels = months.slice(startIndex);
  const before = beforeValues.slice(startIndex);
  const after = afterValues.slice(startIndex);
  const width = 760;
  const height = 250;
  const padX = 16;
  const padY = 22;
  const all = [...before, ...after.filter((value): value is number => value !== null)];
  const max = Math.max(...all) * 1.15;
  const splitIndex = 7 - startIndex;
  const xFor = (index: number) => padX + (index / (labels.length - 1)) * (width - padX * 2);
  const yFor = (value: number) => height - padY - (value / max) * (height - padY * 2);
  const combined = before.map((value, index) => after[index] ?? value);
  const points = combined.map((value, index) => [xFor(index), yFor(value)] as const);
  const smooth = (pts: ReadonlyArray<readonly [number, number]>) =>
    pts.reduce((path, point, index) => {
      if (index === 0) return `M ${point[0]} ${point[1]}`;
      const previous = pts[index - 1];
      const controlX = (previous[0] + point[0]) / 2;
      return `${path} C ${controlX} ${previous[1]}, ${controlX} ${point[1]}, ${point[0]} ${point[1]}`;
    }, "");
  const linePath = smooth(points);
  const areaPath = `${linePath} L ${points[points.length - 1][0]} ${height - padY} L ${points[0][0]} ${height - padY} Z`;
  const splitX = xFor(Math.max(0, splitIndex));
  const tooltipWidth = 166;
  const tooltipHeight = 62;
  const activePoint = activeIndex === null ? null : points[activeIndex];
  const tooltipX =
    activePoint === null
      ? 0
      : Math.max(
          padX,
          Math.min(activePoint[0] - tooltipWidth / 2, width - padX - tooltipWidth),
        );
  const tooltipY =
    activePoint === null
      ? 0
      : activePoint[1] > padY + tooltipHeight + 12
        ? activePoint[1] - tooltipHeight - 12
        : activePoint[1] + 14;
  const formatMillions = (value: number | null) =>
    value === null
      ? "—"
      : `$${value.toLocaleString("es-CO", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })}M`;

  return (
    <div className="growth-chart">
      <div className="growth-chart__y">
        {["80M", "60M", "40M", "20M", "0"].map((label) => <span key={label}>{label}</span>)}
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Gráfico de crecimiento en ventas">
        <defs>
          <linearGradient id="super-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#A63D32" stopOpacity=".22" />
            <stop offset="100%" stopColor="#A63D32" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.2, 0.4, 0.6, 0.8].map((line) => (
          <line
            key={line}
            x1={padX}
            x2={width - padX}
            y1={padY + line * (height - padY * 2)}
            y2={padY + line * (height - padY * 2)}
            stroke="rgba(29,20,16,.07)"
            strokeDasharray="3 5"
          />
        ))}
        <rect x={splitX} y={padY} width={width - padX - splitX} height={height - padY * 2} fill="rgba(232,75,47,.035)" />
        <line x1={splitX} x2={splitX} y1={padY} y2={height - padY} stroke="rgba(232,75,47,.45)" strokeDasharray="4 5" />
        <text x={splitX + 8} y={padY + 14} className="growth-chart__marker">Lanzamiento</text>
        <path d={areaPath} fill="url(#super-area)" />
        <path d={linePath} fill="none" stroke="#A63D32" strokeWidth="3" strokeLinecap="round" />
        {points.map(([x, y], index) => {
          const isLaunch = index === splitIndex;
          return (
            <circle
              key={index}
              cx={x}
              cy={y}
              r={isLaunch ? 5 : 3}
              fill="#fff8ef"
              stroke="#A63D32"
              strokeWidth={isLaunch ? 3 : 2}
            />
          );
        })}
        {labels.map((label, index) => {
          const x = xFor(index);
          const targetWidth = Math.max(
            28,
            ((width - padX * 2) / labels.length) * 0.72,
          );
          const afterValue = after[index];
          return (
            <rect
              key={`hover-${label}-${index}`}
              className="chart-hover-target chart-hover-target--growth"
              x={x - targetWidth / 2}
              y={padY}
              width={targetWidth}
              height={height - padY * 2}
              role="button"
              tabIndex={0}
              aria-label={`${label}: antes ${formatMillions(before[index])}, después ${formatMillions(afterValue)}`}
              onPointerEnter={() => setActiveIndex(index)}
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse") setActiveIndex(null);
              }}
              onFocus={() => setActiveIndex(index)}
              onBlur={() => setActiveIndex(null)}
              onClick={() => setActiveIndex(index)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setActiveIndex(index);
                }
              }}
            />
          );
        })}
        {activeIndex !== null && activePoint && (
          <g
            className="growth-chart__hover-tooltip"
            transform={`translate(${tooltipX} ${tooltipY})`}
            aria-hidden="true"
            pointerEvents="none"
          >
            <rect width={tooltipWidth} height={tooltipHeight} rx="8" />
            <text x="11" y="17" className="growth-chart__hover-label">
              {labels[activeIndex]}
            </text>
            <text x="11" y="36">Antes · {formatMillions(before[activeIndex])}</text>
            <text x="11" y="52">Después · {formatMillions(after[activeIndex])}</text>
          </g>
        )}
      </svg>
      <div className="growth-chart__x">
        {labels.map((label) => <span key={label}>{label}</span>)}
      </div>
    </div>
  );
}
