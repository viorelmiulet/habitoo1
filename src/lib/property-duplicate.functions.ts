import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { TablesInsert } from "@/integrations/supabase/types";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { buildDuplicatedProperty, duplicateStoragePath } from "@/lib/property-duplicate";

const MEDIA_BUCKET = "property-media";
const DOCS_BUCKET = "crm-documents";

export type DuplicatePropertyResult = {
  id: string;
  reference: string | null;
  imagesCopied: number;
  documentsCopied: number;
};

export const duplicateProperty = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<DuplicatePropertyResult> => {
    const { supabase, userId } = context;
    const { data: source, error: sourceError } = await supabase
      .from("properties")
      .select("*")
      .eq("id", data.propertyId)
      .maybeSingle();
    if (sourceError) throw new Error(sourceError.message);
    if (!source) throw new Error("Proprietatea nu există sau nu îți este asignată.");

    const [imagesResult, documentsResult, portalTextsResult, ownerReportResult] = await Promise.all([
      supabase.from("property_images").select("*").eq("property_id", source.id).order("position", { ascending: true }),
      supabase.from("documents").select("*").eq("entity_type", "property").eq("entity_id", source.id).order("created_at", { ascending: true }),
      supabase.from("property_portal_texts").select("*").eq("organization_id", source.organization_id).eq("property_id", source.id).order("portal_key", { ascending: true }),
      supabase.from("owner_report_settings").select("*").eq("property_id", source.id).maybeSingle(),
    ]);
    if (imagesResult.error) throw new Error(imagesResult.error.message);
    if (documentsResult.error) throw new Error(documentsResult.error.message);
    if (portalTextsResult.error) throw new Error(portalTextsResult.error.message);
    if (ownerReportResult.error) throw new Error(ownerReportResult.error.message);

    // Referința nouă vine din aceeași secvență globală ca la creare.
    const { data: reference, error: referenceError } = await supabase.rpc("next_property_reference");
    if (referenceError) throw new Error(referenceError.message);

    const newId = crypto.randomUUID();
    const now = new Date().toISOString();
    const property = buildDuplicatedProperty(source, { id: newId, organizationId: source.organization_id, actorId: userId, reference, now });
    const copiedFiles: Array<{ bucket: string; path: string }> = [];
    const cleanupFiles = async () => {
      for (const bucket of [MEDIA_BUCKET, DOCS_BUCKET]) {
        const paths = copiedFiles.filter(file => file.bucket === bucket).map(file => file.path);
        if (!paths.length) continue;
        const { error } = await supabase.storage.from(bucket).remove(paths);
        if (error) console.error("[property-duplicate] rollback storage failed", error.message);
      }
    };

    try {
      const imageRows: TablesInsert<"property_images">[] = [];
      for (const image of imagesResult.data ?? []) {
        if (!image.storage_path) throw new Error("O fotografie veche nu are fișierul sursă asociat.");
        const destination = duplicateStoragePath(source.organization_id, newId, image.storage_path, `image-${image.position}.jpg`);
        const { error } = await supabase.storage.from(MEDIA_BUCKET).copy(image.storage_path, destination);
        if (error) throw new Error(`Fotografia ${image.position + 1} nu a putut fi copiată: ${error.message}`);
        copiedFiles.push({ bucket: MEDIA_BUCKET, path: destination });
        imageRows.push({
          ...image,
          id: crypto.randomUUID(),
          property_id: newId,
          url: destination,
          storage_path: destination,
          created_at: now,
          updated_at: now,
          created_by: userId,
          updated_by: userId,
        });
      }

      const documentRows: TablesInsert<"documents">[] = [];
      for (const document of documentsResult.data ?? []) {
        const destination = duplicateStoragePath(source.organization_id, newId, document.storage_path, document.name);
        const { error } = await supabase.storage.from(DOCS_BUCKET).copy(document.storage_path, destination);
        if (error) throw new Error(`Documentul „${document.name}” nu a putut fi copiat: ${error.message}`);
        copiedFiles.push({ bucket: DOCS_BUCKET, path: destination });
        documentRows.push({
          ...document,
          id: crypto.randomUUID(),
          entity_type: "property",
          entity_id: newId,
          storage_path: destination,
          created_at: now,
          updated_at: now,
          created_by: userId,
          updated_by: userId,
        });
      }

      const portalTextRows: TablesInsert<"property_portal_texts">[] = (portalTextsResult.data ?? []).map(text => ({
        ...text,
        id: crypto.randomUUID(),
        property_id: newId,
        created_at: now,
        updated_at: now,
        created_by: userId,
        updated_by: userId,
      }));
      const ownerReport = ownerReportResult.data;
      const ownerReportSettings: TablesInsert<"owner_report_settings"> | null = ownerReport ? {
        ...ownerReport,
        property_id: newId,
        updated_at: now,
        updated_by: userId,
      } : null;

      // Toate rândurile și auditul sunt inserate într-o singură tranzacție DB.
      // Funcția nu citește și nu copiază selecții/listări/joburi de portal.
      const { error } = await supabase.rpc("duplicate_property_exact", {
        _source_id: source.id,
        _property: property,
        _images: imageRows,
        _documents: documentRows,
        _portal_texts: portalTextRows,
        _owner_report_settings: ownerReportSettings,
      });
      if (error) throw new Error(error.message);

      return { id: newId, reference, imagesCopied: imageRows.length, documentsCopied: documentRows.length };
    } catch (error) {
      // Tranzacția DB face rollback; fișierele storage au nevoie de compensație explicită.
      await cleanupFiles();
      throw error;
    }
  });
