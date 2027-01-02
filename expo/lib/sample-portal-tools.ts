// SA2 — made-up screens of the administrator's portal tools, for the sample-data mode used in screenshots. Nothing here
// is a real agency, portal or key: the names are invented and the „key” says in its own text that it is an example.
import type { ToolAct, ToolAsk, ToolForm, ToolItem, ToolRequest, ToolRow, ToolSecret, ToolView } from "./portal-tools";

const AGENCY = "00000000-0000-4000-8000-000000001000";
const AGENCY_2 = "00000000-0000-4000-8000-000000001001";
/** Not a key: a sentence shaped like one, so the screenshot shows the layout without a secret. */
const EXAMPLE_KEY = "hbpk_test_EXEMPLU-INVENTAT-nu-este-o-cheie-0000";

const item = (kind: string, id: string, label: string, over: Partial<ToolItem> = {}): ToolItem => ({ kind, id, label, detail: null, value: null, on: false, danger: false, mono: false, ask: null, refusal: null, target: null, open: null, form: null, ...over });
const line = (label: string, value: string) => item("line", `line:${label}`, label, { value });
const text = (id: string, words: string, danger = false) => item("text", id, words, { danger });
const ask = (question: string, warning: string | null, confirm: string, busy: string, typed: string | null = null) => ({ question, warning, confirm, busy, typed });
const view = (tool: ToolView["tool"], title: string, over: Partial<ToolView> = {}): ToolView => ({ tool, id: null, agencyId: null, title, subtitle: null, logo: null, badge: null, note: null, search: null, filters: [], add: null, sections: [], rows: [], next: null, empty: null, site: [], form: null, ...over });
const row = (id: string, title: string, over: Partial<ToolRow> = {}): ToolRow => ({ id, title, logo: null, badge: null, lines: [], more: [], open: null, ...over });
const logo = (initials: string) => ({ uri: null, initials });
const field = (key: string, label: string, value: string, kind: string, over: Partial<ToolForm["sections"][number]["fields"][number]> = {}) => ({ key, label, value, hint: null, kind, max: 400, choices: [], set: null, when: null, ...over });
const SEARCH = { label: "Caută un portal", placeholder: "Caută un portal" };
const ACTIVE = { label: "Activ", tone: "success" };
const OFF = { label: "Dezactivat", tone: "muted" };
const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const found = <T extends { title: string }>(rows: T[], search: string | undefined) => rows.filter((entry) => !search?.trim() || fold(entry.title).includes(fold(search)));

/* What the made-up administrator changed during this visit. */
const state = {
  hubActive: true,
  hubKeys: [{ id: "k1", label: "hbex_a91c…", detail: "Cheie Exemplu Imobiliare · Activă · Ultima folosire: 2 ian. 2027, 08:40 · 214 cereri" }],
  hubAccount: "CONT-4821",
  apiActive: true,
  apiVisible: false,
  apiMode: "approval",
  apiKeys: [
    { id: "a1", label: "hbpk_live_…7c2e", detail: "Activă · Ultima folosire: 2 ian. 2027, 09:12", active: true },
    { id: "a2", label: "hbpk_test_…41bd", detail: "Revocată · Ultima folosire: 14 dec. 2026, 11:05", active: false },
  ],
  feedActive: true,
  feedPublic: false,
  feedKeys: [{ id: "f1", label: "hbpe_…9f3a", detail: "Ultima folosire: 2 ian. 2027, 07:55" }],
  googleMode: "selected",
  imospot: { to: "chei@portal-exemplu.invalid", from: "noreply@exemplu.invalid", cc: "suport@exemplu.invalid" },
};
const MODES: Record<string, string> = { off: "Oprit", selected: "Doar agențiile alese", on: "Pornit" };

