// SA1 — schemele operațiilor de administrator de platformă pentru fișa completă a agenției și a utilizatorului, ștergeri,
// „Stare agenții”, „Jurnal audit”, „Elemente șterse” și „Date de test” (`/api/public/mobile/platform/*`). Fără importuri
// de server. Tot textul vine scris de server. Nicio schemă de aici nu are câmp pentru chei, parole sau tokenuri.
import { z } from "zod/v4";

import { PlatformUserRow } from "@/lib/api-schemas/mobile-platform-admin";

const Line = z.object({ label: z.string(), value: z.string() });
const Badge = z.object({ label: z.string(), tone: z.string() });
const Ask = z.object({ question: z.string(), warning: z.string().nullable(), confirm: z.string(), busy: z.string() });
const Empty = z.object({ title: z.string(), description: z.string() });
const Choice = z.object({ value: z.string(), label: z.string() });
const Next = z.number().int().nullable();
const Offset = z.number().int().min(0).max(100000).optional();
const Search = z.string().max(120).optional();

/** Un buton al fișei: `ask` este întrebarea dinaintea lui; `refusal` spune de ce nu se poate apăsa. */
const Action = z.object({ id: z.string(), label: z.string(), danger: z.boolean(), ask: Ask.nullable(), refusal: z.string().nullable() });
/** O pagină a site-ului, deschisă în browser, pentru ce nu se face în aplicație. */
const SiteLink = z.object({ label: z.string(), note: z.string(), url: z.string() });
/** Un comutator: `ask` este întrebarea dinaintea schimbării; fără ea, se schimbă direct, ca pe site. */
const Switch = z.object({ id: z.string(), label: z.string(), detail: z.string(), on: z.boolean(), ask: Ask.nullable() });
const Field = z.object({ key: z.string(), label: z.string(), value: z.string(), hint: z.string().nullable(), kind: z.string(), max: z.number().int(), choices: z.array(Choice) });
/** Un formular de editare: câmpurile și valorile de acum. Telefonul trimite înapoi valorile, pe cheile lor. */
const Form = z.object({ title: z.string(), note: z.string().nullable(), sections: z.array(z.object({ title: z.string(), fields: z.array(Field) })), save: z.string(), busy: z.string() });
const Values = z.record(z.string().max(40), z.string().max(400));
/** Ștergerea are ecranul ei; `refusal` spune de ce nu se poate porni. */
const Deletion = z.object({ label: z.string(), refusal: z.string().nullable() });

/* Fișa agenției */
export const AgencyCardAsk = z.object({ id: z.uuid() });
export const AgencyCard = z.object({
  id: z.uuid(),
  name: z.string(),
  marks: z.array(z.string()),
  team: z.object({ note: z.string(), members: z.array(z.object({ id: z.uuid(), name: z.string(), role: z.string(), state: Badge })) }),
  /** Doar starea conexiunii; datele de acces nu se citesc. */
  portals: z.object({ note: z.string(), rows: z.array(z.object({ name: z.string(), state: Badge })) }),
  activity: z.array(z.object({ label: z.string(), when: z.string() })),
  switches: z.array(Switch),
  /** Creditele AI bonus; `usage` lipsește când consumul nu a putut fi citit. */
  credits: z.object({ label: z.string(), usage: z.string().nullable(), value: z.number().int(), max: z.number().int(), save: z.string(), busy: z.string() }).nullable(),
  actions: z.array(Action),
  form: Form.nullable(),
  deletion: Deletion.nullable(),
  demo: z.object({ note: z.string(), partnerId: z.uuid().nullable(), partnerLabel: z.string().nullable() }).nullable(),
  site: z.array(SiteLink),
});
export const AgencyActAsk = z.object({
  id: z.uuid(),
  action: z.enum(["approve", "no_term", "archive", "unarchive", "hide_public", "show_public", "ai_on", "ai_off", "demo_reset", "credits", "edit"]),
  /** Confirmarea dată de administrator la întrebarea care numește agenția; cerută de orice acțiune cu întrebare. */
  confirmed: z.boolean().optional(),
  credits: z.number().int().min(0).max(1_000_000).optional(),
  values: Values.optional(),
});
/** `done: false`: agenția era deja în starea cerută sau nu s-a schimbat niciun câmp. */
export const AgencyAct = z.object({ done: z.boolean(), message: z.string(), warnings: z.array(z.string()), card: AgencyCard });

/* Fișa utilizatorului */
export const UserCardAsk = z.object({ id: z.uuid() });
export const UserCard = z.object({
  user: PlatformUserRow,
  agencyId: z.uuid().nullable(),
  sections: z.array(z.object({ title: z.string(), lines: z.array(Line) })),
  figures: z.array(Line),
  switches: z.array(Switch),
  /** Accesul temporar în cont: cererea se trimite de aici, intrarea în cont se face pe site. Lipsește la un superadmin. */
  access: z
    .object({
      note: z.string(),
      state: z.string().nullable(),
      request: Ask.extend({ label: z.string(), reasonLabel: z.string(), reasonHint: z.string(), reasonMin: z.number().int(), reasonMax: z.number().int() }).nullable(),
      site: SiteLink.nullable(),
    })
    .nullable(),
  /** „Mută proprietățile”: colegii din aceeași agenție, fiecare cu întrebarea lui. Lipsește la un cont fără agenție. */
  reassign: z.object({ label: z.string(), note: z.string(), empty: z.string(), colleagues: z.array(z.object({ id: z.uuid(), name: z.string(), ask: Ask })) }).nullable(),
  form: Form.nullable(),
  deletion: Deletion,
  site: z.array(SiteLink),
});
export const UserActAsk = z.object({
  id: z.uuid(),
  action: z.enum(["hide_profile", "show_profile", "access", "reassign", "edit"]),
  confirmed: z.boolean().optional(),
  reason: z.string().max(600).optional(),
  toUserId: z.uuid().optional(),
  values: Values.optional(),
});
export const UserAct = z.object({ done: z.boolean(), message: z.string(), card: UserCard });

