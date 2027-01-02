// SA2 — uneltele de portaluri ale administratorului de platformă în aplicația de telefon, partea pură: ce arată fiecare
// ecran și cu ce cuvinte. Textele sunt cele ale paginilor SuperAdmin de pe site („Portaluri”, „Portaluri cu feed”,
// „Portaluri API”, „Setări portaluri”, „Jurnal portaluri”, „Importuri IMMOFLUX”). Fără importuri de server.
//
// Secrete: nimic de aici nu primește o cheie, o parolă sau un token salvat. Un câmp secret se construiește numai din
// „este setat / nu este setat”, iar o cheie apare doar ca prefix și ultimele patru caractere.
import type { z } from "zod/v4";

import type { PortalToolAct, PortalToolView, PORTAL_TOOLS } from "@/lib/api-schemas/mobile-platform-portals";
import { GOOGLE_POSTS_MODES, GOOGLE_POSTS_MODE_LABELS, type GooglePostsSetting } from "@/lib/google-business/messages";
import { isBuiltinPortal, PORTAL_DELETE_SUMMARY_LABELS, type PartnerPortalDeletionSummary } from "@/lib/partner-api/portal-delete";
import type { PortalHubItem } from "@/lib/portals.functions";
import { ACTIVATION_NOTICE_PORTALS, missingRecipientMessage, type ActivationNoticePortalId } from "@/lib/portals/activation-notice";
import { indexPickupLine } from "@/lib/portals/feed-pickup";
import { KEY_REQUEST_PORTALS, type KeyRequestPortalId } from "@/lib/portals/imospot-key-request";
import { ACTIVATION_NOTES_MAX, ACTIVATION_STEPS_MAX, readConfirmationSettings } from "@/lib/portals/portal-confirmation";
import { imobiliareLast, portalCardStatus } from "@/lib/portals/portal-grid";
import { PORTAL_AUTH_LABEL, PORTAL_CONNECTION_LABEL, PORTAL_DIRECTION_LABEL, portalDisplayName } from "@/lib/portals/registry";
import { countPhrase } from "@/lib/ro-numbers";

export type PortalTool = (typeof PORTAL_TOOLS)[number];
export type ToolView = z.infer<typeof PortalToolView>;
export type ToolAct = z.infer<typeof PortalToolAct>;
export type ToolSecret = NonNullable<ToolAct["secret"]>;
type Section = ToolView["sections"][number];
type Item = Section["items"][number];
type Row = ToolView["rows"][number];
type Form = NonNullable<ToolView["form"]>;
type Field = Form["sections"][number]["fields"][number];
type Ask = NonNullable<Item["ask"]>;
type Ref = NonNullable<Item["open"]>;
type Logo = NonNullable<ToolView["logo"]>;
export type ToolFilter = ToolView["filters"][number];

export const TOOL_PAGE = 30;
export const CONFIRM_FIRST = "Confirmă întâi acțiunea.";
export const TYPE_FIRST = "Scrie întâi identificatorul portalului, exact.";
export const TOOL_GONE = "Pagina cerută nu există.";
export const AGENCY_GONE = "Agenția nu a fost găsită.";
export const PORTAL_GONE = "Portalul nu a fost găsit.";
export const NOTHING = "—";

export const TITLES = {
  agencies: "Portaluri",
  feed: "Portaluri cu feed",
  api: "Portaluri API",
  "api-logs": "Jurnal cereri · ultimele 7 zile",
  settings: "Setări portaluri",
  logs: "Jurnal portaluri",
  immoflux: "Importuri IMMOFLUX",
} as const;

/* ------------------------------ Piese ------------------------------ */

const DAY_TIME = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Bucharest" });
export function when(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : DAY_TIME.format(date);
}
const item = (kind: string, id: string, label: string, over: Partial<Item> = {}): Item => ({ kind, id, label, detail: null, value: null, on: false, danger: false, mono: false, ask: null, refusal: null, target: null, open: null, form: null, ...over });
export const line = (label: string, value: string | null | undefined): Item => item("line", `line:${label}`, label, { value: value && value.trim() ? value : NOTHING });
export const text = (id: string, words: string, danger = false): Item => item("text", id, words, { danger });
const copy = (label: string, value: string): Item => item("copy", `copy:${label}`, label, { value, mono: true });
const ask = (question: string, warning: string | null, confirm: string, busy: string, typed: string | null = null): Ask => ({ question, warning, confirm, busy, typed });
const ref = (tool: PortalTool, id: string | null = null, agencyId: string | null = null): Ref => ({ tool, id, agencyId });
const field = (key: string, label: string, value: string, kind: string, max: number, over: Partial<Field> = {}): Field => ({ key, label, value, hint: null, kind, max, choices: [], set: null, when: null, ...over });
const toggle = (key: string, label: string, on: boolean, over: Partial<Field> = {}): Field => field(key, label, on ? "true" : "false", "switch", 5, over);
const initials = (name: string) => name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).slice(0, 2).map((word) => word.charAt(0).toLocaleUpperCase("ro")).join("") || "?";
export const logoOf = (name: string, uri: string | null | undefined): Logo => ({ uri: uri || null, initials: initials(name) });
const view = (tool: PortalTool, title: string, over: Partial<ToolView> = {}): ToolView => ({
  tool, id: null, agencyId: null, title, subtitle: null, logo: null, badge: null, note: null, search: null, filters: [], add: null, sections: [], rows: [], next: null, empty: null, site: [], form: null, ...over,
});
const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("ro").trim();
export const matches = (name: string, search: string | undefined) => !search?.trim() || fold(name).includes(fold(search));
/** O pagină dintr-o listă deja citită întreagă. */
export function pageOf<T>(all: readonly T[], offset: number | undefined, size = TOOL_PAGE): { rows: T[]; next: number | null } {
  const start = Math.max(0, offset ?? 0);
  const rows = all.slice(start, start + size);
  return { rows, next: start + size < all.length ? start + size : null };
}
const SEARCH_PORTAL = { label: "Caută un portal", placeholder: "Caută un portal" };
const NO_PORTAL = { title: "Niciun portal găsit", description: "Schimbă căutarea." };
const site = (base: string, path: string, label: string, note: string) => ({ label, note, url: `${base.replace(/\/+$/, "")}${path}` });
export const bool = (value: string | undefined) => value === "true";
export const lines = (value: string | undefined) => (value ?? "").split("\n");

/* ------------------------------ „Portaluri”: agențiile ------------------------------ */

export type PortalAgency = { id: string; name: string; statusLabel?: string };
export const AGENCIES_NOTE = "Integrările cu portalurile se configurează exclusiv de aici, separat pentru fiecare agenție.";
export function agenciesView(all: readonly PortalAgency[], input: { search?: string | undefined; offset?: number | undefined }, base: string): ToolView {
  const page = pageOf(all.filter((agency) => matches(agency.name, input.search)), input.offset);
  return view("agencies", TITLES.agencies, {
    note: AGENCIES_NOTE,
    search: { label: "Caută o agenție", placeholder: "Caută o agenție" },
    rows: page.rows.map((agency): Row => ({ id: agency.id, title: agency.name, logo: null, badge: agency.statusLabel ? { label: agency.statusLabel, tone: "warning" } : null, lines: [], more: [], open: ref("agency", null, agency.id) })),
    next: page.next,
    empty: { title: "Nicio agenție găsită", description: "Schimbă căutarea." },
    site: [site(base, "/superadmin/portals", "Portaluri pe site", "Cererile de activare ale agențiilor sunt în „Activări portaluri”. Pe site rămân conectarea conturilor, nomenclatoarele și mapările.")],
  });
}

