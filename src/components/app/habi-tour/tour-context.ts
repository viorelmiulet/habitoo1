/** TR1 — ce pot folosi celelalte părți ale platformei din turul cu Habi. În afara cadrului aplicației turul nu există. */
import { createContext, useContext } from "react";

export type HabiTourApi = {
  /** Turul poate fi deschis de acest utilizator, pe această pagină. */
  available: boolean;
  /** Deschide ecranul de început al turului. */
  open: () => void;
  /** Rândul „Vrei un tur? Ți-l fac eu.” de pe Acasă, pentru cine a oprit ghidurile automate. */
  row: boolean;
  startFromRow: () => void;
  dismissRow: () => void;
};

export const HabiTourContext = createContext<HabiTourApi>({ available: false, open: () => {}, row: false, startFromRow: () => {}, dismissRow: () => {} });

export function useHabiTour(): HabiTourApi {
  return useContext(HabiTourContext);
}
