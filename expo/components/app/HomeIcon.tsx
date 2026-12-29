import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, { Easing, type SharedValue, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";

import { HOME_ICONS, type HomeIconArt, type HomeIconId, ICON_GRADIENT, ICON_TILE, type IconLayer, type IconShape } from "@/lib/home-icons";
import { ICON_MOTION_END, iconPose, mayMove } from "@/lib/icon-motion";
import { useReduceMotion } from "@/lib/motion";

// The paints of the model's tile: white, white at 58%, and the light along its top edge.
const WHITE = "#ffffff";
const SOFT = "#ffffff94";
const TOP_LIGHT = "inset 0 1px 0 #ffffff4d";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** A drawing's clock: ms since it was set in motion, resting at the end. `play` starts it, unless „Reducere mișcare” is on. */
export function useIconClock(): { clock: SharedValue<number>; play: () => void } {
  const clock = useSharedValue<number>(ICON_MOTION_END);
  const reduceMotion = useReduceMotion();
  const play = () => {
    if (!mayMove(reduceMotion)) return;
    clock.value = 0;
    clock.value = withTiming(ICON_MOTION_END, { duration: ICON_MOTION_END, easing: Easing.linear });
  };
  return { clock, play };
}

function paint(shape: IconShape, art: HomeIconArt) {
  if (shape.paint === "a") return { fill: WHITE };
  if (shape.paint === "b") return { fill: SOFT };
  if (shape.paint === "k") return { fill: art.c2 };
  if (shape.paint === "sa") return { fill: "none", stroke: WHITE, strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return { fill: "none", stroke: art.c2, strokeWidth: shape.w ?? 2, strokeLinecap: "round" as const };
}

function ShapeView({ shape, art }: { shape: IconShape; art: HomeIconArt }) {
  const look = paint(shape, art);
  if (shape.t === "path") return <Path d={shape.d ?? ""} {...look} />;
  if (shape.t === "rect") return <Rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.rx} {...look} />;
  if (shape.t === "circle") return <Circle cx={shape.cx} cy={shape.cy} r={shape.r} {...look} />;
  return <Ellipse cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} {...look} />;
}

/** The drawing's own box, centred in the tile as in the model: 35 pt on the 24-unit grid at the tile's full size. */
function useBox(size: number) {
  const art = ICON_TILE.art * (size / ICON_TILE.size);
  const inset = (size - art) / 2;
  return { art, unit: art / ICON_TILE.grid, box: { position: "absolute" as const, left: inset, top: inset, width: art, height: art } };
}

const VIEW_BOX = `0 0 ${ICON_TILE.grid} ${ICON_TILE.grid}`;

function StillLayer({ layer, art, size }: { layer: IconLayer; art: HomeIconArt; size: number }) {
  const { art: side, box } = useBox(size);
  return (
    <View pointerEvents="none" style={box}>
      <Svg width={side} height={side} viewBox={VIEW_BOX}>
        {layer.shapes.map((shape, i) => (
          <ShapeView key={i} shape={shape} art={art} />
        ))}
      </Svg>
    </View>
  );
}

/** A part that shifts, turns or swells about its own point. The motion is on the box around the drawing, so nothing is cut at the drawing's edge. */
function MovingLayer({ layer, art, size, clock }: { layer: Extract<IconLayer, { origin: [number, number] }>; art: HomeIconArt; size: number; clock: SharedValue<number> }) {
  const { art: side, unit, box } = useBox(size);
  const motion = layer.motion;
  const style = useAnimatedStyle(() => {
    const pose = iconPose(motion, clock.value);
    return { transform: [{ translateX: pose.tx * unit }, { translateY: pose.ty * unit }, { rotate: `${pose.rotate}deg` }, { scaleX: pose.scaleX }, { scaleY: pose.scaleY }] };
  });
  const origin = `${layer.origin[0] * unit}px ${layer.origin[1] * unit}px`;
  return (
    <Animated.View pointerEvents="none" style={[box, { transformOrigin: origin }, style]}>
      <Svg width={side} height={side} viewBox={VIEW_BOX}>
        {layer.shapes.map((shape, i) => (
          <ShapeView key={i} shape={shape} art={art} />
        ))}
      </Svg>
    </Animated.View>
  );
}

/** A line that is drawn from its start to its end. */
function DrawnLayer({ layer, art, size, clock }: { layer: Extract<IconLayer, { origin: [number, number] }>; art: HomeIconArt; size: number; clock: SharedValue<number> }) {
  const { art: side, box } = useBox(size);
  const dash = layer.dash ?? 30;
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: iconPose("draw", clock.value).hidden * dash }));
  return (
    <View pointerEvents="none" style={box}>
      <Svg width={side} height={side} viewBox={VIEW_BOX}>
        {layer.shapes.map((shape, i) => (
          <AnimatedPath key={i} d={shape.d ?? ""} {...paint(shape, art)} strokeDasharray={[dash, dash]} animatedProps={animatedProps} />
        ))}
      </Svg>
    </View>
  );
}

/**
 * A function's tile as in the approved model: the two-colour gradient at 155°, the fine light along the top, the
 * shadow in the tile's own colour, and the drawing, whose parts move with `clock`. `size` is 60 on Acasă and in a header.
 */
export function HomeIcon({ id, clock, size = ICON_TILE.size }: { id: HomeIconId; clock: SharedValue<number>; size?: number }) {
  const art: HomeIconArt = HOME_ICONS[id];
  const radius = ICON_TILE.radius * (size / ICON_TILE.size);
  const k = size / ICON_TILE.size;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, boxShadow: `0 ${7 * k}px ${14 * k}px ${-7 * k}px ${art.c2}` }}>
      <LinearGradient colors={[art.c1, art.c2]} start={ICON_GRADIENT.start} end={ICON_GRADIENT.end} style={{ position: "absolute", left: 0, top: 0, width: size, height: size, borderRadius: radius }} />
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: size, height: size, borderRadius: radius, boxShadow: TOP_LIGHT }} />
      {art.layers.map((layer, i) =>
        layer.motion === null ? (
          <StillLayer key={i} layer={layer} art={art} size={size} />
        ) : layer.motion === "draw" ? (
          <DrawnLayer key={i} layer={layer} art={art} size={size} clock={clock} />
        ) : (
          <MovingLayer key={i} layer={layer} art={art} size={size} clock={clock} />
        ),
      )}
    </View>
  );
}

/** The tile beside a screen's title: it plays its motion once, as the screen opens. */
export function HeaderIcon({ id, size }: { id: HomeIconId; size?: number }) {
  const { clock, play } = useIconClock();
  useEffect(() => {
    play();
    // Once, on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <HomeIcon id={id} clock={clock} size={size} />;
}