/* ------------------------------ „Portaluri”: portalurile unei agenții ------------------------------ */

const toneOf = (tone: string) => (tone === "neutral" ? "muted" : tone);
function hubBadge(hub: PortalHubItem) {
  const status = portalCardStatus({ activated: hub.connection.activated, connectionStatus: hub.connection.exists ? hub.connection.status : undefined });
  return { label: status.label, tone: toneOf(status.tone) };
}
export function agencyView(agency: { id: string; name: string }, hub: readonly PortalHubItem[], input: { search?: string | undefined }, logos: (portalId: string) => string | null, base: string): ToolView {
  const shown = imobiliareLast(hub, (entry) => entry.portal.id).filter((entry) => matches(portalDisplayName(entry.portal.id), input.search));
  return view("agency", agency.name, {
    agencyId: agency.id,
    subtitle: TITLES.agencies,
    search: SEARCH_PORTAL,
    rows: shown.map((entry): Row => {
      const name = portalDisplayName(entry.portal.id);
      const counts = entry.listings.published + entry.listings.failed + entry.listings.pending > 0 ? `Anunțuri: ${entry.listings.published} publicate · ${entry.listings.failed} cu eroare · ${entry.listings.pending} în așteptare` : null;
      return {
        id: entry.portal.id,
        title: name,
        logo: logoOf(name, logos(entry.portal.id)),
        badge: hubBadge(entry),
        lines: [entry.connection.lastSyncError ? `Ultima eroare: ${entry.connection.lastSyncError.slice(0, 200)}` : null, counts].filter((value): value is string => Boolean(value)),
        more: [],
        open: ref("agency-portal", entry.portal.id, agency.id),
      };
    }),
    empty: NO_PORTAL,
    site: [
      site(base, `/superadmin/setari-portaluri?org=${agency.id}`, "Setări portaluri pe site", "Publicarea ofertelor agenției pe portaluri și La Cheie rămân pe site."),
      site(base, `/superadmin/portal-logs?org=${agency.id}`, "Jurnalul agenției pe site", "Jurnalul portalurilor, filtrat pe această agenție."),
    ],
  });
}

export const HUB_TEXT = {
  saved: "Configurarea portalului a fost salvată.",
  activated: "Portalul a fost activat pentru agenție.",
  deactivated: "Portalul a fost dezactivat pentru agenție.",
  already: "Portalul era deja în această stare.",
  disconnected: "Portalul a fost deconectat, iar cheile emise au fost revocate.",
  revoked: "Cheia a fost revocată.",
  testOk: "Conexiunea funcționează.",
  keyLabel: "Nume cheie",
  keyShort: "Scrie un nume de cel puțin 2 caractere pentru cheie.",
  secretSet: "Salvat — completează pentru a-l înlocui",
  secretUnset: "Nesetat",
  nothing: "Nu ai schimbat nimic.",
} as const;
const DEACTIVATE = ask("Dezactivezi portalul pentru agenție?", "Agenția nu va mai putea publica pe acest portal, iar trimiterile reale către el se opresc. Dezactivarea nu retrage automat anunțurile publicate.", "Dezactivează", "Se dezactivează…");
const DISCONNECT = ask("Deconectezi portalul?", "Credențialele salvate se șterg, cheile emise pentru portal se revocă și trimiterile se opresc.", "Deconectează", "Se deconectează…");
const REVOKE_HUB_KEY = ask("Revoci cheia?", "Portalul nu va mai putea citi ofertele cu această cheie. Poți genera oricând una nouă.", "Revocă", "Se revocă…");

/** Valoarea arătată a unui câmp de configurare: un secret nu are valoare, numai „setat” sau „nesetat”. */
function hubFieldValue(hub: PortalHubItem, target: string): { value: string; set: boolean | null } {
  if (target === "credentials") return { value: "", set: hub.connection.hasPortalCredential };
  if (target === "webhook_secret") return { value: "", set: hub.connection.hasWebhookSecret };
  if (target === "external_account_id") return { value: hub.connection.externalAccountId ?? "", set: null };
  return { value: hub.connection.endpointUrl ?? "", set: null };
}
export function hubConnectionForm(hub: PortalHubItem): Form {
  const name = portalDisplayName(hub.portal.id);
  return {
    id: "connection",
    title: `Configurare ${name}`,
    note: "Un secret salvat nu se arată. Lasă câmpul gol ca să rămână cum este; completează-l ca să îl înlocuiești.",
    sections: [
      {
        title: "Date de conectare",
        fields: hub.portal.configuration_schema.fields.map((config) => {
          const now = hubFieldValue(hub, config.target);
          const secret = config.secret === true || now.set !== null;
          return field(config.key, config.label, now.value, secret ? "secret" : "text", secret ? 500 : config.target === "external_account_id" ? 200 : 300, {
            hint: secret ? `${now.set ? HUB_TEXT.secretSet : HUB_TEXT.secretUnset}${config.help ? `. ${config.help}` : ""}` : (config.help ?? config.placeholder ?? null),
            set: secret ? now.set === true : null,
          });
        }),
      },
    ],
    image: null,
    save: "Salvează",
    busy: "Se salvează…",
  };
}
/** Valorile formularului, pe câmpurile funcției de salvare a site-ului. Un secret gol nu se trimite. */
export function hubConnectionValues(hub: PortalHubItem, values: Record<string, string>) {
  const out: { externalAccountId?: string; credential?: string; endpointUrl?: string; webhookSecret?: string } = {};
  for (const config of hub.portal.configuration_schema.fields) {
    const typed = (values[config.key] ?? "").trim();
    if (config.target === "credentials") {
      if (typed) out.credential = typed;
    } else if (config.target === "webhook_secret") {
      if (typed) out.webhookSecret = typed;
    } else if (config.target === "external_account_id") out.externalAccountId = typed;
    else out.endpointUrl = typed;
  }
  return out;
}
export const hubKeyForm = (hub: PortalHubItem): Form => ({
  id: "key",
  title: `Cheie nouă ${portalDisplayName(hub.portal.id)}`,
  note: "Cheia se arată o singură dată, după generare.",
  sections: [{ title: "Cheie", fields: [field("label", HUB_TEXT.keyLabel, `Cheie ${portalDisplayName(hub.portal.id)}`, "text", 80)] }],
  image: null,
  save: "Generează cheia",
  busy: "Se generează…",
});

