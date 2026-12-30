/** NL1 — leagă lucrătorul de baza de date (rol de serviciu) și, din NW6, de Gmail-ul platformei. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendAnnouncementViaGmail } from "./gmail-send";
import { runAnnouncementWorker, type AnnouncementRun, type ClaimedRecipient } from "./worker";

/** NW6 — testul, trimiterea și reluarea pleacă numai prin Gmail-ul platformei; nu există trecere pe Mailgun. */
export async function sendAnnouncementMail(m: { fromName: string; to: string; subject: string; html: string; text: string; headers: Record<string, string>; sendKey?: string }) {
  const { sendWorkspaceGmail } = await import("@/lib/gmail/gmail-workspace.server");
  return sendAnnouncementViaGmail(m, sendWorkspaceGmail);
}

export async function runAnnouncements(opts: { max?: number; budgetMs?: number } = {}): Promise<AnnouncementRun> {
  return runAnnouncementWorker({
    claim: async () => {
      const { data, error } = await supabaseAdmin.rpc("agency_announcement_claim", { _limit: 1 });
      if (error) throw new Error(error.message);
      const r = ((data ?? [])[0] as ClaimedRecipient | undefined) ?? null;
      if (!r) return null;
      // NL2 — coperta și materialele se citesc separat, fără a schimba funcția de luare a destinatarilor.
      const { data: media, error: mediaError } = await supabaseAdmin.from("agency_announcements")
        .select("cover_path, cover_alt, materials, sections").eq("id", r.announcement_id).maybeSingle();
      if (mediaError) throw new Error(mediaError.message);
      // NW1 — numele destinatarului se citește doar când newsletterul are secțiuni (pentru `{prenume}`).
      const sections = media?.sections ?? [];
      let fullName: string | null = null;
      // NW4 — codul privat al destinatarului se citește mereu: leagă butonul și dezabonarea de acest newsletter.
      const { data: rec } = await supabaseAdmin.from("agency_announcement_recipients").select("user_id, click_code").eq("id", r.recipient_id).maybeSingle();
      if (Array.isArray(sections) && sections.length) {
        if (rec?.user_id) {
          const { data: profile } = await supabaseAdmin.from("profiles").select("full_name").eq("id", rec.user_id).maybeSingle();
          fullName = profile?.full_name ?? null;
        }
      }
      return { ...r, cover_path: media?.cover_path ?? null, cover_alt: media?.cover_alt ?? null, materials: media?.materials ?? [], sections, full_name: fullName, click_code: rec?.click_code ?? null };
    },
    send: sendAnnouncementMail,
    result: async (id, r) => {
      const { error } = await supabaseAdmin.rpc("agency_announcement_result", {
        _recipient_id: id, _ok: r.ok, _error: r.error ?? "", _provider_id: r.providerId ?? "", _retryable: r.retryable ?? false,
      });
      if (error) throw new Error(error.message);
    },
    hold: async (id, reason) => {
      const { error } = await supabaseAdmin.rpc("agency_announcement_hold", { _recipient_id: id, _reason: reason });
      if (error) throw new Error(error.message);
    },
    sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
    now: () => Date.now(),
  }, opts);
}
