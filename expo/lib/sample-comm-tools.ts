// SA3 — made-up screens of the administrator's communication tools, for the sample-data mode used in screenshots.
// Nothing here is a real message, agency, newsletter or article: every name and address is invented, and no action
// here sends anything anywhere.
import type { AnyToolAct, AnyToolForm, AnyToolView, ToolAsk, ToolItem, ToolRequest, ToolRow, ToolView } from "./portal-tools";

type Tool = string;
const N = "00000000-0000-4000-8000-00000000";
const ID = { thread: `${N}a001`, thread2: `${N}a002`, list: `${N}b001`, recipient: `${N}b002`, draft: `${N}c001`, sent: `${N}c002`, planned: `${N}c003`, news: `${N}d001`, news2: `${N}d002`, post: `${N}e001`, post2: `${N}e002` };

const item = (kind: string, id: string, label: string, over: Partial<ToolItem> = {}): ToolItem => ({ kind, id, label, detail: null, value: null, on: false, danger: false, mono: false, ask: null, refusal: null, target: null, open: null, form: null, ...over });
const line = (label: string, value: string) => item("line", `line:${label}`, label, { value });
const text = (id: string, words: string, danger = false) => item("text", id, words, { danger });
const body = (id: string, words: string) => item("body", id, words);
const ask = (question: string, warning: string | null, confirm: string, busy: string) => ({ question, warning, confirm, busy, typed: null });
const ref = (tool: Tool, id: string | null = null) => ({ tool, id, agencyId: null }) as unknown as NonNullable<ToolItem["open"]>;
const open = (id: string, label: string, tool: Tool, target: string, detail: string | null = null) => item("open", id, label, { open: ref(tool, target), detail });
const formRow = (form: string, label: string, detail: string | null = null) => item("open", `form:${form}`, label, { form, detail });
const action = (id: string, label: string, over: Partial<ToolItem> = {}) => item("action", id, label, over);
const view = (tool: Tool, title: string, over: Partial<AnyToolView> = {}): AnyToolView => ({ tool: tool as ToolView["tool"], id: null, agencyId: null, title, subtitle: null, logo: null, badge: null, note: null, search: null, filters: [], add: null, sections: [], rows: [], next: null, empty: null, site: [], form: null, html: null, ...over });
const row = (id: string, title: string, over: Partial<ToolRow> = {}): ToolRow => ({ id, title, logo: null, badge: null, lines: [], more: [], open: null, ...over });
const field = (key: string, label: string, value: string, kind: string, max = 400, over: Partial<AnyToolForm["sections"][number]["fields"][number]> = {}) => ({ key, label, value, hint: null, kind, max, choices: [], set: null, when: null, ...over });
const form = (id: string, title: string, fields: ReturnType<typeof field>[], over: Partial<AnyToolForm> = {}): AnyToolForm => ({ id, title, note: null, sections: [{ title: "", fields }], image: null, save: "Salvează", busy: "Se salvează…", ask: null, ready: false, ...over });
const choice = (key: string, label: string, value: string, choices: [string, string][]) => ({ key, label, kind: "choice", value, choices: choices.map(([v, l]) => ({ value: v, label: l })) });
const site = (label: string, note: string, path: string) => ({ label, note, url: `https://exemplu.invalid${path}` });
const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const found = <T extends { title: string }>(rows: T[], search: string | undefined) => rows.filter((entry) => !search?.trim() || fold(entry.title).includes(fold(search)));

const ARTICLE = "## De ce contează fotografiile\n\nUn anunț cu **fotografii bune** primește mai multe întrebări. Acesta este un text de exemplu.\n\n- lumină naturală\n- camere aranjate\n- cel puțin zece cadre\n\n> Prima fotografie hotărăște dacă anunțul este deschis.\n\n### Ce faci mai departe\n\n1. Alege coperta.\n2. Verifică ordinea.\n\nCitește și [ghidul de exemplu](https://exemplu.invalid/ghid).";
/* What the made-up administrator changed during this visit. */
const state = {
  threadStatus: "open", unread: 1,
  campaignStatus: "ready", campaignSubject: "O platformă pentru agenția {{agency_name}}",
  draftSubject: "Versiunea de exemplu 9.9 a sosit", draftSent: false, draftGone: false,
  sections: [
    { type: "Titlu", summary: "Versiunea de exemplu 9.9" },
    { type: "Text", summary: "Bună, {prenume}, acesta este un text de exemplu…" },
    { type: "Listă cu iconițe", summary: "3 rânduri" },
    { type: "Buton", summary: "Deschide platforma" },
  ],
  sectionText: "Bună, {prenume},\n\nAcesta este un text de exemplu pentru un newsletter. Nu anunță nimic real.",
  newsPublished: false, newsTitle: "Exemplu: o funcție nouă în platformă",
  postPublished: false, postTitle: "Cum alegi fotografiile unui anunț (exemplu)", postContent: ARTICLE,
};
const RECIPIENTS = { recipients: 37, agencies: 13 };

