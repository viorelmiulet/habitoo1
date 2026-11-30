/**
 * Promovări aplicate direct din bifă: o singură cerere în coada de publicare
 * pentru portalul respectiv, fără confirmare și fără reîncercare automată.
 */
import type { ImobiliarePromotionChanges, ImobiliarePublicationMode } from "./imobiliare/card-promotions";

export type PromotionToggleSelection = {
  portalId: string;
  enabled: true;
  promotionToggle: true;
  promoted?: boolean;
  imobiliareMode?: ImobiliarePublicationMode;
  imobiliarePromotions?: ImobiliarePromotionChanges;
};
type EnqueueFn = (input: { data: { organizationId?: string; propertyId: string; selections: PromotionToggleSelection[]; syncExisting: boolean } }) =>
  Promise<{ results: { portalId: string; queued: boolean; message: string | null }[] }>;

export type PromotionToggleResult = { queued: true } | { queued: false; message: string };

/** Trimite o singură cerere; refuzul sau eroarea se întorc drept mesaj, fără a doua încercare. */
export async function sendPromotionToggle(enqueue: EnqueueFn, input: {
  organizationId?: string | undefined;
  propertyId: string;
  portalName: string;
  selection: PromotionToggleSelection;
}): Promise<PromotionToggleResult> {
  try {
    const out = await enqueue({
      data: { ...(input.organizationId ? { organizationId: input.organizationId } : {}), propertyId: input.propertyId, selections: [input.selection], syncExisting: true },
    });
    const result = out.results.find((r) => r.portalId === input.selection.portalId);
    if (result?.queued) return { queued: true };
    return { queued: false, message: result?.message ?? `${input.portalName}: promovarea nu a putut fi trimisă.` };
  } catch (error) {
    return { queued: false, message: error instanceof Error ? error.message : `${input.portalName}: promovarea nu a putut fi trimisă.` };
  }
}

/**
 * Mesajul de arătat sub bifă după ce jobul s-a încheiat, sau `null` la succes.
 * Jobul reușit poate purta refuzul promovării după „actualizat.”/„publicat.”.
 */
export function promotionToggleFailure(job: { ok: boolean | null; message: string | null }, portalName: string): string | null {
  if (!job.ok) return job.message?.trim() || `${portalName}: promovarea nu a fost confirmată.`;
  const text = job.message ?? "";
  const marker = /: (?:actualizat|publicat)\./.exec(text);
  if (!marker) return null;
  const rest = text.slice(marker.index + marker[0].length).split(" Avertisment:")[0]!.trim();
  return rest || null;
}
