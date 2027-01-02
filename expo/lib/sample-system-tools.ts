// SA4 — made-up screens of the administrator's system tools, for the sample-data mode used in screenshots. Nothing
// here is a real agency, model setting, campaign, track or person: every name and figure is invented, and no action
// here changes or calls anything anywhere.
import type { AnyToolAct, AnyToolForm, AnyToolView, ToolAsk, ToolItem, ToolRequest, ToolRow, ToolView } from "./portal-tools";

type Tool = string;
const N = "00000000-0000-4000-8000-00000000";
const ID = { agency: `${N}f001`, agency2: `${N}f002`, agency3: `${N}f003`, track: `${N}f101`, track2: `${N}f102`, track3: `${N}f103`, request: `${N}f201`, request2: `${N}f202` };

const item = (kind: string, id: string, label: string, over: Partial<ToolItem> = {}): ToolItem => ({ kind, id, label, detail: null, value: null, on: false, danger: false, mono: false, ask: null, refusal: null, target: null, open: null, form: null, ...over });
const line = (label: string, value: string) => item("line", `line:${label}`, label, { value });
const text = (id: string, words: string, danger = false) => item("text", id, words, { danger });
const ask = (question: string, warning: string | null, confirm: string, busy: string) => ({ question, warning, confirm, busy, typed: null });
const ref = (tool: Tool, id: string | null = null) => ({ tool, id, agencyId: null }) as unknown as NonNullable<ToolItem["open"]>;
const open = (id: string, label: string, tool: Tool, target: string | null, detail: string | null = null) => item("open", id, label, { open: ref(tool, target), detail });
const formRow = (form: string, label: string, detail: string | null = null) => item("open", `form:${form}`, label, { form, detail });
const action = (id: string, label: string, over: Partial<ToolItem> = {}) => item("action", id, label, over);
const flip = (id: string, label: string, on: boolean, target: string, detail: string | null = null) => item("switch", id, label, { on, detail, target: `${target}:${on ? "off" : "on"}` });
const view = (tool: Tool, title: string, over: Partial<AnyToolView> = {}): AnyToolView => ({ tool: tool as ToolView["tool"], id: null, agencyId: null, title, subtitle: null, logo: null, badge: null, note: null, search: null, filters: [], add: null, sections: [], rows: [], next: null, empty: null, site: [], form: null, html: null, ...over });
const row = (id: string, title: string, over: Partial<ToolRow> = {}): ToolRow => ({ id, title, logo: null, badge: null, lines: [], more: [], open: null, ...over });
const field = (key: string, label: string, value: string, kind: string, max = 400, over: Partial<AnyToolForm["sections"][number]["fields"][number]> = {}) => ({ key, label, value, hint: null, kind, max, choices: [], set: null, when: null, ...over });
const form = (id: string, title: string, fields: ReturnType<typeof field>[], over: Partial<AnyToolForm> = {}): AnyToolForm => ({ id, title, note: null, sections: [{ title: "", fields }], image: null, save: "Salvează", busy: "Se salvează…", ask: null, ready: false, ...over });
const site = (label: string, note: string, path: string) => ({ label, note, url: `https://exemplu.invalid${path}` });
const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const found = <T extends { title: string }>(rows: T[], search: string | undefined) => rows.filter((entry) => !search?.trim() || fold(entry.title).includes(fold(search)));

const RULE = "Actele de identitate și contractele rămân întotdeauna pe Gemini, indiferent de alegere. Cu Muse pornit, Gemini este rezerva la erori trecătoare. Schimbarea se aplică în cel mult un minut, fără publicare.";
const FEATURES: [string, string, string][] = [
  ["ai_assistant", "Habi – asistentul AI", "Habi, asistentul din bula din colț: întrebări despre datele agenției, acțiuni cu aprobare și texte de marketing."],
  ["ai_crm", "Instrumente AI pentru clienți", "Rezumatul clientului, dublurile posibile, verificarea contractelor și datele de prospectare."],
  ["ai_marketing", "Texte AI de marketing", "„Corectează cu AI”, variantele de text, fila Marketing a proprietății și subtitrările video."],
  ["ai_media", "Studio AI", "Îmbunătățirea fotografiilor, video din poză și imagini de marketing."],
  ["ai_video_voice", "Voce AI în video", "Narațiune în română pentru videoclipurile proprietăților."],
  ["ai_floor_planner", "Floor Planner", "Plan 3D al apartamentului, generat din schița cadastrală."],
];
const MODELS: [string, string, string][] = [
  ["fast", "Model rapid (Gemini)", "model-rapid-exemplu"], ["standard", "Model standard (Gemini)", "model-standard-exemplu"], ["fallback", "Model rezervă (Mistral)", "model-rezerva-exemplu"],
  ["image", "Model imagini (Gemini)", "model-imagini-exemplu"], ["video", "Model video (fal)", "model-video-exemplu"], ["voice", "Model voce (Gemini TTS)", "model-voce-exemplu"], ["floor_plan", "Floor Planner (Gemini)", "model-plan-exemplu"],
];
const PLANS: [string, string][] = [["solo", "Solo"], ["basic", "Basic"], ["pro", "Pro"], ["unlimited", "Unlimited"]];
const COSTS: [string, string][] = [["text_fast", "Text AI (model rapid)"], ["text_standard", "Text AI (model standard)"], ["marketing_image", "Imagine de marketing"], ["photo_video", "Video din poză"]];

