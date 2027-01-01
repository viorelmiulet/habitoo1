/**
 * AC3 — „Proprietari noi în zona ta”, în dreapta „Calculatorului rapid”: cele mai noi trei anunțuri de la particulari
 * apărute sau ieftinite în zona aleasă. Datele vin din `getHomeNewOwners` (drepturile modulului „Anunțuri particulari”;
 * fără telefon sau nume). Fără drept, cardul nu apare. Zona aleasă se ține minte în browser, pe utilizator.
 */
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Home, MapPin, UserRoundSearch } from "lucide-react";
import { OwnerPlacesPicker } from "@/components/app/OwnerPlacesPicker";
import { relativeTime } from "@/components/app/dashboard/home-stats";
import { Stagger, rowIn } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { getHomeNewOwners } from "@/lib/home-owners.functions";
import {
  HOME_OWNERS_ASK_ZONE, HOME_OWNERS_EMPTY, HOME_OWNERS_ERROR, HOME_OWNERS_TITLE, homeOwnersZoneKey, ownerDropLabel, ownerHeadline,
  ownerIsFresh, ownerPriceLabel, ownerSurfaceLabel, ownerTypeLabel, ownersCountLabel, ownersListSearch, parseHomeOwnersZone, zoneLabel,
  type HomeOwnerItem, type HomeOwnersZone,
} from "@/lib/home-owners";
import { getOwnerListingPlaceTree } from "@/lib/listings.functions";
import { withOwnerListingsTimeout } from "@/lib/owner-listings-timeout";
import { buildOwnerPlaceTree, indexOwnerPlaces, ownerPlaceLabel, parseOwnerPlaces, serializeOwnerPlaces } from "@/lib/owner-places";
import { cn } from "@/lib/utils";

export type HomeOwnersState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "zone" }
  | { kind: "ready"; count24: number; items: HomeOwnerItem[] };

export type HomeOwnersViewProps = {
  state: HomeOwnersState;
  /** Zona folosită acum; `null` cât nu se cunoaște. */
  zone: HomeOwnersZone | null;
  onRetry: () => void;
  /** Butonul care deschide alegerea de localități și zone a modulului. */
  zoneButton: (label: string, className: string) => ReactNode;
  now?: Date;
  className?: string;
};

const LINK = "rounded text-sm font-medium text-gold-dark hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold";

function Thumb({ item }: { item: HomeOwnerItem }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-gold-tint text-gold-dark" data-owner-thumb={item.image && !broken ? "photo" : "icon"}>
      {item.image && !broken ? (
        <img src={item.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setBroken(true)} />
      ) : (
        <Home className="size-5" aria-hidden />
      )}
    </span>
  );
}

function OwnerRow({ item, now, className, style }: { item: HomeOwnerItem; now: Date; className?: string; style?: React.CSSProperties }) {
  const surface = ownerSurfaceLabel(item.surface);
  const headline = ownerHeadline(item);
  return (
    <li style={style} className={cn("grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3", className)} data-owner-row={item.id}>
      <Thumb item={item} />
      <div className="min-w-0">
        <p className="line-clamp-2 text-sm font-medium leading-snug @[22rem]:line-clamp-1" title={headline}>{headline}</p>
        <p className="truncate text-sm">
          <span className="font-semibold">{ownerPriceLabel(item)}</span>
          {surface ? <span className="text-muted-foreground"> · {surface}</span> : null}
        </p>
        <p className="truncate text-xs text-muted-foreground">{item.firstSeenAt ? `Apărut ${relativeTime(item.firstSeenAt, now)}` : "Apărut recent"}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {item.drop ? (
          <span className="inline-flex rounded-full bg-gold-tint px-2 py-0.5 text-[11px] font-medium tabular-nums text-gold-dark" data-owner-tag="drop">
            <span className="sr-only">Preț scăzut cu </span>{ownerDropLabel(item.drop)}
          </span>
        ) : (
          <span className={cn("inline-flex rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success", ownerIsFresh(item.firstSeenAt, now) && "badge-pulse")} data-owner-tag="new">
            Nou
          </span>
        )}
        <Button asChild variant="outline" size="sm" className="h-8">
          <Link to="/app/anunturi-particulari/$id" params={{ id: item.id }} aria-label={`Vezi anunțul: ${ownerTypeLabel(item)}${item.place ? `, ${item.place}` : ""}`}>Vezi</Link>
        </Button>
      </div>
    </li>
  );
}

