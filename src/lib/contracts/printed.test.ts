// CR2: valorile tipărite în contracte — ora României, sediul, adresa imobilului, comisionul, sumele, ș/ț.
import { describe, expect, it } from "vitest";

import { agencyDataGaps, agencyDataRefusal, agencyFieldsPrinted, gdprNoticeAgencyGaps, companyInactive, companyStruckOff } from "./agency-readiness";
import { GDPR_NOTICE_STANDARD_BODY } from "./gdpr-notice";
import { agencySeat, commaDiacritics, commaDiacriticsDeep, commissionIsSum, fullPropertyAddress, printedCommission, roAmount, roDate, roDateTime } from "./printed";
import { STANDARD_CONTRACT_TEMPLATES } from "./standard-templates";
import { renderExclusiveRepresentation } from "./templates";

const standard = (kind: string) => STANDARD_CONTRACT_TEMPLATES.find((template) => template.kind === kind)!.body;

describe("data și ora pe ora României", () => {
  it.each([
    ["iarna, 00:30", "2027-01-15T22:30:00Z", "16.01.2027", "16.01.2027, 00:30:00"],
    ["iarna, 23:59", "2027-01-15T21:59:59Z", "15.01.2027", "15.01.2027, 23:59:59"],
    ["vara, 00:00", "2027-07-15T21:00:00Z", "16.07.2027", "16.07.2027, 00:00:00"],
    ["vara, 02:30", "2027-07-15T23:30:00Z", "16.07.2027", "16.07.2027, 02:30:00"],
    ["Anul Nou, 00:10", "2026-12-31T22:10:00Z", "01.01.2027", "01.01.2027, 00:10:00"],
    ["vara, la prânz", "2027-07-10T12:00:00Z", "10.07.2027", "10.07.2027, 15:00:00"],
  ])("%s", (_label, iso, date, dateTime) => {
    expect(roDate(new Date(iso))).toBe(date);
    expect(roDateTime(new Date(iso))).toBe(dateTime);
  });
});

describe("sediul agenției", () => {
  it("București: localitatea în față, fără județ repetat", () => {
    expect(agencySeat({ registered_address: "Sector 3, Str. Sediului, nr. 10, Bl. A1", material_address: "Bd. Inventat nr. 3", city: "București", county: "București" }))
      .toBe("București, Sector 3, Str. Sediului, nr. 10, Bl. A1");
    expect(agencySeat({ registered_address: "București, Sector 3, Str. Sediului, nr. 10", city: "București", county: "București" })).toBe("București, Sector 3, Str. Sediului, nr. 10");
  });
  it("oraș: sediul, localitatea, județul", () => {
    expect(agencySeat({ registered_address: "Str. Plăsmuită, nr. 8", city: "Cluj-Napoca", county: "Cluj" })).toBe("Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj");
    expect(agencySeat({ registered_address: "Str. Fictivă, nr. 1", city: "Iași", county: "Iași" })).toBe("Str. Fictivă, nr. 1, Iași, jud. Iași");
  });
  it("sat: fără repetări când adresa spune deja localitatea sau județul", () => {
    expect(agencySeat({ registered_address: "Str. Rezervelor, nr. 56", city: "Dudu", county: "Ilfov" })).toBe("Str. Rezervelor, nr. 56, Dudu, jud. Ilfov");
    expect(agencySeat({ registered_address: "Sat Dudu, Com. Chiajna, Str. Rezervelor, nr. 56, Jud. Ilfov", city: "Dudu", county: "Ilfov" }))
      .toBe("Sat Dudu, Com. Chiajna, Str. Rezervelor, nr. 56, Jud. Ilfov");
  });
  it("adresa biroului numai când sediul social lipsește", () => {
    expect(agencySeat({ registered_address: " ", material_address: "Bd. Inventat nr. 3", city: "Brașov", county: "Brașov" })).toBe("Bd. Inventat nr. 3, Brașov, jud. Brașov");
    expect(agencySeat({ registered_address: null, material_address: null, city: "Brașov", county: "Brașov" })).toBeNull();
    expect(agencySeat(null)).toBeNull();
  });
});

