import { describe, expect, it } from "vitest";
import {
  deliveryScheduleError,
  evaluateDeliverySchedule,
  parseDeliveryClock,
  parseDeliveryDays,
  parseDeliverySchedule,
  parseDeliveryTimeRanges,
  validateScheduleEntry,
} from "./deliverySchedule";

// Miércoles 23 de diciembre de 2026, hora local de Bogotá (UTC-5).
const bogota = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute = 0,
) => Date.UTC(year, month - 1, day, hour + 5, minute);

const ALL_WEEK = new Set([0, 1, 2, 3, 4, 5, 6]);

describe("parseDeliveryDays", () => {
  it("reads Spanish weekday ranges, lists and all-week aliases", () => {
    expect(parseDeliveryDays("Lunes a domingo")).toEqual(ALL_WEEK);
    expect(parseDeliveryDays("todos los días")).toEqual(ALL_WEEK);
    expect(parseDeliveryDays("diario")).toEqual(ALL_WEEK);
    expect(parseDeliveryDays("")).toEqual(ALL_WEEK);
    expect(parseDeliveryDays("lunes a viernes")).toEqual(
      new Set([1, 2, 3, 4, 5]),
    );
    expect(parseDeliveryDays("Lun a Vie")).toEqual(new Set([1, 2, 3, 4, 5]));
    expect(parseDeliveryDays("sábado y domingo")).toEqual(new Set([6, 0]));
    expect(parseDeliveryDays("lunes, miércoles y viernes")).toEqual(
      new Set([1, 3, 5]),
    );
    expect(parseDeliveryDays("viernes a lunes")).toEqual(
      new Set([5, 6, 0, 1]),
    );
    expect(parseDeliveryDays("lunes/martes")).toEqual(new Set([1, 2]));
  });

  it("rejects malformed day expressions", () => {
    expect(parseDeliveryDays("finde")).toBeNull();
    expect(parseDeliveryDays("lunes a")).toBeNull();
    expect(parseDeliveryDays("lunes,,martes")).toBeNull();
    expect(parseDeliveryDays("lunes a viernes a domingo")).toBeNull();
    expect(parseDeliveryDays("lunes -")).toBeNull();
  });
});

describe("parseDeliveryClock", () => {
  it("reads 12-hour and 24-hour clocks", () => {
    expect(parseDeliveryClock("12:00 a.m.")).toBe(0);
    expect(parseDeliveryClock("12:00 p.m.")).toBe(720);
    expect(parseDeliveryClock("12:30 a.m.")).toBe(30);
    expect(parseDeliveryClock("12:30 p.m.")).toBe(750);
    expect(parseDeliveryClock("1:05 pm")).toBe(785);
    expect(parseDeliveryClock("8am")).toBe(480);
    expect(parseDeliveryClock("00:00")).toBe(0);
    expect(parseDeliveryClock("08:30")).toBe(510);
    expect(parseDeliveryClock("23:59")).toBe(1439);
    expect(parseDeliveryClock("24:00")).toBe(1440);
  });

  it("rejects ambiguous or out-of-range clocks", () => {
    expect(parseDeliveryClock("")).toBeNull();
    expect(parseDeliveryClock("8")).toBeNull();
    expect(parseDeliveryClock("13:00 p.m.")).toBeNull();
    expect(parseDeliveryClock("0:30 a.m.")).toBeNull();
    expect(parseDeliveryClock("25:00")).toBeNull();
    expect(parseDeliveryClock("24:30")).toBeNull();
    expect(parseDeliveryClock("24:01")).toBeNull();
    expect(parseDeliveryClock("12:60")).toBeNull();
    expect(parseDeliveryClock("12:5")).toBeNull();
    expect(parseDeliveryClock("horario pendiente")).toBeNull();
  });
});

