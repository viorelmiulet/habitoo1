// CR5: verificarea automată a firmelor la ANAF, o dată la 30 de zile pentru fiecare agenție activă cu CUI valid.
// Starea fiscală se actualizează singură; denumirea, sediul social complet (TV3) și numărul de la
// Registrul Comerțului nu: dacă diferă, adminul agenției primește o singură notificare în aplicație și confirmă el.
// ANAF indisponibil sau fără răspuns pentru CUI: nimic din ce era salvat nu se schimbă și se reîncearcă în altă zi.
import {
  ANAF_GAP_MS,
  ANAF_TIMEOUT_MS,
  COMPANY_NOTICES,
  COMPANY_NOTICE_LINK,
  RECHECK_BATCH,
  buildOrgSyncPatch,
  companyStatePatch,
  diffOrgWithCompany,
  fetchCompany,
  noticeFingerprint,
  recheckDue,
  seatPatch,
  validateCui,
  type CompanyStatus,
  type LookupDeps,
} from "./company-lookup";
import { serverLookupDeps } from "./company-lookup.server";
import { vatChangeText } from "./company-vat";

type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];

const COLS =
  "id,cui,legal_name,trade_registry_number,registered_address,registered_seat,registered_city,registered_county,material_address,postal_code,city,county,company_status,company_vat_payer,company_inactive_since,company_verified_at,company_sync_attempted_at,company_change_notice";

type OrgRow = {
  id: string; cui: string | null; legal_name: string | null; trade_registry_number: string | null;
  registered_address: string | null; registered_seat: string | null; registered_city: string | null; registered_county: string | null; material_address: string | null; postal_code: string | null; city: string | null;
  county: string | null; company_status: string | null; company_vat_payer: boolean | null; company_inactive_since: string | null;
  company_verified_at: string | null; company_sync_attempted_at: string | null; company_change_notice: string | null;
};

export type RecheckOptions = {
  deps?: Omit<LookupDeps, "rateAllow" | "cuiTaken">;
  /** Pauza dintre două întrebări către ANAF (înlocuită în teste). */
  sleep?: (ms: number) => Promise<void>;
  /** Momentul (ceas real, ms) după care nu se mai începe o verificare nouă. */
  stopAt?: number;
  clock?: () => number;
  limit?: number;
};

export type RecheckSummary = { due: number; checked: number; unavailable: number; statusChanged: number; dataNotices: number };

async function notifyAdmins(db: Admin, orgId: string, notice: { title: string; body: string }) {
  const { data: roles } = await db.from("user_roles").select("user_id").eq("organization_id", orgId).eq("role", "agency_admin");
  const ids = [...new Set((roles ?? []).map((row) => row.user_id))];
  if (ids.length === 0) return;
  await db.from("notifications").insert(
    ids.map((userId) => ({
      organization_id: orgId, user_id: userId, type: "company", title: notice.title, body: notice.body, link: COMPANY_NOTICE_LINK,
    })) as never,
  );
}

export async function recheckCompanies(db: Admin, options: RecheckOptions = {}): Promise<RecheckSummary> {
  const deps = options.deps ?? serverLookupDeps(db, null);
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const clock = options.clock ?? (() => Date.now());
  const limit = Math.min(options.limit ?? RECHECK_BATCH, RECHECK_BATCH);
  const summary: RecheckSummary = { due: 0, checked: 0, unavailable: 0, statusChanged: 0, dataNotices: 0 };
  const started = deps.now();
  // Toate agențiile active cu CUI, citite complet; scadența se decide cu aceeași regulă ca în teste (`recheckDue`).
  const all: OrgRow[] = [];
  for (let cursor: string | null = null; ; ) {
    let query = db.from("organizations").select(COLS).in("status", ["active", "trial"]).not("cui", "is", null).order("id").limit(500);
    if (cursor) query = query.gt("id", cursor);
    const { data, error } = await query;
    if (error) throw new Error("Nu am putut citi agențiile de verificat.");
    const rows = (data ?? []) as unknown as OrgRow[];
    all.push(...rows);
    cursor = rows[rows.length - 1]?.id ?? null;
    if (rows.length < 500 || !cursor) break;
  }
  const attempted = (org: OrgRow) => (org.company_sync_attempted_at ? new Date(org.company_sync_attempted_at).getTime() : 0);
  const due = all.filter((org) => recheckDue(org, started)).sort((a, b) => attempted(a) - attempted(b)).slice(0, limit);
  summary.due = due.length;

  let asked = false;
  for (const org of due) {
    // O verificare nouă începe numai dacă mai are timp să se termine (pauza și răspunsul cel mai lent).
    if (options.stopAt !== undefined && clock() + (asked ? ANAF_GAP_MS : 0) + ANAF_TIMEOUT_MS > options.stopAt) break;
    if (asked) await sleep(ANAF_GAP_MS);
    asked = true;
    const now = deps.now();
    await db.from("organizations").update({ company_sync_attempted_at: now.toISOString() } as never).eq("id", org.id);
    const answer = await fetchCompany(deps, validateCui(org.cui ?? "") ?? "", { maxAgeMs: 0 });
    if (!answer.ok) {
      summary.unavailable += 1;
      continue;
    }
    summary.checked += 1;
    const company = answer.company;
    const diffs = diffOrgWithCompany(org, company);
    const fingerprint = noticeFingerprint(diffs);
    // Prima verificare completează câmpurile goale, ca la prima deschidere a aplicației; apoi numai starea.
    const patch: Record<string, string | boolean | null> = org.company_verified_at
      ? { ...seatPatch(org, company), ...companyStatePatch(company, now), company_change_notice: fingerprint }
      : buildOrgSyncPatch(org, company, now);
    const { error: failed } = await db.from("organizations").update(patch as never).eq("id", org.id);
    if (failed) continue;

    const before = (org.company_status ?? "activa") as CompanyStatus;
    if (company.status !== before) {
      summary.statusChanged += 1;
      await db.from("audit_logs").insert({
        organization_id: org.id, actor_id: null, action: "organization.company_rechecked_anaf", entity: "organizations", entity_id: org.id,
        old_values: { company_status: org.company_status, company_inactive_since: org.company_inactive_since },
        new_values: companyStatePatch(company, now),
      } as never);
      if (company.status !== "activa") await notifyAdmins(db, org.id, COMPANY_NOTICES[company.status]).catch(() => undefined);
    }
    // TV2: starea de TVA s-a salvat mai sus; schimbarea ei (nu prima completare) se anunță adminului și rămâne în jurnal.
    const vatChange = vatChangeText(org.company_vat_payer, company.vatPayer);
    if (vatChange) {
      await db.from("audit_logs").insert({
        organization_id: org.id, actor_id: null, action: "organization.company_vat_changed", entity: "organizations", entity_id: org.id,
        old_values: { company_vat_payer: org.company_vat_payer }, new_values: { company_vat_payer: company.vatPayer },
      } as never);
      await notifyAdmins(db, org.id, { title: vatChange, body: COMPANY_NOTICES.vat.body }).catch(() => undefined);
    }
    if (org.company_verified_at && fingerprint && fingerprint !== org.company_change_notice) {
      summary.dataNotices += 1;
      await notifyAdmins(db, org.id, COMPANY_NOTICES.changed).catch(() => undefined);
    }
  }
  return summary;
}
