// „Ansambluri” în aplicația de telefon: forme și texte, fără acces la date. Stările, numerele și mesajele vin din
// aceleași funcții ca pe site (`developments/*`); aici se așază doar pentru ecranul mic. Textele cardurilor de portal
// repetă întocmai rândurile din `DevelopmentPortalSelections.tsx` și `DevelopmentPublishing.tsx`.
import { agencyFieldSchemas, normalizeRoPhone } from "@/lib/agency-public-data";
import { cloneConfirmText, type CloneResult } from "@/lib/developments/clone";
import { CLONE_STARTED_TEXT } from "@/lib/developments/clone-jobs";
import { freePortalChanges, heldChangesNote, pendingPortalChanges, withdrawalQuestion, type PendingPortalChange } from "@/lib/developments/portal-draft";
import type { DevelopmentPortalStatus } from "@/lib/developments/portal-status";
import type { DevelopmentResyncResult } from "@/lib/developments/resync";
import { RESYNC_NOTHING_TO_START, RESYNC_STARTED, RESYNC_UP_TO_DATE, resyncCanStart, resyncLines, resyncRemovalWarning, resyncRows } from "@/lib/developments/resync-view";
import { UNIT_OPERATION_STARTED, unitPublicationLabel, type UnitOperationResult } from "@/lib/developments/unit-operations";
import { propertyStatusLabels } from "@/lib/labels";
import { STORIA_DEV_EXPIRED_LABEL } from "@/lib/portals/storia/development-queue";
import { investmentPublishGate } from "@/lib/portals/storia/investment";
import { constructionStageOptions } from "@/lib/property-taxonomy";

export const MOBILE_DEVELOPMENTS_PAGE = 24;
export const MOBILE_DEVELOPMENT_UNITS_PAGE = 24;
export const MOBILE_DEVELOPMENT_CANDIDATES = 50;
/** Aceleași etichete ca `developmentStatusLabels` de pe site (un test le ține egale). */
export const MOBILE_DEVELOPMENT_STATUSES: Record<string, string> = { active: "Activ", draft: "Ciornă", archived: "Arhivat" };
export const MOBILE_DEVELOPMENT_CURRENCIES = ["EUR", "RON", "USD"] as const;
export const MOBILE_DEVELOPMENT_WEB_NOTE = "Un ansamblu nou, fotografiile, harta, facilitățile și agentul se administrează pe site.";
export const MOBILE_DEVELOPMENT_GONE = "Ansamblul nu mai există sau nu ai acces la el.";
export const MOBILE_DEVELOPMENT_NO_EDIT = "Nu ai drepturi să editezi acest ansamblu.";
export const MOBILE_DEVELOPMENT_SAVED = "Ansamblul a fost salvat.";
export const MOBILE_DEVELOPMENT_SAVE_FAILED = "Ansamblul nu a putut fi salvat.";
export const MOBILE_DEVELOPMENT_PORTALS_SAVED = "Portalurile ansamblului au fost salvate.";
export const MOBILE_DEVELOPMENT_NOTHING_TO_SAVE = "Nicio modificare de salvat: portalurile sunt deja așa.";
export const MOBILE_DEVELOPMENT_PORTALS_FAILED = "Selecțiile nu au putut fi salvate.";
export const MOBILE_DEVELOPMENT_RESUME_FAILED = "Reluarea nu a putut fi pornită.";
export const MOBILE_DEVELOPMENT_ALLOCATE_FAILED = "Copiile nu au putut fi create. Verifică accesul la proprietăți.";
export const MOBILE_DEVELOPMENT_STORIA_DONE = "Operațiunea Storia a fost înscrisă.";
export const MOBILE_DEVELOPMENT_STORIA_FAILED = "Operațiunea Storia nu a putut fi înscrisă.";
export const MOBILE_DEVELOPMENT_STORIA_WITHDRAW = "Retragi ansamblul și unitățile sale de pe Storia?";
export const MOBILE_DEVELOPMENT_READ_ONLY = "Doar administratorul agenției sau agentul ansamblului poate schimba portalurile.";

type Maybe<T> = T | null | undefined;
const text = (value: Maybe<string>) => (value ?? "").trim() || null;
const amount = (value: number) => new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 2 }).format(value).replace(/\u00a0/g, " ");

// ---------- lista și fișa ----------

