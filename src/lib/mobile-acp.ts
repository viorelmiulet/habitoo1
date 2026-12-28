// Formele ACP pentru aplicația de telefon. Modul pur: fiecare rând, etichetă și sumă este scrisă aici, din valorile
// calculate de motorul site-ului, cu textele paginilor `/app/acp`; telefonul doar le afișează și nu calculează nimic.
import type { AcpAnalysisView, AcpComparableView } from "@/lib/acp/analyses.functions";
import type { AcpReportListItem } from "@/lib/acp/reports.functions";
import { ACP_SCORE_LABELS, ACP_SCORE_WEIGHTS, ACP_THRESHOLDS, ACP_TIER_LABELS } from "@/lib/acp/config";
import type { AcpSubject } from "@/lib/acp/scoring";
import { acpEngineVersionLabel, buildAcpComparableTimeAdjustmentView } from "@/lib/acp/time-adjustment-view";
import type { AcpVersionListItem } from "@/lib/acp/versioning";
import { acpWorkflowStatus } from "@/lib/acp/workflow";
import { formatMoney } from "@/lib/format";

export const MOBILE_ACP_PAGE = 30;
export const MOBILE_ACP_PROPERTIES = 30;
/** Fereastra în care o a doua cerere de „Verificare AI” primește rezultatul primei, fără alt consum. */
export const MOBILE_ACP_REVIEW_REUSE_SECONDS = 120;
export const MOBILE_ACP_REVIEW_LOCK_SECONDS = 30;

export const MOBILE_ACP_GONE = "Analiza nu a fost găsită. Este posibil să fi fost ștearsă sau să aparțină altei agenții.";
export const MOBILE_ACP_FAILED = "Operațiunea nu a putut fi finalizată. Încearcă din nou.";
export const MOBILE_ACP_CREATED = "Analiză finalizată";
export const MOBILE_ACP_RERUN = "Analiză recalculată";
export const MOBILE_ACP_OVERRIDE = "Comparabil actualizat";
export const MOBILE_ACP_REPORT_DONE = "Raport generat";
export const MOBILE_ACP_REPORT_FAILED = "Raportul nu a putut fi generat.";
export const MOBILE_ACP_REPORT_NO_FILE = "Fișierul raportului nu este disponibil.";
export const MOBILE_ACP_REVIEW_BUSY = "Verificarea AI este deja în curs. Așteaptă câteva secunde și reîncarcă analiza.";
export const MOBILE_ACP_INSUFFICIENT =
  "Nu există suficiente comparabile pentru o estimare. Adaugă proprietăți similare sau configurează surse de piață, apoi recalculează.";
export const MOBILE_ACP_FORM_NOTE =
  "Motorul rulează imediat: selectează comparabilele, aplică ajustările și calculează statisticile, determinist și fără AI.";
export const MOBILE_ACP_WEB_NOTE = "Interpretarea AI, compararea a două versiuni și aplicarea prețului recomandat se fac pe site.";

/** Sursele din „Analiză nouă”, cu numele și explicațiile de pe site. */
export const MOBILE_ACP_SOURCES = [
  { key: "own_properties", name: "Proprietățile mele", description: "Portofoliul agenției tale, inclusiv istoricul de prețuri." },
  { key: "collaboration", name: "Colaborare", description: "Ofertele deschise colaborării de către agențiile partenere." },
  { key: "portal", name: "Portaluri", description: "Oferte de piață — particulari și agenții." },
] as const;

const STATUS: Record<string, { label: string; tone: "success" | "neutral" | "warning" }> = {
  draft: { label: "Ciornă", tone: "neutral" },
  running: { label: "În calcul", tone: "warning" },
  completed: { label: "Finalizată", tone: "success" },
  archived: { label: "Arhivată", tone: "neutral" },
};

