// MB8 — the ACP rules on the phone, with invented analyses: what the list asks for, the counts, the sources of the
// form, the cost said on the „Verificare AI” button, one request at a time, the reports of a version, the words for a
// failed load, the row in „Mai mult” and the demonstration data. Nothing here computes a price.
import { expect, mock, test } from "bun:test";

import { acpListInput, acpLock, acpOtherReportsLine, acpOverride, acpProblem, acpReportsOf, acpReviewLabel, acpShareText, acpSourcesInput, acpTone, acpTotal, toggleAcpSource } from "./acp";
import { GRID_GROUPS } from "./home-grid";
mock.module("expo-asset", () => ({ Asset: { fromModule: (file: { default: string }) => ({ uri: file.default }) } }));
Bun.plugin({
  name: "picture-paths",
  setup(build) {
    build.onLoad({ filter: /\.(jpe?g|png)$/ }, ({ path }) => ({ exports: { default: path }, loader: "object" }));
  },
});
const sample = await import("./sample-data");

test("„ACP” stă în grila de pe Acasă, la „Piață și marketing”, ca în meniul site-ului", () => {
  const group = GRID_GROUPS.find((g) => g.title === "Piață și marketing");
  expect(group?.items.find((row) => row.key === "acp")).toMatchObject({ label: "ACP", pathname: "/acp" });
});

test("lista cere doar ce e completat", () => {
  expect(acpListInput("", 0)).toEqual({});
  expect(acpListInput("  florești ", 30, "p1")).toEqual({ q: "florești", offset: 30, propertyId: "p1" });
  expect(acpListInput("x".repeat(150), 0).q).toHaveLength(100);
});

test("numărul de analize se acordă", () => {
  expect([0, 1, 2, 19, 20, 100, 101, 121].map(acpTotal)).toEqual(["Nicio analiză", "1 analiză", "2 analize", "19 analize", "20 de analize", "100 de analize", "101 analize", "121 de analize"]);
});

test("culorile etichetelor: avertismentul e auriul aplicației, o culoare necunoscută rămâne neutră", () => {
  expect(["success", "info", "danger", "warning", "neutral", "__unknown__", "mov"].map(acpTone)).toEqual(["success", "info", "danger", "primary", "neutral", "neutral", "neutral"]);
});

test("un buton pe care aplicația nu îl cunoaște nu trimite nimic", () => {
  expect(["include", "exclude", "auto", "sterge", "__unknown__"].map(acpOverride)).toEqual(["include", "exclude", "auto", null, null]);
});

test("sursele pleacă toate, bifate sau nu, ca pe site", () => {
  const sources = [{ key: "own_properties" }, { key: "collaboration" }, { key: "portal" }];
  expect(acpSourcesInput(sources, new Set())).toEqual({ own_properties: true, collaboration: true, portal: true });
  const off = toggleAcpSource(new Set(), "portal");
  expect(acpSourcesInput(sources, off)).toEqual({ own_properties: true, collaboration: true, portal: false });
  expect(acpSourcesInput(sources, toggleAcpSource(off, "portal"))).toEqual({ own_properties: true, collaboration: true, portal: true });
});

test("costul verificării AI se spune pe buton, înainte de apăsare", () => {
  expect(acpReviewLabel({ label: "Verificare AI", cost: 2 }, false)).toBe("Verificare AI · 2 credite");
  expect(acpReviewLabel({ label: "Verificare AI", cost: 1 }, false)).toBe("Verificare AI · 1 credit");
  expect(acpReviewLabel({ label: "Verificare AI", cost: 2 }, true)).toBe("Se verifică…");
});

test("o apăsare repetată nu pornește a doua cerere", () => {
  const lock = acpLock();
  expect([lock.take(), lock.take(), lock.take()]).toEqual([true, false, false]);
  lock.free();
  expect(lock.take()).toBe(true);
});

test("rapoartele versiunii alese și câte au celelalte", () => {
  const report = (id: string, analysisId: string) => ({ id, analysisId, title: "", line: "", error: null, stateLabel: "", tone: "", hasFile: true });
  const all = [report("1", "v2"), report("2", "v1"), report("3", "v2"), report("4", "v0")];
  expect(acpReportsOf(all, "v2").mine.map((r) => r.id)).toEqual(["1", "3"]);
  expect(acpReportsOf(all, "v2").others).toBe(2);
  expect(acpOtherReportsLine(0)).toBeNull();
  expect(acpOtherReportsLine(1)).toBe("Alte versiuni ale acestei analize au 1 raport generat; schimbă versiunea pentru a-l deschide.");
  expect(acpOtherReportsLine(2)).toBe("Alte versiuni ale acestei analize au 2 rapoarte generate; schimbă versiunea pentru a le deschide.");
  expect(acpShareText("ACP · Apartament", "https://fisiere.test/r.pdf")).toBe("ACP · Apartament\nhttps://fisiere.test/r.pdf");
});

