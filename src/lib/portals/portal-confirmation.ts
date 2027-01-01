/**
 * PI2 — activarea „cu confirmarea portalului”, pentru portalurile adăugate din SuperAdmin.
 * Agenția își face contul la portal, portalul îi verifică firma și confirmă către Habitoo, iar SuperAdmin aprobă cererea.
 * Modul pur: setările portalului, starea panoului și textele lui. Nu se leagă de niciun nume de portal.
 */
import { z } from "zod";
import { countPhrase } from "@/lib/ro-numbers";

export const PORTAL_ACTIVATION_MODES = ["approval", "portal_confirmation"] as const;
export type DynamicActivationMode = (typeof PORTAL_ACTIVATION_MODES)[number];

const rule = z.string().trim().max(400);
/** IM1: câți pași de activare și câte rânduri „Bine de știut” poate avea un portal. */
export const ACTIVATION_STEPS_MAX = 6;
export const ACTIVATION_NOTES_MAX = 4;
export const ACTIVATION_STEPS_TOO_MANY = `Scrie cel mult ${ACTIVATION_STEPS_MAX} pași de activare, unul pe rând.`;
export const ACTIVATION_NOTES_TOO_MANY = `Scrie cel mult ${ACTIVATION_NOTES_MAX} rânduri la „Bine de știut”, unul pe rând.`;
export const PANEL_STEP_OUT_OF_RANGE = "Pasul arătat în panoul agenției trebuie să fie unul dintre pașii scriși.";
/** Textul dintr-o casetă cu un rând pe linie: fără spații la capete și fără rânduri goale. */
export const cleanLines = (lines: readonly string[]): string[] => lines.map((line) => line.trim()).filter(Boolean);
const line = z.string().trim().min(1).max(400);
/** Forma salvată în `dynamic_feed_portals.activation_config`. */
export const portalConfirmationSettingsSchema = z.object({
  account_url: z.string().trim().url("Linkul de creare a contului nu este valid.").max(500)
    .refine((v) => { try { return new URL(v).protocol === "https:"; } catch { return false; } }, "Linkul de creare a contului trebuie să fie HTTPS."),
  rule_cost: rule, rule_limit: rule, rule_photos: rule, rule_bucharest: rule,
  listing_limit: z.number().int().min(1).max(100_000).nullable(),
  sector_required: z.boolean(),
  /** IM1: pașii de pe pagina publică („Cum activezi”), în ordine; gol = textul generat. */
  activation_steps: z.array(line).max(ACTIVATION_STEPS_MAX, ACTIVATION_STEPS_TOO_MANY).default([]),
  /** IM1: rânduri adăugate la „Bine de știut”. */
  activation_notes: z.array(line).max(ACTIVATION_NOTES_MAX, ACTIVATION_NOTES_TOO_MANY).default([]),
  /** IM1: al câtelea pas apare și în panoul agenției (de la 1); `null` = niciunul. */
  panel_step: z.number().int().min(1).max(ACTIVATION_STEPS_MAX).nullable().default(null),
}).refine((v) => v.panel_step === null || v.panel_step <= v.activation_steps.length, PANEL_STEP_OUT_OF_RANGE);
export type PortalConfirmationSettings = z.infer<typeof portalConfirmationSettingsSchema>;
export const EMPTY_CONFIRMATION_SETTINGS: PortalConfirmationSettings = {
  account_url: "", rule_cost: "", rule_limit: "", rule_photos: "", rule_bucharest: "", listing_limit: null, sector_required: false,
  activation_steps: [], activation_notes: [], panel_step: null,
};

/** Valorile salvate sunt JSON liber: orice câmp greșit se citește ca gol. */
export function readConfirmationSettings(raw: unknown): PortalConfirmationSettings {
  const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const text = (key: string) => (typeof v[key] === "string" ? (v[key] as string).trim().slice(0, 500) : "");
  const limit = v["listing_limit"];
  const lines = (key: string, max: number) =>
    (Array.isArray(v[key]) ? cleanLines((v[key] as unknown[]).filter((item): item is string => typeof item === "string")) : []).map((item) => item.slice(0, 400)).slice(0, max);
  const steps = lines("activation_steps", ACTIVATION_STEPS_MAX);
  const panelStep = v["panel_step"];
  return {
    activation_steps: steps, activation_notes: lines("activation_notes", ACTIVATION_NOTES_MAX),
    panel_step: typeof panelStep === "number" && Number.isInteger(panelStep) && panelStep >= 1 && panelStep <= steps.length ? panelStep : null,
    account_url: text("account_url"), rule_cost: text("rule_cost"), rule_limit: text("rule_limit"), rule_photos: text("rule_photos"), rule_bucharest: text("rule_bucharest"),
    listing_limit: typeof limit === "number" && Number.isInteger(limit) && limit >= 1 ? limit : null,
    sector_required: v["sector_required"] === true,
  };
}