/* What the made-up administrator changed during this visit. */
const state = {
  provider: "gemini", museModel: "", saved: { fast: "", standard: "", fallback: "", image: "", video: "", voice: "", floor_plan: "" } as Record<string, string>,
  plans: { solo: "50", basic: "300", pro: "1500", unlimited: "6000" } as Record<string, string>,
  costs: { text_fast: "1", text_standard: "2", marketing_image: "10", photo_video: "40" } as Record<string, string>,
  off: new Set<string>(["ai_video_voice"]), bonus: "0",
  tracks: [
    { id: ID.track, title: "Dimineață liniștită (exemplu)", style: "Calm", duration: "1:12", artist: "Artist de exemplu", license: "Pixabay Content License", active: true },
    { id: ID.track2, title: "Oraș în mișcare (exemplu)", style: "Modern", duration: "0:58", artist: "Habitoo AI", license: "Generat AI – ACE-Step (fal.ai)", active: false },
    { id: ID.track3, title: "Salon elegant (exemplu)", style: "Elegant", duration: "1:30", artist: "", license: "CC0 / domeniu public", active: true },
  ],
  collector: false, live: true, liveTimeout: "4000", postal: false, imported: false, requestOpen: true,
  minFee: "150", bands: "0; 150; 2,2\n15001; 330; 1,6\n30001; 580; 1,3",
};
export const sampleSystemDeletes = { track: 0 };

