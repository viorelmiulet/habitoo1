// MB11 — the phone's own rules for Agenți, Setări agenție and Tichete, with made-up people and tickets.
import { expect, test } from "bun:test";

import {
  adminProblem,
  adminRequest,
  type AgencySettings,
  answeredAdminRequest,
  emptyTicketDraft,
  IMAGE_TOO_BIG,
  imageProblem,
  inviteInput,
  invitePayload,
  inviteProblem,
  replyProblem,
  sendLock,
  settingsChanges,
  settingsDraft,
  type TeamMember,
  teamShown,
  ticketInput,
  ticketNoticeRoute,
  ticketPayload,
  ticketProblem,
  ticketTime,
  withImages,
  withoutImage,
} from "./admin";
import { GRID_GROUPS, gridItemShown } from "./home-grid";
import { sampleAgencySettings, sampleTeam, sampleTeamInvite, sampleTicket, sampleTicketCreate, sampleTicketReply, sampleTickets } from "./sample-admin";

const limits = { subjectMin: 4, subjectMax: 160, bodyMin: 10, bodyMax: 5000, replyMin: 2, images: 4, imageBytes: 5 * 1024 * 1024, imageNote: "" };
const member = (name: string, filters: string[], extra: Partial<TeamMember> = {}): TeamMember => ({ id: name, name, subtitle: "Agent", email: `${name.toLowerCase().replace(" ", ".")}@example.com`, phone: "0722000111", active: true, self: false, badges: [], filters, ...extra });

test("„Agenți” și „Setări agenție” apar în grila de pe Acasă doar administratorului; „Tichetele mele” oricui", () => {
  const keys = GRID_GROUPS.flatMap((group) => group.items).map((row) => row.key);
  expect(keys).toContain("team");
  expect(keys).toContain("agency-settings");
  expect(keys).toContain("tickets");
  const shown = (isAdmin: boolean | null) => keys.filter((key) => gridItemShown(key, { isAdmin, ai: null }));
  expect(shown(true)).toEqual(keys);
  expect(shown(false)).toEqual(keys.filter((key) => key !== "team" && key !== "agency-settings"));
  expect(shown(null)).not.toContain("team");
  expect(shown(false)).toContain("tickets");
});

test("lista de agenți se filtrează și se caută ca pe site, pe ce a trimis CRM-ul", () => {
  const members = [member("Ana Exemplu", ["all", "active"]), member("Bogdan Probă", ["all", "active", "invited"], { phone: null }), member("Elena Fictivă", ["all", "inactive"], { active: false })];
  expect(teamShown(members, "all", "").map((m) => m.name)).toEqual(["Ana Exemplu", "Bogdan Probă", "Elena Fictivă"]);
  expect(teamShown(members, "invited", "").map((m) => m.name)).toEqual(["Bogdan Probă"]);
  expect(teamShown(members, "all", "  PROBĂ ").map((m) => m.name)).toEqual(["Bogdan Probă"]);
  expect(teamShown(members, "active", "0722").map((m) => m.name)).toEqual(["Ana Exemplu"]);
  expect(teamShown(members, "inactive", "ana")).toEqual([]);
});

test("invitația se verifică înainte de trimitere și călătorește curată", () => {
  expect(inviteProblem({ name: "Io", email: "ioana@example.com", phone: "0722000111" })).toBe("Numele complet este obligatoriu.");
  expect(inviteProblem({ name: "Ioana Născocită", email: "ioana@", phone: "0722000111" })).toBe("Adresa de email nu este validă.");
  expect(inviteProblem({ name: "Ioana Născocită", email: "ioana@example.com", phone: "0256123456" })).toContain("Telefon mobil invalid");
  const draft = { name: " Ioana Născocită ", email: " Ioana@Example.com ", phone: " +40 722 000 111 " };
  expect(inviteProblem(draft)).toBeNull();
  expect(inviteInput(draft, "cheie-1")).toEqual({ requestId: "cheie-1", name: "Ioana Născocită", email: "Ioana@Example.com", phone: "+40 722 000 111" });
});

