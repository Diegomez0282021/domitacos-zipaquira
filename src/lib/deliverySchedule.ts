const MINUTES_PER_DAY = 24 * 60;
const BOGOTA_TIME_ZONE = "America/Bogota";
const WEEKDAY_NAMES = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];

export interface TimeRange {
  startMinute: number;
  endMinute: number;
}

export interface ParsedDeliveryWindow {
  weekdays: Set<number>;
  ranges: TimeRange[];
}

export interface DeliveryAvailability {
  open: boolean;
  valid: boolean;
  scheduleText: string;
  message: string;
  nextOpeningAt?: number;
  nextOpeningLabel?: string;
}

interface ScheduleRow {
  days: string;
  hours: string;
}

const DAY_ALIASES: Record<string, number> = {
  lunes: 1,
  lun: 1,
  martes: 2,
  mar: 2,
  miercoles: 3,
  mie: 3,
  mier: 3,
  jueves: 4,
  jue: 4,
  viernes: 5,
  vie: 5,
  sabado: 6,
  sabados: 6,
  sab: 6,
  domingo: 0,
  domingos: 0,
  dom: 0,
};

const ALL_DAYS_PATTERN =
  /^(todos los dias( de la semana)?|toda la semana|diario|diariamente|todos)$/;

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDayToken(value: string): string {
  return normalizeText(value).replace(/\.+$/g, "").trim();
}

function parseWeekdayToken(value: string): number | null {
  const token = normalizeDayToken(value);
  if (!token) return null;
  return token in DAY_ALIASES ? DAY_ALIASES[token] : null;
}

/**
 * Convierte una lista o rango de días en español a días 0..6 (0 = domingo).
 * Un texto vacío representa toda la semana, igual que el editor de horarios.
 */
export function parseDeliveryDays(value: string): Set<number> | null {
  const normalized = normalizeText(value ?? "");
  if (!normalized) return new Set([0, 1, 2, 3, 4, 5, 6]);
  if (ALL_DAYS_PATTERN.test(normalized)) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }

  const weekdays = new Set<number>();
  const parts = normalized
    .split(/,\s*|;\s*|\/\s*|\s+y\s+/)
    .map((part) => part.trim());
  if (!parts.length || parts.some((part) => part.length === 0)) return null;

  for (const part of parts) {
    const bounds = part
      .split(/\s+(?:a|al|hasta)\s+|\s*[-–—]\s*/)
      .map((bound) => bound.trim());
    if (bounds.length === 1) {
      const day = parseWeekdayToken(bounds[0]);
      if (day === null) return null;
      weekdays.add(day);
      continue;
    }
    if (bounds.length !== 2) return null;

    const start = parseWeekdayToken(bounds[0]);
    const end = parseWeekdayToken(bounds[1]);
    if (start === null || end === null) return null;

    if (start <= end) {
      for (let day = start; day <= end; day += 1) weekdays.add(day);
    } else {
      for (let day = start; day <= 6; day += 1) weekdays.add(day);
      for (let day = 0; day <= end; day += 1) weekdays.add(day);
    }
  }

  return weekdays.size ? weekdays : null;
}

/**
 * Convierte una hora en español (12h con a.m./p.m. o 24h) a minutos desde
 * medianoche. Devuelve 1440 para "24:00" y null si el formato es inválido.
 */
export function parseDeliveryClock(value: string): number | null {
  const normalized = value.trim().toLowerCase().replace(/[\s.]+/g, "");
  if (!normalized) return null;

  const match = normalized.match(/^(\d{1,2})(?::(\d{2}))?(am|pm)?$/);
  if (!match) return null;

  const hour = Number(match[1]);
  const minute = match[2] === undefined ? 0 : Number(match[2]);
  const meridiem = match[3];
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;

  if (meridiem) {
    if (!Number.isInteger(hour) || hour < 1 || hour > 12) return null;
    const hour24 = (hour % 12) + (meridiem === "pm" ? 12 : 0);
    return hour24 * 60 + minute;
  }

  // Sin a.m./p.m. se exige el formato de 24 horas con minutos para evitar
  // ambigüedad entre "12" del mediodía y "12" de medianoche.
  if (match[2] === undefined) return null;
  if (!Number.isInteger(hour) || hour < 0 || hour > 24) return null;
  if (hour === 24) return minute === 0 ? MINUTES_PER_DAY : null;
  return hour * 60 + minute;
}

/**
 * Lee una o varias franjas horarias: "12:00 p.m. – 10:00 p.m." o
 * "12:00–15:00, 18:00–22:00". Las franjas que cruzan medianoche se permiten
 * cuando el inicio es mayor que el cierre (por ejemplo 10:00 p.m. – 2:00 a.m.).
 */
