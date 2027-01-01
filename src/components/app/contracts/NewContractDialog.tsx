import { displayLocality } from "@/lib/locality-name";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { GDPR_NOTICE_INFO, shouldAttachGdprNotice } from "@/lib/contracts/gdpr-notice";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck, UserMinus, UserPlus } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { supabase } from "@/integrations/supabase/client";
import { isValidCnp, type InventoryItem, type PartyRole } from "@/lib/contracts/templates";
import {
  createContract,
  createReservationContract,
  getContractReadiness,
  getReservationFormContext,
  listTemplates,
} from "@/lib/contracts.functions";
import { RESERVATION_DOC_TYPES, RESERVATION_KIND, RESERVATION_KIND_LABEL, RESERVATION_ROLE_LABELS, RESERVATION_SECOND_BUYER, reservationBuyerDocType, roIsoDay, type ReservationDocType } from "@/lib/contracts/reservation";
import {
  checkReservationForm, emptyReservationForm, fillReservationFromProperty, reservationBuyerProblem, reservationDeedDateProblem, reservationPreviewText,
  type ReservationField, type ReservationFill, type ReservationForm,
} from "@/lib/contracts/reservation-form";
import { ReservationFields, reservationFieldId } from "./ReservationFields";
import { ReservationLayout, ReservationPreview } from "./ReservationPreview";
import {
  applyScanResult,
  confirmPendingFields,
  emptyPartyIdState,
  idGenerationBlockers,
  ID_WARNING_MESSAGES,
  type IdFormKey,
  type PartyIdState,
} from "@/lib/contracts/id/form-state";
import { SCAN_DOC_TYPE_LABELS, type ScanResult } from "@/lib/contracts/id/scan";
import { IdScanPanel } from "./IdScanPanel";
import { useCurrentUser } from "@/hooks/use-session";
import { InventoryEditor } from "./InventoryEditor";
import { getContractNumberSeries } from "@/lib/contracts/numbering.functions";
import { identityContactId } from "@/lib/contracts/c6";
import { coPartyRefusal } from "@/lib/contracts/co-parties";
import { SECOND_PERSON } from "@/lib/contracts/new-contract";
import { getContactIdentity } from "@/lib/contracts/contact-identity.functions";
import { C5Fields } from "./C5Fields";
import { ContractLanguageSelect } from "./ContractLanguageSelect";
import type { ContractLanguageCode } from "@/lib/contracts/languages";
import {
  buildC5Request,
  C5_PARTY_SLOTS,
  commissionText,
  defaultC5Form,
  isC5Kind,
  type C5Form,
  type C5Kind,
  type C5Target,
} from "@/lib/contracts/c5";

type BaseTarget = "landlord" | "tenant" | "beneficiary" | C5Target;
/** DP1: a doua persoană a unei părți are ținta părții, cu „2” la sfârșit. */
type SecondTarget = `${BaseTarget}2`;
type PartyTarget = BaseTarget | SecondTarget;
const BASE_TARGETS = ["landlord", "tenant", "beneficiary", "client", "lender", "borrower"] as const satisfies readonly BaseTarget[];
const ALL_TARGETS = [...BASE_TARGETS, ...BASE_TARGETS.map((target) => `${target}2` as SecondTarget)];
const forEveryTarget = <T,>(value: T) => Object.fromEntries(ALL_TARGETS.map((target) => [target, value])) as Record<PartyTarget, T>;
const isSecond = (target: PartyTarget): target is SecondTarget => target.endsWith("2");
const baseOf = (target: SecondTarget) => target.slice(0, -1) as BaseTarget;
const isC5Target = (target: BaseTarget): target is C5Target => target === "client" || target === "lender" || target === "borrower";
type DocumentKind = "rent_agreement" | "exclusive_representation" | C5Kind | typeof RESERVATION_KIND;
/** Datele actului din fișa clientului, mascate: se arată în notă și în previzualizarea rezervării, niciodată întregi. */
type MaskedIdentity = { cnp: string; idSeries: string; idNumber: string; docType?: PartyForm["docType"] };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type PartyForm = {
  role: PartyRole;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  cnp: string;
  idSeries: string;
  idNumber: string;
  idIssuer: string;
  idIssuedOn: string;
  birthDate: string;
  citizenship: string;
  docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
  addressSource?: "act" | "certificat_domiciliu" | "manual";
};

const emptyParty = (role: PartyRole): PartyForm => ({
  role,
  fullName: "",
  email: "",
  phone: "",
  address: "",
  cnp: "",
  idSeries: "",
  idNumber: "",
  idIssuer: "",
  idIssuedOn: "",
  birthDate: "",
  citizenship: "romana",
});

