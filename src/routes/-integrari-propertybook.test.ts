import { describe, expect, it } from "vitest";

// Verificare pe serverul de dezvoltare pornit (doar citiri publice ale site-ului Habitoo).
const BASE = process.env["INTEGRATION_ALIAS_TEST_BASE_URL"] ?? "http://localhost:8080";
const html = async (path: string) => (await (await fetch(`${BASE}${path}`)).text()).replace(/<!-- -->/g, "");
// Exemplele decorative din demonstrațiile de pe homepage nu sunt numărul total de portaluri.
const DEMO = /Anunț publicat pe 17 portaluri|Publicat pe 4 portaluri/g;
const counts = (text: string) => [...new Set([...text.replace(DEMO, "").matchAll(/\b(\d+)(?: de)? portaluri\b/g)].map((m) => Number(m[1])))];

describe("/integrari/propertybook-ro", () => {
  it("se randează cu titlul și H1, fără prețuri", async () => {
    const res = await fetch(`${BASE}/integrari/propertybook-ro`);
    expect(res.status).toBe(200);
    const page = (await res.text()).replace(/<!-- -->/g, "");
    expect(page).toContain("<title>Integrare PropertyBook.ro cu CRM imobiliar | Habitoo</title>");
    expect(page).toMatch(/<h1[^>]*>Integrare Habitoo CRM cu PropertyBook\.ro<\/h1>/);
    expect(page).toContain("Solicită activarea");
    expect(page).toContain('href="https://propertybook.ro"');
    const main = page.slice(page.indexOf("<h1"), page.indexOf("Vezi și"));
    expect(main).not.toMatch(/\d\s*(lei|ron|eur|euro|€|\$)|gratuit|tarif|perioad[ăa] de prob[ăa]/i);
    expect(page).not.toContain("/api/public/feed");
    expect(page).not.toMatch(/hb[a-z]{2}_[A-Za-z0-9]/);
  });

  it("aliasul /integrari/propertybook merge 301 spre pagina canonică", async () => {
    const res = await fetch(`${BASE}/integrari/propertybook?utm_source=x`, { redirect: "manual" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("/integrari/propertybook-ro?utm_source=x");
  });

  it("apare în sitemap, în llms.txt și în grila /integrari", async () => {
    expect(await html("/sitemap-pages.xml")).toContain("/integrari/propertybook-ro</loc>");
    expect(await html("/llms.txt")).toContain("/integrari/propertybook-ro)");
    expect(await html("/integrari")).toContain('href="/integrari/propertybook-ro"');
  });

  it("homepage, /integrari, /functionalitati și textul complet pentru asistenți arată același număr de portaluri", async () => {
    const paths = ["/", "/integrari", "/functionalitati", "/functionalitati/proprietati", "/llms-full.txt"];
    const found = (await Promise.all(paths.map(html))).map(counts);
    found.forEach((list, i) => expect(list, paths[i]).toEqual([32]));
    expect(await html("/")).toContain("Anunț publicat pe 17 portaluri");
  });
});
