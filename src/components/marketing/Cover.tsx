import type { CSSProperties, ReactNode } from "react";
import { HbIcon } from "@/components/icons/HbIcon";
import { HB_GLYPHS, type HbGlyph } from "@/components/icons/hb-glyphs";
import { cn } from "@/lib/utils";

/** Un rând dintr-un card al copertei: iconiță mică, text și, opțional, o valoare în dreapta. */
export function CoverRow({ glyph, value, children }: { glyph: HbGlyph; value?: ReactNode; children: ReactNode }) {
  return (
    <div className="sp-rw">
      <HbIcon glyph={glyph} size="s" />
      {children}
      {value === undefined ? null : <em>{value}</em>}
    </div>
  );
}

/**
 * Coperta unei pagini publice, ca `cv` din `docs/model-site.html`: fundalul în cele două culori ale desenului,
 * desenul mare tăiat la margine și două carduri albe cu exemple. Este desenată în cod (nicio poză de încărcat),
 * are înălțimea fixată prin raportul laturilor, deci pagina nu sare, iar cititorul de ecran primește doar `label`.
 * Conținutul cardurilor este mereu un exemplu; eticheta „Exemplu” o spune și pe ecran.
 */
export function PublicCover({ glyph, label, first, second, className }: { glyph: HbGlyph; label: string; first: ReactNode; second: ReactNode; className?: string }) {
  const [top, bottom, paths] = HB_GLYPHS[glyph];
  return (
    <div className={cn("sp-cv", className)} role="img" aria-label={label} style={{ "--c1": top, "--c2": bottom } as CSSProperties}>
      <svg viewBox="0 0 24 24" aria-hidden dangerouslySetInnerHTML={{ __html: paths }} />
      <div className="sp-fr sp-f1">{first}</div>
      <div className="sp-fr sp-f2" style={{ "--i": 1 } as CSSProperties}>{second}</div>
      <span className="sp-cv__tag">Exemplu</span>
    </div>
  );
}
