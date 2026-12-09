/**
 * Cererea de cheie API către Imospot, trimisă după aprobarea activării.
 * Reguli pure (fără rețea), folosite de server și de teste.
 */
import { z } from "zod";
import { properstarEntityId } from "./properstar/mapper";

export const IMOSPOT_PORTAL_ID = "imospot";
export const IMOSPOT_SETTINGS_KEY = "imospot_key_request";
/** Logo-ul Habitoo, același fișier public folosit și în celelalte documente generate. */
export const HABITOO_LOGO_URL = "https://crm.habitoo.ro/assets/habitoo-logo.png";

export const imospotSettingsSchema = z.object({
  to: z.string().trim().email("Destinatar invalid.").max(255),
  from: z.string().trim().email("Expeditor invalid.").max(255),
  cc: z.string().trim().email("Adresa de copie invalidă.").max(255),
});
export type ImospotSettings = z.infer<typeof imospotSettingsSchema>;

export const IMOSPOT_DEFAULT_SETTINGS: ImospotSettings = {
  to: "info@imospot.ro",
  from: "contact@habitoo.ro",
  cc: "contact@habitoo.ro",
};

/**
 * Portalurile la care cheia API o emite portalul după cererea Habitoo
 * (activare prin aprobare automată + email). Același flux, text pe portal.
 */
export type KeyRequestPortalId = "imospot" | "vdi" | "mvaimobiliare" | "vrexa";
type KeyRequestPortalConfig = {
  label: string;
  settingsKey: string;
  defaults: ImospotSettings;
  intro: string;
  outro: string[];
};
const KEY_SEND_LINE =
  "Vă rugăm să trimiteți cheia pe email atât agenției (administratorului de mai sus), cât și integratorului Habitoo (contact@habitoo.ro).";
const THANKS = "Mulțumim,\nEchipa Habitoo CRM";
export const KEY_REQUEST_PORTALS: Record<KeyRequestPortalId, KeyRequestPortalConfig> = {
  imospot: {
    label: "Imospot",
    settingsKey: IMOSPOT_SETTINGS_KEY,
    defaults: IMOSPOT_DEFAULT_SETTINGS,
    intro:
      "Bună ziua,\n\nVă rugăm să creați contul Imospot și să emiteți cheia API pentru agenția de mai jos, partener Habitoo CRM:",
    outro: [
      KEY_SEND_LINE,
      "Dacă agenția are deja anunțuri publicate manual pe Imospot, vă va comunica separat perechile „anunț Imospot (link sau cod) → cod Habitoo”.",
      THANKS,
    ],
  },
  vdi: {
    label: "VDI.ro",
    settingsKey: "vdi_key_request",
    defaults: { to: "suport@vdi.ro", from: "contact@habitoo.ro", cc: "contact@habitoo.ro" },
    intro:
      "Bună ziua,\n\nVă rugăm să creați contul VDI.ro și să emiteți cheia API VDI.ro pentru agenția de mai jos, partener Habitoo CRM:",
    outro: [KEY_SEND_LINE, THANKS],
  },
  mvaimobiliare: {
    label: "mvaimobiliare.ro",
    settingsKey: "mvaimobiliare_key_request",
    defaults: { to: "contact@mvaimobiliare.ro", from: "contact@habitoo.ro", cc: "contact@habitoo.ro" },
    intro: "Bună ziua,\n\nVă rugăm să emiteți cheia API mvaimobiliare.ro pentru agenția de mai jos, partener Habitoo CRM:",
    outro: [KEY_SEND_LINE, THANKS],
  },
  vrexa: {
    label: "Vrexa.ro",
    settingsKey: "vrexa_key_request",
    defaults: { to: "roland.andrei@gmail.com", from: "contact@habitoo.ro", cc: "contact@habitoo.ro" },
    intro:
      "Bună ziua,\n\nVă rugăm să creați contul Vrexa.ro și să emiteți cheia API Vrexa pentru agenția de mai jos, partener Habitoo CRM:",
    outro: [KEY_SEND_LINE, THANKS],
  },
};
export const KEY_REQUEST_PORTAL_IDS = Object.keys(KEY_REQUEST_PORTALS) as KeyRequestPortalId[];

export function isKeyRequestPortal(id: string | null | undefined): id is KeyRequestPortalId {
  return !!id && Object.prototype.hasOwnProperty.call(KEY_REQUEST_PORTALS, id);
}

export function keyRequestLabel(id: string): string {
  return isKeyRequestPortal(id) ? KEY_REQUEST_PORTALS[id].label : id;
}

export function resolveKeyRequestSettings(portal: KeyRequestPortalId, raw: unknown): ImospotSettings {
  const parsed = imospotSettingsSchema.partial().safeParse(raw ?? {});
  return { ...KEY_REQUEST_PORTALS[portal].defaults, ...(parsed.success ? parsed.data : {}) };
}

export function resolveImospotSettings(raw: unknown): ImospotSettings {
  return resolveKeyRequestSettings("imospot", raw);
}

export type ImospotCompanyData = {
  organizationId?: string;
  agencyName: string | null;
  legalName: string | null;
  cui: string | null;
  tradeRegistryNumber: string | null;
  adminName: string | null;
  adminEmail: string | null;
  adminPhone: string | null;
  city: string | null;
};

const REQUIRED: { key: keyof ImospotCompanyData; label: string }[] = [
  { key: "legalName", label: "Denumire legală" },
  { key: "cui", label: "CUI" },
  { key: "tradeRegistryNumber", label: "Nr. Registrul Comerțului" },
  { key: "adminEmail", label: "Email administrator" },
  { key: "adminPhone", label: "Telefon administrator" },
];