/* Ștergerea unui utilizator sau a unei agenții */
const DeletionKind = z.enum(["user", "organization"]);
export const DeletionAsk = z.object({ kind: DeletionKind, id: z.uuid() });
export const DeletionPlan = z.object({
  kind: z.string(),
  id: z.uuid(),
  title: z.string(),
  subtitle: z.string(),
  chips: z.array(z.string()),
  /** De ce nu se poate șterge; atunci nu există nimic de ales. */
  refusal: z.string().nullable(),
  /** Are date asignate: trebuie aleasă realocarea sau ștergerea lor. */
  hasData: z.boolean(),
  question: z.string(),
  choices: z.array(z.object({ value: z.string(), label: z.string(), lines: z.array(z.string()) })),
  destinationLabel: z.string(),
  destinations: z.array(z.object({ agency: z.string(), users: z.array(z.object({ id: z.uuid(), name: z.string(), note: z.string().nullable() })) })),
  lastMember: z.string().nullable(),
  warning: z.string(),
  /** Întrebările dinaintea pornirii, cu numele persoanei sau al agenției scris. */
  confirm: z.object({ delete: Ask, reassign: Ask }),
});
export const DeletionStartAsk = z.object({ kind: DeletionKind, id: z.uuid(), mode: z.enum(["reassign", "delete"]), reassignToUserId: z.uuid().optional(), confirmed: z.boolean().optional() });
export const DeletionStart = z.object({ jobId: z.uuid(), message: z.string() });
export const DeletionJobAsk = z.object({ id: z.uuid() });
export const DeletionJob = z.object({
  id: z.uuid(),
  title: z.string(),
  note: z.string(),
  state: Badge,
  line: z.string(),
  /** 0–100. */
  progress: z.number().int(),
  running: z.boolean(),
  errors: z.array(z.string()),
  manualTitle: z.string(),
  manual: z.array(z.object({ label: z.string(), url: z.string().nullable() })),
  done: z.string().nullable(),
});

/* Stare agenții */
export const AgencyStatesAsk = z.object({ search: Search, offset: Offset });
export const AgencyStates = z.object({
  totals: z.array(Line),
  rows: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      state: Badge,
      place: z.string(),
      plan: z.string(),
      seats: z.string(),
      subscription: z.string(),
      trial: z.string().nullable(),
      changes: z.string(),
      history: z.array(z.object({ id: z.string(), when: z.string(), label: z.string(), detail: z.string().nullable(), by: z.string() })),
    }),
  ),
  next: Next,
  empty: Empty,
  historyEmpty: z.string(),
});

/* Jurnal audit */
export const AuditAsk = z.object({ search: Search, period: z.enum(["all", "today", "week", "month"]).optional(), agencyId: z.uuid().optional(), offset: Offset });
export const Audit = z.object({
  rows: z.array(z.object({ id: z.string(), action: z.string(), entity: z.string(), actor: z.string(), agency: z.string(), when: z.string() })),
  next: Next,
  filters: z.array(Choice),
  empty: Empty,
  /** Numele agenției, când jurnalul este deschis din fișa ei. */
  agency: z.string().nullable(),
});

/* Elemente șterse */
const DeletedKind = z.enum(["properties", "leads"]);
export const DeletedAsk = z.object({ kind: DeletedKind.optional(), search: Search, offset: Offset });
export const Deleted = z.object({
  rows: z.array(z.object({ id: z.uuid(), title: z.string(), lines: z.array(Line), when: z.string(), restore: Ask })),
  next: Next,
  kinds: z.array(Choice),
  searchLabel: z.string(),
  empty: Empty,
  note: z.string(),
});
export const DeletedRestoreAsk = z.object({ kind: DeletedKind, id: z.uuid(), confirmed: z.boolean().optional() });
export const DeletedRestore = z.object({ done: z.boolean(), message: z.string() });

/* Date de test */
export const Qa = z.object({
  agency: z.object({ name: z.string(), marks: z.array(z.string()), lines: z.array(Line) }).nullable(),
  empty: Empty.nullable(),
  figures: z.array(Line),
  accounts: z.array(z.object({ name: z.string(), detail: z.string(), role: z.string() })),
  accountsNote: z.string(),
  /** `typed`: cuvântul care trebuie scris înainte de confirmare. */
  actions: z.array(Action.extend({ typed: z.string().nullable() })),
  site: z.array(SiteLink),
});
export const QaActAsk = z.object({ action: z.enum(["reset", "purge"]), confirmed: z.boolean().optional(), typed: z.string().max(20).optional() });
export const QaAct = z.object({ done: z.boolean(), message: z.string(), note: z.string().nullable(), qa: Qa });
