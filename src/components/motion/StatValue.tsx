import type { ReactNode } from "react";
import { CountUp } from "./CountUp";

/**
 * The figure of a statistics card: a plain count counts up once, anything else (text, "—",
 * money or percentages already formatted by the caller) is shown as given. Never pass prices
 * or amounts of money as numbers.
 */
export function StatValue({ value }: { value: ReactNode }) {
  return typeof value === "number" && Number.isFinite(value) ? <CountUp value={value} /> : <>{value}</>;
}
