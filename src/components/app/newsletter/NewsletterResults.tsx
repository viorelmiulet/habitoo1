/**
 * NW4 — lista de newslettere cu rezultate și rezultatele unui newsletter, pe agenție.
 * Componente fără acces la date: primesc rândurile gata citite, deci se pot testa și captura cu date inventate.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill, type StatusPillState } from "@/components/ui/status-pill";
import { DELIVERED_NOTE, holdNotice, newsletterState } from "@/lib/announcements/gmail-send";
import { cn } from "@/lib/utils";
import { ANNOUNCEMENT_STATUS_LABELS, categoryLabel, formatBucharest } from "@/lib/announcements/content";
import {
  NO_DATA, RESULT_FILTERS, RESULT_FILTER_LABELS, agenciesCount, agencyResultState, deliveredOf, matchesResultFilter, orDash,
  type AgencyResult, type ResultFilter,
} from "@/lib/announcements/results";

export type NewsletterListRow = {
  id: string; category: string; subject: string; status: string; scheduled_at: string | null; started_at: string | null; created_at: string;
  total: number; accepted: number; failed: number; delivered: number | null; clicked_agencies: number | null; unsubscribed: number | null;
  /** NW6 — de ce stă trimiterea, când stă. */
  hold?: string | null;
};
export type NewsletterOverview = {
  agencies_total: number | null; agencies_subscribed: number | null; sent_this_month: number | null; last_subject: string | null; last_clicked_agencies: number | null;
};

const PILL: Record<string, StatusPillState> = { sent: "published", sending: "pending", scheduled: "pending", draft: "inactive" };
/** În listă, starea este a newsletterului: „Trimis”, ca în model. */
const statusLabel = (s: string) => (s === "sent" ? "Trimis" : s === "scheduled" ? "Programat" : (ANNOUNCEMENT_STATUS_LABELS[s] ?? s));
const whenOf = (a: NewsletterListRow) =>
  a.status === "scheduled" ? `pleacă ${formatBucharest(a.scheduled_at)}` : a.status === "draft" ? "" : formatBucharest(a.started_at);
