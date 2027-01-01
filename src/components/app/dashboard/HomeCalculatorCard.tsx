/**
 * „Calculator rapid” pe Acasă (AC2): prețul în euro și în lei, legate prin cursul BNR, și trei file — Notar,
 * Comision, Rată. Regulile și formulele sunt în `src/lib/home-calculator.ts`; tarifele vin din SuperAdmin
 * (`home_calculator_settings`, citite cu drepturile utilizatorului), cu valorile din ordin ca rezervă.
 * Pe calculator cardul are înălțime fixă (384 px cu marginile `hb-panel`), aceeași pe orice filă. Alegerile se țin minte în browser,
 * pe utilizator; prețul nu. Mișcarea pornește numai la o acțiune a omului.
 */
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Euro, Info, Percent, Stamp, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getHomeEurRate, type HomeEurRate } from "@/lib/home-eur-rate.functions";
import {
  BUYER_OPTIONS, CALCULATOR_TABS, DASH, DEFAULT_CALCULATOR_PREFS, NOTARY_NOTE, SELLER_COMPANY_NOTE, SELLER_OPTIONS, bandLines, barShare, calculatorPrefsKey,
  commissionAmount, eurToRon, formatEuro, formatField, formatLei, formatPercent, formatRate, formatVerifiedOn, loanEstimate, notaryEstimate, parseAmount,
  parseCalculatorPrefs, parsePrice, rateChange, resolveCalculatorConfig, ronToEur,
  type BuyerKind, type CalculatorConfig, type CalculatorPrefs, type CalculatorTab, type SellerKind,
} from "@/lib/home-calculator";
import { cn } from "@/lib/utils";

/** Cât durează urcarea cifrelor spre rezultat. */
export const CALCULATOR_COUNT_MS = 500;
const TAB_ICON: Record<CalculatorTab, LucideIcon> = { notary: Stamp, commission: Percent, loan: CalendarClock };
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const motionAllowed = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** O sumă care urcă spre valoarea nouă după o schimbare făcută de om; la prima afișare și cu „reducerea mișcării” apare direct. */
function Figure({ value, format, className }: { value: number | null; format: (value: number | null) => string; className?: string }) {
  const [shown, setShown] = useState(value);
  const last = useRef(value);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const start = last.current ?? 0;
    if (value === null || !motionAllowed()) {
      last.current = value;
      setShown(value);
      return;
    }
    const startedAt = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = (now - startedAt) / CALCULATOR_COUNT_MS;
      const current = t >= 1 ? value : start + (value - start) * easeOut(Math.max(0, t));
      last.current = current;
      setShown(current);
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span className={cn("tabular-nums", className)}>{format(shown)}</span>;
}

