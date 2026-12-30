/**
 * NW2 — editorul unei ciorne de newsletter (SuperAdmin): model, conținut pe secțiuni, destinatari și previzualizare.
 * Tot ce atinge serverul vine prin `api`, ca editorul să poată fi încercat în teste fără rețea și fără e-mailuri.
 */
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, GripVertical, Plus, Send, Trash2, Upload, X } from "lucide-react";
import { HbIcon } from "@/components/icons/HbIcon";
import { InlineLoading } from "@/components/app/LoadingState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import {
  ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_CATEGORIES, ANNOUNCEMENT_CATEGORY_LABELS, announcementErrors, announcementMediaPaths,
  bucharestLocalToIso, formatBucharest, isNewsCategory, isoToBucharestLocal, renderAnnouncementEmail,
  type AnnouncementAudience, type AnnouncementCategory, type AnnouncementContent,
} from "@/lib/announcements/content";
import {
  ANNOUNCEMENT_IMAGE_ACCEPT, ANNOUNCEMENT_MATERIAL_ACCEPT, announcementMediaUrl, formatBytes, materialTypeLabel,
  type AnnouncementFileKind, type AnnouncementMaterial,
} from "@/lib/announcements/media";
import {
  SECTION_ICONS, SECTION_ICON_LABELS, SECTION_LIMITS, SECTION_TYPE_LABELS, type AnnouncementSection, type SectionIcon,
} from "@/lib/announcements/sections";
import {
  NEWSLETTER_TEMPLATES, SERVICE_LABELS, addSection, agenciesPhrase, canAddSection, canMoveSection, draftContent, draftFromRow, isLegacyDraft,
  legacyToSections, moveSection, newImageSection, newRow, newSection, placeholderErrors, placeholderSections, recipientsPhrase, removeSection,
  renderableSections, sectionSummary, templateOf, templateSections,
  type NewsletterDraft, type NewsletterRow, type NewsletterTemplateId,
} from "@/lib/announcements/templates";
import { SAVE_STATUS_LABELS, createAutosaver, type SaveStatus } from "@/lib/announcements/autosave";
import {
  HABI_DRAFT_MESSAGES, HABI_DRAFT_MODE_LABELS, HABI_IDEAS_MAX, applyHabiProposal,
  type HabiDraftInput, type HabiDraftMode, type HabiDraftResult, type HabiProposal,
} from "@/lib/announcements/habi-draft";
import { announcementSectionsText } from "@/lib/announcements/content";

export type RecipientPreview = { recipients: number; unsubscribed: number; agencies: number };
export type NewsletterApi = {
  /** Scrie ciorna; aruncă atunci când nu a putut fi salvată. */
  save: (draft: NewsletterDraft) => Promise<void>;
  recipients: (audience: string, orgIds: string[] | null, category: string) => Promise<RecipientPreview>;
  agencies: () => Promise<{ id: string; name: string }[]>;
  upload: (kind: AnnouncementFileKind, file: File) => Promise<AnnouncementMaterial>;
  /** Șterge fișierele încărcate care nu mai sunt folosite de ciorna salvată. */
  cleanup: (keep: string[]) => Promise<void>;
  /** Trimite testul doar celui care apasă; întoarce adresa lui. */
  sendTest: (content: AnnouncementContent) => Promise<string>;
  schedule: (atIso: string) => Promise<void>;
  /** Pornește trimiterea; întoarce numărul de destinatari. */
  send: () => Promise<number>;
  remove: () => Promise<void>;
  /** „Scrie cu Habi”: întoarce doar o propunere; nu scrie în ciornă și nu trimite nimic. */
  habi: (input: HabiDraftInput) => Promise<HabiDraftResult>;
  mediaBase?: string | undefined;
};

