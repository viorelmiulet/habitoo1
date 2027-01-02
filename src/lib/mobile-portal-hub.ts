// MB3 — portalurile în aplicația de telefon: catalogul agenției și activarea, programarea publicării, lucrul în grup
// și republicarea. Modul pur: ce arată fiecare rând, ce buton are și ce propoziție spune se hotărăște aici, din
// modulele site-ului (`grid-state`, `portal-grid`, `portal-confirmation`, `publish-schedule`, `bulk-progress`);
// telefonul doar afișează. Fără acces la server.
import type { AgencyPortalCatalogItem } from "@/lib/portal-activation.functions";
import type { AgencyPortalSetup } from "@/lib/agency-portal-setup.functions";
import { activationNoticeLabel, isActivationNoticePortal } from "@/lib/portals/activation-notice";
import { type BulkProgressActivity, bulkPortalLine, bulkProgressLine, bulkProgressTitle, bulkReasonLine } from "@/lib/portals/bulk-progress";
import { isKeyRequestPortal, keyRequestLabel } from "@/lib/portals/imospot-key-request";
import { CONFIRMATION_STATE_LABEL, missingSectorText, type PortalConfirmationPanelData, type PortalConfirmationStats } from "@/lib/portals/portal-confirmation";
import { imobiliareLast, portalCardStatus, type PortalCardStatus } from "@/lib/portals/portal-grid";
import { agencyGridItems } from "@/lib/portals/grid-state";
import { bucharestLocalToUtc, formatScheduleLabel, SCHEDULE_MAX_AHEAD_MS, SCHEDULE_MIN_LEAD_MS, scheduleWindowError, utcToBucharestParts } from "@/lib/portals/publish-schedule";
import { developmentCountText, splitRepublishSkipped } from "@/lib/portals/republish";
import type { PortalTickLock } from "@/lib/portals/portal-tick";

export type HubTone = "good" | "waiting" | "bad" | "quiet";
const TONE: Record<PortalCardStatus["tone"], HubTone> = { success: "good", warning: "waiting", danger: "bad", neutral: "quiet" };

/* ------------------------------------------------ Catalogul agenției ------------------------------------------------ */

export const HUB_TEXT = {
  adminOnly: "Doar administratorul agenției poate activa și configura portalurile.",
  listFailed: "Portalurile nu s-au încărcat. Încearcă din nou.",
  portalFailed: "Portalul nu s-a încărcat. Încearcă din nou.",
  unknown: "Portal necunoscut.",
  intro: "Portalurile cu activare directă se activează de aici. Cheile, parolele și conectarea conturilor se fac pe site.",
  activate: "Activează portalul",
  activated: "Portalul a fost activat.",
  deactivate: "Dezactivează",
  deactivated: "Portalul a fost dezactivat.",
  deactivateQuestion: "Dezactivezi portalul pentru agenție?",
  deactivateDetail: "Agenția nu va mai putea publica pe acest portal, iar trimiterile reale către el se opresc. Dezactivarea nu retrage automat anunțurile publicate.",
  deactivateConfirm: "Dezactivează",
  confirmFirst: "Confirmă întâi dezactivarea.",
  onSite: "Deschide pe site",
  siteOnly: "Acest portal se configurează pe site: acolo introduci datele de acces sau conectezi contul.",
  missingTitle: "Ce lipsește",
  notActivated: "Neactivat",
  request: "Solicită activarea",
  requestSent: "Cerere trimisă",
  requestAgain: "Trimite din nou cererea",
  companyData: "Datele firmei",
  // Panoul portalului cu confirmare (PI2), cuvânt cu cuvânt ca pe site.
  needAccount: (name: string) => `Ai nevoie de un cont verificat pe ${name}`,
  needAccountText: "Îți faci contul acolo, accepți Termenii lor și ceri verificarea firmei. Folosește același CUI ca în Habitoo.",
  createAccount: (name: string) => `Creează cont pe ${name}`,
  cui: "CUI în Habitoo:",
  cuiMissing: "necompletat",
  beforeRequest: "Înainte să ceri activarea",
  ask: "Cere activarea",
  noCui: "Agenția nu are CUI în Habitoo. Completează datele firmei, apoi cere activarea.",
  waiting: (name: string) => `Așteptăm confirmarea ${name}`,
  waitingText: "Verifică firma după CUI și ne confirmă contul. Te anunțăm în Habitoo când portalul este activ. Până atunci nu se trimite niciun anunț.",
  stepSent: "Cererea trimisă",
  stepChecks: (name: string) => `${name} verifică firma`,
  stepChecksDetail: "Confirmarea vine de la ei",
  stepActive: "Portalul devine activ",
  stepActiveDetail: "Apoi alegi ce anunțuri publici",
  openAccount: (name: string) => `Deschide contul ${name}`,
  cancelRequest: "Anulează cererea",
  cancelled: "Cererea a fost anulată.",
  sent: "Cererea a fost trimisă. Te anunțăm în Habitoo când portalul este activ.",
  canPublish: (name: string) => `Poți publica pe ${name}`,
  canPublishText: "Alege anunțurile din fișa fiecărei proprietăți sau mai multe odată, din listă. Nimic nu pleacă singur.",
  published: "Publicate",
  overLimit: (name: string) => `Peste limită, ${name} refuză anunțul, iar motivul apare în fișa proprietății.`,
  statsFailed: "Cifrele nu s-au încărcat.",
  deactivateWithdraw: "Dezactivează și retrage anunțurile",
  deactivateWithdrawQuestion: (name: string) => `Dezactivezi ${name} și retragi anunțurile?`,
  deactivatedWithdrawn: "Portalul a fost dezactivat. Anunțurile se retrag de pe portal.",
  refused: (name: string) => `${name} nu a confirmat contul`,
  refusedReason: (reason: string) => `Motivul primit: ${reason}`,
  refusedText: "Corectează datele, apoi trimite din nou cererea. Nu s-a trimis niciun anunț.",
  askAgain: "Cere din nou activarea",
  // Portalul cu cerere trimisă portalului (PropertyBook).
  noticeText: (label: string) =>
    `Când soliciți activarea, trimitem datele agenției către ${label}, care te contactează pentru condițiile comerciale. Anunțurile tale apar pe portal după ce ${label} confirmă și echipa Habitoo aprobă activarea.`,
  noticeSent: (label: string) => `Cererea de activare ${label} a fost trimisă. Portalul se activează după aprobarea echipei Habitoo.`,
  noticeIncomplete: (missing: readonly string[]) => `Completează datele firmei (${missing.join(", ")}), apoi trimite din nou cererea.`,
  keyIssued: (label: string) => `Cheia API este emisă de ${label}, de obicei în aceeași zi lucrătoare, și ajunge pe emailul administratorului.`,
} as const;

