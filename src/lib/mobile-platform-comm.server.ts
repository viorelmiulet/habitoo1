// SA3 — uneltele de comunicare ale administratorului de platformă în aplicația de telefon. Fiecare operație întreabă
// întâi baza de date dacă cel care cheamă este superadmin (`assertPlatformAdmin`), apoi cheamă nucleele paginilor
// SuperAdmin de pe site: aceleași citiri, aceleași schimbări, aceleași reguli de trimitere. O acțiune care are
// întrebare se face numai cu `confirmed`; o trimitere pleacă numai dacă numărul de destinatari confirmat pe telefon
// este cel pe care serverul îl citește acum, și numai o dată: a doua cerere găsește trimiterea deja pornită.
//
// „Email” este arhiva de pe site: de aici nu se trimite nimic. Conținutul unui mesaj pleacă spre telefon numai ca text.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/integrations/supabase/types";
import { ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_CATEGORIES, announcementContentFromRow, bucharestLocalToIso, formatBucharest, isoToBucharestLocal, renderAnnouncementEmail } from "@/lib/announcements/content";
import { holdNeedsAction, isSendHold } from "@/lib/announcements/gmail-send";
import { ANNOUNCEMENT_MEDIA_BUCKET } from "@/lib/announcements/media";
import type { AgencyResult } from "@/lib/announcements/results";
import { SECTION_LIMITS, type AnnouncementSection } from "@/lib/announcements/sections";
import { addSection, canAddSection, draftFromRow, draftPatch, isLegacyDraft, moveSection, newRow, newSection, recipientsPhrase, removeSection, templateSections, NEWSLETTER_TEMPLATES, type NewsletterDraft } from "@/lib/announcements/templates";
import { apiError } from "@/lib/api-route";
import { BLOG_SUMMARY_POINTS_MAX, slugifyBlogTitle, type BlogPost } from "@/lib/blog";
import { blogPostInput, type BlogPostSave } from "@/lib/blog-admin";
import { NEWS_TEXT, newsRow, newsToggle } from "@/lib/habitoo-news";
import type { MailFolder, NewsRow, NewsletterListRow, NewsletterOverview, NewsletterRowData, RecipientPreview, RecipientRow, SentCounts, ToolAct, ToolView } from "@/lib/mobile-platform-comm";
import {
  BLOG_TEXT, COMM_CONFIRM_FIRST, COMM_GONE, COMM_PAGE, MAIL_PAGE, MAIL_TEXT, NEWS_GONE, NEWSLETTER_TEXT, OUTREACH_PAGE, OUTREACH_TEXT,
  blogContentForm, blogFieldsForm, blogNewForm, blogPostView, blogPreviewHtml, blogView, bool, countChanged, mailFolder, mailPurged, mailThreadView, mailView,
  newsForm, newsItemView, newsView, newsletterAddForm, newsletterAudienceForm, newsletterContentForm, newsletterDraftView, newsletterNewForm, newsletterRecipientsView,
  newsletterScheduleForm, newsletterScheduledView, newsletterSectionForm, newsletterSectionView, newsletterSendProblems, newsletterSentView, newsletterView,
  outreachListView, outreachLocked, outreachMessageForm, outreachPreviewView, outreachRecipientView, outreachSettingsForm, outreachTestForm, outreachView,
  parseSectionId, previewView, scheduleLocal, sectionWithValues, targetCount,
} from "@/lib/mobile-platform-comm";
import { assertPlatformAdmin, refusal } from "@/lib/mobile-platform.server";
import { outreachSettingsSchema, type OutreachRecipient } from "@/lib/outreach";

