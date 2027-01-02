// MB3 — schemele operațiilor de portaluri ale aplicației de telefon. Numai adăugiri: nicio operație existentă nu le folosește.
import { z } from "zod/v4";

const Tone = z.enum(["good", "waiting", "bad", "quiet"]);
const Kind = z.enum(["direct", "confirmation", "notice", "site"]);

export const HubPortalRow = z.object({
  id: z.string(),
  name: z.string(),
  logos: z.array(z.string()),
  stateLabel: z.string(),
  stateTone: Tone,
  /** Cum se activează de pe telefon: pe loc, cu confirmarea portalului, cu cerere către portal sau numai pe site. */
  kind: Kind,
  hint: z.string().nullable(),
});

export const HubPortalList = z.object({ intro: z.string(), portals: z.array(HubPortalRow) });

export const HubActionId = z.enum(["activate", "request", "cancel_request", "deactivate"]);

export const HubPortalDetail = HubPortalRow.extend({
  blocks: z.array(z.object({ title: z.string().nullable(), text: z.string(), tone: z.enum(["plain", "bad", "warn"]) })),
  steps: z.array(z.object({ title: z.string(), detail: z.string(), done: z.boolean() })),
  rules: z.array(z.object({ label: z.string(), text: z.string() })),
  /** Acordul de bifat înaintea cererii, întocmai cum se salvează pe cerere. */
  consent: z.string().nullable(),
  /** Ce lipsește ca portalul să poată fi folosit; se completează pe site. */
  missing: z.array(z.string()),
  figures: z.string().nullable(),
  actions: z.array(
    z.object({
      id: HubActionId,
      label: z.string(),
      style: z.enum(["primary", "plain", "danger"]),
      /** Întrebarea de dinaintea acțiunii; fără ea, butonul acționează direct. */
      question: z.string().nullable(),
      questionDetail: z.string().nullable(),
      confirmLabel: z.string().nullable(),
      needsConsent: z.boolean(),
      /** De ce butonul nu poate fi apăsat acum. */
      disabled: z.string().nullable(),
    }),
  ),
  /** Pagini deschise în browser: pagina portalului de pe site, contul de pe portal, datele firmei. */
  links: z.array(z.object({ label: z.string(), url: z.string() })),
});

export const HubActInput = z.object({
  id: z.string().min(1).max(40),
  action: HubActionId,
  /** Bifa acordului, la cererea cu confirmarea portalului. */
  consent: z.boolean().optional(),
  /** Răspunsul la întrebarea de dinaintea dezactivării. */
  confirmed: z.boolean().optional(),
});
export const HubActOutput = z.object({ message: z.string(), portal: HubPortalDetail });

export const Done = z.object({ done: z.boolean(), message: z.string() });

const Ids = z.array(z.uuid()).min(1).max(1000);

export const BulkStateInput = z.object({ propertyIds: Ids, enabled: z.boolean() });
export const BulkState = z.object({
  title: z.string(),
  description: z.string(),
  portals: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      logos: z.array(z.string()),
      selectable: z.boolean(),
      /** Câte perechi se schimbă, după starea citită de server. */
      change: z.number(),
      line: z.string(),
      ineligible: z.string().nullable(),
      slots: z.string().nullable(),
      /** Refuzul de afișat când bifarea ar depăși limita de locuri. */
      exceeded: z.string().nullable(),
      promotion: z.boolean(),
    }),
  ),
  blocked: z.object({ title: z.string(), messages: z.array(z.string()) }).nullable(),
  warning: z.string().nullable(),
  promoteLabel: z.string(),
});

export const BulkStartInput = z.object({
  propertyIds: Ids,
  portals: z.array(z.object({ portalId: z.string().min(1).max(40), promoted: z.boolean().optional() })).min(1).max(100),
  enabled: z.boolean(),
  /** „Aplică N modificări”, apăsat pe ecranul cu numerele serverului. */
  confirmed: z.boolean().optional(),
});
export const BulkStart = z.object({ started: z.boolean(), message: z.string(), jobIds: z.array(z.string()) });

export const BulkActivityInput = z.object({ since: z.string().max(40).optional(), jobIds: z.array(z.uuid()).max(50).optional() });
export const BulkActivity = z.object({
  latest: z.string().nullable(),
  active: z.boolean(),
  note: z.string().nullable(),
  actions: z.array(
    z.object({
      enabled: z.boolean(),
      title: z.string(),
      line: z.string(),
      active: z.boolean(),
      total: z.number(),
      finished: z.number(),
      failed: z.number(),
      portals: z.array(z.object({ id: z.string(), line: z.string(), bad: z.boolean(), reasons: z.array(z.string()) })),
    }),
  ),
  /** Rezultatul pe fiecare anunț al loturilor cerute. */
  listings: z.array(z.object({ id: z.string(), title: z.string(), lines: z.array(z.object({ portal: z.string(), text: z.string(), tone: Tone })) })),
});

const Scope = z.enum(["mine", "all"]);
export const RepublishInput = z.object({ scope: Scope.optional(), batchId: z.uuid().optional() });
export const Republish = z.object({
  title: z.string(),
  description: z.string(),
  feeds: z.string(),
  scope: Scope,
  scopes: z.array(z.object({ id: Scope, label: z.string() })),
  summary: z.string(),
  developments: z.string().nullable(),
  lines: z.array(z.object({ id: z.string(), name: z.string(), value: z.string() })),
  blocked: z.string().nullable(),
  canStart: z.boolean(),
  startLabel: z.string(),
  activeBatchId: z.string().nullable(),
  batch: z
    .object({
      id: z.string(),
      done: z.boolean(),
      title: z.string(),
      stalled: z.string().nullable(),
      summary: z.string(),
      developments: z.string().nullable(),
      sections: z.array(z.object({ title: z.string(), bad: z.boolean(), lines: z.array(z.string()) })),
      canStop: z.string().nullable(),
      again: z.string().nullable(),
    })
    .nullable(),
});
export const RepublishStartInput = z.object({ scope: Scope.optional(), confirmed: z.boolean().optional() });
export const RepublishStart = z.object({ batchId: z.string(), message: z.string() });

export const ScheduleInput = z.object({ id: z.uuid(), portalId: z.string().min(1).max(40), date: z.string().max(10), time: z.string().max(5) });
export const PortalRef = z.object({ id: z.uuid(), portalId: z.string().min(1).max(40) });
export const PortalSendInput = PortalRef.extend({ action: z.enum(["publish_now", "resend"]) });
export const StoriaRenewInput = z.object({ id: z.uuid(), override: z.boolean().nullable() });
export const StoriaRenew = z.object({ message: z.string(), storiaRenew: z.object({ label: z.string(), value: z.boolean(), note: z.string(), reset: z.string().nullable() }) });