test("o apăsare repetată păstrează cheia: o singură invitație, un singur tichet, un singur răspuns", () => {
  let n = 0;
  const newId = () => `cheie-${++n}`;
  const draft = { name: "Ioana Născocită", email: "ioana@example.com", phone: "0722000111" };
  const first = adminRequest(null, invitePayload(draft), newId);
  expect(adminRequest(first, invitePayload({ ...draft, email: "IOANA@example.com " }), newId)).toBe(first);
  expect(adminRequest(first, invitePayload({ ...draft, name: "Ioana Altfel" }), newId).id).toBe("cheie-2");
  expect(adminRequest(answeredAdminRequest(first), invitePayload(draft), newId).id).toBe("cheie-3");

  const lock = sendLock();
  expect(lock.take()).toBe(true);
  expect(lock.take()).toBe(false);
  lock.free();
  expect(lock.take()).toBe(true);

  expect(sampleTeamInvite(inviteInput(draft, "aceeasi"))).toMatchObject({ repeated: false });
  expect(sampleTeamInvite(inviteInput(draft, "aceeasi"))).toMatchObject({ repeated: true });
  expect(sampleTeam().members.filter((m) => m.email === "ioana@example.com")).toHaveLength(1);

  const ticket = { ...emptyTicketDraft(sampleTickets()), subject: "Nu merge exportul", body: "Apăs pe export și nu se întâmplă nimic." };
  expect(sampleTicketCreate(ticketInput(ticket, "tichet-1"), [])).toMatchObject({ id: "tichet-1", repeated: false });
  expect(sampleTicketCreate(ticketInput(ticket, "tichet-1"), [])).toMatchObject({ repeated: true });
  expect(sampleTickets().tickets.filter((t) => t.id === "tichet-1")).toHaveLength(1);
  expect(sampleTicketReply("tichet-1", "raspuns-1", "Încă nu merge.", []).repeated).toBe(false);
  expect(sampleTicketReply("tichet-1", "raspuns-1", "Încă nu merge.", []).repeated).toBe(true);
  expect(sampleTicket("tichet-1").messages).toHaveLength(2);
});

test("la Setări agenție pleacă doar ce s-a schimbat; fără schimbări butonul nu trimite nimic", () => {
  const settings: AgencySettings = sampleAgencySettings();
  const draft = settingsDraft(settings);
  expect(settingsChanges(settings, draft)).toEqual({ input: {}, logo: false, any: false });
  const changed = settingsChanges(settings, { ...draft, values: { ...draft.values, phone: "0722 111 222" }, series: { ...draft.series, viewing: { series: " VZ ", nextNumber: "120" } } });
  expect(changed).toEqual({ input: { values: { phone: "0722 111 222" }, series: [{ kind: "viewing", series: "VZ", nextNumber: 120 }] }, logo: false, any: true });
  expect(settingsChanges(settings, { ...draft, logoUri: "file:///sigla.jpg" })).toEqual({ input: {}, logo: true, any: true });
  expect(settingsChanges(settings, { ...draft, series: { ...draft.series, commission: { series: "CM", nextNumber: "zero" } } })).toEqual({ problem: "Comision: numărul de început trebuie să fie un număr întreg, cel puțin 1." });
  expect(settingsChanges(settings, { ...draft, series: { ...draft.series, commission: { series: "O serie mult prea lungă pentru un contract", nextNumber: "43" } } })).toEqual({ problem: "Comision: seria poate avea cel mult 20 de caractere." });
});

