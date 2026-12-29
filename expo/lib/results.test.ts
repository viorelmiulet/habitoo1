// MB9 — the rules of Comisioane, Obiective and Rapoarte on the phone, with invented data: the rows in „Mai mult”, what
// the lists and reports ask for, what a save sends (one key, so a repeated save makes no second record), the colours,
// the bar widths, the words for a failed load and the demonstration data. Nothing here adds money up.
import { expect, test } from "bun:test";

import { GRID_GROUPS } from "./home-grid";
import {
  ALL, asCommissionStatus, asCurrency, barWidth, commissionDirty, commissionFilterCount, commissionListInput, commissionReportInput, commissionSaveInput, customReady, dayDate, dayOrNone,
  DEFAULT_REPORT_FILTERS, findGoal, goalDraft, goalSaveInput, isoDay, NO_COMMISSION_FILTERS, reportsInput, resultsProblem, resultTone, saveLock, withAll,
} from "./results";
import { SAMPLE_COMMISSION_IDS, sampleCommission, sampleCommissionForm, sampleCommissionReport, sampleCommissions, sampleCommissionSave, sampleCommissionStatus, sampleGoals, sampleGoalSave, sampleReports } from "./sample-results";

test("„Comisioane”, „Rapoarte” și „Obiective” stau în grila de pe Acasă, la „Cont”, în ordinea din meniul site-ului", () => {
  const group = GRID_GROUPS.find((g) => g.title === "Cont");
  expect(group?.items.slice(0, 3).map((r) => [r.key, r.label, r.pathname])).toEqual([["commissions", "Comisioane", "/commissions"], ["reports", "Rapoarte", "/reports"], ["goals", "Obiective", "/goals"]]);
});

test("lista de comisioane cere doar filtrele puse; o dată scrisă pe jumătate nu e filtru", () => {
  expect(commissionListInput(NO_COMMISSION_FILTERS, "EUR", 0)).toEqual({});
  expect(commissionListInput({ from: "2026-12-01", to: "2026-12-3", agent: "a1", kind: "rent", ptype: ALL, status: "pending" }, "RON", 30)).toEqual({ from: "2026-12-01", agent: "a1", kind: "rent", status: "pending", currency: "RON", offset: 30 });
  expect([dayOrNone("2026-12-31"), dayOrNone(" 2026-02-10 "), dayOrNone("2026-13-40"), dayOrNone("31.12.2026"), dayOrNone("")]).toEqual(["2026-12-31", "2026-02-10", "", "", ""]);
  expect(commissionFilterCount(NO_COMMISSION_FILTERS, true)).toBe(0);
  expect(commissionFilterCount({ ...NO_COMMISSION_FILTERS, from: "2026-12-01", to: "2026-1", agent: "a1", status: "collected" }, true)).toBe(3);
  expect(commissionFilterCount({ ...NO_COMMISSION_FILTERS, agent: "a1" }, false)).toBe(0);
  expect(withAll([{ value: "sale", label: "Vânzare" }])).toEqual([{ value: ALL, label: "Toate" }, { value: "sale", label: "Vânzare" }]);
});

test("zilele se scriu și se citesc fără să alunece cu fusul orar", () => {
  expect(isoDay(dayDate("2026-12-31"))).toBe("2026-12-31");
  expect(isoDay(dayDate("2026-01-01"))).toBe("2026-01-01");
  const today = new Date(2026, 11, 28, 9);
  expect(isoDay(dayDate("", today))).toBe("2026-12-28");
  expect([asCurrency("RON"), asCurrency("EUR"), asCurrency("USD")]).toEqual(["RON", "EUR", "EUR"]);
});

const values = sampleCommissionForm({}).values;
test("salvarea unui comision nou pleacă cu cheia formularului; modificarea, cu id-ul", () => {
  const fresh = commissionSaveInput({ id: null, key: "k1", isAdmin: true }, { ...values, transactionValue: " 90000 ", status: "pending", collectedAt: "2026-12-20" });
  expect("input" in fresh && fresh.input).toMatchObject({ key: "k1", values: { transactionValue: "90000", status: "pending", collectedAt: "" } });
  expect("input" in fresh && "id" in fresh.input).toBe(false);
  const edit = commissionSaveInput({ id: "c1", key: null, isAdmin: false }, { ...values, agentId: "", status: "collected", collectedAt: "2026-12-20" });
  expect("input" in edit && edit.input).toMatchObject({ id: "c1", values: { status: "collected", collectedAt: "2026-12-20" } });
  expect("input" in edit && "key" in edit.input).toBe(false);
});

