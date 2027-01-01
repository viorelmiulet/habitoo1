import { WhatsappIcon } from "@/components/icons/WhatsappIcon";
import { WhatsappLink } from "@/components/app/whatsapp/WhatsappLink";
import { LoadingLines } from "@/components/app/LoadingState";
import { withDeadlockRetry } from "@/lib/db-deadlock";
import { UNSAVED_EDITS_QUESTION, editFormSnapshot, hasUnsavedEdits, publishAfterSavingEdits, writePropertyWithRetry } from "@/lib/property-save";
import { PropertyCaptureSource } from "@/components/app/PropertyCaptureSource";
import { usePreventFileNavigation } from "@/hooks/use-external-file-drop";
import { PropertyFacebookPosts } from "@/components/app/PropertyFacebookPosts";
import { assertFormBelongsToProperty } from "@/lib/property-form-guard";
import { SendOfferDialog } from "@/components/app/SendOfferDialog";
import { PropertyPortalStatistics } from "@/components/app/PropertyPortalStatistics";
import { SendCollaboratorOfferDialog } from "@/components/app/SendCollaboratorOfferDialog";
import { neutralOfferReason } from "@/lib/neutral-offer";
import { offerSendReason } from "@/lib/offer-client";
import { formatFloorLabel } from "@/lib/property-floor";
import { createFileRoute, Link, useBlocker, useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Building2,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  MapPin,
  MoreHorizontal,
  Pencil,
  Phone,
  Download,
  Share2,
  Sparkles,
  UserPlus,
  ListChecks,
} from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { useServerFn } from "@tanstack/react-start";
import { useCloneProperty, ClonePropertyMenuItem } from "@/components/app/properties/ClonePropertyMenuItem";
import { ArchivePropertyDialog } from "@/components/app/ArchivePropertyDialog";
import { StatusChangeDialog } from "@/components/app/StatusChangeDialog";
import { isWithdrawStatus } from "@/components/app/StatusWithdrawPreview";
import { changePropertyStatus } from "@/lib/property-status.functions";
import { publishPropertyChecked } from "@/lib/property-completeness.functions";
import { publishPropertyWithPortals } from "@/lib/property-publish-flow";
import { computeCompleteness, completenessInputFromRow, missingRequiredMessage, type CompletenessKey } from "@/lib/property-completeness";
import { PropertyCompletenessCard, completenessTargetId, focusCompletenessTarget } from "@/components/app/PropertyCompletenessCard";
import { unarchiveProperty } from "@/lib/property-archive.functions";
import { toastError } from "@/lib/errors";
import { landRequiredErrors, landRequiredMessage } from "@/lib/property-land-required";
import { FORM_ACTIONS_BAR, FormRow, FormSection } from "@/components/app/FormSection";
import { HintedForm } from "@/components/app/HintedForm";
import { DetailSkeleton } from "@/components/app/LoadingState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { EmptyState } from "@/components/app/EmptyState";

import { ActivityDialog } from "@/components/app/ActivityDialog";
import { PropertyMediaManager } from "@/components/app/PropertyMediaManager";
import { PropertyMediaLinks } from "@/components/app/PropertyMediaLinks";
import { ListingAutofillCard } from "@/components/app/ai/ListingAutofillCard";
import { DescriptionAiButton } from "@/components/app/ai/DescriptionAiButton";
import { AiFieldMarksContext } from "@/components/app/ai/AiFieldMarks";
import { applyAutofillProposal, knownTransaction, applyAutofillCorrection, autofillKnownValues, clearAutofillField, currentAutofillValues, type AutofillSetters } from "@/components/app/ai/listing-autofill-apply";
import { withoutUnchosenDefaults } from "@/lib/ai/listing-autofill/empty";
import { PropertyAcpCard } from "@/components/app/PropertyAcpCard";
import { PropertyPromotionTab } from "@/components/app/PropertyPromotionTab";
import { MarketingAgentPanel } from "@/components/app/MarketingAgentPanel";

import { PropertyHeroGallery } from "@/components/app/PropertyHeroGallery";
import {
  PropertyPortalsCard,
  type PropertyPortalsHandle,
} from "@/components/app/PropertyPortalsCard";
import {
  PropertyDetailsFields,
  type PropertyDetailsValue,
} from "@/components/app/PropertyDetailsFields";
import { PropertyFeatureSections, filterFeatureSections } from "@/components/app/PropertyFeatureSections";
import { PROPERTY_DETAIL_FIELDS } from "@/lib/property-detail-fields";
import { propertyCategorySpec } from "@/lib/property-taxonomy";
import {
  PropertyTransactionFields,
  emptyTransaction,
  hasTransactionSelection,
  transactionFromProperty,
  transactionPayload,
  type TransactionValue,
} from "@/components/app/PropertyTransactionFields";
import { DocumentsPanel } from "@/components/app/DocumentsPanel";
import { Button } from "@/components/ui/button";
import { StatusButton } from "@/components/motion";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PropertySheetHeader } from "@/components/app/property-sheet/PropertySheetHeader";
import { PropertyFormLayout, PropertyTitleDescriptionPanel } from "@/components/app/PropertyFormLayout";
import { PropertyMainPhoto } from "@/components/app/PropertyMainPhoto";
import { propertyTabFromSearch } from "@/lib/property-tabs";
import { hasRightOverflow } from "@/lib/horizontal-overflow";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ListingCheckDialog, LISTING_CHECK_EVENT, type ListingSuggestionApply } from "@/components/app/ListingCheckDialog";
import { applyListingSuggestion } from "@/components/app/listing-suggestion-apply";
import { OwnerReportSettingsCard, OwnerReportsHistory } from "@/components/app/owner-reports/OwnerReportsPanel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { resolvePropertyPostalCode } from "@/lib/geo/postal-code.functions";
import { notifyProperstarFeedChanged } from "@/lib/portals/properstar-cache";
import { postalCodeHint } from "@/lib/geo/postal-code";
import { LocationPicker, emptyLocation, type LocationValue } from "@/components/app/LocationPicker";
import { PropertyLocationMap } from "@/components/app/PropertyLocationMap";
import { PropertyMapClient } from "@/components/app/PropertyMapClient";
import { APPROX_RADIUS_M, publicCoords } from "@/lib/geo";
import { useCurrentUser } from "@/hooks/use-session";
import { reviewDemoHidesNote } from "@/lib/review-demo";
import { DeletePropertyDialog, canDeleteProperty } from "@/components/app/DeletePropertyDialog";
import { brandingFromOrg, buildPresentationHtml } from "@/lib/materials";
import { PropertySheetTemplatePicker } from "@/components/app/PropertySheetTemplatePicker";
import { preferredSheetTemplate, type PropertySheetTemplate } from "@/lib/property-sheet-templates";
import { Checkbox } from "@/components/ui/checkbox";
import { generatePropertySheetPdf, downloadPropertySheet } from "@/lib/property-sheet-pdf";
import { AVATAR_BUCKET, MEDIA_BUCKET, signedUrl, signedUrls } from "@/lib/storage";

import { useAgencyLogoUrl } from "@/components/app/AgencyBrandingCard";
import { UserAvatar } from "@/components/app/UserAvatar";
import { ReassignPropertiesDialog } from "@/components/app/ReassignPropertiesDialog";
import { PropertyResponsibleAgentField } from "@/components/app/PropertyResponsibleAgentField";
import { reassignProperties } from "@/lib/property-agent.functions";
import { savePropertyEdits } from "@/lib/property-edit-save";
import { SocialPosterDialog } from "@/components/app/SocialPosterDialog";
import { formatPosterPrice } from "@/lib/social-poster";
import { getPropertiesPortalMatrix, type PropertyPortalCell } from "@/lib/portals.functions";

import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { withPlusVat } from "@/lib/price-vat";
import {
  activityKindLabels,
  leadStageLabels,
  propertyStatusLabels,
  propertyStatusTone,
  propertyTypeLabels,
  transactionLabels,
} from "@/lib/labels";
import { activityStatusLabels, activityStatusTone, logAudit } from "@/lib/crm";
import { matchLabel, matchTone, scoreMatch } from "@/lib/matching";
import { notifyLeadMatchesForProperty, useActiveLeadSources } from "@/components/app/LeadMatches";
import { buildLeadMatchRows } from "@/lib/lead-matching";
import { appHead } from "@/components/app/app-head";
import { announceGuideContext } from "@/lib/onboarding-tour";
import { DevelopmentSelect } from "@/components/app/developments/DevelopmentSelect";
import { DevelopmentBadge } from "@/components/app/developments/DevelopmentBadge";
import { PropertyCloneContext } from "@/components/app/developments/PropertyCloneContext";
import { PropertyCommissionField, PropertyCommissionHint } from "@/components/app/PropertyCommissionHint";
import { commissionChangeAudit, commissionFieldValue } from "@/lib/property-commission";
import { PropertyCollaborationImportNote } from "@/components/app/collaboration/CollaborationImport";
import { developmentsOptions, developmentOptions } from "@/lib/developments";
import { unitInheritsLocation, withoutInheritedLocation, inheritedLocationReadNote } from "@/lib/developments/unit-location";
import { DevelopmentLocationNote } from "@/components/app/developments/DevelopmentLocationNote";

function cleanLocation(district: string | null, city: string | null): string {
  const normalizedCity = (city ?? "")
    .replace(/Bucure(?:ș|ş)ti\s+Sectorul\s+(\d)/i, "Sector $1, București")
    .replace(/Bucuresti\s+Sectorul\s+(\d)/i, "Sector $1, București");
  if (/^Sector \d, București$/i.test(normalizedCity)) return normalizedCity;
  return [district, normalizedCity].filter(Boolean).join(", ");
}

function portalState(cell: PropertyPortalCell) {
  if (cell.state === "published" || cell.state === "in_feed") return { label: "Publicat", tone: "success" as const };
  if (cell.state === "syncing" || cell.state === "selected") return { label: "În lucru", tone: "warning" as const };
  if (cell.state === "error" || cell.state === "expired") return { label: "Eroare", tone: "danger" as const };
  return { label: "Nepublicat", tone: "neutral" as const };
}

/** Notificare neblocantă despre codul poștal dedus la salvare. */
function postalNotice(report: { status: string; reasonLabel: string } | null): void {
  if (!report) return;
  if (report.status === "failed") {
    toast.warning(`Codul poștal nu a putut fi completat automat: ${report.reasonLabel}`);
  } else if (report.status === "not_found" || report.status === "capped") {
    toast.warning(`Codul poștal a rămas necompletat: ${report.reasonLabel}`);
  }
}

const INLINE_EDIT_TABS = new Set(["location", "description", "price"]);

export const Route = createFileRoute("/_authenticated/app/properties/$id")({
  validateSearch: (search: Record<string, unknown>): { edit?: boolean; tab?: string } => ({ edit: search.edit === true || search.edit === "true" ? true : undefined, tab: typeof search.tab === "string" ? search.tab : undefined }),
  head: () => {
    const title = "Habitoo CRM — detalii proprietate";
    const description = "Fișa proprietății în Habitoo CRM: detalii, utilități, finisaje, dotări, fotografii și publicarea pe portaluri.";
    const head = appHead(title);
    return { ...head, meta: [...head.meta,
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ] };
  },
  component: PropertyDetailPage,
});

function PropertyDetailPage() {
  usePreventFileNavigation();
  const { id } = Route.useParams();
  // Fișa se remontează la fiecare proprietate: nicio stare de editare nu trece de la una la alta.
  return <PropertyDetailContent key={id} />;
}