function mail(input: ToolAsk): AnyToolView {
  const folder = input.filters?.["folder"] ?? "open";
  const threads = [
    row(ID.thread, "Întrebare despre abonament (exemplu)", { badge: state.unread ? { label: "1 necitit", tone: "warning" } : null, lines: ["ana.exemplu@agentie-demo.invalid", "Bună ziua, aș vrea să știu cum trec la planul următor…", "2 ian. 2027, 09:14 · 2 mesaje · cu atașamente"], open: ref("mail-thread", ID.thread) }),
    row(ID.thread2, "Colaborare portal (exemplu)", { lines: ["contact@portal-exemplu.invalid", "Vă scriem în legătură cu integrarea de probă…", "30 dec. 2026, 16:02 · 1 mesaj"], open: ref("mail-thread", ID.thread2) }),
  ];
  const shown = folder === "open" ? (state.threadStatus === "open" ? threads : threads.slice(1)) : folder === "archived" && state.threadStatus === "archived" ? threads.slice(0, 1) : folder === "trash" && state.threadStatus === "trash" ? threads.slice(0, 1) : [];
  return view("mail", "Email", {
    note: "Această căsuță este o arhivă, doar pentru citire: de aici nu se mai trimit și nu se mai primesc e-mailuri. Mesajele și atașamentele păstrate rămân aici.",
    search: { label: "Caută în e-mailuri", placeholder: "Expeditor, destinatar, subiect sau conținut" },
    filters: [
      choice("mailbox", "Căsuță", "m1", [["m1", "contact@exemplu.invalid"], ["m2", "suport@exemplu.invalid (inactivă)"]]),
      choice("folder", "Dosar", folder, [["open", "Primite"], ["sent", "Trimise"], ["archived", "Arhivate"], ["spam", "Spam"], ["trash", "Coș"]]),
      choice("unread", "Citire", input.filters?.["unread"] ?? "", [["", "Toate"], ["1", "Necitite"]]),
    ],
    sections: folder === "trash" && shown.length ? [{ title: "Coș", note: null, items: [action("purge-all", "Golește coșul", { danger: true, target: "n:1", ask: ask("Ștergere definitivă", "Vor fi șterse definitiv 1 conversații și 2 mesaje, împreună cu atașamentele lor. Acțiunea nu poate fi anulată.", "Șterge definitiv", "Se șterge…") })] }] : [],
    rows: found(shown, input.search),
    empty: { title: "Nicio conversație", description: "Dosarul este gol." },
    site: [site("Email pe site", "Contul Gmail Habitoo, căutarea după dată și lucrul cu mai multe conversații odată rămân pe site.", "/superadmin/mail")],
  });
}
function mailThread(): AnyToolView {
  const trash = state.threadStatus === "trash";
  return view("mail-thread", "Întrebare despre abonament (exemplu)", {
    id: ID.thread, subtitle: "Email", badge: { label: trash ? "Coș" : state.threadStatus === "archived" ? "Arhivate" : "Primite", tone: trash ? "warning" : "muted" },
    note: "Mesajele se arată ca text: fără imagini, fără formatare și fără cod.",
    sections: [
      { title: "Conversație", note: null, items: [line("Participanți", "ana.exemplu@agentie-demo.invalid, contact@exemplu.invalid"), line("Mesaje", "2")] },
      {
        title: "Mesajul 1 din 2 · primit", note: "2 ian. 2027, 09:14",
        items: [
          line("De la", "Ana Exemplu <ana.exemplu@agentie-demo.invalid>"), line("Către", "contact@exemplu.invalid"),
          body("body:1", "Bună ziua,\n\nAș vrea să știu cum trec la planul următor și dacă datele rămân la fel.\nAm atașat o captură de exemplu.\n\nVezi oferta (https://exemplu.invalid/oferta)\n\nMulțumesc,\nAna"),
          text("images:1", "2 imagini din mesaj nu sunt arătate."),
          action("attachment", "captura-exemplu.pdf", { detail: "Atașament · application/pdf · 200 KB", target: "f1" }),
          action("attachment", "program.exe", { detail: "Atașament · application/octet-stream · 1,2 MB", target: "f2", refusal: "Tip de fișier respins" }),
        ],
      },
      { title: "Mesajul 2 din 2 · trimis", note: "2 ian. 2027, 10:02", items: [line("De la", "Habitoo <contact@exemplu.invalid>"), line("Către", "ana.exemplu@agentie-demo.invalid"), body("body:2", "Bună ziua,\n\nAcesta este un răspuns de exemplu, păstrat în arhivă.\n\nO zi bună!")] },
      {
        title: "Acțiuni", note: null,
        items: trash
          ? [action("restore", "Restaurează"), action("purge", "Șterge definitiv", { danger: true, ask: ask("Ștergere definitivă", "„Întrebare despre abonament (exemplu)”. Vor fi șterse definitiv 1 conversații și 2 mesaje, împreună cu atașamentele lor. Acțiunea nu poate fi anulată.", "Șterge definitiv", "Se șterge…") })]
          : [action("unread", "Marchează ca necitită"), ...(state.threadStatus === "open" ? [action("status", "Arhivează", { target: "archived" }), action("status", "Mută în spam", { target: "spam" })] : [action("status", "Redeschide", { target: "open" })]), action("trash", "Mută în Coș", { danger: true })],
      },
    ],
  });
}

