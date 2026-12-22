// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params: _p, search: _s, hash: _h, ...rest }: Record<string, unknown>) => <a href={String(to)} {...rest}>{children as never}</a>;
  return { ...actual, Link, useLocation: () => ({ pathname: "/aplicatie-mobila" }) };
});
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to }: { children: unknown; to: string }) => <a href={to}>{children as never}</a> }));
vi.mock("@/components/marketing/PublicLayout", () => ({ PublicLayout: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

import { buildLlmsTxt, buildSitemapXml } from "@/lib/blog-discovery";
import { MAIN_ANSWERS } from "@/lib/marketing/answer-content";
import { contentModified } from "@/lib/marketing/content-revisions";
import { isMarketingPath } from "@/lib/marketing/public-http";
import { Route } from "@/routes/aplicatie-mobila";
import { MobileAppPage } from "./MobileAppPage";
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
    expect(buildSitemapXml([], new Date("2026-12-23T00:00:00Z"))).toContain(`<loc>${SITE}/aplicatie-mobila</loc>\n    <lastmod>2026-12-23</lastmod>`);
    expect(buildLlmsTxt([], new Date("2026-12-23T00:00:00Z"), false, null)).toContain(
      `- [Aplicația Habitoo pentru Android](${SITE}/aplicatie-mobila): Programul zilei, lead-uri, clienți și proprietăți pe telefon, cu același cont ca pe site; se descarcă din Google Play.`,
    );
    expect(isMarketingPath("/aplicatie-mobila")).toBe(true);
  });

  it("are răspunsul scurt și data de modificare", () => {
    expect(MAIN_ANSWERS["/aplicatie-mobila"]).toContain("disponibilă în Google Play");
    expect(contentModified("/aplicatie-mobila")).toBe("2026-12-23");
  });

  it("apare în subsol, după „Extensia Chrome”, dar nu în meniul de sus", () => {
    const product = footerColumns[0].links.map((link) => link.to as string);
    expect(product[product.indexOf("/extensie-chrome") + 1]).toBe("/aplicatie-mobila");
    expect(footerColumns[0].links.find((link) => link.to === "/aplicatie-mobila")?.label).toBe("Aplicația mobilă");
    expect(publicNav.map((item) => item.to as string)).not.toContain("/aplicatie-mobila");
  });

  it("conținutul extras are linkul din Google Play, cardurile, pașii și toate întrebările", () => {
    expect(md).toContain(`[Descarcă din Google Play](${ANDROID_APP_URL})`);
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
    expect(graph.some((node) => node["@type"] === "WebPage" && node["dateModified"] === "2026-12-23")).toBe(true);
  });

  it("pagina redată are un singur h1, butonul spre Google Play și trei capturi cu alt și dimensiuni", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(<MobileAppPage />);
    const h1 = [...host.querySelectorAll("h1")];
    expect(h1).toHaveLength(1);
    expect(h1[0]?.textContent).toBe("Aplicația Habitoo pentru Android");
    const store = [...host.querySelectorAll("a")].filter((link) => link.textContent?.trim() === "Descarcă din Google Play");
    expect(store).toHaveLength(1);
    expect(store[0]?.getAttribute("href")).toBe(ANDROID_APP_URL);
    expect(store[0]?.getAttribute("target")).toBe("_blank");
    expect(store[0]?.getAttribute("rel")).toBe("noopener noreferrer");
    const images = [...host.querySelectorAll("img")];
    expect(images.map((img) => img.getAttribute("alt"))).toEqual([...mobileAppShotAlts]);
    for (const img of images) {
      expect(img.getAttribute("width")).toBe("540");
      expect(img.getAttribute("height")).toBe("960");
      expect(img.getAttribute("loading")).toBe("lazy");
      expect(img.getAttribute("src")).toMatch(/\.webp$/);
    }
    expect(host.textContent).toContain("Pentru telefoane cu Android 8.0 sau mai nou. Versiunea pentru iPhone este în pregătire.");
    expect(host.textContent).toContain("Capturi din aplicație, cu date demonstrative.");
    expect(host.querySelectorAll("ol > li")).toHaveLength(3);
    expect(host.querySelector("[data-public-answer]")?.textContent).toContain(MAIN_ANSWERS["/aplicatie-mobila"]);
  });
});
