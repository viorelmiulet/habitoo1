/**
 * PR2 — ce arată ecranele de promovare pe contul de dezvoltator Storia: textele fixe și calculele de afișare.
 * Reguli pure, fără acces la date; drepturile și limitele rămân în baza de date (`storia_promo_*`).
 */
import { STORIA_PROMO_FORBIDDEN, type StoriaUnitPromotionState } from "./promotions";

export const STORIA_PROMO_NOT_CONNECTED = "Contul de dezvoltator Storia nu este conectat. Conectează-l din Integrări.";
export const STORIA_PROMO_NOT_RESPONSIBLE = "Poți promova numai unitățile la care ești agentul responsabil.";
export const STORIA_PROMO_PAYMENT_NOTE = "Promovările se plătesc din contul Storia al agenției. Storia nu trimite prețul către Habitoo.";
export const STORIA_PROMO_SENT_NOTE = "Ce s-a trimis deja la Storia nu se mai poate anula.";
export const STORIA_PROMO_AGENTS_OFF = "Promovarea din Habitoo nu este pornită pentru agenți.";
export const STORIA_PROMO_UNLIMITED = "Nelimitat";
export const STORIA_PROMO_UNLIMITED_HINT = "Fără număr scris înseamnă Nelimitat.";
export const STORIA_PROMO_ZERO_HINT = "0 înseamnă că agentul nu poate folosi acest tip.";

export type StoriaPromotionUnitView = {
  unitId: string; propertyId: string; reference: string; title: string; transaction: "sale" | "rent";
  published: boolean; publicUrl: string | null;
  /** De ce nu se poate promova anunțul; `null` = se poate. */
  blockedReason: string | null;
  promotions: { code: string; label: string; state: StoriaUnitPromotionState; stateLabel: string; expiresAt: string | null; olxUrl: string | null; message: string | null }[];
  olxExpired: boolean;
};

/** De ce nu se poate promova un anunț care nu este publicat pe Storia. */
export function storiaUnitBlockedReason(status: string, lastError: string | null): string | null {
  if (status === "published") return null;
  if (status === "withdrawn") return "Anunțul este retras de pe Storia. Republică-l ca să îl poți promova.";
  if (status === "expired") return "Anunțul a expirat pe Storia. Republică-l ca să îl poți promova.";
  if (status === "error") return `Publicarea pe Storia a eșuat${lastError?.trim() ? `: ${lastError.trim().slice(0, 200)}` : "."} Anunțul nu se poate promova până nu este publicat.`;
  return "Anunțul nu este încă publicat pe Storia. Se poate promova după ce Storia confirmă publicarea.";
}

export const transactionLabel = (t: "sale" | "rent") => (t === "rent" ? "Închiriere" : "Vânzare");

