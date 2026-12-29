import { FEATURE_PAGES } from "./feature-pages";
import { PRICING_MAIN_ANSWER } from "./plan-copy";
import { splitSentences } from "./sentences";
import { contentModified } from "./content-revisions";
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
/** Paragrafele de afișat sub caseta „Pe scurt”; fără casetă, introducerea rămâne întreagă. */
export function introBelowAnswer(path: string, paragraphs: string[]): string[] {
  if (!answerForPath(path) || !contentModified(path)) return paragraphs;
  return answerParts(paragraphs).rest;
}
export function answerForPath(path: string): string | undefined {
  if (MAIN_ANSWERS[path]) return MAIN_ANSWERS[path];
  const slug = path.split("/")[2];
  const page = path.startsWith("/functionalitati/") ? FEATURE_PAGES.find(p => p.slug === slug)
    : path.startsWith("/integrari/") ? [...INTEGRATION_PAGES, ...DYNAMIC_INTEGRATION_PAGES].find(p => p.slug === slug) : null;
  return page ? conciseAnswer(page.intro) : undefined;
}