type Db = SupabaseClient<Database>;
export type CommAsk = { tool: ToolView["tool"]; id?: string | undefined; search?: string | undefined; offset?: number | undefined; filters?: Record<string, string> | undefined; form?: string | undefined };
export type CommActAsk = { tool: ToolView["tool"]; id?: string | undefined; filters?: Record<string, string> | undefined; action: string; target?: string | undefined; confirmed?: boolean | undefined; typed?: string | undefined; values?: Record<string, string> | undefined };
/** Cine cheamă: identitatea lui și, la cerere, adresa contului (numai „Trimite-mi un test” o citește). */
export type CommCaller = { userId: string; email: () => Promise<string | null> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOf = (id: string | undefined, gone: string): string => {
  if (!id || !UUID.test(id)) throw apiError(404, gone);
  return id;
};
const must = (confirmed: boolean | undefined) => {
  if (confirmed !== true) throw apiError(400, COMM_CONFIRM_FIRST);
};
/** Cât timp administratorul lucrează pe site în contul unui utilizator, nicio acțiune administrativă nu trece (ca pe site). */
async function noImpersonation(userId: string): Promise<void> {
  const { assertNoActiveImpersonation } = await import("@/lib/impersonation.functions");
  await assertNoActiveImpersonation(userId).catch(refusal);
}
/** Propoziția regulii încălcate ajunge la administrator ca refuz, nu ca eroare de server. */
const rule = (problem: unknown): never => {
  if (problem instanceof Error && !("status" in problem) && problem.message.trim() && problem.message.length <= 300 && /^[A-ZĂÂÎȘȚ„]/.test(problem.message.trim())) throw apiError(400, problem.message.trim());
  return refusal(problem);
};
const mailAdmin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;

/* ------------------------------ Email ------------------------------ */

async function mailScreen(input: CommAsk, base: string): Promise<ToolView> {
  const mail = await import("@/lib/mail-center.server");
  const admin = await mailAdmin();
  const mailboxes = await mail.listMailboxes(admin);
  const folder: MailFolder = mailFolder(input.filters?.["folder"]);
  const wanted = input.filters?.["mailbox"];
  const mailboxId = mailboxes.find((m) => m.id === wanted)?.id ?? mailboxes[0]?.id ?? null;
  const unread = input.filters?.["unread"] === "1";
  const page = Math.floor((input.offset ?? 0) / MAIL_PAGE);
  const empty = { mailboxes, mailboxId, folder, unread, threads: [], sent: [], total: 0, purge: null };
  if (!mailboxId) return mailView(empty, input, base);
  if (folder === "sent") return mailView({ ...empty, sent: await mail.listMessages(admin, { mailboxId, direction: "outbound", page }) }, input, base);
  const filters = { mailboxId, status: folder, unreadOnly: unread, hasAttachments: null, q: input.search?.trim() || null, from: null, to: null };
  const [threads, total] = await Promise.all([mail.listThreads(admin, { ...filters, page }), mail.countThreads(admin, filters)]);
  let purge = null;
  if (folder === "trash" && threads.length > 0) {
    const trash = await import("@/lib/mail-trash.server");
    const ids = await trash.trashedThreadIds(admin, mailboxId);
    purge = ids.length ? await trash.previewPurge(admin, ids) : null;
  }
  return mailView({ ...empty, threads, total, purge }, input, base);
}
async function mailThreadScreen(id: string | undefined, opened: boolean): Promise<ToolView> {
  const mail = await import("@/lib/mail-center.server");
  const admin = await mailAdmin();
  const threadId = uuidOf(id, MAIL_TEXT.gone);
  const read = await mail.readThread(admin, threadId);
  if (!read.thread) throw apiError(404, MAIL_TEXT.gone);
  // Ca pe site: o conversație deschisă devine citită.
  if (opened && read.thread.unread_count > 0 && read.thread.status !== "trash") {
    const { markThreadRead } = await import("@/lib/mail-center-admin.server");
    await markThreadRead(admin, threadId, true).catch(() => null);
  }
  const purge = read.thread.status === "trash" ? await (await import("@/lib/mail-trash.server")).previewPurge(admin, [threadId]) : null;
  return mailThreadView({ thread: read.thread, messages: read.messages, attachments: read.attachments, purge });
}

/* ------------------------------ Campanii email ------------------------------ */

async function outreachListScreen(db: Db, input: CommAsk, base: string): Promise<ToolView> {
  const listId = uuidOf(input.id, OUTREACH_TEXT.listGone);
  const cores = await import("@/lib/outreach.server");
  const status = input.filters?.["status"] ?? "";
  const [detail, message] = await Promise.all([
    cores.outreachDetailCore(db, { listId, q: input.search?.trim() ?? "", status, city: input.filters?.["city"] ?? "", page: Math.floor((input.offset ?? 0) / OUTREACH_PAGE) + 1 }).catch(refusal),
    cores.outreachCampaignCore(db, listId).catch(refusal),
  ]);
  if (!detail) throw apiError(404, OUTREACH_TEXT.listGone);
  const progress = message.campaign ? await cores.outreachProgressCore(db, message.campaign.id).catch(refusal) : null;
  return outreachListView({ listId, detail, campaign: message.campaign, recipient: message.recipient, progress }, input, base);
}
const splitId = (value: string | undefined): { listId: string; recipientId: string } => {
  const [listId, recipientId] = (value ?? "").split(":");
  return { listId: uuidOf(listId, OUTREACH_TEXT.recipientGone), recipientId: uuidOf(recipientId, OUTREACH_TEXT.recipientGone) };
};
async function outreachRecipientScreen(db: Db, id: string | undefined): Promise<ToolView> {
  const { listId, recipientId } = splitId(id);
  const [{ data: row, error }, { data: list }] = await Promise.all([
    db.from("outreach_recipients").select("id,agency_name,email,city,region,phone,website,address_type,source_url,status,created_at,sent_at,error").eq("id", recipientId).eq("list_id", listId).maybeSingle(),
    db.from("outreach_lists").select("name").eq("id", listId).maybeSingle(),
  ]);
  if (error) throw error;
  if (!row) throw apiError(404, OUTREACH_TEXT.recipientGone);
  return outreachRecipientView(listId, list?.name ?? OUTREACH_TEXT.title, row as unknown as OutreachRecipient);
}

/* ------------------------------ Newsletter ------------------------------ */

type AnnouncementRow = Database["public"]["Tables"]["agency_announcements"]["Row"];
async function announcement(db: Db, id: string | undefined): Promise<AnnouncementRow> {
  const { data, error } = await db.from("agency_announcements").select("*").eq("id", uuidOf(id, NEWSLETTER_TEXT.gone)).maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, NEWSLETTER_TEXT.gone);
  return data;
}
const rowData = (a: AnnouncementRow): NewsletterRowData => ({ id: a.id, status: a.status, category: a.category, subject: a.subject, audience: a.audience, organization_ids: a.organization_ids, scheduled_at: a.scheduled_at, send_hold: a.send_hold ?? null, send_hold_until: a.send_hold_until ?? null });
/** Numărul de destinatari de acum, după regulile bazei de date; `null` când nu se poate citi. */
async function recipientPreview(db: Db, a: Pick<AnnouncementRow, "audience" | "organization_ids" | "category">): Promise<RecipientPreview | null> {
  const { data, error } = await db.rpc("agency_announcement_preview", { _audience: a.audience, _org_ids: a.organization_ids as string[], _category: a.category });
  return error || !data ? null : (data as unknown as RecipientPreview);
}
async function sentCounts(db: Db, id: string): Promise<SentCounts | null> {
  const one = async (status?: string, retryable?: boolean) => {
    let q = db.from("agency_announcement_recipients").select("id", { count: "exact", head: true }).eq("announcement_id", id);
    if (status) q = q.eq("status", status);
    if (retryable) q = q.eq("retryable", true);
    const { count, error } = await q;
    if (error) throw error;
    return count ?? 0;
  };
  try {
    const [total, sent, failed, skipped, retryable] = await Promise.all([one(), one("sent"), one("failed"), one("skipped"), one("failed", true)]);
    return { total, sent, failed, skipped, pending: total - sent - failed - skipped, retryable };
  } catch {
    return null;
  }
}
async function newsletterListScreen(db: Db, base: string): Promise<ToolView> {
  const { data, error } = await db.rpc("agency_announcement_results_list");
  if (error) throw error;
  const held = await db.from("agency_announcements").select("id, send_hold").not("send_hold", "is", null);
  const holds = new Map((held.data ?? []).map((h) => [h.id, h.send_hold]));
  const overview = await db.rpc("agency_announcement_overview");
  return newsletterView(((data ?? []) as unknown as NewsletterListRow[]).map((a) => ({ ...a, hold: holds.get(a.id) ?? null })), overview.error ? null : (overview.data as unknown as NewsletterOverview), base);
}
async function newsletterItemScreen(db: Db, input: CommAsk, base: string): Promise<ToolView> {
  const a = await announcement(db, input.id);
  if (a.status === "draft") return newsletterDraftView(rowData(a), draftFromRow(a), await recipientPreview(db, a), base);
  if (a.status === "scheduled") return newsletterScheduledView(rowData(a), await recipientPreview(db, a));
  const [counts, results] = await Promise.all([sentCounts(db, a.id), db.rpc("agency_announcement_results", { _id: a.id })]);
  return newsletterSentView(rowData(a), counts, results.error ? [] : ((results.data ?? []) as unknown as AgencyResult[]), input);
}
async function newsletterRecipientsScreen(db: Db, input: CommAsk): Promise<ToolView> {
  const a = await announcement(db, input.id);
  const offset = input.offset ?? 0;
  const status = input.filters?.["status"] ?? "";
  let q = db.from("agency_announcement_recipients").select("id, email, status, error, sent_at, organization_id", { count: "exact" }).eq("announcement_id", a.id).order("email").order("id").range(offset, offset + COMM_PAGE - 1);
  if (["sent", "failed", "skipped", "pending"].includes(status)) q = q.eq("status", status);
  const { data, count, error } = await q;
  if (error) throw error;
  const ids = [...new Set((data ?? []).map((r) => r.organization_id))];
  const { data: orgs } = ids.length ? await db.from("organizations").select("id, name").in("id", ids) : { data: [] as { id: string; name: string }[] };
  const name = new Map((orgs ?? []).map((o) => [o.id, o.name]));
  const rows: RecipientRow[] = (data ?? []).map((r) => ({ id: r.id, email: r.email, status: r.status, error: r.error, sent_at: r.sent_at, agency: name.get(r.organization_id) ?? "—" }));
  return newsletterRecipientsView(a, { rows, count: count ?? 0 }, input);
}
/** Scrie ciorna ca editorul de pe site: aceeași verificare, aceleași coloane, numai cât timp este ciornă. */
async function saveDraft(db: Db, id: string, draft: NewsletterDraft): Promise<void> {
  let patch: ReturnType<typeof draftPatch>;
  try {
    patch = draftPatch(draft, id);
  } catch (problem) {
    return rule(problem);
  }
  const { data, error } = await db.from("agency_announcements").update({ ...patch, sections: patch.sections as unknown as NonNullable<Json>, materials: patch.materials as unknown as NonNullable<Json>, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "draft").select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(409, NEWSLETTER_TEXT.notDraft);
}
async function draftOf(db: Db, id: string | undefined): Promise<{ row: AnnouncementRow; draft: NewsletterDraft }> {
  const row = await announcement(db, id);
  if (row.status !== "draft") throw apiError(409, NEWSLETTER_TEXT.notDraft);
  return { row, draft: draftFromRow(row) };
}
async function removeDraftFiles(db: Db, id: string): Promise<void> {
  const bucket = db.storage.from(ANNOUNCEMENT_MEDIA_BUCKET);
  const { data } = await bucket.list(id, { limit: 1000 });
  const paths = (data ?? []).map((f) => `${id}/${f.name}`);
  if (paths.length) await bucket.remove(paths);
}

/* ------------------------------ Noutăți și Blog ------------------------------ */

const NEWS_COLUMNS = "id, title, body, link_url, published, published_at, created_at";
async function newsRows(db: Db): Promise<NewsRow[]> {
  const { data, error } = await db.from("habitoo_news").select(NEWS_COLUMNS).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as NewsRow[];
}
async function newsOne(db: Db, id: string | undefined): Promise<NewsRow> {
  const { data, error } = await db.from("habitoo_news").select(NEWS_COLUMNS).eq("id", uuidOf(id, NEWS_GONE)).maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, NEWS_GONE);
  return data as NewsRow;
}
async function blogPost(id: string | undefined): Promise<BlogPost & { contentHtml: string }> {
  const { getAdminBlogPostCore } = await import("@/lib/blog-admin.server");
  const post = await getAdminBlogPostCore(uuidOf(id, BLOG_TEXT.gone));
  if (!post) throw apiError(404, BLOG_TEXT.gone);
  return post;
}
const BLOG_LABELS: Record<string, string> = { title: "Titlu", slug: "Slug", excerpt: "Rezumat", content: "Conținut", category: "Categorie", author_name: "Autor", seo_title: "Titlu SEO", seo_description: "Descriere SEO", summary_points: "Pe scurt" };
const BLOG_MIN: Record<string, string> = { title: "Titlul are cel puțin 3 caractere.", excerpt: "Rezumatul are cel puțin 10 caractere.", content: "Textul articolului are cel puțin 50 de caractere.", category: "Categoria are cel puțin 2 caractere.", author_name: "Autorul are cel puțin 2 caractere.", summary_points: "Fiecare idee din „Pe scurt” are între 3 și 240 de caractere." };
/** Regula de salvare a site-ului; primul lucru greșit ajunge la administrator în cuvinte. */
function checkedPost(raw: unknown): BlogPostSave {
  const parsed = blogPostInput.safeParse(raw);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const key = String(issue?.path[0] ?? "");
  const own = issue && !/^(Invalid|Required|Too |String |Number |Array |Expected |Unrecognized )/.test(issue.message) ? issue.message : null;
  throw apiError(400, own ?? BLOG_MIN[key] ?? (BLOG_LABELS[key] ? `Verifică „${BLOG_LABELS[key]}”.` : "Verifică datele completate."));
}
const summaryPoints = (value: string) => value.split("\n").map((row) => row.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean).slice(0, BLOG_SUMMARY_POINTS_MAX);
/** Articolul așa cum este salvat acum, în forma regulii de salvare. Ce telefonul nu schimbă pleacă înapoi neatins. */
export function postAsSave(p: BlogPost): BlogPostSave {
  return {
    id: p.id, slug: p.slug, title: p.title, excerpt: p.excerpt, content: p.content, cover_image_url: p.cover_image_url, category: p.category, author_name: p.author_name, status: p.status,
    published_at: p.published_at ? new Date(p.published_at).toISOString() : null, seo_title: p.seo_title, seo_description: p.seo_description, faq: p.faq ?? [], summary_points: p.summary_points ?? [],
  };
}

