import { COLLABORATION_IMPORT_BUCKET, runCollaborationImportImages, type CollaborationImportImage } from "./collaboration-import";

/** Lucrătorul de producție: client privilegiat pentru coada de poze și pentru fișierele agenției care a importat. */
export async function runCollaborationImportImageJobs(): Promise<{ collaborationPhotos: number; collaborationPhotoFailures: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Tipul complet al funcțiilor bazei de date este prea adânc pentru `bind`: aceeași chemare, cu tipul îngust de care e nevoie aici.
  const rpc = (n: string, p?: Record<string, unknown>) => (supabaseAdmin as unknown as { rpc: (n: string, p?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> }).rpc(n, p);
  const call = async (n: string, p?: Record<string, unknown>) => { const r = await rpc(n, p); if (r.error) throw new Error(r.error.message); return r.data; };
  const storage = supabaseAdmin.storage.from(COLLABORATION_IMPORT_BUCKET);
  const r = await runCollaborationImportImages({
    claim: async (limit) => ((await call("collaboration_import_images_claim", { _limit: limit, _lease_seconds: 120 })) ?? []) as CollaborationImportImage[],
    copyFile: async (from, to) => {
      const { error } = await storage.copy(from, to);
      return !error || /exist/i.test(error.message); // rulare reluată: fișierul era deja copiat
    },
    done: async (imageId) => { await call("collaboration_import_image_done", { _image_id: imageId }); },
    fail: async (imageId, error) => { await call("collaboration_import_image_fail", { _image_id: imageId, _error: error }); },
  });
  return { collaborationPhotos: r.copied, collaborationPhotoFailures: r.failed };
}

type Rows<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
type ReadQuery<T> = Rows<T> & { eq: (c: string, v: unknown) => ReadQuery<T>; order: (c: string, o: { ascending: boolean }) => ReadQuery<T>; limit: (n: number) => ReadQuery<T> };
export type ImportReadClient = { from: (table: string) => { select: <T>(columns: string) => ReadQuery<T> } };
const IMPORT_PROPERTY = "properties!collaboration_imports_property_id_fkey";

/**
 * CO2: importurile active ale agenției utilizatorului (toate, cele mai noi 1000, sau al unei singure oferte).
 * Citirea e privilegiată dar limitată la agenția lui (un agent nu vede anunțul unui coleg prin RLS, însă trebuie
 * să afle că oferta e deja importată); `canOpen` vine din ce vede utilizatorul însuși.
 */
export async function loadCollaborationImportStates(admin: ImportReadClient, user: ImportReadClient, userId: string, offerId?: string): Promise<Record<string, import("./collaboration-import").CollaborationImportState>> {
  const rows = async <T,>(q: Rows<T>) => { const r = await q; if (r.error) throw new Error(r.error.message); return r.data ?? []; };
  const [profile] = await rows(admin.from("profiles").select<{ organization_id: string | null }>("organization_id").eq("id", userId));
  const org = profile?.organization_id;
  if (!org) return {};
  const scoped = <T,>(q: ReadQuery<T>) => (offerId ? q.eq("source_property_id", offerId) : q).order("imported_at", { ascending: false }).limit(1000);
  const [imports, visible, people] = await Promise.all([
    rows(scoped(admin.from("collaboration_imports")
      .select<{ source_property_id: string | null; property_id: string; imported_by: string; imported_at: string; property: { reference: string | null; deleted_at: string | null } | null }>(`source_property_id,property_id,imported_by,imported_at,property:${IMPORT_PROPERTY}(reference,deleted_at)`)
      .eq("organization_id", org))),
    rows(scoped(user.from("collaboration_imports").select<{ property_id: string }>(`property_id,property:${IMPORT_PROPERTY}!inner(id)`))),
    rows(admin.from("profiles").select<{ id: string; full_name: string | null }>("id,full_name").eq("organization_id", org)),
  ]);
  const canSee = new Set(visible.map((p) => p.property_id));
  const names = new Map(people.map((p) => [p.id, p.full_name?.trim() || ""]));
  const out: Record<string, import("./collaboration-import").CollaborationImportState> = {};
  for (const i of imports) {
    // Importul șters nu mai e activ: oferta poate fi importată din nou.
    if (!i.property || i.property.deleted_at || !i.source_property_id || out[i.source_property_id]) continue;
    out[i.source_property_id] = {
      propertyId: i.property_id, reference: i.property.reference, importedAt: i.imported_at, importedByMe: i.imported_by === userId,
      importedByName: names.get(i.imported_by) || "Un coleg", canOpen: canSee.has(i.property_id),
    };
  }
  return out;
}

/** CO2: nota de import a unui anunț, citită ca utilizator (vede doar anunțurile și importurile la care are acces). */
export async function loadPropertyCollaborationImport(user: ImportReadClient, propertyId: string): Promise<import("./collaboration-import").PropertyCollaborationImport> {
  const [p, i] = await Promise.all([
    user.from("properties").select<{ collaboration_imported: boolean | null }>("collaboration_imported").eq("id", propertyId),
    user.from("collaboration_imports").select<{ source_agency_name: string | null; imported_at: string; commission_percent: number | string | null; terms: string | null }>("source_agency_name,imported_at,commission_percent,terms").eq("property_id", propertyId),
  ]);
  if (p.error) throw new Error(p.error.message);
  const row = i.error ? undefined : i.data?.[0];
  return {
    imported: p.data?.[0]?.collaboration_imported === true,
    note: row ? { agencyName: row.source_agency_name, importedAt: row.imported_at, commissionPercent: row.commission_percent === null ? null : Number(row.commission_percent), terms: row.terms } : null,
  };
}
