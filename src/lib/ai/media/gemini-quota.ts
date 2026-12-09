/**
 * Motivul unui refuz 429 de la Gemini la generarea de imagini.
 * Din corpul erorii se păstrează doar starea și datele cotei (metrică, identificator,
 * limită, model); mesajul furnizorului, instrucțiunea și imaginea nu se păstrează.
 */
export const GEMINI_QUOTA_UNAVAILABLE_CODE = "gemini_quota_unavailable";
export const GEMINI_QUOTA_UNAVAILABLE_MESSAGE = "Generarea de imagini nu este disponibilă momentan. Contactează administratorul platformei.";

export type GeminiQuotaDetails = {
  gemini_status?: string;
  quota_metric?: string;
  quota_id?: string;
  quota_limit?: number;
  quota_model?: string;
};

/** Doar identificatori scurți: orice altceva (propoziții, linkuri cu parametri) este respins. */
function identifier(value: unknown): string | undefined {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/.test(value) ? value : undefined;
}
function limit(value: unknown): number | undefined {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  return /^\d{1,15}$/.test(text) ? Number(text) : undefined;
}

/** Citește câmpurile permise din corpul unui 429; un corp necunoscut dă un obiect gol. */
export function parseGeminiQuotaError(body: unknown): GeminiQuotaDetails {
  const error = (body as { error?: { status?: unknown; message?: unknown; details?: unknown } } | null)?.error;
  if (!error || typeof error !== "object") return {};
  const out: GeminiQuotaDetails = {};
  const status = identifier(error.status);
  if (status) out.gemini_status = status;
  const details = Array.isArray(error.details) ? error.details : [];
  const violations = details.flatMap((detail) => {
    const list = (detail as { violations?: unknown } | null)?.violations;
    return Array.isArray(list) ? list : [];
  }) as { quotaMetric?: unknown; quotaId?: unknown; quotaValue?: unknown; quotaDimensions?: { model?: unknown } | null }[];
  // Prima încălcare cu limita 0 sau de plan gratuit este cea care explică refuzul; altfel prima din listă.
  const violation = violations.find((v) => limit(v?.quotaValue) === 0 || isFreeTier(identifier(v?.quotaId), identifier(v?.quotaMetric))) ?? violations[0];
  if (violation) {
    const metric = identifier(violation.quotaMetric);
    const id = identifier(violation.quotaId);
    const model = identifier(violation.quotaDimensions?.model);
    const value = limit(violation.quotaValue);
    if (metric) out.quota_metric = metric;
    if (id) out.quota_id = id;
    if (model) out.quota_model = model;
    if (value !== undefined) out.quota_limit = value;
    // Unele răspunsuri dau limita doar în textul mesajului; din el se extrage numai numărul.
    if (out.quota_limit === undefined && typeof error.message === "string") {
      const fromText = error.message.match(/\blimit:\s*(\d{1,15})\b/);
      if (fromText) out.quota_limit = Number(fromText[1]);
    }
  }
  return out;
}

function isFreeTier(id: string | undefined, metric: string | undefined): boolean {
  return /free.?tier/i.test(id ?? "") || /free.?tier/i.test(metric ?? "");
}

/** Cota lipsește (limita 0) sau este una de plan gratuit: reîncercarea nu ajută. */
export function geminiQuotaUnavailable(details: GeminiQuotaDetails): boolean {
  return details.quota_limit === 0 || isFreeTier(details.quota_id, details.quota_metric);
}

export type GeminiQuotaRefusal = { at: string; metric: string | null; limit: number | null };