/** Etichetele câmpurilor obligatorii lipsă, în ordine fixă. */
export function missingImospotFields(d: ImospotCompanyData): string[] {
  return REQUIRED.filter(({ key }) => !String(d[key] ?? "").trim()).map((r) => r.label);
}

export const INCOMPLETE_PREFIX = "Date firmă incomplete: ";

/** Rândurile cu datele firmei, comune tuturor cererilor trimise portalurilor. */
export function companyRequestRows(d: ImospotCompanyData): [string, string][] {
  return [
    ["Denumirea agenției", d.agencyName ?? "—"],
    ["Denumirea legală", d.legalName ?? "—"],
    ["CUI", d.cui ?? "—"],
    ["Nr. înregistrare (Registrul Comerțului)", d.tradeRegistryNumber ?? "—"],
    ["Persoana care administrează contul", d.adminName ?? "—"],
    ["Email administrator", d.adminEmail ?? "—"],
    ["Telefon", d.adminPhone ?? "—"],
    ["Oraș", d.city ?? "—"],
  ];
}

/** Forma comună a emailului (text + HTML cu logo) pentru cererile către portaluri. */
export function renderCompanyRequestEmail(input: {
  subject: string;
  intro: string;
  outro: string[];
  rows: [string, string][];
  settings: { to: string; from: string; cc: string };
  replyTo: string | null;
}) {
  const { subject, intro, outro, rows, settings: s } = input;
  const text = `${intro}\n\n${rows.map(([k, v]) => `- ${k}: ${v}`).join("\n")}\n\n${outro.join("\n\n")}\n`;
  const esc = (v: string) =>
    v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const logo = `<p style="margin:0 0 16px"><img src="${HABITOO_LOGO_URL}" alt="Habitoo CRM" width="140" style="display:block;width:140px;height:auto" /></p>`;
  const html = `${logo}<p>${esc(intro).replace(/\n/g, "<br>")}</p><ul>${rows
    .map(([k, v]) => `<li><strong>${esc(k)}:</strong> ${esc(v)}</li>`)
    .join("")}</ul>${outro.map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("")}`;

  return { from: `Habitoo CRM <${s.from}>`, to: s.to, cc: s.cc, replyTo: input.replyTo, subject, text, html };
}

export function buildKeyRequestEmail(portal: KeyRequestPortalId, d: ImospotCompanyData, s: ImospotSettings) {
  const cfg = KEY_REQUEST_PORTALS[portal];
  const subject = `Solicitare cheie API ${cfg.label} — ${d.legalName} (CUI ${d.cui})`;
  const rows = companyRequestRows(d);
  if (portal === "mvaimobiliare") rows.push(["ID agenție Habitoo", d.organizationId ? properstarEntityId("hb", d.organizationId) : "—"]);
  return renderCompanyRequestEmail({ subject, intro: cfg.intro, outro: cfg.outro, rows, settings: s, replyTo: d.adminEmail });
}

export function buildImospotEmail(d: ImospotCompanyData, s: ImospotSettings) {
  return buildKeyRequestEmail("imospot", d, s);
}

export type ImospotEmail = ReturnType<typeof buildKeyRequestEmail>;

export type NotifyRequestRow = {
  id: string;
  organizationId: string;
  portal: string;
  status: string;
  notifyRequired: boolean;
  notifiedAt: string | null;
};

export type NotifyDeps = {
  loadRequest: (id: string) => Promise<NotifyRequestRow | null>;
  loadCompany: (row: NotifyRequestRow) => Promise<ImospotCompanyData>;
  loadSettings: (portal: KeyRequestPortalId) => Promise<ImospotSettings>;
  send: (email: ImospotEmail) => Promise<{ ok: boolean; error?: string }>;
  save: (id: string, patch: { notifiedAt?: string; error: string | null }) => Promise<void>;
  audit: (row: NotifyRequestRow, values: Record<string, unknown>) => Promise<void>;
  now?: () => string;
};

export type NotifyOutcome =
  | { status: "sent" }
  | { status: "skipped"; reason: "not_applicable" | "already_sent" }
  | { status: "incomplete"; missing: string[] }
  | { status: "no_recipient"; error: string }
  | { status: "failed"; error: string };

/**
 * Trimite cererea o singură dată. `force` (retrimitere deliberată) ignoră doar
 * „deja trimis”; datele incomplete blochează mereu.
 */
export async function notifyKeyRequestForRequest(
  deps: NotifyDeps,
  requestId: string,
  opts: { force?: boolean } = {},
): Promise<NotifyOutcome> {
  const row = await deps.loadRequest(requestId);
  if (!row || !isKeyRequestPortal(row.portal) || row.status !== "approved") {
    return { status: "skipped", reason: "not_applicable" };
  }
  if (row.notifiedAt && !opts.force) return { status: "skipped", reason: "already_sent" };

  const company = await deps.loadCompany(row);
  const missing = missingImospotFields(company);
  if (missing.length > 0) {
    await deps.save(row.id, { error: `${INCOMPLETE_PREFIX}${missing.join(", ")}` });
    return { status: "incomplete", missing };
  }

  const portal = row.portal;
  const settings = await deps.loadSettings(portal);
  const email = buildKeyRequestEmail(portal, { ...company, organizationId: row.organizationId }, settings);
  let result: { ok: boolean; error?: string };
  try {
    result = await deps.send(email);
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

/** Alias istoric: același flux servește toate portalurile din `KEY_REQUEST_PORTALS`. */
export const notifyImospotForRequest = notifyKeyRequestForRequest;