describe("parseDeliveryTimeRanges", () => {
  it("reads one or several ranges, including overnight and 24:00", () => {
    expect(parseDeliveryTimeRanges("12:00 p.m. – 10:00 p.m.")).toEqual([
      { startMinute: 720, endMinute: 1320 },
    ]);
    expect(parseDeliveryTimeRanges("12:00 a.m. - 12:00 p.m.")).toEqual([
      { startMinute: 0, endMinute: 720 },
    ]);
    expect(parseDeliveryTimeRanges("00:00 – 24:00")).toEqual([
      { startMinute: 0, endMinute: 1440 },
    ]);
    expect(parseDeliveryTimeRanges("12:00–15:00, 18:00–22:00")).toEqual([
      { startMinute: 720, endMinute: 900 },
      { startMinute: 1080, endMinute: 1320 },
    ]);
    expect(
      parseDeliveryTimeRanges(
        "11:00 a.m. a 3:00 p.m.; 6:00 p.m. hasta 10:00 p.m.",
      ),
    ).toEqual([
      { startMinute: 660, endMinute: 900 },
      { startMinute: 1080, endMinute: 1320 },
    ]);
    expect(parseDeliveryTimeRanges("10:00 p.m. – 2:00 a.m.")).toEqual([
      { startMinute: 1320, endMinute: 120 },
    ]);
  });

  it("rejects malformed or zero-length ranges", () => {
    expect(parseDeliveryTimeRanges("")).toBeNull();
    expect(parseDeliveryTimeRanges("   ")).toBeNull();
    expect(parseDeliveryTimeRanges("12:00 p.m.")).toBeNull();
    expect(
      parseDeliveryTimeRanges("12:00 p.m. – 10:00 p.m. – 11:00 p.m."),
    ).toBeNull();
    expect(parseDeliveryTimeRanges("12:00–12:00")).toBeNull();
    expect(parseDeliveryTimeRanges("12:00–24:00,")).toBeNull();
    expect(parseDeliveryTimeRanges("24:00–02:00")).toBeNull();
    expect(parseDeliveryTimeRanges("12:00 p.m. –")).toBeNull();
    expect(parseDeliveryTimeRanges("12:00–15:00, ")).toBeNull();
  });
});

describe("parseDeliverySchedule", () => {
  it("reads legacy single-line schedules and multi-row schedules", () => {
    expect(parseDeliverySchedule("12:00 p.m. – 10:00 p.m.")).toEqual([
      { weekdays: ALL_WEEK, ranges: [{ startMinute: 720, endMinute: 1320 }] },
    ]);

    const windows = parseDeliverySchedule(
      "Lunes a viernes||11:00 a.m. – 3:00 p.m., 6:00 p.m. – 10:00 p.m.\nSábado||1:00 p.m. – 11:00 p.m.",
    );
    expect(windows).toEqual([
      {
        weekdays: new Set([1, 2, 3, 4, 5]),
        ranges: [
          { startMinute: 660, endMinute: 900 },
          { startMinute: 1080, endMinute: 1320 },
        ],
      },
      {
        weekdays: new Set([6]),
        ranges: [{ startMinute: 780, endMinute: 1380 }],
      },
    ]);

    expect(
      parseDeliverySchedule("||12:00 p.m. – 10:00 p.m.")?.[0].weekdays,
    ).toEqual(ALL_WEEK);
  });

  it("fails closed on empty or malformed schedule rows", () => {
    expect(parseDeliverySchedule("")).toBeNull();
    expect(parseDeliverySchedule("   ")).toBeNull();
    expect(parseDeliverySchedule("horario pendiente")).toBeNull();
    expect(parseDeliverySchedule("Lunes a viernes||")).toBeNull();
    expect(parseDeliverySchedule("||")).toBeNull();
    expect(
      parseDeliverySchedule(
        "Lunes a viernes||12:00 p.m. – 10:00 p.m.||extra",
      ),
    ).toBeNull();
    expect(
      parseDeliverySchedule("finde||12:00 p.m. – 10:00 p.m."),
    ).toBeNull();
    expect(
      parseDeliverySchedule(
        "Lunes a viernes||12:00 p.m. – 10:00 p.m.\nMarte|X||12:00 p.m. – 10:00 p.m.",
      ),
    ).toBeNull();
    expect(parseDeliverySchedule("Lunes||12:00 p.m. – 12:00 p.m.")).toBeNull();
  });
});

