// Contractul aplicației de telefon Habitoo. Fără importuri de server: schemele sunt citite și de generator.
import { z } from "zod/v4";

import { NOTIFICATION_FILTERS, PORTAL_DAY_KINDS } from "@/lib/mobile-inbox";
import { NOTIFICATION_TONES } from "@/lib/notification-display";
import { MobileHabi } from "@/lib/api-schemas/mobile-habi-look";

export const MOBILE_PAGE_SIZE = 30;

export const LeadStage = z.enum(["new", "contacted", "qualified", "viewing", "offer", "negotiation", "transaction", "won", "lost"]);
export const PropertyStatus = z.enum(["draft", "active", "reserved", "negotiation", "sold", "rented", "expired", "archived"]);
export const Deal = z.enum(["sale", "rent"]);

const timestamp = z.iso.datetime({ offset: true });

export const MobileProfile = z.object({
  userId: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
  agencyName: z.string().nullable(),
  isAdmin: z.boolean(),
  /** Administrator de platformă (rolul `superadmin` din baza de date). Lipsește la un server mai vechi: telefonul rămâne pe interfața de agenție. */
  isPlatformAdmin: z.boolean().optional(),
  /** Contul aparține unei agenții; un administrator de platformă cu agenție poate trece la ea din meniul contului. */
  hasAgency: z.boolean().optional(),
  /**
   * DU1: contul are și agenție, și rolul de platformă, deci poate trece între cele două spații. Lipsește la un server mai vechi.
   * Când este adevărat, `isPlatformAdmin` spune spațiul sesiunii, nu rolul: o aplicație care nu a cerut spațiul platformei rămâne în agenție.
   */
  canSwitchWorkspace: z.boolean().optional(),
  /** DU1: spațiul sesiunii de acum, hotărât de server. */
  workspace: z.enum(["agency", "platform"]).optional(),
  /** Cum arată Habi pentru acest utilizator (HB3). Lipsește la un server mai vechi sau când nu a putut fi citit: Habi standard. */
  habi: MobileHabi.optional(),
});

export const PropertySummary = z.object({
  id: z.uuid(),
  title: z.string(),
  zone: z.string(),
  address: z.string(),
  deal: Deal,
  price: z.number().nullable(),
  currency: z.string(),
  /** MA2: butonul „+ TVA” este apăsat (la preț se adaugă TVA). Lipsește la un server mai vechi: fără mențiune. */
  pricePlusVat: z.boolean().optional(),
  rooms: z.number().nullable(),
  area: z.number().nullable(),
  status: PropertyStatus,
  photoUrl: z.string().nullable(),
  /** Anunțul are descriere (text după tăierea spațiilor). Textul nu se trimite în rezumat. */
  hasDescription: z.boolean(),
});

/** O proprietate din lista telefonului: rezumatul, plus ce arată cardul din listă. Doar `listMobileProperties` o întoarce. */
export const PropertyListItem = PropertySummary.extend({
  reference: z.string().nullable(),
  /** Eticheta etajului, ca în fișa proprietății. */
  floor: z.string().nullable(),
  /** Pe câte portaluri este publicată (bifate și sincronizate). */
  portalCount: z.number(),
  /** Lead-urile agentului în etapa „Nou” pentru această proprietate. */
  newLeads: z.number(),
});

export const PropertyDetail = PropertySummary.extend({
  reference: z.string().nullable(),
  floor: z.string().nullable(),
  year: z.number().nullable(),
  description: z.string(),
  photoUrls: z.array(z.string()),
  owner: z.object({ name: z.string(), phone: z.string().nullable() }).nullable(),
  portals: z.array(z.string()),
});

export const LeadSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  wants: z.string(),
  source: z.string(),
  stage: LeadStage,
  createdAt: timestamp,
  propertyId: z.uuid().nullable(),
  /** Titlul proprietății legate; `null` fără proprietate sau când apelantul nu o vede. */
  propertyTitle: z.string().nullable(),
});

/** Câte lead-uri are agentul în fiecare etapă; o etapă fără lead-uri poate lipsi. */
export const LeadStageCounts = z.object({
  new: z.number().optional(),
  contacted: z.number().optional(),
  qualified: z.number().optional(),
  viewing: z.number().optional(),
  offer: z.number().optional(),
  negotiation: z.number().optional(),
  transaction: z.number().optional(),
  won: z.number().optional(),
  lost: z.number().optional(),
});

/** `q` caută în nume, telefon și în ce caută lead-ul; sub 2 caractere nu filtrează (regula: `leadSearchFilter`). */
export const ListLeadsInput = z.object({ offset: z.number().int().min(0).max(100_000).optional(), stage: LeadStage.optional(), q: z.string().trim().max(100).optional() });
/** `stageCounts` vine doar la prima pagină; altfel, sau la o eroare de numărare, este `null`. */
export const ListLeadsOutput = z.object({ leads: z.array(LeadSummary), hasMore: z.boolean(), stageCounts: LeadStageCounts.nullable() });

export const LeadNote = z.object({ id: z.uuid(), text: z.string(), at: timestamp });

export const LeadDetail = LeadSummary.extend({
  notes: z.array(LeadNote),
  property: PropertySummary.nullable(),
});

export const Viewing = z.object({
  id: z.uuid(),
  at: timestamp,
  title: z.string(),
  done: z.boolean(),
  property: PropertySummary.nullable(),
  person: z.object({ name: z.string(), phone: z.string().nullable(), leadId: z.uuid().nullable() }).nullable(),
});

// —— Clienți: contacte și cereri ——
export const ContactType = z.enum(["owner", "buyer", "tenant", "investor", "agent", "partner", "developer", "company"]);
export const ConsentMethod = z.enum(["verbal", "scris", "email", "formular pe site"]);
export const RequestKind = z.enum(["buy", "rent", "invest"]);
export const RequestStatus = z.enum(["new", "active", "working", "paused", "solved", "lost"]);
export const RequestPriority = z.enum(["low", "medium", "high"]);

export const ContactSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  type: ContactType,
  phone: z.string().nullable(),
  email: z.string().nullable(),
  company: z.string().nullable(),
  consent: z.boolean(),
});

export const RequestSummary = z.object({
  id: z.uuid(),
  title: z.string(),
  kind: RequestKind,
  propertyType: z.string().nullable(),
  budgetMin: z.number().nullable(),
  budgetMax: z.number().nullable(),
  currency: z.string(),
  cities: z.array(z.string()),
  areas: z.array(z.string()),
  roomsMin: z.number().nullable(),
  roomsMax: z.number().nullable(),
  /** Text liber în CRM: valorile cunoscute sunt în RequestStatus / RequestPriority. */
  status: z.string(),
  priority: z.string(),
  contact: z.object({ id: z.uuid(), name: z.string(), phone: z.string().nullable() }).nullable(),
  createdAt: timestamp,
});

export const ContactDetail = ContactSummary.extend({
  firstName: z.string(),
  lastName: z.string(),
  source: z.string().nullable(),
  notes: z.string(),
  consentMethod: z.string().nullable(),
  consentAt: timestamp.nullable(),
  createdAt: timestamp,
  requests: z.array(RequestSummary),
});

export const RequestDetail = RequestSummary.extend({
  surfaceMin: z.number().nullable(),
  floorPreference: z.string().nullable(),
  furnished: z.boolean(),
  wantsParking: z.boolean(),
  wantsBalcony: z.boolean(),
  features: z.array(z.string()),
  term: z.string().nullable(),
  source: z.string().nullable(),
  notes: z.string(),
});

const shortText = z.string().trim().max(200);
const amount = z.number().min(0).max(1_000_000_000_000).nullable();

/** Câmpurile unui contact, la adăugare și la editare. Acordul se trimite doar când se schimbă. */
/** CT1: ștergerea contactelor (numai administratorul agenției). */
export const ContactDeletionIds = z.object({ ids: z.array(z.uuid()).min(1).max(500) });
const ContactDeletionBlocked = z.object({ contactId: z.uuid(), contractId: z.uuid(), reason: z.string() });
export const ContactDeletionPreview = z.object({
  contacts: z.number().int(),
  deletable: z.number().int(),
  links: z.array(z.object({ label: z.string(), count: z.number().int() })),
  blocked: z.array(ContactDeletionBlocked),
  confirmCount: z.number().int().nullable(),
  confirmPrompt: z.string().nullable(),
});
export const ContactDeletionResult = z.object({ deleted: z.array(z.uuid()), skipped: z.array(ContactDeletionBlocked), message: z.string() });

export const ContactFields = z.object({
  firstName: shortText,
  lastName: shortText,
  type: ContactType,
  phone: z.string().trim().max(40),
  email: z.string().trim().max(200),
  company: shortText,
  source: shortText,
  notes: z.string().trim().max(5000),
  consent: z.boolean(),
  consentMethod: ConsentMethod,
});

export const RequestFields = z.object({
  title: shortText,
  kind: RequestKind,
  contactId: z.uuid().nullable(),
  propertyType: z.string().trim().max(40).nullable(),
  budgetMin: amount,
  budgetMax: amount,
  currency: z.enum(["EUR", "RON", "USD"]),
  cities: z.array(shortText).max(20),
  areas: z.array(shortText).max(40),
  roomsMin: z.number().int().min(0).max(50).nullable(),
  roomsMax: z.number().int().min(0).max(50).nullable(),
  surfaceMin: amount,
  furnished: z.boolean(),
  wantsParking: z.boolean(),
  wantsBalcony: z.boolean(),
  priority: RequestPriority,
  status: RequestStatus,
  notes: z.string().trim().max(5000),
});

// —— Potriviri: alerte noi și matching ——
export const MatchAlertStatus = z.enum(["new", "sent", "ignored"]);

export const MatchAlert = z.object({
  id: z.uuid(),
  score: z.number(),
  reasons: z.array(z.string()),
  misses: z.array(z.string()),
  priceDrop: z.boolean(),
  status: MatchAlertStatus,
  createdAt: timestamp,
  clientName: z.string(),
  requestId: z.uuid(),
  property: z.object({ id: z.uuid(), title: z.string(), city: z.string().nullable() }),
});

/** Mesajul pregătit pentru client; nu se trimite nimic automat. */
export const MatchAlertDraft = z.object({
  text: z.string(),
  isAi: z.boolean(),
  notice: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  subject: z.string(),
});

export const MatchPair = z.object({
  score: z.number(),
  label: z.string(),
  reasons: z.array(z.string()),
  misses: z.array(z.string()),
  /** Există deja un lead pentru această pereche. */
  saved: z.boolean(),
  request: RequestSummary,
  property: PropertySummary,
});

// —— Calendar și activități ——
export const ActivityKind = z.enum(["call", "meeting", "viewing", "task", "email", "followup", "note"]);
export const ActivityStatus = z.enum(["planned", "done", "cancelled"]);

export const Activity = z.object({
  id: z.uuid(),
  kind: ActivityKind,
  title: z.string(),
  description: z.string(),
  at: timestamp,
  durationMinutes: z.number(),
  status: ActivityStatus,
  assignedTo: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  property: z.object({ id: z.uuid(), title: z.string() }).nullable(),
  lead: z.object({ id: z.uuid(), name: z.string(), phone: z.string().nullable() }).nullable(),
  contact: z.object({ id: z.uuid(), name: z.string(), phone: z.string().nullable() }).nullable(),
  request: z.object({ id: z.uuid(), title: z.string() }).nullable(),
});

/** Câmpurile unei activități, la adăugare și la editare. */
export const ActivityFields = z.object({
  kind: ActivityKind,
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000),
  at: timestamp,
  durationMinutes: z.number().int().min(0).max(1440),
  status: ActivityStatus,
  assignedTo: z.uuid().nullable(),
  propertyId: z.uuid().nullable(),
  leadId: z.uuid().nullable(),
  contactId: z.uuid().nullable(),
  requestId: z.uuid().nullable(),
});

export const Agent = z.object({ id: z.uuid(), name: z.string() });

