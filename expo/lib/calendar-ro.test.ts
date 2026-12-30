import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ACTIVITY_KINDS } from "./agenda";
import { dayLabel, monthTitle, shortDate, weekdayLetters, weeksOf } from "./calendar-ro";
import { habiHeaderCompact } from "./habi";
import { roLabel } from "./words";

const RealFormat = Intl.DateTimeFormat;
const realToLocale = Date.prototype.toLocaleDateString;

/** Makes the runtime answer as a phone set to `tag` would. */
function phoneIn(tag: string) {
  (Intl as { DateTimeFormat: unknown }).DateTimeFormat = function (_locale?: string, options?: Intl.DateTimeFormatOptions) {
    return new RealFormat(tag, options);
  } as unknown as typeof Intl.DateTimeFormat;
  Date.prototype.toLocaleDateString = function (this: Date, _locale?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
    return realToLocale.call(this, tag, options);
  };
}

afterEach(() => {
  (Intl as { DateTimeFormat: unknown }).DateTimeFormat = RealFormat;
  Date.prototype.toLocaleDateString = realToLocale;
});

const days = (weeks: ReturnType<typeof weeksOf>) => weeks.flat().filter((cell) => cell !== null);

describe("calendarul în română", () => {
  for (const tag of ["en-US", "ro-RO"]) {
    test(`zilele, luna și data spusă, cu telefonul în ${tag}`, () => {
      phoneIn(tag);
      expect(weekdayLetters()).toEqual(["L", "Ma", "Mi", "J", "V", "S", "D"]);
      expect(monthTitle({ year: 2026, month: 11 })).toBe("decembrie 2026");
      expect(dayLabel(new Date(2026, 11, 29))).toBe("marți, 29 decembrie 2026");
      expect(shortDate(new Date(2026, 11, 29))).toBe("29 dec. 2026");
      // 1 decembrie 2026 este marți: a doua coloană, după luni.
      expect(weeksOf({ year: 2026, month: 11 })[0]?.map((cell) => cell?.day ?? null)).toEqual([null, 1, 2, 3, 4, 5, 6]);
    });
  }

  test("luna care începe duminica își pune ziua 1 pe ultima coloană", () => {
    // 1 noiembrie 2026 este duminică.
    const weeks = weeksOf({ year: 2026, month: 10 });
    expect(weeks[0]?.map((cell) => cell?.day ?? null)).toEqual([null, null, null, null, null, null, 1]);
    expect(weeks[1]?.map((cell) => cell?.day ?? null)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(weeks[5]?.map((cell) => cell?.day ?? null)).toEqual([30, null, null, null, null, null, null]);
    expect(days(weeks)).toHaveLength(30);
    expect(weeks).toHaveLength(6);
  });

  test("anul bisect are 29 februarie, cel obișnuit nu", () => {
    const leap = days(weeksOf({ year: 2028, month: 1 }));
    expect(leap).toHaveLength(29);
    expect(leap.at(-1)).toEqual({ key: "2028-02-29", day: 29, label: "marți, 29 februarie 2028" });
    expect(days(weeksOf({ year: 2027, month: 1 }))).toHaveLength(28);
    expect(days(weeksOf({ year: 2100, month: 1 }))).toHaveLength(28);
    // 1 februarie 2027 este luni: luna încape pe patru rânduri pline.
    expect(weeksOf({ year: 2027, month: 1 })[3]?.map((cell) => cell?.day ?? null)).toEqual([22, 23, 24, 25, 26, 27, 28]);
  });

  test("fiecare zi apare o singură dată, cu cheia ei", () => {
    const cells = days(weeksOf({ year: 2026, month: 11 }));
    expect(cells.map((cell) => cell.day)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1));
    expect(new Set(cells.map((cell) => cell.key)).size).toBe(31);
    expect(cells[0]?.key).toBe("2026-12-01");
  });

  test("grila lunii nu întreabă telefonul de limbă și nu folosește fontul sistemului", () => {
    const source = readFileSync(join(import.meta.dir, "../components/ui/MonthGrid.tsx"), "utf8");
    expect(source).not.toMatch(/Intl\.|toLocale|Settings|fontWeight/);
    expect(source).toMatch(/fontFamily/);
  });

  test("ecranele nu formatează date în limba telefonului", () => {
    for (const file of ["../components/native/DateField.tsx", "../components/native/DateField.android.tsx", "../app/calendar.tsx", "../app/habi.tsx"]) {
      expect(readFileSync(join(import.meta.dir, file), "utf8")).not.toMatch(/toLocale(Date|Time)String\(undefined/);
    }
  });
});

describe("antetul Habi", () => {
  test("se restrânge cu tastatura deschisă și revine când se închide", () => {
    expect(habiHeaderCompact({ platform: "ios", keyboard: true, focused: true })).toBe(true);
    expect(habiHeaderCompact({ platform: "android", keyboard: true, focused: true })).toBe(true);
    expect(habiHeaderCompact({ platform: "ios", keyboard: false, focused: false })).toBe(false);
    // Tastatura închisă cu butonul „înapoi” lasă câmpul ales: antetul revine întreg.
    expect(habiHeaderCompact({ platform: "android", keyboard: false, focused: true })).toBe(false);
  });

  test("în Quick view, unde nu există tastatură, urmează câmpul de scris", () => {
    expect(habiHeaderCompact({ platform: "web", keyboard: false, focused: true })).toBe(true);
    expect(habiHeaderCompact({ platform: "web", keyboard: false, focused: false })).toBe(false);
  });
});

describe("cuvintele în română", () => {
  test("„task” devine „sarcină”, iar „follow-up” din sugestia Habi devine „revenire”", () => {
    expect(ACTIVITY_KINDS.find((kind) => kind.value === "task")?.label).toBe("Sarcină");
    expect(roLabel("Lead-uri fără follow-up")).toBe("Lead-uri fără revenire");
    expect(roLabel("Task-uri")).toBe("Sarcini");
    expect(roLabel("Ce am de făcut azi?")).toBe("Ce am de făcut azi?");
  });
});
