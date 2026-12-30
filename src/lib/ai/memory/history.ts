/**
 * Istoricul trimis modelului (HA1) — reguli pure.
 *
 * Ultimele mesaje intră întregi, în limita unui buget de lungime; cele mai vechi devin un rezumat scurt, extras din
 * mesaje (fără un alt apel la AI, deci fără credite în plus). Referințele găsite de căutările anterioare (anunțuri,
 * lead-uri, contacte) rămân disponibile cu identificatorul lor, ca întrebarea următoare să nu le caute din nou.
 */
import type { AiSource } from "../gateway/types";

/** Lungimea totală a mesajelor recente trimise modelului. */
export const AI_HISTORY_BUDGET_CHARS = 6000;
/** Un singur mesaj din istoric nu ocupă mai mult de atât. */
export const AI_HISTORY_MESSAGE_MAX_CHARS = 1500;
/** Lungimea rezumatului mesajelor mai vechi. */
export const AI_HISTORY_SUMMARY_MAX_CHARS = 800;
/** Câte mesaje se citesc din conversație pentru istoric. */
export const AI_HISTORY_LOAD_MESSAGES = 60;
/** Câte referințe din conversație rămân disponibile. */
export const AI_HISTORY_REFERENCES_MAX = 20;

export type AiHistoryRow = { role: string; content: string; createdAt: string; sources?: AiSource[] };
export type AiHistoryTurn = { role: "user" | "assistant"; content: string };
export type AiConversationHistory = {
  /** Mesajele recente, în ordine, începând cu o întrebare a utilizatorului. */
  turns: AiHistoryTurn[];
  /** Rândurile rezumatului celor mai vechi; gol când toată conversația a încăput. */
  summary: string[];
  /** Ce au găsit căutările din conversație, cele mai noi întâi. */
  references: AiSource[];
};

const SOURCE_TYPES = ["property", "contact", "lead", "acp", "prospect", "guide"] as const;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Sursele unui mesaj salvat, citite defensiv (coloana este JSON). */
export function parseAiSources(value: unknown): AiSource[] {
  if (!Array.isArray(value)) return [];
  const out: AiSource[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const type = row["type"], id = row["id"], label = row["label"];
    if (typeof type !== "string" || typeof id !== "string" || id === "") continue;
    if (!(SOURCE_TYPES as readonly string[]).includes(type)) continue;
    out.push({ type: type as AiSource["type"], id, label: typeof label === "string" ? label : "" });
  }
  return out;
}

export function buildConversationHistory(rows: AiHistoryRow[]): AiConversationHistory {
  const clean = rows.filter((row) => (row.role === "user" || row.role === "assistant") && row.content.trim() !== "");

  // Mesajele recente: de la cel mai nou spre cel mai vechi, cât încape în buget.
  let used = 0;
  let start = clean.length;
  for (let index = clean.length - 1; index >= 0; index -= 1) {
    const length = Math.min(clean[index]?.content.length ?? 0, AI_HISTORY_MESSAGE_MAX_CHARS) + 2;
    if (used + length > AI_HISTORY_BUDGET_CHARS) break;
    used += length;
    start = index;
  }
  // Istoricul începe cu o întrebare, nu cu un răspuns rămas fără ea.
  while (start < clean.length && clean[start]?.role !== "user") start += 1;

  const turns: AiHistoryTurn[] = [];
  for (const row of clean.slice(start)) {
    const role = row.role === "assistant" ? "assistant" : "user";
    const content = clip(row.content.trim(), AI_HISTORY_MESSAGE_MAX_CHARS);
    const last = turns[turns.length - 1];
    // Două mesaje la rând de la aceeași parte (un răspuns care nu a mai venit) se trimit ca unul singur.
    if (last && last.role === role) last.content = `${last.content}\n\n${content}`;
    else turns.push({ role, content });
  }

  const older = clean.slice(0, start);
  const lines: string[] = [];
  let length = 0;
  for (let index = older.length - 1; index >= 0; index -= 1) {
    const row = older[index];
    if (!row) continue;
    const line = row.role === "user" ? `Utilizator: ${clip(oneLine(row.content), 120)}` : `Habi: ${clip(oneLine(row.content), 160)}`;
    if (length + line.length + 1 > AI_HISTORY_SUMMARY_MAX_CHARS - 60) break;
    length += line.length + 1;
    lines.unshift(line);
  }
  const skipped = older.length - lines.length;
  const summary = older.length === 0 ? [] : skipped > 0 ? [`(${skipped} mesaje mai vechi nu sunt incluse)`, ...lines] : lines;

  const references: AiSource[] = [];
  const seen = new Set<string>();
  for (let index = rows.length - 1; index >= 0 && references.length < AI_HISTORY_REFERENCES_MAX; index -= 1) {
    for (const source of rows[index]?.sources ?? []) {
      // Un ghid de pagină nu este o înregistrare găsită: nu intră în ce i se amintește modelului.
      if (source.type === "guide") continue;
      const key = `${source.type}:${source.id}`;
      if (seen.has(key) || references.length >= AI_HISTORY_REFERENCES_MAX) continue;
      seen.add(key);
      references.push(source);
    }
  }

  return { turns, summary, references };
}

/** Lungimea adăugată cererii de istoric (pentru rapoarte și teste). */
export function conversationHistoryChars(history: AiConversationHistory): number {
  return (
    history.turns.reduce((sum, turn) => sum + turn.content.length, 0) +
    history.summary.reduce((sum, line) => sum + line.length + 1, 0) +
    history.references.reduce((sum, ref) => sum + ref.type.length + ref.id.length + ref.label.length + 30, 0)
  );
}
