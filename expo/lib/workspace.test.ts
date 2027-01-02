import { describe, expect, test } from "bun:test";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { canSwitchWorkspace, readChoice, roleGate, serverKeepsWorkspace, switchRow, workspaceOf, workspaceToAsk, writeChoice } from "./workspace";

// What the CRM answers for each kind of account (made-up accounts).
const superadminNoAgency = { isPlatformAdmin: true, hasAgency: false };
const superadminWithAgency = { isPlatformAdmin: true, hasAgency: true };
const agencyAdmin = { isPlatformAdmin: false, hasAgency: true, isAdmin: true };
const agent = { isPlatformAdmin: false, hasAgency: true, isAdmin: false };
const noRights = { isPlatformAdmin: false, hasAgency: false };
/** A server older than the field sends neither. */
const oldServer = { isAdmin: true };

describe("interfața după rol", () => {
  test("superadmin fără agenție ajunge în administrare, orice ar fi salvat pe telefon", () => {
    expect(workspaceOf(superadminNoAgency, null)).toBe("platform");
    expect(workspaceOf(superadminNoAgency, "agency")).toBe("platform");
    expect(canSwitchWorkspace(superadminNoAgency)).toBe(false);
  });

  test("superadmin cu agenție ajunge în administrare și poate trece la agenția lui, și înapoi", () => {
    expect(workspaceOf(superadminWithAgency, null)).toBe("platform");
    expect(workspaceOf(superadminWithAgency, "agency")).toBe("agency");
    expect(workspaceOf(superadminWithAgency, "platform")).toBe("platform");
    expect(canSwitchWorkspace(superadminWithAgency)).toBe(true);
  });

  test("administratorul de agenție, agentul și contul fără drepturi rămân în interfața de agenție", () => {
    for (const account of [agencyAdmin, agent, noRights]) {
      expect(workspaceOf(account, null)).toBe("agency");
      // O alegere rămasă pe telefon de la alt cont nu deschide administrarea.
      expect(workspaceOf(account, "platform")).toBe("agency");
      expect(canSwitchWorkspace(account)).toBe(false);
    }
  });

  test("server vechi: fără răspuns despre rol, interfața de agenție, ca până acum", () => {
    expect(workspaceOf(oldServer, null)).toBe("agency");
    expect(workspaceOf(oldServer, "platform")).toBe("agency");
    expect(workspaceOf({ isPlatformAdmin: null, hasAgency: null }, "platform")).toBe("agency");
    expect(workspaceOf(null, "platform")).toBe("agency");
    expect(canSwitchWorkspace(oldServer)).toBe(false);
  });
});

describe("ecranul din fața aplicației cât se verifică rolul", () => {
  const base = { signedIn: true, hasProfile: false, state: "loading" as const, choiceReady: true };

  test("cât serverul nu a răspuns se vede încărcarea, nu o interfață", () => {
    expect(roleGate(base)).toBe("checking");
    expect(roleGate({ ...base, state: "ready" })).toBe("checking");
    // Profilul a sosit, dar alegerea salvată încă nu a fost citită.
    expect(roleGate({ ...base, hasProfile: true, choiceReady: false })).toBe("checking");
  });

  test("eroare de rețea: „Reîncearcă”, niciodată interfața de agenție din greșeală", () => {
    expect(roleGate({ ...base, state: "error" })).toBe("failed");
    expect(roleGate({ ...base, state: "error", choiceReady: false })).toBe("failed");
  });

  test("după răspuns, aplicația se vede; o eroare la datele agenției nu mai ascunde nimic", () => {
    expect(roleGate({ ...base, hasProfile: true, state: "ready" })).toBe("open");
    expect(roleGate({ ...base, hasProfile: true, state: "loading" })).toBe("open");
    expect(roleGate({ ...base, hasProfile: true, state: "error" })).toBe("open");
  });

  test("fără cont (ecranul de intrare) și în previzualizarea fără server nu stă nimic în față", () => {
    expect(roleGate({ ...base, signedIn: false })).toBe("open");
    expect(roleGate({ ...base, signedIn: false, state: "error" })).toBe("open");
    expect(roleGate({ ...base, state: "unavailable" })).toBe("open");
  });
});

describe("alegerea ținută minte", () => {
  test("se citește doar pentru contul care a făcut-o", () => {
    const saved = writeChoice("user-1", "agency");
    expect(readChoice(saved, "user-1")).toBe("agency");
    expect(readChoice(saved, "user-2")).toBeNull();
    expect(readChoice(writeChoice("user-1", "platform"), "user-1")).toBe("platform");
  });

  test("o valoare stricată sau lipsă nu alege nimic", () => {
    for (const raw of [null, undefined, "", "agency", "{", JSON.stringify({ u: "user-1", w: "admin" }), JSON.stringify({ w: "agency" })]) expect(readChoice(raw, "user-1")).toBeNull();
    expect(readChoice(writeChoice("user-1", "agency"), null)).toBeNull();
  });

  test("rândul din Cont spune încotro duce", () => {
    expect(switchRow("platform", " Agenția Exemplu ")).toEqual({ label: "Treci la agenția mea", said: "Treci la agenția mea, Agenția Exemplu" });
    expect(switchRow("platform", null)).toEqual({ label: "Treci la agenția mea", said: "Treci la agenția mea" });
    expect(switchRow("agency", "Agenția Exemplu")).toEqual({ label: "Treci la administrare", said: "Treci la administrare, Platforma Habitoo" });
  });
});

