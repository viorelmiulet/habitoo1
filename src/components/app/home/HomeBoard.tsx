/**
 * Piesele paginii Acasă din modelul aprobat (`docs/model-web.html`, `V.hom` și `V.sa`): cifrele, vizionarea
 * următoare, „Toate funcțiile”, listele și graficul. Primesc doar date gata pregătite; regulile sunt în
 * `src/lib/home-frame.ts`, iar forma, culorile și mișcarea în regulile `hb-*` din `src/styles.css`.
 */
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { HbIcon, type HbGlyph } from "@/components/icons/HbIcon";
import { MyHabi, endHabiJoy, useHabiJoy, useHabiCopy, useHabiNamed } from "@/components/habi/habi-look-context";
import { CountUp } from "@/components/motion";
import { Skeleton } from "@/components/ui/skeleton";
import { NO_FIGURE, RETRY_LABEL, callUrl, chartSummary, clock, known, routeUrl, viewingLine, type ChartBar, type HomeAgendaItem, type HomeViewing, type QuickItem } from "@/lib/home-frame";

/** Starea unei părți: se încarcă, a sosit sau nu s-a putut citi. */
export type PartState = "loading" | "ready" | "error";
export type Target = { to: LinkProps["to"]; search?: Record<string, unknown>; hash?: string };

const order = (i: number) => ({ "--i": i }) as CSSProperties;
const target = (t: Target) => ({ to: t.to, ...(t.search ? { search: t.search as never } : {}), ...(t.hash ? { hash: t.hash } : {}) });

/** Cât se încarcă o parte: linii de schelet, nu text. */
function Busy({ rows = 2 }: { rows?: number }) {
  return (
    <div role="status" aria-busy="true" className="grid gap-3">
      <span className="sr-only">Se încarcă</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-11 rounded-xl" />
      ))}
    </div>
  );
}

function Retry({ onRetry, what }: { onRetry: () => void; what: string }) {
  return (
    <button type="button" className="hb-retry" onClick={onRetry} aria-label={`${RETRY_LABEL}: ${what}`}>
      {RETRY_LABEL}
    </button>
  );
}

export type FigureView = { key: string; glyph: HbGlyph; value: number | undefined; label: string; opens: string } & Target;

/** Cele patru cifre. O cifră necunoscută arată „–”: cât se încarcă rămâne legătură, la eroare primește „Reîncearcă”. */
export function Figures({ items, state, onRetry }: { items: FigureView[]; state: PartState; onRetry: () => void }) {
  return (
    <div className="hb-kp" data-testid="home-figures">
      {items.map((item, i) => {
        const failed = state !== "loading" && !known(item.value);
        const body = (
          <>
            <HbIcon glyph={item.glyph} size="m" />
            <span>
              <b data-figure={item.key}>{known(item.value) ? <CountUp value={item.value} className="normal-nums" /> : NO_FIGURE}</b>
              <small>{item.label}</small>
            </span>
          </>
        );
        return failed ? (
          <div key={item.key} className="hb-card hb-kpi" style={order(i)} data-figure-card={item.key} data-failed>
            {body}
            <Retry onRetry={onRetry} what={item.label} />
          </div>
        ) : (
          <Link
            key={item.key}
            {...target(item)}
            className="hb-card hb-kpi hb-h"
            style={order(i)}
            data-figure-card={item.key}
            aria-busy={state === "loading" || undefined}
            aria-label={`${known(item.value) ? item.value : "Număr necunoscut"} ${item.label}. Deschide ${item.opens}`}
          >
            {body}
          </Link>
        );
      })}
    </div>
  );
}

