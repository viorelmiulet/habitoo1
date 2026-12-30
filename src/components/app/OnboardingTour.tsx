/**
 * TR2 — ghidurile de pagină, arătate de Habi cu prezentarea turului (TR1): robotul ales stă lângă element,
 * îl arată cu mâna, iar replica are progresul. Un ghid nu pornește singur: la prima deschidere a unei pagini
 * robotul din colț spune o singură dată „Prima dată aici? Îți arăt.”, iar ghidul se poate cere din meniul contului,
 * din turul cu Habi („Arată pagina”) și din conversația cu Habi („Arată-mi”).
 * Ghidul doar arată: apăsările din pagină sunt oprite cât rulează, deci nimic nu se salvează, trimite sau șterge.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import type { CurrentUser } from "@/hooks/use-session";
import { useAiFeatures } from "@/hooks/use-ai-features";
import { MyHabi, useHabiNamed } from "@/components/habi/habi-look-context";
import { setAssistantOpen, useAssistantAvailable, useAssistantOpen } from "@/components/app/ai-bubble/assistant-store";
import {
  GUIDE_CONTEXT_EVENT,
  GUIDE_HINT_MS,
  GUIDE_HINT_TEXT,
  accessibleGuides,
  guideCanStartFrom,
  guideForPath,
  guideHintAllowed,
  guideIsShown,
  guidePathMatches,
  guidesForContext,
  implementedGuides,
  stepsForUser,
  type GuideDefinition,
  type GuideId,
} from "@/lib/onboarding-tour";
import { claimGuide, finishGuide, getGuideProgress, setGuideAutoStart } from "@/lib/onboarding.functions";
import { TOUR_ID, TOUR_NARROW, placeTour, tourCopy, tourRobotSize, type TourBox, type TourPoint } from "@/lib/habi-tour/tour";
import { setHabiHint, setPageGuideActive, useHabiTourActive } from "@/components/app/habi-tour/tour-store";
import { visibleTarget, windowOpen } from "@/components/app/habi-tour/dom";
import { useTourGuard } from "@/components/app/habi-tour/use-tour-guard";
import { useTourAsk } from "@/components/app/habi-tour/use-tour-ask";
import { PageGuideContext, type GuideExit, type PageGuideApi } from "./page-guide-context";

export { useOnboardingTour, type GuideExit } from "./page-guide-context";

type GuideState = { autoStart: boolean; progress: { guide_id: string; status: string }[] };
type Run = { guide: GuideDefinition; index: number; fromTour: boolean };
type Layout = { for: string; spot: TourBox; robot: TourBox & { p: TourPoint }; say: { x: number; y: number } };

/** Cât așteaptă ghidul un element care nu e (încă) pe ecran înainte să treacă mai departe, fără mesaj. */
export const GUIDE_MISSING_AFTER_MS = 1600;
const TICK_MS = 150;
/** Cât după deschiderea paginii se uită ghidul dacă are ce arăta. */
const HINT_TICK_MS = 700;

function sameLayout(a: Layout | null, b: Layout): boolean {
  if (!a || a.for !== b.for || a.robot.p !== b.robot.p) return false;
  const near = (x: number, y: number) => Math.abs(x - y) < 0.5;
  const box = (p: TourBox, q: TourBox) => near(p.x, q.x) && near(p.y, q.y) && near(p.w, q.w) && near(p.h, q.h);
  return box(a.spot, b.spot) && box(a.robot, b.robot) && near(a.say.x, b.say.x) && near(a.say.y, b.say.y);
}

/** Aduce elementul în ecran, cu loc pentru robot sub el (ca în model: la mijloc, pe telefon în partea de sus). */
function bringIntoView(el: HTMLElement) {
  const H = window.innerHeight;
  const narrow = window.innerWidth < TOUR_NARROW;
  const rect = el.getBoundingClientRect();
  const height = Math.min(rect.height, narrow ? 120 : 200);
  if (!narrow && rect.top >= 80 && rect.top + height + tourRobotSize(window.innerWidth).h + 40 <= H) return;
  if (typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "start", behavior: "instant" });
  const want = Math.max(80, H * (narrow ? 0.2 : 0.5) - height / 2);
  window.scrollBy({ top: el.getBoundingClientRect().top - want, behavior: "instant" });
}

