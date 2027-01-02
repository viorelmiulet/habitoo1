// MB1 — acțiunile din fișa proprietății pentru aplicația de telefon. Fiecare operație verifică agenția activă (la scriere)
// și cheamă exact funcțiile pe care le cheamă site-ul (`*.server.ts` de lângă fiecare `*.functions.ts`); aici nu există
// o a doua regulă pentru drepturi, trimiteri, jurnal sau retrageri de pe portaluri.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { assertMobileOrgActive, userMessage } from "@/lib/mobile-api.server";
import {
  archiveBlockerLabel,
  docPathBelongs,
  missingOriginalsNote,
  MOBILE_DOC_MAX_BYTES,
  MOBILE_DOCS_BUCKET,
  MOBILE_DOCUMENT_TEXT,
  MOBILE_OFFER_TEXT,
  MOBILE_OWNER_REPORT_TEXT,
  MOBILE_PROPERTY_TEXT,
  MOBILE_STATS_TEXT,
  mobileDocPath,
  mobileOfferChannels,
  offerDoneNotice,
  ownerReportActionNotice,
  propertyActionRights,
  reassignOutcome,
  searchOfferRecipients,
  toMobileDocument,
  toMobileOwnerReport,
  toMobilePortalStat,
  type MobileOfferKind,
} from "@/lib/mobile-property-actions";
import { collaboratorMessage, neutralOfferReason } from "@/lib/neutral-offer";
import { offerMessage, offerPhone, offerSendReason, type OfferChannel } from "@/lib/offer-client";
import { formatDateRo } from "@/lib/owner-reports/report";

type Db = SupabaseClient<Database>;
export type ActionCtx = { supabase: Db; userId: string };

const refuse = (problem: unknown, fallback: string) => apiError(400, userMessage(problem, fallback));

async function visibleProperty(ctx: ActionCtx, id: string) {
  const { data, error } = await ctx.supabase
    .from("properties")
    .select("id,organization_id,title,reference,status,publish_status,deleted_at,assigned_to")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, "Proprietatea nu a fost găsită.");
  return data;
}

/** Rolul vine din baza de date, pentru sesiunea celui care cere; o eroare înseamnă „nu”. */
async function callerRoles(ctx: ActionCtx) {
  const [{ data: admin }, { data: superadmin }] = await Promise.all([ctx.supabase.rpc("is_org_admin"), ctx.supabase.rpc("is_superadmin")]);
  return { userId: ctx.userId, isSuperadmin: superadmin === true, isAdmin: admin === true || superadmin === true };
}