export type DevelopmentRow = {
  id: string; organization_id: string; name: string; developer_name: string | null; developer_website: string | null; developer_phone: string | null;
  developer_email: string | null; description: string | null; district: string | null; city: string | null; county: string | null;
  construction_stage: string | null; delivery_date: string | null; buildings_count: number | null; floors_count: number | null; total_units: number | null;
  price_from: number | null; price_to: number | null; currency: string; status: string; assigned_to: string | null;
};
export const DEVELOPMENT_COLUMNS =
  "id,organization_id,name,developer_name,developer_website,developer_phone,developer_email,description,district,city,county,construction_stage,delivery_date,buildings_count,floors_count,total_units,price_from,price_to,currency,status,assigned_to" as const;
export type DevelopmentCounts = { active: number; total: number; price_from: number | null; price_to: number | null; currency: string | null };

/** Intervalul de preț ca pe site: suprascrierea ansamblului, altfel intervalul calculat din unități. */
export function developmentPriceRange(row: Pick<DevelopmentRow, "price_from" | "price_to" | "currency">, counts: Maybe<DevelopmentCounts>): string | null {
  const from = row.price_from ?? counts?.price_from ?? null;
  const to = row.price_to ?? counts?.price_to ?? null;
  if (from == null && to == null) return null;
  const currency = row.price_from != null || row.price_to != null ? row.currency : (counts?.currency ?? "");
  return `${from == null ? "—" : amount(from)} – ${to == null ? "—" : amount(to)} ${currency}`.trim();
}

export function toMobileDevelopment(row: DevelopmentRow, counts: Maybe<DevelopmentCounts>, photoUrl: string | null, agent: string | null) {
  return {
    id: row.id,
    name: row.name.trim() || "Ansamblu fără nume",
    developer: text(row.developer_name),
    place: [row.district, row.city].map(text).filter(Boolean).join(", ") || null,
    stage: text(row.construction_stage),
    delivery: text(row.delivery_date),
    activeUnits: counts?.active ?? 0,
    totalUnits: counts?.total ?? 0,
    price: developmentPriceRange(row, counts),
    agent: text(agent),
    status: row.status,
    statusLabel: MOBILE_DEVELOPMENT_STATUSES[row.status] ?? row.status,
    photoUrl,
  };
}

export type MobileDevelopmentForm = {
  name: string; developerName: string; developerWebsite: string; developerPhone: string; developerEmail: string; status: string; constructionStage: string;
  deliveryDate: string; description: string; district: string; buildingsCount: string; floorsCount: string; totalUnits: string; priceFrom: string; priceTo: string; currency: string;
};
const num = (value: number | null) => (value == null ? "" : String(value));
export function developmentFormOf(row: DevelopmentRow): MobileDevelopmentForm {
  return {
    name: row.name, developerName: row.developer_name ?? "", developerWebsite: row.developer_website ?? "", developerPhone: row.developer_phone ?? "",
    developerEmail: row.developer_email ?? "", status: row.status, constructionStage: row.construction_stage ?? "", deliveryDate: row.delivery_date ?? "",
    description: row.description ?? "", district: row.district ?? "", buildingsCount: num(row.buildings_count), floorsCount: num(row.floors_count),
    totalUnits: num(row.total_units), priceFrom: num(row.price_from), priceTo: num(row.price_to), currency: row.currency,
  };
}

export function developmentChoices() {
  return {
    statuses: Object.entries(MOBILE_DEVELOPMENT_STATUSES).map(([key, label]) => ({ key, label })),
    stages: [...constructionStageOptions],
    currencies: [...MOBILE_DEVELOPMENT_CURRENCIES],
  };
}

/** Rândurile „Date principale” ale fișei, numai cele completate. */
export function developmentRows(row: DevelopmentRow, counts: Maybe<DevelopmentCounts>, agent: string | null): { label: string; value: string }[] {
  const rows: [string, Maybe<string>][] = [
    ["Dezvoltator", row.developer_name],
    ["Localizare", [row.district, row.city, row.county].map(text).filter(Boolean).join(", ")],
    ["Stadiu construcție", row.construction_stage],
    ["Livrare", row.delivery_date],
    ["Unități active / total", `${counts?.active ?? 0} / ${counts?.total ?? 0}`],
    ["Interval preț", developmentPriceRange(row, counts)],
    ["Număr clădiri", num(row.buildings_count)],
    ["Număr etaje", num(row.floors_count)],
    ["Număr total unități", num(row.total_units)],
    ["Agent", agent],
    ["Site-ul dezvoltatorului", row.developer_website],
    ["Telefon dezvoltator", row.developer_phone],
    ["Email dezvoltator", row.developer_email],
  ];
  return rows.flatMap(([label, value]) => (text(value) ? [{ label, value: text(value) as string }] : []));
}

