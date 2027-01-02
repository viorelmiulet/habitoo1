import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ACCOUNT_DELETION, accountDeletionRequest, accountDeletionShown, agencyTyped, canRequestDeletion, confirmsWithGoogle, type AccountDeletionView } from "./account-deletion";
import { googleButtonShown } from "./google-sign-in";

const read = (...parts: string[]) => readFileSync(join(import.meta.dir, "..", ...parts), "utf8");

const agent: AccountDeletionView = { state: "agent", refusal: null, agency: null };
const soleAdmin: AccountDeletionView = { state: "sole_admin", refusal: null, agency: { name: "Agenția Exemplu", label: "Numele agenției", hint: "Scrie „Agenția Exemplu”." } };

test("IP1, DA6: „Șterge contul” apare în Cont pe iPhone și pe Android; în Quick view nu", () => {
  expect(accountDeletionShown("ios")).toBe(true);
  expect(accountDeletionShown("android")).toBe(true);
  expect(accountDeletionShown("web")).toBe(false);
  const account = read("app", "account.tsx");
  expect(account).toContain("accountDeletionShown(Platform.OS)");
  expect(account).toContain('router.push("/delete-account")');
  expect(read("app", "_layout.tsx")).toContain('<Stack.Screen name="delete-account"');
});

test("IP2: cererea pleacă numai cu parola scrisă și cu confirmarea bifată", () => {
  expect(canRequestDeletion(null, { password: "parola", agencyName: "", confirmed: true })).toBe(false);
  expect(canRequestDeletion(agent, { password: "", agencyName: "", confirmed: true })).toBe(false);
  expect(canRequestDeletion(agent, { password: "parola", agencyName: "", confirmed: false })).toBe(false);
  expect(canRequestDeletion(agent, { password: "parola", agencyName: "", confirmed: true })).toBe(true);
});

test("IP2: singurul administrator confirmă separat, scriind numele agenției", () => {
  const form = { password: "parola", agencyName: "", confirmed: true };
  expect(canRequestDeletion(soleAdmin, form)).toBe(false);
  expect(canRequestDeletion(soleAdmin, { ...form, agencyName: "Alta Agenție" })).toBe(false);
  expect(canRequestDeletion(soleAdmin, { ...form, agencyName: "  agenția   exemplu " })).toBe(true);
  expect(agencyTyped(soleAdmin, "Agenția Exemplu")).toBe(true);
  expect(accountDeletionRequest("cheie-1", soleAdmin, { ...form, agencyName: " Agenția Exemplu " })).toEqual({ requestId: "cheie-1", password: "parola", agencyName: "Agenția Exemplu", confirmed: true });
});

test("IP2: un cont care nu poate fi șters de aici nu are buton, orice ar fi scris", () => {
  const form = { password: "parola", agencyName: "Agenția Exemplu", confirmed: true };
  for (const state of ["platform_admin", "no_admin", "unavailable", "__unknown__"]) {
    expect(canRequestDeletion({ state, refusal: "Nu se poate.", agency: null }, form)).toBe(false);
    expect(canRequestDeletion({ state, refusal: null, agency: null }, form)).toBe(false);
  }
});

test("IP2: cererea nu poate numi alt cont: pleacă doar cheia, parola și confirmările", () => {
  const sent = accountDeletionRequest("cheie-1", agent, { password: "parola", agencyName: "ignorat", confirmed: true });
  expect(sent).toEqual({ requestId: "cheie-1", password: "parola", confirmed: true });
  expect(Object.keys(sent).some((key) => /user|account|email|id$/i.test(key) && key !== "requestId")).toBe(false);
});

test("IP2: ecranul cere parola ascunsă, trimite o singură dată și nu mai deschide un tichet", () => {
  const screen = read("app", "delete-account.tsx");
  expect(screen).toContain("secureTextEntry");
  expect(screen).toContain("lock.take()");
  expect(screen).toContain("requestId.current ??=");
  expect(screen).toContain("requestAccountDeletion(");
  // După confirmare telefonul iese din cont; parola nu rămâne în starea ecranului.
  expect(screen).toContain("leaveThisPhone()");
  expect(screen).toContain('setPassword("")');
  expect(screen).not.toMatch(/createTicket|accountDeletionTicket|AsyncStorage|SecureStore|console\./);
  // Urmările, termenul și numele agenției sunt scrise de CRM, nu de telefon.
  expect(Object.values(ACCOUNT_DELETION).join(" ")).not.toMatch(/\d+\s*(de\s+)?zile/);
});

