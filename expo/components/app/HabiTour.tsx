import { router, usePathname } from "expo-router";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, BackHandler, type GestureResponderEvent, type LayoutChangeEvent, Pressable, ScrollView, StyleSheet, View, type ViewInstance } from "react-native";
import Animated, { cancelAnimation, Easing, type SharedValue, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MyHabi } from "@/components/app/Habi";
import { HomeIcon, useIconClock } from "@/components/app/HomeIcon";
import { Text } from "@/components/ui/Text";
import type { AiOverview } from "@/lib/ai";
import { useLaunch, useMyHabi } from "@/lib/habi-look-store";
import {
  buildPhoneTour, onTourHome, optionsLabel, placePhoneBreak, placePhoneTour, TOUR_MOTION, TOUR_PAINT, TOUR_ROBOT, tourCopy, tourFirstName, tourForAccount, type TourBox, type TourLayout, type TourPart, type TourPartId,
  tourPartsDone, tourSaid, tourSayMaxHeight, tourSayWidth, tourScrollOffset, type TourServer, tourStartPart, tourStartsItself, tourStepAt, tourStepCount, type TourStep,
} from "@/lib/habi-tour";
import { closeTour, hasTarget, measureNode, measureTarget, openTour, setTourTarget, showTour, tourScroll, useTour } from "@/lib/habi-tour-store";
import { homeGrid } from "@/lib/home-grid";
import { HOME_ICON_OF } from "@/lib/home-icons";
import { useReduceMotion } from "@/lib/motion";
import { isSampleData } from "@/lib/sample-data";
import { useStore } from "@/lib/store";
import { BAR_ITEMS } from "@/lib/tabs";
import { brand, useAppColorScheme, useChrome, useThemeColors } from "@/lib/theme";
import { useWorkspace } from "@/lib/use-workspace";
import { cn } from "@/lib/utils";
import { useHabiNamed } from "@/lib/use-habi-name";

// „Turul cu Habi” on the phone, as the approved model draws its „Telefon” variant (docs/model-tur.md): the first
// screen with the five parts, the highlight around an icon, the account's own Habi under it pointing up, or above the
// bottom bar pointing down, the words, the pause between parts and the end. The tour only shows: it saves, sends,
// publishes and deletes nothing. Its rules are pure, in lib/habi-tour.ts.

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const same = (a: TourBox, b: TourBox) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;
const curve = (c: readonly [number, number, number, number] | readonly number[]) => Easing.bezier(c[0] ?? 0, c[1] ?? 0, c[2] ?? 1, c[3] ?? 1);

/**
 * In front of Acasă: starts the tour once per account, after „Alege-ți asistentul”, and opens it again when Cont
 * asks. Away from Acasă (the conversation opened by „Am o întrebare”) the tour waits and goes on at the return.
 */