/** O valoare trimisă de telefon nu a trecut de regulile formularului de pe site. */
export class DevelopmentFormProblem extends Error {}

/** Aceleași verificări și mesaje ca „Salvează” din fișa de pe site, pentru datele principale; restul câmpurilor nu se ating. */
export function developmentMainPatch(form: Partial<MobileDevelopmentForm>) {
  const patch: Record<string, string | number | null> = {};
  const f = form as MobileDevelopmentForm;
  const has = (key: keyof MobileDevelopmentForm): boolean => typeof form[key] === "string";
  if (has("name")) {
    if (!f.name.trim()) throw new DevelopmentFormProblem("Completează numele ansamblului.");
    patch["name"] = f.name;
  }
  if (has("developerName")) patch["developer_name"] = f.developerName;
  if (has("developerWebsite")) {
    const website = f.developerWebsite.trim();
    if (website && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(website)) throw new DevelopmentFormProblem("Site-ul dezvoltatorului trebuie să fie o adresă completă care începe cu https://.");
    patch["developer_website"] = website || null;
  }
  if (has("developerPhone")) {
    const phone = f.developerPhone.trim();
    const normalized = phone ? normalizeRoPhone(phone) : null;
    if (phone && !normalized) throw new DevelopmentFormProblem("Telefonul dezvoltatorului trebuie să fie un număr românesc valid (ex. 0722 123 456).");
    patch["developer_phone"] = normalized;
  }
  if (has("developerEmail")) {
    const email = f.developerEmail.trim();
    if (email && !agencyFieldSchemas.email.safeParse(email).success) throw new DevelopmentFormProblem("Emailul dezvoltatorului trebuie să fie o adresă de email validă.");
    patch["developer_email"] = email || null;
  }
  if (has("status")) {
    if (!(f.status in MOBILE_DEVELOPMENT_STATUSES)) throw new DevelopmentFormProblem("Alege un status din listă.");
    patch["status"] = f.status;
  }
  if (has("constructionStage")) {
    if (f.constructionStage && !(constructionStageOptions as readonly string[]).includes(f.constructionStage)) throw new DevelopmentFormProblem("Alege stadiul construcției din listă.");
    patch["construction_stage"] = f.constructionStage || null;
  }
  if (has("deliveryDate")) {
    const date = f.deliveryDate.trim();
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)))) throw new DevelopmentFormProblem("Data livrării trebuie scrisă ca AAAA-LL-ZZ (de exemplu 2027-06-30).");
    patch["delivery_date"] = date || null;
  }
  if (has("description")) patch["description"] = f.description;
  if (has("district")) patch["district"] = f.district;
  const whole: [keyof MobileDevelopmentForm, string, string][] = [["buildingsCount", "buildings_count", "Numărul de clădiri"], ["floorsCount", "floors_count", "Numărul de etaje"], ["totalUnits", "total_units", "Numărul total de unități"]];
  for (const [key, column, label] of whole) {
    if (!has(key)) continue;
    const raw = f[key].trim();
    const value = raw ? Number(raw) : null;
    if (value != null && !(Number.isInteger(value) && value >= 0)) throw new DevelopmentFormProblem(`${label} trebuie să fie un număr întreg, fără minus.`);
    patch[column] = value;
  }
  const prices: [keyof MobileDevelopmentForm, string, string][] = [["priceFrom", "price_from", "Prețul minim"], ["priceTo", "price_to", "Prețul maxim"]];
  for (const [key, column, label] of prices) {
    if (!has(key)) continue;
    const raw = f[key].trim().replace(",", ".");
    const value = raw ? Number(raw) : null;
    if (value != null && !(Number.isFinite(value) && value >= 0)) throw new DevelopmentFormProblem(`${label} trebuie să fie un număr, fără minus.`);
    patch[column] = value;
  }
  if (has("currency")) {
    if (!(MOBILE_DEVELOPMENT_CURRENCIES as readonly string[]).includes(f.currency)) throw new DevelopmentFormProblem("Alege moneda din listă.");
    patch["currency"] = f.currency;
  }
  return patch;
}