// —— Proprietăți: adăugare, editare, poze și publicare ——
export const PropertyType = z.enum(["apartment", "studio", "house", "land", "commercial", "office", "industrial"]);
export const Currency = z.enum(["EUR", "RON", "USD"]);
/** Statusurile pe care agentul le poate alege din telefon; „Expirat” și „Arhivat” rămân pe site. */
export const PropertyStatusChoice = z.enum(["draft", "active", "reserved", "negotiation", "sold", "rented"]);

/** Localitatea din nomenclator; codurile lipsesc doar la anunțurile vechi sau importate. */
export const Locality = z.object({
  name: z.string().trim().min(1).max(120),
  county: z.string().trim().max(120),
  sirutaCode: z.number().int().nullable(),
  uatSirutaCode: z.number().int().nullable(),
  countySirutaCode: z.number().int().nullable(),
});

const price = z.number().positive().max(1_000_000_000_000).nullable();
const count = z.number().int().min(0).max(1000).nullable();
const surface = z.number().positive().max(100_000_000).nullable();

/** Câmpurile unei proprietăți, la adăugare și la editare (aceleași coloane ca pe site). */
export const PropertyFields = z.object({
  title: z.string().trim().min(1).max(200),
  propertyType: PropertyType,
  forSale: z.boolean(),
  forRent: z.boolean(),
  salePrice: price,
  saleCurrency: Currency,
  rentPrice: price,
  rentCurrency: Currency,
  /**
   * MA2: butonul „+ TVA” de lângă preț. Opțional: o aplicație instalată dinainte nu îl trimite, iar atunci salvarea
   * păstrează valoarea din anunț (la un anunț nou rămâne neapăsat).
   */
  pricePlusVat: z.boolean().optional(),
  rooms: count,
  bathrooms: count,
  usableSurface: surface,
  landSurface: surface,
  floorLabel: z.string().trim().max(40).nullable(),
  floor: z.number().int().min(-5).max(200).nullable(),
  buildingFloors: count,
  buildYear: z.number().int().min(1500).max(2200).nullable(),
  locality: Locality.nullable(),
  district: z.string().trim().max(200),
  address: z.string().trim().max(300),
  description: z.string().trim().max(10_000),
  internalNotes: z.string().trim().max(5000),
  ownerContactId: z.uuid().nullable(),
  commission: z.string().trim().max(200),
  landType: z.string().trim().max(40).nullable(),
  streetFrontage: z.number().min(0).max(1_000_000).nullable(),
  streetSurface: z.string().trim().max(40).nullable(),
});

/** Valorile curente ale formularului, plus ce nu se schimbă din el. */
export const PropertyForm = PropertyFields.extend({
  id: z.uuid(),
  // Titlul unui import poate lipsi; la salvare devine obligatoriu.
  title: z.string(),
  propertyType: z.string(),
  saleCurrency: z.string(),
  rentCurrency: z.string(),
  status: PropertyStatus,
  reference: z.string().nullable(),
  ownerName: z.string().nullable(),
  /** Ce mai lipsește ca anunțul să poată fi publicat; null când e complet. */
  missing: z.string().nullable(),
});

export const LocalityChoice = Locality.extend({ label: z.string() });

export const PropertyPhoto = z.object({ id: z.uuid(), url: z.string().nullable(), cover: z.boolean() });

export const PortalState = z.enum(["not_configured", "coming_soon", "not_selected", "selected", "syncing", "needs_packet", "published", "in_feed", "error", "expired", "withdrawn"]);

export const PropertyPortal = z.object({
  id: z.string(),
  name: z.string(),
  /** Adresele absolute ale logo-urilor, ca pe site; două la perechi (Storia + OLX), niciuna când portalul nu are logo. */
  logos: z.array(z.string()),
  /** Bifa salvată: agentul a cerut publicarea pe acest portal. */
  selected: z.boolean(),
  state: PortalState,
  /** Starea în cuvinte și culoarea ei, exact ca pe cardul de pe site (ex. „În moderare OLX”). */
  stateLabel: z.string(),
  stateTone: z.enum(["published", "pending", "error", "inactive"]),
  /** Conexiunea agenției cu portalul există; fără ea portalul nu se poate bifa. */
  configured: z.boolean(),
  error: z.string().nullable(),
  warning: z.string().nullable(),
  publicUrl: z.string().nullable(),
  /** Câmpurile cerute de portal care lipsesc din anunț. */
  missing: z.array(z.string()),
  /** Publicarea e programată; bifa rămâne blocată până la anulare sau „Publică acum”. */
  scheduled: z.boolean(),
  /** De ce bifa nu poate fi schimbată acum, cu regulile de pe site; null când poate. */
  lock: z.string().nullable(),
  /** „X din Y sloturi”, la portalurile unde agentul are locuri alocate. */
  slots: z.string().nullable(),
  /** MB3: programarea portalului, cu data și ora României de pus înapoi în fereastră. */
  schedule: z.object({ at: z.iso.datetime({ offset: true }), label: z.string(), date: z.string(), time: z.string() }).nullable().optional(),
  /** MB3: butonul „Publicare programată” se poate arăta, cu regulile cardului de pe site. */
  canSchedule: z.boolean().optional(),
  /** MB3: „Publică acum” și „Anulează programarea” se pot arăta. */
  canManageSchedule: z.boolean().optional(),
  /** MB3: „Retrimite” sau „Reîncearcă”, când cardul de pe site are butonul. */
  resend: z.string().nullable().optional(),
});

/** Catalog Facebook, site-ul agenției și Colaborare Habitoo: aceleași carduri ca portalurile, plus explicația de pe site. */
export const PublishingExtra = PropertyPortal.extend({
  /** Inițialele de rezervă când logo-ul lipsește (FB, WEB). */
  initials: z.string().nullable(),
  /** Rândul de explicație de sub stare. */
  note: z.string().nullable(),
});

export const PublishingExtraOutcome = z.object({ id: z.string(), name: z.string(), saved: z.boolean(), message: z.string() });

export const PropertyPortals = z.object({
  /** Cardurile dinaintea portalurilor, în ordinea de pe site; doar cele vizibile pentru acest anunț și această agenție. */
  extras: z.array(PublishingExtra),
  portals: z.array(PropertyPortal),
  /** Motivul pentru care anunțul nu poate pleca deloc (ex. agentul nu are telefon). */
  blocked: z.string().nullable(),
  /** Câmpurile obligatorii lipsă ale anunțului; null când e complet. */
  missing: z.string().nullable(),
  /** MB3: ce propune fereastra de programare (ora României) și cuvintele ei. */
  scheduling: z
    .object({ button: z.string(), note: z.string(), save: z.string(), change: z.string(), publishNow: z.string(), cancel: z.string(), date: z.string(), time: z.string(), minDate: z.string(), maxDate: z.string() })
    .optional(),
  /** MB3: prelungirea automată Storia a acestui anunț; lipsește când Storia nu este activată sau citirea a eșuat. */
  storiaRenew: z.object({ label: z.string(), value: z.boolean(), note: z.string(), reset: z.string().nullable() }).nullable().optional(),
});

export const PortalOutcome = z.object({ portalId: z.string(), name: z.string(), queued: z.boolean(), message: z.string().nullable() });

/** Unde duce o notificare în aplicația de telefon; restul se deschid pe site. */
export const NotificationOpens = z.object({ screen: z.enum(["property", "portals", "request", "contact", "lead", "leads", "matches"]), id: z.uuid().nullable() });

export const Notification = z.object({
  id: z.uuid(),
  kind: z.enum(["lead", "match", "activity", "portal", "other"]),
  title: z.string(),
  body: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  read: z.boolean(),
  opens: NotificationOpens.nullable(),
  /** Pagina de pe site a notificării, când telefonul nu are ecranul ei. */
  webUrl: z.string().nullable(),
  /** Notificare de colaborare: propunerea la care se referă (`null` la cele vechi, fără propunere în legătură). */
  collaboration: z.object({ proposalId: z.uuid().nullable() }).nullable().optional(),
  /** Cum se arată notificarea: titlu scurt, detaliu și ton, din regula comună cu site-ul. `title` și `body` rămân textul salvat. */
  display: z.object({ title: z.string(), detail: z.string().nullable(), tone: z.enum(NOTIFICATION_TONES) }).optional(),
  /** Notificare de suport: tichetul la care se referă (`null` când legătura nu îl numește). */
  ticket: z.object({ id: z.uuid().nullable() }).nullable().optional(),
  /** Notificare de administrator de platformă: cererea la care duce (`id` lipsește când legătura numește doar lista). */
  platform: z.object({ kind: z.enum(["registration", "subscription"]), id: z.uuid().nullable() }).nullable().optional(),
});

export const ListNotificationsInput = z.object({
  offset: z.number().int().min(0).max(5000).optional(),
  /** `main`: tot ce nu e de portal; `unread`: necititele care nu sunt de portal; `portal`: doar cele de portal. Fără filtru: toate. */
  filter: z.enum(NOTIFICATION_FILTERS).optional(),
});

/** Un grup „zi + fel” din notificările de portal. `day` e ziua din România, `YYYY-MM-DD`. */
export const PortalDay = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: z.enum(PORTAL_DAY_KINDS),
  /** Anunțuri distincte; la `republished`, suma reușitelor din rapoartele republicărilor zilei. */
  listings: z.number(),
  /** Portaluri distincte; `null` când portalul nu e cunoscut pentru toate notificările grupului și la `republished`. */
  portals: z.number().nullable(),
  /** Erorile din rapoartele republicărilor; 0 la `failed` și `published`. */
  errors: z.number(),
  /** Cea mai nouă notificare din grup. */
  at: z.iso.datetime({ offset: true }),
  unread: z.boolean(),
});

export const ListNotificationsOutput = z.object({
  notifications: z.array(Notification),
  hasMore: z.boolean(),
  /** Toate notificările necitite, de orice fel. */
  unread: z.number(),
  /** Câte notificări de portal are agentul; doar la prima pagină a filtrelor `main` și `unread`, altfel `null`. */
  portal: z.object({ total: z.number(), unread: z.number() }).nullable(),
  /** Notificările de portal din ultimele 7 zile, pe zile și feluri (cel mult 14); doar la prima pagină a filtrelor `main` și `unread`, altfel `null`. */
  portalDays: z.array(PortalDay).nullable(),
});

/** Insignele și numărătorile pentru „Te așteaptă”. Câmpurile noi se adaugă, cele vechi nu se schimbă. */
export const InboxCounts = z.object({
  notifications: z.number(),
  whatsapp: z.number(),
  whatsappConnected: z.boolean(),
  /** Lead-urile agentului în etapa „Nou”, cu regulile listei de lead-uri. */
  newLeads: z.number(),
  /** Crearea celui mai vechi dintre ele; `null` când nu există niciunul. */
  oldestNewLeadAt: timestamp.nullable(),
  /** Potrivirile cu starea `new` pe care le vede agentul. */
  newMatches: z.number(),
  /** Contractele trimise la semnat și încă nesemnate complet, pe care le vede agentul; lipsește când nu au putut fi numărate. */
  toSign: z.number().optional(),
});

/** Clientul unei conversații: exact una dintre cele trei chei. */
const whatsappTargetFields = { contactId: z.uuid().optional(), leadId: z.uuid().optional(), phone: z.string().trim().min(6).max(32).optional() };
const oneTarget = (t: { contactId?: string | undefined; leadId?: string | undefined; phone?: string | undefined }) => [t.contactId, t.leadId, t.phone].filter(Boolean).length === 1;
export const WhatsappTarget = z.object(whatsappTargetFields).refine(oneTarget, { message: "Alege un singur client." });
export const WhatsappSend = z.object({ ...whatsappTargetFields, text: z.string().trim().min(1).max(4096) }).refine(oneTarget, { message: "Alege un singur client." });

export const WhatsappMessageStatus = z.enum(["pending", "sent", "delivered", "read", "failed"]);

export const WhatsappConversation = z.object({
  phone: z.string(),
  name: z.string(),
  waName: z.string().nullable(),
  contactId: z.uuid().nullable(),
  leadId: z.uuid().nullable(),
  lastAt: z.iso.datetime({ offset: true }).nullable(),
  unread: z.number(),
  lastText: z.string(),
  lastMine: z.boolean(),
  lastStatus: WhatsappMessageStatus,
});