function agencies(input: ToolAsk): ToolView {
  const rows = found(
    [row(AGENCY, "Agenția Exemplu", { open: { tool: "agency", id: null, agencyId: AGENCY } }), row(AGENCY_2, "Sud Demo Imobiliare", { open: { tool: "agency", id: null, agencyId: AGENCY_2 } }), row("00000000-0000-4000-8000-000000001002", "Vest Test Residence", { badge: { label: "Expirată", tone: "warning" }, open: { tool: "agency", id: null, agencyId: AGENCY } })],
    input.search,
  );
  return view("agencies", "Portaluri", {
    note: "Integrările cu portalurile se configurează exclusiv de aici, separat pentru fiecare agenție.",
    search: { label: "Caută o agenție", placeholder: "Caută o agenție" },
    rows,
    empty: { title: "Nicio agenție găsită", description: "Schimbă căutarea." },
    site: [{ label: "Portaluri pe site", note: "Cererile de activare ale agențiilor sunt în „Activări portaluri”. Pe site rămân conectarea conturilor, nomenclatoarele și mapările.", url: "https://exemplu.invalid/superadmin/portals" }],
  });
}
function agency(input: ToolAsk): ToolView {
  const to = (id: string) => ({ tool: "agency-portal" as const, id, agencyId: AGENCY });
  const rows = found(
    [
      row("exemplu-imobiliare", "Exemplu Imobiliare", { logo: logo("EI"), badge: state.hubActive ? ACTIVE : { label: "Neactivat", tone: "muted" }, lines: ["Anunțuri: 42 publicate · 1 cu eroare · 0 în așteptare"], open: to("exemplu-imobiliare") }),
      row("portal-doi", "Portal Exemplu Doi", { logo: logo("PD"), badge: { label: "Eroare", tone: "danger" }, lines: ["Ultima eroare: Cheia API a fost refuzată de portal.", "Anunțuri: 0 publicate · 12 cu eroare · 0 în așteptare"], open: to("exemplu-imobiliare") }),
      row("case-demo", "Case Demo", { logo: logo("CD"), badge: { label: "Neactivat", tone: "muted" }, open: to("exemplu-imobiliare") }),
      row("anunturi-test", "Anunțuri Test", { logo: logo("AT"), badge: ACTIVE, lines: ["Anunțuri: 18 publicate · 0 cu eroare · 2 în așteptare"], open: to("exemplu-imobiliare") }),
    ],
    input.search,
  );
  return view("agency", "Agenția Exemplu", { agencyId: AGENCY, subtitle: "Portaluri", search: SEARCH, rows, empty: { title: "Niciun portal găsit", description: "Schimbă căutarea." }, site: [{ label: "Setări portaluri pe site", note: "Publicarea ofertelor agenției pe portaluri și La Cheie rămân pe site.", url: "https://exemplu.invalid/superadmin/setari-portaluri" }] });
}
function hubForms(name: string | undefined): ToolForm | null {
  if (name === "connection")
    return {
      id: "connection",
      title: "Configurare Exemplu Imobiliare",
      note: "Un secret salvat nu se arată. Lasă câmpul gol ca să rămână cum este; completează-l ca să îl înlocuiești.",
      sections: [
        {
          title: "Date de conectare",
          fields: [
            field("account", "ID cont la portal", state.hubAccount, "text", { max: 200 }),
            field("api_key", "Cheie API emisă de portal", "", "secret", { max: 500, set: true, hint: "Salvat — completează pentru a-l înlocui" }),
            field("hook", "Secret webhook", "", "secret", { max: 500, set: false, hint: "Nesetat" }),
          ],
        },
      ],
      image: null,
      save: "Salvează",
      busy: "Se salvează…",
    };
  if (name === "key") return { id: "key", title: "Cheie nouă Exemplu Imobiliare", note: "Cheia se arată o singură dată, după generare.", sections: [{ title: "Cheie", fields: [field("label", "Nume cheie", "Cheie Exemplu Imobiliare", "text", { max: 80 })] }], image: null, save: "Generează cheia", busy: "Se generează…" };
  return null;
}
function agencyPortal(input: ToolAsk): ToolView {
  return view("agency-portal", "Exemplu Imobiliare", {
    id: "exemplu-imobiliare",
    agencyId: AGENCY,
    subtitle: "Agenția Exemplu",
    logo: logo("EI"),
    badge: state.hubActive ? ACTIVE : { label: "Neactivat", tone: "muted" },
    sections: [
      {
        title: "Stare",
        note: "Portal inventat, pentru exemplu.",
        items: [
          item("switch", state.hubActive ? "deactivate" : "activate", "Activat pentru agenție", {
            on: state.hubActive,
            detail: "Activarea pornește și trimiterile reale către portal; dezactivarea le oprește.",
            ask: state.hubActive ? ask("Dezactivezi portalul pentru agenție?", "Agenția nu va mai putea publica pe acest portal, iar trimiterile reale către el se opresc. Dezactivarea nu retrage automat anunțurile publicate.", "Dezactivează", "Se dezactivează…") : null,
          }),
          line("Conexiune", "Conectat"),
          line("Direcție", "Habitoo → portal"),
          line("Autentificare", "Cheie API emisă de portal, Cheie API emisă de Habitoo"),
          line("Ultima sincronizare", "2 ian. 2027, 08:40"),
          line("Anunțuri", "42 publicate · 1 cu eroare · 0 în așteptare"),
          line("Oferte eligibile", "57"),
        ],
      },
      {
        title: "Configurare",
        note: null,
        items: [
          line("ID cont la portal", state.hubAccount),
          line("Cheie API emisă de portal", "Setat"),
          line("Secret webhook", "Nesetat"),
          item("open", "connection", "Schimbă datele de conectare", { form: "connection", detail: "Secretele se pot înlocui, dar nu se arată." }),
          item("action", "test", "Testează conexiunea", { detail: "Trimite o cerere de verificare către portal." }),
          item("action", "disconnect", "Deconectează portalul", { danger: true, ask: ask("Deconectezi portalul?", "Credențialele salvate se șterg, cheile emise pentru portal se revocă și trimiterile se opresc.", "Deconectează", "Se deconectează…") }),
        ],
      },
      {
        title: "Chei Habitoo",
        note: null,
        items: [
          ...state.hubKeys.map((key) => item("key", "revoke", key.label, { mono: true, detail: key.detail, target: key.id, ask: ask("Revoci cheia?", "Portalul nu va mai putea citi ofertele cu această cheie. Poți genera oricând una nouă.", "Revocă", "Se revocă…") })),
          ...(state.hubKeys.length === 0 ? [text("no-keys", "Nicio cheie emisă.")] : []),
          item("open", "key", "Generează o cheie", { form: "key", detail: "Cheia se arată o singură dată." }),
        ],
      },
      { title: "Feed", note: null, items: [item("copy", "copy:feed", "Adresa feedului", { value: "https://exemplu.invalid/api/public/feed/exemplu-imobiliare", mono: true }), line("Feed", "Răspunde"), line("Oferte în feed", "57"), line("Agenți în feed", "4")] },
    ],
    site: [{ label: "Portalul pe site", note: "Conectarea contului (OAuth), nomenclatoarele, mapările, sloturile, limitele de promovări, contactele agenților și mediul Vrexa se fac pe site.", url: "https://exemplu.invalid/superadmin/portals" }],
    form: hubForms(input.form),
  });
}

