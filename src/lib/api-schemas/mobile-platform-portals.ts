// SA2 — schemele uneltelor de portaluri ale administratorului de platformă în aplicația de telefon
// (`/api/public/mobile/platform/portal-tools*`): „Portaluri” pe agenție, „Portaluri cu feed”, „Portaluri API” cu cheile,
// webhookul, mediul de test și jurnalul cererilor, „Setări portaluri”, „Jurnal portaluri” și „Importuri IMMOFLUX”.
// Fără importuri de server. Tot textul, fiecare rând, întrebare și refuz vin scrise de server.
//
// Secrete: un secret salvat nu are câmp de citire în nicio schemă; formularul spune numai dacă este setat (`set`) și
// primește o valoare nouă, care îl înlocuiește. O cheie generată apare o singură dată, în `secret`, în răspunsul
// acțiunii care a creat-o, și nu se mai poate citi din nou.
import { z } from "zod/v4";

export const PORTAL_TOOLS = ["agencies", "agency", "agency-portal", "feed", "feed-portal", "api", "api-portal", "api-logs", "settings", "logs", "immoflux"] as const;
const Tool = z.enum(PORTAL_TOOLS);
const Id = z.string().max(80);
const Line = z.object({ label: z.string(), value: z.string() });
const Badge = z.object({ label: z.string(), tone: z.string() });
const Choice = z.object({ value: z.string(), label: z.string() });
/** Întrebarea dinaintea unei acțiuni; `typed` este cuvântul care trebuie scris exact ca să se poată confirma. */
const Ask = z.object({ question: z.string(), warning: z.string().nullable(), confirm: z.string(), busy: z.string(), typed: z.string().nullable() });
/** Un alt ecran al uneltelor: o agenție, un portal, un jurnal. */
const Ref = z.object({ tool: Tool, id: Id.nullable(), agencyId: z.uuid().nullable() });
const Logo = z.object({ uri: z.string().nullable(), initials: z.string() });
const SiteLink = z.object({ label: z.string(), note: z.string(), url: z.string() });

/**
 * Un rând al unei secțiuni. `kind`: `line` (etichetă și valoare), `text` (o propoziție), `copy` (o adresă care se poate
 * copia; niciodată un secret), `switch`, `action` (un buton), `open` (alt ecran sau un formular) și `key` (o cheie
 * arătată numai ca prefix și ultimele caractere, cu revocarea ei). `ask` este întrebarea dinaintea acțiunii; `refusal`
 * spune de ce nu se poate apăsa. Telefonul trimite înapoi `id` ca acțiune și `target` neschimbat.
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
/** Un rând de listă; `more` sunt detaliile care se deschid pe loc. */
const Row = z.object({ id: z.string(), title: z.string(), logo: Logo.nullable(), badge: Badge.nullable(), lines: z.array(z.string()), more: z.array(Line), open: Ref.nullable() });
/** Un filtru al listei: o alegere dintr-o listă sau un text scurt. */
const Filter = z.object({ key: z.string(), label: z.string(), kind: z.string(), value: z.string(), choices: z.array(Choice) });
/**
 * Un câmp de formular. `kind`: text, url, email, number, multiline, choice, switch („true”/„false”) sau secret.
 * Un câmp `secret` vine mereu gol: `set` spune dacă există o valoare salvată, iar gol înseamnă „rămâne cum este”.
 * `when` arată câmpul numai când alt câmp are valoarea dată.
 */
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
  /** Sigla aleasă din galerie; lipsește unde formularul nu are siglă. */
  image: z.object({ label: z.string(), hint: z.string(), current: z.string().nullable() }).nullable(),
  save: z.string(),
  busy: z.string(),
});

export const PortalToolAsk = z.object({
  tool: Tool,
  id: Id.optional(),
  agencyId: z.uuid().optional(),
  search: z.string().max(120).optional(),
  offset: z.number().int().min(0).max(1_000_000).optional(),
  filters: z.record(z.string().max(40), z.string().max(120)).optional(),
  /** Cere și formularul cu acest nume, cu valorile de acum. */
  form: z.string().max(60).optional(),
});
export const PortalToolView = z.object({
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
});

export const PortalToolActAsk = z.object({
  tool: Tool,
  id: Id.optional(),
  agencyId: z.uuid().optional(),
  filters: z.record(z.string().max(40), z.string().max(120)).optional(),
  action: z.string().min(1).max(60),
  target: z.string().max(120).optional(),
  /** Confirmarea dată la întrebarea acțiunii; cerută de orice acțiune care are întrebare. */
  confirmed: z.boolean().optional(),
  /** Cuvântul scris la o confirmare care îl cere. */
  typed: z.string().max(100).optional(),
  /** Valorile unui formular, pe cheile lui. Un secret gol nu schimbă nimic. */
  values: z.record(z.string().max(40), z.string().max(6000)).optional(),
  /** Calea siglei încărcate cu `startMobilePlatformPortalLogo`. */
  logoPath: z.string().max(200).optional(),
});
export const PortalToolAct = z.object({
  /** `false`: nu era nimic de schimbat. */
  done: z.boolean(),
  message: z.string(),
  /** Ecranul nu mai există (portal șters): telefonul se întoarce la listă. */
  gone: z.boolean(),
  view: PortalToolView.nullable(),
  /**
   * O cheie nou creată, în clar. Vine o singură dată, aici; serverul nu o mai poate arăta. Telefonul o ține numai pe
   * ecran, până la închidere: nu o scrie pe disc, în jurnale sau în notificări.
   */
  secret: z.object({ title: z.string(), warning: z.string(), note: z.string().nullable(), value: z.string(), extra: z.array(Line), copy: z.string(), copied: z.string(), close: z.string() }).nullable(),
});

export const PortalLogoStartAsk = z.object({ slug: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/) });
export const PortalLogoStart = z.object({ path: z.string(), uploadUrl: z.string() });
