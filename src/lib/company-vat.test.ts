// TV2: starea de plătitor de TVA și forma în care se arată și se tipărește CUI-ul. Firme inventate, fără rețea.
import { describe, expect, it } from "vitest";
import { buildOrgSyncPatch, companyStatePatch, parseAnafResponse, type CompanyInfo } from "./company-lookup";
import { companyIdLines, cuiDigits, orgPrintedCui, printedCui, sameCui, vatChangeText, vatLines, vatPayerText } from "./company-vat";
import { agencyForPdf, agencySnapshot } from "./contracts/agency-snapshot";
import { agencySeat } from "./contracts/printed";
import { contractTemplateVars } from "./contracts/template-vars";
import { buildAcpReportModel } from "./acp/report/model";
import { toMobileAgencySettings } from "./mobile-admin";
import { companyDetailsValues } from "./registration-request-anaf";

const CUI = "99000174";
const NOW = new Date("2027-03-01T01:05:00.000Z");

describe("CUI-ul afișat și tipărit", () => {
  it("plătitor: cu „RO”, o singură dată, și când valoarea îl are deja", () => {
    for (const saved of [CUI, `RO${CUI}`, `ro${CUI}`, `RO ${CUI}`, ` RO${CUI} `]) expect(printedCui(saved, true), saved).toBe(`RO${CUI}`);
  });
  it("neplătitor: fără „RO”, și când valoarea îl are", () => {
    for (const saved of [CUI, `RO${CUI}`, `RO ${CUI}`]) expect(printedCui(saved, false), saved).toBe(CUI);
  });
  it("necunoscut: exact cum este salvat, ca până acum", () => {
    expect(printedCui(CUI, null)).toBe(CUI);
    expect(printedCui(`RO${CUI}`, null)).toBe(`RO${CUI}`);
    expect(printedCui(`RO${CUI}`, undefined)).toBe(`RO${CUI}`);
  });
  it("gol rămâne gol; o valoare care nu este un CUI rămâne neatinsă", () => {
    expect(printedCui(null, true)).toBeNull();
    expect(printedCui("  ", true)).toBeNull();
    expect(printedCui("în curs", true)).toBe("în curs");
  });
  it("TV3: un singur „CIF”, cu „RO” la plătitor, fără la neplătitor și cum este salvat la neverificat; fără rând „Cod TVA”", () => {
    expect(companyIdLines({ cui: CUI, company_vat_payer: true })).toEqual([{ label: "CIF", value: `RO${CUI}` }, { label: "Plătitor de TVA", value: "Da" }]);
    expect(companyIdLines({ cui: `RO${CUI}`, company_vat_payer: true })[0]).toEqual({ label: "CIF", value: `RO${CUI}` });
    expect(companyIdLines({ cui: `RO${CUI}`, company_vat_payer: false })).toEqual([{ label: "CIF", value: CUI }, { label: "Plătitor de TVA", value: "Nu" }]);
    expect(companyIdLines({ cui: CUI, company_vat_payer: null })).toEqual([{ label: "CIF", value: CUI }, { label: "Plătitor de TVA", value: "Neverificat" }]);
    expect(companyIdLines({ cui: `RO${CUI}` })).toEqual([{ label: "CIF", value: `RO${CUI}` }, { label: "Plătitor de TVA", value: "Neverificat" }]);
    expect(companyIdLines({ cui: null })).toEqual([{ label: "Plătitor de TVA", value: "Neverificat" }]);
  });
  it("„RO…” și cifrele sunt același CUI", () => {
    expect(cuiDigits(`RO ${CUI}`)).toBe(CUI);
    expect(sameCui(`RO${CUI}`, CUI)).toBe(true);
    expect(sameCui(CUI, Number(CUI))).toBe(true);
    expect(sameCui(`RO${CUI}`, "RO11111111")).toBe(false);
    expect(sameCui(null, null)).toBe(false);
    expect(sameCui("", CUI)).toBe(false);
  });
});

