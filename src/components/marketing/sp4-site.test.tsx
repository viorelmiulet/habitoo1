// @vitest-environment jsdom
// SP4 — site-ul public după modelul actualizat `docs/model-site.html`: Habi la vedere și capturi din interfața nouă.
import { existsSync, readFileSync, statSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params, search: _s, hash: _h, ...rest }: Record<string, unknown>) => {
    const href = Object.entries((params ?? {}) as Record<string, string>).reduce((path, [key, value]) => path.replace(`$${key}`, value), String(to));
    return <a href={href} {...rest}>{children as never}</a>;
  };
  return { ...actual, Link, useLocation: () => ({ pathname: "/" }) };
});
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to, className }: { children: unknown; to: string; className?: string }) => <a href={to} className={className}>{children as never}</a> }));
vi.mock("@/components/marketing/PublicLayout", () => ({ PublicLayout: ({ children }: { children: unknown }) => <main>{children as never}</main> }));
vi.mock("@/components/marketing/PublicThemeSwitch", () => ({ PublicThemeSwitch: () => null }));
vi.mock("@/components/marketing/CookieConsent", () => ({ CookieConsent: () => null }));
vi.mock("@/lib/public-partners.functions", () => ({ getHasPublicPartners: () => Promise.resolve(true) }));

import { ShotCover } from "@/components/marketing/Cover";
import { FeaturePageView } from "@/components/marketing/FeaturePageView";
import { MobileAppPage } from "@/components/marketing/MobileAppPage";
import { HomeContent } from "@/components/marketing/home/HomeContent";
import { HOME_COVER, HOME_HABI, HOME_SCREENS } from "@/components/marketing/home/home-content";
import { publicCoverFile } from "@/components/marketing/public-head";
import { SHARE_MANIFEST, SHARE_MODEL } from "@/lib/marketing/share-images";
import { featurePageBySlug } from "@/lib/marketing/feature-pages";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { PHONE_SHOTS, PHONE_SHOT_SIZE, WEB_SHOTS, WEB_SHOT_SIZE, phoneShotUrl, webShotUrl } from "@/lib/marketing/site-shots";

/** Paginile care arată, pe copertă, captura ecranului lor (cerința 5). */
const SHOT_PAGES = [
  "/functionalitati/proprietati", "/functionalitati/ansambluri-rezidentiale", "/functionalitati/contacte", "/functionalitati/cereri", "/functionalitati/lead-uri",
  "/functionalitati/potriviri-automate", "/functionalitati/activitati", "/functionalitati/calendar", "/functionalitati/obiective", "/functionalitati/dashboard",
  "/functionalitati/rapoarte", "/functionalitati/contracte", "/functionalitati/echipa-si-roluri", "/colaborare-intre-agentii", "/comisioane-agenti-imobiliari",
  "/analiza-comparativa-de-piata", "/anunturi-proprietari", "/import-proprietati", "/extensie-chrome", "/aplicatie-mobila", "/functionalitati/aplicatie-mobil",
];
const css = readFileSync("src/styles.css", "utf8");
const fileOf = (url: string) => `public${url.split("?")[0]}`;

