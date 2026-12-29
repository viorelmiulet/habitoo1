// @vitest-environment node
/**
 * GL2 — pagina de intrare deschisă de aplicația de telefon, rulată într-un browser simulat (jsdom), cu o
 * sesiune inventată. Verifică: niciun token în adresă, nicio atingere a sesiunii site-ului, nicio întoarcere
 * automată, codul scurt la 3 secunde după apăsare.
 */
// @ts-expect-error jsdom nu are declarații de tipuri în proiect; aici e folosit numai ca browser simulat.
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";

import { HANDOFF_APP_SCHEME } from "./mobile-google-handoff";
import { HANDOFF_PAGE_SCRIPT, HANDOFF_PAGE_TEXT, handoffPageBody, handoffPageConfig, handoffPageHeaders, handoffPageHtml } from "./mobile-google-handoff-page";

const ORIGIN = "https://crm.habitoo.ro";
const CHALLENGE = "c".repeat(64);
const ACCESS = "inventat.acces.token";
const REFRESH = "inventat-reimprospatare";
const SITE_KEY = "sb-proiect-auth-token";
const SITE_SESSION = JSON.stringify({ access_token: "sesiunea.site.ului", refresh_token: "a-site-ului" });
const ANSWER = { email: "ana@agentie-inventata.ro", linkCode: "L".repeat(43), shortCode: "ABCDEFGH", seconds: 120 };

type Timer = { fn: () => void; ms: number };

function open(url: string, seed: { challenge?: string; state?: string; answer?: unknown; status?: number } = {}) {
  const dom = new JSDOM(`<!doctype html><html><body>${handoffPageBody()}<script type="application/json" id="cfg">${JSON.stringify(handoffPageConfig())}</script></body></html>`, {
    url,
    runScripts: "outside-only",
  });
  const { window } = dom;
  window.localStorage.setItem(SITE_KEY, SITE_SESSION);
  if (seed.challenge) window.sessionStorage.setItem("habitoo.handoff.c", seed.challenge);
  if (seed.state) window.sessionStorage.setItem("habitoo.handoff.s", seed.state);
  const timers: Timer[] = [];
  const went: string[] = [];
  const fetched = vi.fn(async (_url: string, _init: Record<string, unknown>) => ({ ok: (seed.status ?? 200) === 200, json: async () => seed.answer ?? ANSWER }));
  Object.assign(window, {
    __habitooGo: (target: string) => void went.push(target),
    fetch: fetched,
    setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms }),
    clearTimeout: () => undefined,
  });
  window.eval(HANDOFF_PAGE_SCRIPT);
  const el = (id: string) => window.document.getElementById(id) as HTMLElement;
  const visible = () => ["starting", "ready", "failed"].filter((id) => !el(id).hidden);
  const settle = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };
  return { window, el, visible, timers, went, fetched, settle };
}

