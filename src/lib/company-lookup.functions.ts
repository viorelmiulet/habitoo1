import { createServerFn } from "@tanstack/react-start";
import { getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  CACHE_TTL_MS,
  RELOAD_MIN_INTERVAL_MS,
  companyFingerprint,
  companyStatePatch,
  diffOrgWithCompany,
  fetchCompany,
  lookupCompany,
  noticeFingerprint,
  seatApplyPatch,
  seatPatch,
  SEAT_FIELD,
  validateCui,
  type CompanyDiff,
  type LookupResult,
} from "@/lib/company-lookup";
import { vatChangeText } from "@/lib/company-vat";

/** Ce vede adminul după „Reîncarcă”: diferențele, starea, amprenta răspunsului arătat și momentul verificării. */
export type AnafReloadPreview = {
  diffs: CompanyDiff[]; status: string; version: string; verifiedAt: string;
  /** TV2: schimbări salvate deja la această reîncărcare, arătate lângă diferențe (starea de plătitor de TVA). */
  notices: string[];
};

type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];

/** Schimbarea stării de TVA la o reîncărcare: textul arătat adminului și urma din jurnal. */
async function vatNotices(db: Admin, orgId: string, actorId: string, before: boolean | null, after: boolean): Promise<string[]> {
  const text = vatChangeText(before, after);
  if (!text) return [];
  await db.from("audit_logs").insert({
    organization_id: orgId, actor_id: actorId, action: "organization.company_vat_changed", entity: "organizations", entity_id: orgId,
    old_values: { company_vat_payer: before }, new_values: { company_vat_payer: after },
  } as never);
  return [text];
}

/** Public (folosit la înregistrare): limitat pe IP, cache 24h, doar date publice ale firmei. */
export const lookupCompanyByCui = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ cui: z.string().max(20) }).parse(d))
  .handler(async ({ data }): Promise<LookupResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { serverLookupDeps } = await import("@/lib/company-lookup.server");
    const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
    return lookupCompany(serverLookupDeps(supabaseAdmin, `cui_lookup:ip:${ip}`), data.cui);
  });

const ORG_COLS =
  "id,cui,legal_name,trade_registry_number,registered_address,registered_seat,registered_city,registered_county,material_address,postal_code,city,county,company_status,company_vat_payer,company_verified_at,company_sync_attempted_at";

async function adminOrgContext(context: { supabase: any; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("is_org_admin");
  if (!isAdmin) throw new Error("Doar adminul agenției poate actualiza datele firmei.");
  const { data: profile } = await context.supabase
    .from("profiles")
    .select("organization_id")
    .eq("id", context.userId)
    .maybeSingle();
  if (!profile?.organization_id) throw new Error("Nu aparții unei agenții.");
  return profile.organization_id as string;
}

/**
 * După prima autentificare: completează din ANAF doar câmpurile goale ale organizației.
 * ANAF indisponibil → rămâne neverificat, se reîncearcă cel mult o dată pe zi.
 */
export const syncOrganizationFromCui = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ status: "skipped" | "verified" | "unverified"; changed: string[] }> => {
    const orgId = await adminOrgContext(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { syncOrgFromAnaf } = await import("@/lib/company-lookup.server");
    const { status, changed } = await syncOrgFromAnaf(supabaseAdmin, orgId, context.userId);
    // La fiecare deschidere a aplicației: reîncearcă automat cererile Imospot netrimise
    // (date completate între timp, serviciul de e-mail căzut, cereri vechi `pending`).
    const { retryPendingImospotRequests } = await import("@/lib/portals/imospot-key-request.server");
    await retryPendingImospotRequests(orgId, context.userId).catch(() => undefined);
    if (status !== "verified") return { status, changed };
    return { status: "verified", changed };
  });

/**
 * „Reîncarcă datele din ANAF”: întreabă registrul din nou (cel mult o dată la 5 minute pentru o agenție; între timp
 * arată același răspuns). Datele firmei nu se schimbă aici, dar starea fiscală și data verificării se salvează la
 * fiecare reîncărcare reușită, chiar fără diferențe. TV3: sediul complet se scrie aici numai când lipsește sau când
 * diferă doar ca formă de cel salvat.
 */
