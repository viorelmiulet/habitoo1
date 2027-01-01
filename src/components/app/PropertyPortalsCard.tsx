import { sortPromotionPortals } from "@/lib/promotion-portal-order";
import { PORTAL_WITHDRAW_ON_PUBLISH, portalCardState, portalNoSlots, portalNoSlotsMessage, portalSlotLine, portalTickLock, portalWithdrawPending } from "@/lib/portals/portal-tick";
import { publicationLabels } from "@/lib/partner-api/feedback";
import { houseraUnitLinkedLabel, HOUSERA_DRAFT_SENTENCES, HOUSERA_PENDING_SENTENCE } from "@/lib/portals/housera/status-view";
import { feedNotPickedSentence } from "@/lib/portals/feed-pickup";
import { VREXA_PENDING_SENTENCE, vrexaPendingView } from "@/lib/portals/vrexa/status-view";
import { portalCanPublish } from "@/lib/portals/registry";
import { UNCONFIRMED_UPDATE_NOTE } from "@/lib/portals/transient-failure";
import { portalFailureDetail } from "@/lib/portals/failure-detail";
import { PortalFailureDetails } from "@/components/app/PortalFailureDetails";
/**
 * PUBLICARE PE PORTALURI — secțiunea din pagina proprietății.
 *
 * Checkbox-ul fiecărui portal este SURSA DE ADEVĂR pentru publicarea acestei
 * proprietăți pe acel portal:
 *   bifat   = vreau oferta publicată pe portal;
 *   debifat = nu vreau oferta publicată (dacă era publicată → retragere reală).
 *
 * Separă intenția (checkbox) de starea reală a integrării (status), fără să
 * introducă o a doua sursă de adevăr.
 */
import { ContactBlockNotice } from "@/components/app/ContactBlockNotice";
import { Link } from "@tanstack/react-router";
import { FEED_EXCLUDED_NO_PHONE, FEED_PORTALS_REQUIRING_AGENT_PHONE } from "@/lib/portals/listing-contact";
import { useCurrentUser } from "@/hooks/use-session";
import { PortalSearchEmpty, PortalSearchField, usePortalSearch } from "@/components/app/PortalSearch";
import { portalMatchesSearch } from "@/lib/portals/portal-search";
import { getPropertyAutoWithdrawals, type AutoWithdrawView } from "@/lib/property-status.functions";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { ChevronDown, ExternalLink, Loader2 } from "lucide-react";

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { HomezzPromotionsPanel } from "@/components/app/HomezzPromotionsPanel";
import { useServerFn } from "@tanstack/react-start";
import { useTickDraft } from "@/hooks/use-tick-draft";
import { idleSentTicks } from "@/lib/portals/tick-draft";
import { toast } from "@/components/ui/sonner";
import { SuccessCheck, useSuccessMarks } from "@/components/motion";
import { publishJobCelebrates } from "@/lib/portals/publish-success";
import { Checkbox } from "@/components/ui/checkbox";
import { ImopediaBoostButton } from "@/components/app/ImopediaBoostButton";
import { ZonataPreviewButton } from "@/components/app/ZonataPreviewButton";
import { HomedirectPreviewButton } from "@/components/app/HomedirectPreviewButton";
import { VumsiPreviewButton } from "@/components/app/VumsiPreviewButton";
import { OferaPreviewButton } from "@/components/app/OferaPreviewButton";
import { ZupPreviewButton } from "@/components/app/ZupPreviewButton";
import { HomezzPreviewButton } from "@/components/app/HomezzPreviewButton";
import { VrexaPreviewButton } from "@/components/app/VrexaPreviewButton";
import { OferaStatusPanel } from "@/components/app/OferaStatusPanel";
import { ZonataStatusPanel } from "@/components/app/ZonataStatusPanel";
import { getVumsiListingStatus } from "@/lib/portals/vumsi/status.functions";
import { ZupStatusPanel } from "@/components/app/ZupStatusPanel";
import { getImoradarPreference } from "@/lib/portals/imoradar.functions";
import { getImobiliarePromotions } from "@/lib/portals/imobiliare-promotions.functions";
import { getImobiliareMediaStatus } from "@/lib/portals/imobiliare-media.functions";
import { imobiliarePromotionChanges, type ImobiliarePublicationMode, type ImobiliarePromotionChanges } from "@/lib/portals/imobiliare/card-promotions";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { Card, Panel } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusPill, type StatusPillState } from "@/components/ui/status-pill";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { effectivePromoted } from "@/lib/portals/promotion-flag";
import { promotionToggleFailure, sendPromotionToggle } from "@/lib/portals/promotion-toggle";
import { PortalLogo, PortalLogoStack } from "@/components/app/PortalLogo";
import { getMyPortalSlot } from "@/lib/portals/slots.functions";
import { PropertyImobiliarePromotionsCard } from "@/components/app/PropertyImobiliarePromotionsCard";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { formatDateTime } from "@/lib/format";
import {
  enqueuePortalPublishJobs,
  getPropertyPublishJobs,
  getPropertiesPortalMatrix,
  getPropertyPortalJournal,
  recheckOlxDirectListing,
  refreshHomezzLajumateLinks,
  getHomezzListingStats,
  refreshVrexaListingStatus,
  getPropertyPortalRequirements,
  getPropertyStoriaAutoRenew,
  setPropertyStoriaAutoRenew,
  type PropertyPortalCell,
} from "@/lib/portals.functions";
import { storiaAutoRenewVisible } from "@/lib/portals/storia/auto-renew";
import { StoriaCloneRows } from "@/components/app/developments/StoriaCloneRows";
import { PortalScheduleControl } from "@/components/app/PortalScheduleControl";
import { listPropertyPortalSchedules } from "@/lib/portals/publish-schedule.functions";
import { getPropertyCollaboration, setPropertyCollaboration } from "@/lib/collaboration.functions";
import { PropertyCollaborationGate, usePropertyCollaborationImport } from "@/components/app/collaboration/CollaborationImport";
import { CollaborationRepresentativeNote } from "@/components/app/collaboration/CollaborationRepresentative";
import {
  getPropertyFacebookCatalog,
  setPropertyFacebookCatalog,
} from "@/lib/facebook-catalog-listings.functions";
import { getPropertyAgencySite, setPropertyAgencySite } from "@/lib/agency-site.functions";
import { AGENCY_SITE_LABEL, AGENCY_SITE_PORTAL_KEY, agencySiteRowLabel, agencySiteStatusLabel } from "@/lib/site-feed/agency-site";
import { FACEBOOK_LISTING_FIX, facebookListingState } from "@/lib/facebook-catalog-status";
import { PropertyPortalTextEditor } from "@/components/app/PropertyPortalTextEditor";