/** Cum se activează un portal din aplicația de telefon. */
export type HubKind = "direct" | "confirmation" | "notice" | "site";

export type HubFacts = { id: string; activation: AgencyPortalCatalogItem["activation"]; fields: number; oauth: boolean };

/**
 * Direct numai portalul care nu cere nimic: activare directă și niciun câmp de completat. Cheia, parola, ID-ul și
 * conectarea contului rămân pe site; confirmarea portalului și cererea trimisă portalului își păstrează pașii.
 */
export function hubKind(facts: HubFacts): HubKind {
  if (facts.id === "facebook_catalog" || facts.id === "lacheie") return "site";
  if (facts.activation === "portal_confirmation") return "confirmation";
  if (isActivationNoticePortal(facts.id)) return "notice";
  if (isKeyRequestPortal(facts.id) || facts.oauth || facts.activation === "oauth" || facts.fields > 0) return "site";
  return facts.activation === "self_service" ? "direct" : "site";
}

/** Starea de pe card, din aceleași date ca grila de pe site (`AgencyPortalCatalogCard`). */
export function hubStatus(item: Pick<AgencyPortalCatalogItem, "id" | "activated" | "connectionStatus" | "request">): { label: string; tone: HubTone } {
  const status = portalCardStatus({
    activated: item.activated || (item.id === "facebook_catalog" && item.connectionStatus === "connected"),
    connectionStatus: item.connectionStatus,
    requested: !item.activated && (item.request?.status === "pending" || (isKeyRequestPortal(item.id) && item.request?.status === "approved")),
  });
  return { label: status.label, tone: TONE[status.tone] };
}

/**
 * Lista din Setări → Portaluri, în ordinea site-ului. `hidden` sunt portalurile adăugate din SuperAdmin pe care
 * agențiile nu le văd (ascunse sau dezactivate): nu apar, orice ar spune catalogul.
 */
export function hubList<T extends Pick<AgencyPortalCatalogItem, "id" | "availability">>(items: readonly T[], hidden: ReadonlySet<string>): T[] {
  return imobiliareLast(agencyGridItems(items.filter((item) => !hidden.has(item.id))), (item) => item.id);
}