function Result({ label, main, sub, testId }: { label: string; main: ReactNode; sub: ReactNode; testId: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-secondary px-3 py-1.5" data-testid={testId}>
      <p className="text-xs text-muted-foreground @[22rem]:truncate">{label}</p>
      <p className="truncate text-lg font-semibold leading-tight">{main}</p>
      <p className="truncate text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

/** Bara împărțită în două, cu legendă și sume. */
function SplitBar({ first, second, firstLabel, secondLabel, format }: { first: number | null; second: number | null; firstLabel: string; secondLabel: string; format: (value: number | null) => string }) {
  const known = first !== null && second !== null;
  const share = known ? barShare(first, second) : 0;
  return (
    <div>
      <div
        className="calc-bar"
        role="img"
        aria-label={known ? `${firstLabel} ${format(first)}, ${secondLabel.toLowerCase()} ${format(second)}` : `${firstLabel} și ${secondLabel.toLowerCase()}: necunoscut`}
        style={{ "--a": share, "--b": known ? 1 - share : 0 } as CSSProperties}
      >
        <i className="bg-gold" />
        <i className="bg-ai" />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-gold" aria-hidden />{firstLabel} <b className="font-medium text-foreground">{format(first)}</b></span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-ai" aria-hidden />{secondLabel} <b className="font-medium text-foreground">{format(second)}</b></span>
      </div>
    </div>
  );
}

function NumberField({ id, label, value, onChange, className }: { id: string; label: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <div className={cn("min-w-0 space-y-0.5", className)}>
      <Label htmlFor={id} className="block truncate text-xs leading-4 text-muted-foreground">{label}</Label>
      <Input id={id} inputMode="decimal" autoComplete="off" maxLength={12} value={value} placeholder={DASH} onChange={(e) => onChange(e.target.value)} className="h-8" />
    </div>
  );
}

function Choice<T extends string>({ id, label, value, options, onChange }: { id: string; label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <Label htmlFor={id} className="block truncate text-xs leading-4 text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={(next) => onChange(next as T)}>
        <SelectTrigger id={id} className="h-8" data-choice={id}><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Fereastra „i”: sursa, data ultimei verificări și grila onorariilor. */
function SourceInfo({ config, rate, note }: { config: CalculatorConfig; rate: HomeEurRate; note: string | null }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold" aria-label="Sursa, data ultimei verificări și grila onorariilor">
          <Info className="size-4" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70vh] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto text-sm" data-testid="calculator-info">
        <p className="font-semibold">Cum se calculează</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Sursa onorariilor:{" "}
          <a href={config.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-2">{config.sourceName}</a>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">Ultima verificare a tarifelor: {formatVerifiedOn(config.verifiedOn)}.</p>
        {rate ? (
          <p className="mt-1 text-xs text-muted-foreground">
            Curs BNR din {formatVerifiedOn(rate.day)}: {formatRate(rate.rate)} lei{rate.previous !== null ? `; cursul anterior: ${formatRate(rate.previous)} lei` : ""}.
          </p>
        ) : null}
        {note ? <p className="mt-2 rounded-lg bg-secondary px-2 py-1.5 text-xs">{note}</p> : null}
        <p className="mt-3 text-xs font-medium">Onorariul notarului, fără TVA, pe prețul în lei</p>
        <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
          {bandLines(config).map((line) => <li key={line}>{line}</li>)}
        </ul>
        <ul className="mt-3 space-y-0.5 text-xs text-muted-foreground">
          <li>Notar: onorariul plus TVA {formatPercent(config.vatPercent)} și {formatLei(config.archiveFee)} arhivare.</li>
          <li>Intabulare: {formatPercent(config.registryPersonPercent)} persoană fizică, {formatPercent(config.registryCompanyPercent)} firmă, minimum {formatLei(config.registryMin)}.</li>
          <li>Impozitul vânzătorului persoană fizică: {formatPercent(config.taxOver3Percent)} peste 3 ani, {formatPercent(config.taxUpTo3Percent)} până la 3 ani inclusiv.</li>
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">Sumele sunt estimări; suma exactă o stabilește notarul.</p>
      </PopoverContent>
    </Popover>
  );
}

export type HomeCalculatorViewProps = {
  rate: HomeEurRate;
  config: CalculatorConfig;
  /** Spus în fereastra „i” când tarifele salvate nu au putut fi citite. */
  configNote?: string | null;
  /** Utilizatorul ale cărui alegeri se țin minte; fără el nu se salvează nimic. */
  userId: string | null;
  className?: string;
};

export function HomeCalculatorView({ rate, config, configNote = null, userId, className }: HomeCalculatorViewProps) {
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const [price, setPrice] = useState<{ field: "eur" | "ron"; text: string }>({ field: "eur", text: "" });
  const [prefs, setPrefs] = useState<CalculatorPrefs>(DEFAULT_CALCULATOR_PREFS);
  const [spin, setSpin] = useState(0);
  const [moved, setMoved] = useState(false);
  const loadedFor = useRef<string | null>(null);

  // Alegerile utilizatorului: citite după montare (browser), apoi salvate la fiecare schimbare.
  useEffect(() => {
    loadedFor.current = null;
    if (!userId) return;
    try {
      setPrefs(parseCalculatorPrefs(window.localStorage.getItem(calculatorPrefsKey(userId))));
    } catch {
      setPrefs(DEFAULT_CALCULATOR_PREFS);
    }
    loadedFor.current = userId;
  }, [userId]);
  const update = (patch: Partial<CalculatorPrefs>) => {
    setPrefs((current) => {
      const next = { ...current, ...patch };
      if (userId && loadedFor.current === userId) {
        try {
          window.localStorage.setItem(calculatorPrefsKey(userId), JSON.stringify(next));
        } catch {
          /* fără loc în browser: alegerile rămân doar pe ecran */
        }
      }
      return next;
    });
  };

  const rateValue = rate?.rate ?? null;
  const typed = parsePrice(price.text);
  const eur = price.field === "eur" ? typed : ronToEur(typed, rateValue);
  const ron = price.field === "ron" ? typed : eurToRon(typed, rateValue);
  const change = rate ? rateChange(rate.rate, rate.previous) : null;
  const typePrice = (field: "eur" | "ron", text: string) => {
    setPrice({ field, text });
    setSpin((n) => n + 1);
  };

  const notary = useMemo(() => notaryEstimate(ron, prefs.buyer, prefs.seller, config), [ron, prefs.buyer, prefs.seller, config]);
  const commission = commissionAmount(eur, parseAmount(prefs.commission));
  const loan = loanEstimate(eur, parseAmount(prefs.down), parseAmount(prefs.interest), parseAmount(prefs.years));

  const tabIndex = Math.max(0, CALCULATOR_TABS.findIndex((tab) => tab.value === prefs.tab));
  const selectTab = (tab: CalculatorTab, focus = false) => {
    if (tab === prefs.tab) return;
    setMoved(true);
    update({ tab });
    if (focus) requestAnimationFrame(() => document.getElementById(id(`tab-${tab}`))?.focus());
  };
  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : event.key === "Home" ? -tabIndex : event.key === "End" ? CALCULATOR_TABS.length - 1 - tabIndex : 0;
    if (!step) return;
    event.preventDefault();
    const next = CALCULATOR_TABS[(tabIndex + step + CALCULATOR_TABS.length) % CALCULATOR_TABS.length];
    if (next) selectTab(next.value, true);
  };

  return (
    <section className={cn("@container min-w-0", className)} data-testid="home-calculator" aria-labelledby={id("title")}>
      {/* Înălțime fixă când coloana e destul de lată (calculator): 344 px + marginile cardului = 384 px, pe orice filă. Mai îngust, crește cât cere textul. */}
      <div className="flex min-w-0 flex-col gap-2.5 @[22rem]:h-[344px]" data-calc-body>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 @[22rem]:flex-nowrap">
        <h2 id={id("title")} className="flex min-w-0 items-center gap-1.5 text-base font-semibold">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-gold-tint text-gold-dark" style={{ perspective: "200px" }}>
            <Euro key={spin} className={cn("size-4", spin > 0 && "calc-coin")} aria-hidden data-coin={spin} />
          </span>
          <span className="truncate">Calculator rapid</span>
        </h2>
        <div className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs" data-testid="calculator-rate">
          {rate ? (
            <>
              <span className="font-medium">BNR: 1 EUR = {formatRate(rate.rate)} lei</span>
              {change ? (
                <span className={cn("hidden font-medium @sm:inline", change.tone === "up" ? "text-destructive" : change.tone === "down" ? "text-success" : "text-muted-foreground")} data-rate-tone={change.tone}>
                  <span className="sr-only">{change.tone === "up" ? "A crescut cu " : change.tone === "down" ? "A scăzut cu " : ""}</span>
                  {change.text}
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-muted-foreground">BNR: curs indisponibil</span>
          )}
          <SourceInfo config={config} rate={rate} note={configNote} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <NumberField id={id("eur")} label="Preț în euro" value={price.field === "eur" ? price.text : formatField(eur)} onChange={(text) => typePrice("eur", text)} />
        <NumberField id={id("ron")} label="Preț în lei" value={price.field === "ron" ? price.text : formatField(ron)} onChange={(text) => typePrice("ron", text)} />
      </div>

      <div role="tablist" aria-label="Ce calculezi" className="relative grid shrink-0 grid-cols-3 rounded-xl bg-secondary p-1" onKeyDown={onTabKey}>
        <span aria-hidden className="calc-pill pointer-events-none absolute bottom-1 left-1 top-1 w-[calc((100%-0.5rem)/3)] rounded-lg bg-gold" style={{ transform: `translateX(${tabIndex * 100}%)` }} />
        {CALCULATOR_TABS.map((tab) => {
          const Icon = TAB_ICON[tab.value];
          const active = tab.value === prefs.tab;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              id={id(`tab-${tab.value}`)}
              aria-selected={active}
              aria-controls={id("panel")}
              tabIndex={active ? 0 : -1}
              onClick={() => selectTab(tab.value)}
              className={cn("relative z-10 inline-flex h-8 min-w-0 items-center justify-center gap-1 rounded-lg px-1 text-[13px] font-medium @[22rem]:gap-1.5 @[22rem]:px-2 @[22rem]:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold", active ? "text-gold-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div key={prefs.tab} role="tabpanel" id={id("panel")} aria-labelledby={id(`tab-${prefs.tab}`)} data-tab={prefs.tab} className={cn("flex min-h-[11.75rem] flex-1 flex-col gap-2 @[22rem]:min-h-0 @[22rem]:overflow-y-auto", moved && "calc-in")}>
        {prefs.tab === "notary" ? (
          <>
            <div className="grid grid-cols-1 gap-2 @[20rem]:grid-cols-2">
              <Choice<BuyerKind> id={id("buyer")} label="Cumpărător" value={prefs.buyer} options={BUYER_OPTIONS} onChange={(buyer) => update({ buyer })} />
              <Choice<SellerKind> id={id("seller")} label="Vânzătorul îl deține" value={prefs.seller} options={SELLER_OPTIONS} onChange={(seller) => update({ seller })} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Result testId="calculator-buyer" label="Plătește cumpărătorul" main={<Figure value={notary?.buyerTotal ?? null} format={formatLei} />} sub={formatEuro(ronToEur(notary?.buyerTotal ?? null, rateValue))} />
              <Result
                testId="calculator-seller-tax"
                label="Impozitul vânzătorului"
                main={<Figure value={notary?.sellerTax ?? null} format={formatLei} />}
                sub={prefs.seller === "company" ? SELLER_COMPANY_NOTE : formatEuro(ronToEur(notary?.sellerTax ?? null, rateValue))}
              />
            </div>
            <SplitBar first={notary?.notary ?? null} second={notary?.registry ?? null} firstLabel="Notar" secondLabel="Intabulare" format={formatLei} />
            <p className="text-xs text-muted-foreground">{NOTARY_NOTE}</p>
          </>
        ) : prefs.tab === "commission" ? (
          <>
            <NumberField id={id("commission")} label="Comision, %" value={prefs.commission} onChange={(commission) => update({ commission })} className="max-w-[12rem]" />
            <Result testId="calculator-commission" label="Comision" main={<Figure value={commission} format={formatEuro} />} sub={formatLei(eurToRon(commission, rateValue))} />
          </>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <NumberField id={id("down")} label="Avans, %" value={prefs.down} onChange={(down) => update({ down })} />
              <NumberField id={id("interest")} label="Dobândă, %" value={prefs.interest} onChange={(interest) => update({ interest })} />
              <NumberField id={id("years")} label="Ani" value={prefs.years} onChange={(years) => update({ years })} />
            </div>
            <Result testId="calculator-loan" label="Rata lunară" main={<Figure value={loan?.monthly ?? null} format={formatEuro} />} sub={formatLei(eurToRon(loan?.monthly ?? null, rateValue))} />
            <SplitBar first={loan?.loan ?? null} second={loan?.totalInterest ?? null} firstLabel="Credit" secondLabel="Dobândă totală" format={formatEuro} />
          </>
        )}
      </div>
      </div>
    </section>
  );
}

export const CALCULATOR_CONFIG_KEY = ["home", "calculator-config"] as const;
const FALLBACK_NOTE = "Tarifele salvate nu au putut fi citite acum; calculul folosește valorile din ordin.";

export function HomeCalculatorCard({ className }: { className?: string }) {
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (alive) setUserId(data.session?.user.id ?? null);
    });
    return () => {
      alive = false;
    };
  }, []);
  const fetchRate = useServerFn(getHomeEurRate);
  const rate = useQuery({ queryKey: ["home", "eur-rate"], queryFn: () => fetchRate(), staleTime: 0, refetchOnMount: "always" }).data ?? null;
  const settings = useQuery({
    queryKey: CALCULATOR_CONFIG_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("home_calculator_settings").select("config").eq("id", true).maybeSingle();
      if (error) throw error;
      return data?.config ?? null;
    },
    staleTime: 10 * 60_000,
    retry: 1,
  });
  const resolved = useMemo(() => resolveCalculatorConfig(settings.data), [settings.data]);
  const note = settings.isError || (settings.isSuccess && resolved.fallback) ? FALLBACK_NOTE : null;
  return <HomeCalculatorView rate={rate} config={resolved.config} configNote={note} userId={userId} {...(className ? { className } : {})} />;
}
