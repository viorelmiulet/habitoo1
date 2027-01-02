// @vitest-environment node
/**
 * GL2/GL3 — pagina de intrare deschisă de aplicația de telefon, rulată într-un browser simulat (jsdom), cu o
 * sesiune inventată. Verifică: plecarea automată și butonul (și fără JavaScript), textul când plecarea este
 * oprită, întoarcerea cu și fără `sessionStorage`, starea, erorile, niciun token în adresă, nicio atingere a
 * sesiunii site-ului, deschiderea aplicației o singură dată și codul scurt la 2 secunde.
 */
// @ts-expect-error jsdom nu are declarații de tipuri în proiect; aici e folosit numai ca browser simulat.
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";

import { HANDOFF_ANDROID_PACKAGE, HANDOFF_APP_SCHEME, HANDOFF_COOKIE, readHandoffCookie } from "./mobile-google-handoff";
import {
  HANDOFF_PAGE_SCRIPT,
  HANDOFF_PAGE_TEXT,
  type HandoffPageView,
  handoffGoogleUrl,
  handoffPageBody,
  handoffPageConfig,
  handoffPageHeaders,
  handoffPageHtml,
} from "./mobile-google-handoff-page";

const ORIGIN = "https://crm.habitoo.ro";
const CHALLENGE = "c".repeat(64);
const STATE = "5".repeat(32);
const ATTEMPT = "ab12cd34";
const ACCESS = "inventat.acces.token";
const REFRESH = "inventat-reimprospatare";
const SITE_KEY = "sb-proiect-auth-token";
const SITE_SESSION = JSON.stringify({ access_token: "sesiunea.site.ului", refresh_token: "a-site-ului" });
const ANSWER = { email: "ana@agentie-inventata.ro", linkCode: "L".repeat(43), shortCode: "ABCDEFGH", seconds: 120 };
const ANDROID = "Mozilla/5.0 (Linux; Android 15; SM-S931B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

type Timer = { fn: () => void; ms: number };
type Seed = { view?: HandoffPageView; challenge?: string; state?: string; answer?: unknown; status?: number; agent?: string; visibility?: string };

const START: HandoffPageView = { kind: "start", challenge: CHALLENGE, state: STATE, attempt: ATTEMPT };
/** Întoarcerea când cookie-ul a ajuns la server. */
const WITH_COOKIE: HandoffPageView = { kind: "return", challenge: CHALLENGE, state: STATE, attempt: ATTEMPT };
/** Întoarcerea fără cookie: rămâne numai `sessionStorage`. */
const NO_COOKIE: HandoffPageView = { kind: "return", challenge: null, state: null, attempt: null };

function open(url: string, seed: Seed = {}) {
  const view = seed.view ?? NO_COOKIE;
  const dom = new JSDOM(
    `<!doctype html><html><body>${handoffPageBody(view, ORIGIN)}<script type="application/json" id="cfg">${JSON.stringify(handoffPageConfig(view))}</script></body></html>`,
    { url, runScripts: "outside-only" },
  );
  const { window } = dom;
  if (seed.agent) Object.defineProperty(window.navigator, "userAgent", { value: seed.agent, configurable: true });
  window.localStorage.setItem(SITE_KEY, SITE_SESSION);
  if (seed.challenge) window.sessionStorage.setItem("habitoo.handoff.c", seed.challenge);
  if (seed.state) window.sessionStorage.setItem("habitoo.handoff.s", seed.state);
  const timers: Timer[] = [];
  const went: string[] = [];
  const opened: string[] = [];
  const notes: Array<Record<string, string>> = [];
  let visibility = seed.visibility ?? "visible";
  Object.defineProperty(window.document, "visibilityState", { get: () => visibility, configurable: true });
  const fetched = vi.fn(async (_url: string, _init: Record<string, unknown>) => ({ ok: (seed.status ?? 200) === 200, json: async () => seed.answer ?? ANSWER }));
  Object.assign(window, {
    __habitooGo: (target: string) => void went.push(target),
    __habitooOpen: (target: string) => void opened.push(target),
    fetch: fetched,
    setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms }),
    clearTimeout: () => undefined,
  });
  Object.defineProperty(window.navigator, "sendBeacon", {
    value: (target: string, body: string) => {
      expect(target).toBe("/api/mobile-google-handoff-step");
      notes.push(JSON.parse(body) as Record<string, string>);
      return true;
    },
    configurable: true,
  });
  window.eval(HANDOFF_PAGE_SCRIPT);
  const el = (id: string) => window.document.getElementById(id) as HTMLElement;
  const visible = () => ["starting", "working", "ready", "failed"].filter((id) => !el(id).hidden);
  const settle = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };
  const setVisibility = (next: string) => {
    visibility = next;
    window.document.dispatchEvent(new window.Event("visibilitychange"));
  };
  const steps = () => notes.map((note) => note["step"]);
  return { window, el, visible, timers, went, opened, notes, steps, fetched, settle, setVisibility };
}

