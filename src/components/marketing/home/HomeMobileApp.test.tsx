// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import pointer from "@/assets/store-badges/google-play-ro.svg.asset.json";
import { ANDROID_APP_URL, ANDROID_BADGE_ALT, HOME_MOBILE_APP, IOS_APP_SOON_ALT, IOS_APP_SOON_NOTE } from "@/components/marketing/mobile-app-content";
import { IOS_APP_URL, STORE_BADGE_HEIGHT, STORE_BADGES } from "@/components/marketing/store-badges";
import { HomeMobileApp } from "./HomeMobileApp";

const css = readFileSync("src/styles.css", "utf8");

describe("MB1 — secțiunea aplicației de pe prima pagină", () => {
  const host = document.createElement("div");
  host.innerHTML = renderToString(<HomeMobileApp />);
  const stores = host.querySelector(".sp-stores")!;

  it("are titlul nou, cu textul și cele trei rânduri de dinainte, fiecare cu desenul lui", () => {
    expect(host.querySelector("section")?.id).toBe("aplicatie-android");
    expect(host.querySelector("h2")?.textContent).toBe("Habitoo este disponibil și pe mobil");
    expect(host.querySelectorAll("h2")).toHaveLength(1);
    expect(host.textContent).toContain(HOME_MOBILE_APP.description);
    expect(HOME_MOBILE_APP.description).toContain("Versiunea pentru iPhone este în pregătire.");
    expect([...host.querySelectorAll("li")].map((li) => li.textContent?.trim())).toEqual([
      "Programul zilei și următoarea vizionare", "Suni sau scrii pe WhatsApp din fișa clientului", "Poze și publicare pe portaluri, direct din telefon",
    ]);
    expect(host.querySelectorAll("li .hb-ic.hb-ic-m svg")).toHaveLength(3);
  });

  it("insigna Google Play este fișierul oficial salvat în proiect, legat la aplicația din Google Play, cu textul alternativ cerut", () => {
    const links = [...stores.querySelectorAll("a")];
    expect(links).toHaveLength(1);
    const [store] = links;
    expect(store?.getAttribute("href")).toBe(ANDROID_APP_URL);
    expect(store?.getAttribute("target")).toBe("_blank");
    expect(store?.getAttribute("rel")).toContain("noopener");
    expect(store?.textContent).toBe("");
    const images = [...host.querySelectorAll("a img")];
    expect(images).toHaveLength(1);
    const [img] = images;
    expect(img?.parentElement).toBe(store);
    expect(ANDROID_BADGE_ALT).toBe("Descarcă Habitoo din Google Play");
    expect(img?.getAttribute("alt")).toBe("Descarcă Habitoo din Google Play");
    expect(img?.getAttribute("src")).toBe(pointer.url);
    expect(STORE_BADGES.googlePlay.src).toBe(pointer.url);
    // Fișierul este cel descărcat de pe pagina oficială: același nume, tip, mărime; nimic desenat în cod.
    expect(pointer.original_filename).toBe("google-play-ro.svg");
    expect(pointer.content_type).toBe("image/svg+xml");
    expect(pointer.size).toBe(7805);
    expect(host.querySelector("a svg, .sp-stores svg")).toBeNull();
    expect(host.innerHTML).not.toContain("Descarcă din Google Play");
  });

  it("insigna își păstrează proporția și are înălțimea comună, peste minimul Google de 28 px", () => {
    const img = host.querySelector("a img")!;
    expect(STORE_BADGE_HEIGHT).toBeGreaterThanOrEqual(28);
    expect(img.getAttribute("height")).toBe(String(STORE_BADGE_HEIGHT));
    const { width, height } = STORE_BADGES.googlePlay;
    expect([width, height]).toEqual([238.96, 70.87]);
    expect(Number(img.getAttribute("width"))).toBe(Math.round((width / height) * STORE_BADGE_HEIGHT));
    expect(css).toContain(`.sp-store img { display: block; width: auto; height: ${STORE_BADGE_HEIGHT}px; max-width: none; }`);
  });

  it("insigna nu este recolorată, decupată, umbrită, rotunjită sau animată, iar spațiul liber este cel puțin un sfert din înălțime", () => {
    const rules = [...css.matchAll(/^[^\n{}]*\.sp-store\b(?!-)[^\n{]*\{([^}]*)\}/gm)].map((match) => match[0]);
    expect(rules.length).toBeGreaterThanOrEqual(2);
    for (const rule of rules) expect(rule).not.toMatch(/filter|opacity|box-shadow|border-radius|transform|transition|animation|object-fit|clip|mask|background/);
    const gap = Number(css.match(/\.sp-stores \{[^}]*gap: (\d+)px/)?.[1]);
    const pad = Number(css.match(/\.sp-stores \{[^}]*padding: (\d+)px 0/)?.[1]);
    expect(gap).toBeGreaterThanOrEqual(STORE_BADGE_HEIGHT / 4);
    expect(pad).toBeGreaterThanOrEqual(STORE_BADGE_HEIGHT / 4);
    const link = host.querySelector("a.sp-store")!;
    expect(link.className).toBe("sp-store");
    expect(host.querySelector("img")!.hasAttribute("class")).toBe(false);
    expect(host.querySelector("img")!.hasAttribute("style")).toBe(false);
  });

  it("App Store este insigna oficială inactivă, prima, cu „În curând” dedesubt (MB3)", () => {
    expect([IOS_APP_SOON_ALT, IOS_APP_SOON_NOTE]).toEqual(["App Store, în curând", "În curând"]);
    expect([...stores.children].map((el) => el.tagName)).toEqual(["DIV", "A"]);
    const off = stores.children[0]!;
    expect(off.querySelector("img")?.getAttribute("alt")).toBe(IOS_APP_SOON_ALT);
    expect(off.querySelector("img")?.getAttribute("src")).toBe(STORE_BADGES.appStore.src);
    expect(off.querySelector("a, button, [tabindex]")).toBeNull();
    expect(off.querySelector(".sp-store-note")?.textContent).toBe(IOS_APP_SOON_NOTE);
    expect(css).toMatch(/\.sp-stores \{[^}]*align-items: flex-start;/);
  });

  it("nu spune nicăieri că aplicația pentru iPhone este disponibilă și nu are link către App Store", () => {
    expect(IOS_APP_URL).toBeNull();
    expect(stores.querySelectorAll("a")).toHaveLength(1);
    expect(host.innerHTML).not.toContain("apple.com");
    expect(host.textContent).not.toMatch(/Download on the|Descarcă din App Store|disponibil[ăa]? (și )?(pe|pentru|în) (iPhone|App Store|iOS)/i);
    expect(host.textContent).not.toMatch(/recenzi|stele|★|descărcări/i);
  });

  it("„Află mai multe” este link sub insigne, spre pagina aplicației", () => {
    const more = host.querySelector(".sp-store-more a")!;
    expect(more.textContent).toBe("Află mai multe");
    expect(more.getAttribute("href")).toBe("/aplicatie-mobila");
    expect(more.hasAttribute("target")).toBe(false);
    expect(more.className).toBe("sp-link");
    expect(stores.contains(more)).toBe(false);
    expect(stores.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("home.md are titlul nou, linkul Google Play cu textul insignei și „App Store, în curând” fără link", () => {
    const md = readFileSync("src/lib/marketing/content/home.md", "utf8");
    expect(md).toContain("## Habitoo este disponibil și pe mobil");
    expect(md).not.toContain("## Aplicația Habitoo pentru Android");
    expect(md).toContain(`App Store, în curând\n\n[Descarcă Habitoo din Google Play](${ANDROID_APP_URL})`);
    expect(md).toContain("[Află mai multe](/aplicatie-mobila)");
    expect(md).not.toContain("[App Store");
    expect(md).not.toContain("apps.apple.com");
  });

  it("stă după prețuri și înaintea întrebărilor frecvente", () => {
    const source = readFileSync("src/components/marketing/home/HomeContent.tsx", "utf8");
    expect(source).toMatch(/<HomePricingSection \/>\s+<HomeMobileApp \/>\s+<section id="intrebari-frecvente"/);
  });
});

describe("MB1, MB3 — pregătirea pentru App Store", () => {
  it("codul pune App Store prima și o face link numai când există adresa; altfel insigna este inactivă, cu nota dedesubt", () => {
    const source = readFileSync("src/components/marketing/StoreBadges.tsx", "utf8");
    expect(source).toContain("{IOS_APP_URL ? (");
    expect(source.indexOf("alt={IOS_BADGE_ALT}")).toBeLessThan(source.indexOf("alt={IOS_APP_SOON_ALT}"));
    expect(source.indexOf("alt={IOS_APP_SOON_ALT}")).toBeLessThan(source.indexOf("alt={ANDROID_BADGE_ALT}"));
    // Aceeași componentă de imagine și aceeași înălțime pentru amândouă.
    expect(source.match(/height=\{STORE_BADGE_HEIGHT\}/g)).toHaveLength(1);
    expect(source.match(/<StoreBadgeLink /g)).toHaveLength(2);
  });
});

describe("MB2 — aceleași insigne în toate locurile cu butoane de descărcare", () => {
  const files = ["src/components/marketing/home/HomeMobileApp.tsx", "src/components/marketing/MobileAppPage.tsx", "src/components/app/dashboard/MobileAppPromoCard.tsx"];

  it("prima pagină, pagina aplicației și cardul din platformă folosesc aceeași componentă, fără buton sau insignă proprie", () => {
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source.match(/<StoreBadges \/>/g), file).toHaveLength(1);
      expect(source, file).not.toMatch(/Descarcă din Google Play|App Store · în curând|IOS_APP_SOON_LABEL|"sp-store"|store-badges"/);
    }
  });

  it("adresa din App Store și fișierul insignei Apple stau în același fișier, iar insigna se desenează într-un singur loc", () => {
    const badges = readFileSync("src/components/marketing/store-badges.ts", "utf8");
    expect(badges).toContain("export const IOS_APP_URL: string | null = null;");
    expect(badges).toContain("appStore: { src: appStoreRo.url, width: 119.66407, height: 40 },");
    expect(readFileSync("src/components/marketing/mobile-app-content.ts", "utf8")).not.toContain("IOS_APP_URL");
    expect(readFileSync("src/components/marketing/StoreBadges.tsx", "utf8").match(/className="sp-store"/g)).toHaveLength(2);
  });

  it("textul inactiv și conturul insignelor au culori și în platformă, unde culorile site-ului public lipsesc", () => {
    expect(css).toMatch(/\.sp-store-note \{[^}]*color: var\(--sp-m, var\(--muted-foreground\)\);/);
    expect(css).toContain(".sp-tw .sp-stores { margin-top: 24px; }");
  });
});
