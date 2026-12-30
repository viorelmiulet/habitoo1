/** SuperAdmin → Newsletter → un newsletter: ciorna se editează (NW2), restul se urmărește (NL1). */
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useBlocker, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { PageHeader } from "@/components/app/PageHeader";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { appHead } from "@/components/app/app-head";
import { NewsletterEditor, NewsletterPreview, type NewsletterApi } from "@/components/app/newsletter/NewsletterEditor";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { toastError } from "@/lib/errors";
import {
  ANNOUNCEMENT_AUDIENCE_LABELS, ANNOUNCEMENT_CATEGORY_LABELS, ANNOUNCEMENTS_KEY, ANNOUNCEMENT_STATUS_LABELS, RECIPIENT_STATUS_LABELS,
  announcementContentFromRow, formatBucharest, isNewsCategory, type AnnouncementAudience, type AnnouncementCategory,
} from "@/lib/announcements/content";
import {
  ANNOUNCEMENT_MEDIA_BUCKET, announcementFileError, announcementFileMime, announcementMediaPath,
  type AnnouncementFileKind, type AnnouncementMaterial,
} from "@/lib/announcements/media";
import { draftPatch } from "@/lib/announcements/templates";
import type { AgencyResult } from "@/lib/announcements/results";
import { AgencyResults } from "@/components/app/newsletter/NewsletterResults";
import { holdNeedsAction, holdNotice, isSendHold, newsletterState } from "@/lib/announcements/gmail-send";
import { draftNewsletterWithHabi, kickAnnouncements, scheduleAnnouncement, sendAnnouncementTest, startAnnouncement } from "@/lib/announcements/announcements.functions";

export const Route = createFileRoute("/_authenticated/superadmin/comunicari/$id")({
  head: () => appHead("Habitoo CRM — newsletter către agenții"),
  component: AnnouncementDetailPage,
});

type Preview = { recipients: number; unsubscribed: number; agencies: number };
const PAGE = 100;

function AnnouncementDetailPage() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const key = [...ANNOUNCEMENTS_KEY, id];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.from("agency_announcements").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
    refetchInterval: (query) => (query.state.data?.status === "sending" ? 5000 : false),
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ANNOUNCEMENTS_KEY }); };

  if (q.isLoading) return <InlineLoading />;
  if (q.error) return <QueryError error={q.error} onRetry={() => q.refetch()} />;
  const a = q.data;
  if (!a) return <div className="space-y-4"><PageHeader title="Newsletter inexistent" backTo="/superadmin/comunicari" backLabel="Newsletter" /></div>;

  if (a.status === "draft") return <DraftEditor key={a.id} row={a} onChanged={refresh} onDeleted={() => { refresh(); void navigate({ to: "/superadmin/comunicari" }); }} />;
  return (
    <div className="space-y-6">
      <PageHeader
        title={a.subject.trim() || "Newsletter nou"}
        eyebrow={ANNOUNCEMENT_CATEGORY_LABELS[a.category as AnnouncementCategory] ?? "Newsletter"}
        meta={<SentStatus row={a} />}
        backTo="/superadmin/comunicari" backLabel="Newsletter"
      />
      <SentView row={a} onChanged={refresh} />
    </div>
  );
}

type Row = Tables<"agency_announcements">;

/** În editor fișierele se citesc de la adresa curentă a aplicației; în emailuri, de la site-ul Habitoo. */
const mediaBase = () => (typeof window === "undefined" ? undefined : window.location.origin);

/** Încarcă un fișier al comunicării la o cale nouă, greu de ghicit; nimic nu se înlocuiește. */
async function uploadAnnouncementFile(announcementId: string, kind: AnnouncementFileKind, file: File): Promise<AnnouncementMaterial> {
  const problem = announcementFileError(kind, file);
  const mime = announcementFileMime(file.name, file.type);
  if (problem || !mime) throw new Error(problem ?? "Tip de fișier neacceptat.");
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const path = announcementMediaPath(announcementId, file.name, hex);
  const { error } = await supabase.storage.from(ANNOUNCEMENT_MEDIA_BUCKET).upload(path, file, { contentType: mime, cacheControl: "31536000", upsert: false });
  if (error) throw new Error(`Fișierul „${file.name}” nu a putut fi încărcat. Încearcă din nou.`);
  return { path, name: file.name.trim().slice(0, 200), mime, size: file.size };
}

/** Șterge fișierele ciornei care nu mai sunt folosite (toate, când `keep` e gol). Fișierele unei comunicări trimise nu pot fi șterse. */
async function removeUnusedFiles(announcementId: string, keep: string[]) {
  const bucket = supabase.storage.from(ANNOUNCEMENT_MEDIA_BUCKET);
  const { data } = await bucket.list(announcementId, { limit: 1000 });
  const unused = (data ?? []).map((f) => `${announcementId}/${f.name}`).filter((path) => !keep.includes(path));
  if (unused.length) await bucket.remove(unused);
}