/** Lățimea și înălțimea unui fișier WebP, citite din antetul lui (VP8, VP8L sau VP8X). */
function webpSize(path: string): { width: number; height: number } {
  const b = readFileSync(path);
  const kind = b.toString("ascii", 12, 16);
  if (kind === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  if (kind === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  const bits = b.readUInt32LE(21);
  return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
}

let host: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;
function mount(node: React.ReactNode) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

describe("SP4: capturile din interfața nouă", () => {
  it("fiecare pagină cerută are captura ei, iar două pagini nu arată aceeași captură", () => {
    const used = SHOT_PAGES.map((path) => {
      const shot = PAGE_COVERS[path]?.shot;
      expect(shot, path).toBeDefined();
      expect(PAGE_COVERS[path]!.label, path).toContain("date de exemplu");
      return shot!.web ?? shot!.phone;
    });
    expect(new Set(used).size).toBe(SHOT_PAGES.length);
    // Integrările, blogul și ghidurile păstrează coperta cu iconiță.
    for (const path of ["/integrari", "/blog", "/dictionar-imobiliar", "/preturi", "/functionalitati"]) expect(PAGE_COVERS[path]?.shot, path).toBeUndefined();
  });

  it("fișierele există în ambele teme, comprimate, la mărimile scrise pe imagini", () => {
    for (const shot of WEB_SHOTS) {
      for (const theme of ["light", "dark"] as const) {
        const path = fileOf(webShotUrl(shot, theme));
        expect(existsSync(path), path).toBe(true);
        expect(webpSize(path), path).toEqual(WEB_SHOT_SIZE);
        expect(statSync(path).size, path).toBeLessThan(120_000);
      }
    }
    // CP1: și telefonul are câte o captură pe temă.
    for (const shot of PHONE_SHOTS) {
      for (const theme of ["light", "dark"] as const) {
        const path = fileOf(phoneShotUrl(shot, theme));
        expect(existsSync(path), path).toBe(true);
        expect(webpSize(path), path).toEqual(PHONE_SHOT_SIZE);
        expect(statSync(path).size, path).toBeLessThan(80_000);
      }
    }
  });

  it("captura web este un fundal ales după temă, deci se descarcă o singură variantă", () => {
    const html = renderToString(<ShotCover glyph="pro" shot={{ web: "pro", screen: "Proprietăți" }} label="Captură de exemplu" />);
    expect(html).not.toContain("<img");
    expect(html).toContain("pro-l.webp");
    expect(html).toContain("pro-d.webp");
    expect(html).toContain(">Exemplu<");
    expect(html).toContain('role="img"');
    expect(css).toMatch(/\.sp-shot \{[^}]*aspect-ratio: 1\.6;[^}]*background: var\(--shot-l\)/);
    expect(css).toMatch(/html\.public-dark \.mk-root \.sp-shot \{ background-image: var\(--shot-d\); \}/);
  });

  it("telefonul din copertă este tot un fundal ales după temă, cu locul ținut de raportul laturilor (CP1)", () => {
    const top = renderToString(<ShotCover glyph="tel" shot={{ phone: "tel", screen: "Acasă" }} label="Captură de exemplu" />);
    expect(top).not.toContain("<img");
    expect(top).toContain("tel-l.webp");
    expect(top).toContain("tel-d.webp");
    expect(top).toMatch(/<span class="sp-phshot sp-ph"[^>]*aria-hidden="true"/);
    expect(css).toMatch(new RegExp(`\\.sp-phshot \\{[^}]*aspect-ratio: ${PHONE_SHOT_SIZE.width} / ${PHONE_SHOT_SIZE.height};[^}]*background: var\\(--shot-l\\)`));
    expect(css).toMatch(/html\.public-dark \.mk-root \.sp-phshot \{ background-image: var\(--shot-d\); \}/);
  });

  it("datele din capturi sunt inventate, iar scriptul nu scrie nimic și nu deschide niciun cont", () => {
    const fixtures = readFileSync("scripts/site-shots/fixtures.py", "utf8");
    for (const email of fixtures.match(/[\w.{}()\[\] +-]+@[\w.-]+/g) ?? []) expect(email, email).toMatch(/@(agentia-exemplu|exemplu)\.test$/);
    for (const phone of fixtures.match(/"0\d[\d ]{8,}"/g) ?? []) expect(phone, phone).toMatch(/^"0700/);
    expect(fixtures).toContain("Agenția Exemplu");
    const harness = readFileSync("scripts/site-shots/harness.py", "utf8");
    expect(harness).toContain("status=403");
    expect(harness + readFileSync("scripts/site-shots/shoot.py", "utf8")).not.toMatch(/auth-session|signInWithPassword|sign_in_with/);
  });

  it("capturile vechi au dispărut de pe pagina aplicației de telefon", () => {
    expect(readFileSync("src/components/marketing/MobileAppPage.tsx", "utf8")).not.toContain("assets/mobile-app");
    const page = mount(<MobileAppPage />);
    expect(page.querySelector(".sp-shots img")).toBeNull();
    const shots = [...page.querySelectorAll<HTMLElement>(".sp-shots .sp-phshot")];
    expect(shots.map((shot) => /tel-[a-z]+-l\.webp/.exec(shot.getAttribute("style") ?? "")?.[0])).toEqual(["tel-azi-l.webp", "tel-lea-l.webp", "tel-cli-l.webp"]);
    for (const shot of shots) {
      expect(shot.getAttribute("style")).toMatch(/tel-[a-z]+-d\.webp/);
      expect(shot.getAttribute("role")).toBe("img");
      expect(shot.getAttribute("aria-label")!.length).toBeGreaterThan(10);
    }
  });

  it("imaginile de distribuire sunt refăcute pentru fiecare pagină cu captură", () => {
    // Din SP6 fiecare imagine are amprenta ei (model + titlu + copertă), nu o versiune comună.
    expect(SHARE_MODEL).toBe("sp6");
    for (const path of ["/", ...SHOT_PAGES]) expect(SHARE_MANIFEST[`page-og/${publicCoverFile(path)}`]?.print, path).toMatch(/^[0-9a-f]{16}$/);
    for (const path of ["/", ...SHOT_PAGES]) expect(existsSync(`public/assets/page-og/${publicCoverFile(path)}`), path).toBe(true);
  });
});

describe("SP4: Habi la vedere", () => {
  it("pe prima pagină robotul stă pe marginea copertei, cu salutul lui, fără al doilea titlu", () => {
    const page = mount(<HomeContent dynamic={[]} />);
    expect(page.querySelectorAll("h1")).toHaveLength(1);
    const edge = page.querySelector(".sp-hero .sp-hc")!;
    expect(edge.querySelector('[data-testid="habi"]')?.getAttribute("data-full")).toBe("true");
    expect(edge.querySelector('[data-testid="habi"]')?.getAttribute("data-state")).toBe("hi");
    // HB2: pe site Habi este mereu cel standard, auriu.
    expect(edge.querySelector('[data-testid="habi"]')?.getAttribute("data-color")).toBe("aur");
    expect(edge.querySelector(".sp-say")?.textContent).toBe("Salut, sunt Habi!");
    const cover = edge.querySelector(".sp-cv")!;
    expect(cover.classList.contains("sp-cv--duo")).toBe(true);
    expect(cover.getAttribute("aria-label")).toBe(HOME_COVER.label);
    expect(cover.querySelector(".sp-win")).not.toBeNull();
    expect(cover.querySelector(".sp-ph.sp-phshot")).not.toBeNull();
    // Robotul este în coloana copertei, nu în cea cu titlul și butoanele.
    expect(page.querySelector(".sp-hero > div:first-child")?.querySelector('[data-testid="habi"]')).toBeNull();
  });

  it("secțiunile vin în ordinea din model, iar portalurile nu mai stau pe banda bleumarin", () => {
    const page = mount(<HomeContent dynamic={[]} />);
    const ids = [...page.querySelectorAll("main > section[id]")].map((section) => section.id);
    expect(ids.slice(0, 5)).toEqual(["functionalitati", "ecrane", "habi", "portaluri", "cum-functioneaza"]);
    expect(page.querySelector("#habi")?.classList.contains("sp-band")).toBe(true);
    expect(page.querySelector("#portaluri")?.classList.contains("sp-band")).toBe(false);
  });

  it("„Habi pregătește, tu aprobi” arată cele patru lucruri și o conversație marcată ca exemplu", () => {
    const section = mount(<HomeContent dynamic={[]} />).querySelector("#habi")!;
    expect(section.querySelector("h2")?.textContent).toBe("Habi pregătește, tu aprobi");
    expect([...section.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
      "Pregătește răspunsul pentru client", "Completează fișa din text și poze", "Scrie descrierea și alege coperta", "Îți spune pe cine să suni azi",
    ]);
    expect(HOME_HABI.does).toHaveLength(4);
    const chat = section.querySelector(".sp-chat")!;
    expect(chat.querySelector("figcaption")?.textContent).toBe("Exemplu");
    expect(chat.getAttribute("aria-label")).toContain("Exemplu de conversație");
    expect(chat.textContent).toContain("Editează");
    expect(chat.textContent).toContain("Trimite");
    // „Editează” și „Trimite” sunt desenate, nu butoane: exemplul nu trimite nimic.
    expect(chat.querySelectorAll("button, a")).toHaveLength(0);
  });

  it("filele Acasă, Proprietăți, Lead-uri schimbă captura", () => {
    const section = mount(<HomeContent dynamic={[]} />).querySelector("#ecrane")!;
    const tabs = [...section.querySelectorAll<HTMLButtonElement>(".sp-tb button")];
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Acasă", "Proprietăți", "Lead-uri"]);
    expect(tabs.map((tab) => tab.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    expect(section.querySelector(".sp-big")?.getAttribute("style")).toContain("hom-l.webp");
    act(() => tabs[2]!.click());
    expect(tabs.map((tab) => tab.getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
    const shot = section.querySelector(".sp-big")!;
    expect(shot.getAttribute("style")).toContain("lea-l.webp");
    expect(shot.getAttribute("style")).toContain("lea-d.webp");
    expect(shot.getAttribute("aria-label")).toContain(HOME_SCREENS.tabs[2].alt);
    // CP1: telefonul de lângă este un fundal ales după temă, cu numele lui pentru cititorul de ecran.
    expect(section.querySelector(".sp-show__t img")).toBeNull();
    expect(section.querySelector(".sp-show__t .sp-phshot")?.getAttribute("aria-label")).toBe(`${HOME_SCREENS.phoneAlt} Datele sunt exemple.`);
  });

  it("pe celelalte pagini despre AI apare o singură dată, mic; pe paginile de funcții deloc", () => {
    const mobile = mount(<MobileAppPage />);
    expect(mobile.querySelectorAll("[data-habi-note]")).toHaveLength(1);
    expect(mobile.querySelectorAll('[data-testid="habi"]')).toHaveLength(1);
    expect(mobile.querySelector('[data-testid="habi"]')?.getAttribute("data-full")).toBe("false");
    expect(readFileSync("src/routes/preturi.tsx", "utf8").match(/\bhabi="/g)).toHaveLength(1);
    act(() => root?.unmount());
    const feature = mount(<FeaturePageView page={featurePageBySlug("proprietati")!} />);
    expect(feature.querySelectorAll('[data-testid="habi"]')).toHaveLength(0);
    expect(feature.querySelector(".sp-cv--shot .sp-win")?.getAttribute("style")).toContain("pro-l.webp");
  });

  it("cu „reducere mișcare” robotul și capturile stau nemișcate", () => {
    const block = css.slice(css.indexOf("SP4 — site-ul public"));
    expect(block).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.sp-win, \.sp-ph, \.sp-rb, \.sp-rb \* \{ animation: none !important; \}/);
    // Robotul nu plutește pe site, iar cu „reducere mișcare” nu se mișcă deloc (HB2).
    expect(block).toContain(".sp-rb.habi-svg .bob { animation: none; }");
    expect(css).toContain("@media (prefers-reduced-motion: reduce) { .habi-svg, .habi-svg * { animation: none !important; transition: none !important; } }");
  });
});
