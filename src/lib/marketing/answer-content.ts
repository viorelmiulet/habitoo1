import { FEATURE_PAGES } from "./feature-pages";
import { PRICING_HERO_TEXT, PRICING_MAIN_ANSWER } from "./plan-copy";
import { splitSentences } from "./sentences";
import { INTEGRATION_PAGES, DYNAMIC_INTEGRATION_PAGES } from "@/lib/portals/integration-pages";

export const MAIN_ANSWERS: Record<string, string> = {
  "/preturi": PRICING_MAIN_ANSWER,
  "/anunturi-proprietari": "Habitoo adună anunțurile de la proprietari din Storia, OLX, Romimo, Imoradar24, Anuntul.ro și HomeZZ într-o listă filtrabilă pe județ, oraș și cartier. Vezi ofertele din zona ta fără să deschizi fiecare portal separat. Importul în portofoliu necesită acordul proprietarului, creează o ciornă și nu publică automat anunțul.",
  "/analiza-comparativa-de-piata": "Analiza comparativă de piață din Habitoo compară proprietatea cu ofertele similare ale agenției, partenerilor și pieței. Calculul folosește ponderi fixe, ajustări explicate și prețurile cerute în anunțuri, nu tranzacții confirmate. Obții un interval de preț și un raport PDF. Comentariul AI opțional nu schimbă valorile calculate.",
  "/colaborare-intre-agentii": "Colaborarea din Habitoo permite agențiilor participante să ofere proprietăți partenerilor, cu comisionul stabilit de agenție. Agenții pot propune clienți și discuta privat, fără expunerea proprietarului. Alegi ofertele disponibile pentru colaborare și poți opri participarea. Habitoo nu încasează și nu împarte comisioanele și nu înlocuiește contractul dintre agenții.",
  "/comisioane-agenti-imobiliari": "Habitoo păstrează evidența comisionului agenției și a sumei agentului pentru fiecare tranzacție. Agentul vede propriile comisioane, iar administratorul urmărește întreaga agenție. Înregistrezi manual sumele, moneda și starea, apoi folosești rapoarte și exporturi Excel, CSV sau PDF. Conversiile folosesc cursul păstrat pentru tranzacție, fără schimbarea valorilor istorice.",
  "/import-proprietati": "Importul din Habitoo aduce proprietăți din IMMOFLUX cu fotografii și caracteristici sau din lista Anunțuri particulari, după confirmarea acordului proprietarului. Ofertele importate intră în portofoliul agenției ca ciorne și nu sunt publicate automat. Verifici datele și fotografiile înainte de utilizare, iar importul particularilor previne dublurile în aceeași agenție.",
  "/extensie-chrome": "Habitoo Catch este extensia Chrome care importă anunțul ales de pe OLX, Storia, Publi24 sau Imobiliare.ro în Habitoo. Poți pregăti și postări ale ofertelor tale în grupuri Facebook, cu numele și telefonul din profil. Tu alegi anunțul și confirmi acțiunea; importul nu publică automat proprietatea pe portaluri.",
  "/aplicatie-mobila": "Aplicația Habitoo pentru Android este disponibilă în Google Play și se folosește cu același cont ca pe site. Din aplicație vezi programul zilei, lucrezi cu lead-urile, clienții și proprietățile, adaugi poze și publici anunțurile pe portaluri. Tot din aplicație pregătești și semnezi contracte și vezi rapoartele. Activarea portalurilor și abonamentul rămân pe site. Versiunea pentru iPhone este în pregătire.",
};

/** Complete sentences taken from existing editorial introductions, never an AI rewrite. */
export function conciseAnswer(paragraphs: string[]): string {
  return answerParts(paragraphs).answer;
}
/**
 * Răspunsul scurt și restul introducerii, fără propozițiile luate în răspuns: aceeași propoziție
 * nu apare de două ori pe pagină.
 */
export function answerParts(paragraphs: string[]): { answer: string; rest: string[] } {
  let answer = "";
  let open = true;
  const rest: string[] = [];
  for (const paragraph of paragraphs) {
    if (!open) { rest.push(paragraph); continue; }
    const kept: string[] = [];
    for (const sentence of splitSentences(paragraph)) {
      const next = `${answer} ${sentence}`.trim();
      if (!open || next.split(/\s+/).length > 60) { open = false; kept.push(sentence); continue; }
      answer = next;
      if (answer.split(/\s+/).length >= 40) open = false;
    }
    if (kept.length) rest.push(kept.join(" "));
  }
  return { answer, rest };
}
/**
 * Textul de sub titlul mare (SP5): cel mult două propoziții scurte, ca în `docs/model-site.html`. Se iau primele
 * propoziții ale textului paginii, neschimbate; a doua intră numai dacă împreună încap în `HERO_LEAD_MAX`. Restul
 * rămâne întreg pe pagină, la „Pe larg” sau în răspunsul scurt de mai jos, o singură dată.
 */
export const HERO_LEAD_MAX = 220;
export const HERO_LEAD_SENTENCES = 2;
export function leadParts(paragraphs: readonly string[]): { lead: string; rest: string[] } {
  const [first = "", ...others] = paragraphs;
  const sentences = splitSentences(first);
  let taken = sentences.length ? 1 : 0;
  while (taken < HERO_LEAD_SENTENCES && taken < sentences.length && sentences.slice(0, taken + 1).join(" ").length <= HERO_LEAD_MAX) taken += 1;
  const left = sentences.slice(taken).join(" ");
  return { lead: sentences.slice(0, taken).join(" "), rest: [...(left ? [left] : []), ...others] };
}
/** Paginile al căror text de sub titlu este scris anume pentru ele; răspunsul scurt rămâne întreg mai jos. */
export const HERO_LEADS: Record<string, string> = { "/preturi": PRICING_HERO_TEXT };

function slugPage(path: string) {
  const slug = path.split("/")[2];
  return path.startsWith("/functionalitati/") ? FEATURE_PAGES.find(p => p.slug === slug)
    : path.startsWith("/integrari/") ? [...INTEGRATION_PAGES, ...DYNAMIC_INTEGRATION_PAGES].find(p => p.slug === slug) : undefined;
}
/**
 * Ce stă sub titlul paginii și ce rămâne de afișat mai jos. `text` este paragraful propriu al paginilor fără
 * răspuns scurt; `intro` este introducerea unei pagini de funcție sau de portal care nu se află în registrul static.
 */
export function heroParts(path: string, text?: string, intro?: readonly string[]): { lead: string; rest: string[] } {
  const own = HERO_LEADS[path];
  const answer = MAIN_ANSWERS[path];
  if (own) return { lead: own, rest: answer ? [answer] : text ? [text] : [] };
  if (answer) return leadParts([answer]);
  const paragraphs = intro ?? slugPage(path)?.intro;
  if (paragraphs?.length) return leadParts(paragraphs);
  return text ? leadParts([text]) : { lead: "", rest: [] };
}
/** Paragrafele de afișat la „Pe larg”: introducerea fără propozițiile de sub titlu. */
export function introBelowAnswer(path: string, paragraphs: string[]): string[] {
  return heroParts(path, undefined, paragraphs).rest;
}
export function answerForPath(path: string): string | undefined {
  if (MAIN_ANSWERS[path]) return MAIN_ANSWERS[path];
  const page = slugPage(path);
  return page ? conciseAnswer(page.intro) : undefined;
}