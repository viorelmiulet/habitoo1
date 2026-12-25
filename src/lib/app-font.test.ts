import { describe, expect, it } from "vitest";
import { appHead } from "@/components/app/app-head";
import { publicHead } from "@/components/marketing/public-head";
import { APP_FONT_HREF, needsAppFont } from "@/lib/app-font";
import { Route as Root } from "@/routes/__root";

type Link = { rel?: string; href?: string; as?: string; crossOrigin?: string };
const rootLinks = (pathname: string): Link[] =>
  (Root.options.head as unknown as (context: { matches: { pathname: string }[] }) => { links: Link[] })({ matches: [{ pathname: "/" }, { pathname }] }).links;
const google = (links: Link[]) => links.filter((link) => /fonts\.(googleapis|gstatic)\.com/.test(link.href ?? ""));

describe("fonturile paginilor", () => {
  it("publicHead nu mai conține Google Fonts", () => {
    const head = publicHead({ path: "/functionalitati", title: "Titlu de test pentru pagină", description: "Descriere de test." });
    expect(JSON.stringify(head)).not.toContain("fonts.googleapis.com");
    expect(JSON.stringify(head)).not.toContain("fonts.gstatic.com");
  });

  it.each(["/", "/functionalitati", "/functionalitati/ansambluri-rezidentiale", "/integrari/storia", "/blog", "/blog/articol", "/agentii/agentie", "/oferta/apartament-hb-1", "/contact", "/termeni", "/acces-cont", "/stergere-date"])(
    "%s: fără foaie Google, cu cele două fonturi preîncărcate", (path) => {
      expect(needsAppFont(path)).toBe(false);
      const links = rootLinks(path);
      expect(google(links)).toEqual([]);
      const preloads = links.filter((link) => link.rel === "preload" && link.as === "font");
      expect(preloads).toHaveLength(2);
      expect(preloads[0]?.href).toMatch(/space-grotesk-latin-700-normal.*\.woff2/);
      expect(preloads[1]?.href).toMatch(/inter-latin-400-normal.*\.woff2/);
      expect(preloads.every((link) => link.crossOrigin === "anonymous")).toBe(true);
    });

  it.each(["/app", "/app/properties", "/superadmin", "/login", "/register", "/forgot-password", "/reset-password", "/onboarding", "/preturi", "/semnare", "/o/abc", "/dezabonare/x", "/pagina-inexistenta"])(
    "%s: păstrează foaia Manrope, cu toate greutățile", (path) => {
      expect(needsAppFont(path)).toBe(true);
      const links = rootLinks(path);
      expect(links.some((link) => link.rel === "stylesheet" && link.href === APP_FONT_HREF)).toBe(true);
      expect(links.filter((link) => link.rel === "preload" && link.as === "font")).toEqual([]);
    });

  it("rutele aplicației au în continuare fonturile materialelor", () => {
    expect(APP_FONT_HREF).toContain("Manrope:wght@400;500;600;700;800");
    const links = appHead("Titlu").links as Link[];
    expect(links.some((link) => link.rel === "stylesheet" && /fonts\.googleapis\.com.*Fraunces.*Manrope/.test(link.href ?? ""))).toBe(true);
  });
});
