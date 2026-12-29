/**
 * Pagina Habitoo deschisă de aplicația de telefon pentru „Continuă cu Google”. Este o pagină de sine
 * stătătoare, fără aplicația site-ului: nu citește și nu scrie sesiunea site-ului din acest browser, deci
 * o sesiune Habitoo deja existentă rămâne neatinsă și nefolosită. Sesiunea primită de la Google trăiește
 * numai în memoria paginii, până este predată serverului; în adresă nu rămâne niciun token.
 */
import { HANDOFF_APP_ROUTE, HANDOFF_APP_SCHEME, HANDOFF_DEPOSIT_PATH, HANDOFF_PAGE_PATH } from "./mobile-google-handoff";

export const HANDOFF_PAGE_TEXT = {
  starting: "Se deschide Google…",
  account: "Ai ales contul",
  back: "Înapoi în aplicație",
  codeHint: "Aplicația nu s-a deschis? Întoarce-te în Habitoo și scrie acest cod.",
  otherAccount: "Alege alt cont",
  restart: "Încearcă din nou",
  notFromApp: "Deschide această pagină din aplicația Habitoo, apăsând „Continuă cu Google”.",
  cancelled: "Nu ai ales niciun cont Google.",
  failed: "Intrarea cu Google nu a reușit. Încearcă din nou.",
  expired: "Codul a expirat. Întoarce-te în Habitoo și apasă din nou „Continuă cu Google”.",
} as const;

/** Scriptul paginii: fără biblioteci, fără stocare de sesiune. Citește setările din elementul `cfg`. */
export const HANDOFF_PAGE_SCRIPT = `(function () {
  var cfg = JSON.parse(document.getElementById("cfg").textContent);
  var T = cfg.text;
  // Testele înlocuiesc navigarea; în pagină este cea a browserului.
  var go = window.__habitooGo || function (url) { window.location.replace(url); };
  var KEY_C = "habitoo.handoff.c";
  var KEY_S = "habitoo.handoff.s";
  var el = function (id) { return document.getElementById(id); };
  var store = null;
  try { store = window.sessionStorage; } catch (e) { store = null; }
  var get = function (k) { try { return store ? store.getItem(k) : null; } catch (e) { return null; } };
  var set = function (k, v) { try { if (store) store.setItem(k, v); return !!store; } catch (e) { return false; } };
  var del = function (k) { try { if (store) store.removeItem(k); } catch (e) {} };
  var timers = [];
  var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
  var stopTimers = function () { timers.forEach(clearTimeout); timers = []; };
  var show = function (id) {
    ["starting", "ready", "failed"].forEach(function (v) { el(v).hidden = v !== id; });
  };
  var fail = function (text, canRestart) {
    stopTimers();
    el("back").removeAttribute("href");
    el("short").textContent = "";
    el("fail-text").textContent = text;
    el("restart").hidden = !canRestart;
    show("failed");
  };

  // Întâi de toate: ce a venit în adresă iese din adresă și din istoric.
  var fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  var query = new URLSearchParams(window.location.search);
  try { window.history.replaceState(null, "", window.location.pathname); } catch (e) {}

  var start = function () {
    stopTimers();
    show("starting");
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    var state = Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    if (!set(KEY_S, state)) return fail(T.failed, false);
    var params = new URLSearchParams({ prompt: "select_account", provider: "google", redirect_uri: window.location.origin + cfg.path, state: state });
    go(cfg.initiate + "?" + params.toString());
  };
  el("restart").addEventListener("click", start);
  el("other").addEventListener("click", start);

  var ready = function (answer, challenge) {
    el("email").textContent = answer.email || "";
    el("account").hidden = !answer.email;
    el("back").setAttribute("href", cfg.link + encodeURIComponent(answer.linkCode) + "&r=" + challenge.slice(0, 16));
    el("code").hidden = true;
    el("short").textContent = "";
    show("ready");
    el("back").onclick = function () {
      later(function () {
        el("short").textContent = answer.shortCode.slice(0, 4) + "-" + answer.shortCode.slice(4);
        el("code").hidden = false;
      }, 3000);
    };
    later(function () { fail(T.expired, false); }, Math.max(1, Number(answer.seconds) || 120) * 1000);
  };

  var deposit = function (challenge, accessToken, refreshToken) {
    show("starting");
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
    }).catch(function () { fail(T.failed, true); });
  };

  var challenge = query.get("c");
  if (challenge !== null) {
    if (!/^[0-9a-f]{64}$/.test(challenge) || !set(KEY_C, challenge)) return fail(T.notFromApp, false);
    return start();
  }
  challenge = get(KEY_C);
  if (!challenge) return fail(T.notFromApp, false);
  if (fragment.get("access_token") || fragment.get("error")) {
    var expected = get(KEY_S);
    del(KEY_S);
    if (!expected || fragment.get("state") !== expected) return fail(T.failed, true);
    if (fragment.get("error")) return fail(fragment.get("error") === "access_denied" ? T.cancelled : T.failed, true);
    var access = fragment.get("access_token");
    var refresh = fragment.get("refresh_token");
    fragment = null;
    if (!access || !refresh) return fail(T.failed, true);
    return deposit(challenge, access, refresh);
  }
  return fail(T.failed, true);
})();`;

