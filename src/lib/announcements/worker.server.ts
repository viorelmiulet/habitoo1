/** NL1 — leagă lucrătorul de baza de date (rol de serviciu) și de trimiterea Mailgun existentă. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getMailgunConfig, sendEmail } from "@/lib/mailgun.server";
import { ANNOUNCEMENT_REPLY_TO } from "./content";
import { ANNOUNCEMENT_TRACKING } from "./results";
import { runAnnouncementWorker, type AnnouncementRun, type ClaimedRecipient } from "./worker";

export async function sendAnnouncementMail(m: { fromName: string; to: string; subject: string; html: string; text: string; headers: Record<string, string>; sendKey?: string }) {
  const cfg = getMailgunConfig();
  if (!cfg) return { ok: false as const, error: "Serviciul de email nu este configurat." };
  return sendEmail({
    from: `${m.fromName} <${cfg.defaultFrom}>`, to: [m.to], subject: m.subject, html: m.html, text: m.text,
    headers: m.headers, replyTo: ANNOUNCEMENT_REPLY_TO,
    // NW4 — fără pixel de deschidere și fără rescrierea linkurilor de către Mailgun; apăsarea butonului o numărăm noi.
    tracking: ANNOUNCEMENT_TRACKING, ...(m.sendKey ? { sendKey: m.sendKey } : {}),
  });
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
    sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
    now: () => Date.now(),
  }, opts);
}
