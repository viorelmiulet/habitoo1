import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { HB_GLYPHS, type HbGlyph } from "./hb-glyphs";

export type { HbGlyph } from "./hb-glyphs";

/** Mărimile din model: 60 (antet și grile), 46 (carduri) și 32 (meniu). */
export type HbIconSize = "l" | "m" | "s";

const SIZE_CLASS: Record<HbIconSize, string> = { l: "", m: "hb-ic-m", s: "hb-ic-s" };

/**
 * Singura iconiță a platformei web: desenul din model (trasee neschimbate), cele două culori și mișcarea lui.
 * Mișcarea pornește la trecerea cu mouse-ul peste un părinte `.hb-h` și, cu `go`, la apariție;
 * stilurile `.hb-ic` din `src/styles.css` o opresc la „reducere mișcare”.
 */
export function HbIcon({ glyph, size = "l", go = false, className }: { glyph: HbGlyph; size?: HbIconSize; go?: boolean; className?: string }) {
  const [top, bottom, paths] = HB_GLYPHS[glyph];
  return (
    <span
      data-glyph={glyph}
      aria-hidden
      className={cn("hb-ic", SIZE_CLASS[size], go && "hb-go", className)}
      style={{ "--c1": top, "--c2": bottom } as CSSProperties}
    >
      <svg viewBox="0 0 24 24" aria-hidden dangerouslySetInnerHTML={{ __html: paths }} />
    </span>
  );
}