export function NewContractDialog({
  open,
  onOpenChange,
  propertyId,
  contactId,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  propertyId?: string;
  contactId?: string;
}) {
  const navigate = useNavigate();
  const { data: currentUser } = useCurrentUser();
  const fetchTemplates = useServerFn(listTemplates);
  const fetchNumberSeries = useServerFn(getContractNumberSeries);
  const fetchReadiness = useServerFn(getContractReadiness);
  const runCreate = useServerFn(createContract);
  const runCreateReservation = useServerFn(createReservationContract);
  const fetchReservationContext = useServerFn(getReservationFormContext);
  const runIdentity = useServerFn(getContactIdentity);
  const [documentKind, setDocumentKind] = useState<DocumentKind>("rent_agreement");
  const c5Kind = isC5Kind(documentKind) ? documentKind : null;
  // RZ2B: contractul de rezervare are formularul lui, cu textul contractului alături.
  const isReservation = documentKind === RESERVATION_KIND;
  const [reservation, setReservation] = useState<ReservationForm>(() => emptyReservationForm(displayLocality(currentUser?.organization?.city) ?? ""));
  const [reservationAttempted, setReservationAttempted] = useState(false);
  const latestReservation = useRef(reservation);
  latestReservation.current = reservation;
  const [reservationTab, setReservationTab] = useState<"form" | "contract">("form");
  const reservationFill = useRef<ReservationFill>({});
  const [masked, setMasked] = useState<Partial<Record<PartyTarget, MaskedIdentity>>>({});
  /** RZ2C: tipul actului ales de agent la cumpărător; câștigă în fața scanării și a fișei clientului. */
  const [buyerDocChoice, setBuyerDocChoice] = useState<Partial<Record<"client" | "client2", ReservationDocType>>>({});
  const [c5Form, setC5Form] = useState<C5Form>(() => defaultC5Form(displayLocality(currentUser?.organization?.city)));
  const [c5Parties, setC5Parties] = useState<Record<C5Target, PartyForm>>({
    client: emptyParty("client"),
    lender: emptyParty("lender"),
    borrower: emptyParty("borrower"),
  });
  const agencyCity = displayLocality(currentUser?.organization?.city);
  useEffect(() => {
    if (agencyCity) setC5Form((current) => (current.locality ? current : { ...current, locality: agencyCity }));
    if (agencyCity) setReservation((current) => (current.locality ? current : { ...current, locality: agencyCity }));
  }, [agencyCity]);
  const [c5Contacts, setC5Contacts] = useState<Record<C5Target, string>>({ client: "", lender: "", borrower: "" });
  const [c5Stored, setC5Stored] = useState<Record<C5Target, string | null>>({ client: null, lender: null, borrower: null });
  const [saveIdentity, setSaveIdentity] = useState<Record<PartyTarget, boolean>>(() => forEveryTarget(false));
  // DP1: a doua persoană a fiecărei părți, opțională; lipsa ei = partea are o singură persoană.
  const [second, setSecond] = useState<Partial<Record<BaseTarget, PartyForm>>>({});
  const [secondContacts, setSecondContacts] = useState<Partial<Record<BaseTarget, string>>>({});
  const [secondStored, setSecondStored] = useState<Partial<Record<BaseTarget, string>>>({});
  const [identityAccess, setIdentityAccess] = useState<Record<string, boolean>>({});
  const [templateId, setTemplateId] = useState("");
  // BI4: a doua limbă, opțională; gol = contract doar în română.
  const [secondLanguage, setSecondLanguage] = useState<ContractLanguageCode | "">("");
  const creating = useRef(false);
  const lastRequest = useRef<{ payload: string; id: string } | null>(null);
  type CreateInput = Record<string, unknown>;
  /** Aceeași cerere retrimisă păstrează același identificator, ca serverul să nu creeze două contracte. */
  const withRequestId = (data: CreateInput) => {
    const full = { ...data, ...(secondLanguage ? { secondLanguage } : {}) };
    const payload = JSON.stringify(full);
    if (lastRequest.current?.payload !== payload) lastRequest.current = { payload, id: crypto.randomUUID() };
    return { ...full, requestId: lastRequest.current.id };
  };
  const runCreateOnce = ({ data }: { data: CreateInput }) => runCreate({ data: withRequestId(data) });
  const [selectedProperty, setSelectedProperty] = useState(propertyId ?? "");
  const [manualPropertyAddress, setManualPropertyAddress] = useState("");
  const [manualRooms, setManualRooms] = useState("");
  const [selectedContact, setSelectedContact] = useState(contactId ?? "");
  useEffect(() => {
    if (!selectedContact || selectedContact in identityAccess) return;
    runIdentity({ data: { contactId: selectedContact } })
      .then((r) => setIdentityAccess((m) => ({ ...m, [selectedContact]: r.canAccessIdentity })))
      .catch(() => setIdentityAccess((m) => ({ ...m, [selectedContact]: false })));
  }, [selectedContact]); // eslint-disable-line react-hooks/exhaustive-deps
  const [landlord, setLandlord] = useState<PartyForm>(emptyParty("landlord"));
  const [tenant, setTenant] = useState<PartyForm>(emptyParty("tenant"));
  const [beneficiary, setBeneficiary] = useState<PartyForm>(emptyParty("seller"));
  const [idStates, setIdStates] = useState<Record<PartyTarget, PartyIdState>>(() => forEveryTarget(emptyPartyIdState));
  const [destination, setDestination] = useState("locuinta");
  const [durationMonths, setDurationMonths] = useState("");
  const [startDate, setStartDate] = useState("");
  const [rent, setRent] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [deposit, setDeposit] = useState("");
  const [includeInventory, setIncludeInventory] = useState(false);
  const [inventory, setInventory] = useState<InventoryItem[] | null>(null);
  const [commission, setCommission] = useState("3");
  const [negotiable, setNegotiable] = useState<"DA" | "NU">("DA");
  const [exclusiveProperty, setExclusiveProperty] = useState({
    locality: "",
    street: "",
    streetNumber: "",
    county: "",
    rooms: "",
    layout: "",
    floor: "",
    comfort: "",
    bathrooms: "",
    balconies: "",
    usableSurface: "",
    price: "",
    currency: "EUR",
  });

  const templates = useQuery({
    queryKey: ["contract-templates"],
    queryFn: () => fetchTemplates({}),
    enabled: open,
  });
  const numberSeries = useQuery({
    queryKey: ["contract-number-series", currentUser?.organization?.id],
    queryFn: () => fetchNumberSeries(),
    enabled: open,
  });
  // CR2: datele agenției lipsă și starea firmei se văd de la deschiderea ferestrei, nu abia la creare.
  const readiness = useQuery({
    queryKey: ["contract-readiness", currentUser?.organization?.id],
    queryFn: () => fetchReadiness(),
    enabled: open,
    staleTime: 0,
  });
  const rentalTemplates = useMemo(
    () => (templates.data ?? []).filter((item) => item.kind === "rent_agreement"),
    [templates.data],
  );
  const exclusiveTemplates = useMemo(
    () => (templates.data ?? []).filter((item) => item.kind === "exclusive_representation"),
    [templates.data],
  );
  const c5Templates = useMemo(
    () =>
      (templates.data ?? [])
        .filter((item) => item.kind === documentKind)
        // Șablonul agenției are prioritate față de cel standard Habitoo.
        .sort((a, b) => Number(a.isPlatform) - Number(b.isPlatform)),
    [templates.data, documentKind],
  );
  const kindTemplates = c5Kind || isReservation
    ? c5Templates
    : documentKind === "rent_agreement"
      ? rentalTemplates
      : exclusiveTemplates;
  const activeTemplate = kindTemplates.some((item) => item.id === templateId)
    ? templateId
    : kindTemplates[0]?.id || "";
  const agencyProblem = readiness.data?.blocked ?? (activeTemplate ? readiness.data?.templates?.[activeTemplate] : undefined) ?? null;

  // RZ2B: cursul BNR, contul bancar și datele tipărite ale agenției; recitite la revenirea în fereastră.
  const reservationContext = useQuery({
    queryKey: ["reservation-form-context", currentUser?.organization?.id],
    queryFn: () => fetchReservationContext(),
    enabled: open && isReservation,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  // RZ5: tipul apare numai cui îi dă voie agenția; regula este verificată din nou pe server, la formular și la creare.
  const reservationAccess = useQuery({
    queryKey: ["reservation-access", currentUser?.organization?.id],
    enabled: open,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("reservation_can_create");
      if (error) throw new Error(error.message);
      return data === true;
    },
  });
  const properties = useQuery({
    queryKey: ["contract-properties"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("properties")
        .select(
          "id,title,reference,address,city,county,street,street_number,rooms,layout,floor,floor_label,comfort,bathrooms,balconies,usable_surface,surface,price,currency,negotiable,commission,owner_contact_id,property_type",
        )
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });
  const contacts = useQuery({
    queryKey: ["contract-contacts"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contacts")
        .select("id,first_name,last_name,email,phone")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });

  const c5Setter = (target: C5Target) => (next: PartyForm | ((previous: PartyForm) => PartyForm)) =>
    setC5Parties((current) => ({
      ...current,
      [target]: typeof next === "function" ? next(current[target]) : next,
    }));
  const secondSetter = (base: BaseTarget) => (next: PartyForm | ((previous: PartyForm) => PartyForm)) =>
    setSecond((current) => {
      const previous = current[base];
      // O a doua persoană la care s-a renunțat nu reapare dintr-o citire a actului terminată mai târziu.
      if (!previous) return current;
      return { ...current, [base]: typeof next === "function" ? next(previous) : next };
    });
  const setterFor = (target: PartyTarget) =>
    isSecond(target)
      ? secondSetter(baseOf(target))
      : target === "client" || target === "lender" || target === "borrower"
      ? c5Setter(target)
      : target === "landlord"
        ? setLandlord
        : target === "tenant"
          ? setTenant
          : setBeneficiary;
  const patchIdState = (target: PartyTarget, next: (state: PartyIdState) => PartyIdState) =>
    setIdStates((current) => ({ ...current, [target]: next(current[target]) }));

  /** Partea legată de un contact din CRM (pentru salvarea pe fișa clientului). */
  const scanContactFor = (target: PartyTarget) => identityContactId(contactFor(target), identityAccess);
  const contactFor = (target: PartyTarget): string => {
    if (isSecond(target)) return secondContacts[baseOf(target)] ?? "";
    if (target === "client" || target === "lender" || target === "borrower") return c5Kind || (isReservation && target === "client") ? c5Contacts[target] : "";
    if (target === "tenant") return documentKind === "rent_agreement" ? selectedContact : "";
    if (target === "beneficiary") return documentKind === "exclusive_representation" ? selectedContact : "";
    return "";
  };
  const partyFor = (target: PartyTarget): PartyForm =>
    isSecond(target)
      ? second[baseOf(target)] ?? emptyParty(SECOND_PERSON[baseOf(target)].role)
      : target === "client" || target === "lender" || target === "borrower"
      ? c5Parties[target]
      : target === "landlord" ? landlord : target === "tenant" ? tenant : beneficiary;

  /* Rezultatul scannerului unic (C4): fără imagini, doar valori și marcaje. */
  const onScanned = (target: PartyTarget, result: ScanResult) => {
    const applied = applyScanResult(result);
    setterFor(target)((previous) => ({
      ...previous,
      ...applied.values,
      docType: result.docType,
      addressSource: result.addressSource ?? (applied.values.address ? "act" : previous.addressSource),
    }));
    patchIdState(target, () => applied.state);
    // După o scanare, salvarea pe fișa clientului e bifată implicit (se salvează doar la creare).
    setSaveIdentity((current) => ({ ...current, [target]: true }));
    if (target === "client" || target === "lender" || target === "borrower")
      setC5Stored((current) => ({ ...current, [target]: null }));
    if (isSecond(target)) setSecondStored((current) => ({ ...current, [baseOf(target)]: undefined }));
    setMasked((current) => ({ ...current, [target]: undefined }));
    toast.success(applied.state.pending.length ? "Datele au fost completate. Verifică câmpurile marcate." : "Datele din act au fost completate.");
  };
  const onPartyChange = (target: PartyTarget) => (next: PartyForm) => {
    const previous = partyFor(target);
    if (next.address !== previous.address && idStates[target].scanned && next.addressSource !== "certificat_domiciliu")
      next = { ...next, addressSource: "manual" };
    setterFor(target)(next);
  };

  /** A doua persoană a unei părți: la rezervare, clientul se numește cumpărător. */
  const secondConfig = (base: BaseTarget) => (isReservation && base === "client" ? RESERVATION_SECOND_BUYER : SECOND_PERSON[base]);
  const firstParties: { label: string; target: BaseTarget }[] = isReservation
    ? [{ label: RESERVATION_ROLE_LABELS["client"] ?? "Cumpărător", target: "client" }]
    : c5Kind
    ? C5_PARTY_SLOTS[c5Kind].map((slot) => ({ label: slot.label, target: slot.target }))
    : documentKind === "rent_agreement"
      ? [{ label: "Proprietar", target: "landlord" }, { label: "Chiriaș", target: "tenant" }]
      : [{ label: "Beneficiar", target: "beneficiary" }];
  /** Părțile documentului ales, cu a doua persoană imediat după prima, acolo unde a fost adăugată. */
  const activeParties: { label: string; target: PartyTarget; state: PartyIdState }[] = firstParties.flatMap((first) => {
    const other = `${first.target}2` as SecondTarget;
    return [
      { ...first, state: idStates[first.target] },
      ...(second[first.target] ? [{ label: secondConfig(first.target).label, target: other, state: idStates[other] }] : []),
    ];
  });
  const blockers = idGenerationBlockers(activeParties.map((p) => ({ ...p, address: partyFor(p.target).address })));

  const agentParty = (): PartyForm => ({
    ...emptyParty("agent"),
    fullName:
      currentUser?.profile?.full_name ||
      currentUser?.organization?.legal_representative ||
      currentUser?.organization?.name ||
      "Reprezentant agenție",
    email: currentUser?.email || "",
  });
  const identityMeta = (target: PartyTarget) => {
    const linked = contactFor(target);
    return { contactId: linked || undefined, saveIdentity: Boolean(scanContactFor(target)) && idStates[target].scanned && saveIdentity[target] };
  };
  const partyPayload = (party: PartyForm) => ({
    ...party,
    email: party.email.trim(),
    phone: party.phone.trim() || undefined,
    address: party.address.trim() || undefined,
    cnp: party.cnp.trim() || undefined,
    idSeries: party.idSeries.trim() || undefined,
    idNumber: party.idNumber.trim() || undefined,
    idIssuer: party.idIssuer.trim() || undefined,
    idIssuedOn: party.idIssuedOn.trim() || undefined,
    birthDate: party.birthDate.trim() || undefined,
    citizenship: party.citizenship.trim() || undefined,
  });
  /** Cumpărătorul (și a doua persoană) așa cum pleacă la creare. */
  const buyerDocType = (target: "client" | "client2") =>
    reservationBuyerDocType(buyerDocChoice[target], partyFor(target).docType, masked[target]?.docType);
  /** Câmpul „Tip act” al cumpărătorului, numai la rezervare. */
  const buyerDocField = (target: "client" | "client2") => isReservation
    ? { value: buyerDocType(target), onChange: (value: ReservationDocType) => setBuyerDocChoice((current) => ({ ...current, [target]: value })) }
    : undefined;
  /** Cumpărătorul (și a doua persoană) așa cum pleacă la creare; fără alegere și fără scanare, tipul actului îl hotărăște serverul. */
  const reservationBuyers = () => [
    { ...partyPayload(c5Parties.client), docType: buyerDocChoice.client ?? c5Parties.client.docType, ...identityMeta("client") },
    ...(second.client ? [{ ...partyPayload(second.client), docType: buyerDocChoice.client2 ?? second.client.docType, ...identityMeta("client2") }] : []),
  ];
  const reservationToday = reservationContext.data?.today ?? roIsoDay();
  /** Alegerile validate sau mesajul fiecărui câmp care lipsește, cu tot cu cumpărător. */
  const reservationCheck = () => {
    const check = checkReservationForm(reservation, reservationToday);
    const buyers = reservationBuyers();
    const bad = reservationBuyerProblem(buyers);
    const errors = { ...check.errors, ...(bad ? { buyer: bad } : {}) };
    return { input: bad ? null : check.input, errors, buyers };
  };
  const reservationProblems = isReservation && reservationAttempted ? reservationCheck().errors : {};
  const reservationDateProblem = isReservation ? reservationDeedDateProblem(reservation.deedDate, reservationToday) : null;
  // Proprietatea aleasă completează adresa, etajul, camerele și prețul în EUR, fără să suprascrie ce a scris agentul.
  useEffect(() => {
    if (!isReservation) return;
    const found = properties.data?.find((property) => property.id === selectedProperty);
    if (!found) return;
    const filled = fillReservationFromProperty(latestReservation.current, found, reservationFill.current);
    reservationFill.current = filled.fill;
    setReservation(filled.form);
  }, [isReservation, selectedProperty, properties.data]);
  /** Textul contractului pentru ce este completat acum; datele actului din fișa clientului rămân mascate. */
  const reservationText = (() => {
    if (!isReservation) return "";
    const template = kindTemplates.find((item) => item.id === activeTemplate);
    if (!template) return "";
    const shown = (party: PartyForm, target: PartyTarget) => partyPayload({
      ...party, docType: target === "client" || target === "client2" ? buyerDocType(target) : party.docType ?? masked[target]?.docType, cnp: party.cnp || masked[target]?.cnp || "", idSeries: party.idSeries || masked[target]?.idSeries || "", idNumber: party.idNumber || masked[target]?.idNumber || "",
    });
    const context = reservationContext.data;
    return reservationPreviewText({
      templateBody: template.body, form: reservation, rate: context?.rate ?? null, bank: context?.bank ?? null, org: context?.org ?? null, profile: context?.profile ?? null,
      parties: [partyPayload(agentParty()), shown(c5Parties.client, "client"), ...(second.client ? [shown(second.client, "client2")] : [])],
      property: properties.data?.find((property) => property.id === selectedProperty) ?? null,
    });
  })();
  /** Duce agentul la primul câmp cu problemă, în ordinea din pagină. */
  const focusFirstReservationProblem = (errors: Partial<Record<ReservationField, string>>) => {
    setReservationTab("form");
    requestAnimationFrame(() => {
      const ids = new Set(Object.keys(errors).map((field) => reservationFieldId(field as ReservationField)));
      const node = [...document.querySelectorAll<HTMLElement>("[data-reservation-form] [id^='rz-']")].find((item) => ids.has(item.id));
      const target = node?.getAttribute("role") === "radiogroup" ? node.querySelector<HTMLElement>("[role='radio']") ?? node : node;
      target?.focus();
      node?.scrollIntoView?.({ block: "center" });
    });
  };
  const create = useMutation({
    mutationFn: async () => {
      if (!activeTemplate) throw new Error("Șablonul documentului nu este disponibil.");
      if (isReservation) {
        const { input, buyers } = reservationCheck();
        if (!input) throw new Error("Completează câmpurile marcate.");
        return runCreateReservation({
          data: withRequestId({
            templateId: activeTemplate,
            propertyId: selectedProperty || undefined,
            contactId: c5Contacts.client || undefined,
            parties: [partyPayload(agentParty()), ...buyers],
            reservation: input,
          }),
        });
      }
      if (documentKind === "rent_agreement" && !selectedProperty && !manualPropertyAddress.trim()) {
        throw new Error("Completează adresa imobilului.");
      }
      if (c5Kind) {
        const withMeta = Object.fromEntries(
          (Object.keys(c5Parties) as C5Target[]).map((target) => [
            target,
            {
              ...partyPayload(c5Parties[target]),
              ...identityMeta(target),
            },
          ]),
        ) as Record<C5Target, ReturnType<typeof partyPayload> & { contactId?: string; saveIdentity?: boolean }>;
        // DP1: a doua persoană a părților acestui tip, cu aceleași date și aceeași legătură cu un contact.
        const secondMeta = Object.fromEntries(
          C5_PARTY_SLOTS[c5Kind].flatMap((slot) => {
            const other = second[slot.target];
            return other ? [[slot.target, { ...partyPayload(other), ...identityMeta(`${slot.target}2`) }]] : [];
          }),
        ) as Partial<typeof withMeta>;
        for (const party of [...Object.values(withMeta), ...Object.values(secondMeta)])
          if (party.cnp && !isValidCnp(party.cnp))
            throw new Error(`CNP-ul pentru ${party.fullName} nu este valid.`);
        const request = buildC5Request(c5Kind, c5Form, withMeta, partyPayload(agentParty()), secondMeta);
        const refusal = coPartyRefusal(request.parties);
        if (refusal) throw new Error(refusal);
        return runCreateOnce({
          data: {
            templateId: activeTemplate,
            propertyId: selectedProperty || undefined,
            contactId: c5Contacts.client || undefined,
            ...request,
          },
        });
      }
      const withSecond = (target: BaseTarget, party: PartyForm) => {
        const other = second[target];
        return [
          { ...party, ...identityMeta(target) },
          ...(other ? [{ ...other, ...identityMeta(`${target}2`) }] : []),
        ];
      };
      const clientParties =
        documentKind === "rent_agreement"
          ? [...withSecond("landlord", landlord), ...withSecond("tenant", tenant)]
          : withSecond("beneficiary", beneficiary);
      if (clientParties.some((party) => party.fullName.trim().length < 3))
        throw new Error("Completează numele tuturor părților.");
      for (const party of clientParties)
        if (party.cnp && !isValidCnp(party.cnp))
          throw new Error(`CNP-ul pentru ${party.fullName} nu este valid.`);
      const refusal = coPartyRefusal(clientParties);
      if (refusal) throw new Error(refusal);
      const cleanInventory = (inventory ?? []).filter((item) =>
        item.name.trim(),
      );
      const parties =
        documentKind === "rent_agreement"
          ? clientParties
          : [
              {
                ...emptyParty("agent"),
                fullName:
                  currentUser?.profile?.full_name ||
                  currentUser?.organization?.legal_representative ||
                  currentUser?.organization?.name ||
                  "Reprezentant agenție",
                email: currentUser?.email || "",
              },
              ...clientParties,
            ];
      return runCreateOnce({
        data: {
          templateId: activeTemplate,
          kind: documentKind,
          propertyId: selectedProperty || undefined,
          manualPropertyAddress:
            documentKind === "rent_agreement" && !selectedProperty ? manualPropertyAddress : undefined,
          manualRooms:
            documentKind === "rent_agreement" && !selectedProperty ? manualRooms : undefined,
          contactId: selectedContact || undefined,
          price:
            documentKind === "exclusive_representation"
              ? exclusiveProperty.price
                ? Number(exclusiveProperty.price)
                : undefined
              : rent
                ? Number(rent)
                : undefined,
          currency:
            documentKind === "exclusive_representation" ? exclusiveProperty.currency : currency,
          durationMonths: durationMonths
            ? Number(durationMonths)
            : documentKind === "exclusive_representation"
              ? 6
              : undefined,
          startDate: startDate || undefined,
          destination: destination.trim() || undefined,
          deposit: deposit ? Number(deposit) : undefined,
          includeInventory: documentKind === "rent_agreement" && includeInventory,
          inventory: includeInventory ? cleanInventory : undefined,
          commission: documentKind === "exclusive_representation" ? commission : undefined,
          negotiable: documentKind === "exclusive_representation" ? negotiable : undefined,
          exclusiveProperty:
            documentKind === "exclusive_representation" ? exclusiveProperty : undefined,
          parties: parties.map((party) => ({
            ...party,
            email: party.email.trim(),
            phone: party.phone.trim() || undefined,
            address: party.address.trim() || undefined,
            cnp: party.cnp.trim() || undefined,
            idSeries: party.idSeries.trim() || undefined,
            idNumber: party.idNumber.trim() || undefined,
            idIssuer: party.idIssuer.trim() || undefined,
            idIssuedOn: party.idIssuedOn.trim() || undefined,
            birthDate: party.birthDate.trim() || undefined,
            citizenship: party.citizenship.trim() || undefined,
          })),
        },
      });
    },
    onSuccess: ({ id, identityWarning, companyWarning }) => {
      toast.success("Contract creat.");
      if (identityWarning) toast.warning(identityWarning, { duration: 12000 });
      if (companyWarning) toast.warning(companyWarning, { duration: 12000 });
      onOpenChange(false);
      navigate({ to: "/app/contracts/$id", params: { id } });
    },
    onError: (error: Error) => toastError(error),
  });

  const selectC5Contact = async (target: C5Target, value: string) => {
    const contactId = value === "none" ? "" : value;
    setC5Contacts((current) => ({ ...current, [target]: contactId }));
    setSaveIdentity((current) => ({ ...current, [target]: false }));
    setC5Stored((current) => ({ ...current, [target]: null }));
    setMasked((current) => ({ ...current, [target]: undefined }));
    const found = contacts.data?.find((contact) => contact.id === contactId);
    if (!found) return;
    c5Setter(target)((previous) => ({
      ...previous,
      fullName: [found.first_name, found.last_name].filter(Boolean).join(" ") || previous.fullName,
      email: found.email ?? previous.email,
      phone: found.phone ?? previous.phone,
    }));
    try {
      // Serverul verifică accesul (admin agenție / agent responsabil) și întoarce doar date mascate.
      const result = await runIdentity({ data: { contactId } });
      setIdentityAccess((m) => ({ ...m, [contactId]: result.canAccessIdentity }));
      const identity = result.identity;
      if (!identity) return;
      c5Setter(target)((previous) => ({
        ...previous,
        fullName: identity.full_name || previous.fullName,
        address: identity.address ?? previous.address,
        citizenship: identity.citizenship ?? previous.citizenship,
        idIssuer: identity.id_issuer ?? previous.idIssuer,
        idIssuedOn: identity.id_issued_on ?? previous.idIssuedOn,
        birthDate: identity.birth_date ?? previous.birthDate,
        cnp: "",
        idSeries: "",
        idNumber: "",
      }));
      setC5Stored((current) => ({
        ...current,
        [target]: `Date din fișa clientului: CNP ${identity.cnp ?? "—"}, seria ${identity.idSeries ?? "—"} nr. ${identity.idNumber ?? "—"}. Se completează automat la creare.`,
      }));
      setMasked((current) => ({ ...current, [target]: { cnp: identity.cnp ?? "", idSeries: identity.idSeries ?? "", idNumber: identity.idNumber ?? "", docType: identity.doc_type as PartyForm["docType"] } }));
    } catch {
      setIdentityAccess((m) => ({ ...m, [contactId]: false }));
      /* Fără acces la identitate: rămân doar datele de contact. */
    }
  };

  /** DP1: a doua persoană se leagă de un contact la fel ca prima persoană a aceleiași părți. */
  const selectSecondContact = async (base: BaseTarget, value: string) => {
    const contactId = value === "none" ? "" : value;
    const target = `${base}2` as SecondTarget;
    setSecondContacts((current) => ({ ...current, [base]: contactId }));
    setSaveIdentity((current) => ({ ...current, [target]: false }));
    setSecondStored((current) => ({ ...current, [base]: undefined }));
    setMasked((current) => ({ ...current, [target]: undefined }));
    const found = contacts.data?.find((contact) => contact.id === contactId);
    if (!found) return;
    secondSetter(base)((previous) => ({
      ...previous,
      fullName: [found.first_name, found.last_name].filter(Boolean).join(" ") || previous.fullName,
      email: found.email ?? previous.email,
      phone: found.phone ?? previous.phone,
    }));
    try {
      const result = await runIdentity({ data: { contactId } });
      setIdentityAccess((m) => ({ ...m, [contactId]: result.canAccessIdentity }));
      const identity = result.identity;
      // La chiriaș și la beneficiar, ca la prima persoană, datele actului se completează doar pe server, la creare.
      if (!identity || !isC5Target(base)) return;
      secondSetter(base)((previous) => ({
        ...previous,
        fullName: identity.full_name || previous.fullName,
        address: identity.address ?? previous.address,
        citizenship: identity.citizenship ?? previous.citizenship,
        idIssuer: identity.id_issuer ?? previous.idIssuer,
        idIssuedOn: identity.id_issued_on ?? previous.idIssuedOn,
        birthDate: identity.birth_date ?? previous.birthDate,
        cnp: "",
        idSeries: "",
        idNumber: "",
      }));
      setSecondStored((current) => ({
        ...current,
        [base]: `Date din fișa clientului: CNP ${identity.cnp ?? "—"}, seria ${identity.idSeries ?? "—"} nr. ${identity.idNumber ?? "—"}. Se completează automat la creare.`,
      }));
      setMasked((current) => ({ ...current, [target]: { cnp: identity.cnp ?? "", idSeries: identity.idSeries ?? "", idNumber: identity.idNumber ?? "", docType: identity.doc_type as PartyForm["docType"] } }));
    } catch {
      setIdentityAccess((m) => ({ ...m, [contactId]: false }));
    }
  };
  const addSecond = (base: BaseTarget) =>
    setSecond((current) => (current[base] ? current : { ...current, [base]: emptyParty(SECOND_PERSON[base].role) }));
  /** Fereastra își păstrează starea cât pagina e deschisă: tot ce ține de a doua persoană pleacă odată cu ea. */
  const dropSecond = (base: BaseTarget) => {
    const target = `${base}2` as SecondTarget;
    setSecond((current) => ({ ...current, [base]: undefined }));
    setSecondContacts((current) => ({ ...current, [base]: undefined }));
    setSecondStored((current) => ({ ...current, [base]: undefined }));
    setIdStates((current) => ({ ...current, [target]: emptyPartyIdState }));
    setSaveIdentity((current) => ({ ...current, [target]: false }));
    setMasked((current) => ({ ...current, [target]: undefined }));
    if (target === "client2") setBuyerDocChoice((current) => ({ ...current, client2: undefined }));
  };
  /** Sub fiecare parte: butonul de adăugare sau a doua persoană, cu aceleași câmpuri ca prima. */
  const secondPerson = (base: BaseTarget) => {
    const config = secondConfig(base);
    const target = `${base}2` as SecondTarget;
    const party = second[base];
    if (!party) {
      return (
        <Button type="button" variant="outline" size="sm" className="min-h-10 w-full sm:w-auto" onClick={() => addSecond(base)}>
          <UserPlus className="size-4" /> {config.add}
        </Button>
      );
    }
    return (
      <div className="space-y-3" data-second-person={base}>
        {config.linkable ? (
          <div className="space-y-1.5">
            <Label>{config.label}: alege din CRM</Label>
            <Select value={secondContacts[base] || "none"} onValueChange={(value) => void selectSecondContact(base, value)}>
              <SelectTrigger aria-label={`${config.label} din CRM`}>
                <SelectValue placeholder="Fără contact" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Fără contact</SelectItem>
                {contacts.data?.map((contact) => (
                  <SelectItem key={contact.id} value={contact.id}>
                    {[contact.first_name, contact.last_name].filter(Boolean).join(" ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        {secondStored[base] ? (
          <p className="flex items-start gap-1.5 rounded-md border border-border bg-muted/40 p-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
            {secondStored[base]}
          </p>
        ) : null}
        <PartySection
          title={config.title}
          party={party}
          onChange={onPartyChange(target)}
          idState={idStates[target]}
          target={target}
          contactId={scanContactFor(target)}
          onScanned={(result) => onScanned(target, result)}
          onConfirm={() => patchIdState(target, confirmPendingFields)}
          saveIdentity={saveIdentity[target]}
          onSaveIdentity={(v) => setSaveIdentity((c) => ({ ...c, [target]: v }))}
          docType={target === "client2" ? buyerDocField("client2") : undefined}
        />
        <Button type="button" variant="ghost" size="sm" className="min-h-10 w-full sm:w-auto" onClick={() => dropSecond(base)}>
          <UserMinus className="size-4" /> Renunță la a doua persoană
        </Button>
      </div>
    );
  };

  const selectContact = (value: string) => {
    setSelectedContact(value === "none" ? "" : value);
    const found = contacts.data?.find((contact) => contact.id === value);
    if (found) {
      const setter = documentKind === "rent_agreement" ? setTenant : setBeneficiary;
      setter((previous) => ({
        ...previous,
        fullName:
          [found.first_name, found.last_name].filter(Boolean).join(" ") || previous.fullName,
        email: found.email ?? previous.email,
        phone: found.phone ?? previous.phone,
      }));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={isReservation ? "max-h-[92vh] max-w-[1400px] overflow-y-auto sm:w-[calc(100vw-2rem)]" : "max-h-[92vh] max-w-5xl overflow-y-auto"}>
        <DialogHeader>
          <DialogTitle>Document nou</DialogTitle>
          <DialogDescription>
            Alege documentul, completează datele și verifică informațiile citite din act.
          </DialogDescription>
        </DialogHeader>
        {agencyProblem ? (
          <p role="alert" className="rounded-[12px] border border-destructive/40 bg-danger-tint p-3 text-sm text-destructive">
            {agencyProblem}
          </p>
        ) : null}
        {readiness.data?.warning && !readiness.data.blocked ? (
          <p role="status" className="flex items-start gap-1.5 rounded-[12px] border border-gold/40 bg-gold-tint p-3 text-sm text-foreground">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {readiness.data.warning}
          </p>
        ) : null}
        {(documentKind === "exclusive_representation" || documentKind === "commission" || documentKind === "viewing" || isReservation) && numberSeries.isSuccess && !numberSeries.data.some((row) => row.kind === documentKind && row.series) ? (
          <p className="text-sm text-muted-foreground">Setează seria în Setări → Numerotare contracte</p>
        ) : null}
        {(() => {
          const current = documentKind === "exclusive_representation"
            ? [{ ...beneficiary, stored: false }, ...(second.beneficiary ? [{ ...second.beneficiary, stored: false }] : [])]
            : documentKind === "commission" || documentKind === "viewing"
              ? [
                  { ...c5Parties.client, stored: Boolean(c5Stored.client) },
                  ...(second.client ? [{ ...second.client, stored: Boolean(secondStored.client) }] : []),
                ]
              : [];
          const attach = shouldAttachGdprNotice(documentKind, current.map((p) => ({
            role: p.role, cnp: p.cnp || (p.stored ? "stored" : ""), idSeries: p.idSeries, idNumber: p.idNumber,
          })));
          return attach ? <p className="text-sm text-muted-foreground">{GDPR_NOTICE_INFO}</p> : null;
        })()}
        {((formBody: ReactNode) => isReservation ? (
          <ReservationLayout tab={reservationTab} onTab={setReservationTab} form={formBody}
            preview={<ReservationPreview text={reservationText} className="max-h-[70vh] lg:max-h-[calc(92vh-11rem)]" />} />
        ) : formBody)(<>
        <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <div className="space-y-1.5">
            <Label>Tip document</Label>
            <Select
              value={documentKind}
              onValueChange={(value) => {
                setDocumentKind(value as typeof documentKind);
                setTemplateId("");
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rent_agreement">Contract de închiriere</SelectItem>
                <SelectItem value="exclusive_representation">
                  Contract de reprezentare exclusivă
                </SelectItem>
                <SelectItem value="commission">Contract de comision</SelectItem>
                <SelectItem value="loan_for_use">Contract de comodat</SelectItem>
                <SelectItem value="viewing">Contract de vizionare</SelectItem>
                {reservationAccess.data === true || isReservation ? <SelectItem value={RESERVATION_KIND}>{RESERVATION_KIND_LABEL}</SelectItem> : null}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Șablon</Label>
            <Select value={activeTemplate} onValueChange={setTemplateId}>
              <SelectTrigger>
                <SelectValue placeholder="Alege șablonul" />
              </SelectTrigger>
              <SelectContent>
                {kindTemplates.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                    {item.isPlatform ? " · Habitoo" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <ContractLanguageSelect value={secondLanguage} onChange={setSecondLanguage} disabled={create.isPending} />
          </div>
          <div className="space-y-1.5">
            <Label>Proprietate</Label>
            <Select
              value={selectedProperty || "none"}
              onValueChange={(value) => {
                setSelectedProperty(value === "none" ? "" : value);
                const found = properties.data?.find((property) => property.id === value);
                if (isReservation) {
                  // RZ2B: câmpurile rezervării se completează din efectul de mai sus; proprietarul nu este cumpărătorul.
                } else if (found && c5Kind) {
                  setC5Form((current) => ({
                    ...current,
                    commission: commissionText(found.commission, current.transactionType) || current.commission,
                    propertyAddress:
                      [found.address, found.city, found.county].filter(Boolean).join(", ") ||
                      current.propertyAddress,
                  }));
                } else if (found) {
                  setRent(found.price ? String(found.price) : "");
                  setCurrency(found.currency ?? "EUR");
                  setCommission(found.commission ?? "3");
                  setNegotiable(found.negotiable ? "DA" : "NU");
                  setExclusiveProperty({
                    locality: found.city ?? "",
                    street: found.street ?? "",
                    streetNumber: found.street_number ?? "",
                    county: found.county ?? "",
                    rooms: found.rooms == null ? "" : String(found.rooms),
                    layout: found.layout ?? "",
                    floor: found.floor_label ?? (found.floor == null ? "" : String(found.floor)),
                    comfort: found.comfort ?? "",
                    bathrooms: found.bathrooms == null ? "" : String(found.bathrooms),
                    balconies: found.balconies == null ? "" : String(found.balconies),
                    usableSurface:
                      found.usable_surface == null
                        ? found.surface == null
                          ? ""
                          : String(found.surface)
                        : String(found.usable_surface),
                    price: found.price == null ? "" : String(found.price),
                    currency: found.currency ?? "EUR",
                  });
                  if (found.owner_contact_id) {
                    setSelectedContact(found.owner_contact_id);
                    selectContact(found.owner_contact_id);
                  }
                }
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Alege proprietatea" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Fără proprietate</SelectItem>
                {properties.data?.map((property) => (
                  <SelectItem key={property.id} value={property.id}>
                    {property.reference ? `${property.reference} · ` : ""}
                    {property.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {documentKind === "rent_agreement" && !selectedProperty ? (
              <div className="space-y-3 pt-2">
                <div className="space-y-1.5">
                  <Label htmlFor="manual-property-address">Adresa imobilului</Label>
                  <Input
                    id="manual-property-address"
                    value={manualPropertyAddress}
                    onChange={(event) => setManualPropertyAddress(event.target.value)}
                    placeholder="Str. …, nr. …, bl. …, ap. …, localitate, județ"
                    maxLength={300}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-rooms">Număr camere</Label>
                  <Input
                    id="manual-rooms"
                    value={manualRooms}
                    onChange={(event) => setManualRooms(event.target.value)}
                    maxLength={20}
                  />
                </div>
              </div>
            ) : null}
          </div>
          {c5Kind || isReservation ? null : (
          <div className="space-y-1.5">
            <Label>{documentKind === "rent_agreement" ? "Chiriaș" : "Beneficiar"} din CRM</Label>
            <Select value={selectedContact || "none"} onValueChange={selectContact}>
              <SelectTrigger>
                <SelectValue placeholder="Fără contact" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Fără contact</SelectItem>
                {contacts.data?.map((contact) => (
                  <SelectItem key={contact.id} value={contact.id}>
                    {[contact.first_name, contact.last_name].filter(Boolean).join(" ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          )}
          {c5Kind || isReservation ? null : documentKind === "exclusive_representation" ? (
            <>
              <Field label="Comision (%)" value={commission} onChange={setCommission} />
              <Field
                label="Durată (luni)"
                value={durationMonths || "6"}
                onChange={(value) => setDurationMonths(value.replace(/\D/g, ""))}
              />
              <div className="space-y-1.5">
                <Label>Negociabil</Label>
                <Select
                  value={negotiable}
                  onValueChange={(value) => setNegotiable(value as "DA" | "NU")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DA">DA</SelectItem>
                    <SelectItem value="NU">NU</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : (
            <>
              <Field label="Destinație" value={destination} onChange={setDestination} />
              <Field
                label="Durată (luni)"
                value={durationMonths}
                onChange={(value) => setDurationMonths(value.replace(/\D/g, ""))}
              />
              <Field
                label="Data începerii"
                value={startDate}
                onChange={setStartDate}
                placeholder="ZZ.LL.AAAA"
              />
              <Field
                label="Chirie lunară"
                value={rent}
                onChange={(value) => setRent(value.replace(/[^\d.]/g, ""))}
              />
              <Field label="Monedă" value={currency} onChange={setCurrency} />
              <Field
                label="Garanție"
                value={deposit}
                onChange={(value) => setDeposit(value.replace(/[^\d.]/g, ""))}
              />
            </>
          )}
        </div>

        {isReservation ? (
          <ReservationFields
            form={reservation}
            onChange={setReservation}
            errors={reservationProblems}
            today={reservationToday}
            rate={reservationContext.data?.rate ?? null}
            rateKnown={reservationContext.isSuccess}
            ibanMissing={reservation.reservationMethod === "transfer" && reservationContext.data?.bankRead === true && !reservationContext.data.bank?.iban}
            admin={reservationContext.data?.isAdmin ?? currentUser?.role === "agency_admin"}
            buyer={
              <>
                <div className="space-y-1.5">
                  <Label>Cumpărător: alege din CRM</Label>
                  <Select value={c5Contacts.client || "none"} onValueChange={(value) => void selectC5Contact("client", value)}>
                    <SelectTrigger aria-label="Cumpărător din CRM">
                      <SelectValue placeholder="Fără contact" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Fără contact</SelectItem>
                      {contacts.data?.map((contact) => (
                        <SelectItem key={contact.id} value={contact.id}>
                          {[contact.first_name, contact.last_name].filter(Boolean).join(" ")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {c5Stored.client ? (
                  <p className="flex items-start gap-1.5 rounded-md border border-border bg-muted/40 p-2 text-xs text-muted-foreground">
                    <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
                    {c5Stored.client}
                  </p>
                ) : null}
                <PartySection
                  title="Cumpărător"
                  party={c5Parties.client}
                  onChange={onPartyChange("client")}
                  idState={idStates.client}
                  target="client"
                  contactId={scanContactFor("client")}
                  onScanned={(result) => onScanned("client", result)}
                  onConfirm={() => patchIdState("client", confirmPendingFields)}
                  saveIdentity={saveIdentity.client}
                  onSaveIdentity={(v) => setSaveIdentity((c) => ({ ...c, client: v }))}
                  docType={buyerDocField("client")}
                />
                {secondPerson("client")}
              </>
            }
          />
        ) : c5Kind ? (
          <>
            <C5Fields
              kind={c5Kind}
              form={c5Form}
              onChange={setC5Form}
              properties={(properties.data ?? []).map((p) => ({
                id: p.id,
                label: `${p.reference ? `${p.reference} · ` : ""}${p.title ?? ""}`,
              }))}
            />
            <div className="grid gap-4 lg:grid-cols-2">
              {C5_PARTY_SLOTS[c5Kind].map((slot, index) => (
                <div key={slot.target} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label>{slot.label}: alege din CRM</Label>
                    <Select
                      value={c5Contacts[slot.target] || "none"}
                      onValueChange={(value) => void selectC5Contact(slot.target, value)}
                    >
                      <SelectTrigger aria-label={`${slot.label} din CRM`}>
                        <SelectValue placeholder="Fără contact" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Fără contact</SelectItem>
                        {contacts.data?.map((contact) => (
                          <SelectItem key={contact.id} value={contact.id}>
                            {[contact.first_name, contact.last_name].filter(Boolean).join(" ")}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {c5Stored[slot.target] ? (
                    <p className="flex items-start gap-1.5 rounded-md border border-border bg-muted/40 p-2 text-xs text-muted-foreground">
                      <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
                      {c5Stored[slot.target]}
                    </p>
                  ) : null}
                  <PartySection
                    title={`${index + 1}. ${slot.label}`}
                    party={c5Parties[slot.target]}
                    onChange={onPartyChange(slot.target)}
                    idState={idStates[slot.target]}
                    target={slot.target}
                    contactId={scanContactFor(slot.target)}
                    onScanned={(result) => onScanned(slot.target, result)}
                    onConfirm={() => patchIdState(slot.target, confirmPendingFields)}
                    saveIdentity={saveIdentity[slot.target]}
                    onSaveIdentity={(v) => setSaveIdentity((c) => ({ ...c, [slot.target]: v }))}
                  />
                  {secondPerson(slot.target)}
                </div>
              ))}
            </div>
          </>
        ) : documentKind === "rent_agreement" ? (
          <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <div className="space-y-3">
            <PartySection
              title="1. Proprietar (locator)"
              party={landlord}
              onChange={onPartyChange("landlord")}
              idState={idStates.landlord}
              target="landlord"
              contactId={scanContactFor("landlord")}
              onScanned={(result) => onScanned("landlord", result)}
              onConfirm={() => patchIdState("landlord", confirmPendingFields)}
              saveIdentity={saveIdentity.landlord}
              onSaveIdentity={(v) => setSaveIdentity((c) => ({ ...c, landlord: v }))}
            />
            {secondPerson("landlord")}
            </div>
            <div className="space-y-3">
            <PartySection
              title="2. Chiriaș (locatar)"
              party={tenant}
              onChange={onPartyChange("tenant")}
              idState={idStates.tenant}
              target="tenant"
              contactId={scanContactFor("tenant")}
              onScanned={(result) => onScanned("tenant", result)}
              onConfirm={() => patchIdState("tenant", confirmPendingFields)}
              saveIdentity={saveIdentity.tenant}
              onSaveIdentity={(v) => setSaveIdentity((c) => ({ ...c, tenant: v }))}
            />
            {secondPerson("tenant")}
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-3 rounded-[14px] border border-border bg-card p-4 sm:grid-cols-3 sm:p-5">
              <h3 className="sm:col-span-3 text-sm font-semibold">Date proprietate (editabile)</h3>
              {Object.entries(exclusiveProperty).map(([key, value]) => (
                <Field
                  key={key}
                  label={
                    (
                      {
                        locality: "Localitate",
                        street: "Stradă",
                        streetNumber: "Număr",
                        county: "Județ",
                        rooms: "Camere",
                        layout: "Compartimentare",
                        floor: "Etaj",
                        comfort: "Confort",
                        bathrooms: "Băi",
                        balconies: "Balcoane",
                        usableSurface: "Suprafață utilă",
                        price: "Preț",
                        currency: "Monedă",
                      } as Record<string, string>
                    )[key] ?? key
                  }
                  value={value}
                  onChange={(next) =>
                    setExclusiveProperty((current) => ({ ...current, [key]: next }))
                  }
                />
              ))}
            </div>
            <PartySection
              title="Beneficiar"
              party={beneficiary}
              onChange={onPartyChange("beneficiary")}
              idState={idStates.beneficiary}
              target="beneficiary"
              contactId={scanContactFor("beneficiary")}
              onScanned={(result) => onScanned("beneficiary", result)}
              onConfirm={() => patchIdState("beneficiary", confirmPendingFields)}
              saveIdentity={saveIdentity.beneficiary}
              onSaveIdentity={(v) => setSaveIdentity((c) => ({ ...c, beneficiary: v }))}
            />
            {secondPerson("beneficiary")}
          </>
        )}

        {documentKind === "rent_agreement" ? (
          <div className="space-y-4 rounded-[14px] border border-border bg-card p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <Checkbox
                id="include-inventory"
                checked={includeInventory}
                onCheckedChange={(checked) => {
                  const next = checked === true;
                  setIncludeInventory(next);
                  if (next && inventory === null) setInventory([]);
                }}
              />
              <div>
                <Label htmlFor="include-inventory">Include proces-verbal de predare-primire</Label>
                <p className="text-xs text-muted-foreground">
                  Anexa se include în același PDF și se semnează împreună cu contractul.
                </p>
              </div>
            </div>
            {includeInventory ? (
              <InventoryEditor
                items={inventory ?? []}
                onChange={setInventory}
              />
            ) : null}
          </div>
        ) : null}
        {blockers.length > 0 ? (
          <ul className="space-y-1 rounded-[12px] border border-gold/40 bg-gold-tint p-3 text-xs text-foreground">
            {blockers.map((item) => (
              <li key={item} className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        ) : null}
        {create.isError && (secondLanguage || isReservation) ? (
          <p role="alert" className="rounded-[12px] border border-destructive/40 bg-danger-tint p-3 text-sm text-destructive">
            Contractul nu a fost creat. {create.error instanceof Error ? create.error.message : ""} Datele completate au rămas în fereastră.
          </p>
        ) : null}
        </>)}
        <DialogFooter>
          {isReservation && reservationDateProblem ? (
            <p role="status" className="text-xs text-muted-foreground sm:mr-auto sm:self-center">{reservationDateProblem}</p>
          ) : null}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Anulează
          </Button>
          <Button
            onClick={() => {
              // O a doua apăsare, cât prima cerere e în lucru, nu pornește nimic.
              if (creating.current) return;
              if (isReservation) {
                const { errors } = reservationCheck();
                setReservationAttempted(true);
                if (Object.keys(errors).length > 0) { focusFirstReservationProblem(errors); return; }
              }
              creating.current = true;
              create.mutate(undefined, { onSettled: () => { creating.current = false; } });
            }}
            disabled={create.isPending || blockers.length > 0 || agencyProblem !== null || reservationDateProblem !== null}
          >
            {create.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {create.isPending && secondLanguage ? "Se traduce contractul…" : "Creează contractul"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PartySection({
  title,
  party,
  onChange,
  idState,
  target,
  contactId,
  onScanned,
  onConfirm,
  saveIdentity,
  onSaveIdentity,
  docType,
}: {
  title: string;
  party: PartyForm;
  onChange: (party: PartyForm) => void;
  idState: PartyIdState;
  target: string;
  contactId: string;
  onScanned: (result: ScanResult) => void;
  onConfirm: () => void;
  saveIdentity: boolean;
  onSaveIdentity: (value: boolean) => void;
  /** RZ2C: „Tip act”, numai unde formularul îl cere (cumpărătorul din contractul de rezervare). */
  docType?: { value: ReservationDocType; onChange: (value: ReservationDocType) => void } | undefined;
}) {
  const set = (key: keyof PartyForm, value: string) => onChange({ ...party, [key]: value });
  const badge = (key: IdFormKey) =>
    idState.pending.includes(key) ? "pending" : idState.verified.includes(key) ? "verified" : null;
  const warningFor = (key: IdFormKey) => idState.flags[key]?.join(" · ");
  return (
    <section className="min-w-0 space-y-4 rounded-[14px] border border-border bg-card p-4 sm:p-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      <IdScanPanel contactId={contactId || null} idPrefix={`party-${target}`} onResult={onScanned} />
      {idState.warnings.map((w) => (
        <p key={w} className="flex items-start gap-1.5 rounded-[12px] border border-gold/40 bg-gold-tint p-2 text-xs">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {ID_WARNING_MESSAGES[w] ?? w}
        </p>
      ))}
      {idState.needsAddress && !party.address.trim() ? (
        <p className="flex items-start gap-1.5 rounded-[12px] border border-destructive/40 bg-danger-tint p-2 text-xs">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
          Buletinul cu cip nu are domiciliul tipărit. Scanează mai sus certificatul de atestare a domiciliului sau completează domiciliul manual.
        </p>
      ) : null}
      {idState.pending.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs">
          <span className="min-w-0">Unele câmpuri sunt marcate „de verificat”. Verifică-le, apoi confirmă.</span>
          <Button type="button" size="sm" onClick={onConfirm}>
            <CheckCircle2 className="size-3.5" /> Am verificat datele
          </Button>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nume complet" value={party.fullName} onChange={(value) => set("fullName", value)}
          className="sm:col-span-2" badge={badge("fullName")} warning={warningFor("fullName")} />
        <Field label="CNP" value={party.cnp} onChange={(value) => set("cnp", value.replace(/\D/g, "").slice(0, 13))}
          badge={badge("cnp")} warning={warningFor("cnp")} />
        <Field label="Cetățenie" value={party.citizenship} onChange={(value) => set("citizenship", value)}
          badge={badge("citizenship")} warning={warningFor("citizenship")} />
        {docType ? (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={`party-${target}-act`}>Tip act</Label>
            <Select value={docType.value} onValueChange={(value) => docType.onChange(value as ReservationDocType)}>
              <SelectTrigger id={`party-${target}-act`} className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                {RESERVATION_DOC_TYPES.map((type) => <SelectItem key={type} value={type}>{SCAN_DOC_TYPE_LABELS[type]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <Field label="Serie act" value={party.idSeries} onChange={(value) => set("idSeries", value)}
          badge={badge("idSeries")} warning={warningFor("idSeries")} />
        <Field label="Număr act" value={party.idNumber} onChange={(value) => set("idNumber", value)}
          badge={badge("idNumber")} warning={warningFor("idNumber")} />
        <Field label="Eliberat de" value={party.idIssuer} onChange={(value) => set("idIssuer", value)}
          badge={badge("idIssuer")} warning={warningFor("idIssuer")} />
        <Field label="Data eliberării" value={party.idIssuedOn} onChange={(value) => set("idIssuedOn", value)}
          placeholder="ZZ.LL.AAAA" badge={badge("idIssuedOn")} warning={warningFor("idIssuedOn")} />
        <Field label="Data nașterii" value={party.birthDate} onChange={(value) => set("birthDate", value)}
          placeholder="ZZ.LL.AAAA" badge={badge("birthDate")} warning={warningFor("birthDate")} />
        <Field label="Domiciliu" value={party.address} onChange={(value) => set("address", value)}
          className="sm:col-span-2" badge={badge("address")} warning={warningFor("address")} />
        <Field label="Email" value={party.email} onChange={(value) => set("email", value)} />
        <Field label="Telefon" value={party.phone} onChange={(value) => set("phone", value)} />
      </div>
      {contactId && idState.scanned ? (
        <div className="flex items-center gap-2">
          <Checkbox id={`save-identity-${target}`} checked={saveIdentity} onCheckedChange={(checked) => onSaveIdentity(checked === true)} />
          <Label htmlFor={`save-identity-${target}`} className="text-xs">Salvează datele și pe fișa clientului</Label>
        </div>
      ) : null}
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  className,
  badge,
  warning,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  badge?: "verified" | "pending" | null;
  warning?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Label>{label}</Label>
        {badge === "verified" ? (
          <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success">
            verificat
          </span>
        ) : null}
        {badge === "pending" ? (
          <span className="rounded-full bg-gold-tint px-2 py-0.5 text-[10px] font-medium text-warning-text">
            de verificat
          </span>
        ) : null}
      </div>
      <Input
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {warning ? (
        <p className="flex items-start gap-1.5 text-[11px] text-warning-text">
          <AlertTriangle className="mt-0.5 size-3 shrink-0" />
          {warning}
        </p>
      ) : null}
    </div>
  );
}
