// Conținutul static al paginii publice „Agenții partenere”.
//
// Fără citiri din baza de date: agențiile propriu-zise le primește ruta din
// `listPublicPartners` (funcția publică `public_partner_agencies`). Textul de
// mai jos descrie programul de parteneriat și regulile concrete ale listei,
// deci pagina rămâne utilă și când lista este temporar goală.

import { publicPortalListText } from "@/lib/portals/integration-pages";
import type { PortalDefinition } from "@/lib/portals/registry";

export const PUBLIC_PARTNER_AGENCIES_PATH = "/agentii";

export const PUBLIC_PARTNER_AGENCIES_TITLE = "Agenții imobiliare partenere care folosesc Habitoo CRM";

export const PUBLIC_PARTNER_AGENCIES_DESCRIPTION =
  "Agențiile imobiliare care lucrează cu Habitoo CRM, ce oferă parteneriatul și cum apare o agenție în lista publică.";

/** Rutele publice existente pe care le poate trimite pagina. */
export type PartnerContentPath =
  | "/functionalitati"
  | "/integrari"
  | "/colaborare-intre-agentii"
  | "/anunturi-proprietari"
  | "/analiza-comparativa-de-piata"
  | "/preturi"
  | "/contact";

export type PartnerProgramSection = {
  title: string;
  text: string;
  to?: PartnerContentPath;
  linkLabel?: string;
};

/** Ce înseamnă, concret, calitatea de agenție parteneră Habitoo. */
export function partnerProgramSections(dynamic?: PortalDefinition[]): PartnerProgramSection[] {
  return [
  {
    title: "Un singur sistem pentru portofoliu și clienți",
    text: "Ca agenție parteneră, îți ții proprietățile, clienții, cererile, lead-urile și programările în Habitoo CRM. Din același loc vezi comisioanele, istoricul acțiunilor și rapoartele echipei, fără să copiezi datele în mai multe aplicații.",
    to: "/functionalitati",
    linkLabel: "Ce include platforma",
  },
  {
    title: "Anunțuri publicate pe portaluri dintr-un singur loc",
    text: `Publici și actualizezi anunțurile din Habitoo pe ${publicPortalListText(dynamic)}. Prețul, fotografiile și descrierea le completezi o singură dată.`,
    to: "/integrari",
    linkLabel: "Portaluri conectate",
  },
  {
    title: "Colaborare cu alte agenții din platformă",
    text: "Îți poți deschide proprietățile către alte agenții Habitoo, cu comisionul stabilit de tine. Agenția parteneră aduce clientul, iar datele proprietarului și notele interne rămân în agenția care a publicat proprietatea.",
    to: "/colaborare-intre-agentii",
    linkLabel: "Cum funcționează colaborarea",
  },
  {
    title: "Cereri de la proprietari și potriviri automate",
    text: "Cererile venite de la proprietari intră direct în contul agenției tale, iar fiecare lead primește potriviri automate cu portofoliul existent, pe criteriile de preț, zonă și număr de camere. Vezi potrivirile din fișa lead-ului și din fișa proprietății.",
    to: "/anunturi-proprietari",
    linkLabel: "Anunțuri de la proprietari",
  },
  {
    title: "Piața analizată din date reale, nu din estimări",
    text: "Analiza comparativă de piață (ACP) construiește comparații din ofertele agenției, din colaborări și din sursele de piață autorizate, cu istoric de prețuri și durată pe piață. Habitoo nu cumpără anunțuri și nu publică promovări plătite în numele agenției tale.",
    to: "/analiza-comparativa-de-piata",
    linkLabel: "Despre ACP",
  },
  ];
}

/** Regulile concrete care decid cine apare în lista publică. */
export const partnerListingRules: { title: string; text: string }[] = [
  {
    title: "Agențiile reale rămân în listă",
    text: "Numele și logo-ul agențiilor reale apar automat și rămân în listă, inclusiv după încheierea perioadei de utilizare. Conturile demonstrative și agențiile care au cerut să fie ascunse nu apar.",
  },
  {
    title: "Fără cerere de înscriere și fără taxă",
    text: "Numele și logo-ul agenției (sau inițialele, dacă nu a încărcat încă un logo) apar automat, fără dosar de parteneriat și fără cost de listare.",
  },
  {
    title: "Pagină proprie de profil",
    text: "Fiecare agenție din listă are o pagină proprie, cu numele, logo-ul, localitatea, descrierea și ofertele ei publice. Descrierea o poți scrie tu, în Setări → Agenție. Pagina nu are o listă de agenți.",
  },
  {
    title: "Ce date de contact apar",
    text: "Pe pagina agenției apar telefonul, emailul și site-ul agenției, dacă sunt completate, cât timp contul este activ; după încheierea perioadei de utilizare nu mai sunt afișate. Adresa agenției nu se publică. Numele agentului responsabil apare numai pe pagina ofertei lui, iar telefonul lui doar dacă agentul a ales să îl facă public.",
  },
  {
    title: "Agenția poate cere scoaterea din listă",
    text: "Dacă nu mai vrei ca agenția ta să apară, poți cere scoaterea din lista publică; listarea se oprește imediat, iar profilul public devine indisponibil.",
  },
];

export const partnerAgenciesFaq: { q: string; a: string }[] = [
  {
    q: "Cum apare agenția mea în lista aceasta?",
    a: "Automat. Când agenția își deschide contul, numele și logo-ul intră în lista „Agenții partenere” și rămân aici și după încheierea perioadei de utilizare. Conturile demonstrative nu apar. Nu există dosar de înscriere, aprobare sau taxă de listare.",
  },
  {
    q: "Ce vede un vizitator despre agenția mea?",
    a: "În listă, numele și logo-ul (sau inițialele). Pe pagina agenției vede localitatea, descrierea și ofertele publice, iar cât timp contul este activ, și telefonul, emailul și site-ul agenției, dacă sunt completate. Pagina nu are o listă de agenți: numele agentului responsabil apare pe pagina fiecărei oferte.",
  },
  {
    q: "Pot scoate agenția din listă?",
    a: "Da. Ceri scoaterea din lista publică, iar administratorul Habitoo ascunde agenția și profilul ei public.",
  },
  {
    q: "Ce primește concret o agenție parteneră?",
    a: "Un CRM complet: portofoliu și clienți, publicare pe portalurile conectate, colaborare cu alte agenții, cereri de la proprietari, potriviri automate pentru lead-uri, comisioane și rapoarte, plus analiza comparativă de piață.",
  },
  {
    q: "Câte agenții sunt în listă?",
    a: "Lista conține toate agențiile reale care nu au fost ascunse la cerere, inclusiv după încheierea perioadei de utilizare. Numărul afișat deasupra listei este cel din momentul încărcării paginii.",
  },
];
