import { describe, expect, test } from "bun:test";

import { answered, approvalAfter, asked, changeLine, habiContext, type HabiApproval } from "./habi";

const approval: HabiApproval = { source: "crm", runId: "00000000-0000-4000-8000-000000000001", badge: "Necesită aprobare", title: "Mută lead-ul", entity: "Ana Pop", precondition: null, changes: [], assignee: null, dueAt: null, reason: null, warnings: [] };

describe("Habi", () => {
  test("mesajul agentului apare imediat, răspunsurile după el", () => {
    const thread = answered(asked([], "Ce am de făcut azi?"), { entries: [{ content: "Ai 2 vizionări.", warnings: ["Date de azi"], note: null, copyable: false }], error: null });
    expect(thread.map((m) => [m.mine, m.content])).toEqual([[true, "Ce am de făcut azi?"], [false, "Ai 2 vizionări."]]);
    expect(thread[1]?.warnings).toEqual(["Date de azi"]);
    expect(new Set(thread.map((m) => m.id)).size).toBe(2);
  });

  test("o eroare se vede în conversație, după ce a apucat Habi să răspundă", () => {
    const thread = answered([], { entries: [{ content: "Plan pregătit.", warnings: [], note: null, copyable: false }], error: "Creditele AI s-au terminat." });
    expect(thread.map((m) => [m.content, m.failed])).toEqual([["Plan pregătit.", false], ["Creditele AI s-au terminat.", true]]);
  });

  test("propunerea în așteptare rămâne când pasul nu a atins aprobările", () => {
    expect(approvalAfter(approval, { approval: null, approvalTouched: false })).toBe(approval);
    expect(approvalAfter(approval, { approval: null, approvalTouched: true })).toBeNull();
  });

  test("o schimbare se citește pe un rând", () => {
    expect(changeLine({ label: "Etapă", from: "Nou", to: "Contactat" })).toBe("Etapă: Nou → Contactat");
    expect(changeLine({ label: "Titlu", from: null, to: "Sună clientul" })).toBe("Titlu: Sună clientul");
  });

  test("ecranul de pornire trimite doar ce are", () => {
    expect(habiContext({ leadId: "x", home: "1" })).toEqual({ leadId: "x", home: true });
    expect(habiContext({})).toEqual({});
  });
});
