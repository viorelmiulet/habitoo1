import { expect, test } from "bun:test";

import { createGoogleReauth, type ReauthDeps } from "./google-reauth";
import { GOOGLE_CANCELLED } from "./google-sign-in";

// Numai valori inventate: niciun token real, nicio rețea.
function deps(over: Partial<ReauthDeps> = {}) {
  const seen: string[] = [];
  const base: ReauthDeps = {
    now: () => 1_000,
    newSecret: () => "s".repeat(64),
    digest: async () => "d".repeat(64),
    pageUrl: async () => "https://pagina.test/intrare-aplicatie",
    browse: async (url) => {
      seen.push(`browse:${url}`);
      return { type: "link", url: "app://google-return?code=COD-LINK&r=dddddddddddddddd" };
    },
    redeem: async (input) => {
      seen.push(`redeem:${input.code}`);
      return { accessToken: "token-de-acces", refreshToken: "token-de-reinnoire", message: null, canRetry: false };
    },
    wait: async () => undefined,
  };
  return { deps: { ...base, ...over }, seen };
}

test("DA6: confirmarea cu Google dă numai tokenul de acces al intrării făcute din nou", async () => {
  const { deps: d, seen } = deps();
  const reauth = createGoogleReauth(d);
  expect(await reauth.confirm()).toEqual({ token: "token-de-acces", message: null });
  expect(seen).toEqual([`browse:https://pagina.test/intrare-aplicatie?c=${"d".repeat(64)}`, "redeem:COD-LINK"]);
  expect(reauth.hasPending()).toBe(false);
});

test("DA6: fereastra închisă fără cod nu dă nicio dovadă, iar codul scurt scris de om o dă", async () => {
  const { deps: d, seen } = deps({ browse: async () => ({ type: "closed" }) });
  const reauth = createGoogleReauth(d);
  expect(await reauth.confirm()).toEqual({ token: null, message: GOOGLE_CANCELLED });
  expect(reauth.hasPending()).toBe(true);
  expect(await reauth.typed("ABCDEFGH")).toEqual({ token: "token-de-acces", message: null });
  expect(seen).toEqual(["redeem:ABCDEFGH"]);
});

test("DA6: linkul sosit prin ruta aplicației cât fereastra este deschisă ajunge la confirmare; altfel nu este al ei", async () => {
  let release: () => void = () => undefined;
  const { deps: d, seen } = deps({ browse: () => new Promise((resolve) => (release = () => resolve({ type: "closed" }))) });
  const reauth = createGoogleReauth(d);
  expect(reauth.arrive({ code: "COD", ref: null })).toBe(false);
  const flight = reauth.confirm();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(reauth.arrive({ code: "COD-RUTA", ref: null })).toBe(true);
  release();
  expect(await flight).toEqual({ token: "token-de-acces", message: null });
  expect(seen).toEqual(["redeem:COD-RUTA"]);
  expect(reauth.arrive({ code: "COD", ref: null })).toBe(false);
});

test("DA6: refuzul CRM-ului ajunge la om ca propoziție și nu lasă nicio dovadă", async () => {
  const { deps: d } = deps({ redeem: async () => ({ accessToken: null, refreshToken: null, message: "Codul a expirat sau a fost deja folosit.", canRetry: false }) });
  expect(await createGoogleReauth(d).confirm()).toEqual({ token: null, message: "Codul a expirat sau a fost deja folosit." });
});
