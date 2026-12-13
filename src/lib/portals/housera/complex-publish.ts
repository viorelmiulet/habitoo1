/**
 * Publicarea unui ansamblu pe Housera, fără acces la baza de date:
 * `PUT listings/ref/dev-<id>` (corp determinist, If-Match), `409 duplicate_listing` → ansamblul
 * existent al firmei se preia și se editează cu `PATCH listings/{code}`, apoi pozele, doar când
 * lista s-a schimbat (același mecanism ca la anunțuri: `PUT listings/{code}/photos`).
 */
import { HouseraError } from "./client.server";
import type { HouseraComplexDraft } from "./complex-mapper";
import { HOUSERA_MAX_PHOTOS, houseraWarningsText, sortKeysDeep, type HouseraClientLike } from "./publish";
import { reactivateHousera } from "./withdraw";

export type HouseraComplexStored = { code: string | null; etag: string | null; status: string | null; url: string | null; photosHash: string | null };
export type HouseraComplexResult = HouseraComplexStored & { code: string; unchanged: boolean; photosSent: boolean; adopted: boolean; httpStatus: number; warnings: string[] };

type WriteData = { code?: unknown; etag?: unknown; status?: unknown; url?: unknown };
type WriteBody = { data?: WriteData; warnings?: unknown } | null;
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const enc = encodeURIComponent;

export const HOUSERA_COMPLEX_ERRORS: Record<string, string> = {
  complex_duplicate: "Ansamblul este deja publicat pe Housera de altă firmă.",
  firm_not_approved: "Firma nu este încă aprobată de Housera pentru ansambluri.",
  complex_developers_only: "Contul Housera conectat nu poate publica ansambluri.",
};

/** Mesajul pentru cardul ansamblului: cele trei refuzuri cunoscute, altfel mesajul Housera existent. */
export function houseraComplexErrorMessage(e: unknown): string {
  if (e instanceof HouseraError) {
    const hit = [e.code, ...e.codes].find((c): c is string => !!c && c in HOUSERA_COMPLEX_ERRORS);
    return hit ? HOUSERA_COMPLEX_ERRORS[hit]! : e.message;
  }
  return "Publicarea ansamblului pe Housera nu a putut fi finalizată.";
}

/** Erori după care aceeași trimitere merită reluată la următoarea verificare. */
export function houseraComplexRetryable(e: unknown): boolean {
  return !(e instanceof HouseraError) || ["temporary", "busy", "rate_limited", "unauthorized"].includes(e.kind);
}

/** Starea Housera a ansamblului → starea din `development_portal_publications`. */
export function houseraComplexStatus(status: string | null | undefined): "pending" | "published" | "rejected" | "withdrawn" | null {
  switch (status) {
    case "draft": case "pending": return "pending";
    case "active": case "unconfirmed": return "published";
    case "rejected": return "rejected";
    case "paused": case "sold": case "hidden": case "withdrawn": return "withdrawn";
    default: return null;
  }
}

export async function publishHouseraComplex(input: {
  draft: HouseraComplexDraft;
  stored: HouseraComplexStored;
  /** `urls` se cere doar când lista de poze s-a schimbat. */
  photos: { hash: string | null; urls: () => Promise<string[]> };
  client: HouseraClientLike;
}): Promise<HouseraComplexResult> {
  const { client, stored } = input;
  const body = sortKeysDeep(input.draft.payload);
  const path = `listings/ref/${enc(input.draft.externalRef)}`;
  const put = (etag: string | null) => client.requestMeta<WriteBody>(path, { method: "PUT", body, headers: etag ? { "If-Match": etag } : undefined });
  let adopted = false;
  let res: Awaited<ReturnType<typeof put>>;
  try {
    res = await put(stored.etag);
  } catch (e) {
    if (e instanceof HouseraError && e.status === 409 && e.code === "duplicate_listing" && e.existing?.code) {
      // Firma are deja ansamblul: îl păstrăm ca ansamblul nostru și îl edităm (tipul și tranzacția nu se schimbă după creare).
      const { type: _type, transaction: _transaction, ...patch } = body;
      res = await client.requestMeta<WriteBody>(`listings/${enc(e.existing.code)}`, { method: "PATCH", body: patch });
      if (!str(res.data?.data?.code)) res = { ...res, data: { ...(res.data ?? {}), data: { ...(res.data?.data ?? {}), code: e.existing.code } } };
      adopted = true;
    } else if (e instanceof HouseraError && e.status === 412 && e.code === "listing_changed_meanwhile" && stored.code) {
      // Habitoo câștigă: recitim versiunea curentă și retrimitem o singură dată.
      const fresh = await client.requestMeta<{ data?: WriteData } | null>(`account/listings/${enc(stored.code)}`);
      const etag = str(fresh.data?.data?.etag) ?? str(fresh.headers.get("ETag"));
      if (!etag) throw new HouseraError("refused", "Housera nu a întors versiunea curentă a ansamblului.", 412, e.code);
      res = await put(etag);
    } else throw e;
  }
  const data = res.data?.data ?? {};
  const code = str(data.code) ?? stored.code;
  if (!code) throw new HouseraError("refused", "Housera nu a întors codul ansamblului.", res.status, "missing_code");
  const same = code === stored.code;
  const etag = str(data.etag) ?? str(res.headers.get("ETag")) ?? (same ? stored.etag : null);
  const status = str(data.status) ?? (same ? stored.status : null);
  let offer = await reactivateHousera(client, {
    transaction: "sale", reference: input.draft.externalRef, id: code, url: str(data.url) ?? (same ? stored.url ?? "" : ""),
    ...(etag ? { etag } : {}), ...(status ? { status } : {}),
  });
  let photosHash = same ? stored.photosHash : null;
  let photosSent = false;
  if (input.photos.hash && input.photos.hash !== photosHash) {
    const urls = (await input.photos.urls()).slice(0, HOUSERA_MAX_PHOTOS);
    if (urls.length) {
      const r = await client.requestMeta<WriteBody>(`listings/${enc(code)}/photos`, { method: "PUT", body: { photos: urls.map((url) => ({ url })) } });
      const et = str(r.data?.data?.etag) ?? str(r.headers.get("ETag"));
      if (et) offer = { ...offer, etag: et };
      photosHash = input.photos.hash;
      photosSent = true;
    }
  }
  return {
    code, etag: offer.etag ?? null, status: offer.status ?? null, url: offer.url.startsWith("https://") ? offer.url : null, photosHash,
    unchanged: res.headers.get("X-Housera-Unchanged") === "true", photosSent, adopted, httpStatus: res.status,
    warnings: houseraWarningsText(res.data?.warnings),
  };
}
