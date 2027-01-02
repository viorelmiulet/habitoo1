import { z } from "zod";
import { parseCsvRows } from "@/lib/market/csv";

export const outreachStatuses = ["pending", "sent", "failed", "bounced", "unsubscribed"] as const;
export const outreachStatusLabels: Record<(typeof outreachStatuses)[number], string> = {
  pending: "În așteptare", sent: "Trimise", failed: "Eșuate", bounced: "Respinse", unsubscribed: "Excluse",
};
export const outreachHeaders = ["agency_name", "email", "city", "region", "phone", "website", "address_type", "source_url"] as const;
export type OutreachRow = Record<(typeof outreachHeaders)[number], string>;
export type ImportSummary = { imported: number; duplicates: number; invalid: number; suppressed: number };
export type OutreachList = { id: string; name: string; created_at: string; total: number; counts: Record<(typeof outreachStatuses)[number], number> };
export type OutreachRecipient = OutreachRow & { id: string; status: (typeof outreachStatuses)[number]; created_at: string; sent_at: string | null; error: string | null };
export type OutreachDetail = { name: string; total: number; cities: string[]; rows: OutreachRecipient[] };
const emailSchema = z.string().max(254).email();
export function prepareOutreachCsv(csv: string) {
  if (csv.length > 5_000_000) throw new Error("Fișierul CSV este prea mare (maximum 5 MB).");
  const matrix = parseCsvRows(csv, ",");
  const headers = matrix.shift() ?? [];
  if (headers.map(h => h.trim()).join(",") !== outreachHeaders.join(",")) throw new Error(`Antetul CSV trebuie să fie: ${outreachHeaders.join(",")}`);
  if (matrix.length > 10_000) throw new Error("Importul acceptă maximum 10.000 de rânduri.");
  const seen = new Set<string>();
  const rows: OutreachRow[] = [];
  let invalid = 0, duplicates = 0;
  for (const cells of matrix) {
    const email = (cells[1] ?? "").trim().toLowerCase();
    if (cells.length !== outreachHeaders.length || cells.some(c => c.length > 2000) || !emailSchema.safeParse(email).success) { invalid++; continue; }
    if (seen.has(email)) { duplicates++; continue; }
    seen.add(email);
    const row = Object.fromEntries(outreachHeaders.map((h, i) => [h, h === "email" ? email : (cells[i] ?? "").trim()])) as OutreachRow;
    rows.push(row);
  }
  return { rows, invalid, duplicates };
}

export type OutreachCampaignStatus = "draft" | "ready" | "sending" | "paused" | "completed";
export type OutreachCampaign = { id: string; list_id: string; name: string; subject: string; body_text: string; sender_name: string; footer_text: string; status: OutreachCampaignStatus; updated_at: string };
export type OutreachPreviewRecipient = { agency_name: string | null; city: string | null; email: string; unsubscribe_token: string };
export type OutreachProgress = { status: OutreachCampaignStatus; daily_limit: number; window_start: string; window_end: string; weekdays_only: boolean; delay_seconds: number; counts: Partial<Record<string, number>>; total: number; sent_today: number; last_sent_at: string | null; last_error: string | null; paused_reason: string | null };

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Ora trebuie să fie în formatul HH:MM.");
export const outreachSettingsSchema = z.object({
  daily_limit: z.number().int().min(1).max(1500),
  window_start: hhmm, window_end: hhmm,
  weekdays_only: z.boolean(),
  delay_seconds: z.number().int().min(5).max(3600),
}).refine((v) => v.window_start < v.window_end, "Ora de început trebuie să fie înainte de ora de sfârșit.");
export type OutreachSettings = z.infer<typeof outreachSettingsSchema>;
