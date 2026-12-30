import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildLlmsTxt } from "@/lib/blog-discovery";
import { contentModified } from "@/lib/marketing/content-revisions";
import { HOME_FAQ } from "./home/home-content";
import { ANDROID_APP_NAME, ANDROID_APP_URL, HOME_MOBILE_APP } from "./mobile-app-content";
import { homeIdentityJsonLd } from "./structured-data";

const homeMd = readFileSync("src/lib/marketing/content/home.md", "utf8");

describe("aplicația de Android pe site-ul public", () => {
  it("linkul și numele din Google Play sunt cele publicate", () => {
    expect(ANDROID_APP_URL).toBe("https://play.google.com/store/apps/details?id=com.rork.habitoocrm");
    expect(ANDROID_APP_NAME).toBe("Habitoo CRM imobiliar AI");
  });

  it("răspunsul din întrebări frecvente spune că aplicația există, nu că urmează", () => {
    const item = HOME_FAQ.find((faq) => faq.q === "Există aplicație mobilă pentru Habitoo?");
    expect(item?.a).toContain("Google Play");
    expect(item?.a).not.toContain("în curând");
    expect(item?.a).toContain("Versiunea pentru iPhone este în pregătire.");
  });

  it("llms.txt anunță aplicația de Android și nu mai spune că lipsește", () => {
    const llms = buildLlmsTxt([], new Date("2026-12-23T00:00:00Z"), false, null);
    expect(llms).toContain(`- Aplicație pentru Android, disponibilă în Google Play (${ANDROID_APP_URL}):`);
    expect(llms).toContain("- Nu are încă aplicație pentru iPhone (este în pregătire); în browser funcționează pe telefon, tabletă și calculator.");
    expect(llms).not.toContain("Nu are încă aplicație mobilă nativă");
  });

  it("conținutul extras al primei pagini are secțiunea, linkul și răspunsul nou", () => {
    expect(homeMd).toContain(ANDROID_APP_URL);
    expect(homeMd).toContain(`[Descarcă Habitoo din Google Play](${ANDROID_APP_URL})`);
    expect(homeMd).not.toContain("va fi disponibilă în curând");
    expect(homeMd).toContain(`## ${HOME_MOBILE_APP.title}`);
    expect(homeMd).toContain(HOME_MOBILE_APP.description);
    for (const bullet of HOME_MOBILE_APP.bullets) expect(homeMd).toContain(`* ${bullet}`);
    // SP5: secțiunea Habitoo Catch nu mai este pe prima pagină; aplicația vine după prețuri, înaintea întrebărilor.
    expect(homeMd).not.toContain("## Habitoo Catch");
    expect(homeMd.indexOf("## Prețuri simple")).toBeLessThan(homeMd.indexOf(`## ${HOME_MOBILE_APP.title}`));
    expect(homeMd.indexOf(`## ${HOME_MOBILE_APP.title}`)).toBeLessThan(homeMd.indexOf("## Ce ne întreabă de obicei agențiile"));
  });

  it("Organization.sameAs include aplicația din Google Play", () => {
    const org = homeIdentityJsonLd("descriere").find((node) => node["@type"] === "Organization");
    expect(org?.["sameAs"]).toContain(ANDROID_APP_URL);
  });

  it("prima pagină are o dată de modificare de la anunț încoace", () => {
    expect((contentModified("/") ?? "") >= "2026-12-23").toBe(true);
  });
});