export function agencyPortalView(agency: { id: string; name: string }, hub: PortalHubItem, logo: string | null, base: string): ToolView {
  const name = portalDisplayName(hub.portal.id);
  const connection = hub.connection;
  const sections: Section[] = [];
  const state: Item[] = [
    item("switch", connection.activated ? "deactivate" : "activate", "Activat pentru agenție", { on: connection.activated, detail: "Activarea pornește și trimiterile reale către portal; dezactivarea le oprește.", ask: connection.activated ? DEACTIVATE : null }),
    line("Conexiune", connection.exists ? PORTAL_CONNECTION_LABEL[connection.status].label : "Neconfigurat"),
    line("Direcție", hub.portal.directions.map((direction) => PORTAL_DIRECTION_LABEL[direction]).join(", ")),
    line("Autentificare", hub.portal.authentication.map((mode) => PORTAL_AUTH_LABEL[mode]).join(", ")),
    line("Ultima sincronizare", when(connection.lastSyncAt) ?? "Niciodată"),
    line("Anunțuri", `${hub.listings.published} publicate · ${hub.listings.failed} cu eroare · ${hub.listings.pending} în așteptare`),
    line("Oferte eligibile", String(hub.eligibleProperties)),
  ];
  if (connection.lastSyncError) state.push(text("error", `Ultima eroare: ${connection.lastSyncError.slice(0, 400)}`, true));
  if (hub.indexLastReadAt !== undefined) state.push(text("pickup", indexPickupLine(hub.indexLastReadAt ?? null)));
  if (hub.indexStatus) state.push(line("Starea în index", hub.indexStatus));
  sections.push({ title: "Stare", note: hub.portal.notes ?? null, items: state });

  if (hub.hasConnectionFields) {
    const items: Item[] = hub.portal.configuration_schema.fields.map((config) => {
      const now = hubFieldValue(hub, config.target);
      return line(config.label, config.secret === true || now.set !== null ? (now.set ? "Setat" : "Nesetat") : now.value);
    });
    items.push(item("open", "connection", "Schimbă datele de conectare", { form: "connection", detail: "Secretele se pot înlocui, dar nu se arată." }));
    if (hub.supportsConnectionTest) items.push(item("action", "test", "Testează conexiunea", { detail: "Trimite o cerere de verificare către portal." }));
    if (connection.exists && connection.status !== "disconnected") items.push(item("action", "disconnect", "Deconectează portalul", { danger: true, ask: DISCONNECT }));
    sections.push({ title: "Configurare", note: null, items });
  } else if (hub.supportsConnectionTest) {
    sections.push({ title: "Configurare", note: null, items: [item("action", "test", hub.feedOnly ? "Verifică feedul" : "Testează conexiunea", { detail: "Trimite o cerere de verificare." })] });
  }

  if (hub.keysAllowed && hub.portal.authentication.includes("habitoo_api_key")) {
    const items: Item[] = hub.keys.map((key) =>
      item("key", "revoke", `${key.keyPrefix}…`, {
        mono: true,
        detail: `${key.label} · ${key.status === "active" ? "Activă" : "Revocată"} · Ultima folosire: ${when(key.lastUsedAt) ?? "Nefolosită încă"} · ${countPhrase(key.requestCount, "cerere", "cereri")}`,
        target: key.id,
        ask: key.status === "active" ? REVOKE_HUB_KEY : null,
      }),
    );
    if (hub.keys.length === 0) items.push(text("no-keys", "Nicio cheie emisă."));
    items.push(item("open", "key", "Generează o cheie", { form: "key", detail: "Cheia se arată o singură dată." }));
    sections.push({ title: "Chei Habitoo", note: null, items });
  }

  // Adresa feedului iMove poartă cheia salvată a portalului: nu se arată pe telefon.
  const feed: Item[] = [];
  if (hub.portal.id !== "imove" && hub.feedUrl) feed.push(copy("Adresa feedului", hub.feedUrl));
  if (hub.portal.id !== "imove" && hub.feedUrlCsv) feed.push(copy("Adresa feedului CSV", hub.feedUrlCsv));
  if (hub.feed.properties !== null || hub.feed.selected !== null) {
    feed.push(line("Feed", hub.feed.ok ? "Răspunde" : "Nu răspunde"));
    if (hub.feed.apiVersion) feed.push(line("Versiune", hub.feed.apiVersion));
    if (hub.feed.properties !== null) feed.push(line("Oferte în feed", String(hub.feed.properties)));
    if (hub.feed.agents !== null) feed.push(line("Agenți în feed", String(hub.feed.agents)));
    if (hub.feed.selected !== null) feed.push(line("Oferte selectate", String(hub.feed.selected)));
    if (hub.feed.excluded !== null) feed.push(line("Excluse pentru date incomplete", String(hub.feed.excluded)));
  }
  if (feed.length > 0) sections.push({ title: "Feed", note: null, items: feed });

  if (hub.oauth) {
    const oauth = hub.oauth;
    sections.push({
      title: `Contul ${name} al agenției`,
      note: `${name} nu folosește o cheie API a agenției. Agenția își autorizează contul o singură dată, iar Habitoo păstrează autorizarea criptat și o reînnoiește automat.`,
      items: [
        line("Autorizare", oauth.reconnectRequired ? "Necesită reconectare" : !oauth.connected ? "Neconectat" : oauth.expired ? "Expirată" : "Conectat"),
        ...(oauth.connectedAt ? [line("Conectat la", when(oauth.connectedAt))] : []),
        ...(oauth.expiresAt ? [line("Expiră la", when(oauth.expiresAt))] : []),
        ...(oauth.appConfigured ? [] : [text("oauth-app", `Credențialele de aplicație pentru ${name} nu sunt încă configurate în platformă. Conectarea nu poate porni.`, true)]),
      ],
    });
  }

  return view("agency-portal", name, {
    id: hub.portal.id,
    agencyId: agency.id,
    subtitle: agency.name,
    logo: logoOf(name, logo),
    badge: hubBadge(hub),
    sections,
    site: [site(base, `/superadmin/portals?org=${agency.id}`, "Portalul pe site", "Conectarea contului (OAuth), nomenclatoarele, mapările, sloturile, limitele de promovări, contactele agenților și mediul Vrexa se fac pe site.")],
  });
}

/* ------------------------------ „Portaluri cu feed” ------------------------------ */

export type FeedPortal = {
  portal: string; prefix: string; displayName?: string | undefined; dynamic: boolean; active: boolean; showPublic: boolean; xmlEnabled: boolean; propertybookXmlEnabled: boolean; indexUrl: string;
  keys: { id: string; prefix: string; last4: string; status: string; last_used_at: string | null }[];
  legacy: { prefix: string; last4: string; status: string; last_used_at: string | null } | null;
};
export const FEED_TEXT = {
  revoked: "Cheia a fost revocată.",
  updated: "Portalul a fost actualizat.",
  description: "Descrierea publică a fost salvată.",
  created: "Portalul a fost adăugat.",
  inactive: "Portalul este dezactivat.",
} as const;
export const KEY_ONCE = "Nu va mai fi afișată";
export const KEY_KEEP = "Păstrează cheia în siguranță înainte de a închide această fereastră.";
const feedName = (portal: FeedPortal) => portal.displayName ?? portalDisplayName(portal.portal as never) ?? portal.portal;
const feedFormats = (portal: FeedPortal) => `JSON${portal.xmlEnabled ? " + XML Kyero" : ""}${portal.propertybookXmlEnabled ? " + XML PropertyBook" : ""}`;
const revokeFeedKey = (label: string) => ask(`Revoci ${label}?`, "Cheia și tokenurile de feed emise prin aceasta nu vor mai permite accesul. Asigură-te că portalul a primit și folosește o cheie nouă.", "Revocă", "Se revocă…");