describe("adresa imobilului", () => {
  it("adaugă localitatea și județul, fără repetări", () => {
    expect(fullPropertyAddress({ address: "Str. Nicăieri nr. 11", city: "Orașul Test", county: "Județul Demo" })).toBe("Str. Nicăieri nr. 11, Orașul Test, Județul Demo");
    expect(fullPropertyAddress({ address: "Str. Nicăieri nr. 11, Orașul Test", city: "Orașul Test", county: "Județul Demo" })).toBe("Str. Nicăieri nr. 11, Orașul Test, Județul Demo");
    expect(fullPropertyAddress({ address: "Str. Unirii 2", city: "Iași", county: "Iași" })).toBe("Str. Unirii 2, Iași");
    expect(fullPropertyAddress({ address: null, city: null, county: null })).toBe("");
  });
});

describe("comisionul", () => {
  it.each([
    ["3", "3%"], ["3%", "3%"], ["3 %", "3%"], ["2,5", "2,5%"], ["2.5 %", "2.5%"], ["3% + TVA", "3% + TVA"], ["3 % + TVA", "3% + TVA"], ["3%%", "3%"],
    ["2000 EUR", "2000 EUR"], ["2.000 EUR", "2.000 EUR"], ["3% + TVA din prețul de vânzare", "3% + TVA din prețul de vânzare"], ["o chirie", "o chirie"], ["", ""], ["  ", ""],
  ])("„%s” → „%s”", (typed, printed) => { expect(printedCommission(typed)).toBe(printed); });
  it("numărul și golul", () => {
    expect(printedCommission(3)).toBe("3%");
    expect(printedCommission(null)).toBe("");
    expect(commissionIsSum("2000 EUR")).toBe(true);
    expect(commissionIsSum("3% + TVA")).toBe(false);
    expect(commissionIsSum("")).toBe(false);
  });
  it.each([
    ["3", "este de 3% din valoarea imobilului, fiind datorat"], ["3%", "este de 3% din valoarea imobilului, fiind datorat"],
    ["3 %", "este de 3% din valoarea imobilului, fiind datorat"], ["3% + TVA", "este de 3% + TVA din valoarea imobilului, fiind datorat"],
    ["2000 EUR", "este de 2000 EUR, fiind datorat"], ["", "este de __________% din valoarea imobilului, fiind datorat"],
  ])("reprezentare exclusivă, „%s”", (typed, sentence) => {
    const body = renderExclusiveRepresentation({ beneficiary: {}, commission: typed });
    expect(body).toContain(sentence);
    expect(body).not.toMatch(/%%|TVA%|EUR%/);
  });
});

describe("sumele", () => {
  it.each([
    [98765.5, "98.765,50"], [450, "450"], [450.5, "450,50"], [1500, "1.500"], [1234567.891, "1.234.567,89"], [0, "0"], ["98765.5", "98.765,50"], ["450,5", "450,50"],
    ["87000", "87.000"], ["la cerere", "la cerere"],
  ])("%s → %s", (value, printed) => { expect(roAmount(value)).toBe(printed); });
  it("golul rămâne gol", () => { expect(roAmount(null)).toBeNull(); expect(roAmount("")).toBeNull(); expect(roAmount(undefined)).toBeNull(); });
});

describe("ș și ț", () => {
  it("sedila devine virgulă, restul rămâne", () => {
    expect(commaDiacritics("Ştefan Ţuţuianu, Str. Şoimului, ŢĂNDĂREI")).toBe("Ștefan Țuțuianu, Str. Șoimului, ȚĂNDĂREI");
    expect(commaDiacritics("Ștefan Țuțuianu-Sârbu, Iași")).toBe("Ștefan Țuțuianu-Sârbu, Iași");
    expect(commaDiacriticsDeep({ a: "Timişoara", b: ["Timiş", 3, null], c: { d: "Mărăşeşti" } })).toEqual({ a: "Timișoara", b: ["Timiș", 3, null], c: { d: "Mărășești" } });
  });
});