export function parseDeliveryTimeRanges(value: string): TimeRange[] | null {
  const text = value?.trim();
  if (!text) return null;

  const segments = text.split(/[;,]/).map((segment) => segment.trim());
  if (!segments.length || segments.some((segment) => segment.length === 0)) {
    return null;
  }

  const ranges: TimeRange[] = [];
  for (const segment of segments) {
    const bounds = segment
      .split(/\s+(?:a|hasta)\s+|\s*[-–—]\s*/i)
      .map((bound) => bound.trim());
    if (bounds.length !== 2) return null;

    const startMinute = parseDeliveryClock(bounds[0]);
    const endMinute = parseDeliveryClock(bounds[1]);
    if (
      startMinute === null ||
      endMinute === null ||
      startMinute >= MINUTES_PER_DAY ||
      endMinute > MINUTES_PER_DAY ||
      startMinute === endMinute
    ) {
      return null;
    }
    ranges.push({ startMinute, endMinute });
  }

  return ranges.length ? ranges : null;
}

/**
 * Lee las filas del horario de forma estricta. Acepta el formato guardado
 * "días||horas" (una fila por línea) y el formato antiguo de una sola línea
 * con solo las horas para todos los días. Cualquier fila malformada invalida
 * todo el horario para fallar cerrado.
 */
function parseScheduleRows(value: string): ScheduleRow[] | null {
  const text = value?.trim();
  if (!text) return null;
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return null;

  const rows: ScheduleRow[] = [];
  for (const line of lines) {
    if (line.includes("||")) {
      const parts = line.split("||").map((part) => part.trim());
      if (parts.length !== 2 || !parts[1]) return null;
      rows.push({ days: parts[0] || "Lunes a domingo", hours: parts[1] });
    } else {
      rows.push({ days: "Lunes a domingo", hours: line });
    }
  }
  return rows.length ? rows : null;
}

function formatScheduleText(value: string): string {
  const rows = parseScheduleRows(value);
  if (!rows) return value?.trim() ?? "";
  return rows
    .map((row) => (row.days ? `${row.days}: ${row.hours}` : row.hours))
    .join(" · ");
}

/**
 * Lee el horario completo de una sucursal. Devuelve null si está vacío o si
 * alguna fila/franja es inválida: el llamador debe tratarlo como cerrado.
 */
export function parseDeliverySchedule(
  value: string,
): ParsedDeliveryWindow[] | null {
  const rows = parseScheduleRows(value);
  if (!rows) return null;

  const windows: ParsedDeliveryWindow[] = [];
  for (const row of rows) {
    if (!row.hours.trim()) return null;
    const weekdays = parseDeliveryDays(row.days);
    const ranges = parseDeliveryTimeRanges(row.hours);
    if (!weekdays || !ranges) return null;
    windows.push({ weekdays, ranges });
  }

  return windows.length ? windows : null;
}

interface BogotaDateTime {
  year: number;
  month: number;
  day: number;
  weekday: number;
  minuteOfDay: number;
}

function bogotaDateTime(nowMs: number): BogotaDateTime | null {
  if (!Number.isFinite(nowMs)) return null;

  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: BOGOTA_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(nowMs));
  } catch {
    return null;
  }

  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  const year = Number(read("year"));
  const month = Number(read("month"));
  const day = Number(read("day"));
  let hour = Number(read("hour"));
  const minute = Number(read("minute"));
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute)
  ) {
    return null;
  }
  // Algunos motores todavía renderizan medianoche como 24 aunque se pida h23.
  if (hour === 24) hour = 0;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return {
    year,
    month,
    day,
    weekday,
    minuteOfDay: hour * 60 + minute,
  };
}

function isOpenAtMinute(
  windows: ParsedDeliveryWindow[],
  weekday: number,
  minuteOfDay: number,
): boolean {
  const previousWeekday = (weekday + 6) % 7;
  for (const window of windows) {
    for (const range of window.ranges) {
      if (range.endMinute > range.startMinute) {
        if (
          window.weekdays.has(weekday) &&
          minuteOfDay >= range.startMinute &&
          minuteOfDay < range.endMinute
        ) {
          return true;
        }
        continue;
      }

      // Franja que cruza medianoche: hoy desde el inicio o ayer antes del cierre.
      if (window.weekdays.has(weekday) && minuteOfDay >= range.startMinute) {
        return true;
      }
      if (
        window.weekdays.has(previousWeekday) &&
        minuteOfDay < range.endMinute
      ) {
        return true;
      }
    }
  }
  return false;
}