export const WhatsappInbox = z.object({ connected: z.boolean(), viaQr: z.boolean(), conversations: z.array(WhatsappConversation) });

export const WhatsappMessage = z.object({
  id: z.string(),
  mine: z.boolean(),
  text: z.string(),
  template: z.string().nullable(),
  /** Scris din aplicația WhatsApp de pe telefon, nu din Habitoo. */
  fromPhone: z.boolean(),
  status: WhatsappMessageStatus,
  at: z.iso.datetime({ offset: true }).nullable(),
  error: z.string().nullable(),
});

export const WhatsappThread = z.object({
  connected: z.boolean(),
  viaQr: z.boolean(),
  phone: z.string().nullable(),
  unread: z.number(),
  /** Agentul poate scrie acum; altfel `notice` spune de ce nu. */
  canWrite: z.boolean(),
  notice: z.string().nullable(),
  messages: z.array(WhatsappMessage),
});


/** Creditele AI ale agenției și ce poate folosi agentul pe telefon. */
export const AiOverview = z.object({
  used: z.number(),
  limit: z.number(),
  /** Ziua în care se resetează creditele, `YYYY-MM-DD`; null când nu se poate citi. */
  resetOn: z.string().nullable(),
  descriptionEnabled: z.boolean(),
  descriptionCost: z.number(),
  correctionEnabled: z.boolean(),
  correctionCost: z.number(),
  /** Sugestiile AI din verificarea anunțului. */
  suggestionsEnabled: z.boolean(),
  suggestionsCost: z.number(),
  /** Analiza și răspunsul propus la un lead. */
  leadAssistEnabled: z.boolean(),
  leadAssistCost: z.number(),
  /** Rezumatul unui contact. */
  summaryEnabled: z.boolean(),
  summaryCost: z.number(),
  /** Habi – asistentul AI, ca asistent de conversație. */
  assistantEnabled: z.boolean(),
  /** „Anunț din poze și voce”. */
  autofillEnabled: z.boolean(),
  autofillCost: z.number(),
  /** Notița de apel. */
  callNoteEnabled: z.boolean(),
  callNoteCost: z.number(),
  /** Studio AI și Floor Planner: rândurile din „Mai mult” dispar când funcția e oprită pentru agenție, ca în meniul site-ului. */
  studioEnabled: z.boolean().optional(),
  floorPlannerEnabled: z.boolean().optional(),
});

export const DescriptionTone = z.enum(["professional", "warm", "premium"]);
export const DescriptionLength = z.enum(["short", "medium", "long"]);

/** Propunerea AI: nimic nu se salvează până când agentul nu apasă „Salvează”. */
export const DescriptionProposal = z.object({
  title: z.string(),
  description: z.string(),
  /** Textul a trecut verificarea faptelor; altfel `warnings` spune ce nu se potrivește și nu se poate folosi. */
  valid: z.boolean(),
  warnings: z.array(z.string()),
  photosUsed: z.number(),
});

export const PropertyTexts = z.object({ id: z.uuid(), title: z.string(), description: z.string() });

/** Verificarea anunțului: nota și ce e de îndreptat, după regulile fixe de pe site. */
export const ListingCheck = z.object({
  score: z.number(),
  issues: z.array(z.object({ severity: z.enum(["required", "recommended", "optional"]), message: z.string(), field: z.string() })),
});

/** Sugestiile AI pentru un anunț: doar propuneri verificate; nimic nu se salvează. */
export const ListingSuggestions = z.object({
  title: z.string().nullable(),
  description: z.string().nullable(),
  /** Valori găsite în descriere pentru câmpuri goale, cu fragmentul din care provin. */
  fields: z.array(z.object({ label: z.string(), value: z.number(), evidence: z.string() })),
  questions: z.array(z.string()),
  price: z.object({ note: z.string(), source: z.string() }).nullable(),
});

/** Ultima analiză AI reușită a unui lead. Ciorna nu pleacă niciodată singură; cererea se scrie doar la confirmare. */
export const LeadInsight = z.object({
  id: z.uuid(),
  analyzedAt: z.iso.datetime({ offset: true }).nullable(),
  /** Intenția clientului, în cuvinte; null când nu e una clară. */
  intent: z.string().nullable(),
  score: z.number().nullable(),
  scoreReason: z.string().nullable(),
  draft: z.string().nullable(),
  /** Lead-ul are deja o cerere: propunerile o actualizează, altfel creează una. */
  hasRequest: z.boolean(),
  requestConfirmed: z.boolean(),
  /** Propuneri neconfirmate, fiecare cu fragmentul din conversație pe care se sprijină. */
  changes: z.array(z.object({ field: z.string(), text: z.string(), evidence: z.string() })),
});

export const LeadAi = z.object({ insight: LeadInsight.nullable(), hasNote: z.boolean(), email: z.string().nullable() });


/** Ecranul din care e deschis Habi: decide sugestiile și datele cu care lucrează. */
export const HabiContext = z.object({
  propertyId: z.uuid().nullable().optional(),
  leadId: z.uuid().nullable().optional(),
  contactId: z.uuid().nullable().optional(),
  home: z.boolean().optional(),
});

export const HabiStart = z.object({
  enabled: z.boolean(),
  /** De ce nu este disponibil, când `enabled` e fals. */
  message: z.string().nullable(),
  suggestions: z.array(z.object({ label: z.string(), message: z.string() })),
});

export const HabiEntry = z.object({
  content: z.string(),
  warnings: z.array(z.string()),
  /** Mențiune sub mesaj, de exemplu că o propunere nu a fost salvată. */
  note: z.string().nullable(),
  copyable: z.boolean(),
});

/** O acțiune propusă de Habi; se execută doar după aprobarea agentului. */
export const HabiApproval = z.object({
  source: z.enum(["crm", "manager"]),
  runId: z.uuid(),
  badge: z.string(),
  title: z.string(),
  entity: z.string().nullable(),
  precondition: z.string().nullable(),
  changes: z.array(z.object({ label: z.string(), from: z.string().nullable(), to: z.string() })),
  assignee: z.string().nullable(),
  dueAt: z.string().nullable(),
  reason: z.string().nullable(),
  warnings: z.array(z.string()),
});

export const HabiTurn = z.object({
  entries: z.array(HabiEntry),
  conversationId: z.uuid().nullable(),
  approval: HabiApproval.nullable(),
  /** Fals când pasul nu a atins aprobările: cea afișată rămâne. */
  approvalTouched: z.boolean(),
  error: z.string().nullable(),
  /** Un ecran al aplicației pe care îl deschide cererea, în loc de un răspuns. */
  opens: z.enum(["property_check"]).nullable(),
});

export const HabiDecision = z.object({ entries: z.array(HabiEntry), approval: HabiApproval.nullable(), error: z.string().nullable() });

export const HabiHistory = z.object({
  conversations: z.array(z.object({ id: z.uuid(), title: z.string(), updatedAt: timestamp })),
  waiting: z.array(HabiApproval),
});

/** `failed` = eroarea afișată în locul unui răspuns; `stopped` = răspuns oprit de utilizator. Lipsesc pe un server mai vechi. */
export const HabiConversation = z.object({ messages: z.array(z.object({ id: z.string(), mine: z.boolean(), content: z.string(), failed: z.boolean().optional(), stopped: z.boolean().optional() })) });

/** O valoare propusă de AI pentru un câmp al anunțului sau al unei cereri. */
export const AiValue = z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]);

/** „Anunț din poze și voce”: doar propuneri; în anunț ajunge numai ce bifează și salvează agentul. */
export const AutofillProposal = z.object({
  /** Propuneri pentru câmpuri goale. */
  fields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      value: AiValue,
      valueText: z.string(),
      /** De unde vine propunerea, în cuvinte. */
      source: z.string(),
      /** De verificat de agent înainte de salvare. */
      review: z.boolean(),
      /** Se completează din formularul proprietății, nu de aici. */
      formOnly: z.boolean(),
    }),
  ),
  /** Valori deja completate pe care textul sau pozele le contrazic. */
  corrections: z.array(z.object({ key: z.string(), label: z.string(), currentText: z.string(), value: AiValue, valueText: z.string(), reason: z.string(), formOnly: z.boolean() })),
  description: z.string().nullable(),
  photosUsed: z.number(),
});

export const AutofillSaved = z.object({ saved: z.array(z.string()), refused: z.array(z.string()) });

export const CallEntity = z.object({ kind: z.enum(["contact", "lead"]), id: z.uuid() });

/** Propunerile dintr-o notiță de apel; fiecare are fragmentul din notiță pe care se sprijină. */
export const CallNote = z.object({
  activity: z.string().nullable(),
  followup: z.object({ excerpt: z.string(), date: z.string().nullable() }).nullable(),
  changes: z.array(z.object({ field: z.string(), text: z.string(), evidence: z.string(), value: AiValue })),
});

// ── Anunțuri particulari (MAP Habitoo) ─────────────────────────────────────────────────────────────

/** Filtrele listei de pe telefon; aceleași câmpuri ca pe pagina web. `places` poartă codurile primite de la `listMobileOwnerPlaces`. */
export const OwnerListingFilters = z.object({
  q: z.string().max(200).optional(),
  transaction: z.enum(["sale", "rent", "rent_day"]).optional(),
  category: z.enum(["apartamente", "case", "comerciale", "terenuri"]).optional(),
  places: z.array(z.string().min(2).max(600)).max(50).optional(),
  rooms: z.array(z.number().int().min(1).max(5)).max(5).optional(),
  priceMin: z.number().min(0).max(1e9).optional(),
  priceMax: z.number().min(0).max(1e9).optional(),
  surfaceMin: z.number().min(0).max(1e6).optional(),
  surfaceMax: z.number().min(0).max(1e6).optional(),
  floorMin: z.number().int().min(-5).max(100).optional(),
  floorMax: z.number().int().min(-5).max(100).optional(),
  yearMin: z.number().int().min(1800).max(2100).optional(),
  yearMax: z.number().int().min(1800).max(2100).optional(),
  /** `false` scoate anunțurile fără an de construcție dintr-un interval de ani; implicit rămân, ca pe site. */
  yearUnknown: z.boolean().optional(),
  /** Una dintre valorile din `sources`, trimise cu lista. */
  source: z.string().min(1).max(40).optional(),
  /** Zile în piață: 0 = de azi, apoi ultimele N zile. */
  days: z.number().int().min(0).max(7).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "surface_desc"]).optional(),
  page: z.number().int().min(0).max(1000).optional(),
  /** ID-ul anunțului, cum îl caută și pagina web. */
  externalId: z.string().max(200).optional(),
});

export const OwnerListingSummary = z.object({
  id: z.uuid(),
  title: z.string(),
  price: z.number().nullable(),
  currency: z.string(),
  /** „ / lună”, „ / zi” sau gol la vânzare. */
  priceSuffix: z.string(),
  /** „Vânzare”, „Închiriere”, „Închiriere pe zi”. */
  transactionLabel: z.string().nullable(),
  propertyType: z.string().nullable(),
  rooms: z.number().nullable(),
  surface: z.number().nullable(),
  floor: z.string().nullable(),
  /** Cartier, sector, localitate, județ — ca pe site. */
  place: z.string(),
  source: z.string(),
  sourceLabel: z.string(),
  firstSeenAt: timestamp.nullable(),
  /** Văzut prima dată azi, după ziua României. */
  isNewToday: z.boolean(),
  photoUrl: z.string().nullable(),
  photoCount: z.number(),
  hasPhone: z.boolean(),
});

export const OwnerListingPage = z.object({
  listings: z.array(OwnerListingSummary),
  total: z.number(),
  newToday: z.number(),
  hasMore: z.boolean(),
  /** Sursele din filtrul „Sursă”, cu numele lor. */
  sources: z.array(z.object({ value: z.string(), label: z.string() })),
});

