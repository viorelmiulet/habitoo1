// SA2 — uneltele de portaluri ale administratorului de platformă în aplicația de telefon. Fiecare operație întreabă
// întâi baza de date dacă cel care cheamă este superadmin (`assertPlatformAdmin`), apoi cheamă nucleele paginilor
// SuperAdmin de pe site: aceleași schimbări, aceleași verificări, același jurnal. O acțiune care pe site are întrebare
// se face aici numai cu `confirmed`; ștergerea unui portal cere și identificatorul scris.
//
// Secrete: nicio citire de aici nu întoarce o cheie, o parolă sau un token salvat. O cheie nou creată se întoarce o
// singură dată, în `secret`, și nu se scrie în jurnale; nimic din acest fișier nu jurnalizează valori primite sau create.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { mobilePortalLogos } from "@/lib/mobile-portals";
import {
  AGENCY_GONE,
  API_LOG_PAGE,
  API_TEXT,
  CONFIRM_FIRST,
  FEED_TEXT,
  HUB_ACTIVATED,
  HUB_TEXT,
  LOG_PAGE,
  PORTAL_GONE,
  SETTINGS_TEXT,
  TOOL_GONE,
  TYPE_FIRST,
  agenciesView,
  agencyPortalView,
  agencyView,
  apiForm,
  apiFormInput,
  apiLogStatus,
  apiLogsView,
  apiPortalView,
  apiView,
  emailForm,
  feedDescriptionForm,
  feedNewForm,
  feedPortalView,
  feedView,
  googleForm,
  hubConnectionForm,
  hubConnectionValues,
  hubKeyForm,
  hubTestMessage,
  immofluxView,
  keyRequestFormId,
  keyRequestNote,
  keyRequestTitle,
  logsView,
  noticeFormId,
  noticeNote,
  noticeTitle,
  relayResultText,
  secretOf,
  settingsSaved,
  settingsView,
  bool,
  type ApiPortal,
  type EmailSettings,
  type FeedPortal,
  type PortalLog,
  type ToolAct,
  type ToolView,
} from "@/lib/mobile-platform-portals";
import { assertPlatformAdmin, refusal } from "@/lib/mobile-platform.server";
import type { PortalHubItem } from "@/lib/portals.functions";
import { ACTIVATION_NOTICE_PORTALS, type ActivationNoticePortalId } from "@/lib/portals/activation-notice";
import { KEY_REQUEST_PORTALS, type KeyRequestPortalId } from "@/lib/portals/imospot-key-request";
import { PORTALS, portalDisplayName } from "@/lib/portals/registry";

type Db = SupabaseClient<Database>;
export type ToolAsk = { tool: ToolView["tool"]; id?: string | undefined; agencyId?: string | undefined; search?: string | undefined; offset?: number | undefined; filters?: Record<string, string> | undefined; form?: string | undefined };
export type ToolActAsk = ToolAsk & { action: string; target?: string | undefined; confirmed?: boolean | undefined; typed?: string | undefined; values?: Record<string, string> | undefined; logoPath?: string | undefined };

const LOGO_BUCKET = "feed-portal-logos";
const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_TOO_BIG = "Alege PNG, JPG sau WebP, maximum 2 MB.";
const LOGO_MISSING = "Sigla nu a ajuns pe server. Încearcă din nou.";
const SLUG = /^[a-z][a-z0-9-]{1,39}$/;
// Cardurile paginii „Setări portaluri” de pe site, în ordinea lor.
const KEY_REQUEST_PORTAL_IDS: KeyRequestPortalId[] = ["imospot", "vdi", "vrexa"];
const NOTICE_IDS: ActivationNoticePortalId[] = ["propertybook-ro"];

type Issues = { issues: readonly { message: string; path: readonly PropertyKey[] }[] };
/**
 * Primul lucru greșit, în cuvintele regulii de pe site. Unde regula nu are propoziția ei (mesajul tehnic al verificării),
 * administratorul primește numele câmpului din formular.
 */