function feed(input: ToolAsk): ToolView {
  const rows = found(
    [
      row("portal-exemplu", "Portal Exemplu", { logo: logo("PE"), badge: state.feedActive ? ACTIVE : OFF, lines: ["JSON + XML Kyero", `${state.feedKeys.length === 1 ? "o cheie activă" : `${state.feedKeys.length} chei active`}`], open: { tool: "feed-portal", id: "portal-exemplu", agencyId: null } }),
      row("index-demo", "Index Demo", { logo: logo("ID"), lines: ["JSON", "2 chei active"], open: { tool: "feed-portal", id: "portal-exemplu", agencyId: null } }),
      row("case-test", "Case Test", { logo: logo("CT"), badge: OFF, lines: ["JSON + XML PropertyBook", "0 chei active"], open: { tool: "feed-portal", id: "portal-exemplu", agencyId: null } }),
    ],
    input.search,
  );
  const form: ToolForm | null =
    input.form === "feed-new"
      ? {
          id: "feed-new",
          title: "Adaugă portal cu feed",
          note: "La salvare se creează și prima cheie de index, arătată o singură dată.",
          sections: [
            {
              title: "Portal",
              fields: [
                field("display_name", "Numele afișat", "", "text", { max: 100, hint: "ExempluImob.ro" }),
                field("slug", "Identificator", "", "slug", { max: 40, hint: "Litere mici, cifre și cratimă, de exemplu exempluimob" }),
                field("website", "Site-ul portalului", "", "url", { max: 300, hint: "https://exempluimob.ro" }),
                field("xml_enabled", "XML Kyero", "false", "switch"),
                field("propertybook_xml_enabled", "Oferă și feed XML PropertyBook", "false", "switch"),
                field("show_public", "Afișează public", "false", "switch"),
              ],
            },
          ],
          image: { label: "Siglă", hint: "Alege o imagine din galerie. Se trimite ca JPEG, de cel mult 2 MB.", current: null },
          save: "Adaugă portalul",
          busy: "Se adaugă…",
        }
      : null;
  return view("feed", "Portaluri cu feed", { search: SEARCH, add: { label: "Adaugă portal cu feed", form: "feed-new" }, rows, empty: { title: "Niciun portal găsit", description: "Schimbă căutarea." }, form });
}
function feedPortal(input: ToolAsk): ToolView {
  const revoke = (label: string) => ask(`Revoci ${label}?`, "Cheia și tokenurile de feed emise prin aceasta nu vor mai permite accesul. Asigură-te că portalul a primit și folosește o cheie nouă.", "Revocă", "Se revocă…");
  return view("feed-portal", "Portal Exemplu", {
    id: "portal-exemplu",
    subtitle: "Portaluri cu feed",
    logo: logo("PE"),
    badge: state.feedActive ? ACTIVE : OFF,
    sections: [
      {
        title: "Portal",
        note: null,
        items: [
          item("switch", state.feedActive ? "inactive" : "active", "Activ", { on: state.feedActive, detail: "Dezactivat, portalul nu mai citește indexul și nu mai primește chei." }),
          item("switch", state.feedPublic ? "hide-public" : "show-public", "Afișează public", { on: state.feedPublic, detail: "Portalul apare pe paginile publice Habitoo." }),
          line("Formate", "JSON + XML Kyero"),
          item("copy", "copy:index", "Adresa indexului", { value: "https://exemplu.invalid/api/public/feed/portal-exemplu/index/{indexKey}", mono: true }),
          item("open", "description", "Descrierea publică", { form: "description", detail: "Portal inventat, folosit numai ca exemplu." }),
        ],
      },
      {
        title: "Chei de index",
        note: null,
        items: [
          ...state.feedKeys.map((key) => item("key", "revoke", key.label, { mono: true, detail: key.detail, target: key.id, ask: revoke(key.label) })),
          text("no-legacy", "Fără cheie din secrete."),
          ...(state.feedKeys.length === 0 ? [text("no-keys", "Nicio cheie nouă activă.")] : []),
          item("action", "generate", "Generează cheie nouă", { detail: "Cheia se arată o singură dată.", refusal: state.feedActive ? null : "Portalul este dezactivat." }),
        ],
      },
    ],
    form: input.form === "description" ? { id: "description", title: "Descrierea publică Portal Exemplu", note: "Apare pe pagina publică a portalului. Goală = textul obișnuit.", sections: [{ title: "Descriere", fields: [field("public_description", "Descriere publică", "Portal inventat, folosit numai ca exemplu.", "multiline", { max: 3000 })] }], image: null, save: "Salvează", busy: "Se salvează…" } : null,
  });
}

