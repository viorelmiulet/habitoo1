/**
 * Pagina Habitoo deschisă de aplicația de telefon pentru „Continuă cu Google”. Este o pagină de sine
 * stătătoare, fără aplicația site-ului: nu citește și nu scrie sesiunea site-ului din acest browser, deci
 * o sesiune Habitoo deja existentă rămâne neatinsă și nefolosită. Sesiunea primită de la Google trăiește
 * numai în memoria paginii, până este predată serverului; în adresă nu rămâne niciun token.
 *
 * GL3: plecarea la Google este și un link obișnuit (merge fără JavaScript și cu o apăsare), iar cererea
 * telefonului și starea sunt ținute de server într-un cookie al acestei căi, nu numai în `sessionStorage`.
 */
import {
  HANDOFF_ANDROID_PACKAGE,
  HANDOFF_APP_ROUTE,
  HANDOFF_APP_SCHEME,
  HANDOFF_DEPOSIT_PATH,
  HANDOFF_ERROR_CODES,
  HANDOFF_PAGE_PATH,
  HANDOFF_STEP_PATH,
} from "./mobile-google-handoff";

export const HANDOFF_PAGE_TEXT = {
  starting: "Se deschide Google…",
  blocked: "Google nu s-a deschis singur. Apasă butonul.",
  go: "Continuă la Google",
  finishing: "Se termină intrarea…",
  account: "Ai ales contul",
  back: "Înapoi în aplicație",
  codeHint: "Aplicația nu s-a deschis? Întoarce-te în Habitoo și scrie acest cod.",
  codeOnly: "Închide această pagină, întoarce-te în Habitoo și scrie acest cod pe ecranul de intrare.",
  otherAccount: "Alege alt cont",
  restart: "Încearcă din nou",
  notFromApp: "Deschide această pagină din aplicația Habitoo, apăsând „Continuă cu Google”.",
  stale: "Cererea a expirat. Întoarce-te în Habitoo și apasă din nou „Continuă cu Google”.",
  cancelled: "Nu ai ales niciun cont Google.",
  failed: "Intrarea cu Google nu a reușit. Încearcă din nou.",
  expired: "Codul a expirat. Întoarce-te în Habitoo și apasă din nou „Continuă cu Google”.",
} as const;

/** După cât timp pagina încă vizibilă spune că Google nu s-a deschis și după cât apare codul scurt. */
export const HANDOFF_PAGE_WAIT_MS = 2000;

/**
 * Ce știe serverul când servește pagina:
 * - `start`: aplicația a deschis-o (sau s-a cerut altă alegere de cont); are cererea, starea și identificatorul de jurnal;
 * - `return`: întoarcerea de la Google; cererea și starea vin din cookie (pot lipsi: atunci rămâne `sessionStorage`);
 * - `stale`: s-a cerut o nouă încercare fără nicio cerere ținută minte.
 * `typed` (GL4): aplicația care a deschis pagina primește numai codul scris, fără linkul „Înapoi în aplicație”.
 */
export type HandoffPageView =
  | { kind: "start"; challenge: string; state: string; attempt: string; typed?: true }
  | { kind: "return"; challenge: string | null; state: string | null; attempt: string | null; typed?: true }
  | { kind: "stale" };

/** Adresa de plecare la Google: aceeași pentru plecarea automată și pentru buton. */
export function handoffGoogleUrl(origin: string, state: string): string {
  const params = new URLSearchParams({ prompt: "select_account", provider: "google", redirect_uri: `${origin}${HANDOFF_PAGE_PATH}`, state });
  return `/~oauth/initiate?${params.toString()}`;
}

