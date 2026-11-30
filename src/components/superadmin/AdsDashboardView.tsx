import type { ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { AdsDashboard } from "@/lib/ads-dashboard";
import { StatusPill, type StatusPillState } from "@/components/ui/status-pill";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { cn } from "@/lib/utils";

const int = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 });
const dec = new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const conv = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 2 });
const pct = (v: number | null) => (v == null ? "—" : `${dec.format(v * 100)}%`);
const money = (v: number | null, currency: string) => (v == null ? "—" : `${dec.format(v)} ${currency}`);
const day = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
const fullDay = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

const CAMPAIGN_STATE: Record<string, { label: string; state: StatusPillState }> = {
  ELIGIBLE: { label: "Activă", state: "published" },
  LEARNING: { label: "În învățare", state: "pending" },
  PENDING: { label: "În așteptare", state: "pending" },
  LIMITED: { label: "Limitată", state: "pending" },
  MISCONFIGURED: { label: "Configurare incompletă", state: "error" },
  NOT_ELIGIBLE: { label: "Nu rulează", state: "error" },
  PAUSED: { label: "În pauză", state: "inactive" },
  ENDED: { label: "Încheiată", state: "inactive" },
  REMOVED: { label: "Ștearsă", state: "inactive" },
};
const MATCH: Record<string, string> = { EXACT: "Exactă", PHRASE: "Expresie", BROAD: "Amplă" };
const CHANNEL: Record<string, string> = { SEARCH: "Căutare", PERFORMANCE_MAX: "Performance Max", DEMAND_GEN: "Demand Gen", DISPLAY: "Display", VIDEO: "Video" };

