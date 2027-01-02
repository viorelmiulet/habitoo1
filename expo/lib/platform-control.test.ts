// SA1 — what the administrator's new screens may send. Every destructive request is built only after its question was
// confirmed and carries `confirmed`; nothing here invents a word about an agency or a person.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { HOME_ICON_OF, homeIcon } from "./home-icons";
import { PLATFORM_GROUPS } from "./platform";
import {
  accessRefusal,
  accessRequest,
  agencyActionRequest,
  agencySwitchRequest,
  creditsTyped,
  deletionAsk,
  deletionPolls,
  deletionReady,
  deletionRequest,
  destinationsFound,
  formDirty,
  formStart,
  formValues,
  profileSwitchRequest,
  qaRequest,
  reassignRequest,
  restoreRequest,
  shownActions,
  typedOk,
} from "./platform-control";

const ID = "55555555-5555-4555-8555-555555555555";
const ask = { question: "?", warning: null, confirm: "Da", busy: "…" };

test("Acasă ține uneltele pe grupurile meniului de pe site, fără grupuri goale", () => {
  expect(PLATFORM_GROUPS.map((group) => [group.title, group.items.map((item) => item.label)])).toEqual([
    ["Agenții", ["Cereri de înscriere", "Cereri abonament", "Agenții", "Stare agenții", "Utilizatori", "Tichete"]],
    ["Portaluri", ["Activări portaluri"]],
    ["Sistem", ["Statistici", "Date de test", "Jurnal audit", "Elemente șterse"]],
    ["Cont", ["Setări notificări", "Mai mult în browser"]],
  ]);
  for (const group of PLATFORM_GROUPS) expect(group.items.length).toBeGreaterThan(0);
  // „Comunicare” nu are încă niciun ecran în aplicație: grupul nu apare.
  expect(PLATFORM_GROUPS.map((group) => group.title)).not.toContain("Comunicare");
  const fresh = PLATFORM_GROUPS.flatMap((group) => group.items).filter((item) => ["Stare agenții", "Date de test", "Jurnal audit", "Elemente șterse"].includes(item.label));
  expect(fresh.map((item) => ["screen" in item.target ? item.target.screen : null, HOME_ICON_OF[item.key]])).toEqual([
    ["/platform/states", "rap"],
    ["/platform/qa", "eps"],
    ["/platform/audit", "sca"],
    ["/platform/deleted", "cos"],
  ]);
  for (const item of fresh) expect(homeIcon(item.key)?.layers.length).toBeGreaterThan(0);
});

test("comutatoarele și butoanele agenției pleacă numai cu `confirmed`; ce nu cunoaște versiunea nu se trimite", () => {
  expect(agencySwitchRequest(ID, { id: "public", on: false })).toEqual({ id: ID, action: "hide_public", confirmed: true });
  expect(agencySwitchRequest(ID, { id: "public", on: true })).toEqual({ id: ID, action: "show_public", confirmed: true });
  expect(agencySwitchRequest(ID, { id: "ai", on: false })).toEqual({ id: ID, action: "ai_on", confirmed: true });
  expect(agencySwitchRequest(ID, { id: "ai", on: true })).toEqual({ id: ID, action: "ai_off", confirmed: true });
  expect(agencySwitchRequest(ID, { id: "altceva", on: true })).toBeNull();
  for (const action of ["approve", "no_term", "archive", "unarchive", "demo_reset"]) expect(agencyActionRequest(ID, { id: action })).toEqual({ id: ID, action, confirmed: true } as never);
  for (const action of ["delete", "block", "credits", "edit", "necunoscut"]) expect(agencyActionRequest(ID, { id: action })).toBeNull();
  const actions = [{ id: "archive", ask, refusal: null }, { id: "necunoscut", ask, refusal: null }, { id: "approve", ask: null, refusal: null }, { id: "no_term", ask: null, refusal: "Nu acum." }];
  expect(shownActions(actions).map((a) => a.id)).toEqual(["archive", "no_term"]);
});

test("creditele bonus: numai un număr întreg, de la zero la limita dată", () => {
  expect([creditsTyped("0", 1000), creditsTyped(" 120 ", 1000), creditsTyped("1000", 1000)]).toEqual([0, 120, 1000]);
  for (const text of ["", "-1", "1.5", "12a", "1001", "1e3"]) expect(creditsTyped(text, 1000)).toBeNull();
});

test("formularul trimite exact câmpurile primite, cu ce este scris acum, și nimic dacă nu s-a schimbat", () => {
  const form = { sections: [{ title: "Cont", fields: [{ key: "full_name", label: "Nume", value: "Dan Probă", hint: null, kind: "text", max: 200, choices: [] }, { key: "phone", label: "Telefon", value: "", hint: null, kind: "phone", max: 40, choices: [] }] }] };
  expect(formStart(form)).toEqual({ full_name: "Dan Probă", phone: "" });
  expect(formDirty(form, formStart(form))).toBe(false);
  expect(formDirty(form, { full_name: "Dan Probă", phone: "0722" })).toBe(true);
  expect(formValues(form, { full_name: "Dan P.", role: "superadmin" })).toEqual({ full_name: "Dan P.", phone: "" });
});