/** Ciorna: editorul nou, legat de baza de date, de fișiere și de acțiunile de trimitere. */
function DraftEditor({ row, onChanged, onDeleted }: { row: Row; onChanged: () => void; onDeleted: () => void }) {
  const testFn = useServerFn(sendAnnouncementTest);
  const startFn = useServerFn(startAnnouncement);
  const scheduleFn = useServerFn(scheduleAnnouncement);
  const habiFn = useServerFn(draftNewsletterWithHabi);
  const [unsaved, setUnsaved] = useState(false);
  // Ieșirea din pagină cu modificări nesalvate cere confirmare; la ieșire editorul mai încearcă o dată salvarea.
  useBlocker({
    disabled: !unsaved,
    shouldBlockFn: ({ current, next }) => current.pathname !== next.pathname && !window.confirm("Ciorna are modificări nesalvate. Ieși oricum?"),
  });
  const api = useMemo<NewsletterApi>(() => ({
    mediaBase: mediaBase(),
    save: async (draft) => {
      const { error } = await supabase.from("agency_announcements").update({ ...draftPatch(draft, row.id), sections: draft.sections as unknown as NonNullable<Json>, updated_at: new Date().toISOString() }).eq("id", row.id).eq("status", "draft");
      if (error) throw new Error("Verifică legătura la internet și încearcă din nou.");
    },
    recipients: loadPreview,
    agencies: async () => {
      const { data, error } = await supabase.from("organizations").select("id, name")
        .eq("is_demo", false).neq("status", "cancelled").is("archived_at", null)
        .or("status.neq.suspended,suspended_reason.in.(trial_expired,subscription_expired)").order("name");
      if (error) throw error;
      return data;
    },
    upload: (kind, file) => uploadAnnouncementFile(row.id, kind, file),
    habi: (input) => habiFn({ data: input }),
    cleanup: (keep) => removeUnusedFiles(row.id, keep),
    sendTest: async (content) => {
      const r = await testFn({ data: content });
      if (!r.ok) throw new Error(r.error ?? "Testul nu a putut fi trimis.");
      return r.to ?? "";
    },
    schedule: async (at) => { await scheduleFn({ data: { id: row.id, at } }); },
    send: async () => { const r = await startFn({ data: { id: row.id } }); return r.counts.pending + r.counts.sent + r.counts.failed; },
    remove: async () => {
      await removeUnusedFiles(row.id, []).catch(() => undefined);
      const { error } = await supabase.from("agency_announcements").delete().eq("id", row.id);
      if (error) throw error;
    },
  }), [row.id, testFn, startFn, scheduleFn, habiFn]);
  return (
    <NewsletterEditor row={row} api={api} onChanged={onChanged} onDeleted={onDeleted} onUnsavedChange={setUnsaved}
      header={({ title, meta, actions }) => <PageHeader title={title} eyebrow="Newsletter" meta={meta} actions={actions} backTo="/superadmin/comunicari" backLabel="Newsletter" />} />
  );
}

async function loadPreview(audience: string, orgIds: string[] | null, category: string): Promise<Preview> {
  // `null` = toate agențiile; tipul generat nu îl declară, deși funcția îl acceptă.
  const { data, error } = await supabase.rpc("agency_announcement_preview", { _audience: audience, _org_ids: orgIds as string[], _category: category });
  if (error) throw error;
  return data as unknown as Preview;
}

/** NW6 — starea din antet: „Netrimisă” când nimeni nu a primit nimic, nu „Trimisă”. */
function SentStatus({ row }: { row: Row }) {
  const totals = useQuery({
    queryKey: [...ANNOUNCEMENTS_KEY, row.id, "state"],
    queryFn: async () => {
      const one = async (s: string) => {
        const { count, error } = await supabase.from("agency_announcement_recipients").select("id", { count: "exact", head: true }).eq("announcement_id", row.id).eq("status", s);
        if (error) throw error;
        return count ?? 0;
      };
      const [accepted, failed] = await Promise.all([one("sent"), one("failed")]);
      return { accepted, failed };
    },
    enabled: row.status === "sending" || row.status === "sent",
    refetchInterval: row.status === "sending" ? 5000 : false,
  });
  const st = totals.data ? newsletterState({ status: row.status, ...totals.data, hold: holdOf(row) }) : null;
  return (
    <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-medium", st?.tone === "bad" ? "border-destructive/40 text-destructive" : "border-border")}>
      {st?.label ?? ANNOUNCEMENT_STATUS_LABELS[row.status] ?? row.status}{row.status === "scheduled" ? ` · ${formatBucharest(row.scheduled_at)}` : ""}
    </span>
  );
}
const holdOf = (row: Row) => row.send_hold ?? null;

