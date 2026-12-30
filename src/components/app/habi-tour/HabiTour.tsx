/**
 * TR1 — Turul aplicației ghidat de Habi (modelul aprobat `docs/model-tur.md`, varianta web).
 * Habi ales de utilizator merge la fiecare opțiune din meniu și din bara de sus și o arată cu mâna.
 * Turul doar arată: nu salvează, nu trimite, nu publică și nu șterge nimic, iar clicurile din pagină sunt oprite cât rulează.
 * Regulile (părți, texte, poziții, pornire) sunt în `src/lib/habi-tour/tour.ts`; progresul stă pe server, pe părți.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import type { CurrentUser } from "@/hooks/use-session";
import type { NavGroup } from "@/components/app/AppSidebar";
import { HbIcon, type HbGlyph } from "@/components/icons/HbIcon";
import { HB_GLYPHS } from "@/components/icons/hb-glyphs";
import { MyHabi } from "@/components/habi/habi-look-context";
import { useOnboardingTour } from "@/components/app/OnboardingTour";
import { setAssistantOpen, useAssistantAvailable } from "@/components/app/ai-bubble/assistant-store";
import { rememberConversation, rememberedConversation } from "@/components/app/ai-bubble/current-conversation";
import { getGuideProgress } from "@/lib/onboarding.functions";
import { claimHabiTour, markHabiTour } from "@/lib/habi-tour/habi-tour.functions";
import { sendAiMessage } from "@/lib/ai/ai.functions";
import { getMyAiCredits } from "@/lib/ai/credits/credits.functions";
import {
  TOUR_ID,
  TOUR_ROW_ID,
  buildTour,
  placeTour,
  placeTourBreak,
  tourCopy,
  tourOffer,
  tourPartProgressId,
  tourPartsDone,
  tourQuestion,
  tourRobotSize,
  tourStepCount,
  optionsLabel,
  type TourBox,
  type TourKey,
  type TourPoint,
  type TourProgressId,
  type TourProgressRow,
} from "@/lib/habi-tour/tour";
import { HabiTourContext, type HabiTourApi } from "./tour-context";
import { setHabiTourActive, useHabiTourRequests } from "./tour-store";

type Ask = { kind: "none" } | { kind: "form" } | { kind: "wait" } | { kind: "answer"; text: string };
type Phase =
  | { kind: "off" }
  | { kind: "welcome"; end: boolean }
  | { kind: "step"; part: number; step: number }
  | { kind: "break"; part: number }
  /** „Arată pagina”: ghidul paginii rulează, turul așteaptă la aceeași opțiune. */
  | { kind: "page"; part: number; step: number };

type GuideState = { autoStart: boolean; progress: TourProgressRow[] };
type Layout = { for: string; spot: TourBox | null; robot: TourBox & { p: TourPoint | null }; say: { x: number; y: number } };

/** Sub această lățime meniul este cel mobil, deschis din buton. */
const MENU_SHEET_BELOW = 768;
/** Cât așteaptă turul o opțiune care nu e (încă) pe ecran înainte să treacă mai departe. */
const MISSING_AFTER_MS = 1600;
const TICK_MS = 150;