export async function mobilePropertyActions(ctx: ActionCtx, id: string) {
  const property = await visibleProperty(ctx, id);
  const [who, documents, panel, agent] = await Promise.all([
    callerRoles(ctx),
    ctx.supabase.from("documents").select("id", { count: "exact", head: true }).eq("entity_type", "property").eq("entity_id", id),
    import("@/lib/owner-reports/owner-reports.server").then((m) => m.ownerReportPanelCore(ctx, { propertyId: id })).catch(() => null),
    property.assigned_to ? ctx.supabase.from("profiles").select("full_name").eq("id", property.assigned_to).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const rights = propertyActionRights(who, property);
  return {
    offer: { reason: offerSendReason(property) },
    collaborator: { reason: neutralOfferReason(property) },
    clone: rights.clone,
    archive: { can: rights.archive, archived: rights.archived },
    remove: { can: rights.remove, question: MOBILE_PROPERTY_TEXT.deleteQuestion, text: MOBILE_PROPERTY_TEXT.deleteText, confirm: MOBILE_PROPERTY_TEXT.deleteConfirm },
    agent: { name: agent.data?.full_name?.trim() || null, canChange: rights.changeAgent },
    documents: documents.error ? null : (documents.count ?? 0),
    ownerReport: Boolean(panel?.allowed),
    promotion: true,
  };
}

// ---- Trimite oferta / Trimite unui colaborator
type OfferInput = {
  id: string;
  kind: MobileOfferKind;
  channel: OfferChannel;
  recipient: string;
  message: string;
  sendKey: string;
  contactId?: string | null | undefined;
  leadId?: string | null | undefined;
  code?: string | undefined;
  agentId?: string | null | undefined;
  recipientName?: string | undefined;
};

export async function mobileOfferDraft(ctx: ActionCtx, input: { id: string; kind: MobileOfferKind; q?: string | undefined }) {
  const base = { handoff: MOBILE_OFFER_TEXT.handoff, channels: mobileOfferChannels(input.kind) };
  try {
    if (input.kind === "client") {
      const { offerClientDraftCore } = await import("@/lib/offer-client.server");
      const draft = await offerClientDraftCore(ctx, { propertyId: input.id });
      const found = searchOfferRecipients(draft.recipients, input.q, (c) => [c.name, c.phone, c.email]);
      return {
        ...base,
        title: draft.property.title,
        reason: draft.reason,
        note: null,
        needsLink: false,
        code: null,
        link: draft.link || null,
        message: draft.message,
        recipients: found.map((c) => ({
          key: c.key, name: c.name, detail: c.leadId ? "Lead" : "Contact", phone: c.phone, email: c.email, contactId: c.contactId, leadId: c.leadId, agentId: null,
          message: offerMessage(draft.property, draft.agentName, draft.agencyName, c.name),
        })),
      };
    }
    const { collaboratorOfferDraftCore } = await import("@/lib/neutral-offer.server");
    const draft = await collaboratorOfferDraftCore(ctx, { propertyId: input.id });
    const link = draft.link;
    const found = link ? searchOfferRecipients(draft.recipients, input.q, (c) => [c.full_name, c.agency_name, c.phone, c.email]) : [];
    return {
      ...base,
      title: draft.property.title,
      reason: null,
      note: missingOriginalsNote(draft.missingOriginals),
      needsLink: !draft.code,
      code: draft.code,
      link,
      message: link ? collaboratorMessage(draft.property, link) : "",
      recipients: found.map((c) => ({
        key: c.user_id, name: c.full_name, detail: c.agency_name, phone: c.phone ?? null, email: c.email ?? null, contactId: null, leadId: null, agentId: c.user_id,
        message: collaboratorMessage(draft.property, link ?? "", c.full_name),
      })),
    };
  } catch (problem) {
    throw refuse(problem, MOBILE_OFFER_TEXT.loadFailed);
  }
}

function clientSend(input: OfferInput, confirmed: boolean) {
  return { propertyId: input.id, contactId: input.contactId ?? null, leadId: input.leadId ?? null, channel: input.channel, recipient: input.recipient, message: input.message, sendKey: input.sendKey, confirmed };
}
function collaboratorSend(input: OfferInput, confirmed: boolean) {
  if (!input.code) throw apiError(400, "Oferta nu mai este disponibilă.");
  return {
    propertyId: input.id, code: input.code, recipientAgentId: input.agentId ?? null, recipientName: input.recipientName ?? "", channel: input.channel,
    recipient: input.recipient, message: input.message, sendKey: input.sendKey, confirmed,
  };
}

/** Verificarea dinaintea deschiderii WhatsApp sau a meniului de distribuire: aceeași ca „previzualizarea” de pe site. */
export async function mobileOfferPrepare(ctx: ActionCtx, input: OfferInput) {
  await assertMobileOrgActive(ctx.userId);
  try {
    if (input.kind === "client") {
      const plan = await (await import("@/lib/offer-client.server")).previewOfferClientCore(ctx, clientSend(input, false));
      return { message: plan.message, link: plan.link, phone: plan.recipient || null, url: plan.url };
    }
    const plan = await (await import("@/lib/neutral-offer.server")).previewCollaboratorOfferCore(ctx, collaboratorSend(input, false));
    return { message: plan.message, link: plan.link, phone: offerPhone(input.recipient) || null, url: plan.url };
  } catch (problem) {
    throw refuse(problem, MOBILE_OFFER_TEXT.failed);
  }
}

/** Înregistrarea trimiterii: e-mailul pleacă de pe server, iar WhatsApp, SMS și distribuirea se confirmă de agent, ca pe site. */
export async function mobileOfferSend(ctx: ActionCtx, input: OfferInput) {
  await assertMobileOrgActive(ctx.userId);
  try {
    if (input.kind === "client") {
      const out = await (await import("@/lib/offer-client.server")).sendOfferClientCore(ctx, clientSend(input, true));
      return { done: true, message: offerDoneNotice("client", input.channel, out.notice) };
    }
    await (await import("@/lib/neutral-offer.server")).sendCollaboratorOfferCore(ctx, collaboratorSend(input, true));
    return { done: true, message: offerDoneNotice("collaborator", input.channel) };
  } catch (problem) {
    throw refuse(problem, MOBILE_OFFER_TEXT.failed);
  }
}

export async function mobileCollaboratorLink(ctx: ActionCtx, id: string) {
  await assertMobileOrgActive(ctx.userId);
  try {
    return await (await import("@/lib/neutral-offer.server")).createCollaboratorOfferLinkCore(ctx, { propertyId: id });
  } catch (problem) {
    throw refuse(problem, MOBILE_OFFER_TEXT.linkFailed);
  }
}
export async function mobileCollaboratorLinkRevoke(ctx: ActionCtx, id: string, code: string) {
  await assertMobileOrgActive(ctx.userId);
  try {
    await (await import("@/lib/neutral-offer.server")).revokeCollaboratorOfferLinkCore(ctx, { propertyId: id, code });
    return { done: true, message: MOBILE_OFFER_TEXT.revoked };
  } catch (problem) {
    throw refuse(problem, MOBILE_OFFER_TEXT.revokeFailed);
  }
}

// ---- Clonează, arhivează, șterge
export async function mobileCloneProperty(ctx: ActionCtx, id: string) {
  await assertMobileOrgActive(ctx.userId);
  try {
    const created = await (await import("@/lib/property-duplicate.server")).duplicatePropertyCore(ctx, { propertyId: id });
    return { id: created.id, reference: created.reference, message: MOBILE_PROPERTY_TEXT.cloned(created.reference, created.id) };
  } catch (problem) {
    throw refuse(problem, "Anunțul nu a putut fi clonat.");
  }
}

export async function mobileArchiveState(ctx: ActionCtx, id: string) {
  await visibleProperty(ctx, id);
  try {
    const state = await (await import("@/lib/property-archive.server")).propertyArchiveStateCore(ctx, { propertyId: id });
    const portals = state.blockers.filter((b) => b.kind === "portal").map((b) => b.name);
    return {
      archived: state.archived,
      canArchive: state.canArchive,
      title: [state.title, state.reference].filter(Boolean).join(" · "),
      note: portals.length > 0 && state.canArchive ? `${MOBILE_PROPERTY_TEXT.archiveWithdraw(portals)} ${MOBILE_PROPERTY_TEXT.archiveNote}` : MOBILE_PROPERTY_TEXT.archiveNote,
      blocked: !state.archived && !state.canArchive ? MOBILE_PROPERTY_TEXT.archiveBlocked : null,
      blockers: state.blockers.map((b) => ({ id: b.id, name: b.name, status: archiveBlockerLabel(b.status), blocks: b.kind === "collaboration" })),
    };
  } catch (problem) {
    throw refuse(problem, "Starea proprietății nu a putut fi verificată.");
  }
}
export async function mobileArchiveProperty(ctx: ActionCtx, id: string, archive: boolean) {
  await assertMobileOrgActive(ctx.userId);
  await visibleProperty(ctx, id);
  try {
    const cores = await import("@/lib/property-archive.server");
    const out = archive ? await cores.archivePropertyCore(ctx, { propertyId: id }) : await cores.unarchivePropertyCore(ctx, { propertyId: id });
    return { status: out.status, message: archive ? MOBILE_PROPERTY_TEXT.archived : MOBILE_PROPERTY_TEXT.unarchived };
  } catch (problem) {
    throw refuse(problem, archive ? "Proprietatea nu a putut fi arhivată." : "Proprietatea nu a putut fi dezarhivată.");
  }
}

export async function mobileDeleteProperty(ctx: ActionCtx, id: string, confirmed: boolean) {
  // Confirmarea se cere și pe server: o cerere fără ea nu șterge nimic.
  if (!confirmed) throw apiError(400, MOBILE_PROPERTY_TEXT.deleteUnconfirmed);
  await assertMobileOrgActive(ctx.userId);
  await visibleProperty(ctx, id);
  try {
    const out = await (await import("@/lib/property-delete.server")).deletePropertyForUser({ userId: ctx.userId, supabase: ctx.supabase as never }, id);
    return { done: true, message: MOBILE_PROPERTY_TEXT.deleted, withdrawals: out.queued + out.manual };
  } catch (problem) {
    throw refuse(problem, "Anunțul nu a putut fi șters.");
  }
}

// ---- Agentul responsabil
export async function mobilePropertyAgents(ctx: ActionCtx, id: string) {
  const property = await visibleProperty(ctx, id);
  const who = await callerRoles(ctx);
  if (!propertyActionRights(who, property).changeAgent) throw apiError(403, MOBILE_PROPERTY_TEXT.agentNoRight);
  // Aceeași listă ca în fereastra de pe site: membrii activi ai agenției, fără agentul de acum.
  const { data: members, error } = await ctx.supabase.from("profiles").select("id,full_name").eq("organization_id", property.organization_id).eq("is_active", true).order("full_name");
  if (error) throw error;
  const rows = (members ?? []).map((m) => ({ id: m.id, name: m.full_name?.trim() || "—" }));
  return {
    current: rows.find((m) => m.id === property.assigned_to) ?? null,
    agents: rows.filter((m) => m.id !== property.assigned_to),
    label: MOBILE_PROPERTY_TEXT.agentLabel,
    note: MOBILE_PROPERTY_TEXT.agentNote,
    confirm: MOBILE_PROPERTY_TEXT.agentConfirm,
  };
}
export async function mobileReassignProperty(ctx: ActionCtx, id: string, agentId: string) {
  await assertMobileOrgActive(ctx.userId);
  await visibleProperty(ctx, id);
  try {
    const result = await (await import("@/lib/property-agent.server")).reassignPropertiesForUser(ctx, { propertyIds: [id], toUserId: agentId });
    return reassignOutcome(result);
  } catch (problem) {
    throw refuse(problem, MOBILE_PROPERTY_TEXT.agentBlocked);
  }
}

// ---- Documente (aceleași drepturi ca pe site: clientul celui care cere, deci RLS decide)
export async function mobilePropertyDocuments(ctx: ActionCtx, id: string) {
  await visibleProperty(ctx, id);
  const { data, error } = await ctx.supabase.from("documents").select("id,name,size_bytes,created_at").eq("entity_type", "property").eq("entity_id", id).order("created_at", { ascending: false });
  if (error) throw error;
  return { documents: (data ?? []).map(toMobileDocument), emptyTitle: MOBILE_DOCUMENT_TEXT.emptyTitle, emptyNote: MOBILE_DOCUMENT_TEXT.emptyNote };
}
export async function mobileStartDocument(ctx: ActionCtx, id: string, name: string) {
  await assertMobileOrgActive(ctx.userId);
  const property = await visibleProperty(ctx, id);
  const path = mobileDocPath(property.organization_id, property.id, name);
  const { data, error } = await ctx.supabase.storage.from(MOBILE_DOCS_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw apiError(403, MOBILE_DOCUMENT_TEXT.noRight);
  return { path, uploadUrl: data.signedUrl };
}
export async function mobileAddDocument(ctx: ActionCtx, input: { id: string; path: string; name: string }) {
  await assertMobileOrgActive(ctx.userId);
  const property = await visibleProperty(ctx, input.id);
  if (!docPathBelongs(input.path, property.organization_id, property.id)) throw apiError(400, "Documentul nu aparține acestei proprietăți.");
  const slash = input.path.lastIndexOf("/");
  const storage = ctx.supabase.storage.from(MOBILE_DOCS_BUCKET);
  const { data: files } = await storage.list(input.path.slice(0, slash), { search: input.path.slice(slash + 1), limit: 5 });
  const file = (files ?? []).find((item) => item.name === input.path.slice(slash + 1));
  if (!file) throw apiError(400, MOBILE_DOCUMENT_TEXT.notArrived);
  const meta = file.metadata as { size?: number; mimetype?: string } | null;
  const size = Number(meta?.size ?? 0);
  if (size > MOBILE_DOC_MAX_BYTES) {
    await storage.remove([input.path]);
    throw apiError(400, MOBILE_DOCUMENT_TEXT.tooLarge);
  }
  const { data: existing } = await ctx.supabase.from("documents").select("id").eq("entity_type", "property").eq("entity_id", property.id).eq("storage_path", input.path).maybeSingle();
  if (!existing) {
    const { error } = await ctx.supabase.from("documents").insert({
      organization_id: property.organization_id, entity_type: "property", entity_id: property.id, name: input.name, storage_path: input.path,
      mime_type: meta?.mimetype ?? null, size_bytes: size || null, created_by: ctx.userId,
    } as never);
    if (error) throw error;
  }
  return mobilePropertyDocuments(ctx, input.id);
}
async function documentRow(ctx: ActionCtx, id: string, docId: string) {
  const { data, error } = await ctx.supabase.from("documents").select("id,name,storage_path").eq("id", docId).eq("entity_type", "property").eq("entity_id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, MOBILE_DOCUMENT_TEXT.gone);
  return data;
}
export async function mobileOpenDocument(ctx: ActionCtx, id: string, docId: string) {
  const row = await documentRow(ctx, id, docId);
  const { data } = await ctx.supabase.storage.from(MOBILE_DOCS_BUCKET).createSignedUrl(row.storage_path, 3600);
  if (!data?.signedUrl) throw apiError(400, MOBILE_DOCUMENT_TEXT.linkFailed);
  return { url: data.signedUrl, name: row.name };
}
export async function mobileRemoveDocument(ctx: ActionCtx, id: string, docId: string) {
  await assertMobileOrgActive(ctx.userId);
  const row = await documentRow(ctx, id, docId);
  // Ordinea de pe site: întâi fișierul, apoi rândul.
  await ctx.supabase.storage.from(MOBILE_DOCS_BUCKET).remove([row.storage_path]);
  const { data, error } = await ctx.supabase.from("documents").delete().eq("id", row.id).select("id");
  if (error) throw error;
  if (!data || data.length === 0) throw apiError(403, MOBILE_DOCUMENT_TEXT.noRight);
  return mobilePropertyDocuments(ctx, id);
}

// ---- Statistici portaluri
export async function mobilePortalStats(ctx: ActionCtx, id: string) {
  await visibleProperty(ctx, id);
  try {
    const rows = await (await import("@/lib/partner-api/property-statistics.server")).propertyPortalStatisticsCore(ctx, { propertyId: id });
    return { period: MOBILE_STATS_TEXT.period, empty: MOBILE_STATS_TEXT.empty, portals: rows.map(toMobilePortalStat) };
  } catch (problem) {
    throw refuse(problem, MOBILE_STATS_TEXT.failed);
  }
}

// ---- Raportul pentru proprietar
const reports = () => import("@/lib/owner-reports/owner-reports.server");

export async function mobileOwnerReports(ctx: ActionCtx, id: string) {
  await visibleProperty(ctx, id);
  const panel = await (await reports()).ownerReportPanelCore(ctx, { propertyId: id });
  return {
    allowed: panel.allowed,
    hasOwner: panel.hasOwner,
    enabled: panel.enabled,
    title: MOBILE_OWNER_REPORT_TEXT.title,
    note: !panel.allowed ? MOBILE_OWNER_REPORT_TEXT.notAllowed : panel.hasOwner ? MOBILE_OWNER_REPORT_TEXT.withOwner : MOBILE_OWNER_REPORT_TEXT.withoutOwner,
    generate: MOBILE_OWNER_REPORT_TEXT.generate,
    empty: MOBILE_OWNER_REPORT_TEXT.empty,
    reports: panel.reports.map((row) => toMobileOwnerReport(row, formatDateRo)),
  };
}
const outcome = (result: { ok: boolean; message?: string }, done: string, fallback: string) => ({ done: result.ok, message: result.ok ? (result.message ?? done) : (result.message ?? fallback) });

export async function mobileSaveOwnerReportSetting(ctx: ActionCtx, id: string, enabled: boolean) {
  await assertMobileOrgActive(ctx.userId);
  const result = await (await reports()).saveOwnerReportSettingsCore(ctx, { propertyId: id, enabled, autoSend: false });
  return outcome(result, "", MOBILE_OWNER_REPORT_TEXT.settingFailed);
}
export async function mobileGenerateOwnerReport(ctx: ActionCtx, id: string) {
  await assertMobileOrgActive(ctx.userId);
  try {
    return outcome(await (await reports()).generateOwnerReportNowCore(ctx, { propertyId: id }), "", MOBILE_OWNER_REPORT_TEXT.generateFailed);
  } catch {
    return { done: false, message: MOBILE_OWNER_REPORT_TEXT.generateFailed };
  }
}
export async function mobileOwnerReportLinks(ctx: ActionCtx, reportId: string) {
  const result = await (await reports()).ownerReportLinksCore(ctx, { reportId });
  if (!result.ok || !result.pdfUrl) throw apiError(400, result.message ?? MOBILE_OWNER_REPORT_TEXT.failed);
  return { pdfUrl: result.pdfUrl, text: result.text ?? "", phone: result.phone ?? null };
}
export async function mobileOwnerReportAction(ctx: ActionCtx, reportId: string, action: "email" | "skip" | "whatsapp") {
  await assertMobileOrgActive(ctx.userId);
  const cores = await reports();
  const result = action === "email" ? await cores.sendOwnerReportNowCore(ctx, { reportId }) : action === "skip" ? await cores.skipOwnerReportCore(ctx, { reportId }) : await cores.markOwnerReportSentWhatsappCore(ctx, { reportId });
  return outcome(result, ownerReportActionNotice(action), MOBILE_OWNER_REPORT_TEXT.failed);
}