// DU1 — a CRM that keeps the space per session says so in the profile (made-up accounts).
describe("spațiul ținut de CRM pe sesiune (DU1)", () => {
  const dualInAgency = { isPlatformAdmin: false, hasAgency: true, canSwitchWorkspace: true, workspace: "agency" as const };
  const dualInPlatform = { isPlatformAdmin: true, hasAgency: true, canSwitchWorkspace: true, workspace: "platform" as const };
  const single = { isPlatformAdmin: false, hasAgency: true, canSwitchWorkspace: false, workspace: "agency" as const };

  test("contul dual vede butonul în ambele spații, iar spațiul este cel spus de CRM, nu cel salvat pe telefon", () => {
    expect(canSwitchWorkspace(dualInAgency)).toBe(true);
    expect(canSwitchWorkspace(dualInPlatform)).toBe(true);
    for (const choice of [null, "agency", "platform"] as const) {
      expect(workspaceOf(dualInAgency, choice)).toBe("agency");
      expect(workspaceOf(dualInPlatform, choice)).toBe("platform");
    }
  });

  test("fără răspuns clar de la CRM, contul dual rămâne în agenție", () => {
    expect(workspaceOf({ canSwitchWorkspace: true, hasAgency: true }, "platform")).toBe("agency");
    expect(workspaceOf({ canSwitchWorkspace: true, hasAgency: true, workspace: null }, "platform")).toBe("agency");
    expect(workspaceOf({ canSwitchWorkspace: true, workspace: "altceva" }, "platform")).toBe("agency");
  });

  test("un cont fără ambele roluri nu vede butonul și nu cere nimic, orice ar fi salvat pe telefon", () => {
    expect(canSwitchWorkspace(single)).toBe(false);
    expect(workspaceOf(single, "platform")).toBe("agency");
    expect(workspaceToAsk(single, "platform")).toBeNull();
    expect(workspaceToAsk({ isPlatformAdmin: false, hasAgency: true }, "platform")).toBeNull();
  });

  test("după o intrare nouă în cont, spațiul ales pe telefon este cerut din nou; altfel nu se cere nimic", () => {
    expect(workspaceToAsk(dualInAgency, "platform")).toBe("platform");
    expect(workspaceToAsk(dualInPlatform, "agency")).toBe("agency");
    expect(workspaceToAsk(dualInAgency, "agency")).toBeNull();
    expect(workspaceToAsk(dualInPlatform, "platform")).toBeNull();
    expect(workspaceToAsk(dualInAgency, null)).toBeNull();
    expect(serverKeepsWorkspace(dualInAgency)).toBe(true);
    expect(serverKeepsWorkspace({ isPlatformAdmin: true, hasAgency: true })).toBe(false);
  });

  test("un server mai vechi, fără câmpurile noi, păstrează regula dinainte", () => {
    expect(canSwitchWorkspace({ isPlatformAdmin: true, hasAgency: true })).toBe(true);
    expect(workspaceOf({ isPlatformAdmin: true, hasAgency: true }, "agency")).toBe("agency");
    expect(workspaceOf({ isPlatformAdmin: true, hasAgency: true }, null)).toBe("platform");
  });

  test("trecerea cere întâi CRM-ului schimbarea și abia apoi golește datele", () => {
    const store = readFileSync(join(import.meta.dir, "store.tsx"), "utf8");
    const body = store.slice(store.indexOf("const switchWorkspace = useCallback("), store.indexOf("const habiUser"));
    expect(body.indexOf("await setMobileWorkspace({ workspace: target })")).toBeGreaterThan(-1);
    expect(body.indexOf("await setMobileWorkspace({ workspace: target })")).toBeLessThan(body.indexOf("setWorkspaceChoice(me.userId, target)"));
    expect(body.indexOf("setWorkspaceChoice(me.userId, target)")).toBeLessThan(body.indexOf("setSpaceTurn("));
    // Golirea este cea de la schimbarea contului: aceeași listă, pornită și de comutare.
    expect(store).toContain("}, [userId, load, spaceTurn]);");
    const account = readFileSync(join(import.meta.dir, "../app/account.tsx"), "utf8");
    expect(account).toContain(".switchWorkspace(");
    expect(account).not.toContain("setWorkspaceChoice(");
    expect(account).toContain(".catch(() => toast.error(SWITCH_FAILED))");
  });
});