describe("datele agenției pe care le tipărește fiecare tip", () => {
  const full = {
    legal_name: "AGENTIA FICTIVA SRL", cui: "RO99000174", trade_registry_number: "J40/9999/2020", registered_address: "Str. Sediului, nr. 10", city: "Cluj-Napoca", county: "Cluj",
    legal_representative: "Maria Inventată", legal_representative_title: "administrator",
  };
  const gaps = (kind: string, org: Record<string, string | null>) => agencyDataGaps({ kind, org, templateBody: kind === "exclusive_representation" || kind === "rent_agreement" ? "" : standard(kind), gdprBody: GDPR_NOTICE_STANDARD_BODY });

  it("ce tipărește fiecare tip", () => {
    expect(agencyFieldsPrinted({ kind: "commission", templateBody: standard("commission"), gdprBody: GDPR_NOTICE_STANDARD_BODY })).toEqual(["legalName", "cui", "registry", "seat", "representative"]);
    expect(agencyFieldsPrinted({ kind: "viewing", templateBody: standard("viewing"), gdprBody: GDPR_NOTICE_STANDARD_BODY })).toEqual(["legalName", "cui", "registry", "seat"]);
    expect(agencyFieldsPrinted({ kind: "viewing", templateBody: standard("viewing"), gdprBody: null })).toEqual(["legalName", "cui", "seat"]);
    expect(agencyFieldsPrinted({ kind: "exclusive_representation", gdprBody: GDPR_NOTICE_STANDARD_BODY })).toEqual(["legalName", "cui", "registry", "seat", "representative", "representativeTitle"]);
    // CT2: nota se anexează și la comodat și la închiriere, dar nu oprește crearea: fără datele ei, nota nu se anexează.
    expect(agencyFieldsPrinted({ kind: "loan_for_use", templateBody: standard("loan_for_use"), gdprBody: GDPR_NOTICE_STANDARD_BODY })).toEqual([]);
    expect(agencyFieldsPrinted({ kind: "rent_agreement", templateBody: "{{agentie.cui}}", gdprBody: GDPR_NOTICE_STANDARD_BODY })).toEqual([]);
    expect(gdprNoticeAgencyGaps({ ...full, cui: null, trade_registry_number: "" }, GDPR_NOTICE_STANDARD_BODY)).toEqual(["CUI-ul", "numărul de la Registrul Comerțului"]);
    expect(gdprNoticeAgencyGaps({ ...full, legal_representative: null }, GDPR_NOTICE_STANDARD_BODY)).toEqual([]);
  });
  it("nimic nu lipsește când datele sunt complete", () => {
    for (const kind of ["commission", "viewing", "exclusive_representation", "loan_for_use", "rent_agreement"]) expect(gaps(kind, full), kind).toEqual([]);
  });
  it("fără reprezentant legal: comisionul și reprezentarea exclusivă se opresc, celelalte nu", () => {
    const org = { ...full, legal_representative: null };
    expect(gaps("commission", org)).toEqual(["reprezentantul legal"]);
    expect(gaps("exclusive_representation", org)).toEqual(["reprezentantul legal"]);
    for (const kind of ["viewing", "loan_for_use", "rent_agreement"]) expect(gaps(kind, org), kind).toEqual([]);
  });
  it("funcția reprezentantului se cere numai la reprezentarea exclusivă", () => {
    const org = { ...full, legal_representative_title: " " };
    expect(gaps("exclusive_representation", org)).toEqual(["funcția reprezentantului legal"]);
    expect(gaps("commission", org)).toEqual([]);
  });
  it("sediul lipsește numai fără sediu social și fără adresa biroului", () => {
    expect(gaps("viewing", { ...full, registered_address: null, material_address: "Bd. Inventat nr. 3" })).toEqual([]);
    expect(gaps("viewing", { ...full, registered_address: null, material_address: null })).toEqual(["sediul"]);
  });
  it("mesajul numește ce lipsește și spune cui să ceară", () => {
    expect(agencyDataRefusal(["reprezentantul legal"], true)).toBe("Contractul nu poate fi creat: din datele agenției lipsește reprezentantul legal. Completează în Setări → Agenție.");
    expect(agencyDataRefusal(["CUI-ul", "sediul"], false)).toBe("Contractul nu poate fi creat: din datele agenției lipsesc CUI-ul, sediul. Cere administratorului să completeze în Setări → Agenție.");
    expect(agencyDataRefusal([], false)).toBeNull();
  });
  it("starea firmei", () => {
    expect(companyStruckOff({ company_status: "radiata" })).toBe(true);
    expect(companyStruckOff({ company_status: "inactiva" })).toBe(false);
    expect(companyInactive({ company_status: "inactiva" })).toBe(true);
    expect(companyInactive({ company_status: "activa" })).toBe(false);
    expect(companyStruckOff(null)).toBe(false);
  });
});