/** Scriptul paginii: fără biblioteci, fără stocare de sesiune. Citește setările din elementul `cfg`. */
export const HANDOFF_PAGE_SCRIPT = `(function () {
  var cfg = JSON.parse(document.getElementById("cfg").textContent);
  var T = cfg.text;
  // Testele înlocuiesc navigarea; în pagină este cea a browserului.
  var go = window.__habitooGo || function (url) { window.location.replace(url); };
  var openApp = window.__habitooOpen || function (url) { window.location.href = url; };
  var KEY_C = "habitoo.handoff.c";
  var KEY_S = "habitoo.handoff.s";
  var KEY_T = "habitoo.handoff.t";
  var el = function (id) { return document.getElementById(id); };
  var store = null;
  try { store = window.sessionStorage; } catch (e) { store = null; }
  var get = function (k) { try { return store ? store.getItem(k) : null; } catch (e) { return null; } };
  var set = function (k, v) { try { if (store) store.setItem(k, v); } catch (e) {} };
  var del = function (k) { try { if (store) store.removeItem(k); } catch (e) {} };
  var timers = [];
  var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
  var stopTimers = function () { timers.forEach(clearTimeout); timers = []; };
  var show = function (id) {
    ["starting", "working", "ready", "failed"].forEach(function (v) { el(v).hidden = v !== id; });
  };
  // Jurnal: numai identificatorul încercării, pasul și un cod din lista fixă. Nimic din sesiune sau din adresă.
  var said = {};
  var note = function (step, code) {
    if (!cfg.attempt || said[step]) return;
    said[step] = true;
    var body = JSON.stringify(code ? { t: cfg.attempt, step: step, code: code } : { t: cfg.attempt, step: step });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(cfg.step, body)) return;
    } catch (e) {}
    try {
      window.fetch(cfg.step, { method: "POST", credentials: "omit", cache: "no-store", keepalive: true, headers: { "Content-Type": "text/plain" }, body: body }).catch(function () {});
    } catch (e) {}
  };
  var fail = function (text, canRestart, code) {
    stopTimers();
    el("back").removeAttribute("href");
    el("short").textContent = "";
    el("fail-text").textContent = text;
    el("restart").hidden = !canRestart;
    show("failed");
    if (code) note("return_error", code);
  };

  // Întâi de toate: ce a venit în adresă iese din adresă și din istoric.
  var fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  try { window.history.replaceState(null, "", window.location.pathname); } catch (e) {}

  if (cfg.view === "stale") return;

  if (cfg.view === "start") {
    // A doua copie, pe lângă cookie-ul serverului: ajută când cookie-ul nu se întoarce.
    set(KEY_C, cfg.c);
    set(KEY_S, cfg.state);
    if (cfg.typed) set(KEY_T, "1"); else del(KEY_T);
    var blocked = function () {
      if (el("start-text").textContent === T.blocked) return;
      el("start-text").textContent = T.blocked;
      note("still_visible");
    };
    el("go").addEventListener("click", function () { note("button"); });
    // Revenirea pe pagină (Înapoi din Google, fereastra readusă în față): Google nu s-a deschis sau a fost părăsit.
    window.addEventListener("pageshow", function (event) { if (event.persisted) blocked(); });
    var hidden = false;
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") hidden = true;
      else if (hidden) blocked();
    });
    later(function () { if (document.visibilityState !== "hidden") blocked(); }, cfg.wait);
    note("auto_tried");
    go(el("go").getAttribute("href"));
    return;
  }

  var ready = function (answer, challenge) {
    var tail = encodeURIComponent(answer.linkCode) + "&r=" + challenge.slice(0, 16);
    // Pe Android, linkul în forma intent: browserul îl dă numai aplicației Habitoo, care primește aceeași adresă.
    var link = /Android/i.test(navigator.userAgent || "") ? cfg.intent[0] + tail + cfg.intent[1] : cfg.link + tail;
    el("email").textContent = answer.email || "";
    el("account").hidden = !answer.email;
    if (cfg.typed || get(KEY_T) === "1") {
      // Aplicația 2.0 rămâne pe un ecran de așteptare când o deschide linkul: primește numai codul, de scris de mână.
      el("back").hidden = true;
      el("back").removeAttribute("href");
      el("code-hint").textContent = T.codeOnly;
      el("short").textContent = answer.shortCode.slice(0, 4) + "-" + answer.shortCode.slice(4);
      el("code").hidden = false;
      show("ready");
      later(function () { fail(T.expired, false); }, Math.max(1, Number(answer.seconds) || 120) * 1000);
      note("code_only");
      return;
    }
    el("back").setAttribute("href", link);
    el("back").addEventListener("click", function () { note("back_button"); });
    el("code").hidden = true;
    el("short").textContent = "";
    show("ready");
    // Codul scurt apare singur, fără să aștepte o apăsare.
    later(function () {
      el("short").textContent = answer.shortCode.slice(0, 4) + "-" + answer.shortCode.slice(4);
      el("code").hidden = false;
    }, cfg.wait);
    later(function () { fail(T.expired, false); }, Math.max(1, Number(answer.seconds) || 120) * 1000);
    // O singură încercare de a deschide aplicația fără apăsare; dacă browserul o oprește, rămân butonul și codul.
    note("back_auto");
    try { openApp(link); } catch (e) {}
  };

  var deposit = function (challenge, accessToken, refreshToken) {
    show("working");
    window.fetch(cfg.deposit, {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
      body: JSON.stringify({ challenge: challenge, refreshToken: refreshToken }),
    }).then(function (response) {
      if (!response.ok) throw new Error("refused");
      return response.json();
    }).then(function (answer) {
      if (!answer || typeof answer.linkCode !== "string" || typeof answer.shortCode !== "string") throw new Error("refused");
      ready(answer, challenge);
    }).catch(function () { fail(T.failed, true, "deposit_failed"); });
  };

  // Cererea telefonului: din cookie (prin server) și din sessionStorage. Dacă există amândouă, trebuie să fie aceeași.
  var kept = get(KEY_C);
  var challenge = cfg.c || kept;
  if (!challenge || !/^[0-9a-f]{64}$/.test(challenge) || (cfg.c && kept && cfg.c !== kept)) return fail(T.notFromApp, false, "no_request");
  if (!cfg.attempt) cfg.attempt = null;
  if (fragment.get("access_token") || fragment.get("error")) {
    // Starea: fiecare copie păstrată trebuie să se potrivească; fără nicio copie, nimic nu trece.
    var expected = [cfg.state, get(KEY_S)].filter(function (v) { return !!v; });
    del(KEY_S);
    var answerState = fragment.get("state");
    if (!expected.length || expected.some(function (v) { return v !== answerState; })) return fail(T.failed, true, "state_mismatch");
    var problem = fragment.get("error");
    if (problem) return fail(problem === "access_denied" ? T.cancelled : T.failed, true, cfg.codes.indexOf(problem) >= 0 ? problem : "other");
    var access = fragment.get("access_token");
    var refresh = fragment.get("refresh_token");
    fragment = null;
    if (!access || !refresh) return fail(T.failed, true, "no_tokens");
    note("return_session");
    return deposit(challenge, access, refresh);
  }
  return fail(T.failed, true, "no_tokens");
})();`;