/** Identificatorii portalurilor dinamice pe care agențiile nu le văd. */
export function hiddenDynamicPortals(rows: readonly { slug: string; active?: boolean | null; agency_visible?: boolean | null }[]): Set<string> {
  return new Set(rows.filter((row) => row.active !== true || row.agency_visible === false).map((row) => row.slug));
}

const HINT: Record<HubKind, string | null> = { direct: "Se activează pe loc", confirmation: "Cu confirmarea portalului", notice: "Cu cerere către portal", site: "Se configurează pe site" };

export function hubRow(item: AgencyPortalCatalogItem, facts: HubFacts, logos: string[]) {
  const status = hubStatus(item);
  const kind = hubKind(facts);
  const rejected = !item.activated && item.request?.status === "rejected";
  return {
    id: item.id,
    name: item.displayName,
    logos,
    stateLabel: rejected ? "Refuzat" : status.label,
    stateTone: rejected ? ("bad" as const) : status.tone,
    kind,
    hint: item.activated ? null : HINT[kind],
  };
}

export type HubAction = { id: "activate" | "request" | "cancel_request" | "deactivate"; label: string; style: "primary" | "plain" | "danger"; question: string | null; questionDetail: string | null; confirmLabel: string | null; needsConsent: boolean; disabled: string | null };
export type HubBlock = { title: string | null; text: string; tone: "plain" | "bad" | "warn" };
export type HubLink = { label: string; url: string };

const action = (over: Partial<HubAction> & Pick<HubAction, "id" | "label">): HubAction => ({ style: "primary", question: null, questionDetail: null, confirmLabel: null, needsConsent: false, disabled: null, ...over });

/** Ce lipsește ca portalul să poată fi folosit, în cuvinte; nimic secret nu ajunge aici. */
export function hubMissing(setup: AgencyPortalSetup): string[] {
  const out: string[] = [];
  if (isKeyRequestPortal(setup.id) && !setup.connection.hasPortalCredential) out.push(`Cheia emisă de ${keyRequestLabel(setup.id)}`);
  for (const field of setup.fields) {
    if (field.optional) continue;
    const saved = field.target === "webhook_secret" ? setup.connection.hasWebhookSecret
      : field.target === "credentials" ? setup.connection.hasPortalCredential
      : field.target === "external_account_id" ? Boolean(setup.connection.externalAccountId)
      : Boolean(setup.connection.endpointUrl);
    if (!saved && !out.includes(field.label)) out.push(field.label);
  }
  if (setup.oauth && setup.connection.status === "disconnected") out.push("Conectarea contului");
  return out;
}

export type HubDetailInput = {
  item: AgencyPortalCatalogItem;
  setup: AgencyPortalSetup | null;
  panel: PortalConfirmationPanelData | null;
  /** `undefined` = necitite (portal neactiv), `null` = citirea a eșuat. */
  stats?: PortalConfirmationStats | null | undefined;
  logos: string[];
  siteUrl: string;
  companyUrl: string;
};

