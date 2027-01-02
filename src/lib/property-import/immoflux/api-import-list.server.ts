// Istoricul importurilor IMMOFLUX, pentru pagina SuperAdmin de pe site și pentru aplicația de telefon (SA2).
// Cel care cheamă a verificat deja că utilizatorul este superadmin.
import type { ImmofluxImportJobView } from "./api-import.functions";

export async function listImmofluxImportsCore(organizationId?: string): Promise<ImmofluxImportJobView[]> {
    const data = { organizationId };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let q = supabaseAdmin.from("immoflux_import_jobs").select("*").order("created_at", { ascending: false }).limit(100);
    if (data.organizationId) q = q.eq("organization_id", data.organizationId);
    const { data: jobs, error } = await q;
    if (error) throw new Error("Istoricul importurilor nu poate fi citit.");
    const rows = jobs ?? [];
    const orgIds = [...new Set(rows.map((j) => j.organization_id))];
    const userIds = [...new Set(rows.map((j) => j.requested_by))];
    const imageIds = rows.map((j) => j.image_job_id).filter((x): x is string => Boolean(x));
    const [orgs, users, images] = await Promise.all([
      orgIds.length ? supabaseAdmin.from("organizations").select("id,name").in("id", orgIds) : Promise.resolve({ data: [] }),
      userIds.length ? supabaseAdmin.from("profiles").select("id,full_name").in("id", userIds) : Promise.resolve({ data: [] }),
      imageIds.length ? supabaseAdmin.from("property_import_jobs").select("id,images_total,images_failed").in("id", imageIds) : Promise.resolve({ data: [] }),
    ]);
    const orgName = new Map((orgs.data ?? []).map((o: { id: string; name: string | null }) => [o.id, o.name]));
    const userName = new Map((users.data ?? []).map((u: { id: string; full_name: string | null }) => [u.id, u.full_name]));
    const img = new Map((images.data ?? []).map((i: { id: string; images_total: number; images_failed: number }) => [i.id, i]));
    return rows.map((j) => ({
      id: j.id, organizationId: j.organization_id, organizationName: orgName.get(j.organization_id) ?? null,
      requestedBy: j.requested_by, requestedByName: userName.get(j.requested_by) ?? null, status: j.status,
      createdAt: j.created_at, finishedAt: j.finished_at, nextPage: j.next_page, lastPage: j.last_page, total: j.total,
      mode: j.mode, imported: j.imported_count, existing: j.existing_count, errors: j.error_count, unmappedCodes: j.unmapped_codes,
      imagesFailed: j.image_job_id ? img.get(j.image_job_id)?.images_failed ?? 0 : 0, imagesTotal: j.image_job_id ? img.get(j.image_job_id)?.images_total ?? 0 : 0,
      lastError: j.last_error, report: (Array.isArray(j.report) ? j.report : []) as ImmofluxImportJobView["report"],
    }));
}
