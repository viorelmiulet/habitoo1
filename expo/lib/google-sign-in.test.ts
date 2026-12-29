import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  createGoogleSignIn,
  GOOGLE_CANCELLED,
  GOOGLE_FAILED,
  GOOGLE_NO_AGENCY,
  GOOGLE_OFFLINE,
  GOOGLE_ON_IPHONE,
  googleButtonShown,
  googleProblem,
  type GoogleDeps,
} from "./google-sign-in";

const root = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

function cancelled(): Error {
  return Object.assign(new Error("Sign-in was cancelled."), { name: "NativeSignInError", code: "cancelled" });
}
function apiError(status: number, error: string): Error {
  return Object.assign(new Error(`Request failed with status ${status}`), { name: "ApiError", status, body: { error } });
}

/** Made-up collaborators that record what the flow did, in order. */
function setup(over: Partial<GoogleDeps> = {}) {
  const log: string[] = [];
  const deps: GoogleDeps = {
    reach: async () => void log.push("reach"),
    open: async () => {
      log.push("open");
      return { error: null };
    },
    check: async () => {
      log.push("check");
      return { allowed: true, message: null };
    },
    leave: async () => void log.push("leave"),
    hold: (on) => void log.push(on ? "hold" : "release"),
    ...over,
  };
  return { log, flow: createGoogleSignIn(deps) };
}

describe("butonul Google", () => {
  test("apare pe Android și în Quick view, nu pe iPhone, printr-un singur comutator", () => {
    expect(GOOGLE_ON_IPHONE).toBe(false);
    expect(googleButtonShown("android")).toBe(true);
    expect(googleButtonShown("web")).toBe(true);
    expect(googleButtonShown("ios")).toBe(false);
    expect(googleButtonShown("ios", true)).toBe(true);
    const screen = read("app/sign-in.tsx");
    expect(screen).toContain("googleButtonShown(Platform.OS)");
    expect(screen.match(/Platform\.OS === "ios"/g)?.length ?? 0).toBe(1); // only the keyboard behaviour
  });
});

describe("intrarea cu Google", () => {
  test("contul bun intră, iar aplicația e ținută pe ecranul de intrare până la verificare", async () => {
    const { log, flow } = setup();
    expect(await flow.run()).toEqual({ entered: true, message: null });
    expect(log).toEqual(["reach", "hold", "open", "check", "release"]);
  });

  test("contul fără agenție nu intră, sesiunea telefonului se închide și poate alege alt cont", async () => {
    const { log, flow } = setup({ check: async () => ({ allowed: false, message: GOOGLE_NO_AGENCY }) });
    expect(await flow.run()).toEqual({
      entered: false,
      message: "Acest cont Google nu are o agenție în Habitoo. Creează agenția pe www.habitoo.ro sau cere o invitație administratorului.",
      otherAccount: true,
    });
    expect(log).toEqual(["reach", "hold", "open", "leave", "release"]);
    // The button works again at once.
    expect((await flow.run()).entered).toBe(false);
  });

  test("contul dezactivat și agenția suspendată arată propoziția CRM-ului", async () => {
    for (const message of ["Contul este dezactivat.", "Contul agenției tale este suspendat. Contactează administratorul platformei."]) {
      const { log, flow } = setup({ check: async () => ({ allowed: false, message }) });
      expect((await flow.run()).message).toBe(message);
      expect(log).toContain("leave");
      expect(log.at(-1)).toBe("release");
    }
  });

  test("renunțarea: fereastra închisă lasă ecranul folosibil, fără verificare și fără ieșire", async () => {
    const { log, flow } = setup({ open: async () => ({ error: cancelled() }) });
    expect(await flow.run()).toEqual({ entered: false, message: GOOGLE_CANCELLED });
    expect(log).toEqual(["reach", "hold", "release"]);
    expect((await setup().flow.run()).entered).toBe(true);
  });

  test("fără internet nu se deschide nicio fereastră", async () => {
    const { log, flow } = setup({
      reach: async () => {
        throw new TypeError("Network request failed");
      },
    });
    expect(await flow.run()).toEqual({ entered: false, message: GOOGLE_OFFLINE });
    expect(log).toEqual([]);
  });

  test("internetul pierdut în timpul verificării: nu intră și sesiunea se închide", async () => {
    const { log, flow } = setup({
      check: async () => {
        throw new TypeError("Network request failed");
      },
    });
    expect(await flow.run()).toEqual({ entered: false, message: GOOGLE_OFFLINE });
    expect(log).toEqual(["reach", "hold", "open", "leave", "release"]);
  });

  test("eroarea Google și un CRM care nu răspunde au un mesaj scurt, niciodată textul tehnic", async () => {
    const google = Object.assign(new Error("access_denied: provider said no at https://accounts.example"), { name: "NativeSignInError", code: "authorization_failed" });
    expect(await setup({ open: async () => ({ error: google }) }).flow.run()).toEqual({ entered: false, message: GOOGLE_FAILED });
    expect(await setup({ open: async () => Promise.reject(new Error("boom")) }).flow.run()).toEqual({ entered: false, message: GOOGLE_FAILED });
    const old = setup({ check: async () => Promise.reject(apiError(404, "Not found")) });
    expect(await old.flow.run()).toEqual({ entered: false, message: GOOGLE_FAILED });
    expect(old.log).toContain("leave");
    const refused = setup({ check: async () => Promise.reject(apiError(403, "Contul este dezactivat.")) });
    expect((await refused.flow.run()).message).toBe("Contul este dezactivat.");
    expect(googleProblem(Object.assign(new Error("fetch failed"), { name: "AuthRetryableFetchError" }))).toBe(GOOGLE_OFFLINE);
    expect(googleProblem("ceva")).toBe(GOOGLE_FAILED);
  });

  test("două apăsări la rând deschid o singură fereastră", async () => {
    let finish: (value: { error: unknown }) => void = () => undefined;
    const { log, flow } = setup({
      open: () => {
        log.push("open");
        return new Promise((resolve) => (finish = resolve));
      },
    });
    const first = flow.run();
    const second = flow.run();
    expect(second).toBe(first);
    await Promise.resolve();
    await Promise.resolve();
    finish({ error: null });
    expect(await first).toEqual({ entered: true, message: null });
    expect(log.filter((step) => step === "open")).toHaveLength(1);
    // After it ends, a new press starts a new attempt.
    void flow.run();
    await Promise.resolve();
    await Promise.resolve();
    expect(log.filter((step) => step === "open")).toHaveLength(2);
  });

  test("plecarea paginii spre Google în Quick view nu lasă niciun mesaj", async () => {
    const { log, flow } = setup({ open: async () => ({ error: null, redirected: true }) });
    expect(await flow.run()).toEqual({ entered: false, message: null });
    expect(log).not.toContain("check");
  });
});

