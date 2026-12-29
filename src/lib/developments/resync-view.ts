import type { DevelopmentResyncFieldCase, DevelopmentResyncItem, DevelopmentResyncResult } from './resync';
import { copyFieldLabel } from './copy-edit';

/** RS2: the texts and decisions of the «Resincronizează toate» dialog; the numbers come unchanged from `resyncDevelopments`. */
export const RESYNC_UP_TO_DATE = 'Toate ansamblurile sunt la zi.';
export const RESYNC_STARTED = 'Resincronizarea a pornit în fundal.';
export const RESYNC_NOTHING_TO_START = 'Acum nu este nimic de pornit: ce a rămas așteaptă terminarea operațiilor în curs.';

/** Romanian agreement: «1 copie», «5 copii», «21 de copii» (last two digits 00 or 20–99 take «de»). */
export function countLabel(n: number, singular: string, plural: string): string {
  if (n === 1) return `1 ${singular}`;
  const tail = n % 100;
  return `${n} ${n !== 0 && (tail === 0 || tail >= 20) ? 'de ' : ''}${plural}`;
}

/** Mirrors `can_access_development(id, true)`: administrators edit every development, an agent only the ones assigned to them. */
export function canEditAnyDevelopment(
  user: { userId: string; isAdmin: boolean } | null | undefined,
  developments: readonly { assigned_to: string | null }[],
): boolean {
  if (!user || developments.length === 0) return false;
  return user.isAdmin || developments.some(d => d.assigned_to === user.userId);
}

const publishUnits = (d: DevelopmentResyncItem) => d.publish.reduce((n, p) => n + p.units, 0);
/** What «pornește» would really start for this development (skipped portals are not work). */
export const resyncWork = (d: DevelopmentResyncItem) => d.align.copies + d.remove + publishUnits(d) + d.storiaRetried;
/** Developments shown in the dialog: something to start or something skipped right now. */
export const resyncRows = (result: DevelopmentResyncResult) => result.developments.filter(d => resyncWork(d) > 0 || d.skipped.length > 0 || (d.unresolved?.length ?? 0) > 0);
export const resyncCanStart = (result: DevelopmentResyncResult) => result.developments.some(d => resyncWork(d) > 0);

export function resyncRemovalWarning(remove: number): string | null {
  if (remove <= 0) return null;
  return remove === 1
    ? '1 copie va fi ștearsă, fiindcă originalul ei a fost șters, și va fi retrasă de pe portaluri.'
    : `${countLabel(remove, 'copie', 'copii')} vor fi șterse, fiindcă originalele lor au fost șterse, și vor fi retrase de pe portaluri.`;
}

/** SV2: «HB-2 → HB-1: confort, balcon»; per-portal texts are named by portal. */
const fieldCase = (c: DevelopmentResyncFieldCase) =>
  `${c.copy || 'copie'} → ${c.original || 'original'}: ${c.texts ? `texte pe ${c.fields.join(', ')}` : c.fields.map(copyFieldLabel).join(', ')}`;
export const RESYNC_UNRESOLVED_DIFFERENT = 'copiile au valori diferite';
export const RESYNC_UNRESOLVED_DENIED = 'nu ai drept de modificare pe original';
/** Values a copy has and its original lacks: they go into the original, never the other way round. */
export const resyncToOriginalLine = (d: DevelopmentResyncItem) => (d.toOriginal ?? []).map(fieldCase).join('; ');
/** Fields left unchanged everywhere, with the reason. */
export const resyncUnresolvedLine = (d: DevelopmentResyncItem) =>
  (d.unresolved ?? []).map(c => `${fieldCase(c)} (${c.denied ? RESYNC_UNRESOLVED_DENIED : RESYNC_UNRESOLVED_DIFFERENT})`).join('; ');

/** One line per kind of work, in the order of the request; empty kinds are left out. */
export function resyncLines(d: DevelopmentResyncItem): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if (d.align.copies > 0) lines.push({ label: 'Copii de aliniat', value: String(d.align.copies) });
  if ((d.toOriginal?.length ?? 0) > 0) lines.push({ label: 'Trec din copie în original', value: resyncToOriginalLine(d) });
  if ((d.unresolved?.length ?? 0) > 0) lines.push({ label: 'Nerezolvate, rămân neschimbate', value: resyncUnresolvedLine(d) });
  if (d.remove > 0) lines.push({ label: 'Copii de șters', value: String(d.remove) });
  if (d.publish.length > 0) lines.push({ label: 'Unități de publicat', value: d.publish.map(p => `${p.portalName}: ${p.units}`).join(', ') });
  if (d.storiaRetried > 0) lines.push({ label: 'Erori Storia de reluat', value: String(d.storiaRetried) });
  if (d.skipped.length > 0) lines.push({
    label: 'Sărite acum',
    value: d.skipped.map(s => `${s.portalName ?? 'Ansamblul'}${s.units != null && s.units > 0 ? ` (${countLabel(s.units, 'unitate', 'unități')})` : ''} — ${s.reason}`).join('; '),
  });
  return lines;
}
