import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MapPin,
  MessageSquare,
  Phone,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { ImportListingButton } from "@/components/app/ImportListingButton";
import { OwnerApproachDraft } from '@/components/app/ai/OwnerApproachDraft';
import { PossibleDuplicatesPanel } from '@/components/app/ai/PossibleDuplicatesPanel';
import { appHead } from "@/components/app/app-head";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  addListingComment,
  getListingComments,
  getOwnerListing,
  LISTING_COMMENT_MAX_LENGTH,
  type OwnerListing,
} from "@/lib/listings.functions";

export const Route = createFileRoute("/_authenticated/app/anunturi-particulari_/$id")({
  head: () => { const title = "Anunț particular — Habitoo CRM"; const description = "Fotografii, detalii, comentarii și importul anunțului în portofoliu cu acordul proprietarului."; const head = appHead(title); return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }; },
  component: OwnerListingDetailPage,
});

const SOURCE_LABELS: Record<string, string> = {
  storia: "Storia",
  imobiliare: "Imobiliare.ro",
  olx: "OLX",
  romimo: "Romimo",
  imoradar: "Imoradar24",
  anuntul: "Anuntul.ro",
  facebook: "Facebook",
  homezz: "Homezz.ro",
};

function money(value: number | null, currency: string | null) {
  if (value === null) return null;
  try {
    return new Intl.NumberFormat("ro-RO", {
      style: "currency",
      currency: currency || "EUR",
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${value} ${currency ?? ""}`;
  }
}

function transactionLabel(value: string | null) {
  if (!value) return null;
  if (/pe zi/i.test(value)) return "Închiriere pe zi";
  if (/rent|inch/i.test(value)) return "Închiriere";
  return "Vânzare";
}

function OwnerListingDetailPage() {
  const { id } = Route.useParams();
  const fetchListing = useServerFn(getOwnerListing);
  const listing = useQuery({
    queryKey: ["owner-listing", id],
    queryFn: () => fetchListing({ data: { id } }),
  });

  if (listing.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  if (listing.isError || !listing.data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <p className="text-destructive">Anunțul nu poate fi încărcat acum sau nu mai există.</p>
      </div>
    );
  }
  return <ListingDetail listing={listing.data} />;
}

function BackLink({ source }: { source?: string }) {
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-2">
      <Link to="/app/anunturi-particulari" search={source === "facebook" ? { lista: "facebook" } : {}}>
        <ArrowLeft className="size-4" /> Înapoi la anunțuri
      </Link>
    </Button>
  );
}

function ListingDetail({ listing }: { listing: OwnerListing }) {
  const place = [listing.zone, listing.city ?? listing.location, listing.county]
    .filter(Boolean)
    .join(", ");
  const transaction = transactionLabel(listing.transactionType);
  const details: [string, string | null][] = [
    ["Tip proprietate", listing.propertyType?.trim() || null],
    ["Camere", listing.rooms !== null ? String(listing.rooms) : null],
    ["Suprafață", listing.surface !== null ? `${listing.surface} m²` : null],
    ["Etaj", listing.floor],
    [
      "Preț pe m²",
      listing.pricePerM2 !== null ? money(listing.pricePerM2, listing.currency) : null,
    ],
    ["Tip anunț", transaction],
    ["Sursă", SOURCE_LABELS[listing.source] ?? listing.source],
    [
      "Adăugat",
      listing.firstSeenAt ? new Date(listing.firstSeenAt).toLocaleDateString("ro-RO") : null,
    ],
  ];

  return (
    <div data-tour="listing-detail" className="space-y-6">
      <BackLink source={listing.source} />
      <PageHeader
        title={listing.title?.trim() || "Anunț fără titlu"}
        description={place || undefined}
      />

      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Gallery images={listing.images} title={listing.title?.trim() || "Fotografie anunț"} />
          {listing.description ? (
            <section className="rounded-[14px] border border-border bg-card p-4 sm:p-5">
              <h2 className="mb-2 text-base font-bold">Descriere</h2>
              <p className="whitespace-pre-line break-words text-[15px] leading-relaxed text-muted-foreground">
                {listing.description}
              </p>
            </section>
          ) : null}
        </div>

        <div className="space-y-6">
          <section className="space-y-3 rounded-[14px] border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{SOURCE_LABELS[listing.source] ?? listing.source}</Badge>
              {transaction ? (
                <span className="text-[13px] text-muted-foreground">{transaction}</span>
              ) : null}
            </div>
            {listing.price !== null ? (
              <p className="text-2xl font-extrabold tabular-nums text-foreground">
                {money(listing.price, listing.currency)}
              </p>
            ) : (
              <p className="font-medium text-muted-foreground">Preț nedisponibil</p>
            )}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {details
                .filter(([, v]) => v)
                .map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[13px] text-muted-foreground">{label}</dt>
                    <dd className="break-words font-semibold">{value}</dd>
                  </div>
                ))}
            </dl>
            {place ? (
              <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
                <MapPin className="mt-0.5 size-4 shrink-0" />
                <span>{place}</span>
              </p>
            ) : null}
            <div className="flex flex-col gap-2 pt-1">
              <ImportListingButton listingId={listing.id} />
              <OwnerApproachDraft key={listing.id} id={listing.id} kind="map" />
              <PossibleDuplicatesPanel key={`duplicates:${listing.id}`} id={listing.id} kind="map" />
              {listing.phone ? (
                <Button asChild variant="outline" className="h-11 w-full rounded-[10px] sm:h-10">
                  <a data-tour="listing-phone" href={`tel:${listing.phone}`}>
                    <Phone className="size-4" /> {listing.phone}
                  </a>
                </Button>
              ) : null}
              {listing.url ? (
                <Button asChild className="h-auto min-h-11 w-full whitespace-normal sm:min-h-10">
                  <a data-tour="listing-original" href={listing.url} target="_blank" rel="noopener noreferrer">
                    {listing.source === "facebook" ? "Vezi postarea pe Facebook" : "Anunțul original"} <ExternalLink className="size-4" />
                  </a>
                </Button>
              ) : null}
            </div>
          </section>

          <Comments listingId={listing.id} />
        </div>
      </div>
    </div>
  );
}

function Gallery({ images, title }: { images: string[]; title: string }) {
  const [index, setIndex] = useState(0);
  if (images.length === 0) {
    return (
      <div className="flex aspect-[4/3] items-center justify-center rounded-[14px] border border-dashed border-border text-sm text-muted-foreground">
        Anunțul nu are fotografii.
      </div>
    );
  }
  const current = Math.min(index, images.length - 1);
  return (
    <section className="space-y-2">
      <div className="relative overflow-hidden rounded-[14px] border border-border bg-muted">
        <img referrerPolicy="no-referrer"
          src={images[current]}
          alt={`${title} — poza ${current + 1}`}
          className="aspect-[4/3] w-full object-cover"
        />
        {images.length > 1 ? (
          <>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute left-2 top-1/2 size-11 -translate-y-1/2 sm:size-10"
              aria-label="Poza anterioară"
              disabled={current === 0}
              onClick={() => setIndex(current - 1)}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute right-2 top-1/2 size-11 -translate-y-1/2 sm:size-10"
              data-tour="listing-photo-next" aria-label="Poza următoare"
              disabled={current >= images.length - 1}
              onClick={() => setIndex(current + 1)}
            >
              <ChevronRight className="size-4" />
            </Button>
            <span className="absolute bottom-2 right-2 rounded bg-background/80 px-2 py-0.5 text-xs">
              {current + 1} / {images.length}
            </span>
          </>
        ) : null}
      </div>
      {images.length > 1 ? (
        <div className="scrollbar-hidden flex gap-2 overflow-x-auto pb-1">
          {images.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Poza ${i + 1}`}
              aria-current={i === current}
              className={`shrink-0 overflow-hidden rounded-[10px] border-2 ${
                i === current ? "border-gold" : "border-transparent"
              }`}
            >
              <img referrerPolicy="no-referrer" src={src} alt="" loading="lazy" className="h-16 w-20 object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function Comments({ listingId }: { listingId: string }) {
  const queryClient = useQueryClient();
  const fetchComments = useServerFn(getListingComments);
  const postComment = useServerFn(addListingComment);
  const [body, setBody] = useState("");

  const comments = useQuery({
    queryKey: ["listing-comments", listingId],
    queryFn: () => fetchComments({ data: { listingId } }),
  });

  const add = useMutation({
    mutationFn: (text: string) => postComment({ data: { listingId, body: text } }),
    onSuccess: () => {
      setBody("");
      queryClient.invalidateQueries({ queryKey: ["listing-comments", listingId] });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Comentariul nu a putut fi salvat.");
    },
  });

  const submit = () => {
    const text = body.trim();
    if (!text || add.isPending) return;
    add.mutate(text);
  };

  return (
    <section data-tour="listing-comments" className="space-y-3 rounded-[14px] border border-border bg-card p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-bold">
        <MessageSquare className="size-4" />
        Comentarii{comments.data?.length ? ` (${comments.data.length})` : ""}
      </h2>
      <p className="text-[13px] text-muted-foreground">
        Comentariile sunt vizibile tuturor agenților care deschid acest anunț, din orice agenție.
      </p>

      {comments.isLoading ? (
        <Skeleton className="h-16" />
      ) : comments.data?.length ? (
        <ul className="space-y-3">
          {comments.data.map((c) => (
            <li key={c.id} className="rounded-[10px] border border-border bg-background p-3">
              <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{c.authorName}</span>
                {c.orgName ? <span>{c.orgName}</span> : null}
                <span>
                  {new Date(c.createdAt).toLocaleString("ro-RO", {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-line break-words text-sm">{c.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Niciun comentariu încă.</p>
      )}

      <div className="space-y-2">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Scrie un comentariu pentru ceilalți agenți…"
          maxLength={LISTING_COMMENT_MAX_LENGTH}
          rows={3}
          data-tour="listing-comment-input" aria-label="Comentariu nou"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {body.length}/{LISTING_COMMENT_MAX_LENGTH}
          </span>
          <Button
            type="button"
            className="h-11 w-full sm:h-9 sm:w-auto"
            disabled={!body.trim() || add.isPending}
            onClick={submit}
          >
            <Send className="size-4" /> {add.isPending ? "Se trimite…" : "Trimite"}
          </Button>
        </div>
      </div>
    </section>
  );
}