export const previewAnafReload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<({ ok: true } & AnafReloadPreview) | { ok: false; message: string }> => {
    const orgId = await adminOrgContext(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { serverLookupDeps } = await import("@/lib/company-lookup.server");
    const { data: org } = await supabaseAdmin.from("organizations").select(ORG_COLS).eq("id", orgId).maybeSingle();
    const cui = validateCui(org?.cui ?? "");
    if (!org || !cui) return { ok: false, message: "CUI-ul agenției lipsește sau este invalid." };
    const r = await fetchCompany(serverLookupDeps(supabaseAdmin, null), cui, { maxAgeMs: RELOAD_MIN_INTERVAL_MS });
    if (!r.ok)
      return {
        ok: false,
        message: r.reason === "not_found" ? "ANAF nu are date pentru acest CUI." : "Registrul ANAF nu răspunde acum. Încearcă mai târziu.",
      };
    const diffs = diffOrgWithCompany(org, r.company);
    await supabaseAdmin
      .from("organizations")
      .update({ ...seatPatch(org, r.company), ...companyStatePatch(r.company, new Date(r.fetchedAt)), company_change_notice: noticeFingerprint(diffs) } as never)
      .eq("id", orgId);
    const notices = await vatNotices(supabaseAdmin, orgId, context.userId, org.company_vat_payer, r.company.vatPayer);
    return { ok: true, diffs, status: r.company.status, version: companyFingerprint(r.company), verifiedAt: r.fetchedAt, notices };
  });

/**
 * Aplică diferențele confirmate (refăcute pe server, nu luate din browser), din exact răspunsul arătat în
 * previzualizare (`version`). Dacă răspunsul ANAF este altul între timp, nu scrie nimic și întoarce diferențele noi.
 */
export const applyAnafReload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ fields: z.array(z.string().max(40)).max(10), version: z.string().max(40).optional() }).parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; changed: string[] } | ({ ok: false; stale: true } & AnafReloadPreview)> => {
    const orgId = await adminOrgContext(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { serverLookupDeps } = await import("@/lib/company-lookup.server");
    const { data: org } = await supabaseAdmin.from("organizations").select(ORG_COLS).eq("id", orgId).maybeSingle();
    const cui = validateCui(org?.cui ?? "");
    if (!org || !cui) throw new Error("CUI-ul agenției lipsește sau este invalid.");
    // Cu amprentă: răspunsul păstrat este cel arătat. Fără (ferestre deschise dinainte): ca la o reîncărcare.
    const r = await fetchCompany(serverLookupDeps(supabaseAdmin, null), cui, {
      maxAgeMs: data.version ? CACHE_TTL_MS : RELOAD_MIN_INTERVAL_MS,
    });
    if (!r.ok) throw new Error("Registrul ANAF nu răspunde acum. Încearcă mai târziu.");
    const all = diffOrgWithCompany(org, r.company);
    const version = companyFingerprint(r.company);
    if (data.version && data.version !== version) {
      await supabaseAdmin
        .from("organizations")
        .update({ ...seatPatch(org, r.company), ...companyStatePatch(r.company, new Date(r.fetchedAt)), company_change_notice: noticeFingerprint(all) } as never)
        .eq("id", orgId);
      const notices = await vatNotices(supabaseAdmin, orgId, context.userId, org.company_vat_payer, r.company.vatPayer);
      return { ok: false, stale: true, diffs: all, status: r.company.status, version, verifiedAt: r.fetchedAt, notices };
    }
    const diffs = all.filter((d) => data.fields.includes(d.field));
    const patch: Record<string, string | boolean | null> = {
      ...Object.fromEntries(diffs.filter((d) => d.field !== SEAT_FIELD).map((d) => [d.field, d.next])),
      // TV3: sediul confirmat se scrie complet, cu localitatea și județul lui; o diferență doar de formă se scrie fără întrebare.
      ...(diffs.some((d) => d.field === SEAT_FIELD) ? seatApplyPatch(r.company) : seatPatch(org, r.company)),
      ...companyStatePatch(r.company, new Date(r.fetchedAt)),
      // Diferențele rămase au fost văzute de admin: nu mai dau o notificare la verificarea automată.
      company_change_notice: noticeFingerprint(all.filter((d) => !data.fields.includes(d.field))),
    };
    const { error } = await supabaseAdmin.from("organizations").update(patch as never).eq("id", orgId);
    if (error) throw new Error("Nu am putut salva datele firmei.");
    await supabaseAdmin.from("audit_logs").insert({
      organization_id: orgId,
      actor_id: context.userId,
      action: "organization.company_reloaded_anaf",
      entity: "organizations",
      entity_id: orgId,
      old_values: Object.fromEntries(diffs.map((d) => [d.field, d.current])),
      new_values: patch,
    } as never);
    // Starea fiscală poate debloca cererea către Imospot (firmă reactivată).
    const { retryPendingImospotRequests } = await import("@/lib/portals/imospot-key-request.server");
    await retryPendingImospotRequests(orgId, context.userId).catch(() => undefined);
    return { ok: true, changed: diffs.map((d) => d.field) };
  });
