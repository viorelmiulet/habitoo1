import type { CSSProperties, ReactNode } from "react";
import { HbIcon } from "@/components/icons/HbIcon";
import { HB_GLYPHS, type HbGlyph } from "@/components/icons/hb-glyphs";
import type { CoverCard, PageCover as PageCoverData } from "@/lib/marketing/page-covers";
import { PHONE_SHOT_SIZE, phoneShotUrl, webShotVars, type CoverShot } from "@/lib/marketing/site-shots";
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

/**
 * Coperta cu o captură din interfața nouă (SP4), ca `cv` cu `win` și `ph` din model: fereastra platformei web,
 * telefonul sau amândouă (`duo`). Captura web este un fundal ales din CSS după temă, deci se descarcă o singură
 * variantă; raportul laturilor ține locul imaginii până vine. Datele din capturi sunt inventate („Exemplu”).
 */
export function ShotCover({ glyph, shot, label, className, lazy }: { glyph: HbGlyph; shot: CoverShot; label: string; className?: string; lazy?: boolean }) {
  const [top, bottom, paths] = HB_GLYPHS[glyph];
  const layout = shot.web && shot.phone ? "duo" : shot.phone ? "solo" : "win";
  return (
    <div className={cn("sp-cv sp-cv--shot", `sp-cv--${layout}`, className)} role="img" aria-label={label} style={{ "--c1": top, "--c2": bottom } as CSSProperties}>
      <svg viewBox="0 0 24 24" aria-hidden dangerouslySetInnerHTML={{ __html: paths }} />
      {shot.web ? <span className="sp-win sp-shot" style={webShotVars(shot.web) as CSSProperties} /> : null}
      {shot.phone ? <img className="sp-ph" src={phoneShotUrl(shot.phone)} alt="" {...PHONE_SHOT_SIZE} loading={lazy ? "lazy" : "eager"} decoding="async" /> : null}
      <span className="sp-cv__tag">Exemplu</span>
    </div>
  );
}

/** Un card al copertei descris ca date: titlu, o notă și rânduri cu iconiță. */
export function CoverCardView({ card, lead }: { card: CoverCard; lead?: ReactNode }) {
  return (
    <>
      {lead}
      {card.title ? <b>{card.title}</b> : null}
      {card.note ? <span>{card.note}</span> : null}
      {card.rows?.map((line) => <CoverRow key={line.text} glyph={line.glyph} value={line.value}>{line.text}</CoverRow>)}
    </>
  );
}

/** Coperta unei pagini din registrul `PAGE_COVERS`; `lead` pune ceva înaintea primului card (logoul unui portal). */
export function PageCover({ cover, lead, className }: { cover: PageCoverData; lead?: ReactNode; className?: string }) {
  if (cover.shot) return <ShotCover glyph={cover.glyph} shot={cover.shot} label={cover.label} className={className} />;
  return (
    <PublicCover
      glyph={cover.glyph}
      label={cover.label}
      className={className}
      first={<CoverCardView card={cover.first} lead={lead} />}
      second={<CoverCardView card={cover.second} />}
    />
  );
}