const dayFormat = new Intl.DateTimeFormat("ro-RO", { dateStyle: "short", timeZone: "Europe/Bucharest" });
const momentFormat = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Bucharest" });
/** Data și ora României, ca agentul să vadă același moment oriunde rulează serverul. */
export const acpMoment = (value: string | null | undefined): string => (value && !Number.isNaN(Date.parse(value)) ? momentFormat.format(new Date(value)) : "—");
const acpDay = (value: string): string => (Number.isNaN(Date.parse(value)) ? "—" : dayFormat.format(new Date(value)));

export const ACP_LIST_COLUMNS = "id,title,status,comparables_count,estimated_value,created_at,median_price_per_sqm" as const;
export type AcpListRow = { id: string; title: string; status: string; comparables_count: number | null; estimated_value: number | null; created_at: string; median_price_per_sqm: number | null };

/** Rândul din „Analize salvate”, cu aceleași cuvinte ca pe site. */
export function toMobileAcpSummary(row: AcpListRow) {
  return {
    id: row.id,
    title: row.title,
    statusLabel: STATUS[row.status]?.label ?? row.status,
    tone: row.status === "completed" ? "success" : "neutral",
    line: `${acpDay(row.created_at)} · ${row.comparables_count ?? 0} comparabile${row.median_price_per_sqm ? ` · median ${formatMoney(row.median_price_per_sqm, "EUR")}/mp` : ""}`,
    value: row.estimated_value ? formatMoney(row.estimated_value, "EUR") : null,
  };
}

/** Cele opt rânduri pe care „Analiză nouă” le arată despre proprietatea aleasă. */
export function acpSubjectRows(subject: AcpSubject): { label: string; value: string }[] {
  return [
    ["Camere", subject.rooms ?? "—"],
    ["Suprafață utilă", subject.usableArea ? `${subject.usableArea} mp` : "—"],
    ["Etaj", subject.floor ?? "—"],
    ["Zonă", subject.neighborhood || subject.city || "—"],
    ["An construcție", subject.constructionYear ?? "—"],
    ["Stare", subject.condition || "—"],
    ["Preț", formatMoney(subject.price, subject.currency)],
    ["Preț / mp", subject.pricePerSqm ? formatMoney(subject.pricePerSqm, subject.currency) : "—"],
  ].map(([label, value]) => ({ label: String(label), value: String(value) }));
}

export function acpPropertyLabel(row: { title: string; reference: string | null }): string {
  return `${row.reference ? `${row.reference} · ` : ""}${row.title}`;
}

function tierTone(tier: string): string {
  return tier === "direct" ? "success" : tier === "secondary" ? "info" : "neutral";
}

const signed = (amount: number, currency: string) => `${amount >= 0 ? "+" : ""}${formatMoney(amount, currency)}`;