const STATUS: Record<string, string> = { draft: "Ciornă", ready: "Gata", sending: "În trimitere", paused: "În pauză" };
function outreach(): AnyToolView {
  return view("outreach", "Campanii email", {
    rows: [
      row(ID.list, "Agenții din Cluj (exemplu)", { lines: ["42 de destinatari", "În așteptare 40 · Eșuate 1 · Excluse 1"], open: ref("outreach-list", ID.list) }),
      row(`${N}b009`, "Agenții din Iași (exemplu)", { lines: ["18 destinatari", "Trimise 18"], open: ref("outreach-list", ID.list) }),
    ],
    empty: { title: "Nicio listă de destinatari.", description: "Listele se aduc din fișiere CSV, pe site." },
    site: [site("Campanii email pe site", "Importul listelor din fișiere CSV se face pe site.", "/superadmin/campanii-email")],
  });
}
function outreachList(input: ToolAsk): AnyToolView {
  const s = state.campaignStatus;
  const rows = [
    row(ID.recipient, "Agenția Demo Nord", { badge: { label: "Eșuate", tone: "danger" }, lines: ["birou@demo-nord.invalid", "Cluj-Napoca, Cluj", "Adresă respinsă de serverul destinatarului (exemplu)"], open: ref("outreach-recipient", `${ID.list}:${ID.recipient}`) }),
    row(`${N}b003`, "Exemplu Imobiliare SRL", { badge: { label: "În așteptare", tone: "muted" }, lines: ["contact@exemplu-imobiliare.invalid", "Cluj-Napoca, Cluj"], open: ref("outreach-recipient", `${ID.list}:${ID.recipient}`) }),
    row(`${N}b004`, "Casa Model Invest", { badge: { label: "Excluse", tone: "muted" }, lines: ["office@casa-model.invalid", "Turda, Cluj"], open: ref("outreach-recipient", `${ID.list}:${ID.recipient}`) }),
  ];
  return view("outreach-list", "Agenții din Cluj (exemplu)", {
    id: ID.list, subtitle: "Campanii email",
    search: { label: "Caută agenție sau email", placeholder: "Agenție sau email" },
    filters: [choice("status", "Stare", input.filters?.["status"] ?? "", [["", "Toate stările"], ["pending", "În așteptare"], ["sent", "Trimise"], ["failed", "Eșuate"], ["bounced", "Respinse"], ["unsubscribed", "Excluse"]]), choice("city", "Oraș", input.filters?.["city"] ?? "", [["", "Toate orașele"], ["Cluj-Napoca", "Cluj-Napoca"], ["Turda", "Turda"]])],
    sections: [
      { title: "Mesaj", note: null, items: [line("Nume", "Prezentare de exemplu"), line("Subiect", state.campaignSubject), line("Stare", STATUS[s] ?? s), ...(s === "sending" || s === "paused" ? [text("locked", "Trimiterea a pornit; mesajul nu se mai poate modifica.")] : [formRow("message", "Editează mesajul")]), open("preview", "Previzualizare", "outreach-preview", ID.list, "Mesajul, cu datele primului destinatar."), formRow("test", "Trimite test", "La o singură adresă, scrisă de tine.")] },
      {
        title: "Trimitere", note: null,
        items: [
          line("Stare", STATUS[s] ?? s), line("În așteptare", "40"), line("Trimise", "0"), line("Eșuate", "1"), line("Respinse", "0"), line("Excluse", "1"),
          line("Trimise azi (inclusiv eșuate)", "0 / 100"), line("Ultima trimitere", "—"), line("Ultima eroare", "—"), line("Interval", "09:00–17:00, zile lucrătoare · pauză 20 s"),
          ...(s === "sending" ? [] : [formRow("settings", "Setări de trimitere")]),
          ...(s === "ready" ? [action("start", "Pornește trimiterea", { target: "n:40", ask: ask("Pornești trimiterea către 40 de destinatari?", "Mesajele pleacă de pe contact@exemplu.invalid, în intervalul 09:00–17:00, doar în zilele lucrătoare. Limită zilnică: 100. Durată estimată: 1 zile de trimitere.", "Pornește", "Se pornește…") })] : []),
          ...(s === "sending" ? [action("pause", "Pauză")] : []), ...(s === "paused" ? [action("resume", "Reia")] : []),
        ],
      },
      { title: "Destinatari", note: null, items: [line("Pentru filtrele alese", "42 de destinatari")] },
    ],
    rows: found(rows, input.search),
    empty: { title: "Niciun destinatar pentru filtrele alese.", description: "Schimbă căutarea sau filtrele." },
    site: [site("Lista pe site", "Adăugarea de destinatari din fișiere CSV se face pe site.", "/superadmin/campanii-email")],
  });
}
const outreachRecipient = (): AnyToolView =>
  view("outreach-recipient", "Agenția Demo Nord", {
    id: `${ID.list}:${ID.recipient}`, subtitle: "Agenții din Cluj (exemplu)", badge: { label: "Eșuate", tone: "danger" },
    sections: [
      { title: "Destinatar", note: null, items: [line("Email", "birou@demo-nord.invalid"), line("Oraș", "Cluj-Napoca"), line("Regiune", "Cluj"), line("Telefon", "—"), line("Website", "https://demo-nord.invalid"), line("Sursă", "—"), line("Tip adresă", "generală"), line("Trimis la", "—"), text("error", "Adresă respinsă de serverul destinatarului (exemplu)", true)] },
      { title: "Acțiuni", note: null, items: [action("retry", "Retrimite"), action("bounce", "Marchează bounce"), action("exclude", "Exclude", { danger: true, ask: ask("Exclude destinatarul?", "birou@demo-nord.invalid va fi exclus din toate listele și din importurile viitoare.", "Exclude", "Se exclude…") })] },
    ],
  });
const outreachPreview = (): AnyToolView =>
  view("outreach-preview", "Previzualizare", {
    id: ID.list, subtitle: "Agenții din Cluj (exemplu)",
    sections: [{ title: "Mesajul", note: null, items: [line("De la", "Habitoo <contact@exemplu.invalid>"), line("Către", "birou@demo-nord.invalid"), line("Subiect", state.campaignSubject.replace("{{agency_name}}", "Agenția Demo Nord")), body("body", "Bună ziua,\n\nAcesta este un mesaj de exemplu pentru Agenția Demo Nord din Cluj-Napoca. Nu a fost trimis nimănui.\n\nEchipa de exemplu\nDezabonare: https://exemplu.invalid/dezabonare/exemplu")] }],
  });