/** Cardul cu următoarea vizionare; „Traseu” și „Sună” apar doar cu adresă, respectiv telefon. */
export function NextViewing({ viewing, state, now, onRetry, schedule }: { viewing: HomeViewing | undefined; state: PartState; now: Date; onRetry: () => void; schedule: Target }) {
  const route = routeUrl(viewing?.address);
  const call = callUrl(viewing?.phone);
  return (
    <div className="hb-card hb-box hb-next" style={order(4)} data-testid="home-next-viewing" aria-busy={state === "loading" || undefined}>
      {state === "loading" ? (
        <div>
          <Busy rows={1} />
        </div>
      ) : state === "error" ? (
        <>
          <div>
            <b>{NO_FIGURE}</b>
            <p>Următoarea vizionare nu a putut fi încărcată.</p>
          </div>
          <Retry onRetry={onRetry} what="următoarea vizionare" />
        </>
      ) : viewing ? (
        <>
          <strong>{clock(viewing.at)}</strong>
          <div>
            {viewing.propertyId ? (
              <Link to="/app/properties/$id" params={{ id: viewing.propertyId }}>
                <b>{viewing.propertyTitle ? `Vizionare, ${viewing.propertyTitle}` : viewing.title}</b>
              </Link>
            ) : (
              <b>{viewing.title}</b>
            )}
            <p>{viewingLine(viewing, now)}</p>
          </div>
          {route ? (
            <a className="hb-gb" href={route} target="_blank" rel="noopener noreferrer">
              Traseu
            </a>
          ) : null}
          {call ? (
            <a className="hb-ghost" href={call}>
              Sună
            </a>
          ) : null}
        </>
      ) : (
        <>
          <div>
            <b>Nicio vizionare programată</b>
            <p>Programează una și o vezi aici, cu traseul și telefonul clientului.</p>
          </div>
          <Link {...target(schedule)} className="hb-gb">
            Programează o vizionare
          </Link>
        </>
      )}
    </div>
  );
}

export type QuickAction = { key: string; label: string; glyph: HbGlyph; onClick: () => void };

