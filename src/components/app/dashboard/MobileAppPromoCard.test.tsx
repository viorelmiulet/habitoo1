// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { session } = vi.hoisted(() => ({ session: { userId: "u1" as string | null } }));
vi.mock("@/hooks/use-session", () => ({
  useCurrentUser: () => ({ data: session.userId ? { userId: session.userId } : undefined }),
}));

import { ANDROID_APP_URL } from "@/components/marketing/mobile-app-content";
import { STORE_BADGE_HEIGHT, STORE_BADGES } from "@/components/marketing/store-badges";
import { mobileAppPromoInstalled, mobileAppPromoVisible } from "@/lib/mobile-app-promo";
import { MobileAppPromoCard } from "./MobileAppPromoCard";

const KEY = "habitoo.mobileAppPromo.v1.u1";
const DAY = 24 * 60 * 60 * 1000;
let root: ReturnType<typeof createRoot> | null = null;

function render() {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<MobileAppPromoCard />));
}
const card = () => document.querySelector("[data-mobile-app-promo]");
const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;

beforeEach(() => { session.userId = "u1"; window.localStorage.clear(); });
afterEach(() => { act(() => root?.unmount()); root = null; vi.restoreAllMocks(); });

describe("cardul „Aplicația pentru Android” pe Acasă", () => {
  it("arată titlul, textul și insigna oficială Google Play, legată la aplicație (MB2)", () => {
    render();
    expect(card()?.querySelector("h2")?.textContent).toBe("Habitoo are aplicație pentru Android");
    expect(card()?.textContent).toContain("O instalezi din Google Play și intri cu același email și aceeași parolă.");
    const links = [...(card()?.querySelectorAll("a") ?? [])];
    expect(links).toHaveLength(1);
    expect(links[0]!.className).toBe("sp-store");
    expect(links[0]!.textContent).toBe("");
    const badge = links[0]!.querySelector("img")!;
    expect(badge.getAttribute("alt")).toBe("Descarcă Habitoo din Google Play");
    expect(badge.getAttribute("src")).toBe(STORE_BADGES.googlePlay.src);
    expect(badge.getAttribute("height")).toBe(String(STORE_BADGE_HEIGHT));
    expect(badge.hasAttribute("class")).toBe(false);
    expect(card()?.querySelectorAll("a img")).toHaveLength(1);
    expect(card()?.innerHTML).not.toContain("Descarcă din Google Play");
    expect(links[0]!.getAttribute("href")).toBe(ANDROID_APP_URL);
    expect(links[0]!.getAttribute("target")).toBe("_blank");
    expect(links[0]!.getAttribute("rel")).toContain("noopener");
  });

  it("App Store este insigna oficială inactivă, înaintea insignei Google Play, cu „În curând” dedesubt și fără link (MB3)", () => {
    render();
    const stores = card()!.querySelector(".sp-stores")!;
    expect([...stores.children].map((el) => el.tagName)).toEqual(["DIV", "A"]);
    const off = stores.children[0]!;
    expect(off.className).toBe("sp-store-off");
    expect(off.querySelector("img")?.getAttribute("alt")).toBe("App Store, în curând");
    expect(off.querySelector("img")?.getAttribute("src")).toBe(STORE_BADGES.appStore.src);
    expect(off.querySelector("img")?.getAttribute("height")).toBe(String(STORE_BADGE_HEIGHT));
    expect(off.querySelector("a, button, [tabindex]")).toBeNull();
    expect(off.querySelector(".sp-store-note")?.textContent).toBe("În curând");
    expect(button("App Store · în curând")).toBeUndefined();
    expect(card()?.innerHTML).not.toMatch(/apps\.apple\.com|itunes/i);
  });

  it("codul QR duce la Google Play și apare doar pe ecrane late", () => {
    render();
    const qr = card()?.querySelector("[data-mobile-app-qr]");
    expect(qr?.className).toContain("hidden");
    expect(qr?.className).toContain("lg:grid");
    expect(qr?.querySelector("svg")?.getAttribute("width")).toBe("96");
    expect(qr?.textContent).toContain("Scanează cu telefonul");
    expect(qr?.querySelector("svg")?.getAttribute("aria-label")).toBe("Cod QR către aplicația Habitoo din Google Play");
    expect(qr?.querySelector("[data-store-badges]")).toBeNull();
  });

  it("„Nu acum” ascunde cardul și salvează amânarea de 30 de zile sub cheia utilizatorului", () => {
    render();
    const before = Date.now();
    act(() => button("Nu acum")!.click());
    expect(card()).toBeNull();
    const saved = window.localStorage.getItem(KEY);
    expect(saved).not.toBeNull();
    expect(mobileAppPromoVisible(saved, before + 29 * DAY)).toBe(false);
    expect(mobileAppPromoVisible(saved, Date.now() + 30 * DAY)).toBe(true);
    render();
    expect(card()).toBeNull();
  });

  it("„Am instalat-o” ascunde cardul definitiv, doar pentru acel utilizator", () => {
    render();
    act(() => button("Am instalat-o")!.click());
    expect(card()).toBeNull();
    expect(window.localStorage.getItem(KEY)).toBe(mobileAppPromoInstalled());
    render();
    expect(card()).toBeNull();
    session.userId = "u2";
    render();
    expect(card()).not.toBeNull();
  });

  it("fără utilizator cunoscut, cardul nu se afișează", () => {
    session.userId = null;
    render();
    expect(card()).toBeNull();
    expect(document.body.textContent).not.toContain("Google Play");
  });

  it("fără localStorage, cardul apare și butoanele îl ascund până la reîncărcare", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    render();
    expect(card()).not.toBeNull();
    act(() => button("Nu acum")!.click());
    expect(card()).toBeNull();
    render();
    expect(card()).not.toBeNull();
  });
});