/** Ce vede interfața: regulile cu text, în ordinea din model, și linkul numai dacă este HTTPS. */
export type PortalConfirmationConfig = {
  accountUrl: string | null;
  rules: { label: string; text: string }[];
  listingLimit: number | null;
  sectorRequired: boolean;
  /** IM1: pașii de activare ai paginii publice; gol = textul generat. */
  steps: string[];
  /** IM1: rânduri în plus la „Bine de știut”. */
  notes: string[];
  /** IM1: pasul arătat și în panoul agenției. */
  panelStep: string | null;
};
export function confirmationConfig(raw: unknown): PortalConfirmationConfig {
  const s = readConfirmationSettings(raw);
  return {
    accountUrl: /^https:\/\//.test(s.account_url) ? s.account_url : null,
    rules: ([["Cost", s.rule_cost], ["Limită", s.rule_limit], ["Poze", s.rule_photos], ["București", s.rule_bucharest]] as const)
      .filter(([, text]) => text).map(([label, text]) => ({ label, text })),
    listingLimit: s.listing_limit,
    sectorRequired: s.sector_required,
    steps: s.activation_steps,
    notes: s.activation_notes,
    panelStep: s.panel_step ? s.activation_steps[s.panel_step - 1] ?? null : null,
  };
}

export type PortalConfirmationState = "inactive" | "pending" | "active" | "rejected";
export const CONFIRMATION_STATE_LABEL: Record<PortalConfirmationState, string> = {
  inactive: "Neactivat", pending: "În așteptare", active: "Activ", rejected: "Refuzat",
};
/** Starea panoului: activ numai cu portalul activat; altfel după ultima cerere care nu a fost anulată. */
export function confirmationState(activated: boolean, latestRequest: { status: string } | null | undefined): PortalConfirmationState {
  if (activated) return "active";
  if (latestRequest?.status === "pending") return "pending";
  if (latestRequest?.status === "rejected") return "rejected";
  return "inactive";
}

/** Textul acceptat de agenție; se salvează întocmai pe cerere. */
export const confirmationConsentText = (name: string) =>
  `Am cont de agenție pe ${name}, am cerut verificarea firmei și sunt de acord ca Habitoo să trimită acolo anunțurile pe care le aleg.`;

export const CONFIRMATION_CONSENT_REQUIRED = "Bifează acordul înainte să ceri activarea.";
export const CONFIRMATION_CUI_REQUIRED = "Completează CUI-ul firmei în Setări → Agenție, apoi cere activarea.";
export const CONFIRMATION_NEEDS_APPROVAL = "Acest portal se activează numai după ce portalul confirmă contul și echipa Habitoo aprobă cererea.";
export const CONFIRMATION_NO_REQUEST = "Portalul se activează numai prin aprobarea cererii trimise de agenție.";
export const CONFIRMATION_REASON_REQUIRED = "Scrie motivul respingerii. Agenția îl vede în panoul portalului.";
export const CONFIRMATION_NOTHING_TO_CANCEL = "Nu există o cerere în așteptare.";
/** Explicația de pe bifa unui anunț din București fără sector. */
export const SECTOR_REQUIRED_MESSAGE = "Completează sectorul.";

export function missingSectorText(count: number): string {
  return count === 1
    ? "1 anunț din București nu are sectorul completat și nu poate fi publicat."
    : `${countPhrase(count, "anunț", "anunțuri")} din București nu au sectorul completat și nu pot fi publicate.`;
}

/** „1 ianuarie 2027, 15:20”, ora României. */
export function confirmationMoment(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("ro-RO", {
    timeZone: "Europe/Bucharest", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("day")} ${part("month")} ${part("year")}, ${part("hour")}:${part("minute")}`;
}

/** Notificările pentru administratorii agenției, la aprobare și la respingere. */
export function confirmationNotice(name: string, outcome: "approved" | "rejected", reason: string | null): { type: string; title: string; body: string } {
  return outcome === "approved"
    ? { type: "portal_activation_approved", title: `${name} este activ`, body: `Contul a fost confirmat. Alege anunțurile pe care le publici pe ${name}.` }
    : { type: "portal_activation_rejected", title: `${name} nu a confirmat contul`, body: `Motivul primit: ${(reason ?? "").trim()}` };
}

export type PortalConfirmationPanelData = {
  portalId: string;
  name: string;
  state: PortalConfirmationState;
  accountUrl: string | null;
  rules: { label: string; text: string }[];
  consentText: string;
  /** CUI-ul agenției, cum se tipărește; `null` când lipsește. */
  cui: string | null;
  /** „1 ianuarie 2027, 15:20”, pentru cererea în așteptare. */
  requestedAt: string | null;
  rejectionReason: string | null;
  listingLimit: number | null;
  /** IM1: pasul făcut în contul portalului, din setările lui; `null` când portalul nu are unul. */
  portalStep: string | null;
};

export type PortalConfirmationStats = {
  published: number;
  limit: number | null;
  missingSector: { count: number; items: { id: string; label: string }[] };
};