export function HomeOwnersView({ state, zone, onRetry, zoneButton, now = new Date(), className }: HomeOwnersViewProps) {
  const titleId = useId();
  return (
    <section className={cn("@container flex min-w-0 flex-col", className)} data-testid="home-owners" data-state={state.kind} aria-labelledby={titleId}>
      {/* Aceeași înălțime ca „Calculator rapid”: 344 px + marginile cardului = 384 px; nimic nu o mărește. */}
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 @[22rem]:h-[344px] @[22rem]:flex-none @[22rem]:overflow-hidden" data-owners-body>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 @[22rem]:flex-nowrap">
          <h2 id={titleId} className="flex min-w-0 items-center gap-1.5 text-base font-semibold">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-gold-tint text-gold-dark"><UserRoundSearch className="size-4" aria-hidden /></span>
            <span className="@[22rem]:truncate">{HOME_OWNERS_TITLE}</span>
          </h2>
          {state.kind === "ready" ? (
            <span className={cn("shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", state.count24 > 0 ? "bg-success/10 text-success" : "bg-secondary text-muted-foreground")} data-testid="home-owners-count">
              {ownersCountLabel(state.count24)}
            </span>
          ) : null}
        </div>
        {state.kind !== "zone" ? (
          <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
            <p className="flex min-w-0 items-center gap-1 text-muted-foreground"><MapPin className="size-3.5 shrink-0" aria-hidden /><span className="truncate" data-testid="home-owners-zone">{zone?.label ?? "Zona ta"}</span></p>
            {zoneButton("Schimbă zona", cn(LINK, "shrink-0 text-xs"))}
          </div>
        ) : null}

        {state.kind === "loading" ? (
          <div className="grid min-h-0 flex-1 content-start gap-2" aria-busy="true" aria-label="Se încarcă anunțurile">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[4.5rem] rounded-xl" />)}
          </div>
        ) : state.kind === "error" ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 py-4 text-center" role="alert">
            <p className="text-sm text-muted-foreground">{HOME_OWNERS_ERROR}</p>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>Reîncearcă</Button>
          </div>
        ) : state.kind === "zone" ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 py-4 text-center">
            <span className="grid size-11 place-items-center rounded-full bg-gold-tint text-gold-dark"><MapPin className="size-5" aria-hidden /></span>
            <p className="max-w-xs text-sm text-muted-foreground">{HOME_OWNERS_ASK_ZONE}</p>
            {zoneButton("Alege zona", "inline-flex h-9 items-center rounded-lg bg-gold px-4 text-sm font-medium text-gold-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold")}
          </div>
        ) : state.items.length === 0 ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center py-4 text-center">
            <p className="max-w-xs text-sm text-muted-foreground">{HOME_OWNERS_EMPTY}</p>
          </div>
        ) : (
          <Stagger as="ul" className="grid min-h-0 flex-1 content-start gap-2.5 @[22rem]:grid-rows-3 @[22rem]:content-stretch @[22rem]:gap-1.5">
            {state.items.map((item, i) => <OwnerRow key={item.id} item={item} now={now} className={rowIn(i)} />)}
          </Stagger>
        )}

        {state.kind === "ready" && zone ? (
          <div className="flex shrink-0 justify-end">
            <Link to="/app/anunturi-particulari" search={ownersListSearch(zone.places)} className={LINK} data-testid="home-owners-all">Vezi toți →</Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function HomeOwnersCard({ className }: { className?: string }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [stored, setStored] = useState<HomeOwnersZone | null>(null);
  const [treeWanted, setTreeWanted] = useState(false);
  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      const id = data.session?.user.id ?? null;
      if (id) {
        try { setStored(parseHomeOwnersZone(window.localStorage.getItem(homeOwnersZoneKey(id)))); } catch { /* fără stocare: rămâne localitatea agenției */ }
      }
      setUserId(id);
    });
    return () => { alive = false; };
  }, []);

  const fetchOwners = useServerFn(getHomeNewOwners);
  const fetchTree = useServerFn(getOwnerListingPlaceTree);
  const placesKey = stored ? serializeOwnerPlaces(stored.places) : "";
  const owners = useQuery({
    queryKey: ["home", "new-owners", userId, placesKey],
    queryFn: () => fetchOwners({ data: stored ? { places: stored.places } : {} }),
    enabled: Boolean(userId),
    retry: false,
    staleTime: 60_000,
  });
  // Arborele de localități se citește abia când omul deschide alegerea; aceeași cheie ca în modul.
  const treeRows = useQuery({
    queryKey: ["owner-listing-place-tree"],
    queryFn: () => withOwnerListingsTimeout(fetchTree()),
    enabled: treeWanted,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const tree = useMemo(() => buildOwnerPlaceTree(treeRows.data ?? []), [treeRows.data]);

  const data = owners.data;
  if (data && !data.allowed) return null;
  const zone: HomeOwnersZone | null = stored ?? (data?.allowed && !data.needsZone ? data.zone : null);
  const state: HomeOwnersState =
    owners.isError ? { kind: "error" }
    : !data ? { kind: "loading" }
    : !data.allowed ? { kind: "loading" }
    : data.needsZone ? { kind: "zone" }
    : { kind: "ready", count24: data.count24, items: data.items };

  function applyZone(value: string) {
    const places = parseOwnerPlaces(value);
    if (!userId) return;
    try {
      if (!places.length) {
        // Fără nicio alegere se revine la localitatea agenției.
        window.localStorage.removeItem(homeOwnersZoneKey(userId));
        setStored(null);
        return;
      }
      const index = indexOwnerPlaces(tree);
      const next = { label: zoneLabel(places.map((choice) => ownerPlaceLabel(choice, index))), places };
      window.localStorage.setItem(homeOwnersZoneKey(userId), JSON.stringify(next));
      setStored(next);
    } catch {
      setStored(places.length ? { label: "Zona aleasă", places } : null);
    }
  }

  return (
    <HomeOwnersView
      className={className}
      state={state}
      zone={zone}
      onRetry={() => void owners.refetch()}
      zoneButton={(label, buttonClass) => (
        <OwnerPlacesPicker
          tree={tree}
          loading={treeRows.isLoading}
          error={treeRows.isError}
          value={zone ? serializeOwnerPlaces(zone.places) : ""}
          onApply={applyZone}
          trigger={(open) => (
            <button type="button" className={buttonClass} aria-haspopup="dialog" onClick={() => { setTreeWanted(true); open(); }}>{label}</button>
          )}
        />
      )}
    />
  );
}