export const OwnerListingDetail = OwnerListingSummary.extend({
  description: z.string().nullable(),
  images: z.array(z.string()),
  /** Doar la vânzare, ca pe site. */
  pricePerM2: z.number().nullable(),
  yearBuilt: z.number().nullable(),
  /** Telefonul proprietarului, doar la sursele care îl publică. */
  phone: z.string().nullable(),
  originalUrl: z.string().nullable(),
  /** Ciorna din portofoliul agenției, dacă anunțul a fost deja importat. */
  importedPropertyId: z.uuid().nullable(),
  /** „Mesaj de abordare”: pornit pentru agenție și costul în credite. */
  approachEnabled: z.boolean(),
  approachCost: z.number(),
});

export const OwnerListingComment = z.object({
  id: z.uuid(),
  authorName: z.string(),
  agencyName: z.string().nullable(),
  body: z.string(),
  createdAt: timestamp,
});

export const OWNER_COMMENT_MAX = 1000;

/** Un nivel din „Localități și zone”: județ, sector sau localitate, cartier. */
export const OwnerPlace = z.object({
  /** Codul pus în `places` la filtrare. */
  token: z.string(),
  label: z.string(),
  /** „Titan — Sector 3 — București”. */
  path: z.string(),
  count: z.number(),
  level: z.number(),
  hasChildren: z.boolean(),
});

/* ---------- Argus (fila din Anunțuri particulari). Anunțurile vin live și nu se salvează; cheia și tokenul rămân pe server. ---------- */

export const ArgusStatus = z.object({
  /** Agenția are Argus conectat. */
  connected: z.boolean(),
  /** Apelantul este administratorul agenției: el conectează Argus, pe site. */
  canConnect: z.boolean(),
  approachEnabled: z.boolean(),
  approachCost: z.number(),
});

export const ArgusSearchFilters = z.object({
  /** De la 1, ca la Argus. */
  page: z.number().int().min(1).max(10_000).optional(),
  transaction: z.enum(["sale", "rent"]).optional(),
  propertyType: z.number().int().optional(),
  rooms: z.array(z.number().int().min(1).max(5)).max(5).optional(),
  priceMin: z.number().min(0).optional(),
  priceMax: z.number().min(0).optional(),
  surfaceMin: z.number().min(0).optional(),
  surfaceMax: z.number().min(0).optional(),
  countyId: z.number().int().optional(),
  cityId: z.number().int().optional(),
  areaIds: z.array(z.number().int()).max(200).optional(),
  /** Implicit doar anunțuri de la proprietari. */
  listedBy: z.enum(["owner", "all"]).optional(),
});

export const ArgusListing = z.object({
  id: z.string(),
  title: z.string(),
  price: z.number().nullable(),
  currency: z.string(),
  rooms: z.number().nullable(),
  surface: z.number().nullable(),
  yearBuilt: z.number().nullable(),
  floor: z.string().nullable(),
  place: z.string().nullable(),
  sourceName: z.string().nullable(),
  /** Anunțul original. */
  url: z.string().nullable(),
  /** Ziua adăugării, `AAAA-LL-ZZ`. */
  date: z.string().nullable(),
  listedByLabel: z.string().nullable(),
  transactionLabel: z.string().nullable(),
  propertyTypeLabel: z.string().nullable(),
  hasImage: z.boolean(),
});

export const ArgusPage = z.object({ listings: z.array(ArgusListing), total: z.number(), page: z.number(), hasMore: z.boolean() });

export const ArgusListingDetail = ArgusListing.extend({
  description: z.string().nullable(),
  images: z.array(z.object({ full: z.string(), thumb: z.string().nullable() })),
  details: z.array(z.object({ label: z.string(), value: z.string() })),
  mapUrl: z.string().nullable(),
});

/** Telefoanele vin doar aici, la cererea agentului. */
export const ArgusContact = z.object({ phones: z.array(z.string()) });

export const ArgusPlace = z.object({ id: z.number(), name: z.string() });
export const ArgusPlaces = z.object({ places: z.array(ArgusPlace), truncated: z.boolean() });
export const ArgusPlacesAsk = z.object({
  kind: z.enum(["counties", "cities", "areas"]),
  countyId: z.number().int().optional(),
  cityId: z.number().int().optional(),
  q: z.string().trim().max(100).optional(),
});
export const ArgusPropertyTypes = z.object({ types: z.array(z.object({ id: z.number(), label: z.string() })) });

/* ----------------------------- Contracte (MB3) ----------------------------- */

export const ContractListAsk = z.object({
  q: z.string().trim().max(120).optional(),
  /** Una dintre valorile din `statuses` / `kinds`; orice altceva nu filtrează. */
  status: z.string().max(40).optional(),
  kind: z.string().max(40).optional(),
  /** RZ3: tipurile adăugate după lansare pe care această versiune a aplicației le cunoaște; numai atunci apar în `kinds`. */
  knows: z.array(z.string().max(40)).max(20).optional(),
});
const ContractChoice = z.object({ value: z.string(), label: z.string() });
export const ContractSummary = z.object({
  id: z.uuid(),
  title: z.string(),
  kind: z.string(),
  kindLabel: z.string(),
  status: z.string(),
  statusLabel: z.string(),
  statusTone: z.enum(["neutral", "success", "warning", "info", "danger"]),
  /** Numărul intern și cel tipărit, ca pe site; `null` când nu are niciunul. */
  number: z.string().nullable(),
  clientName: z.string().nullable(),
  propertyTitle: z.string().nullable(),
  createdAt: timestamp,
  signedAt: timestamp.nullable(),
  partiesTotal: z.number(),
  partiesSigned: z.number(),
});
export const ContractList = z.object({
  contracts: z.array(ContractSummary),
  kinds: z.array(ContractChoice),
  statuses: z.array(ContractChoice),
  /** Lista are limita de pe site; `true` când s-a atins. */
  truncated: z.boolean(),
});

/** Un rând de text; `translated` e `null` la contractele doar în română și la rândurile goale. */
const ContractTextRow = z.object({ ro: z.string(), translated: z.string().nullable() });
/** Fără CNP, serie sau număr de act: datele de act nu ajung pe telefon. */
export const ContractParty = z.object({
  id: z.uuid(),
  roleLabel: z.string(),
  fullName: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  state: z.enum(["signed", "link", "waiting"]),
  stateLabel: z.string(),
  signedAt: timestamp.nullable(),
  linkExpiresAt: timestamp.nullable(),
  /** Partea poate primi acum un link de semnare. */
  canSend: z.boolean(),
  /** MB5: partea poate semna acum pe telefonul agentului. Lipsește pe un server mai vechi. */
  canSignHere: z.boolean().optional(),
});
export const ContractDetail = ContractSummary.extend({
  sentAt: timestamp.nullable(),
  property: z.object({ id: z.uuid(), title: z.string().nullable(), reference: z.string().nullable() }).nullable(),
  contactId: z.uuid().nullable(),
  price: z.number().nullable(),
  currency: z.string().nullable(),
  commission: z.string().nullable(),
  durationDays: z.number().nullable(),
  /** A doua limbă a unui contract bilingv; `null` la contractele doar în română. */
  language: z.object({ code: z.string().nullable(), name: z.string().nullable(), label: z.string() }).nullable(),
  translation: z
    .object({
      verified: z.boolean(),
      verifiedByName: z.string().nullable(),
      verifiedAt: timestamp.nullable(),
      canVerify: z.boolean(),
      /** Contractul a plecat la semnat: textul și traducerea nu se mai schimbă. */
      locked: z.boolean(),
      /** De ce traducerea nu poate fi arătată; atunci `text` e doar în română. */
      problem: z.string().nullable(),
    })
    .nullable(),
  text: z.array(ContractTextRow),
  gdprNotice: z.array(ContractTextRow).nullable(),
  inventory: z
    .array(z.object({
      name: z.string(), quantity: z.number(), condition: z.string(), notes: z.string(),
      translatedName: z.string().nullable(), translatedCondition: z.string().nullable(), translatedNotes: z.string().nullable(),
    }))
    .nullable(),
  parties: z.array(ContractParty),
  /** `possible`: există părți care pot primi link. `refusal`: de ce serverul ar refuza acum trimiterea. */
  send: z.object({ possible: z.boolean(), refusal: z.string().nullable() }),
  canCancel: z.boolean(),
  /** MB4: inventarul unei ciorne se poate edita pe telefon; stările din listă vin cu fișa. Lipsesc pe un server mai vechi. */
  canEditInventory: z.boolean().optional(),
  inventoryConditions: z.array(z.string()).optional(),
});

/** Adresa temporară a PDF-ului; nu se păstrează. */
export const ContractDocument = z.object({ url: z.string(), signed: z.boolean(), validMinutes: z.number() });
/** Linkurile de semnare se întorc o singură dată, la creare; nu pot fi citite mai târziu. */
export const ContractSignLinks = z.object({
  links: z.array(z.object({ partyId: z.uuid(), fullName: z.string(), email: z.string().nullable(), url: z.string() })),
});
/** MB5: linkul părții care semnează pe telefonul agentului; se deschide imediat și nu se păstrează. */
export const ContractSignHere = z.object({ url: z.string() });
export const ContractReview = z.object({ verified: z.boolean(), verifiedByName: z.string().nullable(), verifiedAt: timestamp.nullable() });

/* ----------------------------- Contract nou (MB4) ----------------------------- */
// Datele de act (CNP, serie, număr) circulă doar în cererile de verificare și creare; nu apar în niciun răspuns.

const short = (max: number) => z.string().max(max);
export const ContractKindName = z.enum(["rent_agreement", "exclusive_representation", "commission", "loan_for_use", "viewing"]);
export const ContractPartyTarget = z.enum(["landlord", "tenant", "beneficiary", "client", "lender", "borrower"]);
const DocType = z.enum(["ci", "cei", "pasaport", "permis_sedere", "altul"]);
const AddressSource = z.enum(["act", "certificat_domiciliu", "manual"]);

export const ContractDraftParty = z.object({
  fullName: short(160), email: short(200), phone: short(40), address: short(300), cnp: short(20), idSeries: short(10), idNumber: short(20),
  idIssuer: short(120), idIssuedOn: short(20), birthDate: short(20), citizenship: short(80),
  docType: DocType.optional(), addressSource: AddressSource.optional(),
  contactId: z.uuid().optional(), saveIdentity: z.boolean().optional(),
  scanned: z.boolean().optional(), pending: z.array(short(40)).max(20).optional(), needsAddress: z.boolean().optional(), scannedAddress: short(300).optional(),
});

export const ContractInventoryItem = z.object({ name: short(120), quantity: z.number().int().min(1).max(999), condition: short(40), notes: short(500) });

const ExclusiveProperty = z.object({
  locality: short(120), street: short(180), streetNumber: short(30), county: short(120), rooms: short(20), layout: short(120), floor: short(40),
  comfort: short(80), bathrooms: short(20), balconies: short(20), usableSurface: short(30), price: short(40), currency: short(6),
});
export const ContractClassicForm = z.object({
  manualPropertyAddress: short(300), manualRooms: short(20), destination: short(160), durationMonths: short(6), startDate: short(20),
  rent: short(20), currency: short(6), deposit: short(20), includeInventory: z.boolean(), inventory: z.array(ContractInventoryItem).max(100),
  commission: short(60), negotiable: z.enum(["DA", "NU"]), exclusiveProperty: ExclusiveProperty,
});
export const ContractC5Form = z.object({
  locality: short(300), copies: short(4), clientCapacity: short(40), transactionType: short(20), commission: short(60), durationMonths: short(6),
  paymentMoment: short(60), protectionMonths: short(6), propertyAddress: short(300), landBook: short(300), cadastralNumber: short(300),
  usePurpose: short(40), loanIndefinite: z.boolean(), loanMonths: short(6), startDate: short(20), viewingDate: short(20),
  viewingPropertyIds: z.array(z.uuid()).max(100),
});