test("profilul public, accesul temporar și mutarea datelor", () => {
  expect(profileSwitchRequest(ID, { id: "profile", on: false })).toEqual({ id: ID, action: "hide_profile" });
  expect(profileSwitchRequest(ID, { id: "profile", on: true })).toEqual({ id: ID, action: "show_profile" });
  expect(profileSwitchRequest(ID, { id: "altul", on: true })).toBeNull();
  const limits = { reasonMin: 10, reasonMax: 20 };
  expect(accessRefusal("  scurt  ", limits)).toBe("Motivul trebuie să aibă cel puțin 10 caractere.");
  expect(accessRefusal("x".repeat(21), limits)).toBe("Motivul poate avea cel mult 20 de caractere.");
  expect(accessRefusal("Verificăm eroarea.", limits)).toBeNull();
  expect(accessRequest(ID, "  Verificăm eroarea.  ")).toEqual({ id: ID, action: "access", confirmed: true, reason: "Verificăm eroarea." });
  expect(reassignRequest(ID, "b")).toEqual({ id: ID, action: "reassign", confirmed: true, toUserId: "b" });
});

test("ștergerea: nimic de pornit până la o alegere completă, iar cererea pleacă numai confirmată", () => {
  const confirm = { delete: { ...ask, question: "Ștergi definitiv utilizatorul „Dan Probă”?" }, reassign: { ...ask, question: "Realoci datele și ștergi definitiv utilizatorul „Dan Probă”?" } };
  const plan = { kind: "user", id: ID, refusal: null, hasData: true, confirm };
  expect(deletionReady(plan, null, null)).toBe(false);
  expect(deletionReady(plan, "reassign", null)).toBe(false);
  expect(deletionReady(plan, "reassign", "b")).toBe(true);
  expect(deletionReady(plan, "delete", null)).toBe(true);
  expect(deletionReady({ ...plan, refusal: "Un cont de superadmin nu poate fi șters." }, "delete", null)).toBe(false);
  expect(deletionReady({ ...plan, hasData: false }, null, null)).toBe(true);
  expect(deletionAsk(plan, "reassign").question).toContain("Realoci datele");
  expect(deletionAsk(plan, "delete").question).toBe("Ștergi definitiv utilizatorul „Dan Probă”?");
  expect(deletionAsk({ ...plan, hasData: false }, "reassign").question).toBe("Ștergi definitiv utilizatorul „Dan Probă”?");
  expect(deletionRequest(plan, "reassign", "b")).toEqual({ kind: "user", id: ID, mode: "reassign", reassignToUserId: "b", confirmed: true });
  expect(deletionRequest(plan, "delete", "b")).toEqual({ kind: "user", id: ID, mode: "delete", confirmed: true });
  expect(deletionRequest({ ...plan, kind: "organization", hasData: false }, "reassign", "b")).toEqual({ kind: "organization", id: ID, mode: "delete", confirmed: true });
  const groups = [{ agency: "Agenția Probă", users: [{ id: "a", name: "Ana Colegă", note: null }] }, { agency: "Altă Agenție", users: [{ id: "b", name: "Ion Străin", note: "x" }, { id: "c", name: "Maria Test", note: "x" }] }];
  expect(destinationsFound(groups, "")).toBe(groups);
  expect(destinationsFound(groups, "ion").map((g) => [g.agency, g.users.map((u) => u.id)])).toEqual([["Altă Agenție", ["b"]]]);
  expect(destinationsFound(groups, "probă").map((g) => g.agency)).toEqual(["Agenția Probă"]);
  expect([deletionPolls(null), deletionPolls({ running: true }), deletionPolls({ running: false })]).toEqual([true, true, false]);
});

test("restabilirea și „Date de test”: confirmare, iar curățarea numai cu cuvântul scris", () => {
  expect(restoreRequest("leads", ID)).toEqual({ kind: "leads", id: ID, confirmed: true });
  expect([typedOk(null, ""), typedOk("ȘTERGE", "șterge"), typedOk("ȘTERGE", " STERGE "), typedOk("ȘTERGE", "sterg"), typedOk("ȘTERGE", "")]).toEqual([true, true, true, false, false]);
  expect(qaRequest({ id: "reset", typed: null }, "")).toEqual({ action: "reset", confirmed: true });
  expect(qaRequest({ id: "purge", typed: "ȘTERGE" }, "nu")).toBeNull();
  expect(qaRequest({ id: "purge", typed: "ȘTERGE" }, " șterge ")).toEqual({ action: "purge", confirmed: true, typed: "șterge" });
  expect(qaRequest({ id: "seed", typed: null }, "")).toBeNull();
});

test("ecranele noi nu cer parole și nu citesc baza de date direct", () => {
  const root = join(import.meta.dir, "..");
  for (const file of ["app/platform/users/[id].tsx", "app/platform/edit.tsx", "app/platform/deletion.tsx", "app/platform/states/index.tsx", "app/platform/audit/index.tsx", "app/platform/deleted/index.tsx", "app/platform/qa/index.tsx", "app/platform/agencies/[id].tsx", "lib/platform-control-store.ts"]) {
    const source = readFileSync(join(root, file), "utf8");
    expect(source, file).not.toMatch(/secureTextEntry|supabase\.(from|rpc)\(|fetch\(/);
    expect(source, file).not.toMatch(/error\.message/);
  }
});
