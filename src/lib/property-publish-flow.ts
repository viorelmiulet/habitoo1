/**
 * Pașii comuni ai publicării unei proprietăți, folosiți de pagina proprietății
 * și de formularul „Adaugă proprietate”: publicarea verificată pe server,
 * jurnalul și aplicarea bifelor de portaluri. Fără I/O propriu.
 */

export type PortalRequirementRow = {
  portalId: string;
  portalName: string;
  missing: { label: string }[];
};

export type PortalApplyFailure = { portalName: string; message: string | null };

/**
 * Publică proprietatea (verificarea câmpurilor obligatorii rulează pe server),
 * apoi aplică bifele de portaluri. O eroare la portaluri nu anulează publicarea.
 */
export async function publishPropertyWithPortals<T>(steps: {
  publishChecked: () => Promise<unknown>;
  audit: () => Promise<unknown>;
  applyPortals: () => Promise<T | null | undefined> | undefined;
}): Promise<{ portals: T | null; portalsError: string | null }> {
  await steps.publishChecked();
  await steps.audit();
  let portals: T | null = null;
  let portalsError: string | null = null;
  try {
    portals = (await steps.applyPortals()) ?? null;
  } catch (e) {
    portalsError = e instanceof Error ? e.message : "Aplicarea portalurilor a eșuat.";
  }
  return { portals, portalsError };
}

/** Textul butonului de salvare din formularul de proprietate nouă. */
export function newPropertySaveLabel(selectedPortals: number, pending: boolean): string {
  if (selectedPortals > 0) return pending ? "Se salvează și se publică…" : "Salvează și publică";
  return pending ? "Se salvează…" : "Salvează proprietatea";
}

/** Ce lipsește pe portalurile bifate; `null` când toate pot primi anunțul. */
export function selectedPortalsMissingMessage(
  selectedPortalIds: readonly string[],
  rows: readonly PortalRequirementRow[],
): string | null {
  const selected = new Set(selectedPortalIds);
  const parts = rows
    .filter((row) => selected.has(row.portalId) && row.missing.length > 0)
    .map((row) => `${row.portalName}: ${row.missing.map((m) => m.label).join(", ")}`);
  return parts.length ? `Lipsesc — ${parts.join("; ")}.` : null;
}

/** Numele portalurilor pe care trimiterea a eșuat, fără dubluri. */
export function failedPortalNames(failures: readonly PortalApplyFailure[]): string[] {
  return [...new Set(failures.map((f) => f.portalName))];
}
