// CT2: nota de informare GDPR și la închiriere și comodat — textul, regula de anexare, ciornele și PDF-ul.
// Bază de date simulată în memorie, persoane inventate, fără rețea, AI sau e-mailuri.
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fullLayout } from "./cr3-checks";
import { cr3Input } from "./cr3-fixture";
import { ANA, ORG } from "./dp1-fixture";
import {
  GDPR_NOTICE_KINDS, GDPR_NOTICE_NON_PARTY_SWAPS, GDPR_NOTICE_STANDARD_BODY, buildGdprNoticeSnapshot, draftNeedsGdprNotice,
  gdprNoticeForDocument, gdprNoticeSigners, gdprNoticeTemplate, gdprStandardBodyFor, renderGdprNotice, shouldAttachGdprNotice,
} from "./gdpr-notice";
import { ensureDraftGdprNotice } from "./gdpr-notice.server";
import { buildContractPdfWithLayout } from "./pdf.server";
import { contractTemplateVars } from "./template-vars";

const ORG_ID = "org-inventata";
const A4 = "a) intermedierea și întocmirea contractului, la cererea dumneavoastră — art. 6 alin. (1) lit. b) din Regulamentul (UE) 2016/679 („GDPR”);";
const P8 = "Datele de identificare sunt necesare pentru întocmirea contractului; fără ele contractul nu poate fi întocmit.";
type T = { id: string; kind: string; organization_id: string | null; is_active: boolean; body: string };
const standard: T = { id: "std", kind: "gdpr_notice", organization_id: null, is_active: true, body: GDPR_NOTICE_STANDARD_BODY };
const own: T = { id: "own", kind: "gdpr_notice", organization_id: ORG_ID, is_active: true, body: "NOTA AGENTIEI {{agentie.denumire_legala}}. Datele sunt necesare pentru încheierea contractului; fără ele contractul nu poate fi încheiat." };
const vars = { ...contractTemplateVars({ kind: "rent_agreement", org: ORG, client: { role: "landlord", fullName: ANA.fullName }, parties: [], price: null, currency: "EUR", commission: null, viewingProperties: [] }), "contract.data": "15.01.2026" };
const RENT = [{ role: "landlord", cnp: ANA.cnp }, { role: "landlord", cnp: "x" }, { role: "tenant", idSeries: "RX" }, { role: "tenant", idNumber: "123456" }];

describe("textul notei", () => {
  it("la închiriere și comodat se schimbă numai cele două fraze; restul este identic", () => {
    for (const kind of ["rent_agreement", "loan_for_use"]) {
      const body = gdprStandardBodyFor(kind);
      expect(body).toContain(A4);
      expect(body).toContain(`8. Furnizarea datelor. ${P8} Agenția nu ia decizii`);
      const before = GDPR_NOTICE_STANDARD_BODY.split("\n");
      const after = body.split("\n");
      expect(after).toHaveLength(before.length);
      const changed = after.flatMap((line, index) => (line === before[index] ? [] : [index]));
      expect(changed).toHaveLength(2);
      let restored = body;
      for (const [from, to] of GDPR_NOTICE_NON_PARTY_SWAPS) restored = restored.replace(to, from);
      expect(restored).toBe(GDPR_NOTICE_STANDARD_BODY);
    }
  });

  it("nota de la comision, vizionare, reprezentare și rezervare nu se schimbă", () => {
    for (const kind of ["commission", "viewing", "exclusive_representation", "reservation"]) expect(gdprStandardBodyFor(kind)).toBe(GDPR_NOTICE_STANDARD_BODY);
    expect(GDPR_NOTICE_KINDS).toEqual(["commission", "viewing", "exclusive_representation", "rent_agreement", "loan_for_use"]);
    expect(gdprNoticeTemplate("commission", [standard], ORG_ID)).toEqual({ body: GDPR_NOTICE_STANDARD_BODY, templateId: "std" });
  });

  it("nota standard păstrată în baza de date primește aceleași două fraze; șablonul propriu al agenției se folosește așa cum este", () => {
    expect(gdprNoticeTemplate("rent_agreement", [standard], ORG_ID)).toEqual({ body: gdprStandardBodyFor("rent_agreement"), templateId: "std" });
    expect(gdprNoticeTemplate("loan_for_use", [], ORG_ID)).toEqual({ body: gdprStandardBodyFor("loan_for_use"), templateId: null });
    expect(gdprNoticeTemplate("rent_agreement", [standard, own], ORG_ID)).toEqual({ body: own.body, templateId: "own" });
    const snapshot = buildGdprNoticeSnapshot({ kind: "rent_agreement", parties: RENT, templates: [standard, own], orgId: ORG_ID, vars });
    expect(snapshot?.body).toContain("pentru încheierea contractului; fără ele contractul nu poate fi încheiat.");
    expect(snapshot?.body).not.toContain("{{");
  });
});