test("ce lipsește se spune înainte de trimitere; o alegere necunoscută nu se trimite", () => {
  expect(commissionSaveInput({ id: null, key: "k", isAdmin: true }, { ...values, agentId: "" })).toEqual({ problem: "Alege agentul." });
  expect(commissionSaveInput({ id: null, key: "k", isAdmin: false }, { ...values, transactionDate: "ieri" })).toEqual({ problem: "Alege data tranzacției." });
  expect(commissionSaveInput({ id: null, key: "k", isAdmin: false }, { ...values, payer: "__unknown__" })).toEqual({ problem: "Actualizează aplicația pentru a salva acest comision." });
  expect([asCommissionStatus("collected"), asCommissionStatus("__unknown__")]).toEqual(["collected", null]);
  expect(commissionDirty(values, { ...values })).toBe(false);
  expect(commissionDirty(values, { ...values, notes: "x" })).toBe(true);
});

test("o singură salvare o dată", () => {
  const lock = saveLock();
  expect([lock.take(), lock.take()]).toEqual([true, false]);
  lock.free();
  expect(lock.take()).toBe(true);
});

test("obiectivul: ciorna, verificările și ce se trimite", () => {
  const goals = sampleGoals();
  expect(goalDraft(goals, null)).toEqual({ metric: "leads", target: "10", period: "2026-12", userId: "", progress: "" });
  const goal = findGoal(goals, goals.periods[0]?.goals[1]?.id);
  expect(goal && goalDraft(goals, goal)).toMatchObject({ metric: "viewings", target: "12", progress: "2" });
  expect(findGoal(goals, "lipsă")).toBeNull();
  expect(goalSaveInput(goals, null, { metric: "leads", target: "10", period: "2026-13", userId: "", progress: "" })).toEqual({ problem: "Perioada se scrie AAAA-LL, de exemplu 2026-12." });
  expect(goalSaveInput(goals, null, { metric: "leads", target: " ", period: "2026-12", userId: "", progress: "" })).toEqual({ problem: "Scrie ținta." });
  expect(goalSaveInput({ key: "k9" }, null, { metric: "leads", target: "15", period: "2027-01", userId: "u1", progress: "4" })).toEqual({ input: { key: "k9", metric: "leads", target: "15", period: "2027-01", userId: "u1" } });
  expect(goalSaveInput({ key: "k9" }, "g1", { metric: "leads", target: "15", period: "2027-01", userId: "", progress: "4" })).toEqual({ input: { id: "g1", progress: "4", metric: "leads", target: "15", period: "2027-01", userId: "" } });
});

test("rapoartele cer perioada și filtrele alese; intervalul la alegere așteaptă ambele date", () => {
  expect(reportsInput(DEFAULT_REPORT_FILTERS)).toEqual({});
  expect(reportsInput({ period: "custom", from: "2026-11-01", to: "2026-11-30", agentId: "a1", source: "storia", txKind: "rent" })).toEqual({ period: "custom", from: "2026-11-01", to: "2026-11-30", agentId: "a1", source: "storia", txKind: "rent" });
  expect(reportsInput({ ...DEFAULT_REPORT_FILTERS, period: "__unknown__" })).toEqual({});
  expect([customReady("month", "", ""), customReady("custom", "2026-11-01", ""), customReady("custom", "2026-11-01", "2026-11-30")]).toEqual([true, false, true]);
  expect(commissionReportInput({ preset: "month", from: "", to: "", agent: ALL, currency: "EUR" })).toEqual({});
  expect(commissionReportInput({ preset: "year", from: "2026-01-01", to: "2026-02-01", agent: "a1", currency: "RON" })).toEqual({ preset: "year", agent: "a1", currency: "RON" });
  expect(commissionReportInput({ preset: "custom", from: "2026-01-01", to: "2026-02-01", agent: ALL, currency: "EUR" })).toEqual({ preset: "custom", from: "2026-01-01", to: "2026-02-01" });
});