const draftTitle = () => state.draftSubject.trim() || "Newsletter nou";
function newsletter(): AnyToolView {
  return view("newsletter", "Newsletter", {
    note: "E-mailuri către agențiile cu cont Habitoo: versiuni noi, portaluri noi, sfaturi, mentenanță și anunțuri importante.",
    add: { label: "Newsletter nou", form: "new" },
    sections: [{ title: "Rezumat", note: "Ultimul trimis: Portal de exemplu adăugat", items: [line("Agenții abonate", "37 din 40"), line("Trimise luna aceasta", "2"), line("Au apăsat butonul", "6 agenții")] }],
    rows: [
      ...(state.draftGone ? [] : [row(ID.draft, draftTitle(), { badge: state.draftSent ? { label: "În trimitere", tone: "warning" } : { label: "Ciornă", tone: "muted" }, lines: [state.draftSent ? "Funcții noi · 2 ian. 2027, 10:30" : "Funcții noi"], open: ref("newsletter-item", ID.draft) })]),
      row(ID.planned, "Mentenanță de exemplu, sâmbătă noaptea", { badge: { label: "Programat", tone: "warning" }, lines: ["Mentenanță · pleacă 9 ian. 2027, 08:00"], open: ref("newsletter-item", ID.planned) }),
      row(ID.sent, "Portal de exemplu adăugat", { badge: { label: "Trimis", tone: "success" }, lines: ["Portaluri noi · 28 dec. 2026, 10:00", "Livrate: – · Au apăsat: 6 · Dezabonați: 1", "1 eșuate"], open: ref("newsletter-item", ID.sent) }),
    ],
    empty: { title: "Niciun newsletter încă.", description: "Apasă „Newsletter nou” ca să scrii primul." },
    site: [site("Newsletter pe site", "„Scrie cu Habi”, imaginile, fișierele de descărcat și alegerea agențiilor una câte una rămân pe site.", "/superadmin/comunicari")],
  });
}
const SEND_ASK = ask("Trimiți către 37 de destinatari din 13 agenții?", "E-mailurile pleacă pe rând, în fundal. După pornire, newsletterul nu mai poate fi modificat sau oprit.", "Trimite", "Se pornește…");
function newsletterItem(input: ToolAsk): AnyToolView {
  if (input.id === ID.planned)
    return view("newsletter-item", "Mentenanță de exemplu, sâmbătă noaptea", {
      id: ID.planned, subtitle: "Newsletter", badge: { label: "Programată · 9 ian. 2027, 08:00", tone: "warning" },
      sections: [{ title: "Programare", note: null, items: [text("when", "Pleacă la 9 ian. 2027, 08:00 (ora României). Destinatarii se stabilesc la trimitere."), line("Destinatari", "Administratorii agențiilor"), line("Agenții", "Toate agențiile"), text("count", "40 de destinatari din 13 agenții. Agențiile anulate, cele suspendate de SuperAdmin și organizațiile demo sunt excluse mereu."), open("preview", "Previzualizare", "newsletter-preview", ID.planned), action("unschedule", "Anulează programarea"), action("send", "Trimite acum", { target: "n:40", ask: ask("Trimiți către 40 de destinatari din 13 agenții?", SEND_ASK.warning, "Trimite", "Se pornește…") })] }],
    });
  if (input.id === ID.sent || state.draftSent) {
    const filter = input.filters?.["result"] ?? "all";
    const rows = [
      row("r1", "Agenția Exemplu", { badge: { label: "Trimis", tone: "muted" }, lines: ["Livrate: – · A apăsat butonul: Da · Dezabonați: 0"] }),
      row("r2", "Sud Demo Imobiliare", { badge: { label: "Trimis", tone: "muted" }, lines: ["Livrate: – · A apăsat butonul: Nu · Dezabonați: 1"] }),
      row("r3", "Vest Model Consulting", { badge: { label: "Eșuat", tone: "danger" }, lines: ["Livrate: – · A apăsat butonul: Nu · Dezabonați: 0", "1 eșuate"] }),
    ];
    const own = input.id === ID.sent;
    return view("newsletter-item", own ? "Portal de exemplu adăugat" : draftTitle(), {
      id: input.id ?? ID.sent, subtitle: "Newsletter", badge: own ? { label: "Trimisă", tone: "success" } : { label: "În trimitere", tone: "warning" },
      note: "Newsletterul pleacă din contul Gmail Habitoo, iar Gmail nu confirmă livrarea: de aceea „Livrate” apare „–”. Apăsările butonului și dezabonările se numără. Nu măsurăm deschiderile.",
      filters: [choice("result", "Agenții", filter, [["all", "Toate 3"], ["delivered", "Livrate 0"], ["clicked", "Au apăsat 1"], ["failed", "Eșuate 1"], ["unsubscribed", "Dezabonați 1"]])],
      sections: [{
        title: "Trimitere", note: null,
        items: own
          ? [line("Destinatari", "37"), line("Trimise", "35"), line("Eșuate", "1"), line("Sărite", "1"), line("În așteptare", "0"), action("retry", "Reia cei eșuați (1)", { target: "n:1", ask: ask("Reiei trimiterea către 1 destinatar?", "Pleacă numai e-mailurile care sigur nu au ajuns; nimeni nu primește de două ori.", "Reia", "Se reia…") }), open("recipients", "Destinatari", "newsletter-recipients", ID.sent, "Fiecare adresă, cu starea ei."), open("preview", "Previzualizare", "newsletter-preview", ID.sent)]
          : [line("Destinatari", "37"), line("Trimise", "0"), line("Eșuate", "0"), line("Sărite", "0"), line("În așteptare", "37"), text("live", "Trimiterea e în curs."), open("recipients", "Destinatari", "newsletter-recipients", ID.draft, "Fiecare adresă, cu starea ei."), open("preview", "Previzualizare", "newsletter-preview", ID.draft)],
      }],
      rows: own ? rows.filter((r, i) => filter === "all" || (filter === "clicked" && i === 0) || (filter === "failed" && i === 2) || (filter === "unsubscribed" && i === 1)) : [],
      empty: { title: "Nicio agenție pentru acest filtru.", description: "Alege alt filtru." },
    });
  }
  return view("newsletter-item", draftTitle(), {
    id: ID.draft, subtitle: "Newsletter", badge: { label: "Ciornă", tone: "muted" },
    sections: [
      { title: "Mesaj", note: "Noutate: are link de dezabonare. Cine s-a dezabonat de la noutăți nu îl primește.", items: [line("Categorie", "Funcții noi"), line("Subiect", state.draftSubject), formRow("content", "Editează subiectul și categoria")] },
      { title: "Conținut", note: null, items: [...state.sections.map((s, i) => open(`section:${i}`, `${i + 1}. ${s.type}`, "newsletter-section", `${ID.draft}:${i}`, s.summary)), formRow("add", "Adaugă o secțiune")] },
      { title: "Cui trimiți", note: null, items: [line("Destinatari", "Administratorii agențiilor"), line("Agenții", "Toate agențiile"), text("count", "37 de destinatari din 13 agenții. 3 dezabonați sunt săriți. Agențiile anulate, cele suspendate de SuperAdmin și organizațiile demo sunt excluse mereu."), line("Notificare în Habitoo", "Nu"), formRow("audience", "Schimbă destinatarii")] },
      { title: "Trimitere", note: null, items: [open("preview", "Previzualizare", "newsletter-preview", ID.draft, "E-mailul, așa cum ajunge la agenții."), action("test", "Trimite-mi un test", { detail: "Un singur e-mail, la adresa contului tău." }), formRow("schedule", "Programează"), action("send", "Trimite la 13 agenții", { target: `n:${RECIPIENTS.recipients}`, ask: SEND_ASK }), action("delete", "Șterge ciorna", { danger: true, ask: ask("Ștergi această ciornă?", `„${draftTitle()}” va fi ștearsă definitiv.`, "Șterge", "Se șterge…") })] },
    ],
    site: [site("Newsletterul pe site", "„Scrie cu Habi”, imaginile, fișierele și alegerea agențiilor una câte una.", "/superadmin/comunicari")],
  });
}
function newsletterSection(input: ToolAsk): AnyToolView {
  const index = Number((input.id ?? "").split(":")[1] ?? 1);
  const s = state.sections[index] ?? state.sections[1];
  const shown = index === 1 ? [body("text", state.sectionText)] : index === 0 ? [line("Etichetă", "Funcții noi"), line("Titlu", "Versiunea de exemplu 9.9"), line("Subtitlu", "Ce aduce versiunea de exemplu."), line("Cu Habi", "Da")] : index === 2 ? [line("1. Noutate · Prima noutate de exemplu", "O propoziție de exemplu."), line("2. Portal · A doua noutate de exemplu", "Încă o propoziție de exemplu."), line("3. Calendar · A treia noutate de exemplu", "Ultima propoziție de exemplu.")] : [line("Text", "Deschide platforma"), line("Link", "https://exemplu.invalid/app")];
  return view("newsletter-section", `${index + 1}. ${s?.type ?? "Text"}`, {
    id: `${ID.draft}:${index}`, subtitle: draftTitle(),
    sections: [
      { title: "Conținut", note: null, items: shown },
      { title: "Acțiuni", note: null, items: [formRow("edit", "Editează"), ...(index === 2 ? [action("row-add", "Adaugă un rând")] : []), ...(index > 1 ? [action("up", "Mută mai sus")] : []), ...(index > 0 && index < 3 ? [action("down", "Mută mai jos")] : []), action("remove", "Șterge secțiunea", { danger: true, ask: ask("Ștergi secțiunea?", `Secțiunea ${index + 1} (${s?.type ?? "Text"}) va fi ștearsă din newsletter.`, "Șterge", "Se șterge…") })] },
    ],
  });
}
const newsletterRecipients = (input: ToolAsk): AnyToolView =>
  view("newsletter-recipients", "Destinatari", {
    id: input.id ?? ID.sent, subtitle: "Portal de exemplu adăugat",
    filters: [choice("status", "Stare", input.filters?.["status"] ?? "", [["", "Toți"], ["sent", "Trimis"], ["failed", "Eșuat"], ["skipped", "Sărit"], ["pending", "În așteptare"]])],
    rows: [
      row("p1", "ana.exemplu@agentie-demo.invalid", { badge: { label: "Trimis", tone: "success" }, lines: ["Agenția Exemplu", "28 dec. 2026, 10:00"] }),
      row("p2", "birou@sud-demo.invalid", { badge: { label: "Trimis", tone: "success" }, lines: ["Sud Demo Imobiliare", "28 dec. 2026, 10:01"] }),
      row("p3", "office@vest-model.invalid", { badge: { label: "Eșuat", tone: "danger" }, lines: ["Vest Model Consulting", "Gmail a refuzat acest e-mail. Verifică adresa destinatarului."] }),
      row("p4", "admin@nord-exemplu.invalid", { badge: { label: "Sărit", tone: "muted" }, lines: ["Nord Exemplu Imobiliare"] }),
    ].filter((r) => !input.filters?.["status"] || (input.filters["status"] === "sent" ? r.badge?.label === "Trimis" : input.filters["status"] === "failed" ? r.badge?.label === "Eșuat" : input.filters["status"] === "skipped" ? r.badge?.label === "Sărit" : false)),
    empty: { title: "Niciun destinatar.", description: "Alege alt filtru." },
  });