test("tichetul și răspunsul se verifică înainte de trimitere, cu propozițiile site-ului", () => {
  const draft = emptyTicketDraft(sampleTickets());
  expect(draft.category).toBe("technical");
  expect(ticketProblem({ ...draft, subject: "abc", body: "Un mesaj destul de lung." }, limits)).toBe("Adaugă un subiect (minim 4 caractere).");
  expect(ticketProblem({ ...draft, subject: "Subiect bun", body: "scurt" }, limits)).toBe("Descrie problema în câteva cuvinte (minim 10 caractere).");
  expect(ticketProblem({ ...draft, subject: "Subiect bun", body: "Un mesaj destul de lung." }, limits)).toBeNull();
  expect(replyProblem(" ", [], limits)).toBe("Scrie un mesaj înainte de a trimite.");
  expect(replyProblem("Da", [], limits)).toBeNull();
  expect(ticketInput({ ...draft, subject: " Subiect bun ", body: " Un mesaj destul de lung. ", images: [{ uri: "a", bytes: null }] }, "k")).toEqual({ requestId: "k", subject: "Subiect bun", body: "Un mesaj destul de lung.", category: "technical", images: 1 });
  expect(ticketPayload({ ...draft, subject: "A" })).not.toBe(ticketPayload({ ...draft, subject: "B" }));
});

test("imaginea prea mare este refuzată înainte de încărcare; cel mult patru imagini la un mesaj", () => {
  expect(imageProblem({ uri: "a", bytes: 5 * 1024 * 1024 }, limits)).toBeNull();
  expect(imageProblem({ uri: "a", bytes: 5 * 1024 * 1024 + 1 }, limits)).toBe(IMAGE_TOO_BIG);
  expect(imageProblem({ uri: "a", bytes: null }, limits)).toBeNull();
  const draft = { ...emptyTicketDraft(sampleTickets()), subject: "Subiect bun", body: "Un mesaj destul de lung.", images: [{ uri: "a", bytes: 9_000_000 }] };
  expect(ticketProblem(draft, limits)).toBe(IMAGE_TOO_BIG);
  expect(replyProblem("Vezi poza", draft.images, limits)).toBe(IMAGE_TOO_BIG);
  const three = [1, 2, 3].map((i) => ({ uri: `poza-${i}`, bytes: null }));
  const added = withImages(three, [{ uri: "poza-4", bytes: null }, { uri: "poza-5", bytes: null }], limits);
  expect(added.images.map((image) => image.uri)).toEqual(["poza-1", "poza-2", "poza-3", "poza-4"]);
  expect(added.left).toBe(1);
  expect(withoutImage(added.images, 1).map((image) => image.uri)).toEqual(["poza-1", "poza-3", "poza-4"]);
});

test("notificarea de suport deschide tichetul ei; fără tichet, lista; altă notificare, nimic", () => {
  expect(ticketNoticeRoute({ ticket: { id: "t-1" } })).toEqual({ pathname: "/tickets/[id]", params: { id: "t-1" } });
  expect(ticketNoticeRoute({ ticket: { id: null } })).toBe("/tickets");
  expect(ticketNoticeRoute({ ticket: null })).toBeNull();
  expect(ticketNoticeRoute({})).toBeNull();
});

test("ora unui mesaj și cuvintele unei încărcări eșuate", () => {
  const now = new Date(2026, 11, 28, 18, 0);
  expect(ticketTime(new Date(2026, 11, 28, 9, 5).toISOString(), now)).toBe("azi, 09:05");
  expect(ticketTime(new Date(2026, 11, 27, 15, 20).toISOString(), now)).toBe("ieri, 15:20");
  expect(ticketTime(new Date(2026, 11, 9, 10, 0).toISOString(), now)).toBe("9 dec., 10:00");
  expect(ticketTime(new Date(2025, 4, 2, 8, 30).toISOString(), now)).toBe("2 mai 2025, 08:30");
  expect(ticketTime("nu e dată", now)).toBe("");
  expect(adminProblem("access", "team", "Doar administratorul agenției poate gestiona agenții.")).toEqual({ kind: "access", title: "Nu ai acces", message: "Doar administratorul agenției poate gestiona agenții.", retry: false });
  expect(adminProblem("missing", "ticket")).toMatchObject({ kind: "gone", title: "Tichetul nu a fost găsit", retry: false });
  expect(adminProblem("server", "settings")).toMatchObject({ title: "Setările agenției nu au putut fi încărcate", retry: true });
  expect(adminProblem("offline", "tickets").retry).toBe(true);
});