/** Formularul completat pe telefon. Serverul îl transformă în cererea de creare cu regulile de pe site. */
export const ContractDraft = z.object({
  kind: ContractKindName,
  templateId: z.uuid(),
  propertyId: z.uuid().optional(),
  leadId: z.uuid().optional(),
  secondLanguage: short(10).optional(),
  /** Aceeași cerere retrimisă păstrează identificatorul, ca să nu apară două contracte. */
  requestId: z.uuid().optional(),
  classic: ContractClassicForm,
  c5: ContractC5Form,
  parties: z.object({
    landlord: ContractDraftParty.optional(), tenant: ContractDraftParty.optional(), beneficiary: ContractDraftParty.optional(),
    client: ContractDraftParty.optional(), lender: ContractDraftParty.optional(), borrower: ContractDraftParty.optional(),
  }),
  /** DP2: a doua persoană a unei părți. Opțional: o versiune instalată care nu îl trimite creează contractul cu o persoană pe parte. */
  second: z
    .object({
      landlord: ContractDraftParty.optional(), tenant: ContractDraftParty.optional(), beneficiary: ContractDraftParty.optional(),
      client: ContractDraftParty.optional(), lender: ContractDraftParty.optional(), borrower: ContractDraftParty.optional(),
    })
    .optional(),
});

export const ContractPropertyPrefill = z.object({
  id: z.uuid(), label: z.string(), address: z.string(),
  classic: z.object({ rent: z.string(), currency: z.string(), commission: z.string(), negotiable: z.enum(["DA", "NU"]), exclusiveProperty: ExclusiveProperty }),
  c5: z.object({ propertyAddress: z.string(), commission: z.object({ sale: z.string(), rent: z.string() }) }),
  /** Proprietarul din CRM, pentru partea „Proprietar” sau „Beneficiar”. */
  owner: z.object({ id: z.uuid(), fullName: z.string(), email: z.string(), phone: z.string() }).nullable(),
});

export const ContractContactPrefill = z.object({
  id: z.uuid(), fullName: z.string(), email: z.string(), phone: z.string(),
  /** Apelantul are voie să citească și să salveze actul clientului. */
  canAccessIdentity: z.boolean(),
  /** Datele din fișa clientului care nu sunt numere de act; acelea se completează pe server, la creare. */
  identity: z.object({ fullName: z.string(), address: z.string(), citizenship: z.string(), idIssuer: z.string(), idIssuedOn: z.string(), birthDate: z.string() }).nullable(),
  storedNote: z.string().nullable(),
});

const Choice = z.object({ value: z.string(), label: z.string() });
export const ContractForm = z.object({
  kinds: z.array(z.object({
    kind: ContractKindName, label: z.string(),
    templates: z.array(z.object({ id: z.uuid(), name: z.string() })),
    /** Ce are agentul de făcut înainte (seria de numerotare lipsă); `null` când nu e nimic. */
    note: z.string().nullable(),
    slots: z.array(z.object({
      target: ContractPartyTarget, label: z.string(), title: z.string(), linkable: z.boolean(),
      /** DP2: partea admite a doua persoană; cuvintele ei sunt cele de pe site. Lipsește pe un server mai vechi sau unde regula nu o admite. */
      second: z.object({ add: z.string(), drop: z.string(), title: z.string(), label: z.string(), linkable: z.boolean() }).optional(),
    })),
    inventory: z.boolean(),
    startTarget: ContractPartyTarget,
  })),
  languages: z.array(z.object({ code: z.string(), name: z.string(), nativeName: z.string() })),
  noLanguageLabel: z.string(),
  choices: z.object({
    clientCapacities: z.array(z.string()), transactionTypes: z.array(z.string()), paymentMoments: z.array(z.string()), usePurposes: z.array(z.string()),
    inventoryConditions: z.array(z.string()),
    docTypes: z.array(Choice.extend({ hint: z.string() })),
    exclusiveProperty: z.array(Choice),
  }),
  defaults: z.object({ classic: ContractClassicForm, c5: ContractC5Form, party: ContractDraftParty }),
  texts: z.object({ scanPrivacy: z.string(), scanHint: z.string(), inventoryNote: z.string(), translationWait: z.string() }),
  /** RZ5: agentul poate crea contractul de rezervare. Lipsește pe un server mai vechi; versiunile instalate nu îl citesc. */
  reservation: z.boolean().optional(),
  start: z.object({
    property: ContractPropertyPrefill.nullable(),
    contact: ContractContactPrefill.nullable(),
    leadId: z.uuid().nullable(),
    /** Lead-ul fără contact în CRM: numele, emailul și telefonul lui. */
    person: z.object({ fullName: z.string(), email: z.string(), phone: z.string() }).nullable(),
  }),
});

export const ContractPropertyChoices = z.object({ properties: z.array(z.object({ id: z.uuid(), label: z.string() })) });

const ScanImage = z.object({ contentType: short(100), base64: z.string().min(1).max(700_000) });
export const ContractIdentityScanAsk = z.object({
  contactId: z.uuid().optional(), images: z.array(ScanImage).max(2), certificate: ScanImage.optional(), docType: DocType.optional(),
});
export const ContractIdentityScan = z.object({
  read: z.boolean(),
  /** De ce nu a putut fi citit actul. */
  message: z.string().nullable(),
  values: z.object({
    fullName: z.string().optional(), cnp: z.string().optional(), idSeries: z.string().optional(), idNumber: z.string().optional(), idIssuer: z.string().optional(),
    idIssuedOn: z.string().optional(), birthDate: z.string().optional(), address: z.string().optional(), citizenship: z.string().optional(),
  }),
  docType: DocType.nullable(),
  addressSource: AddressSource.nullable(),
  /** Câmpurile luate din zona citibilă automat. */
  verified: z.array(z.string()),
  /** Câmpurile „de verificat”, cu motivul fiecăruia. */
  pending: z.array(z.object({ field: z.string(), reasons: z.array(z.string()) })),
  warnings: z.array(z.string()),
  needsAddress: z.boolean(),
  needsAddressNote: z.string().nullable(),
});

export const ContractDraftCheck = z.object({
  /** Ce oprește crearea, în cuvintele de pe site. Gol = se poate crea. */
  problems: z.array(z.string()),
  /** Ce e bine de știut înainte de creare (nota GDPR, numerotarea, a doua limbă). */
  notes: z.array(z.string()),
});
export const ContractCreated = z.object({ id: z.uuid(), warning: z.string().nullable() });
export const ContractInventoryAsk = z.object({ id: z.uuid(), items: z.array(ContractInventoryItem).max(100) });

/* ---------- RZ3: Contract de rezervare ---------- */
// Operații separate de „Contract nou”: versiunile instalate nu le cheamă și nu primesc tipul nou nicăieri.
// Valorile opțiunilor sunt texte, nu liste închise: regulile le verifică serverul, cu schema de pe site.

const rz = (max: number) => z.string().max(max);
export const ReservationFormValues = z.object({
  stage: rz(20), completionDate: rz(20), address: rz(300), apartment: rz(40), staircase: rz(40), floor: rz(40), rooms: rz(40),
  landBook: rz(20), landBookNumber: rz(120), cadastralNumber: rz(120), uat: rz(200), parking: rz(20), parkingNumber: rz(40),
  landShare: rz(20), roadShare: rz(20), roadShareValue: rz(120), roadCadastralNumber: rz(120),
  priceEur: rz(30), vat: rz(20), vatRate: rz(10), payment: rz(20), creditEur: rz(30),
  reservationEur: rz(30), reservationMethod: rz(20), omitBankAccount: rz(10).optional(), notary: rz(20), deedDate: rz(20), buyerCommission: rz(20), locality: rz(200),
});
export const ReservationDraft = z.object({
  templateId: z.uuid(),
  propertyId: z.uuid().optional(),
  leadId: z.uuid().optional(),
  secondLanguage: short(10).optional(),
  /** Aceeași cerere retrimisă păstrează identificatorul, ca să nu apară două contracte. */
  requestId: z.uuid().optional(),
  form: ReservationFormValues,
  buyer: ContractDraftParty,
  buyer2: ContractDraftParty.optional(),
});
const ReservationChoice = z.object({ value: z.string(), label: z.string() });
export const ReservationFormInfo = z.object({
  kind: z.string(), label: z.string(),
  /** Rândul de adăugat în filtrul listei de contracte. */
  filter: ReservationChoice,
  templates: z.array(z.object({ id: z.uuid(), name: z.string() })),
  note: z.string().nullable(),
  steps: z.array(z.object({
    title: z.string(),
    sections: z.array(z.object({
      key: z.string(), title: z.string(),
      fields: z.array(z.object({
        field: z.string(),
        /** `options`, `text`, `amount`, `date` sau `buyer`; un fel necunoscut se arată ca text. */
        type: z.string(),
        label: z.string(), options: z.array(ReservationChoice), placeholder: z.string().nullable(), maxLength: z.number().nullable(),
        /** Câmpul apare doar cât alt câmp are una dintre aceste valori. */
        shownWhen: z.object({ field: z.string(), values: z.array(z.string()) }).nullable(),
      })),
    })),
  })),
  defaults: ReservationFormValues,
  buyer: z.object({
    label: z.string(), title: z.string(), linkable: z.boolean(),
    second: z.object({ add: z.string(), drop: z.string(), title: z.string(), label: z.string(), linkable: z.boolean() }).nullable(),
  }),
  docType: z.object({ label: z.string(), options: z.array(ReservationChoice) }),
  today: z.string(),
  /** Proprietatea de la care s-a deschis formularul; ce a completat ea este deja în `defaults`. */
  start: z.object({ id: z.uuid(), label: z.string(), fill: z.record(z.string(), z.string()) }).nullable(),
});
export const ReservationPropertyAsk = z.object({ propertyId: z.uuid(), form: ReservationFormValues, fill: z.record(z.string().max(40), z.string().max(300)).optional() });
export const ReservationPropertyFill = z.object({ id: z.uuid(), label: z.string(), form: ReservationFormValues, fill: z.record(z.string(), z.string()) });
export const ReservationCheck = z.object({
  /** Textul contractului pentru ce este completat acum, rând cu rând; datele actului apar mascate. */
  text: z.array(z.string()),
  /** Mesajul fiecărui câmp care oprește crearea; `always` = se arată și înainte de prima încercare. */
  errors: z.array(z.object({ field: z.string(), message: z.string(), always: z.boolean() })),
  /** Atenționări sub câmpul la care se referă: `warn`, `bad` sau `info`; nu opresc crearea. */
  notices: z.array(z.object({
    field: z.string(), tone: z.string(), title: z.string().nullable(), text: z.string(),
    action: z.object({ label: z.string(), url: z.string() }).nullable(),
  })),
  /** Echivalentul în lei la cursul BNR, de arătat sub sumă. */
  rateLine: z.string().nullable(),
  /** Tipul actului fiecărui cumpărător, după regula site-ului (alegerea agentului, actul citit, fișa clientului, CI). */
  docTypes: z.array(z.object({ value: z.string(), printed: z.string() })),
  problems: z.array(z.string()),
  notes: z.array(z.string()),
  canCreate: z.boolean(),
});

/* ---------- MB6: Colaborare între agenții ---------- */

const CollaborationOption = z.object({ value: z.string(), label: z.string() });
export const CollaborationStatus = z.enum(["pending", "accepted", "viewing", "declined", "closed"]);

export const CollaborationOverview = z.object({
  /** Agenția participă la Colaborare; altfel ofertele lipsesc și rămân doar propunerile începute. */
  participating: z.boolean(),
  /** Explicația de pe site pentru agenția care nu participă. */
  notice: z.object({ title: z.string(), text: z.string() }).nullable(),
  intro: z.string(),
  types: z.array(CollaborationOption),
  transactions: z.array(CollaborationOption),
  sorts: z.array(CollaborationOption),
  agencies: z.array(z.object({ id: z.uuid(), name: z.string() })),
  /** Județele, localitățile și zonele care au oferte; `value` se trimite înapoi neschimbat în filtrul `places`. */
  places: z.array(z.object({ value: z.string(), label: z.string(), count: z.number() })),
});

export const CollaborationOfferFilters = z.object({
  q: z.string().trim().max(120).optional(),
  places: z.array(z.string().max(400)).max(30).optional(),
  propertyType: z.string().trim().max(40).optional(),
  transaction: z.enum(["all", "sale", "rent"]).optional(),
  priceMin: z.number().nonnegative().nullable().optional(),
  priceMax: z.number().nonnegative().nullable().optional(),
  roomsMin: z.number().int().min(0).max(30).nullable().optional(),
  surfaceMin: z.number().nonnegative().nullable().optional(),
  agencyId: z.uuid().optional(),
  sort: z.enum(["newest", "price-asc", "price-desc", "commission-desc"]).optional(),
  offset: z.number().int().min(0).max(100000).optional(),
});