// ---------- unități ----------

export type UnitRow = {
  id: string; title: string | null; reference: string | null; rooms: number | null; usable_surface: number | null; surface: number | null; floor: number | string | null;
  sale_price: number | null; rent_price: number | null; price: number | null; sale_currency: string | null; rent_currency: string | null; currency: string | null;
  status: string; development_withdrawn_at: string | null; cloned_from_property_id: string | null;
};
export const UNIT_COLUMNS =
  "id,title,reference,rooms,usable_surface,surface,floor,sale_price,rent_price,price,sale_currency,rent_currency,currency,status,development_withdrawn_at,cloned_from_property_id,created_at" as const;

export function toMobileUnit(row: UnitRow, publishedPortals: number, photoUrl: string | null) {
  const surface = row.usable_surface ?? row.surface;
  const price = row.sale_price ?? row.rent_price ?? row.price;
  const facts = [
    row.rooms != null ? (row.rooms === 1 ? "1 cameră" : `${row.rooms} camere`) : null,
    surface != null ? `${amount(surface)} m²` : null,
    row.floor != null && row.floor !== "" ? `Etaj ${row.floor}` : null,
  ].filter(Boolean).join(" · ");
  return {
    id: row.id,
    title: text(row.title) ?? "Unitate fără titlu",
    reference: text(row.reference),
    facts: facts || null,
    price: price == null ? null : `${amount(price)} ${row.sale_currency ?? row.rent_currency ?? row.currency ?? ""}`.trim(),
    statusLabel: propertyStatusLabels[row.status] ?? row.status,
    publication: unitPublicationLabel(row.development_withdrawn_at, publishedPortals),
    copy: Boolean(row.cloned_from_property_id),
    photoUrl,
  };
}

/** Pe câte portaluri e publicată fiecare unitate: aceeași numărătoare ca tabelul de pe site. */
export function publishedPortalCounts(rows: readonly { property_id: string; portal_key: string; enabled: boolean; status: string }[]): Map<string, number> {
  const sets = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.enabled || !["published", "in_feed"].includes(row.status)) continue;
    const set = sets.get(row.property_id) ?? new Set<string>();
    set.add(row.portal_key);
    sets.set(row.property_id, set);
  }
  return new Map([...sets].map(([id, set]) => [id, set.size]));
}

// ---------- lucrul din fundal ----------

export type JobRow = { id: string; operation?: string; status: string; total: number; processed: number; result: unknown; last_error: string | null };
const isRunning = (status: string) => status === "queued" || status === "running";
const DETAIL_LIMIT = 60;
const capped = (lines: string[]) => (lines.length > DETAIL_LIMIT ? [...lines.slice(0, DETAIL_LIMIT), `… și încă ${lines.length - DETAIL_LIMIT}`] : lines);

/** „Ultima alocare”, cu aceleași rânduri ca pe site. */
export function toMobileAllocation(job: Maybe<JobRow>) {
  if (!job) return null;
  const raw = (job.result ?? {}) as Partial<CloneResult>;
  const r: CloneResult = { copies: raw.copies ?? [], skipped: raw.skipped ?? [], portalSkipped: raw.portalSkipped ?? [], photoErrors: raw.photoErrors ?? 0 };
  const running = isRunning(job.status);
  const line = (running ? `În curs: ${job.processed} din ${job.total} anunțuri procesate.` : job.status === "error" ? `Eșuată: ${job.last_error ?? "motiv necunoscut"} (${job.processed} din ${job.total}).` : `Finalizată: ${job.processed} din ${job.total} anunțuri procesate.`)
    + (r.photoErrors ? ` Erori la ${r.photoErrors} poze.` : "");
  const details: string[] = [];
  if (!(running && !r.copies.length && !r.skipped.length)) {
    if (r.copies.length) details.push(...r.copies.map((c) => `${c.original_reference ?? c.original_id} → ${c.copy_reference}`));
    else details.push("Nicio copie nouă.");
    if (r.skipped.length) details.push("Sărite", ...r.skipped.map((s) => `${s.original_reference ?? s.original_id}: ${s.reason}`));
    if (r.portalSkipped.length) details.push("Portaluri nebifate", ...r.portalSkipped.map((s) => `${s.portal}: ${s.reason}`));
  }
  return { id: job.id, title: "Ultima alocare", running, failed: job.status === "error", processed: job.processed, total: job.total, line, error: null as string | null, details: capped(details) };
}