export function feedView(all: readonly FeedPortal[], input: { search?: string | undefined }, logos: (portalId: string) => string | null): ToolView {
  const shown = all.filter((portal) => matches(feedName(portal), input.search));
  return view("feed", TITLES.feed, {
    search: SEARCH_PORTAL,
    add: { label: "Adaugă portal cu feed", form: "feed-new" },
    rows: shown.map((portal): Row => {
      const active = portal.keys.filter((key) => key.status === "active").length + (portal.legacy?.status === "active" ? 1 : 0);
      return {
        id: portal.portal,
        title: feedName(portal),
        logo: logoOf(feedName(portal), logos(portal.portal)),
        badge: portal.dynamic ? (portal.active ? { label: "Activ", tone: "success" } : { label: "Dezactivat", tone: "muted" }) : null,
        lines: [feedFormats(portal), countPhrase(active, "cheie activă", "chei active")],
        more: [],
        open: ref("feed-portal", portal.portal),
      };
    }),
    empty: all.length === 0 ? { title: "Niciun portal cu feed încă", description: "Adaugă primul portal." } : NO_PORTAL,
  });
}
export function feedPortalView(portal: FeedPortal, description: string | null, logo: string | null): ToolView {
  const name = feedName(portal);
  const sections: Section[] = [];
  const main: Item[] = [];
  if (portal.dynamic) {
    main.push(item("switch", portal.active ? "inactive" : "active", "Activ", { on: portal.active, detail: "Dezactivat, portalul nu mai citește indexul și nu mai primește chei." }));
    main.push(item("switch", portal.showPublic ? "hide-public" : "show-public", "Afișează public", { on: portal.showPublic, detail: "Portalul apare pe paginile publice Habitoo." }));
  }
  main.push(line("Formate", feedFormats(portal)));
  main.push(copy("Adresa indexului", portal.indexUrl));
  if (portal.dynamic) main.push(item("open", "description", "Descrierea publică", { form: "description", detail: description?.trim() ? description.trim().slice(0, 140) : "Nescrisă" }));
  sections.push({ title: "Portal", note: null, items: main });

  const keys: Item[] = portal.keys
    .filter((key) => key.status === "active")
    .map((key) => item("key", "revoke", `${key.prefix}…${key.last4}`, { mono: true, detail: `Ultima folosire: ${when(key.last_used_at) ?? "Nefolosită încă"}`, target: key.id, ask: revokeFeedKey(`${key.prefix}…${key.last4}`) }));
  if (portal.legacy) {
    keys.push(
      item("key", "revoke-legacy", `${portal.legacy.prefix}…${portal.legacy.last4}`, {
        mono: true,
        detail: `Cheie existentă din secrete · ${portal.legacy.status === "active" ? "Activă" : "Revocată"} · Ultima folosire: ${when(portal.legacy.last_used_at) ?? "Nefolosită încă"}`,
        ask: portal.legacy.status === "active" ? revokeFeedKey("cheia existentă din secrete") : null,
      }),
    );
  } else keys.push(text("no-legacy", "Fără cheie din secrete."));
  if (!portal.keys.some((key) => key.status === "active")) keys.push(text("no-keys", "Nicio cheie nouă activă."));
  keys.push(item("action", "generate", "Generează cheie nouă", { detail: "Cheia se arată o singură dată.", refusal: portal.active ? null : FEED_TEXT.inactive }));
  sections.push({ title: "Chei de index", note: null, items: keys });
  return view("feed-portal", name, { id: portal.portal, subtitle: TITLES.feed, logo: logoOf(name, logo), badge: portal.dynamic ? (portal.active ? { label: "Activ", tone: "success" } : { label: "Dezactivat", tone: "muted" }) : null, sections });
}
const LOGO_FIELD = { label: "Siglă", hint: "Alege o imagine din galerie. Se trimite ca JPEG, de cel mult 2 MB." };
export const feedNewForm = (): Form => ({
  id: "feed-new",
  title: "Adaugă portal cu feed",
  note: "La salvare se creează și prima cheie de index, arătată o singură dată.",
  sections: [
    {
      title: "Portal",
      fields: [
        field("display_name", "Numele afișat", "", "text", 100, { hint: "ExempluImob.ro" }),
        field("slug", "Identificator", "", "slug", 40, { hint: "Litere mici, cifre și cratimă, de exemplu exempluimob" }),
        field("website", "Site-ul portalului", "", "url", 300, { hint: "https://exempluimob.ro" }),
        toggle("xml_enabled", "XML Kyero", false),
        toggle("propertybook_xml_enabled", "Oferă și feed XML PropertyBook", false),
        toggle("show_public", "Afișează public", false),
      ],
    },
  ],
  image: { ...LOGO_FIELD, current: null },
  save: "Adaugă portalul",
  busy: "Se adaugă…",
});
export const feedDescriptionForm = (name: string, description: string | null): Form => ({
  id: "description",
  title: `Descrierea publică ${name}`,
  note: "Apare pe pagina publică a portalului. Goală = textul obișnuit.",
  sections: [{ title: "Descriere", fields: [field("public_description", "Descriere publică", description ?? "", "multiline", 3000)] }],
  image: null,
  save: "Salvează",
  busy: "Se salvează…",
});

/* ------------------------------ „Portaluri API” ------------------------------ */

export type ApiPortal = {
  slug: string; display_name: string; website: string; logo_path: string | null; logo_url?: string | null; xml_enabled: boolean; propertybook_xml_enabled: boolean; active: boolean; show_public: boolean;
  integration_mode: string; rate_limit_per_minute: number; activation_mode: string; activation_config: unknown; agency_visible: boolean;
};
export type ApiKey = { id: string; portal: string; prefix: string; last4: string; environment: string | null; status: string; created_at: string; last_used_at: string | null };
export type ApiWebhook = {
  webhook: { url: string; status: string; consecutive_failures: number; last_success_at: string | null } | null;
  deliveries: { id: string; event: string; seq: number; http_status: number | null; duration_ms: number; attempt: number; occurred_at: string; error: string | null }[];
};
export type ApiActivity = { id: string; method: string; path: string; status: number; created_at: string };
export const API_TEXT = {
  saved: "Portalul a fost salvat.",
  created: "Portalul API a fost adăugat.",
  revoked: "Cheia API a fost revocată.",
  needApi: "Activează modul API pentru portal.",
  webhookDone: "Acțiunea webhook a fost procesată.",
  sandboxReset: "Datele demo au fost resetate.",
  hiddenHint: "Nebifat = portal în probe: nu apare la agenții, pe site, în aplicația de telefon sau la Habi. Partner API funcționează.",
} as const;
export const ACTIVATION_CHOICES = [
  { value: "approval", label: "Direct de agenție, fără aprobare" },
  { value: "portal_confirmation", label: "Cu confirmarea portalului" },
];
const MODE_CHOICES = [
  { value: "feed", label: "Feed" },
  { value: "api", label: "API" },
  { value: "both", label: "Feed + API" },
];
const modeLabel = (mode: string) => (mode === "both" ? "Feed + API" : mode.toUpperCase());
export const apiPortalLine = (portal: ApiPortal) =>
  `${portal.slug} · ${modeLabel(portal.integration_mode)} · ${portal.active ? "Activ" : "Dezactivat"} · ${portal.rate_limit_per_minute}/min${portal.activation_mode === "portal_confirmation" ? " · Cu confirmarea portalului" : ""}${portal.agency_visible ? "" : " · Ascuns agențiilor"}`;
const REVOKE_API_KEY = ask("Revoci cheia API?", "Portalul nu va mai putea folosi această cheie. Feedurile și celelalte chei rămân neschimbate.", "Revocă", "Se revocă…");
const RESET_SANDBOX = ask("Resetezi datele demo?", "Se restaurează cele 12 anunțuri și cei 2 agenți demo pentru acest portal. Lead-urile, mesajele și statisticile de test se șterg; datele reale rămân neschimbate.", "Resetează", "Se resetează…");

