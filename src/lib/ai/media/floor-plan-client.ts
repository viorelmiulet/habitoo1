/**
 * Floor Planner în browser: încărcarea schiței în stocarea privată a agenției,
 * copia ei pentru o regenerare și costul în credite. Generarea rămâne pe server.
 */
import { supabase } from "@/integrations/supabase/client";
import { FLOOR_PLAN_KIND, floorPlanFileError } from "./floor-plan";

const BUCKET = "ai-media";
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export type FloorPlanOwner = { organizationId: string; userId: string };

function newSketchPath(owner: FloorPlanOwner, type: string): string {
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${owner.organizationId}/${owner.userId}/schita-${unique}.${EXTENSIONS[type] ?? "jpg"}`;
}

/** Urcă schița în folderul agenției și întoarce calea ei. */
export async function uploadFloorPlanSketch(file: Blob & { name?: string }, owner: FloorPlanOwner): Promise<string> {
  const problem = floorPlanFileError({ type: file.type, name: file.name ?? "", size: file.size });
  if (problem) throw new Error(problem);
  const path = newSketchPath(owner, file.type);
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || "image/jpeg", upsert: false });
  if (error) throw new Error("Schița nu a putut fi încărcată. Încearcă din nou.");
  return path;
}

/** Regenerare: schița unui plan existent se copiază într-un fișier nou, ca ștergerea unui plan să nu afecteze altul. */
export async function copyFloorPlanSketch(sourceUrl: string, owner: FloorPlanOwner): Promise<string> {
  let blob: Blob;
  try {
    const response = await fetch(sourceUrl);
    if (!response.ok) throw new Error(String(response.status));
    blob = await response.blob();
  } catch {
    throw new Error("Schița acestui plan nu mai poate fi citită. Încarc-o din nou.");
  }
  return uploadFloorPlanSketch(blob, owner);
}

/** Costul unei generări, din aceeași tabelă din care serverul rezervă creditele. */
export async function readFloorPlanCost(): Promise<number | null> {
  const { data, error } = await supabase.from("ai_credit_costs").select("credits").eq("action", FLOOR_PLAN_KIND).maybeSingle();
  return error || !data ? null : data.credits;
}

/** Link de descărcare: adresa semnată cu numele fișierului, ca browserul să îl salveze în loc să îl deschidă. */
export function floorPlanDownloadUrl(outputUrl: string, createdAt: string): string {
  try {
    const url = new URL(outputUrl);
    const extension = url.pathname.match(/\.(png|jpe?g|webp)$/i)?.[1]?.toLowerCase() ?? "png";
    url.searchParams.set("download", `plan-3d-${createdAt.slice(0, 10)}.${extension}`);
    return url.href;
  } catch {
    return outputUrl;
  }
}
