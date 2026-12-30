import type { HbGlyph } from "@/components/icons/hb-glyphs";
import type { FaqItem } from "@/components/marketing/FaqSection";
import { plansOverviewAnswer } from "@/lib/marketing/plan-copy";
import { MOBILE_APP_FAQ_ANSWER } from "@/components/marketing/mobile-app-content";
import { joinNames, publicNonPortalNames, publicPortalListText } from "@/lib/portals/integration-pages";
import type { PortalDefinition } from "@/lib/portals/registry";

/** Conținutul paginii principale (browser-safe), folosit de pagină și de head/JSON-LD. */
export const HOME_TITLE = "Habitoo — CRM imobiliar cu AI pentru agențiile din România";
export const HOME_DESCRIPTION =
  "CRM imobiliar cu AI pentru agențiile din România: proprietăți, clienți, cereri și lead-uri, publicare pe portaluri și Habi – asistentul AI.";

/** Răspunsul despre portaluri: numărul și lista vin din aceeași sursă ca numărul afișat pe site. */
export function homePortalsAnswer(dynamic?: PortalDefinition[]): string {
  const other = publicNonPortalNames();
  return `Din Habitoo poți publica pe ${publicPortalListText(dynamic)}. Alegi pentru fiecare anunț pe ce portaluri apare. Modificările se trimit când apeși „Publică”, iar portalurile care preiau anunțurile prin feed le actualizează la următoarea sincronizare.${other.length ? ` Poți trimite anunțurile și în ${joinNames(other)}, pentru reclame și afișare în Facebook și Instagram, alegând pe fiecare anunț dacă intră în catalog.` : ""}`;
}

/** Întrebările de pe prima pagină; pagina și JSON-LD primesc aceeași listă. */
export function homeFaq(dynamic?: PortalDefinition[]): FaqItem[] {
  return [
  {
    q: "Ce este Habitoo CRM?",
    a: "Habitoo CRM este un CRM imobiliar pentru agențiile din România. Ține într-un singur loc proprietățile, clienții, cererile și lead-urile, face automat potrivirea între cereri și proprietăți și publică anunțurile pe portalurile imobiliare direct din aplicație.",
  },
  {
    q: "Ce este un CRM imobiliar și de ce are nevoie o agenție de el?",
    a: "Un CRM imobiliar este un program în care agenția își gestionează portofoliul, clienții și tranzacțiile. Fără el, informația stă în telefoane, foi de calcul și conversații separate, iar oportunitățile se pierd între agenți. Cu un CRM, fiecare cerere, vizionare și ofertă rămâne înregistrată și vizibilă pentru echipă.",
  },
  {
    q: "Pe ce portaluri imobiliare pot publica anunțurile din Habitoo?",
    a: homePortalsAnswer(dynamic),
  },
  {
    q: "Cum funcționează potrivirea automată dintre cereri și proprietăți?",
    a: "Habitoo compară criteriile fiecărei cereri (tip de tranzacție, buget, oraș și zonă, număr de camere, suprafață, tip de proprietate și facilități) cu proprietățile din portofoliu și calculează un scor. Fiecare potrivire vine cu motivele ei, iar lista se actualizează automat când se schimbă o cerere sau o proprietate.",
  },
  {
    q: "Pot aduce în Habitoo proprietățile dintr-un alt CRM?",
    a: "Da, din IMMOFLUX: proprietățile se importă cu fotografii, caracteristici și locație, ca ciorne, fără publicare automată. Importul îl face echipa Habitoo pentru agenția ta. Detaliile sunt pe pagina Import proprietăți.",
  },
  {
    q: "Cât costă Habitoo CRM?",
    a: plansOverviewAnswer(),
  },
  {
    q: "Pot testa Habitoo gratuit?",
    a: "Da. Orice agenție poate folosi Habitoo gratuit 90 de zile, fără card bancar. Îți creezi agenția, inviți colegii și adaugi proprietăți, iar la final alegi planul potrivit.",
  },
  {
    q: "Datele agenției mele sunt separate de ale altor agenții?",
    a: "Da. Fiecare agenție are propriul spațiu de lucru, iar utilizatorii văd doar datele agenției lor, în funcție de rol: administratorul vede toată agenția, iar agentul vede ce i-a fost atribuit. Modificările importante rămân înregistrate într-un jurnal de audit.",
  },
  {
    q: "Pot colabora cu alte agenții din Habitoo?",
    a: "Da. Habitoo are un modul de colaborare de tip MLS: o agenție marchează proprietăți ca disponibile pentru colaborare, cu un comision stabilit, iar celelalte agenții din Habitoo le pot propune propriilor clienți. Discuția despre fiecare propunere are loc direct în aplicație.",
  },
  {
    q: "Există aplicație mobilă pentru Habitoo?",
    a: MOBILE_APP_FAQ_ANSWER,
  },
  {
    q: "Ce poate face Habi – asistentul AI?",
    a: "Habi – asistentul AI te ajută în munca de zi cu zi: răspunde la întrebări despre clienți, cereri, lead-uri și priorități; AI Marketing scrie titluri, descrieri și postări pentru anunțuri; Studio AI îmbunătățește fotografiile, face video din poză și creează imagini de marketing; vocea AI în română narează videoclipurile proprietăților; analiza comparativă de preț (ACP) primește un comentariu AI; iar în contracte datele din actele de identitate se citesc automat. Principiul rămâne același: AI-ul propune, agentul aprobă. Nimic nu se trimite fără acordul tău.",
  },
  ];
}

