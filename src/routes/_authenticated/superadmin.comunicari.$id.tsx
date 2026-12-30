/** SuperAdmin → Comunicări → o comunicare: ciorna se editează, restul se urmărește (NL1). */
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bold, Download, Heading2, ImagePlus, Link2, List, Send, Trash2, Upload, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { PageHeader } from "@/components/app/PageHeader";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { appHead } from "@/components/app/app-head";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import {
  ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_AUDIENCE_LABELS, ANNOUNCEMENT_CATEGORIES, ANNOUNCEMENT_CATEGORY_LABELS,
  ANNOUNCEMENTS_KEY, ANNOUNCEMENT_STATUS_LABELS, RECIPIENT_STATUS_LABELS, announcementErrors, bucharestLocalToIso, formatBucharest,
  announcementContentFromRow, announcementImageLine, announcementMediaErrors, announcementMediaPaths,
  isNewsCategory, isoToBucharestLocal, renderAnnouncementEmail, type AnnouncementAudience, type AnnouncementCategory, type AnnouncementContent,
} from "@/lib/announcements/content";
import {
  ANNOUNCEMENT_IMAGE_ACCEPT, ANNOUNCEMENT_MATERIAL_ACCEPT, ANNOUNCEMENT_MATERIALS_MAX, ANNOUNCEMENT_MEDIA_BUCKET,
  announcementFileError, announcementFileMime, announcementMediaPath, announcementMediaUrl, formatBytes, materialTypeLabel,
  parseAnnouncementMaterials, type AnnouncementFileKind, type AnnouncementMaterial,
} from "@/lib/announcements/media";
import { parseAnnouncementSections } from "@/lib/announcements/sections";
import { kickAnnouncements, sendAnnouncementTest, startAnnouncement } from "@/lib/announcements/announcements.functions";

export const Route = createFileRoute("/_authenticated/superadmin/comunicari/$id")({
  head: () => appHead("Habitoo CRM — comunicare către agenții"),
  component: AnnouncementDetailPage,
});