const EMAIL_HTML = `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#eef0f4;font-family:Arial,sans-serif;color:#16223c"><div style="max-width:600px;margin:0 auto;background:#ffffff"><div style="background:#16223c;color:#ffffff;padding:18px 22px;font-size:20px;font-weight:bold">Habitoo <span style="background:#d6a95a;color:#16223c;border-radius:10px;padding:1px 8px;font-size:13px">2.0</span></div><div style="background:#f3e6c8;padding:26px 22px"><div style="font-size:13px;letter-spacing:1px;text-transform:uppercase;color:#7a5a12">Funcții noi</div><div style="font-size:26px;font-weight:bold;margin-top:6px">Versiunea de exemplu 9.9</div><div style="margin-top:6px;color:#55575d">Ce aduce versiunea de exemplu.</div></div><div style="padding:22px;font-size:16px;line-height:1.6"><p>Bună, Ana,</p><p>Acesta este un text de exemplu pentru un newsletter. Nu anunță nimic real.</p><p style="margin:18px 0 6px;font-weight:bold">Prima noutate de exemplu</p><p style="margin:0;color:#55575d">O propoziție de exemplu.</p><p style="margin:18px 0 6px;font-weight:bold">A doua noutate de exemplu</p><p style="margin:0;color:#55575d">Încă o propoziție de exemplu.</p><p style="margin:26px 0"><span style="display:block;background:#d6a95a;color:#16223c;text-align:center;padding:14px;border-radius:12px;font-weight:bold">Deschide platforma</span></p><p style="color:#55575d;font-size:14px">Ai o întrebare? Răspunde la acest e-mail, îl citim noi.</p></div><div style="padding:16px 22px;background:#f6f7f9;color:#55575d;font-size:12px">Primești acest mesaj pentru că agenția ta are cont Habitoo. Mesaj de test.</div></div></body></html>`;
const ARTICLE_HTML = () => `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;padding:18px;font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:17px;line-height:1.6;color:#16223c;background:#fff}h1{font-size:26px;line-height:1.2;margin:6px 0 10px}h2{font-size:21px;margin:26px 0 8px}h3{font-size:18px;margin:20px 0 6px}p.meta{color:#55575d;font-size:14px;margin:0}p.lead{color:#55575d}blockquote{margin:16px 0;padding:2px 14px;border-left:3px solid #c9a227;color:#55575d}</style></head><body><p class="meta">Ghiduri · Echipa de exemplu</p><h1>${state.postTitle}</h1><p class="lead">Un rezumat de exemplu, scris numai pentru captură.</p><h2>De ce contează fotografiile</h2><p>Un anunț cu <strong>fotografii bune</strong> primește mai multe întrebări. Acesta este un text de exemplu.</p><ul><li>lumină naturală</li><li>camere aranjate</li><li>cel puțin zece cadre</li></ul><blockquote><p>Prima fotografie hotărăște dacă anunțul este deschis.</p></blockquote><h3>Ce faci mai departe</h3><ol><li>Alege coperta.</li><li>Verifică ordinea.</li></ol></body></html>`;