/** „1 anunț”, „12 anunțuri”, „20 de anunțuri” (cu „de” când ultimele două cifre sunt 00 sau 20–99). */
export function countWord(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`;
  const last = n % 100;
  return `${n}${n !== 0 && (last === 0 || last >= 20) ? " de" : ""} ${many}`;
}
export const advertsText = (n: number) => countWord(n, "anunț", "anunțuri");
export const promotionsText = (n: number) => countWord(n, "promovare", "promovări");

/** Textul butonului de pornire: numărul din verificare și tipul ales. */
export const startButtonLabel = (total: number, label: string) => `Promovează ${advertsText(total)} – ${label}`;

export const remainingText = (value: number | null | undefined) => (value == null ? STORIA_PROMO_UNLIMITED : String(value));

/** Motivele pentru care au fost sărite anunțuri, grupate, în ordinea în care apar. */
export function groupSkipped(skipped: { unitId: string; reason: string }[]): { reason: string; unitIds: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const s of skipped) groups.set(s.reason, [...(groups.get(s.reason) ?? []), s.unitId]);
  return [...groups].map(([reason, unitIds]) => ({ reason, unitIds }));
}

type AccountState = { connected: boolean; hasPromotionRight: boolean };
/** Ce lipsește contului ca promovarea să poată fi folosită; `null` = nimic. */
export function accountBlock(view: AccountState): string | null {
  if (!view.connected) return "Agenția nu are un cont de dezvoltator Storia conectat. Conectează „Cont dezvoltator (ansambluri)” din Integrări → Storia.";
  if (!view.hasPromotionRight) return STORIA_PROMO_FORBIDDEN;
  return null;
}

const contactsText = (contacts: string[]) =>
  contacts.length ? ` Adresează-te administratorului agenției: ${contacts.slice(0, 3).join(", ")}.` : " Adresează-te administratorului agenției.";

/** De ce nu poate promova cel care privește ecranul (cont, setare, tipuri); `null` = poate. */
export function promotionBlock(view: AccountState & { canManage: boolean; agentsCanPromote: boolean; types: { enabled: boolean }[]; contacts: string[] }): string | null {
  const account = accountBlock(view);
  if (account) return view.canManage ? account : `${account}${contactsText(view.contacts)}`;
  if (view.canManage) return view.types.some((t) => t.enabled) ? null : "Niciun tip de promovare nu este permis. Alege tipurile din Integrări → Storia.";
  if (!view.agentsCanPromote) return `${STORIA_PROMO_AGENTS_OFF}${contactsText(view.contacts)}`;
  if (!view.types.length) return `Nu ai niciun tip de promovare alocat.${contactsText(view.contacts)}`;
  return null;
}

/** De ce nu poate fi ales un tip acum; `null` = poate. */
export function typeBlock(type: { label: string; available: boolean; remaining: number | null }, canManage: boolean, contacts: string[]): string | null {
  if (!type.available) return "Acest tip de promovare nu mai este disponibil la Storia.";
  if (type.remaining === 0) return canManage ? `Agenția a folosit toate promovările ${type.label}.` : `Ai folosit toate promovările ${type.label} alocate.${contactsText(contacts)}`;
  return null;
}

/** Ce se întâmplă la resetarea consumului unui agent, inclusiv cu totalul agenției. */
export function resetUsageText(input: { name: string; label: string; used: number; amount: number | null; agencyUsed: number; agencyTotal: number | null }): string[] {
  const after = Math.max(input.agencyUsed - input.used, 0);
  return [
    `${input.name} a folosit ${promotionsText(input.used)} ${input.label}. După resetare are din nou ${input.amount === null ? "număr nelimitat" : `toate cele ${input.amount} alocate`}.`,
    input.agencyTotal === null
      ? `Totalul agenției pentru ${input.label} este nelimitat; promovările folosite ale agenției scad de la ${input.agencyUsed} la ${after}.`
      : `Promovările folosite din totalul agenției scad de la ${input.agencyUsed} la ${after} din ${input.agencyTotal}: agenția va mai avea ${Math.max(input.agencyTotal - after, 0)} disponibile.`,
    "Promovările deja trimise la Storia rămân active și plătite; resetarea schimbă numai numărătoarea din Habitoo.",
  ];
}

export type StoriaPromotionProgress = {
  status: string; total: number; waiting: number; requested: number; active: number; failed: number; notSent: number; finishedAt: string | null; stopReason: string | null;
  items: { unitId: string; state: string | null; sent: boolean; message: string | null }[];
};
/** Rezumatul unei cereri în lucru sau încheiate. */
export function progressSummary(p: StoriaPromotionProgress) {
  const succeeded = p.requested + p.active, done = p.total - p.waiting;
  const failures = new Map<string, string[]>();
  for (const item of p.items) {
    if (item.state !== "error" && item.sent) continue;
    const reason = item.message?.trim() || (item.sent ? "Storia a refuzat promovarea." : "Oprită înainte de trimitere.");
    failures.set(reason, [...(failures.get(reason) ?? []), item.unitId]);
  }
  return {
    running: !p.finishedAt, canStop: !p.finishedAt && p.waiting > 0 && p.status !== "stopped", done, percent: p.total ? Math.round((done / p.total) * 100) : 100,
    succeeded, confirmed: p.active, failed: p.failed, notSent: p.notSent,
    headline: p.finishedAt ? (p.status === "stopped" ? "Promovarea a fost oprită." : "Promovarea s-a încheiat.") : `Se trimit promovările: ${done} din ${p.total}.`,
    reasons: [...failures].map(([reason, unitIds]) => ({ reason, unitIds })),
  };
}

/** Numărul scris într-un câmp: gol = nelimitat (`null`); altfel numărul întreg. */
export const parseCount = (value: string): number | null => (value.trim() === "" ? null : Number(value.replace(/\D/g, "")));
