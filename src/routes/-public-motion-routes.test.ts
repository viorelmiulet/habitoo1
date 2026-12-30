import { readdirSync, readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const ROUTES = "src/routes";

/** Pagini publice fără meniul site-ului sau fără apariție la scroll, cu motivul fiecăreia. */
const EXCEPTIONS: Record<string, string> = {
  "login.tsx": "autentificare: fără meniul public; cardul intră cu .anim-in",
  "register.tsx": "autentificare: AuthShell, cardul intră cu .anim-in",
  "forgot-password.tsx": "autentificare: AuthShell",
  "reset-password.tsx": "autentificare: AuthShell",
  "auth.callback.tsx": "ecran tehnic de întoarcere din autentificare",
  "semnare.tsx": "semnătura contractului rămâne fără animații de intrare",
  "o.$code.tsx": "oferta neutră pentru colaborator nu poartă identitatea și meniul Habitoo",
  "index.tsx": "prima pagină urmează modelul aprobat docs/model-site.html: meniul vine din HomeHeader, fără apariție la derulare",
  "dezabonare.$token.tsx": "un singur card de confirmare, fără secțiuni sub primul ecran",
  "dezabonare-noutati.$token.tsx": "dezabonare de la noutăți: un singur card de confirmare, fără meniul public și fără secțiuni sub primul ecran",
};

/** Paginile din SP2 și SP3, după vederile `fn`, `int`, `pr`, `bl` și `dz` din docs/model-site.html. */
const MODEL_PAGES = [
  "functionalitati.tsx", "functionalitati_.$slug.tsx", "integrari.tsx", "integrari_.$slug.tsx", "preturi.tsx", "anunturi-proprietari.tsx",
  "analiza-comparativa-de-piata.tsx", "colaborare-intre-agentii.tsx", "comisioane-agenti-imobiliari.tsx", "import-proprietati.tsx", "extensie-chrome.tsx", "aplicatie-mobila.tsx",
  "blog.index.tsx", "blog.$slug.tsx", "dictionar-imobiliar.tsx", "despre.tsx", "intrebari-frecvente.tsx", "comparatie.index.tsx",
  "comparatie.cost-crm-pe-agentie-vs-pe-agent.tsx", "alternative.tsx", "agentii.index.tsx", "agentii.$slug.tsx", "termeni.tsx",
  "politica-de-confidentialitate.tsx", "stergere-date.tsx",
];

/** Sursa paginii împreună cu componentele de pagină pe care le importă (un nivel). */
function pageSource(file: string): string {
  const source = read(`${ROUTES}/${file}`);
  const imports = [...source.matchAll(/from "@\/components\/(marketing|blog)\/([\w/-]+)"/g)]
    .map((m) => `src/components/${m[1]}/${m[2]}.tsx`)
    .filter((path) => existsSync(path));
  return [source, ...imports.map(read)].join("\n");
}

const pages = readdirSync(ROUTES)
  .filter((file) => file.endsWith(".tsx") && !file.startsWith("-") && !file.startsWith("__"))
  .filter((file) => {
    const source = read(`${ROUTES}/${file}`);
    // Redirecționările și rutele-cadru nu afișează nimic propriu.
    return !/throw redirect\(/.test(source.split("component")[0] ?? "") || /component:/.test(source);
  })
  .filter((file) => !/component: \(\) => <Outlet \/>/.test(read(`${ROUTES}/${file}`)))
  .filter((file) => /component:/.test(read(`${ROUTES}/${file}`)));

describe("rutele publice folosesc formatul comun de animații", () => {
  it("inventarul acoperă toate paginile publice, iar excepțiile există și au un motiv", () => {
    expect(pages.length).toBeGreaterThanOrEqual(30);
    for (const [file, reason] of Object.entries(EXCEPTIONS)) {
      expect(pages, file).toContain(file);
      expect(reason.length).toBeGreaterThan(10);
    }
  });

  it("meniul public este bara simplă din model (fără pastilă) și vine din PublicLayout", () => {
    const layout = read("src/components/marketing/PublicLayout.tsx");
    expect(layout).toMatch(/homeHeader \? <HomeHeader \/> : <PublicHeader \/>/);
    const header = read("src/components/marketing/PublicHeader.tsx");
    expect(header).toContain('<header className="sp-head">');
    expect(header).not.toMatch(/useHeaderPill|mk-header/);
    // Un singur antet: cel vechi de pe prima pagină este același component.
    expect(read("src/components/marketing/HomeHeader.tsx")).toContain('export { PublicHeader as HomeHeader } from "./PublicHeader";');
    expect(read("src/components/marketing/Section.tsx")).toMatch(/<Reveal>\{children\}<\/Reveal>/);
  });

  it.each(pages.filter((file) => !(file in EXCEPTIONS)))("%s are meniul-pastilă și Reveal sub primul ecran", (file) => {
    const source = pageSource(file);
    expect(source, "meniul public").toMatch(/<PublicLayout[\s>]|<HomeHeader \/>|<PublicPage[\s>]/);
    // Paginile refăcute după modelul aprobat (SP2) nu au apariție la derulare, ca modelul.
    if (!MODEL_PAGES.includes(file)) expect(source, "apariție la scroll").toMatch(/<Section[\s>]|<Reveal[\s>]/);
  });

  it("paginile după model vin din cadrul comun PublicPage, care folosește PublicLayout", () => {
    expect(read("src/components/marketing/PageParts.tsx")).toMatch(/<PublicLayout footerDescription=\{footerDescription\}>\s*<div className="sp-page">/);
    for (const file of MODEL_PAGES) {
      expect(pages, file).toContain(file);
      expect(pageSource(file), file).toMatch(/<PublicPage[\s>]/);
    }
  });

  it("paginile de autentificare au intrarea cardului în HTML-ul de pe server și buton primar cu ridicare", () => {
    expect(read("src/components/auth/AuthShell.tsx").match(/"anim-in /g)).toHaveLength(2);
    expect(read(`${ROUTES}/login.tsx`)).toContain("login-card anim-in");
    expect(read("src/components/ui/button.tsx").match(/"btn-lift border border-primary/g)).toHaveLength(2);
  });

  it("cardurile publice numite în cerere se ridică la hover, cu umbra neascunsă", () => {
    // Cardurile de articol și de ofertă din profil urmează modelul: fără contur, cu ridicarea în regulile `.sp-thumb` și `.sp-ocard`.
    expect(read("src/components/blog/BlogCard.tsx")).toContain('className={cn("sp-thumb", big && "sp-big")}');
    expect(read("src/components/marketing/ProfileOfferList.tsx")).toContain('className="sp-ocard"');
    expect(read("src/styles.css")).toContain(".sp-ocard:hover { transform: translateY(-2px); }");
    expect(read("src/components/marketing/FaqSection.tsx")).toContain('className="lift rounded-[20px]"');
    expect(read("src/components/marketing/OfferAgentCard.tsx")).toContain('className="lift rounded-xl');
    expect(read(`${ROUTES}/oferta.$id.tsx`)).toContain('<dl className="lift grid');
  });
});
