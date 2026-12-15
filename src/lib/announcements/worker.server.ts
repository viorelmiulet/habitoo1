/** NL1 — leagă lucrătorul de baza de date (rol de serviciu) și de trimiterea Mailgun existentă. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getMailgunConfig, sendEmail } from "@/lib/mailgun.server";
import { runAnnouncementWorker, type AnnouncementRun, type ClaimedRecipient } from "./worker";

export async function sendAnnouncementMail(m: { fromName: string; to: string; subject: string; html: string; text: string; headers: Record<string, string>; sendKey?: string }) {
  const cfg = getMailgunConfig();
  if (!cfg) return { ok: false as const, error: "Serviciul de email nu este configurat." };
  return sendEmail({
    from: `${m.fromName} <${cfg.defaultFrom}>`, to: [m.to], subject: m.subject, html: m.html, text: m.text,
    headers: m.headers, ...(m.sendKey ? { sendKey: m.sendKey } : {}),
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
        .select("cover_path, cover_alt, materials").eq("id", r.announcement_id).maybeSingle();
      if (mediaError) throw new Error(mediaError.message);
      return { ...r, cover_path: media?.cover_path ?? null, cover_alt: media?.cover_alt ?? null, materials: media?.materials ?? [] };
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
