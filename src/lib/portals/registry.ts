/**
 * Registry generic de portaluri imobiliare.
 *
 * Fiecare portal își declară EXPLICIT modelul de integrare: cine emite
 * credențialul, în ce direcție circulă datele și ce operații suportă.
 * Nimic nu este presupus: un portal fără adaptor implementat rămâne
 * `coming_soon`, fără metode de autentificare declarate.
 *
 * Pentru un portal nou este suficient: definiție aici + adaptor + mapper.
 * Nu se modifică baza de date, UI-ul sau managementul de secrete.
 */
import type { PortalConfirmationConfig } from "./portal-confirmation";
import { CRM_URL } from "@/lib/host";
import { IMO24_KEY_FORMAT_MESSAGE, isValidImo24Key } from "./imo24/key";
import { ZONATA_KEY_FORMAT_MESSAGE, isValidZonataKey } from "./zonata/key";
import { IMOPEDIA_AGENCY_ID_MESSAGE, parseImopediaAgencyId } from "./imopedia/config";
import { oferaProviderId } from "./ofera/config";
import { feedDefinitions } from "../feed-registry";

export type PortalId = string;


/** Disponibilitatea integrării în Habitoo (nu starea conexiunii agenției). */
export type PortalAvailability = "available" | "coming_soon" | "disabled";

/** Direcția fluxului de date. */
export type PortalDirection = "habitoo_to_portal" | "portal_to_habitoo" | "bidirectional";

/** Modele de autentificare posibile. Portalul declară doar ce suportă real. */
export type PortalAuthenticationMode =
  | "portal_api_key"
  | "habitoo_api_key"
  | "oauth"
  | "basic_auth"
  | "username_password"
  | "query_parameter"
  | "none";

/** Operații pe care le poate expune un portal. */
export type PortalCapability =
  | "test_connection"
  | "publish_listing"
  | "update_listing"
  | "withdraw_listing"
  | "sync"
  | "feed_pull"
  | "webhook_send"
  | "webhook_receive"
  | "fetch_listings"
  | "fetch_agents"
  | "publish_bulk"
  | "manage_media";

export type PortalConfigField = {
  key: string;
  label: string;
  help?: string;
  placeholder?: string;
  /** Valoare secretă: se trimite doar server-side, nu se afișează niciodată. */
  secret?: boolean;
  optional?: boolean;
  /** Validare suplimentară de format, aplicată în UI și server-side. */
  validate?: "email" | "imo24_key" | "zonata_key" | "positive_int";
  /** Unde se persistă: identificatorul contului, credențialul criptat sau setările. */
  target: "external_account_id" | "credentials" | "settings" | "webhook_secret";
};

/**
 * Cum își activează agenția portalul: singură (`self_service`, din AP1 și portalurile adăugate din SuperAdmin care nu
 * cer nimic), prin contul ei (OAuth), cu cerere sau cheie (`approval`) sau, din PI2, cu confirmarea
 * portalului (`portal_confirmation`: cerere cu acord, apoi aprobarea SuperAdmin).
 */
export type PortalActivationMode = "self_service" | "oauth" | "approval" | "portal_confirmation";

export type PortalDefinition = {
  dynamic_feed?: boolean;
  /** Portaluri din SuperAdmin: feed, api (Partner API) sau both. */
  integration_mode?: string;
  /** Descriere publică proprie, scrisă de SuperAdmin. */
  public_description?: string | null;
  /** IN2: ce a trimis înapoi un portal din „Portaluri API” (stare, link); lipsă = necunoscut, deci nepromis public. */
  feedback?: { status: boolean; link: boolean };
  show_public?: boolean;
  /** PI2: setările activării cu confirmarea portalului (numai la `activation: "portal_confirmation"`). */
  confirmation?: PortalConfirmationConfig;
  logo_url?: string;
  id: PortalId;
  /** Implicit `approval` pentru orice portal care nu declară altceva. */
  activation?: PortalActivationMode;
  display_name: string;
  description: string;
  /** Token text scurt folosit ca logo în UI (fără asset extern). */
  logo: string;
  status: PortalAvailability;
  directions: PortalDirection[];
  authentication: PortalAuthenticationMode[];
  capabilities: PortalCapability[];
  /** Mesajele clienților sunt preluate efectiv ca lead-uri în CRM. Metadată publică, nu operație de publicare. */
  receives_leads?: boolean;
  /** Retrait réel via disparition du flux; présentation uniquement. */
  withdraws_via_feed?: boolean;
  configuration_schema: { fields: PortalConfigField[] };
  website?: string;
  docs?: string;
  /**
   * Portal de tip „pull”: șablonul căii publice a feedului, cu `{key}` în locul
   * cheii agenției. Șablon (nu funcție) ca definiția să rămână serializabilă
   * către UI. Orice portal nou de acest tip primește automat linkul complet la
   * generarea cheii, fără cod de UI nou.
   */
  public_feed_path_template?: string;
  /** Limitări reale, afișate în UI ca să nu promitem funcții inexistente. */
  notes?: string;
  /**
   * Portalul are o singură opțiune de promovare, un flag trimis odată cu
   * anunțul (ex. Romimo `ad.promoted`). Afișează bifa „Promovat” în Publicare.
   */
  supports_promoted_flag?: boolean;
  /**
   * Apare în Publicare, dar bifa rămâne indisponibilă („În curând”) până la
   * implementarea publicării (ex. ZonaTa, pasul 1).
   */
  publish_coming_soon?: boolean;
};


export const PORTAL_DIRECTION_LABEL: Record<PortalDirection, string> = {
  habitoo_to_portal: "Habitoo → portal",
  portal_to_habitoo: "Portal → Habitoo",
  bidirectional: "Habitoo ↔ portal",
};

export const PORTAL_AUTH_LABEL: Record<PortalAuthenticationMode, string> = {
  portal_api_key: "Cheie API emisă de portal",
  habitoo_api_key: "Cheie API emisă de Habitoo",
  oauth: "OAuth",
  basic_auth: "Autentificare Basic",
  username_password: "Utilizator și parolă",
  query_parameter: "Cheie în parametru de URL",
  none: "Fără autentificare",
};

export const PORTAL_CAPABILITY_LABEL: Record<PortalCapability, string> = {
  test_connection: "Test conexiune",
  publish_listing: "Publicare anunț",
  update_listing: "Actualizare anunț",
  withdraw_listing: "Retragere anunț",
  sync: "Sincronizare",
  feed_pull: "Portalul citește feedul Habitoo",
  webhook_send: "Notificare către portal",
  webhook_receive: "Notificare de la portal",
  fetch_listings: "Import anunțuri",
  fetch_agents: "Import agenți",
  publish_bulk: "Publicare în masă",
  manage_media: "Încărcare și gestionare poze",
};

export const PORTAL_AVAILABILITY_LABEL: Record<PortalAvailability, string> = {
  available: "Disponibil",
  coming_soon: "În curând",
  disabled: "Indisponibil",
};