export function OnboardingTourProvider({ user, children, closeMenu }: {
  user: CurrentUser; children: React.ReactNode; openMenu?: () => void; closeMenu: () => void;
}) {
  const named = useHabiNamed();
  const { pathname } = useLocation();
  // Cadrul dă o funcție nouă la fiecare desenare; ținută într-o referință, efectele ghidului nu repornesc.
  const menu = useRef(closeMenu);
  menu.current = closeMenu;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const load = useServerFn(getGuideProgress);
  const claim = useServerFn(claimGuide);
  const finish = useServerFn(finishGuide);
  const saveAuto = useServerFn(setGuideAutoStart);
  // Operațiile de server pot primi o identitate nouă la fiecare desenare; ținute într-o referință, efectele
  // ghidului (așteptarea unui element, replica de 8 secunde) nu repornesc odată cu pagina.
  const server = useRef({ claim, finish, saveAuto });
  server.current = { claim, finish, saveAuto };
  const { features } = useAiFeatures();
  // Cât Habi arată ceva (turul sau alt ghid), robotul din colț nu propune nimic.
  const showing = useHabiTourActive();
  const corner = useAssistantAvailable();
  const panelOpen = useAssistantOpen();
  const key = useMemo(() => ["onboarding-guides", user.userId], [user.userId]);
  const available = !!user.profile && !user.impersonation;
  const state = useQuery({ queryKey: key, queryFn: () => load(), enabled: available, staleTime: 0, refetchOnWindowFocus: true });
  const guides = useMemo(() => accessibleGuides(implementedGuides, user.role, features).filter(guideIsShown), [user.role, features]);

  const [contextKey, setContextKey] = useState<string | null>(null);
  useEffect(() => {
    const handler = (event: Event) => setContextKey((event as CustomEvent<string>).detail || null);
    window.addEventListener(GUIDE_CONTEXT_EVENT, handler);
    return () => window.removeEventListener(GUIDE_CONTEXT_EVENT, handler);
  }, []);
  useEffect(() => { setContextKey(null); }, [pathname]);
  const contextGuides = useMemo(() => guidesForContext(pathname, contextKey).filter((g) => guides.some((a) => a.id === g.id)), [contextKey, guides, pathname]);
  const pageGuide = useMemo(() => {
    const guide = guideForPath(pathname);
    return guide && guides.some((a) => a.id === guide.id) ? guide : undefined;
  }, [guides, pathname]);
  const current = contextGuides[0] ?? pageGuide;

  const [run, setRun] = useState<Run | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const runRef = useRef(run);
  runRef.current = run;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const sayRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const direction = useRef<1 | -1>(1);
  const returnFocus = useRef<HTMLElement | null>(null);
  const exit = useRef<GuideExit>("done");
  const titleId = useId();
  const textId = useId();
  const steps = useMemo(() => (run ? stepsForUser(run.guide, user.role, features) : []), [run, user.role, features]);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const step = run ? steps[run.index] : undefined;
  const runKey = run && step ? `${run.guide.id}:${step.id}` : "";
  const asking = useTourAsk({ on: !!run, at: runKey, subject: run && step ? `${run.guide.title} – ${step.title}` : null });

  const remember = useCallback((id: string, status: "seen" | "skipped" | "completed") => {
    queryClient.setQueryData(key, (old: GuideState | undefined) => {
      const progress = old?.progress ?? [];
      const previous = progress.find((p) => p.guide_id === id);
      return { autoStart: old?.autoStart ?? true, progress: [...progress.filter((p) => p.guide_id !== id), { guide_id: id, status: previous?.status === "completed" ? "completed" : status }] };
    });
  }, [key, queryClient]);

  const close = useCallback((completed: boolean, how: GuideExit) => {
    const now = runRef.current;
    if (!now) return;
    exit.current = how;
    setRun(null);
    setLayout(null);
    remember(now.guide.id, completed ? "completed" : "skipped");
    void server.current.finish({ data: { guideId: now.guide.id as GuideId, completed } }).catch(() => toast.error("Progresul ghidului nu s-a salvat. Îl poți relua din meniul contului."));
    const back = returnFocus.current;
    returnFocus.current = null;
    // Focusul revine de unde a plecat, după ce replica a dispărut. Venit din tur, îl preia replica turului.
    if (!now.fromTour) setTimeout(() => { if (back?.isConnected) back.focus({ preventScroll: true }); }, 0);
  }, [remember]);
  const launch = useCallback((guide: GuideDefinition, fromTour = false) => {
    if (!fromTour) {
      const focused = document.activeElement;
      returnFocus.current = focused instanceof HTMLElement && focused !== document.body ? focused : null;
    }
    setHabiHint(null);
    setAssistantOpen(false);
    menu.current();
    direction.current = 1;
    exit.current = "done";
    setLayout(null);
    setRun({ guide, index: 0, fromTour });
    // Un ghid văzut la cerere nu mai este propus și de robotul din colț.
    remember(guide.id, "seen");
    void server.current.claim({ data: { guideId: guide.id as GuideId } }).catch(() => {});
  }, [remember]);
  const next = useCallback(() => {
    const now = runRef.current;
    if (!now) return;
    direction.current = 1;
    if (now.index + 1 >= stepsRef.current.length) close(true, "done");
    else setRun({ ...now, index: now.index + 1 });
  }, [close]);
  const prev = useCallback(() => {
    const now = runRef.current;
    if (!now) return;
    if (now.index > 0) {
      direction.current = -1;
      setRun({ ...now, index: now.index - 1 });
    } else if (now.fromTour) close(false, "done"); // înapoi la opțiunea din meniu
    else direction.current = 1; // la primul pas nu există „înapoi”: un element lipsă trimite ghidul înainte
  }, [close]);

  useEffect(() => { setRun(null); setLayout(null); }, [user.userId]);
  // Plecarea de pe pagină (din afara ghidului) îl încheie.
  useEffect(() => {
    const now = runRef.current;
    if (now && !guidePathMatches(now.guide.path, pathname)) close(false, "done");
  }, [close, pathname]);

  // Robotul din colț nu se vede cât ghidul rulează: el este ghidul. Pe telefon pagina primește loc de derulare.
  useEffect(() => {
    setPageGuideActive(!!run);
    if (!run) return;
    document.documentElement.setAttribute("data-habi-tour", "");
    const main = window.innerWidth < TOUR_NARROW ? document.getElementById("continut") : null;
    const before = main?.style.paddingBottom ?? "";
    if (main) main.style.paddingBottom = "70vh";
    return () => {
      document.documentElement.removeAttribute("data-habi-tour");
      setPageGuideActive(false);
      if (main) main.style.paddingBottom = before;
    };
  }, [run?.guide.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- locul zonei, al robotului și al replicii ---------- */
  useLayoutEffect(() => {
    if (!run || !step) {
      // Niciun pas pentru acest utilizator: ghidul se încheie fără mesaj.
      if (run) close(false, "done");
      return;
    }
    let found = false;
    let brought = false;
    // Așteptarea se numără în verificări, nu după ceas: merge la fel și când ceasul paginii e oprit.
    let waited = 0;
    const place = () => {
      const el = visibleTarget(step.selector);
      const say = sayRef.current;
      if (!el || !say) return false;
      if (!brought) {
        brought = true;
        bringIntoView(el);
      }
      const r = el.getBoundingClientRect();
      const result = placeTour({ W: window.innerWidth, H: window.innerHeight, target: { x: r.left, y: r.top, w: r.width, h: r.height }, inMenu: false, say: { w: say.offsetWidth, h: say.offsetHeight } });
      const nextLayout: Layout = { for: runKey, ...result };
      if (!sameLayout(layoutRef.current, nextLayout)) setLayout(nextLayout);
      return true;
    };
    found = place();
    const timer = setInterval(() => {
      found = place() || found;
      waited += TICK_MS;
      // Un pas al cărui element lipsește la acest utilizator se sare, fără mesaj.
      if (!found && waited > GUIDE_MISSING_AFTER_MS) {
        clearInterval(timer);
        if (direction.current === -1) prev();
        if ((direction.current as number) === 1) next();
      }
    }, TICK_MS);
    const again = () => void place();
    window.addEventListener("resize", again);
    window.addEventListener("scroll", again, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener("resize", again);
      window.removeEventListener("scroll", again, true);
    };
  }, [asking.ask.kind, close, next, prev, run?.guide.id, runKey, step?.selector]); // eslint-disable-line react-hooks/exhaustive-deps

  useTourGuard({
    on: !!run,
    layerRef,
    sayRef,
    focusKey: `${runKey}:${asking.ask.kind}`,
    onEscape: () => close(false, "stopped"),
    onNext: next,
    onPrev: prev,
  });

  /* ---------- replica de primă deschidere ---------- */
  const candidate = useMemo(() => {
    if (!available || !state.data) return undefined;
    const data = state.data;
    const allowed = (guide: GuideDefinition) =>
      guideHintAllowed({ guide, autoStart: data.autoStart, progress: data.progress, tourOffered: data.progress.some((row) => row.guide_id === TOUR_ID) });
    return contextGuides.find(allowed) ?? (pageGuide && allowed(pageGuide) ? pageGuide : undefined);
  }, [available, contextGuides, pageGuide, state.data]);
  const candidateSteps = useMemo(() => (candidate ? stepsForUser(candidate, user.role, features) : []), [candidate, features, user.role]);
  const candidateStepsRef = useRef(candidateSteps);
  candidateStepsRef.current = candidateSteps;
  const offering = useRef(false);
  // O singură replică la o deschidere a paginii (sau a filei): următorul ghid al ei se propune la altă vizită.
  const visit = `${pathname}|${contextKey ?? ""}`;
  const hinted = useRef("");
  useEffect(() => {
    if (!candidate || run || showing || !corner || panelOpen || hinted.current === visit) return;
    let cancelled = false;
    let hide: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => {
      // Se propune numai când pagina are ce arăta și nu e nimic deschis peste ea.
      if (cancelled || offering.current || windowOpen() || !candidateStepsRef.current.some((entry) => visibleTarget(entry.selector))) return;
      offering.current = true;
      clearInterval(timer);
      void server.current.claim({ data: { guideId: candidate.id as GuideId } })
        .then((claimed) => {
          if (!claimed) {
            void queryClient.invalidateQueries({ queryKey: key });
            return;
          }
          if (cancelled) {
            // Pagina s-a schimbat între timp: rămâne înregistrat ca văzut, fără replică.
            remember(candidate.id, "seen");
            return;
          }
          hinted.current = visit;
          setHabiHint({ text: GUIDE_HINT_TEXT, start: () => launch(candidate) });
          hide = setTimeout(() => {
            setHabiHint(null);
            remember(candidate.id, "seen");
          }, GUIDE_HINT_MS);
        })
        .catch(() => { /* O propunere neînregistrată nu blochează lucrul. */ })
        .finally(() => { offering.current = false; });
    }, HINT_TICK_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
      if (hide) {
        clearTimeout(hide);
        setHabiHint(null);
        remember(candidate.id, "seen");
      }
    };
  }, [candidate, corner, key, launch, panelOpen, queryClient, remember, run, showing, visit]);

  /* ---------- ce văd celelalte părți ---------- */
  const guideAt = useCallback((path: string) => guides.find((g) => !g.context && guidePathMatches(g.path, path)), [guides]);
  const autoStart = state.data?.autoStart ?? null;
  const api = useMemo<PageGuideApi>(() => {
    const canLaunch = (id: string) => {
      const guide = available ? guides.find((g) => g.id === id) : undefined;
      if (!guide || !guideCanStartFrom(guide, pathname)) return false;
      // Pe pagina lui, un ghid de filă se poate arăta numai dacă fila e deschisă.
      if (guide.context && !stepsForUser(guide, user.role, features).some((entry) => visibleTarget(entry.selector))) return false;
      return true;
    };
    return {
      available,
      guideActive: !!run,
      hasCurrent: available && !!current,
      start: () => { if (available && current) launch(current); },
      hasGuideAt: (path) => available && !!guideAt(path),
      launchAt: (path, options) => {
        const guide = available ? guideAt(path) : undefined;
        if (!guide) return false;
        if (guidePathMatches(guide.path, pathname)) launch(guide, options?.fromTour);
        else void navigate({ to: path as never }).then(() => launch(guide, options?.fromTour));
        return true;
      },
      canLaunch,
      launch: (id) => {
        const guide = guides.find((g) => g.id === id);
        if (!guide || !canLaunch(id)) return false;
        if (guidePathMatches(guide.path, pathname)) launch(guide);
        else void navigate({ to: guide.path as never }).then(() => launch(guide));
        return true;
      },
      exit: () => exit.current,
      autoStart,
      setAutoStart: (enabled) => {
        queryClient.setQueryData(key, (old: GuideState | undefined) => ({ autoStart: enabled, progress: old?.progress ?? [] }));
        void server.current.saveAuto({ data: { enabled } }).catch(() => {
          toast.error("Setarea nu s-a salvat. Încearcă din nou.");
          void queryClient.invalidateQueries({ queryKey: key });
        });
      },
    };
  }, [autoStart, available, current, features, guideAt, guides, key, launch, navigate, pathname, queryClient, run, user.role]);

  const placed = layout?.for === runKey;
  // Până își află locul, replica e nevăzută, dar poate primi focusul.
  const sayStyle = placed && layout ? { left: layout.say.x, top: layout.say.y } : { left: 0, top: 0, opacity: 0, animation: "none", pointerEvents: "none" as const };
  const last = !!run && run.index === steps.length - 1;
  const ask = asking.ask;

  return (
    <PageGuideContext.Provider value={api}>
      {children}
      {run && step && typeof document !== "undefined"
        ? createPortal(
            <div ref={layerRef} className="tr-layer" data-habi-tour-layer data-guide={run.guide.id} data-guide-step={step.id}>
              {placed && layout ? <div className="tr-spot" style={{ left: layout.spot.x, top: layout.spot.y, width: layout.spot.w, height: layout.spot.h }} /> : <div className="tr-shade" />}
              <div
                className="tr-gd"
                data-point={layout?.robot.p ?? "l"}
                style={layout ? { left: layout.robot.x, top: layout.robot.y, width: layout.robot.w } : { left: window.innerWidth - 150, top: window.innerHeight - 170, width: tourRobotSize(window.innerWidth).w }}
              >
                <MyHabi key={layout?.robot.p ?? "l"} point={layout?.robot.p ?? "l"} />
              </div>
              <div key={runKey} ref={sayRef} className="tr-say" role="dialog" aria-labelledby={titleId} aria-describedby={textId} style={sayStyle} data-tour-say={step.id}>
                <small>
                  {run.guide.title}
                  <span className="tr-pg" role="img" aria-label={tourCopy.stepCount(run.index + 1, steps.length)}>
                    {steps.map((entry, index) => <i key={entry.id} className={index <= run.index ? "d" : undefined} />)}
                  </span>
                </small>
                <button type="button" className="tr-x" aria-label={run.fromTour ? tourCopy.stop : tourCopy.pageStop} onClick={() => close(false, "stopped")}>×</button>
                <h2 id={titleId}>{named(step.title)}</h2>
                <p id={textId}>{named(step.text)}</p>
                {ask.kind === "form" ? (
                  <form className="tr-ask" onSubmit={(event) => void asking.submit(event)}>
                    <input name="q" aria-label={tourCopy.askLabel} placeholder={tourCopy.askHint} maxLength={500} autoComplete="off" />
                    <button type="submit" className="hb-gb">{tourCopy.askSend}</button>
                  </form>
                ) : null}
                {ask.kind === "wait" ? <p className="tr-ans" role="status">{tourCopy.askWait}</p> : null}
                {ask.kind === "answer" ? <p className="tr-ans" role="status" tabIndex={-1}>{ask.text}</p> : null}
                <div className="tr-rw">
                  {run.index > 0 || run.fromTour ? <button type="button" className="hb-ghost" onClick={prev}>{tourCopy.prev}</button> : null}
                  <button type="button" className="hb-gb" data-primary onClick={next}>{last ? (run.fromTour ? tourCopy.pageBack : tourCopy.pageDone) : tourCopy.next}</button>
                  {ask.kind === "none" && asking.canAsk ? <button type="button" className="tr-lk" onClick={asking.open}>{tourCopy.ask}</button> : null}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </PageGuideContext.Provider>
  );
}
