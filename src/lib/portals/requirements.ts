/**
 * Validare pre-publicare, declarativă și pură.
 *
 * Fiecare portal își declară EXPLICIT câmpurile obligatorii (blocante) și cele
 * permise/opționale (trimise doar dacă există date reale). Regulile sunt exact
 * cele verificate de mapper-ele fiecărui portal — aici sunt centralizate ca să
 * putem arăta lista în interfață ȘI să blocăm publicarea înainte de orice apel
 * către portal. Nu inventăm cerințe: dacă un portal nu declară reguli proprii,
 * se aplică doar setul comun minim.
 */

import { missingBucharestSector } from "@/lib/bucharest-sector";
import { SECTOR_REQUIRED_MESSAGE } from "./portal-confirmation";
import { HOMEPITCH_MAX_TITLE } from "./homepitch/mapper";
import { getPortalDefinition } from "./registry";
import { IMOBILIARE_DESCRIPTION_MIN, IMOBILIARE_TITLE_MAX } from "./imobiliare/config";
import { normalizeImobiliareMobile } from "./imobiliare/contact";
import { imobiliareFloorReasons } from "./imobiliare/mapper";
import { housingTypeFor } from "./imobiliare/taxonomy";
import { LACHEIE_MIN_DESCRIPTION, LACHEIE_MIN_TITLE } from "./lacheie/mapper";
import { IMOSPOT_MIN_DESCRIPTION, IMOSPOT_MIN_TITLE } from "./imospot/mapper";
import {
  ROMIMO_LAYOUTS,
  ROMIMO_TEXT_MIN,
  ROMIMO_TITLE_MAX,
  ROMIMO_TITLE_MIN,
} from "./romimo/mapper";
import {
  STORIA_MAX_TITLE,
  STORIA_MIN_DESCRIPTION,
  STORIA_MIN_TITLE,
} from "./storia/mapper";

/** Datele reale ale ofertei, extrase din baza de date (niciun câmp inventat). */
export type PortalRequirementSubject = {
  title: string | null;
  description: string | null;
  propertyType: string | null;
  forSale: boolean;
  forRent: boolean;
  price: number | null;
  currency: string | null;
  city: string | null;
  county: string | null;
  /** Codul SIRUTA al localității, din care se citește sectorul Bucureștiului (PI2). */
  localitySirutaCode?: number | string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  imageCount: number;
  rooms: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  buildYear: number | null;
  usableSurface: number | null;
  landSurface: number | null;
  /** Suprafața construită, folosită de portalurile care cer suprafața proprietății. */
  builtSurface: number | null;
  /** Compartimentarea, ca text, exact cum e salvată pe ofertă. */
  layout: string | null;
  /** Tipurile de încălzire salvate pe ofertă. */
  heatingSystems: string[] | null;
  /** Etajul numeric (null = necompletat) și eticheta liberă (ex. „Mansardă”). */
  floor: number | null;
  floorLabel: string | null;
  agentName: string | null;
  agentEmail: string | null;
  /** Telefonul de contact efectiv trimis: agentul, altfel agenția. */
  contactPhone: string | null;
  /** imo24.ro: motivele blocante calculate de mapper-ul imo24 (`imo24BlockingReasons`). */
  imo24Reasons?: string[];
  /** Imopedia.ro: motivele blocante (mapper + localizare + agent + ID_LOCAL), `imopediaBlockingReasons`. */
  imopediaReasons?: string[];
  /** ZonaTa: motivele blocante ale mapper-ului ZonaTa (`mapPropertyToZonata`). */
  zonataReasons?: string[];
  /** HomeDirect.ro: mapper + locație + emailuri + cheie (`homedirectReasonsFor`). */
  homedirectReasons?: string[];
  /** Vumsi.com: mapper + corespondențe (`vumsiReasonsLoader`). */
  vumsiReasons?: string[];
  oferaReasons?: string[];
  zupReasons?: string[];
  /** HomeZZ: motivele blocante din `mapPropertyToHomezz` (prin `homezz/preview.server.ts`). */
  homezzReasons?: string[];
  /** Vrexa: motivele blocante din `mapPropertyToVrexa` (prin `vrexa/preview.server.ts`). */
  vrexaReasons?: string[];
};