export function HabiTourGate({ signedIn }: { signedIn: boolean }) {
  const store = useStore();
  const pathname = usePathname();
  const workspace = useWorkspace();
  const launch = useLaunch();
  const tour = useTour();
  const profile = store.profile;
  const userId = signedIn ? profile?.userId : undefined;
  const habi = useMyHabi(userId);
  const sample = isSampleData();
  const home = onTourHome(pathname);
  const candidate = Boolean(userId) && tourForAccount(workspace, profile?.isPlatformAdmin);
  const { fetchHabiTour, markHabiTour, fetchAiOverview } = store;

  // What the CRM knows of this account's tour. A server older than the tour answers nothing: it never starts by itself.
  const [server, setServer] = useState<{ userId: string; value: TourServer } | null>(null);
  const [overview, setOverview] = useState<AiOverview | null>(null);
  useEffect(() => {
    if (!candidate || !userId) return;
    let live = true;
    fetchHabiTour()
      .then((value) => (live ? setServer({ userId, value }) : undefined))
      .catch(() => (live ? setServer({ userId, value: null }) : undefined));
    return () => {
      live = false;
    };
  }, [candidate, userId, fetchHabiTour]);
  // The grid as Acasă shows it: Studio AI and Floor Planner leave it when the agency has them switched off.
  useEffect(() => {
    if (!candidate || !home) return;
    let live = true;
    fetchAiOverview()
      .then((answer) => (live ? setOverview(answer) : undefined))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [candidate, home, userId, tour.asked, fetchAiOverview]);

  const known = server && server.userId === userId ? server.value : null;
  const isAdmin = profile?.isAdmin === true || sample;
  const parts = useMemo(() => buildPhoneTour({ corner: overview?.assistantEnabled !== false, groups: homeGrid({ isAdmin, ai: overview }), bar: BAR_ITEMS }), [isAdmin, overview]);
  const [seen, setSeen] = useState<TourPartId[]>([]);
  useEffect(() => setSeen([]), [userId]);
  const done = useMemo(() => tourPartsDone(parts, [...(known?.done ?? []), ...seen]), [parts, known, seen]);

  const mark = useCallback(
    (input: Parameters<typeof markHabiTour>[0]) => {
      if (!userId) return;
      // Kept by the CRM; when it does not get through, the tour goes on and only this progress is not remembered.
      markHabiTour(input)
        .then((value) => setServer({ userId, value }))
        .catch(() => undefined);
    },
    [userId, markHabiTour],
  );

  // „Alege-ți asistentul” comes first: an account that will be asked has not answered yet.
  const habiAnswered = habi.known ? habi.asked || overview?.assistantEnabled === false : true;
  const starts = tourStartsItself({
    server: known,
    workspace,
    platformAdmin: profile?.isPlatformAdmin === true,
    hasAgency: profile?.hasAgency ?? Boolean(profile?.agencyName),
    habiAnswered: habiAnswered && overview !== null,
    openedFromNotification: launch.fromNotification,
    sample,
    pathname,
    hasSteps: tourStepCount(parts) > 0,
    shown: tour.shown,
  });
  useEffect(() => {
    if (!starts) return;
    openTour();
    mark({ mark: "started" });
  }, [starts, mark]);

  // From Cont: opened once Acasă is on screen again.
  const answered = useRef(tour.asked);
  useEffect(() => {
    if (tour.asked === answered.current || !home || !candidate) return;
    answered.current = tour.asked;
    openTour();
  }, [tour.asked, home, candidate]);

  // The administrator's interface has no tour; leaving the agency's closes it.
  useEffect(() => {
    if (tour.open && !candidate) closeTour();
  }, [tour.open, candidate]);

  if (!tour.open || !candidate || !home || parts.length === 0) return null;
  return (
    <TourLayer
      parts={parts}
      done={done}
      firstName={tourFirstName(profile?.name)}
      canAsk={overview?.assistantEnabled === true}
      onPartSeen={(part) => {
        setSeen((before) => (before.includes(part) ? before : [...before, part]));
        mark({ mark: "part", part });
      }}
      onLater={() => mark({ mark: "later" })}
    />
  );
}

type Shown = { part: number; step: number; box: TourBox };

function TourLayer({ parts, done, firstName, canAsk, onPartSeen, onLater }: { parts: TourPart[]; done: ReadonlySet<TourPartId>; firstName: string; canAsk: boolean; onPartSeen: (part: TourPartId) => void; onLater: () => void }) {
  const tour = useTour();
  const insets = useSafeAreaInsets();
  const named = useHabiNamed();
  const reduceMotion = useReduceMotion();
  const paint = TOUR_PAINT[useAppColorScheme() === "dark" ? "dark" : "light"];
  const colors = useThemeColors();
  const root = useRef<ViewInstance>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [saySize, setSaySize] = useState<{ w: number; h: number } | null>(null);
  // Which way the tour was going, so an option that is not on screen is passed over in the same direction.
  const direction = useRef<1 | -1>(1);
  const passed = useRef(0);

  const part = parts[Math.min(tour.part, parts.length - 1)];
  const total = tourStepCount(parts);

  const goTo = (partIndex: number, stepIndex: number) => {
    direction.current = 1;
    passed.current = 0;
    showTour("step", partIndex, stepIndex);
  };
  const next = useCallback(() => {
    direction.current = 1;
    const current = parts[tour.part];
    if (!current) return closeTour();
    if (tour.step < current.steps.length - 1) return showTour("step", tour.part, tour.step + 1);
    onPartSeen(current.id);
    // After the last part: the end, with every part to take again.
    if (tour.part >= parts.length - 1) return showTour("end", 0, 0);
    showTour("break");
  }, [parts, tour.part, tour.step, onPartSeen]);
  const prev = useCallback(() => {
    direction.current = -1;
    if (tour.step > 0) return showTour("step", tour.part, tour.step - 1);
    const before = parts[tour.part - 1];
    if (before) return showTour("step", tour.part - 1, before.steps.length - 1);
    showTour("step", tour.part, tour.step);
  }, [parts, tour.part, tour.step]);

  // Android's Back closes the tour, wherever it stands.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      closeTour();
      return true;
    });
    return () => subscription.remove();
  }, []);

  /** Where a node stands inside this layer. */
  const within = useCallback(async (box: Promise<TourBox | null>): Promise<TourBox | null> => {
    const [own, found] = await Promise.all([measureNode(root.current), box]);
    return found ? { ...found, x: found.x - (own?.x ?? 0), y: found.y - (own?.y ?? 0) } : null;
  }, []);

  // A step: bring its icon into view, wait for the screen to settle, then show Habi and the words at once.
  const entry: TourStep | undefined = tour.view === "step" ? parts[tour.part]?.steps[tour.step] : undefined;
  useEffect(() => {
    if (!entry || !size) return;
    let live = true;
    const pass = () => {
      passed.current += 1;
      // Nothing of the tour is on screen: it ends rather than turn in place.
      if (passed.current > total) return closeTour();
      if (direction.current === 1) next();
      else if (tour.part === 0 && tour.step === 0) {
        direction.current = 1;
        next();
      } else prev();
    };
    (async () => {
      if (!hasTarget(entry.place, entry.target)) return pass();
      const scroll = tourScroll();
      if (scroll) {
        if (entry.place !== "grid") scroll.scrollTo(0, !reduceMotion);
        else {
          const [at, frame] = await Promise.all([measureTarget(entry.place, entry.target), measureNode(scroll.frame)]);
          if (!live) return;
          if (at && frame) scroll.scrollTo(Math.max(0, scroll.offset() + at.y - frame.y - tourScrollOffset(frame.h)), !reduceMotion);
        }
      }
      let last: TourBox | null = null;
      for (let i = 0; i < 16; i++) {
        await wait(i === 0 ? 16 : 50);
        if (!live) return;
        const box = await within(measureTarget(entry.place, entry.target));
        if (!live) return;
        if (box && last && same(box, last)) break;
        last = box;
      }
      if (!last) return pass();
      passed.current = 0;
      setShown({ part: tour.part, step: tour.step, box: last });
    })().catch(() => undefined);
    return () => {
      live = false;
    };
    // `next` and `prev` change with every step; the step itself is what this follows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.target, entry?.place, tour.part, tour.step, tour.view, size?.w, size?.h, reduceMotion]);

  // A tap on an option of the tour takes Habi to it; the option itself is not opened.
  const tapped = async (event: GestureResponderEvent) => {
    // The finger and the measurements are both in the window's coordinates.
    const point = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
    const boxes = new Map<string, TourBox>();
    await Promise.all(parts.flatMap((p) => p.steps).map(async (step) => {
      const box = await measureTarget(step.place, step.target);
      if (box) boxes.set(`${step.place}:${step.target}`, box);
    }));
    const hit = tourStepAt(parts, boxes, point);
    if (hit) goTo(hit.part, hit.step);
  };

  const sayWidth = size ? tourSayWidth(size.w) : 0;
  const sayMax = size ? tourSayMaxHeight(size.h, insets.top, insets.bottom) : 0;
  const shownStep = shown ? parts[shown.part]?.steps[shown.step] : undefined;
  // HM2: the bubble is hidden while Habi guides, and comes back while the guide points at its place.
  const pointedAt = tour.view === "step" && shownStep ? `${shownStep.place}:${shownStep.target}` : null;
  useEffect(() => {
    setTourTarget(pointedAt);
    return () => setTourTarget(null);
  }, [pointedAt]);
  const layout: TourLayout | null = useMemo(() => {
    if (!size || !shown || !shownStep) return null;
    return placePhoneTour({ W: size.w, H: size.h, top: insets.top, bottom: insets.bottom, target: shown.box, inBar: shownStep.place !== "grid", say: { w: sayWidth, h: Math.min(saySize?.h ?? 220, sayMax) } });
  }, [size, shown, shownStep, sayWidth, saySize?.h, sayMax, insets.top, insets.bottom]);
  const pause = useMemo(() => {
    if (tour.view !== "break" || !size || !layout) return null;
    return placePhoneBreak({ W: size.w, H: size.h, top: insets.top, bottom: insets.bottom, robot: layout.robot, say: { w: sayWidth, h: Math.min(saySize?.h ?? 200, sayMax) } });
  }, [tour.view, size, layout, sayWidth, saySize?.h, sayMax, insets.top, insets.bottom]);

  // The highlight and Habi glide to their new places; with „Reducere mișcare” they are simply there.
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);
  const sw = useSharedValue(0);
  const sh = useSharedValue(0);
  const rx = useSharedValue(0);
  const ry = useSharedValue(0);
  const appear = useSharedValue(0);
  const placed = useRef(false);
  const robotAt = pause ? pause.robot : layout ? { x: layout.robot.x, y: layout.robot.y } : null;
  useEffect(() => {
    if (!layout || !robotAt || !size) return;
    const first = !placed.current;
    placed.current = true;
    const spot = layout.spot;
    const move = (value: typeof sx, to: number, ms: number, bezier: readonly number[]) => {
      value.value = reduceMotion || first ? to : withTiming(to, { duration: ms, easing: curve(bezier) });
    };
    move(sx, spot.x, TOUR_MOTION.spotMs, TOUR_MOTION.spotCurve);
    move(sy, spot.y, TOUR_MOTION.spotMs, TOUR_MOTION.spotCurve);
    move(sw, spot.w, TOUR_MOTION.spotMs, TOUR_MOTION.spotCurve);
    move(sh, spot.h, TOUR_MOTION.spotMs, TOUR_MOTION.spotCurve);
    if (first && !reduceMotion) {
      // As in the model: Habi comes from the lower right corner.
      rx.value = size.w - 150;
      ry.value = size.h - 170;
    }
    const glide = (value: typeof rx, to: number) => {
      value.value = reduceMotion ? to : withTiming(to, { duration: TOUR_MOTION.robotMs, easing: curve(TOUR_MOTION.robotCurve) });
    };
    glide(rx, robotAt.x);
    glide(ry, robotAt.y);
  }, [layout, robotAt?.x, robotAt?.y, size, reduceMotion, sx, sy, sw, sh, rx, ry]);

  // The words come in a moment after Habi sets off, once for each step and for the pause.
  const sayKey = tour.view === "break" ? `break:${tour.part}` : shown ? `step:${shown.part}:${shown.step}` : "";
  useEffect(() => {
    cancelAnimation(appear);
    if (reduceMotion) {
      appear.value = 1;
      return;
    }
    appear.value = 0;
    appear.value = withDelay(TOUR_MOTION.sayDelay, withTiming(1, { duration: TOUR_MOTION.sayMs, easing: curve(TOUR_MOTION.sayCurve) }));
  }, [sayKey, reduceMotion, appear]);
  const sayStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, appear.value)),
    transform: [{ translateY: (1 - appear.value) * TOUR_MOTION.sayFrom.y }, { scale: TOUR_MOTION.sayFrom.scale + (1 - TOUR_MOTION.sayFrom.scale) * appear.value }],
  }));
  const robotStyle = useAnimatedStyle(() => ({ left: rx.value, top: ry.value }));

  // A screen reader hears the title and the text once for each step, and the pause's question.
  const said = tour.view === "break" && part ? (() => {
    const after = parts[tour.part + 1];
    return after ? tourSaid(tourCopy.partDone(part.title), tourCopy.partNext(after.title, after.steps.length)) : "";
  })() : tour.view === "step" && shownStep && shown?.part === tour.part && shown.step === tour.step ? tourSaid(named(shownStep.title), shownStep.text) : "";
  useEffect(() => {
    if (said) AccessibilityInfo.announceForAccessibility(said);
  }, [said]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((before) => (before && before.w === width && before.h === height ? before : { w: width, h: height }));
  };
  const onSay = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSaySize((before) => (before && Math.abs(before.h - height) < 0.5 && Math.abs(before.w - width) < 0.5 ? before : { w: width, h: height }));
  };

  const welcome = tour.view === "welcome" || tour.view === "end";
  const guiding = !welcome && layout !== null;
  const sayAt = pause ? pause.say : layout ? layout.say : null;
  const after = parts[tour.part + 1];

  return (
    <View ref={root} testID="habi-tour" accessibilityViewIsModal onLayout={onLayout} style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      {welcome || !guiding ? <View style={[StyleSheet.absoluteFill, { backgroundColor: welcome ? TOUR_PAINT.dark.dim : paint.dim }]} /> : null}
      {welcome && size ? (
        <Welcome
          end={tour.view === "end"}
          parts={parts}
          done={done}
          firstName={firstName}
          total={total}
          okColor={paint.ok}
          width={Math.min(size.w - 28, 780)}
          maxHeight={size.h - insets.top - insets.bottom - 24}
          top={insets.top}
          bottom={insets.bottom}
          onStart={() => goTo(tourStartPart(parts, done), 0)}
          onPart={(index) => goTo(index, 0)}
          onLater={() => {
            closeTour();
            onLater();
          }}
          onWork={closeTour}
        />
      ) : null}
      {guiding && size ? (
        <>
          <Spot x={sx} y={sy} w={sw} h={sh} W={size.w} H={size.h} dim={paint.dim} ring={paint.ring} />
          {/* Over the dimmed ground and under the words: a tap on an option moves the tour to it. */}
          <Pressable accessible={false} importantForAccessibility="no" onPress={(event) => void tapped(event)} style={StyleSheet.absoluteFill} />
          <Animated.View pointerEvents="none" style={[{ position: "absolute", width: TOUR_ROBOT.w, height: TOUR_ROBOT.h }, robotStyle]}>
            <MyHabi full width={TOUR_ROBOT.w} state={tour.view === "break" ? "ok" : "idle"} point={tour.view === "break" ? undefined : layout?.robot.p} />
          </Animated.View>
          {sayAt ? (
            <Animated.View onLayout={onSay} testID="habi-tour-say" style={[{ position: "absolute", left: sayAt.x, top: sayAt.y, width: sayWidth, maxHeight: sayMax, borderRadius: 24, backgroundColor: colors.card, boxShadow: "0 26px 50px -18px #000000cc" }, sayStyle]}>
              <ScrollView bounces={false} contentContainerStyle={{ paddingTop: 18, paddingHorizontal: 20, paddingBottom: 16 }}>
                {tour.view === "break" && part ? (
                  <>
                    <Small>{tourCopy.partCount(tour.part + 1, parts.length)}</Small>
                    <Title>{tourCopy.partDone(part.title)}</Title>
                    <Body>{after ? tourCopy.partNext(after.title, after.steps.length) : ""}</Body>
                    <Row>
                      <TourButton kind="gold" onPress={() => goTo(tour.part + 1, 0)}>
                        {tourCopy.go}
                      </TourButton>
                      <TourButton
                        kind="quiet"
                        onPress={() => {
                          // The next opening begins at the part that follows.
                          showTour("welcome", tour.part + 1, 0);
                          closeTour();
                        }}
                      >
                        {tourCopy.halt}
                      </TourButton>
                    </Row>
                  </>
                ) : shownStep && shown ? (
                  <>
                    <View className="min-h-[32px] flex-row items-center gap-[10px] pr-[38px]">
                      <Text className="font-m text-[14px] leading-[19px] text-muted-foreground">{parts[shown.part]?.title}</Text>
                      <Pips at={shown.step} of={parts[shown.part]?.steps.length ?? 0} gold={brand.brass} />
                    </View>
                    <Title>{named(shownStep.title)}</Title>
                    <Body>{shownStep.text}</Body>
                    <Row>
                      {shown.part > 0 || shown.step > 0 ? (
                        <TourButton kind="quiet" onPress={prev}>
                          {tourCopy.prev}
                        </TourButton>
                      ) : null}
                      <TourButton kind="gold" onPress={next}>
                        {tourCopy.next}
                      </TourButton>
                      {canAsk ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => router.push({ pathname: "/habi", params: { home: "1", tour: named(shownStep.title) } })}
                          className="min-h-[44px] justify-center px-[8px] active:opacity-70"
                        >
                          <Text className="font-ms text-[16px] leading-[22px] text-brass-text">{tourCopy.ask}</Text>
                        </Pressable>
                      ) : null}
                    </Row>
                  </>
                ) : null}
              </ScrollView>
              {tour.view === "step" ? (
                <Pressable accessibilityRole="button" accessibilityLabel={tourCopy.stop} onPress={closeTour} className="absolute right-[9px] top-[9px] h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-70">
                  <Text className="font-m text-[22px] leading-[26px] text-muted-foreground">×</Text>
                </Pressable>
              ) : null}
            </Animated.View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/** The tour's buttons, at the model's size: 46 pt tall, gold for the way forward, quiet for the other. */
function TourButton({ kind, children, onPress }: { kind: "gold" | "quiet"; children: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className={cn("min-h-[46px] items-center justify-center rounded-[14px] active:opacity-80", kind === "gold" ? "bg-brass px-[20px]" : "bg-secondary px-[14px]")}>
      <Text className={cn("text-center text-[16px] leading-[22px]", kind === "gold" ? "font-mx" : "font-ms text-foreground")} style={kind === "gold" ? { color: brand.navy } : undefined}>
        {children}
      </Text>
    </Pressable>
  );
}

function Small({ children }: { children: string }) {
  return <Text className="min-h-[32px] font-m text-[14px] leading-[32px] text-muted-foreground">{children}</Text>;
}
function Title({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="mb-[5px] mt-[6px] font-mx tracking-[-0.3px] text-[20px] leading-[24px] text-foreground">
      {children}
    </Text>
  );
}
function Body({ children }: { children: string }) {
  return <Text className="font-m text-[16px] leading-[23.2px] text-foreground">{children}</Text>;
}
function Row({ children, centered }: { children: ReactNode; centered?: boolean }) {
  return <View className={centered ? "mt-[15px] flex-row flex-wrap items-center justify-center gap-[8px]" : "mt-[15px] flex-row flex-wrap items-center gap-[8px]"}>{children}</View>;
}

/** The step's place in its part: gold up to it, as in the model. */
function Pips({ at, of, gold }: { at: number; of: number; gold: string }) {
  const chrome = useChrome();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={tourCopy.stepCount(at + 1, of)} className="max-w-[120px] flex-1 flex-row gap-[4px]">
      {Array.from({ length: of }, (_, i) => (
        <View key={i} className="h-[5px] flex-1 rounded-[3px]" style={{ backgroundColor: i <= at ? gold : chrome.line }} />
      ))}
    </View>
  );
}

/**
 * The highlight: the screen dimmed all around the option, and a ring on it. Four plain grounds and four corner pieces
 * stand for the model's one large shadow; every edge is on a whole point, so no seam shows.
 */
function Spot({ x, y, w, h, W, H, dim, ring }: { x: SharedValue<number>; y: SharedValue<number>; w: SharedValue<number>; h: SharedValue<number>; W: number; H: number; dim: string; ring: string }) {
  // The ring is 3 pt outside the option's box, whose corner is 17: its own outer corner is 20.
  const RING = 3;
  const R = 17 + RING;
  const above = useAnimatedStyle(() => ({ height: Math.max(0, Math.round(y.value) - RING) }));
  const below = useAnimatedStyle(() => {
    const top = Math.round(y.value) + Math.round(h.value) + RING;
    return { top, height: Math.max(0, H - top) };
  });
  const before = useAnimatedStyle(() => ({ top: Math.round(y.value) - RING, height: Math.round(h.value) + 2 * RING, width: Math.max(0, Math.round(x.value) - RING) }));
  const behind = useAnimatedStyle(() => {
    const left = Math.round(x.value) + Math.round(w.value) + RING;
    return { top: Math.round(y.value) - RING, height: Math.round(h.value) + 2 * RING, left, width: Math.max(0, W - left) };
  });
  const edge = useAnimatedStyle(() => ({ left: Math.round(x.value) - RING, top: Math.round(y.value) - RING, width: Math.round(w.value) + 2 * RING, height: Math.round(h.value) + 2 * RING }));
  // A corner piece: the part of a square that lies outside a quarter circle, cut from a thick round border.
  const corner = (right: boolean, bottom: boolean) => (
    <View style={{ position: "absolute", width: R, height: R, overflow: "hidden", ...(right ? { right: 0 } : { left: 0 }), ...(bottom ? { bottom: 0 } : { top: 0 }) }}>
      <View style={{ position: "absolute", width: 4 * R, height: 4 * R, borderRadius: 2 * R, borderWidth: R, borderColor: dim, left: right ? -2 * R : -R, top: bottom ? -2 * R : -R }} />
    </View>
  );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: W, backgroundColor: dim }, above]} />
      <Animated.View style={[{ position: "absolute", left: 0, width: W, backgroundColor: dim }, below]} />
      <Animated.View style={[{ position: "absolute", left: 0, backgroundColor: dim }, before]} />
      <Animated.View style={[{ position: "absolute", backgroundColor: dim }, behind]} />
      <Animated.View style={[{ position: "absolute" }, edge]}>
        {corner(false, false)}
        {corner(true, false)}
        {corner(false, true)}
        {corner(true, true)}
        <View testID="habi-tour-spot" style={[StyleSheet.absoluteFill, { borderWidth: RING, borderColor: ring, borderRadius: R }]} />
      </Animated.View>
    </View>
  );
}