function firstIssue(error: Issues, labels: Record<string, string> = {}): never {
  const issue = error.issues[0];
  const own = issue && !/^(Invalid|Required|Too |String |Number |Array |Expected |Unrecognized )/.test(issue.message) ? issue.message : null;
  const key = String(issue?.path[issue.path.length - 1] ?? "");
  throw apiError(400, own ?? (labels[key] ? `Verifică „${labels[key]}”.` : "Verifică datele completate."));
}
const labelsOf = (form: NonNullable<ToolView["form"]>) => Object.fromEntries(form.sections.flatMap((section) => section.fields).map((entry) => [entry.key, entry.label]));
/** Verificarea site-ului, fără să lase o eroare tehnică să treacă drept eroare de server. */
function checked<T>(parse: () => { success: true; data: T } | { success: false; error: Issues }, labels: Record<string, string>): T {
  let result: ReturnType<typeof parse>;
  try {
    result = parse();
  } catch {
    throw apiError(400, labels["website"] ? `Verifică „${labels["website"]}”: scrie adresa întreagă, cu https://.` : "Verifică datele completate.");
  }
  if (!result.success) firstIssue(result.error, labels);
  return (result as { data: T }).data;
}
/** Cât timp administratorul lucrează pe site în contul unui utilizator, nicio acțiune administrativă nu trece (ca pe site). */
async function noImpersonation(userId: string): Promise<void> {
  const { assertNoActiveImpersonation } = await import("@/lib/impersonation.functions");
  await assertNoActiveImpersonation(userId).catch(refusal);
}
const must = (confirmed: boolean | undefined) => {
  if (confirmed !== true) throw apiError(400, CONFIRM_FIRST);
};
const slugOf = (id: string | undefined): string => {
  if (!id || !SLUG.test(id)) throw apiError(404, PORTAL_GONE);
  return id;
};

/* ------------------------------ Citiri ------------------------------ */

async function agencyOf(db: Db, id: string | undefined): Promise<{ id: string; name: string }> {
  if (!id) throw apiError(404, AGENCY_GONE);
  const { data, error } = await db.from("organizations").select("id,name").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, AGENCY_GONE);
  return { id: data.id, name: data.name };
}
async function hubOf(agencyId: string): Promise<PortalHubItem[]> {
  const { portalHubForOrg } = await import("@/lib/portals.functions");
  return portalHubForOrg(agencyId).catch(refusal);
}
function hubEntry(hub: readonly PortalHubItem[], portalId: string | undefined): PortalHubItem {
  const entry = hub.find((candidate) => candidate.portal.id === portalId);
  if (!entry) throw apiError(404, PORTAL_GONE);
  return entry;
}
const logoFor = (origin: string) => (portalId: string) => mobilePortalLogos(portalId, origin)[0] ?? null;

async function feedPortals(): Promise<FeedPortal[]> {
  const { listPortalIndexKeysCore } = await import("@/lib/site-feed/index-keys-admin.server");
  return (await listPortalIndexKeysCore().catch(refusal)) as FeedPortal[];
}
async function feedPortal(id: string | undefined): Promise<FeedPortal> {
  const portal = (await feedPortals()).find((candidate) => candidate.portal === id);
  if (!portal) throw apiError(404, PORTAL_GONE);
  return portal;
}
async function feedDescription(db: Db, slug: string): Promise<string | null> {
  const { data } = await db.from("dynamic_feed_portals").select("public_description").eq("slug", slug).maybeSingle();
  return data?.public_description ?? null;
}