const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;min-height:100svh;display:flex;align-items:center;justify-content:center;padding:24px;background:#0E1E2B;color:#0E1E2B;font-family:Manrope,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
main{width:100%;max-width:420px;background:#fff;border-radius:20px;padding:28px 24px}
.brand{font-size:13px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#8A6324;margin:0 0 20px}
h1{font-size:22px;line-height:28px;margin:0 0 8px}
p{font-size:16px;line-height:24px;margin:0 0 16px;color:#3B4A57}
.email{font-weight:700;color:#0E1E2B;overflow-wrap:anywhere}
.btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:56px;border:0;border-radius:14px;background:#0E1E2B;color:#fff;font:inherit;font-size:18px;font-weight:700;text-decoration:none;cursor:pointer;padding:12px 16px}
.btn:active{opacity:.85}
.quiet{display:block;width:100%;min-height:44px;margin-top:8px;border:0;background:none;color:#8A6324;font:inherit;font-size:15px;font-weight:600;cursor:pointer}
.code{margin-top:20px;padding:16px;border-radius:14px;background:#F6EEDF}
.code p{margin:0 0 8px;font-size:15px;line-height:22px;color:#0E1E2B}
.short{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:32px;line-height:40px;font-weight:700;letter-spacing:.08em;text-align:center;color:#0E1E2B;user-select:all}
[hidden]{display:none!important}
`;

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Setările citite de script. */
export function handoffPageConfig() {
  return {
    path: HANDOFF_PAGE_PATH,
    deposit: HANDOFF_DEPOSIT_PATH,
    initiate: "/~oauth/initiate",
    link: `${HANDOFF_APP_SCHEME}://${HANDOFF_APP_ROUTE}?code=`,
    text: HANDOFF_PAGE_TEXT,
  };
}

export function handoffPageBody(): string {
  const t = HANDOFF_PAGE_TEXT;
  return `<main>
<p class="brand">Habitoo CRM</p>
<section id="starting"><h1>${esc(t.starting)}</h1></section>
<section id="ready" hidden>
<div id="account"><h1>${esc(t.account)}</h1><p class="email" id="email"></p></div>
<a class="btn" id="back" rel="noreferrer">${esc(t.back)}</a>
<div class="code" id="code" hidden aria-live="polite"><p>${esc(t.codeHint)}</p><div class="short" id="short"></div></div>
<button class="quiet" id="other" type="button">${esc(t.otherAccount)}</button>
</section>
<section id="failed" hidden aria-live="polite"><h1>Habitoo</h1><p id="fail-text"></p><button class="btn" id="restart" type="button">${esc(t.restart)}</button></section>
</main>`;
}

export function handoffPageHtml(nonce: string): string {
  const cfg = JSON.stringify(handoffPageConfig()).replace(/</g, "\\u003c");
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
${handoffPageBody()}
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