/** „Toate funcțiile”: iconițele mari, numai pentru ce are voie rolul. */
export function QuickGrid({ items, actions = [] }: { items: QuickItem[]; actions?: QuickAction[] }) {
  const all: ({ kind: "link"; item: QuickItem } | { kind: "action"; item: QuickAction })[] = [];
  // Acțiunile (Habi) stau înaintea ultimei intrări, ca în model: …, Habi, Setări notificări.
  items.forEach((item) => all.push({ kind: "link", item }));
  actions.forEach((item) => all.splice(Math.max(0, all.length - 1), 0, { kind: "action", item }));
  return (
    <div className="hb-card hb-box" style={order(5)} data-testid="home-quick">
      <h2 className="hb-h2">Toate funcțiile</h2>
      <div className="hb-quick">
        {all.map((entry, i) =>
          entry.kind === "link" ? (
            <Link key={entry.item.key} to={entry.item.to as LinkProps["to"]} {...(entry.item.hash ? { hash: entry.item.hash } : {})} className="hb-q hb-h" style={order(i)} data-quick={entry.item.key}>
              <HbIcon glyph={entry.item.glyph} />
              {entry.item.label}
            </Link>
          ) : (
            <button key={entry.item.key} type="button" onClick={entry.item.onClick} className="hb-q hb-h" style={order(i)} data-quick={entry.item.key}>
              <HbIcon glyph={entry.item.glyph} />
              {entry.item.label}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

export type ListRow = { key: string; glyph: HbGlyph; title: string; subtitle: string | null } & Target;

/** O listă cu iconițe („Te așteaptă”, „De rezolvat acum”). */
export function IconList({ title, rows, state, empty, failed, onRetry, index = 5, testId }: { title: string; rows: ListRow[]; state: PartState; empty: string; failed: string; onRetry: () => void; index?: number; testId?: string }) {
  const named = useHabiNamed();
  return (
    <div className="hb-card hb-box" style={order(index)} data-testid={testId} aria-busy={state === "loading" || undefined}>
      <h2 className="hb-h2">{title}</h2>
      {state === "loading" ? (
        <Busy />
      ) : state === "error" ? (
        <div className="hb-li">
          <div>
            <b>{NO_FIGURE}</b>
            <small>{failed}</small>
          </div>
          <Retry onRetry={onRetry} what={title} />
        </div>
      ) : rows.length === 0 ? (
        <p className="hb-note">{empty}</p>
      ) : (
        rows.map((row) => (
          <Link key={row.key} {...target(row)} className="hb-li hb-h" data-row={row.key}>
            <HbIcon glyph={row.glyph} size="m" />
            <div>
              <b>{row.title}</b>
              {row.subtitle ? <small>{named(row.subtitle)}</small> : null}
            </div>
          </Link>
        ))
      )}
    </div>
  );
}

/** „Programul de azi”: activitățile zilei, cu ora. */
export function DayProgram({ items, state, onRetry, open, add }: { items: HomeAgendaItem[] | undefined; state: PartState; onRetry: () => void; open: Target; add: Target }) {
  return (
    <div className="hb-card hb-box" style={order(6)} data-testid="home-program" aria-busy={state === "loading" || undefined}>
      <h2 className="hb-h2">Programul de azi</h2>
      {state === "loading" ? (
        <Busy />
      ) : state === "error" || !items ? (
        <div className="hb-li">
          <div>
            <b>{NO_FIGURE}</b>
            <small>Programul de azi nu a putut fi încărcat.</small>
          </div>
          <Retry onRetry={onRetry} what="programul de azi" />
        </div>
      ) : items.length === 0 ? (
        <p className="hb-note">
          Nicio activitate pentru azi.{" "}
          <Link {...target(add)} className="font-extrabold text-gold-dark hover:underline">
            Adaugă o activitate
          </Link>
        </p>
      ) : (
        items.map((item) => (
          <Link key={item.id} {...target(open)} className="hb-li hb-h" data-row={item.id}>
            <time dateTime={item.at}>{clock(item.at)}</time>
            <div>
              <b>{item.title}</b>
              {item.note ? <small className="truncate">{item.note}</small> : null}
            </div>
          </Link>
        ))
      )}
    </div>
  );
}

/** Graficul pe 7 zile: valorile sunt scrise deasupra coloanelor, iar descrierea le spune cititorului de ecran. */
export function WeekChart({ title, note, bars, state, onRetry }: { title: string; note?: string; bars: ChartBar[] | undefined; state: PartState; onRetry: () => void }) {
  return (
    <div className="hb-card hb-box" style={order(7)} data-testid="home-chart" aria-busy={state === "loading" || undefined}>
      <h2 className="hb-h2">{title}</h2>
      {state === "loading" ? (
        <div className="hb-ch" aria-hidden />
      ) : state === "error" || !bars ? (
        <div className="hb-li">
          <div>
            <b>{NO_FIGURE}</b>
            <small>Graficul nu a putut fi încărcat.</small>
          </div>
          <Retry onRetry={onRetry} what={title} />
        </div>
      ) : (
        <div className="hb-ch" role="img" aria-label={chartSummary(title, bars)}>
          {bars.map((bar, i) => (
            <div key={i} aria-hidden>
              <b>{bar.value}</b>
              <i style={{ ...order(i), height: `${bar.height}px` }} />
              {bar.label}
            </div>
          ))}
        </div>
      )}
      {note ? <p className="hb-note mt-3">{note}</p> : null}
    </div>
  );
}

/** Cât ține bucuria lui Habi pe Acasă: două sărituri de 0,6 s. */
export const HABI_JOY_MS = 1400;

/** Habi lângă salut: robotul mic și o propunere scurtă; apăsarea deschide conversația. */
export function HabiHint({ text, onOpen }: { text: string; onOpen: () => void }) {
  // După „Așa îl vreau”, Habi se bucură o singură dată, apoi așteaptă.
  const joy = useHabiJoy();
  const habiCopy = useHabiCopy();
  useEffect(() => {
    if (!joy) return;
    const timer = setTimeout(endHabiJoy, HABI_JOY_MS);
    return () => clearTimeout(timer);
  }, [joy]);
  return (
    <>
      <span className="hb-habi-bot" aria-hidden>
        <MyHabi key={joy ? "ok" : "hi"} state={joy ? "ok" : "hi"} />
      </span>
      <button type="button" className="hb-habi hb-h" data-testid="home-habi" onClick={onOpen} aria-label={`${habiCopy.open}. ${text}`} aria-haspopup="dialog">
        {text}
      </button>
    </>
  );
}

/** Așezarea din model: titlul, rândul de sub el, cifrele și cele două coloane; `aside` stă lângă salut. */
export function HomeLayout({ title, sub, figures, left, right, aside }: { title: string; sub: ReactNode; figures: ReactNode; left: ReactNode; right: ReactNode; aside?: ReactNode }) {
  return (
    <section className="hb-home" data-testid="home-frame">
      <div className="hb-hello" data-habi={aside ? "" : undefined}>
        <h1 className="hb-h1">{title}</h1>
        {aside}
        <p className="hb-sub">{sub}</p>
      </div>
      {figures}
      <div className="hb-cols">
        <div className="hb-col">{left}</div>
        <div className="hb-col">{right}</div>
      </div>
    </section>
  );
}