type Draft = {
  category: AnnouncementCategory; subject: string; body: string; buttonLabel: string; buttonUrl: string;
  coverPath: string; coverAlt: string; materials: AnnouncementMaterial[];
  audience: AnnouncementAudience; allAgencies: boolean; organizationIds: string[]; inApp: boolean; scheduleLocal: string;
};
type Preview = { recipients: number; unsubscribed: number; agencies: number };
const PREVIEW_TOKEN = "0".repeat(64);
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
  if (!a) return <div className="space-y-4"><PageHeader title="Comunicare inexistentă" backTo="/superadmin/comunicari" backLabel="Comunicări" /></div>;

  return (
    <div className="space-y-6">
      <PageHeader
        title={a.subject.trim() || "Comunicare nouă"}
        eyebrow={ANNOUNCEMENT_CATEGORY_LABELS[a.category as AnnouncementCategory] ?? "Comunicare"}
        meta={<span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium">{ANNOUNCEMENT_STATUS_LABELS[a.status] ?? a.status}{a.status === "scheduled" ? ` · ${formatBucharest(a.scheduled_at)}` : ""}</span>}
        backTo="/superadmin/comunicari" backLabel="Comunicări"
      />
      {a.status === "draft"
        ? <DraftEditor key={a.id} row={a} onChanged={refresh} onDeleted={() => { refresh(); void navigate({ to: "/superadmin/comunicari" }); }} />
        : <SentView row={a} onChanged={refresh} />}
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

function EmailPreview({ row }: { row: AnnouncementContent }) {
  const html = useMemo(() => renderAnnouncementEmail({ ...row, subject: row.subject || "Subiectul comunicării" }, { token: PREVIEW_TOKEN, mediaBase: mediaBase(), firstName: "Ana" }).html, [row]);
  return (
    <div>
      <p className="mb-2 text-sm font-medium">Previzualizare email</p>
      {/* sandbox fără drepturi: previzualizarea nu rulează scripturi și nu navighează. */}
      <iframe title="Previzualizare email" sandbox="" srcDoc={html} className="h-[640px] w-full rounded-xl border border-border bg-white" />
      {isNewsCategory(row.category) ? <p className="mt-2 text-xs text-muted-foreground">Linkul de dezabonare din previzualizare e un exemplu; fiecare destinatar primește linkul lui.</p>
        : <p className="mt-2 text-xs text-muted-foreground">Mesaj de serviciu: se trimite tuturor destinatarilor aleși, fără link de dezabonare.</p>}
    </div>
  );
}

function DraftEditor({ row, onChanged, onDeleted }: { row: Row; onChanged: () => void; onDeleted: () => void }) {
  const [d, setD] = useState<Draft>(() => ({
    category: row.category as AnnouncementCategory, subject: row.subject, body: row.body,
    buttonLabel: row.button_label ?? "", buttonUrl: row.button_url ?? "",
    coverPath: row.cover_path ?? "", coverAlt: row.cover_alt ?? "", materials: parseAnnouncementMaterials(row.materials),
    audience: row.audience as AnnouncementAudience, allAgencies: row.organization_ids === null,
    organizationIds: row.organization_ids ?? [], inApp: row.in_app, scheduleLocal: isoToBucharestLocal(row.scheduled_at),
  }));
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const materialInput = useRef<HTMLInputElement>(null);
  const [imageAlt, setImageAlt] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "send" | "schedule"; preview: Preview; at?: string } | null>(null);
  const testFn = useServerFn(sendAnnouncementTest);
  const startFn = useServerFn(startAnnouncement);

  const agencies = useQuery({
    queryKey: ["superadmin", "announcement-agencies"],
    queryFn: async () => {
      const { data, error } = await supabase.from("organizations").select("id, name")
        .eq("is_demo", false).neq("status", "cancelled").is("archived_at", null)
        .or("status.neq.suspended,suspended_reason.in.(trial_expired,subscription_expired)").order("name");
      if (error) throw error;
      return data;
    },
  });
  const orgIds = d.allAgencies ? null : d.organizationIds;
  const previewQ = useQuery({
    queryKey: ["superadmin", "announcement-preview", d.audience, d.category, orgIds],
    queryFn: () => loadPreview(d.audience, orgIds, d.category),
  });
  const content: AnnouncementContent = {
    category: d.category, subject: d.subject, body: d.body, buttonLabel: d.buttonLabel || null, buttonUrl: d.buttonUrl || null,
    coverPath: d.coverPath || null, coverAlt: d.coverAlt || null, materials: d.materials,
    // NW1 — secțiunile salvate se păstrează și se văd în previzualizare; editorul lor vine separat.
    sections: parseAnnouncementSections(row.sections),
  };
  const errors = announcementErrors(content);
  if (!d.allAgencies && d.organizationIds.length === 0) errors.push("Alege cel puțin o agenție.");

  async function persist() {
    // Coperta, imaginile și materialele se verifică și la salvarea ciornei.
    const mediaProblem = announcementMediaErrors(content)[0];
    if (mediaProblem) throw new Error(mediaProblem);
    const { error } = await supabase.from("agency_announcements").update({
      category: d.category, subject: d.subject.trim(), body: d.body,
      button_label: d.buttonLabel.trim() || null, button_url: d.buttonUrl.trim() || null,
      cover_path: d.coverPath || null, cover_alt: d.coverPath ? d.coverAlt.trim() : null, materials: d.materials,
      audience: d.audience, organization_ids: orgIds, in_app: d.inApp, updated_at: new Date().toISOString(),
    }).eq("id", row.id);
    if (error) throw error;
    // Fișierele scoase din comunicare se șterg abia după ce ciorna salvată nu le mai folosește.
    await removeUnusedFiles(row.id, announcementMediaPaths(content)).catch(() => undefined);
  }
  const upload = useMutation({
    mutationFn: async (job: { kind: "cover" | "image" | "material"; files: File[]; alt?: string; at?: number }) => {
      if (job.kind === "material" && d.materials.length + job.files.length > ANNOUNCEMENT_MATERIALS_MAX)
        throw new Error(`Poți adăuga cel mult ${ANNOUNCEMENT_MATERIALS_MAX} materiale de descărcat.`);
      const done: AnnouncementMaterial[] = [];
      for (const file of job.files) done.push(await uploadAnnouncementFile(row.id, job.kind === "material" ? "material" : "image", file));
      return { ...job, done };
    },
    onSuccess: ({ kind, done, alt, at }) => {
      const first = done[0];
      if (kind === "material") setD((p) => ({ ...p, materials: [...p.materials, ...done].slice(0, ANNOUNCEMENT_MATERIALS_MAX) }));
      else if (kind === "cover" && first) setD((p) => ({ ...p, coverPath: first.path }));
      else if (first) {
        setD((p) => {
          const pos = Math.min(at ?? p.body.length, p.body.length);
          const head = p.body.slice(0, pos), tail = p.body.slice(pos);
          return { ...p, body: `${head}${head && !head.endsWith("\n\n") ? (head.endsWith("\n") ? "\n" : "\n\n") : ""}${announcementImageLine(alt ?? "", first.path)}\n\n${tail.replace(/^\n+/, "")}` };
        });
        setImageAlt(null);
      }
    },
    onError: (e) => toastError(e),
  });
  const pick = (kind: "cover" | "image" | "material") => (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    upload.mutate({ kind, files, ...(kind === "image" ? { alt: (imageAlt ?? "").trim(), at: bodyRef.current?.selectionStart ?? d.body.length } : {}) });
  };
  const save = useMutation({ mutationFn: persist, onSuccess: () => { toast.success("Ciorna a fost salvată."); onChanged(); }, onError: (e) => toastError(e) });
  const test = useMutation({
    mutationFn: async () => {
      if (errors.length) throw new Error(errors[0]);
      const r = await testFn({ data: content });
      if (!r.ok) throw new Error(r.error ?? "Testul nu a putut fi trimis.");
      return r.to ?? "";
    },
    onSuccess: (to) => toast.success(`Testul a fost trimis la ${to}.`),
    onError: (e) => toastError(e),
  });
  // Înainte de confirmare: ciorna se salvează și numărul de destinatari se recalculează.
  const prepare = useMutation({
    mutationFn: async (kind: "send" | "schedule") => {
      if (errors.length) throw new Error(errors[0]);
      let at: string | undefined;
      if (kind === "schedule") {
        const iso = bucharestLocalToIso(d.scheduleLocal);
        if (!iso) throw new Error("Alege data și ora programării.");
        if (Date.parse(iso) <= Date.now()) throw new Error("Alege o dată și o oră din viitor.");
        at = iso;
      }
      await persist();
      const preview = await loadPreview(d.audience, orgIds, d.category);
      if (preview.recipients === 0) throw new Error("Niciun destinatar pentru alegerea făcută.");
      return { kind, preview, ...(at ? { at } : {}) };
    },
    onSuccess: (c) => setConfirm(c),
    onError: (e) => toastError(e),
  });
  const commit = useMutation({
    mutationFn: async () => {
      if (!confirm) return "";
      if (confirm.kind === "schedule") {
        const { error } = await supabase.rpc("agency_announcement_schedule", { _id: row.id, _at: confirm.at ?? "" });
        if (error) throw error;
        return `Comunicarea e programată pentru ${formatBucharest(confirm.at)}.`;
      }
      const r = await startFn({ data: { id: row.id } });
      return `Trimiterea a pornit către ${r.counts.pending + r.counts.sent + r.counts.failed} destinatari.`;
    },
    onSuccess: (msg) => { setConfirm(null); if (msg) toast.success(msg); onChanged(); },
    onError: (e) => { setConfirm(null); toastError(e); onChanged(); },
  });
  const remove = useMutation({
    mutationFn: async () => {
      await removeUnusedFiles(row.id, []).catch(() => undefined);
      const { error } = await supabase.from("agency_announcements").delete().eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Ciorna a fost ștearsă."); onDeleted(); },
    onError: (e) => toastError(e),
  });

  function insert(before: string, after = "", placeholder = "") {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? d.body.length, end = el?.selectionEnd ?? d.body.length;
    const picked = d.body.slice(start, end) || placeholder;
    set("body", d.body.slice(0, start) + before + picked + after + d.body.slice(end));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + before.length, start + before.length + picked.length); });
  }
  const linePrefix = (prefix: string, placeholder: string) => {
    const start = bodyRef.current?.selectionStart ?? d.body.length;
    insert(start > 0 && d.body[start - 1] !== "\n" ? `\n${prefix}` : prefix, "", placeholder);
  };
  const busy = save.isPending || prepare.isPending || commit.isPending || remove.isPending || upload.isPending;
  const p = previewQ.data;

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Categorie</legend>
            <div className="flex flex-wrap gap-2">
              {ANNOUNCEMENT_CATEGORIES.map((c) => (
                <Button key={c} type="button" size="sm" variant={d.category === c ? "default" : "outline"} aria-pressed={d.category === c} onClick={() => set("category", c)}>{ANNOUNCEMENT_CATEGORY_LABELS[c]}</Button>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2"><Label htmlFor="ann-subject">Subiect</Label><Input id="ann-subject" maxLength={200} value={d.subject} onChange={(e) => set("subject", e.target.value)} /></div>
          <div className="space-y-2">
            <Label htmlFor="ann-body">Text</Label>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="sm" variant="outline" onClick={() => linePrefix("## ", "Titlu")}><Heading2 className="size-4" />Titlu</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => insert("**", "**", "text îngroșat")}><Bold className="size-4" />Bold</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => linePrefix("- ", "element")}><List className="size-4" />Listă</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => insert("[", "](https://)", "textul linkului")}><Link2 className="size-4" />Link</Button>
              <Button type="button" size="sm" variant="outline" aria-expanded={imageAlt !== null} onClick={() => setImageAlt(imageAlt === null ? "" : null)}><ImagePlus className="size-4" />Imagine</Button>
            </div>
            {imageAlt !== null ? (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <Label htmlFor="ann-image-alt">Text alternativ (ce se vede în imagine)</Label>
                <Input id="ann-image-alt" maxLength={200} value={imageAlt} onChange={(e) => setImageAlt(e.target.value)} />
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" disabled={!imageAlt.trim() || upload.isPending} onClick={() => imageInput.current?.click()}><Upload className="size-4" />{upload.isPending ? "Se încarcă…" : "Alege imaginea și inserează"}</Button>
                  <span className="text-xs text-muted-foreground">JPG sau PNG, maximum 5 MB. Imaginea apare în locul cursorului din text.</span>
                </div>
                <input ref={imageInput} type="file" accept={ANNOUNCEMENT_IMAGE_ACCEPT} className="sr-only" tabIndex={-1} aria-label="Fișierul imaginii din text" onChange={pick("image")} />
              </div>
            ) : null}
            <Textarea id="ann-body" ref={bodyRef} rows={14} value={d.body} onChange={(e) => set("body", e.target.value)} />
            <p className="text-xs text-muted-foreground">Un rând gol începe un paragraf nou. Titlu: „## ”, listă: „- ”, bold: „**text**”, link: „[text](https://…)”.</p>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Imagine de copertă (opțional)</p>
            {d.coverPath ? (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <img src={announcementMediaUrl(d.coverPath, { base: mediaBase() })} alt={d.coverAlt} className="max-h-48 w-full rounded-md object-contain" />
                <Label htmlFor="ann-cover-alt">Text alternativ (obligatoriu)</Label>
                <Input id="ann-cover-alt" maxLength={200} value={d.coverAlt} onChange={(e) => set("coverAlt", e.target.value)} />
                <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => setD((p) => ({ ...p, coverPath: "", coverAlt: "" }))}><X className="size-4" />Elimină coperta</Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" disabled={upload.isPending} onClick={() => coverInput.current?.click()}><Upload className="size-4" />Alege coperta</Button>
                <span className="text-xs text-muted-foreground">JPG sau PNG, maximum 5 MB. Apare sus în email, pe lățimea de 600px.</span>
              </div>
            )}
            <input ref={coverInput} type="file" accept={ANNOUNCEMENT_IMAGE_ACCEPT} className="sr-only" tabIndex={-1} aria-label="Fișierul copertei" onChange={pick("cover")} />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Materiale de descărcat (opțional)</p>
            {d.materials.length ? (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {d.materials.map((m) => (
                  <li key={m.path} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3 text-sm">
                    <span className="min-w-0"><span className="block truncate font-medium">{m.name}</span><span className="text-xs text-muted-foreground">{materialTypeLabel(m.mime)} · {formatBytes(m.size)}</span></span>
                    <span className="flex shrink-0 gap-1">
                      <Button asChild type="button" size="sm" variant="ghost"><a href={announcementMediaUrl(m.path, { base: mediaBase(), download: true })} aria-label={`Descarcă ${m.name}`}><Download className="size-4" /></a></Button>
                      <Button type="button" size="sm" variant="ghost" className="text-destructive" aria-label={`Elimină ${m.name}`} onClick={() => setD((p) => ({ ...p, materials: p.materials.filter((x) => x.path !== m.path) }))}><X className="size-4" /></Button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" disabled={upload.isPending || d.materials.length >= ANNOUNCEMENT_MATERIALS_MAX} onClick={() => materialInput.current?.click()}><Upload className="size-4" />{upload.isPending ? "Se încarcă…" : "Adaugă materiale"}</Button>
              <span className="text-xs text-muted-foreground">Până la {ANNOUNCEMENT_MATERIALS_MAX} fișiere PDF, JPG, PNG, PPTX sau DOCX, de cel mult 15 MB fiecare. În email apar ca linkuri de descărcare, nu ca atașamente.</span>
            </div>
            <input ref={materialInput} type="file" multiple accept={ANNOUNCEMENT_MATERIAL_ACCEPT} className="sr-only" tabIndex={-1} aria-label="Fișierele de descărcat" onChange={pick("material")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="ann-btn-label">Text buton (opțional)</Label><Input id="ann-btn-label" maxLength={60} value={d.buttonLabel} onChange={(e) => set("buttonLabel", e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="ann-btn-url">Link buton</Label><Input id="ann-btn-url" placeholder="https://" value={d.buttonUrl} onChange={(e) => set("buttonUrl", e.target.value)} /></div>
          </div>
        </section>

        <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Destinatari</legend>
            <div className="flex flex-wrap gap-2">
              {ANNOUNCEMENT_AUDIENCES.map((x) => (
                <Button key={x} type="button" size="sm" variant={d.audience === x ? "default" : "outline"} aria-pressed={d.audience === x} onClick={() => set("audience", x)}>{ANNOUNCEMENT_AUDIENCE_LABELS[x]}</Button>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Agenții</legend>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={d.allAgencies ? "default" : "outline"} aria-pressed={d.allAgencies} onClick={() => set("allAgencies", true)}>Toate agențiile</Button>
              <Button type="button" size="sm" variant={!d.allAgencies ? "default" : "outline"} aria-pressed={!d.allAgencies} onClick={() => set("allAgencies", false)}>Doar cele alese</Button>
            </div>
            {!d.allAgencies ? (
              <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-border p-3">
                {agencies.isLoading ? <InlineLoading /> : agencies.error ? <p role="alert" className="text-sm text-destructive">Agențiile nu au putut fi încărcate.</p> : (agencies.data ?? []).map((o) => (
                  <label key={o.id} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={d.organizationIds.includes(o.id)} onCheckedChange={(v) => set("organizationIds", v === true ? [...d.organizationIds, o.id] : d.organizationIds.filter((x) => x !== o.id))} />
                    <span className="min-w-0 truncate">{o.name}</span>
                  </label>
                ))}
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">Agențiile anulate, cele suspendate de SuperAdmin și organizațiile demo sunt excluse mereu.</p>
          </fieldset>
          <p className="rounded-lg bg-muted px-3 py-2 text-sm" aria-live="polite">
            {previewQ.isLoading ? "Se numără destinatarii…" : previewQ.error || !p ? "Numărul de destinatari nu a putut fi calculat." : <>
              <strong>{p.recipients}</strong> {p.recipients === 1 ? "destinatar" : "destinatari"} din <strong>{p.agencies}</strong> {p.agencies === 1 ? "agenție" : "agenții"}
              {p.unsubscribed ? ` · ${p.unsubscribed} ${p.unsubscribed === 1 ? "dezabonat, sărit" : "dezabonați, săriți"}` : ""}
            </>}
          </p>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" checked={d.inApp} onCheckedChange={(v) => set("inApp", v === true)} />
            <span>Afișează și ca notificare în CRM<span className="block text-xs text-muted-foreground">O notificare pe utilizator, cu link către textul complet.</span></span>
          </label>
        </section>

        {errors.length ? <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-destructive">{errors.map((e) => <li key={e}>{e}</li>)}</ul> : null}

        <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => save.mutate()}>Salvează ciorna</Button>
            <Button variant="outline" disabled={busy || test.isPending} onClick={() => test.mutate()}>Trimite-mi un test</Button>
            <Button disabled={busy} onClick={() => prepare.mutate("send")}><Send className="size-4" />Trimite acum</Button>
          </div>
          <div className="flex flex-wrap items-end gap-2 border-t border-border pt-4">
            <div className="space-y-2">
              <Label htmlFor="ann-schedule">Programează (ora României)</Label>
              <Input id="ann-schedule" type="datetime-local" value={d.scheduleLocal} onChange={(e) => set("scheduleLocal", e.target.value)} />
            </div>
            <Button variant="outline" disabled={busy || !d.scheduleLocal} onClick={() => prepare.mutate("schedule")}>Programează</Button>
          </div>
          <div className="border-t border-border pt-4">
            <Button variant="ghost" size="sm" className="text-destructive" disabled={busy} onClick={() => { if (window.confirm("Ștergi această ciornă?")) remove.mutate(); }}><Trash2 className="size-4" />Șterge ciorna</Button>
          </div>
        </section>
      </div>

      <EmailPreview row={content} />

      <AlertDialog open={confirm !== null} onOpenChange={(o) => { if (!o && !commit.isPending) setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.kind === "schedule" ? `Programezi pentru ${confirm.preview.recipients} destinatari?` : `Trimiți către ${confirm?.preview.recipients ?? 0} destinatari?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "schedule"
                ? `Comunicarea pleacă la ${formatBucharest(confirm.at)} (ora României). Destinatarii se stabilesc atunci, după aceleași reguli; acum sunt ${confirm.preview.recipients}.`
                : "Emailurile pleacă pe rând, în fundal. După pornire, comunicarea nu mai poate fi modificată sau oprită."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={commit.isPending}>Renunță</AlertDialogCancel>
            <AlertDialogAction disabled={commit.isPending} onClick={(e) => { e.preventDefault(); commit.mutate(); }}>{confirm?.kind === "schedule" ? "Programează" : "Trimite"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

async function loadPreview(audience: string, orgIds: string[] | null, category: string): Promise<Preview> {
  // `null` = toate agențiile; tipul generat nu îl declară, deși funcția îl acceptă.
  const { data, error } = await supabase.rpc("agency_announcement_preview", { _audience: audience, _org_ids: orgIds as string[], _category: category });
  if (error) throw error;
  return data as unknown as Preview;
}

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

  const unschedule = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc("agency_announcement_schedule", { _id: row.id, _at: null as unknown as string }); if (error) throw error; },
    onSuccess: () => { toast.success("Programarea a fost anulată; comunicarea e din nou ciornă."); onChanged(); },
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
    onSuccess: (n) => { toast.success(n ? `${n} ${n === 1 ? "destinatar reluat" : "destinatari reluați"}.` : "Nimic de reluat."); onChanged(); },
    onError: (e) => toastError(e),
  });
  const c = counts.data;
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
            {live ? <p className="text-sm text-muted-foreground" aria-live="polite">Trimiterea e în curs; pagina se actualizează singură.</p> : null}
            {c?.retryable ? <Button variant="outline" disabled={retry.isPending} onClick={() => retry.mutate()}>Reia cei eșuați ({c.retryable})</Button> : null}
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
      <EmailPreview row={content} />
      <AlertDialog open={confirm !== null} onOpenChange={(o) => { if (!o && !sendNow.isPending) setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Trimiți către {confirm?.recipients ?? 0} destinatari?</AlertDialogTitle>
            <AlertDialogDescription>Emailurile pleacă pe rând, în fundal. După pornire, comunicarea nu mai poate fi modificată sau oprită.</AlertDialogDescription>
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