/** „acum 4 min” / „acum 3 h” / data completă, pentru ultima sincronizare. */
function syncAgo(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "chiar acum";
  if (minutes < 60) return `acum ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `acum ${hours} h`;
  return formatDateTime(iso);
}

/** Starea concretă a portalului, în cuvinte, pentru rândul din listă. */
function stateSentence(cell: PropertyPortalCell, selected: boolean) {
  if (cell.storiaExpiredDeselected) return "Expirat pe Storia.";
  if (cell.availability !== "available") return "Integrarea nu este încă disponibilă.";
  if (!cell.configured)
    return selected
      ? "Portal neconfigurat — configurează-l pentru a putea publica."
      : "Portal neconfigurat.";
  if (cell.state === "needs_packet") return cell.lastError ?? "Anunțul așteaptă un pachet OLX.";
  if (cell.unconfirmedUpdate) return `${UNCONFIRMED_UPDATE_NOTE}.`;
  if (cell.lastError || cell.state === "error") return "Eroare la ultima publicare";
  if (cell.state === "syncing") return "Se sincronizează cu portalul…";
  if (cell.state === "published" || cell.state === "in_feed") {
    return cell.lastSyncAt ? `Ultima actualizare: ${syncAgo(cell.lastSyncAt)}` : "Publicat.";
  }
  if (cell.state === "expired")
    return "Anunțul a expirat pe portal — apasă „Publică” pentru a-l republica.";
  if (cell.state === "withdrawn") return "Nepublicat.";
  if (cell.state === "selected") return "Selectat — se trimite la următoarea apăsare pe „Publică”.";
  return "Nepublicat.";
}

function operationLabel(operation: string): string {
  const labels: Record<string, string> = {
    expire: "Expirare",
    publish: "Publicare",
    update: "Actualizare",
    withdraw: "Retragere",
    status: "Verificare",
    promote_on: "Promovare activată",
    promote_off: "Promovare dezactivată",
  };
  return labels[operation] ?? operation.replaceAll("_", " ");
}

export type PortalApplyResult = {
  portalId: string;
  portalName: string;
  ok: boolean;
  message: string | null;
};

/**
 * Handle imperativ folosit de butonul unic „Publică” din antetul paginii:
 * aplică exact bifele curente. `null` = nimic de aplicat (sau retragere anulată).
 */
export type PropertyPortalsHandle = {
  applyPending: () => Promise<{ results: PortalApplyResult[]; portalsQueued: number; failed?: PortalApplyResult[] } | null>;
  /** Portalurile bifate acum (folosit de formularul de proprietate nouă). */
  selectedPortals: () => { portalId: string; portalName: string }[];
};

export const PropertyPortalsCard = forwardRef<
  PropertyPortalsHandle,
  {
    /** Doar Superadmin trimite agenția explicit; agenția o ia din sesiune. */
    organizationId?: string;
    propertyId: string;
    assignedTo?: string | null;
    onCompleteMissing?: () => void;
    /** Deschide fila Poze (pentru „fără poze” în Catalogul Facebook). */
    onOpenMedia?: () => void;
    /** Starea de editare a paginii anunțului — butonul „Publică” e activ doar în editare. */
    editing?: boolean;
    /** Aceeași acțiune ca fostul buton din antet: salvează (în editare) și aplică bifele. */
    onPublish?: () => void;
    publishPending?: boolean;
    /** Jurnalul detaliat este disponibil numai în suprafața dedicată SuperAdmin. */
    showPortalJournal?: boolean;
    /** Proprietatea nu există încă (formularul „Adaugă proprietate”): doar bifele, fără citiri pe proprietate. */
    draft?: boolean;
    /** Numărul de portaluri bifate, la fiecare schimbare. */
    onSelectionChange?: (count: number) => void;
  }
>(function PropertyPortalsCard({ organizationId, propertyId, assignedTo, onCompleteMissing, onOpenMedia, editing, onPublish, publishPending, showPortalJournal = false, draft = false, onSelectionChange }, ref) {
  const queryClient = useQueryClient();
  // BF1: bifele schimbate de agent stau într-o ciornă pe proprietate; recitirea listei nu le șterge.
  const tickScope = `${organizationId ?? ""}:${propertyId}`;
  const ticks = useTickDraft<boolean>(tickScope);
  const promos = useTickDraft<boolean>(tickScope);
  const extras = useTickDraft<boolean | string>(tickScope);
  const loadMatrix = useServerFn(getPropertiesPortalMatrix);
  const isSuperadmin = useCurrentUser().data?.isSuperadmin === true;
  const enqueueFn = useServerFn(enqueuePortalPublishJobs);
  const loadJobs = useServerFn(getPropertyPublishJobs);
  const queryKey = ["property-portals-selection", organizationId, propertyId] as const;
  const recheckOlxFn = useServerFn(recheckOlxDirectListing);
  // HomeZZ: la deschiderea tabului, completează linkul Lajumate (serverul limitează la o dată pe minut).
  const refreshLajumateFn = useServerFn(refreshHomezzLajumateLinks);
  useEffect(() => {
    if (draft) return;
    let cancelled = false;
    void refreshLajumateFn({ data: { ...(organizationId ? { organizationId } : {}), propertyId } })
      .then((r) => { if (!cancelled && r.saved > 0) void queryClient.invalidateQueries({ queryKey: ["property-portals-selection", organizationId, propertyId] }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [organizationId, propertyId, draft]); // eslint-disable-line react-hooks/exhaustive-deps
  // HomeZZ: statisticile anunțului publicat (serverul citește cel mult o dată la 10 minute); la eroare linia lipsește.
  const homezzStatsFn = useServerFn(getHomezzListingStats);
  const homezzStats = useQuery({
    queryKey: ["homezz-listing-stats", organizationId, propertyId],
    queryFn: () => homezzStatsFn({ data: { ...(organizationId ? { organizationId } : {}), propertyId } }).catch(() => ({ line: null })),
    staleTime: 10 * 60 * 1000,
    retry: false,
    enabled: !draft,
  });
  // Vrexa nu trimite notificări: starea se citește la deschiderea tabului (serverul limitează la o dată pe minut).
  const vrexaRefreshFn = useServerFn(refreshVrexaListingStatus);
  useEffect(() => {
    if (draft) return;
    let cancelled = false;
    void vrexaRefreshFn({ data: { ...(organizationId ? { organizationId } : {}), propertyId } })
      .then((r) => { if (!cancelled && r.refreshed) void queryClient.invalidateQueries({ queryKey: ["property-portals-selection", organizationId, propertyId] }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [organizationId, propertyId, draft]); // eslint-disable-line react-hooks/exhaustive-deps
  const [olxRechecking, setOlxRechecking] = useState(false);
  const recheckOlx = async () => {
    setOlxRechecking(true);
    try {
      await recheckOlxFn({ data: { ...(organizationId ? { organizationId } : {}), propertyId } });
      await queryClient.invalidateQueries({ queryKey });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Verificarea OLX a eșuat.");
    } finally {
      setOlxRechecking(false);
    }
  };

  const loadAutoWithdrawals = useServerFn(getPropertyAutoWithdrawals);
  const autoWithdrawals = useQuery({
    queryKey: ["property-auto-withdrawals", propertyId],
    queryFn: () => loadAutoWithdrawals({ data: { propertyId } }),
    enabled: !draft,
    refetchInterval: (q) =>
      q.state.data?.some((w) => w.status === "queued" || w.status === "running") ? 15_000 : false,
  });

  const matrix = useQuery({
    queryKey,
    queryFn: () =>
      loadMatrix({
        data: { ...(organizationId ? { organizationId } : {}), propertyIds: [propertyId] },
      }),
  });

  /**
   * Validare pre-publicare: aceleași reguli care blochează publicarea
   * server-side, arătate agentului înainte să apese „Publică”.
   */
  const loadRequirements = useServerFn(getPropertyPortalRequirements);
  const requirements = useQuery({
    queryKey: ["property-portal-requirements", organizationId, propertyId] as const,
    queryFn: () =>
      loadRequirements({
        data: { ...(organizationId ? { organizationId } : {}), propertyId },
      }),
    enabled: !draft,
  });
  const requirementRows = requirements.data;
  const loadJournal = useServerFn(getPropertyPortalJournal);
  const journal = useQuery({
    queryKey: ["property-portal-journal", organizationId, propertyId] as const,
    queryFn: () =>
      loadJournal({ data: { ...(organizationId ? { organizationId } : {}), propertyId } }),
    enabled: !draft,
  });
  const requirementByPortal = useMemo(() => {
    type Report = NonNullable<typeof requirementRows>[number];
    const map = new Map<string, Report>();
    for (const item of requirementRows ?? []) map.set(item.portalId, item);
    return map;
  }, [requirementRows]);

  const cells = useMemo<PropertyPortalCell[]>(
    () => matrix.data?.properties[propertyId] ?? [],
    [matrix.data, propertyId],
  );
  // Vumsi: statusul real, verificat la deschidere (max 1/min/anunț pe server).
  const loadVumsiStatus = useServerFn(getVumsiListingStatus);
  const vumsiSelected = cells.some((c) => c.portalId === "vumsi" && c.selected);
  const vumsiStatus = useQuery({
    queryKey: ["property-vumsi-status", organizationId, propertyId] as const,
    queryFn: () => loadVumsiStatus({ data: { propertyId, ...(organizationId ? { organizationId } : {}) } }),
    enabled: vumsiSelected,
    staleTime: 60_000,
  });
  const vumsiView = vumsiSelected ? vumsiStatus.data ?? null : null;
  const displayCellIndices = useMemo(() => {
    const indices = cells.map((_, index) => index);
    const imobiliare = cells.findIndex(cell => cell.portalId === "imobiliare_ro");
    const vdi = cells.findIndex(cell => cell.portalId === "vdi");
    if (imobiliare >= 0 && vdi >= 0) {
      indices[imobiliare] = vdi;
      indices[vdi] = imobiliare;
    }
    return sortPromotionPortals(indices, (index) => cells[index].portalId);
  }, [cells]);
  // CP1: căutarea ascunde doar cardurile; bifele și schimbările nesalvate rămân neatinse.
  const portalSearch = usePortalSearch(displayCellIndices, (index) => ({ id: cells[index]?.portalId, name: cells[index]?.portalName }));
  const extraShown = (id: string, name: string) => !portalSearch.searching || portalMatchesSearch(portalSearch.query, { id, name });
  const sessionUser = useCurrentUser().data;
  const loadMine = useServerFn(getMyPortalSlot);
  const slotQueries = useQueries({
    queries: cells.map((cell) => ({
      queryKey: ["my-portal-slot", cell.portalId],
      queryFn: () => loadMine({ data: { portalId: cell.portalId } }),
      retry: false,
      enabled: cell.portalId !== "imobiliare_ro" && Boolean(assignedTo && assignedTo === sessionUser?.userId),
    })),
  });
  const canManage = matrix.data?.canManage ?? false;
  const contactBlock = matrix.data?.contactBlocks?.[propertyId] ?? null;

  /**
   * Colaborarea Habitoo se comportă ca un portal: același rând, aceeași bifă,
   * aplicată prin același buton „Publică”. Datele rămân pe proprietate.
   */
  const loadCollab = useServerFn(getPropertyCollaboration);
  const saveCollab = useServerFn(setPropertyCollaboration);
  const collabKey = ["property-collaboration", propertyId] as const;
  const collab = useQuery({
    queryKey: collabKey,
    queryFn: () => loadCollab({ data: { propertyId } }),
    enabled: !draft,
  });
  const collabRow = collab.data ?? null;
  /** Rândul apare doar dacă agenția participă la rețeaua de colaborare. */
  const collabVisible = collabRow?.participating === true;

  const collabServerPercent =
    collabRow?.commissionPercent !== null && collabRow?.commissionPercent !== undefined ? String(collabRow.commissionPercent) : "";
  const collabChecked = extras.value<boolean>("collab", collabRow?.enabled ?? false);
  const collabPercent = extras.value<string>("collabPercent", collabServerPercent);
  const collabTerms = extras.value<string>("collabTerms", collabRow?.terms ?? "");
  /** Detaliile (comision + condiții) stau închise implicit; săgeata le deschide. */
  const [collabDetailsOpen, setCollabDetailsOpen] = useState(false);
  useEffect(() => {
    setCollabDetailsOpen(false);
  }, [propertyId]);

  const reconcileExtras = extras.reconcile;
  useEffect(() => {
    if (!collabRow) return;
    reconcileExtras({ collab: collabRow.enabled, collabPercent: collabServerPercent, collabTerms: collabRow.terms ?? "" }, collab.dataUpdatedAt);
  }, [collabRow, collabServerPercent, collab.dataUpdatedAt, extras.state, reconcileExtras]);

  /** Un anunț importat din Colaborare nu poate fi oferit mai departe: bifa e înlocuită de explicație. */
  const collabLocked = usePropertyCollaborationImport(propertyId, !draft).data?.imported === true;
  const collabValue = collabLocked ? false : collabChecked;
  const collabDirty =
    collabVisible && !collabLocked &&
    (collabValue !== (collabRow?.enabled ?? false) ||
      (collabValue &&
        (collabPercent.trim() !== collabServerPercent ||
          collabTerms.trim() !== (collabRow?.terms ?? ""))));
  /** Comision lipsă când e activă: eroarea de validare deschide automat detaliile. */
  const collabCommissionMissing =
    collabValue &&
    collabPercent.trim() === "" &&
    (collabRow?.defaultCommissionPercent === null ||
      collabRow?.defaultCommissionPercent === undefined);
  const collabDetailsExpanded = collabDetailsOpen || collabCommissionMissing;
  /** Rezumat scurt, arătat pe rând când detaliile sunt închise. */
  const collabSummary = (() => {
    const parts: string[] = [];
    const raw = collabPercent.trim();
    if (raw !== "") parts.push(`Comision ${raw}%`);
    else if (
      collabRow?.defaultCommissionPercent !== null &&
      collabRow?.defaultCommissionPercent !== undefined
    )
      parts.push(`Comision ${collabRow.defaultCommissionPercent}% (standard)`);
    if (collabTerms.trim() !== "") parts.push("+ condiții");
    return parts.join(" ");
  })();

  /** Catalogul Facebook: același rând, aceeași bifă, aplicată prin „Publică”. */
  const loadFb = useServerFn(getPropertyFacebookCatalog);
  const saveFb = useServerFn(setPropertyFacebookCatalog);
  const fbKey = ["property-facebook-catalog", organizationId, propertyId] as const;
  const fb = useQuery({
    queryKey: fbKey,
    queryFn: () => loadFb({ data: { ...(organizationId ? { organizationId } : {}), propertyId } }),
    enabled: !draft,
  });
  useEffect(() => {
    if (fb.data) reconcileExtras({ fb: fb.data.enabled }, fb.dataUpdatedAt);
  }, [fb.data, fb.dataUpdatedAt, extras.state, reconcileExtras]);
  const fbValue = extras.value<boolean>("fb", fb.data?.enabled ?? false);
  const fbDirty = fb.data !== undefined && fbValue !== fb.data.enabled;
  const fbState = facebookListingState(fbValue, fb.data?.reason ?? null);
  const canEditFacebookCatalog = fb.data?.canEdit === true;

  /** Site-ul agenției: portal privat, aceeași bifă, fără joburi de publicare. */
  const loadSite = useServerFn(getPropertyAgencySite);
  const saveSite = useServerFn(setPropertyAgencySite);
  const site = useQuery({
    queryKey: ["property-agency-site", organizationId, propertyId] as const,
    queryFn: () => loadSite({ data: { ...(organizationId ? { organizationId } : {}), propertyId } }),
    enabled: !draft,
  });
  useEffect(() => {
    if (site.data) reconcileExtras({ site: site.data.enabled }, site.dataUpdatedAt);
  }, [site.data, site.dataUpdatedAt, extras.state, reconcileExtras]);
  const siteVisible = site.data?.available === true;
  const siteValue = extras.value<boolean>("site", site.data?.enabled ?? false);
  const siteDirty = siteVisible && site.data !== undefined && siteValue !== site.data.enabled;
  const siteLabel = siteVisible ? agencySiteRowLabel(site.data!.displayName) : AGENCY_SITE_LABEL;

  /** Ciorna peste valorile trimise și neconfirmate; portalurile lipsă urmează serverul. */
  const checked = ticks.view;
  const promotedChecked = promos.view;
  /** Bife de promovare trimise direct: portal → valoarea dinainte (pentru revenire la eroare). */
  const promoToggles = useRef(new Map<string, boolean>());
  const imobiliareToggle = useRef<string | null>(null);
  const [promoSending, setPromoSending] = useState<Record<string, boolean>>({});
  const [promoErrors, setPromoErrors] = useState<Record<string, string>>({});
  const [imobiliareSendingId, setImobiliareSendingId] = useState<string | null>(null);
  const [imobiliareToggleErrors, setImobiliareToggleErrors] = useState<Record<string, string>>({});

  // O recitire a listei aduce datele serverului, dar nu rescrie bifele agentului: iese din ciornă doar ce
  // este deja la fel pe server, iar o valoare trimisă rămâne pe ecran până o confirmă lista.
  const reconcileTicks = ticks.reconcile;
  const reconcilePromos = promos.reconcile;
  useEffect(() => {
    if (cells.length === 0) return;
    reconcileTicks(Object.fromEntries(cells.map((c) => [c.portalId, c.selected])), matrix.dataUpdatedAt);
    reconcilePromos(Object.fromEntries(cells.map((c) => [c.portalId, c.promoted])), matrix.dataUpdatedAt);
  }, [cells, matrix.dataUpdatedAt, ticks.state, promos.state, reconcileTicks, reconcilePromos]);

  /** „Promovat” e valabil doar cât timp „Publicat” e bifat. */
  const promotedValue = (c: PropertyPortalCell) =>
    c.promotionFlag &&
    effectivePromoted(checked[c.portalId] ?? c.selected, promotedChecked[c.portalId] ?? c.promoted);

  const loadImobiliarePromotions = useServerFn(getImobiliarePromotions);
  const loadImoradarPreference = useServerFn(getImoradarPreference);
  const imobiliareCell = cells.find((cell) => cell.portalId === "imobiliare_ro");
  const loadImobiliareMedia = useServerFn(getImobiliareMediaStatus);
  const imobiliareMedia = useQuery({
    queryKey: ["property-imobiliare-media", organizationId, propertyId],
    queryFn: () => loadImobiliareMedia({ data: { propertyId, ...(organizationId ? { organizationId } : {}) } }),
    enabled: !draft && imobiliareCell?.configured === true,
    staleTime: 30_000,
  });
  const imobiliareSelected = Boolean(imobiliareCell && (checked.imobiliare_ro ?? imobiliareCell.selected));
  const [imobiliareModeDraft, setImobiliareModeDraft] = useState<ImobiliarePublicationMode | null>(null);
  const imobiliareMode = imobiliareModeDraft ?? imobiliareCell?.imobiliareMode ?? "combined";
  const imobiliareModeChanged = imobiliareMode !== (imobiliareCell?.imobiliareConfirmedMode ?? "combined");
  const imobiliarePublished = imobiliareCell?.state === "published" && !imobiliareModeChanged;
  const promotionQueryKey = ["property-imobiliare-promotions", organizationId, propertyId] as const;
  const imobiliareView = useQuery({ queryKey: promotionQueryKey, queryFn: () => loadImobiliarePromotions({ data: { propertyId, ...(organizationId ? { organizationId } : {}) } }), enabled: !draft && imobiliareSelected && imobiliareMode !== "imoradar_only" });
  const [refreshingSlots, setRefreshingSlots] = useState(false);
  const refreshImobiliareSlots = async () => {
    setRefreshingSlots(true);
    try {
      const fresh = await loadImobiliarePromotions({ data: { propertyId, fresh: true, ...(organizationId ? { organizationId } : {}) } });
      queryClient.setQueryData(promotionQueryKey, fresh);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Sloturile nu au putut fi citite de la Imobiliare.ro.");
    } finally {
      setRefreshingSlots(false);
    }
  };
  const imoradarPreference = useQuery({ queryKey: ["imoradar-preference", propertyId, organizationId ?? null], queryFn: () => loadImoradarPreference({ data: { propertyId, ...(organizationId ? { organizationId } : {}) } }), enabled: !draft && imobiliareSelected && imobiliareMode !== "imoradar_only" });
  const [imobiliareDrafts, setImobiliareDrafts] = useState<ImobiliarePromotionChanges>({});
  useEffect(() => { setImobiliareDrafts({}); setImobiliareModeDraft(null); }, [propertyId]);
  const effectiveImobiliareDrafts: ImobiliarePromotionChanges = { ...(!imobiliarePublished ? { promote_imoradar: imoradarPreference.data?.checked === true && !imoradarPreference.data.manuallyStopped } : {}), ...imobiliareDrafts };
  const imobiliareChanges = imobiliarePromotionChanges(imobiliareView.data?.promotions ?? [], effectiveImobiliareDrafts, imobiliarePublished);
  // Even if the inventory is still loading, preserve the explicit imoradar choice.
  if (!imobiliarePublished && imoradarPreference.data) imobiliareChanges.promote_imoradar = effectiveImobiliareDrafts.promote_imoradar ?? false;
  const promotionErrors: Record<string, string> = {};
  for (const entry of journal.data ?? []) {
    if (entry.portal !== "imobiliare_ro" || !entry.operation.startsWith("promotion:")) continue;
    const id = entry.operation.split(":")[1];
    if (id && !(id in promotionErrors)) promotionErrors[id] = entry.success ? "" : entry.errorMessage ?? "Promovarea nu a fost confirmată.";
  }

  const dirty = cells.filter(
    (c) =>
      (checked[c.portalId] ?? c.selected) !== c.selected ||
      (c.promotionFlag && promotedValue(c) !== c.promoted) ||
      (c.portalId === "imobiliare_ro" && imobiliareSelected && imobiliareModeChanged),
  );
  /**
   * Portaluri bifate care trebuie sincronizate la apăsarea butonului „Publică”:
   * fie sunt publicate (→ actualizare cu datele curente), fie sunt retrase/în
   * eroare (→ republicare).
   */
  const toSync = cells.filter(
    (c) => c.availability === "available" && (checked[c.portalId] ?? c.selected),
  );
  const actionable = [...new Set([...dirty, ...toSync])];
  const selectedCount = toSync.length;
  useEffect(() => { onSelectionChange?.(selectedCount); }, [selectedCount]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Portalurile refuzate la ultima înscriere în coadă (pentru apelantul care afișează singur rezultatul). */
  const enqueueFailures = useRef<PortalApplyResult[]>([]);

  /**
   * Starea joburilor vine din baza de date (coada durabilă de pe server):
   * funcționează după reîncărcare sau de pe alt dispozitiv. Reîmprospătare la
   * 3 s doar cât există joburi active pe proprietate.
   */
  const jobsKey = ["property-publish-jobs", organizationId, propertyId] as const;
  const jobs = useQuery({
    queryKey: jobsKey,
    queryFn: () =>
      loadJobs({ data: { ...(organizationId ? { organizationId } : {}), propertyId } }),
    enabled: !draft,
    refetchInterval: (q) =>
      q.state.data?.some((j) => j.status === "queued" || j.status === "running") ? 3_000 : false,
  });
  const activePortals = useMemo(
    () =>
      new Set(
        (jobs.data ?? [])
          .filter((j) => j.status === "queued" || j.status === "running")
          .map((j) => j.portalId),
      ),
    [jobs.data],
  );

  /** Programările active (o singură programare activă per portal). */
  const loadSchedules = useServerFn(listPropertyPortalSchedules);
  const schedulesKey = ["property-portal-schedules", organizationId, propertyId] as const;
  const schedules = useQuery({
    queryKey: schedulesKey,
    queryFn: () => loadSchedules({ data: { ...(organizationId ? { organizationId } : {}), propertyId } }),
    enabled: !draft,
    refetchInterval: (q) => ((q.state.data?.length ?? 0) > 0 ? 60_000 : false),
  });
  const scheduleByPortal = useMemo(
    () => new Map((schedules.data ?? []).map((s) => [s.portalId, s])),
    [schedules.data],
  );
  const refreshSchedules = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: schedulesKey });
    void queryClient.invalidateQueries({ queryKey: jobsKey });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, organizationId, propertyId]);

  /** Joburi văzute active în această pagină: la finalizare, mesaj pe portal. */
  const watchedJobs = useRef(new Set<string>());
  const dropSentPromos = promos.dropSent;
  // Doar prezentare: bifa de succes pe cardul portalului, la o publicare reușită.
  const publishedNow = useSuccessMarks();
  const markPublished = publishedNow.mark;
  useEffect(() => {
    let finished = false;
    for (const job of jobs.data ?? []) {
      const active = job.status === "queued" || job.status === "running";
      if (active) {
        watchedJobs.current.add(job.id);
        continue;
      }
      if (!watchedJobs.current.has(job.id)) continue;
      watchedJobs.current.delete(job.id);
      finished = true;
      if (job.portalId === "imobiliare_ro") setImobiliareDrafts({});
      const name = cells.find((c) => c.portalId === job.portalId)?.portalName ?? job.portalId;
      // Bifa trimisă direct: la refuz revine la starea dinainte, cu mesajul exact al portalului dedesubt.
      const before = promoToggles.current.get(job.portalId);
      if (before !== undefined) {
        promoToggles.current.delete(job.portalId);
        const failure = promotionToggleFailure(job, name);
        if (failure) {
          dropSentPromos([job.portalId]);
          setPromoErrors((prev) => ({ ...prev, [job.portalId]: failure }));
        }
      }
      if (job.portalId === "imobiliare_ro" && imobiliareToggle.current) {
        const id = imobiliareToggle.current;
        imobiliareToggle.current = null;
        setImobiliareSendingId(null);
        if (!job.ok) setImobiliareToggleErrors((prev) => ({ ...prev, [id]: promotionToggleFailure(job, name) ?? "" }));
      }
      if (publishJobCelebrates(job)) markPublished(job.portalId);
      // BF2: un job înlocuit de o alegere mai nouă nu este un rezultat de anunțat.
      if (job.action === "cancelled") continue;
      if (job.ok && job.message?.includes("Avertisment:")) toast.warning(job.message);
      else if (job.ok) toast.success(`${name}: ${job.action === "withdrawn" ? "retras" : job.action === "updated" ? "actualizat" : "publicat"}`);
      else toast.error(job.message ? `${name}: ${job.message}` : `${name}: publicarea a eșuat.`);
    }
    if (finished) {
      void queryClient.invalidateQueries({ queryKey: ["property-imobiliare-media", organizationId, propertyId] });
      void queryClient.invalidateQueries({ queryKey: ["property-imobiliare-promotions", organizationId, propertyId] });
      // După publicare/republicare, promovările HomeZZ se citesc imediat.
      void queryClient.invalidateQueries({ queryKey: ["homezz-promotions", organizationId, propertyId] });
      void queryClient.invalidateQueries({ queryKey: ["imoradar-preference", propertyId, organizationId ?? null] });
      void queryClient.invalidateQueries({
        queryKey: ["property-portals-selection", organizationId, propertyId],
      });
      void queryClient.invalidateQueries({ queryKey: ["property-portals-matrix"] });
      void queryClient.invalidateQueries({ queryKey: ["my-portal-slot"] });
      void queryClient.invalidateQueries({
        queryKey: ["property-portal-journal", organizationId, propertyId],
      });
    }
  }, [jobs.data, cells, queryClient, organizationId, propertyId, dropSentPromos]);

  // Operațiunea unui portal trimis s-a încheiat: lista se recitește, iar abia citirea nouă înlocuiește bifa trimisă.
  const releaseTicks = ticks.release;
  const releasePromos = promos.release;
  useEffect(() => {
    const idleTicks = idleSentTicks(ticks.state, jobs.dataUpdatedAt, activePortals);
    const idlePromos = idleSentTicks(promos.state, jobs.dataUpdatedAt, activePortals);
    if (idleTicks.length === 0 && idlePromos.length === 0) return;
    const now = Date.now();
    releaseTicks(idleTicks, now);
    releasePromos(idlePromos, now);
    void queryClient.invalidateQueries({ queryKey: ["property-portals-selection", organizationId, propertyId] });
  }, [jobs.dataUpdatedAt, activePortals, ticks.state, promos.state, releaseTicks, releasePromos, queryClient, organizationId, propertyId]);

  /**
   * Înscrie câte un job pe server pentru fiecare portal și revine imediat.
   * Portalurile cu job activ nu primesc dublură: serverul retrimite anunțul după jobul curent.
   */
  const enqueuePortals = useCallback(
    async (targets: PropertyPortalCell[]): Promise<number> => {
      const selections = targets
        // Portalurile programate nu se publică acum (doar prin „Publică acum”).
        // Portalurile cu job activ pleacă și ele: serverul nu creează dubluri, ci retrimite după jobul curent.
        .filter((c) => c.availability === "available" && !scheduleByPortal.has(c.portalId))
        .map((c) => ({
          portalId: c.portalId,
          enabled: checked[c.portalId] ?? c.selected,
          ...(c.promotionFlag ? { promoted: promotedValue(c) } : {}),
          ...(c.portalId === "imobiliare_ro" && (checked[c.portalId] ?? c.selected) ? { imobiliareMode, imobiliarePromotions: imobiliareMode === "imoradar_only" ? {} : imobiliareChanges } : {}),
        }));
      if (selections.length === 0) return 0;
      const out = await enqueueFn({
        data: {
          ...(organizationId ? { organizationId } : {}),
          propertyId,
          selections,
          syncExisting: true,
        },
      });
      // Portalurile acceptate ies din ciornă și rămân afișate până le confirmă lista; cele refuzate rămân în ciornă.
      const accepted = new Set(out.results.filter((r) => r.queued).map((r) => r.portalId));
      const sent = selections.filter((selection) => accepted.has(selection.portalId));
      const now = Date.now();
      ticks.accept(Object.fromEntries(sent.map((selection) => [selection.portalId, selection.enabled])), now);
      promos.accept(Object.fromEntries(sent.flatMap((selection) => ("promoted" in selection && selection.promoted !== undefined ? [[selection.portalId, selection.promoted === true]] : []))), now);
      enqueueFailures.current = out.results.filter((r) => !r.queued).map((r) => ({ portalId: r.portalId, portalName: r.portalName, ok: false, message: r.message }));
      // Formularul de proprietate nouă afișează singur portalurile refuzate.
      if (!draft) for (const message of new Set(out.results.filter((r) => !r.queued && r.message).map((r) => r.message as string))) toast.error(message);
      // BF2: alegerea e salvată, dar pornește după operațiunea aflată în lucru.
      if (!draft) for (const message of new Set(out.results.filter((r) => r.queued && r.message).map((r) => r.message as string))) toast.info(message);
      void queryClient.invalidateQueries({ queryKey: jobsKey });
      return out.results.filter((r) => r.queued).length;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [checked, promotedChecked, imobiliareChanges, imobiliareMode, propertyId, organizationId, enqueueFn, queryClient, scheduleByPortal, draft, ticks.accept, promos.accept],
  );

  /** „Promovat” pe un anunț deja publicat: se aplică sau se retrage imediat, cu o singură cerere și fără confirmare. */
  const togglePromotedNow = async (cell: PropertyPortalCell, next: boolean) => {
    const before = promotedValue(cell) === true;
    // Valoarea trimisă rămâne pe ecran până la rezultatul portalului; `Infinity` = cererea e încă pe drum.
    promos.accept({ [cell.portalId]: next }, Number.POSITIVE_INFINITY);
    setPromoErrors((prev) => ({ ...prev, [cell.portalId]: "" }));
    setPromoSending((prev) => ({ ...prev, [cell.portalId]: true }));
    promoToggles.current.set(cell.portalId, before);
    const sent = await sendPromotionToggle(enqueueFn, {
      organizationId, propertyId, portalName: cell.portalName,
      selection: { portalId: cell.portalId, enabled: true, promotionToggle: true, promoted: next },
    });
    if (!sent.queued) {
      promoToggles.current.delete(cell.portalId);
      // Refuz: bifa revine la starea dinainte, cu mesajul dedesubt.
      promos.dropSent([cell.portalId]);
      setPromoErrors((prev) => ({ ...prev, [cell.portalId]: sent.message }));
    } else {
      promos.accept({ [cell.portalId]: next }, Date.now());
      void queryClient.invalidateQueries({ queryKey: jobsKey });
    }
    setPromoSending((prev) => ({ ...prev, [cell.portalId]: false }));
  };

  /** Promovare Imobiliare.ro bifată sau debifată pe un anunț deja publicat: pleacă imediat doar această diferență. */
  const toggleImobiliarePromotionNow = async (id: string, next: boolean) => {
    setImobiliareToggleErrors((prev) => ({ ...prev, [id]: "" }));
    setImobiliareSendingId(id);
    imobiliareToggle.current = id;
    const sent = await sendPromotionToggle(enqueueFn, {
      organizationId, propertyId, portalName: "Imobiliare.ro",
      selection: { portalId: "imobiliare_ro", enabled: true, promotionToggle: true, imobiliareMode, imobiliarePromotions: { [id]: next } },
    });
    if (!sent.queued) {
      imobiliareToggle.current = null;
      setImobiliareSendingId(null);
      setImobiliareDrafts((draft) => Object.fromEntries(Object.entries(draft).filter(([key]) => key !== id)));
      setImobiliareToggleErrors((prev) => ({ ...prev, [id]: sent.message }));
    } else void queryClient.invalidateQueries({ queryKey: jobsKey });
  };

  const applyPending = useCallback(async () => {
    const portalsActionable = canManage && actionable.length > 0;
    if (!portalsActionable && !collabDirty && !fbDirty && !siteDirty) return null;

    const results: PortalApplyResult[] = [];

    if (siteDirty) {
      try {
        await saveSite({ data: { ...(organizationId ? { organizationId } : {}), propertyId, enabled: siteValue } });
        extras.accept({ site: siteValue }, Date.now(), true);
        results.push({ portalId: AGENCY_SITE_PORTAL_KEY, portalName: siteLabel, ok: true, message: `${siteLabel}: ${agencySiteStatusLabel(siteValue).toLowerCase()}` });
      } catch (e) {
        results.push({ portalId: AGENCY_SITE_PORTAL_KEY, portalName: siteLabel, ok: false, message: e instanceof Error ? e.message : `${siteLabel}: salvarea a eșuat.` });
      }
      void queryClient.invalidateQueries({ queryKey: ["property-agency-site"] });
    }

    if (fbDirty && canEditFacebookCatalog) {
      try {
        await saveFb({
          data: { ...(organizationId ? { organizationId } : {}), propertyId, enabled: fbValue },
        });
        extras.accept({ fb: fbValue }, Date.now(), true);
        results.push({
          portalId: "facebook_catalog",
          portalName: "Catalog Facebook",
          ok: true,
          message: fbValue ? "Catalog Facebook: activat" : "Catalog Facebook: dezactivat",
        });
      } catch (e) {
        results.push({
          portalId: "facebook_catalog",
          portalName: "Catalog Facebook",
          ok: false,
          message: e instanceof Error ? e.message : "Catalog Facebook: salvarea a eșuat.",
        });
      }
      void queryClient.invalidateQueries({ queryKey: ["property-facebook-catalog"] });
      void queryClient.invalidateQueries({ queryKey: ["property-promotion"] });
      void queryClient.invalidateQueries({ queryKey: ["facebook-catalog-overview"] });
    }

    // Colaborarea se salvează separat de portaluri: o eroare aici nu blochează
    // publicarea pe portaluri, exact ca între portaluri.
    if (collabDirty) {
      const percent = collabPercent.trim() === "" ? null : Number(collabPercent);
      if (
        collabValue &&
        (Number.isNaN(percent) ||
          (percent === null &&
            (collabRow?.defaultCommissionPercent === null ||
              collabRow?.defaultCommissionPercent === undefined)))
      ) {
        throw new Error("Completează comisionul oferit pentru Colaborare Habitoo.");
      }
      try {
        const saved = await saveCollab({
          data: {
            propertyId,
            enabled: collabValue,
            commissionPercent: collabValue ? percent : null,
            terms: collabValue ? collabTerms.trim() || null : null,
          },
        });
        // CD1: serverul refuză pornirea când oferta este duplicatul alteia deja aflate în Colaborare.
        if (!saved.ok) throw new Error(saved.message);
        extras.accept({ collab: collabValue, collabPercent, collabTerms }, Date.now(), true);
        results.push({
          portalId: "habitoo_collaboration",
          portalName: "Colaborare Habitoo",
          ok: true,
          message: collabValue
            ? "Colaborare Habitoo: ofertă activă"
            : "Colaborare Habitoo: ofertă retrasă",
        });
      } catch (e) {
        results.push({
          portalId: "habitoo_collaboration",
          portalName: "Colaborare Habitoo",
          ok: false,
          message: e instanceof Error ? e.message : "Colaborare Habitoo: salvarea a eșuat.",
        });
      }
      void queryClient.invalidateQueries({ queryKey: ["property-collaboration", propertyId] });
      void queryClient.invalidateQueries({ queryKey: ["collaboration-offers"] });
    }

    // Portalurile NU se execută aici: se înscriu joburi pe server (rapid).
    let portalsQueued = 0;
    enqueueFailures.current = [];
    if (portalsActionable) portalsQueued = await enqueuePortals(actionable);

    return { results, portalsQueued, failed: enqueueFailures.current };
  }, [
    canManage,
    actionable,
    enqueuePortals,
    collabDirty,
    collabValue,
    collabPercent,
    collabTerms,
    collabRow?.defaultCommissionPercent,
    fbDirty,
    fbValue,
    siteDirty,
    siteValue,
    siteLabel,
    saveSite,
    canEditFacebookCatalog,
    saveFb,
    organizationId,
    propertyId,
    saveCollab,
    queryClient,
    extras.accept,
  ]);

  const selectedKey = toSync.map((c) => c.portalId).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useImperativeHandle(ref, () => ({ applyPending, selectedPortals: () => toSync.map((c) => ({ portalId: c.portalId, portalName: c.portalName })) }), [applyPending, selectedKey]);

  if (matrix.isLoading || collab.isLoading)
    return <InlineLoading label="Se încarcă publicarea pe portaluri…" />;
  if (matrix.isError) return <QueryError error={matrix.error} onRetry={() => matrix.refetch()} />;
  // Nicio secțiune când agenției nu i-a fost activat niciun portal și nu participă la colaborare.
  // Catalogul Facebook e mereu disponibil, deci secțiunea apare mereu.

  const activeCount =
    cells.filter((c) => c.state === "published" || c.state === "in_feed").length +
    (collabVisible && collabRow?.enabled ? 1 : 0) +
    (fb.data?.enabled ? 1 : 0) +
    (siteVisible && site.data?.enabled ? 1 : 0);
  const totalRows = cells.length + (collabVisible ? 1 : 0) + 1 + (siteVisible ? 1 : 0);
  const pendingCount =
    (canManage ? actionable.length : 0) + (collabDirty ? 1 : 0) + (fbDirty ? 1 : 0) + (siteDirty ? 1 : 0);

  const lastSync = cells
    .map((cell) => cell.lastSyncAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const latestOperationByPortal = new Map<string, NonNullable<typeof journal.data>[number]>();
  for (const item of journal.data ?? []) {
    if (!latestOperationByPortal.has(item.portal)) {
      latestOperationByPortal.set(item.portal, item);
    }
  }

  return (
    <div className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-6", showPortalJournal && "min-[1100px]:grid-cols-[minmax(0,1fr)_340px]")}>
      <div className="min-w-0 space-y-6">
        <section aria-labelledby="portal-publication-title">
          <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="portal-publication-title" className="text-base font-bold">
                Unde este publicat
              </h2>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {activeCount} din {totalRows} portaluri
                {lastSync ? ` · ultima sincronizare ${syncAgo(lastSync)}` : ""}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 max-sm:w-full max-sm:items-stretch">
              {isSuperadmin ? <OferaPreviewButton propertyId={propertyId} /> : null}
              {isSuperadmin ? <ZupPreviewButton propertyId={propertyId} /> : null}
              {isSuperadmin ? <HomezzPreviewButton organizationId={organizationId} propertyId={propertyId} /> : null}
              {isSuperadmin ? <VrexaPreviewButton organizationId={organizationId} propertyId={propertyId} /> : null}
              {pendingCount > 0 ? (
                <span className="text-xs text-muted-foreground">
                  {pendingCount} {pendingCount === 1 ? "modificare" : "modificări"} de aplicat
                </span>
              ) : null}
              {onPublish ? (
                <>
                  <Button
                    onClick={onPublish}
                    disabled={!editing || publishPending}
                    data-tour="publishing-publish"
                    title={editing ? undefined : "Apasă Editează pentru a publica."}
                    className="max-sm:w-full"
                  >
                    {publishPending ? "Se publică…" : "Publică"}
                  </Button>
                  {!editing ? (
                    <span className="text-xs text-muted-foreground sm:hidden">
                      Apasă Editează pentru a publica.
                    </span>
                  ) : null}
                </>
              ) : null}
            </div>
          </header>

          {contactBlock ? (
            <ContactBlockNotice
              message={contactBlock}
              isAdmin={sessionUser?.isAdmin === true}
              className="mb-3 rounded-[12px] border border-destructive/40 bg-danger-tint p-3 text-sm"
            />
          ) : null}
          <PortalSearchField {...portalSearch.field} className="mb-3" />
          <ul data-tour="publishing-portals" className="grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:text-xs [&_button:not([role=checkbox]):not([role=radio])]:h-auto [&_button:not([role=checkbox]):not([role=radio])]:min-h-7 [&_button:not([role=checkbox]):not([role=radio])]:px-2 [&_button:not([role=checkbox]):not([role=radio])]:py-1 [&_input]:h-8">
            <li className={cn("min-w-0", (draft || !extraShown("facebook_catalog", "Catalog Facebook")) && "hidden")}>
              <Card className={cn("relative min-h-14 min-w-0 gap-3 rounded-[14px] border-border bg-card p-3 text-sm", fbValue && "border-gold ring-1 ring-gold/40", fbState.key === "excluded" && "bg-warning/10")}>
                <label htmlFor="portal-facebook-catalog" aria-label="Catalog Facebook" className={cn("absolute inset-0 z-0", editing && canManage && canEditFacebookCatalog && !fb.isLoading ? "cursor-pointer" : "cursor-default")} />
                <div className="relative z-10 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 pointer-events-none">
                  <div className="flex min-w-0 items-start gap-3">
                    <PortalLogo portalId="facebook_catalog" name="Catalog Facebook" fallback="FB" size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[15px] font-semibold leading-5">Catalog Facebook</p>
                      <StatusPill
                        state={fbState.key === "in_catalog" ? "published" : fbState.key === "excluded" ? "pending" : "inactive"}
                        dot
                      >
                        {fbState.label}
                      </StatusPill>
                    </div>
                  </div>
                  <Checkbox
                    id="portal-facebook-catalog"
                    checked={fbValue}
                    disabled={!editing || !canManage || !canEditFacebookCatalog || fb.isLoading}
                    aria-label="Catalog Facebook"
                    className="pointer-events-auto mt-0.5 size-6 rounded-full disabled:opacity-40 [&_svg]:size-4"
                    onCheckedChange={(next) => extras.set("fb", next === true)}
                  />
                </div>
                <div className="relative z-10 mt-3 min-w-0 pointer-events-none">
                    <p className="text-xs text-muted-foreground">
                      {!canEditFacebookCatalog
                        ? "Doar managerul agenției poate adăuga anunțuri în Catalog Facebook."
                        : fbDirty
                          ? "Se aplică la următoarea apăsare pe „Publică”."
                        : fbState.key === "in_catalog"
                          ? "Apare în feedul citit de Meta."
                          : fbState.key === "excluded"
                            ? "Nu apare în feed până nu completezi datele lipsă."
                            : "Nu intră în Catalogul Facebook."}
                    </p>
                    {fbValue && fbState.reason ? (
                      <p className="mt-1 text-xs">
                        {FACEBOOK_LISTING_FIX[fbState.reason].hint}{" "}
                        <Button
                          type="button"
                          variant="link"
                          size="compact"
                          className="pointer-events-auto h-auto p-0 font-semibold"
                          onClick={() =>
                            fbState.reason && FACEBOOK_LISTING_FIX[fbState.reason].target === "media"
                              ? onOpenMedia?.()
                              : onCompleteMissing?.()
                          }
                        >
                          Completează
                        </Button>
                      </p>
                    ) : null}
                </div>
              </Card>
            </li>
            {siteVisible ? (
              <li className={cn("min-w-0", !extraShown("agency_site", siteLabel) && "hidden")}>
                <Card className={cn("relative min-h-14 min-w-0 gap-3 rounded-[14px] border-border bg-card p-3 text-sm", siteValue && "border-gold ring-1 ring-gold/40")}>
                  <label htmlFor="portal-agency-site" aria-label={siteLabel} className={cn("absolute inset-0 z-0", editing ? "cursor-pointer" : "cursor-default")} />
                  <div className="relative z-10 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 pointer-events-none">
                    <div className="flex min-w-0 items-start gap-3">
                      <PortalLogo portalId={AGENCY_SITE_PORTAL_KEY} name={siteLabel} fallback="WEB" size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-[15px] font-semibold leading-5">{siteLabel}</p>
                        <StatusPill state={site.data?.enabled ? "published" : "inactive"} dot>
                          {agencySiteStatusLabel(site.data?.enabled === true)}
                        </StatusPill>
                      </div>
                    </div>
                    <Checkbox
                      id="portal-agency-site"
                      checked={siteValue}
                      disabled={!editing || site.isLoading}
                      aria-label={siteLabel}
                      className="pointer-events-auto mt-0.5 size-6 rounded-full disabled:opacity-40 [&_svg]:size-4"
                      onCheckedChange={(next) => extras.set("site", next === true)}
                    />
                  </div>
                  <p className="relative z-10 mt-3 text-xs text-muted-foreground pointer-events-none">
                    {siteDirty
                      ? "Se aplică la următoarea apăsare pe „Publică”."
                      : site.data?.enabled
                        ? "Apare în feedul citit de site-ul agenției."
                        : "Nu apare pe site-ul agenției."}
                  </p>
                </Card>
              </li>
            ) : null}
            {collabVisible ? (
              <li className={cn("min-w-0", !extraShown("collaboration", "Colaborare Habitoo") && "hidden")}>
                <PropertyCollaborationGate locked={collabLocked}>
                <Card
                  className={cn(
                    "relative min-h-14 min-w-0 gap-3 rounded-[14px] border-border bg-card p-3 text-sm",
                    collabValue && "border-gold ring-1 ring-gold/40",
                    collabValue &&
                      collabPercent.trim() === "" &&
                      (collabRow?.defaultCommissionPercent === null ||
                        collabRow?.defaultCommissionPercent === undefined) &&
                      "bg-warning/10",
                  )}
                >
                  <label htmlFor="portal-habitoo-collaboration" aria-label="Colaborare Habitoo" className={cn("absolute inset-0 z-0", editing && canManage ? "cursor-pointer" : "cursor-default")} />
                  <div className="relative z-10 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 pointer-events-none">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-control border border-border bg-surface">
                        <BrandLogo markOnly className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-[15px] font-semibold leading-5">Colaborare Habitoo</p>
                        <StatusPill state={collabValue ? "published" : "inactive"} dot>
                          {collabValue ? "Activ" : "Inactiv"}
                        </StatusPill>
                      </div>
                    </div>
                    <Checkbox
                      id="portal-habitoo-collaboration"
                      checked={collabValue}
                      disabled={!editing || !canManage}
                      aria-label="Colaborare Habitoo"
                      className="pointer-events-auto mt-0.5 size-6 rounded-full disabled:opacity-40 [&_svg]:size-4"
                      onCheckedChange={(next) => extras.set("collab", next === true)}
                    />
                  </div>
                  <div className="relative z-10 mt-3 pointer-events-none">
                      <p className="text-xs text-muted-foreground" data-collab-note>
                        {collabValue && collabRow?.representative ? (
                          <CollaborationRepresentativeNote representative={collabRow.representative} enabled={collabRow.enabled} />
                        ) : !collabRow?.offerable && collabValue
                          ? "Oferta ajunge la celelalte agenții doar când proprietatea este activă."
                          : collabValue
                            ? collabRow?.enabled
                              ? "Vizibilă altor agenții Habitoo, fără datele proprietarului."
                              : "Selectat — se trimite la următoarea apăsare pe „Publică”."
                            : collabRow?.enabled
                              ? "Se retrage din rețeaua de colaborare la următoarea publicare."
                              : "Neselectat."}
                      </p>
                  </div>
                  {collabValue ? (<>
                    <button
                      type="button"
                      aria-expanded={collabDetailsExpanded}
                      aria-controls="collab-details"
                      onClick={() => setCollabDetailsOpen((v) => !v)}
                      className="relative z-10 mt-3 flex w-full items-center justify-between gap-2 pointer-events-auto rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        Detalii colaborare
                        {collabDetailsExpanded ? null : collabSummary ? (
                          <span className="truncate font-normal">{collabSummary}</span>
                        ) : null}
                      </span>
                      <ChevronDown
                        className={cn(
                          "size-4 shrink-0 transition-transform duration-200",
                          collabDetailsExpanded && "rotate-180",
                        )}
                      />
                    </button>
                    <div
                      id="collab-details"
                      className={cn(
                        "relative z-10 grid transition-all duration-200 ease-out",
                        collabDetailsExpanded
                          ? "mt-3 grid-rows-[1fr] opacity-100 pointer-events-auto"
                          : "grid-rows-[0fr] opacity-0 pointer-events-none",
                      )}
                    >
                      <div className="min-h-0 min-w-0 overflow-hidden">
                        <div className="min-w-0 space-y-3">
                          <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="collab-percent" className="text-xs">
                          Comision oferit (%)
                        </Label>
                        <Input
                          id="collab-percent"
                          inputMode="decimal"
                          disabled={!editing || !canManage}
                          placeholder={
                            collabRow?.defaultCommissionPercent !== null &&
                            collabRow?.defaultCommissionPercent !== undefined
                              ? `Standard agenție: ${collabRow.defaultCommissionPercent}%`
                              : "Ex. 1.5"
                          }
                          value={collabPercent}
                          onChange={(e) => extras.set("collabPercent", e.target.value)}
                        />
                        {collabPercent.trim() === "" &&
                        collabRow?.defaultCommissionPercent !== null &&
                        collabRow?.defaultCommissionPercent !== undefined ? (
                          <p className="text-xs text-muted-foreground">
                            Lasă gol pentru comisionul standard.
                          </p>
                        ) : collabPercent.trim() === "" ? (
                          <p className="text-xs text-warning-foreground">
                            Obligatoriu cât timp colaborarea este activă. Setează un standard în{" "}
                            <Link
                              to="/app/settings"
                              search={{ tab: "agency" }}
                              className="font-semibold underline"
                            >
                              Setări → Agenție
                            </Link>
                            .
                          </p>
                        ) : null}
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="collab-terms" className="text-xs">
                          Condiții (opțional)
                        </Label>
                        <Textarea
                          id="collab-terms"
                          rows={2}
                          disabled={!editing || !canManage}
                          placeholder="Ex. vizionări doar cu agentul proprietății"
                          value={collabTerms}
                          onChange={(e) => extras.set("collabTerms", e.target.value)}
                        />
                       </div>
                       </div>
                     </div>
                   </div>
                   </>) : null}
                </Card>
                </PropertyCollaborationGate>
              </li>
            ) : null}

            {portalSearch.visible.map(index => {
              const rawCell = cells[index];
              if (!rawCell) return null;
              const value = checked[rawCell.portalId] ?? rawCell.selected;
              const busy = activePortals.has(rawCell.portalId);
              // Starea cardului și regulile bifei sunt comune cu aplicația de telefon (portal-tick.ts).
              const { cell, hideDeselectedError, unconfirmed, problem, houseraPending, feedNotPicked, stateView } = portalCardState({
                cell: rawCell,
                value,
                busy,
                latestFailed: latestOperationByPortal.get(rawCell.portalId)?.success === false,
                vumsiView,
              });
              const slot = slotQueries[index]?.data;
              const noSlots = portalNoSlots({ portalId: cell.portalId, value, selected: cell.selected, slot });
              const publishSoon = !portalCanPublish(cell.portalId);
              const missingReqs = requirementByPortal.get(cell.portalId)?.missing ?? [];
              // Portalul cu câmpuri lipsă nu poate fi BIFAT; debifarea rămâne
              // mereu posibilă (anunțurile publicate nu se blochează la retragere).
              const disabled =
                portalTickLock({
                  portalId: cell.portalId,
                  availability: cell.availability,
                  configured: cell.configured,
                  selected: cell.selected,
                  value,
                  editing: editing === true,
                  canManage,
                  slot,
                  busy,
                  missing: missingReqs.length,
                  scheduled: scheduleByPortal.has(cell.portalId),
                  contactBlocked: Boolean(contactBlock),
                }) !== null;
              const latestOperation = latestOperationByPortal.get(cell.portalId);
              const latestOperationFailed = !hideDeselectedError && latestOperation?.success === false;
              const failureDetail = !hideDeselectedError && cell.state !== "needs_packet"
                ? portalFailureDetail({ message: cell.lastError, occurredAt: cell.lastErrorAt, operation: cell.errorOperation, ...(latestOperation ? { latest: latestOperation } : {}) })
                : null;
              const detail = cell.apiPublication ? cell.apiPublication.status === "rejected" ? cell.apiPublication.reasons.map(r => r.message).join(" · ") || "Anunțul a fost respins." : publicationLabels[cell.apiPublication.status] : publishSoon
                ? "În curând"
                : busy
                ? "Se sincronizează…"
                : portalWithdrawPending({ selected: cell.selected, value, state: cell.state })
                ? PORTAL_WITHDRAW_ON_PUBLISH
                : latestOperationFailed && cell.state !== "needs_packet" && !unconfirmed
                  ? "Eroare la ultima publicare"
                  : feedNotPicked
                  ? feedNotPickedSentence(cell.portalName, feedNotPicked.lastAt)
                  : cell.portalId === "imobiliare_ro" && cell.imobiliareConfirmedMode === "imoradar_only" && cell.selected
                    ? "Trimis pe imoradar24"
                    : cell.portalId === "vumsi" && cell.selected && vumsiView
                      ? vumsiView.pill === "error"
                        ? vumsiView.reason ?? cell.lastError ?? "Anunțul a fost respins de Vumsi."
                        : vumsiView.status === 1
                          ? "Anunțul a ajuns la Vumsi și așteaptă moderarea."
                          : stateSentence({ ...cell, state: vumsiView.pill === "published" ? "published" : cell.state === "syncing" ? "withdrawn" : cell.state }, value)
                      : houseraPending
                        ? cell.houseraDraftReason ? HOUSERA_DRAFT_SENTENCES[cell.houseraDraftReason] : HOUSERA_PENDING_SENTENCE
                        : vrexaPendingView(cell.portalId, cell.state)
                        ? VREXA_PENDING_SENTENCE
                        : stateSentence(cell, value);

              return (
                <li key={cell.portalId} className="min-w-0">
                  <Card aria-busy={busy} data-tour={`portal-card-${cell.portalId}`} className={cn("relative min-h-14 min-w-0 gap-3 rounded-[14px] border-border bg-card p-3 text-sm", value && "border-gold ring-1 ring-gold/40", !cell.configured && "opacity-55", busy && "opacity-70")}>
                    {cell.configured ? <label htmlFor={`portal-${cell.portalId}`} aria-label={cell.portalName} className={cn("absolute inset-0 z-0", !disabled ? "cursor-pointer" : "cursor-default")} /> : null}
                    <div className="relative z-10 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 pointer-events-none">
                      <div className="flex min-w-0 items-start gap-3">
                        <PortalLogoStack portalId={cell.portalId} name={cell.portalName} size={32} />
                        <div className="min-w-0">
                          <p className="break-words text-[15px] font-semibold leading-5">{cell.portalName}</p>
                          <span className="inline-flex items-center gap-1.5">
                            <StatusPill state={stateView.pill} dot>{stateView.label}</StatusPill>
                            {publishedNow.has(cell.portalId) ? <SuccessCheck className="size-4 text-success" /> : null}
                          </span>
                        </div>
                      </div>
                      {cell.configured ? <Checkbox
                        id={`portal-${cell.portalId}`}
                        checked={value}
                        disabled={disabled}
                        aria-label={cell.portalName}
                        className="pointer-events-auto mt-0.5 size-6 rounded-full disabled:opacity-40 [&_svg]:size-4"
                        onCheckedChange={(next) => {
                          if (next === true && cell.availability === "available" && !cell.configured) {
                            toast.error(`${cell.portalName} nu este configurat. Configurează portalul în Setări.`);
                          }
                          ticks.set(cell.portalId, next === true);
                          if (next !== true) promos.set(cell.portalId, false);
                        }}
                      /> : null}
                    </div>
                    <div className="relative z-10 mt-3 min-w-0 pointer-events-none">
                      {!cell.configured ? <p className="text-xs text-muted-foreground">Agenția nu l-a conectat încă</p> : null}
                        {!failureDetail ? <p
                          className={cn(
                            "mt-1 text-xs",
                            problem ? "text-destructive" : "text-muted-foreground",
                          )}
                        >
                          {detail}
                        </p> : <PortalFailureDetails detail={failureDetail} />}
                        {cell.mediaWarning && !problem && !latestOperationFailed ? (
                          <p className="mt-1 break-words text-xs font-medium text-warning-foreground">{cell.mediaWarning}</p>
                        ) : null}
                        {cell.portalId === "housera" && cell.houseraComplexName ? <p className="mt-1 break-words text-xs text-muted-foreground">{houseraUnitLinkedLabel(cell.houseraComplexName)}</p> : null}
                        {cell.portalId === "storia" && cell.storiaValidTo && !cell.storiaExpiredDeselected ? <p className="mt-1 text-xs text-muted-foreground">Expiră pe {formatDateTime(cell.storiaValidTo)}</p> : null}
                        {cell.portalId === "storia" ? <StoriaCloneRows propertyId={propertyId} agencyStatus={stateView.label} agencyUrl={cell.publicUrl ?? null} /> : null}
                        {cell.portalId === "storia" && cell.storiaPartiallyExpired ? <p role="status" className="mt-1 text-xs font-medium text-warning-foreground">O tranzacție a expirat pe Storia. Oferta rămâne bifată până expiră toate anunțurile.</p> : null}
                        {cell.portalId === "imo24" && !cell.lastError && latestOperation?.success === true && latestOperation.errorMessage ? <p className="mt-2 break-words text-xs text-muted-foreground">{latestOperation.errorMessage}</p> : null}
                        {cell.portalId === "imobiliare_ro" && cell.configured && !hideDeselectedError ? (
                          <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                            <p>{imobiliareMedia.data ? `${imobiliareMedia.data.sent ?? "?"}/${imobiliareMedia.data.total} poze trimise` : imobiliareMedia.isError ? "Numărul pozelor nu a putut fi verificat." : "Se verifică pozele…"}</p>
                            {imobiliareMedia.data?.reasons.map(reason => <p key={reason} className="break-words text-warning-foreground">{reason}</p>)}
                          </div>
                        ) : null}
                        {cell.portalId === "olx_direct" && (cell.state === "needs_packet" || cell.state === "syncing") ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="pointer-events-auto mt-2"
                            disabled={olxRechecking}
                            onClick={() => void recheckOlx()}
                          >
                            {olxRechecking ? "Se verifică…" : "Verifică din nou"}
                          </Button>
                        ) : null}
                        {contactBlock && value && FEED_PORTALS_REQUIRING_AGENT_PHONE.has(cell.portalId) ? (
                          <p className="mt-1 text-xs font-semibold text-destructive">
                            {FEED_EXCLUDED_NO_PHONE}
                          </p>
                        ) : null}
                        {portalSlotLine(slot) ? (
                          <p className="mt-2 text-xs text-muted-foreground">{portalSlotLine(slot)}</p>
                        ) : null}
                        {noSlots ? <p className="mt-1 text-xs font-medium text-warning-foreground">{portalNoSlotsMessage(slot)}</p> : null}
                        <AutoWithdrawLine
                          view={autoWithdrawals.data?.find((w) => w.portalId === cell.portalId)}
                        />
                        {cell.portalId === "homezz" && homezzStats.data?.line ? (
                          <p className="mt-1 text-xs text-muted-foreground" data-homezz-stats>{homezzStats.data.line}</p>
                        ) : null}
                        {cell.portalId === "homezz" && cell.listingStatus === "published" ? (
                          <HomezzPromotionsPanel organizationId={organizationId} propertyId={propertyId} />
                        ) : null}
                        {cell.portalId === "storia" ? (
                          <StoriaAutoRenewControl propertyId={propertyId} organizationId={organizationId} canManage={editing === true && canManage}
                            visible={value === true || storiaAutoRenewVisible({ selected: cell.selected, listingStatus: cell.listingStatus, externalId: cell.externalId })} />
                        ) : null}
                      <div className="relative z-10 mt-3 flex min-w-0 flex-wrap items-center gap-2 [&>*]:pointer-events-auto">
                        {(cell.portalId === "imobiliare_ro" || cell.portalId === "romimo" || cell.portalId === "imo24" || cell.portalId === "homezz") &&
                        cell.offerLinks.length > 0 &&
                        !cell.publicWarning ? (
                          cell.offerLinks.map((link) => (
                            <Button key={link.url} variant="link" size="compact" asChild>
                              <a href={link.url} target="_blank" rel="noopener noreferrer">
                                Vezi anunțul
                                {link.label
                                  ? ` (${link.label})`
                                  : cell.offerLinks.length > 1
                                    ? link.transaction === "rent"
                                      ? " (închiriere)"
                                      : " (vânzare)"
                                    : ""}{" "}
                                <ExternalLink aria-hidden />
                              </a>
                            </Button>
                          ))
                        ) : cell.portalId === "storia" && (cell.publicUrl || (cell.olxLinks?.length ?? 0) > 0) ? (
                          <>
                            {cell.publicUrl ? (
                              <Button variant="link" size="compact" asChild>
                                <a href={cell.publicUrl} target="_blank" rel="noopener noreferrer">
                                  Vezi pe Storia <ExternalLink aria-hidden />
                                </a>
                              </Button>
                            ) : null}
                            {(cell.olxLinks ?? []).map((link) => (
                              <Button key={link.url} variant="link" size="compact" asChild>
                                <a href={link.url} target="_blank" rel="noopener noreferrer">
                                  Vezi pe OLX
                                  {(cell.olxLinks?.length ?? 0) > 1
                                    ? link.transaction === "rent"
                                      ? " (închiriere)"
                                      : " (vânzare)"
                                    : ""}{" "}
                                  <ExternalLink aria-hidden />
                                </a>
                              </Button>
                            ))}
                          </>
                        ) : cell.publicUrl && !cell.publicWarning && cell.portalId !== "imobiliare_ro" ? (
                          <Button variant="link" size="compact" asChild>
                            <a href={cell.publicUrl} target="_blank" rel="noopener noreferrer">
                              Vezi anunțul <ExternalLink aria-hidden />
                            </a>
                          </Button>
                        ) : problem ? (
                          <span className="text-xs font-semibold text-destructive">
                            Detalii eroare
                          </span>
                        ) : !cell.configured ? (
                          <span className="text-xs font-semibold text-gold-dark">
                            Cere activarea
                          </span>
                        ) : null}
                        {cell.portalId !== "ofera" && (problem || (unconfirmed && !busy)) &&
                        canManage &&
                        cell.availability === "available" &&
                        cell.configured ? (
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => void enqueuePortals([cell]).catch((e: Error) => toast.error(e.message))}
                          >
                            {unconfirmed || cell.lastSyncAt ? "Retrimite" : "Reîncearcă"}
                          </Button>
                        ) : null}
                        <PortalScheduleControl
                          organizationId={organizationId}
                          propertyId={propertyId}
                          portalId={cell.portalId}
                          portalName={cell.portalName}
                          {...(cell.promotionFlag ? { promoted: promotedValue(cell) } : {})}
                          schedule={scheduleByPortal.get(cell.portalId)}
                          canManage={canManage}
                          canSchedule={
                            canManage &&
                            !publishSoon &&
                            cell.availability === "available" &&
                            cell.configured &&
                            !cell.selected &&
                            !busy &&
                            !noSlots &&
                            !contactBlock
                          }
                          onPublishNow={async () => {
                            const out = await enqueueFn({
                              data: {
                                ...(organizationId ? { organizationId } : {}),
                                propertyId,
                                selections: [{ portalId: cell.portalId, enabled: true, ...(cell.promotionFlag ? { promoted: promotedValue(cell) } : {}), ...(cell.portalId === "imobiliare_ro" ? { imobiliareMode, imobiliarePromotions: imobiliareMode === "imoradar_only" ? {} : imobiliareChanges } : {}) }],
                                syncExisting: true,
                              },
                            });
                            const r = out.results.find((x) => x.portalId === cell.portalId);
                            if (!r?.queued) throw new Error(r?.message ?? `${cell.portalName}: publicarea nu a putut porni.`);
                            ticks.accept({ [cell.portalId]: true }, Date.now());
                          }}
                          onChanged={refreshSchedules}
                        />
                        {cell.promotionFlag ? (
                          <label
                            htmlFor={`portal-${cell.portalId}-promoted`}
                            className={cn(
                              "inline-flex items-center gap-2 text-xs",
                              !value && "text-muted-foreground",
                            )}
                          >
                            <Checkbox
                              id={`portal-${cell.portalId}-promoted`}
                              checked={promotedValue(cell)}
                              disabled={disabled || !value || promoSending[cell.portalId] === true}
                              aria-label={`Promovat pe ${cell.portalName}`}
                              onCheckedChange={(next) => {
                                // Anunț deja publicat: bifat = aplicat, debifat = retras, imediat. Altfel pleacă odată cu publicarea.
                                if (cell.selected && cell.state === "published") void togglePromotedNow(cell, next === true);
                                else promos.set(cell.portalId, next === true);
                              }}
                            />
                            Promovat
                            {promoSending[cell.portalId] || (busy && promoToggles.current.has(cell.portalId)) ? <Loader2 className="size-3.5 animate-spin" aria-label="Se trimite" /> : null}
                          </label>
                        ) : null}
                        {cell.promotionFlag && promoErrors[cell.portalId] ? <p role="alert" data-portal-promoted-error={cell.portalId} className="basis-full break-words text-xs text-destructive">{promoErrors[cell.portalId]}</p> : null}
                        {cell.portalId === "zonata" && cell.selected ? <ZonataStatusPanel organizationId={organizationId} propertyId={propertyId} /> : null}
                        {cell.portalId === "zup" && (cell.selected || cell.externalId) ? <ZupStatusPanel organizationId={organizationId} propertyId={propertyId} /> : null}
                        {cell.portalId === "zonata" && isSuperadmin ? <ZonataPreviewButton propertyId={propertyId} /> : null}
                        {cell.portalId === "homedirect" && isSuperadmin ? <HomedirectPreviewButton propertyId={propertyId} /> : null}
                        {cell.portalId === "vumsi" && isSuperadmin ? <VumsiPreviewButton propertyId={propertyId} /> : null}
                        {cell.portalId === "ofera" ? <OferaStatusPanel propertyId={propertyId} organizationId={organizationId} canManage={canManage} busy={busy} promoted={promotedValue(cell)} /> : null}
                        {cell.portalId === "imopedia" && cell.selected ? (
                          <ImopediaBoostButton organizationId={organizationId} propertyId={propertyId} />
                        ) : null}

                      </div>
                    </div>

                    {cell.portalId === "imobiliare_ro" && value ? <>
                      <RadioGroup aria-label="Destinație Imobiliare.ro" data-tour="promo-destination" className="relative z-10 mt-3 gap-3" value={imobiliareMode} disabled={!editing || !canManage || busy} onValueChange={(next) => { if (next === "combined" || next === "imoradar_only") setImobiliareModeDraft(next); }}>
                        <Label className="flex items-center gap-2 text-xs" htmlFor="imobiliare-mode-combined"><RadioGroupItem id="imobiliare-mode-combined" value="combined" />Imobiliare.ro + imoradar24</Label>
                        <Label className="flex items-center gap-2 text-xs" htmlFor="imobiliare-mode-imoradar"><RadioGroupItem id="imobiliare-mode-imoradar" value="imoradar_only" />Doar imoradar24</Label>
                      </RadioGroup>
                      <div data-tour="promo-imobiliare">
                      <PropertyImobiliarePromotionsCard view={imobiliareView.data} drafts={effectiveImobiliareDrafts} disabled={!editing || !canManage || busy || imobiliareMode === "imoradar_only"} errors={{ ...promotionErrors, ...Object.fromEntries(Object.entries(imobiliareToggleErrors).filter(([, message]) => message)) }} sendingId={imobiliareSendingId} onChange={(id, next) => { setImobiliareDrafts((draft) => ({ ...draft, [id]: next })); if (typeof next === "boolean" && imobiliarePublished) void toggleImobiliarePromotionNow(id, next); }} onRefresh={() => void refreshImobiliareSlots()} loading={imobiliareMode !== "imoradar_only" && (imobiliareView.isFetching || refreshingSlots)} loadError={imobiliareMode !== "imoradar_only" && imobiliareView.error instanceof Error ? imobiliareView.error.message : undefined} />
                      </div>
                    </> : null}

                    {value && cell.availability === "available" ? <PropertyPortalTextEditor
                      propertyId={propertyId}
                      {...(organizationId ? { organizationId } : {})}
                      portal={{ portalId: cell.portalId, portalName: cell.portalName }}
                      disabled={!editing || !canManage || busy}
                    /> : null}

                    {/* Anunț trimis, dar pagina publică nu funcționează (cont fără abonament). */}
                    {cell.publicWarning ? (
                      <p className="pointer-events-none relative z-10 mt-3 rounded-[12px] border border-gold/40 bg-gold-tint px-3 py-2 text-xs text-warning-foreground">
                        {cell.publicWarning}
                      </p>
                    ) : null}

                    {/* Validare pre-publicare: ce lipsește, în cuvinte, pe acest portal. */}
                    {missingReqs.length > 0 ? (
                      <div className="pointer-events-none relative z-10 mt-3 rounded-[12px] border border-gold/40 bg-gold-tint px-3 py-2 pl-3 text-xs">
                        <p className="font-medium text-warning-foreground">
                          {missingReqs.every((m) => !m.requirement)
                            ? "Nu se poate publica încă:"
                            : <>Completează: {missingReqs.map((m) => m.label).join(", ")}</>}
                        </p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-warning-foreground">
                          {missingReqs.map((m) => (
                            <li key={m.key}>
                              {m.requirement ? <>{m.label} — {m.requirement}</> : m.label}
                            </li>
                          ))}
                        </ul>
          {portalSearch.empty && !((!draft && extraShown("facebook_catalog", "Catalog Facebook")) || (siteVisible && extraShown("agency_site", siteLabel)) || (collabVisible && extraShown("collaboration", "Colaborare Habitoo"))) ? <PortalSearchEmpty onReset={portalSearch.clear} /> : null}
                        {onCompleteMissing ? (
                          <Button
                            type="button"
                            variant="link"
                            size="compact"
                            className="pointer-events-auto mt-1 h-auto p-0 text-xs font-semibold"
                            onClick={onCompleteMissing}
                          >
                            Deschide editarea și completează
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>


      </div>

      {showPortalJournal ? (
        <aside className="space-y-4" data-tour="publishing-journal">
          <Panel className="p-5">
            <h2 className="text-lg font-semibold">Jurnal portal</h2>
            {(journal.data?.length ?? 0) === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Nicio operație înregistrată pentru această proprietate.
              </p>
            ) : (
              <ul className="mt-4 space-y-4">
                {journal.data?.map((item) => (
                  <li key={item.id} className="border-b border-border pb-4 last:border-0 last:pb-0">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-semibold">{portalDisplayLabel(cells, item.portal)}</span>
                      <span className={item.success ? "text-success" : "text-destructive"}>
                        {item.success ? "Reușit" : "Eșuat"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {syncAgo(item.createdAt)} · {operationLabel(item.operation)}
                    </p>
                    {item.errorMessage ? (
                      <p className="mt-1 text-xs text-destructive">{item.errorMessage}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </aside>
      ) : null}
    </div>
  );
});

function portalDisplayLabel(cells: PropertyPortalCell[], portalId: string): string {
  if (portalId === AGENCY_SITE_PORTAL_KEY) return AGENCY_SITE_LABEL;
  return cells.find((cell) => cell.portalId === portalId)?.portalName ?? portalId;
}

/**
 * Auto-prelungire Storia la nivel de proprietate: o bifă simplă care arată
 * valoarea efectivă (alegerea proprietății sau implicitul agenției). Blocul se
 * afișează doar cât timp agentul poate acționa asupra anunțului — Storia bifat
 * sau anunț publicat / în procesare — iar rezultatul trimiterii apare ca
 * notificare temporară, nu permanent pe card.
 */
function StoriaAutoRenewControl({
  propertyId,
  organizationId,
  canManage,
  visible,
}: {
  propertyId: string;
  organizationId?: string;
  canManage: boolean;
  /** Storia bifat ori anunț Storia publicat / în procesare. */
  visible: boolean;
}) {
  const queryClient = useQueryClient();
  const load = useServerFn(getPropertyStoriaAutoRenew);
  const save = useServerFn(setPropertyStoriaAutoRenew);
  const queryKey = ["property-storia-auto-renew", organizationId, propertyId] as const;
  const [sent, setSent] = useState<boolean | null>(null);
  const loadJobs = useServerFn(getPropertyPublishJobs);
  const jobsKey = ["property-publish-jobs", organizationId, propertyId] as const;
  const jobs = useQuery({
    queryKey: jobsKey,
    queryFn: () => loadJobs({ data: { ...(organizationId ? { organizationId } : {}), propertyId } }),
    enabled: sent === true,
    refetchInterval: q => q.state.data?.some(job => job.portalId === "storia" && (job.status === "queued" || job.status === "running")) ? 3000 : false,
  });
  const storiaJobs = jobs.data?.filter(job => job.portalId === "storia") ?? [];
  const sending = sent === true && (jobs.isFetching || storiaJobs.length === 0 || storiaJobs.some(job => job.status === "queued" || job.status === "running"));

  // Rezultatul real al trimiterii: notificare temporară, o singură dată per job.
  const announced = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (sent !== true) return;
    for (const job of (jobs.data ?? []).filter(job => job.portalId === "storia")) {
      if (job.status !== "done" && job.status !== "error") continue;
      if (announced.current.has(job.id)) continue;
      announced.current.add(job.id);
      const message = job.message ?? (job.ok === false ? "Trimiterea la Storia a eșuat." : "Opțiunea a fost trimisă la Storia.");
      if (job.ok === false) toast.error(message);
      else toast.success(message);
    }
  }, [sent, jobs.data]);

  const state = useQuery({
    queryKey,
    queryFn: () => load({ data: { ...(organizationId ? { organizationId } : {}), propertyId } }),
    enabled: visible,
  });

  const mutate = useMutation({
    mutationFn: (override: boolean | null) =>
      save({ data: { ...(organizationId ? { organizationId } : {}), propertyId, override } }),
    onSuccess: (result) => {
      setSent(result.queued);
      void queryClient.invalidateQueries({ queryKey: jobsKey });
      void queryClient.invalidateQueries({ queryKey });
      if (result.queued) toast.success("Prelungirea automată Storia a fost salvată.");
      else toast.info("Salvat. Se aplică la următoarea publicare făcută de agent.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!visible || !state.data) return null;
  const { override, agencyDefault, effective } = state.data;

  return (
    <div className="relative z-10 mt-3 space-y-1.5 pointer-events-auto">
      <div className="flex items-center gap-2">
        <Checkbox id={`storia-auto-renew-${propertyId}`} checked={effective} disabled={!canManage || mutate.isPending || sending}
          onCheckedChange={value => mutate.mutate(value === true)} />
        <Label htmlFor={`storia-auto-renew-${propertyId}`} className="text-xs">Prelungire automată</Label>
      </div>
      <p className="text-xs text-muted-foreground">Implicit: setarea agenției ({agencyDefault ? "activată" : "dezactivată"})</p>
      {override !== null ? <Button type="button" variant="link" size="compact" className="h-auto p-0 text-xs" disabled={!canManage || mutate.isPending || sending} onClick={() => mutate.mutate(null)}>Revino la setarea agenției</Button> : null}
    </div>
  );
}

const AUTO_REASON_LABEL: Record<AutoWithdrawView["reason"], string> = {
  status_sold: "Vândut",
  status_rented: "Închiriat",
  archived: "Arhivat",
  deleted: "Șters",
};

/** Starea retragerii automate (Vândut / Închiriat / Arhivat) pe acest portal. */
function AutoWithdrawLine({ view }: { view: AutoWithdrawView | undefined }) {
  if (!view || view.status === "cancelled") return null;
  const reason = AUTO_REASON_LABEL[view.reason];
  const date = new Date(view.finishedAt ?? view.createdAt).toLocaleString("ro-RO", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  if (view.status === "queued" || view.status === "running")
    return (
      <p className="mt-1 text-xs text-warning-foreground">
        Retragere automată în curs (motiv: {reason})
        {view.attempts > 0 ? ` · încercarea ${view.attempts + 1}` : ""}
        {view.lastError ? ` · ultima eroare: ${view.lastError}` : ""}
      </p>
    );
  if (view.status === "done")
    return (
      <p className="mt-1 text-xs text-muted-foreground">
        Retras automat la {date}, motiv: {reason}
      </p>
    );
  if (view.status === "manual_required")
    return (
      <p className="mt-1 text-xs font-medium text-warning-foreground">
        Motiv: {reason} — trebuie retras manual din contul portalului
      </p>
    );
  return (
    <p className="mt-1 text-xs text-destructive">
      Retragere automată eșuată la {date} (motiv: {reason}): {view.lastError ?? "eroare"}.
      Retrage manual oferta.
    </p>
  );
}
