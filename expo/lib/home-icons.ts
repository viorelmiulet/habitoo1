// The drawings of Acasă, copied from the approved model: each function's two colours and its shapes on a 24-unit grid.
// The paths are the model's own, unchanged; `origin` is the point a moving part turns or grows about (the model's
// fill-box rule, measured in a browser). No React Native imports: the rules run under `bun test`.
import type { IconMotion } from "./icon-motion";

/** How a shape is painted: `a` white, `b` white at 58%, `k` the tile's darker colour, `sa` a white 2-unit line, `line` a line in the darker colour, `w` wide. */
export type IconPaint = "a" | "b" | "k" | "sa" | "line";

export interface IconShape {
  t: "path" | "rect" | "circle" | "ellipse";
  paint: IconPaint;
  /** The width of a `line`. */
  w?: number;
  d?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rx?: number;
  ry?: number;
  cx?: number;
  cy?: number;
  r?: number;
}

/** Shapes that stand still together, or one part that moves on its own. */
export type IconLayer =
  | { motion: null; shapes: IconShape[] }
  | { motion: IconMotion; origin: [number, number]; /** The dash a `draw` line is revealed along, in grid units. */ dash?: number; shapes: IconShape[] };

export interface HomeIconArt {
  /** The gradient's start (top) and end; the end also tints the shadow and the `k` shapes. */
  c1: string;
  c2: string;
  layers: IconLayer[];
}