function toMobileComparable(c: AcpComparableView, view: AcpAnalysisView, currency: string, reviewed: boolean) {
  const s = c.subject;
  const money = (value: number | null | undefined) => formatMoney(value, s.currency ?? currency);
  const review = reviewed ? (view.aiReview?.items[c.key] ?? null) : null;
  const time = buildAcpComparableTimeAdjustmentView({ engineVersion: view.engineVersion, timeAdjustment: c.timeAdjustment });
  const badges = [{ label: ACP_TIER_LABELS[c.tier] ?? c.tier, tone: tierTone(c.tier) }];
  if (c.isOutlier) badges.push({ label: "Atipic", tone: "warning" });
  if (review?.verdict === "suspect") badges.push({ label: "Suspect (AI)", tone: "warning" });
  if (review?.verdict === "ok") badges.push({ label: "OK (AI)", tone: "success" });
  if (c.manualOverride) badges.push({ label: c.manualOverride === "include" ? "Inclus manual" : "Exclus manual", tone: "info" });
  const actions: { override: "include" | "exclude" | "auto"; label: string }[] = [c.isSelected ? { override: "exclude", label: "Exclude" } : { override: "include", label: "Include" }];
  if (c.manualOverride) actions.push({ override: "auto", label: "Revino la automat" });
  return {
    key: c.key,
    title: c.title,
    imageUrl: c.imageUrl,
    url: c.url && /^https:\/\//.test(c.url) ? c.url : null,
    badges,
    source: `${c.sourceName}${c.locationLabel ? ` · ${c.locationLabel}` : ""}`,
    facts:
      [s.rooms ? `${s.rooms} camere` : null, s.usableArea ? `${s.usableArea} mp` : null, s.floor !== null && s.floor !== undefined ? `etaj ${s.floor}` : null, s.constructionYear ? `${s.constructionYear}` : null, s.condition || null]
        .filter(Boolean)
        .join(" · ") || "Date parțiale",
    reason: c.selectionReason,
    review: review?.verdict === "suspect" && review.reason ? `Verificare AI: ${review.reason}` : null,
    time: time
      ? time.applied
        ? `Ajustare în timp: ${money(time.originalPrice)} din ${time.comparableQuarter} × ${time.ratio} = ${money(time.adjustedPrice)} la ${time.usedQuarter} (indice național).`
        : time.reason
      : null,
    price: money(c.adjustedPrice ?? s.price),
    listed: `preț listat ${money(s.price)}`,
    perSqm: c.adjustedPricePerSqm ? `${money(c.adjustedPricePerSqm)}/mp ajustat` : null,
    score: c.similarityScore,
    selected: c.isSelected,
    suspect: review?.verdict === "suspect" && c.isSelected,
    actions,
    scores: Object.entries(ACP_SCORE_WEIGHTS).map(([key, weight]) => ({
      label: `${ACP_SCORE_LABELS[key as keyof typeof ACP_SCORE_LABELS]} (${weight}%)`,
      value: c.components[key] === undefined ? "—" : String(c.components[key]),
    })),
    adjustments: c.adjustments.map((a) => ({ label: a.label, basis: a.basis, amount: signed(a.amount, s.currency ?? currency), positive: a.amount >= 0 })),
    adjustmentsEmpty: c.adjustments.length === 0 ? "Nicio ajustare: caracteristicile sunt echivalente sau datele lipsesc." : null,
    adjustmentsTotal:
      c.adjustmentAmount !== null ? `Total ajustări: ${signed(c.adjustmentAmount, s.currency ?? currency)}${c.adjustmentPercent !== null ? ` (${c.adjustmentPercent}%)` : ""}` : null,
  };
}

/** Graficul „Distribuția prețurilor ajustate”: lățimea barei vine gata calculată, ca pe site. */
function acpChart(view: AcpAnalysisView, currency: string) {
  const used = view.comparables.filter((c) => c.isSelected && c.adjustedPricePerSqm);
  if (used.length === 0) return { rows: [], note: null };
  const max = Math.max(...used.map((c) => c.adjustedPricePerSqm ?? 0), view.target.pricePerSqm ?? 0);
  const median = view.statistics?.medianPricePerSqm ?? null;
  return {
    rows: used.map((c) => ({ key: c.key, title: c.title, value: formatMoney(c.adjustedPricePerSqm, currency), share: Math.round(Math.max(4, ((c.adjustedPricePerSqm ?? 0) / max) * 100)) })),
    note: median
      ? `Mediana comparabilelor: ${formatMoney(median, currency)}/mp${view.target.pricePerSqm ? ` · prețul actual al proprietății: ${formatMoney(view.target.pricePerSqm, currency)}/mp` : ""}`
      : null,
  };
}

export interface AcpReviewOffer {
  /** Funcția „acp_ai” este pornită pentru agenție. */
  enabled: boolean;
  /** Creditele pe care le consumă o verificare, după tabelul de costuri al site-ului. */
  cost: number;
}

export function acpReviewNote(cost: number): string {
  return `Verificarea AI consumă ${cost} ${cost === 1 ? "credit AI" : "credite AI"}. Nimic nu se exclude automat — tu decizi.`;
}

