import { describe, expect, it } from "vitest";
import {
  calculateTeamShiftProgress,
  parseShiftRange,
} from "./shiftProgress";

const bogotaTime = (hour: number, minute = 0, day = 12) =>
  Date.UTC(2026, 11, day, hour + 5, minute);

describe("parseShiftRange", () => {
  it("parses Spanish AM/PM and 24-hour shift ranges", () => {
    expect(parseShiftRange("10:00 a.m. – 8:00 p.m.")).toEqual({
      startMinute: 600,
      endMinute: 1200,
      durationMinutes: 600,
    });
    expect(parseShiftRange("08:30 - 16:30")?.durationMinutes).toBe(480);
  });

  it("converts noon and midnight and supports overnight shifts", () => {
    expect(parseShiftRange("12:00 a.m. – 12:00 p.m.")?.startMinute).toBe(0);
    expect(parseShiftRange("12:00 p.m. – 12:00 a.m.")?.durationMinutes).toBe(720);
    expect(parseShiftRange("10:00 p.m. – 6:00 a.m.")).toEqual({
      startMinute: 1320,
      endMinute: 360,
      durationMinutes: 480,
    });
  });

  it("rejects malformed, out-of-range, and zero-length shifts", () => {
    expect(parseShiftRange("horario pendiente")).toBeNull();
    expect(parseShiftRange("13:00 p.m. - 8:00 p.m.")).toBeNull();
    expect(parseShiftRange("8:00 a.m. - 8:00 a.m.")).toBeNull();
  });
});

describe("calculateTeamShiftProgress", () => {
  it("returns a duration-weighted average for active and resting team members", () => {
    const result = calculateTeamShiftProgress(
      [
        { status: "active", shift: "8:00 a.m. – 4:00 p.m." },
        { status: "break", shift: "10:00 a.m. – 8:00 p.m." },
        { status: "off", shift: "8:00 a.m. – 4:00 p.m." },
        { status: "active", shift: "horario pendiente" },
      ],
      bogotaTime(12),
    );

    expect(result).toEqual({
      averagePercent: 33,
      includedCount: 2,
      activeCount: 1,
      breakCount: 1,
      elapsedMinutes: 360,
      scheduledMinutes: 1080,
    });
  });

  it("clamps each shift to zero before start and full after its end", () => {
    const staff = [{ status: "active" as const, shift: "10:00 a.m. – 6:00 p.m." }];

    expect(calculateTeamShiftProgress(staff, bogotaTime(9)).averagePercent).toBe(0);
    expect(calculateTeamShiftProgress(staff, bogotaTime(18, 30)).averagePercent).toBe(100);
  });

  it("tracks overnight progress across midnight using Bogota local time", () => {
    const staff = [{ status: "active" as const, shift: "10:00 p.m. – 6:00 a.m." }];

    expect(calculateTeamShiftProgress(staff, bogotaTime(23)).averagePercent).toBe(13);
    expect(
      calculateTeamShiftProgress(staff, bogotaTime(2, 0, 13)).averagePercent,
    ).toBe(50);
    expect(
      calculateTeamShiftProgress(staff, bogotaTime(12, 0, 13)).averagePercent,
    ).toBe(0);
  });

  it("returns an empty result when no active team member has a valid shift", () => {
    expect(
      calculateTeamShiftProgress(
        [
          { status: "off", shift: "8:00 a.m. – 4:00 p.m." },
          { status: "active", shift: "" },
        ],
        bogotaTime(12),
      ),
    ).toEqual({
      averagePercent: null,
      includedCount: 0,
      activeCount: 0,
      breakCount: 0,
      elapsedMinutes: 0,
      scheduledMinutes: 0,
    });
  });
});