export type PortalRequirementRule = {
  key: string;
  /** Câmpul, în limbajul agentului. */
  label: string;
  /** Ce cere portalul, exact. */
  requirement: string;
  ok: (s: PortalRequirementSubject) => boolean;
};

export type PortalRequirementSpec = {
  /** Blocante: fără ele publicarea nu pornește. */
  required: PortalRequirementRule[];
  /** Permise: se trimit doar dacă există date reale. */
  allowed: string[];
  /** Motive blocante calculate integral de mapper-ul portalului (fără reguli statice). */
  mapperReasons?: (s: PortalRequirementSubject) => string[];
};

const text = (value: string | null | undefined) => (value ?? "").trim();
const len = (value: string | null | undefined) => text(value).length;
const hasCoords = (s: PortalRequirementSubject) =>
  s.lat !== null && s.lng !== null && Math.abs(s.lat) > 0.0001 && Math.abs(s.lng) > 0.0001;
const isEmail = (value: string | null) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(value));

const RULE = {
  title: (min: number, max?: number): PortalRequirementRule => ({
    key: "title",
    label: "Titlu",
    requirement: max
      ? `între ${min} și ${max} caractere`
      : `minimum ${min} caractere`,
    ok: (s) => len(s.title) >= min && (!max || len(s.title) <= max),
  }),
  description: (min: number): PortalRequirementRule => ({
    key: "description",
    label: "Descriere",
    requirement: `minimum ${min} caractere`,
    ok: (s) => len(s.description) >= min,
  }),
  transaction: (): PortalRequirementRule => ({
    key: "transaction",
    label: "Tip tranzacție",
    requirement: "vânzare sau închiriere bifată",
    ok: (s) => s.forSale || s.forRent,
  }),
  price: (): PortalRequirementRule => ({
    key: "price",
    label: "Preț",
    requirement: "valoare pozitivă",
    ok: (s) => typeof s.price === "number" && s.price > 0,
  }),
  currency: (allowed: readonly string[]): PortalRequirementRule => ({
    key: "currency",
    label: "Monedă",
    requirement: allowed.join(" sau "),
    ok: (s) => allowed.includes(text(s.currency).toUpperCase()),
  }),
  propertyType: (): PortalRequirementRule => ({
    key: "property_type",
    label: "Tip proprietate",
    requirement: "completat și mapabil la portal",
    ok: (s) => len(s.propertyType) > 0,
  }),
  location: (): PortalRequirementRule => ({
    key: "location",
    label: "Localitate și județ",
    requirement: "ambele completate",
    ok: (s) => len(s.city) > 0 && len(s.county) > 0,
  }),
  coords: (): PortalRequirementRule => ({
    key: "coordinates",
    label: "Coordonate pe hartă",
    requirement: "poziție reală setată (nu 0/0)",
    ok: hasCoords,
  }),
  images: (min: number): PortalRequirementRule => ({
    key: "images",
    label: "Imagini",
    requirement: `minimum ${min}`,
    ok: (s) => s.imageCount >= min,
  }),
  agentEmail: (): PortalRequirementRule => ({
    key: "agent_email",
    label: "Agent asignat",
    requirement: "agent cu email valid",
    ok: (s) => isEmail(s.agentEmail),
  }),
  agentName: (): PortalRequirementRule => ({
    key: "agent_name",
    label: "Nume agent",
    requirement: "nume complet",
    ok: (s) => len(s.agentName) > 0,
  }),
  phone: (): PortalRequirementRule => ({
    key: "phone",
    label: "Telefon de contact",
    requirement: "telefonul agentului responsabil",
    ok: (s) => text(s.contactPhone).replace(/\D/g, "").length >= 9,
  }),
  imobiliarePhone: (): PortalRequirementRule => ({
    key: "phone",
    label: "Telefon și WhatsApp",
    requirement: "număr românesc valid, trimis pentru ambele câmpuri",
    ok: (s) => normalizeImobiliareMobile(s.contactPhone) !== null,
  }),
  bathrooms: (): PortalRequirementRule => ({
    key: "bathrooms",
    label: "Număr băi",
    requirement: "completat",
    ok: (s) => s.bathrooms !== null,
  }),
  bedrooms: (): PortalRequirementRule => ({
    key: "bedrooms",
    label: "Număr dormitoare",
    requirement: "completat",
    ok: (s) => s.bedrooms !== null,
  }),
  buildYear: (): PortalRequirementRule => ({
    key: "build_year",
    label: "Anul construcției",
    requirement: "completat",
    ok: (s) => s.buildYear !== null,
  }),
  surface: (): PortalRequirementRule => ({
    key: "surface",
    label: "Suprafață utilă/construită",
    requirement: "completată",
    ok: (s) => typeof s.usableSurface === "number" && s.usableSurface > 0,
  }),
  rooms: (): PortalRequirementRule => ({
    key: "rooms",
    label: "Număr camere",
    requirement: "completat",
    ok: (s) => s.rooms !== null,
  }),
  city: (): PortalRequirementRule => ({
    key: "city",
    label: "Localitate",
    requirement: "completată",
    ok: (s) => len(s.city) > 0,
  }),
  /**
   * Imobiliare.ro: etajul este obligatoriu la apartamente și garsoniere, iar
   * mansarda cere numărul real al etajului. Aceeași regulă ca în mapper
   * (`imobiliareFloorReasons`) — o singură versiune.
   */
  imobiliareFloor: (): PortalRequirementRule => ({
    key: "floor",
    label: "Etaj",
    requirement: "obligatoriu la apartamente și garsoniere; mansarda cere numărul real al etajului",
    ok: (s) =>
      imobiliareFloorReasons({
        propertyType: s.propertyType,
        floor: s.floor,
        floorLabel: s.floorLabel,
      }).length === 0,
  }),
  /** Imobiliare.ro: „Nr. Camere” obligatoriu la apartamente și case (camere, altfel dormitoare). */
  imobiliareRooms: (): PortalRequirementRule => ({
    key: "rooms",
    label: "Număr camere",
    requirement: "obligatoriu la apartamente și case",
    ok: (s) => {
      const housing = housingTypeFor(s.propertyType);
      if (housing !== "apartment" && housing !== "house") return true;
      const rooms = s.rooms ?? s.bedrooms;
      return typeof rooms === "number" && Number.isInteger(rooms) && rooms > 0;
    },
  }),
  /** Imobiliare.ro: suprafața terenului obligatorie la case și terenuri (terenul poate folosi suprafața utilă). */
  imobiliareLandSurface: (): PortalRequirementRule => ({
    key: "land_surface",
    label: "Suprafață teren",
    requirement: "obligatorie la case și terenuri",
    ok: (s) => {
      const housing = housingTypeFor(s.propertyType);
      if (housing !== "house" && housing !== "land") return true;
      if (typeof s.landSurface === "number" && s.landSurface > 0) return true;
      return housing === "land" && typeof s.usableSurface === "number" && s.usableSurface > 0;
    },
  }),
  /** Doar pentru case: portalul cere suprafața proprietății (construită sau teren). */
  houseSpace: (): PortalRequirementRule => ({
    key: "house_space",
    label: "Suprafață construită sau teren (case)",
    requirement: "completată pentru case",
    ok: (s) =>
      text(s.propertyType).toLowerCase() !== "house" ||
      [s.builtSurface, s.landSurface, s.usableSurface].some(
        (value) => typeof value === "number" && value > 0,
      ),
  }),
  /** Doar pentru case: portalul cere tipul de încălzire. */
  houseHeating: (): PortalRequirementRule => ({
    key: "house_heating",
    label: "Tip încălzire (case)",
    requirement: "completat pentru case",
    ok: (s) =>
      text(s.propertyType).toLowerCase() !== "house" ||
      (s.heatingSystems ?? []).some((item) => text(item).length > 0),
  }),
  /** Compartimentarea contează doar dacă e completată: trebuie să fie una acceptată. */
  layoutIn: (allowed: readonly string[]): PortalRequirementRule => ({
    key: "layout",
    label: "Compartimentare",
    requirement: `una dintre: ${allowed.join(", ")}`,
    ok: (s) => len(s.layout) === 0 || allowed.includes(text(s.layout)),
  }),
} as const;

