// SA2 — listele pe pagini și acțiunile administratorului pe telefon. Numai date inventate; nimic nu pleacă nicăieri.
import { describe, expect, test } from "bun:test";

import { appendPage, refreshPage, replaceRow, replyKey, replyRefusal, searchText } from "./platform-admin";
import {
  samplePlatformAgencies,
  samplePlatformAgency,
  samplePlatformAgencyChange,
  samplePlatformPortalDecide,
  samplePlatformPortals,
  samplePlatformStats,
  samplePlatformTicket,
  samplePlatformTicketReply,
  samplePlatformTickets,
  samplePlatformTicketStatus,
  samplePlatformUserActive,
  samplePlatformUsers,
} from "./sample-platform-admin";

const row = (id: string, name = id) => ({ id, name });
const KEY = "44444444-4444-4444-8444-444444444444";

describe("liste pe pagini", () => {
  test("pagina următoare se adaugă la capăt, fără să repete un rând deja afișat", () => {
    expect(appendPage([row("a"), row("b")], [row("b"), row("c")]).map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(appendPage([], [row("a")])).toEqual([row("a")]);
  });

  test("recitirea primei pagini: înlocuiește lista scurtă; în lista lungă schimbă rândurile pe loc și pune noutățile primele", () => {
    expect(refreshPage([row("a"), row("b")], [row("b", "B nou")], false)).toEqual([row("b", "B nou")]);
    expect(refreshPage([row("a"), row("b"), row("c")], [row("z"), row("b", "B nou")], true)).toEqual([row("z"), row("a"), row("b", "B nou"), row("c")]);
  });

  test("rândul răspuns de o acțiune își ia locul, restul rămân", () => {
    expect(replaceRow([row("a"), row("b")], row("b", "schimbat"))).toEqual([row("a"), row("b", "schimbat")]);
    expect(replaceRow([row("a")], row("x"))).toEqual([row("a")]);
  });

  test("textul căutat: fără spații de prisos, cel mult 80 de caractere", () => {
    expect(searchText("  Agenția   Exemplu ")).toBe("Agenția Exemplu");
    expect(searchText("x".repeat(200))).toHaveLength(80);
  });

  test("datele de probă vin pe pagini de 30, cu începutul paginii următoare și `null` la capăt", () => {
    const first = samplePlatformAgencies({ offset: 0 });
    expect(first.rows).toHaveLength(30);
    expect(first.next).toBe(30);
    const second = samplePlatformAgencies({ offset: 30 });
    expect(second.rows.length).toBeGreaterThan(0);
    expect(second.next).toBeNull();
    expect(appendPage(first.rows, second.rows)).toHaveLength(first.rows.length + second.rows.length);
    expect(samplePlatformAgencies({ search: "nu există așa ceva" })).toMatchObject({ rows: [], next: null, empty: { title: "Nicio agenție găsită" } });
    expect(samplePlatformUsers({ offset: 30 }).next).toBeNull();
  });
});

describe("răspuns la tichet trimis o singură dată", () => {
  test("aceeași cheie cât timp același text este reîncercat; cheie nouă după răspuns sau după alt text", () => {
    let n = 0;
    const make = () => `cheie-${++n}`;
    const first = replyKey(null, " Verificăm acum. ", make);
    expect(first).toEqual({ id: "cheie-1", body: "Verificăm acum.", answered: false });
    // Fără răspuns de la server (rețea căzută): reîncercarea trimite aceeași cheie.
    expect(replyKey(first, "Verificăm acum.", make)).toBe(first);
    expect(replyKey(first, "Alt text", make).id).toBe("cheie-2");
    expect(replyKey({ ...first, answered: true }, "Verificăm acum.", make).id).toBe("cheie-3");
  });

  test("serverul de probă adaugă un singur mesaj pentru aceeași cheie", () => {
    const ticket = samplePlatformTickets({ filter: "open" }).rows[0];
    if (!ticket) throw new Error("lipsește tichetul de probă");
    const before = samplePlatformTicket(ticket.id).messages.length;
    const once = samplePlatformTicketReply(ticket.id, KEY, "Verificăm acum.");
    const twice = samplePlatformTicketReply(ticket.id, KEY, "Verificăm acum.");
    expect([once.repeated, twice.repeated]).toEqual([false, true]);
    expect(samplePlatformTicket(ticket.id).messages).toHaveLength(before + 1);
  });

  test("răspunsul prea scurt sau prea lung nu pleacă", () => {
    const limits = { replyMin: 2, replyMax: 10 };
    expect(replyRefusal(" a ", limits)).toBe("Scrie un răspuns de cel puțin 2 caractere.");
    expect(replyRefusal("x".repeat(11), limits)).toBe("Răspunsul poate avea cel mult 10 de caractere.");
    expect(replyRefusal("Gata.", limits)).toBeNull();
  });

  test("schimbarea stării: a doua oară spune că era deja așa", () => {
    const ticket = samplePlatformTickets({ filter: "open" }).rows[1];
    if (!ticket) throw new Error("lipsește tichetul de probă");
    expect(samplePlatformTicketStatus(ticket.id, "resolved")).toMatchObject({ done: true, message: "Tichetul este acum „Rezolvat”." });
    expect(samplePlatformTicketStatus(ticket.id, "resolved")).toMatchObject({ done: false, message: "Tichetul era deja „Rezolvat”. Nu s-a schimbat nimic acum." });
    expect(samplePlatformTickets({ filter: "resolved" }).rows.map((t) => t.id)).toContain(ticket.id);
  });
});

describe("blocare și deblocare", () => {
  test("întrebarea scrie numele agenției; a doua blocare nu mai schimbă nimic", () => {
    const active = samplePlatformAgencies({ filter: "active" }).rows[0];
    if (!active) throw new Error("lipsește agenția de probă");
    const sheet = samplePlatformAgency(active.id);
    expect(sheet.block?.question).toBe(`Blochezi agenția „${active.name}”?`);
    expect(sheet.unblock).toBeNull();
    const blocked = samplePlatformAgencyChange(active.id, { action: "block" });
    expect(blocked).toMatchObject({ done: true, message: "Agenția a fost blocată.", agency: { state: { label: "Blocată" }, block: null } });
    expect(blocked.agency.unblock?.question).toBe(`Deblochezi agenția „${active.name}”?`);
    expect(samplePlatformAgencyChange(active.id, { action: "block" })).toMatchObject({ done: false });
    expect(samplePlatformAgencyChange(active.id, { action: "unblock" })).toMatchObject({ done: true, agency: { state: { label: "Activă" } } });
    expect(samplePlatformAgencyChange(active.id, { action: "unblock" }).done).toBe(false);
  });

  test("agenția expirată nu are „Deblochează”: se repornește prin prelungire", () => {
    const expired = samplePlatformAgencies({ filter: "expired" }).rows[0];
    if (!expired) throw new Error("lipsește agenția de probă");
    const sheet = samplePlatformAgency(expired.id);
    expect([sheet.block, sheet.unblock]).toEqual([null, null]);
    expect(sheet.note).toContain("Prelungește abonamentul");
    expect(sheet.terms.length).toBeGreaterThan(0);
    expect(sheet.terms.every((term) => term.ask.question.includes(expired.name))).toBe(true);
  });

  test("planul de acum și cel refuzat nu se pot alege; celelalte întreabă cu numele agenției", () => {
    const agency = samplePlatformAgencies({}).rows[0];
    if (!agency) throw new Error("lipsește agenția de probă");
    const sheet = samplePlatformAgency(agency.id);
    expect(sheet.plans.filter((p) => p.current)).toHaveLength(1);
    for (const plan of sheet.plans) {
      if (plan.current || plan.refusal) expect(plan.ask).toBeNull();
      else expect(plan.ask?.question).toContain(agency.name);
    }
  });

  test("contul propriu nu se poate dezactiva; un cont dezactivat de două ori spune că era deja așa", () => {
    const all = [...samplePlatformUsers({ offset: 0 }).rows, ...samplePlatformUsers({ offset: 30 }).rows];
    expect(all.find((u) => u.role === "Superadmin")?.toggle).toBeNull();
    const user = all.find((u) => u.toggle?.active === false);
    if (!user) throw new Error("lipsește utilizatorul de probă");
    expect(user.toggle?.ask.question).toBe(`Dezactivezi contul „${user.name}” (${user.agency})?`);
    expect(samplePlatformUserActive(user.id, false)).toMatchObject({ done: true, user: { state: { label: "Inactiv" }, toggle: { active: true, label: "Reactivează" } } });
    expect(samplePlatformUserActive(user.id, false).done).toBe(false);
    expect(samplePlatformUserActive(user.id, true).done).toBe(true);
  });
});

describe("activări de portal", () => {
  test("portalul care cere date de conectare are doar drumul spre site; celelalte se aprobă pe telefon", () => {
    const rows = samplePlatformPortals({ filter: "pending" }).rows;
    const site = rows.find((r) => r.site);
    expect(site).toMatchObject({ approve: null });
    expect(site?.reject).not.toBeNull();
    expect(rows.filter((r) => r.approve).every((r) => r.site === null && r.approve?.question.includes(r.agencyName))).toBe(true);
  });

  test("o cerere se rezolvă o singură dată", () => {
    const request = samplePlatformPortals({ filter: "pending" }).rows.find((r) => r.approve);
    if (!request) throw new Error("lipsește cererea de probă");
    expect(samplePlatformPortalDecide(request.id, "approve", "")).toMatchObject({ done: true, request: { pending: false, approve: null, reject: null } });
    expect(samplePlatformPortalDecide(request.id, "reject", "x")).toMatchObject({ done: false, message: "Cererea a fost deja aprobată. Nu s-a schimbat nimic acum." });
  });

  test("nicio dată de conectare în ce ajunge pe telefon", () => {
    const everything = JSON.stringify([samplePlatformPortals({ filter: "all" }), samplePlatformAgency(samplePlatformAgencies({}).rows[0]?.id ?? ""), samplePlatformUsers({}), samplePlatformStats()]);
    expect(everything).not.toMatch(/parol|password|api_key|credential|token|secret/i);
  });
});

test("statistici: o cifră necitită arată „–” și pagina spune că e parțială", () => {
  const stats = samplePlatformStats();
  expect(stats.sections.map((s) => s.title)).toEqual(["Stare agenții", "Ultimele 7 zile", "De rezolvat"]);
  expect(stats.sections.flatMap((s) => s.figures).some((f) => f.value === "–")).toBe(true);
  expect(stats.partial).toContain("nu a putut fi citită");
});
