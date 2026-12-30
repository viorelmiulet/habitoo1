// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params, search: _s, hash: _h, ...rest }: Record<string, unknown>) => {
    const href = Object.entries((params ?? {}) as Record<string, string>).reduce((path, [key, value]) => path.replace(`$${key}`, value), String(to));
    return <a href={href} {...rest}>{children as never}</a>;
  };
  return { ...actual, Link, useLocation: () => ({ pathname: "/aplicatie-mobila" }) };
});
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to }: { children: unknown; to: string }) => <a href={to}>{children as never}</a> }));
vi.mock("@/components/marketing/PublicLayout", () => ({ PublicLayout: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

import { buildLlmsTxt, buildSitemapXml } from "@/lib/blog-discovery";
import { MAIN_ANSWERS } from "@/lib/marketing/answer-content";
import { COMPARISON_HUB } from "@/lib/marketing/comparison-content";
import { contentModified } from "@/lib/marketing/content-revisions";
import { featureEntryByKey, featurePageBySlug } from "@/lib/marketing/feature-pages";
import { isMarketingPath } from "@/lib/marketing/public-http";
import { Route } from "@/routes/aplicatie-mobila";
import { MobileAppPage } from "./MobileAppPage";
import { STORE_BADGE_HEIGHT, STORE_BADGES } from "./store-badges";
import {
  ANDROID_APP_NAME, ANDROID_APP_URL, MOBILE_APP_DESCRIPTION, MOBILE_APP_META_TITLE, MOBILE_APP_PATH, MOBILE_APP_TITLE,
  mobileAppFaq, mobileAppFeatures, mobileAppShotAlts, mobileAppSteps,
} from "./mobile-app-content";
import { footerColumns, publicNav } from "./public-nav";
import { ORG_ID } from "./structured-data";

const SITE = "https://www.habitoo.ro";
const md = readFileSync("src/lib/marketing/content/aplicatie-mobila.md", "utf8");
type Node = Record<string, unknown>;
type Head = { meta: Record<string, string>[]; scripts: { children: string }[] };
const head = (Route.options.head as unknown as () => Head)();
const graph: Node[] = head.scripts.flatMap((script) => {
  const value = JSON.parse(script.children) as Node;
  return (value["@graph"] as Node[] | undefined) ?? [value];
});

describe("pagina publică /aplicatie-mobila", () => {
  it("are textele fixe ale paginii", () => {
    expect(MOBILE_APP_PATH).toBe("/aplicatie-mobila");
    expect(MOBILE_APP_TITLE).toBe("Aplicația Habitoo pentru Android");
    expect(MOBILE_APP_META_TITLE).toBe("Aplicație CRM imobiliar pentru Android | Habitoo CRM");
    expect(mobileAppFeatures).toHaveLength(9);
    expect(mobileAppSteps.map((step) => step.title)).toEqual(["Instalează", "Autentifică-te", "Lucrează din telefon"]);
    expect(mobileAppFaq).toHaveLength(7);
  });

  it("apare în sitemap, în llms.txt și printre paginile publice", () => {
    expect(buildSitemapXml([], new Date("2026-12-23T00:00:00Z"))).toContain(`<loc>${SITE}/aplicatie-mobila</loc>\n    <lastmod>2026-12-29</lastmod>`);
    expect(buildLlmsTxt([], new Date("2026-12-23T00:00:00Z"), false, null)).toContain(
      `- [Aplicația Habitoo pentru Android](${SITE}/aplicatie-mobila): Programul zilei, lead-uri, clienți și proprietăți pe telefon, cu același cont ca pe site; se descarcă din Google Play.`,
    );
    expect(isMarketingPath("/aplicatie-mobila")).toBe(true);
  });

  it("are răspunsul scurt și data de modificare", () => {
    expect(MAIN_ANSWERS["/aplicatie-mobila"]).toContain("disponibilă în Google Play");
    expect(contentModified("/aplicatie-mobila")).toBe("2026-12-29");
  });

  it("apare în subsol, după „Extensia Chrome”, dar nu în meniul de sus", () => {
    const product = footerColumns[0].links.map((link) => link.to as string);
    expect(product[product.indexOf("/extensie-chrome") + 1]).toBe("/aplicatie-mobila");
    expect(footerColumns[0].links.find((link) => link.to === "/aplicatie-mobila")?.label).toBe("Aplicația mobilă");
    expect(publicNav.map((item) => item.to as string)).not.toContain("/aplicatie-mobila");
  });

  it("conținutul extras are linkul din Google Play, cardurile, pașii și toate întrebările", () => {
    expect(md).toContain(`[Descarcă Habitoo din Google Play](${ANDROID_APP_URL})`);
    for (const item of mobileAppFaq) { expect(md).toContain(`### ${item.q}`); expect(md).toContain(item.a); }
    for (const item of [...mobileAppFeatures, ...mobileAppSteps]) { expect(md).toContain(`### ${item.title}`); expect(md).toContain(item.text); }
  });

  it("head-ul are titlul, coperta proprie și nodul MobileApplication fără note sau recenzii", () => {
    expect(head.meta).toContainEqual({ title: MOBILE_APP_META_TITLE });
    expect(head.meta.find((meta) => meta["property"] === "og:image")?.["content"]).toContain("/assets/page-og/aplicatie-mobila.jpg");
    expect(readFileSync("public/assets/page-og/aplicatie-mobila.jpg").length).toBeGreaterThan(10_000);
    const app = graph.find((node) => node["@type"] === "MobileApplication");
    expect(app).toMatchObject({
      "@id": `${SITE}/aplicatie-mobila#app`, name: ANDROID_APP_NAME, operatingSystem: "Android", applicationCategory: "BusinessApplication",
      inLanguage: "ro", description: MOBILE_APP_DESCRIPTION, url: ANDROID_APP_URL, installUrl: ANDROID_APP_URL, downloadUrl: ANDROID_APP_URL,
      softwareRequirements: "Android 8.0 sau mai nou", publisher: { "@id": ORG_ID }, offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" },
    });
    expect(app).not.toHaveProperty("aggregateRating");
    expect(app).not.toHaveProperty("review");
    const faq = graph.find((node) => node["@type"] === "FAQPage");
    expect(faq?.["mainEntity"]).toHaveLength(7);
    expect(graph.some((node) => node["@type"] === "WebPage" && node["dateModified"] === "2026-12-29")).toBe(true);
  });

  it("pagina redată are un singur h1, butonul spre Google Play și trei capturi cu alt și dimensiuni", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(<MobileAppPage />);
    const h1 = [...host.querySelectorAll("h1")];
    expect(h1).toHaveLength(1);
    expect(h1[0]?.textContent).toBe("Aplicația Habitoo pentru Android");
    // MB2: în locul butonului cu text stă insigna oficială Google Play, aceeași ca pe prima pagină.
    const store = [...host.querySelectorAll(".sp-hero .sp-act a")];
    expect(store).toHaveLength(1);
    const badge = store[0]!.querySelector("img")!;
    expect(badge.getAttribute("alt")).toBe("Descarcă Habitoo din Google Play");
    expect(badge.getAttribute("src")).toBe(STORE_BADGES.googlePlay.src);
    expect(badge.getAttribute("height")).toBe(String(STORE_BADGE_HEIGHT));
    expect(store[0]!.className).toBe("sp-store");
    expect(store[0]!.textContent).toBe("");
    expect(host.querySelectorAll("img[alt='Descarcă Habitoo din Google Play']")).toHaveLength(1);
    expect(host.innerHTML).not.toContain("Descarcă din Google Play");
    expect(store[0]?.getAttribute("href")).toBe(ANDROID_APP_URL);
    expect(store[0]?.getAttribute("target")).toBe("_blank");
    expect(store[0]?.getAttribute("rel")).toBe("noopener noreferrer");
    // Coperta are propria captură, decorativă; cele trei de mai jos sunt capturile din interfața nouă (SP4).
    // CP1: fiecare este un fundal ales după tema site-ului, cu numele ei pentru cititorul de ecran.
    const images = [...host.querySelectorAll(".sp-shots .sp-phshot")];
    expect(images.map((img) => img.getAttribute("aria-label"))).toEqual([...mobileAppShotAlts]);
    for (const img of images) {
      expect(img.getAttribute("role")).toBe("img");
      expect(img.getAttribute("style")).toMatch(/\/assets\/site-shots\/tel-[a-z]+-l\.webp\?v=\d+/);
      expect(img.getAttribute("style")).toMatch(/\/assets\/site-shots\/tel-[a-z]+-d\.webp\?v=\d+/);
    }
    expect(host.textContent).toContain("Pentru telefoane cu Android 8.0 sau mai nou. Versiunea pentru iPhone este în pregătire.");
    expect(host.textContent).toContain("Capturi din aplicație, cu date demonstrative.");
    expect(host.querySelectorAll("ol > li")).toHaveLength(3);
    // SP5: sub titlu stă prima propoziție a răspunsului scurt, iar restul lui este la „Pe larg”.
    const answer = MAIN_ANSWERS["/aplicatie-mobila"]!;
    const lead = host.querySelector("[data-public-lead]")?.textContent ?? "";
    expect(answer.startsWith(lead)).toBe(true);
    expect(lead.length).toBeLessThanOrEqual(220);
    expect(host.textContent).toContain("Activarea portalurilor și abonamentul rămân pe site.");
  });

  it("App Store este insigna oficială inactivă, înaintea insignei Google Play, cu „În curând” dedesubt și fără link (MB3)", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(<MobileAppPage />);
    const off = [...host.querySelectorAll(".sp-store-off")];
    expect(off).toHaveLength(1);
    expect(off[0]!.querySelector("img")?.getAttribute("alt")).toBe("App Store, în curând");
    expect(off[0]!.querySelector("img")?.getAttribute("src")).toBe(STORE_BADGES.appStore.src);
    expect(off[0]!.querySelector("a, button, [tabindex]")).toBeNull();
    expect(off[0]!.querySelector(".sp-store-note")?.textContent).toBe("În curând");
    expect(off[0]!.nextElementSibling?.querySelector("img")?.getAttribute("alt")).toBe("Descarcă Habitoo din Google Play");
    expect(host.innerHTML).not.toContain("apps.apple.com");
    expect(md).toContain(`App Store, în curând\n\n[Descarcă Habitoo din Google Play](${ANDROID_APP_URL})`);
    expect(md).not.toContain("[App Store");
    expect(md).not.toContain("apps.apple.com");
  });

  it("pagina trimite la „Habitoo în browserul telefonului”", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(<MobileAppPage />);
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent?.trim() === "Habitoo în browserul telefonului");
    expect(link?.getAttribute("href")).toBe("/functionalitati/aplicatie-mobil");
    expect(md).toContain("[Habitoo în browserul telefonului](/functionalitati/aplicatie-mobil)");
  });
});

