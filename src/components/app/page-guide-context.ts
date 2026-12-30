/** TR2 — ce pot folosi celelalte părți ale platformei din ghidurile de pagină. Fără cod de server: îl pot importa și fereastra lui Habi, și testele. */
import { createContext, useContext } from "react";

/** Cum s-a încheiat ultimul ghid: până la capăt (sau „Înapoi” spre tur) ori oprit cu „×”/Esc. */
export type GuideExit = "done" | "stopped";
export type PageGuideApi = {
  available: boolean;
  /** Pagina deschisă are un ghid pe care utilizatorul îl poate vedea. */
  hasCurrent: boolean;
  /** Pornește ghidul paginii deschise. */
  start: () => void;
  /** Un ghid de pagină rulează acum. */
  guideActive: boolean;
  /** Pagina are un ghid pe care utilizatorul îl poate vedea (turul: „Arată pagina”). */
  hasGuideAt: (path: string) => boolean;
  /** Deschide pagina și pornește ghidul ei; `false` când pagina nu are ghid. */
  launchAt: (path: string, options?: { fromTour?: boolean }) => boolean;
  /** Ghidul poate fi pornit acum (conversația cu Habi: butonul „Arată-mi”). */
  canLaunch: (guideId: string) => boolean;
  launch: (guideId: string) => boolean;
  exit: () => GuideExit;
  /** Replica de primă deschidere e pornită; `null` cât nu se știe. */
  autoStart: boolean | null;
  setAutoStart: (enabled: boolean) => void;
};
export const PageGuideContext = createContext<PageGuideApi>({
  available: false, hasCurrent: false, start: () => {}, guideActive: false, hasGuideAt: () => false, launchAt: () => false,
  canLaunch: () => false, launch: () => false, exit: () => "done", autoStart: null, setAutoStart: () => {},
});
export function useOnboardingTour(): PageGuideApi {
  return useContext(PageGuideContext);
}