const COMMON_ALLOWED = [
  "Suprafețe (utilă, construită, teren)",
  "Camere, dormitoare, băi, bucătării",
  "Etaj și număr de etaje",
  "An construcție, compartimentare, confort",
  "Dotări, utilități, facilități clădire",
  "Încălzire, climatizare, parcare",
  "Adresă, stradă, cartier",
  "Comision și colaborare",
];

const BASE_REQUIRED = [
  RULE.title(5),
  RULE.description(40),
  RULE.transaction(),
  RULE.price(),
  RULE.propertyType(),
  RULE.location(),
  RULE.images(1),
];

export const PORTAL_REQUIREMENTS: Record<string, PortalRequirementSpec> = {
  zup: { required: BASE_REQUIRED, allowed: COMMON_ALLOWED, mapperReasons: (s) => s.zupReasons ?? ["La ZUP, verificarea ofertei nu este disponibilă."] },
  ofera: { required: [], allowed: COMMON_ALLOWED, mapperReasons: s => s.oferaReasons ?? [] },
  homezz: { required: [], allowed: COMMON_ALLOWED, mapperReasons: (s) => s.homezzReasons ?? [] },
  vrexa: { required: [], allowed: COMMON_ALLOWED, mapperReasons: (s) => s.vrexaReasons ?? [] },
  // OLX.ro direct: doar conectarea contului; cerințele de publicare vin la pasul de publicare.
  olx_direct: {
    required: BASE_REQUIRED,
    allowed: COMMON_ALLOWED,
  },
  clickimob: {
    required: BASE_REQUIRED,
    allowed: COMMON_ALLOWED,
  },
  imobli: {
    required: BASE_REQUIRED,
    allowed: COMMON_ALLOWED,
  },
  imobiliaremilitari: {
    required: BASE_REQUIRED,
    allowed: COMMON_ALLOWED,
  },
  locuit: {
    required: BASE_REQUIRED,
    allowed: COMMON_ALLOWED,
  },
  bazaruldecase: {
    required: BASE_REQUIRED,
    allowed: COMMON_ALLOWED,
  },
  imobiliareplus: {
    required: BASE_REQUIRED,
    allowed: COMMON_ALLOWED,
  },
  imove: {
    required: BASE_REQUIRED,
    allowed: COMMON_ALLOWED,
  },
  /**
   * Properstar preia ofertele din feed. Cerințele de aici sunt exact nodurile
   * obligatorii din feed: o ofertă fără ele este exclusă, nu trimisă goală.
   */
  properstar: {
    required: [
      RULE.description(1),
      RULE.transaction(),
      RULE.price(),
      RULE.propertyType(),
      RULE.location(),
      RULE.agentEmail(),
    ],
    allowed: COMMON_ALLOWED,
  },

  imospot: {
    required: [
      RULE.title(IMOSPOT_MIN_TITLE),
      RULE.description(IMOSPOT_MIN_DESCRIPTION),
      RULE.transaction(),
      RULE.price(),
      RULE.propertyType(),
      RULE.location(),
      RULE.images(1),
    ],
    allowed: COMMON_ALLOWED,
  },
  homepitch: {
    required: [
      RULE.title(5, HOMEPITCH_MAX_TITLE),
      RULE.description(40),
      RULE.transaction(),
      RULE.price(),
      RULE.currency(["EUR"]),
      RULE.propertyType(),
      RULE.location(),
      RULE.coords(),
      RULE.agentEmail(),
    ],
    allowed: COMMON_ALLOWED,
  },
  lacheie: {
    required: [
      RULE.title(LACHEIE_MIN_TITLE),
      RULE.description(LACHEIE_MIN_DESCRIPTION),
      RULE.transaction(),
      RULE.price(),
      RULE.currency(["EUR", "RON", "USD"]),
      RULE.propertyType(),
      RULE.location(),
      RULE.agentName(),
      RULE.phone(),
      RULE.surface(),
      RULE.bedrooms(),
      RULE.bathrooms(),
      RULE.buildYear(),
      RULE.images(1),
    ],
    allowed: COMMON_ALLOWED,
  },
  imobiliare_ro: {
    required: [
      RULE.title(5, IMOBILIARE_TITLE_MAX),
      RULE.description(IMOBILIARE_DESCRIPTION_MIN),
      RULE.transaction(),
      RULE.price(),
      RULE.propertyType(),
      RULE.location(),
      RULE.coords(),
      RULE.images(1),
      RULE.agentEmail(),
      RULE.imobiliarePhone(),
      RULE.imobiliareFloor(),
      RULE.imobiliareRooms(),
      RULE.imobiliareLandSurface(),
    ],
    allowed: COMMON_ALLOWED,
  },
  storia: {
    required: [
      RULE.title(STORIA_MIN_TITLE, STORIA_MAX_TITLE),
      RULE.description(STORIA_MIN_DESCRIPTION),
      RULE.transaction(),
      RULE.price(),
      RULE.currency(["EUR", "RON"]),
      RULE.propertyType(),
      RULE.location(),
      RULE.coords(),
      RULE.images(1),
    ],
    allowed: COMMON_ALLOWED,
  },
  // Romimo: set minim, fără limite inventate. Lungimile de text, moneda și
  // numărul de imagini se completează în pasul adaptorului, exact din
  // documentația oficială Romimo API v2.
  /**
   * Romimo: exact ce cere mapper-ul (documentația oficială API v2), ca agentul
   * să vadă lipsurile ÎNAINTE de a apăsa „Publică".
   */
  romimo: {
    required: [
      RULE.title(ROMIMO_TITLE_MIN, ROMIMO_TITLE_MAX),
      RULE.description(ROMIMO_TEXT_MIN),
      RULE.transaction(),
      RULE.price(),
      RULE.propertyType(),
      RULE.location(),
      RULE.agentName(),
      RULE.agentEmail(),
      RULE.phone(),
      RULE.surface(),
      RULE.rooms(),
      RULE.buildYear(),
      RULE.layoutIn(ROMIMO_LAYOUTS),
      RULE.houseSpace(),
      RULE.houseHeating(),
    ],
    allowed: COMMON_ALLOWED,
  },
  // PrimulAnunț.ro: setul minim, fără limite inventate — documentația oficială
  // (https://www.primulanunt.ro/api-agentii) respinge cererile invalide cu 422 și
  // lista de câmpuri, dar nu fixează un minim de caractere pentru titlu/descriere.
  // Limitele reale se completează în pasul adaptorului/mapper-ului.
  primulanunt: {
    required: [
      RULE.transaction(),
      RULE.price(),
      RULE.propertyType(),
      RULE.location(),
    ],
    allowed: COMMON_ALLOWED,
  },
  // imo24.ro: regulile vin integral din mapper-ul imo24 (`src/lib/portals/imo24/mapper.ts`).
  // Imopedia.ro: regulile vin integral din `imopediaBlockingReasons` (`src/lib/portals/imopedia/publish.ts`).
  imopedia: { required: [], allowed: COMMON_ALLOWED, mapperReasons: (s) => s.imopediaReasons ?? [] },
  // ZonaTa: cerințele vin la pasul de publicare; până atunci bifa e „În curând”.
  zonata: { required: [], allowed: COMMON_ALLOWED, mapperReasons: (s) => s.zonataReasons ?? [] },
  // HomeDirect.ro: cerințele vin odată cu maparea (etapa 2); până atunci bifa e „În curând”.
  homedirect: { required: [], allowed: COMMON_ALLOWED, mapperReasons: (s) => s.homedirectReasons ?? [] },
  // Vumsi.com: regulile vin din mapper (corespondențe, atribute obligatorii, preț, descriere).
  vumsi: { required: [], allowed: COMMON_ALLOWED, mapperReasons: (s) => s.vumsiReasons ?? [] },
  imo24: {
    required: [],
    allowed: COMMON_ALLOWED,
    mapperReasons: (s) => s.imo24Reasons ?? [],
  },
  // VDI.ro: obligatorii idintern, titlu (≥10, completat de mapper), tip ofertă,
  // tip operațiune, județ, localitate, monedă. Emailul agentului e verificat în adaptor.
  vdi: {
    required: [
      RULE.transaction(),
      RULE.price(),
      RULE.propertyType(),
      RULE.location(),
    ],
    allowed: COMMON_ALLOWED,
  },
  /**
   * Catalogul Facebook (feed Meta): motivele de excludere din feed sunt
   * exact regulile de mai jos — preț, coordonate, cel puțin o poză, oraș.
   */
  facebook_catalog: {
    required: [RULE.price(), RULE.coords(), RULE.images(1), RULE.city()],
    allowed: COMMON_ALLOWED,
  },
};

