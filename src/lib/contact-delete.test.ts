// CT1: regulile ferestrei de ștergere a contactelor — numărători, confirmarea numărului, motive și mesaje. Date inventate.
import { describe, expect, it } from "vitest";
import {
  blockedReason, deleteOutcome, deleteTotals, linkLines, needsTypedCount, parseDeleteLinks, parseDeleteResult, typedCountMatches, typedCountPrompt,
} from "./contact-delete";

const A = "00000000-0000-4000-8000-000000000060", B = "00000000-0000-4000-8000-000000000061", K = "00000000-0000-4000-8000-000000000081";
const row = (contact: string, over: Record<string, unknown> = {}) => ({ contact_id: contact, leads: 0, properties: 0, requests: 0, contracts: 0, activities: 0, blocking_contract_id: null, blocking_contract_title: null, blocking_contract_status: null, ...over });
const SENT = { id: K, title: "Fișă de vizionare trimisă", status: "pending_signature" };

describe("legăturile arătate înainte de ștergere", () => {
  it("adună numărătorile contactelor alese și arată mereu toate cele cinci rânduri", () => {
    const rows = parseDeleteLinks([row(A, { leads: 2, properties: 1, requests: 1, contracts: 3, activities: 21 }), row(B, { leads: 1, activities: 4, blocking_contract_id: K, blocking_contract_title: SENT.title, blocking_contract_status: SENT.status })]);
    const totals = deleteTotals(rows);
    expect(totals).toEqual({ contacts: 2, blocked: 1, leads: 3, properties: 1, requests: 1, contracts: 3, activities: 25 });
    expect(linkLines(totals).map((line) => `${line.label}: ${line.value}`)).toEqual(["Lead-uri: 3", "Proprietăți (ca proprietar): 1", "Cereri: 1", "Contracte: 3", "Activități: 25"]);
    expect(linkLines(totals).map((line) => line.text)).toEqual(["3 lead-uri", "1 proprietate", "1 cerere", "3 contracte", "25 de activități"]);
    expect(linkLines(deleteTotals(parseDeleteLinks([row(A)]))).map((line) => line.value)).toEqual([0, 0, 0, 0, 0]);
    expect(rows[1]!.blocking).toEqual(SENT);
  });
  it("un răspuns fără rânduri sau cu alt format nu aruncă", () => {
    expect(parseDeleteLinks(null)).toEqual([]);
    expect(parseDeleteLinks([{ leads: 3 }, "x"])).toEqual([]);
    expect(parseDeleteResult(null)).toEqual({ deleted: [], skipped: [], missing: 0 });
  });
});

describe("confirmarea numărului", () => {
  it("se cere numai la peste 10 contacte", () => {
    expect([1, 10, 11, 500].map(needsTypedCount)).toEqual([false, false, true, true]);
    expect(typedCountPrompt(12)).toBe("Scrie numărul contactelor alese (12) ca să confirmi ștergerea.");
  });
  it("numai numărul exact al contactelor alese este primit", () => {
    expect(typedCountMatches("12", 12)).toBe(true);
    expect(typedCountMatches(" 12 ", 12)).toBe(true);
    for (const typed of ["", "11", "13", "12a", "doisprezece", "1.2e1", "-12"]) expect(typedCountMatches(typed, 12), typed).toBe(false);
  });
});

describe("motivul și mesajele", () => {
  it("motivul numește contractul și starea lui", () => {
    expect(blockedReason(SENT)).toBe("Contactul este parte în contractul „Fișă de vizionare trimisă”, trimis la semnat și nefinalizat. Finalizează sau anulează contractul, apoi șterge contactul.");
    expect(blockedReason({ id: K, title: "Contract în lucru", status: "draft" })).toContain("„Contract în lucru”, în ciornă și nefinalizat");
    expect(blockedReason({ id: K, title: "Semnat parțial", status: "partially_signed" })).toContain("trimis la semnat");
    expect(blockedReason({ id: K, title: " ", status: "draft" })).toContain("„fără titlu”");
  });
  const result = (deleted: string[], skipped: number, missing = 0) => parseDeleteResult({ deleted, skipped: Array.from({ length: skipped }, (_, n) => ({ id: `s${n}`, contractId: K, contractTitle: SENT.title, contractStatus: SENT.status })), missing });
  it("un contact", () => {
    expect(deleteOutcome(result([A], 0), 1)).toEqual({ tone: "success", message: "Contactul a fost șters." });
    expect(deleteOutcome(result([], 1), 1)).toEqual({ tone: "error", message: blockedReason(SENT) });
    expect(deleteOutcome(result([], 0, 1), 1)).toEqual({ tone: "error", message: "Contactul nu a fost găsit. Este posibil să fi fost deja șters." });
  });
  it("mai multe contacte: șterse, sărite și amestecat", () => {
    expect(deleteOutcome(result([A, B], 0), 2).message).toBe("Au fost șterse 2 contacte.");
    expect(deleteOutcome(result(Array.from({ length: 25 }, (_, n) => `c${n}`), 0), 25).message).toBe("Au fost șterse 25 de contacte.");
    expect(deleteOutcome(result([A], 1), 2)).toEqual({ tone: "info", message: "A fost șters 1 contact. 1 contact a fost sărit: este parte într-un contract nefinalizat." });
    expect(deleteOutcome(result([A, B], 3), 5).message).toBe("Au fost șterse 2 contacte. 3 contacte au fost sărite: sunt părți în contracte nefinalizate.");
    expect(deleteOutcome(result([], 2), 2)).toEqual({ tone: "error", message: "Niciun contact nu a fost șters: contactele alese sunt părți în contracte nefinalizate." });
  });
});
