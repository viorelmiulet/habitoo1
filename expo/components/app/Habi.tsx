import { type ReactNode, useEffect, useId } from "react";
import { View } from "react-native";
import Animated, { cancelAnimation, Easing, type SharedValue, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { HABI_COLORS, HABI_MOTION, HABI_STANDARD, type HabiLook, habiMoves, habiPastel, type HabiState, thinkLift } from "@/lib/habi-look";
import { useHabiJoy, useMyHabi } from "@/lib/habi-look-store";
import { TOUR_ARMS, TOUR_MOTION, tourGaze, type TourPoint } from "@/lib/habi-tour";
import { useReduceMotion } from "@/lib/motion";
import { useAccountId } from "@/lib/store";
import { useAppColorScheme } from "@/lib/theme";

// Habi, the assistant's only drawing on the phone: 6 models, 8 colours, 2 faces, whole or the head alone. The paths,
// colours and sizes are the ones of function `H` in the approved model (docs/model-habi.html), as on the site
// (src/components/habi/Habi.tsx). The drawing is decorative: the name stands on the button or the text beside it.

const STAR = "M65 0c1.800 8 4.600 10.800 12.600 12.600C69.600 14.400 66.800 17.200 65 25.200 63.200 17.200 60.400 14.400 52.400 12.600 60.400 10.800 63.200 8 65 0z";
// The paints the model fixes whatever the colour or the appearance.
const INK = "#13212e";
const WHITE = "#ffffff";
const STAR_GOLD = "#ffd98a";
const SHADOW = "#000000";

/** Room around the drawing, in the model's units, for the pointing arm, which reaches past the box (`overflow: visible` in the model). */
const POINT_PAD = 14;

/** The drawing's box in the model's units: whole (0 -8 130 160) or the head alone (2 -8 126 108). */
export const HABI_BOX = { full: { x: 0, y: -8, w: 130, h: 160 }, head: { x: 2, y: -8, w: 126, h: 108 } } as const;

type Face = readonly [x: number, y: number, w: number, h: number, r: number];
type Parts = { head: ReactNode; star: { x: number; y: number; k: number } | null; face: Face; dy: number };

function headOf(look: HabiLook, G_: string, L: string): Parts {
  const std = <Rect x={17} y={24} width={96} height={70} rx={29} fill={G_} />;
  switch (look.m) {
    case "cas":
      return {
        dy: 7,
        face: [31, 48, 68, 40, 17],
        star: { x: 94, y: 3, k: 0.62 },
        head: (
          <>
            <Rect x={88} y={14} width={13} height={26} rx={3} fill={L} />
            <Path d="M23 46h84v35a14 14 0 0 1-14 14H37a14 14 0 0 1-14-14z" fill={G_} />
            <Path d="M14 49 58.500 14.500a10.500 10.500 0 0 1 13 0L116 49" fill={G_} stroke={L} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
          </>
        ),
      };
    case "blc":
      return {
        dy: 7,
        face: [31, 48, 68, 36, 14],
        star: { x: 65, y: 4, k: 0.8 },
        head: (
          <>
            <Path d="M65 16V4" stroke={L} strokeWidth={4} strokeLinecap="round" />
            <Rect x={8} y={50} width={22} height={45} rx={7} fill={L} />
            <Rect x={100} y={50} width={22} height={45} rx={7} fill={L} />
            <Rect x={22} y={15} width={86} height={80} rx={15} fill={G_} />
            {[33, 51, 69, 87].map((x, i) => (
              <Rect key={x} x={x} y={26} width={10} height={13} rx={3} fill={WHITE} opacity={i % 2 ? 1 : 0.55} />
            ))}
          </>
        ),
      };
    case "rot":
      return {
        dy: 0,
        face: [29, 36, 72, 44, 22],
        star: null,
        head: (
          <>
            <Path d="M65 18V8" stroke={L} strokeWidth={5} strokeLinecap="round" />
            <Circle cx={65} cy={6} r={7} fill={L} />
            <Circle cx={21} cy={58} r={11} fill={L} />
            <Circle cx={109} cy={58} r={11} fill={L} />
            <Circle cx={65} cy={56} r={43} fill={G_} />
          </>
        ),
      };
    case "pis":
      return {
        dy: 0,
        face: [28, 37, 74, 45, 20],
        star: null,
        head: (
          <>
            <Path d="M22 44 24 13q1-6 6-3l24 17zM108 44l-2-31q-1-6-6-3L76 27z" fill={G_} />
            <Path d="m30 33 1-12 11 9zM100 33l-1-12-11 9z" fill={L} />
            {std}
            <Path d="M21 62 5 58M21 71 6 74M109 62l16-4M109 71l15 3" stroke={L} strokeWidth={3.6} strokeLinecap="round" />
          </>
        ),
      };
    case "ast":
      return {
        dy: 0,
        face: [22, 36, 86, 44, 22],
        star: null,
        head: (
          <>
            <Rect x={9} y={42} width={15} height={34} rx={7.5} fill={L} />
            <Rect x={106} y={42} width={15} height={34} rx={7.5} fill={L} />
            <Path d="M16 57a49 45 0 0 1 98 0v11a27 27 0 0 1-27 27H43a27 27 0 0 1-27-27z" fill={G_} />
            <Path d="M113 74q1 17-24 16" fill="none" stroke={L} strokeWidth={4.5} strokeLinecap="round" />
            <Circle cx={87} cy={90} r={4.5} fill={L} />
          </>
        ),
      };
    default:
      return {
        dy: 0,
        face: [28, 37, 74, 45, 20],
        star: { x: 65, y: 12.6, k: 1 },
        head: (
          <>
            <Rect x={10} y={46} width={14} height={25} rx={7} fill={L} />
            <Rect x={106} y={46} width={14} height={25} rx={7} fill={L} />
            {std}
          </>
        ),
      };
  }
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const DOTS = [51, 65, 79] as const;

function ThinkDot({ cx, i, clock, fill }: { cx: number; i: number; clock: SharedValue<number>; fill: string }) {
  const animatedProps = useAnimatedProps(() => ({ cy: 56 - HABI_MOTION.think.rise * thinkLift(clock.value, i) }));
  return <AnimatedCircle cx={cx} cy={56} r={4.5} fill={fill} animatedProps={animatedProps} />;
}

/**
 * Habi. `width` is the drawing's width in points; the height follows the model's box. `state`: `hi` greets once,
 * `idle` waits, `think` thinks, `ok` is glad. `still` (a list of options) and „Reducere mișcare” draw it without motion.
 * `point` („Turul cu Habi”) draws the arm that points, for every model, and turns the eyes the same way.
 */
export function Habi({ look = HABI_STANDARD, state = "idle", full = true, still = false, point, width }: { look?: HabiLook; state?: HabiState; full?: boolean; still?: boolean; point?: TourPoint; width: number }) {
  const dark = useAppColorScheme() === "dark";
  const moves = habiMoves(useReduceMotion(), still);
  // Each robot has its own gradient; the colour is part of its name, so two robots on a screen never share one.
  const id = `habi-${look.c}-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const G_ = `url(#${id})`;
  const { a, b, light, deep } = HABI_COLORS[look.c];
  const L = habiPastel(look.c, dark);
  const F = look.f === "d" ? INK : WHITE;
  const E = look.f === "d" ? light : deep;
  const plain = look.c === "aur" || look.c === "gri";
  const box = full ? HABI_BOX.full : HABI_BOX.head;
  const k = width / box.w;
  const height = box.h * k;
  // Only the whole Habi has arms.
  const aim = full && point ? TOUR_ARMS[point] : null;
  const pad = aim ? POINT_PAD : 0;
  const viewBox = `${box.x - pad} ${box.y - pad} ${box.w + 2 * pad} ${box.h + 2 * pad}`;
  const gaze = aim && point ? tourGaze(point) : { x: 0, y: 0 };
  const { head, star, face, dy } = headOf(look, G_, L);
  const [fx, fy, fw, fh, fr] = face;

  const defs = (
    <Defs>
      <LinearGradient id={id} x1="0.2" y1="0" x2="0.8" y2="1">
        <Stop offset="0" stopColor={a} />
        <Stop offset="1" stopColor={b} />
      </LinearGradient>
    </Defs>
  );
  const shadow = full ? <Ellipse cx={65} cy={149} rx={27} ry={3.5} fill={SHADOW} opacity={0.25} /> : null;
  const behind = full ? (
    <>
      {look.m === "pis" ? <Path d="M88 134q26 4 25-18" fill="none" stroke={b} strokeWidth={7} strokeLinecap="round" /> : null}
      {aim?.[0] === "L" ? null : <Path d="M39 109q-13 3-15 17" fill="none" stroke={L} strokeWidth={10} strokeLinecap="round" />}
    </>
  ) : null;
  const arm = full && aim?.[0] !== "R" ? <Path d="M91 109q15-3 17-20" fill="none" stroke={L} strokeWidth={10} strokeLinecap="round" /> : null;
  // The pointing arm stands in the place of the arm on its side: its line, the finger and the round tip.
  const pointer = aim ? (
    <>
      <Path d={aim[1]} fill="none" stroke={L} strokeWidth={10} strokeLinecap="round" />
      <Path d={`M${aim[2]} ${aim[3]}l${aim[4]} ${aim[5]}`} fill="none" stroke={L} strokeWidth={7} strokeLinecap="round" />
      <Circle cx={aim[2]} cy={aim[3]} r={7.5} fill={L} />
    </>
  ) : null;
  const body = full ? (
    <>
      <Path d="M38 116a22 22 0 0 1 22-22h10a22 22 0 0 1 22 22v5a21 21 0 0 1-21 21H59a21 21 0 0 1-21-21z" fill={G_} />
      <Circle cx={65} cy={119} r={11} fill={WHITE} />
      <Path d="m59.500 119.500 4 4 7.500-8" fill="none" stroke={deep} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" />
    </>
  ) : null;
  const starPath = star ? (
    <Path transform={`translate(${star.x - 65 * star.k} ${star.y - 12.6 * star.k}) scale(${star.k})`} d={STAR} fill={plain ? WHITE : STAR_GOLD} stroke={plain ? b : "none"} strokeWidth={1.5} />
  ) : null;
  const plate = <Rect x={fx} y={fy} width={fw} height={fh} rx={fr} fill={F} />;
  const mouth = <Path d={look.m === "pis" ? "M57 68q4 5 8 0q4 5 8 0" : "M58.500 69q6.500 5.500 13 0"} fill="none" stroke={E} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />;
  const eyes = (
    <>
      <Rect x={45} y={48} width={9.5} height={15} rx={4.75} fill={E} />
      <Rect x={75.5} y={48} width={9.5} height={15} rx={4.75} fill={E} />
    </>
  );
  const happy = (
    <>
      <Path d="M43 59q6.500-10 13 0" fill="none" stroke={E} strokeWidth={5} strokeLinecap="round" />
      <Path d="M74 59q6.500-10 13 0" fill="none" stroke={E} strokeWidth={5} strokeLinecap="round" />
    </>
  );
  const shift = `translate(0 ${dy})`;
  const look_ = `translate(${gaze.x} ${dy + gaze.y})`;

  if (!moves) {
    return (
      <View testID="habi" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height }}>
        <Svg width={width + 2 * pad * k} height={height + 2 * pad * k} viewBox={viewBox} style={pad ? { position: "absolute", left: -pad * k, top: -pad * k } : undefined}>
          {defs}
          {shadow}
          {behind}
          {arm}
          {pointer}
          {body}
          {head}
          {starPath}
          {plate}
          <G transform={shift}>
            {state === "ok" ? happy : state === "think" ? DOTS.map((cx) => <Circle key={cx} cx={cx} cy={56} r={4.5} fill={E} />) : gaze.y ? <G transform={`translate(${gaze.x} ${gaze.y})`}>{eyes}</G> : eyes}
            {mouth}
          </G>
        </Svg>
      </View>
    );
  }
  return (
    <Moving
      width={width}
      height={height}
      viewBox={viewBox}
      k={k}
      box={box}
      state={state}
      dy={dy}
      star={star}
      E={E}
      shadow={shadow}
      behind={behind}
      arm={arm}
      pad={pad}
      pointer={pointer}
      nudge={aim ? { x: aim[6], y: aim[7] } : null}
      main={
        <>
          {defs}
          {body}
          {head}
          {plate}
          <G transform={shift}>
            {state === "ok" ? happy : null}
            {mouth}
          </G>
        </>
      }
      starPath={starPath}
      eyes={<G transform={look_}>{eyes}</G>}
    />
  );
}

/**
 * The moving drawing: each part that moves is its own layer, and the motion is on the box around it (a transform on
 * the UI thread), so nothing is redrawn while it plays.
 */
function Moving({ width, height, viewBox, k, box, state, dy, star, E, shadow, behind, arm, pad, pointer, nudge, main, starPath, eyes }: { width: number; height: number; viewBox: string; k: number; box: { x: number; y: number }; state: HabiState; dy: number; star: { x: number; y: number } | null; E: string; shadow: ReactNode; behind: ReactNode; arm: ReactNode; pad: number; pointer: ReactNode; nudge: { x: number; y: number } | null; main: ReactNode; starPath: ReactNode; eyes: ReactNode }) {
  const bob = useSharedValue(0);
  const blink = useSharedValue(1);
  const wave = useSharedValue(0);
  const jump = useSharedValue(0);
  const think = useSharedValue(0);
  const poke = useSharedValue(0);
  const pointing = nudge !== null;

  // While it points, the arm nudges toward the option once a second and the body stays still, as in the model.
  useEffect(() => {
    cancelAnimation(poke);
    poke.value = 0;
    if (pointing) poke.value = withRepeat(withTiming(1, { duration: TOUR_MOTION.nudgeMs / 2, easing: Easing.inOut(Easing.ease) }), -1, true);
    return () => cancelAnimation(poke);
  }, [pointing, poke]);

  useEffect(() => {
    const { bob: B, blink: K } = HABI_MOTION;
    bob.value = withRepeat(withTiming(1, { duration: B.ms / 2, easing: Easing.inOut(Easing.ease) }), -1, true);
    blink.value = withRepeat(withSequence(withDelay(K.ms - 2 * K.shut, withTiming(K.closed, { duration: K.shut })), withTiming(1, { duration: K.shut })), -1);
    return () => {
      cancelAnimation(bob);
      cancelAnimation(blink);
    };
  }, [bob, blink]);

  useEffect(() => {
    const { wave: W, jump: J, think: T } = HABI_MOTION;
    cancelAnimation(wave);
    cancelAnimation(jump);
    cancelAnimation(think);
    wave.value = 0;
    jump.value = 0;
    think.value = 0;
    if (state === "hi") wave.value = withRepeat(withTiming(1, { duration: W.ms, easing: Easing.inOut(Easing.ease) }), W.swings, true);
    if (state === "ok") jump.value = withRepeat(withSequence(withTiming(1, { duration: J.ms * J.top, easing: Easing.out(Easing.ease) }), withTiming(0, { duration: J.ms * (1 - J.top), easing: Easing.in(Easing.ease) })), J.times);
    if (state === "think") think.value = withRepeat(withTiming(1, { duration: T.ms, easing: Easing.linear }), -1);
  }, [state, wave, jump, think]);

  const glad = state === "ok";
  const bobStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: pointing ? 0 : -(glad ? HABI_MOTION.jump.rise * jump.value : HABI_MOTION.bob.rise * bob.value) * k }],
  }));
  const nx = nudge?.x ?? 0;
  const ny = nudge?.y ?? 0;
  const pokeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: nx * poke.value * k }, { translateY: ny * poke.value * k }] }));
  const armStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${HABI_MOTION.wave.turn * wave.value}deg` }] }));
  const starStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + HABI_MOTION.bob.starScale * bob.value }, { rotate: `${HABI_MOTION.bob.starTurn * bob.value}deg` }],
  }));
  const eyeStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: blink.value }] }));

  // The art's layers are larger than the box by the room the pointing arm needs; the box itself keeps its size.
  const frame = { position: "absolute" as const, left: 0, top: 0, width, height };
  const layer = { position: "absolute" as const, left: -pad * k, top: -pad * k, width: width + 2 * pad * k, height: height + 2 * pad * k };
  const at = (x: number, y: number) => `${(x - box.x + pad) * k}px ${(y - box.y + pad) * k}px`;
  const art = (children: ReactNode) => (
    <Svg width={width + 2 * pad * k} height={height + 2 * pad * k} viewBox={viewBox}>
      {children}
    </Svg>
  );

  return (
    <View testID="habi" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height }}>
      {shadow ? <View style={layer}>{art(shadow)}</View> : null}
      <Animated.View style={[frame, bobStyle]}>
        {behind ? <View style={layer}>{art(behind)}</View> : null}
        {pointer ? <Animated.View style={[layer, pokeStyle]}>{art(pointer)}</Animated.View> : null}
        {/* The arm turns about the lower left corner of its own box, as in the model. */}
        {arm ? <Animated.View style={[layer, { transformOrigin: at(91, 109) }, armStyle]}>{art(arm)}</Animated.View> : null}
        <View style={layer}>{art(main)}</View>
        {star && starPath ? <Animated.View style={[layer, { transformOrigin: at(star.x, star.y) }, starStyle]}>{art(starPath)}</Animated.View> : null}
        {state === "think" ? (
          <View style={layer}>
            {art(
              <G transform={`translate(0 ${dy})`}>
                {DOTS.map((cx, i) => (
                  <ThinkDot key={cx} cx={cx} i={i} clock={think} fill={E} />
                ))}
              </G>,
            )}
          </View>
        ) : glad ? null : (
          <Animated.View style={[layer, { transformOrigin: at(65, 55.5 + dy) }, eyeStyle]}>{art(eyes)}</Animated.View>
        )}
      </Animated.View>
    </View>
  );
}

/** The signed-in account's Habi; glad for a moment after a save or a finished action. */
export function MyHabi({ state = "idle", full = false, still, point, width }: { state?: HabiState; full?: boolean; still?: boolean; point?: TourPoint; width: number }) {
  // By the session's account while the CRM has not answered: without internet, the last look and name known.
  const { look } = useMyHabi(useAccountId());
  const joy = useHabiJoy();
  return <Habi look={look} state={joy && !point ? "ok" : state} full={full} still={still} point={point} width={width} />;
}

/**
 * Habi in the place of a function's tile, on Acasă and beside a screen's title: the same square as the other tiles
 * (60 pt, the same corner), so the grid keeps its alignment. It greets once when it appears.
 */
export function HabiTile({ size = 60, greet = true }: { size?: number; greet?: boolean }) {
  return (
    <View className="items-center justify-center bg-secondary" style={{ width: size, height: size, borderRadius: (20 * size) / 60, overflow: "hidden" }}>
      <MyHabi state={greet ? "hi" : "idle"} width={(50 * size) / 60} />
    </View>
  );
}