async function apiPortals(db: Db) {
  const { listPartnerPortalsCore } = await import("@/lib/partner-api/admin.server");
  return listPartnerPortalsCore(db).catch(refusal);
}
async function apiPortal(db: Db, id: string | undefined) {
  const all = await apiPortals(db);
  const portal = all.portals.find((candidate) => candidate.slug === id) as ApiPortal | undefined;
  if (!portal) throw apiError(404, PORTAL_GONE);
  return { portal, keys: all.keys };
}
async function apiPortalScreen(db: Db, id: string | undefined, filters: Record<string, string> | undefined): Promise<ToolView> {
  const { portal, keys } = await apiPortal(db, id);
  const environment = filters?.["environment"] === "test" ? "test" : "live";
  const { isBuiltinPortal } = await import("@/lib/partner-api/portal-delete");
  const [webhook, activity, summary] = await Promise.all([
    import("@/lib/partner-api/webhook-admin.server").then((m) => m.partnerWebhookOverviewCore({ portal: portal.slug, environment })).catch(() => null),
    import("@/lib/partner-api/sandbox-admin.server").then((m) => m.partnerSandboxActivityCore(db, portal.slug)).catch(() => null),
    isBuiltinPortal(portal.slug) ? Promise.resolve(null) : import("@/lib/partner-api/portal-delete.server").then((m) => m.partnerPortalDeletionSummaryCore(db as never, portal.slug)).catch(() => null),
  ]);
  return apiPortalView(portal, {
    keys,
    environment,
    // Numai adresa, starea și livrările: secretul webhookului nu se citește.
    webhook: webhook ? { webhook: webhook.webhook ? { url: webhook.webhook.url, status: webhook.webhook.status, consecutive_failures: webhook.webhook.consecutive_failures, last_success_at: webhook.webhook.last_success_at } : null, deliveries: webhook.deliveries.data } : null,
    activity,
    summary,
  });
}

async function emailSettings(kind: "key" | "notice", portal: string): Promise<EmailSettings> {
  if (kind === "key") {
    const { loadKeyRequestSettings } = await import("@/lib/portals/imospot-key-request.server");
    return loadKeyRequestSettings(portal as KeyRequestPortalId);
  }
  const { loadActivationNoticeSettings } = await import("@/lib/portals/activation-notice.server");
  return loadActivationNoticeSettings(portal as ActivationNoticePortalId);
}
async function googleSetting() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { loadGooglePostsSetting } = await import("@/lib/google-business/google-business.server");
  return { ...(await loadGooglePostsSetting(supabaseAdmin)), secretsSet: !!process.env["GOOGLE_BUSINESS_CLIENT_ID"] && !!process.env["GOOGLE_BUSINESS_CLIENT_SECRET"] };
}
async function settingsScreen(db: Db, base: string): Promise<ToolView> {
  const [google, relay, keyRequests, notices] = await Promise.all([
    googleSetting().catch(() => null),
    Promise.resolve(db.from("portal_relay_health").select("responding,last_checked_at,paused_until").eq("id", true).maybeSingle()).then((r) => (r.error ? undefined : r.data), () => undefined),
    Promise.all(KEY_REQUEST_PORTAL_IDS.map(async (portal) => ({ portal, settings: await emailSettings("key", portal).catch(() => null) }))),
    Promise.all(NOTICE_IDS.map(async (portal) => ({ portal, settings: await emailSettings("notice", portal).catch(() => null) }))),
  ]);
  return settingsView({ google, relay, keyRequests, notices }, base);
}

async function logsScreen(input: ToolAsk): Promise<ToolView> {
  const f = input.filters ?? {};
  const { portalLogsFilterSchema } = await import("@/lib/portals/operation-logs");
  const pick = (key: string) => (f[key] && f[key] !== "all" ? f[key] : undefined);
  const parsed = portalLogsFilterSchema.safeParse({
    page: Math.floor((input.offset ?? 0) / LOG_PAGE) + 1,
    organizationId: pick("org"),
    portal: pick("portal"),
    operation: pick("operation"),
    status: pick("status"),
    period: pick("period"),
    reference: input.search?.trim() || undefined,
    includeListingErrors: f["completare"] === "1",
  });
  if (!parsed.success) firstIssue(parsed.error);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { queryPortalLogs, listPortalLogOperations } = await import("@/lib/portal-logs.server");
  const { listPortalOrganizationsCore } = await import("@/lib/portals.functions");
  const [page, operations, agencies] = await Promise.all([queryPortalLogs(supabaseAdmin, parsed.data), listPortalLogOperations(supabaseAdmin), listPortalOrganizationsCore()]);
  return logsView({ rows: page.rows as PortalLog[], total: page.total, operations, agencies, portals: PORTALS.map((portal) => ({ id: portal.id, name: portalDisplayName(portal.id) })) }, input);
}