/* ------------------------------ Ecrane ------------------------------ */

async function screen(db: Db, base: string, input: CommAsk, opened = false): Promise<ToolView> {
  switch (input.tool) {
    case "mail":
      return mailScreen(input, base);
    case "mail-thread":
      return mailThreadScreen(input.id, opened);
    case "outreach":
      return outreachView(await (await import("@/lib/outreach.server")).outreachListsCore(db).catch(refusal), input, base);
    case "outreach-list":
      return outreachListScreen(db, input, base);
    case "outreach-recipient":
      return outreachRecipientScreen(db, input.id);
    case "outreach-preview": {
      const listId = uuidOf(input.id, OUTREACH_TEXT.listGone);
      const [message, { data: list }] = await Promise.all([(await import("@/lib/outreach.server")).outreachCampaignCore(db, listId).catch(refusal), db.from("outreach_lists").select("name").eq("id", listId).maybeSingle()]);
      return outreachPreviewView(listId, list?.name ?? OUTREACH_TEXT.title, message.campaign, message.recipient);
    }
    case "newsletter":
      return newsletterListScreen(db, base);
    case "newsletter-item":
      return newsletterItemScreen(db, input, base);
    case "newsletter-section": {
      const at = parseSectionId(input.id);
      if (!at) throw apiError(404, COMM_GONE);
      const { row, draft } = await draftOf(db, at.id);
      const found = newsletterSectionView(row.id, row.subject, draft.sections, at.index);
      if (!found) throw apiError(404, COMM_GONE);
      return found;
    }
    case "newsletter-recipients":
      return newsletterRecipientsScreen(db, input);
    case "newsletter-preview": {
      const a = await announcement(db, input.id);
      // E-mailul de test al site-ului: același desen, fără cod de dezabonare și fără urmărire.
      return previewView("newsletter-preview", a.id, a.subject.trim() || "Newsletter nou", renderAnnouncementEmail(announcementContentFromRow(a), { test: true, mediaBase: base }).html);
    }
    case "news":
      return newsView(await newsRows(db), base);
    case "news-item":
      return newsItemView(await newsOne(db, input.id));
    case "blog":
      return blogView(await (await import("@/lib/blog-admin.server")).listAdminBlogPostsCore(), input, base);
    case "blog-post":
      return blogPostView(await blogPost(input.id), base);
    case "blog-preview": {
      const post = await blogPost(input.id);
      return previewView("blog-preview", post.id, post.title, blogPreviewHtml(post, post.contentHtml, base));
    }
  }
}