describe("pornirea din aplicație", () => {
  it("plecarea automată reușită: ține minte cererea, o scoate din adresă și pornește Google cu alegerea contului", () => {
    const page = open(`${ORIGIN}/intrare-aplicatie?c=${CHALLENGE}`, { view: START });
    expect(page.window.location.href).toBe(`${ORIGIN}/intrare-aplicatie`);
    expect(page.window.sessionStorage.getItem("habitoo.handoff.c")).toBe(CHALLENGE);
    expect(page.window.sessionStorage.getItem("habitoo.handoff.s")).toBe(STATE);
    expect(page.went).toEqual([handoffGoogleUrl(ORIGIN, STATE)]);
    const target = new URL(page.went[0] ?? "", ORIGIN);
    expect(target.pathname).toBe("/~oauth/initiate");
    expect(target.searchParams.get("provider")).toBe("google");
    // Contul se alege de fiecare dată: o sesiune Google sau Habitoo deja existentă nu e folosită singură.
    expect(target.searchParams.get("prompt")).toBe("select_account");
    expect(target.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/intrare-aplicatie`);
    expect(target.searchParams.get("state")).toBe(STATE);
    expect(page.el("start-text").textContent).toBe("Se deschide Google…");
    expect(page.steps()).toEqual(["auto_tried"]);
    expect(page.fetched).not.toHaveBeenCalled();
    // Pagina a plecat: când cronometrul de 2 secunde ar mai apuca să ruleze cu pagina ascunsă, textul nu se schimbă.
    page.setVisibility("hidden");
    page.timers.find((timer) => timer.ms === 2000)?.fn();
    expect(page.el("start-text").textContent).toBe("Se deschide Google…");
    expect(page.steps()).toEqual(["auto_tried"]);
  });

  it("plecarea oprită: după 2 secunde cu pagina încă vizibilă spune să apeși butonul, iar butonul duce la Google", () => {
    const page = open(`${ORIGIN}/intrare-aplicatie?c=${CHALLENGE}`, { view: START });
    const go = page.el("go") as HTMLAnchorElement;
    expect(page.visible()).toEqual(["starting"]);
    expect(go.textContent).toBe("Continuă la Google");
    expect(go.getAttribute("href")).toBe(handoffGoogleUrl(ORIGIN, STATE));
    page.timers.find((timer) => timer.ms === 2000)?.fn();
    expect(page.el("start-text").textContent).toBe("Google nu s-a deschis singur. Apasă butonul.");
    go.dispatchEvent(new page.window.MouseEvent("click", { bubbles: true, cancelable: true }));
    // Apăsarea este a linkului: scriptul nu o oprește și nu o înlocuiește.
    expect(page.went).toHaveLength(1);
    expect(page.steps()).toEqual(["auto_tried", "still_visible", "button"]);
    expect(page.notes.every((note) => note["t"] === ATTEMPT && Object.keys(note).every((key) => ["t", "step", "code"].includes(key)))).toBe(true);
  });

  it("la revenirea pe pagină (Înapoi din Google sau fereastra readusă în față) textul cere apăsarea butonului", () => {
    const back = open(`${ORIGIN}/intrare-aplicatie?c=${CHALLENGE}`, { view: START });
    const shown = new back.window.Event("pageshow");
    Object.defineProperty(shown, "persisted", { value: true });
    back.window.dispatchEvent(shown);
    expect(back.el("start-text").textContent).toBe(HANDOFF_PAGE_TEXT.blocked);
    const front = open(`${ORIGIN}/intrare-aplicatie?c=${CHALLENGE}`, { view: START });
    front.setVisibility("hidden");
    expect(front.el("start-text").textContent).toBe(HANDOFF_PAGE_TEXT.starting);
    front.setVisibility("visible");
    expect(front.el("start-text").textContent).toBe(HANDOFF_PAGE_TEXT.blocked);
    expect(front.steps()).toEqual(["auto_tried", "still_visible"]);
  });

  it("butonul merge fără JavaScript: este un link obișnuit, prezent în pagina servită, către Google", () => {
    const html = handoffPageHtml("nonce123", START, ORIGIN);
    const dom = new JSDOM(html, { url: `${ORIGIN}/intrare-aplicatie?c=${CHALLENGE}` });
    const go = dom.window.document.getElementById("go") as HTMLAnchorElement;
    expect(go.tagName).toBe("A");
    expect(go.href).toBe(`${ORIGIN}${handoffGoogleUrl(ORIGIN, STATE)}`);
    expect(go.textContent).toBe("Continuă la Google");
    expect((dom.window.document.getElementById("starting") as HTMLElement).hidden).toBe(false);
    expect(go.hasAttribute("onclick")).toBe(false);
  });

  it("deschisă altfel decât din aplicație, nu pornește nimic", () => {
    const page = open(`${ORIGIN}/intrare-aplicatie`);
    expect(page.visible()).toEqual(["failed"]);
    expect(page.el("fail-text").textContent).toBe(HANDOFF_PAGE_TEXT.notFromApp);
    expect(page.el("restart").hidden).toBe(true);
    expect(page.went).toHaveLength(0);
    expect(page.window.document.getElementById("go")).toBeNull();
    // Fără identificator de încercare nu se scrie nimic în jurnal.
    expect(page.notes).toHaveLength(0);
  });

  it("o nouă încercare cerută fără nicio cerere ținută minte spune că cererea a expirat", () => {
    const page = open(`${ORIGIN}/intrare-aplicatie?again=1`, { view: { kind: "stale" } });
    expect(page.visible()).toEqual(["failed"]);
    expect(page.el("fail-text").textContent).toBe(HANDOFF_PAGE_TEXT.stale);
    expect(page.el("restart").hidden).toBe(true);
    expect(page.went).toHaveLength(0);
  });
});

describe("întoarcerea de la Google cu o sesiune inventată", () => {
  const back = `${ORIGIN}/intrare-aplicatie#access_token=${ACCESS}&refresh_token=${REFRESH}&state=${STATE}`;
  const kept = { challenge: CHALLENGE, state: STATE };

  it("scoate tokenurile din adresă, predă sesiunea serverului și nu o păstrează nicăieri în browser", async () => {
    const page = open(back, { view: WITH_COOKIE, ...kept });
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
      JSON.stringify(page.notes),
      page.opened.join("\n"),
    ].join("\n");
    expect(everything).not.toContain(ACCESS);
    expect(everything).not.toContain(REFRESH);
  });

  it("merge și fără sessionStorage (numai cu cookie-ul) și fără cookie (numai cu sessionStorage)", async () => {
    const cookieOnly = open(back, { view: WITH_COOKIE });
    await cookieOnly.settle();
    expect(cookieOnly.visible()).toEqual(["ready"]);
    expect(JSON.parse(String(cookieOnly.fetched.mock.calls[0]?.[1]?.["body"]))).toEqual({ challenge: CHALLENGE, refreshToken: REFRESH });
    const storageOnly = open(back, { view: NO_COOKIE, ...kept });
    await storageOnly.settle();
    expect(storageOnly.visible()).toEqual(["ready"]);
    // Fără nicio copie a stării sau a cererii, nimic nu trece.
    expect(open(back, { view: NO_COOKIE }).fetched).not.toHaveBeenCalled();
    expect(open(back, { view: NO_COOKIE, challenge: CHALLENGE }).fetched).not.toHaveBeenCalled();
    expect(open(back, { view: { kind: "return", challenge: CHALLENGE, state: null, attempt: ATTEMPT } }).fetched).not.toHaveBeenCalled();
  });

  it("nu închide și nu schimbă sesiunea de site deja existentă în browser", async () => {
    const page = open(back, { view: WITH_COOKIE, ...kept });
    await page.settle();
    expect(page.window.localStorage.getItem(SITE_KEY)).toBe(SITE_SESSION);
    expect(page.window.localStorage.length).toBe(1);
    expect(page.fetched.mock.calls.map((call) => call[0])).toEqual(["/api/mobile-google-handoff"]);
    expect(HANDOFF_PAGE_SCRIPT).not.toMatch(/localStorage|document\.cookie|logout|signOut|refresh_token=|grant_type|supabase/);
  });

  it("arată contul și butonul, încearcă o singură dată să deschidă aplicația și arată codul după 2 secunde, fără apăsare", async () => {
    const page = open(back, { view: WITH_COOKIE, ...kept });
    await page.settle();
    const link = `${HANDOFF_APP_SCHEME}://google-return?code=${ANSWER.linkCode}&r=${CHALLENGE.slice(0, 16)}`;
    expect(page.visible()).toEqual(["ready"]);
    expect(page.el("email").textContent).toBe(ANSWER.email);
    expect(page.el("back").textContent).toBe("Înapoi în aplicație");
    expect(page.el("back").getAttribute("href")).toBe(link);
    expect(page.opened).toEqual([link]);
    expect(page.went).toHaveLength(0);
    expect(page.el("code").hidden).toBe(true);
    expect(page.timers.map((timer) => timer.ms).sort((a, b) => a - b)).toEqual([2000, 120_000]);
    page.timers.find((timer) => timer.ms === 2000)?.fn();
    expect(page.el("code").hidden).toBe(false);
    expect(page.el("short").textContent).toBe("ABCD-EFGH");
    expect(page.el("code").textContent).toContain("Aplicația nu s-a deschis? Întoarce-te în Habitoo și scrie acest cod.");
    // Apăsarea butonului nu pornește a doua deschidere automată: linkul rămâne al butonului.
    page.el("back").dispatchEvent(new page.window.MouseEvent("click", { bubbles: true, cancelable: true }));
    page.el("back").dispatchEvent(new page.window.MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(page.opened).toHaveLength(1);
    expect(page.steps()).toEqual(["return_session", "back_auto", "back_button"]);
  });

  it("pe Android, linkul are forma intent, cu schema și pachetul aplicației și aceeași adresă pentru aplicație", async () => {
    const page = open(back, { view: WITH_COOKIE, ...kept, agent: ANDROID });
    await page.settle();
    const link = page.el("back").getAttribute("href") ?? "";
    expect(link).toBe(`intent://google-return?code=${ANSWER.linkCode}&r=${CHALLENGE.slice(0, 16)}#Intent;scheme=${HANDOFF_APP_SCHEME};package=${HANDOFF_ANDROID_PACKAGE};end`);
    expect(page.opened).toEqual([link]);
    // Ce primește aplicația: schema din intent pusă în locul lui „intent”, fără partea de după #.
    const delivered = `${HANDOFF_APP_SCHEME}${(link.split("#")[0] ?? "").slice("intent".length)}`;
    expect(delivered).toBe(`${HANDOFF_APP_SCHEME}://google-return?code=${ANSWER.linkCode}&r=${CHALLENGE.slice(0, 16)}`);
  });

  it("după două minute codul dispare de pe pagină", async () => {
    const page = open(back, { view: WITH_COOKIE, ...kept });
    await page.settle();
    page.timers.find((timer) => timer.ms === 120_000)?.fn();
    expect(page.visible()).toEqual(["failed"]);
    expect(page.el("fail-text").textContent).toBe(HANDOFF_PAGE_TEXT.expired);
    expect(page.el("back").hasAttribute("href")).toBe(false);
    expect(page.el("short").textContent).toBe("");
    expect(page.el("restart").hidden).toBe(true);
  });

  it("stare greșită: nicio copie nepotrivită nu trece, nici când cealaltă se potrivește", () => {
    const other = `${ORIGIN}/intrare-aplicatie#access_token=${ACCESS}&refresh_token=${REFRESH}&state=${"6".repeat(32)}`;
    const wrong = open(other, { view: WITH_COOKIE, ...kept });
    expect(wrong.fetched).not.toHaveBeenCalled();
    expect(wrong.visible()).toEqual(["failed"]);
    expect(wrong.window.location.href).toBe(`${ORIGIN}/intrare-aplicatie`);
    expect(wrong.notes).toEqual([{ t: ATTEMPT, step: "return_error", code: "state_mismatch" }]);
    // Cookie-ul spune o stare, sessionStorage alta: răspunsul se potrivește numai cu una, deci nu trece.
    expect(open(back, { view: WITH_COOKIE, challenge: CHALLENGE, state: "6".repeat(32) }).fetched).not.toHaveBeenCalled();
    // Cererea din cookie diferă de cea din sessionStorage.
    expect(open(back, { view: WITH_COOKIE, challenge: "d".repeat(64), state: STATE }).fetched).not.toHaveBeenCalled();
    // Starea din sessionStorage se folosește o singură dată.
    const once = open(back, { view: NO_COOKIE, ...kept });
    expect(once.window.sessionStorage.getItem("habitoo.handoff.s")).toBeNull();
  });

  it("eroare de la Google: spune ce s-a întâmplat, lasă reîncercarea și scrie în jurnal numai codul erorii", async () => {
    const denied = open(`${ORIGIN}/intrare-aplicatie#error=access_denied&error_description=ana%40agentie-inventata.ro&state=${STATE}`, { view: WITH_COOKIE, ...kept });
    expect(denied.el("fail-text").textContent).toBe(HANDOFF_PAGE_TEXT.cancelled);
    expect(denied.el("restart").hidden).toBe(false);
    expect(denied.el("restart").getAttribute("href")).toBe("/intrare-aplicatie?again=1");
    expect(denied.notes).toEqual([{ t: ATTEMPT, step: "return_error", code: "access_denied" }]);
    const odd = open(`${ORIGIN}/intrare-aplicatie#error=ana%40agentie-inventata.ro&state=${STATE}`, { view: WITH_COOKIE, ...kept });
    expect(odd.el("fail-text").textContent).toBe(HANDOFF_PAGE_TEXT.failed);
    expect(odd.notes).toEqual([{ t: ATTEMPT, step: "return_error", code: "other" }]);
    const refused = open(back, { view: WITH_COOKIE, ...kept, status: 401 });
    await refused.settle();
    expect(refused.visible()).toEqual(["failed"]);
    expect(refused.el("fail-text").textContent).toBe(HANDOFF_PAGE_TEXT.failed);
    expect(refused.opened).toHaveLength(0);
    expect(refused.steps()).toEqual(["return_session", "return_error"]);
  });

  it("„Alege alt cont” este un link către o nouă plecare, cu aceeași cerere a telefonului ținută de server", async () => {
    const page = open(back, { view: WITH_COOKIE, ...kept });
    await page.settle();
    expect(page.el("other").tagName).toBe("A");
    expect(page.el("other").getAttribute("href")).toBe("/intrare-aplicatie?again=1");
  });
});

describe("pagina servită", () => {
  it("este de sine stătătoare: fără aplicația site-ului, cu scripturi numai cu nonce și fără memorare", () => {
    const html = handoffPageHtml("nonce123", START, ORIGIN);
    expect(html).not.toMatch(/<script[^>]+src=|<link/);
    expect(html.match(/<script nonce="nonce123">/g)).toHaveLength(1);
    const headers = handoffPageHeaders("nonce123");
    expect(headers["Cache-Control"]).toBe("no-store");
    expect(headers["Referrer-Policy"]).toBe("no-referrer");
    expect(headers["Content-Security-Policy"]).toContain("script-src 'nonce-nonce123'");
    expect(headers["Content-Security-Policy"]).toContain("default-src 'none'");
    // Jurnalul pașilor pleacă numai către același site.
    expect(headers["Content-Security-Policy"]).toContain("connect-src 'self'");
  });
});

describe("ruta paginii: cookie-ul și starea", () => {
  const get = async (url: string, cookie?: string) => {
    const { Route } = await import("@/routes/intrare-aplicatie");
    const handler = (Route.options.server as unknown as { handlers: { GET: (context: { request: Request }) => Promise<Response> } }).handlers.GET;
    const response = await handler({ request: new Request(url, cookie ? { headers: { Cookie: cookie } } : {}) });
    const html = await response.text();
    const cfg = JSON.parse(/<script type="application\/json" id="cfg">(.*?)<\/script>/s.exec(html)?.[1] ?? "{}") as Record<string, string | null>;
    const set = response.headers.get("Set-Cookie");
    return { response, html, cfg, set, pair: set ? (set.split(";")[0] ?? "") : "" };
  };

  it("la deschiderea din aplicație ține minte cererea și o stare nouă, într-un cookie numai al acestei căi", async () => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const first = await get(`${ORIGIN}/intrare-aplicatie?c=${CHALLENGE}`);
    expect(first.cfg["view"]).toBe("start");
    expect(first.cfg["state"]).toMatch(/^[0-9a-f]{32}$/);
    expect(first.set).toBe(`${HANDOFF_COOKIE}=v1.${CHALLENGE}.${first.cfg["state"]}; Path=/intrare-aplicatie; Max-Age=600; HttpOnly; Secure; SameSite=Lax`);
    expect(first.html).toContain(`href="/~oauth/initiate?prompt=select_account&amp;provider=google&amp;redirect_uri=${encodeURIComponent(`${ORIGIN}/intrare-aplicatie`)}&amp;state=${first.cfg["state"]}"`);
    const second = await get(`${ORIGIN}/intrare-aplicatie?c=${CHALLENGE}`);
    expect(second.cfg["state"]).not.toBe(first.cfg["state"]);
    expect(second.cfg["attempt"]).toBe(first.cfg["attempt"]);
    // Jurnalul: numai identificatorul scurt și pasul; nici cererea, nici starea.
    const lines = logged.mock.calls.map((call) => String(call[0]));
    expect(lines).toEqual([`[google-handoff] t=${first.cfg["attempt"]} step=page_loaded`, `[google-handoff] t=${first.cfg["attempt"]} step=page_loaded`]);
    expect(lines.join("\n")).not.toContain(CHALLENGE.slice(0, 16));
    logged.mockRestore();
  });

  it("la întoarcere dă paginii cererea și starea din cookie o singură dată", async () => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const start = await get(`${ORIGIN}/intrare-aplicatie?c=${CHALLENGE}`);
    const back = await get(`${ORIGIN}/intrare-aplicatie`, start.pair);
    expect(back.cfg).toMatchObject({ view: "return", c: CHALLENGE, state: start.cfg["state"], attempt: start.cfg["attempt"] });
    expect(readHandoffCookie(back.pair)).toEqual({ challenge: CHALLENGE, state: null });
    const again = await get(`${ORIGIN}/intrare-aplicatie`, back.pair);
    expect(again.cfg).toMatchObject({ view: "return", c: CHALLENGE, state: null });
    // „Alege alt cont”: aceeași cerere, stare nouă.
    const other = await get(`${ORIGIN}/intrare-aplicatie?again=1`, back.pair);
    expect(other.cfg).toMatchObject({ view: "start", c: CHALLENGE });
    expect(other.cfg["state"]).not.toBe(start.cfg["state"]);
    expect(logged.mock.calls.map((call) => String(call[0]).split("step=")[1])).toEqual(["page_loaded", "returned", "returned", "restart"]);
    logged.mockRestore();
  });

  it("fără cerere sau cu una fără forma ei nu ține minte nimic", async () => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const bare = await get(`${ORIGIN}/intrare-aplicatie`);
    expect(bare.set).toBeNull();
    expect(bare.cfg).toMatchObject({ view: "return", c: null, state: null, attempt: null });
    const odd = await get(`${ORIGIN}/intrare-aplicatie?c=ana%40agentie-inventata.ro`, `${HANDOFF_COOKIE}=v1.${CHALLENGE}.${STATE}`);
    expect(odd.set).toBeNull();
    expect(odd.cfg).toMatchObject({ view: "return", c: null, state: null });
    expect((await get(`${ORIGIN}/intrare-aplicatie?again=1`)).cfg["view"]).toBe("stale");
    expect((await get(`${ORIGIN}/intrare-aplicatie`, `${HANDOFF_COOKIE}=v1.${CHALLENGE}.altceva`)).cfg["c"]).toBeNull();
    expect(logged.mock.calls.map((call) => String(call[0]))).toEqual(["[google-handoff] t=-------- step=refused code=bad_request", "[google-handoff] t=-------- step=refused code=stale"]);
    logged.mockRestore();
  });
});