async function apiLogsScreen(db: Db, input: ToolAsk): Promise<ToolView> {
  const f = input.filters ?? {};
  let status: number | undefined;
  try {
    status = apiLogStatus(f["status"]);
  } catch (problem) {
    throw apiError(400, problem instanceof Error ? problem.message : "Status greșit.");
  }
  const portal = f["portal"] ?? input.id;
  if (portal && portal !== "all" && !SLUG.test(portal)) throw apiError(404, PORTAL_GONE);
  const { listPartnerApiLogsCore } = await import("@/lib/partner-api/admin.server");
  const [all, logs] = await Promise.all([
    apiPortals(db),
    listPartnerApiLogsCore(db, { portal: portal && portal !== "all" ? portal : undefined, status, path: input.search?.trim() || undefined, page: Math.floor((input.offset ?? 0) / API_LOG_PAGE) }).catch(refusal),
  ]);
  return apiLogsView(all.portals as ApiPortal[], logs, input);
}

async function screen(db: Db, base: string, input: ToolAsk): Promise<ToolView> {
  switch (input.tool) {
    case "agencies": {
      const { listPortalOrganizationsCore } = await import("@/lib/portals.functions");
      return agenciesView(await listPortalOrganizationsCore({ operationalOnly: true }), input, base);
    }
    case "agency": {
      const agency = await agencyOf(db, input.agencyId);
      const hub = await hubOf(agency.id);
      const own = new Map(hub.map((entry) => [entry.portal.id as string, entry.portal.logo_url ?? null]));
      const fallback = logoFor(base);
      return agencyView(agency, hub, input, (portalId) => own.get(portalId) ?? fallback(portalId), base);
    }
    case "agency-portal": {
      const agency = await agencyOf(db, input.agencyId);
      const entry = hubEntry(await hubOf(agency.id), input.id);
      return agencyPortalView(agency, entry, entry.portal.logo_url ?? logoFor(base)(entry.portal.id), base);
    }
    case "feed":
      return feedView(await feedPortals(), input, logoFor(base));
    case "feed-portal": {
      const portal = await feedPortal(input.id);
      return feedPortalView(portal, portal.dynamic ? await feedDescription(db, portal.portal) : null, logoFor(base)(portal.portal));
    }
    case "api":
      return apiView((await apiPortals(db)).portals as ApiPortal[], input);
    case "api-portal":
      return apiPortalScreen(db, input.id, input.filters);
    case "api-logs":
      return apiLogsScreen(db, input);
    case "settings":
      return settingsScreen(db, base);
    case "logs":
      return logsScreen(input);
    case "immoflux": {
      const { listImmofluxImportsCore } = await import("@/lib/property-import/immoflux/api-import-list.server");
      return immofluxView(await listImmofluxImportsCore().catch(refusal), input, base);
    }
  }
}