/** Pagina unui portal: aceleași texte, pași și butoane ca panoul de pe site, cu ce rămâne pe site trimis acolo. */
export function hubDetail(input: HubDetailInput) {
  const { item, setup, panel } = input;
  const facts: HubFacts = { id: item.id, activation: item.activation, fields: setup?.fields.length ?? 0, oauth: setup?.oauth === true };
  const kind = hubKind(facts);
  const row = hubRow(item, facts, input.logos);
  const blocks: HubBlock[] = [];
  const steps: { title: string; detail: string; done: boolean }[] = [];
  const rules: { label: string; text: string }[] = [];
  const actions: HubAction[] = [];
  const links: HubLink[] = [];
  let consent: string | null = null;
  let missing: string[] = [];
  let figures: string | null = null;
  let stateLabel = row.stateLabel;
  let stateTone = row.stateTone;

  if (kind === "confirmation" && panel) {
    const name = panel.name;
    stateLabel = CONFIRMATION_STATE_LABEL[panel.state];
    stateTone = panel.state === "active" ? "good" : panel.state === "pending" ? "waiting" : panel.state === "rejected" ? "bad" : "quiet";
    if (panel.state === "inactive" || panel.state === "rejected") {
      if (panel.state === "rejected") {
        blocks.push({ title: HUB_TEXT.refused(name), text: panel.rejectionReason ? HUB_TEXT.refusedReason(panel.rejectionReason) : "", tone: "bad" });
        blocks.push({ title: null, text: HUB_TEXT.refusedText, tone: "plain" });
      }
      blocks.push({ title: HUB_TEXT.needAccount(name), text: [HUB_TEXT.needAccountText, panel.portalStep, `${HUB_TEXT.cui} ${panel.cui ?? HUB_TEXT.cuiMissing}`].filter(Boolean).join("\n\n"), tone: "plain" });
      rules.push(...panel.rules);
      consent = panel.consentText;
      if (panel.accountUrl) links.push({ label: HUB_TEXT.createAccount(name), url: panel.accountUrl });
      if (!panel.cui || panel.state === "rejected") links.push({ label: HUB_TEXT.companyData, url: input.companyUrl });
      actions.push(action({ id: "request", label: panel.state === "rejected" ? HUB_TEXT.askAgain : HUB_TEXT.ask, needsConsent: true, disabled: panel.cui ? null : HUB_TEXT.noCui }));
    } else if (panel.state === "pending") {
      blocks.push({ title: HUB_TEXT.waiting(name), text: [HUB_TEXT.waitingText, panel.portalStep].filter(Boolean).join("\n\n"), tone: "plain" });
      steps.push(
        { title: HUB_TEXT.stepSent, detail: panel.requestedAt ?? "", done: true },
        { title: HUB_TEXT.stepChecks(name), detail: HUB_TEXT.stepChecksDetail, done: false },
        { title: HUB_TEXT.stepActive, detail: HUB_TEXT.stepActiveDetail, done: false },
      );
      if (panel.accountUrl) links.push({ label: HUB_TEXT.openAccount(name), url: panel.accountUrl });
      actions.push(action({ id: "cancel_request", label: HUB_TEXT.cancelRequest, style: "plain" }));
    } else {
      blocks.push({ title: HUB_TEXT.canPublish(name), text: [HUB_TEXT.canPublishText, panel.portalStep].filter(Boolean).join("\n\n"), tone: "plain" });
      const limit = input.stats?.limit ?? panel.listingLimit;
      if (input.stats === null) blocks.push({ title: null, text: HUB_TEXT.statsFailed, tone: "plain" });
      figures = `${HUB_TEXT.published}: ${input.stats ? thousands(input.stats.published) : "–"}${limit ? ` din ${thousands(limit)}` : ""}`;
      if (limit) blocks.push({ title: null, text: HUB_TEXT.overLimit(name), tone: "plain" });
      if (input.stats && input.stats.missingSector.count > 0) blocks.push({ title: null, text: missingSectorText(input.stats.missingSector.count), tone: "warn" });
      actions.push(action({ id: "deactivate", label: HUB_TEXT.deactivateWithdraw, style: "danger", question: HUB_TEXT.deactivateWithdrawQuestion(name), confirmLabel: HUB_TEXT.deactivateConfirm }));
    }
  } else {
    if (setup) {
      blocks.push({ title: null, text: setup.accessSource, tone: "plain" });
      if (setup.connection.lastSyncError) blocks.push({ title: null, text: setup.connection.lastSyncError, tone: "bad" });
      if (setup.instructions) blocks.push({ title: null, text: setup.instructions, tone: "plain" });
    } else if (item.description) {
      blocks.push({ title: null, text: item.description, tone: "plain" });
    }
    if (isKeyRequestPortal(item.id)) blocks.push({ title: null, text: HUB_TEXT.keyIssued(keyRequestLabel(item.id)), tone: "plain" });
    if (kind === "site") {
      missing = setup ? hubMissing(setup) : [];
      blocks.push({ title: null, text: HUB_TEXT.siteOnly, tone: "plain" });
      links.push({ label: HUB_TEXT.onSite, url: input.siteUrl });
    } else if (item.activated) {
      actions.push(action({ id: "deactivate", label: HUB_TEXT.deactivate, style: "danger", question: HUB_TEXT.deactivateQuestion, questionDetail: HUB_TEXT.deactivateDetail, confirmLabel: HUB_TEXT.deactivateConfirm }));
    } else if (kind === "direct") {
      actions.push(action({ id: "activate", label: HUB_TEXT.activate }));
    } else {
      // Cerere trimisă portalului: textul și butonul paginii de pe site.
      const label = activationNoticeLabel(item.id) ?? item.displayName;
      const pending = item.request?.status === "pending";
      blocks.push({ title: null, text: HUB_TEXT.noticeText(label), tone: "plain" });
      if (pending && item.companyDataMissing.length) {
        blocks.push({ title: null, text: HUB_TEXT.noticeIncomplete(item.companyDataMissing), tone: "bad" });
        links.push({ label: HUB_TEXT.companyData, url: input.companyUrl });
      }
      actions.push(action({ id: "request", label: !pending ? HUB_TEXT.request : item.companyDataMissing.length ? HUB_TEXT.requestAgain : HUB_TEXT.requestSent, disabled: pending && !item.companyDataMissing.length ? HUB_TEXT.requestSent : null }));
    }
    if (!item.activated && item.request?.status === "rejected" && item.request.rejectionReason) {
      blocks.unshift({ title: "Cererea a fost respinsă", text: HUB_TEXT.refusedReason(item.request.rejectionReason), tone: "bad" });
    }
  }
  return { ...row, stateLabel, stateTone, blocks: blocks.filter((block) => block.title || block.text), steps, rules, consent, missing, figures, actions, links };
}