export const CollaborationOfferSummary = z.object({
  id: z.uuid(),
  title: z.string(),
  price: z.number().nullable(),
  currency: z.string(),
  typeLabel: z.string(),
  transactionLabel: z.string().nullable(),
  rooms: z.number().nullable(),
  surface: z.number().nullable(),
  /** Zonă, localitate, județ — ca pe site. */
  place: z.string(),
  commissionPercent: z.number().nullable(),
  agencyName: z.string(),
  agencyLogoUrl: z.string().nullable(),
  photoUrl: z.string().nullable(),
  /** Agenția mea are un import activ al ofertei. */
  imported: z.boolean(),
  myProposals: z.number(),
});

export const CollaborationOfferPage = z.object({
  offers: z.array(CollaborationOfferSummary),
  total: z.number(),
  /** De unde continuă lista; `null` la capăt. */
  nextOffset: z.number().nullable(),
});

export const CollaborationImportState = z.object({
  propertyId: z.uuid(),
  reference: z.string().nullable(),
  importedByName: z.string(),
  importedByMe: z.boolean(),
  importedAt: timestamp,
  /** Anunțul importat e în portofoliul pe care îl vede agentul. */
  canOpen: z.boolean(),
});

export const CollaborationOfferDetail = CollaborationOfferSummary.omit({ imported: true, myProposals: true, photoUrl: true, agencyLogoUrl: true }).extend({
  images: z.array(z.string()),
  bathrooms: z.number().nullable(),
  floor: z.number().nullable(),
  buildYear: z.number().nullable(),
  reference: z.string().nullable(),
  terms: z.string().nullable(),
  description: z.string().nullable(),
  /** Importul activ al agenției mele; `null` când oferta se poate importa. */
  imported: CollaborationImportState.nullable(),
});

export const CollaborationImportAsk = z.object({ id: z.uuid(), confirm: z.boolean() });
export const CollaborationImportResult = CollaborationImportState.extend({
  /** `false` = agenția avea deja un import activ; nu s-a creat un al doilea anunț. */
  created: z.boolean(),
  photos: z.number(),
});

export const CollaborationClients = z.object({
  clients: z.array(z.object({ kind: z.enum(["contact", "lead"]), id: z.uuid(), label: z.string() })),
});

export const CollaborationProposalAsk = z.object({
  offerId: z.uuid(),
  kind: z.enum(["contact", "lead"]),
  clientId: z.uuid(),
  message: z.string().trim().max(2000).optional(),
});

export const CollaborationProposalSummary = z.object({
  id: z.uuid(),
  propertyTitle: z.string(),
  propertyCity: z.string().nullable(),
  propertyPrice: z.number().nullable(),
  propertyCurrency: z.string(),
  commissionPercent: z.number().nullable(),
  status: CollaborationStatus,
  statusLabel: z.string(),
  statusTone: z.enum(["info", "success", "primary", "danger", "neutral"]),
  clientLabel: z.string(),
  message: z.string().nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  ownerAgencyName: z.string(),
  requesterAgencyName: z.string(),
  requesterAgentName: z.string().nullable(),
  /** Propunere trimisă de agenția mea sau primită pe un anunț al ei. */
  direction: z.enum(["outgoing", "incoming"]),
  messageCount: z.number(),
  photoUrl: z.string().nullable(),
});

export const CollaborationProposals = z.object({
  outgoing: z.array(CollaborationProposalSummary),
  incoming: z.array(CollaborationProposalSummary),
  incomingPending: z.number(),
});

export const CollaborationProposalDetail = CollaborationProposalSummary.extend({
  messages: z.array(z.object({ id: z.uuid(), body: z.string(), createdAt: timestamp, senderName: z.string().nullable(), agencyName: z.string(), mine: z.boolean() })),
  canChangeStatus: z.boolean(),
  /** Stările care se pot alege, în ordinea de pe site. */
  statuses: z.array(z.object({ value: CollaborationStatus, label: z.string() })),
  /** IP3: raportarea și blocarea. Lipsește la un server mai vechi; atunci ecranul nu arată meniul. */
  moderation: z
    .object({
      blocked: z.boolean(),
      blockedByMyAgency: z.boolean(),
      canBlock: z.boolean(),
      canUnblock: z.boolean(),
      agencyName: z.string(),
      notice: z.string().nullable(),
      /** IP5: pentru un agent, propoziția scurtă despre cine poate bloca; `null` pentru administrator. Lipsește la un server mai vechi. */
      blockNote: z.string().nullable().optional(),
      reasons: z.array(z.object({ value: z.string(), label: z.string() })),
      detailsMax: z.number(),
    })
    .optional(),
});

export const CollaborationReportAsk = z.object({ id: z.uuid(), reason: z.string().min(1).max(40), details: z.string().trim().max(1000).optional(), requestId: z.uuid() });
export const CollaborationReported = z.object({ ticketId: z.uuid(), message: z.string(), repeated: z.boolean() });
export const CollaborationBlockAsk = z.object({ id: z.uuid(), blocked: z.boolean() });

// ---------- Ansambluri (MB7) ----------

const developmentChoice = z.object({ key: z.string(), label: z.string() });

export const DevelopmentSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  developer: z.string().nullable(),
  place: z.string().nullable(),
  stage: z.string().nullable(),
  delivery: z.string().nullable(),
  activeUnits: z.number(),
  totalUnits: z.number(),
  /** Intervalul de preț, gata scris ca pe site. */
  price: z.string().nullable(),
  agent: z.string().nullable(),
  status: z.string(),
  statusLabel: z.string(),
  photoUrl: z.string().nullable(),
});

export const DevelopmentFilters = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.string().max(20).optional(),
  offset: z.number().int().min(0).max(100000).optional(),
});

export const DevelopmentPage = z.object({
  developments: z.array(DevelopmentSummary),
  total: z.number(),
  nextOffset: z.number().nullable(),
  statuses: z.array(developmentChoice),
  /** Butonul „Resincronizează toate”, după regula site-ului. */
  canResync: z.boolean(),
  webNote: z.string(),
});

/** O operație din fundal (alocare sau operație pe unități), cu rândurile de pe site. */
export const DevelopmentJob = z.object({
  id: z.uuid(),
  title: z.string(),
  running: z.boolean(),
  failed: z.boolean(),
  processed: z.number(),
  total: z.number(),
  line: z.string(),
  error: z.string().nullable(),
  details: z.array(z.string()),
});

export const DevelopmentForm = z.object({
  name: z.string().max(300),
  developerName: z.string().max(300),
  developerWebsite: z.string().max(500),
  developerPhone: z.string().max(60),
  developerEmail: z.string().max(320),
  status: z.string().max(20),
  constructionStage: z.string().max(100),
  deliveryDate: z.string().max(20),
  description: z.string().max(20000),
  district: z.string().max(200),
  buildingsCount: z.string().max(12),
  floorsCount: z.string().max(12),
  totalUnits: z.string().max(12),
  priceFrom: z.string().max(20),
  priceTo: z.string().max(20),
  currency: z.string().max(8),
});

export const DevelopmentDetail = DevelopmentSummary.extend({
  description: z.string().nullable(),
  rows: z.array(z.object({ label: z.string(), value: z.string() })),
  photos: z.array(z.object({ id: z.uuid(), url: z.string() })),
  canEdit: z.boolean(),
  /** Datele principale care se pot edita pe telefon; lipsește când agentul nu are drept de editare. */
  form: DevelopmentForm.nullable(),
  choices: z.object({ statuses: z.array(developmentChoice), stages: z.array(z.string()), currencies: z.array(z.string()) }),
  webNote: z.string(),
  allocation: DevelopmentJob.nullable(),
  unitOperation: DevelopmentJob.nullable(),
});

export const DevelopmentSave = z.object({ id: z.uuid(), form: DevelopmentForm.partial() });

export const DevelopmentUnitsAsk = z.object({ id: z.uuid(), offset: z.number().int().min(0).max(100000).optional() });

export const DevelopmentUnits = z.object({
  units: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      reference: z.string().nullable(),
      facts: z.string().nullable(),
      price: z.string().nullable(),
      statusLabel: z.string(),
      publication: z.string(),
      /** Copie alocată dintr-un anunț original. */
      copy: z.boolean(),
      photoUrl: z.string().nullable(),
    }),
  ),
  total: z.number(),
  nextOffset: z.number().nullable(),
});

export const DevelopmentPortals = z.object({
  canEdit: z.boolean(),
  cards: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      logos: z.array(z.string()),
      checked: z.boolean(),
      parentOnly: z.boolean(),
      /** De ce bifa nu se poate schimba acum; null = liberă. Un portal în lucru îl blochează doar pe el. */
      locked: z.string().nullable(),
      working: z.string().nullable(),
      lines: z.array(z.string()),
      error: z.string().nullable(),
      link: z.object({ label: z.string(), url: z.string() }).nullable(),
      resume: z.object({ label: z.string(), count: z.number(), question: z.string() }).nullable(),
    }),
  ),
  notes: z.array(z.string()),
  running: z.array(z.object({ id: z.uuid(), line: z.string(), processed: z.number(), total: z.number() })),
  last: z.object({ id: z.uuid(), title: z.string(), line: z.string(), errors: z.array(z.string()) }).nullable(),
  contact: z.string(),
  storia: z
    .object({
      title: z.string(),
      status: z.string(),
      alerts: z.array(z.string()),
      gate: z.string().nullable(),
      note: z.string(),
      canPublish: z.boolean(),
      canWithdraw: z.boolean(),
      withdrawQuestion: z.string(),
      units: z.array(z.object({ id: z.uuid(), kind: z.string(), status: z.string(), error: z.string().nullable() })),
    })
    .nullable(),
});

export const DevelopmentPortalsSave = z.object({
  id: z.uuid(),
  changes: z.array(z.object({ portalKey: z.string().min(1).max(100), enabled: z.boolean() })).min(1).max(100),
  /** Agentul a răspuns „da” la întrebarea de retragere primită la prima trimitere. */
  confirmed: z.boolean().optional(),
});

export const DevelopmentPortalsSaved = z.object({
  saved: z.boolean(),
  message: z.string().nullable(),
  /** Întrebarea de confirmat înainte de o retragere; nimic nu s-a salvat cât timp e prezentă. */
  question: z.string().nullable(),
});

export const DevelopmentResumeAsk = z.object({ id: z.uuid(), portalKey: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,99}$/), confirm: z.boolean() });
export const DevelopmentStarted = z.object({ started: z.boolean(), message: z.string() });
export const DevelopmentStoriaAsk = z.object({ id: z.uuid(), withdraw: z.boolean(), confirm: z.boolean().optional() });

export const DevelopmentCandidatesAsk = z.object({ id: z.uuid(), q: z.string().trim().max(100).optional() });
export const DevelopmentCandidates = z.object({
  candidates: z.array(z.object({ id: z.uuid(), title: z.string(), reference: z.string().nullable() })),
  /** Câte anunțuri se pot aloca într-o singură pornire. */
  max: z.number(),
});
export const DevelopmentAllocateAsk = z.object({ id: z.uuid(), propertyIds: z.array(z.uuid()).min(1).max(200), confirm: z.boolean() });

export const DevelopmentResyncAsk = z.object({ mode: z.enum(["check", "start"]), confirm: z.boolean().optional() });
export const DevelopmentResync = z.object({
  started: z.boolean(),
  description: z.string(),
  message: z.string().nullable(),
  rows: z.array(z.object({ id: z.uuid(), name: z.string(), lines: z.array(z.object({ label: z.string(), value: z.string() })) })),
  warning: z.string().nullable(),
  question: z.string(),
  canStart: z.boolean(),
});

// ——— ACP (analiza comparativă de piață) ———
const acpLine = z.object({ label: z.string(), value: z.string() });
const acpBadge = z.object({ label: z.string(), tone: z.string() });