export const HOME_FAQ: FaqItem[] = homeFaq();

/** O funcție din grila „Tot ce folosește agenția”: desenul ei, numele, o linie scurtă și pagina reală la care duce. */
export type HomeFunction = { glyph: HbGlyph; title: string; text: string; to: string };

/**
 * Grila de pe prima pagină, în ordinea din modelul aprobat (`docs/model-site.html`, `FN`).
 * Fiecare intrare duce la pagina ei publică; Studio AI și Floor Planner nu au încă pagină proprie
 * și duc la lista de funcționalități.
 */
export const HOME_FUNCTIONS: HomeFunction[] = [
  { glyph: "pro", title: "Proprietăți", text: "Fișă, poze, stare", to: "/functionalitati/proprietati" },
  { glyph: "ans", title: "Ansambluri", text: "Unități și investiții", to: "/functionalitati/ansambluri-rezidentiale" },
  { glyph: "cli", title: "Contacte", text: "Istoricul clientului", to: "/functionalitati/contacte" },
  { glyph: "cer", title: "Cereri", text: "Ce caută clientul", to: "/functionalitati/cereri" },
  { glyph: "lea", title: "Lead-uri", text: "Nouă etape", to: "/functionalitati/lead-uri" },
  { glyph: "mat", title: "Potriviri automate", text: "Cu scor și motive", to: "/functionalitati/potriviri-automate" },
  { glyph: "act", title: "Activități", text: "Apeluri și reveniri", to: "/functionalitati/activitati" },
  { glyph: "cal", title: "Calendar", text: "Vizionările echipei", to: "/functionalitati/calendar" },
  { glyph: "con", title: "Contracte", text: "Semnate pe ecran", to: "/functionalitati/contracte" },
  { glyph: "col", title: "Colaborare", text: "Între agenții", to: "/colaborare-intre-agentii" },
  { glyph: "own", title: "Anunțuri de la proprietari", text: "Pe zone și cartiere", to: "/anunturi-proprietari" },
  { glyph: "acp", title: "Analiză de piață", text: "Prețul, explicat", to: "/analiza-comparativa-de-piata" },
  { glyph: "com", title: "Comisioane", text: "Pe agent și tranzacție", to: "/comisioane-agenti-imobiliari" },
  { glyph: "obi", title: "Obiective", text: "Pe lună, pe agent", to: "/functionalitati/obiective" },
  { glyph: "rap", title: "Rapoarte", text: "Cifrele agenției", to: "/functionalitati/rapoarte" },
  { glyph: "usr", title: "Echipă și roluri", text: "Drepturi clare", to: "/functionalitati/echipa-si-roluri" },
  { glyph: "stu", title: "Studio AI", text: "Poze și video", to: "/functionalitati" },
  { glyph: "pln", title: "Floor Planner", text: "Planuri de locuințe", to: "/functionalitati" },
  { glyph: "tel", title: "Aplicația de telefon", text: "Pentru Android", to: "/aplicatie-mobila" },
  { glyph: "ext", title: "Extensia Chrome", text: "Preluare cu un clic", to: "/extensie-chrome" },
];

