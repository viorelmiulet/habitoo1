/**
 * Copertele paginilor publice (SP2), ca `F` din `docs/model-site.html`: pentru fiecare pagină, desenul ei
 * și cele două carduri albe. Tot ce scrie pe carduri este un exemplu inventat (fără persoane, fără date reale);
 * componenta de copertă pune eticheta „Exemplu”. Nu există două coperte la fel: fiecare are alt desen și alt conținut.
 */
import type { HbGlyph } from "@/components/icons/hb-glyphs";
import type { CoverShot } from "./site-shots";

export type CoverLine = { glyph: HbGlyph; text: string; value?: string };
export type CoverCard = { title?: string; note?: string; rows?: CoverLine[] };
/** `shot`: pagina arată o captură din interfața nouă în locul celor două carduri (SP4); cardurile rămân descrierea ei. */
export type PageCover = { glyph: HbGlyph; label: string; first: CoverCard; second: CoverCard; shot?: CoverShot };

const row = (glyph: HbGlyph, text: string, value?: string): CoverLine => ({ glyph, text, value });

export const PAGE_COVERS: Record<string, PageCover> = {
  "/functionalitati": {
    glyph: "sli",
    label: "Exemplu: modulele agenției într-un singur loc, de la proprietăți și lead-uri la contracte și publicarea pe portaluri.",
    first: { title: "Tot ce folosește agenția", rows: [row("pro", "Proprietăți"), row("lea", "Lead-uri"), row("con", "Contracte")] },
    second: { rows: [row("por", "Publicare pe portaluri", "Din fișă")] },
  },
  "/functionalitati/proprietati": {
    glyph: "pro",
    shot: { web: "pro", screen: "Proprietăți" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Proprietăți.",
    first: { title: "Apartament 2 camere", note: "Militari, 54 mp, etaj 3", rows: [row("por", "Publicat pe 6 portaluri")] },
    second: { rows: [row("cal", "Vizionare", "16:30"), row("own", "Proprietar notat")] },
  },
  "/functionalitati/ansambluri-rezidentiale": {
    glyph: "ans",
    shot: { web: "ans", screen: "Ansambluri" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Ansambluri.",
    first: { title: "Bloc nou, 42 de unități", rows: [row("ans", "Disponibile", "17"), row("con", "Rezervate", "5")] },
    second: { rows: [row("por", "Retrase la vânzare", "Automat")] },
  },
  "/functionalitati/contacte": {
    glyph: "cli",
    shot: { web: "cli", screen: "Contacte" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Contacte.",
    first: { title: "Client cumpărător", note: "Venit de pe un portal", rows: [row("cer", "Cereri", "2"), row("lea", "Lead-uri", "1")] },
    second: { rows: [row("act", "Ultima discuție", "ieri")] },
  },
  "/functionalitati/cereri": {
    glyph: "cer",
    shot: { web: "cer", screen: "Cereri" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Cereri.",
    first: { title: "Cerere de cumpărare", note: "2 camere, Militari, buget stabilit", rows: [row("mat", "Proprietăți potrivite", "5")] },
    second: { rows: [row("cli", "Client legat")] },
  },
  "/functionalitati/lead-uri": {
    glyph: "lea",
    shot: { web: "lea", screen: "Lead-uri" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Lead-uri.",
    first: { title: "Lead nou", note: "De pe portal, apartament 2 camere", rows: [row("usr", "Agent responsabil", "Ales")] },
    second: { rows: [row("lea", "Etapă", "Vizionare")] },
  },
  "/functionalitati/potriviri-automate": {
    glyph: "mat",
    shot: { web: "mat", screen: "Potriviri" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Potriviri.",
    first: { title: "Potrivire găsită", note: "Buget, zonă și camere potrivite", rows: [row("pro", "Apartament 2 camere")] },
    second: { rows: [row("cer", "Cerere de cumpărare", "92 din 100")] },
  },
  "/functionalitati/activitati": {
    glyph: "act",
    shot: { web: "act", screen: "Activități" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Activități.",
    first: { title: "De făcut azi", rows: [row("act", "Apel de revenire", "10:00"), row("cal", "Vizionare", "16:30")] },
    second: { rows: [row("con", "Sarcină încheiată", "Gata")] },
  },
  "/functionalitati/calendar": {
    glyph: "cal",
    shot: { web: "cal", screen: "Calendar" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Calendar.",
    first: { title: "Joi", note: "2 programări", rows: [row("cal", "Vizionare", "11:00"), row("cli", "Întâlnire", "14:00")] },
    second: { rows: [row("usr", "Agenda agenției")] },
  },
  "/functionalitati/obiective": {
    glyph: "obi",
    shot: { web: "obi", screen: "Obiective" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Obiective.",
    first: { title: "Obiectivul lunii", rows: [row("lea", "Lead-uri", "12 din 20"), row("cal", "Vizionări", "7 din 10")] },
    second: { rows: [row("com", "Comision", "60%")] },
  },
  "/functionalitati/dashboard": {
    glyph: "hom",
    shot: { web: "hom", screen: "Acasă" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Acasă.",
    first: { title: "Bună dimineața", note: "Ai 3 lucruri de făcut azi", rows: [row("cal", "Vizionare", "16:30")] },
    second: { rows: [row("lea", "Lead-uri noi", "4"), row("pro", "Proprietăți active", "38")] },
  },
  "/functionalitati/rapoarte": {
    glyph: "rap",
    shot: { web: "rap", screen: "Rapoarte" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Rapoarte.",
    first: { title: "Lead-uri pe surse", rows: [row("por", "Portaluri", "14"), row("web", "Site", "6")] },
    second: { rows: [row("rap", "Tranzacții luna aceasta", "3")] },
  },
  "/functionalitati/contracte": {
    glyph: "con",
    shot: { web: "con", screen: "Contracte" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Contracte.",
    first: { title: "Contract de intermediere", rows: [row("usr", "Client", "Semnat"), row("age", "Agenție", "Semnat")] },
    second: { rows: [row("con", "PDF final", "Gata")] },
  },
  "/functionalitati/echipa-si-roluri": {
    glyph: "usr",
    shot: { web: "usr", screen: "Agenți" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Agenți.",
    first: { title: "Echipa agenției", rows: [row("age", "Administrator", "1"), row("usr", "Agenți", "4")] },
    second: { rows: [row("env", "Invitație trimisă", "În așteptare")] },
  },
  "/functionalitati/aplicatie-mobil": {
    glyph: "cam",
    shot: { phone: "tel-lea", screen: "Lead-uri din aplicația de telefon" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Lead-uri din aplicația de telefon.",
    first: { title: "La vizionare", note: "Notezi clientul pe loc", rows: [row("cli", "Contact adăugat")] },
    second: { rows: [row("cam", "Act fotografiat", "Completat")] },
  },
  "/anunturi-proprietari": {
    glyph: "own",
    shot: { web: "own", screen: "Anunțuri particulari" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Anunțuri particulari.",
    first: { title: "Anunț de la proprietar", note: "Apartament 2 camere, Titan", rows: [row("pin", "Sector 3")] },
    second: { rows: [row("own", "Importat în portofoliu", "Ciornă")] },
  },
  "/analiza-comparativa-de-piata": {
    glyph: "acp",
    shot: { web: "acp", screen: "Analize salvate" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Analize salvate.",
    first: { title: "Analiză comparativă", note: "Din 8 oferte comparabile", rows: [row("acp", "Scor de încredere", "Ridicat")] },
    second: { rows: [row("rap", "Ajustare pentru etaj", "Explicată")] },
  },
  "/colaborare-intre-agentii": {
    glyph: "col",
    shot: { web: "col", screen: "Colaborare" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Colaborare.",
    first: { title: "Agenția A și Agenția B", note: "Comision stabilit înainte de vizionare" },
    second: { rows: [row("com", "Partener", "50%")] },
  },
  "/comisioane-agenti-imobiliari": {
    glyph: "com",
    shot: { web: "com", screen: "Comisioane" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Comisioane.",
    first: { title: "Tranzacție de vânzare", rows: [row("age", "Comisionul agenției", "De încasat"), row("usr", "Suma agentului", "Notată")] },
    second: { rows: [row("rap", "Export", "Excel, CSV, PDF")] },
  },
  "/import-proprietati": {
    glyph: "web",
    shot: { web: "web", screen: "Proprietăți, afișate ca listă" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Proprietăți, afișate ca listă.",
    first: { title: "Previzualizare import", rows: [row("pro", "Proprietăți", "128"), row("cli", "De completat", "6")] },
    second: { rows: [row("sca", "Dubluri", "0")] },
  },
  "/extensie-chrome": {
    glyph: "ext",
    shot: { web: "ext", screen: "Conectează extensia Habitoo Catch" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Conectează extensia Habitoo Catch.",
    first: { title: "Anunț găsit pe un portal", rows: [row("ext", "Importă în Habitoo")] },
    second: { rows: [row("pro", "Proprietate ciornă", "Salvată")] },
  },
  "/aplicatie-mobila": {
    glyph: "tel",
    shot: { phone: "tel", screen: "Acasă din aplicația de telefon" },
    label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Acasă din aplicația de telefon.",
    first: { title: "16:30", note: "Vizionare, Militari", rows: [row("pin", "Traseu")] },
    second: { rows: [row("lea", "Lead nou", "acum")] },
  },
  "/integrari": {
    glyph: "fee",
    label: "Exemplu: o singură fișă trimisă pe mai multe portaluri, fiecare cu starea lui.",
    first: { title: "O fișă, toate portalurile", rows: [row("por", "Portal A", "Activ"), row("por", "Portal B", "Activ")] },
    second: { rows: [row("por", "Portal C", "În verificare")] },
  },
  "/preturi": {
    glyph: "abo",
    label: "Exemplu: un preț pe agenție, cu Habi inclus și 90 de zile gratuite.",
    first: { title: "Un preț pe agenție", rows: [row("usr", "Conturi", "după plan"), row("habi", "Habi", "Inclus")] },
    second: { rows: [row("abo", "Perioada gratuită", "90 de zile")] },
  },
  "/dictionar-imobiliar": {
    glyph: "jur",
    label: "Exemplu: doi termeni din dicționar, Decomandat și Releveu, cu explicația lor pe scurt.",
    first: { title: "Decomandat", note: "Fiecare cameră are intrare din hol." },
    second: { title: "Releveu", note: "Desenul la scară al locuinței." },
  },
  "/despre": {
    glyph: "age",
    label: "Exemplu: o agenție care lucrează într-un singur sistem, cu echipa, portofoliul și lead-urile legate.",
    first: { title: "O agenție, un singur sistem", rows: [row("usr", "Echipa", "Roluri"), row("pro", "Portofoliu", "Legat")] },
    second: { rows: [row("lea", "Lead-uri", "Cu istoric")] },
  },
  "/contact": {
    glyph: "env",
    label: "Exemplu: o solicitare de demonstrație trimisă, cu pașii care urmează.",
    first: { title: "Solicitare trimisă", note: "Vreau o demonstrație", rows: [row("cal", "Demonstrație", "Programată")] },
    second: { rows: [row("tic", "Răspuns", "Pe email")] },
  },
  "/intrebari-frecvente": {
    glyph: "tic",
    label: "Exemplu: întrebări grupate pe subiecte, de la portaluri și prețuri la import și cont.",
    first: { title: "Întrebări pe subiecte", rows: [row("por", "Portaluri"), row("abo", "Prețuri și probă")] },
    second: { rows: [row("inb", "Import din alt CRM")] },
  },
  "/comparatie": {
    glyph: "rec",
    label: "Exemplu: listă de verificare pentru alegerea unui CRM imobiliar, cu puncte bifate.",
    first: { title: "Listă de verificare", rows: [row("por", "Publicare pe portaluri", "Verificat"), row("usr", "Roluri în echipă", "Verificat")] },
    second: { rows: [row("abo", "Preț pe agenție", "De comparat")] },
  },
  "/comparatie/cost-crm-pe-agentie-vs-pe-agent": {
    glyph: "cos",
    label: "Exemplu de calcul: costul pe an cu preț pe agent, alături de un preț pe agenție.",
    first: { title: "Calcul de cost", note: "Exemplu cu 6 agenți", rows: [row("usr", "Preț pe agent", "Pe an")] },
    second: { rows: [row("age", "Preț pe agenție", "Pe an")] },
  },
  "/alternative": {
    glyph: "inb",
    label: "Exemplu de mutare din alt CRM: proprietăți aduse, echipa invitată și portalurile de reactivat.",
    first: { title: "Mutarea din alt CRM", rows: [row("pro", "Proprietăți aduse", "128"), row("usr", "Echipa invitată", "5")] },
    second: { rows: [row("por", "Portaluri", "De reactivat")] },
  },
  "/agentii": {
    glyph: "pin",
    label: "Exemplu: lista agențiilor partenere, cu numele, orașul și ofertele publice ale fiecăreia.",
    first: { title: "Agenție parteneră", note: "Nume, logo și oraș", rows: [row("pro", "Oferte publice")] },
    second: { rows: [row("col", "Colaborare între agenții")] },
  },
  "/dezvoltatori": {
    glyph: "set",
    label: "Exemplu: o cheie de test pentru Partner API și feedul pentru site-ul agenției.",
    first: { title: "Partner API", note: "Cheie de test", rows: [row("api", "Anunțuri", "JSON")] },
    second: { rows: [row("fee", "Feed pentru site", "Cu token")] },
  },
};

export function pageCover(path: string): PageCover | undefined {
  return PAGE_COVERS[path];
}

/** Desenul unei funcții din cuprins, după adresa ei; necunoscutele primesc desenul general. */
export function featureGlyph(to: string): HbGlyph {
  return PAGE_COVERS[to]?.glyph ?? "sli";
}

/** Desenele de la „Ce câștigi”, în ordinea beneficiilor paginii. */
export const BENEFIT_GLYPHS: Record<string, HbGlyph[]> = {
  proprietati: ["pro", "stu", "act", "cer", "por"],
  "ansambluri-rezidentiale": ["ans", "pro", "bel", "por", "fee", "age"],
  contacte: ["cli", "web", "lea", "pro", "jur"],
  cereri: ["cer", "obi", "mat", "cli", "sli"],
  "lead-uri": ["lea", "sli", "usr", "cli", "por"],
  "potriviri-automate": ["cer", "pro", "sli", "mat", "bel"],
  activitati: ["cli", "cal", "sli", "act", "jur"],
  calendar: ["cal", "sli", "usr", "act"],
  obiective: ["obi", "rap", "usr", "com"],
  dashboard: ["cal", "age", "rap", "cer"],
  rapoarte: ["pro", "web", "lea", "usr", "jur"],
  contracte: ["con", "jur", "sca", "blo", "rap"],
  "echipa-si-roluri": ["env", "usr", "pro", "age", "com"],
  "aplicatie-mobil": ["act", "cam", "lea", "cal"],
};

/** Coperta unui portal ia culoarea grupului lui: publicare directă, preluare automată sau reclame. */
export type PortalGroup = "direct" | "feed" | "ads";
export const PORTAL_GROUPS: Record<PortalGroup, { glyph: HbGlyph; title: string; first: CoverLine; second: CoverLine }> = {
  direct: { glyph: "api", title: "Publicare directă", first: row("api", "Anunț trimis", "Activ"), second: row("pro", "Modificare trimisă", "Publicată") },
  feed: { glyph: "por", title: "Preluare automată", first: row("por", "Ofertă bifată", "Activ"), second: row("fee", "Modificarea prețului", "Preluată") },
  ads: { glyph: "meg", title: "Reclame", first: row("meg", "Anunț în catalog", "Activ"), second: row("fee", "Catalog", "La zi") },
};

/** „Cum lucrezi” pentru paginile care nu aveau pași; fiecare pas rezumă textul existent al paginii, fără promisiuni noi. */
export const PAGE_STEPS: Record<string, { title: string; text: string }[]> = {
  "/anunturi-proprietari": [
    { title: "Alegi zona", text: "Cauți județul și localitatea după nume și bifezi una sau mai multe zone." },
    { title: "Filtrezi", text: "După tip, camere, preț și suprafață." },
    { title: "Verifici", text: "Citești comentariile lăsate la anunț de agenții din agențiile active." },
    { title: "Imporți", text: "Confirmi că ai acordul proprietarului, iar anunțul intră în portofoliu ca ciornă." },
  ],
  "/analiza-comparativa-de-piata": [
    { title: "Alegi sursele", text: "Proprietățile agenției, ofertele partenerilor și ofertele de piață sunt bifate implicit." },
    { title: "Vezi comparabilele", text: "Fiecare ofertă primește un scor de similaritate din 100." },
    { title: "Decizi", text: "Incluzi sau excluzi orice comparabil, iar analiza se recalculează." },
    { title: "Trimiți raportul", text: "Generezi un raport PDF dintr-o versiune salvată." },
  ],
  "/colaborare-intre-agentii": [
    { title: "Activezi", text: "În fila Publicare a proprietății pornești „Colaborare”." },
    { title: "Scrii comisionul", text: "Procentul oferit și, opțional, condițiile." },
    { title: "Primești propuneri", text: "Agenția parteneră îți propune un client potrivit." },
    { title: "Discutați", text: "Propunerea are un status și o discuție pe care o văd doar cele două agenții." },
  ],
  "/comisioane-agenti-imobiliari": [
    { title: "Adaugi tranzacția", text: "Data, vânzare sau închiriere, tipul proprietății și valoarea." },
    { title: "Scrii sumele", text: "Comisionul agenției și suma agentului, în EUR sau RON." },
    { title: "Marchezi starea", text: "De încasat, Încasat sau Anulat." },
    { title: "Exporți", text: "Excel, CSV sau PDF, cu filtrele aplicate." },
  ],
  "/import-proprietati": [
    { title: "Pregătești exportul", text: "Fișierul JSON cu proprietățile din IMMOFLUX, până la 24 MB." },
    { title: "Vezi previzualizarea", text: "Câte proprietăți vor fi create, actualizate sau sărite și de ce." },
    { title: "Echipa Habitoo importă", text: "Proprietățile sunt atribuite agentului ales, iar fotografiile se descarcă în fundal." },
    { title: "Verifici și publici", text: "Completezi ce lipsește și pornești tu publicarea, din fila Publicare." },
  ],
};
