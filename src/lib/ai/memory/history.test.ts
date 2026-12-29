// HA1 — regulile pure ale istoricului trimis modelului: buget, rezumat, referințe. Numai date inventate.
import { describe, expect, it } from "vitest";
import {
  AI_HISTORY_BUDGET_CHARS, AI_HISTORY_MESSAGE_MAX_CHARS, AI_HISTORY_REFERENCES_MAX, AI_HISTORY_SUMMARY_MAX_CHARS,
  buildConversationHistory, parseAiSources, type AiHistoryRow,
} from "./history";

const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 10, n)).toISOString();
const exchange = (n: number, answerLength = 400): AiHistoryRow[] => [
  { role: "user", content: `Întrebarea inventată ${n}`, createdAt: at(n * 2) },
  { role: "assistant", content: `Răspunsul inventat ${n}. ${"x".repeat(answerLength)}`, createdAt: at(n * 2 + 1) },
];

describe("HA1: istoricul conversației", () => {
  it("o conversație scurtă intră întreagă, fără rezumat", () => {
    const history = buildConversationHistory([...exchange(1), ...exchange(2)]);
    expect(history.turns.map((t) => t.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(history.turns[0]?.content).toBe("Întrebarea inventată 1");
    expect(history.summary).toEqual([]);
  });

  it("o conversație lungă: mesajele recente în buget, cele vechi în rezumat scurt", () => {
    const rows = Array.from({ length: 30 }, (_, i) => exchange(i + 1, 900)).flat();
    const history = buildConversationHistory(rows);
    const sent = history.turns.reduce((sum, t) => sum + t.content.length, 0);
    expect(sent).toBeLessThanOrEqual(AI_HISTORY_BUDGET_CHARS);
    expect(history.turns.length).toBeLessThan(rows.length);
    // Începe cu o întrebare și se termină cu ultimul răspuns.
    expect(history.turns[0]?.role).toBe("user");
    expect(history.turns.at(-1)?.content).toContain("Răspunsul inventat 30.");
    expect(history.summary.join("\n").length).toBeLessThanOrEqual(AI_HISTORY_SUMMARY_MAX_CHARS);
    expect(history.summary[0]).toMatch(/^\(\d+ mesaje mai vechi nu sunt incluse\)$/);
    // Rezumatul continuă exact de unde se opresc mesajele recente.
    const firstRecent = Number(/(\d+)$/.exec(history.turns[0]?.content ?? "")?.[1]);
    expect(history.summary.at(-1)).toContain(`Răspunsul inventat ${firstRecent - 1}.`);
  });

  it("un mesaj foarte lung este scurtat, iar două întrebări la rând se trimit ca una", () => {
    const history = buildConversationHistory([
      { role: "user", content: "Prima întrebare, rămasă fără răspuns", createdAt: at(1) },
      { role: "user", content: "A doua întrebare", createdAt: at(2) },
      { role: "assistant", content: "y".repeat(5000), createdAt: at(3) },
    ]);
    expect(history.turns).toHaveLength(2);
    expect(history.turns[0]?.content).toBe("Prima întrebare, rămasă fără răspuns\n\nA doua întrebare");
    expect(history.turns[1]?.content.length).toBe(AI_HISTORY_MESSAGE_MAX_CHARS);
  });

  it("referințele găsite rămân disponibile, cele mai noi întâi, fără dubluri și în limita stabilită", () => {
    const rows: AiHistoryRow[] = [
      { role: "user", content: "Caută apartamente", createdAt: at(1) },
      { role: "assistant", content: "Am găsit două.", createdAt: at(2), sources: [{ type: "property", id: "p-1", label: "HB-0001" }, { type: "property", id: "p-2", label: "HB-0002" }] },
      { role: "user", content: "Și lead-ul?", createdAt: at(3) },
      { role: "assistant", content: "Lead-ul inventat.", createdAt: at(4), sources: [{ type: "lead", id: "l-1", label: "Client Inventat" }, { type: "property", id: "p-1", label: "HB-0001" }] },
    ];
    expect(buildConversationHistory(rows).references.map((r) => `${r.type}:${r.id}`)).toEqual(["lead:l-1", "property:p-1", "property:p-2"]);
    const many: AiHistoryRow[] = [{ role: "assistant", content: "Multe.", createdAt: at(5), sources: Array.from({ length: 50 }, (_, i) => ({ type: "contact" as const, id: `c-${i}`, label: `Contact ${i}` })) }];
    expect(buildConversationHistory(many).references).toHaveLength(AI_HISTORY_REFERENCES_MAX);
  });

  it("sursele salvate se citesc defensiv", () => {
    expect(parseAiSources(null)).toEqual([]);
    expect(parseAiSources([{ type: "property", id: "p-1", label: "HB-0001" }, { type: "altceva", id: "x" }, { id: 5 }, "text"])).toEqual([{ type: "property", id: "p-1", label: "HB-0001" }]);
  });
});