describe("regula de anexare", () => {
  it("închiriere și comodat: se anexează cu date din act, o semnează toate persoanele, și a doua de pe aceeași parte", () => {
    for (const [kind, parties] of [["rent_agreement", RENT], ["loan_for_use", [{ role: "lender", cnp: ANA.cnp }, { role: "lender" }, { role: "borrower" }, { role: "borrower" }]]] as const) {
      const snapshot = buildGdprNoticeSnapshot({ kind, parties: [...parties], templates: [standard], orgId: ORG_ID, vars })!;
      expect(snapshot.attached).toBe(true);
      expect(snapshot.body).toContain(A4);
      expect(snapshot.body).toContain(P8);
      expect(snapshot.body).toContain("Anexă la contractul încheiat la data de 15.01.2026");
      expect(gdprNoticeForDocument({ kind, data: { gdprNotice: snapshot }, parties: [...parties], signingStarted: false })).toBe(snapshot.body);
      expect(gdprNoticeSigners([...parties])).toHaveLength(4);
    }
  });

  it("fără date din act nota nu se anexează; datele din act nu apar în notă", () => {
    const bare = [{ role: "landlord" }, { role: "tenant" }];
    expect(shouldAttachGdprNotice("rent_agreement", bare)).toBe(false);
    const snapshot = buildGdprNoticeSnapshot({ kind: "rent_agreement", parties: bare, templates: [standard], orgId: ORG_ID, vars })!;
    expect(snapshot.attached).toBe(false);
    expect(gdprNoticeForDocument({ kind: "rent_agreement", data: { gdprNotice: snapshot }, parties: bare, signingStarted: false })).toBeNull();
    const leaky = renderGdprNotice("CNP {{proprietar.cnp}} seria {{proprietar.serie}} nr. {{proprietar.numar}}", { "proprietar.cnp": ANA.cnp, "proprietar.serie": "RX", "proprietar.numar": "123456" });
    expect(leaky).not.toContain(ANA.cnp);
    expect(leaky).not.toMatch(/RX|123456/);
  });
});

/* ------------------------------ ciornele ------------------------------ */

type Row = Record<string, unknown>;
function fakeDb(tables: Record<string, Row[]>) {
  return {
    tables,
    from(table: string) {
      let patch: Row | null = null;
      const filters: ((row: Row) => boolean)[] = [];
      const run = () => {
        const hit = (tables[table] ??= []).filter((row) => filters.every((test) => test(row)));
        if (patch) for (const row of hit) Object.assign(row, patch);
        return hit;
      };
      const chain = {
        select: () => chain, order: () => chain, or: () => chain,
        update: (values: Row) => { patch = values; return chain; },
        eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return chain; },
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (value: { data: Row[]; error: null }) => unknown) => resolve({ data: run(), error: null }),
      };
      return chain;
    },
  };
}
const deps = { decrypt: (value: string | null | undefined) => value ?? null, today: () => "02.01.2027" };
function world(contract: Row, org: Row = { id: ORG_ID, ...ORG }, templates: Row[] = [standard]) {
  const row = { id: "c1", organization_id: ORG_ID, kind: "rent_agreement", status: "draft", body: "TEXTUL CONTRACTULUI", data: { signingDate: "15.01.2026", rental: { rooms: 2 } } as unknown, ...contract };
  return {
    row,
    db: fakeDb({
      contracts: [row], organizations: [org], contract_templates: templates,
      contract_parties: [
        { id: "p1", contract_id: "c1", role: "landlord", full_name: "Ana Exemplu", cnp_enc: ANA.cnp, sign_order: 1 },
        { id: "p2", contract_id: "c1", role: "tenant", full_name: "Ion Fictiv", cnp_enc: null, sign_order: 2 },
      ],
    }),
  };
}