export function apiView(portals: readonly ApiPortal[], input: { search?: string | undefined }): ToolView {
  const shown = portals.filter((portal) => matches(portal.display_name, input.search));
  return view("api", TITLES.api, {
    search: SEARCH_PORTAL,
    add: { label: "Adaugă portal API", form: "api-new" },
    sections: [{ title: "Jurnal", note: null, items: [item("open", "logs", TITLES["api-logs"], { open: ref("api-logs") })] }],
    rows: shown.map((portal): Row => ({
      id: portal.slug,
      title: portal.display_name,
      logo: logoOf(portal.display_name, portal.logo_url),
      badge: portal.active ? { label: "Activ", tone: "success" } : { label: "Dezactivat", tone: "muted" },
      lines: [apiPortalLine(portal)],
      more: [],
      open: ref("api-portal", portal.slug),
    })),
    empty: portals.length === 0 ? { title: "Niciun portal API încă", description: "Adaugă primul portal." } : NO_PORTAL,
  });
}
export const apiDeleteAsk = (portal: ApiPortal, summary: PartnerPortalDeletionSummary | null): Ask =>
  ask(
    `Ștergi definitiv ${portal.display_name}?`,
    `Portalul dispare din index, din feeduri și din lista de portaluri a anunțurilor. Leadurile deja primite, jurnalul de audit și jurnalul de cereri API rămân. Acțiunea nu poate fi anulată.${
      summary ? ` Se șterg: ${(Object.keys(PORTAL_DELETE_SUMMARY_LABELS) as (keyof PartnerPortalDeletionSummary)[]).map((key) => `${PORTAL_DELETE_SUMMARY_LABELS[key]}: ${summary[key]}`).join(" · ")}.` : ""
    }`,
    "Șterge definitiv",
    "Se șterge…",
    portal.slug,
  );
export function apiPortalView(
  portal: ApiPortal,
  parts: { keys: readonly ApiKey[]; environment: "live" | "test"; webhook: ApiWebhook | null; activity: readonly ApiActivity[] | null; summary: PartnerPortalDeletionSummary | null },
): ToolView {
  const apiMode = portal.active && portal.integration_mode !== "feed";
  const sections: Section[] = [];
  sections.push({
    title: "Portal",
    note: null,
    items: [
      line("Identificator", portal.slug),
      line("Site", portal.website),
      line("Mod de integrare", modeLabel(portal.integration_mode)),
      line("Cereri pe minut / cheie", String(portal.rate_limit_per_minute)),
      line("Activ", portal.active ? "Da" : "Nu"),
      line("Vizibil agențiilor", portal.agency_visible ? "Da" : "Nu"),
      line("Afișează public", portal.show_public ? "Da" : "Nu"),
      line("Activare", ACTIVATION_CHOICES.find((choice) => choice.value === (portal.activation_mode === "portal_confirmation" ? "portal_confirmation" : "approval"))?.label),
      item("open", "edit", "Editează portalul", { form: "api-edit" }),
    ],
  });
  const keys: Item[] = parts.keys
    .filter((key) => key.portal === portal.slug)
    .map((key) =>
      item("key", "revoke", `${key.prefix}…${key.last4}`, { mono: true, detail: `${key.status === "active" ? "Activă" : "Revocată"} · Ultima folosire: ${when(key.last_used_at) ?? "Nefolosită încă"}`, target: key.id, ask: key.status === "active" ? REVOKE_API_KEY : null }),
    );
  keys.push(item("action", "generate-test", "Generează cheie de test", { detail: "Cheia se arată o singură dată.", refusal: apiMode ? null : API_TEXT.needApi }));
  keys.push(item("action", "generate-live", "Generează cheie live", { detail: "Cheia se arată o singură dată.", refusal: apiMode ? null : API_TEXT.needApi }));
  sections.push({ title: "Chei API", note: null, items: keys });

  const hook: Item[] = [];
  if (!parts.webhook) hook.push(text("hook-error", "Webhooks nu pot fi încărcate.", true));
  else if (!parts.webhook.webhook) hook.push(text("hook-none", "Webhook neconfigurat."));
  else {
    const w = parts.webhook.webhook;
    hook.push(line("Adresă", w.url));
    hook.push(line("Stare", `${w.status === "active" ? "Activ" : "Suspendat"} · ${w.consecutive_failures} eșecuri consecutive`));
    hook.push(line("Ultimul succes", when(w.last_success_at)));
    hook.push(item("action", "webhook-test", "Trimite test", { refusal: w.status === "active" ? null : "Webhook suspendat. Reactivează înainte de test." }));
    hook.push(item("action", "webhook-reactivate", "Reactivează"));
    for (const delivery of parts.webhook.deliveries)
      hook.push(item("line", `delivery:${delivery.id}`, `${delivery.event} · seq ${delivery.seq}`, { value: `HTTP ${delivery.http_status ?? NOTHING} · ${delivery.duration_ms} ms · încercarea ${delivery.attempt} · ${when(delivery.occurred_at) ?? NOTHING}${delivery.error ? ` · ${delivery.error.slice(0, 200)}` : ""}` }));
    if (parts.webhook.deliveries.length === 0) hook.push(text("hook-empty", "Nicio livrare încă."));
  }
  sections.push({ title: `Webhooks · ${parts.environment === "test" ? "Test · Demo" : "Live"}`, note: null, items: hook });

  const sandbox: Item[] = [];
  if (!parts.activity) sandbox.push(text("sandbox-error", "Activitatea nu poate fi încărcată.", true));
  else if (parts.activity.length === 0) sandbox.push(text("sandbox-empty", "Nicio cerere de test încă."));
  else for (const row of parts.activity) sandbox.push(item("line", `activity:${row.id}`, `${row.method} ${row.path} · ${row.status}`, { value: when(row.created_at) ?? NOTHING, mono: true }));
  sandbox.push(item("action", "sandbox-reset", "Resetează datele demo", { ask: RESET_SANDBOX, refusal: apiMode ? null : API_TEXT.needApi }));
  sections.push({ title: "Mediu de test · Demo", note: null, items: sandbox });

  const more: Item[] = [item("open", "logs", "Jurnalul cererilor acestui portal", { open: ref("api-logs", portal.slug) })];
  // Numai portalurile create din SuperAdmin se pot șterge; cele integrate în cod nu au butonul.
  if (!isBuiltinPortal(portal.slug)) more.push(item("action", "delete", "Șterge definitiv portalul", { danger: true, ask: apiDeleteAsk(portal, parts.summary), refusal: parts.summary ? null : "Rezumatul ștergerii nu poate fi încărcat." }));
  sections.push({ title: "Mai multe", note: null, items: more });

  return view("api-portal", portal.display_name, {
    id: portal.slug,
    subtitle: apiPortalLine(portal),
    logo: logoOf(portal.display_name, portal.logo_url),
    badge: portal.active ? { label: "Activ", tone: "success" } : { label: "Dezactivat", tone: "muted" },
    filters: [{ key: "environment", label: "Mediul webhook", kind: "choice", value: parts.environment, choices: [{ value: "live", label: "Live" }, { value: "test", label: "Test · Demo" }] }],
    sections,
  });
}
export function apiForm(portal: ApiPortal | null): Form {
  const config = readConfirmationSettings(portal?.activation_config);
  const confirm = { key: "activation_mode", value: "portal_confirmation" };
  const mode = portal ? (portal.integration_mode === "api" ? "api" : portal.integration_mode === "both" ? "both" : "feed") : "api";
  return {
    id: portal ? "api-edit" : "api-new",
    title: portal ? "Editează portalul" : "Adaugă portal API",
    note: portal ? `Identificator: ${portal.slug}` : null,
    sections: [
      {
        title: "Portal",
        fields: [
          field("display_name", "Nume", portal?.display_name ?? "", "text", 100),
          ...(portal ? [] : [field("slug", "Identificator", "", "slug", 40, { hint: "Litere mici, cifre și cratimă" })]),
          field("website", "Site", portal?.website ?? "", "url", 300),
          field("integration_mode", "Mod de integrare", mode, "choice", 10, { choices: MODE_CHOICES }),
          field("rate_limit_per_minute", "Cereri pe minut / cheie", String(portal?.rate_limit_per_minute ?? 120), "number", 6),
          toggle("active", "Activ", portal?.active ?? true),
          toggle("xml_enabled", "XML Kyero", portal?.xml_enabled ?? false),
          toggle("propertybook_xml_enabled", "Oferă și feed XML PropertyBook", portal?.propertybook_xml_enabled ?? false),
          toggle("show_public", "Afișează public", portal?.show_public ?? false),
          toggle("agency_visible", "Vizibil agențiilor", portal?.agency_visible ?? true, { hint: API_TEXT.hiddenHint }),
          field("activation_mode", "Activare", portal?.activation_mode === "portal_confirmation" ? "portal_confirmation" : "approval", "choice", 30, { choices: ACTIVATION_CHOICES }),
        ],
      },
      {
        title: "Ce vede agenția înainte să ceară activarea",
        fields: [
          field("account_url", "Link de creare a contului", config.account_url, "url", 500, { when: confirm }),
          field("rule_cost", "Cost", config.rule_cost, "text", 400, { when: confirm }),
          field("rule_limit", "Limită (text)", config.rule_limit, "text", 400, { when: confirm }),
          field("rule_photos", "Poze", config.rule_photos, "text", 400, { when: confirm }),
          field("rule_bucharest", "București", config.rule_bucharest, "text", 400, { when: confirm }),
          field("listing_limit", "Limita de anunțuri (gol = fără limită)", config.listing_limit === null ? "" : String(config.listing_limit), "number", 6, { when: confirm }),
          toggle("sector_required", "Sectorul este obligatoriu la anunțurile din București", config.sector_required, { when: confirm }),
          field("activation_steps", `Pași de activare (unul pe rând, maximum ${ACTIVATION_STEPS_MAX}; gol = textul obișnuit)`, config.activation_steps.join("\n"), "multiline", 2600, { when: confirm }),
          field("panel_step", "Pasul arătat și în panoul agenției (numărul lui; gol = niciunul)", config.panel_step === null ? "" : String(config.panel_step), "number", 1, { when: confirm }),
          field("activation_notes", `Bine de știut (unul pe rând, maximum ${ACTIVATION_NOTES_MAX})`, config.activation_notes.join("\n"), "multiline", 1800, { when: confirm }),
        ],
      },
    ],
    image: { ...LOGO_FIELD, current: portal?.logo_url ?? null },
    save: "Salvează",
    busy: "Se salvează…",
  };
}
const whole = (value: string | undefined): number | null => {
  const typed = (value ?? "").trim();
  if (!typed) return null;
  const number = Number(typed);
  return Number.isFinite(number) ? number : Number.NaN;
};
/** Valorile formularului, în forma pe care o verifică schema paginii de pe site (`partnerPortalSchema`). */
export function apiFormInput(portal: ApiPortal | null, values: Record<string, string>, logoPath: string | null) {
  const v = (key: string) => values[key] ?? "";
  return {
    editing: portal !== null,
    slug: portal?.slug ?? v("slug").trim(),
    display_name: v("display_name"),
    website: v("website"),
    logo_path: logoPath ?? portal?.logo_path ?? null,
    xml_enabled: bool(values["xml_enabled"]),
    propertybook_xml_enabled: bool(values["propertybook_xml_enabled"]),
    show_public: bool(values["show_public"]),
    active: bool(values["active"]),
    integration_mode: v("integration_mode"),
    rate_limit_per_minute: whole(values["rate_limit_per_minute"]) ?? Number.NaN,
    activation_mode: v("activation_mode"),
    agency_visible: bool(values["agency_visible"]),
    activation_config: {
      account_url: v("account_url"),
      rule_cost: v("rule_cost"),
      rule_limit: v("rule_limit"),
      rule_photos: v("rule_photos"),
      rule_bucharest: v("rule_bucharest"),
      listing_limit: whole(values["listing_limit"]),
      sector_required: bool(values["sector_required"]),
      activation_steps: lines(values["activation_steps"]),
      panel_step: whole(values["panel_step"]),
      activation_notes: lines(values["activation_notes"]),
    },
  };
}

