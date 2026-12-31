import type { ColorValue } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

// The app's own line icons, as drawn in the approved model: a 24-unit grid, round caps and joins, no fill.
// The same drawing on iPhone, Android and Quick view; SF Symbols and Material Symbols stay for screens the model does not cover.
type Shape = ["p", string] | ["c", number, number, number] | ["r", number, number, number, number, number];

const ICONS = {
  bell: [["p", "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"], ["p", "M10.3 21a1.94 1.94 0 0 0 3.4 0"]],
  house: [["p", "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"]],
  building: [["r", 4, 3, 10, 18, 1.5], ["p", "M14 9h5a1 1 0 0 1 1 1v11h-6M8 7.5h2M8 11.5h2M8 15.5h2"]],
  users: [["c", 9, 8, 3.5], ["p", "M2.5 20a6.5 6.5 0 0 1 13 0"], ["p", "M16 4.6a3.5 3.5 0 0 1 0 6.8"], ["p", "M18 14.3a6.5 6.5 0 0 1 3.5 5.7"]],
  card: [["r", 3, 5, 18, 14, 2.5], ["c", 9, 11, 2.2], ["p", "M5.8 16a3.4 3.4 0 0 1 6.4 0M15 10h3M15 14h3"]],
  calendar: [["r", 3.5, 5, 17, 15.5, 2.5], ["p", "M8 3v4M16 3v4M3.5 10h17"]],
  plus: [["p", "M12 5v14M5 12h14"]],
  mail: [["r", 3, 5, 18, 14, 2.5], ["p", "M3.8 7.8 12 13.2l8.2-5.4"]],
  phone: [["p", "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"]],
  chat: [["p", "M21 11.5a8.4 8.4 0 0 1-12.3 7.4L4 20l1.2-4.5A8.4 8.4 0 1 1 21 11.5z"]],
  sparkles: [["p", "M12 3l1.8 4.9 4.9 1.8-4.9 1.8L12 16.4l-1.8-4.9-4.9-1.8 4.9-1.8z"], ["p", "M19 15v4M17 17h4"]],
  pin: [["p", "M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21z"], ["c", 12, 9.5, 2.5]],
  right: [["p", "M9 6l6 6-6 6"]],
  left: [["p", "M15 6l-6 6 6 6"]],
  check: [["p", "M5 12.5l4.5 4.5L19 7.5"]],
  checks: [["p", "M2.5 12.5l4 4L15 8"], ["p", "M11.5 15.5l1 1L21.5 8"]],
  search: [["c", 11, 11, 6.5], ["p", "M20 20l-4.2-4.2"]],
  globe: [["c", 12, 12, 9], ["p", "M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"]],
  camera: [["p", "M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"], ["c", 12, 13, 3.5]],
  userplus: [["c", 10, 8, 3.5], ["p", "M3.5 20a6.5 6.5 0 0 1 13 0"], ["p", "M19 8v6M16 11h6"]],
  user: [["c", 12, 8, 3.8], ["p", "M4.5 20.5a7.5 7.5 0 0 1 15 0"]],
  moon: [["p", "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"]],
  sliders: [["p", "M4 7h10M18 7h2M4 17h4M12 17h8"], ["c", 16, 7, 2], ["c", 10, 17, 2]],
  clock: [["c", 12, 12, 9], ["p", "M12 7v5l3.5 2"]],
  list: [["p", "M9 6h11M9 12h11M9 18h11"], ["p", "M4 6h.01M4 12h.01M4 18h.01"]],
  lock: [["r", 5, 10.5, 14, 10, 2.5], ["p", "M8 10.5V8a4 4 0 0 1 8 0v2.5"]],
  note: [["p", "M5 4h10l4 4v12H5z"], ["p", "M15 4v4h4M8.5 12h7M8.5 16h5"]],
  x: [["p", "M6 6l12 12M18 6L6 18"]],
  doc: [["p", "M6 3h8l4 4v14H6z"], ["p", "M14 3v4h4"]],
  sun: [["c", 12, 12, 4], ["p", "M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"]],
  device: [["r", 7, 2.5, 10, 19, 2.5], ["p", "M11 18h2"]],
  down: [["p", "M6 9l6 6 6-6"]],
  up: [["p", "M6 15l6-6 6 6"]],
  checkcircle: [["c", 12, 12, 9], ["p", "M8 12.5l2.8 2.8L16 9.5"]],
  send: [["p", "M21 3 10.5 13.5"], ["p", "M21 3l-6.8 18-3.7-7.5L3 9.8z"]],
  alert: [["p", "M12 4 2.8 19.5h18.4z"], ["p", "M12 10v4.5M12 17.2h.01"]],
  info: [["c", 12, 12, 9], ["p", "M12 11v5.5M12 7.8h.01"]],
  mic: [["r", 9, 3, 6, 11, 3], ["p", "M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"]],
  // Three dots: the discreet menu of a screen.
  more: [["p", "M5 12h.01M12 12h.01M19 12h.01"]],
  // The grid of Acasă: one drawing per function, so no two look alike.
  chart: [["p", "M4 20h16M7 16v-4M12 16V6M17 16v-7"]],
  trend: [["p", "M3 17l6-6 4 4 8-8"], ["p", "M15 7h6v6"]],
  plan: [["r", 3.5, 3.5, 17, 17, 2], ["p", "M3.5 11h6.5M14 11h6.5M12 3.5V8M12 14v6.5"]],
  image: [["r", 3, 4.5, 18, 15, 2.5], ["c", 8.5, 9.5, 1.7], ["p", "M4 17.5l5-5 3.5 3.5 3-3 4.5 4.5"]],
  swap: [["p", "M4 8.5h14l-3.5-3.5"], ["p", "M20 15.5H6l3.5 3.5"]],
  play: [["r", 3, 5, 18, 14, 3], ["p", "M10 9.2v5.6l4.8-2.8z"]],
  target: [["c", 12, 12, 9], ["c", 12, 12, 5], ["p", "M12 12h.01"]],
  briefcase: [["r", 3, 7.5, 18, 12.5, 2.5], ["p", "M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M3 13h18"]],
} as const satisfies Record<string, readonly Shape[]>;

export type IconName = keyof typeof ICONS;

/** One line icon. `size` is its width and height in points; `weight` is the line width on the 24-unit grid. */
export function Icon({ name, size = 22, color, weight = 1.8 }: { name: IconName; size?: number; color: ColorValue; weight?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      {(ICONS[name] as readonly Shape[]).map((shape, i) =>
        shape[0] === "p" ? (
          <Path key={i} d={shape[1]} />
        ) : shape[0] === "c" ? (
          <Circle key={i} cx={shape[1]} cy={shape[2]} r={shape[3]} />
        ) : (
          <Rect key={i} x={shape[1]} y={shape[2]} width={shape[3]} height={shape[4]} rx={shape[5]} />
        ),
      )}
    </Svg>
  );
}