function thousands(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/* ------------------------------------------------ Programarea publicării ------------------------------------------------ */

export const SCHEDULE_TEXT = {
  button: "Publicare programată",
  title: (name: string) => `Publicare programată — ${name}`,
  note: "Ora României. Cel puțin 5 minute de acum, cel mult 90 de zile.",
  save: "Programează",
  change: "Schimbă ora",
  publishNow: "Publică acum",
  cancel: "Anulează programarea",
  pick: "Alege data și ora.",
  saved: (name: string, iso: string) => `${name}: programat pentru ${formatScheduleLabel(iso)}.`,
  cancelled: (name: string) => `${name}: programarea a fost anulată.`,
  nothing: "Nu există o programare pentru acest portal.",
  line: (iso: string) => `Programat: ${formatScheduleLabel(iso)}`,
  lock: (iso: string | undefined) => (iso ? `Publicare programată: ${formatScheduleLabel(iso)}.` : "Publicarea este programată."),
  failed: "Programarea a eșuat.",
  sentNow: (name: string) => `${name}: anunțul pleacă acum, în fundal.`,
  resent: (name: string) => `${name}: anunțul a fost retrimis, în fundal.`,
} as const;

/** Ce propune fereastra la deschidere: mâine la 08:00, ora României, și marginile permise. */
export function scheduleForm(now: number) {
  const part = (offset: number) => utcToBucharestParts(new Date(now + offset).toISOString());
  return { note: SCHEDULE_TEXT.note, date: part(24 * 3_600_000).date, time: "08:00", minDate: part(SCHEDULE_MIN_LEAD_MS).date, maxDate: part(SCHEDULE_MAX_AHEAD_MS).date };
}

/** Data și ora alese (ora României) → momentul programării, cu refuzurile ferestrei de pe site. */
export function scheduleMoment(date: string, time: string, now: number): { iso: string } | { problem: string } {
  const iso = bucharestLocalToUtc(date, time);
  if (!iso) return { problem: SCHEDULE_TEXT.pick };
  const problem = scheduleWindowError(iso, now);
  return problem ? { problem } : { iso };
}

/** Rândul unei programări pe cardul portalului, cu data și ora de pus înapoi în fereastră la „Schimbă ora”. */
export function scheduleView(iso: string) {
  return { at: iso, label: SCHEDULE_TEXT.line(iso), ...utcToBucharestParts(iso) };
}

/** Condițiile butonului „Publicare programată” de pe site, pe o bifă care nu e pusă și nu are deja programare. */
export function canSchedulePortal(input: { canManage: boolean; canPublish: boolean; configured: boolean; selected: boolean; scheduled: boolean; lock: PortalTickLock | null }): boolean {
  return input.canManage && input.canPublish && input.configured && !input.selected && !input.scheduled && (input.lock === null || input.lock === "missing");
}

/** „Retrimite” / „Reîncearcă”, ca pe cardul de pe site: anunț refuzat sau actualizare neconfirmată, fără operațiune în curs. */
export function resendLabel(input: { portalId: string; canManage: boolean; configured: boolean; available: boolean; busy: boolean; error: boolean; unconfirmed: boolean; lastSyncAt: string | null }): string | null {
  if (input.portalId === "ofera" || !input.canManage || !input.configured || !input.available) return null;
  if (!(input.error || (input.unconfirmed && !input.busy)) || input.busy) return null;
  return input.unconfirmed || input.lastSyncAt ? "Retrimite" : "Reîncearcă";
}

export const STORIA_RENEW_TEXT = {
  label: "Prelungire automată",
  default: (on: boolean) => `Implicit: setarea agenției (${on ? "activată" : "dezactivată"})`,
  reset: "Revino la setarea agenției",
  saved: "Prelungirea automată Storia a fost salvată.",
  later: "Salvat. Se aplică la următoarea publicare făcută de agent.",
} as const;

export function storiaRenewView(row: { override: boolean | null; agencyDefault: boolean; effective: boolean }) {
  return { label: STORIA_RENEW_TEXT.label, value: row.effective, note: STORIA_RENEW_TEXT.default(row.agencyDefault), reset: row.override !== null ? STORIA_RENEW_TEXT.reset : null };
}

/* ------------------------------------------------ Publicare și retragere în grup ------------------------------------------------ */

export const BULK_TEXT = {
  publishTitle: "Publică pe portaluri",
  withdrawTitle: "Retrage de pe portaluri",
  description: (count: number) => `Alege portalurile pentru cele ${count} anunțuri selectate.`,
  stateFailed: "Starea anunțurilor pe portaluri nu a putut fi citită. Nu am schimbat nimic.",
  notConfigured: "Neconfigurat",
  unknown: "Stare necunoscută",
  withdrawWarning: "Retragerea scoate anunțul de pe portal. Dacă îl publici din nou, poate primi un anunț nou pe portal, cu alt link.",
  exceeded: (name: string) => `Depășești limita de locuri pe ${name}.`,
  apply: (changed: number) => `Aplică ${changed} modificări`,
  confirmFirst: "Confirmă întâi numerele de pe ecran.",
  alreadyWorking: "Cererea este deja în lucru pentru aceste anunțuri.",
  alreadyPublished: "Anunțurile sunt deja publicate pe portalurile alese.",
  alreadyWithdrawn: "Anunțurile sunt deja retrase de pe portalurile alese.",
  started: (enabled: boolean) => (enabled ? "Publicarea a pornit în fundal." : "Retragerea a pornit în fundal."),
  background: "Rulează în fundal. Poți continua să lucrezi.",
  promote: "și promovează",
  none: "Nicio acțiune în grup în ultimele 24 de ore.",
  tooMany: (max: number) => `Poți alege cel mult ${max} anunțuri odată.`,
} as const;

type BulkOverviewRow = { portalId: string; name: string; configured: boolean; promotionFlag: boolean; used: number; limit: number | null };
type BulkState = { total: number; blocked: { count: number; messages: string[] }; portals: Record<string, { change: number; already: number; pending: number; ineligible: { total: number; text: string } }> };

/** Rândurile ferestrei de grup, cu numerele serverului; un portal fără stare rămâne necunoscut și nu se poate bifa. */
export function bulkRows(overview: readonly BulkOverviewRow[], state: BulkState, enabled: boolean, logosOf: (portalId: string) => string[]) {
  return overview.map((portal) => {
    const known = state.portals[portal.portalId];
    const change = known?.change ?? 0;
    const after = Math.max(0, portal.used + change * (enabled ? 1 : -1));
    const line = !portal.configured ? BULK_TEXT.notConfigured : !known ? BULK_TEXT.unknown
      : `${change} ${enabled ? "se publică" : "se retrag"}${known.already ? ` · ${known.already} sunt deja ${enabled ? "publicate" : "retrase"}` : ""}${known.pending ? ` · ${known.pending} sunt deja în lucru` : ""}`;
    const total = known?.ineligible.total ?? 0;
    return {
      id: portal.portalId,
      name: portal.name,
      logos: logosOf(portal.portalId),
      selectable: portal.configured && known !== undefined,
      change,
      line,
      ineligible: total > 0 ? `${total} ${total === 1 ? "nu este eligibil" : "nu sunt eligibile"} și ${total === 1 ? "se omite" : "se omit"}: ${known?.ineligible.text ?? ""}` : null,
      slots: portal.limit !== null && known ? `Locuri: ${portal.used} → ${after} din ${portal.limit}` : null,
      exceeded: portal.limit !== null && known !== undefined && after > portal.limit ? BULK_TEXT.exceeded(portal.name) : null,
      promotion: enabled && portal.promotionFlag,
    };
  });
}

export function bulkView(overview: readonly BulkOverviewRow[], state: BulkState, enabled: boolean, logosOf: (portalId: string) => string[]) {
  return {
    title: enabled ? BULK_TEXT.publishTitle : BULK_TEXT.withdrawTitle,
    description: BULK_TEXT.description(state.total),
    portals: bulkRows(overview, state, enabled, logosOf),
    blocked: state.blocked.count ? { title: `${state.blocked.count} anunțuri nu pot fi publicate:`, messages: state.blocked.messages } : null,
    warning: enabled ? null : BULK_TEXT.withdrawWarning,
    promoteLabel: BULK_TEXT.promote,
  };
}

/** Ce spune serverul după „Aplică”: a pornit, sau de ce nu era nimic de făcut. */
export function bulkStartAnswer(result: { jobIds: string[]; pending: number }, enabled: boolean) {
  if (result.jobIds.length > 0) return { started: true, message: BULK_TEXT.started(enabled), jobIds: result.jobIds };
  return { started: false, message: result.pending > 0 ? BULK_TEXT.alreadyWorking : enabled ? BULK_TEXT.alreadyPublished : BULK_TEXT.alreadyWithdrawn, jobIds: [] as string[] };
}

/** Panoul de progres de pe site, în propoziții: linia acțiunii, apoi portalurile cu cele eșuate și motivul lor. */
export function bulkActivityView(activity: BulkProgressActivity) {
  const actions = activity.actions.map((item) => ({
    enabled: item.enabled,
    title: bulkProgressTitle(item),
    line: bulkProgressLine(item),
    active: item.active,
    total: item.total,
    finished: item.finished,
    failed: item.portals.reduce((sum, portal) => sum + portal.failed, 0),
    portals: item.portals.map((portal) => ({ id: portal.portalId, line: bulkPortalLine(portal, item.enabled), bad: portal.failed > 0, reasons: portal.reasons.map(bulkReasonLine) })),
  }));
  const active = actions.some((item) => item.active);
  return { latest: activity.latest, active, note: active ? BULK_TEXT.background : actions.length === 0 ? BULK_TEXT.none : null, actions };
}

export type BulkItemRow = { property_id: string; portal_key: string; enabled: boolean; status: string; message: string | null };

const ITEM_WORD: Record<string, (enabled: boolean) => { text: string; tone: HubTone }> = {
  ok: (enabled) => ({ text: enabled ? "publicat" : "retras", tone: "good" }),
  skipped: () => ({ text: "sărit", tone: "quiet" }),
  failed: () => ({ text: "eșuat", tone: "bad" }),
  queued: () => ({ text: "în așteptare", tone: "waiting" }),
  running: () => ({ text: "în lucru", tone: "waiting" }),
};

/** Rezultatul pe fiecare anunț: câte un rând pe portal, cu motivul primit; anunțurile cu probleme apar primele. */
export function bulkListingRows(items: readonly BulkItemRow[], titleOf: (propertyId: string) => string, nameOf: (portalId: string) => string) {
  const byProperty = new Map<string, BulkItemRow[]>();
  for (const item of items) byProperty.set(item.property_id, [...(byProperty.get(item.property_id) ?? []), item]);
  const rank = (rows: BulkItemRow[]) => (rows.some((row) => row.status === "failed") ? 0 : rows.some((row) => row.status === "skipped") ? 1 : rows.some((row) => row.status === "queued" || row.status === "running") ? 2 : 3);
  return [...byProperty.entries()]
    .map(([id, rows]) => ({
      id,
      title: titleOf(id),
      rank: rank(rows),
      lines: rows.map((row) => {
        const word = (ITEM_WORD[row.status] ?? ITEM_WORD["queued"])!(row.enabled);
        const reason = row.status === "ok" ? "" : (row.message ?? "").trim();
        return { portal: nameOf(row.portal_key), text: `${nameOf(row.portal_key)}: ${word.text}${reason ? ` – ${reason}` : ""}`, tone: word.tone };
      }),
    }))
    .sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title, "ro"))
    .map(({ rank: _rank, ...row }) => row);
}