/** Fișa unei analize: aceleași valori, rânduri și propoziții ca pagina `/app/acp/$id`. */
export function toMobileAcp(view: AcpAnalysisView, offer: AcpReviewOffer) {
  const currency = view.target.subject.currency ?? "EUR";
  const s = view.target.subject;
  const status = STATUS[view.status] ?? { label: view.status, tone: "neutral" as const };
  const selectedCount = view.comparables.filter((c) => c.isSelected).length;
  const badges = [
    { label: `${selectedCount} comparabile folosite`, tone: "neutral" },
    { label: acpEngineVersionLabel(view.engineVersion), tone: "neutral" },
  ];
  if (view.confidence) badges.push({ label: `Încredere ${view.confidence.score}/100`, tone: view.confidence.score >= 60 ? "success" : "warning" });
  const workflow = acpWorkflowStatus({ status: view.status, errorMessage: view.errorMessage, comparablesUsed: selectedCount, estimatedValue: view.estimate?.estimatedValue ?? null });
  const reviewed = offer.enabled && Boolean(view.aiReview);
  const suspects = view.aiReview ? Object.values(view.aiReview.items).filter((i) => i.verdict === "suspect").length : 0;
  return {
    id: view.id,
    title: view.title,
    eyebrow: `ACP · versiunea ${view.version}`,
    statusLabel: status.label,
    tone: status.tone,
    description: view.lastRunAt ? `Ultima rulare: ${acpMoment(view.lastRunAt)}. Toate scorurile sunt deterministe și reproductibile.` : "Analiza nu a fost încă rulată.",
    badges,
    error: view.errorMessage,
    notice: workflow === "insufficient_data" ? MOBILE_ACP_INSUFFICIENT : null,
    warning: view.sanityCheck
      ? {
          title: `Estimarea diferă cu ${view.sanityCheck.deviationPercent > 0 ? "+" : ""}${view.sanityCheck.deviationPercent}% față de prețul de listare (${formatMoney(view.sanityCheck.listingPrice, currency)}). Verifică comparabilele.`,
          causes: view.sanityCheck.causes,
        }
      : null,
    result: [
      {
        label: "Valoare estimată · Calcul ACP",
        value: formatMoney(view.estimate?.estimatedValue, currency),
        hint: view.estimate?.estimatedMin && view.estimate?.estimatedMax ? `interval ${formatMoney(view.estimate.estimatedMin, currency)} – ${formatMoney(view.estimate.estimatedMax, currency)}` : "interval indisponibil",
        strong: true,
      },
      { label: "Preț recomandat · Calcul ACP", value: formatMoney(view.estimate?.recommendedListingPrice, currency), hint: "include marja de negociere", strong: false },
      {
        label: "Median preț / mp · Calcul ACP",
        value: view.statistics?.medianPricePerSqm ? `${formatMoney(view.statistics.medianPricePerSqm, currency)}/mp` : "—",
        hint: view.statistics?.averagePricePerSqm ? `medie ${formatMoney(view.statistics.averagePricePerSqm, currency)}/mp` : null,
        strong: false,
      },
      {
        label: "Încredere",
        value: view.confidence ? `${view.confidence.score}/100` : "—",
        hint: view.confidence ? `cantitate ${view.confidence.quantity} · calitate ${view.confidence.quality} · dispersie ${view.confidence.dispersion}` : null,
        strong: false,
      },
    ],
    target: {
      propertyId: view.propertyId,
      title: view.target.title,
      location: view.target.locationLabel,
      snapshot: view.target.capturedAt ? `Snapshot din ${acpMoment(view.target.capturedAt)}.` : null,
      rows: [
        ["Camere", s.rooms ?? "—"],
        ["Suprafață utilă", s.usableArea ? `${s.usableArea} mp` : "—"],
        ["Etaj", s.floor ?? "—"],
        ["An construcție", s.constructionYear ?? "—"],
        ["Stare", s.condition || "—"],
        ["Preț actual", formatMoney(s.price, currency)],
        ["Preț / mp actual", view.target.pricePerSqm ? `${formatMoney(view.target.pricePerSqm, currency)}/mp` : "—"],
      ].map(([label, value]) => ({ label: String(label), value: String(value) })),
    },
    chart: acpChart(view, currency),
    chartEmpty: selectedCount === 0 ? "Nu există comparabile folosite. Include manual comparabile sau adaugă surse noi." : null,
    comparablesNote: reviewed
      ? `Verificare AI din ${acpMoment(view.aiReview?.reviewedAt)}: ${suspects} suspecte. Nimic nu se exclude automat — tu decizi, iar analiza se recalculează după decizia ta.`
      : "Ordonate după scorul de similaritate. Poți include sau exclude manual orice comparabil — analiza se recalculează.",
    comparablesEmpty:
      view.comparables.length === 0 ? "Nu s-a găsit niciun candidat în sursele selectate. Verifică dacă există proprietăți similare în același oraș și cu același tip de tranzacție." : null,
    comparables: view.comparables.map((c) => toMobileComparable(c, view, currency, offer.enabled)),
    sources: view.sourceStats.map((stat) => ({
      name: stat.sourceName,
      used: `${stat.itemsUsed} folosite din ${stat.itemsFound}`,
      outcome: stat.outcomeLabel ? `${stat.outcomeLabel}${stat.outcomeDetail ? ` — ${stat.outcomeDetail}` : ""}` : null,
    })),
    published: view.marketQueryContexts.map((context) => ({
      title: context.title,
      intro: `Statistici publicate de ${context.sourceLabel}, citite la ${acpDay(context.capturedAt)}. Sunt informative: nu intră în estimarea noastră.`,
      lines: context.lines.map((line) => ({ label: line.label, value: line.value })),
      note: context.note,
    })),
    explanation: view.explanation,
    weights: Object.entries(ACP_SCORE_WEIGHTS).map(([key, weight]) => ({ label: ACP_SCORE_LABELS[key as keyof typeof ACP_SCORE_LABELS], value: `${weight}%` })),
    thresholds: `Peste ${ACP_THRESHOLDS.direct} puncte: comparabil direct. Între ${ACP_THRESHOLDS.secondary} și ${ACP_THRESHOLDS.direct}: secundar. Sub ${ACP_THRESHOLDS.secondary}: exclus automat.`,
    notes: view.confidence?.notes ?? [],
    rerunLabel: "Recalculează",
    review:
      offer.enabled && view.lastRunAt
        ? { label: "Verificare AI", cost: offer.cost, note: acpReviewNote(offer.cost), canRun: selectedCount > 0 }
        : null,
    webNote: MOBILE_ACP_WEB_NOTE,
  };
}