const apiLine = () => `portal-proba · API · ${state.apiActive ? "Activ" : "Dezactivat"} · 120/min${state.apiMode === "portal_confirmation" ? " · Cu confirmarea portalului" : ""}${state.apiVisible ? "" : " · Ascuns agențiilor"}`;
const ACTIVATION = [
  { value: "approval", label: "Direct de agenție, fără aprobare" },
  { value: "portal_confirmation", label: "Cu confirmarea portalului" },
];
function apiForm(editing: boolean): ToolForm {
  const when = { key: "activation_mode", value: "portal_confirmation" };
  return {
    id: editing ? "api-edit" : "api-new",
    title: editing ? "Editează portalul" : "Adaugă portal API",
    note: editing ? "Identificator: portal-proba" : null,
    sections: [
      {
        title: "Portal",
        fields: [
          field("display_name", "Nume", editing ? "Portal Probă" : "", "text", { max: 100 }),
          ...(editing ? [] : [field("slug", "Identificator", "", "slug", { max: 40, hint: "Litere mici, cifre și cratimă" })]),
          field("website", "Site", editing ? "https://portal-proba.invalid" : "", "url", { max: 300 }),
          field("integration_mode", "Mod de integrare", "api", "choice", { choices: [{ value: "feed", label: "Feed" }, { value: "api", label: "API" }, { value: "both", label: "Feed + API" }] }),
          field("rate_limit_per_minute", "Cereri pe minut / cheie", "120", "number", { max: 6 }),
          field("active", "Activ", editing ? String(state.apiActive) : "true", "switch"),
          field("xml_enabled", "XML Kyero", "false", "switch"),
          field("propertybook_xml_enabled", "Oferă și feed XML PropertyBook", "false", "switch"),
          field("show_public", "Afișează public", "false", "switch"),
          field("agency_visible", "Vizibil agențiilor", editing ? String(state.apiVisible) : "true", "switch", { hint: "Nebifat = portal în probe: nu apare la agenții, pe site, în aplicația de telefon sau la Habi. Partner API funcționează." }),
          field("activation_mode", "Activare", editing ? state.apiMode : "approval", "choice", { choices: ACTIVATION }),
        ],
      },
      {
        title: "Ce vede agenția înainte să ceară activarea",
        fields: [
          field("account_url", "Link de creare a contului", "", "url", { max: 500, when }),
          field("rule_cost", "Cost", "", "text", { when }),
          field("rule_limit", "Limită (text)", "", "text", { when }),
          field("listing_limit", "Limita de anunțuri (gol = fără limită)", "", "number", { max: 6, when }),
          field("sector_required", "Sectorul este obligatoriu la anunțurile din București", "false", "switch", { when }),
          field("activation_steps", "Pași de activare (unul pe rând, maximum 6; gol = textul obișnuit)", "", "multiline", { max: 2600, when }),
        ],
      },
    ],
    image: { label: "Siglă", hint: "Alege o imagine din galerie. Se trimite ca JPEG, de cel mult 2 MB.", current: null },
    save: "Salvează",
    busy: "Se salvează…",
  };
}
function api(input: ToolAsk): ToolView {
  const rows = found(
    [
      row("portal-proba", "Portal Probă", { logo: logo("PP"), badge: state.apiActive ? ACTIVE : OFF, lines: [apiLine()], open: { tool: "api-portal", id: "portal-proba", agencyId: null } }),
      row("anunturi-demo", "Anunțuri Demo", { logo: logo("AD"), badge: ACTIVE, lines: ["anunturi-demo · Feed + API · Activ · 240/min"], open: { tool: "api-portal", id: "portal-proba", agencyId: null } }),
      row("case-exemplu", "Case Exemplu", { logo: logo("CE"), badge: OFF, lines: ["case-exemplu · FEED · Dezactivat · 120/min · Cu confirmarea portalului"], open: { tool: "api-portal", id: "portal-proba", agencyId: null } }),
    ],
    input.search,
  );
  return view("api", "Portaluri API", {
    search: SEARCH,
    add: { label: "Adaugă portal API", form: "api-new" },
    sections: [{ title: "Jurnal", note: null, items: [item("open", "logs", "Jurnal cereri · ultimele 7 zile", { open: { tool: "api-logs", id: null, agencyId: null } })] }],
    rows,
    empty: { title: "Niciun portal găsit", description: "Schimbă căutarea." },
    form: input.form === "api-new" ? apiForm(false) : null,
  });
}
function apiPortal(input: ToolAsk): ToolView {
  const environment = input.filters?.["environment"] === "test" ? "test" : "live";
  const can = state.apiActive ? null : "Activează modul API pentru portal.";
  return view("api-portal", "Portal Probă", {
    id: "portal-proba",
    subtitle: apiLine(),
    logo: logo("PP"),
    badge: state.apiActive ? ACTIVE : OFF,
    filters: [{ key: "environment", label: "Mediul webhook", kind: "choice", value: environment, choices: [{ value: "live", label: "Live" }, { value: "test", label: "Test · Demo" }] }],
    sections: [
      {
        title: "Portal",
        note: null,
        items: [
          line("Identificator", "portal-proba"),
          line("Site", "https://portal-proba.invalid"),
          line("Mod de integrare", "API"),
          line("Cereri pe minut / cheie", "120"),
          line("Activ", state.apiActive ? "Da" : "Nu"),
          line("Vizibil agențiilor", state.apiVisible ? "Da" : "Nu"),
          line("Afișează public", "Nu"),
          line("Activare", ACTIVATION.find((choice) => choice.value === state.apiMode)?.label ?? ""),
          item("open", "edit", "Editează portalul", { form: "api-edit" }),
        ],
      },
      {
        title: "Chei API",
        note: null,
        items: [
          ...state.apiKeys.map((key) => item("key", "revoke", key.label, { mono: true, detail: key.detail, target: key.id, ask: key.active ? ask("Revoci cheia API?", "Portalul nu va mai putea folosi această cheie. Feedurile și celelalte chei rămân neschimbate.", "Revocă", "Se revocă…") : null })),
          item("action", "generate-test", "Generează cheie de test", { detail: "Cheia se arată o singură dată.", refusal: can }),
          item("action", "generate-live", "Generează cheie live", { detail: "Cheia se arată o singură dată.", refusal: can }),
        ],
      },
      {
        title: `Webhooks · ${environment === "test" ? "Test · Demo" : "Live"}`,
        note: null,
        items:
          environment === "test"
            ? [text("hook-none", "Webhook neconfigurat.")]
            : [
                line("Adresă", "https://portal-proba.invalid/habitoo/webhook"),
                line("Stare", "Activ · 0 eșecuri consecutive"),
                line("Ultimul succes", "2 ian. 2027, 09:10"),
                item("action", "webhook-test", "Trimite test"),
                item("action", "webhook-reactivate", "Reactivează"),
                item("line", "delivery:1", "listing.upserted · seq 4812", { value: "HTTP 200 · 182 ms · încercarea 1 · 2 ian. 2027, 09:10" }),
                item("line", "delivery:2", "listing.withdrawn · seq 4811", { value: "HTTP 200 · 204 ms · încercarea 1 · 2 ian. 2027, 08:52" }),
              ],
      },
      {
        title: "Mediu de test · Demo",
        note: null,
        items: [
          item("line", "activity:1", "GET /listings · 200", { value: "2 ian. 2027, 09:02", mono: true }),
          item("line", "activity:2", "POST /leads · 201", { value: "2 ian. 2027, 08:47", mono: true }),
          item("action", "sandbox-reset", "Resetează datele demo", { refusal: can, ask: ask("Resetezi datele demo?", "Se restaurează cele 12 anunțuri și cei 2 agenți demo pentru acest portal. Lead-urile, mesajele și statisticile de test se șterg; datele reale rămân neschimbate.", "Resetează", "Se resetează…") }),
        ],
      },
      {
        title: "Mai multe",
        note: null,
        items: [
          item("open", "logs", "Jurnalul cererilor acestui portal", { open: { tool: "api-logs", id: "portal-proba", agencyId: null } }),
          item("action", "delete", "Șterge definitiv portalul", {
            danger: true,
            ask: ask("Ștergi definitiv Portal Probă?", "Portalul dispare din index, din feeduri și din lista de portaluri a anunțurilor. Leadurile deja primite, jurnalul de audit și jurnalul de cereri API rămân. Acțiunea nu poate fi anulată. Se șterg: Agenții cu portalul activat: 3 · Anunțuri bifate: 41 · Chei: 2.", "Șterge definitiv", "Se șterge…", "portal-proba"),
          }),
        ],
      },
    ],
    form: input.form === "api-edit" ? apiForm(true) : null,
  });
}
function apiLogs(input: ToolAsk): ToolView {
  const status = input.filters?.["status"] ?? "";
  const all = [
    row("l1", "GET /listings", { badge: { label: "200", tone: "success" }, lines: ["2 ian. 2027, 09:12 · 84 ms", "portal-proba · hbpk_live_"] }),
    row("l2", "POST /leads", { badge: { label: "201", tone: "success" }, lines: ["2 ian. 2027, 09:02 · 131 ms", "portal-proba · hbpk_live_"] }),
    row("l3", "GET /changes", { badge: { label: "429", tone: "warning" }, lines: ["2 ian. 2027, 08:58 · 6 ms", "anunturi-demo · hbpk_live_"] }),
    row("l4", "GET /listings/{id}", { badge: { label: "404", tone: "warning" }, lines: ["2 ian. 2027, 08:41 · 22 ms", "portal-proba · hbpk_test_", "Verificare limită indisponibilă · cerere permisă"] }),
    row("l5", "POST /statistics", { badge: { label: "500", tone: "danger" }, lines: ["2 ian. 2027, 08:12 · 903 ms", "anunturi-demo · hbpk_live_"] }),
  ].filter((entry) => !status || entry.badge?.label === status);
  return view("api-logs", "Jurnal cereri · ultimele 7 zile", {
    id: input.id ?? null,
    subtitle: `${all.length} cereri · pagina 1`,
    search: { label: "Cale exactă", placeholder: "Cale exactă" },
    filters: [
      { key: "portal", label: "Portal", kind: "choice", value: input.filters?.["portal"] ?? input.id ?? "all", choices: [{ value: "all", label: "Toate" }, { value: "portal-proba", label: "Portal Probă" }, { value: "anunturi-demo", label: "Anunțuri Demo" }] },
      { key: "status", label: "Status", kind: "number", value: status, choices: [] },
    ],
    rows: all,
    empty: { title: "Nicio cerere în această perioadă", description: "Schimbă filtrele." },
  });
}