/** Formularul cerut, cu valorile de acum; un secret nu are valoare, numai „setat”. */
async function formOf(db: Db, input: ToolAsk): Promise<ToolView["form"]> {
  const name = input.form;
  if (!name) return null;
  if (input.tool === "agency-portal") {
    const agency = await agencyOf(db, input.agencyId);
    const entry = hubEntry(await hubOf(agency.id), input.id);
    if (name === "connection" && entry.hasConnectionFields) return hubConnectionForm(entry);
    if (name === "key") return hubKeyForm(entry);
  }
  if (input.tool === "feed" && name === "feed-new") return feedNewForm();
  if (input.tool === "feed-portal" && name === "description") {
    const portal = await feedPortal(input.id);
    if (portal.dynamic) return feedDescriptionForm(portal.displayName ?? portal.portal, await feedDescription(db, portal.portal));
  }
  if (input.tool === "api" && name === "api-new") return apiForm(null);
  if (input.tool === "api-portal" && name === "api-edit") return apiForm((await apiPortal(db, input.id)).portal);
  if (input.tool === "settings") {
    if (name === "google") return googleForm(await googleSetting());
    for (const portal of KEY_REQUEST_PORTAL_IDS) if (name === keyRequestFormId(portal)) return emailForm(name, keyRequestTitle(portal), keyRequestNote(portal), await emailSettings("key", portal));
    for (const portal of NOTICE_IDS) if (name === noticeFormId(portal)) return emailForm(name, noticeTitle(portal), noticeNote(portal), await emailSettings("notice", portal));
  }
  throw apiError(404, TOOL_GONE);
}

export async function mobilePlatformPortalTool(db: Db, base: string, input: ToolAsk): Promise<ToolView> {
  await assertPlatformAdmin(db);
  const view = await screen(db, base, input);
  return input.form ? { ...view, form: await formOf(db, input) } : view;
}

/* ------------------------------ Sigla ------------------------------ */