function visible(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}
/** Opțiunea de pe ecran: rândul din meniul vizibil (lat, restrâns sau mobil) ori elementul din bara de sus. */
export function findTourTarget(key: string): HTMLElement | null {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-tour-key="${key}"]`)).find(visible) ?? null;
}
/** O fereastră, un meniu sau un ghid deschis: turul nu pornește singur peste ele. */
function windowOpen(): boolean {
  return Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [data-guide]')).some(
    (el) => !el.closest("[data-habi-tour-layer]") && el.getAttribute("data-state") !== "closed",
  );
}
function sameLayout(a: Layout | null, b: Layout): boolean {
  if (!a || a.for !== b.for || a.robot.p !== b.robot.p) return false;
  const near = (x: number, y: number) => Math.abs(x - y) < 0.5;
  const box = (p: TourBox | null, q: TourBox | null) => (!p || !q ? p === q : near(p.x, q.x) && near(p.y, q.y) && near(p.w, q.w) && near(p.h, q.h));
  return box(a.spot, b.spot) && box(a.robot, b.robot) && near(a.say.x, b.say.x) && near(a.say.y, b.say.y);
}

function PartIcon({ icon }: { icon: TourKey }) {
  if (icon === "habi") return <span className="hb-ic-habi" aria-hidden><MyHabi full={false} still /></span>;
  return <HbIcon glyph={icon in HB_GLYPHS ? (icon as HbGlyph) : "hom"} size="s" />;
}

export function HabiTourProvider({
  user,
  groups,
  enabled = true,
  openMenu,
  closeMenu,
  children,
}: {
  user: CurrentUser;
  /** Meniul real al utilizatorului: rolul și funcțiile oprite pe agenție sunt deja aplicate. */
  groups: NavGroup[];
  /** Turul există numai în platforma agenției. */
  enabled?: boolean;
  openMenu: () => void;
  closeMenu: () => void;
  children: ReactNode;
}) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const queryClient = useQueryClient();
  const guides = useOnboardingTour();
  const habi = useAssistantAvailable();
  const load = useServerFn(getGuideProgress);
  const claim = useServerFn(claimHabiTour);
  const mark = useServerFn(markHabiTour);
  const send = useServerFn(sendAiMessage);
  const loadCredits = useServerFn(getMyAiCredits);

  // Cadrul dă funcții noi la fiecare desenare; turul le ține într-o referință ca efectele lui să nu repornească.
  const menu = useRef({ open: openMenu, close: closeMenu });
  menu.current = { open: openMenu, close: closeMenu };
  const eligible = enabled && !!user.profile && !user.impersonation && !!user.organization;
  const key = useMemo(() => ["onboarding-guides", user.userId], [user.userId]);
  const state = useQuery({ queryKey: key, queryFn: () => load(), enabled: eligible, staleTime: 0, refetchOnWindowFocus: true });
  const parts = useMemo(() => buildTour({ menu: groups, habi }), [groups, habi]);
  const total = tourStepCount(parts);
  const done = useMemo(() => tourPartsDone(state.data?.progress ?? []), [state.data]);
  const firstName = (user.profile?.full_name ?? "").trim().split(/\s+/)[0] ?? "";

  const [phase, setPhase] = useState<Phase>({ kind: "off" });
  const [ask, setAsk] = useState<Ask>({ kind: "none" });
  const [layout, setLayout] = useState<Layout | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const partsRef = useRef(parts);
  partsRef.current = parts;
  const sayRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const direction = useRef<1 | -1>(1);
  const returnFocus = useRef<HTMLElement | null>(null);
  const openedMenu = useRef(false);
  const padded = useRef<{ el: HTMLElement; value: string }[]>([]);
  const scrolledFor = useRef("");
  const starting = useRef(false);
  const titleId = useId();
  const textId = useId();

  const on = phase.kind === "welcome" || phase.kind === "step" || phase.kind === "break";
  const current = phase.kind === "step" || phase.kind === "page" ? parts[phase.part]?.steps[phase.step] : undefined;
  const phaseKey = phase.kind === "step" ? `step:${phase.part}:${phase.step}` : phase.kind === "break" ? `break:${phase.part}` : phase.kind;

  /* ---------- progresul ---------- */
  const remember = useCallback(
    (id: string, status: "seen" | "skipped" | "completed") => {
      queryClient.setQueryData(key, (old: GuideState | undefined) => {
        const progress = old?.progress ?? [];
        const before = progress.find((row) => row.guide_id === id);
        return { autoStart: old?.autoStart ?? true, progress: [...progress.filter((row) => row.guide_id !== id), { guide_id: id, status: before?.status === "completed" ? "completed" : status }] };
      });
    },
    [key, queryClient],
  );
  const save = useCallback(
    (id: TourProgressId, completed: boolean) => {
      remember(id, completed ? "completed" : "skipped");
      void mark({ data: { id, completed } }).catch(() => toast.error("Progresul turului nu s-a salvat. Îl poți relua din meniul contului."));
    },
    [mark, remember],
  );

  /* ---------- pornire și oprire ---------- */
  const restoreMenu = useCallback(() => {
    for (const { el, value } of padded.current) el.style.paddingBottom = value;
    padded.current = [];
    if (openedMenu.current) menu.current.close();
    openedMenu.current = false;
  }, []);
  const stop = useCallback(() => {
    setPhase({ kind: "off" });
    setAsk({ kind: "none" });
    setLayout(null);
    restoreMenu();
    const back = returnFocus.current;
    returnFocus.current = null;
    // Focusul revine de unde a plecat, după ce stratul turului a dispărut.
    setTimeout(() => {
      if (back?.isConnected) back.focus({ preventScroll: true });
    }, 0);
  }, [restoreMenu]);
  const openWelcome = useCallback((end = false) => {
    if (phaseRef.current.kind === "off" || phaseRef.current.kind === "page") {
      const focused = document.activeElement;
      returnFocus.current = focused instanceof HTMLElement && focused !== document.body ? focused : null;
    }
    setAssistantOpen(false);
    setAsk({ kind: "none" });
    setLayout(null);
    setPhase({ kind: "welcome", end });
  }, []);
  const goTo = useCallback((part: number, step: number, dir: 1 | -1 = 1) => {
    direction.current = dir;
    setAsk({ kind: "none" });
    setPhase({ kind: "step", part, step });
  }, []);

  const next = useCallback(() => {
    const now = phaseRef.current;
    if (now.kind !== "step") return;
    const list = partsRef.current;
    const part = list[now.part];
    if (!part) return stop();
    if (now.step < part.steps.length - 1) return goTo(now.part, now.step + 1, 1);
    // Partea e gata: se ține minte pe server, deci turul continuă și pe alt calculator.
    save(tourPartProgressId(part.id), true);
    if (now.part >= list.length - 1) {
      save(TOUR_ID, true);
      setAsk({ kind: "none" });
      setLayout(null);
      restoreMenu();
      setPhase({ kind: "welcome", end: true });
      return;
    }
    setAsk({ kind: "none" });
    setPhase({ kind: "break", part: now.part });
  }, [goTo, restoreMenu, save, stop]);
  const prev = useCallback(() => {
    const now = phaseRef.current;
    const list = partsRef.current;
    if (now.kind === "break") return goTo(now.part, (list[now.part]?.steps.length ?? 1) - 1, -1);
    if (now.kind !== "step") return;
    if (now.step > 0) return goTo(now.part, now.step - 1, -1);
    if (now.part > 0) return goTo(now.part - 1, (list[now.part - 1]?.steps.length ?? 1) - 1, -1);
    // La prima opțiune nu există „înapoi”: o opțiune lipsă trimite turul înainte.
    direction.current = 1;
  }, [goTo]);
  const startTour = useCallback(() => {
    const list = partsRef.current;
    const first = list.findIndex((part) => !done.has(part.id));
    goTo(first < 0 ? 0 : first, 0);
  }, [done, goTo]);
  const later = useCallback(() => {
    // „Mai târziu” rămâne înregistrat: turul nu mai pornește singur.
    save(TOUR_ID, false);
    stop();
  }, [save, stop]);

  // Pornirea automată: o dată pe utilizator, pe Acasă, niciodată peste o fereastră deschisă sau peste un ghid.
  const offer = tourOffer({ state: state.data ?? null, pathname, eligible, hasSteps: total > 0 });
  useEffect(() => {
    if (offer !== "auto" || phase.kind !== "off" || guides.guideActive) return;
    let cancelled = false;
    const attempt = async () => {
      if (cancelled || starting.current || windowOpen()) return;
      starting.current = true;
      try {
        const claimed = await claim();
        remember(TOUR_ID, "seen");
        if (claimed && !cancelled && phaseRef.current.kind === "off" && !windowOpen()) openWelcome();
      } catch {
        // O pornire neînregistrată nu blochează lucrul; se încearcă din nou la următoarea intrare pe Acasă.
      } finally {
        starting.current = false;
      }
    };
    const timer = setInterval(() => void attempt(), 700);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [claim, guides.guideActive, offer, openWelcome, phase.kind, remember]);

  // Cereri din afară: meniul contului, „fă-mi un tur” scris lui Habi.
  const requests = useHabiTourRequests();
  const seenRequests = useRef(requests);
  useEffect(() => {
    if (requests === seenRequests.current) return;
    seenRequests.current = requests;
    if (eligible && total > 0) openWelcome();
  }, [eligible, openWelcome, requests, total]);

  // Robotul din colț nu se vede cât rulează turul: el este ghidul.
  useEffect(() => {
    setHabiTourActive(on);
    if (!on) return;
    document.documentElement.setAttribute("data-habi-tour", "");
    return () => {
      document.documentElement.removeAttribute("data-habi-tour");
      setHabiTourActive(false);
    };
  }, [on]);
  useEffect(() => () => restoreMenu(), [restoreMenu]);
  useEffect(() => {
    setPhase({ kind: "off" });
  }, [user.userId]);

  // „Arată pagina”: turul așteaptă cât rulează ghidul paginii, apoi continuă de la aceeași opțiune.
  const pageGuideSeen = useRef(false);
  useEffect(() => {
    if (phase.kind !== "page") return;
    if (guides.guideActive) {
      pageGuideSeen.current = true;
      return;
    }
    const resume = () => {
      const now = phaseRef.current;
      if (now.kind === "page") goTo(now.part, now.step);
    };
    if (pageGuideSeen.current) return resume();
    const timer = setTimeout(resume, 4000);
    return () => clearTimeout(timer);
  }, [goTo, guides.guideActive, phase.kind]);
  const showPage = useCallback(() => {
    const now = phaseRef.current;
    const step = now.kind === "step" ? partsRef.current[now.part]?.steps[now.step] : undefined;
    if (now.kind !== "step" || !step?.to) return;
    pageGuideSeen.current = false;
    restoreMenu();
    setLayout(null);
    setPhase({ kind: "page", part: now.part, step: now.step });
    if (!guides.launchAt(step.to)) goTo(now.part, now.step);
  }, [goTo, guides, restoreMenu]);

  /* ---------- locul zonei, al robotului și al replicii ---------- */
  const place = useCallback(() => {
    const now = phaseRef.current;
    const say = sayRef.current;
    if (!say) return false;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const size = { w: say.offsetWidth, h: say.offsetHeight };
    if (now.kind === "step") {
      const step = partsRef.current[now.part]?.steps[now.step];
      const el = step ? findTourTarget(step.key) : null;
      if (!step || !el) return false;
      const id = `step:${now.part}:${now.step}`;
      const menu = el.closest<HTMLElement>(".hb-nav");
      if (scrolledFor.current !== id) {
        scrolledFor.current = id;
        // Meniul se derulează singur până la opțiune; pe telefon primește loc jos ca și ultima opțiune să ajungă la mijloc.
        if (menu) {
          if (W < MENU_SHEET_BELOW && !padded.current.some((entry) => entry.el === menu)) {
            padded.current.push({ el: menu, value: menu.style.paddingBottom });
            menu.style.paddingBottom = "55vh";
          }
          const a = el.getBoundingClientRect();
          const b = menu.getBoundingClientRect();
          menu.scrollTop += a.top + a.height / 2 - b.top - b.height * 0.5;
        }
        const icon = el.querySelector(".hb-ic");
        if (icon) {
          icon.classList.remove("hb-go");
          void (icon as HTMLElement).offsetWidth;
          icon.classList.add("hb-go");
        }
      }
      const r = el.getBoundingClientRect();
      const result = placeTour({ W, H, target: { x: r.left, y: r.top, w: r.width, h: r.height }, inMenu: !!el.closest(".hb-menu"), say: size });
      const nextLayout: Layout = { for: id, spot: result.spot, robot: result.robot, say: result.say };
      if (!sameLayout(layoutRef.current, nextLayout)) setLayout(nextLayout);
      return true;
    }
    if (now.kind === "break") {
      const before = layoutRef.current;
      const robotSize = tourRobotSize(W);
      const robot = before ? { ...before.robot, ...robotSize } : { x: W - 150, y: H - 170, ...robotSize };
      const fixed = { ...robot, x: Math.max(6, Math.min(robot.x, W - robot.w - 6)), y: Math.max(6, Math.min(robot.y, H - robot.h - 6)) };
      const result = placeTourBreak({ W, H, robot: fixed, say: size });
      const nextLayout: Layout = { for: `break:${now.part}`, spot: before?.spot ?? null, robot: { ...fixed, ...result.robot, p: null }, say: result.say };
      if (!sameLayout(layoutRef.current, nextLayout)) setLayout(nextLayout);
      return true;
    }
    return false;
  }, []);

  // La fiecare opțiune: meniul mobil se deschide pentru rândurile din meniu și se închide pentru bara de sus.
  useLayoutEffect(() => {
    if (phase.kind !== "step" || !current) return;
    if (window.innerWidth < MENU_SHEET_BELOW) {
      if (current.place === "menu") {
        openedMenu.current = true;
        menu.current.open();
      } else menu.current.close();
    }
  }, [current, phase.kind, phaseKey]);
  useLayoutEffect(() => {
    if (phase.kind !== "step" && phase.kind !== "break") return;
    let found = place();
    const startedAt = Date.now();
    const timer = setInterval(() => {
      found = place() || found;
      // O opțiune care lipsește de pe ecran se sare, fără eroare.
      if (!found && phaseRef.current.kind === "step" && Date.now() - startedAt > MISSING_AFTER_MS) {
        clearInterval(timer);
        // Înapoi peste o opțiune lipsă; de la prima opțiune, `prev` întoarce direcția și turul merge înainte.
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
  }, [next, phase.kind, phaseKey, place, prev, ask.kind]);

  /* ---------- tastatura, focusul și clicurile din pagină ---------- */
  const focusSay = useCallback(() => {
    const say = sayRef.current;
    if (!say) return;
    const target = say.querySelector<HTMLElement>("input") ?? say.querySelector<HTMLElement>("[data-primary]") ?? say.querySelector<HTMLElement>("button");
    target?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (on) focusSay();
  }, [ask.kind, focusSay, on, phaseKey]);

  const jumpTo = useCallback(
    (key: string) => {
      const list = partsRef.current;
      for (let part = 0; part < list.length; part += 1) {
        const step = list[part]?.steps.findIndex((entry) => entry.key === key) ?? -1;
        if (step >= 0) return goTo(part, step);
      }
    },
    [goTo],
  );
  useEffect(() => {
    if (!on) return;
    const inside = (target: EventTarget | null) => target instanceof Node && !!layerRef.current?.contains(target);
    // Turul nu părăsește pagina: orice apăsare din afara replicii este oprită; pe o opțiune, Habi merge la ea.
    const block = (event: Event) => {
      if (inside(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.type !== "click" || !(event.target instanceof Element)) return;
      const option = event.target.closest<HTMLElement>("[data-tour-key]");
      const optionKey = option?.getAttribute("data-tour-key");
      if (optionKey) jumpTo(optionKey);
    };
    const onKey = (event: KeyboardEvent) => {
      const now = phaseRef.current;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (now.kind === "welcome" && !now.end) later();
        else stop();
        return;
      }
      if (event.key === "Tab") {
        // Focusul rămâne în replică.
        const items = Array.from(sayRef.current?.querySelectorAll<HTMLElement>("button, input, a[href]") ?? []).filter((el) => !el.hasAttribute("disabled"));
        const first = items[0];
        const last = items[items.length - 1];
        if (!first || !last) return;
        const active = document.activeElement;
        event.stopPropagation();
        if (!inside(active)) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        } else if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        }
        return;
      }
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if (typing) return;
      if (!inside(event.target)) {
        // Tastele nu ajung la pagina de dedesubt cât rulează turul.
        event.stopPropagation();
        if (event.key === "Enter" || event.key === " ") event.preventDefault();
      }
      if (now.kind !== "step" && now.kind !== "break") return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        if (now.kind === "break") goTo(now.part + 1, 0);
        else next();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        prev();
      }
    };
    const onFocus = (event: FocusEvent) => {
      if (!inside(event.target)) focusSay();
    };
    const mouse = ["pointerdown", "mousedown", "click", "dblclick", "contextmenu"] as const;
    for (const type of mouse) window.addEventListener(type, block, true);
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocus);
    return () => {
      for (const type of mouse) window.removeEventListener(type, block, true);
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus);
    };
  }, [focusSay, goTo, jumpTo, later, next, on, prev, stop]);

  /* ---------- „Am o întrebare” ---------- */
  const credits = useQuery({ queryKey: ["ai-credits", "mine"], queryFn: () => loadCredits(), enabled: on && habi, staleTime: 60_000 });
  // Asistent oprit sau credite terminate: butonul nu apare. Textele turului sunt fixe și nu consumă credite.
  const canAsk = habi && !(credits.data && credits.data.used >= credits.data.limit);
  const question = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    if (text === "" || !current || ask.kind !== "form") return;
    const at = phaseKey;
    setAsk({ kind: "wait" });
    let answer: string = tourCopy.askFailed;
    try {
      const conversationId = rememberedConversation();
      const known = conversationId && /^[0-9a-f-]{36}$/i.test(conversationId) ? conversationId : null;
      const response = await send({
        data: { message: tourQuestion(current.title, text), conversationId: known, newConversationId: known ? null : crypto.randomUUID(), propertyId: null, leadId: null, contactId: null, home: false, shortcut: null },
      });
      if (response.conversationId) rememberConversation(response.conversationId);
      if (response.status === "ok") answer = [response.answer, response.run?.status === "suspended" ? tourCopy.askProposal : ""].filter(Boolean).join("\n\n");
      else if (response.message) answer = response.message;
      void queryClient.invalidateQueries({ queryKey: ["ai", "conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["ai-credits", "mine"] });
    } catch {
      // Rămâne mesajul fix; turul continuă.
    }
    if (phaseRef.current.kind === "step" && `step:${phaseRef.current.part}:${phaseRef.current.step}` === at) setAsk({ kind: "answer", text: answer });
  };

  /* ---------- rândul de pe Acasă și ce văd celelalte părți ---------- */
  const api = useMemo<HabiTourApi>(
    () => ({
      available: eligible && total > 0,
      open: () => openWelcome(),
      row: offer === "row" && phase.kind === "off",
      startFromRow: () => {
        save(TOUR_ID, false);
        openWelcome();
      },
      dismissRow: () => save(TOUR_ROW_ID, false),
    }),
    [eligible, offer, openWelcome, phase.kind, save, total],
  );

  const part = phase.kind === "step" || phase.kind === "break" ? parts[phase.part] : undefined;
  const nextPart = phase.kind === "break" ? parts[phase.part + 1] : undefined;
  const placed = layout?.for === phaseKey;
  // Până își află locul, replica e nevăzută, dar poate primi focusul (cu `visibility: hidden` nu l-ar primi).
  const sayStyle = placed && layout ? { left: layout.say.x, top: layout.say.y } : { left: 0, top: 0, opacity: 0, animation: "none", pointerEvents: "none" as const };
  const hasBack = phase.kind === "step" && (phase.part > 0 || phase.step > 0);
  const hasPage = phase.kind === "step" && !!current?.to && guides.hasGuideAt(current.to);
  const askButton = ask.kind === "none" && canAsk ? <button type="button" className="tr-lk" onClick={() => setAsk({ kind: "form" })}>{tourCopy.ask}</button> : null;
  const started = done.size > 0;

  return (
    <HabiTourContext.Provider value={api}>
      {children}
      {on && typeof document !== "undefined"
        ? createPortal(
            <div ref={layerRef} className="tr-layer" data-habi-tour-layer data-phase={phase.kind}>
              {phase.kind === "welcome" ? (
                <>
                  <div className="tr-shade" />
                  <div ref={sayRef} className="tr-say tr-wel" role="dialog" aria-label={tourCopy.title} aria-describedby={textId} data-tour-say="welcome">
                    <MyHabi key={phase.end ? "ok" : "hi"} state={phase.end ? "ok" : "hi"} />
                    <div>
                      <h1 id={titleId}>{phase.end ? tourCopy.done : started ? tourCopy.again : tourCopy.hello(firstName)}</h1>
                      <p id={textId}>{phase.end ? tourCopy.outro : tourCopy.intro(total)}</p>
                      {parts.map((entry, index) => (
                        <button key={entry.id} type="button" className="tr-cp hb-h" data-part={entry.id} onClick={() => goTo(index, 0)}>
                          <PartIcon icon={entry.icon} />
                          <span>{entry.title}</span>
                          <span className={done.has(entry.id) ? "ok" : undefined}>{done.has(entry.id) ? tourCopy.seen : optionsLabel(entry.steps.length)}</span>
                        </button>
                      ))}
                      <div className="tr-rw">
                        {phase.end ? (
                          <button type="button" className="hb-gb" data-primary onClick={stop}>{tourCopy.work}</button>
                        ) : (
                          <>
                            <button type="button" className="hb-gb" data-primary onClick={startTour}>{tourCopy.start}</button>
                            <button type="button" className="hb-ghost" onClick={later}>{tourCopy.later}</button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {layout?.spot ? <div className="tr-spot" style={{ left: layout.spot.x, top: layout.spot.y, width: layout.spot.w, height: layout.spot.h }} /> : <div className="tr-shade" />}
                  <div
                    className="tr-gd"
                    data-point={layout?.robot.p ?? "ok"}
                    style={layout ? { left: layout.robot.x, top: layout.robot.y, width: layout.robot.w } : { left: window.innerWidth - 150, top: window.innerHeight - 170, width: tourRobotSize(window.innerWidth).w }}
                  >
                    {phase.kind === "break" ? <MyHabi key="ok" state="ok" /> : <MyHabi key={layout?.robot.p ?? "l"} point={layout?.robot.p ?? "l"} />}
                  </div>
                  {phase.kind === "break" && part ? (
                    <div key={phaseKey} ref={sayRef} className="tr-say" role="dialog" aria-labelledby={titleId} aria-describedby={textId} style={sayStyle} data-tour-say="break">
                      <small>{tourCopy.partCount(phase.part + 1, parts.length)}</small>
                      <h2 id={titleId}>{tourCopy.partDone(part.title)}</h2>
                      <p id={textId}>{nextPart ? tourCopy.partNext(nextPart.title, nextPart.steps.length) : ""}</p>
                      <div className="tr-rw">
                        <button type="button" className="hb-gb" data-primary onClick={() => goTo(phase.part + 1, 0)}>{tourCopy.go}</button>
                        <button type="button" className="hb-ghost" onClick={stop}>{tourCopy.halt}</button>
                      </div>
                    </div>
                  ) : null}
                  {phase.kind === "step" && part && current ? (
                    <div key={phaseKey} ref={sayRef} className="tr-say" role="dialog" aria-labelledby={titleId} aria-describedby={textId} style={sayStyle} data-tour-say={current.key}>
                      <small>
                        {part.title}
                        <span className="tr-pg" role="img" aria-label={tourCopy.stepCount(phase.step + 1, part.steps.length)}>
                          {part.steps.map((entry, index) => <i key={entry.key} className={index <= phase.step ? "d" : undefined} />)}
                        </span>
                      </small>
                      <button type="button" className="tr-x" aria-label={tourCopy.stop} onClick={stop}>×</button>
                      <h2 id={titleId}>{current.title}</h2>
                      <p id={textId}>{current.text}</p>
                      {ask.kind === "form" ? (
                        <form className="tr-ask" onSubmit={(event) => void question(event)}>
                          <input name="q" aria-label={tourCopy.askLabel} placeholder={tourCopy.askHint} maxLength={500} autoComplete="off" />
                          <button type="submit" className="hb-gb">{tourCopy.askSend}</button>
                        </form>
                      ) : null}
                      {ask.kind === "wait" ? <p className="tr-ans" role="status">{tourCopy.askWait}</p> : null}
                      {ask.kind === "answer" ? <p className="tr-ans" role="status" tabIndex={-1}>{ask.text}</p> : null}
                      <div className="tr-rw">
                        {hasBack ? <button type="button" className="hb-ghost" onClick={prev}>{tourCopy.prev}</button> : null}
                        <button type="button" className="hb-gb" data-primary onClick={next}>{tourCopy.next}</button>
                        {hasPage ? null : askButton}
                      </div>
                      {hasPage ? (
                        <div className="tr-rw tr-rw-2">
                          <button type="button" className="tr-lk" onClick={showPage}>{tourCopy.page}</button>
                          {askButton}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </div>,
            document.body,
          )
        : null}
    </HabiTourContext.Provider>
  );
}
