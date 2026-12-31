/**
 * Colaborare Habitoo: rețeaua internă de colaborare între agențiile din platformă.
 *
 * Trei perspective într-o singură pagină:
 *  1. Oferte partenere — proprietățile marcate pentru colaborare de ALTE agenții;
 *  2. Propunerile mele — clienții pe care i-am propus pe ofertele altora;
 *  3. Cereri primite — cine a propus un client pe proprietățile agenției mele.
 *
 * Datele vin exclusiv prin server functions cu proiecție de coloane sigure:
 * nu se expun proprietarul, notele interne sau agentul agenției sursă.
 */
import { LoadingLines } from "@/components/app/LoadingState";
import { SearchPlacesPicker } from "@/components/app/SearchPlacesPicker";
import { legacyPlaceChoices, parsePlaceChoices, serializePlaces } from "@/lib/search-places";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { LayoutGrid, List, Building2, Handshake, Inbox, MessageCircle, MoreHorizontal, Search, Send, X } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { CardGridSkeleton } from "@/components/app/LoadingState";
import { EmptyState } from "@/components/app/EmptyState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-session";
import { toastError } from "@/lib/errors";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { propertyTypeLabels, transactionLabels } from "@/lib/labels";
import {
  COLLAB_REPORT_DETAILS_MAX,
  COLLAB_REPORT_REASONS,
  COLLAB_REPORT_SENT,
  COLLAB_STATUS_LABELS,
  createCollaborationProposal,
  getCollaborationFacets,
  getCollaborationOffer,
  getCollaborationProposal,
  listCollaborationOffers,
  listCollaborationProposals,
  postCollaborationMessage,
  reportCollaborationProposal,
  setCollaborationBlock,
  setCollaborationProposalStatus,
  type CollaborationOffer,
  type CollaborationProposalStatus,
} from "@/lib/collaboration.functions";
import { PartnerOfferItem } from "@/components/app/PartnerOfferItem";
import { CollaborationImportAction, useCollaborationImportStates } from "@/components/app/collaboration/CollaborationImport";
import { PhotoViewer } from "@/components/app/PhotoViewer";
import { PARTNER_OFFERS_PAGE_SIZE, nextPartnerOfferOffset, partnerOfferViewKey, parsePartnerOfferView, type PartnerOfferSort, type PartnerOfferView } from "@/lib/partner-offers";
import { useFilterList } from "@/hooks/use-list-state";
import { validateListSearch } from "@/lib/list-state";
import { appHead } from "@/components/app/app-head";

export const Route = createFileRoute("/_authenticated/app/collaboration")({
  head: () => { const title = "Habitoo CRM — colaborare"; const description = "Oferte partenere între agenții, propuneri și discuții de colaborare."; const head = appHead(title); return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }; },
  validateSearch: (search: Record<string, unknown>) => validateListSearch(offerListDefaults, search),
  component: CollaborationPage,
});

const statusTone: Record<
  CollaborationProposalStatus,
  "primary" | "success" | "info" | "neutral" | "danger"
> = {
  pending: "info",
  accepted: "success",
  viewing: "primary",
  declined: "danger",
  closed: "neutral",
};

type Filters = {
  q: string;
  locuri: string;
  city: string;
  type: string;
  transaction: "all" | "sale" | "rent";
  priceMin: string;
  priceMax: string;
  rooms: string;
  surfaceMin: string;
};

const emptyFilters: Filters = {
  q: "",
  locuri: "",
  city: "all",
  type: "all",
  transaction: "all",
  priceMin: "",
  priceMax: "",
  rooms: "",
  surfaceMin: "",
};

function num(value: string): number | null {
  const parsed = Number(value);
  return value.trim() && Number.isFinite(parsed) ? parsed : null;
}

const offerListDefaults = { ...emptyFilters, agencyId: "all", sort: "newest" as PartnerOfferSort, view: "cards" as PartnerOfferView, tab: "offers", batches: 1 };