function SentView({ row, onChanged }: { row: Row; onChanged: () => void }) {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [confirm, setConfirm] = useState<Preview | null>(null);
  const startFn = useServerFn(startAnnouncement);
  const kickFn = useServerFn(kickAnnouncements);
  const live = row.status === "sending";
  const counts = useQuery({
    queryKey: [...ANNOUNCEMENTS_KEY, row.id, "counts"],
    queryFn: async () => {
      const one = async (s?: string) => {
        let q = supabase.from("agency_announcement_recipients").select("id", { count: "exact", head: true }).eq("announcement_id", row.id);
        if (s) q = q.eq("status", s);
        const { count, error } = await q;
        if (error) throw error;
        return count ?? 0;
      };
      const [total, sent, failed, skipped] = await Promise.all([one(), one("sent"), one("failed"), one("skipped")]);
      const { count: retryable, error } = await supabase.from("agency_announcement_recipients").select("id", { count: "exact", head: true })
        .eq("announcement_id", row.id).eq("status", "failed").eq("retryable", true);
      if (error) throw error;
      return { total, sent, failed, skipped, pending: total - sent - failed - skipped, retryable: retryable ?? 0 };
    },
    enabled: row.status !== "scheduled",
    refetchInterval: live ? 5000 : false,
  });
  const list = useQuery({
    queryKey: [...ANNOUNCEMENTS_KEY, row.id, "recipients", status, page],
    queryFn: async () => {
      let q = supabase.from("agency_announcement_recipients").select("id, email, status, error, sent_at, organization_id", { count: "exact" })
        .eq("announcement_id", row.id).order("email").order("id").range(page * PAGE, page * PAGE + PAGE - 1);
      if (status) q = q.eq("status", status);
      const { data, count, error } = await q;
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((r) => r.organization_id))];
      const { data: orgs } = ids.length ? await supabase.from("organizations").select("id, name").in("id", ids) : { data: [] };
      const name = new Map((orgs ?? []).map((o) => [o.id, o.name]));
      return { rows: (data ?? []).map((r) => ({ ...r, agency: name.get(r.organization_id) ?? "—" })), count: count ?? 0 };
    },
    enabled: row.status !== "scheduled",
    refetchInterval: live ? 5000 : false,
  });
  useEffect(() => { setPage(0); }, [status]);
  // NW4 — rezultatele pe agenție: livrare, apăsarea butonului și dezabonări.
  const results = useQuery({
    queryKey: [...ANNOUNCEMENTS_KEY, row.id, "results"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("agency_announcement_results", { _id: row.id });
      if (error) throw error;
      return (data ?? []) as AgencyResult[];
    },
    enabled: row.status !== "scheduled",
    refetchInterval: live ? 5000 : false,
  });

  const unschedule = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc("agency_announcement_schedule", { _id: row.id, _at: null as unknown as string }); if (error) throw error; },
    onSuccess: () => { toast.success("Programarea a fost anulată; newsletterul e din nou ciornă."); onChanged(); },
    onError: (e) => toastError(e),
  });
  const prepare = useMutation({
    mutationFn: () => loadPreview(row.audience, row.organization_ids, row.category),
    onSuccess: (p) => { if (p.recipients === 0) toast.error("Niciun destinatar pentru alegerea făcută."); else setConfirm(p); },
    onError: (e) => toastError(e),
  });
  const sendNow = useMutation({
    mutationFn: () => startFn({ data: { id: row.id } }),
    onSuccess: () => { setConfirm(null); toast.success("Trimiterea a pornit."); onChanged(); },
    onError: (e) => { setConfirm(null); toastError(e); onChanged(); },
  });
  const retry = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("agency_announcement_retry_failed", { _id: row.id });
      if (error) throw error;
      if (data) await kickFn().catch(() => null);
      return data ?? 0;
    },
    onSuccess: (n) => { toast.success(n ? `${n} ${n === 1 ? "destinatar reluat" : "destinatari reluați"}.` : "Nimic de reluat."); void qc.invalidateQueries({ queryKey: ANNOUNCEMENTS_KEY }); onChanged(); },
    onError: (e) => toastError(e),
  });
  const c = counts.data;
  // NW6 — de ce stă trimiterea: contul refuză (așteaptă „Reia cei eșuați”) sau limita zilnică (continuă singură).
  const hold = holdOf(row);
  const notice = holdNotice(row.status, hold);
  const needsAction = Boolean(notice) && isSendHold(hold) && holdNeedsAction(hold);
  const holdUntil = notice && !needsAction ? (row.send_hold_until ?? null) : null;
  const qc = useQueryClient();
  const content = announcementContentFromRow(row);
  const pages = Math.max(1, Math.ceil((list.data?.count ?? 0) / PAGE));

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        {row.status === "scheduled" ? (
          <section className="space-y-3 rounded-xl border border-border bg-card p-5">
            <p className="text-sm">Pleacă la <strong>{formatBucharest(row.scheduled_at)}</strong> (ora României), către {ANNOUNCEMENT_AUDIENCE_LABELS[row.audience as AnnouncementAudience]?.toLowerCase()}{row.organization_ids ? ` din ${row.organization_ids.length} agenții alese` : " din toate agențiile"}. Destinatarii se stabilesc la trimitere.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={unschedule.isPending} onClick={() => unschedule.mutate()}>Anulează programarea</Button>
              <Button disabled={prepare.isPending || sendNow.isPending} onClick={() => prepare.mutate()}><Send className="size-4" />Trimite acum</Button>
            </div>
          </section>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {([["Destinatari", c?.total], ["Trimise", c?.sent], ["Eșuate", c?.failed], ["Sărite", c?.skipped], ["În așteptare", c?.pending]] as const).map(([label, n]) => (
                <div key={label} className="rounded-xl border border-border bg-card p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums">{n ?? "—"}</dd></div>
              ))}
            </dl>
            {notice ? (
              <p role="status" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                {notice}{holdUntil ? ` Cel mai devreme: ${formatBucharest(holdUntil)} (ora României).` : ""}{needsAction && c?.pending ? ` ${c.pending} ${c.pending === 1 ? "destinatar nu a fost atins" : "destinatari nu au fost atinși"}.` : ""}
              </p>
            ) : c && row.status === "sent" && c.sent === 0 && c.failed > 0 ? (
              <p role="status" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">Niciun e-mail nu a plecat. Motivul este scris la fiecare destinatar, mai jos.</p>
            ) : live ? <p className="text-sm text-muted-foreground" aria-live="polite">Trimiterea e în curs; pagina se actualizează singură.</p> : null}
            {c?.retryable || (needsAction && c?.pending) ? <Button variant="outline" disabled={retry.isPending} onClick={() => retry.mutate()}>Reia cei eșuați{c?.retryable ? ` (${c.retryable})` : ""}</Button> : null}
            {results.isLoading ? <InlineLoading /> : results.error ? <QueryError error={results.error} onRetry={() => results.refetch()} /> : <AgencyResults rows={results.data ?? []} />}
            <h2 className="pt-2 text-lg font-semibold">Destinatari</h2>
            <div className="flex flex-wrap gap-2">
              {["", "sent", "failed", "skipped", "pending"].map((s) => (
                <Button key={s || "all"} size="sm" variant={status === s ? "default" : "outline"} aria-pressed={status === s} onClick={() => setStatus(s)}>{s ? RECIPIENT_STATUS_LABELS[s] : "Toți"}</Button>
              ))}
            </div>
            {list.isLoading ? <InlineLoading /> : list.error ? <QueryError error={list.error} onRetry={() => list.refetch()} /> : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-muted-foreground"><tr><th className="p-3">Destinatar</th><th className="p-3">Agenție</th><th className="p-3">Stare</th></tr></thead>
                  <tbody>
                    {list.data?.rows.length ? list.data.rows.map((r) => (
                      <tr key={r.id} className="border-b border-border last:border-0">
                        <td className="p-3 break-all">{r.email}</td>
                        <td className="p-3">{r.agency}</td>
                        <td className="p-3">
                          <span className={r.status === "failed" ? "font-medium text-destructive" : ""}>{RECIPIENT_STATUS_LABELS[r.status] ?? r.status}</span>
                          {r.error ? <span className="block text-xs text-muted-foreground">{r.error}</span> : r.sent_at ? <span className="block text-xs text-muted-foreground">{formatBucharest(r.sent_at)}</span> : null}
                        </td>
                      </tr>
                    )) : <tr><td colSpan={3} className="p-6 text-center text-muted-foreground">Niciun destinatar.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
            {pages > 1 ? (
              <div className="flex items-center gap-3 text-sm">
                <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Înapoi</Button>
                <span>Pagina {page + 1} din {pages}</span>
                <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Înainte</Button>
              </div>
            ) : null}
          </>
        )}
      </div>
      <NewsletterPreview content={content} mediaBase={mediaBase()} device="desktop" news={isNewsCategory(row.category)} />
      <AlertDialog open={confirm !== null} onOpenChange={(o) => { if (!o && !sendNow.isPending) setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Trimiți către {confirm?.recipients ?? 0} destinatari?</AlertDialogTitle>
            <AlertDialogDescription>E-mailurile pleacă pe rând, în fundal. După pornire, newsletterul nu mai poate fi modificat sau oprit.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sendNow.isPending}>Renunță</AlertDialogCancel>
            <AlertDialogAction disabled={sendNow.isPending} onClick={(e) => { e.preventDefault(); sendNow.mutate(); }}>Trimite</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
