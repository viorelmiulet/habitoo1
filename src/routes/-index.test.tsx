// SP1 — pagina principală după modelul aprobat `docs/model-site.html`.
import { existsSync, readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params, search: _s, ...rest }: Record<string, unknown>) => (
    <a href={String(to).replace(/\$(\w+)/g, (_m, key: string) => (params as Record<string, string> | undefined)?.[key] ?? "")} {...rest}>{children as never}</a>
  );
  return { ...actual, Link };
});
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to, className }: { children: unknown; to: string; className?: string }) => <a href={to} className={className}>{children as never}</a> }));
vi.mock("@/components/marketing/PublicThemeSwitch", () => ({ PublicThemeSwitch: () => null }));
vi.mock("@/components/marketing/CookieConsent", () => ({ CookieConsent: () => null }));
vi.mock("@/lib/public-partners.functions", () => ({ getHasPublicPartners: () => Promise.resolve(true) }));

import { HomeContent } from "@/components/marketing/home/HomeContent";
import { homePortalPlates } from "@/components/marketing/home/HomePortalBands";
import { STORE_BADGES } from "@/components/marketing/store-badges";
import { HOME_DESCRIPTION, HOME_FAQ, HOME_FUNCTIONS, HOME_STEPS, HOME_TITLE, homeFaq } from "@/components/marketing/home/home-content";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { footerColumns, publicNav } from "@/components/marketing/public-nav";
import { ANDROID_APP_URL } from "@/components/marketing/mobile-app-content";
import { HB_GLYPHS } from "@/components/icons/hb-glyphs";
import { FEATURE_ENTRIES, featureHref, featurePageBySlug } from "@/lib/marketing/feature-pages";
import { integrationPageBySlug, portalsLabel, publicPortalCount, publicPortalEntries, publicPortalNames } from "@/lib/portals/integration-pages";
import { PLAN_KEYS, PLAN_LABELS, planCardPrice, publicPlanSeats } from "@/lib/marketing/plan-copy";
import type { PortalDefinition } from "@/lib/portals/registry";

const html = renderToString(<HomeContent dynamic={[]} />);
const plain = (value: string) => value.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const between = (from: string, to: string) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from) + from.length));
const hrefs = (part: string) => [...part.matchAll(/<a [^>]*href="([^"]+)"/g)].map((match) => match[1] ?? "");

/** O adresă internă există dacă are fișier de rută sau este o pagină din registrul de funcționalități. */
function routeExists(path: string): boolean {
  const [, first = "", second] = path.split("/");
  if (first === "functionalitati" && second) return featurePageBySlug(second) !== null;
  if (first === "integrari" && second) return integrationPageBySlug(second) !== null;
  if (second) return existsSync(`src/routes/${first}.${second}.tsx`);
  return existsSync(`src/routes/${first}.tsx`) || existsSync(`src/routes/${first}.index.tsx`);
}