function PropertyDetailContent() {
  const { id } = Route.useParams();
  const search = useSearch({ strict: false }) as { tab?: string; edit?: boolean };
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: user } = useCurrentUser();
  const orgId = user?.organization?.id;
  const [sendOfferOpen, setSendOfferOpen] = useState(false);
  const cloneProperty = useCloneProperty();
  const [collaboratorOfferOpen, setCollaboratorOfferOpen] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const agencyLogoUrl = useAgencyLogoUrl(user?.organization?.logo_path);

  const [editing, setEditing] = useState(false);
  /** Fila activă; butonul din antet duce direct la fluxul ACP. */
  const [tab, setTab] = useState(() => propertyTabFromSearch(search.tab));
  const [checkOpen, setCheckOpen] = useState(false);
  const tabsBarRef = useRef<HTMLDivElement>(null);
  const [tabsShowRightFade, setTabsShowRightFade] = useState(false);
  const updateTabsRightFade = useCallback(() => {
    const element = tabsBarRef.current;
    setTabsShowRightFade(element ? hasRightOverflow(element) : false);
  }, []);
  useEffect(() => {
    const element = tabsBarRef.current;
    if (!element) return;
    updateTabsRightFade();
    const observer = new ResizeObserver(updateTabsRightFade);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    return () => observer.disconnect();
  }, [updateTabsRightFade]);
  // Motorul de ghiduri află ce filă s-a deschis și când pornește editarea.
  useEffect(() => { announceGuideContext(`property-tab:${tab}`); }, [tab]);
  useEffect(() => { if (editing) announceGuideContext("property:editing"); }, [editing]);

  /** Evită generări suprapuse ale fișei de proprietate. */
  const printingRef = useRef(false);
  const [generatingPdf, setGeneratingPdf] = useState<"client" | "agent" | null>(null);
  const [readyPdf, setReadyPdf] = useState<Blob | null>(null);
  const [presentationDialogOpen, setPresentationDialogOpen] = useState(false);
  const [includeAllPhotos, setIncludeAllPhotos] = useState(true);
  const [selectedSheetTemplate, setSelectedSheetTemplate] = useState<PropertySheetTemplate>("classic");
  useEffect(() => {
    if (!user?.userId) return;
    let saved: string | null = null;
    try { saved = localStorage.getItem(`property-sheet-template:${user.userId}`); } catch { /* Storage unavailable. */ }
    setSelectedSheetTemplate(preferredSheetTemplate(saved, user.organization?.property_sheet_template));
  }, [user?.userId, user?.organization?.property_sheet_template]);
  const selectSheetTemplate = (value: PropertySheetTemplate) => {
    setSelectedSheetTemplate(value);
    setReadyPdf(null);
    if (user?.userId) try { localStorage.setItem(`property-sheet-template:${user.userId}`, value); } catch { /* Keep this session's choice. */ }
  };
  const { data: sheetPhotos = [], isLoading: sheetPhotosLoading } = useQuery({
    queryKey: ["property-sheet-photos", id], enabled: presentationDialogOpen,
    queryFn: async () => {
      const { data: rows, error } = await supabase.from("property_images")
        .select("url,storage_path,position").eq("property_id", id).eq("is_confidential", false).order("position", { ascending: true });
      if (error) throw error;
      const paths = (rows ?? []).map(row => row.storage_path).filter((path): path is string => Boolean(path));
      const signed = await signedUrls(MEDIA_BUCKET, paths);
      return (rows ?? []).map(row => (row.storage_path ? signed[row.storage_path] : null) ?? row.url).filter((url): url is string => Boolean(url));
    },
  });
  const [socialPosterOpen, setSocialPosterOpen] = useState(false);

  const [activityDialog, setActivityDialog] = useState<{
    open: boolean;
    kind?: "viewing" | "call";
  }>({
    open: false,
  });
  const [addClientOpen, setAddClientOpen] = useState(false);
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  // Butonul unic „Publică” din antet declanșează și aplicarea bifelor de portal.
  const portalsRef = useRef<PropertyPortalsHandle | null>(null);
  const unarchivePropertyFn = useServerFn(unarchiveProperty);
  const resolvePostalCode = useServerFn(resolvePropertyPostalCode);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [specsExpanded, setSpecsExpanded] = useState(false);
  const loadPortalMatrix = useServerFn(getPropertiesPortalMatrix);

  const { data, isLoading } = useQuery({
    queryKey: ["property", id],
    queryFn: async () => {
      const [property, activities, leads, requests, audit, imageCount] = await Promise.all([
        supabase.from("properties").select("*").eq("id", id).maybeSingle(),
        supabase
          .from("activities")
          .select("*")
          .eq("property_id", id)
          .order("starts_at", { ascending: false }),
        supabase.from("leads").select("*").eq("property_id", id),
        supabase.from("requests").select("*").eq("status", "active"),
        supabase
          .from("audit_logs")
          .select("*")
          .eq("entity_id", id)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("property_images")
          .select("id", { count: "exact", head: true })
          .eq("property_id", id),
      ]);
      if (property.error) throw property.error;
      // Fetch the linked owner directly: an agency-wide capped contact list can omit them.
      const ownerId = property.data?.owner_contact_id;
      const contacts = ownerId
        ? await supabase.from("contacts").select("id,first_name,last_name,phone,email,whatsapp").eq("id", ownerId).maybeSingle()
        : { data: null, error: null };
      if (contacts.error) throw contacts.error;
      return {
        property: property.data,
        activities: activities.data ?? [],
        leads: leads.data ?? [],
        requests: requests.data ?? [],
        contacts: contacts.data ? [contacts.data] : [],
        audit: audit.data ?? [],
        imageCount: imageCount.count ?? 0,
      };
    },
  });

  const property = data?.property;
  // IP5: un cont demonstrativ nu vede nota internă cu linkul anunțului de origine, iar salvarea lui nu o șterge.
  const hideInternalNote = reviewDemoHidesNote(user?.organization?.review_demo, property?.internal_notes);
  const canReassign = Boolean(user?.isAdmin || user?.isSuperadmin);
  const { data: developmentList = [] } = useQuery({ ...developmentsOptions(), enabled: Boolean(data?.property?.development_id) });
  const { data: orgMembers = [] } = useQuery({
    queryKey: ["profiles", "org", property?.organization_id, "active"],
    enabled: Boolean(property?.organization_id && canReassign),
    queryFn: async () => {
      const { data: members, error } = await supabase.from("profiles").select("id,full_name")
        .eq("organization_id", property?.organization_id ?? "").eq("is_active", true).order("full_name");
      if (error) throw error;
      return members ?? [];
    },
  });
  const reassignFn = useServerFn(reassignProperties);
  const [draftAgent, setDraftAgent] = useState("");
  const { data: leadSources } = useActiveLeadSources(orgId);
  const { data: responsibleAgent } = useQuery({
    queryKey: ["property-responsible-agent", property?.assigned_to],
    enabled: Boolean(property?.assigned_to),
    queryFn: async () => {
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("full_name,email,phone,job_title,avatar_url")
        .eq("id", property?.assigned_to ?? "")
        .maybeSingle();
      if (error) throw error;
      return profile;
    },
  });

  const { data: neighbors = [] } = useQuery({
    queryKey: ["property-neighbors", orgId],
    enabled: Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("properties")
        .select("id,reference")
        .eq("organization_id", orgId as string)
        .is("deleted_at", null)
        .neq("status", "archived" as never)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const portalMatrix = useQuery({
    queryKey: ["property-portals-matrix", orgId, id],
    enabled: Boolean(orgId),
    queryFn: () => loadPortalMatrix({ data: { propertyIds: [id] } }),
  });

  const [draft, setDraft] = useState<Record<string, string>>({});
  // Localizarea oficială SIRUTA a anunțului (județ + localitate).
  const [location, setLocation] = useState<LocationValue>(emptyLocation);
  // Secțiunile de detalii (Detalii / Suprafețe / Clădire / Utilități / Finisaje / Dotări).
  const [details, setDetails] = useState<PropertyDetailsValue>({});
  // Terenuri: erorile câmpurilor obligatorii apar lângă câmp după o salvare respinsă.
  const [showLandErrors, setShowLandErrors] = useState(false);
  /** Oprește salvarea unui teren fără tip, front stradal sau amenajarea străzii. */
  const assertLandComplete = (patch: Record<string, unknown>) => {
    const message = landRequiredMessage(landRequiredErrors(patch));
    if (!message) return;
    setShowLandErrors(true);
    throw new Error(message);
  };
  const chosenDetails = useRef(new Set<string>());
  const editAutofillCurrent = () => withoutUnchosenDefaults(
    currentAutofillValues(details, { title: draft.title, description: draft.description, city: draft.city, district: draft.district, address: draft.address }, tx),
    {}, chosenDetails.current,
  );
  // Vânzare / închiriere (pot fi active simultan), fiecare cu preț și monedă.
  const [tx, setTx] = useState<TransactionValue>(emptyTransaction);
  // Poziția pe hartă (Leaflet/OpenStreetMap) și precizia locației, în modul editare.
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationPrecise, setLocationPrecise] = useState(false);
  // Ansamblul ales (în editare) sau cel salvat (în citire): locația unității vine de la el.
  const locationDevelopmentId = (editing ? draft.development_id : property?.development_id) || null;
  const { data: locationDevelopment } = useQuery({ ...developmentOptions(locationDevelopmentId ?? ""), enabled: Boolean(locationDevelopmentId) });
  const inheritsLocation = unitInheritsLocation(locationDevelopmentId, locationDevelopment);
  const linkingToDevelopment = editing && !property?.development_id && Boolean(draft.development_id);
  useEffect(() => {
    if (!editing || !inheritsLocation || !locationDevelopment) return;
    const d = locationDevelopment;
    setLocation({ countyName: d.county ?? "", countySirutaCode: d.county_siruta_code, uatSirutaCode: d.uat_siruta_code, localitySirutaCode: d.locality_siruta_code, localityName: d.city ?? "" });
    setDraft((x) => ({ ...x, city: d.city ?? "", district: d.district ?? "", address: d.address ?? "" }));
    if (d.lat != null && d.lng != null) setCoords({ lat: d.lat, lng: d.lng });
    setLocationPrecise(Boolean(d.location_precise));
  }, [editing, inheritsLocation, locationDevelopment]);
  // „Corectează cu AI”: doar propuneri în formular, marcate „AI”.
  const [aiMarked, setAiMarked] = useState<string[]>([]);
  const aiMarks = useMemo(() => new Set(aiMarked), [aiMarked]);
  const autofillSetters: AutofillSetters = {
    setDetails: (fn) => setDetails((d) => fn(d)),
    setText: (patch) => setDraft((d) => ({ ...d, ...patch })),
    setTx,
  };
  /** Id-ul proprietății pentru care a fost încărcat formularul de editare. */
  const formPropertyIdRef = useRef<string | null>(null);
  const startEdit = () => {
    if (!property || property.id !== id) return;
    formPropertyIdRef.current = property.id;
    chosenDetails.current.clear();
    setDraftAgent(property.assigned_to ?? "");
    setDraft({
      development_id: property.development_id ?? "",
      title: property.title,
      price: property.price ? String(property.price) : "",
      city: property.city ?? "",
      district: property.district ?? "",
      address: property.address ?? "",
      postal_code: property.postal_code ?? "",
      description: property.description ?? "",
      internal_notes: property.internal_notes ?? "",
      commission: property.commission ?? "",
    });
    setCoords(
      typeof property.lat === "number" && typeof property.lng === "number"
        ? { lat: property.lat, lng: property.lng }
        : null,
    );
    setLocationPrecise(Boolean(property.location_precise));
    setTx(transactionFromProperty(property));
    setDetails(
      Object.fromEntries(
        PROPERTY_DETAIL_FIELDS.map((key) => [
          key,
          (property as Record<string, unknown>)[key] ?? null,
        ]),
      ),
    );
    setLocation({
      countySirutaCode: property.county_siruta_code ?? null,
      countyName: property.county ?? "",
      uatSirutaCode: property.uat_siruta_code ?? null,
      localitySirutaCode: property.locality_siruta_code ?? null,
      localityName: property.locality_siruta_code ? (property.city ?? "") : "",
    });
    setAiMarked([]);
    setEditing(true);
  };

  const openedEditRef = useRef<string | null>(null);
  useEffect(() => {
    if (!search.edit || !property || property.id !== id || openedEditRef.current === id) return;
    openedEditRef.current = id;
    startEdit();
  }, [search.edit, property, id]);

  const save = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => {
      assertLandComplete(patch);
      const assignmentWarnings = await savePropertyEdits({
        saveDetails: async () => {
          assertFormBelongsToProperty(formPropertyIdRef.current, id, property?.id);
          // SV1: la o blocare scurtă scrierea se reîncearcă singură o dată; apoi formularul rămâne deschis, cu datele lui.
          const { error } = await writePropertyWithRetry(() => supabase.from("properties")
            .update({ ...patch, updated_by: user?.userId ?? null } as never).eq("id", id));
          if (error) throw error;
          await auditCommissionChange(patch);
        },
        assignmentChanged: canReassign && Boolean(draftAgent) && draftAgent !== property?.assigned_to,
        reassign: () => reassignFn({ data: { propertyIds: [id], toUserId: draftAgent } }),
      });
      // Codul poștal lipsă se deduce din adresă, pe server; un cod scris de om
      // rămâne neatins (sursa devine „manual” la salvare). Eșecul nu anulează
      // salvarea, dar se arată ca notificare.
      try {
        return { postal: (await resolvePostalCode({ data: { propertyId: id } })) ?? null, assignmentWarnings };
      } catch (error) {
        return { assignmentWarnings, postal: {
          status: "failed",
          reasonLabel: error instanceof Error ? error.message : "eroare necunoscută",
        } };
      }
    },
    onSuccess: async ({ postal, assignmentWarnings }) => {
      queryClient.invalidateQueries({ queryKey: ["property", id] });
      queryClient.invalidateQueries({ queryKey: ["properties"] });
      queryClient.invalidateQueries({ queryKey: ["property-responsible-agent"] });
      queryClient.invalidateQueries({ queryKey: ["property-publish-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["property-portals-selection"] });
      queryClient.invalidateQueries({ queryKey: ["property-portals-matrix"] });
      notifyProperstarFeedChanged();
      postalNotice(postal);
      setEditing(false);
      if (assignmentWarnings.length) toast.warning(`Modificările au fost salvate. ${assignmentWarnings.join(" · ")}`);
      else toast.success("Modificările au fost salvate.");
      queryClient.invalidateQueries({ queryKey: ["lead-match-sources"] });
      void notifyLeadMatchesForProperty(id, orgId, () => setTab("matching"));
    },
    onError: (e: Error) => toastError(e),
  });

  /** Datele formularului de editare, folosite atât la „Salvează”, cât și la „Publică”. */
  const buildEditPatch = (): Record<string, unknown> => {
    // Un cod poștal scris de om are prioritate: îl marcăm „manual” ca să nu fie
    // niciodată înlocuit de valoarea dedusă din adresă.
    const typedPostal = (draft.postal_code ?? "").trim();
    const storedPostal = (property?.postal_code ?? "").trim();
    const postalPatch: Record<string, unknown> =
      typedPostal === storedPostal
        ? {}
        : typedPostal === ""
          ? { postal_code: null, postal_code_source: null, postal_code_resolved_from: null }
          : { postal_code: typedPostal, postal_code_source: "manual" };
    return {
      development_id: draft.development_id || null,
      title: draft.title,
      ...transactionPayload(tx),
      city: location.localityName || draft.city || null,
      county: location.countyName || null,
      county_siruta_code: location.countySirutaCode,
      uat_siruta_code: location.uatSirutaCode,
      locality_siruta_code: location.localitySirutaCode,
      district: draft.district || null,
      address: draft.address || null,
      ...postalPatch,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      location_precise: locationPrecise,
      description: draft.description || null,
      ...(hideInternalNote ? {} : { internal_notes: draft.internal_notes || null }),
      // HS2c: comisionul se salvează doar dacă formularul l-a încărcat; gol = fără comision propriu.
      ...(draft.commission === undefined ? {} : { commission: commissionFieldValue(draft.commission) }),
      ...details,
    };
  };

  /** HS2c: modificarea comisionului făcută de utilizator intră în istoricul anunțului. */
  const auditCommissionChange = async (patch: Record<string, unknown>) => {
    if (!("commission" in patch)) return;
    const entry = commissionChangeAudit(property?.commission, patch["commission"] as string | null);
    if (entry) await logAudit({ organizationId: property?.organization_id, actorId: user?.userId, entity: "property", entityId: id, ...entry });
  };

  // SV1: modificări nesalvate = formularul deschis nu mai arată ca la deschidere; părăsirea paginii întreabă înainte.
  const editSnapshot = editing ? editFormSnapshot(buildEditPatch(), draftAgent) : null;
  const [openedSnapshot, setOpenedSnapshot] = useState<string | null>(null);
  useEffect(() => {
    if (!editing) setOpenedSnapshot(null);
    else setOpenedSnapshot((opened) => opened ?? editSnapshot);
  }, [editing, editSnapshot]);
  const unsavedEdits = hasUnsavedEdits(editing, openedSnapshot, editSnapshot);
  useBlocker({
    disabled: !unsavedEdits,
    enableBeforeUnload: true,
    shouldBlockFn: ({ current, next }) => {
      if (current.pathname === next.pathname) return false;
      return !window.confirm(UNSAVED_EDITS_QUESTION);
    },
  });

  // Același calcul pur ca verificarea de publicare de pe server.
  const completeness = property ? computeCompleteness(completenessInputFromRow(
    editing ? {
      ...(property as Record<string, unknown>), ...details, ...transactionPayload(tx),
      title: draft.title, description: draft.description,
      city: location.localityName || draft.city || null,
      assigned_to: draftAgent || property.assigned_to,
      lat: coords?.lat ?? null, lng: coords?.lng ?? null,
    } : (property as Record<string, unknown>),
    { imageCount: data?.imageCount ?? 0, hasCover: (data?.imageCount ?? 0) > 0 },
  )) : null;
  const COMPLETENESS_TABS: Partial<Record<CompletenessKey, string>> = {
    title: "description", description: "description", sale_price: "price", rent_price: "price",
    city: "location", coords: "location", cover: "media", photos: "media",
  };
  const onCompletenessItem = (key: CompletenessKey) => {
    const targetTab = COMPLETENESS_TABS[key] ?? "overview";
    if (!editing && (INLINE_EDIT_TABS.has(targetTab) || targetTab === "overview")) startEdit();
    setTab(targetTab);
    const target = completenessTargetId(key, "edit", (editing ? details.property_type : property?.property_type) === "land");
    window.setTimeout(() => focusCompletenessTarget(target), 150);
  };

  const onCheckIssue = (issue: { tab: string; target: string | null }) => {
    if (!editing && (INLINE_EDIT_TABS.has(issue.tab) || issue.tab === "overview")) startEdit();
    setTab(issue.tab);
    window.setTimeout(() => focusCompletenessTarget(issue.target), 200);
  };
  // Sugestie AI aplicată: doar în formular (deschis în editare), fără salvare.
  const onApplySuggestion = (sug: ListingSuggestionApply) => {
    if (!editing) startEdit();
    applyListingSuggestion(sug, {
      setText: (patch) => setDraft((d) => ({ ...d, ...patch })),
      setDetails: (patch) => setDetails((d) => ({ ...d, ...patch })),
    });
    setAiMarked((m) => [...new Set([...m, ...(sug.kind === "field" ? [sug.field] : [sug.kind])])]);
  };
  // Bula Agentului AI: „Verifică anunțul ăsta”.
  useEffect(() => {
    const open = () => setCheckOpen(true);
    window.addEventListener(LISTING_CHECK_EVENT, open);
    return () => window.removeEventListener(LISTING_CHECK_EVENT, open);
  }, []);
  const changeStatusFn = useServerFn(changePropertyStatus);
  const publishCheckedFn = useServerFn(publishPropertyChecked);
  const [pendingStatus, setPendingStatus] = useState<"sold" | "rented" | "archived" | null>(null);
  const changeStatus = useMutation({
    mutationFn: async (status: string) =>
      await changeStatusFn({ data: { propertyIds: [id], status: status as never } }),
    onSuccess: (res) => {
      setPendingStatus(null);
      queryClient.invalidateQueries({ queryKey: ["property", id] });
      queryClient.invalidateQueries({ queryKey: ["properties"] });
      queryClient.invalidateQueries({ queryKey: ["property-auto-withdrawals", id] });
      queryClient.invalidateQueries({ queryKey: ["property-portals-selection"] });
      toast.success(
        res.queued > 0
          ? `Status actualizat. Retragerea de pe ${res.queued} portal(uri) rulează în fundal.`
          : "Status actualizat.",
      );
    },
    onError: (e: Error) => toastError(e),
  });

  // Dezarhivarea readuce statusul comercial de dinainte de arhivare (server-side).
  const unarchive = useMutation({
    mutationFn: async () => await unarchivePropertyFn({ data: { propertyId: id } }),
    onSuccess: () => {
      toast.success("Proprietatea a fost readusă în circulație.");
      queryClient.invalidateQueries({ queryKey: ["properties"] });
      queryClient.invalidateQueries({ queryKey: ["property", id] });
      queryClient.invalidateQueries({ queryKey: ["property-archive-state", id] });
    },
    onError: (e: Error) => toastError(e),
  });

  /**
   * Acțiunea unică de publicare: (1) salvează modificările nesalvate din formular,
   * (2) publică pe site, (3) aplică bifele curente de portaluri.
   */
  const publish = useMutation({
    mutationFn: async () => {
      const missing = completeness ? missingRequiredMessage(completeness) : null;
      if (missing) throw new Error(missing);
      // SV1: dacă salvarea câmpurilor eșuează, publicarea nu pornește (`publishAfterSavingEdits`).
      const { result: { portals, portalsError } } = await publishAfterSavingEdits({
        editing,
        saveEdits: async () => {
          assertFormBelongsToProperty(formPropertyIdRef.current, id, property?.id);
          if (!hasTransactionSelection(tx)) {
            throw new Error("Alege tipul tranzacției: de vânzare, de închiriere sau ambele.");
          }
          assertLandComplete(buildEditPatch());
          const warnings = await savePropertyEdits({
            saveDetails: async () => {
              assertFormBelongsToProperty(formPropertyIdRef.current, id, property?.id);
              const editPatch = buildEditPatch();
              const { error: saveError } = await writePropertyWithRetry(() => withDeadlockRetry(() => supabase.from("properties")
                .update({ ...editPatch, updated_by: user?.userId ?? null } as never).eq("id", id)));
              if (saveError) throw saveError;
              await auditCommissionChange(editPatch);
            },
            assignmentChanged: canReassign && Boolean(draftAgent) && draftAgent !== property?.assigned_to,
            reassign: () => reassignFn({ data: { propertyIds: [id], toUserId: draftAgent } }),
          });
          if (warnings.length) toast.warning(warnings.join(" · "));
          return warnings;
        },
        // O ofertă publicată nu poate rămâne „Ciornă”: statusul ciornă este exclus
        // din feeduri și din portaluri, deci publicarea îl trece pe „Activ”.
        // Verificarea câmpurilor obligatorii rulează și pe server.
        // Catalogul Facebook și colaborarea se salvează aici (rapid); portalurile
        // pleacă separat în fundal și NU se așteaptă.
        publish: () => publishPropertyWithPortals({
          publishChecked: () => publishCheckedFn({ data: { propertyId: id } }),
          audit: () => logAudit({
            organizationId: orgId,
            actorId: user?.userId,
            action: "property_published",
            entity: "property",
            entityId: id,
          }),
          applyPortals: () => portalsRef.current?.applyPending(),
        }),
      });
      return { saved: editing, portals, portalsError };
    },
    onSuccess: ({ saved, portals, portalsError }) => {
      setEditing(false);
      queryClient.invalidateQueries({ queryKey: ["property", id] });
      queryClient.invalidateQueries({ queryKey: ["properties"] });
      // Cerințele pre-publicare se recalculează imediat: portalul devine
      // selectabil de îndată ce câmpurile lipsă sunt completate.
      queryClient.invalidateQueries({ queryKey: ["property-portal-requirements"] });
      queryClient.invalidateQueries({ queryKey: ["property-portals-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["property-responsible-agent"] });
      queryClient.invalidateQueries({ queryKey: ["property-publish-jobs"] });

      const base = saved
        ? "Modificările au fost salvate și proprietatea a fost publicată."
        : "Proprietatea a fost publicată.";
      const background = (portals?.portalsQueued ?? 0) > 0
        ? " Publicarea pe portaluri continuă în fundal."
        : "";
      const results = portals?.results ?? [];
      const failed = results.filter((r) => !r.ok);
      if (failed.length > 0 || portalsError) {
        const failPart = failed
          .map((r) => r.message ?? "eroare")
          .concat(portalsError ? [portalsError] : [])
          .join(" · ");
        toast.warning(`${base}${background} ${failPart}`);
      } else {
        toast.success(`${base}${background}`);
      }
    },
    onError: (e: Error) => toastError(e),
  });

  const addLead = useMutation({
    mutationFn: async () => {
      if (!orgId || !clientName.trim()) throw new Error("Numele este obligatoriu.");
      const { error } = await supabase.from("leads").insert({
        organization_id: orgId,
        created_by: user?.userId ?? null,
        assigned_to: user?.userId ?? null,
        name: clientName.trim(),
        phone: clientPhone || null,
        property_id: id,
        stage: "new" as never,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Lead adăugat.");
      setAddClientOpen(false);
      setClientName("");
      setClientPhone("");
      queryClient.invalidateQueries({ queryKey: ["property", id] });
    },
    onError: (e: Error) => toastError(e),
  });

  if (isLoading) {
    return <DetailSkeleton />;
  }
  if (!property) {
    return (
      <EmptyState
        icon={Building2}
        title="Proprietate indisponibilă"
        description="Proprietatea nu există sau nu îți este asignată. Ca agent vezi doar proprietățile alocate ție — cere administratorului agenției să ți-o asigneze."

        action={
          <Button asChild size="sm">
            <Link to="/app/properties">Înapoi la listă</Link>
          </Button>
        }
      />
    );
  }

  const ownerContact = data?.contacts.find((c) => c.id === property.owner_contact_id);
  const matches = (data?.requests ?? [])
    .map((r) => ({ request: r, match: scoreMatch(r, property) }))
    .filter((m) => m.match.score >= 55)
    .sort((a, b) => b.match.score - a.match.score);
  const leadMatches = leadSources
    ? buildLeadMatchRows(
        leadSources.leads.filter((l) => l.property_id !== property.id),
        leadSources.sourceById,
        [property],
      )
    : [];

  const activities = data?.activities ?? [];
  const upcoming = activities
    .filter((a) => a.status === "planned" && new Date(a.starts_at).getTime() >= Date.now())
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())[0];
  const recentActivities = activities.slice(0, 5);
  const activeLeads = (data?.leads ?? []).filter((l) => !["won", "lost"].includes(l.stage));

  const specs: { label: string; value: string }[] = [
    { label: "Tip", value: propertyTypeLabels[property.property_type] ?? property.property_type },
    { label: "Amplasare", value: ["office", "commercial"].includes(property.property_type) ? property.commercial_location ?? "" : "" },
    ...propertyCategorySpec(property.property_type, property.category),
    { label: "Compartimentare", value: property.layout ?? "" },
    { label: "Confort", value: property.comfort ?? "" },
    { label: property.property_type === "land" ? "Tip teren" : "Destinație", value: property.destination ?? "" },
    { label: "Front stradal", value: property.property_type === "land" && property.street_frontage != null ? `${formatNumber(property.street_frontage)} m` : "" },
    { label: "Suprafață construită", value: property.built_surface ? `${formatNumber(property.built_surface)} m²` : "" },
    { label: "Suprafață teren", value: property.land_surface ? `${formatNumber(property.land_surface)} m²` : "" },
    { label: "Balcoane", value: property.balconies ? String(property.balconies) : "" },
    { label: "Terase", value: property.terraces ? String(property.terraces) : "" },
    { label: "Orientare", value: property.orientation ?? "" },
    { label: "Tip clădire", value: property.building_type ?? "" },
    { label: "Structură", value: property.building_structure ?? "" },
    { label: "Stare construcție", value: property.construction_stage ?? "" },
    { label: "Renovat în", value: property.renovation_year ? String(property.renovation_year) : "" },
    { label: "Mobilare", value: property.furnishing ?? "" },
    { label: "Parcare", value: property.parking ?? "" },
    { label: "Comision", value: property.commission ?? "" },
  ].filter((item) => item.value);

  const usableSurface = property.usable_surface ?? property.total_usable_surface ?? property.surface;
  const presentationSpecs: { label: string; value: string }[] = [
    { label: "Tip", value: propertyTypeLabels[property.property_type] ?? property.property_type },
    { label: "Suprafață", value: usableSurface ? `${formatNumber(usableSurface)} m²` : "" },
    { label: "Camere", value: property.rooms ? String(property.rooms) : "" },
    { label: "Compartimentare", value: property.layout ?? "" },
    {
      label: "Etaj",
      value: (formatFloorLabel(property.floor_label, property.floor) ? `${formatFloorLabel(property.floor_label, property.floor)}${property.building_floors ? ` din ${property.building_floors}` : ""}` : ""),
    },
    {
      label: property.build_year ? "An construcție" : "Stare",
      value: property.build_year ? String(property.build_year) : property.construction_stage ?? "",
    },
    { label: "Mobilare", value: property.furnishing ?? "" },
    { label: "Balcoane", value: property.balconies ? String(property.balconies) : "" },
  ].filter((item) => item.value);

  const legacyFeatures = property.features ?? [];
  const hasFeatureSections = filterFeatureSections(property).length > 0;

  const isHouse = property.property_type === "house";
  const primaryFacts = [
    { label: "Suprafață utilă", value: usableSurface ? `${formatNumber(usableSurface)} m²` : "" },
    { label: "Camere", value: property.rooms ? String(property.rooms) : "" },
    { label: "Băi", value: property.bathrooms ? String(property.bathrooms) : "" },
    {
      label: isHouse ? "Suprafață teren" : "Etaj",
      value: isHouse
        ? property.land_surface ? `${formatNumber(property.land_surface)} m²` : ""
        : (formatFloorLabel(property.floor_label, property.floor) ? `${formatFloorLabel(property.floor_label, property.floor)}${property.building_floors ? ` din ${property.building_floors}` : ""}` : ""),
    },
    { label: "Compartimentare", value: property.layout ?? "" },
    { label: "An construcție", value: property.build_year ? String(property.build_year) : "" },
  ].filter((item) => item.value);

  const transactionLabel = property.for_sale && property.for_rent
    ? "Vânzare și închiriere"
    : property.for_rent || property.transaction_kind === "rent"
      ? "Închiriere"
      : "Vânzare";
  const salePrice = property.sale_price ?? (property.for_sale ? property.price : null);
  const rentPrice = property.rent_price ?? (property.for_rent || property.transaction_kind === "rent" ? property.price : null);
  const pricePerSqm = usableSurface && salePrice ? Math.round(salePrice / usableSurface) : null;
  const locationLabel = cleanLocation(property.district, property.city);
  const portalCells = portalMatrix.data?.properties[id] ?? [];
  const publishedPortals = portalCells.filter((cell) => cell.state === "published" || cell.state === "in_feed").length;
  const currentNeighborIndex = neighbors.findIndex((row) => row.id === id);
  const previousProperty = currentNeighborIndex > 0 ? neighbors[currentNeighborIndex - 1] : null;
  const nextProperty = currentNeighborIndex >= 0 ? neighbors[currentNeighborIndex + 1] : null;

  /**
   * Fișa de proprietate: PDF local cu fotografii publicabile și branding.
   */
  const printSummary = async (audience: "client" | "agent") => {
    if (printingRef.current) return;
    printingRef.current = true;
    setGeneratingPdf(audience);
    setReadyPdf(null);

    try {
      const { data: rows, error } = await supabase
        .from("property_images")
        .select("url,storage_path,position,is_primary,is_confidential")
        .eq("property_id", id)
        .eq("is_confidential", false)
        .order("position", { ascending: true });
      if (error) throw error;
      const sorted = rows ?? [];
      const paths = sorted.map((r) => r.storage_path).filter((v): v is string => Boolean(v));
      const signed = paths.length ? await signedUrls(MEDIA_BUCKET, paths) : {};
      const photos = sorted
        .map((r) => (r.storage_path ? signed[r.storage_path] : null) ?? r.url ?? null)
        .filter((v): v is string => Boolean(v));
      const contactAgent = responsibleAgent ?? user?.profile ?? null;
      const agentPhotoUrl = contactAgent?.avatar_url
        ? await signedUrl(AVATAR_BUCKET, contactAgent.avatar_url, 3600)
        : null;

      const pdf = await generatePropertySheetPdf(
        buildPresentationHtml(brandingFromOrg(user?.organization, agencyLogoUrl), {
          title: property.title,
          location: [property.address, property.district, property.city].filter(Boolean).join(", "),
          price: property.for_sale && property.for_rent
            ? `Vânzare: ${withPlusVat(formatMoney(salePrice, property.currency), property)} · Închiriere: ${withPlusVat(formatMoney(rentPrice, property.currency), property)}`
            : withPlusVat(formatMoney(property.price, property.currency), property),
          specs: presentationSpecs,
          description: property.description,
          photos,
          allPhotos: includeAllPhotos,
          audience,
          template: selectedSheetTemplate,
          agent: {
            name: contactAgent?.full_name ?? null,
            phone: contactAgent?.phone ?? null,
            email: contactAgent?.email ?? user?.email ?? null,
            photoUrl: agentPhotoUrl,
          },
        }),
        { allPhotos: includeAllPhotos },
      );
      setReadyPdf(pdf);
      if (!matchMedia("(pointer: coarse)").matches) {
        await downloadPropertySheet(pdf, property.reference);
        toast.success("Fișa de proprietate a fost descărcată.");
      }
    } catch (e) {
      toast.error(`PDF-ul nu a putut fi generat. ${e instanceof Error ? e.message : "Încearcă din nou."}`);
    } finally {
      printingRef.current = false;
      setGeneratingPdf(null);
    }
  };

  // Coordonatele arătate în panoul read-only: exacte sau zona aproximativă.
  const mapCoords = publicCoords(property);

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4 max-md:grid-cols-1">
        <PropertySheetHeader
          reference={property.reference ?? "Fără referință"}
          title={property.title}
          status={<><StatusBadge tone={propertyStatusTone[property.status]} dot>{propertyStatusLabels[property.status]}</StatusBadge>{property.development_id ? <DevelopmentBadge id={property.development_id} name={developmentList.find((d) => d.id === property.development_id)?.name} /> : null}<PropertyCloneContext property={property} names={developmentList} /><PropertyCollaborationImportNote propertyId={property.id} /></>}
          percent={completeness?.percent ?? 0}
          actions={<>
            {editing ? <StatusButton type="submit" form="property-details-form" variant="outline" pending={save.isPending} failed={save.isError}>Salvează</StatusButton> : null}
            <StatusButton className="bg-gold text-gold-foreground hover:bg-gold/90" pending={publish.isPending} failed={publish.isError} pendingLabel="Se publică…" disabled={save.isPending} onClick={() => publish.mutate()}>Publică</StatusButton>
          </>}
        />
        <div className="flex shrink-0 gap-2">
          {previousProperty ? (
            <Button variant="outline" size="compact" className="max-sm:size-11 max-sm:p-0" asChild>
              <Link to="/app/properties/$id" params={{ id: previousProperty.id }} aria-label={`Anterior: ${previousProperty.reference ?? "proprietatea anterioară"}`}>
                <ChevronLeft aria-hidden /> <span className="max-sm:hidden">{previousProperty.reference ?? "Anterior"}</span>
              </Link>
            </Button>
          ) : null}
          {nextProperty ? (
            <Button variant="outline" size="compact" className="max-sm:size-11 max-sm:p-0" asChild>
              <Link to="/app/properties/$id" params={{ id: nextProperty.id }} aria-label={`Următor: ${nextProperty.reference ?? "proprietatea următoare"}`}>
                <span className="max-sm:hidden">{nextProperty.reference ?? "Următor"}</span> <ChevronRight aria-hidden />
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <header className="panel overflow-hidden px-6 py-6 sm:px-7">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-6 max-md:grid-cols-1">
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <StatusBadge tone={propertyStatusTone[property.status]} dot>{propertyStatusLabels[property.status]}</StatusBadge>
              <StatusBadge tone="warning">{transactionLabel}</StatusBadge>
              <StatusBadge tone="neutral">{publishedPortals ? `Publicat pe ${publishedPortals} portaluri` : "Nepublicat"}</StatusBadge>
              {property.negotiable ? <StatusBadge tone="info">Negociabil</StatusBadge> : null}
              {property.collaboration ? <StatusBadge tone="primary">{property.collab_commission_percent ? `Colaborare · ${property.collab_commission_percent}%` : "Colaborare"}</StatusBadge> : null}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              {locationLabel ? <span className="inline-flex items-center gap-1"><MapPin className="size-4" aria-hidden />{locationLabel}</span> : null}
              {property.reference ? <><span aria-hidden>·</span><span>{property.reference}</span></> : null}
              {responsibleAgent?.full_name ? <><span aria-hidden>·</span><span>Agent: {responsibleAgent.full_name}</span></> : null}
            </div>
          </div>
          <div className="text-right max-md:text-left">
            {salePrice ? <p className="font-sans text-[26px] leading-none font-extrabold md:text-[32px]">{withPlusVat(formatMoney(salePrice, property.sale_currency ?? property.currency), property)}</p> : null}
            {rentPrice ? <p className={salePrice ? "mt-2 font-sans text-[18px] font-bold" : "font-sans text-[26px] leading-none font-extrabold md:text-[32px]"}>{withPlusVat(formatMoney(rentPrice, property.rent_currency ?? property.currency), property)} <span className="font-sans text-base font-normal text-muted-foreground">/ lună</span></p> : null}
            {usableSurface ? <p className="mt-3 text-sm text-muted-foreground">{pricePerSqm ? `${formatNumber(pricePerSqm)} €/m² · ` : ""}{formatNumber(usableSurface)} m² utili</p> : null}
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-5" data-tour="property-actions">
          {editing ? <Button variant="outline" onClick={() => setEditing(false)}>Anulează</Button> : <Button variant="outline" data-tour="property-edit-button" onClick={() => { startEdit(); if (!INLINE_EDIT_TABS.has(tab)) setTab("overview"); }}><Pencil /> Editează</Button>}
          <span className="max-md:hidden" title={offerSendReason(property) ?? undefined}><Button variant="outline" disabled={Boolean(offerSendReason(property))} onClick={() => setSendOfferOpen(true)}><Share2 /> Trimite oferta</Button></span>
          <span className="max-md:hidden" title={neutralOfferReason(property) ?? undefined}><Button variant="outline" disabled={Boolean(neutralOfferReason(property))} onClick={() => setCollaboratorOfferOpen(true)}><Share2 /> Trimite unui colaborator</Button></span>
          {offerSendReason(property) ? <span className="text-xs text-muted-foreground max-md:hidden">{offerSendReason(property)}</span> : null}
          <Button variant="outline" onClick={() => setCheckOpen(true)}><ListChecks /> Verifică anunțul</Button>
          <Button variant="outline" data-tour="property-viewing" onClick={() => setActivityDialog({ open: true, kind: "viewing" })}><CalendarPlus /> Programează vizionare</Button>
          <Button variant="outline" className="max-md:hidden" onClick={() => setActivityDialog({ open: true, kind: "call" })}>Adaugă activitate</Button>
          <Button variant="outline" className="max-md:hidden" onClick={() => setTab("acp")}><BarChart3 /> Analiză comparativă de piață (ACP)</Button>
          <Button variant="outline" className="max-md:hidden" asChild><Link to="/app/comisioane" search={{ nou: true, proprietate: id }}>Adaugă comision</Link></Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="icon" variant="outline" aria-label="Mai multe acțiuni" data-tour="property-more"><MoreHorizontal /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-w-[calc(100vw-1rem)]">
              <div className="md:hidden" data-mobile-actions>
                <DropdownMenuItem disabled={Boolean(offerSendReason(property))} onClick={() => setSendOfferOpen(true)}><Share2 /> Trimite oferta</DropdownMenuItem>
                {offerSendReason(property) ? <p className="px-2 pb-1.5 text-xs text-muted-foreground">{offerSendReason(property)}</p> : null}
                <DropdownMenuItem disabled={Boolean(neutralOfferReason(property))} onClick={() => setCollaboratorOfferOpen(true)}><Share2 /> Trimite unui colaborator</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setActivityDialog({ open: true, kind: "call" })}><CalendarPlus /> Adaugă activitate</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTab("acp")}><BarChart3 /> Analiză comparativă de piață (ACP)</DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/app/comisioane" search={{ nou: true, proprietate: id }}>Adaugă comision</Link></DropdownMenuItem>
                <DropdownMenuSeparator />
              </div>
              {canDeleteProperty(user, property) ? <ClonePropertyMenuItem onRequest={() => cloneProperty(id)} /> : null}
              <DropdownMenuItem onClick={() => { setReadyPdf(null); setIncludeAllPhotos(true); setPresentationDialogOpen(true); }}><Download /> Generează fișa de proprietate</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setAddClientOpen(true)}><UserPlus /> Adaugă client</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Status</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {Object.entries(propertyStatusLabels).map(([key, label]) => <DropdownMenuItem key={key} onClick={() => isWithdrawStatus(key) ? setPendingStatus(key as "sold" | "rented" | "archived") : changeStatus.mutate(key)}>{label}</DropdownMenuItem>)}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSeparator />
              {property.status === "archived" ? <DropdownMenuItem onClick={() => unarchive.mutate()}>Dezarhivează</DropdownMenuItem> : <DropdownMenuItem onClick={() => setArchiveOpen(true)}>Arhivează</DropdownMenuItem>}
              {canDeleteProperty(user, property) ? <><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDeleteOpen(true)}>Șterge anunțul</DropdownMenuItem></> : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <StatusChangeDialog
        propertyIds={[id]}
        status={pendingStatus}
        statusLabel={pendingStatus ? (propertyStatusLabels[pendingStatus] ?? pendingStatus) : ""}
        pending={changeStatus.isPending}
        onCancel={() => setPendingStatus(null)}
        onConfirm={() => pendingStatus && changeStatus.mutate(pendingStatus)}
      />
      <ArchivePropertyDialog
        propertyId={id}
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        onArchived={() => navigate({ to: "/app/properties" })}
      />
      <DeletePropertyDialog
        propertyId={id}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={() => navigate({ to: "/app/properties" })}
      />

      <ListingCheckDialog open={checkOpen} onOpenChange={setCheckOpen} propertyIds={[id]} onGo={onCheckIssue} onApply={onApplySuggestion} />
      <Tabs value={tab} onValueChange={setTab}>
        <div className="sticky top-14 z-20 -mx-1 bg-background sm:top-16">
        <div ref={tabsBarRef} onScroll={updateTabsRightFade} className="scrollbar-hidden overflow-x-auto px-1" data-property-tabs-bar>
        <TabsList className="h-auto w-max min-w-full justify-start gap-1 rounded-none border-b border-border bg-transparent p-0" aria-label="Secțiunile proprietății" data-tour="property-tabs">
          {[
            ["agent", "Agent"],
            ["location", "Localizare"],
            ["description", "Descriere"],
            ["price", "Preț"],
            ["overview", "Caracteristici"],
            ["media", `Fotografii (${data?.imageCount ?? 0})`],
            ["publishing", `Promovare (${publishedPortals}/${portalCells.length})`],
            ["matching", `Matching (${matches.length + leadMatches.length})`],
            ["documents", "Documente"],
            ["acp", "ACP"],
            ["history", "Istoric"],
            ["owner-reports", "Rapoarte proprietar"],
          ].map(([value, label]) => (
            <TabsTrigger
              key={value}
              value={value as string}
              data-tour={`property-tab-${value}`}
              className="-mb-px rounded-none border-0 border-b-2 border-transparent bg-transparent px-3 py-2.5 text-[15px] font-normal text-muted-foreground shadow-none hover:text-foreground data-[state=active]:border-gold data-[state=active]:bg-transparent data-[state=active]:font-bold data-[state=active]:text-foreground data-[state=active]:shadow-none"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        </div>
        {tabsShowRightFade ? <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background via-background/75 to-transparent" /> : null}
        </div>

        <TabsContent value="agent" className="space-y-6">
          <section className="rounded-[14px] border border-border bg-card p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-sans text-base font-bold">Agent</h2>
              {user?.isAdmin && property ? <Button size="sm" variant="outline" onClick={() => setReassignOpen(true)}>Schimbă agentul</Button> : null}
            </div>
            {responsibleAgent ? <div className="mt-4 flex items-center gap-3"><UserAvatar name={responsibleAgent.full_name} path={responsibleAgent.avatar_url} className="size-11 shrink-0" /><div className="min-w-0"><p className="truncate text-sm font-semibold">{responsibleAgent.full_name}</p><p className="truncate text-[13px] text-muted-foreground">{[responsibleAgent.job_title, responsibleAgent.phone].filter(Boolean).join(" · ") || "Agent"}</p></div></div> : <p className="mt-3 text-xs text-muted-foreground">Niciun agent asignat.</p>}
          </section>
          {user?.isAdmin && property ? (
            <ReassignPropertiesDialog
              open={reassignOpen}
              onOpenChange={setReassignOpen}
              title="Schimbă agentul"
              candidates={orgMembers}
              excludeUserId={property.assigned_to}
              loadIds={async () => [property.id]}
              onDone={() => {
                queryClient.invalidateQueries({ queryKey: ["property", id] });
                queryClient.invalidateQueries({ queryKey: ["properties"] });
                queryClient.invalidateQueries({ queryKey: ["property-responsible-agent"] });
                queryClient.invalidateQueries({ queryKey: ["property-publish-jobs"] });
                queryClient.invalidateQueries({ queryKey: ["property-portals-selection"] });
              }}
            />
          ) : null}
          <OwnerReportSettingsCard propertyId={id} />
        </TabsContent>

        <TabsContent value="location" className="space-y-4">
          {editing ? <HintedForm id="property-location-form" className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            if (!hasTransactionSelection(tx)) {
              toast.error("Alege tipul tranzacției: de vânzare, de închiriere sau ambele.");
              return;
            }
            save.mutate(buildEditPatch());
          }}>
              <FormSection title="Localizare">
                {locationDevelopmentId && locationDevelopment ? <DevelopmentLocationNote development={locationDevelopment} inherits={inheritsLocation} linking={linkingToDevelopment} /> : null}
                <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,552px)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-3 [&>div]:grid [&>div]:min-w-0 [&>div]:gap-x-3 [&>div]:gap-y-1 [&>div]:space-y-0 sm:[&>div]:grid-cols-[120px_minmax(0,420px)] [&_label]:self-center [&_label]:text-left [&_input]:h-10 [&_select]:h-10 [&>div>p]:min-w-0 sm:[&>div>p]:col-start-2 [&>div>div]:min-w-0">
                  <LocationPicker
                    showDistrictHint={false}
                    idPrefix="edit"
                    disabled={inheritsLocation}
                    value={location}
                    onChange={setLocation}
                    onPostalCode={(code) => setDraft((d) => ({ ...d, postal_code: code ?? "" }))}
                  />
                  <div className="space-y-2">
                    <Label htmlFor="district">Zonă</Label>
                    <Input
                      id="district"
                      disabled={inheritsLocation}
                      value={draft.district ?? ""}
                      onChange={(e) => setDraft((d) => ({ ...d, district: e.target.value }))}
                    />
                    <p className="text-xs leading-5 text-muted-foreground">Cartierele și ansamblurile (ex. Militari Residence) se trec în câmpul „Zonă / cartier”.</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="address">Adresă</Label>
                    <Input
                      id="address"
                      disabled={inheritsLocation}
                      value={draft.address ?? ""}
                      onChange={(e) => setDraft((d) => ({ ...d, address: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="postal_code">Cod poștal</Label>
                    <Input
                      id="postal_code"
                      inputMode="numeric"
                      value={draft.postal_code ?? ""}
                      onChange={(e) => setDraft((d) => ({ ...d, postal_code: e.target.value }))}
                    />
                    {(draft.postal_code ?? "").trim() === (property.postal_code ?? "").trim() &&
                     postalCodeHint(property.postal_code_source) ? (
                      <p className="text-xs text-muted-foreground">
                        {postalCodeHint(property.postal_code_source)}
                      </p>
                    ) : null}
                  </div>
                </div>
                <fieldset disabled={inheritsLocation} className="min-w-0 disabled:pointer-events-none"><PropertyLocationMap
                  layout="side"
                  idPrefix="edit"
                  seed={property.id}
                  lat={coords?.lat ?? null}
                  lng={coords?.lng ?? null}
                  precise={locationPrecise}
                  addressParts={[
                    draft.address,
                    draft.district,
                    location.localityName || draft.city,
                    location.countyName,
                  ]}
                  onCoordsChange={setCoords}
                  onPreciseChange={setLocationPrecise}
                /></fieldset>
                </div>
              </FormSection>

            <div data-bottom-save-bar className={FORM_ACTIONS_BAR}>
              <Button type="button" variant="ghost" className="w-full sm:w-auto" onClick={() => setEditing(false)}>Anulează</Button>
              <StatusButton type="submit" className="w-full sm:w-auto" pending={save.isPending} failed={save.isError} data-tour="edit-save">Salvează</StatusButton>
            </div>
          </HintedForm> : <FormSection title="Localizare">
            <DevelopmentSelect orgId={property.organization_id} value={property.development_id} />
            <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,552px)_minmax(0,1fr)]">
            <dl className="min-w-0 space-y-3">
              {[
                ["Județ", property.county],
                ["Localitate", property.city],
                ["Zonă", property.district],
                ["Stradă / adresă", property.street || property.address],
                ["Număr", property.street_number],
                ["Cod poștal", property.postal_code],
              ].map(([label, value]) => <div key={label} className="grid min-w-0 grid-cols-1 gap-x-3 gap-y-1 text-[15px] sm:grid-cols-[120px_minmax(0,420px)]"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 break-words">{value || "—"}</dd></div>)}
            </dl>
            <div className="min-w-0 space-y-3">
            <p className="text-sm font-medium">Poziția pe hartă</p>
            {mapCoords ? <PropertyMapClient lat={mapCoords.lat} lng={mapCoords.lng} precise={mapCoords.precise} seed={property.id} className="h-[300px] w-full overflow-hidden rounded-[12px] border border-border sm:h-[420px]" /> : <div className="flex h-[300px] items-center justify-center rounded-[12px] border border-border bg-muted p-4 text-center sm:h-[420px] text-sm text-muted-foreground">Nu există coordonate GPS pentru această proprietate.</div>}
            {mapCoords && !mapCoords.precise ? <p className="text-xs text-muted-foreground">Hartă estimativă — zonă de aproximativ {APPROX_RADIUS_M} m.</p> : null}
            </div>
            </div>
            {inheritsLocation && locationDevelopment ? <p className="text-sm text-muted-foreground" data-testid="inherited-location-read">{inheritedLocationReadNote(locationDevelopment.name.trim())} · <Link to="/app/developments/$id" params={{ id: locationDevelopment.id }} className="font-medium text-primary underline-offset-2 hover:underline">Deschide ansamblul</Link></p> : null}
          </FormSection>}
        </TabsContent>

        <TabsContent value="description" className="space-y-4">
          {editing ? <HintedForm id="property-description-form" className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            if (!hasTransactionSelection(tx)) {
              toast.error("Alege tipul tranzacției: de vânzare, de închiriere sau ambele.");
              return;
            }
            save.mutate(buildEditPatch());
          }}>
            <PropertyTitleDescriptionPanel
                stacked
                title={draft.title ?? ""}
                description={draft.description ?? ""}
                onTitle={(v) => setDraft((d) => ({ ...d, title: v }))}
                onDescription={(v) => setDraft((d) => ({ ...d, description: v }))}
                descriptionAction={<DescriptionAiButton title={draft.title ?? ""} description={draft.description ?? ""} propertyId={id}
                  getValues={() => ({ ...details, title: draft.title, city: location.localityName || draft.city, county: location.countyName || property.county, district: draft.district, address: draft.address,
                    transaction_kind: tx.for_sale && tx.for_rent ? "sale_and_rent" : tx.for_sale ? "sale" : tx.for_rent ? "rent" : "",
                    sale_price: tx.for_sale ? tx.sale_price : null, sale_currency: tx.sale_currency, rent_price: tx.for_rent ? tx.rent_price : null, rent_currency: tx.rent_currency })}
                  onApply={value => setDraft(d => ({ ...d, ...value }))} />}
              />

            <div data-bottom-save-bar className={FORM_ACTIONS_BAR}>
              <Button type="button" variant="ghost" className="w-full sm:w-auto" onClick={() => setEditing(false)}>Anulează</Button>
              <StatusButton type="submit" className="w-full sm:w-auto" pending={save.isPending} failed={save.isError} data-tour="edit-save">Salvează</StatusButton>
            </div>
          </HintedForm> : <FormSection title="Descriere și Titlu">
            <h2 className="font-sans text-lg font-bold">{property.title || "—"}</h2>
            <p className="min-w-0 whitespace-pre-wrap break-words text-[15px] leading-6">{property.description || "Fără descriere."}</p>
          </FormSection>}
        </TabsContent>

        <TabsContent value="price" className="space-y-4">
          {editing ? <HintedForm id="property-price-form" className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            if (!hasTransactionSelection(tx)) {
              toast.error("Alege tipul tranzacției: de vânzare, de închiriere sau ambele.");
              return;
            }
            save.mutate(buildEditPatch());
          }}>
              <div data-tour="edit-transaction">
              <FormSection
                title="Tranzacție și preț"
                description="Alege vânzare, închiriere sau ambele."
              >
                <PropertyTransactionFields idPrefix="edit" value={tx} onChange={setTx} />
                <div className="grid gap-4 md:grid-cols-3">
                  <PropertyCommissionField id="edit-commission" value={draft.commission ?? ""} onChange={(value) => setDraft((d) => ({ ...d, commission: value }))}
                    forSale={tx.for_sale} forRent={tx.for_rent} agency={user?.organization} />
                </div>
              </FormSection>
              </div>

            <div data-bottom-save-bar className={FORM_ACTIONS_BAR}>
              <Button type="button" variant="ghost" className="w-full sm:w-auto" onClick={() => setEditing(false)}>Anulează</Button>
              <StatusButton type="submit" className="w-full sm:w-auto" pending={save.isPending} failed={save.isError} data-tour="edit-save">Salvează</StatusButton>
            </div>
          </HintedForm> : <FormSection title="Tranzacție și preț">
            <dl className="space-y-3 sm:space-y-1.5">
              {[
                ["Preț vânzare", salePrice ? withPlusVat(formatMoney(salePrice, property.sale_currency ?? property.currency ?? "EUR"), property) : ""],
                ["Preț / m²", pricePerSqm ? `${formatNumber(pricePerSqm)} €/m²` : ""],
                ["Preț închiriere", rentPrice ? withPlusVat(formatMoney(rentPrice, property.rent_currency ?? property.currency ?? "EUR"), property) : ""],
                ["Negociabil", property.negotiable ? "Da" : "Nu"],
                ["Comision", property.commission?.trim() ? property.commission : <PropertyCommissionHint key="hint" commission={property.commission} forSale={property.for_sale} forRent={property.for_rent} agency={user?.organization} className="sm:text-[15px]" />],
                ["Colaborare", property.collaboration ? (property.collab_commission_percent ? `Da · ${property.collab_commission_percent}%` : "Da") : "Nu"],
              ].map(([label, value]) => <div key={String(label)} className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[15px] sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"><dt className="text-[13px] text-muted-foreground sm:text-right sm:text-[15px] sm:text-foreground">{label}</dt><dd className="min-w-0 break-words">{value || "—"}</dd></div>)}
            </dl>
          </FormSection>}
        </TabsContent>

        <TabsContent value="overview" className="space-y-6" data-tour="property-overview">
          {editing ? (
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
            {completeness ? <aside className="min-w-0 lg:sticky lg:top-[7.5rem] lg:order-last">
              <PropertyCompletenessCard result={completeness} onItem={onCompletenessItem} />
            </aside> : null}
            <AiFieldMarksContext.Provider value={aiMarks}>
            <HintedForm
              id="property-details-form"
              className="min-w-0 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!hasTransactionSelection(tx)) {
                  toast.error("Alege tipul tranzacției: de vânzare, de închiriere sau ambele.");
                  return;
                }
                save.mutate(buildEditPatch());
              }}
            >
              <ListingAutofillCard
                mode="edit"
                propertyId={id}
                portalCells={portalMatrix.data?.properties[id] ?? []}
                onCorrection={(correction) => {
                  if (inheritsLocation && ["city", "district", "address"].includes(correction.key)) return false;
                  return applyAutofillCorrection(correction, autofillSetters, currentAutofillValues(details, { title: draft.title, description: draft.description, city: draft.city, district: draft.district, address: draft.address }, tx));
                }}
                onProposal={(p, append) => {
                  const { proposal, keys } = applyAutofillProposal(withoutInheritedLocation(p, inheritsLocation), autofillSetters, editAutofillCurrent());
                  setAiMarked((marked) => (append ? [...new Set([...marked, ...keys])] : keys));
                  return proposal;
                }}
                marked={aiMarked}
                onRemoveField={(key) => { clearAutofillField(key, autofillSetters); setAiMarked((m) => m.filter((k) => k !== key)); }}
                onAcceptAll={() => setAiMarked([])}
                missing={(completeness?.items ?? []).filter((item) => !item.done).map((item) => item.label)}
                formContext={() => ({ title: draft.title, description: draft.description, known: { ...autofillKnownValues(editAutofillCurrent()), ...knownTransaction(tx) }, location: {
                  propertyId: id, address: draft.address, city: location.localityName || draft.city, lat: coords?.lat, lng: coords?.lng,
                  localitySirutaCode: location.localitySirutaCode ?? undefined,
                } })}
              />
              <PropertyFormLayout
                aside={<>
                  <PropertyMainPhoto propertyId={id} title={property.title} />
                  <div className="space-y-1.5 text-[15px]">
                    <DevelopmentSelect orgId={property.organization_id} value={draft.development_id} onChange={value => setDraft(d => ({ ...d, development_id: value ?? "" }))} />
                    <FormRow htmlFor="edit-status" label="Status">
                      <Select value={property.status} onValueChange={(key) => isWithdrawStatus(key) ? setPendingStatus(key as "sold" | "rented" | "archived") : changeStatus.mutate(key)}>
                        <SelectTrigger id="edit-status" className="h-10 rounded-[10px] text-[15px]"><SelectValue /></SelectTrigger>
                        <SelectContent>{Object.entries(propertyStatusLabels).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
                      </Select>
                    </FormRow>
                    <PropertyResponsibleAgentField canEdit={canReassign} value={draftAgent}
                      name={responsibleAgent?.full_name} candidates={orgMembers} onChange={setDraftAgent} />
                  </div>
                  <dl className="space-y-1.5 border-t border-border pt-3 text-[15px]">
                    {salePrice ? <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"><dt className="text-[13px] text-muted-foreground sm:text-right sm:text-[15px] sm:text-foreground">Preț vânzare</dt><dd>{withPlusVat(formatMoney(salePrice, property.sale_currency ?? property.currency ?? "EUR"), property)}{pricePerSqm ? ` sau ${formatNumber(pricePerSqm)} €/m²` : ""}</dd></div> : null}
                    {rentPrice ? <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"><dt className="text-[13px] text-muted-foreground sm:text-right sm:text-[15px] sm:text-foreground">Preț închiriere</dt><dd>{withPlusVat(formatMoney(rentPrice, property.rent_currency ?? property.currency ?? "EUR"), property)}</dd></div> : null}
                    <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"><dt className="text-[13px] text-muted-foreground sm:text-right sm:text-[15px] sm:text-foreground">Adăugată la</dt><dd>{formatDateTime(property.created_at)}</dd></div>
                    <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"><dt className="text-[13px] text-muted-foreground sm:text-right sm:text-[15px] sm:text-foreground">Modificată la</dt><dd>{formatDateTime(property.updated_at)}</dd></div>
                  </dl>
                </>}
                details={<div data-tour="edit-details">
                  <PropertyDetailsFields
                    idPrefix="edit"
                    value={details}
                    errors={showLandErrors ? landRequiredErrors(details) : undefined}
                    onChange={(patch) => {
                      Object.keys(patch).forEach((key) => chosenDetails.current.add(key));
                      setDetails((d) => ({ ...d, ...patch }));
                    }}
                  />
                </div>}
              >


              {hideInternalNote ? null : <FormSection
                title="Note interne"
                description="Nu se publică pe site sau pe portaluri."
              >
                <div className="space-y-2">
                  <Label htmlFor="internal_notes">Note interne</Label>
                  <Textarea
                    id="internal_notes"
                    rows={3}
                    value={draft.internal_notes ?? ""}
                    onChange={(e) => setDraft((d) => ({ ...d, internal_notes: e.target.value }))}
                  />
                </div>
              </FormSection>}
              </PropertyFormLayout>

              <div data-bottom-save-bar className={FORM_ACTIONS_BAR}>
                <Button type="button" variant="ghost" className="w-full sm:w-auto" onClick={() => setEditing(false)}>
                  Anulează
                </Button>
                <StatusButton type="submit" className="w-full sm:w-auto" pending={save.isPending} failed={save.isError} data-tour="edit-save">
                  Salvează
                </StatusButton>
              </div>
            </HintedForm>
            </AiFieldMarksContext.Provider>
            </div>
          ) : null}

          {!editing ? (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_352px]">
              <div className="min-w-0 space-y-5">
                <PropertyHeroGallery propertyId={id} title={property.title} onAddPhotos={() => setTab("media")} />

                {primaryFacts.length > 0 ? (
                  <section className="panel grid grid-cols-2 overflow-hidden md:grid-cols-3 xl:grid-cols-6" aria-label="Date principale">
                    {primaryFacts.map((fact, index) => (
                      <div key={fact.label} className={`px-4 py-4 ${index > 0 ? "border-l border-border" : ""}`}>
                        <p className="text-xs text-muted-foreground">{fact.label}</p>
                        <p className="mt-1 text-lg font-bold">{fact.value}</p>
                      </div>
                    ))}
                  </section>
                ) : null}

                <section className="panel p-5 sm:p-6">
                  <h2 className="text-[21px] leading-tight">Descriere</h2>
                  <p className={`mt-4 text-sm leading-6 whitespace-pre-line text-muted-foreground ${descriptionExpanded ? "" : "line-clamp-8"}`}>
                    {property.description || "Nu există descriere."}
                  </p>
                  {property.description ? <Button type="button" variant="link" className="mt-3 p-0" onClick={() => setDescriptionExpanded((value) => !value)}>{descriptionExpanded ? "Restrânge descrierea" : "Citește toată descrierea"}</Button> : null}
                  {property.internal_notes && !hideInternalNote ? (
                    <div className="mt-5 rounded-xl bg-muted p-4 text-sm">
                      <p className="font-bold">Note interne (vizibile doar în CRM)</p>
                      <p className="mt-1 whitespace-pre-line text-muted-foreground">{property.internal_notes}</p>
                    </div>
                  ) : null}
                </section>

                <section className="panel p-5 sm:p-6">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
                    <h2 className="text-[21px] leading-tight">Locație</h2>
                    <p className="max-w-md text-right text-sm text-muted-foreground">{[property.address, locationLabel].filter(Boolean).join(", ")}</p>
                  </div>
                  {mapCoords ? <PropertyMapClient lat={mapCoords.lat} lng={mapCoords.lng} precise={mapCoords.precise} seed={property.id} className="mt-4 h-[220px] w-full overflow-hidden rounded-xl border border-border" /> : <div className="mt-4 flex h-[220px] items-center justify-center rounded-xl border border-border bg-muted text-sm text-muted-foreground">Nu există coordonate GPS pentru această proprietate.</div>}
                  {mapCoords && !mapCoords.precise ? <p className="mt-2 text-xs text-muted-foreground">Hartă estimativă — zonă de aproximativ {APPROX_RADIUS_M} m.</p> : null}
                </section>

                {(specs.length > 0 || legacyFeatures.length > 0) ? (
                  <section className="panel p-5 sm:p-6">
                    <h2 className="text-[21px] leading-tight">Specificații</h2>
                    <dl className="mt-4 grid gap-x-6 sm:grid-cols-2">
                      {(specsExpanded ? specs : specs.slice(0, 8)).map((spec) => (
                        <div key={spec.label} className="flex items-center justify-between gap-4 border-b border-border py-3 text-sm">
                          <dt className="text-muted-foreground">{spec.label}</dt>
                          <dd className="text-right font-bold">{spec.value}</dd>
                        </div>
                      ))}
                    </dl>
                    {specsExpanded && legacyFeatures.length > 0 ? <div className="mt-5 flex flex-wrap gap-2">{legacyFeatures.map((item, index) => <span key={`${item}-${index}`} className="rounded-full border border-border bg-muted px-3 py-1 text-xs">{item}</span>)}</div> : null}
                    {(specs.length > 8 || legacyFeatures.length > 0) ? <Button type="button" variant="link" className="mt-4 p-0" onClick={() => setSpecsExpanded((value) => !value)}>{specsExpanded ? "Restrânge caracteristicile" : "Vezi toate caracteristicile"}</Button> : null}
                  </section>
                ) : null}

                {hasFeatureSections ? <PropertyFeatureSections value={property} idPrefix="read-features" /> : null}

              </div>

              <aside className="space-y-4">
                {completeness ? <PropertyCompletenessCard compact result={completeness} onItem={onCompletenessItem} /> : null}
                <section className="panel px-5 py-[18px]">
                  <div className="flex items-center justify-between gap-3"><h2 className="font-sans text-base font-bold">Pe portaluri</h2><span className="text-sm text-muted-foreground">{publishedPortals} din {portalCells.length} activate</span></div>
                  {portalCells.length > 0 ? <ul className="mt-4 space-y-3">{portalCells.map((cell) => { const state = portalState(cell); return <li key={cell.portalId} className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0 truncate font-medium">{cell.portalName}</span><span className="flex shrink-0 items-center gap-2"><StatusBadge tone={state.tone} dot>{state.label}</StatusBadge>{cell.promoted ? <StatusBadge tone="warning">Promovat</StatusBadge> : null}</span></li>; })}</ul> : <p className="mt-3 text-sm text-muted-foreground">Niciun portal activat pentru agenție.</p>}
                  <Button variant="outline" className="mt-4 w-full" onClick={() => setTab("publishing")}>Gestionează publicarea</Button>
                </section>

                <section className="panel px-5 py-[18px]">
                  <h2 className="font-sans text-base font-bold">Următorul pas</h2>
                  {upcoming ? <div className="mt-3 text-sm"><p className="font-bold">{upcoming.title}</p><p className="mt-1 text-muted-foreground">{formatDateTime(upcoming.starts_at)}</p></div> : <p className="mt-3 text-sm text-muted-foreground">Nicio activitate programată pentru această proprietate.</p>}
                  <div className="mt-4 grid gap-2"><Button variant="soft" onClick={() => setActivityDialog({ open: true, kind: "viewing" })}>Programează vizionare</Button><Button variant="outline" onClick={() => setActivityDialog({ open: true, kind: "call" })}>Adaugă activitate</Button></div>
                </section>

                <section className="panel px-5 py-[18px]">
                  <h2 className="font-sans text-base font-bold">Interes</h2>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button type="button" variant="outline" onClick={() => navigate({ href: `/app/leads?proprietate=${id}` })} className="h-auto items-start p-3 text-left"><span><span className="block text-[22px] font-bold">{activeLeads.length}</span><span className="text-xs font-normal text-muted-foreground">Lead-uri active</span></span></Button>
                    <Button type="button" variant="outline" onClick={() => setTab("matching")} className="h-auto items-start p-3 text-left"><span><span className="block text-[22px] font-bold">{matches.length}</span><span className="text-xs font-normal text-muted-foreground">Cereri compatibile</span></span></Button>
                  </div>
                  {matches.length > 0 ? <div className="mt-4"><p className="text-sm font-bold">Top potriviri</p><ul className="mt-2 space-y-2">{matches.slice(0, 3).map(({ request, match }) => <li key={request.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{request.title}</span><StatusBadge tone={matchTone(match.score)}>{match.score}%</StatusBadge></li>)}</ul></div> : null}
                </section>

                <section className="panel px-5 py-[18px]">
                  <div className="flex items-center justify-between gap-3"><h2 className="font-sans text-base font-bold">Contacte</h2>{ownerContact ? <StatusBadge tone="neutral">Proprietar</StatusBadge> : null}</div>
                  <PropertyCaptureSource propertyId={property.id} />
                  {ownerContact ? <><div className="mt-3 text-sm"><Link to="/app/contacts/$id" params={{ id: ownerContact.id }} className="font-bold hover:text-primary">{ownerContact.first_name} {ownerContact.last_name}</Link><p className="mt-1 text-muted-foreground">{ownerContact.phone ?? "Fără telefon"}</p></div><div className="mt-4 grid grid-cols-2 gap-2">{ownerContact.phone ? <Button variant="outline" asChild><a href={`tel:${ownerContact.phone}`}><Phone /> Sună</a></Button> : null}{(ownerContact.whatsapp ?? ownerContact.phone) ? <Button variant="outline" asChild><WhatsappLink href={`https://wa.me/${(ownerContact.whatsapp ?? ownerContact.phone ?? "").replace(/[^\d]/g, "")}`} contactId={ownerContact.id} phone={ownerContact.whatsapp ?? ownerContact.phone} clientName={`${ownerContact.first_name} ${ownerContact.last_name}`.trim()}><WhatsappIcon /> WhatsApp</WhatsappLink></Button> : null}</div></> : <><p className="mt-3 text-sm text-muted-foreground">Niciun proprietar asociat</p><Button variant="outline" className="mt-4 w-full" onClick={() => { startEdit(); setTab("overview"); }}>Adaugă proprietar</Button></>}
                </section>

                <PropertyFacebookPosts propertyId={property.id} />

                {recentActivities.length > 0 ? <section className="panel px-5 py-[18px]"><h2 className="font-sans text-base font-bold">Activități recente</h2><ul className="mt-3 space-y-3">{recentActivities.map((activity) => <li key={activity.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{activity.title}</span><StatusBadge tone={activityStatusTone[activity.status]}>{activityStatusLabels[activity.status]}</StatusBadge></li>)}</ul></section> : null}
              </aside>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="media" data-tour="property-media">
          <PropertyMediaManager propertyId={id} orgId={orgId} userId={user?.userId} />
          <PropertyMediaLinks propertyId={id} userId={user?.userId} />
        </TabsContent>

        <TabsContent value="acp" data-tour="property-acp">
          <PropertyAcpCard propertyId={id} />
        </TabsContent>



        <TabsContent value="matching">
          <div className="overflow-hidden rounded-[14px] border border-border bg-card">
            {matches.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title="Nicio cerere potrivită"
                description="Când vor apărea cereri compatibile, le vezi aici automat."
              />
            ) : (
              <ul className="divide-y divide-border">
                {matches.map(({ request, match }) => (
                  <li
                    key={request.id}
                    className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-sm sm:flex-nowrap sm:px-5"
                  >
                    <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
                      <p className="truncate font-semibold">{request.title}</p>
                      <p className="truncate text-[13px] text-muted-foreground">
                        {match.reasons.join(" · ") || "Potrivire parțială"}
                      </p>
                    </div>
                    <StatusBadge tone={matchTone(match.score)}>
                      {match.score}% · {matchLabel(match.score)}
                    </StatusBadge>
                    <Button variant="outline" size="sm" className="ml-auto h-10 rounded-[10px]" asChild>
                      <Link to="/app/requests">Vezi cererea</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="mt-4 overflow-hidden rounded-[14px] border border-border bg-card">
            <p className="border-b border-border px-4 py-3 text-base font-bold sm:px-5">Lead-uri compatibile ({leadMatches.length})</p>
            {leadMatches.length === 0 ? (
              <p className="px-4 py-4 text-[13px] text-muted-foreground sm:px-5">Niciun lead de pe alte proprietăți nu se potrivește.</p>
            ) : (
              <ul className="divide-y divide-border">
                {leadMatches.map(({ key, lead, source, match }) => (
                  <li key={key} className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-sm sm:flex-nowrap sm:px-5">
                    <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
                      <p className="truncate font-semibold">Lead: {lead.name} · din {source.reference}</p>
                      <p className="truncate text-[13px] text-muted-foreground">
                        {match.reasons.join(" · ") || "Potrivire parțială"}
                      </p>
                    </div>
                    <StatusBadge tone={matchTone(match.score)}>
                      {match.score}% · {matchLabel(match.score)}
                    </StatusBadge>
                    <Button variant="outline" size="sm" className="ml-auto h-10 rounded-[10px]" asChild>
                      <Link to="/app/leads" search={{ lead: lead.id } as never}>Deschide lead</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </TabsContent>


        <TabsContent value="documents">
          <DocumentsPanel entityType="property" entityId={id} orgId={orgId} />
        </TabsContent>

        <TabsContent
          forceMount
          value="publishing"
          className="space-y-4 data-[state=inactive]:hidden"
          data-tour="property-publishing"
        >
          <PropertyPortalsCard
            ref={portalsRef}
            propertyId={id}
            assignedTo={property.assigned_to}
            editing={editing}
            publishPending={publish.isPending || save.isPending}
            onPublish={() => publish.mutate()}
            onOpenMedia={() => setTab("media")}
            onCompleteMissing={() => {
              startEdit();
              setTab("overview");
              requestAnimationFrame(() =>
                document
                  .getElementById(["house", "villa"].includes(property.property_type) ? "edit-category" : "property-details-form")
                  ?.scrollIntoView({ behavior: "smooth" }),
              );
            }}
          />
          {tab === "publishing" ? <div className="pt-4" data-tour="property-promotion">
          <PropertyPortalStatistics propertyId={id} />
          <PropertyPromotionTab
            propertyId={id}
            onApplyDescription={(value) => { onApplySuggestion({ kind: "description", value }); setTab("description"); }}
            onOpenPublishing={() => document.querySelector('[data-tour="property-publishing"]')?.scrollIntoView({ behavior: "smooth" })}
            onOpenPoster={() => setSocialPosterOpen(true)}
            video={{
              title: property.title ?? "",
              district: property.district ?? null,
              city: property.city ?? null,
              price: salePrice ? formatPosterPrice(salePrice, property.sale_currency ?? property.currency ?? "EUR") : rentPrice ? `${formatPosterPrice(rentPrice, property.rent_currency ?? property.currency ?? "EUR")}/lună` : null,
              rooms: property.rooms ?? null,
              usableSurface: usableSurface ?? null,
              floor: property.floor_label ?? (property.floor !== null && property.floor !== undefined ? String(property.floor) : null),
              reference: property.reference ?? null,
              agentName: responsibleAgent?.full_name ?? user?.profile?.full_name ?? null,
              agentPhone: responsibleAgent?.phone ?? user?.profile?.phone ?? null,
              logoUrl: agencyLogoUrl ?? null,
            }}
          />
          </div> : null}
        </TabsContent>

        <TabsContent value="owner-reports">
          <OwnerReportsHistory propertyId={id} />
        </TabsContent>

        <TabsContent value="history">
          <div className="overflow-hidden rounded-[14px] border border-border bg-card">
            {data?.activities.filter(a => ["Ofertă trimisă", "Ofertă trimisă colaboratorului"].includes(a.title)).map(a => <div key={a.id} className="min-h-[52px] border-b border-border px-4 py-2.5 text-sm sm:px-5"><p className="font-semibold">{a.title}</p><p className="break-words text-[13px] text-muted-foreground">{formatDateTime(a.starts_at)} · {a.description}</p></div>)}
            {(data?.audit.length ?? 0) === 0 && !data?.activities.some(a => ["Ofertă trimisă", "Ofertă trimisă colaboratorului"].includes(a.title)) ? (
              <EmptyState title="Niciun eveniment în istoric" />
            ) : (
              <ul className="divide-y divide-border">
                {data?.audit.filter(a => !["Ofertă trimisă", "Ofertă trimisă colaboratorului"].includes(a.action) || !data.activities.some(activity => activity.title === a.action)).map((a) => (
                  <li key={a.id} className="min-h-[52px] px-4 py-2.5 text-sm sm:px-5">
                    <p className="font-semibold">{a.action}</p>
                    <p className="text-[13px] text-muted-foreground">{formatDateTime(a.created_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <SendOfferDialog propertyId={id} open={sendOfferOpen} onOpenChange={setSendOfferOpen} />
      <SendCollaboratorOfferDialog propertyId={id} open={collaboratorOfferOpen} onOpenChange={setCollaboratorOfferOpen} />
      <ActivityDialog
        open={activityDialog.open}
        onOpenChange={(open) => setActivityDialog((s) => ({ ...s, open }))}
        orgId={orgId}
        userId={user?.userId}
        defaults={{ kind: activityDialog.kind === "viewing" ? "viewing" : "call", propertyId: id }}
        onCreated={() => queryClient.invalidateQueries({ queryKey: ["property", id] })}
      />

      <Dialog open={presentationDialogOpen} onOpenChange={(open) => { if (!printingRef.current) setPresentationDialogOpen(open); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Fișă de proprietate</DialogTitle>
            <DialogDescription>Alege cui îi este destinată fișa.</DialogDescription>
          </DialogHeader>
          {sheetPhotosLoading ? <LoadingLines label="Se încarcă fotografiile…" /> : null}
          <PropertySheetTemplatePicker branding={brandingFromOrg(user?.organization, agencyLogoUrl)}
            data={{ title: property.title, location: [property.address, property.district, property.city].filter(Boolean).join(", "),
              price: property.for_sale && property.for_rent ? `Vânzare: ${withPlusVat(formatMoney(salePrice, property.currency), property)} · Închiriere: ${withPlusVat(formatMoney(rentPrice, property.currency), property)}` : withPlusVat(formatMoney(property.price, property.currency), property),
              specs: presentationSpecs, description: property.description, photos: sheetPhotos,
              agent: { name: responsibleAgent?.full_name ?? user?.profile?.full_name ?? null, phone: responsibleAgent?.phone ?? user?.profile?.phone ?? null, email: responsibleAgent?.email ?? user?.email ?? null } }}
            value={selectedSheetTemplate} onChange={selectSheetTemplate} disabled={generatingPdf !== null} />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={includeAllPhotos} onCheckedChange={(v) => setIncludeAllPhotos(v === true)} disabled={generatingPdf !== null} />
            Include toate fotografiile
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button
              variant="outline"
              className="h-auto min-h-24 flex-col items-start gap-1 whitespace-normal p-4 text-left"
              onClick={() => void printSummary("client")}
              disabled={generatingPdf !== null}
            >
              <span className="font-semibold">{generatingPdf === "client" ? "Se generează PDF…" : "Pentru client"}</span>
              <span className="text-xs font-normal text-muted-foreground">
                Include telefoanele agenției și agentului.
              </span>
            </Button>
            <Button
              variant="outline"
              className="h-auto min-h-24 flex-col items-start gap-1 whitespace-normal p-4 text-left"
              onClick={() => void printSummary("agent")}
              disabled={generatingPdf !== null}
            >
              <span className="font-semibold">{generatingPdf === "agent" ? "Se generează PDF…" : "Pentru alt agent"}</span>
              <span className="text-xs font-normal text-muted-foreground">
                Nu include niciun număr de telefon.
              </span>
            </Button>
          </div>
          {readyPdf ? <Button onClick={() => void downloadPropertySheet(readyPdf, property.reference).catch(() => toast.error("PDF-ul nu a putut fi salvat. Încearcă din nou."))}><Download /> Descarcă PDF</Button> : null}
          <DialogFooter>
            <Button variant="outline" disabled={generatingPdf !== null} onClick={() => setPresentationDialogOpen(false)}>
              {readyPdf ? "Închide" : "Anulează"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SocialPosterDialog
        open={socialPosterOpen}
        onOpenChange={setSocialPosterOpen}
        propertyId={id}
        userId={user?.userId ?? "anonymous"}
        title={property.title}
        location={locationLabel}
        rooms={property.rooms ?? null}
        surface={usableSurface ?? null}
        floor={property.floor_label ?? (property.floor !== null ? String(property.floor) : null)}
        forSale={Boolean(property.for_sale || property.transaction_kind === "sale")}
        forRent={Boolean(property.for_rent || property.transaction_kind === "rent")}
        salePrice={salePrice}
        rentPrice={rentPrice}
        saleCurrency={property.sale_currency ?? property.currency}
        rentCurrency={property.rent_currency ?? property.currency}
        logoUrl={agencyLogoUrl}
        phone={responsibleAgent?.phone ?? user?.profile?.phone ?? null}
        agentName={responsibleAgent?.full_name ?? user?.profile?.full_name ?? null}
        agentAvatarPath={responsibleAgent?.avatar_url ?? user?.profile?.avatar_url ?? null}
      />

      <Dialog open={addClientOpen} onOpenChange={setAddClientOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adaugă client (lead)</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="client-name">Nume</Label>
              <Input
                id="client-name"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="client-phone">Telefon</Label>
              <Input
                id="client-phone"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddClientOpen(false)}>
              Anulează
            </Button>
            <StatusButton onClick={() => addLead.mutate()} disabled={addLead.isPending} pending={addLead.isPending} failed={addLead.isError}>
              Salvează
            </StatusButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