describe("GL4: aplicația 2.0 primește numai codul scris", () => {
  const CHALLENGE_T = "c".repeat(64);
  const STATE_T = "d".repeat(32);
  const ATTEMPT_T = "0a1b2c3d";
  const ANSWER_T = { linkCode: "A".repeat(43), shortCode: "ABCDEFGH", seconds: 120, email: "ana@agentie-inventata.ro" };
  const RETURN_T: HandoffPageView = { kind: "return", challenge: CHALLENGE_T, state: STATE_T, attempt: ATTEMPT_T, typed: true };
  const url = `https://crm.habitoo.ro/intrare-aplicatie#access_token=tok-inventat&refresh_token=ref-inventat&state=${STATE_T}`;

  it("numai versiunea 2.0 este trimisă pe drumul cu cod; 2.0.1 și restul păstrează linkul", async () => {
    const { handoffNeedsTypedCode, handoffPagePathFor } = await import("./mobile-google-handoff");
    for (const version of ["2.0", "2.0+1789278001", "2.0.0", "2.0.0+7"]) expect(handoffNeedsTypedCode(version)).toBe(true);
    for (const version of ["2.0.1", "2.0.1+1789278002", "2.0.3", "2.0.4", "2.0.4+1789278004", "2.1", "1.0.0", "3.0", "", null, undefined, "abc", "2.0.x"]) expect(handoffNeedsTypedCode(version)).toBe(false);
    expect(handoffPagePathFor("2.0+1789278001")).toBe("/intrare-aplicatie?t=1");
    expect(handoffPagePathFor("2.0.1+1789278002")).toBe("/intrare-aplicatie");
    expect(handoffPagePathFor(null)).toBe("/intrare-aplicatie");
  });

  it("pagina arată codul imediat, fără buton și fără să deschidă aplicația", async () => {
    const page = open(url, { view: RETURN_T, challenge: CHALLENGE_T, state: STATE_T, answer: ANSWER_T, agent: "Mozilla/5.0 (Linux; Android 15; SM-S931B) Chrome/131.0 Mobile" });
    await page.settle();
    expect(page.visible()).toEqual(["ready"]);
    expect(page.opened).toEqual([]);
    expect(page.el("back").hidden).toBe(true);
    expect(page.el("back").getAttribute("href")).toBeNull();
    expect(page.el("code").hidden).toBe(false);
    expect(page.el("short").textContent).toBe("ABCD-EFGH");
    expect(page.el("code-hint").textContent).toBe(HANDOFF_PAGE_TEXT.codeOnly);
    expect(page.steps()).toEqual(["return_session", "code_only"]);
    // Codul lung, al linkului, nu apare nicăieri în pagină.
    expect(page.window.document.body.innerHTML).not.toContain(ANSWER_T.linkCode);
    page.timers.find((timer) => timer.ms === 120_000)?.fn();
    expect(page.visible()).toEqual(["failed"]);
    expect(page.el("short").textContent).toBe("");
  });

  it("fără cookie la întoarcere, semnul rămas în `sessionStorage` ține același drum", async () => {
    const page = open(url, { challenge: CHALLENGE_T, state: STATE_T, answer: ANSWER_T });
    page.window.sessionStorage.setItem("habitoo.handoff.t", "1");
    await page.settle();
    expect(page.opened).toEqual([]);
    expect(page.el("back").hidden).toBe(true);
    expect(page.el("short").textContent).toBe("ABCD-EFGH");
  });

  it("serverul ține semnul în cookie de la deschidere până la întoarcere, cu aceeași verificare a stării", async () => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const { Route } = await import("@/routes/intrare-aplicatie");
    const handler = (Route.options as unknown as { server: { handlers: { GET: (ctx: { request: Request }) => Promise<Response> } } }).server.handlers.GET;
    const get = async (address: string, cookie?: string) => {
      const response = await handler({ request: new Request(address, cookie ? { headers: { Cookie: cookie } } : undefined) });
      const html = await response.text();
      const cfg = JSON.parse(/<script type="application\/json" id="cfg">(.*?)<\/script>/s.exec(html)?.[1] ?? "{}") as Record<string, unknown>;
      return { cfg, pair: (response.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "" };
    };
    const start = await get(`https://crm.habitoo.ro/intrare-aplicatie?t=1&c=${CHALLENGE_T}`);
    expect(start.cfg).toMatchObject({ view: "start", typed: true });
    expect(start.pair).toBe(`${HANDOFF_COOKIE}=v1t.${CHALLENGE_T}.${String(start.cfg["state"])}`);
    const back = await get("https://crm.habitoo.ro/intrare-aplicatie", start.pair);
    expect(back.cfg).toMatchObject({ view: "return", typed: true, c: CHALLENGE_T, state: start.cfg["state"] });
    expect(readHandoffCookie(back.pair)).toEqual({ challenge: CHALLENGE_T, state: null, typed: true });
    // „Alege alt cont” păstrează drumul; o deschidere fără semn (2.0.1) nu îl are.
    expect((await get("https://crm.habitoo.ro/intrare-aplicatie?again=1", back.pair)).cfg).toMatchObject({ view: "start", typed: true });
    const plain = await get(`https://crm.habitoo.ro/intrare-aplicatie?c=${CHALLENGE_T}`, back.pair);
    expect(plain.cfg).toMatchObject({ view: "start", typed: false });
    expect(plain.pair).toBe(`${HANDOFF_COOKIE}=v1.${CHALLENGE_T}.${String(plain.cfg["state"])}`);
    logged.mockRestore();
  });

  it("`getMobileLinks` dă aplicației 2.0 adresa cu semn și celorlalte adresa de până acum", async () => {
    const { Route } = await import("@/routes/api/public/mobile/links");
    const handler = (Route.options as unknown as { server: { handlers: { GET: (ctx: { request: Request }) => Promise<Response> } } }).server.handlers.GET;
    const ask = async (version?: string) => {
      const response = await handler({ request: new Request("https://crm.habitoo.ro/api/public/mobile/links", version ? { headers: { "App-Version": version } } : undefined) });
      return ((await response.json()) as { googleSignInUrl: string }).googleSignInUrl;
    };
    expect(await ask("2.0+1789278001")).toBe("https://crm.habitoo.ro/intrare-aplicatie?t=1");
    expect(await ask("2.0.1+1789278002")).toBe("https://crm.habitoo.ro/intrare-aplicatie");
    expect(await ask()).toBe("https://crm.habitoo.ro/intrare-aplicatie");
  });
});