async function formOf(db: Db, input: CommAsk): Promise<ToolView["form"]> {
  const name = input.form;
  switch (input.tool) {
    case "outreach-list": {
      const listId = uuidOf(input.id, OUTREACH_TEXT.listGone);
      const cores = await import("@/lib/outreach.server");
      const { campaign, recipient } = await cores.outreachCampaignCore(db, listId).catch(refusal);
      if (name === "message" && !outreachLocked(campaign)) return outreachMessageForm(campaign);
      if (name === "test" && campaign && recipient) return outreachTestForm();
      if (name === "settings" && campaign) {
        const progress = await cores.outreachProgressCore(db, campaign.id).catch(refusal);
        if (progress) return outreachSettingsForm(progress);
      }
      break;
    }
    case "newsletter":
      if (name === "new") return newsletterNewForm();
      break;
    case "newsletter-item": {
      const { row, draft } = await draftOf(db, input.id);
      if (name === "content") return newsletterContentForm(draft);
      if (name === "audience") return newsletterAudienceForm(draft);
      if (name === "add" && !isLegacyDraft(draft)) return newsletterAddForm(draft.sections);
      if (name === "schedule") return newsletterScheduleForm(isoToBucharestLocal(row.scheduled_at), await recipientPreview(db, row));
      break;
    }
    case "newsletter-section": {
      const at = parseSectionId(input.id);
      const section = at ? (await draftOf(db, at.id)).draft.sections[at.index] : undefined;
      const found = section && name === "edit" ? newsletterSectionForm(section) : null;
      if (found) return found;
      break;
    }
    case "news":
      if (name === "new") return newsForm(null, new Date().toISOString().slice(0, 10));
      break;
    case "news-item":
      if (name === "edit") return newsForm(await newsOne(db, input.id), "");
      break;
    case "blog":
      if (name === "new") return blogNewForm();
      break;
    case "blog-post": {
      const post = await blogPost(input.id);
      if (name === "fields") return blogFieldsForm(post);
      if (name === "content") return blogContentForm(post);
      break;
    }
    default:
      break;
  }
  throw apiError(404, COMM_GONE);
}

