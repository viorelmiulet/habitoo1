import { describe, expect, it } from "vitest";
import { appHead } from "@/components/app/app-head";
import { publicHead } from "@/components/marketing/public-head";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { APP_FONT_HREF, needsAppFont, usesProjectFont } from "@/lib/app-font";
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

  it.each(["/login", "/register", "/forgot-password", "/reset-password", "/onboarding", "/preturi", "/semnare", "/o/abc", "/dezabonare/x", "/pagina-inexistenta"])(
    "%s: păstrează foaia Manrope, cu toate greutățile", (path) => {
      expect(needsAppFont(path)).toBe(true);
      expect(usesProjectFont(path)).toBe(false);
      const links = rootLinks(path);
      expect(links.some((link) => link.rel === "stylesheet" && link.href === APP_FONT_HREF)).toBe(true);
      expect(links.filter((link) => link.rel === "preload" && link.as === "font")).toEqual([]);
    });

  it.each(["/app", "/app/properties", "/app/contacts/abc", "/superadmin", "/superadmin/agencies", "/abonament"])(
    "WB1 — %s: Manrope vine din proiect, fără niciun fișier de font de pe alt server", (path) => {
      expect(usesProjectFont(path)).toBe(true);
      const links = rootLinks(path);
      expect(google(links)).toEqual([]);
      const preloads = links.filter((link) => link.rel === "preload" && link.as === "font");
      expect(preloads).toHaveLength(1);
      expect(preloads[0]?.href).toMatch(/manrope-latin.*\.woff2/);
      expect(preloads[0]?.href).not.toMatch(/^https?:/);
    });

  it("WB1 — foaia de stil declară Manrope din fișierele proiectului, cu diacriticele românești", () => {
    const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
    const faces = [...css.matchAll(/@font-face \{ font-family: "Manrope";[^}]*\}/g)].map((m) => m[0]);
    expect(faces).toHaveLength(2);
    for (const face of faces) {
      expect(face).toMatch(/src: url\("\.\/assets\/fonts\/manrope-latin(-ext)?\.woff2"\)/);
      expect(face).not.toMatch(/https?:/);
      expect(face).toContain("font-weight: 200 800");
    }
    // ă ș ț (U+0103, U+0219, U+021B) sunt în latin-ext; â î (U+00E2, U+00EE) în latin.
    expect(faces.find((face) => face.includes("latin-ext"))).toContain("U+0100-02BA");
    expect(faces.find((face) => !face.includes("latin-ext"))).toContain("U+0000-00FF");
    for (const file of ["manrope-latin.woff2", "manrope-latin-ext.woff2"]) expect(statSync(resolve(process.cwd(), "src/assets/fonts", file)).size).toBeGreaterThan(10_000);
    expect(css).toMatch(/--font-sans: "Manrope"/);
  });

  it("rutele aplicației au în continuare fontul materialelor, iar Manrope nu mai vine de la Google", () => {
    expect(APP_FONT_HREF).toContain("Manrope:wght@400;500;600;700;800");
    const links = appHead("Titlu").links as Link[];
    expect(links.some((link) => link.rel === "stylesheet" && /fonts\.googleapis\.com.*Fraunces/.test(link.href ?? ""))).toBe(true);
    expect(links.some((link) => /Manrope/.test(link.href ?? ""))).toBe(false);
  });
});