/** The first screen and the last: Habi, the question, and the five parts, each one a way in. */
function Welcome({ end, parts, done, firstName, total, okColor, width, maxHeight, top, bottom, onStart, onPart, onLater, onWork }: { end: boolean; parts: TourPart[]; done: ReadonlySet<TourPartId>; firstName: string; total: number; okColor: string; width: number; maxHeight: number; top: number; bottom: number; onStart: () => void; onPart: (index: number) => void; onLater: () => void; onWork: () => void }) {
  const title = end ? tourCopy.done : done.size > 0 ? tourCopy.again : tourCopy.hello(firstName);
  const text = end ? tourCopy.outro : tourCopy.intro(total);
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(tourSaid(title, text));
  }, [title, text]);
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { paddingTop: top, paddingBottom: bottom, alignItems: "center", justifyContent: "center" }]}>
      <View accessibilityLabel={tourCopy.title} testID="habi-tour-welcome" className="bg-card" style={{ width, maxHeight, borderRadius: 24, boxShadow: "0 26px 50px -18px #000000cc" }}>
        <ScrollView bounces={false} contentContainerStyle={{ paddingVertical: 20, paddingHorizontal: 16, alignItems: "center", gap: 6 }}>
          <MyHabi full width={104} state={end ? "ok" : "hi"} />
          <View className="w-full">
            <Text accessibilityRole="header" className="text-center font-mx tracking-[-0.58px] text-[23px] leading-[25.76px] text-foreground">
              {title}
            </Text>
            <Text className="mb-[8px] mt-[5px] text-center font-m text-[16px] leading-[23.2px] text-muted-foreground">{text}</Text>
            {parts.map((entry, index) => {
              const seen = done.has(entry.id);
              const count = optionsLabel(entry.steps.length);
              return (
                <Pressable
                  key={entry.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${entry.title}, ${seen ? tourCopy.seen : count}`}
                  onPress={() => onPart(index)}
                  className="min-h-[46px] flex-row items-center gap-[13px] rounded-[14px] py-[4px] pl-[8px] pr-[12px] active:bg-secondary"
                >
                  <PartIcon step={entry.icon} />
                  <Text className="flex-1 font-ms text-[16px] leading-[22px] text-foreground">{entry.title}</Text>
                  <Text className="font-m text-[14px] leading-[19px] text-muted-foreground" style={seen ? { color: okColor } : undefined}>
                    {seen ? tourCopy.seen : count}
                  </Text>
                </Pressable>
              );
            })}
            <Row centered>
              {end ? (
                <TourButton kind="gold" onPress={onWork}>
                  {tourCopy.work}
                </TourButton>
              ) : (
                <>
                  <TourButton kind="gold" onPress={onStart}>
                    {tourCopy.start}
                  </TourButton>
                  <TourButton kind="quiet" onPress={onLater}>
                    {tourCopy.later}
                  </TourButton>
                </>
              )}
            </Row>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

/** A part's small icon: the tile of its function, or the account's Habi for „Pornire”. */
function PartIcon({ step }: { step: TourStep }) {
  const { clock } = useIconClock();
  const art = step.place === "grid" ? HOME_ICON_OF[step.target] : undefined;
  if (step.key === "habi" || !art) {
    return (
      <View className="h-[34px] w-[34px] items-center justify-center">
        <MyHabi still width={32} />
      </View>
    );
  }
  return <HomeIcon id={art} clock={clock} size={34} />;
}
