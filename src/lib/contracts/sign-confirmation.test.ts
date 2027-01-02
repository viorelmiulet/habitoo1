// CT1: confirmarea de la semnare — regulile pure, chenarul cu bifă și pagina. Doar date inventate.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SignConfirmation } from "@/components/app/contracts/SignConfirmation";
import { RESERVATION_TEMPLATE_BODY } from "./reservation-template";
import {
  SIGN_CONFIRMATIONS, SIGN_CONFIRMATION_LEGACY, SIGN_CONFIRMATION_REQUIRED, SIGN_EVIDENCE_NOTE,
  canSubmitSignature, decideSignConfirmation, documentMentionsCommission, signConfirmationFor, signConfirmationLog,
} from "./sign-confirmation";
import { STANDARD_CONTRACT_TEMPLATES } from "./standard-templates";

const FULL = "Confirm că am citit și înțeles contractul în integralitate, inclusiv clauzele privind comisionul, obligațiile mele și protecția datelor personale (GDPR). Semnătura electronică are valabilitate juridică conform Regulamentului eIDAS și Legii 214/2024.";
const WITH_COMMISSION = "Art. 4 Comisionul agenției este de 2%.";
const WITHOUT_COMMISSION = "Art. 4 Comodatarul folosește imobilul cu titlu gratuit.";

describe("textul", () => {
  it("este exact cel cerut, iar fără clauză de comision lipsește doar „comisionul, ”", () => {
    expect(SIGN_CONFIRMATIONS.ct1).toBe(FULL);
    expect(SIGN_CONFIRMATIONS["ct1-fara-comision"]).toBe(FULL.replace("comisionul, ", ""));
    expect(signConfirmationFor({ role: "client", body: WITH_COMMISSION, gdpr: true })).toEqual({ version: "ct1", text: FULL });
    expect(signConfirmationFor({ role: "borrower", body: WITHOUT_COMMISSION, gdpr: true })).toEqual({ version: "ct1-fara-comision", text: FULL.replace("comisionul, ", "") });
    expect(SIGN_EVIDENCE_NOTE).toBe("Data, ora și adresa IP vor fi înregistrate ca dovadă a semnării.");
    expect(FULL).not.toContain(SIGN_EVIDENCE_NOTE);
  });

  it("CT2: fără clauză și fără notă GDPR lipsește numai partea despre protecția datelor, cu „și” potrivit", () => {
    const LAW = " Semnătura electronică are valabilitate juridică conform Regulamentului eIDAS și Legii 214/2024.";
    expect(signConfirmationFor({ role: "client", body: WITH_COMMISSION, gdpr: false })).toEqual({
      version: "ct2-fara-gdpr",
      text: `Confirm că am citit și înțeles contractul în integralitate, inclusiv clauzele privind comisionul și obligațiile mele.${LAW}`,
    });
    expect(signConfirmationFor({ role: "tenant", body: WITHOUT_COMMISSION, gdpr: false })).toEqual({
      version: "ct2-fara-comision-fara-gdpr",
      text: `Confirm că am citit și înțeles contractul în integralitate, inclusiv clauzele privind obligațiile mele.${LAW}`,
    });
    for (const text of [SIGN_CONFIRMATIONS["ct2-fara-gdpr"], SIGN_CONFIRMATIONS["ct2-fara-comision-fara-gdpr"]]) {
      expect(text).not.toMatch(/GDPR|protecția datelor|, obligațiile|  |și și/);
    }
    // Textele CT1 nu s-au schimbat, iar jurnalul primește exact textul văzut.
    expect(SIGN_CONFIRMATIONS.ct1).toBe(FULL);
    expect(decideSignConfirmation({ role: "tenant", agreed: true, version: "ct2-fara-comision-fara-gdpr" })).toEqual({
      ok: true, confirmed: { version: "ct2-fara-comision-fara-gdpr", text: SIGN_CONFIRMATIONS["ct2-fara-comision-fara-gdpr"] },
    });
  });

  it("dintre textele standard, numai comodatul nu are clauză de comision", () => {
    const standard = Object.fromEntries(STANDARD_CONTRACT_TEMPLATES.map((one) => [one.kind, documentMentionsCommission(one.body)]));
    expect(standard).toEqual({ commission: true, loan_for_use: false, viewing: true });
    expect(documentMentionsCommission(RESERVATION_TEMPLATE_BODY)).toBe(true);
    expect(documentMentionsCommission(null)).toBe(false);
  });
});

