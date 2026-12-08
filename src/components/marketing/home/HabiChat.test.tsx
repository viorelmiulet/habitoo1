// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { HABI_CHAT, HABI_CHAT_STEPS, HabiChat } from "./HabiChat";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const css = readFileSync("src/styles.css", "utf8");
const publicCss = css.slice(css.indexOf("/* motion-public:start"), css.indexOf("/* motion-public:end */"));
const reducedCss = publicCss.slice(publicCss.indexOf("@media (prefers-reduced-motion: reduce)"));
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

let reduced = false;
let seen: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;

beforeEach(() => {
  reduced = false;
  seen = null;
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb: (entries: { isIntersecting: boolean }[]) => void) { seen = cb; }
    observe() {}
    disconnect() {}
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const mount = () => act(async () => root!.render(<HabiChat />));
const tour = () => host.querySelector(".demo-tour")!;
const chat = () => host.querySelector(".demo-screen")!;
const replayButton = () => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Rulează din nou"))!;
const delayOf = (el: Element | null | undefined) => Number((el as HTMLElement).style.getPropertyValue("--i"));
const byText = (needle: string) => [...chat().querySelectorAll<HTMLElement>("[style]")].filter((el) => el.textContent?.includes(needle)).at(-1);

describe("Conversația Habi — HTML de server", () => {
  const html = renderToString(<HabiChat />);
  const plain = text(html).replace(/&quot;/g, '"');

  it("conține toate mesajele, cardul Habi cu butoanele și confirmarea din calendar", () => {
    expect(HABI_CHAT.ask).toBe("Bună ziua, mai e disponibil apartamentul din Militari?");
    expect(HABI_CHAT.draft).toBe("Bună ziua, da, oferta este disponibilă: https://www.habitoo.ro/oferta/… Cu ce informații vă putem ajuta?");
    for (const part of [...Object.values(HABI_CHAT), "Trimite", "Editează", "Livrat", "Citit", "scrie…", "Rulează din nou", ...HABI_CHAT_STEPS]) {
      expect(plain).toContain(part);
    }
    expect(html).not.toContain("data-play=");
    expect(html).not.toContain("anim-wait");
  });

  it("mesajele sunt în ordinea pașilor", () => {
    const order = [HABI_CHAT.ask, HABI_CHAT.draftTitle, HABI_CHAT.draft, "Trimite", "Citit", HABI_CHAT.viewing, HABI_CHAT.slotTitle, HABI_CHAT.slot].map((part) => plain.indexOf(part, plain.indexOf("Client")));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("folosește date fictive, fără prețuri, la plural și fără „Habitoo” în mesajele către client", () => {
    expect(plain).not.toMatch(/\d\s*(€|EUR|lei|RON)/i);
    expect(html).not.toMatch(/<img|<video|<canvas/);
    for (const message of [HABI_CHAT.draft, HABI_CHAT.slot]) {
      expect(message.replace("https://www.habitoo.ro/oferta/…", "")).not.toMatch(/habitoo/i);
      expect(message).toMatch(/vă putem/);
    }
    expect(plain).toContain("date fictive");
  });
});

describe("Conversația Habi — animația", () => {
  it("pașii apar în ordine: întrebare, „scrie…”, card, apăsare, livrat, citit, vizionare, interval, calendar", async () => {
    await mount();
    expect(tour().getAttribute("data-play")).toBe("true");
    expect(chat().getAttribute("data-active")).toBe("true");
    const blips = [...chat().querySelectorAll(".demo-blip")];
    const typing = blips.filter((el) => el.textContent?.includes("scrie…")).map(delayOf).sort((a, b) => a - b);
    const delays = [
      delayOf(byText(HABI_CHAT.ask)),
      typing[0]!,
      delayOf(byText(HABI_CHAT.draftTitle)),
      delayOf(chat().querySelector(".demo-press")),
      delayOf(blips.find((el) => el.textContent === "Livrat")),
      delayOf(byText("Citit")),
      typing[1]!,
      delayOf(byText(HABI_CHAT.viewing)),
      typing[2]!,
      delayOf(byText(HABI_CHAT.slotTitle)),
      delayOf(byText(HABI_CHAT.calendar)),
    ];
    expect(chat().querySelector(".demo-press")?.textContent).toBe("Trimite");
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(new Set(delays).size).toBe(delays.length);
  });

  it("„Rulează din nou” repornește conversația de la început", async () => {
    await mount();
    const before = chat();
    await act(async () => { replayButton().dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(chat()).not.toBe(before);
    expect(tour().getAttribute("data-play")).toBe("true");
    expect(chat().textContent).toContain(HABI_CHAT.calendar);
  });

  it("stă pe loc în afara ecranului", async () => {
    await mount();
    await act(async () => seen!([{ isIntersecting: false }]));
    expect(tour().getAttribute("data-hold")).toBe("true");
    await act(async () => seen!([{ isIntersecting: true }]));
    expect(tour().hasAttribute("data-hold")).toBe(false);
    expect(publicCss).toMatch(/\.demo-tour\[data-hold="true"\] :is\([^)]*\.demo-blip, \.demo-press[^)]*\) \{ animation-play-state: paused; \}/);
  });

  it("la mișcare redusă nu pornește: toată conversația e afișată static", async () => {
    reduced = true;
    await mount();
    expect(tour().hasAttribute("data-play")).toBe(false);
    await act(async () => { replayButton().dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(tour().hasAttribute("data-play")).toBe(false);
    for (const part of Object.values(HABI_CHAT)) expect(chat().textContent).toContain(part);
    expect(reducedCss).toMatch(/\.demo-tour \.demo-screen :is\([^)]*\.demo-blip, \.demo-press[^)]*\)[^{]*\{ animation: none !important; \}/);
  });
});
