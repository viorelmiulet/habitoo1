import { expect, test } from "bun:test";

import { agoWords, daySummary, daySummaryParts, greeting, hello, matchWaiting, newLeadsLabel, newMatchesLabel, soonLabel, tally, waitingRows } from "./home";
import { TABS } from "./tabs";

const at = (hour: number, minute: number) => new Date(2026, 11, 23, hour, minute);

test("the greeting follows the hour", () => {
  expect(greeting(at(5, 0), "Andrei")).toBe("Bună dimineața, Andrei");
  expect(greeting(at(11, 59), "Andrei")).toBe("Bună dimineața, Andrei");
  expect(greeting(at(12, 0), "Andrei")).toBe("Bună ziua, Andrei");
  expect(greeting(at(17, 59), "Andrei")).toBe("Bună ziua, Andrei");
  expect(greeting(at(18, 0), "Andrei")).toBe("Bună seara, Andrei");
  expect(greeting(at(4, 59), "Andrei")).toBe("Bună seara, Andrei");
});

test("without a name the greeting has no comma and no name", () => {
  expect(greeting(at(9, 0))).toBe("Bună dimineața");
  expect(greeting(at(9, 0), null)).toBe("Bună dimineața");
  expect(greeting(at(13, 0), "")).toBe("Bună ziua");
  expect(greeting(at(20, 0), "   ")).toBe("Bună seara");
});

test("only the first name is used", () => {
  expect(greeting(at(9, 0), "Ana Maria Exemplu")).toBe("Bună dimineața, Ana");
  expect(greeting(at(13, 0), "  Ana   Exemplu ")).toBe("Bună ziua, Ana");
});

test("the first tab is Acasă, with a house; Proprietăți has a building", () => {
  expect(TABS[0].name).toBe("index");
  expect(TABS[0].title).toBe("Acasă");
  expect(TABS[0].sf.default).toBe("house");
  expect(TABS[0].md).toBe("home");
  expect(TABS[0].web).toBe("home");
  expect(TABS[1].title).toBe("Proprietăți");
  expect(TABS[1].sf.default).toBe("building.2");
  expect(TABS[1].md).toBe("apartment");
  expect(TABS[1].web).toBe("apartment");
});

test("each tab has its own line icon for the bottom bar", () => {
  expect(TABS.map((tab) => tab.icon)).toEqual(["house", "building", "users", "card"]);
});

test("a row's title carries the digit; ages and waits under an hour are in full words", () => {
  const now = new Date(2026, 11, 23, 10, 50);
  expect(tally(1, "potrivire nouă", "potriviri noi")).toBe("1 potrivire nouă");
  expect(tally(3, "lead nou", "lead-uri noi")).toBe("3 lead-uri noi");
  expect(tally(20, "lead nou", "lead-uri noi")).toBe("20 de lead-uri noi");
  expect(agoWords(new Date(2026, 11, 23, 10, 38).toISOString(), now)).toBe("acum 12 minute");
  expect(agoWords(new Date(2026, 11, 23, 10, 49).toISOString(), now)).toBe("acum un minut");
  expect(agoWords(new Date(2026, 11, 23, 10, 10).toISOString(), now)).toBe("acum 40 de minute");
  expect(agoWords(new Date(2026, 11, 23, 7, 50).toISOString(), now)).toBe("acum 3 ore");
  expect(soonLabel(new Date(2026, 11, 23, 11, 30), now)).toBe("peste 40 de minute");
  expect(soonLabel(new Date(2026, 11, 23, 11, 2), now)).toBe("peste 12 minute");
  expect(soonLabel(new Date(2026, 11, 23, 13, 0), now)).toBe("peste 2 h 10 min");
  expect(soonLabel(new Date(2026, 11, 24, 9, 0), now)).toBe("mâine");
});

test("the sentence about the day marks its counts and its hour", () => {
  expect(daySummaryParts(3, "11:30").filter((part) => part.strong).map((part) => part.text)).toEqual(["3 lead-uri noi", "11:30"]);
  expect(daySummaryParts(0, null)).toEqual([{ text: "Nu ai nimic urgent acum." }]);
  expect(daySummaryParts(2, "09:15").map((part) => part.text).join("")).toBe(daySummary(2, "09:15"));
});

test("the sentence about the day, in its four cases", () => {
  expect(daySummary(3, "11:30")).toBe("Ai 3 lead-uri noi și o vizionare la 11:30.");
  expect(daySummary(3, null)).toBe("Ai 3 lead-uri noi.");
  expect(daySummary(0, "11:30")).toBe("Ai o vizionare la 11:30.");
  expect(daySummary(0, null)).toBe("Nu ai nimic urgent acum.");
  expect(daySummary(1, "09:05")).toBe("Ai un lead nou și o vizionare la 09:05.");
  expect(daySummary(20, null)).toBe("Ai 20 de lead-uri noi.");
});