function ai(): AnyToolView {
  return view("ai", "Funcții AI", {
    note: "Toate funcțiile AI sunt pornite implicit, în limita creditelor AI lunare. Le poți opri sau reporni individual, pentru fiecare agenție.",
    sections: [
      { title: "Furnizori", note: null, items: [line("Gemini", "configurat"), line("fal", "configurat"), line("Mistral (rezervă)", "neconfigurat")] },
      {
        title: "Furnizor pentru text", note: null,
        items: [
          line("Furnizor", state.provider === "muse" ? "Muse" : "Gemini"), line("Model Muse (Meta Model API)", state.museModel || "muse-exemplu-1 (implicit)"), line("Cheia Muse", "neconfigurată"),
          text("muse-blocked", "Muse nu poate fi pornit încă: Cheia Meta Model API nu este configurată."), text("rule", RULE),
          formRow("provider", "Schimbă furnizorul pentru text"), action("test", "Testează modelul Muse", { target: "muse", detail: state.museModel || "muse-exemplu-1" }),
        ],
      },
      {
        title: "Modele AI", note: "Text: Google Gemini sau Muse (Meta), cu rezervă la erori trecătoare. Media: imagini și voce cu Gemini, video cu fal. Un câmp gol folosește modelul implicit.",
        items: [...MODELS.map(([slot, label, def]) => line(label, state.saved[slot] || `${def} (implicit)`)), formRow("models", "Editează modelele"), ...MODELS.map(([slot, label]) => action("test", `Testează: ${label}`, { target: slot }))],
      },
      {
        title: "Credite", note: "Credite AI lunare pe plan (și pentru agențiile în probă) și costul fiecărei acțiuni. Luna se resetează pe 1, ora României.",
        items: [
          ...PLANS.map(([key, label]) => line(`Plan ${label} (credite/lună)`, state.plans[key] ?? "")), formRow("credits", "Editează creditele pe plan"),
          ...COSTS.map(([key, label]) => line(label, state.costs[key] ?? "")), text("credits-note", "Textul AI se taxează pe apel. Scanarea actelor de identitate din Contracte nu consumă credite."), formRow("costs", "Editează costurile pe acțiune"),
        ],
      },
      {
        title: "Viteza lui Habi", note: "Ultimele 7 zile, toate agențiile. Prima literă se măsoară numai la răspunsurile scrise pe măsură ce vin.",
        items: [line("Până la prima literă — medie", "1,4 s"), line("Până la prima literă — cel mai lent", "6,2 s"), text("speed:first", "128 de răspunsuri măsurate."), line("Până la răspunsul întreg — medie", "5,8 s"), line("Până la răspunsul întreg — cel mai lent", "21,0 s"), text("speed:total", "140 de răspunsuri măsurate.")],
      },
      { title: "Agenții", note: null, items: [open("agencies", "Funcții și credite pe agenție", "ai-agencies", null, "3 agenții")] },
    ],
  });
}
function aiAgencies(input: ToolAsk): AnyToolView {
  const off = state.off.size;
  const rows = [
    row(ID.agency, "Agenția Demo Nord", { badge: off ? { label: off === 1 ? "1 oprită" : `${off} oprite`, tone: "neutral" } : { label: "Toate pornite", tone: "success" }, lines: ["Plan Basic · 84 din 300 credite folosite (28%)", ...(state.bonus !== "0" ? [`Bonus: ${state.bonus}`] : [])], open: ref("ai-agency", ID.agency) }),
    row(ID.agency2, "Exemplu Imobiliare SRL", { badge: { label: "Toate pornite", tone: "success" }, lines: ["Plan Pro · 1.210 din 1.500 credite folosite (81%)"], open: ref("ai-agency", ID.agency2) }),
    row(ID.agency3, "Casa de Probă", { badge: { label: "AI blocat", tone: "danger" }, lines: ["Plan Solo · 0 din 50 credite folosite (0%)"], open: ref("ai-agency", ID.agency3) }),
  ];
  const shown = found(rows, input.search);
  return view("ai-agencies", "Funcții și credite pe agenție", { subtitle: "Funcții AI", search: { label: "Caută agenție", placeholder: "Numele agenției" }, rows: shown, empty: shown.length ? null : { title: "Nicio agenție", description: "Nu am găsit agenții." } });
}
function aiAgency(): AnyToolView {
  return view("ai-agency", "Agenția Demo Nord", {
    id: ID.agency, subtitle: "Funcții AI",
    sections: [
      {
        title: "Funcții AI", note: null,
        items: [
          ...FEATURES.map(([key, label, detail]) => flip("feature", label, !state.off.has(key), key, detail)),
          action("all", "Pornește tot", { target: "all:on" }),
          action("all", "Oprește tot", { target: "all:off", ask: ask("Oprești toate funcțiile AI pentru Agenția Demo Nord?", "Agenții ei nu mai pot folosi nicio funcție AI până le pornești din nou.", "Oprește tot", "Se oprește…") }),
        ],
      },
      { title: "Credite AI", note: null, items: [line("Luna aceasta", "84/300 credite folosite."), line("Credite AI bonus (lunar, peste plan)", state.bonus), formRow("bonus", "Schimbă creditele bonus")] },
    ],
  });
}
function ads(input: ToolAsk): AnyToolView {
  const days = input.filters?.["days"] ?? "7";
  return view("ads", "Reclame", {
    note: `Cont de exemplu · 27.12.2026 – 02.01.2027 · sume în RON, zile în fusul contului (Europe/Bucharest)`,
    filters: [{ key: "days", label: "Perioadă", kind: "choice", value: days, choices: ["7", "14", "30", "90"].map((d) => ({ value: d, label: `${d} zile` })) }],
    sections: [
      { title: "De la afișare la conversie", note: "Câți oameni ajung la fiecare pas.", items: [line("Afișări", "4.210"), line("Clicuri", "312 · 7,41% din afișări"), line("Conversii", "9 · 2,88% din clicuri"), line("Cost", "486,20 RON"), line("Cost mediu pe clic", "1,56 RON"), line("Cost pe conversie", "54,02 RON")] },
      {
        title: "Ce numără Google drept conversie", note: "Acțiunile urmărite în cont și rezultatele lor în perioadă.",
        items: [line("Înscriere de exemplu", "9 · Principală — contează la optimizare"), text("conversions-note", "Sunt conversiile raportate de Google Ads, nu conturi verificate în Habitoo. Se numără doar vizitatorii care au acceptat cookie-urile de marketing.")],
      },
      { title: "Cuvinte-cheie", note: "Primele 15 după afișări: la ce căutări apare reclama și care aduc clicuri.", items: [line("crm imobiliar exemplu · Expresie", "1.820 afișări · 140 clicuri (7,69%) · 210,00 RON · 1,50 RON/clic · 5 conversii"), line("program agenție exemplu · Amplă", "960 afișări · 61 clicuri (6,35%) · 98,40 RON · 1,61 RON/clic · 2 conversii")] },
      { title: "Campanii", note: "Rezultatele fiecărei campanii în perioada aleasă.", items: [text("fetched", "Date citite din Google Ads la 2 ian. 2027, 18:05. Ultimele ore pot fi incomplete, iar conversiile pot apărea cu întârziere."), text("read-only", "Pagina arată numai rezultatele: campaniile se fac și se schimbă în contul Google Ads.")] },
    ],
    rows: [
      row("c1", "Campanie de exemplu — căutare", { badge: { label: "Activă", tone: "success" }, lines: ["Căutare · buget/zi 80,00 RON", "3.400 afișări · 270 clicuri (7,94%)", "410,00 RON · 8 conversii · cotă afișări 41,20%"] }),
      row("c2", "Campanie de exemplu — marcă", { badge: { label: "În pauză", tone: "neutral" }, lines: ["Căutare · buget/zi 20,00 RON", "810 afișări · 42 clicuri (5,19%)", "76,20 RON · 1 conversii · cotă afișări —"] }),
    ],
    site: [site("Graficele pe zile", "Afișările, clicurile și costul pe zile se văd pe site.", "/superadmin/reclame")],
  });
}
function music(input: ToolAsk): AnyToolView {
  const rows = state.tracks.map((t) => row(t.id, t.title, { badge: t.active ? { label: "Activă", tone: "success" } : { label: "Inactivă", tone: "neutral" }, lines: [`${t.style} · ${t.duration}${t.artist ? ` · ${t.artist}` : ""} · ${t.license}`], open: ref("music-item", t.id) }));
  const shown = found(rows, input.search);
  return view("music", "Muzică video", {
    note: "Piese disponibile agenților în generatorul video. Agenții nu pot descărca piesele separat.",
    add: { label: "Generează cu AI", form: "generate" }, rows: shown,
    empty: shown.length ? null : { title: "Nicio piesă încă", description: "Adaugă prima piesă din bibliotecă." },
    site: [site("Adaugă piese din fișiere", "Încărcarea fișierelor MP3 și a certificatelor se face pe site.", "/superadmin/muzica")],
  });
}
function musicItem(id: string | undefined): AnyToolView {
  const i = state.tracks.findIndex((t) => t.id === id);
  const t = state.tracks[i];
  if (!t) return view("music-item", "Piesa nu a fost găsită", { empty: { title: "Nu mai există", description: "Piesa nu a fost găsită." } });
  return view("music-item", t.title, {
    id: t.id, subtitle: "Muzică video", badge: t.active ? { label: "Activă", tone: "success" } : { label: "Inactivă", tone: "neutral" },
    sections: [
      { title: "Piesa", note: null, items: [line("Stil", t.style), line("Durată", t.duration), line("Artist", t.artist || "—"), line("Licență", t.license), line("Loc în listă", `${i + 1} din ${state.tracks.length}`), action("listen", "Ascultă", { detail: "Se deschide în playerul telefonului." })] },
      {
        title: "Acțiuni", note: null,
        items: [
          flip("active", "Activă", t.active, "active", "Agenții văd numai piesele active."), formRow("edit", "Editează piesa"),
          action("move", "Mută mai sus", { target: "up", refusal: i === 0 ? "Este prima din listă." : null }), action("move", "Mută mai jos", { target: "down", refusal: i === state.tracks.length - 1 ? "Este ultima din listă." : null }),
          action("delete", "Șterge piesa", { danger: true, ask: ask(`Ștergi piesa „${t.title}”?`, "Fișierul ei se șterge și el. Clipurile deja făcute își păstrează muzica.", "Șterge", "Se șterge…") }),
        ],
      },
    ],
  });
}
function nomenclature(input: ToolAsk): AnyToolView {
  const search = input.search?.trim() ?? "";
  const hits = search.length >= 2 ? [line("Localitatea Exemplu, Județul Demo", "sat · Comuna Exemplu · SIRUTA 999001 · cod poștal 990001"), line("Exemplu de Sus, Județul Demo", "sat · Comuna Exemplu · SIRUTA 999002")].map((h, n) => ({ ...h, id: `hit:${n}` })) : [];
  return view("nomenclature", "Nomenclator localități", {
    note: "Județele, UAT-urile și localitățile oficiale (INS). Date de referință: agenții le pot doar citi.",
    search: { label: "Caută o localitate", placeholder: "Numele localității" },
    sections: [
      ...(search ? [{ title: "Rezultatele căutării", note: search.length >= 2 ? null : "Scrie cel puțin două litere.", items: hits }] : []),
      {
        title: "Versiune și import", note: "Importul este idempotent: rulările repetate actualizează denumirile fără să creeze duplicate.",
        items: [line("Județe", "42 · 42 (inclusiv București)"), line("UAT-uri", "3.181 · municipii, orașe, comune"), line("Localități", "13.750 · localități componente, sate, sectoare"), line("Versiune nomenclator", "exemplu-2026"), line("Data importului", state.imported ? "2 ian. 2027, 18:10" : "12 nov. 2026, 10:00"),
          action("import", "Importă / actualizează", { ask: ask("Imporți nomenclatorul oficial?", "Denumirile se actualizează din sursa oficială, iar anunțurile fără cod de localitate sunt completate unde potrivirea este neambiguă. Poate dura un minut.", "Importă", "Se importă…") })],
      },
      { title: "Locații Imobiliare.ro", note: "Publicarea pe Imobiliare.ro cere o zonă exactă din lista lor. Aceste date se încarcă doar din fișierul primit de la portal.", items: [line("Înregistrări", "18.400"), line("Zone publicabile", "6.120"), line("Ultima încărcare", "3 oct. 2026, 12:30")] },
      { title: "Indice de preț al locuințelor (Eurostat)", note: "Serie trimestrială națională pentru România. Se sincronizează săptămânal automat.", items: [line("Total locuințe", "T1 2010 → T3 2026 · 67 valori"), line("Ultima rulare", "Deja la zi · 28 dec. 2026, 04:00 · 201 primite · 0 noi · 0 revizuite"), action("index-sync", "Sincronizează acum")] },
      {
        title: "Coduri poștale lipsă", note: "Completează codul poștal din adresa ofertei, în loturi de 25. Un cod introdus manual nu este niciodată înlocuit.",
        items: [...(state.postal ? [line("HB-EX01 Apartament de exemplu", "990001 · exact (nivel stradă) · Cod găsit din adresă")] : []), action("postal", "Completează un lot", { ask: ask("Completezi un lot de coduri poștale?", "Cel mult 25 de oferte, câte una pe secundă. Ține aplicația deschisă până se termină.", "Completează", "Se completează…") })],
      },
      {
        title: "Colector de anunțuri", note: "Sursele sunt oprite implicit. O sursă este parcursă doar după ce o activezi.",
        items: [flip("collector", "Sursă de exemplu", state.collector, "sursa-exemplu", "Pauză 5s · maxim 10 pagini pe rulare · 0 anunțuri urmărite"), text("collector-run:x", "Nu a rulat încă."), action("collector-run", "Rulează acum: Sursă de exemplu", { target: "sursa-exemplu", refusal: state.collector ? null : "Activează sursa înainte de a o rula.", ask: ask("Rulezi acum sursa Sursă de exemplu?", "Pornește o singură parcurgere, cu pauza și limitele sursei.", "Rulează", "Se rulează…") })],
      },
      {
        title: "Interogare live a portalurilor", note: "Sursele activate sunt întrebate în momentul rulării unei analize ACP.",
        items: [flip("live", "Portal de exemplu", state.live, "portal-exemplu", `Timp maxim ${state.liveTimeout} ms · rază 5 km · bandă de preț 40%`), text("live-last:x", "Răspunsuri 12 · fără rezultate 3 · expirate 1 · erori 0 · ultima interogare 1 ian. 2027, 11:20 (A răspuns)"), formRow("live:portal-exemplu", "Setările sursei Portal de exemplu")],
      },
    ],
    site: [site("Fișierul de locații Imobiliare.ro", "Fișierul primit de la portal se încarcă de pe calculator.", "/superadmin/nomenclator"), site("Joburi Apify și testul unei surse", "Colectările plătite și testul unei surse live se pornesc de pe site.", "/superadmin/nomenclator")],
  });
}
function calculator(): AnyToolView {
  const bands = state.bands.split("\n").map((b) => b.split(";").map((p) => p.trim()));
  return view("calculator", "Tarife calculator", {
    note: "Apar pe Acasă, la toate agențiile. O configurație greșită nu se salvează; dacă tarifele nu pot fi citite, cardul folosește valorile din ordin.",
    sections: [
      { title: "Grila onorariilor, fără TVA, pe prețul în lei", note: null, items: bands.map(([from, base, percent], n) => ({ ...line(`De la ${from} lei`, `${base} lei + ${percent}%`), id: `band:${n}` })) },
      { title: "Tarife", note: null, items: [line("Onorariu minim, lei", state.minFee), line("TVA, %", "21"), line("Arhivare, lei (fără TVA)", "45"), line("Intabulare persoană fizică, %", "0,15"), line("Intabulare firmă, %", "0,5")] },
      { title: "Sursa", note: null, items: [line("Sursa", "Ordin de exemplu"), line("Adresa sursei", "https://exemplu.invalid/ordin"), line("Ultima verificare", "2026-12-01")] },
      { title: "Acțiuni", note: null, items: [formRow("rates", "Editează tarifele"), action("reset", "Pune valorile din ordin", { ask: ask("Pui valorile din ordin în locul tarifelor salvate?", "Tarifele de acum se înlocuiesc la toate agențiile.", "Pune valorile din ordin", "Se salvează…") })] },
    ],
  });
}
function deletionRequests(): AnyToolView {
  return view("deletion-requests", "Cereri ștergere", {
    note: "Făcute din aplicația de telefon, din Cont → „Șterge contul”. Accesul este deja închis.",
    badge: state.requestOpen ? { label: "1 deschise", tone: "warning" } : null,
    sections: [
      {
        title: "Ana Exemplu · Agenția Demo Nord", note: null,
        items: [
          line("Stare", state.requestOpen ? "În așteptare" : "Anulată"), line("Fel", "Cont de agent"), { ...line("Cerută pe", "28 decembrie 2026"), id: "requested:1" }, { ...line("Termen", "27 ianuarie 2027"), id: "deadline:1" }, { ...line("E-mail", "ana.exemplu@agentie-demo.invalid"), id: "email:1" },
          ...(state.requestOpen ? [text("next:1", "Contul este închis. Se șterge automat înainte de 27 ianuarie 2027; datele trec la administratorul agenției."), action("cancel", "Anulează cererea", { target: ID.request, ask: ask("Anulezi cererea de ștergere a contului Ana Exemplu?", "Contul Ana Exemplu redevine activ și poate intra din nou. Anulează numai la cererea omului.", "Anulează cererea", "Se anulează…") })] : []),
        ].map((it, n) => (it.kind === "action" ? it : { ...it, id: `${it.id}:a${n}` })),
      },
      {
        title: "Dan Probă · Casa de Probă", note: null,
        items: [line("Stare", "Încheiată"), line("Fel", "Singurul administrator — închide agenția"), line("Cerută pe", "2 noiembrie 2026"), line("Termen", "2 decembrie 2026")].map((it, n) => ({ ...it, id: `${it.id}:b${n}` })),
      },
    ],
  });
}