describe("pornirea din aplicație", () => {
  it("ține minte amprenta, o scoate din adresă și pornește Google cu alegerea contului", () => {
    const page = open(`${ORIGIN}/intrare-aplicatie?c=${CHALLENGE}`);
    expect(page.window.location.href).toBe(`${ORIGIN}/intrare-aplicatie`);
    expect(page.window.sessionStorage.getItem("habitoo.handoff.c")).toBe(CHALLENGE);
    expect(page.went).toHaveLength(1);
    const target = new URL(page.went[0] ?? "", ORIGIN);
    expect(target.pathname).toBe("/~oauth/initiate");
    expect(target.searchParams.get("provider")).toBe("google");
    // Contul se alege de fiecare dată: o sesiune Google sau Habitoo deja existentă nu e folosită singură.
    expect(target.searchParams.get("prompt")).toBe("select_account");
    expect(target.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/intrare-aplicatie`);
    expect(target.searchParams.get("state")).toBe(page.window.sessionStorage.getItem("habitoo.handoff.s"));
    expect(page.fetched).not.toHaveBeenCalled();
  });

  it("deschisă altfel decât din aplicație, nu pornește nimic", () => {
    const page = open(`${ORIGIN}/intrare-aplicatie`);
    expect(page.visible()).toEqual(["failed"]);
    expect(page.el("fail-text").textContent).toBe(HANDOFF_PAGE_TEXT.notFromApp);
    expect(page.el("restart").hidden).toBe(true);
    expect(page.went).toHaveLength(0);
    expect(open(`${ORIGIN}/intrare-aplicatie?c=altceva`).went).toHaveLength(0);
  });
});

describe("întoarcerea de la Google cu o sesiune inventată", () => {
  const back = `${ORIGIN}/intrare-aplicatie#access_token=${ACCESS}&refresh_token=${REFRESH}&state=stare-buna`;

  it("scoate tokenurile din adresă, predă sesiunea serverului și nu o păstrează nicăieri în browser", async () => {
    const page = open(back, { challenge: CHALLENGE, state: "stare-buna" });
    expect(page.window.location.href).toBe(`${ORIGIN}/intrare-aplicatie`);
    expect(page.fetched).toHaveBeenCalledTimes(1);
    const [url, init] = page.fetched.mock.calls[0] ?? [];
    expect(url).toBe("/api/mobile-google-handoff");
    expect(init).toMatchObject({ method: "POST", credentials: "omit", headers: { Authorization: `Bearer ${ACCESS}` } });
    expect(JSON.parse(String(init?.["body"]))).toEqual({ challenge: CHALLENGE, refreshToken: REFRESH });
    await page.settle();
    const everything = [
      page.window.location.href,
      page.window.document.documentElement.outerHTML,
      JSON.stringify({ ...page.window.sessionStorage }),
      JSON.stringify({ ...page.window.localStorage }),
      page.window.document.cookie,
    ].join("\n");
    expect(everything).not.toContain(ACCESS);
    expect(everything).not.toContain(REFRESH);
  });

  it("nu închide și nu schimbă sesiunea de site deja existentă în browser", async () => {
    const page = open(back, { challenge: CHALLENGE, state: "stare-buna" });
    await page.settle();
    expect(page.window.localStorage.getItem(SITE_KEY)).toBe(SITE_SESSION);
    expect(page.window.localStorage.length).toBe(1);
    expect(page.fetched.mock.calls.map((call) => call[0])).toEqual(["/api/mobile-google-handoff"]);
    expect(HANDOFF_PAGE_SCRIPT).not.toMatch(/localStorage|logout|signOut|refresh_token=|grant_type|supabase/);
  });

  it("arată contul și butonul mare, fără nicio întoarcere automată", async () => {
    const page = open(back, { challenge: CHALLENGE, state: "stare-buna" });
    await page.settle();
    expect(page.visible()).toEqual(["ready"]);
    expect(page.el("email").textContent).toBe(ANSWER.email);
    expect(page.el("back").textContent).toBe("Înapoi în aplicație");
    expect(page.el("back").getAttribute("href")).toBe(`${HANDOFF_APP_SCHEME}://google-return?code=${ANSWER.linkCode}&r=${CHALLENGE.slice(0, 16)}`);
    expect(page.went).toHaveLength(0);
    expect(page.el("code").hidden).toBe(true);
    expect(page.el("short").textContent).toBe("");
    // Singurul cronometru pornit fără apăsare este expirarea.
    expect(page.timers.map((timer) => timer.ms)).toEqual([120_000]);
  });

  it("la 3 secunde după apăsare apare codul scurt, cu textul cerut", async () => {
    const page = open(back, { challenge: CHALLENGE, state: "stare-buna" });
    await page.settle();
    page.el("back").onclick?.(new page.window.MouseEvent("click"));
    const reveal = page.timers.find((timer) => timer.ms === 3000);
    expect(reveal).toBeDefined();
    expect(page.el("code").hidden).toBe(true);
    reveal?.fn();
    expect(page.el("code").hidden).toBe(false);
    expect(page.el("short").textContent).toBe("ABCD-EFGH");
    expect(page.el("code").textContent).toContain("Aplicația nu s-a deschis? Întoarce-te în Habitoo și scrie acest cod.");
  });

  it("după două minute codul dispare de pe pagină", async () => {
    const page = open(back, { challenge: CHALLENGE, state: "stare-buna" });
    await page.settle();
    page.timers.find((timer) => timer.ms === 120_000)?.fn();
    expect(page.visible()).toEqual(["failed"]);
    expect(page.el("fail-text").textContent).toBe(HANDOFF_PAGE_TEXT.expired);
    expect(page.el("back").hasAttribute("href")).toBe(false);
    expect(page.el("short").textContent).toBe("");
    expect(page.el("restart").hidden).toBe(true);
  });

  it("un răspuns cu altă stare decât cea pornită nu predă nimic", () => {
    const page = open(`${ORIGIN}/intrare-aplicatie#access_token=${ACCESS}&refresh_token=${REFRESH}&state=alta-stare`, { challenge: CHALLENGE, state: "stare-buna" });
    expect(page.fetched).not.toHaveBeenCalled();
    expect(page.visible()).toEqual(["failed"]);
    expect(page.window.location.href).toBe(`${ORIGIN}/intrare-aplicatie`);
    expect(open(back, { challenge: CHALLENGE }).fetched).not.toHaveBeenCalled();
  });

  it("fără cont ales sau cu serverul refuzând, spune ce s-a întâmplat și lasă reîncercarea", async () => {
    const denied = open(`${ORIGIN}/intrare-aplicatie#error=access_denied&state=stare-buna`, { challenge: CHALLENGE, state: "stare-buna" });
    expect(denied.el("fail-text").textContent).toBe(HANDOFF_PAGE_TEXT.cancelled);
    expect(denied.el("restart").hidden).toBe(false);
    const refused = open(back, { challenge: CHALLENGE, state: "stare-buna", status: 401 });
    await refused.settle();
    expect(refused.visible()).toEqual(["failed"]);
    expect(refused.el("fail-text").textContent).toBe(HANDOFF_PAGE_TEXT.failed);
    refused.el("restart").click();
    expect(refused.went).toHaveLength(1);
  });

  it("„Alege alt cont” pornește din nou Google, cu aceeași cerere a telefonului", async () => {
    const page = open(back, { challenge: CHALLENGE, state: "stare-buna" });
    await page.settle();
    page.el("other").click();
    expect(page.went).toHaveLength(1);
    expect(page.window.sessionStorage.getItem("habitoo.handoff.c")).toBe(CHALLENGE);
  });
});

describe("pagina servită", () => {
  it("este de sine stătătoare: fără aplicația site-ului, cu scripturi numai cu nonce și fără memorare", () => {
    const html = handoffPageHtml("nonce123");
    expect(html).not.toMatch(/<script[^>]+src=|<link/);
    expect(html.match(/<script nonce="nonce123">/g)).toHaveLength(1);
    const headers = handoffPageHeaders("nonce123");
    expect(headers["Cache-Control"]).toBe("no-store");
    expect(headers["Referrer-Policy"]).toBe("no-referrer");
    expect(headers["Content-Security-Policy"]).toContain("script-src 'nonce-nonce123'");
    expect(headers["Content-Security-Policy"]).toContain("default-src 'none'");
  });
});