const newsBadge = () => (state.newsPublished ? { label: "Publicată", tone: "success" } : { label: "Nepublicată", tone: "muted" });
const NEWS_BODY = "Acesta este un text scurt de exemplu, cum ar apărea pe Acasă la toate agențiile.";
function news(): AnyToolView {
  return view("news", "Noutăți", {
    note: "Cea mai nouă noutate publicată și necitită apare pe Acasă, la toate agențiile, ca un rând deasupra calculatorului.",
    add: { label: "Noutate nouă", form: "new" },
    rows: [
      row(ID.news, state.newsTitle, { badge: newsBadge(), lines: [NEWS_BODY, "Data publicării: 2 ian. 2027 · https://exemplu.invalid/noutate"], open: ref("news-item", ID.news) }),
      row(ID.news2, "Exemplu: program de sărbători", { badge: { label: "Publicată", tone: "success" }, lines: ["Un alt text scurt de exemplu.", "Data publicării: 20 dec. 2026"], open: ref("news-item", ID.news2) }),
    ],
    empty: { title: "Nicio noutate încă.", description: "Apasă „Noutate nouă” ca să scrii prima." },
    site: [site("Noutăți pe site", "Tarifele calculatorului de pe Acasă se schimbă pe site.", "/superadmin/noutati")],
  });
}
const newsItem = (): AnyToolView =>
  view("news-item", state.newsTitle, {
    id: ID.news, subtitle: "Noutăți", badge: newsBadge(),
    sections: [
      { title: "Noutatea", note: null, items: [body("body", NEWS_BODY), line("Link", "https://exemplu.invalid/noutate"), line("Data publicării", "2 ian. 2027")] },
      { title: "Acțiuni", note: null, items: [formRow("edit", "Editează"), action("toggle", state.newsPublished ? "Retrage" : "Publică", { detail: state.newsPublished ? "Nu mai apare pe Acasă la agenții." : "Apare pe Acasă, la toate agențiile." })] },
    ],
  });

const postBadge = () => (state.postPublished ? { label: "Publicat", tone: "success" } : { label: "Ciornă", tone: "muted" });
function blog(input: ToolAsk): AnyToolView {
  return view("blog", "Blog", {
    note: "Scrie, previzualizează și publică articolele Habitoo.",
    add: { label: "Articol nou", form: "new" },
    search: { label: "Caută un articol", placeholder: "Caută un articol" },
    rows: found([
      row(ID.post, state.postTitle, { badge: postBadge(), lines: ["Ghiduri · Echipa de exemplu", "2 ian. 2027 · 1 min de citit"], open: ref("blog-post", ID.post) }),
      row(ID.post2, "Ce întrebi un proprietar la prima vizită (exemplu)", { badge: { label: "Publicat", tone: "success" }, lines: ["Sfaturi · Echipa de exemplu", "18 dec. 2026 · 4 min de citit"], open: ref("blog-post", ID.post2) }),
    ], input.search),
    empty: { title: "Niciun articol găsit", description: "Schimbă căutarea." },
    site: [site("Blog pe site", "Coperta, întrebările frecvente, data publicării și butoanele de formatare rămân pe site.", "/superadmin/blog")],
  });
}
const blogPost = (): AnyToolView =>
  view("blog-post", state.postTitle, {
    id: ID.post, subtitle: "Blog", badge: postBadge(),
    sections: [
      { title: "Articol", note: null, items: [line("Categorie", "Ghiduri"), line("Autor", "Echipa de exemplu"), line("Adresă", "/blog/cum-alegi-fotografiile-exemplu"), line("Publicat la", state.postPublished ? "2 ian. 2027, 11:00" : "—"), line("Timp de citit", "1 min"), body("excerpt", "Un rezumat de exemplu, scris numai pentru captură."), line("Pe scurt", "3 puncte"), line("Întrebări frecvente", "2 (se editează pe site)"), line("Copertă", "Aleasă (se schimbă pe site)")] },
      {
        title: "Acțiuni", note: "Imaginea de distribuire a articolului se reface numai la salvarea de pe site.",
        items: [
          formRow("fields", "Editează câmpurile", "Titlu, rezumat, categorie, autor, „Pe scurt” și textele de căutare."), formRow("content", "Editează textul", "Textul articolului, cu formatarea lui."), open("preview", "Previzualizare", "blog-preview", ID.post, "Articolul, așa cum apare pe blog."),
          action("toggle", state.postPublished ? "Retrage din publicare" : "Publică", { ask: state.postPublished ? ask("Retragi articolul din publicare?", `„${state.postTitle}” nu va mai fi vizibil pe blog.`, "Retrage", "Se retrage…") : ask("Publici articolul acum?", `„${state.postTitle}” va apărea imediat pe blog.`, "Publică", "Se publică…") }),
          action("delete", "Șterge articolul", { danger: true, ask: ask("Ștergi articolul?", `„${state.postTitle}” va fi șters definitiv.`, "Șterge", "Se șterge…") }),
        ],
      },
    ],
    site: [site("Blog pe site", "Coperta, întrebările frecvente și data publicării se schimbă pe site.", "/superadmin/blog")],
  });