test("o încărcare eșuată spune ce s-a întâmplat, cu propoziția serverului când există", () => {
  expect(acpProblem("offline", "list")).toMatchObject({ title: "Fără internet", retry: true });
  expect(acpProblem("access", "list", "Contul agenției tale este suspendat.")).toMatchObject({ title: "Nu ai acces", message: "Contul agenției tale este suspendat.", retry: false });
  expect(acpProblem("missing", "analysis")).toMatchObject({ kind: "gone", title: "Analiza nu mai există", retry: false });
  expect(acpProblem("server", "reports").title).toBe("Rapoartele nu au putut fi încărcate");
  expect(acpProblem("conflict", "versions", "Proprietatea este arhivată.")).toMatchObject({ title: "Versiunile nu au putut fi încărcate", message: "Proprietatea este arhivată." });
});

test("datele demonstrative: listă, căutare, analiză nouă", () => {
  const page = sample.sampleAcpList("", 0);
  expect(page.total).toBe(3);
  expect(page.analyses[0]).toMatchObject({ statusLabel: "Finalizată", value: "120.400 EUR" });
  expect(sample.sampleAcpList("casă", 0).analyses.map((a) => a.title)).toEqual(["ACP · Casă cu grădină, Centru"]);
  const form = sample.sampleAcpForm("", null);
  expect(form.properties).toHaveLength(3);
  expect(form.sources.map((s) => s.name)).toEqual(["Proprietățile mele", "Colaborare", "Portaluri"]);
  expect(sample.sampleAcpForm("garsonieră", null).properties).toHaveLength(1);
  expect(sample.sampleAcpForm("", form.properties[2]!.id).properties[0]?.id).toBe(form.properties[2]!.id);
  const created = sample.sampleAcpCreate();
  expect(created.message).toBe("Analiză finalizată");
  expect(sample.sampleAcpList("", 0).analyses[0]?.id).toBe(created.id);
});

test("datele demonstrative: rezultat, date insuficiente, excludere, verificare, versiuni, raport", () => {
  const first = sample.sampleAcpList("parcul", 0).analyses[0]!.id;
  const detail = sample.sampleAcp(first);
  expect(detail.result[0]).toMatchObject({ value: "120.400 EUR", hint: "interval 114.000 EUR – 126.500 EUR", strong: true });
  expect(detail.review).toMatchObject({ cost: 2, canRun: true });
  expect(detail.comparables.filter((c) => c.selected)).toHaveLength(3);
  const thin = sample.sampleAcp(sample.sampleAcpList("casă", 0).analyses[0]!.id);
  expect(thin.notice).toContain("Nu există suficiente comparabile");
  expect(thin.result.map((r) => r.value)).toEqual(["—", "—", "—", "—"]);
  expect(thin.review?.canRun).toBe(false);

  expect(sample.sampleAcpOverride("c", "exclude").message).toBe("Comparabil actualizat");
  const excluded = sample.sampleAcp(first).comparables.find((c) => c.key === "c")!;
  expect(excluded.selected).toBe(false);
  expect(excluded.badges.map((b) => b.label)).toContain("Exclus manual");
  expect(excluded.actions.map((a) => a.label)).toEqual(["Include", "Revino la automat"]);
  sample.sampleAcpOverride("c", "auto");
  expect(sample.sampleAcp(first).comparables.find((c) => c.key === "c")).toMatchObject({ selected: true });

  expect(sample.sampleAcpReview().ok).toBe(true);
  const reviewed = sample.sampleAcp(first);
  expect(reviewed.comparablesNote).toContain("1 suspecte");
  expect(reviewed.comparables.find((c) => c.key === "c")).toMatchObject({ suspect: true });
  expect(sample.sampleAcpRerun().message).toBe("Analiză recalculată");
  expect(sample.sampleAcp(first).comparables.some((c) => c.suspect)).toBe(false);

  const versions = sample.sampleAcpVersions(first);
  expect(versions.versions.map((v) => [v.title, v.current])).toEqual([["Versiunea 2", true], ["Versiunea 1", false]]);
  expect(versions.historic).toBeNull();
  expect(sample.sampleAcpVersions(versions.versions[1]!.id).historic).toContain("snapshot istoric");
  expect(sample.sampleAcpNewVersion()).toEqual({ id: first, ok: true, message: "Versiunea 3 a fost creată" });
  expect(sample.sampleAcpVersions(first).versions).toHaveLength(3);

  expect(sample.sampleAcpReports(first).reports).toHaveLength(0);
  expect(sample.sampleAcpReport(first).message).toBe("Raport generat");
  const reports = sample.sampleAcpReports(first);
  expect(reports.reports[0]).toMatchObject({ analysisId: first, title: "Raport nr. 1 · versiunea 3", stateLabel: "Disponibil", hasFile: true });
  expect(reports.versions[0]?.label).toContain("(curentă)");
  expect(sample.sampleAcpReportUrl().url).toMatch(/^https:\/\//);
});