/* ------------------------------------------------ Republicarea ------------------------------------------------ */

export const REPUBLISH_TEXT = {
  title: "Republică anunțurile",
  description: "Retrimite pe portaluri anunțurile deja publicate, cu datele actuale, și reîncearcă o dată anunțurile selectate a căror publicare a fost respinsă. Nu retrage și nu folosește promovări plătite.",
  feeds: "Portalurile cu feed (ClickImob, Imobli, Locuit etc.) preiau automat modificările, nu e nevoie de republicare.",
  scopes: [{ id: "mine" as const, label: "Anunțurile mele" }, { id: "all" as const, label: "Toate anunțurile agenției" }],
  running: "O republicare rulează deja pentru agenție.",
  start: "Republică",
  started: "Republicarea a pornit în fundal",
  confirmFirst: "Confirmă întâi numerele de pe ecran.",
  done: "Republicare terminată",
  working: "Republicare în curs…",
  stalled: "Republicarea pare blocată",
  stop: "Oprește restul",
  again: "Republicare nouă",
  startFailed: "Republicarea nu a putut fi pornită. Încearcă din nou peste câteva minute; dacă problema continuă, anunță-ne.",
  busy: "O republicare rulează deja pentru agenție. Așteaptă să se termine, apoi încearcă din nou.",
} as const;