/* Jurnalul cererilor API */
export type ApiLogRow = { id: string; portal: string | null; key_prefix: string | null; method: string; path: string; status: number; duration_ms: number; rate_check_failed: boolean | null; created_at: string };
export const API_LOG_PAGE = 50;
export const API_LOG_STATUS = "Statusul trebuie să fie între 100 și 599.";
export function apiLogStatus(value: string | undefined): number | undefined {
  const typed = (value ?? "").trim();
  if (!typed) return undefined;
  const number = Number(typed);
  if (!Number.isInteger(number) || number < 100 || number > 599) throw new Error(API_LOG_STATUS);
  return number;
}
export function apiLogsView(portals: readonly ApiPortal[], logs: { rows: readonly ApiLogRow[]; total: number }, input: { id?: string | undefined; search?: string | undefined; offset?: number | undefined; filters?: Record<string, string> | undefined }): ToolView {
  const offset = input.offset ?? 0;
  const portal = input.filters?.["portal"] ?? input.id ?? "all";
  return view("api-logs", TITLES["api-logs"], {
    id: input.id ?? null,
    subtitle: `${countPhrase(logs.total, "cerere", "cereri")} · pagina ${Math.floor(offset / API_LOG_PAGE) + 1}`,
    search: { label: "Cale exactă", placeholder: "Cale exactă" },
    filters: [
      { key: "portal", label: "Portal", kind: "choice", value: portal, choices: [{ value: "all", label: "Toate" }, ...portals.map((row) => ({ value: row.slug, label: row.display_name }))] },
      { key: "status", label: "Status", kind: "number", value: input.filters?.["status"] ?? "", choices: [] },
    ],
    rows: logs.rows.map((row): Row => ({
      id: row.id,
      title: `${row.method} ${row.path}`,
      logo: null,
      badge: { label: String(row.status), tone: row.status >= 500 ? "danger" : row.status >= 400 ? "warning" : "success" },
      lines: [`${when(row.created_at) ?? NOTHING} · ${row.duration_ms} ms`, `${row.portal ?? NOTHING} · ${row.key_prefix ?? NOTHING}`, ...(row.rate_check_failed ? ["Verificare limită indisponibilă · cerere permisă"] : [])],
      more: [],
      open: null,
    })),
    next: offset + API_LOG_PAGE < logs.total ? offset + API_LOG_PAGE : null,
    empty: { title: "Nicio cerere în această perioadă", description: "Schimbă filtrele." },
  });
}

/* ------------------------------ „Setări portaluri” ------------------------------ */

