// SA3 — schemele uneltelor de comunicare ale administratorului de platformă în aplicația de telefon
// (`/api/public/mobile/platform/comm-tools`): „Email” (arhiva căsuței platformei), „Campanii email”, „Newsletter”,
// „Noutăți” și „Blog”. Fără importuri de server. Tot textul, fiecare rând, întrebare și refuz vin scrise de server.
//
// Forma ecranelor este cea a uneltelor de portaluri (SA2), ca telefonul să le deseneze cu aceleași piese; în plus,
// un ecran poate purta o previzualizare (`html`, desenată fără scripturi), un formular poate avea întrebarea lui,
// iar răspunsul unei acțiuni poate deschide o adresă (`open`) sau alt ecran (`go`).
import { z } from "zod/v4";

export const COMM_TOOLS = [
  "mail", "mail-thread",
  "outreach", "outreach-list", "outreach-recipient", "outreach-preview",
  "newsletter", "newsletter-item", "newsletter-section", "newsletter-recipients", "newsletter-preview",
  "news", "news-item",
  "blog", "blog-post", "blog-preview",
] as const;
const Tool = z.enum(COMM_TOOLS);
const Id = z.string().max(80);
const Line = z.object({ label: z.string(), value: z.string() });
const Badge = z.object({ label: z.string(), tone: z.string() });
const Choice = z.object({ value: z.string(), label: z.string() });
/** Întrebarea dinaintea unei acțiuni; `typed` este cuvântul care trebuie scris exact ca să se poată confirma. */
const Ask = z.object({ question: z.string(), warning: z.string().nullable(), confirm: z.string(), busy: z.string(), typed: z.string().nullable() });
/** Un alt ecran al uneltelor. `agencyId` rămâne gol aici; există pentru forma comună cu uneltele de portaluri. */
const Ref = z.object({ tool: Tool, id: Id.nullable(), agencyId: z.uuid().nullable() });
const Logo = z.object({ uri: z.string().nullable(), initials: z.string() });
const SiteLink = z.object({ label: z.string(), note: z.string(), url: z.string() });

/**
 * Un rând al unei secțiuni. `kind`: `line` (etichetă și valoare), `text` (o propoziție), `body` (textul unui mesaj),
 * `copy`, `switch`, `action` (un buton) și `open` (alt ecran sau un formular). `ask` este întrebarea dinaintea
 * acțiunii; `refusal` spune de ce nu se poate apăsa. Telefonul trimite înapoi `id` ca acțiune și `target` neschimbat:
 * la o trimitere, `target` poartă numărul de destinatari pe care administratorul l-a confirmat.
 */
const Item = z.object({
  kind: z.string(),
  id: z.string(),
  label: z.string(),
  detail: z.string().nullable(),
  value: z.string().nullable(),
  on: z.boolean(),
  danger: z.boolean(),
  mono: z.boolean(),
  ask: Ask.nullable(),
  refusal: z.string().nullable(),
  target: z.string().nullable(),
  open: Ref.nullable(),
  form: z.string().nullable(),
});
const Section = z.object({ title: z.string(), note: z.string().nullable(), items: z.array(Item) });
const Row = z.object({ id: z.string(), title: z.string(), logo: Logo.nullable(), badge: Badge.nullable(), lines: z.array(z.string()), more: z.array(Line), open: Ref.nullable() });
const Filter = z.object({ key: z.string(), label: z.string(), kind: z.string(), value: z.string(), choices: z.array(Choice) });
/** Un câmp de formular. `kind`: text, url, email, number, multiline, choice sau switch („true”/„false”). */
const Field = z.object({
  key: z.string(),
  label: z.string(),
  value: z.string(),
  hint: z.string().nullable(),
  kind: z.string(),
  max: z.number().int(),
  choices: z.array(Choice),
  set: z.boolean().nullable(),
  when: z.object({ key: z.string(), value: z.string() }).nullable(),
});
const Form = z.object({
  id: z.string(),
  title: z.string(),
  note: z.string().nullable(),
  sections: z.array(z.object({ title: z.string(), fields: z.array(Field) })),
  image: z.object({ label: z.string(), hint: z.string(), current: z.string().nullable() }).nullable(),
  save: z.string(),
  busy: z.string(),
  /** Întrebarea pusă înainte de salvare, unde formularul are una (programarea unui newsletter). */
  ask: Ask.nullable(),
  /** Formularul se poate trimite și neschimbat (un newsletter nou, o secțiune nouă). */
  ready: z.boolean(),
});

export const CommToolAsk = z.object({
  tool: Tool,
  id: Id.optional(),
  search: z.string().max(200).optional(),
  offset: z.number().int().min(0).max(1_000_000).optional(),
  filters: z.record(z.string().max(40), z.string().max(200)).optional(),
  /** Cere și formularul cu acest nume, cu valorile de acum. */
  form: z.string().max(60).optional(),
});
export const CommToolView = z.object({
  tool: Tool,
  id: Id.nullable(),
  agencyId: z.uuid().nullable(),
  title: z.string(),
  subtitle: z.string().nullable(),
  logo: Logo.nullable(),
  badge: Badge.nullable(),
  note: z.string().nullable(),
  search: z.object({ label: z.string(), placeholder: z.string() }).nullable(),
  filters: z.array(Filter),
  add: z.object({ label: z.string(), form: z.string() }).nullable(),
  sections: z.array(Section),
  rows: z.array(Row),
  next: z.number().int().nullable(),
  empty: z.object({ title: z.string(), description: z.string() }).nullable(),
  site: z.array(SiteLink),
  form: Form.nullable(),
  /** O previzualizare gata de desenat: e-mailul unui newsletter sau un articol. Telefonul o arată fără scripturi. */
  html: z.string().nullable(),
});

export const CommToolActAsk = z.object({
  tool: Tool,
  id: Id.optional(),
  filters: z.record(z.string().max(40), z.string().max(200)).optional(),
  action: z.string().min(1).max(60),
  target: z.string().max(120).optional(),
  /** Confirmarea dată la întrebarea acțiunii; cerută de orice acțiune care are întrebare. */
  confirmed: z.boolean().optional(),
  typed: z.string().max(100).optional(),
  /** Valorile unui formular, pe cheile lui. Textul unui articol poate fi lung. */
  values: z.record(z.string().max(40), z.string().max(200_000)).optional(),
});
export const CommToolAct = z.object({
  /** `false`: nu era nimic de schimbat sau acțiunea fusese deja făcută. */
  done: z.boolean(),
  message: z.string(),
  /** Ecranul nu mai există (ciornă ștearsă, conversație ștearsă): telefonul se întoarce la listă. */
  gone: z.boolean(),
  view: CommToolView.nullable(),
  /** O adresă de deschis acum (un atașament); valabilă puțin timp, nu se păstrează. */
  open: z.string().nullable(),
  /** Ecranul la care duce acțiunea (un newsletter sau un articol abia creat). */
  go: Ref.nullable(),
});