describe("evaluateDeliverySchedule", () => {
  const seedHours = "12:00 p.m. – 10:00 p.m.";

  it("is open inside the schedule and closed at the exact boundaries", () => {
    const open = evaluateDeliverySchedule(
      seedHours,
      bogota(2026, 12, 23, 12, 0),
    );
    expect(open.open).toBe(true);
    expect(open.valid).toBe(true);
    expect(open.message).toBe("Estamos recibiendo pedidos a domicilio.");
    expect(open.scheduleText).toBe(
      "Lunes a domingo: 12:00 p.m. – 10:00 p.m.",
    );

    expect(
      evaluateDeliverySchedule(seedHours, bogota(2026, 12, 23, 21, 59)).open,
    ).toBe(true);
  });

  it("announces the next opening later today or tomorrow", () => {
    const beforeOpen = evaluateDeliverySchedule(
      seedHours,
      bogota(2026, 12, 23, 11, 59),
    );
    expect(beforeOpen.open).toBe(false);
    expect(beforeOpen.nextOpeningAt).toBe(bogota(2026, 12, 23, 12, 0));
    expect(beforeOpen.nextOpeningLabel).toBe("hoy a las 12:00 p.m.");
    expect(beforeOpen.message).toBe(
      "Los domicilios están cerrados en este momento. Abrimos hoy a las 12:00 p.m.",
    );

    const afterClose = evaluateDeliverySchedule(
      seedHours,
      bogota(2026, 12, 23, 22, 0),
    );
    expect(afterClose.open).toBe(false);
    expect(afterClose.nextOpeningAt).toBe(bogota(2026, 12, 24, 12, 0));
    expect(afterClose.nextOpeningLabel).toBe("mañana a las 12:00 p.m.");
    expect(afterClose.message).toBe(
      "Los domicilios están cerrados en este momento. Abrimos mañana a las 12:00 p.m.",
    );
  });

  it("evaluates the schedule in Bogotá time regardless of UTC date", () => {
    expect(
      evaluateDeliverySchedule(
        seedHours,
        Date.UTC(2026, 11, 23, 17, 0),
      ).open,
    ).toBe(true);
    // 02:59 UTC del 24 dic = 21:59 del 23 dic en Bogotá (abierto).
    expect(
      evaluateDeliverySchedule(
        seedHours,
        Date.UTC(2026, 11, 24, 2, 59),
      ).open,
    ).toBe(true);
    // 03:00 UTC del 24 dic = 22:00 del 23 dic en Bogotá (cerrado).
    expect(
      evaluateDeliverySchedule(
        seedHours,
        Date.UTC(2026, 11, 24, 3, 0),
      ).open,
    ).toBe(false);
  });

  it("supports several franjas per day and weekday ranges", () => {
    const hours =
      "Lunes a viernes||11:00 a.m. – 3:00 p.m., 6:00 p.m. – 10:00 p.m.";

    expect(evaluateDeliverySchedule(hours, bogota(2026, 12, 23, 12, 0)).open).toBe(
      true,
    );
    expect(evaluateDeliverySchedule(hours, bogota(2026, 12, 23, 15, 0)).open).toBe(
      false,
    );
    const afternoon = evaluateDeliverySchedule(
      hours,
      bogota(2026, 12, 23, 15, 0),
    );
    expect(afternoon.nextOpeningAt).toBe(bogota(2026, 12, 23, 18, 0));
    expect(afternoon.nextOpeningLabel).toBe("hoy a las 6:00 p.m.");
    expect(evaluateDeliverySchedule(hours, bogota(2026, 12, 23, 18, 30)).open).toBe(
      true,
    );

    const night = evaluateDeliverySchedule(hours, bogota(2026, 12, 23, 22, 0));
    expect(night.nextOpeningLabel).toBe("mañana a las 11:00 a.m.");

    const weekend = evaluateDeliverySchedule(
      "Sábado y domingo||12:00 p.m. – 10:00 p.m.",
      bogota(2026, 12, 23, 12, 0),
    );
    expect(weekend.open).toBe(false);
    expect(weekend.nextOpeningAt).toBe(bogota(2026, 12, 26, 12, 0));
    expect(weekend.nextOpeningLabel).toBe("el sábado a las 12:00 p.m.");

    expect(
      evaluateDeliverySchedule(
        "Sábado y domingo||12:00 p.m. – 10:00 p.m.",
        bogota(2026, 12, 26, 12, 0),
      ).open,
    ).toBe(true);
  });

  it("handles overnight ranges across midnight and into the next year", () => {
    const hours = "Viernes||10:00 p.m. – 2:00 a.m.";

    expect(
      evaluateDeliverySchedule(hours, bogota(2026, 12, 25, 21, 59)).open,
    ).toBe(false);
    expect(
      evaluateDeliverySchedule(hours, bogota(2026, 12, 25, 22, 0)).open,
    ).toBe(true);
    expect(
      evaluateDeliverySchedule(hours, bogota(2026, 12, 25, 23, 30)).open,
    ).toBe(true);
    // Sábado 01:30 en Bogotá = 06:30 UTC.
    expect(
      evaluateDeliverySchedule(
        hours,
        Date.UTC(2026, 11, 26, 6, 30),
      ).open,
    ).toBe(true);
    expect(
      evaluateDeliverySchedule(hours, bogota(2026, 12, 26, 1, 59)).open,
    ).toBe(true);

    const closed = evaluateDeliverySchedule(
      hours,
      bogota(2026, 12, 26, 2, 0),
    );
    expect(closed.open).toBe(false);
    expect(closed.nextOpeningAt).toBe(bogota(2027, 1, 1, 22, 0));
    expect(closed.nextOpeningLabel).toBe("el viernes a las 10:00 p.m.");
  });

  it("treats 24:00 as the end of the day and supports always-open schedules", () => {
    const late = "Lunes a viernes||18:00 – 24:00";
    expect(
      evaluateDeliverySchedule(late, bogota(2026, 12, 23, 23, 59)).open,
    ).toBe(true);

    const thursdayMidnight = evaluateDeliverySchedule(
      late,
      bogota(2026, 12, 24, 0, 0),
    );
    expect(thursdayMidnight.open).toBe(false);
    expect(thursdayMidnight.nextOpeningLabel).toBe("hoy a las 6:00 p.m.");

    const saturdayMidnight = evaluateDeliverySchedule(
      late,
      bogota(2026, 12, 26, 0, 0),
    );
    expect(saturdayMidnight.open).toBe(false);
    expect(saturdayMidnight.nextOpeningAt).toBe(bogota(2026, 12, 28, 18, 0));
    expect(saturdayMidnight.nextOpeningLabel).toBe("el lunes a las 6:00 p.m.");

    const alwaysOpen = "Lunes a domingo||00:00 – 24:00";
    expect(
      evaluateDeliverySchedule(alwaysOpen, bogota(2026, 12, 23, 0, 0)).open,
    ).toBe(true);
    expect(
      evaluateDeliverySchedule(alwaysOpen, bogota(2026, 12, 27, 23, 59)).open,
    ).toBe(true);
    expect(
      deliveryScheduleError(alwaysOpen, bogota(2026, 12, 23, 3, 0)),
    ).toBeNull();
  });

  it("fails closed when the schedule is empty or invalid", () => {
    const invalidSchedules = [
      "",
      "   ",
      "horario pendiente",
      "Lunes a viernes||",
      "Lunes||25:00 – 26:00",
      "Finde||12:00 p.m. – 10:00 p.m.",
      "Lunes a viernes||12:00 p.m. – 10:00 p.m.||extra",
    ];

    for (const hours of invalidSchedules) {
      const availability = evaluateDeliverySchedule(
        hours,
        bogota(2026, 12, 23, 12, 0),
      );
      expect(availability.open).toBe(false);
      expect(availability.valid).toBe(false);
      expect(availability.message).toContain("No pudimos validar el horario");
      expect(deliveryScheduleError(hours, bogota(2026, 12, 23, 12, 0))).toBe(
        availability.message,
      );
    }

    expect(
      evaluateDeliverySchedule(seedHours, Number.NaN).valid,
    ).toBe(false);
  });

  it("returns a blocking error only while closed", () => {
    expect(
      deliveryScheduleError(seedHours, bogota(2026, 12, 23, 12, 0)),
    ).toBeNull();
    expect(
      deliveryScheduleError(seedHours, bogota(2026, 12, 23, 23, 0)),
    ).toContain("cerrados");
  });
});

describe("validateScheduleEntry", () => {
  it("accepts valid rows and explains invalid ones", () => {
    expect(
      validateScheduleEntry("Lunes a viernes", "12:00 p.m. – 10:00 p.m."),
    ).toBeNull();
    expect(validateScheduleEntry("", "08:00 – 20:00")).toBeNull();

    expect(validateScheduleEntry("Lunes a viernes", " ")).toContain(
      "Escribe un horario",
    );
    expect(validateScheduleEntry("finde", "12:00 p.m. – 10:00 p.m.")).toContain(
      "Revisa los días",
    );
    expect(validateScheduleEntry("Lunes", "horario pendiente")).toContain(
      "Revisa el horario",
    );
  });
});