export type RelayHealth = { responding: boolean | null; last_checked_at: string | null; paused_until: string | null } | null;
export type EmailSettings = { to: string; from: string; cc: string };
export const SETTINGS_TEXT = {
  google: "Setarea „Postări pe Google” a fost salvată.",
  googleNote: "Hotărăște cine vede cardul „Profilul Google al agenției” în Setări → Promovare. Cât e oprit, cardul nu apare nicăieri.",
  googleSecrets: "Cheile clientului Google pentru profiluri nu sunt adăugate încă. Până atunci cardul rămâne ascuns, orice ai alege aici.",
  relayNote: "VDI.ro și Imobiliare.ro primesc cererile prin releul cu IP fix.",
  relayFailed: "Verificarea nu a putut fi făcută.",
} as const;
const EMAIL_FIELDS = [
  { key: "to", label: "Destinația cererilor" },
  { key: "from", label: "Expeditor" },
  { key: "cc", label: "Adresă de copie (Cc)" },
] as const;
export const settingsSaved = (label: string) => `Setările ${label} au fost salvate.`;
export const keyRequestFormId = (portal: string) => `key-request:${portal}`;
export const noticeFormId = (portal: string) => `notice:${portal}`;
export function emailForm(id: string, title: string, note: string, settings: EmailSettings): Form {
  return { id, title, note, sections: [{ title: "E-mail", fields: EMAIL_FIELDS.map((entry) => field(entry.key, entry.label, settings[entry.key], "email", 200)) }], image: null, save: "Salvează", busy: "Se salvează…" };
}
export const keyRequestTitle = (portal: KeyRequestPortalId) => `Cereri de cheie ${KEY_REQUEST_PORTALS[portal].label}`;
export const keyRequestNote = (portal: KeyRequestPortalId) => `Emailul trimis automat către ${KEY_REQUEST_PORTALS[portal].label} când aprobi activarea unei agenții.`;
export const noticeTitle = (portal: ActivationNoticePortalId) => `Cereri de activare ${ACTIVATION_NOTICE_PORTALS[portal].label}`;
export const noticeNote = (portal: ActivationNoticePortalId) =>
  `Emailul trimis automat către ${ACTIVATION_NOTICE_PORTALS[portal].label} când o agenție solicită activarea. Agenția intră în feed numai după ce aprobi activarea. Cât timp destinația e goală, nu se trimite nimic, iar cererea apare cu mesajul „${missingRecipientMessage(portal)}”.`;
export const googleForm = (setting: GooglePostsSetting): Form => ({
  id: "google",
  title: "Postări pe Google",
  note: `${SETTINGS_TEXT.googleNote} Lista agențiilor alese se schimbă pe site; de aici se schimbă numai felul.`,
  sections: [{ title: "Cine vede cardul", fields: [field("mode", "Postări pe Google", setting.mode, "choice", 10, { choices: GOOGLE_POSTS_MODES.map((mode) => ({ value: mode, label: GOOGLE_POSTS_MODE_LABELS[mode] })) })] }],
  image: null,
  save: "Salvează",
  busy: "Se salvează…",
});
export function relayResultText(result: { ok: true; ip: string; expected: boolean } | { ok: false; message: string }): string {
  return result.ok ? `IP primit: ${result.ip}${result.expected ? " — corect" : " — diferit de cel așteptat"}` : result.message;
}
export function settingsView(
  parts: { google: (GooglePostsSetting & { secretsSet: boolean }) | null; relay: RelayHealth | undefined; keyRequests: { portal: KeyRequestPortalId; settings: EmailSettings | null }[]; notices: { portal: ActivationNoticePortalId; settings: EmailSettings | null }[] },
  base: string,
): ToolView {
  const sections: Section[] = [];
  sections.push({
    title: "Postări pe Google",
    note: SETTINGS_TEXT.googleNote,
    items: parts.google
      ? [
          ...(parts.google.secretsSet ? [] : [text("google-secrets", SETTINGS_TEXT.googleSecrets)]),
          line("Acum", GOOGLE_POSTS_MODE_LABELS[parts.google.mode]),
          ...(parts.google.mode === "selected" ? [line("Agenții alese", String(parts.google.organizationIds.length))] : []),
          item("open", "google", "Schimbă setarea", { form: "google" }),
        ]
      : [text("google-error", "Setarea nu a putut fi citită.", true)],
  });
  const relay = parts.relay;
  sections.push({
    title: "IP fix pentru portaluri",
    note: SETTINGS_TEXT.relayNote,
    items: [
      relay === undefined ? text("relay-error", "Starea releului nu a putut fi citită.", true) : line("Stare", `${relay?.responding === true ? "Răspunde" : relay?.responding === false ? "Nu răspunde" : "Neverificat"}${relay?.last_checked_at ? ` · Ultima verificare: ${when(relay.last_checked_at)}` : ""}`),
      ...(relay?.paused_until ? [line("Amânat până la", when(relay.paused_until))] : []),
      item("action", "relay-check", "Verifică", { detail: "Întreabă releul ce IP de ieșire folosește." }),
    ],
  });
  for (const entry of parts.keyRequests)
    sections.push({
      title: keyRequestTitle(entry.portal),
      note: keyRequestNote(entry.portal),
      items: entry.settings
        ? [...EMAIL_FIELDS.map((f) => line(f.label, entry.settings?.[f.key])), item("open", keyRequestFormId(entry.portal), "Schimbă adresele", { form: keyRequestFormId(entry.portal) })]
        : [text(`key-request-error:${entry.portal}`, "Setările nu au putut fi citite.", true)],
    });
  for (const entry of parts.notices)
    sections.push({
      title: noticeTitle(entry.portal),
      note: noticeNote(entry.portal),
      items: entry.settings
        ? [...EMAIL_FIELDS.map((f) => line(f.label, entry.settings?.[f.key])), item("open", noticeFormId(entry.portal), "Schimbă adresele", { form: noticeFormId(entry.portal) })]
        : [text(`notice-error:${entry.portal}`, "Setările nu au putut fi citite.", true)],
    });
  return view("settings", TITLES.settings, {
    note: "Setări globale ale portalurilor.",
    sections,
    site: [site(base, "/superadmin/setari-portaluri", "Setări portaluri pe site", "Mesajele Storia nepotrivite și cele blocate, La Cheie, agențiile alese pentru Google și publicarea ofertelor unei agenții se lucrează pe site.")],
  });
}

/* ------------------------------ „Jurnal portaluri” ------------------------------ */