function formOf(input: ToolAsk): AnyToolForm | null {
  const key = `${input.tool as Tool}:${input.form ?? ""}`;
  switch (key) {
    case "ai:provider":
      return form("provider", "Furnizor pentru text", [
        field("textProvider", "Furnizor pentru text", state.provider, "choice", 10, { choices: [{ value: "gemini", label: "Gemini" }, { value: "muse", label: "Muse" }], hint: RULE }),
        field("museModel", "Model Muse (Meta Model API)", state.museModel, "text", 100, { hint: "Numai modele din nivelul Standard: muse-exemplu-1, muse-exemplu-2. Modelele „contributor” sunt refuzate. Gol: muse-exemplu-1." }),
      ], { note: "Muse se poate porni numai cu cheie configurată, model acceptat și test reușit pentru acel model." });
    case "ai:models":
      return form("models", "Modele AI", MODELS.map(([slot, label, def]) => field(slot, label, state.saved[slot] ?? "", "text", 150, { hint: `Gol: ${def}.` })), { save: "Salvează modelele" });
    case "ai:credits":
      return form("credits", "Credite pe plan", PLANS.map(([k, label]) => field(k, `Plan ${label} (credite/lună)`, state.plans[k] ?? "", "number", 7)), { save: "Salvează creditele" });
    case "ai:costs":
      return form("costs", "Costuri pe acțiune", COSTS.map(([k, label]) => field(k, label, state.costs[k] ?? "", "number", 7)), { save: "Salvează creditele" });
    case "ai-agency:bonus":
      return form("bonus", "Credite AI bonus", [field("bonus", "Credite AI bonus (lunar, peste plan)", state.bonus, "number", 7)], { note: "Agenția Demo Nord" });
    case "music:generate":
      return form("generate", "Generează muzică cu AI", [
        field("title", "Titlu", "", "text", 120), field("style", "Stil", "", "choice", 40, { choices: ["Elegant", "Modern", "Corporate", "Calm", "Lux", "Energic"].map((s) => ({ value: s, label: s })) }),
        field("description", "Descriere (opțional)", "", "multiline", 300, { hint: "ex. pian calm pentru prezentarea unui apartament" }), field("durationSec", "Durata (secunde)", "60", "number", 3, { hint: "Între 15 și 120 de secunde." }),
      ], { note: "Muzica este întotdeauna instrumentală. Piesa apare inactivă în listă și o activezi după ce o asculți.", save: "Generează", busy: "Se generează… (poate dura un minut)", ask: ask("Generezi piesa cu AI?", "Generarea costă și poate dura un minut. Ține aplicația deschisă până se termină.", "Generează", "Se generează…") });
    case "music-item:edit": {
      const t = state.tracks.find((x) => x.id === input.id);
      return t ? form("edit", "Editează piesa", [field("title", "Titlu", t.title, "text", 120), field("style", "Stil", t.style, "choice", 40, { choices: ["Elegant", "Modern", "Corporate", "Calm", "Lux", "Energic"].map((s) => ({ value: s, label: s })) }), field("artist", "Artist", t.artist, "text", 120)]) : null;
    }
    case "nomenclature:live:portal-exemplu":
      return form("live:portal-exemplu", "Portal de exemplu", [field("timeoutMs", "Timp maxim (ms)", state.liveTimeout, "number", 5, { hint: "Între 500 și 20000." }), field("radiusKm", "Rază (km)", "5", "text", 6), field("priceBandPercent", "Bandă de preț (%)", "40", "number", 3)]);
    case "calculator:rates":
      return form("rates", "Tarifele din „Calculator rapid”", [field("bands", "Praguri", state.bands, "multiline", 1500, { hint: "Câte un prag pe rând: de la (lei); sumă de bază (lei); procent." }), field("minFee", "Onorariu minim, lei", state.minFee, "text", 20), field("vatPercent", "TVA, %", "21", "text", 20)], { save: "Salvează tarifele" });
    default:
      return null;
  }
}
function screen(input: ToolAsk): AnyToolView {
  switch (input.tool as Tool) {
    case "ai": return ai();
    case "ai-agencies": return aiAgencies(input);
    case "ai-agency": return aiAgency();
    case "ads": return ads(input);
    case "music": return music(input);
    case "music-item": return musicItem(input.id);
    case "nomenclature": return nomenclature(input);
    case "calculator": return calculator();
    default: return deletionRequests();
  }
}
export function sampleSystemTool(input: ToolAsk): AnyToolView {
  const base = screen(input);
  return input.form ? { ...base, form: formOf(input) } : base;
}