const PREVIEW_TOKEN = "0".repeat(64);
const AUDIENCE_SHORT: Record<AnnouncementAudience, string> = { admins: "Administratorii", all_users: "Toți utilizatorii" };
const CARD = "space-y-4 rounded-2xl border border-border bg-card p-5";
const CHIP = "rounded-xl";
type Item = { key: number; s: AnnouncementSection };
type Confirm = { kind: "send" | "schedule"; preview: RecipientPreview; at?: string };
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function NewsletterEditor({ row, api, header, onChanged, onDeleted, onUnsavedChange }: {
  row: NewsletterRow; api: NewsletterApi;
  /** Antetul paginii; primește titlul, starea ciornei și butoanele. */
  header?: (slots: { title: string; meta: ReactNode; actions: ReactNode }) => ReactNode;
  onChanged: () => void; onDeleted: () => void; onUnsavedChange?: (unsaved: boolean) => void;
}) {
  const apiRef = useRef(api); apiRef.current = api;
  const nextKey = useRef(1);
  const [d, setD] = useState<Omit<NewsletterDraft, "sections">>(() => { const { sections: _s, ...rest } = draftFromRow(row); return rest; });
  const [items, setItems] = useState<Item[]>(() => draftFromRow(row).sections.map((s) => ({ key: nextKey.current++, s })));
  const sections = useMemo(() => items.map((i) => i.s), [items]);
  const draft: NewsletterDraft = useMemo(() => ({ ...d, sections }), [d, sections]);
  const legacy = isLegacyDraft(draft);
  const [template, setTemplate] = useState<NewsletterTemplateId | null>(() => templateOf(row.category, draftFromRow(row).sections));
  const [open, setOpen] = useState<number | null>(null);
  const [replace, setReplace] = useState<NewsletterTemplateId | null>(null);
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [scheduleLocal, setScheduleLocal] = useState(() => isoToBucharestLocal(row.scheduled_at));
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState<"" | "test" | "prepare" | "commit" | "remove">("");
  const [uploading, setUploading] = useState(false);
  const [moved, setMoved] = useState("");
  const [status, setStatus] = useState<SaveStatus>({ state: "saved" });
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((p) => ({ ...p, [k]: v }));

  /* Salvarea automată: fiecare modificare pleacă singură; testul și trimiterea așteaptă ultima versiune. */
  const saver = useMemo(() => createAutosaver<NewsletterDraft>({ save: (v) => apiRef.current.save(v), onStatus: setStatus }), []);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } saver.change(draft); }, [draft, saver]);
  useEffect(() => () => { void saver.flush(); saver.dispose(); }, [saver]);
  const unsaved = status.state !== "saved";
  useEffect(() => { onUnsavedChange?.(unsaved); }, [unsaved, onUnsavedChange]);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const orgIds = d.allAgencies ? null : d.organizationIds;
  const agencies = useQuery({ queryKey: ["superadmin", "announcement-agencies"], queryFn: () => apiRef.current.agencies(), enabled: !d.allAgencies });
  const previewQ = useQuery({
    queryKey: ["superadmin", "announcement-preview", d.audience, d.category, orgIds],
    queryFn: () => apiRef.current.recipients(d.audience, orgIds, d.category),
    // Numărul vechi rămâne pe ecran până vine cel nou.
    placeholderData: (previous) => previous,
  });
  const p = previewQ.data;
  const news = isNewsCategory(d.category);
  const todo = placeholderSections(sections);

  /* ---- Secțiuni ---- */
  const handles = useRef(new Map<number, HTMLButtonElement>());
  const focusKey = useRef<number | null>(null);
  const dragFrom = useRef<number | null>(null);
  useEffect(() => { if (focusKey.current !== null) { handles.current.get(focusKey.current)?.focus(); focusKey.current = null; } });
  const edit = (key: number, s: AnnouncementSection) => setItems((list) => list.map((i) => (i.key === key ? { ...i, s } : i)));
  function add(s: AnnouncementSection) {
    const next = addSection(sections, s);
    if (next === sections) return;
    const key = nextKey.current++;
    setItems((list) => (s.type === "titlu" ? [{ key, s }, ...list] : [...list, { key, s }]));
    setOpen(key);
  }
  function move(from: number, to: number, keepFocus = false) {
    if (!canMoveSection(sections, from, to)) return;
    const item = items[from];
    setItems((list) => { const order = moveSection(list.map((i) => i.s), from, to); const byS = new Map(list.map((i) => [i.s, i])); return order.map((s) => byS.get(s) as Item); });
    if (item) {
      if (keepFocus) focusKey.current = item.key;
      setMoved(`${SECTION_TYPE_LABELS[item.s.type]}: acum pe locul ${to + 1} din ${items.length}.`);
    }
  }
  function remove(index: number) {
    const before = items, gone = items[index];
    if (!gone) return;
    setItems((list) => { const keep = removeSection(list.map((i) => i.s), index); return list.filter((i) => keep.includes(i.s)); });
    toast(`Secțiunea „${SECTION_TYPE_LABELS[gone.s.type]}” a fost ștearsă.`, { action: { label: "Anulează", onClick: () => setItems(before) } });
  }
  const handleKey = (index: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    move(index, index + (e.key === "ArrowUp" ? -1 : 1), true);
  };

  /* ---- Fișiere ---- */
  const imageInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const fileTarget = useRef<number | "new">("new");
  async function pick(kind: "image" | "files", e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    const target = fileTarget.current;
    setUploading(true);
    try {
      if (kind === "image") {
        const first = files[0];
        if (!first) return;
        const m = await apiRef.current.upload("image", first);
        if (target === "new") add(newImageSection(m.path));
        else setItems((list) => list.map((i) => (i.key === target && i.s.type === "imagine" ? { ...i, s: { ...i.s, path: m.path } } : i)));
        return;
      }
      const done: AnnouncementMaterial[] = [];
      for (const f of files.slice(0, SECTION_LIMITS.files)) done.push(await apiRef.current.upload("material", f));
      if (target === "new") add({ type: "fisiere", files: done });
      else setItems((list) => list.map((i) => (i.key === target && i.s.type === "fisiere" ? { ...i, s: { ...i.s, files: [...i.s.files, ...done].slice(0, SECTION_LIMITS.files) } } : i)));
    } catch (err) { toast.error(message(err, "Fișierul nu a putut fi încărcat. Încearcă din nou.")); }
    finally { setUploading(false); }
  }
  const choose = (kind: "image" | "files", target: number | "new") => { fileTarget.current = target; (kind === "image" ? imageInput : filesInput).current?.click(); };

  /* ---- Model și categorie ---- */
  function applyTemplate(id: NewsletterTemplateId) {
    const t = NEWSLETTER_TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    setItems(templateSections(id).map((s) => ({ key: nextKey.current++, s })));
    setD((prev) => ({ ...prev, category: t.category, body: "", buttonLabel: "", buttonUrl: "", coverPath: "", coverAlt: "", materials: [] }));
    setTemplate(id); setOpen(null); setReplace(null); setProblems([]);
  }
  const pickTemplate = (id: NewsletterTemplateId) => { if (sections.length || legacy) setReplace(id); else applyTemplate(id); };
  function setCategory(c: AnnouncementCategory) {
    // Eticheta din zona de titlu urmează felul mesajului de serviciu, dacă nu a fost rescrisă.
    if ((c === "important" || c === "maintenance") && (d.category === "important" || d.category === "maintenance") && c !== d.category) {
      const old = SERVICE_LABELS[d.category];
      setItems((list) => list.map((i) => (i.s.type === "titlu" && i.s.label.trim() === old ? { ...i, s: { ...i.s, label: SERVICE_LABELS[c] } } : i)));
    }
    set("category", c);
  }
  function convert() {
    const r = legacyToSections(draft);
    if ("error" in r) { toast.error(r.error); return; }
    setItems(r.sections.map((s) => ({ key: nextKey.current++, s })));
    setD((prev) => ({ ...prev, body: "", buttonLabel: "", buttonUrl: "", coverPath: "", coverAlt: "", materials: [] }));
    toast.success("Mesajul a fost trecut la secțiuni. Tot textul a rămas.");
  }

  /* ---- Scrie cu Habi: o propunere pe care doar superadminul o pune în ciornă ---- */
  const [ideas, setIdeas] = useState("");
  const [habiBusy, setHabiBusy] = useState<HabiDraftMode | null>(null);
  const [proposal, setProposal] = useState<HabiProposal | null>(null);
  const [habiNote, setHabiNote] = useState<{ kind: "missing" | "error"; message: string } | null>(null);
  const [undo, setUndo] = useState<{ d: typeof d; items: Item[]; template: NewsletterTemplateId | null } | null>(null);
  async function askHabi(mode: HabiDraftMode) {
    setHabiBusy(mode); setHabiNote(null); setProposal(null);
    try {
      const r = await apiRef.current.habi({ mode, ideas, template, subject: d.subject, sections });
      if (r.ok) setProposal(r.proposal);
      else setHabiNote({ kind: r.kind === "missing" ? "missing" : "error", message: r.message });
    } catch { setHabiNote({ kind: "error", message: HABI_DRAFT_MESSAGES.failed }); }
    finally { setHabiBusy(null); }
  }
  function acceptProposal() {
    if (!proposal) return;
    setUndo({ d, items, template });
    setItems(applyHabiProposal(sections, proposal).map((s) => ({ key: nextKey.current++, s })));
    setD((prev) => ({ ...prev, subject: proposal.subject, body: "", buttonLabel: "", buttonUrl: "", coverPath: "", coverAlt: "", materials: [] }));
    setProposal(null); setOpen(null); setProblems([]);
  }
  function undoProposal() {
    if (!undo) return;
    setD(undo.d); setItems(undo.items); setTemplate(undo.template); setUndo(null); setOpen(null);
  }
  const currentText = legacy ? d.body : announcementSectionsText(renderableSections(sections));

  /* ---- Test, programare, trimitere: mereu după ce ultima versiune e salvată ---- */
  const content = useMemo(() => draftContent(draft), [draft]);
  async function saved(): Promise<boolean> {
    if (await saver.flush()) return true;
    toast.error(`Ciorna nu s-a salvat: ${saver.status().error ?? "încearcă din nou."}`);
    return false;
  }
  async function sendTest() {
    setBusy("test");
    try {
      if (!(await saved())) return;
      const errors = announcementErrors(content);
      if (errors[0]) { setProblems(errors); toast.error(errors[0]); return; }
      const to = await apiRef.current.sendTest(content);
      toast.success(`Testul a fost trimis la ${to}.`);
    } catch (e) { toast.error(message(e, "Testul nu a putut fi trimis.")); }
    finally { setBusy(""); }
  }
  async function prepare(kind: "send" | "schedule") {
    setBusy("prepare");
    try {
      if (!(await saved())) return;
      const errors = [...announcementErrors(content), ...placeholderErrors(d.subject, sections)];
      if (!d.allAgencies && d.organizationIds.length === 0) errors.push("Alege cel puțin o agenție.");
      let at: string | undefined;
      if (kind === "schedule" && !errors.length) {
        const iso = bucharestLocalToIso(scheduleLocal);
        if (!iso) errors.push("Alege data și ora programării.");
        else if (Date.parse(iso) <= Date.now()) errors.push("Alege o dată și o oră din viitor.");
        else at = iso;
      }
      setProblems(errors);
      if (errors[0]) { toast.error(errors[0]); return; }
      if (!uploading) await apiRef.current.cleanup(announcementMediaPaths(content)).catch(() => undefined);
      const preview = await apiRef.current.recipients(d.audience, orgIds, d.category);
      if (preview.recipients === 0) { toast.error("Niciun destinatar pentru alegerea făcută."); return; }
      setScheduleOpen(false);
      setConfirm({ kind, preview, ...(at ? { at } : {}) });
    } catch (e) { toast.error(message(e, "Numărul de destinatari nu a putut fi calculat.")); }
    finally { setBusy(""); }
  }
  async function commit() {
    if (!confirm) return;
    setBusy("commit");
    try {
      if (confirm.kind === "schedule") {
        await apiRef.current.schedule(confirm.at ?? "");
        toast.success(`Newsletterul e programat pentru ${formatBucharest(confirm.at)}.`);
      } else {
        const n = await apiRef.current.send();
        toast.success(`Trimiterea a pornit către ${recipientsPhrase(n)}.`);
      }
    } catch (e) { toast.error(message(e, "Trimiterea nu a putut porni.")); }
    finally { setConfirm(null); setBusy(""); onChanged(); }
  }
  async function removeDraft() {
    if (!window.confirm("Ștergi această ciornă?")) return;
    setBusy("remove");
    try { saver.dispose(); await apiRef.current.remove(); toast.success("Ciorna a fost ștearsă."); onDeleted(); }
    catch (e) { toast.error(message(e, "Ciorna nu a putut fi ștearsă.")); setBusy(""); }
  }

  const previewContent = useMemo(() => draftContent(draft, renderableSections(sections)), [draft, sections]);
  const working = busy !== "";
  const sendLabel = p ? `Trimite la ${agenciesPhrase(p.agencies)}` : "Trimite";
  const meta = (
    <span className="flex flex-wrap items-center gap-2">
      <span data-testid="save-status" role="status" className={cn("rounded-full border border-border px-2.5 py-0.5 text-xs font-medium", status.state === "error" && "border-destructive text-destructive")}>
        Ciornă · {SAVE_STATUS_LABELS[status.state]}
      </span>
      {status.state === "error" ? <>
        <span className="text-xs text-destructive">{status.error}</span>
        <Button type="button" size="sm" variant="outline" onClick={() => { void saver.flush(); }}>Reîncearcă</Button>
      </> : null}
    </span>
  );
  const actions = (
    <div data-testid="newsletter-actions" className="grid grid-cols-2 gap-2 max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(var(--nw-bar-bottom,64px)+env(safe-area-inset-bottom))] max-md:z-20 max-md:border-t max-md:border-border max-md:bg-background max-md:p-3 md:flex md:flex-wrap md:justify-end">
      <Button type="button" variant="outline" disabled={working} onClick={() => { void sendTest(); }}>Trimite-mi un test</Button>
      <Popover open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <PopoverTrigger asChild><Button type="button" variant="outline" disabled={working}>Programează</Button></PopoverTrigger>
        <PopoverContent align="end" className="w-72 space-y-3">
          <div className="space-y-2">
            <Label htmlFor="nw-schedule">Data și ora (ora României)</Label>
            <Input id="nw-schedule" type="datetime-local" value={scheduleLocal} onChange={(e) => setScheduleLocal(e.target.value)} />
          </div>
          <Button type="button" className="w-full" disabled={working || !scheduleLocal} onClick={() => { void prepare("schedule"); }}>Continuă</Button>
        </PopoverContent>
      </Popover>
      <Button type="button" className="max-md:col-span-2" disabled={working} onClick={() => { void prepare("send"); }}><Send className="size-4" />{sendLabel}</Button>
    </div>
  );
  const title = d.subject.trim() || "Newsletter nou";

  return (
    <div className="space-y-6 max-md:pb-40">
      {header ? header({ title, meta, actions }) : <div className="space-y-3"><h1 className="text-2xl font-semibold">{title}</h1>{meta}{actions}</div>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          {/* 1. Modelul */}
          <section className={CARD} aria-labelledby="nw-model">
            <h2 id="nw-model" className="text-lg font-semibold">Alege modelul</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {NEWSLETTER_TEMPLATES.map((t) => (
                <button key={t.id} type="button" aria-pressed={template === t.id} onClick={() => pickTemplate(t.id)}
                  className={cn("hb-h flex flex-col items-center gap-2 rounded-2xl border-2 border-transparent bg-muted px-2 py-4 text-center text-sm font-medium outline-hidden transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring", template === t.id && "border-[var(--gold)] bg-accent")}>
                  <HbIcon glyph={t.glyph} size="m" />
                  <span>{t.label}</span>
                  <span className="text-xs font-normal text-muted-foreground">{t.kind === "noutate" ? "noutate" : "mesaj de serviciu"}</span>
                </button>
              ))}
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Categorie</legend>
              <div className="flex flex-wrap gap-2">
                {ANNOUNCEMENT_CATEGORIES.map((c) => (
                  <Button key={c} type="button" size="sm" className={CHIP} variant={d.category === c ? "default" : "outline"} aria-pressed={d.category === c} onClick={() => setCategory(c)}>{ANNOUNCEMENT_CATEGORY_LABELS[c]}</Button>
                ))}
              </div>
            </fieldset>
            <p data-testid="unsubscribe-note" className="rounded-xl bg-muted px-3 py-2 text-sm">
              {news
                ? <><strong>Noutate: are link de dezabonare.</strong> Cine s-a dezabonat de la noutăți nu îl primește.</>
                : <><strong>Mesaj de serviciu: nu are link de dezabonare.</strong> Ajunge la toți destinatarii aleși, și la cei dezabonați de la noutăți.</>}
            </p>
          </section>

          {/* 2. Scrie cu Habi */}
          <section className={CARD} aria-labelledby="nw-habi" data-testid="habi-card">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
              <img src="/assets/newsletter/habi.png" alt="" width={64} height={81} className="h-20 w-16 shrink-0 object-contain max-sm:h-14 max-sm:w-11" />
              <div className="min-w-0 space-y-3">
                <div>
                  <h2 id="nw-habi" className="text-lg font-semibold">Spune-i lui Habi ce vrei să anunți</h2>
                  <p className="text-sm text-muted-foreground">Câteva idei sunt de ajuns. Habi scrie, tu corectezi și aprobi.</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nw-ideas" className="sr-only">Idei pentru Habi</Label>
                  <Textarea id="nw-ideas" rows={3} maxLength={HABI_IDEAS_MAX} value={ideas} onChange={(e) => setIdeas(e.target.value)} placeholder="Scrie pe scurt ce vrei să anunți." />
                  <p className="text-right text-xs text-muted-foreground">{ideas.length} / {HABI_IDEAS_MAX.toLocaleString("ro-RO")}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" className={CHIP} disabled={habiBusy !== null || !ideas.trim()} onClick={() => { void askHabi("write"); }}>{HABI_DRAFT_MODE_LABELS.write}</Button>
                  <Button type="button" variant="outline" className={CHIP} disabled={habiBusy !== null || legacy || !sections.length} onClick={() => { void askHabi("shorter"); }}>{HABI_DRAFT_MODE_LABELS.shorter}</Button>
                  <Button type="button" variant="outline" className={CHIP} disabled={habiBusy !== null || legacy || !sections.length} onClick={() => { void askHabi("friendlier"); }}>{HABI_DRAFT_MODE_LABELS.friendlier}</Button>
                </div>
                <p className="text-xs text-muted-foreground">Habi scrie numai din ideile tale și nu trimite nimic. Adresele de e-mail din idei nu ajung la el.</p>
              </div>
            </div>
            {habiBusy ? <p role="status" className="text-sm text-muted-foreground">Habi scrie… Ciorna rămâne neschimbată până alegi tu.</p> : null}
            {habiNote ? <p role="alert" data-testid="habi-note" className={cn("rounded-xl px-3 py-2 text-sm", habiNote.kind === "missing" ? "bg-accent text-accent-foreground" : "bg-destructive/10 text-destructive")}>{habiNote.kind === "missing" ? <><strong>Habi are nevoie de mai multe idei.</strong> {habiNote.message}</> : habiNote.message}</p> : null}
            {proposal ? (
              <div data-testid="habi-proposal" className="space-y-3 rounded-xl border border-[var(--gold)] p-3">
                <p className="text-sm font-medium">Propunerea lui Habi. Nimic nu se schimbă până nu apeși „Folosește”.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Textul actual</p>
                    <div className="max-h-72 overflow-y-auto rounded-lg bg-muted p-3 text-sm whitespace-pre-wrap">
                      <strong className="block">{d.subject.trim() || "Fără subiect"}</strong>{currentText || "Niciun text încă."}
                    </div>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Propunerea</p>
                    <div className="max-h-72 overflow-y-auto rounded-lg bg-accent p-3 text-sm whitespace-pre-wrap text-accent-foreground">
                      <strong className="block">{proposal.subject}</strong>{announcementSectionsText(proposal.sections)}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" className={CHIP} onClick={acceptProposal}>Folosește</Button>
                  <Button type="button" variant="outline" className={CHIP} onClick={() => setProposal(null)}>Renunță</Button>
                </div>
              </div>
            ) : null}
            {undo ? (
              <p data-testid="habi-undo" className="flex flex-wrap items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
                <span>Ai folosit propunerea lui Habi.</span>
                <Button type="button" size="sm" variant="outline" className={CHIP} onClick={undoProposal}>Anulează</Button>
                <span className="text-xs text-muted-foreground">Aduce înapoi versiunea dinainte.</span>
              </p>
            ) : null}
          </section>

          {/* 3. Conținutul */}
          <section className={CARD} aria-labelledby="nw-content">
            <h2 id="nw-content" className="text-lg font-semibold">Conținut</h2>
            <div className="space-y-2"><Label htmlFor="nw-subject">Subiect</Label><Input id="nw-subject" maxLength={200} value={d.subject} onChange={(e) => set("subject", e.target.value)} /></div>
            {legacy ? (
              <div className="space-y-4" data-testid="legacy-content">
                <p className="rounded-xl bg-muted px-3 py-2 text-sm">Mesaj în formatul vechi, fără secțiuni. Îl poți trimite așa sau îl poți trece la secțiuni; tot textul rămâne.</p>
                <div className="space-y-2">
                  <Label htmlFor="nw-body">Text</Label>
                  <Textarea id="nw-body" rows={12} value={d.body} onChange={(e) => set("body", e.target.value)} />
                  <p className="text-xs text-muted-foreground">Un rând gol începe un paragraf nou. Titlu: „## ”, listă: „- ”, bold: „**text**”, link: „[text](https://…)”.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2"><Label htmlFor="nw-btn-label">Text buton (opțional)</Label><Input id="nw-btn-label" maxLength={60} value={d.buttonLabel} onChange={(e) => set("buttonLabel", e.target.value)} /></div>
                  <div className="space-y-2"><Label htmlFor="nw-btn-url">Link buton</Label><Input id="nw-btn-url" placeholder="https://" value={d.buttonUrl} onChange={(e) => set("buttonUrl", e.target.value)} /></div>
                </div>
                {d.coverPath || d.materials.length ? <p className="text-xs text-muted-foreground">{[d.coverPath ? "Coperta" : "", d.materials.length ? (d.materials.length === 1 ? "materialul de descărcat" : `cele ${d.materials.length} materiale de descărcat`) : ""].filter(Boolean).join(" și ")} rămân în mesaj și devin secțiuni la trecere.</p> : null}
                <Button type="button" variant="outline" onClick={convert}>Treci la secțiuni</Button>
              </div>
            ) : (
              <>
                {items.length ? (
                  <ol className="space-y-2" aria-label="Secțiunile newsletterului">
                    {items.map((item, index) => {
                      const s = item.s, name = SECTION_TYPE_LABELS[s.type], isOpen = open === item.key;
                      return (
                        <li key={item.key} data-section={s.type} className="rounded-xl bg-muted"
                          onDragOver={(e) => { if (dragFrom.current !== null) e.preventDefault(); }}
                          onDrop={(e) => { e.preventDefault(); if (dragFrom.current !== null) move(dragFrom.current, index); dragFrom.current = null; }}>
                          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 px-2 py-1.5">
                            <button type="button" ref={(el) => { if (el) handles.current.set(item.key, el); else handles.current.delete(item.key); }}
                              draggable={s.type !== "titlu"} onDragStart={() => { dragFrom.current = index; }} onDragEnd={() => { dragFrom.current = null; }} onKeyDown={handleKey(index)}
                              aria-label={`Mută secțiunea ${index + 1}, ${name}: trage sau folosește săgețile sus și jos`}
                              className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground outline-hidden focus-visible:ring-3 focus-visible:ring-ring", s.type === "titlu" ? "opacity-40" : "cursor-grab")}>
                              <GripVertical className="size-4" />
                            </button>
                            <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : item.key)}
                              className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-lg px-1 py-2 text-left outline-hidden focus-visible:ring-3 focus-visible:ring-ring">
                              <span className="text-sm font-medium">{name}</span>
                              <span className="flex min-w-0 items-center justify-end gap-2 text-sm text-muted-foreground">
                                {todo.includes(index) ? <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">de completat</span> : null}
                                <span data-summary className="min-w-0 truncate">{sectionSummary(s)}</span>
                              </span>
                            </button>
                            <span className="flex shrink-0">
                              <Button type="button" size="icon" variant="ghost" className="size-9" aria-label={`Mută mai sus: ${name}`} disabled={!canMoveSection(sections, index, index - 1)} onClick={() => move(index, index - 1)}><ChevronUp className="size-4" /></Button>
                              <Button type="button" size="icon" variant="ghost" className="size-9" aria-label={`Mută mai jos: ${name}`} disabled={!canMoveSection(sections, index, index + 1)} onClick={() => move(index, index + 1)}><ChevronDown className="size-4" /></Button>
                              <Button type="button" size="icon" variant="ghost" className="size-9 text-destructive" aria-label={`Șterge: ${name}`} onClick={() => remove(index)}><Trash2 className="size-4" /></Button>
                            </span>
                          </div>
                          {isOpen ? <div className="space-y-3 border-t border-border p-3"><SectionFields id={item.key} s={s} onChange={(next) => edit(item.key, next)} mediaBase={api.mediaBase} uploading={uploading} onReplaceImage={() => choose("image", item.key)} onAddFiles={() => choose("files", item.key)} /></div> : null}
                        </li>
                      );
                    })}
                  </ol>
                ) : <p className="rounded-xl bg-muted px-3 py-4 text-sm text-muted-foreground">Nicio secțiune încă. Alege un model sau adaugă prima secțiune.</p>}
                <p className="sr-only" aria-live="polite">{moved}</p>
                <div className="flex flex-wrap gap-2">
                  {canAddSection(sections, "titlu") ? <Button type="button" size="sm" variant="outline" className={CHIP} onClick={() => add(newSection("titlu"))}><Plus className="size-4" />Titlu</Button> : null}
                  <Button type="button" size="sm" variant="outline" className={CHIP} disabled={!canAddSection(sections, "text")} onClick={() => add(newSection("text"))}><Plus className="size-4" />Text</Button>
                  <Button type="button" size="sm" variant="outline" className={CHIP} disabled={uploading || !canAddSection(sections, "imagine")} onClick={() => choose("image", "new")}><Plus className="size-4" />Imagine</Button>
                  <Button type="button" size="sm" variant="outline" className={CHIP} disabled={!canAddSection(sections, "lista")} onClick={() => add(newSection("lista"))}><Plus className="size-4" />Listă cu iconițe</Button>
                  <Button type="button" size="sm" variant="outline" className={CHIP} disabled={!canAddSection(sections, "buton")} onClick={() => add(newSection("buton"))}><Plus className="size-4" />Buton</Button>
                  <Button type="button" size="sm" variant="outline" className={CHIP} disabled={uploading || !canAddSection(sections, "fisiere")} onClick={() => choose("files", "new")}><Plus className="size-4" />Fișier</Button>
                </div>
                {uploading ? <p className="text-sm text-muted-foreground" aria-live="polite">Se încarcă fișierul…</p> : null}
                {todo.length ? <p data-testid="placeholder-note" className="rounded-xl bg-accent px-3 py-2 text-sm text-accent-foreground">{todo.length === 1 ? "O secțiune are încă texte de completat." : `${todo.length} secțiuni au încă texte de completat.`} Newsletterul nu poate fi programat sau trimis până nu le înlocuiești.</p> : null}
                <p className="text-xs text-muted-foreground">Scrie {"{prenume}"} acolo unde vrei prenumele destinatarului; fără prenume, salutul rămâne „Bună,”.</p>
                <input ref={imageInput} type="file" accept={ANNOUNCEMENT_IMAGE_ACCEPT} className="sr-only" tabIndex={-1} aria-label="Fișierul imaginii" onChange={(e) => { void pick("image", e); }} />
                <input ref={filesInput} type="file" multiple accept={ANNOUNCEMENT_MATERIAL_ACCEPT} className="sr-only" tabIndex={-1} aria-label="Fișierele de descărcat" onChange={(e) => { void pick("files", e); }} />
              </>
            )}
          </section>

          {/* 3. Destinatarii */}
          <section className={CARD} aria-labelledby="nw-to">
            <h2 id="nw-to" className="text-lg font-semibold">Cui trimiți</h2>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Destinatari">
              {ANNOUNCEMENT_AUDIENCES.map((x) => (
                <Button key={x} type="button" size="sm" className={CHIP} variant={d.audience === x ? "default" : "outline"} aria-pressed={d.audience === x} onClick={() => set("audience", x)}>{AUDIENCE_SHORT[x]}</Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Agenții">
              <Button type="button" size="sm" className={CHIP} variant={d.allAgencies ? "default" : "outline"} aria-pressed={d.allAgencies} onClick={() => set("allAgencies", true)}>Toate agențiile</Button>
              <Button type="button" size="sm" className={CHIP} variant={!d.allAgencies ? "default" : "outline"} aria-pressed={!d.allAgencies} onClick={() => set("allAgencies", false)}>Aleg agențiile</Button>
            </div>
            {!d.allAgencies ? (
              <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-border p-3">
                {agencies.isLoading ? <InlineLoading /> : agencies.error ? <p role="alert" className="text-sm text-destructive">Agențiile nu au putut fi încărcate.</p> : (agencies.data ?? []).map((o) => (
                  <label key={o.id} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={d.organizationIds.includes(o.id)} onCheckedChange={(v) => set("organizationIds", v === true ? [...d.organizationIds, o.id] : d.organizationIds.filter((x) => x !== o.id))} />
                    <span className="min-w-0 truncate">{o.name}</span>
                  </label>
                ))}
              </div>
            ) : null}
            <p data-testid="recipient-count" className="text-sm" aria-live="polite">
              {previewQ.isLoading ? "Se numără destinatarii…" : previewQ.error || !p ? "Numărul de destinatari nu a putut fi calculat." : <>
                <strong>{recipientsPhrase(p.recipients)} din {agenciesPhrase(p.agencies)}.</strong>
                {p.unsubscribed ? ` ${p.unsubscribed === 1 ? "Un dezabonat este sărit." : `${p.unsubscribed} dezabonați sunt săriți.`}` : ""}
                <span className="text-muted-foreground"> Agențiile anulate, cele suspendate de SuperAdmin și organizațiile demo sunt excluse mereu.</span>
              </>}
            </p>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" checked={d.inApp} onCheckedChange={(v) => set("inApp", v === true)} />
              <span>Arată-l și ca notificare în Habitoo<span className="block text-xs text-muted-foreground">O notificare pe utilizator, cu link către textul complet.</span></span>
            </label>
          </section>

          {problems.length ? <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-destructive">{problems.map((e) => <li key={e}>{e}</li>)}</ul> : null}
          <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={working} onClick={() => { void removeDraft(); }}><Trash2 className="size-4" />Șterge ciorna</Button>
        </div>

        <NewsletterPreview content={previewContent} mediaBase={api.mediaBase} device={device} onDevice={setDevice} news={news} />
      </div>

      <AlertDialog open={replace !== null} onOpenChange={(o) => { if (!o) setReplace(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Înlocuiești conținutul cu modelul?</AlertDialogTitle>
            <AlertDialogDescription>Conținutul scris până acum se pierde. Subiectul și destinatarii rămân.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Păstrează conținutul</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (replace) applyTemplate(replace); }}>Înlocuiește</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => { if (!o && busy !== "commit") setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm ? `${confirm.kind === "schedule" ? "Programezi pentru" : "Trimiți către"} ${recipientsPhrase(confirm.preview.recipients)} din ${agenciesPhrase(confirm.preview.agencies)}?` : ""}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "schedule"
                ? `Newsletterul pleacă la ${formatBucharest(confirm.at)} (ora României). Destinatarii se stabilesc atunci, după aceleași reguli; acum sunt ${confirm.preview.recipients}.`
                : "E-mailurile pleacă pe rând, în fundal. După pornire, newsletterul nu mai poate fi modificat sau oprit."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy === "commit"}>Renunță</AlertDialogCancel>
            <AlertDialogAction disabled={busy === "commit"} onClick={(e) => { e.preventDefault(); void commit(); }}>{confirm?.kind === "schedule" ? "Programează" : "Trimite"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Previzualizarea: același e-mail ca la trimitere, rescris pe loc la fiecare modificare, fără să piardă poziția. */
export function NewsletterPreview({ content, mediaBase, device, onDevice, news }: {
  content: AnnouncementContent; mediaBase?: string | undefined; device: "desktop" | "phone"; onDevice?: (d: "desktop" | "phone") => void; news: boolean;
}) {
  const html = useMemo(() => renderAnnouncementEmail({ ...content, subject: content.subject || "Subiectul newsletterului" }, { token: PREVIEW_TOKEN, mediaBase, firstName: "Ana" }).html, [content, mediaBase]);
  const [initial] = useState(html);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      const doc = frame.current?.contentDocument;
      if (!doc) return;
      const y = doc.scrollingElement?.scrollTop ?? 0;
      doc.open(); doc.write(html); doc.close();
      if (doc.scrollingElement) doc.scrollingElement.scrollTop = y;
    }, 150);
    return () => clearTimeout(t);
  }, [html]);
  return (
    <div className="space-y-3 xl:sticky xl:top-4 xl:self-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Previzualizare</h2>
        {onDevice ? (
          <div className="flex gap-2" role="group" aria-label="Mărimea previzualizării">
            <Button type="button" size="sm" className={CHIP} variant={device === "desktop" ? "default" : "outline"} aria-pressed={device === "desktop"} onClick={() => onDevice("desktop")}>Calculator</Button>
            <Button type="button" size="sm" className={CHIP} variant={device === "phone" ? "default" : "outline"} aria-pressed={device === "phone"} onClick={() => onDevice("phone")}>Telefon</Button>
          </div>
        ) : null}
      </div>
      {/* Fără scripturi: e-mailul nu rulează nimic și nu poate deschide ferestre. */}
      <iframe ref={frame} title="Previzualizare e-mail" sandbox="allow-same-origin" srcDoc={initial} data-device={device}
        className={cn("mx-auto block h-[720px] max-h-[80vh] rounded-2xl border border-border bg-white", device === "phone" ? "w-full max-w-[390px]" : "w-full")} />
      <p className="text-xs text-muted-foreground">{news ? "Linkul de dezabonare din previzualizare e un exemplu; fiecare destinatar primește linkul lui." : "Mesaj de serviciu: se trimite tuturor destinatarilor aleși, fără link de dezabonare."}</p>
    </div>
  );
}

/** Câmpurile unei secțiuni, modificate pe loc. */
function SectionFields({ id, s, onChange, mediaBase, uploading, onReplaceImage, onAddFiles }: {
  id: number; s: AnnouncementSection; onChange: (s: AnnouncementSection) => void; mediaBase?: string | undefined; uploading: boolean;
  onReplaceImage: () => void; onAddFiles: () => void;
}) {
  const L = SECTION_LIMITS, f = (name: string) => `nw-${id}-${name}`;
  if (s.type === "titlu") return (
    <>
      <div className="space-y-2"><Label htmlFor={f("label")}>Etichetă (opțional)</Label><Input id={f("label")} maxLength={L.label} value={s.label} onChange={(e) => onChange({ ...s, label: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={f("title")}>Titlu</Label><Input id={f("title")} maxLength={L.title} value={s.title} onChange={(e) => onChange({ ...s, title: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={f("subtitle")}>Subtitlu (opțional)</Label><Textarea id={f("subtitle")} rows={2} maxLength={L.subtitle} value={s.subtitle} onChange={(e) => onChange({ ...s, subtitle: e.target.value })} /></div>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={s.habi} onCheckedChange={(v) => onChange({ ...s, habi: v === true })} />Cu Habi lângă titlu</label>
    </>
  );
  if (s.type === "text") return (
    <div className="space-y-2">
      <Label htmlFor={f("text")}>Text</Label>
      <Textarea id={f("text")} rows={6} maxLength={L.text} value={s.text} onChange={(e) => onChange({ ...s, text: e.target.value })} />
      <p className="text-xs text-muted-foreground">Un rând gol începe un paragraf nou. Bold: „**text**”, link: „[text](https://…)”, listă: „- ”.</p>
    </div>
  );
  if (s.type === "imagine") return (
    <>
      <img src={announcementMediaUrl(s.path, { base: mediaBase })} alt={s.alt} className="max-h-48 w-full rounded-lg object-contain" />
      <div className="space-y-2"><Label htmlFor={f("alt")}>Text alternativ (ce se vede în imagine)</Label><Input id={f("alt")} maxLength={L.alt} value={s.alt} onChange={(e) => onChange({ ...s, alt: e.target.value })} /></div>
      <Button type="button" size="sm" variant="outline" disabled={uploading} onClick={onReplaceImage}><Upload className="size-4" />Înlocuiește imaginea</Button>
    </>
  );
  if (s.type === "lista") {
    const setRow = (i: number, patch: Partial<(typeof s.rows)[number]>) => onChange({ ...s, rows: s.rows.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
    return (
      <>
        {s.rows.map((r, i) => (
          <fieldset key={i} className="space-y-2 rounded-lg border border-border p-3">
            <legend className="px-1 text-xs text-muted-foreground">Rândul {i + 1}</legend>
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-2">
              <div className="space-y-2">
                <Label htmlFor={f(`icon-${i}`)}>Iconiță</Label>
                <div className="flex items-center gap-2">
                  <HbIcon glyph={r.icon} size="s" />
                  <select id={f(`icon-${i}`)} value={r.icon} onChange={(e) => setRow(i, { icon: e.target.value as SectionIcon })}
                    className="h-10 rounded-md border border-input bg-background px-2 text-sm outline-hidden focus-visible:ring-3 focus-visible:ring-ring">
                    {SECTION_ICONS.map((icon) => <option key={icon} value={icon}>{SECTION_ICON_LABELS[icon]}</option>)}
                  </select>
                </div>
              </div>
              <div className="min-w-0 space-y-2"><Label htmlFor={f(`row-title-${i}`)}>Titlu</Label><Input id={f(`row-title-${i}`)} maxLength={L.rowTitle} value={r.title} onChange={(e) => setRow(i, { title: e.target.value })} /></div>
              <Button type="button" size="icon" variant="ghost" className="text-destructive" aria-label={`Șterge rândul ${i + 1}`} disabled={s.rows.length <= 1} onClick={() => onChange({ ...s, rows: s.rows.filter((_r, k) => k !== i) })}><X className="size-4" /></Button>
            </div>
            <div className="space-y-2"><Label htmlFor={f(`row-text-${i}`)}>Descriere (opțional)</Label><Input id={f(`row-text-${i}`)} maxLength={L.rowText} value={r.text} onChange={(e) => setRow(i, { text: e.target.value })} /></div>
          </fieldset>
        ))}
        <Button type="button" size="sm" variant="outline" disabled={s.rows.length >= L.rows} onClick={() => onChange({ ...s, rows: [...s.rows, newRow()] })}><Plus className="size-4" />Rând</Button>
      </>
    );
  }
  if (s.type === "buton") return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor={f("btn-label")}>Textul butonului</Label><Input id={f("btn-label")} maxLength={L.buttonLabel} value={s.label} onChange={(e) => onChange({ ...s, label: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={f("btn-url")}>Link (https://)</Label><Input id={f("btn-url")} maxLength={L.url} placeholder="https://" value={s.url} onChange={(e) => onChange({ ...s, url: e.target.value })} /></div>
    </div>
  );
  return (
    <>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {s.files.map((m) => (
          <li key={m.path} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3 text-sm">
            <span className="min-w-0"><span className="block truncate font-medium">{m.name}</span><span className="text-xs text-muted-foreground">{materialTypeLabel(m.mime)} · {formatBytes(m.size)}</span></span>
            <Button type="button" size="icon" variant="ghost" className="text-destructive" aria-label={`Elimină ${m.name}`} disabled={s.files.length <= 1} onClick={() => onChange({ ...s, files: s.files.filter((x) => x.path !== m.path) })}><X className="size-4" /></Button>
          </li>
        ))}
      </ul>
      <Button type="button" size="sm" variant="outline" disabled={uploading || s.files.length >= L.files} onClick={onAddFiles}><Upload className="size-4" />Adaugă fișiere</Button>
      <p className="text-xs text-muted-foreground">PDF, JPG, PNG, PPTX sau DOCX, de cel mult 15 MB fiecare. În e-mail apar ca linkuri de descărcare, nu ca atașamente.</p>
    </>
  );
}