/** Lista versiunilor, cu rândurile cardului „Versiuni analiză”. */
export function toMobileAcpVersions(data: { currentId: string; latestVersionId: string; versions: AcpVersionListItem[] }) {
  return {
    currentId: data.currentId,
    latestId: data.latestVersionId,
    note: "Fiecare versiune este un snapshot istoric: nu se recalculează automat. Recalcularea creează o versiune nouă.",
    historic: data.latestVersionId !== data.currentId ? "Vizualizezi un snapshot istoric. Există o versiune mai nouă a acestei analize." : null,
    empty: data.versions.length === 0 ? "Nicio versiune înregistrată." : null,
    newVersionLabel: "Recalculează cu date actuale",
    versions: data.versions.map((v) => {
      const badges = [{ label: acpEngineVersionLabel(v.engineVersion), tone: "neutral" }];
      if (v.id === data.currentId) badges.unshift({ label: "Afișată", tone: "info" });
      if (v.errorMessage) badges.push({ label: "Eșuată", tone: "warning" });
      return {
        id: v.id,
        title: `Versiunea ${v.version}`,
        current: v.id === data.currentId,
        badges,
        line: `Date piață la data de ${acpMoment(v.snapshotAt ?? v.createdAt)}${v.createdByName ? ` · ${v.createdByName}` : ""}`,
        rows: [
          { label: "Comparabile", value: `${v.comparablesUsed}/${v.comparablesCount}` },
          { label: "Valoare", value: formatMoney(v.estimatedValue, v.currency ?? "EUR") },
          { label: "Preț recomandat", value: formatMoney(v.recommendedListingPrice, v.currency ?? "EUR") },
          { label: "Încredere", value: v.confidenceScore !== null ? `${v.confidenceScore}/100` : "—" },
        ],
      };
    }),
  };
}

