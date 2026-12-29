// CR6: întrebarea de siguranță a administratorului, motivul cererii și starea linkului unui contract șters.
import { describe, expect, it } from "vitest";
import { contractNumberSaid, deletionQuestion, reasonAccepted } from "./deletion";
import { SIGN_REFUSALS, signLinkAccess } from "./sign-document";

const base = { title: "Contract de comision — Apartament de probă", number: "CT-2027-0004", docSeries: "CM", docNumber: 12, status: "draft", partiesSigned: 0, partiesTotal: 3 };

describe("întrebarea de siguranță la ștergere", () => {
  it("spune titlul, numărul și starea", () => {
    const question = deletionQuestion(base);
    expect(question.title).toBe("Șterge contractul");
    expect(question.lines[0]).toBe("Ștergi contractul „Contract de comision — Apartament de probă”, seria CM nr. 12, în starea „Ciornă”?");
    expect(question.lines.join(" ")).not.toContain("Documentul este semnat");
    expect(question.lines).toContain("Nu a semnat nimeni, deci numărul lui va fi folosit de următorul contract de același tip.");
  });

  it("la semnături spune clar că documentul este semnat și de câte părți", () => {
    const partly = deletionQuestion({ ...base, status: "partially_signed", partiesSigned: 1 });
    expect(partly.lines).toContain("Documentul este semnat de 1 din 3 părți.");
    expect(partly.lines).toContain("Numărul lui rămâne ocupat și nu va fi refolosit.");
    const fully = deletionQuestion({ ...base, status: "signed", partiesSigned: 3 });
    expect(fully.lines[0]).toContain("în starea „Semnat complet”");
    expect(fully.lines).toContain("Documentul este semnat de toate cele 3 părți.");
  });

  it("tipurile fără număr tipărit spun numărul intern și nu vorbesc despre refolosire", () => {
    const rent = deletionQuestion({ ...base, docSeries: null, docNumber: null });
    expect(rent.lines[0]).toContain("nr. intern CT-2027-0004");
    expect(rent.lines.join(" ")).not.toContain("următorul contract");
    expect(contractNumberSaid({ number: null, docSeries: null, docNumber: null })).toBe("fără număr");
    expect(contractNumberSaid({ number: "CT-2027-0001", docSeries: "", docNumber: 7 })).toBe("nr. 7");
  });

  it("spune mereu că se poate restaura și că linkurile nu mai merg", () => {
    expect(deletionQuestion(base).lines.at(-1)).toBe("Contractul dispare din liste și linkurile de semnare nu mai funcționează. Îl poți restaura din „Contracte șterse”.");
  });
});

describe("motivul cererii de ștergere", () => {
  it("minimum 5 caractere, fără spațiile de la margini", () => {
    expect(reasonAccepted("abcd")).toBe(false);
    expect(reasonAccepted("   abcd   ")).toBe(false);
    expect(reasonAccepted("abcde")).toBe(true);
    expect(reasonAccepted("x".repeat(1001))).toBe(false);
  });
});

describe("linkul unui contract șters", () => {
  const now = new Date("2027-02-01T10:00:00Z");
  const token = { contract_id: "c", party_id: "p", used_at: null, expires_at: "2027-02-05T10:00:00Z" };
  const party = { id: "p", contract_id: "c", signed_at: null };

  it("nu dă acces nici la semnare, nici la citire, oricare ar fi starea contractului", () => {
    for (const status of ["sent", "partially_signed", "signed", "cancelled"]) {
      expect(signLinkAccess({ token, contract: { id: "c", status, deleted_at: "2027-01-30T08:00:00Z" }, party, now }), status).toEqual({ state: "deleted", canRead: false, canSign: false });
    }
    const used = signLinkAccess({ token: { ...token, used_at: "2027-01-29T08:00:00Z" }, contract: { id: "c", status: "signed", deleted_at: "2027-01-30T08:00:00Z" }, party: { ...party, signed_at: "2027-01-29T08:00:00Z" }, now });
    expect(used.state).toBe("deleted");
    expect(SIGN_REFUSALS.deleted).toBe("Documentul nu mai este disponibil. Contactează agenția.");
  });

  it("contractul restaurat sau neșters se poartă ca până acum", () => {
    expect(signLinkAccess({ token, contract: { id: "c", status: "sent", deleted_at: null }, party, now }).state).toBe("ready");
    expect(signLinkAccess({ token, contract: { id: "c", status: "sent" }, party, now }).state).toBe("ready");
  });
});