export const HOME_ICONS = {
  habi: {
    c1: "#a78bfa",
    c2: "#6d3fe0",
    layers: [
      { motion: "pop", origin: [10.0, 10.7], shapes: [{ t: "path", paint: "a", d: "M10 3c.9 5 2.6 6.800 7.600 7.700C12.600 11.600 10.900 13.400 10 18.400 9.100 13.400 7.400 11.600 2.400 10.700 7.400 9.800 9.100 8 10 3z" }] },
      { motion: "spin", origin: [18, 17], shapes: [{ t: "path", paint: "b", d: "M18 13c.5 2.600 1.300 3.500 3.900 4-2.600.5-3.400 1.400-3.900 4-.5-2.600-1.300-3.500-3.900-4 2.600-.5 3.400-1.400 3.900-4z" }] },
      { motion: null, shapes: [{ t: "circle", paint: "b", cx: 18.5, cy: 5, r: 1.7 }] },
    ],
  },
  ans: {
    c1: "#5ea9ff",
    c2: "#1f66d6",
    layers: [
      { motion: "grow", origin: [17.25, 21], shapes: [{ t: "path", paint: "b", d: "M13 9h7a1.500 1.500 0 0 1 1.500 1.500V21H13z" }] },
      { motion: "grow", origin: [8, 21], shapes: [{ t: "path", paint: "a", d: "M4 3h8a1.500 1.500 0 0 1 1.500 1.500V21h-11V4.500A1.500 1.500 0 0 1 4 3z" }] },
      { motion: null, shapes: [{ t: "path", paint: "k", d: "M5 6h2v2H5zm4 0h2v2H9zM5 10h2v2H5zm4 0h2v2H9zM5 14h2v2H5zm4 0h2v2H9zm7-2h2v2h-2zm0 4h2v2h-2z" }] },
    ],
  },
  clip: {
    c1: "#ff7d8a",
    c2: "#d92e4c",
    layers: [
      { motion: "clap", origin: [2.5, 9], shapes: [{ t: "path", paint: "b", d: "M2.500 9 3 5.500l17-3 .8 3.600z" }] },
      { motion: null, shapes: [{ t: "rect", paint: "a", x: 2.5, y: 9.5, width: 19, height: 12, rx: 2.5 }] },
      { motion: "pop", origin: [12.5, 15.5], shapes: [{ t: "path", paint: "k", d: "m10 12.500 5 3-5 3z" }] },
    ],
  },
  cal: {
    c1: "#ff9f5a",
    c2: "#dd5a12",
    layers: [
      { motion: null, shapes: [{ t: "rect", paint: "a", x: 3, y: 5, width: 18, height: 16.5, rx: 3 }, { t: "path", paint: "b", d: "M6.500 2h2v5h-2zm9 0h2v5h-2z" }, { t: "path", paint: "k", d: "M3 9h18v1.500H3z" }] },
      { motion: "draw", origin: [11.9, 15.7], dash: 30, shapes: [{ t: "path", paint: "line", w: 2.2, d: "m8 15.500 2.800 2.700 5-5" }] },
    ],
  },
  con: {
    c1: "#4fd1a5",
    c2: "#0d8a62",
    layers: [
      { motion: null, shapes: [{ t: "path", paint: "a", d: "M5 2h8l5 5v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" }, { t: "path", paint: "line", w: 1.5, d: "M6 9h7M6 12.500h5M6 18c1.500-3 2.500 1.500 4-.5s2 .5 3 0" }] },
      { motion: "l", origin: [18.15, 14.35], shapes: [{ t: "path", paint: "b", d: "m21 9.500 2 2-7 7-2.700.7.700-2.700z" }] },
    ],
  },
  col: {
    c1: "#2dd4d0",
    c2: "#08858c",
    layers: [
      { motion: "r", origin: [12.25, 8], shapes: [{ t: "path", paint: "a", d: "M3 6h11V2.500L21.500 8 14 13.500V10H3z" }] },
      { motion: "l", origin: [11.75, 16], shapes: [{ t: "path", paint: "b", d: "M21 14H10v-3.500L2.500 16l7.500 5.500V18h11z" }] },
    ],
  },
  own: {
    c1: "#ffc94d",
    c2: "#cf8a00",
    layers: [
      { motion: null, shapes: [{ t: "path", paint: "a", d: "M11 2 1.500 10H4v10.500h14V10h2.500z" }, { t: "circle", paint: "k", cx: 11, cy: 11, r: 2.5 }, { t: "path", paint: "k", d: "M6.500 18.500a4.500 4.500 0 0 1 9 0z" }, { t: "circle", paint: "b", cx: 19, cy: 17.5, r: 4.5 }] },
      { motion: "pop", origin: [19.0, 17.5], shapes: [{ t: "path", paint: "sa", d: "M19 15.300v4.400m-2.200-2.200h4.400" }] },
    ],
  },
  acp: {
    c1: "#8b9dff",
    c2: "#3f4fd3",
    layers: [
      { motion: null, shapes: [{ t: "path", paint: "b", d: "M11 4h2v15h-2zM7 19h10v2.500H7z" }] },
      { motion: "ring", origin: [12, 5.5], shapes: [{ t: "path", paint: "a", d: "M3 5.500h18v2H3z" }, { t: "path", paint: "a", d: "M1 14.500 5 7l4 7.500a4 4 0 0 1-8 0zM15 14.500 19 7l4 7.500a4 4 0 0 1-8 0z" }] },
    ],
  },
  stu: {
    c1: "#f58be0",
    c2: "#b8289e",
    layers: [
      { motion: null, shapes: [{ t: "rect", paint: "a", x: 2, y: 5, width: 17, height: 16, rx: 3 }, { t: "circle", paint: "k", cx: 7, cy: 10, r: 1.7 }] },
      { motion: "up", origin: [10.75, 16], shapes: [{ t: "path", paint: "k", d: "m4 18.500 4.500-5 3 3 2.500-2.500 3.500 4.500z" }] },
      { motion: "pop", origin: [19.5, 4.9], shapes: [{ t: "path", paint: "b", d: "M19.500 1c.5 2.600 1.300 3.400 3.900 3.900-2.600.5-3.400 1.300-3.900 3.900-.5-2.600-1.300-3.400-3.900-3.900 2.600-.5 3.400-1.300 3.900-3.900z" }] },
    ],
  },
  pln: {
    c1: "#7dd3fc",
    c2: "#0b7fb5",
    layers: [
      { motion: null, shapes: [{ t: "rect", paint: "b", x: 2.5, y: 2.5, width: 19, height: 19, rx: 2 }] },
      { motion: "draw", origin: [12, 12], dash: 86, shapes: [{ t: "path", paint: "sa", d: "M3 3h18v18h-7M3 3v18h6M3 12h7m4 0h7M12 3v5" }] },
    ],
  },
  com: {
    c1: "#dba273",
    c2: "#8a4e22",
    layers: [
      { motion: null, shapes: [{ t: "ellipse", paint: "b", rx: 6.5, ry: 3, cx: 9, cy: 18.5 }, { t: "ellipse", paint: "b", rx: 6.5, ry: 3, cx: 9, cy: 14.5 }] },
      { motion: "up", origin: [14.5, 8], shapes: [{ t: "circle", paint: "a", cx: 14.5, cy: 8, r: 6.5 }] },
      { motion: null, shapes: [{ t: "path", paint: "line", w: 1.6, d: "m12.300 10.300 4.400-4.600" }, { t: "circle", paint: "k", cx: 12.5, cy: 6.2, r: 1.1 }, { t: "circle", paint: "k", cx: 16.5, cy: 9.8, r: 1.1 }] },
    ],
  },
  rap: {
    c1: "#74dd6b",
    c2: "#2b8f30",
    layers: [
      { motion: "grow", origin: [5, 21.5], shapes: [{ t: "rect", paint: "b", x: 2.5, y: 13, width: 5, height: 8.5, rx: 1.5 }] },
      { motion: "grow", origin: [12, 21.5], shapes: [{ t: "rect", paint: "a", x: 9.5, y: 8, width: 5, height: 13.5, rx: 1.5 }] },
      { motion: "grow", origin: [19, 21.5], shapes: [{ t: "rect", paint: "b", x: 16.5, y: 3, width: 5, height: 18.5, rx: 1.5 }] },
    ],
  },
  obi: {
    c1: "#ff8f6b",
    c2: "#c93a1c",
    layers: [
      { motion: null, shapes: [{ t: "circle", paint: "b", cx: 11, cy: 13, r: 9.5 }, { t: "circle", paint: "k", cx: 11, cy: 13, r: 6 }, { t: "circle", paint: "a", cx: 11, cy: 13, r: 3.2 }] },
      { motion: "l", origin: [16.25, 7.75], shapes: [{ t: "path", paint: "sa", d: "m11 13 8-8m-2.500-2.500V7.500H21.500" }] },
    ],
  },
  age: {
    c1: "#9fb4c8",
    c2: "#4b6680",
    layers: [
      { motion: null, shapes: [{ t: "path", paint: "b", d: "M4 11h16v10.500H4z" }] },
      { motion: "up", origin: [11.9999, 7.9], shapes: [{ t: "path", paint: "a", d: "M3.500 2.500h17L23 9a3.600 3.600 0 0 1-7.200.500 3.800 3.800 0 0 1-7.600 0A3.600 3.600 0 0 1 1 9z" }] },
      { motion: null, shapes: [{ t: "path", paint: "a", d: "M13 14h4.500v7.500H13zM6 14h4.500v4H6z" }] },
    ],
  },
  usr: {
    c1: "#c3d65c",
    c2: "#6c8412",
    layers: [
      { motion: "r", origin: [17, 8], shapes: [{ t: "circle", paint: "b", cx: 17, cy: 8, r: 3.5 }] },
      { motion: "r", origin: [19.0012, 16.662], shapes: [{ t: "path", paint: "b", d: "M15 13.500a6.500 6.500 0 0 1 8 6.500h-7z" }] },
      { motion: "up", origin: [9, 7], shapes: [{ t: "circle", paint: "a", cx: 9, cy: 7, r: 4.5 }] },
      { motion: null, shapes: [{ t: "path", paint: "a", d: "M1 21a8 8 0 0 1 16 0z" }] },
    ],
  },
  tic: {
    c1: "#59c7f5",
    c2: "#1787bd",
    layers: [
      { motion: null, shapes: [{ t: "path", paint: "b", d: "M10 8h10.500A2.500 2.500 0 0 1 23 10.500v6a2.500 2.500 0 0 1-2.500 2.500H20v3.500L16 19h-6z" }] },
      { motion: "pop", origin: [9.5, 10], shapes: [{ t: "path", paint: "a", d: "M4 2h11a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H9l-4.500 4V14H4a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3z" }] },
      { motion: null, shapes: [{ t: "path", paint: "k", d: "M5 6h9v1.600H5zm0 3h6v1.600H5z" }] },
    ],
  },
  bel: {
    c1: "#f3e45c",
    c2: "#a99400",
    layers: [
      { motion: "ring", origin: [12, 2], shapes: [{ t: "path", paint: "a", d: "M12 2a7 7 0 0 1 7 7v5l2 3.500H3L5 14V9a7 7 0 0 1 7-7z" }, { t: "path", paint: "b", d: "M9 19h6a3 3 0 0 1-6 0z" }] },
      { motion: "pop", origin: [19.5, 4.5], shapes: [{ t: "circle", paint: "b", cx: 19.5, cy: 4.5, r: 3 }] },
    ],
  },
  // The administrator's functions (the model's „Administrator platformă” account).
  inb: {
    c1: "#ff9f5a",
    c2: "#dd5a12",
    layers: [
      { motion: "up", origin: [12, 7.75], shapes: [{ t: "path", paint: "b", d: "M10.500 2h3v6H17l-5 5.500L7 8h3.500z" }] },
      { motion: null, shapes: [{ t: "path", paint: "a", d: "M2 13h5.500a4.500 4.500 0 0 0 9 0H22v6a2.500 2.500 0 0 1-2.500 2.500h-15A2.500 2.500 0 0 1 2 19z" }] },
    ],
  },
  abo: {
    c1: "#f2c464",
    c2: "#a86f14",
    layers: [
      { motion: "up", origin: [12, 10], shapes: [{ t: "path", paint: "a", d: "m2 6 5.500 5L12 3l4.500 8L22 6l-2 11H4z" }] },
      { motion: null, shapes: [{ t: "rect", paint: "b", x: 4, y: 18.5, width: 16, height: 3, rx: 1 }] },
    ],
  },
  por: {
    c1: "#4fd1a5",
    c2: "#0d8a62",
    layers: [
      { motion: null, shapes: [{ t: "circle", paint: "b", cx: 12, cy: 12, r: 10 }] },
      { motion: "draw", origin: [12, 12], dash: 64.1, shapes: [{ t: "path", paint: "sa", d: "M2.500 12h19M12 2c-6 6-6 14 0 20 6-6 6-14 0-20z" }] },
    ],
  },
  web: {
    c1: "#8fd0c4",
    c2: "#2f7d72",
    layers: [
      { motion: null, shapes: [{ t: "rect", paint: "b", x: 2, y: 3, width: 20, height: 18, rx: 3 }, { t: "path", paint: "a", d: "M5 3h14a3 3 0 0 1 3 3v2H2V6a3 3 0 0 1 3-3z" }] },
      { motion: "r", origin: [12.5, 15], shapes: [{ t: "path", paint: "sa", d: "m10 17.500 5-5m-4 0h4v4" }] },
    ],
  },
  // SA1: the site's own drawings for „Date de test”, „Jurnal audit” and „Elemente șterse” (src/components/icons/hb-glyphs.ts).
  eps: {
    c1: "#9be36f",
    c2: "#4c9120",
    layers: [
      { motion: null, shapes: [{ t: "path", paint: "b", d: "M8.500 2h7v2.500h-7z" }, { t: "path", paint: "a", d: "M9.500 4.500h5V10l6 9a2 2 0 0 1-1.700 3H5.200a2 2 0 0 1-1.700-3l6-9z" }] },
      { motion: "up", origin: [12, 16.5], shapes: [{ t: "path", paint: "k", d: "m7 16 1.500-2.500h7L17 16l2 3.500H5z" }] },
    ],
  },
  sca: {
    c1: "#7db9d8",
    c2: "#2c6485",
    layers: [
      { motion: null, shapes: [{ t: "path", paint: "a", d: "M12 1.500 21 5v6c0 6-4 9.500-9 11.500C7 20.500 3 17 3 11V5z" }] },
      { motion: "draw", origin: [12, 12], dash: 13, shapes: [{ t: "path", paint: "line", w: 2.3, d: "m8 12 3 3 5.500-6" }] },
    ],
  },
  cos: {
    c1: "#c0a7a0",
    c2: "#76564d",
    layers: [
      { motion: "ring", origin: [12, 4.5], shapes: [{ t: "path", paint: "b", d: "M8.500 2h7v2.500H21V7H3V4.500h5.500z" }] },
      { motion: null, shapes: [{ t: "path", paint: "a", d: "M4.500 8.500h15L18 22H6z" }, { t: "path", paint: "k", d: "M9 11.500h1.700V19H9zm4.300 0H15V19h-1.700z" }] },
    ],
  },
  env: {
    c1: "#ff8a8a",
    c2: "#c23a4a",
    layers: [
      { motion: null, shapes: [{ t: "rect", paint: "b", x: 1.5, y: 5, width: 21, height: 15, rx: 2.5 }] },
      { motion: "up", origin: [12, 9.5], shapes: [{ t: "path", paint: "a", d: "M1.500 7A2.500 2.500 0 0 1 4 4.500h16A2.500 2.500 0 0 1 22.500 7L12 14.500z" }] },
    ],
  },
  cam: {
    c1: "#73b8ff",
    c2: "#2459b8",
    layers: [{ motion: "r", origin: [12, 10.75], shapes: [{ t: "path", paint: "a", d: "M22.500 1.500 1.500 10l6.500 2.500z" }, { t: "path", paint: "b", d: "M22.500 1.500 8 12.500V20l4-4.500 5.500 3z" }] }],
  },
  meg: {
    c1: "#ffa07a",
    c2: "#c4512b",
    layers: [
      { motion: "ring", origin: [9.25, 10], shapes: [{ t: "path", paint: "a", d: "M18 3v14L8 14H4.500a4 4 0 0 1 0-8H8z" }] },
      { motion: null, shapes: [{ t: "path", paint: "b", d: "M5.500 14.500h4L11 21H7.500zM19.500 7a3.500 3.500 0 0 1 0 6z" }] },
    ],
  },
  blo: {
    c1: "#7ee0b8",
    c2: "#1f8f68",
    layers: [
      { motion: null, shapes: [{ t: "rect", paint: "b", x: 2, y: 3, width: 16, height: 18, rx: 2.5 }, { t: "path", paint: "k", d: "M5 7h10v1.600H5zm0 4h6v1.600H5z" }] },
      { motion: "l", origin: [16, 14.25], shapes: [{ t: "path", paint: "a", d: "m19.500 7.500 3 3-9 9L9.500 21l1-4.500z" }] },
    ],
  },
  nou: {
    c1: "#ff86a5",
    c2: "#b92b55",
    layers: [
      { motion: null, shapes: [{ t: "path", paint: "b", d: "M3.500 12h17v9.500h-17z" }] },
      { motion: "up", origin: [12, 6.5], shapes: [{ t: "path", paint: "a", d: "M2 7h20v4.500H2zM12 7C9 7 6.500 6 6.500 4S9 1.500 12 7c3-5.500 5.500-5 5.500-3S15 7 12 7z" }] },
      { motion: null, shapes: [{ t: "path", paint: "k", d: "M11 7h2v14.500h-2z" }] },
    ],
  },
  rec: {
    c1: "#e4e06a",
    c2: "#8f8a12",
    layers: [
      { motion: null, shapes: [{ t: "rect", paint: "b", x: 1.5, y: 3, width: 21, height: 14, rx: 2 }] },
      { motion: "pop", origin: [13, 10], shapes: [{ t: "path", paint: "a", d: "m10 6.500 6 3.500-6 3.500z" }] },
      { motion: null, shapes: [{ t: "path", paint: "a", d: "M8 19h8v2.500H8z" }] },
    ],
  },
  muz: {
    c1: "#cf9bff",
    c2: "#7a3bc4",
    layers: [
      { motion: "ring", origin: [14.5, 10.25], shapes: [{ t: "path", paint: "a", d: "M8 3.500 21 1.500V16h-2.500V7l-8 1.300V19H8z" }] },
      { motion: null, shapes: [{ t: "circle", paint: "b", cx: 6.5, cy: 19, r: 4 }, { t: "circle", paint: "b", cx: 17, cy: 16, r: 4 }] },
    ],
  },
  pin: {
    c1: "#ff7f6e",
    c2: "#bf2f22",
    layers: [
      { motion: "up", origin: [12, 11.5], shapes: [{ t: "path", paint: "a", d: "M12 1.500a7.500 7.500 0 0 1 7.500 7.500c0 5-7.500 12.500-7.500 12.500S4.500 14 4.500 9A7.500 7.500 0 0 1 12 1.500z" }] },
      { motion: null, shapes: [{ t: "circle", paint: "k", cx: 12, cy: 9, r: 3 }] },
    ],
  },
  plg: {
    c1: "#5ec8e0",
    c2: "#1a7f99",
    layers: [
      { motion: "up", origin: [12, 7], shapes: [{ t: "rect", paint: "b", x: 8, y: 2, width: 2.2, height: 6, rx: 1.1 }, { t: "rect", paint: "b", x: 13.8, y: 2, width: 2.2, height: 6, rx: 1.1 }] },
      { motion: null, shapes: [{ t: "path", paint: "a", d: "M5.500 7h13v4.200a6.500 6.500 0 0 1-5.300 6.400V22h-2.400v-4.400a6.500 6.500 0 0 1-5.300-6.400z" }] },
    ],
  },
  fee: {
    c1: "#ffb36b",
    c2: "#d9691a",
    layers: [
      { motion: null, shapes: [{ t: "circle", paint: "a", cx: 6, cy: 18, r: 2.6 }] },
      { motion: "draw", origin: [12, 12], dash: 39, shapes: [{ t: "path", paint: "sa", d: "M4 11a9 9 0 0 1 9 9M4 4.500A15.500 15.500 0 0 1 19.500 20" }] },
    ],
  },
  api: {
    c1: "#9aa5f5",
    c2: "#4a56c4",
    layers: [
      { motion: "l", origin: [6, 12], shapes: [{ t: "path", paint: "sa", d: "m8.500 6.500-5.500 5.500 5.500 5.500" }] },
      { motion: "r", origin: [18, 12], shapes: [{ t: "path", paint: "sa", d: "m15.500 6.500 5.500 5.500-5.500 5.500" }] },
      { motion: null, shapes: [{ t: "path", paint: "b", d: "m13.200 4.500 1.900.500-4.300 14.500-1.900-.500z" }] },
    ],
  },
  sli: {
    c1: "#b7c0cc",
    c2: "#5d6b7c",
    layers: [
      { motion: null, shapes: [{ t: "rect", paint: "b", x: 3, y: 5, width: 18, height: 2, rx: 1 }, { t: "rect", paint: "b", x: 3, y: 11, width: 18, height: 2, rx: 1 }, { t: "rect", paint: "b", x: 3, y: 17, width: 18, height: 2, rx: 1 }] },
      { motion: "r", origin: [8, 6], shapes: [{ t: "circle", paint: "a", cx: 8, cy: 6, r: 3 }] },
      { motion: "l", origin: [16, 12], shapes: [{ t: "circle", paint: "a", cx: 16, cy: 12, r: 3 }] },
      { motion: "r", origin: [10, 18], shapes: [{ t: "circle", paint: "a", cx: 10, cy: 18, r: 3 }] },
    ],
  },
  jur: {
    c1: "#d9b98a",
    c2: "#8a6a3a",
    layers: [
      { motion: null, shapes: [{ t: "rect", paint: "a", x: 4, y: 2.5, width: 16, height: 19, rx: 2.5 }] },
      { motion: "up", origin: [12, 12], shapes: [{ t: "rect", paint: "k", x: 7, y: 7, width: 10, height: 1.8, rx: 0.9 }, { t: "rect", paint: "k", x: 7, y: 11.1, width: 10, height: 1.8, rx: 0.9 }, { t: "rect", paint: "k", x: 7, y: 15.2, width: 6, height: 1.8, rx: 0.9 }] },
    ],
  },
} satisfies Record<string, HomeIconArt>;