describe("contractele existente", () => {
  it("ciorna de închiriere fără notă o primește la reîmprospătare, cu cele două fraze și cu data contractului; textul contractului rămâne", async () => {
    const { db, row } = world({});
    expect(draftNeedsGdprNotice(row)).toBe(true);
    const next = await ensureDraftGdprNotice(db, row, deps);
    const saved = (next.data as { gdprNotice: { body: string; attached: boolean; templateId: string | null }; rental: unknown; signingDate: string });
    expect(saved.gdprNotice.attached).toBe(true);
    expect(saved.gdprNotice.templateId).toBe("std");
    expect(saved.gdprNotice.body).toContain(A4);
    expect(saved.gdprNotice.body).toContain(P8);
    expect(saved.gdprNotice.body).toContain("Anexă la contractul încheiat la data de 15.01.2026");
    expect(saved.gdprNotice.body).toContain(ORG.legal_name);
    expect(saved.gdprNotice.body).not.toContain(ANA.cnp);
    expect(saved.rental).toEqual({ rooms: 2 });
    expect(db.tables["contracts"]![0]!["body"]).toBe("TEXTUL CONTRACTULUI");
    // A doua reîmprospătare nu mai schimbă nimic.
    expect(draftNeedsGdprNotice(next)).toBe(false);
    expect(await ensureDraftGdprNotice(db, next, deps)).toBe(next);
  });

  it("comodatul la fel; șablonul propriu al agenției intră așa cum este", async () => {
    const { db, row } = world({ kind: "loan_for_use" }, undefined, [standard, own]);
    const next = await ensureDraftGdprNotice(db, row, deps);
    expect((next.data as { gdprNotice: { body: string; templateId: string } }).gdprNotice).toMatchObject({ templateId: "own", body: expect.stringContaining("NOTA AGENTIEI") });
  });

  it.each(["pending_signature", "partially_signed", "signed", "cancelled"])("contractul %s nu se schimbă și nu primește nota", async (status) => {
    const { db, row } = world({ status });
    const before = JSON.stringify(db.tables["contracts"]);
    expect(draftNeedsGdprNotice(row)).toBe(false);
    expect(await ensureDraftGdprNotice(db, row, deps)).toBe(row);
    expect(JSON.stringify(db.tables["contracts"])).toBe(before);
    expect(gdprNoticeForDocument({ kind: "rent_agreement", data: row.data, parties: [{ role: "landlord", cnp: ANA.cnp }], signingStarted: status !== "pending_signature" })).toBeNull();
  });

  it("nu se atinge: alt tip, ciorna care are deja nota, ciorna în două limbi, agenția fără datele tipărite în notă, contractul trimis între timp", async () => {
    for (const change of [
      { kind: "commission" }, { data: { gdprNotice: { body: "NOTA VECHE", templateId: null, attached: true } } },
      { data: { secondLanguage: "en", translation: { body: { paragraphs: [] } } } },
    ]) {
      const { db, row } = world(change);
      const before = JSON.stringify(db.tables["contracts"]);
      expect(await ensureDraftGdprNotice(db, row, deps)).toBe(row);
      expect(JSON.stringify(db.tables["contracts"])).toBe(before);
    }
    const noCui = world({}, { id: ORG_ID, ...ORG, cui: null });
    expect(await ensureDraftGdprNotice(noCui.db, noCui.row, deps)).toBe(noCui.row);
    // Ciorna citită ca ciornă, dar trimisă la semnat înainte de scriere: scrierea este condiționată de stare.
    const raced = world({});
    const stale = { ...raced.row };
    raced.db.tables["contracts"]![0]!["status"] = "pending_signature";
    expect(await ensureDraftGdprNotice(raced.db, stale, deps)).toBe(stale);
    expect((raced.db.tables["contracts"]![0]!["data"] as Row)["gdprNotice"]).toBeUndefined();
  });
});

/* -------------------------------- PDF --------------------------------- */

describe("PDF-ul", () => {
  it.each([[1, 2], [2, 4]] as const)("închiriere cu %s persoană/persoane pe parte: nota la final, cu frazele noi și semnătura de primire a fiecăruia", async (persons, signers) => {
    const input = await cr3Input({ kind: "rent_agreement", persons, bilingual: false, signed: true, items: null });
    const body = renderGdprNotice(gdprStandardBodyFor("rent_agreement"), vars);
    const result = await buildContractPdfWithLayout({ ...input, gdprNotice: { body, signers: gdprNoticeSigners(input.parties) } });
    const layout = fullLayout(result);
    const notice = layout.notice!;
    expect(notice.slots).toHaveLength(signers);
    expect(notice.firstPage).toBeGreaterThan(0);
    expect(notice.receipt.page).toBe(layout.pageCount - 1);
    const onNotice = layout.texts.filter((item) => item.page >= notice.firstPage).map((item) => item.text).join(" ").replace(/\s+/g, " ");
    expect(onNotice).toContain("intermedierea și întocmirea contractului, la cererea dumneavoastră");
    expect(onNotice).toContain("fără ele contractul nu poate fi întocmit");
    expect(onNotice).not.toContain("încheierea și executarea contractului");
    const under = layout.texts.filter((item) => item.page === notice.receipt.page && item.y < notice.receipt.bottom).map((item) => item.text);
    expect(under).toContain("PROPRIETAR");
    expect(under).toContain("CHIRIAȘ");
    expect(under).toContain("Ana Exemplu");
    expect(under).toContain("Ion Fictiv");
    const out = process.env["CT2_OUT"];
    if (out) { mkdirSync(out, { recursive: true }); writeFileSync(`${out}/contract-inchiriere-inventat-${persons === 1 ? "o-persoana" : "doua-persoane"}-pe-parte.pdf`, result.bytes); }
  }, 60_000);

  it("comodat: nota la final, semnată de comodant și comodatar", async () => {
    const input = await cr3Input({ kind: "loan_for_use", persons: 1, bilingual: false, signed: false });
    const body = renderGdprNotice(gdprStandardBodyFor("loan_for_use"), vars);
    const layout = fullLayout(await buildContractPdfWithLayout({ ...input, gdprNotice: { body, signers: gdprNoticeSigners(input.parties) } }));
    expect(layout.notice!.slots).toHaveLength(2);
    const under = layout.texts.filter((item) => item.page === layout.notice!.receipt.page && item.y < layout.notice!.receipt.bottom).map((item) => item.text);
    expect(under).toContain("COMODANT");
    expect(under).toContain("COMODATAR");
  }, 60_000);
});