/** „De la anunț la semnare”, cu textele din modelul aprobat. */
export const HOME_STEPS = [
  ["Preiei", "Din Chrome, din alt CRM sau manual."],
  ["Habi completează", "Fișa, textul și ordinea pozelor. Vezi ce a completat."],
  ["Publici", "Pe portalurile alese, dintr-un singur loc."],
  ["Semnezi", "Contractul se completează din fișe și se semnează pe ecran."],
] as const;

/** „Aceleași ecrane, la birou și pe teren” (SP4): filele și capturile lor (`src/lib/marketing/site-shots.ts`). */
export const HOME_SCREENS = {
  title: "Aceleași ecrane, la birou și pe teren",
  text: "Platforma web și aplicația de telefon au aceleași iconițe și aceleași date.",
  tabs: [
    { shot: "hom", label: "Acasă", alt: "Acasă în platforma web Habitoo: Habi lângă salut, cifrele zilei, următoarea vizionare, ce te așteaptă și toate funcțiile ca iconițe." },
    { shot: "pro", label: "Proprietăți", alt: "Proprietățile agenției în platforma web Habitoo, afișate pe carduri cu imagine, preț și stare." },
    { shot: "lea", label: "Lead-uri", alt: "Lead-urile în platforma web Habitoo, pe coloane după etapă, fiecare cu numărul și valoarea ei." },
  ],
  phoneAlt: "Acasă în aplicația de telefon Habitoo: cifrele zilei, Habi, funcțiile ca iconițe și bara de jos cu butonul auriu de adăugare.",
} as const;

/**
 * „Habi pregătește, tu aprobi” (SP4). Cele patru lucruri sunt funcții care există azi: răspunsul pregătit la un lead,
 * completarea fișei din text și poze, descrierea cu ordinea pozelor și coperta, recomandările zilei. Conversația este
 * un exemplu inventat și așa este și etichetată.
 */
export const HOME_HABI = {
  title: "Habi pregătește, tu aprobi",
  text: "Asistentul AI al agenției tale. Nu trimite și nu schimbă nimic fără acordul tău.",
  does: [
    { glyph: "wha", text: "Pregătește răspunsul pentru client" },
    { glyph: "pro", text: "Completează fișa din text și poze" },
    { glyph: "stu", text: "Scrie descrierea și alege coperta" },
    { glyph: "lea", text: "Îți spune pe cine să suni azi" },
  ],
  chat: {
    label: "Exemplu de conversație: un client întreabă dacă apartamentul mai este disponibil, iar Habi pregătește răspunsul pe care agentul îl editează sau îl trimite.",
    tag: "Exemplu",
    client: "Bună ziua, mai e disponibil apartamentul din Militari?",
    note: "Habi a pregătit răspunsul",
    reply: "Bună ziua, da, este disponibil. Vă putem aștepta la o vizionare joi, între 17 și 18. Vă convine?",
    edit: "Editează",
    send: "Trimite",
  },
  hello: "Salut, sunt Habi!",
} as const;

/** Coperta paginii principale (SP4): platforma web și telefonul împreună. */
export const HOME_COVER = {
  shot: { web: "hom", phone: "tel", screen: "Acasă" },
  label: "Exemplu de ecran Habitoo, captură cu date de exemplu: ecranul Acasă în platforma web și în aplicația de telefon.",
} as const;
