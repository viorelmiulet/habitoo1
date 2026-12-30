import { notifyLeadMatchesForProperty } from "@/components/app/LeadMatches";
import { PropertyCommissionHint } from "@/components/app/PropertyCommissionHint";
import { usePreventFileNavigation } from "@/hooks/use-external-file-drop";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { DevelopmentSelect } from "@/components/app/developments/DevelopmentSelect";
import { developmentOptions } from "@/lib/developments";
import { unitInheritsLocation, withoutInheritedLocation } from "@/lib/developments/unit-location";
import { DevelopmentLocationNote } from "@/components/app/developments/DevelopmentLocationNote";
import { withoutUnchosenDefaults } from "@/lib/ai/listing-autofill/empty";
import { ListingAutofillCard } from "@/components/app/ai/ListingAutofillCard";
import { DescriptionAiButton } from "@/components/app/ai/DescriptionAiButton";
import { AiFieldMarksContext, AiMark } from "@/components/app/ai/AiFieldMarks";
import { applyAutofillProposal, knownTransaction, autofillKnownValues, clearAutofillField, currentAutofillValues, type AutofillSetters } from "@/components/app/ai/listing-autofill-apply";
import { uploadPropertyPhotos } from "@/lib/property-photo-upload";
import {
  PropertyDetailsFields,
  type PropertyDetailsValue,
} from "@/components/app/PropertyDetailsFields";
import {
  PropertyTransactionFields,
  emptyTransaction,
  hasTransactionSelection,
  transactionPayload,
  type TransactionValue,
} from "@/components/app/PropertyTransactionFields";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { landRequiredErrors, landRequiredMessage } from "@/lib/property-land-required";
import { PageHeader } from "@/components/app/PageHeader";
import { FORM_ACTIONS_BAR, FormSection } from "@/components/app/FormSection";
import { HintedForm } from "@/components/app/HintedForm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PropertyFormLayout, PropertyTitleDescriptionPanel } from "@/components/app/PropertyFormLayout";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { resolvePropertyPostalCode } from "@/lib/geo/postal-code.functions";
import { notifyProperstarFeedChanged } from "@/lib/portals/properstar-cache";
import { LocationPicker, emptyLocation, type LocationValue } from "@/components/app/LocationPicker";
import { PropertyLocationMap } from "@/components/app/PropertyLocationMap";
import { useCurrentUser } from "@/hooks/use-session";
import { appHead } from "@/components/app/app-head";
import { computeCompleteness, missingRequiredMessage } from "@/lib/property-completeness";
import { PropertyCompletenessCard, completenessTargetId, focusCompletenessTarget } from "@/components/app/PropertyCompletenessCard";
import { markPropertyForPortalTextSuggestion } from "@/components/app/PortalTextSuggestionBanner";
import { PropertyPortalsCard, type PropertyPortalsHandle } from "@/components/app/PropertyPortalsCard";
import { getPropertyPortalRequirements } from "@/lib/portals.functions";
import { publishPropertyChecked } from "@/lib/property-completeness.functions";
import { failedPortalNames, newPropertySaveLabel, publishPropertyWithPortals, selectedPortalsMissingMessage } from "@/lib/property-publish-flow";
import { logAudit } from "@/lib/crm";

/** Rezultatul publicării pornite din formular, după ce proprietatea a fost salvată. */
type NewPublishOutcome =
  | { kind: "queued"; failed: string[] }
  | { kind: "blocked"; message: string };

const NEW_FORM_ID = "new-property-form";

/** Notificare neblocantă despre codul poștal dedus la salvare. */
function postalNotice(report: { status: string; reasonLabel: string } | null): void {
  if (!report) return;
  if (report.status === "failed") {
    toast.warning(`Codul poștal nu a putut fi completat automat: ${report.reasonLabel}`);
  } else if (report.status === "not_found" || report.status === "capped") {
    toast.warning(`Codul poștal a rămas necompletat: ${report.reasonLabel}`);
  }
}