describe("Setări → Agenție, SuperAdmin și telefon: aceleași rânduri", () => {
  it("Da / Nu / Neverificat", () => {
    expect([vatPayerText(true), vatPayerText(false), vatPayerText(null), vatPayerText(undefined)]).toEqual(["Da", "Nu", "Neverificat", "Neverificat"]);
  });
  it("rândul „Plătitor de TVA” este singur; codul cu „RO” este chiar CIF-ul", () => {
    expect(vatLines({ cui: CUI, company_vat_payer: true })).toEqual([{ label: "Plătitor de TVA", value: "Da" }]);
    expect(vatLines({ cui: CUI, company_vat_payer: false })).toEqual([{ label: "Plătitor de TVA", value: "Nu" }]);
    expect(vatLines({ cui: CUI, company_vat_payer: null })).toEqual([{ label: "Plătitor de TVA", value: "Neverificat" }]);
    expect(vatLines({ cui: CUI })).toEqual([{ label: "Plătitor de TVA", value: "Neverificat" }]);
  });
  it("telefon: „CIF” (cu „RO” la plătitor), „Plătitor de TVA” și sediul social complet, o singură dată", () => {
    const lines = (payer: boolean | null, cui = CUI, extra: Record<string, string> = {}) => toMobileAgencySettings({ org: { cui, company_vat_payer: payer, ...extra }, series: [], logoUrl: null, canEdit: true }).groups[0]!.lines;
    expect(lines(true)).toEqual([{ label: "CIF", value: `RO${CUI}` }, { label: "Plătitor de TVA", value: "Da" }]);
    expect(lines(true, `RO${CUI}`)).toEqual([{ label: "CIF", value: `RO${CUI}` }, { label: "Plătitor de TVA", value: "Da" }]);
    expect(lines(false, `RO${CUI}`)).toEqual([{ label: "CIF", value: CUI }, { label: "Plătitor de TVA", value: "Nu" }]);
    expect(lines(null)).toEqual([{ label: "CIF", value: CUI }, { label: "Plătitor de TVA", value: "Neverificat" }]);
    // Sediul complet de la ANAF, chiar dacă orașul biroului este altul.
    const seat = "Str. Născocită, nr. 35BIS, camera 1, sat Valea Fictivă, com. Poiana Demo, jud. Ilfov";
    expect(lines(false, CUI, { registered_seat: seat, registered_address: "Str. Născocită, nr. 35BIS, camera 1", city: "București", county: "Ilfov" }))
      .toEqual([{ label: "CIF", value: CUI }, { label: "Plătitor de TVA", value: "Nu" }, { label: "Sediul social", value: seat }]);
    // Fără sediu complet încă: valoarea veche, fără adresa biroului.
    expect(lines(false, CUI, { registered_address: "Str. Plăsmuită, nr. 8", city: "Cluj-Napoca", county: "Cluj" })[2]).toEqual({ label: "Sediul social", value: "Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj" });
  });
  it("SuperAdmin, cerere cu agenție: starea și sediul complet ale agenției", () => {
    const organization = { registered_address: "Str. Rezervelor, nr. 56", city: "Dudu, com. Chiajna", county: "Ilfov", postal_code: "077040", company_status: "activa", company_inactive_since: null, company_verified_at: null, company_vat_payer: true };
    expect(companyDetailsValues({ organization, request: {}, cache: null })).toMatchObject({ vatPayer: true, fullSeat: "Str. Rezervelor, nr. 56, Dudu, com. Chiajna, jud. Ilfov" });
    expect(companyDetailsValues({ organization: { ...organization, company_vat_payer: null }, request: {}, cache: null }).vatPayer).toBeNull();
  });
  it("SuperAdmin, cerere fără agenție: din căutarea ANAF păstrată; fără ea, neverificat", () => {
    const found = { address: "Str. Plăsmuită, nr. 8", city: "Cluj-Napoca", county: "Cluj", vatPayer: false };
    expect(companyDetailsValues({ organization: null, request: {}, cache: { found: true, result: found } })).toMatchObject({ vatPayer: false, fullSeat: "Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj" });
    // TV3: cu agenție, sediul complet salvat de la ANAF are prioritate față de orașul biroului.
    const office = { registered_seat: "Str. Născocită, nr. 5, sat Valea Fictivă, com. Poiana Demo, jud. Ilfov", registered_address: "Str. Născocită, nr. 5", city: "Bucuresti", county: "Ilfov", postal_code: "066040", company_status: "activa", company_inactive_since: null, company_verified_at: null };
    expect(companyDetailsValues({ organization: office, request: {}, cache: null }).fullSeat).toBe("Str. Născocită, nr. 5, sat Valea Fictivă, com. Poiana Demo, jud. Ilfov");
    expect(companyDetailsValues({ organization: null, request: {}, cache: { found: true, result: { ...found, vatPayer: true } } }).vatPayer).toBe(true);
    expect(companyDetailsValues({ organization: null, request: {}, cache: null })).toMatchObject({ vatPayer: null, fullSeat: null });
    expect(companyDetailsValues({ organization: null, request: {}, cache: { found: false, result: null } })).toMatchObject({ vatPayer: null, fullSeat: null });
  });
});