function formOf(input: ToolAsk): AnyToolForm | null {
  switch (`${input.tool}:${input.form}`) {
    case "outreach-list:message":
      return form("message", "Editează mesajul", [field("name", "Numele campaniei", "Prezentare de exemplu", "text", 160), field("subject", "Subiect", state.campaignSubject, "text", 200), field("body_text", "Mesaj (text simplu)", "Bună ziua,\n\nAcesta este un mesaj de exemplu pentru {{agency_name}} din {{city}}.", "multiline", 20000, { hint: "Câmpuri disponibile: {{agency_name}}, {{city}}, {{unsubscribe_url}}" }), field("sender_name", "Nume expeditor", "Habitoo", "text", 80), field("status", "Stare", state.campaignStatus === "ready" ? "ready" : "draft", "choice", 10, { choices: [{ value: "draft", label: "Ciornă" }, { value: "ready", label: "Gata" }] }), field("footer_text", "Text de subsol", "Echipa de exemplu", "multiline", 2000, { hint: "Sub acest text se adaugă automat „Dezabonare: {{unsubscribe_url}}”." })]);
    case "outreach-list:test":
      return form("test", "Trimite test", [field("to", "Adresă de test", "", "email", 254)], { note: "Mesajul salvat se trimite doar la adresa de mai jos, cu datele primului destinatar. Stările destinatarilor nu se schimbă.", save: "Trimite", busy: "Se trimite…" });
    case "outreach-list:settings":
      return form("settings", "Setări de trimitere", [field("daily_limit", "Limită zilnică (max. 1500)", "100", "number", 4), field("delay_seconds", "Pauză între mesaje (secunde)", "20", "number", 4), field("window_start", "Început interval (ora României)", "09:00", "text", 5, { hint: "HH:MM" }), field("window_end", "Sfârșit interval", "17:00", "text", 5, { hint: "HH:MM" }), field("weekdays_only", "Doar în zilele lucrătoare", "true", "switch", 5)], { save: "Salvează setările" });
    case "newsletter:new":
      return form("new", "Newsletter nou", [field("template", "Alege modelul", "", "choice", 20, { choices: [{ value: "", label: "Fără model" }, { value: "version", label: "Versiune nouă" }, { value: "portal", label: "Portal nou" }, { value: "tip", label: "Sfat pentru agenți" }, { value: "important", label: "Anunț important" }], hint: "Modelul pune doar texte de completat." })], { save: "Creează ciorna", busy: "Se creează…", ready: true });
    case "newsletter-item:content":
      return form("content", "Subiectul și categoria", [field("subject", "Subiect", state.draftSubject, "text", 200), field("category", "Categorie", "features", "choice", 20, { choices: [{ value: "features", label: "Funcții noi" }, { value: "portals", label: "Portaluri noi" }, { value: "maintenance", label: "Mentenanță" }, { value: "important", label: "Anunț important" }] })]);
    case "newsletter-item:audience":
      return form("audience", "Cui trimiți", [field("audience", "Destinatari", "admins", "choice", 20, { choices: [{ value: "admins", label: "Administratorii agențiilor" }, { value: "all_users", label: "Toți utilizatorii activi" }] }), field("agencies", "Agenții", "all", "choice", 10, { choices: [{ value: "all", label: "Toate agențiile" }], hint: "Agențiile se aleg una câte una pe site." }), field("in_app", "Arată-l și ca notificare în Habitoo", "false", "switch", 5, { hint: "O notificare pe utilizator, cu link către textul complet." })]);
    case "newsletter-item:add":
      return form("add", "Adaugă o secțiune", [field("type", "Fel", "text", "choice", 10, { choices: [{ value: "text", label: "Text" }, { value: "lista", label: "Listă cu iconițe" }, { value: "buton", label: "Buton" }], hint: "Imaginile și fișierele se adaugă pe site." })], { save: "Adaugă", busy: "Se adaugă…", ready: true });
    case "newsletter-item:schedule":
      return form("schedule", "Programează", [field("day", "Data", "", "text", 10, { hint: "AAAA-LL-ZZ, de exemplu 2027-01-15" }), field("time", "Ora (ora României)", "", "text", 5, { hint: "HH:MM" })], { save: "Programează", busy: "Se programează…", ask: ask("Programezi pentru 37 de destinatari din 13 agenții?", "Destinatarii se stabilesc la ora trimiterii, după aceleași reguli; acum sunt 37.", "Programează", "Se programează…") });
    case "newsletter-section:edit":
      return form("edit", "Text", [field("text", "Text", state.sectionText, "multiline", 4000, { hint: "{prenume} devine prenumele destinatarului." })]);
    case "news:new":
      return form("new", "Noutate nouă", [field("title", "Titlu", "", "text", 160), field("body", "Text scurt", "", "multiline", 500, { hint: "Cel mult 500 de caractere." }), field("link_url", "Link (opțional)", "", "url", 2000, { hint: "https://" }), field("published_at", "Data publicării", "2027-01-02", "text", 10, { hint: "AAAA-LL-ZZ" })]);
    case "news-item:edit":
      return form("edit", "Editează noutatea", [field("title", "Titlu", state.newsTitle, "text", 160), field("body", "Text scurt", NEWS_BODY, "multiline", 500, { hint: "Cel mult 500 de caractere." }), field("link_url", "Link (opțional)", "https://exemplu.invalid/noutate", "url", 2000, { hint: "https://" }), field("published_at", "Data publicării", "2027-01-02", "text", 10, { hint: "AAAA-LL-ZZ" })]);
    case "blog:new":
      return form("new", "Articol nou", [field("title", "Titlu", "", "text", 180), field("slug", "Slug", "", "text", 180, { hint: "Gol = făcut din titlu." }), field("excerpt", "Rezumat", "", "multiline", 500), field("category", "Categorie", "CRM", "text", 80), field("author_name", "Autor", "Echipa Habitoo", "text", 100), field("content", "Conținut", "", "multiline", 200000)], { note: "Articolul se salvează ca ciornă. Textul este scris cu semnele site-ului (## titlu, **aldin**, - listă, > citat, [text](link)). Ce nu schimbi rămâne exact cum este.", save: "Salvează ciorna" });
    case "blog-post:fields":
      return { ...form("fields", "Câmpurile articolului", []), sections: [{ title: "Articol", fields: [field("title", "Titlu", state.postTitle, "text", 180), field("slug", "Slug", "cum-alegi-fotografiile-exemplu", "text", 180, { hint: "Litere mici, cifre și cratime." }), field("excerpt", "Rezumat", "Un rezumat de exemplu, scris numai pentru captură.", "multiline", 500), field("summary_points", "Pe scurt", "Fotografiile bune aduc întrebări\nPrima fotografie contează cel mai mult\nOrdinea se verifică la final", "multiline", 1300, { hint: "3–5 idei-cheie din articol, câte una pe rând." }), field("category", "Categorie", "Ghiduri", "text", 80), field("author_name", "Autor", "Echipa de exemplu", "text", 100)] }, { title: "Căutare", fields: [field("seo_title", "Titlu SEO", "", "text", 180), field("seo_description", "Descriere SEO", "", "multiline", 320)] }] };
    case "blog-post:content":
      return form("content", "Textul articolului", [field("content", "Conținut", state.postContent, "multiline", 200000)], { note: "Textul este scris cu semnele site-ului (## titlu, **aldin**, - listă, > citat, [text](link)). Ce nu schimbi rămâne exact cum este." });
    default:
      return null;
  }
}

function screen(input: ToolAsk): AnyToolView {
  switch (input.tool as Tool) {
    case "mail": return mail(input);
    case "mail-thread": return mailThread();
    case "outreach": return outreach();
    case "outreach-list": return outreachList(input);
    case "outreach-recipient": return outreachRecipient();
    case "outreach-preview": return outreachPreview();
    case "newsletter": return newsletter();
    case "newsletter-item": return newsletterItem(input);
    case "newsletter-section": return newsletterSection(input);
    case "newsletter-recipients": return newsletterRecipients(input);
    case "newsletter-preview": return view("newsletter-preview", "Previzualizare", { id: input.id ?? ID.draft, subtitle: draftTitle(), html: EMAIL_HTML });
    case "news": return news();
    case "news-item": return newsItem();
    case "blog": return blog(input);
    case "blog-post": return blogPost();
    case "blog-preview": return view("blog-preview", "Previzualizare", { id: ID.post, subtitle: state.postTitle, html: ARTICLE_HTML() });
    default: throw new Error("unknown tool");
  }
}
export function sampleCommTool(input: ToolAsk): AnyToolView {
  const shown = screen(input);
  return input.form ? { ...shown, form: formOf(input) as AnyToolView["form"] } : shown;
}