export const Route = createFileRoute("/_authenticated/app/properties/new")({
  validateSearch: (search: Record<string, unknown>): { development?: string } => ({ development: typeof search.development === "string" && /^[0-9a-f-]{36}$/i.test(search.development) ? search.development : undefined }),
  head: () => {
    const title = "Habitoo CRM — proprietate nouă";
    const description = "Adaugă o proprietate în portofoliul agenției în Habitoo CRM.";
    const head = appHead(title);
    return { ...head, meta: [...head.meta,
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ] };
  },
  component: NewPropertyPage,
});

const NEW_DETAILS_DEFAULTS: PropertyDetailsValue = { property_type: "apartment" };

function NewPropertyPage() {
  usePreventFileNavigation();
  const search = Route.useSearch();
  const [developmentId, setDevelopmentId] = useState<string | null>(search.development ?? null);
  const { data: development } = useQuery({ ...developmentOptions(developmentId ?? ""), enabled: Boolean(developmentId) });
  // Aceeași regulă ca în baza de date: ansamblul cu locație completă impune locația unității.
  const inheritsLocation = unitInheritsLocation(developmentId, development);
  const seededDevelopment = useRef<string | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: user } = useCurrentUser();

  const { data: owners = [] } = useQuery({
    queryKey: ["contacts", "owners"],
    queryFn: async () => {
      const { data } = await supabase
        .from("contacts")
        .select("id,first_name,last_name,type")
        .order("first_name");
      return data ?? [];
    },
  });

  const [form, setForm] = useState({
    title: "",
    status: "draft",
    city: "",
    county: "",
    district: "",
    address: "",
    description: "",
    internal_notes: "",
    owner_contact_id: "",
    commission: "",
  });
  // Secțiunile de detalii (Detalii / Suprafețe / Clădire / Utilități / Finisaje / Dotări).
  // Toate caracteristicile proprietății se completează aici, o singură dată:
  // tip, camere, băi, etaj, suprafețe, an construcție, facilități.
  const [details, setDetails] = useState<PropertyDetailsValue>(NEW_DETAILS_DEFAULTS);
  const chosenDetails = useRef(new Set<string>());
  // Terenuri: erorile câmpurilor obligatorii apar lângă câmp după o salvare respinsă.
  const [showLandErrors, setShowLandErrors] = useState(false);
  // Vânzare / închiriere (pot fi active simultan), fiecare cu preț și monedă.
  const [tx, setTx] = useState<TransactionValue>(emptyTransaction);
  // Localizarea oficială (nomenclator SIRUTA); textul din `city`/`county` rămâne sincronizat cu selecția.
  const [location, setLocation] = useState<LocationValue>(emptyLocation);
  // Poziția pe hartă (Leaflet/OpenStreetMap) și precizia locației.
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationPrecise, setLocationPrecise] = useState(false);
  // Seed stabil pentru aproximarea zonei înainte ca proprietatea să aibă id.
  const [mapSeed] = useState(() => `new-${Math.random().toString(36).slice(2)}`);
  useEffect(() => {
    if (!inheritsLocation || !development || seededDevelopment.current === development.id) return;
    seededDevelopment.current = development.id;
    setLocation({ countyName: development.county ?? "", countySirutaCode: development.county_siruta_code, uatSirutaCode: development.uat_siruta_code, localitySirutaCode: development.locality_siruta_code, localityName: development.city ?? "" });
    setForm(f => ({ ...f, city: development.city ?? "", county: development.county ?? "", district: development.district ?? "", address: development.address ?? "" }));
    if (development.lat != null && development.lng != null) setCoords({ lat: development.lat, lng: development.lng });
    setLocationPrecise(development.location_precise);
  }, [development, inheritsLocation]);

  const set = (key: keyof typeof form, value: string | boolean) =>
    setForm((f) => ({ ...f, [key]: value }));

  // „Completează cu AI”: pozele alese se încarcă în galerie abia la salvare;
  // câmpurile propuse de AI poartă marcajul „AI” până la confirmare.
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
  const [aiMarked, setAiMarked] = useState<string[]>([]);
  const aiMarks = useMemo(() => new Set(aiMarked), [aiMarked]);
  const autofillSetters: AutofillSetters = {
    setDetails: (fn) => setDetails((d) => fn(d)),
    setText: (patch) => setForm((f) => ({ ...f, ...patch })),
    setTx,
  };

  // Câmpurile completate de agent; tipul implicit și tranzacția implicită nu contează ca alegeri.
  const newFormCurrent = () => {
    const c = currentAutofillValues(details as Record<string, unknown>, { title: form.title, description: form.description, city: form.city, district: form.district, address: form.address }, tx);
    delete c["transaction"];
    return withoutUnchosenDefaults(c, NEW_DETAILS_DEFAULTS, chosenDetails.current);
  };

  const resolvePostalCode = useServerFn(resolvePropertyPostalCode);
  // Portalurile se bifează înainte de salvare: id-ul proprietății e ales aici,
  // ca același card să trimită bifele imediat după inserare.
  const [propertyId] = useState(() => crypto.randomUUID());
  const portalsRef = useRef<PropertyPortalsHandle | null>(null);
  const [selectedPortals, setSelectedPortals] = useState(0);
  const [publishMissing, setPublishMissing] = useState<string | null>(null);
  const publishCheckedFn = useServerFn(publishPropertyChecked);
  const loadPortalRequirements = useServerFn(getPropertyPortalRequirements);

  // Fotografiile se adaugă după prima salvare, deci o proprietate nouă pornește fără copertă.
  const completeness = computeCompleteness({
    propertyType: (details.property_type as string | null) ?? null,
    title: form.title,
    forSale: tx.for_sale, forRent: tx.for_rent, salePrice: tx.sale_price, rentPrice: tx.rent_price,
    city: location.localityName || form.city,
    assignedTo: user?.userId ?? null,
    hasCover: pendingPhotos.length > 0, imageCount: pendingPhotos.length,
    usableSurface: (details.usable_surface as number | null) ?? null,
    landSurface: (details.land_surface as number | null) ?? null,
    description: form.description,
    rooms: (details.rooms as number | null) ?? null,
    energyClass: typeof details.energy_class === "string" ? details.energy_class : null,
    lat: coords?.lat ?? null, lng: coords?.lng ?? null,
  });
  const onCompletenessItem = (key: Parameters<typeof completenessTargetId>[0]) => {
    if (key === "cover" || key === "photos") {
      toast.info("Se completează din pagina proprietății, după salvare.");
      return;
    }
    focusCompletenessTarget(completenessTargetId(key, "new", details.property_type === "land"));
  };

  const create = useMutation({
    mutationFn: async () => {
      if (!user?.organization?.id) throw new Error("Agenția nu este configurată.");
      if (!hasTransactionSelection(tx))
        throw new Error("Alege tipul tranzacției: de vânzare, de închiriere sau ambele.");
      const landMessage = landRequiredMessage(landRequiredErrors(details));
      if (landMessage) {
        setShowLandErrors(true);
        throw new Error(landMessage);
      }
      if (form.status === "active") {
        const missing = missingRequiredMessage(completeness);
        if (missing) throw new Error(missing);
      }
      // Cu portaluri bifate, publicarea cere aceleași câmpuri ca pe pagina
      // proprietății; fără ele nu se salvează și nu se trimite nimic.
      const portalsToPublish = portalsRef.current?.selectedPortals() ?? [];
      setPublishMissing(null);
      if (portalsToPublish.length > 0) {
        const missing = missingRequiredMessage(completeness);
        if (missing) {
          setPublishMissing(missing);
          throw new Error(missing);
        }
      }
      // Referință unică pe toată platforma: o secvență în baza de date, nu
      // „max + 1” per agenție (doi agenți care salvau simultan puteau primi
      // același număr, iar numerele se dublau între agenții).
      const { data: reference, error: referenceError } =
        await supabase.rpc("next_property_reference");
      if (referenceError) throw referenceError;
      const { data, error } = await supabase
        .from("properties")
        .insert({
          id: propertyId,
          organization_id: user.organization.id,
          development_id: developmentId,
          ...(developmentId ? { market: "primary" } : {}),
          ...(inheritsLocation && development ? { street: development.street || null, street_number: development.street_number || null } : {}),
          assigned_to: user.userId,
          created_by: user.userId,
          reference,
          title: form.title,
          status: form.status as never,
          ...transactionPayload(tx),
          city: location.localityName || form.city || null,
          county: location.countyName || form.county || null,
          county_siruta_code: location.countySirutaCode,
          uat_siruta_code: location.uatSirutaCode,
          locality_siruta_code: location.localitySirutaCode,
          district: form.district || null,
          address: form.address || null,
          lat: coords?.lat ?? null,
          lng: coords?.lng ?? null,
          location_precise: locationPrecise,
          description: form.description || null,
          internal_notes: form.internal_notes || null,
          owner_contact_id: form.owner_contact_id || null,
          commission: form.commission || null,
          ...details,
        })
        .select("id")
        .single();
      if (error) throw error;
      if (pendingPhotos.length) {
        try {
          await uploadPropertyPhotos(user.organization.id, data.id, user.userId, pendingPhotos);
        } catch {
          toast.warning("Proprietatea a fost salvată, dar unele poze nu s-au încărcat. Adaugă-le din galeria proprietății.");
        }
      }
      // Codul poștal se deduce din adresă pe server; lipsa lui nu blochează
      // salvarea, dar rezultatul (inclusiv eșecul) se arată utilizatorului.
      let postal: { status: string; reasonLabel: string } | null = null;
      try {
        postal = (await resolvePostalCode({ data: { propertyId: data.id } })) ?? null;
      } catch (error) {
        postal = {
          status: "failed",
          reasonLabel: error instanceof Error ? error.message : "eroare necunoscută",
        };
      }
      // Publicarea pornește doar după salvare, poze și cod poștal. Orice refuz
      // lasă proprietatea salvată și nepublicată; nimic nu se trimite parțial.
      let publish: NewPublishOutcome | null = null;
      if (portalsToPublish.length > 0) {
        try {
          const rows = await loadPortalRequirements({ data: { propertyId: data.id } });
          const missing = selectedPortalsMissingMessage(portalsToPublish.map((p) => p.portalId), rows);
          if (missing) publish = { kind: "blocked", message: missing };
          else {
            const { portals, portalsError } = await publishPropertyWithPortals({
              publishChecked: () => publishCheckedFn({ data: { propertyId: data.id } }),
              audit: () => logAudit({ organizationId: user.organization?.id, actorId: user.userId, action: "property_published", entity: "property", entityId: data.id }),
              applyPortals: () => portalsRef.current?.applyPending(),
            });
            const failed = failedPortalNames(portals?.failed ?? []);
            publish = { kind: "queued", failed: portalsError && failed.length === 0 ? portalsToPublish.map((p) => p.portalName) : failed };
          }
        } catch (error) {
          publish = { kind: "blocked", message: error instanceof Error ? error.message : "Publicarea nu a putut porni." };
        }
      }
      return { ...data, postal, publish };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["properties"] });
      notifyProperstarFeedChanged();
      const publish = data.publish;
      if (publish?.kind === "blocked") {
        toast.success("Proprietatea a fost adăugată.");
        toast.error(`Proprietatea nu a fost publicată. ${publish.message}`);
      } else if (publish && publish.failed.length > 0) {
        toast.success("Proprietatea a fost adăugată.");
        toast.error(`Publicarea a eșuat pe: ${publish.failed.join(", ")}.`);
      } else if (publish) {
        toast.success("Proprietatea a fost adăugată. Publicarea pe portaluri continuă în fundal.");
      } else toast.success("Proprietatea a fost adăugată.");
      if (publish) {
        queryClient.invalidateQueries({ queryKey: ["property-portals-selection"] });
        queryClient.invalidateQueries({ queryKey: ["property-publish-jobs"] });
      }
      postalNotice(data.postal);
      markPropertyForPortalTextSuggestion(data.id);
      navigate({ to: "/app/properties/$id", params: { id: data.id }, ...(publish ? { search: { tab: "publishing" } } : {}) });
      void notifyLeadMatchesForProperty(data.id, user?.organization?.id, () =>
        navigate({ to: "/app/properties/$id", params: { id: data.id }, search: { tab: "matching" } }),
      );
    },
    onError: (e: Error) => toastError(e),
  });

  return (
    <>
      <PageHeader
        title="Adaugă proprietate"
        description="Completează datele esențiale; restul pot fi editate ulterior din pagina proprietății."
        actions={
          <Button variant="outline" size="sm" onClick={() => navigate({ to: "/app/properties" })}>
            Renunță
          </Button>
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <aside className="habi-clear-below min-w-0 lg:sticky lg:top-[7.5rem] lg:order-last">
        <PropertyCompletenessCard result={completeness} onItem={onCompletenessItem} />
      </aside>
      <div className="min-w-0 space-y-4">
      <HintedForm
        id={NEW_FORM_ID}
        className="min-w-0 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <AiFieldMarksContext.Provider value={aiMarks}>
        <ListingAutofillCard
          mode="new"
          photos={pendingPhotos}
          onPhotosChange={setPendingPhotos}
          onProposal={(p, append) => {
            const { proposal, keys } = applyAutofillProposal(withoutInheritedLocation(p, inheritsLocation), autofillSetters, newFormCurrent());
            setAiMarked((marked) => (append ? [...new Set([...marked, ...keys])] : keys));
            return proposal;
          }}
          marked={aiMarked}
          onRemoveField={(key) => { clearAutofillField(key, autofillSetters); setAiMarked((m) => m.filter((k) => k !== key)); }}
          onAcceptAll={() => setAiMarked([])}
          missing={completeness.items.filter((i) => !i.done).map((i) => i.label)}
          formContext={() => ({ title: form.title, description: form.description, known: { ...autofillKnownValues(newFormCurrent()), ...knownTransaction(tx) }, location: {
            address: form.address, city: location.localityName || form.city, lat: coords?.lat, lng: coords?.lng,
            localitySirutaCode: location.localitySirutaCode ?? undefined,
          } })}
        />
        <PropertyFormLayout
          aside={<div data-tour="new-general"><FormSection title="Informații generale">
          <div className="grid gap-4">
            <DevelopmentSelect orgId={user?.organization?.id} value={developmentId} onChange={setDevelopmentId} />
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => set("status", v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="active">Activ</SelectItem>
                  <SelectItem value="reserved">Rezervat</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Proprietar</Label>
              <Select
                value={form.owner_contact_id || "none"}
                onValueChange={(v) => set("owner_contact_id", v === "none" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selectează contact" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Fără proprietar asociat</SelectItem>
                  {owners.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.first_name} {o.last_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </FormSection></div>}
          details={<PropertyDetailsFields
            idPrefix="new"
            value={details}
            errors={showLandErrors ? landRequiredErrors(details) : undefined}
            onChange={(patch) => {
              Object.keys(patch).forEach((key) => chosenDetails.current.add(key));
              setDetails((d) => ({ ...d, ...patch }));
            }}
          />}
        >
        <PropertyTitleDescriptionPanel
          titleRequired
          title={form.title}
          description={form.description}
          onTitle={(v) => set("title", v)}
          onDescription={(v) => set("description", v)}
          titlePlaceholder="Apartament 3 camere, Aviatorilor"
          descriptionAction={<DescriptionAiButton title={form.title} description={form.description} photos={pendingPhotos}
            getValues={() => ({ ...details, title: form.title, city: location.localityName || form.city, county: location.countyName || form.county, district: form.district, address: form.address,
              transaction_kind: tx.for_sale && tx.for_rent ? "sale_and_rent" : tx.for_sale ? "sale" : tx.for_rent ? "rent" : "",
              sale_price: tx.for_sale ? tx.sale_price : null, sale_currency: tx.sale_currency, rent_price: tx.for_rent ? tx.rent_price : null, rent_currency: tx.rent_currency })}
            onApply={value => setForm(f => ({ ...f, ...value }))} />}
        />

        <div data-tour="new-location"><FormSection title="Localizare">
          {developmentId && development ? <DevelopmentLocationNote development={development} inherits={inheritsLocation} /> : null}
          <div className="grid gap-4 md:grid-cols-2">
            <LocationPicker idPrefix="new" value={location} onChange={setLocation} disabled={inheritsLocation} />
            <div className="space-y-2">
              <Label htmlFor="district">Zonă / cartier<AiMark field="district" /></Label>
              <Input
                id="district"
                disabled={inheritsLocation}
                value={form.district}
                onChange={(e) => set("district", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="address">Adresă<AiMark field="address" /></Label>
              <Input
                id="address"
                disabled={inheritsLocation}
                value={form.address}
                onChange={(e) => set("address", e.target.value)}
              />
            </div>
          </div>
          <fieldset disabled={inheritsLocation} className="min-w-0 disabled:pointer-events-none"><PropertyLocationMap
            idPrefix="new"
            seed={mapSeed}
            lat={coords?.lat ?? null}
            lng={coords?.lng ?? null}
            precise={locationPrecise}
            addressParts={[form.address, form.district, location.localityName, location.countyName]}
            onCoordsChange={setCoords}
            onPreciseChange={setLocationPrecise}
          /></fieldset>
        </FormSection>

        </div><FormSection title="Tranzacție și preț" description="Alege vânzare, închiriere sau ambele.">
          <PropertyTransactionFields idPrefix="new" value={tx} onChange={setTx} />

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="commission">Comision</Label>
              <Input
                id="commission"
                value={form.commission}
                onChange={(e) => set("commission", e.target.value)}
                placeholder="2%"
              />
              <PropertyCommissionHint commission={form.commission} forSale={tx.for_sale} forRent={tx.for_rent} agency={user?.organization} />
            </div>
          </div>
        </FormSection>

        <FormSection
          title="Note interne"
          description="Nu se publică pe site sau pe portaluri."
        >
          <div className="space-y-2">
            <Label htmlFor="internal_notes">Note interne (nu se publică)</Label>
            <Textarea
              id="internal_notes"
              rows={3}
              value={form.internal_notes}
              onChange={(e) => set("internal_notes", e.target.value)}
            />
          </div>
        </FormSection>
        </PropertyFormLayout>
        </AiFieldMarksContext.Provider>
      </HintedForm>

        {/* În afara formularului: butoanele cardului nu trebuie să îl trimită. */}
        <div data-tour="new-portals"><FormSection title="Portaluri" description="Bifează portalurile pe care se publică anunțul la salvare.">
          <PropertyPortalsCard
            ref={portalsRef}
            draft
            editing
            propertyId={propertyId}
            assignedTo={user?.userId ?? null}
            onSelectionChange={setSelectedPortals}
          />
        </FormSection></div>
        {publishMissing ? <p role="alert" data-testid="new-publish-missing" className="rounded-control border border-destructive/40 bg-danger-tint p-3 text-sm text-destructive">Anunțul nu poate fi publicat încă. {publishMissing}</p> : null}

        <div data-bottom-save-bar className={FORM_ACTIONS_BAR}>
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => navigate({ to: "/app/properties" })}
          >
            Renunță
          </Button>
          <Button data-tour="new-save" type="submit" form={NEW_FORM_ID} className="w-full sm:w-auto" disabled={create.isPending}>
            {newPropertySaveLabel(selectedPortals, create.isPending)}
          </Button>
        </div>
      </div>
      </div>
    </>
  );
}