function CollaborationPage() {
  const { data: user } = useCurrentUser();
  const queryClient = useQueryClient();
  const urlSearch = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const persisted = useFilterList("partner-offers", user?.userId, offerListDefaults, urlSearch,
    (next) => { void navigate({ search: next, replace: true, resetScroll: false }); });
  const filters: Filters = persisted.state;
  const agencyId = persisted.state.agencyId;
  const setAgencyId = (value: string) => { void navigate({ search: { ...urlSearch, agencyId: value, batches: 1 }, replace: true, resetScroll: false }); };
  const sort = persisted.state.sort;
  const setSort = (value: PartnerOfferSort) => { void navigate({ search: { ...urlSearch, sort: value, batches: 1 }, replace: true, resetScroll: false }); };
  const view = persisted.state.view;
  const changeView = (value: PartnerOfferView) => persisted.set("view", value);
  const setFilters = (next: Filters | ((previous: Filters) => Filters)) => {
    const value = typeof next === "function" ? next(filters) : next;
    void navigate({ search: { ...urlSearch, ...value, batches: 1 }, replace: true, resetScroll: false });
  };
  const [proposeFor, setProposeFor] = useState<CollaborationOffer | null>(null);
  const [detailOffer, setDetailOffer] = useState<CollaborationOffer | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);

  const fetchOffers = useServerFn(listCollaborationOffers);
  const fetchFacets = useServerFn(getCollaborationFacets);
  const fetchProposals = useServerFn(listCollaborationProposals);

  // IP5: o agenție demonstrativă participă mereu, dar numai în cercul agențiilor demonstrative (regula e pe server).
  const participating = user?.organization?.review_demo === true || user?.organization?.collaboration_enabled !== false;

  const facets = useQuery({
    queryKey: ["collab-facets"],
    enabled: participating,
    queryFn: () => fetchFacets(),
  });

  const offers = useInfiniteQuery({
    queryKey: ["collab-offers", filters, agencyId, sort, user?.userId],
    initialPageParam: 0,
    enabled: participating,
    queryFn: ({ pageParam }) =>
      fetchOffers({
        data: {
          offset: pageParam, limit: PARTNER_OFFERS_PAGE_SIZE, sort, agencyId: agencyId === "all" ? undefined : agencyId,
          q: filters.q.trim() || undefined,
          places: parsePlaceChoices(filters.locuri),
          city: filters.city,
          propertyType: filters.type,
          transaction: filters.transaction,
          priceMin: num(filters.priceMin),
          priceMax: num(filters.priceMax),
          roomsMin: num(filters.rooms),
          surfaceMin: num(filters.surfaceMin),
        },
      }),
    getNextPageParam: (lastPage: { offers: CollaborationOffer[]; total: number }, pages: { offers: CollaborationOffer[]; total: number }[]) => nextPartnerOfferOffset(pages.reduce((n, p) => n + p.offers.length, 0), lastPage.total),
  });

  useEffect(() => {
    if (offers.hasNextPage && !offers.isFetching && (offers.data?.pages.length ?? 0) < persisted.state.batches) void offers.fetchNextPage();
  }, [offers.data?.pages.length, offers.hasNextPage, offers.isFetching, persisted.state.batches]);

  const proposals = useQuery({
    queryKey: ["collab-proposals"],
    queryFn: () => fetchProposals(),
  });

  const incomingPending = (proposals.data?.incoming ?? []).filter(
    (p) => p.status === "pending",
  ).length;
  const allOffers = offers.data?.pages.flatMap((p) => p.offers) ?? [];
  const importStates = useCollaborationImportStates();
  const totalOffers = offers.data?.pages[0]?.total ?? 0;

  return (
    <>
      <PageHeader
        title="Colaborare Habitoo"
        description="Proprietăți deschise spre colaborare de alte agenții Habitoo. Propui un client, comunicați direct, comisionul de colaborare este cel afișat de agenția care deține mandatul."
      />

      {/* Agenția a ieșit din rețea: ofertele dispar, dar discuțiile în curs rămân. */}
      {!participating ? (
        <div className="rounded-[12px] border border-gold/40 bg-gold-tint p-4 text-sm">
          <p className="font-medium">Agenția ta nu participă la Colaborare Habitoo</p>
          <p className="mt-1 text-muted-foreground">
            Ofertele partenere nu sunt disponibile, iar proprietățile tale nu mai apar la celelalte
            agenții. Propunerile începute rămân aici, ca să poți continua discuțiile. Poți reactiva
            participarea din Setări → Agenție.
          </p>
        </div>
      ) : null}

      <Tabs value={participating ? persisted.state.tab : "outgoing"} onValueChange={(value) => persisted.set("tab", value)}>
        <TabsList data-tour="collab-tabs">
          {participating ? (
            <TabsTrigger value="offers">Oferte partenere ({totalOffers})</TabsTrigger>
          ) : null}
          <TabsTrigger value="outgoing">
            Propunerile mele ({proposals.data?.outgoing.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="incoming">
            Cereri primite ({proposals.data?.incoming.length ?? 0})
            {incomingPending > 0 ? (
              <span className="ml-1 rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">
                {incomingPending}
              </span>
            ) : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="offers" className="space-y-4">
          <div data-tour="collab-filters" className="grid gap-3 rounded-[14px] border border-border bg-card p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
              <Input
                value={filters.q}
                placeholder="Caută după titlu, oraș, zonă sau referință"
                className="pl-9"
                onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
              />
            </div>
            <SearchPlacesPicker options={facets.data?.places ?? []} value={filters.locuri || serializePlaces(legacyPlaceChoices(undefined, filters.city))} onApply={locuri => setFilters(f => ({ ...f, locuri, city: "all" }))}/>
            <Select
              value={filters.type}
              onValueChange={(v) => setFilters((f) => ({ ...f, type: v }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Tip" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toate tipurile</SelectItem>
                {(facets.data?.types ?? []).map((t) => (
                  <SelectItem key={t} value={t}>
                    {propertyTypeLabels[t] ?? t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={filters.transaction}
              onValueChange={(v) =>
                setFilters((f) => ({ ...f, transaction: v as Filters["transaction"] }))
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Tranzacție" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Vânzare și închiriere</SelectItem>
                <SelectItem value="sale">Vânzare</SelectItem>
                <SelectItem value="rent">Închiriere</SelectItem>
              </SelectContent>
            </Select>
            <Input
              value={filters.priceMin}
              inputMode="numeric"
              placeholder="Preț minim"
              onChange={(e) => setFilters((f) => ({ ...f, priceMin: e.target.value }))}
            />
            <Input
              value={filters.priceMax}
              inputMode="numeric"
              placeholder="Preț maxim"
              onChange={(e) => setFilters((f) => ({ ...f, priceMax: e.target.value }))}
            />
            <Input
              value={filters.rooms}
              inputMode="numeric"
              placeholder="Camere (minim)"
              onChange={(e) => setFilters((f) => ({ ...f, rooms: e.target.value }))}
            />
            <div className="flex gap-2">
              <Input
                value={filters.surfaceMin}
                inputMode="numeric"
                placeholder="Suprafață min. (m²)"
                onChange={(e) => setFilters((f) => ({ ...f, surfaceMin: e.target.value }))}
              />
              <Button
                variant="outline"
                onClick={persisted.reset}
                aria-label="Resetează filtrele"
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:flex sm:flex-wrap">
            <Select value={agencyId} onValueChange={setAgencyId}>
              <SelectTrigger aria-label="Agenție" className="w-full sm:w-56"><SelectValue placeholder="Agenție" /></SelectTrigger>
              <SelectContent><SelectItem value="all">Toate agențiile</SelectItem>{(facets.data?.agencies ?? []).map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={sort} onValueChange={(value) => setSort(value as PartnerOfferSort)}>
              <SelectTrigger aria-label="Sortare" className="w-full sm:w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Cele mai noi</SelectItem>
                <SelectItem value="price-asc">Preț crescător</SelectItem>
                <SelectItem value="price-desc">Preț descrescător</SelectItem>
                <SelectItem value="commission-desc">Comision descrescător</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <p className="text-sm font-medium" aria-live="polite">{totalOffers} oferte</p>
            <Tabs value={view} onValueChange={(v) => changeView(v as PartnerOfferView)} className="shrink-0">
              <TabsList variant="segmented" aria-label="Afișare oferte">
                <TabsTrigger value="cards" className="min-h-10"><LayoutGrid className="size-4" />Carduri</TabsTrigger>
                <TabsTrigger value="list" className="min-h-10"><List className="size-4" />Listă</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          {offers.isLoading ? <CardGridSkeleton /> : offers.isError ? (
            <div className="py-8 text-center"><p className="mb-3 text-sm text-muted-foreground">Ofertele nu au putut fi încărcate.</p><Button variant="outline" onClick={() => offers.refetch()}>Reîncearcă</Button></div>
          ) : allOffers.length === 0 ? (
            <EmptyState icon={Handshake} title="Nicio ofertă de colaborare disponibilă" description="Momentan nicio ofertă nu corespunde filtrelor tale." />
          ) : (
            <>
              <ul data-tour="collab-offers" className={view === "cards" ? "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" : "divide-y divide-border"}>
                {allOffers.map((offer) => <PartnerOfferItem key={offer.id} offer={offer} view={view} onDetails={setDetailOffer} onPropose={setProposeFor} imported={Boolean(importStates.data?.[offer.id])} />)}
              </ul>
              {offers.hasNextPage ? <div className="flex justify-center py-4"><Button variant="outline" disabled={offers.isFetchingNextPage} onClick={() => { persisted.set("batches", (offers.data?.pages.length ?? 1) + 1); void offers.fetchNextPage(); }}>{offers.isFetchingNextPage ? "Se încarcă…" : "Încarcă mai multe"}</Button></div> : null}
              {offers.isFetchNextPageError ? <p role="alert" className="text-center text-sm text-destructive">Nu am putut încărca următoarele oferte. Încearcă din nou.</p> : null}
            </>
          )}
        </TabsContent>

        <TabsContent value="outgoing">
          <ProposalList
            proposals={proposals.data?.outgoing ?? []}
            loading={proposals.isLoading}
            emptyTitle="Nu ai trimis propuneri"
            emptyText="Alege o ofertă din „Oferte partenere” și propune-o unui client din portofoliul tău."
            onOpen={setThreadId}
            perspective="outgoing"
          />
        </TabsContent>

        <TabsContent value="incoming" data-tour="collab-incoming">
          <ProposalList
            proposals={proposals.data?.incoming ?? []}
            loading={proposals.isLoading}
            emptyTitle="Nicio cerere primită"
            emptyText="Când o altă agenție Habitoo propune un client pentru una dintre proprietățile tale deschise spre colaborare, cererea apare aici."
            onOpen={setThreadId}
            perspective="incoming"
          />
        </TabsContent>
      </Tabs>

      <OfferDetailDialog
        offer={detailOffer}
        onClose={() => setDetailOffer(null)}
        onPropose={(offer) => {
          setDetailOffer(null);
          setProposeFor(offer);
        }}
      />

      <ProposeDialog
        offer={proposeFor}
        onClose={() => setProposeFor(null)}
        onDone={() => {
          setProposeFor(null);
          queryClient.invalidateQueries({ queryKey: ["collab-proposals"] });
          queryClient.invalidateQueries({ queryKey: ["collab-offers"] });
        }}
      />

      <ThreadDialog id={threadId} onClose={() => setThreadId(null)} />
    </>
  );
}

type ProposalItem = NonNullable<
  Awaited<ReturnType<typeof listCollaborationProposals>>
>["outgoing"][number];

function ProposalList({
  proposals,
  loading,
  emptyTitle,
  emptyText,
  onOpen,
  perspective,
}: {
  proposals: ProposalItem[];
  loading: boolean;
  emptyTitle: string;
  emptyText: string;
  onOpen: (id: string) => void;
  perspective: "incoming" | "outgoing";
}) {
  if (loading) return <CardGridSkeleton />;
  if (proposals.length === 0) {
    return <EmptyState icon={Inbox} title={emptyTitle} description={emptyText} />;
  }
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-[14px] border border-border bg-card">
      {proposals.map((p) => (
        <li key={p.id} className="flex min-h-[52px] flex-wrap items-center gap-3 px-4 py-3 text-sm sm:px-5">
          <div className="size-14 shrink-0 overflow-hidden rounded-[10px] bg-muted">
            {p.coverUrl ? (
              <img src={p.coverUrl} alt="" className="size-full object-cover" loading="lazy" />
            ) : null}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{p.propertyTitle}</p>
            <p className="truncate text-[13px] text-muted-foreground">
              Client: <span className="text-foreground">{p.clientLabel}</span>
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
              <Building2 className="size-3 shrink-0" />
              {perspective === "incoming"
                ? `${p.requesterAgencyName}${p.requesterAgentName ? ` · ${p.requesterAgentName}` : ""}`
                : p.ownerAgencyName}
              {" · "}
              {formatDateTime(p.updatedAt)}
            </p>
          </div>
          {p.collabCommissionPercent !== null ? (
            <span className="rounded-full border border-gold/40 bg-gold-tint px-2.5 py-0.5 text-xs font-bold text-gold-dark">
              {p.collabCommissionPercent}%
            </span>
          ) : null}
          <StatusBadge tone={statusTone[p.status]} dot>
            {COLLAB_STATUS_LABELS[p.status]}
          </StatusBadge>
          <Button size="sm" variant="outline" className="h-11 rounded-[10px] max-sm:w-full sm:h-10" onClick={() => onOpen(p.id)}>
            <MessageCircle className="size-4" /> Mesaje ({p.messageCount})
          </Button>
        </li>
      ))}
    </ul>
  );
}

function OfferDetailDialog({
  offer,
  onClose,
  onPropose,
}: {
  offer: CollaborationOffer | null;
  onClose: () => void;
  onPropose: (offer: CollaborationOffer) => void;
}) {
  const fetchOffer = useServerFn(getCollaborationOffer);
  const [openAt, setOpenAt] = useState<number | null>(null);
  useEffect(() => { setOpenAt(null); }, [offer?.id]);
  const detail = useQuery({
    queryKey: ["collab-offer", offer?.id],
    enabled: Boolean(offer?.id),
    queryFn: () => {
      if (!offer) throw new Error("Oferta nu a fost găsită.");
      return fetchOffer({ data: { id: offer.id } });
    },
  });
  const full = detail.data ?? offer;

  return (
    <Dialog open={Boolean(offer)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
        onInteractOutside={event => { if (openAt !== null) event.preventDefault(); }}
        onEscapeKeyDown={event => { if (openAt !== null) event.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle>{full?.title ?? "Ofertă de colaborare"}</DialogTitle>
        </DialogHeader>
        {full ? (
          <div className="space-y-4 text-sm">
            {full.images.length > 0 ? (
              <div className="grid grid-cols-3 gap-2">
                {full.images.slice(0, 6).map((src: string, index: number) => (
                  <Button key={`${index}-${src}`} type="button" variant="ghost" onClick={() => setOpenAt(index)}
                    aria-label={`Deschide fotografia ${index + 1}`} className="relative block h-auto w-full overflow-hidden rounded-lg p-0">
                    <img src={src} alt={`${full.title} — fotografia ${index + 1}`} className="aspect-[4/3] w-full cursor-zoom-in rounded-lg object-cover" />
                    {index === 5 && full.images.length > 6 ? <span className="absolute inset-0 flex items-center justify-center bg-foreground/70 text-lg font-semibold text-background">+{full.images.length - 6}</span> : null}
                  </Button>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xl font-semibold">
                {formatMoney(full.price, full.currency)}
              </span>
              {full.collabCommissionPercent !== null ? (
                <StatusBadge tone="success">
                  Comision colaborare {full.collabCommissionPercent}%
                </StatusBadge>
              ) : null}
              <StatusBadge tone="primary">{full.agencyName}</StatusBadge>
            </div>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ["Tip", propertyTypeLabels[full.propertyType] ?? full.propertyType],
                ["Tranzacție", transactionLabels[full.transactionKind as "sale" | "rent"]],
                ["Camere", full.rooms ? String(full.rooms) : "—"],
                ["Băi", full.bathrooms ? String(full.bathrooms) : "—"],
                ["Suprafață", full.surface ? `${formatNumber(full.surface)} m²` : "—"],
                ["Etaj", full.floor !== null ? String(full.floor) : "—"],
                ["An construcție", full.buildYear ? String(full.buildYear) : "—"],
                [
                  "Locație",
                  [full.district, full.city, full.county].filter(Boolean).join(", ") || "—",
                ],
                ["Referință", full.reference ?? "—"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {full.collabTerms ? (
              <div className="rounded-xl border border-border p-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  Condiții de colaborare
                </p>
                <p className="mt-1 whitespace-pre-line">{full.collabTerms}</p>
              </div>
            ) : null}
            {full.description ? (
              <p className="whitespace-pre-line text-muted-foreground">{full.description}</p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Datele proprietarului rămân la agenția care deține mandatul. Comunicarea se face prin
              firul de mesaje al propunerii.
            </p>
          </div>
        ) : null}
        {offer ? <CollaborationImportAction key={offer.id} offerId={offer.id} /> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Închide
          </Button>
          {offer ? <Button onClick={() => onPropose(offer)}>Propune unui client</Button> : null}
        </DialogFooter>
        <PhotoViewer images={(full?.images ?? []).map(src => ({ src }))} title={full?.title ?? "Fotografii ofertă"} openAt={openAt} onOpenAtChange={setOpenAt} />
      </DialogContent>
    </Dialog>
  );
}

function ProposeDialog({
  offer,
  onClose,
  onDone,
}: {
  offer: CollaborationOffer | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { data: user } = useCurrentUser();
  const orgId = user?.organization?.id;
  const [pick, setPick] = useState<string>("");
  const [message, setMessage] = useState("");
  const propose = useServerFn(createCollaborationProposal);

  const { data: clients = [] } = useQuery({
    queryKey: ["collab-clients", orgId],
    enabled: Boolean(orgId && offer),
    queryFn: async () => {
      const [contacts, leads] = await Promise.all([
        supabase.from("contacts").select("id,first_name,last_name,phone").order("last_name"),
        supabase.from("leads").select("id,name,stage").not("stage", "in", "(won,lost)"),
      ]);
      const list: { key: string; label: string; kind: "contact" | "lead"; id: string }[] = [];
      for (const c of contacts.data ?? []) {
        list.push({
          key: `contact:${c.id}`,
          id: c.id,
          kind: "contact",
          label: `Contact · ${c.first_name} ${c.last_name}`,
        });
      }
      for (const l of leads.data ?? []) {
        list.push({ key: `lead:${l.id}`, id: l.id, kind: "lead", label: `Lead · ${l.name}` });
      }
      return list;
    },
  });

  const selected = useMemo(() => clients.find((c) => c.key === pick), [clients, pick]);

  const submit = useMutation({
    mutationFn: async () => {
      if (!offer) throw new Error("Ofertă lipsă.");
      if (!selected) throw new Error("Alege clientul pe care îl propui.");
      return propose({
        data: {
          propertyId: offer.id,
          contactId: selected.kind === "contact" ? selected.id : null,
          leadId: selected.kind === "lead" ? selected.id : null,
          clientLabel: selected.label.replace(/^(Contact|Lead) · /, ""),
          message: message.trim() || undefined,
        },
      });
    },
    onSuccess: () => {
      toast.success("Propunerea a fost trimisă agenției care deține mandatul.");
      setPick("");
      setMessage("");
      onDone();
    },
    onError: (e: Error) => toastError(e),
  });

  return (
    <Dialog open={Boolean(offer)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Propune unui client</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {offer?.title} · {offer?.agencyName}
            {offer?.collabCommissionPercent !== null && offer?.collabCommissionPercent !== undefined
              ? ` · comision colaborare ${offer.collabCommissionPercent}%`
              : ""}
          </p>
          <div className="space-y-2">
            <Label>Clientul tău</Label>
            <Select value={pick} onValueChange={setPick}>
              <SelectTrigger>
                <SelectValue placeholder="Alege un contact sau un lead" />
              </SelectTrigger>
              <SelectContent>
                {clients.map((c) => (
                  <SelectItem key={c.key} value={c.key}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Agenția sursă vede doar numele clientului propus, nu datele lui de contact.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="collab-message">Mesaj (opțional)</Label>
            <Textarea
              id="collab-message"
              rows={4}
              value={message}
              placeholder="Ex. Clientul are creditul aprobat și poate vizita în weekend."
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Anulează
          </Button>
          <Button onClick={() => submit.mutate()} disabled={submit.isPending || !pick}>
            <Send className="size-4" /> {submit.isPending ? "Se trimite…" : "Trimite propunerea"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ThreadDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const fetchProposal = useServerFn(getCollaborationProposal);
  const send = useServerFn(postCollaborationMessage);
  const changeStatus = useServerFn(setCollaborationProposalStatus);
  const report = useServerFn(reportCollaborationProposal);
  const setBlock = useServerFn(setCollaborationBlock);
  // IP3: raportarea și blocarea, din meniul discret al propunerii.
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<string>("");
  const [details, setDetails] = useState("");
  const [blockAsk, setBlockAsk] = useState<"block" | "unblock" | null>(null);

  const thread = useQuery({
    queryKey: ["collab-thread", id],
    enabled: Boolean(id),
    queryFn: () => fetchProposal({ data: { id: id as string } }),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["collab-thread", id] });
    queryClient.invalidateQueries({ queryKey: ["collab-proposals"] });
  };

  const post = useMutation({
    mutationFn: () => send({ data: { id: id as string, body: body.trim() } }),
    onSuccess: () => {
      setBody("");
      refresh();
    },
    onError: (e: Error) => toastError(e),
  });

  const status = useMutation({
    mutationFn: (next: CollaborationProposalStatus) =>
      changeStatus({ data: { id: id as string, status: next } }),
    onSuccess: () => {
      toast.success("Status actualizat.");
      refresh();
    },
    onError: (e: Error) => toastError(e),
  });

  const sendReport = useMutation({
    mutationFn: () => report({ data: { id: id as string, reason: reason as (typeof COLLAB_REPORT_REASONS)[number]["value"], details: details.trim() || undefined } }),
    onSuccess: () => {
      toast.success(COLLAB_REPORT_SENT);
      setReporting(false);
      setReason("");
      setDetails("");
    },
    onError: (e: Error) => toastError(e),
  });

  const block = useMutation({
    mutationFn: (blocked: boolean) => setBlock({ data: { id: id as string, blocked } }),
    onSuccess: (_next, blocked) => {
      toast.success(blocked ? "Agenția a fost blocată." : "Agenția a fost deblocată.");
      setBlockAsk(null);
      refresh();
      queryClient.invalidateQueries({ queryKey: ["collab-offers"] });
    },
    onError: (e: Error) => toastError(e),
  });

  const data = thread.data;
  const moderation = data?.moderation;

  return (
    <Dialog open={Boolean(id)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 pr-8">
            <DialogTitle className="min-w-0">{data?.propertyTitle ?? "Colaborare"}</DialogTitle>
            {moderation ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground" aria-label="Mai multe opțiuni">
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setReporting(true)}>Raportează</DropdownMenuItem>
                  {moderation.canBlock ? <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setBlockAsk("block")}>Blochează agenția</DropdownMenuItem> : null}
                  {moderation.canUnblock ? <DropdownMenuItem onSelect={() => setBlockAsk("unblock")}>Deblochează agenția</DropdownMenuItem> : null}
                  {!moderation.canBlock && !moderation.canUnblock && !moderation.blocked && moderation.blockNote ? <DropdownMenuItem disabled>{moderation.blockNote}</DropdownMenuItem> : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </DialogHeader>
        {data ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <StatusBadge tone={statusTone[data.status]}>
                {COLLAB_STATUS_LABELS[data.status]}
              </StatusBadge>
              <span className="text-muted-foreground">
                {data.direction === "incoming"
                  ? `${data.requesterAgencyName} · client: ${data.clientLabel}`
                  : `${data.ownerAgencyName} · client propus: ${data.clientLabel}`}
              </span>
            </div>
            {data.message ? (
              <p className="rounded-xl border border-border p-3 text-sm whitespace-pre-line">
                {data.message}
              </p>
            ) : null}

            <div className="rounded-xl border border-border p-3">
              <Label className="text-xs text-muted-foreground">Status colaborare</Label>
              <div className="mt-2 flex flex-wrap gap-2">
                {(
                  [
                    "pending",
                    "accepted",
                    "viewing",
                    "declined",
                    "closed",
                  ] as CollaborationProposalStatus[]
                ).map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant={data.status === s ? "default" : "outline"}
                    disabled={status.isPending}
                    onClick={() => status.mutate(s)}
                  >
                    {COLLAB_STATUS_LABELS[s]}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {data.messages.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Niciun mesaj încă. Scrie primul mesaj pentru a stabili detaliile (ex. programarea
                  unei vizionări).
                </p>
              ) : (
                <ul className="space-y-4">
                  {data.messages.map((m) => (
                    <li
                      key={m.id}
                      className={m.mine ? "flex flex-col items-end" : "flex flex-col items-start"}
                    >
                      <p className="text-[11px] text-muted-foreground">
                        {m.mine ? "Tu" : (m.senderName ?? "Utilizator")} · {m.agencyName} ·{" "}
                        {formatDateTime(m.createdAt)}
                      </p>
                      <p
                        className={`mt-1 max-w-[85%] rounded-[14px] px-3.5 py-2.5 text-sm whitespace-pre-line ${
                          m.mine ? "bg-navy text-navy-foreground" : "bg-muted text-foreground"
                        }`}
                      >
                        {m.body}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {moderation?.notice ? (
              <p role="status" className="rounded-xl border border-border bg-muted p-3 text-sm text-foreground">{moderation.notice}</p>
            ) : null}
            <div data-bottom-save-bar hidden={moderation?.blocked === true} className="space-y-2 bg-card max-sm:sticky max-sm:bottom-[calc(4rem+env(safe-area-inset-bottom))] max-sm:z-10 max-sm:pt-2">
              <Label htmlFor="collab-reply">Mesaj nou</Label>
              <Textarea
                id="collab-reply"
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Scrie un mesaj agenției partenere…"
              />
            </div>
          </div>
        ) : (
          <LoadingLines />
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Închide
          </Button>
          {moderation?.blocked ? null : (
            <Button onClick={() => post.mutate()} disabled={post.isPending || !body.trim()}>
              <Send className="size-4" /> Trimite mesajul
            </Button>
          )}
        </DialogFooter>
      </DialogContent>

      <Dialog open={reporting} onOpenChange={(open) => (!open ? setReporting(false) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Raportează propunerea</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Raportarea ajunge la echipa Habitoo ca tichet, cu motivul ales și legătura spre această propunere. {moderation?.agencyName ?? "Cealaltă agenție"} nu este anunțată.
            </p>
            <div className="space-y-2">
              <Label htmlFor="collab-report-reason">Motiv</Label>
              <Select value={reason} onValueChange={setReason}>
                <SelectTrigger id="collab-report-reason"><SelectValue placeholder="Alege motivul" /></SelectTrigger>
                <SelectContent>
                  {COLLAB_REPORT_REASONS.map((r) => (
                    <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="collab-report-details">Detalii (opțional)</Label>
              <Textarea id="collab-report-details" rows={4} maxLength={COLLAB_REPORT_DETAILS_MAX} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Ce s-a întâmplat?" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReporting(false)}>Renunță</Button>
            <Button onClick={() => sendReport.mutate()} disabled={!reason || sendReport.isPending}>Trimite raportarea</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={blockAsk !== null} onOpenChange={(open) => (!open ? setBlockAsk(null) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{blockAsk === "unblock" ? `Deblochezi ${moderation?.agencyName ?? "agenția"}?` : `Blochezi ${moderation?.agencyName ?? "agenția"}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {blockAsk === "unblock"
                ? "Cele două agenții își vor vedea din nou ofertele și vor putea trimite propuneri și mesaje noi."
                : "Propunerile și mesajele noi dintre cele două agenții se opresc, în ambele sensuri, iar ofertele nu se mai văd de la una la cealaltă. Istoricul rămâne vizibil. Poți debloca agenția oricând din acest meniu."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Renunță</AlertDialogCancel>
            <AlertDialogAction disabled={block.isPending} onClick={(event) => { event.preventDefault(); block.mutate(blockAsk === "block"); }}>
              {blockAsk === "unblock" ? "Deblochează agenția" : "Blochează agenția"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