export type HomeIconId = keyof typeof HOME_ICONS;

/** The drawing of each function of the grid (`key` in lib/home-grid.ts). */
export const HOME_ICON_OF: Record<string, HomeIconId> = {
  "habi": "habi",
  "developments": "ans",
  "clips": "clip",
  "calendar": "cal",
  "contracts": "con",
  "collaboration": "col",
  "owner-listings": "own",
  "acp": "acp",
  "studio": "stu",
  "floor-planner": "pln",
  "commissions": "com",
  "reports": "rap",
  "goals": "obi",
  "agency-settings": "age",
  "team": "usr",
  "tickets": "tic",
  "notification-settings": "bel",
  "platform-registrations": "inb",
  "platform-subscriptions": "abo",
  "platform-tickets": "tic",
  "platform-portals": "por",
  "platform-agencies": "age",
  "platform-users": "usr",
  "platform-stats": "rap",
  "platform-web": "web",
  "platform-states": "rap",
  "platform-qa": "eps",
  "platform-audit": "sca",
  "platform-deleted": "cos",
  "platform-portal-hub": "plg",
  "platform-portal-feed": "fee",
  "platform-portal-api": "api",
  "platform-portal-settings": "sli",
  "platform-portal-logs": "jur",
  "platform-immoflux": "col",
  "platform-mail": "env",
  "platform-outreach": "cam",
  "platform-newsletter": "meg",
  "platform-blog": "blo",
  "platform-news": "nou",
  "platform-ads": "rec",
  "platform-music": "muz",
  "platform-ai": "habi",
  "platform-nomenclature": "pin",
  "platform-calculator": "com",
  "platform-deletion-requests": "cos",
};

/** The side of the tile, its corner, the size of the drawing inside it and the grid the drawing is made on. */
export const ICON_TILE = { size: 60, radius: 20, art: 35, grid: 24 } as const;

/** The model's 155° gradient across a square, as start and end points in fractions of its side. */
export const ICON_GRADIENT = (() => {
  const angle = (155 * Math.PI) / 180;
  const [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
  const half = (Math.abs(dx) + Math.abs(dy)) / 2;
  return { start: { x: 0.5 - dx * half, y: 0.5 - dy * half }, end: { x: 0.5 + dx * half, y: 0.5 + dy * half } };
})();

export function homeIcon(key: string): HomeIconArt | null {
  const id = HOME_ICON_OF[key];
  return id ? HOME_ICONS[id] : null;
}
