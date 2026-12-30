// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { ANDROID_APP_URL, HOME_MOBILE_APP, IOS_APP_SOON_LABEL } from "@/components/marketing/mobile-app-content";
import { HomeMobileApp } from "./HomeMobileApp";

describe("secțiunea „Aplicația Habitoo pentru Android” de pe prima pagină", () => {
  const host = document.createElement("div");
  host.innerHTML = renderToString(<HomeMobileApp />);

  it("are două butoane: „Descarcă din Google Play”, în filă nouă, și „Află mai multe”, spre pagina aplicației", () => {
    const links = [...host.querySelectorAll("a")];
    expect(links.map((link) => link.textContent?.trim())).toEqual(["Descarcă din Google Play", "Află mai multe"]);
    const [store, more] = links;
    expect(store?.getAttribute("href")).toBe(ANDROID_APP_URL);
    expect(store?.getAttribute("target")).toBe("_blank");
    expect(store?.getAttribute("rel")).toContain("noopener");
    expect(more?.getAttribute("href")).toBe("/aplicatie-mobila");
    expect(more?.hasAttribute("target")).toBe(false);
  });

  it("„App Store · în curând” este un buton inactiv, fără link, între cele două linkuri", () => {
    const soon = [...host.querySelectorAll("button")].filter((b) => b.textContent?.trim() === IOS_APP_SOON_LABEL);
    expect(IOS_APP_SOON_LABEL).toBe("App Store · în curând");
    expect(soon).toHaveLength(1);
    expect(soon[0]!.disabled).toBe(true);
    expect(soon[0]!.getAttribute("aria-disabled")).toBe("true");
    expect(soon[0]!.closest("a")).toBeNull();
    expect([...soon[0]!.parentElement!.children].map((el) => el.tagName)).toEqual(["A", "BUTTON", "A"]);
    expect(host.innerHTML).not.toContain("apps.apple.com");
    expect([...host.querySelectorAll("a")].some((a) => /apple\.com/.test(a.getAttribute("href") ?? ""))).toBe(false);
  });

  it("home.md are textul „App Store · în curând” după linkul Google Play, fără link", () => {
    const md = readFileSync("src/lib/marketing/content/home.md", "utf8");
    expect(md).toContain(`[Descarcă din Google Play](${ANDROID_APP_URL}) App Store · în curând`);
    expect(md).not.toContain("[App Store");
    expect(md).not.toContain("apps.apple.com");
  });

  it("afișează titlul, textul și cele trei puncte, fiecare cu desenul lui", () => {
    expect(host.querySelector("section")?.id).toBe("aplicatie-android");
    expect(host.querySelector("h2")?.textContent).toBe("Aplicația Habitoo pentru Android");
    expect(host.querySelectorAll("li .hb-ic.hb-ic-m svg")).toHaveLength(3);
    expect(host.textContent).toContain(HOME_MOBILE_APP.description);
    expect([...host.querySelectorAll("li")].map((li) => li.textContent?.trim())).toEqual([...HOME_MOBILE_APP.bullets]);
  });

  it("stă după prețuri și înaintea întrebărilor frecvente", () => {
    const source = readFileSync("src/components/marketing/home/HomeContent.tsx", "utf8");
    expect(source).toMatch(/<HomePricingSection \/>\s+<HomeMobileApp \/>\s+<section id="intrebari-frecvente"/);
  });
});
