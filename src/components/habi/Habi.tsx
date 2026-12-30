/**
 * HB2 — Habi, singurul desen al asistentului: 6 modele, 8 culori, 2 fețe, întreg sau doar capul.
 * Traseele, culorile și mărimile sunt copiate din funcția `H` a modelului aprobat (`docs/model-habi.html`).
 * Mișcarea e numai CSS (`.habi-svg` în src/styles.css) și se oprește la „reducere mișcare”.
 * Desenul e decorativ: eticheta stă pe butonul sau pe textul de lângă el.
 */
import { useId, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { HABI_COLORS, HABI_STANDARD, type HabiLook, type HabiState } from "@/lib/habi/habi-look";

const STAR = "M65 0c1.800 8 4.600 10.800 12.600 12.600C69.600 14.400 66.800 17.200 65 25.200 63.200 17.200 60.400 14.400 52.400 12.600 60.400 10.800 63.200 8 65 0z";
const STATE_CLASS: Record<HabiState, string> = { hi: "s-hi", idle: "", think: "s-think", ok: "s-ok" };

/** Brațul care arată (`AR` din modelul „Turul cu Habi”): traseul, vârful, degetul și mișcarea. */
export type HabiPoint = "l" | "ul" | "ur" | "d";
const POINT: Record<HabiPoint, readonly [side: "L" | "R", d: string, x: number, y: number, fx: number, fy: number, px: number, py: number]> = {
  l: ["L", "M39 110q-14 3-35-3", 3, 107, -14, -2, -5, 0],
  ul: ["L", "M39 111q-43 0-37-88", 2, 21, 0, -14, 0, -5],
  ur: ["R", "M91 111q43 0 37-88", 128, 21, 0, -14, 0, -5],
  d: ["L", "M39 111q-20 1-22 31", 17, 143, 0, 14, 0, 5],
};

type Face = readonly [x: number, y: number, w: number, h: number, r: number];

export function Habi({
  look = HABI_STANDARD,
  state = "idle",
  full = true,
  still = false,
  point,
  className,
}: {
  look?: HabiLook;
  /** `hi` salută o dată, `idle` așteaptă, `think` se gândește, `ok` e bucuros. */
  state?: HabiState;
  /** Întreg (cap, corp, mâini) sau doar capul. */
  full?: boolean;
  /** Fără nicio mișcare (opțiunile din listă, iconița din meniu). */
  still?: boolean;
  /** Ghidul din tur: brațul arată spre stânga, sus-stânga, sus-dreapta sau în jos, iar ochii se uită într-acolo. */
  point?: HabiPoint;
  className?: string;
}) {
  // Fiecare robot are gradientul lui: doi roboți pe aceeași pagină nu și-l împart. Culoarea face parte din nume,
  // așa că nici două pagini montate separat nu își pot strica gradientele între ele.
  const id = `habi-${look.c}-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const G = `url(#${id})`;
  const { a, b, light: l, deep: d } = HABI_COLORS[look.c];
  const L = `color-mix(in srgb, ${l} var(--hm, 100%), ${a})`;
  const F = look.f === "d" ? "#13212e" : "#fff";
  const E = look.f === "d" ? l : d;
  const plain = look.c === "aur" || look.c === "gri";
  const star = (x: number, y: number, k = 1) => (
    <g className="star">
      <path
        transform={`translate(${x - 65 * k} ${y - 12.6 * k}) scale(${k})`}
        d={STAR}
        fill={plain ? "#fff" : "#ffd98a"}
        stroke={plain ? b : "none"}
        strokeWidth="1.5"
      />
    </g>
  );
  const ear = (
    <>
      <rect x="10" y="46" width="14" height="25" rx="7" style={{ fill: L }} />
      <rect x="106" y="46" width="14" height="25" rx="7" style={{ fill: L }} />
    </>
  );
  const std = <rect x="17" y="24" width="96" height="70" rx="29" fill={G} />;

  let hd: ReactNode;
  let dy = 0;
  let face: Face = [28, 37, 74, 45, 20];
  switch (look.m) {
    case "cas":
      dy = 7;
      face = [31, 48, 68, 40, 17];
      hd = (
        <>
          <rect x="88" y="14" width="13" height="26" rx="3" style={{ fill: L }} />
          {star(94, 3, 0.62)}
          <path d="M23 46h84v35a14 14 0 0 1-14 14H37a14 14 0 0 1-14-14z" fill={G} />
          <path d="M14 49 58.500 14.500a10.500 10.500 0 0 1 13 0L116 49" fill={G} style={{ stroke: L }} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
      break;
    case "blc":
      dy = 7;
      face = [31, 48, 68, 36, 14];
      hd = (
        <>
          <path d="M65 16V4" style={{ stroke: L }} strokeWidth="4" strokeLinecap="round" />
          {star(65, 4, 0.8)}
          <rect x="8" y="50" width="22" height="45" rx="7" style={{ fill: L }} />
          <rect x="100" y="50" width="22" height="45" rx="7" style={{ fill: L }} />
          <rect x="22" y="15" width="86" height="80" rx="15" fill={G} />
          <g fill="#fff">
            {[33, 51, 69, 87].map((x, i) => (
              <rect key={x} x={x} y="26" width="10" height="13" rx="3" opacity={i % 2 ? 1 : 0.55} />
            ))}
          </g>
        </>
      );
      break;
    case "rot":
      face = [29, 36, 72, 44, 22];
      hd = (
        <>
          <path d="M65 18V8" style={{ stroke: L }} strokeWidth="5" strokeLinecap="round" />
          <circle cx="65" cy="6" r="7" style={{ fill: L }} />
          <circle cx="21" cy="58" r="11" style={{ fill: L }} />
          <circle cx="109" cy="58" r="11" style={{ fill: L }} />
          <circle cx="65" cy="56" r="43" fill={G} />
        </>
      );
      break;
    case "pis":
      hd = (
        <>
          <path d="M22 44 24 13q1-6 6-3l24 17zM108 44l-2-31q-1-6-6-3L76 27z" fill={G} />
          <path d="m30 33 1-12 11 9zM100 33l-1-12-11 9z" style={{ fill: L }} />
          {std}
          <path d="M21 62 5 58M21 71 6 74M109 62l16-4M109 71l15 3" style={{ stroke: L }} strokeWidth="3.6" strokeLinecap="round" />
        </>
      );
      break;
    case "ast":
      face = [22, 36, 86, 44, 22];
      hd = (
        <>
          <rect x="9" y="42" width="15" height="34" rx="7.5" style={{ fill: L }} />
          <rect x="106" y="42" width="15" height="34" rx="7.5" style={{ fill: L }} />
          <path d="M16 57a49 45 0 0 1 98 0v11a27 27 0 0 1-27 27H43a27 27 0 0 1-27-27z" fill={G} />
          <path d="M113 74q1 17-24 16" fill="none" style={{ stroke: L }} strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="87" cy="90" r="4.5" style={{ fill: L }} />
        </>
      );
      break;
    default:
      hd = (
        <>
          {ear}
          {std}
          {star(65, 12.6)}
        </>
      );
  }
  const [x, y, w, h, r] = face;
  const aim = point ? POINT[point] : null;
  const pointer = aim ? (
    <g className="pk" data-point={point} style={{ "--px": `${aim[6]}px`, "--py": `${aim[7]}px` } as CSSProperties}>
      <path d={aim[1]} fill="none" style={{ stroke: L }} strokeWidth="10" strokeLinecap="round" />
      <path d={`M${aim[2]} ${aim[3]}l${aim[4]} ${aim[5]}`} fill="none" style={{ stroke: L }} strokeWidth="7" strokeLinecap="round" />
      <circle cx={aim[2]} cy={aim[3]} r="7.5" style={{ fill: L }} />
    </g>
  ) : null;
  const eyes = (
    <>
      <rect x="45" y="48" width="9.5" height="15" rx="4.75" />
      <rect x="75.500" y="48" width="9.5" height="15" rx="4.75" />
    </>
  );
  const gaze = point ? `translate(${point === "l" ? -5 : 0} ${point[0] === "u" ? -5 : point === "d" ? 4 : 0})` : undefined;

  return (
    <svg
      className={cn("habi-svg", STATE_CLASS[state], still && "still", point && "pt", className)}
      viewBox={full ? "0 -8 130 160" : "2 -8 126 108"}
      aria-hidden="true"
      focusable="false"
      data-testid="habi"
      data-model={look.m}
      data-color={look.c}
      data-face={look.f}
      data-state={state}
      data-full={full ? "true" : "false"}
    >
      <defs>
        <linearGradient id={id} x1=".2" y1="0" x2=".8" y2="1">
          <stop stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      {full ? <ellipse cx="65" cy="149" rx="27" ry="3.5" fill="#000" opacity=".25" /> : null}
      <g className="bob">
        {full ? (
          <>
            {look.m === "pis" ? <path d="M88 134q26 4 25-18" fill="none" stroke={b} strokeWidth="7" strokeLinecap="round" /> : null}
            {aim?.[0] === "L" ? pointer : <path d="M39 109q-13 3-15 17" fill="none" style={{ stroke: L }} strokeWidth="10" strokeLinecap="round" />}
            {aim?.[0] === "R" ? pointer : (
              <g className="arm">
                <path d="M91 109q15-3 17-20" fill="none" style={{ stroke: L }} strokeWidth="10" strokeLinecap="round" />
              </g>
            )}
            <path d="M38 116a22 22 0 0 1 22-22h10a22 22 0 0 1 22 22v5a21 21 0 0 1-21 21H59a21 21 0 0 1-21-21z" fill={G} />
            <circle cx="65" cy="119" r="11" fill="#fff" />
            <path d="m59.500 119.500 4 4 7.500-8" fill="none" stroke={d} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          </>
        ) : null}
        {hd}
        <rect x={x} y={y} width={w} height={h} rx={r} fill={F} />
        <g transform={`translate(0 ${dy})`}>
          <g fill={E} className="eyes">
            {gaze ? <g transform={gaze}>{eyes}</g> : eyes}
          </g>
          <g className="happy" fill="none" stroke={E} strokeWidth="5" strokeLinecap="round">
            <path d="M43 59q6.500-10 13 0" />
            <path d="M74 59q6.500-10 13 0" />
          </g>
          {/* „Se gândește”: ochii devin trei puncte care sar pe rând. */}
          <g className="think" fill={E}>
            <circle cx="51" cy="56" r="4.5" />
            <circle cx="65" cy="56" r="4.5" />
            <circle cx="79" cy="56" r="4.5" />
          </g>
          <path
            d={look.m === "pis" ? "M57 68q4 5 8 0q4 5 8 0" : "M58.500 69q6.500 5.500 13 0"}
            fill="none"
            stroke={E}
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </g>
    </svg>
  );
}
