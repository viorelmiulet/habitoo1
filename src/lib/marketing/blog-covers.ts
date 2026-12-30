/**
 * Copertele articolelor de blog (SP3), după vederea `bl` din `docs/model-site.html`: fiecare articol are
 * desenul subiectului lui și două carduri cu exemple inventate. Legătura se ține aici, după adresa articolului;
 * un articol care nu apare în listă primește singur o copertă, după categorie, cu titlul lui pe card.
 */
import type { HbGlyph } from "@/components/icons/hb-glyphs";
import type { CoverLine, PageCover } from "./page-covers";

const row = (glyph: HbGlyph, text: string, value?: string): CoverLine => ({ glyph, text, value });

export const BLOG_COVERS: Record<string, PageCover> = {
  "crm-imobiliar-pe-telefon-aplicatia-habitoo-android": {
    glyph: "tel",
    label: "Exemplu: o zi de lucru pe telefon, cu o vizionare la 16:30, traseul și un lead nou.",
    first: { title: "16:30", note: "Vizionare, Militari", rows: [row("pin", "Traseu")] },
    second: { rows: [row("lea", "Lead nou", "acum")] },
  },
  "crm-imobiliar-pe-iphone-raspuns-rapid-la-lead-uri": {
    glyph: "bel",
    label: "Exemplu: notificarea unui lead nou și răspunsul trimis în primele minute.",
    first: { title: "Lead nou", note: "De pe un portal, acum 2 minute", rows: [row("wha", "Răspuns trimis")] },
    second: { rows: [row("cal", "Vizionare propusă", "mâine")] },
  },
  "gdpr-agentii-imobiliare-date-clienti-crm": {
    glyph: "sca",
    label: "Exemplu: acordul unui client notat cu data, agentul și modul, cu acces doar pentru agentul lui.",
    first: { title: "Acord notat", note: "Data, agentul și modul" },
    second: { rows: [row("usr", "Acces", "Doar agentul")] },
  },
  "ce-contine-contractul-de-intermediere-imobiliara": {
    glyph: "con",
    label: "Exemplu de contract de intermediere: părțile, comisionul și durata, gata de semnat.",
    first: { title: "Contract de intermediere", rows: [row("cli", "Părțile", "Completat"), row("com", "Comisionul", "Scris")] },
    second: { rows: [row("cal", "Durata", "Stabilită")] },
  },
  "cum-treci-la-un-crm-nou-fara-sa-pierzi-date": {
    glyph: "web",
    label: "Exemplu de previzualizare a unui import: proprietăți aduse, fișe de completat și nicio dublură.",
    first: { title: "Previzualizare import", rows: [row("pro", "Proprietăți", "128"), row("cli", "De completat", "6")] },
    second: { rows: [row("sca", "Dubluri", "0")] },
  },
  "colaborare-intre-agentii-impartirea-comisionului": {
    glyph: "col",
    label: "Exemplu de colaborare: o propunere între două agenții, cu împărțirea comisionului stabilită dinainte.",
    first: { title: "Propunere de colaborare", note: "Între două agenții", rows: [row("com", "Împărțire", "Stabilită")] },
    second: { rows: [row("con", "Înțelegere scrisă")] },
  },
  "publicare-anunt-pe-mai-multe-portaluri": {
    glyph: "fee",
    label: "Exemplu: o singură fișă publicată pe mai multe portaluri, două active și unul în verificare.",
    first: { title: "O fișă, toate portalurile", rows: [row("por", "Portal A", "Activ"), row("por", "Portal B", "Activ")] },
    second: { rows: [row("por", "Portal C", "În verificare")] },
  },
  "cum-vinzi-unitatile-unui-ansamblu-rezidential": {
    glyph: "ans",
    label: "Exemplu de ansamblu nou: unități libere și rezervate, cu lista de prețuri la zi.",
    first: { title: "Ansamblu nou", note: "Corp A, 36 de unități", rows: [row("pro", "Libere", "21")] },
    second: { rows: [row("con", "Rezervate", "4")] },
  },
  "crm-imobiliar-ghid-practic-pentru-agentii": {
    glyph: "sli",
    label: "Exemplu: ce ține un CRM imobiliar la un loc, de la proprietăți și clienți la activități.",
    first: { title: "Ce ține un CRM la un loc", rows: [row("pro", "Proprietăți"), row("cli", "Clienți")] },
    second: { rows: [row("act", "Activități", "La zi")] },
  },
  "negocierea-in-imobiliare-cum-impaci-cumparatorul-cu-vanzatorul": {
    glyph: "mat",
    label: "Exemplu de negociere: oferta cumpărătorului, răspunsul vânzătorului și pasul următor.",
    first: { title: "Negociere în curs", rows: [row("cli", "Ofertă primită"), row("own", "Răspunsul vânzătorului")] },
    second: { rows: [row("act", "Pasul următor", "Apel")] },
  },
  "de-ce-unele-proprietati-se-vand-in-zile-iar-altele-stau-luni": {
    glyph: "rap",
    label: "Exemplu: două anunțuri comparate după vizionări și după timpul petrecut pe piață.",
    first: { title: "Două anunțuri", rows: [row("cal", "Vizionări în prima săptămână", "7"), row("cal", "Vizionări la al doilea", "1")] },
    second: { rows: [row("acp", "Preț față de zonă", "Verificat")] },
  },
  "de-la-primul-apel-la-semnare-pasii-unei-vanzari-bine-conduse": {
    glyph: "act",
    label: "Exemplu: pașii unei vânzări, de la primul apel și vizionare până la semnare.",
    first: { title: "Pașii unei vânzări", rows: [row("act", "Primul apel", "Făcut"), row("cal", "Vizionare", "Făcută")] },
    second: { rows: [row("con", "Semnare", "Urmează")] },
  },
  "cum-devii-agent-imobiliar-si-cum-arata-o-zi-de-lucru": {
    glyph: "usr",
    label: "Exemplu: o zi de lucru a unui agent, cu apeluri dimineața și vizionări după-amiaza.",
    first: { title: "O zi de lucru", rows: [row("act", "Apeluri", "dimineața"), row("cal", "Vizionări", "după-amiaza")] },
    second: { rows: [row("obi", "Obiectivul lunii")] },
  },
  "cum-pornesti-o-agentie-imobiliara-primii-pasi": {
    glyph: "age",
    label: "Exemplu: primii pași ai unei agenții noi, de la firmă și echipă la primele anunțuri.",
    first: { title: "Primii pași", rows: [row("jur", "Firma", "Înființată"), row("usr", "Echipa", "Invitată")] },
    second: { rows: [row("pro", "Primele anunțuri")] },
  },
};