describe("cine bifează", () => {
  it("orice semnatar în afara celui care semnează pentru agenție", () => {
    for (const role of ["client", "landlord", "tenant", "seller", "buyer", "lender", "borrower"]) {
      expect(signConfirmationFor({ role, body: WITH_COMMISSION, gdpr: true }), role).not.toBeNull();
    }
    expect(signConfirmationFor({ role: "agent", body: WITH_COMMISSION, gdpr: true })).toBeNull();
  });

  it("pagina: fără bifă butonul rămâne oprit la client; agentul semnează fără ea", () => {
    const confirmation = signConfirmationFor({ role: "client", body: WITH_COMMISSION, gdpr: true });
    expect(canSubmitSignature({ hasSignature: true, confirmation, agreed: false })).toBe(false);
    expect(canSubmitSignature({ hasSignature: true, confirmation, agreed: true })).toBe(true);
    expect(canSubmitSignature({ hasSignature: false, confirmation, agreed: true })).toBe(false);
    expect(canSubmitSignature({ hasSignature: true, confirmation: null, agreed: false })).toBe(true);
    expect(canSubmitSignature({ hasSignature: false, confirmation: null, agreed: false })).toBe(false);
  });
});

describe("hotărârea serverului", () => {
  it("clientul fără bifă este refuzat, agentul fără bifă este acceptat", () => {
    expect(decideSignConfirmation({ role: "client", agreed: undefined, version: undefined })).toEqual({ ok: false, message: "Bifează confirmarea ca să poți semna." });
    expect(decideSignConfirmation({ role: "tenant", agreed: false, version: "ct1" })).toEqual({ ok: false, message: SIGN_CONFIRMATION_REQUIRED });
    expect(decideSignConfirmation({ role: "agent", agreed: undefined, version: undefined })).toEqual({ ok: true, confirmed: null });
  });

  it("păstrează textul pe care l-a văzut semnatarul; o versiune necunoscută nu este o confirmare", () => {
    expect(decideSignConfirmation({ role: "client", agreed: true, version: "ct1" })).toEqual({ ok: true, confirmed: { version: "ct1", text: FULL } });
    expect(decideSignConfirmation({ role: "borrower", agreed: true, version: "ct1-fara-comision" })).toEqual({ ok: true, confirmed: { version: "ct1-fara-comision", text: FULL.replace("comisionul, ", "") } });
    expect(decideSignConfirmation({ role: "client", agreed: true, version: "altceva" })).toEqual({ ok: false, message: SIGN_CONFIRMATION_REQUIRED });
  });

  it("pagina deschisă înainte de CT1 (bifă fără versiune) semnează în continuare, cu textul vechi în jurnal", () => {
    for (const role of ["client", "agent"]) {
      expect(decideSignConfirmation({ role, agreed: true, version: undefined })).toEqual({ ok: true, confirmed: { ...SIGN_CONFIRMATION_LEGACY } });
    }
    expect(SIGN_CONFIRMATION_LEGACY.version).toBe("v1");
  });

  it("jurnalul: textul, versiunea și ora; nimic la cel care nu a bifat", () => {
    expect(signConfirmationLog({ version: "ct1", text: FULL }, "2027-01-02T08:00:00.000Z")).toEqual({ version: "ct1", text: FULL, confirmed_at: "2027-01-02T08:00:00.000Z" });
    expect(signConfirmationLog(null, "2027-01-02T08:00:00.000Z")).toBeNull();
  });
});

describe("chenarul și pagina", () => {
  it("tot chenarul este eticheta bifei, nebifată dinainte", () => {
    const html = renderToStaticMarkup(createElement(SignConfirmation, { text: FULL, checked: false, onChange: () => undefined }));
    expect(html.startsWith("<label")).toBe(true);
    expect(html).toContain("rounded-[12px]");
    expect(html).toContain("cursor-pointer");
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("Confirm că am citit");
  });

  it("pagina arată bifa numai când serverul o cere, textul mic la toți și nu pornește cu bifa pusă", () => {
    const page = readFileSync(new URL("../../routes/semnare.tsx", import.meta.url), "utf8");
    expect(page).toContain("const [agreed, setAgreed] = useState(false);");
    expect(page).toContain("{view.confirmation ? (");
    expect(page).toContain("{SIGN_EVIDENCE_NOTE}");
    expect(page).toContain("canSubmitSignature({ hasSignature: Boolean(signature), confirmation: view.confirmation, agreed })");
    expect(page).not.toContain("Am citit documentul, sunt de acord");
    expect(page).not.toContain("agreed: true as const");
  });
});
