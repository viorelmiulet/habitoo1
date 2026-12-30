/** Cât de repede răspunde Habi (HR2): timpul până la prima literă și timpul total, pe ultimele 7 zile. Partea pură. */
export const HABI_SPEED_DAYS = 7;

export type HabiSpeedFigure = { count: number; averageMs: number | null; slowestMs: number | null };
export type HabiSpeed = { days: number; firstText: HabiSpeedFigure; total: HabiSpeedFigure };

export function habiSpeedFigure(values: readonly (number | null | undefined)[]): HabiSpeedFigure {
  const numbers = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0);
  if (numbers.length === 0) return { count: 0, averageMs: null, slowestMs: null };
  return { count: numbers.length, averageMs: Math.round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length), slowestMs: Math.max(...numbers) };
}

/** „2,4 s”, sau „–” când nu există nicio măsurătoare. */
export function habiSpeedText(ms: number | null): string {
  if (ms === null) return "–";
  return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
}
