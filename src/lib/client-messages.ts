/**
 * Textele pregătite pentru clienți (WhatsApp, SMS, email), browser-safe.
 * Scurte, vocea agenției la plural, linkul public al ofertei în text și o
 * întrebare la final. Fără link public nu se promite nimic online.
 */
import { withPlusVat } from "@/lib/price-vat";
import { publicOfferLink, type OfferLinkProperty } from "@/lib/marketing/offer-link";
import { formatClientPrice, propertyName, type NamedProperty } from "@/lib/property-naming";

export type MessageProperty = NamedProperty & { price?: number | null; currency?: string | null; transaction_kind?: string | null; price_plus_vat?: boolean | null };
export const CLIENT_OFFERS_MAX = 5;

/** Prenumele (primul cuvânt), doar dacă arată a nume. */
export function clientFirstName(name: string | null | undefined): string | null {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return /^\p{Lu}[\p{L}-]{1,}$/u.test(first) ? first : null;
}
const hello = (firstName: string | null | undefined) => (firstName?.trim() ? `Bună ziua, ${firstName.trim()},` : "Bună ziua,");
const priceOf = (p: MessageProperty) => (typeof p.price === "number" && p.price > 0 ? `${withPlusVat(formatClientPrice(p.price, p.currency), p)}${p.transaction_kind === "rent" ? "/lună" : ""}` : null);
const signed = (text: string, signature?: string | null) => (signature?.trim() ? `${text}\n\n${signature.trim()}` : text);

/** Linkul public al unei proprietăți din CRM (rând complet sau parțial), ori null. */
export function clientOfferLink(row: OfferLinkProperty | null | undefined, agencyHidden?: boolean | null): string | null {
  return row ? publicOfferLink({ ...row, agencyHidden: Boolean(agencyHidden) }) : null;
}

/** O ofertă potrivită cu ce caută clientul. */
export function matchMessage(input: { firstName?: string | null; property: MessageProperty; link: string | null; signature?: string | null }): string {
  const price = priceOf(input.property);
  const body = input.link
    ? `${hello(input.firstName)} avem o ofertă care se potrivește cu ce căutați: ${input.link}. Vă interesează să o vedeți?`
    : `${hello(input.firstName)} avem o ofertă care se potrivește cu ce căutați: ${propertyName(input.property, "indefinite")}${price ? `, la ${price}` : ""}. Vă interesează să aflați mai multe?`;
  return signed(body, input.signature);
}

/** „• Apartament cu 2 camere în Militari – 180.000 € – <link>” */
export function offerLine(property: MessageProperty, link: string | null): string {
  const name = propertyName(property, "bare");
  return `• ${[name.charAt(0).toUpperCase() + name.slice(1), priceOf(property), link].filter(Boolean).join(" – ")}`;
}

/** Mai multe oferte într-un mesaj: cel mult cinci rânduri. O singură ofertă → mesajul simplu. */
export function multiMatchMessage(input: { firstName?: string | null; offers: { property: MessageProperty; link: string | null }[]; signature?: string | null }): string {
  const offers = input.offers.slice(0, CLIENT_OFFERS_MAX);
  if (offers.length === 1) return matchMessage({ firstName: input.firstName, ...offers[0]!, signature: input.signature });
  return signed([
    `${hello(input.firstName)} avem câteva oferte care se potrivesc cu ce căutați:`,
    ...offers.map((o) => offerLine(o.property, o.link)),
    "Vă interesează vreuna?",
  ].join("\n"), input.signature);
}

/** „Trimite oferta”: linkul public este obligatoriu. */
export function sendOfferMessage(input: { firstName?: string | null; property: MessageProperty; link: string; signature?: string | null }): string {
  return signed(`${hello(input.firstName)} vă trimitem oferta pentru ${propertyName(input.property, "definite")}: ${input.link}. Vă interesează să o vedeți?`, input.signature);
}

export type OfferChoice = { key: string; property: MessageProperty; link: string | null };
export type MultiOfferPlan = { offers: OfferChoice[]; text: string | null; note: string | null };

/**
 * „Trimite toate” / „Trimite selectate”: în mesaj intră doar ofertele cu link public, în ordinea
 * primită, cel mult cinci. Ofertele nepublice sunt lăsate deoparte, nu descrise fără link.
 */
export function planMultiOffer(input: { firstName?: string | null; choices: OfferChoice[]; signature?: string | null }): MultiOfferPlan {
  const seen = new Set<string>();
  const unique = input.choices.filter((c) => (seen.has(c.key) ? false : (seen.add(c.key), true)));
  const publicOnes = unique.filter((c) => Boolean(c.link));
  const offers = publicOnes.slice(0, CLIENT_OFFERS_MAX);
  const notes: string[] = [];
  if (publicOnes.length > CLIENT_OFFERS_MAX) notes.push(`Mesajul include primele ${CLIENT_OFFERS_MAX} oferte din cele ${publicOnes.length}.`);
  const hidden = unique.length - publicOnes.length;
  if (hidden > 0) notes.push(offers.length === 0 ? "Nicio ofertă nu este publică, deci nu există link de trimis." : `Ofertele nepublice (${hidden}) nu sunt incluse.`);
  return {
    offers,
    text: offers.length === 0 ? null : multiMatchMessage({ firstName: input.firstName, offers, signature: input.signature }),
    note: notes.length ? notes.join(" ") : null,
  };
}