describe("Sediul social complet, cum îl scrie `agencySeat` în contracte", () => {
  it("într-un sat cu comună", () => {
    expect(agencySeat({ registered_address: "Str. Rezervelor, nr. 56", city: "Dudu, com. Chiajna", county: "Ilfov" })).toBe("Str. Rezervelor, nr. 56, Dudu, com. Chiajna, jud. Ilfov");
  });
  it("într-un oraș", () => {
    expect(agencySeat({ registered_address: "Str. Plăsmuită, nr. 8", city: "Cluj-Napoca", county: "Cluj" })).toBe("Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj");
  });
  it("în București", () => {
    expect(agencySeat({ registered_address: "Sector 3, Str. Sediului, nr. 10, Bl. A1", city: "București", county: "București" })).toBe("București, Sector 3, Str. Sediului, nr. 10, Bl. A1");
  });
});

describe("Starea de TVA de la ANAF", () => {
  const body = (vat: unknown) => ({ found: [{ date_generale: { cui: Number(CUI), denumire: "FIRMA FICTIVA SRL", nrRegCom: "J40/1/2020", stare_inregistrare: "INREGISTRAT din data 01.01.2020" }, inregistrare_scop_Tva: { scpTVA: vat }, stare_inactiv: {} }] });
  it("se citește din răspuns și ajunge în ce se salvează la fiecare verificare", () => {
    const payer = parseAnafResponse(body(true), CUI)!;
    const other = parseAnafResponse(body(false), CUI)!;
    expect(companyStatePatch(payer, NOW)).toMatchObject({ company_vat_payer: true, company_status: "activa" });
    expect(companyStatePatch(other, NOW)).toMatchObject({ company_vat_payer: false });
    // Prima completare a agenției (după înscriere) salvează și ea starea.
    expect(buildOrgSyncPatch({}, payer, NOW)).toMatchObject({ company_vat_payer: true, legal_name: "FIRMA FICTIVA SRL" });
  });
  it("un răspuns păstrat fără informația de TVA nu schimbă valoarea salvată", () => {
    const old = { cui: CUI, legalName: "FIRMA FICTIVA SRL", status: "activa" } as unknown as CompanyInfo;
    expect("company_vat_payer" in companyStatePatch(old, NOW)).toBe(false);
  });
  it("schimbarea are textul cerut; prima completare și aceeași stare nu sunt schimbări", () => {
    expect(vatChangeText(false, true)).toBe("Firma a devenit plătitoare de TVA");
    expect(vatChangeText(true, false)).toBe("Firma nu mai este plătitoare de TVA");
    for (const [before, after] of [[null, true], [null, false], [undefined, true], [true, true], [false, false], [true, null]] as const) expect(vatChangeText(before, after)).toBeNull();
  });
});