/** Un ecran al uneltelor de comunicare. Doar superadmin: verificarea este prima, înaintea oricărei citiri. */
export async function mobilePlatformCommTool(db: Db, base: string, input: CommAsk): Promise<ToolView> {
  await assertPlatformAdmin(db);
  if (input.form) {
    const found = await formOf(db, input);
    return { ...(await screen(db, base, { ...input, form: undefined })), form: found };
  }
  return screen(db, base, input, (input.offset ?? 0) === 0);
}

/* ------------------------------ Acțiuni ------------------------------ */

export async function mobilePlatformCommToolAct(db: Db, caller: CommCaller, base: string, input: CommActAsk): Promise<ToolAct> {
  await assertPlatformAdmin(db);
  await noImpersonation(caller.userId);
  const again = async (over: Partial<CommAsk> = {}) => screen(db, base, { tool: input.tool, id: input.id, filters: input.filters, ...over });
  const answer = async (done: boolean, message: string, over: Partial<ToolAct> = {}): Promise<ToolAct> => ({ done, message, gone: false, view: await again(), open: null, go: null, ...over });
  const left = (message: string): ToolAct => ({ done: true, message, gone: true, view: null, open: null, go: null });
  const values = input.values ?? {};

  switch (input.tool) {
    case "mail": {
      if (input.action !== "purge-all") break;
      must(input.confirmed);
      const admin = await mailAdmin();
      const trash = await import("@/lib/mail-trash.server");
      const mailboxes = await (await import("@/lib/mail-center.server")).listMailboxes(admin);
      const mailboxId = mailboxes.find((m) => m.id === input.filters?.["mailbox"])?.id ?? mailboxes[0]?.id ?? null;
      const ids = await trash.trashedThreadIds(admin, mailboxId);
      if (!ids.length) return answer(false, "Coșul este gol.");
      // Se șterge numai ce a văzut administratorul în întrebare: alt număr de conversații cere o confirmare nouă.
      if (targetCount(input.target) !== ids.length) throw apiError(409, "Coșul s-a schimbat între timp. Verifică și confirmă din nou.");
      const result = await trash.purgeThreads(admin, ids, caller.userId);
      return result.ok ? answer(true, mailPurged(result.threads, result.messages)) : answer(false, result.error ?? "Ștergerea a eșuat. Nimic nu a fost șters.");
    }
    case "mail-thread": {
      const threadId = uuidOf(input.id, MAIL_TEXT.gone);
      const admin = await mailAdmin();
      const state = await import("@/lib/mail-center-admin.server");
      const trash = await import("@/lib/mail-trash.server");
      switch (input.action) {
        case "attachment": {
          const { attachmentUrl } = await import("@/lib/mail-center.server");
          const found = await attachmentUrl(admin, uuidOf(input.target, "Atașamentul nu există."));
          // Adresa trăiește două minute și pleacă numai spre ecranul care a cerut-o.
          return found.url ? answer(true, found.filename ?? "Atașament", { open: found.url }) : answer(false, found.error ?? "Linkul nu a putut fi generat.");
        }
        case "unread": {
          const result = await state.markThreadRead(admin, threadId, false);
          return result.ok ? answer(true, MAIL_TEXT.unread) : answer(false, result.error ?? "Acțiunea a eșuat.");
        }
        case "status": {
          const status = state.THREAD_STATUSES.find((s) => s === input.target);
          if (!status) break;
          const result = await state.setThreadStatus(admin, threadId, status);
          return result.ok ? answer(true, status === "open" ? MAIL_TEXT.reopened : status === "archived" ? MAIL_TEXT.archived : MAIL_TEXT.spam) : answer(false, result.error ?? "Acțiunea a eșuat.");
        }
        case "trash":
        case "restore": {
          const result = await (input.action === "trash" ? trash.trashThreads : trash.restoreThreads)(admin, [threadId]);
          return result.ok ? answer(true, input.action === "trash" ? MAIL_TEXT.trashed : MAIL_TEXT.restored) : answer(false, result.error ?? "Acțiunea a eșuat.");
        }
        case "purge": {
          must(input.confirmed);
          const result = await trash.purgeThreads(admin, [threadId], caller.userId);
          return result.ok ? left(mailPurged(result.threads, result.messages)) : answer(false, result.error ?? "Ștergerea a eșuat. Nimic nu a fost șters.");
        }
      }
      break;
    }

    case "outreach-list": {
      const listId = uuidOf(input.id, OUTREACH_TEXT.listGone);
      const cores = await import("@/lib/outreach.server");
      const { campaign } = await cores.outreachCampaignCore(db, listId).catch(refusal);
      if (input.action === "message") {
        const saved = { name: values["name"] ?? "", subject: values["subject"] ?? "", body_text: values["body_text"] ?? "", sender_name: values["sender_name"] ?? "", footer_text: values["footer_text"] ?? "", status: values["status"] === "ready" ? "ready" : "draft" };
        await cores.outreachSaveCampaignCore(db, { listId, id: campaign?.id ?? null, campaign: saved }).catch(rule);
        return answer(true, OUTREACH_TEXT.saved);
      }
      if (!campaign) throw apiError(409, OUTREACH_TEXT.noCampaign);
      switch (input.action) {
        case "test": {
          const result = await cores.outreachTestCore(db, { campaignId: campaign.id, to: values["to"] ?? "" }).catch(rule);
          return result.ok ? answer(true, OUTREACH_TEXT.testSent) : answer(false, result.error);
        }
        case "settings": {
          const parsed = outreachSettingsSchema.safeParse({ daily_limit: Number(values["daily_limit"]), delay_seconds: Number(values["delay_seconds"]), window_start: (values["window_start"] ?? "").trim(), window_end: (values["window_end"] ?? "").trim(), weekdays_only: bool(values["weekdays_only"]) });
          if (!parsed.success) {
            const issue = parsed.error.issues[0];
            const key = String(issue?.path[0] ?? "");
            throw apiError(400, key === "daily_limit" ? "Limita zilnică este între 1 și 1500." : key === "delay_seconds" ? "Pauza între mesaje este între 5 și 3600 de secunde." : (issue?.message ?? "Verifică setările."));
          }
          await cores.outreachControlCore(db, { campaignId: campaign.id, action: "settings", settings: parsed.data }).catch(rule);
          return answer(true, OUTREACH_TEXT.settingsSaved);
        }
        case "start": {
          must(input.confirmed);
          const progress = await cores.outreachProgressCore(db, campaign.id).catch(refusal);
          // A doua apăsare găsește trimiterea pornită: nu mai pornește nimic.
          if (!progress || progress.status !== "ready") return answer(false, progress?.status === "sending" ? OUTREACH_TEXT.already : OUTREACH_TEXT.draftHint);
          const pending = progress.counts["pending"] ?? 0;
          if (targetCount(input.target) !== pending) throw apiError(409, countChanged(pending));
          await cores.outreachControlCore(db, { campaignId: campaign.id, action: "start" }).catch(rule);
          return answer(true, OUTREACH_TEXT.started);
        }
        case "pause":
        case "resume":
          await cores.outreachControlCore(db, { campaignId: campaign.id, action: input.action }).catch(rule);
          return answer(true, input.action === "pause" ? OUTREACH_TEXT.paused : OUTREACH_TEXT.resumed);
      }
      break;
    }
    case "outreach-recipient": {
      const { recipientId } = splitId(input.id);
      const cores = await import("@/lib/outreach.server");
      if (input.action === "exclude") {
        must(input.confirmed);
        await cores.outreachExcludeCore(db, recipientId).catch(rule);
        return answer(true, OUTREACH_TEXT.excluded);
      }
      if (input.action === "retry" || input.action === "bounce") {
        await cores.outreachRecipientActionCore(db, { id: recipientId, action: input.action }).catch(rule);
        return answer(true, input.action === "retry" ? OUTREACH_TEXT.retried : OUTREACH_TEXT.bounced);
      }
      break;
    }

    case "newsletter": {
      if (input.action !== "new") break;
      const template = NEWSLETTER_TEMPLATES.find((t) => t.id === values["template"]);
      const { data, error } = await db.from("agency_announcements").insert({ category: template?.category ?? "features", created_by: caller.userId }).select("*").single();
      if (error) throw error;
      if (template) await saveDraft(db, data.id, { ...draftFromRow(data), category: template.category, sections: templateSections(template.id) });
      return { done: true, message: "Ciorna a fost creată.", gone: false, view: null, open: null, go: { tool: "newsletter-item", id: data.id, agencyId: null } };
    }
    case "newsletter-item": {
      const row = await announcement(db, input.id);
      switch (input.action) {
        case "content": {
          const { draft } = await draftOf(db, row.id);
          const category = ANNOUNCEMENT_CATEGORIES.find((c) => c === values["category"]) ?? draft.category;
          const subject = (values["subject"] ?? draft.subject).trim();
          if (subject.length > 200) throw apiError(400, "Subiectul are maximum 200 de caractere.");
          await saveDraft(db, row.id, { ...draft, subject, category });
          return answer(true, NEWSLETTER_TEXT.saved);
        }
        case "audience": {
          const { draft } = await draftOf(db, row.id);
          const audience = ANNOUNCEMENT_AUDIENCES.find((a) => a === values["audience"]) ?? draft.audience;
          const all = values["agencies"] === undefined ? draft.allAgencies : values["agencies"] === "all";
          await saveDraft(db, row.id, { ...draft, audience, allAgencies: all, inApp: values["in_app"] === undefined ? draft.inApp : bool(values["in_app"]) });
          return answer(true, NEWSLETTER_TEXT.saved);
        }
        case "add": {
          const { draft } = await draftOf(db, row.id);
          const type = (["titlu", "text", "lista", "buton"] as const).find((t) => t === values["type"]);
          if (!type || isLegacyDraft(draft) || !canAddSection(draft.sections, type)) throw apiError(400, `Un newsletter are cel mult ${SECTION_LIMITS.sections} secțiuni și un singur titlu.`);
          await saveDraft(db, row.id, { ...draft, sections: addSection(draft.sections, newSection(type)) });
          return answer(true, "Secțiunea a fost adăugată.");
        }
        case "test": {
          const { sendAnnouncementTestCore } = await import("@/lib/announcements/test-send");
          const { sendAnnouncementMail } = await import("@/lib/announcements/worker.server");
          const { data: profile } = await db.from("profiles").select("full_name").eq("id", caller.userId).maybeSingle();
          const content = announcementContentFromRow(row);
          const result = await sendAnnouncementTestCore({ ...content, sections: (row.sections as unknown[] | null) ?? null }, { supabase: db as never, claims: { email: await caller.email() } }, sendAnnouncementMail, profile?.full_name ?? null).catch(rule);
          return result.ok ? answer(true, `Testul a fost trimis la ${result.to}.`) : answer(false, result.error ?? "Testul nu a putut fi trimis.");
        }
        case "schedule": {
          const { draft } = await draftOf(db, row.id);
          const problem = newsletterSendProblems(draft)[0];
          if (problem) throw apiError(400, problem);
          const local = scheduleLocal(values);
          const at = local ? bucharestLocalToIso(local) : null;
          if (!at) throw apiError(400, NEWSLETTER_TEXT.scheduleWhen);
          if (Date.parse(at) <= Date.now()) throw apiError(400, NEWSLETTER_TEXT.scheduleFuture);
          must(input.confirmed);
          const preview = await recipientPreview(db, row);
          if (!preview) throw apiError(409, "Numărul de destinatari nu a putut fi calculat.");
          if (preview.recipients === 0) throw apiError(409, NEWSLETTER_TEXT.noRecipients);
          await (await import("@/lib/announcements/send-actions.server")).scheduleAnnouncementCore(db, row.id, at).catch(rule);
          return answer(true, `Newsletterul e programat pentru ${formatBucharest(at)}.`);
        }
        case "unschedule": {
          if (row.status !== "scheduled") return answer(false, "Newsletterul nu este programat.");
          const { error } = await db.rpc("agency_announcement_schedule", { _id: row.id, _at: null as unknown as string });
          if (error) return rule(new Error(error.message));
          return answer(true, NEWSLETTER_TEXT.unscheduled);
        }
        case "send": {
          must(input.confirmed);
          // A doua apăsare găsește newsletterul deja în trimitere: nu mai pleacă nimic a doua oară.
          if (row.status !== "draft" && row.status !== "scheduled") return answer(false, NEWSLETTER_TEXT.already);
          if (row.status === "draft") {
            const problem = newsletterSendProblems(draftFromRow(row))[0];
            if (problem) throw apiError(400, problem);
          }
          const preview = await recipientPreview(db, row);
          if (!preview) throw apiError(409, "Numărul de destinatari nu a putut fi calculat.");
          if (preview.recipients === 0) throw apiError(409, NEWSLETTER_TEXT.noRecipients);
          if (targetCount(input.target) !== preview.recipients) throw apiError(409, countChanged(preview.recipients));
          const started = await (await import("@/lib/announcements/send-actions.server")).startAnnouncementCore(db, row.id).catch(rule);
          return answer(true, `Trimiterea a pornit către ${recipientsPhrase(started.counts.pending + started.counts.sent + started.counts.failed)}.`);
        }
        case "retry": {
          must(input.confirmed);
          const counts = await sentCounts(db, row.id);
          const waiting = counts ? (counts.retryable > 0 ? counts.retryable : isSendHold(row.send_hold) && holdNeedsAction(row.send_hold) ? counts.pending : 0) : 0;
          if (waiting === 0) return answer(false, NEWSLETTER_TEXT.nothingToRetry);
          if (targetCount(input.target) !== waiting) throw apiError(409, countChanged(waiting));
          const { data, error } = await db.rpc("agency_announcement_retry_failed", { _id: row.id });
          if (error) return rule(new Error(error.message));
          const n = Number(data ?? 0);
          if (n) await (await import("@/lib/announcements/send-actions.server")).kickAnnouncementsCore().catch(() => null);
          return answer(n > 0, n ? `${n} ${n === 1 ? "destinatar reluat" : "destinatari reluați"}.` : NEWSLETTER_TEXT.nothingToRetry);
        }
        case "delete": {
          must(input.confirmed);
          if (row.status !== "draft") throw apiError(409, NEWSLETTER_TEXT.notDraft);
          await removeDraftFiles(db, row.id).catch(() => undefined);
          const { error } = await db.from("agency_announcements").delete().eq("id", row.id).eq("status", "draft");
          if (error) throw error;
          return left(NEWSLETTER_TEXT.deleted);
        }
      }
      break;
    }
    case "newsletter-section": {
      const at = parseSectionId(input.id);
      if (!at) throw apiError(404, COMM_GONE);
      const { row, draft } = await draftOf(db, at.id);
      const section = draft.sections[at.index];
      if (!section) throw apiError(404, COMM_GONE);
      const put = (sections: AnnouncementSection[]) => saveDraft(db, row.id, { ...draft, sections });
      const replace = (next: AnnouncementSection) => put(draft.sections.map((s, i) => (i === at.index ? next : s)));
      const moved = (index: number): ToolAct => ({ done: true, message: "Secțiunea a fost mutată.", gone: false, view: newsletterSectionView(row.id, row.subject, moveSection(draft.sections, at.index, index), index), open: null, go: null });
      switch (input.action) {
        case "edit":
          await replace(sectionWithValues(section, values));
          return answer(true, NEWSLETTER_TEXT.saved);
        case "row-add":
          if (section.type !== "lista" || section.rows.length >= SECTION_LIMITS.rows) break;
          await replace({ ...section, rows: [...section.rows, newRow()] });
          return answer(true, "Rândul a fost adăugat.");
        case "row-remove":
          if (section.type !== "lista" || section.rows.length <= 1) break;
          must(input.confirmed);
          await replace({ ...section, rows: section.rows.slice(0, -1) });
          return answer(true, "Rândul a fost șters.");
        case "up":
        case "down": {
          const to = at.index + (input.action === "up" ? -1 : 1);
          const next = moveSection(draft.sections, at.index, to);
          if (next === draft.sections) return answer(false, "Secțiunea nu se poate muta acolo.");
          await put(next);
          return moved(to);
        }
        case "remove":
          must(input.confirmed);
          await put(removeSection(draft.sections, at.index));
          return left("Secțiunea a fost ștearsă.");
      }
      break;
    }

    case "news":
    case "news-item": {
      if (input.action === "new" || input.action === "edit") {
        const day = (values["published_at"] ?? "").trim();
        if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw apiError(400, "Scrie data ca AAAA-LL-ZZ.");
        let row: ReturnType<typeof newsRow>;
        try {
          row = newsRow({ title: values["title"] ?? "", body: values["body"] ?? "", link_url: values["link_url"] ?? "", published_at: day });
        } catch (problem) {
          return rule(problem);
        }
        if (input.tool === "news") {
          const { data, error } = await db.from("habitoo_news").insert(row).select("id").single();
          if (error) throw error;
          return { done: true, message: NEWS_TEXT.saved, gone: false, view: null, open: null, go: { tool: "news-item", id: data.id, agencyId: null } };
        }
        const current = await newsOne(db, input.id);
        const { error } = await db.from("habitoo_news").update(row).eq("id", current.id);
        if (error) throw error;
        return answer(true, NEWS_TEXT.saved);
      }
      if (input.tool === "news-item" && input.action === "toggle") {
        const current = await newsOne(db, input.id);
        const next = newsToggle(current);
        const { error } = await db.from("habitoo_news").update(next).eq("id", current.id);
        if (error) throw error;
        return answer(true, next.published ? NEWS_TEXT.published : NEWS_TEXT.retracted);
      }
      break;
    }

    case "blog": {
      if (input.action !== "new") break;
      const title = (values["title"] ?? "").trim();
      const slug = (values["slug"] ?? "").trim() || slugifyBlogTitle(title);
      const data = checkedPost({ slug, title, excerpt: values["excerpt"] ?? "", content: values["content"] ?? "", cover_image_url: null, category: values["category"] ?? "", author_name: values["author_name"] ?? "", status: "draft", published_at: null, seo_title: null, seo_description: null, faq: [], summary_points: [] });
      const saved = await (await import("@/lib/blog-admin.server")).saveBlogPostCore(data).catch(rule);
      return { done: true, message: BLOG_TEXT.saved, gone: false, view: null, open: null, go: { tool: "blog-post", id: saved.id, agencyId: null } };
    }
    case "blog-post": {
      const post = await blogPost(input.id);
      const before = postAsSave(post);
      const cores = await import("@/lib/blog-admin.server");
      switch (input.action) {
        case "fields": {
          const str = (key: keyof BlogPostSave, was: string | null) => (values[key] === undefined ? was : values[key]);
          const next = { ...before, title: str("title", before.title), slug: str("slug", before.slug), excerpt: str("excerpt", before.excerpt), category: str("category", before.category), author_name: str("author_name", before.author_name),
            seo_title: (str("seo_title", before.seo_title) ?? "").trim() || null, seo_description: (str("seo_description", before.seo_description) ?? "").trim() || null,
            summary_points: values["summary_points"] === undefined ? before.summary_points : summaryPoints(values["summary_points"]) };
          await cores.saveBlogPostCore(checkedPost(next)).catch(rule);
          return answer(true, BLOG_TEXT.saved);
        }
        case "content": {
          const content = values["content"];
          // Textul neschimbat nu se rescrie: formatarea articolului rămâne cum este.
          if (content === undefined || content === before.content) return answer(false, BLOG_TEXT.nothing);
          await cores.saveBlogPostCore(checkedPost({ ...before, content })).catch(rule);
          return answer(true, BLOG_TEXT.saved);
        }
        case "toggle": {
          must(input.confirmed);
          const publish = before.status !== "published";
          await cores.saveBlogPostCore(checkedPost({ ...before, status: publish ? "published" : "draft", published_at: publish ? (before.published_at ?? new Date().toISOString()) : before.published_at })).catch(rule);
          return answer(true, publish ? BLOG_TEXT.published : BLOG_TEXT.retracted);
        }
        case "delete":
          must(input.confirmed);
          await cores.deleteBlogPostCore(post.id).catch(rule);
          return left(BLOG_TEXT.deleted);
      }
      break;
    }
    default:
      break;
  }
  throw apiError(404, COMM_GONE);
}