describe("pagina principală (SSR)", () => {
  it("are un singur H1, cu textul din model, și secțiunile în ordinea din model", () => {
    const titles = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((match) => plain(match[1] ?? "").trim());
    expect(titles).toEqual(["CRM-ul imobiliar cu AI. Tu decizi, AI-ul execută."]);
    const h2 = [...html.slice(0, html.indexOf("<footer")).matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((match) => plain(match[1] ?? "").trim());
    expect(h2).toEqual([
      "Tot ce folosește agenția, într-un singur loc",
      "Aceleași ecrane, la birou și pe teren",
      "Habi pregătește, tu aprobi",
      `O fișă, ${portalsLabel(publicPortalCount([]))}`,
      "De la anunț la semnare",
      "Prețuri simple",
      "Habitoo este disponibil și pe mobil",
      "Ce ne întreabă de obicei agențiile",
      "Gata să-ți organizezi agenția?",
    ]);
    expect(plain(html)).toContain(`pregătește anunțul pentru ${portalsLabel(publicPortalCount([]))}. Tu aprobi.`);
  });

  it("titlul și descrierea pentru căutare au rămas cele de dinainte", () => {
    expect(HOME_TITLE).toBe("Habitoo — CRM imobiliar cu AI pentru agențiile din România");
    expect(HOME_DESCRIPTION).toBe("CRM imobiliar cu AI pentru agențiile din România: proprietăți, clienți, cereri și lead-uri, publicare pe portaluri și Habi – asistentul AI.");
  });

  it("grila are cele 20 de funcții din model, fiecare cu desenul ei și cu o adresă care există", () => {
    const grid = between('<ul class="sp-fg">', "</ul>");
    expect(HOME_FUNCTIONS).toHaveLength(20);
    expect(new Set(HOME_FUNCTIONS.map((item) => item.glyph)).size).toBe(20);
    expect(hrefs(grid)).toEqual(HOME_FUNCTIONS.map((item) => item.to));
    expect([...grid.matchAll(/data-glyph="(\w+)"/g)].map((match) => match[1])).toEqual(HOME_FUNCTIONS.map((item) => item.glyph));
    for (const item of HOME_FUNCTIONS) {
      expect(Object.hasOwn(HB_GLYPHS, item.glyph), item.glyph).toBe(true);
      expect(routeExists(item.to), item.to).toBe(true);
      expect(plain(grid)).toContain(`${item.title} ${item.text}`);
    }
    // Desenul se mișcă la trecerea cu mouse-ul peste rând.
    expect(grid.match(/<a [^>]*class="hb-h"/g)).toHaveLength(20);
  });

  it("numele și numărul portalurilor vin din aceeași sursă ca pagina Integrări", () => {
    const band = between('id="portaluri"', "</section>");
    // PO1: numele stau sub logo, în cele două benzi; copia repetată a benzii (aria-hidden) nu se numără.
    const lists = [...band.matchAll(/<ul class="marquee__track">([\s\S]*?)<\/ul>/g)].map((match) => match[1] ?? "");
    expect(lists).toHaveLength(2);
    const shown = lists.flatMap((list) => [...list.matchAll(/<span class="ds-text-2[^"]*">([^<]+)<\/span>/g)].map((match) => (match[1] ?? "").replace(/&amp;/g, "&")));
    expect(shown).toEqual(publicPortalNames([]));
    expect(shown).toHaveLength(publicPortalCount([]));
    expect(plain(band)).toContain(`O fișă, ${portalsLabel(shown.length)}`);
    expect(plain(band)).not.toContain("și altele");
    for (const entry of publicPortalEntries([])) {
      if (entry.slug) expect(integrationPageBySlug(entry.slug), entry.slug).not.toBeNull();
    }
    expect(hrefs(lists.join(""))).toEqual(publicPortalEntries([]).flatMap((entry) => (entry.slug ? [`/integrari/${entry.slug}`] : [])));
  });

  it("un portal adăugat din SuperAdmin intră și în număr, și în listă", () => {
    const extra = { id: "portal-de-proba", display_name: "Portal de Probă", dynamic_feed: true, status: "available", show_public: true } as unknown as PortalDefinition;
    const withExtra = renderToString(<HomeContent dynamic={[extra]} />);
    expect(publicPortalCount([extra])).toBe(publicPortalCount([]) + 1);
    expect(plain(withExtra)).toContain(`O fișă, ${portalsLabel(publicPortalCount([extra]))}`);
    expect(withExtra).toContain("Portal de Probă");
  });

  it("pașii sunt cei patru din model", () => {
    expect(HOME_STEPS.map(([title]) => title)).toEqual(["Preiei", "Habi completează", "Publici", "Semnezi"]);
    const steps = plain(between('id="cum-functioneaza"', "</section>"));
    for (const [title, text] of HOME_STEPS) expect(steps).toContain(`${title} ${text}`);
  });

  it("prețurile vin din aceeași sursă ca pagina Prețuri, ca text fix, cu „+ TVA”", () => {
    expect(PLAN_KEYS.map((key) => planCardPrice(key, "monthly").amount)).toEqual([5, 30, 50, 200]);
    const pricing = between('id="preturi"', "</section>");
    // PR1: cardul este cel de pe Prețuri; începe cu numele, prețul, locurile și facturarea, apoi descrierea, bifele și butonul.
    const cards = pricing.split(/<div[^>]*data-plan="/).slice(1).map((part) => ["", part.slice(0, part.indexOf('"')), part.slice(part.indexOf(">") + 1)] as const);
    expect(cards.map((card) => card[1])).toEqual([...PLAN_KEYS]);
    for (const [, key = "", body = ""] of cards) {
      const plan = key as (typeof PLAN_KEYS)[number];
      const shown = planCardPrice(plan, "monthly");
      const seats = publicPlanSeats(plan);
      const start = `${PLAN_LABELS[plan]} ${plan === "pro" ? "Recomandat " : ""}${shown.amount} € ${shown.unit} ${seats.charAt(0).toUpperCase()}${seats.slice(1)} ${shown.note} `;
      expect(plain(body).replace(/<!-- -->/g, "").replace(/\s+/g, " ").trim().slice(0, start.length), plan).toBe(start);
      expect(plain(body), plan).toContain("Testează gratuit 90 de zile");
      expect(shown.unit).toContain("TVA");
    }
    expect(pricing).not.toContain("data-count-up");
    expect(pricing.match(/aria-pressed="(true|false)"/g)).toEqual(['aria-pressed="true"', 'aria-pressed="false"']);
    expect(plain(pricing)).toContain("Lunar Anual");
    // PR1: fiecare card are butonul spre înscriere și „Vorbește cu noi”; la final, „Vezi toate detaliile”.
    expect(hrefs(pricing)).toEqual([...PLAN_KEYS.flatMap(() => ["/register", "/contact"]), "/preturi"]);
    // Pagina Prețuri arată același card (PR1), cu aceleași funcții.
    const pricingPage = readFileSync("src/components/marketing/PlanCards.tsx", "utf8");
    for (const name of ["planCardPrice", "publicPlanSeats"]) expect(pricingPage, name).toContain(name);
  });

  it("aplicația Android are linkul Google Play ca insignă oficială (MB1), iar App Store este insigna inactivă, fără link (MB3)", () => {
    const app = between('id="aplicatie-android"', "</section>");
    expect(hrefs(app)).toEqual([ANDROID_APP_URL, "/aplicatie-mobila"]);
    expect([...app.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map((match) => match[1])).toEqual([STORE_BADGES.appStore.src, STORE_BADGES.googlePlay.src]);
    expect(app).toContain('alt="Descarcă Habitoo din Google Play"');
    expect(app).toContain('alt="App Store, în curând"');
    expect(plain(app)).toContain("În curând");
    expect(app).not.toContain("apple.com");
  });

  it("întrebările frecvente sunt o listă care se deschide, cu toate răspunsurile în HTML și în datele structurate", () => {
    expect(HOME_FAQ.length).toBe(11);
    const faq = between('id="intrebari-frecvente"', "</section>");
    expect(faq.match(/<details>/g)).toHaveLength(11);
    const text = plain(faq);
    for (const item of homeFaq([])) {
      expect(text).toContain(item.q);
      expect(text).toContain(item.a);
    }
    const structured = faqPageJsonLd(homeFaq([]));
    expect(structured.mainEntity.map((entity) => entity.name)).toEqual(homeFaq([]).map((item) => item.q));
    expect(JSON.stringify(structured)).toContain("Ce poate face Habi – asistentul AI?");
  });

  it("nu are nume de persoane, recenzii sau note, iar singurele sigle de magazin sunt insignele oficiale", () => {
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    // Singurele imagini sunt capturile aplicației de telefon, făcute din interfață cu date de exemplu (SP4), logo-urile portalurilor din carusel (PO1) și insignele oficiale ale magazinelor (MB1, MB3).
    const portalLogos = new Set([...homePortalPlates([]).flatMap((entry) => (entry.logo ? [entry.logo] : [])), STORE_BADGES.googlePlay.src, STORE_BADGES.appStore.src]);
    expect(portalLogos.size).toBeGreaterThan(20);
    for (const [, src] of main.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)) {
      if (!portalLogos.has(src ?? "")) expect(src).toMatch(/^\/assets\/site-shots\/tel[a-z-]*\.webp\?v=\d+$/);
    }
    expect(plain(main)).not.toMatch(/recenzi|stele|★|descărcări|clienți mulțumiți/i);
  });
});

describe("cadrul site-ului public", () => {
  it("meniul păstrează toate paginile, plus Autentificare și „Creează agenția”", () => {
    const header = between("<header", "</header>");
    expect(publicNav.map((item) => [item.to, item.label])).toEqual([
      ["/functionalitati", "Funcționalități"], ["/integrari", "Integrări"], ["/analiza-comparativa-de-piata", "ACP"], ["/preturi", "Prețuri"],
      ["/despre", "Despre"], ["/blog", "Blog"], ["/agentii", "Agenții partenere"], ["/contact", "Contact"],
    ]);
    const nav = between('<nav aria-label="Navigare principală"', "</nav>");
    expect(hrefs(nav)).toEqual(publicNav.map((item) => item.to));
    expect(plain(header)).toContain("Autentificare");
    expect(plain(header)).toContain("Creează agenția");
    expect(hrefs(header)).toEqual(expect.arrayContaining(["/login", "/register"]));
    expect(header).toContain('aria-label="Deschide meniul"');
    expect(header).toContain('alt="Habitoo CRM"');
    expect(header).not.toMatch(/font-mono|mk-header/);
  });

  it("subsolul păstrează toate linkurile de dinainte, cu cele legale și „Preferințe cookie-uri”", () => {
    const footer = between("<footer", "</footer>");
    const OLD = [
      "/functionalitati", "/anunturi-proprietari", "/colaborare-intre-agentii", "/integrari", "/extensie-chrome", "/aplicatie-mobila", "/dezvoltatori", "/preturi",
      "/comparatie", "/comparatie/cost-crm-pe-agentie-vs-pe-agent", "/alternative", "/dictionar-imobiliar", "/despre", "/blog", "/contact",
      "/login", "/register", "/forgot-password", "/politica-de-confidentialitate", "/termeni",
    ];
    const links = hrefs(footer);
    for (const path of OLD) expect(links, path).toContain(path);
    expect(footerColumns.flatMap((column) => column.links.map((link) => link.to))).toEqual(expect.arrayContaining(OLD));
    for (const entry of FEATURE_ENTRIES.slice(0, 8)) expect(links, entry.key).toContain(featureHref(entry));
    const text = plain(footer);
    for (const part of ["Preferințe cookie-uri", "Politica de confidențialitate", "Termeni și condiții", "Lasă-ne o recenzie pe Google", "Habitoo CRM este operat de", "Platformă multi-agenție, cu date izolate pentru fiecare agenție."]) expect(text).toContain(part);
    expect(footer).toContain('aria-label="Habitoo pe Facebook"');
    expect(footer).toContain('aria-label="Habitoo pe Google"');
    expect(footer).not.toContain("font-mono");
  });

  it("culorile, fontul și fundalul sunt cele din model, fără grilă și fără font de cod ca decor", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const frame = css.slice(css.indexOf("SP1 — site-ul public"));
    expect(frame).toContain("--sp-b0: #152432; --sp-b1: #1e3141; --sp-b2: #273d4f; --sp-bl: #38526a; --sp-t: #e6eaee; --sp-m: #b4c0ca; --sp-gt: #e2bc7a; --sp-gold: #d6a85a; --sp-nv: #0f1b27;");
    expect(frame).toContain("--sp-b0: #f4f6f8; --sp-b1: #fff; --sp-b2: #e7ecf0; --sp-bl: #d4dce3; --sp-t: #0e1e2b; --sp-m: #50606e; --sp-gt: #865e1d; --sp-nv: #152432;");
    expect(frame.match(/background-image: none;/g)).toHaveLength(2);
    expect(frame).toContain('--font-sans: "Onest", "Onest Fallback", ui-sans-serif');
    expect(frame).toContain("--font-mono: var(--font-sans);");
    // Fontul vine din proiect, nu de pe alt server (FN1: Onest).
    expect(css).toMatch(/@font-face \{ font-family: "Onest";[^}]*src: url\("\.\/assets\/fonts\/onest\.woff2"\)/);
    const root = readFileSync("src/routes/__root.tsx", "utf8");
    expect(root).not.toMatch(/fontsource\/(inter|space-grotesk)/);
    expect(readFileSync("src/components/marketing/Section.tsx", "utf8")).not.toContain(">//<");
  });
});