test("IP1: butonul Google rămâne ascuns pe iPhone", () => {
  expect(googleButtonShown("ios")).toBe(false);
  expect(googleButtonShown("android")).toBe(true);
});

test("IP1: ecranele aplicației nu trimit la Android, la Google Play sau la cumpărarea unui abonament", () => {
  const { readdirSync, statSync } = require("node:fs") as typeof import("node:fs");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx$/.test(name) && !/\.test\./.test(name)) files.push(path);
    }
  };
  walk(join(import.meta.dir, "..", "app"));
  walk(join(import.meta.dir, "..", "components", "app"));
  for (const file of files) {
    // Only what a person reads: text between tags and quoted strings, not comments or platform checks.
    const shown = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect({ file, hit: /Google Play|Play Store|pe Android|pentru Android|play\.google\.com/.test(shown) }).toEqual({ file, hit: false });
    expect({ file, hit: /Cumpără|Plătește|Alege (un )?plan\b|\/preturi|\/abonament/.test(shown) }).toEqual({ file, hit: false });
  }
});

const GOOGLE = { label: "Confirmă că ești tu", hint: "Alege același cont Google.", button: "Continuă cu Google", done: "Identitate confirmată cu Google." };
const googleAgent: AccountDeletionView = { ...agent, confirmWith: "google", google: GOOGLE };

test("DA6: contul cu parolă merge pe Android ca pe iPhone; confirmarea cu Google o hotărăște numai CRM-ul", () => {
  expect(confirmsWithGoogle(agent)).toBe(false);
  expect(confirmsWithGoogle({ ...agent, confirmWith: "password" })).toBe(false);
  expect(confirmsWithGoogle({ ...agent, confirmWith: "google" })).toBe(false);
  expect(confirmsWithGoogle(googleAgent)).toBe(true);
  // Un cont cu parolă nu pleacă cu o dovadă Google în locul parolei.
  expect(canRequestDeletion(agent, { password: "", agencyName: "", confirmed: true, reauthToken: "dovada" })).toBe(false);
  expect(accountDeletionRequest("cheie-1", agent, { password: "parola", agencyName: "", confirmed: true, reauthToken: "dovada" })).toEqual({ requestId: "cheie-1", password: "parola", confirmed: true });
});

test("DA6: contul numai cu Google nu rămâne blocat la parolă: butonul merge după confirmarea cu Google", () => {
  const form = { password: "", agencyName: "", confirmed: true, reauthToken: null as string | null };
  expect(canRequestDeletion(googleAgent, form)).toBe(false);
  expect(canRequestDeletion(googleAgent, { ...form, password: "ceva" })).toBe(false);
  expect(canRequestDeletion(googleAgent, { ...form, reauthToken: "dovada", confirmed: false })).toBe(false);
  expect(canRequestDeletion(googleAgent, { ...form, reauthToken: "dovada" })).toBe(true);
  expect(accountDeletionRequest("cheie-1", googleAgent, { ...form, reauthToken: "dovada" })).toEqual({ requestId: "cheie-1", reauthToken: "dovada", confirmed: true });
  // Singurul administrator scrie și aici numele agenției.
  const sole = { ...soleAdmin, confirmWith: "google", google: GOOGLE };
  expect(canRequestDeletion(sole, { ...form, reauthToken: "dovada" })).toBe(false);
  expect(canRequestDeletion(sole, { ...form, reauthToken: "dovada", agencyName: "Agenția Exemplu" })).toBe(true);
});

test("DA6: ecranul nu păstrează dovada, o aruncă la refuz și nu pune sesiunea confirmării pe telefon", () => {
  const screen = read("app", "delete-account.tsx");
  expect(screen).toContain("confirmsWithGoogle(view)");
  expect(screen).toContain("<GoogleButton");
  expect(screen).toContain("setReauthToken(null)");
  expect(screen).not.toMatch(/AsyncStorage|SecureStore|console\./);
  const reauth = read("lib", "google-reauth.ts");
  expect(reauth).not.toMatch(/setSession|SecureStore|AsyncStorage|console\./);
  const phone = read("lib", "google-sign-in-phone.ts");
  const block = phone.slice(phone.indexOf("const reauth = createGoogleReauth("));
  expect(block).not.toMatch(/setSession|SecureStore|holdSignIn|checkMobileSignIn/);
  // Linkul „Înapoi în aplicație” al confirmării merge la fereastra ei, nu schimbă sesiunea.
  expect(read("app", "google-return.tsx")).toContain("arriveForGoogleConfirm(");
});