export function newVersionMessage(result: { ok: boolean; version: number; errorMessage: string | null }): string {
  return result.ok
    ? `Versiunea ${result.version} a fost creată`
    : `Versiunea ${result.version} nu a putut fi finalizată: ${result.errorMessage ?? "date insuficiente"}. Versiunea anterioară rămâne neschimbată.`;
}

const REPORT_STATE: Record<string, { label: string; tone: string }> = {
  ready: { label: "Disponibil", tone: "success" },
  failed: { label: "Eșuat", tone: "warning" },
};

/** Cardul „Raport pentru client”: versiunile de ales și rapoartele fiecăreia. */
export function toMobileAcpReports(analysisId: string, versions: AcpVersionListItem[], reports: AcpReportListItem[]) {
  return {
    note: "PDF profesional generat din snapshot-ul versiunii selectate. Cifrele rămân identice și peste luni.",
    generateLabel: "Generează raport PDF",
    appendixLabel: "Include anexa tehnică",
    empty: "Nu există încă rapoarte pentru versiunea selectată.",
    versions: versions.map((v) => ({
      id: v.id,
      label: `Versiunea ${v.version}${v.id === analysisId ? " (curentă)" : ""} · ${acpMoment(v.snapshotAt ?? v.createdAt)}`,
      line: `Date piață la data de ${acpMoment(v.snapshotAt ?? v.createdAt)} · ${v.comparablesUsed} comparabile folosite`,
    })),
    reports: reports.map((report) => ({
      id: report.id,
      analysisId: report.analysisId,
      title: `Raport nr. ${report.reportNumber} · versiunea ${report.analysisVersion}`,
      line: `Generat ${acpMoment(report.generatedAt ?? report.createdAt)} · date piață ${acpMoment(report.snapshotAt)}`,
      error: report.errorMessage,
      stateLabel: REPORT_STATE[report.status]?.label ?? "În generare",
      tone: REPORT_STATE[report.status]?.tone ?? "neutral",
      hasFile: report.hasFile,
    })),
  };
}

const TECHNICAL = /\b(select|insert|update|delete|relation|column|constraint|violates|syntax|schema|postgres|pgrst|jwt|fetch failed|undefined|null value|duplicate key|stack|timeout|ECONN|TypeError|ReferenceError)\b|[{}<>;=]|https?:\/\//i;

/** Propoziția pe care o vede agentul: cea scrisă de regulile ACP, sau textul general când eroarea e tehnică. */
export function acpSentence(problem: unknown, fallback: string): string {
  const o = (problem && typeof problem === "object" ? problem : {}) as { code?: unknown; message?: unknown };
  const message = typeof o.message === "string" ? o.message.trim() : "";
  if (!message || !message.includes(" ") || message.length > 400 || TECHNICAL.test(message) || (typeof o.code === "string" && /^[0-9A-Z]{5}$/.test(o.code))) return fallback;
  return message;
}

/** O verificare AI făcută chiar acum pe aceeași versiune se refolosește, ca o apăsare repetată să nu consume din nou. */
export function reusableAcpReview(review: { reviewedAt: string; analysisVersion: number } | null | undefined, version: number, now: Date = new Date()): boolean {
  if (!review || review.analysisVersion !== version) return false;
  const at = Date.parse(review.reviewedAt);
  if (!Number.isFinite(at)) return false;
  const age = (now.getTime() - at) / 1000;
  return age >= 0 && age <= MOBILE_ACP_REVIEW_REUSE_SECONDS;
}

export function reviewDoneMessage(suspectCount: number): string {
  return suspectCount === 0 ? "Verificare AI: niciun comparabil suspect" : `Verificare AI: ${suspectCount} comparabile suspecte. Decizi tu dacă le excluzi.`;
}
