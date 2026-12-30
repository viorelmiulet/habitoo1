import { Link } from "@tanstack/react-router";
import type { CSSProperties, ReactNode } from "react";
import { HbIcon } from "@/components/icons/HbIcon";
import { HB_GLYPHS, type HbGlyph } from "@/components/icons/hb-glyphs";
import { answerForPath, heroParts } from "@/lib/marketing/answer-content";
import { contentModified } from "@/lib/marketing/content-revisions";
import { cn } from "@/lib/utils";
import { CrmLink } from "./CrmLink";
import { HabiNote } from "./Habi";
import type { FaqItem } from "./FaqSection";
import { PublicLayout } from "./PublicLayout";

/**
 * Piesele paginilor publice din SP2, după vederile `fn`, `int` și `pr` din `docs/model-site.html`:
 * drumul paginii, titlul cu un paragraf și coperta, „Ce câștigi”, „Cum lucrezi”, limitele și întrebările.
 * Sunt numai prezentare: textele vin din sursele paginilor, neschimbate.
 */
export const PUBLIC_CTA = "Începe gratuit 90 de zile";

/** Cadrul unei pagini publice în stilul modelului. */
export function PublicPage({ children, footerDescription }: { children: ReactNode; footerDescription?: string }) {
  return (
    <PublicLayout footerDescription={footerDescription}>
      <div className="sp-page">{children}</div>
    </PublicLayout>
  );
}

export type Crumb = { label: string; to?: string };

/** Drumul paginii, ca `.bc` din model; ultima intrare este pagina curentă. */
export function Crumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Navigare" className="sp-w sp-bc">
      {items.map((item, index) => (
        <span key={item.label} className="contents">
          {index > 0 ? <span aria-hidden>/</span> : null}
          {item.to ? <a href={item.to}>{item.label}</a> : <span aria-current={index === items.length - 1 ? "page" : undefined}>{item.label}</span>}
        </span>
      ))}
    </nav>
  );
}

const dateLabel = (iso: string) => new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

/** Titlul cu același text, în care un cuvânt cu cratimă („CRM-ul”, „într-o”) nu se rupe pe două rânduri, ca în model. */
function UnbrokenWords({ text }: { text: string }) {
  if (!text.includes("-")) return <>{text}</>;
  return <>{text.split(/(\s+)/).map((word, index) => (word.includes("-") ? <span key={index} className="whitespace-nowrap">{word}</span> : word))}</>;
}

/** Butoanele obișnuite ale unei pagini: începutul gratuit și demonstrația. */
export function StartActions() {
  return (
    <>
      <CrmLink to="/register" className="sp-gb">{PUBLIC_CTA}</CrmLink>
      <Link to="/contact" search={{ interes: "demo" }} className="sp-gh">Solicită o demonstrație</Link>
    </>
  );
}

/**
 * Începutul paginii, ca `hero` din model: drumul, titlul, un paragraf, butoanele și coperta în dreapta
 * (pe telefon coperta vine după titlu și butoane). Sub titlu stau cel mult două propoziții scurte (`heroParts`);
 * restul textului rămâne mai jos, la „Pe larg” (`HeroRest` sau `heroParts(...).rest`), o singură dată.
 * Sub butoane apare data ultimei actualizări. Titlurile lungi primesc o treaptă de mărime mai mică.
 */
export function PageHero({ path, crumbs, title, heading, text, intro, above, actions, note, habi, cover, children }: {
  path: string;
  crumbs?: Crumb[];
  /** Textul titlului; `heading` îl poate afișa altfel (numărul de portaluri care numără), cu același text. */
  title: string;
  heading?: ReactNode;
  /** Paragraful paginii când nu are răspuns scurt; sub titlu ajung numai primele propoziții (`heroParts`). */
  text?: string;
  /** Introducerea unei pagini de portal adăugate din SuperAdmin, care nu se află în registrul static. */
  intro?: readonly string[];
  above?: ReactNode;
  /** Butoanele de sub paragraf; `null` le scoate de tot (dicționarul, paginile fără îndemn sus). */
  actions?: ReactNode;
  note?: string;
  /** Habi mic, sub butoane, cu un text scurt (paginile unde este vorba despre AI); o singură dată pe pagină. */
  habi?: string;
  cover: ReactNode;
  children?: ReactNode;
}) {
  const answer = answerForPath(path);
  const lead = heroParts(path, text, intro).lead;
  const modified = contentModified(path);
  return (
    <>
      {crumbs ? <Crumbs items={crumbs} /> : null}
      <div className="sp-w sp-hero">
        <div>
          {above}
          <h1 className={cn(title.length > 60 && "sp-h1-long")}>{heading ?? <UnbrokenWords text={title} />}</h1>
          {lead ? <p data-public-lead>{lead}</p> : null}
          {children}
          {actions === null ? null : <div className="sp-act">{actions ?? <StartActions />}</div>}
          {note || (answer && modified) ? (
            <small>
              {note}
              {note && answer && modified ? " " : null}
              {answer && modified ? <>Actualizat: <time dateTime={modified}>{dateLabel(modified)}</time></> : null}
            </small>
          ) : null}
          {habi ? <HabiNote>{habi}</HabiNote> : null}
        </div>
        {cover}
      </div>
    </>
  );
}