export async function sampleSystemToolAct(input: ToolRequest): Promise<AnyToolAct> {
  const again = () => sampleSystemTool({ tool: input.tool, ...(input.id ? { id: input.id } : {}), ...(input.filters ? { filters: input.filters } : {}) });
  const done = (message: string, over: Partial<AnyToolAct> = {}): AnyToolAct => ({ done: true, message, gone: false, view: again(), open: null, go: null, ...over });
  const values = input.values ?? {};
  const on = (input.target ?? "").endsWith(":on");
  const what = (input.target ?? "").replace(/:(on|off)$/, "");
  const key = `${input.tool as Tool}:${input.action}`;
  switch (key) {
    case "ai:provider":
      // Like the CRM: without the key, Muse is refused and nothing changes.
      if (values["textProvider"] === "muse") return { ...done("Cheia Meta Model API nu este configurată."), done: false };
      state.museModel = values["museModel"] ?? state.museModel; return done("Modelele AI au fost salvate.");
    case "ai:models": for (const [slot] of MODELS) state.saved[slot] = values[slot] ?? state.saved[slot] ?? ""; return done("Modelele AI au fost salvate.");
    case "ai:test": return done("Test de exemplu: nu a fost chemat niciun model.");
    case "ai:credits": state.plans = { ...state.plans, ...(values as Record<string, string>) }; return done("Creditele AI au fost salvate.");
    case "ai:costs": state.costs = { ...state.costs, ...(values as Record<string, string>) }; return done("Creditele AI au fost salvate.");
    case "ai-agency:feature": if (on) state.off.delete(what); else state.off.add(what); return done(on ? "Funcția a fost activată." : "Funcția a fost oprită.");
    case "ai-agency:all": state.off = new Set(on ? [] : FEATURES.map(([k]) => k)); return done(on ? "Toate funcțiile au fost pornite." : "Toate funcțiile au fost oprite.");
    case "ai-agency:bonus": state.bonus = values["bonus"] ?? state.bonus; return done("Creditele bonus au fost salvate.");
    case "music:generate": state.tracks = [...state.tracks, { id: `${N}f1${String(state.tracks.length + 4).padStart(2, "0")}`, title: values["title"] || "Piesă de exemplu", style: values["style"] || "Calm", duration: "1:00", artist: "Habitoo AI", license: "Generat AI – ACE-Step (fal.ai)", active: false }]; return done("Piesa a fost generată și adăugată inactivă în listă. Ascult-o și activeaz-o când ești mulțumit.");
    case "music-item:listen": return done("Piesă de exemplu", { open: "https://exemplu.invalid/piesa-de-exemplu.mp3" });
    case "music-item:active": state.tracks = state.tracks.map((t) => (t.id === input.id ? { ...t, active: on } : t)); return done(on ? "Piesa este activă." : "Piesa este inactivă.");
    case "music-item:move": {
      const i = state.tracks.findIndex((t) => t.id === input.id);
      const j = i + (input.target === "up" ? -1 : 1);
      const a = state.tracks[i], b = state.tracks[j];
      if (!a || !b) return { ...done("Piesa este deja la capătul listei."), done: false };
      const next = [...state.tracks]; next[i] = b; next[j] = a; state.tracks = next;
      return done("Ordinea a fost schimbată.");
    }
    case "music-item:edit": state.tracks = state.tracks.map((t) => (t.id === input.id ? { ...t, title: values["title"] ?? t.title, style: values["style"] ?? t.style, artist: values["artist"] ?? t.artist } : t)); return done("Piesa a fost salvată.");
    case "music-item:delete": sampleSystemDeletes.track += 1; state.tracks = state.tracks.filter((t) => t.id !== input.id); return { ...done("Piesa a fost ștearsă."), gone: true, view: null };
    case "nomenclature:import": state.imported = true; return done("Nomenclator actualizat: 42 județe, 3181 UAT-uri, 13750 localități. 0 anunțuri completate din 0 verificate.");
    case "nomenclature:index-sync": return done("Sincronizare Deja la zi: 201 valori primite, 0 noi, 0 revizuite, 201 neschimbate, 0 invalide.");
    case "nomenclature:postal": state.postal = true; return done("Am verificat 1 oferte.");
    case "nomenclature:collector": state.collector = on; return done(on ? "Sursa a fost activată." : "Sursa a fost oprită.");
    case "nomenclature:collector-run": return done("Rulare Finalizată: 0 pagini, 0 anunțuri găsite, 0 noi, 0 actualizate.");
    case "nomenclature:live": state.live = on; return done(on ? "Sursa a fost activată." : "Sursa a fost oprită.");
    case "nomenclature:live:portal-exemplu": state.liveTimeout = values["timeoutMs"] ?? state.liveTimeout; return done("Setările sursei au fost salvate.");
    case "calculator:rates": state.minFee = values["minFee"] ?? state.minFee; state.bands = values["bands"] ?? state.bands; return done("Tarifele au fost salvate.");
    case "calculator:reset": state.minFee = "150"; return done("Tarifele au fost salvate.");
    case "deletion-requests:cancel": state.requestOpen = false; return done("Cererea a fost anulată. Contul este din nou activ.");
    default: return done("Gata.");
  }
}