/** Desenul unei categorii, pentru articolele fără copertă aleasă; cheia este categoria fără diacritice, cu litere mici. */
export const BLOG_CATEGORY_GLYPHS: Record<string, HbGlyph> = {
  crm: "sli",
  vanzari: "rap",
  "date si confidentialitate": "sca",
  contracte: "con",
  organizare: "act",
  colaborare: "col",
  portaluri: "fee",
  "ansambluri rezidentiale": "ans",
  negociere: "mat",
  cariera: "usr",
  afaceri: "age",
};
export const BLOG_DEFAULT_GLYPH: HbGlyph = "blo";

const categoryKey = (category: string) => category.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function blogCategoryGlyph(category: string): HbGlyph {
  return BLOG_CATEGORY_GLYPHS[categoryKey(category)] ?? BLOG_DEFAULT_GLYPH;
}

/** Coperta unui articol: cea aleasă pentru adresa lui, altfel una făcută singură din categorie și titlu. */
export function blogCover(post: { slug: string; title: string; category: string }): PageCover {
  const chosen = BLOG_COVERS[post.slug];
  if (chosen) return chosen;
  return {
    glyph: blogCategoryGlyph(post.category),
    label: `Copertă ilustrată pentru articolul „${post.title}”, din categoria ${post.category}.`,
    first: { title: post.category, note: post.title },
    second: { rows: [row("blo", "Articol pe blog")] },
  };
}

/** Adresa imaginii de distribuire a unui articol cu copertă aleasă; `null` pentru celelalte. */
export function blogStaticShareImage(slug: string): string | null {
  return BLOG_COVERS[slug] ? `/assets/blog-og/${slug}.jpg` : null;
}