export type PortalLog = {
  id: string; createdAt: string; organizationName: string | null; portal: string; operation: string; propertyReference: string | null; success: boolean; summary: string;
  httpStatus: number | null; durationMs: number | null; externalId: string | null; environment: string | null; errorCode: string | null; portalResponse: unknown;
};
export const LOG_PAGE = 50;
export const LOG_RESPONSE_MAX = 4000;
/** Răspunsul portalului, deja mascat de server, ca text scurt. */
export function logResponse(value: unknown): string {
  if (value === null || value === undefined) return NOTHING;
  let textValue: string;
  try {
    textValue = JSON.stringify(value, null, 2) ?? NOTHING;
  } catch {
    textValue = NOTHING;
  }
  return textValue.length > LOG_RESPONSE_MAX ? `${textValue.slice(0, LOG_RESPONSE_MAX)}\n… (tăiat; întreg pe site)` : textValue;
}
export function logsView(
  parts: { rows: readonly PortalLog[]; total: number; operations: readonly string[]; agencies: readonly PortalAgency[]; portals: readonly { id: string; name: string }[] },
  input: { search?: string | undefined; offset?: number | undefined; filters?: Record<string, string> | undefined },
): ToolView {
  const f = input.filters ?? {};
  const offset = input.offset ?? 0;
  const choice = (key: string, label: string, choices: { value: string; label: string }[]): ToolFilter => ({ key, label, kind: "choice", value: f[key] ?? "all", choices: [{ value: "all", label: `${label}: toate` }, ...choices] });
  return view("logs", TITLES.logs, {
    note: "Operațiile cu portalurile imobiliare, pentru toate agențiile. Doar citire.",
    subtitle: `${countPhrase(parts.total, "înregistrare", "înregistrări")} · pagina ${Math.floor(offset / LOG_PAGE) + 1} din ${Math.max(1, Math.ceil(parts.total / LOG_PAGE))}`,
    search: { label: "Referința anunțului", placeholder: "Referință anunț" },
    filters: [
      choice("org", "Agenție", parts.agencies.map((agency) => ({ value: agency.id, label: agency.name }))),
      choice("portal", "Portal", parts.portals.map((portal) => ({ value: portal.id, label: portal.name }))),
      choice("operation", "Acțiune", parts.operations.map((operation) => ({ value: operation, label: operation }))),
      choice("status", "Stare", [{ value: "success", label: "Reușit" }, { value: "error", label: "Eroare" }]),
      choice("period", "Perioadă", [{ value: "today", label: "Azi" }, { value: "7d", label: "Ultimele 7 zile" }, { value: "30d", label: "Ultimele 30 de zile" }]),
      { key: "completare", label: "Erorile de completare a anunțurilor", kind: "choice", value: f["completare"] === "1" ? "1" : "0", choices: [{ value: "0", label: "Ascunse" }, { value: "1", label: "Arătate" }] },
    ],
    rows: parts.rows.map((row): Row => ({
      id: row.id,
      title: `${portalDisplayName(row.portal as never)} · ${row.operation}`,
      logo: null,
      badge: row.success ? { label: "Reușit", tone: "success" } : { label: "Eroare", tone: "danger" },
      lines: [`${when(row.createdAt) ?? NOTHING} · ${row.organizationName ?? NOTHING}`, ...(row.propertyReference ? [`Anunțul ${row.propertyReference}`] : []), row.summary],
      more: [
        { label: "Stare", value: row.success ? "Reușit" : `Eroare${row.errorCode ? ` (${row.errorCode})` : ""}` },
        { label: "HTTP", value: row.httpStatus === null ? NOTHING : String(row.httpStatus) },
        { label: "Durată", value: row.durationMs === null ? NOTHING : `${row.durationMs} ms` },
        { label: "ID extern", value: row.externalId ?? NOTHING },
        { label: "Mediu", value: row.environment ?? NOTHING },
        { label: "Răspunsul portalului", value: logResponse(row.portalResponse) },
      ],
      open: null,
    })),
    next: offset + LOG_PAGE < parts.total ? offset + LOG_PAGE : null,
    empty: { title: "Nicio operațiune", description: "Nu există înregistrări pentru filtrele alese." },
  });
}

/* ------------------------------ „Importuri IMMOFLUX” ------------------------------ */

export type ImmofluxJob = {
  id: string; organizationName: string | null; requestedByName: string | null; status: string; createdAt: string; nextPage: number; lastPage: number | null; mode: string;
  imported: number; existing: number; errors: number; unmappedCodes: string[]; imagesFailed: number; imagesTotal: number; lastError: string | null;
  report: { immofluxId: string | null; ref?: string | null; kind: string; message: string }[];
};
const IMMOFLUX_STATUS: Record<string, string> = { queued: "În așteptare", running: "În curs", done: "Finalizat", stopped: "Oprit (dezactivat)", error: "Eșuat" };
const IMMOFLUX_TONE: Record<string, string> = { queued: "muted", running: "warning", done: "success", stopped: "muted", error: "danger" };
export const IMMOFLUX_REPORT_MAX = 40;
export function immofluxView(jobs: readonly ImmofluxJob[], input: { offset?: number | undefined }, base: string): ToolView {
  const page = pageOf(jobs, input.offset);
  return view("immoflux", TITLES.immoflux, {
    note: "Istoricul preluărilor de anunțuri din IMMOFLUX, pe agenții.",
    rows: page.rows.map((job): Row => ({
      id: job.id,
      title: job.organizationName ?? NOTHING,
      logo: null,
      badge: { label: `${job.mode === "repair" ? "Completare · " : ""}${IMMOFLUX_STATUS[job.status] ?? job.status}${job.status === "running" && job.lastPage ? ` (pagina ${job.nextPage}/${job.lastPage})` : ""}`, tone: IMMOFLUX_TONE[job.status] ?? "muted" },
      lines: [
        `${when(job.createdAt) ?? NOTHING} · pornit de ${job.requestedByName ?? NOTHING}`,
        `Importate ${job.imported} · Existente ${job.existing} · Erori ${job.errors} · Poze eșuate ${job.imagesFailed}/${job.imagesTotal}`,
        ...(job.unmappedCodes.length ? [`Coduri nemapate: ${job.unmappedCodes.join(", ")}`] : []),
      ],
      more: [
        ...(job.lastError ? [{ label: "Ultima eroare", value: job.lastError }] : []),
        ...job.report.slice(0, IMMOFLUX_REPORT_MAX).map((entry) => ({ label: `#${entry.immofluxId ?? "?"}${entry.ref ? ` (${entry.ref})` : ""}`, value: entry.message })),
        ...(job.report.length > IMMOFLUX_REPORT_MAX ? [{ label: "Restul mențiunilor", value: `Încă ${job.report.length - IMMOFLUX_REPORT_MAX}, pe site.` }] : []),
      ],
      open: null,
    })),
    next: page.next,
    empty: { title: "Niciun import încă", description: "Pornește un import din pagina agenției de pe site, secțiunea „Import IMMOFLUX”." },
    site: [site(base, "/superadmin/agencies", "Agențiile pe site", "Un import se pornește din pagina agenției de pe site, unde se află și tokenul IMMOFLUX.")],
  });
}

/* ------------------------------ Cheia arătată o singură dată ------------------------------ */

export function secretOf(title: string, value: string, extra: { label: string; value: string }[] = []): ToolSecret {
  return { title, warning: KEY_ONCE, note: KEY_KEEP, value, extra, copy: "Copiază", copied: "Copiat", close: "Am copiat cheia, închide" };
}

/** Ce spune site-ul după „Testează conexiunea”. */
export function hubTestMessage(portalId: string, result: { ok: true; live?: boolean; detail?: string | null; feed?: { properties?: number | null; agents?: number | null; activeKeys?: number | null } | null; olxAccount?: unknown }): string {
  if (result.olxAccount) return "Contul OLX a fost verificat.";
  if (result.live && result.detail && ["imo24", "homezz", "imopedia", "zonata", "ofera", "vumsi"].includes(portalId)) return result.detail;
  if (result.feed) return `Feed verificat: ${result.feed.properties ?? 0} oferte, ${result.feed.agents ?? 0} agenți, ${result.feed.activeKeys ?? 0} chei active.`;
  return result.live ? "Conexiunea a fost verificată cu portalul." : "Configurarea este completă. Trimiterile reale sunt încă oprite (mod simulare).";
}
export const HUB_ACTIVATED = "Portalul este activat pentru agenție: își poate publica singură ofertele.";
