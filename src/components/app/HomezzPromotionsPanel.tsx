import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { getHomezzPromotions, promoteHomezzListing, stopHomezzListingPromotion } from "@/lib/portals.functions";
import { formatHomezzDate } from "@/lib/portals/homezz/promotions";

/** „Reînnoire instant” nu are stare activă pe HomeZZ: este un buton, nu o bifă. */
const HOMEZZ_INSTANT_RENEW_ID = 7;

/**
 * Promovările HomeZZ ale anunțului publicat. Fiecare tip e o bifă: bifarea
 * trimite imediat `promote`, debifarea retrage imediat promovarea, fără nicio
 * confirmare și fără reîncercare automată. Tipurile active apar bifate, cu
 * perioada. Cât rulează cererea bifa e dezactivată; la eroare revine la starea
 * anterioară, cu mesajul exact dedesubt (inclusiv limita Habitoo atinsă).
 */
export function HomezzPromotionsPanel({ organizationId, propertyId }: { organizationId?: string | undefined; propertyId: string }) {
  const qc = useQueryClient();
  const key = ["homezz-promotions", organizationId, propertyId] as const;
  const load = useServerFn(getHomezzPromotions);
  const promoteFn = useServerFn(promoteHomezzListing);
  const stopFn = useServerFn(stopHomezzListingPromotion);
  const state = useQuery({
    queryKey: key,
    // Erorile nu se ascund: cardul arată mesajul exact.
    queryFn: () => load({ data: { ...(organizationId ? { organizationId } : {}), propertyId } }),
    staleTime: 60 * 1000,
    retry: false,
  });
  // Cheie: `${internalId}:${promotionId}`.
  const [sending, setSending] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Record<string, string>>({});
  // Starea confirmată de HomeZZ la ultima cerere, până când citirea o arată și ea.
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});

  const offers = state.data?.offers ?? [];
  useEffect(() => {
    setConfirmed((current) => {
      const next = Object.fromEntries(Object.entries(current).filter(([k, value]) => {
        const [internalId, id] = k.split(":");
        const offer = offers.find((o) => o.internalId === internalId);
        return !offer || offer.actives.some((a) => String(a.promotionId) === id) !== value;
      }));
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.data]);

  /** O singură cerere per apăsare; la refuz starea rămâne cea dinainte. */
  const run = async (internalId: string, promotionId: number, action: "promote" | "stop") => {
    const k = `${internalId}:${promotionId}`;
    if (sending[k]) return;
    setSending((s) => ({ ...s, [k]: true }));
    setErrors((e) => ({ ...e, [k]: "" }));
    setDone((d) => ({ ...d, [k]: "" }));
    try {
      const data = { ...(organizationId ? { organizationId } : {}), propertyId, internalId, confirmed: true as const, promotionId };
      const r = await (action === "promote" ? promoteFn : stopFn)({ data });
      if (r.ok) {
        if (promotionId === HOMEZZ_INSTANT_RENEW_ID) setDone((d) => ({ ...d, [k]: r.message }));
        else setConfirmed((c) => ({ ...c, [k]: action === "promote" }));
        void qc.invalidateQueries({ queryKey: key });
      } else setErrors((e) => ({ ...e, [k]: r.message }));
    } catch (e) {
      setErrors((x) => ({ ...x, [k]: e instanceof Error ? e.message : "Cererea nu a putut fi trimisă către HomeZZ." }));
    } finally {
      setSending((s) => ({ ...s, [k]: false }));
    }
  };

  const readError = state.error
    ? `Promovările HomeZZ nu au putut fi citite: ${state.error instanceof Error ? state.error.message : "eroare necunoscută"}`
    : state.data?.error ?? null;
  if (!offers.length && !readError) return null;
  return (
    <div className="pointer-events-auto mt-2 space-y-2" data-homezz-promotions>
      {readError ? <p role="alert" className="break-words text-xs font-medium text-destructive">{readError}</p> : null}
      {offers.map((o) => {
        const prefix = offers.length > 1 ? (o.transaction === "rent" ? "Închiriere" : "Vânzare") : null;
        return (
          <div key={o.internalId} className="space-y-1.5 text-xs">
            {o.error ? <p role="alert" className="break-words font-medium text-destructive" data-homezz-read-error>{prefix ? `${prefix}: ` : null}{o.error}</p>
              : prefix ? <p className="text-muted-foreground">{prefix}</p> : null}
            <ul className="space-y-1.5" data-homezz-promotion-types>
              {o.types.map((t) => {
                const k = `${o.internalId}:${t.id}`;
                const id = `homezz-promo-${o.internalId}-${t.id}`;
                const busy = sending[k] === true;
                const remaining = (
                  <span className="text-muted-foreground">
                    rămase: Habitoo {t.habitooRemaining === null ? "nelimitat" : t.habitooRemaining} · HomeZZ {t.homezzRemaining === null ? "necunoscut" : t.homezzRemaining}
                  </span>
                );
                const feedback = errors[k]
                  ? <p role="alert" data-homezz-promotion-error={t.id} className="mt-0.5 break-words font-medium text-destructive">{errors[k]}</p>
                  : done[k] ? <p role="status" className="mt-0.5 break-words font-medium text-success">{done[k]}</p> : null;
                if (t.id === HOMEZZ_INSTANT_RENEW_ID) {
                  return (
                    <li key={t.id} data-homezz-promotion-type={t.id}>
                      <div className="flex min-h-6 flex-wrap items-center gap-2">
                        <Button type="button" size="compact" variant="outline" disabled={busy} onClick={() => void run(o.internalId, t.id, "promote")}>
                          {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}Reînnoiește acum
                        </Button>
                        {remaining}
                      </div>
                      {feedback}
                    </li>
                  );
                }
                const active = o.actives.find((a) => a.promotionId === t.id);
                const checked = confirmed[k] ?? Boolean(active);
                return (
                  <li key={t.id} data-homezz-promotion-type={t.id}>
                    <div className="flex min-h-6 flex-wrap items-center gap-2">
                      <Checkbox id={id} disabled={busy} checked={checked} aria-busy={busy}
                        onCheckedChange={(v) => void run(o.internalId, t.id, v === true ? "promote" : "stop")} />
                      <label htmlFor={id} className="min-w-0 font-medium">{t.label}</label>
                      {busy ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Se trimite" data-homezz-promotion-loading /> : null}
                      {checked && active && (active.startDate || active.endDate)
                        ? <span data-homezz-promotion-period>({formatHomezzDate(active.startDate)} – {formatHomezzDate(active.endDate)})</span> : null}
                      {remaining}
                    </div>
                    {feedback}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