export const STATIC_PORTALS: PortalDefinition[] = [
  {
    id: "clickimob",
    activation: "self_service",
    display_name: "ClickImob",
    description:
      "ClickImob citește ofertele agenției din feedul Habitoo, prin indexul ClickImob. Agenția intră automat în index după activarea portalului.",
    logo: "CI",
    status: "available",
    // Doar feed: ClickImob preia agențiile din indexul Habitoo (CLICKIMOB_INDEX_KEY).
    directions: ["habitoo_to_portal"],
    // Fără conexiune pe agenție: fără ID agenție, token webhook sau chei Habitoo.
    authentication: ["none"],
    capabilities: ["publish_listing", "update_listing", "withdraw_listing", "feed_pull"],
    configuration_schema: { fields: [] },
    website: "https://www.clickimob.ro",
    docs: "https://www.clickimob.ro",
    notes:
      "Integrare exclusiv prin feed: ClickImob preia modificările din feedul Habitoo în cel mult 15 minute. Nu se emit chei pe agenție și nu se salvează date de conexiune pe agenție.",
  },
  {
    id: "imobli",
    activation: "self_service",
    display_name: "Imobli.ro",
    description: "Imobli citește ofertele agenției din indexul Habitoo și feedul JSON al agenției.",
    logo: "IM",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["none"],
    capabilities: ["publish_listing", "update_listing", "withdraw_listing", "feed_pull"],
    configuration_schema: { fields: [] },
    website: "https://imobli.ro",
    notes: "Integrare exclusiv prin feed: Imobli citește indexul Habitoo și feedul JSON al fiecărei agenții. Fără chei pe agenție.",
  },
  {
    id: "imobiliaremilitari",
    activation: "self_service",
    display_name: "Imobiliare Militari",
    description: "Imobiliare Militari citește ofertele agenției din indexul Habitoo și feedul JSON al agenției.",
    logo: "IM",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["none"],
    capabilities: ["publish_listing", "update_listing", "withdraw_listing", "feed_pull"],
    configuration_schema: { fields: [] },
    website: "https://imobiliaremilitari.ro",
    notes: "Integrare exclusiv prin feed: Imobiliare Militari citește indexul Habitoo și feedul JSON al fiecărei agenții. Fără chei pe agenție. Retragerea se face prin dispariția ofertei din feed.",
  },
  {
    id: "locuit",
    activation: "self_service",
    display_name: "Locuit.ro",
    description: "Locuit.ro citește ofertele agenției din indexul Habitoo și feedul JSON al agenției.",
    logo: "LO",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["none"],
    capabilities: ["publish_listing", "update_listing", "withdraw_listing", "feed_pull"],
    configuration_schema: { fields: [] },
    website: "https://locuit.ro",
    notes: "Integrare exclusiv prin feed: Locuit.ro citește indexul Habitoo și feedul JSON al fiecărei agenții. Fără chei pe agenție.",
  },
  {
    id: "bazaruldecase",
    activation: "self_service",
    display_name: "BazarulDeCase.ro",
    description: "BazarulDeCase.ro preia ofertele agenției din indexul Habitoo, prin feed JSON sau XML Kyero v3.",
    logo: "BC",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["none"],
    capabilities: ["publish_listing", "update_listing", "withdraw_listing", "feed_pull"],
    withdraws_via_feed: true,
    configuration_schema: { fields: [] },
    website: "https://bazaruldecase.ro",
    notes: "Import prin feed (JSON /sites/v1 sau XML Kyero v3 pentru pluginul Houzez Property Feed). Fără chei pe agenție: agenția intră în index la activarea portalului. Retragerea se face prin dispariția ofertei din feed. Importul BazarulDeCase.ro rulează pe cron (de obicei zilnic), deci modificările apar la următoarea preluare.",
  },
  {
    id: "imobiliareplus",
    activation: "self_service",
    display_name: "Imobiliare+",
    description: "Imobiliare+ citește ofertele agenției din indexul Habitoo și feedul JSON al agenției.",
    logo: "I+",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["none"],
    capabilities: ["publish_listing", "update_listing", "withdraw_listing", "feed_pull"],
    configuration_schema: { fields: [] },
    website: "https://www.imobiliareplus.ro",
    notes: "Integrare exclusiv prin feed: Imobiliare+ citește indexul Habitoo și feedul JSON al fiecărei agenții. Fără chei pe agenție.",
  },
  {
    id: "imove",
    withdraws_via_feed: true,
    display_name: "iMove.ro",
    description:
      "iMove citește periodic feedul JSON Habitoo și importă automat ofertele selectate. Retragerea se face prin dispariția ofertei din feed.",
    logo: "iM",
    status: "available",
    // Un singur sens: Habitoo expune feedul, iMove îl consumă.
    directions: ["habitoo_to_portal"],
    // Cheia API este emisă de iMove pentru contul agenției; Habitoo doar o
    // stochează și o acceptă la citirea feedului (inclusiv în URL).
    authentication: ["portal_api_key", "query_parameter"],
    capabilities: ["test_connection", "feed_pull"],
    configuration_schema: {
      fields: [
        {
          key: "api_key",
          label: "Cheie API iMove",
          help: "Cheia primită din contul tău iMove.ro. Se salvează criptat și este folosită de iMove pentru a citi feedul.",
          secret: true,
          target: "credentials",
        },
      ],
    },
    website: "https://imove.ro",
    docs: "https://imove.ro/docs/feeds",
    notes:
      "iMove nu documentează un API de creare/editare/ștergere anunț pentru CRM-uri. Publicarea se face exclusiv prin feedul Habitoo: selectezi oferta, iMove o importă la următoarea sincronizare; dacă o deselectezi, dispare din feed și iMove o arhivează. Cheia API o emite iMove, nu Habitoo.",
  },
  {
    id: "properstar",
    withdraws_via_feed: true,
    receives_leads: true,
    activation: "self_service",
    display_name: "Properstar",
    description:
      "Properstar citește periodic feedul XML Habitoo al agenției și importă ofertele selectate. Retragerea se anunță în feed (Status=Deleted) și apoi oferta dispare.",
    logo: "PS",
    status: "available",
    // Un singur sens: Habitoo expune feedul XML, Properstar îl consumă.
    directions: ["habitoo_to_portal"],
    // Fără chei pe agenție: agenția intră în feed doar prin activarea portalului,
    // iar feedul se distribuie numai prin indexul protejat (PROPERSTAR_INDEX_KEY).
    authentication: ["none"],
    capabilities: ["feed_pull"],
    configuration_schema: { fields: [] },

    website: "https://www.properstar.com",
    notes:
      "Properstar nu expune un API de creare/editare anunț: integrarea este exclusiv prin feed XML. Selectarea unei oferte înseamnă „inclusă în feedul Properstar” și consumă un loc de publicare. Agenția intră automat în feed după activarea portalului; nu se emit chei pe agenție.",
  },

  // Portalurile de mai jos NU au încă integrare implementată. Nu declarăm
  // metode de autentificare sau capabilități pe care nu le-am verificat.

  {
    id: "lacheie",
    activation: "self_service",
    display_name: "La Cheie",
    description:
      "La Cheie expune un API REST production-only pentru furnizori CRM: Habitoo se autentifică cu o singură cheie de furnizor păstrată pe server, iar fiecare agenție este identificată prin external_id după activarea conexiunii.",
    logo: "LC",
    status: "available",
    directions: ["habitoo_to_portal"],
    // Cheia este a FURNIZORULUI CRM (lc_crm_…), stocată în secretele de server.
    // Agențiile nu primesc și nu introduc nicio cheie La Cheie.
    authentication: ["portal_api_key"],
    capabilities: [
      "test_connection",
      "publish_listing",
      "update_listing",
      "withdraw_listing",
      "sync",
    ],
    configuration_schema: {
      // Nimic de completat de agenție: activarea se cere din Habitoo, iar
      // înregistrarea se face server-side prin PUT /agencies/{external_id}.
      fields: [],
    },
    notes:
      "Integrarea este strict production-only, la endpointul documentat https://api.lacheie.ro/api/partners/v1: fără import de lead-uri, fără import în masă, fără pull periodic și fără webhook-uri. Autentificarea folosește o singură cheie de furnizor CRM (lc_crm_…) din secretele de server; agenția se înregistrează prin PUT /agencies/{external_id} cu datele reale ale agenției (name, email, phone, address) și X-Source-Version propriu, independent de versiunile ofertelor. După status active, /account și /properties trimit suplimentar X-Agency-External-ID, iar /options, /counties și /cities folosesc doar cheia de furnizor. Reactivarea cere o versiune de agenție mai mare, urmată de retrimiterea ofertelor complete cu versiuni mai mari; suspendarea administrativă nu poate fi ocolită din CRM. Scrierile folosesc /properties și trimit starea COMPLETĂ a ofertei (nu există PATCH) cu antetul X-Source-Version, o versiune separată per external_id, păstrată ca text pentru a nu pierde precizia. Retry-ul pentru timeout, 5xx sau 429 reia exact aceeași versiune și aceleași date; un conflict 409 nu incrementează orb, ci reconciliază versiunea acceptată de portal. Tipul de proprietate, județul și localitatea se trimit ca id-uri din catalogul portalului (/options, /counties, /cities). Maximum 30 imagini publice HTTP(S), deduplicate; câmpurile refuzate de portal (agency, agency_id, user_id, promoted_until, listing_type, location, phone la nivel principal) nu sunt trimise niciodată — telefonul stă în agent.phone, camerele în number_of_rooms.",
  },

  {
    id: "imospot",
    display_name: "Imospot.ro",
    description:
      "Imospot expune un API REST clasic: Habitoo trimite direct anunțul (creare, actualizare, retragere) cu cheia API a agenției.",
    logo: "IS",
    status: "available",
    directions: ["habitoo_to_portal"],
    // Cheia este EMISĂ DE IMOSPOT pentru contul agenției; Habitoo doar o salvează.
    authentication: ["portal_api_key"],
    capabilities: [
      "test_connection",
      "publish_listing",
      "update_listing",
      "withdraw_listing",
      "sync",
    ],
    configuration_schema: {
      fields: [
        {
          key: "api_key",
          label: "Cheie API Imospot",
          help: "Cheia primită din contul tău Imospot.ro (ex. sk_agentie_…). Se salvează criptat și se trimite ca Bearer token.",
          placeholder: "sk_agentie_…",
          secret: true,
          target: "credentials",
        },
      ],
    },
    website: "https://www.imospot.ro",
    docs: "https://www.imospot.ro/api/v1",
    notes:
      "Publicarea este PUSH direct, idempotentă după external_id (derivat din identificatorul intern al ofertei). Retragerea arhivează anunțul la Imospot, nu îl șterge definitiv, iar o nouă publicare îl readuce live. Cerințe obligatorii verificate înainte de trimitere: titlu de minimum 8 caractere, descriere de minimum 60 caractere, preț întreg pozitiv, telefon de contact, județ și localitate, minimum o imagine publicabilă. O proprietate cu ambele tranzacții active generează două anunțuri separate (vânzare și închiriere). Promovările plătite nu sunt trimise din Habitoo.",
  },
  {
    id: "mvaimobiliare",
    display_name: "mvaimobiliare.ro",
    description: "Cheia API a agenției este emisă de mvaimobiliare.ro și introdusă de echipa Habitoo după solicitarea activării.",
    logo: "MVA",
    logo_url: "/api/public/feed/mvaimobiliare/logo",
    status: "available",
    activation: "approval",
    directions: ["habitoo_to_portal"],
    authentication: ["portal_api_key"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing"],
    receives_leads: true,
    configuration_schema: { fields: [{ key: "api_key", label: "Cheie API mvaimobiliare.ro", secret: true, target: "credentials" }] },
    website: "https://www.mvaimobiliare.ro",
    notes: "API mvaimobiliare.ro: https://www.mvaimobiliare.ro/api/public/habitoo/v1, Bearer cu cheia agenției.",
  },
  {
    id: "imo24",
    display_name: "imo24.ro",
    description:
      "imo24.ro expune un API REST de publicare: Habitoo se conectează direct cu cheia de agenție generată în panoul imo24.ro și publică, actualizează și retrage anunțurile, cu poze și agentul responsabil.",
    logo: "imo24",
    status: "available",
    directions: ["habitoo_to_portal"],
    // Cheia (i24_<8 hex>_<40 hex>) este GENERATĂ DE AGENȚIE în panoul imo24.ro.
    authentication: ["portal_api_key"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing"],
    configuration_schema: {
      fields: [
        {
          key: "api_key",
          label: "Cheie API imo24.ro",
          help: "Cheia de agenție generată în panoul imo24.ro (format i24_<8 hex>_<40 hex>). Se afișează o singură dată la generare; o salvăm criptat și o trimitem ca Bearer token. Pentru publicare are nevoie de scopul „scriere”.",
          placeholder: "i24_xxxxxxxx_…",
          secret: true,
          validate: "imo24_key",
          target: "credentials",
        },
      ],
    },
    website: "https://imo24.ro",
    docs: "https://imo24.ro/api/v1",
    notes:
      "API imo24 v1.0.1, doar HTTPS pe https://imo24.ro/api/v1. Testul conexiunii folosește GET /me. Publicarea: PUT /anunturi/by-external/{external_id}, câte un anunț pe tranzacție; retragerea: DELETE pe același cod. Poze JPEG/WebP (max. 30); imaginile amânate se retrimit automat de cel mult 3 ori. Limita este 600 de cereri pe oră pe cheie; un răspuns 401 nu se reîncearcă. Creditele și promovarea nu se folosesc.",
  },
  {
    id: "vrexa",
    receives_leads: true,
    activation: "approval",
    display_name: "Vrexa.ro",
    description: "Integrare directă cu Vrexa.ro prin datele de acces generate de agenție în contul Vrexa. Publici, actualizezi și retragi anunțurile din Habitoo.",
    logo: "vrexa",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["portal_api_key"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing"],
    configuration_schema: {
      fields: [
        { key: "client_id", label: "Client ID Vrexa", help: "Generat de administratorul agenției în Vrexa: Configurare agenție → Integrare API.", target: "external_account_id" },
        { key: "client_secret", label: "Client secret Vrexa", help: "Afișat o singură dată în Vrexa la generare. Îl salvăm criptat și nu îl afișăm niciodată.", secret: true, target: "credentials" },
      ],
    },
    website: "https://vrexa.ro",
    notes: "Vrexa Partner API v1: token OAuth client_credentials (POST /oauth/token, 30 min), apoi Bearer. Mediul din VREXA_ENV (implicit test → https://test.vrexa.ro; production → VREXA_PRODUCTION_URL), salvat pe conexiune. Testul: GET /partner/v1/listings?pageSize=1. Publicare: PUT/DELETE /partner/v1/listings/{externalId} per tranzacție (-V/-I), stare citită cu GET.",
  },
  {
    id: "homezz",
    receives_leads: true,
    activation: "approval",
    display_name: "HomeZZ.ro + Lajumate.ro",
    description:
      "Integrare directă cu HomeZZ.ro (anunțurile apar și pe Lajumate.ro), cu cheia API emisă de HomeZZ pentru agenție. Publici, actualizezi și retragi anunțurile din Habitoo.",
    logo: "homezz",
    status: "available",
    directions: ["habitoo_to_portal"],
    // Cheia o EMITE HOMEZZ; o introduce doar SuperAdminul, salvată criptat.
    authentication: ["portal_api_key"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing"],
    configuration_schema: {
      fields: [
        {
          key: "api_key",
          label: "Cheie API HomeZZ.ro",
          help: "Cheia de agenție primită de la HomeZZ.ro. O salvăm criptat și nu o afișăm niciodată.",
          secret: true,
          target: "credentials",
        },
      ],
    },
    website: "https://homezz.ro",
    notes:
      "API HomeZZ xmlimport: POST https://homezz.ro/xmlimport/{acțiune}, corp form-urlencoded, prin releul cu IP fix. Testul conexiunii folosește details-agency. Publicarea: insert/update per tranzacție (ad-info înainte de insert), retragere cu delete, reactivare cu activate, mutare între agenți cu move-ad. Mesajele clienților (notificarea 503) devin lead-uri, iar agentul răspunde din Habitoo (send-message). Statisticile anunțului vin din get-stats. Fără promovări.",
  },
  {
    id: "zonata",
    display_name: "ZonaTa.ro",
    description:
      "ZonaTa.ro expune un API REST de publicare: Habitoo se conectează cu cheia de agenție creată în contul ZonaTa (Contul meu → API). Publici, actualizezi și retragi anunțurile din Habitoo, cu statusul real de pe ZonaTa.",
    logo: "ZT",
    status: "available",
    directions: ["habitoo_to_portal"],
    // Cheia (zt_live_… / zt_test_…) este CREATĂ DE AGENȚIE în contul ZonaTa.
    authentication: ["portal_api_key"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing", "sync"],
    configuration_schema: {
      fields: [
        {
          key: "api_key",
          label: "Cheie API ZonaTa",
          help: "Cheia creată de agenție în contul ZonaTa (Contul meu → API). zt_live_… = producție (cere pachetul Enterprise ZonaTa), zt_test_… = mod test (validează tot, nu salvează nimic). O salvăm criptat și o trimitem ca Bearer token.",
          placeholder: "zt_live_… sau zt_test_…",
          secret: true,
          validate: "zonata_key",
          target: "credentials",
        },
      ],
    },
    website: "https://zonata.ro",
    docs: "https://zonata.ro/api",
    notes:
      "API ZonaTa v1 pe https://zonata.ro/api/v1, JSON UTF-8. Testul conexiunii folosește GET /me (cont, pachet, modul cheii, limite). Limita portalului este 300 de cereri la 10 minute pe cheie; Habitoo rămâne sub ea, iar la 429 face o pauză și o singură reîncercare. Publicarea: POST /listings, idempotent după external_id (câte un anunț pe tranzacție, -v / -i); republicarea după retragere: PATCH status active, apoi POST; retragerea: DELETE fără permanent. Statusul: GET /listings/ext:{external_id}, cel mult o dată pe minut pe anunț. Cheia live cere pachetul Enterprise al agenției (650 lei / 30 de zile, plătit de agenție); Habitoo nu cumpără pachete sau promovări. Cheia zt_test_ doar validează.",
  },
  {
    id: "homedirect",
    display_name: "HomeDirect.ro",
    description:
      "HomeDirect.ro expune un API CRM: Habitoo se conectează cu o singură cheie CRM păstrată pe server, iar agenția și agentul sunt identificați prin ID-urile Habitoo.",
    logo: "HD",
    status: "available",
    // AP1: nimic de introdus pentru agenție (cheia este a Habitoo, pe server): administratorul activează singur.
    activation: "self_service",
    directions: ["habitoo_to_portal"],
    // Cheia este a FURNIZORULUI CRM (HOMEDIRECT_CRM_API_KEY), în secretele de server.
    authentication: ["portal_api_key"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing", "sync"],
    configuration_schema: { fields: [] },
    website: "https://www.homedirect.ro",
    docs: "https://www.homedirect.ro/api/docs/",
    notes:
      "Integrare prin cheia CRM Habitoo (una pentru toate agențiile). La primul anunț, HomeDirect creează automat contul agenției și al agentului și le trimite email de activare. Dacă agenția are deja cont HomeDirect pe același email, legarea e refuzată de HomeDirect. Un anunț per tranzacție (-v / -i), idempotent pe externalIds.post. Retragerea = status inactive (reversibil); vândut → sold, închiriat → rented; ștergerea definitivă (DELETE) doar la ștergerea proprietății în Habitoo. Prețurile în lei se convertesc în EUR la cursul BNR al zilei.",
  },
  {
    id: "vumsi",
    display_name: "Vumsi.com",
    description: "Vumsi.com expune API-ul Orion pentru parteneri: Habitoo se conectează cu o singură cheie de partener păstrată pe server.",
    logo: "VU",
    status: "available",
    // AP1: nimic de introdus pentru agenție (cheia este a Habitoo, pe server): administratorul activează singur.
    activation: "self_service",
    directions: ["habitoo_to_portal"],
    // Cheia de partener Habitoo (VUMSI_API_KEY), în secretele de server, header X-Api-Key.
    authentication: ["portal_api_key"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing", "sync"],
    configuration_schema: { fields: [] },
    website: "https://vumsi.com",
    docs: "https://vumsi.com/dezvoltatori/docs/",
    notes:
      "API Orion pe https://vumsi.com/api/orion, cheie de partener Habitoo (una pentru toate agențiile), activat de administratorul agenției. Habitoo rămâne sub 2 cereri/secundă; la 429 o pauză și o singură reîncercare. Fără promovări plătite și fără preluarea mesajelor ca lead-uri. Un anunț per tranzacție (HBT-{id}-V / -I), găsit după external_id (PATCH sau POST, fără dubluri), poze multipart (max. 20), apoi publish. Contul trial trimite anunțurile în moderarea Vumsi. Retragerea = unpublish (reversibil); DELETE doar la ștergerea definitivă. Statusul real se citește cel mult o dată pe minut.",
  },
  {
    id: "ofera",
    display_name: "Ofera.ro",
    description: "Publicarea ofertelor agenției la Ofera prin contul partener Habitoo, cu activare după creare.",
    logo: "OF",
    status: "available",
    activation: "approval",
    directions: ["habitoo_to_portal"],
    authentication: ["username_password"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing"],
    supports_promoted_flag: true,
    configuration_schema: { fields: [{ key: "id_furnizor", label: "ID furnizor Ofera", help: "ID-ul agenției la Ofera, sub contul de partener Habitoo (primit de la Ofera).", validate: "positive_int", target: "settings" }] },
    website: "https://www.ofera.ro",
    docs: "https://www.ofera.ro/documentatie-api/v2.1",
    notes: "API v2.1 pentru parteneri: un cont Habitoo și ID furnizor per agenție. Un anunț per tranzacție, activare după creare. Retragerea dezactivează; ștergerea definitivă numai la ștergerea definitivă a proprietății. Fără reîncercare automată la timeout sau reînnoire automată. Prețul este în moneda din setările Ofera. Starea reală este în corpul răspunsului.",
  },
  {
    id: "homepitch",
    withdraws_via_feed: true,
    display_name: "HomePitch.ro",
    description:
      "HomePitch citește feedul dedicat Habitoo cu o cheie emisă de noi și, opțional, primește o notificare de import instant la bifarea unei oferte.",
    logo: "HP",
    status: "available",
    directions: ["habitoo_to_portal"],
    // Cheia este EMISĂ DE HABITOO (ca la ClickImob) și se introduce în HomePitch.
    authentication: ["habitoo_api_key"],
    capabilities: ["test_connection", "feed_pull", "publish_listing", "update_listing", "sync"],
    configuration_schema: {
      fields: [
        {
          key: "habitoo_api_key",
          label: "Cheia Habitoo folosită pentru import instant (opțional)",
          help: "Copiază aici cheia API emisă mai jos pentru HomePitch. Este necesară doar pentru importul instant la bifarea unei oferte; citirea feedului funcționează fără ea.",
          secret: true,
          optional: true,
          target: "credentials",
        },
      ],
    },
    website: "https://homepitch.ro",
    docs: "https://homepitch.ro/setari-crm",
    notes:
      "Model PULL: HomePitch citește endpointurile Habitoo /api/public/homepitch/v1/* cu cheia emisă de noi (agency-wide, acoperă toți agenții agenției). Agentul o introduce în HomePitch la /setari-crm. O ofertă intră în feed doar dacă are coordonate (lat/lng), agent asignat cu email valid, titlu, descriere, preț în EUR și tip de proprietate mapabil — ofertele în altă monedă nu sunt trimise. O proprietate cu ambele tranzacții active se expune o singură dată, ca vânzare, cu mențiunea închirierii în descriere. Retragerea se face prin dispariția din feed. Importul instant (push) necesită cheia publică HomePitch salvată ca HOMEPITCH_PUBLIC_ANON_KEY.",
  },
  {
    id: "imobiliare_ro",
    display_name: "Imobiliare.ro",
    description:
      "Publicare anunțuri prin API-ul v3 Imobiliare.ro. Agenția își conectează contul o singură dată (utilizator + parolă); ulterior folosim doar tokenul, reînnoit automat.",
    logo: "IR",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["portal_api_key"],
    capabilities: [
      "test_connection",
      "publish_listing",
      "update_listing",
      "withdraw_listing",
      "sync",
      "fetch_agents",
    ],
    configuration_schema: {
      fields: [
        {
          key: "external_account_id",
          label: "Utilizator Imobiliare.ro",
          help: "Utilizatorul și parola de API primite de la Imobiliare.ro pentru integrarea cu un CRM (nu datele de logare de pe site).",
          target: "external_account_id",
        },
        {
          key: "password",
          label: "Parola contului Imobiliare.ro",
          help: "Folosită o singură dată, la conectare. Ulterior păstrăm doar tokenul, criptat.",
          secret: true,
          target: "credentials",
        },
      ],
    },
    website: "https://www.imobiliare.ro",
    notes:
      "Publicarea are doi pași la portal (creare draft + promovare online), tratați ca o singură acțiune „Publică”: dacă promovarea eșuează, operațiunea nu este raportată ca succes. Galeria completă se trimite codificată într-un singur payload, cu watermark-ul agenției dacă este activ și comprimare JPEG când este necesară; numărul pozelor se verifică prin citire de la portal. Agenții se sincronizează automat la prima publicare. Locațiile vin din nomenclatorul importat în Superadmin (este obligatorie o zonă de nivel 3); fără nomenclator, publicarea este blocată explicit. Retragerea trece anunțul în draft (reversibil), ștergerea definitivă se face doar la ștergerea proprietății. Nu implementăm promovări plătite, documente sau open house.",
  },
  {
    id: "storia",
    receives_leads: true,
    activation: "oauth",
    display_name: "Storia.ro",
    description:
      "Storia (OLX Group RE API): Habitoo folosește un singur set de credențiale de aplicație, iar fiecare agenție își autorizează propriul cont Storia prin OAuth2.",
    logo: "ST",
    status: "available",
    directions: ["habitoo_to_portal"],
    // Nu există „cheie API a agenției”: accesul vine din autorizarea OAuth2 a
    // contului Storia al agenției, cu token reîmprospătat automat.
    authentication: ["oauth"],
    // Conexiune OAuth2 + publicare/actualizare/retragere anunțuri. Preluarea
    // mesajelor ca lead-uri și promovările plătite nu sunt implementate.
    capabilities: [
      "test_connection",
      "publish_listing",
      "update_listing",
      "withdraw_listing",
      "webhook_receive",
    ],
    configuration_schema: { fields: [] },
    website: "https://www.storia.ro",
    docs: "https://developer.olxgroup.com/docs/overview",
    notes:
      "Autorizare OAuth2 per agenție: butonul „Conectează contul Storia” duce agenția la https://www.storia.ro/ro/crm/authorization/, iar retururul este procesat pe /api/public/portal/v1/storia/oauth/callback. Codul de autorizare este valabil 60 de secunde, iar tokenul de acces ~1 oră și se reîmprospătează automat. Publicarea este asincronă: cererea este acceptată imediat, iar statusul real al anunțului („în validare”, „publicat”, „respins de moderare”) vine din API sau prin notificare. Doar categoriile rezidențiale și comerciale documentate în taxonomia Storia sunt mapate; dotările fără URN confirmat nu se trimit. Preluarea mesajelor ca lead-uri, promovările plătite (VAS) și Primary Market nu sunt implementate.",
  },

  {
    id: "zup",
    activation: "oauth",
    display_name: "ZUP.ro",
    description: "Publică și actualizează anunțurile agenției în contul ZUP conectat; retragerea dezactivează anunțul.",
    logo: "ZUP",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["oauth"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing", "sync"],
    configuration_schema: { fields: [] },
    website: "https://zup.ro",
    docs: "https://zup.ro/docs-api",
    notes: "OAuth2 per agenție, un anunț per tranzacție, categorii finale din nomenclator. Retragerea dezactivează; republicarea activează apoi actualizează. Fără ștergere definitivă, cumpărări, promovare sau câmp type. Timeoutul la creare se verifică în lista contului după titlu, preț și dată, fără retry orb. photos_urls la PUT și ID-urile fotografiilor nu sunt documentate: comportamentul real nu este încă verificat; imaginile neschimbate sunt omise, iar adăugarea/ștergerea se blochează fără corespondențe URL–ID confirmate. Status citit cel mult o dată/minut/anunț, limită 2 cereri/secundă/cont.",
  },

  {
    id: "housera",
    activation: "oauth",
    display_name: "Housera.ro",
    description: "Publică, actualizează și retrage anunțurile agenției în contul Housera conectat prin «Conectează cu Housera». Anunțurile noi trec prin moderarea Housera.",
    logo: "HS",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["oauth"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing", "manage_media"],
    receives_leads: true,
    configuration_schema: { fields: [] },
    website: "https://housera.ro",
    docs: "https://api.housera.ro",
    notes: "OAuth cu PKCE per agenție, cheie valabilă 1 an. Un anunț per tranzacție (<id>-sale / <id>-rent), upsert după referință. Poze prin URL (max. 100). Retragerea pune pe pauză anunțurile active și șterge din moderare pe cele în așteptare; vândut / închiriat → marcat vândut. Riscul de inundații, obligatoriu la case, terenuri și hale, lipsește în Habitoo, deci acestea sunt blocate. Lead-urile și webhook-ul nu sunt încă implementate.",
  },

  {
    id: "olx_direct",
    activation: "oauth",
    display_name: "OLX.ro (cont prepaid)",
    description:
      "Pentru agențiile care publică din propriul pachet OLX, cu contul OLX conectat.",
    logo: "OX",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["oauth"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing"],
    configuration_schema: { fields: [] },
    website: "https://www.olx.ro",
    docs: "https://www.olx.ro/api/partner",
    notes:
      "OAuth OLX Partner API 2.0, callback /api/public/portal/v1/olx/oauth/callback. Publicare POST /adverts, starea reală din GET /adverts/{id}. Habitoo nu cumpără pachete sau promovări.",
  },
  {
    id: "olx",
    display_name: "OLX",
    description: "Integrare de publicare anunțuri. Necesită acord și documentație de la portal.",
    logo: "OX",
    status: "coming_soon",
    directions: [],
    authentication: [],
    capabilities: [],
    configuration_schema: { fields: [] },
    website: "https://www.olx.ro",
  },
  {
    id: "publi24",
    display_name: "Publi24",
    description: "Integrare de publicare anunțuri. Necesită acord și documentație de la portal.",
    logo: "P24",
    status: "coming_soon",
    directions: [],
    authentication: [],
    capabilities: [],
    configuration_schema: { fields: [] },
    website: "https://www.publi24.ro",
  },
  {
    id: "romimo",
    display_name: "Romimo.ro",
    description:
      "Habitoo trimite direct anunțul (publicare, actualizare, retragere) cu ApiKey-ul agenției. Anunțurile publicate apar pe Romimo.ro și Publi24.ro.",
    logo: "RI",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["portal_api_key"],
    capabilities: [
      "test_connection",
      "publish_listing",
      "update_listing",
      "withdraw_listing",
    ],
    configuration_schema: {
      fields: [
        {
          key: "api_key",
          label: "ApiKey Romimo",
          help: "ApiKey-ul primit de la Romimo pentru contul agenției. Se salvează criptat și nu se mai afișează.",
          secret: true,
          target: "credentials",
        },
        {
          key: "account_email",
          label: "Email cont Romimo",
          help: "Emailul contului Romimo al agenției (trimis ca user.email în API). Contul trebuie să aibă pachet Romimo activ.",
          validate: "email",
          target: "external_account_id",
        },
      ],
    },
    website: "https://www.romimo.ro",
    supports_promoted_flag: true,
  },
  {
    id: "imopedia",
    activation: "approval",
    display_name: "Imopedia.ro",
    description:
      "Integrare directă prin API-ul SOAP Imopedia.ro, cu credențialele emise de Imopedia pentru agenție. Habitoo publică, actualizează și retrage oferta.",
    logo: "IP",
    status: "available",
    directions: ["habitoo_to_portal"],
    // Credențialele (user, parolă, ID agenție) le EMITE IMOPEDIA; le introduce SuperAdminul.
    authentication: ["username_password"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing", "manage_media"],
    // Bifa „Promovat” = Gold Imopedia (GOLD=1/0 trimis explicit la fiecare salvare).
    supports_promoted_flag: true,
    configuration_schema: {
      fields: [
        { key: "username", label: "Utilizator API Imopedia", target: "external_account_id" },
        { key: "password", label: "Parolă API Imopedia", secret: true, target: "credentials" },
        {
          key: "agency_id",
          label: "ID agenție Imopedia (AGENTIA)",
          help: "ID-ul numeric al agenției, primit de la Imopedia odată cu credențialele.",
          placeholder: "ex. 123",
          validate: "positive_int",
          target: "settings",
        },
      ],
    },
    website: "https://www.imopedia.ro",
    docs: "https://docs.imopedia.ro/",
    notes:
      "API SOAP 1.1 RPC/encoded, WSDL https://www.imopedia.ro/soap.wsdl. Credențialele (user, parolă, ID agenție) se obțin de la support@imopedia.ro. Publicare/actualizare prin saveProperty (ID_LOCAL = numărul din referința proprietății, fix după prima publicare; agentul prin saveAgent), retragere prin deleteProperty. Imaginile se trimit după saveProperty ca FILE_URL (existsFile/addFile/syncFiles, deleteFile când nu mai rămâne niciuna); Imopedia nu documentează reordonarea, deci o schimbare de ordine se aplică doar imaginilor nou adăugate. „Promovat” = Gold; boost-ul se cere din cardul proprietății.",
  },
  {
    id: "primulanunt",
    display_name: "PrimulAnunț.ro",
    description:
      "Habitoo trimite direct anunțul (publicare, actualizare, retragere) cu cheia API a agenției, iar pozele se încarcă automat la anunț. Conturile de agenție neverificate trec prin moderare înainte ca anunțul să apară public.",
    logo: "PA",
    status: "available",
    directions: ["habitoo_to_portal"],
    // Cheia statică Bearer (pa_live_…) este EMISĂ DE PORTAL din contul
    // agenției, secțiunea „Integrare CRM”; nu expiră, doar poate fi revocată.
    authentication: ["portal_api_key"],
    capabilities: [
      "test_connection",
      "publish_listing",
      "update_listing",
      "withdraw_listing",
      "manage_media",
    ],
    configuration_schema: {
      fields: [
        {
          key: "api_key",
          label: "Cheie API PrimulAnunț.ro",
          help: "Cheia generată din contul tău PrimulAnunț.ro, secțiunea „Integrare CRM” (format pa_live_…). Se afișează o singură dată, se salvează criptat și poate fi revocată oricând din contul PrimulAnunț.ro.",
          placeholder: "pa_live_…",
          secret: true,
          target: "credentials",
        },
      ],
    },
    website: "https://www.primulanunt.ro",
    docs: "https://www.primulanunt.ro/api-agentii",
    notes:
      "Publicare PUSH pe POST /api/public/v1/listings, idempotentă după external_id (a doua trimitere actualizează același anunț). Actualizarea este parțială (PATCH modifică doar câmpurile trimise), iar retragerea arhivează anunțul (DELETE), nu îl șterge definitiv. Testul conexiunii folosește GET /api/public/v1/ping. Pozele se încarcă separat, multipart/form-data, maximum 20 de imagini și 10 MB fiecare, prima devine automat coperta; cu ?replace=true se înlocuiește tot setul dintr-un apel. Anunțul publicat primește de la portal linkul public complet. Conturile de agenție neverificate trec prin moderare (eventual anunțată prin webhook — nu implementat în această etapă). Promovarea plătită în timp real (boost cu credite) nu este implementată din Habitoo. Portalul nu impune o limită fixă pe cheie; pentru sincronizări mari recomandă maximum 2–3 cereri pe secundă.",
  },
  {
    id: "vdi",
    receives_leads: true,
    // Ca Imospot: cererea se aprobă automat, VDI.ro emite cheia, Superadminul o introduce.
    activation: "approval",
    display_name: "VDI.ro",
    description:
      "Habitoo trimite direct anunțul (publicare, actualizare, retragere) cu cheia API a agenției. Agentul responsabil este trimis automat înaintea anunțului.",
    logo: "VDI",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["portal_api_key"],
    capabilities: ["test_connection", "publish_listing", "update_listing", "withdraw_listing", "sync"],
    configuration_schema: {
      fields: [
        {
          key: "api_key",
          label: "Cheie API VDI.ro",
          help: "Cheia agenției, obținută de la suport@vdi.ro. Se salvează criptat.",
          secret: true,
          target: "credentials",
        },
        {
          key: "agency_id",
          label: "ID agenție VDI",
          help: "Numărul agenției la VDI.ro (`agentie_id` din webhook-ul de lead-uri).",
          optional: true,
          target: "external_account_id",
        },
        {
          key: "webhook_secret",
          label: "Secret webhook",
          help: "Secretul primit de la VDI.ro pentru semnătura lead-urilor. Se salvează criptat.",
          secret: true,
          optional: true,
          target: "webhook_secret",
        },
      ],
    },
    website: "https://vdi.ro",
    docs: "https://vdi.ro/en/documentatie-api/8o3AfHgVfwJYgEXaqETXW5jQnUGwtPCKGE5VDE75",
    notes:
      "PUSH JSON pe POST /apioferte (add/mod/del/list) și POST /api pentru agenți, cu header X-Api-Key. Agentul trebuie să aibă email. Facilitățile (optiuni) nu se trimit încă: o valoare necunoscută respinge tot anunțul. O ofertă de vânzare și închiriere se trimite ca vânzare.",
  },
];

/** Cataloage de promovare afișate lângă portaluri, fără a intra în fluxurile lor de publicare. */
export const PROMOTION_CATALOGS: PortalDefinition[] = [
  {
    id: "facebook_catalog",
    display_name: "Catalog Facebook",
    description:
      "Anunțurile selectate apar în Meta Commerce Manager și pot fi folosite în reclame.",
    logo: "FB",
    status: "available",
    directions: ["habitoo_to_portal"],
    authentication: ["query_parameter"],
    capabilities: ["feed_pull"],
    configuration_schema: { fields: [] },
    website: "https://www.facebook.com/commerce_manager",
  },
];

/** Read-through array: every existing consumer sees the same request-scoped merged registry. */
export function allPortals(): PortalDefinition[] {
  const reserved = new Set([...STATIC_PORTALS, ...PROMOTION_CATALOGS].map(p => p.id));
  return [...STATIC_PORTALS, ...feedDefinitions().filter(p => !reserved.has(p.id))];
}
export const PORTALS: PortalDefinition[] = new Proxy([] as PortalDefinition[], {
  get: (_target, property) => {
    const list = allPortals();
    const value = Reflect.get(list, property);
    return typeof value === "function" ? value.bind(list) : value;
  },
});

/**
 * Perechi de portaluri acoperite de o SINGURĂ integrare (aceeași cheie API):
 * ce se publică pe portalul principal apare automat și pe cel acoperit.
 * Se aplică doar zonelor tehnice (configurare, activare, publicare per ofertă);
 * pagina publică de prezentare rămâne cu fiecare brand afișat separat.
 */
export type PortalGroup = { primary: PortalId; covers: PortalId[]; label: string };

export const PORTAL_GROUPS: PortalGroup[] = [
  { primary: "storia", covers: ["olx"], label: "Storia.ro + OLX.ro" },
  { primary: "romimo", covers: ["publi24"], label: "Publi24.ro + Romimo.ro" },
];

const PORTAL_COVERED_BY = new Map<PortalId, PortalId>(
  PORTAL_GROUPS.flatMap((g) => g.covers.map((id) => [id, g.primary] as const)),
);

/** Portalul este acoperit de integrarea altui portal, deci nu se configurează separat. */
export function isPortalCovered(id: PortalId): boolean {
  return PORTAL_COVERED_BY.has(id);
}

/** Portalul care acoperă integrarea (sau el însuși, dacă nu face parte din pereche). */
export function portalIntegrationOwner(id: PortalId): PortalId {
  return PORTAL_COVERED_BY.get(id) ?? id;
}

export function portalGroupFor(id: PortalId): PortalGroup | null {
  return PORTAL_GROUPS.find((g) => g.primary === id) ?? null;
}

/** Numele afișat în zonele tehnice: eticheta perechii, dacă există. */
export function portalDisplayName(id: PortalId): string {
  const group = portalGroupFor(id);
  if (group) return group.label;
  return getPortalDefinition(id)?.display_name ?? id;
}

/**
 * Validarea formatelor declarate în `configuration_schema.fields` (ex. email).
 * Pură și partajată: aceeași verificare rulează în formular și la salvare, deci
 * orice portal nou care declară `validate` o primește automat.
 */
export function validatePortalConfigValues(
  portalId: PortalId,
  values: {
    externalAccountId?: string | null;
    credential?: string | null;
    endpointUrl?: string | null;
  },
): string | null {
  const definition = getPortalDefinition(portalId);
  if (!definition) return null;
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (const field of definition.configuration_schema.fields) {
    if (!field.validate) continue;
    const raw =
      field.target === "external_account_id"
        ? values.externalAccountId
        : field.target === "credentials"
          ? values.credential
          : values.endpointUrl;
    const value = (raw ?? "").trim();
    // Câmpul necompletat nu e validat aici: lipsa lui e semnalată la conectare.
    if (value.length === 0) continue;
    if (field.validate === "positive_int") {
      if ((definition.id === "ofera" ? oferaProviderId(value) : parseImopediaAgencyId(value)) === null) {
        return definition.id === "imopedia" ? IMOPEDIA_AGENCY_ID_MESSAGE : `„${field.label}" trebuie să fie un număr întreg ≥ 1.`;
      }
      continue;
    }
    if (field.validate === "zonata_key") {
      if (!isValidZonataKey(value)) return ZONATA_KEY_FORMAT_MESSAGE;
      continue;
    }
    if (field.validate === "imo24_key") {
      if (!isValidImo24Key(value)) return IMO24_KEY_FORMAT_MESSAGE;
      continue;
    }
    if (!emailPattern.test(value)) {
      return `„${field.label}" trebuie să fie o adresă de email validă.`;
    }
  }
  return null;
}

/** Portalurile ale căror logo-uri se afișează pe rând (perechea întreagă). */
export function portalLogoIds(id: PortalId): PortalId[] {
  const group = portalGroupFor(id);
  return group ? [group.primary, ...group.covers] : [id];
}

/** Portalurile care se configurează/activează: perechile apar o singură dată. */
export function configurablePortals(): PortalDefinition[] {
  return PORTALS.filter((p) => !isPortalCovered(p.id) && (!p.dynamic_feed || p.status === "available"));
}

/** Lista din Setări → Portaluri: integrările obișnuite plus cataloagele de promovare. */
export function agencySettingsPortals(): PortalDefinition[] {
  return [...configurablePortals(), ...PROMOTION_CATALOGS];
}

export function getPortalDefinition(id: string): PortalDefinition | null {
  return [...PORTALS, ...PROMOTION_CATALOGS].find((p) => p.id === id) ?? null;
}

/**
 * Linkul complet de feed pentru un portal de tip „pull”, cu cheia agenției
 * în URL. `null` pentru portalurile fără feed public. Construit exclusiv din
 * definiția portalului, ca UI-ul să nu asambleze niciodată URL-uri.
 */
export function portalPublicFeedUrl(portalId: string, agencyKey: string): string | null {
  const template = getPortalDefinition(portalId)?.public_feed_path_template;
  if (!template) return null;
  return `${CRM_URL}${template.replace("{key}", agencyKey)}`;
}


export function portalSupports(
  definition: PortalDefinition,
  capability: PortalCapability,
): boolean {
  return definition.capabilities.includes(capability);
}

/**
 * Starea conexiunii unei agenții, afișată peste tot în interfață.
 * Doar trei valori: valorile brute din DB (`ready`, `not_configured`…) nu
 * ajung în interfață; se trec prin `portalDisplayStatus`.
 */
export type PortalConnectionStatus = "connected" | "error" | "disconnected";

export const PORTAL_CONNECTION_LABEL: Record<
  PortalConnectionStatus,
  { label: string; tone: "success" | "danger" | "neutral" }
> = {
  connected: { label: "Conectat", tone: "success" },
  error: { label: "Eroare", tone: "danger" },
  disconnected: { label: "Deconectat", tone: "neutral" },
};

/**
 * Funcția comună de afișare:
 *  - Deconectat: neactivat sau fără datele obligatorii (cheie/cont);
 *  - Eroare: activat și configurat, dar ultima operație a eșuat;
 *  - Conectat: altfel.
 */
export function portalDisplayStatus(input: {
  activated: boolean;
  configured: boolean;
  lastError?: string | null;
  lastSyncStatus?: string | null;
}): PortalConnectionStatus {
  if (!input.activated || !input.configured) return "disconnected";
  if (input.lastError || input.lastSyncStatus === "error") return "error";
  return "connected";
}

/** Portalurile care citesc singure feedul Habitoo: activarea este suficientă. */
export function isFeedPullPortal(definition: PortalDefinition): boolean {
  return definition.capabilities.includes("feed_pull") &&
    !definition.configuration_schema.fields.some((f) => !f.optional);
}

/** Starea derivată din configurarea existentă (vezi `portalDisplayStatus`). */
export function derivePortalConnectionStatus(input: {
  definition: PortalDefinition;
  activated: boolean;
  externalAccountId: string | null;
  hasPortalCredential: boolean;
  lastError: string | null;
  lastSyncStatus?: string | null;
  /** Portalurile cu OAuth au tokenurile agenției salvate. */
  hasOAuthTokens?: boolean;
  /** Portal cu cheie CRM globală (ex. HomeDirect) a cărei cheie lipsește din secretele serverului. */
  serverKeyMissing?: boolean;
}): PortalConnectionStatus {
  let configured: boolean;
  if (input.serverKeyMissing) {
    configured = false;
  } else if (input.definition.authentication.includes("oauth")) {
    configured = Boolean(input.hasOAuthTokens);
  } else if (isFeedPullPortal(input.definition)) {
    configured = true;
  } else {
    configured = input.definition.configuration_schema.fields
      .filter((f) => !f.optional)
      .every((field) => {
        if (field.target === "external_account_id") return Boolean(input.externalAccountId);
        if (field.target === "credentials") return input.hasPortalCredential;
        return true;
      });
  }
  return portalDisplayStatus({
    activated: input.activated,
    configured,
    lastError: input.lastError,
    lastSyncStatus: input.lastSyncStatus,
  });
}

/**
 * Aceeași regulă pentru un rând brut `portal_connections` (fără credențiale
 * decriptate): `ready`/`connected`/`error` înseamnă configurat; portalurile
 * care citesc feedul sunt configurate prin simpla activare.
 */
export function integrationDisplayStatus(row: {
  portal: string;
  status: string | null;
  activated: boolean | null;
  lastError: string | null;
}): PortalConnectionStatus {
  const definition = getPortalDefinition(row.portal);
  const configured =
    (definition ? isFeedPullPortal(definition) : false) ||
    row.status === "ready" ||
    row.status === "connected" ||
    row.status === "error";
  return portalDisplayStatus({
    activated: row.activated === true,
    configured,
    lastError: row.lastError,
  });
}

/** Modul de activare, moștenit de la portalul principal al perechii (ex. OLX → Storia). */
export function portalActivationMode(id: string): PortalActivationMode {
  const definition = getPortalDefinition(portalIntegrationOwner(id as PortalId));
  return definition?.activation ?? "approval";
}

/** Un portal poate primi oferte doar dacă are publicare push sau citește feedul Habitoo. */
export function portalCanPublish(id: string): boolean {
  const def = getPortalDefinition(id);
  if (!def) return false;
  return def.capabilities.includes("publish_listing") || def.capabilities.includes("feed_pull");
}

export function publishUnavailableMessage(id: string): string {
  return `${portalDisplayName(id as PortalId)}: publicarea nu este încă disponibilă.`;
}
