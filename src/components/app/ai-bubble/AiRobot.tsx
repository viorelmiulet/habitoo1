/**
 * Robotelul asistentului AI — SVG propriu, fără biblioteci. Culorile vin din
 * variabilele temei (bleumarin, auriu, accentul AI), iar animațiile sunt CSS
 * (`.ai-robot*` în src/styles.css) și se opresc la `prefers-reduced-motion`.
 * Imaginea este decorativă: eticheta rămâne pe butonul sau titlul de lângă ea.
 */
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { prefersReducedMotion } from "@/components/motion/use-in-view-once";

/** Robotul clipește rar, la intervale aleatoare între aceste limite (ms). */
export const BLINK_MIN_MS = 3000;
export const BLINK_MAX_MS = 9000;
const BLINK_HOLD_MS = 400;

const NAVY = "var(--color-navy)";
const GOLD = "var(--color-gold)";
const AI = "var(--color-ai)";
const SCREEN = "color-mix(in oklab, var(--color-navy) 45%, black)";
const OUTLINE = "color-mix(in oklab, var(--color-gold) 55%, transparent)";

function Head() {
  return (
    <g>
      <line x1="24" y1="11" x2="24" y2="5" stroke={GOLD} strokeWidth="2" strokeLinecap="round" />
      <circle className="ai-robot-bulb" cx="24" cy="4" r="2.6" fill={GOLD} />
      <rect x="2.5" y="21" width="5" height="11" rx="2.5" fill={GOLD} />
      <rect x="40.5" y="21" width="5" height="11" rx="2.5" fill={GOLD} />
      <rect x="6.5" y="10" width="35" height="31" rx="12" fill={NAVY} stroke={OUTLINE} strokeWidth="1" />
      <rect x="11.5" y="16" width="25" height="18" rx="7.5" fill={SCREEN} />
      <g className="ai-robot-eyes">
        <circle cx="19" cy="23.5" r="2.7" fill={AI} />
        <circle cx="29" cy="23.5" r="2.7" fill={AI} />
      </g>
      <path d="M19.5 28.8 Q24 32.2 28.5 28.8" fill="none" stroke={AI} strokeWidth="1.8" strokeLinecap="round" />
    </g>
  );
}

export function AiRobot({
  variant = "head",
  thinking = false,
  waving = false,
  hand = false,
  className,
}: {
  /** `head`: doar capul (butonul din colț); `full`: cap, corp și mâna care salută. */
  variant?: "head" | "full";
  /** Ochii se mișcă stânga-dreapta cât timp asistentul răspunde. */
  thinking?: boolean;
  /** Mâna salută o dată, la apariție. */
  waving?: boolean;
  /** Varianta `head` primește o mână mică, lângă ureche (bula din colț). */
  hand?: boolean;
  className?: string;
}) {
  const full = variant === "full";
  // Clipitul e pornit din script (interval aleator) și desenat de CSS; la mișcare redusă nu pornește.
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(() => {
        ref.current?.setAttribute("data-blink", "true");
        timer = setTimeout(() => {
          ref.current?.removeAttribute("data-blink");
          wait();
        }, BLINK_HOLD_MS);
      }, BLINK_MIN_MS + Math.random() * (BLINK_MAX_MS - BLINK_MIN_MS));
    };
    wait();
    return () => clearTimeout(timer);
  }, []);
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      focusable="false"
      data-testid="ai-robot"
      data-variant={variant}
      data-thinking={thinking ? "true" : "false"}
      data-waving={waving ? "true" : "false"}
      viewBox={full ? "0 0 72 84" : "0 0 48 44"}
      className={cn("ai-robot shrink-0 overflow-visible", className)}
    >
      {full ? (
        <>
          <g transform="translate(12 0)">
            <Head />
          </g>
          <rect x="31" y="40" width="10" height="5" fill={GOLD} />
          <rect x="18" y="44" width="36" height="32" rx="11" fill={NAVY} stroke={OUTLINE} strokeWidth="1" />
          <path d="M18 54 L10 66" stroke={GOLD} strokeWidth="5" strokeLinecap="round" />
          <g className="ai-robot-arm">
            <path d="M54 54 L63 43" stroke={GOLD} strokeWidth="5" strokeLinecap="round" />
            <circle cx="64" cy="41" r="4" fill={GOLD} />
          </g>
          <circle cx="36" cy="60" r="8.5" fill={GOLD} />
          <path
            d="M32 60.2 L35 63.2 L40.4 57"
            fill="none"
            stroke={NAVY}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <Head />
          {hand ? (
            <g className="ai-robot-hand" data-testid="ai-robot-hand">
              <path d="M44.5 33 L50 25" stroke={GOLD} strokeWidth="3.4" strokeLinecap="round" />
              <circle cx="50.8" cy="23.6" r="2.8" fill={GOLD} />
            </g>
          ) : null}
        </>
      )}
    </svg>
  );
}