function Panel({ title, hint, children, className }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-lg border border-border bg-card p-5", className)}>
      <h2 className="text-base font-semibold">{title}</h2>
      {hint ? <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-3xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

/** Tabloul reclamelor: indicatori, pâlnie, grafice pe zile, campanii și cuvinte-cheie. */
export function AdsDashboardView({ data, dimmed }: { data: AdsDashboard; dimmed: boolean }) {
  const { totals, account, period } = data;
  const cur = account.currency;
  const steps = [
    { key: "impressions", label: "Afișări", note: "De câte ori a apărut reclama", value: totals.impressions, rate: null as string | null },
    { key: "clicks", label: "Clicuri", note: "Au apăsat pe reclamă", value: totals.clicks, rate: totals.ctr == null ? null : `${pct(totals.ctr)} din afișări` },
    { key: "conversions", label: "Conversii", note: "Înscrieri înregistrate de Google Ads", value: totals.conversions, rate: totals.conversionRate == null ? null : `${pct(totals.conversionRate)} din clicuri` },
  ];
  const max = Math.max(totals.impressions, 1);

  return (
    <div className={cn("space-y-6 transition-opacity", dimmed && "opacity-60")} data-ads-dashboard>
      <p className="text-sm text-muted-foreground">
        {account.name || "Cont Google Ads"} · {fullDay(period.start)} – {fullDay(period.end)} · sume în {cur}, zile în fusul contului ({account.timeZone})
      </p>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Afișări" value={int.format(totals.impressions)} sub="De câte ori a apărut reclama în căutări" />
        <Kpi label="Clicuri" value={int.format(totals.clicks)} sub={`Rată de clic (CTR): ${pct(totals.ctr)}`} />
        <Kpi label="Cost" value={money(totals.cost, cur)} sub={`Cost mediu pe clic: ${money(totals.cpc, cur)}`} />
        <Kpi
          label="Conversii"
          value={conv.format(totals.conversions)}
          sub={totals.conversions > 0 ? `Cost pe conversie: ${money(totals.costPerConversion, cur)}` : "Nicio conversie înregistrată în perioadă"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="De la afișare la conversie" hint="Câți oameni ajung la fiecare pas." className="xl:col-span-2">
          <ol className="space-y-4">
            {steps.map((s) => (
              <li key={s.key}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">{s.label}</span>
                  <span className="text-xl font-semibold tabular-nums">{conv.format(s.value)}</span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${s.value > 0 ? Math.max((s.value / max) * 100, 1.5) : 0}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{s.rate ?? s.note}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
            Google Ads nu raportează separat câți dintre cei care au apăsat au ajuns efectiv pe pagină, deci acest pas lipsește.
          </p>
        </Panel>

        <Panel title="Afișări și clicuri pe zile" className="xl:col-span-3">
          <ChartContainer className="h-64 w-full" config={{ impressions: { label: "Afișări", color: "var(--chart-1)" }, clicks: { label: "Clicuri", color: "var(--chart-2)" } }}>
            <AreaChart data={data.daily} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" tickFormatter={day} minTickGap={24} tickLine={false} axisLine={false} />
              <YAxis yAxisId="left" allowDecimals={false} width={36} tickLine={false} axisLine={false} />
              <YAxis yAxisId="right" orientation="right" allowDecimals={false} width={28} tickLine={false} axisLine={false} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(v) => fullDay(String(v))} />} />
              <Area yAxisId="left" type="monotone" dataKey="impressions" stroke="var(--color-impressions)" fill="var(--color-impressions)" fillOpacity={0.12} strokeWidth={2} />
              <Area yAxisId="right" type="monotone" dataKey="clicks" stroke="var(--color-clicks)" fill="var(--color-clicks)" fillOpacity={0.12} strokeWidth={2} />
            </AreaChart>
          </ChartContainer>
          <p className="mt-2 text-xs text-muted-foreground">Afișările se citesc pe axa din stânga, clicurile pe cea din dreapta.</p>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title={`Cost pe zile (${cur})`} className="xl:col-span-3">
          <ChartContainer className="h-56 w-full" config={{ cost: { label: `Cost (${cur})`, color: "var(--chart-1)" } }}>
            <BarChart data={data.daily} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" tickFormatter={day} minTickGap={24} tickLine={false} axisLine={false} />
              <YAxis width={44} tickLine={false} axisLine={false} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(v) => fullDay(String(v))} />} />
              <Bar dataKey="cost" fill="var(--color-cost)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartContainer>
        </Panel>

        <Panel title="Ce numără Google drept conversie" hint="Acțiunile urmărite în cont și rezultatele lor în perioadă." className="xl:col-span-2">
          {data.conversionActions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nicio acțiune de conversie nu este configurată în cont.</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.conversionActions.map((a) => (
                <li key={a.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{a.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.primary ? "Principală — contează la optimizare" : "Secundară — doar observată"}
                      {a.status !== "ENABLED" ? " · inactivă" : ""}
                    </p>
                  </div>
                  <span className="text-lg font-semibold tabular-nums">{conv.format(a.conversions)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
            Sunt conversiile raportate de Google Ads, nu conturi verificate în Habitoo. Se numără doar vizitatorii care au acceptat cookie-urile de marketing.
          </p>
        </Panel>
      </div>

      <Panel title="Campanii" hint="Rezultatele fiecărei campanii în perioada aleasă.">
        {data.campaigns.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nicio campanie cu rezultate în această perioadă.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="p-2 font-medium">Campanie</th>
                  <th className="p-2 font-medium">Stare</th>
                  <th className="p-2 text-right font-medium">Buget/zi</th>
                  <th className="p-2 text-right font-medium">Afișări</th>
                  <th className="p-2 text-right font-medium">Clicuri</th>
                  <th className="p-2 text-right font-medium">CTR</th>
                  <th className="p-2 text-right font-medium">Cost</th>
                  <th className="p-2 text-right font-medium">Conversii</th>
                  <th className="p-2 text-right font-medium" title="Din căutările la care reclama putea apărea, în câte a apărut">Cotă afișări</th>
                </tr>
              </thead>
              <tbody>
                {data.campaigns.map((c) => {
                  const state = CAMPAIGN_STATE[c.primaryStatus] ?? CAMPAIGN_STATE[c.status] ?? { label: c.primaryStatus || c.status || "—", state: "inactive" as const };
                  return (
                    <tr key={c.id} className="border-b border-border last:border-0">
                      <td className="p-2">
                        <p className="font-medium">{c.name}</p>
                        <p className="text-xs text-muted-foreground">{CHANNEL[c.channel] ?? c.channel}</p>
                      </td>
                      <td className="p-2"><StatusPill state={state.state} dot>{state.label}</StatusPill></td>
                      <td className="p-2 text-right tabular-nums">{money(c.dailyBudget, cur)}</td>
                      <td className="p-2 text-right tabular-nums">{int.format(c.impressions)}</td>
                      <td className="p-2 text-right tabular-nums">{int.format(c.clicks)}</td>
                      <td className="p-2 text-right tabular-nums">{pct(c.ctr)}</td>
                      <td className="p-2 text-right tabular-nums">{money(c.cost, cur)}</td>
                      <td className="p-2 text-right tabular-nums">{conv.format(c.conversions)}</td>
                      <td className="p-2 text-right tabular-nums">{pct(c.searchImpressionShare)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Cuvinte-cheie" hint="Primele 15 după afișări: la ce căutări apare reclama și care aduc clicuri.">
        {data.keywords.length === 0 ? (
          <p className="text-sm text-muted-foreground">Niciun cuvânt-cheie cu afișări în această perioadă.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="p-2 font-medium">Cuvânt-cheie</th>
                  <th className="p-2 font-medium">Potrivire</th>
                  <th className="p-2 text-right font-medium">Afișări</th>
                  <th className="p-2 text-right font-medium">Clicuri</th>
                  <th className="p-2 text-right font-medium">CTR</th>
                  <th className="p-2 text-right font-medium">Cost</th>
                  <th className="p-2 text-right font-medium">Cost/clic</th>
                  <th className="p-2 text-right font-medium">Conversii</th>
                </tr>
              </thead>
              <tbody>
                {data.keywords.map((k) => (
                  <tr key={`${k.text}-${k.matchType}-${k.campaign}`} className="border-b border-border last:border-0">
                    <td className="p-2 font-medium">{k.text}</td>
                    <td className="p-2 text-muted-foreground">{MATCH[k.matchType] ?? k.matchType}</td>
                    <td className="p-2 text-right tabular-nums">{int.format(k.impressions)}</td>
                    <td className="p-2 text-right tabular-nums">{int.format(k.clicks)}</td>
                    <td className="p-2 text-right tabular-nums">{pct(k.ctr)}</td>
                    <td className="p-2 text-right tabular-nums">{money(k.cost, cur)}</td>
                    <td className="p-2 text-right tabular-nums">{money(k.cpc, cur)}</td>
                    <td className="p-2 text-right tabular-nums">{conv.format(k.conversions)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <p className="text-xs text-muted-foreground">
        Date citite din Google Ads la {new Date(data.fetchedAt).toLocaleString("ro-RO")}. Ultimele ore pot fi incomplete, iar conversiile pot apărea cu întârziere.
      </p>
    </div>
  );
}
