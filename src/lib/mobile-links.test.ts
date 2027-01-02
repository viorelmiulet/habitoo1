import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { decideEdge } from "@/lib/host-policy";
import { notificationWebUrl } from "@/lib/mobile-inbox";
import { isPreviewOrLocalHost, phoneLinkBase, phoneLinkBaseFor, phonePageUrl } from "@/lib/mobile-links";
import { mobilePortalLogos } from "@/lib/mobile-portals";
import { mobileExtraRows } from "@/lib/mobile-publishing-extras";
import { PORTALS } from "@/lib/portals/registry";

const ID = "0ed0592c-57ac-4230-b7c4-f4a2bb5746c5";
const PUBLISHED = "https://habitoocrm.lovable.app";
const PUBLISHED_API = `https://project--${ID}.lovable.app`;
const PREVIEW = `https://id-preview--${ID}.lovable.app`;
const PREVIEW_API = `https://project--${ID}-dev.lovable.app`;
const CRM = "https://crm.habitoo.ro";
const WWW = "https://www.habitoo.ro";
const ROUTES = join(process.cwd(), "src/routes/api/public/mobile");

afterEach(() => vi.unstubAllEnvs());

const expectLive = (url: string) => {
  expect(url).not.toContain("lovable.app");
  expect(url.startsWith(`${CRM}/`) || url.startsWith(`${WWW}/`)).toBe(true);
};

describe("LK1 — adresa de bază a linkurilor trimise către telefon", () => {
  it("publicat: domeniul CRM, oricare ar fi gazda pe care a ajuns cererea", () => {
    for (const request of [PUBLISHED_API, PUBLISHED, CRM, WWW, "https://habitoo.ro"]) {
      for (const site of [PUBLISHED, PUBLISHED_API, CRM, undefined, ""]) {
        expect(phoneLinkBaseFor(`${request}/api/public/mobile/links`, site)).toBe(CRM);
      }
    }
    // Mediul publicat hotărăște și când cererea vine pe o gazdă necunoscută.
    expect(phoneLinkBaseFor("http://localhost:8080/api/public/mobile/links", PUBLISHED)).toBe(CRM);
  });

  it("previzualizare și local: rămâne adresa previzualizării, altfel originea cererii", () => {
    expect(phoneLinkBaseFor(`${PREVIEW}/api/public/mobile/links`, PREVIEW)).toBe(PREVIEW);
    expect(phoneLinkBaseFor(`${PREVIEW}/api/public/mobile/links`, undefined)).toBe(PREVIEW);
    expect(phoneLinkBaseFor(`${PREVIEW_API}/api/public/mobile/links`, undefined)).toBe(PREVIEW_API);
    expect(phoneLinkBaseFor(`${PREVIEW_API}/api/public/mobile/links`, `${PREVIEW}/`)).toBe(PREVIEW);
    expect(phoneLinkBaseFor("http://localhost:8080/api/public/mobile/links", undefined)).toBe("http://localhost:8080");
    expect(phoneLinkBaseFor("http://localhost:8080/api/public/mobile/links", "nu este o adresă")).toBe("http://localhost:8080");
  });

  it("recunoaște previzualizările, nu orice gazdă lovable.app", () => {
    for (const host of [
      `id-preview--${ID}.lovable.app`, `id-preview-6--${ID}.lovable.app`, `id-preview-a1b2c3d--${ID}.lovable.app`, "preview--habitoocrm.lovable.app",
      `project--${ID}-dev.lovable.app`, `${ID}.lovableproject.com`, `live--${ID}.echipa.lovable.app`, "localhost", "127.0.0.1",
    ]) expect(isPreviewOrLocalHost(host), host).toBe(true);
    for (const host of ["habitoocrm.lovable.app", `project--${ID}.lovable.app`, "crm.habitoo.ro", "www.habitoo.ro", "habitoo.ro", "preview--x.example.com"]) {
      expect(isPreviewOrLocalHost(host), host).toBe(false);
    }
  });

  it("paginile de prezentare merg direct pe www, restul pe CRM; în previzualizare nimic nu se mută", () => {
    expect(phonePageUrl(CRM, "/login")).toBe(`${CRM}/login`);
    expect(phonePageUrl(CRM, "/forgot-password")).toBe(`${CRM}/forgot-password`);
    expect(phonePageUrl(CRM, "/app/collaboration?propunere=1")).toBe(`${CRM}/app/collaboration?propunere=1`);
    expect(phonePageUrl(CRM, "/politica-de-confidentialitate")).toBe(`${WWW}/politica-de-confidentialitate`);
    expect(phonePageUrl(`${CRM}/`, "/preturi?x=1")).toBe(`${WWW}/preturi?x=1`);
    expect(phonePageUrl(PREVIEW, "/politica-de-confidentialitate")).toBe(`${PREVIEW}/politica-de-confidentialitate`);
  });

  it("adresele trimise nu sunt redirecționate de site către altă gazdă", () => {
    const pass = (url: string) => expect(decideEdge(new Request(url)), url).toEqual({ kind: "pass" });
    for (const path of ["/login", "/forgot-password", "/favicon.png", "/assets/sigla.png", "/app/leads"]) pass(phonePageUrl(CRM, path));
    pass(phonePageUrl(CRM, "/politica-de-confidentialitate"));
    // Aceeași pagină cerută pe CRM ar fi fost redirecționată.
    expect(decideEdge(new Request(`${CRM}/politica-de-confidentialitate`)).kind).toBe("redirect");
  });
});