/** How many times each sending action reached the made-up CRM: a double tap must count once. */
export const sampleCommSends = { newsletter: 0, campaign: 0 };

export async function sampleCommToolAct(input: ToolRequest): Promise<AnyToolAct> {
  const again = () => sampleCommTool({ tool: input.tool, ...(input.id ? { id: input.id } : {}), ...(input.filters ? { filters: input.filters } : {}) });
  const done = (message: string, over: Partial<AnyToolAct> = {}): AnyToolAct => ({ done: true, message, gone: false, view: again(), open: null, go: null, ...over });
  const values = input.values ?? {};
  const key = `${input.tool as Tool}:${input.action}`;
  // The made-up CRM answers like the real one: slowly enough for a second tap to arrive while the first travels.
  if (key === "newsletter-item:send" || key === "outreach-list:start") await new Promise<void>((resolve) => setTimeout(() => resolve(), 600));
  switch (key) {
    case "mail-thread:attachment": return done("captura-exemplu.pdf", { open: "https://exemplu.invalid/atasament-de-exemplu.pdf" });
    case "mail-thread:unread": state.unread = 1; return done("Marcată ca necitită.");
    case "mail-thread:status": state.threadStatus = input.target ?? "open"; return done(input.target === "archived" ? "Conversația a fost arhivată." : input.target === "spam" ? "Conversația a fost mutată în spam." : "Conversația a fost redeschisă.");
    case "mail-thread:trash": state.threadStatus = "trash"; return done("Conversația a fost mutată în Coș.");
    case "mail-thread:restore": state.threadStatus = "open"; return done("Conversația a fost restaurată.");
    case "mail-thread:purge": case "mail:purge-all": state.threadStatus = "gone"; return key === "mail:purge-all" ? done("Șterse definitiv: 1 conversații, 2 mesaje.") : { ...done("Șterse definitiv: 1 conversații, 2 mesaje."), gone: true, view: null };
    case "outreach-list:message": state.campaignSubject = values["subject"] ?? state.campaignSubject; state.campaignStatus = values["status"] === "ready" ? "ready" : "draft"; return done("Mesajul a fost salvat.");
    case "outreach-list:test": return done("Mesajul de test a fost trimis.");
    case "outreach-list:settings": return done("Setările au fost salvate.");
    case "outreach-list:start":
      if (state.campaignStatus !== "ready") return { ...done("Trimiterea a pornit deja."), done: false };
      sampleCommSends.campaign += 1; state.campaignStatus = "sending"; return done("Trimiterea a pornit.");
    case "outreach-list:pause": state.campaignStatus = "paused"; return done("Trimiterea este în pauză.");
    case "outreach-list:resume": state.campaignStatus = "sending"; return done("Trimiterea a fost reluată.");
    case "outreach-recipient:retry": return done("Destinatarul va fi reluat.");
    case "outreach-recipient:bounce": return done("Destinatarul a fost marcat ca respins.");
    case "outreach-recipient:exclude": return done("Destinatarul a fost exclus.");
    case "newsletter:new": state.draftGone = false; state.draftSent = false; return { done: true, message: "Ciorna a fost creată.", gone: false, view: null, open: null, go: ref("newsletter-item", ID.draft) };
    case "newsletter-item:content": state.draftSubject = values["subject"] ?? state.draftSubject; return done("Ciorna a fost salvată.");
    case "newsletter-item:audience": return done("Ciorna a fost salvată.");
    case "newsletter-item:add": state.sections = [...state.sections, { type: "Text", summary: "[Scrie aici textul.]" }]; return done("Secțiunea a fost adăugată.");
    case "newsletter-item:test": return done("Testul a fost trimis la admin@exemplu.invalid.");
    case "newsletter-item:schedule": return done("Newsletterul e programat pentru 15 ian. 2027, 09:30.");
    case "newsletter-item:unschedule": return done("Programarea a fost anulată; newsletterul e din nou ciornă.");
    case "newsletter-item:send":
      // The second request finds the newsletter already on its way and starts nothing.
      if (state.draftSent) return { ...done("Trimiterea a pornit deja."), done: false };
      sampleCommSends.newsletter += 1; state.draftSent = true; return done("Trimiterea a pornit către 37 de destinatari.");
    case "newsletter-item:retry": return done("1 destinatar reluat.");
    case "newsletter-item:delete": state.draftGone = true; return { ...done("Ciorna a fost ștearsă."), gone: true, view: null };
    case "newsletter-section:edit": state.sectionText = values["text"] ?? state.sectionText; return done("Ciorna a fost salvată.");
    case "newsletter-section:row-add": return done("Rândul a fost adăugat.");
    case "newsletter-section:up": case "newsletter-section:down": return done("Secțiunea a fost mutată.");
    case "newsletter-section:remove": return { ...done("Secțiunea a fost ștearsă."), gone: true, view: null };
    case "news:new": state.newsTitle = values["title"] ?? state.newsTitle; return { done: true, message: "Noutatea a fost salvată.", gone: false, view: null, open: null, go: ref("news-item", ID.news) };
    case "news-item:edit": state.newsTitle = values["title"] ?? state.newsTitle; return done("Noutatea a fost salvată.");
    case "news-item:toggle": state.newsPublished = !state.newsPublished; return done(state.newsPublished ? "Noutatea e publicată." : "Noutatea a fost retrasă.");
    case "blog:new": state.postTitle = values["title"] ?? state.postTitle; return { done: true, message: "Articolul a fost salvat.", gone: false, view: null, open: null, go: ref("blog-post", ID.post) };
    case "blog-post:fields": state.postTitle = values["title"] ?? state.postTitle; return done("Articolul a fost salvat.");
    case "blog-post:content": state.postContent = values["content"] ?? state.postContent; return done("Articolul a fost salvat.");
    case "blog-post:toggle": state.postPublished = !state.postPublished; return done(state.postPublished ? "Articolul a fost publicat." : "Articolul a fost retras din publicare.");
    case "blog-post:delete": return { ...done("Articolul a fost șters."), gone: true, view: null };
    default: throw new Error("Acțiunea nu a putut fi făcută. Încearcă din nou.");
  }
}