test("culorile și lățimile barelor rămân în limitele aplicației", () => {
  expect(["warning", "success", "primary", "info", "danger", "neutral", "__unknown__"].map(resultTone)).toEqual(["primary", "success", "primary", "info", "danger", "neutral", "neutral"]);
  expect([barWidth(-5), barWidth(33.4), barWidth(250), barWidth(Number.NaN)]).toEqual([0, 33, 100, 0]);
});

test("o încărcare eșuată se spune în română, fără text tehnic", () => {
  expect(resultsProblem("offline", "reports")).toMatchObject({ title: "Fără internet", retry: true });
  expect(resultsProblem("access", "commissions", "Contul agenției este suspendat.")).toMatchObject({ title: "Nu ai acces", message: "Contul agenției este suspendat.", retry: false });
  expect(resultsProblem("missing", "commission")).toMatchObject({ title: "Comisionul nu mai există", retry: false });
  expect(resultsProblem("server", "goals")).toEqual({ kind: "server", title: "Obiectivele nu au putut fi încărcate", message: "Încearcă din nou peste câteva momente.", retry: true });
});

test("datele demonstrative: listă, două monede, stare schimbată și salvare repetată", () => {
  const eur = sampleCommissions(NO_COMMISSION_FILTERS, "EUR", 0);
  expect(eur.commissions).toHaveLength(4);
  expect(eur.totals.lines[0]).toEqual({ label: "Comision agenție", value: "9.200 EUR" });
  expect(sampleCommissions(NO_COMMISSION_FILTERS, "RON", 0).commissions[0]?.agency).toBe("17.892 RON");
  expect(sampleCommissions({ ...NO_COMMISSION_FILTERS, status: "cancelled" }, "EUR", 0).total).toBe(1);
  expect(sampleCommission(SAMPLE_COMMISSION_IDS.house)).toMatchObject({ editable: false, statuses: [] });
  sampleCommissionStatus(SAMPLE_COMMISSION_IDS.studio, "collected", "2026-12-28");
  expect(sampleCommission(SAMPLE_COMMISSION_IDS.studio)).toMatchObject({ status: "collected", collectedAt: "2026-12-28" });
  sampleCommissionStatus(SAMPLE_COMMISSION_IDS.studio, "pending", "");
  const form = sampleCommissionForm({ contractId: "c" });
  expect(form).toMatchObject({ id: null, propertyLabel: "HB-204 Apartament 2 camere, Parcul Teilor", contactLabel: "Maria Ionescu" });
  const ready = commissionSaveInput(form, { ...form.values, agentAmount: "900" });
  if (!("input" in ready)) throw new Error("formularul demonstrativ trebuie să poată fi salvat");
  expect(sampleCommissionSave(ready.input).repeated).toBe(false);
  expect(sampleCommissionSave(ready.input).repeated).toBe(true);
  expect(sampleCommissions(NO_COMMISSION_FILTERS, "EUR", 0).total).toBe(5);
});

test("datele demonstrative: raport cu și fără date, obiective, rapoarte", () => {
  expect(sampleCommissionReport({ preset: "week", currency: "EUR" })).toMatchObject({ empty: "Niciun comision în perioada aleasă." });
  expect(sampleCommissionReport({ preset: "year", currency: "RON" }).monthly.rows).toHaveLength(3);
  const before = sampleGoals();
  expect(before.periods.map((p) => p.label)).toEqual(["decembrie 2026", "noiembrie 2026"]);
  const input = goalSaveInput(before, null, { metric: "new_properties", target: "6", period: "2027-01", userId: "", progress: "" });
  if (!("input" in input)) throw new Error("obiectivul demonstrativ trebuie să poată fi salvat");
  expect([sampleGoalSave(input.input).repeated, sampleGoalSave(input.input).repeated]).toEqual([false, true]);
  expect(sampleGoals().periods[0]).toMatchObject({ label: "ianuarie 2027", count: "1 obiectiv" });
  expect(sampleReports(DEFAULT_REPORT_FILTERS).kpis.map((k) => k.label)).toEqual(["Proprietăți active", "Lead-uri noi", "Rată conversie", "Vândute / Închiriate"]);
  expect(sampleReports({ ...DEFAULT_REPORT_FILTERS, period: "custom", from: "2020-01-01", to: "2020-01-31" }).weeks.empty).toBe("Nicio activitate în perioada aleasă.");
});