function emailForm(id: string, title: string, note: string, values: { to: string; from: string; cc: string }): ToolForm {
  return { id, title, note, sections: [{ title: "E-mail", fields: [field("to", "Destinația cererilor", values.to, "email", { max: 200 }), field("from", "Expeditor", values.from, "email", { max: 200 }), field("cc", "Adresă de copie (Cc)", values.cc, "email", { max: 200 })] }], image: null, save: "Salvează", busy: "Se salvează…" };
}
function settings(input: ToolAsk): ToolView {
  const emails = (title: string, note: string, form: string, values: { to: string; from: string; cc: string }) => ({
    title,
    note,
    items: [line("Destinația cererilor", values.to || "—"), line("Expeditor", values.from), line("Adresă de copie (Cc)", values.cc || "—"), item("open", form, "Schimbă adresele", { form })],
  });
  const form: ToolForm | null =
    input.form === "google"
      ? { id: "google", title: "Postări pe Google", note: "Hotărăște cine vede cardul „Profilul Google al agenției” în Setări → Promovare. Lista agențiilor alese se schimbă pe site; de aici se schimbă numai felul.", sections: [{ title: "Cine vede cardul", fields: [field("mode", "Postări pe Google", state.googleMode, "choice", { choices: Object.entries(MODES).map(([value, label]) => ({ value, label })) })] }], image: null, save: "Salvează", busy: "Se salvează…" }
      : input.form === "key-request:imospot"
        ? emailForm("key-request:imospot", "Cereri de cheie Portal Exemplu", "Emailul trimis automat către Portal Exemplu când aprobi activarea unei agenții.", state.imospot)
        : null;
  return view("settings", "Setări portaluri", {
    note: "Setări globale ale portalurilor.",
    sections: [
      {
        title: "Postări pe Google",
        note: "Hotărăște cine vede cardul „Profilul Google al agenției” în Setări → Promovare. Cât e oprit, cardul nu apare nicăieri.",
        items: [line("Acum", MODES[state.googleMode] ?? ""), ...(state.googleMode === "selected" ? [line("Agenții alese", "3")] : []), item("open", "google", "Schimbă setarea", { form: "google" })],
      },
      { title: "IP fix pentru portaluri", note: "Unele portaluri primesc cererile prin releul cu IP fix.", items: [line("Stare", "Răspunde · Ultima verificare: 2 ian. 2027, 09:00"), item("action", "relay-check", "Verifică", { detail: "Întreabă releul ce IP de ieșire folosește." })] },
      emails("Cereri de cheie Portal Exemplu", "Emailul trimis automat către Portal Exemplu când aprobi activarea unei agenții.", "key-request:imospot", state.imospot),
      emails("Cereri de activare Case Demo", "Emailul trimis automat către Case Demo când o agenție solicită activarea. Cât timp destinația e goală, nu se trimite nimic.", "key-request:imospot", { to: "", from: "noreply@exemplu.invalid", cc: "" }),
    ],
    site: [{ label: "Setări portaluri pe site", note: "Mesajele nepotrivite și cele blocate, La Cheie, agențiile alese pentru Google și publicarea ofertelor unei agenții se lucrează pe site.", url: "https://exemplu.invalid/superadmin/setari-portaluri" }],
    form,
  });
}