const subLine = (a: NewsletterListRow) => [categoryLabel(a.category), whenOf(a)].filter(Boolean).join(" · ");
const live = (a: NewsletterListRow) => a.status === "sending" || a.status === "sent";

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string | null }) {
  return (
    <div className="min-w-0 rounded-2xl bg-card p-5 sm:p-6">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-[28px] leading-tight font-semibold tabular-nums sm:text-[34px]">{value}</dd>
      {hint ? <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function NewsletterStats({ overview }: { overview: NewsletterOverview | null | undefined }) {
  const o = overview;
  const subscribed = o && typeof o.agencies_total === "number" && typeof o.agencies_subscribed === "number"
    ? `${o.agencies_subscribed} din ${o.agencies_total}` : NO_DATA;
  return (
    <dl className="grid gap-3 sm:grid-cols-3 sm:gap-4" aria-label="Rezumat newsletter">
      <Stat label="Agenții abonate" value={subscribed} />
      <Stat label="Trimise luna aceasta" value={orDash(o?.sent_this_month)} />
      <Stat label="Au apăsat butonul" value={agenciesCount(o?.last_clicked_agencies)} hint={o?.last_subject ? `Ultimul trimis: ${o.last_subject}` : null} />
    </dl>
  );
}

export function NewsletterList({ rows }: { rows: NewsletterListRow[] }) {
  if (!rows.length)
    return <div className="flex flex-col items-center gap-3 rounded-2xl bg-card py-20 text-muted-foreground"><Megaphone className="size-10" /><p>Niciun newsletter încă.</p></div>;
  const title = (a: NewsletterListRow) => (
    <Link className="font-semibold text-foreground underline-offset-4 hover:underline" to="/superadmin/comunicari/$id" params={{ id: a.id }}>
      {a.subject.trim() || "Fără subiect"}
    </Link>
  );
  // NW6 — un newsletter din care nu a plecat nimic nu apare „Trimis”, ci „Netrimisă”; cel oprit de limită, „Continuă mâine”.
  const pill = (a: NewsletterListRow) => {
    const st = newsletterState(a);
    const special = st.tone === "bad" || st.label === "Continuă mâine";
    return (
      <>
        <StatusPill state={special ? (st.tone === "bad" ? "error" : "pending") : (PILL[a.status] ?? "inactive")}>{special ? st.label : statusLabel(a.status)}</StatusPill>
        {holdNotice(a.status, a.hold) ? <span className="mt-1 block max-w-64 text-xs text-muted-foreground">{holdNotice(a.status, a.hold)}</span> : null}
      </>
    );
  };
  const delivered = (a: NewsletterListRow) => (live(a) ? deliveredOf(a.delivered, a.accepted) : NO_DATA);
  return (
    <div className="rounded-2xl bg-card p-4 sm:p-6">
      {/* Calculator: tabelul din model. */}
      <table className="hidden w-full text-left text-[15px] md:table" data-testid="newsletter-table">
        <thead className="text-sm text-muted-foreground">
          <tr className="border-b border-border">
            <th scope="col" className="py-3 pr-4 font-normal">Newsletter</th>
            <th scope="col" className="px-4 py-3 font-normal">Stare</th>
            <th scope="col" className="px-4 py-3 font-normal">Livrate</th>
            <th scope="col" className="px-4 py-3 font-normal">Au apăsat butonul</th>
            <th scope="col" className="py-3 pl-4 font-normal">Dezabonați</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id} className="border-b border-border last:border-0">
              <td className="py-4 pr-4">{title(a)}<p className="mt-0.5 text-sm text-muted-foreground">{subLine(a)}</p></td>
              <td className="px-4 py-4">{pill(a)}</td>
              <td className="px-4 py-4 whitespace-nowrap tabular-nums">
                {delivered(a)}
                {live(a) && a.failed ? <span className="block text-xs font-medium text-destructive">{a.failed} eșuate</span> : null}
              </td>
              <td className="px-4 py-4 tabular-nums">{live(a) ? orDash(a.clicked_agencies) : NO_DATA}</td>
              <td className="py-4 pl-4 tabular-nums">{live(a) ? orDash(a.unsubscribed) : NO_DATA}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* Telefon: aceeași informație, ca listă. */}
      <ul className="divide-y divide-border md:hidden" data-testid="newsletter-cards">
        {rows.map((a) => (
          <li key={a.id} className="py-4 first:pt-0 last:pb-0">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0">{title(a)}<p className="mt-0.5 text-sm text-muted-foreground">{subLine(a)}</p></div>
              {pill(a)}
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
              <div><dt className="text-xs text-muted-foreground">Livrate</dt><dd className="font-medium tabular-nums">{delivered(a)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Au apăsat</dt><dd className="font-medium tabular-nums">{live(a) ? orDash(a.clicked_agencies) : NO_DATA}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Dezabonați</dt><dd className="font-medium tabular-nums">{live(a) ? orDash(a.unsubscribed) : NO_DATA}</dd></div>
            </dl>
            {live(a) && a.failed ? <p className="mt-2 text-xs font-medium text-destructive">{a.failed} eșuate</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

const TONE = { ok: "published", bad: "error", muted: "inactive" } as const;

/** Rezultatele unui newsletter trimis, pe agenție, cu filtrele „Livrate”, „Au apăsat”, „Eșuate”, „Dezabonați”. */
export function AgencyResults({ rows }: { rows: AgencyResult[] }) {
  const [filter, setFilter] = useState<ResultFilter>("all");
  const counts = useMemo(() => Object.fromEntries(RESULT_FILTERS.map((f) => [f, rows.filter((r) => matchesResultFilter(r, f)).length])) as Record<ResultFilter, number>, [rows]);
  const shown = useMemo(() => rows.filter((r) => matchesResultFilter(r, filter)), [rows, filter]);
  const clickedText = (r: AgencyResult) => (r.clicked === null ? NO_DATA : r.clicked > 0 ? "Da" : "Nu");
  const empty = filter === "all" ? "Niciun destinatar." : "Nicio agenție pentru acest filtru.";
  return (
    <section className="space-y-4" aria-label="Rezultate pe agenție">
      <h2 className="text-lg font-semibold">Rezultate pe agenție</h2>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrează agențiile">
        {RESULT_FILTERS.map((f) => (
          <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {RESULT_FILTER_LABELS[f]} <span className="tabular-nums opacity-75">{counts[f]}</span>
          </Button>
        ))}
      </div>
      <div className="rounded-2xl bg-card p-4 sm:p-6">
        {shown.length ? (
          <>
            <table className="hidden w-full text-left text-[15px] md:table" data-testid="agency-results-table">
              <thead className="text-sm text-muted-foreground">
                <tr className="border-b border-border">
                  <th scope="col" className="py-3 pr-4 font-normal">Agenție</th>
                  <th scope="col" className="px-4 py-3 font-normal">Stare</th>
                  <th scope="col" className="px-4 py-3 font-normal">Livrate</th>
                  <th scope="col" className="px-4 py-3 font-normal">A apăsat butonul</th>
                  <th scope="col" className="py-3 pl-4 font-normal">Dezabonați</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const st = agencyResultState(r);
                  return (
                    <tr key={r.organization_id} className="border-b border-border last:border-0">
                      <td className="py-3.5 pr-4 font-medium break-words">{r.agency}{r.complained ? <span className="block text-xs font-normal text-destructive">Marcat ca spam</span> : null}</td>
                      <td className="px-4 py-3.5"><StatusPill state={TONE[st.tone]}>{st.label}</StatusPill></td>
                      <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">{deliveredOf(r.delivered, r.accepted)}{r.failed ? <span className="block text-xs font-medium text-destructive">{r.failed} eșuate</span> : null}</td>
                      <td className="px-4 py-3.5">{clickedText(r)}{r.clicked_at ? <span className="block text-xs text-muted-foreground">{formatBucharest(r.clicked_at)}</span> : null}</td>
                      <td className="py-3.5 pl-4 tabular-nums">{orDash(r.unsubscribed)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <ul className="divide-y divide-border md:hidden" data-testid="agency-results-cards">
              {shown.map((r) => {
                const st = agencyResultState(r);
                return (
                  <li key={r.organization_id} className="py-4 first:pt-0 last:pb-0">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                      <p className="min-w-0 font-medium break-words">{r.agency}</p>
                      <StatusPill state={TONE[st.tone]}>{st.label}</StatusPill>
                    </div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                      <div><dt className="text-xs text-muted-foreground">Livrate</dt><dd className="font-medium tabular-nums">{deliveredOf(r.delivered, r.accepted)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">A apăsat</dt><dd className="font-medium">{clickedText(r)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Dezabonați</dt><dd className="font-medium tabular-nums">{orDash(r.unsubscribed)}</dd></div>
                    </dl>
                    {r.failed || r.complained ? <p className={cn("mt-2 text-xs font-medium text-destructive")}>{[r.failed ? `${r.failed} eșuate` : "", r.complained ? "marcat ca spam" : ""].filter(Boolean).join(" · ")}</p> : null}
                  </li>
                );
              })}
            </ul>
          </>
        ) : <p className="py-6 text-center text-muted-foreground">{empty}</p>}
      </div>
      <p className="text-xs text-muted-foreground">{rows.some((r) => r.delivered !== null)
        ? "„Livrate” înseamnă că serverul de e-mail al destinatarului a primit mesajul. Nu măsurăm deschiderile."
        : DELIVERED_NOTE}</p>
    </section>
  );
}