/** Cheia cerinței de sector (PI2), aceeași în fișă, în grilă și la Habi. */
export const SECTOR_REQUIREMENT_KEY = "sector";

export type PortalRequirementReport = {
  portalId: string;
  /** `false` pentru portalurile fără reguli declarate (nu blocăm arbitrar). */
  known: boolean;
  ok: boolean;
  missing: { key: string; label: string; requirement: string }[];
  required: { key: string; label: string; requirement: string; ok: boolean }[];
  allowed: string[];
};

/** Lista de cerințe a unui portal, fără date (pentru afișare în interfață). */
export function portalRequirementSpec(portalId: string): PortalRequirementSpec | null {
  return PORTAL_REQUIREMENTS[portalId] ?? (getPortalDefinition(portalId)?.dynamic_feed ? PORTAL_REQUIREMENTS.clickimob : null);
}

/** Validare pre-publicare pentru un portal, pe datele reale ale ofertei. */
export function validatePortalRequirements(
  portalId: string,
  subject: PortalRequirementSubject,
): PortalRequirementReport {
  const spec = portalRequirementSpec(portalId);
  if (!spec) {
    return { portalId, known: false, ok: true, missing: [], required: [], allowed: [] };
  }
  const required = spec.required.map((rule) => ({
    key: rule.key,
    label: rule.label,
    requirement: rule.requirement,
    ok: rule.ok(subject),
  }));
  const missing = required
    .filter((r) => !r.ok)
    .map(({ key, label, requirement }) => ({ key, label, requirement }));
  for (const [index, reason] of (spec.mapperReasons?.(subject) ?? []).entries()) {
    missing.push({ key: `${portalId}_${index}`, label: reason, requirement: "" });
  }
  // PI2: portalul care cere sectorul nu primește un anunț din București fără sector (regula din PI1).
  if (
    getPortalDefinition(portalId)?.confirmation?.sectorRequired &&
    missingBucharestSector({ county: subject.county, city: subject.city, locality_siruta_code: subject.localitySirutaCode ?? null })
  ) {
    missing.push({ key: SECTOR_REQUIREMENT_KEY, label: SECTOR_REQUIRED_MESSAGE, requirement: "" });
  }
  return {
    portalId,
    known: true,
    ok: missing.length === 0,
    missing,
    required,
    allowed: spec.allowed,
  };
}

/** Mesajul blocant afișat agentului, cu câmpurile lipsă enumerate. */
export function requirementBlockMessage(
  portalName: string,
  report: PortalRequirementReport,
): string {
  if (report.portalId === "vrexa") {
    // Motivele Vrexa sunt propoziții complete (din mapper), nu nume de câmpuri.
    const text = report.missing.map((m) => m.label.trim()).join(" ");
    return `${portalName}: publicarea este blocată. ${text}`.replace(/\.{2,}$/, ".");
  }
  // PI2: sectorul lipsă este o propoziție întreagă, nu un nume de câmp.
  const sector = report.missing.some((m) => m.key === SECTOR_REQUIREMENT_KEY);
  const others = report.missing.filter((m) => m.key !== SECTOR_REQUIREMENT_KEY);
  if (sector && others.length === 0) return `${portalName}: publicarea este blocată. ${SECTOR_REQUIRED_MESSAGE}`;
  const fields = others.map((m) => (m.requirement ? `${m.label} (${m.requirement})` : m.label)).join(", ");
  return `${portalName}: publicarea este blocată — completează: ${fields}.${sector ? ` ${SECTOR_REQUIRED_MESSAGE}` : ""}`;
}
