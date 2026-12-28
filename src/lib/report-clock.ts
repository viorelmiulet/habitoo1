// Ceasul pe care se sprijină perioadele din Rapoarte și Obiective. Pe site e ceasul browserului (ca până acum);
// pe server, unde ora locală e UTC, operațiile telefonului folosesc ora României, ca cifrele să fie aceleași.
export type ClockParts = { year: number; month: number; day: number; hours: number; minutes: number; seconds: number; ms: number; weekday: number };
export type ReportClock = {
  /** Câmpurile de calendar ale unui moment; `month` de la 0, `weekday` 0 = duminică, ca la `Date`. */
  parts: (date: Date) => ClockParts;
  /** Momentul cu aceste câmpuri de calendar; valorile din afara intervalului se reportează, ca la `new Date(...)`. */
  make: (year: number, month: number, day: number, hours?: number, minutes?: number, seconds?: number, ms?: number) => Date;
};

export const localClock: ReportClock = {
  parts: (d) => ({ year: d.getFullYear(), month: d.getMonth(), day: d.getDate(), hours: d.getHours(), minutes: d.getMinutes(), seconds: d.getSeconds(), ms: d.getMilliseconds(), weekday: d.getDay() }),
  make: (year, month, day, hours = 0, minutes = 0, seconds = 0, ms = 0) => new Date(year, month, day, hours, minutes, seconds, ms),
};

/** Un ceas pe un fus orar numit, fără biblioteci: câmpurile vin din `Intl`, iar momentul se caută din decalajul lor. */
export function zonedClock(timeZone: string): ReportClock {
  const format = new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  /** Câmpurile de perete ale momentului, citite ca și cum ar fi UTC. */
  const wall = (date: Date): number => {
    const f: Record<string, number> = {};
    for (const part of format.formatToParts(date)) if (part.type !== "literal") f[part.type] = Number(part.value);
    return Date.UTC(f["year"] ?? 1970, (f["month"] ?? 1) - 1, f["day"] ?? 1, f["hour"] ?? 0, f["minute"] ?? 0, f["second"] ?? 0, date.getUTCMilliseconds());
  };
  return {
    parts: (date) => {
      const w = new Date(wall(date));
      return { year: w.getUTCFullYear(), month: w.getUTCMonth(), day: w.getUTCDate(), hours: w.getUTCHours(), minutes: w.getUTCMinutes(), seconds: w.getUTCSeconds(), ms: w.getUTCMilliseconds(), weekday: w.getUTCDay() };
    },
    make: (year, month, day, hours = 0, minutes = 0, seconds = 0, ms = 0) => {
      const wanted = Date.UTC(year, month, day, hours, minutes, seconds, ms);
      let guess = wanted - (wall(new Date(wanted)) - wanted);
      // A doua trecere prinde zilele în care se schimbă ora.
      guess = wanted - (wall(new Date(guess)) - guess);
      return new Date(guess);
    },
  };
}

export const romaniaClock: ReportClock = zonedClock("Europe/Bucharest");