function logs(input: ToolAsk): ToolView {
  const f = input.filters ?? {};
  const pick = (key: string, label: string, choices: { value: string; label: string }[]) => ({ key, label, kind: "choice", value: f[key] ?? "all", choices: [{ value: "all", label: `${label}: toate` }, ...choices] });
  const entry = (n: number, portal: string, operation: string, ok: boolean, ref: string, summary: string, agencyName: string) =>
    row(`log-${n}`, `${portal} · ${operation}`, {
      badge: ok ? { label: "Reușit", tone: "success" } : { label: "Eroare", tone: "danger" },
      lines: [`2 ian. 2027, 0${9 - (n % 4)}:${String(58 - n * 3).padStart(2, "0")} · ${agencyName}`, `Anunțul ${ref}`, summary],
      more: [
        { label: "Stare", value: ok ? "Reușit" : "Eroare (VALIDATION_ERROR)" },
        { label: "HTTP", value: ok ? "200" : "422" },
        { label: "Durată", value: `${180 + n * 37} ms` },
        { label: "ID extern", value: ok ? `EX-${8000 + n}` : "—" },
        { label: "Mediu", value: "live" },
        { label: "Răspunsul portalului", value: ok ? '{\n  "id": "EX-8001",\n  "status": "published",\n  "authorization": "••••••"\n}' : '{\n  "error": "price is required",\n  "token": "••••••"\n}' },
      ],
    });
  const all = [
    entry(1, "Exemplu Imobiliare", "publish", true, "HB-1042", "HTTP 200 · ID extern EX-8001", "Agenția Exemplu"),
    entry(2, "Portal Exemplu Doi", "update", false, "HB-1040", "price is required", "Agenția Exemplu"),
    entry(3, "Anunțuri Test", "withdraw", true, "HB-0977", "HTTP 200", "Sud Demo Imobiliare"),
    entry(4, "Exemplu Imobiliare", "test_connection", true, "HB-1042", "HTTP 200", "Sud Demo Imobiliare"),
    entry(5, "Case Demo", "publish", false, "HB-1011", "Cheia API a fost refuzată de portal.", "Vest Test Residence"),
  ].filter((r) => (f["status"] === "error" ? r.badge?.label === "Eroare" : f["status"] === "success" ? r.badge?.label === "Reușit" : true));
  return view("logs", "Jurnal portaluri", {
    note: "Operațiile cu portalurile imobiliare, pentru toate agențiile. Doar citire.",
    subtitle: `${all.length} înregistrări · pagina 1 din 1`,
    search: { label: "Referința anunțului", placeholder: "Referință anunț" },
    filters: [
      pick("org", "Agenție", [{ value: AGENCY, label: "Agenția Exemplu" }, { value: AGENCY_2, label: "Sud Demo Imobiliare" }]),
      pick("portal", "Portal", [{ value: "exemplu-imobiliare", label: "Exemplu Imobiliare" }, { value: "portal-doi", label: "Portal Exemplu Doi" }]),
      pick("operation", "Acțiune", [{ value: "publish", label: "publish" }, { value: "update", label: "update" }, { value: "withdraw", label: "withdraw" }]),
      pick("status", "Stare", [{ value: "success", label: "Reușit" }, { value: "error", label: "Eroare" }]),
      pick("period", "Perioadă", [{ value: "today", label: "Azi" }, { value: "7d", label: "Ultimele 7 zile" }, { value: "30d", label: "Ultimele 30 de zile" }]),
      { key: "completare", label: "Erorile de completare a anunțurilor", kind: "choice", value: f["completare"] === "1" ? "1" : "0", choices: [{ value: "0", label: "Ascunse" }, { value: "1", label: "Arătate" }] },
    ],
    rows: all,
    empty: { title: "Nicio operațiune", description: "Nu există înregistrări pentru filtrele alese." },
  });
}
function immoflux(): ToolView {
  return view("immoflux", "Importuri IMMOFLUX", {
    note: "Istoricul preluărilor de anunțuri din IMMOFLUX, pe agenții.",
    rows: [
      row("i1", "Agenția Exemplu", { badge: { label: "În curs (pagina 3/7)", tone: "warning" }, lines: ["2 ian. 2027, 08:30 · pornit de Sorin Admin", "Importate 48 · Existente 12 · Erori 1 · Poze eșuate 3/412"], more: [{ label: "#5012 (HB-2201)", value: "Localitatea nu a fost recunoscută: „Exemplu de Sus”." }] }),
      row("i2", "Sud Demo Imobiliare", { badge: { label: "Finalizat", tone: "success" }, lines: ["29 dec. 2026, 14:05 · pornit de Sorin Admin", "Importate 131 · Existente 0 · Erori 0 · Poze eșuate 0/1180", "Coduri nemapate: T9, B4"] }),
      row("i3", "Vest Test Residence", { badge: { label: "Completare · Eșuat", tone: "danger" }, lines: ["21 dec. 2026, 10:12 · pornit de Sorin Admin", "Importate 0 · Existente 57 · Erori 2 · Poze eșuate 0/0"], more: [{ label: "Ultima eroare", value: "IMMOFLUX nu a răspuns la timp." }] }),
    ],
    empty: { title: "Niciun import încă", description: "Pornește un import din pagina agenției de pe site, secțiunea „Import IMMOFLUX”." },
    site: [{ label: "Agențiile pe site", note: "Un import se pornește din pagina agenției de pe site, unde se află și tokenul IMMOFLUX.", url: "https://exemplu.invalid/superadmin/agencies" }],
  });
}