describe("LK1 — cele patru operații, cu LOVABLE_SITE_URL = domeniul Lovable publicat", () => {
  const links = async (requestOrigin: string) => {
    const { Route } = await import("@/routes/api/public/mobile/links");
    const get = (Route.options.server as unknown as { handlers: { GET: (context: { request: Request }) => Promise<Response> } }).handlers.GET;
    const response = await get({ request: new Request(`${requestOrigin}/api/public/mobile/links`) });
    expect(response.status).toBe(200);
    return (await response.json()) as Record<string, string>;
  };

  it("getMobileLinks: aceeași formă, autentificarea și parola pe CRM, confidențialitatea pe www", async () => {
    vi.stubEnv("LOVABLE_SITE_URL", PUBLISHED);
    const out = await links(PUBLISHED_API);
    expect(out).toEqual({ forgotPasswordUrl: `${CRM}/forgot-password`, webAppUrl: `${CRM}/login`, privacyUrl: `${WWW}/politica-de-confidentialitate`, googleSignInUrl: `${CRM}/intrare-aplicatie`, studioUrl: `${CRM}/telefon/atelier` });
    for (const url of Object.values(out)) expectLive(url);
  });

  it("getMobileLinks în previzualizare: rămâne originea cererii", async () => {
    vi.stubEnv("LOVABLE_SITE_URL", "");
    expect(await links(PREVIEW)).toEqual({ forgotPasswordUrl: `${PREVIEW}/forgot-password`, webAppUrl: `${PREVIEW}/login`, privacyUrl: `${PREVIEW}/politica-de-confidentialitate`, googleSignInUrl: `${PREVIEW}/intrare-aplicatie`, studioUrl: `${PREVIEW}/telefon/atelier` });
  });

  it("notificări, portalurile proprietății și ale ansamblului: adresele pornesc de la aceeași bază", () => {
    vi.stubEnv("LOVABLE_SITE_URL", PUBLISHED);
    const base = phoneLinkBase(new Request(`${PUBLISHED_API}/api/public/mobile/notifications`));
    expect(base).toBe(CRM);

    expect(notificationWebUrl(base, "/app/collaboration?propunere=1")).toBe(`${CRM}/app/collaboration?propunere=1`);
    expectLive(notificationWebUrl(base, "/politica-de-confidentialitate") ?? "");
    expect(notificationWebUrl(base, "https://habitoocrm.lovable.app/app")).toBeNull();

    let own = 0;
    for (const portal of PORTALS) {
      for (const logo of mobilePortalLogos(portal.id, base)) {
        expect(logo, portal.id).not.toContain("lovable.app");
        if (logo.startsWith(CRM)) own += 1;
        else expect(/^(https:|data:)/.test(logo), logo).toBe(true);
      }
    }
    expect(own).toBeGreaterThan(0);

    const rows = mobileExtraRows(
      {
        site: { available: true, displayName: "Site-ul agenției", enabled: true },
        collaboration: { participating: true, enabled: false, commissionPercent: null, defaultCommissionPercent: null, terms: null, imported: false, canEdit: true },
        facebook: { enabled: false, reason: null, canEdit: true },
      } as never,
      base,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) for (const logo of row.logos) expect(logo, row.id).not.toContain("lovable.app");
    expect(rows.flatMap((row) => row.logos)).toContain(`${CRM}/favicon.png`);
  });

  it("nicio operație de telefon nu mai citește singură adresa site-ului", () => {
    const files = readdirSync(ROUTES).filter((name) => name.endsWith(".ts") && !name.includes(".test."));
    expect(files.length).toBeGreaterThan(20);
    for (const name of files) {
      const source = readFileSync(join(ROUTES, name), "utf8");
      expect(source, name).not.toMatch(/LOVABLE_SITE_URL|request\.url\)\.origin|lovable\.app/);
    }
    for (const name of ["links.ts", "notifications.ts", "developments.$id.portals.ts", "properties.$id.portals.ts"]) {
      expect(readFileSync(join(ROUTES, name), "utf8"), name).toContain("phoneLinkBase(request)");
    }
  });
});