function bogotaLocalMidnightMs(
  year: number,
  month: number,
  day: number,
): number {
  // Colombia no aplica horario de verano: Bogotá es UTC-5 todo el año.
  return Date.UTC(year, month - 1, day, 5, 0, 0, 0);
}

function findNextOpening(
  windows: ParsedDeliveryWindow[],
  nowMs: number,
  today: BogotaDateTime,
): number | null {
  for (let offset = 0; offset <= 8; offset += 1) {
    const date = new Date(
      Date.UTC(today.year, today.month - 1, today.day + offset),
    );
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    const weekday = date.getUTCDay();
    const dayStartMs = bogotaLocalMidnightMs(year, month, day);

    let earliest: number | null = null;
    for (const window of windows) {
      if (!window.weekdays.has(weekday)) continue;
      for (const range of window.ranges) {
        const candidate = dayStartMs + range.startMinute * 60_000;
        if (candidate <= nowMs) continue;
        if (earliest === null || candidate < earliest) earliest = candidate;
      }
    }
    if (earliest !== null) return earliest;
  }
  return null;
}

function formatBogotaClock(timestamp: number): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BOGOTA_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(new Date(timestamp));
  const hour = parts.find((part) => part.type === "hour")?.value ?? "12";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  const dayPeriod = parts.find((part) => part.type === "dayPeriod")?.value;
  const suffix = dayPeriod?.toUpperCase() === "PM" ? "p.m." : "a.m.";
  return `${hour}:${minute} ${suffix}`;
}

function nextOpeningLabel(nextAt: number, nowMs: number): string {
  const now = bogotaDateTime(nowMs);
  const next = bogotaDateTime(nextAt);
  if (!now || !next) return "";
  const diffDays = Math.round(
    (Date.UTC(next.year, next.month - 1, next.day) -
      Date.UTC(now.year, now.month - 1, now.day)) /
      (MINUTES_PER_DAY * 60_000),
  );
  const dayLabel =
    diffDays === 0
      ? "hoy"
      : diffDays === 1
        ? "mañana"
        : `el ${WEEKDAY_NAMES[next.weekday]}`;
  return `${dayLabel} a las ${formatBogotaClock(nextAt)}`;
}

/**
 * Evalúa si los domicilios están disponibles según el horario de la sucursal
 * en hora de Bogotá. Un horario vacío o inválido se considera cerrado.
 */
export function evaluateDeliverySchedule(
  hours: string,
  nowMs: number = Date.now(),
): DeliveryAvailability {
  const scheduleText = hours?.trim() ? formatScheduleText(hours) : "";
  const windows = parseDeliverySchedule(hours);
  const now = bogotaDateTime(nowMs);

  if (!windows || !now) {
    return {
      open: false,
      valid: false,
      scheduleText,
      message:
        "No pudimos validar el horario de domicilios. Por ahora no estamos recibiendo pedidos a domicilio.",
    };
  }

  const open = isOpenAtMinute(windows, now.weekday, now.minuteOfDay);
  if (open) {
    return {
      open: true,
      valid: true,
      scheduleText,
      message: "Estamos recibiendo pedidos a domicilio.",
    };
  }

  const nextOpeningAt = findNextOpening(windows, nowMs, now);
  if (nextOpeningAt === null) {
    return {
      open: false,
      valid: true,
      scheduleText,
      message: "Los domicilios están cerrados en este momento.",
    };
  }

  const label = nextOpeningLabel(nextOpeningAt, nowMs);
  return {
    open: false,
    valid: true,
    scheduleText,
    message: label
      ? `Los domicilios están cerrados en este momento. Abrimos ${label}`
      : "Los domicilios están cerrados en este momento.",
    nextOpeningAt,
    nextOpeningLabel: label,
  };
}

/** Devuelve el mensaje de bloqueo si el horario no permite domicilios ahora. */
export function deliveryScheduleError(
  hours: string,
  nowMs: number = Date.now(),
): string | null {
  const availability = evaluateDeliverySchedule(hours, nowMs);
  return availability.open ? null : availability.message;
}

/** Valida una fila del editor de horarios antes de guardarla. */
export function validateScheduleEntry(
  days: string,
  hours: string,
): string | null {
  if (!hours?.trim()) {
    return "Escribe un horario, por ejemplo 12:00 p.m. – 10:00 p.m.";
  }
  if (parseDeliveryDays(days) === null) {
    return "Revisa los días: usa lunes, martes… o un rango como lunes a jueves.";
  }
  if (parseDeliveryTimeRanges(hours) === null) {
    return "Revisa el horario: usa horas como 12:00 p.m. – 10:00 p.m.";
  }
  return null;
}