/** O secțiune simplă cu titlu (și, opțional, un paragraf) deasupra conținutului. */
export function Block({ title, text, id, band, children }: { title: string; text?: ReactNode; id?: string; band?: boolean; children: ReactNode }) {
  return (
    <section id={id} className={band ? "sp-band" : undefined}>
      <div className="sp-w">
        <div className="sp-sh">
          <h2>{title}</h2>
          {text ? <p>{text}</p> : null}
        </div>
        {children}
      </div>
    </section>
  );
}

/** O secțiune pe două coloane, ca `.tw` din model: titlul în stânga, conținutul în dreapta. */
export function Split({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id}>
      <div className="sp-w sp-tw">
        <h2>{title}</h2>
        <div>{children}</div>
      </div>
    </section>
  );
}

export type Benefit = { glyph: HbGlyph; title: string; text: ReactNode };

/** „Ce câștigi”, ca `.bn` din model: iconiță, titlu și o explicație. */
export function Benefits({ title = "Ce câștigi", text, items, children }: { title?: string; text?: string; items: Benefit[]; children?: ReactNode }) {
  return (
    <Block title={title} text={text}>
      <ul className="sp-bn">
        {items.map((item) => (
          <li key={item.title} className="hb-h">
            <HbIcon glyph={item.glyph} size="m" />
            <span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </span>
          </li>
        ))}
      </ul>
      {children}
    </Block>
  );
}

/** „Cum lucrezi”, ca `steps` din model: pași numerotați sub o linie în culoarea paginii. */
export function Steps({ title = "Cum lucrezi", glyph, items }: { title?: string; glyph: HbGlyph; items: readonly { title: string; text: string }[] }) {
  return (
    <Block title={title}>
      <ol className={cn("sp-st", items.length === 3 && "sp-st-3", items.length === 2 && "sp-st-2")} style={{ "--c1": HB_GLYPHS[glyph][0] } as CSSProperties}>
        {items.map((item) => (
          <li key={item.title}>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </li>
        ))}
      </ol>
    </Block>
  );
}

/** O listă de propoziții, cu linie între ele (limite, „Bine de știut”, „Ce poți face”). */
export function Lines({ title, items, id }: { title: string; items: readonly string[]; id?: string }) {
  return (
    <Split title={title} id={id}>
      <ul className="sp-lines">
        {items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </Split>
  );
}

/** Text curgător pe două coloane: titlul în stânga, paragrafele în dreapta. */
export function Prose({ title, paragraphs, children }: { title: string; paragraphs: readonly string[]; children?: ReactNode }) {
  if (!paragraphs.length && !children) return null;
  return (
    <Split title={title}>
      <div className="sp-prose">
        {paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        {children}
      </div>
    </Split>
  );
}

/** Întrebările, ca `qa` din model: listă care se deschide, cu tot textul în HTML-ul de la server. */
export function Questions({ title = "Întrebări frecvente", items }: { title?: string; items: readonly FaqItem[] }) {
  return (
    <Split title={title} id="intrebari">
      <div className="sp-faq">
        {items.map((item) => (
          <details key={item.q}>
            <summary>{item.q}</summary>
            <p className="faq-answer">{item.a}</p>
          </details>
        ))}
      </div>
    </Split>
  );
}

/** Legături spre pagini apropiate. */
export function MoreLinks({ title = "Vezi și", links }: { title?: string; links: readonly { label: string; href: string }[] }) {
  if (!links.length) return null;
  return (
    <Split title={title}>
      <ul className="sp-po sp-chips">
        {links.map((link) => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}
      </ul>
    </Split>
  );
}

/** Îndemnul de la finalul paginii, pe banda bleumarin. */
export function EndBand({
  title = "Gata să-ți organizezi agenția?",
  text = "Creează agenția în câteva minute, invită echipa și începe să lucrezi dintr-un singur sistem: portofoliu, clienți, cereri, lead-uri, matching și rapoarte.",
}: { title?: string; text?: string }) {
  return (
    <section className="sp-band">
      <div className="sp-w sp-end">
        <div className="sp-sh">
          <h2>{title}</h2>
          <p>{text}</p>
        </div>
        <div className="sp-act">
          <CrmLink to="/register" className="sp-gb">{PUBLIC_CTA}</CrmLink>
          <Link to="/contact" search={{ interes: "demo" }} className="sp-gh">Solicită o demonstrație</Link>
        </div>
      </div>
    </section>
  );
}
