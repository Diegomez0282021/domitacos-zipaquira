import type { StaffStatus } from "../types";

const MINUTES_PER_DAY = 24 * 60;
const BOGOTA_TIME_ZONE = "America/Bogota";

export interface ParsedShiftRange {
  startMinute: number;
  endMinute: number;
  durationMinutes: number;
}

export interface TeamShiftProgress {
  averagePercent: number | null;
  includedCount: number;
  activeCount: number;
  breakCount: number;
  elapsedMinutes: number;
  scheduledMinutes: number;
}

interface ShiftProgressStaff {
  shift: string;
  status: StaffStatus;
}

function parseClock(value: string): number | null {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, "");
  const match = normalized.match(/^(\d{1,2}):(\d{2})(?:([ap])\.?m\.?)?$/);
  if (!match) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3];
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;

  if (meridiem) {
    if (!Number.isInteger(hour) || hour < 1 || hour > 12) return null;
    const hour24 = (hour % 12) + (meridiem === "p" ? 12 : 0);
    return hour24 * 60 + minute;
  }

  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  return hour * 60 + minute;
}

export function parseShiftRange(shift: string): ParsedShiftRange | null {
  const parts = shift.trim().split(/\s*(?:-|–|—)\s*/u);
  if (parts.length !== 2) return null;

  const startMinute = parseClock(parts[0]);
  const endMinute = parseClock(parts[1]);
  if (startMinute === null || endMinute === null || startMinute === endMinute) {
    return null;
  }

  const durationMinutes =
    endMinute > startMinute
      ? endMinute - startMinute
      : MINUTES_PER_DAY - startMinute + endMinute;

  return { startMinute, endMinute, durationMinutes };
}

function bogotaMinuteOfDay(nowMs: number): number | null {
  if (!Number.isFinite(nowMs)) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BOGOTA_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(nowMs));
  const hourPart = parts.find((part) => part.type === "hour")?.value;
  const minutePart = parts.find((part) => part.type === "minute")?.value;
  if (!hourPart || !minutePart) return null;

  let hour = Number(hourPart);
  const minute = Number(minutePart);
  // Some engines may still render midnight as 24 despite h23.
  if (hour === 24) hour = 0;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

function elapsedWithinShift(
  range: ParsedShiftRange,
  currentMinute: number,
): number {
  const { startMinute, endMinute, durationMinutes } = range;
  let elapsed: number;

  if (endMinute > startMinute) {
    elapsed = currentMinute - startMinute;
  } else if (currentMinute >= startMinute) {
    // The overnight shift started today and ends tomorrow.
    elapsed = currentMinute - startMinute;
  } else if (currentMinute < endMinute) {
    // The overnight shift started yesterday and ends today.
    elapsed = MINUTES_PER_DAY - startMinute + currentMinute;
  } else {
    // The prior overnight shift has ended; today's shift has not started yet.
    elapsed = 0;
  }

  return Math.min(durationMinutes, Math.max(0, elapsed));
}

function emptyProgress(): TeamShiftProgress {
  return {
    averagePercent: null,
    includedCount: 0,
    activeCount: 0,
    breakCount: 0,
    elapsedMinutes: 0,
    scheduledMinutes: 0,
  };
}

/**
 * Weighted share of scheduled team minutes elapsed, using Bogotá local time.
 * Active and resting staff count; off-shift and invalid schedules are omitted.
 */
export function calculateTeamShiftProgress(
  staff: readonly ShiftProgressStaff[],
  nowMs: number,
): TeamShiftProgress {
  const currentMinute = bogotaMinuteOfDay(nowMs);
  if (currentMinute === null) return emptyProgress();

  let includedCount = 0;
  let activeCount = 0;
  let breakCount = 0;
  let elapsedMinutes = 0;
  let scheduledMinutes = 0;

  for (const member of staff) {
    if (member.status !== "active" && member.status !== "break") continue;
    const range = parseShiftRange(member.shift);
    if (!range) continue;

    includedCount += 1;
    if (member.status === "active") activeCount += 1;
    else breakCount += 1;

    elapsedMinutes += elapsedWithinShift(range, currentMinute);
    scheduledMinutes += range.durationMinutes;
  }

  if (scheduledMinutes === 0) return emptyProgress();

  return {
    averagePercent: Math.round((elapsedMinutes / scheduledMinutes) * 100),
    includedCount,
    activeCount,
    breakCount,
    elapsedMinutes,
    scheduledMinutes,
  };
}