export function samplePortalTool(input: ToolAsk): ToolView {
  switch (input.tool) {
    case "agencies":
      return agencies(input);
    case "agency":
      return agency(input);
    case "agency-portal":
      return agencyPortal(input);
    case "feed":
      return feed(input);
    case "feed-portal":
      return feedPortal(input);
    case "api":
      return api(input);
    case "api-portal":
      return apiPortal(input);
    case "api-logs":
      return apiLogs(input);
    case "settings":
      return settings(input);
    case "logs":
      return logs(input);
    case "immoflux":
      return immoflux();
  }
}

const secret = (title: string, extra: ToolSecret["extra"] = []): ToolSecret => ({ title, warning: "Nu va mai fi afișată", note: "Păstrează cheia în siguranță înainte de a închide această fereastră.", value: EXAMPLE_KEY, extra, copy: "Copiază", copied: "Copiat", close: "Am copiat cheia, închide" });

export function samplePortalToolAct(input: ToolRequest): ToolAct {
  const ask = { tool: input.tool, ...(input.id ? { id: input.id } : {}), ...(input.agencyId ? { agencyId: input.agencyId } : {}), ...(input.filters ? { filters: input.filters } : {}) };
  const done = (message: string, key: ToolSecret | null = null): ToolAct => ({ done: true, message, gone: false, view: samplePortalTool(ask), secret: key });
  const values = input.values ?? {};
  switch (`${input.tool}:${input.action}`) {
    case "agency-portal:activate":
      state.hubActive = true;
      return done("Portalul este activat pentru agenție: își poate publica singură ofertele.");
    case "agency-portal:deactivate":
      state.hubActive = false;
      return done("Portalul a fost dezactivat pentru agenție.");
    case "agency-portal:connection":
      state.hubAccount = values["account"] ?? state.hubAccount;
      return done("Configurarea portalului a fost salvată.");
    case "agency-portal:test":
      return done("Conexiunea a fost verificată cu portalul.");
    case "agency-portal:disconnect":
      state.hubKeys = [];
      return done("Portalul a fost deconectat, iar cheile emise au fost revocate.");
    case "agency-portal:key":
      state.hubKeys = [...state.hubKeys, { id: `k${state.hubKeys.length + 2}`, label: "hbex_0000…", detail: `${values["label"] ?? "Cheie"} · Activă · Ultima folosire: Nefolosită încă · 0 cereri` }];
      return done("Cheia a fost generată.", secret("Cheia nouă Exemplu Imobiliare"));
    case "agency-portal:revoke":
      state.hubKeys = state.hubKeys.filter((key) => key.id !== input.target);
      return done("Cheia a fost revocată.");
    case "feed:feed-new":
      return done("Portalul a fost adăugat.", secret("Cheia nouă"));
    case "feed-portal:active":
    case "feed-portal:inactive":
      state.feedActive = input.action === "active";
      return done("Portalul a fost actualizat.");
    case "feed-portal:show-public":
    case "feed-portal:hide-public":
      state.feedPublic = input.action === "show-public";
      return done("Portalul a fost actualizat.");
    case "feed-portal:description":
      return done("Descrierea publică a fost salvată.");
    case "feed-portal:generate":
      state.feedKeys = [...state.feedKeys, { id: `f${state.feedKeys.length + 2}`, label: "hbpe_…0000", detail: "Ultima folosire: Nefolosită încă" }];
      return done("Cheia a fost generată.", secret("Cheia nouă"));
    case "feed-portal:revoke":
      state.feedKeys = state.feedKeys.filter((key) => key.id !== input.target);
      return done("Cheia a fost revocată.");
    case "api:api-new":
      return done("Portalul API a fost adăugat.");
    case "api-portal:api-edit":
      state.apiActive = values["active"] !== "false";
      state.apiVisible = values["agency_visible"] === "true";
      state.apiMode = values["activation_mode"] === "portal_confirmation" ? "portal_confirmation" : "approval";
      return done("Portalul a fost salvat.");
    case "api-portal:generate-test":
    case "api-portal:generate-live": {
      const live = input.action === "generate-live";
      state.apiKeys = [{ id: `a${state.apiKeys.length + 2}`, label: `hbpk_${live ? "live" : "test"}_…0000`, detail: "Activă · Ultima folosire: Nefolosită încă", active: true }, ...state.apiKeys];
      return done("Cheia a fost generată.", secret("Cheia API nouă"));
    }
    case "api-portal:revoke":
      state.apiKeys = state.apiKeys.map((key) => (key.id === input.target ? { ...key, active: false, detail: key.detail.replace("Activă", "Revocată") } : key));
      return done("Cheia API a fost revocată.");
    case "api-portal:webhook-test":
    case "api-portal:webhook-reactivate":
      return done("Acțiunea webhook a fost procesată.");
    case "api-portal:sandbox-reset":
      return done("Datele demo au fost resetate.");
    case "api-portal:delete":
      return { done: true, message: "Portalul Portal Probă a fost șters definitiv.", gone: true, view: null, secret: null };
    case "settings:relay-check":
      return done("IP primit: 192.0.2.10 — corect");
    case "settings:google":
      state.googleMode = values["mode"] ?? state.googleMode;
      return done("Setarea „Postări pe Google” a fost salvată.");
    case "settings:key-request:imospot":
      state.imospot = { to: values["to"] ?? "", from: values["from"] ?? "", cc: values["cc"] ?? "" };
      return done("Setările Portal Exemplu au fost salvate.");
  }
  return { done: false, message: "Nu ai schimbat nimic.", gone: false, view: samplePortalTool(ask), secret: null };
}
