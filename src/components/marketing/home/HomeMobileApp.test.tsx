// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { ANDROID_APP_URL, HOME_MOBILE_APP } from "@/components/marketing/mobile-app-content";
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

  it("afișează eticheta, titlul, textul și cele trei puncte", () => {
    expect(host.querySelector("section")?.id).toBe("aplicatie-android");
    expect(host.querySelector("h2")?.textContent).toBe("Aplicația Habitoo pentru Android");
    expect(host.textContent).toContain("Aplicație Android");
    expect(host.textContent).toContain(HOME_MOBILE_APP.description);
    expect([...host.querySelectorAll("li")].map((li) => li.textContent?.trim())).toEqual([...HOME_MOBILE_APP.bullets]);
  });

  it("stă imediat înaintea secțiunii Habitoo Catch", () => {
    const source = readFileSync("src/components/marketing/home/HomeContent.tsx", "utf8");
    expect(source).toMatch(/<HomeMobileApp \/>\s+<section id="habitoo-catch"/);
  });
});