describe("paginile existente despre telefon anunță aplicația de Android", () => {
  const page = featurePageBySlug("aplicatie-mobil");

  it("„Habitoo pe telefon” spune că există aplicația din Google Play", () => {
    const answer = page?.faq.find((item) => item.q === "Trebuie să instalez o aplicație?")?.a;
    expect(answer).toBe("Pe Android instalezi aplicația Habitoo din Google Play și intri cu același cont ca pe calculator. Pe iPhone nu instalezi nimic: Habitoo funcționează în browserul telefonului, iar versiunea pentru iPhone este în pregătire.");
    expect(answer).not.toContain("magazinele de aplicații");
    expect(contentModified("/functionalitati/aplicatie-mobil")).toBe("2026-12-29");
  });

  it("cuprinsul are „Aplicația pentru Android”, prima la „Vezi și”", () => {
    expect(featureEntryByKey("aplicatie-mobila")).toMatchObject({ name: "Aplicația pentru Android", to: "/aplicatie-mobila", kind: "external", category: "Echipă și organizare" });
    expect(page?.related[0]).toBe("aplicatie-mobila");
    const list = readFileSync("src/lib/marketing/content/functionalitati.md", "utf8");
    // SP5: fișierul urmează pagina — titlul modulului și propoziția lui, fără „Află mai multe”.
    expect(list).toContain("### Aplicația pentru Android\n\nInstalezi aplicația Habitoo din Google Play și ai pe telefon programul zilei, lead-urile, clienții și proprietățile, cu același cont ca pe site.\n");
    expect(contentModified("/functionalitati")).toBe("2026-12-29");
  });

  it("comparația trimite la pagina aplicației", () => {
    const item = COMPARISON_HUB.checklist.find((entry) => entry.title === "Aplicația pe telefon");
    expect(item).toMatchObject({ to: "/aplicatie-mobila", linkLabel: "Aplicația pentru Android", habitoo: "ai aplicație pentru Android în Google Play, iar în browser Habitoo funcționează pe orice telefon." });
    expect(COMPARISON_HUB.faq.find((entry) => entry.q === "Habitoo funcționează pe telefon?")?.a).toBe("Da. Habitoo funcționează în browserul telefonului, iar pentru Android există și aplicația din Google Play.");
    expect(contentModified("/comparatie")).toBe("2026-12-29");
  });
});
