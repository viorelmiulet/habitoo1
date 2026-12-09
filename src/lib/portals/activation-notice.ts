/**
 * Cererea de activare trimisă pe email portalurilor cărora Habitoo le furnizează
 * feedul (PropertyBook.ro): emailul pleacă la cererea agenției, iar agenția
 * rămâne în afara indexului până când SuperAdmin aprobă manual activarea.
 * Reguli pure (fără rețea). Portalurile cu cerere de cheie rămân în
 * `imospot-key-request.ts`, neschimbate.
 */
import { z } from "zod";
import {
  IMOSPOT_DEFAULT_SETTINGS,
  INCOMPLETE_PREFIX,
  companyRequestRows,
  missingImospotFields,
  renderCompanyRequestEmail,
  type ImospotCompanyData,
  type NotifyDeps,
  type NotifyOutcome,
} from "./imospot-key-request";

export const PROPERTYBOOK_PORTAL_ID = "propertybook-ro";
export type ActivationNoticePortalId = typeof PROPERTYBOOK_PORTAL_ID;

const email = (message: string) => z.string().trim().email(message).max(255);
/** Destinatarul poate rămâne gol: atunci nu se trimite nimic. */
export const activationNoticeSettingsSchema = z.object({
  to: z.union([z.literal(""), email("Destinatar invalid.")]),
  from: email("Expeditor invalid."),
  cc: email("Adresa de copie invalidă."),
});
export type ActivationNoticeSettings = z.infer<typeof activationNoticeSettingsSchema>;

type ActivationNoticeConfig = {
  label: string;
  settingsKey: string;
  defaults: ActivationNoticeSettings;
  intro: string;
  outro: (s: ActivationNoticeSettings) => string[];
};

export const ACTIVATION_NOTICE_PORTALS: Record<ActivationNoticePortalId, ActivationNoticeConfig> = {
  [PROPERTYBOOK_PORTAL_ID]: {
    label: "PropertyBook",
    settingsKey: "propertybook_activation_request",
    defaults: { to: "", from: IMOSPOT_DEFAULT_SETTINGS.from, cc: IMOSPOT_DEFAULT_SETTINGS.cc },
    intro:
      "Bună ziua,\n\nAgenția de mai jos, partener Habitoo CRM, solicită activarea pe PropertyBook.ro. Anunțurile ei vă sunt furnizate prin feedul Habitoo:",
    outro: (s) => [
      "Vă rugăm să contactați agenția (administratorul de mai sus) pentru condițiile comerciale.",
      `După ce ați stabilit condițiile cu agenția, vă rugăm să ne confirmați acceptarea, răspunzând la acest email cu Habitoo în copie (${s.cc}). Agenția apare în feedul PropertyBook numai după confirmarea dumneavoastră.`,
      "Mulțumim,\nEchipa Habitoo CRM",
    ],
  },
};
export const ACTIVATION_NOTICE_PORTAL_IDS = Object.keys(ACTIVATION_NOTICE_PORTALS) as ActivationNoticePortalId[];

export function isActivationNoticePortal(id: string | null | undefined): id is ActivationNoticePortalId {
  return !!id && Object.prototype.hasOwnProperty.call(ACTIVATION_NOTICE_PORTALS, id);
}

export function activationNoticeLabel(id: string): string | null {
  return isActivationNoticePortal(id) ? ACTIVATION_NOTICE_PORTALS[id].label : null;
}

export function missingRecipientMessage(portal: ActivationNoticePortalId): string {
  return `Destinatar ${ACTIVATION_NOTICE_PORTALS[portal].label} nesetat`;
}

/** Valorile salvate peste cele implicite; un destinatar invalid rămâne gol. */
export function resolveActivationNoticeSettings(portal: ActivationNoticePortalId, raw: unknown): ActivationNoticeSettings {
  const defaults = ACTIVATION_NOTICE_PORTALS[portal].defaults;
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pick = (key: keyof ActivationNoticeSettings) => {
    const parsed = activationNoticeSettingsSchema.shape[key].safeParse(value[key]);
    return parsed.success ? parsed.data : defaults[key];
  };
  return { to: pick("to"), from: pick("from"), cc: pick("cc") };
}

export function buildActivationNoticeEmail(
  portal: ActivationNoticePortalId,
  d: ImospotCompanyData,
  s: ActivationNoticeSettings,
) {
  const cfg = ACTIVATION_NOTICE_PORTALS[portal];
  return renderCompanyRequestEmail({
    subject: `Solicitare activare ${cfg.label} — ${d.legalName} (CUI ${d.cui})`,
    intro: cfg.intro,
    outro: cfg.outro(s),
    rows: companyRequestRows(d),
    settings: s,
    replyTo: d.adminEmail,
  });
}

export type ActivationNoticeDeps = Omit<NotifyDeps, "loadSettings"> & {
  loadSettings: (portal: ActivationNoticePortalId) => Promise<ActivationNoticeSettings>;
};

/**
 * Trimite cererea o singură dată, cât timp activarea așteaptă aprobarea.
 * Fără destinatar nu se trimite nimic și cererea păstrează mesajul pentru
 * SuperAdmin. `force` (retrimitere deliberată) ignoră doar „deja trimis”.
 */
export async function notifyActivationNoticeForRequest(
  deps: ActivationNoticeDeps,
  requestId: string,
  opts: { force?: boolean } = {},
): Promise<NotifyOutcome> {
  const row = await deps.loadRequest(requestId);
  const open = row?.status === "pending" || (opts.force === true && row?.status === "approved");
  if (!row || !isActivationNoticePortal(row.portal) || !open) {
    return { status: "skipped", reason: "not_applicable" };
  }
  if (row.notifiedAt && !opts.force) return { status: "skipped", reason: "already_sent" };

  const portal = row.portal;
  const settings = await deps.loadSettings(portal);
  if (!settings.to.trim()) {
    const error = missingRecipientMessage(portal);
    await deps.save(row.id, { error });
    return { status: "no_recipient", error };
  }

  const company = await deps.loadCompany(row);
  const missing = missingImospotFields(company);
  if (missing.length > 0) {
    await deps.save(row.id, { error: `${INCOMPLETE_PREFIX}${missing.join(", ")}` });
    return { status: "incomplete", missing };
  }

  const message = buildActivationNoticeEmail(portal, { ...company, organizationId: row.organizationId }, settings);
  let result: { ok: boolean; error?: string };
  try {
    result = await deps.send(message);
  } catch (e) {
    result = { ok: false, error: e instanceof Error ? e.message : "Trimiterea a eșuat." };
  }
  if (!result.ok) {
    const error = `Trimiterea a eșuat: ${result.error ?? "eroare necunoscută"}`.slice(0, 500);
    await deps.save(row.id, { error });
    await deps.audit(row, { success: false, error, to: settings.to, resend: Boolean(opts.force) });
    return { status: "failed", error };
  }
  const at = (deps.now ?? (() => new Date().toISOString()))();
  await deps.save(row.id, { notifiedAt: at, error: null });
  await deps.audit(row, { success: true, to: settings.to, cc: settings.cc, resend: Boolean(opts.force) });
  return { status: "sent" };
}