describe("Contracte noi și raportul ACP", () => {
  const org = (cui: string, payer: boolean | null) => ({ name: "Agenția Fictivă", legal_name: "FIRMA FICTIVA SRL", cui, company_vat_payer: payer, trade_registry_number: "J40/1/2020", registered_address: "Str. Plăsmuită, nr. 8", city: "Cluj-Napoca", county: "Cluj" });
  const CASES = [[CUI, true, `RO${CUI}`], [`RO${CUI}`, true, `RO${CUI}`], [CUI, false, CUI], [`RO${CUI}`, false, CUI], [CUI, null, CUI], [`RO${CUI}`, null, `RO${CUI}`]] as const;
  const client = { role: "buyer", fullName: "Ana Exemplu" };

  it("variabila din șabloane și datele păstrate pe contract au forma tipărită", () => {
    for (const [saved, payer, printed] of CASES) {
      const vars = contractTemplateVars({ kind: "commission", org: org(saved, payer), client, parties: [client], price: null, currency: "EUR", commission: null, viewingProperties: [] });
      expect(vars["agentie.cui"], `${saved}/${payer}`).toBe(printed);
      expect(agencySnapshot(org(saved, payer), NOW.toISOString()).cui, `${saved}/${payer}`).toBe(printed);
      expect(orgPrintedCui(org(saved, payer))).toBe(printed);
    }
  });
  it("contractul cu date păstrate le folosește pe acelea, orice ar fi devenit firma între timp", () => {
    const data = { agency: agencySnapshot(org(CUI, false), "2027-01-01T00:00:00.000Z") };
    expect(agencyForPdf({ data, status: "sent", org: org(CUI, true), now: NOW.toISOString() })).toMatchObject({ agency: { cui: CUI }, keep: false });
    expect(agencyForPdf({ data, status: "signed", org: org(CUI, true), now: NOW.toISOString() }).agency.cui).toBe(CUI);
  });
  it("contractul vechi trimis, fără date păstrate, rămâne cu CUI-ul cum era salvat; ciorna veche ia forma nouă", () => {
    expect(agencyForPdf({ data: {}, status: "sent", org: org(CUI, true), now: NOW.toISOString() })).toMatchObject({ agency: { cui: CUI }, keep: true });
    expect(agencyForPdf({ data: {}, status: "draft", org: org(CUI, true), now: NOW.toISOString() })).toMatchObject({ agency: { cui: `RO${CUI}` }, keep: false });
  });
  it("raportul ACP păstrează CUI-ul agenției în forma tipărită", () => {
    const version = { analysisId: "a1", rootAnalysisId: "a1", title: "ACP", status: "completed", errorMessage: null, version: 1, createdAt: "2027-01-01T10:00:00.000Z", snapshotAt: "2027-01-01T10:05:00.000Z", authorName: "Ana Exemplu", currency: "EUR", target: { title: "Apartament inventat", reference: "HB-0001", locationLabel: "Orașul Test", capturedAt: "2027-01-01T10:00:00.000Z", pricePerSqm: 1500, subject: { rooms: 2, usableArea: 50, currency: "EUR", price: 75000 } }, estimate: null, comparables: [], sources: [] };
    for (const [saved, payer, printed] of CASES) {
      const model = buildAcpReportModel({ reportNumber: 1, generatedAt: NOW.toISOString(), agency: { name: "Agenția Fictivă", cui: orgPrintedCui(org(saved, payer)) }, version } as never);
      expect(model.agency.cui, `${saved}/${payer}`).toBe(printed);
    }
  });
});
