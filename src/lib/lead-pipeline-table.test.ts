import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leadAiStates, leadMatchesFilters, nextLeadSort, parseLeadSort, pipelineLayout, sortLeads } from "./lead-pipeline";

const lead = (id: string, name: string, at: string, extra: Partial<{ assigned_to: string | null; source: string | null; campaign: string | null; phone: string | null; email: string | null; last_interaction_at: string | null }> = {}) => ({
  id, name, created_at: at, last_interaction_at: null, assigned_to: "a1", source: "Storia", campaign: null, phone: null, email: null, ...extra,
});
const rows = [
  lead("1", "Bogdan", "2026-11-20T10:00:00Z"),
  lead("2", "ana", "2026-11-29T10:00:00Z", { assigned_to: "a2", source: "OLX", campaign: "toamna", phone: "0722 111 222" }),
  lead("3", "Țuțu", "2026-11-25T10:00:00Z", { email: "tutu@example.com" }),
  lead("4", "Carmen", "2026-11-10T10:00:00Z", { last_interaction_at: "2026-11-28T10:00:00Z" }),
];
const scores = new Map<string, number | null>([["1", 40], ["2", null], ["3", 90]]);
const ids = (sort: Parameters<typeof sortLeads>[1]) => sortLeads(rows, sort, (l) => scores.get(l.id)).map((l) => l.id);
const none = { onlyMine: false, userId: "a1", agent: "all", source: "all", campaign: "all", q: "" };

describe("Pipeline lead-uri — o singură etapă", () => {
  it("o etapă filtrată arată tabelul, iar „Toate etapele” kanbanul", () => {
    expect(pipelineLayout("new")).toBe("table");
    expect(pipelineLayout("")).toBe("board");
    const route = readFileSync("src/routes/_authenticated/app.leads.tsx", "utf8");
    const table = route.indexOf('pipelineLayout(stageParam) === "table"');
    expect(table).toBeGreaterThan(-1);
    expect(route.indexOf("<LeadStageTable", table)).toBeGreaterThan(table);
    expect(route.indexOf("leads={visible.filter((l) => l.stage === stageParam)}", table)).toBeGreaterThan(table);
    expect(route.indexOf("columns.map((stage)", table)).toBeGreaterThan(table);
  });

  it("sortează implicit după dată, cele mai noi primele, după ultima interacțiune", () => {
    expect(parseLeadSort(undefined)).toBe("date");
    expect(parseLeadSort("altceva")).toBe("date");
    expect(ids("date")).toEqual(["2", "4", "3", "1"]);
    expect(ids("date_asc")).toEqual(["1", "3", "4", "2"]);
  });

  it("sortează după scor AI, cu lead-urile fără scor la final în ambele direcții", () => {
    expect(ids("score")).toEqual(["3", "1", "2", "4"]);
    expect(ids("score_asc")).toEqual(["1", "3", "2", "4"]);
  });

  it("sortează după nume fără să țină cont de majuscule și cu diacritice românești", () => {
    expect(ids("name")).toEqual(["2", "1", "4", "3"]);
    expect(ids("name_desc")).toEqual(["3", "4", "1", "2"]);
  });

  it("un click pe antet alege coloana, al doilea inversează direcția", () => {
    expect(nextLeadSort("date", "score")).toBe("score");
    expect(nextLeadSort("score", "score")).toBe("score_asc");
    expect(nextLeadSort("score_asc", "name")).toBe("name");
    expect(nextLeadSort("name", "date")).toBe("date");
    expect(nextLeadSort("date", "date")).toBe("date_asc");
  });

  it("filtrele de sus: căutare, agent, sursă, campanie și „Doar ale mele”", () => {
    const match = (f: Partial<typeof none>) => rows.filter((l) => leadMatchesFilters(l, { ...none, ...f })).map((l) => l.id);
    expect(match({})).toEqual(["1", "2", "3", "4"]);
    expect(match({ q: "ANA" })).toEqual(["2"]);
    expect(match({ q: "0722" })).toEqual(["2"]);
    expect(match({ q: "tutu@" })).toEqual(["3"]);
    expect(match({ agent: "a2" })).toEqual(["2"]);
    expect(match({ source: "OLX" })).toEqual(["2"]);
    expect(match({ campaign: "toamna" })).toEqual(["2"]);
    expect(match({ onlyMine: true })).toEqual(["1", "3", "4"]);
    expect(match({ onlyMine: true, source: "OLX" })).toEqual([]);
  });

  it("starea AI folosește aceleași texte ca insignele de pe card", () => {
    expect(leadAiStates(undefined)).toEqual([]);
    expect(leadAiStates({ request_created: false, proposed: 0, draft: null })).toEqual([]);
    expect(leadAiStates({ request_created: true, proposed: 0, draft: "Bună ziua" }).map((s) => s.label)).toEqual(["AI: cerere extrasă", "AI: răspuns pregătit"]);
  });
});