export const AcpSummary = z.object({
  id: z.uuid(),
  title: z.string(),
  statusLabel: z.string(),
  tone: z.string(),
  /** Data, numărul de comparabile și mediana, scrise ca pe site. */
  line: z.string(),
  /** Valoarea estimată, gata scrisă; lipsește când analiza nu are una. */
  value: z.string().nullable(),
});
export const AcpListAsk = z.object({
  q: z.string().trim().max(100).optional(),
  offset: z.number().int().min(0).max(100000).optional(),
  /** Doar analizele unei proprietăți, pentru legătura din fișa ei. */
  propertyId: z.uuid().optional(),
});
export const AcpPage = z.object({ analyses: z.array(AcpSummary), total: z.number(), nextOffset: z.number().nullable() });

export const AcpFormAsk = z.object({ q: z.string().trim().max(100).optional(), propertyId: z.uuid().optional() });
export const AcpForm = z.object({
  properties: z.array(z.object({ id: z.uuid(), label: z.string(), title: z.string(), rows: z.array(acpLine) })),
  sources: z.array(z.object({ key: z.string(), name: z.string(), description: z.string(), enabled: z.boolean() })),
  note: z.string(),
});
export const AcpCreateAsk = z.object({
  propertyId: z.uuid(),
  title: z.string().trim().max(200).optional(),
  sources: z.record(z.string().max(40), z.boolean()).optional(),
});
export const AcpCreated = z.object({ id: z.uuid(), message: z.string() });

export const AcpAsk = z.object({ id: z.uuid() });
export const AcpComparable = z.object({
  key: z.string(),
  title: z.string(),
  imageUrl: z.string().nullable(),
  url: z.string().nullable(),
  badges: z.array(acpBadge),
  source: z.string(),
  facts: z.string(),
  reason: z.string(),
  review: z.string().nullable(),
  time: z.string().nullable(),
  price: z.string(),
  listed: z.string(),
  perSqm: z.string().nullable(),
  score: z.number(),
  selected: z.boolean(),
  suspect: z.boolean(),
  /** Ce poate cere agentul pentru comparabil, cu eticheta butonului de pe site. */
  actions: z.array(z.object({ override: z.string(), label: z.string() })),
  scores: z.array(acpLine),
  adjustments: z.array(z.object({ label: z.string(), basis: z.string(), amount: z.string(), positive: z.boolean() })),
  adjustmentsEmpty: z.string().nullable(),
  adjustmentsTotal: z.string().nullable(),
});
export const AcpDetail = z.object({
  id: z.uuid(),
  title: z.string(),
  eyebrow: z.string(),
  statusLabel: z.string(),
  tone: z.string(),
  description: z.string(),
  badges: z.array(acpBadge),
  error: z.string().nullable(),
  /** Explicația de pe site când nu sunt destule comparabile pentru o estimare. */
  notice: z.string().nullable(),
  warning: z.object({ title: z.string(), causes: z.array(z.string()) }).nullable(),
  /** Valoarea, prețul recomandat, prețul pe metru pătrat și încrederea, cu valorile serverului. */
  result: z.array(z.object({ label: z.string(), value: z.string(), hint: z.string().nullable(), strong: z.boolean() })),
  target: z.object({ propertyId: z.uuid().nullable(), title: z.string(), location: z.string().nullable(), snapshot: z.string().nullable(), rows: z.array(acpLine) }),
  chart: z.object({ rows: z.array(z.object({ key: z.string(), title: z.string(), value: z.string(), share: z.number() })), note: z.string().nullable() }),
  chartEmpty: z.string().nullable(),
  comparablesNote: z.string(),
  comparablesEmpty: z.string().nullable(),
  comparables: z.array(AcpComparable),
  sources: z.array(z.object({ name: z.string(), used: z.string(), outcome: z.string().nullable() })),
  published: z.array(z.object({ title: z.string(), intro: z.string(), lines: z.array(acpLine), note: z.string().nullable() })),
  explanation: z.array(z.string()),
  weights: z.array(acpLine),
  thresholds: z.string(),
  notes: z.array(z.string()),
  rerunLabel: z.string(),
  /** „Verificare AI”: lipsește când funcția e oprită pentru agenție; costul este cel de pe site. */
  review: z.object({ label: z.string(), cost: z.number(), note: z.string(), canRun: z.boolean() }).nullable(),
  webNote: z.string(),
});
export const AcpOverrideAsk = z.object({ id: z.uuid(), key: z.string().min(1).max(120), override: z.enum(["include", "exclude", "auto"]) });
export const AcpDone = z.object({ ok: z.boolean(), message: z.string() });

export const AcpVersions = z.object({
  currentId: z.uuid(),
  latestId: z.uuid(),
  note: z.string(),
  historic: z.string().nullable(),
  empty: z.string().nullable(),
  newVersionLabel: z.string(),
  versions: z.array(z.object({ id: z.uuid(), title: z.string(), current: z.boolean(), badges: z.array(acpBadge), line: z.string(), rows: z.array(acpLine) })),
});
/** Versiunea nouă se deschide și când rularea ei a eșuat, ca pe site; `ok` spune care e cazul. */
export const AcpNewVersion = z.object({ id: z.uuid(), ok: z.boolean(), message: z.string() });

export const AcpReports = z.object({
  note: z.string(),
  generateLabel: z.string(),
  appendixLabel: z.string(),
  empty: z.string(),
  versions: z.array(z.object({ id: z.uuid(), label: z.string(), line: z.string() })),
  reports: z.array(z.object({ id: z.uuid(), analysisId: z.uuid(), title: z.string(), line: z.string(), error: z.string().nullable(), stateLabel: z.string(), tone: z.string(), hasFile: z.boolean() })),
});
export const AcpReportAsk = z.object({ id: z.uuid(), includeAppendix: z.boolean().optional() });
export const AcpReportUrlAsk = z.object({ reportId: z.uuid() });
/** Adresa temporară a PDF-ului (10 minute); nu se păstrează pe telefon. */
export const AcpReportUrl = z.object({ url: z.string() });

// ───────────────────────── Comisioane, Obiective și Rapoarte (MB9) ─────────────────────────
const resultChoice = z.object({ value: z.string(), label: z.string() });
const resultLine = z.object({ label: z.string(), value: z.string() });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const dayOrEmpty = z.union([day, z.literal("")]);
const displayCurrency = z.enum(["EUR", "RON"]);
const amountText = z.string().trim().max(30);
const barRow = z.object({ label: z.string(), value: z.string(), share: z.number() });

export const CommissionsAsk = z.object({
  from: dayOrEmpty.optional(),
  to: dayOrEmpty.optional(),
  agent: z.string().max(40).optional(),
  kind: z.string().max(20).optional(),
  ptype: z.string().max(40).optional(),
  status: z.string().max(20).optional(),
  /** Moneda de afișare; sumele se convertesc cu cursul păstrat pe fiecare comision, ca pe site. */
  currency: displayCurrency.optional(),
  offset: z.number().int().min(0).max(100000).optional(),
});
const CommissionChoices = z.object({
  agents: z.array(resultChoice),
  kinds: z.array(resultChoice),
  types: z.array(resultChoice),
  payers: z.array(resultChoice),
  statuses: z.array(resultChoice),
  currencies: z.array(resultChoice),
});
export const CommissionsPage = z.object({
  isAdmin: z.boolean(),
  description: z.string(),
  currency: z.string(),
  commissions: z.array(
    z.object({
      id: z.uuid(), title: z.string(), line: z.string(), agency: z.string(), agent: z.string(), statusLabel: z.string(), tone: z.string(),
      editable: z.boolean(), lock: z.string().nullable(),
    }),
  ),
  total: z.number(),
  nextOffset: z.number().nullable(),
  /** Totalurile tuturor comisioanelor filtrate, nu doar ale paginii. */
  totals: z.object({ count: z.string(), currency: z.string(), lines: z.array(resultLine) }),
  choices: CommissionChoices,
  webNote: z.string(),
});

export const CommissionAsk = z.object({ id: z.uuid() });
export const CommissionDetail = z.object({
  id: z.uuid(), title: z.string(), status: z.string(), statusLabel: z.string(), tone: z.string(), collectedAt: z.string().nullable(),
  editable: z.boolean(), lock: z.string().nullable(), rows: z.array(resultLine), statuses: z.array(resultChoice),
});
export const CommissionStatusAsk = z.object({ id: z.uuid(), status: z.enum(["pending", "collected", "cancelled"]), collectedAt: dayOrEmpty.optional() });
export const ResultDone = z.object({ ok: z.boolean(), message: z.string() });

const CommissionValues = z.object({
  agentId: z.string().max(40),
  transactionDate: day,
  transactionKind: z.enum(["sale", "rent"]),
  propertyType: z.string().max(40),
  propertyId: z.uuid().nullable(),
  contactId: z.uuid().nullable(),
  locationText: z.string().max(300),
  transactionValue: amountText,
  agencyCommission: amountText,
  agentAmount: amountText,
  currency: displayCurrency,
  payer: z.enum(["buyer", "seller", "owner", "tenant"]),
  status: z.enum(["pending", "collected", "cancelled"]),
  collectedAt: dayOrEmpty,
  notes: z.string().max(4000),
});
/** Aceleași câmpuri, cum pleacă spre telefon: alegerile sunt text, ca o valoare nouă a serverului să nu strice o versiune instalată. */
const CommissionValuesOut = CommissionValues.extend({ transactionDate: z.string(), transactionKind: z.string(), currency: z.string(), payer: z.string(), status: z.string(), collectedAt: z.string(), locationText: z.string(), notes: z.string(), propertyType: z.string(), agentId: z.string(), transactionValue: z.string(), agencyCommission: z.string(), agentAmount: z.string() });
export const CommissionFormAsk = z.object({ id: z.uuid().optional(), contractId: z.uuid().optional(), propertyId: z.uuid().optional() });
export const CommissionForm = z.object({
  title: z.string(),
  id: z.uuid().nullable(),
  /** Cheia cererii pentru un comision nou: aceeași cheie trimisă de două ori nu creează două înregistrări. */
  key: z.uuid().nullable(),
  isAdmin: z.boolean(),
  values: CommissionValuesOut,
  propertyLabel: z.string().nullable(),
  contactLabel: z.string().nullable(),
  choices: CommissionChoices,
});
export const CommissionSaveAsk = z.object({ id: z.uuid().optional(), key: z.uuid().optional(), values: CommissionValues });
export const ResultSaved = z.object({ id: z.uuid(), message: z.string(), repeated: z.boolean() });

export const CommissionReportAsk = z.object({
  preset: z.enum(["week", "month", "year", "custom"]).optional(),
  from: dayOrEmpty.optional(),
  to: dayOrEmpty.optional(),
  agent: z.string().max(40).optional(),
  currency: displayCurrency.optional(),
});
export const CommissionReport = z.object({
  preset: z.string(),
  presets: z.array(resultChoice),
  currency: z.string(),
  from: z.string(),
  to: z.string(),
  range: z.string(),
  isAdmin: z.boolean(),
  agents: z.array(resultChoice),
  kpis: z.array(z.object({ label: z.string(), value: z.string(), tone: z.string(), previous: z.string(), lastYear: z.string() })),
  monthly: z.object({
    title: z.string(), note: z.string(), currentLabel: z.string(), lastYearLabel: z.string(),
    rows: z.array(z.object({ label: z.string(), current: z.string(), currentShare: z.number(), lastYear: z.string(), lastYearShare: z.number() })),
  }),
  breakdowns: z.array(z.object({ title: z.string(), note: z.string(), rows: z.array(barRow.extend({ count: z.number() })) })),
  empty: z.string().nullable(),
  webNote: z.string(),
});