/** „Ultima operație” pe unități (retragere, republicare, scoatere), cu aceleași rânduri ca pe site. */
export function toMobileUnitOperation(job: Maybe<JobRow>) {
  if (!job) return null;
  const result = (job.result ?? {}) as Partial<UnitOperationResult>;
  const running = isRunning(job.status);
  const what = job.operation === "withdraw" ? "Retragere" : job.operation === "republish" ? "Republicare" : "Scoatere din ansamblu";
  const line = `${what} · ${running ? `În curs: ${job.processed} din ${job.total}` : `${result.succeeded?.length ?? 0} unități procesate, ${(result.failed?.length ?? 0) + (job.status === "error" ? job.total - job.processed : 0)} eșuate.`}`;
  return { id: job.id, title: "Ultima operație", running, failed: job.status === "error", processed: job.processed, total: job.total, line, error: job.last_error, details: capped((result.failed ?? []).map((item) => `${item.reference ?? item.propertyId}: ${item.reason}`)) };
}

// ---------- portalurile ansamblului ----------

type PortalChange = { portal_key: string; enabled: boolean };
type PortalJob = { id: string; status: string; total: number; processed: number; result: unknown; last_error: string | null; changes: PortalChange[] };
export type DevelopmentSelections = {
  portals: { id: string; name: string; parentOnly: boolean }[];
  selections: { portal_key: string; enabled: boolean }[];
  activeJobs: PortalJob[];
  job: PortalJob | null;
  allowedPortals: string[] | null;
};
export type DevelopmentStoria = {
  connected: boolean;
  publication: { status: string; last_error: string | null; external_uuid: string | null } | null;
  units: { id: string; transaction_kind: string; status: string; last_error: string | null }[];
  missingFields: string[];
  contactAgent: { name: string | null; phone: string | null } | null;
};
const STORIA_LABELS: Record<string, string> = { draft: "Nepublicat", sending: "Se trimite", pending: "În așteptarea Storia", published: "Publicat", withdrawn: "Retras", expired: STORIA_DEV_EXPIRED_LABEL, error: "Eroare" };
const cardName = (portal: { id: string; name: string }) => (portal.id === "storia" ? "Storia — Cont dezvoltator" : portal.name);

/** Portalurile cu o operație deschisă: doar ele sunt blocate, restul rămân libere (PP2). */
export function busyDevelopmentPortals(activeJobs: readonly PortalJob[]) {
  const map = new Map<string, { enabled: boolean; processed: number; total: number }>();
  for (const job of activeJobs) for (const change of job.changes) if (!map.has(change.portal_key)) map.set(change.portal_key, { enabled: change.enabled, processed: job.processed, total: job.total });
  return map;
}

