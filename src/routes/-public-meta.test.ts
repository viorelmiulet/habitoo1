import { describe, expect, it } from "vitest";
import { Route as Home } from "@/routes/index";
import { Route as Features } from "@/routes/functionalitati";
import { Route as Pricing } from "@/routes/preturi";
import { Route as About } from "@/routes/despre";
import { Route as Contact } from "@/routes/contact";
import { Route as Integrations } from "@/routes/integrari";
import { Route as Developers } from "@/routes/dezvoltatori";
import { Route as Extension } from "@/routes/extensie-chrome";
import { Route as MobileApp } from "@/routes/aplicatie-mobila";
import { Route as Faq } from "@/routes/intrebari-frecvente";
import { Route as Blog } from "@/routes/blog.index";
import { Route as Agencies } from "@/routes/agentii.index";
import { Route as Terms } from "@/routes/termeni";
import { Route as Privacy } from "@/routes/politica-de-confidentialitate";
import { Route as OwnerListings } from "@/routes/anunturi-proprietari";
import { Route as Acp } from "@/routes/analiza-comparativa-de-piata";
import { Route as Collaboration } from "@/routes/colaborare-intre-agentii";
import { Route as Commissions } from "@/routes/comisioane-agenti-imobiliari";
import { Route as PropertyImport } from "@/routes/import-proprietati";
import { Route as Comparison } from "@/routes/comparatie.index";
import { Route as Alternatives } from "@/routes/alternative";
import { Route as Glossary } from "@/routes/dictionar-imobiliar";

type Meta = { title?: string; name?: string; property?: string; content?: string };
type Head = { meta: Meta[]; scripts: { children: string }[] };
const pages = {
  "/": Home, "/functionalitati": Features, "/preturi": Pricing, "/despre": About, "/contact": Contact, "/integrari": Integrations,
  "/dezvoltatori": Developers, "/extensie-chrome": Extension, "/aplicatie-mobila": MobileApp, "/intrebari-frecvente": Faq, "/blog": Blog,
  "/agentii": Agencies, "/termeni": Terms, "/politica-de-confidentialitate": Privacy, "/anunturi-proprietari": OwnerListings,
  "/analiza-comparativa-de-piata": Acp, "/colaborare-intre-agentii": Collaboration, "/comisioane-agenti-imobiliari": Commissions,
  "/import-proprietati": PropertyImport, "/comparatie": Comparison, "/alternative": Alternatives, "/dictionar-imobiliar": Glossary,
} as const;

const heads = Object.entries(pages).map(([path, route]) => {
  const head = (route.options.head as unknown as (context: unknown) => Head)({ loaderData: undefined, params: {}, matches: [] });
  const value = (key: "name" | "property", name: string) => head.meta.find((item) => item[key] === name)?.content ?? "";
  const nodes = head.scripts.flatMap((script) => { const json = JSON.parse(script.children) as Record<string, unknown>; return (json["@graph"] as Record<string, unknown>[] | undefined) ?? [json]; });
  const page = nodes.find((node) => String(node["@id"] ?? "").endsWith("#webpage"));
  return { path, title: head.meta.find((item) => item.title)?.title ?? "", ogTitle: value("property", "og:title"), description: value("name", "description"), ogDescription: value("property", "og:description"), pageDescription: page?.["description"] as string | undefined };
});

describe("titluri și descrieri pe paginile de prezentare", () => {
  it.each(heads)("$path: titlu 25–62 de caractere, descriere 80–160", ({ title, description }) => {
    expect(title.length, title).toBeGreaterThanOrEqual(25);
    expect(title.length, title).toBeLessThanOrEqual(62);
    expect(description.length, description).toBeGreaterThanOrEqual(80);
    expect(description.length, description).toBeLessThanOrEqual(160);
    expect(description).not.toMatch(/\n/);
  });

  it("nu are titluri sau descrieri duble", () => {
    expect(new Set(heads.map((head) => head.title)).size).toBe(heads.length);
    expect(new Set(heads.map((head) => head.description)).size).toBe(heads.length);
  });
});

import { lowercasePublicRedirect } from "@/lib/marketing/public-http";
import { homeIdentityJsonLd } from "@/components/marketing/structured-data";