const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;min-height:100svh;display:flex;align-items:center;justify-content:center;padding:24px;background:#0E1E2B;color:#0E1E2B;font-family:Onest,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
main{width:100%;max-width:420px;background:#fff;border-radius:20px;padding:28px 24px}
.brand{font-size:13px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:#8A6324;margin:0 0 20px}
h1{font-size:22px;line-height:28px;margin:0 0 16px}
p{font-size:16px;line-height:24px;margin:0 0 16px;color:#3B4A57}
.email{font-weight:600;color:#0E1E2B;overflow-wrap:anywhere}
.btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:56px;border:0;border-radius:14px;background:#0E1E2B;color:#fff;font:inherit;font-size:18px;font-weight:600;text-decoration:none;text-align:center;cursor:pointer;padding:12px 16px}
.btn:active{opacity:.85}
.quiet{display:flex;align-items:center;justify-content:center;width:100%;min-height:44px;margin-top:8px;border:0;background:none;color:#8A6324;font:inherit;font-size:15px;font-weight:600;text-decoration:none;cursor:pointer}
.code{margin-top:20px;padding:16px;border-radius:14px;background:#F6EEDF}
.code p{margin:0 0 8px;font-size:15px;line-height:22px;color:#0E1E2B}
.short{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:32px;line-height:40px;font-weight:600;letter-spacing:.08em;text-align:center;color:#0E1E2B;user-select:all}
[hidden]{display:none!important}
`;

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const AGAIN = `${HANDOFF_PAGE_PATH}?again=1`;

/** Setările citite de script. */
export function handoffPageConfig(view: HandoffPageView = { kind: "return", challenge: null, state: null, attempt: null }) {
  return {
    view: view.kind,
    c: view.kind === "stale" ? null : view.challenge,
    state: view.kind === "stale" ? null : view.state,
    attempt: view.kind === "stale" ? null : view.attempt,
    typed: view.kind !== "stale" && view.typed === true,
    wait: HANDOFF_PAGE_WAIT_MS,
    path: HANDOFF_PAGE_PATH,
    deposit: HANDOFF_DEPOSIT_PATH,
    step: HANDOFF_STEP_PATH,
    link: `${HANDOFF_APP_SCHEME}://${HANDOFF_APP_ROUTE}?code=`,
    intent: [`intent://${HANDOFF_APP_ROUTE}?code=`, `#Intent;scheme=${HANDOFF_APP_SCHEME};package=${HANDOFF_ANDROID_PACKAGE};end`],
    codes: HANDOFF_ERROR_CODES,
    text: HANDOFF_PAGE_TEXT,
  };
}

/** `origin` este adresa site-ului care servește pagina; intră numai în adresa de întoarcere dată lui Google. */
export function handoffPageBody(view: HandoffPageView = { kind: "return", challenge: null, state: null, attempt: null }, origin = ""): string {
  const t = HANDOFF_PAGE_TEXT;
  const start = view.kind === "start";
  // Butonul este un link obișnuit: merge cu o apăsare și fără JavaScript.
  const goLink = start ? `<a class="btn" id="go" href="${esc(handoffGoogleUrl(origin, view.state))}">${esc(t.go)}</a>` : "";
  return `<main>
<p class="brand">Habitoo CRM</p>
<section id="starting"${start ? "" : " hidden"}><h1 id="start-text" aria-live="polite">${esc(t.starting)}</h1>${goLink}</section>
<section id="working"${view.kind === "return" ? "" : " hidden"}><h1>${esc(t.finishing)}</h1></section>
<section id="ready" hidden>
<div id="account"><h1>${esc(t.account)}</h1><p class="email" id="email"></p></div>
<a class="btn" id="back" rel="noreferrer">${esc(t.back)}</a>
<div class="code" id="code" hidden aria-live="polite"><p id="code-hint">${esc(t.codeHint)}</p><div class="short" id="short"></div></div>
<a class="quiet" id="other" href="${AGAIN}">${esc(t.otherAccount)}</a>
</section>
<section id="failed"${view.kind === "stale" ? "" : " hidden"} aria-live="polite"><h1>Habitoo</h1><p id="fail-text">${view.kind === "stale" ? esc(t.stale) : ""}</p><a class="btn" id="restart" href="${AGAIN}"${view.kind === "stale" ? " hidden" : ""}>${esc(t.restart)}</a></section>
</main>`;
}

export function handoffPageHtml(nonce: string, view: HandoffPageView = { kind: "return", challenge: null, state: null, attempt: null }, origin = ""): string {
  const cfg = JSON.stringify(handoffPageConfig(view)).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>Intrare în aplicația Habitoo</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
${handoffPageBody(view, origin)}
<script type="application/json" id="cfg">${cfg}</script>
<script nonce="${nonce}">${HANDOFF_PAGE_SCRIPT}</script>
</body>
</html>`;
}

export function handoffPageHeaders(nonce: string): Record<string, string> {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  };
}