export function toMobileDevelopmentPortals(input: {
  selections: DevelopmentSelections;
  states: { portals: DevelopmentPortalStatus[] } | null;
  storia: DevelopmentStoria | null;
  editable: boolean;
  logos: (portalId: string) => string[];
}) {
  const { selections: data, states, storia, editable } = input;
  const saved = new Map(data.selections.map((s) => [s.portal_key, s.enabled]));
  const busy = busyDevelopmentPortals(data.activeJobs);
  const storiaConnected = storia?.connected === true;
  const portalName = (key: string) => data.portals.find((p) => p.id === key)?.name ?? key;
  const isParentOnly = (key: string) => data.portals.find((p) => p.id === key)?.parentOnly === true;

  const cards = data.portals.map((portal) => {
    const checked = saved.get(portal.id) ?? false;
    const status = states?.portals.find((item) => item.portalId === portal.id);
    const showStatus = checked && status && !status.parentOnly ? status : null;
    const parent = status?.parentOnly && (checked || status.development?.status !== "draft") ? status.development : undefined;
    const mayEnable = !data.allowedPortals || data.allowedPortals.includes(portal.id);
    const notAllowed = !mayEnable && !checked;
    const working = busy.get(portal.id);
    const remaining = editable && mayEnable && !working && !portal.parentOnly && checked ? (status?.remaining ?? 0) : 0;
    const workingLine = working ? (portal.parentOnly ? "Ansamblul se trimite către portal." : `${working.enabled ? "Se publică" : "Se retrage"}: ${working.processed} din ${working.total} unități`) : null;
    const lines: string[] = [];
    if (notAllowed) lines.push("Nepermis de administrator");
    if (showStatus) {
      lines.push(showStatus.covered
        ? `${showStatus.published} din ${showStatus.total} unități publicate${showStatus.errors ? ` · ${showStatus.errors} cu erori` : ""}`
        : `${showStatus.selected} din ${showStatus.total} unități bifate`);
      if (showStatus.developmentState) lines.push(`Ansamblul: ${showStatus.developmentState === "published" ? "Publicat" : showStatus.developmentState === "error" ? "Cu erori" : "Nepublicat"}`);
    }
    if (portal.parentOnly) lines.push("Se publică doar ansamblul; unitățile nu sunt bifate automat.");
    if (parent) lines.push(`Ansamblul: ${parent.label}`);
    if (parent?.note) lines.push(parent.note);
    const locked = !editable ? MOBILE_DEVELOPMENT_READ_ONLY
      : workingLine ? workingLine
      : portal.id === "storia" && !storiaConnected && !checked ? (investmentPublishGate(false) ?? null)
      : notAllowed ? "Nepermis de administrator"
      : null;
    return {
      id: portal.id,
      name: cardName(portal),
      logos: input.logos(portal.id),
      checked,
      parentOnly: portal.parentOnly,
      locked,
      working: workingLine,
      lines,
      error: parent?.error ?? null,
      link: parent?.url ? { label: `Vezi pe ${portal.name}`, url: parent.url } : null,
      resume: remaining > 0 ? { label: `Reia unitățile rămase (${remaining})`, count: remaining, question: resumeQuestion(portal.name, remaining) } : null,
    };
  });

  const running = data.activeJobs.map((job) => {
    const on = job.changes.filter((c) => c.enabled).map((c) => portalName(c.portal_key));
    const off = job.changes.filter((c) => !c.enabled).map((c) => portalName(c.portal_key));
    const what = [on.length ? `Publicare: ${on.join(", ")}` : null, off.length ? `Retragere: ${off.join(", ")}` : null].filter(Boolean).join(" · ");
    const parentJob = job.changes.length > 0 && job.changes.every((c) => isParentOnly(c.portal_key));
    return { id: job.id, line: `${what} — ${parentJob ? "ansamblul se trimite către portal." : `${job.processed} din ${job.total} unități`}`, processed: job.processed, total: job.total };
  });

  let last: { id: string; title: string; line: string; errors: string[] } | null = null;
  if (data.job) {
    const result = (data.job.result ?? {}) as Partial<UnitOperationResult>;
    const changes = data.job.changes;
    const parentOnly = changes.length > 0 && changes.every((c) => isParentOnly(c.portal_key));
    const done = (result.succeeded ?? []) as { skip?: boolean }[];
    last = {
      id: data.job.id,
      title: `Ultima operație — ${changes.map((c) => portalName(c.portal_key)).join(", ")}`,
      line: parentOnly
        ? "Operația privește doar ansamblul; unitățile nu au fost modificate. Starea apare pe cardul portalului."
        : `${done.filter((item) => !item.skip).length} unități procesate, ${done.filter((item) => item.skip).length} sărite, ${(result.failed?.length ?? 0) + (data.job.status === "error" ? data.job.total - data.job.processed : 0)} eșuate.`,
      errors: capped([...(data.job.last_error ? [data.job.last_error] : []), ...(result.failed ?? []).map((item) => `${item.reference ?? item.propertyId}: ${item.reason}`)]),
    };
  }

  const gate = investmentPublishGate(storiaConnected);
  const waiting = ["pending", "sending"].includes(storia?.publication?.status ?? "");
  const storiaStatus = storia?.publication?.status ?? "draft";
  return {
    canEdit: editable,
    cards,
    notes: storia?.missingFields.some((field) => field === "Descriere" || field === "Fotografie") ? ["Fără descriere și fotografie, unele portaluri nu afișează pagina ansamblului."] : [],
    running,
    last,
    contact: `Contact pe portaluri: ${storia?.contactAgent?.name ?? "—"}, ${storia?.contactAgent?.phone ?? "—"}`,
    storia: storia ? {
      title: "Storia — Cont dezvoltator",
      status: STORIA_LABELS[storiaStatus] ?? storiaStatus,
      alerts: [
        ...(storia.missingFields.length ? [`Storia va refuza ansamblul până completezi: ${storia.missingFields.join(", ")}.`] : []),
        ...(storia.publication?.last_error ? [storia.publication.last_error] : []),
      ],
      gate,
      note: "Unitățile se publică pe contul de dezvoltator ca anunțuri separate; anunțurile din contul agenției rămân neschimbate.",
      canPublish: editable && !waiting && !gate,
      canWithdraw: editable && Boolean(storia.publication?.external_uuid),
      withdrawQuestion: MOBILE_DEVELOPMENT_STORIA_WITHDRAW,
      units: storia.units.map((u) => ({ id: u.id, kind: u.transaction_kind === "sale" ? "Vânzare" : "Închiriere", status: STORIA_LABELS[u.status] ?? u.status, error: u.last_error })),
    } : null,
  };
}

