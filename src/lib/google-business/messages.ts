// GB1 — texte și tipuri pentru conexiunea Google a agenției (sigure pentru browser, fără secrete).
export const GOOGLE_BUSINESS_TITLE = "Profilul Google al agenției";
export const GOOGLE_BUSINESS_SUBTITLE = "Postezi proprietățile direct pe Google Search și Maps.";
export const GOOGLE_BUSINESS_CONNECT = "Conectează Google";
export const GOOGLE_BUSINESS_INTRO = "Te conectezi cu contul Google care administrează profilul agenției.";
export const GOOGLE_BUSINESS_INTRO_NOTE = "Habitoo nu postează nimic fără aprobarea ta. Te poți deconecta oricând.";
export const GOOGLE_BUSINESS_CHOOSE = "Alege profilul pe care postezi";
export const GOOGLE_BUSINESS_USE = "Folosește profilul";
export const GOOGLE_BUSINESS_CANCEL = "Renunță";
export const GOOGLE_BUSINESS_CONNECTED = "Conectat";
export const GOOGLE_BUSINESS_CHANGE = "Schimbă profilul";
export const GOOGLE_BUSINESS_DISCONNECT = "Deconectează";
export const GOOGLE_BUSINESS_CONNECTED_NOTE = "Toți agenții pot posta de acum, din fila „Promovare” a fiecărei proprietăți.";
export const GOOGLE_BUSINESS_EXPIRED = "Conexiunea a expirat. Conectează din nou.";
export const GOOGLE_BUSINESS_NO_PROFILES =
  "Contul acesta nu administrează niciun profil Google. Conectează-te cu contul care administrează profilul agenției.";

export type GoogleBusinessErrorCode =
  | "denied" | "no_profiles" | "exchange_failed" | "invalid_state" | "disabled" | "forbidden" | "foreign_profile" | "expired" | "not_connected";

export const GOOGLE_BUSINESS_ERRORS: Record<GoogleBusinessErrorCode, string> = {
  denied: "Nu ai acordat accesul cerut. Conectează din nou și acceptă accesul la profilul agenției.",
  no_profiles: GOOGLE_BUSINESS_NO_PROFILES,
  exchange_failed: "Conectarea la Google nu a reușit. Încearcă din nou.",
  invalid_state: "Linkul de conectare a expirat sau nu este valid. Încearcă din nou.",
  disabled: "Postările pe Google nu sunt disponibile pentru agenția ta.",
  forbidden: "Acces refuzat: doar administratorul agenției gestionează profilul Google.",
  foreign_profile: "Profilul ales nu este administrat de contul Google conectat.",
  expired: GOOGLE_BUSINESS_EXPIRED,
  not_connected: "Agenția nu are un cont Google conectat.",
};

export function googleBusinessErrorText(code: string | null | undefined): string {
  return GOOGLE_BUSINESS_ERRORS[code as GoogleBusinessErrorCode] ?? GOOGLE_BUSINESS_ERRORS.exchange_failed;
}

export type GoogleBusinessStatus = "none" | "pending" | "connected" | "disconnected" | "expired";
export type GoogleBusinessOverview =
  | { available: false }
  | { available: true; status: GoogleBusinessStatus; profile: { name: string; address: string } | null; locationId: string | null };
export type GoogleBusinessProfile = { accountId: string; locationId: string; name: string; address: string };

/** Comutatorul din SuperAdmin: „Postări pe Google”. Lipsa setării înseamnă Oprit. */
export const GOOGLE_POSTS_SETTING_KEY = "google_business_posts";
export const GOOGLE_POSTS_MODES = ["off", "selected", "on"] as const;
export type GooglePostsMode = (typeof GOOGLE_POSTS_MODES)[number];
export const GOOGLE_POSTS_MODE_LABELS: Record<GooglePostsMode, string> = { off: "Oprit", selected: "Doar agențiile alese", on: "Pornit" };
export type GooglePostsSetting = { mode: GooglePostsMode; organizationIds: string[] };

export function parseGooglePostsSetting(value: unknown): GooglePostsSetting {
  const v = (value && typeof value === "object" ? value : {}) as { mode?: unknown; organizationIds?: unknown };
  const mode = GOOGLE_POSTS_MODES.find((m) => m === v.mode) ?? "off";
  const organizationIds = Array.isArray(v.organizationIds) ? [...new Set(v.organizationIds.filter((x): x is string => typeof x === "string" && x.length > 0))] : [];
  return { mode, organizationIds };
}

export function googlePostsAllowed(setting: GooglePostsSetting, organizationId: string | null | undefined): boolean {
  if (!organizationId) return false;
  if (setting.mode === "on") return true;
  return setting.mode === "selected" && setting.organizationIds.includes(organizationId);
}
