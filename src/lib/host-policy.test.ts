import { describe, expect, it } from "vitest";
import { CRM_ROBOTS_TXT, PUBLIC_ROBOTS_TXT, decideEdge, shouldTagNoindex } from "./host-policy";

const req = (url: string, method = "GET") => new Request(url, { method });
const html = new Response("x", { headers: { "content-type": "text/html; charset=utf-8" } });
const xml = new Response("x", { headers: { "content-type": "application/xml" } });

describe("host policy", () => {
  it("preserves the legacy owner URL on CRM while allowing the public page on www", () => {
    expect(decideEdge(req("https://crm.habitoo.ro/anunturi-proprietari"))).toEqual({ kind: "redirect", location: "https://crm.habitoo.ro/app/anunturi-particulari" });
    expect(decideEdge(req("https://www.habitoo.ro/anunturi-proprietari"))).toEqual({ kind: "pass" });
  });
  it("www blochează doar app, superadmin și login pentru fiecare crawler; crm blochează tot", () => {
    expect(CRM_ROBOTS_TXT).toBe("User-agent: *\nDisallow: /\n");
    const agents = ["Googlebot", "Bingbot", "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "Applebot-Extended", "CCBot", "*"];
    expect(PUBLIC_ROBOTS_TXT.match(/^User-agent:/gm)).toHaveLength(agents.length);
    for (const agent of agents) {
      const block = PUBLIC_ROBOTS_TXT.split("\n\n").find(b => b.startsWith(`User-agent: ${agent}\n`));
      expect(block).toContain("Allow: /\n");
      expect(block?.split("\n").filter(line => line.startsWith("Disallow:"))).toEqual([
        "Disallow: /app",
        "Disallow: /superadmin",
        "Disallow: /login",
      ]);
      expect(block).not.toContain("/anunturi-proprietari");
    }
    for (const path of ["/api/", "/register", "/auth/", "/forgot-password", "/reset-password", "/semnare"]) {
      expect(PUBLIC_ROBOTS_TXT).not.toContain(`Disallow: ${path}`);
    }
    expect(PUBLIC_ROBOTS_TXT).toContain("Sitemap: https://www.habitoo.ro/sitemap.xml");
  });
  it("apex → 301 www, cu cale și query", () => {
    expect(decideEdge(req("https://habitoo.ro/preturi?a=1&b=2"))).toEqual({
      kind: "redirect",
      location: "https://www.habitoo.ro/preturi?a=1&b=2",
    });
    expect(decideEdge(req("https://habitoo.ro/api/public/x", "POST")).kind).toBe("redirect");
  });
  it("paginile de prezentare pe crm → 301 www, dar nu și `/`", () => {
    for (const p of ["/functionalitati", "/integrari", "/preturi", "/despre", "/contact", "/termeni", "/politica-de-confidentialitate"]) {
      expect(decideEdge(req(`https://crm.habitoo.ro${p}?q=1`))).toEqual({
        kind: "redirect",
        location: `https://www.habitoo.ro${p}?q=1`,
      });
    }
  });
  it("`/` pe crm trece mai departe (route-ul index redirectează către /app)", () => {
    expect(decideEdge(req("https://crm.habitoo.ro/")).kind).toBe("pass");
  });
  it("app, auth, api, media rămân pe crm", () => {
    for (const p of ["/app", "/app/properties", "/login", "/auth/callback", "/api/public/feed/properstar/index/k.xml", "/api/public/cron/chat-email", "/assets/a.webp", "/oferta/1"]) {
      expect(decideEdge(req(`https://crm.habitoo.ro${p}`)).kind).toBe("pass");
    }
  });
  it("www nu redirecționează", () => {
    expect(decideEdge(req("https://www.habitoo.ro/preturi")).kind).toBe("pass");
  });
  it("robots diferit pe crm, neschimbat pe www", () => {
    expect(decideEdge(req("https://crm.habitoo.ro/robots.txt"))).toEqual({ kind: "robots", body: CRM_ROBOTS_TXT });
    expect(decideEdge(req("https://www.habitoo.ro/robots.txt"))).toEqual({ kind: "robots", body: PUBLIC_ROBOTS_TXT });
  });
  it("llms.txt: www ajunge la ruta dinamică, apex → 301 www, crm → 301 www", () => {
    expect(decideEdge(req("https://www.habitoo.ro/llms.txt"))).toEqual({ kind: "pass" });
    expect(decideEdge(req("https://habitoo.ro/llms.txt"))).toEqual({
      kind: "redirect",
      location: "https://www.habitoo.ro/llms.txt",
    });
    expect(decideEdge(req("https://crm.habitoo.ro/llms.txt"))).toEqual({
      kind: "redirect",
      location: "https://www.habitoo.ro/llms.txt",
    });
  });
  it("robots permite blogul și păstrează zonele private blocate", () => {
    expect(PUBLIC_ROBOTS_TXT).toContain("User-agent: GPTBot");
    expect(PUBLIC_ROBOTS_TXT).toContain("User-agent: Claude-SearchBot");
    expect(PUBLIC_ROBOTS_TXT).toContain("Allow: /");
    expect(PUBLIC_ROBOTS_TXT).toContain("Disallow: /app");
    expect(PUBLIC_ROBOTS_TXT).toContain("Disallow: /superadmin");
    expect(PUBLIC_ROBOTS_TXT).not.toContain("Disallow: /api/");
  });
  it("X-Robots-Tag doar pe HTML crm, nu pe api/public sau non-HTML", () => {
    expect(shouldTagNoindex(req("https://crm.habitoo.ro/app"), html)).toBe(true);
    expect(shouldTagNoindex(req("https://crm.habitoo.ro/api/public/feed/x"), html)).toBe(false);
    expect(shouldTagNoindex(req("https://crm.habitoo.ro/assets/a.webp"), xml)).toBe(false);
    expect(shouldTagNoindex(req("https://www.habitoo.ro/preturi"), html)).toBe(false);
  });
});

import { publicCacheControl, PUBLIC_CACHE_CONTROL } from "./host-policy";
describe("cache public pentru marketing", () => {
  const html = () => new Response("<html>", { status: 200, headers: { "content-type": "text/html" } });
  const req = (path: string, headers: Record<string, string> = {}) => new Request(`https://www.habitoo.ro${path}`, { headers });
  it("pagini publice fără sesiune primesc cache public", () => {
    for (const p of ["/", "/preturi", "/blog", "/blog/un-articol", "/integrari"]) expect(publicCacheControl(req(p), html())).toBe(PUBLIC_CACHE_CONTROL);
  });
  it("app, superadmin, api și cereri cu sesiune nu primesc cache public", () => {
    for (const p of ["/app", "/superadmin", "/api/public/x", "/login"]) expect(publicCacheControl(req(p), html())).toBeNull();
    expect(publicCacheControl(req("/", { cookie: "sb-abc-auth-token=x" }), html())).toBeNull();
    expect(publicCacheControl(req("/", { authorization: "Bearer x" }), html())).toBeNull();
    expect(publicCacheControl(req("/nu-exista"), new Response("", { status: 404, headers: { "content-type": "text/html" } }))).toBeNull();
  });
});

describe("oferte private", () => {
  it("X-Robots-Tag noindex doar pe /oferta/{uuid}; adresele cu slug decid prin meta robots", () => {
    const h = () => new Response("x", { headers: { "content-type": "text/html" } });
    expect(shouldTagNoindex(new Request("https://www.habitoo.ro/oferta/3faff5fa-37c1-4663-9a55-70523ec68598"), h())).toBe(true);
    expect(shouldTagNoindex(new Request("https://www.habitoo.ro/oferta/apartament-2-camere-militari-bucuresti-hb-1126"), h())).toBe(false);
    expect(shouldTagNoindex(new Request("https://www.habitoo.ro/preturi"), h())).toBe(false);
    expect(PUBLIC_ROBOTS_TXT).not.toContain("/oferta");
  });
});