/** Ce pleacă din bifele trimise de telefon: doar ce diferă de ce e salvat și doar pe portalurile libere, ca pe site. */
export function developmentPortalPlan(data: DevelopmentSelections, wanted: readonly PendingPortalChange[]) {
  const draft = Object.fromEntries(wanted.map((c) => [c.portalKey, c.enabled]));
  const sent = freePortalChanges(data, draft);
  const held = pendingPortalChanges(data, draft).length - sent.length;
  return { sent, held: held > 0 ? heldChangesNote(held) : null, question: withdrawalQuestion(sent, data.portals) || null };
}

/** Întrebarea dinaintea reluării: se trimit doar unitățile nebifate, cele bifate rămân cum sunt. */
export const resumeQuestion = (portal: string, count: number) => `Trimiți pe ${portal} ${count === 1 ? "unitatea rămasă" : `cele ${count} unități rămase`}? Unitățile deja bifate nu se retrimit.`;
export const MOBILE_DEVELOPMENT_UNCONFIRMED = "Confirmă operația înainte de a o porni.";
export const MOBILE_DEVELOPMENT_RESYNC_QUESTION = "Pornești resincronizarea pentru toate ansamblurile pe care le poți edita?";

// ---------- alocare și resincronizare ----------

export const allocationQuestion = (count: number) => cloneConfirmText(count);
export { CLONE_STARTED_TEXT as MOBILE_ALLOCATION_STARTED, UNIT_OPERATION_STARTED as MOBILE_PORTAL_OPERATION_STARTED };

export function toMobileResync(result: DevelopmentResyncResult) {
  const started = result.mode === "start";
  const rows = resyncRows(result);
  const canStart = !started && resyncCanStart(result);
  return {
    started,
    description: started ? "Progresul pe portal apare în fișa fiecărui ansamblu." : "Ce este de făcut pe ansamblurile pe care le poți edita.",
    message: started ? RESYNC_STARTED : rows.length === 0 ? RESYNC_UP_TO_DATE : !canStart ? RESYNC_NOTHING_TO_START : null,
    rows: rows.map((d) => ({ id: d.id, name: d.name || "Ansamblu fără nume", lines: resyncLines(d) })),
    warning: started ? null : resyncRemovalWarning(result.totals.remove),
    question: MOBILE_DEVELOPMENT_RESYNC_QUESTION,
    canStart,
  };
}

// ---------- refuzuri ----------

const TECHNICAL = /^(canceling|duplicate key|permission denied|new row|relation |column |function |syntax error|invalid input|null value|could not|deadlock|connection|fetch failed|jwt|failed to|unexpected|timeout|typeerror|cannot )|row-level security|violates|statement timeout|\bPGRST\d+/i;
/** Propoziția scrisă de regulile ansamblurilor ajunge la agent; un text tehnic al bazei de date, niciodată. */
export function developmentSentence(problem: unknown, fallback: string): string {
  const o = (problem && typeof problem === "object" ? problem : {}) as { code?: unknown; message?: unknown };
  const message = typeof o.message === "string" ? o.message.trim() : "";
  if (o.code === "42501" || /row-level security/i.test(message)) return "Nu ai drepturi să salvezi acest ansamblu.";
  if (o.code === "23514") return "Unele valori nu sunt valide (verifică suprafețele și prețurile).";
  if (!message || !message.includes(" ") || TECHNICAL.test(message) || (typeof o.code === "string" && !["P0001", "PT409"].includes(o.code) && /^[0-9A-Z]{5}$/.test(o.code))) return fallback;
  return message;
}