/** Adresa la care telefonul trimite sigla aleasă din galerie, în folderul portalului. */
export async function mobilePlatformPortalLogoStart(db: Db, input: { slug: string }): Promise<{ path: string; uploadUrl: string }> {
  await assertPlatformAdmin(db);
  const path = `${input.slug}/${crypto.randomUUID()}.jpg`;
  const { data, error } = await db.storage.from(LOGO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw apiError(403, "Sigla nu poate fi încărcată.");
  return { path, uploadUrl: data.signedUrl };
}
/** Sigla trimisă trebuie să fie în folderul portalului, imagine, de cel mult 2 MB; altfel se șterge și salvarea e refuzată. */
async function checkedLogo(db: Db, slug: string, path: string | undefined): Promise<string | null> {
  if (!path) return null;
  if (!path.startsWith(`${slug}/`) || path.includes("..")) throw apiError(400, "Logo invalid.");
  const name = path.slice(slug.length + 1);
  const { data: files } = await db.storage.from(LOGO_BUCKET).list(slug, { search: name, limit: 5 });
  const file = (files ?? []).find((candidate) => candidate.name === name);
  if (!file) throw apiError(400, LOGO_MISSING);
  const size = Number((file.metadata as { size?: number } | null)?.size ?? 0);
  const type = String((file.metadata as { mimetype?: string } | null)?.mimetype ?? "");
  if (size > LOGO_MAX_BYTES || !["image/png", "image/jpeg", "image/webp"].includes(type)) {
    await db.storage.from(LOGO_BUCKET).remove([path]);
    throw apiError(400, LOGO_TOO_BIG);
  }
  return path;
}
const dropLogo = async (db: Db, path: string | null) => {
  if (path) await db.storage.from(LOGO_BUCKET).remove([path]).then(() => undefined, () => undefined);
};

/* ------------------------------ Acțiuni ------------------------------ */

export async function mobilePlatformPortalToolAct(db: Db, userId: string, base: string, input: ToolActAsk): Promise<ToolAct> {
  await assertPlatformAdmin(db);
  await noImpersonation(userId);
  const again = async (over: Partial<ToolAsk> = {}) => screen(db, base, { tool: input.tool, id: input.id, agencyId: input.agencyId, filters: input.filters, ...over });
  const answer = async (done: boolean, message: string, secret: ToolAct["secret"] = null): Promise<ToolAct> => ({ done, message, gone: false, view: await again(), secret });
  const values = input.values ?? {};

  switch (input.tool) {
    case "agency-portal": {
      const agency = await agencyOf(db, input.agencyId);
      const entry = hubEntry(await hubOf(agency.id), input.id);
      const portals = await import("@/lib/portals.functions");
      const target = { organizationId: agency.id, actorId: userId, portalId: entry.portal.id };
      switch (input.action) {
        case "activate":
        case "deactivate": {
          const activated = input.action === "activate";
          if (entry.connection.activated === activated) return answer(false, HUB_TEXT.already);
          if (!activated) must(input.confirmed);
          await portals.applyPortalActivationForOrg({ ...target, activated }).catch(refusal);
          return answer(true, activated ? HUB_ACTIVATED : HUB_TEXT.deactivated);
        }
        case "connection": {
          if (!entry.hasConnectionFields) throw apiError(404, TOOL_GONE);
          await portals.savePortalConnectionCore({ organizationId: agency.id, actorId: userId, data: { portalId: entry.portal.id, ...hubConnectionValues(entry, values) } }).catch(refusal);
          return answer(true, HUB_TEXT.saved);
        }
        case "test": {
          const result = await portals.testPortalConnectionCore(target).catch(refusal);
          return result.ok ? answer(true, hubTestMessage(entry.portal.id, result as never)) : answer(false, result.message);
        }
        case "disconnect": {
          must(input.confirmed);
          await portals.disconnectPortalCore(target).catch(refusal);
          return answer(true, HUB_TEXT.disconnected);
        }
        case "key": {
          const label = (values["label"] ?? "").trim();
          if (label.length < 2 || label.length > 80) throw apiError(400, HUB_TEXT.keyShort);
          const issued = await portals.issuePortalApiKeyCore({ ...target, label }).catch(refusal);
          // Singura dată când cheia în clar pleacă de pe server.
          return answer(true, "Cheia a fost generată.", secretOf(`Cheia nouă ${portalDisplayName(entry.portal.id)}`, issued.key, issued.feedUrl ? [{ label: "Adresa feedului cu cheia", value: issued.feedUrl }] : []));
        }
        case "revoke": {
          must(input.confirmed);
          const key = entry.keys.find((candidate) => candidate.id === input.target);
          if (!key) throw apiError(404, "Cheia nu a fost găsită.");
          if (key.status !== "active") return answer(false, "Cheia era deja revocată.");
          await portals.revokePortalApiKeyCore({ organizationId: agency.id, actorId: userId, keyId: key.id }).catch(refusal);
          return answer(true, HUB_TEXT.revoked);
        }
      }
      break;
    }

    case "feed": {
      if (input.action !== "feed-new") break;
      const { dynamicFeedPortalSchema } = await import("@/lib/dynamic-feed-portals");
      const slug = (values["slug"] ?? "").trim();
      const raw = { display_name: values["display_name"] ?? "", slug, website: values["website"] ?? "", xml_enabled: bool(values["xml_enabled"]), propertybook_xml_enabled: bool(values["propertybook_xml_enabled"]), show_public: bool(values["show_public"]) };
      const data = checked(() => dynamicFeedPortalSchema.safeParse(raw), labelsOf(feedNewForm()));
      const logo = await checkedLogo(db, slug, input.logoPath);
      const { createDynamicFeedPortalCore } = await import("@/lib/dynamic-feed-portals.server");
      try {
        const created = await createDynamicFeedPortalCore(db as never, { ...data, logo_path: logo });
        return { done: true, message: FEED_TEXT.created, gone: false, view: await again(), secret: secretOf("Cheia nouă", created.key) };
      } catch (problem) {
        await dropLogo(db, logo);
        refusal(problem);
      }
    }

    // eslint-disable-next-line no-fallthrough
    case "feed-portal": {
      const portal = await feedPortal(input.id);
      const keys = await import("@/lib/site-feed/index-keys-admin.server");
      const update = async (patch: { active?: boolean; show_public?: boolean; public_description?: string | null }) => {
        if (!portal.dynamic) throw apiError(409, "Portalul este integrat în cod și nu se schimbă de aici.");
        const { updateDynamicFeedPortalCore } = await import("@/lib/dynamic-feed-portals.server");
        await updateDynamicFeedPortalCore(db, { slug: portal.portal, ...patch }).catch(refusal);
      };
      switch (input.action) {
        case "active":
        case "inactive":
          if (portal.active === (input.action === "active")) return answer(false, HUB_TEXT.already);
          await update({ active: input.action === "active" });
          return answer(true, FEED_TEXT.updated);
        case "show-public":
        case "hide-public":
          if (portal.showPublic === (input.action === "show-public")) return answer(false, HUB_TEXT.already);
          await update({ show_public: input.action === "show-public" });
          return answer(true, FEED_TEXT.updated);
        case "description": {
          const typed = (values["public_description"] ?? "").trim();
          if (typed.length > 3000) throw apiError(400, "Descrierea poate avea cel mult 3.000 de caractere.");
          await update({ public_description: typed || null });
          return answer(true, FEED_TEXT.description);
        }
        case "generate": {
          const created = await keys.createPortalIndexKeyCore(db, userId, portal.portal).catch(refusal);
          return answer(true, "Cheia a fost generată.", secretOf("Cheia nouă", created.key));
        }
        case "revoke":
        case "revoke-legacy": {
          must(input.confirmed);
          const legacy = input.action === "revoke-legacy";
          if (!legacy && !portal.keys.some((key) => key.id === input.target && key.status === "active")) throw apiError(404, "Cheia nu a fost găsită.");
          if (legacy && portal.legacy?.status !== "active") return answer(false, "Cheia era deja revocată.");
          await keys.revokePortalIndexKeyCore(db, userId, { portal: portal.portal, id: legacy ? undefined : input.target, legacy }).catch(refusal);
          return answer(true, FEED_TEXT.revoked);
        }
      }
      break;
    }

    case "api":
    case "api-portal": {
      const admin = await import("@/lib/partner-api/admin.server");
      if (input.action === "api-new" || input.action === "api-edit") {
        const editing = input.action === "api-edit";
        if (editing !== (input.tool === "api-portal")) break;
        const current = editing ? (await apiPortal(db, input.id)).portal : null;
        const { partnerPortalSchema } = await import("@/lib/partner-api/admin.functions");
        const { z } = await import("zod");
        const raw = apiFormInput(current, values, null);
        const data = checked(() => partnerPortalSchema.extend({ editing: z.boolean() }).safeParse(raw), labelsOf(apiForm(current)));
        const logo = await checkedLogo(db, data.slug, input.logoPath);
        try {
          await admin.savePartnerPortalCore(db, userId, { ...data, logo_path: logo ?? data.logo_path });
        } catch (problem) {
          await dropLogo(db, logo);
          refusal(problem);
        }
        return { done: true, message: editing ? API_TEXT.saved : API_TEXT.created, gone: false, view: await again(), secret: null };
      }
      if (input.tool !== "api-portal") break;
      const { portal, keys } = await apiPortal(db, input.id);
      switch (input.action) {
        case "generate-test":
        case "generate-live": {
          const created = await admin.generatePartnerApiKeyCore(db, userId, { portal: portal.slug, environment: input.action === "generate-test" ? "test" : "live" }).catch(refusal);
          return answer(true, "Cheia a fost generată.", secretOf("Cheia API nouă", created.key));
        }
        case "revoke": {
          must(input.confirmed);
          const key = keys.find((candidate) => candidate.id === input.target && candidate.portal === portal.slug);
          if (!key) throw apiError(404, "Cheia nu a fost găsită.");
          if (key.status !== "active") return answer(false, "Cheia era deja revocată.");
          await admin.revokePartnerApiKeyCore(db, key.id).catch(refusal);
          return answer(true, API_TEXT.revoked);
        }
        case "webhook-test":
        case "webhook-reactivate": {
          const { partnerWebhookActionCore } = await import("@/lib/partner-api/webhook-admin.server");
          await partnerWebhookActionCore({ portal: portal.slug, environment: input.filters?.["environment"] === "test" ? "test" : "live", action: input.action === "webhook-test" ? "test" : "reactivate" }).catch(refusal);
          return answer(true, API_TEXT.webhookDone);
        }
        case "sandbox-reset": {
          must(input.confirmed);
          if (!portal.active || portal.integration_mode === "feed") throw apiError(409, API_TEXT.needApi);
          const { resetPartnerSandboxCore } = await import("@/lib/partner-api/sandbox-admin.server");
          await resetPartnerSandboxCore(portal.slug).catch(refusal);
          return answer(true, API_TEXT.sandboxReset);
        }
        case "delete": {
          must(input.confirmed);
          if ((input.typed ?? "") !== portal.slug) throw apiError(400, TYPE_FIRST);
          const { deletePartnerPortalCore, PORTAL_LOGO_BUCKET } = await import("@/lib/partner-api/portal-delete.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const bucket = supabaseAdmin.storage.from(PORTAL_LOGO_BUCKET);
          const result = await deletePartnerPortalCore(db as never, { list: (folder) => bucket.list(folder, { limit: 1000 }), remove: (paths) => bucket.remove(paths) }, { slug: portal.slug, confirmation: input.typed ?? "" }).catch(refusal);
          return {
            done: true,
            message: result.logo_removed ? `Portalul ${portal.display_name} a fost șters definitiv.` : `Portalul ${portal.display_name} a fost șters, dar logo-ul nu a putut fi eliminat din storage.`,
            gone: true,
            view: null,
            secret: null,
          };
        }
      }
      break;
    }

    case "settings": {
      if (input.action === "relay-check") {
        const { checkPortalRelayIpCore } = await import("@/lib/portals.functions");
        const result = await checkPortalRelayIpCore().catch(() => null);
        return answer(result?.ok === true, result ? relayResultText(result) : SETTINGS_TEXT.relayFailed);
      }
      if (input.action === "google") {
        const { GOOGLE_POSTS_MODES } = await import("@/lib/google-business/messages");
        const mode = GOOGLE_POSTS_MODES.find((candidate) => candidate === values["mode"]);
        if (!mode) throw apiError(400, "Alege felul.");
        const now = await googleSetting();
        const { saveGooglePostsSettingCore } = await import("@/lib/google-business/google-business.server");
        // Lista agențiilor alese rămâne cea de pe site.
        await saveGooglePostsSettingCore(userId, { mode, organizationIds: now.organizationIds }).catch(refusal);
        return answer(true, SETTINGS_TEXT.google);
      }
      const [kind, portal] = input.action.split(":");
      const known = kind === "key-request" ? KEY_REQUEST_PORTAL_IDS.includes(portal as KeyRequestPortalId) : kind === "notice" ? NOTICE_IDS.includes(portal as ActivationNoticePortalId) : false;
      if (!known || !portal) break;
      const shape = kind === "key-request" ? (await import("@/lib/portals/imospot-key-request")).imospotSettingsSchema : (await import("@/lib/portals/activation-notice")).activationNoticeSettingsSchema;
      const parsed = shape.safeParse({ to: values["to"] ?? "", from: values["from"] ?? "", cc: values["cc"] ?? "" });
      if (!parsed.success) firstIssue(parsed.error);
      const { savePlatformEmailSettingsCore } = await import("@/lib/portals/platform-settings.server");
      const config = kind === "key-request" ? KEY_REQUEST_PORTALS[portal as KeyRequestPortalId] : ACTIVATION_NOTICE_PORTALS[portal as ActivationNoticePortalId];
      await savePlatformEmailSettingsCore(userId, config.settingsKey, parsed.data as EmailSettings).catch(refusal);
      return answer(true, settingsSaved(config.label));
    }
  }
  throw apiError(404, TOOL_GONE);
}