/** „2 anunțuri + 25 de reîncercat”, cu acordul numeralului, ca în fereastra de pe site. */
export function republishCountText(queued: number, retry: number): string {
  const de = (n: number) => ((n % 100 === 0 && n > 0) || n % 100 >= 20 ? "de " : "");
  const main = queued === 1 ? "1 anunț" : `${queued} ${de(queued)}anunțuri`;
  return retry > 0 ? `${main} + ${retry} ${de(retry)}reîncercat` : main;
}

type RepublishPreview = { canChooseScope: boolean; scope: "mine" | "all"; activeBatchId: string | null; listings: number; portals: number; developments: number; perPortal: { portalId: string; name: string; queued: number; retry: number; developments: number }[] };

export function republishPreviewView(preview: RepublishPreview) {
  return {
    title: REPUBLISH_TEXT.title,
    description: REPUBLISH_TEXT.description,
    feeds: REPUBLISH_TEXT.feeds,
    scope: preview.scope,
    scopes: preview.canChooseScope ? [...REPUBLISH_TEXT.scopes] : [],
    summary: `${preview.listings} anunțuri pe ${preview.portals} portaluri vor fi republicate`,
    developments: preview.developments ? `Întâi se retrimit ${developmentCountText(preview.developments)}, apoi anunțurile lor.` : null,
    lines: preview.perPortal
      .filter((p) => p.queued > 0 || p.retry > 0 || p.developments > 0)
      .map((p) => ({ id: p.portalId, name: p.name, value: [p.developments ? developmentCountText(p.developments) : null, p.queued > 0 || p.retry > 0 ? republishCountText(p.queued, p.retry) : null].filter(Boolean).join(" · ") })),
    blocked: preview.activeBatchId ? REPUBLISH_TEXT.running : null,
    canStart: !preview.activeBatchId && (preview.listings > 0 || preview.developments > 0),
    startLabel: REPUBLISH_TEXT.start,
    activeBatchId: preview.activeBatchId,
  };
}