export const Goals = z.object({
  canManage: z.boolean(),
  description: z.string(),
  meta: z.array(z.object({ label: z.string(), tone: z.string() })),
  summary: z.array(z.object({ label: z.string(), value: z.string(), tone: z.string() })),
  periods: z.array(
    z.object({
      period: z.string(), label: z.string(), count: z.string(),
      goals: z.array(
        z.object({
          id: z.uuid(), metric: z.string(), metricLabel: z.string(), who: z.string(), userId: z.uuid().nullable(), period: z.string(),
          pct: z.number(), percent: z.string(), tone: z.string(), realized: z.string(), target: z.string(), manual: z.string(),
          targetValue: z.string(), progressValue: z.string(),
        }),
      ),
    }),
  ),
  empty: z.object({ title: z.string(), description: z.string() }).nullable(),
  choices: z.object({ metrics: z.array(resultChoice), agents: z.array(resultChoice) }),
  defaults: z.object({ metric: z.string(), target: z.string(), period: z.string(), userId: z.string() }),
  /** Cheia cererii pentru un obiectiv nou; lipsește la cine nu poate seta obiective. */
  key: z.uuid().nullable(),
  webNote: z.string(),
});
export const GoalSaveAsk = z.object({
  id: z.uuid().optional(),
  key: z.uuid().optional(),
  metric: z.string().max(40),
  target: amountText,
  period: z.string().trim().max(7),
  /** Gol = toată agenția. */
  userId: z.union([z.uuid(), z.literal("")]),
  progress: amountText.optional(),
});

export const ReportsAsk = z.object({
  period: z.enum(["month", "3months", "6months", "year", "custom"]).optional(),
  from: dayOrEmpty.optional(),
  to: dayOrEmpty.optional(),
  agentId: z.string().max(40).optional(),
  source: z.string().max(200).optional(),
  txKind: z.string().max(20).optional(),
});
const reportBars = z.object({ title: z.string(), rows: z.array(barRow), empty: z.string().nullable() });
export const Reports = z.object({
  period: z.string(),
  periods: z.array(resultChoice),
  from: z.string(),
  to: z.string(),
  agentId: z.string(),
  source: z.string(),
  txKind: z.string(),
  range: z.string(),
  choices: z.object({ agents: z.array(resultChoice), sources: z.array(resultChoice), kinds: z.array(resultChoice) }),
  kpis: z.array(z.object({ label: z.string(), value: z.string(), hint: z.string(), tone: z.string() })),
  charts: z.array(reportBars),
  weeks: z.object({
    title: z.string(), series: z.array(z.string()),
    rows: z.array(z.object({ label: z.string(), values: z.array(z.number()), total: z.string(), share: z.number() })),
    empty: z.string().nullable(),
  }),
  agents: z.object({
    title: z.string(), note: z.string(), columns: z.array(z.string()),
    rows: z.array(z.object({ id: z.string(), name: z.string(), values: z.array(z.number()) })),
    empty: z.string().nullable(),
  }),
  webNote: z.string(),
});

// Studio AI, Floor Planner și „Clipurile mele” (MB10). Adresele fișierelor sunt temporare (o oră) și nu se păstrează pe telefon.
const mediaCredits = z.object({ used: z.number(), limit: z.number(), remaining: z.number(), line: z.string() }).nullable();
export const MediaAsk = z.object({ id: z.uuid() });
export const MediaDone = z.object({ ok: z.boolean(), message: z.string() });
export const MediaUpload = z.object({ path: z.string(), uploadUrl: z.string() });
export const StudioItem = z.object({
  id: z.uuid(), kind: z.string(), kindLabel: z.string(), video: z.boolean(), prompt: z.string(),
  running: z.boolean(), done: z.boolean(), statusLabel: z.string(), tone: z.string(), error: z.string().nullable(), date: z.string(),
  mine: z.boolean(), canDelete: z.boolean(), outputUrl: z.string().nullable(), sourceUrl: z.string().nullable(), compare: z.boolean(),
});
export const Studio = z.object({
  enabled: z.boolean(), message: z.string().nullable(), configured: z.boolean(), configuredNote: z.string().nullable(),
  description: z.string(), note: z.string(), webNote: z.string(), credits: mediaCredits,
  kinds: z.array(z.object({ kind: z.string(), label: z.string(), hint: z.string(), placeholder: z.string(), promptLabel: z.string(), needsPhoto: z.boolean(), cost: z.number(), button: z.string() })),
  items: z.array(StudioItem),
});
export const StudioStartAsk = z.object({
  /** Cheia cererii: aceeași la o reîncercare, ca generarea să nu pornească și să nu coste de două ori. */
  requestId: z.uuid(),
  kind: z.enum(["photo_enhance", "photo_video", "marketing_image"]),
  prompt: z.string().max(2000).optional(),
  sourcePath: z.string().max(500).optional(),
});
export const StudioStarted = z.object({ item: StudioItem, message: z.string() });
export const StudioOne = z.object({ item: StudioItem });

export const FloorPlan = z.object({
  id: z.uuid(), running: z.boolean(), done: z.boolean(), statusLabel: z.string(), tone: z.string(), error: z.string().nullable(), date: z.string(),
  mine: z.boolean(), canDelete: z.boolean(), outputUrl: z.string().nullable(), sourceUrl: z.string().nullable(),
});
export const FloorPlans = z.object({
  enabled: z.boolean(), message: z.string().nullable(), description: z.string(), hint: z.string(), cost: z.number(), button: z.string(), busy: z.boolean(),
  runningNote: z.string(), resultNote: z.string(), deleteQuestion: z.object({ title: z.string(), body: z.string(), confirm: z.string() }), webNote: z.string(),
  credits: mediaCredits, items: z.array(FloorPlan),
});
export const FloorPlanStartAsk = z.object({ requestId: z.uuid(), sourcePath: z.string().min(1).max(500) });
export const FloorPlanStarted = z.object({ item: FloorPlan, message: z.string() });
export const FloorPlanOne = z.object({ item: FloorPlan });

export const ClipsAsk = z.object({ page: z.number().int().min(1).max(100000).optional() });
export const Clips = z.object({
  clips: z.array(z.object({
    id: z.uuid(), title: z.string(), fileName: z.string(), line: z.string(), propertyId: z.uuid().nullable(),
    music: z.string(), musicDetail: z.string().nullable(), license: z.string().nullable(),
  })),
  total: z.number(), totalLabel: z.string(), nextPage: z.number().nullable(), note: z.string(), empty: z.string(),
});

/* ------------------------- Agenți, Setări agenție, Tichete ------------------------- */

const adminBadge = z.object({ label: z.string(), tone: z.string() });
const TeamMember = z.object({
  id: z.uuid(), name: z.string(), subtitle: z.string(), email: z.string().nullable(), phone: z.string().nullable(),
  active: z.boolean(), self: z.boolean(), badges: z.array(adminBadge), filters: z.array(z.string()),
});
export const Team = z.object({
  planLine: z.string(), seatsLine: z.string(), seatsBadge: adminBadge, seatShare: z.number().nullable(),
  stats: z.array(z.object({ label: z.string(), value: z.string(), tone: z.string() })),
  canInvite: z.boolean(), upgradeHint: z.string().nullable(), inviteNote: z.string(),
  filters: z.array(z.object({ key: z.string(), label: z.string(), count: z.number() })),
  members: z.array(TeamMember), empty: z.string(), emptyFilter: z.string(), webNote: z.string(),
});
export const TeamMemberAsk = z.object({ id: z.uuid() });
export const TeamMemberDetail = TeamMember.extend({
  since: timestamp,
  numbers: z.array(z.object({ label: z.string(), value: z.string() })),
  action: z.object({ activate: z.boolean(), label: z.string(), question: z.string(), warning: z.string(), confirm: z.string(), busy: z.string() }).nullable(),
  actionNote: z.string().nullable(), webNote: z.string(),
});
export const TeamActiveAsk = z.object({ id: z.uuid(), active: z.boolean() });
export const TeamActiveDone = z.object({ member: TeamMemberDetail, message: z.string() });
export const TeamInviteAsk = z.object({
  /** Cheia cererii: aceeași la o reîncercare, ca invitația să nu plece de două ori. */
  requestId: z.uuid(),
  name: z.string().max(200), email: z.string().max(300), phone: z.string().max(40),
});
export const TeamInvited = z.object({ message: z.string(), repeated: z.boolean() });

const settingsField = z.object({ key: z.string(), label: z.string(), value: z.string(), keyboard: z.string(), multiline: z.boolean(), placeholder: z.string().nullable() });
export const AgencySettings = z.object({
  canEdit: z.boolean(), readOnlyNote: z.string().nullable(),
  groups: z.array(z.object({ title: z.string(), description: z.string(), lines: z.array(z.object({ label: z.string(), value: z.string() })), fields: z.array(settingsField) })),
  logo: z.object({ url: z.string().nullable(), note: z.string() }),
  seriesTitle: z.string(),
  series: z.array(z.object({ kind: z.string(), label: z.string(), series: z.string(), nextNumber: z.number(), next: z.string() })),
  plan: z.object({ label: z.string(), value: z.string(), note: z.string() }),
  webNote: z.string(),
});
export const AgencySettingsSaveAsk = z.object({
  /** Doar câmpurile schimbate; restul rămân cum sunt în CRM. */
  values: z.object({
    name: z.string().max(300).optional(), legalRepresentative: z.string().max(300).optional(), legalRepresentativeTitle: z.string().max(300).optional(),
    phone: z.string().max(60).optional(), email: z.string().max(300).optional(), city: z.string().max(200).optional(), postalCode: z.string().max(20).optional(),
    publicDescription: z.string().max(5000).optional(),
  }).optional(),
  series: z.array(z.object({ kind: z.enum(["commission", "viewing", "exclusive_representation"]), series: z.string().max(40), nextNumber: z.number().int().min(1).max(2147483646) })).max(3).optional(),
  /** Calea siglei deja încărcate la adresa primită de la `startMobileAgencyLogo`. */
  logoPath: z.string().min(1).max(300).optional(),
});
export const AgencySettingsSaved = z.object({ settings: AgencySettings, message: z.string() });
export const AgencyLogoStart = z.object({ path: z.string(), uploadUrl: z.string() });

const ticketLimits = z.object({ subjectMin: z.number(), subjectMax: z.number(), bodyMin: z.number(), bodyMax: z.number(), replyMin: z.number(), images: z.number(), imageBytes: z.number(), imageNote: z.string() });
const TicketRow = z.object({ id: z.uuid(), subject: z.string(), category: z.string(), status: adminBadge, lastMessageAt: timestamp, staffReplied: z.boolean(), openedBy: z.string() });
export const Tickets = z.object({
  description: z.string(), tickets: z.array(TicketRow), categories: z.array(z.object({ value: z.string(), label: z.string() })), limits: ticketLimits,
  empty: z.object({ title: z.string(), description: z.string() }),
});
export const TicketAsk = z.object({ id: z.uuid() });
export const Ticket = TicketRow.extend({
  createdAt: timestamp, canReply: z.boolean(), closedNote: z.string().nullable(),
  messages: z.array(z.object({ id: z.uuid(), body: z.string(), at: timestamp, staff: z.boolean(), sender: z.string(), images: z.array(z.string()) })),
  limits: ticketLimits,
});
export const TicketCreateAsk = z.object({
  /** Cheia cererii, folosită ca id al tichetului: aceeași la o reîncercare, ca tichetul să nu se deschidă de două ori. */
  requestId: z.uuid(),
  subject: z.string().max(400), body: z.string().max(20000),
  category: z.enum(["technical", "billing", "feature_request", "data_import", "account_access", "other"]),
  /** Câte imagini au fost încărcate pentru acest mesaj. */
  images: z.number().int().min(0).max(4).optional(),
});
export const TicketCreated = z.object({ id: z.uuid(), message: z.string(), repeated: z.boolean() });
export const TicketReplyAsk = z.object({ id: z.uuid(), requestId: z.uuid(), body: z.string().max(20000), images: z.number().int().min(0).max(4).optional() });
export const TicketReplied = z.object({ ticket: Ticket, message: z.string(), repeated: z.boolean() });
export const TicketImageAsk = z.object({ ticketId: z.uuid(), messageId: z.uuid(), index: z.number().int().min(0).max(3) });
export const TicketImageStart = z.object({ uploadUrl: z.string() });

/** DU1: spațiul cerut de aplicație pentru sesiunea ei. Orice altceva decât „platform” înseamnă agenția. */
export const MobileWorkspaceAsk = z.object({ workspace: z.string().max(32) });
export const MobileWorkspace = z.object({ canSwitchWorkspace: z.boolean(), workspace: z.enum(["agency", "platform"]) });