describe("textele cerute", () => {
  const byPath = new Map(heads.map((head) => [head.path, head]));
  it.each([
    ["/extensie-chrome", "Extensia Chrome Habitoo Catch: import de anunțuri | Habitoo"],
    ["/anunturi-proprietari", "Anunțuri de la proprietari pentru agenții | Habitoo CRM"],
    ["/analiza-comparativa-de-piata", "Analiză comparativă de piață (ACP) | Habitoo CRM"],
  ])("%s are titlul nou în <title> și og:title", (path, title) => {
    expect(byPath.get(path)?.title).toBe(title);
    expect(byPath.get(path)?.ogTitle).toBe(title);
  });

  it.each([
    ["/", "CRM imobiliar cu AI pentru agențiile din România: proprietăți, clienți, cereri și lead-uri, publicare pe portaluri și Habi – asistentul AI."],
    ["/import-proprietati", "Mută proprietățile din alt CRM în Habitoo: previzualizare, fotografii, caracteristici și locație preluate, fără dubluri și fără publicare automată."],
    ["/preturi", "Planurile Habitoo CRM: Solo, Basic, Pro și Unlimited, cu preț pe agenție, nu pe agent. Plată lunară sau anuală și 90 de zile gratuite, fără card bancar."],
    ["/colaborare-intre-agentii", "Oferă proprietăți altor agenții cu comisionul stabilit de tine, primește propuneri de clienți și discută colaborarea, fără să expui proprietarul."],
    ["/despre", "Habitoo CRM este platforma agențiilor imobiliare din România pentru portofoliu, clienți și lead-uri: organizare, automatizare și control."],
    ["/termeni", "Termenii de utilizare Habitoo CRM: înscrierea agențiilor, conturi și planuri, publicarea pe portaluri, colaborarea și limitarea răspunderii."],
    ["/politica-de-confidentialitate", "Ce date personale prelucrează Habitoo CRM, în ce scop și pe ce temei, cui le transmite, cât le păstrează și ce drepturi ai conform GDPR."],
  ])("%s are descrierea nouă în description, og:description și WebPage", (path, description) => {
    const head = byPath.get(path);
    expect(head?.description).toBe(description);
    expect(head?.ogDescription).toBe(description);
    if (path !== "/") expect(head?.pageDescription).toBe(description);
  });
});

describe("căi cu majuscule", () => {
  const location = (path: string, method = "GET") => lowercasePublicRedirect(new Request(`https://www.exemplu.test${path}`, { method }));

  it.each([
    ["/Preturi", "/preturi"], ["/PRETURI?plan=pro", "/preturi?plan=pro"], ["/Functionalitati/Ansambluri-Rezidentiale", "/functionalitati/ansambluri-rezidentiale"],
    ["/Integrari/Storia", "/integrari/storia"], ["/Blog", "/blog"], ["/PRETURI/", "/preturi"], ["/Comparatie", "/comparatie"], ["/Intrebari-Frecvente", "/intrebari-frecvente"],
  ])("%s → 301 %s", (from, to) => {
    const response = location(from);
    expect(response?.status).toBe(301);
    expect(response?.headers.get("Location")).toBe(`https://www.exemplu.test${to}`);
  });

  it.each(["/preturi", "/", "/Oferta/Apartament-HB-1", "/oferta/Apartament-HB-1", "/O/AbCdEf", "/o/AbCdEf", "/API/public/feed", "/api/public/Feed", "/Assets/page-og/Home.jpg", "/assets/Logo.PNG", "/Preturi.html", "/App/Properties", "/_serverFn/ABC", "/Favicon.ico", "/Login"])("%s rămâne neatinsă", (path) => {
    expect(location(path)).toBeNull();
  });

  it("nu redirecționează alte metode decât GET și HEAD", () => {
    expect(location("/Preturi", "POST")).toBeNull();
    expect(location("/Preturi", "HEAD")?.status).toBe(301);
  });
});

describe("identitate în JSON-LD", () => {
  const nodes = homeIdentityJsonLd("descriere");
  const node = (type: string) => nodes.find((item) => item["@type"] === type) as Record<string, unknown>;

  it("are alternateName, sistemele de operare, ajutorul, captura și dimensiunile logo-ului", () => {
    expect(node("Organization")["alternateName"]).toBe("Habitoo");
    expect(node("Organization")["logo"]).toMatchObject({ width: 600, height: 286 });
    const software = node("SoftwareApplication");
    expect(software["operatingSystem"]).toBe("Web, Android");
    expect((software["softwareHelp"] as { url: string }).url).toMatch(/\/intrebari-frecvente$/);
    expect((software["screenshot"] as { url: string }).url).toMatch(/^https:\/\/www\.[^/]+\/.+aplicatie-habitoo-azi\.webp$/);
    expect(JSON.stringify(nodes)).not.toMatch(/aggregateRating|"review"|ratingValue/);
  });
});