describe("niciun token în adrese, în jurnale sau pe ecran", () => {
  const mine = ["lib/google-sign-in.ts", "lib/google-handoff.ts", "lib/sign-in-gate.ts", "components/app/GoogleButton.tsx", "app/sign-in.tsx", "app/google-return.tsx"];
  // Singurul fișier care deschide fereastra și pune sesiunea pe telefon.
  const wiring = "lib/google-sign-in-phone.ts";

  test("codul aplicației nu atinge tokenurile, nu scrie în jurnal și nu arată textul unei erori", () => {
    for (const path of mine) {
      const code = read(path);
      expect(code).not.toMatch(/access_token|refresh_token|session\.url|console\./);
      expect(code).not.toMatch(/error\.message(?!\.toLowerCase)/);
    }
    const phone = read(wiring);
    expect(phone).not.toMatch(/console\.|error\.message|session\.url/);
    // Sesiunea ajunge într-un singur loc: clientul de conturi al telefonului.
    expect(phone.match(/access_token|refresh_token/g)).toEqual(["access_token", "refresh_token"]);
    expect(phone).toContain("supabase.auth.setSession({ access_token: session.accessToken, refresh_token: session.refreshToken })");
  });

  test("fereastra e cea a browserului sistemului și deschide numai pagina Habitoo dată de CRM", () => {
    for (const path of mine) expect(read(path)).not.toMatch(/openAuthSessionAsync|openBrowserAsync|WebView|signInWithIdToken|~oauth/);
    const phone = read(wiring);
    expect(phone.match(/openAuthSessionAsync/g)).toHaveLength(1);
    expect(phone).not.toMatch(/WebView|signInWithIdToken|~oauth|https?:\/\//);
    expect(phone).toContain("(await getMobileLinks()).googleSignInUrl");
    // Quick view rulează în browser și păstrează intrarea site-ului.
    expect(phone).toContain('onPhone ? handoff.open() : lovable.auth.signInWithOAuth("google")');
    // Fișierele generate rămân neatinse.
    expect(read("integrations/lovable/index.ts")).toContain("WebBrowser.openAuthSessionAsync");
    expect(read("app/oauth-callback.tsx")).toContain("auto-generated by Lovable");
  });

  test("secretul stă numai în seiful telefonului, iar adresa deschisă poartă doar amprenta lui", () => {
    const phone = read(wiring);
    expect(phone).toContain("SecureStore.setItemAsync(PENDING_KEY");
    expect(phone).not.toMatch(/AsyncStorage/);
    expect(read("lib/google-handoff.ts")).toContain("c=${challenge}");
    expect(read("lib/google-handoff.ts")).not.toMatch(/[?&=]\$\{secret\}|secret=\$/);
  });

  test("verificarea contului nu trimite și nu primește nimic în afară de hotărâre", () => {
    const contract = JSON.parse(read("lib/api-contract.json")) as { operations: Record<string, unknown>[] | Record<string, Record<string, unknown>> };
    const list = Array.isArray(contract.operations) ? contract.operations : Object.entries(contract.operations).map(([name, op]) => ({ name, ...op }));
    const op = list.find((entry) => entry["name"] === "checkMobileSignIn");
    expect(op).toBeDefined();
    const text = JSON.stringify(op);
    expect(text).toContain("allowed");
    expect(text).not.toMatch(/token|session|password/i);
  });

  test("ieșirea din cont închide numai sesiunea acestui telefon", () => {
    expect(read("lib/sign-in-gate.ts")).toContain('signOut({ scope: "local" })');
    const account = read("app/account.tsx");
    expect(account).toContain("leaveThisPhone()");
    expect(account).not.toMatch(/\bsignOut\(/);
  });

  test("intrarea cu parolă a rămas cum era", () => {
    const screen = read("app/sign-in.tsx");
    expect(screen).toContain("await signIn(email.trim(), password);");
    expect(screen).toContain('"Email sau parolă greșită."');
  });
});