type RepublishBatch = {
  id: string; stalled: boolean; status: string; total: number; succeeded: number; failed: number; pending: number; listingsQueued: number;
  developments: { total: number; succeeded: number; failed: number; pending: number; errors: { development: string; portal: string; message: string }[] };
  errors: { listing: string; portal: string; message: string }[];
  skippedItems: { listing: string; portal: string; message: string }[];
};

export function republishBatchView(batch: RepublishBatch) {
  const skipped = splitRepublishSkipped(batch.skippedItems);
  const line = (row: { listing: string; portal: string; message: string }) => `${row.listing} · ${row.portal}: ${row.message}`;
  const sections = [
    { title: "Erori la ansambluri", bad: true, lines: batch.developments.errors.map((row) => `${row.development} · ${row.portal}: ${row.message}`) },
    { title: "Erori", bad: true, lines: batch.errors.map(line) },
    { title: "Deja în curs de sincronizare", bad: false, lines: skipped.busy.map(line) },
    { title: "Sărite", bad: false, lines: skipped.other.map(line) },
  ].filter((section) => section.lines.length > 0);
  const done = batch.status === "done";
  return {
    id: batch.id,
    done,
    title: done ? REPUBLISH_TEXT.done : REPUBLISH_TEXT.working,
    stalled: batch.stalled ? REPUBLISH_TEXT.stalled : null,
    summary: `${batch.succeeded} reușite · ${batch.failed} erori · ${skipped.busy.length} deja în curs${skipped.other.length ? ` · ${skipped.other.length} sărite` : ""}${batch.pending ? ` · ${batch.pending} în așteptare` : ""} (din ${batch.total})`,
    developments: batch.developments.total
      ? `Ansambluri: ${developmentCountText(batch.developments.total)} în coadă · ${batch.developments.succeeded} retrimise · ${batch.developments.failed} erori${batch.developments.pending ? ` · ${batch.developments.pending} în așteptare` : ""}`
      : null,
    sections,
    canStop: batch.stalled ? REPUBLISH_TEXT.stop : null,
    again: done ? REPUBLISH_TEXT.again : null,
  };
}

/** Refuzul pornirii, în cuvintele ferestrei de pe site. */
export function republishStartProblem(message: string): string {
  if (/republish_running|rulează deja|23505/i.test(message)) return REPUBLISH_TEXT.busy;
  if (/Nu există anunțuri/i.test(message)) return message;
  if (/^[A-ZĂÂÎȘȚ][^{}<>]*[.!]$/.test(message) && !/[_]|fetch|HTTP|status|error/i.test(message)) return message;
  return REPUBLISH_TEXT.startFailed;
}
