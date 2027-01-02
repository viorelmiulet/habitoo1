// Campanii email (prospectare) — nucleele paginii SuperAdmin → Campanii email, chemate și de aplicația de telefon.
// Cine cheamă a verificat deja că utilizatorul este superadmin; totul trece prin clientul lui, deci regulile bazei de
// date (funcțiile `outreach_*`) se aplică la fel. Nimic de aici nu trimite fără `outreachTestCore`.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import type { ImportSummary, OutreachCampaign, OutreachCampaignStatus, OutreachDetail, OutreachList, OutreachPreviewRecipient, OutreachProgress, OutreachSettings } from "@/lib/outreach";

type Db = SupabaseClient<Database>;

export async function outreachListsCore(db: Db): Promise<OutreachList[]> {
  const { data, error } = await db.rpc("outreach_list_summaries");
  if (error) throw new Error("Listele nu au putut fi încărcate.");
  return data as unknown as OutreachList[];
}

export async function outreachImportCore(db: Db, data: { name: string; csv: string; listId?: string | undefined }): Promise<ImportSummary & { list_id: string }> {
  const { prepareOutreachCsv } = await import("@/lib/outreach");
  const prepared = prepareOutreachCsv(data.csv);
  const { data: result, error } = await db.rpc("outreach_import", {
    _name: data.name, _rows: prepared.rows, _invalid: prepared.invalid, _duplicates: prepared.duplicates,
    ...(data.listId ? { _list_id: data.listId } : {}),
  });
  if (error) throw new Error("Importul nu a fost salvat. Încearcă din nou.");
  return result as unknown as ImportSummary & { list_id: string };
}

export async function outreachDetailCore(db: Db, data: { listId: string; q: string; status: string; city: string; page: number }): Promise<OutreachDetail> {
  const { data: result, error } = await db.rpc("outreach_list_detail", { _list_id: data.listId, _q: data.q, _status: data.status, _city: data.city, _page: data.page });
  if (error) throw new Error("Lista nu a putut fi încărcată.");
  return result as unknown as OutreachDetail;
}

export async function outreachExcludeCore(db: Db, id: string): Promise<{ ok: true }> {
  const { error } = await db.rpc("outreach_exclude", { _recipient_id: id });
  if (error) throw new Error("Excluderea nu a fost salvată.");
  return { ok: true };
}

export async function outreachCampaignCore(db: Db, listId: string): Promise<{ campaign: OutreachCampaign | null; recipient: OutreachPreviewRecipient | null }> {
  const [{ data: campaign, error }, { data: recipient, error: rErr }] = await Promise.all([
    db.from("outreach_campaigns").select("id,list_id,name,subject,body_text,sender_name,footer_text,status,updated_at").eq("list_id", listId).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("outreach_recipients").select("agency_name,city,email,unsubscribe_token").eq("list_id", listId).order("created_at").order("id").limit(1).maybeSingle(),
  ]);
  if (error || rErr) throw new Error("Mesajul nu a putut fi încărcat.");
  return { campaign: campaign as OutreachCampaign | null, recipient: recipient as OutreachPreviewRecipient | null };
}

export async function outreachSaveCampaignCore(db: Db, data: { listId: string; id: string | null; campaign?: unknown }): Promise<{ id: string }> {
  const { validateCampaign } = await import("./outreach-message");
  const valid = validateCampaign(data.campaign);
  if (!valid.ok) throw new Error(valid.error);
  if (data.id) {
    const { data: cur } = await db.from("outreach_campaigns").select("status").eq("id", data.id).maybeSingle();
    if (cur && cur.status !== "draft" && cur.status !== "ready") throw new Error("Mesajul nu se poate modifica după pornirea trimiterii.");
  }
  const q = data.id
    ? db.from("outreach_campaigns").update(valid.value).eq("id", data.id).eq("list_id", data.listId)
    : db.from("outreach_campaigns").insert({ ...valid.value, list_id: data.listId });
  const { data: row, error } = await q.select("id").single();
  if (error || !row) throw new Error("Mesajul nu a fost salvat.");
  return { id: row.id };
}

export async function outreachTestCore(db: Db, data: { campaignId: string; to: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const { runTestSend } = await import("./outreach-message");
  return runTestSend({
    loadCampaign: async (id) => { const { data: c } = await db.from("outreach_campaigns").select("list_id,name,subject,body_text,sender_name,footer_text,status").eq("id", id).maybeSingle(); return c ? { ...c, status: c.status === "ready" ? "ready" as const : "draft" as const } : null; },
    firstRecipient: async (listId) => { const { data: r } = await db.from("outreach_recipients").select("agency_name,city,unsubscribe_token").eq("list_id", listId).order("created_at").order("id").limit(1).maybeSingle(); return r; },
    take: async (id, to) => { const { data: ok, error } = await db.rpc("outreach_test_send_take", { _campaign_id: id, _to: to }); if (error) throw new Error("Trimiterea de test nu a putut fi înregistrată."); return ok === true; },
    // Gmail of the platform only — outreach has no other transport.
    send: async (msg) => { const { sendWorkspaceGmail } = await import("./gmail/gmail-workspace.server"); return sendWorkspaceGmail(msg); },
  }, data.campaignId, data.to);
}

export async function outreachProgressCore(db: Db, campaignId: string): Promise<OutreachProgress | null> {
  const { data: p, error } = await db.rpc("outreach_campaign_progress", { _campaign_id: campaignId });
  if (error) throw new Error("Progresul nu a putut fi încărcat.");
  return p as unknown as OutreachProgress | null;
}

export async function outreachControlCore(db: Db, data: { campaignId: string; action: "start" | "pause" | "resume" | "settings"; settings?: OutreachSettings | undefined }): Promise<{ status: OutreachCampaignStatus }> {
  if (data.action === "settings" && !data.settings) throw new Error("Setări lipsă.");
  const { data: status, error } = await db.rpc("outreach_campaign_control", { _campaign_id: data.campaignId, _action: data.action, ...(data.settings ? { _settings: data.settings } : {}) });
  if (error) throw new Error(error.message || "Acțiunea nu a fost salvată.");
  return { status: status as OutreachCampaignStatus };
}

export async function outreachRecipientActionCore(db: Db, data: { id: string; action: "retry" | "bounce" }): Promise<{ ok: true }> {
  const { error } = await db.rpc("outreach_recipient_action", { _recipient_id: data.id, _action: data.action });
  if (error) throw new Error(error.message || "Acțiunea nu a fost salvată.");
  return { ok: true };
}
