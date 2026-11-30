/**
 * Contactul de portal al agentului (pur): pentru fiecare portal și agent se pot
 * seta un email și un telefon diferite de cele din cont. Câmp gol = valoarea
 * din profil. Pe portalurile unde emailul este contul agentului, emailul de
 * portal nu se aplică niciodată.
 */
import { z } from "zod";
import { normalizeRoMobile, PHONE_ERROR } from "@/lib/user-profile";

/** Portaluri la care emailul trimis identifică contul agentului și nu poate fi separat de contactul afișat. */
export const PORTALS_EMAIL_IS_ACCOUNT: ReadonlySet<string> = new Set(["homezz", "housera", "imo24", "vdi", "imobiliare_ro"]);
export const portalEmailIsAccount = (portal: string | null | undefined): boolean => !!portal && PORTALS_EMAIL_IS_ACCOUNT.has(portal);
export const portalEmailLockedMessage = (portalName: string) =>
  `Pe ${portalName}, emailul este contul agentului și nu poate fi schimbat aici`;

export const PORTAL_CONTACT_EMAIL_ERROR = "Email invalid.";
export { PHONE_ERROR as PORTAL_CONTACT_PHONE_ERROR };

export type PortalAgentContactOverride = { email: string | null; phone: string | null };

const emailSchema = z.string().trim().toLowerCase().email().max(255);

/** Câmp gol → `null`; altfel emailul normalizat sau eroarea de afișat lângă câmp. */
export function parsePortalContactEmail(raw: string | null | undefined): { ok: true; value: string | null } | { ok: false; error: string } {
  const v = (raw ?? "").trim();
  if (!v) return { ok: true, value: null };
  const parsed = emailSchema.safeParse(v);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: PORTAL_CONTACT_EMAIL_ERROR };
}

/** Câmp gol → `null`; altfel telefonul mobil normalizat (aceeași regulă ca în profil) sau eroarea. */
export function parsePortalContactPhone(raw: string | null | undefined): { ok: true; value: string | null } | { ok: false; error: string } {
  const v = (raw ?? "").trim();
  if (!v) return { ok: true, value: null };
  const phone = normalizeRoMobile(v);
  return phone ? { ok: true, value: phone } : { ok: false, error: PHONE_ERROR };
}

/**
 * Profilul trimis pe portal: valorile de portal înlocuiesc doar câmpurile
 * `email`/`phone` pe care profilul le are deja și doar când sunt completate.
 */
export function applyPortalAgentContact<T extends object>(portal: string | null | undefined, profile: T, override: PortalAgentContactOverride | null | undefined): T {
  if (!portal || !override) return profile;
  const email = (override.email ?? "").trim();
  const phone = (override.phone ?? "").trim();
  const out = { ...profile } as Record<string, unknown>;
  let changed = false;
  if (email && "email" in out && !portalEmailIsAccount(portal)) { out["email"] = email; changed = true; }
  if (phone && "phone" in out) { out["phone"] = phone; changed = true; }
  return changed ? (out as T) : profile;
}

export type PortalAgentContactRow = {
  userId: string; name: string;
  /** Valorile din contul agentului, afișate ca placeholder. */
  profileEmail: string | null; profilePhone: string | null;
  email: string | null; phone: string | null;
};
export type PortalAgentContactsView = {
  portalKey: string; portalName: string;
  /** Emailul este contul agentului la portal: câmpul nu se poate edita. */
  emailLocked: boolean;
  agents: PortalAgentContactRow[];
};