test("numbers follow the Romanian rule", () => {
  const forms = (label: (n: number) => string) => [1, 2, 19, 20, 21, 100, 101, 119, 120].map(label);
  expect(forms(newLeadsLabel)).toEqual([
    "un lead nou", "2 lead-uri noi", "19 lead-uri noi", "20 de lead-uri noi", "21 de lead-uri noi",
    "100 de lead-uri noi", "101 lead-uri noi", "119 lead-uri noi", "120 de lead-uri noi",
  ]);
  expect(forms(newMatchesLabel)).toEqual([
    "o potrivire nouă", "2 potriviri noi", "19 potriviri noi", "20 de potriviri noi", "21 de potriviri noi",
    "100 de potriviri noi", "101 potriviri noi", "119 potriviri noi", "120 de potriviri noi",
  ]);
});

test("the waiting rows: new leads, then new matches; WhatsApp is no longer among them", () => {
  const now = at(10, 0);
  // The CRM still sends the WhatsApp counts for installed builds; this one does not read them.
  const counts = { newLeads: 3, oldestNewLeadAt: at(9, 48).toISOString(), whatsapp: 2, whatsappConnected: true, newMatches: 3 };
  const rows = waitingRows(counts, now);
  expect(rows.map((r) => r.key)).toEqual(["leads", "matches"]);
  expect(rows.map((r) => r.title)).toEqual(["3 lead-uri noi", "3 potriviri noi"]);
  expect(rows.map((r) => r.subtitle)).toEqual(["cel mai vechi a venit acum 12 minute", "pentru cererile clienților tăi"]);
  expect(rows.map((r) => r.pathname)).toEqual(["/leads", "/clients"]);
  expect(rows.map((r) => r.icon)).toEqual(["userplus", "sparkles"]);
  expect(rows.map((r) => r.tone)).toEqual(["copper", "teal"]);
  expect(waitingRows({ whatsapp: 5, whatsappConnected: true } as never, now)).toEqual([]);
});

test("the waiting rows: only one, or none", () => {
  const now = at(10, 0);
  expect(waitingRows({ newLeads: 0, oldestNewLeadAt: null, newMatches: 1 }, now).map((r) => r.title)).toEqual(["1 potrivire nouă"]);
  expect(waitingRows({ newLeads: 1, oldestNewLeadAt: null, newMatches: 0 }, now)).toMatchObject([{ key: "leads", title: "1 lead nou", subtitle: null }]);
  expect(waitingRows({ newLeads: 0, oldestNewLeadAt: null, newMatches: 0 }, now)).toEqual([]);
});

test("missing values count as zero", () => {
  const now = at(10, 0);
  expect(waitingRows({}, now)).toEqual([]);
  expect(waitingRows({ newLeads: null, oldestNewLeadAt: undefined, newMatches: null }, now)).toEqual([]);
  expect(waitingRows({ newLeads: 2, oldestNewLeadAt: "ieri" }, now)).toMatchObject([{ title: "2 lead-uri noi", subtitle: null }]);
  expect(daySummary(undefined, null)).toBe("Nu ai nimic urgent acum.");
  expect(daySummary(null, "11:30")).toBe("Ai o vizionare la 11:30.");
  expect(daySummary(Number.NaN, undefined)).toBe("Nu ai nimic urgent acum.");
});

const NOW = at(10, 50);

test("without the details the matches row keeps its general wording", () => {
  const rows = waitingRows({ newMatches: 3 }, NOW, { matches: null });
  expect(rows.map((row) => [row.title, row.subtitle])).toEqual([["3 potriviri noi", "pentru cererile clienților tăi"]]);
});

test("the matches row names the request, the client when the request is not at hand, or counts the requests", () => {
  const requests = [{ id: "r1", title: "3 camere, Titan" }];
  const one = matchWaiting([{ requestId: "r1", clientName: "Ioana Model" }], requests);
  expect(one).toEqual({ requests: 1, title: "3 camere, Titan", client: "Ioana Model" });
  expect(waitingRows({ newMatches: 1 }, NOW, { matches: one })[0]?.subtitle).toBe("pentru cererea „3 camere, Titan”");
  expect(waitingRows({ newMatches: 1 }, NOW, { matches: matchWaiting([{ requestId: "r9", clientName: "Ioana Model" }], requests) })[0]?.subtitle).toBe("pentru Ioana Model");
  const two = matchWaiting([{ requestId: "r1", clientName: "Ioana Model" }, { requestId: "r2", clientName: "Radu Test" }, { requestId: "r1", clientName: "Ioana Model" }], requests);
  expect(waitingRows({ newMatches: 3 }, NOW, { matches: two })[0]?.subtitle).toBe("pentru 2 cereri");
  expect(matchWaiting([], requests)).toBeNull();
  expect(matchWaiting(null, requests)).toBeNull();
});

test("the greeting of Acasă is the model's: „Bună” and the first name", () => {
  expect(hello("Andrei Popescu")).toBe("Bună, Andrei");
  expect(hello("  Ana   Exemplu ")).toBe("Bună, Ana");
  expect(hello(null)).toBe("Bună");
  expect(hello("   ")).toBe("Bună");
});
