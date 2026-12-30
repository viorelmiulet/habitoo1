// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import pointer from "@/assets/store-badges/app-store-ro.svg.asset.json";

// Adresa din App Store este o constantă; testul o schimbă cu una inventată, ca să arate ce se întâmplă la publicare.
const { store } = vi.hoisted(() => ({ store: { iosUrl: null as string | null } }));
vi.mock("@/components/marketing/store-badges", async (orig) => {
  const actual = await orig<typeof import("@/components/marketing/store-badges")>();
  return { ...actual, get IOS_APP_URL() { return store.iosUrl; } };
});

import { ANDROID_APP_URL } from "@/components/marketing/mobile-app-content";
import { STORE_BADGE_HEIGHT, STORE_BADGES } from "@/components/marketing/store-badges";
import { StoreBadges } from "./StoreBadges";

const css = readFileSync("src/styles.css", "utf8");
const INVENTED_URL = "https://apps.apple.com/ro/app/exemplu-inventat/id0000000000";

function render() {
  const host = document.createElement("div");
  host.innerHTML = renderToString(<StoreBadges />);
  return host;
}
afterEach(() => { store.iosUrl = null; });

describe("MB3 — insigna App Store, inactivă până la publicarea aplicației pentru iPhone", () => {
  it("fișierul este cel oficial Apple, în română, salvat în proiect, la aceeași înălțime ca insigna Google Play", () => {
    expect(pointer.original_filename).toBe("app-store-ro.svg");
    expect(pointer.content_type).toBe("image/svg+xml");
    expect(pointer.size).toBe(12666);
    expect(STORE_BADGES.appStore).toEqual({ src: pointer.url, width: 119.66407, height: 40 });
    expect(readFileSync("src/components/marketing/store-badges.ts", "utf8")).toContain(
      "https://toolbox.marketingtools.apple.com/api/v2/badges/download-on-the-app-store/black/ro-ro",
    );
    const images = [...render().querySelectorAll("img")];
    expect(images.map((img) => img.getAttribute("src"))).toEqual([STORE_BADGES.appStore.src, STORE_BADGES.googlePlay.src]);
    for (const img of images) {
      expect(img.getAttribute("height")).toBe(String(STORE_BADGE_HEIGHT));
      expect(img.hasAttribute("class")).toBe(false);
      expect(img.hasAttribute("style")).toBe(false);
    }
    // Apple cere cel puțin 40 px pe ecran; proporția fișierului rămâne.
    expect(STORE_BADGE_HEIGHT).toBeGreaterThanOrEqual(40);
    expect(Number(images[0]!.getAttribute("width"))).toBe(Math.round((119.66407 / 40) * STORE_BADGE_HEIGHT));
  });

  it("fără adresă: App Store este prima, fără link, fără buton și în afara tastaturii, cu „În curând” dedesubt", () => {
    const host = render();
    const stores = host.querySelector(".sp-stores")!;
    expect([...stores.children].map((el) => el.tagName)).toEqual(["DIV", "A"]);
    const off = stores.children[0]!;
    expect(off.className).toBe("sp-store-off");
    const badge = off.querySelector("img")!;
    expect(badge.getAttribute("alt")).toBe("App Store, în curând");
    expect(badge.parentElement?.tagName).toBe("SPAN");
    expect(badge.parentElement?.className).toBe("sp-store");
    expect(badge.closest("a, button")).toBeNull();
    expect(off.querySelector("a, button, [tabindex], [role], [href], [onclick]")).toBeNull();
    const note = off.querySelector(".sp-store-note")!;
    expect(note.textContent).toBe("În curând");
    // Nota este text separat, sub insignă; cititorul de ecran aude „în curând” o singură dată, din textul alternativ.
    expect(badge.parentElement?.nextElementSibling).toBe(note);
    expect(note.getAttribute("aria-hidden")).toBe("true");
    // Singurul link este cel către Google Play.
    const links = [...host.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([ANDROID_APP_URL]);
    expect(host.innerHTML).not.toMatch(/apps\.apple\.com|itunes/i);
    expect(host.textContent).toBe("În curând");
  });

  it("insigna inactivă nu este estompată, recolorată sau decupată și nu are cursor de clic", () => {
    const off = css.match(/\.sp-store-off \{([^}]*)\}/)?.[1] ?? "";
    expect(off).toContain("cursor: default;");
    expect(off).not.toMatch(/opacity|filter|grayscale|pointer-events|transform|transition|animation|clip|mask|background/);
    expect(css).not.toMatch(/\.sp-store-off[^{]*(img|\.sp-store)[^{]*\{/);
    expect(css).not.toMatch(/\[data-store-soon\]/);
    expect(css).not.toContain(".sp-store-soon");
    // Conturul de focus este numai al linkurilor.
    expect(css).toContain("a.sp-store:focus-visible {");
    expect(css).not.toMatch(/^\.sp-store:focus-visible/m);
  });

  it("insignele se aliniază sus și la stânga, iar nota stă în afara spațiului liber al insignei", () => {
    const stores = css.match(/\.sp-stores \{([^}]*)\}/)?.[1] ?? "";
    expect(stores).toContain("flex-wrap: wrap;");
    expect(stores).toContain("align-items: flex-start;");
    expect(stores).toContain("justify-content: flex-start;");
    const quarter = STORE_BADGE_HEIGHT / 4;
    expect(Number(stores.match(/gap: (\d+)px/)?.[1])).toBeGreaterThanOrEqual(quarter);
    expect(Number(stores.match(/padding: (\d+)px 0/)?.[1])).toBeGreaterThanOrEqual(quarter);
    expect(Number(css.match(/\.sp-store-off \{[^}]*gap: (\d+)px/)?.[1])).toBeGreaterThanOrEqual(quarter);
    expect(css).toMatch(/\.sp-store-note \{[^}]*color: var\(--sp-m, var\(--muted-foreground\)\);/);
  });

  it("cu o adresă inventată: insigna devine link în filă nouă, iar „În curând” dispare, fără altă schimbare", () => {
    const before = render();
    store.iosUrl = INVENTED_URL;
    const host = render();
    const stores = host.querySelector(".sp-stores")!;
    expect([...stores.children].map((el) => el.tagName)).toEqual(["A", "A"]);
    const [appStore, googlePlay] = [...stores.querySelectorAll("a")];
    expect(appStore!.getAttribute("href")).toBe(INVENTED_URL);
    expect(appStore!.getAttribute("target")).toBe("_blank");
    expect(appStore!.getAttribute("rel")).toContain("noopener");
    expect(appStore!.className).toBe("sp-store");
    expect(appStore!.querySelector("img")!.getAttribute("alt")).toBe("Habitoo în App Store");
    expect(googlePlay!.getAttribute("href")).toBe(ANDROID_APP_URL);
    expect(host.textContent).toBe("");
    expect(host.querySelector(".sp-store-off, .sp-store-note, [data-store-soon]")).toBeNull();
    // Aceleași fișiere, aceleași mărimi și aceeași ordine ca înainte.
    const shape = (root: Element) => [...root.querySelectorAll("img")].map((img) => [img.getAttribute("src"), img.getAttribute("width"), img.getAttribute("height")]);
    expect(shape(host)).toEqual(shape(before));
  });

  it("textele pentru llms spun „App Store, în curând”, fără link către App Store", () => {
    for (const file of ["home.md", "aplicatie-mobila.md"]) {
      const md = readFileSync(`src/lib/marketing/content/${file}`, "utf8");
      expect(md, file).toContain(`App Store, în curând\n\n[Descarcă Habitoo din Google Play](${ANDROID_APP_URL})`);
      expect(md, file).not.toContain("App Store · în curând");
      expect(md, file).not.toMatch(/\[App Store|apps\.apple\.com/);
    }
  });
});
